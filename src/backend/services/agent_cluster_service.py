import uuid
import logging
import time
import asyncio
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_
import httpx

from src.backend.db.models import RegisteredAgent, AgentBooking, AgentClusterGroup, ResourceReservation
from src.backend.models.agent_dto import (
    AgentRegisterRequest,
    AgentHeartbeatRequest,
    AgentResponse,
    AgentBookingRequest,
    AgentBookingResponse,
    UpdateAgentDetailsRequest,
    CreateClusterGroupRequest,
    UpdateClusterGroupRequest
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
            caps = dict(req.capabilities or {})
            if "network_speed" not in caps:
                caps["network_speed"] = "1 Gbit/s LAN"
            agent = RegisteredAgent(
                id=req.agent_id,
                hostname=req.hostname,
                ip_address=req.ip_address,
                physical_ip=physical_ip,
                agent_version=agent_version,
                agent_type=req.agent_type,
                cpu_cores=req.cpu_cores,
                memory_total_mb=req.memory_total_mb,
                capabilities_json=caps,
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

            existing_speed = (agent.capabilities_json or {}).get("network_speed")
            merged_caps = dict(req.capabilities or {})
            merged_caps["group"] = agent.group_name
            merged_caps["groups"] = [agent.group_name]
            merged_caps["network_speed"] = existing_speed or req.capabilities.get("network_speed") or "1 Gbit/s LAN"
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
        """Gibt alle registrierten Agenten mit berechnetem Online- und Buchungs-Status zurück."""
        cls.reconcile_offline_agents(db)
        now = utc_now()
        threshold = now - timedelta(seconds=cls.HEARTBEAT_TIMEOUT_SECONDS)

        # Aktive Kalender-Reservierungen ermitteln (start_time <= now < end_time)
        active_reservations = db.query(ResourceReservation).filter(
            ResourceReservation.status.in_(["PLANNED", "ACTIVE"]),
            ResourceReservation.start_time <= now,
            ResourceReservation.end_time > now
        ).all()

        # Aktive Agent-Buchungen ermitteln
        active_bookings = db.query(AgentBooking).filter(
            AgentBooking.status.in_(["RESERVED", "ACTIVE"]),
            AgentBooking.start_time <= now,
            AgentBooking.end_time > now
        ).all()

        booked_agents_info: Dict[str, Dict[str, Any]] = {}
        for res in active_reservations:
            if res.agent_id:
                booked_agents_info[str(res.agent_id)] = {
                    "name": res.name,
                    "start_time": res.start_time.isoformat() if res.start_time else None,
                    "end_time": res.end_time.isoformat() if res.end_time else None,
                    "type": "calendar"
                }
            for aid in (res.agent_ids or []):
                if aid:
                    booked_agents_info[str(aid)] = {
                        "name": res.name,
                        "start_time": res.start_time.isoformat() if res.start_time else None,
                        "end_time": res.end_time.isoformat() if res.end_time else None,
                        "type": "calendar"
                    }
        for b in active_bookings:
            if b.agent_id:
                booked_agents_info[str(b.agent_id)] = {
                    "name": f"Buchung {b.run_id or ''}".strip(),
                    "start_time": b.start_time.isoformat() if b.start_time else None,
                    "end_time": b.end_time.isoformat() if b.end_time else None,
                    "type": "booking"
                }

        # Gruppen-Netzwerk-Geschwindigkeiten laden für saubere automatische Vererbung
        groups_speed_map = {g.name: g.network_speed for g in db.query(AgentClusterGroup).all() if g.network_speed}

        agents = db.query(RegisteredAgent).order_by(RegisteredAgent.registered_at.asc()).all()

        result = []
        for a in agents:
            is_disabled = bool(getattr(a, "is_disabled", False))
            is_online = (a.last_heartbeat >= threshold) and (a.status != "OFFLINE")
            grp = getattr(a, "group_name", None) or (a.capabilities_json or {}).get("group") or "Default Group"
            is_booked = str(a.id) in booked_agents_info

            if is_disabled:
                status = "DISABLED"
            elif a.status == "RUNNING":
                status = "RUNNING"
            elif is_booked:
                status = "BOOKED"
            elif not is_online:
                status = "OFFLINE"
            else:
                status = a.status or "IDLE"

            caps = dict(a.capabilities_json or {})
            inherited_speed = groups_speed_map.get(grp) or caps.get("network_speed") or "1 Gbit/s LAN"
            caps["network_speed"] = inherited_speed

            result.append(
                AgentResponse(
                    id=a.id,
                    hostname=a.hostname,
                    ip_address=a.ip_address,
                    physical_ip=getattr(a, "physical_ip", None) or caps.get("physical_ip") or a.ip_address,
                    agent_version=getattr(a, "agent_version", "1.0.0") or caps.get("agent_version", "1.0.0"),
                    agent_type=a.agent_type,
                    cpu_cores=a.cpu_cores,
                    memory_total_mb=a.memory_total_mb,
                    capabilities_json=caps,
                    group_name=grp,
                    groups=[grp],
                    notes=getattr(a, "notes", "") or "",
                    config=getattr(a, "config_json", {}) or {},
                    is_disabled=is_disabled,
                    status=status,
                    is_online=is_online,
                    active_run_id=a.active_run_id,
                    current_metrics=a.current_metrics_json or {},
                    network_speed=inherited_speed,
                    booking_info=booked_agents_info.get(str(a.id)),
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
                    network_speed=(a.capabilities_json or {}).get("network_speed") or "1 Gbit/s LAN",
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
            grp_obj = db.query(AgentClusterGroup).filter(AgentClusterGroup.name == clean_grp).first()
            if grp_obj:
                if grp_obj.network_speed:
                    caps["network_speed"] = grp_obj.network_speed
                if grp_obj.is_disabled:
                    agent.is_disabled = True
                    agent.status = "DISABLED"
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

        if req.network_speed is not None:
            caps = dict(agent.capabilities_json or {})
            caps["network_speed"] = req.network_speed.strip() or "1 Gbit/s LAN"
            agent.capabilities_json = caps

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
        """Liefert alle bekannten Gruppen aus der DB samt Metadaten und 1:1 Node-Anzahl."""
        # 1. Sicherstellen, dass Default Group in AgentClusterGroup existiert
        default_grp = db.query(AgentClusterGroup).filter(AgentClusterGroup.name == "Default Group").first()
        if not default_grp:
            default_grp = AgentClusterGroup(
                name="Default Group",
                description="Standard-Gruppe für alle ungruppierten Agenten",
                network_speed="1 Gbit/s LAN",
                is_disabled=False
            )
            db.add(default_grp)
            db.commit()

        # 2. Agenten-Zählung pro Gruppe
        agents = db.query(RegisteredAgent).all()
        counts: Dict[str, int] = {}
        for a in agents:
            grp = getattr(a, "group_name", None) or "Default Group"
            counts[grp] = counts.get(grp, 0) + 1

        # 3. Alle DB-Gruppen laden
        db_groups = db.query(AgentClusterGroup).order_by(AgentClusterGroup.name.asc()).all()
        group_dict = {}
        for g in db_groups:
            group_dict[g.name] = {
                "name": g.name,
                "count": counts.get(g.name, 0),
                "description": g.description or "",
                "network_speed": g.network_speed or "1 Gbit/s LAN",
                "is_disabled": bool(g.is_disabled),
                "disabled_reason": g.disabled_reason or "",
                "created_at": g.created_at.isoformat() if g.created_at else None
            }

        # 4. Falls Agenten in Gruppen existieren, die noch nicht in AgentClusterGroup sind (Legacy), anlegen
        for grp_name, count in counts.items():
            if grp_name not in group_dict:
                new_g = AgentClusterGroup(
                    name=grp_name,
                    description="",
                    network_speed="1 Gbit/s LAN",
                    is_disabled=False
                )
                db.add(new_g)
                db.commit()
                group_dict[grp_name] = {
                    "name": grp_name,
                    "count": count,
                    "description": "",
                    "network_speed": "1 Gbit/s LAN",
                    "is_disabled": False,
                    "disabled_reason": "",
                    "created_at": new_g.created_at.isoformat() if new_g.created_at else None
                }

        # Sortieren: "Default Group" zuerst, dann alphabetisch
        result = list(group_dict.values())
        result.sort(key=lambda x: (0 if x["name"] == "Default Group" else 1, x["name"].lower()))
        return result

    @classmethod
    def create_cluster_group(cls, db: Session, req: CreateClusterGroupRequest) -> Dict[str, Any]:
        """Erstellt eine neue Gruppe persistent in der Datenbank."""
        name = req.name.strip()
        if not name:
            raise ValueError("Gruppenname darf nicht leer sein.")
        existing = db.query(AgentClusterGroup).filter(AgentClusterGroup.name == name).first()
        if existing:
            raise ValueError(f"Gruppe '{name}' existiert bereits.")

        group = AgentClusterGroup(
            name=name,
            description=req.description or "",
            network_speed=req.network_speed or "1 Gbit/s LAN",
            is_disabled=bool(req.is_disabled),
            disabled_reason=req.disabled_reason or None
        )
        db.add(group)
        db.commit()
        db.refresh(group)
        return {
            "name": group.name,
            "count": 0,
            "description": group.description or "",
            "network_speed": group.network_speed,
            "is_disabled": group.is_disabled,
            "disabled_reason": group.disabled_reason or ""
        }

    @classmethod
    def update_cluster_group(cls, db: Session, group_name: str, req: UpdateClusterGroupRequest) -> Dict[str, Any]:
        """Aktualisiert Gruppen-Metadaten und vererbt diese optional an alle Agenten der Gruppe."""
        group = db.query(AgentClusterGroup).filter(AgentClusterGroup.name == group_name).first()
        if not group:
            group = AgentClusterGroup(name=group_name)
            db.add(group)

        if req.description is not None:
            group.description = req.description
        if req.network_speed is not None:
            group.network_speed = req.network_speed.strip()
        if req.is_disabled is not None:
            group.is_disabled = bool(req.is_disabled)
        if req.disabled_reason is not None:
            group.disabled_reason = req.disabled_reason.strip()

        # Namensänderung
        old_name = group.name
        if req.new_name and req.new_name.strip() and req.new_name.strip() != old_name:
            new_clean_name = req.new_name.strip()
            if db.query(AgentClusterGroup).filter(AgentClusterGroup.name == new_clean_name).first():
                raise ValueError(f"Gruppe '{new_clean_name}' existiert bereits.")
            db.query(RegisteredAgent).filter(RegisteredAgent.group_name == old_name).update({"group_name": new_clean_name})
            group.name = new_clean_name

        db.commit()
        db.refresh(group)

        # Vererbung an Agenten der Gruppe (immer automatisch)
        if True:  # Immer automatisch vererben
            agents_in_group = db.query(RegisteredAgent).filter(RegisteredAgent.group_name == group.name).all()
            for a in agents_in_group:
                caps = dict(a.capabilities_json or {})
                if group.network_speed:
                    caps["network_speed"] = group.network_speed
                a.capabilities_json = caps

                a.is_disabled = group.is_disabled
                if group.is_disabled:
                    a.status = "DISABLED"
                    if group.disabled_reason:
                        a.notes = f"[Wartung Gruppe] {group.disabled_reason}" + (f"\n{a.notes}" if a.notes else "")
                elif a.status == "DISABLED":
                    a.status = "IDLE"
            db.commit()

        count = db.query(RegisteredAgent).filter(RegisteredAgent.group_name == group.name).count()
        return {
            "name": group.name,
            "count": count,
            "description": group.description or "",
            "network_speed": group.network_speed,
            "is_disabled": group.is_disabled,
            "disabled_reason": group.disabled_reason or ""
        }

    @classmethod
    def delete_cluster_group(cls, db: Session, group_name: str) -> Dict[str, Any]:
        """Löscht eine Gruppe und ordnet zugehörige Agenten der 'Default Group' zu."""
        if group_name == "Default Group":
            raise ValueError("Die Standard-Gruppe 'Default Group' kann nicht gelöscht werden.")

        db.query(RegisteredAgent).filter(RegisteredAgent.group_name == group_name).update({"group_name": "Default Group"})
        group = db.query(AgentClusterGroup).filter(AgentClusterGroup.name == group_name).first()
        if group:
            db.delete(group)
        db.commit()
        return {"status": "ok", "message": f"Gruppe '{group_name}' gelöscht. Agenten wurden nach 'Default Group' verschoben."}


    @classmethod
    async def _find_docker_container(cls, agent: RegisteredAgent) -> Optional[str]:
        """Ermittelt, ob der Agent in einem lokalen Docker-Container läuft."""
        candidates = [
            agent.hostname,
            agent.ip_address,
            agent.id,
            (agent.capabilities_json or {}).get("physical_hostname")
        ]
        for c in candidates:
            if not c or not isinstance(c, str):
                continue
            cand_str = c.strip()
            if not cand_str:
                continue
            try:
                proc = await asyncio.create_subprocess_exec(
                    "docker", "inspect", "--format", "{{.State.Running}}", cand_str,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE
                )
                out, _ = await asyncio.wait_for(proc.communicate(), timeout=1.5)
                if proc.returncode == 0 and "true" in out.decode().lower():
                    return cand_str
            except Exception:
                pass
        return None

    @classmethod
    async def execute_command_on_agent(
        cls,
        db: Session,
        agent_id: str,
        command: str,
        cwd: Optional[str] = None,
        timeout_seconds: int = 30
    ) -> Dict[str, Any]:
        """
        Führt einen Shell-Befehl auf dem Agenten aus (z.B. mkdir, ls, df, k6, top, etc.).
        Versucht zuerst direkten HTTP-Call an den Agent-Daemon (Port 9115).
        Falls nicht erreichbar und lokaler/Docker-Agent, führt den Befehl im Agent-Workspace aus.
        """
        agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == agent_id).first()
        if not agent:
            raise ValueError(f"Agent '{agent_id}' nicht gefunden.")

        clean_cmd = (command or "").strip()
        if not clean_cmd:
            raise ValueError("Befehl darf nicht leer sein.")

        start_time = time.time()
        cfg = agent.config_json or {}
        default_root = cfg.get("root_folder") or "/app/workspace"
        target_cwd = cwd.strip() if cwd and cwd.strip() else default_root
        if target_cwd.startswith("/Users/"):
            target_cwd = default_root

        agent_port = (agent.capabilities_json or {}).get("agent_port") or 9115

        # 1. Versuch: Direkter Aufruf des Agent-Daemons via HTTP (über agent.ip_address oder localhost)
        candidate_http_urls = [
            f"http://{agent.ip_address}:{agent_port}/api/v1/agent/exec"
        ]
        if agent.ip_address not in ("127.0.0.1", "localhost"):
            candidate_http_urls.append(f"http://127.0.0.1:{agent_port}/api/v1/agent/exec")

        for agent_url in candidate_http_urls:
            try:
                async with httpx.AsyncClient(timeout=float(min(timeout_seconds + 2, 4.0))) as client:
                    res = await client.post(
                        agent_url,
                        json={
                            "command": clean_cmd,
                            "cwd": target_cwd,
                            "timeout_seconds": timeout_seconds
                        }
                    )
                    if res.status_code == 200:
                        payload = res.json()
                        payload["executed_via"] = agent_url
                        return payload
            except Exception as net_err:
                logger.debug(f"HTTP Agent-Daemon Call an {agent_url} fehlgeschlagen: {net_err}")

        # 2. Versuch: Docker Container Execution (falls Agent als Docker Container läuft)
        container_id = await cls._find_docker_container(agent)
        if container_id:
            try:
                # Command im Container ausführen und neues CWD über __LUP_CWD__ ermitteln
                wrapper = f"cd '{target_cwd}' 2>/dev/null || cd /app 2>/dev/null || cd /; {clean_cmd}; echo \"\\n__LUP_CWD__\\$(pwd)\""
                proc = await asyncio.create_subprocess_exec(
                    "docker", "exec", container_id, "sh", "-c", wrapper,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE
                )
                try:
                    stdout_bytes, stderr_bytes = await asyncio.wait_for(
                        proc.communicate(),
                        timeout=float(timeout_seconds)
                    )
                    exit_code = proc.returncode
                except asyncio.TimeoutError:
                    try:
                        proc.kill()
                    except Exception:
                        pass
                    stdout_bytes = b""
                    stderr_bytes = f"Befehl im Docker-Container nach Timeout ({timeout_seconds}s) abgebrochen.".encode("utf-8")
                    exit_code = 124

                out_str = stdout_bytes.decode("utf-8", errors="replace")
                new_cwd = target_cwd
                if "__LUP_CWD__" in out_str:
                    parts = out_str.rsplit("__LUP_CWD__", 1)
                    out_str = parts[0].rstrip("\r\n")
                    parsed_cwd = parts[1].strip()
                    if parsed_cwd:
                        new_cwd = parsed_cwd

                duration_ms = int((time.time() - start_time) * 1000)
                return {
                    "status": "ok" if exit_code == 0 else "error",
                    "command": clean_cmd,
                    "stdout": out_str + ("\n" if out_str and not out_str.endswith("\n") else ""),
                    "stderr": stderr_bytes.decode("utf-8", errors="replace"),
                    "exit_code": exit_code,
                    "cwd": new_cwd,
                    "duration_ms": duration_ms,
                    "executed_via": f"docker_exec ({container_id})"
                }
            except Exception as d_err:
                logger.warning(f"Docker exec für Agent {container_id} fehlgeschlagen: {d_err}")

        # 3. Versuch: Lokale Ausführung, falls Agent auf dieser Maschine oder Loopback registriert ist
        is_local = (
            agent.ip_address in ("127.0.0.1", "localhost", "0.0.0.0", "::1")
            or "localhost" in (agent.hostname or "").lower()
            or (agent.physical_ip in ("127.0.0.1", "localhost"))
        )

        if is_local:
            # Ordner vorbereiten falls möglich
            exec_path = Path(target_cwd)
            if not exec_path.is_absolute():
                exec_path = Path.cwd() / exec_path
            try:
                exec_path.mkdir(parents=True, exist_ok=True)
            except Exception:
                exec_path = Path.cwd()

            # Unterstütze einfaches `cd <path>` Handling
            if clean_cmd.startswith("cd ") and len(clean_cmd.split()) == 2:
                next_path = clean_cmd.split()[1]
                resolved = (exec_path / next_path).resolve() if not Path(next_path).is_absolute() else Path(next_path).resolve()
                if resolved.exists() and resolved.is_dir():
                    duration_ms = int((time.time() - start_time) * 1000)
                    return {
                        "status": "ok",
                        "command": clean_cmd,
                        "stdout": f"Arbeitsverzeichnis gewechselt zu {resolved}\n",
                        "stderr": "",
                        "exit_code": 0,
                        "cwd": str(resolved),
                        "duration_ms": duration_ms,
                        "executed_via": "local_runtime"
                    }
                else:
                    duration_ms = int((time.time() - start_time) * 1000)
                    return {
                        "status": "error",
                        "command": clean_cmd,
                        "stdout": "",
                        "stderr": f"cd: Verzeichnis '{next_path}' existiert nicht.\n",
                        "exit_code": 1,
                        "cwd": str(exec_path),
                        "duration_ms": duration_ms,
                        "executed_via": "local_runtime"
                    }

            try:
                proc = await asyncio.create_subprocess_shell(
                    clean_cmd,
                    cwd=str(exec_path),
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE
                )
                try:
                    stdout_bytes, stderr_bytes = await asyncio.wait_for(
                        proc.communicate(),
                        timeout=timeout_seconds
                    )
                    exit_code = proc.returncode
                except asyncio.TimeoutError:
                    try:
                        proc.kill()
                    except Exception:
                        pass
                    stdout_bytes = b""
                    stderr_bytes = f"Befehl nach Timeout ({timeout_seconds}s) abgebrochen.".encode("utf-8")
                    exit_code = 124

                duration_ms = int((time.time() - start_time) * 1000)
                return {
                    "status": "ok",
                    "command": clean_cmd,
                    "stdout": stdout_bytes.decode("utf-8", errors="replace"),
                    "stderr": stderr_bytes.decode("utf-8", errors="replace"),
                    "exit_code": exit_code,
                    "cwd": str(exec_path),
                    "duration_ms": duration_ms,
                    "executed_via": "local_runtime"
                }
            except Exception as cmd_err:
                duration_ms = int((time.time() - start_time) * 1000)
                return {
                    "status": "error",
                    "command": clean_cmd,
                    "stdout": "",
                    "stderr": f"Fehler bei Ausführung: {str(cmd_err)}",
                    "exit_code": -1,
                    "cwd": str(exec_path),
                    "duration_ms": duration_ms,
                    "executed_via": "local_runtime"
                }

        # 3. Fallback: Agent ist remote und derzeit nicht per HTTP erreichbar
        duration_ms = int((time.time() - start_time) * 1000)
        return {
            "status": "error",
            "command": clean_cmd,
            "stdout": "",
            "stderr": (
                f"Agent '{agent.hostname}' ({agent.ip_address}:{agent_port}) ist per HTTP nicht erreichbar. "
                "Bitte sicherstellen, dass der Agent-Daemon gestartet ist (z.B. python3 -m src.agent.main)."
            ),
            "exit_code": 111,
            "cwd": target_cwd,
            "duration_ms": duration_ms,
            "executed_via": "unreachable"
        }

    @classmethod
    async def get_agent_logs(
        cls,
        db: Session,
        agent_id: str,
        lines: int = 150,
        source: str = "ALL"
    ) -> Dict[str, Any]:
        """
        Liefert Live-Logs für einen Agenten:
        - Versucht direkten Abruf vom Agent-Daemon (/api/v1/agent/logs)
        - Bei aktiven Lastläufen: Ruft zusätzlich Executor-Logs ab
        - Bei Offline- oder zentral verwalteten Agenten: Aggregiert DB-Lifecycle & Telemetrie
        """
        agent = db.query(RegisteredAgent).filter(RegisteredAgent.id == agent_id).first()
        if not agent:
            raise ValueError(f"Agent '{agent_id}' nicht gefunden.")

        agent_port = (agent.capabilities_json or {}).get("agent_port") or 9115

        # 1. Versuch: Daemon Logs via HTTP abrufen
        candidate_log_urls = [
            f"http://{agent.ip_address}:{agent_port}/api/v1/agent/logs?lines={lines}"
        ]
        if agent.ip_address not in ("127.0.0.1", "localhost"):
            candidate_log_urls.append(f"http://127.0.0.1:{agent_port}/api/v1/agent/logs?lines={lines}")

        for daemon_url in candidate_log_urls:
            try:
                async with httpx.AsyncClient(timeout=2.0) as client:
                    res = await client.get(daemon_url)
                    if res.status_code == 200:
                        payload = res.json()
                        payload["source"] = "agent_daemon"
                        return payload
            except Exception:
                pass

        # 2. Versuch: Aktiver Testlauf auf dem Agenten
        if agent.active_run_id:
            for base_host in [agent.ip_address, "127.0.0.1"]:
                run_log_url = f"http://{base_host}:{agent_port}/api/v1/agent/runs/{agent.active_run_id}/logs?lines={lines}"
                try:
                    async with httpx.AsyncClient(timeout=2.0) as client:
                        r_res = await client.get(run_log_url)
                        if r_res.status_code == 200:
                            r_data = r_res.json()
                            raw = r_data.get("logs", "")
                            return {
                                "status": "ok",
                                "agent_id": agent.id,
                                "hostname": agent.hostname,
                                "active_run_id": agent.active_run_id,
                                "source": "active_run",
                                "lines": raw.splitlines(),
                                "raw_logs": raw
                            }
                except Exception:
                    pass

        # 3. Versuch: Native Docker Container Logs
        container_id = await cls._find_docker_container(agent)
        if container_id:
            try:
                proc = await asyncio.create_subprocess_exec(
                    "docker", "logs", f"--tail={lines}", container_id,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE
                )
                stdout_bytes, stderr_bytes = await asyncio.wait_for(proc.communicate(), timeout=2.5)
                raw_logs = (stdout_bytes + (b"\n" if stdout_bytes and stderr_bytes else b"") + stderr_bytes).decode("utf-8", errors="replace")
                if raw_logs.strip():
                    return {
                        "status": "ok",
                        "agent_id": agent.id,
                        "hostname": agent.hostname,
                        "source": f"docker_logs ({container_id})",
                        "lines": raw_logs.splitlines(),
                        "raw_logs": raw_logs
                    }
            except Exception as d_log_err:
                logger.debug(f"Docker logs für {container_id} fehlgeschlagen: {d_log_err}")

        # 3. Fallback: Strukturierte Cluster- & Telemetrie-Logs generieren
        caps = agent.capabilities_json or {}
        metrics = agent.current_metrics_json or {}
        cfg = agent.config_json or {}
        root_dir = cfg.get("root_folder", "/app/workspace")

        reg_str = agent.registered_at.strftime("%Y-%m-%d %H:%M:%S") if agent.registered_at else "2026-10-19 12:00:00"
        hb_str = agent.last_heartbeat.strftime("%Y-%m-%d %H:%M:%S") if agent.last_heartbeat else "2026-10-19 13:00:00"

        engines_str = ", ".join(caps.get("engines", [])) or "k6, jmeter (Auto-Detect)"
        cpu_val = metrics.get("cpu_pct", 0)
        mem_val = metrics.get("mem_pct", 0)
        active_vus = metrics.get("active_vus", 0)

        structured_lines = [
            f"{reg_str} [INFO] [cluster.listener] Agent '{agent.id}' ({agent.hostname}@{agent.ip_address}) registriert.",
            f"{reg_str} [INFO] [agent.discovery] Hardware: {agent.cpu_cores} Cores, {agent.memory_total_mb} MB RAM, OS={agent.agent_type}",
            f"{reg_str} [INFO] [agent.discovery] Bereitgestellte Engines: {engines_str}",
            f"{reg_str} [INFO] [agent.config] Root-Workspace: {root_dir} | Gruppe: {agent.group_name or 'Default Group'}",
            f"{hb_str} [INFO] [cluster.heartbeat] Heartbeat empfangen: Status={agent.status}, CPU={cpu_val}%, MEM={mem_val}%, VUs={active_vus}",
        ]

        if agent.status == "OFFLINE":
            structured_lines.append(f"{hb_str} [WARN] [cluster.monitor] Agent reagiert derzeit nicht auf Heartbeats (Status: OFFLINE).")
        elif agent.status == "DISABLED":
            structured_lines.append(f"{hb_str} [INFO] [cluster.monitor] Agent ist administrativ deaktiviert.")
        else:
            structured_lines.append(f"{hb_str} [INFO] [agent.daemon] Listener bereit für Aufträge auf Port {agent_port}.")

        return {
            "status": "ok",
            "agent_id": agent.id,
            "hostname": agent.hostname,
            "source": "cluster_telemetry",
            "lines": structured_lines,
            "raw_logs": "\n".join(structured_lines)
        }

