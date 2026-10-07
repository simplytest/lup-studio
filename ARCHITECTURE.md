# Architektur- und Spezifikationsdokument
## Verteilte k6-Lasttestplattform (`luprunner`)

**Status:** Aktualisiert (Revision 2 – PostgreSQL, InfluxDB, VuGen Web-Studio)  
**Autor:** luprunner Architektur-Team  
**Datum:** Oktober 2026  

---

## 1. Systemvision und Kernanforderungen

`luprunner` ist eine vollständige, hochperformante Enterprise-Lasttest-Suite auf Basis von **Grafana k6**, inspiriert von Werkzeugen wie HP/Micro Focus LoadRunner (VuGen + Controller + Analysis) und NeoLoad – jedoch realisiert mit modernem Web-Stack und ohne Abhängigkeit von Kubernetes.

### Zentrale Komponenten & Neuerungen:
* **Controller Web-Oberfläche als zentraler Single Point of Entry:**
  * **VuGen-Äquivalent im Browser:**
    * **Browser-Recorder:** Start eines Browsers (z. B. Chromium via Playwright/Puppeteer) zu einer Ziel-URL, Aufzeichnung des Netzwerkverkehrs als HAR-Datei und automatische Konvertierung in k6-JavaScript-Skripte (`har-to-k6`).
    * **Integrierter Code-Editor (Monaco / VS Code Web):** Vollwertiger Editor im Browser zum Bearbeiten der k6-Skripte mit Syntax-Highlighting und Autovervollständigung.
    * **Lokaler Testlauf (1 VU):** Direkte interaktive Validierung und Ausführung des Skripts mit 1 VU direkt aus der Web-UI vor Verteilung auf den Cluster.
  * **Projekt- und Skriptverwaltung:**
    * Projekte mit mehreren Skripten, globalen Projektkonfigurationen und skriptspezifischen Überschreibungen (Optionen, ENV-Variablen, Thresholds).
    * Speicherung aller Skripte, Versionen und Konfigurationen in **PostgreSQL**.
  * **Testdaten-Management:** Lokale Verwaltung, Upload (CSV/JSON), Validierung und Pool-Zuweisung direkt in der Web-Oberfläche.
  * **Szenarien- & Lasttest-Controller:** Definition von Ramp-Up-Kurven, VU-Zuweisungen pro Agent, Zielzeiten und Not-Aus-Steuerung.
* **Agent-Knoten (Linux-first / Docker):**
  * Leichtgewichtiger Daemon, automatische Registrierung und Health-Checks.
  * Lokales RAM-Redis für Sub-Millisekunden-Testdatenabruf ($< 0{,}1\text{ ms}$) per `xk6-redis`.
  * **Lokale Agent-InfluxDB (High-Resolution):** Speichert hochaufgelöste Roh-/Sekundenmetriken direkt auf dem Agenten ohne Netzwerk-Flaschenhals.
* **Zweistufige Metrik- & Persistenzarchitektur (Docker-basiert):**
  * **PostgreSQL (Docker):** Relationale Metadaten (Projekte, Skripte, Versionen, Testlauf-Konfigurationen, Agenten-Registry, Run-Historie).
  * **Zentrale InfluxDB (Docker):** Zentrale Instanz auf dem Controller. Die Agenten übertragen ihre aggregierten Metriken periodisch dorthin (Merge & Consolidation).
  * **Lokale InfluxDB pro Agent:** Temporäre, hochgenaue Metrik-Pufferung auf jedem Lastknoten.
  * **Grafana (Docker):** Vorkonfiguriertes Dashboard für Live- und Post-Run-Visualisierung (angebunden an zentrale InfluxDB und PostgreSQL).
  * **Jinja2-Reports:** Eigenständige, per Klick exportierbare HTML-Reports.

---

## 2. Gesamtsystem-Architektur

