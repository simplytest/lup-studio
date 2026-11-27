"""Factory: baut aus Provider-Name und Konfiguration den passenden Provider."""

from typing import Any, Dict, Type

from src.backend.services.llm_providers.anthropic_provider import AnthropicProvider
from src.backend.services.llm_providers.base import LlmProvider, LlmProviderError
from src.backend.services.llm_providers.gemini_provider import GeminiProvider
from src.backend.services.llm_providers.ollama_provider import OllamaProvider
from src.backend.services.llm_providers.openai_provider import OpenAiProvider

DEFAULT_PROVIDER = "ollama"

_PROVIDER_CLASSES: Dict[str, Type[LlmProvider]] = {
    OllamaProvider.name: OllamaProvider,
    GeminiProvider.name: GeminiProvider,
    OpenAiProvider.name: OpenAiProvider,
    AnthropicProvider.name: AnthropicProvider,
}

PROVIDER_LABELS: Dict[str, str] = {key: cls.label for key, cls in _PROVIDER_CLASSES.items()}


def list_provider_labels() -> Dict[str, str]:
    """Liefert die bekannten Provider samt Anzeigenamen (in fester Reihenfolge)."""
    return dict(PROVIDER_LABELS)


def build_provider(provider: str, config: Dict[str, Any] | None = None) -> LlmProvider:
    """Erzeugt den Provider zum angegebenen Namen.

    Raises:
        LlmProviderError: bei unbekanntem Provider-Namen.
    """
    key = (provider or DEFAULT_PROVIDER).strip().lower()
    provider_cls = _PROVIDER_CLASSES.get(key)
    if not provider_cls:
        raise LlmProviderError(
            f"Unbekannter LLM-Provider '{provider}'. Bekannt: {', '.join(_PROVIDER_CLASSES)}."
        )
    return provider_cls(config or {})
