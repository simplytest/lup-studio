# luprunner

luprunner ist eine zentrale Lasttest-Anwendung fuer Recorder-, HAR-, Flow- und Skript-basierte Tests mit k6- und JMeter-Unterstuetzung.

## Ziel

Das Projekt verbindet vier Dinge in einer gemeinsamen Arbeitsflaeche:

- Aufzeichnungen und Replay-HARs
- Flows zur fachlichen Modellierung von Ablaeufen
- daraus abgeleitete Lasttest-Skripte
- lokale und spaetere gemeinsame Teststaende fuer unterschiedliche SUT-Releases

Bis zur eigentlichen Ausfuehrung ist die Anwendung bewusst unabhaengig von k6 oder JMeter.
Die zentrale App koordiniert Erstellung, Modellierung, Parametrisierung, Planung und Verteilung.
Erst auf den Agenten werden k6 oder JMeter als reine Ausfuehrungs-Engines genutzt, um die Last gemaess Konfiguration und Skripten zu erzeugen.

## Kernideen

- Anwender sollen in Lasttest-Begriffen arbeiten, nicht in Git-Begriffen.
- Ein Workspace bleibt physisch portabel, weil interne Referenzen relativ zum Workspace-Ordner bleiben.
- Fachliche Artefakte werden strukturiert abgelegt und nicht lose im Root verteilt.
- Grosse Request-/Response-Artefakte werden referenziert statt in JSON eingebettet.
- Die zentrale App ist die fachliche Leitstelle fuer Erstellung, Verwaltung und Ausfuehrung von Lasttests.
- k6 und JMeter sind Ausfuehrungs-Engines, nicht das fachliche Zentrum der Anwendung.

## Zentrale Orchestrierung

Die zentrale App uebernimmt die komplette fachliche Steuerung eines Lasttests:

- Recordings und Replay-Aufnahmen
- Flow-Modellierung und Konfiguration
- Autokorrelation
- Parametrisierung mit Testdaten
- Definition von SLA-Zielen und Target Goals
- Reservierung und Zuweisung von Ressourcen
- Agentenverwaltung
- Start und Ueberwachung mehrfacher Testausfuehrungen aus derselben App
- Sammeln, Zusammenfuehren und Auswerten von Messdaten
- Report-Erstellung auf Basis der zusammengefuehrten Testergebnisse

Die Agenten sind fuer die Lastgenerierung da.
Sie fuehren die ihnen zugewiesenen Tests aus und nutzen dafuer k6 oder JMeter als Executor.

### Uebersicht

```mermaid
flowchart LR
    A[Zentrale App] --> B[Recordings]
    A --> C[Flows und Intermediate Code]
    A --> D[Testdaten]
    A --> E[SLA und Target Goals]
    A --> F[Ressourcen und Agenten]
    A --> G[Teststart und Ueberwachung]
    G --> H[Agent 1]
    G --> I[Agent 2]
    G --> J[Agent n]
    H --> K[k6 oder JMeter]
    I --> L[k6 oder JMeter]
    J --> M[k6 oder JMeter]
```

## Produktansichten

Die folgenden Screenshots zeigen die zentralen Arbeitsbereiche von luprunner in der Reihenfolge eines typischen Ablaufs:
von der Anmeldung ueber Studio-Shell, Recording und Wizard, Flow- und Skript-Studio, Testdaten, Szenarien und SLA,
Cluster und Ressourcen bis zu den Einstellungen.

### Anmeldung

**Login: Anmeldung an luprunner**

![Login: Anmeldung an luprunner](assets/images/login-screen.png)

Der Einstieg erfolgt ueber die Anmeldeseite mit E-Mail-Adresse und Passwort.
Sie trennt den Zugang zum Studio von der eigentlichen Arbeitsoberflaeche und ist die Grundlage fuer die spaetere Benutzer- und Rechteverwaltung im Team.

### Studio-Shell und Navigation

**Studio-Shell mit Projektbaum, Arbeitsflaeche und Eigenschaften-Panel**

![Studio-Shell mit Projektbaum, Arbeitsflaeche und Eigenschaften-Panel](assets/images/studio-shell-explorer.png)

Links der Projektbaum mit Bereichen wie `Flows`, `recordings` und `Skripte`, in der Mitte die Arbeitsflaeche.
Rechts das Eigenschaften-Panel mit `Anzeigename`, `Notizen` und `Tags`.
Diese Ansicht ist der Ausgangspunkt fuer die gesamte Arbeit: hier werden alle fachlichen Artefakte strukturiert abgelegt und wiedergefunden.

