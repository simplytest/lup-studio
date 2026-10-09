import uuid
import json
from pathlib import Path
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.repositories.project_repo import ProjectRepository
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.models.project_dto import ScriptResponse
from src.backend.services.har_analyzer_service import HarAnalyzerService
from src.backend.services.har_service import HarConverterService
from src.backend.services.git_workspace_service import GitWorkspaceService


router = APIRouter(prefix="/api/v1/projects/{project_id}/har", tags=["HAR Studio"])


class HarAnalyzeRequest(BaseModel):
    script_id: Optional[uuid.UUID] = None
    har_content: Optional[str] = None


class HarGenerateRequest(BaseModel):
    script_id: uuid.UUID
    selected_entry_ids: Optional[List[int]] = None
    excluded_domains: Optional[List[str]] = None
    filter_assets: bool = False
    groups: Optional[List[Dict[str, Any]]] = None
    correlations: Optional[List[Dict[str, Any]]] = None


def _find_har_text_for_script(script, project, s_repo) -> Optional[str]:
    if script.raw_har_content:
        return script.raw_har_content

    if project.config_json and project.config_json.get("local_disk_path"):
        proj_disk = Path(project.config_json["local_disk_path"])
        stem = Path(script.name).stem
        sub = s_repo.get_folder_disk_path(script.folder_id, project.id) if script.folder_id else None

        search_dirs = [proj_disk / sub] if sub else []
        search_dirs.append(proj_disk)

        for d in search_dirs:
            for name in [f"{stem}.original.har", f"{stem}.har"]:
                candidate = d / name
                if candidate.exists():
                    return candidate.read_text(encoding="utf-8", errors="replace")

        # Recursive search fallback
        for candidate in proj_disk.rglob("*.har"):
            if candidate.stem.lower() in [f"{stem}.original".lower(), stem.lower()]:
                return candidate.read_text(encoding="utf-8", errors="replace")

    return None


@router.post("/analyze")
def analyze_har_content(
    project_id: uuid.UUID,
    req: HarAnalyzeRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Analysiert ein HAR-Archiv und liefert Domains, Tracker,
    Kategorien, Transaktionsgruppen und Korrelationskandidaten zurück.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    har_text = req.har_content

    # Falls script_id angegeben, lade das raw_har_content des Skripts
    if not har_text and req.script_id:
        s_repo = ScriptRepository(db)
        script = s_repo.get_script(req.script_id, project_id)
        if not script:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")
        har_text = _find_har_text_for_script(script, project, s_repo)

    if not har_text:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kein HAR-Inhalt zur Analyse bereitgestellt.")

    try:
        analysis = HarAnalyzerService.analyze_har(har_text)
        return analysis
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Fehler bei der HAR-Analyse: {str(e)}")


@router.get("/scripts/{script_id}/analysis")
def get_script_har_analysis(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Liefert die Analyse des Companion-HARs für ein bestimmtes Skript.
    """
    return analyze_har_content(
        project_id=project_id,
        req=HarAnalyzeRequest(script_id=script_id),
        current_user=current_user,
        db=db
    )


@router.post("/generate-from-studio", response_model=ScriptResponse)
def generate_script_from_studio(
    project_id: uuid.UUID,
    req: HarGenerateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Erzeugt aus den im HAR Studio gewählten Filter- und Korrelationseinstellungen
    ein sauberes k6-Skript, sichert die Arbeitskopie und aktualisiert das Skript.
    """
    p_repo = ProjectRepository(db)
    project = p_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    s_repo = ScriptRepository(db)
    script = s_repo.get_script(req.script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    raw_har = _find_har_text_for_script(script, project, s_repo)
    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    stem = Path(script.name).stem

    if not raw_har:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kein Original-HAR für dieses Skript vorhanden.")

    # 1. Konvertierung mit Filtern und Korrelation durchführen
    try:
        new_k6_script = HarConverterService.convert_har_to_k6(
            har_content=raw_har,
            script_name=script.name,
            filter_assets=req.filter_assets,
            selected_entry_ids=req.selected_entry_ids,
            excluded_domains=req.excluded_domains,
            groups=req.groups,
            correlations=req.correlations
        )
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Konvertierungsfehler: {str(e)}")

    # 2. Skript in DB aktualisieren
    manifest_data = {
        "selected_entry_ids": req.selected_entry_ids,
        "excluded_domains": req.excluded_domains,
        "filter_assets": req.filter_assets,
        "groups": req.groups,
        "correlations": req.correlations
    }

    updated = s_repo.update_script(
        script_id=script.id,
        project_id=project_id,
        content=new_k6_script,
        script_options_json={
            **(script.script_options_json or {}),
            "har_studio_manifest": manifest_data
        }
    )

    # 3. Im Git-Workspace sichern (Schattenkopie-Konzept)
    if local_path:
        subfolder = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None

        # a) Original HAR sicherstellen (wird nie überschrieben)
        orig_har_file = Path(local_path) / (f"{subfolder}/" if subfolder else "") / f"{stem}.original.har"
        if not orig_har_file.exists():
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.original.har",
                content=raw_har,
                subfolder=subfolder,
                commit_msg=f"Archive immutable original HAR: {stem}.original.har"
            )

        # b) Manifest mit Filtern und Einstellungen speichern
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=f"{stem}.har.manifest.json",
            content=json.dumps(manifest_data, indent=2),
            subfolder=subfolder,
            commit_msg=f"Save HAR Studio manifest: {stem}.har.manifest.json"
        )

        # c) Generiertes k6-Skript speichern
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=script.name,
            content=new_k6_script,
            subfolder=subfolder,
            commit_msg=f"Regenerate k6 script via HAR Studio: {script.name}"
        )

    return ScriptResponse.model_validate(updated)
