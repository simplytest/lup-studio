Benutzeranleitung
=================

Diese Anleitung führt dich ausführlich durch alle Arbeitsbereiche und
Arbeitsabläufe in luprunner Studio. Sie ist sowohl für Einsteiger als auch
für erfahrene Nutzer gedacht.

Anmeldung
---------

Beim Start von luprunner Studio meldest du dich mit deinem Benutzerkonto am
Team-Server an oder registrierst einen neuen Zugang.

.. figure:: ../../assets/images/login-screen.png
   :alt: Anmeldebildschirm von luprunner Studio im Light Mode
   :width: 100%

   Anmeldebildschirm von luprunner Studio für Login und Kontoregistrierung.

Überblick über die Oberfläche
-----------------------------

luprunner Studio folgt einer 4-Bereiche-Architektur im VS-Code-Stil. Jeder
Bereich hat eine klar definierte Aufgabe:

.. mermaid::

   flowchart TB
      Header["APP HEADER (Navigation, Command Center, Theme, Hilfe)"]
      subgraph Workspace["Arbeitsbereich"]
         direction LR
         Act["Aktivitätsleiste (ganz links)"]
         Side["Sidebar (links: Explorer, Suche, Pools)"]
         Ed["Arbeitsbereich (Mitte: Editor, Flow-Canvas, Wizard)"]
         Insp["Inspector (rechts, optional: Details & Snippets)"]
         Act --> Side --> Ed --> Insp
      end
      Out["OUTPUT PANEL (unten: 1-VU Output, Logs, Verlauf, Läufe, Cluster, Terminal)"]
      Stat["STATUS BAR (unten: Verbindung, Branch, Engine, Version)"]
      Header --> Workspace --> Out --> Stat

**Aktivitätsleiste (ganz links):** Die Schnelltasten wechseln zwischen den
Arbeitsbereichen. Ein zweiter Klick auf die aktive Taste blendet die linke
Sidebar ein oder aus. Badges auf den Icons zeigen z. B. die Anzahl laufender
Agenten oder offener Tasks an.

**App-Header (ganz oben):** Enthält das App-Logo, die zentrale
Command-Center-Leiste (Suche & Befehlspalette), Navigationspfeile (Zurück /
Vorwärts), den Theme-Umschalter und die Hilfe.

**Sidebar (links):** Zeigt je nach Arbeitsbereich einen Baum oder eine
Liste an (z. B. Projekt-Explorer, Szenarien, Datenpools). Die Breite ist
per Drag am rechten Rand anpassbar.

**Arbeitsbereich (Mitte):** Der Haupt-Editor – je nach Bereich Code-Editor,
Flow-Canvas, HAR-Übersicht oder Szenario-Konfiguration.

**Inspector (rechts, optional):** Zeigt Detail-Eigenschaften der aktuell
ausgewählten Datei, des Nodes oder der Ressource. Standardmäßig
eingeklappt, um Platz zu sparen.

**Output-Panel (unten):** Tabs für Logs, Run-Historie, Traffic und
Agenten-Status. Ein- und ausklappbar.

**Statusleiste (ganz unten):** Zeigt Verbindungsstatus zum Backend,
Engine-Typ und Version.

Die Aktivitätsleiste und ihre Arbeitsbereiche
---------------------------------------------

Die Aktivitätsleiste ist in vier Gruppen unterteilt:

.. list-table::
   :header-rows: 1
   :widths: 8 12 20 60

   * - Icon
     - Bereich
     - Gruppe
     - Zweck
   * - 📁
     - Projekt-Explorer
     - Arbeiten
     - Projekte, Skripte, Flows, Recordings, HARs verwalten
   * - 🔍
     - Suche
     - Arbeiten
     - Projektweite Volltextsuche in Skripten und Flows
   * - 🗂️
     - Stände & Team
     - Arbeiten
     - Teststände, Referenzstände & Team-Arbeitskopien
   * - ✅
     - Backlog
     - Arbeiten
     - Anforderungen, Tasks & SLA-Kriterien (pro Projekt)
   * - 📋
     - Planung & Anforderungen
     - Arbeiten
     - Testplan-Assistent: Anforderungsdokumente analysieren & Vorschläge erzeugen
   * - 📅
     - Kalender
     - Test-Betrieb
     - Ressourcen- & SUT-Reservierungen
   * - 🎯
     - Controller
     - Test-Betrieb
     - Lasttest-Szenarien konfigurieren & ausführen
   * - 🛡️
     - SLAs
     - Verwaltung
     - Globale SLA-Klassen & Testziele
   * - 🗄️
     - Testdaten
     - Verwaltung
     - Datenpools (Redis), CSV, SQL, Lua
   * - 🖥️
     - Agenten
     - Verwaltung
     - Cluster & Remote-Agenten verwalten
   * - 🗑️
     - Papierkorb
     - System
     - Gelöschte Workspace-Elemente wiederherstellen oder endgültig löschen
   * - ⚙️
     - Einstellungen
     - System
     - Globale Einstellungen & Profil

**Tipp:** Zweiter Klick auf die aktive Schnelltaste blendet die linke
Sidebar ein/aus. So gewinnst du bei Bedarf mehr Breite für den Editor.

Der App-Header
--------------

Der Header oben enthält folgende Elemente (von links nach rechts):

1. **App-Logo & Name** – "LuP Studio" mit DEV-Badge.
2. **Navigationspfeile** – Zurück (Alt+Links / ⌘[) und Vorwärts
   (Alt+Rechts / ⌘]) durch die Ansichtshistorie.
3. **Command Center** – Die zentrale Leiste in der Mitte. Ein Klick (oder
   ``⌘P`` / ``Strg+P``) öffnet die Befehlspalette. Dort kannst du nach
   Ansichten, Befehlen und Dateien suchen. Gib ``:`` ein, um nach
   Kategorien zu filtern.
4. **Theme-Umschalter** – Wechselt zwischen Dunkel und Hell.
5. **Hilfe** – Öffnet die Übersicht der Tastenkürzel.

Der Header übernimmt die Hintergrundfarbe des aktiven Arbeitsbereichs.
Toast-Meldungen (z. B. "Skript gespeichert") erscheinen mittig im Header
und verschwinden automatisch; ein Klick darauf öffnet das Log-Panel.

Projekt-Explorer
----------------

Der Projekt-Explorer ist der zentrale Einstiegspunkt. Hier verwaltest du
Projekte, Skripte, Ordner und Aufzeichnungen.

.. figure:: ../../assets/images/studio-shell-explorer.png
   :alt: luprunner Studio mit geöffnetem Projekt-Explorer im Light Mode
   :width: 100%

   Studio-Oberfläche mit Aktivitätsleiste, Projekt-Explorer, Editor und Output-Panel.

Projekte anlegen und wechseln
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

1. Klicke oben in der Explorer-Toolbar auf das **+ Ordner-Icon**, um ein
   neues Projekt anzulegen.
