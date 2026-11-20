"""
Fachliche Teststand-Verwaltung.

Ein Teststand ist die fachliche Sicht auf einen SUT-Stand. Intern wird er als
Git-Branch (`release/<version>`) abgebildet. Ein fixierter Stand (Referenzstand)
erhaelt zusaetzlich einen Baseline-Tag (`baseline/<version>`) und wird read-only.

Alle Methoden arbeiten auf einem physischen Workspace-Ordner und sind frei von
HTTP-/DB-Abhaengigkeiten.
"""

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from src.backend.services import workspace_manifest_service as manifest_service
from src.backend.services.git_workspace_service import GitWorkspaceService

WORKING = "working"
REFERENCE = "reference"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _git(repo_path: Any, args: list, check: bool = True):
    return GitWorkspaceService.run_git(str(repo_path), args, check=check)


def _current_branch(repo_path: Any) -> Optional[str]:
    res = _git(repo_path, ["branch", "--show-current"], check=False)
    branch = res.stdout.strip()
    return branch or None


def _head_commit(repo_path: Any) -> Optional[str]:
    res = _git(repo_path, ["rev-parse", "HEAD"], check=False)
    return res.stdout.strip() or None


def _has_pending_changes(repo_path: Any) -> bool:
    res = _git(repo_path, ["status", "--porcelain"], check=False)
    return bool(res.stdout.strip())


def _branch_exists(repo_path: Any, branch: str) -> bool:
    res = _git(repo_path, ["rev-parse", "--verify", "--quiet", f"refs/heads/{branch}"], check=False)
    return res.returncode == 0


def _tag_exists(repo_path: Any, tag: str) -> bool:
    res = _git(repo_path, ["rev-parse", "--verify", "--quiet", f"refs/tags/{tag}"], check=False)
    return res.returncode == 0


def _commit_pending(repo_path: Any, message: str) -> None:
    """Sichert offene Aenderungen als Zwischenstand (fachlicher Commit)."""
    if not _has_pending_changes(repo_path):
        return
    _git(repo_path, ["add", "-A"], check=False)
    _git(repo_path, ["commit", "-m", message], check=False)


def _stand_ref(stand: Dict[str, Any]) -> Optional[str]:
    """Liefert die Git-Referenz, die einen Teststand repraesentiert."""
    return stand.get("baseline_ref") or stand.get("branch_ref")


