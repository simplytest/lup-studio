"""HAR conversion/import, URL recording, companion retrieval, Explorer reveal, and JMeter tools."""

import hashlib
import os
import platform
import subprocess
import uuid
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.backend.api.auth_router import get_current_user
from src.backend.api.project_routes.helpers import (
    _resolve_target_folder_id,
    enrich_script_companions,
    ensure_unique_script_name,
    get_owned_project_or_404,
    get_script_or_404,
    resolve_contained_path,
    sync_workspace_manifest,
    validate_safe_single_filename,
)
from src.backend.db.connection import get_db
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.models.auth_dto import UserResponse
from src.backend.models.project_dto import HarImportRequest, RecordUrlRequest, ScriptResponse
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.har_service import HarConverterService
from src.backend.services.jmeter_service import JMeterService
from src.backend.services.recorder_service import RecorderService

static_router = APIRouter()
router = APIRouter()


class RevealInExplorerRequest(BaseModel):
    script_id: Optional[uuid.UUID] = None
    folder_id: Optional[uuid.UUID] = None
    filename: Optional[str] = None


@static_router.post("/convert-har")
def convert_har_text(
    req: HarImportRequest,
    current_user: UserResponse = Depends(get_current_user),
):
    """Convert raw HAR text on-the-fly into a k6 JavaScript load-test script."""
    try:
        k6_script = HarConverterService.convert_har_to_k6(
            har_content=req.har_content,
            script_name=req.name,
            filter_assets=req.filter_assets,
        )
        return {"success": True, "k6_script": k6_script}
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"HAR-Konvertierungsfehler: {str(exc)}",
        )


@router.post("/{project_id}/scripts/import-har", response_model=ScriptResponse, status_code=status.HTTP_201_CREATED)
def import_har_script(
    project_id: uuid.UUID,
    req: HarImportRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Import a HAR payload, convert it to k6, and save both script and companion HAR on disk."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    clean_name = validate_safe_single_filename(req.name, field_label="Skriptname")

    target_folder_id = _resolve_target_folder_id(
        db=db,
        project_id=project_id,
        file_name=clean_name,
        requested_folder_id=req.folder_id,
        script_options={"imported_from": "har"},
    )
    ensure_unique_script_name(s_repo, project_id, target_folder_id, clean_name)

    try:
        k6_script = HarConverterService.convert_har_to_k6(
            har_content=req.har_content,
            script_name=clean_name,
            filter_assets=req.filter_assets,
        )
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"HAR Konvertierungsfehler: {str(exc)}")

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
            "file_size_bytes": len(req.har_content.encode("utf-8")) if req.har_content else 0,
        },
    )

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=clean_name,
            content=k6_script,
            subfolder=subfolder,
            commit_msg=f"Import HAR scenario: {clean_name}",
        )
        har_name = f"{Path(clean_name).stem}.har"
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=har_name,
            content=req.har_content,
            subfolder=subfolder,
            commit_msg=f"Archive original HAR recording: {har_name}",
        )
        sync_workspace_manifest(s_repo, project, local_path, f"Import HAR in workspace manifest: {clean_name}")

    resp = ScriptResponse.model_validate(script)
    return enrich_script_companions(project, resp, [resp])


@router.post("/{project_id}/scripts/record", response_model=ScriptResponse, status_code=status.HTTP_201_CREATED)
async def record_url_script(
    project_id: uuid.UUID,
    req: RecordUrlRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record a target URL into a k6 script and save it to DB and local Git workspace."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    clean_name = validate_safe_single_filename(req.name, field_label="Skriptname")

    target_folder_id = _resolve_target_folder_id(
        db=db,
        project_id=project_id,
        file_name=clean_name,
        requested_folder_id=req.folder_id,
        script_options={"recorded_url": req.url},
    )
    ensure_unique_script_name(s_repo, project_id, target_folder_id, clean_name)

    try:
        k6_script = await RecorderService.record_url_to_k6(
            url=req.url,
            name=clean_name,
            vus=req.vus,
            duration=req.duration,
            think_time=req.think_time,
        )
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Aufzeichnungsfehler: {str(exc)}")

    script = s_repo.create_script(
        project_id=project_id,
        name=clean_name,
        content=k6_script,
        folder_id=target_folder_id,
        script_options_json={"recorded_url": req.url, "vus": req.vus, "duration": req.duration},
    )

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=clean_name,
            content=k6_script,
            subfolder=subfolder,
            commit_msg=f"Record URL scenario: {clean_name} ({req.url})",
        )
        sync_workspace_manifest(s_repo, project, local_path, f"Record URL in workspace manifest: {clean_name}")

    resp = ScriptResponse.model_validate(script)
    return enrich_script_companions(project, resp, [resp])


