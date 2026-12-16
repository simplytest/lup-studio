"""Recipe history, deduplication, and pool rebuild workflows for TDM."""

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from src.backend.db.models import DataPool, DataPoolColumn
from src.backend.models.testdata_dto import DataPoolColumnDTO, DataPoolDTO
from src.backend.services.testdata.connection_security import _mask_connection_url

logger = logging.getLogger("luprunner.tdm")


class RecipeMixin:
    """Mixin managing pool recipe steps, archived recipe history, and rebuilds."""

    @classmethod
    def _dedup_recipe_steps(cls, steps: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Remove duplicate recipe steps while preserving original execution order."""
        seen = set()
        deduped: List[Dict[str, Any]] = []
        for step in steps:
            stype = step.get("type")
            sparams = step.get("params") or {}
            if stype == "sql_query":
                cid = str(sparams.get("connection_id") or sparams.get("connection_name") or "").strip()
                sql = (sparams.get("sql_query") or step.get("description") or "").strip()
                key = (stype, cid, sql)
            elif stype == "csv_import":
                src = str(sparams.get("source_file") or step.get("title") or "").strip()
                hdrs = tuple(sorted(sparams.get("headers") or []))
                key = (stype, src, hdrs)
            elif stype == "lua_generator":
                col = str(sparams.get("column_name") or "").strip()
                gen = str(sparams.get("generator_type") or "").strip()
                key = (stype, col, gen)
            else:
                key = (stype, str(step.get("title") or step.get("id") or "").strip())

            if key not in seen:
                seen.add(key)
                deduped.append(step)
        return deduped

    @classmethod
    def _ensure_recipe_steps(
        cls, pool: DataPool, db: Optional[Session] = None
    ) -> List[Dict[str, Any]]:
        """Return deduplicated, credential-sanitized recipe steps or synthesize legacy ones."""
        meta = pool.metadata_json or {}
        steps = list(meta.get("recipe_steps") or [])
        if steps:
            deduped = cls._dedup_recipe_steps(steps)
            if len(deduped) != len(steps):
                meta_dict = dict(pool.metadata_json or {})
                meta_dict["recipe_steps"] = deduped
                pool.metadata_json = meta_dict
                if db:
                    try:
                        db.commit()
                    except Exception:
                        pass
            return cls._sanitize_recipe_steps(deduped)

        synthesized: List[Dict[str, Any]] = []
        if meta.get("sql_query"):
            synthesized.append({
                "id": "step_sql_init",
                "type": "sql_query",
                "title": (
                    f"SQL: {meta.get('connection_name') or 'Datenbank'} "
                    f"({meta.get('last_imported_rows') or pool.total_records} Zeilen)"
                ),
                "description": (meta.get("sql_query") or "").strip()[:100],
                "timestamp": meta.get("last_sql_sync") or (pool.created_at.isoformat() if pool.created_at else ""),
                "params": {
                    "connection_id": meta.get("connection_id"),
                    "connection_name": meta.get("connection_name"),
                    "sql_query": meta.get("sql_query"),
                    "mode": "append",
                    "rows_count": meta.get("last_imported_rows") or pool.total_records,
                },
            })
        elif meta.get("source_file"):
            synthesized.append({
                "id": "step_csv_init",
                "type": "csv_import",
                "title": f"Datei: {meta.get('source_file')}",
                "description": f"{len(pool.columns)} Spalten",
                "timestamp": meta.get("last_file_sync") or (pool.created_at.isoformat() if pool.created_at else ""),
                "params": {
                    "source_file": meta.get("source_file"),
                    "headers": [c.column_name for c in pool.columns],
                },
            })

        for col in pool.columns:
            if col.generator_type and col.generator_type != "none":
                synthesized.append({
                    "id": f"step_gen_{col.column_name}",
                    "type": "lua_generator",
                    "title": f"Lua: {col.column_name} ({col.generator_type})",
                    "description": f"Generator für Spalte {col.column_name}",
                    "timestamp": col.created_at.isoformat() if col.created_at else "",
                    "params": {
                        "column_name": col.column_name,
                        "generator_type": col.generator_type,
                        "generator_config": col.generator_config_json or {},
                    },
                })

        return cls._sanitize_recipe_steps(synthesized)

    @classmethod
    def list_recipes(
        cls, db: Session, project_id: Optional[uuid.UUID] = None
    ) -> List[DataPoolDTO]:
        """List archived/soft-deleted pool recipes for history inspection and rebuild."""
        query = db.query(DataPool)
        if project_id:
            query = query.filter(
                (DataPool.project_id == project_id) | (DataPool.scope == "shared")
            )
        pools = query.order_by(DataPool.updated_at.desc()).all()
        deleted_pools = [p for p in pools if (p.metadata_json or {}).get("is_deleted")]

        dtos: List[DataPoolDTO] = []
        for pool in deleted_pools:
            meta = cls._sanitize_pool_metadata(pool.metadata_json)
            meta["recipe_steps"] = cls._ensure_recipe_steps(pool, db=db)

            dtos.append(
                DataPoolDTO(
                    id=pool.id,
                    project_id=pool.project_id,
                    instance_id=pool.instance_id,
                    instance_name=pool.instance.name if pool.instance else "Default Instance",
                    name=pool.name,
                    format=pool.format,
                    scope=pool.scope,
                    target_script_name=pool.target_script_name,
                    description=pool.description,
                    total_records=pool.total_records,
                    columns=[
                        DataPoolColumnDTO(
                            id=c.id,
                            pool_id=c.pool_id,
                            column_name=c.column_name,
                            data_type=c.data_type,
                            generator_type=c.generator_type,
                            generator_config=c.generator_config_json or {},
                            total_items=c.total_items,
                            created_at=c.created_at,
                        )
                        for c in sorted(pool.columns, key=lambda x: x.column_name)
                    ],
                    prod_items_count=0,
                    metadata_json=meta,
                    created_at=pool.created_at,
                    updated_at=pool.updated_at,
                )
            )
        return dtos

    @classmethod
    def rebuild_pool(cls, db: Session, pool_id: uuid.UUID) -> Dict[str, Any]:
        """Rebuild a data pool in Master Redis from its recipe steps and clear is_deleted."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Datenpool-Rezept nicht gefunden.")

        meta = dict(pool.metadata_json or {})
        steps = cls._dedup_recipe_steps(list(meta.get("recipe_steps") or []))
        if not steps:
            steps = cls._ensure_recipe_steps(pool, db=db)
        meta["recipe_steps"] = steps

        # Reactivate pool before replaying steps.
        meta["is_deleted"] = False
        meta.pop("deleted_at", None)
        meta["last_rebuild_at"] = datetime.now(timezone.utc).isoformat()
        pool.metadata_json = meta
        db.commit()

        executed_steps: List[Dict[str, Any]] = []
        for step in steps:
            stype = step.get("type")
            sparams = step.get("params") or {}

            if stype == "sql_query":
                conn_id = sparams.get("connection_id")
                sql = sparams.get("sql_query")
                mode = sparams.get("mode") or "append"
                max_rows = sparams.get("max_rows") or 50000
                if conn_id and sql:
                    try:
                        res = cls.import_sql_query(
                            db,
                            sql_query=sql,
                            pool_id=pool.id,
                            connection_id=uuid.UUID(conn_id) if isinstance(conn_id, str) else conn_id,
                            mode=mode,
                            max_rows=max_rows,
                            record_step=False,
                        )
                        executed_steps.append({
                            "step_id": step.get("id"),
                            "status": "ok",
                            "total_rows": res.get("total_rows"),
                        })
                    except Exception as exc:
                        safe_err = _mask_connection_url(str(exc))
                        logger.error(f"Rebuild SQL Step failed: {safe_err}")
                        executed_steps.append({
                            "step_id": step.get("id"),
                            "status": "error",
                            "error": safe_err,
                        })

            elif stype == "lua_generator":
                col_name = sparams.get("column_name")
                gen_type = sparams.get("generator_type") or "none"
                gen_cfg = sparams.get("generator_config") or {}
                if col_name:
                    col = db.query(DataPoolColumn).filter(
                        DataPoolColumn.pool_id == pool.id,
                        DataPoolColumn.column_name == col_name,
                    ).first()
                    if not col:
                        col = DataPoolColumn(
                            pool_id=pool.id,
                            column_name=col_name,
                            data_type="virtual",
                            generator_type=gen_type,
                            generator_config_json=gen_cfg,
                            total_items=0,
                        )
                        db.add(col)
                    else:
                        col.data_type = "virtual"
                        col.generator_type = gen_type
                        col.generator_config_json = gen_cfg
                    db.commit()
                    executed_steps.append({
                        "step_id": step.get("id"),
                        "status": "ok",
                        "column": col_name,
                    })

            elif stype == "csv_import":
                headers = sparams.get("headers") or []
                for header in headers:
                    col = db.query(DataPoolColumn).filter(
                        DataPoolColumn.pool_id == pool.id,
                        DataPoolColumn.column_name == header,
                    ).first()
                    if not col:
                        col = DataPoolColumn(
                            pool_id=pool.id,
                            column_name=header,
                            data_type="reusable",
                            total_items=0,
                        )
                        db.add(col)
                db.commit()
                executed_steps.append({
                    "step_id": step.get("id"),
                    "status": "rebuilt_structure",
                    "headers": headers,
                })

        pool.total_records = sum(c.total_items for c in pool.columns)
        updated_meta = dict(pool.metadata_json or {})
        updated_meta["recipe_steps"] = steps
        pool.metadata_json = updated_meta
        db.commit()

        return {
            "status": "ok",
            "pool_id": str(pool.id),
            "pool_name": pool.name,
            "executed_steps": executed_steps,
            "total_records": pool.total_records,
        }

    @classmethod
    def run_recipe_step(
        cls, db: Session, pool_id: uuid.UUID, step_id: str
    ) -> Dict[str, Any]:
        """Re-execute a single recipe step on a pool by step ID."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Datenpool nicht gefunden.")
        steps = (pool.metadata_json or {}).get("recipe_steps") or []
        step = next((s for s in steps if s.get("id") == step_id), None)
        if not step:
            raise ValueError(f"Schritt '{step_id}' nicht im Rezept gefunden.")

        stype = step.get("type")
        sparams = step.get("params") or {}
        if stype == "sql_query":
            conn_id = sparams.get("connection_id")
            sql = sparams.get("sql_query")
            mode = sparams.get("mode") or "append"
            max_rows = sparams.get("max_rows") or 50000
            res = cls.import_sql_query(
                db,
                sql_query=sql,
                pool_id=pool.id,
                connection_id=uuid.UUID(conn_id) if isinstance(conn_id, str) else conn_id,
                mode=mode,
                max_rows=max_rows,
                record_step=False,
            )
            return {"status": "ok", "step_id": step_id, "result": res}
        return {"status": "ok", "step_id": step_id, "message": "Schritt überprüft"}

    @classmethod
    def clear_recipe_history(
        cls, db: Session, project_id: Optional[uuid.UUID] = None
    ) -> int:
        """Permanently purge all soft-deleted recipe pools from the database."""
        query = db.query(DataPool)
        if project_id:
            query = query.filter(
                (DataPool.project_id == project_id) | (DataPool.scope == "shared")
            )
        pools = query.all()
        deleted_pools = [p for p in pools if (p.metadata_json or {}).get("is_deleted")]
        count = len(deleted_pools)
        for pool in deleted_pools:
            db.delete(pool)
        db.commit()
        return count

    @classmethod
    def delete_recipe_permanent(cls, db: Session, pool_id: uuid.UUID) -> bool:
        """Permanently delete a single archived recipe pool."""
        return cls.delete_pool(db, pool_id, permanent=True)
