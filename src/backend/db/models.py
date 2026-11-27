import time
import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, Text, DateTime, ForeignKey, Index, Boolean
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship, backref

from src.backend.db.connection import Base

def utc_now():
    return datetime.now(timezone.utc)


def new_uuid7():
    """Erzeugt eine zeit-sortierbare UUIDv7 fuer neu angelegte Datensaetze."""
    millis = int(time.time() * 1000) & ((1 << 48) - 1)
    rand_a = uuid.uuid4().int & ((1 << 12) - 1)
    rand_b = uuid.uuid4().int & ((1 << 62) - 1)
    value = (millis << 80) | (0x7 << 76) | (rand_a << 64) | (0x2 << 62) | rand_b
    return uuid.UUID(int=value)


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
    test_criteria = relationship("TestCriterion", back_populates="owner", cascade="all, delete-orphan")


class Project(Base):
    __tablename__ = "projects"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    engine_type = Column(String(32), default="k6", nullable=False) # 'k6' oder 'jmeter'
    config_json = Column(JSONB, default=dict, nullable=False)
    deleted_at = Column(DateTime(timezone=True), nullable=True, index=True)
    deleted_workspace_path = Column(String(2048), nullable=True)
    trash_archive_path = Column(String(2048), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    owner = relationship("User", back_populates="projects")
    folders = relationship("ProjectFolder", back_populates="project", cascade="all, delete-orphan")
    scripts = relationship("ProjectScript", back_populates="project", cascade="all, delete-orphan")
    releases = relationship("ProjectRelease", back_populates="project", cascade="all, delete-orphan")
    test_runs = relationship("TestRun", back_populates="project", cascade="all, delete-orphan")
    data_pools = relationship("DataPool", back_populates="project", cascade="all, delete-orphan")
    sla_classes = relationship("SlaClass", back_populates="project", cascade="all, delete-orphan")
    test_criteria = relationship("TestCriterion", back_populates="project", cascade="all, delete-orphan")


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
    script_id = Column(UUID(as_uuid=True), ForeignKey("project_scripts.id", ondelete="SET NULL"), nullable=True, index=True)
    release_id = Column(UUID(as_uuid=True), ForeignKey("project_releases.id", ondelete="SET NULL"), nullable=True, index=True)
    created_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    scenario_name = Column(String(255), nullable=False)
    engine_type = Column(String(32), default="k6", nullable=False)
    target_vus = Column(Integer, default=1, nullable=False)
    duration_seconds = Column(Integer, default=60, nullable=False)
    status = Column(String(32), default="pending", nullable=False, index=True) # pending, running, completed, aborted, failed
    metrics_summary_json = Column(JSONB, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, index=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)

    project = relationship("Project", back_populates="test_runs")
    script = relationship("ProjectScript")
    release = relationship("ProjectRelease", back_populates="test_runs")
    creator = relationship("User")


class RedisInstance(Base):
    __tablename__ = "redis_instances"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), unique=True, nullable=False)
    master_url = Column(String(255), default="redis://localhost:6382/0", nullable=False)
    prod_url = Column(String(255), default="redis://localhost:6380/0", nullable=False)
    docker_prod_url = Column(String(255), default="redis://luprunner-redis:6379/0", nullable=False)
    is_default = Column(Boolean, default=False, nullable=False)
    status = Column(String(32), default="ONLINE", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    data_pools = relationship("DataPool", back_populates="instance", cascade="all, delete-orphan")


class DataPool(Base):
    __tablename__ = "data_pools"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True)
    instance_id = Column(UUID(as_uuid=True), ForeignKey("redis_instances.id", ondelete="SET NULL"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    format = Column(String(32), default="columnar", nullable=False)  # 'columnar', 'csv', 'sql'
    scope = Column(String(32), default="shared", nullable=False)     # 'shared', 'script_scoped'
    target_script_name = Column(String(255), nullable=True)
    description = Column(Text, nullable=True)
    total_records = Column(Integer, default=0, nullable=False)
    file_path = Column(String(1024), nullable=True)
    metadata_json = Column(JSONB, default=dict, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    project = relationship("Project", back_populates="data_pools")
    instance = relationship("RedisInstance", back_populates="data_pools")
    columns = relationship("DataPoolColumn", back_populates="pool", cascade="all, delete-orphan")


class DatabaseConnection(Base):
    __tablename__ = "database_connections"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False)
    db_type = Column(String(32), default="postgres", nullable=False)  # 'postgres', 'mysql', 'sqlite', 'oracle', 'mssql', 'generic'
    connection_url = Column(String(1024), nullable=False)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class DataPoolColumn(Base):
    __tablename__ = "data_pool_columns"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    pool_id = Column(UUID(as_uuid=True), ForeignKey("data_pools.id", ondelete="CASCADE"), nullable=False, index=True)
    column_name = Column(String(100), nullable=False)
    data_type = Column(String(32), default="unique", nullable=False)  # 'unique', 'reusable', 'virtual'
    generator_type = Column(String(32), default="none", nullable=False)  # 'none', 'seq', 'rnd_int', 'rnd_string', 'date_time'
    generator_config_json = Column(JSONB, default=dict, nullable=False)
    total_items = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    pool = relationship("DataPool", back_populates="columns")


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


class TestCriterion(Base):
    """Testziel / Lastprofil (Backlog-Kriterium).

    Wird global je Eigentümer abgelegt. `project_id IS NULL` bzw. `is_global=True`
    kennzeichnet projektübergreifende Vorgaben; andernfalls gilt das Profil nur
    für das zugewiesene Projekt.
    """
    __tablename__ = "test_criteria"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True)

    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    is_global = Column(Boolean, default=True, nullable=False)

    # Lastprofil-Felder: type, target_vus, ramp_up, duration, target_rps, max_error_pct, p95_limit_ms
    payload_json = Column(JSONB, default=dict, nullable=False)

    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    owner = relationship("User", back_populates="test_criteria")
    project = relationship("Project", back_populates="test_criteria")

    __table_args__ = (
        Index("idx_testcrit_owner_global", "owner_id", "is_global"),
        Index("idx_testcrit_project", "project_id"),
    )


class RegisteredAgent(Base):
    __tablename__ = "registered_agents"

    id = Column(String(64), primary_key=True)  # z. B. 'agent-1', UUID oder Hostname-Hash
    hostname = Column(String(255), nullable=False)
    ip_address = Column(String(45), nullable=False)
    physical_ip = Column(String(64), nullable=True)
    agent_version = Column(String(32), default="1.0.0", nullable=True)
    agent_type = Column(String(32), default="docker_linux", nullable=False)  # docker_linux, linux_vm, windows
    cpu_cores = Column(Integer, default=1, nullable=False)
    memory_total_mb = Column(Integer, default=1024, nullable=False)
    group_name = Column(String(100), default="Default Group", nullable=False)
    notes = Column(Text, default="", nullable=True)
    config_json = Column(JSONB, default=dict, nullable=False)
    is_disabled = Column(Boolean, default=False, nullable=False)
    capabilities_json = Column(JSONB, default=dict, nullable=False)
    status = Column(String(32), default="IDLE", nullable=False)  # IDLE, BOOKED, RUNNING, DRAINING, DISABLED, OFFLINE
    active_run_id = Column(String(64), nullable=True)
    current_metrics_json = Column(JSONB, default=dict, nullable=False)  # {"cpu_pct": 5.2, "mem_pct": 22.4, "vus": 0}
    last_heartbeat = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    registered_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    bookings = relationship("AgentBooking", back_populates="agent", cascade="all, delete-orphan")

    __table_args__ = (
        Index("idx_agent_status_heartbeat", "status", "last_heartbeat"),
    )


class AgentBooking(Base):
    __tablename__ = "agent_bookings"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    agent_id = Column(String(64), ForeignKey("registered_agents.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    booked_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    run_id = Column(String(64), nullable=True)
    start_time = Column(DateTime(timezone=True), nullable=False)
    end_time = Column(DateTime(timezone=True), nullable=False)
    status = Column(String(32), default="RESERVED", nullable=False)  # RESERVED, ACTIVE, RELEASED, CANCELLED
    created_at = Column(DateTime(timezone=True), default=utc_now)

    agent = relationship("RegisteredAgent", back_populates="bookings")
    project = relationship("Project")
    user = relationship("User")

    __table_args__ = (
        Index("idx_agent_booking_collision", "agent_id", "start_time", "end_time", "status"),
    )


class AgentClusterGroup(Base):
    __tablename__ = "agent_cluster_groups"

    name = Column(String(100), primary_key=True)
    description = Column(Text, nullable=True)
    network_speed = Column(String(64), default="1 Gbit/s LAN", nullable=False)
    is_disabled = Column(Boolean, default=False, nullable=False)
    disabled_reason = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)



class LoadtestScenario(Base):
    __tablename__ = "loadtest_scenarios"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    test_type = Column(String(32), default="baseline", nullable=False)  # smoke, baseline, stress, spike, soak, arrival_rate, custom
    workload_type = Column(String(32), default="vus", nullable=False)   # vus, arrival_rate
    target_vus = Column(Integer, default=100, nullable=False)
    target_tps = Column(Integer, nullable=True)
    duration_minutes = Column(Integer, default=15, nullable=False)
    stages_json = Column(JSONB, default=list, nullable=False)            # [{"duration": "5m", "target": 1000}, ...]
    scripts_distribution_json = Column(JSONB, default=list, nullable=False) # [{"script_id": "...", "script_name": "...", "engine": "k6", "weight": 70, "agent_id": null}]
    sla_class_ids = Column(JSONB, default=list, nullable=False)          # list of UUID strings
    agent_allocation_mode = Column(String(32), default="auto", nullable=False) # auto, manual, local
    circuit_breaker_json = Column(JSONB, default=lambda: {"max_error_rate_pct": 10, "abort_on_exhausted": True}, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    project = relationship("Project")


class LuaScriptFunction(Base):
    __tablename__ = "lua_script_functions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), unique=True, nullable=False, index=True)
    display_name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    category = Column(String(64), default="Generatoren", nullable=False)
    script_code = Column(Text, nullable=False)
    sample_params_json = Column(JSONB, default=lambda: {"keys": [], "argv": []}, nullable=False)
    is_builtin = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class SystemUnderTest(Base):
    __tablename__ = "systems_under_test"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(128), unique=True, nullable=False, index=True)
    system_key = Column(String(64), unique=True, nullable=False, index=True)
    base_url = Column(String(256), nullable=False)
    environment = Column(String(32), default="TEST", nullable=False)  # DEV, TEST, STAGING, PROD
    color = Column(String(32), default="#0284c7", nullable=False)    # Individuelle Farbe für Kalender
    description = Column(Text, nullable=True)
    is_locked = Column(Boolean, default=False, nullable=False)
    locked_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class ResourceReservation(Base):
    __tablename__ = "resource_reservations"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(256), nullable=False)

    # Ressource & Typ (sut, agent, person, combined)
    resource_type = Column(String(32), default="combined", nullable=False, index=True)
    resource_id = Column(String(64), nullable=True, index=True)
    resource_name = Column(String(128), nullable=False)
    color = Column(String(32), default="#0284c7", nullable=False)

    # Verknüpfte SUT & Agenten (Einzelfelder für Rückwärtskompatibilität)
    sut_id = Column(UUID(as_uuid=True), ForeignKey("systems_under_test.id", ondelete="SET NULL"), nullable=True, index=True)
    sut_name = Column(String(128), nullable=True)
    agent_id = Column(String(64), ForeignKey("registered_agents.id", ondelete="SET NULL"), nullable=True, index=True)
    person_name = Column(String(128), nullable=True)

    # Mehrfach-Zuordnung (Personen, SUTs und Agenten gleichzeitig reservierbar)
    sut_ids = Column(JSONB, default=list, nullable=False)        # ["uuid-1", "uuid-2"]
    sut_names = Column(JSONB, default=list, nullable=False)      # ["CRM API", "Webshop"]
    agent_ids = Column(JSONB, default=list, nullable=False)      # ["agent-docker-01", "agent-02"]
    agent_names = Column(JSONB, default=list, nullable=False)    # ["Host A", "Host B"]
    person_ids = Column(JSONB, default=list, nullable=False)     # ["user-uuid-1"]
    person_names = Column(JSONB, default=list, nullable=False)   # ["Max Mustermann"]

    # Zeitplanung & Dauer
    start_time = Column(DateTime(timezone=True), nullable=False, index=True)
    duration_minutes = Column(Integer, default=60, nullable=False)
    end_time = Column(DateTime(timezone=True), nullable=False, index=True)

    # Startart: manuell oder automatisch
    start_type = Column(String(32), default="manuell", nullable=False)  # manuell, automatisch

    # Status & Projekt
    status = Column(String(32), default="PLANNED", nullable=False)  # PLANNED, ACTIVE, COMPLETED, CANCELLED
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True)
    project_name = Column(String(128), nullable=True)
    booked_by_user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    sut = relationship("SystemUnderTest")
    agent = relationship("RegisteredAgent")
    project = relationship("Project")
    user = relationship("User")

    __table_args__ = (
        Index("idx_res_reservation_times", "start_time", "end_time", "status"),
    )


