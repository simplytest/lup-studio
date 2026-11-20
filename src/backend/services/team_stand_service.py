"""
Team-Stand-Verwaltung.

Der Team-Stand ist die gemeinsame fachliche Quelle eines Workspaces. Aktuell
liegt er lokal (`mode = local`); spaeter kann er auf einen zentralen Server
(`mode = server`) zeigen. Die Anwendung kennt nur den Team-Stand und muss nicht
wissen, ob die Quelle lokal oder remote ist.
"""

from typing import Any, Dict, Optional

from src.backend.services import workspace_manifest_service as manifest_service
from src.backend.services.git_workspace_service import GitWorkspaceService


def _git(repo_path: Any, args: list, check: bool = True):
    return GitWorkspaceService.run_git(str(repo_path), args, check=check)


class TeamStandService:
    """Konfiguration und Abgleich des Team-Stands."""

    @classmethod
    def get_team_stand(cls, manifest: Dict[str, Any]) -> Dict[str, Any]:
        return dict(manifest.get("team_stand") or {})

    @classmethod
    def configure(
        cls,
        workspace_path: Any,
        mode: str = "local",
        source_label: Optional[str] = None,
        source_location: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Setzt die Team-Stand-Quelle im Manifest."""
        manifest = manifest_service.load_normalized(workspace_path)
        team_stand = dict(manifest.get("team_stand") or {})
        team_stand["mode"] = mode
        if source_label is not None:
            team_stand["source_label"] = source_label
        if source_location is not None:
            team_stand["source_location"] = source_location
        manifest["team_stand"] = team_stand
        manifest_service.write_manifest(workspace_path, manifest)
        return team_stand

    @classmethod
    def publish_changes(
        cls,
        workspace_path: Any,
        commit_message: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Sichert offene Aenderungen und veroeffentlicht sie im Team-Stand."""
        manifest = manifest_service.load_normalized(workspace_path)
        team_stand = dict(manifest.get("team_stand") or {})

        _git(workspace_path, ["add", "-A"], check=False)
        status = _git(workspace_path, ["status", "--porcelain"], check=False)
        if status.stdout.strip():
            _git(workspace_path, ["commit", "-m", commit_message or "Zwischenstand veroeffentlichen"], check=False)

        head = _git(workspace_path, ["rev-parse", "HEAD"], check=False).stdout.strip()

        pushed = False
        if team_stand.get("mode") == "server":
            push_res = _git(workspace_path, ["push"], check=False)
            pushed = push_res.returncode == 0

        return {
            "commit": head,
            "pushed": pushed,
            "team_stand": team_stand,
        }

    @classmethod
    def update_from_team_stand(cls, workspace_path: Any) -> Dict[str, Any]:
        """Aktualisiert die Arbeitskopie aus dem Team-Stand (fetch + pull)."""
        manifest = manifest_service.load_normalized(workspace_path)
        team_stand = dict(manifest.get("team_stand") or {})

        if team_stand.get("mode") != "server":
            return {"updated": False, "reason": "Team-Stand ist lokal.", "team_stand": team_stand}

        _git(workspace_path, ["fetch", "--all"], check=False)
        pull_res = _git(workspace_path, ["pull", "--ff-only"], check=False)
        return {
            "updated": pull_res.returncode == 0,
            "detail": pull_res.stdout.strip() or pull_res.stderr.strip(),
            "team_stand": team_stand,
        }
