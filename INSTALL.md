# luprunner Studio & 50k VU Cluster – Installations- & Deployment-Spezifikation

Diese Dokumentation dient menschlichen Administratoren sowie **automatisierten Installations-Agenten**, um das Gesamtsystem *luprunner Studio & Cluster* reproduzierbar, fehlerfrei und vollständig auf einer beliebigen Zielumgebung (Bare-Metal, VM, Docker, Kubernetes) zu installieren.

---

## 1. Systemvoraussetzungen

### Mindestanforderungen (Controller & Web Studio)
- **Betriebssystem:** macOS (12+), Linux (Ubuntu 22.04 LTS / Debian 12 / RHEL 9)
- **CPU:** 2+ Kerne (4+ empfohlen für lokale Sandbox-Läufe)
- **RAM:** 4 GB RAM (8 GB empfohlen)
- **Festplatte:** 10 GB freier Speicherplatz für Git-Workspaces und SQLite/PostgreSQL-Caches

### Mindestanforderungen pro Cluster-Lastagent (bis zu 12.500 VUs pro Knoten)
- **CPU:** 4-8 vCPUs
- **RAM:** 8-16 GB RAM
- **Netzwerk:** 1 Gbit/s+, optimierte `sysctl`-Parameter für Ephemeral Ports & File Descriptors (`nofile >= 65535`)

---

## 2. Erforderliche Basiskomponenten & Laufzeiten

| Komponente | Version | Zweck | Installationsbefehl (Ubuntu / Debian) | Installationsbefehl (macOS) |
|---|---|---|---|---|
| **Python** | `>= 3.11` | Backend, Controller, DAL, Agenten | `sudo apt install python3 python3-venv python3-pip` | `brew install python` |
| **Java JRE/JDK** | `>= 11` | Laufzeitumgebung für Apache JMeter | `sudo apt install openjdk-17-jre-headless` | `brew install openjdk@17` |
| **Git** | `>= 2.30` | Versionierung physischer Workspaces | `sudo apt install git` | `brew install git` |
| **Grafana k6** | `>= 0.50` | Lasttest-Engine für moderne Lasttests | *(siehe Abschnitt 3)* | `brew install k6` |
| **Apache JMeter**| `>= 5.6` | Lasttest-Engine & JMX-Editor/Executor | *(siehe Abschnitt 3)* | `brew install jmeter` |
| **PostgreSQL** | `>= 15.0` | Single Point of Truth (Workspaces, Releases, Sessions) | `sudo apt install postgresql` | `brew install postgresql@15` |
| **Redis** | `>= 7.0` | High-Speed Testdaten-Pools & Worker IPC | `sudo apt install redis-server` | `brew install redis` |
| **Docker** | `>= 24.0` | *(Optional)* Schnelle Bereitstellung der Infrastruktur | `sudo apt install docker.io docker-compose-v2` | OrbStack oder Docker Desktop |

---

## 3. Installation der Lasttest-Engines (k6 & Apache JMeter)

### Option A: Automatisierte Embedded-Bereitstellung (Empfohlen für Standalone & Cluster-Agenten)
Für ein komplett autarkes Deployment besitzt luprunner ein automatisiertes Provisioning-Skript, das k6 und Apache JMeter direkt in das projektinterne `bin/`-Verzeichnis installiert:
```bash
./scripts/setup_binaries.sh
```
Dies lädt und konfiguriert:
- `bin/k6`: Standalone Grafana k6 Binary
- `bin/apache-jmeter-5.6.3/`: Vollständige Apache JMeter Distribution
- `bin/jmeter`: Autarker Start-Wrapper (setzt `JMETER_HOME` und JVM-Speichereinstellungen automatisch)

---

### Option B: Grafana k6 System-Installation
- **Debian / Ubuntu:**
  ```bash
  sudo gpg -k
  sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D34EE24C
  echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
  sudo apt-get update && sudo apt-get install k6
  ```
- **macOS:** `brew install k6`

---

### Option C: Apache JMeter System-Installation
- **Debian / Ubuntu:** `sudo apt-get install jmeter`
- **macOS:** `brew install jmeter`
- **Manueller Download:** Entpacken nach `~/.local/bin/jmeter` oder Setzen von `JMETER_BIN_PATH` in `.env`


---

## 4. Schritt-für-Schritt Installation (Automatisierbar für Installations-Agenten)

### Schritt 1: Repository klonen
```bash
git clone <repository_url> luprunner
cd luprunner
```

