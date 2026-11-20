"""Zentrale Suche nach Last-Engine-Binaries (k6, JMeter) im Agenten.

Die Suchreihenfolge entspricht der des Backends (k6_service/jmeter_service),
damit ein manuell gestarteter Agent k6/JMeter auch ohne PATH-Manipulation findet:

1. Projekt-lokales Binary unter bin/
2. Umgebungsvariable (K6_BIN_PATH / JMETER_BIN_PATH bzw. JMETER_HOME)
3. System-PATH (shutil.which)
4. Typische Standardpfade
"""
import os
import shutil
from pathlib import Path
from typing import List, Optional


def _repo_root() -> Path:
    # src/agent/engine_locator.py -> parents[2] = Repo-Wurzel
    return Path(__file__).resolve().parents[2]


def _is_executable(path: Optional[str]) -> bool:
    return bool(path) and Path(path).exists() and os.access(path, os.X_OK)


def _first_executable(candidates: List[str]) -> Optional[str]:
    for c in candidates:
        if _is_executable(c):
            return c
    return None


def find_k6_binary() -> Optional[str]:
    """Ermittelt das k6-Binary (bin/k6 -> K6_BIN_PATH -> PATH -> Standardpfade)."""
    repo_bin = _repo_root() / "bin" / "k6"
    if repo_bin.exists() and os.access(repo_bin, os.X_OK):
        return str(repo_bin)

    env_path = os.getenv("K6_BIN_PATH")
    if _is_executable(env_path):
        return env_path

    found = shutil.which("k6")
    if found:
        return found

    return _first_executable([
        "/usr/local/bin/k6",
        "/opt/homebrew/bin/k6",
        "/usr/bin/k6",
        str(Path.home() / ".local/bin/k6"),
    ])


def find_jmeter_binary() -> Optional[str]:
    """Ermittelt das JMeter-Binary (bin/jmeter -> bin/apache-jmeter*/bin/jmeter -> Env -> PATH -> Standardpfade)."""
    bin_dir = _repo_root() / "bin"
    wrapper = bin_dir / "jmeter"
    if wrapper.exists() and os.access(wrapper, os.X_OK):
        return str(wrapper)

    try:
        for dist in sorted(bin_dir.glob("apache-jmeter*/bin/jmeter")):
            if os.access(dist, os.X_OK):
                return str(dist)
    except Exception:
        pass

    env_path = os.getenv("JMETER_BIN_PATH")
    if _is_executable(env_path):
        return env_path

    jmeter_home = os.getenv("JMETER_HOME")
    if jmeter_home and _is_executable(str(Path(jmeter_home) / "bin" / "jmeter")):
        return str(Path(jmeter_home) / "bin" / "jmeter")

    found = shutil.which("jmeter")
    if found:
        return found

    return _first_executable([
        "/usr/local/bin/jmeter",
        "/opt/homebrew/bin/jmeter",
        "/usr/bin/jmeter",
        str(Path.home() / ".local/bin/jmeter"),
        os.path.expanduser("~/apache-jmeter/bin/jmeter"),
    ])
