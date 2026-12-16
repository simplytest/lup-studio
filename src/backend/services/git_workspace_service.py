"""Backwards-compatible facade composing all Git workspace management mixins."""

from src.backend.services.git_workspace import (
    GITIGNORE_TEMPLATE,
    JMETER_STARTER_TEMPLATE,
    K6_STARTER_TEMPLATE,
    PRIMARY_STANDARD_FOLDERS,
    README_TEMPLATE,
    STANDARD_WORKSPACE_FOLDERS,
    TRASH_DIR_NAME,
    TRASH_ENTRIES_DIR_NAME,
    WorkspaceFileOpsMixin,
    WorkspaceGitUtilsMixin,
    WorkspaceLifecycleMixin,
    WorkspaceManifestBridgeMixin,
    WorkspaceSyncMixin,
    WorkspaceTrashMixin,
)


class GitWorkspaceService(
    WorkspaceGitUtilsMixin,
    WorkspaceTrashMixin,
    WorkspaceLifecycleMixin,
    WorkspaceManifestBridgeMixin,
    WorkspaceFileOpsMixin,
    WorkspaceSyncMixin,
):
    """Unified Git-backed workspace facade preserving the historical API surface."""


__all__ = [
    "GITIGNORE_TEMPLATE",
    "GitWorkspaceService",
    "JMETER_STARTER_TEMPLATE",
    "K6_STARTER_TEMPLATE",
    "PRIMARY_STANDARD_FOLDERS",
    "README_TEMPLATE",
    "STANDARD_WORKSPACE_FOLDERS",
    "TRASH_DIR_NAME",
    "TRASH_ENTRIES_DIR_NAME",
]
