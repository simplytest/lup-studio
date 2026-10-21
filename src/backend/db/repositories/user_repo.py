import uuid
from typing import Optional
from sqlalchemy.orm import Session
from src.backend.db.models import User

class UserRepository:
    def __init__(self, session: Session):
        self.session = session

    def get_by_id(self, user_id: uuid.UUID) -> Optional[User]:
        return self.session.query(User).filter(User.id == user_id).first()

    def get_by_email(self, email: str) -> Optional[User]:
        return self.session.query(User).filter(User.email == email.strip().lower()).first()

    def create(self, email: str, password_hash: str, name: str, local_workspace_path: str) -> User:
        user = User(
            id=uuid.uuid4(),
            email=email.strip().lower(),
            password_hash=password_hash,
            name=name.strip(),
            local_workspace_path=local_workspace_path.strip()
        )
        self.session.add(user)
        self.session.commit()
        self.session.refresh(user)
        return user

    def update_workspace_path(self, user_id: uuid.UUID, new_path: str) -> Optional[User]:
        user = self.get_by_id(user_id)
        if user:
            user.local_workspace_path = new_path.strip()
            self.session.commit()
            self.session.refresh(user)
        return user

    def list_all(self) -> list[User]:
        return self.session.query(User).order_by(User.name.asc()).all()

    def update_user(
        self,
        user_id: uuid.UUID,
        name: Optional[str] = None,
        email: Optional[str] = None,
        password_hash: Optional[str] = None,
        local_workspace_path: Optional[str] = None
    ) -> Optional[User]:
        user = self.get_by_id(user_id)
        if not user:
            return None
        if name is not None:
            user.name = name.strip()
        if email is not None:
            user.email = email.strip().lower()
        if password_hash is not None:
            user.password_hash = password_hash
        if local_workspace_path is not None:
            user.local_workspace_path = local_workspace_path.strip()
        self.session.commit()
        self.session.refresh(user)
        return user

    def delete_user(self, user_id: uuid.UUID) -> bool:
        user = self.get_by_id(user_id)
        if user:
            self.session.delete(user)
            self.session.commit()
            return True
        return False
