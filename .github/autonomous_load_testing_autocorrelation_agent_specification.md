# Technical Specification & Implementation Guide: Autonomous Load Testing & Autocorrelation Agent

## 1. Systemübersicht & Architektur

Dieses Dokument beschreibt die Architektur, Datenverträge und Implementierungsvorgaben für einen autonomen **Lasttest- und Autokorrelations-Agenten**. 

Das System löst das Problem instabiler Protokollaufzeichnungen (HAR), indem es **CDP-Events (Chrome DevTools Protocol)** mit Netzwerk-Proxies koppelt, über einen **automatisierten Headless-Referenzlauf (Dual-Run)** dynamische Werte via Differenzanalyse identifiziert und diese mithilfe eines **lokalen Ollama LLM** semantisch stabilisiert.

```
┌────────────────────────────────────────────────────────┐
│ 1. Dual-Trace Recording (Browser + CDP + Proxy HAR)    │
│    - actions.json (Klicks, Navigation, Inputs)         │
│    - run_1.har (Initialer HTTP-Traffic)                │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ 2. Automated Headless Replay (Playwright / CDP Worker) │
│    - Replay von actions.json im echten Browser         │
│    - run_2.har (Zweiter valider Lauf mit neuen Tokens) │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ 3. Dual-Run Diff & Local Ollama Autocorrelation        │
│    - Struktureller Diff (run_1.har vs. run_2.har)      │
│    - Lokales LLM (Ollama: qwen2.5-coder / llama3.1)    │
│    - Deterministische Verifikation der Extraktoren     │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ 4. Code & Workload Compilation                         │
│    - Target k6 (JS/TS Modules + Scenarios)             │
│    - Target JMeter (JMX XML + Ultimate Thread Groups)  │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ 5. Execution, Edge-Buffering & Clearing House          │
│    - Lokale InfluxDB für 100% Rohdaten (localhost)     │
│    - 10s Live-Downsampling -> Zentrale InfluxDB        │
│    - Post-Processing: Batch Migration & Log Upload     │
└────────────────────────────────────────────────────────┘
```

---

## 2. Capabilities des Agenten

Ein Agent muss folgende Kernfähigkeiten (`Agent Capabilities`) bereitstellen und verifizieren:

1. **Dual-Trace Ingestion & Browser Automation:**
   - Erfassung und strukturierte Speicherung von Low-Level-CDP- und UI-Ereignissen (`actions.json`).
   - Headless-Ausführung von `actions.json` via Playwright/Puppeteer zur deterministischen Erzeugung frischer Session-Zustände (`run_2.har`).

2. **Heuristic Diffing & Token Isolation:**
   - Strukturierter JSON-/Payload-Vergleich von Requests zwischen Lauf 1 und Lauf 2.
   - Sichere Erkennung dynamischer Parameter (CSRF, JWT, Nonces, Session-Cookies, ViewStates) durch Ausschluss statischer Identitäten.

3. **Local LLM Integration (Ollama):**
   - Anbindung an eine lokale Ollama-Instanz (`http://127.0.0.1:11434`) ohne Datenabfluss nach außen.
   - Kontext-Kompression: Extrahieren relevanter Snippets ($\pm 500$ Zeichen um den Match).
   - Structured Output via JSON-Schema für Extraktions- und Ersetzungsregeln.
   - Deterministische Rückprüfung: Jeder LLM-Vorschlag wird vor Übernahme gegen die Rohdaten beider Läufe validiert.

4. **Multi-Engine Target Compilation:**
   - Kompilierung neutraler Abläufe in **Grafana k6** (Scenarios, Checks, dynamische Header/Bodies).
   - Kompilierung in **Apache JMeter** (JMX Test Pläne mit `JSONPostProcessor`, `RegexExtractor`, `UltimateThreadGroup`).

5. **Edge Buffering & Clearing House Lifecycle:**
   - Starten und Verwalten einer lokalen InfluxDB v2 (Docker/Native) für latenzfreies Rohdaten-Logging während des Lasttests.
   - 10-Sekunden-Streaming aggregierter KPIs (Throughput, p95, Error-Rate) an den zentralen Controller.
   - Automatisierte Datenmigration und Bündelung von Gut-/Schlechtfall-Artefakten nach Testende.

