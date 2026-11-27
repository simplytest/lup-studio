from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from src.backend.db.connection import engine
from src.backend.config import config
from src.logging_setup import configure_file_logging

# Persistente, rotierende Datei-Logs (10 Tage) unter <log_root>/backend/.
configure_file_logging("backend", "backend.log")

try:
    with engine.connect() as conn:
        conn.execute(text("ALTER TABLE project_folders ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES project_folders(id) ON DELETE CASCADE;"))
        conn.commit()
except Exception as e:
    print(f"[DB Migration Notice] {e}")

app = FastAPI(
    title="luprunner API",
    description="Enterprise Distributed Load Testing Platform",
    version="2.0.0"
)

# CORS & Private Network Access
# Origins kommen aus der Config (Dev: "*", Prod: explizite Liste).
_CORS_ORIGINS = config.cors_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=_CORS_ORIGINS,
    # Bei Wildcard-Origins sind Credentials laut CORS-Spec unzulässig; Auth läuft ohnehin per Bearer-Token.
    allow_credentials=("*" not in _CORS_ORIGINS),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def add_private_network_access_header(request, call_next):
    response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    # Verhindert aggressives Browser-Caching von Frontend-Modulen im Entwicklungsmodus
    path = request.url.path
    if any(path.endswith(ext) for ext in (".js", ".html", ".css", ".json")):
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response

# Healthcheck & Favicon
from fastapi.responses import Response

@app.get("/api/health")
def health():
    return {"status": "ok", "version": "2.0.0"}

@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return Response(status_code=204)

# API Router registrieren
from src.backend.api.auth_router import router as auth_router
from src.backend.api.project_router import router as project_router
from src.backend.api.settings_router import router as settings_router
from src.backend.api.system_router import router as system_router
from src.backend.api.recording_router import router as recording_router
from src.backend.api.execution_router import router as execution_router
from src.backend.api.har_router import router as har_router
from src.backend.api.sla_router import router as sla_router
from src.backend.api.test_criterion_router import router as test_criterion_router
from src.backend.api.agent_cluster_router import router as cluster_router
from src.backend.api.ci_router import router as ci_router
from src.backend.api.testdata_router import router as testdata_router
from src.backend.api.loadtest_router import router as loadtest_router
from src.backend.api.git_router import router as git_router
from src.backend.api.release_router import router as release_router
from src.backend.api.user_admin_router import router as user_admin_router
from src.backend.api.reservation_router import router as reservation_router
from src.backend.api.workspace_router import router as workspace_router
from src.backend.api.portable_router import router as portable_router
from src.backend.api.runs_router import router as runs_router
from src.backend.api.planning_router import router as planning_router
from src.backend.api.llm_router import router as llm_router
app.include_router(auth_router)
app.include_router(project_router)
app.include_router(settings_router)
# Terminal-Ausführung erfolgt lokal in der Desktop-App (Electron-IPC), nicht auf
# dem Team-Server. Der frühere /api/v1/terminal-Endpunkt wurde entfernt.
app.include_router(system_router)
app.include_router(recording_router)
app.include_router(execution_router)
app.include_router(har_router)
app.include_router(sla_router)
app.include_router(test_criterion_router)
app.include_router(cluster_router)
app.include_router(ci_router)
app.include_router(testdata_router)
app.include_router(loadtest_router)
app.include_router(git_router)
app.include_router(release_router)
app.include_router(user_admin_router)
app.include_router(reservation_router)
app.include_router(workspace_router)
app.include_router(portable_router)
app.include_router(runs_router)
app.include_router(planning_router)
app.include_router(llm_router)

# Neue Tabellen und Spalten automatisch anlegen
try:
    from sqlalchemy import text
    from src.backend.db.connection import Base
    from src.backend.db.planning_activity_migration import apply_planning_activity_migration
    import src.backend.db.models
    Base.metadata.create_all(bind=engine)
    apply_planning_activity_migration(engine)
    with engine.connect() as conn:
        conn.execute(text("ALTER TABLE data_pools ADD COLUMN IF NOT EXISTS metadata_json JSONB DEFAULT '{}'"))
        conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ"))
        conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_workspace_path VARCHAR(2048)"))
        conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS trash_archive_path VARCHAR(2048)"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_projects_deleted_at ON projects (deleted_at)"))
        conn.commit()
except Exception as e:
    print(f"[DB Init Notice] {e}")

# Statisches Frontend (SPA + /shared) ausliefern.
# Kopplung K1: Nur im Dev-Monolithen aktiv. Im getrennten Betrieb
# (Electron-Frontend + Team-Server) ist das Backend ein reines API.
if config.serve_frontend:
    # Shared Module (DOM-freier Kern wie flow, tdm) bereitstellen
    SHARED_DIR = Path(__file__).parent.parent / "shared"
    if SHARED_DIR.exists():
        app.mount("/shared", StaticFiles(directory=str(SHARED_DIR)), name="shared")

    # Statisches modulares Frontend ausliefern
    FRONTEND_DIR = Path(__file__).parent.parent / "frontend"
    if FRONTEND_DIR.exists():
        app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("src.backend.main:app", host=config.host, port=config.port, reload=True)
