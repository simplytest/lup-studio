"""Backwards-compatible facade for load-test scenario generation and planning tasks."""

from src.backend.services.scenario_generation import (
    FlowIrBuilderMixin,
    OpenApiParserMixin,
    PromptParserMixin,
    ScenarioOrchestratorMixin,
    _HTTP_METHODS,
    _JSON_SCHEMA,
    _MAX_DOC_CHARS,
    _MAX_OPS_PER_FLOW,
    _MAX_TOTAL_CHARS,
    _PLACEHOLDER_METHODS,
    _PLACEHOLDER_STEP_COUNT,
)


class ScenarioGenerationService(
    ScenarioOrchestratorMixin,
    OpenApiParserMixin,
    FlowIrBuilderMixin,
    PromptParserMixin,
):
    """Generates load-test scenarios and planning tasks from requirements via LLM."""


__all__ = [
    "ScenarioGenerationService",
    "_HTTP_METHODS",
    "_JSON_SCHEMA",
    "_MAX_DOC_CHARS",
    "_MAX_OPS_PER_FLOW",
    "_MAX_TOTAL_CHARS",
    "_PLACEHOLDER_METHODS",
    "_PLACEHOLDER_STEP_COUNT",
]
