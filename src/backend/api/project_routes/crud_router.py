"""Project CRUD, workspace trash lifecycle, and folder management routes."""

import os
import shutil
import uuid
import zipfile
from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.api.auth_router import get_current_user
from src.backend.api.project_routes.helpers import (
    _require_workspace_manifest_writable,
    enrich_project_with_companions,
    get_owned_project_or_404,
    sync_workspace_manifest,
    validate_safe_single_filename,
)
from src.backend.config import config
from src.backend.db.connection import get_db
from src.backend.db.repositories.project_repo import ProjectRepository
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.models.auth_dto import UserResponse
from src.backend.models.project_dto import (
    FolderCreateRequest,
    FolderResponse,
    FolderUpdateRequest,
    ProjectCreateRequest,
    ProjectResponse,
    ProjectTrashEntryResponse,
    ProjectTrashPurgeResponse,
    ProjectUpdateRequest,
)
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.workspace_trash_service import WorkspaceTrashService

router = APIRouter()

_PROTECTED_PROJECT_CONFIG_KEYS = frozenset({"local_disk_path", "local_path"})


def _strip_protected_config_keys(raw_cfg: dict) -> dict:
    """Return a shallow copy of client-supplied config_json without server-managed disk paths."""
    return {k: v for k, v in raw_cfg.items() if k not in _PROTECTED_PROJECT_CONFIG_KEYS}


def _validate_requested_workspace_path(raw_path: str, current_user: UserResponse) -> str:
    """Validate that a client-supplied workspace_path stays within allowed workspace roots."""
    if "\x00" in raw_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ungültiger Workspace-Pfad.",
        )
    cleaned = raw_path.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Workspace-Pfad darf nicht leer sein.",
        )
    if any(seg == ".." for seg in cleaned.replace("\\", "/").split("/")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Workspace-Pfad darf keine '..'-Segmente enthalten.",
        )

    candidate = Path(os.path.expanduser(cleaned)).resolve()
    allowed_roots = [Path(os.path.expanduser(config.workspace_dir)).resolve()]
    if current_user.local_workspace_path:
        user_root = Path(os.path.expanduser(current_user.local_workspace_path)).resolve()
        if user_root not in allowed_roots:
            allowed_roots.append(user_root)

    for root in allowed_roots:
        try:
            candidate.relative_to(root)
            return str(candidate)
        except ValueError:
            continue

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Workspace-Pfad liegt außerhalb des erlaubten Workspace-Verzeichnisses.",
    )


def _resolve_workspace_archive_path(owner_id: uuid.UUID, project_id: uuid.UUID) -> Path:
    """Resolve archive path via project_router so test monkeypatches intercept it."""
    from src.backend.api import project_router as project_router_mod

    return project_router_mod._workspace_archive_path(owner_id, project_id)


