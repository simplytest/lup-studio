"""
DTOs für das Workspace-Management (Team-Stand, Arbeitskopie, Teststand).

Die Begriffe bleiben fachlich/lasttest-nah. Git-Begriffe werden nur intern
verwendet und nicht nach außen gereicht.
"""

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class TeamStandResponse(BaseModel):
    """Fachliche Beschreibung des Team-Stands."""

    mode: str = "local"
    source_label: Optional[str] = None
    source_location: Optional[str] = None
    cloned_from_workspace_id: Optional[str] = None
    cloned_from_git_commit: Optional[str] = None


class PortableConfigRequest(BaseModel):
    """Portabilitaet (Mehrrechner-Nutzung) aktivieren/deaktivieren."""

    enabled: bool = True
    source_location: Optional[str] = Field(default=None, description="Remote-Quelle (Team-Stand-URL).")
    source_label: Optional[str] = None


class PortableStatusResponse(BaseModel):
    """Status der Portabilitaet eines Workspace."""

    portable: bool = False
    branch: Optional[str] = None
    remote_url: Optional[str] = None
    has_remote: bool = False


class TestStandResponse(BaseModel):
    """Fachliche Beschreibung eines Teststands."""

    id: str
    display_name: str
    sut_version: Optional[str] = None
    kind: str = "working"
    branch_ref: Optional[str] = None
    baseline_ref: Optional[str] = None
    derived_from: Optional[str] = None
    frozen_at: Optional[str] = None


class WorkspaceOverviewResponse(BaseModel):
    """Übersicht über den Workspace inklusive Testständen und Team-Stand."""

    workspace_id: Optional[str] = None
    workspace_name: str
    default_engine: Optional[str] = None
    workspace_path: str
    active_test_stand_id: Optional[str] = None
    current_branch: Optional[str] = None
    has_unsaved_changes: bool = False
    team_stand: TeamStandResponse
    test_stands: List[TestStandResponse] = Field(default_factory=list)
    portable: PortableStatusResponse = Field(default_factory=PortableStatusResponse)


class TestStandCreateRequest(BaseModel):
    """Neuen SUT-Stand anlegen."""

    display_name: str = Field(..., min_length=1, max_length=255)
    sut_version: Optional[str] = Field(default=None, max_length=64)
    derived_from: Optional[str] = None


class TestStandActivateRequest(BaseModel):
    """Stand wechseln."""

    save_pending: bool = False
    commit_message: Optional[str] = None


class TestStandFreezeRequest(BaseModel):
    """Regression fixieren."""

    save_pending: bool = True
    commit_message: Optional[str] = None


class TestStandCompareRequest(BaseModel):
    """Zwei Teststände vergleichen."""

    base_stand_id: str
    target_stand_id: str


class TeamStandConfigRequest(BaseModel):
    """Team-Stand konfigurieren."""

    mode: str = Field(default="local", pattern="^(local|server)$")
    source_label: Optional[str] = None
    source_location: Optional[str] = None


class WorkspaceCloneRequest(BaseModel):
    """Physischen Workspace-Klon anlegen."""

    target_path: str = Field(..., min_length=1)
    mode: str = Field(default="current", pattern="^(current|selected|all)$")
    selected_stand_ids: List[str] = Field(default_factory=list)
    new_workspace_name: Optional[str] = None
    init_history: bool = True


class WorkspaceActionResult(BaseModel):
    """Einheitliches Ergebnis einer fachlichen Workspace-Aktion."""

    ok: bool = True
    message: str = ""
    detail: Dict[str, Any] = Field(default_factory=dict)


class WorkspaceManifestResponse(BaseModel):
    """Rohinhalt der zentralen workspace.json (bearbeitbar im Editor)."""

    workspace_path: str
    manifest_path: str
    content: str


class WorkspaceManifestSaveRequest(BaseModel):
    """Speichert den bearbeiteten workspace.json-Text."""

    content: str


class WorkspaceTrashEntry(BaseModel):
    """Ein wiederherstellbares Workspace-Artefakt aus dem Papierkorb."""

    id: str
    name: str
    original_path: str
    kind: str = "file"
    modified_at: float


class WorkspaceTrashResponse(BaseModel):
    """Einträge des lokalen Workspace-Papierkorbs."""

    entries: List[WorkspaceTrashEntry] = Field(default_factory=list)


class WorkspaceTrashRestoreRequest(BaseModel):
    """Kennung des wiederherzustellenden Papierkorb-Eintrags."""

    entry_id: str = Field(..., min_length=1)


class WorkspaceTrashPurgeRequest(BaseModel):
    """Kennung des endgültig zu löschenden Papierkorb-Eintrags."""

    entry_id: str = Field(..., min_length=1)


class PortableSyncEntryResult(BaseModel):
    """Ergebnis des Abgleichs eines einzelnen Workspace."""

    workspace: str
    action: str = ""
    ok: bool = True
    reason: Optional[str] = None
    message: str = ""


class PortableSyncAllResponse(BaseModel):
    """Aggregiertes Ergebnis des Mehrrechner-Abgleichs (Login)."""

    ok: bool = True
    count: int = 0
    offline: int = 0
    results: List[PortableSyncEntryResult] = Field(default_factory=list)
