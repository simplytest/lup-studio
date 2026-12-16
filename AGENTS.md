# luprunner – Permanente Entwicklungs- & Clean-Code-Anweisungen

Dieses Dokument gilt verbindlich für alle zukünftigen Entwicklungen und Interaktionen in diesem Projekt.

---

## 1. Frontend-Komponenten: Strikte Clean-Code-Trennung (HTML in Templates)

**Grundsatz:**
Befindest du dich in einer Komponente (`src/frontend/components/**`) oder erstellst/bearbeitest du eine solche:
1. **Prüfen:** Entspricht die Komponente dem Clean-Code-Standard bzgl. strikter Trennung von HTML und JS?
2. **Kein Inline-HTML:** Es darf kein mehrzeiliges HTML-Markup direkt im Controller (`<component>.js`) inline stehen (z. B. `modal.innerHTML = \`...\`` oder komplexe Template-Strings).
3. **Refactoring:**
   - Falls Inline-HTML vorgefunden wird: Den Benutzer kurz informieren / rückfragen und das HTML sofort in eine dedizierte `<component>.template.js` Datei auslagern.
   - Die Template-Datei (`<component>.template.js`) exportiert reine Renderfunktionen (z. B. `render<Component>Template({ ... })`), die HTML-Strings liefern und dynamische Strings per `escapeHtml` absichern. Sie enthält **keinerlei DOM-Zugriffe, keine Event-Listener und keine Business-Logik**.
   - Der Controller (`<component>.js`) importiert die Template-Funktion und übernimmt ausschließlich Event-Listener, State, DOM-Selektoren und API-Calls.

---

## 2. Save As: Kochrezept (HAR-Rezept) immer mitkopieren

**Grundsatz:**
Wird ein Lasttest-Skript oder eine Datei per "Save As" (Speichern unter...) neu angelegt:
1. **Rezept-Übernahme:**
   - Wurde das Skript aus einer HAR-Datei generiert, **muss das Kochrezept** (`har_recipe` in `script_options_json` und `<stem>.har.recipe.json` auf der Festplatte) **vollständig mitkopiert** werden.
   - Sollte das Rezept in der Datenbank fehlen, muss ein automatischer Disk-Fallback (`<orig_stem>.har.recipe.json`) greifen.
2. **Rezept-Felder aktualisieren:**
   - `target_script_name` auf den neuen Dateinamen setzen.
   - `generated_content_hash` neu als SHA-256 über den neuen Skript-Inhalt berechnen.
   - Die Original-HAR-Verknüpfung (`source_har_id`, `source_har_file`) bleibt erhalten, sodass das Skript jederzeit im HAR Studio mit den gleichen Filtern nachjustiert und regeneriert werden kann.
3. **Begleitdateien mitsichern:**
   - Companion-Dateien (`<stem>.har`, `<stem>.original.har`, `<stem>.events.json`, `<stem>.har.manifest.json`) werden synchron für den neuen Dateinamen angelegt.

---

## 3. Test-Disziplin

- **Keine eigenmächtigen Tests:** Wenn der Benutzer anweist *"nicht testen bescheid sagen ich test"*, dürfen **keine** Testsuiten oder Testläufe ausgeführt werden.
- Stattdessen nur Syntaxvalidierung (`node --check`, `python3 -m py_compile`) durchführen und den Benutzer informieren.

---

## 4. UI- & Styleguide-Richtlinien (Layout, Farben, Splitter, Minimalismus)

**Grundsatz:**
Für alle Ansichten, Komponenten und Layout-Entwicklungen in luprunner gelten verbindlich folgende Vorgaben:

1. **Pastellfarbene Schnelltasten & Header-Farben:**
   - **Activity Bar (ganz links):** Schnelltasten besitzen individuelle, harmonische Pastellfarben im Hintergrund.
   - **Oberster Header:** Der über eine Schnelltaste ausgewählte Bereich überträgt seine spezifische Hintergrundfarbe **ausschließlich auf den obersten Haupt-Header** (`.app-header`).
   - **Neutrale Teilbereichs-Header:** Alle anderen Header (Sidebar links, Editor/Arbeitsbereich Mitte, Inspector/Details rechts, Output/Log unten) bleiben **farblich neutral**, sind jedoch **immer etwas dunkler als die jeweiligen Inhalte**, um sie visuell klar und sauber abzugrenzen.

2. **Einheitliche 4-Bereiche-Architektur:**
   Jeder Funktionsbereich folgt immer demselben logischen Aufbau:
   - **Links:** Immer der **Tree View** (hierarchische Navigation / Baumansicht).
   - **Mitte:** Immer der **Editor** bzw. der zentrale Arbeitsbereich.
   - **Rechts:** Falls notwendig **Hilfsfunktionen, Details oder Inspector**.
   - **Unten:** Immer **Log und Ausgabe** (Output Panel).

3. **Dynamische Splitter & Ein-/Ausklappbarkeit:**
   - Alle Teilbereiche sind mit **interaktiven Splittern** (Drag & Drop) ausgestattet, um die Breiten/Höhen flexibel anpassen zu können.
   - Die Bereiche **links, rechts und unten sind jederzeit ein- und ausklappbar**.
   - **Toggle per Schnelltaste:** Ein zweiter Klick auf die bereits aktive Schnelltaste ganz links blendet die linke Sidebar ein bzw. aus.