2. Vergib einen Namen und wähle die Engine (k6 oder JMeter).
3. Zum Wechseln zwischen Projekten nutze den Projekt-Selektor oben in der
   Sidebar.

Die Toolbar des Explorers
~~~~~~~~~~~~~~~~~~~~~~~~~

.. list-table::
   :header-rows: 1

   * - Icon
     - Aktion
     - Beschreibung
   * - ➕
     - Neues Projekt
     - Projekt anlegen (k6 oder JMeter)
   * - 📄
     - Objekt hinzufügen
     - Skript, HAR-Import, Aufzeichnung, Ordner, Recording→Flow-Wizard
   * - 💾
     - Speichern
     - Aktives Skript speichern (``⌘S``)
   * - 🔄
     - Synchronisieren
     - Dateibaum mit der Festplatte abgleichen
   * - 🎯
     - Follow in Tree
     - Aktive Datei automatisch im Baum markieren
   * - ◧
     - Eigenschaften
     - Datei-Eigenschaften im rechten Inspector anzeigen
   * - ⋮
     - Mehr
     - Weitere Projekt-Aktionen

Objekte hinzufügen
~~~~~~~~~~~~~~~~~~

Über das **+ Objekt hinzufügen**-Menü kannst du folgende Elemente anlegen:

- **Neues Skript** – Leeres k6- oder JMeter-Grundgerüst.
- **Skript importieren** – Bestehende ``.js``/``.ts`` (k6) oder ``.jmx``
  (JMeter) Datei importieren.
- **Aus HAR-Datei importieren** – Eine ``.har``-Datei laden und direkt in
  ein Skript umwandeln.
- **Browser-Aufzeichnung** – Startet den integrierten Recorder.
- **Recording → Flow Wizard** – 6-stufiger Assistent, der eine Aufzeichnung
  in einen visuellen Flow umwandelt.
- **Neuer Ordner** – Strukturiert Skripte in Ordnern.

Datei-Aktionen (Kontextmenü)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Rechtsklick auf eine Datei oder einen Ordner öffnet ein Kontextmenü mit:

- **Öffnen** – Im Editor öffnen.
- **Umbenennen** – Datei umbenennen.
- **Duplizieren / Speichern unter** – Kopie anlegen. Bei HAR-generierten
  Skripten wird das Kochrezept (``har_recipe``) vollständig mitkopiert,
  sodass du es im HAR Studio weiter bearbeiten kannst.
- **Löschen** – Datei entfernen (öffnet einen Bestätigungsdialog).
- **Im Flow Studio öffnen** – Skript als Flow laden (sofern kompatibel).
- **Im HAR Studio öffnen** – Zugehörige HAR bearbeiten.

Der Editor
----------

Der Editor unterstützt k6 (JavaScript/TypeScript) und JMeter (JMX).

Features:

- **Syntax-Highlighting** – Für k6- und JMeter-Dateien.
- **Snippets** – Vordefinierte Code-Bausteine (HTTP-Request, Check,
  Gruppe, etc.) über das Snippets-Panel rechts.
- **TDM-Integration** – Direkter Zugriff auf Testdaten-Pools aus dem Editor
  (Code-Snippets für den Pool-Zugriff einfügen).
- **JMeter-Baumansicht** – Für ``.jmx``-Dateien gibt es eine visuelle
  Baumansicht (TestPlan, Thread-Gruppen, HTTP-Sampler, Extraktoren,
  Assertions) mit direkter Komponenten-Palette neben dem XML-Code.

.. figure:: ../../assets/images/jmx-editor-tree.png
   :alt: Visueller JMeter JMX-Editor mit Testplan-Baum, Thread-Eigenschaften und Komponenten-Palette
   :width: 100%

   Visueller JMeter JMX-Editor mit Testplan-Baum links, Eigenschaften-Editor in der Mitte und JMeter-Komponenten-Palette rechts.

Request-Werkbank
----------------

Die **Request-Werkbank** bietet eine dreispaltige Oberfläche für
Request-Sammlungen (vergleichbar mit Postman) – direkt im Studio und ohne
separate Anwendung. Öffne eine Request-Sammlung aus dem Projekt-Explorer, um
Anfragen zu testen, Variablen zu teilen und daraus Flows abzuleiten.

.. figure:: ../../assets/images/request-workbench.png
   :alt: Request-Werkbank mit Sammlung, Request-Editor und Antwortvorschau
   :width: 100%

   Request-Werkbank mit Sammlungsliste links, Request-Editor in der Mitte und Antwortvorschau rechts.

- **Sammlung (links):** Listet alle Requests der Sammlung. Über das
  Stapel-Symbol legst du Requests auf den **Stapel** oder nimmst sie wieder
  herunter; Statuspunkte zeigen das Ergebnis des letzten Laufs.
- **Request (Mitte):** Bearbeitet Methode, URL, Header, Query-Parameter,
  Body und Testdaten-Verknüpfung. Mit **Ausführen** sendest du den Request
  einmalig zur Prüfung.
- **Antwort & Vorschau (rechts):** Zeigt HTTP-Statuscode, Laufzeit in ms,
  Antwort-Header und Body. Per Rechtsklick auf Antwortwerte lassen sich
  Tokens direkt als ``Authorization``-Header oder als Variable sichern.
- **Freigaben:** Über **Freigaben** definierst du sammlungsweite Header,
  Cookies, Query-Parameter und Variablen und übernimmst sie gezielt in
  einzelne oder alle Requests.
- **Flow aus Stapel:** Sobald mindestens ein Request auf dem Stapel liegt,
  erzeugt **Flow aus Stapel** daraus eine ``.flow.json``-Datei für das Flow
  Studio.

Papierkorb
----------

Der **Papierkorb** in der Aktivitätsleiste (Gruppe *System*) sammelt
gelöschte Workspace-Elemente (Flows, Requests, Skripte, Assets) sowie in den
Papierkorb verschobene Workspaces.

- **Wiederherstellen:** Einzelne gelöschte Dateien oder Workspaces lassen
  sich mit einem Klick an ihrem ursprünglichen Ort wiederherstellen.
- **Endgültig löschen:** Entfernt ausgewählte Elemente oder den gesamten
  Workspace-Papierkorb dauerhaft von der Festplatte.

Flow Studio
-----------

Das Flow Studio erlaubt es, Lasttests visuell als Flussdiagramm zu
modellieren und anschließend nach k6 oder JMeter zu kompilieren.
Eine eigene Schnelltaste in der Aktivitätsleiste gibt es nicht mehr. Öffne
einen Flow im Projekt-Explorer über **Öffnen** oder **Im Flow Studio öffnen**;
dadurch bleibt der visuelle Editor erreichbar.

Aufbau
~~~~~~

.. mermaid::

   flowchart LR
      Palette["Toolbox / Palette (links: Knoten & Plugins)"]
      Canvas["Canvas (Mitte: Init / Run / Teardown & Nodes)"]
      Workbench["Node-Workbench / Inspector (rechts: Input, Request, Response)"]
      Palette --> Canvas --> Workbench

