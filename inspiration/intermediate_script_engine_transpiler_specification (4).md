# Spezifikation: Intermediate Script Engine, Node-RED Flow Studio & Multi-Engine Transpiler

## 1. Systemübersicht & Architektur

Das System stellt eine hersteller- und ausführungsumgebungsunabhängige Plattform bereit. Es ermöglicht drei Wege zur Testerstellung und -pflege:

1. **Automatisierte Erfassung:** Aufzeichnung von CDP-Events und HAR-Netzwerktraffic im Browser mit automatischer Filterung statischer Ressourcen und semantischer Autokorrelation.

2. **Node-RED-inspiriertes Visual Flow Studio:** Interaktiver, node-basierter Flow-Editor mit Ein-/Ausgangs-Ports, Verbindungsdrähten (*Wires*), Verzweigungen (*Switches*), Subflows und Message-Payload-Routing (`msg`).

3. **Manuelles Authoring:** Schnelles Erstellen via Formular-/Tab-Editor mit Templates, Autocomplete und Dry-Runner.

Alle drei Wege transformieren in dasselbe neutrale Zwischenformat (**Intermediate Representation / IR**), das als gerichteter Graph (DAG – Directed Acyclic Graph) organisiert ist.

Die Plattform basiert auf einem **Contract-First Node Plugin Framework**. Die Knotenbibliothek ist modular über klar definierte Interfaces erweiterbar und vereint die Stärken beider Welten (k6 und JMeter), sodass über 99 % aller Enterprise-Lasttest-Anforderungen nativ abgedeckt werden – inklusive nativer Instrumentierung für **Datenpools (Redis, CSV, In-Memory)**, **menschliche Wartezeiten (Think Times)**, **strikte Iterations-Pacing-Modelle**, **Rendezvous-/Synchronisationspunkte** sowie einer **visuellen Live-Ausführungs- und Step-by-Step-Debugging-Engine auf dem Canvas**.

```
   ┌───────────────────────────┐     ┌───────────────────────────┐
   │ Browser Capture (CDP+HAR) │     │ Node-RED Visual Studio    │
   │ - Autocorrelation Diff    │     │ - Node/Wire Canvas (Graph)│
   │ - Dynamic Token Isolator  │     │ - Live-Debug & Step Runner│
   └─────────────┬─────────────┘     └─────────────┬─────────────┘
                 │                                 │
                 └────────────────┬────────────────┘
                                  ▼
              ┌───────────────────────────────────────┐
              │ Intermediate Representation (IR)      │
              │ (DAG Flow Schema: nodes + wires)      │
              │ - msg.payload & msg.vars Context      │
              │ - Breakpoints & Active Node Tracking  │
              │ - Datapools, Waits, Pacing, Samplers  │
              └───────────────────┬───────────────────┘
                                  │
                 ┌────────────────┴────────────────┐
                 ▼                                 ▼
      ┌─────────────────────┐           ┌─────────────────────┐
      │    k6 Transpiler    │           │  JMeter Transpiler  │
      │  (Control-Flow AST) │           │  (Logic Controller) │
      └──────────┬──────────┘           └──────────┬──────────┘
                 │                                 │
                 ▼                                 ▼
      ┌─────────────────────┐           ┌─────────────────────┐
      │ Native k6 Script    │           │ Native .jmx Plan    │
      │ - Group/Branch Funcs│           │ - ThreadGroup/Trees │
      │ - SharedArray/Redis │           │ - CSVDataSet / Timers│
      │ - Monaco JS Editor  │           │ - Headless / GUI    │
      └─────────────────────┘           └─────────────────────┘
```

---

## 2. Modulares Node Plugin Framework (`ILoadNodePlugin`)

Um das System beliebig erweiterbar zu halten und die besten Features aus JMeter und k6 zu vereinen, ist jeder Node als eigenständiges Plugin gekapselt.

### 2.1 Plugin Contract Interface (TypeScript Spezifikation)

