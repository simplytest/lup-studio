"""Script creation and Save-As endpoints preserving HAR recipes and companion artifacts."""

import glob
import hashlib
import json
import logging
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.api.auth_router import get_current_user
from src.backend.api.har_router import _find_har_text_for_script
from src.backend.api.project_routes.helpers import (
    _resolve_target_folder_id,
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
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.models.auth_dto import UserResponse
from src.backend.models.project_dto import ScriptCreateRequest, ScriptResponse, ScriptSaveAsRequest
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.har_service import HarConverterService, compact_recipe_entry_map

logger = logging.getLogger("lup.project_router")

router = APIRouter()


def _maybe_convert_har_to_jmeter(
    clean_name: str,
    target_content: str,
    opts: dict,
    raw_har: Optional[str],
    context_label: str,
) -> str:
    """Convert raw HAR to a JMeter test plan when targeting .jmx with non-XML content."""
    requested_engine = opts.get("target_engine")
    if not ((clean_name.endswith(".jmx") or requested_engine == "jmeter") and not target_content.strip().startswith("<?xml")):
        return target_content
    if not raw_har:
        return target_content

    recipe = opts.get("har_recipe", {})
    try:
        converted = HarConverterService.convert_har_to_jmeter(
            har_content=raw_har,
            script_name=clean_name,
            filter_assets=recipe.get("filter_assets", False),
            selected_entry_ids=recipe.get("selected_entry_ids"),
            excluded_domains=recipe.get("excluded_domains"),
            groups=recipe.get("groups"),
            correlations=recipe.get("correlations"),
        )
        opts["target_engine"] = "jmeter"
        if "har_recipe" in opts and isinstance(opts["har_recipe"], dict):
            opts["har_recipe"]["target_engine"] = "jmeter"
        return converted
    except Exception as exc:
        logger.warning("Fehler bei automatischer JMeter-Konvertierung in %s: %s", context_label, exc)
        return target_content


def _resolve_har_for_jmeter_create(
    clean_name: str,
    target_content: str,
    opts: dict,
    raw_har: Optional[str],
    project,
    project_id: uuid.UUID,
    s_repo: ScriptRepository,
) -> Optional[str]:
    """Locate source HAR text via recipe.source_har_id when creating a .jmx script without inline HAR."""
    requested_engine = opts.get("target_engine")
    if raw_har or not (clean_name.endswith(".jmx") or requested_engine == "jmeter"):
        return raw_har
    if target_content.strip().startswith("<?xml"):
        return raw_har

    source_har_id = (opts.get("har_recipe") or {}).get("source_har_id")
    if not source_har_id:
        return raw_har
    try:
        src_script = s_repo.get_script(uuid.UUID(source_har_id), project_id)
        if src_script:
            return _find_har_text_for_script(src_script, project, s_repo)
    except Exception:
        pass
    return raw_har


def _is_safe_stem(stem: str) -> bool:
    """Return True when a filename stem has no traversal, separators, NUL bytes, or .git."""
    if not stem or "\x00" in stem or "/" in stem or "\\" in stem:
        return False
    if stem in (".", "..") or ".." in stem or stem.lower() == ".git":
        return False
    return True


def _iter_contained_workspace_files(
    local_path: str,
    orig_subfolder: Optional[str],
    exact_filename: str,
    recursive: bool = True,
) -> Iterator[Path]:
    """Yield existing workspace files matching exact_filename, strictly contained in local_path."""
    proj_disk = Path(os.path.expanduser(local_path)).resolve()
    if not (proj_disk.exists() and proj_disk.is_dir()):
        return

    seen = set()
    direct_args = [(orig_subfolder, exact_filename)] if orig_subfolder else []
    direct_args.append((exact_filename,))
    for parts in direct_args:
        try:
            cand = resolve_contained_path(proj_disk, *parts)
        except HTTPException:
            continue
        if cand.exists() and cand.is_file() and cand not in seen:
            seen.add(cand)
            yield cand

    if not recursive:
        return

    escaped_pattern = glob.escape(exact_filename)
    for candidate in proj_disk.rglob(escaped_pattern):
        if candidate.name != exact_filename or not candidate.is_file():
            continue
        try:
            rel_parts = candidate.relative_to(proj_disk).parts
            if any(part.lower() == ".git" for part in rel_parts):
                continue
            safe_cand = resolve_contained_path(proj_disk, *rel_parts)
        except (ValueError, HTTPException):
            continue
        if safe_cand.exists() and safe_cand.is_file() and safe_cand not in seen:
            seen.add(safe_cand)
            yield safe_cand


def _load_recipe_from_disk(local_path: str, orig_subfolder: Optional[str], orig_stem: str) -> Optional[dict]:
    """Disk fallback: locate and parse <orig_stem>.har.recipe.json from subfolder, root, or tree."""
    if not _is_safe_stem(orig_stem):
        return None
    recipe_filename = f"{orig_stem}.har.recipe.json"
    for candidate in _iter_contained_workspace_files(local_path, orig_subfolder, recipe_filename, recursive=True):
        loaded = _read_json_dict(candidate)
        if loaded is not None:
            return loaded
    return None


def _read_json_dict(path: Path) -> Optional[dict]:
    """Read a JSON object from disk, returning None when absent or unreadable."""
    if not path.exists():
        return None
    try:
        parsed = json.loads(path.read_text(encoding="utf-8", errors="replace"))
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def _load_events_from_disk(local_path: str, orig_subfolder: Optional[str], orig_stem: str) -> Optional[str]:
    """Disk fallback: locate <orig_stem>.events.json from subfolder or project root."""
    if not _is_safe_stem(orig_stem):
        return None
    events_filename = f"{orig_stem}.events.json"
    for candidate in _iter_contained_workspace_files(local_path, orig_subfolder, events_filename, recursive=False):
        try:
            return candidate.read_text(encoding="utf-8", errors="replace")
        except Exception:
            pass
    return None


def _persist_har_companions_on_disk(
    local_path: str,
    subfolder: Optional[str],
    stem: str,
    raw_har: str,
    archive_commit_prefix: str,
    working_commit_prefix: str,
) -> None:
    """Write immutable .original.har, working .har, and extracted .entries companion files."""
    GitWorkspaceService.save_script_file(
        local_disk_path=local_path,
        script_name=f"{stem}.original.har",
        content=raw_har,
        subfolder=subfolder,
        commit_msg=f"{archive_commit_prefix}: {stem}.original.har",
    )
    GitWorkspaceService.save_script_file(
        local_disk_path=local_path,
        script_name=f"{stem}.har",
        content=raw_har,
        subfolder=subfolder,
        commit_msg=f"{working_commit_prefix}: {stem}.har",
    )
    GitWorkspaceService.save_har_entry_files(
        local_disk_path=local_path,
        har_content=raw_har,
        stem=stem,
        subfolder=subfolder,
        commit_msg=f"Extract HAR entries: {stem}.entries",
    )


def _copy_har_manifest_on_disk(
    local_path: str,
    orig_subfolder: Optional[str],
    orig_stem: str,
    target_subfolder: Optional[str],
    target_stem: str,
) -> None:
    """Copy <orig_stem>.har.manifest.json to <target_stem>.har.manifest.json when present."""
    if not _is_safe_stem(orig_stem) or not _is_safe_stem(target_stem):
        return
    manifest_filename = f"{orig_stem}.har.manifest.json"
    manifest_cand = next(
        _iter_contained_workspace_files(local_path, orig_subfolder, manifest_filename, recursive=True),
        None,
    )
    if manifest_cand is None:
        return
    try:
        manifest_content = manifest_cand.read_text(encoding="utf-8", errors="replace")
        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=f"{target_stem}.har.manifest.json",
            content=manifest_content,
            subfolder=target_subfolder,
            commit_msg=f"Save manifest: {target_stem}.har.manifest.json",
        )
    except Exception:
        pass


