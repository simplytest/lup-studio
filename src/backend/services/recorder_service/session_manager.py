import json
import os
import platform
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from typing import Dict, Any, List, Optional
from urllib.parse import urlparse

from src.backend.services.recorder_service.k6_generator import K6Generator
from src.backend.services.recorder_service.har_builder import flows_to_har


def get_free_port(start_port: int = 9880) -> int:
    for port in range(start_port, start_port + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(('127.0.0.1', port)) != 0:
                return port
    return start_port


def wait_for_port(port: int, host: str = "127.0.0.1", timeout: float = 6.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.4)
            if s.connect_ex((host, port)) == 0:
                return True
        time.sleep(0.15)
    return False


class RecordingSessionManager:
    _active_session: Optional[Dict[str, Any]] = None
    _last_stopped_result: Optional[Dict[str, Any]] = None
    _last_stopped_time: float = 0.0
    _is_stopping: bool = False

    @classmethod
    def start_session(
        cls,
        url: str,
        browser_id: str = "chrome",
        domain_filters: Optional[List[str]] = None,
        capture_browser_events: bool = True,
        script_name: str = "user_flow.js",
        project_id: Optional[str] = None,
        folder_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Startet eine LuP Studio Proxy-Recording-Sitzung nach dem Grafana k6 Studio Prinzip:
        1. Startet einen lokalen mitmdump Proxy mit LuP Recorder Addon.
        2. Injiziert das LuP In-Browser HUD automatisch in jede geladene HTML-Seite.
        3. Startet Google Chrome nativ (arm64 auf macOS) mit Proxy-Konfiguration und SSL-Toleranz.
        4. Fängt alle Requests und User-Interaktionen sauber ab.
        """
        if not url.startswith("http://") and not url.startswith("https://"):
            url = f"https://{url}"

        # Vorherige Session sauber beenden
        cls.stop_session()
        cls._last_stopped_result = None
        cls._last_stopped_time = 0.0

        # Domain extrahieren für Standard-Transaktion (<domain> - start)
        parsed_url = urlparse(url)
        domain = (parsed_url.hostname or "domain").replace("www.", "")
        start_tx = f"{domain} - start"

        # 1. Temporäres Profil und Output-Dateien anlegen
        temp_dir = tempfile.mkdtemp(prefix="lup_proxy_session_")
        profile_dir = os.path.realpath(os.path.join(temp_dir, "profile"))
        os.makedirs(profile_dir, exist_ok=True)
        output_path = os.path.realpath(os.path.join(temp_dir, "recorded_flows.json"))

        current_dir = Path(__file__).parent
        addon_path = os.path.realpath(current_dir / "recorder_addon.py")
        hud_path = os.path.realpath(current_dir / "lup_hud.js")

        # 2. mitmdump Binary finden
        workspace_root = Path(__file__).resolve().parents[4]
        mitm_bin = workspace_root / ".venv" / "bin" / "mitmdump"
        if not mitm_bin.exists():
            mitm_bin_str = shutil.which("mitmdump") or "mitmdump"
        else:
            mitm_bin_str = str(mitm_bin)

        proxy_port = get_free_port(9880)

        # 3. mitmdump Proxy-Prozess starten
        mitm_env = os.environ.copy()
        mitm_env["LUP_RECORD_OUTPUT_PATH"] = output_path
        mitm_env["LUP_HUD_PATH"] = hud_path
        mitm_env["LUP_DOMAIN_FILTERS"] = json.dumps(domain_filters or [])
        mitm_env["LUP_INITIAL_TRANSACTION"] = start_tx

        mitm_log_path = os.path.join(temp_dir, "mitm.log")
        mitm_log_file = open(mitm_log_path, "a", encoding="utf-8")

        try:
            mitm_proc = subprocess.Popen(
                [
                    mitm_bin_str,
                    "-p", str(proxy_port),
                    "-s", addon_path,
                    "--ssl-insecure",
                    "--set", "block_global=false"
                ],
                env=mitm_env,
                stdout=mitm_log_file,
                stderr=mitm_log_file
            )
        except Exception as e:
            mitm_log_file.close()
            return {
                "success": False,
                "error": f"Fehler beim Starten des LuP Proxy Recorders: {str(e)}"
            }

        # Warten bis der Proxy bereit ist
        if not wait_for_port(proxy_port, timeout=5.0):
            mitm_err_details = ""
            try:
                mitm_log_file.flush()
                if os.path.exists(mitm_log_path):
                    with open(mitm_log_path, "r", encoding="utf-8", errors="replace") as lf:
                        mitm_err_details = lf.read().strip()
            except Exception:
                pass
            try:
                mitm_proc.terminate()
            except Exception:
                pass
            mitm_log_file.close()
            err_msg = f"Der LuP Recorder Proxy konnte auf Port {proxy_port} nicht gestartet werden."
            if mitm_err_details:
                err_msg += f" Details: {mitm_err_details}"
            return {
                "success": False,
                "error": err_msg
            }

        # 4. Google Chrome nativ starten
        chrome_bin = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        if not os.path.exists(chrome_bin):
            chrome_bin = shutil.which("google-chrome") or shutil.which("chromium")

        if not chrome_bin or not os.path.exists(chrome_bin):
            try:
                mitm_proc.terminate()
            except Exception:
                pass
            mitm_log_file.close()
            return {
                "success": False,
                "error": "Google Chrome oder Chromium wurde auf dem System nicht gefunden."
            }

        # WICHTIG: In Chromium darf kein 'http://' Präfix bei --proxy-server stehen,
        # da sonst NUR plain HTTP geproxt wird und alle HTTPS-Requests ungefiltert am Proxy vorbeigehen!
        chrome_args = [
            chrome_bin,
            f"--proxy-server=127.0.0.1:{proxy_port}",
            "--test-type",
            "--ignore-certificate-errors",
            "--allow-insecure-localhost",
            f"--user-data-dir={profile_dir}",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-popup-blocking",
            url
        ]
        # Auf macOS zwingend nativ arm64 starten, um Rosetta-Lags zu vermeiden
        if platform.system().lower() == "darwin":
            chrome_args = ["arch", "-arm64"] + chrome_args

        try:
            chrome_proc = subprocess.Popen(chrome_args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception as e:
            try:
                mitm_proc.terminate()
            except Exception:
                pass
            mitm_log_file.close()
            return {
                "success": False,
                "error": f"Fehler beim Starten von Chrome: {str(e)}"
            }

        cls._active_session = {
            "start_time": time.time(),
            "url": url,
            "script_name": script_name,
            "project_id": project_id,
            "folder_id": folder_id,
            "proxy_port": proxy_port,
            "mitm_process": mitm_proc,
            "mitm_log_file": mitm_log_file,
            "mitm_log_path": mitm_log_path,
            "chrome_process": chrome_proc,
            "temp_dir": temp_dir,
            "output_path": output_path,
            "domain_filters": domain_filters or [],
            "events": [],
            "transactions": [start_tx],
            "assertions": []
        }

        print(f"🚀 [LuP Recorder] Proxy auf Port {proxy_port} und Chrome ({chrome_proc.pid}) erfolgreich gestartet!")

        return {
            "success": True,
            "session_id": chrome_proc.pid,
            "proxy_port": proxy_port,
            "url": url,
            "browser": "Google Chrome (Proxy Mode)",
            "message": "Chrome mit LuP Recorder Proxy und Floating HUD erfolgreich gestartet!"
        }

    @classmethod
    def record_event(cls, event_type: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        """
        Nimmt Events direkt aus dem Backend-Router entgegen (Fallback oder Direct Call).
        """
        if not cls._active_session:
            return {"status": "no_active_session"}

        session = cls._active_session
        # Nur echte Test-Events aufzeichnen (kein hud_mounted, stop_recording, etc.)
        if event_type not in ("hud_mounted", "stop_recording", "recording_pause", "recording_resume"):
            session["events"].append({
                "type": event_type,
                "payload": payload,
                "time": time.time()
            })

        if event_type == "transaction_start":
            tx_name = payload.get("transaction_name")
            if tx_name and tx_name not in session["transactions"]:
                session["transactions"].append(tx_name)

        elif event_type == "assertion_add":
            session["assertions"].append(payload)

        elif event_type == "stop_recording":
            return cls.stop_session() or {"status": "stopped"}

        return {"status": "recorded", "type": event_type}

    @classmethod
    def get_status(cls) -> Dict[str, Any]:
        if not cls._active_session:
            res = {"active": False}
            if cls._last_stopped_result and (time.time() - cls._last_stopped_time < 60.0):
                res["result"] = cls._last_stopped_result
            return res

        session = cls._active_session

        # Prüfen ob der Proxy-Prozess unerwartet abgestürzt ist
        mitm_proc = session.get("mitm_process")
        if mitm_proc and mitm_proc.poll() is not None and mitm_proc.returncode != 0:
            err_details = ""
            log_path = session.get("mitm_log_path")
            if log_path and os.path.exists(log_path):
                try:
                    with open(log_path, "r", encoding="utf-8", errors="replace") as lf:
                        err_details = lf.read().strip()
                except Exception:
                    pass
            cls.stop_session()
            return {
                "active": False,
                "error": f"Der LuP Recorder Proxy wurde unerwartet beendet (Exit Code {mitm_proc.returncode}). {err_details}".strip()
            }

        output_path = session.get("output_path")
        flows_count = 0
        events_count = len(session.get("events", []))
        transactions = session.get("transactions", ["start"])
        is_paused = False

        if output_path and os.path.exists(output_path):
            try:
                with open(output_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    flows_count = data.get("flows_count", 0)
                    events_count = max(events_count, data.get("events_count", 0))
                    is_paused = data.get("paused", False)
                    txs = data.get("transactions", [])
                    if txs:
                        transactions = txs
                    if data.get("stopped"):
                        # In-Browser HUD hat Aufzeichnung beendet!
                        stopped_result = cls.stop_session()
                        return {
                            "active": False,
                            "stopped_by_hud": True,
                            "result": stopped_result
                        }
            except Exception:
                pass

        return {
            "active": True,
            "url": session["url"],
            "transactions": transactions,
            "flows_count": flows_count,
            "events_count": events_count,
            "is_paused": is_paused,
            "elapsed_seconds": int(time.time() - session["start_time"])
        }

    @classmethod
    def stop_session(cls) -> Optional[Dict[str, Any]]:
        """
        Beendet die Aufzeichnungssitzung, liest aufgezeichnete Flows aus dem Proxy
        und generiert das vollständige Grafana k6 Testskript.
        """
        if cls._is_stopping:
            deadline = time.time() + 4.0
            while time.time() < deadline and not cls._last_stopped_result:
                time.sleep(0.1)
            if cls._last_stopped_result:
                return cls._last_stopped_result

        if not cls._active_session:
            # Wenn bereits beendet, geben wir für 60 Sekunden das gecachte Ergebnis zurück,
            # damit konkurrierende Aufrufe (HUD-Stopp, Frontend-Stopp, Polling) nicht leer ausgehen!
            if cls._last_stopped_result and (time.time() - cls._last_stopped_time < 60.0):
                return cls._last_stopped_result
            return None

        cls._is_stopping = True
        session = cls._active_session
        cls._active_session = None

        # 1. Kurz warten damit ausstehende mitmdump-Requests und I/O flushen
        time.sleep(0.5)
        for proc_key in ["chrome_process", "mitm_process"]:
            proc = session.get(proc_key)
            if proc:
                try:
                    proc.terminate()
                    proc.wait(timeout=2.0)
                except Exception:
                    try:
                        proc.kill()
                    except Exception:
                        pass

        log_file = session.get("mitm_log_file")
        if log_file:
            try:
                log_file.close()
            except Exception:
                pass

        # 2. Flows, Events und Assertions aus der vom Proxy geschriebenen JSON laden
        output_path = session.get("output_path")
        flows: List[Dict[str, Any]] = []
        assertions: List[Dict[str, Any]] = list(session.get("assertions", []))
        transactions: List[str] = list(session.get("transactions", ["01_Startseite"]))
        events: List[Dict[str, Any]] = list(session.get("events", []))
        notes: List[Dict[str, Any]] = []

        if output_path:
            # Fallback falls der finale Rename noch als .tmp vorliegt
            tmp_path = output_path + ".tmp"
            if not os.path.exists(output_path) and os.path.exists(tmp_path):
                try:
                    os.replace(tmp_path, output_path)
                except Exception:
                    pass

        if output_path and os.path.exists(output_path):
            try:
                with open(output_path, "r", encoding="utf-8") as f:
                    proxy_data = json.load(f)
                    flows = proxy_data.get("flows", [])
                    if proxy_data.get("transactions"):
                        transactions = proxy_data.get("transactions")
                    if proxy_data.get("assertions"):
                        assertions.extend(proxy_data.get("assertions"))
                    if proxy_data.get("notes"):
                        notes = proxy_data.get("notes")
                    proxy_events = proxy_data.get("events", [])
                    if proxy_events:
                        events.extend(proxy_events)
            except Exception as e:
                print(f"⚠️ [LuP Recorder] Fehler beim Lesen der aufgezeichneten Flows: {e}")

        # 3. Standardkonformes HAR 1.2 und Recipe-Manifest generieren
        har_obj = flows_to_har(flows, target_url=session.get("url", ""))
        raw_har_str = json.dumps(har_obj, indent=2)
        raw_events_str = json.dumps(events, indent=2)
        manifest_data = {
            "version": "1.0",
            "target_url": session.get("url", ""),
            "transactions": transactions,
            "assertions": assertions,
            "notes": notes,
            "filter_assets": True,
            "excluded_domains": [],
            "correlations": []
        }

        # 4. K6 Testskript über den K6Generator generieren
        k6_script = K6Generator.generate_script(
            flows=flows,
            script_name=session.get("script_name", "user_flow.js"),
            target_url=session.get("url", ""),
            vus=1,
            duration="10s",
            think_time=1.0,
            assertions=assertions,
            notes=notes
        )

        warning_msg = None
        if len(flows) == 0:
            warning_msg = "Es wurden keine HTTP-Requests aufgezeichnet. Bitte sicherstellen, dass die Zielseite im gestarteten Browser aufgerufen wurde."
            log_path = session.get("mitm_log_path")
            if log_path and os.path.exists(log_path):
                try:
                    with open(log_path, "r", encoding="utf-8", errors="replace") as lf:
                        lines = lf.readlines()
                        err_lines = [l.strip() for l in lines if "error" in l.lower() or "exception" in l.lower() or "traceback" in l.lower()]
                        if err_lines:
                            warning_msg += f" (Proxy-Hinweis: {' '.join(err_lines[-2:])})"
                except Exception:
                    pass

        # 5. Temporäre Ordner aufräumen
        temp_dir = session.get("temp_dir")
        if temp_dir and os.path.exists(temp_dir):
            try:
                shutil.rmtree(temp_dir, ignore_errors=True)
            except Exception:
                pass

        print(f"✅ [LuP Recorder] Session beendet. Aufgezeichnete Flows: {len(flows)}, Transaktionen: {len(transactions)}, Notizen: {len(notes)}, HAR-Größe: {len(raw_har_str)} Bytes")

        result = {
            "status": "stopped",
            "url": session.get("url"),
            "script_name": session.get("script_name", "user_flow.js"),
            "transactions": transactions,
            "flows_count": len(flows),
            "assertions_count": len(assertions),
            "notes_count": len(notes),
            "notes": notes,
            "k6_script": k6_script,
            "raw_har": raw_har_str,
            "raw_events": raw_events_str,
            "manifest": manifest_data
        }
        if warning_msg:
            result["warning"] = warning_msg
        cls._last_stopped_result = result
        cls._last_stopped_time = time.time()
        cls._is_stopping = False
        return result
