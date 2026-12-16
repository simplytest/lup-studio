"""
streaming.py – SSE-Streaming & HTTP-Debug-Parsing für den lokalen Agenten.

Portiert die Logik aus dem Backend (execution_service.py), damit lokale
1-VU-Validierungsläufe direkt über den Agenten laufen (ohne Backend).

Der Stream-Generator tailt die executor.log des Laufs, parst k6s
--http-debug=full Ausgabe in Request/Response-Paare und emitiert
strukturierte SSE-Events im gleichen Format wie das Backend:
  start, log, call, done, error
"""
import re
import json
import time
import asyncio
import logging
import threading
import collections
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncGenerator, Dict, Any, Optional

from src.logging_setup import get_component_logger

# Rate-limiting defaults protecting Loki from high-VU executor error floods.
EXECUTOR_LOG_WINDOW_SECONDS = 5.0
EXECUTOR_LOG_MAX_PER_WINDOW = 20
EXECUTOR_LOG_MAX_PER_RUN = 200
EXECUTOR_LOG_MAX_LINE_LENGTH = 512

_EXECUTOR_ERROR_RE = re.compile(
    r"(?:"
    r"level=error\b|"
    r"\bERRO\[|"
    r"\b(?:ERROR|FATAL)\b|"
    r"\b(?:GoError|TypeError|ReferenceError|SyntaxError|OutOfMemoryError)\b|"
    r"\b(?:Exception|Traceback|panic:)|"
    r"some thresholds have failed|"
    r"thresholds? on metrics? .*?(?:crossed|failed)|"
    r"Error in NonGUIDriver|"
    r"Assertion failure|"
    r"Err:\s+[1-9]\d*|"
    r"✗"
    r")",
    re.IGNORECASE,
)

_EXECUTOR_WARN_RE = re.compile(
    r"(?:"
    r"level=warning\b|"
    r"\bWARN\[|"
    r"\bWARN(?:ING)?\b|"
    r"\b(?:threshold|i/o timeout|connection refused|dial tcp|context deadline exceeded)\b"
    r")",
    re.IGNORECASE,
)

_completed_runs_lock = threading.Lock()
_completed_run_ids: collections.deque[str] = collections.deque(maxlen=256)


def _get_executor_logger() -> logging.Logger:
    """Returns the shared executor component logger (file + Loki when enabled)."""
    return get_component_logger("executor", "executor.log")


def reset_run_completion_marker(run_id: str) -> None:
    """Clears a prior completion marker so a restarted run_id logs completion again."""
    with _completed_runs_lock:
        try:
            _completed_run_ids.remove(run_id)
        except ValueError:
            pass


def log_run_lifecycle(level: int, message: str, run_id: str, engine: str = "k6") -> None:
    """Logs a run lifecycle event correlated by run_id and engine; fails silently."""
    try:
        _get_executor_logger().log(
            level,
            message,
            extra={"run_id": str(run_id), "source": str(engine or "k6").lower()},
        )
    except Exception:
        pass


def log_run_completed_once(
    run_id: str,
    engine: str,
    exit_code: int,
    total_calls: Optional[int] = None,
    script_name: Optional[str] = None,
) -> None:
    """Logs run completion with exit code once per run_id across stream and status polling."""
    if not run_id:
        return
    with _completed_runs_lock:
        if run_id in _completed_run_ids:
            return
        _completed_run_ids.append(run_id)

    details = [f"exit_code={exit_code}"]
    if script_name:
        details.append(f"script={script_name}")
    if total_calls is not None:
        details.append(f"total_calls={total_calls}")
    level = logging.INFO if exit_code == 0 else logging.ERROR
    log_run_lifecycle(level, f"Run completed ({', '.join(details)})", run_id=run_id, engine=engine)


def classify_executor_line(line: str) -> Optional[int]:
    """Classifies important k6/JMeter error, warning, or threshold lines for Loki shipping."""
    stripped = line.strip()
    if not stripped:
        return None
    # Skip high-volume HTTP debug request/response dumps.
    if 'source=http-debug' in stripped or 'msg="Request:\\n' in stripped or 'msg="Response:\\n' in stripped:
        return None
    if _EXECUTOR_ERROR_RE.search(stripped):
        return logging.ERROR
    if _EXECUTOR_WARN_RE.search(stripped):
        return logging.WARNING
    return None