- **Palette (links):** Alle verfügbaren Node-Typen, gruppiert nach
  Kategorien (HTTP & Protokolle, Prüfungen, Testdaten, Timing, etc.).
  Oben ein Suchfeld zum Filtern.
- **Canvas (Mitte):** Hier baust du deinen Flow. Nodes werden per
  Drag-and-Drop aus der Palette gezogen und über ihre Ports verbunden.
- **Inspector (rechts):** Konfiguriert den ausgewählten Node (URL,
  Methode, Header, etc.).

.. figure:: ../../assets/images/flow-editor-canvas.png
   :alt: Flow Studio mit Node-Palette, Canvas und Phasen-Tabs
   :width: 100%

   Flow Studio mit Node-Palette links, visuellem Flow-Canvas in der Mitte und Phasen-Tabs (Init, Run, Teardown).

Die drei Phasen eines Flows
~~~~~~~~~~~~~~~~~~~~~~~~~~~

Jeder Flow hat drei Phasen, die als Tabs oben im Canvas dargestellt werden:

1. **Init** – Wird einmal pro VU vor dem Test vorbereitet (Setup).
2. **Run** – Der Hauptablauf, der iterativ ausgeführt wird.
3. **Teardown** – Aufräumarbeiten nach dem Test.

Arbeitsablauf im Flow Studio
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

1. **Node aus der Palette ziehen** – Ziehe z. B. einen "HTTP Request" auf
   das Canvas.
2. **Node konfigurieren** – Klicke den Node an und bearbeite seine
   Eigenschaften im Inspector (URL, Methode, Header, Body).
3. **Nodes verbinden** – Ziehe von einem Ausgangs-Port (rechts) zum
   Eingangs-Port (links) des nächsten Nodes.
4. **SLA-Klasse zuweisen** – Im Inspector kannst du einem HTTP-Request
   oder einer Transaktion eine SLA-Klasse zuweisen (siehe SLAs).
5. **Validierung** – Das Studio prüft den Flow kontinuierlich auf Fehler
   (z. B. nicht verbundene Nodes, fehlende Pflichtfelder). Fehler und
   Warnungen werden als Badge in der Toolbar angezeigt.
6. **Kompilieren** – Wechsle auf den Tab **k6 Code** oder **JMeter (JMX)**,
   um den generierten Code zu sehen. Mit **Speichern** wird der Flow als
   Skript im Workspace abgelegt.

.. figure:: ../../assets/images/flow-request-node-detail.png
   :alt: Detailkonfiguration eines HTTP-Request-Nodes im Flow Studio
   :width: 100%

   Detailkonfiguration eines HTTP-Request-Nodes im Inspector rechts (URL, Methode, Header, SLA-Klasse).

Wichtige Node-Typen
~~~~~~~~~~~~~~~~~~~

.. list-table::
   :header-rows: 1

   * - Kategorie
     - Node-Typ
     - Beschreibung
   * - HTTP & Protokolle
     - HTTP Request
     - Eine HTTP-Anfrage (GET, POST, PUT, DELETE, ...)
   * - HTTP & Protokolle
     - Custom Header
     - Setzt einen Header für nachfolgende Requests
   * - Ablauf
     - Transaktion
     - Gruppiert Requests für gemessene Blöcke
   * - Ablauf
     - If / Else
     - Bedingte Verzweigung
   * - Ablauf
     - For / While
     - Schleifen
   * - Ablauf
     - Retry
     - Wiederholt Schritte bei Fehlern
   * - Timing
     - Denkzeit
     - Menschliche Pause (fixed oder random)
   * - Timing
     - Pacing
     - Mindestabstand zwischen Iterationen
   * - Prüfungen
     - Status Check
     - Validiert den HTTP-Statuscode
   * - Prüfungen
     - Response Check
     - Prüft Inhalt der Antwort
   * - Testdaten
     - Testdaten abrufen
     - Lädt Daten aus einem Pool (CSV/Redis)
   * - Testdaten
     - Variable setzen
     - Speichert einen Wert in einer Variable
   * - Werkzeuge
     - Extraktor
     - Extrahiert Werte aus Antworten (Regex/JSONPath)
   * - Code
     - JavaScript
     - Eigenen k6-Code einfügen
   * - Allgemein
     - Notiz
     - Dokumentations-Node ohne Code-Ausgabe

Autokorrelation
~~~~~~~~~~~~~~~

Über die Schaltfläche **Autokorrelation** in der Toolbar kannst du
dynamische Tokens (z. B. Session-IDs, CSRF-Tokens) automatisch erkennen
und korrelieren. Es stehen mehrere Strategien zur Verfügung:

- **Dual-Run** – Vergleicht zwei Aufzeichnungen und findet Unterschiede.
- **LLM** – Nutzt KI, um dynamische Werte zu erkennen.
- **Heuristik** – Regelbasierte Erkennung (z. B. ``token``, ``session``).

.. figure:: ../../assets/images/script-studio-k6-jmeter-autocorrelation.png
   :alt: Generierter k6- und JMeter-Code mit Autokorrelation im Studio
   :width: 100%

   Code-Ansicht für k6 und JMeter (JMX) mit Autokorrelations-Ergebnissen im Studio.

HAR-Import
~~~~~~~~~~

Mit **HAR importieren** kannst du eine aufgezeichnete HAR-Datei direkt in
einen Flow umwandeln. Jeder Request wird zu einem HTTP-Request-Node,
Gruppen werden zu Transaktionen.

HAR Studio & Aufzeichnung
-------------------------

Das HAR Studio dient dazu, aufgezeichnete Browser-Sitzungen zu analysieren,
zu filtern und in k6- oder JMeter-Skripte umzuwandeln.

Aufnahme starten
~~~~~~~~~~~~~~~~~

1. Im Projekt-Explorer auf **+ Objekt hinzufügen** → **Browser-Aufzeichnung**.
2. Ein Browser öffnet sich. Alles, was du tust, wird als HAR aufgezeichnet.
3. Beende die Aufnahme durch Schließen des Browsers oder **Stopp**.
4. Die Aufnahme wird im Projekt gespeichert und kann im HAR Studio geöffnet
   werden.

.. figure:: ../../assets/images/recorder-start.png
   :alt: Startansicht der Browser-Aufzeichnung im Studio
   :width: 100%

   Browser-Aufzeichnung starten, Ziel-URL konfigurieren und Recorder-Steuerung aufrufen.

Recording → Flow Wizard
~~~~~~~~~~~~~~~~~~~~~~~

Über **+ Objekt hinzufügen** → **Recording → Flow Wizard** wandelst du eine
Aufzeichnung schrittweise (6 Stufen: Auswahl, Bereinigung, Event-Replay,
Bearbeitung, Transpilierung, Flow & Korrelation) in einen ausführbaren Flow
um.

.. figure:: ../../assets/images/recording-to-flow-wizard-step1.png
   :alt: Schritt 1 des Recording-to-Flow-Wizards
   :width: 100%

   Schritt 1 des Recording → Flow Wizards zur Auswahl und Vorbereitung einer Aufzeichnung.

