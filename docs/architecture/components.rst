Komponenten
===========

Diese Seite beschreibt die interne Komponenten-Architektur des Frontends
(Clean-Code-Trennung und Prototype-Mixins) sowie die modulare
Domänenpaket-Struktur zentraler Backend-Module.

Clean-Code-Trennung (HTML vs. JS)
---------------------------------

Jede Frontend-Komponente besteht aus zwei Dateien:

- ``<name>.template.js`` – Reine Renderfunktionen, die HTML-Strings
  liefern. Dynamische Werte werden per ``escapeHtml`` abgesichert.
  **Keine** DOM-Zugriffe, keine Event-Listener, keine Business-Logik.
- ``<name>.js`` – Controller. Importiert die Template-Funktion und
  übernimmt ausschließlich Event-Listener, State, DOM-Selektoren und
  API-Calls.

Beispiel-Struktur einer Komponente:

.. code-block:: javascript

   // my_component.template.js
   import { escapeHtml } from '../../utils/html.js';

   export function renderMyComponentTemplate({ items = [] }) {
     const itemsHtml = items.map(i => `
       <li class="my-item" data-id="${escapeHtml(i.id)}">
         ${escapeHtml(i.name)}
       </li>
     `).join('');

     return `
       <div class="my-component">
         <ul>${itemsHtml}</ul>
       </div>
     `;
   }

.. code-block:: javascript

   // my_component.js
   import { renderMyComponentTemplate } from './my_component.template.js';

   export class MyComponent {
     constructor(api) {
       this.api = api;
       this.state = { items: [] };
     }

     async load() {
       this.state.items = await this.api.getItems();
       this.render();
     }

     render() {
       this.container.innerHTML = renderMyComponentTemplate(this.state);
       this.bindEvents();
     }

     bindEvents() {
       this.container.querySelectorAll('.my-item').forEach(el => {
         el.addEventListener('click', () => {
           const id = el.dataset.id;
           // ... Aktion ausführen
         });
       });
     }
   }

Wichtige Komponenten
--------------------

Projekt-Explorer (``explorer/``)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Hierarchische Baumansicht der Projekte und Skripte. Unterstützt
Drag-&-Drop, Kontextmenüs, Inline-Bearbeitung und "Save As" mit
automatischer Mitnahme des HAR-Rezepts.

Dateien:

- ``explorer.js`` – Haupt-Controller
- ``explorer.template.js`` – Baum-Template
- ``explorer_dnd.js`` – Drag-&-Drop-Logik
- ``explorer_context_menu.js`` – Rechtsklick-Menü
- ``explorer_project_ops.js`` – Projektoperationen
- ``explorer_script_ops.js`` – Skriptoperationen (inkl. Save As)
- ``context_menu.js`` – Generisches Kontextmenü
- ``new_item_modal.js`` – Dialog für neue Objekte
- ``project_modal.js`` – Projektdialog
- ``record_modal.js`` – Aufnahme-Dialog
- ``save_as_modal.js`` – "Speichern unter"-Dialog
- ``har_catalog_modal.js`` – HAR-Katalog
- ``properties_panel.template.js`` – Rechte Eigenschaften-Leiste

Flow Studio (``flow_studio/``)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Visueller Editor für Lasttest-Flows mit Drag-&-Drop. Nodes werden aus
einer Palette gezogen und verbunden. Der Flow wird zu k6 oder JMeter
kompiliert.

Dateien:

- ``flow_studio_view.js`` – Schlanker Haupt-Controller (State, Lifecycle, Mixin-Komposition)
- ``flow_studio_view.template.js`` – Gesamt-Template
- ``flow_canvas.template.js`` – Canvas mit Phasen (Init/Run/Teardown)
- ``node_workbench.template.js`` – Node-Bearbeitung
- ``flow_studio_canvas_mixin.js`` – Lanes, Marquee-Auswahl, Zoom & Popovers
- ``flow_studio_cards_mixin.js`` – Inline-Formulare für Flow-Karten
- ``flow_studio_cards_events_mixin.js`` – Karten-Events, Gruppen & Auto-Layout
- ``flow_studio_dnd_mixin.js`` – Drag-&-Drop
- ``flow_studio_satellites_mixin.js`` – Satelliten-Nodes & Sticky Notes
- ``flow_studio_toolbar_mixin.js`` – Toolbar, Shortcuts, Autokorrelation & Palette
- ``flow_studio_actions_mixin.js`` – Debug-Run, KI-Analyse, Speichern & HAR-Import
- ``flow_studio_workbench_mixin.js`` – 3-Spalten-Node-Workbench-Events
- ``flow_studio_menus_mixin.js`` – Kontextmenüs & Quick-Add
- ``flow_studio_demo_mixin.js`` – Demo-Flows
- ``inspectors/`` – Inspector-Templates für Node-Typen

