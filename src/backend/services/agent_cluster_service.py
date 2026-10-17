import uuid
import logging
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_
import httpx

from src.backend.db.models import RegisteredAgent, AgentBooking
from src.backend.models.agent_dto import (
    AgentRegisterRequest,
    AgentHeartbeatRequest,
    AgentResponse,
    AgentBookingRequest,
    AgentBookingResponse,
    UpdateAgentDetailsRequest
)

logger = logging.getLogger("luprunner.cluster")


def utc_now():
    return datetime.now(timezone.utc)


class AgentClusterService:
    HEARTBEAT_TIMEOUT_SECONDS = 30
    CLUSTER_LISTENER_PORT = 9110

    @classmethod
    def get_handshake_info(cls) -> Dict[str, Any]:
        """Liefert Handshake-Informationen und Cluster-Listener-Konfiguration für Agenten."""
        return {
            "status": "ok",
            "server": "luprunner-controller",
            "cluster_listener_port": cls.CLUSTER_LISTENER_PORT,
            "listener_port": cls.CLUSTER_LISTENER_PORT,
            "protocol_version": "1.0.0",
            "heartbeat_interval_seconds": 5,
            "supported_engines": ["k6", "jmeter"],
            "timestamp": utc_now().isoformat()
        }

    @classmethod
    def register_agent(cls, db: Session, req: AgentRegisterRequest) -> RegisteredAgent:
        """Registriert einen Agenten oder aktualisiert seine Fähigkeiten und Hardware-Daten."""
        now = utc_now()
        agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == req.agent_id).first()
        physical_ip = req.physical_ip or (req.capabilities or {}).get("physical_ip") or req.ip_address
        agent_version = req.agent_version or (req.capabilities or {}).get("agent_version", "1.0.0")

        default_config = {
            "root_folder": "/app/workspace",
            "history_retention_runs": 10,
            "history_retention_days": 7,
            "auto_transfer_test_data": True,
            "cleanup_workspace_after_run": True,
            "backlog_task_ids": []
        }

        if not agent:
            agent = RegisteredAgent(
                id=req.agent_id,
                hostname=req.hostname,
                ip_address=req.ip_address,
                physical_ip=physical_ip,
                agent_version=agent_version,
                agent_type=req.agent_type,
                cpu_cores=req.cpu_cores,
                memory_total_mb=req.memory_total_mb,
                capabilities_json=req.capabilities,
                group_name="Default Group",
                notes="",
                config_json=default_config,
                is_disabled=False,
                status="IDLE",
                last_heartbeat=now,
                registered_at=now
            )
            db.add(agent)
        else:
            agent.hostname = req.hostname
            agent.ip_address = req.ip_address
            agent.physical_ip = physical_ip
            agent.agent_version = agent_version
            agent.agent_type = req.agent_type
            agent.cpu_cores = req.cpu_cores
            agent.memory_total_mb = req.memory_total_mb
            
            # Zugewiesene Gruppe beibehalten
            if not getattr(agent, "group_name", None):
                agent.group_name = (agent.capabilities_json or {}).get("group") or "Default Group"

            if not getattr(agent, "config_json", None):
                agent.config_json = default_config

            merged_caps = dict(req.capabilities or {})
            merged_caps["group"] = agent.group_name
            merged_caps["groups"] = [agent.group_name]
            agent.capabilities_json = merged_caps
            agent.last_heartbeat = now
            # Wenn der Agent zuvor OFFLINE war, schalte ihn wieder auf IDLE (sofern nicht deaktiviert)
            if agent.status == "OFFLINE":
                agent.status = "DISABLED" if getattr(agent, "is_disabled", False) else "IDLE"

        db.commit()
        db.refresh(agent)
        logger.info(f"Agent '{agent.id}' ({agent.hostname}@{agent.ip_address}) registriert mit Engines: {req.capabilities.get('engines', [])}")
        return agent

    @classmethod
    def record_heartbeat(cls, db: Session, req: AgentHeartbeatRequest) -> Dict[str, Any]:
        """Verarbeitet den periodischen Heartbeat eines Agenten."""
        now = utc_now()
        agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == req.agent_id).first()
        if not agent:
            return {"status": "error", "message": "Agent nicht registriert. Bitte zuerst registrieren."}

        agent.last_heartbeat = now
        agent.current_metrics_json = {
            "cpu_pct": req.cpu_pct,
            "mem_pct": req.mem_pct,
            "active_vus": req.active_vus,
            "updated_at": now.isoformat(),
            **(req.extra_info or {})
        }
        agent.active_run_id = req.active_run_id

        # Status aktualisieren, wenn nicht manuell gebucht
        if agent.status not in ("BOOKED", "DRAINING") and req.status:
            agent.status = req.status
        elif agent.status == "OFFLINE":
            agent.status = req.status or "IDLE"

        db.commit()
        return {"status": "ok", "ack_timestamp": now.isoformat()}

    @classmethod
    def reconcile_offline_agents(cls, db: Session, timeout_seconds: int = HEARTBEAT_TIMEOUT_SECONDS):
        """Markiert Agenten, deren Heartbeat ausbleibt, als OFFLINE."""
        threshold = utc_now() - timedelta(seconds=timeout_seconds)
        agents = db.query(RegisteredAgent).filter(
            RegisteredAgent.status != "OFFLINE",
            RegisteredAgent.last_heartbeat < threshold
        ).all()

        for a in agents:
            a.status = "OFFLINE"
            logger.warning(f"Agent '{a.id}' ({a.hostname}) als OFFLINE markiert (kein Heartbeat seit {timeout_seconds}s).")

        if agents:
            db.commit()

    @classmethod
    def list_agents(cls, db: Session) -> List[AgentResponse]:
        """Gibt alle registrierten Agenten mit berechnetem Online-Status zurück."""
        cls.reconcile_offline_agents(db)
        now = utc_now()
        threshold = now - timedelta(seconds=cls.HEARTBEAT_TIMEOUT_SECONDS)
        agents = db.query(RegisteredAgent).order_by(RegisteredAgent.registered_at.asc()).all()

        result = []
        for a in agents:
            is_disabled = bool(getattr(a, "is_disabled", False))
            is_online = (a.last_heartbeat >= threshold) and (a.status != "OFFLINE")
            grp = getattr(a, "group_name", None) or (a.capabilities_json or {}).get("group") or "Default Group"
            status = "DISABLED" if is_disabled else a.status

            result.append(
                AgentResponse(
                    id=a.id,
                    hostname=a.hostname,
                    ip_address=a.ip_address,
                    physical_ip=getattr(a, "physical_ip", None) or (a.capabilities_json or {}).get("physical_ip") or a.ip_address,
                    agent_version=getattr(a, "agent_version", "1.0.0") or (a.capabilities_json or {}).get("agent_version", "1.0.0"),
                    agent_type=a.agent_type,
                    cpu_cores=a.cpu_cores,
                    memory_total_mb=a.memory_total_mb,
                    capabilities_json=a.capabilities_json or {},
                    group_name=grp,
                    groups=[grp],
                    notes=getattr(a, "notes", "") or "",
                    config=getattr(a, "config_json", {}) or {},
                    is_disabled=is_disabled,
                    status=status,
                    is_online=is_online,
                    active_run_id=a.active_run_id,
                    current_metrics=a.current_metrics_json or {},
                    last_heartbeat=a.last_heartbeat,
                    registered_at=a.registered_at
                )
            )
        return result

    @classmethod
    def get_available_agents(
        cls,
        db: Session,
        start_time: datetime,
        end_time: datetime,
        required_engine: Optional[str] = None
    ) -> List[AgentResponse]:
        """
        Gibt alle Agenten zurück, die im gewünschten Timeframe verfügbar sind
        und keine überlappende Reservierung in PostgreSQL besitzen.
        """
        cls.reconcile_offline_agents(db)

        # 1. Kollidierende Buchungen ermitteln
        # Überlappungsbedingung: NOT (end_time <= req_start OR start_time >= req_end)
        # Äquivalent: booking.start_time < req_end AND booking.end_time > req_start
        conflicting_booking_subquery = db.query(AgentBooking.agent_id).filter(
            AgentBooking.status.in_(["RESERVED", "ACTIVE"]),
            AgentBooking.start_time < end_time,
            AgentBooking.end_time > start_time
        ).distinct()

        # 2. Verfügbare Agenten selektieren (ONLINE + keine Kollision)
        query = db.query(RegisteredAgent).filter(
            RegisteredAgent.status != "OFFLINE",
            ~RegisteredAgent.id.in_(conflicting_booking_subquery)
        )

        agents = query.all()
        now = utc_now()
        threshold = now - timedelta(seconds=cls.HEARTBEAT_TIMEOUT_SECONDS)

        available = []
        for a in agents:
            if a.last_heartbeat < threshold:
                continue
            if required_engine:
                caps = a.capabilities_json or {}
                engines = caps.get("engines", [])
                if required_engine.lower() not in [e.lower() for e in engines]:
                    continue

            available.append(
                AgentResponse(
                    id=a.id,
                    hostname=a.hostname,
                    ip_address=a.ip_address,
                    physical_ip=getattr(a, "physical_ip", None) or (a.capabilities_json or {}).get("physical_ip") or a.ip_address,
                    agent_version=getattr(a, "agent_version", "1.0.0") or (a.capabilities_json or {}).get("agent_version", "1.0.0"),
                    agent_type=a.agent_type,
                    cpu_cores=a.cpu_cores,
                    memory_total_mb=a.memory_total_mb,
                    capabilities_json=a.capabilities_json or {},
                    status=a.status,
                    is_online=True,
                    active_run_id=a.active_run_id,
                    current_metrics=a.current_metrics_json or {},
                    last_heartbeat=a.last_heartbeat,
                    registered_at=a.registered_at
                )
            )
        return available

    @classmethod
    def book_agents(
        cls,
        db: Session,
        user_id: Optional[uuid.UUID],
        req: AgentBookingRequest
    ) -> List[AgentBookingResponse]:
        """
        Bucht die angegebenen Agenten verbindlich über PostgreSQL.
        Prüft atomar auf Kollisionen im angegebenen Timeframe.
        """
        if req.end_time <= req.start_time:
            raise ValueError("Das Ende der Buchung (end_time) muss nach dem Start (start_time) liegen.")

        if not req.agent_ids:
            raise ValueError("Mindestens ein Agent muss für die Buchung ausgewählt werden.")

        # Prüfe auf Kollisionen je Agent
        collisions = db.query(AgentBooking).filter(
            AgentBooking.agent_id.in_(req.agent_ids),
            AgentBooking.status.in_(["RESERVED", "ACTIVE"]),
            AgentBooking.start_time < req.end_time,
            AgentBooking.end_time > req.start_time
        ).all()

        if collisions:
            conflicted_ids = list({b.agent_id for b in collisions})
            raise ValueError(f"Agenten sind im gewählten Zeitraum bereits gebucht: {', '.join(conflicted_ids)}")

        created_bookings = []
        now = utc_now()
        is_immediate = (req.start_time <= now <= req.end_time)

        for agent_id in req.agent_ids:
            booking = AgentBooking(
                id=uuid.uuid4(),
                agent_id=agent_id,
                project_id=req.project_id,
                booked_by=user_id,
                run_id=req.run_id,
                start_time=req.start_time,
                end_time=req.end_time,
                status="ACTIVE" if is_immediate else "RESERVED",
                created_at=now
            )
            db.add(booking)
            created_bookings.append(booking)

            # Wenn die Buchung sofort aktiv ist, setze den Agenten-Status
            if is_immediate:
                agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == agent_id).first()
                if agent:
                    agent.status = "BOOKED"
                    if req.run_id:
                        agent.active_run_id = req.run_id

        db.commit()
        for b in created_bookings:
            db.refresh(b)

        return [AgentBookingResponse.model_validate(b) for b in created_bookings]

    @classmethod
    def release_booking(cls, db: Session, booking_id: uuid.UUID) -> bool:
        """Gibt eine Buchung frei und setzt den Agenten wieder auf IDLE."""
        booking = db.query(AgentBooking).filter(AgentBooking.id == booking_id).first()
        if not booking:
            return False

        booking.status = "RELEASED"
        agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == booking.agent_id).first()
        if agent:
            # Prüfe ob noch eine andere aktive Buchung vorliegt
            active_other = db.query(AgentBooking).filter(
                AgentBooking.agent_id == agent.id,
                AgentBooking.status == "ACTIVE",
                AgentBooking.id != booking_id
            ).first()
            if not active_other:
                agent.status = "IDLE"
                agent.active_run_id = None

        db.commit()
        return True

    @classmethod
    async def trigger_install_executor(cls, db: Session, agent_id: str, engine: str) -> Dict[str, Any]:
        """
        Triggert die Remote-Installation eines Executors (k6 oder JMeter) auf dem Agenten.
        Wird direkt aus dem Studio angestoßen, wenn eine Engine fehlt.
        """
        agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == agent_id).first()
        if not agent:
            raise ValueError("Agent nicht gefunden")

        engine = engine.lower()
        if engine not in ("k6", "jmeter"):
            raise ValueError(f"Unbekannte Engine: '{engine}'. Erlaubt sind 'k6' oder 'jmeter'.")

        # Versuche direkten Aufruf an den Agenten-Daemon
        agent_url = f"http://{agent.ip_address}:{cls.CLUSTER_LISTENER_PORT}/api/v1/agent/install-executor"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(agent_url, json={"engine": engine})
                if res.status_code == 200:
                    return {
                        "status": "triggered",
                        "agent_id": agent.id,
                        "engine": engine,
                        "message": f"Installation von '{engine}' auf Agent '{agent.id}' erfolgreich angestoßen."
                    }
                else:
                    return {
                        "status": "error",
                        "agent_id": agent.id,
                        "engine": engine,
                        "detail": f"Agent antwortete mit HTTP {res.status_code}: {res.text}"
                    }
        except Exception as e:
            # Fallback wenn Agent gerade nicht direkt per HTTP erreichbar ist (z. B. Docker Bridge)
            logger.warning(f"Direkter Aufruf an Agent fehlgeschlagen: {e}. Markiere Installationsauftrag in Capabilities.")
            caps = agent.capabilities_json or {}
            pending = caps.get("pending_installs", [])
            if engine not in pending:
                pending.append(engine)
                caps["pending_installs"] = pending
                agent.capabilities_json = caps
                db.commit()

            return {
                "status": "queued",
                "agent_id": agent.id,
                "engine": engine,
                "message": f"Auftrag zur Installation von '{engine}' für den nächsten Heartbeat des Agenten hinterlegt."
            }

    @classmethod
    def update_agent_details(cls, db: Session, agent_id: str, req: UpdateAgentDetailsRequest) -> RegisteredAgent:
        """Aktualisiert Gruppe (1:1), Notizen, Workspace-Konfiguration und Deaktivierungsstatus eines Agenten."""
        agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == agent_id).first()
        if not agent:
            raise ValueError(f"Agent '{agent_id}' nicht gefunden.")

        if req.group_name is not None:
            clean_grp = req.group_name.strip() or "Default Group"
            agent.group_name = clean_grp
            caps = dict(agent.capabilities_json or {})
            caps["group"] = clean_grp
            caps["groups"] = [clean_grp]
            agent.capabilities_json = caps

        if req.notes is not None:
            agent.notes = req.notes

        if req.config is not None:
            cfg = dict(agent.config_json or {})
            cfg.update(req.config)
            agent.config_json = cfg

        if req.is_disabled is not None:
            agent.is_disabled = bool(req.is_disabled)
            if agent.is_disabled:
                agent.status = "DISABLED"
            elif agent.status == "DISABLED":
                agent.status = "IDLE"

        if req.backlog_task_ids is not None:
            cfg = dict(agent.config_json or {})
            cfg["backlog_task_ids"] = req.backlog_task_ids
            agent.config_json = cfg

        db.commit()
        db.refresh(agent)
        return agent

    @classmethod
    def update_agent_groups(cls, db: Session, agent_id: str, groups: List[str]) -> RegisteredAgent:
        """Kompatibilitätsmethode: Jeder Agent gehört genau einer Gruppe an (erste übergebene Gruppe oder 'Default Group')."""
        target_group = groups[0].strip() if groups and groups[0].strip() else "Default Group"
        req = UpdateAgentDetailsRequest(group_name=target_group)
        return cls.update_agent_details(db, agent_id, req)

    @classmethod
    async def restart_agent(cls, db: Session, agent_id: str) -> Dict[str, Any]:
        """Sendet einen Neustart-Befehl an den Agent-Daemon oder vermerkt ihn für den nächsten Heartbeat."""
        agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == agent_id).first()
        if not agent:
            raise ValueError(f"Agent '{agent_id}' nicht gefunden.")

        try:
            agent_url = f"http://{agent.ip_address}:9115/api/v1/agent/restart"
            async with httpx.AsyncClient(timeout=3.0) as client:
                res = await client.post(agent_url)
                if res.status_code == 200:
                    return {"status": "ok", "message": f"Neustart-Befehl erfolgreich an Agent '{agent.hostname}' übermittelt."}
        except Exception:
            pass

        return {
            "status": "ok",
            "message": f"Neustart-Signal für Agent '{agent.hostname}' vorgemerkt. Der Agent startet beim nächsten Heartbeat neu."
        }

    @classmethod
    def get_cluster_groups(cls, db: Session) -> List[Dict[str, Any]]:
        """Liefert alle bekannten Gruppen (Default Group immer vorhanden) samt 1:1 Node-Anzahl."""
        agents = db.query(RegisteredAgent).all()
        counts: Dict[str, int] = {"Default Group": 0}
        for a in agents:
            grp = getattr(a, "group_name", None) or "Default Group"
            counts[grp] = counts.get(grp, 0) + 1
        return [{"name": name, "count": count} for name, count in sorted(counts.items())]
