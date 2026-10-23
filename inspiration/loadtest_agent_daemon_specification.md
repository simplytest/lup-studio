# Technical Specification & Implementation: Linux Load Testing Agent Daemon

## 1. Systemübersicht & Deployment-Ziele

Der **Load Testing Agent Daemon** (`loadtest-agent-daemon`) ist ein modularer Hintergrunddienst, der primär für **Linux (Ubuntu/Debian, RHEL)** entwickelt wird.

### Deployment-Modi
1. **Lokaler Testbetrieb (Docker):**
   - Der Agent läuft in einem Docker-Container auf der Entwicklungsmaschine.
   - Lokales Docker-in-Docker (DinD) oder Host-Socket-Mounting für die integrierte InfluxDB.
2. **Produktionsbetrieb (Bare-Metal / VM):**
   - Installation als nativer Linux `systemd`-Service.
   - Voller Zugriff auf Kerne, Arbeitsspeicher und Netzwerkkarten ohne Virtualisierungs-Overhead.

---

## 2. Daemon-Zustandsautomat (FSM)

```
        ┌──────────────┐
        │ UNREGISTERED │ ──( Probe Hardware & Register )──> ┌──────────┐
        └──────────────┘                                    │   IDLE   │<──┐
                                                            └────┬─────┘   │
                                                                 │         │
 ┌───────────────────────────────────────────────────────────────┘         │
 │ (Receive PREPARE_RUN)                                                   │
 ▼                                                                         │
┌──────────────┐                                                           │
│  PREPARING   │ ──( Download bundle, start local InfluxDB, compile env )  │
└──────┬───────┘                                                           │
       │                                                                   │
       ▼                                                                   │
┌──────────────┐                                                           │
│  READY_WAIT  │ ──( High-precision sleep until scheduled_start_utc )      │
└──────┬───────┘                                                           │
       │                                                                   │
       ▼                                                                   │
┌──────────────┐                                                           │
│   RUNNING    │ ──( Execute k6/JMeter + Stream 10s Aggregates )           │
└──────┬───────┘                                                           │
       │                                                                   │
       ▼ (Process Exit)                                                    │
┌──────────────┐                                                           │
│ CLEARINGHOUSE│ ──( Batch-migrate local InfluxDB + Upload Artifacts )─────┘
└──────────────┘
```

---

## 3. Implementierungsmodule (Python Referenz)

### 3.1 Hardware-Probing & Discovery (`agent/prober.py`)
Ermittelt reale Kapazitäten ohne externe Abhängigkeiten:

```python
import os
import psutil
import shutil
import subprocess

def collect_system_specs():
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage('/tmp')
    
    k6_bin = shutil.which("k6")
    jmeter_bin = shutil.which("jmeter")
    
    engines = []
    if k6_bin:
        ver = subprocess.check_output([k6_bin, "version"]).decode().strip()
        engines.append({"name": "k6", "version": ver, "available": True})
    if jmeter_bin:
        ver = subprocess.check_output([jmeter_bin, "-v"]).decode().split("\n")[0].strip()
        engines.append({"name": "jmeter", "version": ver, "available": True})
        
    return {
        "cpu_cores_logical": os.cpu_count(),
        "cpu_cores_physical": psutil.cpu_count(logical=False),
        "ram_total_bytes": mem.total,
        "disk_free_bytes": disk.free,
        "engines": engines,
        "max_concurrent_vus": os.cpu_count() * 250
    }
```

### 3.2 Job-Vorbereitung & Lokale InfluxDB (`agent/runtime.py`)
Für jeden Run richtet der Daemon eine isolierte Umgebung ein:

```bash
RUN_DIR="/tmp/loadtests/${RUN_ID}"
mkdir -p "${RUN_DIR}/bundle"
mkdir -p "${RUN_DIR}/artifacts"
mkdir -p "${RUN_DIR}/influx_data"

# Lokalen InfluxDB 2 Container starten (Edge Buffer)
docker run -d \
  --name "influx_local_${RUN_ID}" \
  -p 8086:8086 \
  -v "${RUN_DIR}/influx_data:/var/lib/influxdb2" \
  -e DOCKER_INFLUXDB_INIT_MODE=setup \
  -e DOCKER_INFLUXDB_INIT_USERNAME=admin \
  -e DOCKER_INFLUXDB_INIT_PASSWORD=localpassword123 \
  -e DOCKER_INFLUXDB_INIT_ORG=edge_org \
  -e DOCKER_INFLUXDB_INIT_BUCKET=raw_metrics \
  -e DOCKER_INFLUXDB_INIT_ADMIN_TOKEN=edgetoken123 \
  influxdb:2.7-alpine
```

