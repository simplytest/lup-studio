"""Domain sub-routers and helpers for the Projects API."""

from src.backend.api.project_routes.crud_router import router as crud_router
from src.backend.api.project_routes.helpers import (
    _require_workspace_manifest_writable,
    _resolve_target_folder_id,
    _workspace_archive_path,
    enrich_project_with_companions,
    enrich_script_companions,
)
from src.backend.api.project_routes.scripts_router import (
    BulkDeleteScriptsRequest,
    router as scripts_router,
)
from src.backend.api.project_routes.scripts_saveas_router import router as scripts_saveas_router
from src.backend.api.project_routes.search_router import (
    ProjectSearchRequest,
    ProjectSearchResponse,
    SearchFileResult,
    SearchMatchItem,
    router as search_router,
)
from src.backend.api.project_routes.tools_router import (
    RevealInExplorerRequest,
    router as tools_router,
    static_router as tools_static_router,
)

__all__ = [
    "crud_router",
    "scripts_saveas_router",
    "scripts_router",
    "tools_static_router",
    "tools_router",
    "search_router",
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
