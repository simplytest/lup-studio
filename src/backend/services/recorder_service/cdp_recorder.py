import asyncio
import base64
import json
import logging
import os
import threading
import time
from typing import Dict, Any, List, Optional
from urllib.parse import quote, urlparse

import httpx
import websockets

logger = logging.getLogger("lup.cdp_recorder")


class CDPRecorder:
    """
    Chrome DevTools Protocol (CDP) Recorder für LuP Studio.
    Verbindet sich direkt mit dem Page-WebSocket des Browsers,
    fängt 100% nativen HTTP/2/3-Traffic und Response-Bodies ab
    und injiziert das LuP In-Browser HUD nahtlos in das DOM.
    """

    def __init__(
        self,
        cdp_port: int,
        target_url: str,
        domain_filters: Optional[List[str]] = None,
        hud_path: Optional[str] = None,
        capture_events: bool = True,
        allowed_origins: Optional[List[str]] = None,
        cdp_http_url: Optional[str] = None,
        cdp_websocket_base_url: Optional[str] = None,
        cdp_auth_token: Optional[str] = None
    ):
        self.cdp_port = cdp_port
        self.cdp_http_url = cdp_http_url
        self.cdp_websocket_base_url = cdp_websocket_base_url
        self.cdp_auth_token = cdp_auth_token
        self.target_url = target_url
        self.domain_filters = domain_filters or []
        self.hud_path = hud_path
        self.capture_events = capture_events
        self.allowed_origins = set(allowed_origins or [])
        self.replay_network_restriction_enabled = False

        # Domain für Standard-Transaktion ermitteln
        parsed = urlparse(target_url)
        clean_domain = (parsed.hostname or "domain").replace("www.", "")
        self.current_transaction = f"{clean_domain} - start"

        self.transactions: List[str] = [self.current_transaction]
        self.assertions: List[Dict[str, Any]] = []
        self.events: List[Dict[str, Any]] = []
        self.notes: List[Dict[str, Any]] = []

        self._pending_requests: Dict[str, Dict[str, Any]] = {}
        self._completed_flows: List[Dict[str, Any]] = []

        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._thread: Optional[threading.Thread] = None
        self._ws = None
        self._is_running = False
        self.startup_error: Optional[str] = None
        self._stopped_by_hud = False
        self._ready_event = threading.Event()
        self._hud_ready_event: Optional[asyncio.Event] = None
        self._msg_id = 0
        self._cmd_futures: Dict[int, asyncio.Future] = {}

        self._hud_script = ""
        if self.hud_path and os.path.exists(self.hud_path):
            try:
                with open(self.hud_path, "r", encoding="utf-8") as f:
                    self._hud_script = f.read()
            except Exception as e:
                print(f"⚠️ [CDPRecorder] Konnte HUD-Script nicht laden: {e}")

    def _next_id(self) -> int:
        self._msg_id += 1
        return self._msg_id

    def start(self, wait_ready: bool = True, timeout: float = 45.0) -> bool:
        """Startet den asynchronen CDP-Client in einem Hintergrund-Thread."""
        self._is_running = True
        self._thread = threading.Thread(target=self._run_event_loop, daemon=True, name="CDPRecorderThread")
        self._thread.start()
        if not wait_ready:
            return True
        if not self._ready_event.wait(timeout=timeout):
            self.startup_error = f"CDP-Initialisierung dauerte länger als {timeout:g} Sekunden."
            return False
        return self._ws is not None and self.startup_error is None

    def _run_event_loop(self):
        self._loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self._loop)
        try:
            self._loop.run_until_complete(self._connect_and_listen())
        except Exception as e:
            if not self._ready_event.is_set():
                self.startup_error = str(e)
            print(f"❌ [CDPRecorder] Event-Loop-Fehler: {e}")
        finally:
            self._ready_event.set()
            self._loop.close()

    async def _send_command(self, method: str, params: Optional[Dict[str, Any]] = None, timeout: float = 4.0) -> Any:
        if not self._ws:
            return None
        cmd_id = self._next_id()
        msg: Dict[str, Any] = {"id": cmd_id, "method": method}
        if params is not None:
            msg["params"] = params

        fut = self._loop.create_future()
        self._cmd_futures[cmd_id] = fut
        try:
            await self._ws.send(json.dumps(msg))
            return await asyncio.wait_for(fut, timeout=timeout)
        except Exception:
            return None
        finally:
            self._cmd_futures.pop(cmd_id, None)

    async def _connect_and_listen(self):
        # 1. Auf Chrome Page-Target auf cdp_port warten
        page_ws_url = None
        for attempt in range(40):
            if not self._is_running:
                return
            try:
                headers = (
                    {"X-Lup-Agent-Control-Token": self.cdp_auth_token}
                    if self.cdp_auth_token else {}
                )
                async with httpx.AsyncClient(timeout=1.0, trust_env=False) as client:
                    resp = await client.get(
                        self.cdp_http_url or f"http://127.0.0.1:{self.cdp_port}/json",
                        headers=headers,
                    )
                    if resp.status_code == 200:
                        targets = resp.json()
                        # Normales Page-Target suchen (kein chrome-extension / omnibox)
                        page = next(
                            (t for t in targets if t.get("type") == "page" and not t.get("url", "").startswith("chrome://")),
                            None
                        )
                        if not page:
                            page = next((t for t in targets if t.get("type") == "page"), None)
                        if page and page.get("webSocketDebuggerUrl"):
                            page_ws_url = page["webSocketDebuggerUrl"]
                            if self.cdp_websocket_base_url:
                                cdp_path = urlparse(page_ws_url).path
                                page_ws_url = (
                                    f"{self.cdp_websocket_base_url}"
                                    f"?cdp_path={quote(cdp_path, safe='/')}"
                                )
                            break
            except Exception:
                pass
            await asyncio.sleep(0.2)

        if not page_ws_url:
            self.startup_error = "Kein CDP-Page-Target im Browser gefunden."
            print(f"❌ [CDPRecorder] Kein Page-Target auf Port {self.cdp_port} gefunden.")
            self._ready_event.set()
            return

        print(f"🔌 [CDPRecorder] Verbinde mit Page WebSocket: {page_ws_url}")

        # 2. WebSocket-Verbindung aufbauen
        try:
            headers = (
                {"Authorization": f"Bearer {self.cdp_auth_token}"}
                if self.cdp_auth_token else None
            )
            async with websockets.connect(
                page_ws_url,
                max_size=100_000_000,
                additional_headers=headers,
                proxy=None,
            ) as ws:
                self._ws = ws
                self._hud_ready_event = asyncio.Event()
                print("✅ [CDPRecorder] WebSocket verbunden! Starte Reader-Task & initialisiere CDP...")

                # WICHTIG: Reader-Task SOFORT starten, damit eingehende Antworten empfangen
                # und Befehls-Futures in wenigen Millisekunden aufgelöst werden (verhindert Deadlocks!)
                reader_task = asyncio.create_task(self._reader_loop(ws))

                # CDP Domains aktivieren
                startup_commands = [
                    ("Page.enable", None),
                    ("Network.enable", {
                        "maxTotalBufferSize": 100_000_000,
                        "maxResourceBufferSize": 50_000_000,
                        "maxPostDataSize": 50_000_000
                    }),
                    ("Runtime.enable", None),
                    ("Runtime.addBinding", {"name": "__lup_event_sink"}),
                ]
                for method, params in startup_commands:
                    if await self._send_command(method, params) is None:
                        raise RuntimeError(f"CDP-Initialisierung fehlgeschlagen bei {method}.")

                if self.allowed_origins:
                    fetch_result = await self._send_command("Fetch.enable", {
                        "patterns": [{"urlPattern": "*", "requestStage": "Request"}]
                    })
                    if fetch_result is None:
                        raise RuntimeError("CDP konnte die Replay-Origin-Beschränkung nicht aktivieren.")
                    self.replay_network_restriction_enabled = True

                if not self._hud_script:
                    raise RuntimeError("Das LuP-Floating-Toolbar-Skript wurde nicht geladen.")

                # Das HUD vor jedem Seitenskript registrieren und seine DOM-Montage abwarten.
                hud_result = await self._send_command("Page.addScriptToEvaluateOnNewDocument", {
                    "source": self._hud_script
                })
                if hud_result is None:
                    raise RuntimeError("Das LuP-Floating-Toolbar-Skript konnte nicht registriert werden.")

                # JETZT zur Startseite navigieren: Alle Requests (inkl. Startseite & Cookie-Banner)
                # und alle User-Klicks ab Millisekunde 0 werden lückenlos aufgezeichnet!
                if self.target_url:
                    target = urlparse(self.target_url)
                    print(f"🧭 [CDPRecorder] Navigiere zur freigegebenen Origin: {target.scheme}://{target.netloc}")
                    self._hud_ready_event.clear()
                    navigation_result = await self._send_command("Page.navigate", {"url": self.target_url})
                    if navigation_result is None:
                        raise RuntimeError("CDP konnte die Start-URL nicht navigieren.")

                    try:
                        await asyncio.wait_for(self._hud_ready_event.wait(), timeout=15.0)
                    except asyncio.TimeoutError as exc:
                        raise RuntimeError(
                            "Das LuP-Floating-Toolbar wurde nach dem Laden der Startseite nicht sichtbar."
                        ) from exc

                self._ready_event.set()

                # Warten bis Aufnahme beendet wird
                await reader_task

        except Exception as e:
            if self._is_running:
                if not self._ready_event.is_set():
                    self.startup_error = str(e)
                print(f"⚠️ [CDPRecorder] WebSocket-Verbindung beendet: {e}")
        finally:
            self._ready_event.set()

    async def _reader_loop(self, ws):
        try:
            async for raw_msg in ws:
                if not self._is_running:
                    break
                try:
                    data = json.loads(raw_msg)
                    await self._handle_cdp_message(data)
                except Exception as e:
                    logger.warning(f"[CDPRecorder] Fehler beim Parsen einer CDP-Nachricht: {e}")
        except asyncio.CancelledError:
            pass
        except Exception as e:
            if self._is_running:
                print(f"⚠️ [CDPRecorder] Reader-Loop Exception: {e}")

    async def _handle_cdp_message(self, data: Dict[str, Any]):
        # Command-Antwort prüfen
        msg_id = data.get("id")
        if msg_id and msg_id in self._cmd_futures:
            fut = self._cmd_futures[msg_id]
            if not fut.done():
                if "error" in data:
                    fut.set_exception(Exception(data["error"].get("message", "CDP Error")))
                else:
                    fut.set_result(data.get("result", {}))
            return

        # CDP Event prüfen
        method = data.get("method")
        params = data.get("params", {})

        if method == "Network.requestWillBeSent":
            self._handle_request_will_be_sent(params)

        elif method == "Fetch.requestPaused":
            asyncio.create_task(self._handle_replay_request_paused(params))

        elif method == "Network.responseReceived":
            self._handle_response_received(params)

        elif method == "Network.loadingFinished":
            # Asynchron den Response-Body abholen
            asyncio.create_task(self._handle_loading_finished(params))

        elif method == "Network.loadingFailed":
            req_id = params.get("requestId")
            if req_id in self._pending_requests:
                self._pending_requests.pop(req_id, None)

        elif method == "Page.domContentEventFired" and self._hud_ready_event:
            # Keep the WebSocket reader free to resolve the evaluation command response.
            asyncio.create_task(self._confirm_hud_mounted())

        elif method == "Runtime.bindingCalled":
            name = params.get("name")
            payload_str = params.get("payload")
            if name == "__lup_event_sink" and payload_str:
                self._handle_hud_event(payload_str)

    async def _confirm_hud_mounted(self):
        ready_event = self._hud_ready_event
        if not ready_event or ready_event.is_set():
            return

        result = await self._send_command("Runtime.evaluate", {
            "expression": "Boolean(document.querySelector('#lup-recording-dock-host'))",
            "returnByValue": True
        })
        if (
            result
            and (result.get("result") or {}).get("value") is True
            and self._hud_ready_event is ready_event
        ):
            ready_event.set()

    def _matches_domain_filter(self, url: str) -> bool:
        if not self.domain_filters:
            return True
        try:
            parsed = urlparse(url)
            host = parsed.hostname or ""
            for df in self.domain_filters:
                df_clean = df.replace("https://", "").replace("http://", "").split("/")[0].replace("www.", "")
                if df_clean in host or host in df_clean:
                    return True
            return False
        except Exception:
            return True

    async def _handle_replay_request_paused(self, params: Dict[str, Any]):
        request_id = params.get("requestId")
        request_url = (params.get("request") or {}).get("url", "")
        if not request_id:
            return
        try:
            parsed = urlparse(request_url)
            if parsed.scheme in {"data", "blob", "chrome", "chrome-extension", "devtools"}:
                await self._send_command("Fetch.continueRequest", {"requestId": request_id})
                return
            scheme = {"ws": "http", "wss": "https"}.get(parsed.scheme, parsed.scheme)
            if scheme not in {"http", "https"}:
                await self._send_command("Fetch.failRequest", {
                    "requestId": request_id,
                    "errorReason": "BlockedByClient"
                })
                return
            host = (parsed.hostname or "").lower()
            port = parsed.port
            default_port = 80 if scheme == "http" else 443
            if ":" in host:
                host = f"[{host}]"
            origin = f"{scheme}://{host}" + (f":{port}" if port and port != default_port else "")
            command = "Fetch.continueRequest" if origin in self.allowed_origins else "Fetch.failRequest"
            payload = {"requestId": request_id}
            if command.endswith("failRequest"):
                payload["errorReason"] = "BlockedByClient"
            await self._send_command(command, payload)
        except Exception:
            await self._send_command("Fetch.failRequest", {
                "requestId": request_id,
                "errorReason": "BlockedByClient"
            })

    def _handle_request_will_be_sent(self, params: Dict[str, Any]):
        req_id = params.get("requestId")
        if not req_id:
            return

        req = params.get("request", {})
        url = req.get("url", "")

        # Interne Browser / Extension URLs ignorieren
        if url.startswith(("data:", "blob:", "chrome-extension:", "devtools:", "chrome:")):
            return

        # Chrome-interne Hintergrund-Pings ignorieren (sofern nicht explizit das Ziel)
        if any(h in url for h in ("accounts.google.com", "update.googleapis.com", "clients2.google.com", "content-autofill.googleapis.com")) and "google.com" not in self.target_url:
            return

        # Domain-Whitelist Filter prüfen
        if not self._matches_domain_filter(url):
            return

        # Redirect-Behandlung: Wenn Chrome denselben RequestId für einen Redirect wiederverwendet
        if "redirectResponse" in params and req_id in self._pending_requests:
            redir_resp = params["redirectResponse"]
            pending = self._pending_requests.pop(req_id)
            pending["status_code"] = redir_resp.get("status", 302)
            pending["status_text"] = redir_resp.get("statusText", "Found")
            raw_headers = redir_resp.get("headers", {})
            pending["response_headers"] = raw_headers
            pending["mime_type"] = redir_resp.get("mimeType", "")
            formatted_headers = [{"name": str(k), "value": str(v)} for k, v in raw_headers.items()]
            self._completed_flows.append({
                "id": f"{req_id}_redirect",
                "transaction": pending.get("transaction") or self.current_transaction,
                "timestamp": pending.get("timestamp", time.time()),
                "url": pending.get("url"),
                "method": pending.get("method", "GET"),
                "headers": pending.get("headers", {}),
                "body": pending.get("body"),
                "status_code": pending.get("status_code", 302),
                "content_type": pending.get("mime_type", ""),
                "response_headers": formatted_headers,
                "response_body": "",
                "timing": redir_resp.get("timing"),
                "protocol": redir_resp.get("protocol", "http/1.1")
            })

        self._pending_requests[req_id] = {
            "id": req_id,
            "transaction": self.current_transaction,
            "timestamp": params.get("wallTime", time.time()),
            "url": url,
            "method": req.get("method", "GET"),
            "headers": req.get("headers", {}),
            "body": req.get("postData"),
            "resource_type": params.get("type", "Other")
        }

    def _handle_response_received(self, params: Dict[str, Any]):
        req_id = params.get("requestId")
        if req_id not in self._pending_requests:
            return

        resp = params.get("response", {})
        pending = self._pending_requests[req_id]
        pending["status_code"] = resp.get("status", 200)
        pending["status_text"] = resp.get("statusText", "OK")
        pending["response_headers"] = resp.get("headers", {})
        pending["mime_type"] = resp.get("mimeType", "text/html")
        pending["protocol"] = resp.get("protocol", "http/1.1")
        pending["timing"] = resp.get("timing")

    async def _handle_loading_finished(self, params: Dict[str, Any]):
        req_id = params.get("requestId")
        if req_id not in self._pending_requests:
            return

        pending = self._pending_requests.pop(req_id)

        # Response Body via CDP Network.getResponseBody abrufen
        body_text = ""
        try:
            res = await self._send_command("Network.getResponseBody", {"requestId": req_id}, timeout=3.0)
            if res and isinstance(res, dict):
                raw_body = res.get("body", "")
                is_base64 = res.get("base64Encoded", False)
                if is_base64:
                    mime = pending.get("mime_type", "").lower()
                    if any(t in mime for t in ("text", "json", "javascript", "xml", "html", "css", "svg")):
                        try:
                            body_text = base64.b64decode(raw_body).decode("utf-8", errors="replace")
                        except Exception:
                            body_text = raw_body
                    else:
                        body_text = ""
                else:
                    body_text = raw_body
        except Exception:
            body_text = ""

        # Response Headers in Format [{"name": k, "value": v}] formatieren
        raw_resp_headers = pending.get("response_headers", {})
        formatted_headers = [{"name": str(k), "value": str(v)} for k, v in raw_resp_headers.items()]
        content_type = pending.get("mime_type") or raw_resp_headers.get("content-type") or raw_resp_headers.get("Content-Type") or "text/html"

        flow = {
            "id": req_id,
            "transaction": pending.get("transaction") or self.current_transaction,
            "timestamp": pending.get("timestamp", time.time()),
            "url": pending.get("url"),
            "method": pending.get("method", "GET"),
            "headers": pending.get("headers", {}),
            "body": pending.get("body"),
            "status_code": pending.get("status_code", 200),
            "content_type": content_type,
            "response_headers": formatted_headers,
            "response_body": body_text,
            "timing": pending.get("timing"),
            "protocol": pending.get("protocol", "http/1.1")
        }

        self._completed_flows.append(flow)

        # Live HUD Zähler im DOM aktualisieren (rein über CDP, 0% Netzwerk-Traffic!)
        count = len(self._completed_flows)
        asyncio.create_task(self._send_command("Runtime.evaluate", {
            "expression": f"window.__lup_set_har_count && window.__lup_set_har_count({count})",
            "returnByValue": False
        }))

    def _handle_hud_event(self, payload_str: str):
        """Verarbeitet Events aus dem per Runtime.addBinding angebundenen In-Browser HUD."""
        try:
            data = json.loads(payload_str)
            event_type = data.get("type")
            payload = data.get("payload", {})

            if event_type == "transaction_start":
                tx_name = payload.get("transaction_name")
                if tx_name:
                    self.current_transaction = tx_name
                    if tx_name not in self.transactions:
                        self.transactions.append(tx_name)
                    print(f"🏷️ [CDPRecorder] Neue Transaktion aktiv: {tx_name}")

            elif event_type == "assertion_add":
                self.assertions.append(payload)
                self.events.append({
                    "type": "assertion_add",
                    "payload": payload,
                    "time": time.time()
                })
                print(f"🎯 [CDPRecorder] Assertion hinzugefügt: {payload}")

            elif event_type == "note_add":
                self.notes.append(payload)
                self.events.append({
                    "type": "note_add",
                    "payload": payload,
                    "time": time.time()
                })
                print(f"💬 [CDPRecorder] Notiz hinzugefügt: {payload}")

            elif event_type == "stop_recording":
                print("🛑 [CDPRecorder] Aufzeichnung durch In-Browser HUD beendet.")
                self._stopped_by_hud = True

            elif event_type in ("dom_click", "dom_input", "navigation"):
                if self.capture_events:
                    self.events.append({
                        "type": event_type,
                        "payload": payload,
                        "time": time.time()
                    })
                    print(f"🖱️ [CDPRecorder] Event erfasst ({event_type}): {payload.get('selector', payload.get('url', ''))}")

        except Exception as e:
            logger.warning(f"[CDPRecorder] Fehler beim Verarbeiten eines HUD-Events: {e}")

    def add_external_event(self, event_type: str, payload: Dict[str, Any]):
        """Nimmt Events entgegen, die über die REST-API /events eintreffen."""
        self._handle_hud_event(json.dumps({"type": event_type, "payload": payload}))

    def get_status(self) -> Dict[str, Any]:
        return {
            "flows_count": len(self._completed_flows),
            "events_count": len(self.events),
            "transactions": list(self.transactions),
            "stopped": self._stopped_by_hud,
            "active": self._is_running
        }

    def execute_replay_actions(self, actions: List[Dict[str, Any]], step_delay_sec: float = 0.8) -> List[Dict[str, Any]]:
        """
        Führt eine Liste von aufgezeichneten Browser-Events / Aktionen (navigate, click, fill, wait)
        automatisiert über CDP im gestarteten Browser aus, während der Netzwerkverkehr als HAR aufgezeichnet wird.
        """
        if not self._loop or not self._is_running:
            return []

        execution_log: List[Dict[str, Any]] = []
        # Kurz warten bis die initiale Startseite geladen ist
        time.sleep(max(step_delay_sec, 1.0))

        for idx, act in enumerate(actions):
            if not self._is_running:
                break

            raw_type = (act.get("type") or "").lower()
            payload = act.get("payload") if isinstance(act.get("payload"), dict) else act
            selector = payload.get("selector") or act.get("selector") or ""
            url = payload.get("url") or act.get("url") or ""
            value = payload.get("value") if payload.get("value") is not None else act.get("value", "")
            tx_name = payload.get("transaction_name") or act.get("transaction") or ""

            try:
                if raw_type in ("transaction_start", "transaction") and tx_name:
                    self.current_transaction = tx_name
                    if tx_name not in self.transactions:
                        self.transactions.append(tx_name)
                    execution_log.append({"step": idx + 1, "type": "transaction", "status": "ok", "detail": tx_name})
                    continue

                if raw_type in ("navigation", "navigate") and url:
                    parsed_url = urlparse(url)
                    safe_url = f"{parsed_url.scheme}://{parsed_url.netloc}"
                    # Wenn es exakt die initiale Start-URL beim ersten Schritt ist, nicht doppelt navigieren
                    if idx == 0 and url.rstrip("/") == (self.target_url or "").rstrip("/"):
                        execution_log.append({"step": idx + 1, "type": "navigate", "status": "ok", "detail": f"{safe_url} (initial)"})
                        continue
                    fut = asyncio.run_coroutine_threadsafe(
                        self._send_command("Page.navigate", {"url": url}),
                        self._loop
                    )
                    result = fut.result(timeout=5.0)
                    if not result or result.get("errorText"):
                        raise RuntimeError("Navigation failed")
                    time.sleep(max(step_delay_sec, 1.2))
                    execution_log.append({"step": idx + 1, "type": "navigate", "status": "ok", "detail": safe_url})

                elif raw_type in ("dom_input", "fill") and selector:
                    js_expr = f"""
                    (function() {{
                        const sel = {json.dumps(selector)};
                        const val = {json.dumps(str(value))};
                        const el = document.querySelector(sel);
                        if (!el) return {{ ok: false, error: 'Selector not found: ' + sel }};
                        el.focus();
                        el.value = val;
                        el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                        el.dispatchEvent(new Event('change', {{ bubbles: true }}));
                        return {{ ok: true }};
                    }})()
                    """
                    fut = asyncio.run_coroutine_threadsafe(
                        self._send_command("Runtime.evaluate", {"expression": js_expr, "returnByValue": True}),
                        self._loop
                    )
                    result = fut.result(timeout=4.0)
                    remote_value = (result or {}).get("result", {}).get("value", {})
                    if not result or (result or {}).get("exceptionDetails") or (
                        isinstance(remote_value, dict) and not remote_value.get("ok")
                    ):
                        raise RuntimeError("Fill action failed")
                    time.sleep(max(step_delay_sec * 0.6, 0.4))
                    execution_log.append({"step": idx + 1, "type": "fill", "status": "ok", "detail": "Fill-Aktion ausgeführt."})

                elif raw_type in ("dom_click", "click") and selector:
                    js_expr = f"""
                    (function() {{
                        const sel = {json.dumps(selector)};
                        let el = document.querySelector(sel);
                        if (!el) return {{ ok: false, error: 'Selector not found: ' + sel }};
                        el.scrollIntoView({{ block: 'center' }});
                        el.click();
                        return {{ ok: true }};
                    }})()
                    """
                    fut = asyncio.run_coroutine_threadsafe(
                        self._send_command("Runtime.evaluate", {"expression": js_expr, "returnByValue": True}),
                        self._loop
                    )
                    result = fut.result(timeout=4.0)
                    remote_value = (result or {}).get("result", {}).get("value", {})
                    if not result or (result or {}).get("exceptionDetails") or (
                        isinstance(remote_value, dict) and not remote_value.get("ok")
                    ):
                        raise RuntimeError("Click action failed")
                    time.sleep(max(step_delay_sec, 0.9))
                    execution_log.append({"step": idx + 1, "type": "click", "status": "ok", "detail": "Click-Aktion ausgeführt."})

                elif raw_type in ("wait_timeout", "sleep", "wait"):
                    dur_ms = float(payload.get("duration_ms") or act.get("duration_ms") or 1000)
                    wait_s = min(max(dur_ms / 1000.0, 0.2), 5.0)
                    time.sleep(wait_s)
                    execution_log.append({"step": idx + 1, "type": "wait", "status": "ok", "detail": f"{wait_s:.1f}s"})
                else:
                    execution_log.append({
                        "step": idx + 1,
                        "type": raw_type or "unknown",
                        "status": "error",
                        "detail": "Nicht unterstützter Replay-Aktionstyp."
                    })

            except Exception:
                execution_log.append({
                    "step": idx + 1,
                    "type": raw_type or "unknown",
                    "status": "error",
                    "detail": "Aktion fehlgeschlagen; sensible Formwerte wurden nicht protokolliert."
                })

        # Abschließende Wartezeit damit alle ausgelösten XHR/Fetch-Requests sauber abgeschlossen werden
        time.sleep(1.5)
        return execution_log

    def stop(self) -> Dict[str, Any]:
        """Beendet den CDP-Recorder und liefert alle gesammelten Daten."""
        self._is_running = False

        if self._loop and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(self._cleanup_ws(), self._loop)

        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

        return {
            "flows": list(self._completed_flows),
            "transactions": list(self.transactions),
            "assertions": list(self.assertions),
            "events": list(self.events),
            "notes": list(self.notes)
        }

    async def _cleanup_ws(self):
        try:
            if self._ws:
                await self._ws.close()
        except Exception:
            pass
