import uuid
from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field

class ScriptCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    folder_id: Optional[uuid.UUID] = None
    content: Optional[str] = ""
    script_options_json: Optional[Dict[str, Any]] = Field(default_factory=dict)
    raw_har_content: Optional[str] = None
    raw_events_json: Optional[str] = None

class ScriptSaveAsRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    folder_id: Optional[uuid.UUID] = None
    content: Optional[str] = None
    script_options_json: Optional[Dict[str, Any]] = None

class HarImportRequest(BaseModel):
    name: str = Field(default="har_scenario.js", min_length=1, max_length=255)
    har_content: str
    filter_assets: bool = True
    folder_id: Optional[uuid.UUID] = None

class RecordUrlRequest(BaseModel):
    name: str = Field(default="recorded_scenario.js", min_length=1, max_length=255)
    url: str
    vus: int = 1
    duration: str = "10s"
    think_time: float = 1.0
    folder_id: Optional[uuid.UUID] = None

class ScriptUpdateRequest(BaseModel):
    content: Optional[str] = None
    name: Optional[str] = None
    folder_id: Optional[uuid.UUID] = None
    script_options_json: Optional[Dict[str, Any]] = None

class ScriptResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    folder_id: Optional[uuid.UUID] = None
    name: str
    version: int
    content: str
    raw_har_content: Optional[str] = None
    companion_files: List[Dict[str, Any]] = []
    script_options_json: Dict[str, Any] = {}
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class FolderCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    parent_id: Optional[uuid.UUID] = None

class FolderUpdateRequest(BaseModel):
    name: Optional[str] = None
    parent_id: Optional[uuid.UUID] = None

class FolderResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    parent_id: Optional[uuid.UUID] = None
    name: str
    created_at: datetime
    scripts: List[ScriptResponse] = []
    subfolders: List['FolderResponse'] = []

    class Config:
        from_attributes = True

FolderResponse.model_rebuild()

class ProjectCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    engine_type: str = Field(default="k6", pattern="^(k6|jmeter)$")
    icon: Optional[str] = None
    workspace_path: Optional[str] = None
    config_json: Optional[Dict[str, Any]] = Field(default_factory=dict)

class ProjectUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    icon: Optional[str] = None
    config_json: Optional[Dict[str, Any]] = None

class ProjectResponse(BaseModel):
    id: uuid.UUID
    owner_id: uuid.UUID
    name: str
    description: Optional[str] = None
    engine_type: str
    config_json: Dict[str, Any]
    created_at: datetime
    updated_at: datetime
    folders: List[FolderResponse] = []
    scripts: List[ScriptResponse] = []

    class Config:
        from_attributes = True


class ProjectTrashEntryResponse(BaseModel):
    id: uuid.UUID
    name: str
    engine_type: str
    deleted_at: datetime

    class Config:
        from_attributes = True


class ProjectTrashPurgeResponse(BaseModel):
    deleted_count: int
