from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field


class LlmCompleteRequest(BaseModel):
    """Anfrage an das bevorzugte LLM."""

    model_config = ConfigDict(populate_by_name=True)

    prompt: str
    json_schema: Optional[Dict[str, Any]] = Field(default=None, alias="jsonSchema")


class LlmCompleteResponse(BaseModel):
    text: str
    provider: str
    model: str


class LlmTestRequest(BaseModel):
    """Verbindungstest; ohne Angaben werden die gespeicherten Einstellungen genutzt."""

    provider: Optional[str] = None
    config: Optional[Dict[str, Any]] = None


class LlmTestResponse(BaseModel):
    ok: bool
    provider: str
    label: str
    model: str
    models: List[str] = []
    message: str