def _find_companion_on_disk(
    dp: Path,
    safe_name: str,
    subfolder: Optional[str],
) -> Optional[Path]:
    """Locate a companion file strictly inside the workspace without wildcard glob matching."""
    if subfolder:
        sub_cand = resolve_contained_path(dp, subfolder, safe_name)
        if sub_cand.exists() and sub_cand.is_file():
            return sub_cand

    root_cand = resolve_contained_path(dp, safe_name)
    if root_cand.exists() and root_cand.is_file():
        return root_cand

    if not (dp.exists() and dp.is_dir()):
        return None

    for candidate in dp.rglob("*"):
        if candidate.name != safe_name or not candidate.is_file():
            continue
        try:
            rel_parts = candidate.relative_to(dp).parts
        except ValueError:
            continue
        if any(part.lower() == ".git" for part in rel_parts):
            continue
        safe_cand = resolve_contained_path(dp, *rel_parts)
        if safe_cand.exists() and safe_cand.is_file():
            return safe_cand
    return None


@router.get("/{project_id}/scripts/{script_id}/companion/{filename}")
def get_companion_file(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    filename: str,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return the content of a companion file (such as a HAR recording) from disk or DB."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    script = get_script_or_404(s_repo, script_id, project_id)
    safe_name = validate_safe_single_filename(filename, field_label="filename")

    local_disk = project.config_json.get("local_disk_path") if project.config_json else None
    if local_disk:
        dp = Path(os.path.expanduser(local_disk)).resolve()
        sub = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
        found = _find_companion_on_disk(dp, safe_name, sub)
        if found is not None:
            return {"name": safe_name, "content": found.read_text(encoding="utf-8"), "type": "har"}

    if safe_name.endswith(".har") and script.raw_har_content:
        return {"name": safe_name, "content": script.raw_har_content, "type": "har"}

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Datei '{safe_name}' nicht gefunden.")


def _resolve_reveal_target(base_dir: Path, req: RevealInExplorerRequest, s_repo: ScriptRepository, project_id: uuid.UUID) -> Path:
    """Resolve an existing file or fallback directory path strictly contained within base_dir."""
    resolved_base = base_dir.resolve()
    target_path = resolved_base
    if req.script_id:
        script = s_repo.get_script(req.script_id, project_id)
        if script:
            safe_script_name = validate_safe_single_filename(script.name, field_label="Skriptname")
            sub = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
            target_path = (
                resolve_contained_path(resolved_base, sub, safe_script_name)
                if sub
                else resolve_contained_path(resolved_base, safe_script_name)
            )
    elif req.folder_id:
        sub = s_repo.get_folder_disk_path(req.folder_id, project_id)
        if sub:
            target_path = resolve_contained_path(resolved_base, sub)
    elif req.filename is not None:
        safe_filename = validate_safe_single_filename(req.filename, field_label="filename")
        target_path = resolve_contained_path(resolved_base, safe_filename)

    if target_path == resolved_base:
        return resolved_base
    if target_path.exists():
        return resolve_contained_path(resolved_base, *target_path.relative_to(resolved_base).parts)
    if target_path.parent.exists():
        try:
            parent_rel = target_path.parent.resolve().relative_to(resolved_base)
            return resolve_contained_path(resolved_base, *parent_rel.parts) if parent_rel.parts else resolved_base
        except ValueError:
            return resolved_base
    return resolved_base


def _open_in_file_manager(reveal_target: Path) -> None:
    """Launch the platform file manager highlighting a file or opening a folder."""
    sys_name = platform.system()
    if sys_name == "Darwin":
        cmd = ["open", "-R", str(reveal_target)] if reveal_target.is_file() else ["open", str(reveal_target)]
    elif sys_name == "Windows":
        cmd = (
            ["explorer.exe", f"/select,{str(reveal_target)}"]
            if reveal_target.is_file()
            else ["explorer.exe", str(reveal_target)]
        )
    else:
        folder_to_open = reveal_target if reveal_target.is_dir() else reveal_target.parent
        cmd = ["xdg-open", str(folder_to_open)]
    subprocess.Popen(cmd)


@router.post("/{project_id}/reveal")
def reveal_in_explorer(
    project_id: uuid.UUID,
    req: RevealInExplorerRequest = Body(default=RevealInExplorerRequest()),
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Open the OS file manager and highlight the requested script, folder, or workspace root."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    local_disk = project.config_json.get("local_disk_path") if project.config_json else None
    if not local_disk:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Projekt besitzt keinen lokalen Festplattenpfad.",
        )

    base_dir = Path(os.path.expanduser(local_disk)).resolve()
    if not base_dir.exists():
        base_dir.mkdir(parents=True, exist_ok=True)

    reveal_target = _resolve_reveal_target(base_dir, req, ScriptRepository(db), project_id)
    try:
        _open_in_file_manager(reveal_target)
        return {"success": True, "path": str(reveal_target)}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Fehler beim Öffnen des Dateimanagers: {exc}")


@router.post("/{project_id}/scripts/{script_id}/launch-jmeter")
def launch_jmeter_gui(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Save the latest script content to disk and launch Apache JMeter GUI for that test plan."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    script_repo = ScriptRepository(db)
    script = get_script_or_404(script_repo, script_id, project_id)

    local_path = (project.config_json or {}).get("local_disk_path")
    if not local_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Projekt hat keinen lokalen Pfad auf der Festplatte konfiguriert.",
        )

    subfolder = script_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
    GitWorkspaceService.save_script_file(
        local_disk_path=local_path,
        script_name=script.name,
        content=script.content or "",
        subfolder=subfolder,
    )

    disk_base = Path(os.path.expanduser(local_path)).resolve()
    safe_script_name = validate_safe_single_filename(script.name, field_label="Skriptname")
    target_file = (
        resolve_contained_path(disk_base, subfolder, safe_script_name)
        if subfolder
        else resolve_contained_path(disk_base, safe_script_name)
    )
    if not target_file.exists():
        target_file = resolve_contained_path(disk_base, "scripts", safe_script_name)

    jmeter_bin = JMeterService.find_jmeter_binary()
    if not jmeter_bin:
        try:
            res = subprocess.run(["open", "-a", "ApacheJMeter", "--args", "-t", str(target_file)], capture_output=True)
            if res.returncode == 0:
                return {
                    "success": True,
                    "message": f"Apache JMeter gestartet mit '{script.name}'",
                    "file_path": str(target_file),
                }
        except Exception:
            pass

        return {
            "success": False,
            "message": "Apache JMeter wurde auf dem System nicht gefunden.",
            "file_path": str(target_file),
            "hint": "Bitte installiere JMeter (z.B. im Terminal mit 'brew install jmeter') oder setze die Umgebungsvariable JMETER_HOME.",
        }

    try:
        subprocess.Popen(
            [jmeter_bin, "-t", str(target_file)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        return {
            "success": True,
            "message": f"Apache JMeter gestartet mit '{script.name}' ({jmeter_bin})",
            "file_path": str(target_file),
            "executable": jmeter_bin,
        }
    except Exception as exc:
        return {
            "success": False,
            "message": f"Fehler beim Starten von JMeter: {str(exc)}",
            "file_path": str(target_file),
        }


@router.post("/{project_id}/scripts/{script_id}/reload-from-disk")
def reload_script_from_disk(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Reload a script file from disk (e.g. after editing in external JMeter GUI) into the database."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    script_repo = ScriptRepository(db)
    script = get_script_or_404(script_repo, script_id, project_id)

    local_path = (project.config_json or {}).get("local_disk_path")
    if not local_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Projekt hat keinen lokalen Pfad konfiguriert.",
        )

    disk_base = Path(os.path.expanduser(local_path)).resolve()
    safe_script_name = validate_safe_single_filename(script.name, field_label="Skriptname")
    subfolder = script_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
    candidates = [
        resolve_contained_path(disk_base, subfolder, safe_script_name) if subfolder else None,
        resolve_contained_path(disk_base, "scripts", safe_script_name),
        resolve_contained_path(disk_base, safe_script_name),
    ]
    file_on_disk = next((cand for cand in candidates if cand and cand.exists() and cand.is_file()), None)
    if not file_on_disk:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Datei '{script.name}' wurde auf der Festplatte nicht gefunden.",
        )

    try:
        new_content = file_on_disk.read_text(encoding="utf-8")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Fehler beim Lesen der Datei: {str(exc)}",
        )

    updated = script_repo.update_script(script_id=script_id, project_id=project_id, content=new_content)
    return {
        "success": True,
        "script": {
            "id": str(updated.id),
            "name": updated.name,
            "content": updated.content,
            "version": updated.version,
        },
        "file_path": str(file_on_disk),
        "message": f"Datei '{script.name}' erfolgreich von der Festplatte neu geladen!",
    }
