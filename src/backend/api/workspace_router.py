"""
Fachlicher Workspace-/Teststand-Router.

Diese Endpunkte sprechen Lasttest-Sprache (Team-Stand, Arbeitskopie, Teststand)
und verbergen Git-Begriffe. Die bestehenden `git_router`-Endpunkte bleiben als
Expertenansicht erhalten.
"""

import json
import uuid
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.api.auth_router import get_current_user
from src.backend.db.connection import get_db
from src.backend.db.models import Project
from src.backend.models.auth_dto import UserResponse
from src.backend.models.workspace_dto import (
    PortableConfigRequest,
    PortableStatusResponse,
    TeamStandConfigRequest,
    TeamStandResponse,
    TestStandActivateRequest,
    TestStandCompareRequest,
    TestStandCreateRequest,
    TestStandFreezeRequest,
    TestStandResponse,
    WorkspaceActionResult,
    WorkspaceCloneRequest,
    WorkspaceManifestResponse,
    WorkspaceManifestSaveRequest,
    WorkspaceOverviewResponse,
    WorkspaceTrashResponse,
    WorkspaceTrashPurgeRequest,
    WorkspaceTrashRestoreRequest,
)
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.team_stand_service import TeamStandService
from src.backend.services.test_stand_service import TestStandService
from src.backend.services.portable_sync_service import PortableSyncService
from src.backend.services.workspace_clone_service import WorkspaceCloneService
from src.backend.services.workspace_manifest_service import manifest_path, read_manifest, write_manifest

router = APIRouter(prefix="/api/v1/projects/{project_id}", tags=["Workspace Management"])


def _get_project(project_id: uuid.UUID, db: Session, user: UserResponse) -> Project:
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.owner_id == user.id,
        Project.deleted_at.is_(None)
    ).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")
    return project


def _workspace_path(project: Project, user: UserResponse) -> Path:
    cfg = project.config_json or {}
    candidate = cfg.get("local_disk_path") or cfg.get("local_path")
    if candidate:
        path = Path(candidate).expanduser().resolve()
        if path.exists() and path.is_dir():
            return path

    base = Path(user.local_workspace_path or (Path.home() / ".luprunner" / "workspaces")).expanduser().resolve()
    safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in project.name.strip())
    fallback = base / safe_name
    if fallback.exists():
        return fallback

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Kein physischer Workspace fuer Projekt '{project.name}' gefunden ({fallback}).",
    )


def _stand_response(stand: dict) -> TestStandResponse:
    return TestStandResponse(**stand)


