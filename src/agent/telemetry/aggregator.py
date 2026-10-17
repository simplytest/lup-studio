import time
import logging
from typing import Dict, Any, Optional
import httpx

from src.agent.config import AgentConfig

logger = logging.getLogger("luprunner.agent.telemetry")


class TelemetryAggregator:
    def __init__(self, run_id: str, central_influx_url: Optional[str] = None):
        self.run_id = run_id
        self.central_influx_url = central_influx_url or AgentConfig.CENTRAL_INFLUXDB_URL
        self.token = AgentConfig.CENTRAL_INFLUXDB_TOKEN
        self.org = AgentConfig.CENTRAL_INFLUXDB_ORG
        self.bucket = AgentConfig.CENTRAL_INFLUXDB_BUCKET
        self.is_active = False

    async def push_aggregated_metric(
        self,
        vus: int,
        rps: float,
        error_rate_pct: float,
        p95_latency_ms: float,
        avg_latency_ms: float
    ):
        """Sendet ein aggregiertes Metrik-Paket im Influx Line Protocol an die zentrale InfluxDB."""
        if not self.central_influx_url:
            return

        ts_ns = int(time.time() * 1_000_000_000)
        # Line Protocol: measurement,tag_set field_set timestamp
        line = (
            f"cluster_load_metrics,run_id={self.run_id},agent_id={AgentConfig.AGENT_ID} "
            f"active_vus={vus}i,rps={rps},error_rate={error_rate_pct},"
            f"p95_ms={p95_latency_ms},avg_ms={avg_latency_ms} {ts_ns}"
        )

        write_url = f"{self.central_influx_url}/api/v2/write?org={self.org}&bucket={self.bucket}&precision=ns"
        headers = {
            "Authorization": f"Token {self.token}",
            "Content-Type": "text/plain; charset=utf-8"
        }

        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                res = await client.post(write_url, content=line.encode("utf-8"), headers=headers)
                if res.status_code not in (200, 204):
                    logger.debug(f"Influx Push Antwort: {res.status_code} - {res.text}")
        except Exception as e:
            logger.debug(f"Konnte Live-Metriken nicht an zentrale InfluxDB senden: {e}")
