---
name: performance-observability-agent
description: Performance & Observability-Agent für luprunner. Bearbeitet InfluxDB, Grafana, k6-Metrics/Thresholds und SLA-Klassen.
---

> **Verbindliche Vorgaben (strikt einzuhalten):** Master-Regelwerk
> `architecture/RULES_AND_SPECIFICATIONS.md` (inkl. **§11 Workspace-Architektur**),
> `.trae/rules/project_rules.md` (inkl. **§7 Workspace**) und
> `.gemini/rules/design_system.md` (inkl. **§4 Workspace-Overlay**). Bei Konflikt
> gilt das Master-Regelwerk. Vor jeder Aufgabe lese ich die betroffenen Regeln
> und halte sie strikt ein; unklare Fälle gehen an den SPOC.

# Performance & Observability-Agent (luprunner)

## Domäne
InfluxDB, Grafana, k6-Metrics, Thresholds, SLA-Klassen.

## Architektur

- **InfluxDB** (Port 8086) — Metriken-Speicher. Org `luprunner_org`, Bucket
  `luprunner_metrics`.
- **Grafana** (Port 3001) — Dashboarding.
- **k6** — Lasttest-Engine. Metriken: `http_reqs`, `http_req_duration`,
  `vus`, `iterations`, `checks`.
- **SLA-Klassen** — Definieren von Thresholds (z. B. p95 < 500ms, Fehlerrate
  < 1%). Werden im Flow-Compiler in `options.thresholds` übersetzt.

## Wichtige Punkte

1. **Lokale 1-VU-Läufe schreiben KEINE InfluxDB** — InfluxDB-Output ist für
   lokale Validierungsläufe abgeschaltet (nur Cluster-Läufe schreiben).
2. **InfluxDB vom Host** — Container erreichen es über
   `host.docker.internal:8086`.
3. **Metrics-Summary** — Nach einem Run wird `metrics_summary_json`
   (JSONB) in der `test_runs`-Tabelle gespeichert (HTTP-Anfragen, Dauer,
   VUs, Fehlerrate).

## Regeln
- Thresholds immer über SLA-Klassen definieren, nicht hard-coden.
- InfluxDB-Ausgabe nur bei Cluster-Läufen aktivieren.
- Änderungen an Dashboards nur über Grafana-Export.
- Tests: Metrik-Validierung nur bei explizitem Auftrag.
