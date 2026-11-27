"""Google-Gemini-Provider (Generative Language API)."""

from typing import Any, Dict, List, Optional

from src.backend.services.llm_providers.base import DEFAULT_MAX_TOKENS, LlmProvider, LlmProviderError

BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
DEFAULT_MODEL = "gemini-2.0-flash"


class GeminiProvider(LlmProvider):
    name = "gemini"
    label = "Google Gemini"
    env_api_key = "GEMINI_API_KEY"

    def model_name(self) -> str:
        return self._model(DEFAULT_MODEL)

    def complete(self, prompt: str, json_schema: Optional[Dict[str, Any]] = None) -> str:
        api_key = self._require_api_key()

        generation_config: Dict[str, Any] = {
            "temperature": self._temperature(),
            "maxOutputTokens": DEFAULT_MAX_TOKENS,
        }
        if json_schema:
            generation_config["responseMimeType"] = "application/json"
            # responseSchema erzwingt eine strikte JSON-Struktur (nicht nur JSON-Mimetype).
            # Ohne Schema kann besonders bei neueren/experimentellen Modellen Text
            # (Thinking, Einleitungen) die Antwort verunreinigen.
            generation_config["responseSchema"] = json_schema

        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": generation_config,
        }

        url = f"{BASE_URL}/models/{self.model_name()}:generateContent"
        data = self._request(
            "POST",
            url,
            headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
            json_body=payload,
        )

        text = self._extract_text(data)
        if not text:
            raise LlmProviderError("Gemini lieferte keine Antwort.")
        return text

    @staticmethod
    def _extract_text(data: Any) -> str:
        candidates = data.get("candidates") if isinstance(data, dict) else None
        if not isinstance(candidates, list) or not candidates:
            return ""
        parts = candidates[0].get("content", {}).get("parts") if isinstance(candidates[0], dict) else None
        if not isinstance(parts, list):
            return ""
        return "".join(p.get("text", "") for p in parts if isinstance(p, dict))

    def list_models(self) -> List[str]:
        api_key = self._require_api_key()
        data = self._request(
            "GET",
            f"{BASE_URL}/models",
            headers={"x-goog-api-key": api_key},
            params={"pageSize": 100},
        )
        models = data.get("models") if isinstance(data, dict) else None
        if not isinstance(models, list):
            return []
        result = []
        for m in models:
            if not isinstance(m, dict):
                continue
            name = m.get("name") or ""
            if name.startswith("models/"):
                name = name[len("models/"):]
            methods = m.get("supportedGenerationMethods") or []
            if name and ("generateContent" in methods or not methods):
                result.append(name)
        return result