```typescript
export type NodeCategory = 'control' | 'sampler' | 'processor' | 'timer' | 'assertion' | 'datapool';

export interface NodePort {
  id: string;
  name: string;
  type: 'flow' | 'error' | 'loop_body' | 'custom';
  description?: string;
}

export interface NodeCapabilities {
  supportsK6: boolean;
  supportsJMeter: boolean;
  minK6Version?: string;
  requiredJMeterPlugins?: string[]; // z. B. ["bzm-parallel", "jpgc-standard", "jpgc-redis"]
}

export interface K6CompileContext {
  registerImport: (moduleName: string, defaultImport?: string, namedImports?: string[]) => void;
  registerGlobalHelper: (name: string, implementationCode: string) => void;
  registerInitCode: (codeSnippet: string) => void;
  resolveVariable: (rawExpr: string) => string;
  getNextNodeId: (currentPortIndex: number) => string | null;
}

export interface JMeterCompileContext {
  createXmlElement: (tagName: string, attributes?: Record<string, string>) => any;
  appendStringProp: (parent: any, name: string, value: string) => void;
  appendBoolProp: (parent: any, name: string, value: boolean) => void;
  appendIntProp: (parent: any, name: string, value: number) => void;
  resolveVariable: (rawExpr: string) => string;
}

export interface StepExecutionContext {
  sessionId: string;
  variables: Record<string, any>;
  lastResponse?: {
    status: number;
    headers: Record<string, string>;
    body: any;
    responseTimeMs: number;
  };
  logger: (level: 'info' | 'warn' | 'error', message: string, payload?: any) => void;
}

export interface StepExecutionResult {
  status: 'SUCCESS' | 'FAILURE' | 'ERROR';
  executionTimeMs: number;
  activatedPortIndex: number;
  updatedVariables: Record<string, any>;
  diagnostics: {
    requestPayload?: any;
    responsePayload?: any;
    extractedValues?: Record<string, any>;
    assertionResults?: Array<{ name: string; passed: boolean; message?: string }>;
  };
}

export interface ILoadNodePlugin<TConfig = any> {
  type: string;
  category: NodeCategory;
  title: string;
  icon: string;
  description: string;
  capabilities: NodeCapabilities;

  configSchema: object;
  inputPorts: NodePort[];
  outputPorts: NodePort[];

  compileK6(ctx: K6CompileContext, config: TConfig): string;
  compileJMeter(ctx: JMeterCompileContext, config: TConfig): any;

  // Direkte Step-by-Step Runtime für das visuelle Debugging
  executeStep(config: TConfig, ctx: StepExecutionContext): Promise<StepExecutionResult>;
}
```

---

## 3. Best-of-Both-Worlds Featurematrix (inkl. Instrumentierung)

| Lasttest-Feature | Herkunft / Vorbild | IR Node-Typ | k6 Transpilierung | JMeter Transpilierung |
| :--- | :--- | :--- | :--- | :--- |
| **Transaction Controller** | JMeter | `transaction` | `group("name", () => { ... })` | `<TransactionController parent="true">` |
| **Parallele Requests** | JMeter (Parallel Cont.) | `parallel-http` | `http.batch([...])` | `bzm - Parallel Controller` |
| **Rendezvous / Synchronisation** | Silk Performer / JMeter | `sync-timer` | Redis Barrier / Wait-Counter | `<SyncTimer>` |
| **Think Time (Pause)** | Silk Performer / k6 | `think-time` | Mathematischer `sleep()` (Gaussian, etc.) | `<GaussianRandomTimer>` / `<UniformRandomTimer>` |
| **Dynamisches Pacing** | Silk Performer / k6 | `pacing` | Delta-Kalkulator vor Loop-Ende | `<ConstantThroughputTimer>` / JSR223 Wait |
| **Datenpool Consumer (Queue/Round-Robin)** | Beide | `datapool-consumer` | `SharedArray` / `redis.rpop()` | `<CSVDataSet>` / `jp@gc - Redis Data Set` |
| **While / Polling-Schleife** | JMeter | `loop-while` | Native JS `while(...) { ... }` | `<WhileController>` |
| **Gewichtete Pfade (Mix)** | Silk Performer / JMeter | `switch-weight` | `Math.random()` Routing-Zweige | `<ThroughputController>` |
| **Datenbank-Last (JDBC)** | JMeter | `jdbc-sampler` | k6 SQL Extension (`xk6-sql`) | `<JDBCSampler>` |
| **gRPC / WebSockets** | Beide | `grpc-request` / `ws-session` | `k6/net/grpc`, `k6/ws` | `<JMeter gRPC Request>` / `<WebSocketSampler>` |
| **Custom Scripting / Code** | Beide | `custom-eval` | Inline ES6 Codeblock | `<JSR223Sampler>` (Groovy) |

---

## 4. Spezifikation der Instrumentierung: Datenpools, Waits & Pacing

### 4.1 Datenpools (`datapool-consumer`)
Unterstützt Shared Round-Robin und Atomic Pop via Redis:
```json
{
  "id": "node_dp_accounts",
  "type": "datapool-consumer",
  "name": "Fetch Test User",
  "source_type": "redis_queue",
  "source_reference": "pool:user_accounts",
  "access_mode": "atomic_pop",
  "variable_mapping": { "username": "user", "password": "pwd" },
  "on_empty": "abort_iteration",
  "wires": [["node_http_post_auth"]]
}
```

