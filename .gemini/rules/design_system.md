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
