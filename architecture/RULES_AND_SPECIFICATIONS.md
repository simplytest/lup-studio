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

* **Historischer Prototyp (entfernt):**
  * Der experimentelle Erststand diente als Funktions-Referenz für validierte Interaktionsmuster und API-Ideen und wurde nach Abschluss des produktiven Aufbaus entfernt.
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

---

## 9. Datenmodell-Konventionen (Soll/Zielbild)

> **Status: Soll/Zielbild – noch nicht vollständig implementiert.** Diese
> Konventionen sind für alle neuen Schemas/Migrationen verbindlich. Der
> aktuelle Ist-Stand (nur ein Teil der Tabellen vorhanden) erfüllt sie noch
> nicht durchgängig. Begriffe → `docs/glossar.rst`.

### 9.1 Grundkonventionen
* **IDs = `UUIDv7`** (zeit-sortierbar) – kein `SERIAL`/autoincrement für Fachentitäten.
* **Zeit = `timestamptz`** in **UTC** (`created_at`, `updated_at`, `at`).
* **Namensgebung `snake_case`** für Tabellen- und Spaltennamen (Plural für Tabellen).
* **Soft-Delete** über `deleted_at` (nullable `timestamptz`), wo fachlich nötig.
* **Migrationen versioniert** und idempotent; keine manuellen Schemaänderungen am laufenden System.

### 9.2 Audit-Spalten (Pflicht in *jeder* Tabelle)
| Spalte | Typ | Bedeutung |
|---|---|---|
| `created_at` | `timestamptz` NOT NULL | Anlagezeitpunkt (UTC) |
| `created_by` | `uuid` → `users.id`, nullable | Anleger (`NULL` = System/Bootstrap) |
| `updated_at` | `timestamptz` NOT NULL | letzter Änderungszeitpunkt (UTC, via Trigger) |
| `updated_by` | `uuid` → `users.id`, nullable | letzter Änderer (`NULL` = System) |

* Gilt für **alle** Tabellen – auch Verknüpfungs-/Historientabellen; bei automatischer
  System-Anlage bleiben `created_by`/`updated_by` leer.
* Fachliche Felder (z. B. `requested_by`) bleiben davon **unabhängig**.
* **Ausnahme:** Die Audit-Log-Tabelle selbst führt `at`/`actor_id` statt der Audit-Spalten.

### 9.3 Single Writer & Referenzen statt Kopien
* Jeder Datensatz hat **genau einen** führenden Store (Single Writer); alle anderen Stores
  verweisen über **IDs/Hashes** (Referenzen), niemals über Kopien.
* **Git = Autor für Artefakte** (Recordings/HAR, Flows, Rezepte, Skripte, Szenarien-Definitionen,
  `workspace.json`). Die Datenbank speichert nur **Hashes** (`commit_sha`, `artifact_hash`,
  `scenario_hash`, `tested_hash`), keine Artefakt-Inhalte.
* **Team-Metadaten = PostgreSQL**, **Master-Pools = Redis** (Persistenz AOF/RDB zwingend),
  **Metriken = InfluxDB**, **Run-Snapshots = Objektspeicher/Dateisystem**.

### 9.4 Store-Verortung (Auszug)
| Store | Führend für | Nicht hier |
|---|---|---|
| **PostgreSQL** | Nutzer/Rollen/Sessions, SUTs & Releases, Agenten/Gruppen/Capabilities, Reservierungen, Testdaten-Schemata & Regeln, SLAs, Run-Historie & Reports, Audit-Log | Artefakt-Inhalte, Rohmetriken, Pool-Daten |
| **Redis** (persistent) | Master-Pools, Heartbeats & Live-Auslastung, Reservierungs-Locks | Team-Metadaten, Historie |
| **InfluxDB** | `live_agg` (transient) + `final_raw` (360 Tage) | Metadaten, Artefakte |
| **Git** | Artefakte + lokaler Teststatus | Team-/Zentraldaten |

### 9.5 Retention
* `live_agg` transient · `final_raw` **360 Tage** · PostgreSQL-Run-/Report-Metadaten **360 Tage** · lokale Rohdaten (Agent) per Clearinghouse-TTL.

---

