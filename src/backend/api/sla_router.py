import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.repositories.sla_repo import SlaRepository
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.models.sla_dto import (
    SlaClassCreate,
    SlaClassUpdate,
    SlaClassResponse
)

router = APIRouter(tags=["SLA Classes"])


def _to_response(sla) -> SlaClassResponse:
    return SlaClassResponse(
        id=sla.id,
        owner_id=sla.owner_id,
        project_id=sla.project_id,
        name=sla.name,
        description=sla.description,
        color=sla.color,
        is_global=sla.is_global,
        metrics=sla.metrics_json or {},
        tolerance=sla.tolerance_json or {},
        created_at=sla.created_at,
        updated_at=sla.updated_at
    )


@router.get("/api/v1/slas", response_model=List[SlaClassResponse])
def get_global_sla_classes(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert alle projektübergreifenden SLA-Klassen des eingeloggten Nutzers."""
    repo = SlaRepository(db)
    slas = repo.get_all_for_user(current_user.id)
    return [_to_response(s) for s in slas]


@router.get("/api/v1/projects/{project_id}/slas", response_model=List[SlaClassResponse])
def get_project_sla_classes(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert alle für ein Projekt verfügbaren SLA-Klassen (globale + projektspezifische)."""
    repo = SlaRepository(db)
    slas = repo.get_for_project(current_user.id, project_id)
    return [_to_response(s) for s in slas]


@router.post("/api/v1/slas", response_model=SlaClassResponse, status_code=status.HTTP_201_CREATED)
def create_sla_class(
    req: SlaClassCreate,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Erstellt eine neue SLA-Klasse (global oder projektspezifisch)."""
    repo = SlaRepository(db)
    sla = repo.create(
        owner_id=current_user.id,
        name=req.name,
        description=req.description,
        color=req.color,
        is_global=req.is_global,
        project_id=req.project_id,
        metrics=req.metrics,
        tolerance=req.tolerance
    )
    return _to_response(sla)


@router.put("/api/v1/slas/{sla_id}", response_model=SlaClassResponse)
def update_sla_class(
    sla_id: uuid.UUID,
    req: SlaClassUpdate,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Aktualisiert eine bestehende SLA-Klasse."""
    repo = SlaRepository(db)
    sla = repo.update(
        sla_id=sla_id,
        owner_id=current_user.id,
        name=req.name,
        description=req.description,
        color=req.color,
        is_global=req.is_global,
        project_id=req.project_id,
        metrics=req.metrics,
        tolerance=req.tolerance
    )
    if not sla:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="SLA-Klasse nicht gefunden oder keine Berechtigung."
        )
    return _to_response(sla)


@router.delete("/api/v1/slas/{sla_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_sla_class(
    sla_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Löscht eine SLA-Klasse."""
    repo = SlaRepository(db)
    success = repo.delete(sla_id, current_user.id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="SLA-Klasse nicht gefunden oder keine Berechtigung."
        )
    return None
