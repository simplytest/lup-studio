# Workspace-/Teststand-Refactoring

## Ziel

Die Workspace-Architektur soll drei Dinge gleichzeitig sauber abbilden:

1. physische Workspace-Klone als 1:1-Kopie eines Ordners,
2. mehrere SUT-Releases als transparente Teststaende im selben Workspace,
3. spaetere Team-Zusammenarbeit ueber einen zentralen Team-Stand, ohne das UI auf Git-Sprech auszurichten.

## Leitentscheidungen

### 1. Physischer Klon
- Ein physischer Klon erzeugt einen neuen Basisordner.
- Der komplette Workspace wird 1:1 kopiert.
- Alle internen Referenzen bleiben unveraendert, weil sie relativ zum Workspace-Root sind.
- IDs bleiben unveraendert.

### 2. Teststaende im selben Workspace
- Ein Teststand ist die fachliche Sicht auf einen SUT-/Regression-Stand.
- Intern kann ein Teststand auf Git-Branches und Tags abgebildet werden.
- In der UI werden aber nur lasttest-nahe Begriffe gezeigt.

### 3. Teamfaehigkeit
- Jeder Benutzer arbeitet in einer eigenen lokalen Arbeitskopie.
- Spaeter kommt optional ein zentraler Team-Stand dazu.
- Die Anwendung kennt deshalb von Anfang an:
  - `team_stand`
  - `arbeitskopie`
  - `teststand`

## Bestehender Ist-Zustand

### Relevante Dateien
- `src/backend/services/git_workspace_service.py`
- `src/backend/api/project_router.py`
- `src/backend/api/git_router.py`
- `src/backend/services/release_service.py`
- `src/backend/models/project_dto.py`

### Beobachtungen
- `GitWorkspaceService` initialisiert Projekte, schreibt `workspace.json`, verschiebt/loescht Dateien und fuehrt teils direkt Git-Operationen aus.
- `git_router.py` kapselt Status, Branch-Wechsel, Commit, Diff, Stash und Log bereits als API.
- `release_service.py` kennt Releases mit `git_commit_hash`, arbeitet aber noch snapshot-zentriert und nicht als durchgehendes Teststand-Modell.
- `project_router.py` enthaelt die operative Save-/Save-As-Logik und ist damit ein zentraler Einstiegspunkt fuer kuenftige Workspace- und Teststand-Aktionen.

## Fachsprache fuer die UI

| Intern | Sichtbar in der UI |
|---|---|
| Repository | Team-Stand |
| Clone | Arbeitskopie anlegen |
| Branch | Teststand |
| Tag | fixierter Referenzstand |
| Checkout | Stand wechseln |
| Commit | Zwischenstand speichern |
| Push | Aenderungen veroeffentlichen |
| Pull / Fetch | Team-Stand aktualisieren |
| Merge | Aenderungen uebernehmen |

## Zielbild `workspace.json`

`workspace.json` bleibt der zentrale Index im Root und wird spaeter um drei Bloecke erweitert:

1. `workspace`
2. `team_stand`
3. `test_stands`

### Beispielstruktur

```json
{
  "$schema_version": "3.0",
  "workspace": {
    "id": "ws_01",
    "name": "Shop Lasttest",
    "type": "multiprotocol",
    "default_engine": "k6",
    "active_test_stand_id": "stand_2026_4"
  },
  "team_stand": {
    "mode": "local",
    "source_label": "Lokaler Team-Stand",
    "source_location": "/team-stand/shop-lasttest"
  },
  "test_stands": [
    {
      "id": "stand_2026_3",
      "display_name": "SUT 2026.3",
      "sut_version": "2026.3",
      "kind": "reference",
      "branch_ref": "release/2026.3",
      "baseline_ref": "baseline/2026.3",
      "derived_from": null
    },
    {
      "id": "stand_2026_4",
      "display_name": "SUT 2026.4",
      "sut_version": "2026.4",
      "kind": "working",
      "branch_ref": "release/2026.4",
      "baseline_ref": null,
      "derived_from": "stand_2026_3"
    }
  ],
  "folders": [],
  "files": []
}
```

