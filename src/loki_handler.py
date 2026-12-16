"""Non-blocking batched log shipping handler for Grafana Loki.

Uses only Python standard library modules so backend, agent, and utility
processes can ship structured JSON logs to Loki without adding dependencies
or blocking application threads when Loki is unavailable.
"""

from __future__ import annotations

import json
import logging
import os
import queue
import re
import threading
import time
import traceback
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union

DEFAULT_LOKI_URL = "http://127.0.0.1:3100"
LOKI_PUSH_PATH = "/loki/api/v1/push"
DEFAULT_QUEUE_SIZE = 2000
DEFAULT_BATCH_SIZE = 50
DEFAULT_FLUSH_INTERVAL_SEC = 1.0
DEFAULT_HTTP_TIMEOUT_SEC = 1.5
MAX_MESSAGE_LENGTH = 16384
MAX_RESPONSE_BYTES = 4096
MAX_LABEL_LENGTH = 64

_TRUTHY_VALUES = frozenset({"1", "true", "yes"})
_RUN_ID_PATTERN = re.compile(r"run_id=([A-Za-z0-9_-]+)")
_INVALID_LABEL_CHARS = re.compile(r"[^a-z0-9_-]+")
_BEARER_SECRET_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9._~+/=-]+", re.IGNORECASE)
_URL_CREDENTIALS_RE = re.compile(r"([a-zA-Z][a-zA-Z0-9+.-]*://)([^/\s:@]+):([^/\s@]+)@")
_SENSITIVE_PARAM_RE = re.compile(
    r"((?:^|[?&;,\s])(?:password|pwd|token|api_key)=)([^\s&;,\"']+)",
    re.IGNORECASE,
)

LokiEntry = Tuple[Dict[str, str], int, str]


def _is_truthy(value: Optional[str]) -> bool:
    """Return True if an environment string represents a truthy toggle."""
    return bool(value and value.strip().lower() in _TRUTHY_VALUES)


def resolve_loki_push_url(base_url: Optional[str] = None) -> Optional[str]:
    """Resolve the Loki push endpoint URL, or None when shipping is disabled."""
    if _is_truthy(os.getenv("LUP_LOKI_DISABLED")):
        return None
    if os.getenv("PYTEST_CURRENT_TEST") and not _is_truthy(os.getenv("LUP_LOKI_ENABLE_IN_TESTS")):
        return None

    raw = base_url if base_url is not None else os.getenv("LUP_LOKI_URL", DEFAULT_LOKI_URL)
    cleaned = raw.strip().rstrip("/")
    if not cleaned:
        return None
    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    if cleaned.endswith(LOKI_PUSH_PATH):
        return cleaned
    return f"{cleaned}{LOKI_PUSH_PATH}"


def _sanitize_label(value: Optional[str], default: str = "") -> str:
    """Restrict Loki stream label values to [a-z0-9_-]{1,64} for bounded cardinality."""
    if not value:
        return default
    cleaned = _INVALID_LABEL_CHARS.sub("_", str(value).strip().lower()).strip("_")
    cleaned = cleaned[:MAX_LABEL_LENGTH]
    return cleaned or default


def _redact_secrets(text: str) -> str:
    """Mask bearer tokens, embedded URL credentials, and sensitive query/DSN values."""
    redacted = _BEARER_SECRET_RE.sub(r"\1[REDACTED]", text)
    redacted = _URL_CREDENTIALS_RE.sub(r"\1***:***@", redacted)
    redacted = _SENSITIVE_PARAM_RE.sub(r"\1[REDACTED]", redacted)
    return redacted


def _extract_run_id(record: logging.LogRecord, message: str) -> Optional[str]:
    """Extract a correlation run_id from record attributes or log text."""
    explicit = getattr(record, "run_id", None)
    if explicit not in (None, ""):
        return str(explicit).strip()
    match = _RUN_ID_PATTERN.search(message)
    return match.group(1) if match else None