HAR Studio (``har_studio/``)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Bearbeitet aufgezeichnete HAR-Dateien. Unterstützt Filterung nach
Domains, Gruppierung zu Transaktionen, Korrelationen und generiert
k6/JMeter-Skripte.

Dateien:

- ``har_studio_view.js`` – Haupt-Controller
- ``har_studio_view.template.js`` – Gesamt-Template
- ``har_domains_tab.js`` – Domain-Filter
- ``har_groups_tab.js`` – Gruppen / Transaktionen
- ``har_correlations_tab.js`` – Korrelationsregeln
- ``har_requests_tab.js`` – Request-Liste
- ``har_http_generator.js`` – k6/JMeter-Code-Generierung
- ``har_script_generation.js`` – Skript-Generierungslogik
- ``har_save.js`` – Speichern mit Rezept
- ``har_rule_modal.js`` / ``har_rule_modal.template.js`` – Regel-Editor
- ``har_inspector.js`` / ``har_inspector.template.js`` – Request-Detail-Inspector (reine Render-Templates)

Editor (``editor/``)
~~~~~~~~~~~~~~~~~~~~~

Code-Editor für k6- und JMeter-Skripte. Mit Syntax-Highlighting,
Snippets und TDM-Integration.

Dateien:

- ``editor.js`` – Haupt-Controller
- ``editor.template.js`` – Template
- ``editor_events_mixin.js`` – Event-Handling
- ``editor_snippets.js`` – Snippet-Definitionen
- ``editor_snippets_mixin.js`` – Snippet-Panel
- ``editor_tdm_mixin.js`` – TDM-Integration
- ``editor_view_mixin.js`` – View-Logik
- ``tab_bar.js`` – Tab-Leiste für mehrere Skripte
- ``jmeter_tree_view.js`` – Visueller JMeter-Baum

Output Panel (``output_panel/``)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Zeigt Logs, Run-Historie, Reports und Traffic. Tabs für Protokoll,
Performance, Konsole, Runs/Reports, Traffic und Agenten.

Dateien:

- ``output_panel.js`` – Haupt-Controller
- ``output_panel.template.js`` – Template
- ``output_panel_tabs_mixin.js`` – Tab-Logik
- ``output_panel_runs_mixin.js`` – Run-Historie
- ``output_panel_runs_history_mixin.js`` – Run-Verlauf
- ``output_panel_traffic_mixin.js`` – Traffic-Anzeige
- ``output_panel_agents_mixin.js`` – Agenten-Status
- ``output_panel_events_mixin.js`` – Event-Handling
- ``logs_tab.template.js`` – Log-Tab
- ``runs_tab.template.js`` – Runs-Tab
- ``traffic_tab.template.js`` – Traffic-Tab

Controller (``controller/``)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Lasttest-Ausführung: Szenarien konfigurieren, VUs/Dauer/Ramping
einstellen, Releases ausführen.

Dateien:

- ``loadtest_controller_view.js`` – Haupt-Controller
- ``loadtest_controller_view.template.js`` – Template (Barrel)
- ``templates/loadtest_main.template.js`` – Szenario-Editor
- ``templates/loadtest_sidebar.template.js`` – Szenarien-Liste
- ``templates/loadtest_inspector.template.js`` – Detail-Inspector
- ``templates/loadtest_presets.template.js`` – Lasttest-Presets
- ``templates/loadtest_curve_single.template.js`` – Einzellastkurve
- ``templates/loadtest_curve_multi.template.js`` – Multi-Skript-Kurve
- ``loadtest_events.js`` – Event-Handling
- ``loadtest_release.js`` – Release-Logik
- ``loadtest_save_run.js`` – Run speichern
- ``loadtest_scenario_actions.js`` – Szenario-Aktionen
- ``loadtest_stage_metrics.js`` – Stages & Metriken

Datapools (``datapools/``)
~~~~~~~~~~~~~~~~~~~~~~~~~~~

Testdaten-Verwaltung: Pools anlegen, CSV importieren, SQL-Quellen
anbinden, Lua-Skripte für TDM-Logik erstellen.

Dateien:

- ``datapools_view.js`` – Haupt-Controller
- ``datapools_view.template.js`` – Template (Barrel)
- ``datapools_data_actions.js`` – Datenaktionen
- ``datapools_db.js`` – DB-Verbindungen
- ``datapools_lua.js`` – Lua-Skript-Editor
- ``datapools_sql_wizard.js`` – SQL-Import-Assistent
- ``datapools_main_events.js`` – Event-Handling
- ``datapools_pool_modals.js`` – Pool-Dialoge
- ``datapools_sidebar_events.js`` – Sidebar-Events
- ``templates/`` – Alle Sub-Templates

