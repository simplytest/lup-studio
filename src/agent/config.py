import os
import uuid
import socket
from pathlib import Path


class AgentConfig:
    # Controller Verbindung
    CONTROLLER_HOST: str = os.getenv("LUP_CONTROLLER_HOST", "127.0.0.1")
    CONTROLLER_PORT: int = int(os.getenv("LUP_CONTROLLER_PORT", "9100"))
    CONTROLLER_URL: str = os.getenv("LUP_CONTROLLER_URL", f"http://{CONTROLLER_HOST}:{CONTROLLER_PORT}")
    CLUSTER_LISTENER_PORT: int = int(os.getenv("LUP_CLUSTER_LISTENER_PORT", "9110"))

    # Eigene Agenten-Identität
    HOSTNAME: str = socket.gethostname()
    AGENT_ID: str = os.getenv("LUP_AGENT_ID", f"agent-{HOSTNAME}")
    AGENT_PORT: int = int(os.getenv("LUP_AGENT_PORT", "9115"))
    AGENT_IP: str = os.getenv("LUP_AGENT_IP", "127.0.0.1")
    AGENT_TYPE: str = os.getenv("LUP_AGENT_TYPE", "docker_linux")  # docker_linux, linux_vm, windows
    CONTROL_TOKEN: str = os.getenv("LUP_AGENT_CONTROL_TOKEN", "")

    # Intervalle & Timeouts
    HEARTBEAT_INTERVAL_SECONDS: int = int(os.getenv("LUP_HEARTBEAT_INTERVAL", "5"))

    # Pfade
    BASE_DIR: Path = Path(os.getenv("LUP_AGENT_BASE_DIR", "/var/luprunner"))
    RUNS_DIR: Path = BASE_DIR / "runs"

    # Telemetry, InfluxDB & Loki
    LOCAL_INFLUXDB_URL: str = os.getenv("LUP_LOCAL_INFLUXDB_URL", "http://127.0.0.1:8086")
    CENTRAL_INFLUXDB_URL: str = os.getenv("LUP_CENTRAL_INFLUXDB_URL", "http://luprunner-influxdb:8086")
    CENTRAL_INFLUXDB_TOKEN: str = os.getenv("LUP_CENTRAL_INFLUXDB_TOKEN", "luprunner_super_secret_influx_token")
    CENTRAL_INFLUXDB_ORG: str = os.getenv("LUP_CENTRAL_INFLUXDB_ORG", "luprunner")
    CENTRAL_INFLUXDB_BUCKET: str = os.getenv("LUP_CENTRAL_INFLUXDB_BUCKET", "k6_metrics")
    LOKI_URL: str = os.getenv("LUP_LOKI_URL", "http://127.0.0.1:3100")

    # Redis Testdaten-Anbindung
    MASTER_REDIS_URL: str = os.getenv("LUP_MASTER_REDIS_URL", "redis://luprunner-redis:6379/0")

    @classmethod
    def ensure_directories(cls):
        cls.BASE_DIR.mkdir(parents=True, exist_ok=True)
        cls.RUNS_DIR.mkdir(parents=True, exist_ok=True)