### 4.2 Think Times & Pausen (`think-time`)
Simuliert menschliche Verzögerungen:
```json
{
  "id": "node_wait_search",
  "type": "think-time",
  "name": "User Think Time",
  "distribution": "gaussian",
  "gaussian_mean_ms": 2500,
  "gaussian_std_dev_ms": 500,
  "wires": [["node_next_step"]]
}
```

### 4.3 Dynamisches Pacing (`pacing`)
Hält die Zykluszeit einer Iteration konstant ($T_{\text{wait}} = T_{\text{target}} - T_{\text{elapsed}}$):
```json
{
  "id": "node_pacing_cycle",
  "type": "pacing",
  "name": "Maintain 30s Loop Cycle",
  "target_interval_sec": 30.0,
  "start_mark_variable": "__iteration_start_ts",
  "wires": [[]]
}
```

### 4.4 Rendezvous / Synchronisationspunkt (`sync-timer`)
Sammelt VUs für synchrone Peaks:
```json
{
  "id": "node_sync_checkout",
  "type": "sync-timer",
  "name": "Sync Barrier 200 Users",
  "barrier_name": "checkout_rush",
  "required_concurrency": 200,
  "timeout_sec": 45,
  "wires": [["node_http_post_order"]]
}
```

---

## 5. Visual Live Execution, Stepping & Debugger Engine

Um Testflows vor dem Großtest verlässlich abzusichern, implementiert das System einen **interaktiven Flow-Debugger**, der den Flow visualisiert, schrittweise durchläuft und Datenströme auf dem Canvas darstellt.

```
┌────────────────────────────────────────────────────────────────────────┐
│ Debug Toolbar: [▶ Run] [⏸ Pause] [↷ Step Over] [⏹ Stop] | VU: #1 (Debug)│
├────────────────────────────────────────────────────────────────────────┤
│ Canvas Visual State:                                                   │
│                                                                        │
│  [Start] ══(OK)══> ●[GET /login]● ──(Wire Glow)──> [Extract CSRF]      │
│  (Done: 2ms)        (BREAKPOINT: PAUSED)           (Pending)           │
│                     Status: 200 OK | 142ms                             │
│                     res.body: {"_csrf":"ab89..."}                      │
├────────────────────────────────┬───────────────────────────────────────┤
│ Scope & Variables Inspector    │ Live HTTP Traffic Inspector           │
├────────────────────────────────┼───────────────────────────────────────┤
│ Variables:                     │ Request:  GET https://shop.com/login  │
│  ${BASE_URL} = "https://shop.."│ Headers:  Accept: application/json    │
│  ${user}     = "perf_01"       │ ───────────────────────────────────── │
│  ${_csrf}    = "<evaluating>"  │ Response: 200 OK (142 ms, 4.2 KB)     │
│ Context:                       │ Body:     { "_csrf": "ab89f72c..." }  │
│  VU_ID: 1 | Iteration: 1       │ Extracted: _csrf -> "ab89f72c..." (✓) │
└────────────────────────────────┴───────────────────────────────────────┘
```

### 5.1 Debugger-Features & Kontrollfluss

1. **Visuelle Breakpoints (Haltepunkte):**
   * Jeder Node besitzt ein Klick-Badge am oberen Rand, um einen Breakpoint zu setzen (roter Punkt).
   * Erreicht die Ausführung einen Knoten mit aktivem Breakpoint, stoppt der Flow sofort.
   * Der Zustand aller Session-Variablen (`msg.vars`) wird auf dem Canvas eingefroren.

2. **Stepping-Modi:**
   * **Step Into / Step Over (`↷`):** Führt genau den aktuellen Node aus, zeigt das Resultat an und springt zum nächsten verknüpften Knoten (folgt dem aktiven Wire).
   * **Resume (`▶`):** Führt den Test mit normaler Geschwindigkeit weiter bis zum nächsten Breakpoint oder bis zum Flow-Ende.
   * **Step Back / State Snapshot:** Schnappschüsse von Variablen vor jedem Schritt ermöglichen das Einsehen vorheriger Zustände im Verlauf.

3. **Active Wire Glow & State Flow Animation:**
   * Während ein Node arbeitet, pulsiert seine Kontur (blau / amber).
   * Nach erfolgreicher Beendigung leuchtet der aktivierte Ausgangs-Wire animiert auf (*Glow Effect*).
   * Bei Verzweigungen (`switch`, `loop`) wird visuell hervorgehoben, welcher Port gewählt wurde (z. B. grüner Pfad für `200 OK`, roter Pfad für Fehler).

