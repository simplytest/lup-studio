import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class RedisInstanceDTO(BaseModel):
    id: uuid.UUID
    name: str
    master_url: str
    prod_url: str
    docker_prod_url: str
    is_default: bool
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class CreateRedisInstanceRequest(BaseModel):
    name: str
    master_url: Optional[str] = "redis://localhost:6382/0"
    prod_url: Optional[str] = "redis://localhost:6380/0"
    docker_prod_url: Optional[str] = "redis://luprunner-redis:6379/0"
    is_default: Optional[bool] = False


class DataPoolColumnDTO(BaseModel):
    id: uuid.UUID
    pool_id: uuid.UUID
    column_name: str
    data_type: str = "unique"  # unique, reusable, virtual
    generator_type: str = "none"  # none, seq, rnd_int, rnd_string, date_time
    generator_config: Dict[str, Any] = Field(default_factory=dict)
    total_items: int = 0
    created_at: datetime

    class Config:
        from_attributes = True


class CreateColumnRequest(BaseModel):
    column_name: str
    data_type: str = "unique"  # unique, reusable, virtual
    generator_type: Optional[str] = "none"
    generator_config: Optional[Dict[str, Any]] = Field(default_factory=dict)
    initial_values: Optional[List[str]] = Field(default_factory=list)


class UpdateColumnRequest(BaseModel):
    column_name: Optional[str] = None
    data_type: Optional[str] = None
    generator_type: Optional[str] = None
    generator_config: Optional[Dict[str, Any]] = None


class DataPoolDTO(BaseModel):
    id: uuid.UUID
    project_id: Optional[uuid.UUID] = None
    instance_id: Optional[uuid.UUID] = None
    instance_name: Optional[str] = "Default Instance"
    name: str
    format: str = "columnar"
    scope: str = "shared"  # shared, script_scoped
    target_script_name: Optional[str] = None
    description: Optional[str] = None
    total_records: int = 0
    columns: List[DataPoolColumnDTO] = Field(default_factory=list)
    master_online: bool = True
    prod_online: bool = True
    metadata_json: Optional[Dict[str, Any]] = Field(default_factory=dict)
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class CreateDataPoolRequest(BaseModel):
    name: str
    project_id: Optional[uuid.UUID] = None
    instance_id: Optional[uuid.UUID] = None
    scope: Optional[str] = "shared"
    target_script_name: Optional[str] = None
    description: Optional[str] = None
    columns: Optional[List[CreateColumnRequest]] = Field(default_factory=list)


class UpdateDataPoolRequest(BaseModel):
    name: Optional[str] = None
    scope: Optional[str] = None
    target_script_name: Optional[str] = None
    description: Optional[str] = None


class InsertValueRequest(BaseModel):
    value: str
    index: int = 0  # 0 = Top, -1 = Bottom (Append), sonst Zwischen-Index


class RenameColumnRequest(BaseModel):
    new_column_name: str


class InsertAdjacentColumnRequest(BaseModel):
    target_column_name: str
    position: str = "right"  # "left" oder "right"
    column: CreateColumnRequest


class GridColumnDTO(BaseModel):
    id: uuid.UUID
    column_name: str
    data_type: str
    generator_type: str = "none"
    generator_config: Dict[str, Any] = Field(default_factory=dict)
    total_items: int = 0
    latest_virtual_value: Optional[str] = None


class GridDataResponse(BaseModel):
    pool_id: uuid.UUID
    pool_name: str
    scope: str
    columns: List[GridColumnDTO]
    rows: List[Dict[str, Any]]
    page: int
    page_size: int
    total_rows: int
    total_pages: int
    master_records: int
    prod_items_count: int


class ImportCsvRequest(BaseModel):
    csv_content: str
    delimiter: Optional[str] = None  # None for auto-detect (comma, semicolon, tab)
    mode: Optional[str] = "append"  # 'append' oder 'drop'
    import_mode: Optional[str] = None  # Alias for mode
    has_header: Optional[bool] = True
    new_pool_name: Optional[str] = None
    scope: Optional[str] = "shared"
    target_script_name: Optional[str] = None
    column_types: Optional[Dict[str, str]] = Field(default_factory=dict)
    source_file: Optional[str] = None