### Recording und Recording-to-Flow-Wizard

**Recorder: Start einer Aufzeichnung**

![Recorder: Start einer Aufzeichnung](assets/images/recorder-start.png)

Die Recorder-Ansicht zeigt die vorhandenen Aufnahmen und den Einstieg in den Recording-to-Flow Wizard.
Im Start-URL-Feld werden bereits bekannte Ziele wie `https://simplytest.de` oder `https://test.k6.io` vorgeschlagen.
Damit beginnt die Kette von der Primaer-Aufnahme bis zum fertigen Flow.

**Aufnahme laeuft: Aufnahme-Toolbar im Browser**

![Aufnahme laeuft: Aufnahme-Toolbar im Browser](assets/images/recorder-toolbar-recording.png)

Waehrend der Aufnahme zeigt die Toolbar live den Fortschritt, etwa die laufende Zeit, die Zahl der erfassten HAR-Eintraege und die Anzahl der Schritte.
Sie bestaetigt, dass die Aufzeichnung aktiv ist und welche Transaktion gerade erfasst wird.

**Recorder: neue Transaktion oder Gruppe anlegen**

![Recorder: neue Transaktion oder Gruppe anlegen](assets/images/recorder-new-transaction.png)

Schon beim Aufzeichnen laesst sich der Ablauf in benannte Transaktionen oder Gruppen gliedern, zum Beispiel `02_Login` oder `03_Warenkorb`.
Dadurch entstehen spaeter klar benannte Abschnitte im Flow statt einer langen, unstrukturierten Aufnahme.

**Recorder: Notiz vor der naechsten Aktion**

![Recorder: Notiz vor der naechsten Aktion](assets/images/recorder-note.png)

Vor der naechsten Aktion kann eine Notiz hinterlegt werden, etwa zur Begruendung eines Klicks.
Diese Notizen begleiten die Aufnahme bis in den Flow und erleichtern spaeter Nachvollziehbarkeit und Wartung.

**Recording-to-Flow Wizard, Schritt 1/6: Primaer-Aufnahme**

![Recording-to-Flow Wizard, Schritt 1/6: Primaer-Aufnahme](assets/images/recording-to-flow-wizard-step1.png)

Der Wizard fuehrt in sechs Schritten von der Aufnahme zum Flow.
Schritt 1 startet die Primaer-Aufnahme mit Ziel-URL, Dateiname und Auswahl des Chromium-Browsers.
Die Statuszeile zeigt jederzeit Primaer- und Replay-HAR.

**Recording-to-Flow Wizard, Schritt 2/6: HAR bereinigen**

![Recording-to-Flow Wizard, Schritt 2/6: HAR bereinigen](assets/images/recording-to-flow-wizard-step2-cleanup.png)

In diesem Schritt wird die aufgezeichnete HAR gefiltert.
Statische Assets und unnoetiger Ballast werden entfernt, damit spaeter nur fachlich relevante Requests im Flow landen.

**Recording-to-Flow Wizard, Schritt 3/6: Event-Driven Replay**

![Recording-to-Flow Wizard, Schritt 3/6: Event-Driven Replay](assets/images/recording-to-flow-wizard-step3-event-replay.png)

Hier wird die Primaer-Aufnahme gespeichert (im Beispiel mit 11 Requests) und ein ereignisgesteuertes Replay gestartet.
Dadurch entsteht eine zweite, kontrollierte Aufnahme mit reproduzierbaren Ablaeufen.

**Recording-to-Flow Wizard, Schritt 4/6: Replay-HAR bearbeiten**

![Recording-to-Flow Wizard, Schritt 4/6: Replay-HAR bearbeiten](assets/images/recording-to-flow-wizard-step4-replay-edit.png)

Das Replay ist abgeschlossen (im Beispiel 9 Requests) und wird synchron mitgefiltert.
Primaer- und Replay-Aufnahme liegen jetzt konsistent vor und koennen gegenuebergestellt werden.

**Recording-to-Flow Wizard, Schritt 5/6: Transpile to Flow**

![Recording-to-Flow Wizard, Schritt 5/6: Transpile to Flow](assets/images/recording-to-flow-wizard-step5-transpile.png)

Die bereinigten Aufnahmen werden in ein Flow-Modell ueberfuehrt.
Ab hier arbeitet luprunner engine-unabhaengig weiter und nicht mehr direkt auf HAR-Ebene.

**Recording-to-Flow Wizard, Schritt 6/6: Flow und Korrelation**

