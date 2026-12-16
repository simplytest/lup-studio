"""Backwards-compatible facade composing focused TDM domain mixins."""

import logging

from src.backend.services.testdata.column_grid_service import ColumnGridMixin
from src.backend.services.testdata.connection_security import (
    _DSN_PASSWORD_PATTERN,
    _URL_CREDENTIAL_PATTERN,
    _build_sql_engine,
    _mask_connection_url,
    _sanitize_pool_metadata,
    _sanitize_recipe_steps,
    _to_connection_dto,
)
from src.backend.services.testdata.csv_transfer_service import CsvTransferMixin
from src.backend.services.testdata.lua_date_service import LuaDateMixin
from src.backend.services.testdata.pool_service import PoolCrudMixin
from src.backend.services.testdata.recipe_service import RecipeMixin
from src.backend.services.testdata.redis_instances import (
    DATE_FORMAT_KEY,
    DEFAULT_DOCKER_PROD_URL,
    DEFAULT_MASTER_URL,
    DEFAULT_PROD_URL,
    RedisInstancesMixin,
)
from src.backend.services.testdata.replication_feed_service import ReplicationFeedMixin
from src.backend.services.testdata.sql_query_service import SqlQueryMixin

logger = logging.getLogger("luprunner.tdm")


class TestdataService(
    RedisInstancesMixin,
    PoolCrudMixin,
    RecipeMixin,
    ColumnGridMixin,
    CsvTransferMixin,
    SqlQueryMixin,
    ReplicationFeedMixin,
    LuaDateMixin,
):
    """Unified Test Data Management (TDM) service composed from domain mixins."""

    _sanitize_recipe_steps = staticmethod(_sanitize_recipe_steps)
    _sanitize_pool_metadata = staticmethod(_sanitize_pool_metadata)
    _to_connection_dto = staticmethod(_to_connection_dto)


__all__ = [
    "TestdataService",
    "logger",
    "_URL_CREDENTIAL_PATTERN",
    "_DSN_PASSWORD_PATTERN",
    "_mask_connection_url",
    "_build_sql_engine",
    "_sanitize_recipe_steps",
    "_sanitize_pool_metadata",
    "_to_connection_dto",
    "DEFAULT_MASTER_URL",
    "DEFAULT_PROD_URL",
    "DATE_FORMAT_KEY",
    "DEFAULT_DOCKER_PROD_URL",
]
