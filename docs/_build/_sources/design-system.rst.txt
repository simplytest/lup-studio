Design-System
=============

luprunner folgt einem zentralen Design-System mit ``src/frontend/styles/main.css``
als Einstiegspunkt und 12 in strikter Kaskaden-Reihenfolge geladenen Partials
unter ``src/frontend/styles/partials/``. Alle Styling-Entscheidungen werden dort
getroffen – es gibt keine Inline-Styles und keine Ad-hoc-Formatierung in
Templates oder Controllern.

Grundsätze
----------

#. **Zentrales, modularisiertes CSS** – Alle Styles liegen in ``main.css`` bzw.
   den zugehörigen Partials unter ``src/frontend/styles/partials/``. Keine
   Inline-Styles (``style="..."``), keine Ad-hoc-Farben in Templates.
#. **Keine neuen Utility-Klassen** – Statt neue Farb-/Hintergrund-Klassen
   zu erfinden, bestehende Klassen wiederverwenden (z. B.
   ``tone-primary-bg``, ``badge-emerald``).
#. **Dark-/Light-Mode** – Alle Farben als CSS-Variablen, sodass der
   Theme-Umschalter in allen Komponenten greift.
#. **Minimalismus** – "Weniger ist mehr". Kerninformationen müssen sofort
   ins Auge springen.
#. **Barrierefreiheit** – Hohe Kontraste bei Text, Icons und Badges.

CSS-Modulstruktur (``styles/partials/``)
----------------------------------------

``src/frontend/styles/main.css`` lädt 12 nummerierte Partials per relativem
``@import url("./partials/...")`` in verbindlicher Kaskaden-Reihenfolge. Die
Struktur funktioniert identisch über FastAPI-Static-Serving und das
Electron-``app://``-Protokoll.

.. list-table::
   :header-rows: 1
   :widths: 35 65

   * - Partial
     - Verantwortung
   * - ``01-tokens.css``
     - Theme-Tokens und CSS-Variablen (Dark- & Light-Mode)
   * - ``02-base-components.css``
     - Basis-Typografie, Reset und wiederverwendbare Grundkomponenten
   * - ``03-app-chrome.css``
     - Workspace- & App-Chrome (Activity Bar, Explorer, Editor, Splitter)
   * - ``04-workbench-wizard.css``
     - Kompakte Workbench- und Wizard-Layouts
   * - ``05-explorer-overlays.css``
     - Explorer-Baum-Elemente, Overlays und Kontextmenüs
   * - ``06-layout-theme-utils.css``
     - App-Layout-Integration (Header, Sidebar, Panel, Statusleiste, Theme-Utils)
   * - ``07-flow-studio-core.css``
     - Flow-Studio-Kernstyles (Splitter, Lanes, Kontraste)
   * - ``08-flow-studio-groups-workbench.css``
     - Optische Canvas-Gruppierung und Node-Workbench-Layouts
   * - ``09-flow-studio-popovers-notes.css``
     - Kompakte Squircle-Nodes, Popovers und Sticky Notes
   * - ``10-stand-and-workbench.css``
     - Stände- & Team-Ansicht sowie dedizierte Workbench-Klassen
   * - ``11-wizard-ai-and-planning.css``
     - Wizard-KI-Begleiter und Test-Planungs-Assistent
   * - ``12-flow-overrides-and-utilities.css``
     - Flow-Studio-Lesbarkeits-Overrides und abschließende Hilfsklassen

Layout
------

Die App folgt der 4-Bereiche-Architektur:

::

   +-------------------------------------------------------------------+
   |  APP HEADER (aktive Bereichsfarbe)                               |
   +----+--------------------------------------------------------------+
   | A  |  SIDEBAR (links)   |  EDITOR (mitte)  | INSPECTOR (rechts) |
   | K  |  neutral, dunkler  |  neutral         |  neutral, dunkler  |
   | T  |  als Inhalt        |                  |  als Inhalt        |
   | I  +--------------------------------------------------------------+
   | V  |  OUTPUT PANEL (unten) – neutral, dunkler als Inhalt        |
   | I  +--------------------------------------------------------------+
   | T  |  STATUS BAR (unten)                                         |
   +----+--------------------------------------------------------------+

- Der **App-Header** übernimmt ausschließlich die Hintergrundfarbe des
  aktiven Arbeitsbereichs (pastellfarben).
- Alle **anderen Header** (Sidebar, Editor, Inspector, Output) bleiben
  farblich neutral, sind aber immer etwas dunkler als ihr Inhalt.

Splitter
~~~~~~~~

- Alle Teilbereiche sind per **Drag-&-Drop-Splitter** anpassbar.
- Links, rechts und unten sind jederzeit **ein-/ausklappbar**.
- Zweiter Klick auf die aktive Schnelltaste toggle-t die linke Sidebar.

Buttons
-------

