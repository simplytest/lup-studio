"""
runs_router.py
API-Router fuer die Lauf- und Report-Historie (TestRun-Modell).

Bietet Listen-Endpunkte mit Filterung nach Projekt, Skript, Nutzer,
Zeitraum und Status – fuer das Output-Panel "Laeufe/Reports".
"""

import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import and_
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.models import TestRun, Project, ProjectScript, User
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse

router = APIRouter(prefix="/api/v1", tags=["Runs & Reports"])


class TestRunResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    script_id: Optional[uuid.UUID] = None
    release_id: Optional[uuid.UUID] = None
    created_by: Optional[uuid.UUID] = None
    scenario_name: str
    engine_type: str
    target_vus: int
    duration_seconds: int
    status: str
    metrics_summary_json: dict
    created_at: Optional[datetime] = None
    finished_at: Optional[datetime] = None
    # Aufgeloeste Felder fuer die Anzeige
    project_name: Optional[str] = None
    script_name: Optional[str] = None
    creator_name: Optional[str] = None

    class Config:
        from_attributes = True


def _run_to_response(run: TestRun) -> TestRunResponse:
    """Mappt ein TestRun-ORM-Objekt auf die Response (inkl. aufgeloester Namen)."""
    return TestRunResponse(
        id=run.id,
        project_id=run.project_id,
        script_id=run.script_id,
        release_id=run.release_id,
        created_by=run.created_by,
        scenario_name=run.scenario_name,
        engine_type=run.engine_type,
        target_vus=run.target_vus,
        duration_seconds=run.duration_seconds,
        status=run.status,
        metrics_summary_json=run.metrics_summary_json or {},
        created_at=run.created_at,
        finished_at=run.finished_at,
        project_name=run.project.name if run.project else None,
        script_name=run.script.name if run.script else None,
        creator_name=(run.creator.name if run.creator else None),
    )


def _apply_filters(
    query,
    project_id: Optional[uuid.UUID] = None,
    script_id: Optional[uuid.UUID] = None,
    user_id: Optional[uuid.UUID] = None,
    status_filter: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
):
    """Hangt die Filterbedingungen an die Query an."""
    if project_id:
        query = query.filter(TestRun.project_id == project_id)
    if script_id:
        query = query.filter(TestRun.script_id == script_id)
    if user_id:
        query = query.filter(TestRun.created_by == user_id)
    if status_filter:
        query = query.filter(TestRun.status == status_filter)
    if date_from:
        query = query.filter(TestRun.created_at >= date_from)
    if date_to:
        query = query.filter(TestRun.created_at <= date_to)
    return query


@router.get("/projects/{project_id}/runs", response_model=List[TestRunResponse])
def list_project_runs(
    project_id: uuid.UUID,
    script_id: Optional[uuid.UUID] = Query(None, description="Filter nach Skript-ID"),
    status_filter: Optional[str] = Query(None, description="Filter nach Status (pending/running/completed/aborted/failed)", alias="status"),
    date_from: Optional[datetime] = Query(None, description="Nur Runs ab diesem Zeitpunkt (ISO 8601)"),
    date_to: Optional[datetime] = Query(None, description="Nur Runs bis zu diesem Zeitpunkt (ISO 8601)"),
    limit: int = Query(100, ge=1, le=500, description="Maximale Anzahl Ergebnisse"),
    offset: int = Query(0, ge=0, description="Offset fuer Pagination"),
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Listet alle Testlaeufe eines Projekts mit optionaler Filterung."""
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.owner_id == current_user.id,
        Project.deleted_at.is_(None),
    ).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    query = db.query(TestRun).filter(TestRun.project_id == project_id)
    query = _apply_filters(
        query,
        script_id=script_id,
        status_filter=status_filter,
        date_from=date_from,
        date_to=date_to,
    )
    query = query.order_by(TestRun.created_at.desc()).offset(offset).limit(limit)
    runs = query.all()
    return [_run_to_response(r) for r in runs]


@router.get("/runs", response_model=List[TestRunResponse])
def list_all_runs(
    project_id: Optional[uuid.UUID] = Query(None, description="Filter nach Projekt-ID"),
    script_id: Optional[uuid.UUID] = Query(None, description="Filter nach Skript-ID"),
    user_id: Optional[uuid.UUID] = Query(None, description="Filter nach ausfuehrendem Nutzer"),
    status_filter: Optional[str] = Query(None, description="Filter nach Status", alias="status"),
    date_from: Optional[datetime] = Query(None, description="Nur Runs ab diesem Zeitpunkt (ISO 8601)"),
    date_to: Optional[datetime] = Query(None, description="Nur Runs bis zu diesem Zeitpunkt (ISO 8601)"),
    limit: int = Query(100, ge=1, le=500, description="Maximale Anzahl Ergebnisse"),
    offset: int = Query(0, ge=0, description="Offset fuer Pagination"),
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Listet Testlaeufe projektebergreifend (nur Projekte des aktuellen Nutzers)."""
    # Nur Projekte des aktuellen Nutzers beruecksichtigen
    user_project_ids = [
        p[0] for p in db.query(Project.id).filter(Project.owner_id == current_user.id).all()
    ]
    if not user_project_ids:
        return []

    query = db.query(TestRun).filter(TestRun.project_id.in_(user_project_ids))
    query = _apply_filters(
        query,
        project_id=project_id,
        script_id=script_id,
        user_id=user_id,
        status_filter=status_filter,
        date_from=date_from,
        date_to=date_to,
    )
    query = query.order_by(TestRun.created_at.desc()).offset(offset).limit(limit)
    runs = query.all()
    return [_run_to_response(r) for r in runs]


@router.get("/projects/{project_id}/runs/{run_id}", response_model=TestRunResponse)
def get_run_detail(
    project_id: uuid.UUID,
    run_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Liefert die Details eines einzelnen Testlaufs (inkl. Metriken-Summary)."""
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.owner_id == current_user.id,
        Project.deleted_at.is_(None),
    ).first()
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

    run = db.query(TestRun).filter(
        TestRun.id == run_id,
        TestRun.project_id == project_id,
    ).first()
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Run nicht gefunden.")
    return _run_to_response(run)
