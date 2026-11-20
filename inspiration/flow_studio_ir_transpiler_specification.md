# Spezifikation: luprunner Flow Studio – Intermediate Representation, Plugin-Nodes & k6-Compiler

**Status:** Entwurf v3 (ersetzt `intermediate_script_engine_transpiler_specification (4).md`)
**Ziel-Branch:** `version-2`
**Bezug:** `../architecture/ARCHITECTURE.md`, `AGENTS.md`, `../architecture/TESTDATA_SPEC.md`, `autocorrelation_engine_specification.md`, `workload_definition_specification.md`

**Änderungen v3:**
- Ziel-Engine ist **ausschließlich k6**. Aus JMeter werden nur die wichtigsten Konzepte übernommen (§5.0). Ein JMeter-Export ist nicht Teil von Version 2; die Plugin-API hält ihn nur optional offen.
- Denkzeiten: pro Wartepunkt wählbar zwischen **aufgezeichnet / keine / zufällig 0–n / fest**, plus flowweite Übersteuerung (§6).
- Testdaten: Datenquellen zentral deklariert, Abruf als Node überall platzierbar, Komfort-Abruf am Sektionsanfang (§7).
- Layout: Canvas horizontal/vertikal und Inspector rechts/unten umschaltbar, **letzte Einstellung persistent** (§10.1).

---

## 0. Leitidee in drei Sätzen

1. **Aussehen wie Node-RED** – moderne Node-Karten, leuchtende Verbindungen, Ports, Live-Animation –, **Semantik wie ein Skript**: strukturierter Ablauf mit klaren Blöcken statt frei verdrahtetem Graph.
2. **Ein Request ist genau eine Karte.** Header, Extraktoren und Prüfungen gehören *in* die Karte (Tabs) – nicht als Dutzende Kindelemente darunter wie in JMeter.
3. **Graphisch zuerst, Code als Ergebnis.** Aus einem neutralen Zwischenformat (IR) entsteht ein lesbares k6-Skript; niemand muss JavaScript können, um einen sauberen Test zu bauen.

### Abgrenzung

| | JMeter | k6 pur | **luprunner Flow Studio** |
| :--- | :--- | :--- | :--- |
| Bedienung | Baum mit Kindelementen | reiner Code | Node-Canvas + Formulare |
| Request-Konfiguration | über 5–15 Kindknoten verstreut | im Code verstreut | **eine Karte, Tabs** |
| Variablen finden | Suche im Baum | Suche im Code | **Variablen-Lineage-Panel** |
| Erweiterbarkeit | Java-Plugins | JS-Module | **JS-Plugins mit festem Interface** |
| Voraussetzung | JMeter-Wissen | JavaScript | **keine Programmierkenntnisse** |

### Bewusste Nicht-Ziele

- **Kein frei verdrahteter Graph** (beliebige Wires, Zyklen, Zusammenführungen). Das führt bei großen Skripten zu genau dem Chaos, das vermieden werden soll.
- **Kein Re-Import von k6-Code ins IR.** Code ist ein Build-Artefakt, „Als Code übernehmen“ ist eine Einbahnstraße.
- **Kein JMeter-Export in Version 2.**
- **Lastprofil/Szenario gehört nicht ins Flow-IR**, sondern in die Workload-/Controller-Spezifikation. Ein Flow beschreibt *was ein virtueller Benutzer tut*, nicht *wie viele es sind*.

---

## 1. Systemübersicht

```mermaid
flowchart LR
    HAR["HAR Studio / Recorder\n(HAR-Rezept + Autokorrelation)"] --> IR
    CANVAS["Flow Studio Canvas\n(Node-Karten, Inspector)"] <--> IR
    TDM["Testdaten / Datapools\n(CSV, Redis-TDM)"] --> IR
    IR["Flow-IR\n(stem.flow.json)"] --> VAL["Validator\n(Struktur, Variablen, Daten)"]
    VAL --> K6C["k6-Compiler"]
    K6C --> K6["stem.js\n+ flow_runtime.js"]
    K6 --> DBG["Flow-Debugger\n(k6, 1 VU, Debug-Hooks)"]
    K6 --> RUN["Lasttest\n(Controller / Agents)"]
    DBG -- "WebSocket" --> CANVAS
    REG["Plugin-Registry\n(builtin + Projekt-Plugins)"] --> CANVAS
    REG --> VAL
    REG --> K6C
```

**Kernprinzipien**

- **Eine Wahrheit:** Das IR ist das Quelldokument. Generierter Code ist ein Build-Artefakt.
- **DOM-freier Kern:** IR-Modell, Validator, Ausdrucks-Übersetzer, Plugins (Compiler-Teil) und Compiler sind reine JS-Module ohne DOM-Zugriff. Sie laufen identisch **im Browser** und **per Node.js in CI/CLI** (`bin/luprun flow compile`).
- **Backend (FastAPI) bleibt schlank:** Speichern, Versionieren (Git), Plugin-Discovery, Artefakt-Hashes, Debug-Session-Orchestrierung.

---

## 2. Das Ausführungsmodell: strukturierter Ablauf

### 2.1 Sektionen & Phasen (Lifecycle)

Jeder Flow bildet den vollständigen Lebenszyklus eines virtuellen Benutzers und des Gesamttests ab (entspricht LoadRunner `vuser_init` / `Action` / `vuser_end` bzw. JMeter `setUp` / `Thread` / `tearDown`):

| Sektion | Phase / Lebenszyklus | Bedeutung | k6 Äquivalent |
| :--- | :--- | :--- | :--- |
| **`setup`** | **Global Setup** | Einmalig vor dem Testlauf (z. B. Daten vorab prüfen, Systemverfügbarkeit, Cache primen). Optional. | `export function setup()` |
| **`init`** | **VU Init** | Einmalig pro virtueller Benutzer beim Start (z. B. Authentifizierung / Login, Berechtigungen laden, Initial-State). | `if (exec.vu.iterationInScenario === 0)` |
| **`action`** / `run` | **VU Run (Hauptschleife)** | Der eigentliche Testfall. Wird von jedem VU in jeder Iteration wiederholt durchlaufen (z. B. Suchen, Warenkorb, Kasse). | `export default function()` |
| **`finish`** | **VU Finish** | Einmalig pro virtueller Benutzer beim Beenden (VU-Ende nach Iterationsziel, Ramp-Down oder Abbruch; z. B. Logout, Session schließen, freigegebene Locks). | `flow_runtime.onVuFinish(() => { ... })` |
| **`teardown`** | **Global Teardown** | Einmalig ganz am Ende des Gesamttests (z. B. Testdaten bereinigen, Status an externes Monitoring melden). Optional. | `export function teardown(data)` |

Auf dem Canvas sind die aktiven Phasen als horizontal oder vertikal angeordnete **Lanes** visualisiert (standardmäßig im Fokus: `init`, `action` und `finish`; `setup` und `teardown` einklappbar/einblendbar).

### 2.2 Schritte und Container

Jede Sektion ist eine **Sequenz von Nodes**. Es gibt zwei Node-Arten:

