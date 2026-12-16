"""Thin backwards-compatible FastAPI router facade composing domain sub-routers for Projects."""

import logging

from fastapi import APIRouter

from src.backend.api.project_routes import (
    BulkDeleteScriptsRequest,
    ProjectSearchRequest,
    ProjectSearchResponse,
    RevealInExplorerRequest,
    SearchFileResult,
    SearchMatchItem,
    _require_workspace_manifest_writable,
    _resolve_target_folder_id,
    _workspace_archive_path,
    crud_router,
    enrich_project_with_companions,
    enrich_script_companions,
    scripts_router,
    scripts_saveas_router,
    search_router,
    tools_router,
    tools_static_router,
)

logger = logging.getLogger("lup.project_router")

_PROJECTS_PREFIX = "/api/v1/projects"
router = APIRouter(tags=["Projects"])

# Register static routes BEFORE parameterized /{project_id} routes so FastAPI never
# attempts to parse "/convert-har" or "/workspace-trash" as project_id: uuid.UUID.
router.include_router(tools_static_router, prefix=_PROJECTS_PREFIX)
router.include_router(crud_router, prefix=_PROJECTS_PREFIX)
router.include_router(scripts_saveas_router, prefix=_PROJECTS_PREFIX)
router.include_router(scripts_router, prefix=_PROJECTS_PREFIX)
router.include_router(tools_router, prefix=_PROJECTS_PREFIX)
router.include_router(search_router, prefix=_PROJECTS_PREFIX)

__all__ = [
    "router",
    "logger",
    "_resolve_target_folder_id",
    "_require_workspace_manifest_writable",
    "_workspace_archive_path",
    "enrich_script_companions",
    "enrich_project_with_companions",
    "BulkDeleteScriptsRequest",
    "RevealInExplorerRequest",
    "SearchMatchItem",
    "SearchFileResult",
    "ProjectSearchRequest",
    "ProjectSearchResponse",
]