class RequirementDocument(Base):
    """Hochgeladenes Anforderungsdokument des Planungs-Assistenten.

    Der Originalinhalt liegt als Datei unter `<local_disk_path>/requirements/`,
    die Datenbank haelt nur Metadaten (Pfad, Hash, Groesse) als Referenz.
    """
    __tablename__ = "requirement_documents"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = Column(String(512), nullable=False)
    kind = Column(String(32), nullable=False)  # text, pdf, docx, openapi, har
    rel_path = Column(String(1024), nullable=False)
    sha256 = Column(String(64), nullable=False)
    size = Column(Integer, default=0, nullable=False)
    version = Column(Integer, default=1, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    project = relationship("Project")


class PlanningTask(Base):
    """Planungs-Task (Backlog-Eintrag) des Planungs-Assistenten."""
    __tablename__ = "planning_tasks"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    scenario_id = Column(UUID(as_uuid=True), ForeignKey("loadtest_scenarios.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(512), nullable=False)
    description = Column(Text, nullable=True)
    type = Column(String(32), default="scenario", nullable=False)
    priority = Column(String(16), default="medium", nullable=False)
    status = Column(String(16), default="draft", nullable=False)  # draft, validated
    source_ref = Column(String(512), nullable=True)
    order_index = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    project = relationship("Project")
    scenario = relationship("LoadtestScenario")


class PlanningAssessment(Base):
    """Persistierte Einschaetzung des Planungs-Assistenten (Fragen + Antworten).

    Eine Zeile pro Projekt (Upsert). Speichert Modus, offene Fragen und die
    vom Nutzer gegebenen Antworten, damit die Generierung spaeter erfolgen kann.
    """
    __tablename__ = "planning_assessments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    mode = Column(String(32), nullable=False, default="standard")
    questions = Column(JSONB, nullable=False, default=list)
    answers = Column(JSONB, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    project = relationship("Project")


class PlanningActivityEvent(Base):
    """Unveraenderlicher Projektverlauf fuer Planung, Analyse und Generierung."""
    __tablename__ = "planning_activity_events"

    id = Column(UUID(as_uuid=True), primary_key=True, default=new_uuid7)
    project_id = Column(
        UUID(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    actor_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_by = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    event_type = Column(String(64), nullable=False, index=True)
    summary = Column(Text, nullable=False)
    details = Column(JSONB, nullable=False, default=dict)
    at = Column(DateTime(timezone=True), nullable=False, default=utc_now, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )

    project = relationship("Project")
    actor = relationship("User", foreign_keys=[actor_id])

    __table_args__ = (
        Index("idx_planning_activity_project_at", "project_id", "at"),
    )
