import json
from typing import List, Dict, Any
from urllib.parse import urlparse


class K6Generator:
    @staticmethod
    def generate_script(
        flows: List[Dict[str, Any]],
        script_name: str = "user_flow.js",
        target_url: str = "",
        vus: int = 1,
        duration: str = "10s",
        think_time: float = 1.0,
        assertions: List[Dict[str, Any]] = None,
        notes: List[Dict[str, Any]] = None
    ) -> str:
        """
        Wandelt aufgezeichnete HTTP-Flows aus dem Proxy in ein sauberes Grafana k6 Skript um.
        """
        assertions = assertions or []
        notes = notes or []
        if not flows:
            # Fallback wenn keine Requests abgefangen wurden
            return f"""// =====================================================================
// luprunner Studio – Aufgezeichnetes Lastszenario ({script_name})
// Ziel-URL: {target_url}
// =====================================================================
import http from 'k6/http';
import {{ check, group, sleep }} from 'k6';

export const options = {{
  vus: {vus},
  duration: '{duration}',
  thresholds: {{
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1000'],
  }},
}};

// =====================================================================
// DENKZEIT-STRATEGIE (THINK TIME)
// Modi:
//   - 'fixed'     : Feste Schlafdauer (z. B. fixedDuration: 1.0s)
//   - 'recorded'  : Bei der Aufzeichnung gemessene Zeitspanne
//   - 'random'    : Zufällige Denkzeit zwischen randomMin und randomMax
// =====================================================================
export const SLEEP_CONFIG = {{
  mode: 'fixed', // 'fixed' | 'recorded' | 'random'
  fixedDuration: {think_time},
  randomMin: 0.5,
  randomMax: 3.0,
  maxRecordedLimit: 15.0, // Schutz vor zu langen Pausen während der Aufzeichnung
}};

export function getSleepTime(recordedSeconds = {think_time}) {{
  switch (SLEEP_CONFIG.mode) {{
    case 'recorded':
      return Math.min(Math.max(recordedSeconds || SLEEP_CONFIG.fixedDuration, 0.1), SLEEP_CONFIG.maxRecordedLimit);
    case 'random':
      return Number((SLEEP_CONFIG.randomMin + Math.random() * (SLEEP_CONFIG.randomMax - SLEEP_CONFIG.randomMin)).toFixed(2));
    case 'fixed':
    default:
      return SLEEP_CONFIG.fixedDuration;
  }}
}}

export default function () {{
  group('01_Startseite', function () {{
    const res = http.get('{target_url}');
    check(res, {{
      'Status 200': (r) => r.status === 200,
    }});
    sleep(getSleepTime({think_time}));
  }});
}}
"""

        # Bestimme BASE_URL aus erstem Flow oder target_url
        first_url = flows[0].get("url", target_url)
        parsed = urlparse(first_url)
        base_origin = f"{parsed.scheme}://{parsed.netloc}"

        # Flows nach Transaktionen gruppieren
        groups: Dict[str, List[Dict[str, Any]]] = {}
        for f in flows:
            tx = f.get("transaction", "01_Startseite")
            if tx not in groups:
                groups[tx] = []
            groups[tx].append(f)

        # Reale gemessene Denkzeit zwischen Transaktionen berechnen
        group_keys = list(groups.keys())
        recorded_sleeps: Dict[str, float] = {}
        for idx, tx_name in enumerate(group_keys):
            tx_flows = groups[tx_name]
            recorded_sec = think_time

            if idx < len(group_keys) - 1:
                next_tx_name = group_keys[idx + 1]
                next_tx_flows = groups[next_tx_name]
                end_ts = tx_flows[-1].get("timestamp")
                next_start_ts = next_tx_flows[0].get("timestamp")
                if end_ts and next_start_ts and next_start_ts > end_ts:
                    diff = next_start_ts - end_ts
                    recorded_sec = round(min(max(diff, 0.1), 60.0), 2)
            recorded_sleeps[tx_name] = recorded_sec

        groups_code = []
        for tx_name, tx_flows in groups.items():
            tx_block = [f"  group('{tx_name}', function () {{"]

            # Notizen auf Gruppenebene / vor Aktionen einfügen (sofern nicht bereits an Flow gebunden)
            tx_notes = [n.get("note") for n in notes if n.get("transaction") == tx_name]
            for tn in tx_notes:
                if tn and not any(f.get("note") == tn for f in tx_flows):
                    clean_tn = " ".join(tn.split()).replace("\n", " ").strip()
                    if clean_tn:
                        tx_block.append(f"    // 💬 Notiz: {clean_tn}")
            
            # Relevante Flows filtern (z.B. statische Assets reduzieren, HTML/API fokussieren)
            for idx, flow in enumerate(tx_flows):
                if flow.get("note"):
                    clean_fn = " ".join(str(flow["note"]).split()).replace("\n", " ").strip()
                    if clean_fn:
                        tx_block.append(f"    // 💬 Notiz: {clean_fn}")

                method = flow.get("method", "GET").upper()
                url = flow.get("url", "")
                status_code = flow.get("status_code", 200)
                body = flow.get("body")
                headers = flow.get("headers", {})

                # Nur wichtige Header übernehmen
                safe_headers = {}
                for h_name in ["content-type", "accept", "user-agent", "authorization"]:
                    if h_name in headers:
                        safe_headers[h_name] = headers[h_name]

                var_name = f"res_{idx + 1}" if len(tx_flows) > 1 else "res"

                if safe_headers:
                    formatted_headers = ",\n        ".join(f"'{k}': {json.dumps(v)}" for k, v in safe_headers.items())
                    tx_block.append(f"    const params_{idx + 1} = {{")
                    tx_block.append(f"      headers: {{\n        {formatted_headers},\n      }},")
                    tx_block.append(f"    }};")
                else:
                    tx_block.append(f"    const params_{idx + 1} = {{}};")

                if method == "GET":
                    tx_block.append(f"    const {var_name} = http.get('{url}', params_{idx + 1});")
                elif method == "POST":
                    body_param = json.dumps(body) if body else "null"
                    tx_block.append(f"    const {var_name} = http.post('{url}', {body_param}, params_{idx + 1});")
                elif method == "PUT":
                    body_param = json.dumps(body) if body else "null"
                    tx_block.append(f"    const {var_name} = http.put('{url}', {body_param}, params_{idx + 1});")
                elif method == "DELETE":
                    tx_block.append(f"    const {var_name} = http.del('{url}', null, params_{idx + 1});")
                else:
                    tx_block.append(f"    const {var_name} = http.request('{method}', '{url}', null, params_{idx + 1});")

                # Check auf Status-Code & Latenz
                tx_block.append(f"    check({var_name}, {{")
                tx_block.append(f"      'Status ist {status_code}': (r) => r.status === {status_code},")
                tx_block.append(f"      'Latenz < 1500ms': (r) => r.timings.duration < 1500,")

                # Assertions nur beim ersten (Haupt-)Request der Transaktionsgruppe platzieren
                if idx == 0:
                    matching_assertions = [a for a in assertions if a.get("transaction") == tx_name]
                    for a in matching_assertions:
                        raw_text = a.get("text", "")
                        # Whitespace & Zeilenumbrüche normalisieren, damit kein JS-Syntaxfehler entsteht
                        clean_text = " ".join(raw_text.split()).replace("'", "\\'")
                        if clean_text:
                            tx_block.append(f"      'Enthält \"{clean_text}\"': (r) => r.body && r.body.replace(/\\s+/g, ' ').includes('{clean_text}'),")

                tx_block.append(f"    }});")
                tx_block.append("")

            group_sleep = recorded_sleeps.get(tx_name, think_time)
            tx_block.append(f"    // Denkzeit des Nutzers (Strategie konfigurierbar in SLEEP_CONFIG)")
            tx_block.append(f"    sleep(getSleepTime({group_sleep}));")
            tx_block.append(f"  }});")
            tx_block.append("")
            groups_code.append("\n".join(tx_block))

        all_groups_str = "\n".join(groups_code)

        k6_script = f"""// =====================================================================
// luprunner Studio – Aufgezeichneter k6 User Flow ({script_name})
// Ziel: {target_url}
// Aufgezeichnete Requests: {len(flows)}
// Transaktionsgruppen: {len(groups)}
// =====================================================================
import http from 'k6/http';
import {{ check, group, sleep }} from 'k6';

export const options = {{
  vus: {vus},
  duration: '{duration}',
  thresholds: {{
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1200'],
  }},
}};

const BASE_URL = '{base_origin}';

// =====================================================================
// DENKZEIT-STRATEGIE (THINK TIME)
// Modi:
//   - 'fixed'     : Feste Schlafdauer (z. B. fixedDuration: 1.0s)
//   - 'recorded'  : Bei der Aufzeichnung gemessene Zeitspanne
//   - 'random'    : Zufällige Denkzeit zwischen randomMin und randomMax
// =====================================================================
export const SLEEP_CONFIG = {{
  mode: 'fixed', // 'fixed' | 'recorded' | 'random'
  fixedDuration: {think_time},
  randomMin: 0.5,
  randomMax: 3.0,
  maxRecordedLimit: 15.0, // Schutz vor zu langen Pausen während der Aufzeichnung
}};

export function getSleepTime(recordedSeconds = {think_time}) {{
  switch (SLEEP_CONFIG.mode) {{
    case 'recorded':
      return Math.min(Math.max(recordedSeconds || SLEEP_CONFIG.fixedDuration, 0.1), SLEEP_CONFIG.maxRecordedLimit);
    case 'random':
      return Number((SLEEP_CONFIG.randomMin + Math.random() * (SLEEP_CONFIG.randomMax - SLEEP_CONFIG.randomMin)).toFixed(2));
    case 'fixed':
    default:
      return SLEEP_CONFIG.fixedDuration;
  }}
}}

export function setup() {{
  console.log('🚀 [SETUP] Initialisierung des Testlaufs für ' + BASE_URL);
  return {{
    startedAt: new Date().toISOString(),
    baseUrl: BASE_URL
  }};
}}

export default function (data) {{
{all_groups_str}}}

export function teardown(data) {{
  console.log('🏁 [TEARDOWN] Testlauf beendet für ' + data.baseUrl);
}}
"""
        return k6_script
