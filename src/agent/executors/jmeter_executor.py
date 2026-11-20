import os
import shutil
import subprocess
from pathlib import Path
from typing import Dict, Any, Optional
import logging

from src.agent.executors.base_executor import BaseExecutor
from src.agent.engine_locator import find_jmeter_binary

logger = logging.getLogger("luprunner.agent.jmeter")


class JMeterExecutor(BaseExecutor):
    def start(self, script_path: Path, params: Dict[str, Any]) -> bool:
        jmeter_bin = find_jmeter_binary()
        if not jmeter_bin:
            logger.error("Apache JMeter Binary wurde auf diesem Agenten nicht gefunden!")
            return False

        self.setup_directories()
        log_file_path = self.logs_dir / "executor.log"
        jtl_file_path = self.results_dir / "results.jtl"
        jmeter_internal_log = self.logs_dir / "jmeter.log"

        threads = params.get("vus", 1)
        duration = params.get("duration", 30)
        if isinstance(duration, str) and duration.endswith("s"):
            try:
                duration = int(duration[:-1])
            except ValueError:
                duration = 30
        rampup = params.get("rampup", 5)

        cmd = [
            jmeter_bin,
            "-n",  # Non-GUI mode
            "-t", str(script_path),  # Testplan
            "-l", str(jtl_file_path),  # JTL CSV/XML Ergebnisdatei
            "-j", str(jmeter_internal_log),  # Internes JMeter Log
            f"-Jthreads={threads}",
            f"-Jduration={duration}",
            f"-Jrampup={rampup}",
            f"-Jrun_id={self.run_id}",
            f"-Jagent_id={params.get('agent_id', 'local')}",
            f"-Jredis_url={params.get('redis_url', '')}"
        ]

        # TDM Client Bibliothek für JMeter Groovy bereitstellen
        try:
            shared_dir = Path(__file__).resolve().parents[3] / "src" / "shared"
            tdm_groovy = shared_dir / "TdmClient.groovy"
            tdm_pkg_groovy = shared_dir / "luprunner" / "tdm" / "TdmClient.groovy"
            lib_dir = self.workspace_dir / "lib"
            lib_dir.mkdir(parents=True, exist_ok=True)
            pkg_dir = lib_dir / "luprunner" / "tdm"
            pkg_dir.mkdir(parents=True, exist_ok=True)
            if tdm_groovy.exists():
                shutil.copy2(tdm_groovy, lib_dir / "TdmClient.groovy")
            if tdm_pkg_groovy.exists():
                shutil.copy2(tdm_pkg_groovy, pkg_dir / "TdmClient.groovy")
            elif tdm_groovy.exists():
                shutil.copy2(tdm_groovy, pkg_dir / "TdmClient.groovy")

            cp_arg = f"{str(shared_dir)}:{str(lib_dir)}:{str(self.workspace_dir)}"
            cmd.extend([
                f"-Juser.classpath={cp_arg}",
                f"-Jgroovy.classpath={cp_arg}"
            ])
        except Exception as e:
            logger.warning(f"Konnte TdmClient.groovy nicht kopieren: {e}")

        # Benutzerdefinierte Properties (-Jkey=value)
        for k, v in params.get("jmeter_properties", {}).items():
            cmd.append(f"-J{k}={v}")

        env = os.environ.copy()
        # JVM Heap Size anpassen (z. B. 1GB oder nach RAM)
        env["JVM_ARGS"] = os.getenv("LUP_JMETER_JVM_ARGS", "-Xms512m -Xmx2048m")

        logger.info(f"[{self.run_id}] Starte Apache JMeter (Non-GUI): {' '.join(cmd)}")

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
            logger.error(f"Fehler beim Starten von JMeter: {e}")
            self.is_running = False
            return False
