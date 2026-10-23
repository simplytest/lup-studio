---
description: luprunner – verbindliche Entwicklungs-, Clean-Code- und Design-Regeln
globs: ["src/frontend/**/*", "src/backend/**/*", "src/agent/**/*"]
alwaysApply: true
---

# luprunner – Trae Projektregeln

Verbindlich für alle Entwicklungen und Interaktionen in diesem Projekt. Konsolidiert aus `AGENTS.md`, `.agents/rules/frontend_clean_code.md`, `.gemini/rules/design_system.md` und `.github/instructions/frontend-css.instructions.md`. Gilt zusätzlich zu `AGENTS.md`.

---

## 1. Frontend-Komponenten: Strikte Trennung von HTML und JS

Befindest du dich in einer Komponente (`src/frontend/components/**`) oder erstellst/bearbeitest du eine solche:
1. **Prüfen:** Entspricht die Komponente dem Clean-Code-Standard (HTML isoliert in `<component>.template.js`)?
2. **Kein Inline-HTML:** Kein mehrzeiliges HTML-Markup direkt im Controller (`<component>.js`) – z. B. `modal.innerHTML = \`...\`` oder komplexe Template-Strings.
3. **Refactoring:** Bei vorgefundenem Inline-HTML den Benutzer kurz informieren und das HTML sofort in `<component>.template.js` auslagern.
   - Templates (`<component>.template.js`): reine Renderfunktionen (z. B. `render<Component>Template({ ... })`), liefern HTML-Strings, sichern dynamische Werte per `escapeHtml` ab. **Keine** DOM-Zugriffe, keine Event-Listener, keine Business-Logik.
   - Controller (`<component>.js`): importiert die Template-Funktion und übernimmt ausschließlich Event-Listener, State, DOM-Selektoren und API-Calls.

---

## 2. Save As: HAR-Kochrezept immer mitkopieren

Wird ein Lasttest-Skript oder eine Datei per "Save As" neu angelegt:
1. **Rezept-Übernahme:** Wurde das Skript aus einer HAR-Datei generiert, muss das Kochrezept (`har_recipe` in `script_options_json` und `<stem>.har.recipe.json` auf der Festplatte) **vollständig mitkopiert** werden. Fehlt das Rezept in der DB, greift der Disk-Fallback (`<orig_stem>.har.recipe.json`).
2. **Rezept-Felder aktualisieren:** `target_script_name` = neuer Dateiname; `generated_content_hash` = SHA-256 über den neuen Skript-Inhalt. Die Original-HAR-Verknüpfung (`source_har_id`, `source_har_file`) bleibt erhalten, damit das Skript im HAR Studio mit gleichen Filtern nachjustierbar bleibt.
3. **Begleitdateien:** `<stem>.har`, `<stem>.original.har`, `<stem>.events.json`, `<stem>.har.manifest.json` synchron für den neuen Dateinamen anlegen.

---

## 3. Test-Disziplin

- **Keine eigenmächtigen Tests.** Bei der Anweisung *"nicht testen bescheid sagen ich test"* dürfen **keine** Testsuiten oder Testläufe ausgeführt werden.
- Stattdessen nur Syntaxvalidierung (`node --check`, `python3 -m py_compile`) und den Benutzer informieren.

---

## 4. UI-/Styleguide: Layout, Farben, Splitter, Minimalismus

1. **Pastellfarbene Schnelltasten & Header:**
   - Activity Bar (ganz links): Schnelltasten mit individuellen, harmonischen Pastellfarben.
   - Oberster Haupt-Header (`.app-header`) übernimmt **ausschließlich** die Hintergrundfarbe des gewählten Bereichs.
   - Alle anderen Header (Sidebar, Editor, Inspector, Output) bleiben **farblich neutral**, aber **immer etwas dunkler als ihr Inhalt**.
2. **Einheitliche 4-Bereiche-Architektur:** Links Tree View · Mitte Editor/Arbeitsbereich · Rechts Inspector/Details (falls nötig) · Unten Log/Ausgabe (Output Panel).
3. **Dynamische Splitter & Ein-/Ausklappbarkeit:** Alle Teilbereiche per Drag-&-Drop-Splitter anpassbar; links, rechts und unten jederzeit ein-/ausklappbar. Zweiter Klick auf die aktive Schnelltaste toggle-t die linke Sidebar.
4. **Editor-Synchronisation & Auto-Close:** Editoren laufen synchron zum Datenbestand; beim Löschen einer Datei/Entität schließt sich der zugehörige Editor automatisch.
5. **Visueller Minimalismus:** „Weniger ist mehr" – Kerninformationen müssen sofort ins Auge springen.
6. **Kontrast & Theme:** Barrierefreie Kontraste in Texten, Icons, Badges; Dark-/Light-Umschalter muss in allen Komponenten und Headern fehlerfrei greifen.
7. **Zentrales CSS (`main.css`):** Gesamtes Layout über CSS-Klassen und semantische CSS-Variablen in `src/frontend/styles/main.css`. **Keine** Inline-Styles (`style="..."`) und keine Ad-hoc-Formatierung im JS/HTML.
8. **Trennung von Code und HTML:** Controller für Logik/State/Events/API, Templates für reines Markup (`escapeHtml`).
9. **Kompaktheit & Inline-Editoren statt Modale:**
   - Unnötige modale Dialoge vermeiden – Eingaben direkt im Kontext der Arbeitsfläche.
   - Kompaktes Dense Layout: schlanke Zeilenhöhen, minimiertes Padding, platzsparende Badges.
   - Eigenschaften (Gruppen, Netzanbindung, Notizen, Backlog-Tasks) inline in Tabellenzeilen/Listen editierbar (Inline-Dropdown, Click-to-Edit, Aktions-Dropdown). Der rechte Inspector bleibt standardmäßig geschlossen.

