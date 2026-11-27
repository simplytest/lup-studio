"""LLM-Provider-Abstraktion für luprunner.

Ein Provider kapselt die Anbindung an genau einen LLM-Dienst (Ollama, Gemini,
OpenAI, Anthropic) hinter einer gemeinsamen Schnittstelle, sodass der
`LlmGateway` herstellerunabhängig bleibt.
"""

from src.backend.services.llm_providers.base import LlmProvider, LlmProviderError
from src.backend.services.llm_providers.factory import (
    DEFAULT_PROVIDER,
    PROVIDER_LABELS,
    build_provider,
    list_provider_labels,
)

__all__ = [
    "LlmProvider",
    "LlmProviderError",
    "DEFAULT_PROVIDER",
    "PROVIDER_LABELS",
    "build_provider",
    "list_provider_labels",
]
