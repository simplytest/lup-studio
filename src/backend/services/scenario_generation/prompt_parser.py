"""LLM prompt construction, JSON response parsing, and DTO coercion for planning."""

import json
import re
from typing import Any, Dict, List, Optional

from src.backend.models.planning_dto import GeneratedScenarioDTO, GeneratedTaskDTO

# Structured JSON schema enforced on Ollama / LLM responses.
_JSON_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "scenarios": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "description": {"type": "string"},
                    "test_type": {"type": "string"},
                    "workload_type": {"type": "string"},
                    "criteria": {"type": "array", "items": {"type": "string"}},
                    "source_ref": {"type": "string"},
                },
                "required": ["name", "description"],
            },
        },
        "tasks": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "description": {"type": "string"},
                    "type": {"type": "string"},
                    "priority": {"type": "string"},
                    "status": {"type": "string"},
                    "source_ref": {"type": "string"},
                },
                "required": ["title"],
            },
        },
        "notes": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["scenarios", "tasks", "notes"],
}

_MODE_DETAIL_HINTS: Dict[str, str] = {
    "grob": "Erstelle einen groben Überblick mit 2-4 klar abgegrenzten Szenarien.",
    "detailliert": "Erstelle eine detaillierte Planung mit 6-10 konkret beschriebenen Szenarien.",
    "standard": "Erstelle eine ausgewogene Planung mit 4-7 sinnvollen Szenarien.",
}


