import uuid
from datetime import datetime
from typing import Optional, Dict, Any
from pydantic import BaseModel, Field


class SlaMetrics(BaseModel):
    scope: str = Field(default="both", description="Geltungsbereich: 'both', 'transaction' oder 'request'")
    p90_ms: Optional[int] = Field(default=None, description="90. Perzentil in Millisekunden")
    p95_ms: Optional[int] = Field(default=None, description="95. Perzentil in Millisekunden")
    p99_ms: Optional[int] = Field(default=None, description="99. Perzentil in Millisekunden")
    avg_ms: Optional[int] = Field(default=None, description="Durchschnittliche Antwortzeit in ms")
    max_ms: Optional[int] = Field(default=None, description="Maximale Antwortzeit in ms")
    ttfb_p95_ms: Optional[int] = Field(default=None, description="Server-Verarbeitungszeit / TTFB in ms")


class SlaTolerance(BaseModel):
    consecutive_breaches: int = Field(default=3, description="Anzahl aufeinanderfolgender Schwellwertverletzungen bis Alarm/Abbruch")
    warmup_grace_seconds: int = Field(default=15, description="Schonfrist nach Teststart ohne SLA-Abbruch (in Sekunden)")
    error_rate_percent: float = Field(default=1.0, description="Maximal tolerierte Fehlerrate in Prozent")
    abort_on_breach: bool = Field(default=False, description="Testlauf bei anhaltender Verletzung automatisch abbrechen")


class SlaClassCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    color: str = Field(default="#10b981", max_length=32)
    is_global: bool = Field(default=True)
    project_id: Optional[uuid.UUID] = None
    metrics: Dict[str, Any] = Field(default_factory=dict)
    tolerance: Dict[str, Any] = Field(default_factory=dict)


class SlaClassUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    color: Optional[str] = Field(default=None, max_length=32)
    is_global: Optional[bool] = None
    project_id: Optional[uuid.UUID] = None
    metrics: Optional[Dict[str, Any]] = None
    tolerance: Optional[Dict[str, Any]] = None


class SlaClassResponse(BaseModel):
    id: uuid.UUID
    owner_id: uuid.UUID
    project_id: Optional[uuid.UUID] = None
    name: str
    description: Optional[str] = None
    color: str
    is_global: bool
    metrics: Dict[str, Any]
    tolerance: Dict[str, Any]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
