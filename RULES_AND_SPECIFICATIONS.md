# luprunner – Master-Regelwerk, Architektur & Spezifikationen

Dieses Dokument definiert verbindlich alle Regeln für Entwickler und KI-Agenten, die Rollenverteilung, die Clean-Code-Prinzipien sowie die UI/UX-Architektur im Stil von **VS Code** für die saubere Produktivumsetzung von `luprunner`.

---

## 1. Rollen & Regeln für spezialisierte Agenten

Um komplexe Aufgaben arbeitsteilig und ohne Wissenskonflikte zu lösen, wird das System nach spezialisierten Verantwortungsbereichen strukturiert:

```mermaid
flowchart TD
    SPOC["🎯 SPOC (Single Point of Contact / Lead Orchestrator)"]
    SPOC --> FRONTEND["💻 Frontend Agent"]
    SPOC --> BACKEND["⚙️ Backend Agent"]
    SPOC --> DB["🗄️ DB Architect Agent"]
    SPOC --> REDIS["⚡ Redis & Data-Pool Agent"]
    SPOC --> METRICS["📈 InfluxDB / Telemetrie Agent"]
    SPOC --> GRAFANA["📊 Grafana Agent"]
    SPOC --> DOKU["📝 Documentation Agent"]
```

### 1.1 Rollendefinitionen
1. **SPOC (Single Point of Contact / Lead Orchestrator):**
   * **Aufgabe:** Zentrale Schnittstelle zum Benutzer. Führt die Gesamtarchitektur, priorisiert Aufgaben, delegiert an Fachagenten und konsolidiert Ergebnisse.
   * **Regel:** Keine unautorisierten Ad-hoc-Hacks. Änderungen an Architektur und Schnittstellen müssen vorab abgestimmt werden.
2. **Frontend Agent (UI / UX / Web-Components):**
   * **Aufgabe:** Entwicklung des modernen, modularen VS-Code-Style User Interfaces.
   * **Regel:** Strikte Trennung von HTML, CSS und TypeScript/JS. Keine monolithischen HTML-Dateien (> 200 Zeilen pro Komponente vermeiden). Komponentenorientiert, performant, reaktiv.
3. **Backend Agent (FastAPI / Core Services / Runner):**
   * **Aufgabe:** REST-APIs, WebSocket-Hubs, k6-Runner-Orchestrierung und lokale Git-Integration.
   * **Regel:** Klare Service- und Repository-Trennung. Strikte Typisierung mit Pydantic v2. Keine Business-Logik in API-Routen.
4. **DB Architect Agent (PostgreSQL / Relationale Schemas / Versioning):**
   * **Aufgabe:** Datenmodellierung, Schemas, Migrationen und Gewährleistung des *Single Point of Truth*-Prinzips für alle freigegebenen Stände.
   * **Regel:** Sämtliche Release-Stände sind unveränderlich (Immutable Snapshots). Strenge referenzielle Integrität und Indizierung.
5. **Redis & Data-Pool Agent (Master-Redis & Agent-RAM-Cache):**
   * **Aufgabe:** Hochperformante Datenbereitstellung für 50.000 VUs per `xk6-redis`. Kollisionsfreies Slicing, Quotenreservierung und atomare Locks.
   * **Regel:** Sub-Millisekunden-Latenzen ($< 0{,}1\text{ ms}$). Trennung zwischen globalem Master-Redis (Controller) und lokalem RAM-Redis (Agenten).
6. **InfluxDB & Telemetrie Agent (Time-Series & Metriken):**
   * **Aufgabe:** Erfassung hochaufgelöster Performance-Metriken (Latenzen, Throughput, HTTP-Status, VU-Count).
   * **Regel:** Zweistufige Pufferung (lokale InfluxDB auf Lastagenten, periodischer Merge/Konsolidierung auf Controller-InfluxDB) zur Vermeidung von Netzwerk-Flaschenhälsen.
