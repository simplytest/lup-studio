# Spezifikation & Modell: Projekt- & Baumstruktur (`luprunner Project Model`)

Dieses Dokument definiert die hierarchische Organisation, Vererbungsmechanik, Klon-Logik und das Projekt-Backlog in `luprunner`.

---

## 1. Baumförmige Projekt-Hierarchie

Ein Projekt in `luprunner` ist als strukturierter Baum organisiert. Alle zugehörigen Entitäten liegen autark in einem gemeinsamen Projekt-Topf:

```text
📁 Projekt: E-Commerce Platform
├── ⚙️ Globale Konfiguration (Base-URLs, Default-Header, ENV-Vars, Timeouts, SSL)
├── 📝 Projekt-Backlog (Anforderungen, Notizen, Testideen, Aufgaben)
├── 📊 Testdaten-Pools (CSV/JSON/SQL Schemas, Pools, lokale Puffer)
├── 📜 Skript-Katalog (k6 Skripte)
│   ├── 📄 login_flow.js
│   │   ├── 🔧 Skript-spezifische Konfiguration (Überschreibt Teile der globalen Konfig)
│   │   └── 🕒 Versionen-Historie
│   ├── 📄 checkout_flow.js
│   └── 📄 search_catalog.js
├── 🎯 Lasttest-Konfigurationen (Szenarien / Workload-Profile)
│   ├── ⚙️ Peak-Load 50k VUs (Ramp-up, Plateau, Skript-Gewichtungen, Agent-Zuweisung)
│   └── ⚙️ Soak-Test 24h (Dauerläufer mit Thresholds)
└── 📈 Testläufe (Historie & Ergebnisse)
    ├── 🏁 Run #101 (Snapshot der damaligen Konfiguration + InfluxDB Metriken + Audit)
    └── 🏁 Run #102 (Snapshot der damaligen Konfiguration + InfluxDB Metriken + Audit)
```

---

## 2. Klonen, Umbenennen & Lebenszyklus (Deep-Copy Prinzip)

### 2.1 Deep-Copy beim Klonen
* Ein Projekt kann jederzeit vollständig geklont werden (z. B. als Template oder für unterschiedliche Testumgebungen wie *Staging* vs. *Pre-Prod*).
* **Was wird kopiert:**
  * ✅ Alle Skripte (echte Kopie des Codes, keine Referenzen).
  * ✅ Alle Konfigurationen (global und skriptspezifisch).
  * ✅ Alle Lasttest-Konfigurationen / Szenarien.
  * ✅ Alle Testdaten-Pools und Schemadefinitionen.
  * ✅ Das Projekt-Backlog.
* **Was wird NICHT kopiert:**
  * ❌ Historische Testläufe und Ergebnis-Metriken (das geklonte Projekt startet mit leerer Lauf-Historie).
* **Wichtige Garantie (Keine Referenzen / Alles in einem Topf):**
  * Änderungen im geklonten Projekt wirken sich niemals auf das Originalprojekt aus. Es gibt keine geteilten Referenzen.

### 2.2 Projekt-Verwaltungsoperationen
* **Umbenennen:** Aktualisiert Projektname und Pfade ohne Einfluss auf Skriptinhalte.
* **Löschen (Cascade):** Löscht das Projekt samt aller Kind-Elemente (Skripte, Szenarien, Pools, Läufe) sauber aus PostgreSQL und dem Master-Redis.
* **Export / Import:** Vollständiger Export des Projekts als JSON/ZIP-Bundle (z. B. für Git-Versionierung oder CI/CD-Pipelines).

---

## 3. Konfigurations-Vererbung & Kaskade

Eigenschaften kaskadieren hierarchisch von der globalen Projektebene bis zum einzelnen Skript-Aufruf:

```mermaid
flowchart TD
    GLOBAL["1. Globale Projekt-Konfiguration\n(z. B. BaseUrl: 'https://api.example.com', Timeout: 10s, ENV: {ENV: 'qa'})"]
    --> MERGE{"Hierarchischer Deep-Merge"}
    SCRIPT_CFG["2. Skript-spezifische Konfiguration\n(Überschreibt z. B. nur Timeout: 30s oder ergänzt ENV: {TRACE: 'true'})"]
    --> MERGE
    MERGE --> FINAL["3. Effektive Laufzeit-Konfiguration\n(Wird an k6 Runner übergeben)"]
```

