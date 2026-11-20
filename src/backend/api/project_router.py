import logging
import uuid
from datetime import datetime, timezone
from typing import List, Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, Body
from sqlalchemy.orm import Session

logger = logging.getLogger("lup.project_router")

from src.backend.db.connection import get_db
from src.backend.db.repositories.project_repo import ProjectRepository
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.models.project_dto import (
    ProjectCreateRequest,
    ProjectUpdateRequest,
    ProjectResponse,
    ProjectTrashEntryResponse,
    ProjectTrashPurgeResponse,
    FolderCreateRequest,
    FolderUpdateRequest,
    FolderResponse,
    ScriptCreateRequest,
    ScriptSaveAsRequest,
    ScriptResponse,
    ScriptUpdateRequest,
    HarImportRequest,
    RecordUrlRequest
)
import hashlib
import json
import os
import shutil
import subprocess
import zipfile
from pathlib import Path
from sqlalchemy import func
from src.backend.db.models import ProjectScript
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.har_service import HarConverterService, ENTRIES_DIR_SUFFIX, compact_recipe_entry_map
from src.backend.services.recorder_service import RecorderService
from src.backend.services.jmeter_service import JMeterService
from src.backend.services.workspace_trash_service import WorkspaceTrashService
from src.backend.api.har_router import _find_har_text_for_script

router = APIRouter(prefix="/api/v1/projects", tags=["Projects"])


def _resolve_target_folder_id(
    db: Session,
    project_id: uuid.UUID,
    file_name: str,
    requested_folder_id: Optional[uuid.UUID] = None,
    script_options: Optional[dict] = None,
    has_raw_har: bool = False,
):
    return GitWorkspaceService.resolve_target_folder_id(
        db=db,
        project_id=project_id,
        file_name=file_name,
        requested_folder_id=requested_folder_id,
        script_options=script_options,
        has_raw_har=has_raw_har,
    )


def _require_workspace_manifest_writable(local_disk_path: Optional[str]) -> None:
    if not local_disk_path:
        return
    try:
        GitWorkspaceService.ensure_workspace_manifest_writable(local_disk_path)
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


def enrich_script_companions(p, s: ScriptResponse, all_scripts: List[ScriptResponse] = None) -> ScriptResponse:
    """
    Findet oder synchronisiert die exakt zu diesem Skript passende Begleitdatei (.har).
    Verhindert Duplikate und synchronisiert verwaiste HAR-Dateien bei Umbenennungen.
    """
    local_disk = p.config_json.get("local_disk_path") if p.config_json else None
    dp = None
    disk_har_files = []
    if local_disk:
        try:
            dp = Path(os.path.expanduser(local_disk))
            if dp.exists():
                disk_har_files = list(dp.rglob("*.har"))
        except Exception:
            disk_har_files = []

    companions = []
    script_stem = Path(s.name).stem
    expected_har_name = f"{script_stem}.har"

    # Wenn ein Kochrezept vorhanden ist: Die Quell-HAR direkt als Begleitdatei referenzieren (KEINE Umbenennung auf Disk!)
    recipe = (s.script_options_json or {}).get("har_recipe")
    if recipe and recipe.get("source_har_file"):
        source_har_name = recipe.get("source_har_file")
        companions.append({"name": source_har_name, "type": "har", "source": "recipe"})
        s.companion_files = companions
        return s

    # 1. Exakter Match auf Festplatte (case-insensitive stem match)
    exact_disk_file = next((df for df in disk_har_files if df.stem.lower() == script_stem.lower()), None)

    # 2. Self-Healing: Nur für Legacy-Skripte im selben Ordner; NIEMALS Dateien im recordings-Ordner umbenennen!
    if not exact_disk_file and dp and dp.exists() and disk_har_files:
        other_stems = [
            Path(other.name).stem.lower()
            for other in (all_scripts or [])
            if str(other.id) != str(s.id)
        ]
        for df in list(disk_har_files):
            # Standalone HARs im recordings-Ordner sind vollwertige Aufnahmen und dürfen niemals umbenannt werden
            if "recordings" in df.parts:
                continue
            if df.stem.lower() not in other_stems:
                is_candidate = (
                    (len(all_scripts or []) <= 1) or
                    (df.stem.lower() in script_stem.lower()) or
                    (script_stem.lower() in df.stem.lower())
                )
                if is_candidate:
                    target_har_path = df.parent / expected_har_name
                    try:
                        df.rename(target_har_path)
                        exact_disk_file = target_har_path
                        disk_har_files.remove(df)
                        disk_har_files.append(target_har_path)
                    except Exception as e:
                        print(f"[enrich_project_with_companions] Self-healing rename notice: {e}")
                        exact_disk_file = df
                    break

    if exact_disk_file:
        companions.append({"name": exact_disk_file.name, "type": "har", "source": "disk"})
    elif s.raw_har_content:
        companions.append({"name": expected_har_name, "type": "har", "source": "db"})

    s.companion_files = companions
    return s


def enrich_project_with_companions(p, strip_heavy_content: bool = True) -> ProjectResponse:
    """
    Ergänzt Skripte um Begleitdateien (wie z. B. k6.har) aus dem lokalen Dateisystem.
    Bei strip_heavy_content=True werden schwere Datei-Inhalte (HAR Blobs und Skripte > 30 KB)
    nicht im Projektbaum mitgesendet, sondern schlank und blitzschnell on-demand nachgeladen.
    """
    p_resp = ProjectResponse.model_validate(p)
    
    def collect_folder_scripts(folders):
        res = []
        for f in folders:
            res.extend(f.scripts)
            res.extend(collect_folder_scripts(f.subfolders))
        return res

    all_scripts = list(p_resp.scripts) + collect_folder_scripts(p_resp.folders)

    for s in p_resp.scripts:
        enrich_script_companions(p, s, all_scripts)
        if strip_heavy_content:
            s.raw_har_content = None
            if s.name.lower().endswith(".har") or len(s.content or "") > 30000:
                s.content = ""

    def enrich_folder_hierarchy(folders):
        for f in folders:
            for s in f.scripts:
                enrich_script_companions(p, s, all_scripts)
                if strip_heavy_content:
                    s.raw_har_content = None
                    if s.name.lower().endswith(".har") or len(s.content or "") > 30000:
                        s.content = ""
            enrich_folder_hierarchy(f.subfolders)

    enrich_folder_hierarchy(p_resp.folders)
    return p_resp