4. **Live Variable Mutation (Hot-Patching):**
   * Während der Debugger pausiert ist, können Variablen in der rechten Inspector-Tabelle per Doppelklick editiert werden (z. B. Ändern eines CSRF-Tokens oder Überschreiben einer URL), um Fehlerszenarien manuell zu provozieren.

### 5.2 Debugger-Protokoll (WebSocket Events)

Das UI kommuniziert während des Debuggings über WebSockets (`/ws/debug/flow`) mit der Engine:

#### Event: Node Execution Trigger (`debug:step`)
```json
{
  "event": "debug:step",
  "session_id": "dbg_sess_99182",
  "node_id": "node_http_get_login"
}
```

#### Event: Node Execution Completed (`debug:node_completed`)
```json
{
  "event": "debug:node_completed",
  "session_id": "dbg_sess_99182",
  "node_id": "node_http_get_login",
  "status": "SUCCESS",
  "duration_ms": 142,
  "activated_port": 0,
  "next_node_ids": ["node_extract_csrf"],
  "response_summary": {
    "status": 200,
    "size_bytes": 4310
  },
  "variable_diff": {
    "__last_status": 200
  }
}
```

#### Event: Breakpoint Reached (`debug:paused`)
```json
{
  "event": "debug:paused",
  "session_id": "dbg_sess_99182",
  "node_id": "node_extract_csrf",
  "reason": "BREAKPOINT",
  "current_scope": {
    "BASE_URL": "https://shop.example.com",
    "user": "perf_user_01",
    "last_res_status": 200
  }
}
```

---

## 6. Datenmodell: Graph-basierte Intermediate Representation (`ir_script.json`)

```json
{
  "ir_version": "2.1.0",
  "metadata": {
    "test_name": "ECommerce_Checkout_Flow",
    "created_at": "2026-10-23T08:00:00Z",
    "base_url": "https://shop.example.com"
  },
  "datapools": [
    {
      "id": "dp_users",
      "type": "redis_queue",
      "key": "queue:perf_users"
    }
  ],
  "nodes": [
    {
      "id": "node_start",
      "type": "start",
      "name": "Begin VU Iteration",
      "x": 80,
      "y": 150,
      "breakpoint": false,
      "wires": [["node_dp_fetch"]]
    },
    {
      "id": "node_dp_fetch",
      "type": "datapool-consumer",
      "name": "Pull Credentials",
      "source_type": "redis_queue",
      "source_reference": "queue:perf_users",
      "access_mode": "atomic_pop",
      "variable_mapping": { "username": "user", "password": "pwd" },
      "x": 260,
      "y": 150,
      "breakpoint": false,
      "wires": [["node_tx_login"]]
    },
    {
      "id": "node_tx_login",
      "type": "transaction",
      "name": "01_User_Login",
      "x": 460,
      "y": 150,
      "breakpoint": false,
      "wires": [["node_http_get_login"]]
    },
    {
      "id": "node_http_get_login",
      "type": "http-request",
      "name": "GET /login",
      "method": "GET",
      "url": "${base_url}/login",
      "headers": {
        "Accept": "text/html,application/xhtml+xml"
      },
      "x": 660,
      "y": 150,
      "breakpoint": true,
      "wires": [["node_extract_csrf"]]
    },
    {
      "id": "node_extract_csrf",
      "type": "extract",
      "name": "Extract CSRF",
      "extractor_type": "regex",
      "expression": "name=\"_csrf\"\\s+value=\"([^\"]+)\"",
      "match_group": 1,
      "target_variable": "extracted_csrf",
      "default_value": "NOT_FOUND",
      "x": 860,
      "y": 150,
      "breakpoint": false,
      "wires": [["node_http_post_auth"]]
    },
    {
      "id": "node_http_post_auth",
      "type": "http-request",
      "name": "POST /api/auth",
      "method": "POST",
      "url": "${base_url}/api/auth",
      "headers": {
        "Content-Type": "application/json",
        "X-CSRF-Token": "${extracted_csrf}"
      },
      "body": {
        "type": "json",
        "content": "{\"username\":\"${user}\",\"password\":\"${pwd}\"}"
      },
      "x": 1060,
      "y": 150,
      "breakpoint": false,
      "wires": [["node_switch_auth"]]
    },
    {
      "id": "node_switch_auth",
      "type": "switch",
      "name": "Check Login Success",
      "property": "msg.res.status",
      "rules": [
        { "operator": "eq", "value": "200", "wire_index": 0 },
        { "operator": "otherwise", "wire_index": 1 }
      ],
      "x": 1280,
      "y": 150,
      "breakpoint": false,
      "wires": [
        ["node_think_search"],
        ["node_log_error"]
      ]
    },
    {
      "id": "node_think_search",
      "type": "think-time",
      "name": "Search Pause",
      "distribution": "gaussian",
      "gaussian_mean_ms": 2500,
      "gaussian_std_dev_ms": 500,
      "x": 1500,
      "y": 120,
      "breakpoint": false,
      "wires": [["node_pacing_cycle"]]
    },
    {
      "id": "node_pacing_cycle",
      "type": "pacing",
      "name": "Pacing: Maintain 15s",
      "cycle_type": "iteration_duration",
      "target_interval_sec": 15.0,
      "start_mark_variable": "__iteration_start_ts",
      "x": 1720,
      "y": 120,
      "breakpoint": false,
      "wires": [[]]
    },
    {
      "id": "node_log_error",
      "type": "assert",
      "name": "Fail Assertion",
      "assert_type": "response_code",
      "expected": "200",
      "abort_on_fail": true,
      "x": 1500,
      "y": 220,
      "breakpoint": false,
      "wires": [[]]
    }
  ]
}
```

