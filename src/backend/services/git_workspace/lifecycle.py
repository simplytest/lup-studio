"""Workspace lifecycle, folder management, bucket classification, and Git state helpers."""

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from src.backend.services.workspace_manifest_service import normalize_manifest, update_git_state
from src.backend.services.git_workspace.git_utils import (
    GITIGNORE_TEMPLATE,
    JMETER_STARTER_TEMPLATE,
    K6_STARTER_TEMPLATE,
    README_TEMPLATE,
    commit_all_changes,
    init_git_repo,
    resolve_contained_path,
    resolve_workspace_path,
)


class WorkspaceLifecycleMixin:
    """Manage project workspace initialization, renaming, deletion, and folder CRUD."""

    @classmethod
    def current_git_state(cls, workspace_path: Path) -> Tuple[Optional[str], Optional[str]]:
        """Read `(branch, commit_sha)` from the workspace repo, or `(None, None)` without Git."""
        if not (workspace_path / ".git").exists():
            return None, None
        try:
            branch = cls.run_git(
                str(workspace_path), ["rev-parse", "--abbrev-ref", "HEAD"], check=False
            ).stdout.strip() or None
            head = cls.run_git(
                str(workspace_path), ["rev-parse", "HEAD"], check=False
            ).stdout.strip() or None
            return branch, head
        except Exception:
            return None, None

    @classmethod
    def classify_storage_bucket(
        cls,
        file_name: str,
        script_options: Optional[Dict[str, Any]] = None,
        has_raw_har: bool = False,
    ) -> str:
        """Map a workspace artifact to its standard top-level storage bucket."""
        lower_name = (file_name or "").lower()
        opts = script_options or {}

        if lower_name.endswith(".har") or has_raw_har:
            return "recordings"
        if opts.get("file_type") == "flow" or opts.get("entity_type") == "flow":
            return "flows"
        if lower_name.endswith(".requests.json") or opts.get("file_type") == "request_collection":
            return "requests"
        if lower_name.endswith((".js", ".ts", ".jmx", ".py")):
            return "scripts"
        return "scripts"

    @classmethod
    def ensure_workspace_structure(cls, local_disk_path: str) -> bool:
        """Ensure all standard top-level directories exist with `.gitkeep` placeholders."""
        if not local_disk_path:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        workspace_dir.mkdir(parents=True, exist_ok=True)
        for folder_name in cls.get_standard_workspace_folders():
            folder_path = workspace_dir / folder_name
            folder_path.mkdir(parents=True, exist_ok=True)
            gitkeep = folder_path / ".gitkeep"
            if not gitkeep.exists() and not any(folder_path.iterdir()):
                gitkeep.touch()
        return True

    @classmethod
    def build_workspace_manifest(
        cls,
        project_name: str,
        default_engine: str,
        workspace_id: Optional[str] = None,
        folders: Optional[List[Dict[str, Any]]] = None,
        files: Optional[List[Dict[str, Any]]] = None,
        existing_manifest: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Construct a normalized Schema 4.0 `workspace.json` dictionary."""
        manifest = normalize_manifest(
            existing_manifest or {},
            workspace_id=workspace_id,
            workspace_name=project_name,
            default_engine=default_engine,
        )
        manifest["folders"] = folders if folders is not None else manifest.get("folders") or []
        manifest["files"] = files if files is not None else manifest.get("files") or []
        return manifest

    @classmethod
    def ensure_standard_folders_in_db(cls, db: Any, project_id: Any) -> Dict[str, Any]:
        """Ensure every standard top-level workspace folder exists as a DB row."""
        from src.backend.db.repositories.script_repo import ScriptRepository

        s_repo = ScriptRepository(db)
        existing_folders = s_repo.list_folders(project_id)
        standard_folders = cls.get_standard_workspace_folders()
        root_folders = {
            folder.name: folder
            for folder in existing_folders
            if getattr(folder, "parent_id", None) is None and folder.name in standard_folders
        }
        for folder_name in standard_folders:
            if folder_name not in root_folders:
                root_folders[folder_name] = s_repo.create_folder(project_id, folder_name, None)
        return root_folders

    @classmethod
    def resolve_target_folder_id(
        cls,
        db: Any,
        project_id: Any,
        file_name: str,
        requested_folder_id: Any = None,
        script_options: Optional[Dict[str, Any]] = None,
        has_raw_har: bool = False,
    ) -> Any:
        """Return `requested_folder_id` or resolve the standard bucket folder ID in DB."""
        if requested_folder_id is not None:
            return requested_folder_id
        folder_map = cls.ensure_standard_folders_in_db(db, project_id)
        target_bucket = cls.classify_storage_bucket(
            file_name, script_options=script_options, has_raw_har=has_raw_har
        )
        target_folder = folder_map.get(target_bucket)
        return getattr(target_folder, "id", None)

    @classmethod
    def initialize_project_workspace(
        cls,
        base_workspace_path: str,
        project_name: str,
        engine_type: str = "k6",
        description: str = "",
    ) -> Tuple[Path, str, str]:
        """Create a new Git-backed workspace directory with starter script and manifest."""
        expanded_base = resolve_workspace_path(base_workspace_path)
        safe_name = cls.sanitize_folder_name(project_name)
        project_dir = cls._allocate_unique_dir(expanded_base, safe_name)
        project_dir.mkdir(parents=True, exist_ok=True)

        init_git_repo(project_dir, log_errors=True)

        (project_dir / ".gitignore").write_text(GITIGNORE_TEMPLATE, encoding="utf-8")
        (project_dir / "README.md").write_text(
            README_TEMPLATE.format(
                project_name=project_name,
                engine_type=engine_type,
                description=description or "",
            ),
            encoding="utf-8",
        )
        cls.ensure_workspace_structure(str(project_dir))

        if engine_type == "jmeter":
            script_name = "test_plan.jmx"
            script_content = JMETER_STARTER_TEMPLATE
        else:
            script_name = "main.js"
            script_content = K6_STARTER_TEMPLATE

        (project_dir / "scripts" / script_name).write_text(script_content, encoding="utf-8")

        initial_folders = [
            {"id": None, "name": folder_name, "parent_id": None}
            for folder_name in cls.get_standard_workspace_folders()
        ]
        initial_files = [
            {
                "id": None,
                "name": script_name,
                "folder_id": None,
                "display_name": script_name,
                "type": "script",
                "script_type": engine_type,
                "content_hash": cls.sha256_of_bytes(script_content.encode("utf-8")),
            }
        ]
        initial_manifest = cls.build_workspace_manifest(
            project_name=project_name,
            default_engine=engine_type,
            folders=initial_folders,
            files=initial_files,
        )
        manifest_path = project_dir / "workspace.json"
        manifest_path.write_text(json.dumps(initial_manifest, indent=2, ensure_ascii=False), encoding="utf-8")

        try:
            subprocess.run(["git", "add", "--", "."], cwd=str(project_dir), check=True, capture_output=True)
            subprocess.run(
                ["git", "commit", "-m", f"Initial commit: luprunner Project '{project_name}'"],
                cwd=str(project_dir),
                check=True,
                capture_output=True,
            )
        except Exception as exc:
            print(f"[GitWorkspaceService] Warnung: Initialer Git Commit fehlgeschlagen: {exc}")

        branch, head = cls.current_git_state(project_dir)
        update_git_state(initial_manifest, branch=branch, commit_sha=head)
        manifest_path.write_text(json.dumps(initial_manifest, indent=2, ensure_ascii=False), encoding="utf-8")

        return project_dir, script_name, script_content

    @classmethod
    def rename_project_workspace(
        cls,
        current_disk_path: str,
        new_project_name: str,
        description: str = "",
    ) -> Optional[Path]:
        """Rename the physical workspace folder, update `workspace.json`, and commit."""
        if not current_disk_path or not new_project_name:
            return None

        old_dir = resolve_workspace_path(current_disk_path)
        if not old_dir.exists():
            return None

        parent_dir = old_dir.parent
        new_folder_name = cls.sanitize_folder_name(new_project_name)
        new_dir = parent_dir / new_folder_name

        if new_dir.exists() and new_dir != old_dir:
            new_dir = cls._allocate_unique_dir(parent_dir, new_folder_name)

        if new_dir != old_dir:
            try:
                old_dir.rename(new_dir)
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Umbenennen des Projektordners: {exc}")
                return old_dir

        manifest_file = new_dir / "workspace.json"
        if manifest_file.exists():
            try:
                manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
                workspace_meta = dict(manifest.get("workspace") or {})
                workspace_meta["name"] = new_project_name
                manifest["workspace"] = workspace_meta
                manifest_file.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
            except Exception as exc:
                print(f"[GitWorkspaceService] Fehler beim Aktualisieren von workspace.json: {exc}")

        commit_all_changes(new_dir, f"Rename project to '{new_project_name}'")
        return new_dir

    @classmethod
    def delete_project_workspace(cls, local_disk_path: str) -> bool:
        """Delete a project's physical directory tree from disk."""
        if not local_disk_path:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        if not workspace_dir.exists() or not workspace_dir.is_dir():
            return False
        try:
            shutil.rmtree(workspace_dir)
            return True
        except Exception as exc:
            print(f"[GitWorkspaceService] Fehler beim Löschen des Projektverzeichnisses: {exc}")
            return False

    @classmethod
    def create_folder(cls, local_disk_path: str, folder_name: str) -> bool:
        """Create a physical subfolder with `.gitkeep` and commit it in Git."""
        if not local_disk_path or not folder_name:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        folder_dir = resolve_contained_path(workspace_dir, folder_name)
        if not workspace_dir.exists():
            return False

        folder_dir.mkdir(parents=True, exist_ok=True)
        gitkeep = folder_dir / ".gitkeep"
        if not gitkeep.exists():
            gitkeep.touch()

        try:
            subprocess.run(["git", "add", "--", folder_name], cwd=str(workspace_dir), check=True, capture_output=True)
            subprocess.run(
                ["git", "commit", "-m", f"Create folder {folder_name}"],
                cwd=str(workspace_dir),
                check=True,
                capture_output=True,
            )
            return True
        except Exception as exc:
            print(f"[GitWorkspaceService] Git commit notice: {exc}")
            return True

    @classmethod
    def rename_folder(cls, local_disk_path: str, old_name: str, new_name: str) -> bool:
        """Rename a physical subfolder inside the workspace and commit in Git."""
        if not local_disk_path or not old_name or not new_name or old_name == new_name:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        old_dir = resolve_contained_path(workspace_dir, old_name)
        new_dir = resolve_contained_path(workspace_dir, new_name)
        if not workspace_dir.exists():
            return False

        if not old_dir.exists():
            return False

        try:
            old_dir.rename(new_dir)
            subprocess.run(["git", "add", "-A"], cwd=str(workspace_dir), check=True, capture_output=True)
            subprocess.run(
                ["git", "commit", "-m", f"Rename folder {old_name} to {new_name}"],
                cwd=str(workspace_dir),
                check=True,
                capture_output=True,
            )
            return True
        except Exception as exc:
            print(f"[GitWorkspaceService] Fehler beim Umbenennen von Ordner {old_name}: {exc}")
            return False

    @classmethod
    def delete_folder(cls, local_disk_path: str, folder_name: str) -> bool:
        """Move a physical subfolder reversibly into `.trash/` and commit in Git."""
        if not local_disk_path or not folder_name:
            return False
        workspace_dir = resolve_workspace_path(local_disk_path)
        folder_dir = resolve_contained_path(workspace_dir, folder_name)
        if not workspace_dir.exists():
            return False

        if not folder_dir.exists():
            return False

        try:
            cls.move_to_trash(workspace_dir, folder_dir, entry_kind="directory")
            subprocess.run(["git", "add", "-A"], cwd=str(workspace_dir), check=True, capture_output=True)
            subprocess.run(
                ["git", "commit", "-m", f"Delete folder {folder_name}"],
                cwd=str(workspace_dir),
                check=True,
                capture_output=True,
            )
            return True
        except Exception as exc:
            print(f"[GitWorkspaceService] Fehler beim Verschieben von Ordner {folder_name} nach .trash: {exc}")
            return False

    @staticmethod
    def _allocate_unique_dir(parent_dir: Path, base_name: str) -> Path:
        """Find a non-existent directory path by appending a numeric counter on collision."""
        candidate = parent_dir / base_name
        counter = 1
        while candidate.exists():
            candidate = parent_dir / f"{base_name}_{counter}"
            counter += 1
        return candidate