7. **Grafana Agent (Dashboards & Visualisierung):**
   * **Aufgabe:** Erstellung und Pflege von deklarativen Grafana-Dashboards (JSON Provisioning) für Live-Runs und historische Trendanalysen.
   * **Regel:** Dashboards müssen für 50k VUs skalieren und standardisierte KPIs abbilden (p90/p95/p99, Error-Rate, Throughput).
8. **Documentation Agent (Docs & Spec Keeper):**
   * **Aufgabe:** Kontinuierliche Aktualisierung aller Spezifikationen, ADRs (Architecture Decision Records) und API-Dokumentationen.
   * **Regel:** Jede Funktions- oder Schemaänderung muss zeitgleich in der Dokumentation nachgezogen werden.

---

## 2. Clean Code & Struktur-Richtlinien

### 2.1 Grundsätze
* **Keine großen Dateien (No Monoliths):**
  * Niemals wieder eine 2.500-Zeilen-Monolith-HTML/JS-Datei wie im Prototyp.
  * Jede Datei hat genau **eine** Verantwortung (Single Responsibility Principle).
  * UI-Komponenten werden in modulare Einheiten zerlegt (Header, ActivityBar, FileTree, TabBar, EditorPanel, OutputConsole).
* **Eigene Subfolder für jeden Bereich (Kein "Alles-in-einem-Ordner"):**
  * Jeder Bereich, jede funktionale Domäne und jede Schicht wird strikt in einem eigenen, isolierten Subfolder organisiert.
  * Keine flachen Monster-Verzeichnisse, in denen Dutzende unzusammenhängende Dateien herumliegen.
  * **Verzeichnis-Blueprint für `src/`:**
    * `src/backend/`
      * `api/` (Routen aufgeteilt in Subfolder: `projects/`, `scripts/`, `folders/`, `git/`, `runs/`, `datapools/`)
      * `services/` (Geschäftslogik in Subfoldern: `git_service/`, `recorder_service/`, `runner_service/`, `release_service/`)
      * `models/` (Pydantic-Schemas und DTOs)
      * `db/` (PostgreSQL Repositories, Session-Management, Schemas, Migrationen)
    * `src/frontend/`
      * `components/`
        * `activity_bar/` (VS-Code Icon-Toolbar ganz links)
        * `explorer/` (Dateibaum, Ordner-Hierarchie, HAR-Childs, Projekt-Dropdown)
        * `editor/` (Multi-Tab Monaco-Editor, Tab-Bar, Dirty-Indicator)
        * `output_panel/` (Ausblendbares Konsolen-/Streaming-Panel unten)
        * `git_panel/` (Git Status, Commits, Branches, Diff-Viewer)
        * `controller_panel/` (Lasttest-Szenarien, 50k VUs, Ramp-up)
        * `datapool_panel/` (Testdaten-Verwaltung, Slicing, Quoten)
        * `backlog_panel/` (Anforderungs-Board, Korrelations-Notizen)
      * `styles/` (Modulare Stylesheets & Layout-Definitionen)
      * `services/` (Zentrale API-Clients, WebSocket-Handler, State-Management)
    * `src/agent/` (Agent-Daemon für Lastknoten, lokales RAM-Redis, lokale Metrik-Pufferung)
    * `src/telemetry/` (InfluxDB Merge-Service, Grafana Dashboard Provisioning)

### 2.2 Frontend Clean Code: Strikte Trennung von HTML und JavaScript (Templates)
* **Verbindliche Prüfpflicht:** Jedes Mal, wenn an einer Frontend-Komponente (`src/frontend/components/**`) gearbeitet wird, ist zu prüfen, ob HTML und JS sauber getrennt sind.
* **Kein Inline-HTML im Controller:** Es darf kein mehrzeiliges Markup inline im JavaScript-Controller (`<component>.js`) eingebettet sein.
* **Dedizierte Templates:** Jede Komponente besitzt eine zugehörige `<component>.template.js`, die reine Renderfunktionen (`render<Component>Template(...)`) exportiert.
  * Templates enthalten ausschließlich reines HTML-Markup und Escaping (`escapeHtml`).
  * Templates enthalten **keine** Event-Handler, keine DOM-Queries (`document.querySelector`) und keine Business-Logik.
  * Controller importieren das Template, hängen es ins DOM ein und verdrahten Listener und Zustand.