- **Step-Node:** führt eine Aktion aus (Request, Pause, Datenabruf …), hat genau einen Eingang und einen Ausgang.
- **Container-Node:** besitzt einen oder mehrere **Slots**, die wiederum Sequenzen enthalten (z. B. `if` → Slots `then`/`else`; `loop` → Slot `body`; `transaction` → Slot `body`).

Verzweigungen laufen **immer** am Ende des Containers wieder zusammen. Dadurch ist jeder Flow automatisch ein sauberer Baum – trotzdem sieht er auf dem Canvas aus wie ein moderner Node-RED Flow mit auffächernden und zusammenlaufenden Wires.

```
 ┌─ init (VU Start: Einmalig) ───────────────────────────────────────────┐
 │   ⛁ Testdaten: users  (pro VU)                         📌 angeheftet  │
 │   │                                                                   │
 │   ╔═ Transaktion: 01_Login ═══════════════════════════════════╗       │
 │   ║  ● GET /login            ⤴ csrf   ✓ 200                   ║       │
 │   ║  │                                                        ║       │
 │   ║  ● POST /api/auth        ⤴ token  ✓ 200                   ║       │
 │   ╚═══════════════════════════════════════════════════════════╝       │
 │   │                                                                   │
 │   🕒 Denkzeit  aufgezeichnet 4.2 s                                     │
 └───────────────────────────────────────────────────────────────────────┘
 ┌─ action / run (VU Iterationen: Wiederholend) ─────────────────────────┐
 │   ⛁ Testdaten: products  (pro Iteration)               📌 angeheftet  │
 │   │                                                                   │
 │   ● GET /search?q={{ products.name }}      ✓ 200                       │
 │   │                                                                   │
 │   ◆ Wenn  {{ last.status }} ≠ 200                                     │
 │   ├──── dann ───────────┐        ┌──── sonst ──────────────┐          │
 │   │  ● Log: Suche fehlg.│        │  🕒 Denkzeit 0–3 s      │          │
 │   │  ■ Iteration beenden│        │  ● GET /product/{{id}}  │          │
 │   └──────────┬──────────┘        └────────────┬────────────┘          │
 │              └───────────────┬────────────────┘                       │
 │                              ● GET /cart                              │
 └───────────────────────────────────────────────────────────────────────┘
 ┌─ finish (VU Finish: Einmalig am Ende) ────────────────────────────────┐
 │   ╔═ Transaktion: 99_Logout ══════════════════════════════════╗       │
 │   ║  ● POST /api/logout      ✓ 200 (Session invalidieren)     ║       │
 │   ╚═══════════════════════════════════════════════════════════╝       │
 │   │                                                                   │
 │   ⛁ Testdaten: release users (Rückgabe an Pool)                       │
 └───────────────────────────────────────────────────────────────────────┘
```

### 2.3 Variablen-Scope

- Alle Variablen sind **VU-gebunden**. In `init` gesetzte Werte (z. B. Token) bleiben über alle Iterationen erhalten.
- Variablen aus `setup` sind read-only für alle VUs (`setup`-Return in k6).
- Testdaten stehen unter dem Namen ihrer Datenquelle bereit: `{{ users.user }}`, `{{ products.id }}` (§7).
- Pro Request existiert ein **lokaler Antwort-Kontext** `res` (nur innerhalb der Request-Karte: Extract-/Check-Tabs). Global zusätzlich `last.status`, `last.time`.

---

## 3. Die Request-Karte (Anti-JMeter-Prinzip)

Ein HTTP-Request ist **eine** Node mit Tabs im Inspector. Auf dem Canvas zeigt die Karte eine kompakte Zusammenfassung über Badges.

| Tab | Inhalt | ersetzt in JMeter |
| :--- | :--- | :--- |
| **Request** | Methode, URL, Query, Body (JSON / Form / Raw / Datei) | HTTP Sampler |
| **Header** | Header-Profil (Referenz) + Abweichungen | HTTP Header Manager |
| **Extract** | Liste von Extraktoren → Variablen | Regex/JSON/Boundary Extractor |
| **Checks** | Liste von Prüfungen + Verhalten bei Fehler | Response/JSON/Duration Assertion |
| **Optionen** | Timeout, Redirects, Tags | – |
| **Quelle** | Verknüpfung zum HAR-Eintrag, Original-Request/Response | – |

**Karten-Badges:** `⤴ 2` (Extraktionen), `✓ 3` (Checks), `⚠` (Validierungsproblem), `◎` (Breakpoint). Hover zeigt Details.

> Denkzeiten sind bewusst **nicht** Teil der Request-Karte, sondern eigene, sichtbare `timing.think`-Nodes (§6). So gibt es genau einen Ort für Wartezeiten.

### 3.1 Gegen das ständige Suchen

1. **Header-Profile & Defaults auf Flow-Ebene:** Base-URL, Standard-Header, Cookie-Verhalten, Timeouts werden einmal in den Flow-Einstellungen gepflegt. Karten zeigen nur **Abweichungen**.
2. **Variablen-Lineage-Panel:** Für jede Variable und jede Testdatenspalte: *wo erzeugt / ab wo verfügbar* → *wo verwendet*. Klick springt zur Karte. Unbenutzte Variablen grau, nicht aufgelöste Referenzen rot.
3. **Outline (links, Tree View):** Dieselbe Struktur als Baum (Sektionen → Transaktionen → Requests), synchron mit dem Canvas. Filter nach Typ, URL, Variable.
4. **Fokus-Modus:** Auswahl einer Transaktion dimmt alles andere; Container sind einklappbar (eingeklappt = eine Karte mit Zusammenfassung „7 Requests · 6.3 s Denkzeit“).
5. **Minimap** im Canvas.
6. **Problems-Tab (unten):** Alle Validierungsfehler mit Sprung zur Karte.

---

## 4. Plugin-Framework

Jeder Node-Typ – auch die mitgelieferten – ist ein Plugin mit identischem Interface. Die Tool-Palette wird **ausschließlich** aus der Registry erzeugt.

### 4.1 Plugin-Dateien

```
<name>.plugin.js            Pflicht: Manifest, Schema, Validierung, Compiler (DOM-frei)
<name>.plugin.template.js   Optional: eigener Inspector-Editor (reine Renderfunktion, escapeHtml)
```

Ohne Template-Datei erzeugt das Flow Studio den Inspector **automatisch aus dem `configSchema`** (Formular-Generator). Das entspricht AGENTS.md Regel 1: keinerlei HTML im Plugin-Kern.

### 4.2 Interface (JavaScript, JSDoc-typisiert)

