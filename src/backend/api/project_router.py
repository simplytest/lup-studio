import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.repositories.project_repo import ProjectRepository
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.models.project_dto import (
    ProjectCreateRequest,
    ProjectUpdateRequest,
    ProjectResponse,
    FolderCreateRequest,
    FolderUpdateRequest,
    FolderResponse,
    ScriptCreateRequest,
    ScriptResponse,
    ScriptUpdateRequest,
    HarImportRequest,
    RecordUrlRequest
)
import os
from pathlib import Path
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.har_service import HarConverterService
from src.backend.services.recorder_service import RecorderService

router = APIRouter(prefix="/api/v1/projects", tags=["Projects"])


def enrich_project_with_companions(p) -> ProjectResponse:
    """
    Ergänzt Skripte um Begleitdateien (wie z. B. k6.har) aus PostgreSQL und dem lokalen Dateisystem.
    """
    p_resp = ProjectResponse.model_validate(p)
    local_disk = p.config_json.get("local_disk_path") if p.config_json else None
    disk_har_files = []
    if local_disk:
        try:
            dp = Path(os.path.expanduser(local_disk))
            if dp.exists():
                disk_har_files = list(dp.glob("*.har"))
        except Exception:
            disk_har_files = []

    def match_companions_for_script(s: ScriptResponse, all_scripts_count: int):
        companions = []
        script_stem = Path(s.name).stem.lower()

        # 1. Aus raw_har_content in DB
        if s.raw_har_content:
            default_har = (s.name.rsplit(".", 1)[0] if "." in s.name else s.name) + ".har"
            companions.append({"name": default_har, "type": "har", "source": "db"})

        # 2. Aus Disk-Dateien im Workspace (z.B. k6.har, scenario.har)
        for df in disk_har_files:
            df_stem = df.stem.lower()
            is_match = (
                (df_stem == script_stem) or
                (df_stem in script_stem) or
                (script_stem in df_stem) or
                (all_scripts_count == 1)
            )
            if is_match and not any(c["name"] == df.name for c in companions):
                companions.append({"name": df.name, "type": "har", "source": "disk"})

        s.companion_files = companions

    for s in p_resp.scripts:
        match_companions_for_script(s, len(p_resp.scripts))

    for folder in p_resp.folders:
        for s in folder.scripts:
            match_companions_for_script(s, len(folder.scripts))

    return p_resp


@router.get("", response_model=List[ProjectResponse])
def list_projects(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    repo = ProjectRepository(db)
    projects = repo.list_by_owner(current_user.id)
    return [enrich_project_with_companions(p) for p in projects]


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
    project_dir, script_name, script_content = GitWorkspaceService.initialize_project_workspace(
        base_workspace_path=workspace_path,
        project_name=req.name,
        engine_type=req.engine_type,
        description=req.description or ""
    )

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

    # 3. Standard-Startskript in PostgreSQL erfassen
    script_repo.create_script(
        project_id=project.id,
        name=script_name,
        content=script_content
    )

    # Neu laden inklusive Verknüpfungen
    full_project = project_repo.get_by_id(project.id, current_user.id)
    return ProjectResponse.model_validate(full_project)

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
    return ProjectResponse.model_validate(project)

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

    updated = repo.update(
        project_id=project_id,
        owner_id=current_user.id,
        name=req.name,
        description=req.description,
        config_json=cfg
    )
    return ProjectResponse.model_validate(updated)

@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    repo = ProjectRepository(db)
    deleted = repo.delete(project_id, current_user.id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")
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
    folder = s_repo.create_folder(project_id, req.name)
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
    updated = s_repo.update_folder(folder_id, project_id, req.name)
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ordner nicht gefunden.")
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
    if not s_repo.delete_folder(folder_id, project_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ordner nicht gefunden.")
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
    script = s_repo.create_script(
        project_id=project_id,
        name=req.name,
        content=req.content or "",
        folder_id=req.folder_id,
        script_options_json=req.script_options_json
    )
    return ScriptResponse.model_validate(script)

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
    return ScriptResponse.model_validate(script)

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
    updated = s_repo.update_script(
        script_id=script_id,
        project_id=project_id,
        content=req.content,
        name=req.name,
        folder_id=req.folder_id,
        script_options_json=req.script_options_json
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")
    return ScriptResponse.model_validate(updated)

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
    if not s_repo.delete_script(script_id, project_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")
    return None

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

    try:
        k6_script = HarConverterService.convert_har_to_k6(
            har_content=req.har_content,
            script_name=req.name,
            filter_assets=req.filter_assets
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"HAR Konvertierungsfehler: {str(e)}")

    s_repo = ScriptRepository(db)
    script = s_repo.create_script(
        project_id=project_id,
        name=req.name,
        content=k6_script,
        folder_id=req.folder_id,
        raw_har_content=req.har_content,
        script_options_json={"imported_from": "har", "filter_assets": req.filter_assets}
    )

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        # 1. Konvertiertes k6 Skript im Git-Workspace sichern
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=req.name,
            content=k6_script,
            commit_msg=f"Import HAR scenario: {req.name}"
        )
        # 2. Originale HAR-Datei direkt neben dem Skript im Git-Workspace sichern
        har_name = (req.name.rsplit(".", 1)[0] if "." in req.name else req.name) + ".har"
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=har_name,
            content=req.har_content,
            commit_msg=f"Archive original HAR recording: {har_name}"
        )

    return ScriptResponse.model_validate(script)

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

    try:
        k6_script = await RecorderService.record_url_to_k6(
            url=req.url,
            name=req.name,
            vus=req.vus,
            duration=req.duration,
            think_time=req.think_time
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Aufzeichnungsfehler: {str(e)}")

    s_repo = ScriptRepository(db)
    script = s_repo.create_script(
        project_id=project_id,
        name=req.name,
        content=k6_script,
        folder_id=req.folder_id,
        script_options_json={"recorded_url": req.url, "vus": req.vus, "duration": req.duration}
    )

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=req.name,
            content=k6_script,
            commit_msg=f"Record URL scenario: {req.name} ({req.url})"
        )

    return ScriptResponse.model_validate(script)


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

    # 1. Aus DB (raw_har_content)
    if filename.endswith(".har") and script.raw_har_content:
        return {"name": filename, "content": script.raw_har_content, "type": "har"}

    # 2. Aus lokalem Projektordner auf Festplatte
    local_disk = project.config_json.get("local_disk_path") if project.config_json else None
    if local_disk:
        disk_path = Path(os.path.expanduser(local_disk)) / filename
        if disk_path.exists():
            content = disk_path.read_text(encoding="utf-8")
            return {"name": filename, "content": content, "type": "har"}

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Datei '{filename}' nicht gefunden.")