* **Sofortiges Refactoring:** Vorgefundenes Inline-HTML ist kurz rückzufragen und direkt in eine `.template.js` auszulagern.

### 2.3 Skripte "Save As": Kochrezept (HAR-Rezept) mitkopieren
* **Kochrezept-Erhalt:** Wird ein aus einer HAR-Datei generiertes Skript unter neuem Namen gespeichert ("Save As"), **muss das Kochrezept** (`har_recipe` und `<stem>.har.recipe.json`) **vollständig mitkopiert werden**.
* **Aktualisierung:** `target_script_name` wird auf die neue Datei aktualisiert und `generated_content_hash` neu über den Dateiinhalt berechnet (SHA-256).
* **Companion-Synchronisation:** Die Original-HAR-Verknüpfung (`source_har_id`, `source_har_file`) bleibt intakt, sodass das Skript im HAR Studio weiterhin mit den Original-Parametern geöffnet und neu generiert werden kann. Begleitdateien (`.har`, `.original.har`, `.events.json`, `.har.manifest.json`) werden mitkopiert.

---

## 3. UI/UX Architektur: VS Code Look & Feel

Um die Arbeitsumgebung professionell, clean und hochgradig übersichtlich zu halten (besonders bei 80+ Skripten), orientiert sich das Interface exakt am Look & Feel moderner Entwicklungsumgebungen (VS Code):

```text
+------------------------------------------------------------------------------------------------------+
| [VS CODE ACTIVITY BAR (Links)]  | [SIDEBAR / EXPLORER]      | [MULTI-TAB EDITOR & ARBEITSBEREICH]      |
|                                 |                           |                                        |
| [📁] Projekt / Explorer         | Projekt: Shop Loadtest ▾  | [auth.js] [checkout.js*] [search.js]   |
| [🔍] Suchen                     | + ▾   📋  ✏️   🗑️         |----------------------------------------|
| [🌿] Git Versionskontrolle      |---------------------------| 1  import http from 'k6/http';         |
| [⚙️] Globale Einstellungen       | Ziel: 📁 checkout  [✕]    | 2  import { check } from 'k6';         |
| [🎯] Lasttest-Controller        |                           | 3                                      |
| [📊] Testdaten-Pools            | 📁 auth/                  | ...                                    |
| [📝] Backlog & Notizen          | 📁 checkout/              |                                        |
| [📈] Ausführungen & Historie    |   📄 cart.js              |                                        |
|                                 |   📄 payment.js           |                                        |
|                                 |                           |----------------------------------------|
|                                 |                           | [OUTPUT / LOG PANEL (Ausblendbar)]     |
|                                 |                           | Skript: checkout.js | 1-VU Sandbox     |
|                                 |                           | > [INFO] Response: 200 OK (84ms)       |
+------------------------------------------------------------------------------------------------------+
```