```js
// src/shared/flow/plugins/plugin_api.js
export const PLUGIN_API_VERSION = 1;

/**
 * @typedef {'flow'|'request'|'data'|'timing'|'check'|'code'|'debug'} NodeCategory
 *
 * @typedef {Object} SlotDef                 // nur für Container
 * @property {string} id                     // 'body' | 'then' | 'else' | 'case:*'
 * @property {string} label
 * @property {boolean} [dynamic]             // z. B. Switch-Cases, Gewichtete Pfade
 *
 * @typedef {Object} NodeSummary             // für die Karte auf dem Canvas
 * @property {string} title
 * @property {string} [subtitle]
 * @property {Array<{icon:string,label:string,tone?:string}>} [badges]
 *
 * @typedef {Object} ValidationIssue
 * @property {'error'|'warning'|'info'} severity
 * @property {string} message
 * @property {string} [field]
 */

/**
 * @typedef {Object} FlowNodePlugin
 * @property {number} apiVersion             // muss PLUGIN_API_VERSION entsprechen
 * @property {string} type                   // global eindeutig, z. B. 'http.request'
 * @property {string} version                // SemVer des Plugins
 * @property {NodeCategory} category
 * @property {'step'|'container'} kind
 * @property {string} title
 * @property {string} description
 * @property {string} icon                   // Icon-Name aus dem bestehenden Icon-Set
 * @property {SlotDef[]} [slots]
 * @property {Object} configSchema           // JSON-Schema (Subset) → Formular-Generator + Validierung
 * @property {() => Object} defaults
 * @property {(config:Object) => NodeSummary} summary
 * @property {(config:Object, ctx:ValidateContext) => ValidationIssue[]} [validate]
 * @property {(config:Object) => string[]} [produces]   // erzeugte Variablen (für Lineage)
 * @property {string[]} [requires]           // z. B. ['redis'], ['k6-ext:xk6-sql']
 * @property {(node:IrNode, ctx:K6EmitContext) => void} compileK6
 * @property {(config:Object, fromVersion:string) => Object} [migrate]
 * @property {Object<string, Function>} [targets]       // optionale weitere Engines (später, z. B. 'jmeter')
 */

export function definePlugin(plugin) { /* prüft Pflichtfelder + apiVersion, friert Objekt ein */ return Object.freeze(plugin); }
```

**Verwendete Variablen werden nicht vom Plugin gemeldet**, sondern zentral aus allen `{{ … }}`-Ausdrücken der Config ermittelt (keine Fehlerquelle pro Plugin).

### 4.3 k6-Emit-Kontext (vom Compiler bereitgestellt)

```js
K6EmitContext = {
  line(code),                  // Codezeile im aktuellen Block
  block(header, fn),           // z. B. block('group("01_Login", () =>', () => ...)
  slot(slotId),                // kompiliert die Kinder eines Slots an dieser Stelle
  expr(rawTemplate),           // {{ … }} → JS-Ausdruck (Template-Literal)
  cond(conditionObject),       // strukturierte Bedingung → JS-Ausdruck
  importOnce(module, names),   // Import-Deduplizierung
  initOnce(key, code),         // Init-Code (Modul-Ebene) dedupliziert, z. B. SharedArray
  runtime(name),               // Helfer aus flow_runtime.js referenzieren
  settings,                    // Flow-Einstellungen (read-only), z. B. Denkzeit-Übersteuerung
  nodeId,                      // für Debug-Hooks & Quellmapping
};
```

### 4.4 Discovery & dynamisches Hinzufügen

| Quelle | Pfad | Laden |
| :--- | :--- | :--- |
| Builtin | `src/shared/flow/plugins/builtin/*.plugin.js` | statisch beim Start |
| Projekt | `<projekt>/.luprunner/plugins/*.plugin.js` | `GET /api/flow/plugins` → `import()` |
| Global (Admin) | `<data_dir>/plugins/*.plugin.js` | wie Projekt, nur Admin-verwaltet |

- Die Registry validiert jedes Plugin (`definePlugin`), lehnt doppelte `type`s und falsche `apiVersion` ab und meldet Fehler im Output-Panel.
- Neue Plugins erscheinen **ohne Neustart** in der Palette (Button „Plugins neu laden“ + Datei-Watcher im Backend → WebSocket-Event `flow:plugins_changed`).
- Fehlt beim Öffnen eines Flows ein Plugin, wird die Node als **„unbekannte Node“** (grau, Config unverändert erhalten) angezeigt; Kompilieren ist dann gesperrt.

> **Sicherheit:** Plugins sind ausführbarer Code im Browser und im CLI. Projekt-Plugins müssen pro Projekt explizit aktiviert werden (Einstellung `flow.allow_project_plugins`).

### 4.5 Beispiel-Plugin: Denkzeit

```js
// src/shared/flow/plugins/builtin/think_time.plugin.js
import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

const fmt = (ms) => `${(ms / 1000).toFixed(1).replace('.0', '')} s`;

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'timing.think',
  version: '1.0.0',
  category: 'timing',
  kind: 'step',
  title: 'Denkzeit',
  description: 'Menschliche Pause – aufgezeichnet, keine, zufällig oder fest.',
  icon: 'clock',
  configSchema: {
    type: 'object',
    properties: {
      mode:        { type: 'string', enum: ['recorded', 'none', 'random', 'fixed'], title: 'Modus' },
      recorded_ms: { type: 'integer', minimum: 0, title: 'Aufgezeichnet (ms)', readOnly: true },
      max_ms:      { type: 'integer', minimum: 0, title: 'Zufällig 0 bis (ms)' },
      fixed_ms:    { type: 'integer', minimum: 0, title: 'Fest (ms)' },
    },
    required: ['mode'],
  },
  defaults: () => ({ mode: 'random', max_ms: 3000 }),
  summary: (c) => ({
    title: 'Denkzeit',
    badges: [{
      icon: 'clock',
      label: { recorded: `aufgezeichnet ${fmt(c.recorded_ms ?? 0)}`, none: 'keine', random: `0–${fmt(c.max_ms ?? 0)}`, fixed: fmt(c.fixed_ms ?? 0) }[c.mode],
    }],
  }),
  validate: (c) => (c.mode === 'recorded' && c.recorded_ms == null)
    ? [{ severity: 'error', field: 'mode', message: 'Kein aufgezeichneter Wert vorhanden.' }]
    : [],
  compileK6(node, ctx) {
    ctx.line(`${ctx.runtime('think')}(${JSON.stringify(node.config)});`);   // Übersteuerung wertet flow_runtime zur Laufzeit aus
  },
});
```

---

## 5. Kern-Node-Bibliothek (Builtin-Plugins)

### 5.0 Was aus JMeter übernommen wird – und was nicht

Übernommen werden nur Konzepte, die in der Praxis wirklich gebraucht werden – in vereinfachter Form:

| JMeter-Konzept | luprunner | Form |
| :--- | :--- | :--- |
| Transaction Controller | `flow.transaction` | Container |
| If Controller | `flow.if` (mit Sonst-Zweig) | Container |
| Loop / While / ForEach Controller | `flow.loop` (3 Modi) | Container |
| Once Only Controller | Sektion `init` / `flow.once` | Sektion bzw. Container |
| Switch Controller | `flow.switch` | Container |
| Throughput / Weighted Switch | `flow.weighted` | Container |
| Parallel Controller | `flow.parallel` | Container |
| HTTP Sampler + Header Manager + Extractors + Assertions | `http.request` | **eine Karte** |
| HTTP Request Defaults, Cookie Manager, Header Manager (global) | Flow-Einstellungen + Header-Profile | keine Node |
| User Defined Variables | Flow-Variablen | keine Node |
| CSV Data Set Config | Datenquelle + `data.fetch` (§7) | Deklaration + Node |
| Timer (Constant / Uniform / Gaussian) | `timing.think` (§6) | Node |
| Synchronizing Timer | `timing.rendezvous` | Node |
| Flow Control Action | `flow.stop` | Node |
| JSR223 Sampler | `code.k6` | Experten-Node |

