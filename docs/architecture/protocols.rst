Protokolle & Kommunikation
==========================

luprunner nutzt eine kleine, bewährte Protokoll-Auswahl. Es gibt keine
WebSockets – die Kombination REST + SSE reicht für die Anforderungen aus.

REST API (Hauptweg)
-------------------

Die gesamte Frontend-Backend-Kommunikation läuft über **HTTP/REST** mit
JSON-Payloads.

- **Basis-Pfad:** ``/api/v1/``
- **Auth:** Bearer-Token (JWT) oder Session-Cookie
- **Frontend-Proxy:** Electron leitet ``/api/*`` an das Backend weiter
  (``electron/app-protocol.js``)

Wichtige Endpunkte
~~~~~~~~~~~~~~~~~~

.. list-table::
   :header-rows: 1
   :widths: 30 20 50

   * - Endpunkt
     - Methode
     - Zweck
   * - ``/auth/register``
     - POST
     - Registrierung
   * - ``/auth/login``
     - POST
     - Login (JWT + Session)
   * - ``/auth/logout``
     - POST
     - Logout
   * - ``/auth/me``
     - GET
     - Aktueller Nutzer
   * - ``/projects``
     - GET/POST
     - Projektverwaltung
   * - ``/projects/{id}/scripts``
     - GET/POST
     - Skriptverwaltung
   * - ``/projects/{id}/runs``
     - GET
     - Run-Historie pro Projekt
   * - ``/runs``
     - GET
     - Runs projektübergreifend (nur eigene)
   * - ``/projects/{id}/runs/{run_id}``
     - GET
     - Run-Details mit Metriken
   * - ``/projects/{id}/releases``
     - GET/POST
     - Versionierte Releases
   * - ``/tdm/pools``
     - GET/POST
     - Testdaten-Pools
   * - ``/tdm/instances``
     - GET/POST
     - Redis-Instanzen
   * - ``/tdm/feed/{pool}/batch``
     - POST
     - Batch von Testdaten abrufen
   * - ``/agents``
     - GET/POST
     - Remote-Agenten registrieren
   * - ``/agents/{id}/status``
     - GET
     - Agenten-Status
   * - ``/goals``
     - GET/POST
     - SLA-Klassen & Testziele
   * - ``/reservations``
     - GET/POST
     - Kalender-Reservierungen

Run-API im Detail
~~~~~~~~~~~~~~~~~

Die Runs-API unterstützt Filterung über Query-Parameter:

.. code-block::

   GET /api/v1/projects/{project_id}/runs?status=completed&date_from=2026-01-01

.. list-table::
   :header-rows: 1

   * - Parameter
     - Beschreibung
   * - ``status``
     - ``pending``, ``running``, ``completed``, ``failed``, ``aborted``
   * - ``script_id``
     - Filter nach Skript
   * - ``date_from``
     - Nur Runs ab diesem Zeitpunkt (ISO 8601)
   * - ``date_to``
     - Nur Runs bis zu diesem Zeitpunkt
   * - ``limit``
     - Maximale Anzahl Ergebnisse (1–500)
   * - ``offset``
     - Offset für Pagination

Jeder Run-Endpunkt prüft die Besitzerschaft – fremde Projekte liefern
``404 Not Found``.

**Wichtiger Implementierungs-Detail:** Der Query-Parameter heißt intern
``status_filter`` (mit ``alias="status"``), weil er sonst das importierte
FastAPI-``status``-Modul überschatten würde. Siehe
``src/backend/api/runs_router.py``.

TDM-API im Detail
~~~~~~~~~~~~~~~~~

Die Testdaten-API verwaltet Pools und liefert Daten für Tests:

- **Pools** – Metadaten (Name, Scope, Spalten)
- **Instances** – Redis-Verbindungen
- **Feed** – Batch-Abruf von Testdaten

.. code-block:: text

   POST /api/v1/tdm/feed/users/batch
   {
     "columns": ["email", "password"],
     "count": 10
   }

Antwort:

.. code-block:: json

   {
     "pool_name": "users",
     "columns": ["email", "password"],
     "count": 10,
     "rows": [
       {"email": "a@b.com", "password": "secret1"},
       {"email": "c@d.com", "password": "secret2"}
     ],
     "exhausted": false
   }

SSE (Server-Sent Events)
------------------------

Für **Live-Log-Streams** während eines laufenden Runs wird SSE verwendet.

- **Agent:** ``GET /api/v1/agent/runs/{run_id}/stream``
- **Backend:** ``GET /api/v1/execution/...``
- **Media-Type:** ``text/event-stream``

Im Frontend wird ``new EventSource(url)`` genutzt.

**Warum SSE?** Für Einweg-Streaming (Server → Client) ist SSE einfacher
und effizienter als WebSockets. Es erfordert kein eigenes Protokoll-
Handling und funktioniert über Standard-HTTP.

Electron IPC
------------

Das Frontend kommuniziert mit dem lokalen Agenten über Electron-IPC:

.. list-table::
   :header-rows: 1

   * - Kanal
     - Zweck
   * - ``deploy-run``
     - Skript auf dem Agenten ablegen
   * - ``start-run``
     - Test starten
   * - ``stop-run``
     - Laufenden Test stoppen
   * - ``exec``
     - Shell-Befehl ausführen (Git, npm, ...)
   * - ``open-file``
     - Datei im System-Explorer öffnen
   * - ``git-*``
     - Git-Operationen (status, commit, push, pull)

IPC wird gewählt, weil der lokale Agent im selben Prozess-Kontext wie
Electron läuft und keine Netzwerk-Verbindung benötigt.

Agent-Kommunikation (Backend ↔ Remote-Agenten)
-----------------------------------------------

Das Backend orchestriert Remote-Agenten über REST:

#. **Handshake** – Agent registriert sich beim Backend.
#. **Heartbeat** – Agent sendet regelmäßig Status-Updates.
#. **Deploy** – Backend schickt Skript + Daten an den Agenten.
#. **Start/Stop** – Backend löst Ausführung aus.
#. **Logs** – Agent streamt Logs per SSE an das Backend (→ Frontend).
#. **Fertigstellung** – Agent meldet sich mit Metriken-Summary zurück.

Keine WebSockets
----------------

Es werden bewusst keine WebSockets verwendet. Die Kombination REST + SSE
bietet:

- Einfachere Implementierung und Wartung
- Bessere Kompatibilität mit Proxys und Load-Balancern
- Ausreichende Performance für die Anforderungen

WebSockets würden nur bei **bidirektionaler** Echtzeit-Kommunikation
Vorteile bringen, die in luprunner nicht benötigt wird.
