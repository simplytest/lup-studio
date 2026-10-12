from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional

from src.backend.services.browser_service import BrowserService
from src.backend.services.recorder_service.session_manager import RecordingSessionManager
from src.backend.api.auth_router import get_current_user, security
from src.backend.db.connection import get_db
from src.backend.models.auth_dto import UserResponse

router = APIRouter(prefix="/api/v1/recording", tags=["Recording"])


def get_optional_current_user(
    auth: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db)
) -> Optional[UserResponse]:
    if not auth or not auth.credentials:
        return None
    try:
        return get_current_user(auth, db)
    except Exception:
        return None


class BrowserLaunchRequest(BaseModel):
    browser_id: str = Field(default="chrome")
    url: str = Field(default="https://test.k6.io")


class RecordingSessionStartRequest(BaseModel):
    url: str = Field(default="https://test.k6.io")
    browser_id: str = Field(default="chrome")
    domain_filters: Optional[List[str]] = None
    capture_browser_events: bool = True
    script_name: str = Field(default="user_flow.js")
    project_id: Optional[str] = None
    folder_id: Optional[str] = None


class RecordingEventRequest(BaseModel):
    type: str
    payload: Dict[str, Any]


@router.get("/browsers", response_model=List[Dict[str, Any]])
def list_browsers():
    """
    Ermittelt alle auf dem System installierten Webbrowser für die Aufzeichnung.
    """
    return BrowserService.get_available_browsers()


@router.post("/launch")
def launch_browser(
    req: BrowserLaunchRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """
    Startet den gewählten Browser auf dem Host-System mit der Ziel-URL.
    """
    result = BrowserService.launch_browser_for_recording(
        browser_id=req.browser_id,
        url=req.url
    )
    if not result.get("success"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result.get("error", "Browser konnte nicht gestartet werden.")
        )
    return result


@router.post("/session/start")
def start_recording_session(
    req: RecordingSessionStartRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """
    Startet eine interaktive LuP Studio Recording Session mit injiziertem Floating HUD.
    """
    try:
        result = RecordingSessionManager.start_session(
            url=req.url,
            browser_id=req.browser_id,
            domain_filters=req.domain_filters,
            capture_browser_events=req.capture_browser_events,
            script_name=req.script_name,
            project_id=req.project_id,
            folder_id=req.folder_id
        )
        if not result.get("success"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=result.get("error", "Recording-Session konnte nicht gestartet werden.")
            )
        return result
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Server-Fehler beim Starten der Aufnahme: {str(e)}"
        )


@router.post("/session/stop")
def stop_recording_session(
    current_user: Optional[UserResponse] = Depends(get_optional_current_user)
):
    """
    Beendet die aktive Recording Session.
    """
    result = RecordingSessionManager.stop_session()
    return result or {"status": "no_active_session"}


@router.get("/session/status")
def get_recording_session_status():
    """
    Gibt den aktuellen Status der Recording Session zurück.
    """
    return RecordingSessionManager.get_status()


@router.post("/events")
def receive_recording_event(req: RecordingEventRequest):
    """
    Empfängt Events aus dem In-Browser HUD (Transaktionen, Checks, Clicks).
    Kein Auth-Token erforderlich, da direkt aus der Browser-Session gesendet.
    """
    return RecordingSessionManager.record_event(req.type, req.payload)
