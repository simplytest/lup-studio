import os
import shutil
import logging
import collections
import time
import asyncio
from pathlib import Path
from typing import Dict, Any, Optional
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, status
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
logger = logging.getLogger("luprunner.agent")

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
        active_executor.stop()


app = FastAPI(title="luprunner Load Agent Daemon", version="1.0.0", lifespan=lifespan)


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
    rampup: int = 5
    project_id: Optional[str] = None
    redis_url: Optional[str] = None
    local_influx_url: Optional[str] = None
    env_vars: Dict[str, Any] = {}
    jmeter_properties: Dict[str, Any] = {}


@app.get("/health")
def health():
    return {
        "status": "ok",
        "agent_id": AgentConfig.AGENT_ID,
        "runtime": get_current_agent_status(),
        "capabilities": AgentDiscovery.detect_engines()
    }


@app.post("/api/v1/agent/install-executor")
def install_executor(req: Dict[str, str]):
    engine = req.get("engine", "")
    res = AgentInstaller.install_engine(engine)
    return res


@app.post("/api/v1/agent/runs/{run_id}/deploy")
def deploy_run(run_id: str, req: DeployRunRequest):
    """Bereitet den isolierten Run-Ordner und das Skript auf dem Agenten vor."""
    run_dir = AgentConfig.RUNS_DIR / run_id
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
    if active_executor and active_executor.is_running and active_executor.poll() is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Auf diesem Agenten läuft bereits der Test '{active_run_id}'!"
        )

    run_dir = AgentConfig.RUNS_DIR / run_id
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
    params["agent_id"] = AgentConfig.AGENT_ID
    if not params.get("redis_url"):
        params["redis_url"] = AgentConfig.MASTER_REDIS_URL
    if not params.get("local_influx_url"):
        params["local_influx_url"] = AgentConfig.LOCAL_INFLUXDB_URL

    success = active_executor.start(script_path, params)
    if not success:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Executor konnte nicht gestartet werden.")

    active_run_id = run_id
    active_run_params = params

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
    if not active_executor or not active_executor.is_running:
        return {"status": "no_active_run", "message": "Kein laufender Prozess gefunden."}

    stopped = active_executor.stop()
    return {"status": "stopped" if stopped else "error", "run_id": run_id}


@app.get("/api/v1/agent/runs/{run_id}/logs")
def get_run_logs(run_id: str, lines: int = 100):
    """Liefert die neuesten Ausgaben des Testlaufs."""
    run_dir = AgentConfig.RUNS_DIR / run_id
    log_file = run_dir / "logs" / "executor.log"
    if not log_file.exists():
        return {"run_id": run_id, "logs": "Noch keine Logs vorhanden."}

    with open(log_file, "r", encoding="utf-8", errors="replace") as f:
        all_lines = f.readlines()
        return {"run_id": run_id, "logs": "".join(all_lines[-lines:])}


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
