Architekturübersicht
====================

Die luprunner-Plattform folgt einer strikt getrennten Architektur: Die
Desktop-Anwendung (Electron) ist für lokale Aktionen (Skripte, Recordings,
Git) verantwortlich, während das Backend als Team-Server / Orchestrator
dient. Die eigentliche Lastausführung erfolgt auf Remote-Agenten.

Diese Trennung hat mehrere Vorteile:

- **Lokale Geschwindigkeit** – Skript- und Recording-Operationen laufen
  lokal ohne Netzwerk-Latenz.
- **Zentrale Verwaltung** – Das Backend hält Projekte, Releases und
  Run-Historie für das gesamte Team vor.
- **Skalierbare Lastausführung** – Remote-Agenten können unabhängig
  skaliert werden, ohne das Backend zu belasten.

Systemübersicht
---------------

::

   +--------------------+      REST + SSE       +----------------------+
   | Electron Desktop   | <-------------------> | Backend (FastAPI)     |
   | Frontend SPA       |                        | Orchestrator          |
   |                    |                        |                       |
   | - Projekt-Explorer |                        | - Auth (JWT)          |
   | - Flow Studio      |                        | - Projekte/Skripte    |
   | - HAR Studio       |                        | - Run-Historie        |
   | - Editor           |                        | - TDM (Redis)         |
   | - Output-Panel     |                        | - Agent-Buchung       |
   +---------+----------+                        +-----------+----------+
             |                                           |
             | Electron IPC                              | REST
             | (lokal)                                   |
             v                                           v
   +--------------------+                        +----------------------+
   | Lokaler Agent      |                        | Remote Agenten        |
   | (on-demand)        |                        | (Cluster)             |
   |                    |                        |                       |
   | - 1-VU-Validierung |                        | - Cluster-Lasttests   |
   | - Shell-Exec       |                        | - k6 / jmeter         |
   | - Git-Operationen  |                        | - 10.000+ VUs         |
   +---------+----------+                        +-----------+----------+
             |                                           |
             | Metriken (direkt)                          | Metriken (direkt)
             v                                           v
   +---------------------------------------------------------------+
   | InfluxDB (Zeitreihen-Metriken)                                 |
   +---------------------------------------------------------------+

   Backend-Datenhaltung:
   +------------------+    +------------------+
   | PostgreSQL       |    | Redis            |
   | Projekte, Runs,  |    | TDM-Zähler,      |
   | Nutzer, TDM-Meta |    | Cache            |
   +------------------+    +------------------+

Kernprinzipien
--------------

#. **Frontend = Electron-Desktop-App** – lokale Dateisystem-Aktionen
   (Skripte, Recordings, lokales Git) laufen hier. Das Frontend hat
   **keinen** direkten Datenbankzugriff.
#. **Backend = Team-Server / Orchestrator** – keine Testausführung, nur
   API und Ergebnisspeicher. Das Backend ist die Single Source of Truth
   für Projekte, Releases und Run-Historie.
#. **Remote-Agenten** führen Cluster-Lasttests aus. Sie werden vom Backend
   orchestriert, schreiben Metriken aber **direkt** nach InfluxDB.
#. **Lokaler Agent** (on-demand, kein Dienst) führt 1-VU-Validierungsläufe
   aus. Er wird vom Electron-Frontend bei Bedarf gestartet.
#. **Metriken gehen direkt zum InfluxDB** – das Backend wird nicht zum
   Metriken-Flaschenhals. Dies ist entscheidend für die Skalierung auf
   100.000+ VUs.

Komponenten im Detail
---------------------

Frontend (Electron SPA)
~~~~~~~~~~~~~~~~~~~~~~~~

**Pfad:** ``src/frontend/``

Eine Vanilla-JavaScript-Single-Page-Application, die in Electron läuft.
Sie ist in Komponenten unterteilt, die jeweils aus einem Controller
(``.js``) und einem Template (``.template.js``) bestehen.

Verantwortlich für:

- Projekt- und Skriptverwaltung (lokal im Workspace-Dateisystem)
- HAR-Aufzeichnung & Flow-Studio (visuelle Modellierung)
- Output-Panel mit Logs, Runs und Reports
- Lokale Git-Operationen

Kommunikation:

- **REST** mit dem Backend (``services/api_client.js``)
- **SSE** für Live-Log-Streams (``services/agent_client.js``)
- **Electron IPC** für lokale Aktionen (Git, Shell, lokaler Agent)

Das Frontend hat **keinen** direkten Datenbankzugriff.

Backend (FastAPI Orchestrator)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

**Pfad:** ``src/backend/``

Der Team-Server mit folgenden Verantwortlichkeiten:

- Authentifizierung (JWT + Sessions)
- Projekt-, Skript- und Release-Verwaltung
- Run-Historie und Reports
- Testdaten-Management (TDM) mit Redis
- Agent-Buchung und Orchestrierung

Das Backend führt **keine** Lasttests aus. Es ist die Single Source of Truth
für Projekte, Releases und Run-Historie.

**Struktur:**

- ``api/`` – FastAPI-Router (ein Router pro Domäne)
- ``services/`` – Business-Logik (Repository-Service-Schicht)
- ``db/`` – SQLAlchemy-Modelle, Connection-Handling
- ``models/`` – Pydantic-DTOs (Request/Response)

Lokaler Agent (on-demand)
~~~~~~~~~~~~~~~~~~~~~~~~~~

