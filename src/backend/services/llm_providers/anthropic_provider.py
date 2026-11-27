"""Anthropic-Provider (Messages API)."""

from typing import Any, Dict, List, Optional

from src.backend.services.llm_providers.base import DEFAULT_MAX_TOKENS, LlmProvider, LlmProviderError

BASE_URL = "https://api.anthropic.com/v1"
API_VERSION = "2023-06-01"
DEFAULT_MODEL = "claude-3-5-sonnet-latest"


class AnthropicProvider(LlmProvider):
    name = "anthropic"
    label = "Anthropic Claude"
    env_api_key = "ANTHROPIC_API_KEY"

    def model_name(self) -> str:
        return self._model(DEFAULT_MODEL)

    def _headers(self, api_key: str) -> Dict[str, str]:
        return {
            "x-api-key": api_key,
            "anthropic-version": API_VERSION,
            "Content-Type": "application/json",
        }

    def complete(self, prompt: str, json_schema: Optional[Dict[str, Any]] = None) -> str:
        api_key = self._require_api_key()

        # Anthropic kennt keinen JSON-Modus; die JSON-Vorgabe steckt bereits im Prompt.
        payload: Dict[str, Any] = {
            "model": self.model_name(),
            "max_tokens": DEFAULT_MAX_TOKENS,
            "temperature": self._temperature(),
            "messages": [{"role": "user", "content": prompt}],
        }

        data = self._request(
            "POST",
            f"{BASE_URL}/messages",
            headers=self._headers(api_key),
            json_body=payload,
        )

        blocks = data.get("content") if isinstance(data, dict) else None
        if not isinstance(blocks, list):
            raise LlmProviderError("Anthropic lieferte keine Antwort.")
        text = "".join(b.get("text", "") for b in blocks if isinstance(b, dict) and b.get("type") == "text")
        if not text:
            raise LlmProviderError("Anthropic lieferte keine Antwort (kein Textblock).")
        return text

    def list_models(self) -> List[str]:
        api_key = self._require_api_key()
        data = self._request("GET", f"{BASE_URL}/models", headers=self._headers(api_key))
        models = data.get("data") if isinstance(data, dict) else None
        if not isinstance(models, list):
            return []
        return [m.get("id") for m in models if isinstance(m, dict) and m.get("id")]
