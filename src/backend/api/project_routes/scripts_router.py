"""Script read, update, delete, bulk-delete, and workspace synchronization routes."""

import json
import os
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.backend.api.auth_router import get_current_user
from src.backend.api.project_routes.helpers import (
    _require_workspace_manifest_writable,
    apply_default_script_metadata,
    enrich_script_companions,
    ensure_unique_script_name,
    get_owned_project_or_404,
    get_script_or_404,
    resolve_contained_path,
    sync_workspace_manifest,
    validate_safe_single_filename,
)
from src.backend.db.connection import get_db
from src.backend.db.models import ProjectScript
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.models.auth_dto import UserResponse
from src.backend.models.project_dto import ScriptResponse, ScriptUpdateRequest
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.har_service import compact_recipe_entry_map

router = APIRouter()


class BulkDeleteScriptsRequest(BaseModel):
    script_ids: List[uuid.UUID]


def _load_script_content_fallback(script, project, s_repo: ScriptRepository, project_id: uuid.UUID) -> str:
    """Read script content from disk lazily when DB content is empty (e.g., offloaded HAR files)."""
    content = script.content or ""
    local_disk = (project.config_json or {}).get("local_disk_path")
    if content or not local_disk:
        return content

    try:
        safe_name = validate_safe_single_filename(script.name, field_label="Skriptname")
        dp = Path(os.path.expanduser(local_disk)).resolve()
        sub = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
        cand = resolve_contained_path(dp, sub, safe_name) if sub else resolve_contained_path(dp, safe_name)
        if not cand.exists():
            rec_cand = resolve_contained_path(dp, "recordings", safe_name)
            if rec_cand.exists():
                cand = rec_cand
        if cand.exists() and cand.is_file():
            return cand.read_text(encoding="utf-8", errors="replace")
    except Exception:
        pass
    return content


def _sync_dependent_har_recipes(
    s_repo: ScriptRepository,
    project_id: uuid.UUID,
    har_script_id: uuid.UUID,
    old_name: str,
    new_name: str,
) -> None:
    """Update har_recipe source references on scripts pointing to a renamed HAR file."""
    for other_s in s_repo.get_scripts_by_project(project_id):
        if other_s.id == har_script_id or not other_s.script_options_json:
            continue
        opts = dict(other_s.script_options_json)
        rec = opts.get("har_recipe")
        if not rec:
            continue
        matches_har = (
            rec.get("source_har_id") == str(har_script_id)
            or rec.get("source_har_file") == old_name
            or rec.get("source_har_name") == old_name
        )
        if not matches_har:
            continue
        rec["source_har_file"] = new_name
        rec["source_har_name"] = new_name
        opts["har_recipe"] = rec
        s_repo.update_script(
            script_id=other_s.id,
            project_id=project_id,
            script_options_json=opts,
        )


def _is_har_referenced_elsewhere(db: Session, script) -> bool:
    """Return True if any other script in the same project still references this HAR file."""
    siblings = (
        db.query(ProjectScript)
        .filter(
            ProjectScript.project_id == script.project_id,
            ProjectScript.id != script.id,
        )
        .all()
    )
    for other in siblings:
        rec = (other.script_options_json or {}).get("har_recipe") or {}
        if rec.get("source_har_file") == script.name or rec.get("source_har_id") == str(script.id):
            return True
        if other.name.lower() == script.name.lower():
            return True
    return False


