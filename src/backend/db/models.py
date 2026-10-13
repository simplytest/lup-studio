import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, Text, DateTime, ForeignKey, Index, Boolean
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship, backref

from src.backend.db.connection import Base

def utc_now():
    return datetime.now(timezone.utc)

class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    name = Column(String(255), nullable=False)
    local_workspace_path = Column(String(1024), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    projects = relationship("Project", back_populates="owner", cascade="all, delete-orphan")
    sessions = relationship("UserSession", back_populates="user", cascade="all, delete-orphan")
    settings = relationship("UserSettings", back_populates="user", uselist=False, cascade="all, delete-orphan")
    sla_classes = relationship("SlaClass", back_populates="owner", cascade="all, delete-orphan")


class Project(Base):
    __tablename__ = "projects"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    engine_type = Column(String(32), default="k6", nullable=False) # 'k6' oder 'jmeter'
    config_json = Column(JSONB, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    owner = relationship("User", back_populates="projects")
    folders = relationship("ProjectFolder", back_populates="project", cascade="all, delete-orphan")
    scripts = relationship("ProjectScript", back_populates="project", cascade="all, delete-orphan")
    releases = relationship("ProjectRelease", back_populates="project", cascade="all, delete-orphan")
    test_runs = relationship("TestRun", back_populates="project", cascade="all, delete-orphan")
    data_pools = relationship("DataPool", back_populates="project", cascade="all, delete-orphan")
    sla_classes = relationship("SlaClass", back_populates="project", cascade="all, delete-orphan")


class ProjectFolder(Base):
    __tablename__ = "project_folders"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_id = Column(UUID(as_uuid=True), ForeignKey("project_folders.id", ondelete="CASCADE"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    project = relationship("Project", back_populates="folders")
    scripts = relationship("ProjectScript", back_populates="folder")
    subfolders = relationship("ProjectFolder", backref=backref("parent", remote_side=[id]), cascade="all, delete-orphan")

    __table_args__ = (
        Index("idx_folder_project_parent_name", "project_id", "parent_id", "name"),
    )


class ProjectScript(Base):
    __tablename__ = "project_scripts"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    folder_id = Column(UUID(as_uuid=True), ForeignKey("project_folders.id", ondelete="SET NULL"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    version = Column(Integer, default=1, nullable=False)
    content = Column(Text, nullable=False)
    raw_har_content = Column(Text, nullable=True) # Roh-HAR Child Datei zur Regeneration
    script_options_json = Column(JSONB, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    project = relationship("Project", back_populates="scripts")
    folder = relationship("ProjectFolder", back_populates="scripts")

    __table_args__ = (
        Index("idx_script_project_folder_name", "project_id", "folder_id", "name"),
    )


class ProjectRelease(Base):
    """Unveränderlicher Release-Snapshot in PostgreSQL als Single Point of Truth für 50k VU Cluster."""
    __tablename__ = "project_releases"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(String(64), nullable=False) # z.B. v1.0.0
    git_commit_hash = Column(String(64), nullable=False)
    release_notes = Column(Text, nullable=True)
    snapshot_json = Column(JSONB, nullable=False) # Vollständiger Stand aller Skripte, Configs & Pools
    released_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    released_at = Column(DateTime(timezone=True), default=utc_now)

    project = relationship("Project", back_populates="releases")
    test_runs = relationship("TestRun", back_populates="release")

    __table_args__ = (
        Index("idx_release_project_version", "project_id", "version", unique=True),
    )


class TestRun(Base):
    __tablename__ = "test_runs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    release_id = Column(UUID(as_uuid=True), ForeignKey("project_releases.id", ondelete="SET NULL"), nullable=True, index=True)
    scenario_name = Column(String(255), nullable=False)
    engine_type = Column(String(32), default="k6", nullable=False)
    target_vus = Column(Integer, default=1, nullable=False)
    duration_seconds = Column(Integer, default=60, nullable=False)
    status = Column(String(32), default="pending", nullable=False) # pending, running, completed, aborted, failed
    metrics_summary_json = Column(JSONB, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    finished_at = Column(DateTime(timezone=True), nullable=True)

    project = relationship("Project", back_populates="test_runs")
    release = relationship("ProjectRelease", back_populates="test_runs")


class DataPool(Base):
    __tablename__ = "data_pools"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    format = Column(String(32), default="csv", nullable=False) # 'csv' oder 'json'
    total_records = Column(Integer, default=0, nullable=False)
    file_path = Column(String(1024), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    project = relationship("Project", back_populates="data_pools")


class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(String(512), unique=True, nullable=False, index=True)
    machine_info = Column(String(512), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    last_activity_at = Column(DateTime(timezone=True), default=utc_now)
    expires_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="sessions")

    __table_args__ = (
        Index("idx_user_session_token", "token"),
        Index("idx_user_session_last_activity", "last_activity_at"),
    )


class UserSettings(Base):
    __tablename__ = "user_settings"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    theme = Column(String(32), default="dark", nullable=False)  # 'dark' oder 'light'
    settings_json = Column(JSONB, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", back_populates="settings")


class SlaClass(Base):
    __tablename__ = "sla_classes"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    # project_id IS NULL: Global für alle Projekte des Eigentümers
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True)

    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    color = Column(String(32), default="#10b981", nullable=False)
    is_global = Column(Boolean, default=True, nullable=False)

    # Metriken: p90_ms, p95_ms, p99_ms, avg_ms, max_ms
    metrics_json = Column(JSONB, default=dict, nullable=False)
    # Toleranz: consecutive_breaches, warmup_grace_seconds, error_rate_percent, abort_on_breach
    tolerance_json = Column(JSONB, default=dict, nullable=False)

    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    owner = relationship("User", back_populates="sla_classes")
    project = relationship("Project", back_populates="sla_classes")

    __table_args__ = (
        Index("idx_sla_owner_global", "owner_id", "is_global"),
        Index("idx_sla_project", "project_id"),
    )

