import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional
from sqlalchemy.orm import Session
from src.backend.db.models import UserSession, utc_now


class SessionRepository:
    def __init__(self, session: Session):
        self.session = session

    def cleanup_expired_sessions(self, max_idle_hours: float = 10.0) -> int:
        cutoff = utc_now() - timedelta(hours=max_idle_hours)
        count = self.session.query(UserSession).filter(UserSession.last_activity_at < cutoff).delete()
        self.session.commit()
        return count

    def create_session(
        self,
        user_id: uuid.UUID,
        token: str,
        machine_info: str,
        expires_at: Optional[datetime] = None
    ) -> UserSession:
        self.cleanup_expired_sessions()
        # Veraltete Sitzungen desselben Geräts bereinigen
        self.session.query(UserSession).filter(
            UserSession.user_id == user_id,
            UserSession.machine_info == machine_info.strip()
        ).delete()

        now = utc_now()
        user_session = UserSession(
            id=uuid.uuid4(),
            user_id=user_id,
            token=token,
            machine_info=machine_info.strip(),
            created_at=now,
            last_activity_at=now,
            expires_at=expires_at
        )
        self.session.add(user_session)
        self.session.commit()
        self.session.refresh(user_session)
        return user_session

    def get_by_token(self, token: str) -> Optional[UserSession]:
        return self.session.query(UserSession).filter(UserSession.token == token).first()

    def get_active_session(self, token: str, max_idle_hours: float = 10.0) -> Optional[UserSession]:
        user_session = self.get_by_token(token)
        if not user_session:
            return None

        now = utc_now()
        last_act = user_session.last_activity_at
        if last_act.tzinfo is None:
            last_act = last_act.replace(tzinfo=timezone.utc)

        idle_seconds = (now - last_act).total_seconds()
        max_idle_seconds = max_idle_hours * 3600.0

        if idle_seconds > max_idle_seconds:
            # Sitzung wegen Inaktivität abgelaufen
            self.session.delete(user_session)
            self.session.commit()
            return None

        # Bei Aktivität Zeitpunkt aktualisieren (Sliding Window)
        user_session.last_activity_at = now
        self.session.commit()
        self.session.refresh(user_session)
        return user_session

    def delete_session(self, token: str) -> bool:
        user_session = self.get_by_token(token)
        if user_session:
            self.session.delete(user_session)
            self.session.commit()
            return True
        return False

    def delete_all_for_user(self, user_id: uuid.UUID) -> int:
        count = self.session.query(UserSession).filter(UserSession.user_id == user_id).delete()
        self.session.commit()
        return count
