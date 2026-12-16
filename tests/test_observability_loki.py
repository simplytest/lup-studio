"""Unit and integration tests for unified Observability & Grafana Loki log correlation."""

import json
import logging
import subprocess
import uuid
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from src import loki_handler
from src.agent.config import AgentConfig
from src.agent import streaming as agent_streaming
from src.backend.api import system_router

_REPO_ROOT = Path(__file__).resolve().parents[1]


# ---------------------------------------------------------------------------
# 1. src/loki_handler.py
# ---------------------------------------------------------------------------


def test_resolve_loki_push_url_respects_env_toggles_and_schemes(monkeypatch):
    """Verify URL resolution, disable toggles, pytest auto-disable guard, and scheme validation."""
    monkeypatch.delenv("LUP_LOKI_DISABLED", raising=False)
    monkeypatch.delenv("LUP_LOKI_URL", raising=False)
    monkeypatch.delenv("LUP_LOKI_ENABLE_IN_TESTS", raising=False)

    # Under pytest, auto-disabled unless LUP_LOKI_ENABLE_IN_TESTS is truthy.
    monkeypatch.setenv("PYTEST_CURRENT_TEST", "tests/test_observability_loki.py::test_x")
    assert loki_handler.resolve_loki_push_url() is None

    # Explicitly enabling in tests restores the default push URL.
    monkeypatch.setenv("LUP_LOKI_ENABLE_IN_TESTS", "1")
    assert loki_handler.resolve_loki_push_url() == "http://127.0.0.1:3100/loki/api/v1/push"

    # Already-suffixed HTTPS URL is preserved without duplicating the push path.
    assert (
        loki_handler.resolve_loki_push_url("https://loki.internal:3100/loki/api/v1/push")
        == "https://loki.internal:3100/loki/api/v1/push"
    )

    # Explicit disable flags always win.
    for disabled_val in ("1", "true", "TRUE", "yes"):
        monkeypatch.setenv("LUP_LOKI_DISABLED", disabled_val)
        assert loki_handler.resolve_loki_push_url("http://127.0.0.1:3100") is None
    monkeypatch.delenv("LUP_LOKI_DISABLED", raising=False)

    # Non-HTTP(S) schemes are rejected.
    for invalid_url in ("file:///etc/passwd", "ftp://loki:3100", "javascript:alert(1)", "   "):
        assert loki_handler.resolve_loki_push_url(invalid_url) is None


def test_build_loki_payload_groups_streams_and_extracts_run_id():
    """Verify stream grouping by (app, component, level, env), ns timestamps, and run_id extraction."""
    rec_extra = logging.LogRecord(
        name="lup.backend.runs",
        level=logging.INFO,
        pathname=__file__,
        lineno=10,
        msg="Started scenario execution",
        args=(),
        exc_info=None,
    )
    rec_extra.created = 1_700_000_000.5
    rec_extra.source = "orchestrator"
    rec_extra.run_id = "run-extra-001"

    rec_regex = logging.LogRecord(
        name="lup.backend.runs",
        level=logging.INFO,
        pathname=__file__,
        lineno=20,
        msg="Finished worker sync run_id=run_regex_002 cleanly",
        args=(),
        exc_info=None,
    )
    rec_regex.created = 1_700_000_000.25

    rec_error = logging.LogRecord(
        name="lup.backend.runs",
        level=logging.ERROR,
        pathname=__file__,
        lineno=30,
        msg="Upstream failed run_id=run-err-003",
        args=(),
        exc_info=None,
    )
    rec_error.created = 1_700_000_001.0

    payload = loki_handler.build_loki_payload(
        [rec_extra, rec_regex, rec_error],
        component="backend",
        env="staging",
    )

    assert "streams" in payload
    assert len(payload["streams"]) == 2

    by_level = {s["stream"]["level"]: s for s in payload["streams"]}
    assert set(by_level.keys()) == {"INFO", "ERROR"}

    info_stream = by_level["INFO"]
    assert info_stream["stream"] == {
        "app": "luprunner",
        "component": "backend",
        "level": "INFO",
        "env": "staging",
    }
    # Values must be sorted chronologically by nanosecond timestamp.
    ts_0, line_0 = info_stream["values"][0]
    ts_1, line_1 = info_stream["values"][1]
    assert int(ts_0) < int(ts_1)
    assert len(ts_0) == 19  # epoch nanoseconds

    parsed_0 = json.loads(line_0)
    assert parsed_0["logger"] == "lup.backend.runs"
    assert parsed_0["run_id"] == "run_regex_002"
    assert "run_id=run_regex_002" in parsed_0["message"]

    parsed_1 = json.loads(line_1)
    assert parsed_1["source"] == "orchestrator"
    assert parsed_1["run_id"] == "run-extra-001"
    assert parsed_1["message"] == "Started scenario execution"

    err_parsed = json.loads(by_level["ERROR"]["values"][0][1])
    assert err_parsed["run_id"] == "run-err-003"