**Bewusst nicht übernommen:** Listener (→ Ergebnisse/Grafana des Controllers), Pre-/Post-Processor-Bäume, Config-Elemente als Baumknoten, Interleave/Random-Order/Runtime-Controller, Module/Include-Controller (→ später als „Subflow“-Plugin), Thread Groups (→ Workload/Controller).

### 5.1 Ablauf (Container)

| Type | Titel | Slots | k6 |
| :--- | :--- | :--- | :--- |
| `flow.transaction` | Transaktion | `body` | `group()` |
| `flow.if` | Wenn / Sonst | `then`, `else` | `if/else` |
| `flow.loop` | Schleife (Anzahl / Solange / Für jedes) | `body` | `for` / `while` (mit Max-Schutz) / `for…of` |
| `flow.once` | Nur einmal pro VU (innerhalb `action`) | `body` | Flag pro VU |
| `flow.switch` | Verzweigung | `case:*`, `default` | `switch` |
| `flow.weighted` | Gewichtete Pfade | `case:*` mit Gewicht | gewichteter Zufall |
| `flow.parallel` | Parallel | `body` (nur `http.request`) | `http.batch()` |

### 5.2 Requests

| Type | Titel | k6 |
| :--- | :--- | :--- |
| `http.request` | HTTP-Request (Karte mit Tabs, §3) | `http.request()` + Runtime-Helfer |

Extraktor-Typen in der Karte: **Boundary (links/rechts)** – empfohlen, robust und einsteigerfreundlich; **JSONPath**; **Regex**; **Header**; **Cookie**.

### 5.3 Daten

| Type | Titel | k6 |
| :--- | :--- | :--- |
| `data.fetch` | Testdaten abrufen (§7) | `SharedArray` bzw. `tdm.js` |
| `data.release` | Testdatensatz zurückgeben / Wert zurückschreiben (§7.4) | `tdm.js` |
| `data.set` | Variablen setzen (Ausdrücke) | Zuweisung |

### 5.4 Timing

| Type | Titel | k6 |
| :--- | :--- | :--- |
| `timing.think` | Denkzeit (§6) | `flow_runtime.think()` |
| `timing.rendezvous` | Rendezvous (Sammelpunkt) | Redis-Barriere über Master-Redis (`requires: ['redis']`) |

**Pacing** ist keine Node, sondern eine Einstellung der Sektion `action` (`keins` / `fest` / `zufällig von–bis`, Zielzeit pro Iteration): Startzeit am Iterationsbeginn, am Ende `sleep(max(0, Ziel − Dauer))`.

### 5.5 Prüfung & Fehlerbehandlung

| Type | Titel | k6 |
| :--- | :--- | :--- |
| `check.assert` | Prüfung (frei stehend, auf Variablen) | `check()` |
| `flow.stop` | Beenden (Iteration / VU / Test) | Runtime-Exception bzw. `exec.test.abort()` |

Jeder Check hat ein Verhalten bei Fehler: `weiter` · `Iteration beenden` · `VU beenden` · `Test abbrechen`. Default auf Flow-Ebene einstellbar.

### 5.6 Code & Debug

| Type | Titel | k6 |
| :--- | :--- | :--- |
| `code.k6` | k6-Codeblock (Experten) | eingebettet |
| `debug.log` | Log-Ausgabe | `console.log` |

`code.k6` ist bewusst als Ausnahme markiert (orange Rahmen) und erhält Zugriff auf `vars` und `res`.

### 5.7 Spätere Plugin-Kandidaten

`flow.subflow` (wiederverwendbare Bausteine), `ws.session`, `grpc.request`, `sql.query` (xk6-sql), `browser.step` (k6 browser), `data.file_upload`.

---

## 6. Denkzeiten

### 6.1 Modi pro Wartepunkt

Jede `timing.think`-Node hat einen Modus, direkt auf der Karte per Badge-Klick umschaltbar:

| Modus | Verhalten | Badge |
| :--- | :--- | :--- |
| `recorded` | exakt der aufgezeichnete Wert | `aufgezeichnet 4.2 s` |
| `none` | keine Pause (0) | `keine` |
| `random` | gleichverteilt zufällig zwischen **0 und n** | `0–3 s` |
| `fixed` | fester Wert | `2 s` |

- Der **aufgezeichnete Wert bleibt immer erhalten** (`recorded_ms`), auch wenn ein anderer Modus gewählt ist – man kann jederzeit zurückschalten.
- Bei `random` wird `n` standardmäßig mit dem aufgezeichneten Wert vorbelegt (falls vorhanden).
- Herkunft der aufgezeichneten Werte: Lücken zwischen Seitenaktionen im HAR/CDP-Event-Strom. Das HAR Studio fügt `timing.think`-Nodes **zwischen Seiten/Transaktionen** ein (nicht zwischen jedem Einzelrequest), Schwellwert konfigurierbar (z. B. ≥ 500 ms).

### 6.2 Übersteuerung auf Flow-Ebene

In den Flow-Einstellungen (und als Schnellumschalter in der Flow-Toolbar):

| Einstellung | Wirkung |
| :--- | :--- |
| `wie konfiguriert` | jede Node nutzt ihren eigenen Modus (Standard) |
| `alle aufgezeichnet` | alle Nodes mit `recorded_ms` nutzen diesen Wert |
| `alle keine` | alle Denkzeiten 0 (Smoke-/Funktionstest) |
| `alle zufällig 0–n` | n = aufgezeichneter Wert × Faktor bzw. fester Maximalwert |
| Faktor | multipliziert jede berechnete Denkzeit (z. B. `0.5×`) |

- Die Übersteuerung wirkt **zur Laufzeit** über `flow_runtime.think()` und kann zusätzlich per Umgebungsvariable (`LUP_THINK_MODE`, `LUP_THINK_FACTOR`) vom Lasttest-Controller gesetzt werden – ohne den Flow zu ändern.
- **Debug-Lauf:** Option „Denkzeiten überspringen“ (Standard: an).
- **Mehrfachauswahl:** markierte Denkzeit-Nodes gemeinsam auf einen Modus setzen.

---

## 7. Testdaten

### 7.1 Grundmodell: Deklarieren – Abrufen – Verwenden

| Schritt | Wo | Zweck |
| :--- | :--- | :--- |
| **Deklarieren** | Flow-Einstellungen → „Testdaten“ | Welche Datenquelle (bestehende Datapools/TDM), welche Spalten, welcher Zugriffsmodus |
| **Abrufen** | `data.fetch`-Node, **überall** im Flow platzierbar | Ab dieser Stelle sind die Werte verfügbar |
| **Verwenden** | in jedem Ausdruck | `{{ users.user }}`, `{{ products.id }}` |

