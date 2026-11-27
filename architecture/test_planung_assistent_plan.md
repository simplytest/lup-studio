# Test-Planungs-Assistent — Implementierungsplan

(Anforderung → Testplan)
Status: **Entwurf / zur Freigabe**
Datum: 2026-11-23

## 1. Zielbild

Ein **Planungs-Assistent** erzeugt aus den vorhandenen Unterlagen einen Testplan:
**alle notwendigen oder möglichen Szenarien/Flows** sowie **Backlog-Tasks**.
Die erzeugten Szenarien und Flows sind zunächst **nur Entwürfe** und müssen
**validiert** werden. Der Ablauf ist **adaptiv** — Tiefe und Schritte richten
sich danach, **wie viele** Dokumente vorliegen und **wie detailliert** sie sind.

- **Wenig / vage Unterlagen** → wenige, grobe Szenarien + gezielte Klärungsfragen.
- **Viele / detaillierte Unterlagen mit Anker** (OpenAPI, HAR) → detaillierte
  Szenarien, Tasks **und** ein Flow.

Der Planungs-Assistent ist **fortlaufend**, nicht einmalig: Unterlagen können
zeitlich versetzt hinzukommen oder geändert werden — der Testplan wird dann
**neu bewertet** (siehe §5), der Fortschritt der Umsetzung ist davon **entkoppelt**
(siehe §5.3), und der Abdeckungsgrad wird laufend **überwacht** (§6) und
**dokumentiert** (§7).

## 2. Entscheidungen (aus der Abstimmung)

| Frage | Entscheidung |
| --- | --- |
| Orchestrierung | **Nativ im Backend** — **kein n8n**, kein zusätzlicher Runtime-Dienst. |
| Name / Bereich | **„Planung"** (statt „Anforderungen → Tests"). |
| Einstieg | **Projekt-Neuanlegen + Backlog**; dort auch Bereiche für **alle Quellen**. |
| Output-Tiefe | Szenarien + Tasks; **Flow nur mit Anker**, sonst Skelett. |
| Eingangsquellen | Freitext/Dokument (**PDF, DOCX**), **OpenAPI**, **Jira/Confluence**, **HAR**. |
| LLM | **Konfigurierbar** (lokal/Cloud) über bestehenden Ollama-kompatiblen Client. |
| Task-Persistenz | **Neue DB-Tabelle** für Backlog-Tasks. |
| Dokument-Ablage | **Lokal** im neuen Ordner **`requirements/`** (statischer Standardordner, §9) **und** in einer **neuen DB-Tabelle** — die DB hält **nur den Dateiverweis** (kein Inhalt), damit die Unterlagen in **portablen Workspaces überall mitkommen**. Git hat die Oberhand (Single Writer). |
| Statusmodell | Artefakte haben Status **`Vorschlag`** → **`validiert`**; bei Dokument-Update **Re-Bewertung**. |

## 3. Architektur (nativ)

Pipeline im Backend, LLM-Zugriff über ein gekapseltes Gateway. Kein externer
Workflow-Runtime. Stufen sind einzeln wiederholbar (idempotent) und protokollieren
ihren Kontext (Traceability Anforderung ↔ Szenario ↔ Task ↔ Flow). Ein
**Tiefenregler** steuert den adaptiven Ablauf. Die Pipeline ist **zyklisch**:
Neue/geänderte Dokumente stoßen die **Re-Bewertung** an.

```
[Ingestion] → [Bestandsbewertung] → [Normalisierung] → [Szenario-Generierung]
                                                              ↓
                                              [Task-Generierung]
                                                              ↓
                                      [Anker-Mapping (OpenAPI/HAR)]   ← nur bei Anker
                                                              ↓
      [Persistenz: LoadtestScenario + Task-Tabelle] → [Review-UI]
                                                              ↓
                       [Coverage-Monitoring]  →  [Dokumentation (HTML)]

  ↑ Dokument-Update / neue Unterlagen  →  [Re-Bewertung]  (zurück in die Pipeline)
```

## 4. Adaptiver Ablauf (Kern)

Die **Bestandsbewertung** ermittelt vor der Generierung:

