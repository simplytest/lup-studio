Datenmodell
===========

luprunner nutzt PostgreSQL als Primärdatenbank, Redis für Zähler und
Caches sowie InfluxDB für Zeitreihen-Metriken. Diese Seite beschreibt
die wichtigsten Tabellen und Datenstrukturen.

PostgreSQL
----------

Kern-Tabellen
~~~~~~~~~~~~~

+--------------------------+--------------------------------------------------+
| Tabelle                  | Zweck                                            |
+==========================+==================================================+
| ``users``                | Nutzerkonten (Email, Passwort-Hash, Workspace)  |
+--------------------------+--------------------------------------------------+
| ``projects``             | Projekte mit Owner, Engine-Typ, Konfiguration   |
+--------------------------+--------------------------------------------------+
| ``project_scripts``      | Skripte (k6/jmeter) mit Versionierung           |
+--------------------------+--------------------------------------------------+
| ``project_releases``     | Versionierte Releases für Cluster-Läufe         |
+--------------------------+--------------------------------------------------+
| ``test_runs``            | Lauf-Historie mit Metriken-Summary              |
+--------------------------+--------------------------------------------------+
| ``redis_instances``      | Redis-Verbindungen für TDM                      |
+--------------------------+--------------------------------------------------+
| ``data_pools``           | Testdaten-Pools (Metadaten)                     |
+--------------------------+--------------------------------------------------+
| ``data_pool_columns``    | Spalten eines Pools mit Generator-Konfiguration |
+--------------------------+--------------------------------------------------+
| ``lua_script_functions`` | Lua-Funktionen für TDM-Logik                   |
+--------------------------+--------------------------------------------------+
| ``database_connections`` | Externe DB-Verbindungen für SQL-Testdaten      |
+--------------------------+--------------------------------------------------+
| ``sla_classes``          | SLA-Klassen & Testziele                         |
+--------------------------+--------------------------------------------------+
| ``reservations``         | Kalender-Reservierungen (SUT, Agenten)          |
+--------------------------+--------------------------------------------------+
| ``backlog_items``        | Backlog-Tasks & Anforderungen                   |
+--------------------------+--------------------------------------------------+
| ``test_stands``          | Teststände & Referenzstände                     |
+--------------------------+--------------------------------------------------+

Tabelle ``test_runs``
~~~~~~~~~~~~~~~~~~~~~~

Speichert die Historie aller Testläufe.

.. list-table::
   :header-rows: 1

   * - Spalte
     - Typ
     - Beschreibung
   * - ``id``
     - UUID
     - Primärschlüssel
   * - ``project_id``
     - UUID
     - Zugehöriges Projekt (FK)
   * - ``script_id``
     - UUID
     - Zugehöriges Skript (FK)
   * - ``release_id``
     - UUID
     - Zugehöriges Release (FK, optional)
   * - ``created_by``
     - UUID
     - Nutzer, der den Run gestartet hat
   * - ``scenario_name``
     - Text
     - Name des Szenarios
   * - ``engine_type``
     - Text
     - ``k6`` oder ``jmeter``
   * - ``target_vus``
     - Integer
     - Ziel-VU-Anzahl
   * - ``duration_seconds``
     - Integer
     - Laufdauer in Sekunden
   * - ``status``
     - Text
     - ``pending`` | ``running`` | ``completed`` | ``failed`` | ``aborted``
   * - ``metrics_summary_json``
     - JSONB
     - Zusammenfassung der Metriken (http_reqs, p95, ...)
   * - ``created_at``
     - Timestamp
     - Startzeit
   * - ``finished_at``
     - Timestamp
     - Endzeit (optional)

Tabelle ``project_scripts``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Speichert Skripte und ihre Versionen.