Das HAR Studio öffnen
~~~~~~~~~~~~~~~~~~~~~~

- Rechtsklick auf eine ``.har``-Datei → **Im HAR Studio öffnen**, oder
- In der Befehlspalette **"HAR Studio öffnen"** auswählen.

Die vier Tabs des HAR Studios
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

1. **Domains & Filter** – Zeigt alle Domains der Aufzeichnung. Aktiviere /
   deaktiviere Domains, um Requests ein- oder auszuschließen. Filter nach
   Dateityp, Statuscode oder MIME-Typ.
2. **Korrelation & Tokens** – Verwalte Korrelationsregeln. Füge Regeln
   hinzu, um dynamische Werte (Tokens, IDs) automatisch zwischen Requests
   zu verknüpfen.
3. **Schritte & Gruppen** – Gruppiere Requests zu Transaktionen
   (k6-Gruppen). Die Reihenfolge entspricht der Aufzeichnung.
4. **Alle Aufrufe** – Vollständige Liste aller Requests mit Statuscode,
   Dauer und Größe.

Ein Skript generieren
~~~~~~~~~~~~~~~~~~~~~

1. Filtere die gewünschten Requests (Domains aktivieren, Gruppen bilden).
2. Konfiguriere Korrelationsregeln für dynamische Werte.
3. Klicke auf **Skript generieren**.
4. Wähle die Ziel-Engine (k6 oder JMeter) und einen Dateinamen.
5. Das generierte Skript wird im Projekt gespeichert. Das **Kochrezept**
   (Filter, Gruppen, Korrelationen) wird als ``<name>.har.recipe.json``
   mitgespeichert, sodass du jederzeit im HAR Studio nachjustieren und neu
   generieren kannst.

**Tipp:** Über **In Flow Studio öffnen** kannst du die gefilterten
Requests direkt als visuellen Flow im Flow Studio weiterbearbeiten.

Skript im HAR Studio aktualisieren (Re-Generierung)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Wenn du ein bereits generiertes Skript neu erzeugen möchtest (z. B. nach
geänderten Filtern), öffne die zugehörige HAR im HAR Studio. Das Studio
erkennt den Zielskript-Namen und zeigt ein **"Skript aktualisieren"**-Badge
an. Der Inhalts-Hash wird automatisch neu berechnet.

Lasttest-Controller
-------------------

Im Controller erstellst und verwaltest du Lasttest-Szenarien und führst
sie lokal oder auf einem Cluster aus.

Aufbau
~~~~~~

.. mermaid::

   flowchart LR
      Scen["Szenarien-Sidebar (links: Vorlagen & Projekt-Szenarien)"]
      Editor["Szenario-Editor (Mitte: Lastprofil, Timeline, Mix, Cluster, SLAs)"]
      Calc["Kapazitäts-Rechner & Testdaten-Budget (rechts)"]
      Scen --> Editor --> Calc

- **Sidebar (links):** Liste aller Szenarien des Projekts. Neue Szenarien
  anlegen, duplizieren, löschen.
- **Editor (Mitte):** Konfiguration des ausgewählten Szenarios.
- **Inspector (rechts):** Detail-Einstellungen (Circuit Breaker,
  erweiterte Optionen).

.. figure:: ../../assets/images/scenarios-library.png
   :alt: Szenarien-Bibliothek im Lasttest-Controller
   :width: 100%

   Szenarien-Bibliothek im Lasttest-Controller mit allen projektspezifischen Lasttest-Szenarien.

Ein Szenario erstellen
~~~~~~~~~~~~~~~~~~~~~~

1. Klicke auf **Neues Szenario** oder wähle ein Preset.
2. Vergib einen Namen.
3. Wähle den Testtyp (z. B. Load, Stress, Spike, Soak).
4. Konfiguriere die Lastkurve (siehe unten).
5. Weise Skripte und SLA-Klassen zu.
6. Speichere das Szenario.

.. figure:: ../../assets/images/scenario-editor.png
   :alt: Szenario-Editor mit Lastkurve, Skript-Verteilung und Stages
   :width: 100%

   Szenario-Editor im Lasttest-Controller mit grafischer Lastkurve, Stages und Skript-Verteilung.

Lastkurven (Stages)
~~~~~~~~~~~~~~~~~~~

Die Last wird über **Stages** definiert. Jede Stage hat:

- **Dauer** – Wie lange die Stage dauert.
- **Ziel-VUs** – Wie viele VUs in dieser Stage aktiv sind.

Beispiel für einen Ramp-Up-Load-Test:

.. list-table::
   :header-rows: 1

   * - Stage
     - Dauer
     - Ziel-VUs
     - Beschreibung
   * - 1
     - 2 min
     - 10
     - Sanfter Ramp-Up
   * - 2
     - 5 min
     - 100
     - Plateau mit 100 VUs
   * - 3
     - 2 min
     - 0
     - Ramp-Down

Du kannst Stages im Editor grafisch bearbeiten. Die Kurve wird live als
SVG-Diagramm angezeigt.

Skript-Verteilung
~~~~~~~~~~~~~~~~~

Ein Szenario kann mehrere Skripte enthalten. Die VUs werden auf die
Skripte verteilt:

- **Prozentual** – Jedes Skript bekommt einen Prozentanteil der VUs.
  Die Summe muss 100 % ergeben.
- **Absolut** – Jedes Skript bekommt eine feste VU-Anzahl.
- **Gemischt** – Kombination aus prozentual und absolut.

**Tipp:** Jede Skript-Verteilung kann eine **eigene Lastkurve** haben.
So kannst du z. B. ein Login-Skript mit 10 % der VUs und ein
Checkout-Skript mit 90 % fahren.

Presets
~~~~~~~

Es gibt vordefinierte Presets für gängige Testarten:

- **Smoke** – Kurzer Test mit wenigen VUs (Funktionsprüfung).
- **Load** – Normaler Lasttest mit Ramp-Up und Plateau.
- **Stress** – Steigende Last bis an die Grenze.
- **Spike** – Plötzlicher Lastanstieg.
- **Soak** – Lange Laufdauer mit konstanter Last (Stabilität).

Circuit Breaker
~~~~~~~~~~~~~~~

Der Circuit Breaker bricht den Test automatisch ab, wenn Schwellenwerte
überschritten werden:

- **Max. Fehlerrate (%)** – Ab dieser Fehlerrate wird abgebrochen.
- **Max. p95-Latenz (ms)** – Ab dieser Latenz wird abgebrochen.
- **Zeitfenster (s)** – Wie lange die Schwellenwerte überschritten sein
  müssen, bevor abgebrochen wird.
- **Bei Agenten-Ausfall abbrechen** – Bricht ab, wenn ein Agent ausfällt.

Releases
~~~~~~~~

Ein **Release** ist eine versionierte Momentaufnahme eines Skripts.
Releases werden für Cluster-Läufe verwendet, um reproduzierbare
Testergebnisse zu gewährleisten.