### 3.1 Die vertikale Activity Bar (Links)
* Schmale vertikale Leiste ganz links.
* **Ausschließlich kompakte Icons (OHNE Text):**
  1. `📁` **Projekt / Explorer:** Dateibaum, Ordner, Skripte, HAR-Quelldateien.
  2. `🔍` **Suchen:** Projektweites Durchsuchen aller Skripte und Konfigurationen.
  3. `🌿` **Git:** Versionskontrolle, Branches, Uncommitted Changes, Diff, Commit-Log.
  4. `⚙️` **Einstellungen:** Globale Projekt-Konfiguration, Base-URLs, Umgebungsvariablen.
  5. `🎯` **Controller:** Workload-Szenarien, 50.000 VU Verteilung, Ramp-up Profile, Cluster-Status.
  6. `📊` **Daten:** Testdaten-Management, CSV/JSON-Pools, Slicing, Quoten.
  7. `📝` **Backlog:** Anforderungen, Korrelations-Notizen, Testideen.
  8. `📈` **Ausführungen:** Historie der Testläufe, Berichte, Grafana-Deep-Links.
  9. `👤` **Benutzerprofil (Unten verankert wie in VS Code):** Aktueller Benutzer, lokaler Workspace-Pfad, Logout.
* Ein Klick auf ein Icon öffnet die entsprechende Seitenleiste; ein Klick auf das aktive Icon klappt die Leiste zur Maximierung des Editors ein.

### 3.2 Multi-Tab Skript-Editor
* **Paralleles Bearbeiten:** Mehrere Skripte können gleichzeitig geöffnet sein.
* **Tab-Leiste:**
  * Zeigt aktive Skripte nebeneinander an (`[login.js]`, `[checkout.js*]`, `[search.js]`).
  * Unsaved Changes werden mit einem Dot `•` oder Stern `*` signalisiert.
  * Tabs können per Klick geschlossen oder per Drag & Drop sortiert werden.
  * Schneller Wechsel zwischen Dateien ohne Verlust des Editor-Zustands.

### 3.3 Kollabierbares Output- & Log-Panel (Unten)
* Befindet sich unterhalb des Code-Editors.
* **Skript-spezifisch:** Zeigt Ausgaben, Logs und Fehlermeldungen passend zum aktuell aktiven Tab/Skript.
* **1-VU Probelauf:** Streaming-Logs des Sandbox-Runs laufen direkt in dieses Terminal.
* **Ausblendbar / Einklappbar:** Kann mit einem Klick oder Shortcut minimiert werden, um die volle Bildschirmhöhe für den Code freizugeben.

### 3.4 Status-Bar Interaktionen (Auf Todo-Liste)
* **Klick auf Branch-Namen (`🌿 main`):** Öffnet den Git-Branch-Dialog (Branch wechseln oder neuen Branch anlegen).
* **Klick auf Änderungen (`Δ X Änderungen`):** Öffnet den visuellen Git-Diff-Dialog (Änderungen & neue Dateien via Intent-to-Add).
* **Live-Uhrzeit & Codierung:** Rechts ständig aktualisiertes deutsches Datum/Uhrzeit und Engine/Encoding (`k6 / JS | UTF-8`).

---

## 4. Speicher- & Ausführungsregeln (Wiederholung & Bestätigung)

1. **Single Point of Truth = PostgreSQL:**
   * Ausführung von verteilten Tests (50.000 VUs) erfolgt **ausschließlich** aus freigegebenen Ständen der PostgreSQL-DB.
   * Unveränderliche Release-Snapshots garantieren absolute Revisionssicherheit.
2. **Entwicklung lokal auf Festplatte (`projects_workspace/`):**
   * Lokales Git-Repository (`git init -b main`) mit `.gitignore`, `README.md` und `config.json` wird bei Neuanlage automatisch erzeugt.
   * Vollwertige lokale Git-Unterstützung (Status, Commit, Branch, Diff, Log).
3. **Dateiverwaltung mit Ordnern (80+ Skripte):**
   * Skripte können in Ordnern hierarchisch gruppiert werden.
   * **Zielordner-Regel:** Neue Skripte entstehen stets im **aktuell ausgewählten Zielordner**.
   * Volle Dateiverwaltung: Anlegen, Umbenennen, sicheres Löschen (Verschieben nach Root), Verschieben zwischen Ordnern.