---

## 3. Datenverträge & Schnittstellen

### 3.1 Trace Event Manifest (`trace_manifest.json`)
Wird bei der initialen Aufzeichnung erzeugt und bildet die Basis für den Headless-Replay:

```json
{
  "trace_id": "rec-20261022-auth-flow",
  "browser_metadata": {
    "viewport": { "width": 1920, "height": 1080 },
    "user_agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"
  },
  "actions": [
    {
      "step_id": 1,
      "type": "navigate",
      "url": "https://target-app.internal/login"
    },
    {
      "step_id": 2,
      "type": "input",
      "selector": "input[name='username']",
      "value": "performance_tester_01"
    },
    {
      "step_id": 3,
      "type": "input",
      "selector": "input[name='password']",
      "value": "${SECRET_PASSWORD}"
    },
    {
      "step_id": 4,
      "type": "click",
      "selector": "button#submit-btn"
    }
  ],
  "captures": {
    "run_1_har": "captures/run_1.har",
    "run_2_har": "captures/run_2.har"
  }
}
```

### 3.2 Dynamic Correlation Schema (`correlation_rules.json`)
Strukturiertes Ergebnis der Diff- und LLM-Analyse:

```json
{
  "correlation_rules": [
    {
      "rule_id": "corr-csrf-token",
      "target_request": {
        "index": 4,
        "method": "POST",
        "url_pattern": "/login",
        "parameter_location": "BODY_FORM",
        "field_name": "_csrf"
      },
      "source_response": {
        "index": 1,
        "status": 200,
        "content_type": "text/html",
        "extraction_type": "REGEX",
        "expression": "name=\"_csrf\"\\s+value=\"([^\"]+)\"",
        "match_group": 1
      },
      "verification": {
        "verified_against_run1": true,
        "verified_against_run2": true,
        "sample_value_run1": "e4f8a1...b2",
        "sample_value_run2": "99b0c2...f1"
      }
    },
    {
      "rule_id": "corr-jwt-bearer",
      "target_request": {
        "index": 5,
        "method": "GET",
        "url_pattern": "/api/v1/user/profile",
        "parameter_location": "HEADER",
        "field_name": "Authorization",
        "template": "Bearer ${jwtToken}"
      },
      "source_response": {
        "index": 4,
        "status": 200,
        "content_type": "application/json",
        "extraction_type": "JSONPATH",
        "expression": "$.auth.token",
        "match_group": 0
      },
      "verification": {
        "verified_against_run1": true,
        "verified_against_run2": true,
        "sample_value_run1": "eyJhbG...",
        "sample_value_run2": "eyJzY2..."
      }
    }
  ]
}
```

### 3.3 Workload Dispatch Contract (`workload_dispatch.json`)
Vom Orchestrator an den Agenten übergebener Lastauftrag:

```json
{
  "run_id": "run-20261022-8f92a",
  "scheduled_start_utc": "2026-10-22T19:30:00Z",
  "target_engine": "k6",
  "infrastructure": {
    "redis_testdata_url": "redis://redis-cluster.internal:6379/0",
    "central_influx_url": "http://influx-central.internal:8086",
    "central_influx_org": "performance",
    "central_influx_bucket": "load_metrics_central",
    "central_influx_token": "env:SECRET_INFLUX_TOKEN",
    "clearinghouse_upload_url": "http://artifacts.internal:9000/clearinghouse"
  },
  "user_groups": [
    {
      "group_id": "standard_browsing",
      "script_reference": "scripts/login_browse.js",
      "workload_profile": {
        "type": "ramping",
        "start_offset_sec": 0,
        "stages": [
          { "duration_sec": 120, "target_vus": 100 },
          { "duration_sec": 600, "target_vus": 100 },
          { "duration_sec": 60, "target_vus": 0 }
        ]
      },
      "runtime_parameters": {
        "think_time_sec": 2.0,
        "data_queue": "standard_accounts"
      }
    },
    {
      "group_id": "checkout_spike",
      "script_reference": "scripts/checkout.js",
      "workload_profile": {
        "type": "spike",
        "start_offset_sec": 180,
        "stages": [
          { "duration_sec": 30, "target_vus": 300 },
          { "duration_sec": 120, "target_vus": 300 },
          { "duration_sec": 30, "target_vus": 0 }
        ]
      },
      "runtime_parameters": {
        "think_time_sec": 0.5,
        "data_queue": "vip_accounts"
      }
    }
  ]
}
```

