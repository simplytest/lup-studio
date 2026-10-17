"""
run_config_dto.py
DTO-Modelle für luprun-Konfigurationen (CI/CD, Jenkins, Automation).
Definiert die portable Run-Konfiguration für lokale und verteilte Lasttests.
"""

from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class SlaRuleDto(BaseModel):
    metric: str = Field(..., description="Zu prüfende Metrik, z.B. http_req_duration_p95, error_rate, checks_passed")
    operator: str = Field("<", description="Vergleichsoperator: <, <=, >, >=, ==")
    threshold: float = Field(..., description="Schwellenwert (z.B. 500 für ms oder 1.0 für %)")
    unit: Optional[str] = Field(None, description="Einheit (ms, %, req/s)")


class SlaResultDto(BaseModel):
    metric: str
    operator: str
    threshold: float
    actual_value: Optional[float] = None
    passed: bool
    message: str


class LoadProfileDto(BaseModel):
    vus: int = Field(1, ge=1, description="Anzahl gleichzeitiger Virtual Users (VUs)")
    duration: str = Field("60s", description="Testdauer, z.B. 30s, 5m, 1h")
    ramp_up: Optional[str] = Field(None, description="Ramp-Up Zeit, z.B. 10s, 1m")
    iterations: Optional[int] = Field(None, ge=1, description="Optionale feste Iterationsanzahl")


class ClusterConfigDto(BaseModel):
    enabled: bool = Field(False, description="Verteiltes Cluster nutzen")
    agents_count: int = Field(1, ge=1, description="Benötigte Anzahl Agenten")
    agent_ids: Optional[List[str]] = Field(None, description="Explizit gebuchte oder gewählte Agent-IDs")
    tags: Optional[List[str]] = Field(None, description="Tags zur Filterung von Agenten, z.B. ['linux', 'docker']")


class LuprunConfig(BaseModel):
    version: str = Field("1.0", description="Schema-Version")
    name: str = Field("Lasttest Ausführung", description="Name des Testlaufs / Szenarios")
    project: str = Field(..., description="Projekt-Name oder Projekt-UUID")
    script: str = Field(..., description="Pfad zum Skript relativ zum Projekt oder Skriptname")
    engine: Optional[str] = Field(None, description="Last-Engine: k6 oder jmeter (wird bei None aus Dateiendung ermittelt)")
    execution_mode: str = Field("local", description="Ausführungsmodus: 'local' oder 'cluster'")
    load_profile: LoadProfileDto = Field(default_factory=LoadProfileDto)
    cluster: Optional[ClusterConfigDto] = Field(default_factory=ClusterConfigDto)
    slas: Optional[List[SlaRuleDto]] = Field(default_factory=list, description="Quality-Gates / SLAs für Jenkins Pipeline Abbruch")
    env: Optional[Dict[str, str]] = Field(default_factory=dict, description="Umgebungsvariablen für die Ausführung")
    data_pools: Optional[Dict[str, str]] = Field(default_factory=dict, description="Testdatenpool Zuordnungen (Redis)")


class CiTriggerRequest(BaseModel):
    config: Optional[LuprunConfig] = None
    wait: bool = Field(True, description="Auf Beendigung warten und SLAs sofort auswerten (Standard für CI/CD)")
    timeout_seconds: int = Field(3600, ge=10, le=86400, description="Maximales Timeout für CI Wartezeit")


class CiRunStatusResponse(BaseModel):
    run_id: str
    status: str # "pending", "running", "completed", "failed", "aborted"
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    duration_seconds: Optional[float] = None
    engine: str
    script_name: str
    metrics_summary: Optional[Dict[str, Any]] = None
    sla_passed: bool = True
    sla_results: List[SlaResultDto] = []
    junit_xml_available: bool = False
    console_logs: Optional[List[str]] = None
