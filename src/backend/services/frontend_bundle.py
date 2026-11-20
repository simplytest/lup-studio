"""Versionierung und Auslieferung des Frontend-Bundles.

Die Desktop-App (Electron) hält das Frontend lokal gebündelt. Beim Start fragt sie
hier die am Backend vorliegende Version ab und kann das Bundle auf Wunsch laden.

Version = kurzer Git-Hash des Repos. Fallback: ``LUP_FRONTEND_VERSION`` bzw. ``dev``.
Damit ist die Version deterministisch an den Git-Stand gekoppelt (GitOps).
"""

import hashlib
import io
import os
import subprocess
import tarfile
from pathlib import Path
from typing import Tuple

# src/backend/services/frontend_bundle.py -> parents[3] = Repo-Wurzel
_REPO_ROOT = Path(__file__).resolve().parents[3]
_FRONTEND_DIR = _REPO_ROOT / "src" / "frontend"
_SHARED_DIR = _REPO_ROOT / "src" / "shared"


def frontend_version() -> str:
    """Liefert die aktuelle Frontend-Version (Git-Hash, sonst Env/Default)."""
    env_version = os.environ.get("LUP_FRONTEND_VERSION")
    if env_version:
        return env_version
    try:
        result = subprocess.run(
            ["git", "-C", str(_REPO_ROOT), "rev-parse", "--short", "HEAD"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        if result.returncode == 0 and result.stdout.strip():
            return result.stdout.strip()
    except Exception:
        pass
    return "dev"


def frontend_build_date() -> str:
    """Datum des letzten Commits der laufenden Version (YYYY-MM-DD) oder ''."""
    try:
        result = subprocess.run(
            ["git", "-C", str(_REPO_ROOT), "log", "-1", "--format=%cs"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        if result.returncode == 0 and result.stdout.strip():
            return result.stdout.strip()
    except Exception:
        pass
    return ""


def build_bundle() -> Tuple[bytes, str]:
    """Packt Frontend + Shared als tar.gz und liefert (Bytes, SHA-256)."""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        if _FRONTEND_DIR.exists():
            tar.add(str(_FRONTEND_DIR), arcname="frontend")
        if _SHARED_DIR.exists():
            tar.add(str(_SHARED_DIR), arcname="shared")
    data = buffer.getvalue()
    return data, hashlib.sha256(data).hexdigest()