@router.get("/workspace", response_model=WorkspaceOverviewResponse)
def get_workspace_overview(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Liefert die fachliche Uebersicht: aktiver Teststand, Staende, Team-Stand."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)

    overview = TestStandService.build_overview(
        path,
        workspace_id=str(project.id),
        workspace_name=project.name,
        default_engine=project.engine_type,
    )
    manifest = overview["manifest"]

    return WorkspaceOverviewResponse(
        workspace_id=(manifest.get("workspace") or {}).get("id"),
        workspace_name=(manifest.get("workspace") or {}).get("name") or project.name,
        default_engine=(manifest.get("workspace") or {}).get("default_engine") or project.engine_type,
        workspace_path=str(path),
        active_test_stand_id=(manifest.get("workspace") or {}).get("active_test_stand_id"),
        current_branch=overview["current_branch"],
        has_unsaved_changes=overview["has_unsaved_changes"],
        team_stand=TeamStandResponse(**TeamStandService.get_team_stand(manifest)),
        test_stands=[_stand_response(s) for s in (manifest.get("test_stands") or [])],
        portable=PortableStatusResponse(**PortableSyncService.status(manifest, user_name=current_user.name)),
    )


@router.get("/workspace/manifest", response_model=WorkspaceManifestResponse)
def get_workspace_manifest(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Liefert den Rohinhalt der zentralen workspace.json zum Bearbeiten."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    mf = manifest_path(path)

    if not mf.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"workspace.json wurde in '{path}' nicht gefunden.",
        )

    return WorkspaceManifestResponse(
        workspace_path=str(path),
        manifest_path=str(mf),
        content=mf.read_text(encoding="utf-8"),
    )


@router.put("/workspace/manifest", response_model=WorkspaceManifestResponse)
def save_workspace_manifest(
    project_id: uuid.UUID,
    req: WorkspaceManifestSaveRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Speichert die bearbeitete workspace.json (JSON-Objekt erforderlich)."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)

    try:
        parsed = json.loads(req.content)
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ungueltiges JSON: {exc.msg} (Zeile {exc.lineno}, Spalte {exc.colno}).",
        )

    if not isinstance(parsed, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Das Manifest muss ein JSON-Objekt sein.",
        )

    mf = write_manifest(path, parsed)
    return WorkspaceManifestResponse(
        workspace_path=str(path),
        manifest_path=str(mf),
        content=mf.read_text(encoding="utf-8"),
    )


@router.get("/workspace/trash", response_model=WorkspaceTrashResponse)
def list_workspace_trash(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Listet lokal gelöschte Workspace-Artefakte samt Companion-Dateien."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    return WorkspaceTrashResponse(entries=GitWorkspaceService.list_trash_entries(path))


@router.post("/workspace/trash/restore", response_model=WorkspaceActionResult)
def restore_workspace_trash(
    project_id: uuid.UUID,
    req: WorkspaceTrashRestoreRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Stellt einen Eintrag konfliktfrei wieder her und aktualisiert den Index."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        GitWorkspaceService.ensure_workspace_manifest_writable(str(path))
        restored = GitWorkspaceService.restore_trash_entry(path, req.entry_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except FileExistsError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    GitWorkspaceService.synchronize_workspace(db, project)
    return WorkspaceActionResult(
        ok=True,
        message=f"'{restored['name']}' wurde wiederhergestellt.",
        detail=restored,
    )


@router.post("/workspace/trash/purge", response_model=WorkspaceActionResult)
def purge_workspace_trash(
    project_id: uuid.UUID,
    req: WorkspaceTrashPurgeRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Löscht einen Papierkorb-Eintrag endgültig und unwiderruflich."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        GitWorkspaceService.ensure_workspace_manifest_writable(str(path))
        purged = GitWorkspaceService.purge_trash_entry(path, req.entry_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return WorkspaceActionResult(
        ok=True,
        message=f"'{purged['name']}' wurde endgültig gelöscht.",
        detail=purged,
    )


@router.post("/test-stands", response_model=TestStandResponse, status_code=status.HTTP_201_CREATED)
def create_test_stand(
    project_id: uuid.UUID,
    req: TestStandCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Legt einen neuen SUT-Stand an (abgeleitet vom aktiven Stand)."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        stand = TestStandService.create_stand(
            path,
            display_name=req.display_name,
            sut_version=req.sut_version,
            derived_from=req.derived_from,
        )
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return _stand_response(stand)


@router.post("/test-stands/{stand_id}/activate", response_model=TestStandResponse)
def activate_test_stand(
    project_id: uuid.UUID,
    stand_id: str,
    req: TestStandActivateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Wechselt den aktiven Teststand."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        stand = TestStandService.activate_stand(
            path,
            stand_id=stand_id,
            save_pending=req.save_pending,
            commit_message=req.commit_message,
        )
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return _stand_response(stand)


@router.post("/test-stands/{stand_id}/freeze", response_model=TestStandResponse)
def freeze_test_stand(
    project_id: uuid.UUID,
    stand_id: str,
    req: TestStandFreezeRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fixiert den aktiven Stand als Referenzstand (Regression)."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        stand = TestStandService.freeze_stand(
            path,
            stand_id=stand_id,
            save_pending=req.save_pending,
            commit_message=req.commit_message,
        )
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return _stand_response(stand)


@router.post("/test-stands/compare", response_model=WorkspaceActionResult)
def compare_test_stands(
    project_id: uuid.UUID,
    req: TestStandCompareRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Vergleicht zwei Teststaende fachlich (Diff)."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        result = TestStandService.compare_stands(
            path,
            base_stand_id=req.base_stand_id,
            target_stand_id=req.target_stand_id,
        )
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return WorkspaceActionResult(ok=True, message="Vergleich erstellt.", detail=result)


@router.put("/workspace/team-stand", response_model=TeamStandResponse)
def configure_team_stand(
    project_id: uuid.UUID,
    req: TeamStandConfigRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Konfiguriert die Quelle des Team-Stands."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    team_stand = TeamStandService.configure(
        path,
        mode=req.mode,
        source_label=req.source_label,
        source_location=req.source_location,
    )
    return TeamStandResponse(**team_stand)


@router.post("/workspace/publish", response_model=WorkspaceActionResult)
def publish_changes(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Veroeffentlicht die Aenderungen der Arbeitskopie im Team-Stand."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        result = TeamStandService.publish_changes(path)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return WorkspaceActionResult(ok=True, message="Aenderungen veroeffentlicht.", detail=result)


@router.post("/workspace/sync-stand", response_model=WorkspaceActionResult)
def sync_team_stand(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Aktualisiert die Arbeitskopie aus dem Team-Stand."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        result = TeamStandService.update_from_team_stand(path)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return WorkspaceActionResult(ok=True, message="Team-Stand abgeglichen.", detail=result)


@router.post("/workspace/clone", response_model=WorkspaceActionResult)
def clone_workspace(
    project_id: uuid.UUID,
    req: WorkspaceCloneRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Erzeugt eine physische Arbeitskopie (drei Modi)."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        result = WorkspaceCloneService.clone(
            workspace_path=path,
            target_path=req.target_path,
            mode=req.mode,
            selected_stand_ids=req.selected_stand_ids,
            new_workspace_name=req.new_workspace_name,
            init_history=req.init_history,
        )
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return WorkspaceActionResult(ok=True, message="Arbeitskopie angelegt.", detail=result)


def _export_workspace_remote(project: Project, user: UserResponse, db: Session) -> None:
    """Spiegelt Portable-Status und Remote-Quelle in die DB (fuer den Login-Abgleich)."""
    try:
        path = _workspace_path(project, user)
    except HTTPException:
        return
    manifest = read_manifest(path)
    if not manifest:
        return
    cfg = dict(project.config_json or {})
    status = PortableSyncService.status(manifest, user_name=user.name)
    cfg["portable"] = status["portable"]
    cfg["portable_branch"] = status["branch"]
    cfg["portable_remote_url"] = status["remote_url"]
    project.config_json = cfg
    db.commit()


@router.get("/workspace/portable", response_model=PortableStatusResponse)
def get_portable_status(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Liefert den Portable-Status (Mehrrechner-Nutzung) des Workspace."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    manifest = read_manifest(path)
    if not manifest:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="workspace.json nicht gefunden.")
    return PortableStatusResponse(**PortableSyncService.status(manifest, user_name=current_user.name))


@router.put("/workspace/portable", response_model=PortableStatusResponse)
def configure_portable(
    project_id: uuid.UUID,
    req: PortableConfigRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Aktiviert/deaktiviert die Portabilitaet und bindet optional die Remote-Quelle."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    try:
        if req.enabled:
            manifest = PortableSyncService.enable_portable(
                path,
                remote_url=req.source_location,
                source_label=req.source_label,
            )
        else:
            manifest = PortableSyncService.disable_portable(path)
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    _export_workspace_remote(project, current_user, db)
    return PortableStatusResponse(**PortableSyncService.status(manifest, user_name=current_user.name))


@router.post("/workspace/portable/sync", response_model=WorkspaceActionResult)
def sync_portable(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Manueller Mehrrechner-Abgleich des Workspace (Pull/Push des Nutzer-Branch)."""
    project = _get_project(project_id, db, current_user)
    path = _workspace_path(project, current_user)
    manifest = read_manifest(path)
    if not manifest:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="workspace.json nicht gefunden.")

    branch = PortableSyncService.user_branch(current_user.name, project.name)
    try:
        result = PortableSyncService.sync(path, branch)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return WorkspaceActionResult(ok=result.get("ok", False), message=result.get("message", ""), detail=result)