```mermaid
flowchart TB
    subgraph CONTROLLER_HOST["Controller-Host (Web-Entrypoint auf Port 9100)"]
        subgraph WEB_STUDIO["Integriertes Web-Studio (VuGen & Controller)"]
            RECORDER["Browser-Recorder\n(Chromium / HAR -> k6)"]
            EDITOR["Monaco / VS Code Web Editor\n(Skript-Editor & Debugger)"]
            RUN_1VU["1-VU Smoke Runner\n(Lokale Verifikation)"]
            PROJECT_MGR["Projekt- & Datenverwaltung\n(Skripte, Pools, Configs)"]
            SCENARIO_CTRL["Lasttest-Controller\n(Agent-Verteilung, Run-Orchestrierung)"]
        end

        API["FastAPI REST & WebSocket Hub"]
        BUFFER["Master-Redis Puffer-Engine"]
        MERGE_SVC["Metrik-Konsolidierungs- & Merge-Dienst"]
        REPORTER["Jinja2 HTML-Berichtsgenerator"]

        WEB_STUDIO <--> API
        API --> BUFFER
        API --> MERGE_SVC
        API --> REPORTER
    end

    subgraph DOCKER_INFRA["Zentrale Infrastruktur (Docker Compose)"]
        M_REDIS[("Master-Redis\n(Globale Pools & Locks)")]
        POSTGRES[("PostgreSQL\n(Projekte, Skripte, Metadaten)")]
        C_INFLUX[("Zentrale InfluxDB\n(Konsolidierte Testmetriken)")]
        GRAFANA["Grafana-Dashboard\n(Live- & Run-Dashboards)"]

        BUFFER <--> M_REDIS
        API <--> POSTGRES
        MERGE_SVC --> C_INFLUX
        GRAFANA --> C_INFLUX
        GRAFANA --> POSTGRES
    end

    subgraph AGENT_1["Agent-Knoten 1 (Linux Host / Container)"]
        D_1["Agent-Daemon-Service"]
        R_1[("Lokales RAM-Redis\n(<0.1ms Datenpuffer)")]
        L_INFLUX_1[("Lokale InfluxDB\n(Hochauflösend)")]
        K6_1["k6 Runner (xk6-redis / k6-influxdb)"]

        D_1 --> R_1
        K6_1 -->|xk6-redis LPOP| R_1
        K6_1 -->|k6 push| L_INFLUX_1
        D_1 -->|Merge-Transfer| MERGE_SVC
    end

    subgraph AGENT_N["Agent-Knoten N (Linux Host / Container)"]
        D_N["Agent-Daemon-Service"]
        R_N[("Lokales RAM-Redis\n(<0.1ms Datenpuffer)")]
        L_INFLUX_N[("Lokale InfluxDB\n(Hochauflösend)")]
        K6_N["k6 Runner (xk6-redis / k6-influxdb)"]

        D_N --> R_N
        K6_N -->|xk6-redis LPOP| R_N
        K6_N -->|k6 push| L_INFLUX_N
        D_N -->|Merge-Transfer| MERGE_SVC
    end

    %% Kommunikation
    D_1 <-->|Heartbeat, Quoten, Skripte| API
    D_N <-->|Heartbeat, Quoten, Skripte| API
```

---

## 3. VuGen-Web-Studio & Skripterstellung

Die Controller-Weboberfläche fungiert als vollständiges Testentwicklungs- und Verwaltungswerkzeug.

```mermaid
flowchart LR
    A["1. Ziel-URL eingeben"] --> B["2. Headless/Headed Browser öffnen\n(Playwright/Puppeteer)"]
    B --> C["3. Benutzerinteraktion aufzeichnen\n(Network Traffic -> HAR)"]
    C --> D["4. Automatische Konvertierung\n(har-to-k6 Engine)"]
    D --> E["5. Monaco Web Editor\n(Parameterisierung, Korrelationen)"]
    E --> F["6. 1-VU Probelauf im UI\n(Interaktive Console & Validierung)"]
    F --> G["7. Speichern in PostgreSQL\n(Versioniertes Projektskript)"]
```

### 3.1 Funktionsumfang des Web-Studios:
1. **Integrierter Browser-Recorder:**
   * Anwender startet im Web-UI eine Aufzeichnungssitzung mit Ziel-URL.
   * Controller startet eine Chromium-Instanz und zeichnet HTTP-Requests, Header, Cookies und Payloads als HAR auf.
   * Der Konverter generiert ein sauberes k6-Szenario-Skript mit Filterung statischer Assets (Bilder, Schriften, Tracker) nach konfigurierbaren Whitelists/Blacklists.
2. **Monaco Editor Integration (VS Code Web):**
   * Vollwertiger Monaco Editor im Browser mit k6 JavaScript/TypeScript API-Typdefinitionen.
   * Funktionen: Find & Replace, Code-Folding, Parameter-Mapping, Syntax-Checks.