@router.get("/{project_id}/scripts/{script_id}", response_model=ScriptResponse)
def get_script(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch a single script with lazy disk content fallback and companion metadata."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    script = get_script_or_404(s_repo, script_id, project_id)

    content = _load_script_content_fallback(script, project, s_repo, project_id)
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
    db: Session = Depends(get_db),
):
    """Update script content, name, folder, or options and keep the Git workspace synchronized."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    existing = get_script_or_404(s_repo, script_id, project_id)

    old_name = existing.name
    new_name = (
        validate_safe_single_filename(req.name, field_label="Skriptname")
        if req.name is not None
        else old_name
    )
    old_folder_id = existing.folder_id
    target_folder_id = req.folder_id if "folder_id" in req.model_fields_set else old_folder_id

    if isinstance(req.script_options_json, dict) and isinstance(req.script_options_json.get("har_recipe"), dict):
        req.script_options_json["har_recipe"] = compact_recipe_entry_map(req.script_options_json["har_recipe"])

    if new_name.lower() != old_name.lower() or target_folder_id != old_folder_id:
        ensure_unique_script_name(
            s_repo,
            project_id,
            target_folder_id,
            new_name,
            exclude_script_id=script_id,
            detail=f"Eine Datei mit dem Namen '{new_name}' existiert im Zielordner bereits!",
        )

    local_path: Optional[str] = project.config_json.get("local_disk_path") if project.config_json else None
    old_subfolder = s_repo.get_folder_disk_path(old_folder_id, project_id) if old_folder_id else None
    new_subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None

    if local_path and (target_folder_id != old_folder_id or new_name != old_name):
        _require_workspace_manifest_writable(local_path)

    if target_folder_id != old_folder_id and local_path:
        GitWorkspaceService.move_script_file(
            local_disk_path=local_path,
            script_name=old_name,
            old_subfolder=old_subfolder,
            new_subfolder=new_subfolder,
        )

    if new_name != old_name and local_path:
        GitWorkspaceService.rename_script_files(
            local_disk_path=local_path,
            old_name=old_name,
            new_name=new_name,
            subfolder=new_subfolder,
        )
        if old_name.endswith(".har"):
            _sync_dependent_har_recipes(s_repo, project_id, script_id, old_name, new_name)

    if req.content is not None and local_path:
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=new_name,
            content=req.content,
            subfolder=new_subfolder,
            commit_msg=f"Update script content: {new_name}",
        )

    if req.script_options_json and "har_recipe" in req.script_options_json and local_path:
        recipe_data = req.script_options_json["har_recipe"]
        if isinstance(recipe_data, dict):
            new_stem_rec = Path(new_name).stem
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{new_stem_rec}.har.recipe.json",
                content=json.dumps(recipe_data, indent=2),
                subfolder=new_subfolder,
                commit_msg=f"Update recipe: {new_stem_rec}.har.recipe.json",
            )

    current_opts = dict(existing.script_options_json or {})
    if req.script_options_json is not None:
        current_opts.update(req.script_options_json)
    if req.content is not None:
        current_opts["content_dirty"] = True
    apply_default_script_metadata(current_opts, script_id, Path(new_name).stem)

    updated = s_repo.update_script(
        script_id=script_id,
        project_id=project_id,
        content=req.content,
        name=new_name,
        folder_id=target_folder_id,
        script_options_json=current_opts,
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    sync_workspace_manifest(s_repo, project, local_path, f"Update workspace manifest: {new_name}")

    resp = ScriptResponse.model_validate(updated)
    return enrich_script_companions(project, resp, [resp])


@router.delete("/{project_id}/scripts/{script_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_script(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a script from database and disk (keeping HAR files still referenced elsewhere)."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    script = get_script_or_404(s_repo, script_id, project_id)

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    _require_workspace_manifest_writable(local_path)

    is_har = script.name.lower().endswith(".har")
    skip_disk_delete = is_har and _is_har_referenced_elsewhere(db, script)

    if local_path and not skip_disk_delete:
        subfolder = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
        GitWorkspaceService.delete_script_files(
            local_disk_path=local_path,
            script_name=script.name,
            subfolder=subfolder,
        )

    if not s_repo.delete_script(script_id, project_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden.")

    sync_workspace_manifest(s_repo, project, local_path, f"Remove script from workspace manifest: {script.name}")
    return None


@router.post("/{project_id}/scripts/bulk-delete")
def bulk_delete_scripts(
    project_id: uuid.UUID,
    req: BulkDeleteScriptsRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete multiple scripts and their companion files from disk and database in one batch."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    local_path = project.config_json.get("local_disk_path") if project.config_json else None

    scripts_to_delete = []
    for sid in req.script_ids:
        script = s_repo.get_script(sid, project_id)
        if script:
            sub = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else None
            scripts_to_delete.append({"id": script.id, "name": script.name, "subfolder": sub})

    if scripts_to_delete:
        _require_workspace_manifest_writable(local_path)

    if local_path and scripts_to_delete:
        GitWorkspaceService.delete_multiple_scripts_files(local_path, scripts_to_delete)

    deleted_count = 0
    for item in scripts_to_delete:
        if s_repo.delete_script(item["id"], project_id):
            deleted_count += 1

    if local_path and deleted_count > 0:
        sync_workspace_manifest(s_repo, project, local_path, "Update workspace manifest after bulk delete")

    return {"deleted_count": deleted_count, "success": True}


@router.post("/{project_id}/sync")
def sync_project_workspace_endpoint(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Synchronize the physical workspace directory bidirectionally with PostgreSQL."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    return GitWorkspaceService.synchronize_workspace(db, project)
