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
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncGenerator, Dict, Any, Optional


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
    poll_interval: float = 0.3
) -> AsyncGenerator[str, None]:
    """
    Tailed die executor.log eines Laufs und emitiert SSE-Events.
    Parst k6 --http-debug=full Ausgabe in Request/Response-Paare.
    """
    log_file = run_dir / "logs" / "executor.log"
    summary_file = run_dir / "results" / "summary.json"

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
                    display_text = line if len(line) <= 8000 else (line[:4000] + "\n... [gekürzt] ...\n")
                    yield f"data: {json.dumps({'type': 'log', 'text': display_text, 'is_stderr': False})}\n\n"
            break

        await asyncio.sleep(poll_interval)
        waited += poll_interval
        if waited > max_wait:
            yield f"data: {json.dumps({'type': 'error', 'message': 'Stream-Timeout (10min)'})}\n\n"
            return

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
