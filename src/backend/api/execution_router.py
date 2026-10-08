import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.repositories.project_repo import ProjectRepository
from src.backend.db.repositories.script_repo import ScriptRepository
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.services.execution_service import ExecutionService


router = APIRouter(prefix="/api/v1/execution", tags=["Execution"])


class ExecuteScriptRequest(BaseModel):
    content: Optional[str] = None


@router.post("/run-stream/{project_id}/{script_id}")
async def run_script_stream(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    body: Optional[ExecuteScriptRequest] = None,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Führt ein k6-Skript mit dem integrierten Standalone-Binary aus,
    streamt die Ausführung und Protokolldaten in Echtzeit (SSE)
    und speichert die Ergebnisse unter <project>/testruns/<script_folder>.
    """
    proj_repo = ProjectRepository(db)
    project = proj_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")

    script_repo = ScriptRepository(db)
    script = script_repo.get_by_id(script_id)
    if not script or script.project_id != project_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden")

    project_disk_path = project.config_json.get("local_disk_path") if project.config_json else None
    if not project_disk_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Projekt hat keinen lokalen Pfad auf der Festplatte konfiguriert")

    script_content = (body.content if body and body.content is not None else script.content) or ""

    generator = ExecutionService.run_k6_stream(
        project_disk_path=project_disk_path,
        script_name=script.name,
        script_content=script_content
    )

    return StreamingResponse(
        generator,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )


@router.get("/latest-testrun/{project_id}/{script_id}")
def get_latest_testrun(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Gibt den letzten gespeicherten Testrun für das Skript zurück."""
    proj_repo = ProjectRepository(db)
    project = proj_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")

    script_repo = ScriptRepository(db)
    script = script_repo.get_by_id(script_id)
    if not script or script.project_id != project_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden")

    project_disk_path = project.config_json.get("local_disk_path") if project.config_json else None
    if not project_disk_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Projekt hat keinen lokalen Pfad")

    res = ExecutionService.get_latest_testrun(project_disk_path, script.name)
    if not res:
        return {"testrun": None}

    return {"testrun": res}