* **Partielles Überschreiben (Deep Merge):**
  * Ein Skript muss nicht alle Eigenschaften neu definieren. Es kann selektiv einzelne Properties überschreiben (z. B. nur einen speziellen Header oder ein anderes Timeout), während alle anderen globalen Einstellungen unverändert geerbt werden.
* **Vollständiges Überschreiben:**
  * Einzelne Abschnitte (z. B. Thresholds oder Tags) können wahlweise erweitert oder komplett ersetzt werden.

---

## 4. Skripterstellung & Import-Strategien

Für maximale Flexibilität unterstützt der Skript-Katalog vier Wege, neue k6-Skripte anzulegen:

1. **Browser-Recording & Auto-Convert (VuGen Modus):**
   * Starten einer Ziel-URL im integrierten Browser, Aufzeichnen des Netzwerkverkehrs und automatische Konvertierung von HAR zu k6.
2. **HAR-Datei Import:**
   * Hochladen einer existierenden `.har`-Datei (aus Chrome/Firefox DevTools, Charles Proxy oder Fiddler) mit sofortiger Konvertierung in k6-Code.
3. **Erstellen from Scratch mit Standard-Boilerplate:**
   * Neues Skript anlegen, vorausgefüllt mit einer konfigurierbaren Vorlage (inklusive Imports, Optionen, Setup/Teardown-Funktionen und Standard-Checks).
4. **Import bestehender Skripte (Dateiupload / Copy-Paste):**
   * Importieren existierender `.js` / `.ts` k6-Dateien.
   * **Strikte Kopie:** Der Inhalt wird als eigenständiger Datensatz in die Datenbank übernommen – keine externe Referenzierung oder Verknüpfung zu externen Pfaden.

---

## 5. Integriertes Projekt-Backlog

Jedes Projekt besitzt ein eigenes **Backlog**, um Gedanken, Testanforderungen, Tickets und Optimierungsideen direkt im Kontext des Testprojekts festzuhalten:

* **Struktur eines Backlog-Eintrags:**
  * **Titel & Beschreibung (Markdown-fähig)**
  * **Status:** `Offen` (To Do), `In Bearbeitung` (In Progress), `Erledigt` (Done), `Verworfen` (Discarded)
  * **Typ:** `Anforderung` (Requirement), `Optimierung` (Optimization), `Bug / Korrelation` (Script Issue), `Notiz` (Note)
  * **Priorität:** `Hoch`, `Mittel`, `Niedrig`
  * **Verknüpfung:** Optional direkte Verlinkung zu einem spezifischen Skript oder Testdaten-Pool.

---

## 6. Ordner-Hierarchie für Skripte (Skalierung bis 80+ Skripte)

Bei großen Lasttest-Projekten mit 50 bis 100+ Transaktionen wird eine flache Liste unübersichtlich. Skripte können beliebig in logischen Ordnern gruppiert werden:

```text
📜 Skript-Katalog
├── 📁 auth/
│   ├── 📄 login.js
│   ├── 📄 oauth_refresh.js
│   └── 📄 logout.js
├── 📁 checkout/
│   ├── 📄 add_to_cart.js
│   ├── 📄 payment_stripe.js
│   │   └── 📦 payment_stripe.har (Gespeicherte HAR-Quelldatei)
│   └── 📄 order_confirmation.js
├── 📁 catalog/
│   ├── 📄 search.js
│   └── 📄 product_detail.js
└── 📄 healthcheck.js (Root-Ebene)
```

* **Auf-/Zuklappbare Baumstruktur:** Ordner können in der Sidebar interaktiv ein- und ausgeklappt werden.
* **Dateisystem-Spiegelung:** Ordner werden auf der lokalen Festplatte 1:1 als physische Unterverzeichnisse abgebildet (`scripts/<ordner>/<skript>.js`).
* **HAR-Kindelemente:** Unter aus HAR-Dateien importierten Skripten wird die Rohdatei als wiederverwendbares Child-Element (`Regenerieren`) geführt.

