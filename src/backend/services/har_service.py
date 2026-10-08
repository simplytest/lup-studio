import json
import re
from urllib.parse import urlparse
from typing import Dict, Any, List, Optional


class HarConverterService:
    ASSET_EXTENSIONS = (
        ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico",
        ".css", ".woff", ".woff2", ".ttf", ".eot", ".map"
    )

    TRACKING_DOMAINS = (
        "google-analytics.com", "googletagmanager.com", "sentry.io",
        "hotjar.com", "facebook.net", "doubleclick.net"
    )

    @classmethod
    def convert_har_to_k6(
        cls,
        har_content: str,
        script_name: str = "imported_scenario.js",
        filter_assets: bool = True
    ) -> str:
        """
        Konvertiert ein HAR-JSON-Archiv in ein sauberes, strukturiertes Grafana k6 Skript.
        """
        try:
            har_data = json.loads(har_content) if isinstance(har_content, str) else har_content
        except Exception as e:
            raise ValueError(f"Ungültiges HAR-Format (kein valides JSON): {str(e)}")

        entries = har_data.get("log", {}).get("entries", [])
        if not entries:
            raise ValueError("Das HAR-Archiv enthält keine HTTP-Aufrufe (log.entries ist leer).")

        filtered_requests: List[Dict[str, Any]] = []

        for entry in entries:
            req = entry.get("request", {})
            res = entry.get("response", {})
            url = req.get("url", "")
            method = req.get("method", "GET").upper()

            if not url.startswith("http://") and not url.startswith("https://"):
                continue

            parsed = urlparse(url)
            host = parsed.netloc.lower()
            path = parsed.path.lower()

            # Tracking-Domains filtern
            if any(t in host for t in cls.TRACKING_DOMAINS):
                continue

            # Statische Assets filtern
            if filter_assets and any(path.endswith(ext) for ext in cls.ASSET_EXTENSIONS):
                continue

            headers = {
                h["name"]: h["value"]
                for h in req.get("headers", [])
                if h["name"].lower() in ("content-type", "accept", "user-agent", "authorization")
            }

            post_data = req.get("postData", {}).get("text", "")
            expected_status = res.get("status", 200)

            filtered_requests.append({
                "method": method,
                "url": url,
                "headers": headers,
                "body": post_data,
                "expected_status": expected_status
            })

        if not filtered_requests:
            raise ValueError("Nach dem Filtern der Assets blieben keine relevanten API/HTTP-Aufrufe übrig.")

        return cls._generate_k6_script(filtered_requests, script_name)

    @classmethod
    def _generate_k6_script(cls, requests: List[Dict[str, Any]], script_name: str) -> str:
        code_lines = [
            "// =====================================================================",
            f"// luprunner Studio – Automatisch generiert aus HAR-Archiv ({script_name})",
            f"// Enthaltene Transaktionen: {len(requests)}",
            "// =====================================================================",
            "import http from 'k6/http';",
            "import { check, group, sleep } from 'k6';",
            "",
            "// 1. TEST-KONFIGURATION & SCHWELLENWERTE (OPTIONS)",
            "export const options = {",
            "  vus: 1,",
            "  duration: '30s',",
            "  thresholds: {",
            "    http_req_failed: ['rate<0.01'],",
            "    http_req_duration: ['p(95)<800'],",
            "  },",
            "};",
            "",
            "// 2. SETUP (INITIALISIERUNG): Wird EINMALIG vor dem Testlauf aufgerufen",
            "export function setup() {",
            "  console.log('🚀 [SETUP] Testlauf initialisiert...');",
            "  // Hier können z. B. Testdaten vorbereitet oder globale Logins durchgeführt werden",
            "  return {",
            "    testStartedAt: new Date().toISOString(),",
            "  };",
            "}",
            "",
            "// 3. TEST-BODY (HAUPTTEIL): Wird pro VU und Iteration wiederholt durchlaufen",
            "export default function (data) {"
        ]

        for idx, req in enumerate(requests, 1):
            method = req["method"]
            url = req["url"]
            expected_status = req["expected_status"]
            parsed = urlparse(url)
            step_name = f"Step {idx:02d} - {method} {parsed.path or '/'}"

            code_lines.append(f"  group('{step_name}', function () {{")

            # Headers
            if req["headers"]:
                code_lines.append("    const params = {")
                code_lines.append("      headers: {")
                for k, v in req["headers"].items():
                    safe_v = v.replace("'", "\\'")
                    code_lines.append(f"        '{k}': '{safe_v}',")
                code_lines.append("      },")
                code_lines.append("    };")
            else:
                code_lines.append("    const params = {};")

            # Request Ausführung
            if method == "GET":
                code_lines.append(f"    const response = http.get('{url}', params);")
            elif method in ("POST", "PUT", "PATCH"):
                raw_body = req["body"]
                if raw_body:
                    try:
                        # Prüfen ob valides JSON
                        json.loads(raw_body)
                        code_lines.append(f"    const payload = JSON.stringify({raw_body});")
                    except Exception:
                        safe_body = raw_body.replace("'", "\\'").replace("\n", " ")
                        code_lines.append(f"    const payload = '{safe_body}';")
                else:
                    code_lines.append("    const payload = null;")
                code_lines.append(f"    const response = http.{method.lower()}('{url}', payload, params);")
            elif method == "DELETE":
                code_lines.append(f"    const response = http.del('{url}', null, params);")
            else:
                code_lines.append(f"    const response = http.request('{method}', '{url}', null, params);")

            # Checks
            code_lines.append("    check(response, {")
            code_lines.append(f"      'Status ist {expected_status}': (r) => r.status === {expected_status},")
            code_lines.append("      'Latenz < 1000ms': (r) => r.timings.duration < 1000,")
            code_lines.append("    });")
            code_lines.append("    sleep(1);")
            code_lines.append("  });")
            code_lines.append("")

        code_lines.append("}")
        code_lines.append("")
        code_lines.append("// 4. TEARDOWN (CLEANUP): Wird EINMALIG nach Abschluss des Testlaufs aufgerufen")
        code_lines.append("export function teardown(data) {")
        code_lines.append("  console.log(`🏁 [TEARDOWN] Testlauf beendet. Gestartet um: ${data.testStartedAt}`);")
        code_lines.append("  // Hier können Aufräumarbeiten, Abmeldungen oder Abschluss-Aktionen ausgeführt werden")
        code_lines.append("}")
        return "\n".join(code_lines)