3. **1-VU Probelauf (Interactive Sandbox):**
   * Ausführung mit einem Klick auf "Testlauf (1 VU)" direkt auf dem Controller oder einem ausgewählten Entwicklungs-Agenten.
   * Live-Streaming von `console.log`, Fehlermeldungen, HTTP-Statuscodes und Antwortzeiten in ein Terminal-Fenster im Browser.
   * Verhindert das Ausrollen fehlerhafter Skripte auf die Last-Agenten.

---

## 4. Projekt- und Konfigurationsverwaltung (Baumstruktur & Deep-Copy)

> [!NOTE]
> Die vollständige Spezifikation zur Vererbung, Klon-Mechanik, Skripterstellung und dem integrierten Backlog befindet sich in [PROJECT_STRUCTURE_SPEC.md](file:///Users/alexeyziganow/luprunner/PROJECT_STRUCTURE_SPEC.md).

### 4.1 Baumförmige Projekt-Hierarchie & Entitäten-Topf
Ein Projekt bündelt autark alle zugehörigen Elemente ohne externe Referenzen:
* **Globale Projekt-Konfiguration:** Standard-Header, Basis-URLs, globale Umgebungsvariablen (`__ENV`), Timeout-Defaults, SSL-Regeln.
* **Projekt-Backlog:** Notizen, Testideen, funktionale Anforderungen und To-Dos direkt im Projekt.
* **Testdaten-Pools:** Lokale Schemas, CSV/JSON-Dateien und Quotenregeln (siehe [TESTDATA_SPEC.md](file:///Users/alexeyziganow/luprunner/TESTDATA_SPEC.md)).
* **k6 Skript-Katalog:**
  * Skriptspezifische Konfiguration (partielles oder vollständiges Überschreiben globaler Properties per Deep-Merge).
  * 4 Erstellungspfade: Browser-Recorder, HAR-Upload & Konvertierung, Standard-Boilerplate-Vorlage oder Import als echte Kopie.
* **Lasttest-Szenarien:** Workload-Profile (VUs, Ramp-Up, Agent-Zuweisung, Thresholds).
* **Testläufe:** Snapshot der damaligen Konfigurationen, Audit-Protokolle und InfluxDB-Ergebnisse.

### 4.2 Klonen (Deep-Copy Prinzip)
* Beim Klonen eines Projekts werden **alle Entitäten als echte Kopien** dupliziert (Skripte, Konfigurationen, Szenarien, Pools, Backlog).
* **Historische Testläufe werden ausgenommen** (das geklonte Projekt startet mit leerer Lauf-Historie).
* Es entstehen **keine Referenzen** zum Originalprojekt; Änderungen im Klon sind zu 100% isoliert.

### 4.3 Lokales Git-Repository & Single Point of Truth (SPoT) Release-Architektur
* **Lokales Git-Repository je Projekt:** Jedes Projekt besitzt einen autarken Ordner auf der Festplatte (`projects_workspace/<project_id>/`) inklusive `.git`, `.gitignore`, `README.md`, `config.json` und Unterverzeichnissen `scripts/`, `data/`, `scenarios/`.
* **Ordner-Hierarchie für Skripte:** Zur Beherrschung von 80+ Skripten werden Skripte in logischen Ordnern (`auth/`, `checkout/`, `catalog/`) organisiert und im UI als auf-/zuklappbare Baumknoten gerendert.
* **Integrierte Git-Steuerung:** Git Status, Commit, Branching, Log und Diff direkt im Studio steuerbar.
* **PostgreSQL als Single Point of Truth (SPoT):**
  * Entwickler arbeiten frei und schnell lokal auf der Platte mit 1-VU Sandbox-Läufen.
  * Erst nach Verifikation wird per **"In DB freigeben (Release)"** ein unveränderlicher Snapshot (Version `v1.x.y`, Git Commit Hash, Skripte, Ordner) in PostgreSQL gespeichert.
  * Der Lasttest-Controller und die verteilten Agents (50.000 VUs) führen **ausschließlich freigegebene Stände aus der DB** aus – niemals unfertige lokale Dateien. Dies garantiert 100% Audit-Sicherheit und Ausführungskonsistenz.

---

## 5. Zweistufige InfluxDB-Metrik-Architektur & Konsolidierung

Um Netzwerk-Engpässe und Packet-Drops bei $50.000+$ VUs zu verhindern, wird die Metrikerfassung entkoppelt:

```mermaid
sequenceDiagram
    autonumber
    participant K6 as k6 Runner (Agent)
    participant LA as Lokale Agent-InfluxDB
    participant AG as Agent-Daemon
    participant CTRL as Controller Merge-Dienst
    participant CI as Zentrale InfluxDB (Docker)
    participant GRAF as Grafana Dashboard

    Note over K6,LA: High-Speed Local Ingest (kein Netzwerklatenz-Risiko)
    loop Während Testlauf
        K6->>LA: Hochauflösende Roh-Metriken pushen (100ms - 1s Intervalle)
    end

    Note over AG,CI: Entkoppelte periodische Übertragung
    loop Alle 2-5 Sekunden (Batch Transfer)
        AG->>LA: Abfrage komprimierter Zeitfenster (Downsampled / Tagged)
        AG->>CTRL: Batch-Payload per HTTP POST senden
        CTRL->>CI: Mergen & Schreiben in zentrale InfluxDB (mit Agent-Tags)
    end

    GRAF->>CI: Live-Abfrage für zentrales Dashboard (Aktuelle VUs, TPS, p95)
```

### Vorteile dieser Architektur:
* **Entlastung des Netzwerks:** Kein direkter Stream von $50.000$ VUs über das Netzwerk in eine einzelne Datenbank.
* **Fehlertoleranz:** Sollte die Verbindung zwischen Agent und Controller kurzzeitig schwanken, speichert die lokale InfluxDB alle Daten verlustfrei zwischen.
* **Zentraler Merge:** Auf dem Controller werden die Daten mit Tags (`agent_id`, `run_id`, `scenario_id`) versehen und in die zentrale InfluxDB geschrieben.

---

## 6. Testdaten-Management, Virtuelle Spalten & Daten-Engine

Das Testdaten-Subsystem von `luprunner` bietet eine hochflexible, spaltenorientierte Datenverwaltung für Enterprise-Szenarien, einschließlich virtueller Generatoren, SQL-Importen und asynchroner FIFO/LIFO/Recycle-Puffer.

### 6.1 Import-, Export- & Quellen-Unterstützung
1. **Multi-Format Ingestion:**
   * Import aus **CSV**, **TSV** und **Fixed-Position / Fixed-Width** Dateien mit interaktiver Spalten- und Feldselektion beim Import.
   * Selektiver Export von gefilterten oder transformierten Datenbeständen.
2. **Datenbank-Direktimport (SQL DataSource):**
   * Import per SQL-Query aus externen Datenbankquellen (PostgreSQL, Oracle, SQL Server, MySQL usw.) direkt in den Datenpool.
3. **Manuelle Datenpflege & Zell-Editor:**
   * Tabellarische Inline-Bearbeitung von Datensätzen und Spalten direkt in der Weboberfläche (Hinzufügen, Löschen, Editieren auf Zellebene).

### 6.2 Spalten-Definition & Metadaten-Regeln
* **Typisierung & Validierung:**
  * Datentypen: `STRING`, `INTEGER`, `DECIMAL`, `BOOLEAN`, `DATE`, `JSON`.
  * Einschränkungen: `max_length`, `unique` / `not unique`, `nullable`.
  * Automatische Schema-Erweiterung: Wird ein Spaltenname referenziert oder geschrieben (`put`), der noch nicht im Pool existiert, legt das System automatisch eine Standard-Spalte mit Default-Werten an.

### 6.3 Virtuelle Spalten (Funktionale Datengeneratoren)
Spalten müssen nicht zwingend statisch mit Werten befüllt sein, sondern können als **virtuelle Funktionsspalten** definiert werden. Bei jedem Lesezugriff wird der Wert dynamisch berechnet:
* `Seq(start, stop, step)`: Fortlaufende Sequenzen (z. B. fortlaufende Rechnungsnummern).
* `Time()` / `Date(format)`: Aktuelle Zeitstempel oder formatierte Datumswerte.
* `RandomInt(min, max)`: Zufallszahlen in definiertem Bereich.
* `RandomString(length, charset)`: Zufällige Strings, Hashes oder Alphanumerika.
* `UUID()`: Eindeutige UUIDv4 Tokens.

### 6.4 Spaltenbasierte Zugriffs-API & Virtuelle Zeilen
Der Datenzugriff aus dem k6-Skript bzw. dem Agenten erfolgt flexibel auf Spaltenebene:

```javascript
// Beispielhafter k6 Daten-Client-Zugriff
import { DataPool } from 'k6/x/luprunner-data';

const pool = new DataPool('customer_pool');

export default function () {
  // 1. Spaltenselektiver Lesezugriff mit Re-Queue (Rotierend)
  // Liest 'email', 'tier', 'token', entfernt sie oben und hängt sie unten wieder an
  const user = pool.get('email,tier,token');
  console.log(user.email, user.tier);

  // 2. Ohne Spaltenangabe: Liest alle definierten Spalten der virtuellen Zeile
  const fullRecord = pool.get(); 

  // 3. Destruktiver Lesezugriff (Einmal-Accounts)
  // Liest Werte, entfernt sie permanent aus dem Puffer (kein Zurückschreiben)
  const oneTimeVoucher = pool.pop('voucher_code,max_uses');

  // 4. Schreibzugriff (Schreiben/Aktualisieren zur Laufzeit)
  // Schreibt neue Werte; existiert die Spalte noch nicht, wird sie automatisch angelegt
  pool.put('processed_order_id', 'ORD_991823');
}
```

### 6.5 Asynchrone Puffer-Mechanik (Master- & Local-RAM-Redis)
* **Virtuelle Rows:** Werden nur bestimmte Spalten angefordert (z. B. `get("email,tier")`), baut die Engine zur Laufzeit eine schlanke virtuelle Zeile aus den angegebenen Spalten-Vektoren zusammen.
* **Asynchroner Spaltenlauf:** In Redis können die Spalten als separate Ringpuffer / Listen geführt werden, was minimale Speichernutzung und maximale Durchsatzraten ($< 0{,}1\text{ ms}$) ermöglicht.
* **`get(...)` vs `pop(...)` vs `put(...)`:**
  * **`get(cols)`**: RPOPLPUSH / LPOP + RPUSH (Rotierender Datenkonsum).
  * **`pop(cols)`**: LPOP (Verbrauchender Einmal-Konsum).
  * **`put(col, val)`**: RPUSH / SET (Rückschreiben generierter Transaktionsergebnisse zur Laufzeit).

---

## 7. Datenbankschema für PostgreSQL

```sql
-- Aktivierung von UUID-Unterstützung
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Projekte
CREATE TABLE projects (
    project_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(128) NOT NULL UNIQUE,
    description TEXT,
    global_config JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Projektskripte (k6-Code)
CREATE TABLE project_scripts (
    script_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
    name VARCHAR(128) NOT NULL,
    description TEXT,
    content_js TEXT NOT NULL,
    script_options JSONB DEFAULT '{}'::jsonb,
    version INT DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_project_script UNIQUE (project_id, name)
);

-- 3. Datenpools Metadaten
CREATE TABLE data_pools (
    pool_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
    name VARCHAR(128) NOT NULL,
    pool_type VARCHAR(32) DEFAULT 'UNIQUE_CONSUME', -- UNIQUE_CONSUME, REUSABLE_ROUNDROBIN
    total_records INT DEFAULT 0,
    file_path TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. Test-Szenarien
CREATE TABLE test_scenarios (
    scenario_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
    name VARCHAR(128) NOT NULL,
    target_total_vus INT NOT NULL,
    duration_seconds INT NOT NULL,
    workload_profile JSONB NOT NULL, -- Stages, Ramp-up, Skript-Gewichtungen
    threshold_rules JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Registrierte Agenten
CREATE TABLE registered_agents (
    agent_id VARCHAR(64) PRIMARY KEY,
    hostname VARCHAR(255) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    cpu_cores INT NOT NULL,
    memory_total_mb BIGINT NOT NULL,
    status VARCHAR(32) NOT NULL, -- ONLINE, BUSY, OFFLINE, DRAINING
    last_heartbeat TIMESTAMP WITH TIME ZONE NOT NULL,
    registered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. Testläufe (Historie)
CREATE TABLE test_runs (
    run_id VARCHAR(64) PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects(project_id),
    scenario_id UUID REFERENCES test_scenarios(scenario_id),
    scenario_name VARCHAR(128) NOT NULL,
    status VARCHAR(32) NOT NULL, -- PREPARING, STAGED, RUNNING, COMPLETED, FAILED, ABORTED
    target_vus INT NOT NULL,
    duration_seconds INT NOT NULL,
    agent_count INT NOT NULL,
    scheduled_start_time TIMESTAMP WITH TIME ZONE,
    actual_start_time TIMESTAMP WITH TIME ZONE,
    end_time TIMESTAMP WITH TIME ZONE,
    total_requests BIGINT DEFAULT 0,
    total_errors BIGINT DEFAULT 0,
    avg_latency_ms NUMERIC(10,3),
    p95_latency_ms NUMERIC(10,3),
    p99_latency_ms NUMERIC(10,3),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 7. Agenten-Zuweisung je Testlauf
CREATE TABLE run_agent_allocations (
    allocation_id SERIAL PRIMARY KEY,
    run_id VARCHAR(64) NOT NULL REFERENCES test_runs(run_id) ON DELETE CASCADE,
    agent_id VARCHAR(64) NOT NULL REFERENCES registered_agents(agent_id),
    allocated_vus INT NOT NULL,
    data_quota_records INT DEFAULT 0,
    status VARCHAR(32) NOT NULL, -- ASSIGNED, PREPARED, EXECUTING, COMPLETED, ERROR
    error_message TEXT
);
```

---

## 8. Docker-Infrastruktur & Komponenten

Die gesamte Backend-Infrastruktur wird vorkonfiguriert per `docker-compose.yml` gestartet:

```yaml
version: '3.8'

services:
  # 1. Zentraler Controller (Web-Studio, VuGen, Orchestrator)
  controller:
    build:
      context: .
      dockerfile: docker/Dockerfile.controller
    ports:
      - "9100:9100"
    environment:
      - DATABASE_URL=postgresql://luprunner:lupsecret@postgres:5432/luprunner_db
      - CENTRAL_INFLUXDB_URL=http://influxdb:8086
      - CENTRAL_INFLUXDB_TOKEN=luprunner-token-secret
      - MASTER_REDIS_URL=redis://redis:6379/0
    depends_on:
      - postgres
      - influxdb
      - redis

  # 2. Relationale Datenbank
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: luprunner
      POSTGRES_PASSWORD: lupsecret
      POSTGRES_DB: luprunner_db
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data

  # 3. Zentrale Zeitreihendatenbank
  influxdb:
    image: influxdb:2.7-alpine
    ports:
      - "8086:8086"
    environment:
      - DOCKER_INFLUXDB_INIT_MODE=setup
      - DOCKER_INFLUXDB_INIT_USERNAME=admin
      - DOCKER_INFLUXDB_INIT_PASSWORD=adminpassword123
      - DOCKER_INFLUXDB_INIT_ORG=luprunner
      - DOCKER_INFLUXDB_INIT_BUCKET=k6_metrics
      - DOCKER_INFLUXDB_INIT_ADMIN_TOKEN=luprunner-token-secret
    volumes:
      - influxdata:/var/lib/influxdb2

  # 4. Master-Redis (Globale Datenpools & Laufzeitpuffer)
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redisdata:/data

  # 5. Grafana Dashboarding
  grafana:
    image: grafana/grafana:10.4.0
    ports:
      - "3000:3000"
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=admin
    volumes:
      - ./docker/grafana/provisioning:/etc/grafana/provisioning
    depends_on:
      - influxdb
      - postgres

volumes:
  pgdata:
  influxdata:
  redisdata:
```

---

## 9. Zusammenfassung der Umsetzungsschritte

1. **PostgreSQL & Docker Compose Basis:**
   * PostgreSQL-Init-Skripte mit Tabellen für Projekte, Skripte, Szenarien und Testläufe.
   * Zentrale InfluxDB 2.x und Grafana-Provisioning mit vordefiniertem k6-Dashboard.
2. **Controller Web-Studio (VuGen & Projektmanager):**
   * FastAPI Backend mit REST-Routen für Projekte, Skripte und Versionen.
   * Browser-Recorder: Chromium-Headless startet Ziel-URL, zeichnet HAR auf, wandelt in k6-Syntax um.
   * Monaco Editor Einbindung im Web-UI mit k6-Autovervollständigung.
   * 1-VU Sandbox-Ausführer für direkte interaktive Vorab-Tests.
3. **Zweistufiges InfluxDB-Streaming & Merge:**
   * Agent-Daemon startet lokale InfluxDB-Instanz (oder Influx-kompatiblen Ingest).
   * k6 streamt lokale Metriken mit höchster Präzision.
   * Batch-Merge-Worker auf dem Agenten synchronisiert die Pakete zur zentralen Controller-InfluxDB.
4. **Testdaten-Management & Agent-Orchestrierung:**
   * CSV/JSON Pool-Upload im Web-UI.
   * Quoten-Verteilung und Ausführung mit synchronisiertem $T_0$-Start für 50.000+ VUs.
