Glossar
=======

Einheitliche Begriffe über alle Architektur- und Spezifikationsdokumente
hinweg. Das Glossar ist als **Soll/Zielbild** eingeführt: Es legt die
verbindliche Terminologie fest. Wo ein Begriff vom aktuellen
Umsetzungsstand abweicht, ist das ausdrücklich vermerkt (siehe
`Umsetzungsstand & Abweichungen`_).

Artefakte & Testobjekt
----------------------

.. list-table::
   :header-rows: 1
   :widths: 22 78

   * - Begriff
     - Erläuterung
   * - **SUT**
     - *System Under Test* – das zu testende System (Backend-owned, mit
       Basis-URLs/Versionen).
   * - **Recording**
     - Browser-Aufzeichnung im Electron-Frontend; zeichnet **immer Events**
       mit auf (Basis der Autokorrelation). Eigener Ordner.
   * - **HAR**
     - *HTTP Archive* – führendes Artefakt eines Recordings.
       Fragmente/Metadaten sind regenerierbare Ableitungen.
   * - **Flow**
     - Ablaufbeschreibung; kann aus HAR oder eigenständig entstehen.
   * - **Skript**
     - Ausführbares Lasttest-Skript, engine-spezifisch (**k6** oder
       **JMeter**).
   * - **Rezept**
     - **Angewandte Filter auf eine HAR** (Filter-Schicht zwischen HAR und
       Flow); eigenständig & wiederverwendbar.
   * - **Szenario**
     - Kombination von Skript(en) + Konfiguration (Lastprofil,
       Transaktions-Scope, Antwortzeitklassen); wird mit einer Reservierung
       verknüpft.
   * - **Testdaten**
     - Datensätze für parametrisierte Requests; zentrale **Master-Pools**.

**Artefakt-Kette:** ``Recording → HAR → Flow → Skript → Szenario``
(jede Stufe eigenständig).

Lasttest-Modell
---------------

