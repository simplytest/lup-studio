import uuid
import subprocess
from pathlib import Path
from datetime import datetime, timezone
from typing import List, Optional, Dict, Any
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from src.backend.db.models import Project, ProjectFolder, ProjectScript, ProjectRelease, SlaClass
from src.backend.models.release_dto import ReleaseCreateRequest, ProjectReleaseDTO
from src.backend.models.auth_dto import UserResponse


class ReleaseService:
    @staticmethod
    def get_repo_commit_hash(project: Project, user: Optional[UserResponse] = None) -> str:
        """Versucht den aktuellen Git Commit-Hash des Workspace-Repositories zu ermitteln."""
        cfg = project.config_json or {}
        candidate = cfg.get("local_disk_path") or cfg.get("local_path")
        p = None
        if candidate:
            cp = Path(candidate).resolve()
            if cp.exists() and (cp / ".git").exists():
                p = cp

        if not p and user:
            default_base = Path(user.local_workspace_path or Path.home() / ".luprunner" / "workspaces").resolve()
            safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in project.name.strip())
            cp = default_base / safe_name
            if cp.exists() and (cp / ".git").exists():
                p = cp

        if p:
            try:
                res = subprocess.run(
                    ["git", "-C", str(p), "rev-parse", "HEAD"],
                    capture_output=True,
                    text=True,
                    check=False
                )
                if res.returncode == 0 and res.stdout.strip():
                    return res.stdout.strip()
            except Exception:
                pass

        return "manual-" + uuid.uuid4().hex[:8]

    @classmethod
    def list_releases(cls, db: Session, project_id: uuid.UUID) -> List[ProjectReleaseDTO]:
        releases = (
            db.query(ProjectRelease)
            .filter(ProjectRelease.project_id == project_id)
            .order_by(ProjectRelease.released_at.desc())
            .all()
        )
        result = []
        for r in releases:
            snap = r.snapshot_json or {}
            scripts = snap.get("scripts", [])
            dto = ProjectReleaseDTO(
                id=r.id,
                project_id=r.project_id,
                version=r.version,
                git_commit_hash=r.git_commit_hash,
                release_notes=r.release_notes,
                released_by=r.released_by,
                released_at=r.released_at,
                scripts_count=len(scripts),
                snapshot_json=snap
            )
            result.append(dto)
        return result

    @classmethod
    def get_latest_release(cls, db: Session, project_id: uuid.UUID) -> Optional[ProjectReleaseDTO]:
        r = (
            db.query(ProjectRelease)
            .filter(ProjectRelease.project_id == project_id)
            .order_by(ProjectRelease.released_at.desc())
            .first()
        )
        if not r:
            return None
        snap = r.snapshot_json or {}
        return ProjectReleaseDTO(
            id=r.id,
            project_id=r.project_id,
            version=r.version,
            git_commit_hash=r.git_commit_hash,
            release_notes=r.release_notes,
            released_by=r.released_by,
            released_at=r.released_at,
            scripts_count=len(snap.get("scripts", [])),
            snapshot_json=snap
        )

    @classmethod
    def get_release(cls, db: Session, project_id: uuid.UUID, release_id: uuid.UUID) -> ProjectReleaseDTO:
        r = (
            db.query(ProjectRelease)
            .filter(ProjectRelease.project_id == project_id, ProjectRelease.id == release_id)
            .first()
        )
        if not r:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Release nicht gefunden.")
        snap = r.snapshot_json or {}
        return ProjectReleaseDTO(
            id=r.id,
            project_id=r.project_id,
            version=r.version,
            git_commit_hash=r.git_commit_hash,
            release_notes=r.release_notes,
            released_by=r.released_by,
            released_at=r.released_at,
            scripts_count=len(snap.get("scripts", [])),
            snapshot_json=snap
        )

    @classmethod
    def create_release(
        cls,
        db: Session,
        project_id: uuid.UUID,
        req: ReleaseCreateRequest,
        user: Optional[UserResponse] = None
    ) -> ProjectReleaseDTO:
        project = db.query(Project).filter(
            Project.id == project_id,
            Project.deleted_at.is_(None)
        ).first()
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden.")

        version = req.version.strip()
        if not version:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Versionsnummer darf nicht leer sein.")

        existing = (
            db.query(ProjectRelease)
            .filter(ProjectRelease.project_id == project_id, ProjectRelease.version == version)
            .first()
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Ein Release mit der Version '{version}' existiert bereits für dieses Projekt."
            )

        commit_hash = cls.get_repo_commit_hash(project, user)

        # Folders
        folders = db.query(ProjectFolder).filter(ProjectFolder.project_id == project_id).all()
        folder_map = {f.id: f.name for f in folders}
        folder_data = [
            {
                "id": str(f.id),
                "name": f.name,
                "parent_id": str(f.parent_id) if f.parent_id else None
            }
            for f in folders
        ]

        # All scripts in project
        all_scripts = db.query(ProjectScript).filter(ProjectScript.project_id == project_id).all()

        # Filter strictly for executable scripts and exclude recordings
        executable_scripts = []
        for s in all_scripts:
            name_lower = s.name.lower()
            folder_name = folder_map.get(s.folder_id, "").lower() if s.folder_id else ""
            if folder_name == "recordings":
                continue
            if name_lower.endswith((".recipe.json", ".events.json", ".manifest.json", ".har")):
                continue
            if not name_lower.endswith((".js", ".ts", ".jmx", ".py")):
                continue

            executable_scripts.append({
                "id": str(s.id),
                "name": s.name,
                "folder_id": str(s.folder_id) if s.folder_id else None,
                "folder_name": folder_map.get(s.folder_id, ""),
                "version": s.version,
                "content": s.content,
                "script_options_json": s.script_options_json or {}
            })

        slas = db.query(SlaClass).filter(SlaClass.project_id == project_id).all()
        sla_data = [
            {
                "id": str(sla.id),
                "name": sla.name,
                "category": sla.category,
                "operator": sla.operator,
                "threshold": float(sla.threshold) if sla.threshold is not None else None,
                "time_window": sla.time_window
            }
            for sla in slas
        ]

        now = datetime.now(timezone.utc)
        snapshot = {
            "project_id": str(project.id),
            "project_name": project.name,
            "version": version,
            "git_commit_hash": commit_hash,
            "released_at": now.isoformat(),
            "scripts": executable_scripts,
            "folders": folder_data,
            "slas": sla_data,
            "config": project.config_json or {}
        }

        user_id = user.id if user and hasattr(user, "id") else None

        release = ProjectRelease(
            id=uuid.uuid4(),
            project_id=project_id,
            version=version,
            git_commit_hash=commit_hash,
            release_notes=req.release_notes,
            snapshot_json=snapshot,
            released_by=user_id,
            released_at=now
        )
        db.add(release)
        db.commit()
        db.refresh(release)

        return ProjectReleaseDTO(
            id=release.id,
            project_id=release.project_id,
            version=release.version,
            git_commit_hash=release.git_commit_hash,
            release_notes=release.release_notes,
            released_by=release.released_by,
            released_at=release.released_at,
            scripts_count=len(executable_scripts),
            snapshot_json=snapshot
        )