1. Wähle ein Skript im Explorer.
2. Rechtsklick → **Als Release markieren** (oder im Controller).
3. Gib eine Versionsnummer ein.
4. Das Release wird im Backend gespeichert und kann im Szenario
   ausgewählt werden.

Einen Test ausführen
~~~~~~~~~~~~~~~~~~~~

1. Wähle ein Szenario.
2. Klicke auf **Ausführen**.
3. Für einen lokalen 1-VU-Validierungslauf wird der lokale Agent gestartet.
4. Für einen Cluster-Lauf werden Remote-Agenten vom Backend gebucht und das
   Skript deployed.
5. Die Logs erscheinen live im Output-Panel. Die Metriken werden direkt
   nach InfluxDB geschrieben.

SLAs & Testziele
----------------

SLA-Klassen definieren Leistungsziele, die automatisch als k6-Thresholds
umgesetzt werden.

Eine SLA-Klasse anlegen
~~~~~~~~~~~~~~~~~~~~~~~~

1. Wechsle zum Bereich **SLAs**.
2. Klicke auf **Neue SLA-Klasse**.
3. Definiere Schwellenwerte, z. B.:
   - **p(95) < 1500 ms** – 95 % der Requests sollen schneller als 1,5 s sein.
   - **Fehlerrate < 1 %** – Maximal 1 % Fehler.
   - **Requests/s > 50** – Mindestdurchsatz.
4. Speichere die Klasse.

SLA-Klasse zuweisen
~~~~~~~~~~~~~~~~~~~~

- Im Flow Studio: Weise einem HTTP-Request oder einer Transaktion im
  Inspector die SLA-Klasse zu.
- Im Controller: Weise dem Szenario globale SLA-Klassen zu.

Bei der Kompilierung werden die Thresholds automatisch in das k6-Skript
übernommen. Bei einem Verstoß wird der Test als fehlgeschlagen markiert.

Testdaten-Management (TDM)
--------------------------

Das TDM verwaltet Testdaten in Redis-Pools. Daten können als CSV, SQL oder
manuell eingebracht und mit Lua-Logik verarbeitet werden.

Einen Pool anlegen
~~~~~~~~~~~~~~~~~~~~

1. Wechsle zum Bereich **Testdaten**.
2. Klicke auf **Neue Tabelle**.
3. Vergib einen Namen und wähle den Scope:
   - **shared** – Für alle Nutzer sichtbar.
   - **project** – Nur im aktuellen Projekt.
4. Lege Spalten mit Typen an:
   - **unique** – Jeder Wert wird nur einmal vergeben (Zähler in Redis).
   - **sequential** – Werte werden nacheinander vergeben.
   - **random** – Zufällige Werte aus dem Pool.

.. figure:: ../../assets/images/testdata-pools.png
   :alt: Testdaten-Pools (TDM) mit Redis-Tabellen und Spaltentypen
   :width: 100%

   Testdaten-Management (TDM) mit Übersicht der Redis-Datenpools, Zählständen und Spaltenkonfiguration.

Daten importieren
~~~~~~~~~~~~~~~~~

- **CSV importieren** – Lade eine CSV-Datei hoch. Die erste Zeile wird als
  Spaltennamen interpretiert.
- **SQL-Import** – Verbinde dich mit einer externen Datenbank und lade
  Daten per SQL-Abfrage.
- **Manuell** – Füge Zeilen direkt im Grid ein.

.. figure:: ../../assets/images/testdata-csv-import.png
   :alt: CSV-Import in einen Testdaten-Pool
   :width: 100%

   CSV-Import-Dialog zum Hochladen und Zuordnen von Testdaten in einen Pool.

.. figure:: ../../assets/images/testdata-sql-connection.png
   :alt: SQL-Verbindungsprofil und Abfrageimport im Testdaten-Management
   :width: 100%

   SQL-Verbindungsprofil und schreibgeschützte Abfrageausführung für den Datenbank-Import.

Lua-Skripte
~~~~~~~~~~~~

Für komplexe Datenlogik kannst du **Lua-Skripte** schreiben, die direkt in
Redis ausgeführt werden. Es gibt Boilerplate-Vorlagen für häufige
Muster (z. B. Fortschrittszähler, Set-Operationen).

Pool im Skript nutzen
~~~~~~~~~~~~~~~~~~~~~

Generiere über den **Code-Snippet**-Button einen k6-Code-Ausschnitt, der
den Pool aufruft:

.. code-block:: javascript

   import { getTestData } from './tdm_client.js';

   export default function () {
     const data = getTestData('users', ['email', 'password']);
     // data.rows enthält die abgerufenen Datensätze
   }

Master vs. Prod
~~~~~~~~~~~~~~~

Jeder Pool hat zwei Zählstände:

- **Master** – Gesamtzahl der vorhandenen Datensätze.
- **Prod-Laufzeit** – Anzahl der aktuell im Test verbrauchten Datensätze.

So behältst du den Überblick, ob genügend Testdaten für den nächsten
Lasttest vorhanden sind.

Backlog & Anforderungen
-----------------------

Das Backlog verwaltet Anforderungen und Testkriterien pro Projekt in einem
Kanban-Board.

Die vier Spalten
~~~~~~~~~~~~~~~~~

- **Backlog** – Noch nicht bearbeitete Anforderungen.
- **To Do** – Geplante Aufgaben.
- **In Progress** – Aufgaben in Bearbeitung.
- **Done / Freigegeben** – Abgeschlossene Aufgaben.

Eine Aufgabe anlegen
~~~~~~~~~~~~~~~~~~~~~

1. Wechsle zum Backlog.
2. Klicke auf **Neue Aufgabe**.
3. Vergib Titel, Beschreibung und weise ggf. eine SLA-Klasse als
   Akzeptanzkriterium zu.
4. Verschiebe die Aufgabe per Drag-and-Drop zwischen den Spalten.

SLA-Kriterien
~~~~~~~~~~~~~

Jede Backlog-Aufgabe kann mit SLA-Kriterien verknüpft werden. So stellst
du sicher, dass eine Anforderung nur dann als "Done" gilt, wenn die
zugehörigen Leistungsziele erreicht werden.

.. figure:: ../../assets/images/backlog-sla-kanban.png
   :alt: Kanban-Board für Backlog, Anforderungen und SLA-Kriterien
   :width: 100%

   Backlog-Ansicht mit Kanban-Spalten und verknüpften SLA-Kriterien.

Planung & Anforderungen (Testplan-Assistent)
--------------------------------------------

Der Bereich **Planung & Anforderungen** (Testplan-Assistent) unterstützt
dich dabei, Anforderungsdokumente auszuwerten und daraus automatisiert
Test-Szenarien und Backlog-Aufgaben als Review-Vorschläge abzuleiten.

.. figure:: ../../assets/images/planning-swagger-analysis.png
   :alt: Dokumenten- und OpenAPI/Swagger-Analyse im Testplan-Assistenten
   :width: 100%

   Dokumenten- und OpenAPI/Swagger-Analyse mit strukturierter Spezifikations-Vorschau vor der Flow- und Task-Generierung.

