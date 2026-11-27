"""Provider-agnostischer LLM-Gateway.

Der Gateway liest die LLM-Konfiguration aus den Benutzereinstellungen
(`UserSettings.settings_json['llmSettings']`), wählt daraus den bevorzugten
Provider und delegiert die eigentliche Anfrage an den passenden Provider
(Ollama, Google Gemini, OpenAI, Anthropic).

Struktur von `llmSettings`:

    {
      "provider": "ollama",
      "temperature": 0.2,
      "timeoutSeconds": 180,
      "providers": {
        "ollama":    {"endpoint": "http://localhost:11434", "model": "qwen2.5-coder:7b"},
        "gemini":    {"apiKey": "...", "model": "gemini-2.0-flash"},
        "openai":    {"apiKey": "...", "model": "gpt-4o-mini", "baseUrl": ""},
        "anthropic": {"apiKey": "...", "model": "claude-3-5-sonnet-latest"}
      }
    }

Fehlt `llmSettings`, wird zur Abwärtskompatibilität auf das alte
`ollamaSettings`-Objekt zurückgegriffen.
"""

import uuid
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from src.backend.db.models import UserSettings
from src.backend.services.llm_providers import (
    DEFAULT_PROVIDER,
    LlmProvider,
    build_provider,
)

# Diese Werte gelten provider-übergreifend, sofern nicht im Provider-Block überschrieben.
_SHARED_KEYS = ("temperature", "timeoutSeconds")


class LlmGateway:
    """Löst die effektive LLM-Konfiguration auf und führt LLM-Anfragen aus."""

    @classmethod
    def _load_settings_json(cls, db: Session, user_id: Optional[uuid.UUID]) -> Dict[str, Any]:
        """Lädt das rohe `settings_json` des Benutzers (leer bei Fehler/fehlend)."""
        try:
            query = db.query(UserSettings)
            if user_id:
                query = query.filter(UserSettings.user_id == user_id)
            settings_obj = query.first()
            if settings_obj and settings_obj.settings_json:
                return dict(settings_obj.settings_json)
        except Exception as exc:  # noqa: BLE001 – Konfigurationsfehler dürfen die Anfrage nicht sprengen
            print("[LlmGateway] Konnte Benutzereinstellungen nicht laden:", exc)
        return {}

    @classmethod
    def _resolve_llm_settings(cls, settings_json: Dict[str, Any]) -> Dict[str, Any]:
        """Liefert den effektiven `llmSettings`-Block inkl. Legacy-Fallback."""
        llm = settings_json.get("llmSettings")
        if isinstance(llm, dict) and llm.get("provider"):
            return llm

        # Legacy: frühere Konfiguration lag flach unter `ollamaSettings`.
        result: Dict[str, Any] = {"provider": DEFAULT_PROVIDER, "providers": {}}
        legacy = settings_json.get("ollamaSettings")
        if isinstance(legacy, dict):
            result["providers"] = {
                "ollama": {
                    "endpoint": legacy.get("endpoint"),
                    "model": legacy.get("model"),
                }
            }
            for key in _SHARED_KEYS:
                if legacy.get(key) is not None:
                    result[key] = legacy.get(key)
        return result

    @classmethod
    def resolve_config(
        cls, db: Session, user_id: Optional[uuid.UUID]
    ) -> Dict[str, Any]:
        """Ermittelt Provider-Name und die flache Provider-Konfiguration."""
        settings_json = cls._load_settings_json(db, user_id)
        llm = cls._resolve_llm_settings(settings_json)

        provider = str(llm.get("provider") or DEFAULT_PROVIDER).strip().lower()

        providers = llm.get("providers")
        config: Dict[str, Any] = {}
        if isinstance(providers, dict) and isinstance(providers.get(provider), dict):
            config = dict(providers[provider])

        # Gemeinsame Werte übernehmen, sofern der Provider sie nicht selbst setzt.
        for key in _SHARED_KEYS:
            if key not in config and llm.get(key) is not None:
                config[key] = llm.get(key)

        # Leere Werte fallen lassen, damit Provider auf ENV/Defaults zurückgreifen.
        config = {k: v for k, v in config.items() if v not in (None, "")}

        return {"provider": provider, "config": config}

    @classmethod
    def get_provider(cls, db: Session, user_id: Optional[uuid.UUID]) -> LlmProvider:
        """Erzeugt den aktuell konfigurierten Provider."""
        resolved = cls.resolve_config(db, user_id)
        return build_provider(resolved["provider"], resolved["config"])

    @classmethod
    def complete(
        cls,
        db: Session,
        user_id: Optional[uuid.UUID],
        prompt: str,
        json_schema: Optional[Dict[str, Any]] = None,
    ) -> str:
        """Führt eine LLM-Anfrage mit dem bevorzugten Provider aus."""
        return cls.get_provider(db, user_id).complete(prompt, json_schema)
