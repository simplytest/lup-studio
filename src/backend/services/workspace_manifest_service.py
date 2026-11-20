"""
Zentraler Zugriff auf das `workspace.json`-Manifest.

Diese Service-Schicht kapselt ausschließlich das Lesen, Normalisieren, Migrieren
und Schreiben des Manifests. Sie kennt keine Git-Befehle und keine HTTP-Schicht,
damit keine Zyklen zu `git_workspace_service` entstehen.
"""

import json
import os
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

MANIFEST_FILENAME = "workspace.json"
SCHEMA_VERSION = "4.0"

DEFAULT_TEAM_STAND_LABEL = "Lokaler Team-Stand"


def new_uuid7() -> str:
    """Erzeugt eine zeit-sortierbare UUIDv7 als String (Index-Konvention 4.0)."""
    millis = int(time.time() * 1000) & ((1 << 48) - 1)
    rand_a = uuid.uuid4().int & ((1 << 12) - 1)
    rand_b = uuid.uuid4().int & ((1 << 62) - 1)
    value = (millis << 80) | (0x7 << 76) | (rand_a << 64) | (0x2 << 62) | rand_b
    return str(uuid.UUID(int=value))


def manifest_path(workspace_path: Any) -> Path:
    """Absoluter Pfad zur zentralen workspace.json eines Workspace-Ordners."""
    return Path(os.path.expanduser(str(workspace_path))).resolve() / MANIFEST_FILENAME


def read_manifest(workspace_path: Any) -> Optional[Dict[str, Any]]:
    """Liest das Manifest, falls vorhanden. Fehler werden bewusst nicht geworfen."""
    path = manifest_path(workspace_path)
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # pragma: no cover - defensiver Zweig
        print(f"[WorkspaceManifestService] Manifest konnte nicht gelesen werden: {exc}")
        return None


