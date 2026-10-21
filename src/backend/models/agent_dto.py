from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field
import uuid


class AgentRegisterRequest(BaseModel):
    agent_id: str = Field(..., min_length=1, max_length=64)
    hostname: str = Field(default="localhost")
    ip_address: str = Field(default="127.0.0.1")
    physical_ip: Optional[str] = Field(default=None, description="Reale Host/LAN IP des Rechners")
    agent_version: Optional[str] = Field(default="1.0.0", description="Version des Agent-Daemons")
    agent_type: str = Field(default="docker_linux")  # docker_linux, linux_vm, windows
    cpu_cores: int = Field(default=1, ge=1)
    memory_total_mb: int = Field(default=1024, ge=128)
    capabilities: Dict[str, Any] = Field(default_factory=dict)
    # z. B. {"engines": ["k6", "jmeter"], "k6_version": "0.49.0", "jmeter_version": "5.6.3", "max_vus": 5000}


class AgentHeartbeatRequest(BaseModel):
    agent_id: str
    status: str = Field(default="IDLE")  # IDLE, BOOKED, RUNNING, DRAINING
    cpu_pct: float = Field(default=0.0, ge=0.0, le=100.0)
    mem_pct: float = Field(default=0.0, ge=0.0, le=100.0)
    active_vus: int = Field(default=0, ge=0)
    active_run_id: Optional[str] = None
    extra_info: Optional[Dict[str, Any]] = None


class AgentResponse(BaseModel):
    id: str
    hostname: str
    ip_address: str
    physical_ip: Optional[str] = None
    agent_version: Optional[str] = "1.0.0"
    agent_type: str
    cpu_cores: int
    memory_total_mb: int
    capabilities_json: Dict[str, Any]
    group_name: str = "Default Group"
    groups: List[str] = Field(default_factory=lambda: ["Default Group"])
    notes: Optional[str] = ""
    config: Dict[str, Any] = Field(default_factory=dict)
    is_disabled: bool = False
    status: str
    is_online: bool
    active_run_id: Optional[str] = None
    current_metrics: Dict[str, Any] = Field(default_factory=dict)
    network_speed: str = "1 Gbit/s LAN"
    booking_info: Optional[Dict[str, Any]] = None
    last_heartbeat: datetime
    registered_at: datetime

    class Config:
        from_attributes = True


class UpdateAgentDetailsRequest(BaseModel):
    group_name: Optional[str] = None
    notes: Optional[str] = None
    config: Optional[Dict[str, Any]] = None
    is_disabled: Optional[bool] = None
    backlog_task_ids: Optional[List[str]] = None
    network_speed: Optional[str] = None


class CreateClusterGroupRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = ""
    network_speed: Optional[str] = "1 Gbit/s LAN"
    is_disabled: Optional[bool] = False
    disabled_reason: Optional[str] = None


class UpdateClusterGroupRequest(BaseModel):
    new_name: Optional[str] = None
    description: Optional[str] = None
    network_speed: Optional[str] = None
    is_disabled: Optional[bool] = None
    disabled_reason: Optional[str] = None
    apply_to_agents: Optional[bool] = False


class AgentBookingRequest(BaseModel):
    agent_ids: List[str]
    project_id: uuid.UUID
    start_time: datetime
    end_time: datetime
    run_id: Optional[str] = None


class AgentBookingResponse(BaseModel):
    id: uuid.UUID
    agent_id: str
    project_id: uuid.UUID
    booked_by: Optional[uuid.UUID]
    run_id: Optional[str]
    start_time: datetime
    end_time: datetime
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class InstallExecutorRequest(BaseModel):
    engine: str = Field(..., description="'k6' oder 'jmeter'")
