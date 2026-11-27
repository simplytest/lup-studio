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

**UI-Detailkonventionen (Soll/Zielbild – noch nicht vollständig umgesetzt):**

10. **Icons & Labels:** Header-/Aktions-Buttons **nur Icon** (kein Text). Jeder Icon-Button hat **`aria-label` + `title`**. Hilfe `(?)` direkt am Label/Titel – nicht in der Aktions-Button-Reihe.
11. **Grundlayout (VS-Code-Muster):** Feste Zonen, jede **ein-/ausklappbar** und per **Splitter** größenveränderbar:
    - **Activity Bar** (ganz links): Schnellbuttons der Bereiche, nur Icons.
    - **Explorer** (links): Inhalte des aktiven Bereichs in **voller Höhe**.
    - **Arbeitsfläche** (Mitte): Karten/Editoren; mehrere Karten durch **Splitter** getrennt.
    - **Unteres Panel** (unten): Logs · Runs · Konsolen.
    - **Inspector** (rechts): **über Tabs** organisiert (z. B. „Snippets | Eigenschaften") – keine überlagerten/mehrspaltigen Bereiche.
12. **Automatisches Einklappen:** Bei komplexen Ansichten (z. B. HAR Studio, Testdaten, Recording-Wizard, Flow Studio) wird das untere Panel automatisch eingeklappt → maximaler vertikaler Arbeitsplatz.
13. **Gruppierung:** Schnellzugriffe/Aktivitäten semantisch nach **Verantwortungsebene** – Arbeit / Betrieb / Verwaltung.
14. **Namen & Anzeige:** **Keine technischen IDs (GUIDs)** in der Anzeige. Strikt trennen: **physischer Dateiname** (stabile ID) vs. **logischer Anzeigename** (Metadaten/`workspace.json`; Umbenennen ändert nie den Pfad). Von einer globalen Einstellung abgeleitete Werte als **„geerbt"** kennzeichnen.
15. **Interaktion:** Dateioperationen (Löschen, Verschieben) mit **inline-Feedback** – keine Browser-Popups/modal-Dialoge. Explorer folgt Desktop-Mustern: **Multi-Selektion** (Shift/Ctrl+Klick) + **Drag-and-Drop**. Entitäten funktional **unabhängig** (Recording, Rezept, Flow, Skript – je eigenständiger Einstiegspunkt).
16. **Wizards:** Jeder Schritt ist **überspringbar** (entitätsunabhängig). Regeln (Validation/Extraction) werden **gruppiert** gewählt und angewendet, nicht einzeln. **Autokorrelation** ist direkt im Schritt „Regeln & Filter anwenden" integriert.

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
- **Immer Feedback liefern (Regel):** Jede Nutzeraktion (Speichern, Generieren, Übernehmen, Annehmen/Ablehnen, Löschen, Fehler) gibt **sofort sichtbares Feedback** – Erfolg **und** Fehler. Im Frontend über `appHeader.showMessage(text, type, durationMs)` (Toast); zusätzlich ggf. ein Status-Banner im Inhaltsbereich. Kein Vorgang darf lautlos verpuffen.
- **Scroll-Position bei Re-Render erhalten (Regel):** Wird eine Ansicht per `container.innerHTML = ...` neu gerendert (z. B. nach Annehmen/Ablehnen/Bearbeiten), muss die **Scroll-Position des betroffenen Scroll-Containers** gemerkt (`scrollTop` vor dem Render lesen) und danach wiederhergestellt werden. Die Ansicht darf **nicht nach oben springen**.

---

## 7. Workspace-Architektur (gesetzt)

Verbindlich für alle Workspace-bezogenen Entwicklungen. Detailfassung → `architecture/RULES_AND_SPECIFICATIONS.md` §11.

- **Overlay-Leitbild:** Der Workspace ist eine virtuelle Overlay-Schicht über dem Dateisystem: **lokale Dateien (Eigentümer Git)** und **Remote-DB-Entitäten (Eigentümer DB)** erscheinen transparent in **einem** Baum. Remote-Knoten werden nur **referenziert** (`{type, ref_id}`), niemals kopiert.
- **Single Writer:** Git = zentrale und **einzige Wahrheit** für Workspace-Dateien; PostgreSQL = Team-Metadaten, **Status + Referenz** auf Git-Snapshot/-Branch, zentrale Entitäten; Redis = Pools; InfluxDB = Metriken. Pro Knoten genau ein Schreiber.
- **Index (`workspace.json`):** ein zentraler, **schlanker** Index im Root, **keine Rohdaten**. Nur technische Felder + `display_name`: `type`, `id` (**UUIDv7**), **SHA-256** je Artefakt, Dateiname/Pfad, `folder_id`, Git-Stand, DB-Verweise (`{type, ref_id}`), `portable`-Flag. **Keine** fachlichen Properties inline – Rezepte/Parameter = lokale Git-Dateien, fachliche Metadaten (Tags, Beschreibung) = DB.
- **Versionierung:** `$schema_version` = **4.0**; Lesen migriert ältere Stände **automatisch/idempotent**.
- **Neuanlage:** voller Standard (`git init -b main`, `.gitignore`, README, Standardordner, Starter-Skript, initiales Manifest, Initial-Commit). **`portable` default = aus.**
- **Klonen:** Arbeitskopie – neue UUID, **frisches** Git, Verweise neu gebunden, **keine** Historie.
- **Löschen:** in **`.trash/`** verschieben (**reversibel**, keine TTL, per `.gitignore` ausgenommen, vom Reconcile ignoriert); Index-Eintrag entfällt, Editor schließt. **Zentrale/Remote-DB-Entitäten darf nur der Admin löschen** – normale Nutzer nur referenzieren.
- **Team/Stände:** Austausch über **Remote-Git**; Teststand = **DB-Referenz** auf `commit_sha`/Branch; Run = **immutable Snapshot** (Copy-on-Run) mit `tested_hash`.
- **Konflikte:** **hash-basiert** melden und **inline** entscheiden – **kein stilles Überschreiben**.
- **Mehrere Rechner:** Flag `portable` (Manifest + DB-Spiegel) → DB-Eintrag + **Nutzer-Branch** `homeoffice/<user>/<workspace>`. Beim Sichern Hinweis „wird in Branch gepusht" (Meldung **abstellbar**, Portabilität **abschaltbar**). Login auf anderem Rechner: **automatischer Abgleich aller** zugeordneten Workspaces (**klonen** falls neu, **pullen** falls vorhanden). **Offline-tolerant** mit Hinweis und **Merge** nach Wiederverbindung.
- **Anzeige:** Remote-Knoten **read-only** im selben Baum mit Badge **„remote"/„geerbt"**; zentrale Admin-Entitäten sichtbar, aber nicht editierbar. Keine GUIDs in der Anzeige (Dateiname ≠ Anzeigename).

---

## 8. Handoff an Test- & Doku-Agent (verpflichtend)

Gilt bei **neuen Funktionen oder Designänderungen**, die im Rahmen eines **Auftrags des Nutzers** entstehen.

- **Test-Agent beauftragen:** Der Test-Agent erhält den **Auftrag**, die betroffenen Tests zu **erstellen bzw. zu aktualisieren (Refresh)** und ggf. neue BDD-Szenarien zu ergänzen.
- **Test-Disziplin bleibt:** Testläufe/Test-Suiten werden weiterhin **nur auf explizites Signal** des Nutzers ausgeführt (§3) – der Auftrag umfasst das Schreiben/Pflegen, **nicht** das eigenmächtige Ausführen.
- **Doku-Agent informieren:** Der Dokumentations-Agent erhält mindestens einen **Hinweis** (was ist neu/geändert, welche Bereiche betroffen), damit er schneller anknüpfen kann. Keine proaktive Doku-Erstellung.
- **Handoff-Notiz (Einstiegspunkt):** Änderungen werden fortlaufend in `.agents/PROJECT_STATE.md` (Abschnitt „Offene Handoffs") dokumentiert – gemeinsamer Einstiegspunkt für Test- und Doku-Agent.
- **Projekt-Gedächtnis:** Dauerhafte Konventionen/Leitplanken zusätzlich im Projekt-Gedächtnis (`project_memory.md`) festhalten.

---

## 9. Physische Workspace-Struktur & Explorer (gesetzt)

- **Workspace = Projekt = Projektordner.** Im Root liegen ausschließlich `workspace.json`, `README.md`, `config.json`, `.gitignore`, `.git/` sowie die statischen Standardordner.
- **Statische Standardordner (physikalisch, immer vorhanden):** `scripts/`, `recordings/`, `flows/`, `recipes/`, `testdata_local/`, `runs_local/`, `runs/`.
- **Rezepte** (`.har.recipe.json`) liegen **strikt als Companion** im selben Ordner wie das zugehörige Skript (meist `scripts/`) – **kein** eigener `recipes`-Bucket in `classify_storage_bucket()`.
- **Explorer:** Die physische Struktur wird **nicht 1:1** gezeigt, sondern über **virtuelle Container** („Flows", „Skripte", „Assets", siehe `ASSET_FOLDER_NAMES` in `explorer_tree_render.js`) logisch gebündelt.
