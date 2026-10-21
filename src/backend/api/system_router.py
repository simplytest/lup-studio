from fastapi import APIRouter
from typing import Dict, Any

from src.backend.services.k6_service import K6Service
from src.backend.services.jmeter_service import JMeterService

router = APIRouter(prefix="/api/v1/system", tags=["System"])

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
    db_url = os.getenv("DATABASE_URL", "postgresql+psycopg2://luprunner:luprunner_secret@localhost:5434/luprunner")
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
        master_url = os.getenv("REDIS_MASTER_URL", "redis://localhost:6382/0")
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
        prod_url = os.getenv("REDIS_URL", "redis://localhost:6380/0")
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


