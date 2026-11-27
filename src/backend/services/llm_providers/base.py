"""Gemeinsame Basis aller LLM-Provider.

Kapselt Konfigurationszugriff, HTTP-Fehlerübersetzung und die Docker-Erkennung,
damit jeder Provider nur noch seinen API-Aufruf implementieren muss.
"""

import os
from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional

import httpx


DEFAULT_TEMPERATURE = 0.2
DEFAULT_TIMEOUT_SECONDS = 180
DEFAULT_MAX_TOKENS = 2048


class LlmProviderError(ValueError):
    """Einheitlicher, dem Nutzer zumutbarer Fehler aller LLM-Provider."""


def is_running_in_docker() -> bool:
    """Erkennt, ob der Prozess innerhalb eines Docker-Containers läuft."""
    if os.path.exists("/.dockerenv"):
        return True
    try:
        with open("/proc/1/cgroup", "r") as fh:
            content = fh.read()
        return "docker" in content or "containerd" in content
    except (OSError, IOError):
        return False


def rewrite_localhost_for_docker(endpoint: str) -> str:
    """Ersetzt localhost/127.0.0.1 durch host.docker.internal im Container.

    Aus einem Docker-Container heraus verweist localhost auf den Container selbst,
    nicht auf den Host. Docker Desktop mappt host.docker.internal auf den Host.
    """
    if not is_running_in_docker():
        return endpoint
    return (
        endpoint
        .replace("http://localhost:", "http://host.docker.internal:")
        .replace("https://localhost:", "https://host.docker.internal:")
        .replace("http://127.0.0.1:", "http://host.docker.internal:")
        .replace("https://127.0.0.1:", "https://host.docker.internal:")
    )


def _error_detail(response: httpx.Response) -> str:
    """Zieht eine möglichst aussagekräftige Fehlermeldung aus der Antwort."""
    try:
        data = response.json()
    except ValueError:
        return ""
    if isinstance(data, dict):
        error = data.get("error")
        if isinstance(error, dict) and error.get("message"):
            return f" – {error['message']}"
        if isinstance(error, str) and error:
            return f" – {error}"
        if data.get("message"):
            return f" – {data['message']}"
    return ""


class LlmProvider(ABC):
    """Einheitliche Schnittstelle für alle LLM-Dienste."""

    name: str = "base"
    label: str = "Basis"
    env_api_key: Optional[str] = None

    def __init__(self, config: Optional[Dict[str, Any]] = None):
        self.config: Dict[str, Any] = config or {}

    # --- Pflicht-API ------------------------------------------------------

    @abstractmethod
    def complete(self, prompt: str, json_schema: Optional[Dict[str, Any]] = None) -> str:
        """Fragt das Modell ab und liefert die reine Text-Antwort."""

    def list_models(self) -> List[str]:
        """Liefert verfügbare Modellnamen (Best-Effort; Standard: leer)."""
        return []

    def is_configured(self) -> bool:
        """Meldet, ob die nötigen Zugangsdaten vorhanden sind."""
        if self.env_api_key:
            return bool(self._api_key())
        return True

    def model_name(self) -> str:
        """Anzeigename des aktuell konfigurierten Modells."""
        return str(self.config.get("model") or "")

    # --- Konfigurations-Helfer -------------------------------------------

    def _model(self, default: str) -> str:
        return str(self.config.get("model") or default)

    def _temperature(self) -> float:
        try:
            return float(self.config.get("temperature", DEFAULT_TEMPERATURE))
        except (TypeError, ValueError):
            return DEFAULT_TEMPERATURE

    def _timeout(self) -> float:
        try:
            return float(self.config.get("timeoutSeconds", DEFAULT_TIMEOUT_SECONDS))
        except (TypeError, ValueError):
            return DEFAULT_TIMEOUT_SECONDS

    def _api_key(self) -> str:
        key = self.config.get("apiKey")
        if key:
            return str(key).strip()
        if self.env_api_key:
            return (os.getenv(self.env_api_key) or "").strip()
        return ""

    def _require_api_key(self) -> str:
        key = self._api_key()
        if not key:
            raise LlmProviderError(
                f"Für {self.label} ist kein API-Key hinterlegt. Bitte in den Einstellungen eintragen."
            )
        return key

    # --- HTTP-Helfer ------------------------------------------------------

    def _request(
        self,
        method: str,
        url: str,
        *,
        headers: Optional[Dict[str, str]] = None,
        json_body: Optional[Dict[str, Any]] = None,
        params: Optional[Dict[str, Any]] = None,
    ) -> Any:
        """Führt einen HTTP-Aufruf aus und übersetzt Fehler in LlmProviderError."""
        try:
            response = httpx.request(
                method,
                url,
                headers=headers,
                json=json_body,
                params=params,
                timeout=self._timeout(),
            )
            response.raise_for_status()
        except httpx.TimeoutException as exc:
            raise LlmProviderError(
                f"Zeitüberschreitung bei der Anfrage an {self.label} nach {self._timeout():g}s."
            ) from exc
        except httpx.HTTPStatusError as exc:
            raise LlmProviderError(
                f"{self.label} antwortete mit Fehlerstatus {exc.response.status_code}"
                f"{_error_detail(exc.response)}."
            ) from exc
        except httpx.HTTPError as exc:
            raise LlmProviderError(f"{self.label} ist nicht erreichbar: {exc}") from exc

        try:
            return response.json()
        except ValueError as exc:
            raise LlmProviderError(f"Die Antwort von {self.label} war kein gültiges JSON.") from exc