@router.post("/{project_id}/scripts", response_model=ScriptResponse, status_code=status.HTTP_201_CREATED)
def create_script(
    project_id: uuid.UUID,
    req: ScriptCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new script or HAR recording, persisting companion artifacts and workspace manifest."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    clean_name = validate_safe_single_filename(req.name, field_label="Skriptname")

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
    ensure_unique_script_name(s_repo, project_id, target_folder_id, clean_name)

    display_candidate = opts.get("display_name") or clean_name
    target_script_id = uuid.uuid4()
    if is_har_recording:
        physical_script_name = f"{target_script_id}.har"
        opts["display_name"] = display_candidate
    else:
        physical_script_name = clean_name
        opts.setdefault("display_name", clean_name)

    target_content = req.content or ""
    resolved_har = _resolve_har_for_jmeter_create(
        clean_name, target_content, opts, req.raw_har_content, project, project_id, s_repo
    )
    target_content = _maybe_convert_har_to_jmeter(
        clean_name, target_content, opts, resolved_har, context_label="Create-Script"
    )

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
        script_id=target_script_id,
    )

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    if local_path:
        subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
        stem = Path(script.name).stem

        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=script.name,
            content=target_content,
            subfolder=subfolder,
            commit_msg=f"Create script: {script.name} ({display_candidate})",
        )

        if req.raw_har_content:
            _persist_har_companions_on_disk(
                local_path=local_path,
                subfolder=subfolder,
                stem=stem,
                raw_har=req.raw_har_content,
                archive_commit_prefix="Archive immutable original HAR",
                working_commit_prefix="Create companion working HAR",
            )

        if req.raw_events_json:
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.events.json",
                content=req.raw_events_json,
                subfolder=subfolder,
                commit_msg=f"Save recording events: {stem}.events.json",
            )

        if "har_recipe" in opts and isinstance(opts["har_recipe"], dict):
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.har.recipe.json",
                content=json.dumps(opts["har_recipe"], indent=2),
                subfolder=subfolder,
                commit_msg=f"Save recipe: {stem}.har.recipe.json",
            )

        meta_data = apply_default_script_metadata(dict(script.script_options_json or {}), script.id, display_candidate)
        if (req.name.endswith(".har") or is_har_recording) and "recording_context" not in meta_data:
            meta_data["recording_context"] = {
                "recorded_at": datetime.now(timezone.utc).isoformat(),
                "has_events": bool(req.raw_events_json),
            }

        script.script_options_json = meta_data
        db.commit()
        db.refresh(script)

        sync_workspace_manifest(s_repo, project, local_path, f"Add script to workspace manifest: {req.name}")

    resp = ScriptResponse.model_validate(script)
    return enrich_script_companions(project, resp, [resp])


