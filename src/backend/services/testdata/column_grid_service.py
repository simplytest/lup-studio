"""Column CRUD, inline cell edits, and paginated Data Grid queries for TDM."""

import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from src.backend.db.models import DataPool, DataPoolColumn, LuaScriptFunction
from src.backend.models.testdata_dto import CreateColumnRequest

_LUA_INSERT_AT_INDEX = """
local key = KEYS[1]
local index = tonumber(ARGV[1])
local val = ARGV[2]
local pivot = redis.call('LINDEX', key, index)
local marker = '__INS_TEMP_' .. tostring(redis.call('TIME')[1]) .. '_' .. tostring(redis.call('TIME')[2])
redis.call('LSET', key, index, marker)
redis.call('LINSERT', key, 'BEFORE', marker, val)
redis.call('LSET', key, index + 1, pivot)
return redis.call('LLEN', key)
"""

_LUA_DELETE_AT_INDEX = """
local key = KEYS[1]
local index = tonumber(ARGV[1])
local marker = '__DEL_TEMP_' .. tostring(redis.call('TIME')[1]) .. '_' .. tostring(redis.call('TIME')[2])
redis.call('LSET', key, index, marker)
redis.call('LREM', key, 1, marker)
return redis.call('LLEN', key)
"""


def _resolve_lua_args(values: List[Any], pool_name: str, col_name: str) -> List[str]:
    """Interpolate {pool} and {col} placeholders in Lua KEYS/ARGV lists."""
    return [
        str(item).replace("{pool}", pool_name).replace("{col}", col_name)
        for item in values
    ]


def _find_pool_and_column(
    db: Session, pool_id: uuid.UUID, column_name: str
) -> Tuple[Optional[DataPool], Optional[DataPoolColumn]]:
    """Load a DataPool and one of its columns by name."""
    pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
    if not pool:
        return None, None
    col = (
        db.query(DataPoolColumn)
        .filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == column_name,
        )
        .first()
    )
    return pool, col


def _require_pool_and_column(
    db: Session,
    pool_id: uuid.UUID,
    column_name: str,
    pool_error: str = "Pool nicht gefunden.",
) -> Tuple[DataPool, DataPoolColumn]:
    """Load a DataPool and column or raise ValueError if either is missing."""
    pool, col = _find_pool_and_column(db, pool_id, column_name)
    if not pool:
        raise ValueError(pool_error)
    if not col:
        raise ValueError(f"Spalte '{column_name}' nicht gefunden.")
    return pool, col


def _preview_virtual_column_value(
    db: Session,
    pool: DataPool,
    col: DataPoolColumn,
    r_master: Any,
    r_prod: Any,
    generate_virtual_value: Callable[[str, Dict[str, Any]], Any],
) -> str:
    """Compute a single preview value for a virtual column in the Data Grid."""
    cfg = col.generator_config_json or {}
    if col.generator_type == "seq":
        seq_key = f"prod:pool:{pool.name}:col:{col.column_name}:seq"
        latest_val = r_prod.get(seq_key)
        if latest_val is None:
            return f"{cfg.get('prefix', '')}{cfg.get('start', 1)}"
        return latest_val

    if col.generator_type == "lua_lib":
        lua_fn = None
        script_id = cfg.get("script_id")
        script_name = cfg.get("script_name")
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
            return "ERR_LUA_NOT_FOUND"
        keys = _resolve_lua_args(cfg.get("keys", []), pool.name, col.column_name)
        argv = _resolve_lua_args(cfg.get("argv", []), pool.name, col.column_name)
        try:
            return str(r_master.eval(lua_fn.script_code, len(keys), *(keys + argv)))
        except Exception as exc:
            return f"ERR_LUA: {exc}"

    has_inline_lua = bool(cfg.get("lua_script") or cfg.get("script_code"))
    if col.generator_type in ("lua", "custom_lua") or has_inline_lua:
        code = cfg.get("lua_script") or cfg.get("script_code") or ""
        if not code:
            return "ERR_LUA_EMPTY"
        keys = _resolve_lua_args(cfg.get("keys", []), pool.name, col.column_name)
        argv = _resolve_lua_args(cfg.get("argv", []), pool.name, col.column_name)
        try:
            return str(r_master.eval(code, len(keys), *(keys + argv)))
        except Exception as exc:
            return f"ERR_LUA: {exc}"

    return str(generate_virtual_value(col.generator_type, cfg))


