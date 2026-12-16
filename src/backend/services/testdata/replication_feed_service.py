"""Master-to-Prod replication, preflight sync, virtual generators, and high-speed feed API."""

import logging
import random
import re
import string
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from src.backend.db.models import DataPool, DataPoolColumn, LuaScriptFunction
from src.backend.models.testdata_dto import FeedBatchResponse, ReplicatePoolResponse

logger = logging.getLogger("luprunner.tdm")

_TDM_SCRIPT_REF_PATTERN = re.compile(
    r"tdm\.(?:bind|getRecord|getRecords|writeValue|writeRecord)\s*\(\s*['\"]([^'\"]+)['\"]"
)


def _resolve_lua_args(values: List[Any], pool_name: str, col_name: str) -> List[str]:
    """Interpolate {pool} and {col} placeholders in Lua KEYS/ARGV lists."""
    return [
        str(item).replace("{pool}", pool_name).replace("{col}", col_name)
        for item in values
    ]


def _eval_lua_lib_column(
    db: Session,
    redis_client: Any,
    pool_name: str,
    col: DataPoolColumn,
    cfg: Dict[str, Any],
    not_found_error: str,
) -> str:
    """Resolve a library Lua script from DB and execute it on the given Redis client."""
    script_id = cfg.get("script_id")
    script_name = cfg.get("script_name")
    lua_fn = None
    if script_id:
        try:
            lua_fn = (
                db.query(LuaScriptFunction)
                .filter(LuaScriptFunction.id == uuid.UUID(str(script_id)))
                .first()
            )
        except Exception:
            pass
    if not lua_fn and script_name:
        lua_fn = (
            db.query(LuaScriptFunction)
            .filter(LuaScriptFunction.name == script_name)
            .first()
        )
    if not lua_fn:
        return not_found_error

    keys = _resolve_lua_args(list(cfg.get("keys", [])), pool_name, col.column_name)
    argv = _resolve_lua_args(list(cfg.get("argv", [])), pool_name, col.column_name)
    try:
        return str(redis_client.eval(lua_fn.script_code, len(keys), *(keys + argv)))
    except Exception as exc:
        return f"ERR_LUA: {exc}"


def _eval_inline_lua_column(
    redis_client: Any,
    pool_name: str,
    col: DataPoolColumn,
    cfg: Dict[str, Any],
) -> str:
    """Execute an inline Lua script configured on a virtual column."""
    code = cfg.get("lua_script") or cfg.get("script_code") or ""
    if not code:
        return "ERR_LUA_EMPTY"
    keys = _resolve_lua_args(list(cfg.get("keys", [])), pool_name, col.column_name)
    argv = _resolve_lua_args(list(cfg.get("argv", [])), pool_name, col.column_name)
    try:
        return str(redis_client.eval(code, len(keys), *(keys + argv)))
    except Exception as exc:
        return f"ERR_LUA: {exc}"


