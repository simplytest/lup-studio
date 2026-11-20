# Workspace-Management – Konzept und Implementierungsplan

Stand: 2026-10-30
Branch: `refactor/workspace-teststand-foundation`

Dieses Dokument ist die verbindliche Spezifikation fuer den Umbau der Workspace-Architektur.
Es beschreibt zuerst das fachliche Modell und was das Workspace-Management leisten muss,
danach die konkrete Abbildung auf Code, Endpunkte und Views.

---

## 1. Zweck und Geltungsbereich

Der Workspace ist der fachliche Arbeitsbereich eines Lasttest-Projekts: er enthaelt alle
Artefakte, die zur Beschreibung, Ausfuehrung und Auswertung eines Lasttests gehoeren.
Das Workspace-Management muss drei Dinge gleichzeitig leisten:

1. **Physischer Klon** – ein Workspace laesst sich als 1:1-Kopie eines Ordners vervielfachen.
2. **Teststaende** – mehrere SUT-Releases leben transparent im selben Workspace.
3. **Teamfaehigkeit** – mehrere Personen arbeiten an einem gemeinsamen Team-Stand, heute
   lokal, spaeter ueber einen zentralen Git-Server, ohne Git-Sprech in der UI.

Geltungsbereich: Backend-Services, Datenmodell, HTTP-Schnittstelle und die Sicht der UI.
Nicht Teil dieses Dokuments: die konkrete Umsetzung des Test-Runners und der Engines.

---

## 2. Begriffe und UI-Vokabular

Git bleibt ein internes Transport- und Historienmittel. Nach aussen spricht die Anwendung
Lasttest-Sprache.

| Intern (Code/Git) | Sichtbar in der UI |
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
| Remote-URL | Adresse des Team-Stands |

Zentrale Begriffe:

- **Team-Stand** – die gemeinsame, veroeffentlichte Wahrheit. Heute lokal, spaeter zentral.
- **Arbeitskopie** – die lokale Kopie eines Benutzers auf seinem Rechner. Ab dem
  Workspace-Root sind alle Pfade relativ, daher ist der Ordner frei waehlbar und verschiebbar.
- **Teststand** – fachliche Sicht auf einen SUT-/Regression-Zustand (z. B. `SUT 2026.4`).
- **Referenzstand** – ein fixierter, nicht mehr veraenderbarer Teststand (Regression).

---

## 3. Was ein Workspace ist und was er leisten muss

Ein Workspace ist die Einheit, die geklont, versioniert und geteilt wird. Er muss:

- **vollstaendig sein**: alle Artefakte liegen innerhalb des Workspace-Ordners.
- **portabel sein**: kein absoluter Pfad im Manifest, nur relative Referenzen.
- **stabil sein**: Dateinamen fachlicher Artefakte sind unveraenderbare IDs.
- **lesbar sein**: die Ordnerstruktur ist sprechend und fachlich sortiert.
- **vergleichbar sein**: zwei Teststaende lassen sich fachlich gegeneinander stellen.
- **klonbar sein**: ein Klon ist ein Kopiervorgang, keine Umschreibung von Referenzen.
- **teamfaehig sein**: eine Arbeitskopie gehoert genau einem Benutzer, der Team-Stand allen.

Der Workspace ersetzt **nicht** die Datenbank. Er ist die Datei-Wahrheit, die DB ist die
Koordination (siehe Abschnitt 10).

---

## 4. Speicherorte und Dateisystem-Struktur

### 4.1 Root

Im Workspace-Root liegt ausschliesslich `workspace.json`. Alles andere ist fachlich
einsortiert.

### 4.2 Zielstruktur

```text
workspace.json

recordings/
  <sprechender-slug>/
    rec_<id>.json
    requests/
      req_<id>.json
    responses/
      res_<id>.json
    bodies/
      body_<id>.json
      body_<id>.bin

recipes/
  <sprechender-slug>/
    recipe_<id>.json

flows/
  <sprechender-slug>/
    flow_<id>.json

scripts/
  <sprechender-slug>/
    script_<id>.js
    script_<id>.meta.json

testdata_local/
runs_local/
runs/
```

### 4.3 Regeln

- **Ordner = sprechender Slug** (`shop-login`, `login-smoke`).
- **Datei = unveraenderbare ID** (`flow_<id>.json`, `script_<id>.js`).
- **Sichtbarer Name = Metadatum**, nicht Dateiname. Umbenennen aendert nur den Anzeigenamen
  bzw. den Slug-Ordner, nie die ID-Datei.
