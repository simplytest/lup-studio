# Technical Specification: Dynamic Autocorrelation Engine (CDP, Dual-Run & Local Ollama LLM)

## 1. Systemübersicht & Zielsetzung

Die Autokorrelations-Engine löst das Problem instabiler Protokollaufzeichnungen (HAR-Dateien). Da dynamische Tokens (CSRF, JWT, Nonces, Session-IDs, ViewStates) unkorrelierte HTTP-Skripte bereits beim zweiten Aufruf fehlschlagen lassen, nutzt diese Engine ein **Dual-Run-Diff-Verfahren** in Verbindung mit semantischer Analyse über ein **lokales Ollama LLM**.

```
┌────────────────────────────────────────────────────────┐
│ 1. Dual-Trace Ingestion (Browser + CDP + Proxy)        │
│    - actions.json (Klicks, Navigation, Inputs)         │
│    - run_1.har (Initialer Netzwerk-Traffic)            │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ 2. Automated Headless Replay                           │
│    - Replay von actions.json im echten Headless Chrome │
│    - run_2.har (Zweiter valider Lauf mit neuen Tokens) │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ 3. Structural Diff & Token Isolation                   │
│    - Vergleicht Requests aus run_1.har und run_2.har   │
│    - Isoliert exakt die geänderten Werte               │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ 4. Semantic Resolution via Local Ollama LLM            │
│    - Modell: qwen2.5-coder:7b / llama3.1:8b (Lokal)    │
│    - Generiert JSONPath / Regex / Boundary-Regel       │
│    - Deterministische Rückprüfung gegen beide HARs     │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ Output: Validierter Korrelationsplan (Ruleset)         │
└────────────────────────────────────────────────────────┘
```

---

## 2. Phase 1: Dual-Trace Capture & Replay

### 2.1 Trace Manifest (`trace_manifest.json`)
Während der Aufzeichnung im Browser werden neben dem HTTP-Traffic (`run_1.har`) alle Interaktionen über das Chrome DevTools Protocol (CDP) erfasst:

```json
{
  "trace_id": "trace-auth-20261022",
  "browser_metadata": {
    "viewport": { "width": 1920, "height": 1080 },
    "user_agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"
  },
  "actions": [
    {
      "step_id": 1,
      "type": "navigate",
      "url": "https://target-system.internal/login"
    },
    {
      "step_id": 2,
      "type": "input",
      "selector": "input[name='username']",
      "value": "perf_user_01"
    },
    {
      "step_id": 3,
      "type": "input",
      "selector": "input[name='password']",
      "value": "${SECRET_USER_PWD}"
    },
    {
      "step_id": 4,
      "type": "click",
      "selector": "button#login-submit"
    }
  ]
}
```

### 2.2 Automatisierter Headless Replay
1. Ein integrierter Playwright-/CDP-Worker lädt `trace_manifest.json`.
2. Er führt den Ablauf im Headless-Chromium deterministisch aus.
3. Der Netzwerkverkehr wird via Proxy in `run_2.har` gespeichert.
4. *Bedingung:* Lauf 2 muss gültige Serverantworten (200/302) liefern.

---

## 3. Phase 2: Structural Diffing & Candidate Extraction

1. **Request Alignment:** Request $i$ aus `run_1.har` wird mit Request $i$ aus `run_2.har` abgeglichen (Methode, URI-Pfad, Parameter-Keys).
2. **Wert-Differenzierung:**
   - Parameter $P$ hat in Lauf 1 den Wert $V_1$ und in Lauf 2 den Wert $V_2$.
   - Falls $V_1 \ne V_2$, Länge $\ge 6$ Zeichen und $P$ kein bekannter Systemzeitstempel ist $\rightarrow$ **Kandidat für dynamischen Wert**.
3. **Producer-Suche:**
   - Durchsuche alle HTTP-Responses $0 \dots i-1$ aus `run_2.har` nach dem Vorkommen von $V_2$ (Headers, Cookies, Body).
   - Schneide bei Treffer ein Kontextfenster von $\pm 300$ Zeichen um den Fundort aus (`producer_snippet`).

---

## 4. Phase 3: Lokale Ollama LLM-Inferenz

### 4.1 Inferenz-Schnittstelle (`POST /api/chat`)
Die Inferenz erfolgt streng lokal über die Ollama API (`http://127.0.0.1:11434`):

```json
{
  "model": "qwen2.5-coder:7b",
  "stream": false,
  "format": "json",
  "options": {
    "temperature": 0.0,
    "top_p": 0.1
  },
  "messages": [
    {
      "role": "system",
      "content": "You are an automated load test correlation engine. Given a producer response snippet and a consumer request snippet, determine the exact extraction rule. Always prioritize JSONPath for JSON payloads, CSS selectors/robust Regex for HTML. Output strict JSON matching the schema."
    },
    {
      "role": "user",
      "content": "VALUE_RUN_1: token_abc123\nVALUE_RUN_2: token_xyz789\n\nPRODUCER_RESPONSE (RUN 2):\n{\"status\":\"ok\",\"session\":{\"csrf\":\"token_xyz789\",\"expires\":1800}}\n\nCONSUMER_REQUEST (RUN 2):\nPOST /api/checkout\nHeaders: X-CSRF-Token: token_xyz789"
    }
  ]
}
```

### 4.2 Strenges JSON-Output-Schema
```json
{
  "token_name": "csrfToken",
  "source_location": "BODY",
  "extraction_type": "JSONPATH",
  "expression": "$.session.csrf",
  "match_group": 0,
  "replacement_strategy": {
    "target_location": "HEADER",
    "header_name": "X-CSRF-Token",
    "template": "${csrfToken}"
  },
  "confidence": 0.99
}
```

---

## 5. Phase 4: Deterministische Regelverifikation & Fallback

Bevor eine Regel in das endgültige Skript übernommen wird, führt die Engine zwingend folgenden Check aus:

```python
def verify_extraction_rule(rule: dict, body_run1: str, body_run2: str, val1: str, val2: str) -> bool:
    expr = rule["expression"]
    ext_type = rule["extraction_type"]

    try:
        if ext_type == "REGEX":
            import re
            m1 = re.search(expr, body_run1)
            m2 = re.search(expr, body_run2)
            grp = rule.get("match_group", 1)
            return (m1 and m2 and m1.group(grp) == val1 and m2.group(grp) == val2)
        elif ext_type == "JSONPATH":
            import json, jsonpath_ng
            jp = jsonpath_ng.parse(expr)
            r1 = [m.value for m in jp.find(json.loads(body_run1))]
            r2 = [m.value for m in jp.find(json.loads(body_run2))]
            return (len(r1) > 0 and len(r2) > 0 and str(r1[0]) == val1 and str(r2[0]) == val2)
    except Exception:
        return False
    return False
```

* **Fallback-Strategie:** Scheitert die Inferenz oder die Verifikation, generiert die Engine automatisch eine konservative Boundary-Regex (z. B. `prefix + (.*?) + suffix`) oder markiert das Token für manuelle Reviews.

---

## 6. Output Contract: `correlation_rules.json`

```json
{
  "correlation_rules": [
    {
      "rule_id": "rule_01_csrf",
      "token_name": "csrfToken",
      "producer_step": 1,
      "consumer_step": 4,
      "extraction_type": "REGEX",
      "expression": "name=\"_csrf\"\\s+value=\"([^\"]+)\"",
      "match_group": 1,
      "replacement": {
        "location": "BODY_FORM",
        "key": "_csrf"
      },
      "verified": true
    }
  ]
}
```