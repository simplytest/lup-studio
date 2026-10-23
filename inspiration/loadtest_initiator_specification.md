# Technical Specification: Loadtest Initiator & Central Orchestrator

## 1. Rolle & Aufgaben des Initiators

Der **Loadtest Initiator** ist das zentrale Steuerungsorgan der Plattform. Er koordiniert den gesamten Ablauf:

1. **Agent Discovery & Capacity Management:** Führt Buch über alle registrierten Agenten, deren Hardware (Kerne, RAM) und freie VU-Slots.
2. **Bundle Preparation:** Verschmilzt Skripte, Korrelationsregeln und Workload-Profile zu maßgeschneiderten Ausführungspaketen für jeden Agenten.
3. **Dispatch & Scheduling:** Weist den Agenten ihre Teillast zu und setzt einen synchronisierten Startzeitpunkt (`scheduled_start_utc`).
4. **Live Monitoring Aggregator:** Sammelt periodische Heartbeats und KPIs.
5. **Post-Run Ingestion:** Verarbeitet Rückmeldungen des Clearing House nach Testende.

```
┌────────────────────────────────────────────────────────┐
│                   Loadtest Initiator                   │
└───────┬────────────────────────┬───────────────┬───────┘
        │ 1. Discover & Query    │ 2. Distribute │ 3. Signal Trigger
        ▼                        ▼               ▼
┌──────────────┐         ┌──────────────┐ ┌──────────────┐
│ Agent 01     │         │ Agent 02     │ │ Agent N      │
│ (Linux Host) │         │ (Docker)     │ │ (Linux Host) │
└──────────────┘         └──────────────┘ └──────────────┘
```

---

## 2. Kapazitätskalkulation & Lastverteilung

Vor dem Start eines Laufs validiert der Initiator die verfügbare Gesamtkapazität:

1. **Agenten-Gewichtung:**
   $$
   \text{VU\_Capacity}_i = \text{Cores}_i \times 250 \quad (\text{für k6}) \quad \text{bzw.} \quad \text{Cores}_i \times 150 \quad (\text{für JMeter})
   $$
2. **Slicing-Algorithmus:**
   Muss Gruppe A $600\text{ VUs}$ ausführen und stehen zwei Agenten mit 8 und 16 Kernen bereit, verteilt der Initiator proportional:
   - Agent 1 (8 Cores = 33 % Kapazität): $200\text{ VUs}$
   - Agent 2 (16 Cores = 67 % Kapazität): $400\text{ VUs}$

---

## 3. Zentrale REST-Schnittstellen

### 3.1 Agent-Registrierung (`POST /api/v1/agents/register`)
Wird von Agenten beim Hochfahren aufgerufen:

```json
{
  "agent_id": "agent-linux-prod-01",
  "hostname": "node01.infra.internal",
  "listen_url": "http://10.20.0.15:9100",
  "hardware": {
    "cpu_cores_logical": 16,
    "cpu_cores_physical": 8,
    "ram_total_bytes": 33689620480,
    "disk_free_bytes": 85899345920
  },
  "capabilities": {
    "engines": ["k6", "jmeter"],
    "max_concurrent_vus": 4000
  }
}
```

### 3.2 Periodischer Heartbeat (`POST /api/v1/agents/{agent_id}/heartbeat`)
```json
{
  "agent_id": "agent-linux-prod-01",
  "timestamp_utc": "2026-10-22T19:00:00Z",
  "status": "IDLE", // IDLE, PREPARING, READY_WAIT, RUNNING, CLEARING
  "system_metrics": {
    "cpu_usage_pct": 2.4,
    "ram_used_bytes": 4294967296
  }
}
```

---

## 4. Orchestrierungs-Workflow & Dispatch

Wenn ein Testlauf getriggert wird:

1. **Erzeuge Run-ID:** z. B. `run-20261022-776a`.
2. **Bundle-Paketierung:**
   - Schnüre für jeden Agenten ein Tarball `bundle.tar.gz` (enthält generierten Testcode, Abhängigkeiten, Zertifikate).
   - Hinterlege das Bundle unter `http://initiator.internal:8080/api/v1/bundles/{run_id}/{agent_id}`.
3. **Dispatch Call (`POST {agent_listen_url}/agent/v1/jobs/prepare`):**
   ```json
   {
     "run_id": "run-20261022-776a",
     "scheduled_start_utc": "2026-10-22T19:05:00Z",
     "target_engine": "k6",
     "bundle_download_url": "http://initiator.internal:8080/api/v1/bundles/run-20261022-776a/agent-linux-prod-01",
     "config": {
       "redis_url": "redis://shared-redis.internal:6379",
       "central_influx_url": "http://influx-central.internal:8086",
       "central_influx_token": "env:SECRET_TOKEN",
       "central_influx_bucket": "loadtests",
       "central_influx_org": "qa",
       "artifacts_upload_url": "http://minio.internal:9000/clearinghouse"
     }
   }
   ```
4. **Synchronisation:**
   - Alle Agenten bestätigen mit `status: READY_WAIT`.
   - Bei Erreichen des Unix-Timestamps `scheduled_start_utc` starten alle Instanzen simultan.