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
   * - ``/projects/{project_id}/search``
     - POST
     - Projektweite Suche (authentifiziert, inkl. URL-Maskierung)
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
     - Redis-Instanzen (URLs mit maskierten Passwörtern)
   * - ``/tdm/connections``
     - GET/POST
     - Gespeicherte DB-Verbindungsprofile (Passwörter maskiert)
   * - ``/tdm/connections/test``
     - POST
     - DB-Verbindungstest per ``connection_id`` oder Ad-hoc-URL
   * - ``/tdm/sql/preview``
     - POST
     - Read-only SQL-Vorschau (nur ``SELECT``/``WITH``)
   * - ``/tdm/sql/import``
     - POST
     - Read-only SQL-Import in Datenpools (nur ``SELECT``/``WITH``)
   * - ``/tdm/feed/{pool}/batch``
     - POST
     - Runtime-Testdaten-Batch für k6/JMeter (optional ``LUP_TDM_FEED_TOKEN``)
   * - ``/tdm/feed/{pool}/row``
     - GET
     - Einzelne Runtime-Testdatenzeile (optional ``LUP_TDM_FEED_TOKEN``)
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
   * - ``/system/infrastructure-status``
     - GET
     - Health-Checks für PostgreSQL, Redis, InfluxDB, Loki & Engines
   * - ``/system/ui-log``
     - GET/POST
     - UI-/Frontend-Logs (inkl. ``source``/``run_id`` für Loki-Korrelation)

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

Projektweite Suche
------------------

``POST /api/v1/projects/{project_id}/search``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Durchsucht projektbezogene Artefakte (Skripte, Testdaten, Lasttest-Szenarien,
SLAs und Backlog-Einträge) via ``src/backend/api/project_routes/search_router.py``
und ``search_service.py``.

- **Authentifizierung & Ownership:** Erfordert zwingend einen authentifizierten
  Nutzer (``Depends(get_current_user)``) und prüft über
  ``get_owned_project_or_404`` den Projektbesitz. Fremde oder nicht vorhandene
  Projekte liefern ``404 Not Found``.
- **Zugangsdaten-Maskierung:** In Suchtreffern aus Testdaten- und
  Verbindungs-Metadaten (``connection_url``, ``db_connection_url``) werden
  eingebettete Passwörter automatisch über ``_mask_connection_url`` maskiert.

Testdaten-Management (TDM)
---------------------------

Die TDM-API (``src/backend/api/testdata_router.py``) verwaltet Datenpools für
realistische Lasttests und trennt strikt zwischen authentifizierten
Studio-Verwaltungsendpunkten (``studio_router``) und den zwei
Runtime-Feed-Endpunkten für Lasttest-Runner (``feed_router``):

