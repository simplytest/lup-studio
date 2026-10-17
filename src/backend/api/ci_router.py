"""
ci_router.py
API-Router für CI/CD-Pipelines (Jenkins, GitLab CI, GitHub Actions).
Erlaubt das Anstoßen und Auswerten von luprun-Konfigurationen per API-Key oder Token.
"""

import os
import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Header, Request, status, Response
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.models.run_config_dto import LuprunConfig, CiTriggerRequest, CiRunStatusResponse
from src.backend.services.ci_service import CiService
from src.backend.services.auth_service import AuthService
from src.backend.db.repositories.session_repo import SessionRepository

router = APIRouter(prefix="/api/v1/ci", tags=["CI/CD & Jenkins"])

DEFAULT_CI_KEY = os.getenv("LUPRUNNER_CI_API_KEY", "luprunner-ci-secret-token")


def verify_ci_auth(
    request: Request,
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """Prüft X-API-Key oder Bearer-Token für CI/CD Aufrufe."""
    # 1. API-Key Header prüfen
    if x_api_key and x_api_key == DEFAULT_CI_KEY:
        return {"sub": "jenkins-ci", "role": "ci_pipeline"}

    # 2. Bearer Token prüfen (entweder als API-Key oder als User-JWT)
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1].strip()
        if token == DEFAULT_CI_KEY:
            return {"sub": "jenkins-ci", "role": "ci_pipeline"}

        # Prüfe als User Session JWT
        payload = AuthService.decode_access_token(token)
        if payload and "sub" in payload:
            session_repo = SessionRepository(db)
            active_session = session_repo.get_active_session(token)
            if active_session:
                return payload

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="CI/CD Authentifizierung fehlgeschlagen. Bitte gültigen 'X-API-Key' Header oder Bearer-Token angeben."
    )


@router.post("/run", response_model=CiRunStatusResponse)
async def trigger_ci_run(
    body: CiTriggerRequest,
    auth: dict = Depends(verify_ci_auth),
    db: Session = Depends(get_db)
):
    """
    Stößt eine luprun-Konfiguration aus Jenkins oder anderen CI/CD-Tools an.
    Führt den Test aus, wertet SLAs aus und erzeugt JUnit-XML Reports.
    """
    if not body.config:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Keine 'config' (LuprunConfig) übergeben."
        )

    try:
        project, script = CiService.resolve_project_and_script(body.config, db)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))

    run_id = f"ci_{uuid.uuid4().hex[:12]}"

    if body.wait:
        # Synchron auf Fertigstellung warten (Standard in Jenkins CLI Steps)
        result = await CiService.run_ci_test(run_id, body.config, project, script)
        return result
    else:
        # Asynchron starten
        import asyncio
        asyncio.create_task(CiService.run_ci_test(run_id, body.config, project, script))
        return CiRunStatusResponse(
            run_id=run_id,
            status="pending",
            engine=body.config.engine or "k6",
            script_name=script.name,
            sla_passed=True,
            sla_results=[]
        )


@router.get("/runs/{run_id}/status", response_model=CiRunStatusResponse)
def get_ci_run_status(
    run_id: str,
    auth: dict = Depends(verify_ci_auth)
):
    """Gibt den aktuellen Status und Metriken eines CI-Laufs zurück."""
    run = CiService.active_runs.get(run_id)
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Run '{run_id}' nicht gefunden.")

    return CiRunStatusResponse(
        run_id=run["run_id"],
        status=run.get("status", "running"),
        start_time=run.get("start_time"),
        end_time=run.get("end_time"),
        duration_seconds=run.get("duration_seconds"),
        engine=run.get("engine", "k6"),
        script_name=run.get("script_name", ""),
        metrics_summary=run.get("metrics_summary"),
        sla_passed=run.get("sla_passed", True),
        sla_results=run.get("sla_results", []),
        junit_xml_available=bool(run.get("junit_xml")),
        console_logs=run.get("console_logs")
    )


@router.get("/runs/{run_id}/report.junit.xml")
def get_ci_junit_report(
    run_id: str,
    auth: dict = Depends(verify_ci_auth)
):
    """
    Liefert den JUnit-XML Report für Jenkins 'junit' Step zurück.
    """
    run = CiService.active_runs.get(run_id)
    if not run or not run.get("junit_xml"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"JUnit Report für Run '{run_id}' nicht gefunden.")

    return Response(
        content=run["junit_xml"],
        media_type="application/xml",
        headers={"Content-Disposition": f"attachment; filename=junit_{run_id}.xml"}
    )


@router.get("/runs/{run_id}/summary")
def get_ci_run_summary(
    run_id: str,
    auth: dict = Depends(verify_ci_auth)
):
    """Liefert die zusammenfassenden Testergebnisse als JSON."""
    run = CiService.active_runs.get(run_id)
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Run '{run_id}' nicht gefunden.")
    return run
