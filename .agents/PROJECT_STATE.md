# PROJECT_STATE

## Stand 2026-10-30

### Aktueller Branch
- `refactor/workspace-teststand-foundation`

### Bereits vorhandene Bausteine
- Workspace-Dateisystem und `workspace.json` werden zentral in `src/backend/services/git_workspace_service.py` verwaltet.
- Projektpfade laufen heute primär über `project.config_json.local_disk_path`.
- Git-Funktionen sind bereits separat unter `src/backend/api/git_router.py` vorhanden.
- Release-Snapshots existieren bereits in `src/backend/services/release_service.py`.
- `Save As` für Skripte/HAR-Dateien läuft über `src/backend/api/project_router.py`.

### Bereits identifizierte fachliche Leitplanken
- Physischer Workspace-Klon bleibt ein 1:1-Kopiervorgang des Workspace-Ordners.
- Interne Referenzen sollen relativ zum Workspace-Root bleiben.
- Dateinamen fachlicher Artefakte sollen stabile IDs bleiben; sichtbare Namen sind Metadaten.
- Große Request-/Response-Artefakte sollen referenziert statt in JSON eingebettet werden.
- Für SUT-Releases soll die UI lasttest-nahe Begriffe verwenden, obwohl intern Git-Branches/Tags genutzt werden.

### Offene Refactoring-Richtung
- Trennung zwischen:
  - `Team-Stand` als gemeinsame Quelle
  - `Arbeitskopie` als lokaler Benutzer-Workspace
  - `Teststand` als fachliche Sicht auf Release-/Regression-Zustände
- Vorbereitung auf späteren zentralen Git-Server ohne Bruch in der UI-Logik.
- Branch-/Tag-Vokabular soll in der UI durch lasttest-nahe Begriffe ersetzt oder gekapselt werden.

### Bereits bekannte Code-Risiken
- `GitWorkspaceService` bündelt aktuell zu viele Verantwortlichkeiten: Dateisystem, Manifest, Git, Import/Sync.
- `git_router.py` spricht konsequent in Git-Begriffen und ist damit noch nicht passend für die gewünschte Fachsprache.
- `release_service.py` speichert Releases als Snapshot, ist aber noch nicht als transparenter Teststand-Mechanismus modelliert.
- `project_router.py` enthält bereits eine lokale Änderung zur korrekten Beibehaltung der Original-HAR-Referenz beim `Save As`.

### Nächster Implementierungsfokus
1. Fachmodell `Team-Stand / Arbeitskopie / Teststand` festziehen.
2. `workspace.json` um teststand- und quellenbezogene Metadaten erweitern.
3. Git-Operationen hinter lasttest-nahe Backend-Aktionen legen.
4. Danach UI-Wortschatz und Bedienfluss umstellen.
