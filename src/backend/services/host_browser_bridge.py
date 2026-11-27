import os
from typing import Any, Dict, List
from urllib.parse import quote

import httpx


class HostBrowserBridgeError(RuntimeError):
    pass


class HostBrowserBridge:
    @staticmethod
    def is_enabled() -> bool:
        return bool(os.getenv("LUP_HOST_AGENT_URL"))

    @staticmethod
    def _base_url() -> str:
        return os.getenv("LUP_HOST_AGENT_URL", "").rstrip("/")

    @classmethod
    def _request(
        cls,
        method: str,
        path: str,
        token: str,
        *,
        timeout: float = 5.0,
        params: Dict[str, Any] = None,
    ) -> Any:
        if not token:
            raise HostBrowserBridgeError(
                "Der lokale Browser-Agent hat keinen gültigen Sitzungstoken. "
                "Schließe luprunner vollständig und starte die Desktop-App erneut."
            )
        try:
            response = httpx.request(
                method,
                f"{cls._base_url()}{path}",
                headers={"X-Lup-Agent-Control-Token": token},
                params=params,
                timeout=timeout,
                trust_env=False,
            )
        except httpx.HTTPError as exc:
            raise HostBrowserBridgeError(
                "Der lokale Browser-Agent ist nicht erreichbar. Starte luprunner in der Desktop-App erneut."
            ) from exc

        if response.is_error:
            try:
                detail = response.json().get("detail")
            except (ValueError, AttributeError):
                detail = None
            raise HostBrowserBridgeError(
                detail or f"Der lokale Browser-Agent antwortet mit HTTP {response.status_code}."
            )
        try:
            return response.json()
        except ValueError as exc:
            raise HostBrowserBridgeError("Ungültige Antwort vom lokalen Browser-Agenten.") from exc

    @classmethod
    def list_browsers(cls, token: str) -> List[Dict[str, Any]]:
        return cls._request("GET", "/api/v1/agent/browsers", token)

    @classmethod
    def start_browser(cls, browser_id: str, token: str) -> Dict[str, Any]:
        return cls._request(
            "POST",
            f"/api/v1/agent/browsers/{quote(browser_id, safe='')}/start",
            token,
            timeout=25.0,
        )

    @classmethod
    def status(cls, process_id: int, token: str) -> Dict[str, Any]:
        return cls._request("GET", f"/api/v1/agent/browsers/{process_id}/status", token)

    @classmethod
    def stop(cls, process_id: int, token: str, force: bool = False) -> Dict[str, Any]:
        return cls._request(
            "POST",
            f"/api/v1/agent/browsers/{process_id}/stop",
            token,
            params={"force": str(force).lower()},
            timeout=4.0,
        )

    @classmethod
    def cdp_http_url(cls, process_id: int) -> str:
        return f"{cls._base_url()}/api/v1/agent/browsers/{process_id}/json"

    @classmethod
    def cdp_websocket_base_url(cls, process_id: int) -> str:
        websocket_base = cls._base_url().replace("https://", "wss://", 1).replace("http://", "ws://", 1)
        return f"{websocket_base}/api/v1/agent/browsers/{process_id}/cdp"