.. figure:: ../../assets/images/planning-assistant.png
   :alt: Planung & Anforderungen (Testplan-Assistent) mit Dokumentenliste und Review-Bereich
   :width: 100%

   Testplan-Assistent mit Anforderungsdokumenten links, beantworteten Rueckfragen und uebernommenen Flows/Tasks rechts.

Arbeitsablauf
~~~~~~~~~~~~~

1. **Anforderungsdokumente hinzufügen** – Lade links Dateien hoch
   (PDF, DOCX, OpenAPI, HAR, TXT, MD) oder füge Text direkt ein.
2. **Analysieren** – Prüft die Dokumente auf Vollständigkeit, Detailtiefe
   und offene Fragen; Antworten lassen sich direkt speichern.
3. **Szenarien & Tasks generieren** – Erstellt Entwürfe für Lasttest-Szenarien
   (Flows) und Backlog-Tasks im Review-Bereich.
4. **Prüfen & Übernehmen** – Markiere geeignete Vorschläge zur Übernahme und
   klicke auf **Übernehmen**, um die Flows im Projekt anzulegen und die
   Aufgaben ins Backlog zu übertragen.

Kalender & Reservierungen
-------------------------

Der Kalender dient der Planung von Lasttests und der Reservierung von
Ressourcen (SUT, Agenten, Tester).

- **Reservierung anlegen** – Klicke auf einen Zeitraum und trage
  Ressourcen und Zweck ein.
- **Konflikt-Erkennung** – Doppelte Reservierungen werden markiert.
- **Cluster-Buchung** – Bei der Ausführung eines Szenarios prüft das
  Backend, ob die benötigten Agenten im gewählten Zeitraum verfügbar sind.

.. figure:: ../../assets/images/resources-calendar.png
   :alt: Ressourcen- und Reservierungskalender für SUT, Agenten und Tester
   :width: 100%

   Kalenderansicht für Ressourcen- und SUT-Reservierungen.

.. figure:: ../../assets/images/resources-overview.png
   :alt: Ressourcen-Übersicht mit Auslastung und Reservierungsstatus
   :width: 100%

   Ressourcen-Übersicht mit Belegung und Verfügbarkeit von Testumgebungen und Agenten.

Stände & Team
-------------

Die Ansicht **Stände & Team** verwaltet die Versionen der Workspace-Dateien
und deren Austausch. Ein Teststand ist dabei kein Satz von SUT-Verbindungsdaten
wie URL, Zertifikaten oder Zugangsdaten. Er bezeichnet einen fachlich benannten
Arbeits- oder Referenzstand der Dateien; die SUT-Version und die verwendete
Engine werden ergänzend angezeigt.

Übersicht lesen
~~~~~~~~~~~~~~~

- **Aktiver SUT-Stand** zeigt den Namen der Arbeitskopie, den aktiven Teststand,
  eine gegebenenfalls hinterlegte SUT-Version und die Standard-Engine.
- Das Badge **„ungenau gesichert“** bedeutet, dass Git Änderungen im
  Workspace erkennt. Dazu zählen geänderte, neue oder zum Commit vorgemerkte
  Dateien. Es ist kein Indikator für den ungespeicherten Zustand eines
  einzelnen Editor-Tabs. **„Abgeglichen“** bedeutet nur, dass Git aktuell
  keine solchen Änderungen meldet; es beweist nicht, dass Änderungen auf
  einen Team-Server übertragen wurden.
- **Team-Stand** benennt die gemeinsame Quelle und zeigt, ob sie lokal oder
  serverbasiert konfiguriert ist. **„Lokale Arbeitskopie“** und eine Quelle
  wie **„Lokaler Team-Stand“** kennzeichnen keine Remote-Verbindung.
- **Mehrrechner (Portable)** zeigt den Portable-Schalter, den vorgesehenen
  Nutzer-Branch und die Remote-Quelle. Der Schalterstatus allein belegt nicht,
  dass eine Remote-Quelle eingerichtet oder erreichbar ist.
- **Teststände** listet die Stände des Workspaces. Ein **Arbeitsstand** ist
  veränderbar; ein als **Referenzstand** fixierter Stand dient als feste
  Vergleichsbasis. Der markierte Eintrag ist der aktive Teststand.

Im bereitgestellten Screenshot ist **„Mein-web-test“** die Arbeitskopie,
**„Lokaler Stand“** der aktive Arbeitsstand und **k6** die Engine. Die
SUT-Version ist nicht angegeben. Das Badge **„ungenau gesichert“** weist auf
Git-Änderungen hin. Der Team-Stand ist lokal konfiguriert. Portable ist zwar
aktiv und zeigt den Branch
``homeoffice/alexey-ziganow/mein-web-test``, aber **„Remote: nicht
konfiguriert“**. In diesem Zustand kann der Mehrrechner-Sync nichts von einer
Remote-Quelle abrufen. Der Status „aktiv“ allein bedeutet also noch keine
funktionierende Synchronisation.

.. figure:: ../../assets/images/workspace-stands-team.png
   :alt: Ansicht Stände & Team mit aktivem SUT-Stand, Team-Stand und Mehrrechner-Status
   :width: 100%

   Ansicht „Stände & Team“ mit Testständen, Team-Stand und Mehrrechner-Status (Portable).

Stände anlegen, fixieren und vergleichen
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

- **Neuen SUT-Stand anlegen** fragt eine Bezeichnung und optional die
  SUT-Version ab. Der neue Stand wird aus dem aktiven Stand abgeleitet und
  anschließend aktiviert.
- **Stand aktivieren** wechselt zum ausgewählten Stand. Erkennt die Ansicht
  offene Git-Änderungen, kannst du sie vor dem Wechsel als Zwischenstand im
  aktuellen Teststand sichern lassen.
- **Regression fixieren** macht den aktiven Stand zu einem Referenzstand. Die
  offenen Änderungen werden dabei standardmäßig gesichert; der feste
  Referenzpunkt kann später als Vergleichsbasis dienen.
- **Änderungen vergleichen** vergleicht zwei ausgewählte Teststände. Der
  Vergleich bezieht sich auf deren gespeicherte Referenzen, nicht auf
  ungesicherte Änderungen im Arbeitsverzeichnis.

.. figure:: ../../assets/images/source-control-stand-sichern.png
   :alt: Stand sichern und Versionierung in Stände & Team
   :width: 100%

   Dialog bzw. Ansicht zum Sichern von Änderungen und Verwalten von Testständen.

Team-Stand veröffentlichen und aktualisieren
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

- **Änderungen veröffentlichen** sichert erkannte Workspace-Änderungen als
  Git-Commit. Ist der Team-Stand als **Server** konfiguriert, versucht die
  Anwendung zusätzlich, diesen Commit zu pushen. Bei einem lokalen Team-Stand
  entsteht nur der lokale Commit; dadurch werden Dateien nicht automatisch
  auf einen anderen Rechner übertragen.
