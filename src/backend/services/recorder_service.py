from urllib.parse import urlparse
import httpx


class RecorderService:
    @staticmethod
    async def record_url_to_k6(
        url: str,
        name: str = "recorded_flow.js",
        vus: int = 1,
        duration: str = "10s",
        think_time: float = 1.0
    ) -> str:
        """
        Analysiert eine Ziel-URL live und generiert ein sofort ausführbares Grafana k6 Testskript.
        """
        if not url.startswith("http://") and not url.startswith("https://"):
            url = f"https://{url}"

        parsed = urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        path = parsed.path if parsed.path else "/"
        if parsed.query:
            path += f"?{parsed.query}"

        # URL live analysieren
        status_code = 200
        content_type = "text/html"
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=8.0) as client:
                resp = await client.get(url, headers={"User-Agent": "luprunner-recorder/2.0"})
                status_code = resp.status_code
                content_type = resp.headers.get("content-type", "text/html")
        except Exception:
            status_code = 200

        k6_code = f"""// =====================================================================
// luprunner Web Studio – Aufgezeichnetes Lastszenario ({name})
// Ziel-URL: {url}
// Status: {status_code} ({content_type})
// =====================================================================
import http from 'k6/http';
import {{ check, group, sleep }} from 'k6';

export const options = {{
  vus: {vus},
  duration: '{duration}',
  thresholds: {{
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800'],
  }},
}};

const BASE_URL = '{origin}';

// 1. SETUP (INITIALISIERUNG): Wird EINMALIG vor dem Teststart ausgeführt
export function setup() {{
  console.log('🚀 [SETUP] Initialisierung des Testlaufs für ' + BASE_URL);
  return {{
    testStartedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
  }};
}}

// 2. TEST-BODY (HAUPTTEIL): Der eigentliche Test, wird von den VUs wiederholt ausgeführt
export default function (data) {{
  group('Step 01 - Navigate to Target', function () {{
    const params = {{
      headers: {{
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7',
      }},
    }};

    const response = http.get(`${{BASE_URL}}{path}`, params);

    check(response, {{
      'Navigation Status {status_code}': (r) => r.status === {status_code},
      'Latenz < 1000ms': (r) => r.timings.duration < 1000,
    }});

    // Künstliche Denkzeit des Nutzers (Think-Time)
    sleep({think_time});
  }});

  group('Step 02 - Follow Up API / Action', function () {{
    const payload = JSON.stringify({{
      client_timestamp: Date.now(),
      action: 'page_interaction'
    }});

    const postParams = {{
      headers: {{
        'Content-Type': 'application/json',
      }},
    }};

    // Optionaler parametrisierter Folgeaufruf (z. B. POST)
    // const postRes = http.post(`${{BASE_URL}}/api/event`, payload, postParams);
    // check(postRes, {{ 'Event Status 200': (r) => r.status === 200 }});

    sleep({think_time});
  }});
}}

// 3. TEARDOWN (CLEANUP): Wird EINMALIG nach Abschluss des Testlaufs ausgeführt
export function teardown(data) {{
  console.log(`🏁 [TEARDOWN] Testlauf beendet für ${{data.baseUrl}}. Start war: ${{data.testStartedAt}}`);
}}
"""
        return k6_code