---

## 4. Implementierung: Autokorrelation via Dual-Run & Ollama

### 4.1 Der Dual-Run Diffing-Algorithmus

1. **Alignment:** Ordne Request $i$ aus `run_1.har` dem Request $i$ aus `run_2.har` anhand von HTTP-Methode, Pfad und Parameternamen zu.
2. **Kandidaten-Erkennung:** Identifiziere Werte $V_1 \in \text{Req}_{1,i}$ und $V_2 \in \text{Req}_{2,i}$, bei denen $V_1 \ne V_2$, die Mindestlänge $\ge 6$ Zeichen beträgt und die keine trivialen Zähler darstellen.
3. **Producer-Lokalisierung:** Durchsuche die Responses $0 \dots i-1$ aus `run_2.har` nach dem Vorkommen von $V_2$.
4. **Snippet-Isolation:** Schneide maximal $\pm 300$ Zeichen um $V_2$ im Response-Body/Header aus.

### 4.2 Ollama Prompt & Inferenz (Python Referenz)

```python
import json
import re
import requests
from typing import Optional, Dict, Any

class OllamaCorrelator:
    def __init__(self, endpoint: str = "http://127.0.0.1:11434", model: str = "qwen2.5-coder:7b"):
        self.url = f"{endpoint}/api/chat"
        self.model = model

    def deduce_rule(self, response_snippet: str, consumer_request_snippet: str, val_run1: str, val_run2: str) -> Optional[Dict[str, Any]]:
        system_prompt = (
            "You are an expert performance test engineer. Analyze the HTTP response snippet and the subsequent "
            "request snippet. Generate a robust extraction rule (prefer JSONPath for JSON, CSS/Regex for HTML) "
            "to extract the dynamic token. Respond ONLY with a valid JSON object matching the requested schema."
        )

        user_content = f"""
TARGET VALUE IN RUN 1: {val_run1}
TARGET VALUE IN RUN 2: {val_run2}

PRODUCER RESPONSE SNIPPET (RUN 2):
```
{response_snippet}
```

CONSUMER REQUEST SNIPPET (RUN 2):
```
{consumer_request_snippet}
```

JSON SCHEMA:
{{
  "token_name": "string",
  "extraction_type": "JSONPATH" | "REGEX" | "HEADER",
  "expression": "string",
  "match_group": integer,
  "confidence": float
}}
"""

        payload = {
            "model": self.model,
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.0, "top_p": 0.1},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ]
        }

        try:
            res = requests.post(self.url, json=payload, timeout=20)
            res.raise_for_status()
            rule = json.loads(res.json()["message"]["content"])
            return rule
        except Exception as e:
            return None

    def verify_rule(self, raw_body_run1: str, raw_body_run2: str, rule: Dict[str, Any], val_run1: str, val_run2: str) -> bool:
        """Verifiziert deterministisch, dass der Ausdruck in BEIDEN Läufen exakt matcht."""
        extractor_type = rule.get("extraction_type")
        expr = rule.get("expression")

        try:
            if extractor_type == "REGEX":
                m1 = re.search(expr, raw_body_run1)
                m2 = re.search(expr, raw_body_run2)
                group = rule.get("match_group", 1)
                return (m1 is not None and m1.group(group) == val_run1 and
                        m2 is not None and m2.group(group) == val_run2)

            elif extractor_type == "JSONPATH":
                import jsonpath_ng
                jp = jsonpath_ng.parse(expr)
                j1 = json.loads(raw_body_run1)
                j2 = json.loads(raw_body_run2)
                res1 = [m.value for m in jp.find(j1)]
                res2 = [m.value for m in jp.find(j2)]
                return (len(res1) > 0 and str(res1[0]) == val_run1 and
                        len(res2) > 0 and str(res2[0]) == val_run2)
        except Exception:
            return False

        return False
```

---

## 5. Implementierung: Multi-Engine Target Injektion