- **Team-Stand aktualisieren** holt Änderungen nur bei einem serverbasierten
  Team-Stand ab und übernimmt sie mit einem Fast-Forward. Bei einer lokalen
  Quelle gibt es keinen Remote-Abgleich.
- Für den normalen Team-Austausch sind eine passende serverbasierte
  Team-Stand-Quelle und verfügbare Git-Zugangsdaten erforderlich.
- **Rückmeldung beachten:** Die Oberfläche zeigt nach diesen beiden Aktionen
  derzeit einen generischen Erfolgshinweis und wertet das detaillierte
  Push-/Pull-Ergebnis nicht zuverlässig aus. Der Hinweis allein bestätigt also
  keine erfolgreiche Übertragung. Prüfe bei wichtigen Änderungen zusätzlich
  den Remote-Stand beziehungsweise die technischen Versionsdetails.

Arbeitskopie anlegen
~~~~~~~~~~~~~~~~~~~~

**Arbeitskopie anlegen** erstellt einen neuen Workspace-Ordner. Der Zielordner
muss leer sein. Die Dateien werden ohne den bisherigen ``.git``-Ordner
kopiert; die neue Arbeitskopie erhält ein frisches Git-Repository und übernimmt
damit nicht die Commit-Historie der Quelle.

Der Dialog bietet drei Auswahlmöglichkeiten:

- **Nur aktiver Teststand** – übernimmt den aktiven Teststand in den
  Stand-Einträgen der neuen Arbeitskopie.
- **Aktiver Stand plus ausgewählte Stände** – übernimmt zusätzlich die
  ausgewählten Teststand-Einträge.
- **Alle Teststände inkl. Historie** – übernimmt alle Teststand-Einträge.

Die Auswahl steuert, welche Teststand-Einträge im Manifest der Kopie bleiben.
Der aktuelle Implementierungsstand kopiert dennoch die Workspace-Dateien als
Ganzes; die Auswahl ist kein Filter, der Dateien anderer Stände entfernt.
„Historie“ meint hier die übernommenen Teststand-Einträge, nicht die Git-
Commit-Historie. Die Kopie erhält eine neue Workspace-Identität.

Mehrrechner (Portable)
~~~~~~~~~~~~~~~~~~~~~~

Portable ist für einen nutzereigenen Branch nach dem Muster
``homeoffice/<nutzer>/<workspace>`` vorgesehen. Als Remote dient die
serverbasierte Team-Stand-Quelle; es gibt keine unabhängige zweite
Remote-Konfiguration. Beim Aktivieren ohne bereits konfigurierte Quelle muss
eine Remote-URL angegeben werden.

Der Screenshot zeigt den unvollständigen Zustand **Portable aktiv, Remote
nicht konfiguriert**. Der Button **Mehrrechner-Sync** kann dann nicht
synchronisieren und meldet, dass keine Remote-Quelle konfiguriert ist. Ist
eine Quelle vorhanden, ruft die aktuelle Aktion den Nutzer-Branch ab und
übernimmt ihn nur bei einem konfliktfreien Fast-Forward. Ist der Branch noch
nicht auf dem Remote vorhanden, bleibt es beim lokalen Stand; bei voneinander
abweichenden Änderungen gibt es keinen automatischen Merge.

Wichtig zum aktuellen Funktionsumfang: Der sichtbare Button **Mehrrechner-Sync**
führt derzeit den Abruf/Abgleich aus. Er veröffentlicht nicht automatisch
lokale Änderungen in den Nutzer-Branch. **Änderungen veröffentlichen** bedient
den Team-Stand und pusht nur dann, wenn dieser als Server konfiguriert ist.
Portable darf deshalb nicht mit einer bereits funktionierenden bidirektionalen
Synchronisation gleichgesetzt werden.

Weitere Bedienelemente
~~~~~~~~~~~~~~~~~~~~~~

- Das Aktualisieren-Symbol am Kopf lädt die Übersicht neu.
- Der Schalter für den Expertenmodus öffnet die technische Detail- und
  Versionshistorienansicht.
- **Portabilität deaktivieren** schaltet das Flag aus. Ein bereits vorhandener
  Nutzer-Branch wird dadurch nicht gelöscht.

Cluster & Agenten
-----------------

Hier verwaltest du Remote-Agenten für Cluster-Lasttests.

- **Agent registrieren** – Gib IP und Port des Remote-Agenten ein. Das
  Backend prüft die Erreichbarkeit.
- **Agenten-Gruppen** – Fasse Agenten zu Gruppen zusammen, um sie als
  Einheit zu buchen.
- **Status-Übersicht** – Zeigt für jeden Agenten Status (online/offline),
  Auslastung und laufende Runs.
- **Logs** – Direkter Zugriff auf die Logs eines Agenten.

Ein Agent läuft auf einer separaten Maschine und stellt folgende
Fähigkeiten bereit: Engine-Erkennung (k6, JMeter), Deploy/Start/Stop,
SSE-Log-Stream und Heartbeat an das Backend.

.. figure:: ../../assets/images/cluster-navigator.png
   :alt: Cluster-Navigator und Agenten-Übersicht
   :width: 100%

   Cluster-Navigator mit registrierten Remote-Agenten, Status und Auslastung.

Output-Panel
------------

Das Output-Panel unten zeigt alle Laufzeit-Informationen.

Tabs
~~~~

- **Protokoll** – Live-Logs des aktuell laufenden Tests.
- **Performance** – Live-Metriken (Requests/s, Latenz, Fehlerrate, VUs).
- **Konsole** – Browser-Konsole und Debug-Ausgaben.
- **Runs / Reports** – Historie aller vergangenen Läufe mit Metriken.
- **Traffic** – HTTP-Traffic-Aufzeichnung während der Ausführung.
- **Agenten** – Status aller verbundenen Agenten.

**Tipp:** Das Panel kann mit ``⌘J`` / ``Strg+J`` ein- und ausgeblendet
werden. Die Höhe ist per Drag am oberen Rand anpassbar.

Run-Details ansehen
~~~~~~~~~~~~~~~~~~~~

Im Tab **Runs / Reports** findest du alle vergangenen Läufe. Ein Klick auf
einen Run öffnet die Detailansicht mit:

- Metriken-Summary (Anzahl Requests, p95-Latenz, Fehlerrate)
- Verlauf der Latenz über die Zeit
- Zugehöriges Szenario, Skript und Release
- Status (passed / failed / aborted)

Suche
-----

Die projektweite Suche durchsucht alle Skripte und Flows nach einem
Suchbegriff. Die Ergebnisse werden mit Kontext (Datei, Zeile, Fundstelle)
angezeigt. Ein Klick öffnet die Datei an der entsprechenden Stelle.

.. figure:: ../../assets/images/global-search-scopes.png
   :alt: Projektweite Suche mit Scope-Auswahl und Trefferliste
   :width: 100%

   Projektweite Volltextsuche mit Bereichsfiltern (Scopes) und Kontextvorschau.

Einstellungen
-------------

In den globalen Einstellungen konfigurierst du Engines, Aufzeichnung, KI,
Korrelation, Infrastruktur, Design und Benutzerverwaltung:

