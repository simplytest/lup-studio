"""
Physischer Workspace-Klon.

Ein Klon ist ein neuer, eigenstaendiger Workspace-Ordner:
- neue Workspace-UUID und **neue UUIDs fuer alle indexierten Knoten**
  (Ordner und Dateien), Verweise werden neu gebunden,
- **frisches Git** (`init -b main`) – es wird **keine Historie** uebernommen.

Der Modus (`current`/`selected`/`all`) steuert nur, welche Teststaende im
Manifest uebernommen werden.

Nach dem Klonen wird das Manifest im Ziel an die Kopie angepasst.
"""

import shutil
from pathlib import Path
from typing import Any, Dict, List, Optional

from src.backend.services import workspace_manifest_service as manifest_service
from src.backend.services.git_workspace_service import GitWorkspaceService

CLONE_CURRENT = "current"
CLONE_SELECTED = "selected"
CLONE_ALL = "all"


def _expand(path: Any) -> Path:
    import os

    return Path(os.path.expanduser(str(path))).resolve()


def _git(repo_path: Any, args: list, check: bool = False):
    return GitWorkspaceService.run_git(str(repo_path), args, check=check)


def _prepare_target(target_path: Any) -> Path:
    target = _expand(target_path)
    if target.exists() and any(target.iterdir()):
        raise ValueError(f"Zielordner ist nicht leer: {target}")
    target.parent.mkdir(parents=True, exist_ok=True)
    return target


def _copy_tree_without_git(source: Path, target: Path) -> None:
    shutil.copytree(
        source,
        target,
        ignore=shutil.ignore_patterns(".git"),
        dirs_exist_ok=True,
    )


def _select_stands(manifest: Dict[str, Any], mode: str, selected_ids: List[str]) -> List[Dict[str, Any]]:
    stands = list(manifest.get("test_stands") or [])
    active_id = (manifest.get("workspace") or {}).get("active_test_stand_id")

    if mode == CLONE_ALL:
        return stands

    keep_ids = set(selected_ids or [])
    if active_id:
        keep_ids.add(active_id)
    return [s for s in stands if s.get("id") in keep_ids]


def _remap_nodes(manifest: Dict[str, Any]) -> None:
    """Vergibt neue UUIDs fuer Workspace, alle Ordner und alle Dateien und bindet Verweise neu."""
    folder_map: Dict[str, str] = {}
    for folder in manifest.get("folders") or []:
        old_id = folder.get("id")
        if old_id:
            folder_map[str(old_id)] = manifest_service.new_uuid7()

    for folder in manifest.get("folders") or []:
        old_id = folder.get("id")
        old_parent = folder.get("parent_id")
        if old_id:
            folder["id"] = folder_map[str(old_id)]
        if old_parent:
            folder["parent_id"] = folder_map.get(str(old_parent))

    file_map: Dict[str, str] = {}
    for entry in manifest.get("files") or []:
        old_id = entry.get("id")
        if old_id:
            file_map[str(old_id)] = manifest_service.new_uuid7()

    for entry in manifest.get("files") or []:
        old_id = entry.get("id")
        old_folder = entry.get("folder_id")
        old_source = entry.get("source_recording_id")
        if old_id:
            entry["id"] = file_map[str(old_id)]
        if old_folder:
            entry["folder_id"] = folder_map.get(str(old_folder))
        if old_source:
            entry["source_recording_id"] = file_map.get(str(old_source), entry.get("source_recording_id"))

    workspace = manifest.setdefault("workspace", {})
    workspace["id"] = manifest_service.new_uuid7()


class WorkspaceCloneService:
    """Erzeugt physische Arbeitskopien eines Workspace."""

    @classmethod
    def clone(
        cls,
        workspace_path: Any,
        target_path: Any,
        mode: str = CLONE_CURRENT,
        selected_stand_ids: Optional[List[str]] = None,
        new_workspace_name: Optional[str] = None,
        init_history: bool = True,
    ) -> Dict[str, Any]:
        source = _expand(workspace_path)
        if not source.exists():
            raise ValueError(f"Quell-Workspace existiert nicht: {source}")

        if mode not in (CLONE_CURRENT, CLONE_SELECTED, CLONE_ALL):
            raise ValueError(f"Unbekannter Klon-Modus: {mode}")

        target = _prepare_target(target_path)
        source_manifest = manifest_service.load_normalized(source)
        source_id = (source_manifest.get("workspace") or {}).get("id")

        kept_stands = _select_stands(source_manifest, mode, selected_stand_ids or [])

        # Klon = Arbeitskopie: Dateien kopieren, aber frisches Git ohne Historie.
        _copy_tree_without_git(source, target)
        _git(target, ["init", "-b", "main"], check=False)
        _git(target, ["config", "user.name", "luprunner"], check=False)
        _git(target, ["config", "user.email", "studio@luprunner.internal"], check=False)

        cls._rewrite_manifest(
            target=target,
            kept_stands=kept_stands,
            new_workspace_name=new_workspace_name,
            source_id=source_id,
        )

        _git(target, ["add", "-A"], check=False)
        _git(target, ["commit", "-m", "Arbeitskopie initialisieren"], check=False)

        return {
            "target_path": str(target),
            "mode": mode,
            "stands_included": [s.get("id") for s in kept_stands],
            "source_workspace_id": source_id,
        }

    @classmethod
    def _rewrite_manifest(
        cls,
        target: Path,
        kept_stands: List[Dict[str, Any]],
        new_workspace_name: Optional[str],
        source_id: Optional[str],
    ) -> None:
        target_manifest = manifest_service.load_normalized(target)
        _remap_nodes(target_manifest)

        workspace = target_manifest.setdefault("workspace", {})
        if new_workspace_name:
            workspace["name"] = new_workspace_name

        team_stand = dict(target_manifest.get("team_stand") or {})
        team_stand["cloned_from_workspace_id"] = source_id
        if new_workspace_name:
            team_stand["source_label"] = f"Klon von {new_workspace_name}"
        target_manifest["team_stand"] = team_stand

        target_manifest["test_stands"] = kept_stands or []
        active_id = workspace.get("active_test_stand_id")
        if not any(s.get("id") == active_id for s in target_manifest["test_stands"]):
            workspace["active_test_stand_id"] = (
                target_manifest["test_stands"][0].get("id") if target_manifest["test_stands"] else None
            )

        manifest_service.write_manifest(target, target_manifest)
