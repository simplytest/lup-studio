import asyncio
import os
import logging
import httpx
from typing import Optional, Callable

from src.agent.config import AgentConfig
from src.agent.installer import AgentInstaller

logger = logging.getLogger("luprunner.agent.heartbeat")


class AgentHeartbeatWorker:
    def __init__(self, get_agent_status_cb: Optional[Callable] = None):
        self.get_agent_status_cb = get_agent_status_cb
        self.is_running = False
        self._task: Optional[asyncio.Task] = None

    def start(self):
        self.is_running = True
        self._task = asyncio.create_task(self._loop())
        logger.info(f"Heartbeat Worker gestartet (Intervall: {AgentConfig.HEARTBEAT_INTERVAL_SECONDS}s).")

    def stop(self):
        self.is_running = False
        if self._task:
            self._task.cancel()

    async def _loop(self):
        while self.is_running:
            try:
                await self.send_heartbeat()
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.debug(f"Heartbeat Fehler: {e}")

            await asyncio.sleep(AgentConfig.HEARTBEAT_INTERVAL_SECONDS)

    async def send_heartbeat(self):
        # Ermittle CPU & RAM Auslastung
        cpu_pct = 0.0
        mem_pct = 0.0
        try:
            # Schnelle Ermittlung über /proc/loadavg oder /proc/stat
            if os.path.exists("/proc/loadavg"):
                with open("/proc/loadavg", "r") as f:
                    load = float(f.read().split()[0])
                    cpu_pct = min(100.0, load * 25.0)  # Annäherung
            if os.path.exists("/proc/meminfo"):
                mem_total = 1
                mem_avail = 1
                with open("/proc/meminfo", "r") as f:
                    for line in f:
                        if line.startswith("MemTotal:"):
                            mem_total = int(line.split()[1])
                        elif line.startswith("MemAvailable:"):
                            mem_avail = int(line.split()[1])
                mem_pct = round(((mem_total - mem_avail) / mem_total) * 100.0, 1)
        except Exception:
            pass

        agent_status = "IDLE"
        active_vus = 0
        active_run_id = None

        if self.get_agent_status_cb:
            status_data = self.get_agent_status_cb()
            agent_status = status_data.get("status", "IDLE")
            active_vus = status_data.get("active_vus", 0)
            active_run_id = status_data.get("active_run_id")

        payload = {
            "agent_id": AgentConfig.AGENT_ID,
            "status": agent_status,
            "cpu_pct": cpu_pct,
            "mem_pct": mem_pct,
            "active_vus": active_vus,
            "active_run_id": active_run_id,
            "extra_info": {
                "port": AgentConfig.AGENT_PORT,
                "agent_ip": AgentConfig.AGENT_IP
            }
        }

        url = f"{AgentConfig.CONTROLLER_URL}/api/v1/cluster/agents/heartbeat"
        async with httpx.AsyncClient(timeout=4.0) as client:
            res = await client.post(url, json=payload)
            if res.status_code == 200:
                data = res.json()
                if data.get("status") == "error":
                    logger.warning("Controller meldet Agent nicht registriert. Führe Neu-Registrierung durch...")
                    try:
                        from src.agent.main import register_with_controller
                        await register_with_controller()
                    except Exception as reg_err:
                        logger.error(f"Neu-Registrierung fehlgeschlagen: {reg_err}")
                else:
                    # Prüfe auf anstehende Installationsaufträge vom Controller
                    pending_installs = data.get("pending_installs", [])
                    for eng in pending_installs:
                        logger.info(f"Führe hinterlegte Installation von '{eng}' aus...")
                        AgentInstaller.install_engine(eng)
