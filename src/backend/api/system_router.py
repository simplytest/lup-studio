from fastapi import APIRouter, Body
from typing import Dict, Any
import json

from src.backend.services.k6_service import K6Service
from src.backend.services.jmeter_service import JMeterService
from src.backend.config import config
from src.logging_setup import UiLogFormatter, get_component_logger, read_log_tail

router = APIRouter(prefix="/api/v1/system", tags=["System"])

# Dedizierter Logger für UI-/Frontend-Logs (Web-Fallback ohne Desktop-IPC).
_ui_logger = get_component_logger("frontend", "ui.log", formatter=UiLogFormatter())

@router.get("/k6-status")
def get_k6_status() -> Dict[str, Any]:
    """
    Gibt den Installationsstatus von Grafana k6 zurück.
    Prüft PATH und Standardpfade sowie Installationsbefehle falls nicht vorhanden.
    """
    return K6Service.get_status()

@router.get("/jmeter-status")
def get_jmeter_status() -> Dict[str, Any]:
    """
    Gibt den Installationsstatus von Apache JMeter zurück.
    Prüft bin/jmeter, JMETER_HOME, PATH und Standardpfade.
    """
    return JMeterService.get_status()


@router.get("/frontend-version")
def get_frontend_version() -> Dict[str, Any]:
    """
    Meldet die am Backend vorliegende Frontend-Version (Git-Hash).

    Die Desktop-App prüft damit beim Start, ob eine andere Version vorliegt,
    und lässt den Benutzer über eine Installation entscheiden.
    Zusätzlich wird das Build-/Commit-Datum der Version mitgeliefert, damit die
    Statusleiste die laufende Version inklusive Datum anzeigen kann.
    """
    from src.backend.services.frontend_bundle import frontend_version, frontend_build_date
    return {"version": frontend_version(), "buildDate": frontend_build_date()}


@router.get("/frontend-bundle")
def get_frontend_bundle():
    """
    Liefert das Frontend inkl. Shared-Modulen als tar.gz zur Installation in der
    Desktop-App. Die Integrität wird über den SHA-256-Header geprüft.
    """
    from fastapi.responses import Response
    from src.backend.services.frontend_bundle import build_bundle, frontend_version

    data, sha256 = build_bundle()
    return Response(
        content=data,
        media_type="application/gzip",
        headers={
            "Content-Disposition": 'attachment; filename="luprunner-frontend.tar.gz"',
            "X-Frontend-Version": frontend_version(),
            "X-Content-SHA256": sha256,
        },
    )


@router.get("/infrastructure-status")
def get_infrastructure_status() -> Dict[str, Any]:
    """
    Prüft die Erreichbarkeit von PostgreSQL, Redis und Lasttest-Engines.
    """
    import os
    import time
    from sqlalchemy import text
    from src.backend.db.connection import engine

    # 1. PostgreSQL Check
    pg_status = {"connected": False, "latency_ms": 0, "url": "postgresql://localhost:5434/luprunner", "error": None}
    db_url = config.database_url
    # Mask password for display
    safe_db_url = db_url.split("@")[-1] if "@" in db_url else "localhost:5434"
    pg_status["target"] = f"PostgreSQL ({safe_db_url})"
    try:
        t0 = time.time()
        with engine.connect() as conn:
            conn.execute(text("SELECT 1;"))
        pg_status["latency_ms"] = round((time.time() - t0) * 1000, 1)
        pg_status["connected"] = True
    except Exception as e:
        pg_status["error"] = str(e).split("\n")[0]

    # 2. Redis Master Check (:6382 AOF)
    redis_master = {"connected": False, "latency_ms": 0, "target": "Redis Master (:6382 AOF)", "error": None}
    try:
        import redis
        master_url = config.redis_master_url
        t0 = time.time()
        r_master = redis.from_url(master_url, socket_timeout=1.0)
        if r_master.ping():
            redis_master["latency_ms"] = round((time.time() - t0) * 1000, 1)
            redis_master["connected"] = True
    except Exception as e:
        redis_master["error"] = str(e).split("\n")[0]

    # 3. Redis Prod / Runtime Check (:6380)
    redis_prod = {"connected": False, "latency_ms": 0, "target": "Redis Prod (:6380 Runtime)", "error": None}
    try:
        import redis
        prod_url = config.redis_url
        t0 = time.time()
        r_prod = redis.from_url(prod_url, socket_timeout=1.0)
        if r_prod.ping():
            redis_prod["latency_ms"] = round((time.time() - t0) * 1000, 1)
            redis_prod["connected"] = True
    except Exception as e:
        redis_prod["error"] = str(e).split("\n")[0]

    # Abwärtskompatibles Redis Status-Objekt
    redis_status = redis_master if redis_master["connected"] else redis_prod

    # 4. Engines
    k6_st = K6Service.get_status()
    jmeter_st = JMeterService.get_status()

    return {
        "postgres": pg_status,
        "redis": redis_status,
        "redis_master": redis_master,
        "redis_prod": redis_prod,
        "k6": k6_st,
        "jmeter": jmeter_st
    }


# Erlaubte UI-Log-Level → (logging-Methode, sprechendes Level-Kürzel).
_UI_LOG_LEVELS = {
    "debug": (_ui_logger.debug, "DEBUG"),
    "info": (_ui_logger.info, "INFO"),
    "success": (_ui_logger.info, "OK"),
    "warn": (_ui_logger.warning, "WARN"),
    "warning": (_ui_logger.warning, "WARN"),
    "error": (_ui_logger.error, "ERROR"),
}


@router.post("/ui-log")
def append_ui_logs(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
    """
    Nimmt Frontend-/UI-Logzeilen entgegen und schreibt sie in ``frontend/ui.log``.

    Wird als Web-Fallback genutzt, wenn keine Desktop-App (Electron-IPC) verfügbar
    ist. Erwartet ``{"entries": [{"level": "info", "message": "...", ...}]}`` oder
    eine einzelne ``{"level": ..., "message": ...}``-Struktur.
    """
    entries = payload.get("entries")
    if entries is None:
        entries = [payload]

    written = 0
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        message = str(entry.get("message", "")).strip()
        if not message:
            continue
        level = str(entry.get("level", "info")).lower()
        sink, label = _UI_LOG_LEVELS.get(level, (_ui_logger.info, "INFO"))
        source = str(entry.get("source") or "Frontend").strip() or "Frontend"
        # Präfix-Felder stecken bereits in der Zeile, alles andere bleibt als JSON-Suffix.
        extra = {
            k: v
            for k, v in entry.items()
            if k not in ("level", "message", "source", "timestamp") and v not in (None, "")
        }
        text = f"{source}: {message}"
        if extra:
            text = f"{text} {json.dumps(extra, ensure_ascii=False)}"
        sink(text, extra={"ui_level": label})
        written += 1

    return {"written": written}


@router.get("/ui-log")
def get_ui_logs(tail: int = 200) -> Dict[str, Any]:
    """
    Liefert die letzten ``tail`` Zeilen der UI-Logs (``frontend/ui.log``) inkl.
    rotierter Dateien – für den Web-Fallback des Log-Viewers.
    """
    tail = max(1, min(int(tail), 5000))
    return {"content": read_log_tail("frontend", "ui.log", lines=tail), "lines": tail}


