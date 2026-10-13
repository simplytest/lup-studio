import uuid
from typing import Optional, Dict, Any, List
from sqlalchemy.orm import Session
from src.backend.db.models import UserSettings, User, utc_now


class UserSettingsRepository:
    def __init__(self, session: Session):
        self.session = session

    def get_user_id_fallback(self, user_id: Optional[uuid.UUID] = None) -> Optional[uuid.UUID]:
        if user_id:
            return user_id
        first_user = self.session.query(User).first()
        return first_user.id if first_user else None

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

    def get_recent_recording_urls(self, user_id: Optional[uuid.UUID] = None) -> List[str]:
        uid = self.get_user_id_fallback(user_id)
        if not uid:
            return []
        settings = self.get_or_create(uid)
        return list((settings.settings_json or {}).get("recent_recording_urls", []))

    def add_recent_recording_url(self, url: str, user_id: Optional[uuid.UUID] = None, max_items: int = 15) -> List[str]:
        clean_url = (url or "").strip()
        if not clean_url:
            return self.get_recent_recording_urls(user_id)
        uid = self.get_user_id_fallback(user_id)
        if not uid:
            return [clean_url]
        settings = self.get_or_create(uid)
        data = dict(settings.settings_json or {})
        recent = list(data.get("recent_recording_urls", []))
        if clean_url in recent:
            recent.remove(clean_url)
        recent.insert(0, clean_url)
        recent = recent[:max_items]
        data["recent_recording_urls"] = recent
        settings.settings_json = data
        settings.updated_at = utc_now()
        self.session.commit()
        self.session.refresh(settings)
        return recent

    def remove_recent_recording_url(self, url: str, user_id: Optional[uuid.UUID] = None) -> List[str]:
        clean_url = (url or "").strip()
        uid = self.get_user_id_fallback(user_id)
        if not uid:
            return []
        settings = self.get_or_create(uid)
        data = dict(settings.settings_json or {})
        recent = list(data.get("recent_recording_urls", []))
        if clean_url in recent:
            recent.remove(clean_url)
            data["recent_recording_urls"] = recent
            settings.settings_json = data
            settings.updated_at = utc_now()
            self.session.commit()
            self.session.refresh(settings)
        return recent