![Recording-to-Flow Wizard, Schritt 6/6: Flow und Korrelation](assets/images/recording-to-flow-wizard-step6-flow-correlation.png)

Der letzte Schritt erzeugt den fertigen Flow inklusive Korrelationen.
Damit ist aus einer Aufnahme ein modellierter, parametrisierbarer Lasttest-Ablauf geworden.

### Flow- und Skript-Studio

**Flow-Editor mit Canvas, Flow und Flow IR**

![Flow-Editor mit Canvas, Flow und Flow IR](assets/images/flow-editor-canvas.png)

Das Flow-Studio zeigt den Flow im Canvas mit den Bereichen `Init`, `Run` und `Teardown`.
Ueber die Ansichten `Canvas`, `Flow` und `Flow IR` laesst sich derselbe Ablauf grafisch oder als Zwischenrepräsentation betrachten.

**Flow-Knoten mit enthaltenen Requests**

![Flow-Knoten mit enthaltenen Requests](assets/images/flow-request-node-detail.png)

Ein aufgeklappter Flow-Knoten zeigt die enthaltenen Requests wie `GET /`, `GET {{ base_url }}/` und `GET /?_rs`.
So ist direkt sichtbar, welche Aufrufe ein Knoten tatsaechlich ausfuehrt, und der HAR-Bezug bleibt nachvollziehbar.

**Skript-Studio mit k6-, JMeter- und Autokorrelations-Ansicht**

![Skript-Studio mit k6-, JMeter- und Autokorrelations-Ansicht](assets/images/script-studio-k6-jmeter-autocorrelation.png)

Hier werden aus dem Flow konkrete Skripte: `k6 Code` und `JMeter (JMX)` sind getrennte Ziele derselben Modellierung.
Verfuegbar sind `Speichern`, `Speichern unter`, `Autokorrelation`, `HAR importieren` und ein schneller `1-VU Test`.

**Visueller JMeter JMX-Editor (Testplan-Baum & Komponenten-Palette)**

![Visueller JMeter JMX-Editor](assets/images/jmx-editor-tree.png)

Fuer Apache JMeter (`.jmx`) steht zusaetzlich zur XML-Code-Ansicht ein visueller Testplan-Baum mit Thread-Gruppen, HTTP-Samplern, JSON-Extraktoren, Assertions und einer 106 Elemente umfassenden Komponenten-Palette zur Verfuegung.

**Globale Suche mit Suchbereichen**

![Globale Suche mit Suchbereichen](assets/images/global-search-scopes.png)

Die globale Suche arbeitet ueber klar getrennte Bereiche wie `Skripte / Code`, `Testdaten / SQL` und `Lasttest-Szenarien`.
Treffer werden direkt mit Dateityp und Engine angezeigt, etwa `.js`- und `.jmx`-Skripte.
Damit finden Anwender Artefakte, ohne die Ordnerstruktur kennen zu muessen.

**Quellenkontrolle: Zwischenstand sichern**

![Quellenkontrolle: Zwischenstand sichern](assets/images/source-control-stand-sichern.png)

Die Quellenkontrolle ist bewusst in Lasttest-Sprache gehalten.
Sie zeigt den aktiven Stand (`main`), die Zahl der Aenderungen und Dateien wie `workspace.json` und Flow-Dateien.
Aktionen wie `Stash sichern` und `Alle festschreiben` entsprechen dem Speichern eines Zwischenstands, ohne dass Anwender Git-Begriffe kennen muessen.

**Stände & Team (SUT-Stand, Arbeitskopien & Mehrrechner-Sync)**

![Stände & Team](assets/images/workspace-stands-team.png)

Der Bereich `Stände & Team` verwaltet den aktiven SUT-Stand, lokale Arbeitskopien, Team-Stände und die optionale Mehrrechner-Synchronisation in einheitlicher Lasttest-Sprache.

**Request-Werkbank (HTTP-Einzelanfragen & Sammlungen)**

![Request-Werkbank](assets/images/request-workbench.png)

Request-Sammlungen (`.requests.json`) buendeln einzelne API-Aufrufe mit geteilten Headern, Cookies, Query-Parametern, Variablen und Extraktoren.
Sie lassen sich direkt testen und per Flow-Promotion nahtlos in ein Lasttest-Flow-Modell ueberfuehren.

### Testdaten

**Testdaten-Pools mit Tabellen, virtuellen Spalten und Redis-Instanzen**

