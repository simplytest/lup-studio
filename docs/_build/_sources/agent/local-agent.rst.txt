Lokaler Agent
=============

Der lokale Agent ist ein schlanker FastAPI-Service, der **on-demand**
gestartet wird (kein dauerhafter Dienst). Er übernimmt 1-VU-Validierungsläufe
und lokale Shell-Aktionen.

Aufgabe und Grenzen
-------------------

Der lokale Agent ist bewusst leichtgewichtig:

- **Keine Datenbank** – Der Agent hält keinen persistenten Zustand.
- **Kein Dienst** – Er wird bei Bedarf vom Electron-Frontend gestartet
  und nach dem Run wieder beendet.
- **Lokal only** – Er läuft auf derselben Maschine wie das Frontend.
- **1 VU** – Nur für Validierungsläufe, nicht für echte Lasttests.

Endpunkte
---------

``GET /health``
~~~~~~~~~~~~~~~~

Liefert den Agenten-Status (``idle`` oder ``running``).

Antwort:

.. code-block:: json

   {
     "status": "idle",
     "active_run": null
   }

``POST /api/v1/agent/runs/{run_id}/deploy``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Legt ein Skript und zugehörige Dateien auf dem Agenten ab.

**Body:**

.. code-block:: json

   {
     "script_name": "checkout.js",
     "script_content": "import http from 'k6/http'; ...",
     "engine_type": "k6",
     "files": {
       "tdm_client.js": "..."
     }
   }

``POST /api/v1/agent/runs/{run_id}/start``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Startet einen Run. Liefert:

- ``404`` wenn das Skript nicht deployed wurde
- ``409`` wenn bereits ein Run läuft

**Body:**

.. code-block:: json

   {
     "vus": 1,
     "duration_seconds": 60
   }

``POST /api/v1/agent/runs/{run_id}/stop``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Stoppt den laufenden Run.

``GET /api/v1/agent/runs/{run_id}/stream``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

SSE-Stream der Live-Logs während des Runs.

**Media-Type:** ``text/event-stream``

Jedes Event ist eine JSON-Zeile mit Log-Level und Nachricht:

.. code-block:: json

   {"level": "info", "message": "VU 0 started", "ts": "2026-01-01T12:00:00Z"}

``POST /api/v1/agent/exec``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Führt einen Shell-Befehl im Projektkontext aus (für Git, npm, etc.).

**Body:**

.. code-block:: json

   {
     "command": "git status",
     "cwd": "/path/to/project"
   }

**Antwort:**

.. code-block:: json

   {
     "exit_code": 0,
     "stdout": "...",
     "stderr": "..."
   }

Konfiguration
-------------

Der Agent liest folgende Umgebungsvariablen:

.. list-table::
   :header-rows: 1

   * - Variable
     - Default
     - Beschreibung
   * - ``LUP_AGENT_BASE_DIR``
     - ``~/.luprunner``
     - Arbeitsverzeichnis für deployte Skripte
   * - ``CONTROLLER_URL``
     - ``http://localhost:8000``
     - Backend-URL für den Heartbeat
   * - ``LUP_SERVE_FRONTEND``
     - ``true``
     - Ob das Backend das Frontend ausliefert
   * - ``LUP_LOKI_URL``
     - ``http://127.0.0.1:3100``
     - Ziel-URL für nicht-blockierendes Loki-Log-Shipping (im Docker-Netz ``http://luprunner-loki:3100``)
   * - ``LUP_LOKI_DISABLED``
     - *(nicht gesetzt)*
     - Deaktiviert das Loki-Log-Shipping bei ``1`` / ``true`` / ``yes``

Observability & Executor-Log-Forwarding
---------------------------------------

Der Agent versendet seine eigenen Laufzeit-Logs (``component=agent``) sowie
ausgewählte Executor-Ereignisse (``component=executor``) nicht-blockierend und
fail-silent über ``src/loki_handler.py`` an Grafana Loki (siehe auch
:doc:`../architecture/components`).

In ``src/agent/streaming.py`` korreliert ``ExecutorLogForwarder`` relevante
k6-/JMeter-Fehler-, Warn- und Threshold-Zeilen sowie Start-/Abschluss-Events
über ``run_id`` und schützt Loki vor High-VU-Log-Fluten:

- **Filterung:** Ausführliche ``--http-debug``-Request-/Response-Dumps werden
  nicht an Loki weitergereicht.
- **Flood-Schutz:** Maximal ``20`` Zeilen pro ``5``-Sekunden-Fenster,
  maximal ``200`` Zeilen pro Run und Begrenzung auf ``512`` Zeichen pro Zeile.

Lebenszyklus
------------

1. **Start** – Das Electron-Frontend startet den Agent als Subprozess.
2. **Deploy** – Das Frontend schickt das Skript an den Agenten.
3. **Start** – Das Frontend löst den Run aus.
4. **Ausführung** – Der Agent führt k6/jmeter aus und streamt Logs per SSE.
5. **Stop / Abschluss** – Der Run wird gestoppt oder endet natürlich.
6. **Beenden** – Der Agent wird nach dem Run vom Frontend beendet.

Tests
-----

Der lokale Agent wird mit pytest-bdd getestet (``tests/test_local_agent.py``).
Die Tests nutzen einen eigenen Agenten-Client ohne Kontextmanager, um den
Lifespan/Heartbeat zu unterdrücken. Siehe :doc:`../testing/bdd`.
