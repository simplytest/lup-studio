"""
Zentrale Fixtures für das luprunner BDD-Testprojekt (pytest-bdd).

Stellt bereit:
- eine isolierte SQLite-Testdatenbank inkl. Shims für die PostgreSQL-Typen UUID/JSONB
- einen FastAPI-TestClient für das Backend (Team-Server / Orchestrator)
- einen FastAPI-TestClient für den lokalen Agenten (ohne Lifespan/Heartbeat)

Wichtig: Die Testumgebung (DATABASE_URL, Agent-Basispfad) wird gesetzt, BEVOR
irgendein luprunner-Modul importiert wird, da `config` und `connection` ihre
Werte beim Import auslesen.
"""

import os
import sys
import tempfile
import uuid
from pathlib import Path

import allure
import pytest
from pytest_bdd import then, parsers

# --- 1. Projektwurzel importierbar machen und Testumgebung vorbereiten -------
REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

_TMP_ROOT = Path(tempfile.mkdtemp(prefix="luprunner_bdd_"))
os.environ["DATABASE_URL"] = f"sqlite+pysqlite:///{_TMP_ROOT / 'tests.db'}"
os.environ["LUP_SERVE_FRONTEND"] = "false"
os.environ["LUP_AGENT_BASE_DIR"] = str(_TMP_ROOT / "agent")

# --- 2. SQLite-Shims für PostgreSQL-spezifische Spaltentypen ----------------
from sqlalchemy.dialects.postgresql import JSONB as PG_JSONB  # noqa: E402
from sqlalchemy.dialects.postgresql import UUID as PG_UUID  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402


@compiles(PG_UUID, "sqlite")
def _pg_uuid_as_char(_type, _compiler, **_kw):
    return "CHAR(36)"


@compiles(PG_JSONB, "sqlite")
def _pg_jsonb_as_json(_type, _compiler, **_kw):
    return "JSON"


# --- 3. luprunner-Module laden (legt die Tabellen in der SQLite-Datei an) ---
import src.backend.db.models  # noqa: E402,F401
from fastapi.testclient import TestClient  # noqa: E402

from src.backend.api.auth_router import get_current_user  # noqa: E402
from src.backend.db.connection import Base, SessionLocal, engine  # noqa: E402
from src.backend.db.models import User  # noqa: E402
from src.backend.main import app as backend_app  # noqa: E402
from src.backend.models.auth_dto import UserResponse  # noqa: E402

Base.metadata.create_all(bind=engine)


# --- 4. Datenbank-Isolation -------------------------------------------------
@pytest.fixture(autouse=True)
def _clean_database():
    """Leert nach jedem Test alle Tabellen, damit Tests unabhängig bleiben."""
    yield
    with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())


@pytest.fixture
def db():
    """ORM-Session auf der Testdatenbank."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def context():
    """Szenario-übergreifender Zustand zwischen den BDD-Schritten."""
    return {}


# --- 4b. Gemeinsame BDD-Schritte -------------------------------------------
@then(parsers.parse("the response status is {code:d}"))
def _then_response_status(context, code):
    """Prüft den HTTP-Status der zuletzt gespeicherten Antwort."""
    response = context["response"]
    assert response.status_code == code, f"{response.status_code}: {response.text}"


# --- 5. Backend (Team-Server / Orchestrator) --------------------------------
@pytest.fixture
def backend_client():
    """FastAPI-TestClient für das Backend."""
    with TestClient(backend_app) as client:
        yield client
    backend_app.dependency_overrides.pop(get_current_user, None)


@pytest.fixture
def current_user(db):
    """Legt einen Nutzer an und überschreibt die Auth-Dependency des Backends."""
    user = User(
        id=uuid.uuid4(),
        email=f"qa-{uuid.uuid4().hex[:6]}@luprunner.dev",
        password_hash="not-used-in-tests",
        name="QA Tester",
        local_workspace_path=str(_TMP_ROOT / "workspace"),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    backend_app.dependency_overrides[get_current_user] = (
        lambda: UserResponse.model_validate(user)
    )
    yield user
    backend_app.dependency_overrides.pop(get_current_user, None)


# --- 6. Lokaler Agent -------------------------------------------------------
@pytest.fixture
def agent_client():
    """FastAPI-TestClient für den lokalen Agenten.

    Bewusst ohne Kontextmanager: So wird der Lifespan (Controller-Handshake und
    Heartbeat-Worker) unterdrückt, der in Tests unerwünscht ist.
    """
    from src.agent import main as agent_main
    from src.agent.config import AgentConfig

    AgentConfig.ensure_directories()
    client = TestClient(agent_main.app)
    yield client

    agent_main.active_run_id = None
    agent_main.active_executor = None
    agent_main.active_run_params = {}
    client.close()


# --- 7. Allure-Integration: BDD-Schritte als Allure-Steps erfassen ---------
def pytest_bdd_before_step(request, feature, scenario, step, step_func):
    """Öffnet einen Allure-Step für jeden Given/When/Then-Schritt."""
    step._allure_step_cm = allure.step(step.name)
    step._allure_step_cm.__enter__()


def pytest_bdd_after_step(request, feature, scenario, step, step_func, step_func_args):
    """Schließt den Allure-Step nach erfolgreicher Ausführung."""
    cm = getattr(step, "_allure_step_cm", None)
    if cm is not None:
        cm.__exit__(None, None, None)


def pytest_bdd_step_error(request, feature, scenario, step, step_func, step_func_args, exception):
    """Schließt den Allure-Step auch bei einem Fehler (mit Exception)."""
    cm = getattr(step, "_allure_step_cm", None)
    if cm is not None:
        cm.__exit__(type(exception), exception, exception.__traceback__)


# --- 8. pytest-Warnungen in den Allure-Report übernehmen -------------------
# pytest-Warnungen laufen am allure-pytest-Plugin vorbei und erscheinen sonst
# nur im Terminal. Wir sammeln sie über den pytest_warning_recorded-Hook und
# hängen sie dem jeweiligen Test als Allure-Attachment an.
_WARNINGS_BY_NODE = {}
_ORPHAN_WARNINGS = []


def pytest_warning_recorded(warning_message, when, nodeid, location):
    """Sammelt jede pytest-Warnung (Hook seit pytest 7.0)."""
    if location:
        loc = f"{location[0]}:{location[1]}"
    else:
        loc = f"{warning_message.filename}:{warning_message.lineno}"
    record = "[{cat}] {loc} ({when}): {msg}".format(
        cat=warning_message.category.__name__,
        loc=loc,
        when=when,
        msg=str(warning_message.message),
    )
    if nodeid:
        _WARNINGS_BY_NODE.setdefault(nodeid, []).append(record)
    else:
        _ORPHAN_WARNINGS.append(record)


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    """Hängt gesammelte Warnungen beim Test-Teardown als Allure-Attachment an."""
    yield
    if call.when != "teardown":
        return
    records = _WARNINGS_BY_NODE.pop(item.nodeid, [])
    if _ORPHAN_WARNINGS:
        records = list(_ORPHAN_WARNINGS) + records
        _ORPHAN_WARNINGS.clear()
    if not records:
        return
    allure.attach(
        "\n".join(records),
        name=f"pytest warnings ({len(records)})",
        attachment_type=allure.attachment_type.TEXT,
    )
