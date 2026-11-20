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

Komponenten mit vielen Sub-Ansichten nutzen **Mixins** (z. B.
``output_panel_runs_mixin.js``), um den Code modular zu halten. Mixins
werden per ``Object.assign(Component.prototype, mixin)`` eingebunden.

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
``src/frontend/styles/main.css``. Keine Inline-Styles, keine Ad-hoc-
Formatierung. Siehe auch :doc:`../design-system`.

**Buttons:** ``btn-primary``, ``btn-secondary``, ``btn-danger``,
``btn-warning``, ``btn-icon``. Größen: ``btn-sm``, ``btn-md``.

**Badges:** ``badge-indigo``, ``badge-emerald``, ``badge-rose``,
``badge-amber``, ``badge-slate``.

**Farbschema:** Dark-/Light-Mode über CSS-Variablen (``--vscode-bg``,
``--vscode-sidebar``, ``--vscode-panel-bg``, ``--vscode-border``).

Kommunikation
-------------

Das Frontend kommuniziert über drei Kanäle:

1. **REST** (``services/api_client.js``) – mit dem Backend
2. **SSE** (``services/agent_client.js``) – für Live-Log-Streams
3. **Electron IPC** – für lokale Aktionen (Git, Shell, lokaler Agent)

Routing
-------

Die Ansichts-Navigation wird in ``app_view_routing.js`` verwaltet. Jeder
Arbeitsbereich hat eine eindeutige ID (z. B. ``explorer``, ``flow``,
``controller``). Die Aktivitätsleiste löst den Wechsel aus.

**Navigation History:** Über die Pfeile im Header (oder
``Alt+Links``/``Alt+Rechts``) kannst du zwischen zuletzt besuchten
Ansichten navigieren.