- **Studio-Endpunkte (46 Routen unter ``/api/v1/tdm/*``):** Alle Verwaltungs-,
  Import-/Export-, Verbindungs-, Rezept-, Lua- und Datumsformat-Routen
  (``/instances``, ``/pools``, Spalten, ``/recipes``, CSV-/SQL-Import/-Export,
  ``/connections``, ``/lua-scripts``, ``/date-formats``,
  ``/pools/{pool_id}/feed``, ``/pools/{pool_id}/columns/{column_name}/next``)
  erfordern eine JWT-Authentifizierung über ``Depends(get_current_user)``.
- **Runtime-Feed-Endpunkte (2 Routen):** ``POST /api/v1/tdm/feed/{pool_name}/batch``
  und ``GET /api/v1/tdm/feed/{pool_name}/row`` bleiben für k6-/JMeter-Runner
  JWT-frei und unterstützen einen optionalen Schutz über die Umgebungsvariable
  ``LUP_TDM_FEED_TOKEN`` (Header ``X-TDM-Token: <token>`` oder
  ``Authorization: Bearer <token>``; fehlendes oder abweichendes Token liefert
  ``401 Unauthorized``).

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

``POST /api/v1/tdm/feed/{pool_name}/batch`` & ``GET /api/v1/tdm/feed/{pool_name}/row``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Die beiden Runtime-Feed-Endpunkte liefern Testdaten-Batches bzw. einzelne
Zeilen für k6-/JMeter-Runner ohne Nutzer-JWT. Ist die Umgebungsvariable
``LUP_TDM_FEED_TOKEN`` gesetzt, validiert ``_verify_tdm_feed_access`` per
``hmac.compare_digest`` den Header ``X-TDM-Token: <token>`` oder
``Authorization: Bearer <token>`` und weist ungültige Anfragen mit
``401 Unauthorized`` ab.

**Body (``POST /api/v1/tdm/feed/{pool_name}/batch``):**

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

DB-Verbindungen, Credential-Maskierung & Read-only SQL
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

``POST /api/v1/tdm/connections/test``
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Testet die Erreichbarkeit einer externen Datenbank. Der Request-Body
(``TestDatabaseConnectionRequest``) unterstützt zwei Modi:

- ``connection_id`` *(UUID, empfohlen für gespeicherte Profile)* – Löst das
  gespeicherte Verbindungsprofil serverseitig auf, sodass Klartext-Passwörter
  niemals in den Browser-DOM gelangen.
- ``connection_url`` *(String, optional)* – Für Ad-hoc-Tests neuer bzw.
  benutzerdefinierter Connection-Strings (im UI als Passwortfeld maskiert).

**Body (gespeichertes Profil):**

.. code-block:: json

   {
     "connection_id": "00000000-0000-0000-0000-000000000000"
   }

.. note::

   **Durchgängige Credential-Maskierung:** Alle Antworten von
   ``GET/POST /api/v1/tdm/connections``, ``GET/POST /api/v1/tdm/instances``
   (``master_url``, ``prod_url``, ``docker_prod_url``), Pool- und
   Rezept-Metadaten (``_sanitize_pool_metadata``, ``_sanitize_recipe_steps``)
   sowie Fehlermeldungen von Verbindungs-, Schema-, SQL- und Rebuild-Endpunkten
   maskieren eingebettete Passwörter konsistent via ``_mask_connection_url``.

``POST /api/v1/tdm/sql/preview`` & ``POST /api/v1/tdm/sql/import``
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Die SQL-Vorschau (``/api/v1/tdm/sql/preview``) sowie der SQL-Import
(``/api/v1/tdm/sql/import`` und ``/api/v1/tdm/pools/{pool_id}/import/sql``)
akzeptieren ``connection_id`` oder eine Ad-hoc-URL und erzwingen strikte
Read-only-Ausführung:

1. **Query-Validierung (``_validate_read_only_sql``):** Es ist ausschließlich
   ein einzelnes lesendes ``SELECT``- oder ``WITH``-Statement zulässig.
   Mehrfach-Statements, schreibende/administrative Schlüsselwörter
   (u. a. ``INSERT``, ``UPDATE``, ``DELETE``, ``DROP``, ``ALTER``,
   ``TRUNCATE``, ``CREATE``, ``GRANT``, ``REVOKE``, ``SET``, ``EXEC``,
   ``CALL``, ``PRAGMA``, ``INTO``), MySQL-``#``-Kommentare sowie
   PostgreSQL-Dollar-Quotes werden mit ``400 Bad Request`` abgelehnt.
2. **Transaktions-Härtung:** Vor der Ausführung aktiviert der Service
   dialektabhängige Read-only-Guards (PostgreSQL:
   ``SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`` +
   ``SET TRANSACTION READ ONLY``; MySQL/MariaDB/Oracle:
   ``SET TRANSACTION READ ONLY``; SQLite: ``PRAGMA query_only = ON``) und
   beendet jede Abfrage mit einem expliziten ``rollback()``.

System & Observability
----------------------

Die System-API (``src/backend/api/system_router.py``) stellt Status-Probes für
die gesamte Infrastruktur sowie den Web-Fallback-Kanal für Frontend-Logs
bereit.

``GET /api/v1/system/infrastructure-status``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Prüft Erreichbarkeit und Antwortlatenz (1 s Timeout) der angebundenen Dienste
und liefert normalisierte Statusobjekte (``connected``, ``latency_ms``,
``target``, ``url``, ``error``) für:

- ``postgres`` – Datenbankverbindung (``SELECT 1``)
- ``redis`` / ``redis_master`` / ``redis_prod`` – TDM-Redis-Instanzen
- ``influxdb`` – HTTP-Health-Check gegen ``GET <INFLUXDB_URL>/health``
- ``loki`` – HTTP-Readiness-Check gegen ``GET <LUP_LOKI_URL>/ready``
  (erwartet ``"ready"`` im Response-Body)
- ``k6`` & ``jmeter`` – Lokaler Installationsstatus der Lasttest-Engines

``POST /api/v1/system/ui-log``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Nimmt einzelne UI-Log-Einträge oder Batches (``{"entries": [...]}``) entgegen,
persistiert sie in ``frontend/ui.log`` und leitet sie über den
``LokiBatchHandler`` (``component=frontend``) nicht-blockierend an Loki weiter.
Die Felder ``source`` sowie ``run_id`` (bzw. ``runId``) werden dabei gezielt
als strukturierte Metadaten für die Korrelation mit InfluxDB-Metriken im
Grafana-Dashboard ``luprunner-correlation`` weitergereicht.

Sicherheit
----------

- **Mandanten-/Ownership-Schutz:** Projekt-, Run- und Such-Endpunkte
  (einschließlich ``POST /api/v1/projects/{project_id}/search``) prüfen, ob das
  Projekt dem authentifizierten Nutzer gehört. Fremde Projekte liefern
  ``404 Not Found``.
- **Workspace-Pfadsicherheit:** Datei- und Ordneroperationen in
  ``src/backend/api/project_routes/`` und
  ``src/backend/services/git_workspace/`` erzwingen striktes Containment
  innerhalb des Projekt-Workspaces über ``resolve_contained_path``,
  ``validate_safe_segment`` und ``validate_safe_single_filename`` (Abwehr von
  ``..``-Traversal, NUL-Bytes, absoluten Pfaden, ``.git``-Zugriffen sowie
  führenden ``-``-Flags; Git-Staging nutzt ``git add --``).
- **Geschützte Projekt-Konfigurationsfelder:** Serververwaltete Pfade
  (``local_disk_path``, ``local_path``) werden bei Projekt-Updates aus
  clientseitigen ``config_json``-Payloads herausgefiltert
  (``_strip_protected_config_keys``).
- **TDM-Authentifizierung & Härtung:** Alle 46 Studio-TDM-Endpunkte unter
  ``/api/v1/tdm/*`` (``studio_router``) sind über ``Depends(get_current_user)``
  per JWT geschützt. Die 2 Runtime-Runner-Feed-Endpunkte
  (``POST /api/v1/tdm/feed/{pool_name}/batch`` und
  ``GET /api/v1/tdm/feed/{pool_name}/row`` auf ``feed_router``) bleiben für
  k6-/JMeter-Agenten JWT-frei und lassen sich optional über
  ``LUP_TDM_FEED_TOKEN`` (``X-TDM-Token`` oder ``Authorization: Bearer``;
  ``401 Unauthorized`` bei Abweichung) absichern. Ergänzend gelten durchgängige
  DB-/Redis-URL-Maskierung, ``connection_id``-Tests und Read-only-SQL-Guards.

Router- & Domänenpaket-Struktur
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Jede Domäne hat einen eigenen Router unter ``src/backend/api/``; große
Backend-Domänen sind zusätzlich hinter dünnen Fassaden in kohäsive
Domänenpakete gegliedert (Details siehe :doc:`../architecture/components`):

- ``auth_router.py`` – Authentifizierung (JWT + Session)
- ``project_router.py`` – Dünne Fassade für das Paket ``src/backend/api/project_routes/``
  (``crud_router.py``, ``scripts_router.py``, ``scripts_saveas_router.py``,
  ``tools_router.py``, ``search_router.py``, ``search_service.py``, ``helpers.py``)
- ``runs_router.py`` – Run- & Report-Historie
- ``testdata_router.py`` – TDM-API (delegiert an ``TestdataService`` → Paket
  ``src/backend/services/testdata/``)
- ``agent_cluster_router.py`` – Remote-Agenten & Cluster-Status
- ``sla_router.py`` – SLA-Klassen & Ziele
- ``reservation_router.py`` – Kalender/Reservierungen
- ``test_criterion_router.py`` – Backlog-Tasks & Testkriterien
- ``planning_router.py`` – KI-Testplanung (delegiert an
  ``ScenarioGenerationService`` → Paket ``src/backend/services/scenario_generation/``)
- ``git_router.py`` & ``workspace_router.py`` – Git- & Workspace-Betrieb
  (delegieren an ``GitWorkspaceService`` → Paket ``src/backend/services/git_workspace/``)
- ``system_router.py`` – Infrastruktur-Health-Checks (inkl. InfluxDB & Loki),
  Engine-Status, Frontend-Bundles & UI-Log-Endpoint (``/api/v1/system/*``)
