import uuid
from datetime import datetime
from typing import Optional, Dict, Any
from pydantic import BaseModel, Field


class TestCriterionCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    is_global: bool = Field(default=True)
    project_id: Optional[uuid.UUID] = None
    payload: Dict[str, Any] = Field(default_factory=dict)


class TestCriterionUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    is_global: Optional[bool] = None
    project_id: Optional[uuid.UUID] = None
    payload: Optional[Dict[str, Any]] = None


class TestCriterionResponse(BaseModel):
    id: uuid.UUID
    owner_id: uuid.UUID
    project_id: Optional[uuid.UUID] = None
    is_global: bool
    name: str
    description: Optional[str] = None
    payload: Dict[str, Any]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