class ExecutorLogForwarder:
    """Throttled, bounded forwarder shipping key executor stderr/error/threshold lines to Loki."""

    def __init__(
        self,
        run_id: str,
        engine: str = "k6",
        max_per_window: int = EXECUTOR_LOG_MAX_PER_WINDOW,
        window_seconds: float = EXECUTOR_LOG_WINDOW_SECONDS,
        max_total: int = EXECUTOR_LOG_MAX_PER_RUN,
        max_line_length: int = EXECUTOR_LOG_MAX_LINE_LENGTH,
    ) -> None:
        self.run_id = str(run_id)
        self.engine = str(engine or "k6").lower()
        self.max_per_window = max_per_window
        self.window_seconds = window_seconds
        self.max_total = max_total
        self.max_line_length = max_line_length
        self._window_start = time.monotonic()
        self._window_count = 0
        self.forwarded_count = 0
        self.suppressed_count = 0

    def inspect_line(self, line: str) -> bool:
        """Inspects one executor output line and forwards it if important and within bounds."""
        level = classify_executor_line(line)
        if level is None:
            return False

        now = time.monotonic()
        if now - self._window_start >= self.window_seconds:
            self._window_start = now
            self._window_count = 0

        if self.forwarded_count >= self.max_total or self._window_count >= self.max_per_window:
            self.suppressed_count += 1
            return False

        compact = line.strip()
        if len(compact) > self.max_line_length:
            compact = compact[: self.max_line_length - 3] + "..."

        self._window_count += 1
        self.forwarded_count += 1
        log_run_lifecycle(level, compact, run_id=self.run_id, engine=self.engine)
        return True

    def flush_suppressed(self) -> None:
        """Emits a single summary notice if excess error/warning lines were throttled."""
        if self.suppressed_count <= 0:
            return
        suppressed = self.suppressed_count
        self.suppressed_count = 0
        log_run_lifecycle(
            logging.WARNING,
            f"Throttled {suppressed} additional executor error/warning lines for this run",
            run_id=self.run_id,
            engine=self.engine,
        )


def parse_http_debug_line(line: str) -> Optional[Dict[str, Any]]:
    """
    Parst eine Logzeile von k6 mit --http-debug=full.
    Beispiel:
    time="2026-10-08T13:06:12+02:00" level=info msg="Request:\\nGET /health HTTP/1.1..." request_id=...
    """
    if 'source=http-debug' not in line and 'msg="Request:' not in line and 'msg="Response:' not in line:
        return None

    req_id_match = re.search(r'request_id=([0-9a-fA-F-]+)', line)
    req_id = req_id_match.group(1) if req_id_match else "unknown"

    time_match = re.search(r'time="([^"]+)"', line)
    time_str = time_match.group(1) if time_match else datetime.now(timezone.utc).isoformat()

    is_request = 'msg="Request:\\n' in line
    is_response = 'msg="Response:\\n' in line

    if not (is_request or is_response):
        return None

    prefix = 'msg="Request:\\n' if is_request else 'msg="Response:\\n'
    start = line.find(prefix) + len(prefix)
    end_markers = ['" group=', '" iter=', '" request_id=', '" scenario=', '" source=', '" agent_id=', '" run_id=']
    ends = [line.rfind(m, start) for m in end_markers if line.rfind(m, start) != -1]
    end = min(ends) if ends else len(line) - 1
    raw_content = line[start:end]

    content = raw_content.replace('\\"', '"').replace('\\n', '\n').replace('\\t', '\t').replace('\\r', '\r')

    parts = content.split('\n\n', 1)
    header_block = parts[0] if len(parts) > 0 else ""
    body = parts[1] if len(parts) > 1 else ""

    header_lines = header_block.split('\n')
    first_line = header_lines[0].strip() if header_lines else ""

    headers: Dict[str, str] = {}
    for hline in header_lines[1:]:
        if ': ' in hline:
            k, v = hline.split(': ', 1)
            key = k.strip()
            val = v.strip()
            if key in headers:
                headers[key] = f"{headers[key]}\n{val}"
            else:
                headers[key] = val

    if is_request:
        fparts = first_line.split(' ', 2)
        method = fparts[0] if len(fparts) > 0 else "GET"
        path = fparts[1] if len(fparts) > 1 else "/"
        proto = fparts[2] if len(fparts) > 2 else "HTTP/1.1"
        host = headers.get("Host", "")
        url = f"http://{host}{path}" if host and not path.startswith("http") else path
        return {
            "kind": "request",
            "request_id": req_id,
            "timestamp": time_str,
            "method": method,
            "url": url,
            "proto": proto,
            "headers": headers,
            "body": body.strip()
        }
    else:
        fparts = first_line.split(' ', 2)
        proto = fparts[0] if len(fparts) > 0 else "HTTP/1.1"
        status_code = 0
        status_text = ""
        if len(fparts) > 1:
            try:
                status_code = int(fparts[1])
            except ValueError:
                status_code = 0
        if len(fparts) > 2:
            status_text = fparts[2]
        return {
            "kind": "response",
            "request_id": req_id,
            "timestamp": time_str,
            "proto": proto,
            "status": status_code,
            "status_text": status_text,
            "headers": headers,
            "body": body.strip()
        }


