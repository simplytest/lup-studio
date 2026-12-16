"""Zentrale Konfiguration für luprunner.

Liest config/luprunner.json (Profile ``dev``/``prod``) und stellt eine einzige
Quelle für DB-, Redis-, Influx-, Auth-, CI-, Workspace- und Git-Einstellungen bereit.

Vorrang (hoch -> niedrig):
    1. Umgebungsvariablen / .env
    2. config/luprunner.local.json  (lokal, nicht eingecheckt)
    3. config/luprunner.json        (Profil)
    4. Code-Defaults in dieser Datei

Secrets gehören ausschließlich in die Umgebung/.env und werden in der JSON-Datei
per ``${VAR}`` bzw. ``${VAR:-default}`` referenziert.
"""

import json
import os
import re
from pathlib import Path
from typing import Any, Dict

_REPO_ROOT = Path(__file__).resolve().parents[2]
_CONFIG_DIR = _REPO_ROOT / "config"
_CONFIG_FILE = _CONFIG_DIR / "luprunner.json"
_LOCAL_OVERRIDE = _CONFIG_DIR / "luprunner.local.json"

_PLACEHOLDER = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}")


def _load_dotenv(path: Path) -> None:
    """Minimaler .env-Loader (ohne externes Paket). Bereits gesetzte ENV gewinnen."""
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def _interpolate(value: Any) -> Any:
    """Ersetzt ${VAR} / ${VAR:-default} rekursiv durch Werte aus der Umgebung."""
    if isinstance(value, dict):
        return {k: _interpolate(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_interpolate(v) for v in value]
    if isinstance(value, str):
        def repl(match: "re.Match[str]") -> str:
            name, default = match.group(1), match.group(2)
            env_value = os.environ.get(name)
            if env_value is not None:
                return env_value
            if default is not None:
                return default
            raise ValueError(
                f"Fehlende Umgebungsvariable '{name}'. Bitte in .env setzen "
                f"(siehe .env.example / config/luprunner.json)."
            )

        return _PLACEHOLDER.sub(repl, value)
    return value


def _deep_merge(base: Dict[str, Any], override: Dict[str, Any]) -> Dict[str, Any]:
    result = dict(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(result.get(key), dict):
            result[key] = _deep_merge(result[key], value)
        else:
            result[key] = value
    return result


# Abwärtskompatibilität: bisherige Einzel-Variablen überschreiben das Profil.
_ENV_OVERRIDES = {
    "database.url": "DATABASE_URL",
    "redis.url": "REDIS_URL",
    "redis.master_url": "REDIS_MASTER_URL",
    "influx.url": "INFLUXDB_URL",
    "influx.token": "INFLUXDB_TOKEN",
    "influx.org": "INFLUXDB_ORG",
    "influx.bucket": "INFLUXDB_BUCKET",
    "loki.url": "LUP_LOKI_URL",
    "auth.jwt_secret": "JWT_SECRET",
    "ci.api_key": "LUPRUNNER_CI_API_KEY",
    "workspace.default_dir": "DEFAULT_WORKSPACE_DIR",
}


class Config:
    """Geladene, profilbezogene Konfiguration als Singleton (``config``)."""

    def __init__(self) -> None:
        _load_dotenv(_REPO_ROOT / ".env")

        raw: Dict[str, Any] = {}
        if _CONFIG_FILE.exists():
            raw = json.loads(_CONFIG_FILE.read_text(encoding="utf-8"))

        profiles = raw.get("profiles", {})
        self.profile = os.getenv("LUP_ENV") or raw.get("active_profile", "dev")

        merged: Dict[str, Any] = dict(profiles.get(self.profile, {}))
        if _LOCAL_OVERRIDE.exists():
            merged = _deep_merge(merged, json.loads(_LOCAL_OVERRIDE.read_text(encoding="utf-8")))

        self._data: Dict[str, Any] = _interpolate(merged)
        self._apply_env_overrides()

    def _set(self, path: str, value: Any) -> None:
        node: Any = self._data
        keys = path.split(".")
        for key in keys[:-1]:
            node = node.setdefault(key, {})
        node[keys[-1]] = value

    def _apply_env_overrides(self) -> None:
        for path, env_name in _ENV_OVERRIDES.items():
            env_value = os.getenv(env_name)
            if env_value is not None:
                self._set(path, env_value)
        if os.getenv("SESSION_INACTIVITY_HOURS"):
            self._set("auth.session_inactivity_hours", float(os.getenv("SESSION_INACTIVITY_HOURS")))
        if os.getenv("PORT"):
            self._set("server.port", int(os.getenv("PORT")))
        if os.getenv("HOST"):
            self._set("server.host", os.getenv("HOST"))
        if os.getenv("LUP_SERVE_FRONTEND"):
            self._set("server.serve_frontend", os.getenv("LUP_SERVE_FRONTEND").lower() in ("1", "true", "yes", "on"))
        if os.getenv("LUP_CORS_ORIGINS"):
            self._set("server.cors_origins", [
                origin.strip() for origin in os.getenv("LUP_CORS_ORIGINS").split(",") if origin.strip()
            ])

    def get(self, path: str, default: Any = None) -> Any:
        """Zugriff auf einen verschachtelten Wert, z. B. ``config.get("git.mode")``."""
        node: Any = self._data
        for key in path.split("."):
            if not isinstance(node, dict) or key not in node:
                return default
            node = node[key]
        return node

    @property
    def host(self) -> str:
        return str(self.get("server.host", "0.0.0.0"))

    @property
    def port(self) -> int:
        return int(self.get("server.port", 9100))

    @property
    def serve_frontend(self) -> bool:
        """Ob das Backend die SPA inkl. /shared statisch ausliefert (nur Dev/Monolith).

        Im getrennten Betrieb (Electron-Frontend + Team-Server) ist das ``False``;
        das Backend ist dann ein reines API.
        """
        return bool(self.get("server.serve_frontend", True))

    @property
    def cors_origins(self) -> list:
        """Erlaubte CORS-Origins. ``["*"]`` nur im Dev; Prod setzt eine explizite Liste."""
        return list(self.get("server.cors_origins", ["*"]))

    @property
    def database_url(self) -> str:
        return str(self.get(
            "database.url",
            "postgresql+psycopg2://luprunner:luprunner_secret@localhost:5434/luprunner",
        ))

    @property
    def redis_url(self) -> str:
        return str(self.get("redis.url", "redis://localhost:6380/0"))

    @property
    def redis_master_url(self) -> str:
        return str(self.get("redis.master_url", "redis://localhost:6382/0"))

    @property
    def jwt_secret(self) -> str:
        return str(self.get("auth.jwt_secret", "luprunner_super_secret_jwt_key_2026"))

    @property
    def session_inactivity_hours(self) -> float:
        return float(self.get("auth.session_inactivity_hours", 10.0))

    @property
    def ci_api_key(self) -> str:
        return str(self.get("ci.api_key", "luprunner-ci-secret-token"))

    @property
    def workspace_dir(self) -> str:
        return str(self.get("workspace.default_dir", "~/.luprunner/workspaces"))

    @property
    def influx(self) -> Dict[str, Any]:
        return dict(self.get("influx", {}))

    @property
    def loki_url(self) -> str:
        """Base URL for Grafana Loki log ingestion and readiness probes."""
        return str(self.get("loki.url", "http://127.0.0.1:3100"))

    @property
    def git(self) -> Dict[str, Any]:
        return dict(self.get("git", {}))

    @property
    def frontend(self) -> Dict[str, Any]:
        return dict(self.get("frontend", {}))


config = Config()
