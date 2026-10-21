import os
import uuid
from pathlib import Path
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from src.backend.db.connection import get_db
from src.backend.db.models import User, UserSession, Project
from src.backend.db.repositories.user_repo import UserRepository
from src.backend.db.repositories.session_repo import SessionRepository
from src.backend.services.auth_service import AuthService
from src.backend.api.auth_router import get_current_user
from src.backend.models.auth_dto import (
    UserResponse,
    UserCreateRequest,
    UserUpdateRequest,
    UserDetailResponse,
    UserSessionDetailResponse
)

router = APIRouter(prefix="/api/v1/users", tags=["User Management"])


@router.get("", response_model=List[UserDetailResponse])
def list_users(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Gibt alle registrierten Benutzer im System zurück inkl. Sitzungs- und Projektzähler."""
    SessionRepository(db).cleanup_expired_sessions()
    repo = UserRepository(db)
    users = repo.list_all()
    result = []
    for u in users:
        sess_count = db.query(UserSession).filter(UserSession.user_id == u.id).count()
        proj_count = db.query(Project).filter(Project.owner_id == u.id).count()
        result.append(UserDetailResponse(
            id=u.id,
            email=u.email,
            name=u.name,
            local_workspace_path=u.local_workspace_path,
            created_at=u.created_at,
            updated_at=u.updated_at,
            session_count=sess_count,
            project_count=proj_count
        ))
    return result


@router.post("", response_model=UserDetailResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    req: UserCreateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Erstellt einen neuen Benutzer (Admin / Studio-Verwaltung)."""
    repo = UserRepository(db)
    existing = repo.get_by_email(req.email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ein Benutzer mit dieser E-Mail-Adresse existiert bereits."
        )

    pw_hash = AuthService.hash_password(req.password)
    clean_name = req.name.strip().replace(" ", "_").lower()
    ws_path = req.local_workspace_path or str(Path.home() / ".luprunner" / "workspaces" / clean_name)

    user = repo.create(
        email=req.email,
        password_hash=pw_hash,
        name=req.name,
        local_workspace_path=ws_path
    )

    return UserDetailResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        local_workspace_path=user.local_workspace_path,
        created_at=user.created_at,
        updated_at=user.updated_at,
        session_count=0,
        project_count=0
    )


@router.put("/{user_id}", response_model=UserDetailResponse)
def update_user(
    user_id: uuid.UUID,
    req: UserUpdateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Aktualisiert Stammdaten oder setzt das Passwort eines Benutzers neu."""
    repo = UserRepository(db)
    user = repo.get_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Benutzer wurde nicht gefunden."
        )

    # E-Mail Eindeutigkeit prüfen
    if req.email and req.email.strip().lower() != user.email:
        existing = repo.get_by_email(req.email)
        if existing and existing.id != user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Diese E-Mail-Adresse wird bereits von einem anderen Benutzer verwendet."
            )
        user.email = req.email.strip().lower()

    if req.name and req.name.strip():
        user.name = req.name.strip()

    if req.local_workspace_path and req.local_workspace_path.strip():
        user.local_workspace_path = req.local_workspace_path.strip()

    if req.password and req.password.strip():
        if len(req.password.strip()) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Das neue Passwort muss mindestens 6 Zeichen lang sein."
            )
        user.password_hash = AuthService.hash_password(req.password.strip())

    db.commit()
    db.refresh(user)

    sess_count = db.query(UserSession).filter(UserSession.user_id == user.id).count()
    proj_count = db.query(Project).filter(Project.owner_id == user.id).count()

    return UserDetailResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        local_workspace_path=user.local_workspace_path,
        created_at=user.created_at,
        updated_at=user.updated_at,
        session_count=sess_count,
        project_count=proj_count
    )


@router.delete("/{user_id}")
def delete_user(
    user_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Löscht einen Benutzer aus dem System (mit Kaskade für Sessions)."""
    repo = UserRepository(db)
    user = repo.get_by_id(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Benutzer wurde nicht gefunden."
        )

    all_users = repo.list_all()
    if len(all_users) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Der letzte Administrator bzw. Benutzer im System kann nicht gelöscht werden."
        )

    if user.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sie können Ihr eigenes aktives Benutzerkonto nicht löschen."
        )

    name = user.name
    repo.delete_user(user_id)
    return {"message": f"Benutzer '{name}' wurde erfolgreich gelöscht."}


@router.get("/all-sessions", response_model=List[UserSessionDetailResponse])
def list_all_active_sessions(
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Gibt alle aktiven Benutzersitzungen im System zurück."""
    SessionRepository(db).cleanup_expired_sessions()
    sessions = (
        db.query(UserSession, User)
        .join(User, UserSession.user_id == User.id)
        .order_by(UserSession.last_activity_at.desc())
        .all()
    )
    result = []
    for s, u in sessions:
        result.append(UserSessionDetailResponse(
            id=s.id,
            user_id=u.id,
            user_name=u.name,
            user_email=u.email,
            machine_info=s.machine_info,
            created_at=s.created_at,
            last_activity_at=s.last_activity_at
        ))
    return result


@router.delete("/sessions/{session_id}")
def terminate_session(
    session_id: uuid.UUID,
    current_user: UserResponse = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Beendet gezielt eine aktive Benutzersitzung."""
    s = db.query(UserSession).filter(UserSession.id == session_id).first()
    if not s:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sitzung wurde nicht gefunden oder ist bereits abgelaufen."
        )
    db.delete(s)
    db.commit()
    return {"message": "Sitzung erfolgreich beendet."}