def write_manifest(workspace_path: Any, manifest: Dict[str, Any]) -> Path:
    """Schreibt das Manifest formatiert zurück auf die Platte."""
    path = manifest_path(workspace_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    return path


def default_test_stand(branch_ref: str = "main") -> Dict[str, Any]:
    """Standard-Teststand für neue oder migrierte Workspaces."""
    return {
        "id": "local_main",
        "display_name": "Lokaler Stand",
        "sut_version": None,
        "kind": "working",
        "branch_ref": branch_ref,
        "baseline_ref": None,
        "derived_from": None,
        "frozen_at": None,
    }


def _normalize_test_stand(stand: Dict[str, Any]) -> Dict[str, Any]:
    """Sorgt dafür, dass ein Teststand alle Felder des Schemas besitzt."""
    normalized = dict(stand or {})
    normalized.setdefault("sut_version", None)
    normalized.setdefault("kind", "working")
    normalized.setdefault("branch_ref", "main")
    normalized.setdefault("baseline_ref", None)
    normalized.setdefault("derived_from", None)
    normalized.setdefault("frozen_at", None)
    if not normalized.get("display_name"):
        normalized["display_name"] = normalized.get("id") or "Teststand"
    return normalized


def normalize_manifest(
    manifest: Optional[Dict[str, Any]],
    workspace_id: Optional[str] = None,
    workspace_name: Optional[str] = None,
    default_engine: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Hebt ein Manifest auf das aktuelle Schema (4.0) und ist dabei idempotent.

    Bestehende Werte bleiben erhalten; fehlende Blöcke (UUIDv7-ID, `portable`,
    Git-Stand) werden ergänzt. Dadurch werden Workspaces ohne Bruch von den
    Schemata 2.x/3.0/3.1 automatisch migriert.
    """
    source = dict(manifest or {})
    existing_workspace = dict(source.get("workspace") or {})
    existing_team_stand = dict(source.get("team_stand") or {})
    existing_git = dict(existing_workspace.get("git") or {})

    test_stands = [_normalize_test_stand(s) for s in (source.get("test_stands") or [])]
    if not test_stands:
        test_stands = [default_test_stand(existing_workspace.get("default_branch") or "main")]

    active_id = existing_workspace.get("active_test_stand_id")
    if not active_id or not any(s.get("id") == active_id for s in test_stands):
        active_id = test_stands[0].get("id")

    default_branch = existing_workspace.get("default_branch") or "main"
    workspace_block = {
        "id": workspace_id or existing_workspace.get("id") or new_uuid7(),
        "name": workspace_name or existing_workspace.get("name"),
        "type": existing_workspace.get("type") or "multiprotocol",
        "default_engine": default_engine or existing_workspace.get("default_engine"),
        "active_test_stand_id": active_id,
        "default_branch": default_branch,
        "portable": bool(existing_workspace.get("portable", source.get("portable", False))),
        "git": {
            "branch": existing_git.get("branch") or default_branch,
            "commit_sha": existing_git.get("commit_sha"),
        },
    }

    team_stand_block = {
        "mode": existing_team_stand.get("mode") or "local",
        "source_label": existing_team_stand.get("source_label") or DEFAULT_TEAM_STAND_LABEL,
        "source_location": existing_team_stand.get("source_location"),
        "cloned_from_workspace_id": existing_team_stand.get("cloned_from_workspace_id"),
        "cloned_from_git_commit": existing_team_stand.get("cloned_from_git_commit"),
    }

    return {
        "$schema_version": SCHEMA_VERSION,
        "workspace": workspace_block,
        "team_stand": team_stand_block,
        "test_stands": test_stands,
        "sla_classes": source.get("sla_classes") or [],
        "folders": source.get("folders") or [],
        "files": source.get("files") or [],
    }


def is_portable(manifest: Dict[str, Any]) -> bool:
    """Liest das `portable`-Flag aus dem Workspace-Block."""
    return bool((manifest.get("workspace") or {}).get("portable", False))


def set_portable(manifest: Dict[str, Any], value: bool) -> Dict[str, Any]:
    """Setzt das `portable`-Flag (Manifest) und gibt den Workspace-Block zurück."""
    workspace = manifest.setdefault("workspace", {})
    workspace["portable"] = bool(value)
    return workspace


def update_git_state(
    manifest: Dict[str, Any],
    branch: Optional[str] = None,
    commit_sha: Optional[str] = None,
) -> None:
    """Aktualisiert den im Index hinterlegten Git-Stand (branch, commit_sha)."""
    workspace = manifest.setdefault("workspace", {})
    git_state = workspace.setdefault("git", {})
    if branch is not None:
        git_state["branch"] = branch
    if commit_sha is not None:
        git_state["commit_sha"] = commit_sha


def load_normalized(
    workspace_path: Any,
    workspace_id: Optional[str] = None,
    workspace_name: Optional[str] = None,
    default_engine: Optional[str] = None,
) -> Dict[str, Any]:
    """Liest und normalisiert das Manifest in einem Schritt."""
    return normalize_manifest(
        read_manifest(workspace_path),
        workspace_id=workspace_id,
        workspace_name=workspace_name,
        default_engine=default_engine,
    )


def get_active_test_stand(manifest: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Liefert das Teststand-Objekt, das aktuell aktiv ist."""
    active_id = (manifest.get("workspace") or {}).get("active_test_stand_id")
    return find_test_stand(manifest, active_id)


def find_test_stand(manifest: Dict[str, Any], stand_id: Optional[str]) -> Optional[Dict[str, Any]]:
    """Sucht einen Teststand über seine ID."""
    if not stand_id:
        return None
    for stand in manifest.get("test_stands") or []:
        if stand.get("id") == stand_id:
            return stand
    return None


def set_active_test_stand(manifest: Dict[str, Any], stand_id: str) -> None:
    """Setzt den aktiven Teststand im Manifest."""
    workspace = manifest.setdefault("workspace", {})
    workspace["active_test_stand_id"] = stand_id


def upsert_test_stand(manifest: Dict[str, Any], stand: Dict[str, Any]) -> Dict[str, Any]:
    """Fügt einen Teststand hinzu oder aktualisiert ihn anhand seiner ID."""
    stands: List[Dict[str, Any]] = manifest.setdefault("test_stands", [])
    normalized = _normalize_test_stand(stand)
    for index, existing in enumerate(stands):
        if existing.get("id") == normalized.get("id"):
            stands[index] = normalized
            return normalized
    stands.append(normalized)
    return normalized


def slugify(value: str, fallback: str = "stand") -> str:
    """Erzeugt einen sprechenden, dateisystemtauglichen Slug."""
    cleaned = "".join(c.lower() if (c.isalnum() or c in ("-", "_", ".")) else "-" for c in (value or "").strip())
    cleaned = cleaned.strip("-_.")
    return cleaned or fallback