class ColumnGridMixin:
    """Mixin managing pool columns, Master-Redis cell edits, and Data Grid pagination."""

    @classmethod
    def add_column(
        cls, db: Session, pool_id: uuid.UUID, req: CreateColumnRequest
    ) -> DataPoolColumn:
        """Add a new column to a pool, seed Master Redis if non-virtual, and record recipe step."""
        col_name = req.column_name.strip()
        pool, existing = _find_pool_and_column(db, pool_id, col_name)
        if not pool:
            raise ValueError("Testdaten-Pool nicht gefunden.")
        if existing:
            raise ValueError(f"Spalte '{col_name}' existiert bereits in Tabelle '{pool.name}'.")

        col = DataPoolColumn(
            pool_id=pool.id,
            column_name=col_name,
            data_type=req.data_type,
            generator_type=req.generator_type or "none",
            generator_config_json=req.generator_config or {},
            total_items=len(req.initial_values or []),
        )
        db.add(col)

        if req.initial_values and req.data_type != "virtual":
            r_master, _ = cls.get_redis_clients(db, pool.instance_id)
            key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            r_master.rpush(key, *req.initial_values)

        meta = dict(pool.metadata_json or {})
        recipe_steps = list(meta.get("recipe_steps") or [])
        now_iso = datetime.now(timezone.utc).isoformat()
        if req.generator_type and req.generator_type != "none":
            recipe_steps.append({
                "id": f"step_lua_{uuid.uuid4().hex[:8]}",
                "type": "lua_generator",
                "title": f"Lua: {col_name} ({req.generator_type})",
                "description": f"Generator für Spalte {col_name}",
                "timestamp": now_iso,
                "params": {
                    "column_name": col_name,
                    "generator_type": req.generator_type,
                    "generator_config": req.generator_config or {},
                },
            })
            meta["recipe_steps"] = recipe_steps
            pool.metadata_json = meta
        elif req.initial_values:
            recipe_steps.append({
                "id": f"step_manual_{uuid.uuid4().hex[:8]}",
                "type": "manual_data",
                "title": f"Manuell: {col_name} ({len(req.initial_values)} Werte)",
                "description": f"Manuelle Spalte {col_name}",
                "timestamp": now_iso,
                "params": {
                    "column_name": col_name,
                    "data_type": req.data_type,
                    "count": len(req.initial_values),
                },
            })
            meta["recipe_steps"] = recipe_steps
            pool.metadata_json = meta

        db.commit()
        db.refresh(col)
        return col

    @classmethod
    def update_column_generator(
        cls,
        db: Session,
        pool_id: uuid.UUID,
        column_name: str,
        generator_type: str,
        generator_config: Dict[str, Any],
    ) -> DataPoolColumn:
        """Update the virtual generator or Lua script configuration of an existing column."""
        pool, col = _require_pool_and_column(db, pool_id, column_name)
        col.data_type = "virtual"
        col.generator_type = generator_type
        col.generator_config_json = generator_config

        meta = dict(pool.metadata_json or {})
        recipe_steps = list(meta.get("recipe_steps") or [])
        now_iso = datetime.now(timezone.utc).isoformat()
        step_params = {
            "column_name": column_name,
            "generator_type": generator_type,
            "generator_config": generator_config or {},
        }
        updated = False
        for step in recipe_steps:
            if (
                step.get("type") == "lua_generator"
                and (step.get("params") or {}).get("column_name") == column_name
            ):
                step["title"] = f"Lua: {column_name} ({generator_type})"
                step["description"] = f"Generator für Spalte {column_name}"
                step["params"] = step_params
                step["timestamp"] = now_iso
                updated = True
                break
        if not updated:
            recipe_steps.append({
                "id": f"step_lua_{uuid.uuid4().hex[:8]}",
                "type": "lua_generator",
                "title": f"Lua: {column_name} ({generator_type})",
                "description": f"Generator für Spalte {column_name}",
                "timestamp": now_iso,
                "params": step_params,
            })
        meta["recipe_steps"] = recipe_steps
        pool.metadata_json = meta

        db.commit()
        db.refresh(col)
        return col

    @classmethod
    def get_column_data(
        cls,
        db: Session,
        pool_id: uuid.UUID,
        column_name: str,
        offset: int = 0,
        limit: int = 50,
    ) -> Dict[str, Any]:
        """Read a paginated slice of values for a single column from Master Redis."""
        pool, col = _require_pool_and_column(db, pool_id, column_name)

        if col.data_type == "virtual":
            preview_items = [
                cls.generate_virtual_value(
                    col.generator_type, col.generator_config_json or {}, i + offset + 1
                )
                for i in range(limit)
            ]
            return {
                "column_name": col.column_name,
                "data_type": "virtual",
                "total_items": 1000000,
                "offset": offset,
                "limit": limit,
                "items": preview_items,
            }

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
        total = r_master.llen(key)
        items = r_master.lrange(key, offset, offset + limit - 1)

        if total != col.total_items:
            col.total_items = total
            db.commit()

        return {
            "column_name": col.column_name,
            "data_type": col.data_type,
            "total_items": total,
            "offset": offset,
            "limit": limit,
            "items": items,
        }

    @classmethod
    def append_column_value(
        cls, db: Session, pool_id: uuid.UUID, column_name: str, value: str
    ) -> int:
        """Append a single value to the end of a non-virtual column in Master Redis."""
        return cls.insert_column_value(db, pool_id, column_name, index=-1, value=value)

    @classmethod
    def insert_column_value(
        cls, db: Session, pool_id: uuid.UUID, column_name: str, index: int, value: str
    ) -> int:
        """Insert a value at index 0 (LPUSH), end (RPUSH), or middle (atomic Lua shift)."""
        pool, col = _find_pool_and_column(db, pool_id, column_name)
        if not pool or not col or col.data_type == "virtual":
            raise ValueError("Ungültige Spalte für manuellen Eintrag.")

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
        total = r_master.llen(key)

        if index == 0:
            new_len = r_master.lpush(key, value)
        elif index < 0 or index >= total:
            new_len = r_master.rpush(key, value)
        else:
            new_len = int(r_master.eval(_LUA_INSERT_AT_INDEX, 1, key, index, value))

        col.total_items = new_len
        db.commit()
        return new_len

    @classmethod
    def update_column_value(
        cls, db: Session, pool_id: uuid.UUID, column_name: str, index: int, value: str
    ) -> bool:
        """Overwrite a single list element at the specified index in Master Redis."""
        pool, col = _find_pool_and_column(db, pool_id, column_name)
        if not pool or not col or col.data_type == "virtual":
            raise ValueError("Ungültige Spalte für Update.")

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
        r_master.lset(key, index, value)
        return True

    @classmethod
    def delete_column_value(
        cls, db: Session, pool_id: uuid.UUID, column_name: str, index: int
    ) -> bool:
        """Atomically remove the element at index from Master Redis and update total_items."""
        pool, col = _find_pool_and_column(db, pool_id, column_name)
        if not pool or not col or col.data_type == "virtual":
            return False

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
        new_len = int(r_master.eval(_LUA_DELETE_AT_INDEX, 1, key, index))
        col.total_items = new_len
        db.commit()
        return True

    @classmethod
    def rename_column(
        cls, db: Session, pool_id: uuid.UUID, old_name: str, new_name: str
    ) -> DataPoolColumn:
        """Rename a column and migrate both its Master and Prod Redis keys."""
        pool, col = _require_pool_and_column(db, pool_id, old_name)

        clean_new = new_name.strip()
        if not clean_new:
            raise ValueError("Neuer Spaltenname darf nicht leer sein.")

        existing = (
            db.query(DataPoolColumn)
            .filter(
                DataPoolColumn.pool_id == pool.id,
                DataPoolColumn.column_name == clean_new,
            )
            .first()
        )
        if existing and existing.id != col.id:
            raise ValueError(f"Spalte '{clean_new}' existiert bereits.")

        if col.data_type != "virtual":
            r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)
            old_m_key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            new_m_key = f"pool:{pool.name}:col:{clean_new}:{col.data_type}"
            if r_master.exists(old_m_key):
                r_master.rename(old_m_key, new_m_key)

            old_p_key = f"prod:pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            new_p_key = f"prod:pool:{pool.name}:col:{clean_new}:{col.data_type}"
            if r_prod.exists(old_p_key):
                r_prod.rename(old_p_key, new_p_key)

        col.column_name = clean_new
        db.commit()
        db.refresh(col)
        return col

    @classmethod
    def delete_column(cls, db: Session, pool_id: uuid.UUID, column_name: str) -> bool:
        """Delete a column record and remove its Master and Prod Redis keys."""
        pool, col = _find_pool_and_column(db, pool_id, column_name)
        if not pool or not col:
            return False

        r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)
        if col.data_type != "virtual":
            r_master.delete(f"pool:{pool.name}:col:{col.column_name}:{col.data_type}")
            r_prod.delete(f"prod:pool:{pool.name}:col:{col.column_name}:{col.data_type}")
        else:
            r_prod.delete(f"prod:pool:{pool.name}:col:{col.column_name}:seq")

        db.delete(col)
        db.commit()
        return True

    @classmethod
    def get_grid_data(
        cls, db: Session, pool_id: uuid.UUID, page: int = 1, page_size: int = 50
    ) -> Dict[str, Any]:
        """Return paginated columnar Data Grid rows and metadata for the TDM editor."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Testdaten-Pool nicht gefunden.")

        r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)
        cols = sorted(pool.columns, key=lambda c: c.column_name)

        page = max(1, page)
        page_size = max(1, min(page_size, 200))
        offset = (page - 1) * page_size

        grid_cols: List[Dict[str, Any]] = []
        max_items = 0
        col_slices: Dict[str, List[str]] = {}

        for col in cols:
            latest_val = None
            if col.data_type == "virtual":
                latest_val = _preview_virtual_column_value(
                    db, pool, col, r_master, r_prod, cls.generate_virtual_value
                )
                total = 0
                col_slices[col.column_name] = [latest_val] * page_size
            else:
                m_key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
                total = r_master.llen(m_key)
                max_items = max(max_items, total)
                col_slices[col.column_name] = r_master.lrange(
                    m_key, offset, offset + page_size - 1
                )

            grid_cols.append({
                "id": str(col.id),
                "column_name": col.column_name,
                "data_type": col.data_type,
                "generator_type": col.generator_type,
                "generator_config": col.generator_config_json or {},
                "total_items": total,
                "latest_virtual_value": latest_val,
            })

        has_virtual = any(c["data_type"] == "virtual" for c in grid_cols)
        rows_on_this_page = (
            min(page_size, max(0, max_items - offset))
            if max_items > 0
            else (1 if has_virtual else 0)
        )
        rows = [
            {
                "_row_index": offset + idx + 1,
                **{
                    col_meta["column_name"]: (
                        col_slices.get(col_meta["column_name"], [])[idx]
                        if idx < len(col_slices.get(col_meta["column_name"], []))
                        else ""
                    )
                    for col_meta in grid_cols
                },
            }
            for idx in range(rows_on_this_page)
        ]

        total_pages = max(1, (max_items + page_size - 1) // page_size) if max_items > 0 else 1
        prod_count = 0
        try:
            for col in cols:
                if col.data_type in ("unique", "reusable"):
                    prod_count += r_prod.llen(
                        f"prod:pool:{pool.name}:col:{col.column_name}:{col.data_type}"
                    )
        except Exception:
            pass

        return {
            "pool_id": str(pool.id),
            "pool_name": pool.name,
            "scope": pool.scope,
            "columns": grid_cols,
            "rows": rows,
            "page": page,
            "page_size": page_size,
            "total_rows": max_items,
            "total_pages": total_pages,
            "master_records": sum(c["total_items"] for c in grid_cols),
            "prod_items_count": prod_count,
        }