Damit sind beide Wünsche abgedeckt:
- **„Schon am Anfang“** – der häufigste Fall – per Komfortoption (§7.2), ohne dass man sich um die Platzierung kümmern muss.
- **„Überall einfügbar, ab da verfügbar“** – für fortgeschrittene Fälle (z. B. pro Schleifendurchlauf einen neuen Artikel ziehen).

Weil die Deklaration zentral ist, kennt das Studio die Spalten schon vor dem Abruf: **Autovervollständigung** bei `{{ users.` und vollständige **Lineage**.

### 7.2 Abrufzeitpunkt bei der Deklaration

| Abruf | Bedeutung | Darstellung |
| :--- | :--- | :--- |
| `pro VU` | einmal pro VU, z. B. Login-Benutzer | `data.fetch` automatisch am Anfang von `init`, **angeheftet** 📌 |
| `pro Iteration` | neuer Datensatz je Iteration | `data.fetch` automatisch am Anfang von `action`, **angeheftet** 📌 |
| `manuell` | Platzierung durch den Benutzer | `data.fetch` über Palette/„+“ an beliebiger Stelle |

- Angeheftete Nodes sind ganz normale `data.fetch`-Nodes mit `pinned: true` – sie stehen fest am Lane-Anfang. „Lösen“ macht sie frei verschiebbar (Abruf wechselt auf `manuell`).
- Es gibt **nur ein Konzept** (die Node); die Komfortoption setzt sie nur automatisch.

### 7.3 Zugriffsmodi & Verhalten

| Einstellung | Werte |
| :--- | :--- |
| Quelle | CSV (Projekt-Datei) · Redis-TDM-Pool |
| Modus | `sequenziell` · `zufällig` · `eindeutig` (Datensatz wird exklusiv vergeben – nur Redis, agentübergreifend) |
| Wenn leer | `von vorn beginnen` · `Iteration beenden` · `VU beenden` · `Test abbrechen` |
| Spalten | aus Quelle gelesen, optional umbenennbar |

### 7.4 Zurückgeben & Zurückschreiben (`data.release`)

- **Zurückgeben:** Ein `eindeutig` vergebener Datensatz wird wieder freigegeben (z. B. am Ende der Iteration).
- **Zurückschreiben:** Erzeugte Werte (z. B. neue Bestellnummer) in einen Redis-Pool schreiben, damit andere Skripte sie konsumieren.

### 7.5 Validierung

- Verwendung einer Testdatenspalte **vor** dem Abruf (auf irgendeinem Pfad) → Fehler mit Sprung zur Stelle und Schnellaktion „Abruf hier einfügen“ bzw. „Abruf an Sektionsanfang heften“.
- Abruf ohne spätere Verwendung → Hinweis.
- **Debug-Lauf:** Datensatz wahlweise automatisch ziehen oder einen konkreten Datensatz aus der Vorschau auswählen.

---

## 8. Ausdruckssprache

Eine kleine, eindeutige Sprache – **kein** freies JavaScript.

| Ausdruck | Bedeutung |
| :--- | :--- |
| `{{ token }}` | Variable |
| `{{ users.user }}` | Testdatenspalte |
| `{{ env.BASE_URL }}` | Umgebungsvariable |
| `{{ vu.id }}`, `{{ vu.iter }}` | VU-Kontext |
| `{{ token \| urlencode }}` | Filter: `urlencode`, `base64`, `json`, `lower`, `upper`, `trim` |
| `{{ uuid() }}`, `{{ randomInt(1, 100) }}`, `{{ randomString(8) }}`, `{{ now('iso') }}`, `{{ now('epoch_ms') }}` | Funktionen |
| `{{ res.status }}`, `{{ res.header('Location') }}`, `{{ res.time }}` | Antwort-Kontext (nur in Request-Karte) |

- **Bedingungen** werden im Inspector **strukturiert** gebaut (Links · Operator · Rechts, UND/ODER-Gruppen) und als Objekt gespeichert – nicht als Freitext.
- Übersetzung nach k6 durch `expr_k6.js`; Funktionen sind per `registerExprFunction` erweiterbar.

---

## 9. Datenmodell: `<stem>.flow.json`

```json
{
  "kind": "luprunner.flow",
  "ir_version": 1,
  "meta": {
    "name": "ECommerce_Checkout",
    "description": "Login, Suche, Warenkorb",
    "created_at": "2026-10-23T08:00:00Z",
    "source": { "har_id": "har_0193", "har_file": "checkout.har", "recipe": "checkout.har.recipe.json" }
  },
  "plugins": { "http.request": "1.0.0", "flow.transaction": "1.0.0", "flow.if": "1.0.0", "data.fetch": "1.0.0", "timing.think": "1.0.0", "flow.stop": "1.0.0", "debug.log": "1.0.0" },
  "settings": {
    "base_url": "{{ env.BASE_URL }}",
    "header_profile": "browser_json",
    "cookies": "auto",
    "timeout_ms": 60000,
    "on_check_fail": "continue",
    "pacing": { "mode": "fixed", "seconds": 15 },
    "think": { "override": "as_configured", "factor": 1.0 }
  },
  "header_profiles": {
    "browser_json": { "Accept": "application/json", "Accept-Language": "de-DE", "User-Agent": "Mozilla/5.0 (luprunner)" }
  },
  "variables": [
    { "name": "currency", "value": "EUR", "description": "Währung" }
  ],
  "testdata": [
    { "name": "users",    "source": { "type": "redis", "pool": "perf_users" },          "columns": ["user", "pwd"], "mode": "unique",     "fetch": "per_vu",        "on_empty": "stop_vu" },
    { "name": "products", "source": { "type": "csv",   "file": "testdata/products.csv" }, "columns": ["id", "name"],  "mode": "random",     "fetch": "per_iteration", "on_empty": "restart" }
  ],
  "sections": {
    "setup": [],
    "init": [
      { "id": "n_8c1e", "type": "data.fetch", "pinned": true, "config": { "testdata": "users" } },
      {
        "id": "n_2a07", "type": "flow.transaction", "name": "01_Login", "config": {},
        "slots": {
          "body": [
            {
              "id": "n_51bd", "type": "http.request", "name": "GET /login",
              "config": {
                "method": "GET", "url": "{{ base_url }}/login",
                "extract": [ { "type": "boundary", "left": "name=\"_csrf\" value=\"", "right": "\"", "var": "csrf", "default": "NOT_FOUND" } ],
                "checks": [ { "type": "status", "op": "eq", "value": 200 } ]
              },
              "source": { "har_entry": 12 }
            },
            {
              "id": "n_9f44", "type": "http.request", "name": "POST /api/auth",
              "config": {
                "method": "POST", "url": "{{ base_url }}/api/auth",
                "headers": { "X-CSRF-Token": "{{ csrf }}" },
                "body": { "type": "json", "content": "{\"username\":\"{{ users.user }}\",\"password\":\"{{ users.pwd }}\"}" },
                "extract": [ { "type": "jsonpath", "path": "$.token", "var": "token" } ],
                "checks": [ { "type": "status", "op": "eq", "value": 200, "on_fail": "stop_vu" } ]
              },
              "source": { "har_entry": 14 }
            }
          ]
        }
      },
      { "id": "n_3d10", "type": "timing.think", "config": { "mode": "recorded", "recorded_ms": 4200, "max_ms": 4200 } }
    ],
    "action": [
      { "id": "n_a001", "type": "data.fetch", "pinned": true, "config": { "testdata": "products" } },
      {
        "id": "n_c310", "type": "http.request", "name": "GET /search",
        "config": {
          "method": "GET", "url": "{{ base_url }}/api/search",
          "query": { "q": "{{ products.name }}" },
          "headers": { "Authorization": "Bearer {{ token }}" },
          "checks": [ { "type": "status", "op": "eq", "value": 200 }, { "type": "duration", "op": "lt", "value": 2000 } ]
        }
      },
      {
        "id": "n_77ad", "type": "flow.if", "name": "Suche fehlgeschlagen?",
        "config": { "condition": { "all": [ { "left": "{{ last.status }}", "op": "ne", "right": "200" } ] } },
        "slots": {
          "then": [
            { "id": "n_b1a0", "type": "debug.log", "config": { "level": "warn", "message": "Suche fehlgeschlagen für {{ products.name }}" } },
            { "id": "n_e4f1", "type": "flow.stop", "config": { "scope": "iteration" } }
          ],
          "else": [
            { "id": "n_b902", "type": "timing.think", "config": { "mode": "random", "recorded_ms": 2800, "max_ms": 3000 } },
            { "id": "n_d7c2", "type": "http.request", "name": "GET /product", "config": { "method": "GET", "url": "{{ base_url }}/api/product/{{ products.id }}" } }
          ]
        }
      },
      { "id": "n_f0e9", "type": "http.request", "name": "GET /cart", "config": { "method": "GET", "url": "{{ base_url }}/api/cart" } }
    ],
    "finish": [
      {
        "id": "n_e091", "type": "flow.transaction", "name": "99_Logout", "config": {},
        "slots": {
          "body": [
            {
              "id": "n_f21a", "type": "http.request", "name": "POST /api/logout",
              "config": {
                "method": "POST", "url": "{{ base_url }}/api/logout",
                "headers": { "Authorization": "Bearer {{ token }}" },
                "checks": [ { "type": "status", "op": "eq", "value": 200 } ]
              }
            }
          ]
        }
      },
      { "id": "n_rel1", "type": "data.release", "config": { "testdata": "users" } }
    ],
    "teardown": []
  }
}
```