@router.get("", response_model=List[ProjectResponse])
def list_projects(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    repo = ProjectRepository(db)
    projects = repo.list_by_owner(current_user.id)
    # Keine blockierende Git-Synchronisation bei reinem GET-Listing
    return [enrich_project_with_companions(p, strip_heavy_content=True) for p in projects]

def _workspace_archive_path(owner_id: uuid.UUID, project_id: uuid.UUID) -> Path:
    return Path.home() / ".luprunner" / "trash" / "workspaces" / str(owner_id) / f"{project_id}.zip"


@router.get("/workspace-trash", response_model=List[ProjectTrashEntryResponse])
def list_deleted_workspaces(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return ProjectRepository(db).list_deleted_by_owner(current_user.id)


@router.post("/{project_id}/restore", response_model=ProjectResponse)
def restore_deleted_workspace(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    repo = ProjectRepository(db)
    project = repo.get_deleted_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace im Papierkorb nicht gefunden.")

    archive_path = project.trash_archive_path or ""
    try:
        restored_path = WorkspaceTrashService.restore_workspace(
            archive_path,
            project.deleted_workspace_path or ""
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


@router.delete("/workspace-trash/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def purge_deleted_workspace(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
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
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Workspace konnte nicht endgültig gelöscht werden.") from exc
    if staged_archive:
        staged_archive.unlink(missing_ok=True)
    return None


@router.delete("/workspace-trash", response_model=ProjectTrashPurgeResponse)
def purge_all_deleted_workspaces(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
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
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Papierkorb konnte nicht geleert werden.") from exc

    for staged, _archive in staged_archives:
        staged.unlink(missing_ok=True)
    return ProjectTrashPurgeResponse(deleted_count=len(projects))


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    req: ProjectCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    project_repo = ProjectRepository(db)
    script_repo = ScriptRepository(db)

    # 1. Physisches Git-Workspace auf Festplatte erzeugen
    workspace_path = (req.workspace_path.strip() if req.workspace_path else None) or current_user.local_workspace_path or "~/.luprunner/workspaces"
    try:
        project_dir, script_name, script_content = GitWorkspaceService.initialize_project_workspace(
            base_workspace_path=workspace_path,
            project_name=req.name,
            engine_type=req.engine_type,
            description=req.description or ""
        )
    except PermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Workspace-Verzeichnis ist nicht beschreibbar: {workspace_path}. "
                   f"Prüfe den Zugriff des luprunner-Prozesses oder wähle einen anderen Pfad."
        ) from exc

    # 2. In PostgreSQL persistieren
    cfg = req.config_json or {}
    cfg["local_disk_path"] = str(project_dir)
    cfg["icon"] = req.icon or ("⚡" if req.engine_type == "k6" else "☕")

    project = project_repo.create(
        owner_id=current_user.id,
        name=req.name,
        description=req.description,
        engine_type=req.engine_type,
        config_json=cfg
    )

    # 3. Standardordner in PostgreSQL erfassen
    standard_folders = GitWorkspaceService.ensure_standard_folders_in_db(db, project.id)
    scripts_folder = standard_folders.get("scripts")

    # 4. Standard-Startskript in PostgreSQL erfassen
    script_repo.create_script(
        project_id=project.id,
        name=script_name,
        content=script_content,
        folder_id=scripts_folder.id if scripts_folder else None
    )

    GitWorkspaceService.save_workspace_manifest(
        local_disk_path=str(project_dir),
        project=project,
        scripts=script_repo.list_scripts(project.id),
        folders=script_repo.list_folders(project.id),
        commit_msg=f"Initialize workspace manifest: {req.name}"
    )

    # Neu laden inklusive Verknüpfungen
    full_project = project_repo.get_by_id(project.id, current_user.id)
    return enrich_project_with_companions(full_project)

@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    repo = ProjectRepository(db)
    project = repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")
    return enrich_project_with_companions(project)

@router.put("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: uuid.UUID,
    req: ProjectUpdateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    repo = ProjectRepository(db)
    project = repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    cfg = dict(project.config_json or {})
    if req.icon is not None:
        cfg["icon"] = req.icon
    if req.config_json is not None:
        cfg.update(req.config_json)

    old_name = project.name
    new_name = req.name.strip() if req.name else old_name

    # 1. Wenn Projektname geändert wurde: Physischen Workspace-Ordner umbenennen & Git committen
    if new_name != old_name:
        local_disk = cfg.get("local_disk_path")
        if local_disk:
            new_path = GitWorkspaceService.rename_project_workspace(
                current_disk_path=local_disk,
                new_project_name=new_name,
                description=req.description or project.description or ""
            )
            if new_path:
                cfg["local_disk_path"] = str(new_path)
                cfg["name"] = new_name

    updated = repo.update(
        project_id=project_id,
        owner_id=current_user.id,
        name=new_name,
        description=req.description,
        config_json=cfg
    )
    return enrich_project_with_companions(updated)

@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    repo = ProjectRepository(db)
    project = repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    local_path = (project.config_json or {}).get("local_disk_path")
    if not local_path:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Workspace-Pfad fehlt; das Projekt kann nicht archiviert werden.")
    archive_path = _workspace_archive_path(current_user.id, project.id)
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
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Workspace konnte nicht in den Papierkorb verschoben werden.") from exc
    shutil.rmtree(staged_workspace, ignore_errors=True)
    return None

# ==========================================
# ORDNER ENDPOINTS
# ==========================================
@router.post("/{project_id}/folders", response_model=FolderResponse, status_code=status.HTTP_201_CREATED)
def create_folder(
    project_id: uuid.UUID,
    req: FolderCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    folder = s_repo.create_folder(project_id, req.name.strip(), parent_id=req.parent_id)

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        folder_disk_path = s_repo.get_folder_disk_path(folder.id, project_id)
        GitWorkspaceService.create_folder(local_path, folder_disk_path)
        all_s = s_repo.list_scripts(project_id)
        all_f = s_repo.list_folders(project_id)
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=all_s,
            folders=all_f,
            commit_msg=f"Add folder to workspace manifest: {req.name}"
        )

    return FolderResponse.model_validate(folder)

@router.put("/{project_id}/folders/{folder_id}", response_model=FolderResponse)
def update_folder(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    req: FolderUpdateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    existing_folder = s_repo.get_folder(folder_id, project_id)
    if not existing_folder:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ordner nicht gefunden.")

    old_disk_path = s_repo.get_folder_disk_path(folder_id, project_id)
    new_name = req.name.strip() if req.name else None
    updated = s_repo.update_folder(folder_id, project_id, name=new_name, parent_id=req.parent_id)
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ordner nicht gefunden.")

    new_disk_path = s_repo.get_folder_disk_path(folder_id, project_id)
    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        if old_disk_path != new_disk_path:
            GitWorkspaceService.rename_folder(local_path, old_disk_path, new_disk_path)
        all_s = s_repo.list_scripts(project_id)
        all_f = s_repo.list_folders(project_id)
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=all_s,
            folders=all_f,
            commit_msg=f"Update folder in workspace manifest: {updated.name}"
        )

    return FolderResponse.model_validate(updated)

@router.delete("/{project_id}/folders/{folder_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_folder(
    project_id: uuid.UUID,
    folder_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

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

    if local_path:
        all_s = s_repo.list_scripts(project_id)
        all_f = s_repo.list_folders(project_id)
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=all_s,
            folders=all_f,
            commit_msg=f"Delete folder from workspace manifest: {existing_folder.name}"
        )
    return None

# ==========================================
# SKRIPT ENDPOINTS
# ==========================================
@router.post("/{project_id}/scripts", response_model=ScriptResponse, status_code=status.HTTP_201_CREATED)
def create_script(
    project_id: uuid.UUID,
    req: ScriptCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    clean_name = req.name.strip()

    opts = dict(req.script_options_json or {})
    if req.raw_events_json and "raw_events_json" not in opts:
        opts["raw_events_json"] = req.raw_events_json

    is_har_recording = clean_name.lower().endswith(".har") or bool(req.raw_har_content)
    target_folder_id = _resolve_target_folder_id(
        db=db,
        project_id=project_id,
        file_name=clean_name,
        requested_folder_id=req.folder_id,
        script_options=opts,
        has_raw_har=is_har_recording,
    )

    # 1. Duplikat-Check im Zielordner
    dup = s_repo.db.query(ProjectScript).filter(
        ProjectScript.project_id == project_id,
        ProjectScript.folder_id == target_folder_id,
        func.lower(ProjectScript.name) == clean_name.lower()
    ).first()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Eine Datei mit dem Namen '{clean_name}' existiert in diesem Ordner bereits!"
        )

    display_candidate = clean_name
    if opts.get("display_name"):
        display_candidate = opts["display_name"]

    target_script_id = uuid.uuid4()
    if is_har_recording:
        physical_script_name = f"{target_script_id}.har"
        opts["display_name"] = display_candidate
    else:
        physical_script_name = clean_name
        opts.setdefault("display_name", clean_name)

    target_content = req.content or ""
    requested_engine = opts.get("target_engine")
    if (clean_name.endswith(".jmx") or requested_engine == "jmeter") and not target_content.strip().startswith("<?xml"):
        recipe = opts.get("har_recipe", {})
        raw_har = req.raw_har_content
        if not raw_har and recipe.get("source_har_id"):
            try:
                src_script = s_repo.get_script(uuid.UUID(recipe["source_har_id"]), project_id)
                if src_script:
                    raw_har = _find_har_text_for_script(src_script, project, s_repo)
            except Exception:
                pass
        if raw_har:
            from src.backend.services.har_service import HarConverterService
            try:
                target_content = HarConverterService.convert_har_to_jmeter(
                    har_content=raw_har,
                    script_name=clean_name,
                    filter_assets=recipe.get("filter_assets", False),
                    selected_entry_ids=recipe.get("selected_entry_ids"),
                    excluded_domains=recipe.get("excluded_domains"),
                    groups=recipe.get("groups"),
                    correlations=recipe.get("correlations")
                )
                opts["target_engine"] = "jmeter"
                if "har_recipe" in opts:
                    opts["har_recipe"]["target_engine"] = "jmeter"
            except Exception as e:
                logger.warning(f"Fehler bei automatischer JMeter-Konvertierung in Create-Script: {e}")

    if "har_recipe" in opts and isinstance(opts["har_recipe"], dict):
        recipe = dict(opts["har_recipe"])
        if clean_name.endswith(".har"):
            recipe["source_har_file"] = clean_name
        else:
            recipe["target_script_name"] = clean_name
            recipe["generated_content_hash"] = hashlib.sha256(target_content.encode("utf-8")).hexdigest()
        opts["har_recipe"] = compact_recipe_entry_map(recipe)

    db_content = target_content
    db_raw_har = req.raw_har_content
    if physical_script_name.endswith(".har"):
        har_bytes = (target_content or req.raw_har_content or "").encode("utf-8")
        if har_bytes:
            opts["sha256_hash"] = hashlib.sha256(har_bytes).hexdigest()
            opts["file_size_bytes"] = len(har_bytes)
        db_content = ""
        db_raw_har = None

    script = s_repo.create_script(
        project_id=project_id,
        name=physical_script_name,
        content=db_content,
        folder_id=target_folder_id,
        script_options_json=opts,
        raw_har_content=db_raw_har,
        script_id=target_script_id
    )

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
        stem = Path(script.name).stem

        # 1. Haupt-Skript speichern (auf Festplatte mit vollem Inhalt)
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=script.name,
            content=target_content,
            subfolder=subfolder,
            commit_msg=f"Create script: {script.name} ({display_candidate})"
        )

        # 2. Wenn HAR vorhanden: Original-HAR und Arbeitskopie-HAR sichern
        if req.raw_har_content:
            # a) Unveränderliches Original-HAR
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.original.har",
                content=req.raw_har_content,
                subfolder=subfolder,
                commit_msg=f"Archive immutable original HAR: {stem}.original.har"
            )
            # b) Arbeitskopie HAR für das HAR Studio
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.har",
                content=req.raw_har_content,
                subfolder=subfolder,
                commit_msg=f"Create companion working HAR: {stem}.har"
            )
            # c) Requests/Responses je Aufruf als eigene JSONs sichern
            GitWorkspaceService.save_har_entry_files(
                local_disk_path=local_path,
                har_content=req.raw_har_content,
                stem=stem,
                subfolder=subfolder,
                commit_msg=f"Extract HAR entries: {stem}.entries"
            )

        # 3. Wenn DOM-Events vorhanden: events.json sichern
        if req.raw_events_json:
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.events.json",
                content=req.raw_events_json,
                subfolder=subfolder,
                commit_msg=f"Save recording events: {stem}.events.json"
            )

        # 3b. Wenn Kochrezept vorhanden: har.recipe.json sichern
        if "har_recipe" in opts and isinstance(opts["har_recipe"], dict):
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.har.recipe.json",
                content=json.dumps(opts["har_recipe"], indent=2),
                subfolder=subfolder,
                commit_msg=f"Save recipe: {stem}.har.recipe.json"
            )

        # 4. Metadaten in DB aktualisieren
        meta_data = dict(script.script_options_json or {})
        meta_data.setdefault("$schema_version", "1.0")
        meta_data.setdefault("id", str(script.id))
        meta_data.setdefault("display_name", display_candidate)
        meta_data.setdefault("description", meta_data.get("description") or "")
        meta_data.setdefault("tags", meta_data.get("tags") or [])
        meta_data.setdefault("references", meta_data.get("references") or {})

        if (req.name.endswith(".har") or is_har_recording) and "recording_context" not in meta_data:
            meta_data["recording_context"] = {
                "recorded_at": datetime.now(timezone.utc).isoformat(),
                "has_events": bool(req.raw_events_json)
            }

        script.script_options_json = meta_data
        db.commit()
        db.refresh(script)

        # 5. Zentrales workspace.json aktualisieren (ersetzt einzelne .meta.json)
        all_s = s_repo.list_scripts(project_id)
        all_f = s_repo.list_folders(project_id)
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=all_s,
            folders=all_f,
            commit_msg=f"Add script to workspace manifest: {req.name}"
        )

    resp = ScriptResponse.model_validate(script)
    return enrich_script_companions(project, resp, [resp])