class PromptParserMixin:
    """Mixin building planning prompts and parsing/coercing LLM JSON output."""

    @classmethod
    def _build_prompt(
        cls,
        mode: str,
        material: str,
        answers: Optional[Dict[str, str]] = None,
    ) -> str:
        """Build the structured LLM prompt from requirement excerpts and user answers."""
        detail_hint = _MODE_DETAIL_HINTS.get(mode, _MODE_DETAIL_HINTS["standard"])

        answered = [
            (question, answer)
            for question, answer in (answers or {}).items()
            if answer and str(answer).strip()
        ]
        answers_block = ""
        if answered:
            lines = "\n".join(
                f"- Frage: {question}\n  Antwort: {answer}"
                for question, answer in answered
            )
            answers_block = (
                "\nZusaetzliche Antworten des Nutzers auf offene Fragen "
                "(bei der Szenario- und Task-Ableitung beruecksichtigen):\n"
                f"{lines}\n"
            )

        return (
            "Du bist ein erfahrener Performance-Test-Architekt für die Lasttest-Plattform luprunner.\n"
            "Auf Basis der folgenden Anforderungsdokumente sollst du Lasttest-Szenarien und "
            "Planungs-Tasks ableiten.\n\n"
            f"{detail_hint}\n\n"
            "Antworte AUSSCHLIESSLICH mit einem gültigen JSON-Objekt (kein Fließtext, keine "
            "Erklärungen) mit folgender Struktur:\n"
            "{\n"
            '  "scenarios": [\n'
            "    {\n"
            '      "name": "kurzer Szenario-Name",\n'
            '      "description": "Beschreibung des Ziels und Ablaufs",\n'
            '      "test_type": "smoke|baseline|stress|spike|soak|arrival_rate|custom",\n'
            '      "workload_type": "vus|arrival_rate",\n'
            '      "criteria": ["Erfolgskriterium 1", "..."],\n'
            '      "source_ref": "Bezugsdokument"\n'
            "    }\n"
            "  ],\n"
            '  "tasks": [\n'
            "    {\n"
            '      "title": "Task-Titel",\n'
            '      "description": "Was ist zu tun",\n'
            '      "type": "scenario|setup|data|analysis",\n'
            '      "priority": "low|medium|high",\n'
            '      "status": "draft",\n'
            '      "source_ref": "Bezugsdokument"\n'
            "    }\n"
            "  ],\n"
            '  "notes": ["Hinweis oder offene Frage"]\n'
            "}\n\n"
            "WICHTIG:\n"
            "- Beide Arrays (scenarios UND tasks) duerfen NICHT leer sein.\n"
            "- Leite aus jedem Szenario mindestens einen passenden Task ab (z. B. "
            "Umsetzung, Testdaten-Vorbereitung, Durchfuehrung, Auswertung).\n"
            "- Beschreibe Szenarien und Tasks konkret und handhabbar.\n\n"
            f"{answers_block}"
            "Anforderungsdokumente:\n"
            "----------------------------------------\n"
            f"{material}\n"
            "----------------------------------------\n"
        )

    @staticmethod
    def _extract_balanced_json_object(text: str) -> str:
        """Extract the first balanced `{...}` object substring from text."""
        start = text.find("{")
        if start == -1:
            snippet = text[:300].replace("\n", " ")
            raise ValueError(
                f"Die LLM-Antwort enthielt kein gültiges JSON (kein '{{' gefunden). "
                f"Ausschnitt der Antwort: {snippet!r}"
            )

        depth = 0
        for index in range(start, len(text)):
            char = text[index]
            if char == "{":
                depth += 1
            elif char == "}":
                depth -= 1
                if depth == 0:
                    return text[start:index + 1]

        snippet = text[:300].replace("\n", " ")
        raise ValueError(
            f"Die LLM-Antwort enthielt kein abgeschlossenes JSON-Objekt. "
            f"Ausschnitt der Antwort: {snippet!r}"
        )

    @classmethod
    def _parse_json(cls, raw: str) -> Dict[str, Any]:
        """Strip markdown code fences and parse the LLM JSON object robustly."""
        text = (raw or "").strip()
        text = re.sub(r"^```[a-zA-Z]*\s*", "", text)
        text = re.sub(r"\s*```$", "", text)

        candidate = cls._extract_balanced_json_object(text)
        try:
            data = json.loads(candidate)
        except Exception as exc:
            snippet = candidate[:300].replace("\n", " ")
            raise ValueError(
                f"Die LLM-Antwort enthielt kein gültiges JSON: {exc}. "
                f"Ausschnitt: {snippet!r}"
            ) from exc

        if not isinstance(data, dict):
            raise ValueError("Die LLM-Antwort war kein JSON-Objekt.")
        return data

    @classmethod
    def _coerce_scenario(cls, index: int, item: Any) -> GeneratedScenarioDTO:
        """Normalize a raw LLM scenario item into a GeneratedScenarioDTO."""
        if not isinstance(item, dict):
            item = {"name": str(item), "description": ""}

        criteria = item.get("criteria") or []
        if not isinstance(criteria, list):
            criteria = [criteria]

        return GeneratedScenarioDTO(
            ref=f"gen_s{index}",
            name=str(item.get("name") or f"Szenario {index}").strip(),
            description=str(item.get("description") or "").strip(),
            test_type=(str(item.get("test_type")) if item.get("test_type") else None),
            workload_type=(str(item.get("workload_type")) if item.get("workload_type") else None),
            criteria=[str(entry) for entry in criteria if str(entry).strip()],
            source_ref=(str(item.get("source_ref")) if item.get("source_ref") else None),
        )

    @classmethod
    def _coerce_task(cls, index: int, item: Any) -> GeneratedTaskDTO:
        """Normalize a raw LLM task item into a GeneratedTaskDTO."""
        if not isinstance(item, dict):
            item = {"title": str(item)}

        return GeneratedTaskDTO(
            ref=f"gen_t{index}",
            title=str(item.get("title") or f"Task {index}").strip(),
            description=(str(item.get("description")) if item.get("description") else None),
            type=str(item.get("type") or "scenario"),
            priority=str(item.get("priority") or "medium"),
            status=str(item.get("status") or "draft"),
            source_ref=(str(item.get("source_ref")) if item.get("source_ref") else None),
        )

    @classmethod
    def _derive_tasks_from_scenarios(
        cls, scenarios: List[GeneratedScenarioDTO]
    ) -> List[GeneratedTaskDTO]:
        """Derive fallback implementation and test-data tasks when the LLM omits tasks."""
        derived: List[GeneratedTaskDTO] = []
        idx = 1
        for scenario in scenarios:
            derived.append(GeneratedTaskDTO(
                ref=f"der_t{idx}",
                title=f'Flow \u201e{scenario.name}\u201c umsetzen',
                description=(
                    f'Den Flow fuer das Szenario \u201e{scenario.name}\u201c im Flow Studio vervollstaendigen '
                    f'(HTTP-Schritte, Assertions, Korrelationen). {scenario.description or ""}'.strip()
                ),
                type="scenario",
                priority="high",
                status="draft",
                source_ref=scenario.source_ref,
            ))
            idx += 1
            derived.append(GeneratedTaskDTO(
                ref=f"der_t{idx}",
                title=f'Testdaten fuer \u201e{scenario.name}\u201c vorbereiten',
                description="Notwendige Testdaten (Accounts, IDs, Payloads) fuer das Szenario bereitstellen.",
                type="data",
                priority="medium",
                status="draft",
                source_ref=scenario.source_ref,
            ))
            idx += 1
        return derived