def test_attach_loki_handler_is_idempotent(monkeypatch):
    """Calling attach_loki_handler twice attaches only a single LokiBatchHandler instance."""
    monkeypatch.delenv("LUP_LOKI_DISABLED", raising=False)
    monkeypatch.setenv("LUP_LOKI_ENABLE_IN_TESTS", "1")

    test_logger = logging.getLogger(f"lup.test.loki.{uuid.uuid4().hex}")
    handler_a = None
    try:
        handler_a = loki_handler.attach_loki_handler(
            test_logger,
            component="backend",
            base_url="http://127.0.0.1:3100",
        )
        handler_b = loki_handler.attach_loki_handler(
            test_logger,
            component="backend",
            base_url="http://127.0.0.1:3100",
        )
        assert isinstance(handler_a, loki_handler.LokiBatchHandler)
        assert handler_b is handler_a
        loki_handlers = [h for h in test_logger.handlers if isinstance(h, loki_handler.LokiBatchHandler)]
        assert len(loki_handlers) == 1
    finally:
        for h in list(test_logger.handlers):
            test_logger.removeHandler(h)
            h.close()


# ---------------------------------------------------------------------------
# 2. src/agent/streaming.py & src/agent/config.py
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("line", "expected_level"),
    [
        ('time="2026-12-16T10:00:00Z" level=error msg="GoError: dial tcp timeout"', logging.ERROR),
        ("ERRO[0005] some thresholds have failed", logging.ERROR),
        ("2026-12-16 10:00:00 ERROR o.a.j.JMeter: Error in NonGUIDriver", logging.ERROR),
        ("summary +     50 in 00:00:05 = 10.0/s Avg: 120 Err: 3 (6.00%)", logging.ERROR),
        ('time="2026-12-16T10:00:00Z" level=warning msg="Request Failed: i/o timeout"', logging.WARNING),
        ("WARN[0002] connection refused on target", logging.WARNING),
        ('time="2026-12-16T10:00:00Z" level=info msg="Request:\\nGET /health HTTP/1.1" source=http-debug', None),
        ('time="2026-12-16T10:00:00Z" level=info msg="Response:\\nHTTP/1.1 200 OK" request_id=abc', None),
        ("running (00m05.0s), 10/10 VUs, 42 complete and 0 interrupted iterations", None),
        ("   ", None),
    ],
)
def test_classify_executor_line(line, expected_level):
    """Verify k6/JMeter error/warning classification and exclusion of http-debug/normal chatter."""
    assert agent_streaming.classify_executor_line(line) == expected_level


