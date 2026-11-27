import io
import csv
import json
import time
import uuid
import random
import string
import logging
from pathlib import Path
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any, Optional, Tuple
import redis
from sqlalchemy.orm import Session
from sqlalchemy import create_engine as create_sql_engine, text

def _build_sql_engine(url: str, **kwargs):
    clean_url = url.strip()
    if clean_url.startswith("postgresql://") and not clean_url.startswith("postgresql+"):
        clean_url = "postgresql+psycopg2://" + clean_url[len("postgresql://"):]
    return create_sql_engine(clean_url, **kwargs)

from src.backend.db.models import RedisInstance, DataPool, DataPoolColumn, DatabaseConnection, LuaScriptFunction
from src.backend.models.testdata_dto import (
    RedisInstanceDTO,
    DataPoolDTO,
    DataPoolColumnDTO,
    CreateDataPoolRequest,
    UpdateDataPoolRequest,
    CreateColumnRequest,
    UpdateColumnRequest,
    ImportCsvRequest,
    ImportSqlQueryRequest,
    ReplicatePoolResponse,
    FeedBatchResponse,
    DatabaseConnectionDTO,
    CreateDatabaseConnectionRequest,
    TestDatabaseConnectionResponse,
    PreviewSqlQueryRequest,
    PreviewSqlQueryResponse,
    LuaScriptFunctionDTO,
    CreateLuaScriptRequest,
    UpdateLuaScriptRequest,
    TestLuaScriptRequest,
    TestLuaScriptResponse,
    RegisterDateFormatRequest,
    DateFormatDTO
)

logger = logging.getLogger("luprunner.tdm")