def _format_record_message(record: logging.LogRecord) -> str:
    """Render the log message including optional formatted exception details."""
    message = record.getMessage()
    if record.exc_info:
        exc_text = "".join(traceback.format_exception(*record.exc_info)).rstrip()
        if exc_text:
            message = f"{message}\n{exc_text}"
    return message


def format_log_record(
    record: logging.LogRecord,
    *,
    component: str = "backend",
    env: Optional[str] = None,
    agent_id: Optional[str] = None,
) -> LokiEntry:
    """Convert a Python LogRecord into a (labels, timestamp_ns, json_line) entry."""
    resolved_component = _sanitize_label(component, default="unknown")
    resolved_env = _sanitize_label(
        env if env is not None else os.getenv("LUP_ENV", "dev"),
        default="dev",
    )
    raw_agent = agent_id if agent_id is not None else os.getenv("LUP_AGENT_ID")
    resolved_agent = _sanitize_label(raw_agent, default="")
    level_label = (record.levelname or "INFO").upper()

    labels: Dict[str, str] = {
        "app": "luprunner",
        "component": resolved_component,
        "level": level_label,
        "env": resolved_env,
    }
    if resolved_agent:
        labels["agent_id"] = resolved_agent

    message = _redact_secrets(_format_record_message(record))
    if len(message) > MAX_MESSAGE_LENGTH:
        suffix = "... [truncated]"
        message = f"{message[:MAX_MESSAGE_LENGTH - len(suffix)]}{suffix}"

    payload_line: Dict[str, Any] = {
        "message": message,
        "logger": record.name,
    }
    source = getattr(record, "source", None)
    if source not in (None, ""):
        payload_line["source"] = str(source).strip()

    run_id = _extract_run_id(record, message)
    if run_id:
        payload_line["run_id"] = run_id

    ts_ns = int(record.created * 1_000_000_000)
    encoded_line = json.dumps(payload_line, ensure_ascii=False, separators=(",", ":"))
    return labels, ts_ns, encoded_line


def _normalize_entry(
    item: Union[logging.LogRecord, LokiEntry],
    *,
    component: str,
    env: Optional[str],
    agent_id: Optional[str],
) -> LokiEntry:
    """Accept either raw LogRecord objects or pre-formatted LokiEntry tuples."""
    if isinstance(item, logging.LogRecord):
        return format_log_record(item, component=component, env=env, agent_id=agent_id)
    labels, ts_ns, line = item
    return dict(labels), int(ts_ns), str(line)