@router.post("/{project_id}/scripts/{script_id}/save-as", response_model=ScriptResponse, status_code=status.HTTP_201_CREATED)
def save_script_as(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    req: ScriptSaveAsRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Speichert ein Skript oder eine HAR-Datei unter einem neuen Namen (Save As),
    optional in einem anderen Ordner. Übernimmt Begleitdateien, Events und Rezepte.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    orig_script = s_repo.get_script(script_id, project_id)
    if not orig_script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ursprüngliches Skript nicht gefunden.")

    clean_name = req.name.strip()

    # Zielinhalt: Falls req.content mitgegeben wurde (z. B. aus Monaco Editor), diesen verwenden
    target_content = req.content if req.content is not None else (orig_script.content or "")

    opts = dict(orig_script.script_options_json or {})
    if req.script_options_json:
        opts.update(req.script_options_json)
    raw_har = orig_script.raw_har_content
    raw_events = opts.get("raw_events_json")
    target_folder_id = req.folder_id if req.folder_id is not None else (
        orig_script.folder_id or _resolve_target_folder_id(
            db=db,
            project_id=project_id,
            file_name=clean_name,
            script_options=opts,
            has_raw_har=bool(raw_har),
        )
    )

    # Duplikat-Check im Zielordner
    dup = s_repo.db.query(ProjectScript).filter(
        ProjectScript.project_id == project_id,
        ProjectScript.folder_id == target_folder_id,
        func.lower(ProjectScript.name) == clean_name.lower()
    ).first()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Eine Datei mit dem Namen '{clean_name}' existiert in diesem Ordner bereits!"
        )

    # 1. Fallback für HAR-Content
    if not raw_har:
        raw_har = _find_har_text_for_script(orig_script, project, s_repo)

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    orig_subfolder = s_repo.get_folder_disk_path(orig_script.folder_id, project_id) if orig_script.folder_id else None
    orig_stem = Path(orig_script.name).stem

    # 2. Fallback für Kochrezept von Festplatte, falls in DB noch nicht vorhanden
    if "har_recipe" not in opts and local_path:
        proj_disk = Path(local_path)
        recipe_candidates = []
        if orig_subfolder:
            recipe_candidates.append(proj_disk / orig_subfolder / f"{orig_stem}.har.recipe.json")
        recipe_candidates.append(proj_disk / f"{orig_stem}.har.recipe.json")
        for rc in recipe_candidates:
            if rc.exists():
                try:
                    loaded_recipe = json.loads(rc.read_text(encoding="utf-8", errors="replace"))
                    if isinstance(loaded_recipe, dict):
                        opts["har_recipe"] = loaded_recipe
                        break
                except Exception:
                    pass
        if "har_recipe" not in opts:
            for rc in proj_disk.rglob(f"{orig_stem}.har.recipe.json"):
                if rc.exists():
                    try:
                        loaded_recipe = json.loads(rc.read_text(encoding="utf-8", errors="replace"))
                        if isinstance(loaded_recipe, dict):
                            opts["har_recipe"] = loaded_recipe
                            break
                    except Exception:
                        pass

    # 3. Fallback für Events von Festplatte
    if not raw_events and local_path:
        proj_disk = Path(local_path)
        events_candidates = []
        if orig_subfolder:
            events_candidates.append(proj_disk / orig_subfolder / f"{orig_stem}.events.json")
        events_candidates.append(proj_disk / f"{orig_stem}.events.json")
        for ec in events_candidates:
            if ec.exists():
                try:
                    raw_events = ec.read_text(encoding="utf-8", errors="replace")
                    opts["raw_events_json"] = raw_events
                    break
                except Exception:
                    pass

    # Falls das Skript selbst ein HAR ist
    if clean_name.endswith(".har") or orig_script.name.endswith(".har"):
        raw_har = target_content

    # Falls Zielformat JMeter (.jmx) gewählt wurde, aber der Quellinhalt noch k6 JS ist:
    requested_engine = opts.get("target_engine")
    if (clean_name.endswith(".jmx") or requested_engine == "jmeter") and not target_content.strip().startswith("<?xml"):
        if raw_har:
            from src.backend.services.har_service import HarConverterService
            recipe = opts.get("har_recipe", {})
            try:
                target_content = HarConverterService.convert_har_to_jmeter(
                    har_content=raw_har,
                    script_name=clean_name,
                    filter_assets=recipe.get("filter_assets", False),
                    selected_entry_ids=recipe.get("selected_entry_ids"),
                    excluded_domains=recipe.get("excluded_domains"),
                    groups=recipe.get("groups"),
                    correlations=recipe.get("correlations")
                )
                opts["target_engine"] = "jmeter"
                if "har_recipe" in opts:
                    opts["har_recipe"]["target_engine"] = "jmeter"
            except Exception as e:
                logger.warning(f"Fehler bei automatischer JMeter-Konvertierung in Save-As: {e}")

    # Falls ein Kochrezept vorhanden ist, Zielname und SHA-256 Hash des neuen Inhalts aktualisieren.
    # Die Original-HAR-Verknüpfung (source_har_file/source_har_id) bleibt bewusst erhalten.
    if "har_recipe" in opts:
        recipe = dict(opts["har_recipe"])
        recipe["target_script_name"] = clean_name
        recipe["generated_content_hash"] = hashlib.sha256(target_content.encode("utf-8")).hexdigest()
        opts["har_recipe"] = compact_recipe_entry_map(recipe)

    new_script = s_repo.create_script(
        project_id=project_id,
        name=clean_name,
        content=target_content,
        folder_id=target_folder_id,
        script_options_json=opts,
        raw_har_content=raw_har
    )

    if local_path:
        subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
        stem = Path(new_script.name).stem

        # 1. Haupt-Skript auf Festplatte sichern
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=new_script.name,
            content=new_script.content,
            subfolder=subfolder,
            commit_msg=f"Save as: {new_script.name}"
        )

        # 2. Falls HAR vorhanden: Begleit-HARs sichern
        if raw_har:
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.original.har",
                content=raw_har,
                subfolder=subfolder,
                commit_msg=f"Archive original HAR: {stem}.original.har"
            )
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.har",
                content=raw_har,
                subfolder=subfolder,
                commit_msg=f"Create working HAR: {stem}.har"
            )
            # Requests/Responses je Aufruf für den neuen Dateinamen mitsichern
            GitWorkspaceService.save_har_entry_files(
                local_disk_path=local_path,
                har_content=raw_har,
                stem=stem,
                subfolder=subfolder,
                commit_msg=f"Extract HAR entries: {stem}.entries"
            )

        # 3. Falls Events vorhanden: Events sichern
        if raw_events:
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.events.json",
                content=raw_events if isinstance(raw_events, str) else json.dumps(raw_events, indent=2),
                subfolder=subfolder,
                commit_msg=f"Save events: {stem}.events.json"
            )

        # 4. Falls Kochrezept vorhanden: Rezept mitkopieren
        if "har_recipe" in opts:
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.har.recipe.json",
                content=json.dumps(opts["har_recipe"], indent=2),
                subfolder=subfolder,
                commit_msg=f"Save recipe: {stem}.har.recipe.json"
            )

        # 5. Manifest kopieren, falls beim Original vorhanden
        proj_disk = Path(local_path)
        manifest_cand = (proj_disk / orig_subfolder / f"{orig_stem}.har.manifest.json") if orig_subfolder else (proj_disk / f"{orig_stem}.har.manifest.json")
        if not manifest_cand.exists():
            for mc in proj_disk.rglob(f"{orig_stem}.har.manifest.json"):
                manifest_cand = mc
                break
        if manifest_cand.exists():
            try:
                manifest_content = manifest_cand.read_text(encoding="utf-8", errors="replace")
                GitWorkspaceService.save_script_file(
                    local_disk_path=local_path,
                    script_name=f"{stem}.har.manifest.json",
                    content=manifest_content,
                    subfolder=subfolder,
                    commit_msg=f"Save manifest: {stem}.har.manifest.json"
                )
            except Exception:
                pass

        # 6. Zentrales workspace.json Manifest aktualisieren (ersetzt einzelne .meta.json)
        all_s = s_repo.list_scripts(project_id)
        all_f = s_repo.list_folders(project_id)
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=all_s,
            folders=all_f,
            commit_msg=f"Save As script in workspace manifest: {new_script.name}"
        )

    resp = ScriptResponse.model_validate(new_script)
    return enrich_script_companions(project, resp, [resp])


