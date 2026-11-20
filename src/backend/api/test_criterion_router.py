import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.repositories.test_criterion_repo import TestCriterionRepository
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.models.test_criterion_dto import (
    TestCriterionCreate,
    TestCriterionUpdate,
    TestCriterionResponse
)

router = APIRouter(tags=["Test Criteria"])


def _to_response(crit) -> TestCriterionResponse:
    return TestCriterionResponse(
        id=crit.id,
        owner_id=crit.owner_id,
        project_id=crit.project_id,
        is_global=crit.is_global,
        name=crit.name,
        description=crit.description,
        payload=crit.payload_json or {},
        created_at=crit.created_at,
        updated_at=crit.updated_at
    )


@router.get("/api/v1/test-criteria", response_model=List[TestCriterionResponse])
def get_global_test_criteria(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert alle projektübergreifenden Testziele des eingeloggten Nutzers."""
    repo = TestCriterionRepository(db)
    criteria = repo.get_all_for_user(current_user.id)
    return [_to_response(c) for c in criteria]


@router.get("/api/v1/projects/{project_id}/test-criteria", response_model=List[TestCriterionResponse])
def get_project_test_criteria(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liefert alle für ein Projekt verfügbaren Testziele (globale + projektspezifische)."""
    repo = TestCriterionRepository(db)
    criteria = repo.get_for_project(current_user.id, project_id)
    return [_to_response(c) for c in criteria]


@router.post("/api/v1/test-criteria", response_model=TestCriterionResponse, status_code=status.HTTP_201_CREATED)
def create_test_criterion(
    req: TestCriterionCreate,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Erstellt ein neues Testziel (global oder projektspezifisch)."""
    repo = TestCriterionRepository(db)
    crit = repo.create(
        owner_id=current_user.id,
        name=req.name,
        description=req.description,
        is_global=req.is_global,
        project_id=req.project_id,
        payload=req.payload
    )
    return _to_response(crit)


@router.put("/api/v1/test-criteria/{criterion_id}", response_model=TestCriterionResponse)
def update_test_criterion(
    criterion_id: uuid.UUID,
    req: TestCriterionUpdate,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Aktualisiert ein bestehendes Testziel."""
    repo = TestCriterionRepository(db)
    crit = repo.update(
        criterion_id=criterion_id,
        owner_id=current_user.id,
        name=req.name,
        description=req.description,
        is_global=req.is_global,
        project_id=req.project_id,
        payload=req.payload
    )
    if not crit:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Testziel nicht gefunden oder keine Berechtigung."
        )
    return _to_response(crit)


@router.delete("/api/v1/test-criteria/{criterion_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_test_criterion(
    criterion_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Löscht ein Testziel."""
    repo = TestCriterionRepository(db)
    success = repo.delete(criterion_id, current_user.id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Testziel nicht gefunden oder keine Berechtigung."
        )
    return None