4. **HAR-Quelldatei als Child:**
   * Rohe `.har`-Dateien werden als Child des erzeugten Skripts gespeichert, um jederzeit die verlustfreie Neu-Generierung zu ermöglichen.

---

## 5. Trennungs-Strategie: Prototyp vs. Produktiv-Code

* **`prototype/` (Archiv & Funktions-Referenz):**
  * Der bisherige experimentelle Stand wird vollständig und lauffähig in das Verzeichnis `prototype/` verschoben.
  * Dient als Referenz für validierte Interaktionsmuster und API-Ideen.
* **`src/` (Produktiv-Code nach Clean Code):**
  * Aufbau der Endfassung von Grund auf ohne Altlasten.
  * Saubere Komponentenarchitektur, strikte Typisierung, modulare Trennung.

---

## 6. Benutzerverwaltung, Authentifizierung & Privater Workspace

### 6.1 Anmelde- & Registrierungspflicht (Auth)
* **Voraussetzung:** Jeder Zugriff auf das System und das Web-Studio erfordert eine Benutzer-Authentifizierung.
* **Erste Ausbaustufe (V1):**
  * Authentifizierung via **E-Mail und Passwort**.
  * **Registrierungs-Flow:** Neue Tester können sich über einen Registrierungsdialog registrieren (E-Mail, sicherer Passwort-Hash via `bcrypt`, Benutzername).
  * Session-Verwaltung über sichere JWT-Tokens (HTTP-Only Cookies oder Bearer Auth).

### 6.2 Privater Benutzerbereich & Lokaler Workspace-Pfad
* **Hinterlegung des lokalen Workspace-Pfads pro Benutzer:**
  * Im privaten Benutzerbereich wird der genaue Pfad gespeichert, an dem sich die lokalen Projektordner auf der Festplatte des Benutzers befinden (z. B. konfigurierbar, Standard `~/.luprunner/workspaces/<user_id>/`).
* **Regel bei Projekt-Neuanlage:**
  * Bei der Neuanlage eines Projekts wird das Projekt dem aktuell authentifizierten Benutzer zugeordnet (`owner_id` / `user_id`).
  * Im privaten Bereich des Benutzers wird gesichert, wo der lokale Projektordner (`local_workspace_path`) physisch auf der Festplatte abgelegt ist.
  * Das lokale Git-Repository (`git init -b main`) wird exakt in diesem benutzerspezifischen Pfad initialisiert.
* **Multi-User-Garantie:**
  * Unterschiedliche Entwickler/Tester arbeiten in vollständig getrennten lokalen Verzeichnissen.
  * Lokale Stände kollidieren niemals.
  * Der Austausch und die gemeinsame Nutzung erfolgt kontrolliert und audit-sicher ausschließlich über die PostgreSQL-Datenbank (Single Point of Truth).

---

## 7. Pluggable Execution Engine (Adapter-Architektur)

### 7.1 Engine-Agnostisches Design
`luprunner` entkoppelt die Ausführungsschicht vollständig vom Web-Studio und dem Controller über das **Strategy / Driver Adapter Pattern**:
* **Projektauswahl bei Neuanlage:**
  * `EngineType: "k6"` (Default: Go/JS, extrem leichtgewichtig, Sub-Millisekunden-Scheduling)
  * `EngineType: "jmeter"` (Apache JMeter: Java/.jmx, XML-Testpläne, Enterprise Legacy Standard)
  * *(Zukunftssicher vorbereitet für Locust, Gatling etc.)*