@router.get("/{project_id}/scripts/{script_id}", response_model=ScriptResponse)
def get_script(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    script = s_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    # Lazy Disk-Fallback: Falls content in DB leer ist (z.B. HARs oder ausgelagerte Dateien)
    content = script.content or ""
    if not content and project.config_json and project.config_json.get("local_disk_path"):
        dp = Path(os.path.expanduser(project.config_json["local_disk_path"]))
        sub = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
        target_dir = (dp / sub) if sub else dp
        cand = target_dir / script.name
        if not cand.exists() and (dp / "recordings" / script.name).exists():
            cand = dp / "recordings" / script.name
        if cand.exists():
            try:
                content = cand.read_text(encoding="utf-8", errors="replace")
            except Exception:
                pass

    resp = ScriptResponse.model_validate(script)
    resp.content = content
    resp.raw_har_content = None
    return enrich_script_companions(project, resp, [resp])

@router.put("/{project_id}/scripts/{script_id}", response_model=ScriptResponse)
def update_script(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    req: ScriptUpdateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    existing = s_repo.get_script(script_id, project_id)
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    old_name = existing.name
    new_name = req.name.strip() if req.name else old_name
    old_folder_id = existing.folder_id
    target_folder_id = req.folder_id if "folder_id" in req.model_fields_set else old_folder_id

    # Kochrezept entschlacken: implizite Standard-Transaktions-Zuordnungen werden
    # nicht persistiert (wirkt auf DB und die Rezept-Datei auf der Festplatte).
    if isinstance(req.script_options_json, dict) and isinstance(req.script_options_json.get("har_recipe"), dict):
        req.script_options_json["har_recipe"] = compact_recipe_entry_map(req.script_options_json["har_recipe"])

    # Duplikat-Check bei Umbenennung oder Ordnerwechsel
    if (new_name.lower() != old_name.lower() or target_folder_id != old_folder_id):
        dup = s_repo.db.query(ProjectScript).filter(
            ProjectScript.project_id == project_id,
            ProjectScript.id != script_id,
            ProjectScript.folder_id == target_folder_id,
            func.lower(ProjectScript.name) == new_name.lower()
        ).first()
        if dup:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Eine Datei mit dem Namen '{new_name}' existiert im Zielordner bereits!"
            )

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    old_subfolder = s_repo.get_folder_disk_path(old_folder_id, project_id) if old_folder_id else None
    new_subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
    if local_path and (target_folder_id != old_folder_id or new_name != old_name):
        _require_workspace_manifest_writable(local_path)

    # 1. Wenn Skript verschoben wurde: Skript und Begleit-HAR im Dateisystem verschieben
    if target_folder_id != old_folder_id and local_path:
        GitWorkspaceService.move_script_file(
            local_disk_path=local_path,
            script_name=old_name,
            old_subfolder=old_subfolder,
            new_subfolder=new_subfolder
        )

    # 2. Wenn Skript umbenannt wurde: Skript und Begleit-HAR umbenennen
    if new_name != old_name and local_path:
        GitWorkspaceService.rename_script_files(
            local_disk_path=local_path,
            old_name=old_name,
            new_name=new_name,
            subfolder=new_subfolder
        )

        # Wenn eine HAR-Datei umbenannt wurde: Alle abhängigen Skript-Rezepte im Projekt synchronisieren
        if old_name.endswith(".har"):
            all_scripts = s_repo.get_scripts_by_project(project_id)
            for other_s in all_scripts:
                if other_s.id != script_id and other_s.script_options_json:
                    opts = dict(other_s.script_options_json)
                    rec = opts.get("har_recipe")
                    if rec and (rec.get("source_har_id") == str(script_id) or rec.get("source_har_file") == old_name or rec.get("source_har_name") == old_name):
                        rec["source_har_file"] = new_name
                        rec["source_har_name"] = new_name
                        opts["har_recipe"] = rec
                        s_repo.update_script(
                            script_id=other_s.id,
                            project_id=project_id,
                            script_options_json=opts
                        )

    # 3. Wenn Content aktualisiert wurde: Auf Festplatte sichern
    if req.content is not None and local_path:
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=new_name,
            content=req.content,
            subfolder=new_subfolder,
            commit_msg=f"Update script content: {new_name}"
        )

    # 3b. Wenn Kochrezept vorhanden/aktualisiert wurde: Auf Festplatte sichern
    if req.script_options_json and "har_recipe" in req.script_options_json and local_path:
        recipe_data = req.script_options_json["har_recipe"]
        if isinstance(recipe_data, dict):
            new_stem_rec = Path(new_name).stem
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{new_stem_rec}.har.recipe.json",
                content=json.dumps(recipe_data, indent=2),
                subfolder=new_subfolder,
                commit_msg=f"Update recipe: {new_stem_rec}.har.recipe.json"
            )

    # 4. Metadaten in DB aktualisieren
    new_stem = Path(new_name).stem
    current_opts = dict(existing.script_options_json or {})
    if req.script_options_json is not None:
        current_opts.update(req.script_options_json)
    # Wenn der Inhalt geaendert wurde: Skript als "dirty" markieren (erneute Validierung noetig)
    if req.content is not None:
        current_opts["content_dirty"] = True
    current_opts.setdefault("$schema_version", "1.0")
    current_opts.setdefault("id", str(script_id))
    current_opts.setdefault("display_name", current_opts.get("display_name") or new_stem)
    current_opts.setdefault("description", current_opts.get("description") or "")
    current_opts.setdefault("tags", current_opts.get("tags") or [])
    current_opts.setdefault("references", current_opts.get("references") or {})

    updated = s_repo.update_script(
        script_id=script_id,
        project_id=project_id,
        content=req.content,
        name=new_name,
        folder_id=target_folder_id,
        script_options_json=current_opts
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    # 5. Zentrales workspace.json synchronisieren
    if local_path:
        all_s = s_repo.list_scripts(project_id)
        all_f = s_repo.list_folders(project_id)
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=all_s,
            folders=all_f,
            commit_msg=f"Update workspace manifest: {new_name}"
        )

    resp = ScriptResponse.model_validate(updated)
    return enrich_script_companions(project, resp, [resp])