@router.get("", response_model=List[ProjectResponse])
def list_projects(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List active projects owned by the authenticated user without blocking Git sync."""
    projects = ProjectRepository(db).list_by_owner(current_user.id)
    return [enrich_project_with_companions(p, strip_heavy_content=True) for p in projects]


@router.get("/workspace-trash", response_model=List[ProjectTrashEntryResponse])
def list_deleted_workspaces(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List soft-deleted workspaces currently in the user's trash."""
    return ProjectRepository(db).list_deleted_by_owner(current_user.id)


@router.delete("/workspace-trash/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def purge_deleted_workspace(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permanently delete a single trashed workspace and its zip archive."""
    repo = ProjectRepository(db)
    project = repo.get_deleted_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace im Papierkorb nicht gefunden.")

    archive = Path(project.trash_archive_path).expanduser() if project.trash_archive_path else None
    staged_archive = archive.with_name(f".{archive.name}.{uuid.uuid4().hex}.purge") if archive else None
    try:
        if archive and archive.exists():
            os.replace(archive, staged_archive)
        if not repo.delete(project_id, current_user.id):
            raise FileNotFoundError("Workspace im Papierkorb nicht gefunden.")
    except Exception as exc:
        db.rollback()
        if staged_archive and staged_archive.exists():
            os.replace(staged_archive, archive)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Workspace konnte nicht endgültig gelöscht werden.",
        ) from exc
    if staged_archive:
        staged_archive.unlink(missing_ok=True)
    return None


@router.delete("/workspace-trash", response_model=ProjectTrashPurgeResponse)
def purge_all_deleted_workspaces(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permanently purge all trashed workspaces for the current user."""
    projects = ProjectRepository(db).list_deleted_by_owner(current_user.id)
    staged_archives = []
    try:
        for project in projects:
            if not project.trash_archive_path:
                continue
            archive = Path(project.trash_archive_path).expanduser()
            if archive.exists():
                staged = archive.with_name(f".{archive.name}.{uuid.uuid4().hex}.purge")
                os.replace(archive, staged)
                staged_archives.append((staged, archive))
        for project in projects:
            db.delete(project)
        db.commit()
    except Exception as exc:
        db.rollback()
        for staged, archive in staged_archives:
            if staged.exists():
                os.replace(staged, archive)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Papierkorb konnte nicht geleert werden.",
        ) from exc

    for staged, _archive in staged_archives:
        staged.unlink(missing_ok=True)
    return ProjectTrashPurgeResponse(deleted_count=len(projects))


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    req: ProjectCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Initialize a Git workspace on disk and persist the new project with default folders/script."""
    project_repo = ProjectRepository(db)
    script_repo = ScriptRepository(db)

    if req.workspace_path is not None and (req.workspace_path.strip() or "\x00" in req.workspace_path):
        workspace_path = _validate_requested_workspace_path(req.workspace_path, current_user)
    else:
        workspace_path = current_user.local_workspace_path or config.workspace_dir
    try:
        project_dir, script_name, script_content = GitWorkspaceService.initialize_project_workspace(
            base_workspace_path=workspace_path,
            project_name=req.name,
            engine_type=req.engine_type,
            description=req.description or "",
        )
    except PermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Workspace-Verzeichnis ist nicht beschreibbar: {workspace_path}. "
                f"Prüfe den Zugriff des luprunner-Prozesses oder wähle einen anderen Pfad."
            ),
        ) from exc

    cfg = _strip_protected_config_keys(req.config_json or {})
    cfg["local_disk_path"] = str(project_dir)
    cfg["icon"] = req.icon or ("⚡" if req.engine_type == "k6" else "☕")

    project = project_repo.create(
        owner_id=current_user.id,
        name=req.name,
        description=req.description,
        engine_type=req.engine_type,
        config_json=cfg,
    )

    standard_folders = GitWorkspaceService.ensure_standard_folders_in_db(db, project.id)
    scripts_folder = standard_folders.get("scripts")

    script_repo.create_script(
        project_id=project.id,
        name=script_name,
        content=script_content,
        folder_id=scripts_folder.id if scripts_folder else None,
    )

    sync_workspace_manifest(
        script_repo,
        project,
        str(project_dir),
        commit_msg=f"Initialize workspace manifest: {req.name}",
    )

    full_project = project_repo.get_by_id(project.id, current_user.id)
    return enrich_project_with_companions(full_project)


