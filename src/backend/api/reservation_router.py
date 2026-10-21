import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_

from src.backend.db.connection import get_db
from src.backend.db.models import SystemUnderTest, ResourceReservation, RegisteredAgent, User
from src.backend.api.auth_router import get_current_user, security
from src.backend.models.auth_dto import UserResponse

router = APIRouter(tags=["Reservations & Resources"])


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
# Pydantic Schemas
# ==============================================================================

class SutCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=128)
    system_key: str = Field(..., min_length=2, max_length=64)
    base_url: str = Field(..., min_length=4, max_length=256)
    environment: str = Field("TEST", max_length=32)
    color: str = Field("#0284c7", max_length=32)
    description: Optional[str] = None


class SutUpdate(BaseModel):
    name: Optional[str] = None
    system_key: Optional[str] = None
    base_url: Optional[str] = None
    environment: Optional[str] = None
    color: Optional[str] = None
    description: Optional[str] = None
    is_locked: Optional[bool] = None
    locked_reason: Optional[str] = None


class SutResponse(BaseModel):
    id: uuid.UUID
    name: str
    system_key: str
    base_url: str
    environment: str
    color: str = "#0284c7"
    description: Optional[str] = None
    is_locked: bool = False
    locked_reason: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class ReservationCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=256)
    resource_type: str = Field("combined", max_length=32)
    resource_id: Optional[str] = None
    resource_name: Optional[str] = None
    color: Optional[str] = None

    # Multi-Ressourcen-Auswahl (Personen, SUTs und Agenten)
    sut_ids: List[str] = Field(default_factory=list)
    agent_ids: List[str] = Field(default_factory=list)
    person_ids: List[str] = Field(default_factory=list)

    # Rückwärtskompatibilität
    sut_id: Optional[uuid.UUID] = None
    sut_name: Optional[str] = None
    agent_id: Optional[str] = None
    person_name: Optional[str] = None

    start_time: datetime
    duration_minutes: int = Field(60, ge=5, le=10080)
    start_type: str = Field("manuell", max_length=32)
    project_id: Optional[uuid.UUID] = None
    project_name: Optional[str] = None
    notes: Optional[str] = None


class ReservationUpdate(BaseModel):
    name: Optional[str] = None
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None
    resource_name: Optional[str] = None
    color: Optional[str] = None

    sut_ids: Optional[List[str]] = None
    agent_ids: Optional[List[str]] = None
    person_ids: Optional[List[str]] = None

    sut_id: Optional[uuid.UUID] = None
    sut_name: Optional[str] = None
    agent_id: Optional[str] = None
    person_name: Optional[str] = None
    start_time: Optional[datetime] = None
    duration_minutes: Optional[int] = None
    start_type: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None


class ReservationResponse(BaseModel):
    id: uuid.UUID
    name: str
    resource_type: str
    resource_id: Optional[str] = None
    resource_name: str
    color: str = "#0284c7"

    sut_ids: List[str] = Field(default_factory=list)
    sut_names: List[str] = Field(default_factory=list)
    agent_ids: List[str] = Field(default_factory=list)
    agent_names: List[str] = Field(default_factory=list)
    person_ids: List[str] = Field(default_factory=list)
    person_names: List[str] = Field(default_factory=list)

    sut_id: Optional[uuid.UUID] = None
    sut_name: Optional[str] = None
    agent_id: Optional[str] = None
    person_name: Optional[str] = None
    start_time: datetime
    duration_minutes: int
    end_time: datetime
    start_type: str
    status: str
    project_id: Optional[uuid.UUID] = None
    project_name: Optional[str] = None
    booked_by_user_id: Optional[uuid.UUID] = None
    notes: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# ==============================================================================
# Helper Funktionen: Kollisionsprüfung
# ==============================================================================

