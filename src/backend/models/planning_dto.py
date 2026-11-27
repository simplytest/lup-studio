import uuid
from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field


class RequirementDocumentDTO(BaseModel):
    id: uuid.UUID
    filename: str
    kind: str
    rel_path: str
    sha256: str
    size: int
    version: int
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class CreateRequirementDocumentRequest(BaseModel):
    project_id: uuid.UUID
    filename: str
    kind: str  # text, pdf, docx, openapi, har
    text: Optional[str] = None
    content_base64: Optional[str] = None


class AssessmentDTO(BaseModel):
    mode: str
    document_count: int
    detail_level: str
    anchor_count: int
    questions: List[str] = Field(default_factory=list)
    answers: Dict[str, str] = Field(default_factory=dict)


class AssessmentSaveRequest(BaseModel):
    project_id: uuid.UUID
    mode: Optional[str] = "standard"
    questions: List[str] = Field(default_factory=list)
    answers: Dict[str, str] = Field(default_factory=dict)


class GenerateRequest(BaseModel):
    project_id: uuid.UUID
    mode: Optional[str] = None
    answers: Dict[str, str] = Field(default_factory=dict)


class GeneratedScenarioDTO(BaseModel):
    ref: str
    name: str
    description: str
    test_type: Optional[str] = None
    workload_type: Optional[str] = None
    criteria: List[str] = Field(default_factory=list)
    source_ref: Optional[str] = None


class GeneratedTaskDTO(BaseModel):
    ref: str
    title: str
    description: Optional[str] = None
    type: str = "scenario"
    priority: str = "medium"
    status: str = "draft"
    source_ref: Optional[str] = None


class GenerationResultDTO(BaseModel):
    mode: str
    scenarios: List[GeneratedScenarioDTO] = Field(default_factory=list)
    tasks: List[GeneratedTaskDTO] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)


class ApplyRequest(BaseModel):
    project_id: uuid.UUID
    scenarios: List[GeneratedScenarioDTO] = Field(default_factory=list)
    tasks: List[GeneratedTaskDTO] = Field(default_factory=list)


class ApplyResultDTO(BaseModel):
    created_scenarios: int
    created_tasks: int
    created_files: int = 0
    created_flow_names: List[str] = Field(default_factory=list)
    backlog_tasks: List[Dict] = Field(default_factory=list)


class AppliedScenarioDTO(BaseModel):
    id: uuid.UUID
    name: str
    description: Optional[str] = None
    test_type: Optional[str] = None
    workload_type: Optional[str] = None
    created_at: Optional[datetime] = None


class AppliedTaskDTO(BaseModel):
    id: uuid.UUID
    title: str
    description: Optional[str] = None
    type: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    created_at: Optional[datetime] = None


class AppliedResultDTO(BaseModel):
    """Bereits übernommene Planungs-Artefakte eines Projekts (read-only Anzeige)."""
    scenarios: List[AppliedScenarioDTO] = Field(default_factory=list)
    tasks: List[AppliedTaskDTO] = Field(default_factory=list)


class UpdateTaskRequest(BaseModel):
    """Aktualisierung eines übernommenen Tasks (Titel, Beschreibung, Typ, Priorität, Status)."""
    title: Optional[str] = None
    description: Optional[str] = None
    type: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None


class TaskDeletedDTO(BaseModel):
    deleted: int


class PlanningActivityEventDTO(BaseModel):
    id: uuid.UUID
    event_type: str
    summary: str
    details: Dict[str, Any] = Field(default_factory=dict)
    at: datetime
    actor_name: Optional[str] = None