@router.post("/{project_id}/restore", response_model=ProjectResponse)
def restore_deleted_workspace(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Restore a soft-deleted workspace from its trash zip archive."""
    repo = ProjectRepository(db)
    project = repo.get_deleted_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace im Papierkorb nicht gefunden.")

    archive_path = project.trash_archive_path or ""
    try:
        restored_path = WorkspaceTrashService.restore_workspace(
            archive_path,
            project.deleted_workspace_path or "",
        )
        repo.restore_deleted(project, str(restored_path))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except FileExistsError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except (ValueError, OSError, zipfile.BadZipFile) as exc:
        shutil.rmtree(project.deleted_workspace_path or "", ignore_errors=True)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    WorkspaceTrashService.purge_archive(archive_path)
    project = repo.get_by_id(project_id, current_user.id)
    return enrich_project_with_companions(project)


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return a single project enriched with companion file metadata."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    return enrich_project_with_companions(project)


@router.put("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: uuid.UUID,
    req: ProjectUpdateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update project metadata and rename the underlying Git workspace folder if renamed."""
    repo = ProjectRepository(db)
    project = get_owned_project_or_404(db, project_id, current_user.id)

    cfg = dict(project.config_json or {})
    if req.icon is not None:
        cfg["icon"] = req.icon
    if req.config_json is not None:
        cfg.update(_strip_protected_config_keys(req.config_json))

    old_name = project.name
    new_name = req.name.strip() if req.name else old_name

    if new_name != old_name:
        local_disk = cfg.get("local_disk_path")
        if local_disk:
            new_path = GitWorkspaceService.rename_project_workspace(
                current_disk_path=local_disk,
                new_project_name=new_name,
                description=req.description or project.description or "",
            )
            if new_path:
                cfg["local_disk_path"] = str(new_path)
                cfg["name"] = new_name

    updated = repo.update(
        project_id=project_id,
        owner_id=current_user.id,
        name=new_name,
        description=req.description,
        config_json=cfg,
    )
    return enrich_project_with_companions(updated)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Archive a project's workspace into the trash zip and soft-delete the database record."""
    repo = ProjectRepository(db)
    project = get_owned_project_or_404(db, project_id, current_user.id)

    local_path = (project.config_json or {}).get("local_disk_path")
    if not local_path:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Workspace-Pfad fehlt; das Projekt kann nicht archiviert werden.",
        )

    archive_path = _resolve_workspace_archive_path(current_user.id, project.id)
    source = Path(local_path).expanduser().resolve()
    staged_workspace = source.with_name(f".{source.name}.trash-pending-{uuid.uuid4().hex}")
    try:
        WorkspaceTrashService.archive_workspace(str(source), str(archive_path))
        os.replace(source, staged_workspace)
        repo.mark_deleted(project, str(source), str(archive_path))
    except FileNotFoundError as exc:
        if staged_workspace.exists() and not source.exists():
            os.replace(staged_workspace, source)
        WorkspaceTrashService.purge_archive(str(archive_path))
        db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except Exception as exc:
        if staged_workspace.exists() and not source.exists():
            os.replace(staged_workspace, source)
        WorkspaceTrashService.purge_archive(str(archive_path))
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Workspace konnte nicht in den Papierkorb verschoben werden.",
        ) from exc

    shutil.rmtree(staged_workspace, ignore_errors=True)
    return None


@router.post("/{project_id}/folders", response_model=FolderResponse, status_code=status.HTTP_201_CREATED)
def create_folder(
    project_id: uuid.UUID,
    req: FolderCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a folder inside a project and synchronize it to the local Git workspace."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    clean_name = validate_safe_single_filename(req.name, field_label="Ordnername")
    folder = s_repo.create_folder(project_id, clean_name, parent_id=req.parent_id)

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        folder_disk_path = s_repo.get_folder_disk_path(folder.id, project_id)
        GitWorkspaceService.create_folder(local_path, folder_disk_path)
        sync_workspace_manifest(s_repo, project, local_path, f"Add folder to workspace manifest: {clean_name}")

    return FolderResponse.model_validate(folder)


@router.put("/{project_id}/folders/{folder_id}", response_model=FolderResponse)
def update_folder(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    req: FolderUpdateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Rename or move a folder and reflect path changes in the Git workspace."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    if not s_repo.get_folder(folder_id, project_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ordner nicht gefunden.")

    old_disk_path = s_repo.get_folder_disk_path(folder_id, project_id)
    new_name = (
        validate_safe_single_filename(req.name, field_label="Ordnername")
        if req.name is not None
        else None
    )
    updated = s_repo.update_folder(folder_id, project_id, name=new_name, parent_id=req.parent_id)
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ordner nicht gefunden.")

    new_disk_path = s_repo.get_folder_disk_path(folder_id, project_id)
    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        if old_disk_path != new_disk_path:
            GitWorkspaceService.rename_folder(local_path, old_disk_path, new_disk_path)
        sync_workspace_manifest(s_repo, project, local_path, f"Update folder in workspace manifest: {updated.name}")

    return FolderResponse.model_validate(updated)


@router.delete("/{project_id}/folders/{folder_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_folder(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a folder from disk and database after verifying manifest writability."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    existing_folder = s_repo.get_folder(folder_id, project_id)
    if not existing_folder:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ordner nicht gefunden.")

    old_disk_path = s_repo.get_folder_disk_path(folder_id, project_id)
    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    _require_workspace_manifest_writable(local_path)
    if local_path and old_disk_path:
        GitWorkspaceService.delete_folder(local_path, old_disk_path)

    if not s_repo.delete_folder(folder_id, project_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ordner nicht gefunden.")

    sync_workspace_manifest(
        s_repo,
        project,
        local_path,
        f"Delete folder from workspace manifest: {existing_folder.name}",
    )
    return None