def build_loki_payload(
    records: Sequence[Union[logging.LogRecord, LokiEntry]],
    *,
    component: str = "backend",
    env: Optional[str] = None,
    agent_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Build a deterministic Loki ``/loki/api/v1/push`` JSON payload from records."""
    grouped: Dict[Tuple[Tuple[str, str], ...], Tuple[Dict[str, str], List[Tuple[int, str]]]] = {}

    for item in records:
        labels, ts_ns, line = _normalize_entry(
            item,
            component=component,
            env=env,
            agent_id=agent_id,
        )
        stream_key = tuple(sorted(labels.items()))
        if stream_key not in grouped:
            grouped[stream_key] = (labels, [])
        grouped[stream_key][1].append((ts_ns, line))

    streams: List[Dict[str, Any]] = []
    for _, (labels, values) in grouped.items():
        values.sort(key=lambda pair: pair[0])
        streams.append(
            {
                "stream": labels,
                "values": [[str(ts_ns), line] for ts_ns, line in values],
            }
        )
    return {"streams": streams}


class LokiBatchHandler(logging.Handler):
    """Non-blocking, fail-silent logging handler that batches entries to Loki."""

    def __init__(
        self,
        component: str,
        push_url: str,
        *,
        level: int = logging.NOTSET,
        env: Optional[str] = None,
        agent_id: Optional[str] = None,
        max_queue_size: int = DEFAULT_QUEUE_SIZE,
        batch_size: int = DEFAULT_BATCH_SIZE,
        flush_interval: float = DEFAULT_FLUSH_INTERVAL_SEC,
        http_timeout: float = DEFAULT_HTTP_TIMEOUT_SEC,
    ) -> None:
        super().__init__(level=level)
        self.component = component
        self.push_url = push_url
        self._env = env
        self._agent_id = agent_id
        self._batch_size = max(1, int(batch_size))
        self._flush_interval = max(0.05, float(flush_interval))
        self._http_timeout = max(0.1, float(http_timeout))
        self._queue: queue.Queue[LokiEntry] = queue.Queue(maxsize=max_queue_size)
        self._stop_event = threading.Event()
        self._worker = threading.Thread(
            target=self._run_worker,
            name=f"loki-shipper-{component}",
            daemon=True,
        )
        self._worker.start()

    def emit(self, record: logging.LogRecord) -> None:
        """Queue a formatted log record without blocking or raising."""
        if self._stop_event.is_set():
            return
        try:
            entry = format_log_record(
                record,
                component=self.component,
                env=self._env,
                agent_id=self._agent_id,
            )
            self._queue.put_nowait(entry)
        except Exception:
            # Fail-silent by design: never block or trigger recursive logging.
            return

    def _drain_batch(self, first_item: Optional[LokiEntry]) -> List[LokiEntry]:
        """Collect up to ``_batch_size`` queued entries within ``_flush_interval``."""
        batch: List[LokiEntry] = []
        if first_item is not None:
            batch.append(first_item)

        deadline = time.monotonic() + self._flush_interval
        while len(batch) < self._batch_size:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            try:
                batch.append(self._queue.get(timeout=min(remaining, 0.2)))
            except queue.Empty:
                if self._stop_event.is_set():
                    break
        return batch

    def _push_batch(self, batch: Sequence[LokiEntry]) -> None:
        """Send a single batch to Loki over HTTP, swallowing all failures."""
        if not batch:
            return
        try:
            payload = build_loki_payload(batch, component=self.component)
            body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            req = urllib.request.Request(
                self.push_url,
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=self._http_timeout) as response:
                response.read(MAX_RESPONSE_BYTES)
        except Exception:
            return

    def _run_worker(self) -> None:
        """Background daemon loop draining the queue and flushing batches."""
        while not self._stop_event.is_set():
            try:
                first_item = self._queue.get(timeout=self._flush_interval)
            except queue.Empty:
                continue
            batch = self._drain_batch(first_item)
            self._push_batch(batch)

        # Best-effort final drain on shutdown.
        final_batch: List[LokiEntry] = []
        while len(final_batch) < self._batch_size:
            try:
                final_batch.append(self._queue.get_nowait())
            except queue.Empty:
                break
        if final_batch:
            self._push_batch(final_batch)

    def close(self) -> None:
        """Signal the background thread to stop and release handler resources."""
        try:
            self._stop_event.set()
            if self._worker.is_alive() and threading.current_thread() is not self._worker:
                self._worker.join(timeout=0.5)
        except Exception:
            pass
        finally:
            super().close()


def attach_loki_handler(
    logger: logging.Logger,
    component: str,
    *,
    base_url: Optional[str] = None,
    level: int = logging.NOTSET,
) -> Optional[LokiBatchHandler]:
    """Attach a LokiBatchHandler to ``logger`` idempotently if Loki is enabled."""
    push_url = resolve_loki_push_url(base_url)
    if not push_url:
        return None

    for existing in logger.handlers:
        if (
            isinstance(existing, LokiBatchHandler)
            and existing.component == component
            and existing.push_url == push_url
        ):
            return existing

    handler = LokiBatchHandler(component=component, push_url=push_url, level=level)
    logger.addHandler(handler)
    return handler
