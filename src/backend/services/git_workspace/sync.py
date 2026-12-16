"""Bidirectional synchronization between physical workspace files and PostgreSQL."""

import hashlib
import json
import os
import shutil
from pathlib import Path
from typing import Any, Dict, Optional, Set, Tuple

from src.backend.services.har_service import ENTRIES_DIR_SUFFIX, split_har_entries
from src.backend.services.git_workspace.git_utils import (
    COMPANION_ALL_SUFFIXES,
    COMPANION_SIDECAR_SUFFIXES,
    PRIMARY_STANDARD_FOLDERS,
    TRASH_DIR_NAME,
    init_git_repo,
    resolve_workspace_path,
)

_IGNORED_DIR_NAMES = {
    ".git", "node_modules", "testruns", "tmp", ".venv", "__pycache__", TRASH_DIR_NAME,
}
_SCRIPT_EXTENSIONS = {".js", ".jmx", ".ts", ".py", ".har"}
_STRUCTURAL_SCRIPT_SUFFIXES = (".flow.json", ".requests.json", ".flow")


def _filter_walk_dirs(dirs: list) -> None:
    """Prune ignored, hidden, and HAR entries directories in-place during `os.walk`."""
    dirs[:] = [
        d for d in dirs
        if d not in _IGNORED_DIR_NAMES
        and not d.startswith(".")
        and not d.endswith(ENTRIES_DIR_SUFFIX)
    ]


def _read_json_optional(path: Path) -> Optional[Dict[str, Any]]:
    """Read and parse a JSON file if it exists, returning None on any error."""
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _read_text_optional(path: Path, errors: str = "strict") -> Optional[str]:
    """Read UTF-8 text from `path` if it exists, returning None on error."""
    if not path.exists():
        return None
    try:
        return path.read_text(encoding="utf-8", errors=errors)
    except Exception:
        return None