- **Referenzen sind relativ** zum Workspace-Root, nie absolut.
- Request-/Response-/Body-Artefakte liegen **unterhalb ihres Recordings**.
- `recipes`, `flows`, `scripts` sind **eigene Top-Level-Bereiche**, nicht unter `recordings`
  verschachtelt: ein Rezept kann mehrere Recordings betreffen, ein Flow kann Requests aus
  mehreren Quellen zusammenfassen, ein Skript ist ein abgeleitetes Zielartefakt.

### 4.4 Ist-Zustand

`GitWorkspaceService.STANDARD_WORKSPACE_FOLDERS` definiert bereits die Top-Level-Bereiche
`recordings`, `recipes`, `flows`, `scripts`, `testdata_local`, `runs_local`, `runs`
(`src/backend/services/git_workspace_service.py:70-85`).
Die ID-basierten Dateinamen und die Artefakt-Unterordner fehlen noch.

---

## 5. Artefakt-Modell: Referenzen statt eingebetteter Inhalte

Grosse Inhalte werden **nicht** in JSON eingebettet, sondern als eigene Datei gespeichert und
referenziert. Das haelt Manifeste klein, macht Git-Diffs lesbar und beschleunigt die
Ausfuehrung.

### 5.1 Referenzform

```json
{
  "artifact_id": "req_01HZX...",
  "artifact_type": "request",
  "relative_path": "recordings/shop-login/requests/req_01HZX....json",
  "content_hash": "sha256:...",
  "role": "source"
}
```

- `artifact_id` – stabile ID des Ziels.
- `artifact_type` – `recording`, `request`, `response`, `body`, `recipe`, `flow`, `script`.
- `relative_path` – optional, fuer schnelle Aufloesung ohne Index.
- `content_hash` – optional, fuer Konsistenzpruefung.
- `role` – optional, z. B. `source`, `generated_from`, `uses_artifact`.

### 5.2 Konsequenz

Ein spaeterer Request/Response-Flow haengt hinter jeder Karte nur die **Referenz**, nicht das
Artefakt. Damit bleibt die JSON klein und die Ausfuehrung schnell.

### 5.3 Rueckreferenz Fragment -> Original

Wird eine HAR aufgezeichnet und anschliessend in Fragmente (Request/Response) zerlegt, traegt
**jedes Fragment eine einseitige Rueckreferenz** auf das Original-Recording.

```json
{
  "id": "req_01HZX...",
  "kind": "request",
  "source": {
    "recording_id": "rec_01HZX...",
    "har_path": "recordings/shop-login/simplytest.har",
    "entry_index": 42,
    "recorded_at": "2026-10-14T13:41:02Z",
    "content_hash": "sha256:..."
  }
}
```

Regeln:

- Die Rueckreferenz ist **einseitig und leichtgewichtig** – sie beschreibt nur die Herkunft.
- **Keine Kopie** des Originalinhalts im Fragment, **keine absoluten Pfade**.
- Zweck: Herkunft nachvollziehen, Recording neu parsen/auffrischen, verwaiste Fragmente
  erkennen, ein Fragment auch ohne geladenes Recording nutzen.
- Das Recording listet seine Fragmente zusaetzlich vorwaerts – die Rueckreferenz ist damit
  kein Navigations-Ersatz, sondern eine Konsistenz- und Herkunftsangabe.

---

## 6. `workspace.json` – Schema

`workspace.json` bleibt der zentrale Index im Root. Es enthaelt Inventar, Beziehungen,
Anzeigenamen, Teststaende und Team-Stand-Metadaten – aber keine grossen Payloads.

```json
{
  "$schema_version": "3.1",
  "workspace": {
    "id": "ws_01",
    "name": "Shop Lasttest",
    "type": "multiprotocol",
    "default_engine": "k6",
    "active_test_stand_id": "stand_2026_4",
    "default_branch": "main"
  },
  "team_stand": {
    "mode": "local",
    "source_label": "Lokaler Team-Stand",
    "source_location": "/team-stand/shop-lasttest",
    "cloned_from_workspace_id": null,
    "cloned_from_git_commit": null
  },
  "test_stands": [
    {
      "id": "stand_2026_3",
      "display_name": "SUT 2026.3",
      "sut_version": "2026.3",
      "kind": "reference",
      "branch_ref": "release/2026.3",
      "baseline_ref": "baseline/2026.3",
      "derived_from": null,
      "frozen_at": "2026-10-01T09:00:00Z"
    },
    {
      "id": "stand_2026_4",
      "display_name": "SUT 2026.4",
      "sut_version": "2026.4",
      "kind": "working",
      "branch_ref": "release/2026.4",
      "baseline_ref": null,
      "derived_from": "stand_2026_3",
      "frozen_at": null
    }
  ],
  "sla_classes": [],
  "folders": [],
  "files": []
}
```