@router.delete("/{project_id}/scripts/{script_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_script(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    script = s_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    _require_workspace_manifest_writable(local_path)
    
    # Referenzprüfung für HAR-Dateien: Falls noch andere Skripte/Projekte darauf verweisen, Datei auf Server behalten!
    is_har = script.name.lower().endswith(".har")
    skip_disk_delete = False
    if is_har:
        all_scripts = db.query(ProjectScript).all()
        ref_count = 0
        for other in all_scripts:
            if other.id == script.id:
                continue
            rec = (other.script_options_json or {}).get("har_recipe", {})
            if rec.get("source_har_file") == script.name or rec.get("source_har_id") == str(script.id):
                ref_count += 1
            elif other.name.lower() == script.name.lower():
                ref_count += 1
        if ref_count > 0:
            skip_disk_delete = True

    if local_path and not skip_disk_delete:
        subfolder = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
        GitWorkspaceService.delete_script_files(
            local_disk_path=local_path,
            script_name=script.name,
            subfolder=subfolder
        )

    if not s_repo.delete_script(script_id, project_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    if local_path:
        all_s = s_repo.list_scripts(project_id)
        all_f = s_repo.list_folders(project_id)
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=all_s,
            folders=all_f,
            commit_msg=f"Remove script from workspace manifest: {script.name}"
        )
    return None


class BulkDeleteScriptsRequest(BaseModel):
    script_ids: List[uuid.UUID]


@router.post("/{project_id}/scripts/bulk-delete")
def bulk_delete_scripts(
    project_id: uuid.UUID,
    req: BulkDeleteScriptsRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Löscht mehrere Skripte und all ihre Begleitdateien auf einen Schlag
    von der Festplatte und aus der PostgreSQL-Datenbank.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    local_path = project.config_json.get("local_disk_path") if project.config_json else None

    scripts_to_delete = []
    for sid in req.script_ids:
        s = s_repo.get_script(sid, project_id)
        if s:
            sub = s_repo.get_folder_disk_path(s.folder_id, project_id) if s.folder_id else None
            scripts_to_delete.append({"id": s.id, "name": s.name, "subfolder": sub})

    if scripts_to_delete:
        _require_workspace_manifest_writable(local_path)

    # Physisch von Festplatte löschen
    if local_path and scripts_to_delete:
        GitWorkspaceService.delete_multiple_scripts_files(local_path, scripts_to_delete)

    # Aus DB löschen
    deleted_count = 0
    for item in scripts_to_delete:
        if s_repo.delete_script(item["id"], project_id):
            deleted_count += 1

    if local_path and deleted_count > 0:
        all_s = s_repo.list_scripts(project_id)
        all_f = s_repo.list_folders(project_id)
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=all_s,
            folders=all_f,
            commit_msg="Update workspace manifest after bulk delete"
        )

    return {"deleted_count": deleted_count, "success": True}


@router.post("/{project_id}/sync")
def sync_project_workspace_endpoint(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Synchronisiert den physischen Workspace-Ordner auf der Festplatte
    bidirektional mit der PostgreSQL-Datenbank.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    result = GitWorkspaceService.synchronize_workspace(db, project)
    return result


@router.post("/{project_id}/scripts/import-har", response_model=ScriptResponse, status_code=status.HTTP_201_CREATED)
def import_har_script(
    project_id: uuid.UUID,
    req: HarImportRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    clean_name = req.name.strip()

    target_folder_id = _resolve_target_folder_id(
        db=db,
        project_id=project_id,
        file_name=clean_name,
        requested_folder_id=req.folder_id,
        script_options={"imported_from": "har"},
    )

    # Duplikat-Check im Zielordner
    dup = s_repo.db.query(ProjectScript).filter(
        ProjectScript.project_id == project_id,
        ProjectScript.folder_id == target_folder_id,
        func.lower(ProjectScript.name) == clean_name.lower()
    ).first()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Eine Datei mit dem Namen '{clean_name}' existiert in diesem Ordner bereits!"
        )

    try:
        k6_script = HarConverterService.convert_har_to_k6(
            har_content=req.har_content,
            script_name=clean_name,
            filter_assets=req.filter_assets
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"HAR Konvertierungsfehler: {str(e)}")

    har_hash = hashlib.sha256(req.har_content.encode("utf-8")).hexdigest() if req.har_content else ""
    script = s_repo.create_script(
        project_id=project_id,
        name=clean_name,
        content=k6_script,
        folder_id=target_folder_id,
        raw_har_content=None,
        script_options_json={
            "imported_from": "har",
            "filter_assets": req.filter_assets,
            "sha256_hash": har_hash,
            "file_size_bytes": len(req.har_content.encode("utf-8")) if req.har_content else 0
        }
    )

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
        # 1. Konvertiertes k6 Skript im Git-Workspace sichern
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=clean_name,
            content=k6_script,
            subfolder=subfolder,
            commit_msg=f"Import HAR scenario: {clean_name}"
        )
        # 2. Originale HAR-Datei direkt neben dem Skript im Git-Workspace sichern
        stem = Path(clean_name).stem
        har_name = f"{stem}.har"
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=har_name,
            content=req.har_content,
            subfolder=subfolder,
            commit_msg=f"Archive original HAR recording: {har_name}"
        )
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=s_repo.list_scripts(project_id),
            folders=s_repo.list_folders(project_id),
            commit_msg=f"Import HAR in workspace manifest: {clean_name}"
        )

    resp = ScriptResponse.model_validate(script)
    return enrich_script_companions(project, resp, [resp])

@router.post("/convert-har")
def convert_har_text(
    req: HarImportRequest,
    current_user: UserResponse = Depends(get_current_user)
):
    """
    Konvertiert rohen HAR-Text (z. B. direkt aus Editor-Paste) on-the-fly nach k6 JavaScript.
    """
    try:
        k6_script = HarConverterService.convert_har_to_k6(
            har_content=req.har_content,
            script_name=req.name,
            filter_assets=req.filter_assets
        )
        return {
            "success": True,
            "k6_script": k6_script
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"HAR-Konvertierungsfehler: {str(e)}"
        )

@router.post("/{project_id}/scripts/record", response_model=ScriptResponse, status_code=status.HTTP_201_CREATED)
async def record_url_script(
    project_id: uuid.UUID,
    req: RecordUrlRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    clean_name = req.name.strip()

    target_folder_id = _resolve_target_folder_id(
        db=db,
        project_id=project_id,
        file_name=clean_name,
        requested_folder_id=req.folder_id,
        script_options={"recorded_url": req.url},
    )

    dup = s_repo.db.query(ProjectScript).filter(
        ProjectScript.project_id == project_id,
        ProjectScript.folder_id == target_folder_id,
        func.lower(ProjectScript.name) == clean_name.lower()
    ).first()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Eine Datei mit dem Namen '{clean_name}' existiert in diesem Ordner bereits!"
        )

    try:
        k6_script = await RecorderService.record_url_to_k6(
            url=req.url,
            name=clean_name,
            vus=req.vus,
            duration=req.duration,
            think_time=req.think_time
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Aufzeichnungsfehler: {str(e)}")

    script = s_repo.create_script(
        project_id=project_id,
        name=clean_name,
        content=k6_script,
        folder_id=target_folder_id,
        script_options_json={"recorded_url": req.url, "vus": req.vus, "duration": req.duration}
    )

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=clean_name,
            content=k6_script,
            subfolder=subfolder,
            commit_msg=f"Record URL scenario: {clean_name} ({req.url})"
        )
        GitWorkspaceService.save_workspace_manifest(
            local_disk_path=local_path,
            project=project,
            scripts=s_repo.list_scripts(project_id),
            folders=s_repo.list_folders(project_id),
            commit_msg=f"Record URL in workspace manifest: {clean_name}"
        )

    resp = ScriptResponse.model_validate(script)
    return enrich_script_companions(project, resp, [resp])


