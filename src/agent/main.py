import os
import re
import shutil
import logging
import collections
import time
import asyncio
from pathlib import Path
from typing import Dict, Any, Optional
from urllib.parse import urlsplit
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Header, HTTPException, WebSocket, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import httpx
import uvicorn

from src.agent.config import AgentConfig
from src.agent.discovery import AgentDiscovery
from src.agent.heartbeat import AgentHeartbeatWorker
from src.agent.installer import AgentInstaller
from src.agent.executors.k6_executor import K6Executor
from src.agent.executors.jmeter_executor import JMeterExecutor
from src.agent.executors.base_executor import BaseExecutor
from src.agent.browser_host_manager import BrowserHostManager
from src.agent.streaming import (
    log_run_completed_once,
    log_run_lifecycle,
    reset_run_completion_marker,
    stream_run,
)
from src.logging_setup import configure_file_logging

class InMemoryLogHandler(logging.Handler):
    def __init__(self, max_records=1000):
        super().__init__()
        self.records = collections.deque(maxlen=max_records)

    def emit(self, record):
        try:
            msg = self.format(record)
            self.records.append(msg)
        except Exception:
            pass

agent_log_handler = InMemoryLogHandler()
agent_log_handler.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s"))

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logging.getLogger().addHandler(agent_log_handler)
# Persistente, rotierende Daemon-Logs (10 Tage) unter <log_root>/agent/.
configure_file_logging("agent", "agent.log")
logger = logging.getLogger("luprunner.agent")

_SAFE_RUN_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")


def validate_run_id(run_id: str) -> str:
    """Validates run_id as a safe path segment and rejects traversal with HTTP 400."""
    if not isinstance(run_id, str) or not _SAFE_RUN_ID_RE.fullmatch(run_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid run_id format.",
        )
    return run_id


def _resolve_run_dir(run_id: str) -> Path:
    """Validates run_id and verifies the resolved run directory stays under RUNS_DIR."""
    safe_id = validate_run_id(run_id)
    runs_root = AgentConfig.RUNS_DIR.resolve()
    resolved = (runs_root / safe_id).resolve()
    if runs_root not in resolved.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid run_id path.",
        )
    return AgentConfig.RUNS_DIR / safe_id


def _sanitize_url_for_log(raw_url: Any) -> str:
    """Strips query parameters, fragments, and userinfo so secrets never leak into logs."""
    text = str(raw_url or "")
    try:
        parts = urlsplit(text)
        if not parts.scheme or not parts.hostname:
            return text.split("?", 1)[0].split("#", 1)[0]
        host = parts.hostname
        if ":" in host and not host.startswith("["):
            host = f"[{host}]"
        port = f":{parts.port}" if parts.port else ""
        path = parts.path or "/"
        return f"{parts.scheme}://{host}{port}{path}"
    except Exception:
        return text.split("?", 1)[0].split("#", 1)[0]

# Aktiver Ausführungsstatus
active_run_id: Optional[str] = None
active_executor: Optional[BaseExecutor] = None
active_run_params: Dict[str, Any] = {}
heartbeat_worker: Optional[AgentHeartbeatWorker] = None


def get_current_agent_status() -> Dict[str, Any]:
    global active_run_id, active_executor, active_run_params
    if active_executor and active_executor.is_running:
        exit_code = active_executor.poll()
        if exit_code is None:
            return {
                "status": "RUNNING",
                "active_run_id": active_run_id,
                "active_vus": active_run_params.get("vus", 1)
            }
        else:
            if active_run_id:
                log_run_completed_once(
                    run_id=active_run_id,
                    engine=active_run_params.get("engine", "k6"),
                    exit_code=exit_code,
                    script_name=active_run_params.get("script_name"),
                )
            return {
                "status": "COMPLETING",
                "active_run_id": active_run_id,
                "active_vus": 0
            }
    return {
        "status": "IDLE",
        "active_run_id": None,
        "active_vus": 0
    }


