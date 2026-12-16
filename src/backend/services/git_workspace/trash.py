"""Reversible workspace trash operations under `.trash/`."""

import json
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from src.backend.services.har_service import ENTRIES_DIR_SUFFIX
from src.backend.services.git_workspace.git_utils import (
    COMPANION_SIDECAR_SUFFIXES,
    TRASH_DIR_NAME,
    TRASH_ENTRIES_DIR_NAME,
)

_PRIMARY_SCRIPT_EXTENSIONS = (".js", ".jmx", ".py", ".ts")


class WorkspaceTrashMixin:
    """Manage reversible deletion, listing, restoration, and purging in `.trash/`."""

    @classmethod
    def trash_dir(cls, workspace_path: Path) -> Path:
        """Return the `.trash/` directory path for a workspace (may not exist yet)."""
        return workspace_path / TRASH_DIR_NAME

    @classmethod
    def move_to_trash(
        cls,
        workspace_path: Path,
        target: Path,
        entry_kind: Optional[str] = None,
    ) -> Optional[Path]:
        """Move a file or directory into `.trash/` while preserving its relative layout."""
        if not target.exists():
            return None

        trash_root = cls.trash_dir(workspace_path)
        trash_root.mkdir(parents=True, exist_ok=True)
        try:
            rel = target.resolve().relative_to(workspace_path.resolve())
        except ValueError:
            rel = Path(target.name)

        destination = trash_root / rel
        destination.parent.mkdir(parents=True, exist_ok=True)
        if destination.exists():
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S") or "dup"
            destination = destination.with_name(f"{destination.name}.{stamp}")

        metadata_path = None
        if entry_kind == "directory" and target.is_dir():
            metadata_path = cls._write_directory_trash_metadata(trash_root, destination, rel)

        try:
            shutil.move(str(target), str(destination))
        except OSError:
            if metadata_path:
                metadata_path.unlink(missing_ok=True)
            raise
        return destination

    @classmethod
    def list_trash_entries(cls, workspace_path: Path) -> List[Dict[str, Any]]:
        """List trashed artifacts grouped with their companion sidecars and directories."""
        workspace = Path(workspace_path).expanduser().resolve()
        trash_root = cls.trash_dir(workspace)
        if not trash_root.is_dir():
            return []

        metadata_root = trash_root / TRASH_ENTRIES_DIR_NAME
        entries, registered_directories = cls._collect_directory_trash_entries(
            workspace, trash_root, metadata_root
        )
        file_entries = cls._collect_file_trash_entries(
            trash_root, metadata_root, registered_directories
        )
        entries.extend(file_entries)
        return sorted(entries, key=lambda item: item["modified_at"], reverse=True)

    @classmethod
    def restore_trash_entry(cls, workspace_path: Path, entry_id: str) -> Dict[str, Any]:
        """Restore a trashed entry and its companions conflict-free to original paths."""
        workspace = Path(workspace_path).expanduser().resolve()
        trash_root = cls.trash_dir(workspace).resolve()
        entry = cls._find_trash_entry(workspace, entry_id)

        sources, destinations = cls._resolve_restore_pairs(workspace, trash_root, entry)
        if not sources:
            raise FileNotFoundError("Papierkorb-Eintrag ist nicht mehr vorhanden.")

        moved = cls._move_paths_atomically(sources, destinations)
        cls._unlink_metadata_file(entry.get("metadata_path"))
        cls._cleanup_empty_trash_dirs(trash_root)
        cls._commit_trash_action(workspace, f"Restore workspace artifact {entry['name']}")

        return {
            "name": entry["name"],
            "original_path": entry["original_path"],
            "restored_count": len(moved),
        }

    @classmethod
    def purge_trash_entry(cls, workspace_path: Path, entry_id: str) -> Dict[str, Any]:
        """Permanently delete a trashed entry and all its associated companions."""
        workspace = Path(workspace_path).expanduser().resolve()
        trash_root = cls.trash_dir(workspace).resolve()
        entry = cls._find_trash_entry(workspace, entry_id)

        removed = 0
        for relative in entry.get("related_paths", []):
            target = (trash_root / relative).resolve()
            try:
                target.relative_to(trash_root)
            except ValueError as exc:
                raise ValueError("Ungültiger Papierkorb-Pfad.") from exc
            if not target.exists():
                continue
            if target.is_dir():
                shutil.rmtree(target, ignore_errors=True)
            else:
                target.unlink(missing_ok=True)
            removed += 1

        cls._unlink_metadata_file(entry.get("metadata_path"))
        cls._cleanup_empty_trash_dirs(trash_root)
        cls._commit_trash_action(workspace, f"Purge workspace artifact {entry['name']}")

        return {
            "name": entry["name"],
            "original_path": entry["original_path"],
            "removed_count": removed,
        }

    @staticmethod
    def _write_directory_trash_metadata(
        trash_root: Path, destination: Path, original_rel: Path
    ) -> Path:
        """Persist directory restore metadata inside `.trash/.entries/`."""
        metadata_root = trash_root / TRASH_ENTRIES_DIR_NAME
        metadata_root.mkdir(parents=True, exist_ok=True)
        metadata_path = metadata_root / f"{uuid.uuid4()}.json"
        metadata = {
            "kind": "directory",
            "trash_path": destination.relative_to(trash_root).as_posix(),
            "original_path": original_rel.as_posix(),
        }
        metadata_path.write_text(json.dumps(metadata, ensure_ascii=True), encoding="utf-8")
        return metadata_path

    @staticmethod
    def _collect_directory_trash_entries(
        workspace: Path, trash_root: Path, metadata_root: Path
    ) -> Tuple[List[Dict[str, Any]], List[Path]]:
        """Load registered trashed directories from `.trash/.entries/*.json`."""
        entries: List[Dict[str, Any]] = []
        registered_directories: List[Path] = []
        if not metadata_root.is_dir():
            return entries, registered_directories

        for metadata_path in sorted(metadata_root.glob("*.json")):
            try:
                metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
                trash_relative = Path(metadata["trash_path"])
                original_relative = Path(metadata["original_path"])
                source = (trash_root / trash_relative).resolve()
                destination = (workspace / original_relative).resolve()
                source.relative_to(trash_root)
                destination.relative_to(workspace)
                if metadata.get("kind") != "directory" or not source.is_dir():
                    continue
            except (KeyError, OSError, TypeError, ValueError, json.JSONDecodeError):
                continue

            registered_directories.append(source)
            entries.append({
                "id": f"directory:{metadata_path.stem}",
                "name": original_relative.name or str(original_relative),
                "original_path": original_relative.as_posix(),
                "kind": "directory",
                "related_paths": [trash_relative.as_posix()],
                "restore_paths": [original_relative.as_posix()],
                "metadata_path": metadata_path,
                "modified_at": source.stat().st_mtime,
            })

        return entries, registered_directories

    @classmethod
    def _collect_file_trash_entries(
        cls,
        trash_root: Path,
        metadata_root: Path,
        registered_directories: List[Path],
    ) -> List[Dict[str, Any]]:
        """Group trashed files with their companion sidecars and recover orphaned sidecars."""
        def belongs_to_registered_dir(path: Path) -> bool:
            return any(
                path == directory or directory in path.parents
                for directory in registered_directories
            )

        files = sorted(
            path for path in trash_root.rglob("*")
            if path.is_file()
            and metadata_root not in path.parents
            and not belongs_to_registered_dir(path)
        )
        file_set = set(files)
        paired_har = {
            path for path in files
            if path.suffix.lower() == ".har"
            and any(path.with_suffix(ext) in file_set for ext in _PRIMARY_SCRIPT_EXTENSIONS)
        }
        companions = {
            path for path in files
            if path.name.endswith(COMPANION_SIDECAR_SUFFIXES) or path in paired_har
        }

        entries: List[Dict[str, Any]] = []
        consumed = set()

        for path in files:
            if path in companions or path in consumed:
                continue

            stem = path.stem
            related = cls._gather_related_trash_paths(path, stem, file_set, consumed)
            consumed.update(item for item in related if item.is_file() or item.is_dir())
            rel_paths = [item.relative_to(trash_root).as_posix() for item in related]
            entries.append({
                "id": path.relative_to(trash_root).as_posix(),
                "name": cls._read_trash_display_name(path, stem),
                "original_path": path.relative_to(trash_root).as_posix(),
                "kind": "file",
                "related_paths": rel_paths,
                "restore_paths": list(rel_paths),
                "modified_at": path.stat().st_mtime,
            })

        # Orphaned sidecars remain recoverable even if their primary file was removed earlier.
        for path in files:
            if path in consumed:
                continue
            rel_posix = path.relative_to(trash_root).as_posix()
            entries.append({
                "id": rel_posix,
                "name": path.name,
                "original_path": rel_posix,
                "kind": "file",
                "related_paths": [rel_posix],
                "restore_paths": [rel_posix],
                "modified_at": path.stat().st_mtime,
            })

        return entries

    @staticmethod
    def _gather_related_trash_paths(
        primary: Path, stem: str, file_set: set, consumed: set
    ) -> List[Path]:
        """Collect all unconsumed companion files and entries directories for a primary file."""
        related = [primary]
        for suffix in (*COMPANION_SIDECAR_SUFFIXES, ".har"):
            candidate = primary.parent / f"{stem}{suffix}"
            if candidate in file_set and candidate not in consumed and candidate not in related:
                related.append(candidate)
        entries_dir = primary.parent / f"{stem}{ENTRIES_DIR_SUFFIX}"
        if entries_dir.is_dir():
            related.append(entries_dir)
        return related

    @staticmethod
    def _read_trash_display_name(primary: Path, stem: str) -> str:
        """Read `display_name` from a sibling `.meta.json` if present."""
        meta_file = primary.parent / f"{stem}.meta.json"
        if not meta_file.is_file():
            return primary.name
        try:
            metadata = json.loads(meta_file.read_text(encoding="utf-8"))
            if isinstance(metadata, dict) and metadata.get("display_name"):
                return metadata["display_name"]
        except (OSError, json.JSONDecodeError):
            pass
        return primary.name

    @classmethod
    def _find_trash_entry(cls, workspace: Path, entry_id: str) -> Dict[str, Any]:
        """Locate a trash entry by ID or raise FileNotFoundError."""
        entry = next(
            (item for item in cls.list_trash_entries(workspace) if item["id"] == entry_id),
            None,
        )
        if not entry:
            raise FileNotFoundError("Papierkorb-Eintrag wurde nicht gefunden.")
        return entry

    @staticmethod
    def _resolve_restore_pairs(
        workspace: Path, trash_root: Path, entry: Dict[str, Any]
    ) -> Tuple[List[Path], List[Path]]:
        """Validate source/destination paths and check for collisions prior to restore."""
        sources: List[Path] = []
        destinations: List[Path] = []
        restore_paths = entry.get("restore_paths", entry["related_paths"])
        for relative, restore_relative in zip(entry["related_paths"], restore_paths):
            source = (trash_root / relative).resolve()
            destination = (workspace / restore_relative).resolve()
            try:
                source.relative_to(trash_root)
                destination.relative_to(workspace)
            except ValueError as exc:
                raise ValueError("Ungültiger Papierkorb-Pfad.") from exc
            if not source.exists():
                continue
            if destination.exists():
                raise FileExistsError(
                    f"Am ursprünglichen Ort existiert bereits '{restore_relative}'."
                )
            sources.append(source)
            destinations.append(destination)
        return sources, destinations

    @staticmethod
    def _move_paths_atomically(
        sources: List[Path], destinations: List[Path]
    ) -> List[Tuple[Path, Path]]:
        """Move all paths to destinations, rolling back already-moved entries on OSError."""
        moved: List[Tuple[Path, Path]] = []
        try:
            for source, destination in zip(sources, destinations):
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(source), str(destination))
                moved.append((source, destination))
        except OSError:
            for source, destination in reversed(moved):
                source.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(destination), str(source))
            raise
        return moved

    @staticmethod
    def _unlink_metadata_file(metadata_path: Any) -> None:
        """Remove a directory trash metadata file if present."""
        if not metadata_path:
            return
        try:
            Path(metadata_path).unlink(missing_ok=True)
        except OSError:
            pass

    @staticmethod
    def _cleanup_empty_trash_dirs(trash_root: Path) -> None:
        """Prune empty subdirectories under `.trash/` while preserving the trash root."""
        for directory in sorted(trash_root.rglob("*"), key=lambda item: len(item.parts), reverse=True):
            if directory.is_dir():
                try:
                    directory.rmdir()
                except OSError:
                    pass

    @classmethod
    def _commit_trash_action(cls, workspace: Path, message: str) -> None:
        """Record a trash restore/purge in Git when the workspace is a Git repository."""
        if not (workspace / ".git").exists():
            return
        try:
            cls.run_git(str(workspace), ["add", "-A"], check=False)
            cls.run_git(str(workspace), ["commit", "-m", message], check=False)
        except Exception:
            pass
