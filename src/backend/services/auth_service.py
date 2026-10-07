import os
import uuid
from pathlib import Path
from datetime import datetime, timedelta, timezone
from typing import Optional
import bcrypt
import jwt

from src.backend.db.models import User
from src.backend.db.repositories.user_repo import UserRepository
from src.backend.models.auth_dto import UserRegisterRequest, UserLoginRequest

JWT_SECRET = os.getenv("JWT_SECRET", "luprunner_super_secret_jwt_key_2026")
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_HOURS = 72

class AuthService:
    def __init__(self, user_repo: UserRepository):
        self.user_repo = user_repo

    @staticmethod
    def hash_password(password: str) -> str:
        salt = bcrypt.gensalt()
        return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")

    @staticmethod
    def verify_password(plain_password: str, hashed_password: str) -> bool:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))

    @staticmethod
    def create_access_token(user_id: uuid.UUID, email: str) -> str:
        expire = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRATION_HOURS)
        payload = {
            "sub": str(user_id),
            "email": email,
            "exp": expire
        }
        return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

    @staticmethod
    def decode_access_token(token: str) -> Optional[dict]:
        try:
            return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        except jwt.PyJWTError:
            return None

    def register(self, req: UserRegisterRequest) -> tuple[User, str]:
        # 1. Prüfen ob E-Mail bereits existiert
        existing = self.user_repo.get_by_email(req.email)
        if existing:
            raise ValueError("Ein Benutzer mit dieser E-Mail existiert bereits.")

        # 2. Lokalen Workspace-Pfad bestimmen
        temp_id = uuid.uuid4()
        if req.local_workspace_path and req.local_workspace_path.strip():
            workspace_path = str(Path(req.local_workspace_path.strip()).expanduser().resolve())
        else:
            # Standard: ~/.luprunner/workspaces/<name>/
            clean_name = req.name.strip().replace(" ", "_").lower()
            workspace_path = str(Path.home() / ".luprunner" / "workspaces" / clean_name)

        # Verzeichnis auf Festplatte sicherstellen
        Path(workspace_path).mkdir(parents=True, exist_ok=True)

        # 3. User im DAL anlegen
        hashed = self.hash_password(req.password)
        user = self.user_repo.create(
            email=req.email,
            password_hash=hashed,
            name=req.name,
            local_workspace_path=workspace_path
        )

        # 4. Token generieren
        token = self.create_access_token(user.id, user.email)
        return user, token

    def login(self, req: UserLoginRequest) -> tuple[User, str]:
        user = self.user_repo.get_by_email(req.email)
        if not user or not self.verify_password(req.password, user.password_hash):
            raise ValueError("Ungültige E-Mail-Adresse oder falsches Passwort.")

        token = self.create_access_token(user.id, user.email)
        return user, token