- Anzahl und Umfang der Dokumente,
- Detailgrad (vage Story vs. spezifizierte Akzeptanzkriterien),
- **vorhandene Anker** (OpenAPI-Operationen, HAR-Requests).

Daraus leitet der Assistent einen **Planungsmodus** ab:

| Modus | Bedingung | Ergebnis |
| --- | --- | --- |
| `grob` | wenig/vage Unterlagen | Klärungsfragen + wenige grobe Szenarien |
| `standard` | ausreichend beschrieben | Szenarien + Tasks |
| `detailliert` | detailliert **und** Anker vorhanden | Szenarien + Tasks + Flow/-Skelett |

Der Nutzer kann den Modus **manuell übersteuern**. Jede Stufe ist einzeln
nachgenerierbar.

## 5. Nachträgliche Änderungen & Re-Bewertung

Anforderungsdokumente können **zeitlich versetzt** hinzugefügt oder geändert
werden (Update auf die bestehenden Dokumente). Dann wird **alles, was bis dahin
im Projekt erzeugt wurde, neu bewertet**.

### 5.1 Umgang nach Status

| Status des Artefakts | Verhalten bei Re-Bewertung |
| --- | --- |
| **Vorschlag** (vorläufig) | wird **direkt angepasst** (Auto-Update). |
| **Validiert** (approved) | **nicht still ändern** — Änderungen werden als **Fragen-/Vorschlags-Katalog** erzeugt, den der Nutzer **abarbeitet** (annehmen / ablehnen / bearbeiten). |
| **Einfache Szenarien** | Nutzer kann wählen, die Änderung **neu generieren zu lassen** — als wäre das Szenario noch vorläufig. |

Jede Änderung bleibt nachvollziehbar: **Dokument-Version → betroffenes Artefakt →
Entscheidung** (Historie).

### 5.2 Fragen-/Vorschlags-Katalog

Ergebnis der Re-Bewertung ist ein **abarbeibarer Katalog**: je betroffener
validierter Szenarien/Tasks/Flows eine Frage bzw. ein Vorschlag mit Diff
(vorher/nachher) und Aktionen (übernehmen, ablehnen, bearbeiten, neu generieren).

### 5.3 Entkopplung vom Fortschritt

Die **Abarbeitung der Dokumente ist unabhängig davon, zu wie viel Prozent sie
erledigt ist**. Einzelne Workflows und Skripte können **bereits ausgeführt und
getestet werden**, auch wenn die Dokumentabarbeitung oder Re-Bewertung noch offen
ist. Offene Punkte blockieren den Testbetrieb nicht.

## 6. Abdeckungs-Monitoring

Das System führt ein **Monitoring mit, wie detailliert die Vorgaben durch die
Workflows abgedeckt** wurden (Coverage-Detailgrad):

- Bezug je **Anforderung / Akzeptanzkriterium** → abgedeckt durch welche
  **Szenarien / Tasks / Flows**.
- Kennzahlen + Lückenliste: **offen**, **teilweise**, **vollständig** abgedeckt.
- Grundlage für den Fragen-/Vorschlags-Katalog (§5.2) und die Dokumentation (§7).

## 7. Dokumentation (HTML + In-App-Vorschau)

- Eine **vollständige Dokumentation** wird als **HTML** generiert.
- Sie ist **in der App mit Vorschau** einsehbar (kein externer Viewer nötig).
- Inhalte: Anforderungen, Szenarien, Tasks, Flows, **Coverage** und
  **Entscheidungs-/Änderungshistorie**.

## 8. Komponenten

### 8.1 Backend — neu
- `src/backend/models/planning_dto.py`
  - `IngestRequest` (kind: text|file|openapi|jira|confluence|har), `RequirementDTO`
    (Epic/Story/Akzeptanzkriterien), `AssessmentDTO` (Modus, Anker, Fragen),
    `GeneratedScenarioDTO`, `GenerateRequest`, `ApplyRequest`,
    `RevisionDTO` (Änderung/Status), `CoverageDTO`.
- `src/backend/services/llm_gateway.py`
  - Kapselt den LLM-Aufruf; liest Endpunkt/Modell/Temperatur aus den Settings
    (`ollama_endpoint`, `ollama_model`). Lokal **oder** Cloud, niemals Pflicht.
