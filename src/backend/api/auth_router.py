import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.models import UserSession
from src.backend.db.repositories.user_repo import UserRepository
from src.backend.db.repositories.session_repo import SessionRepository
from src.backend.services.auth_service import AuthService
from src.backend.models.auth_dto import (
    UserRegisterRequest,
    UserLoginRequest,
    UserResponse,
    TokenResponse
)
from src.backend.config import config

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])
security = HTTPBearer(auto_error=False)

# Konfigurierbares Inaktivitäts-Timeout (Standard: 10 Stunden)
SESSION_INACTIVITY_HOURS = config.session_inactivity_hours

def extract_machine_info(request: Request) -> str:
    client_ip = request.client.host if request.client else "127.0.0.1"
    user_agent = request.headers.get("user-agent", "Unbekanntes Gerät/Browser")
    return f"{client_ip} | {user_agent}"[:500]

def get_auth_service(db: Session = Depends(get_db)) -> AuthService:
    user_repo = UserRepository(db)
    return AuthService(user_repo)

def get_current_user(
    auth: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
) -> UserResponse:
    if not auth or not auth.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Nicht authentifiziert. Bitte einloggen."
        )

    # 1. JWT Payload prüfen
    payload = AuthService.decode_access_token(auth.credentials)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Ungültiges oder abgelaufenes Token."
        )

    # 2. Datenbank-Sitzung und Inaktivität prüfen (Sliding Window, z.B. 10 Stunden)
    session_repo = SessionRepository(db)
    active_session = session_repo.get_active_session(auth.credentials, max_idle_hours=SESSION_INACTIVITY_HOURS)
    if not active_session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Sitzung wegen Inaktivität (> {SESSION_INACTIVITY_HOURS:g}h) abgelaufen oder ungültig. Bitte erneut anmelden."
        )

    # 3. Benutzer laden
    user_repo = UserRepository(db)
    user = user_repo.get_by_id(uuid.UUID(payload["sub"]))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Benutzer nicht gefunden.")

    return UserResponse.model_validate(user)

@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(
    req: UserRegisterRequest,
    request: Request,
    service: AuthService = Depends(get_auth_service),
    db: Session = Depends(get_db)
):
    try:
        user, token = service.register(req)
        # Sitzung in PostgreSQL anlegen mit Benutzer & Maschinen-Info
        session_repo = SessionRepository(db)
        session_repo.create_session(
            user_id=user.id,
            token=token,
            machine_info=extract_machine_info(request)
        )
        return TokenResponse(
            access_token=token,
            user=UserResponse.model_validate(user)
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

@router.post("/login", response_model=TokenResponse)
def login(
    req: UserLoginRequest,
    request: Request,
    service: AuthService = Depends(get_auth_service),
    db: Session = Depends(get_db)
):
    try:
        user, token = service.login(req)
        # Sitzung in PostgreSQL anlegen mit Benutzer & Maschinen-Info
        session_repo = SessionRepository(db)
        session_repo.create_session(
            user_id=user.id,
            token=token,
            machine_info=extract_machine_info(request)
        )
        return TokenResponse(
            access_token=token,
            user=UserResponse.model_validate(user)
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(e))

@router.post("/logout")
def logout(
    auth: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
):
    """Löscht die aktive Benutzersitzung aus der PostgreSQL-Datenbank."""
    if auth and auth.credentials:
        session_repo = SessionRepository(db)
        session_repo.delete_session(auth.credentials)
    return {"message": "Erfolgreich abgemeldet und Sitzung beendet."}

@router.get("/me", response_model=UserResponse)
def get_me(current_user: UserResponse = Depends(get_current_user)):
    return current_user

@router.get("/sessions")
def list_my_sessions(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Gibt alle aktiven Sitzungen/Maschinen des angemeldeten Benutzers zurück."""
    sessions = db.query(UserSession).filter(UserSession.user_id == current_user.id).order_by(UserSession.last_activity_at.desc()).all()
    return [
        {
            "id": str(s.id),
            "machine_info": s.machine_info,
            "created_at": s.created_at,
            "last_activity_at": s.last_activity_at
        }
        for s in sessions
    ]
