import os
import re
import json
import shutil
import asyncio
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncGenerator, Dict, Any, Optional, List

from src.backend.services.k6_service import K6Service


class ExecutionService:
    @staticmethod
    def sanitize_script_folder(script_name: str) -> str:
        """Erzeugt einen sauberen Ordnernamen für das Skript (z.B. scenario_k6 aus scenario_k6.js)."""
        stem = Path(script_name).stem
        clean = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in stem.strip())
        return clean or "script"

    @classmethod
    def get_testruns_dir(cls, project_disk_path: str, script_name: str) -> Path:
        """Ermittelt den Pfad: <project_disk_path>/testruns/<script_folder>"""
        folder_name = cls.sanitize_script_folder(script_name)
        return Path(project_disk_path) / "testruns" / folder_name

    @classmethod
    def clean_previous_testrun(cls, target_dir: Path) -> None:
        """
        Löscht alte Testrun-Ergebnisse für dieses Skript vollständig,
        damit immer nur die letzte, aktuelle Instanz vorgehalten wird.
        """
        if target_dir.exists():
            shutil.rmtree(target_dir, ignore_errors=True)
        target_dir.mkdir(parents=True, exist_ok=True)

    @classmethod
    def parse_http_debug_line(cls, line: str) -> Optional[Dict[str, Any]]:
        """
        Parst eine Logzeile von k6 mit --http-debug=full.
        Beispiel:
        time="2026-10-08T13:06:12+02:00" level=info msg="Request:\nGET /health HTTP/1.1..." request_id=...
        """
        if 'source=http-debug' not in line and 'msg="Request:' not in line and 'msg="Response:' not in line:
            return None

        # Request ID extrahieren
        req_id_match = re.search(r'request_id=([0-9a-fA-F-]+)', line)
        req_id = req_id_match.group(1) if req_id_match else "unknown"

        # Timestamp extrahieren
        time_match = re.search(r'time="([^"]+)"', line)
        time_str = time_match.group(1) if time_match else datetime.now(timezone.utc).isoformat()

        # Typ feststellen (Request oder Response)
        is_request = 'msg="Request:\\n' in line
        is_response = 'msg="Response:\\n' in line

        if not (is_request or is_response):
            return None

        # Message-Inhalt per schnellem String-Slicing extrahieren (ohne Regex-Backtracking bei großen Bodies)
        prefix = 'msg="Request:\\n' if is_request else 'msg="Response:\\n'
        start = line.find(prefix) + len(prefix)
        end_markers = ['" group=', '" iter=', '" request_id=', '" scenario=', '" source=']
        ends = [line.rfind(m, start) for m in end_markers if line.rfind(m, start) != -1]
        end = min(ends) if ends else len(line) - 1
        raw_content = line[start:end]

        # Newlines dekodieren
        content = raw_content.replace('\\n', '\n')

        parts = content.split('\n\n', 1)
        header_block = parts[0] if len(parts) > 0 else ""
        body = parts[1] if len(parts) > 1 else ""

        header_lines = header_block.split('\n')
        first_line = header_lines[0].strip() if header_lines else ""

        headers: Dict[str, str] = {}
        for hline in header_lines[1:]:
            if ': ' in hline:
                k, v = hline.split(': ', 1)
                headers[k.strip()] = v.strip()

        if is_request:
            # First line: METHOD PATH PROTO (z.B. GET /health HTTP/1.1)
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
            # First line: PROTO STATUS STATUS_TEXT (z.B. HTTP/1.1 200 OK)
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

    @classmethod
    async def run_k6_stream(
        cls,
        project_disk_path: str,
        script_name: str,
        script_content: str
    ) -> AsyncGenerator[str, None]:
        """
        Führt ein k6 Skript aus, streamt das Protokoll live via SSE und
        speichert die Ergebnisse im Projekt unter 'testruns/<script_name>/'.
        """
        k6_bin = K6Service.find_k6_binary()
        if not k6_bin:
            yield f"data: {json.dumps({'type': 'error', 'message': 'k6 binary nicht gefunden im App-Verzeichnis bin/k6'})}\n\n"
            return

        proj_path = Path(project_disk_path).resolve()
        if not proj_path.exists():
            yield f"data: {json.dumps({'type': 'error', 'message': f'Projektpfad existiert nicht: {proj_path}'})}\n\n"
            return

        # 1. Zielverzeichnis testruns/<script_folder> vorbereiten (nur letzte Instanz bleibt)
        testrun_dir = cls.get_testruns_dir(str(proj_path), script_name)
        cls.clean_previous_testrun(testrun_dir)

        # 2. Skript-Datei temporär für diesen Run schreiben
        run_script_path = testrun_dir / "run_script.js"
        run_script_path.write_text(script_content, encoding="utf-8")

        summary_export_path = testrun_dir / "summary_raw.json"

        yield f"data: {json.dumps({'type': 'start', 'script': script_name, 'testrun_dir': str(testrun_dir), 'timestamp': datetime.now(timezone.utc).isoformat()})}\n\n"

        cmd = [
            k6_bin,
            "run",
            "--vus", "1",
            "--iterations", "1",
            "--http-debug=full",
            f"--summary-export={summary_export_path}",
            str(run_script_path)
        ]

        full_logs: List[str] = []
        pending_requests: Dict[str, Dict[str, Any]] = {}
        completed_calls: List[Dict[str, Any]] = []
        call_counter = 0

        try:
            # k6 Prozess asynchron mit 32 MB Puffer-Limit starten
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                limit=32 * 1024 * 1024,
                cwd=str(proj_path),
                env={
                    **os.environ,
                    "K6_NO_USAGE_REPORT": "true",
                    "TERM": "xterm-256color"
                }
            )

            # Stdout & Stderr nebenläufig über eine gemeinsame Queue verarbeiten
            queue: asyncio.Queue = asyncio.Queue()

            async def stream_reader(stream, is_stderr: bool):
                try:
                    while True:
                        try:
                            line_bytes = await stream.readline()
                        except (ValueError, asyncio.LimitOverrunError):
                            # Fallback für riesige Zeilen: blockweise lesen
                            line_bytes = await stream.read(128 * 1024)

                        if not line_bytes:
                            break
                        line = line_bytes.decode("utf-8", errors="replace")
                        await queue.put((line, is_stderr))
                except Exception as e:
                    await queue.put((f"[READER ERROR] {e}\n", is_stderr))
                finally:
                    await queue.put((None, is_stderr))

            stdout_task = asyncio.create_task(stream_reader(process.stdout, False))
            stderr_task = asyncio.create_task(stream_reader(process.stderr, True))

            done_streams = 0
            while done_streams < 2:
                item = await queue.get()
                line, is_stderr = item
                if line is None:
                    done_streams += 1
                    continue

                full_logs.append(line)

                # Log an Frontend streamen (sehr große Response-Bodies für flüssige UI-Anzeige kürzen)
                display_text = line if len(line) <= 8000 else (line[:4000] + "\n... [Großer Body für Konsolen-Stream gekürzt] ...\n")
                yield_data = {"type": "log", "text": display_text, "is_stderr": is_stderr}
                yield f"data: {json.dumps(yield_data)}\n\n"

                # Traffic-Aufzeichnung parsen
                parsed = cls.parse_http_debug_line(line)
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

                        # Dauer approximieren falls Zeitstempel vorhanden
                        duration_ms = 0.0
                        try:
                            t_req = datetime.fromisoformat(req_data["timestamp"])
                            t_res = datetime.fromisoformat(parsed["timestamp"])
                            duration_ms = round((t_res - t_req).total_seconds() * 1000, 2)
                        except Exception:
                            pass

                        raw_resp_body = parsed.get("body", "")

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
                                "body": raw_resp_body
                            }
                        }
                        completed_calls.append(call_entry)

                        # Für SSE Payload: Body bei riesigen HTML-Seiten (> 150KB) schonend für DOM kürzen
                        if len(raw_resp_body) > 150000:
                            call_entry_sse = {
                                **call_entry,
                                "response": {
                                    **call_entry["response"],
                                    "body": raw_resp_body[:100000] + "\n\n... [Live-Vorschau gekürzt. Vollständig in testruns/traffic.json] ..."
                                }
                            }
                        else:
                            call_entry_sse = call_entry

                        # Call Event an Frontend senden
                        yield f"data: {json.dumps({'type': 'call', 'call': call_entry_sse})}\n\n"

            await stdout_task
            await stderr_task
            await process.wait()

            # 3. Summary & Ergebnisse strukturieren und speichern
            metrics_summary = cls._process_k6_summary(summary_export_path, completed_calls)

            # Dateien im Testrun-Ordner abspeichern:
            # 1. summary.json
            summary_file = testrun_dir / "summary.json"
            summary_content = {
                "script_name": script_name,
                "project_disk_path": str(proj_path),
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "exit_code": process.returncode,
                "total_calls": len(completed_calls),
                "metrics": metrics_summary
            }
            summary_file.write_text(json.dumps(summary_content, indent=2), encoding="utf-8")

            # 2. traffic.json (alle Calls mit Requests, Responses, Headern, Bodies)
            traffic_file = testrun_dir / "traffic.json"
            traffic_file.write_text(json.dumps(completed_calls, indent=2), encoding="utf-8")

            # 3. k6_console.log (vollständiges Konsolen-Log)
            log_file = testrun_dir / "k6_console.log"
            log_file.write_text("".join(full_logs), encoding="utf-8")

            # Temporäres raw summary bereinigen
            if summary_export_path.exists():
                summary_export_path.unlink()

            yield f"data: {json.dumps({'type': 'done', 'exit_code': process.returncode, 'summary': summary_content, 'testrun_dir': str(testrun_dir)})}\n\n"

        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'message': f'Laufzeitfehler: {str(e)}'})}\n\n"

    @classmethod
    def _process_k6_summary(cls, raw_summary_path: Path, completed_calls: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Extrahiert wichtige Zeiten wie TTFB, TTR, Duration etc. aus k6 summary."""
        result: Dict[str, Any] = {
            "http_req_duration": {},
            "ttfb": {},
            "ttr": {},
            "connecting": {},
            "tls_handshaking": {},
            "total_requests": len(completed_calls),
            "failed_requests": 0,
            "checks": {"passed": 0, "failed": 0}
        }

        if not raw_summary_path.exists():
            return result

        try:
            raw_data = json.loads(raw_summary_path.read_text(encoding="utf-8"))
            metrics = raw_data.get("metrics", {})

            def extract_stats(metric_name: str) -> Dict[str, Any]:
                m = metrics.get(metric_name, {})
                if not m:
                    return {}
                return {
                    "avg_ms": round(m.get("avg", 0), 2),
                    "min_ms": round(m.get("min", 0), 2),
                    "med_ms": round(m.get("med", 0), 2),
                    "max_ms": round(m.get("max", 0), 2),
                    "p90_ms": round(m.get("p(90)", 0), 2),
                    "p95_ms": round(m.get("p(95)", 0), 2),
                }

            result["http_req_duration"] = extract_stats("http_req_duration")
            result["ttfb"] = extract_stats("http_req_waiting")  # Time to First Byte
            result["ttr"] = extract_stats("http_req_receiving") # Time to Receive
            result["connecting"] = extract_stats("http_req_connecting")
            result["tls_handshaking"] = extract_stats("http_req_tls_handshaking")

            reqs = metrics.get("http_reqs", {})
            result["total_requests"] = reqs.get("count", len(completed_calls))

            failed = metrics.get("http_req_failed", {})
            result["failed_requests"] = failed.get("passes", 0)

            # Checks
            checks_metric = metrics.get("checks", {})
            result["checks"] = {
                "passed": checks_metric.get("passes", 0),
                "failed": checks_metric.get("fails", 0)
            }
        except Exception as e:
            print(f"[ExecutionService] Warnung beim Parsen der k6 Summary: {e}")

        return result

    @classmethod
    def get_latest_testrun(cls, project_disk_path: str, script_name: str) -> Optional[Dict[str, Any]]:
        """Gibt die gespeicherten Daten des letzten Testruns zurück."""
        testrun_dir = cls.get_testruns_dir(project_disk_path, script_name)
        if not testrun_dir.exists():
            return None

        summary_file = testrun_dir / "summary.json"
        traffic_file = testrun_dir / "traffic.json"

        summary = json.loads(summary_file.read_text(encoding="utf-8")) if summary_file.exists() else None
        traffic = json.loads(traffic_file.read_text(encoding="utf-8")) if traffic_file.exists() else []

        return {
            "testrun_dir": str(testrun_dir),
            "summary": summary,
            "traffic": traffic
        }
