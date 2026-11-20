"""
Mehrrechner-Abgleich (Portable-Sync).

Nutzerbezogene Endpunkte ohne Projektbezug. Beim Login ruft das Frontend
`POST /api/v1/portable/sync-all` auf: alle zugeordneten `portable`-Workspaces
werden abgeglichen (klonen falls neu, pullen falls vorhanden). Der Abgleich ist
offline-tolerant und fuehrt **kein** Auto-Merge durch.
"""

from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from src.backend.api.auth_router import get_current_user
from src.backend.db.connection import get_db
from src.backend.db.models import Project
from src.backend.models.auth_dto import UserResponse
from src.backend.models.workspace_dto import PortableSyncAllResponse, PortableSyncEntryResult
from src.backend.services.portable_sync_service import PortableSyncService

router = APIRouter(prefix="/api/v1/portable", tags=["Portable Sync"])


def _fallback_workspace_path(project: Project, user: UserResponse) -> Path:
    """Ableitung des erwarteten Workspace-Pfads (analog zur fachlichen Uebersicht)."""
    cfg = project.config_json or {}
    candidate = cfg.get("local_disk_path") or cfg.get("local_path")
    if candidate:
        return Path(candidate).expanduser().resolve()
    base = Path(user.local_workspace_path or (Path.home() / ".luprunner" / "workspaces")).expanduser().resolve()
    safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in project.name.strip())
    return base / safe_name


@router.post("/sync-all", response_model=PortableSyncAllResponse)
def sync_all_portable(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Gleicht alle zugeordneten portable-Workspaces des Nutzers ab."""
    projects = db.query(Project).filter(
        Project.owner_id == current_user.id,
        Project.deleted_at.is_(None)
    ).all()

    entries = []
    for project in projects:
        cfg = project.config_json or {}
        if not cfg.get("portable"):
            continue
        entries.append({
            "workspace_name": project.name,
            "workspace_path": str(_fallback_workspace_path(project, current_user)),
            "remote_url": cfg.get("portable_remote_url"),
            "branch": cfg.get("portable_branch") or PortableSyncService.user_branch(current_user.name, project.name),
        })

    summary = PortableSyncService.sync_all(entries)
    return PortableSyncAllResponse(
        ok=summary.get("ok", True),
        count=summary.get("count", 0),
        offline=summary.get("offline", 0),
        results=[PortableSyncEntryResult(**r) for r in summary.get("results", [])],
    )