### 5.1 k6 Generierungs-Muster
Die korrelierten Regeln werden in modularen k6-Code transformiert:

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';

export function executeScenario() {
    // 1. Producer Request
    let res1 = http.get('https://target-app.internal/login');

    // 2. Extraktion (aus korreliertem JSONPath / RegEx)
    let csrfToken;
    let csrfMatch = res1.body.match(/name="_csrf"\s+value="([^"]+)"/);
    if (csrfMatch) {
        csrfToken = csrfMatch[1];
    }

    check(res1, {
        'CSRF token extracted': () => csrfToken !== undefined,
    });

    // 3. Consumer Request mit injiziertem Wert
    let payload = {
        username: 'tester',
        password: 'password',
        _csrf: csrfToken,
    };

    let res2 = http.post('https://target-app.internal/login', payload);

    check(res2, {
        'Login successful': (r) => r.status === 200 || r.status === 302,
    });

    sleep(1);
}
```

### 5.2 JMeter Generierungs-Muster
Einfügen von Post-Processorn in den `.jmx`-XML-Tree:

```xml
<!-- Regex Extractor für HTML/Formulare -->
<RegexExtractor guiclass="RegexExtractorGUI" testclass="RegexExtractor" testname="AutoCorr_CSRF" enabled="true">
  <stringProp name="RegexExtractor.useHeaders">false</stringProp>
  <stringProp name="RegexExtractor.refname">extracted_csrf</stringProp>
  <stringProp name="RegexExtractor.regex">name=&quot;_csrf&quot;\s+value=&quot;([^&quot;]+)&quot;</stringProp>
  <stringProp name="RegexExtractor.template">$1$</stringProp>
  <stringProp name="RegexExtractor.default">NOT_FOUND</stringProp>
  <stringProp name="RegexExtractor.match_number">1</stringProp>
</RegexExtractor>

<!-- Downstream HTTP Sampler nutzt Variable -->
<elementProp name="_csrf" elementType="HTTPArgument">
  <boolProp name="HTTPArgument.always_encode">true</boolProp>
  <stringProp name="Argument.value">${extracted_csrf}</stringProp>
  <stringProp name="Argument.metadata">=</stringProp>
  <boolProp name="HTTPArgument.use_equals">true</boolProp>
  <stringProp name="Argument.name">_csrf</stringProp>
</elementProp>
```

---

## 6. Execution Runtime & Edge-Buffering Lifecycle

Während der Lasttestausführung folgt der Agent einem strikten Lebenszyklus, um das Netzwerk zu schonen und Datenverluste auszuschließen:

```
[ PREPARE ]
  ├── 1. Verzeichnisse anlegen: /tmp/loadtests/<run_id>/
  ├── 2. Lokale InfluxDB (Container) auf localhost:8086 starten
  ├── 3. Testpakete (k6 JS oder JMeter JMX) herunterladen
  └── 4. NTP-Uhrenabgleich & Warten auf scheduled_start_utc
          │
          ▼
[ EXECUTE ]
  ├── 1. Executor starten (k6 / JMeter)
  ├── 2. 100% Rohmetriken fließen nach http://localhost:8086
  └── 3. Live-Downsampler: Liest alle 10s lokale KPIs und sendet
         Aggregat (Throughput, P95, Error-Rate) -> Zentrale InfluxDB
          │
          ▼
[ CLEARING HOUSE ]
  ├── 1. Testprozess stoppt (Erfolg oder Fehler)
  ├── 2. Batch-Export der lokalen Roh-InfluxDB -> Zentrale InfluxDB
  ├── 3. Packen von Logs, JTL, Dumps: <agent_id>_<run_id>_artifacts.tar.gz
  ├── 4. Upload des Archivs an zentralen Objektspeicher
  ├── 5. Lokalen InfluxDB-Container stoppen & /tmp/ Verzeichnis leeren
  └── 6. Statusmeldung an Orchestrator -> Agent wechselt auf IDLE