## 10. Architektur, Zuständigkeiten & SLA (Soll/Zielbild)

> **Status: Soll/Zielbild – noch nicht implementiert.** Die folgenden
> Festlegungen präzisieren die Zuständigkeiten (Single Writer), das
> Ausführungs-Gate und das SLA-Modell. Technischer Rahmen bleibt der
> aktuelle Ist-Stack (Python/FastAPI, REST + SSE). Details → `docs/glossar.rst`.

### 10.1 Grundprinzipien
* **Single Writer** – jede Entität hat genau einen schreibenden Owner; alle anderen lesen nur.
* **Git = Source of Truth für Artefakte** – für die Ausführung wird ein **immutable Run-Snapshot**
  (Copy-on-Run) erzeugt, verheiratet mit `commit_sha` + `artifact_hash`.
* **Planung vs. Enforcement** – das Frontend *plant und rechnet* (beratend), das Backend
  *prüft und reserviert* (verbindlich).
* **Strikte Trennung** – keine geteilte Codebasis zwischen UI und Backend.

### 10.2 Kapazitätsplanung & Reservierung
* **Drei Stufen:** Planung (Frontend) → Reservierung (Backend, Pflicht) → Ausführung (nur mit gültiger Reservierung).
* **Kapazitätsformeln** (Referenzwerte, kalibrierbar):
  * `VUs_pro_Executor = min(RAM_Limit / RAM_pro_VU, CPU_Kerne · VUs_pro_Kern, Executor_Cap)`
  * `Executor_gesamt = ceil(VU_ziel / VUs_pro_Executor)`
  * `Agenten_Bedarf = ceil(Executor_gesamt / Executor_pro_Agent)`
  * `Hardware_Bedarf = Agenten_Bedarf · (RAM, CPU) · Sicherheitsfaktor` (Vorgabe 1,2)
  * `Testdaten_Bedarf = VU_ziel · Rotationsfaktor`
* **Reservierung:** Zeitfenster + Mengen; atomare Prüfung gegen den Reservierungskalender;
  Kapazität pro Ressource (`Summe ≤ Kapazität`). **Mindestens 1 Person ist Pflicht.**
* **Hard Gate:** Ohne gültige, nicht abgelaufene Reservierung ist **kein** Testlauf möglich
  (Frontend blockt, Backend lehnt ab).

### 10.3 Pre-Flight (getestete Skripte)
* Ein Run ist nur möglich, wenn **jedes** im Szenario referenzierte Skript für seine **aktuelle
  Revision** positiv lokal getestet ist.
* Der Teststatus ist **hash-gebunden** (`tested_hash` = Content-Hash der zuletzt positiv getesteten
  Fassung). Ändert sich die Datei → Status `untested` → **blockiert**.
* Der Run-Snapshot trägt Teststatus + `tested_hash` je Skript im Manifest; das Backend prüft
  weich (`Snapshot-Hash == tested_hash`).

### 10.4 Agent & Clearinghouse
* **Ein Agent pro Maschine** (Server-Knoten ODER lokaler Sidecar), Auto-Registration + Capabilities.
* **Executor** läuft je in eigenem, isoliertem Ordner (inkl. ephemerer lokaler Metrik-DB).
* **Clearinghouse** (mehrstufig, zeitgesteuert): `T1` gzip → `T2` löschen – **Reihenfolge zwingend:**
  erst erfolgreicher Transfer (Flag `transferred`), dann gzip, dann löschen. Aktiver Run ist gesperrt.
* **Timeout-/`partial`-Regel:** Nach Lauf-Ende wartet das Backend eine Grace-Period (Vorgabe 5 min +
  Ramp-Down). Meldet ein Agent nicht, wird der Lauf als **`partial`** finalisiert (vorhandene Daten
  importiert, ausgefallener Agent im Report als fehlend markiert). Harter `failed` nur, wenn **kein**
  Agent Daten liefert.

### 10.5 Metriken
* Zwei Messungen, keine Doppelzählung: `live_agg` (nur Live-Ansicht) und `final_raw` (final, exakt).
  **Reports und SLA-Bewertung lesen ausschließlich `final_raw`.**
