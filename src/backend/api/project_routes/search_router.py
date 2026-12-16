"""Global project search endpoint delegating to search_service."""

import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from src.backend.api.auth_router import get_current_user
from src.backend.api.project_routes.helpers import get_owned_project_or_404
from src.backend.api.project_routes.search_service import (
    ProjectSearchRequest,
    ProjectSearchResponse,
    SearchFileResult,
    SearchMatchItem,
    execute_project_search,
)
from src.backend.db.connection import get_db
from src.backend.models.auth_dto import UserResponse

router = APIRouter()

__all__ = [
    "router",
    "SearchMatchItem",
    "SearchFileResult",
    "ProjectSearchRequest",
    "ProjectSearchResponse",
    "search_project",
]


@router.post("/{project_id}/search", response_model=ProjectSearchResponse)
def search_project(
    project_id: uuid.UUID,
    req: ProjectSearchRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Search across scripts, test data, load-test scenarios, SLAs, and backlog items."""
    project = get_owned_project_or_404(db, project_id, current_user.id)
    return execute_project_search(db, project_id, req, project=project)
