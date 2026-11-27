from fastapi import APIRouter, Depends, Header, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional

from src.backend.services.browser_service import BrowserService
from src.backend.services.host_browser_bridge import HostBrowserBridge, HostBrowserBridgeError
from src.backend.services.recorder_service.session_manager import RecordingSessionManager
from src.backend.api.auth_router import get_current_user, security
from src.backend.db.connection import get_db
from src.backend.models.auth_dto import UserResponse
from src.backend.db.repositories.settings_repo import UserSettingsRepository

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
    recording_engine: str = Field(default="cdp")  # "cdp" oder "proxy"
    domain_filters: Optional[List[str]] = None
    capture_browser_events: bool = True
    script_name: str = Field(default="user_flow.js")
    project_id: Optional[str] = None
    folder_id: Optional[str] = None
    host_agent_token: Optional[str] = None


class RecordingEventRequest(BaseModel):
    type: str
    payload: Dict[str, Any]


class ReplayEventsWithRecordingRequest(BaseModel):
    url: str = Field(default="https://test.k6.io")
    target_origin: str = Field(default="")
    allowed_origins: List[str] = Field(default_factory=list)
    browser_id: str = Field(default="chrome")
    events: List[Dict[str, Any]] = Field(default_factory=list)
    domain_filters: Optional[List[str]] = None
    script_name: str = Field(default="replay_flow.har")
    step_delay_sec: float = Field(default=0.8)
    host_agent_token: Optional[str] = None


def _http_origin(value: str) -> str:
    from urllib.parse import urlparse

    parsed = urlparse(value or "")
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("Nur vollständige HTTP(S)-Origins sind zulässig.")
    if parsed.username or parsed.password:
        raise ValueError("Credentials in Replay-URLs sind nicht zulässig.")
    try:
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Ungültiger Port in Replay-Origin.") from exc
    host = parsed.hostname.lower()
    if ":" in host:
        host = f"[{host}]"
    default_port = 80 if parsed.scheme == "http" else 443
    return f"{parsed.scheme}://{host}" + (f":{port}" if port and port != default_port else "")


def _validate_replay_origins(req: ReplayEventsWithRecordingRequest) -> List[str]:
    try:
        target_origin = _http_origin(req.target_origin)
        if target_origin != req.target_origin.rstrip("/"):
            raise ValueError("Ziel-Origin muss kanonisch ohne Pfad oder Query angegeben werden.")
        start_origin = _http_origin(req.url)
        if start_origin != target_origin:
            raise ValueError("Die Start-URL stimmt nicht mit der freigegebenen Ziel-Origin überein.")

        allowed_origins = []
        for value in req.allowed_origins:
            normalized = _http_origin(value)
            if normalized != value.rstrip("/"):
                raise ValueError("Erlaubte Origins müssen kanonisch ohne Pfad oder Query angegeben werden.")
            allowed_origins.append(normalized)
        allowed_origins = list(dict.fromkeys(allowed_origins))
        if target_origin not in allowed_origins:
            raise ValueError("Die Ziel-Origin fehlt in der Replay-Freigabe.")

        for event in req.events:
            if (event.get("type") or "").lower() not in {"navigate", "navigation"}:
                continue
            payload = event.get("payload") if isinstance(event.get("payload"), dict) else event
            navigation_url = payload.get("url") or event.get("url")
            if navigation_url and _http_origin(navigation_url) not in allowed_origins:
                raise ValueError("Eine aufgezeichnete Navigation liegt außerhalb der freigegebenen Origins.")
        return allowed_origins
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


class RecentUrlRequest(BaseModel):
    url: str


@router.get("/recent-urls")
def get_recent_recording_urls(
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Gibt die zuletzt verwendeten Aufnahme-URLs / Domains (LRU-Liste) aus der Datenbank zurück.
    """
    repo = UserSettingsRepository(db)
    urls = repo.get_recent_recording_urls(current_user.id if current_user else None)
    return {"recent_urls": urls}


@router.post("/recent-urls")
def add_recent_recording_url(
    req: RecentUrlRequest,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Fügt eine URL zur LRU-Liste der zuletzt verwendeten Domains hinzu.
    """
    repo = UserSettingsRepository(db)
    urls = repo.add_recent_recording_url(req.url, current_user.id if current_user else None)
    return {"recent_urls": urls}


@router.delete("/recent-urls")
def remove_recent_recording_url(
    url: str,
    current_user: Optional[UserResponse] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Entfernt eine URL aus der LRU-Liste der zuletzt verwendeten Domains.
    """
    repo = UserSettingsRepository(db)
    urls = repo.remove_recent_recording_url(url, current_user.id if current_user else None)
    return {"recent_urls": urls}


@router.get("/browsers", response_model=List[Dict[str, Any]])
def list_browsers(
    x_lup_agent_control_token: Optional[str] = Header(default=None)
):
    """
    Ermittelt alle auf dem System installierten Webbrowser für die Aufzeichnung.
    """
    if HostBrowserBridge.is_enabled():
        try:
            return HostBrowserBridge.list_browsers(x_lup_agent_control_token)
        except HostBrowserBridgeError as exc:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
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
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Startet eine interaktive LuP Studio Recording Session mit injiziertem Floating HUD.
    Speichert die aufgerufene URL automatisch in der LRU-Liste der DB.
    """
    try:
        # In LRU-Historie in DB sichern
        try:
            repo = UserSettingsRepository(db)
            repo.add_recent_recording_url(req.url, current_user.id if current_user else None)
        except Exception as e:
            print(f"[recording_router] Notice: Konnte URL nicht in LRU speichern: {e}")

        result = RecordingSessionManager.start_session(
            url=req.url,
            browser_id=req.browser_id,
            recording_engine=req.recording_engine,
            domain_filters=req.domain_filters,
            capture_browser_events=req.capture_browser_events,
            script_name=req.script_name,
            project_id=req.project_id,
            folder_id=req.folder_id,
            owner_id=current_user.id,
            host_agent_token=req.host_agent_token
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
    current_user: UserResponse = Depends(get_current_user)
):
    """
    Beendet die aktive Recording Session.
    """
    result = RecordingSessionManager.stop_owned_session(current_user.id)
    if result and result.get("success") is False:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Keine eigene aktive Recording-Sitzung gefunden."
        )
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


@router.post("/session/replay-events")
def replay_events_with_auto_recording(
    req: ReplayEventsWithRecordingRequest,
    current_user: UserResponse = Depends(get_current_user)
):
    """
    Führt ein aufgezeichnetes Event-Driven Browser-Skript (DOM-Events / Aktionen)
    automatisiert über Chrome CDP aus und zeichnet dabei parallel ein zweites HAR (Replay-HAR) auf.
    """
    allowed_origins = _validate_replay_origins(req)
    result = RecordingSessionManager.replay_events_with_recording(
        url=req.url,
        events=req.events,
        allowed_origins=allowed_origins,
        domain_filters=req.domain_filters,
        script_name=req.script_name,
        step_delay_sec=req.step_delay_sec,
        browser_id=req.browser_id,
        owner_id=current_user.id,
        host_agent_token=req.host_agent_token
    )
    if not result.get("success"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result.get("error", "Automatisches Replay-Recording konnte nicht ausgeführt werden.")
        )
    return result


@router.post("/session/replay/cancel")
def cancel_replay_session(
    current_user: UserResponse = Depends(get_current_user)
):
    """Bricht ein laufendes Replay ab, das dem angemeldeten Benutzer gehört."""
    result = RecordingSessionManager.cancel_replay(current_user.id)
    if not result.get("success"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Keine eigene aktive Replay-Sitzung gefunden."
        )
    return result