class WorkspaceSyncMixin:
    """Synchronize workspace folders, scripts, companions, and `workspace.json` with the DB."""

    @classmethod
    def synchronize_workspace(cls, db: Any, project: Any) -> Dict[str, Any]:
        """Bidirectionally reconcile disk files, DB rows, companions, and `workspace.json`."""
        local_disk_path = (project.config_json or {}).get("local_disk_path")
        if not local_disk_path:
            return {"status": "no_disk_path", "synced": False}

        workspace_dir = resolve_workspace_path(local_disk_path)
        if not workspace_dir.exists():
            workspace_dir.mkdir(parents=True, exist_ok=True)
            init_git_repo(workspace_dir, log_errors=False)
        cls.ensure_workspace_structure(local_disk_path)

        from src.backend.db.models import ProjectFolder, ProjectScript
        from src.backend.db.repositories.script_repo import ScriptRepository

        s_repo = ScriptRepository(db)
        standard_folder_map = cls.ensure_standard_folders_in_db(db, project.id)

        cls._migrate_unbucketed_db_scripts(
            db, ProjectScript, s_repo, project.id, local_disk_path, standard_folder_map
        )
        folder_path_to_db = cls._sync_disk_folders_to_db(
            workspace_dir, db, ProjectFolder, s_repo, project.id, standard_folder_map
        )

        db_scripts = db.query(ProjectScript).filter(ProjectScript.project_id == project.id).all()
        db_script_map = {(s.folder_id, s.name.lower()): s for s in db_scripts}
        manifest_by_name, manifest_by_file = cls._build_manifest_lookups(local_disk_path)

        disk_scripts_found, active_stems = cls._scan_disk_files_to_db(
            workspace_dir, db, s_repo, project.id, folder_path_to_db,
            db_script_map, manifest_by_name, manifest_by_file,
        )
        cls._restore_missing_db_scripts_to_disk(
            workspace_dir, s_repo, project.id, db_script_map, disk_scripts_found, active_stems
        )
        cls._cleanup_orphaned_companions(workspace_dir, active_stems)

        all_final_scripts = db.query(ProjectScript).filter(ProjectScript.project_id == project.id).all()
        all_final_folders = db.query(ProjectFolder).filter(ProjectFolder.project_id == project.id).all()
        cls.save_workspace_manifest(
            local_disk_path=local_disk_path,
            project=project,
            scripts=all_final_scripts,
            folders=all_final_folders,
            commit_msg="Sync workspace with database",
        )
        return {"status": "ok", "synced": True}

    @classmethod
    def _migrate_unbucketed_db_scripts(
        cls, db: Any, script_model: Any, s_repo: Any, project_id: Any,
        local_disk_path: str, standard_folder_map: Dict[str, Any],
    ) -> None:
        """Move root-level DB scripts without a folder into their standard storage bucket."""
        existing = db.query(script_model).filter(script_model.project_id == project_id).all()
        for script in existing:
            current_path = s_repo.get_folder_disk_path(script.folder_id, project_id) if script.folder_id else ""
            top_level = current_path.split("/", 1)[0] if current_path else ""
            if top_level in PRIMARY_STANDARD_FOLDERS or current_path:
                continue
            target_bucket = cls.classify_storage_bucket(
                script.name,
                script_options=script.script_options_json,
                has_raw_har=bool(script.raw_har_content),
            )
            target_folder = standard_folder_map.get(target_bucket)
            if not target_folder or getattr(target_folder, "id", None) == script.folder_id:
                continue
            cls.move_script_file(
                local_disk_path=local_disk_path,
                script_name=script.name,
                old_subfolder=None,
                new_subfolder=target_bucket,
            )
            s_repo.update_script(script_id=script.id, project_id=project_id, folder_id=target_folder.id)

    @staticmethod
    def _sync_disk_folders_to_db(
        workspace_dir: Path, db: Any, folder_model: Any, s_repo: Any,
        project_id: Any, standard_folder_map: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Build a relative-path map of DB folders and register any new physical directories."""
        db_folders = db.query(folder_model).filter(folder_model.project_id == project_id).all()
        folder_path_to_db = {
            s_repo.get_folder_disk_path(folder.id, project_id): folder
            for folder in db_folders
        }
        for folder_name, folder_obj in standard_folder_map.items():
            folder_path_to_db.setdefault(folder_name, folder_obj)

        for root, dirs, _ in os.walk(str(workspace_dir)):
            _filter_walk_dirs(dirs)
            rel_dir = os.path.relpath(root, str(workspace_dir))
            if rel_dir == ".":
                continue
            current_parent_id = None
            accum: list = []
            for part in rel_dir.replace("\\", "/").split("/"):
                accum.append(part)
                accum_str = "/".join(accum)
                if accum_str not in folder_path_to_db:
                    new_folder = s_repo.create_folder(project_id, part, current_parent_id)
                    folder_path_to_db[accum_str] = new_folder
                    current_parent_id = new_folder.id
                else:
                    current_parent_id = folder_path_to_db[accum_str].id
        return folder_path_to_db

    @classmethod
    def _build_manifest_lookups(
        cls, local_disk_path: str
    ) -> Tuple[Dict[Tuple[Optional[str], str], Dict[str, Any]], Dict[str, Dict[str, Any]]]:
        """Index `workspace.json` script entries by `(folder_id, name)` and by `name`."""
        manifest = cls.read_workspace_manifest(local_disk_path)
        manifest_scripts, _ = cls.extract_manifest_entities(manifest)
        manifest_by_name: Dict[Tuple[Optional[str], str], Dict[str, Any]] = {}
        manifest_by_file: Dict[str, Dict[str, Any]] = {}
        for entry in manifest_scripts:
            ms_name = (entry.get("name") or "").lower()
            ms_fid = str(entry.get("folder_id")) if entry.get("folder_id") else None
            manifest_by_name[(ms_fid, ms_name)] = entry
            manifest_by_file[ms_name] = entry
        return manifest_by_name, manifest_by_file

    @classmethod
    def _scan_disk_files_to_db(
        cls, workspace_dir: Path, db: Any, s_repo: Any, project_id: Any,
        folder_path_to_db: Dict[str, Any], db_script_map: Dict[Tuple[Any, str], Any],
        manifest_by_name: Dict[Tuple[Optional[str], str], Dict[str, Any]],
        manifest_by_file: Dict[str, Dict[str, Any]],
    ) -> Tuple[Set[Tuple[Any, str]], Set[str]]:
        """Walk workspace files to register new artifacts, update metadata, and extract HAR entries."""
        disk_scripts_found: Set[Tuple[Any, str]] = set()
        active_stems: Set[str] = set()

        for root, dirs, files in os.walk(str(workspace_dir)):
            _filter_walk_dirs(dirs)
            root_path = Path(root)
            rel_dir = os.path.relpath(root, str(workspace_dir))
            rel_dir_clean = "" if rel_dir == "." else rel_dir.replace("\\", "/")
            current_folder = folder_path_to_db.get(rel_dir_clean) if rel_dir_clean else None
            curr_folder_id = current_folder.id if current_folder else None

            for file_name in files:
                if file_name.startswith(".") or file_name in (".gitkeep", "workspace.json"):
                    continue

                file_path = root_path / file_name
                stem = Path(file_name).stem
                cls._ensure_har_entries_extracted(root_path, file_path, file_name, stem)

                if not cls._is_primary_project_file(root_path, rel_dir_clean, file_name, stem):
                    continue

                key = (curr_folder_id, file_name.lower())
                disk_scripts_found.add(key)
                active_stems.add(stem.lower())

                manifest_entry = (
                    manifest_by_name.get((str(curr_folder_id) if curr_folder_id else None, file_name.lower()))
                    or manifest_by_file.get(file_name.lower())
                )
                meta_data, recipe_data, events_str = cls._load_disk_artifact_metadata(
                    root_path, stem, manifest_entry
                )

                if key not in db_script_map:
                    db_script_map[key] = cls._create_db_script_from_disk(
                        s_repo, project_id, curr_folder_id, root_path, file_path,
                        file_name, stem, meta_data, recipe_data, events_str,
                    )
                else:
                    cls._update_db_script_from_disk(
                        db, db_script_map[key], root_path, file_name,
                        meta_data, recipe_data, events_str,
                    )

        return disk_scripts_found, active_stems

    @staticmethod
    def _ensure_har_entries_extracted(
        root_path: Path, file_path: Path, file_name: str, stem: str
    ) -> None:
        """Lazily generate `<stem>.entries/` for any non-original HAR missing extracted entries."""
        if not file_name.endswith(".har") or file_name.endswith(".original.har"):
            return
        if (root_path / f"{stem}{ENTRIES_DIR_SUFFIX}").exists():
            return
        har_text = _read_text_optional(file_path, errors="replace")
        if har_text is not None:
            try:
                split_har_entries(har_text, root_path, stem)
            except Exception:
                pass

    @staticmethod
    def _is_primary_project_file(
        root_path: Path, rel_dir_clean: str, file_name: str, stem: str
    ) -> bool:
        """Return True if `file_name` is a standalone project artifact rather than a sidecar."""
        is_companion = any(file_name.endswith(suff) for suff in COMPANION_SIDECAR_SUFFIXES)
        if file_name.endswith(".har") and not file_name.endswith(".original.har"):
            is_standalone_har = (rel_dir_clean == "recordings") or not any(
                (root_path / f"{stem}{ext}").exists() for ext in (".js", ".jmx")
            )
            is_companion = not is_standalone_har
        if is_companion:
            return False
        return (
            any(file_name.endswith(ext) for ext in _SCRIPT_EXTENSIONS)
            or file_name.lower().endswith(_STRUCTURAL_SCRIPT_SUFFIXES)
        )

    @staticmethod
    def _load_disk_artifact_metadata(
        root_path: Path, stem: str, manifest_entry: Optional[Dict[str, Any]]
    ) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]], Optional[str]]:
        """Resolve metadata, HAR recipe, and events JSON from manifest with disk fallbacks."""
        meta_data: Optional[Dict[str, Any]] = None
        if manifest_entry:
            meta_data = dict(manifest_entry.get("properties") or manifest_entry.get("options") or {})
            for opt_key in ("display_name", "description", "tags", "references", "har_recipe"):
                if opt_key in manifest_entry and not meta_data.get(opt_key):
                    meta_data[opt_key] = manifest_entry[opt_key]
        if not meta_data:
            meta_data = _read_json_optional(root_path / f"{stem}.meta.json")

        recipe_data = meta_data.get("har_recipe") if meta_data else None
        if not recipe_data:
            recipe_data = _read_json_optional(root_path / f"{stem}.har.recipe.json")
            if not recipe_data and meta_data and meta_data.get("recipe"):
                recipe_data = meta_data.get("recipe")

        events_str = _read_text_optional(root_path / f"{stem}.events.json")
        return meta_data, recipe_data, events_str

    @staticmethod
    def _create_db_script_from_disk(
        s_repo: Any, project_id: Any, curr_folder_id: Any, root_path: Path,
        file_path: Path, file_name: str, stem: str,
        meta_data: Optional[Dict[str, Any]], recipe_data: Optional[Dict[str, Any]],
        events_str: Optional[str],
    ) -> Any:
        """Create a new DB script row from a discovered file on disk."""
        content = _read_text_optional(file_path, errors="replace")
        if content is None:
            content = "// LuP imported script"

        raw_har = content if file_name.endswith(".har") else None
        if not raw_har:
            for har_cand in (root_path / f"{stem}.original.har", root_path / f"{stem}.har"):
                raw_har = _read_text_optional(har_cand, errors="replace")
                if raw_har is not None:
                    break

        opts = dict(meta_data) if meta_data else {}
        if recipe_data and "har_recipe" not in opts:
            opts["har_recipe"] = recipe_data
        if events_str:
            opts["raw_events_json"] = events_str

        return s_repo.create_script(
            project_id=project_id,
            name=file_name,
            content=content,
            folder_id=curr_folder_id,
            raw_har_content=raw_har,
            script_options_json=opts,
        )

    @staticmethod
    def _update_db_script_from_disk(
        db: Any, s_obj: Any, root_path: Path, file_name: str,
        meta_data: Optional[Dict[str, Any]], recipe_data: Optional[Dict[str, Any]],
        events_str: Optional[str],
    ) -> None:
        """Merge disk metadata into an existing DB script and enforce disk-only HAR policy."""
        updated_opts = False
        if meta_data:
            merged = {**(s_obj.script_options_json or {}), **meta_data}
            if merged != s_obj.script_options_json:
                s_obj.script_options_json = merged
                updated_opts = True
        if recipe_data and (s_obj.script_options_json or {}).get("har_recipe") != recipe_data:
            s_obj.script_options_json = {**(s_obj.script_options_json or {}), "har_recipe": recipe_data}
            updated_opts = True
        if events_str and (s_obj.script_options_json or {}).get("raw_events_json") != events_str:
            s_obj.script_options_json = {**(s_obj.script_options_json or {}), "raw_events_json": events_str}
            updated_opts = True

        # Disk-only HAR policy: keep blobs on disk, store only SHA-256 hash and byte size in DB.
        if file_name.endswith(".har"):
            opts = dict(s_obj.script_options_json or {})
            har_cand = root_path / file_name
            if not opts.get("sha256_hash") and har_cand.exists():
                try:
                    data = har_cand.read_bytes()
                    opts["sha256_hash"] = hashlib.sha256(data).hexdigest()
                    opts["file_size_bytes"] = len(data)
                    s_obj.script_options_json = opts
                    s_obj.content = ""
                    s_obj.raw_har_content = None
                    updated_opts = True
                except Exception:
                    pass

        if updated_opts:
            db.commit()

    @staticmethod
    def _restore_missing_db_scripts_to_disk(
        workspace_dir: Path, s_repo: Any, project_id: Any,
        db_script_map: Dict[Tuple[Any, str], Any],
        disk_scripts_found: Set[Tuple[Any, str]], active_stems: Set[str],
    ) -> None:
        """Materialize DB scripts missing from disk back into their target workspace folders."""
        for key, s_obj in db_script_map.items():
            if key in disk_scripts_found:
                continue
            folder_sub = s_repo.get_folder_disk_path(s_obj.folder_id, project_id) if s_obj.folder_id else None
            target_dir = (workspace_dir / folder_sub) if folder_sub else workspace_dir
            target_dir.mkdir(parents=True, exist_ok=True)

            script_file = target_dir / s_obj.name
            if not script_file.exists():
                try:
                    script_file.write_text(s_obj.content or "", encoding="utf-8")
                except Exception as exc:
                    print(f"[GitWorkspaceService] Restore error: {exc}")

            stem = Path(s_obj.name).stem
            if s_obj.raw_har_content:
                for har_name in (f"{stem}.har", f"{stem}.original.har"):
                    har_path = target_dir / har_name
                    if not har_path.exists():
                        try:
                            har_path.write_text(s_obj.raw_har_content, encoding="utf-8")
                        except Exception:
                            pass
                if not (target_dir / f"{stem}{ENTRIES_DIR_SUFFIX}").exists():
                    try:
                        split_har_entries(s_obj.raw_har_content, target_dir, stem)
                    except Exception:
                        pass
            active_stems.add(stem.lower())

    @staticmethod
    def _cleanup_orphaned_companions(workspace_dir: Path, active_stems: Set[str]) -> None:
        """Delete companion files and `.entries/` directories whose primary script no longer exists."""
        for root, dirs, files in os.walk(str(workspace_dir)):
            root_path = Path(root)
            entries_dirs = [d for d in dirs if d.endswith(ENTRIES_DIR_SUFFIX)]
            _filter_walk_dirs(dirs)

            for dir_name in entries_dirs:
                if dir_name[:-len(ENTRIES_DIR_SUFFIX)].lower() not in active_stems:
                    try:
                        shutil.rmtree(root_path / dir_name)
                    except Exception:
                        pass

            for file_name in files:
                if not (any(file_name.endswith(suff) for suff in COMPANION_SIDECAR_SUFFIXES) or file_name.endswith(".har")):
                    continue
                f_stem = file_name
                for suff in COMPANION_ALL_SUFFIXES:
                    if f_stem.endswith(suff):
                        f_stem = f_stem[:-len(suff)]
                        break
                if f_stem.lower() not in active_stems:
                    try:
                        (root_path / file_name).unlink()
                    except Exception:
                        pass
