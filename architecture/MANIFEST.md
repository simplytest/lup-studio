# luprunner – Das Architektur- & Governance-Manifest (Verbindlich)

> **Gültigkeit:** Dieses Manifest ist die unumstößliche Verfassung für die gesamte Entwicklung von `luprunner`.  
> Jeder Entwickler und jeder KI-Agent ist verpflichtet, diese Regeln strikt einzuhalten. Keine Abweichungen, keine Hacks, keine Monolithen.

---

## 1. Clean Code & Architektur-Grundsätze

1. **Keine Monolithen (No Large Files):**
   * Niemals monolithische Dateien erzeugen (wie das 2.500-Zeilen-HTML des Prototyps).
   * UI-Komponenten sind modular und übersichtlich zu halten (Richtwert: max. 150–200 Zeilen pro Komponente).
   * Jede Datei hat genau eine Verantwortung (*Single Responsibility Principle*).
2. **Eigene Subfolder für jeden Bereich (Kein Sammelordner):**
   * Jede fachliche Domäne, jede Schicht und jedes UI-Panel liegt in einem eigenen Subfolder.
   * Keine flachen Verzeichnisse, in denen Dutzende unzusammenhängende Dateien liegen.
3. **Strikte Trennung von HTML, CSS und Code:**
   * HTML/Templates = reine semantische Struktur.
   * CSS = modulare Stylesheets / Utility-Definitionen.
   * JS/TS/Python = reine Logik in ES-Modulen bzw. Python-Services.