- `kind`: `working` (editierbar) oder `reference` (fixiert, standardmaessig read-only).
- `branch_ref` / `baseline_ref`: interne Git-Abbildung, in der UI nicht sichtbar.
- `derived_from`: fachliche Abstammung eines Standes.

---

## 7. Teststaende und Referenzstaende

### 7.1 Aktionen (fachlich)

- **Neuen SUT-Stand anlegen** – erzeugt einen neuen `working`-Stand, intern einen neuen Branch,
  abgeleitet vom aktiven Stand.
- **Regression fixieren** – markiert den aktiven Stand als `reference`, intern zusaetzlich ein
  Baseline-Tag. Danach nicht mehr editierbar.
- **Stand wechseln** – aktiviert einen anderen Teststand, intern Branch-Wechsel.
- **Aenderungen vergleichen** – fachlicher Diff zwischen zwei Staenden.

### 7.2 Regeln

- Pro SUT-Release genau **ein** Release-Branch; zusaetzlich ein fixierter Baseline-Tag.
- Es gibt immer genau **einen** aktiven Teststand pro Arbeitskopie.
- Der aktive Teststand ist **nicht** global, sondern gilt pro Arbeitskopie.
- Ein `reference`-Stand ist standardmaessig read-only; Aenderungen erfolgen in einem
  abgeleiteten `working`-Stand.

---

## 8. Team-Stand, Arbeitskopie und Klonen

### 8.1 Grundregel

Ein physischer Workspace-Ordner ist **genau ein** Bearbeitungskontext.
Mehrere Benutzer arbeiten **nie** in derselben physischen Arbeitskopie, sondern jede Person
hat ihre eigene lokale Arbeitskopie desselben fachlichen Workspace.

### 8.2 Physischer Klon

- Neuer Basisordner, kompletter Workspace wird 1:1 kopiert.
- **Alle IDs bleiben unveraendert**, alle Referenzen bleiben gueltig (relativ).
- Nur der aeussere Ordnername aendert sich.

### 8.3 Klon-Modi (UI)

| Modus | Bedeutung | Intern |
|---|---|---|
| Nur aktueller Teststand | Kopie des aktiven Stands in einen neuen Ordner | Dateien kopieren, `.git` weglassen, optional `git init` |
| Ausgewaehlte Teststaende | aktiver Stand plus ausgewaehlte weitere Staende | neues Repo mit ausgewaehlten Release-Branches und Baselines |
| Alle Teststaende mit Historie | vollstaendiger Repo-Zustand | vollstaendiger Git-Klon inkl. aller Branches, Tags, Commits |

Keine numerische Historientiefe anbieten: fachlich wird nach **Staenden** ausgewaehlt, nicht
nach Commits.

### 8.4 Team-Stand

- Heute `mode = local`, die Quelle liegt lokal.
- Spaeter `mode = server` mit Adresse eines zentralen Git-Servers.
- Die Anwendung kennt nur `Team-Stand`, `Arbeitskopie` und `Teststand` und muss nie wissen,
  ob die Quelle lokal oder remote ist.
- Fachliche Aktionen: `Aenderungen veroeffentlichen`, `Team-Stand aktualisieren`,
  `Arbeitskopie anlegen`.

---

## 9. Git-Abbildung

| Fachlich | Git |
|---|---|
| Teststand (working) | Branch `release/<version>` |
| Referenzstand (fixiert) | Tag `baseline/<version>` zusaetzlich zum Branch |
| Stand wechseln | `checkout <branch>` |
| Zwischenstand speichern | `commit` |
| Aenderungen veroeffentlichen | `push` |
| Team-Stand aktualisieren | `fetch` + `pull` |
| Aenderungen vergleichen | `diff <branch/tag> <branch/tag>` |
| Physischer Klon (ohne Historie) | Dateikopie + optional `git init` |
| Physischer Klon (mit Historie) | `git clone` |

Vorhandene Bausteine: `src/backend/api/git_router.py` kapselt Status, Branch-Wechsel, Commit,
Diff, Stash und Log bereits als API. Diese Endpunkte bleiben erhalten, werden aber als
Experten-/Detailansicht behandelt und von fachlichen Endpunkten umhuellt.

---