- **Lasttest-Engines** – Pfade und Standardoptionen für k6 und JMeter.

.. figure:: ../../assets/images/settings-loadtest-engines.png
   :alt: Einstellungen für Lasttest-Engines (k6 und JMeter)
   :width: 100%

   Konfiguration der Lasttest-Engines (k6 und JMeter).

- **HAR-Aufzeichnung & Browser** – Browser-Pfad, Proxy- und Aufnahmeoptionen.

.. figure:: ../../assets/images/settings-har-recording-browser.png
   :alt: Einstellungen für HAR-Aufzeichnung und Browser
   :width: 100%

   Einstellungen für den Aufzeichnungs-Browser und HAR-Capture-Parameter.

- **HAR Auto-Filter** – Standard-Filterregeln für statische Assets und Domains.

.. figure:: ../../assets/images/settings-har-auto-filter.png
   :alt: Einstellungen für HAR Auto-Filter
   :width: 100%

   Konfiguration der automatischen Filterregeln beim HAR-Import.

- **Korrelationsregeln** – Globale Regeln zur Token- und Session-Erkennung.

.. figure:: ../../assets/images/settings-correlation-rules.png
   :alt: Einstellungen für Korrelationsregeln
   :width: 100%

   Globale Korrelationsregeln für die automatische Parametrisierung.

- **Lokales LLM (Ollama)** – Endpunkt und Modellauswahl für lokale KI-Funktionen.

.. figure:: ../../assets/images/settings-local-ollama.png
   :alt: Einstellungen für lokales Ollama-LLM
   :width: 100%

   Konfiguration des lokalen Ollama-Endpunkts und der verwendeten Modelle.

- **Services & Infrastruktur** – Status und Endpunkte von Backend, Redis,
  InfluxDB, Loki und Grafana.

.. figure:: ../../assets/images/settings-services-infrastructure.png
   :alt: Einstellungen für Services und Infrastruktur
   :width: 100%

   Übersicht und Verbindungsstatus der angebundenen Infrastruktur-Dienste.

- **Design & Theme** – Umschaltung zwischen hellem und dunklem Modus sowie
  Editor-Darstellung.

.. figure:: ../../assets/images/settings-design-theme.png
   :alt: Einstellungen für Design und Theme im Light Mode
   :width: 100%

   Design- und Theme-Einstellungen (Light / Dark Mode).

- **Benutzerverwaltung** – Profil, Passwort und Benutzerkonten verwalten.

.. figure:: ../../assets/images/settings-user-management.png
   :alt: Einstellungen zur Benutzerverwaltung
   :width: 100%

   Benutzerverwaltung und Profiloptionen im Einstellungsbereich.

Command Palette (Befehlspalette)
--------------------------------

Öffne die Befehlspalette mit ``⌘P`` / ``Strg+P`` (oder Klick auf die
zentrale Leiste im Header).

Du kannst nach drei Dingen suchen:

1. **Ansichten** – Direkt zu einem Arbeitsbereich springen (z. B.
   "Flow Studio", "Controller").
2. **Befehle** – Aktionen ausführen (z. B. "Neues Skript anlegen",
   "HAR Studio öffnen", "Theme umschalten").
3. **Dateien** – Eine Projektdatei öffnen.

Gib ``:`` am Anfang ein, um nur nach Befehlen zu filtern.

Tastenkürzel
------------

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - Kürzel
     - Aktion
   * - ``⌘/Strg + S``
     - Aktives Skript / Flow speichern
   * - ``⌘/Strg + Shift + S``
     - Speichern unter
   * - ``⌘/Strg + P``
     - Befehlspalette öffnen
   * - ``⌘/Strg + B``
     - Linke Sidebar ein/ausblenden
   * - ``⌘/Strg + J``
     - Output-Panel ein/ausblenden
   * - ``⌘/Strg + R``
     - Flow kompilieren
   * - ``Alt + Links`` / ``⌘[``
     - Zurück (in der Ansichtshistorie)
   * - ``Alt + Rechts`` / ``⌘]``
     - Vorwärts
   * - ``?``
     - Hilfe & Tastenkürzel
   * - ``Esc``
     - Dialog schließen / Auswahl aufheben

Arbeitsabläufe im Überblick
---------------------------

Ein erster lokaler Lasttest (Schnellstart)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

1. **Projekt anlegen** – Im Projekt-Explorer auf **+ Projekt**, Name
   vergeben, Engine = k6.
2. **Skript erstellen** – Rechtsklick auf das Projekt → **Neues Skript**.
   Es öffnet sich der Editor mit einem k6-Grundgerüst.
3. **Skript ausführen (lokal)** – Im Editor auf **▶ Ausführen** klicken.
   Der lokale Agent startet einen 1-VU-Validierungslauf. Die Logs erscheinen
   im Output-Panel.
4. **Ergebnisse prüfen** – Im Output-Panel Tab **Runs/Reports** findest du
   alle vergangenen Läufe mit Metriken.

Von der Aufzeichnung zum Lasttest (HAR → Skript)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

1. **Aufnahme starten** – Im Explorer **+ Objekt** → **Browser-Aufzeichnung**.
2. **Aufzeichnung beenden** – Browser schließen oder Stopp.
3. **Im HAR Studio bearbeiten** – Domains filtern, Gruppen bilden,
   Korrelationen konfigurieren.
4. **Skript generieren** – Auf **Skript generieren** klicken. Das Skript
   landet im Projekt.
5. **Lokal validieren** – Im Editor **▶ Ausführen** für einen 1-VU-Test.
6. **Im Flow Studio nachbearbeiten** (optional) – Das Skript als Flow öffnen
   und visuell anpassen.

Von der Aufzeichnung zum Flow (HAR → Flow)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

1. **Aufnahme starten** und beenden.
2. **Recording → Flow Wizard** – Im Explorer **+ Objekt** → **Recording →
   Flow Wizard**. Der 6-stufige Assistent führt dich durch die Konvertierung.
3. **Im Flow Studio bearbeiten** – Nodes anpassen, SLA-Klassen zuweisen.
4. **Kompilieren & speichern** – Als k6-Skript im Workspace ablegen.

Ein Cluster-Lasttest durchführen
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

1. **Agenten registrieren** – Im Bereich **Agenten** Remote-Agenten
   anlegen und prüfen.
2. **Release erstellen** – Das Skript als Release versionieren.
3. **Szenario konfigurieren** – Im Controller VUs, Dauer, Ramping und
   Skript-Verteilung festlegen.
4. **Reservierung prüfen** – Im Kalender sicherstellen, dass Ressourcen
   frei sind.
5. **Ausführen** – Auf **Start** klicken. Das Backend bucht Agenten,
   deployed das Skript und startet den Test.
6. **Live-Metriken** – Im Output-Panel Tab **Performance** siehst du
   Live-Statistiken.
7. **Abschluss & Report** – Nach dem Ende erscheint der Run in der
   Historie mit allen Metriken.
