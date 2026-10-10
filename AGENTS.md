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
