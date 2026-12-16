"""Script and companion file rename, move, and reversible trash operations."""

import json
import shutil
from pathlib import Path
from typing import List, Optional, Tuple

from src.backend.services.har_service import ENTRIES_DIR_SUFFIX
from src.backend.services.git_workspace.git_utils import (
    COMPANION_ALL_SUFFIXES,
    commit_all_changes,
    resolve_contained_path,
    resolve_workspace_path,
    validate_safe_segment,
)


class WorkspaceFileOpsMixin:
    """Rename, move, and trash scripts together with their sidecar companions."""

    @classmethod
    def rename_script_files(
        cls,
        local_disk_path: str,
        old_name: str,
        new_name: str,
        subfolder: str = None,
    ) -> bool:
        """Rename a script, its companion sidecars, and entries directory, then commit."""
        if not local_disk_path or not old_name or not new_name or old_name == new_name:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        safe_old_name = validate_safe_segment(old_name, label="script name")
        safe_new_name = validate_safe_segment(new_name, label="script name")
        target_dir = resolve_contained_path(workspace_dir, subfolder) if subfolder else workspace_dir
        cls._resolve_workspace_file(workspace_dir, subfolder, safe_old_name)
        new_script_path = cls._resolve_workspace_file(workspace_dir, subfolder, safe_new_name)

        if not workspace_dir.exists():
            return False

        old_script_path = cls._resolve_existing(target_dir, workspace_dir, safe_old_name)
        renamed_any = False

        if old_script_path.exists():
            try:
                old_script_path.rename(new_script_path)
                renamed_any = True
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Umbenennen des Skripts {safe_old_name}: {exc}")

        old_stem = Path(safe_old_name).stem
        new_stem = Path(safe_new_name).stem

        for suffix in COMPANION_ALL_SUFFIXES:
            old_comp = cls._resolve_existing(target_dir, workspace_dir, f"{old_stem}{suffix}")
            new_comp = cls._resolve_workspace_file(workspace_dir, subfolder, f"{new_stem}{suffix}")
            if old_comp.exists() and old_comp != new_comp and old_comp != old_script_path:
                try:
                    old_comp.rename(new_comp)
                    renamed_any = True
                except Exception as exc:
                    print(f"[GitWorkspaceService] Fehler beim Umbenennen der Begleitdatei {old_comp.name}: {exc}")

        old_entries = cls._resolve_existing(target_dir, workspace_dir, f"{old_stem}{ENTRIES_DIR_SUFFIX}")
        new_entries = cls._resolve_workspace_file(workspace_dir, subfolder, f"{new_stem}{ENTRIES_DIR_SUFFIX}")
        if old_entries.exists() and old_entries != new_entries:
            try:
                if new_entries.exists():
                    shutil.rmtree(new_entries)
                old_entries.rename(new_entries)
                renamed_any = True
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Umbenennen der Eintrags-Extraktion {old_entries.name}: {exc}")

        cls._update_renamed_metadata_refs(target_dir, workspace_dir, new_stem, safe_old_name, safe_new_name)

        if renamed_any:
            commit_all_changes(workspace_dir, f"Rename script {safe_old_name} to {safe_new_name}")
        return renamed_any

    @classmethod
    def move_script_file(
        cls,
        local_disk_path: str,
        script_name: str,
        old_subfolder: str = None,
        new_subfolder: str = None,
    ) -> bool:
        """Move a script and all companion files/directories to another folder and commit."""
        if not local_disk_path or not script_name:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        safe_script_name = validate_safe_segment(script_name, label="script name")
        old_dir = resolve_contained_path(workspace_dir, old_subfolder) if old_subfolder else workspace_dir
        new_dir = resolve_contained_path(workspace_dir, new_subfolder) if new_subfolder else workspace_dir
        cls._resolve_workspace_file(workspace_dir, old_subfolder, safe_script_name)
        new_script_path = cls._resolve_workspace_file(workspace_dir, new_subfolder, safe_script_name)

        if not workspace_dir.exists():
            return False

        new_dir.mkdir(parents=True, exist_ok=True)
        if old_dir == new_dir:
            return False

        moved_any = False
        old_script_path = cls._resolve_existing(old_dir, workspace_dir, safe_script_name)
        if old_script_path.exists():
            try:
                old_script_path.rename(new_script_path)
                moved_any = True
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Verschieben von {safe_script_name}: {exc}")

        stem = Path(safe_script_name).stem
        for suffix in COMPANION_ALL_SUFFIXES:
            comp_name = f"{stem}{suffix}"
            old_comp = cls._resolve_existing(old_dir, workspace_dir, comp_name)
            if old_comp.exists():
                try:
                    new_comp = cls._resolve_workspace_file(workspace_dir, new_subfolder, comp_name)
                    old_comp.rename(new_comp)
                    moved_any = True
                except Exception as exc:
                    print(f"[GitWorkspaceService] Fehler beim Verschieben der Begleitdatei {old_comp.name}: {exc}")

        entries_name = f"{stem}{ENTRIES_DIR_SUFFIX}"
        old_entries_dir = cls._resolve_existing(old_dir, workspace_dir, entries_name)
        if old_entries_dir.exists():
            try:
                new_entries_dir = cls._resolve_workspace_file(workspace_dir, new_subfolder, entries_name)
                if new_entries_dir.exists():
                    shutil.rmtree(new_entries_dir)
                old_entries_dir.rename(new_entries_dir)
                moved_any = True
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Verschieben der Eintrags-Extraktion {old_entries_dir.name}: {exc}")

        if moved_any:
            dest_label = new_subfolder or "root"
            commit_all_changes(workspace_dir, f"Move script {safe_script_name} to {dest_label}")
        return moved_any

    @classmethod
    def delete_script_files(
        cls,
        local_disk_path: str,
        script_name: str,
        subfolder: str = None,
    ) -> bool:
        """Move a script and all its companions reversibly into `.trash/` and commit."""
        if not local_disk_path or not script_name:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        safe_script_name = validate_safe_segment(script_name, label="script name")
        cls._resolve_workspace_file(workspace_dir, subfolder, safe_script_name)
        if not workspace_dir.exists():
            return False

        deleted_any, _ = cls._trash_script_and_companions(workspace_dir, safe_script_name, subfolder)
        if deleted_any:
            commit_all_changes(workspace_dir, f"Delete script {safe_script_name} and companions")
        return deleted_any

    @classmethod
    def delete_multiple_scripts_files(
        cls,
        local_disk_path: str,
        scripts_info: list,
    ) -> bool:
        """Move multiple scripts and companions into `.trash/` with a single Git commit."""
        if not local_disk_path or not scripts_info:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        validated_items: List[Tuple[str, Optional[str]]] = []
        for item in scripts_info:
            script_name = item.get("name")
            if not script_name:
                continue
            subfolder = item.get("subfolder")
            safe_name = validate_safe_segment(script_name, label="script name")
            cls._resolve_workspace_file(workspace_dir, subfolder, safe_name)
            validated_items.append((safe_name, subfolder))

        if not workspace_dir.exists():
            return False

        deleted_any = False
        names_deleted: List[str] = []

        for script_name, subfolder in validated_items:
            item_deleted, script_deleted = cls._trash_script_and_companions(
                workspace_dir, script_name, subfolder
            )
            if item_deleted:
                deleted_any = True
            if script_deleted:
                names_deleted.append(script_name)

        if deleted_any:
            msg = f"Bulk delete {len(names_deleted)} scripts: {', '.join(names_deleted[:5])}"
            commit_all_changes(workspace_dir, msg)
        return deleted_any

    @staticmethod
    def _resolve_workspace_file(
        workspace_dir: Path, subfolder: Optional[str], file_name: str
    ) -> Path:
        """Resolve a single filename strictly inside `workspace_dir` (optionally under `subfolder`)."""
        safe_name = validate_safe_segment(file_name, label="file name")
        parts = [subfolder, safe_name] if subfolder else [safe_name]
        return resolve_contained_path(workspace_dir, *parts)

    @staticmethod
    def _resolve_existing(preferred_dir: Path, fallback_dir: Path, file_name: str) -> Path:
        """Return contained `preferred_dir / file_name` if present, otherwise `fallback_dir / file_name`."""
        safe_name = validate_safe_segment(file_name, label="file name")
        fallback_root = fallback_dir.resolve()
        preferred_candidate = resolve_contained_path(preferred_dir, safe_name)
        try:
            preferred_candidate.relative_to(fallback_root)
        except ValueError as exc:
            raise ValueError(f"Path escapes workspace directory: {preferred_candidate}") from exc
        if preferred_candidate.exists():
            return preferred_candidate
        return resolve_contained_path(fallback_root, safe_name)

    @classmethod
    def _trash_script_and_companions(
        cls, workspace_dir: Path, script_name: str, subfolder: Optional[str]
    ) -> Tuple[bool, bool]:
        """Trash one script plus all its companion files/dirs; return `(any_trashed, script_trashed)`."""
        safe_script_name = validate_safe_segment(script_name, label="script name")
        target_dir = resolve_contained_path(workspace_dir, subfolder) if subfolder else workspace_dir
        deleted_any = False
        script_deleted = False

        script_path = cls._resolve_existing(target_dir, workspace_dir, safe_script_name)
        if script_path.exists():
            try:
                cls.move_to_trash(workspace_dir, script_path)
                deleted_any = True
                script_deleted = True
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Verschieben von {safe_script_name} nach .trash: {exc}")

        stem = Path(safe_script_name).stem
        companion_names = [f"{stem}{suffix}" for suffix in COMPANION_ALL_SUFFIXES] + [
            f"{stem}{ENTRIES_DIR_SUFFIX}"
        ]
        for comp_name in companion_names:
            comp_path = cls._resolve_existing(target_dir, workspace_dir, comp_name)
            if not comp_path.exists():
                continue
            try:
                cls.move_to_trash(workspace_dir, comp_path)
                deleted_any = True
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Verschieben von {comp_path.name} nach .trash: {exc}")

        return deleted_any, script_deleted

    @classmethod
    def _update_renamed_metadata_refs(
        cls,
        target_dir: Path,
        workspace_dir: Path,
        new_stem: str,
        old_name: str,
        new_name: str,
    ) -> None:
        """Update script/HAR filename references inside `.meta.json` and `.har.recipe.json`."""
        meta_file = cls._resolve_existing(target_dir, workspace_dir, f"{new_stem}.meta.json")
        if meta_file.exists():
            try:
                meta_data = json.loads(meta_file.read_text(encoding="utf-8"))
                modified = False
                src_ref = meta_data.get("source_reference")
                if isinstance(src_ref, dict) and src_ref.get("source_har_file") == old_name:
                    src_ref["source_har_file"] = new_name
                    modified = True
                if meta_data.get("target_script_name") == old_name:
                    meta_data["target_script_name"] = new_name
                    modified = True
                if modified:
                    meta_file.write_text(json.dumps(meta_data, indent=2, ensure_ascii=False), encoding="utf-8")
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Aktualisieren der .meta.json: {exc}")

        recipe_file = cls._resolve_existing(target_dir, workspace_dir, f"{new_stem}.har.recipe.json")
        if recipe_file.exists():
            try:
                recipe_data = json.loads(recipe_file.read_text(encoding="utf-8"))
                modified = False
                for key in ("target_script_name", "source_har_file", "source_har_name"):
                    if recipe_data.get(key) == old_name:
                        recipe_data[key] = new_name
                        modified = True
                if modified:
                    recipe_file.write_text(json.dumps(recipe_data, indent=2, ensure_ascii=False), encoding="utf-8")
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Aktualisieren des Rezept-JSON: {exc}")
