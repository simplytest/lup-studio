import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.models.release_dto import ReleaseCreateRequest, ProjectReleaseDTO
from src.backend.services.release_service import ReleaseService

router = APIRouter(prefix="/api/v1/projects/{project_id}/releases", tags=["Project Releases"])


@router.get("", response_model=List[ProjectReleaseDTO])
def list_releases(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert alle Releases / Snapshots eines Projekts."""
    return ReleaseService.list_releases(db, project_id)


@router.post("", response_model=ProjectReleaseDTO, status_code=status.HTTP_201_CREATED)
def create_release(
    project_id: uuid.UUID,
    req: ReleaseCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Erstellt einen unveränderlichen Release-Snapshot für das Projekt in PostgreSQL."""
    return ReleaseService.create_release(db, project_id, req, current_user)


@router.get("/latest", response_model=Optional[ProjectReleaseDTO])
def get_latest_release(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert den neuesten Release-Snapshot eines Projekts."""
    return ReleaseService.get_latest_release(db, project_id)


@router.get("/{release_id}", response_model=ProjectReleaseDTO)
def get_release(
    project_id: uuid.UUID,
    release_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert einen bestimmten Release-Snapshot mit vollständigem Inhalt."""
    return ReleaseService.get_release(db, project_id, release_id)
