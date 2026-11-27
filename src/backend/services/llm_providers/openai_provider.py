"""OpenAI-Provider (Chat Completions API)."""

from typing import Any, Dict, List, Optional

from src.backend.services.llm_providers.base import DEFAULT_MAX_TOKENS, LlmProvider, LlmProviderError

BASE_URL = "https://api.openai.com/v1"
DEFAULT_MODEL = "gpt-4o-mini"


class OpenAiProvider(LlmProvider):
    name = "openai"
    label = "OpenAI"
    env_api_key = "OPENAI_API_KEY"

    def _base_url(self) -> str:
        raw = self.config.get("baseUrl") or BASE_URL
        return str(raw).rstrip("/")

    def model_name(self) -> str:
        return self._model(DEFAULT_MODEL)

    def complete(self, prompt: str, json_schema: Optional[Dict[str, Any]] = None) -> str:
        api_key = self._require_api_key()

        payload: Dict[str, Any] = {
            "model": self.model_name(),
            "messages": [{"role": "user", "content": prompt}],
            "temperature": self._temperature(),
            "max_tokens": DEFAULT_MAX_TOKENS,
        }
        if json_schema:
            payload["response_format"] = {"type": "json_object"}

        data = self._request(
            "POST",
            f"{self._base_url()}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json_body=payload,
        )

        choices = data.get("choices") if isinstance(data, dict) else None
        if not isinstance(choices, list) or not choices:
            raise LlmProviderError("OpenAI lieferte keine Antwort.")
        message = choices[0].get("message") if isinstance(choices[0], dict) else None
        text = message.get("content") if isinstance(message, dict) else None
        if not text:
            raise LlmProviderError("OpenAI lieferte keine Antwort (Feld 'content' ist leer).")
        return text

    def list_models(self) -> List[str]:
        api_key = self._require_api_key()
        data = self._request(
            "GET",
            f"{self._base_url()}/models",
            headers={"Authorization": f"Bearer {api_key}"},
        )
        models = data.get("data") if isinstance(data, dict) else None
        if not isinstance(models, list):
            return []
        return [m.get("id") for m in models if isinstance(m, dict) and m.get("id")]