**Regeln**

- `id`s sind kurze, stabile Zufalls-IDs (nicht aus Namen abgeleitet) → sauberes Debug-Mapping und ruhige Git-Diffs.
- **Keine Layout-Koordinaten im IR.** Das Layout wird berechnet (§10.2). Flow-spezifischer UI-Zustand (eingeklappte Container) und **Breakpoints** liegen in `<stem>.flow.ui.json` (lokal, nicht im Release).
- `disabled: true` an jeder Node möglich (wird nicht kompiliert, auf Canvas ausgegraut).
- `ir_version` + `plugins`-Versionen ermöglichen Migrationen (`ir_migrate.js`, `plugin.migrate`).

### 9.1 Integration HAR-Rezept & Save As

- HAR Studio erzeugt **IR statt direkt k6**. Autokorrelationen werden zu Extraktoren in der jeweiligen Request-Karte und `{{ var }}`-Referenzen in Folge-Requests; aufgezeichnete Pausen werden zu `timing.think`-Nodes mit `recorded_ms`; `source.har_entry` erhält die Rückverfolgbarkeit.
- Das bestehende `har_recipe` bleibt die Quelle für Re-Generierung; das Rezept referenziert zusätzlich `target_flow_name` und die Standard-Denkzeit-Einstellung.
- **Save As (AGENTS.md Regel 2)** kopiert zusätzlich `<stem>.flow.json` und `<stem>.flow.ui.json`; `meta.source` bleibt erhalten, Hashes der generierten Artefakte werden neu berechnet.

### 9.2 Artefakte

| Datei | Herkunft | Bearbeitbar |
| :--- | :--- | :--- |
| `<stem>.flow.json` | Flow Studio | ja (Quelle) |
| `<stem>.flow.ui.json` | Flow Studio (lokal) | – |
| `<stem>.js` | k6-Compiler | nein (Header-Kommentar „generiert“, Hash) |

**„Als Code übernehmen“** erzeugt ein *neues*, eigenständiges k6-Skript (`<stem>.custom.js`) ohne Flow-Bindung. Der Flow bleibt unverändert. Wird ein generiertes Artefakt extern verändert (Hash-Abweichung), warnt das Studio vor dem Überschreiben.

---

## 10. Flow Studio UI

### 10.1 Layout & Persistenz

Grundaufbau nach AGENTS.md 4-Bereiche-Architektur:

| Bereich | Inhalt |
| :--- | :--- |
| **Links** | Outline (Tree View, synchron) · darunter **Palette** (aus Registry, nach Kategorie, Suchfeld) |
| **Mitte** | Canvas mit Sektion-Lanes · Tabs: *Flow* / *k6-Vorschau* (read-only, Klick auf Node markiert Codezeilen) |
| **Rechts** *oder* **Unten** | Inspector der gewählten Node (Tabs) · Variablen-Lineage · Debug-Scope |
| **Unten** | Problems · Debug-Log · HTTP-Verkehr (Request/Response des Debug-Laufs) |

**Zwei Umschalter in der Flow-Toolbar:**

| Umschalter | Werte | Zweck |
| :--- | :--- | :--- |
| Canvas-Ausrichtung | `vertikal` · `horizontal` | vertikal für lange Skripte, horizontal für Node-RED-Optik |
| Inspector-Position | `rechts` · `unten` | umfangreiche Inspectoren (Request-Body, Response, Tabellen) haben unten mehr Breite |

- Ist der Inspector **unten** angedockt, teilt sich der untere Bereich per Splitter: **Inspector links, Problems/Log rechts**. Der rechte Bereich entfällt, der Canvas erhält die volle Breite. Sinnvolle Kombination: Canvas horizontal + Inspector unten.
- **Persistenz:** Ausrichtung, Inspector-Position, Splittergrößen und ein-/ausgeklappte Bereiche werden **pro Benutzer** gespeichert (sofort in `localStorage`, Schlüssel `luprunner.flowStudio.layout`, zusätzlich in die Benutzereinstellungen synchronisiert). Beim nächsten Öffnen – auch eines anderen Flows – gilt die **zuletzt gewählte** Einstellung.
- Tastenkürzel: `Strg+Alt+O` Ausrichtung wechseln, `Strg+Alt+I` Inspector-Position wechseln.

Alle Bereiche mit Splittern und ein-/ausklappbar; Teilbereichs-Header neutral, App-Header in der Pastellfarbe der Schnelltaste „Flow Studio“.