class DatabaseConnectionDTO(BaseModel):
    id: uuid.UUID
    name: str
    db_type: str = "postgres"
    connection_url: str
    description: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class CreateDatabaseConnectionRequest(BaseModel):
    name: str
    db_type: Optional[str] = "postgres"
    connection_url: str
    description: Optional[str] = None


class TestDatabaseConnectionRequest(BaseModel):
    connection_url: Optional[str] = None
    connection_id: Optional[uuid.UUID] = None


class TestDatabaseConnectionResponse(BaseModel):
    status: str  # "CONNECTED" oder "ERROR"
    message: str
    latency_ms: Optional[float] = None
    server_version: Optional[str] = None


class PreviewSqlQueryRequest(BaseModel):
    connection_url: Optional[str] = None
    connection_id: Optional[uuid.UUID] = None
    sql_query: str
    limit: Optional[int] = 20


class PreviewSqlQueryResponse(BaseModel):
    columns: List[str]
    rows: List[Dict[str, Any]]
    total_preview_count: int
    execution_time_ms: float


class ImportSqlQueryRequest(BaseModel):
    db_connection_url: Optional[str] = None
    connection_id: Optional[uuid.UUID] = None
    connection_name: Optional[str] = None
    sql_query: str
    mode: Optional[str] = "append"  # 'append' oder 'drop'
    pool_id: Optional[uuid.UUID] = None
    new_pool_name: Optional[str] = None
    scope: Optional[str] = "shared"
    column_types: Optional[Dict[str, str]] = Field(default_factory=dict)
    max_rows: Optional[int] = 50000


class ReplicatePoolRequest(BaseModel):
    purge_prod_first: Optional[bool] = True


class ReplicatePoolResponse(BaseModel):
    status: str
    pool_id: uuid.UUID
    pool_name: str
    columns_replicated: int
    items_replicated: Dict[str, int]
    message: str


class FeedBatchRequest(BaseModel):
    columns: List[str]
    count: Optional[int] = 10  # Standardmäßig 10 Zeilen Batch-Prefetch


class FeedBatchResponse(BaseModel):
    pool_name: str
    columns: List[str]
    count: int
    rows: List[Dict[str, Any]]
    exhausted: bool = False
    exhausted_column: Optional[str] = None


class LuaScriptFunctionDTO(BaseModel):
    id: uuid.UUID
    name: str
    display_name: str
    description: Optional[str] = None
    category: str = "Generatoren"
    script_code: str
    sample_params: Dict[str, Any] = Field(default_factory=lambda: {"keys": [], "argv": []})
    is_builtin: bool = False
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class CreateLuaScriptRequest(BaseModel):
    name: str
    display_name: str
    description: Optional[str] = None
    category: Optional[str] = "Generatoren"
    script_code: str
    sample_params: Optional[Dict[str, Any]] = Field(default_factory=lambda: {"keys": [], "argv": []})


class UpdateLuaScriptRequest(BaseModel):
    name: Optional[str] = None
    display_name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    script_code: Optional[str] = None
    sample_params: Optional[Dict[str, Any]] = None


class TestLuaScriptRequest(BaseModel):
    script_code: Optional[str] = None
    script_id: Optional[uuid.UUID] = None
    instance_id: Optional[uuid.UUID] = None
    keys: Optional[List[str]] = Field(default_factory=list)
    argv: Optional[List[str]] = Field(default_factory=list)


class TestLuaScriptResponse(BaseModel):
    success: bool
    result: Any
    execution_time_ms: float
    error: Optional[str] = None


class UpdateColumnGeneratorRequest(BaseModel):
    generator_type: Optional[str] = "custom_lua"
    generator_config: Optional[Dict[str, Any]] = Field(default_factory=dict)


class RegisterDateFormatRequest(BaseModel):
    format_id: str = Field(..., description="Preset-ID oder custom:<strftime>-Muster")
    pattern: Optional[str] = None
    label: Optional[str] = None
    sample_value: Optional[str] = None


class DateFormatDTO(BaseModel):
    id: str
    pattern: Optional[str] = None
    label: Optional[str] = None
    sample_value: Optional[str] = None
    source: Optional[str] = None