**Pfad:** ``src/agent/``

Ein schlanker FastAPI-Service, der bei Bedarf vom Electron-Frontend
gestartet wird. **Kein dauerhafter Dienst.**

Verantwortlich für:

- Lokale 1-VU-Validierungsläufe (k6/jmeter)
- Skript-Deploy und -Ausführung
- Shell-Befehle im Projektkontext (Git, npm, ...)
- Live-Log-Streams per SSE

Der lokale Agent ist bewusst leichtgewichtig – er hat keine Datenbank
und keine persistente Zustandsspeicherung.

Remote-Agenten (Cluster)
~~~~~~~~~~~~~~~~~~~~~~~~~

Laufen auf separaten Maschinen und führen die eigentlichen Cluster-Lasttests
aus. Sie werden vom Backend orchestriert und schreiben Metriken direkt nach
InfluxDB.

Jeder Remote-Agent bietet:

- Engine-Erkennung (k6, jmeter)
- Deploy/Start/Stop-Endpunkte
- SSE-Log-Stream
- Heartbeat an das Backend

Datenhaltung
~~~~~~~~~~~~~

+----------------+--------------------------------------------------+
| Komponente     | Zweck                                            |
+================+==================================================+
| PostgreSQL     | Projekte, Skripte, Runs, Nutzer, TDM-Metadaten   |
+----------------+--------------------------------------------------+
| Redis          | TDM-Zähler, Datenpool-Statistiken, Cache        |
+----------------+--------------------------------------------------+
| InfluxDB       | Zeitreihen-Metriken aus Lasttests               |
+----------------+--------------------------------------------------+
| Lokales FS     | Skripte, Recordings, Git-Repos (pro Workspace)  |
+----------------+--------------------------------------------------+

Entscheidungen
--------------

Warum Python/FastAPI und nicht Go?
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Für die aktuelle Skalierung (bis ~100 Agenten) ist Python/FastAPI
vollkommen ausreichend:

- Das Backend ist eine **Control Plane**, kein Metriken-Hub.
- 100 gleichzeitige REST-Verbindungen sind für Python trivial.
- Die Entwicklungsgeschwindigkeit von Python ist höher.

Go + gRPC würde erst ab 1.000+ gleichzeitigen Agenten oder wenn das
Backend zum Metriken-Hub wird, relevant werden.

Warum REST + SSE und nicht WebSockets?
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

- **REST** reicht für die CRUD-Operationen (Projekte, Skripte, Runs).
- **SSE** reicht für Einweg-Streaming (Log-Streams Server → Client).
- WebSockets würden nur bei **bidirektionaler** Echtzeit-Kommunikation
  Vorteile bringen, die wir nicht benötigen.

Warum Vanilla-JS und kein Framework?
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Das Frontend ist eine Vanilla-JS-SPA ohne React/Vue/Angular. Gründe:

- **Kein Build-Schritt** – Die App läuft direkt in Electron ohne
  Bundling. Das vereinfacht Wartung und Debugging.
- **Volle Kontrolle** – Saubere Trennung von Controller und Template
  (Clean-Code-Regel) ohne Framework-Magie.
- **Performance** – Keine Runtime-Overhead durch ein Framework.

Warum Metriken direkt nach InfluxDB?
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Die Agenten schreiben Metriken **direkt** nach InfluxDB, nicht über das
Backend. Das hat zwei entscheidende Vorteile:

1. **Skalierbarkeit** – Das Backend wird nicht zum Flaschenhals. Bei
   10.000+ VUs und Millionen Requests/s wäre ein zentraler
   Metriken-Hub nicht skalierbar.
2. **Ausfallsicherheit** – Wenn das Backend nicht erreichbar ist, laufen
   die Agenten weiter und schreiben Metriken trotzdem.

Datenflüsse
-----------

.. list-table::
   :header-rows: 1
   :widths: 25 15 60

   * - Fluss
     - Protokoll
     - Beschreibung
   * - Frontend → Backend
     - HTTP/REST
     - CRUD für Projekte, Skripte, Runs, TDM
   * - Backend → Frontend
     - SSE
     - Live-Log-Streams während Runs
   * - Frontend → Lokaler Agent
     - Electron IPC
     - Deploy, Start/Stop, Exec
   * - Backend → Remote-Agenten
     - HTTP/REST
     - Orchestrierung der Cluster-Läufe
   * - Agenten → InfluxDB
     - HTTP
     - Direkte Metriken-Auslieferung (umgeht Backend)
   * - Frontend → InfluxDB
     - HTTP
     - Live-Metriken-Anzeige im Output-Panel

Lebenszyklus eines Cluster-Lasttests
-------------------------------------

#. **Release erstellen** – Ein Skript wird als Release versioniert.
#. **Scenario konfigurieren** – Im Controller VUs, Dauer, Ramping festlegen.
#. **Buchung** – Das Backend reserviert Agenten (ggf. über den Kalender).
#. **Deploy** – Das Backend schickt Skript + Daten an die Agenten.
#. **Start** – Das Backend löst den Start auf allen Agenten aus.
#. **Ausführung** – Agenten führen k6/jmeter aus, schreiben Metriken
   direkt nach InfluxDB.
#. **Logs** – Logs werden per SSE an das Frontend gestreamt.
#. **Abschluss** – Agenten melden Fertigstellung, Backend speichert
   Metriken-Summary in der Run-Historie.
