import uuid
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone
from sqlalchemy.orm import Session, joinedload
from src.backend.db.models import Project, ProjectFolder, ProjectScript

class ProjectRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(
        self,
        owner_id: uuid.UUID,
        name: str,
        description: Optional[str] = None,
        engine_type: str = "k6",
        config_json: Optional[Dict[str, Any]] = None
    ) -> Project:
        project = Project(
            owner_id=owner_id,
            name=name,
            description=description,
            engine_type=engine_type,
            config_json=config_json or {}
        )
        self.db.add(project)
        self.db.commit()
        self.db.refresh(project)
        return project

    def get_by_id(self, project_id: uuid.UUID, owner_id: uuid.UUID) -> Optional[Project]:
        return (
            self.db.query(Project)
            .options(
                joinedload(Project.folders).joinedload(ProjectFolder.scripts),
                joinedload(Project.scripts)
            )
            .filter(
                Project.id == project_id,
                Project.owner_id == owner_id,
                Project.deleted_at.is_(None)
            )
            .first()
        )

    def list_by_owner(self, owner_id: uuid.UUID) -> List[Project]:
        return (
            self.db.query(Project)
            .options(
                joinedload(Project.folders).joinedload(ProjectFolder.scripts),
                joinedload(Project.scripts)
            )
            .filter(Project.owner_id == owner_id, Project.deleted_at.is_(None))
            .order_by(Project.created_at.desc())
            .all()
        )

    def list_deleted_by_owner(self, owner_id: uuid.UUID) -> List[Project]:
        return (
            self.db.query(Project)
            .filter(Project.owner_id == owner_id, Project.deleted_at.is_not(None))
            .order_by(Project.deleted_at.desc())
            .all()
        )

    def get_deleted_by_id(self, project_id: uuid.UUID, owner_id: uuid.UUID) -> Optional[Project]:
        return self.db.query(Project).filter(
            Project.id == project_id,
            Project.owner_id == owner_id,
            Project.deleted_at.is_not(None)
        ).first()

    def mark_deleted(
        self,
        project: Project,
        workspace_path: str,
        archive_path: str
    ) -> None:
        project.deleted_at = datetime.now(timezone.utc)
        project.deleted_workspace_path = workspace_path
        project.trash_archive_path = archive_path
        self.db.commit()

    def restore_deleted(self, project: Project, workspace_path: str) -> None:
        config = dict(project.config_json or {})
        config["local_disk_path"] = workspace_path
        project.config_json = config
        project.deleted_at = None
        project.deleted_workspace_path = None
        project.trash_archive_path = None
        self.db.commit()

    def delete(self, project_id: uuid.UUID, owner_id: uuid.UUID) -> bool:
        project = self.db.query(Project).filter(
            Project.id == project_id,
            Project.owner_id == owner_id,
            Project.deleted_at.is_not(None)
        ).first()
        if not project:
            return False
        self.db.delete(project)
        self.db.commit()
        return True

    def update(
        self,
        project_id: uuid.UUID,
        owner_id: uuid.UUID,
        name: Optional[str] = None,
        description: Optional[str] = None,
        config_json: Optional[Dict[str, Any]] = None
    ) -> Optional[Project]:
        project = self.get_by_id(project_id, owner_id)
        if not project:
            return None
        if name is not None:
            project.name = name
        if description is not None:
            project.description = description
        if config_json is not None:
            project.config_json = config_json
        self.db.commit()
        self.db.refresh(project)
        return project