4. **DRY (Don't Repeat Yourself):**
   * Keine duplizierte Logik. Wiederkehrende Abläufe, UI-Elemente und APIs werden in wiederverwendbare Services ausgelagert.

---

## 2. Pluggable Execution Engine (Adapter-Muster)

`luprunner` ist eine **Engine-agnostische Lasttest-Plattform**. Die Ausführungsschicht ist vollständig entkoppelt:

```mermaid
flowchart TD
    CORE["🎯 luprunner Core\n(Auth, Workspaces, Git, DB, Data-Pools, UI)"]
    CORE --> ADAPTER["🔌 LoadEngineAdapter (Interface)"]
    ADAPTER --> K6["⚡ k6 Adapter (Default, Go/JS)"]
    ADAPTER --> JMETER["☕ JMeter Adapter (.jmx / Java)"]
    ADAPTER --> FUTURE["🔮 Zukünftige Engines (Locust, Gatling)"]
```

* **Auswahl bei Projekt-Neuanlage:** Der Benutzer wählt beim Erstellen des Projekts die Engine (`k6` oder `JMeter`).
* **Einheitliches Interface (`LoadEngineAdapter`):**
  * `validate_script(content)` $\rightarrow$ Syntax- & Lint-Prüfung
  * `generate_from_har(har_data)` $\rightarrow$ HAR in Zielskript (.js / .jmx)
  * `run_1vu_smoke(script_path)` $\rightarrow$ Isolierter Smoke-Test mit Log-Streaming
  * `spawn_load_worker(scenario, vus)` $\rightarrow$ Parallele Prozess-Instanzen pro Skript/Workload
  * `stop_worker(handle)` $\rightarrow$ Not-Aus / Graceful Stop
  * `metrics_pipeline` $\rightarrow$ Standardisierte Weiterleitung an InfluxDB
* **Plattform-Konsistenz:** Workspaces, Git, DB-Releases, Redis-Testdatenpools und Grafana-Reports bleiben für alle Engines zu 100% identisch.

---

## 3. Zwei-Stufen-Persistenz: Single Point of Truth & Git

* **PostgreSQL = Single Point of Truth (Wahrheit & Ausführung):**
  * Der Controller und die 50.000-VU-Lastagenten führen Lasttests **ausschließlich** aus freigegebenen Ständen der PostgreSQL-DB aus.
  * Release-Snapshots in der DB sind unveränderlich (*Immutable*) und revisionssicher.
* **Lokale Festplatte + Git = Arbeitsplatz:**
  * Jedes Projekt besitzt einen lokalen Workspace auf der Festplatte mit automatisch initialisiertem Git-Repository (`git init -b main`).
  * Automatische Boilerplates: `.gitignore`, `README.md`, `config.json`, Verzeichnisstruktur.
  * Git-Aktionen im UI: Status, Commit, Branching, Log, Diff (inkl. neuer Dateien via Intent-to-Add).
* **Freigabe-Workflow:**
  * Lokal entwickeln $\rightarrow$ lokal testen (1 VU) $\rightarrow$ lokal committen $\rightarrow$ **"In DB freigeben (Release)"**.

---

## 4. Dateiverwaltung & Explorer-Regeln (80+ Skripte)

1. **Ordnerhierarchie:** Skripte können in Ordnern strukturiert werden (z. B. `auth/`, `checkout/`).
2. **Zielordner-Primat (`selectedFolder`):**
   * Der aktuell in der Baumansicht ausgewählte Ordner ist der aktive Zielordner.
   * **Jedes** neue Skript (ob manuell, per Recorder, HAR-Import oder Upload) wird **automatisch im ausgewählten Ordner** angelegt.
3. **Explorer-Aktionen:**
   * `+` am Ordner (Sofort-Erstellung im Ordner)
   * `✏️` Ordner umbenennen (Dateisystem + DB synchronisiert)
   * `🗑️` Ordner löschen (enthaltene Skripte werden sicher nach Root verschoben, kein Datenverlust)
   * `📁→` Skripte zwischen Ordnern verschieben
4. **HAR-Child-Prinzip:**
   * Rohe `.har`-Quelldateien werden als Child des generierten Skripts gespeichert.
   * Ein Klick auf "Regenerieren" erzeugt das Skript jederzeit verlustfrei neu aus der Original-HAR.

---

## 5. UI/UX Mandat: VS Code Look & Feel

1. **Vertikale Activity Bar ganz links (Nur Icons, kein Text):**
   * `📁` **Projekt / Explorer**
   * `🔍` **Suchen**
   * `🌿` **Git Versionskontrolle**
   * `⚙️` **Globale Einstellungen**
   * `🎯` **Lasttest-Controller** (50k VUs, Szenarien)
   * `📊` **Testdaten-Pools** (Master-Redis, Slicing)
   * `📝` **Backlog & Notizen**
   * `📈` **Ausführungen & Berichte**
   * `👤` **Benutzerprofil** (Unten verankert)
2. **Multi-Tab Editor:**
   * Mehrere Skripte parallel in horizontalen Tabs geöffnet.
   * Dirty-Indicator `*` bei ungespeicherten Änderungen.
3. **Ausblendbares Log- & Output-Panel unten:**
   * Skript-spezifische Ausgaben und Streaming-Logs der 1-VU-Sandbox.
   * Jederzeit ein- und ausklappbar für maximale Editorfläche.

---

## 6. Benutzerverwaltung & Privater Workspace

1. **Authentifizierungspflicht:**
   * Systemzugriff erfordert Login via **E-Mail und Passwort + Registrierung**.
   * JWT-Session-Verwaltung.
2. **Privater Benutzerbereich & Workspace-Pfad:**
   * Im Benutzerprofil wird der genaue physische Pfad für lokale Arbeitsbereiche hinterlegt (`local_workspace_path`).
   * Bei Projekt-Neuanlage wird das lokale Git-Repository exakt im privaten Verzeichnis dieses Nutzers initialisiert.
   * Multi-User-Sicherheit: Vollständig getrennte lokale Festplattenbereiche für unterschiedliche Entwickler.

---

## 7. Multi-Agent Rollen & Governance

* **🎯 SPOC (Lead Orchestrator):** Koordiniert Fachagenten, wahrt das Manifest, verhindert Hacks.
* **💻 Frontend Agent:** Entwickelt modulare Komponenten (ActivityBar, Explorer, TabEditor, Panels).
* **⚙️ Backend Agent:** Entwickelt FastAPI-Services mit Pydantic v2 Typisierung und isolierter Business-Logik.
* **🗄️ DB Architect Agent:** Verwaltet PostgreSQL-Schemas, Migrationen und unveränderliche Release-Snapshots.
* **⚡ Redis & Data-Pool Agent:** Gewährleistet Sub-Millisekunden-Testdatenabruf ($< 0{,}1\text{ ms}$) via `xk6-redis`.
* **📈 InfluxDB / Telemetrie Agent:** Verwaltet die zweistufige Metrikerfassung (lokal auf Agenten, Merge auf Controller).
* **📊 Grafana Agent:** Pflegt deklarative Dashboards für 50.000 VUs.
* **📝 Documentation Agent:** Hält Manifest, Spezifikationen und API-Docs synchron.