![Testdaten-Pools mit Tabellen, virtuellen Spalten und Redis-Instanzen](assets/images/testdata-pools.png)

Die Testdaten-Pools buendeln alle Datenquellen eines Projekts.
Sichtbar sind aktive Tabellen aus SQL und Datei sowie virtuelle Spalten wie `login_seq (seq)` fuer Sequenzen und `rnd_amount (rnd_int)` fuer Zufallswerte.
Rechts unten sind die Redis-Instanzen (`Master` und `Prod`) zu sehen, die fuer die konsistente Nutzung waehrend eines Testlaufs vorgesehen sind.

**Testdaten-Pools: Datenbank-Verbindung und SQL-Vorlagen**

![Testdaten-Pools: Datenbank-Verbindung und SQL-Vorlagen](assets/images/testdata-sql-connection.png)

Diese Ansicht zeigt die Datenbank-Anbindung am Beispiel einer PostgreSQL-Test-DB mit den Tabellen `customers` und `orders`.
Vorbereitete SQL-Vorlagen wie ein `1:n Join` zwischen Kunden und Bestellungen lassen sich direkt verwenden.
So koennen Testdaten per Abfrage erzeugt werden, ohne die App zu verlassen.

**Testdaten-Import: CSV, TSV und feste Breite**

![Testdaten-Import: CSV, TSV und feste Breite](assets/images/testdata-csv-import.png)

Der Import-Dialog unterstuetzt `CSV`, `TSV` und `Feste Breite`.
Waehlbar sind das Import-Ziel (bestehende oder neue Tabelle), `Anhaengen` oder `Vorher leeren` sowie die Option, dass die erste Zeile die Spaltennamen enthaelt.
Damit lassen sich vorhandene Datenbestaende schnell und nachvollziehbar uebernehmen.

### Szenarien, Lastprofile und SLA

**Szenarien-Bibliothek mit Lastprofil-Vorlagen**

![Szenarien-Bibliothek mit Lastprofil-Vorlagen](assets/images/scenarios-library.png)

Die Szenarien-Bibliothek bietet fertige Lastklassen wie `Smoke Test`, `Baseline Benchmark`, `Stress Test`, `Spike Test`, `Soak / Ausdauer` und `TPS / Arrival Rate`.
Eigene Szenarien wie ein `Custom Szenario` werden mit VU-Zahl, Dauer und Skriptanzahl direkt mitgelistet.
Damit starten Lasttests aus bewaehrten Vorlagen statt aus dem Nichts.

**Szenario-Editor mit Kapazitaets-Rechner**

![Szenario-Editor mit Kapazitaets-Rechner](assets/images/scenario-editor.png)

Der Szenario-Editor fuehrt in fuenf Schritten durch `Test-Typ & Lastprofil`, `Lastkurven & Timeline`, `Workload & Skript-Mix`, `Cluster & Agenten` und `SLAs & Circuit Breaker`.
Im Beispiel sind `750 VUs` und `23 min` konfiguriert, ergaenzt um einen Kapazitaets-Rechner.
Ueber `Kapazitaet pruefen` und `Testlauf starten` wird aus der Konfiguration ein konkreter Test.

**Backlog, SLA-Klassen und Testziele**

![Backlog, SLA-Klassen und Testziele](assets/images/backlog-sla-kanban.png)

Diese Ansicht definiert die fachlichen Zielgroessen: SLA-Klassen wie `Gold` (≤ 500 ms), `Silver` (≤ 1200 ms), `Bronze` (≤ 4000 ms) und `E2E Iteration` (≤ 8000 ms).
Dazu kommen Testziele und Profile wie `LOAD` (500 VUs), `STRESS` (2500 VUs), `SPIKE` (5000 VUs), `SOAK` (200 VUs) und `SCALABILITY` (3000 VUs).
Ein Kanban-Bereich verbindet diese Ziele mit konkreten Aufgaben.

**Planung & Testplan-Assistent (Anforderungen & Swagger-Analyse → Flows & Tasks)**

![Dokumenten- und OpenAPI/Swagger-Analyse](assets/images/planning-swagger-analysis.png)

Der Testplan-Assistent analysiert Anforderungsdokumente (Markdown, Text, PDF, DOCX, OpenAPI/Swagger, HAR) direkt in einer integrierten Vorschau, klaert offene Rueckfragen persistent pro Projekt und generiert daraus gepruefte Flow-Entwuerfe (`.flow.json`) sowie Kanban-Backlog-Tasks.

![Planung & Testplan-Assistent](assets/images/planning-assistant.png)

