import uuid
from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
from src.backend.db.models import ProjectFolder, ProjectScript

class ScriptRepository:
    def __init__(self, db: Session):
        self.db = db

    # ==========================================
    # ORDNER
    # ==========================================
    def create_folder(self, project_id: uuid.UUID, name: str, parent_id: Optional[uuid.UUID] = None) -> ProjectFolder:
        folder = ProjectFolder(
            project_id=project_id,
            name=name,
            parent_id=parent_id
        )
        self.db.add(folder)
        self.db.commit()
        self.db.refresh(folder)
        return folder

    def list_folders(self, project_id: uuid.UUID) -> List[ProjectFolder]:
        return (
            self.db.query(ProjectFolder)
            .filter(ProjectFolder.project_id == project_id)
            .order_by(ProjectFolder.name.asc())
            .all()
        )

    def get_folder(self, folder_id: uuid.UUID, project_id: uuid.UUID) -> Optional[ProjectFolder]:
        return self.db.query(ProjectFolder).filter(
            ProjectFolder.id == folder_id,
            ProjectFolder.project_id == project_id
        ).first()

    def get_folder_disk_path(self, folder_id: uuid.UUID, project_id: uuid.UUID) -> str:
        """
        Ermittelt den relativen Pfad eines Ordners (z. B. 'tests/subfolder') durch Auflösen von parent_id.
        """
        parts = []
        curr = self.get_folder(folder_id, project_id)
        visited = set()
        while curr and curr.id not in visited:
            visited.add(curr.id)
            parts.insert(0, curr.name)
            if curr.parent_id:
                curr = self.get_folder(curr.parent_id, project_id)
            else:
                break
        return "/".join(parts)

    def update_folder(self, folder_id: uuid.UUID, project_id: uuid.UUID, name: Optional[str] = None, parent_id: Optional[uuid.UUID] = None) -> Optional[ProjectFolder]:
        folder = self.get_folder(folder_id, project_id)
        if not folder:
            return None
        if name is not None:
            folder.name = name
        if parent_id is not None:
            folder.parent_id = parent_id
        self.db.commit()
        self.db.refresh(folder)
        return folder

    def delete_folder(self, folder_id: uuid.UUID, project_id: uuid.UUID) -> bool:
        folder = self.db.query(ProjectFolder).filter(
            ProjectFolder.id == folder_id,
            ProjectFolder.project_id == project_id
        ).first()
        if not folder:
            return False
        self.db.delete(folder)
        self.db.commit()
        return True

    # ==========================================
    # SKRIPTE
    # ==========================================
    def create_script(
        self,
        project_id: uuid.UUID,
        name: str,
        content: str,
        folder_id: Optional[uuid.UUID] = None,
        script_options_json: Optional[Dict[str, Any]] = None,
        raw_har_content: Optional[str] = None,
        script_id: Optional[uuid.UUID] = None
    ) -> ProjectScript:
        script = ProjectScript(
            id=script_id or uuid.uuid4(),
            project_id=project_id,
            folder_id=folder_id,
            name=name,
            content=content,
            raw_har_content=raw_har_content,
            script_options_json=script_options_json or {}
        )
        self.db.add(script)
        self.db.commit()
        self.db.refresh(script)
        return script

    def get_script(self, script_id: uuid.UUID, project_id: uuid.UUID) -> Optional[ProjectScript]:
        return (
            self.db.query(ProjectScript)
            .filter(ProjectScript.id == script_id, ProjectScript.project_id == project_id)
            .first()
        )

    def list_scripts(self, project_id: uuid.UUID, folder_id: Optional[uuid.UUID] = None) -> List[ProjectScript]:
        q = self.db.query(ProjectScript).filter(ProjectScript.project_id == project_id)
        if folder_id is not None:
            q = q.filter(ProjectScript.folder_id == folder_id)
        return q.order_by(ProjectScript.name.asc()).all()

    def update_script(
        self,
        script_id: uuid.UUID,
        project_id: uuid.UUID,
        content: Optional[str] = None,
        name: Optional[str] = None,
        folder_id: Optional[uuid.UUID] = None,
        script_options_json: Optional[Dict[str, Any]] = None,
        increment_version: bool = False
    ) -> Optional[ProjectScript]:
        script = self.get_script(script_id, project_id)
        if not script:
            return None
        if content is not None:
            script.content = content
            if increment_version:
                script.version += 1
        if name is not None:
            script.name = name
        if folder_id is not None:
            script.folder_id = folder_id
        if script_options_json is not None:
            script.script_options_json = script_options_json
        self.db.commit()
        self.db.refresh(script)
        return script

    def delete_script(self, script_id: uuid.UUID, project_id: uuid.UUID) -> bool:
        script = self.get_script(script_id, project_id)
        if not script:
            return False
        self.db.delete(script)
        self.db.commit()
        return True