---

## 7. Lokales Git-Repository & Automatisches Boilerplate

Bei jeder Neuanlage oder Klonung eines Projekts erzeugt `luprunner` vollautomatisch ein autarkes Git-Repository auf der lokalen Festplatte (`projects_workspace/<project_id>/`):

### 7.1 Automatisch generierte Boilerplate-Dateien
1. **`.gitignore`:** Standard-Ausschlüsse für sensible Daten und Logs:
   ```gitignore
   .env
   *.secret
   *.log
   temp/
   reports/
   .cache/
   ```
2. **`README.md`:** Projektbeschreibung, Verzeichnisstruktur und lokale Ausführungsbefehle (`k6 run scripts/...`).
3. **`config.json`:** Globale Projektkonfiguration (Base-URLs, Default-Header, Umgebungsvariablen).
4. **Verzeichnisse:** `scripts/`, `data/`, `scenarios/`, `reports/`.
5. **Initialer Git-Commit:** Automatische Ausführung von `git init -b main` und Commit `chore: initial project boilerplate and repository setup`.

### 7.2 Git-Kontextmenü & Aktionen im Web Studio
Das Studio stellt eine integrierte Git-Leiste und Kontextmenüs bereit:
* **Git Status:** Anzeige des aktiven Branches (`🌿 main`) und Live-Status (`🟢 Sauber` vs. `🟡 n geänderte Dateien`).
* **Git Commit:** Änderungen mit Commit-Message direkt aus dem Studio committen.
* **Branch-Verwaltung:** Neue Branches anlegen und zwischen Branches wechseln.
* **Git Historie (Log):** Visuelle Anzeige der letzten Commits mit Hash, Autor, Datum und Message.
* **Git Diff:** Sofortiger Überblick über noch nicht committete Code-Änderungen.

---

## 8. Single Point of Truth (SPoT): DB-Release vs. Lokale Entwicklung

Zur Gewährleistung von 100 % Audit-Sicherheit und Stabilität trennt `luprunner` strikt zwischen **Entwicklung** und **Controller-Ausführung**:

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Performance Tester
    participant Disk as Lokale Platte & Git Repo
    participant Studio as VuGen Studio (1-VU)
    participant DB as PostgreSQL (SPoT)
    participant Ctrl as Lasttest Controller (50k VUs)
    participant Agents as Verteiltes k6 Agent Cluster

    Dev->>Disk: Skripte in Ordnern bearbeiten / HAR importieren
    Dev->>Disk: git commit -m "feat: correlation added"
    Dev->>Studio: 1-VU Probelauf (Sandbox-Validierung)
    Studio-->>Dev: Response, Latency, Assertions OK
    Dev->>Studio: "In DB freigeben (Release)"
    Studio->>DB: Unveränderlichen Snapshot speichern (v1.0.0, Git Hash, Skripte, Config)
    Note over DB: PostgreSQL ist Single Point of Truth!
    Dev->>Ctrl: Szenario starten mit Release v1.0.0
    Ctrl->>DB: Release-Bundle laden
    Ctrl->>Agents: Exaktes DB-Bundle an alle Cluster-Knoten verteilen
    Agents-->>Ctrl: 50.000 VUs Ausführung mit garantierter Reproduzierbarkeit
```

* **Entwickler-Freiheit:** Entwickler arbeiten blitzschnell auf der lokalen Platte mit Git.
* **Keine ungetesteten Stände im Cluster:** Versehentlich unfertige oder lokale Änderungen können niemals versehentlich einen 50.000-VU-Clusterlauf lahmlegen.
* **100 % Reproduzierbarkeit:** Jeder Testlauf speichert die exakte `release_id` und den Git-Commit-Hash. Selbst wenn das lokale Repository gelöscht oder geändert wird, ist der historische Testlauf bis aufs Bit auditierbar.