.. list-table::
   :header-rows: 1
   :widths: 22 78

   * - Begriff
     - Erläuterung
   * - **Request**
     - Einzelner Aufruf der SUT (Methode + URL + Response); kleinste
       Mess-Einheit.
   * - **Transaktion**
     - Fachliche Klammer über **1..n Requests** (z. B. „Checkout");
       Bezugspunkt für Klassen und SLAs.
   * - **Antwortzeitklasse**
     - Pro Transaktion definierte Schwellen ``T`` / ``4T``: *Satisfied*
       (``≤ T``), *Tolerating* (``T..4T``), *Frustrated* (``> 4T`` oder
       Fehler).
   * - **APDEX**
     - Score ``(Satisfied + Tolerating/2) / Total`` (0..1);
       Klassenverhältnis fix **4 : 1** (``F = 4T``).
   * - **SLA**
     - *Service Level Agreement* – Menge **messbarer Leistungsziele**
       (Perzentil/Durchschnitt/Apdex/Fehlerrate/Durchsatz) je Transaktion.
   * - **VU**
     - *Virtual User* – simulierter Nutzer; Basis der Kapazitätsrechnung.
   * - **Pre-Flight**
     - Gate vor dem Run: alle Szenario-Skripte müssen für ihre aktuelle
       Revision positiv lokal getestet sein.
   * - **``tested_hash``**
     - Content-Hash der zuletzt positiv getesteten Skript-Fassung (bindet
       den Teststatus an die Revision).

Ausführung & Infrastruktur
--------------------------

.. list-table::
   :header-rows: 1
   :widths: 22 78

   * - Begriff
     - Erläuterung
   * - **Agent**
     - Ein Daemon pro Maschine (Server-Knoten **oder** lokaler Sidecar);
       registriert sich mit **Capabilities**.
   * - **Executor**
     - Vom Agent gestartete Engine-Instanz (k6/JMeter) in eigenem,
       isoliertem Ordner.
   * - **Capabilities**
     - Vom Agent gemeldete Hardware-/Engine-Fähigkeiten (CPU, RAM,
       installierte Engines).
   * - **Clearinghouse**
     - Mehrstufiges Aufräumen alter Run-Ordner: ``T1`` gzip → ``T2``
       löschen (nach erfolgreichem Transfer).
   * - **Run**
     - Ein konkreter Testlauf.
   * - **Run-Snapshot**
     - Immutable Ausführungs-Kopie des exakten Revisionsstands
       (Copy-on-Run).
   * - **``commit_sha`` / ``artifact_hash``**
     - Verheiratung des Snapshots mit dem Git-Stand (Reproduzierbarkeit).
   * - **Kapazität**
     - Berechneter Bedarf an VUs → Executoren → Agenten (Frontend
       kalkuliert, Backend reserviert).
   * - **Reservierung**
     - Pflicht vor jedem Run: SUTs + Agenten + **≥ 1 Person**; liefert
       ``reservation_id``.
   * - **``reservation_id``**
     - Backend-vergebene ID der Reservierung; verknüpft Szenario ↔ Run
       (Hard Gate).

Daten & Metriken
----------------

.. list-table::
   :header-rows: 1
   :widths: 22 78

   * - Begriff
     - Erläuterung
   * - **``live_agg``**
     - Aggregierte Sekundenmetriken (live, zentral) – **nur** für die
       Live-Ansicht.
   * - **``final_raw``**
     - Rohdaten (final) – **einzige** Quelle für Reports & SLA-Bewertung.
       Retention 360 Tage.
   * - **Retention**
     - Aufbewahrungsdauer: ``live_agg`` transient · ``final_raw`` **360
       Tage** · PostgreSQL-Run-/Report-Metadaten **360 Tage**.
   * - **Master-Pool**
     - Zentrale Testdaten-Vorräte (Owner: **Redis**); zugehörige
       Schemata/Regeln in PostgreSQL.

Plattform & Zugriff
-------------------

.. list-table::
   :header-rows: 1
   :widths: 22 78

   * - Begriff
     - Erläuterung
   * - **Workspace**
     - **Virtuelle Overlay-Schicht** über dem Dateisystem: lokale Dateien
       (Eigentümer **Git**) und Remote-DB-Entitäten (Eigentümer **DB**)
       erscheinen transparent in **einem** Baum. ``workspace.json`` = schlanker
       Index (**nur** technische Felder + ``display_name``, **keine** Rohdaten,
       **keine** fachlichen Properties inline).
   * - **Physischer Dateiname**
     - Stabiler Dateiname/Pfad als Referenzanker im Index; **separat** von der
       **UUIDv7**-``id`` und **nie** in der Anzeige sichtbar.
   * - **Anzeigename** (``display_name``)
     - Lesbares Label im Workspace; reine Anzeige, ändert nie den Pfad
       (Dateiname ≠ Anzeigename). **Keine** GUIDs in der Anzeige.
   * - **RBAC**
     - Feingranulares Rechtemodell ``Domäne:Aktion`` → Rollen → Nutzer;
       Default-Deny.
   * - **Session**
     - Revozierbares Server-Session-Token (opak, in PostgreSQL).
   * - **Bootstrap**
     - Erst-Registrierung des Administrators; Endpoint schließt sich nach
       Anlage des ersten Admins.
   * - **Audit-Log**
     - Vollständiges, append-only Änderungsprotokoll
       (``audit_events``, Backend-owned in PostgreSQL): wer/wann/was
       geändert.

Workspace-Architektur (Overlay, gesetzt)
----------------------------------------

Fachliche Festlegungen aus ``architecture/RULES_AND_SPECIFICATIONS.md`` §11
(gesetzt/verbindlich).

.. list-table::
   :header-rows: 1
   :widths: 26 74

   * - Begriff
     - Erläuterung
   * - **Overlay**
     - Leitbild des Workspace: lokale Dateien und Remote-Entitäten in **einem**
       Baum; Remote-Knoten werden nur **referenziert** (``{type, ref_id}``),
       niemals kopiert.
   * - **Single Writer**
     - Pro Knoten/Store genau **ein** schreibender Eigentümer: **Git** =
       Workspace-Dateien, **PostgreSQL** = Team-Metadaten/Status/Referenzen/
       zentrale Entitäten, **Redis** = Pools, **InfluxDB** = Metriken.
   * - **Index** (``workspace.json``)
     - Zentraler, schlanker Index im Workspace-Root; nur technische Felder +
       ``display_name``: ``type``, ``id`` (**UUIDv7**), **SHA-256** je Artefakt,
       Dateiname/Pfad, ``folder_id``, Git-Stand, DB-Verweise, ``portable``.
       **Keine** Rohdaten, **keine** fachlichen Properties inline (Rezepte/
       Parameter = lokale Git-Dateien, fachliche Metadaten = DB).
   * - **``$schema_version``**
     - Version des Index-Schemas; Zielbild **``4.0``**. Beim Lesen werden ältere
       Stände **automatisch und idempotent** migriert (``3.1`` → ``4.0``).
   * - **``portable``**
     - Flag je Workspace (**Default aus**; geführt im Manifest + DB-Spiegel).
       Zielbild: Nutzer-Branch ``homeoffice/<user>/<workspace>`` zur Nutzung
       auf mehreren Rechnern. Ist-Stand: Die Mehrrechner-Sync-Aktion ruft den
       Branch ab (Fast-Forward, kein Auto-Merge); lokale Änderungen werden
       über diese Aktion derzeit nicht in den Branch gepusht. Eine konfigurierte
       serverbasierte Team-Stand-Quelle ist Voraussetzung.
   * - **``.trash/``**
     - Papierkorb im Workspace: Löschen verschiebt Artefakt samt
       Begleitdateien dorthin (**reversibel**, **keine TTL**); per
       ``.gitignore`` ausgenommen und vom Reconcile ignoriert.
   * - **Team-Stand**
     - Fachliche Quelle für Workspace-Dateien. Sie kann lokal oder
       serverbasiert konfiguriert sein. Ein Remote-Austausch erfolgt nur beim
       serverbasierten Modus; „Änderungen veröffentlichen“ erstellt lokal einen
       Commit und pusht nur in diesem Modus.
   * - **Teststand**
     - Fachlich benannter Arbeits- oder Referenzstand der Workspace-Dateien.
       Im aktuellen Workspace wird ein Arbeitsstand intern als Git-Branch
       geführt; Fixieren ergänzt eine Referenz für reproduzierbare Vergleiche.
       Ein **Run** entsteht daraus als **immutable Snapshot** (Copy-on-Run)
       mit ``tested_hash``.
   * - **Referenzstand**
     - Fixierter Teststand, der als stabile Vergleichsbasis für Regressionen
       dient.
   * - **Arbeitskopie**
     - Separater Workspace-Ordner mit eigener Identität und frischem Git-
       Repository. Beim Anlegen werden Dateien kopiert, die bisherige
       Commit-Historie jedoch nicht übernommen.
   * - **Ungesicherte Änderungen** (Stände-Ansicht)
     - Änderungen, die ``git status --porcelain`` im Workspace meldet. Das
       Badge sagt nichts über ungespeicherte Inhalte eines einzelnen
       Editor-Tabs aus.
   * - **Remote-Knoten**
     - Read-only Knoten im selben Baum (Badge **„remote"** / **„geerbt"**);
       zentrale Admin-Entitäten sind sichtbar, aber **nicht editierbar**.
   * - **Konflikt (hash-basiert)**
     - Abweichung zwischen lokalem Stand und Backend wird **gemeldet und inline
       entschieden** – **kein** stilles Überschreiben.

Umsetzungsstand & Abweichungen
------------------------------

Das Glossar beschreibt die **Zielterminologie**. Die folgenden Punkte
weichen vom aktuellen Ist-Stand ab und sind **noch nicht implementiert**:

.. list-table::
   :header-rows: 1
   :widths: 30 35 35

   * - Begriff
     - Zielbild
     - Ist-Stand (Abweichung)
   * - **„IR"** (Intermediate Representation)
     - Ersetzt durch die Kette ``HAR → Flow → Skript`` + **Rezept** als
       Filter-Schicht.
     - IR ist derzeit noch aktiv im Code (``src/shared/flow/ir/``);
       Ablösung offen.
   * - **JWT**
     - **Nicht** verwendet – revozierbare Server-Sessions.
     - Derzeit JWT (HS256) + bcrypt im Backend.
   * - **Agent**
     - Ein Daemon pro Maschine, Auto-Registration + Capabilities.
     - Umsetzungsstand offen (kein eigener Agent-Dienst vorhanden).
   * - **``workspace.json``-Schema**
     - Zielbild ``$schema_version`` = ``4.0``: **UUIDv7**-``id``, **SHA-256** je
       Artefakt, **keine** fachlichen Properties inline.
     - Derzeit ``3.1`` (``workspace_manifest_service.py``); fachliche
       ``properties`` (description/tags/references/har_recipe) noch **inline**
       im Manifest; Migration auf ``4.0`` offen.
   * - **Overlay-Knoten & ``.trash/``**
     - Zielbild: Remote-DB-Entitäten **read-only** im selben Baum (Badge
       „remote"/„geerbt").
     - Remote-Knoten sind in der Workspace-Ansicht noch nicht umgesetzt.
       ``.trash/`` und das ``portable``-Flag sind davon unabhängige Funktionen.
   * - **Portable-Veröffentlichung**
     - Änderungen einer Portable-Arbeitskopie werden in den Nutzer-Branch
       gepusht; der Mehrrechner-Abgleich ist bidirektional.
     - Die UI-Sync-Aktion führt derzeit nur Fetch/Fast-Forward-Pull aus. Ein
       Aufruf zum Push in den Nutzer-Branch ist nicht an die UI/API angebunden.
