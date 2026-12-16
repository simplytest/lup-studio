"""Domain-focused submodules backing `GitWorkspaceService`."""

from src.backend.services.git_workspace.file_ops import WorkspaceFileOpsMixin
from src.backend.services.git_workspace.git_utils import (
    COMPANION_ALL_SUFFIXES,
    COMPANION_SIDECAR_SUFFIXES,
    GITIGNORE_TEMPLATE,
    JMETER_STARTER_TEMPLATE,
    K6_STARTER_TEMPLATE,
    PRIMARY_STANDARD_FOLDERS,
    README_TEMPLATE,
    STANDARD_WORKSPACE_FOLDERS,
    TRASH_DIR_NAME,
    TRASH_ENTRIES_DIR_NAME,
    WorkspaceGitUtilsMixin,
)
from src.backend.services.git_workspace.lifecycle import WorkspaceLifecycleMixin
from src.backend.services.git_workspace.manifest_bridge import WorkspaceManifestBridgeMixin
from src.backend.services.git_workspace.sync import WorkspaceSyncMixin
from src.backend.services.git_workspace.trash import WorkspaceTrashMixin

__all__ = [
    "COMPANION_ALL_SUFFIXES",
    "COMPANION_SIDECAR_SUFFIXES",
    "GITIGNORE_TEMPLATE",
    "JMETER_STARTER_TEMPLATE",
    "K6_STARTER_TEMPLATE",
    "PRIMARY_STANDARD_FOLDERS",
    "README_TEMPLATE",
    "STANDARD_WORKSPACE_FOLDERS",
    "TRASH_DIR_NAME",
    "TRASH_ENTRIES_DIR_NAME",
    "WorkspaceFileOpsMixin",
    "WorkspaceGitUtilsMixin",
    "WorkspaceLifecycleMixin",
    "WorkspaceManifestBridgeMixin",
    "WorkspaceSyncMixin",
    "WorkspaceTrashMixin",
]