.. list-table::
   :header-rows: 1

   * - Spalte
     - Typ
     - Beschreibung
   * - ``id``
     - UUID
     - Primärschlüssel
   * - ``project_id``
     - UUID
     - Zugehöriges Projekt (FK)
   * - ``name``
     - Text
     - Dateiname
   * - ``engine_type``
     - Text
     - ``k6`` oder ``jmeter``
   * - ``script_options_json``
     - JSONB
     - Optionen inkl. ``har_recipe`` (falls aus HAR generiert)
   * - ``created_by``
     - UUID
     - Ersteller
   * - ``created_at``
     - Timestamp
     - Erstellungszeit
   * - ``updated_at``
     - Timestamp
     - Letzte Änderung

**Wichtig:** Das Feld ``script_options_json`` kann ein ``har_recipe``
enthalten, das alle Filter, Gruppen und Korrelationen aus dem HAR Studio
speichert. Bei "Save As" wird dieses Rezept vollständig mitkopiert
(siehe AGENTS.md Regel 2).

Tabelle ``data_pools`` & ``data_pool_columns``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Beschreiben Testdaten-Pools und ihre Spalten.

``data_pools``:

- ``id``, ``name``, ``scope`` (``shared`` | ``project``),
  ``project_id`` (optional), ``redis_instance_id``

``data_pool_columns``:

- ``id``, ``pool_id``, ``column_name``, ``data_type`` (``unique`` |
  ``sequential`` | ``random``), ``generator_type``,
  ``initial_values`` (JSONB)

Tabelle ``project_releases``
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Versionierte Momentaufnahmen von Skripten für reproduzierbare
Cluster-Läufe.

- ``id``, ``project_id``, ``script_id``, ``version``, ``content_hash``
  (SHA-256), ``created_by``, ``created_at``

Redis
-----

Redis wird ausschließlich für das Testdaten-Management (TDM) genutzt:

- **Zähler** für ``unique``- und ``sequential``-Spalten (``INCR``)
- **Daten-Sets** für initiale Werte (``SADD``/``SPOP``)
- **Pool-Statistiken** (genutzte/verfügbare Datensätze)

Jeder Pool hat einen eigenen Redis-Namensraum, um Kollisionen zu
vermeiden.

**Namensraum-Schema:** ``tdm:{pool_id}:{column_name}:...``

InfluxDB
--------

InfluxDB speichert die Zeitreihen-Metriken der Lasttests. Die Agenten
schreiben **direkt** nach InfluxDB – das Backend wird nicht als
Metriken-Hub durchlaufen.

Wichtige Measurements:

- ``http_reqs`` – Anzahl der Requests
- ``http_req_duration`` – Latenz (mit ``sla_class``-Tag)
- ``group_duration`` – Dauer von Transaktionen
- ``vus`` – Aktive VUs
- ``iterations`` – Abgeschlossene Iterationen

Tags:

- ``sut`` – Getestetes System
- ``sla_class`` – Zugeordnete SLA-Klasse
- ``run_id`` – ID des Testlaufs
- ``agent_id`` – ID des ausführenden Agenten

Lokales Dateisystem
--------------------

Skripte, Recordings und Git-Repos liegen im Workspace-Dateisystem
lokal auf der Festplatte des Nutzers (nicht in der Datenbank).

Struktur:

::

   <workspace>/
   └── <project>/
       ├── scripts/
       │   ├── my_test.js
       │   ├── my_test.har
       │   ├── my_test.har.recipe.json
       │   ├── my_test.events.json
       │   └── my_test.har.manifest.json
       ├── recordings/
       └── flows/

**Begleitdateien bei HAR-generierten Skripten:**

- ``<name>.har`` – Original-HAR
- ``<name>.original.har`` – Unveränderte Original-HAR
- ``<name>.har.recipe.json`` – Kochrezept (Filter, Gruppen, Korrelationen)
- ``<name>.events.json`` – Aufzeichnungs-Events
- ``<name>.har.manifest.json`` – Manifest mit Metadaten

Bei "Save As" werden alle Begleitdateien synchron für den neuen
Dateinamen angelegt.