### Cluster, Agenten und Ressourcen

**Cluster-Navigator mit Agenten-Gruppen**

![Cluster-Navigator mit Agenten-Gruppen](assets/images/cluster-navigator.png)

Der Cluster-Navigator zeigt den verteilten Aufbau: Agenten-Gruppen, zugehoerige Nodes und deren Status (im Beispiel 1 von 2 aktiv).
Sichtbar sind Angaben wie der Listener-Port `9110` und die Rechenleistung der Maschinen.
Hier wird gesteuert, welche Agenten einen Lasttest ausfuehren.

**Ressourcen: SUTs, Agenten und Tester**

![Ressourcen: SUTs, Agenten und Tester](assets/images/resources-overview.png)

Die Ressourcenuebersicht listet die zu testenden Anwendungen (SUTs) wie `simplytest.de`, die Agenten mit ihrer jeweiligen Kapazitaet (z. B. `20000 VUs`) sowie die beteiligten Tester.
Damit sind Zielsysteme, Lastgeneratoren und Verantwortliche an einer Stelle gebuendelt.

**Ressourcen-Kalender und Reservierungen**

![Ressourcen-Kalender und Reservierungen](assets/images/resources-calendar.png)

Der Kalender zeigt eine Jahresuebersicht der belegten Testfenster.
Die SUT-Farbe kennzeichnet die jeweilige Buchung, sodass Reservierungen und geplante Lasttests fruehzeitig erkennbar sind.
Das verhindert Kollisionen, wenn mehrere Tests dieselben Ressourcen nutzen.

### Einstellungen

**Einstellungen: Lasttest-Engines (k6 und JMeter)**

![Einstellungen: Lasttest-Engines (k6 und JMeter)](assets/images/settings-loadtest-engines.png)

Diese Seite zeigt den Status der Ausfuehrungs-Engines.
Im Beispiel ist die Grafana k6 Engine bereit und meldet ihre Version.
Sie belegt, dass k6 und JMeter in luprunner reine Executoren sind und nicht die fachliche Arbeitsumgebung.

**Einstellungen: HAR und Browser-Aufzeichnung**

![Einstellungen: HAR und Browser-Aufzeichnung](assets/images/settings-har-recording-browser.png)

Hier wird der bevorzugte Chromium-Browser fuer CDP-Aufnahmen gewaehlt.
Diese Auswahl gilt fuer Recording, den Recording-to-Flow Wizard und Browser-basierte k6-Laeufe.
Damit ist die Aufnahmeumgebung reproduzierbar konfiguriert.

**Einstellungen: lokale KI (Ollama)**

![Einstellungen: lokale KI (Ollama)](assets/images/settings-local-ollama.png)

Die KI-Einstellungen zeigen den Verbindungsstatus zu einem lokalen Ollama.
Im Beispiel sind mehrere Modelle gefunden, darunter ein Coding-Modell und ein Embedding-Modell.
Diese Konfiguration versorgt die lokale Assistenz fuer Autokorrelation, Daten und Analyse.

**Einstellungen: HAR Auto-Filter und Bereinigungsregeln**

![Einstellungen: HAR Auto-Filter und Bereinigungsregeln](assets/images/settings-har-auto-filter.png)

Diese Regeln entfernen statische Assets wie Bilder, Webfonts und Stylesheets sowie Third-Party-Tracker.
Sie greifen automatisch beim Import und nach Browser-Aufzeichnungen.
Dadurch bleiben Aufnahmen schlank und enthalten nur fachlich relevante Requests.

**Einstellungen: Korrelations-Regeln (Katalog)**

![Einstellungen: Korrelations-Regeln (Katalog)](assets/images/settings-correlation-rules.png)

Der Korrelations-Katalog buendelt fertige Extraktionsregeln, etwa fuer Microsoft-, Oracle- und SAP-Umgebungen.
Im Beispiel sind 40 Regeln aktiv, davon eine eigene.
Er ist die Grundlage fuer die automatische Erkennung und Korrelation von Tokens und dynamischen Werten.

**Einstellungen: Dienste und Infrastruktur**

![Einstellungen: Dienste und Infrastruktur](assets/images/settings-services-infrastructure.png)

Diese Seite zeigt den Live-Verbindungsstatus der zentralen Dienste wie PostgreSQL, Redis und der Lasttest-Engines.
Damit ist auf einen Blick erkennbar, ob die Plattform vollstaendig betriebsbereit ist.

**Einstellungen: Design und Theme**

![Einstellungen: Design und Theme](assets/images/settings-design-theme.png)