### 3.3 Test-Start & Live-Downsampler (`agent/runner.py`)
1. **Synchronisierter Start:** Wartet präzise auf den Unix-Timestamp:
   ```python
   import time
   now = time.time()
   delay = target_timestamp - now
   if delay > 0:
       time.sleep(delay)
   ```
2. **Ausführung (k6 Beispiel):**
   ```bash
   k6 run \
     --out influxdb=http://localhost:8086/raw_metrics \
     --tag run_id="${RUN_ID}" \
     --tag agent_id="${AGENT_ID}" \
     --console-output="${RUN_DIR}/artifacts/k6.log" \
     "${RUN_DIR}/bundle/test_suite.js"
   ```
3. **10s Aggregations-Loop:** Ein Daemon-Thread fragt alle 10 Sekunden lokale Datenpunkte ab und schickt aggregierte Kennzahlen an die zentrale InfluxDB:
   - `throughput_rps`
   - `p95_response_time_ms`
   - `http_error_rate`

---

## 4. Post-Processing & Clearing House

Sobald der Executor beendet ist, greift die Aufräum- und Übertragungsroutine:

### 4.1 Rohdaten-Migration
Überträgt alle gepufferten Messwerte unkomprimiert als Batch in die zentrale InfluxDB:

```bash
curl -s -G http://localhost:8086/api/v2/query \
  --header "Authorization: Token edgetoken123" \
  --data-urlencode 'org=edge_org' \
  --data-urlencode 'query=from(bucket:"raw_metrics") |> range(start: 0)' \
  --header 'Accept: application/csv' | \
python3 /opt/loadtest/tools/csv_to_influx_streamer.py \
  --target-url "${CENTRAL_INFLUX_URL}" \
  --target-token "${CENTRAL_INFLUX_TOKEN}" \
  --target-bucket "${CENTRAL_INFLUX_BUCKET}"
```

### 4.2 Artefakt-Bündelung & Upload
1. Klassifizierung:
   - Exit-Code == 0 und Fehlerquote < Schwellwert $\rightarrow$ `SUCCESS`
   - Exit-Code != 0 oder Absturz $\rightarrow$ `FAILED`
2. Archivierung:
   ```bash
   tar -czf "/tmp/${STATUS}_${RUN_ID}_${AGENT_ID}_artifacts.tar.gz" -C "${RUN_DIR}/artifacts" .
   ```
3. Upload via HTTP PUT an die zentrale Clearinghouse-Storage-URL.
4. Lokales Aufräumen:
   ```bash
   docker stop "influx_local_${RUN_ID}" && docker rm "influx_local_${RUN_ID}"
   rm -rf "${RUN_DIR}"
   ```
5. Meldung an den Initiator: Agent ist wieder `IDLE`.

---

## 5. Deployment-Konfiguration

### 5.1 Dockerfile für lokales Testen (`Dockerfile`)
```dockerfile
FROM ubuntu:24.04

RUN apt update && apt install -y python3 python3-pip python3-psutil curl docker.io openjdk-21-jre-headless \
    && curl https://github.com/grafana/k6/releases/download/v0.54.0/k6-v0.54.0-linux-amd64.tar.gz -L | tar -xz \
    && mv k6-v0.54.0-linux-amd64/k6 /usr/local/bin/

WORKDIR /opt/loadtest-agent
COPY . .
RUN pip3 install --break-system-packages -r requirements.txt

EXPOSE 9100
CMD ["python3", "main.py", "--config", "config/docker-agent.yaml"]
```

### 5.2 Systemd Unit für Linux Bare-Metal/VM (`/etc/systemd/system/loadtest-agent.service`)
```ini
[Unit]
Description=Load Testing Agent Daemon
After=network.target docker.service
Requires=docker.service

[Service]
Type=simple
User=root
WorkingDirectory=/opt/loadtest-agent
ExecStart=/opt/loadtest-agent/venv/bin/python3 main.py --config /etc/loadtest-agent/config.yaml
Restart=always
RestartSec=5
LimitNOFILE=1048576
LimitNPROC=524288

[Install]
WantedBy=multi-user.target
```