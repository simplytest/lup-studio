BDD-Tests (pytest-bdd)
======================

luprunner nutzt **pytest-bdd** für Behavior-Driven-Development. Die Tests
sind vollständig isoliert und berühren das laufende System nicht.

Isolation
---------

+------------------+--------------------------+----------------------------+
| Aspekt           | Produktion               | Tests                      |
+==================+==========================+============================+
| Datenbank        | PostgreSQL               | SQLite in Temp-Datei       |
+------------------+--------------------------+----------------------------+
| Redis            | ``localhost:6380``       | Nicht genutzt              |
+------------------+--------------------------+----------------------------+
| Agent-Verzeichnis| ``~/.luprunner``         | Temp-Verzeichnis           |
+------------------+--------------------------+----------------------------+

Nach jedem Test werden alle Tabellen geleert (``autouse``-Fixture), sodass
die Tests unabhängig und flüchtig sind.

Test-Isolation im Detail
~~~~~~~~~~~~~~~~~~~~~~~~~

- ``DATABASE_URL`` = SQLite-Datei in Temp (``/tmp/luprunner_bdd_*/tests.db``)
- Shims: ``PG_UUID → CHAR(36)``, ``PG_JSONB → JSON`` via ``@compiles``
- ``LUP_SERVE_FRONTEND=false``
- ``LUP_AGENT_BASE_DIR`` = Temp-Verzeichnis
- Auth via ``app.dependency_overrides[get_current_user]``
- ``agent_client`` **ohne** Kontextmanager (unterdrückt Lifespan/Heartbeat)

Feature-Dateien
---------------

.. list-table::
   :header-rows: 1
   :widths: 25 10 65

   * - Feature
     - Szenarien
     - Abgedeckte Pfade
   * - ``backend_runs.feature``
     - 5
     - Liste, Filter, Fremdprojekt-404, Detail-Namen
   * - ``local_agent.feature``
     - 4
     - Health, Deploy, Start→404, Exec
   * - ``flow_compiler.feature``
     - 4
     - Leer, HTTP-GET, unbekannter Typ, Testdaten
   * - ``test_data_management.feature``
     - 6
     - Instanz, Pool, Liste, 400, 404, Löschen

Allure-Report
-------------

Die Ergebnisse werden als Allure-Report aufbereitet.

Setup
~~~~~

- ``allure-pytest`` (pip) – pytest-Plugin für Allure
- ``allure-commandline`` (npm) – Allure-Report-Generator
- ``pytest.ini``: ``addopts = -q --alluredir=allure-results --clean-alluredir``
- ``tests/conftest.py``: pytest-bdd-Hooks erfassen Given/When/Then als
  Allure-Steps

Allure-Steps
~~~~~~~~~~~~

Da pytest-bdd 9.x Steps nicht automatisch an Allure übergibt, werden in
``conftest.py`` die Hooks ``pytest_bdd_before_step``,
``pytest_bdd_after_step`` und ``pytest_bdd_step_error`` implementiert,
die jeden Step per ``allure.step()`` erfassen.

Allure-History
~~~~~~~~~~~~~~

Die Testfall-Historie wird über mehrere Läufe hinweg aufgebaut. Das Skript
``scripts/run_tests_with_allure.sh`` übernimmt das Management:

#. History aus ``allure-report/history/`` in ein Temp-Verzeichnis sichern
#. Tests ausführen (``--clean-alluredir`` löscht ``allure-results`` komplett)
#. Gesicherte History nach ``allure-results/history/`` zurückkopieren
#. ``allure generate`` merged die History in den Report

So bleibt die History pro Testfall erhalten, obwohl ``--clean-alluredir``
das ``allure-results``-Verzeichnis löscht.

Ausführen
---------

Einzelne Tests:

.. code-block:: bash

   cd /Users/alexeyziganow/lup-runner_trae
   .venv/bin/python3 -m pytest tests/ -v

Mit Allure-Report & History:

.. code-block:: bash

   ./scripts/run_tests_with_allure.sh

Allure-Report öffnen:

.. code-block:: bash

   npx allure serve allure-results

oder

.. code-block:: bash

   npm run allure:serve

Wichtige Test-Helfer
--------------------

- ``tests/helpers/compile_flow.mjs`` – Node-Helfer für Flow-Compiler-Tests.
  Nimmt ein Flow-IR als JSON entgegen und gibt den generierten k6-Code aus.
- ``tests/conftest.py`` – Zentrale Fixtures (``app``, ``db``,
  ``backend_client``, ``agent_client``, ``current_user``, ``context``)

Beispiel-Flow-Compiler-Test:

.. code-block:: bash

   echo '{
     "meta": {"name": "Test"},
     "sections": {
       "action": [
         {"id": "n1", "type": "http.get", "config": {"url": "https://example.com"}}
       ]
     }
   }' | node tests/helpers/compile_flow.mjs