async def register_with_controller():
    """Führt Handshake und Registrierung am Controller durch."""
    logger.info(f"Verbinde zu Controller auf {AgentConfig.CONTROLLER_URL}...")
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            # 1. Handshake
            hs_res = await client.get(f"{AgentConfig.CONTROLLER_URL}/api/v1/cluster/handshake")
            if hs_res.status_code == 200:
                logger.info(f"Handshake mit Controller erfolgreich: {hs_res.json().get('server')}")

            # 2. Registrierung
            payload = AgentDiscovery.collect_all_capabilities(
                agent_id=AgentConfig.AGENT_ID,
                agent_ip=AgentConfig.AGENT_IP,
                agent_type=AgentConfig.AGENT_TYPE
            )
            reg_res = await client.post(f"{AgentConfig.CONTROLLER_URL}/api/v1/cluster/agents/register", json=payload)
            if reg_res.status_code == 200:
                logger.info(f"Agent '{AgentConfig.AGENT_ID}' erfolgreich am Controller registriert!")
            else:
                logger.error(f"Registrierung fehlgeschlagen: {reg_res.status_code} - {reg_res.text}")
    except Exception as e:
        logger.warning(f"Konnte Controller nicht erreichen: {e}. Heartbeat wird es weiter versuchen.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    global heartbeat_worker
    AgentConfig.ensure_directories()

    # Registrierung
    await register_with_controller()

    # Heartbeat Worker starten
    heartbeat_worker = AgentHeartbeatWorker(get_agent_status_cb=get_current_agent_status)
    heartbeat_worker.start()

    yield

    if heartbeat_worker:
        heartbeat_worker.stop()
    if active_executor:
        stopped = active_executor.stop()
        if stopped and active_run_id:
            log_run_lifecycle(
                logging.WARNING,
                "Run stopped due to agent shutdown",
                run_id=active_run_id,
                engine=active_run_params.get("engine", "k6"),
            )
    BrowserHostManager.stop_all()


app = FastAPI(title="luprunner Load Agent Daemon", version="1.0.0", lifespan=lifespan)

# Der lokale Agent wird direkt vom Frontend (Electron-Renderer "app://" bzw. SPA)
# angesprochen. Ohne CORS-Freigabe blockiert der Browser die Cross-Origin-Aufrufe.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class DeployRunRequest(BaseModel):
    engine: str = "k6"  # "k6" oder "jmeter"
    script_name: str
    script_content: str
    data_files: Dict[str, str] = {}  # {filename: content}
    git_repo_url: Optional[str] = None
    git_branch: Optional[str] = None


class StartRunRequest(BaseModel):
    engine: str = "k6"
    script_name: str
    vus: int = 1
    duration: str = "30s"
    iterations: Optional[int] = None
    rampup: int = 5
    project_id: Optional[str] = None
    redis_url: Optional[str] = None
    local_influx_url: Optional[str] = None
    env_vars: Dict[str, Any] = {}
    jmeter_properties: Dict[str, Any] = {}


@app.get("/health")
def health():
    """Schlanker Liveness-Check.

    Muss schnell antworten (On-Demand-Start des Agenten wartet darauf).
    System-/Engine-Proben laufen bewusst NICHT hier, sondern unter
    /api/v1/agent/capabilities – sie starten Subprozesse (k6/jmeter/java)
    und würden den Health-Timeout des Desktop-Prozesses sprengen.
    """
    return {
        "status": "ok",
        "agent_id": AgentConfig.AGENT_ID,
        "runtime": get_current_agent_status(),
    }


def require_browser_control_token(
    x_lup_agent_control_token: Optional[str] = Header(default=None)
):
    if not BrowserHostManager.is_authorized(x_lup_agent_control_token):
        raise HTTPException(status_code=401, detail="Ungültiger lokaler Agent-Token.")


@app.get("/api/v1/agent/browsers", dependencies=[Depends(require_browser_control_token)])
def list_host_browsers():
    return BrowserHostManager.list_browsers()


@app.post("/api/v1/agent/browsers/{browser_id}/start", dependencies=[Depends(require_browser_control_token)])
def start_host_browser(browser_id: str):
    result = BrowserHostManager.start_browser(browser_id)
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error", "Browser konnte nicht gestartet werden."))
    return result


@app.get("/api/v1/agent/browsers/{process_id}/json", dependencies=[Depends(require_browser_control_token)])
def get_host_browser_cdp_targets(process_id: int):
    result = BrowserHostManager.get_cdp_targets(process_id)
    if result is None:
        raise HTTPException(status_code=404, detail="CDP-Ziel des Browser-Prozesses nicht gefunden.")
    return result


@app.get("/api/v1/agent/browsers/{process_id}/status", dependencies=[Depends(require_browser_control_token)])
def get_host_browser_status(process_id: int):
    return BrowserHostManager.status(process_id)


@app.post("/api/v1/agent/browsers/{process_id}/stop", dependencies=[Depends(require_browser_control_token)])
def stop_host_browser(process_id: int, force: bool = False):
    return BrowserHostManager.stop_browser(process_id, force=force)


@app.websocket("/api/v1/agent/browsers/{process_id}/cdp")
async def proxy_host_browser_cdp(
    websocket: WebSocket,
    process_id: int,
    cdp_path: str = "",
):
    authorization = websocket.headers.get("authorization", "")
    supplied_token = authorization[7:] if authorization.lower().startswith("bearer ") else ""
    if not BrowserHostManager.is_authorized(supplied_token):
        await websocket.close(code=4401)
        return
    await BrowserHostManager.proxy_cdp_websocket(process_id, cdp_path, websocket)


@app.get("/api/v1/agent/capabilities")
def capabilities():
    """Ermittelt installierte Engines (k6/JMeter/Java/Git) – kann einige Sekunden dauern."""
    return AgentDiscovery.detect_engines()


@app.post("/api/v1/agent/install-executor")
def install_executor(req: Dict[str, str]):
    engine = req.get("engine", "")
    res = AgentInstaller.install_engine(engine)
    return res


@app.post("/api/v1/agent/runs/{run_id}/deploy")
def deploy_run(run_id: str, req: DeployRunRequest):
    """Bereitet den isolierten Run-Ordner und das Skript auf dem Agenten vor."""
    run_dir = _resolve_run_dir(run_id)
    run_dir.mkdir(parents=True, exist_ok=True)
    workspace_dir = run_dir / "workspace"
    data_dir = run_dir / "data"
    logs_dir = run_dir / "logs"
    results_dir = run_dir / "results"
    for d in (workspace_dir, data_dir, logs_dir, results_dir):
        d.mkdir(parents=True, exist_ok=True)

    # 1. Fall Git Branch Pull
    if req.git_repo_url and shutil.which("git"):
        logger.info(f"[{run_id}] Klone Git Repository {req.git_repo_url} (Branch: {req.git_branch})...")
        branch_args = ["-b", req.git_branch] if req.git_branch else []
        cmd = ["git", "clone", "--depth", "1", *branch_args, req.git_repo_url, str(workspace_dir)]
        subprocess.run(cmd, check=True)
    else:
        # 2. Fall Direkter Skript-Deploy aus Workspace/DB
        script_file = workspace_dir / req.script_name
        with open(script_file, "w", encoding="utf-8") as f:
            f.write(req.script_content)

    # Begleitende Daten-Dateien ablegen
    for fname, fcontent in req.data_files.items():
        with open(data_dir / fname, "w", encoding="utf-8") as f:
            f.write(fcontent)

    return {"status": "deployed", "run_id": run_id, "script": req.script_name}


@app.post("/api/v1/agent/runs/{run_id}/start")
def start_run(run_id: str, req: StartRunRequest):
    """Startet die Ausführung mit k6 oder JMeter."""
    global active_run_id, active_executor, active_run_params
    run_dir = _resolve_run_dir(run_id)
    if active_executor and active_executor.is_running and active_executor.poll() is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Auf diesem Agenten läuft bereits der Test '{active_run_id}'!"
        )

    workspace_dir = run_dir / "workspace"
    script_path = workspace_dir / req.script_name
    if not script_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Skript '{req.script_name}' wurde nicht im Run-Workspace gefunden. Bitte zuerst /deploy aufrufen."
        )

    engine = req.engine.lower()
    if engine == "jmeter":
        active_executor = JMeterExecutor(run_id=run_id, run_dir=run_dir)
    else:
        active_executor = K6Executor(run_id=run_id, run_dir=run_dir)

    params = req.model_dump()
    params["engine"] = engine
    params["agent_id"] = AgentConfig.AGENT_ID
    if not params.get("redis_url"):
        params["redis_url"] = AgentConfig.MASTER_REDIS_URL
    if not params.get("local_influx_url"):
        params["local_influx_url"] = AgentConfig.LOCAL_INFLUXDB_URL

    success = active_executor.start(script_path, params)
    if not success:
        log_run_lifecycle(
            logging.ERROR,
            f"Executor failed to start (script={req.script_name}, vus={req.vus}, duration={req.duration})",
            run_id=run_id,
            engine=engine,
        )
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Executor konnte nicht gestartet werden.")

    active_run_id = run_id
    active_run_params = params
    reset_run_completion_marker(run_id)
    log_run_lifecycle(
        logging.INFO,
        f"Run started (script={req.script_name}, vus={req.vus}, duration={req.duration}, iterations={req.iterations})",
        run_id=run_id,
        engine=engine,
    )

    return {
        "status": "started",
        "run_id": run_id,
        "engine": engine,
        "vus": req.vus,
        "duration": req.duration
    }


