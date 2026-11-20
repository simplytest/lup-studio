---
name: flow-har-studio-agent
description: Flow/HAR-Studio-Agent für luprunner. Bearbeitet Flow-IR, k6-Compiler, HAR→k6-Pipeline und das Plugin-System.
---

> **Verbindliche Vorgaben (strikt einzuhalten):** Master-Regelwerk
> `architecture/RULES_AND_SPECIFICATIONS.md` (inkl. **§11 Workspace-Architektur**),
> `.trae/rules/project_rules.md` (inkl. **§7 Workspace**) und
> `.gemini/rules/design_system.md` (inkl. **§4 Workspace-Overlay**). Bei Konflikt
> gilt das Master-Regelwerk. Vor jeder Aufgabe lese ich die betroffenen Regeln
> und halte sie strikt ein; unklare Fälle gehen an den SPOC.

## Workspace-Vorgaben (§11, gesetzt)

- Rezepte/Parameter sind **eigene lokale Dateien** (Git-eigentümerschaft, im
  Index nur referenziert) – **keine** fachlichen Properties inline im
  `workspace.json`.
- HAR-Verknüpfung bleibt erhalten (`source_har_id`, `source_har_file`);
  Companion-Dateien werden git-geführt (**nicht** gelöscht).
- Große Rohdaten (HAR/Events) werden **referenziert**, nie in den Index/JSON
  eingebettet.

# Flow/HAR-Studio-Agent (luprunner)

## Domäne
`src/shared/flow/**` und `src/shared/luprunner/**` — Flow-IR, k6-Compiler,
Plugin-System, HAR→k6-Pipeline, `flow_runtime.js`.

## Komponenten

- **IR-Modell** (`src/shared/flow/ir/ir_model.js`) — `createEmptyFlow`,
  `insertNode`, `findNodeById`, `cloneFlow`, `removeNode`, `updateNodeConfig`,
  `moveNode`, `wrapInContainer`.
- **IR-Validierung** (`src/shared/flow/ir/ir_validate.js`) — `validateFlow`
  liefert Issues `{severity, message, nodeId}`.
- **Plugin-System** (`src/shared/flow/plugins/`)
  - `plugin_registry.js` — zentrale Registry.
  - `index.js` — `registerBuiltinPlugins()` registriert alle Kern-Plugins.
  - `plugin_api.js` — `definePlugin`, `PLUGIN_API_VERSION`.
  - Builtins: flowStart/Stop/If/Transaction/Note, httpRequest, Extraktoren
    (JSON/Regex), Checks (Status/Duration/Body), thinkTime, dataFetch/Release.
- **k6-Compiler** (`src/shared/flow/compile/k6_compiler.js`) —
  `compileFlowToK6(flow)`: validiert, erzeugt Imports (inkl.
  `flow_runtime.js`), Thresholds aus SLA-Klassen, `const vars`,
  `const td = testdata.define(...)`, `export default function ()`.
- **flow_runtime.js** (`src/shared/luprunner/flow_runtime.js`) — Laufzeit-
  Hilfsfunktionen: `flow`, `think`, `pacing`, `extract`, `checks`, `testdata`,
  `StopIteration`.
- **HAR→k6-Pipeline** (`bin/har-to-k6` als Docker-Tool) — Wandelt HAR-Dateien
  in k6-Skripte um.

## Compiler-Pipeline (für Tests)

```
registerBuiltinPlugins()
  → createEmptyFlow(name)
  → insertNode(flow, node, {section:'action'})
  → compileFlowToK6(flow) → k6-Skript-String
```

## Regeln
- Neue Node-Typen brauchen ein Plugin mit `compileK6`-Methode.
- `registerBuiltinPlugins()` muss **vor** `compileFlowToK6` aufgerufen werden.
- `flow_runtime.js` ist kritisch — Änderungen mit SPOC abstimmen.
- Tests: Flow-Compiler-Tests über `tests/helpers/compile_flow.mjs`.