@router.get("/{project_id}/scripts/{script_id}/companion/{filename}")
def get_companion_file(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    filename: str,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Gibt den Dateiinhalt einer Begleitdatei (z.B. k6.har) zurück.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    script = s_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    # 1. Aus lokalem Projektordner auf Festplatte suchen
    local_disk = project.config_json.get("local_disk_path") if project.config_json else None
    if local_disk:
        dp = Path(os.path.expanduser(local_disk))
        if script.folder_id:
            sub = s_repo.get_folder_disk_path(script.folder_id, project_id)
            if (dp / sub / filename).exists():
                return {"name": filename, "content": (dp / sub / filename).read_text(encoding="utf-8"), "type": "har"}
        if (dp / filename).exists():
            return {"name": filename, "content": (dp / filename).read_text(encoding="utf-8"), "type": "har"}
        # Rekursive Suche
        found = next(dp.rglob(filename), None)
        if found and found.exists():
            return {"name": filename, "content": found.read_text(encoding="utf-8"), "type": "har"}

    # 2. Aus DB (raw_har_content)
    if filename.endswith(".har") and script.raw_har_content:
        return {"name": filename, "content": script.raw_har_content, "type": "har"}

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Datei '{filename}' nicht gefunden.")


class RevealInExplorerRequest(BaseModel):
    script_id: Optional[uuid.UUID] = None
    folder_id: Optional[uuid.UUID] = None
    filename: Optional[str] = None


@router.post("/{project_id}/reveal")
def reveal_in_explorer(
    project_id: uuid.UUID,
    req: RevealInExplorerRequest = Body(default=RevealInExplorerRequest()),
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Öffnet das System-Dateifenster (macOS Finder, Windows Explorer, Linux File Manager)
    und markiert die angegebene Datei bzw. öffnet den Ordner.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    local_disk = project.config_json.get("local_disk_path") if project.config_json else None
    if not local_disk:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Projekt besitzt keinen lokalen Festplattenpfad.")

    base_dir = Path(os.path.expanduser(local_disk)).resolve()
    if not base_dir.exists():
        base_dir.mkdir(parents=True, exist_ok=True)

    s_repo = ScriptRepository(db)
    target_path = base_dir

    if req.script_id:
        script = s_repo.get_script(req.script_id, project_id)
        if script:
            sub = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
            if sub:
                target_path = base_dir / sub / script.name
            else:
                target_path = base_dir / script.name
    elif req.folder_id:
        sub = s_repo.get_folder_disk_path(req.folder_id, project_id)
        if sub:
            target_path = base_dir / sub
    elif req.filename:
        target_path = base_dir / req.filename

    reveal_target = target_path
    if not reveal_target.exists():
        if reveal_target.parent.exists():
            reveal_target = reveal_target.parent
        else:
            reveal_target = base_dir

    import platform
    sys_name = platform.system()
    try:
        if sys_name == "Darwin":  # macOS Finder
            if reveal_target.is_file():
                subprocess.Popen(["open", "-R", str(reveal_target)])
            else:
                subprocess.Popen(["open", str(reveal_target)])
        elif sys_name == "Windows":  # Windows Explorer
            if reveal_target.is_file():
                subprocess.Popen(["explorer.exe", f"/select,{str(reveal_target)}"])
            else:
                subprocess.Popen(["explorer.exe", str(reveal_target)])
        else:  # Linux
            folder_to_open = reveal_target if reveal_target.is_dir() else reveal_target.parent
            subprocess.Popen(["xdg-open", str(folder_to_open)])
        return {"success": True, "path": str(reveal_target)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fehler beim Öffnen des Dateimanagers: {e}")


@router.post("/{project_id}/scripts/{script_id}/launch-jmeter")
def launch_jmeter_gui(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Startet Apache JMeter GUI mit dem ausgewählten Testplan (.jmx).
    Sichert vor dem Start den aktuellen Stand auf die Festplatte,
    sodass JMeter direkt die aktuelle Datei öffnet.
    """
    proj_repo = ProjectRepository(db)
    project = proj_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    script_repo = ScriptRepository(db)
    script = script_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    local_path = (project.config_json or {}).get("local_disk_path")
    if not local_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Projekt hat keinen lokalen Pfad auf der Festplatte konfiguriert.")

    # 1. Sicherstellen, dass die Datei auf der Festplatte existiert & aktuell ist
    subfolder = script_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
    GitWorkspaceService.save_script_file(
        local_disk_path=local_path,
        script_name=script.name,
        content=script.content or "",
        subfolder=subfolder
    )

    disk_base = Path(os.path.expanduser(local_path)).resolve()
    target_file = (disk_base / subfolder / script.name) if subfolder else (disk_base / script.name)
    if not target_file.exists():
        target_file = disk_base / "scripts" / script.name

    # 2. JMeter Executable suchen
    jmeter_bin = JMeterService.find_jmeter_binary()

    if not jmeter_bin:
        # Fallback auf macOS: ApacheJMeter App via open
        try:
            res = subprocess.run(["open", "-a", "ApacheJMeter", "--args", "-t", str(target_file)], capture_output=True)
            if res.returncode == 0:
                return {
                    "success": True,
                    "message": f"Apache JMeter gestartet mit '{script.name}'",
                    "file_path": str(target_file)
                }
        except Exception:
            pass

        return {
            "success": False,
            "message": "Apache JMeter wurde auf dem System nicht gefunden.",
            "file_path": str(target_file),
            "hint": "Bitte installiere JMeter (z.B. im Terminal mit 'brew install jmeter') oder setze die Umgebungsvariable JMETER_HOME."
        }

    # 3. JMeter als Hintergrundprozess starten
    try:
        subprocess.Popen(
            [jmeter_bin, "-t", str(target_file)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True
        )
        return {
            "success": True,
            "message": f"Apache JMeter gestartet mit '{script.name}' ({jmeter_bin})",
            "file_path": str(target_file),
            "executable": jmeter_bin
        }
    except Exception as e:
        return {
            "success": False,
            "message": f"Fehler beim Starten von JMeter: {str(e)}",
            "file_path": str(target_file)
        }


@router.post("/{project_id}/scripts/{script_id}/reload-from-disk")
def reload_script_from_disk(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Liest den aktuellen Dateiinhalt von der Festplatte neu ein
    (z. B. nachdem die Datei in der externen Apache JMeter GUI bearbeitet und gespeichert wurde)
    und aktualisiert den Skriptinhalt in der Datenbank.
    """
    proj_repo = ProjectRepository(db)
    project = proj_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    script_repo = ScriptRepository(db)
    script = script_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    local_path = (project.config_json or {}).get("local_disk_path")
    if not local_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Projekt hat keinen lokalen Pfad konfiguriert.")

    disk_base = Path(os.path.expanduser(local_path)).resolve()
    subfolder = script_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None

    candidates = [
        (disk_base / subfolder / script.name) if subfolder else None,
        disk_base / "scripts" / script.name,
        disk_base / script.name
    ]
    file_on_disk = None
    for cand in candidates:
        if cand and cand.exists() and cand.is_file():
            file_on_disk = cand
            break

    if not file_on_disk:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Datei '{script.name}' wurde auf der Festplatte nicht gefunden.")

    try:
        new_content = file_on_disk.read_text(encoding="utf-8")
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Fehler beim Lesen der Datei: {str(e)}")

    updated = script_repo.update_script(
        script_id=script_id,
        project_id=project_id,
        content=new_content
    )
    return {
        "success": True,
        "script": {
            "id": str(updated.id),
            "name": updated.name,
            "content": updated.content,
            "version": updated.version
        },
        "file_path": str(file_on_disk),
        "message": f"Datei '{script.name}' erfolgreich von der Festplatte neu geladen!"
    }


# ==============================================================================
# PROJEKTWEITE SUCHE (VS CODE STYLE: INCLUDE / EXCLUDE, REGEX, WHOLE WORD, CASE)
# ==============================================================================

class SearchMatchItem(BaseModel):
    line_number: int
    column: int
    match_length: int
    line_content: str
    match_start: int
    match_end: int
    field_name: Optional[str] = "code"


class SearchFileResult(BaseModel):
    script_id: Optional[str] = None
    entity_id: Optional[str] = None
    entity_type: str = "script"  # 'script', 'testdata', 'scenario', 'sla', 'backlog'
    file_name: str
    folder_path: str
    relative_path: str
    match_count: int
    matches: List[SearchMatchItem]


class ProjectSearchRequest(BaseModel):
    query: str
    is_regex: bool = False
    case_sensitive: bool = False
    whole_word: bool = False
    include_pattern: Optional[str] = None
    exclude_pattern: Optional[str] = None
    scope_scripts: bool = True
    scope_testdata: bool = True
    scope_scenarios: bool = True
    scope_sla: bool = True
    max_results: int = 1000


class ProjectSearchResponse(BaseModel):
    query: str
    total_matches: int
    file_count: int
    duration_ms: float
    results: List[SearchFileResult]


@router.post("/{project_id}/search", response_model=ProjectSearchResponse)
def search_project(
    project_id: uuid.UUID,
    req: ProjectSearchRequest,
    db: Session = Depends(get_db)
):
    """
    Durchsucht ein Projekt bereichsübergreifend (analog VS Code mit Bereichs-Scopes):
    1. Skripte (Code, JMX, k6, HAR-Rezepte)
    2. Testdaten (Pools, Tabellen, Redis-Keys, SQL-Queries)
    3. Lasttest-Szenarien (Lastprofile, Workload, Stages, Gewichte)
    4. SLAs & Backlog (SLA-Klassen, Testkriterien, Kanban-Tasks)
    """
    import fnmatch
    import re
    import time
    from src.backend.db.models import Project, DataPool, DatabaseConnection, LoadtestScenario, SlaClass, TestCriterion

    start_t = time.perf_counter()
    q = (req.query or "").strip()
    if not q:
        return ProjectSearchResponse(
            query="",
            total_matches=0,
            file_count=0,
            duration_ms=0.0,
            results=[]
        )

    # 1. Regex kompilieren
    try:
        if req.is_regex:
            raw_pattern = q
            if req.whole_word:
                raw_pattern = rf"\b(?:{raw_pattern})\b"
        else:
            escaped = re.escape(q)
            if req.whole_word:
                raw_pattern = rf"\b{escaped}\b"
            else:
                raw_pattern = escaped

        flags = 0 if req.case_sensitive else re.IGNORECASE
        compiled_re = re.compile(raw_pattern, flags)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ungültiger regulärer Ausdruck: {str(e)}"
        )

    # 2. Include / Exclude Filter parsen
    include_patterns = [p.strip().lower() for p in (req.include_pattern or "").split(",") if p.strip()]
    exclude_patterns = [p.strip().lower() for p in (req.exclude_pattern or "").split(",") if p.strip()]
    default_excludes = ["*.pyc", ".git*", "node_modules*", "__pycache__*", ".venv*", "*.sqlite*", ".ds_store"]
    exclude_patterns.extend(default_excludes)

    # Scopes über Filter-Keywords beeinflussen
    scope_scripts = req.scope_scripts
    scope_testdata = req.scope_testdata
    scope_scenarios = req.scope_scenarios
    scope_sla = req.scope_sla

    if any(k in exclude_patterns for k in ("skripte", "skript", "scripts", "script")):
        scope_scripts = False
    if any(k in exclude_patterns for k in ("testdaten", "testdata", "datapools", "pools")):
        scope_testdata = False
    if any(k in exclude_patterns for k in ("lasttest", "lasttests", "scenarios", "szenarien", "scenario")):
        scope_scenarios = False
    if any(k in exclude_patterns for k in ("sla", "slas", "backlog", "anforderungen")):
        scope_sla = False

    # Falls der Benutzer gezielt 'skripte' oder 'testdaten' in include_patterns geschrieben hat
    has_scope_includes = any(k in include_patterns for k in ("skripte", "scripts", "testdaten", "testdata", "lasttest", "scenarios", "sla", "backlog"))
    if has_scope_includes:
        if not any(k in include_patterns for k in ("skripte", "scripts")):
            scope_scripts = False
        if not any(k in include_patterns for k in ("testdaten", "testdata")):
            scope_testdata = False
        if not any(k in include_patterns for k in ("lasttest", "scenarios", "szenarien")):
            scope_scenarios = False
        if not any(k in include_patterns for k in ("sla", "backlog")):
            scope_sla = False

    # Dateifilter bereinigen (Scope-Keywords entfernen)
    scope_keywords = {"skripte", "skript", "scripts", "script", "testdaten", "testdata", "datapools", "pools", "lasttest", "lasttests", "scenarios", "szenarien", "scenario", "sla", "slas", "backlog", "anforderungen"}
    file_include_patterns = [p for p in include_patterns if p not in scope_keywords]
    file_exclude_patterns = [p for p in exclude_patterns if p not in scope_keywords]

    def matches_glob(path_str: str, globs: List[str]) -> bool:
        norm = path_str.replace("\\", "/").lower()
        name = os.path.basename(norm).lower()
        for g in globs:
            if fnmatch.fnmatch(norm, g) or fnmatch.fnmatch(name, g) or fnmatch.fnmatch(f"*/{name}", g):
                return True
        return False

    def is_file_eligible(filename: str, rel_path: str) -> bool:
        if matches_glob(rel_path, file_exclude_patterns) or matches_glob(filename, file_exclude_patterns):
            return False
        if file_include_patterns:
            return matches_glob(rel_path, file_include_patterns) or matches_glob(filename, file_include_patterns)
        return True

    results: List[SearchFileResult] = []
    total_matches_count = 0
    scanned_filenames = set()

    # --------------------------------------------------------------------------
    # BEREICH 1: SKRIPTE (Datenbank & lokaler Workspace)
    # --------------------------------------------------------------------------
    if scope_scripts:
        script_repo = ScriptRepository(db)
        scripts = script_repo.list_scripts(project_id)

        for s in scripts:
            folder_name = s.folder.name if getattr(s, "folder", None) else ""
            rel_path = f"{folder_name}/{s.name}" if folder_name else s.name
            if not is_file_eligible(s.name, rel_path):
                continue

            scanned_filenames.add(rel_path.lower())
            file_matches: List[SearchMatchItem] = []
            content = s.content or ""

            for line_idx, line in enumerate(content.splitlines(), start=1):
                if total_matches_count >= req.max_results:
                    break
                for m in compiled_re.finditer(line):
                    col = m.start() + 1
                    length = m.end() - m.start()
                    file_matches.append(SearchMatchItem(
                        line_number=line_idx,
                        column=col,
                        match_length=length,
                        line_content=line[:250],
                        match_start=m.start(),
                        match_end=m.end(),
                        field_name="code"
                    ))
                    total_matches_count += 1
                    if total_matches_count >= req.max_results:
                        break

            if file_matches:
                results.append(SearchFileResult(
                    script_id=str(s.id),
                    entity_id=str(s.id),
                    entity_type="script",
                    file_name=s.name,
                    folder_path=f"/{folder_name}" if folder_name else "/",
                    relative_path=rel_path,
                    match_count=len(file_matches),
                    matches=file_matches
                ))

        # Lokale Workspace-Dateien auf Festplatte
        project = db.query(Project).filter(
            Project.id == project_id,
            Project.deleted_at.is_(None)
        ).first()
        local_path = (project.config_json or {}).get("local_path") if project else None
        if local_path and total_matches_count < req.max_results:
            disk_path = Path(local_path).resolve()
            if disk_path.exists() and disk_path.is_dir():
                try:
                    for root, dirs, files in os.walk(disk_path):
                        dirs[:] = [d for d in dirs if not d.startswith(".") and d not in ("node_modules", ".git", "__pycache__", ".venv") and not d.endswith(ENTRIES_DIR_SUFFIX)]
                        for fname in files:
                            if total_matches_count >= req.max_results:
                                break
                            full_f = Path(root) / fname
                            try:
                                rel_p = str(full_f.relative_to(disk_path)).replace("\\", "/")
                            except Exception:
                                rel_p = fname

                            if rel_p.lower() in scanned_filenames or not is_file_eligible(fname, rel_p):
                                continue

                            try:
                                if full_f.stat().st_size > 2 * 1024 * 1024:
                                    continue
                                file_text = full_f.read_text(encoding="utf-8", errors="ignore")
                            except Exception:
                                continue

                            disk_matches: List[SearchMatchItem] = []
                            for line_idx, line in enumerate(file_text.splitlines(), start=1):
                                if total_matches_count >= req.max_results:
                                    break
                                for m in compiled_re.finditer(line):
                                    col = m.start() + 1
                                    length = m.end() - m.start()
                                    disk_matches.append(SearchMatchItem(
                                        line_number=line_idx,
                                        column=col,
                                        match_length=length,
                                        line_content=line[:250],
                                        match_start=m.start(),
                                        match_end=m.end(),
                                        field_name="code"
                                    ))
                                    total_matches_count += 1
                                    if total_matches_count >= req.max_results:
                                        break

                            if disk_matches:
                                sub_dir = str(Path(rel_p).parent).replace("\\", "/")
                                sub_dir = "/" if sub_dir == "." else f"/{sub_dir}"
                                results.append(SearchFileResult(
                                    script_id=None,
                                    entity_id=None,
                                    entity_type="script",
                                    file_name=fname,
                                    folder_path=sub_dir,
                                    relative_path=rel_p,
                                    match_count=len(disk_matches),
                                    matches=disk_matches
                                ))
                except Exception as e:
                    logger.warning(f"Fehler bei Festplatten-Suche: {e}")
    else:
        project = db.query(Project).filter(
            Project.id == project_id,
            Project.deleted_at.is_(None)
        ).first()

    # --------------------------------------------------------------------------
    # BEREICH 2: TESTDATEN (DataPools, Tabellenspalten, Redis-Keys, SQL Queries)
    # --------------------------------------------------------------------------
    if scope_testdata and total_matches_count < req.max_results:
        pools = db.query(DataPool).filter(
            (DataPool.project_id == project_id) | (DataPool.project_id == None)
        ).all()
        for pool in pools:
            pool_matches: List[SearchMatchItem] = []
            texts_to_check = [
                ("Name", pool.name or ""),
                ("Beschreibung", pool.description or ""),
                ("Ziel-Skript", pool.target_script_name or ""),
                ("Format", pool.format or "")
            ]
            for col in (pool.columns or []):
                texts_to_check.append((f"Spalte: {col.column_name}", f"{col.column_name} ({col.data_type}, Generator: {col.generator_type})"))
            if pool.metadata_json:
                if "query" in pool.metadata_json:
                    texts_to_check.append(("SQL Query", str(pool.metadata_json["query"])))
                if "connection_url" in pool.metadata_json:
                    texts_to_check.append(("DB Connection", str(pool.metadata_json["connection_url"])))
                if "redis_key" in pool.metadata_json:
                    texts_to_check.append(("Redis Key", str(pool.metadata_json["redis_key"])))

            for field_title, val_str in texts_to_check:
                if not val_str:
                    continue
                for line_idx, line in enumerate(val_str.splitlines(), start=1):
                    for m in compiled_re.finditer(line):
                        pool_matches.append(SearchMatchItem(
                            line_number=line_idx,
                            column=m.start() + 1,
                            match_length=m.end() - m.start(),
                            line_content=f"[{field_title}] {line[:220]}",
                            match_start=m.start() + len(field_title) + 3,
                            match_end=m.end() + len(field_title) + 3,
                            field_name=field_title
                        ))
                        total_matches_count += 1
                        if total_matches_count >= req.max_results:
                            break
                    if total_matches_count >= req.max_results:
                        break

            if pool_matches:
                results.append(SearchFileResult(
                    script_id=None,
                    entity_id=str(pool.id),
                    entity_type="testdata",
                    file_name=f"Pool: {pool.name}",
                    folder_path="/Testdaten-Pools (Redis)",
                    relative_path=f"datapools/{pool.name}",
                    match_count=len(pool_matches),
                    matches=pool_matches
                ))

        # Gespeicherte DB-Verbindungen & Connect-Strings
        for conn in db.query(DatabaseConnection).all():
            conn_matches: List[SearchMatchItem] = []
            c_texts = [
                ("DB-Name", conn.name or ""),
                ("Connect-String", conn.connection_url or ""),
                ("DB-Typ", conn.db_type or ""),
                ("Beschreibung", conn.description or "")
            ]
            for field_title, val_str in c_texts:
                if not val_str:
                    continue
                for line_idx, line in enumerate(val_str.splitlines(), start=1):
                    for m in compiled_re.finditer(line):
                        conn_matches.append(SearchMatchItem(
                            line_number=line_idx,
                            column=m.start() + 1,
                            match_length=m.end() - m.start(),
                            line_content=f"[{field_title}] {line[:220]}",
                            match_start=m.start() + len(field_title) + 3,
                            match_end=m.end() + len(field_title) + 3,
                            field_name=field_title
                        ))
                        total_matches_count += 1
                        if total_matches_count >= req.max_results:
                            break
                    if total_matches_count >= req.max_results:
                        break

            if conn_matches:
                results.append(SearchFileResult(
                    script_id=None,
                    entity_id=str(conn.id),
                    entity_type="testdata",
                    file_name=f"Connect: {conn.name}",
                    folder_path="/Testdaten (DB-Verbindungen)",
                    relative_path=f"datapools/connections/{conn.name}",
                    match_count=len(conn_matches),
                    matches=conn_matches
                ))

    # --------------------------------------------------------------------------
    # BEREICH 3: LASTTEST-SZENARIEN (Controller, Lastkurven, Staging, Gewichte)
    # --------------------------------------------------------------------------
    if scope_scenarios and total_matches_count < req.max_results:
        scenarios = db.query(LoadtestScenario).filter(
            LoadtestScenario.project_id == project_id
        ).all()
        for scen in scenarios:
            scen_matches: List[SearchMatchItem] = []
            texts = [
                ("Szenario-Name", scen.name or ""),
                ("Beschreibung", scen.description or ""),
                ("Test-Typ", scen.test_type or ""),
                ("Workload", f"{scen.workload_type} (Ziel: {scen.target_vus} VUs / {scen.target_tps or 0} TPS, Dauer: {scen.duration_minutes}m)")
            ]
            for s_dist in (scen.scripts_distribution_json or []):
                s_name = s_dist.get("script_name") or s_dist.get("script_id") or ""
                weight = s_dist.get("weight", 0)
                engine = s_dist.get("engine", "k6")
                texts.append((f"Skript: {s_name}", f"{s_name} ({engine}, {weight}%)"))
            for idx, stage in enumerate(scen.stages_json or [], start=1):
                texts.append((f"Stage {idx}", f"Dauer: {stage.get('duration')}, Ziel: {stage.get('target')} VUs"))

            for field_title, val_str in texts:
                if not val_str:
                    continue
                for line_idx, line in enumerate(val_str.splitlines(), start=1):
                    for m in compiled_re.finditer(line):
                        scen_matches.append(SearchMatchItem(
                            line_number=line_idx,
                            column=m.start() + 1,
                            match_length=m.end() - m.start(),
                            line_content=f"[{field_title}] {line[:220]}",
                            match_start=m.start() + len(field_title) + 3,
                            match_end=m.end() + len(field_title) + 3,
                            field_name=field_title
                        ))
                        total_matches_count += 1
                        if total_matches_count >= req.max_results:
                            break
                    if total_matches_count >= req.max_results:
                        break

            if scen_matches:
                results.append(SearchFileResult(
                    script_id=None,
                    entity_id=str(scen.id),
                    entity_type="scenario",
                    file_name=f"Szenario: {scen.name}",
                    folder_path="/Lasttest-Controller (Szenarien)",
                    relative_path=f"scenarios/{scen.name}",
                    match_count=len(scen_matches),
                    matches=scen_matches
                ))

    # --------------------------------------------------------------------------
    # BEREICH 4: SLAs & BACKLOG (SLA-Klassen, Metriken, Testkriterien, Tasks)
    # --------------------------------------------------------------------------
    if scope_sla and total_matches_count < req.max_results:
        slas = db.query(SlaClass).filter(
            (SlaClass.project_id == project_id) | (SlaClass.is_global == True)
        ).all()
        for sla in slas:
            sla_matches: List[SearchMatchItem] = []
            texts = [
                ("SLA-Name", sla.name or ""),
                ("Beschreibung", sla.description or ""),
                ("Metriken", json.dumps(sla.metrics_json or {})),
                ("Toleranz", json.dumps(sla.tolerance_json or {}))
            ]
            for field_title, val_str in texts:
                if not val_str:
                    continue
                for line_idx, line in enumerate(val_str.splitlines(), start=1):
                    for m in compiled_re.finditer(line):
                        sla_matches.append(SearchMatchItem(
                            line_number=line_idx,
                            column=m.start() + 1,
                            match_length=m.end() - m.start(),
                            line_content=f"[{field_title}] {line[:220]}",
                            match_start=m.start() + len(field_title) + 3,
                            match_end=m.end() + len(field_title) + 3,
                            field_name=field_title
                        ))
                        total_matches_count += 1
                        if total_matches_count >= req.max_results:
                            break
                    if total_matches_count >= req.max_results:
                        break

            if sla_matches:
                results.append(SearchFileResult(
                    script_id=None,
                    entity_id=str(sla.id),
                    entity_type="sla",
                    file_name=f"SLA: {sla.name}",
                    folder_path="/Backlog & SLAs (Qualitätsziele)",
                    relative_path=f"sla/{sla.name}",
                    match_count=len(sla_matches),
                    matches=sla_matches
                ))

        # Backlog Testziele aus der globalen Ablage (Tabelle test_criteria)
        if total_matches_count < req.max_results:
            test_criteria = db.query(TestCriterion).filter(
                (TestCriterion.project_id == project_id) | (TestCriterion.is_global == True)
            ).all()
            for crit in test_criteria:
                c_title = crit.name or "Kriterium"
                c_payload = crit.payload_json or {}
                c_matches: List[SearchMatchItem] = []
                c_zielwert = f"{c_payload.get('target_vus', '')} VUs / {c_payload.get('target_rps', '')} RPS, {c_payload.get('duration', '')}"
                texts = [
                    ("Testziel", c_title),
                    ("Beschreibung", crit.description or ""),
                    ("Zielwert", c_zielwert)
                ]
                for field_title, val_str in texts:
                    if not val_str:
                        continue
                    for line_idx, line in enumerate(val_str.splitlines(), start=1):
                        for m in compiled_re.finditer(line):
                            c_matches.append(SearchMatchItem(
                                line_number=line_idx,
                                column=m.start() + 1,
                                match_length=m.end() - m.start(),
                                line_content=f"[{field_title}] {line[:220]}",
                                match_start=m.start() + len(field_title) + 3,
                                match_end=m.end() + len(field_title) + 3,
                                field_name=field_title
                            ))
                            total_matches_count += 1
                            if total_matches_count >= req.max_results:
                                break
                        if total_matches_count >= req.max_results:
                            break
                if c_matches:
                    results.append(SearchFileResult(
                        script_id=None,
                        entity_id=str(crit.id),
                        entity_type="backlog",
                        file_name=f"Ziel: {c_title}",
                        folder_path="/Backlog (Testziele)",
                        relative_path=f"backlog/criteria/{c_title}",
                        match_count=len(c_matches),
                        matches=c_matches
                    ))

        # Backlog Tasks aus project.config_json
        if project and project.config_json:
            for task in (project.config_json.get("tasks") or []):
                t_title = task.get("title") or "Aufgabe"
                t_matches: List[SearchMatchItem] = []
                texts = [
                    ("Task", t_title),
                    ("Beschreibung", task.get("description") or ""),
                    ("Status", task.get("status") or "")
                ]
                for field_title, val_str in texts:
                    if not val_str:
                        continue
                    for line_idx, line in enumerate(val_str.splitlines(), start=1):
                        for m in compiled_re.finditer(line):
                            t_matches.append(SearchMatchItem(
                                line_number=line_idx,
                                column=m.start() + 1,
                                match_length=m.end() - m.start(),
                                line_content=f"[{field_title}] {line[:220]}",
                                match_start=m.start() + len(field_title) + 3,
                                match_end=m.end() + len(field_title) + 3,
                                field_name=field_title
                            ))
                            total_matches_count += 1
                            if total_matches_count >= req.max_results:
                                break
                        if total_matches_count >= req.max_results:
                            break
                if t_matches:
                    results.append(SearchFileResult(
                        script_id=None,
                        entity_id=str(task.get("id") or ""),
                        entity_type="backlog",
                        file_name=f"Task: {t_title}",
                        folder_path="/Backlog (Kanban)",
                        relative_path=f"backlog/tasks/{t_title}",
                        match_count=len(t_matches),
                        matches=t_matches
                    ))

    elapsed_ms = round((time.perf_counter() - start_t) * 1000, 2)
    return ProjectSearchResponse(
        query=q,
        total_matches=total_matches_count,
        file_count=len(results),
        duration_ms=elapsed_ms,
        results=results
    )