Cluster Monitor (``cluster_monitor/``)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Überwachung der Remote-Agenten: Status, Auslastung, Logs.

Backlog (``backlog/``)
~~~~~~~~~~~~~~~~~~~~~~~

Anforderungen und Testkriterien pro Projekt mit SLA-Zuordnung und
Kanban-Board.

Kalender (``calendar/``)
~~~~~~~~~~~~~~~~~~~~~~~~~

Ressourcen- und SUT-Reservierungen für geplante Lasttests.

Activity Bar (``activity_bar/``)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Die linke Schnellstartleiste mit allen Arbeitsbereichen. Icons sind in
vier Gruppen unterteilt (Arbeiten, Test-Betrieb, Verwaltung, System).

App Header (``header/``)
~~~~~~~~~~~~~~~~~~~~~~~~~

Oberer Header mit Command Center, Navigation, Theme-Umschalter und
Hilfe. Toast-Meldungen erscheinen hier.

Status Bar (``status_bar/``)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Untere Leiste mit Verbindungsstatus und Versionsinfo.

Weitere Komponenten
~~~~~~~~~~~~~~~~~~~

- ``auth/`` – Anmelde- und Registrierungsdialog
- ``git/`` – Git-Integration (Sidebar mit Commit-Log)
- ``planning/`` – Test-Planungs-Assistent (``planning_view.js`` mit 4 ES-Modul-Mixins:
  ``planning_events_mixin.js``, ``planning_preview_mixin.js``,
  ``planning_data_mixin.js``, ``planning_review_mixin.js``)
- ``recorder/`` – Browser-Aufzeichnung
- ``search/`` – Projektweite Suche
- ``settings/`` – Globale Einstellungen (``settings_view.js`` mit 4 ES-Modul-Mixins:
  ``settings_shell_mixin.js``, ``settings_account_mixin.js``,
  ``settings_llm_har_mixin.js``, ``settings_correlation_rules_mixin.js``)
- ``stand/`` – Teststands-Verwaltung
- ``wizard/`` – Recording → Flow Wizard (``recording_flow_wizard.js`` mit 6 ES-Modul-Mixins:
  ``wizard_har_pipeline_mixin.js``, ``wizard_diff_extraction_mixin.js``,
  ``wizard_ai_correlation_mixin.js``, ``wizard_recording_step_mixin.js``,
  ``wizard_replay_step_mixin.js``, ``wizard_output_mixin.js``)

Backend-Domänenpakete (Fassaden-Architektur)
--------------------------------------------

Große Backend-Domänen sind in kohäsive Python-Pakete zerlegt und werden nach
außen über dünne, abwärtskompatible Fassaden (< 65 LOC) exponiert. Externe
Routen, Import-Pfade und Schnittstellenverträge bleiben dadurch stabil.

.. list-table::
   :header-rows: 1
   :widths: 28 24 48

   * - Fassade
     - Domänenpaket
     - Module & Verantwortung
   * - ``src/backend/api/project_router.py``
     - ``src/backend/api/project_routes/``
     - ``crud_router.py`` (Projekt-/Ordner-CRUD & Papierkorb),
       ``scripts_router.py`` (Skript-CRUD & Bulk-Delete),
       ``scripts_saveas_router.py`` (Save As inkl. HAR-Rezept),
       ``tools_router.py`` (HAR-Konvertierung & Explorer-Tools),
       ``search_router.py`` & ``search_service.py`` (projektweite Suche),
       ``helpers.py`` (Pfadsicherheit, Ownership- & Companion-Helfer)
   * - ``src/backend/services/testdata_service.py``
       (``TestdataService``)
     - ``src/backend/services/testdata/``
     - ``redis_instances.py`` (Master/Prod-Redis & URL-Maskierung),
       ``pool_service.py`` (Pool-CRUD),
       ``recipe_service.py`` (Rezepte & Rebuild),
       ``column_grid_service.py`` (Spalten & Grid-Paging),
       ``csv_transfer_service.py`` (CSV-Import/Export & Backup),
       ``sql_query_service.py`` (DB-Verbindungen, Read-only SQL-Vorschau/-Import),
       ``replication_feed_service.py`` (Prod-Replikation & VU-Feed),
       ``lua_date_service.py`` (Lua-Bibliothek & Datumsformate),
       ``connection_security.py`` (Passwort-Maskierung & Metadaten-Sanitizing)
   * - ``src/backend/services/git_workspace_service.py``
       (``GitWorkspaceService``)
     - ``src/backend/services/git_workspace/``
     - ``git_utils.py`` (Git-Aufrufe, ``resolve_contained_path``, ``validate_safe_segment``, Hashing),
       ``trash.py`` (reversibler ``.trash/``-Papierkorb),
       ``lifecycle.py`` (Workspace-Init, Buckets, Git-Status),
       ``manifest_bridge.py`` (Datei-Persistenz & ``workspace.json``),
       ``file_ops.py`` (Umbenennen, Verschieben & Begleitdateien),
       ``sync.py`` (bidirektionale Disk-/PostgreSQL-Synchronisation)
   * - ``src/backend/services/scenario_generation_service.py``
       (``ScenarioGenerationService``)
     - ``src/backend/services/scenario_generation/``
     - ``orchestrator.py`` (LLM-Orchestrierung & Dokumenten-Aufbereitung),
       ``openapi_parser.py`` (OpenAPI-Extraktion),
       ``flow_ir_builder.py`` (Flow-IR-Generierung),
       ``prompt_parser.py`` (Prompt- & JSON-Schema-Parsing)

