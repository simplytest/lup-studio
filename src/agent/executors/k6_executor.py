import os
import subprocess
import json
from pathlib import Path
from typing import Dict, Any, Optional
import logging

from src.agent.executors.base_executor import BaseExecutor
from src.agent.engine_locator import find_k6_binary

logger = logging.getLogger("luprunner.agent.k6")


class K6Executor(BaseExecutor):
    def start(self, script_path: Path, params: Dict[str, Any]) -> bool:
        k6_bin = find_k6_binary()
        if not k6_bin:
            logger.error("k6 Binary wurde auf diesem Agenten nicht gefunden!")
            return False

        self.setup_directories()
        log_file_path = self.logs_dir / "executor.log"
        summary_file_path = self.results_dir / "summary.json"

        vus = params.get("vus", 1)
        duration = params.get("duration", "30s")
        if isinstance(duration, int):
            duration = f"{duration}s"
        iterations = params.get("iterations")

        cmd = [k6_bin, "run"]

        # VUs und Dauer
        cmd.extend(["--vus", str(vus)])
        if iterations:
            cmd.extend(["--iterations", str(iterations)])
        else:
            cmd.extend(["--duration", str(duration)])

        # HTTP-Debug für Protokoll-Ansicht (nur bei 1 VU / lokalen Validierungsläufen sinnvoll)
        if params.get("http_debug", False) or vus == 1:
            cmd.append("--http-debug=full")

        # JSON Summary Export
        cmd.extend(["--summary-export", str(summary_file_path)])

        # Lokale InfluxDB Ausgabe (nur für echte Lasttests mit mehreren VUs).
        # Bei lokalen 1-VU-Validierungsläufen wird darauf verzichtet, da kein
        # lokaler InfluxDB-Container vorausgesetzt wird (sonst Verbindungswarnungen).
        local_influx_url = params.get("local_influx_url")
        if local_influx_url and vus > 1:
            cmd.extend(["--out", f"influxdb={local_influx_url}/k6_metrics"])

        # Tags für Auswertungen
        cmd.extend(["--tag", f"run_id={self.run_id}"])
        cmd.extend(["--tag", f"agent_id={params.get('agent_id', 'local')}"])

        # Skript-Pfad
        cmd.append(str(script_path))

        # Umgebungsvariablen für k6 __ENV
        env = os.environ.copy()
        env["LUP_RUN_ID"] = str(self.run_id)
        env["LUP_PROJECT_ID"] = str(params.get("project_id", ""))
        env["LUP_REDIS_URL"] = str(params.get("redis_url", ""))
        env["LUP_AGENT_ID"] = str(params.get("agent_id", ""))

        # Benutzerdefinierte Environment-Variablen
        for k, v in params.get("env_vars", {}).items():
            env[str(k)] = str(v)

        logger.info(f"[{self.run_id}] Starte k6: {' '.join(cmd)}")

        try:
            log_f = open(log_file_path, "w", encoding="utf-8")
            self.process = subprocess.Popen(
                cmd,
                cwd=str(self.workspace_dir),
                stdout=log_f,
                stderr=subprocess.STDOUT,
                env=env,
                text=True
            )
            self.is_running = True
            return True
        except Exception as e:
            logger.error(f"Fehler beim Starten von k6: {e}")
            self.is_running = False
            return False