## 10. Abgrenzung: Workspace vs. Datenbank

**DB uebernimmt:**
- Projekt- und Ordnerinventar (`projects`, `project_folders`, `project_scripts`).
- Koordination im Team: wer arbeitet an welchem Teststand, Soft-Locks, Hinweise.
- Ereignisse: `Flow geaendert`, `neuer Referenzstand`, `neuer SUT-Stand`.

**DB uebernimmt nicht:**
- Nicht die Git-Historie ersetzen.
- Nicht Dateiinhalte als konkurrierende Wahrheit speichern.
- Nicht Branch-Zustaende simulieren.

**Dateisystem/Workspace uebernimmt:**
- Die Artefakt-Wahrheit, relative Referenzen, Teststand-Dateien.

---

## 11. Funktionaler Umfang des Workspace-Managements

Das Workspace-Management muss folgende Faelle abdecken:

1. **Workspace anlegen** – neuer Workspace mit Standardstruktur und initialem Stand.
2. **Workspace oeffnen / wechseln** – einen Workspace als aktive Arbeitskopie setzen.
3. **Workspace-Klon** – physischer Klon mit den drei Modi aus Abschnitt 8.3.
4. **Teststand anlegen** – neuer `working`-Stand, abgeleitet vom aktiven Stand.
5. **Regression fixieren** – aktiven Stand als `reference` einfrieren.
6. **Stand wechseln** – aktiven Teststand umschalten, inkl. Pruefung ungesicherter Aenderungen.
7. **Staende vergleichen** – fachlicher Diff zwischen zwei Staenden.
8. **Team-Stand konfigurieren** – Quelle setzen (`local` / spaeter `server`).
9. **Aenderungen veroeffentlichen** und **Team-Stand aktualisieren**.
10. **Uebersicht liefern** – aktiver Teststand, verfuegbare Staende, Team-Stand-Status.

---

## 12. Backend-Architektur

### 12.1 Bestehende Bausteine (Ist)

**Endpunkte** (`src/backend/api/project_router.py`):

| Route | Methode | Handler | Zeile |
|---|---|---|---|
| `/api/v1/projects` | GET | `list_projects` | 172 |
| `/api/v1/projects` | POST | `create_project` | 184 |
| `/api/v1/projects/{project_id}` | GET | `get_project` | 239 |
| `/api/v1/projects/{project_id}` | PUT | `update_project` | 251 |
| `/api/v1/projects/{project_id}` | DELETE | `delete_project` | 294 |
| `/api/v1/projects/{project_id}/sync` | POST | `sync_project_workspace_endpoint` | 1149 |

**Modelle** (`src/backend/db/models.py`):
`Project` (29-48, inkl. `config_json` mit `local_disk_path`), `ProjectFolder` (50-65),
`ProjectScript` (68-87, inkl. `script_options_json` und `raw_har_content`).

**DTOs** (`src/backend/models/project_dto.py`):
`ProjectCreateRequest` (78), `ProjectUpdateRequest` (86), `ProjectResponse` (92),
`ScriptCreateRequest` (6), `ScriptSaveAsRequest` (14), `ScriptResponse` (40).

**Service** (`src/backend/services/git_workspace_service.py`, 1316 Zeilen):
`build_workspace_manifest` (132), `initialize_project_workspace` (216),
`save_workspace_manifest` (338), `read_workspace_manifest` (566),
`synchronize_workspace` (862), `rename_project_workspace` (1169),
`delete_project_workspace` (1227).

**Problem:** `GitWorkspaceService` buendelt Dateisystem, Manifest, Git und Import/Sync.
Das widerspricht der Zielarchitektur und der Dateigroessen-Regel.

### 12.2 Ziel-Services

- `workspace_manifest_service.py` – Manifest lesen/schreiben, Schema-Versionen migrieren.
- `test_stand_service.py` – Teststaende anlegen, aktivieren, fixieren, vergleichen.
- `team_stand_service.py` – Team-Stand konfigurieren, veroeffentlichen, aktualisieren.
- `workspace_clone_service.py` – physischer Klon in drei Modi.
- `GitWorkspaceService` – bleibt fuer Datei-/Ordner-/Sync-Operationen, wird entlastet.

### 12.3 Neue DTOs

`TestStandCreateRequest`, `TestStandActivateRequest`, `TestStandFreezeRequest`,
`TestStandResponse`, `WorkspaceOverviewResponse`,
`WorkspaceCloneRequest` (Modus, Zielpfad, ausgewaehlte Staende, mit Historie),
`TeamStandConfigRequest`.