4. **Editor-Synchronisation & Auto-Close:**
   - Geöffnete Editoren laufen synchron zum Zustand des Datenbestands.
   - Wird eine Datei, ein Skript oder eine Entität gelöscht, schließt sich der zugehörige Editor automatisch.

5. **Visueller Minimalismus ("Weniger ist mehr"):**
   - Oberflächen dürfen nicht überladen wirken. Weniger UI-Ballast, damit die **wichtigen Kerninformationen sofort ins Auge springen** und nicht im Rauschen untergehen.

6. **Kontrast & Theme-Unterstützung (Dark / Light Mode):**
   - Höchste Aufmerksamkeit auf barrierefreie Kontraste in Texten, Icons und Badges.
   - Der integrierte Umschalter zwischen **dunklem und hellem Modus** muss in allen Komponenten und Headern fehlerfrei greifen.

7. **Zentrales CSS (`main.css`) – Keine Formatierung im Code:**
   - Das gesamte Layout wird durchgängig über CSS-Klassen und semantische CSS-Variablen in `main.css` abgedeckt.
   - **Keine ad-hoc Formatierungen oder Inline-Styles** (`style="..."`) direkt im JavaScript- oder HTML-Code.

8. **Strikte Trennung von Code und HTML:**
   - Controller (`<component>.js`) für Logik, State, Events und API-Calls.
   - Templates (`<component>.template.js`) für reines Markup, abgesichert per `escapeHtml`.

9. **Kompaktheit, Verzicht auf Modale & Bevorzugung von Inline-Editoren:**
   - **Verzicht auf unnötige modale Dialoge:** Wo immer möglich, Eingaben und Zuweisungen direkt im Kontext der Arbeitsfläche vornehmen, anstatt den Arbeitsfluss durch Modale zu blockieren.
   - **Kompakte Darstellung ("Dense Layout"):** Schlanke Zeilenhöhen, minimiertes Padding und platzsparende Badges, damit auch bei vielen Elementen maximale Übersicht ohne ständiges Scrollen herrscht.
   - **Inline-Editoren & Zeilen-Aktionen:** Eigenschaften (wie Gruppen, Netzanbindung, Notizen, Backlog-Tasks) direkt inline in Tabellenzeilen/Listen editierbar machen (z. B. Inline-Dropdowns, Click-to-Edit, Aktions-Dropdown). Dadurch kann der rechte Detail-Inspector standardmäßig geschlossen bleiben und die gesamte Bildschirmbreite steht zur Verfügung.

---

## 5. SPOC-Projektprofil & Agenten-Setup

- **Typ / Komplexität:** Stufe 3 – Komplex / Multi-Stack / Client-Server (`Electron`, Vanilla JS Studio, Shared Flow IR/Compiler, FastAPI/PostgreSQL/Redis/InfluxDB, Local Agent + k6/JMeter/Chromium CDP)
- **Lokales Git:** Aktiv (`.git` + `.gitignore`, kein automatischer Push)
- **Festgelegte Projekt-Agenten (intern über SPOC, disjunkte Dateibereiche):**

| Rolle | Verantwortlichkeit / Scope | Modell | Rechte |
| :--- | :--- | :--- | :--- |
| `codebase-scout` | Codebase-Analyse, Call-Flows & Dateisuche | `flash` | Read-only |
| `frontend-studio` | UI-Komponenten, Templates & CSS (`src/frontend/**`) | `inherit` | Write |
| `flow-compiler` | Flow IR, Transpiler, Autokorrelation, k6/JMeter-Compiler (`src/shared/**`) | `inherit` | Write |
| `backend-core` | FastAPI-API, DB/Services, Git-Workspace, Planung & LLM (`src/backend/**`) | `inherit` | Write |
| `desktop-agent` | Electron-Shell/IPC, Agent, Executors & CDP (`electron/**`, `src/agent/**`) | `inherit` | Write |
| `security-auditor` | Schwachstellen-Analyse & exakte Lokalisierung (Web & Client/Server) | `inherit`/`pro` | Read-only |
| `test-spezialist` | `pytest-bdd` / `.mjs`-Tests (auf Zuruf; Testlauf nur nach Freigabe) | `inherit` | Write (`tests/**`) |
| `sphinx-dokumenter` | Sphinx-`.rst`-Hilfe in `docs/` (auf Zuruf, DE/EN) | `inherit` | Write (`docs/**`) |

- **Handoffs & Standards:**
  - **Test-Queue:** `tests/.test-handoff.md` | **Befehl:** `.venv/bin/python3 -m pytest tests/`
  - **Sphinx-Queue:** `docs/.sphinx-handoff.md` | **Format:** `.rst` (`docs/`)
  - **Code-Qualität:** Code, Bezeichner, kurze Zweck-Kommentare und Tests konsequent auf **Englisch** (UI-Texte nach Projekt/i18n); DRY, kein Dead Code, kleine fokussierte Dateien (keine Monolithen), geringe zyklomatische Komplexität, hohe Testabdeckung.
  - **Security-Gate:** Nach Änderungen an Web-/Client/Server-Schichten prüft der Read-only-`security-auditor`.