## Zielstruktur des Dateisystems

```text
workspace.json

recordings/
  shop-login/
    rec_<id>.json
    requests/
      req_<id>.json
    responses/
      res_<id>.json
    bodies/
      body_<id>.json
      body_<id>.bin

recipes/
flows/
scripts/
testdata_local/
runs_local/
runs/
```

## Refactoring in Paketen

### Paket 1: Begriffs- und Datenmodell
- `workspace.json` um `team_stand` und `test_stands` erweitern.
- DTOs fuer Teststand-Wechsel, Fixierung und Arbeitskopie-Aktionen vorbereiten.
- Klare Trennung zwischen physischem Klon und neuem Teststand im selben Workspace.

### Paket 2: Backend-Service-Schnitt
- `GitWorkspaceService` entlasten.
- Neue Services einfuehren:
  - `workspace_topology_service`
  - `test_stand_service`
  - `team_stand_service`
  - `workspace_clone_service`
- Bestehende Git-Befehle weiterverwenden, aber fachlich neu kapseln.

### Paket 3: API-Schicht
- Neue lasttest-nahe Endpunkte vorbereiten, z. B.:
  - `POST /workspaces/{id}/test-stands`
  - `POST /workspaces/{id}/test-stands/{stand_id}/activate`
  - `POST /workspaces/{id}/test-stands/{stand_id}/freeze`
  - `POST /workspaces/{id}/working-copies`
  - `POST /workspaces/{id}/publish`
  - `POST /workspaces/{id}/sync`
- Bestehende `git_router`-Endpunkte zunaechst erhalten, aber spaeter intern oder als Expertenansicht behandeln.

### Paket 4: UI-Umstellung
- Git-Sidebar nicht sofort entfernen, aber sprachlich vorbereiten.
- Neue Begriffe in Explorer, Status-Bar und Dialogen verwenden.
- Klon-Dialog fachlich in drei Modi formulieren:
  - nur aktueller Teststand
  - ausgewaehlte Teststaende
  - alle Teststaende mit Historie

### Paket 5: Migration
- Bestehende Workspaces ohne `test_stands` beim Laden automatisch auf ein Default-Modell heben.
- Bestehendes `release_service` als Basis fuer Referenzstaende auswerten.
- Bestehende Git-Repositories weiterverwenden.

## Erste konkrete Umsetzungsschritte

1. `workspace.json`-Schema in `GitWorkspaceService` auf erweiterbares Modell vorbereiten.
2. Ein kleines `test_stand_service.py` als neue zentrale Orchestrierung einfuehren.
3. `release_service.py` auf Anschlussfaehigkeit pruefen und Referenzstand-/Baseline-Logik herausziehen.
4. In `project_router.py` neue Endpunkte fuer:
   - Teststand anlegen
   - Referenzstand fixieren
   - Arbeitskopie vorbereiten
5. Danach UI-Begriffe Schritt fuer Schritt umstellen.

## Bereits offene Fachpunkte fuer die Umsetzung

- Soll der aktive Teststand nur in `workspace.json` oder zusaetzlich in DB-Metadaten gehalten werden?
- Soll ein fixierter Referenzstand standardmaessig read-only sein?
- Wie stark soll die alte Git-Ansicht fuer Power-User parallel bestehen bleiben?
- Soll die spaetere Team-Stand-Adresse projektbezogen oder global konfiguriert werden?

## Nicht-Ziele fuer den ersten Wurf

- Keine echte Mehrbenutzer-Echtzeitbearbeitung.
- Kein vollstaendiges Git-Abstraktionssystem in einem Schritt.
- Kein Umbau aller bestehenden Ansichten auf einmal.
- Kein Brechen bestehender lokaler Workspaces.