* **Verbindlicher Tagsatz:** `run_id, agent_id, executor_id, engine (k6|jmeter), scenario, metric[, status]`.
* **Engine-Normalisierung:** k6- und JMeter-Metriken auf ein gemeinsames Mess-Schema abbilden →
  Reports sind engine-agnostisch.
* Quell-Zeitstempel wird übernommen (kein `now()`); NTP-Sync vorausgesetzt.

### 10.6 SLA-Modell (Kurzfassung)
* **Kette:** `Request (1..n) → Transaktion → Antwortzeitklasse → SLA`.
* Eine **Transaktion** bündelt **1..n Requests** (k6 `group()` bzw. JMeter Transaction Controller);
  sie ist der Bezugspunkt für Klassen und Ziele – nicht der einzelne Request.
* **Antwortzeitklassen** je Transaktion über Zielwert `T`: *Satisfied* (`t ≤ T`),
  *Tolerating* (`T < t ≤ 4T`), *Frustrated* (`t > 4T` **oder Fehler**). Verhältnis fix **4 : 1**.
* **APDEX** `A = (Satisfied + Tolerating/2) / Total` (0..1).
* **Zieltypen:** Antwortzeit-Perzentil (`p95`/`p99`), Durchschnitt, Apdex, Fehlerrate, Durchsatz.
  **Regel: immer ein Perzentil nennen.** `T` (Mess-Klassifizierung) sauber vom SLA-Ziel trennen.
* **Gesamturteil je Run:** `erfüllt` / `verletzt` / `unvollständig` (bei `partial`).

---

## 11. Workspace-Architektur (gesetzt)

> **Status: gesetzt / verbindlich.** Diese Festlegungen sind abgestimmt und für
> Implementierung und Weiterentwicklung maßgeblich. Sie präzisieren §9/§10 zum
> Thema Workspace. Bei Konflikt mit älteren Aussagen gilt dieser Abschnitt.
> Begriffe → `docs/glossar.rst`.

### 11.1 Leitbild: Workspace als Overlay
* Der Workspace ist eine **virtuelle Overlay-Schicht** über dem Dateisystem: **transparente
  Verwendung lokaler Dateien und remote (DB-)Entitäten** in **einem** Baum.
* **Zwei Knotenklassen:** (1) **lokale Dateien** – Eigentümer **Git**; (2) **Remote-Entitäten**
  – Eigentümer **Backend-DB**.
* **Nur Referenzen, keine Kopien:** Remote-Knoten werden über `{type, ref_id}` gebunden,
  niemals dupliziert. Pro Knoten **genau ein** schreibender Owner (Single Writer).

### 11.2 Schema & Index (Schritt 0)
* **Ein zentraler Index** `workspace.json` im Workspace-Root; **schlank, keine Rohdaten**.
* Der Index enthält **ausschließlich technische Felder + `display_name`**:
  `type`, `id` (**UUIDv7**), **SHA-256-Inhalts-Hash** je Artefakt, physischer
  Dateiname/Pfad, `folder_id`, Git-Stand (`branch`, `commit_sha`), DB-Verweise
  (`{type, ref_id}`) sowie das `portable`-Flag.
* **Keine fachlichen Properties inline.** Rezepte und sonstige Parameter sind **eigene
  lokale Dateien** (Git-eigentümerschaft, im Index nur referenziert); fachliche **Metadaten**
  (Tags, Beschreibung u. Ä.) liegen in der **DB** (Single Writer).
* **`$schema_version` = `4.0`**; das Lesen hebt ältere Stände **automatisch und idempotent**
  auf die aktuelle Version (Migration von `3.1`).

### 11.3 Neuanlage (Schritt 1)
* **Voller Standard:** `git init -b main`, `.gitignore`, README, Standardordner
  (`recordings/`, `recipes/`, `flows/`, `scripts/`, `testdata_local/`, `runs_local/`, `runs/`),
  Starter-Skript, initiales `workspace.json`, Initial-Commit.
* **`portable` ist standardmäßig `aus`.**

### 11.4 Klonen (Schritt 2)
* Ein Klon ist eine **Arbeitskopie**: **neue** Workspace-UUID, **frisches** Git
  (`init -b main`), Verweise werden neu gebunden, **keine** Historie wird übernommen.

