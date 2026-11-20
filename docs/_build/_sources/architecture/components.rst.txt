Komponenten
===========

Diese Seite beschreibt die interne Komponenten-Architektur des Frontends
und die Clean-Code-Trennung, die für alle Komponenten gilt.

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

- ``flow_studio_view.js`` – Haupt-Controller
- ``flow_studio_view.template.js`` – Gesamt-Template
- ``flow_canvas.template.js`` – Canvas mit Phasen (Init/Run/Teardown)
- ``node_workbench.template.js`` – Node-Bearbeitung
- ``flow_studio_dnd_mixin.js`` – Drag-&-Drop
- ``flow_studio_cards_mixin.js`` – Node-Karten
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
- ``har_rule_modal.js`` – Regel-Editor
- ``har_inspector.js`` – Request-Detail-Inspector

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
- ``recorder/`` – Browser-Aufzeichnung
- ``search/`` – Projektweite Suche
- ``settings/`` – Globale Einstellungen
- ``stand/`` – Teststands-Verwaltung
- ``wizard/`` – Recording → Flow Wizard

Styling
-------

Das gesamte Layout läuft über zentrale CSS-Klassen in
``src/frontend/styles/main.css``. Keine Inline-Styles, keine Ad-hoc-
Formatierung. Siehe auch :doc:`../design-system`.

Kommunikation
-------------

Das Frontend kommuniziert über drei Kanäle:

1. **REST** (``services/api_client.js``) – mit dem Backend
2. **SSE** (``services/agent_client.js``) – für Live-Log-Streams
3. **Electron IPC** – für lokale Aktionen (Git, Shell, lokaler Agent)
