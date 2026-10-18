import uuid
from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field


class ReleaseCreateRequest(BaseModel):
    version: str = Field(..., description="Release Version, z. B. v1.0.0")
    release_notes: Optional[str] = Field(None, description="Notizen zu diesem Release-Stand")


class ProjectReleaseDTO(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    version: str
    git_commit_hash: str
    release_notes: Optional[str] = None
    released_by: Optional[uuid.UUID] = None
    released_at: Optional[datetime] = None
    scripts_count: int = 0
    snapshot_json: Dict[str, Any] = Field(default_factory=dict)

    class Config:
        from_attributes = True
