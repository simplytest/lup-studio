import os
import re
import json
import shutil
import asyncio
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncGenerator, Dict, Any, Optional, List

import csv
import xml.etree.ElementTree as ET
from src.backend.services.k6_service import K6Service
from src.backend.services.jmeter_service import JMeterService
from src.backend.config import config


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

        # Logrus/Go String-Escapes dekodieren (\", \n, \t, \r)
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

    active_processes: Dict[str, asyncio.subprocess.Process] = {}

    @classmethod
    def stop_run(cls, run_id: str) -> bool:
        """Beendet einen laufenden k6-Prozess sofort."""
        proc = cls.active_processes.get(str(run_id))
        if proc and proc.returncode is None:
            try:
                proc.terminate()
                return True
            except Exception:
                try:
                    proc.kill()
                    return True
                except Exception:
                    pass
    @classmethod
    def _ensure_tdm_libraries(cls, proj_path: Path, testrun_dir: Path):
        """
        Stellt sicher, dass die TDM Client Bibliotheken (k6 JS und JMeter Groovy)
        sowohl im lib-Verzeichnis des Projekts als auch im aktuellen Testrun-Ordner bereitstehen.
        """
        try:
            shared_dir = Path(__file__).resolve().parents[2] / "shared"
            tdm_js = shared_dir / "tdm.js"
            tdm_groovy = shared_dir / "TdmClient.groovy"
            tdm_pkg_groovy = shared_dir / "luprunner" / "tdm" / "TdmClient.groovy"

            for base_dir in [proj_path, testrun_dir]:
                lib_dir = base_dir / "lib"
                lib_dir.mkdir(parents=True, exist_ok=True)
                pkg_dir = lib_dir / "luprunner" / "tdm"
                pkg_dir.mkdir(parents=True, exist_ok=True)

                if tdm_js.exists():
                    shutil.copy2(tdm_js, lib_dir / "tdm.js")
                if tdm_groovy.exists():
                    shutil.copy2(tdm_groovy, lib_dir / "TdmClient.groovy")
                if tdm_pkg_groovy.exists():
                    shutil.copy2(tdm_pkg_groovy, pkg_dir / "TdmClient.groovy")
                elif tdm_groovy.exists():
                    shutil.copy2(tdm_groovy, pkg_dir / "TdmClient.groovy")
        except Exception:
            pass

    @classmethod
    async def run_k6_stream(
        cls,
        project_disk_path: str,
        script_name: str,
        script_content: str,
        run_id: Optional[str] = None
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
        cls._ensure_tdm_libraries(proj_path, testrun_dir)

        # 2. Skript-Datei temporär für diesen Run schreiben
        run_script_path = testrun_dir / "run_script.js"
        prepared_script = cls._prepare_script_with_group_thresholds(script_content)
        run_script_path.write_text(prepared_script, encoding="utf-8")

        summary_export_path = testrun_dir / "summary_raw.json"

        # TDM Pre-Flight Replikation für dieses Skript
        try:
            from src.backend.services.testdata_service import TestdataService
            replicated = TestdataService.preflight_replicate_for_script(script_name, script_content)
            if replicated:
                joined_pools = ", ".join(replicated)
                yield f"data: {json.dumps({'type': 'stdout', 'line': f'[TDM] Pre-Flight: {len(replicated)} Testdaten-Pool(s) auf Prod-Redis synchronisiert: {joined_pools}'})}\n\n"
        except Exception:
            pass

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
        run_key = str(run_id) if run_id else f"{str(proj_path)}:{script_name}"
        process: Optional[asyncio.subprocess.Process] = None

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
            cls.active_processes[run_key] = process

            # Stdout & Stderr nebenläufig über eine gemeinsame Queue verarbeiten
            queue: asyncio.Queue = asyncio.Queue()

            async def stream_reader(stream, is_stderr: bool):
                remainder = ""
                try:
                    while True:
                        chunk = await stream.read(64 * 1024)
                        if not chunk:
                            if remainder:
                                await queue.put((remainder, is_stderr))
                            break
                        text = remainder + chunk.decode("utf-8", errors="replace")
                        lines = text.split("\n")
                        remainder = lines.pop()
                        for l in lines:
                            await queue.put((l + "\n", is_stderr))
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

                        # Für SSE Payload: Nur extrem große Payloads (> 5MB) schonend für DOM kürzen
                        if len(raw_resp_body) > 5_000_000:
                            call_entry_sse = {
                                **call_entry,
                                "response": {
                                    **call_entry["response"],
                                    "body": raw_resp_body[:2_000_000] + "\n\n... [Live-Vorschau gekürzt (> 2MB). Vollständig in testruns/traffic.json] ..."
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
            metrics_summary = cls._process_k6_summary(summary_export_path, completed_calls, script_content)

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
        finally:
            cls.active_processes.pop(run_key, None)
            if process and process.returncode is None:
                try:
                    process.terminate()
                    await asyncio.sleep(0.1)
                    if process.returncode is None:
                        process.kill()
                except Exception:
                    pass

    @classmethod
    def _prepare_script_with_group_thresholds(cls, script_content: str) -> str:
        """
        Analysiert das Skript auf k6 group(...) Aufrufe und injiziert Schwellenwerte,
        damit k6 sowohl in der Konsole als auch in summary.json die Dauer jeder Gruppe
        (Transaktion / Schritt) exakt berechnet und ausgibt.
        """
        # 0. Accept-Encoding auf identity setzen, damit Webserver fuer 1-VU Debug echten Klartext statt binaeren GZIP-Stream liefern
        script_content = re.sub(
            r"""(['"]accept-encoding['"]\s*:\s*['"])([^'"]+)(['"])""",
            r"\g<1>identity\g<3>",
            script_content,
            flags=re.IGNORECASE
        )

        found_groups = re.findall(r"""group\s*\(\s*['"`](.*?)['"`]""", script_content)
        unique_groups = list(dict.fromkeys(found_groups))
        if not unique_groups:
            return script_content

        threshold_entries = [
            "    if (!options.thresholds['group_duration']) options.thresholds['group_duration'] = ['avg >= 0'];"
        ]
        for g in unique_groups:
            safe_name = g.replace('\\', '\\\\').replace("'", "\\'")
            threshold_entries.append(
                f"    if (!options.thresholds['group_duration{{group:::{safe_name}}}']) options.thresholds['group_duration{{group:::{safe_name}}}'] = ['avg >= 0'];"
            )

        thresholds_code = "\n".join(threshold_entries)
        has_options = bool(re.search(r'\bexport\s+(const|let|var)\s+options\b', script_content) or re.search(r'\b(const|let|var)\s+options\b', script_content))

        if has_options:
            injection = f"""
// [luprunner] Automatische Metrikerfassung fuer k6 Groups & Transaktionen:
try {{
  if (typeof options === 'object' && options !== null) {{
    options.thresholds = options.thresholds || {{}};
{thresholds_code}
  }}
}} catch (e) {{}}
"""
            return script_content + "\n" + injection
        else:
            raw_thresholds_obj = {"group_duration": ["avg >= 0"]}
            for g in unique_groups:
                raw_thresholds_obj[f"group_duration{{group:::{g}}}"] = ["avg >= 0"]
            injection = f"""
export const options = {{
  thresholds: {json.dumps(raw_thresholds_obj, indent=4)}
}};
"""
            return injection + "\n" + script_content

    @classmethod
    def _process_k6_summary(cls, raw_summary_path: Path, completed_calls: List[Dict[str, Any]], script_content: Optional[str] = None) -> Dict[str, Any]:
        """Extrahiert wichtige Zeiten wie TTFB, TTR, Duration, Group Duration etc. aus k6 summary."""
        result: Dict[str, Any] = {
            "http_req_duration": {},
            "group_duration": {},
            "groups": [],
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
            result["group_duration"] = extract_stats("group_duration")
            result["ttfb"] = extract_stats("http_req_waiting")  # Time to First Byte
            result["ttr"] = extract_stats("http_req_receiving") # Time to Receive
            result["connecting"] = extract_stats("http_req_connecting")
            result["tls_handshaking"] = extract_stats("http_req_tls_handshaking")

            # Einzelne k6 groups / Transaktionszeiten extrahieren
            groups_map = {}
            for metric_name, m_val in metrics.items():
                if metric_name.startswith("group_duration{group:::"):
                    raw_name = metric_name[len("group_duration{group:::"):-1]
                    groups_map[raw_name] = {
                        "name": raw_name,
                        "avg_ms": round(m_val.get("avg", 0), 2),
                        "min_ms": round(m_val.get("min", 0), 2),
                        "med_ms": round(m_val.get("med", 0), 2),
                        "max_ms": round(m_val.get("max", 0), 2),
                        "p90_ms": round(m_val.get("p(90)", 0), 2),
                        "p95_ms": round(m_val.get("p(95)", 0), 2),
                    }

            # Gruppen chronologisch nach Vorkommen im Skript oder natürlicher Nummerierung sortieren
            def get_group_sort_key(g):
                name = g["name"]
                if script_content:
                    idx = script_content.find(f"'{name}'")
                    if idx == -1:
                        idx = script_content.find(f'"{name}"')
                    if idx == -1:
                        idx = script_content.find(f'`{name}`')
                    if idx != -1:
                        return (0, idx)
                parts = [int(p) if p.isdigit() else p.lower() for p in re.split(r'(\d+)', name)]
                return (1, parts)

            result["groups"] = sorted(groups_map.values(), key=get_group_sort_key)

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

    @staticmethod
    def _compute_stats(values: List[float]) -> Dict[str, float]:
        if not values:
            return {"avg_ms": 0.0, "min_ms": 0.0, "med_ms": 0.0, "max_ms": 0.0, "p90_ms": 0.0, "p95_ms": 0.0}
        s = sorted(values)
        n = len(s)
        avg = sum(s) / n
        def p(pct: float) -> float:
            if n == 1:
                return s[0]
            idx = int(round((pct / 100.0) * (n - 1)))
            return s[min(max(idx, 0), n - 1)]
        return {
            "avg_ms": round(avg, 2),
            "min_ms": round(s[0], 2),
            "med_ms": round(p(50), 2),
            "max_ms": round(s[-1], 2),
            "p90_ms": round(p(90), 2),
            "p95_ms": round(p(95), 2),
        }

    @classmethod
    def _extract_jmeter_request_body(cls, sampler_data: str) -> str:
        if not sampler_data:
            return ""
        for marker in ("POST data:\n", "POST data:\r\n", "Upload Data:\n", "Upload Data:\r\n", "Body Data:\n", "Body Data:\r\n"):
            if marker in sampler_data:
                part = sampler_data.split(marker, 1)[1]
                for end_marker in ("\nCookie Data:", "\r\nCookie Data:", "\n[no cookies]", "\r\n[no cookies]", "\nCookie:", "\r\nCookie:"):
                    if end_marker in part:
                        part = part.split(end_marker, 1)[0]
                return part.strip()
        return ""

    @classmethod
    def _parse_headers_text(cls, headers_text: str) -> tuple[str, Dict[str, str]]:
        headers: Dict[str, str] = {}
        proto = "HTTP/1.1"
        if not headers_text:
            return proto, headers
        lines = headers_text.splitlines()
        for idx, line in enumerate(lines):
            line_str = line.strip()
            if idx == 0 and line_str.startswith("HTTP/"):
                parts = line_str.split(" ", 2)
                proto = parts[0]
                continue
            if ":" in line_str:
                k, v = line_str.split(":", 1)
                k_clean = k.strip()
                v_clean = v.strip()
                if k_clean in headers:
                    headers[k_clean] += f"\n{v_clean}"
                else:
                    headers[k_clean] = v_clean
        return proto, headers

    @classmethod
    def _parse_sample_element(
        cls,
        elem: ET.Element,
        call_idx: int
    ) -> Dict[str, Any]:
        label = (elem.get("lb") or f"Sampler_{call_idx}").strip()
        try:
            elapsed = float(elem.get("t", 0))
        except (ValueError, TypeError):
            elapsed = 0.0
        try:
            latency = float(elem.get("lt", 0))
        except (ValueError, TypeError):
            latency = 0.0
        try:
            connect = float(elem.get("ct", 0))
        except (ValueError, TypeError):
            connect = 0.0

        success_str = str(elem.get("s", "true")).strip().lower()
        success = success_str in ("true", "1", "yes")

        resp_code_raw = elem.get("rc", "200")
        try:
            resp_code = int(resp_code_raw)
        except (ValueError, TypeError):
            resp_code = 200 if success else 0

        resp_msg = elem.get("rm", "OK" if success else "Error")

        # URL
        url_elem = elem.find("java.net.URL")
        url = url_elem.text.strip() if (url_elem is not None and url_elem.text) else ""
        if url.lower() in ("null", "none"):
            url = ""

        # Sampler data
        sampler_elem = elem.find("samplerData")
        sampler_data = sampler_elem.text if (sampler_elem is not None and sampler_elem.text) else ""

        # Method
        method = ""
        method_elem = elem.find("method")
        if method_elem is not None and method_elem.text:
            method = method_elem.text.strip().upper()
        if not method and sampler_data:
            first_line = sampler_data.split("\n")[0].strip()
            tokens = first_line.split()
            if tokens and tokens[0].upper() in ("GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"):
                method = tokens[0].upper()
                if not url and len(tokens) > 1 and tokens[1].startswith("http"):
                    url = tokens[1]

        if not method:
            method = "GET" if (url or elem.tag == "httpSample") else "CALL"
        if not url:
            url = label or "/"

        # Request Headers
        req_h_elem = elem.find("requestHeader")
        req_h_text = req_h_elem.text if (req_h_elem is not None and req_h_elem.text) else ""
        req_proto, req_headers = cls._parse_headers_text(req_h_text)

        # Request Body
        req_body = cls._extract_jmeter_request_body(sampler_data)
        if not req_body and method in ("POST", "PUT", "PATCH") and sampler_data:
            lines = sampler_data.splitlines()
            if len(lines) > 1:
                req_body = "\n".join(lines[1:]).strip()

        # Response Headers
        res_h_elem = elem.find("responseHeader")
        res_h_text = res_h_elem.text if (res_h_elem is not None and res_h_elem.text) else ""
        res_proto, res_headers = cls._parse_headers_text(res_h_text)

        # Response Body
        res_d_elem = elem.find("responseData")
        res_body = res_d_elem.text if (res_d_elem is not None and res_d_elem.text) else ""

        if not res_body and not success:
            for ass in elem.findall("assertionResult"):
                fail_msg = ass.find("failureMessage")
                if fail_msg is not None and fail_msg.text:
                    res_body = fail_msg.text.strip()
                    break
        if not res_body and not success:
            res_body = resp_msg

        return {
            "call_index": call_idx,
            "request_id": f"jmeter-{call_idx}",
            "duration_ms": elapsed,
            "latency_ms": latency,
            "connect_ms": connect,
            "success": success,
            "label": label,
            "request": {
                "method": method,
                "url": url,
                "label": label,
                "proto": req_proto or "HTTP/1.1",
                "headers": req_headers,
                "body": req_body
            },
            "response": {
                "status": resp_code,
                "status_text": resp_msg,
                "proto": res_proto or "HTTP/1.1",
                "headers": res_headers,
                "body": res_body
            }
        }

    @classmethod
    def _process_jmeter_results(cls, results_jtl_path: Path) -> tuple[List[Dict[str, Any]], Dict[str, Any]]:
        completed_calls: List[Dict[str, Any]] = []
        result_metrics: Dict[str, Any] = {
            "http_req_duration": {},
            "group_duration": {},
            "groups": [],
            "ttfb": {},
            "ttr": {},
            "connecting": {},
            "tls_handshaking": {},
            "total_requests": 0,
            "failed_requests": 0,
            "checks": {"passed": 0, "failed": 0}
        }
        if not results_jtl_path.exists():
            return completed_calls, result_metrics

        try:
            content = results_jtl_path.read_text(encoding="utf-8", errors="replace").strip()
            if not content:
                return completed_calls, result_metrics

            durations: List[float] = []
            latencies: List[float] = []
            connect_times: List[float] = []
            ttrs: List[float] = []
            groups_map: Dict[str, List[float]] = {}
            failed_count = 0

            # 1. XML-Format erkennen & parsen
            if content.startswith("<"):
                try:
                    root = ET.fromstring(content)
                    leaf_nodes: List[tuple[ET.Element, Optional[str]]] = []

                    def collect_elements(node: ET.Element, current_group: Optional[str] = None):
                        children = [c for c in node if c.tag in ("httpSample", "sample")]
                        node_label = (node.get("lb") or "").strip()

                        if children:
                            # Composite Node (z.B. Transaction Controller) -> Group erfassen
                            tx_name = node_label or current_group or "Transaction"
                            try:
                                tx_elapsed = float(node.get("t", 0))
                            except (ValueError, TypeError):
                                tx_elapsed = 0.0
                            if tx_name not in groups_map:
                                groups_map[tx_name] = []
                            groups_map[tx_name].append(tx_elapsed)

                            for child in children:
                                collect_elements(child, current_group=tx_name)
                        else:
                            # Einzelner Leaf-Sampler
                            # Ignoriere leere Transaction-Controller ohne Kinder und ohne URL
                            is_empty_tx = (
                                node.tag == "sample" and
                                node.find("java.net.URL") is None and
                                node.find("samplerData") is None and
                                "transaction" in (node.get("rm") or "").lower()
                            )
                            if not is_empty_tx:
                                leaf_nodes.append((node, current_group))

                    for child in root:
                        if child.tag in ("httpSample", "sample"):
                            collect_elements(child, current_group=None)

                    # Leaf nodes in Calls & Metriken umwandeln
                    for node, group_name in leaf_nodes:
                        call_obj = cls._parse_sample_element(node, len(completed_calls) + 1)
                        completed_calls.append(call_obj)

                        durations.append(call_obj["duration_ms"])
                        latencies.append(call_obj["latency_ms"])
                        connect_times.append(call_obj["connect_ms"])
                        ttrs.append(max(0.0, call_obj["duration_ms"] - call_obj["latency_ms"]))

                        if not call_obj["success"]:
                            failed_count += 1

                        # Falls kein übergeordneter Transaction Controller existiert, Sampler-Label als Gruppe nutzen
                        g_label = group_name or call_obj["label"]
                        if not group_name:
                            if g_label not in groups_map:
                                groups_map[g_label] = []
                            groups_map[g_label].append(call_obj["duration_ms"])

                    # Assertions zählen
                    assertion_passed = 0
                    assertion_failed = 0
                    for node, _ in leaf_nodes:
                        for ass in node.findall("assertionResult"):
                            fail = ass.find("failure")
                            err = ass.find("error")
                            is_fail = (fail is not None and fail.text == "true") or (err is not None and err.text == "true")
                            if is_fail:
                                assertion_failed += 1
                            else:
                                assertion_passed += 1

                    if assertion_passed + assertion_failed > 0:
                        result_metrics["checks"] = {
                            "passed": assertion_passed,
                            "failed": assertion_failed
                        }
                    else:
                        result_metrics["checks"] = {
                            "passed": len(durations) - failed_count,
                            "failed": failed_count
                        }

                except Exception as xml_err:
                    print(f"[ExecutionService] Fehler beim Parsen des JMeter XML: {xml_err}")

            # 2. CSV-Fallback
            if not completed_calls and not content.startswith("<"):
                first_line = content.split("\n", 1)[0]
                delimiter = "\t" if "\t" in first_line else ","
                reader = csv.DictReader(content.splitlines(), delimiter=delimiter)

                idx = 0
                for row in reader:
                    label = (row.get("label") or f"Sampler_{idx + 1}").strip()
                    try:
                        elapsed = float(row.get("elapsed", 0))
                    except (ValueError, TypeError):
                        elapsed = 0.0
                    try:
                        latency = float(row.get("Latency", 0))
                    except (ValueError, TypeError):
                        latency = 0.0
                    try:
                        connect = float(row.get("Connect", 0))
                    except (ValueError, TypeError):
                        connect = 0.0

                    resp_msg = row.get("responseMessage", "OK")
                    raw_url = (row.get("URL") or "").strip()

                    # Transaction Controller in CSV überspringen (nicht als HTTP-Call werten)
                    if (not raw_url or raw_url.lower() in ("null", "none")) and "transaction" in resp_msg.lower():
                        if label not in groups_map:
                            groups_map[label] = []
                        groups_map[label].append(elapsed)
                        continue

                    idx += 1
                    durations.append(elapsed)
                    latencies.append(latency)
                    connect_times.append(connect)
                    ttrs.append(max(0.0, elapsed - latency))

                    if label not in groups_map:
                        groups_map[label] = []
                    groups_map[label].append(elapsed)

                    success_str = str(row.get("success", "true")).strip().lower()
                    success = success_str in ("true", "1", "yes")
                    if not success:
                        failed_count += 1

                    resp_code_raw = row.get("responseCode", "200")
                    try:
                        resp_code = int(resp_code_raw)
                    except (ValueError, TypeError):
                        resp_code = 0 if not success else 200

                    url = raw_url if (raw_url and raw_url.lower() not in ("null", "none")) else label
                    failure_msg = row.get("failureMessage", "") or ""

                    completed_calls.append({
                        "call_index": idx,
                        "request_id": f"jmeter-{idx}",
                        "duration_ms": elapsed,
                        "request": {
                            "method": "GET" if url != label else "CALL",
                            "url": url,
                            "label": label,
                            "proto": "HTTP/1.1",
                            "headers": {},
                            "body": ""
                        },
                        "response": {
                            "status": resp_code,
                            "status_text": resp_msg,
                            "headers": {},
                            "body": failure_msg if failure_msg else ""
                        }
                    })

                result_metrics["checks"] = {
                    "passed": len(durations) - failed_count,
                    "failed": failed_count
                }

            result_metrics["http_req_duration"] = cls._compute_stats(durations)
            result_metrics["ttfb"] = cls._compute_stats(latencies)
            result_metrics["ttr"] = cls._compute_stats(ttrs)
            result_metrics["connecting"] = cls._compute_stats(connect_times)
            result_metrics["total_requests"] = len(durations)
            result_metrics["failed_requests"] = failed_count

            groups_list = []
            for g_name, g_durs in groups_map.items():
                g_stats = cls._compute_stats(g_durs)
                groups_list.append({
                    "name": g_name,
                    **g_stats
                })
            result_metrics["groups"] = groups_list
            if durations:
                all_group_durs = [d for durs in groups_map.values() for d in durs]
                result_metrics["group_duration"] = cls._compute_stats(all_group_durs if all_group_durs else durations)

        except Exception as e:
            print(f"[ExecutionService] Fehler beim Parsen von JTL: {e}")

        return completed_calls, result_metrics

    @classmethod
    async def run_jmeter_stream(
        cls,
        project_disk_path: str,
        script_name: str,
        script_content: str,
        run_id: Optional[str] = None
    ) -> AsyncGenerator[str, None]:
        """
        Führt einen Apache JMeter Testplan (.jmx) aus, streamt das Protokoll live via SSE und
        speichert die Ergebnisse im Projekt unter 'testruns/<script_name>/'.
        """
        jmeter_bin = JMeterService.find_jmeter_binary()
        if not jmeter_bin:
            yield f"data: {json.dumps({'type': 'error', 'message': 'Apache JMeter binary nicht gefunden. Bitte installieren Sie JMeter (z.B. per brew install jmeter oder JMETER_HOME setzen).'})}\n\n"
            return

        proj_path = Path(project_disk_path).resolve()
        if not proj_path.exists():
            yield f"data: {json.dumps({'type': 'error', 'message': f'Projektpfad existiert nicht: {proj_path}'})}\n\n"
            return

        # 1. Zielverzeichnis vorbereiten
        testrun_dir = cls.get_testruns_dir(str(proj_path), script_name)
        cls.clean_previous_testrun(testrun_dir)
        cls._ensure_tdm_libraries(proj_path, testrun_dir)

        # 2. .jmx Skript temporär in den Testrun-Ordner schreiben
        run_script_path = testrun_dir / "run_script.jmx"
        run_script_path.write_text(script_content, encoding="utf-8")

        results_jtl_path = testrun_dir / "results.jtl"
        jmeter_log_path = testrun_dir / "jmeter.log"

        # TDM Pre-Flight Replikation für dieses Skript
        try:
            from src.backend.services.testdata_service import TestdataService
            replicated = TestdataService.preflight_replicate_for_script(script_name, script_content)
            if replicated:
                joined_pools = ", ".join(replicated)
                yield f"data: {json.dumps({'type': 'stdout', 'line': f'[TDM] Pre-Flight: {len(replicated)} Testdaten-Pool(s) auf Prod-Redis synchronisiert: {joined_pools}'})}\n\n"
        except Exception:
            pass

        yield f"data: {json.dumps({'type': 'start', 'script': script_name, 'testrun_dir': str(testrun_dir), 'timestamp': datetime.now(timezone.utc).isoformat()})}\n\n"

        shared_dir = Path(__file__).resolve().parents[2] / "shared"
        cp_dirs = [
            str(shared_dir),
            str(proj_path / "lib"),
            str(proj_path),
            str(testrun_dir / "lib"),
            str(testrun_dir)
        ]
        cp_arg = ":".join(cp_dirs)
        redis_url = os.environ.get("LUP_REDIS_URL", config.redis_url)
        redis_host = os.environ.get("LUP_REDIS_HOST", "localhost")
        redis_port = os.environ.get("LUP_REDIS_PORT", "6380")

        cmd = [
            jmeter_bin,
            "-n",
            "-t", str(run_script_path),
            "-l", str(results_jtl_path),
            "-j", str(jmeter_log_path),
            f"-Juser.classpath={cp_arg}",
            f"-Jgroovy.classpath={cp_arg}",
            f"-JLUP_REDIS_URL={redis_url}",
            f"-JLUP_REDIS_HOST={redis_host}",
            f"-JLUP_REDIS_PORT={redis_port}",
            "-Jjmeter.save.saveservice.output_format=xml",
            "-Jjmeter.save.saveservice.response_data=true",
            "-Jjmeter.save.saveservice.samplerData=true",
            "-Jjmeter.save.saveservice.requestHeaders=true",
            "-Jjmeter.save.saveservice.responseHeaders=true",
            "-Jjmeter.save.saveservice.url=true",
            "-Jjmeter.save.saveservice.response_code=true",
            "-Jjmeter.save.saveservice.response_message=true",
            "-Jjmeter.save.saveservice.successful=true",
            "-Jjmeter.save.saveservice.thread_name=true",
            "-Jjmeter.save.saveservice.time=true",
            "-Jjmeter.save.saveservice.latency=true",
            "-Jjmeter.save.saveservice.connect_time=true",
            "-Jjmeter.save.saveservice.subresults=true",
            "-Jjmeter.save.saveservice.assertions=true",
            "-Jjmeter.save.saveservice.bytes=true",
        ]

        full_logs: List[str] = []
        run_key = str(run_id) if run_id else f"{str(proj_path)}:{script_name}"
        process: Optional[asyncio.subprocess.Process] = None

        try:
            process = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                limit=32 * 1024 * 1024,
                cwd=str(proj_path),
                env={
                    **os.environ,
                    "JVM_ARGS": os.environ.get("JVM_ARGS", "-Xms512m -Xmx1024m")
                }
            )
            cls.active_processes[run_key] = process

            queue: asyncio.Queue = asyncio.Queue()

            async def stream_reader(stream, is_stderr: bool):
                remainder = ""
                try:
                    while True:
                        chunk = await stream.read(64 * 1024)
                        if not chunk:
                            if remainder:
                                await queue.put((remainder, is_stderr))
                            break
                        text = remainder + chunk.decode("utf-8", errors="replace")
                        lines = text.split("\n")
                        remainder = lines.pop()
                        for l in lines:
                            await queue.put((l + "\n", is_stderr))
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
                display_text = line if len(line) <= 8000 else (line[:4000] + "\n... [Gekürzt] ...\n")
                yield f"data: {json.dumps({'type': 'log', 'text': display_text, 'is_stderr': is_stderr})}\n\n"

            await stdout_task
            await stderr_task
            await process.wait()

            # 3. JTL-Ergebnisse analysieren
            completed_calls, metrics_summary = cls._process_jmeter_results(results_jtl_path)

            for call in completed_calls:
                yield f"data: {json.dumps({'type': 'call', 'call': call})}\n\n"

            # 4. Dateien im Testrun-Ordner abspeichern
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

            traffic_file = testrun_dir / "traffic.json"
            traffic_file.write_text(json.dumps(completed_calls, indent=2), encoding="utf-8")

            log_file = testrun_dir / "jmeter_console.log"
            log_file.write_text("".join(full_logs), encoding="utf-8")

            yield f"data: {json.dumps({'type': 'done', 'exit_code': process.returncode, 'summary': summary_content, 'testrun_dir': str(testrun_dir)})}\n\n"

        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'message': f'Laufzeitfehler bei JMeter-Ausführung: {str(e)}'})}\n\n"
        finally:
            cls.active_processes.pop(run_key, None)
            if process and process.returncode is None:
                try:
                    process.terminate()
                    await asyncio.sleep(0.1)
                    if process.returncode is None:
                        process.kill()
                except Exception:
                    pass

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

    @classmethod
    def get_testrun_file(cls, project_disk_path: str, script_name: str, filename: str) -> Optional[Dict[str, Any]]:
        """Liest den Dateiinhalt einer beliebigen Testrun-Datei aus (summary.json, traffic.json, jmeter_console.log, results.jtl)."""
        testrun_dir = cls.get_testruns_dir(project_disk_path, script_name)
        if not testrun_dir.exists():
            return None
        safe_filename = Path(filename).name
        target_file = testrun_dir / safe_filename
        if not target_file.exists() or not target_file.is_file():
            return None
        try:
            content = target_file.read_text(encoding="utf-8", errors="replace")
            return {
                "filename": safe_filename,
                "content": content,
                "size": target_file.stat().st_size
            }
        except Exception:
            return None

    @classmethod
    def get_all_testrun_statuses(cls, project_disk_path: str) -> Dict[str, Dict[str, Any]]:
        """
        Liest alle vorhandenen Testruns im Projekt unter 'testruns/' aus
        und liefert ein Dictionary: { script_name: { "status": "ok" | "failed", "exit_code": int, ... } }
        """
        statuses: Dict[str, Dict[str, Any]] = {}
        proj_path = Path(project_disk_path).resolve()
        testruns_base = proj_path / "testruns"
        if not testruns_base.exists() or not testruns_base.is_dir():
            return statuses

        for folder in testruns_base.iterdir():
            if not folder.is_dir():
                continue
            summary_file = folder / "summary.json"
            if not summary_file.exists():
                continue
            try:
                summary = json.loads(summary_file.read_text(encoding="utf-8"))
                script_name = summary.get("script_name") or folder.name
                exit_code = summary.get("exit_code", 0)
                metrics = summary.get("metrics", {})
                failed_reqs = metrics.get("failed_requests", 0)
                checks_failed = metrics.get("checks", {}).get("failed", 0)

                is_failed = (exit_code != 0) or (failed_reqs > 0) or (checks_failed > 0)
                status_val = "failed" if is_failed else "ok"

                statuses[script_name] = {
                    "status": status_val,
                    "exit_code": exit_code,
                    "failed_requests": failed_reqs,
                    "checks_failed": checks_failed,
                    "total_calls": summary.get("total_calls", 0),
                    "timestamp": summary.get("timestamp")
                }
            except Exception:
                pass
        return statuses