- `src/backend/services/requirements_ingest_service.py`
  - Extraktion aus Freitext, PDF/DOCX, OpenAPI, Jira/Confluence (HTTP-Konnektor),
    HAR. Legt Dokumente unter `requirements/` ab und schreibt Referenzen.
- `src/backend/services/planning_assessment_service.py`
  - Bestandsbewertung → Planungsmodus + Klärungsfragen.
- `src/backend/services/scenario_generation_service.py`
  - LLM-Prompts + **strikte JSON-Schema-Validierung** → Szenarien + Tasks.
- `src/backend/services/planning_revision_service.py`
  - **Re-Bewertung** bei Dokument-Update; Diff + **Fragen-/Vorschlags-Katalog**;
    Neugenerierung einfacher Szenarien; Status-/Historienführung.
- `src/backend/services/coverage_monitor_service.py`
  - **Abdeckungs-Detailgrad** (Anforderung/Kriterium → Szenario/Task/Flow).
- `src/backend/services/documentation_render_service.py`
  - **HTML-Dokumentation** erzeugen (Anforderungen, Plan, Coverage, Historie).
- `src/backend/api/planning_router.py`
  - `POST /api/v1/planning/ingest`
  - `POST /api/v1/planning/assess`
  - `POST /api/v1/planning/generate`
  - `POST /api/v1/planning/apply`
  - `POST /api/v1/planning/reassess`   (Dokument-Update → Re-Bewertung)
  - `GET  /api/v1/planning/coverage`
  - `GET  /api/v1/planning/documentation` (HTML)

