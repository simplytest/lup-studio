"""
Portable-/Mehrrechner-Sync (Workspace-Architektur §11).

Ist da `portable`-Flag im Manifest gesetzt, spiegelt der Workspace seinen Stand
in einen **nutzereigenen Git-Branch** `homeoffice/<user>/<workspace>`. Die
Remote-Quelle ist die bestehende **Team-Stand-Quelle** (`team_stand.source_location`
mit `mode = server`) – es wird kein neues Remote-Feld eingefuehrt.

Fachliche Leitlinien:
- **Offline-tolerant:** Ist die Remote nicht erreichbar, wird nur ein Hinweis
  zurueckgegeben; es findet **kein** Auto-Merge statt.
- **Kein stilles Ueberschreiben:** Bei divergierendem Verlauf wird gemeldet,
  nicht automatisch zusammengefuehrt.
- Dieser Service kennt keine DB; die Aufrufer (Router) reichen Projekt-/Nutzer-
  Daten hinein.
"""

from pathlib import Path
from typing import Any, Dict, List, Optional

from src.backend.services import workspace_manifest_service as manifest_service
from src.backend.services.git_workspace_service import GitWorkspaceService

# Timeout (Sekunden) fuer netznahe Git-Aufrufe -> schnelle Offline-Erkennung.
REMOTE_TIMEOUT = 8.0
BRANCH_PREFIX = "homeoffice"


def _git(repo_path: Any, args: list, check: bool = False, timeout: Optional[float] = None):
    return GitWorkspaceService.run_git(str(repo_path), args, check=check, timeout=timeout)


def _current_branch(repo_path: Any) -> Optional[str]:
    return _git(repo_path, ["branch", "--show-current"]).stdout.strip() or None


