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
    script = script_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden")

    project_disk_path = project.config_json.get("local_disk_path") if project.config_json else None
    if not project_disk_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Projekt hat keinen lokalen Pfad auf der Festplatte konfiguriert")

    script_content = (body.content if body and body.content is not None else script.content) or ""

    if script.name.lower().endswith((".har", ".recipe.json", ".events.json", ".manifest.json")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="HAR-Aufnahmen und Metadateien können nicht direkt als Lasttest ausgeführt werden. Bitte konvertieren Sie die Aufnahme im HAR Studio zuerst in ein k6- oder JMeter-Skript."
        )

    if script.name.lower().endswith(".jmx"):
        generator = ExecutionService.run_jmeter_stream(
            project_disk_path=project_disk_path,
            script_name=script.name,
            script_content=script_content,
            run_id=str(script_id)
        )
    else:
        generator = ExecutionService.run_k6_stream(
            project_disk_path=project_disk_path,
            script_name=script.name,
            script_content=script_content,
            run_id=str(script_id)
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


@router.post("/stop/{project_id}/{script_id}")
def stop_script_execution(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Bricht die aktuelle k6-Ausführung für das angegebene Skript sofort ab.
    """
    stopped = ExecutionService.stop_run(str(script_id))
    return {
        "status": "ok",
        "script_id": str(script_id),
        "stopped": stopped,
        "message": "Ausführung erfolgreich gestoppt" if stopped else "Kein aktiver Prozess gefunden"
    }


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
    script = script_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden")

    project_disk_path = project.config_json.get("local_disk_path") if project.config_json else None
    if not project_disk_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Projekt hat keinen lokalen Pfad")

    res = ExecutionService.get_latest_testrun(project_disk_path, script.name)
    if not res:
        return {"testrun": None}

    return {"testrun": res}


@router.get("/testrun-file/{project_id}/{script_id}/{filename}")
def get_testrun_file(
    project_id: uuid.UUID,
    script_id: uuid.UUID,
    filename: str,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liest den Dateiinhalt einer Testrun-Datei (z.B. summary.json, traffic.json, jmeter_console.log, results.jtl) aus."""
    proj_repo = ProjectRepository(db)
    project = proj_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")

    script_repo = ScriptRepository(db)
    script = script_repo.get_script(script_id, project_id)
    if not script:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skript nicht gefunden")

    project_disk_path = project.config_json.get("local_disk_path") if project.config_json else None
    if not project_disk_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Projekt hat keinen lokalen Pfad")

    res = ExecutionService.get_testrun_file(project_disk_path, script.name, filename)
    if not res:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Datei nicht gefunden")

    return res


@router.get("/statuses/{project_id}")
def get_project_testrun_statuses(
    project_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Gibt den Testrun-Status aller Skripte im Projekt zurück (für Status-Punkte im Explorer)."""
    proj_repo = ProjectRepository(db)
    project = proj_repo.get_by_id(project_id, current_user.id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Projekt nicht gefunden")

    project_disk_path = project.config_json.get("local_disk_path") if project.config_json else None
    if not project_disk_path:
        return {"statuses": {}}

    statuses = ExecutionService.get_all_testrun_statuses(project_disk_path)
    return {"statuses": statuses}


class StepExecutionRequest(BaseModel):
    method: str = "GET"
    url: str
    headers: Optional[dict] = None
    body: Optional[str] = None
    timeout_ms: int = 15000


@router.post("/execute-step")
def execute_single_step(
    req: StepExecutionRequest,
    current_user: UserResponse = Depends(get_current_user),
):
    """Führt einen einzelnen HTTP-Request isoliert aus (für Einzelschritt- & Bis-hierhin-Ausführung im Flow Studio)."""
    import time
    import requests
    import urllib3
    urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

    headers = dict(req.headers or {})
    headers.pop("host", None)
    headers.pop("Host", None)
    headers.pop("content-length", None)
    headers.pop("Content-Length", None)

    t0 = time.time()
    try:
        data = req.body.encode("utf-8") if req.body is not None else None
        res = requests.request(
            method=req.method.upper(),
            url=req.url,
            headers=headers,
            data=data,
            timeout=max(1.0, req.timeout_ms / 1000.0),
            allow_redirects=True,
            verify=False
        )
        duration_ms = int((time.time() - t0) * 1000)
        return {
            "status_code": res.status_code,
            "status_text": res.reason,
            "headers": dict(res.headers),
            "body": res.text[:50000],
            "duration_ms": duration_ms,
            "url": res.url,
            "error": None
        }
    except Exception as e:
        duration_ms = int((time.time() - t0) * 1000)
        return {
            "status_code": 0,
            "status_text": "Request Error",
            "headers": {},
            "body": str(e),
            "duration_ms": duration_ms,
            "url": req.url,
            "error": str(e)
        }