### 7.2 Das `LoadEngineAdapter` Interface
Jede unterstützte Engine implementiert standardisierte Methoden:
1. `validate_script(content) -> ValidationResult`: Prüft Syntax und Gültigkeit.
2. `generate_from_har(har_data) -> str`: Konvertiert Browser-HAR in den jeweiligen Skripttyp (.js oder .jmx).
3. `get_boilerplate() -> str`: Liefert die Standard-Vorlage der Engine.
4. `run_1vu_smoke(script_path) -> Stream[LogLine]`: Führt 1 VU Smoke-Test aus mit Live-Streaming ins Output-Panel.
5. `spawn_load_worker(scenario, vus) -> ProcessHandle`: Startet parallele Prozessinstanzen (z. B. 10 k6-Prozesse oder JMeter Non-GUI Instanzen) mit isolierten VU-Zuweisungen.
6. `stop_worker(handle)`: Not-Aus oder geordneter Stop einer spezifischen Instanz.
7. `metrics_pipeline`: Liefert standardisierte Metriken (Throughput, Latencies p90/p95/p99, Error-Rate) ins einheitliche InfluxDB-Schema.

---

## 8. Frontend Design System & Styling-Regeln (Strikte Vereinheitlichung)

### 8.1 Grundsatz: Single Source of Truth im CSS
* **Kein Ad-hoc-Styling in JavaScript-Templates:**
  * Es dürfen **keine** willkürlichen Farb-/Hintergrund-Kombinationen direkt in JS-Template-Strings geschrieben werden (z. B. `bg-emerald-950/70 text-emerald-400`, `bg-purple-900/40 text-purple-300`).
  * Jegliches Styling wird **ausschließlich** über die zentralen CSS-Klassen in `src/frontend/styles/main.css` abgebildet.
  * Dies garantiert, dass Dark Mode und Light Mode fehlerfrei, konsistent und ohne Seiteneffekte funktionieren.

### 8.2 Die festen Komponenten-Ausprägungen
1. **Buttons (`.btn`):**
   * `.btn.btn-primary` – Primäraktionen (Speichern, Generieren, Skript ausführen).
   * `.btn.btn-secondary` – Sekundäraktionen (Abbrechen, neutrale Aktionen).
   * `.btn.btn-danger` – Kritische Aktionen (Löschen, Not-Aus, Run abbrechen).
   * `.btn.btn-warning` – Warnende Aktionen (z. B. Tracker abwählen).
   * `.btn.btn-icon` – Quadratische Icon-Buttons (Bearbeiten, Löschen, Kopieren).
   * Größen: `.btn-sm`, `.btn-md`.
   * *Regel:* Niemals neue Button-Styles erfinden. Immer diese Klassen verwenden.

2. **Badges (`.badge`):**
   * `.badge.badge-indigo` – Information, Zähler, GET-Requests, Token-Hinweise.
   * `.badge.badge-emerald` – Erfolg, HTTP 2xx Status, POST-Requests.
   * `.badge.badge-rose` – Fehler, HTTP 4xx/5xx Status, DELETE-Requests.
   * `.badge.badge-amber` – Warnungen, HTTP 3xx Redirects, PUT-Requests, Cookies.
   * `.badge.badge-slate` – Neutrale Metadaten, Gruppenanzahl, Dateitypen.
   * *Regel:* Jede Status- oder Typ-Kennzeichnung nutzt `.badge .badge-<farbe>`.

3. **Tabs & Navigation:**
   * `.editor-tab` – Tabs geöffneter Skripte.
   * `.panel-tab-btn` – Haupt-Tabs im Output-Panel.
   * `.vu-subtab-btn` – Sub-Tabs (Protokoll, Performance, Konsole).
   * `.har-view-tab-btn` – Tabs im HAR Studio.
   * Der aktive Zustand wird **immer** über die Klasse `.active` gesteuert.

4. **Tabellen & Messwerte:**
   * `.vu-metric-table` – Einheitliche Tabelle für Messwerte und Aufrufe.
   * `.vu-table-header` – Einheitlicher Tabellenkopf.
   * `.vu-table-row` – Tabellenzeilen mit Hover-Effekt.
   * `.vu-cell-duration` / `.vu-col-avg` – Starker Kontrast für Messwerte.
   * `.vu-bar-track` – Einheitlicher Track für Verteilungs- und Laufzeitbalken.