class TestStandService:
    """Aktionen rund um Teststaende und Referenzstaende."""

    @classmethod
    def build_overview(
        cls,
        workspace_path: Any,
        workspace_id: Optional[str] = None,
        workspace_name: Optional[str] = None,
        default_engine: Optional[str] = None,
    ) -> Dict[str, Any]:
        manifest = manifest_service.load_normalized(
            workspace_path,
            workspace_id=workspace_id,
            workspace_name=workspace_name,
            default_engine=default_engine,
        )
        active = manifest_service.get_active_test_stand(manifest)
        return {
            "manifest": manifest,
            "active_test_stand": active,
            "current_branch": _current_branch(workspace_path),
            "has_unsaved_changes": _has_pending_changes(workspace_path),
        }

    @classmethod
    def list_stands(cls, workspace_path: Any) -> list:
        manifest = manifest_service.load_normalized(workspace_path)
        return list(manifest.get("test_stands") or [])

    @classmethod
    def create_stand(
        cls,
        workspace_path: Any,
        display_name: str,
        sut_version: Optional[str] = None,
        derived_from: Optional[str] = None,
    ) -> Dict[str, Any]:
        manifest = manifest_service.load_normalized(workspace_path)
        derived = manifest_service.find_test_stand(manifest, derived_from) or manifest_service.get_active_test_stand(manifest)

        stand_id = manifest_service.slugify(display_name, "stand")
        existing_ids = {s.get("id") for s in manifest.get("test_stands") or []}
        base_id, counter = stand_id, 1
        while stand_id in existing_ids:
            counter += 1
            stand_id = f"{base_id}-{counter}"

        version_slug = manifest_service.slugify(sut_version or stand_id, "stand")
        branch_ref = f"release/{version_slug}"

        if _branch_exists(workspace_path, branch_ref):
            _git(workspace_path, ["checkout", branch_ref], check=False)
        else:
            _git(workspace_path, ["checkout", "-b", branch_ref], check=False)

        stand = {
            "id": stand_id,
            "display_name": display_name,
            "sut_version": sut_version,
            "kind": WORKING,
            "branch_ref": branch_ref,
            "baseline_ref": None,
            "derived_from": (derived or {}).get("id"),
            "frozen_at": None,
        }
        manifest_service.upsert_test_stand(manifest, stand)
        manifest_service.set_active_test_stand(manifest, stand_id)
        manifest_service.write_manifest(workspace_path, manifest)
        return stand

    @classmethod
    def activate_stand(
        cls,
        workspace_path: Any,
        stand_id: str,
        save_pending: bool = False,
        commit_message: Optional[str] = None,
    ) -> Dict[str, Any]:
        manifest = manifest_service.load_normalized(workspace_path)
        stand = manifest_service.find_test_stand(manifest, stand_id)
        if not stand:
            raise ValueError(f"Teststand '{stand_id}' nicht gefunden.")

        if save_pending:
            _commit_pending(workspace_path, commit_message or f"Zwischenstand: {stand.get('display_name')}")

        branch_ref = stand.get("branch_ref")
        if branch_ref and _branch_exists(workspace_path, branch_ref):
            _git(workspace_path, ["checkout", branch_ref], check=False)

        manifest_service.set_active_test_stand(manifest, stand_id)
        manifest_service.write_manifest(workspace_path, manifest)
        return stand

    @classmethod
    def freeze_stand(
        cls,
        workspace_path: Any,
        stand_id: str,
        save_pending: bool = True,
        commit_message: Optional[str] = None,
    ) -> Dict[str, Any]:
        manifest = manifest_service.load_normalized(workspace_path)
        stand = manifest_service.find_test_stand(manifest, stand_id)
        if not stand:
            raise ValueError(f"Teststand '{stand_id}' nicht gefunden.")

        if save_pending:
            _commit_pending(workspace_path, commit_message or f"Referenzstand fixieren: {stand.get('display_name')}")

        version_slug = manifest_service.slugify(stand.get("sut_version") or stand.get("id"), "stand")
        baseline_ref = stand.get("baseline_ref") or f"baseline/{version_slug}"
        if not _tag_exists(workspace_path, baseline_ref):
            _git(workspace_path, ["tag", "-a", baseline_ref, "-m", f"Referenzstand: {stand.get('display_name')}"], check=False)

        stand["kind"] = REFERENCE
        stand["baseline_ref"] = baseline_ref
        stand["frozen_at"] = _now_iso()

        manifest_service.upsert_test_stand(manifest, stand)
        manifest_service.write_manifest(workspace_path, manifest)
        return stand

    @classmethod
    def compare_stands(
        cls,
        workspace_path: Any,
        base_stand_id: str,
        target_stand_id: str,
    ) -> Dict[str, Any]:
        manifest = manifest_service.load_normalized(workspace_path)
        base = manifest_service.find_test_stand(manifest, base_stand_id)
        target = manifest_service.find_test_stand(manifest, target_stand_id)
        if not base or not target:
            raise ValueError("Vergleich nicht moeglich: einer der Teststaende existiert nicht.")

        base_ref = _stand_ref(base)
        target_ref = _stand_ref(target)
        if not base_ref or not target_ref:
            raise ValueError("Vergleich nicht moeglich: Git-Referenz fehlt.")

        diff_res = _git(workspace_path, ["diff", f"{base_ref}..{target_ref}"], check=False)
        stat_res = _git(workspace_path, ["diff", "--stat", f"{base_ref}..{target_ref}"], check=False)
        return {
            "base_stand_id": base_stand_id,
            "target_stand_id": target_stand_id,
            "base_ref": base_ref,
            "target_ref": target_ref,
            "diff": diff_res.stdout,
            "stat": stat_res.stdout,
        }

    @classmethod
    def current_git_state(cls, workspace_path: Any) -> Dict[str, Any]:
        """Interne Git-Sicht, nur fuer Expertenmodus/Diagnose."""
        return {
            "branch": _current_branch(workspace_path),
            "head": _head_commit(workspace_path),
            "has_pending_changes": _has_pending_changes(workspace_path),
            "is_git_repo": (Path(workspace_path) / ".git").exists(),
        }
