import uuid
from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field


class ScriptDistributionItem(BaseModel):
    script_id: str
    script_name: str
    engine: str = "k6"  # k6, jmeter
    weight: int = 100   # Prozentualer Anteil (1-100)
    target_vus: Optional[int] = None
    target_tps: Optional[int] = None
    agent_id: Optional[str] = None  # None = auto balance


class StageItem(BaseModel):
    duration: str  # z. B. "2m", "10m", "30s"
    target: int    # Ziel-VUs oder Ziel-TPS


class CircuitBreakerConfig(BaseModel):
    max_error_rate_pct: int = 10
    abort_on_exhausted: bool = True
    consecutive_error_seconds: int = 30


class LoadtestScenarioDTO(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    description: Optional[str] = None
    test_type: str = "baseline"  # smoke, baseline, stress, spike, soak, arrival_rate, custom
    workload_type: str = "vus"   # vus, arrival_rate
    target_vus: int = 100
    target_tps: Optional[int] = None
    duration_minutes: int = 15
    startup_duration: Optional[str] = "2m"
    teardown_duration: Optional[str] = "2m"
    stages: List[Dict[str, Any]] = Field(default_factory=list)
    scripts_distribution: List[Dict[str, Any]] = Field(default_factory=list)
    sla_class_ids: List[str] = Field(default_factory=list)
    agent_allocation_mode: str = "auto"  # auto, manual, local
    circuit_breaker: Dict[str, Any] = Field(default_factory=dict)
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class CreateLoadtestScenarioRequest(BaseModel):
    name: str
    description: Optional[str] = None
    test_type: str = "baseline"
    workload_type: str = "vus"
    target_vus: int = 100
    target_tps: Optional[int] = None
    duration_minutes: int = 15
    startup_duration: Optional[str] = "2m"
    teardown_duration: Optional[str] = "2m"
    stages: List[Dict[str, Any]] = Field(default_factory=list)
    scripts_distribution: List[Dict[str, Any]] = Field(default_factory=list)
    sla_class_ids: List[str] = Field(default_factory=list)
    agent_allocation_mode: str = "auto"
    circuit_breaker: Optional[Dict[str, Any]] = None


class UpdateLoadtestScenarioRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    test_type: Optional[str] = None
    workload_type: Optional[str] = None
    target_vus: Optional[int] = None
    target_tps: Optional[int] = None
    duration_minutes: Optional[int] = None
    startup_duration: Optional[str] = None
    teardown_duration: Optional[str] = None
    stages: Optional[List[Dict[str, Any]]] = None
    scripts_distribution: Optional[List[Dict[str, Any]]] = None
    sla_class_ids: Optional[List[str]] = None
    agent_allocation_mode: Optional[str] = None
    circuit_breaker: Optional[Dict[str, Any]] = None


class ScenarioCapacityPreviewRequest(BaseModel):
    target_vus: int = 100
    duration_minutes: int = 15
    workload_type: str = "vus"
    scripts_distribution: List[Dict[str, Any]] = Field(default_factory=list)
    agent_allocation_mode: str = "auto"


class ScenarioCapacityPreviewResponse(BaseModel):
    total_vus: int
    estimated_ram_mb: int
    estimated_cpu_cores: float
    jmeter_scripts_count: int
    k6_scripts_count: int
    available_agents_count: int
    allocation_plan: List[Dict[str, Any]] = Field(default_factory=list)
    data_pools_budget: List[Dict[str, Any]] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