class PortableSyncService:
    """Steuert das `portable`-Flag und den Mehrrechner-Abgleich."""

    # ------------------------------------------------------------------ #
    # Benennung & Status                                                 #
    # ------------------------------------------------------------------ #

    @staticmethod
    def user_branch(user_name: str, workspace_name: str) -> str:
        """Nutzereigener Branch `homeoffice/<user>/<workspace>`."""
        user_slug = manifest_service.slugify(user_name or "user", "user")
        workspace_slug = manifest_service.slugify(workspace_name or "workspace", "workspace")
        return f"{BRANCH_PREFIX}/{user_slug}/{workspace_slug}"

    @staticmethod
    def remote_url(manifest: Dict[str, Any]) -> Optional[str]:
        """Remote-Quelle = Team-Stand-Quelle, sofern als Server konfiguriert."""
        team_stand = manifest.get("team_stand") or {}
        if team_stand.get("mode") != "server":
            return None
        location = (team_stand.get("source_location") or "").strip()
        return location or None

    @classmethod
    def status(cls, manifest: Dict[str, Any], user_name: Optional[str] = None) -> Dict[str, Any]:
        """Aktueller Portable-Status inkl. abgeleitetem Nutzer-Branch."""
        workspace = manifest.get("workspace") or {}
        workspace_name = workspace.get("name") or "workspace"
        branch = cls.user_branch(user_name or "", workspace_name) if user_name else None
        return {
            "portable": manifest_service.is_portable(manifest),
            "branch": branch,
            "remote_url": cls.remote_url(manifest),
            "has_remote": cls.remote_url(manifest) is not None,
        }

    # ------------------------------------------------------------------ #
    # Flag setzen / entfernen                                            #
    # ------------------------------------------------------------------ #

    @classmethod
    def enable_portable(
        cls,
        workspace_path: Any,
        remote_url: Optional[str] = None,
        source_label: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Aktiviert `portable` und bindet optional die Remote-Quelle."""
        manifest = manifest_service.load_normalized(workspace_path)
        manifest_service.set_portable(manifest, True)

        if remote_url:
            team_stand = dict(manifest.get("team_stand") or {})
            team_stand["mode"] = "server"
            team_stand["source_location"] = remote_url
            if source_label:
                team_stand["source_label"] = source_label
            manifest["team_stand"] = team_stand

        manifest_service.write_manifest(workspace_path, manifest)
        return manifest

    @classmethod
    def disable_portable(cls, workspace_path: Any) -> Dict[str, Any]:
        """Schaltet die Portabilitaet ab (Branch bleibt unberuehrt)."""
        manifest = manifest_service.load_normalized(workspace_path)
        manifest_service.set_portable(manifest, False)
        manifest_service.write_manifest(workspace_path, manifest)
        return manifest

    # ------------------------------------------------------------------ #
    # Remote-Hilfen                                                      #
    # ------------------------------------------------------------------ #

    @classmethod
    def remote_reachable(cls, workspace_path: Any, remote_url: str) -> bool:
        """Erreichbarkeitspruefung mit Timeout (Offline-Erkennung ohne Blockade)."""
        res = _git(workspace_path, ["ls-remote", "--heads", remote_url], timeout=REMOTE_TIMEOUT)
        return res.returncode == 0

    @classmethod
    def _ensure_remote(cls, workspace_path: Any, remote_url: str) -> None:
        """Setzt/aktualisiert `origin` auf die Team-Stand-Quelle."""
        remotes = _git(workspace_path, ["remote"]).stdout.split()
        if "origin" in remotes:
            _git(workspace_path, ["remote", "set-url", "origin", remote_url])
        else:
            _git(workspace_path, ["remote", "add", "origin", remote_url])

    # ------------------------------------------------------------------ #
    # Publish / Sync                                                     #
    # ------------------------------------------------------------------ #

    @classmethod
    def publish(
        cls,
        workspace_path: Any,
        branch: str,
        remote_url: Optional[str] = None,
        commit_message: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Sichert den Stand und pusht ihn in den Nutzer-Branch."""
        manifest = manifest_service.load_normalized(workspace_path)
        remote_url = remote_url or cls.remote_url(manifest)
        if not remote_url:
            return {
                "ok": False,
                "reason": "no_remote",
                "message": "Keine Remote-Quelle (Team-Stand) konfiguriert – Stand nur lokal gesichert.",
            }

        _git(workspace_path, ["checkout", "-B", branch])
        _git(workspace_path, ["add", "-A"])
        status = _git(workspace_path, ["status", "--porcelain"])
        if status.stdout.strip():
            _git(workspace_path, ["commit", "-m", commit_message or "Portable Stand sichern"])

        head = _git(workspace_path, ["rev-parse", "HEAD"]).stdout.strip() or None
        cls._ensure_remote(workspace_path, remote_url)

        if not cls.remote_reachable(workspace_path, remote_url):
            return {
                "ok": False,
                "reason": "offline",
                "commit": head,
                "message": "Remote nicht erreichbar – Stand lokal gesichert, Push folgt nach Wiederverbindung.",
            }

        push_res = _git(workspace_path, ["push", "-u", "origin", branch], timeout=REMOTE_TIMEOUT * 3)
        return {
            "ok": push_res.returncode == 0,
            "reason": "pushed" if push_res.returncode == 0 else "push_failed",
            "commit": head,
            "branch": branch,
            "message": (
                f"Stand in Branch '{branch}' gepusht."
                if push_res.returncode == 0
                else (push_res.stderr.strip() or "Push fehlgeschlagen.")
            ),
        }

    @classmethod
    def sync(
        cls,
        workspace_path: Any,
        branch: str,
        remote_url: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Aktualisiert die Arbeitskopie aus dem Nutzer-Branch (kein Auto-Merge)."""
        manifest = manifest_service.load_normalized(workspace_path)
        remote_url = remote_url or cls.remote_url(manifest)
        if not remote_url:
            return {
                "ok": False,
                "reason": "no_remote",
                "message": "Keine Remote-Quelle konfiguriert.",
            }

        cls._ensure_remote(workspace_path, remote_url)
        if not cls.remote_reachable(workspace_path, remote_url):
            return {
                "ok": False,
                "reason": "offline",
                "message": "Remote nicht erreichbar – Abgleich uebersprungen.",
            }

        _git(workspace_path, ["fetch", "origin"], timeout=REMOTE_TIMEOUT * 3)
        remote_branch_exists = (
            _git(workspace_path, ["rev-parse", "--verify", "--quiet", f"refs/remotes/origin/{branch}"]).returncode == 0
        )
        if not remote_branch_exists:
            return {
                "ok": True,
                "reason": "no_remote_branch",
                "message": f"Branch '{branch}' existiert noch nicht remote – nur lokal.",
            }

        pull_res = _git(workspace_path, ["pull", "--ff-only", "origin", branch], timeout=REMOTE_TIMEOUT * 3)
        if pull_res.returncode == 0:
            return {"ok": True, "reason": "updated", "message": f"Branch '{branch}' aktualisiert."}
        return {
            "ok": False,
            "reason": "diverged",
            "message": (
                "Lokale und entfernte Aenderungen weichen voneinander ab – "
                "bitte manuell abgleichen (kein Auto-Merge)."
            ),
        }

    # ------------------------------------------------------------------ #
    # Mehrrechner-Abgleich (Login)                                       #
    # ------------------------------------------------------------------ #

    @classmethod
    def clone_from_remote(
        cls,
        remote_url: str,
        target_path: Any,
        branch: str,
    ) -> Dict[str, Any]:
        """Klonen eines noch nicht vorhandenen Workspace aus dem Nutzer-Branch."""
        target = Path(target_path).expanduser().resolve()
        if target.exists() and any(target.iterdir()):
            return {"ok": False, "message": f"Zielordner ist nicht leer: {target}"}
        target.parent.mkdir(parents=True, exist_ok=True)

        # Bevorzugt den Nutzer-Branch; faellt auf den Standard-Branch zurueck.
        clone_res = _git(target.parent, ["clone", "--branch", branch, remote_url, str(target)], timeout=REMOTE_TIMEOUT * 5)
        if clone_res.returncode != 0:
            clone_res = _git(target.parent, ["clone", remote_url, str(target)], timeout=REMOTE_TIMEOUT * 5)
        if clone_res.returncode != 0:
            return {"ok": False, "message": clone_res.stderr.strip() or "Klonen fehlgeschlagen."}

        manifest = manifest_service.load_normalized(target)
        manifest_service.write_manifest(target, manifest)
        return {"ok": True, "message": f"Workspace aus Remote geklont ({branch})."}

    @classmethod
    def sync_all(cls, entries: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Gleicht alle zugeordneten portable-Workspaces ab.

        `entries`: Liste von `{workspace_name, workspace_path, remote_url, branch}`.
        Fehlende Arbeitskopien werden geklont, vorhandene gepullt. Offline-Faelle
        liefern nur einen Hinweis.
        """
        results: List[Dict[str, Any]] = []
        for entry in entries or []:
            name = entry.get("workspace_name") or "Workspace"
            path = Path(entry.get("workspace_path") or "").expanduser()
            remote_url = entry.get("remote_url")
            branch = entry.get("branch")

            if not remote_url or not branch:
                results.append({
                    "workspace": name,
                    "action": "skip",
                    "ok": False,
                    "message": "Keine portable Remote-Quelle konfiguriert.",
                })
                continue

            if not path.exists():
                outcome = cls.clone_from_remote(remote_url, path, branch)
                results.append({
                    "workspace": name,
                    "action": "clone",
                    "ok": outcome.get("ok", False),
                    "message": outcome.get("message", ""),
                })
                continue

            outcome = cls.sync(path, branch, remote_url=remote_url)
            results.append({
                "workspace": name,
                "action": "pull",
                "ok": outcome.get("ok", False),
                "reason": outcome.get("reason"),
                "message": outcome.get("message", ""),
            })

        offline = [r for r in results if r.get("reason") == "offline"]
        return {
            "ok": all(r.get("ok") for r in results) if results else True,
            "count": len(results),
            "offline": len(offline),
            "results": results,
        }
