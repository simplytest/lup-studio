"""Shared helpers for project routes: companion enrichment, lookups, and workspace manifest guards."""

import os
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from src.backend.db.models import ProjectScript
from src.backend.db.repositories.project_repo import ProjectRepository
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.models.project_dto import ProjectResponse, ScriptResponse
from src.backend.services.git_workspace_service import GitWorkspaceService

_GLOB_META_CHARS = ("*", "?", "[", "]")


def validate_safe_single_filename(
    name: str,
    field_label: str = "filename",
    allow_globs: bool = False,
) -> str:
    """Validate that a name is a single safe path segment without traversal, separators, or flags."""
    if not isinstance(name, str) or "\x00" in name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ungültiger {field_label}.",
        )
    cleaned = name.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_label} darf nicht leer sein.",
        )
    if (
        cleaned in (".", "..")
        or ".." in cleaned
        or "/" in cleaned
        or "\\" in cleaned
        or cleaned.lower() == ".git"
        or cleaned.startswith("-")
        or "\r" in cleaned
        or "\n" in cleaned
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ungültiger {field_label}: Pfadtrenner, '..' oder geschützte Namen sind nicht erlaubt.",
        )
    if not allow_globs and any(ch in cleaned for ch in _GLOB_META_CHARS):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ungültiger {field_label}: Wildcard-Zeichen sind nicht erlaubt.",
        )
    return cleaned


def resolve_contained_path(base_dir: Path, *parts: str) -> Path:
    """Resolve a path composed of relative parts and enforce strict containment inside base_dir."""
    resolved_base = Path(base_dir).expanduser().resolve()
    normalized_segments: List[str] = []

    for part in parts:
        if not isinstance(part, (str, Path)):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ungültiger Pfadbestandteil.",
            )
        part_str = str(part)
        if "\x00" in part_str or part_str.startswith("/") or part_str.startswith("\\") or Path(part_str).is_absolute():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Absolute Pfade oder NUL-Bytes sind nicht erlaubt.",
            )
        for seg in part_str.replace("\\", "/").split("/"):
            if not seg or seg == ".":
                continue
            if seg == ".." or seg.lower() == ".git":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Pfad-Traversal oder Zugriff auf '.git' ist nicht erlaubt.",
                )
            normalized_segments.append(seg)

    candidate = resolved_base.joinpath(*normalized_segments) if normalized_segments else resolved_base
    resolved = candidate.resolve()
    try:
        rel = resolved.relative_to(resolved_base)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pfad liegt außerhalb des Projekt-Workspaces.",
        ) from exc

    if any(seg == ".." or seg.lower() == ".git" for seg in rel.parts):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Zugriff auf geschützten Pfad im Projekt-Workspace ist nicht erlaubt.",
        )
    return resolved


def _resolve_target_folder_id(
    db: Session,
    project_id: uuid.UUID,
    file_name: str,
    requested_folder_id: Optional[uuid.UUID] = None,
    script_options: Optional[dict] = None,
    has_raw_har: bool = False,
):
    """Resolve the target folder ID for a script or HAR recording."""
    return GitWorkspaceService.resolve_target_folder_id(
        db=db,
        project_id=project_id,
        file_name=file_name,
        requested_folder_id=requested_folder_id,
        script_options=script_options,
        has_raw_har=has_raw_har,
    )


def _require_workspace_manifest_writable(local_disk_path: Optional[str]) -> None:
    """Raise HTTP 409 if the workspace manifest on disk cannot be written."""
    if not local_disk_path:
        return
    try:
        GitWorkspaceService.ensure_workspace_manifest_writable(local_disk_path)
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


def _workspace_archive_path(owner_id: uuid.UUID, project_id: uuid.UUID) -> Path:
    """Return the default trash archive zip path for a soft-deleted workspace."""
    return Path.home() / ".luprunner" / "trash" / "workspaces" / str(owner_id) / f"{project_id}.zip"


def get_owned_project_or_404(db: Session, project_id: uuid.UUID, owner_id: uuid.UUID):
    """Fetch an active project owned by the caller or raise HTTP 404."""
    project = ProjectRepository(db).get_by_id(project_id, owner_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")
    return project


def get_script_or_404(
    s_repo: ScriptRepository,
    script_id: uuid.UUID,
    project_id: uuid.UUID,
    detail: str = "Skript nicht gefunden.",
):
    """Fetch a script belonging to a project or raise HTTP 404."""
    script = s_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail)
    return script


def ensure_unique_script_name(
    s_repo: ScriptRepository,
    project_id: uuid.UUID,
    folder_id: Optional[uuid.UUID],
    clean_name: str,
    exclude_script_id: Optional[uuid.UUID] = None,
    detail: Optional[str] = None,
) -> None:
    """Raise HTTP 400 if a file with the same name already exists in the target folder."""
    query = s_repo.db.query(ProjectScript).filter(
        ProjectScript.project_id == project_id,
        ProjectScript.folder_id == folder_id,
        func.lower(ProjectScript.name) == clean_name.lower(),
    )
    if exclude_script_id is not None:
        query = query.filter(ProjectScript.id != exclude_script_id)
    if query.first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=detail or f"Eine Datei mit dem Namen '{clean_name}' existiert in diesem Ordner bereits!",
        )