def _check_reservation_collision(
    db: Session,
    start_time: datetime,
    end_time: datetime,
    sut_ids: Optional[List[str]] = None,
    agent_ids: Optional[List[str]] = None,
    sut_id: Optional[uuid.UUID] = None,
    agent_id: Optional[str] = None,
    exclude_reservation_id: Optional[uuid.UUID] = None
):
    """
    Prüft, ob für eine der SUTs oder einen der Agenten bereits eine Buchung im Zeitraum existiert.
    Kollidiert, wenn start_time < existing_end AND end_time > existing_start.
    """
    active_statuses = ["PLANNED", "ACTIVE"]

    target_sut_ids = set()
    if sut_id: target_sut_ids.add(str(sut_id))
    if sut_ids:
        for sid in sut_ids:
            if sid: target_sut_ids.add(str(sid))

    target_agent_ids = set()
    if agent_id: target_agent_ids.add(str(agent_id))
    if agent_ids:
        for aid in agent_ids:
            if aid: target_agent_ids.add(str(aid))

    if not target_sut_ids and not target_agent_ids:
        return

    q = db.query(ResourceReservation).filter(
        ResourceReservation.status.in_(active_statuses),
        ResourceReservation.start_time < end_time,
        ResourceReservation.end_time > start_time
    )
    if exclude_reservation_id:
        q = q.filter(ResourceReservation.id != exclude_reservation_id)

    candidates = q.all()
    for existing in candidates:
        # 1. SUT-Kollisionsprüfung
        existing_sut_ids = set()
        if existing.sut_id: existing_sut_ids.add(str(existing.sut_id))
        if existing.sut_ids and isinstance(existing.sut_ids, list):
            for sid in existing.sut_ids:
                if sid: existing_sut_ids.add(str(sid))

        sut_conflict = target_sut_ids.intersection(existing_sut_ids)
        if sut_conflict:
            s_str = existing.start_time.strftime("%d.%m. %H:%M")
            e_str = existing.end_time.strftime("%H:%M")
            sut_name = existing.sut_name or (existing.sut_names[0] if existing.sut_names else "SUT")
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Kollision: Die Anwendung (SUT) '{sut_name}' ist im Zeitraum {s_str} - {e_str} bereits durch '{existing.name}' reserviert und darf nicht gleichzeitig verwendet werden!"
            )

        # 2. Agent-Kollisionsprüfung
        existing_agent_ids = set()
        if existing.agent_id: existing_agent_ids.add(str(existing.agent_id))
        if existing.agent_ids and isinstance(existing.agent_ids, list):
            for aid in existing.agent_ids:
                if aid: existing_agent_ids.add(str(aid))

        agent_conflict = target_agent_ids.intersection(existing_agent_ids)
        if agent_conflict:
            s_str = existing.start_time.strftime("%d.%m. %H:%M")
            e_str = existing.end_time.strftime("%H:%M")
            first_agent = list(agent_conflict)[0]
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Kollision: Der Lasttest-Agent '{first_agent}' ist im Zeitraum {s_str} - {e_str} bereits durch '{existing.name}' belegt!"
            )


# ==============================================================================
# Endpunkte: Gesamte Ressourcen-Übersicht (SUTs, Agenten, Personen)
# ==============================================================================

@router.get("/api/v1/resources")
def get_all_resources(
    db: Session = Depends(get_db),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
) -> Dict[str, Any]:
    """
    Liefert alle projektübergreifenden Ressourcen zur Auswahl:
    - SUTs (Anwendungen unter Test)
    - Agenten (aus registered_agents)
    - Personen (registrierte Benutzer / Tester)
    """
    suts = db.query(SystemUnderTest).order_by(SystemUnderTest.name.asc()).all()
    agents = db.query(RegisteredAgent).order_by(RegisteredAgent.hostname.asc()).all()
    users = db.query(User).order_by(User.name.asc()).all()

    return {
        "suts": [SutResponse.from_orm(s).dict() for s in suts],
        "agents": [
            {
                "id": a.id,
                "hostname": a.hostname,
                "ip": a.ip_address,
                "status": a.status,
                "is_disabled": a.is_disabled,
                "max_vus": (a.capabilities_json or {}).get("max_vus", (a.cpu_cores or 1) * 2000),
                "network_speed": (a.capabilities_json or {}).get("network_speed") or "1 Gbit/s LAN"
            } for a in agents
        ],
        "persons": [
            {
                "id": str(u.id),
                "name": u.name,
                "email": u.email
            } for u in users
        ]
    }


