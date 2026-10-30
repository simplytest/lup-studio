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
from src.backend.services.recorder_service.cdp_recorder import CDPRecorder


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
    def resolve_chromium_binary(cls, preferred_browser_id: str = "chrome") -> Optional[str]:
        """
        Ermittelt das ausführbare Binary eines Chromium-kompatiblen Browsers
        (Google Chrome, Vivaldi, Brave, Microsoft Edge, Chromium).
        Nutzt bevorzugt den vom Benutzer gewählten Browser und fällt automatisch
        auf andere installierte Chromium-Browser (z. B. Vivaldi) zurück, falls Chrome fehlt.
        """
        mac_candidates = {
            "chrome": [
                "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                os.path.expanduser("~/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            ],
            "vivaldi": [
                "/Applications/Vivaldi.app/Contents/MacOS/Vivaldi",
                os.path.expanduser("~/Applications/Vivaldi.app/Contents/MacOS/Vivaldi"),
            ],
            "brave": [
                "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
                os.path.expanduser("~/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"),
            ],
            "edge": [
                "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
                os.path.expanduser("~/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
            ],
            "chromium": [
                "/Applications/Chromium.app/Contents/MacOS/Chromium",
                os.path.expanduser("~/Applications/Chromium.app/Contents/MacOS/Chromium"),
            ],
        }
        cli_candidates = {
            "chrome": ["google-chrome", "google-chrome-stable"],
            "vivaldi": ["vivaldi", "vivaldi-stable"],
            "brave": ["brave-browser", "brave"],
            "edge": ["microsoft-edge", "microsoft-edge-stable"],
            "chromium": ["chromium", "chromium-browser"],
        }

        pref = (preferred_browser_id or "chrome").lower()
        search_order = [pref] + [k for k in ["chrome", "vivaldi", "brave", "edge", "chromium"] if k != pref]

        for bid in search_order:
            for path in mac_candidates.get(bid, []):
                if os.path.exists(path):
                    return path
            for cmd in cli_candidates.get(bid, []):
                found = shutil.which(cmd)
                if found and os.path.exists(found):
                    return found
        return None

    @classmethod
    def start_session(
        cls,
        url: str,
        browser_id: str = "chrome",
        recording_engine: str = "cdp",
        domain_filters: Optional[List[str]] = None,
        capture_browser_events: bool = True,
        script_name: str = "user_flow.js",
        project_id: Optional[str] = None,
        folder_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Startet eine LuP Studio Recording-Sitzung wahlweise über:
        - CDP (Chrome DevTools Protocol, 1:1 identisch zu k6 Studio / Chrome DevTools)
        - LuP Proxy (mitmproxy mit Streaming und In-Browser HUD)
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

        current_dir = Path(__file__).parent
        hud_path = os.path.realpath(current_dir / "lup_hud.js")

        # Chromium-kompatiblen Browser-Pfad ermitteln (Chrome, Vivaldi, Brave, Edge, Chromium)
        chrome_bin = cls.resolve_chromium_binary(browser_id)

        if not chrome_bin or not os.path.exists(chrome_bin):
            return {
                "success": False,
                "error": "Kein Chromium-kompatibler Browser (Google Chrome, Vivaldi, Brave, Edge oder Chromium) auf dem System gefunden."
            }

        # =============================================================
        # MODUS 1: CDP (Chrome DevTools Protocol) - Standard & k6 Studio Parität
        # =============================================================
        if recording_engine.lower() == "cdp":
            temp_dir = tempfile.mkdtemp(prefix="lup_cdp_session_")
            profile_dir = os.path.realpath(os.path.join(temp_dir, "profile"))
            os.makedirs(profile_dir, exist_ok=True)

            cdp_port = get_free_port(9222)

            chrome_args = [
                chrome_bin,
                f"--remote-debugging-port={cdp_port}",
                f"--user-data-dir={profile_dir}",
                "--remote-allow-origins=*",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-popup-blocking",
                "--test-type",
                "--ignore-certificate-errors",
                "--allow-insecure-localhost",
                "--disable-features=PrivateNetworkAccessPermissionPrompt,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults",
                "about:blank"
            ]
            if platform.system().lower() == "darwin":
                chrome_args = ["arch", "-arm64"] + chrome_args

            try:
                chrome_proc = subprocess.Popen(chrome_args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except Exception as e:
                return {
                    "success": False,
                    "error": f"Fehler beim Starten von Chrome (CDP): {str(e)}"
                }

            # Warten bis Chrome auf dem CDP-Port bereit ist
            if not wait_for_port(cdp_port, timeout=8.0):
                try:
                    chrome_proc.terminate()
                except Exception:
                    pass
                return {
                    "success": False,
                    "error": f"Chrome konnte auf CDP-Port {cdp_port} nicht gestartet werden."
                }

            cdp_recorder = CDPRecorder(
                cdp_port=cdp_port,
                target_url=url,
                domain_filters=domain_filters or [],
                hud_path=hud_path,
                capture_events=capture_browser_events
            )
            cdp_recorder.start(wait_ready=True)

            cls._active_session = {
                "engine": "cdp",
                "start_time": time.time(),
                "url": url,
                "script_name": script_name,
                "project_id": project_id,
                "folder_id": folder_id,
                "cdp_port": cdp_port,
                "cdp_recorder": cdp_recorder,
                "chrome_process": chrome_proc,
                "temp_dir": temp_dir,
                "domain_filters": domain_filters or [],
                "events": [],
                "transactions": [start_tx],
                "assertions": []
            }

            print(f"🚀 [LuP Recorder] CDP Engine gestartet auf Port {cdp_port} für Chrome ({chrome_proc.pid})!")

            return {
                "success": True,
                "session_id": chrome_proc.pid,
                "engine": "cdp",
                "cdp_port": cdp_port,
                "url": url,
                "browser": "Google Chrome (CDP Mode)",
                "message": "Chrome mit CDP (Chrome DevTools Protocol) und Floating HUD erfolgreich gestartet!"
            }

        # =============================================================
        # MODUS 2: PROXY (mitmproxy)
        # =============================================================
        temp_dir = tempfile.mkdtemp(prefix="lup_proxy_session_")
        profile_dir = os.path.realpath(os.path.join(temp_dir, "profile"))
        os.makedirs(profile_dir, exist_ok=True)
        output_path = os.path.realpath(os.path.join(temp_dir, "recorded_flows.json"))

        addon_path = os.path.realpath(current_dir / "recorder_addon.py")

        workspace_root = Path(__file__).resolve().parents[4]
        mitm_bin = workspace_root / ".venv" / "bin" / "mitmdump"
        if not mitm_bin.exists():
            mitm_bin_str = shutil.which("mitmdump") or "mitmdump"
        else:
            mitm_bin_str = str(mitm_bin)

        proxy_port = get_free_port(9880)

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

        # Im CDP Modus an den CDP Recorder weiterleiten
        if session.get("engine") == "cdp" and session.get("cdp_recorder"):
            session["cdp_recorder"].add_external_event(event_type, payload)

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

        # Prüfen ob Chrome unerwartet geschlossen wurde
        chrome_proc = session.get("chrome_process")
        if chrome_proc and chrome_proc.poll() is not None:
            stopped_result = cls.stop_session()
            return {
                "active": False,
                "stopped_by_user": True,
                "result": stopped_result
            }

        # CDP ENGINE STATUS
        if session.get("engine") == "cdp":
            cdp = session.get("cdp_recorder")
            if cdp:
                cdp_status = cdp.get_status()
                if cdp_status.get("stopped"):
                    stopped_result = cls.stop_session()
                    return {
                        "active": False,
                        "stopped_by_hud": True,
                        "result": stopped_result
                    }
                return {
                    "active": True,
                    "engine": "cdp",
                    "url": session["url"],
                    "transactions": cdp_status.get("transactions", session.get("transactions", ["start"])),
                    "flows_count": cdp_status.get("flows_count", 0),
                    "events_count": max(len(session.get("events", [])), cdp_status.get("events_count", 0)),
                    "is_paused": False,
                    "elapsed_seconds": int(time.time() - session["start_time"])
                }

        # PROXY ENGINE STATUS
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
            "engine": "proxy",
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
        Beendet die Aufzeichnungssitzung, liest aufgezeichnete Flows (aus CDP oder Proxy)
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

        # 1. Kurz warten damit ausstehende Requests flushen
        time.sleep(0.5)

        engine = session.get("engine", "proxy")
        flows: List[Dict[str, Any]] = []
        assertions: List[Dict[str, Any]] = list(session.get("assertions", []))
        transactions: List[str] = list(session.get("transactions", ["01_Startseite"]))
        events: List[Dict[str, Any]] = list(session.get("events", []))
        notes: List[Dict[str, Any]] = []

        if engine == "cdp":
            cdp = session.get("cdp_recorder")
            if cdp:
                cdp_res = cdp.stop()
                flows = cdp_res.get("flows", [])
                if cdp_res.get("transactions"):
                    transactions = cdp_res.get("transactions")
                if cdp_res.get("assertions"):
                    assertions.extend(cdp_res.get("assertions"))
                if cdp_res.get("notes"):
                    notes = cdp_res.get("notes")
                if cdp_res.get("events"):
                    events.extend(cdp_res.get("events"))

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

        # 2. Falls Proxy Modus: Flows, Events und Assertions aus der vom Proxy geschriebenen JSON laden
        if engine == "proxy":
            output_path = session.get("output_path")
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

        # Events deduplizieren nach Typ, Timestamp und Selektor/URL
        seen_events = set()
        deduped_events = []
        for ev in events:
            p = ev.get("payload", {}) if isinstance(ev, dict) else {}
            key = (ev.get("type"), p.get("timestamp"), p.get("selector", p.get("url", "")))
            if key not in seen_events:
                seen_events.add(key)
                deduped_events.append(ev)
        events = deduped_events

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

    @classmethod
    def replay_events_with_recording(
        cls,
        url: str,
        events: List[Dict[str, Any]],
        domain_filters: Optional[List[str]] = None,
        script_name: str = "replay_flow.har",
        step_delay_sec: float = 0.8,
        browser_id: str = "chrome"
    ) -> Dict[str, Any]:
        """
        Startet eine automatisierte Event-Driven Browser-Sitzung (CDP), spielt alle übergebenen
        DOM-/Browser-Events der Primär-Aufnahme ab und zeichnet dabei vollautomatisch eine zweite
        HAR-Datei (Replay-HAR) auf.
        """
        start_res = cls.start_session(
            url=url,
            browser_id=browser_id or "chrome",
            recording_engine="cdp",
            domain_filters=domain_filters or [],
            capture_browser_events=True,
            script_name=script_name
        )
        if not start_res.get("success"):
            return start_res

        execution_log: List[Dict[str, Any]] = []
        try:
            session = cls._active_session
            if session and session.get("cdp_recorder"):
                cdp: CDPRecorder = session["cdp_recorder"]
                execution_log = cdp.execute_replay_actions(events or [], step_delay_sec=step_delay_sec)
        except Exception as e:
            print(f"⚠️ [LuP Replay Recorder] Fehler beim Abspielen der Events: {e}")

        stopped = cls.stop_session() or {}
        stopped["success"] = True
        stopped["execution_log"] = execution_log
        return stopped