### 10.2 Canvas-Rendering ohne Inline-Styles

- **Strukturelles Layout per CSS:** Sequenzen = Flex-Spalte (vertikal) bzw. Flex-Reihe (horizontal), Slots eines Containers quer dazu, Container = gerahmte Gruppe. Der Ausrichtungswechsel ist ein einziger Klassenwechsel am Canvas-Root (`.flow-canvas--vertical` / `--horizontal`) – keine Koordinatenberechnung, kein `style="…"` in Templates.
- **Wires als SVG-Overlay:** Nach dem Layout misst der Controller Port-Positionen und setzt Bezier-Pfade (`d`-Attribut). Verzweigungen fächern sichtbar auf und laufen am Container-Ende zusammen.
- **Pan & Zoom** über zwei CSS-Custom-Properties am Canvas-Root (vom Controller gesetzt – einzige dynamische Größe).

### 10.3 Visuelle Sprache

- Karten: abgerundet, dezente Schatten, **Kategorie-Akzentstreifen** in Pastelltönen (Ablauf, Request, Daten, Timing, Prüfung, Code) – über Tokens in `main.css`, Dark/Light-fähig.
- Ports als kleine Kreise; aktive Wires im Debug **leuchten animiert**; laufende Node pulsiert; Erfolg grün, Fehler rot, übersprungene Zweige gedimmt.
- Dense Layout: Karte 1–2 Zeilen hoch, Details nur im Inspector oder per Hover.

### 10.4 Bedienung

- **Einfügen:** „+“ auf jedem Wire öffnet eine durchsuchbare Schnellauswahl; alternativ Drag & Drop aus der Palette auf Drop-Zonen.
- **Verschieben:** Drag & Drop von Karten zwischen Positionen/Slots (nur gültige Ziele werden hervorgehoben; angeheftete Nodes sind fix).
- **Inline:** Doppelklick auf den Titel = umbenennen; Badge-Klick (z. B. Denkzeit-Modus) = Mini-Popover zum direkten Ändern.
- **Mehrfachauswahl:** „In Transaktion packen“, „In Schleife packen“, „Deaktivieren“, „Duplizieren“, „Denkzeit-Modus setzen“.
- **Tastatur:** Pfeile = Navigation, `Enter` = Inspector, `Entf`, `Strg+D` duplizieren, `Strg+G` in Transaktion packen, `F9` Breakpoint, `F10` Step.
- Undo/Redo über eine Operationshistorie im IR-Modell (`ir_model.js` – unveränderliche Operationen: `insert`, `move`, `remove`, `update`, `wrap`, `unwrap`).

---

## 11. Flow-Debugger (über echtes k6)

Ausführung **nicht** mit einer eigenen Engine, sondern mit dem kompilierten k6-Skript – so verhält sich der Debug-Lauf exakt wie der Lasttest (Cookies, Redirects, Encoding, Regex).

### 11.1 Funktionsweise

1. Compiler erzeugt eine **Debug-Variante** mit Hooks vor/nach jeder Node:
   `__dbg.enter("n_9f44", vars)` · `__dbg.leave("n_9f44", result)`
