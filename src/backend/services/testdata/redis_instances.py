"""Redis instance configuration and Master/Prod client factory for TDM."""

import uuid
from typing import List, Optional, Tuple

import redis
from sqlalchemy.orm import Session

from src.backend.db.models import RedisInstance
from src.backend.models.testdata_dto import RedisInstanceDTO
from .connection_security import _mask_connection_url

DEFAULT_MASTER_URL = "redis://localhost:6382/0"
DEFAULT_PROD_URL = "redis://localhost:6380/0"
# Hash namespace in Master Redis for non-standard date formats registered by the wizard.
DATE_FORMAT_KEY = "master:date_formats"
DEFAULT_DOCKER_PROD_URL = "redis://luprunner-redis:6379/0"


def _to_instance_dto(
    inst: RedisInstance, status: Optional[str] = None
) -> RedisInstanceDTO:
    """Build a RedisInstanceDTO with embedded passwords masked in all Redis URLs."""
    return RedisInstanceDTO(
        id=inst.id,
        name=inst.name,
        master_url=_mask_connection_url(inst.master_url),
        prod_url=_mask_connection_url(inst.prod_url),
        docker_prod_url=_mask_connection_url(inst.docker_prod_url),
        is_default=inst.is_default,
        status=status if status is not None else inst.status,
        created_at=inst.created_at,
    )


class RedisInstancesMixin:
    """Mixin managing Redis Master/Prod instances and client construction."""

    DEFAULT_MASTER_URL = DEFAULT_MASTER_URL
    DEFAULT_PROD_URL = DEFAULT_PROD_URL
    DATE_FORMAT_KEY = DATE_FORMAT_KEY
    DEFAULT_DOCKER_PROD_URL = DEFAULT_DOCKER_PROD_URL

    @classmethod
    def get_redis_clients(
        cls, db: Session, instance_id: Optional[uuid.UUID] = None
    ) -> Tuple[redis.Redis, redis.Redis]:
        """Return a (master_redis, prod_redis) client pair for the requested or default instance."""
        instance = None
        if instance_id:
            instance = db.query(RedisInstance).filter(RedisInstance.id == instance_id).first()
        if not instance:
            instance = db.query(RedisInstance).filter(RedisInstance.is_default == True).first()

        master_url = instance.master_url if instance else cls.DEFAULT_MASTER_URL
        prod_url = instance.prod_url if instance else cls.DEFAULT_PROD_URL

        r_master = redis.Redis.from_url(master_url, decode_responses=True, socket_timeout=3.0)
        r_prod = redis.Redis.from_url(prod_url, decode_responses=True, socket_timeout=3.0)
        return r_master, r_prod

    @classmethod
    def list_instances(cls, db: Session) -> List[RedisInstanceDTO]:
        """List configured Redis instances and probe each Master endpoint for liveness."""
        instances = (
            db.query(RedisInstance)
            .order_by(RedisInstance.is_default.desc(), RedisInstance.name)
            .all()
        )
        result: List[RedisInstanceDTO] = []
        for inst in instances:
            status = "ONLINE"
            try:
                client = redis.Redis.from_url(inst.master_url, socket_timeout=1.0)
                client.ping()
            except Exception:
                status = "OFFLINE"
            result.append(_to_instance_dto(inst, status=status))
        return result

    @classmethod
    def create_instance(
        cls,
        db: Session,
        name: str,
        master_url: Optional[str] = None,
        prod_url: Optional[str] = None,
        docker_prod_url: Optional[str] = None,
        is_default: bool = False,
    ) -> RedisInstanceDTO:
        """Create and persist a new Redis Master/Prod instance and return a masked DTO."""
        existing = db.query(RedisInstance).filter(RedisInstance.name == name).first()
        if existing:
            raise ValueError(f"Redis-Instanz mit Namen '{name}' existiert bereits.")

        inst = RedisInstance(
            name=name,
            master_url=master_url or cls.DEFAULT_MASTER_URL,
            prod_url=prod_url or cls.DEFAULT_PROD_URL,
            docker_prod_url=docker_prod_url or cls.DEFAULT_DOCKER_PROD_URL,
            is_default=is_default,
            status="ONLINE",
        )
        db.add(inst)
        db.commit()
        db.refresh(inst)
        return _to_instance_dto(inst)
