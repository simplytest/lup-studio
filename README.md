# luprunner

**luprunner** ist eine zentrale Lasttest-Plattform für Recording-, HAR-, OpenAPI/Flow- und Skript-basierte Lasttests mit **Grafana k6** und **Apache JMeter**.

Bis zur eigentlichen Ausführung arbeitet die Anwendung engine-unabhängig auf einer gemeinsamen **Flow Intermediate Representation (Flow IR)** und steuert Modellierung, Autokorrelation, Testdaten-Pools (Redis), SLAs, Ressourcenplanung und verteilte Ausführung zentral über das Studio.

> **Ausführliche Dokumentation & Benutzerhandbuch:**  
> **[luprunner Dokumentation (GitHub Pages)](https://simplytest.github.io/lup-studio/)** · Lokaler Build: `docs/_build/index.html`

![luprunner Studio – Projekt-Explorer und Arbeitsfläche](assets/images/studio-shell-explorer.png)

---

## Kernfunktionen

- **Recording & HAR Studio:** Browser-Aufzeichnungen (CDP mit mitgeliefertem Chromium), HAR-Bereinigung, Event-Driven Replay und 6-Schritt-Wizard zum fertigen Flow.
- **Flow Studio & Skript-Editoren:** Visueller Node-Canvas (`Init` / `Run` / `Teardown`), Node-Workbench, k6-Code-Editor, visueller **JMeter-JMX-Baum-Editor** sowie Postman-ähnliche **Request-Werkbank**.
- **Planung & KI-Assistenz:** Auswertung von Anforderungsdokumenten und OpenAPI/Swagger-Specs, persistente Klärung offener Fragen, Flow-/Task-Generierung und Autokorrelation über Ollama-kompatible LLMs.
- **Testdaten-Management (TDM):** Datenpools in Redis (`Master` & `Prod`), CSV/TSV/Fixed-Length-Import, read-only SQL-Workbench, Lua-Generatoren und atomarer VU-Feed.
- **Szenarien, Cluster & Ressourcen:** 5-Schritt-Szenario-Editor mit Kapazitäts-Rechner, verteilte Agenten-Ausführung, SLA-Klassen, Kanban-Backlog und SUT-/Ressourcenkalender.
- **Observability & Korrelation:** Integrierter Stack mit **InfluxDB** (k6-Metriken), **Loki** (App-/Agent-/Executor-Logs mit `run_id`-Korrelation) und **Grafana**-Dashboard.

![Flow Studio – Visueller Canvas und Phasenmodell](assets/images/flow-editor-canvas.png)

---

## Tech-Stack

- **Desktop & UI:** Electron, Vanilla JS (ES-Module & Prototype-Mixins), Tailwind CSS + modulare Design-Tokens
- **Flow Engine:** Engine-unabhängige Flow IR, Transpiler, Autokorrelation, k6- & JMeter-Compiler (`src/shared/`)
- **Backend:** FastAPI, SQLAlchemy / PostgreSQL, Redis, lokale Git-Workspaces & Stände (`src/backend/`)
- **Agenten & Executoren:** Python FastAPI Local/Cluster Agent, k6, Apache JMeter, Chromium CDP (`src/agent/`)
- **Observability:** InfluxDB 2.7 (`:8086`), Loki 3.1 (`:3100`), Grafana 10.4 (`:3001`)

---

## Quickstart

### 1. Infrastruktur- & Backend-Stack starten (OrbStack / Docker)

```bash
docker compose up -d --build
```

Wichtige Endpunkte:
- **Backend API:** `http://127.0.0.1:9100` (`/api/health`)
- **Grafana (Metriken & Logs):** `http://127.0.0.1:3001` (`admin` / `admin`)
- **InfluxDB / Loki:** `http://127.0.0.1:8086` / `http://127.0.0.1:3100/ready`

### 2. Studio starten (Desktop oder Web)

```bash
# Desktop-App (Electron)
npm run dev:desktop

# Oder lokal im Web-Modus (mit Frontend-Auslieferung)
LUP_SERVE_FRONTEND=true npm run dev:web
```

### 3. Tests, Allure & Sphinx-Dokumentation

```bash
# Testsuite ausführen (pytest-bdd + Node ESM Checks)
npm test

# Tests + Allure-Report generieren & öffnen
npm run test:allure

# Sphinx-Dokumentation lokal neu bauen
.venv/bin/python3 -m sphinx -b html -E docs docs/_build
```

---

## Projektstruktur

```text
├── electron/          # Electron Main, Preload, Menüs, Log-Manager
├── src/
│   ├── frontend/      # Vanilla JS Studio, Templates & CSS Partials
│   ├── shared/        # Flow IR, Transpiler, Autokorrelation, k6/JMeter-Compiler
│   ├── backend/       # FastAPI Router, Services, DB-Modelle, Git-Workspaces
│   └── agent/         # Local/Cluster Agent, k6/JMeter-Executoren, CDP, Telemetrie
├── docker/            # Dockerfiles, Loki-Konfig & Grafana-Provisioning
├── docs/              # Sphinx-Dokumentation (.rst + Mermaid + Screenshots)
└── tests/             # pytest-bdd Feature-Suites & Node ESM Helper
```
