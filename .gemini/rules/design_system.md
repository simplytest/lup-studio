# Frontend Design System & Styling-Regeln

## 1. Grundsatz & Single Source of Truth
* **Kein Ad-hoc-Styling in JavaScript-Templates:**
  * Es dürfen **keine** willkürlichen Farb-/Hintergrund-Kombinationen in Template-Strings mehr geschrieben werden (wie z. B. `bg-emerald-950/70 text-emerald-400`, `bg-purple-900/40 text-purple-300`, `bg-rose-950/60`).
  * Jegliches Styling wird **ausschließlich** über die zentralen CSS-Klassen in `src/frontend/styles/main.css` abgebildet.
  * Dies garantiert, dass Dark Mode und Light Mode automatisch, fehlerfrei und ohne Seiteneffekte funktionieren.

## 2. Die festen Ausprägungen (Feste Komponenten-Klassen)

### 2.1 Buttons (`.btn`)
Immer die existierenden Button-Klassen nutzen:
* `.btn.btn-primary` – Primäraktionen (Speichern, Generieren, Ausführen).
* `.btn.btn-secondary` – Sekundäraktionen (Abbrechen, Filter toggeln).
* `.btn.btn-danger` – Kritische Aktionen (Löschen, Not-Aus, Run abbrechen).
* `.btn.btn-warning` – Warnungen (z. B. Tracker abwählen).
* `.btn.btn-icon` – Quadratische Icon-Buttons (Edit, Delete, Copy, Close).
* Größen: `.btn-sm`, `.btn-md`.
* **Regel:** Niemals eigene Buttons mit `px-2 py-1 bg-...` zusammenbasteln.

### 2.2 Badges (`.badge`)
Jede Status-, Typ- oder Methoden-Kennzeichnung nutzt das Badgesystem:
* `.badge.badge-indigo` – Information, Zähler, GET-Requests, Token-Hinweise.
* `.badge.badge-emerald` – Erfolg, HTTP 2xx Status, POST-Requests, Bestätigungen.
* `.badge.badge-rose` – Fehler, HTTP 4xx/5xx Status, DELETE-Requests, Tracker.
* `.badge.badge-amber` – Warnungen, HTTP 3xx Redirects, PUT-Requests, Cookies.
* `.badge.badge-slate` – Neutrale Metadaten, Gruppenanzahl, Dateitypen.
* **Regel:** Badges enthalten Hintergrund, Schriftfarbe und Border abgestimmt auf Dark & Light Mode.

### 2.3 Tabs & Navigation
* `.editor-tab` – Tabs der geöffneten Skripte.
* `.panel-tab-btn` – Haupt-Tabs im Output-Panel.
* `.vu-subtab-btn` – Sub-Tabs (Protokoll, Performance, Konsole).
* `.har-view-tab-btn` – Tabs im HAR Studio.
* Aktiver Zustand wird **immer** über `.active` geschaltet.

### 2.4 Tabellen & Datenzeilen
* `.vu-metric-table` – Einheitliche Tabelle für Messwerte und Aufrufe.
* `.vu-table-header` – Einheitlicher Tabellenkopf (hell im Light Theme, dunkel im Dark Theme).
* `.vu-table-row` – Tabellenzeilen mit Hover-Effekt.
* `.vu-cell-duration` / `.vu-col-avg` – Starker Kontrast für Messwerte.
* `.vu-bar-track` – Track für Performance- und Verteilungsbalken.

### 2.5 Farben & Oberflächen (Surfaces)
Verwendung der globalen VS-Code Theme-Variablen:
* `--vscode-bg` – Hauptarbeitsbereich.
* `--vscode-sidebar` – Seitenleiste / Explorer.
* `--vscode-panel-bg` – Konsolen-/Output-Bereich.
* `--vscode-border` – Einheitliche Rahmentrennlinien.

## 3. Layout & Interaktion (Soll/Zielbild – noch nicht vollständig umgesetzt)
* **Icons & Labels:** Header-/Aktions-Buttons nur als Icon (kein Text). Jeder Icon-Button hat `aria-label` + `title`. Hilfe `(?)` sitzt direkt am Label/Titel, **nicht** in der Aktions-Button-Reihe.
* **Grundlayout:** Feste Zonen, jede ein-/ausklappbar und per Splitter größenveränderbar – Activity Bar (links, nur Icons) · Explorer (links, **volle Höhe**) · Arbeitsfläche (Mitte) · unteres Panel (unten: Logs/Runs/Konsolen) · Inspector (rechts).
* **Inspector-Tabs:** Zusatzbereiche rechts werden über **Tabs** organisiert (z. B. „Snippets | Eigenschaften") – keine überlagerten/mehrspaltigen Bereiche.
* **Automatisches Einklappen:** Bei komplexen Ansichten (HAR Studio, Testdaten, Wizards, Flow Studio) klappt das untere Panel automatisch ein (maximaler vertikaler Arbeitsplatz).
* **Namen & Anzeige:** Keine technischen IDs (GUIDs) in der Anzeige. Physischer Dateiname (stabile ID) und logischer Anzeigename strikt trennen; geerbte Werte als **„geerbt"** kennzeichnen.
* **Interaktion:** Inline-Feedback statt Browser-Popups; Multi-Selektion (Shift/Ctrl) + Drag-and-Drop im Explorer.
* **Wizards:** Jeder Schritt überspringbar; Regeln gruppiert wählen/anwenden; Autokorrelation direkt im Schritt „Regeln & Filter anwenden".

## 4. Workspace-Overlay: Anzeige (gesetzt)
Verbindlich für die Darstellung des Workspace als Overlay aus lokalen Dateien und Remote-DB-Entitäten (Detail → `architecture/RULES_AND_SPECIFICATIONS.md` §11).
* **Ein Baum:** Lokale Dateien (Git) und Remote-DB-Entitäten erscheinen in **einem** Explorer-Baum – keine getrennten Zonen.
* **Remote-Knoten read-only:** Remote-Entitäten sind **nicht editierbar** (keine Save-/Rename-/Delete-Aktionen) und tragen ein Badge **„remote"** bzw. **„geerbt"** (`.badge.badge-slate`).
* **Admin-Schutz:** Zentrale Entitäten (z. B. SLA) werden nur dem berechtigten **Admin** mit Aktionen angeboten; für andere nur Anzeige/Referenz.
* **Sync-Zustand:** Offline/ungesynct wird als Zustand (`is-warning`/`is-error`) an Knoten und im Header gezeigt – mit Inline-Hinweis, **kein** Browser-Popup.
* **Namen & Anzeige:** Keine technischen IDs (GUIDs) in der Anzeige; physischer Dateiname (stabile ID) ≠ logischer Anzeigename.
* **Styling:** Ausschließlich zentrale Klassen aus `main.css` – keine Inline-Styles, keine Ad-hoc-Tailwind-Utilities in Templates.