Observability-Stack (InfluxDB + Loki + Grafana)
-----------------------------------------------

Für die durchgängige Korrelation von Lasttest-Metriken und Anwendungs-Logs
bündelt ``docker-compose.yml`` drei abgestimmte Observability-Dienste:

.. list-table::
   :header-rows: 1
   :widths: 24 14 62

   * - Dienst (Container)
     - Port
     - Konfiguration & Aufgabe
   * - ``luprunner-influxdb``
     - ``:8086``
     - InfluxDB 2.7 (Org ``luprunner``, Bucket ``k6_metrics``) für
       Zeitreihen-Metriken aus k6-/JMeter-Läufen
   * - ``luprunner-loki``
     - ``:3100``
     - Grafana Loki 3.1 mit TSDB-Schema ``v13`` und 10 Tagen Retention
       (``240h``, ``docker/loki/loki-config.yml``) für strukturierte JSON-Logs
   * - ``luprunner-grafana``
     - ``:3001``
     - Vorprovisioniertes Grafana (``docker/grafana/provisioning/``) mit den
       Datasources ``InfluxDB`` (``luprunner-influxdb``) und ``Loki``
       (``luprunner-loki``) sowie dem Korrelations-Dashboard
       ``luprunner-correlation`` (*luprunner - Loadtest Metrics & Log Correlation*)

Nicht-blockierendes Loki-Log-Shipping (4 Schichten)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Alle vier Laufzeitschichten versenden strukturierte JSON-Logs asynchron und
fail-silent an ``/loki/api/v1/push`` (Low-Cardinality-Labels ``app=luprunner``,
``component``, ``level``, ``env`` sowie ggf. ``agent_id``):

1. **Backend** (``component=backend``) – ``LokiBatchHandler`` in
   ``src/loki_handler.py`` (Python-Standardbibliothek, Queue 2000, Batch 50,
   1 s Flush-Intervall).
2. **Frontend-UI** (``component=frontend``) – Im Web-Modus über
   ``POST /api/v1/system/ui-log`` mit Weitergabe von ``source`` und ``run_id``
   (im Desktop-Modus über Electron-IPC).
3. **Agent & Executoren** (``component=agent`` / ``component=executor``) –
   Run-Lifecycle-Events und gedrosselte Fehler-/Warn-/Threshold-Zeilen via
   ``ExecutorLogForwarder`` in ``src/agent/streaming.py`` mit
   ``run_id``-Korrelation und Flood-Schutz (max. 20 Zeilen / 5 s, max. 200
   Zeilen pro Run, max. 512 Zeichen pro Zeile; Ausblendung von
   ``--http-debug``-Dumps).
4. **Electron-Desktop** (``component=desktop`` / ``component=frontend``) –
   Nicht-blockierender HTTP-Batch-Versand in ``electron/log-manager.js``
   (Puffer 500, Batch 50, 1 s Flush-Intervall).

**Steuerung über Umgebungsvariablen:**

- ``LUP_LOKI_URL`` – Basis-URL der Loki-Instanz (Default ``http://127.0.0.1:3100``,
  im Docker-Netz ``http://luprunner-loki:3100``).
- ``LUP_LOKI_DISABLED`` – Deaktiviert das Loki-Shipping bei ``1`` / ``true`` /
  ``yes`` (unter ``pytest`` automatisch deaktiviert, sofern
  ``LUP_LOKI_ENABLE_IN_TESTS`` nicht explizit gesetzt ist).

Styling
-------

Das gesamte Layout läuft über zentrale CSS-Klassen in
``src/frontend/styles/main.css`` und die 12 geordneten Partials unter
``src/frontend/styles/partials/01..12-*.css``. Keine Inline-Styles, keine
Ad-hoc-Formatierung. Siehe auch :doc:`../design-system`.

Kommunikation
-------------

Das Frontend kommuniziert über drei Kanäle:

1. **REST** (``services/api_client.js``) – mit dem Backend
2. **SSE** (``services/agent_client.js``) – für Live-Log-Streams
3. **Electron IPC** – für lokale Aktionen (Git, Shell, lokaler Agent)
