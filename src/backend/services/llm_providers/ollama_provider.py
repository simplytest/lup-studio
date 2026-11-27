"""Ollama-Provider (lokaler LLM-Dienst)."""

import os
from typing import Any, Dict, List, Optional

from src.backend.services.llm_providers.base import (
    DEFAULT_MAX_TOKENS,
    LlmProvider,
    LlmProviderError,
    rewrite_localhost_for_docker,
)

DEFAULT_ENDPOINT = "http://localhost:11434"
DEFAULT_MODEL = "qwen2.5-coder:7b"

# Lokale Modelle brauchen für 1000–2000 Token oft 60–120s; darunter bricht die
# Szenario-/Task-Generierung praktisch immer ab.
TIMEOUT_FLOOR_SECONDS = 120


class OllamaProvider(LlmProvider):
    name = "ollama"
    label = "Ollama (lokal)"
    env_api_key = None

    def _endpoint(self) -> str:
        raw = self.config.get("endpoint") or os.getenv("LUP_OLLAMA_ENDPOINT") or DEFAULT_ENDPOINT
        return rewrite_localhost_for_docker(str(raw).rstrip("/"))

    def model_name(self) -> str:
        return str(self.config.get("model") or os.getenv("LUP_OLLAMA_MODEL") or DEFAULT_MODEL)

    def _timeout(self) -> float:
        return max(super()._timeout(), float(TIMEOUT_FLOOR_SECONDS))

    def complete(self, prompt: str, json_schema: Optional[Dict[str, Any]] = None) -> str:
        payload: Dict[str, Any] = {
            "model": self.model_name(),
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": self._temperature(),
                "num_predict": DEFAULT_MAX_TOKENS,
            },
        }
        if json_schema:
            payload["format"] = json_schema

        data = self._request("POST", f"{self._endpoint()}/api/generate", json_body=payload)

        text = data.get("response") if isinstance(data, dict) else None
        if not text:
            raise LlmProviderError("Ollama lieferte keine Antwort (Feld 'response' ist leer).")
        return text

    def list_models(self) -> List[str]:
        data = self._request("GET", f"{self._endpoint()}/api/tags")
        models = data.get("models") if isinstance(data, dict) else None
        if not isinstance(models, list):
            return []
        return [m.get("name") or m.get("model") for m in models if isinstance(m, dict) and (m.get("name") or m.get("model"))]