class TestdataService:
    DEFAULT_MASTER_URL = "redis://localhost:6382/0"
    DEFAULT_PROD_URL = "redis://localhost:6380/0"
    # Hash-Namespace im Master-Redis für im Wizard verwendete, nicht-standardisierte Datumsformate.
    DATE_FORMAT_KEY = "master:date_formats"
    DEFAULT_DOCKER_PROD_URL = "redis://luprunner-redis:6379/0"

    # ==========================================
    # 1. REDIS CLIENT FACTORY
    # ==========================================

    @classmethod
    def get_redis_clients(cls, db: Session, instance_id: Optional[uuid.UUID] = None) -> Tuple[redis.Redis, redis.Redis]:
        """Liefert ein Tupel (master_redis, prod_redis) für die angegebene oder Default-Instanz."""
        instance = None
        if instance_id:
            instance = db.query(RedisInstance).filter(RedisInstance.id == instance_id).first()
        if not instance:
            instance = db.query(RedisInstance).filter(RedisInstance.is_default == True).first()
        
        master_url = instance.master_url if instance else cls.DEFAULT_MASTER_URL
        prod_url = instance.prod_url if instance else cls.DEFAULT_PROD_URL

        # Timeout für schnelle Fehlererkennung
        r_master = redis.Redis.from_url(master_url, decode_responses=True, socket_timeout=3.0)
        r_prod = redis.Redis.from_url(prod_url, decode_responses=True, socket_timeout=3.0)
        return r_master, r_prod

    # ==========================================
    # 2. INSTANZEN-MANAGEMENT
    # ==========================================

    @classmethod
    def list_instances(cls, db: Session) -> List[RedisInstanceDTO]:
        instances = db.query(RedisInstance).order_by(RedisInstance.is_default.desc(), RedisInstance.name).all()
        result = []
        for inst in instances:
            status = "ONLINE"
            try:
                r = redis.Redis.from_url(inst.master_url, socket_timeout=1.0)
                r.ping()
            except Exception:
                status = "OFFLINE"
            result.append(
                RedisInstanceDTO(
                    id=inst.id,
                    name=inst.name,
                    master_url=inst.master_url,
                    prod_url=inst.prod_url,
                    docker_prod_url=inst.docker_prod_url,
                    is_default=inst.is_default,
                    status=status,
                    created_at=inst.created_at
                )
            )
        return result

    @classmethod
    def create_instance(
        cls,
        db: Session,
        name: str,
        master_url: Optional[str] = None,
        prod_url: Optional[str] = None,
        docker_prod_url: Optional[str] = None,
        is_default: bool = False
    ) -> RedisInstance:
        existing = db.query(RedisInstance).filter(RedisInstance.name == name).first()
        if existing:
            raise ValueError(f"Redis-Instanz mit Namen '{name}' existiert bereits.")
        
        inst = RedisInstance(
            name=name,
            master_url=master_url or cls.DEFAULT_MASTER_URL,
            prod_url=prod_url or cls.DEFAULT_PROD_URL,
            docker_prod_url=docker_prod_url or cls.DEFAULT_DOCKER_PROD_URL,
            is_default=is_default,
            status="ONLINE"
        )
        db.add(inst)
        db.commit()
        db.refresh(inst)
        return inst

    # ==========================================
    # 3. POOL- & SPALTEN-MANAGEMENT
    # ==========================================

    @classmethod
    def list_pools(cls, db: Session, project_id: Optional[uuid.UUID] = None, include_deleted: bool = False) -> List[DataPoolDTO]:
        query = db.query(DataPool)
        if project_id:
            query = query.filter((DataPool.project_id == project_id) | (DataPool.scope == "shared"))
        pools = query.order_by(DataPool.scope.desc(), DataPool.name).all()
        if not include_deleted:
            pools = [p for p in pools if not (p.metadata_json or {}).get("is_deleted")]

        dtos = []
        for p in pools:
            cols_dto = [
                DataPoolColumnDTO(
                    id=c.id,
                    pool_id=c.pool_id,
                    column_name=c.column_name,
                    data_type=c.data_type,
                    generator_type=c.generator_type,
                    generator_config=c.generator_config_json or {},
                    total_items=c.total_items,
                    created_at=c.created_at
                )
                for c in sorted(p.columns, key=lambda x: x.column_name)
            ]

            # Prod-Zähler abfragen
            prod_count = 0
            try:
                _, r_prod = cls.get_redis_clients(db, p.instance_id)
                for c in p.columns:
                    if c.data_type == "unique":
                        prod_key = f"prod:pool:{p.name}:col:{c.column_name}:unique"
                        prod_count += r_prod.llen(prod_key)
                    elif c.data_type == "reusable":
                        prod_key = f"prod:pool:{p.name}:col:{c.column_name}:reusable"
                        prod_count += r_prod.llen(prod_key)
            except Exception:
                pass

            meta = dict(p.metadata_json or {})
            steps = cls._ensure_recipe_steps(p, db=db)
            meta["recipe_steps"] = steps

            dtos.append(
                DataPoolDTO(
                    id=p.id,
                    project_id=p.project_id,
                    instance_id=p.instance_id,
                    instance_name=p.instance.name if p.instance else "Default Instance",
                    name=p.name,
                    format=p.format,
                    scope=p.scope,
                    target_script_name=p.target_script_name,
                    description=p.description,
                    total_records=sum(c.total_items for c in p.columns),
                    columns=cols_dto,
                    prod_items_count=prod_count,
                    metadata_json=meta,
                    created_at=p.created_at,
                    updated_at=p.updated_at
                )
            )
        return dtos

    @classmethod
    def _dedup_recipe_steps(cls, steps: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Entfernt identische Schritte aus dem Rezept, um Verdoppelungen zu verhindern."""
        seen = set()
        deduped = []
        for s in steps:
            stype = s.get("type")
            sparams = s.get("params") or {}
            if stype == "sql_query":
                cid = str(sparams.get("connection_id") or sparams.get("connection_name") or "").strip()
                sql = (sparams.get("sql_query") or s.get("description") or "").strip()
                key = (stype, cid, sql)
            elif stype == "csv_import":
                src = str(sparams.get("source_file") or s.get("title") or "").strip()
                hdrs = tuple(sorted(sparams.get("headers") or []))
                key = (stype, src, hdrs)
            elif stype == "lua_generator":
                col = str(sparams.get("column_name") or "").strip()
                gen = str(sparams.get("generator_type") or "").strip()
                key = (stype, col, gen)
            else:
                key = (stype, str(s.get("title") or s.get("id") or "").strip())

            if key not in seen:
                seen.add(key)
                deduped.append(s)
        return deduped

    @classmethod
    def _ensure_recipe_steps(cls, p: DataPool, db: Optional[Session] = None) -> List[Dict[str, Any]]:
        """Liefert oder rekonstruiert die sequentiellen Bauplan-Schritte (Recipe Steps) für eine Tabelle."""
        meta = p.metadata_json or {}
        steps = list(meta.get("recipe_steps") or [])
        if steps:
            deduped = cls._dedup_recipe_steps(steps)
            if len(deduped) != len(steps):
                meta_dict = dict(p.metadata_json or {})
                meta_dict["recipe_steps"] = deduped
                p.metadata_json = meta_dict
                if db:
                    try:
                        db.commit()
                    except Exception:
                        pass
            return deduped

        synthesized = []
        # SQL-Import Schritt
        if meta.get("sql_query"):
            synthesized.append({
                "id": "step_sql_init",
                "type": "sql_query",
                "title": f"SQL: {meta.get('connection_name') or 'Datenbank'} ({meta.get('last_imported_rows') or p.total_records} Zeilen)",
                "description": (meta.get("sql_query") or "").strip()[:100],
                "timestamp": meta.get("last_sql_sync") or (p.created_at.isoformat() if p.created_at else ""),
                "params": {
                    "connection_id": meta.get("connection_id"),
                    "connection_name": meta.get("connection_name"),
                    "sql_query": meta.get("sql_query"),
                    "mode": "append",
                    "rows_count": meta.get("last_imported_rows") or p.total_records
                }
            })
        elif meta.get("source_file"):
            synthesized.append({
                "id": "step_csv_init",
                "type": "csv_import",
                "title": f"Datei: {meta.get('source_file')}",
                "description": f"{len(p.columns)} Spalten",
                "timestamp": meta.get("last_file_sync") or (p.created_at.isoformat() if p.created_at else ""),
                "params": {
                    "source_file": meta.get("source_file"),
                    "headers": [c.column_name for c in p.columns]
                }
            })

        for c in p.columns:
            if c.generator_type and c.generator_type != "none":
                synthesized.append({
                    "id": f"step_gen_{c.column_name}",
                    "type": "lua_generator",
                    "title": f"Lua: {c.column_name} ({c.generator_type})",
                    "description": f"Generator für Spalte {c.column_name}",
                    "timestamp": c.created_at.isoformat() if c.created_at else "",
                    "params": {
                        "column_name": c.column_name,
                        "generator_type": c.generator_type,
                        "generator_config": c.generator_config_json or {}
                    }
                })

        return synthesized

    @classmethod
    def get_pool(cls, db: Session, pool_id: uuid.UUID) -> DataPoolDTO:
        p = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not p:
            raise ValueError("Testdaten-Pool nicht gefunden.")
        cols_dto = [
            DataPoolColumnDTO(
                id=c.id,
                pool_id=c.pool_id,
                column_name=c.column_name,
                data_type=c.data_type,
                generator_type=c.generator_type,
                generator_config=c.generator_config_json or {},
                total_items=c.total_items,
                created_at=c.created_at
            )
            for c in sorted(p.columns, key=lambda x: x.column_name)
        ]
        meta = dict(p.metadata_json or {})
        meta["recipe_steps"] = cls._ensure_recipe_steps(p, db=db)

        return DataPoolDTO(
            id=p.id,
            project_id=p.project_id,
            instance_id=p.instance_id,
            instance_name=p.instance.name if p.instance else "Default Instance",
            name=p.name,
            format=p.format,
            scope=p.scope,
            target_script_name=p.target_script_name,
            description=p.description,
            total_records=sum(c.total_items for c in p.columns),
            columns=cols_dto,
            metadata_json=meta,
            created_at=p.created_at,
            updated_at=p.updated_at
        )

    @classmethod
    def create_pool(cls, db: Session, req: CreateDataPoolRequest) -> DataPool:
        existing = db.query(DataPool).filter(DataPool.name == req.name.strip()).first()
        if existing:
            raise ValueError(f"Tabelle/Pool mit dem Namen '{req.name}' existiert bereits.")

        # Default-Instanz ermitteln
        inst_id = req.instance_id
        if not inst_id:
            def_inst = db.query(RedisInstance).filter(RedisInstance.is_default == True).first()
            if def_inst:
                inst_id = def_inst.id

        pool = DataPool(
            name=req.name.strip(),
            project_id=req.project_id,
            instance_id=inst_id,
            scope=req.scope or "shared",
            target_script_name=req.target_script_name,
            description=req.description,
            format="columnar"
        )
        db.add(pool)
        db.flush()

        if req.columns:
            r_master, _ = cls.get_redis_clients(db, pool.instance_id)
            for col_req in req.columns:
                col = DataPoolColumn(
                    pool_id=pool.id,
                    column_name=col_req.column_name.strip(),
                    data_type=col_req.data_type,
                    generator_type=col_req.generator_type or "none",
                    generator_config_json=col_req.generator_config or {},
                    total_items=len(col_req.initial_values or [])
                )
                db.add(col)
                if col_req.initial_values and col_req.data_type != "virtual":
                    key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
                    r_master.rpush(key, *col_req.initial_values)

        db.commit()
        db.refresh(pool)
        return pool

    @classmethod
    def update_pool(cls, db: Session, pool_id: uuid.UUID, req: UpdateDataPoolRequest) -> DataPoolDTO:
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Tabelle/Pool nicht gefunden.")

        old_name = pool.name
        new_name = req.name.strip() if req.name and req.name.strip() else None

        if new_name and new_name != old_name:
            existing = db.query(DataPool).filter(DataPool.name == new_name, DataPool.id != pool.id).first()
            if existing:
                raise ValueError(f"Eine Tabelle mit dem Namen '{new_name}' existiert bereits.")

            r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)
            for c in pool.columns:
                for dtype in ["unique", "reusable"]:
                    old_m_key = f"pool:{old_name}:col:{c.column_name}:{dtype}"
                    new_m_key = f"pool:{new_name}:col:{c.column_name}:{dtype}"
                    try:
                        if r_master.exists(old_m_key):
                            r_master.rename(old_m_key, new_m_key)
                    except Exception:
                        pass

                    old_p_key = f"prod:pool:{old_name}:col:{c.column_name}:{dtype}"
                    new_p_key = f"prod:pool:{new_name}:col:{c.column_name}:{dtype}"
                    try:
                        if r_prod.exists(old_p_key):
                            r_prod.rename(old_p_key, new_p_key)
                    except Exception:
                        pass

            pool.name = new_name

        if req.description is not None:
            pool.description = req.description
        if req.scope is not None:
            pool.scope = req.scope
        if req.target_script_name is not None:
            pool.target_script_name = req.target_script_name

        pool.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(pool)
        return cls.get_pool(db, pool.id)

    @classmethod
    def delete_pool(cls, db: Session, pool_id: uuid.UUID, permanent: bool = False) -> bool:
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            return False
        
        # Redis Keys leeren
        try:
            r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)
            m_keys = r_master.keys(f"pool:{pool.name}:*")
            if m_keys:
                r_master.delete(*m_keys)
            p_keys = r_prod.keys(f"prod:pool:{pool.name}:*")
            if p_keys:
                r_prod.delete(*p_keys)
        except Exception as e:
            logger.warning(f"Konnte Redis-Keys für Pool {pool.name} nicht löschen: {e}")

        if permanent:
            db.delete(pool)
            db.commit()
            return True

        # Soft-Delete / Bauplan in Historie archivieren für Rebuild:
        meta = dict(pool.metadata_json or {})
        meta["is_deleted"] = True
        meta["deleted_at"] = datetime.now(timezone.utc).isoformat()
        pool.metadata_json = meta
        pool.total_records = 0
        pool.updated_at = datetime.now(timezone.utc)
        db.commit()
        return True

    @classmethod
    def list_recipes(cls, db: Session, project_id: Optional[uuid.UUID] = None) -> List[DataPoolDTO]:
        """Liefert archivierte / gelöschte Tabellen-Baupläne zur Historienansicht und zum Rebuilden."""
        query = db.query(DataPool)
        if project_id:
            query = query.filter((DataPool.project_id == project_id) | (DataPool.scope == "shared"))
        pools = query.order_by(DataPool.updated_at.desc()).all()
        deleted_pools = [p for p in pools if (p.metadata_json or {}).get("is_deleted")]
        
        dtos = []
        for p in deleted_pools:
            meta = dict(p.metadata_json or {})
            meta["recipe_steps"] = cls._ensure_recipe_steps(p, db=db)

            dtos.append(
                DataPoolDTO(
                    id=p.id,
                    project_id=p.project_id,
                    instance_id=p.instance_id,
                    instance_name=p.instance.name if p.instance else "Default Instance",
                    name=p.name,
                    format=p.format,
                    scope=p.scope,
                    target_script_name=p.target_script_name,
                    description=p.description,
                    total_records=p.total_records,
                    columns=[
                        DataPoolColumnDTO(
                            id=c.id,
                            pool_id=c.pool_id,
                            column_name=c.column_name,
                            data_type=c.data_type,
                            generator_type=c.generator_type,
                            generator_config=c.generator_config_json or {},
                            total_items=c.total_items,
                            created_at=c.created_at
                        )
                        for c in sorted(p.columns, key=lambda x: x.column_name)
                    ],
                    prod_items_count=0,
                    metadata_json=meta,
                    created_at=p.created_at,
                    updated_at=p.updated_at
                )
            )
        return dtos

    @classmethod
    def rebuild_pool(cls, db: Session, pool_id: uuid.UUID) -> Dict[str, Any]:
        """
        Baut einen Datenpool basierend auf seiner Rezept-Historie (recipe_steps) in Redis vollständig neu auf.
        Setzt is_deleted = False zurück.
        """
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Datenpool-Rezept nicht gefunden.")

        meta = dict(pool.metadata_json or {})
        steps = cls._dedup_recipe_steps(list(meta.get("recipe_steps") or []))
        if not steps:
            steps = cls._ensure_recipe_steps(pool, db=db)
        meta["recipe_steps"] = steps
        
        # 1. Pool wieder als aktiv markieren
        meta["is_deleted"] = False
        if "deleted_at" in meta:
            del meta["deleted_at"]
        meta["last_rebuild_at"] = datetime.now(timezone.utc).isoformat()
        pool.metadata_json = meta
        db.commit()

        # 2. Schritte sequentiell ausführen
        executed_steps = []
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
                            record_step=False
                        )
                        executed_steps.append({"step_id": step.get("id"), "status": "ok", "total_rows": res.get("total_rows")})
                    except Exception as e:
                        logger.error(f"Rebuild SQL Step failed: {e}")
                        executed_steps.append({"step_id": step.get("id"), "status": "error", "error": str(e)})

            elif stype == "lua_generator":
                col_name = sparams.get("column_name")
                gen_type = sparams.get("generator_type") or "none"
                gen_cfg = sparams.get("generator_config") or {}
                if col_name:
                    col = db.query(DataPoolColumn).filter(
                        DataPoolColumn.pool_id == pool.id,
                        DataPoolColumn.column_name == col_name
                    ).first()
                    if not col:
                        col = DataPoolColumn(
                            pool_id=pool.id,
                            column_name=col_name,
                            data_type="virtual",
                            generator_type=gen_type,
                            generator_config_json=gen_cfg,
                            total_items=0
                        )
                        db.add(col)
                    else:
                        col.data_type = "virtual"
                        col.generator_type = gen_type
                        col.generator_config_json = gen_cfg
                    db.commit()
                    executed_steps.append({"step_id": step.get("id"), "status": "ok", "column": col_name})

            elif stype == "csv_import":
                headers = sparams.get("headers") or []
                for h in headers:
                    c = db.query(DataPoolColumn).filter(
                        DataPoolColumn.pool_id == pool.id,
                        DataPoolColumn.column_name == h
                    ).first()
                    if not c:
                        c = DataPoolColumn(
                            pool_id=pool.id,
                            column_name=h,
                            data_type="reusable",
                            total_items=0
                        )
                        db.add(c)
                db.commit()
                executed_steps.append({"step_id": step.get("id"), "status": "rebuilt_structure", "headers": headers})

        # Recalculate total records
        pool.total_records = sum(c.total_items for c in pool.columns)
        m = dict(pool.metadata_json or {})
        m["recipe_steps"] = steps
        pool.metadata_json = m
        db.commit()

        return {
            "status": "ok",
            "pool_id": str(pool.id),
            "pool_name": pool.name,
            "executed_steps": executed_steps,
            "total_records": pool.total_records
        }

    @classmethod
    def run_recipe_step(cls, db: Session, pool_id: uuid.UUID, step_id: str) -> Dict[str, Any]:
        """Führt einen einzelnen Schritt aus der Rezept-Historie gezielt erneut aus."""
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
                record_step=False
            )
            return {"status": "ok", "step_id": step_id, "result": res}
        return {"status": "ok", "step_id": step_id, "message": "Schritt überprüft"}

    @classmethod
    def clear_recipe_history(cls, db: Session, project_id: Optional[uuid.UUID] = None) -> int:
        """Löscht alle archivierten / gelöschten Rezepte endgültig aus der Datenbank."""
        query = db.query(DataPool)
        if project_id:
            query = query.filter((DataPool.project_id == project_id) | (DataPool.scope == "shared"))
        pools = query.all()
        deleted_pools = [p for p in pools if (p.metadata_json or {}).get("is_deleted")]
        count = len(deleted_pools)
        for p in deleted_pools:
            db.delete(p)
        db.commit()
        return count

    @classmethod
    def delete_recipe_permanent(cls, db: Session, pool_id: uuid.UUID) -> bool:
        """Löscht ein bestimmtes archiviertes Rezept endgültig."""
        return cls.delete_pool(db, pool_id, permanent=True)

    # ==========================================
    # 4. SPALTEN CRUD & DATEN-ABFRAGE
    # ==========================================

    @classmethod
    def add_column(cls, db: Session, pool_id: uuid.UUID, req: CreateColumnRequest) -> DataPoolColumn:
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Testdaten-Pool nicht gefunden.")

        col_name = req.column_name.strip()
        existing = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == col_name
        ).first()
        if existing:
            raise ValueError(f"Spalte '{col_name}' existiert bereits in Tabelle '{pool.name}'.")

        col = DataPoolColumn(
            pool_id=pool.id,
            column_name=col_name,
            data_type=req.data_type,
            generator_type=req.generator_type or "none",
            generator_config_json=req.generator_config or {},
            total_items=len(req.initial_values or [])
        )
        db.add(col)

        if req.initial_values and req.data_type != "virtual":
            r_master, _ = cls.get_redis_clients(db, pool.instance_id)
            key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            r_master.rpush(key, *req.initial_values)

        meta = dict(pool.metadata_json or {})
        recipe_steps = list(meta.get("recipe_steps") or [])
        if req.generator_type and req.generator_type != "none":
            recipe_steps.append({
                "id": f"step_lua_{uuid.uuid4().hex[:8]}",
                "type": "lua_generator",
                "title": f"Lua: {col_name} ({req.generator_type})",
                "description": f"Generator für Spalte {col_name}",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "params": {
                    "column_name": col_name,
                    "generator_type": req.generator_type,
                    "generator_config": req.generator_config or {}
                }
            })
            meta["recipe_steps"] = recipe_steps
            pool.metadata_json = meta
        elif req.initial_values:
            recipe_steps.append({
                "id": f"step_manual_{uuid.uuid4().hex[:8]}",
                "type": "manual_data",
                "title": f"Manuell: {col_name} ({len(req.initial_values)} Werte)",
                "description": f"Manuelle Spalte {col_name}",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "params": {
                    "column_name": col_name,
                    "data_type": req.data_type,
                    "count": len(req.initial_values)
                }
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
        generator_config: Dict[str, Any]
    ) -> DataPoolColumn:
        """Aktualisiert den Generator oder das Lua-Skript einer bestehenden virtuellen Spalte."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Pool nicht gefunden.")
        col = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == column_name
        ).first()
        if not col:
            raise ValueError(f"Spalte '{column_name}' nicht gefunden.")
        col.data_type = "virtual"
        col.generator_type = generator_type
        col.generator_config_json = generator_config

        meta = dict(pool.metadata_json or {})
        recipe_steps = list(meta.get("recipe_steps") or [])
        found = False
        for s in recipe_steps:
            if s.get("type") == "lua_generator" and (s.get("params") or {}).get("column_name") == column_name:
                s["title"] = f"Lua: {column_name} ({generator_type})"
                s["description"] = f"Generator für Spalte {column_name}"
                s["params"] = {
                    "column_name": column_name,
                    "generator_type": generator_type,
                    "generator_config": generator_config or {}
                }
                s["timestamp"] = datetime.now(timezone.utc).isoformat()
                found = True
                break
        if not found:
            recipe_steps.append({
                "id": f"step_lua_{uuid.uuid4().hex[:8]}",
                "type": "lua_generator",
                "title": f"Lua: {column_name} ({generator_type})",
                "description": f"Generator für Spalte {column_name}",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "params": {
                    "column_name": column_name,
                    "generator_type": generator_type,
                    "generator_config": generator_config or {}
                }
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
        limit: int = 50
    ) -> Dict[str, Any]:
        """Liest eine Seite von Daten für eine Spalte aus Master-Redis."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Pool nicht gefunden.")
        col = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == column_name
        ).first()
        if not col:
            raise ValueError(f"Spalte '{column_name}' nicht gefunden.")

        if col.data_type == "virtual":
            # Vorschau virtueller Werte generieren
            preview_items = [
                cls.generate_virtual_value(col.generator_type, col.generator_config_json or {}, i + offset + 1)
                for i in range(limit)
            ]
            return {
                "column_name": col.column_name,
                "data_type": "virtual",
                "total_items": 1000000,
                "offset": offset,
                "limit": limit,
                "items": preview_items
            }

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
        total = r_master.llen(key)
        items = r_master.lrange(key, offset, offset + limit - 1)

        # Synchronisiere total_items in DB falls abweichend
        if total != col.total_items:
            col.total_items = total
            db.commit()

        return {
            "column_name": col.column_name,
            "data_type": col.data_type,
            "total_items": total,
            "offset": offset,
            "limit": limit,
            "items": items
        }

    @classmethod
    def append_column_value(cls, db: Session, pool_id: uuid.UUID, column_name: str, value: str) -> int:
        """Hängt einen einzelnen Wert an das Ende einer Spalte an (RPUSH)."""
        return cls.insert_column_value(db, pool_id, column_name, index=-1, value=value)

    @classmethod
    def insert_column_value(
        cls, db: Session, pool_id: uuid.UUID, column_name: str, index: int, value: str
    ) -> int:
        """
        Fügt einen Wert an Index ein:
        - index == 0: Oben einfügen (LPUSH), alle anderen rücken nach unten.
        - index == -1 oder index >= total: Unten anhängen (RPUSH).
        - 0 < index < total: Dazwischen einfügen, alle ab index rücken nach unten.
        """
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        col = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == column_name
        ).first()
        if not col or col.data_type == "virtual":
            raise ValueError("Ungültige Spalte für manuellen Eintrag.")

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
        total = r_master.llen(key)

        if index == 0:
            new_len = r_master.lpush(key, value)
        elif index < 0 or index >= total:
            new_len = r_master.rpush(key, value)
        else:
            # Atomares Lua-Script: fügt an index ein und schiebt alle nachfolgenden nach unten
            lua_insert = """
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
            new_len = int(r_master.eval(lua_insert, 1, key, index, value))

        col.total_items = new_len
        db.commit()
        return new_len

    @classmethod
    def update_column_value(cls, db: Session, pool_id: uuid.UUID, column_name: str, index: int, value: str) -> bool:
        """Aktualisiert einen Wert an einem bestimmten Index."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        col = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == column_name
        ).first()
        if not col or col.data_type == "virtual":
            raise ValueError("Ungültige Spalte für Update.")

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
        r_master.lset(key, index, value)
        return True

    @classmethod
    def delete_column_value(cls, db: Session, pool_id: uuid.UUID, column_name: str, index: int) -> bool:
        """Entfernt einen Wert an Index; darunterliegende Werte rücken automatisch nach oben nach."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        col = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == column_name
        ).first()
        if not col or col.data_type == "virtual":
            return False

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
        lua_del = """
        local key = KEYS[1]
        local index = tonumber(ARGV[1])
        local marker = '__DEL_TEMP_' .. tostring(redis.call('TIME')[1]) .. '_' .. tostring(redis.call('TIME')[2])
        redis.call('LSET', key, index, marker)
        redis.call('LREM', key, 1, marker)
        return redis.call('LLEN', key)
        """
        new_len = int(r_master.eval(lua_del, 1, key, index))
        col.total_items = new_len
        db.commit()
        return True

    @classmethod
    def rename_column(cls, db: Session, pool_id: uuid.UUID, old_name: str, new_name: str) -> DataPoolColumn:
        """Benennt eine Spalte um und aktualisiert die Redis-Keys."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Pool nicht gefunden.")

        col = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == old_name
        ).first()
        if not col:
            raise ValueError(f"Spalte '{old_name}' nicht gefunden.")

        clean_new = new_name.strip()
        if not clean_new:
            raise ValueError("Neuer Spaltenname darf nicht leer sein.")

        existing = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == clean_new
        ).first()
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
        """Löscht eine Spalte und deren Redis-Keys."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            return False

        col = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == column_name
        ).first()
        if not col:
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
        """Liefert das strukturierte Data Grid (Spalten & Zeilen mit Paging) für den mittleren Editor."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Testdaten-Pool nicht gefunden.")

        r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)
        cols = sorted(pool.columns, key=lambda c: c.column_name)

        page = max(1, page)
        page_size = max(1, min(page_size, 200))
        offset = (page - 1) * page_size

        grid_cols = []
        max_items = 0
        col_slices: Dict[str, List[str]] = {}

        for c in cols:
            latest_val = None
            if c.data_type == "virtual":
                if c.generator_type == "seq":
                    seq_key = f"prod:pool:{pool.name}:col:{c.column_name}:seq"
                    latest_val = r_prod.get(seq_key)
                    if latest_val is None:
                        cfg = c.generator_config_json or {}
                        latest_val = f"{cfg.get('prefix', '')}{cfg.get('start', 1)}"
                elif c.generator_type == "lua_lib":
                    cfg = c.generator_config_json or {}
                    script_id = cfg.get("script_id")
                    script_name = cfg.get("script_name")
                    lua_fn = None
                    if script_id:
                        try:
                            lua_fn = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == uuid.UUID(str(script_id))).first()
                        except Exception:
                            pass
                    if not lua_fn and script_name:
                        lua_fn = db.query(LuaScriptFunction).filter(LuaScriptFunction.name == script_name).first()
                    if lua_fn:
                        keys = [str(k).replace("{pool}", pool.name).replace("{col}", c.column_name) for k in cfg.get("keys", [])]
                        argv = [str(a).replace("{pool}", pool.name).replace("{col}", c.column_name) for a in cfg.get("argv", [])]
                        try:
                            res = r_master.eval(lua_fn.script_code, len(keys), *(keys + argv))
                            latest_val = str(res)
                        except Exception as e:
                            latest_val = f"ERR_LUA: {e}"
                    else:
                        latest_val = "ERR_LUA_NOT_FOUND"
                elif c.generator_type in ("lua", "custom_lua") or (c.generator_config_json and (c.generator_config_json.get("lua_script") or c.generator_config_json.get("script_code"))):
                    cfg = c.generator_config_json or {}
                    code = cfg.get("lua_script") or cfg.get("script_code") or ""
                    keys = [str(k).replace("{pool}", pool.name).replace("{col}", c.column_name) for k in cfg.get("keys", [])]
                    argv = [str(a).replace("{pool}", pool.name).replace("{col}", c.column_name) for a in cfg.get("argv", [])]
                    if code:
                        try:
                            res = r_master.eval(code, len(keys), *(keys + argv))
                            latest_val = str(res)
                        except Exception as e:
                            latest_val = f"ERR_LUA: {e}"
                    else:
                        latest_val = "ERR_LUA_EMPTY"
                else:
                    latest_val = str(cls.generate_virtual_value(c.generator_type, c.generator_config_json or {}))
                
                total = 0
                col_slices[c.column_name] = [latest_val] * page_size
            else:
                m_key = f"pool:{pool.name}:col:{c.column_name}:{c.data_type}"
                total = r_master.llen(m_key)
                if total > max_items:
                    max_items = total
                col_slices[c.column_name] = r_master.lrange(m_key, offset, offset + page_size - 1)

            grid_cols.append({
                "id": str(c.id),
                "column_name": c.column_name,
                "data_type": c.data_type,
                "generator_type": c.generator_type,
                "generator_config": c.generator_config_json or {},
                "total_items": total,
                "latest_virtual_value": latest_val
            })

        # Zeilen für Data Grid zusammensetzen
        rows = []
        rows_on_this_page = min(page_size, max(0, max_items - offset)) if max_items > 0 else (1 if any(c["data_type"] == "virtual" for c in grid_cols) else 0)

        for i in range(rows_on_this_page):
            row_dict = {"_row_index": offset + i + 1}
            for c in grid_cols:
                name = c["column_name"]
                slice_data = col_slices.get(name, [])
                row_dict[name] = slice_data[i] if i < len(slice_data) else ""
            rows.append(row_dict)

        total_pages = max(1, (max_items + page_size - 1) // page_size) if max_items > 0 else 1

        # Prod items count
        prod_count = 0
        try:
            for c in cols:
                if c.data_type in ["unique", "reusable"]:
                    prod_count += r_prod.llen(f"prod:pool:{pool.name}:col:{c.column_name}:{c.data_type}")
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
            "prod_items_count": prod_count
        }

    # ==========================================
    # 5. IMPORT-ENGINE (CSV / TSV / SQL)
    # ==========================================

    @classmethod
    def import_csv(
        cls,
        db: Session,
        pool_id: Optional[uuid.UUID],
        csv_content: str,
        delimiter: Optional[str] = None,
        mode: str = "append",
        has_header: bool = True,
        new_pool_name: Optional[str] = None,
        scope: str = "shared",
        target_script_name: Optional[str] = None,
        column_types: Optional[Dict[str, str]] = None,
        source_file: Optional[str] = None,
        record_step: bool = True
    ) -> Dict[str, Any]:
        """
        Importiert CSV/TSV-Daten:
        - Unterstützt Import in bestehende ODER neue Tabelle (new_pool_name).
        - Filtert leere Werte komplett aus (keine leeren Werte in Redis).
        - Erkennt Header oder generiert column_001...
        """
        if new_pool_name and new_pool_name.strip():
            pool_req = CreateDataPoolRequest(
                name=new_pool_name.strip(),
                scope=scope or "shared",
                target_script_name=target_script_name
            )
            pool = cls.create_pool(db, pool_req)
            pool_id = pool.id
        else:
            pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
            if not pool:
                raise ValueError("Ziel-Tabelle nicht gefunden.")

        column_types = column_types or {}

        if not delimiter:
            first_line = csv_content.strip().split("\n")[0]
            if "\t" in first_line:
                delimiter = "\t"
            elif ";" in first_line:
                delimiter = ";"
            elif "|" in first_line:
                delimiter = "|"
            else:
                delimiter = ","

        reader = csv.reader(io.StringIO(csv_content), delimiter=delimiter)
        try:
            raw_first_row = next(reader)
        except StopIteration:
            raise ValueError("CSV-Inhalt ist leer.")

        if has_header:
            headers = [h.strip().replace('"', '').replace("'", "") for h in raw_first_row]
            headers = [h if h else f"column_{i+1:03d}" for i, h in enumerate(headers)]
            data_rows = list(reader)
        else:
            headers = [f"column_{i+1:03d}" for i in range(len(raw_first_row))]
            data_rows = [raw_first_row] + list(reader)

        # Spaltenwerte sammeln & LEERE WERTE FILTERN
        columns_data: Dict[str, List[str]] = {h: [] for h in headers}
        for row in data_rows:
            for i, h in enumerate(headers):
                if i < len(row):
                    val = row[i].strip()
                    if val != "":
                        columns_data[h].append(val)

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        imported_stats = {}

        for h in headers:
            items = columns_data[h]
            col = db.query(DataPoolColumn).filter(
                DataPoolColumn.pool_id == pool.id,
                DataPoolColumn.column_name == h
            ).first()

            if not col:
                dtype = column_types.get(h)
                if not dtype:
                    if any(x in h.lower() for x in ["id", "code", "token", "iban", "card", "uuid"]):
                        dtype = "unique"
                    else:
                        dtype = "reusable"

                col = DataPoolColumn(
                    pool_id=pool.id,
                    column_name=h,
                    data_type=dtype,
                    generator_type="none",
                    generator_config_json={},
                    total_items=0
                )
                db.add(col)
                db.flush()

            key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            if mode == "drop":
                r_master.delete(key)
                col.total_items = 0

            if items:
                pipe = r_master.pipeline()
                batch_size = 5000
                for i in range(0, len(items), batch_size):
                    pipe.rpush(key, *items[i:i + batch_size])
                pipe.execute()

            col.total_items = r_master.llen(key)
            imported_stats[h] = {
                "added": len(items),
                "total": col.total_items,
                "type": col.data_type
            }

        meta = dict(pool.metadata_json or {})
        if source_file:
            meta["source_type"] = "file"
            meta["source_file"] = source_file
            meta["last_file_sync"] = datetime.now(timezone.utc).isoformat()
            meta["imported_rows"] = len(data_rows)

        if record_step:
            recipe_steps = list(meta.get("recipe_steps") or [])
            recipe_steps.append({
                "id": f"step_csv_{uuid.uuid4().hex[:8]}",
                "type": "csv_import",
                "title": f"Datei: {source_file or 'CSV/TSV Import'} ({len(data_rows)} Zeilen)",
                "description": f"{len(headers)} Spalten: {', '.join(headers[:4])}{'...' if len(headers) > 4 else ''}",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "params": {
                    "source_file": source_file,
                    "delimiter": delimiter,
                    "has_header": has_header,
                    "headers": headers,
                    "mode": mode,
                    "rows_count": len(data_rows)
                }
            })
            meta["recipe_steps"] = cls._dedup_recipe_steps(recipe_steps)
        pool.metadata_json = meta

        pool.updated_at = datetime.now(timezone.utc)
        db.commit()

        return {
            "status": "ok",
            "pool_id": str(pool.id),
            "pool_name": pool.name,
            "mode": mode,
            "has_header": has_header,
            "delimiter": delimiter,
            "imported_columns": headers,
            "stats": imported_stats
        }

    @classmethod
    def export_csv(cls, db: Session, pool_id: uuid.UUID) -> str:
        """Exportiert die gesamte Tabelle als CSV-String."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Pool nicht gefunden.")

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        cols = sorted(pool.columns, key=lambda c: c.column_name)
        headers = [c.column_name for c in cols]

        col_data = {}
        max_rows = 0
        for c in cols:
            if c.data_type == "virtual":
                col_data[c.column_name] = [c.generator_type]
            else:
                key = f"pool:{pool.name}:col:{c.column_name}:{c.data_type}"
                items = r_master.lrange(key, 0, -1)
                col_data[c.column_name] = items
                if len(items) > max_rows:
                    max_rows = len(items)

        output = io.StringIO()
        writer = csv.writer(output, delimiter=",")
        writer.writerow(headers)

        for i in range(max_rows):
            row = []
            for c in cols:
                items = col_data[c.column_name]
                row.append(items[i] if i < len(items) else "")
            writer.writerow(row)

        return output.getvalue()

    @classmethod
    def export_full_backup(cls, db: Session) -> Dict[str, Any]:
        """Erstellt ein vollständiges Backup aller Pools, Spalten und Daten."""
        pools = db.query(DataPool).all()
        backup = {"exported_at": datetime.now(timezone.utc).isoformat(), "pools": []}

        for p in pools:
            r_master, _ = cls.get_redis_clients(db, p.instance_id)
            p_dict = {
                "name": p.name,
                "scope": p.scope,
                "target_script_name": p.target_script_name,
                "description": p.description,
                "columns": []
            }
            for c in p.columns:
                c_dict = {
                    "column_name": c.column_name,
                    "data_type": c.data_type,
                    "generator_type": c.generator_type,
                    "generator_config": c.generator_config_json or {},
                    "values": []
                }
                if c.data_type != "virtual":
                    key = f"pool:{p.name}:col:{c.column_name}:{c.data_type}"
                    c_dict["values"] = r_master.lrange(key, 0, -1)
                p_dict["columns"].append(c_dict)
            backup["pools"].append(p_dict)

        return backup

    # ==========================================
    # 5.1 DB-VERBINDUNGEN & SQL QUERY ENGINE
    # ==========================================

    @classmethod
    def list_db_connections(cls, db: Session) -> List[DatabaseConnectionDTO]:
        conns = db.query(DatabaseConnection).order_by(DatabaseConnection.name).all()
        if not conns:
            # Standard-Verbindung für lokale PostgreSQL anlegen
            def_conn = DatabaseConnection(
                name="Lokale PostgreSQL (Studio)",
                db_type="postgres",
                connection_url="postgresql+psycopg2://luprunner:luprunner_secret@localhost:5434/luprunner",
                description="Automatisch konfigurierte lokale Entwicklungs- und Testdatenbank"
            )
            db.add(def_conn)
            db.commit()
            db.refresh(def_conn)
            conns = [def_conn]
        return [DatabaseConnectionDTO.model_validate(c) for c in conns]

    @classmethod
    def create_db_connection(cls, db: Session, req: CreateDatabaseConnectionRequest) -> DatabaseConnectionDTO:
        existing = db.query(DatabaseConnection).filter(DatabaseConnection.name == req.name.strip()).first()
        if existing:
            raise ValueError(f"Eine DB-Verbindung mit dem Namen '{req.name}' existiert bereits.")
        c = DatabaseConnection(
            name=req.name.strip(),
            db_type=req.db_type or "postgres",
            connection_url=req.connection_url.strip(),
            description=req.description
        )
        db.add(c)
        db.commit()
        db.refresh(c)
        return DatabaseConnectionDTO.model_validate(c)

    @classmethod
    def delete_db_connection(cls, db: Session, connection_id: uuid.UUID) -> bool:
        c = db.query(DatabaseConnection).filter(DatabaseConnection.id == connection_id).first()
        if not c:
            return False
        db.delete(c)
        db.commit()
        return True

    @classmethod
    def test_db_connection(cls, connection_url: str) -> TestDatabaseConnectionResponse:
        import time
        start = time.perf_counter()
        try:
            engine = _build_sql_engine(connection_url, pool_pre_ping=True)
            with engine.connect() as conn:
                try:
                    conn.execute(text("SELECT 1")).scalar()
                except Exception:
                    conn.execute(text("SELECT 1 FROM DUAL")).scalar()
            latency = round((time.perf_counter() - start) * 1000, 2)
            dialect = engine.dialect.name
            return TestDatabaseConnectionResponse(
                status="CONNECTED",
                message=f"Verbindung erfolgreich ({dialect.upper()})",
                latency_ms=latency,
                server_version=str(dialect)
            )
        except Exception as e:
            return TestDatabaseConnectionResponse(
                status="ERROR",
                message=f"Verbindungsfehler: {str(e)}",
                latency_ms=round((time.perf_counter() - start) * 1000, 2)
            )

    @classmethod
    def preview_sql_query(
        cls,
        db: Session,
        sql_query: str,
        connection_url: Optional[str] = None,
        connection_id: Optional[uuid.UUID] = None,
        limit: int = 20
    ) -> PreviewSqlQueryResponse:
        import time
        target_url = connection_url
        if connection_id:
            c = db.query(DatabaseConnection).filter(DatabaseConnection.id == connection_id).first()
            if not c:
                raise ValueError("DB-Verbindung nicht gefunden.")
            target_url = c.connection_url
        if not target_url:
            raise ValueError("Kein Connection-String angegeben.")

        start = time.perf_counter()
        engine = _build_sql_engine(target_url)
        with engine.connect() as conn:
            result = conn.execute(text(sql_query.strip()))
            headers = list(result.keys())
            rows_raw = result.fetchmany(limit)

        duration = round((time.perf_counter() - start) * 1000, 2)
        rows = []
        for r in rows_raw:
            row_dict = {}
            for i, h in enumerate(headers):
                val = r[i]
                row_dict[h] = str(val) if val is not None else ""
            rows.append(row_dict)

        return PreviewSqlQueryResponse(
            columns=headers,
            rows=rows,
            total_preview_count=len(rows),
            execution_time_ms=duration
        )

    @classmethod
    def get_connection_schema(
        cls,
        db: Session,
        connection_url: Optional[str] = None,
        connection_id: Optional[uuid.UUID] = None
    ) -> Dict[str, Any]:
        """Ermittelt Tabellen und Views einer DB-Verbindung für den Schema-Tree."""
        target_url = connection_url
        if connection_id:
            c = db.query(DatabaseConnection).filter(DatabaseConnection.id == connection_id).first()
            if not c:
                raise ValueError("DB-Verbindung nicht gefunden.")
            target_url = c.connection_url
        if not target_url:
            raise ValueError("Kein Connection-String angegeben.")

        from sqlalchemy import inspect
        engine = _build_sql_engine(target_url, pool_pre_ping=True)
        insp = inspect(engine)
        tables = []
        views = []
        table_columns = {}
        try:
            tables = sorted(insp.get_table_names())
            for t in tables:
                try:
                    pk_info = insp.get_pk_constraint(t) or {}
                    pk_cols = set(pk_info.get("constrained_columns", []))
                    cols = insp.get_columns(t)
                    table_columns[t] = [
                        {
                            "name": c["name"],
                            "type": str(c["type"]),
                            "primary_key": c["name"] in pk_cols,
                            "nullable": bool(c.get("nullable", True))
                        }
                        for c in cols
                    ]
                except Exception:
                    table_columns[t] = []
        except Exception:
            pass
        try:
            views = sorted(insp.get_view_names())
            for v in views:
                try:
                    cols = insp.get_columns(v)
                    table_columns[v] = [
                        {
                            "name": c["name"],
                            "type": str(c["type"]),
                            "primary_key": False,
                            "nullable": True
                        }
                        for c in cols
                    ]
                except Exception:
                    table_columns[v] = []
        except Exception:
            pass

        return {
            "tables": tables,
            "views": views,
            "table_columns": table_columns,
            "dialect": engine.dialect.name
        }

    @classmethod
    def import_sql_query(
        cls,
        db: Session,
        sql_query: str,
        pool_id: Optional[uuid.UUID] = None,
        new_pool_name: Optional[str] = None,
        db_connection_url: Optional[str] = None,
        connection_id: Optional[uuid.UUID] = None,
        connection_name: Optional[str] = None,
        mode: str = "append",
        column_types: Optional[Dict[str, str]] = None,
        max_rows: Optional[int] = 50000,
        record_step: bool = True
    ) -> Dict[str, Any]:
        """Führt eine SQL-Abfrage auf einer externen Datenbank aus, sichert die Query in den Metadaten und importiert das Resultat nach Redis."""
        target_url = db_connection_url
        conn_title = connection_name
        if connection_id:
            c = db.query(DatabaseConnection).filter(DatabaseConnection.id == connection_id).first()
            if not c:
                raise ValueError("DB-Verbindung nicht gefunden.")
            target_url = c.connection_url
            conn_title = c.name

        if not target_url:
            raise ValueError("Kein DB Connection String angegeben.")

        if new_pool_name and new_pool_name.strip():
            pool_req = CreateDataPoolRequest(
                name=new_pool_name.strip(),
                scope="shared"
            )
            pool = cls.create_pool(db, pool_req)
            pool_id = pool.id
        else:
            if not pool_id:
                raise ValueError("Weder Ziel-Tabelle noch neuer Tabellenname angegeben.")
            pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
            if not pool:
                raise ValueError("Tabelle nicht gefunden.")

        column_types = column_types or {}

        engine = _build_sql_engine(target_url)
        with engine.connect() as conn:
            result = conn.execute(text(sql_query.strip()))
            headers = list(result.keys())
            rows = result.fetchmany(max_rows) if max_rows else result.fetchall()

        columns_data: Dict[str, List[str]] = {h: [] for h in headers}
        for row in rows:
            for i, h in enumerate(headers):
                val = str(row[i]).strip() if row[i] is not None else ""
                if val != "":
                    columns_data[h].append(val)

        r_master, _ = cls.get_redis_clients(db, pool.instance_id)
        imported_stats = {}

        for h in headers:
            data_items = columns_data[h]
            col = db.query(DataPoolColumn).filter(
                DataPoolColumn.pool_id == pool.id,
                DataPoolColumn.column_name == h
            ).first()

            if not col:
                dtype = column_types.get(h)
                if not dtype:
                    if any(x in h.lower() for x in ["id", "code", "token", "iban", "card", "uuid"]):
                        dtype = "unique"
                    else:
                        dtype = "reusable"

                col = DataPoolColumn(
                    pool_id=pool.id,
                    column_name=h,
                    data_type=dtype,
                    total_items=0
                )
                db.add(col)
                db.flush()

            key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            if mode == "drop":
                r_master.delete(key)
                col.total_items = 0

            if data_items:
                pipe = r_master.pipeline()
                batch_size = 5000
                for i in range(0, len(data_items), batch_size):
                    pipe.rpush(key, *data_items[i:i + batch_size])
                pipe.execute()

            col.total_items = r_master.llen(key)
            imported_stats[h] = {"added": len(data_items), "total": col.total_items, "type": col.data_type}

        # Query & Connection in Pool-Metadaten sichern!
        meta = dict(pool.metadata_json or {})
        meta.update({
            "source_type": "sql",
            "sql_query": sql_query.strip(),
            "connection_name": conn_title or "Benutzerdefiniert",
            "connection_id": str(connection_id) if connection_id else None,
            "last_sql_sync": datetime.now(timezone.utc).isoformat(),
            "last_imported_rows": len(rows)
        })

        if record_step:
            recipe_steps = list(meta.get("recipe_steps") or [])
            recipe_steps.append({
                "id": f"step_sql_{uuid.uuid4().hex[:8]}",
                "type": "sql_query",
                "title": f"SQL: {conn_title or 'Datenbank'} ({len(rows)} Zeilen)",
                "description": sql_query.strip()[:100],
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "params": {
                    "connection_id": str(connection_id) if connection_id else None,
                    "connection_name": conn_title or "Benutzerdefiniert",
                    "sql_query": sql_query.strip(),
                    "mode": mode,
                    "max_rows": max_rows,
                    "headers": headers,
                    "rows_count": len(rows)
                }
            })
            meta["recipe_steps"] = cls._dedup_recipe_steps(recipe_steps)

        pool.metadata_json = meta
        pool.updated_at = datetime.now(timezone.utc)
        db.commit()

        return {
            "status": "ok",
            "pool_id": str(pool.id),
            "pool_name": pool.name,
            "imported_columns": headers,
            "total_rows": len(rows),
            "stats": imported_stats
        }

    # ==========================================
    # 6. REPLIKATION (MASTER -> PROD)
    # ==========================================

    @classmethod
    def replicate_pool_to_prod(
        cls,
        db: Session,
        pool_id: uuid.UUID,
        purge_prod_first: bool = True
    ) -> ReplicatePoolResponse:
        """
        Kopiert Daten von Master nach Prod als Testvorbereitung.
        Unique Daten bleiben auf dem Master unverändert erhalten!
        """
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Pool nicht gefunden.")

        r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)

        # 1. Prod-Keys vorher leeren
        if purge_prod_first:
            prod_keys = r_prod.keys(f"prod:pool:{pool.name}:*")
            if prod_keys:
                r_prod.delete(*prod_keys)

        items_replicated = {}
        for col in pool.columns:
            if col.data_type == "virtual":
                # Virtuelle Sequenz initialisieren
                if col.generator_type == "seq":
                    cfg = col.generator_config_json or {}
                    start_val = int(cfg.get("start", 1))
                    step = int(cfg.get("step", 1))
                    seq_key = f"prod:pool:{pool.name}:col:{col.column_name}:seq"
                    r_prod.set(seq_key, start_val - step)
                continue

            master_key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
            prod_key = f"prod:pool:{pool.name}:col:{col.column_name}:{col.data_type}"

            # Lese Daten aus Master (OHNE zu löschen!)
            total_items = r_master.llen(master_key)
            if total_items == 0:
                items_replicated[col.column_name] = 0
                continue

            # Batchweises Kopieren nach Prod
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
            message=f"Pool '{pool.name}' erfolgreich für Testlauf auf Prod-Redis repliziert."
        )

    @classmethod
    def purge_prod_pool(cls, db: Session, pool_id: uuid.UUID) -> bool:
        """Leert alle Prod-Keys für einen Pool."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            return False
        _, r_prod = cls.get_redis_clients(db, pool.instance_id)
        prod_keys = r_prod.keys(f"prod:pool:{pool.name}:*")
        if prod_keys:
            r_prod.delete(*prod_keys)
        return True

    @classmethod
    def preflight_replicate_for_script(cls, script_name: str, script_content: str = "") -> List[str]:
        """
        Sucht nach Testdaten-Pools, die für dieses Skript konfiguriert sind (target_script_name),
        in den Skript-Metadaten (script_options_json['tdm_pools']) verknüpft sind,
        oder im Skriptinhalt referenziert werden (tdm.bind, getRecord), und repliziert sie
        automatisch vom Master auf die Prod-Testdatenbank.
        """
        replicated_pools: List[str] = []
        try:
            from src.backend.db.connection import SessionLocal
            from src.backend.db.models import Script
            import re

            # Aus dem Skriptcode gebundene Pools per Regex ermitteln
            code_pools = set()
            if script_content:
                for match in re.finditer(r"tdm\.(?:bind|getRecord|getRecords|writeValue|writeRecord)\s*\(\s*['\"]([^'\"]+)['\"]", script_content):
                    code_pools.add(match.group(1).strip())

            with SessionLocal() as db:
                # Skript-Metadaten aus DB prüfen
                meta_pools = set()
                script_obj = db.query(Script).filter(Script.name == script_name).first()
                if not script_obj:
                    # Fallback ohne Pfad-Präfix
                    script_obj = db.query(Script).filter(Script.name.like(f"%{Path(script_name).name}")).first()
                if script_obj and script_obj.script_options_json:
                    tdm_list = script_obj.script_options_json.get("tdm_pools") or []
                    for p in tdm_list:
                        meta_pools.add(str(p).strip())

                pools = db.query(DataPool).all()
                for pool in pools:
                    # Bedingung 1: Explizit in Metadaten verknüpft
                    in_meta = pool.name in meta_pools or str(pool.id) in meta_pools
                    # Bedingung 2: Explizit diesem Skript als Ziel zugeordnet
                    matches_script = bool(pool.target_script_name and pool.target_script_name.strip() == script_name.strip())
                    # Bedingung 3: Im Skriptinhalt namentlich erwähnt oder per Regex gebunden
                    in_script = bool(pool.name in code_pools or (pool.name and pool.name in script_content))

                    if in_meta or matches_script or in_script:
                        try:
                            cls.replicate_pool_to_prod(db, pool.id, purge_prod_first=True)
                            replicated_pools.append(pool.name)
                            logger.info(f"[TDM] Pre-Flight Replikation für Pool '{pool.name}' (Skript '{script_name}') erfolgreich.")
                        except Exception as e:
                            logger.warning(f"[TDM] Pre-Flight Replikation für Pool '{pool.name}' fehlgeschlagen: {e}")
        except Exception as e:
            logger.warning(f"[TDM] Pre-Flight Replikationsprüfung fehlgeschlagen: {e}")
        return replicated_pools


    # ==========================================
    # 7. LOGISCHE ROW GENERIERUNG & FEED API
    # ==========================================

    @classmethod
    def generate_virtual_value(cls, gen_type: str, config: Dict[str, Any], seed_counter: int = 1) -> Any:
        """Erzeugt einen virtuellen Wert on-the-fly."""
        if gen_type == "seq":
            start = int(config.get("start", 1))
            step = int(config.get("step", 1))
            prefix = config.get("prefix", "")
            return f"{prefix}{start + (seed_counter - 1) * step}"
        
        elif gen_type == "rnd_int":
            min_v = int(config.get("min", 1))
            max_v = int(config.get("max", 10000))
            return random.randint(min_v, max_v)

        elif gen_type == "rnd_string":
            length = int(config.get("length", 8))
            charset_type = config.get("charset", "alphanumeric")
            prefix = config.get("prefix", "")
            if charset_type == "uuid":
                return str(uuid.uuid4())
            elif charset_type == "numeric":
                chars = string.digits
            elif charset_type == "alpha":
                chars = string.ascii_letters
            else:
                chars = string.ascii_letters + string.digits
            rand_part = "".join(random.choice(chars) for _ in range(length))
            return f"{prefix}{rand_part}"

        elif gen_type == "date_time":
            fmt = config.get("format", "%Y-%m-%d %H:%M:%S")
            offset_days = int(config.get("offset_days", 0))
            target_dt = datetime.now() + timedelta(days=offset_days)
            if fmt == "timestamp":
                return int(target_dt.timestamp())
            elif fmt == "iso":
                return target_dt.isoformat()
            return target_dt.strftime(fmt)

        return f"virt_{seed_counter}"

    @classmethod
    def get_next_virtual_value(cls, db: Session, pool_id: uuid.UUID, column_name: str) -> Dict[str, Any]:
        """Führt den virtuellen Generator direkt in Redis aus und liefert den nächsten Wert zurück."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Pool nicht gefunden.")
        col = db.query(DataPoolColumn).filter(
            DataPoolColumn.pool_id == pool.id,
            DataPoolColumn.column_name == column_name
        ).first()
        if not col or col.data_type != "virtual":
            raise ValueError("Spalte ist nicht virtuell.")

        r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)
        cfg = col.generator_config_json or {}
        val = None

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
            script_id = cfg.get("script_id")
            script_name = cfg.get("script_name")
            lua_fn = None
            if script_id:
                try:
                    lua_fn = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == uuid.UUID(str(script_id))).first()
                except Exception:
                    pass
            if not lua_fn and script_name:
                lua_fn = db.query(LuaScriptFunction).filter(LuaScriptFunction.name == script_name).first()

            if lua_fn:
                keys = list(cfg.get("keys", []))
                argv = list(cfg.get("argv", []))
                resolved_keys = [str(k).replace("{pool}", pool.name).replace("{col}", col.column_name) for k in keys]
                resolved_argv = [str(a).replace("{pool}", pool.name).replace("{col}", col.column_name) for a in argv]
                try:
                    res = r_master.eval(lua_fn.script_code, len(resolved_keys), *(resolved_keys + resolved_argv))
                    val = str(res)
                except Exception as e:
                    val = f"ERR_LUA: {e}"
            else:
                val = "ERR_LUA_SCRIPT_NOT_FOUND"
        elif cfg.get("lua_script") or cfg.get("script_code") or col.generator_type in ("lua", "custom_lua"):
            code = cfg.get("lua_script") or cfg.get("script_code") or ""
            keys = list(cfg.get("keys", []))
            argv = list(cfg.get("argv", []))
            resolved_keys = [str(k).replace("{pool}", pool.name).replace("{col}", col.column_name) for k in keys]
            resolved_argv = [str(a).replace("{pool}", pool.name).replace("{col}", col.column_name) for a in argv]
            if code:
                try:
                    res = r_master.eval(code, len(resolved_keys), *(resolved_keys + resolved_argv))
                    val = str(res)
                except Exception as e:
                    val = f"ERR_LUA: {e}"
            else:
                val = "ERR_LUA_EMPTY"
        else:
            val = str(cls.generate_virtual_value(col.generator_type, cfg))

        return {
            "column_name": col.column_name,
            "generator_type": col.generator_type,
            "value": val
        }


    @classmethod
    def fetch_logical_rows(
        cls,
        db: Session,
        pool_name: str,
        requested_columns: List[str],
        count: int = 10
    ) -> FeedBatchResponse:
        """
        Zentraler High-Speed Feed Endpoint für k6 VUs und Studio:
        Liefert einen Batch (mind. 10 Rows) an logischen Zeilen.
        Unique Spalten werden per LPOP atomar von Prod abgezogen (verbrannt).
        Reusable Spalten werden per SRANDMEMBER/LINDEX gelesen.
        Virtuelle Spalten werden on-the-fly generiert.
        Wenn ein Unique-Pool leer ist: Abbruch / exhausted=True!
        """
        pool = db.query(DataPool).filter(DataPool.name == pool_name.strip()).first()
        if not pool:
            raise ValueError(f"Pool '{pool_name}' nicht gefunden.")

        _, r_prod = cls.get_redis_clients(db, pool.instance_id)

        # Spalten-Metadaten mappen
        col_map = {c.column_name: c for c in pool.columns}
        
        # Validieren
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
                c = col_map[col_name]
                if c.data_type == "unique":
                    prod_key = f"prod:pool:{pool.name}:col:{c.column_name}:unique"
                    val = r_prod.lpop(prod_key)
                    if val is None:
                        # POOL LEER -> ABBRUCH!
                        exhausted = True
                        exhausted_col = col_name
                        row_aborted = True
                        break
                    row_data[col_name] = val

                elif c.data_type == "reusable":
                    prod_key = f"prod:pool:{pool.name}:col:{c.column_name}:reusable"
                    total = r_prod.llen(prod_key)
                    if total > 0:
                        rand_idx = random.randint(0, total - 1)
                        val = r_prod.lindex(prod_key, rand_idx)
                    else:
                        val = None
                    row_data[col_name] = val

                elif c.data_type == "virtual":
                    if c.generator_type == "seq":
                        seq_key = f"prod:pool:{pool.name}:col:{c.column_name}:seq"
                        cfg = c.generator_config_json or {}
                        step = int(cfg.get("step", 1))
                        prefix = cfg.get("prefix", "")
                        new_val = r_prod.incrby(seq_key, step)
                        row_data[col_name] = f"{prefix}{new_val}"
                    elif c.generator_type == "lua_lib":
                        cfg = c.generator_config_json or {}
                        script_id = cfg.get("script_id")
                        script_name = cfg.get("script_name")
                        lua_fn = None
                        if script_id:
                            try:
                                lua_fn = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == uuid.UUID(str(script_id))).first()
                            except Exception:
                                pass
                        if not lua_fn and script_name:
                            lua_fn = db.query(LuaScriptFunction).filter(LuaScriptFunction.name == script_name).first()
                        if lua_fn:
                            keys = [str(k).replace("{pool}", pool.name).replace("{col}", c.column_name) for k in cfg.get("keys", [])]
                            argv = [str(a).replace("{pool}", pool.name).replace("{col}", c.column_name) for a in cfg.get("argv", [])]
                            try:
                                res = r_prod.eval(lua_fn.script_code, len(keys), *(keys + argv))
                                row_data[col_name] = str(res)
                            except Exception as e:
                                row_data[col_name] = f"ERR_LUA: {e}"
                        else:
                            row_data[col_name] = "ERR_LUA_NOT_FOUND"
                    elif c.generator_type in ("lua", "custom_lua") or (c.generator_config_json and (c.generator_config_json.get("lua_script") or c.generator_config_json.get("script_code"))):
                        cfg = c.generator_config_json or {}
                        code = cfg.get("lua_script") or cfg.get("script_code") or ""
                        keys = [str(k).replace("{pool}", pool.name).replace("{col}", c.column_name) for k in cfg.get("keys", [])]
                        argv = [str(a).replace("{pool}", pool.name).replace("{col}", c.column_name) for a in cfg.get("argv", [])]
                        if code:
                            try:
                                res = r_prod.eval(code, len(keys), *(keys + argv))
                                row_data[col_name] = str(res)
                            except Exception as e:
                                row_data[col_name] = f"ERR_LUA: {e}"
                        else:
                            row_data[col_name] = "ERR_LUA_EMPTY"
                    else:
                        row_data[col_name] = cls.generate_virtual_value(c.generator_type, c.generator_config_json or {})

            if row_aborted:
                break
            rows.append(row_data)

        return FeedBatchResponse(
            pool_name=pool.name,
            columns=requested_columns,
            count=len(rows),
            rows=rows,
            exhausted=exhausted,
            exhausted_column=exhausted_col
        )

    # ==========================================
    # 7. LUA SCRIPT LIBRARY MANAGEMENT
    # ==========================================

    @classmethod
    def seed_builtin_lua_scripts(cls, db: Session):
        """Initialisiert Standard-Lua-Generatoren in der Datenbank, falls noch nicht vorhanden."""
        count = db.query(LuaScriptFunction).count()
        if count > 0:
            return

        defaults = [
            {
                "name": "atomic_counter",
                "display_name": "Atomarer Zähler (Redis INCRBY)",
                "category": "Zähler & Sequenzen",
                "description": "Erzeugt fortlaufende Zahlen atomar und threadsicher direkt in Redis mit konfigurierbarem Präfix und Schrittweite.",
                "sample_params_json": {
                    "keys": ["tdm:seq:counter"],
                    "argv": ["CUST-", "1"]
                },
                "script_code": """-- Atomarer Zähler mit konfigurierbarem Präfix und Schrittweite
-- KEYS[1]: Redis Key für den Zähler (z.B. tdm:seq:user_id)
-- ARGV[1]: Präfix (z.B. "USR-")
-- ARGV[2]: Schrittweite (z.B. 1)

local key = KEYS[1]
if not key or key == "" then
    key = "tdm:lua:default_counter"
end

local prefix = ARGV[1] or ""
local step = tonumber(ARGV[2] or 1)

local next_val = redis.call("INCRBY", key, step)
return prefix .. tostring(next_val)"""
            },
            {
                "name": "luhn_credit_card",
                "display_name": "Kreditkartennummer (Luhn-Algorithmus)",
                "category": "Generatoren",
                "description": "Generiert valide 16-stellige Kreditkartennummern mit mathematisch korrekter Prüfziffer (Luhn-Algorithmus).",
                "sample_params_json": {
                    "keys": [],
                    "argv": ["4532"]
                },
                "script_code": """-- Generiert eine gültige 16-stellige Kreditkartennummer mit Luhn-Prüfziffer
-- KEYS: keine benötigt
-- ARGV[1]: Kartentyp oder Präfix (z.B. "4" für Visa, "51" für Mastercard, Standard: "4532")

local pfx = ARGV[1] or "4532"
local len = 16

local time = redis.call("TIME")
local seed = tonumber(time[2])
math.randomseed(seed)

local digits = {}
for i = 1, #pfx do
    table.insert(digits, tonumber(string.sub(pfx, i, i)))
end

while #digits < (len - 1) do
    table.insert(digits, math.random(0, 9))
end

-- Luhn Checksumme berechnen
local sum = 0
local alt = true
for i = #digits, 1, -1 do
    local d = digits[i]
    if alt then
        d = d * 2
        if d > 9 then d = d - 9 end
    end
    sum = sum + d
    alt = not alt
end

local check_digit = (10 - (sum % 10)) % 10
table.insert(digits, check_digit)

local res = ""
for i = 1, #digits do
    res = res .. tostring(digits[i])
end
return res"""
            },
            {
                "name": "german_iban",
                "display_name": "Synthetische IBAN (Deutschland MOD 97)",
                "category": "Generatoren",
                "description": "Erzeugt eine gültige deutsche IBAN mit realistischer Bankleitzahl und berechneter MOD 97-10 Prüfziffer.",
                "sample_params_json": {
                    "keys": [],
                    "argv": ["37050198"]
                },
                "script_code": """-- Generiert eine synthetische deutsche IBAN mit gültiger Prüfziffer (MOD 97)
-- KEYS: keine
-- ARGV[1]: Bankleitzahl (BLZ, 8-stellig, Standard: 37050198)

local blz = ARGV[1] or "37050198"
local time = redis.call("TIME")
math.randomseed(tonumber(time[2]))

-- 10-stellige Kontonummer generieren
local knt = ""
for i = 1, 10 do
    knt = knt .. tostring(math.random(0, 9))
end

-- Prüfzifferberechnung für DE: Länderkennung DE = 1314, gefolgt von 00
local num_str = blz .. knt .. "131400"

local remainder = 0
for i = 1, #num_str do
    local digit = tonumber(string.sub(num_str, i, i))
    remainder = (remainder * 10 + digit) % 97
end

local check = 98 - remainder
local check_str = string.format("%02d", check)

return "DE" .. check_str .. blz .. knt"""
            },
            {
                "name": "token_hasher",
                "display_name": "Sitzungs-Token & Hash (SHA1)",
                "category": "Sicherheit & Hashing",
                "description": "Generiert hochgradig eindeutige Tokens oder Session-IDs aus Redis-Zeitstempel und Entitäts-Schlüssel.",
                "sample_params_json": {
                    "keys": ["user_session"],
                    "argv": ["tok_"]
                },
                "script_code": """-- Generiert einen sicheren Test-Token / Hash aus Timestamp und Key
-- KEYS[1]: Optionaler Identifier oder Session Key
-- ARGV[1]: Präfix (z.B. "jwt_" oder "tok_")

local id = KEYS[1] or "sess"
local pfx = ARGV[1] or "tok_"
local time = redis.call("TIME")
local seed = tostring(time[1]) .. "_" .. tostring(time[2]) .. "_" .. tostring(math.random(1000, 9999))
local sha = redis.sha1hex(seed .. id)

return pfx .. string.sub(sha, 1, 24)"""
            },
            {
                "name": "weighted_picker",
                "display_name": "Zufallsauswahl aus Werteliste",
                "category": "Transformationen",
                "description": "Wählt bei jedem Aufruf dynamisch ein Element aus einer Komma-separierten Liste aus.",
                "sample_params_json": {
                    "keys": [],
                    "argv": ["STANDARD,PREMIUM,VIP,ENTERPRISE"]
                },
                "script_code": """-- Wählt einen Wert basierend auf konfigurierbaren Elementen
-- ARGV[1]: Komma-separierte Liste (z.B. "STANDARD,PREMIUM,VIP")

local items_str = ARGV[1] or "STANDARD,PREMIUM,VIP"
local items = {}
for item in string.gmatch(items_str, "([^,]+)") do
    table.insert(items, item)
end

if #items == 0 then return "NONE" end

local time = redis.call("TIME")
math.randomseed(tonumber(time[2]))
local idx = math.random(1, #items)

return items[idx]"""
            }
        ]

        for d in defaults:
            fn = LuaScriptFunction(
                name=d["name"],
                display_name=d["display_name"],
                category=d["category"],
                description=d["description"],
                sample_params_json=d["sample_params_json"],
                script_code=d["script_code"],
                is_builtin=True
            )
            db.add(fn)
        db.commit()

    @classmethod
    def list_lua_scripts(cls, db: Session, category: Optional[str] = None) -> List[LuaScriptFunctionDTO]:
        """Liefert alle registrierten Lua-Skripte der Bibliothek."""
        cls.seed_builtin_lua_scripts(db)
        q = db.query(LuaScriptFunction)
        if category:
            q = q.filter(LuaScriptFunction.category == category)
        scripts = q.order_by(LuaScriptFunction.category.asc(), LuaScriptFunction.display_name.asc()).all()
        return [
            LuaScriptFunctionDTO(
                id=s.id,
                name=s.name,
                display_name=s.display_name,
                description=s.description,
                category=s.category,
                script_code=s.script_code,
                sample_params=s.sample_params_json or {"keys": [], "argv": []},
                is_builtin=s.is_builtin,
                created_at=s.created_at,
                updated_at=s.updated_at
            )
            for s in scripts
        ]

    @classmethod
    def get_lua_script(cls, db: Session, script_id: uuid.UUID) -> LuaScriptFunctionDTO:
        """Ruft ein bestimmtes Lua-Skript ab."""
        s = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == script_id).first()
        if not s:
            raise ValueError("Lua-Skript nicht gefunden.")
        return LuaScriptFunctionDTO(
            id=s.id,
            name=s.name,
            display_name=s.display_name,
            description=s.description,
            category=s.category,
            script_code=s.script_code,
            sample_params=s.sample_params_json or {"keys": [], "argv": []},
            is_builtin=s.is_builtin,
            created_at=s.created_at,
            updated_at=s.updated_at
        )

    @classmethod
    def create_lua_script(cls, db: Session, req: CreateLuaScriptRequest) -> LuaScriptFunctionDTO:
        """Erstellt eine neue Lua-Funktion in der Bibliothek."""
        clean_name = req.name.strip().lower().replace(" ", "_")
        existing = db.query(LuaScriptFunction).filter(LuaScriptFunction.name == clean_name).first()
        if existing:
            raise ValueError(f"Ein Skript mit dem Bezeichner '{clean_name}' existiert bereits.")

        fn = LuaScriptFunction(
            name=clean_name,
            display_name=req.display_name.strip() or clean_name,
            category=req.category.strip() if req.category else "Generatoren",
            description=req.description,
            script_code=req.script_code,
            sample_params_json=req.sample_params or {"keys": [], "argv": []},
            is_builtin=False
        )
        db.add(fn)
        db.commit()
        db.refresh(fn)
        return LuaScriptFunctionDTO(
            id=fn.id,
            name=fn.name,
            display_name=fn.display_name,
            description=fn.description,
            category=fn.category,
            script_code=fn.script_code,
            sample_params=fn.sample_params_json or {"keys": [], "argv": []},
            is_builtin=fn.is_builtin,
            created_at=fn.created_at,
            updated_at=fn.updated_at
        )

    @classmethod
    def update_lua_script(cls, db: Session, script_id: uuid.UUID, req: UpdateLuaScriptRequest) -> LuaScriptFunctionDTO:
        """Aktualisiert ein bestehendes Lua-Skript."""
        s = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == script_id).first()
        if not s:
            raise ValueError("Lua-Skript nicht gefunden.")

        if req.name is not None and not s.is_builtin:
            clean_name = req.name.strip().lower().replace(" ", "_")
            if clean_name != s.name:
                existing = db.query(LuaScriptFunction).filter(LuaScriptFunction.name == clean_name).first()
                if existing:
                    raise ValueError(f"Ein Skript mit dem Bezeichner '{clean_name}' existiert bereits.")
                s.name = clean_name

        if req.display_name is not None:
            s.display_name = req.display_name.strip()
        if req.description is not None:
            s.description = req.description
        if req.category is not None:
            s.category = req.category.strip()
        if req.script_code is not None:
            s.script_code = req.script_code
        if req.sample_params is not None:
            s.sample_params_json = req.sample_params

        db.commit()
        db.refresh(s)
        return LuaScriptFunctionDTO(
            id=s.id,
            name=s.name,
            display_name=s.display_name,
            description=s.description,
            category=s.category,
            script_code=s.script_code,
            sample_params=s.sample_params_json or {"keys": [], "argv": []},
            is_builtin=s.is_builtin,
            created_at=s.created_at,
            updated_at=s.updated_at
        )

    @classmethod
    def delete_lua_script(cls, db: Session, script_id: uuid.UUID) -> bool:
        """Löscht ein benutzerdefiniertes Lua-Skript."""
        s = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == script_id).first()
        if not s:
            raise ValueError("Lua-Skript nicht gefunden.")
        if s.is_builtin:
            raise ValueError("Standard-Bibliotheksskripte können nicht gelöscht werden.")

        db.delete(s)
        db.commit()
        return True

    @classmethod
    def test_lua_script(cls, db: Session, req: TestLuaScriptRequest) -> TestLuaScriptResponse:
        """Führt ein Lua-Skript interaktiv auf dem Redis Master aus und misst die Laufzeit."""
        script_code = req.script_code
        if not script_code and req.script_id:
            s = db.query(LuaScriptFunction).filter(LuaScriptFunction.id == req.script_id).first()
            if s:
                script_code = s.script_code

        if not script_code or not script_code.strip():
            return TestLuaScriptResponse(
                success=False,
                result=None,
                execution_time_ms=0.0,
                error="Kein Lua-Skriptcode übergeben."
            )

        keys = [str(k) for k in (req.keys or [])]
        argv = [str(a) for a in (req.argv or [])]

        r_master, _ = cls.get_redis_clients(db, req.instance_id)

        start_t = time.perf_counter()
        try:
            res = r_master.eval(script_code, len(keys), *(keys + argv))
            elapsed_ms = round((time.perf_counter() - start_t) * 1000.0, 3)

            def _clean_val(v):
                if isinstance(v, bytes):
                    return v.decode("utf-8", errors="replace")
                elif isinstance(v, list):
                    return [_clean_val(item) for item in v]
                elif isinstance(v, dict):
                    return {(_clean_val(k)): _clean_val(val) for k, val in v.items()}
                return v

            cleaned_res = _clean_val(res)
            return TestLuaScriptResponse(
                success=True,
                result=cleaned_res,
                execution_time_ms=elapsed_ms,
                error=None
            )
        except Exception as e:
            elapsed_ms = round((time.perf_counter() - start_t) * 1000.0, 3)
            return TestLuaScriptResponse(
                success=False,
                result=None,
                execution_time_ms=elapsed_ms,
                error=str(e)
            )

    # ==========================================
    # 8. DYN. DATUMSFORMATE (MASTER-REDIS WORK-EXCERPT)
    # ==========================================

    @classmethod
    def list_registered_date_formats(
        cls, db: Session, instance_id: Optional[uuid.UUID] = None
    ) -> List[DateFormatDTO]:
        """Liefert alle im Master-Redis hinterlegten, nicht-standardisierten Datumsformate."""
        r_master, _ = cls.get_redis_clients(db, instance_id)
        try:
            raw = r_master.hgetall(cls.DATE_FORMAT_KEY)
        except Exception as exc:
            logger.warning("Datumsformate konnten nicht aus dem Master-Redis gelesen werden: %s", exc)
            return []

        result: List[DateFormatDTO] = []
        for fmt_id, payload in (raw or {}).items():
            try:
                data = json.loads(payload)
            except (ValueError, TypeError):
                data = {}
            data.setdefault("id", fmt_id)
            result.append(DateFormatDTO(**data))
        return result

    @classmethod
    def register_date_format(
        cls,
        db: Session,
        req: RegisterDateFormatRequest,
        instance_id: Optional[uuid.UUID] = None
    ) -> DateFormatDTO:
        """Hängt ein im Wizard verwendetes, nicht-standardisiertes Datumsformat an den Master-Redis an."""
        fmt_id = (req.format_id or "").strip()
        if not fmt_id:
            raise ValueError("Format-Bezeichner fehlt.")
        if not fmt_id.startswith("custom:"):
            raise ValueError("Nur eigene Formate (custom:<strftime>) werden als Work-Excerpt registriert.")

        pattern = req.pattern or fmt_id[len("custom:"):]
        entry = {
            "id": fmt_id,
            "pattern": pattern,
            "label": req.label or f"Eigenes Format ({pattern})",
            "sample_value": req.sample_value,
            "source": "wizard",
        }

        r_master, _ = cls.get_redis_clients(db, instance_id)
        try:
            r_master.hset(cls.DATE_FORMAT_KEY, fmt_id, json.dumps(entry))
        except Exception as exc:
            raise ValueError(f"Datumsformat konnte nicht im Master-Redis gespeichert werden: {exc}") from exc
        return DateFormatDTO(**entry)

