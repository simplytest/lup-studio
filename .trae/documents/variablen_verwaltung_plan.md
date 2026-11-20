# Variablen-Verwaltung & reversible Ersetzung Implementation Plan

## Repository Research

**Die 4 Variablen-Quellen (laut Nutzer):**

| # | Quelle | Aktueller Stand |
|---|---|---|
| 1 | **Manuell** (`flow.variables` + `flow.settings.base_url`) | ❌ nur Anzeige, keine Editoren |
| 2 | **Autokorrelation/Filter** (`applyCorrelationsToFlow`) | ✅ erstellt Extraktoren + ersetzt Werte, aber **keine Originalwert-Sicherung** (nicht reversibel) |
| 3 | **Testdaten** (`flow.testdata`) | ✅ bereits editierbar (Nutzer bestätigt) |
| 4 | **Extraktion aus Response** (Select-to-Extract) | ✅ erstellt Extraktor, aber **ersetzt keine Werte** in nachfolgenden Requests und **nicht reversibel** |

**Aktuelle Ersetzungslogik** (`autocorrelate_engine.js#applyCorrelationsToFlow`):
- Ersetzt statischen Wert in `url`, `query`, `headers`, `cookies`, `body.content` durch `{{ vars.varName }}`
- **Speichert den Originalwert nicht** → keine Rückgängigmachung möglich

**Wünsche des Nutzers:**
1. Editor für manuelle Variablen (`flow.variables`) und `base_url`
2. **Reversible Ersetzung**: Bei Ersetzung Originalwert speichern, damit er an der Stelle wiederhergestellt werden kann
3. Nach Extraktion aus Response sollen nachfolgende Requests, die den extrahierten Wert enthalten, automatisch ersetzt werden
4. Testdaten „verbrennend"-Thema: Bei lokalen Skript-Tests dürfen Daten nicht aus Redis verschwinden (Runtime-Thema, nicht UI → nur Hinweis)

## Files and Modules

- `src/shared/flow/ir/ir_model.js`: Helfer für `flow.variables` (Array vereinheitlichen), `setFlowBaseUrl`, `addFlowVariable`, `removeFlowVariable`.
- `src/shared/flow/correlate/autocorrelate_engine.js`: Bei Ersetzung Originalwert in `node.config._originalValues` sichern.
- `src/frontend/components/flow_studio/node_workbench.template.js`: Spalte 1 um Editoren für Globale Variablen + base_url erweitern; extrahierte Variablen mit Quellen-Link.
- `src/frontend/components/flow_studio/flow_studio_view.js`: 
  - Aktionen für Variablen-Editor binden
  - Select-to-Extract erweitert: nach Extraktor-Anlage Werte in nachfolgenden Requests ersetzen (mit Originalwert-Sicherung)
  - Aktion „Originalwert wiederherstellen" pro ersetztem Feld
- `src/frontend/styles/main.css`: Kompakte Styles für Variablen-Editor und „wiederherstellen"-Badge.

## Implementation Steps

### 1. `ir_model.js` – normalisierter Variablen-Zugriff
- `getFlowVariables(flow)` → Array `{name, value}` (liest Array oder Objekt, Rückwärtskompatibel)
- `setFlowVariable(flow, name, value)` – schreibt immer Array-Form
- `removeFlowVariable(flow, name)`
- `setFlowBaseUrl(flow, url)` → schreibt `flow.settings.base_url`
- `getAvailableVariablesForNode` nutzt die Helfer (keine Verhaltensänderung)

### 2. `autocorrelate_engine.js` – Originalwert sichern
- In `applyCorrelationsToFlow`: vor jeder Ersetzung `node.config._originalValues[fieldKey] = originalValue` speichern.
- `fieldKey`-Schema: `url`, `query.<key>`, `header.<key>`, `cookie.<key>`, `body`.
- `_originalValues` wird beim Speichern des Flows mit persistiert.

### 3. `node_workbench.template.js` – Spalte 1 erweitern
- **Globale Variablen**: Inline-Editor pro Variable (`{{ name }}` + Wertfeld + Löschen), Button „+ Variable". `base_url` als eigene hervorgehobene Zeile mit URL-Eingabe.
- **Extrahierte Variablen**: Quelle als klickbarer Link („aus <Knoten>") → springt zum Quellknoten.
- **Ersetzte Felder**: In Request-Spalte wird jedes Feld, das eine `{{ var }}`-Ersetzung enthält, mit einem „↺ Original" Button versehen, der den Wert aus `node.config._originalValues` wiederherstellt.

### 4. `flow_studio_view.js` – Aktionen binden
- `wb-set-global-var`, `wb-add-global-var`, `wb-remove-global-var`, `wb-set-base-url`
- Select-to-Extract erweitert: nach Extraktor-Anlage alle nachfolgenden Requests nach dem extrahierten Wert durchsuchen und ersetzen (mit `_originalValues`-Sicherung) — analog zu `applyCorrelationsToFlow`.
- `wb-restore-original`: Feld auf Originalwert zurücksetzen, Eintrag aus `_originalValues` entfernen.

### 5. `main.css` – Styles
- `.flow-var-row`, `.flow-var-inline-edit`, `.flow-var-source-link`, `.flow-restore-original-btn`.

## Dependencies and Considerations

- `flow.variables` kann Array oder Objekt sein → Helfer migriert beim Schreiben auf Array.
- `_originalValues` als `node.config`-Feld: muss beim Kompilieren/Speichern erhalten bleiben (bereits Fall, da ganzes `config` gespeichert wird).
- Testdaten-Redis-"Verbrennen": Runtime-Verhalten, nicht UI → hier nicht angefasst. Hinweis im Plan bleibt.
- Extraktion aus Response ersetzt Werte in **nachfolgenden** Requests (gleiche oder spätere Phase), nicht im Quell-Request selbst.

## Validation

- `node --check` auf allen geänderten JS-Dateien.
- Manuell: base_url editieren → gespeichert; Variable anlegen → in Requests einsetzbar; Wert extrahieren → nachfolgende Requests ersetzt; „↺ Original" klicken → Wert zurückgesetzt.
- Keine Testläufe (§3).

## Risks

- **`_originalValues`-Kollisionen**: Mehrere Ersetzungen im selben Feld → nur letzter Originalwert gespeichert. Handhabung: Bei mehrfacher Ersetzung wird nur der ursprüngliche Originalwert behalten (erste Ersetzung gewinnt).
- **Phasenübergreifender Sprung zum Quellknoten**: Muss `activePhaseTab` umschalten. Fallback: nur Auswahl ohne Phasenwechsel.
- **Select-to-Extract-Ersetzung**: Wert kann in vielen Requests vorkommen → Nutzer bekommt eine Bestätigung wie viele Ersetzungen vorgenommen wurden.