.. list-table::
   :header-rows: 1
   :widths: 20 80

   * - Klasse
     - Zweck
   * - ``btn``
     - Basisklasse für alle Buttons
   * - ``btn-primary``
     - Speichern, Generieren, Ausführen
   * - ``btn-secondary``
     - Abbrechen, Filter
   * - ``btn-danger``
     - Löschen, Not-Aus, Run abbrechen
   * - ``btn-warning``
     - Warnungen
   * - ``btn-icon``
     - Icon-only Buttons (mit ``aria-label`` / ``title``)
   * - ``btn-sm`` / ``btn-md``
     - Größen

→ Alle Aktionsbuttons verwenden ``btn``; keine klassen wie
``btn-open-har``, ``btn-import-js``, ``btn-save``. Icons/Beschriftungen
ändern die Klasse nicht.

Badges
------

.. list-table::
   :header-rows: 1
   :widths: 20 80

   * - Klasse
     - Zweck
   * - ``badge-indigo``
     - Info, Zähler, GET, Token
   * - ``badge-emerald``
     - Erfolg, 2xx, POST
   * - ``badge-rose``
     - Fehler, 4xx/5xx, DELETE, Tracker
   * - ``badge-amber``
     - Warnung, 3xx, PUT, Cookies
   * - ``badge-slate``
     - neutral, Gruppenanzahl, Dateitypen

Tabs
----

.. list-table::
   :header-rows: 1

   * - Klasse
     - Verwendung
   * - ``editor-tab``
     - Skript-Tabs im Editor
   * - ``panel-tab-btn``
     - Output-Panel-Haupt-Tabs
   * - ``vu-subtab-btn``
     - Protokoll/Performance/Konsole
   * - ``har-view-tab-btn``
     - HAR Studio Tabs
   * - ``flow-tab-btn``
     - Flow Studio Tabs

Tab-Steuerungen nutzen ``tab``, nicht zusätzlich ``btn``. Der aktive
Zustand wird **immer** über ``.active`` ausgedrückt.

Tabellen
--------

- ``vu-metric-table`` – Metrik-Tabellen
- ``vu-table-header`` – Kopfzeile (hell im Light, dunkel im Dark)
- ``vu-table-row`` – Zeile mit Hover-Effekt
- ``vu-cell-duration`` / ``vu-col-avg`` – Zellen mit starkem Kontrast
- ``vu-bar-track`` – Balken-Track für Fortschrittsanzeigen

Weitere Pflichtklassen
-----------------------

- **Felder** → ``field``
- **Gerahmte Inhaltsbereiche** → ``panel``
- **Zustände** – ausschließlich ``is-active``, ``is-disabled``,
  ``is-success``, ``is-warning``, ``is-error``
- **JS-Verhalten** – über IDs und ``data-*``-Attribute, nie über
  Styling-Klassen

Farbschema (CSS-Variablen)
--------------------------

.. list-table::
   :header-rows: 1
   :widths: 35 65

   * - Variable
     - Bedeutung
   * - ``--vscode-bg``
     - Arbeitsbereich-Hintergrund
   * - ``--vscode-sidebar``
     - Explorer-Hintergrund
   * - ``--vscode-panel-bg``
     - Output-Panel-Hintergrund
   * - ``--vscode-border``
     - Trennlinien
   * - ``--vscode-activitybar``
     - Aktivitätsleiste
   * - ``--text-main``
     - Haupttext
   * - ``--text-muted``
     - Sekundärer Text

Zustands-Farben (Tones)
~~~~~~~~~~~~~~~~~~~~~~~~

- ``tone-primary`` – Hauptaktion / Fokus
- ``tone-success`` – Erfolg / Bestätigung
- ``tone-warning`` – Warnung
- ``tone-danger`` – Fehler / Gefahr
- ``tone-info`` – Information
- ``tone-neutral`` – Neutral

Jeder Tone hat Varianten für Hintergrund (``-bg``), Vordergrund (``-fg``),
Rand (``-bd``) und solid (``-solid``).

Workflow-Regeln
---------------

#. Vor dem Hinzufügen einer CSS-Klasse zuerst ``src/frontend/styles/partials/``
   nach einer passenden bestehenden Komponente durchsuchen und diese
   wiederverwenden. Neue Styles ausschließlich im fachlich passenden Partial
   ergänzen, ohne die Kaskaden-Reihenfolge in ``main.css`` zu brechen.
#. Keine aktions-, view- oder dateityp-spezifischen CSS-Klassen anlegen;
   Unterschiede über Inhalt, Attribute und gemeinsamen Zustand ausdrücken.
#. Eine gemeinsame Komponente nur dann erweitern, wenn sich Layout oder
   Interaktion tatsächlich unterscheidet.
#. Hilfe-Icons ``(?)`` direkt bei der Bezeichnung/dem Titel – nicht in
   Aktions-Button-Reihen.
#. Header-Buttons ohne Text (nur Icons mit Tooltip/``title``), sofern
   nicht anders gefordert.