```

### 6.1 Lokale InfluxDB Initialisierung
```bash
docker run -d \
  --name "influx_local_${RUN_ID}" \
  -p 8086:8086 \
  -v "/tmp/loadtests/${RUN_ID}/influx_data:/var/lib/influxdb2" \
  -e DOCKER_INFLUXDB_INIT_MODE=setup \
  -e DOCKER_INFLUXDB_INIT_USERNAME=agentadmin \
  -e DOCKER_INFLUXDB_INIT_PASSWORD=localpassword123 \
  -e DOCKER_INFLUXDB_INIT_ORG=loadorg \
  -e DOCKER_INFLUXDB_INIT_BUCKET=raw_metrics \
  -e DOCKER_INFLUXDB_INIT_ADMIN_TOKEN=localtoken123 \
  influxdb:2.7-alpine
```

### 6.2 10s-Downsampling Routine (Python Aggregator)
```python
import time
from influxdb_client import InfluxDBClient, Point
from influxdb_client.client.write_api import SYNCHRONOUS

def run_downsampler(run_id: str, agent_id: str, stop_event, central_cfg: dict):
    local_client = InfluxDBClient(url="http://localhost:8086", token="localtoken123", org="loadorg")
    central_client = InfluxDBClient(url=central_cfg["url"], token=central_cfg["token"], org=central_cfg["org"])
    central_writer = central_client.write_api(write_options=SYNCHRONOUS)

    query = '''
    from(bucket: "raw_metrics")
      |> range(start: -15s)
      |> filter(fn: (r) => r._measurement == "http_req_duration" or r._measurement == "http_reqs")
    '''

    while not stop_event.is_set():
        try:
            tables = local_client.query_api().query(query)
            # Berechne aggregierte Metriken
            p95_val = calculate_p95(tables)
            rps_val = calculate_rps(tables)

            point = (Point("aggregated_load_kpi")
                     .tag("run_id", run_id)
                     .tag("agent_id", agent_id)
                     .field("p95_ms", float(p95_val))
                     .field("throughput_rps", float(rps_val)))

            central_writer.write(bucket=central_cfg["bucket"], record=point)
        except Exception:
            pass
        time.sleep(10)
```

### 6.3 Clearing House: Batch Migration der Rohdaten
Nach Beendigung des Testlaufs werden alle lokal gepufferten Datenpunkte in 5.000er-Batches ohne Lastdruck über das Line Protocol in die zentrale InfluxDB übertragen:

```bash
# Export aller Punkte über die lokale API und Batch-Upload
curl -s -G http://localhost:8086/api/v2/query \
  --header "Authorization: Token localtoken123" \
  --data-urlencode 'org=loadorg' \
  --data-urlencode 'query=from(bucket:"raw_metrics") |> range(start: 0)' \
  --header 'Accept: application/csv' | \
python3 /opt/loadtest/tools/line_protocol_migrator.py \
  --target-url "${CENTRAL_INFLUX_URL}" \
  --target-token "${CENTRAL_INFLUX_TOKEN}" \
  --target-bucket "${CENTRAL_INFLUX_BUCKET}"
```

---

## 7. Definition of Done & Abnahmekriterien

Ein Agent gilt als vollständig und integrationsfähig, wenn:

1. [ ] **Dual-Run Replay:** Er ein `actions.json`-Eventmanifest fehlerfrei im Headless-Browser wiederholen und dabei ein deckungsgleiches `run_2.har` aufzeichnen kann.
2. [ ] **Diff-Genauigkeit:** Er alle dynamischen Parameter zwischen Lauf 1 und Lauf 2 automatisiert isoliert, ohne statische Parameter fälschlicherweise als dynamisch zu deklarieren.
3. [ ] **Ollama-Verifikation:** Alle vom LLM generierten Extraktionsausdrücke (JSONPath/Regex) in beiden HAR-Dateien erfolgreich gegengeprüft werden.
4. [ ] **Code-Erzeugung:** Valider, syntaktisch einwandfreier k6- oder JMeter-Code erzeugt wird, der ohne manuelle Nacharbeit ausführbar ist.
5. [ ] **Edge-Buffering & Isolation:** Während des Lastlaufs kein einziger Rohdatenpunkt direkt über das WAN/LAN gesendet wird, sondern ausschließlich im lokalen InfluxDB-Container landet.
6. [ ] **Clearing House:** Nach Laufende sämtliche Rohdaten, JTLs und Logfiles erfolgreich an die zentralen Systeme migriert und die lokalen Mounts rückstandslos bereinigt werden.