Hier wird das Farbschema der Oberflaeche gewaehlt (Light Mode und Dark Mode).
Die Umschaltung wirkt auf alle Bereiche der Anwendung und ist fuer eine durchgaengig lesbare Oberflaeche verantwortlich.

**Einstellungen: Benutzerverwaltung**

![Einstellungen: Benutzerverwaltung](assets/images/settings-user-management.png)

Die Benutzerverwaltung listet die angelegten Benutzer und erlaubt das Filtern nach Name oder E-Mail.
Sie ist die Grundlage fuer die spaetere Teamfaehigkeit, in der mehrere Personen mit eigenen Arbeitskopien am selben Team-Stand arbeiten.

## Gruppenmodell

luprunner ist so ausgelegt, dass fachliche Konfigurationen ueber Gruppen vererbt werden koennen.

Das gilt fuer zwei Ebenen:

- Skripte koennen Gruppen zugeordnet werden und die Einstellungen dieser Gruppe erben
- Agenten koennen ebenfalls in Gruppen organisiert werden und deren Eigenschaften erben

Damit koennen Agentengruppen zum Beispiel unterschiedliche Zielumgebungen oder Lastprofile abbilden, etwa:

- simulierte Bandbreiten
- unterschiedliche Hardware-Ausstattung
- abweichende Ausfuehrungsrollen innerhalb eines verteilten Tests

## Rolle von k6 und JMeter

k6 und JMeter sind in luprunner nicht die primaeren Arbeitsumgebungen, sondern die Ausfuehrungsschicht.

Das bedeutet:

- Recordings werden in der zentralen App erstellt
- Konfiguration und Ablauf werden ueber Flows modelliert
- Anweisungen und Modelle werden in der App primaer als Intermediate Code gespeichert
- erst bei der Initialisierung eines Lasttests werden diese Modelle in engine-spezifische Skripte transpiliert
- Autokorrelation und Parametrisierung laufen ueber die zentrale Logik
- Testdaten koennen ueber die zentrale Redis-DB verwaltet und eingebunden werden
- dieselbe App kann mehrere Tests parallel auf Agenten ausfuehren
- k6 und JMeter erzeugen auf den Agenten die eigentliche Last
- vorgesehen ist auch das dynamische Hinzufuegen oder Herausnehmen von VUs auf Agenten waehrend eines laufenden Tests

### Ausfuehrungsmodell

```mermaid
flowchart LR
    A[Flow und Konfiguration] --> B[Intermediate Code]
    B --> C[Initialisierung des Lasttests]
    C --> D[k6-Transpilat]
    C --> E[JMeter-Transpilat]
    D --> F[Agentengruppe A]
    E --> G[Agentengruppe B]
    F --> H[Last auf SUT]
    G --> H
```

## Intermediate Code

Die zentrale fachliche Darstellung eines Lasttests ist nicht direkt ein k6- oder JMeter-Skript.

Stattdessen arbeitet luprunner bis zur Ausfuehrung mit einer engine-unabhaengigen Zwischenrepräsentation:

- Flows, Konfigurationen und fachliche Anweisungen werden als Intermediate Code gehalten
- daraus koennen je nach Zielengine k6- oder JMeter-Skripte erzeugt werden
- die Transpilierung erfolgt erst beim Initialisieren eines konkreten Lasttests
- dadurch bleibt die zentrale Modellierung stabil, auch wenn sich Ausfuehrungsdetails pro Engine unterscheiden

## Messdaten und Reporting

luprunner ist so ausgelegt, dass Messdaten sowohl zentral als auch dezentral verwaltet werden koennen.

Das bedeutet:

- Agenten koennen Messdaten lokal und verteilt erzeugen
- die zentrale App kann diese Daten nach dem Test automatisch zusammenfuehren
- ein manuelles Merge von Messdaten soll ebenfalls moeglich sein
- Reports werden auf Basis der zusammengefuehrten Ergebnisse erstellt
- damit bleibt sowohl eine verteilte Ausfuehrung als auch eine zentrale Auswertung moeglich

## Testdatenverwaltung

Die Pflege der Testdaten erfolgt lokal in der zentralen App.

Unterstuetzt werden unter anderem:

- Import von CSV-Dateien
- Import von TSV-Dateien
- Import von Fixed-Length-Dateien
- SQL-Abfragen, die direkt in einem Query-Fenster ausgefuehrt werden koennen

Die Datenverwaltung ist bewusst nachvollziehbar aufgebaut:

- Loeschen erfolgt in zwei Stufen: zuerst in den Muelleimer, danach endgueltig
- im Muelleimer liegen nicht die eigentlichen Daten, sondern die Schritte, die zu diesen Daten gefuehrt haben
- solche Schritte koennen zum Beispiel sein:
  - Import einer Datei
  - Ausfuehren einer SQL-Abfrage
  - Hinzufuegen von Spalten

Zusaetzlich sind virtuelle Spalten vorgesehen, zum Beispiel fuer:

- Sequenzen
- Zufallswerte

Fuer die eigentliche Testausfuehrung ist ausserdem vorgesehen, dass ein Excerpt der benoetigten Testdaten in eine separate Redis-DB uebernommen wird.

Das dient dazu:

- die konsistente Bearbeitung der Testdaten waehrend eines laufenden Tests sicherzustellen
- bereits verbrauchte oder reservierte Daten kontrolliert weiterzuverwenden
- verbrannte Daten nicht fuer jeden Testlauf komplett neu erzeugen zu muessen

### Testdatenfluss

```mermaid
flowchart LR
    A[Lokale Testdatenpflege in der App] --> B[Import CSV TSV Fixed-Length]
    A --> C[SQL Query-Fenster]
    A --> D[Manuelle Spalten und virtuelle Spalten]
    B --> E[Zentrale Testdatenbasis]
    C --> E
    D --> E
    E --> F[Excerpt fuer Testlauf]
    F --> G[Separate Redis-DB fuer Ausfuehrung]
    G --> H[Agenten waehrend des Tests]
    H --> I[Verbrauchte oder reservierte Daten]
```

## Monitoring waehrend des Tests

Fuer On-the-fly-Monitoring sind Monitoring-Integrationen wie Informix und Grafana vorgesehen.

Damit sollen waehrend laufender Tests unter anderem sichtbar sein:

- Lastentwicklung
- Agentenstatus
- Laufende Metriken und Zielerreichung
- verteilte Messergebnisse ueber mehrere Agenten hinweg

## Workspace-Modell

Ein Workspace ist die fachliche Einheit fuer Recordings, Flows, Skripte und Laeufe.

Wichtige Begriffe:

- `Team-Stand`: gemeinsame Quelle eines Projekts
- `Arbeitskopie`: lokale Kopie eines Benutzers
- `Teststand`: fachliche Sicht auf einen bestimmten Release-/Regression-Stand
- `Referenzstand`: fixierter Vergleichsstand

Ein physischer Workspace-Klon ist eine 1:1-Kopie eines Ordners.  
Alle internen Referenzen bleiben dabei gueltig.

## Teamfaehigkeit

luprunner ist so ausgelegt, dass Lasttest-Projekte nicht nur lokal, sondern auch im Team bearbeitet werden koennen.

Das Zielbild ist:

- jeder Mitarbeiter arbeitet in einer eigenen lokalen Arbeitskopie
- fachlich gehoeren diese Arbeitskopien zu demselben Team-Stand
- Teststaende bleiben fuer alle Beteiligten nachvollziehbar
- spaeter kann ein zentraler Git-Server als gemeinsame Quelle angebunden werden
- die Anwendung soll diese Zusammenarbeit in Lasttest-Begriffen abbilden und nicht in Git-Fachsprache

Dadurch wird gemeinsame Arbeit an Recordings, Flows, Skripten, Testdaten, Ressourcenplanung und Testausfuehrungen moeglich, ohne dass Anwender Git im Detail beherrschen muessen.

### Team-Modell

```mermaid
flowchart TB
    A[Team-Stand] --> B[Arbeitskopie Mitarbeiter 1]
    A --> C[Arbeitskopie Mitarbeiter 2]
    A --> D[Arbeitskopie Mitarbeiter n]
    B --> E[Teststand lokal]
    C --> F[Teststand lokal]
    D --> G[Teststand lokal]
    E --> H[Referenzstand]
    F --> H
    G --> H
```

## Zielstruktur eines Workspaces

```text
workspace.json

recordings/
recipes/
flows/
scripts/
testdata_local/
runs_local/
runs/
```

Ergaenzend gelten:

- `workspace.json` ist der zentrale Index
- Root-Dateien sollen auf `workspace.json` begrenzt werden
- sichtbare Namen duerfen sprechend sein
- stabile Identitaeten sollen ueber IDs und Metadaten laufen

## Technik