### 8.2 Backend — Erweiterung
- `LoadtestScenario` ([loadtest_scenario_service.py](file:///Users/alexeyziganow/lup-runner_trae/src/backend/services/loadtest_scenario_service.py))
  ist Ziel für generierte Szenarien (Erweiterung um Status `Vorschlag`/`validiert`).
- **Neue Tabelle** für **Anforderungsdokumente** — hält **nur den Dateiverweis**
  (Pfad in `requirements/`, SHA-256, Version), **kein Inhalt**; Zweck: die
  Unterlagen kommen in **portablen Workspaces** überall mit.
- **Neue Tabelle** für Backlog-Tasks (Modell + DTO + Service + Router),
  Typen u. a. `scenario`, `tuning`, `story`; Verknüpfung Szenario ↔ Task ↔ Quelle
  inkl. Status.
- Testkriterien (`test_criterion_dto.py`) für Schwellwert-Vorschläge.

### 8.3 Shared
- `src/shared/planning/requirement_model.js` — kanonisches Modell + JSON-Schema
  für den LLM-Output (Validierung, kein Halluzinieren von Feldern).
- `src/shared/planning/prompts.js` — Prompt-Bausteine (Assessment, Szenario,
  Task, Anker-Mapping, Re-Bewertung).

### 8.4 Frontend — neu
- Bereich **„Planung"** (`src/frontend/components/planning/…`), strikte Trennung
  Controller/`.template.js`, Styling nur in `main.css`, `.btn`-Klassen.
- **Einstieg:** beim Projekt-Neuanlegen **und** im Backlog.
- **Quellen-Bereiche** im Bereich: Freitext, Dokument-Upload, OpenAPI,
  Jira/Confluence, HAR.
- **Review-Schritt:** generierte Szenarien/Tasks annehmen/ablehnen/bearbeiten
  (gleiches Muster wie der Korrelations-Editor im Recording-Wizard), dann
  „Übernehmen".
- **Status-Badges** `Vorschlag` / `validiert` an Szenarien/Tasks.
- **Fragen-/Vorschlags-Katalog** (§5.2) als abarbeitenbare Liste mit Diff.
- **Coverage-Ansicht** (§6) mit Kennzahlen + Lückenliste.
- **HTML-Vorschau** der Dokumentation (§7) mit `iframe`/Preview und Download.

### 8.5 Neue Abhängigkeiten
- `pypdf` (PDF-Text), `python-docx` (DOCX) — klein, lokal, kein Netz-Runtime.
- Keine n8n-Abhängigkeit.

## 9. Datenfluss & Speicherung

- **Dokumente** → **lokal** im statischen Standardordner `requirements/`
  (**Git = Single Writer**, gem. Projektregeln §7, §9) **und** als Eintrag in der
  neuen **Anforderungsdokument-Tabelle**, die **nur den Dateiverweis** hält
  (Pfad, SHA-256, Version) — kein Inhalt. So kommen die Unterlagen in portablen
  Workspaces überall mit.
- **Szenarien** → DB (`LoadtestScenario`, inkl. Status + Quell-Version).
- **Tasks** → neue DB-Tabelle (inkl. Status + Quell-Version).
- **Anker** (OpenAPI-Operation / HAR-Request) → Referenz `{type, ref_id}` am Flow.
- **Traceability** (welche Quelle erzeugte welches Szenario/Task) → Metadaten.
- **Änderungs-/Entscheidungshistorie** (Re-Bewertung) → DB, Grundlage für
  Katalog und Dokumentation.

## 10. Phasen (Meilensteine)

| Phase | Inhalt | Ergebnis |
| --- | --- | --- |
| **P1** | Ingestion Freitext + Upload (PDF/DOCX), LLM-Gateway, Bestandsbewertung, Szenario-/Task-Generierung, **Statusmodell** (Vorschlag/validiert), neue Task-Tabelle, Review-UI | „Planung" aus Text/Dokument nutzbar (adaptiv) |
| **P2** | **Nachträgliche Änderungen & Re-Bewertung**: Diff, Fragen-/Vorschlags-Katalog, Neugenerierung einfacher Szenarien, Entkopplung vom Fortschritt | Fortlaufende Planung bei Dokument-Update |
| **P3** | **Abdeckungs-Monitoring** (Coverage-Detailgrad + Lückenliste) | Überwachung der Vorgabenabdeckung |
| **P4** | **Dokumentation als HTML + In-App-Vorschau** | Vollständige, einsehbare Dokumentation |
| **P5** | OpenAPI-Anker: Operationen erkennen, Szenarien → konkrete Requests, Flow/-Skelett | Flow aus Anforderungen mit API-Vertrag |
| **P6** | HAR-Anker: vorhandene Aufnahmen als Kontext/Anker | Flow aus Anforderungen mit Aufnahmen |
| **P7** | Externe Konnektoren (Jira/Confluence) | Import von Stories/Epics |

## 11. Risiken & Gegenmaßnahmen

- **LLM-Qualität/Halluzination** → Review-Schritt + strikte Schema-Validierung;
  nie automatisch ohne Bestätigung anwenden.
- **Re-Bewertung überschreibt validierte Artefakte** → validierte Artefakte nur
  über den Fragen-/Vorschlags-Katalog ändern, nie still.
- **Flow ohne Anker unzuverlässig** → nur Skelett mit Platzhaltern.
- **Externe Konnektoren** → Credentials/Secrets sauber behandeln (Security-Agent).
- **Local-first** → Cloud-Endpunkt strikt optional; Standard bleibt lokal.
- **Zwei Schreiber** vermeiden: Dokumente nur über Git, Metadaten nur über DB.

## 12. Offene Punkte

1. **Startzeitpunkt**: mit P1 beginnen oder Plan zuerst weiter abstimmen?

## 13. Handoff (Projektregel §8)

- **Test-Agent**: BDD-Szenarien für Ingestion (Text/PDF/DOCX/OpenAPI/HAR),
  Bestandsbewertung/Moduswahl, Schema-Validierung des LLM-Outputs, Anker-Mapping,
  Übernahme in Szenarien/Tasks, **Re-Bewertung** (Vorschlag vs. validiert,
  Fragen-/Vorschlags-Katalog, Neugenerierung), Coverage-Berechnung.
  Keine Testläufe ohne Nutzersignal.
- **Doku-Agent**: Hinweis auf Bereich „Planung", adaptiven Ablauf, fortlaufende
  Re-Bewertung, Statusmodell (Vorschlag/validiert), Coverage-Monitoring,
  HTML-Dokumentation mit In-App-Vorschau, Eingangsquellen, LLM-Gateway
  (lokal/Cloud), `requirements/`-Ordner (Git-Oberhand).
