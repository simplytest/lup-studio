Backend API
===========

Das Backend ist eine FastAPI-Anwendung, die als Orchestrator dient. Alle
Endpunkte liegen unter ``/api/v1/``.

Authentifizierung
-----------------

Die meisten Endpunkte erfordern eine Authentifizierung:

- **JWT Bearer-Token** im ``Authorization``-Header
- **Session-Cookie** (nach Login)

Die Auth-Dependency ``get_current_user`` wird in geschützten Endpunkten
verwendet. Siehe ``src/backend/api/auth_router.py`` und
``src/backend/core/security.py``.

Endpunkt-Übersicht
------------------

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
   * - ``/projects/{id}``
     - GET/PUT/DELETE
     - Einzelnes Projekt
   * - ``/projects/{id}/scripts``
     - GET/POST
     - Skripte eines Projekts
   * - ``/projects/{id}/releases``
     - GET/POST
     - Releases
   * - ``/projects/{id}/runs``
     - GET
     - Run-Historie pro Projekt
   * - ``/runs``
     - GET
     - Runs projektübergreifend (nur eigene)
   * - ``/projects/{id}/runs/{run_id}``
     - GET
     - Run-Details mit Metriken
   * - ``/tdm/pools``
     - GET/POST
     - Testdaten-Pools
   * - ``/tdm/pools/{id}``
     - GET/DELETE
     - Pool-Details / Löschen
   * - ``/tdm/instances``
     - GET/POST
     - Redis-Instanzen
   * - ``/tdm/feed/{pool}/batch``
     - POST
     - Testdaten-Batch abrufen
   * - ``/agents``
     - GET/POST
     - Remote-Agenten
   * - ``/agents/{id}/status``
     - GET
     - Agenten-Status
   * - ``/goals``
     - GET/POST
     - SLA-Klassen
   * - ``/reservations``
     - GET/POST
     - Kalender-Reservierungen
   * - ``/backlog``
     - GET/POST
     - Backlog-Tasks

Run- & Report-Historie
----------------------

Die Runs-API bietet zwei Listen-Endpunkte und einen Detail-Endpunkt.

``GET /api/v1/projects/{project_id}/runs``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Listet alle Runs eines Projekts mit optionaler Filterung.

**Query-Parameter:**

- ``status`` – Filter nach Status (pending/running/completed/aborted/failed)
- ``script_id`` – Filter nach Skript
- ``date_from`` / ``date_to`` – Zeitraum (ISO 8601)
- ``limit`` / ``offset`` – Pagination

**Antwort:** Liste von ``TestRunResponse`` mit aufgelösten Namen
(``project_name``, ``script_name``, ``creator_name``).

``GET /api/v1/runs``
~~~~~~~~~~~~~~~~~~~~

Listet Runs projektübergreifend – **nur** Projekte des aktuellen Nutzers.

``GET /api/v1/projects/{project_id}/runs/{run_id}``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Liefert die Details eines einzelnen Runs inkl. ``metrics_summary_json``.

TestRunResponse-Modell
~~~~~~~~~~~~~~~~~~~~~~

.. list-table::
   :header-rows: 1

   * - Feld
     - Typ
     - Beschreibung
   * - ``id``
     - UUID
     - Run-ID
   * - ``project_id``
     - UUID
     - Projekt-ID
   * - ``script_id``
     - UUID
     - Skript-ID
   * - ``scenario_name``
     - String
     - Name des Szenarios
   * - ``engine_type``
     - String
     - ``k6`` oder ``jmeter``
   * - ``target_vus``
     - Integer
     - Ziel-VU-Anzahl
   * - ``duration_seconds``
     - Integer
     - Laufdauer
   * - ``status``
     - String
     - Status
   * - ``metrics_summary_json``
     - Object
     - Metriken-Zusammenfassung
   * - ``project_name``
     - String
     - Aufgelöster Projektname
   * - ``script_name``
     - String
     - Aufgelöster Skriptname
   * - ``creator_name``
     - String
     - Aufgelöster Erstellername
   * - ``created_at``
     - DateTime
     - Startzeit
   * - ``finished_at``
     - DateTime
     - Endzeit (optional)

Testdaten-Management (TDM)
---------------------------

Die TDM-API verwaltet Datenpools für realistische Lasttests.

``GET /api/v1/tdm/pools``
~~~~~~~~~~~~~~~~~~~~~~~~~~

Listet alle Datenpools.

``POST /api/v1/tdm/pools``
~~~~~~~~~~~~~~~~~~~~~~~~~~~

Erstellt einen neuen Datenpool.

**Body:**

.. code-block:: json

   {
     "name": "users",
     "project_id": "uuid",
     "scope": "shared",
     "columns": [
       {
         "column_name": "email",
         "data_type": "unique",
         "generator_type": "none",
         "initial_values": ["a@b.com", "c@d.com"]
       }
     ]
   }

``GET /api/v1/tdm/pools/{pool_id}``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Liefert Details eines Pools.

``DELETE /api/v1/tdm/pools/{pool_id}``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Löscht einen Pool (archiviert das Rezept).

``POST /api/v1/tdm/feed/{pool_name}/batch``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Gibt eine Batch von Testdaten zurück (für den Einsatz in Tests).

**Body:**

.. code-block:: json

   {
     "columns": ["email", "password"],
     "count": 10
   }

**Antwort:**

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

Sicherheit
----------

Jeder Run-Endpunkt prüft, ob das Projekt dem aktuellen Nutzer gehört.
Fremde Projekte liefern ``404 Not Found``.

TDM-Endpunkte sind aktuell ohne Auth-Layer (nur ``Depends(get_db)``) –
dies ist für den lokalen Betrieb gedacht. In einer Produktionsumgebung
sollte Auth hinzugefügt werden.

Router-Struktur
~~~~~~~~~~~~~~~

Jede Domäne hat einen eigenen Router unter ``src/backend/api/``:

- ``auth_router.py`` – Authentifizierung
- ``projects_router.py`` – Projekte & Skripte
- ``runs_router.py`` – Run-Historie
- ``testdata_router.py`` – TDM
- ``agents_router.py`` – Agenten
- ``goals_router.py`` – SLA-Klassen
- ``reservation_router.py`` – Kalender/Reservierungen
- ``backlog_router.py`` – Backlog-Tasks
