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

Die README ist so vorbereitet, dass die wichtigsten Produktansichten spaeter als echte Screenshots im Repo eingebunden werden koennen.
Die folgenden Ansichten sind fachlich besonders relevant:

- Flow-Editor mit visuellem Request- und Knotendesign
- JMeter-Baum mit visueller Bearbeitung und XML-Code-Sicht
- Recording-to-Flow-Wizard fuer die Pipeline von HAR bis Flow
- Lastkurven- und Timeline-Ansicht fuer die Analyse einzelner Lastszenarien
- Lastprofil- und Kapazitaetsansicht mit Skriptverteilung und Ressourcenbedarf
- SQL-Studio und Testdaten-Pools fuer Parametrisierung und Datenpflege
- Testziele, Lastprofile und Abbruchkriterien fuer standardisierte Lastklassen
- Agenten-Cluster und verteilte Executor-Gruppen mit Rollen, Bandbreiten und Kapazitaeten
- Kalenderansicht fuer geplante Lasttests, Reservierungen und Testfenster
- Lokale KI- und Ollama-Konfiguration fuer Assistenz, Analyse und Datenunterstuetzung
- HAR-Auto-Filter und Bereinigungsregeln fuer die automatische Reduktion von Ballast
- Korrelations-Regelkatalog mit Herstellerpaketen, Extraktoren und eigenen Regeln
- Komplette Studio-Ansicht mit Projektbaum, JMeter-Editor, Komponentenbibliothek und Output-Bereich

Vorgesehene Bilddateien im Repo:

- `assets/images/flow-editor-overview.png`
- `assets/images/jmeter-visual-tree.png`
- `assets/images/recording-to-flow-wizard.png`
- `assets/images/load-curves-and-timeline.png`
- `assets/images/load-profile-capacity-view.png`
- `assets/images/sql-studio-testdata-pools.png`
- `assets/images/test-targets-and-load-profiles.png`
- `assets/images/agent-cluster-and-distributed-executors.png`
- `assets/images/test-calendar-and-reservations.png`
- `assets/images/local-ollama-settings.png`
- `assets/images/har-auto-filter-rules.png`
- `assets/images/correlation-rules-catalog.png`
- `assets/images/studio-shell-jmeter-editor.png`

Empfohlene Bildunterschriften:

- `Flow-Editor zur Modellierung und Korrelation von Request-Ketten`
- `JMeter-Baum mit visueller Navigation, Komponentenauswahl und Detailbearbeitung`
- `Wizard fuer den Weg von der Primaer-Aufnahme ueber Replay bis zur Flow-Transpilierung`
- `Lastkurven- und Timeline-Ansicht fuer die Analyse von VU-Verlaeufen und Szenario-Phasen`
- `Kapazitaets- und Lastprofilansicht mit VU-Verteilung, Skript-Offsets und Ressourcenbedarf`
- `SQL-Studio und Testdaten-Pools zur lokalen Pflege und Parametrisierung von Testdaten`
- `Testziele, Lastprofile und SLA-nahe Kriterien fuer verschiedene Lastklassen wie Load, Stress, Spike oder Soak`
- `Cluster- und Agentenansicht fuer verteilte Lastgeneratoren mit Executor-Typen, Kapazitaet und Gruppensteuerung`
- `Kalender und Planungsansicht fuer Testfenster, automatische Starts und belegte Ressourcen`
- `Lokale Ollama-Konfiguration fuer datenschutzkonforme Assistenz in Konfiguration, Analyse und Fehlerauswertung`
- `HAR-Auto-Filter fuer statische Assets, Tracking-Domains und Bereinigungsregeln im Recording-Import`
- `Korrelations-Regelkatalog fuer Microsoft, Oracle, SAP, Java, OAuth und eigene Extraktionsregeln`
- `Zentrale Studio-Oberflaeche mit Projektstruktur, Skriptverwaltung, visuellem JMeter-Baum und Komponentenbibliothek`

### Screenshots

Flow-Modellierung und Recording-Pipeline:

![Flow-Editor zur Modellierung und Korrelation von Request-Ketten](assets/images/flow-editor-overview.png)

![Wizard fuer den Weg von der Primaer-Aufnahme ueber Replay bis zur Flow-Transpilierung](assets/images/recording-to-flow-wizard.png)

![HAR-Auto-Filter fuer statische Assets, Tracking-Domains und Bereinigungsregeln im Recording-Import](assets/images/har-auto-filter-rules.png)

![Korrelations-Regelkatalog fuer Microsoft, Oracle, SAP, Java, OAuth und eigene Extraktionsregeln](assets/images/correlation-rules-catalog.png)

Studio und Executor-nahe Bearbeitung:

![JMeter-Baum mit visueller Navigation, Komponentenauswahl und Detailbearbeitung](assets/images/jmeter-visual-tree.png)

![Zentrale Studio-Oberflaeche mit Projektstruktur, Skriptverwaltung, visuellem JMeter-Baum und Komponentenbibliothek](assets/images/studio-shell-jmeter-editor.png)

Lastprofile, Cluster und Planung:

![Testziele, Lastprofile und SLA-nahe Kriterien fuer verschiedene Lastklassen wie Load, Stress, Spike oder Soak](assets/images/test-targets-and-load-profiles.png)

![Lastkurven- und Timeline-Ansicht fuer die Analyse von VU-Verlaeufen und Szenario-Phasen](assets/images/load-curves-and-timeline.png)

![Kapazitaets- und Lastprofilansicht mit VU-Verteilung, Skript-Offsets und Ressourcenbedarf](assets/images/load-profile-capacity-view.png)

![Cluster- und Agentenansicht fuer verteilte Lastgeneratoren mit Executor-Typen, Kapazitaet und Gruppensteuerung](assets/images/agent-cluster-and-distributed-executors.png)

![Kalender und Planungsansicht fuer Testfenster, automatische Starts und belegte Ressourcen](assets/images/test-calendar-and-reservations.png)

Testdaten und lokale KI:

![SQL-Studio und Testdaten-Pools zur lokalen Pflege und Parametrisierung von Testdaten](assets/images/sql-studio-testdata-pools.png)

![Lokale Ollama-Konfiguration fuer datenschutzkonforme Assistenz in Konfiguration, Analyse und Fehlerauswertung](assets/images/local-ollama-settings.png)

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

- [`WORKSPACE_TESTSTAND_REFACTOR_PLAN.md`](file:///Users/alexeyziganow/lup-runner_trae/WORKSPACE_TESTSTAND_REFACTOR_PLAN.md)
- [`.agents/PROJECT_STATE.md`](file:///Users/alexeyziganow/lup-runner_trae/.agents/PROJECT_STATE.md)

## Hinweise fuer das zentrale Repo

Beim Einchecken in ein zentrales Repo sollte gelten:

- Das Projekt-Repo beschreibt die Anwendung und ihre Regeln.
- Workspace-Repos enthalten konkrete fachliche Testartefakte.
- Projektcode und Workspace-Inhalte bleiben konzeptionell getrennt.
- Die Anwenderoberflaeche spricht in Lasttest-Begriffen, auch wenn intern Git genutzt wird.
- Die zentrale App bleibt der Ort fuer Recordings, Flow-Konfiguration, Ressourcensteuerung, Agentenverwaltung und Teststart.