### 11.5 Löschen (Schritt 3)
* Löschen verschiebt das Artefakt samt Begleitdateien in **`.trash/`** im Workspace
  (**reversibel**); der Index-Eintrag entfällt, der zugehörige Editor schließt automatisch.
* **`.trash/`** ist per `.gitignore` ausgenommen, wird vom Reconcile ignoriert und hat
  **keine TTL** (bleibt bis zur manuellen Leerung).
* **Schutzregel:** Das Löschen **zentraler/Remote-DB-Entitäten ist ausschließlich dem Admin
  vorbehalten**. Normale Nutzer dürfen zentrale Entitäten nur **referenzieren**, nicht ändern
  oder löschen.

### 11.6 Verantwortlichkeit / Single Writer (Schritt 4)
* **Git = zentrale und einzige Wahrheit für die Workspace-Dateien.**
* **PostgreSQL** = Team-Metadaten, **Status + Referenz** auf Git-Snapshot/-Branch, zentrale
  Entitäten (SLA, Releases, Nutzer). **Redis** = Master-Pools. **InfluxDB** = Metriken.
* Jeder Store hat **genau einen** Schreiber; alle anderen **referenzieren** über IDs/Hashes.
* **Rechte:** Zentrale DB-Entitäten (z. B. SLA) werden **nur von berechtigten Admins**
  angelegt/geändert/gelöscht.

### 11.7 Team-Verwendung (Schritt 5)
* Die **DB** hält den **Status und die Referenz** auf einen Git-Snapshot/-Branch; **Git** ist
  die Wahrheit für die Dateien. Austausch läuft über **Remote-Git** (local dev → remote →
  clone/checkout → Lasttest).
* **Stände-Modell:** Git-Branch = Workspace-Dateien. Ein **Teststand** ist eine **DB-Referenz**
  auf `commit_sha`/Branch; für einen Run entsteht daraus ein **immutable Snapshot**
  (Copy-on-Run) mit `tested_hash` je Skript.

### 11.8 Bereiche lokal / backend / git & Konflikte (Schritt 6)
* **Lokal:** Arbeitskopie, Git-Repo, `.trash/`.
* **Backend/DB:** zentrale Entitäten, Status, Referenzen.
* **Git:** Source of Truth für Workspace-Dateien.
* **Konflikte:** **hash-basiert**. Weicht der lokale Stand vom Backend ab, wird ein **Konflikt
  gemeldet und inline entschieden** – **kein stilles Überschreiben**.

### 11.9 Arbeiten an unterschiedlichen Rechnern (Schritt 7)
* **Portabilität** steuert ein Flag `portable` (Default `aus`; geführt im **Manifest +
  DB-Spiegel**). Aktivierung → **DB-Eintrag** + **separater Nutzer-Branch**
  (`homeoffice/<user>/<workspace>`), nur für diesen Nutzer sichtbar.
* **Sicherungs-Hinweis:** Bei aktiver Portabilität wird der Nutzer beim Sichern informiert,
  dass in den Branch gepusht wird – die Meldung ist **abstellbar**; Portabilität ist
  **jederzeit abschaltbar**.
* **Trigger (z. B. „morgen Homeoffice"):** Das System legt eine Arbeitskopie im zentralen Git
  an (nur für mich sichtbar) + einen DB-Eintrag.
* **Login auf einem anderen Rechner:** **automatischer Abgleich aller** dem Nutzer
  zugeordneten Workspaces – **klonen**, falls lokal neu, **pullen**, falls vorhanden.
* **Offline:** Lokal auf dem letzten Stand weiterarbeiten (Hinweis „offline/ungesynct"),
  **Merge nach** Wiederverbindung.

### 11.10 Anzeige der Overlay-Knoten
* Remote-DB-Entitäten erscheinen als **read-only Knoten** im selben Baum, mit Badge
  **„remote" / „geerbt"**; zentrale Admin-Entitäten sind sichtbar, aber **nicht editierbar**.
* Es gelten die Anzeige-Regeln aus §3 (keine GUIDs, Dateiname ≠ Anzeigename) und das
  Design-System aus §8 (keine Inline-Styles, zentrale Klassen).