- Backend: FastAPI
- Frontend: Vanilla JavaScript, ES-Module
- Versionierung: lokales Git, spaeter erweiterbar auf zentralen Team-Stand
- Datenhaltung: PostgreSQL plus Dateisystem-Workspace
- Zentrale Testdaten- und Parametrisierungslogik: Redis
- Ausfuehrung: Agenten mit k6 und JMeter als Lastgeneratoren
- Lokale KI-Unterstuetzung: RAG plus Ollama

## Lokale KI-Unterstuetzung

luprunner ist so ausgelegt, dass lokale KI-Unterstuetzung nicht nur punktuell, sondern als echte Assistenzschicht innerhalb der zentralen App genutzt werden kann.

Dabei sind zwei Bausteine wichtig:

- `lokales RAG`: kontextbezogene Unterstuetzung auf Basis der vorhandenen Projektartefakte
- `lokales Ollama-LLM`: sprachliche und analytische Assistenz fuer Konfiguration, Daten und Auswertung

### Lokales RAG

Das lokale RAG kann als Wissensschicht ueber vorhandene Artefakte genutzt werden, zum Beispiel ueber:

- Recordings und Replay-HARs
- Flows und Intermediate Code
- generierte oder vorhandene Skripte
- Testdatenstrukturen und Bearbeitungsschritte
- Ergebnisse frueherer Testlaeufe
- Fehlersituationen und auffaellige Testereignisse

Dadurch kann die App kontextbezogene Hilfestellung geben, ohne dass Projektwissen erst manuell zusammengesucht werden muss.

### Lokales Ollama

Das lokale Ollama-LLM ist als aktiver Supporter innerhalb der App vorgesehen.

Besonders wichtig ist das fuer:

- Unterstuetzung bei der Konfiguration von Lasttests
- Hilfe bei der Modellierung und Plausibilisierung von Flows
- Unterstuetzung bei der Autokorrelation von Skripten
- Erzeugung synthetischer Testdaten
- Ableitung sinnvoller Parametrisierungen
- Analyse von Test Runs
- Unterstuetzung bei der Einordnung von Fehlern, Ausreissern und Auffaelligkeiten
- Hilfe bei der Interpretation von Messdaten und Reports

### Zielbild der KI-Unterstuetzung

Die lokale KI soll nicht die Fachlogik ersetzen, sondern die Anwender bei typischen Arbeitsaufgaben unterstuetzen, zum Beispiel:

- Konfigurationen vorschlagen oder validieren
- bei Testdaten auf Luecken, Inkonsistenzen oder Verbesserungspotenziale hinweisen
- aus Testlaufdaten moegliche Engpaesse oder Fehlerursachen herausarbeiten
- Auffaelligkeiten in Logs, Fehlermeldungen und Messdaten zusammenfassen
- Zusammenhaenge zwischen Recordings, Flows, Skripten und Ergebnissen schneller sichtbar machen

Die KI-Unterstuetzung bleibt dabei vollstaendig in die zentrale App eingebettet.
Die eigentliche Last wird weiterhin auf den Agenten erzeugt, waehrend RAG und Ollama als lokale Assistenz fuer Erstellung, Pflege, Auswertung und Fehlersuche dienen.

## Aktueller Refactoring-Fokus

Der laufende Umbau richtet das Projekt auf:

- standardisierte Workspace-Strukturen
- Teststaende statt Git-zentrierter Anwendersprache
- spaetere Teamfaehigkeit ueber zentrale Team-Staende
- saubere Migration bestehender Workspaces

Die laufende Architekturvorbereitung ist in folgenden Dateien dokumentiert:

- [`architecture/WORKSPACE_TESTSTAND_REFACTOR_PLAN.md`](file:///Users/alexeyziganow/lup-runner_trae/architecture/WORKSPACE_TESTSTAND_REFACTOR_PLAN.md)
- [`.agents/PROJECT_STATE.md`](file:///Users/alexeyziganow/lup-runner_trae/.agents/PROJECT_STATE.md)

## Hinweise fuer das zentrale Repo

Beim Einchecken in ein zentrales Repo sollte gelten:

- Das Projekt-Repo beschreibt die Anwendung und ihre Regeln.
- Workspace-Repos enthalten konkrete fachliche Testartefakte.
- Projektcode und Workspace-Inhalte bleiben konzeptionell getrennt.
- Die Anwenderoberflaeche spricht in Lasttest-Begriffen, auch wenn intern Git genutzt wird.
- Die zentrale App bleibt der Ort fuer Recordings, Flow-Konfiguration, Ressourcensteuerung, Agentenverwaltung und Teststart.
