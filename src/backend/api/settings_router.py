from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.repositories.settings_repo import UserSettingsRepository
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import UserResponse
from src.backend.models.settings_dto import UserSettingsResponse, UserSettingsUpdateRequest

router = APIRouter(prefix="/api/v1/user/settings", tags=["User Settings"])


@router.get("", response_model=UserSettingsResponse)
def get_user_settings(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Gibt die gespeicherten Einstellungen (inkl. Layout/Theme) des Benutzers zurück."""
    repo = UserSettingsRepository(db)
    settings = repo.get_or_create(current_user.id)
    return UserSettingsResponse(
        theme=settings.theme,
        settings_json=settings.settings_json or {}
    )


@router.put("", response_model=UserSettingsResponse)
def update_user_settings(
    req: UserSettingsUpdateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Aktualisiert Theme ('dark'/'light') oder individuelle Benutzereinstellungen in der Datenbank."""
    if req.theme and req.theme not in ("dark", "light"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ungültiges Theme. Erlaubt sind 'dark' oder 'light'."
        )

    repo = UserSettingsRepository(db)
    settings = repo.update(
        user_id=current_user.id,
        theme=req.theme,
        settings_json=req.settings_json
    )
    return UserSettingsResponse(
        theme=settings.theme,
        settings_json=settings.settings_json or {}
    )
