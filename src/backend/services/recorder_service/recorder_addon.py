import json
import os
import time
from urllib.parse import urlparse
from mitmproxy import http


IGNORE_HOST_PATTERNS = [
    "safebrowsing.googleapis.com",
    "clients2.google.com",
    "optimizationguide-pa.googleapis.com",
    "accounts.google.com",
    "clients1.google.com",
    "content-autofill.googleapis.com",
    "update.googleapis.com",
    "translate.googleapis.com",
    "gvt1.com",
]

IGNORE_EXTENSIONS = (
    ".woff", ".woff2", ".ttf", ".eot", ".ico",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg",
    ".mp4", ".webm", ".mp3", ".wav",
    ".map"
)


class LupRecorderAddon:
    def __init__(self):
        self.output_path = os.environ.get("LUP_RECORD_OUTPUT_PATH", "/tmp/lup_recorded_flows.json")
        self.hud_path = os.environ.get("LUP_HUD_PATH", "")
        filters_json = os.environ.get("LUP_DOMAIN_FILTERS", "[]")
        try:
            self.domain_filters = json.loads(filters_json)
        except Exception:
            self.domain_filters = []

        self.hud_code = ""
        if self.hud_path and os.path.exists(self.hud_path):
            with open(self.hud_path, "r", encoding="utf-8") as f:
                self.hud_code = f.read()

        self.active_transaction = "01_Startseite"
        self.transactions = ["01_Startseite"]
        self.assertions = []
        self.events = []
        self.flows = []
        self.stopped = False

        self.save_state()
        print(f"🎬 [LupRecorderAddon] Initialisiert. Output: {self.output_path}")

    def save_state(self):
        try:
            state = {
                "active_transaction": self.active_transaction,
                "transactions": self.transactions,
                "assertions": self.assertions,
                "events_count": len(self.events),
                "events": self.events,
                "flows_count": len(self.flows),
                "flows": self.flows,
                "assertions_list": self.assertions,
                "stopped": self.stopped,
                "updated_at": time.time()
            }
            tmp_path = self.output_path + ".tmp"
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump(state, f, indent=2)
            os.replace(tmp_path, self.output_path)
        except Exception as e:
            print(f"⚠️ [LupRecorderAddon] Fehler beim Speichern: {e}")

    def handle_event(self, event_type: str, payload: dict):
        self.events.append({
            "type": event_type,
            "payload": payload,
            "timestamp": time.time()
        })

        if event_type == "transaction_start":
            tx_name = payload.get("transaction_name")
            if tx_name:
                self.active_transaction = tx_name
                if tx_name not in self.transactions:
                    self.transactions.append(tx_name)
                print(f"🏷️ [LupRecorderAddon] Neue Transaktion: {tx_name}")

        elif event_type == "assertion_add":
            self.assertions.append(payload)
            print(f"✅ [LupRecorderAddon] Assertion hinzugefügt: {payload.get('text', '')}")

        elif event_type == "stop_recording":
            self.stopped = True
            print("🛑 [LupRecorderAddon] Aufzeichnung beendet via In-Browser HUD.")

        self.save_state()

    def request(self, flow: http.HTTPFlow):
        # 1. Interne HUD-Events abfangen
        if "/__lup_recorder_event" in flow.request.path:
            if flow.request.method == "OPTIONS":
                flow.response = http.Response.make(
                    204,
                    b"",
                    {
                        "Access-Control-Allow-Origin": "*",
                        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                        "Access-Control-Allow-Headers": "*",
                    }
                )
                return

            try:
                raw_body = flow.request.get_text()
                data = json.loads(raw_body)
                event_type = data.get("type", "")
                payload = data.get("payload", {})
                self.handle_event(event_type, payload)
            except Exception as e:
                print(f"⚠️ [LupRecorderAddon] Event-Parsing-Fehler: {e}")

            flow.response = http.Response.make(
                200,
                b'{"status":"ok"}',
                {
                    "Content-Type": "application/json",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Headers": "*",
                }
            )
            return

    def response(self, flow: http.HTTPFlow):
        # Ignoriere interne Event-Calls
        if "/__lup_recorder_event" in flow.request.path:
            return

        # 1. CSP Header entfernen, damit das LuP Floating Dock in allen Domains ungehindert läuft
        for h in [
            "content-security-policy",
            "content-security-policy-report-only",
            "x-content-security-policy",
            "x-webkit-csp"
        ]:
            flow.response.headers.pop(h, None)

        # 2. HTML Injection: LuP Floating HUD in alle text/html Seiten vor </body> einfügen
        content_type = flow.response.headers.get("content-type", "").lower()
        if "text/html" in content_type and flow.response.status_code == 200 and self.hud_code:
            try:
                flow.response.decode()
                body_text = flow.response.text
                if body_text and "lup-recording-dock-host" not in body_text:
                    injection = f"\n<!-- LuP Studio Recorder In-Browser HUD -->\n<script id=\"__lup_hud_injected\">\n{self.hud_code}\n</script>\n"
                    if "</body>" in body_text:
                        flow.response.text = body_text.replace("</body>", f"{injection}</body>", 1)
                    elif "</html>" in body_text:
                        flow.response.text = body_text.replace("</html>", f"{injection}</html>", 1)
                    else:
                        flow.response.text = body_text + injection
            except Exception as e:
                # Fallback falls Dekodierung fehlschlägt
                pass

        # 3. HTTP Request für k6 Script erfassen
        host = flow.request.host.lower()
        path = flow.request.path.lower()

        # Telemetrie und interne Server ignorieren
        if any(ignored in host for ignored in IGNORE_HOST_PATTERNS):
            return
        if host in ("127.0.0.1", "localhost") and flow.request.port in (9100, 9880):
            return
        if any(path.endswith(ext) for ext in IGNORE_EXTENSIONS):
            return

        # Domain-Filter anwenden (wenn konfiguriert)
        if self.domain_filters:
            clean_host = host.split(":")[0].strip()
            matches = False
            for f in self.domain_filters:
                clean_f = f.lower().replace("https://", "").replace("http://", "").split("/")[0].split(":")[0].strip()
                if clean_f and (clean_f == clean_host or clean_f in clean_host or clean_host in clean_f):
                    matches = True
                    break
            if not matches:
                return

        # Request-Header erfassen
        req_headers = {}
        for k, v in flow.request.headers.items():
            if k.lower() not in ("proxy-connection", "proxy-authorization"):
                req_headers[k.lower()] = v

        req_body = None
        if flow.request.method in ("POST", "PUT", "PATCH"):
            try:
                req_body = flow.request.get_text()
                if req_body and len(req_body) > 200000:
                    req_body = req_body[:200000] # Obergrenze gegen riesige Blobs
            except Exception:
                req_body = None

        # Response-Header erfassen
        resp_headers = []
        for k, v in flow.response.headers.items():
            resp_headers.append({"name": k, "value": v})

        # Response-Body erfassen (für HAR Studio Detail-Inspektor und Token-Korrelationen)
        resp_body = ""
        try:
            if any(t in content_type for t in ("text/", "json", "xml", "javascript")):
                text = flow.response.get_text()
                if text and len(text) <= 300000:
                    resp_body = text
        except Exception:
            resp_body = ""

        flow_entry = {
            "method": flow.request.method,
            "url": flow.request.pretty_url,
            "status_code": flow.response.status_code,
            "headers": req_headers,
            "body": req_body,
            "response_headers": resp_headers,
            "response_body": resp_body,
            "content_type": content_type,
            "transaction": self.active_transaction,
            "timestamp": time.time()
        }

        self.flows.append(flow_entry)
        self.save_state()

    def done(self):
        """Wird aufgerufen wenn mitmdump beendet wird. Garantiert das finale Schreiben."""
        self.save_state()


addons = [
    LupRecorderAddon()
]

