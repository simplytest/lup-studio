from fastapi import APIRouter, Body, Depends, HTTPException
from typing import Dict, Any, Optional
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

from src.backend.api.auth_router import get_current_user
from src.backend.services.k6_service import K6Service
from src.backend.services.jmeter_service import JMeterService
from src.backend.config import config
from src.logging_setup import UiLogFormatter, get_component_logger, read_log_tail

router = APIRouter(prefix="/api/v1/system", tags=["System"])

# Dedicated logger for UI/frontend logs (web fallback without Desktop IPC).
_ui_logger = get_component_logger("frontend", "ui.log", formatter=UiLogFormatter())

_MAX_PROBE_RESPONSE_BYTES = 4096
_MAX_UI_LOG_BATCH = 50
_MAX_UI_LOG_MESSAGE_LEN = 4096
_MAX_UI_LOG_SOURCE_LEN = 64
_RUN_ID_VALID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
_CREDENTIAL_IN_TEXT_RE = re.compile(r"([a-zA-Z][a-zA-Z0-9+.-]*://)([^/\s:@]+(?::[^/\s@]*)?)@")


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Block HTTP redirects during internal infrastructure health probes."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise urllib.error.HTTPError(req.full_url, code, "Redirect blocked", headers, fp)


_NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirectHandler())


def _mask_embedded_credentials(text: str) -> str:
    """Redact user[:pass]@ credentials embedded in URLs or error strings."""
    return _CREDENTIAL_IN_TEXT_RE.sub(r"\1***@", text)


def _mask_url_credentials(raw_url: str) -> str:
    """Return a URL string with any embedded username/password removed."""
    try:
        parsed = urllib.parse.urlsplit(raw_url)
        if not parsed.hostname:
            return _mask_embedded_credentials(raw_url)
        host = parsed.hostname
        if ":" in host:
            host = f"[{host}]"
        netloc = f"{host}:{parsed.port}" if parsed.port else host
        return urllib.parse.urlunsplit((parsed.scheme, netloc, parsed.path, parsed.query, ""))
    except Exception:
        return _mask_embedded_credentials(raw_url)


def _strip_linebreaks(value: str) -> str:
    """Remove CR/LF control characters to prevent log line forging."""
    return value.replace("\r", " ").replace("\n", " ").strip()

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


def _probe_http_service(
    base_url: str,
    health_path: str,
    service_name: str,
    *,
    timeout: float = 1.0,
    expected_substring: Optional[str] = None,
) -> Dict[str, Any]:
    """Probe an HTTP health endpoint with a short timeout and normalized status dict."""
    cleaned_url = base_url.strip().rstrip("/")
    safe_url = _mask_url_credentials(cleaned_url)
    probe_url = f"{cleaned_url}{health_path}"
    status: Dict[str, Any] = {
        "connected": False,
        "latency_ms": 0.0,
        "target": f"{service_name} ({safe_url})",
        "url": safe_url,
        "error": None,
    }
    parsed = urllib.parse.urlsplit(cleaned_url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        status["error"] = "Unsupported URL scheme"
        return status
    try:
        t0 = time.monotonic()
        req = urllib.request.Request(probe_url, method="GET")
        with _NO_REDIRECT_OPENER.open(req, timeout=timeout) as response:
            body = response.read(_MAX_PROBE_RESPONSE_BYTES).decode("utf-8", errors="replace")
            elapsed_ms = round((time.monotonic() - t0) * 1000, 1)
            status["latency_ms"] = elapsed_ms
            if response.status != 200:
                status["error"] = f"HTTP {response.status}"
                return status
            if expected_substring and expected_substring.lower() not in body.lower():
                status["error"] = f"Unexpected response from {health_path}"
                return status
            status["connected"] = True
    except urllib.error.HTTPError as exc:
        status["error"] = _mask_embedded_credentials(f"HTTP {exc.code}: {exc.reason}")
    except Exception as exc:
        status["error"] = _mask_embedded_credentials(str(exc).split("\n")[0])
    return status


@router.get("/infrastructure-status")
def get_infrastructure_status() -> Dict[str, Any]:
    """
    Prüft die Erreichbarkeit von PostgreSQL, Redis, InfluxDB, Loki und Lasttest-Engines.
    """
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

    # Backwards-compatible Redis status object
    redis_status = redis_master if redis_master["connected"] else redis_prod

    # 4. Observability Checks (InfluxDB & Loki)
    influx_url = str(config.influx.get("url") or "http://localhost:8086")
    influxdb_status = _probe_http_service(influx_url, "/health", "InfluxDB", timeout=1.0)
    loki_status = _probe_http_service(
        config.loki_url,
        "/ready",
        "Loki",
        timeout=1.0,
        expected_substring="ready",
    )

    # 5. Engines
    k6_st = K6Service.get_status()
    jmeter_st = JMeterService.get_status()

    return {
        "postgres": pg_status,
        "redis": redis_status,
        "redis_master": redis_master,
        "redis_prod": redis_prod,
        "influxdb": influxdb_status,
        "loki": loki_status,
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
    """Accept frontend/UI log entries and write them to ``frontend/ui.log`` and Loki.

    Used as a web fallback when no Desktop IPC writer is available. Expects
    ``{"entries": [{"level": "info", "message": "...", ...}]}`` or a single
    entry object. Remains accessible pre-login with strict input validation.
    """
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload must be a JSON object")

    if "entries" in payload:
        raw_entries = payload["entries"]
        if not isinstance(raw_entries, list):
            raise HTTPException(status_code=400, detail="'entries' must be a list")
        entries = raw_entries[:_MAX_UI_LOG_BATCH]
    else:
        entries = [payload]

    written = 0
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        message = _strip_linebreaks(str(entry.get("message", "")))[:_MAX_UI_LOG_MESSAGE_LEN]
        if not message:
            continue
        level = str(entry.get("level", "info")).lower()
        sink, label = _UI_LOG_LEVELS.get(level, (_ui_logger.info, "INFO"))
        source = _strip_linebreaks(str(entry.get("source") or "Frontend"))[:_MAX_UI_LOG_SOURCE_LEN] or "Frontend"
        extra = {
            k: v
            for k, v in entry.items()
            if k not in ("level", "message", "source", "timestamp") and v not in (None, "")
        }
        text = f"{source}: {message}"
        if extra:
            encoded_extra = _strip_linebreaks(json.dumps(extra, ensure_ascii=False))[:_MAX_UI_LOG_MESSAGE_LEN]
            text = f"{text} {encoded_extra}"
        log_extra: Dict[str, Any] = {"ui_level": label, "source": source}
        raw_run_id = entry.get("run_id") or entry.get("runId")
        if raw_run_id not in (None, ""):
            candidate_run_id = str(raw_run_id).strip()
            if _RUN_ID_VALID_RE.fullmatch(candidate_run_id):
                log_extra["run_id"] = candidate_run_id
        sink(text, extra=log_extra)
        written += 1

    return {"written": written}


@router.get("/ui-log")
def get_ui_logs(
    tail: int = 200,
    current_user: Any = Depends(get_current_user),
) -> Dict[str, Any]:
    """Return the latest ``tail`` lines of UI logs (``frontend/ui.log``)."""
    _ = current_user
    tail = max(1, min(int(tail), 5000))
    return {"content": read_log_tail("frontend", "ui.log", lines=tail), "lines": tail}