def apply_default_script_metadata(meta_data: dict, script_id: uuid.UUID, display_name: str) -> dict:
    """Populate standard script metadata defaults without overwriting existing values."""
    meta_data.setdefault("$schema_version", "1.0")
    meta_data.setdefault("id", str(script_id))
    meta_data.setdefault("display_name", meta_data.get("display_name") or display_name)
    meta_data.setdefault("description", meta_data.get("description") or "")
    meta_data.setdefault("tags", meta_data.get("tags") or [])
    meta_data.setdefault("references", meta_data.get("references") or {})
    return meta_data


def sync_workspace_manifest(
    s_repo: ScriptRepository,
    project,
    local_path: Optional[str],
    commit_msg: str,
) -> None:
    """Persist the central workspace.json manifest when a local disk path is configured."""
    if not local_path:
        return
    GitWorkspaceService.save_workspace_manifest(
        local_disk_path=local_path,
        project=project,
        scripts=s_repo.list_scripts(project.id),
        folders=s_repo.list_folders(project.id),
        commit_msg=commit_msg,
    )


def _list_disk_har_files(local_disk: Optional[str]):
    """Return expanded disk path and discovered HAR files for a project workspace."""
    if not local_disk:
        return None, []
    try:
        disk_path = Path(os.path.expanduser(local_disk))
        if disk_path.exists():
            return disk_path, list(disk_path.rglob("*.har"))
        return disk_path, []
    except Exception:
        return None, []


def _try_heal_orphaned_har(
    script: ScriptResponse,
    script_stem: str,
    expected_har_name: str,
    disk_har_files: List[Path],
    all_scripts: Optional[List[ScriptResponse]],
) -> Optional[Path]:
    """Rename a legacy orphaned companion HAR outside recordings/ to match the script stem."""
    other_stems = [
        Path(other.name).stem.lower()
        for other in (all_scripts or [])
        if str(other.id) != str(script.id)
    ]
    for df in list(disk_har_files):
        if "recordings" in df.parts:
            continue
        if df.stem.lower() in other_stems:
            continue
        is_candidate = (
            (len(all_scripts or []) <= 1)
            or (df.stem.lower() in script_stem.lower())
            or (script_stem.lower() in df.stem.lower())
        )
        if not is_candidate:
            continue
        target_har_path = df.parent / expected_har_name
        try:
            df.rename(target_har_path)
            disk_har_files.remove(df)
            disk_har_files.append(target_har_path)
            return target_har_path
        except Exception as exc:
            print(f"[enrich_project_with_companions] Self-healing rename notice: {exc}")
            return df
    return None


def enrich_script_companions(
    p,
    s: ScriptResponse,
    all_scripts: List[ScriptResponse] = None,
) -> ScriptResponse:
    """Attach matching companion HAR metadata to a script response without creating duplicates."""
    local_disk = p.config_json.get("local_disk_path") if p.config_json else None
    dp, disk_har_files = _list_disk_har_files(local_disk)

    companions = []
    script_stem = Path(s.name).stem
    expected_har_name = f"{script_stem}.har"

    # Reference the recipe's source HAR directly without renaming files on disk.
    recipe = (s.script_options_json or {}).get("har_recipe")
    if recipe and recipe.get("source_har_file"):
        companions.append({"name": recipe.get("source_har_file"), "type": "har", "source": "recipe"})
        s.companion_files = companions
        return s

    exact_disk_file = next((df for df in disk_har_files if df.stem.lower() == script_stem.lower()), None)

    if not exact_disk_file and dp and dp.exists() and disk_har_files:
        exact_disk_file = _try_heal_orphaned_har(s, script_stem, expected_har_name, disk_har_files, all_scripts)

    if exact_disk_file:
        companions.append({"name": exact_disk_file.name, "type": "har", "source": "disk"})
    elif s.raw_har_content:
        companions.append({"name": expected_har_name, "type": "har", "source": "db"})

    s.companion_files = companions
    return s


def _strip_script_payload_if_heavy(script: ScriptResponse) -> None:
    """Clear heavy HAR blobs and large script bodies (>30 KB) for lean tree listings."""
    script.raw_har_content = None
    if script.name.lower().endswith(".har") or len(script.content or "") > 30000:
        script.content = ""


def enrich_project_with_companions(p, strip_heavy_content: bool = True) -> ProjectResponse:
    """Enrich all scripts in a project response with companion files and optional payload stripping."""
    p_resp = ProjectResponse.model_validate(p)

    def collect_folder_scripts(folders):
        collected = []
        for folder in folders:
            collected.extend(folder.scripts)
            collected.extend(collect_folder_scripts(folder.subfolders))
        return collected

    all_scripts = list(p_resp.scripts) + collect_folder_scripts(p_resp.folders)

    def enrich_list(scripts):
        for script in scripts:
            enrich_script_companions(p, script, all_scripts)
            if strip_heavy_content:
                _strip_script_payload_if_heavy(script)

    def enrich_folder_hierarchy(folders):
        for folder in folders:
            enrich_list(folder.scripts)
            enrich_folder_hierarchy(folder.subfolders)

    enrich_list(p_resp.scripts)
    enrich_folder_hierarchy(p_resp.folders)
    return p_resp
