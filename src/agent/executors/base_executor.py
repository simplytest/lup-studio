from abc import ABC, abstractmethod
from pathlib import Path
from typing import Dict, Any, Optional
import subprocess
import logging

logger = logging.getLogger("luprunner.agent.executor")


class BaseExecutor(ABC):
    def __init__(self, run_id: str, run_dir: Path):
        self.run_id = run_id
        self.run_dir = run_dir
        self.workspace_dir = run_dir / "workspace"
        self.data_dir = run_dir / "data"
        self.logs_dir = run_dir / "logs"
        self.results_dir = run_dir / "results"
        self.metrics_dir = run_dir / "metrics"

        self.process: Optional[subprocess.Popen] = None
        self.is_running: bool = False
        self.exit_code: Optional[int] = None

    def setup_directories(self):
        """Erstellt die isolierte Ordnerstruktur für den Testlauf."""
        for d in (self.workspace_dir, self.data_dir, self.logs_dir, self.results_dir, self.metrics_dir):
            d.mkdir(parents=True, exist_ok=True)

    @abstractmethod
    def start(self, script_path: Path, params: Dict[str, Any]) -> bool:
        """Startet den Lasttest mit den übergebenen Parametern (VUs, Duration etc.)."""
        pass

    def stop(self) -> bool:
        """Bricht den laufenden Lasttest kontrolliert ab."""
        if self.process and self.is_running:
            logger.info(f"[{self.run_id}] Breche Prozess (PID {self.process.pid}) ab...")
            try:
                self.process.terminate()
                try:
                    self.process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    self.process.kill()
                    self.process.wait()
                self.is_running = False
                return True
            except Exception as e:
                logger.error(f"Fehler beim Stoppen des Prozesses: {e}")
                return False
        return False

    def poll(self) -> Optional[int]:
        """Prüft, ob der Prozess noch läuft oder beendet wurde."""
        if self.process:
            self.exit_code = self.process.poll()
            if self.exit_code is not None:
                self.is_running = False
            return self.exit_code
        return None

    def get_log_content(self, max_lines: int = 100) -> str:
        """Liest die neuesten Ausgaben aus der Log-Datei."""
        log_file = self.logs_dir / "executor.log"
        if not log_file.exists():
            return ""
        try:
            with open(log_file, "r", encoding="utf-8", errors="replace") as f:
                lines = f.readlines()
                return "".join(lines[-max_lines:])
        except Exception as e:
            return f"Fehler beim Lesen der Logs: {e}"