@app.post("/api/v1/agent/runs/{run_id}/stop")
def stop_run(run_id: str):
    """Bricht den aktiven Testlauf ab."""
    global active_run_id, active_executor
    validate_run_id(run_id)
    if not active_executor or not active_executor.is_running:
        return {"status": "no_active_run", "message": "Kein laufender Prozess gefunden."}

    engine = active_run_params.get("engine", "k6")
    stopped = active_executor.stop()
    log_run_lifecycle(
        logging.WARNING if stopped else logging.ERROR,
        "Run stopped by request" if stopped else "Failed to stop active run",
        run_id=run_id,
        engine=engine,
    )
    return {"status": "stopped" if stopped else "error", "run_id": run_id}


@app.get("/api/v1/agent/runs")
def list_run_logs() -> Dict[str, Any]:
    """Listet alle Run-Ordner des Agenten inkl. verfügbarer Executor-Logs.

    Ermöglicht dem Controller und der UI, die Logs aller bisherigen
    Executor-Läufe zu entdecken (Executoren-Logs über den Agenten beziehen).
    """
    runs_dir = AgentConfig.RUNS_DIR
    entries: list[Dict[str, Any]] = []
    if runs_dir.exists():
        for run_dir in sorted(runs_dir.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
            if not run_dir.is_dir():
                continue
            log_file = run_dir / "logs" / "executor.log"
            exists = log_file.exists()
            stat = log_file.stat() if exists else None
            entries.append({
                "run_id": run_dir.name,
                "has_log": exists,
                "size_bytes": stat.st_size if stat else 0,
                "modified_at": stat.st_mtime if stat else None,
                "is_active": run_dir.name == active_run_id,
            })
    return {"status": "ok", "agent_id": AgentConfig.AGENT_ID, "runs": entries, "total": len(entries)}


@app.get("/api/v1/agent/runs/{run_id}/logs")
def get_run_logs(run_id: str, lines: int = 100):
    """Liefert die neuesten Ausgaben des Testlaufs (inkl. rotierter Dateien)."""
    log_dir = _resolve_run_dir(run_id) / "logs"
    if not log_dir.exists():
        return {"run_id": run_id, "logs": "Noch keine Logs vorhanden."}

    files = sorted(p for p in log_dir.glob("executor.log.*") if not p.name.endswith(".gz"))
    active = log_dir / "executor.log"
    if active.exists():
        files.append(active)
    if not files:
        return {"run_id": run_id, "logs": "Noch keine Logs vorhanden."}

    collected: list[str] = []
    for path in files:
        try:
            collected.extend(path.read_text(encoding="utf-8", errors="replace").splitlines())
        except OSError:
            continue
    if lines > 0:
        collected = collected[-lines:]
    return {"run_id": run_id, "logs": "\n".join(collected)}


@app.get("/api/v1/agent/runs/{run_id}/stream")
async def stream_run_endpoint(run_id: str):
    """
    SSE-Stream: Tailed die executor.log des Laufs und emitiert strukturierte Events
    (start, log, call, done, error). Parst k6 --http-debug=full Ausgabe.
    """
    from fastapi.responses import StreamingResponse

    run_dir = _resolve_run_dir(run_id)
    if not run_dir.exists():
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' nicht gefunden.")

    def is_running_cb():
        """Gibt None zurück, falls der Prozess läuft, sonst den Exit-Code."""
        global active_executor
        if active_executor and active_executor.process:
            code = active_executor.poll()
            if code is None:
                return None  # läuft noch
            return code  # beendet
        return 0  # kein Prozess (sollte nicht vorkommen)

    engine = active_run_params.get("engine", "k6") if active_run_id == run_id else "k6"

    return StreamingResponse(
        stream_run(run_dir, run_id, is_running_cb, run_id=run_id, engine=engine),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


class ExecCommandRequest(BaseModel):
    command: str
    cwd: Optional[str] = None
    timeout_seconds: int = 30


@app.post("/api/v1/agent/exec")
async def execute_agent_command(req: ExecCommandRequest):
    """Führt einen Shell-Befehl auf dem Agenten aus (z.B. mkdir, ls, k6, etc.)."""
    start_time = time.time()
    cwd_path = Path(req.cwd) if req.cwd else (AgentConfig.BASE_DIR / "workspace")
    if not cwd_path.exists():
        try:
            cwd_path.mkdir(parents=True, exist_ok=True)
        except Exception:
            cwd_path = AgentConfig.BASE_DIR

    logger.info(f"Führe Terminal-Befehl aus: '{req.command}' in '{cwd_path}'")
    try:
        proc = await asyncio.create_subprocess_shell(
            req.command,
            cwd=str(cwd_path),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE
        )
        try:
            stdout_data, stderr_data = await asyncio.wait_for(proc.communicate(), timeout=req.timeout_seconds)
            exit_code = proc.returncode
        except asyncio.TimeoutError:
            try:
                proc.kill()
            except Exception:
                pass
            stdout_data = b""
            stderr_data = f"Befehl nach Zeitüberschreitung ({req.timeout_seconds}s) abgebrochen.".encode("utf-8")
            exit_code = 124

        stdout_text = stdout_data.decode("utf-8", errors="replace")
        stderr_text = stderr_data.decode("utf-8", errors="replace")
        duration_ms = int((time.time() - start_time) * 1000)

        return {
            "status": "ok",
            "command": req.command,
            "stdout": stdout_text,
            "stderr": stderr_text,
            "exit_code": exit_code,
            "cwd": str(cwd_path),
            "duration_ms": duration_ms
        }
    except Exception as e:
        logger.error(f"Fehler bei Ausführung von '{req.command}': {e}")
        return {
            "status": "error",
            "command": req.command,
            "stdout": "",
            "stderr": str(e),
            "exit_code": -1,
            "cwd": str(cwd_path),
            "duration_ms": int((time.time() - start_time) * 1000)
        }


class HttpRequestPayload(BaseModel):
    method: str = "GET"
    url: str
    headers: Optional[Dict[str, str]] = None
    body: Optional[str] = None
    timeout_ms: int = 15000


@app.post("/api/v1/agent/http-request")
async def execute_http_request(req: HttpRequestPayload):
    """Führt einen einzelnen HTTP-Request auf dem lokalen Agenten aus.

    Wird von der Request-Werkbank (Live-Einzellauf) und der Einzelschritt-/
    Bis-hierhin-Ausführung im Flow Studio genutzt – ohne Umweg über das Backend.
    """
    headers = dict(req.headers or {})
    for key in ("host", "Host", "content-length", "Content-Length"):
        headers.pop(key, None)

    data = req.body.encode("utf-8") if req.body is not None else None
    start_time = time.time()
    safe_req_url = _sanitize_url_for_log(req.url)
    logger.info(f"HTTP-Request outbound {req.method.upper()} {safe_req_url}")
    try:
        async with httpx.AsyncClient(
            timeout=max(1.0, req.timeout_ms / 1000.0),
            follow_redirects=True,
            verify=False,
        ) as client:
            res = await client.request(
                method=req.method.upper(),
                url=req.url,
                headers=headers,
                content=data,
            )
        duration_ms = int((time.time() - start_time) * 1000)
        log_response = logger.warning if res.status_code >= 400 else logger.info
        log_response(
            f"HTTP-Request response status={res.status_code} duration_ms={duration_ms} url={_sanitize_url_for_log(res.url)}"
        )
        return {
            "status_code": res.status_code,
            "status_text": res.reason_phrase,
            "headers": dict(res.headers),
            "body": res.text[:50000],
            "duration_ms": duration_ms,
            "url": str(res.url),
            "error": None,
        }
    except Exception as e:
        duration_ms = int((time.time() - start_time) * 1000)
        safe_err = str(e).replace(req.url, safe_req_url)
        logger.error(f"HTTP-Request fehlgeschlagen {req.method.upper()} {safe_req_url}: {safe_err}")
        return {
            "status_code": 0,
            "status_text": "Request Error",
            "headers": {},
            "body": str(e),
            "duration_ms": duration_ms,
            "url": req.url,
            "error": str(e),
        }


@app.get("/api/v1/agent/logs")
def get_agent_daemon_logs(lines: int = 150):
    """Liefert die neuesten Log-Einträge des Agenten-Daemons."""
    all_lines = list(agent_log_handler.records)
    selected = all_lines[-lines:] if lines > 0 else all_lines
    return {
        "status": "ok",
        "agent_id": AgentConfig.AGENT_ID,
        "hostname": AgentConfig.HOSTNAME,
        "total_lines": len(all_lines),
        "lines": selected,
        "raw_logs": "\n".join(selected)
    }


if __name__ == "__main__":
    uvicorn.run("src.agent.main:app", host="0.0.0.0", port=AgentConfig.AGENT_PORT, reload=False)