class ReplicationFeedMixin:
    """Mixin for Master-to-Prod pool replication, virtual generators, and VU row feeds."""

    @classmethod
    def replicate_pool_to_prod(
        cls,
        db: Session,
        pool_id: uuid.UUID,
        purge_prod_first: bool = True,
    ) -> ReplicatePoolResponse:
        """Copy pool data from Master Redis to Prod Redis without mutating Master keys."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Pool nicht gefunden.")

        r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)

        if purge_prod_first:
            prod_keys = r_prod.keys(f"prod:pool:{pool.name}:*")
            if prod_keys:
                r_prod.delete(*prod_keys)

        items_replicated: Dict[str, int] = {}
        for col in pool.columns:
            if col.data_type == "virtual":
                if col.generator_type == "seq":
                    cfg = col.generator_config_json or {}
                    start_val = int(cfg.get("start", 1))
                    step = int(cfg.get("step", 1))
                    seq_key = f"prod:pool:{pool.name}:col:{col.column_name}:seq"
                    r_prod.set(seq_key, start_val - step)
                continue

            master_key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            prod_key = f"prod:pool:{pool.name}:col:{col.column_name}:{col.data_type}"

            # Read from Master without destructive popping.
            total_items = r_master.llen(master_key)
            if total_items == 0:
                items_replicated[col.column_name] = 0
                continue

            batch_size = 5000
            for start in range(0, total_items, batch_size):
                chunk = r_master.lrange(master_key, start, start + batch_size - 1)
                if chunk:
                    r_prod.rpush(prod_key, *chunk)

            items_replicated[col.column_name] = total_items

        return ReplicatePoolResponse(
            status="replicated",
            pool_id=pool.id,
            pool_name=pool.name,
            columns_replicated=len(pool.columns),
            items_replicated=items_replicated,
            message=f"Pool '{pool.name}' erfolgreich für Testlauf auf Prod-Redis repliziert.",
        )

    @classmethod
    def purge_prod_pool(cls, db: Session, pool_id: uuid.UUID) -> bool:
        """Delete all Prod Redis keys belonging to a pool."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            return False
        _, r_prod = cls.get_redis_clients(db, pool.instance_id)
        prod_keys = r_prod.keys(f"prod:pool:{pool.name}:*")
        if prod_keys:
            r_prod.delete(*prod_keys)
        return True

    @classmethod
    def preflight_replicate_for_script(
        cls, script_name: str, script_content: str = ""
    ) -> List[str]:
        """Discover pools linked to or referenced by a script and replicate them to Prod Redis."""
        replicated_pools: List[str] = []
        try:
            from src.backend.db.connection import SessionLocal
            from src.backend.db.models import Script

            code_pools = set()
            if script_content:
                for match in _TDM_SCRIPT_REF_PATTERN.finditer(script_content):
                    code_pools.add(match.group(1).strip())

            with SessionLocal() as db:
                meta_pools = set()
                script_obj = db.query(Script).filter(Script.name == script_name).first()
                if not script_obj:
                    script_obj = (
                        db.query(Script)
                        .filter(Script.name.like(f"%{Path(script_name).name}"))
                        .first()
                    )
                if script_obj and script_obj.script_options_json:
                    for item in script_obj.script_options_json.get("tdm_pools") or []:
                        meta_pools.add(str(item).strip())

                for pool in db.query(DataPool).all():
                    in_meta = pool.name in meta_pools or str(pool.id) in meta_pools
                    matches_script = bool(
                        pool.target_script_name
                        and pool.target_script_name.strip() == script_name.strip()
                    )
                    in_script = bool(
                        pool.name in code_pools
                        or (pool.name and pool.name in script_content)
                    )

                    if in_meta or matches_script or in_script:
                        try:
                            cls.replicate_pool_to_prod(db, pool.id, purge_prod_first=True)
                            replicated_pools.append(pool.name)
                            logger.info(
                                f"[TDM] Pre-Flight Replikation für Pool '{pool.name}' "
                                f"(Skript '{script_name}') erfolgreich."
                            )
                        except Exception as exc:
                            logger.warning(
                                f"[TDM] Pre-Flight Replikation für Pool '{pool.name}' fehlgeschlagen: {exc}"
                            )
        except Exception as exc:
            logger.warning(f"[TDM] Pre-Flight Replikationsprüfung fehlgeschlagen: {exc}")
        return replicated_pools

    @classmethod
    def generate_virtual_value(
        cls, gen_type: str, config: Dict[str, Any], seed_counter: int = 1
    ) -> Any:
        """Generate a synthetic value on-the-fly for built-in virtual generator types."""
        if gen_type == "seq":
            start = int(config.get("start", 1))
            step = int(config.get("step", 1))
            prefix = config.get("prefix", "")
            return f"{prefix}{start + (seed_counter - 1) * step}"

        if gen_type == "rnd_int":
            min_v = int(config.get("min", 1))
            max_v = int(config.get("max", 10000))
            return random.randint(min_v, max_v)

        if gen_type == "rnd_string":
            length = int(config.get("length", 8))
            charset_type = config.get("charset", "alphanumeric")
            prefix = config.get("prefix", "")
            if charset_type == "uuid":
                return str(uuid.uuid4())
            if charset_type == "numeric":
                chars = string.digits
            elif charset_type == "alpha":
                chars = string.ascii_letters
            else:
                chars = string.ascii_letters + string.digits
            rand_part = "".join(random.choice(chars) for _ in range(length))
            return f"{prefix}{rand_part}"

        if gen_type == "date_time":
            fmt = config.get("format", "%Y-%m-%d %H:%M:%S")
            offset_days = int(config.get("offset_days", 0))
            target_dt = datetime.now() + timedelta(days=offset_days)
            if fmt == "timestamp":
                return int(target_dt.timestamp())
            if fmt == "iso":
                return target_dt.isoformat()
            return target_dt.strftime(fmt)

        return f"virt_{seed_counter}"

    @classmethod
    def get_next_virtual_value(
        cls, db: Session, pool_id: uuid.UUID, column_name: str
    ) -> Dict[str, Any]:
        """Evaluate a virtual column generator directly on Master Redis and return the next value."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Pool nicht gefunden.")
        col = (
            db.query(DataPoolColumn)
            .filter(
                DataPoolColumn.pool_id == pool.id,
                DataPoolColumn.column_name == column_name,
            )
            .first()
        )
        if not col or col.data_type != "virtual":
            raise ValueError("Spalte ist nicht virtuell.")

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        cfg = col.generator_config_json or {}

        if col.generator_type == "seq":
            start = int(cfg.get("start", 1))
            step = int(cfg.get("step", 1))
            prefix = cfg.get("prefix", "")
            seq_key = f"pool:{pool.name}:col:{col.column_name}:seq"
            if not r_master.exists(seq_key):
                r_master.set(seq_key, start - step)
            new_num = r_master.incrby(seq_key, step)
            val = f"{prefix}{new_num}"
        elif col.generator_type == "lua_lib":
            val = _eval_lua_lib_column(
                db, r_master, pool.name, col, cfg, not_found_error="ERR_LUA_SCRIPT_NOT_FOUND"
            )
        elif (
            cfg.get("lua_script")
            or cfg.get("script_code")
            or col.generator_type in ("lua", "custom_lua")
        ):
            val = _eval_inline_lua_column(r_master, pool.name, col, cfg)
        else:
            val = str(cls.generate_virtual_value(col.generator_type, cfg))

        return {
            "column_name": col.column_name,
            "generator_type": col.generator_type,
            "value": val,
        }

    @classmethod
    def fetch_logical_rows(
        cls,
        db: Session,
        pool_name: str,
        requested_columns: List[str],
        count: int = 10,
    ) -> FeedBatchResponse:
        """Fetch a batch of logical rows from Prod Redis for k6 VUs and Studio previews."""
        pool = db.query(DataPool).filter(DataPool.name == pool_name.strip()).first()
        if not pool:
            raise ValueError(f"Pool '{pool_name}' nicht gefunden.")

        _, r_prod = cls.get_redis_clients(db, pool.instance_id)
        col_map = {c.column_name: c for c in pool.columns}

        for col_name in requested_columns:
            if col_name not in col_map:
                raise ValueError(f"Spalte '{col_name}' existiert nicht in Pool '{pool_name}'.")

        rows: List[Dict[str, Any]] = []
        exhausted = False
        exhausted_col = None

        for _ in range(count):
            row_data: Dict[str, Any] = {}
            row_aborted = False

            for col_name in requested_columns:
                col = col_map[col_name]
                if col.data_type == "unique":
                    prod_key = f"prod:pool:{pool.name}:col:{col.column_name}:unique"
                    val = r_prod.lpop(prod_key)
                    if val is None:
                        exhausted = True
                        exhausted_col = col_name
                        row_aborted = True
                        break
                    row_data[col_name] = val

                elif col.data_type == "reusable":
                    prod_key = f"prod:pool:{pool.name}:col:{col.column_name}:reusable"
                    total = r_prod.llen(prod_key)
                    if total > 0:
                        rand_idx = random.randint(0, total - 1)
                        val = r_prod.lindex(prod_key, rand_idx)
                    else:
                        val = None
                    row_data[col_name] = val

                elif col.data_type == "virtual":
                    cfg = col.generator_config_json or {}
                    if col.generator_type == "seq":
                        seq_key = f"prod:pool:{pool.name}:col:{col.column_name}:seq"
                        step = int(cfg.get("step", 1))
                        prefix = cfg.get("prefix", "")
                        new_val = r_prod.incrby(seq_key, step)
                        row_data[col_name] = f"{prefix}{new_val}"
                    elif col.generator_type == "lua_lib":
                        row_data[col_name] = _eval_lua_lib_column(
                            db, r_prod, pool.name, col, cfg, not_found_error="ERR_LUA_NOT_FOUND"
                        )
                    elif col.generator_type in ("lua", "custom_lua") or (
                        cfg.get("lua_script") or cfg.get("script_code")
                    ):
                        row_data[col_name] = _eval_inline_lua_column(r_prod, pool.name, col, cfg)
                    else:
                        row_data[col_name] = cls.generate_virtual_value(col.generator_type, cfg)

            if row_aborted:
                break
            rows.append(row_data)

        return FeedBatchResponse(
            pool_name=pool.name,
            columns=requested_columns,
            count=len(rows),
            rows=rows,
            exhausted=exhausted,
            exhausted_column=exhausted_col,
        )
