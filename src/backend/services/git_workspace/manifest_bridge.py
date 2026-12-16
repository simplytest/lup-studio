"""Workspace file persistence and `workspace.json` manifest read/write bridge."""

import json
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from src.backend.services.har_service import ENTRIES_DIR_SUFFIX, split_har_entries
from src.backend.services.workspace_manifest_service import update_git_state
from src.backend.services.git_workspace.git_utils import (
    commit_all_changes,
    resolve_contained_path,
    resolve_workspace_path,
    validate_safe_segment,
)


def _extract_attr(obj: Any, name: str, default: Any = None) -> Any:
    """Read an attribute from an ORM model or a key from a dict."""
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


class WorkspaceManifestBridgeMixin:
    """Persist script/HAR files and synchronize entities with `workspace.json`."""

    @classmethod
    def save_script_file(
        cls,
        local_disk_path: str,
        script_name: str,
        content: str,
        subfolder: str = None,
        commit_msg: str = None,
        auto_commit: bool = False,
    ) -> bool:
        """Write a script to disk; commit to Git only when `auto_commit=True`."""
        if not local_disk_path:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        safe_script_name = validate_safe_segment(script_name, label="script name")
        target_dir = resolve_contained_path(workspace_dir, subfolder) if subfolder else workspace_dir
        target_parts = [subfolder, safe_script_name] if subfolder else [safe_script_name]
        target_file = resolve_contained_path(workspace_dir, *target_parts)

        workspace_dir.mkdir(parents=True, exist_ok=True)
        target_dir.mkdir(parents=True, exist_ok=True)

        target_file.write_text(content, encoding="utf-8")
        if auto_commit:
            commit_all_changes(workspace_dir, commit_msg or f"Update script {safe_script_name}")
        return True

    @classmethod
    def save_har_entry_files(
        cls,
        local_disk_path: str,
        har_content: str,
        stem: str,
        subfolder: str = None,
        commit_msg: str = None,
        auto_commit: bool = False,
    ) -> int:
        """Split a HAR into per-request JSON files under `<stem>.entries/`; commit only if `auto_commit=True`."""
        if not local_disk_path or not har_content:
            return 0
        workspace_dir = resolve_workspace_path(local_disk_path)
        safe_stem = validate_safe_segment(stem, label="HAR stem")
        target_dir = resolve_contained_path(workspace_dir, subfolder) if subfolder else workspace_dir
        entries_dir_name = f"{safe_stem}{ENTRIES_DIR_SUFFIX}"
        entries_parts = [subfolder, entries_dir_name] if subfolder else [entries_dir_name]
        resolve_contained_path(workspace_dir, *entries_parts)

        target_dir.mkdir(parents=True, exist_ok=True)
        written = split_har_entries(har_content, target_dir, safe_stem)
        if written and auto_commit:
            commit_all_changes(
                workspace_dir,
                commit_msg or f"Extract HAR entries: {entries_dir_name}",
            )
        return written

    @classmethod
    def save_workspace_manifest(
        cls,
        local_disk_path: str,
        project: Any,
        scripts: list,
        folders: list,
        commit_msg: str = None,
        auto_commit: bool = False,
    ) -> bool:
        """Persist the workspace folder/file index into `workspace.json` (Schema 4.0)."""
        if not local_disk_path:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        workspace_dir.mkdir(parents=True, exist_ok=True)
        cls.ensure_workspace_structure(local_disk_path)

        folder_list = cls._serialize_manifest_folders(folders)
        default_engine = str(_extract_attr(project, "engine_type", "k6"))
        file_list = cls._serialize_manifest_files(workspace_dir, scripts, default_engine)

        proj_id = str(_extract_attr(project, "id", ""))
        proj_name = str(_extract_attr(project, "name", ""))
        existing_manifest = cls.read_workspace_manifest(local_disk_path) or {}
        manifest = cls.build_workspace_manifest(
            project_name=proj_name,
            default_engine=default_engine,
            workspace_id=proj_id,
            folders=folder_list,
            files=file_list,
            existing_manifest=existing_manifest,
        )

        branch, head = cls.current_git_state(workspace_dir)
        update_git_state(manifest, branch=branch, commit_sha=head)

        manifest_file = workspace_dir / "workspace.json"
        manifest_file.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

        if auto_commit:
            commit_all_changes(workspace_dir, commit_msg or f"Update workspace manifest: {proj_name}")
            branch, head = cls.current_git_state(workspace_dir)
            update_git_state(manifest, branch=branch, commit_sha=head)
            manifest_file.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
        return True

    @classmethod
    def ensure_workspace_manifest_writable(cls, local_disk_path: str) -> None:
        """Verify write access to `workspace.json` (or workspace dir) before destructive operations."""
        workspace_path = resolve_workspace_path(local_disk_path)
        manifest_path = workspace_path / "workspace.json"
        try:
            if manifest_path.exists():
                with manifest_path.open("r+", encoding="utf-8"):
                    pass
            else:
                with tempfile.NamedTemporaryFile(
                    dir=workspace_path,
                    prefix=".workspace-write-check-",
                    delete=True,
                ):
                    pass
        except OSError as exc:
            raise PermissionError(
                f"Workspace-Manifest ist nicht beschreibbar: {manifest_path}. "
                "Prüfe den Zugriff des luprunner-Prozesses auf den Workspace."
            ) from exc

    @classmethod
    def extract_manifest_entities(
        cls, manifest: Optional[Dict[str, Any]]
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Extract normalized script and folder records from `workspace.json` (`files` or legacy `scripts`)."""
        if not manifest or not isinstance(manifest, dict):
            return [], []

        all_scripts: List[Dict[str, Any]] = []
        raw_files = manifest.get("files") or manifest.get("scripts") or []
        for entry in raw_files:
            entry_type = entry.get("type")
            if entry_type in ("recording-event", "recipe"):
                continue

            props = dict(entry.get("properties") or entry.get("options") or {})
            display_name = entry.get("display_name") or props.get("display_name") or entry.get("name")
            props.setdefault("display_name", display_name)
            for key in ("description", "tags", "references", "har_recipe"):
                if key in entry and key not in props:
                    props[key] = entry[key]
            for key in ("script_type", "source_recording_id", "source_recording_file"):
                if entry.get(key):
                    props[key] = entry[key]

            name = entry.get("name")
            all_scripts.append({
                "id": entry.get("id"),
                "name": name,
                "folder_id": entry.get("folder_id"),
                "display_name": display_name,
                "type": entry_type or ("recording-har" if (name or "").endswith(".har") else "script"),
                "script_type": entry.get("script_type"),
                "properties": props,
                "options": props,
            })

        all_folders = [
            {
                "id": node.get("id"),
                "name": node.get("name"),
                "parent_id": node.get("parent_id"),
            }
            for node in manifest.get("folders", [])
        ]
        return all_scripts, all_folders

    @classmethod
    def read_workspace_manifest(cls, local_disk_path: str) -> Optional[Dict[str, Any]]:
        """Read and parse `workspace.json` from the workspace root if it exists."""
        if not local_disk_path:
            return None
        manifest_file = resolve_workspace_path(local_disk_path) / "workspace.json"
        if not manifest_file.exists():
            return None
        try:
            return json.loads(manifest_file.read_text(encoding="utf-8"))
        except Exception as exc:
            print(f"[GitWorkspaceService] Fehler beim Lesen von workspace.json: {exc}")
            return None

    @staticmethod
    def _serialize_manifest_folders(folders: list) -> List[Dict[str, Any]]:
        """Convert ORM or dict folder objects into manifest folder records."""
        folder_list: List[Dict[str, Any]] = []
        for folder in folders or []:
            f_id = _extract_attr(folder, "id")
            f_name = _extract_attr(folder, "name")
            f_parent = _extract_attr(folder, "parent_id")
            folder_list.append({
                "id": str(f_id) if f_id else None,
                "name": f_name,
                "parent_id": str(f_parent) if f_parent else None,
            })
        return folder_list

    @classmethod
    def _serialize_manifest_files(
        cls, workspace_dir: Path, scripts: list, default_engine: str
    ) -> List[Dict[str, Any]]:
        """Convert script records into manifest file entries with companion and hash metadata."""
        file_list: List[Dict[str, Any]] = []
        for script in scripts or []:
            s_id = _extract_attr(script, "id")
            s_name = _extract_attr(script, "name")
            s_folder_id = _extract_attr(script, "folder_id")
            opts = dict(_extract_attr(script, "script_options_json") or {})
            display_name = opts.get("display_name") or s_name
            is_har = s_name.lower().endswith(".har")

            file_type, script_type = cls._classify_manifest_file(s_name, opts, default_engine)
            file_entry: Dict[str, Any] = {
                "id": str(s_id) if s_id else None,
                "name": s_name,
                "folder_id": str(s_folder_id) if s_folder_id else None,
                "display_name": display_name,
                "type": file_type,
            }
            if script_type:
                file_entry["script_type"] = script_type

            source_rec_id, source_rec_file = cls._extract_source_recording_ref(opts)
            if source_rec_id or source_rec_file:
                file_entry["source_recording_id"] = str(source_rec_id) if source_rec_id else None
                file_entry["source_recording_file"] = source_rec_file

            events_disk = None
            if is_har:
                companions, events_disk = cls._detect_har_companions(workspace_dir, s_name, opts)
                if companions:
                    file_entry["companions"] = companions

            content_hash = cls._resolve_manifest_content_hash(workspace_dir, s_name, script)
            if content_hash:
                file_entry["content_hash"] = content_hash

            file_list.append(file_entry)

            if is_har and events_disk and events_disk.exists():
                stem = Path(s_name).stem
                file_list.append({
                    "id": f"{s_id}-events" if s_id else None,
                    "name": f"{stem}.events.json",
                    "folder_id": str(s_folder_id) if s_folder_id else None,
                    "display_name": f"{display_name} (Events)",
                    "type": "recording-event",
                    "source_recording_id": str(s_id) if s_id else None,
                })
        return file_list

    @staticmethod
    def _classify_manifest_file(
        file_name: str, opts: Dict[str, Any], default_engine: str
    ) -> Tuple[str, Optional[str]]:
        """Determine `(type, script_type)` for a manifest file entry."""
        lower = file_name.lower()
        if lower.endswith(".har"):
            return "recording-har", None
        if lower.endswith(".events.json"):
            return "recording-event", None
        if lower.endswith(".recipe.json"):
            return "recipe", None
        if lower.endswith(".requests.json") or opts.get("file_type") == "request_collection":
            return "request_collection", None

        har_recipe = opts.get("har_recipe")
        target_eng = opts.get("target_engine") or (
            har_recipe.get("target_engine") if isinstance(har_recipe, dict) else None
        )
        if target_eng == "jmeter" or lower.endswith(".jmx"):
            return "script", "jmeter"
        if target_eng in ("k6_browser", "playwright"):
            return "script", "k6_browser"
        if target_eng == "k6_http" or lower.endswith((".js", ".ts")):
            return "script", "k6"
        if lower.endswith(".py"):
            return "script", "python"
        return "script", default_engine

    @staticmethod
    def _extract_source_recording_ref(opts: Dict[str, Any]) -> Tuple[Any, Any]:
        """Extract source recording ID and filename from recipe/options metadata."""
        rec_info = opts.get("har_recipe") if isinstance(opts.get("har_recipe"), dict) else {}
        src_ref = opts.get("source_reference") if isinstance(opts.get("source_reference"), dict) else {}
        source_rec_id = rec_info.get("source_har_id") or opts.get("source_har_id") or src_ref.get("source_har_id")
        source_rec_file = rec_info.get("source_har_file") or opts.get("source_har_file") or src_ref.get("source_har_file")
        return source_rec_id, source_rec_file

    @staticmethod
    def _detect_har_companions(
        workspace_dir: Path, har_name: str, opts: Dict[str, Any]
    ) -> Tuple[Dict[str, str], Path]:
        """Detect `.events.json` and `.original.har` sidecars for a HAR recording."""
        stem = Path(har_name).stem
        companions: Dict[str, str] = {}
        rec_events = workspace_dir / "recordings" / f"{stem}.events.json"
        events_disk = rec_events if rec_events.exists() else (workspace_dir / f"{stem}.events.json")
        if events_disk.exists() or opts.get("raw_events_json"):
            companions["events"] = f"{stem}.events.json"

        rec_orig = workspace_dir / "recordings" / f"{stem}.original.har"
        orig_disk = rec_orig if rec_orig.exists() else (workspace_dir / f"{stem}.original.har")
        if orig_disk.exists():
            companions["original"] = f"{stem}.original.har"
        return companions, events_disk

    @classmethod
    def _resolve_manifest_content_hash(
        cls, workspace_dir: Path, file_name: str, script: Any
    ) -> Optional[str]:
        """Compute SHA-256 content hash from disk file, falling back to script content."""
        disk_candidate = cls.find_artifact_path(workspace_dir, file_name)
        if disk_candidate:
            digest = cls.sha256_of_file(disk_candidate)
            if digest:
                return digest
        raw_content = _extract_attr(script, "content")
        if raw_content:
            return cls.sha256_of_bytes(str(raw_content).encode("utf-8"))
        return None