def test_executor_log_forwarder_throttling_cap_truncation_and_summary(monkeypatch):
    """Verify per-window throttle, per-run hard cap, 512-char truncation, and suppression summary."""
    emitted = []
    monkeypatch.setattr(
        agent_streaming,
        "log_run_lifecycle",
        lambda level, message, run_id, engine="k6": emitted.append((level, message, run_id, engine)),
    )

    fake_clock = [100.0]
    monkeypatch.setattr(agent_streaming.time, "monotonic", lambda: fake_clock[0])

    forwarder = agent_streaming.ExecutorLogForwarder(
        run_id="run-throttle-1",
        engine="k6",
        max_per_window=2,
        window_seconds=5.0,
        max_total=3,
        max_line_length=512,
    )

    # First line exceeds 512 chars and must be truncated to exactly 512 chars ending with '...'.
    long_error = "level=error msg=" + ("X" * 600)
    assert forwarder.inspect_line(long_error) is True
    assert len(emitted[0][1]) == 512
    assert emitted[0][1].endswith("...")

    # Second line fits in the same window; third is throttled by max_per_window=2.
    assert forwarder.inspect_line("level=error msg=second") is True
    assert forwarder.inspect_line("level=error msg=third_throttled") is False
    assert forwarder.suppressed_count == 1

    # Advance past the 5s window: fourth line allowed (reaches max_total=3); fifth capped by max_total.
    fake_clock[0] += 6.0
    assert forwarder.inspect_line("level=warning msg=fourth_ok") is True
    assert forwarder.inspect_line("level=error msg=fifth_over_cap") is False
    assert forwarder.forwarded_count == 3
    assert forwarder.suppressed_count == 2

    # flush_suppressed emits a single warning summary and resets suppressed_count.
    forwarder.flush_suppressed()
    assert forwarder.suppressed_count == 0
    assert emitted[-1][0] == logging.WARNING
    assert "Throttled 2 additional executor error/warning lines" in emitted[-1][1]
    assert emitted[-1][2] == "run-throttle-1"


def test_log_run_completed_once_deduplicates_per_run_id(monkeypatch):
    """Verify log_run_completed_once logs only once per run_id until explicitly reset."""
    emitted = []
    monkeypatch.setattr(
        agent_streaming,
        "log_run_lifecycle",
        lambda level, message, run_id, engine="k6": emitted.append((level, message, run_id, engine)),
    )

    run_id = f"run-once-{uuid.uuid4().hex[:8]}"
    agent_streaming.reset_run_completion_marker(run_id)
    try:
        agent_streaming.log_run_completed_once(run_id, "k6", exit_code=0, total_calls=12, script_name="smoke.js")
        agent_streaming.log_run_completed_once(run_id, "k6", exit_code=0, total_calls=12, script_name="smoke.js")
        assert len(emitted) == 1
        assert emitted[0][0] == logging.INFO
        assert "exit_code=0" in emitted[0][1]
        assert "script=smoke.js" in emitted[0][1]
    finally:
        agent_streaming.reset_run_completion_marker(run_id)


def test_agent_config_exposes_default_loki_url():
    """Verify AgentConfig.LOKI_URL is defined with an HTTP(S) default."""
    assert isinstance(AgentConfig.LOKI_URL, str)
    assert AgentConfig.LOKI_URL.startswith(("http://", "https://"))


# ---------------------------------------------------------------------------
# 3. electron/log-manager.js (via Node subprocess)
# ---------------------------------------------------------------------------