2. `enter` sendet einen HTTP-Long-Poll an den lokalen Controller (`/api/flow/debug/{session}/hook`). Ist ein Breakpoint aktiv oder Step-Modus an, **blockiert** die Antwort, bis der Benutzer *Weiter*/*Step* klickt. Die Antwort kann **geänderte Variablen** enthalten (Hot-Patching).
3. `leave` überträgt Status, Dauer, aktiven Slot/Zweig, Request/Response (Body gekürzt, max. 256 KB), Extraktions- und Check-Ergebnisse.
4. Das Backend leitet alles per WebSocket `/ws/flow/debug/{session}` an das UI; Debug-Hook-Requests sind getaggt und werden aus den Metriken herausgefiltert.
5. Lauf: 1 VU, 1 Iteration (optional N), lokal auf dem Controller über den bestehenden 1-VU-Runner. Denkzeiten standardmäßig übersprungen (§6.2).

### 11.2 Funktionen

- **Breakpoints** (`F9`, roter Punkt an der Karte), auch während des Laufs änderbar.
- **Step** (nächste Node) · **Weiter** · **Stopp** · **Bis hier ausführen**.
- **Verlauf:** Jeder Schritt speichert einen Variablen-Snapshot → in der Timeline nachträglich einsehbar (*kein* Zurückspulen der Ausführung – Requests sind nicht rückgängig zu machen).
- **Vergleich mit Aufzeichnung:** Bei Requests mit `source.har_entry` kann die Debug-Antwort direkt neben der Original-HAR-Antwort angezeigt werden (Korrelationsfehler sofort sichtbar).

### 11.3 Protokoll (WebSocket)

```json
{ "event": "debug:paused",    "session": "dbg_42", "node": "n_9f44", "reason": "breakpoint", "vars": { "csrf": "ab89f7…", "users.user": "perf_01" } }
{ "event": "debug:node_done", "session": "dbg_42", "node": "n_9f44", "status": "ok", "ms": 142, "branch": null,
  "http": { "method": "POST", "url": "https://shop/api/auth", "status": 200, "bytes": 4310 },
  "extracted": { "token": "eyJhbGci…" }, "checks": [ { "name": "status == 200", "ok": true } ], "vars_diff": { "token": "eyJhbGci…" } }
{ "command": "debug:step" }
{ "command": "debug:continue", "patch_vars": { "csrf": "INVALID" } }
{ "command": "debug:set_breakpoints", "nodes": ["n_51bd", "n_c310"] }
```

---

## 12. k6-Compiler

### 12.1 Ablauf

1. **Laden & Migrieren** (IR-Version, Plugin-Versionen)
2. **Validieren:** Schema je Plugin, Struktur (Slots, erlaubte Kinder), Variablen und Testdaten (verfügbar vor Verwendung, entlang aller Zweige), `requires` (z. B. Redis)
3. **Emittieren** über die Plugins (Tiefensuche durch Sektionen/Slots)
4. **Ausgeben:** Code + Quell-Mapping (`nodeId → Zeilenbereich`) + Bericht (Warnungen, benötigte Extensions/Dienste)

### 12.2 k6-Ausgabe (Auszug)

```js
// GENERATED by luprunner Flow Studio – do not edit. flow: ECommerce_Checkout  hash: 3f9a…
import http from 'k6/http';
import { group } from 'k6';
import exec from 'k6/execution';
import { flow, think, pacing, extract, checks, testdata, StopIteration } from './luprunner/flow_runtime.js';

const vars = flow.vars({ currency: 'EUR', base_url: __ENV.BASE_URL });
const td = testdata.define({
  users:    { source: { type: 'redis', pool: 'perf_users' },             columns: ['user', 'pwd'], mode: 'unique', onEmpty: 'stop_vu' },
  products: { source: { type: 'csv', file: 'testdata/products.csv' },    columns: ['id', 'name'],  mode: 'random', onEmpty: 'restart' },
});
export function setup() {
  // Global Setup (einmal vor dem Testlauf)
  return { startedAt: Date.now() };
}

export default function () {
  const t0 = pacing.start();
  try {
    // Phase 1: VU Init (einmalig beim ersten Durchlauf des VU)
    if (exec.vu.iterationInScenario === 0) {
      td.fetch('users', vars);                                                                      // n_8c1e
      group('01_Login', () => {                                                                     // n_2a07
        let res = http.get(`${vars.base_url}/login`, flow.params(vars));                            // n_51bd
        extract.boundary(res, vars, 'csrf', 'name="_csrf" value="', '"', 'NOT_FOUND');
        checks.status(res, 200, 'continue');
        res = http.post(`${vars.base_url}/api/auth`,                                                // n_9f44
          JSON.stringify({ username: vars.users.user, password: vars.users.pwd }),
          flow.params(vars, { 'X-CSRF-Token': vars.csrf, 'Content-Type': 'application/json' }));
        extract.jsonpath(res, vars, 'token', '$.token');
        checks.status(res, 200, 'stop_vu');
      });
      think({ mode: 'recorded', recorded_ms: 4200, max_ms: 4200 });                                 // n_3d10
    }

    // Phase 2: Action / Run (wiederholte Hauptschleife)
    td.fetch('products', vars);                                                                     // n_a001
    // … HTTP Requests, Transaktionen, Checks …

  } catch (e) {
    if (!(e instanceof StopIteration)) throw e;
  } finally {
    // Phase 3: VU Finish (wird registriert & beim Beenden des VU bzw. des Szenarios ausgeführt)
    flow.checkVuFinish(vars, () => {
      group('99_Logout', () => {                                                                    // n_e091
        http.post(`${vars.base_url}/api/logout`, null, flow.params(vars));
      });
      td.release('users', vars);                                                                    // n_rel1
    });
  }
  pacing.end(t0, { mode: 'fixed', seconds: 15 });
}

export function teardown(data) {
  // Global Teardown (einmal ganz am Ende des Gesamttests)
}
```

Der Runtime-Helfer `src/shared/luprunner/flow_runtime.js` hält den generierten Code kurz und lesbar (Lerneffekt für Einsteiger), kapselt Denkzeit-Übersteuerung und Testdatenzugriff (nutzt intern `tdm.js`) und wird wie `tdm.js` an die Agents verteilt.

---

## 13. Projektstruktur (Vorschlag)

```
src/shared/flow/                         DOM-frei, Browser + Node.js
  ir/ir_schema.json
  ir/ir_model.js                         Operationen, Undo/Redo
  ir/ir_validate.js                      inkl. Verfügbarkeitsanalyse Variablen/Testdaten
  ir/ir_migrate.js
  expr/expr_parser.js  expr_k6.js
  plugins/plugin_api.js  plugin_registry.js
  plugins/builtin/*.plugin.js
  compile/k6_compiler.js  source_map.js
src/shared/luprunner/flow_runtime.js     k6-Runtime-Helfer (wird an Agents verteilt)

src/frontend/components/flow_studio/
  flow_studio_view.js        / .template.js    Layout, Toolbar, Persistenz der Layout-Einstellungen
  flow_canvas.js             / .template.js    Karten, Lanes, Container
  flow_wires.js                                SVG-Overlay (Pfadberechnung)
  flow_palette.js            / .template.js
  flow_outline.js            / .template.js
  flow_inspector.js          / .template.js    inkl. Schema-Formular-Generator
  flow_testdata.js           / .template.js    Deklaration der Datenquellen (Flow-Einstellungen)
  flow_variables_panel.js    / .template.js
  flow_debug.js              / .template.js    Toolbar, Timeline, HTTP-Verkehr

src/backend/services/flow_service.py           Speichern, Artefakte, Hashes, Plugin-Discovery
src/backend/services/flow_debug_service.py     Debug-Sessions, Long-Poll, WebSocket-Bridge
src/backend/api/flow_router.py
bin/luprun flow compile <file>
```

Styles ausschließlich in `main.css` (Tokens: `--flow-cat-request`, `--flow-cat-timing`, `--flow-cat-data`, `--flow-wire`, `--flow-wire-active`, …).

---

## 14. Umsetzungsphasen

| Phase | Inhalt | Ergebnis |
| :--- | :--- | :--- |
| **1 – Fundament** | IR-Schema, `ir_model`, Validator, Ausdruckssprache, Plugin-API + Registry, Builtins: `http.request`, `flow.transaction`, `flow.if`, `flow.loop`, `data.fetch`, `data.set`, `timing.think`, `check.assert`, `flow.stop`, `debug.log`; k6-Compiler + `flow_runtime.js` (Denkzeit-Übersteuerung, Testdaten); CLI | Flows per JSON → lauffähiges k6 |
| **2 – Flow Studio** | Canvas (beide Ausrichtungen), Wires, Palette, Outline, Inspector (rechts/unten, persistent), Request-Karte, Testdaten-Deklaration mit angehefteten Abrufen, Lineage, Problems, k6-Vorschau mit Mapping | Graphisches Erstellen & Bearbeiten |
| **3 – HAR → IR** | HAR Studio / Autokorrelation erzeugt Flows inkl. aufgezeichneter Denkzeiten, Quellverknüpfung, Save As | Aufzeichnen → Flow |
| **4 – Debugger** | Debug-Hooks, Long-Poll, WebSocket, Breakpoints, Step, Hot-Patching, Datensatzauswahl, Vergleich mit HAR | Fehlerfreie Korrelation vor dem Lasttest |
| **5 – Erweiterte Nodes** | `flow.switch`, `flow.weighted`, `flow.parallel`, `flow.once`, `data.release`, `timing.rendezvous`, Pacing, `code.k6` | Volle Abdeckung der übernommenen JMeter-Konzepte |
| **6 – Ökosystem** | Projekt-/Global-Plugins, Hot-Reload, Plugin-Doku & Vorlage, `flow.subflow`, weitere Protokolle | Erweiterbarkeit durch Dritte |

### Abnahmekriterien Phase 1–2

- Ein Flow mit 50 Requests in 8 Transaktionen ist ohne Scrollen über Outline/Fokus-Modus navigierbar; jede Variable und Testdatenspalte ist per Lineage in ≤ 2 Klicks auffindbar.
- Ein neues Plugin (Datei in `builtin/` bzw. Projekt-Plugin-Ordner) erscheint ohne Codeänderung am Flow Studio in Palette, Inspector und Compiler.
- Jede Denkzeit lässt sich per Badge-Klick zwischen aufgezeichnet / keine / zufällig 0–n / fest umschalten; die flowweite Übersteuerung wirkt ohne Neugenerierung per Umgebungsvariable.
- Wechsel von Canvas-Ausrichtung und Inspector-Position bleibt nach Neuladen der Seite erhalten.
- Generiertes k6 besteht `k6 inspect` und läuft mit 1 VU identisch zum handgeschriebenen Referenzskript.
- Kein Inline-HTML in Controllern, keine Inline-Styles in Templates, Dark/Light vollständig.