### Schritt 2: Python Virtual Environment erstellen & Abhängigkeiten installieren
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

### Schritt 3: Konfiguration anlegen (.env)
Kopieren Sie die Beispielkonfiguration und passen Sie die Werte an:
```bash
cp .env.example .env
```
Wichtige Parameter in `.env`:
- `DATABASE_URL`: Verbindungszeichenkette zu PostgreSQL (Standard: `postgresql+psycopg2://luprunner:luprunner_secret@localhost:5434/luprunner`)
- `SESSION_INACTIVITY_HOURS`: Timeout für Benutzersitzungen (Standard: `10.0`)
- `DEFAULT_WORKSPACE_DIR`: Basisverzeichnis für lokale Git-Projekte (Standard: `~/.luprunner/workspaces`)

### Schritt 4: Infrastruktur starten (PostgreSQL, Redis)

#### Option 4.1: Über das mitgelieferte Docker Compose (Empfohlen)
```bash
docker compose up -d
```
Dies startet:
- PostgreSQL auf Port `5434` (Datenbank `luprunner`, Benutzer `luprunner`)
- Redis auf Port `6379`
- InfluxDB auf Port `8086`

#### Option 4.2: Eigene bestehende PostgreSQL-Instanz
Erstellen Sie die Datenbank und den Benutzer:
```sql
CREATE USER luprunner WITH PASSWORD 'luprunner_secret';
CREATE DATABASE luprunner OWNER luprunner;
```

### Schritt 5: Datenbankschema & Tabellen initialisieren
Führen Sie das Initialisierungsskript aus:
```bash
source .venv/bin/activate
PYTHONPATH=. python src/backend/db/init_db.py
```
*Erfolgskontrolle:* Das Skript muss folgende Tabellen erfolgreich melden:
- `users`
- `user_sessions`
- `user_settings`
- `projects`
- `project_folders`
- `project_scripts`
- `project_releases`
- `test_runs`
- `data_pools`

---

## 5. Starten der Dienste

### 1. Web Studio & Controller (Port 9100)
```bash
source .venv/bin/activate
PYTHONPATH=. uvicorn src.backend.main:app --host 0.0.0.0 --port 9100
```
Das Web Studio ist anschließend erreichbar unter:
👉 `http://localhost:9100`

### 2. Cluster-Worker-Agenten (Auf Lastgeneratoren starten)
Auf jedem Agenten-Knoten:
```bash
source .venv/bin/activate
PYTHONPATH=. python src/agent/agent.py --controller-url http://<CONTROLLER_IP>:9100 --agent-id agent-01
```

---

## 6. Automatisierter Smoke-Test / Funktionsprüfung

Führen Sie folgenden Befehl aus, um die Installation end-to-end zu verifizieren:
```bash
source .venv/bin/activate
PYTHONPATH=. python -c "
import requests
res = requests.get('http://localhost:9100/api/health')
assert res.status_code == 200, 'Healthcheck fehlgeschlagen'
print('✅ Controller Healthcheck OK:', res.json())

res_k6 = requests.get('http://localhost:9100/api/v1/system/k6-status')
print('✅ k6 Engine Status:', res_k6.json())

res_jmeter = requests.get('http://localhost:9100/api/v1/system/jmeter-status')
print('✅ Apache JMeter Status:', res_jmeter.json())

res_browsers = requests.get('http://localhost:9100/api/v1/recording/browsers')
print('✅ Verfügbare Browser für Aufzeichnung:', [b['name'] for b in res_browsers.json() if b['installed']])
"
```

---

## 7. Browser-Aufzeichnung & HAR-Import Workflow

1. Im Web Studio auf **"+" &rarr; "Browser-Aufzeichnung (Record)"** klicken.
2. Den gewünschten Browser auswählen (z. B. Google Chrome) und auf **"1. Browser öffnen"** klicken.
3. Der Browser startet mit DevTools geöffnet. Nach den Interaktionen im Netzwerk-Tab per Rechtsklick **"Als HAR mit Inhalt exportieren"** wählen.
4. Die HAR-Datei im Studio über **"2. HAR auswählen & k6 generieren"** übergeben.
5. Das resultierende k6-Skript wird automatisch generiert, in PostgreSQL gespeichert und im Git-Workspace committet.
*(Hinweis: Der Leitfaden kann in den Benutzereinstellungen ein- oder ausgeblendet werden).*