def test_electron_log_manager_build_loki_push_payload():
    """Verify electron/log-manager.js builds valid Loki /loki/api/v1/push streams with run_id and extras."""
    log_manager_path = str(_REPO_ROOT / "electron" / "log-manager.js")
    script = f"""
const {{ buildLokiPushPayload }} = require({json.dumps(log_manager_path)});
const payload = buildLokiPushPayload(
  [
    {{
      component: 'frontend',
      filename: 'ui.log',
      level: 'error',
      message: 'Failed to launch run',
      source: 'Controller',
      timestampMs: 1700000002000,
      extra: {{ run_id: 'run-ui-99', status: 502 }}
    }},
    {{
      component: 'frontend',
      filename: 'ui.log',
      level: 'error',
      message: 'Earlier error',
      source: 'Controller',
      timestampMs: 1700000001000,
      run_id: 'run-ui-98'
    }}
  ],
  {{ env: 'prod' }}
);
process.stdout.write(JSON.stringify(payload));
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False)
    assert res.returncode == 0, res.stderr

    payload = json.loads(res.stdout)
    assert len(payload["streams"]) == 1
    stream = payload["streams"][0]
    assert stream["stream"] == {
        "app": "luprunner",
        "component": "frontend",
        "level": "error",
        "env": "prod",
    }
    assert len(stream["values"]) == 2
    assert stream["values"][0][0] == "1700000001000000000"
    assert stream["values"][1][0] == "1700000002000000000"

    first_line = json.loads(stream["values"][0][1])
    second_line = json.loads(stream["values"][1][1])
    assert first_line["run_id"] == "run-ui-98"
    assert second_line["run_id"] == "run-ui-99"
    assert second_line["status"] == 502
    assert second_line["source"] == "Controller"


# ---------------------------------------------------------------------------
# 4. Backend API (src/backend/api/system_router.py)
# ---------------------------------------------------------------------------


def test_infrastructure_status_returns_influxdb_and_loki_probes(backend_client, monkeypatch):
    """Verify GET /api/v1/system/infrastructure-status includes mocked InfluxDB and Loki probe objects."""
    probed = []

    def fake_probe(base_url, health_path, service_name, **kwargs):
        probed.append((service_name, health_path))
        return {
            "connected": True,
            "latency_ms": 4.2,
            "target": f"{service_name} ({base_url})",
            "url": base_url,
            "error": None,
        }

    fake_redis = MagicMock()
    fake_redis.ping.return_value = True

    monkeypatch.setattr(system_router, "_probe_http_service", fake_probe)
    monkeypatch.setattr("redis.from_url", lambda *a, **kw: fake_redis)
    monkeypatch.setattr(system_router.K6Service, "get_status", lambda: {"installed": True, "version": "k6 v0.50"})
    monkeypatch.setattr(system_router.JMeterService, "get_status", lambda: {"installed": False, "version": None})

    res = backend_client.get("/api/v1/system/infrastructure-status")
    assert res.status_code == 200, res.text
    data = res.json()

    for key in ("postgres", "redis", "influxdb", "loki", "k6", "jmeter"):
        assert key in data

    for obs_key in ("influxdb", "loki"):
        obj = data[obs_key]
        assert set(obj.keys()) >= {"connected", "latency_ms", "target", "url", "error"}
        assert obj["connected"] is True
        assert obj["error"] is None

    assert ("InfluxDB", "/health") in probed
    assert ("Loki", "/ready") in probed


def test_ui_log_endpoint_forwards_source_and_run_id_to_logger_extra(backend_client):
    """Verify POST /api/v1/system/ui-log forwards source and run_id into _ui_logger LogRecord extras."""
    captured_records = []

    class _CaptureHandler(logging.Handler):
        def emit(self, record):
            captured_records.append(record)

    capture = _CaptureHandler()
    system_router._ui_logger.addHandler(capture)
    try:
        res = backend_client.post(
            "/api/v1/system/ui-log",
            json={
                "entries": [
                    {
                        "level": "warning",
                        "source": "FlowStudio",
                        "message": "High latency warning",
                        "run_id": "run-ui-corr-77",
                    }
                ]
            },
        )
        assert res.status_code == 200, res.text
        assert res.json() == {"written": 1}
        assert len(captured_records) == 1
        rec = captured_records[0]
        assert getattr(rec, "source", None) == "FlowStudio"
        assert getattr(rec, "run_id", None) == "run-ui-corr-77"
        assert "High latency warning" in rec.getMessage()
    finally:
        system_router._ui_logger.removeHandler(capture)


# ---------------------------------------------------------------------------
# 5. Docker & Grafana Provisioning Config Sanity
# ---------------------------------------------------------------------------


def test_grafana_correlation_dashboard_and_docker_compose_provisioning():
    """Verify Grafana correlation dashboard JSON and docker-compose observability service wiring."""
    dashboard_path = (
        _REPO_ROOT / "docker" / "grafana" / "provisioning" / "dashboards" / "luprunner-correlation.json"
    )
    assert dashboard_path.is_file()
    dashboard = json.loads(dashboard_path.read_text(encoding="utf-8"))
    assert dashboard.get("uid") == "luprunner-correlation"

    raw_dashboard = json.dumps(dashboard)
    assert "luprunner-influxdb" in raw_dashboard
    assert "luprunner-loki" in raw_dashboard

    compose_text = (_REPO_ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert "luprunner-influxdb:" in compose_text
    assert '"127.0.0.1:8086:8086"' in compose_text
    assert "luprunner-loki:" in compose_text
    assert '"127.0.0.1:3100:3100"' in compose_text
    assert '"127.0.0.1:3001:3000"' in compose_text
    assert "./docker/grafana/provisioning:/etc/grafana/provisioning:ro" in compose_text
