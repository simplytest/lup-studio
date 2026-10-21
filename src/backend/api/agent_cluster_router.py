import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.api.auth_router import get_current_user, security
from src.backend.models.auth_dto import UserResponse
from src.backend.models.agent_dto import (
    AgentRegisterRequest,
    AgentHeartbeatRequest,
    AgentResponse,
    AgentBookingRequest,
    AgentBookingResponse,
    InstallExecutorRequest,
    UpdateAgentDetailsRequest,
    CreateClusterGroupRequest,
    UpdateClusterGroupRequest
)
from src.backend.db.models import RegisteredAgent
from src.backend.services.agent_cluster_service import AgentClusterService

router = APIRouter(prefix="/api/v1/cluster", tags=["Agent Cluster"])


def get_optional_current_user(
    auth=Depends(security),
    db: Session = Depends(get_db)
) -> Optional[UserResponse]:
    if not auth or not auth.credentials:
        return None
    try:
        return get_current_user(auth, db)
    except Exception:
        return None


# ==============================================================================
# 1. AGENT LISTENER PORT & PROTOCOL ENDPOINTS (HANDSHAKE, REGISTER, HEARTBEAT)
# ==============================================================================

@router.get("/handshake")
def agent_handshake():
    """
    Dedizierter Cluster-Listener Handshake-Endpunkt.
    Wird vom Agenten beim Hochfahren aufgerufen, um Verbindungsparameter und Versionen abzugleichen.
    """
    return AgentClusterService.get_handshake_info()


@router.post("/agents/register", response_model=AgentResponse)
def register_agent(
    req: AgentRegisterRequest,
    db: Session = Depends(get_db)
):
    """
    Registriert einen Last-Agenten oder aktualisiert seine Hardware & Capabilities.
    Kein Benutzer-Token erforderlich, da sich der Dienst über den Cluster-Listener authentifiziert.
    """
    agent = AgentClusterService.register_agent(db, req)
    return AgentResponse(
        id=agent.id,
        hostname=agent.hostname,
        ip_address=agent.ip_address,
        agent_type=agent.agent_type,
        cpu_cores=agent.cpu_cores,
        memory_total_mb=agent.memory_total_mb,
        capabilities_json=agent.capabilities_json or {},
        status=agent.status,
        is_online=True,
        active_run_id=agent.active_run_id,
        current_metrics=agent.current_metrics_json or {},
        network_speed=(agent.capabilities_json or {}).get("network_speed") or "1 Gbit/s LAN",
        last_heartbeat=agent.last_heartbeat,
        registered_at=agent.registered_at
    )


@router.post("/agents/heartbeat")
def agent_heartbeat(
    req: AgentHeartbeatRequest,
    db: Session = Depends(get_db)
):
    """
    Periodischer Heartbeat des Agenten (alle 5 Sekunden).
    Überträgt CPU %, RAM %, aktive VUs und aktuellen Status.
    """
    return AgentClusterService.record_heartbeat(db, req)


# ==============================================================================
# 2. STUDIO MANAGEMENT & MONITORING ENDPOINTS
# ==============================================================================

