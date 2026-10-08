import uuid
from typing import Optional, Dict, Any
from sqlalchemy.orm import Session
from src.backend.db.models import UserSettings, utc_now


class UserSettingsRepository:
    def __init__(self, session: Session):
        self.session = session

    def get_or_create(self, user_id: uuid.UUID) -> UserSettings:
        settings = self.session.query(UserSettings).filter(UserSettings.user_id == user_id).first()
        if not settings:
            settings = UserSettings(
                id=uuid.uuid4(),
                user_id=user_id,
                theme="dark",
                settings_json={},
                created_at=utc_now(),
                updated_at=utc_now()
            )
            self.session.add(settings)
            self.session.commit()
            self.session.refresh(settings)
        return settings

    def update(
        self,
        user_id: uuid.UUID,
        theme: Optional[str] = None,
        settings_json: Optional[Dict[str, Any]] = None
    ) -> UserSettings:
        settings = self.get_or_create(user_id)
        if theme is not None and theme in ("dark", "light"):
            settings.theme = theme
        if settings_json is not None:
            updated_dict = dict(settings.settings_json or {})
            updated_dict.update(settings_json)
            settings.settings_json = updated_dict

        settings.updated_at = utc_now()
        self.session.commit()
        self.session.refresh(settings)
        return settings