@router.post("/{project_id}/scripts/{script_id}/save-as", response_model=ScriptResponse, status_code=status.HTTP_201_CREATED)
def save_script_as(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    req: ScriptSaveAsRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Clone a script or HAR file under a new name, preserving its HAR recipe and companion artifacts."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    s_repo = ScriptRepository(db)
    orig_script = get_script_or_404(
        s_repo, script_id, project_id, detail="Ursprüngliches Skript nicht gefunden."
    )

    clean_name = validate_safe_single_filename(req.name, field_label="Skriptname")
    target_content = req.content if req.content is not None else (orig_script.content or "")

    opts = dict(orig_script.script_options_json or {})
    if req.script_options_json:
        opts.update(req.script_options_json)
    raw_har = orig_script.raw_har_content
    raw_events = opts.get("raw_events_json")

    target_folder_id = (
        req.folder_id
        if req.folder_id is not None
        else (
            orig_script.folder_id
            or _resolve_target_folder_id(
                db=db,
                project_id=project_id,
                file_name=clean_name,
                script_options=opts,
                has_raw_har=bool(raw_har),
            )
        )
    )
    ensure_unique_script_name(s_repo, project_id, target_folder_id, clean_name)

    if not raw_har:
        raw_har = _find_har_text_for_script(orig_script, project, s_repo)

    local_path = project.config_json.get("local_disk_path") if project.config_json else None
    orig_subfolder = s_repo.get_folder_disk_path(orig_script.folder_id, project_id) if orig_script.folder_id else None
    orig_stem = Path(orig_script.name).stem

    # Disk fallback for HAR recipe when missing from DB (AGENTS.md §2).
    if "har_recipe" not in opts and local_path:
        loaded_recipe = _load_recipe_from_disk(local_path, orig_subfolder, orig_stem)
        if loaded_recipe is not None:
            opts["har_recipe"] = loaded_recipe

    # Disk fallback for recording events when missing from DB.
    if not raw_events and local_path:
        loaded_events = _load_events_from_disk(local_path, orig_subfolder, orig_stem)
        if loaded_events is not None:
            raw_events = loaded_events
            opts["raw_events_json"] = raw_events

    if clean_name.endswith(".har") or orig_script.name.endswith(".har"):
        raw_har = target_content

    target_content = _maybe_convert_har_to_jmeter(
        clean_name, target_content, opts, raw_har, context_label="Save-As"
    )

    # Update target script name and SHA-256 content hash while keeping source_har_id/source_har_file intact.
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
        raw_har_content=raw_har,
    )

    if local_path:
        subfolder = s_repo.get_folder_disk_path(target_folder_id, project_id) if target_folder_id else None
        stem = Path(new_script.name).stem

        GitWorkspaceService.save_script_file(
            local_disk_path=local_path,
            script_name=new_script.name,
            content=new_script.content,
            subfolder=subfolder,
            commit_msg=f"Save as: {new_script.name}",
        )

        if raw_har:
            _persist_har_companions_on_disk(
                local_path=local_path,
                subfolder=subfolder,
                stem=stem,
                raw_har=raw_har,
                archive_commit_prefix="Archive original HAR",
                working_commit_prefix="Create working HAR",
            )

        if raw_events:
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.events.json",
                content=raw_events if isinstance(raw_events, str) else json.dumps(raw_events, indent=2),
                subfolder=subfolder,
                commit_msg=f"Save events: {stem}.events.json",
            )

        if "har_recipe" in opts:
            GitWorkspaceService.save_script_file(
                local_disk_path=local_path,
                script_name=f"{stem}.har.recipe.json",
                content=json.dumps(opts["har_recipe"], indent=2),
                subfolder=subfolder,
                commit_msg=f"Save recipe: {stem}.har.recipe.json",
            )

        _copy_har_manifest_on_disk(local_path, orig_subfolder, orig_stem, subfolder, stem)
        sync_workspace_manifest(s_repo, project, local_path, f"Save As script in workspace manifest: {new_script.name}")

    resp = ScriptResponse.model_validate(new_script)
    return enrich_script_companions(project, resp, [resp])