async def stream_run(
    run_dir: Path,
    script_name: str,
    is_running_cb,
    poll_interval: float = 0.3,
    run_id: Optional[str] = None,
    engine: str = "k6",
) -> AsyncGenerator[str, None]:
    """
    Tailed die executor.log eines Laufs und emitiert SSE-Events.
    Parst k6 --http-debug=full Ausgabe in Request/Response-Paare.
    """
    log_file = run_dir / "logs" / "executor.log"
    summary_file = run_dir / "results" / "summary.json"
    effective_run_id = str(run_id or run_dir.name)
    forwarder = ExecutorLogForwarder(run_id=effective_run_id, engine=engine)

    pending_requests: Dict[str, Dict[str, Any]] = {}
    call_counter = 0
    completed_calls = []

    yield f"data: {json.dumps({'type': 'start', 'script': script_name, 'testrun_dir': str(run_dir), 'timestamp': datetime.now(timezone.utc).isoformat()})}\n\n"

    offset = 0
    max_wait = 600  # Maximal 10 Minuten auf neue Zeilen warten
    waited = 0
    exit_code = 0

    while True:
        if log_file.exists():
            with open(log_file, "r", encoding="utf-8", errors="replace") as f:
                f.seek(offset)
                new_lines = f.readlines()
                offset = f.tell()

            for line in new_lines:
                # Forward important error/warning/threshold lines with run_id correlation.
                forwarder.inspect_line(line)

                # Log-Event (Konsolen-Ausgabe)
                display_text = line if len(line) <= 8000 else (line[:4000] + "\n... [Großer Body für Konsolen-Stream gekürzt] ...\n")
                yield f"data: {json.dumps({'type': 'log', 'text': display_text, 'is_stderr': False})}\n\n"

                # HTTP-Debug parsen
                parsed = parse_http_debug_line(line)
                if parsed:
                    req_id = parsed["request_id"]
                    if parsed["kind"] == "request":
                        pending_requests[req_id] = parsed
                    elif parsed["kind"] == "response":
                        call_counter += 1
                        req_data = pending_requests.pop(req_id, {
                            "method": "UNKNOWN",
                            "url": "",
                            "headers": {},
                            "body": "",
                            "timestamp": parsed["timestamp"]
                        })
                        duration_ms = 0.0
                        try:
                            t_req = datetime.fromisoformat(req_data["timestamp"])
                            t_res = datetime.fromisoformat(parsed["timestamp"])
                            duration_ms = round((t_res - t_req).total_seconds() * 1000, 2)
                        except Exception:
                            pass

                        call_entry = {
                            "call_index": call_counter,
                            "request_id": req_id,
                            "duration_ms": duration_ms,
                            "request": {
                                "method": req_data.get("method"),
                                "url": req_data.get("url"),
                                "proto": req_data.get("proto", "HTTP/1.1"),
                                "headers": req_data.get("headers", {}),
                                "body": req_data.get("body", "")
                            },
                            "response": {
                                "status": parsed.get("status"),
                                "status_text": parsed.get("status_text"),
                                "proto": parsed.get("proto", "HTTP/1.1"),
                                "headers": parsed.get("headers", {}),
                                "body": parsed.get("body", "")
                            }
                        }
                        completed_calls.append(call_entry)
                        yield f"data: {json.dumps({'type': 'call', 'call': call_entry})}\n\n"

        # Prüfen, ob der Prozess noch läuft (None = läuft, int = Exit-Code)
        result = is_running_cb()
        if result is not None:
            exit_code = result if isinstance(result, int) else 0
            # Letzte Zeilen nachholen
            if log_file.exists():
                with open(log_file, "r", encoding="utf-8", errors="replace") as f:
                    f.seek(offset)
                    remaining = f.readlines()
                for line in remaining:
                    forwarder.inspect_line(line)
                    display_text = line if len(line) <= 8000 else (line[:4000] + "\n... [gekürzt] ...\n")
                    yield f"data: {json.dumps({'type': 'log', 'text': display_text, 'is_stderr': False})}\n\n"
            break

        await asyncio.sleep(poll_interval)
        waited += poll_interval
        if waited > max_wait:
            forwarder.flush_suppressed()
            log_run_lifecycle(
                logging.WARNING,
                "Executor stream timed out after 10 minutes",
                run_id=effective_run_id,
                engine=engine,
            )
            yield f"data: {json.dumps({'type': 'error', 'message': 'Stream-Timeout (10min)'})}\n\n"
            return

    forwarder.flush_suppressed()
    log_run_completed_once(
        run_id=effective_run_id,
        engine=engine,
        exit_code=exit_code,
        total_calls=len(completed_calls),
        script_name=script_name,
    )

    # Summary laden & done-Event
    summary = None
    if summary_file.exists():
        try:
            summary = json.loads(summary_file.read_text(encoding="utf-8"))
        except Exception:
            summary = None

    done_payload = {
        "type": "done",
        "exit_code": exit_code,
        "summary": {
            "script_name": script_name,
            "metrics": summary,
            "total_calls": len(completed_calls)
        },
        "testrun_dir": str(run_dir)
    }
    yield f"data: {json.dumps(done_payload)}\n\n"