# ==============================================================================
# Endpunkte: SUT (System Under Test / Anwendungen) CRUD
# ==============================================================================

@router.get("/api/v1/resources/suts", response_model=List[SutResponse])
def get_all_suts(db: Session = Depends(get_db)):
    """Liefert alle definierten Systeme Under Test (SUTs)."""
    suts = db.query(SystemUnderTest).order_by(SystemUnderTest.name.asc()).all()
    return [SutResponse.from_orm(s) for s in suts]


@router.post("/api/v1/resources/suts", response_model=SutResponse, status_code=status.HTTP_201_CREATED)
def create_sut(
    req: SutCreate,
    db: Session = Depends(get_db),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """Legt eine neue SUT-Ressource an."""
    existing = db.query(SystemUnderTest).filter(
        or_(
            SystemUnderTest.name == req.name.strip(),
            SystemUnderTest.system_key == req.system_key.strip()
        )
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Eine SUT mit diesem Namen oder System-Schlüssel existiert bereits."
        )

    sut = SystemUnderTest(
        name=req.name.strip(),
        system_key=req.system_key.strip(),
        base_url=req.base_url.strip(),
        environment=req.environment.strip().upper(),
        color=req.color.strip() if req.color else "#0284c7",
        description=req.description
    )
    db.add(sut)
    db.commit()
    db.refresh(sut)
    return SutResponse.from_orm(sut)


@router.put("/api/v1/resources/suts/{sut_id}", response_model=SutResponse)
def update_sut(
    sut_id: uuid.UUID,
    req: SutUpdate,
    db: Session = Depends(get_db),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """Aktualisiert eine SUT-Ressource."""
    sut = db.query(SystemUnderTest).filter(SystemUnderTest.id == sut_id).first()
    if not sut:
        raise HTTPException(status_code=404, detail="SUT nicht gefunden.")

    if req.name is not None: sut.name = req.name.strip()
    if req.system_key is not None: sut.system_key = req.system_key.strip()
    if req.base_url is not None: sut.base_url = req.base_url.strip()
    if req.environment is not None: sut.environment = req.environment.strip().upper()
    if req.color is not None: sut.color = req.color.strip()
    if req.description is not None: sut.description = req.description
    if req.is_locked is not None: sut.is_locked = req.is_locked
    if req.locked_reason is not None: sut.locked_reason = req.locked_reason

    db.commit()
    db.refresh(sut)
    return SutResponse.from_orm(sut)


@router.delete("/api/v1/resources/suts/{sut_id}")
def delete_sut(
    sut_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """Löscht eine SUT, sofern sie nicht aktiv gesperrt ist."""
    sut = db.query(SystemUnderTest).filter(SystemUnderTest.id == sut_id).first()
    if not sut:
        raise HTTPException(status_code=404, detail="SUT nicht gefunden.")

    active_res = db.query(ResourceReservation).filter(
        or_(
            ResourceReservation.sut_id == sut_id,
            ResourceReservation.sut_ids.contains([str(sut_id)])
        ),
        ResourceReservation.status == "ACTIVE"
    ).first()
    if active_res:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"SUT kann nicht gelöscht werden: Sie wird aktuell durch '{active_res.name}' verwendet!"
        )

    db.delete(sut)
    db.commit()
    return {"status": "ok", "message": f"SUT '{sut.name}' erfolgreich gelöscht."}


# ==============================================================================
# Endpunkte: Reservierungen (Kalender-Buchungen)
# ==============================================================================

@router.get("/api/v1/reservations", response_model=List[ReservationResponse])
def get_reservations(
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    resource_type: Optional[str] = None,
    resource_id: Optional[str] = None,
    sut_id: Optional[uuid.UUID] = None,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """Liefert alle Reservierungen mit optionalen Datums- und Ressourcen-Filtern."""
    q = db.query(ResourceReservation)

    if start_date:
        q = q.filter(ResourceReservation.end_time >= start_date)
    if end_date:
        q = q.filter(ResourceReservation.start_time <= end_date)
    if resource_type:
        q = q.filter(ResourceReservation.resource_type == resource_type)
    if resource_id:
        q = q.filter(
            or_(
                ResourceReservation.resource_id == resource_id,
                ResourceReservation.sut_ids.contains([resource_id]),
                ResourceReservation.agent_ids.contains([resource_id]),
                ResourceReservation.person_ids.contains([resource_id])
            )
        )
    if sut_id:
        q = q.filter(
            or_(
                ResourceReservation.sut_id == sut_id,
                ResourceReservation.sut_ids.contains([str(sut_id)])
            )
        )
    if status_filter:
        q = q.filter(ResourceReservation.status == status_filter)

    items = q.order_by(ResourceReservation.start_time.asc()).all()
    return [ReservationResponse.from_orm(item) for item in items]


@router.post("/api/v1/reservations", response_model=ReservationResponse, status_code=status.HTTP_201_CREATED)
def create_reservation(
    req: ReservationCreate,
    db: Session = Depends(get_db),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """
    Erstellt eine neue kombinierte Reservierung (Personen + SUTs + Agenten) mit automatischer Kollisionsprüfung.
    """
    end_time = req.start_time + timedelta(minutes=req.duration_minutes)

    sut_ids = list(req.sut_ids or [])
    if req.sut_id and str(req.sut_id) not in sut_ids:
        sut_ids.append(str(req.sut_id))

    agent_ids = list(req.agent_ids or [])
    if req.agent_id and req.agent_id not in agent_ids:
        agent_ids.append(req.agent_id)

    person_ids = list(req.person_ids or [])

    # SUT-Objekte und Namen laden
    sut_objs = []
    if sut_ids:
        try:
            sut_uuids = [uuid.UUID(sid) for sid in sut_ids if sid]
            sut_objs = db.query(SystemUnderTest).filter(SystemUnderTest.id.in_(sut_uuids)).all()
        except Exception:
            pass

    sut_names = [s.name for s in sut_objs] if sut_objs else ([req.sut_name] if req.sut_name else [])
    primary_color = req.color or (sut_objs[0].color if sut_objs and sut_objs[0].color else "#0284c7")

    # Agenten-Objekte und Namen laden
    agent_objs = []
    if agent_ids:
        agent_objs = db.query(RegisteredAgent).filter(RegisteredAgent.id.in_(agent_ids)).all()
    agent_names = [a.hostname or a.id for a in agent_objs] if agent_objs else agent_ids

    # Personen-Objekte und Namen laden
    person_objs = []
    if person_ids:
        try:
            user_uuids = [uuid.UUID(pid) for pid in person_ids if pid]
            person_objs = db.query(User).filter(User.id.in_(user_uuids)).all()
        except Exception:
            pass
    person_names = [u.name for u in person_objs] if person_objs else []
    if req.person_name and req.person_name not in person_names:
        person_names.append(req.person_name)

    # Kollisionsprüfung für alle SUTs und Agenten
    _check_reservation_collision(
        db=db,
        start_time=req.start_time,
        end_time=end_time,
        sut_ids=sut_ids,
        agent_ids=agent_ids,
        sut_id=sut_objs[0].id if sut_objs else req.sut_id,
        agent_id=agent_ids[0] if agent_ids else req.agent_id
    )

    res_name = req.resource_name
    if not res_name:
        parts = []
        if sut_names: parts.append(f"SUT: {', '.join(sut_names)}")
        if agent_names: parts.append(f"Agenten: {', '.join(agent_names)}")
        if person_names: parts.append(f"Tester: {', '.join(person_names)}")
        res_name = " | ".join(parts) if parts else "Kombiniert"

    reservation = ResourceReservation(
        name=req.name.strip(),
        resource_type="combined" if (sut_ids and agent_ids) else (req.resource_type or "sut"),
        resource_id=sut_ids[0] if sut_ids else (agent_ids[0] if agent_ids else None),
        resource_name=res_name,
        color=primary_color,
        sut_id=sut_objs[0].id if sut_objs else req.sut_id,
        sut_name=sut_names[0] if sut_names else req.sut_name,
        agent_id=agent_ids[0] if agent_ids else req.agent_id,
        person_name=", ".join(person_names) if person_names else req.person_name,
        sut_ids=sut_ids,
        sut_names=sut_names,
        agent_ids=agent_ids,
        agent_names=agent_names,
        person_ids=person_ids,
        person_names=person_names,
        start_time=req.start_time,
        duration_minutes=req.duration_minutes,
        end_time=end_time,
        start_type=req.start_type or "manuell",
        status="PLANNED",
        project_id=req.project_id,
        project_name=req.project_name,
        booked_by_user_id=current_user.id if current_user else None,
        notes=req.notes
    )

    db.add(reservation)
    db.commit()
    db.refresh(reservation)
    return ReservationResponse.from_orm(reservation)


@router.put("/api/v1/reservations/{reservation_id}", response_model=ReservationResponse)
def update_reservation(
    reservation_id: uuid.UUID,
    req: ReservationUpdate,
    db: Session = Depends(get_db),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """Aktualisiert eine Reservierung mit erneuter Kollisionsprüfung."""
    res = db.query(ResourceReservation).filter(ResourceReservation.id == reservation_id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Reservierung nicht gefunden.")

    new_start = req.start_time if req.start_time is not None else res.start_time
    new_duration = req.duration_minutes if req.duration_minutes is not None else res.duration_minutes
    new_end = new_start + timedelta(minutes=new_duration)

    target_sut_ids = req.sut_ids if req.sut_ids is not None else (res.sut_ids or ([str(res.sut_id)] if res.sut_id else []))
    target_agent_ids = req.agent_ids if req.agent_ids is not None else (res.agent_ids or ([res.agent_id] if res.agent_id else []))

    if req.start_time or req.duration_minutes or req.sut_ids is not None or req.agent_ids is not None or req.sut_id or req.agent_id:
        _check_reservation_collision(
            db=db,
            start_time=new_start,
            end_time=new_end,
            sut_ids=target_sut_ids,
            agent_ids=target_agent_ids,
            exclude_reservation_id=res.id
        )

    if req.name is not None: res.name = req.name.strip()
    if req.color is not None: res.color = req.color.strip()
    if req.resource_type is not None: res.resource_type = req.resource_type
    if req.resource_id is not None: res.resource_id = req.resource_id
    if req.resource_name is not None: res.resource_name = req.resource_name

    if req.sut_ids is not None:
        res.sut_ids = req.sut_ids
        sut_objs = db.query(SystemUnderTest).filter(SystemUnderTest.id.in_([uuid.UUID(sid) for sid in req.sut_ids if sid])).all() if req.sut_ids else []
        res.sut_names = [s.name for s in sut_objs]
        if sut_objs:
            res.sut_id = sut_objs[0].id
            res.sut_name = sut_objs[0].name
            if not req.color: res.color = sut_objs[0].color or res.color

    if req.agent_ids is not None:
        res.agent_ids = req.agent_ids
        agent_objs = db.query(RegisteredAgent).filter(RegisteredAgent.id.in_(req.agent_ids)).all() if req.agent_ids else []
        res.agent_names = [a.hostname or a.id for a in agent_objs]
        if agent_objs: res.agent_id = agent_objs[0].id

    if req.person_ids is not None:
        res.person_ids = req.person_ids
        person_objs = db.query(User).filter(User.id.in_([uuid.UUID(pid) for pid in req.person_ids if pid])).all() if req.person_ids else []
        res.person_names = [u.name for u in person_objs]
        if person_objs: res.person_name = ", ".join(res.person_names)

    if req.start_time is not None:
        res.start_time = req.start_time
    if req.duration_minutes is not None:
        res.duration_minutes = req.duration_minutes
    res.end_time = res.start_time + timedelta(minutes=res.duration_minutes)

    parts = []
    if res.sut_names: parts.append(f"SUT: {', '.join(res.sut_names)}")
    if res.agent_names: parts.append(f"Agenten: {', '.join(res.agent_names)}")
    if res.person_names: parts.append(f"Tester: {', '.join(res.person_names)}")
    if parts: res.resource_name = " | ".join(parts)
    if req.start_type is not None: res.start_type = req.start_type
    if req.status is not None:
        res.status = req.status
        # SUT Locks aktualisieren
        all_sut_uuids = [uuid.UUID(sid) for sid in (res.sut_ids or []) if sid]
        if res.sut_id and res.sut_id not in all_sut_uuids:
            all_sut_uuids.append(res.sut_id)
        if all_sut_uuids:
            suts_to_lock = db.query(SystemUnderTest).filter(SystemUnderTest.id.in_(all_sut_uuids)).all()
            for s in suts_to_lock:
                s.is_locked = (req.status == "ACTIVE")
                s.locked_reason = f"Aktiv im Lasttest '{res.name}'" if req.status == "ACTIVE" else None
    if req.notes is not None: res.notes = req.notes

    db.commit()
    db.refresh(res)
    return ReservationResponse.from_orm(res)


@router.delete("/api/v1/reservations/{reservation_id}")
def delete_reservation(
    reservation_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """Löscht eine Reservierung und gibt ggf. gesperrte SUTs frei."""
    res = db.query(ResourceReservation).filter(ResourceReservation.id == reservation_id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Reservierung nicht gefunden.")

    if res.sut_id and res.status == "ACTIVE":
        sut_obj = db.query(SystemUnderTest).filter(SystemUnderTest.id == res.sut_id).first()
        if sut_obj:
            sut_obj.is_locked = False
            sut_obj.locked_reason = None

    db.delete(res)
    db.commit()
    return {"status": "ok", "message": f"Reservierung '{res.name}' gelöscht."}


@router.post("/api/v1/reservations/{reservation_id}/status")
def set_reservation_status(
    reservation_id: uuid.UUID,
    status_payload: Dict[str, str],
    db: Session = Depends(get_db),
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """Aktualisiert den Status einer Buchung (z. B. auf ACTIVE beim Teststart oder COMPLETED)."""
    new_status = status_payload.get("status", "PLANNED").upper()
    res = db.query(ResourceReservation).filter(ResourceReservation.id == reservation_id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Reservierung nicht gefunden.")

    res.status = new_status
    if res.sut_id:
        sut_obj = db.query(SystemUnderTest).filter(SystemUnderTest.id == res.sut_id).first()
        if sut_obj:
            if new_status == "ACTIVE":
                sut_obj.is_locked = True
                sut_obj.locked_reason = f"Aktuell durch Lasttest '{res.name}' reserviert & gesperrt."
            elif new_status in ["COMPLETED", "CANCELLED"]:
                sut_obj.is_locked = False
                sut_obj.locked_reason = None

    db.commit()
    return {"status": "ok", "reservation_id": str(res.id), "new_status": new_status}