@router.get("/agents", response_model=List[AgentResponse])
def list_cluster_agents(
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Liefert alle im Cluster registrierten Last-Agenten mit Live-Status für das Studio Web-UI.
    """
    return AgentClusterService.list_agents(db)


@router.get("/agents/available", response_model=List[AgentResponse])
def get_available_agents(
    start_time: datetime = Query(...),
    end_time: datetime = Query(...),
    engine: Optional[str] = Query(None, description="'k6' oder 'jmeter'"),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Prüft die Verfügbarkeit von Agenten für einen geplanten Timeframe (Scheduling).
    """
    return AgentClusterService.get_available_agents(db, start_time, end_time, engine)


@router.post("/agents/book", response_model=List[AgentBookingResponse])
def book_agents(
    req: AgentBookingRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Bucht Agenten verbindlich in PostgreSQL. Prüft atomar auf Kollisionen.
    """
    user_id = current_user.id if current_user else None
    try:
        return AgentClusterService.book_agents(db, user_id, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))


@router.post("/agents/release/{booking_id}")
def release_agent_booking(
    booking_id: uuid.UUID,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Gibt eine Buchung frei und setzt den Agenten wieder auf IDLE.
    """
    success = AgentClusterService.release_booking(db, booking_id)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Buchung nicht gefunden")
    return {"status": "ok", "message": "Buchung erfolgreich freigegeben"}


@router.post("/agents/{agent_id}/install-executor")
async def install_executor_on_agent(
    agent_id: str,
    req: InstallExecutorRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Wird vom Studio ausgelöst, wenn ein Agent ausgewählt wird und ein Executor (k6 / JMeter)
    auf der Maschine noch fehlt.
    """
    try:
        result = await AgentClusterService.trigger_install_executor(db, agent_id, req.engine)
        return result
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get("/groups")
def get_cluster_groups(
    db: Session = Depends(get_db)
):
    """Liefert alle bekannten Agenten-Gruppen samt Anzahl zurück."""
    return AgentClusterService.get_cluster_groups(db)


@router.post("/groups")
def create_cluster_group(
    req: CreateClusterGroupRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Erstellt eine neue Gruppe persistent in der Datenbank."""
    try:
        return AgentClusterService.create_cluster_group(db, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.patch("/groups/{group_name}")
def update_cluster_group(
    group_name: str,
    req: UpdateClusterGroupRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Aktualisiert Gruppen-Metadaten und vererbt diese optional an alle Agenten."""
    try:
        return AgentClusterService.update_cluster_group(db, group_name, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.delete("/groups/{group_name}")
def delete_cluster_group(
    group_name: str,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Löscht eine Gruppe und ordnet vorhandene Agenten der 'Default Group' zu."""
    try:
        return AgentClusterService.delete_cluster_group(db, group_name)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))



class UpdateGroupsRequest(BaseModel):
    groups: List[str] = Field(default_factory=list)


@router.post("/agents/{agent_id}/groups")
def update_agent_groups(
    agent_id: str,
    req: UpdateGroupsRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Aktualisiert die 1:1 Gruppen-Zuweisung für einen Agenten."""
    try:
        agent = AgentClusterService.update_agent_groups(db, agent_id, req.groups)
        return {
            "status": "ok",
            "agent_id": agent.id,
            "group_name": getattr(agent, "group_name", "Default Group"),
            "groups": [getattr(agent, "group_name", "Default Group")]
        }
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.patch("/agents/{agent_id}", response_model=AgentResponse)
def update_agent_details(
    agent_id: str,
    req: UpdateAgentDetailsRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Aktualisiert 1:1 Gruppe, Notizen, Workspace-Konfiguration (Root Folder, Retention, Transfer, Cleanup) oder Deaktivierung."""
    try:
        agent = AgentClusterService.update_agent_details(db, agent_id, req)
        agents = AgentClusterService.list_agents(db)
        found = next((a for a in agents if a.id == agent.id), None)
        if not found:
            raise HTTPException(status_code=404, detail="Agent nicht gefunden")
        return found
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.post("/agents/{agent_id}/restart")
async def restart_agent(
    agent_id: str,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Löst einen Neustart des Lasttest-Agenten aus."""
    try:
        result = await AgentClusterService.restart_agent(db, agent_id)
        return result
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.post("/agents/{agent_id}/toggle-disabled")
def toggle_agent_disabled(
    agent_id: str,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Deaktiviert oder aktiviert einen Lasttest-Agenten."""
    try:
        agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == agent_id).first()
        if not agent:
            raise ValueError(f"Agent '{agent_id}' nicht gefunden.")
        new_disabled = not bool(agent.is_disabled)
        req = UpdateAgentDetailsRequest(is_disabled=new_disabled)
        updated = AgentClusterService.update_agent_details(db, agent_id, req)
        return {"status": "ok", "agent_id": updated.id, "is_disabled": updated.is_disabled, "status_text": updated.status}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


class ExecAgentCommandRequest(BaseModel):
    command: str = Field(..., description="Auszuführender Shell-Befehl (z.B. mkdir, ls, df, k6, top)")
    cwd: Optional[str] = Field(None, description="Arbeitsverzeichnis auf dem Agenten")
    timeout_seconds: int = Field(30, ge=1, le=120, description="Timeout in Sekunden")


@router.post("/agents/{agent_id}/exec")
async def execute_agent_command(
    agent_id: str,
    req: ExecAgentCommandRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Führt einen interaktiven Terminal-/Shell-Befehl auf dem Agenten aus."""
    try:
        result = await AgentClusterService.execute_command_on_agent(
            db=db,
            agent_id=agent_id,
            command=req.command,
            cwd=req.cwd,
            timeout_seconds=req.timeout_seconds
        )
        return result
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get("/agents/{agent_id}/logs")
async def get_agent_logs(
    agent_id: str,
    lines: int = Query(150, ge=10, le=1000),
    source: str = Query("ALL"),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Liefert Live-Logs des Agenten (Daemon-Logs, aktive Lastlauf-Ausgaben oder Telemetrie)."""
    try:
        return await AgentClusterService.get_agent_logs(
            db=db,
            agent_id=agent_id,
            lines=lines,
            source=source
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))