### 12.4 Neue Endpunkte (fachlich, noch nicht Git-sprachig)

| Route | Methode | Zweck |
|---|---|---|
| `/api/v1/projects/{id}/workspace` | GET | Uebersicht: Workspace, Team-Stand, Teststaende, aktiver Stand |
| `/api/v1/projects/{id}/test-stands` | POST | neuen SUT-Stand anlegen |
| `/api/v1/projects/{id}/test-stands/{stand_id}/activate` | POST | Stand wechseln |
| `/api/v1/projects/{id}/test-stands/{stand_id}/freeze` | POST | Regression fixieren |
| `/api/v1/projects/{id}/test-stands/compare` | POST | zwei Staende vergleichen |
| `/api/v1/projects/{id}/workspace/clone` | POST | physischer Klon (drei Modi) |
| `/api/v1/projects/{id}/workspace/team-stand` | PUT | Team-Stand konfigurieren |
| `/api/v1/projects/{id}/workspace/publish` | POST | Aenderungen veroeffentlichen |
| `/api/v1/projects/{id}/workspace/sync-stand` | POST | Team-Stand aktualisieren |

Bestehende `git_router`-Endpunkte bleiben zunaechst erhalten.

---

## 13. UI – Umfang (Umsetzung nach dem Backend)

Die Views folgen erst nach dem Backend, damit sie ein stabiles Modell abbilden.

- **Activity Bar**: `git` wird zu einem lasttest-nahen Eintrag (z. B. `Staende / Team`) –
  Registrierung in `src/frontend/components/activity_bar/activity_bar.js:15-26`.
- **Neue Stand-Uebersicht**: aktiver Teststand, Liste der Staende, Team-Stand-Status.
- **Aktionen im Klartext**: `Neuen SUT-Stand anlegen`, `Regression fixieren`,
  `Stand wechseln`, `Arbeitskopie anlegen`, `Aenderungen veroeffentlichen`,
  `Team-Stand aktualisieren`, `Aenderungen vergleichen`.
- **Klon-Dialog** mit den drei Modi.
- **Bei Stand-Wechsel**: ungesicherte Aenderungen pruefen und
  `Zwischenstand speichern` oder `Wechsel abbrechen` anbieten.
- **Explorer-Begriffe** (`src/frontend/components/explorer/*`) auf die Fachsprache umstellen.
- Wiederverwendung der bestehenden Views/Dateien statt neuer Parallelstrukturen.
- **Expertenmodus**: zusaetzlich eine umschaltbare Detailansicht mit Git-Begriffen
  (Branch, Tag, Commit, Diff, Stash). Standard ist die Fachsprache; der Expertenmodus ist
  optional zuschaltbar und nutzt die bestehenden `git_router`-Endpunkte weiter.

---

## 14. Migration bestehender Workspaces

- Bestehende Workspaces ohne `test_stands` beim Laden auf ein Default-Modell heben
  (bereits in `build_workspace_manifest` angelegt).
- Bestehende Root-Dateien in die Standardordner einsortieren (umgesetzt in
  `synchronize_workspace`).
- `workspace.json` von 3.0 auf 3.1 heben, ohne bestehende Daten zu verlieren.
- Bestehende Git-Repositories weiterverwenden.
- `release_service.py` als Quelle fuer Referenzstaende auswerten.

---

## 15. Nicht-Ziele (erster Wurf)

- Keine Echtzeit-Mehrbenutzerbearbeitung.
- Kein vollstaendiges Git-Abstraktionssystem in einem Schritt.
- Kein Umbau aller Views auf einmal.
- Kein Brechen bestehender lokaler Workspaces.
- Kein Content-Addressable-Storage; `content_hash` bleibt optional.

---

## 16. Umsetzungspakete

1. **Datenmodell** – `workspace.json` auf 3.1, neue DTOs, Manifest-Service.
2. **Teststaende** – `test_stand_service` mit Anlegen, Aktivieren, Fixieren, Vergleichen.
3. **Team-Stand und Klon** – `team_stand_service`, `workspace_clone_service` (drei Modi).
4. **API** – neue fachliche Endpunkte, bestehende Git-Endpunkte kapseln.
5. **UI** – Stand-Uebersicht, Klon-Dialog, Explorer-Begriffe.
6. **Migration** – bestehende Workspaces heben und validieren.

Jedes Paket wird einzeln syntaxvalidiert (`python3 -m py_compile`, `node --check`);
Testlaeufe erfolgen nur auf ausdrueckliche Anweisung.
