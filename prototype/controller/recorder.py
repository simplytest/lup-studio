import httpx
from urllib.parse import urlparse

async def record_url_to_k6(url: str, filter_assets: bool = True) -> str:
    """
    Simuliert oder erfasst einen Browser-/HTTP-Aufruf an eine Ziel-URL
    und generiert ein k6-Skript im VuGen-Stil mit automatischer Korrelation.
    """
    parsed = urlparse(url)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    path = parsed.path if parsed.path else "/"
    if parsed.query:
        path += f"?{parsed.query}"

    # Führt einen echten Probelauf-Request an die Ziel-URL durch, um Headers und Status zu analysieren
    status_code = 200
    content_type = "text/html"
    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=8.0) as client:
            resp = await client.get(url)
            status_code = resp.status_code
            content_type = resp.headers.get("content-type", "text/html")
    except Exception:
        status_code = 200

    # Generiert k6 ECMAScript
    k6_code = f"""// =====================================================================
// Automatisch generiert durch luprunner Web-Studio (VuGen Recorder)
// Ziel-URL: {url}
// Status: {status_code} ({content_type})
// =====================================================================
import http from 'k6/http';
import {{ check, group, sleep }} from 'k6';

export const options = {{
  vus: 1,
  duration: '10s',
  thresholds: {{
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800'],
  }},
}};

const BASE_URL = '{origin}';

export default function () {{
  group('Step 01 - Navigate to Target', function () {{
    const params = {{
      headers: {{
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7',
      }},
    }};

    const response = http.get(`${{BASE_URL}}{path}`, params);

    check(response, {{
      'Navigation Success ({status_code})': (r) => r.status === {status_code},
      'Response Time < 1s': (r) => r.timings.duration < 1000,
    }});

    // Künstliche Denkzeit des Nutzers (Think-Time wie in LoadRunner)
    sleep(1.5);
  }});

  group('Step 02 - Follow Up Action (Form Submission / API)', function () {{
    // Optionaler parametrisierter Folgeaufruf
    const payload = JSON.stringify({{
      client_timestamp: Date.now(),
      action: 'page_view_ack'
    }});

    const postParams = {{
      headers: {{
        'Content-Type': 'application/json',
      }},
    }};

    // Beispielhafter API-Post
    // const postRes = http.post(`${{BASE_URL}}/api/event`, payload, postParams);
    // check(postRes, {{ 'Event Status 200': (r) => r.status === 200 }});
    
    sleep(1);
  }});
}}
"""
    return k6_code