---

## 7. Dual-Path Transpiler Spezifikation

### 7.1 k6 Transpiler (DAG $\rightarrow$ JavaScript Control Flow)
* `transaction`-Nodes $\rightarrow$ `group("Name", () => { ... })`
* `parallel-http`-Nodes $\rightarrow$ `http.batch([...])`
* `datapool-consumer`-Nodes $\rightarrow$ `SharedArray` oder Redis-Client
* `think-time`-Nodes $\rightarrow$ `sleep()` mit statistischer Verteilung
* `pacing`-Nodes $\rightarrow$ Delta-Pacing gegen `Date.now()`
* `switch`-Nodes $\rightarrow$ `if/else` Verzweigungen

### 7.2 JMeter Transpiler (DAG $\rightarrow$ JMX XML Tree)
* `transaction`-Nodes $\rightarrow$ `<TransactionController enabled="true">`
* `parallel-http`-Nodes $\rightarrow$ `bzm - Parallel Controller`
* `datapool-consumer`-Nodes $\rightarrow$ `<CSVDataSet>` / `<RedisDataSet>`
* `think-time`-Nodes $\rightarrow$ `<GaussianRandomTimer>` / `<UniformRandomTimer>`
* `pacing`-Nodes $\rightarrow$ `<ConstantThroughputTimer>` / Groovy JSR223
* `switch`-Nodes $\rightarrow$ `<IfController>`

---

## 8. Bidirektionale Synchronisation & Fallback

1. **Graph $\leftrightarrow$ Visual Form View:** Jeder Node kann per Klick im Canvas oder in der tabellarischen Formularansicht editiert werden.
2. **Direct Code Detach:** Umschalten auf Monaco-Editor für k6 oder XML. Manuelle Änderungen markieren das Skript als `code_detached = true`.
3. **JMeter Desktop Launch:** Button *„Open in JMeter Desktop“* erzeugt temporäre `.jmx`, startet den Prozess und re-importiert Modifikationen über einen File-Watcher.

---

## 9. Implementierungsanweisungen für den Agenten

1. **Step 1: Plugin Manager & Interface mit `executeStep` implementieren**
   * Interface `ILoadNodePlugin` erweitern um die Signatur `executeStep()`.
   * Sicherstellen, dass jeder Node-Typ isoliert eine `StepExecutionContext` ausführen kann.

2. **Step 2: WebSocket Debugger Backend (`/ws/debug/flow`)**
   * Zustandsbehafteten Session-Manager für Debug-Sessions mit 1 VU bauen.
   * Befehle `debug:run`, `debug:pause`, `debug:step` und Breakpoint-Registrierung implementieren.

3. **Step 3: Canvas Visuals & Animations (React Flow)**
   * Custom Node Handles mit Status-Indikatoren (Idle, Active, Done, Breakpoint).
   * Animierte SVG-Kanten (*Animated Glowing Wires*) für aktive Datenpfade.
   * Split-Pane Dock für Variablen-Scope und Request/Response-Payload-Inspektion.

4. **Step 4: Transpiler-Pipeline & Validation**
   * Topologische Validierung des DAGs.
   * Generierung von k6 ES6-Modulen und standardkonformem JMeter XML.