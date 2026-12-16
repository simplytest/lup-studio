"""Zentrales Logging-Setup für luprunner (Backend & Agent).

Erzeugt einen einheitlichen Log-Baum mit täglicher Rotation:

    <log_root>/backend/backend.log
    <log_root>/agent/agent.log

Log-Root-Auflösung (Hybrid):
    1. Umgebungsvariable ``LUP_LOG_DIR`` (hat Vorrang)
    2. Dev-Checkout (Repo mit ``.git``): ``<repo>/logs``
    3. Sonst (gepackte Desktop-App / Agent-Host): ``~/.luprunner/logs``

Rotation: ``TimedRotatingFileHandler`` täglich um Mitternacht, standardmäßig
10 Tage Aufbewahrung (über ``LUP_LOG_RETENTION_DAYS`` überschreibbar).
"""

import logging
import os
from logging.handlers import TimedRotatingFileHandler
from pathlib import Path

from src.loki_handler import attach_loki_handler

LOG_FORMAT = "%(asctime)s [%(levelname)s] %(name)s: %(message)s"

# Lesbares Format für UI-Logs (frontend/ui.log) – identisch zum Electron-Writer:
#   2026-11-17 16:39:35.135 [INFO] Desktop: Frontend initialisiert.
UI_LOG_FORMAT = "%(asctime)s.%(msecs)03d [%(ui_level)s] %(message)s"
UI_LOG_DATEFMT = "%Y-%m-%d %H:%M:%S"

LOG_RETENTION_DAYS = int(os.getenv("LUP_LOG_RETENTION_DAYS", "10"))
_REPO_ROOT = Path(__file__).resolve().parent.parent


class UiLogFormatter(logging.Formatter):
    """Formatter für UI-Logs: lokale Zeit mit Millisekunden und Level-Kürzel.

    Das Level-Label wird pro Datensatz über ``extra={"ui_level": "OK"}`` gesetzt,
    damit sich sprechende Kürzel (INFO/OK/WARN/ERROR) statt der Rohwerte zeigen.
    """

    def __init__(self) -> None:
        super().__init__(fmt=UI_LOG_FORMAT, datefmt=UI_LOG_DATEFMT, defaults={"ui_level": "INFO"})


def resolve_log_root() -> Path:
    """Ermittelt das Wurzelverzeichnis für alle Logs (siehe Modul-Docstring)."""
    explicit = os.getenv("LUP_LOG_DIR")
    if explicit:
        return Path(explicit).expanduser()
    if (_REPO_ROOT / ".git").exists():
        return _REPO_ROOT / "logs"
    return Path.home() / ".luprunner" / "logs"


def resolve_component_log_dir(component: str) -> Path:
    """Pfad des Log-Ordners einer Komponente; wird bei Bedarf angelegt."""
    path = resolve_log_root() / component
    path.mkdir(parents=True, exist_ok=True)
    return path


def configure_file_logging(component: str, filename: str = "app.log", level: int = logging.INFO) -> Path:
    """Attach a rotating file handler (and optional Loki shipper) to the root logger.

    Idempotent: repeated calls for the same file do not add duplicate handlers.
    Returns the full path to the component log file.
    """
    log_path = resolve_component_log_dir(component) / filename

    root = logging.getLogger()
    has_file_handler = any(
        isinstance(handler, TimedRotatingFileHandler) and Path(handler.baseFilename) == log_path
        for handler in root.handlers
    )
    if not has_file_handler:
        handler = TimedRotatingFileHandler(
            log_path,
            when="midnight",
            backupCount=LOG_RETENTION_DAYS,
            encoding="utf-8",
        )
        handler.setFormatter(logging.Formatter(LOG_FORMAT))
        root.addHandler(handler)

    attach_loki_handler(root, component)
    if root.level == logging.NOTSET or root.level > level:
        root.setLevel(level)
    return log_path


def get_component_logger(
    component: str,
    filename: str = "app.log",
    level: int = logging.INFO,
    formatter: logging.Formatter | None = None,
) -> logging.Logger:
    """Return a dedicated component logger with rotating file and optional Loki shipping.

    Useful for components whose messages belong in a separate log file
    (e.g. frontend UI logs in web fallback) without modifying the root logger.
    """
    name = f"luprunner.filelog.{component}.{filename}"
    logger = logging.getLogger(name)
    if logger.handlers:
        attach_loki_handler(logger, component)
        return logger

    logger.propagate = False
    logger.setLevel(level)
    handler = TimedRotatingFileHandler(
        resolve_component_log_dir(component) / filename,
        when="midnight",
        backupCount=LOG_RETENTION_DAYS,
        encoding="utf-8",
    )
    handler.setFormatter(formatter or logging.Formatter(LOG_FORMAT))
    logger.addHandler(handler)
    attach_loki_handler(logger, component)
    return logger


def read_log_tail(component: str, filename: str = "app.log", lines: int = 200) -> str:
    """Liest die letzten ``lines`` Zeilen einer Komponenten-Log-Datei inkl. Rotationen."""
    log_dir = resolve_log_root() / component
    if not log_dir.exists():
        return ""

    files = sorted(p for p in log_dir.glob(f"{filename}.*") if not p.name.endswith(".gz"))
    active = log_dir / filename
    if active.exists():
        files.append(active)

    collected: list[str] = []
    for path in files:
        try:
            collected.extend(path.read_text(encoding="utf-8", errors="replace").splitlines())
        except OSError:
            continue
    if lines > 0:
        collected = collected[-lines:]
    return "\n".join(collected)