---

## 5. Design System: Single Source of Truth

- **Kein Ad-hoc-Styling in Templates:** Keine willkürlichen Farb-/Hintergrund-Kombinationen (z. B. `bg-emerald-950/70 text-emerald-400`, `bg-purple-900/40`, `bg-rose-950/60`).
- Styling **ausschließlich** über zentrale Klassen in `src/frontend/styles/main.css` → garantiert fehlerfreien Dark-/Light-Mode.
- Neue Styles immer in `main.css`. Keine Inline-Styles, keine neuen Tailwind-Utility-Klassen in Templates.

**Buttons (`.btn`):** `.btn-primary` (Speichern/Generieren/Ausführen) · `.btn-secondary` (Abbrechen/Filter) · `.btn-danger` (Löschen/Not-Aus/Run abbrechen) · `.btn-warning` (Warnungen) · `.btn-icon` (Icon-Buttons). Größen `.btn-sm`, `.btn-md`.
→ Alle Aktionsbuttons verwenden `btn`; keine klassen wie `btn-open-har`, `btn-import-js`, `btn-save`; keine Eigenbauten wie `px-2 py-1 bg-...`. Icons/Beschriftungen ändern die Klasse nicht – icon-only Buttons bleiben `btn` und erhalten `aria-label`/`title`.

**Badges (`.badge`):** `.badge-indigo` (Info/Zähler/GET/Token) · `.badge-emerald` (Erfolg/2xx/POST) · `.badge-rose` (Fehler/4xx-5xx/DELETE/Tracker) · `.badge-amber` (Warnung/3xx/PUT/Cookies) · `.badge-slate` (neutral, Gruppenanzahl, Dateitypen).

**Tabs:** `.editor-tab` (Skript-Tabs) · `.panel-tab-btn` (Output-Panel-Haupt-Tabs) · `.vu-subtab-btn` (Protokoll/Performance/Konsole) · `.har-view-tab-btn` (HAR Studio). Tab-Steuerungen nutzen `tab`, nicht zusätzlich `btn`; aktiver Zustand **immer** über `.active`.

**Tabellen:** `.vu-metric-table` · `.vu-table-header` (hell im Light, dunkel im Dark) · `.vu-table-row` (Hover) · `.vu-cell-duration`/`.vu-col-avg` (starker Kontrast) · `.vu-bar-track` (Balken-Track).

**Weitere Pflichtklassen:** Felder → `field`; gerahmte Inhaltsbereiche → `panel`; Zustände ausschließlich `is-active`, `is-disabled`, `is-success`, `is-warning`, `is-error`; JS-Verhalten über IDs/`data-*`, nie über Styling-Klassen.

**Farb-/Surface-Variablen:** `--vscode-bg` (Arbeitsbereich) · `--vscode-sidebar` (Explorer) · `--vscode-panel-bg` (Output) · `--vscode-border` (Trennlinien).

---

## 6. Arbeitsregeln (Workflow)

- Vor dem Hinzufügen einer CSS-Klasse zuerst `src/frontend/styles/main.css` nach einer passenden bestehenden Komponente durchsuchen und diese wiederverwenden.
- Keine aktions-, view- oder dateityp-spezifischen CSS-Klassen anlegen; Unterschiede über Inhalt, Attribute und gemeinsamen Zustand ausdrücken.
- Eine gemeinsame Komponente nur dann erweitern, wenn sich Layout oder Interaktion tatsächlich unterscheidet und nicht über Inhalt/Zustand abbilden lässt. Bestehende Komponenten erweitern statt parallele Klassen anlegen.
- Bei Änderungen an einer View die dort bearbeiteten Elemente auf diese Klassen umstellen. Keine großflächige Migration anderer Views ohne Auftrag.
- Hilfe-Icons `(?)` direkt bei der Bezeichnung/dem Titel – nicht in Aktions-Button-Reihen.
- Header-Buttons ohne Text (nur Icons mit Tooltip/`title`), sofern nicht anders gefordert.
