Frontend-Komponenten
====================

Das Frontend folgt einer strikten Clean-Code-Trennung:

- **Templates** (``*.template.js``): Reine Renderfunktionen, liefern
  HTML-Strings, sichern dynamische Werte per ``escapeHtml``. Keine
  DOM-Zugriffe, keine Event-Listener, keine Business-Logik.
- **Controller** (``*.js``): Event-Listener, State, DOM-Selektoren, API-Calls.

Detaillierte Informationen zu den einzelnen Komponenten findest du in
:doc:`../architecture/components`. Diese Seite beschreibt die übergreifenden
Konzepte.

Komponenten-Architektur
-----------------------

Jede Komponente folgt dem gleichen Muster:

1. **Template-Datei** (``<name>.template.js``)
   - Exportiert eine oder mehrere ``render*Template()``-Funktionen
   - Nimmt ein Options-Objekt entgegen
   - Gibt einen HTML-String zurück
   - Nutzt ``escapeHtml`` für alle dynamischen Werte

2. **Controller-Datei** (``<name>.js``)
   - Importiert die Template-Funktion
   - Verwaltet State und Event-Listener
   - Ruft bei Bedarf die API auf
   - Rendert durch Zuweisung an ``container.innerHTML``

Die Striktheit dieser Trennung gilt durchgängig für alle Controller (u. a.
mit dediziertem ``src/frontend/components/har_studio/har_inspector.template.js``
für den HAR-Request-Detail-Inspector). Statische Template-Styles werden als
zentrale CSS-Klassen in ``src/frontend/styles/partials/`` gepflegt, und
dynamische Inhalte in Flow-, SVG-, HAR- und Traffic-Templates konsequent per
``escapeHtml`` gegen XSS und CSS-Breakout abgesichert.

Prototype-Mixin-Architektur (komplexe Views)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Komplexe Ansichten mit vielen Sub-Flows und Interaktionen lagern fachlich
zusammengehörige Methoden in fokussierte native ES-Modul-Mixins aus. Der
Haupt-Controller hält Initialzustand, Lebenszyklus (``open``/``render``) und
bindet die Mixins über ``Object.assign(ViewClass.prototype, ...)`` ein. Alle
öffentlichen Klassen-APIs, DOM-IDs und Templates bleiben dabei unverändert.

.. list-table::
   :header-rows: 1
   :widths: 22 25 53

   * - Ansicht
     - Haupt-Controller
     - Eingebundene ES-Modul-Mixins
   * - **Flow Studio**
     - ``flow_studio/flow_studio_view.js``
     - ``flow_studio_cards_mixin.js``, ``flow_studio_dnd_mixin.js``,
       ``flow_studio_demo_mixin.js``, ``flow_studio_canvas_mixin.js``,
       ``flow_studio_cards_events_mixin.js``, ``flow_studio_satellites_mixin.js``,
       ``flow_studio_toolbar_mixin.js``, ``flow_studio_actions_mixin.js``,
       ``flow_studio_workbench_mixin.js``, ``flow_studio_menus_mixin.js``
   * - **Recording → Flow Wizard**
     - ``wizard/recording_flow_wizard.js``
     - ``wizard_har_pipeline_mixin.js``, ``wizard_diff_extraction_mixin.js``,
       ``wizard_ai_correlation_mixin.js``, ``wizard_recording_step_mixin.js``,
       ``wizard_replay_step_mixin.js``, ``wizard_output_mixin.js``
   * - **Settings**
     - ``settings/settings_view.js``
     - ``settings_shell_mixin.js``, ``settings_account_mixin.js``,
       ``settings_llm_har_mixin.js``, ``settings_correlation_rules_mixin.js``
   * - **Planning Assistant**
     - ``planning/planning_view.js``
     - ``planning_events_mixin.js``, ``planning_preview_mixin.js``,
       ``planning_data_mixin.js``, ``planning_review_mixin.js``

Auch ``editor/`` und ``output_panel/`` nutzen dasselbe Mixin-Muster
(z. B. ``output_panel_runs_mixin.js``).

Wichtige Services
-----------------

- ``services/api_client.js`` – REST-Client für das Backend
- ``services/agent_client.js`` – SSE-Client für Live-Logs
- ``services/log_service.js`` – Zentraler Log-Service
- ``services/theme_service.js`` – Dark/Light-Theme-Umschaltung
- ``services/navigation_history_service.js`` – Zurück/Vorwärts-Navigation
- ``services/script_validation.js`` – Skript-Validierung
- ``services/terminal_client.js`` – Terminal-IPC

Styling
-------

Das gesamte Layout läuft über zentrale CSS-Klassen in
``src/frontend/styles/main.css`` und den 12 kaskadierten Partials unter
``src/frontend/styles/partials/01..12-*.css``. Keine Inline-Styles, keine
Ad-hoc-Formatierung. Siehe auch :doc:`../design-system`.

**Buttons:** ``btn-primary``, ``btn-secondary``, ``btn-danger``,
``btn-warning``, ``btn-icon``. Größen: ``btn-sm``, ``btn-md``.

**Badges:** ``badge-indigo``, ``badge-emerald``, ``badge-rose``,
``badge-amber``, ``badge-slate``.

**Farbschema:** Dark-/Light-Mode über CSS-Variablen (``--vscode-bg``,
``--vscode-sidebar``, ``--vscode-panel-bg``, ``--vscode-border``).

Kommunikation
-------------

Das Frontend kommuniziert über drei Kanäle:

1. **REST** (``services/api_client.js``) – mit dem Backend (inkl. automatischem
   JWT-``Authorization``-Header über ``apiFetch``)
2. **SSE** (``services/agent_client.js``) – für Live-Log-Streams
3. **Electron IPC** – für lokale Aktionen (Git, Shell, lokaler Agent)

.. note::

   Sämtliche Studio-TDM-Anfragen (inkl. ``datapools/``) laufen über
   ``apiFetch`` in ``src/frontend/services/api_client.js``. Auch Dateidownloads
   für den CSV-Export (``/api/v1/tdm/pools/{id}/export/csv``) und das
   Voll-Backup (``/api/v1/tdm/backup/full``) erfolgen als authentifizierte
   Blob-Downloads über ``apiFetch`` (siehe
   ``src/frontend/components/datapools/datapools_data_actions.js``).

Routing
-------

Die Ansichts-Navigation wird in ``app_view_routing.js`` verwaltet. Jeder
Arbeitsbereich hat eine eindeutige ID (z. B. ``explorer``, ``flow``,
``controller``). Die Aktivitätsleiste löst den Wechsel aus.

**Navigation History:** Über die Pfeile im Header (oder
``Alt+Links``/``Alt+Rechts``) kannst du zwischen zuletzt besuchten
Ansichten navigieren.
