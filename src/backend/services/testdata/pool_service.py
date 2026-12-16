"""CRUD operations for test data pools and their Redis key lifecycles."""

import logging
import uuid
from datetime import datetime, timezone
from typing import List, Optional

from sqlalchemy.orm import Session

from src.backend.db.models import DataPool, DataPoolColumn, RedisInstance
from src.backend.models.testdata_dto import (
    CreateDataPoolRequest,
    DataPoolColumnDTO,
    DataPoolDTO,
    UpdateDataPoolRequest,
)

logger = logging.getLogger("luprunner.tdm")


def _build_column_dtos(pool: DataPool) -> List[DataPoolColumnDTO]:
    """Serialize pool columns sorted alphabetically by column name."""
    return [
        DataPoolColumnDTO(
            id=col.id,
            pool_id=col.pool_id,
            column_name=col.column_name,
            data_type=col.data_type,
            generator_type=col.generator_type,
            generator_config=col.generator_config_json or {},
            total_items=col.total_items,
            created_at=col.created_at,
        )
        for col in sorted(pool.columns, key=lambda item: item.column_name)
    ]


class PoolCrudMixin:
    """Mixin implementing DataPool listing, creation, update, and soft/hard deletion."""

    @classmethod
    def list_pools(
        cls,
        db: Session,
        project_id: Optional[uuid.UUID] = None,
        include_deleted: bool = False,
    ) -> List[DataPoolDTO]:
        """List active (or all) test data pools with sanitized metadata and Prod counts."""
        query = db.query(DataPool)
        if project_id:
            query = query.filter(
                (DataPool.project_id == project_id) | (DataPool.scope == "shared")
            )
        pools = query.order_by(DataPool.scope.desc(), DataPool.name).all()
        if not include_deleted:
            pools = [p for p in pools if not (p.metadata_json or {}).get("is_deleted")]

        dtos: List[DataPoolDTO] = []
        for pool in pools:
            cols_dto = _build_column_dtos(pool)
            prod_count = 0
            try:
                _, r_prod = cls.get_redis_clients(db, pool.instance_id)
                for col in pool.columns:
                    if col.data_type in ("unique", "reusable"):
                        prod_key = f"prod:pool:{pool.name}:col:{col.column_name}:{col.data_type}"
                        prod_count += r_prod.llen(prod_key)
            except Exception:
                pass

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
                    total_records=sum(c.total_items for c in pool.columns),
                    columns=cols_dto,
                    prod_items_count=prod_count,
                    metadata_json=meta,
                    created_at=pool.created_at,
                    updated_at=pool.updated_at,
                )
            )
        return dtos

    @classmethod
    def get_pool(cls, db: Session, pool_id: uuid.UUID) -> DataPoolDTO:
        """Fetch a single test data pool by ID with sanitized metadata and recipe steps."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Testdaten-Pool nicht gefunden.")

        cols_dto = _build_column_dtos(pool)
        meta = cls._sanitize_pool_metadata(pool.metadata_json)
        meta["recipe_steps"] = cls._ensure_recipe_steps(pool, db=db)

        return DataPoolDTO(
            id=pool.id,
            project_id=pool.project_id,
            instance_id=pool.instance_id,
            instance_name=pool.instance.name if pool.instance else "Default Instance",
            name=pool.name,
            format=pool.format,
            scope=pool.scope,
            target_script_name=pool.target_script_name,
            description=pool.description,
            total_records=sum(c.total_items for c in pool.columns),
            columns=cols_dto,
            metadata_json=meta,
            created_at=pool.created_at,
            updated_at=pool.updated_at,
        )

    @classmethod
    def create_pool(cls, db: Session, req: CreateDataPoolRequest) -> DataPool:
        """Create a new test data pool and seed any initial non-virtual column values in Master Redis."""
        clean_name = req.name.strip()
        existing = db.query(DataPool).filter(DataPool.name == clean_name).first()
        if existing:
            raise ValueError(f"Tabelle/Pool mit dem Namen '{req.name}' existiert bereits.")

        inst_id = req.instance_id
        if not inst_id:
            def_inst = db.query(RedisInstance).filter(RedisInstance.is_default == True).first()
            if def_inst:
                inst_id = def_inst.id

        pool = DataPool(
            name=clean_name,
            project_id=req.project_id,
            instance_id=inst_id,
            scope=req.scope or "shared",
            target_script_name=req.target_script_name,
            description=req.description,
            format="columnar",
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
                    total_items=len(col_req.initial_values or []),
                )
                db.add(col)
                if col_req.initial_values and col_req.data_type != "virtual":
                    key = f"pool:{pool.name}:col:{col.column_name}:{col.data_type}"
                    r_master.rpush(key, *col_req.initial_values)

        db.commit()
        db.refresh(pool)
        return pool

    @classmethod
    def update_pool(
        cls, db: Session, pool_id: uuid.UUID, req: UpdateDataPoolRequest
    ) -> DataPoolDTO:
        """Update pool metadata and rename both Master and Prod Redis keys when the name changes."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            raise ValueError("Tabelle/Pool nicht gefunden.")

        old_name = pool.name
        new_name = req.name.strip() if req.name and req.name.strip() else None

        if new_name and new_name != old_name:
            existing = (
                db.query(DataPool)
                .filter(DataPool.name == new_name, DataPool.id != pool.id)
                .first()
            )
            if existing:
                raise ValueError(f"Eine Tabelle mit dem Namen '{new_name}' existiert bereits.")

            r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)
            for col in pool.columns:
                for dtype in ("unique", "reusable"):
                    old_m_key = f"pool:{old_name}:col:{col.column_name}:{dtype}"
                    new_m_key = f"pool:{new_name}:col:{col.column_name}:{dtype}"
                    try:
                        if r_master.exists(old_m_key):
                            r_master.rename(old_m_key, new_m_key)
                    except Exception:
                        pass

                    old_p_key = f"prod:pool:{old_name}:col:{col.column_name}:{dtype}"
                    new_p_key = f"prod:pool:{new_name}:col:{col.column_name}:{dtype}"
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
        """Clear Master/Prod Redis keys and either archive the pool recipe or delete permanently."""
        pool = db.query(DataPool).filter(DataPool.id == pool_id).first()
        if not pool:
            return False

        try:
            r_master, r_prod = cls.get_redis_clients(db, pool.instance_id)
            m_keys = r_master.keys(f"pool:{pool.name}:*")
            if m_keys:
                r_master.delete(*m_keys)
            p_keys = r_prod.keys(f"prod:pool:{pool.name}:*")
            if p_keys:
                r_prod.delete(*p_keys)
        except Exception as exc:
            logger.warning(f"Konnte Redis-Keys für Pool {pool.name} nicht löschen: {exc}")

        if permanent:
            db.delete(pool)
            db.commit()
            return True

        # Soft-delete archives the recipe blueprint in history for later rebuilds.
        meta = dict(pool.metadata_json or {})
        meta["is_deleted"] = True
        meta["deleted_at"] = datetime.now(timezone.utc).isoformat()
        pool.metadata_json = meta
        pool.total_records = 0
        pool.updated_at = datetime.now(timezone.utc)
        db.commit()
        return True
