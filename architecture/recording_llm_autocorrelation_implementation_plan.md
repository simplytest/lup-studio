# Recording-to-Flow LLM Assistance: Implementation Plan

## Ziel

Den bestehenden Recording-to-Flow-Workflow um optionale lokale LLM-Hilfe,
belastbare Dual-HAR-Autokorrelation und einen kontextbezogenen Assistenten
erweitern. Der deterministische Flow-Aufbau bleibt die verlässliche Basis.
Das LLM hilft besonders beim schwierigsten Pfad: Aus einem Primärrecording
und einem wiederholten Schattenrecording dynamische Werte, ihre
Extraktionsquelle und die späteren Substitutionen abzuleiten.

## Abgestimmte Leitplanken

- Ollama ist optional und verwendet Endpunkt, Modell, Temperatur und Timeout
  aus den gespeicherten Benutzereinstellungen. Langsame Inferenz startet nur
  auf Anforderung oder bei ausdrücklich aktivierter KI-Unterstützung.
- Primär- und Schattenrecording werden zunächst strukturell gepaart. Das LLM
  analysiert die relevanten Request-/Response-Ausschnitte, identifiziert
  veränderliche Werte und schlägt Producer-Extraktion sowie Consumer-
  Substitutionen vor.
- Keine KI-Regel wird ungeprüft in den Flow übernommen. Der Extraktor muss für
  beide Läufe den jeweils erwarteten Wert liefern; nachgelagerte Requests
  müssen sich mit den extrahierten Variablen reproduzieren lassen.
- Der Wizard-Assistent ist eine stilisierte Einstein-Figur. Er beobachtet
  ausschließlich den Recording-/Wizard-Kontext, niemals Audio oder Mikrofon.
  Erkenntnisse erscheinen als kompakte Inline-Erklärung mit Evidenz und
  Aktionen zum Annehmen, Ablehnen oder Bearbeiten.
- Feedback beeinflusst benutzerspezifisch die Gewichtung künftiger
  Regelvorschläge. Es findet kein Modelltraining statt; Roh-Recordings,
  Credential-Werte und Token-Beispiele werden nicht im Lernprofil gespeichert.
- Event-Replay darf nach Freigabe des Testziels automatisch laufen. Die
  Freigabe ist auf die exakte Ziel-Origin und ausdrücklich erlaubte zusätzliche
  Domains begrenzt, widerrufbar und kein Ersatz für Replay-Fehlerprüfungen.
  Replay-Start und Sitzungssteuerung erfordern Authentifizierung und prüfen den
  Sitzungsinhaber; ein Widerruf während des Laufs stoppt die aktive Replay-Session.
- Extraktoren verwenden den kanonischen Flow-Vertrag `config.extract`; Legacy-
  Eingaben werden bei Bedarf an der Integrationsgrenze normalisiert.
- HAR-Recordings, Replay-Artefakte und Rezepte bleiben lokale Git-Artefakte.
  Sie gehören nicht in `workspace.json` oder in das Benutzer-Lernprofil.

## Umsetzungsphasen

1. **Flow-Vertrag und Dual-HAR-Validierung**
   - `config.extract` in Wizard, Schema, Compiler und Runner vereinheitlichen.
   - Request-Paare anhand Methode, normalisiertem Pfad und Auftretensreihenfolge
     bilden; dynamische Request-Werte und frühere Producer-Responses verbinden.
   - KI-Kandidaten mit Laufwerten, Producer-/Consumer-Referenzen und
     vorgeschlagenem Extraktor liefern.
   - Extraktion und Substitution gegen beide HAR-Läufe deterministisch prüfen.
     Nicht bestandene Kandidaten bleiben Vorschläge und werden nicht
     automatisch freigegeben.

2. **Einstein-Assistent im Recording-Wizard**
   - Ruhiger Kontextstatus im Hintergrund, ohne Audio-/Mikrofonzugriff.
   - Bei Kandidaten, Validierungsfehlern oder Replay-Befunden eine kompakte
     Inline-Karte mit Erklärung, Quellen, Konfidenz und Aktionen einblenden.
   - Bewegung respektiert reduzierte Animation und Dark-/Light-Theme.

3. **Feedback und Vorschlagsgewichtung**
   - Annehmen, Ablehnen und Bearbeiten als explizite Entscheidungen erfassen.
   - Versioniertes persönliches Profil in den Benutzereinstellungen speichern.
   - Gewichtung über Regelmerkmale und ausreichend viele Entscheidungen
     berechnen; keine Rohwerte, HAR-Inhalte oder Modell-Fine-Tuning.

4. **Freigegebenes Event-Replay**
   - Testziel einmalig pro exakter Origin freigeben und Freigabe widerrufbar
     machen; zusätzliche Ziel-Domains explizit zulassen.
   - Sensible Formularwerte und Authentifizierungsdaten aus Replay-Events und
     Diagnosen redigieren. LLM-Kontext wird best-effort redigiert; die UI darf
     keine vollständige Erkennung beliebiger Geheimnisse oder PII versprechen.
   - Replay-Aktionsfehler, Request-Abweichungen, Extraktionsfehler und
     Substitutionsergebnisse als Status auswerten.

5. **Handoffs und Abschluss**
   - Betroffene Tests erstellen/aktualisieren lassen, aber Testsuiten nur nach
     ausdrücklicher Nutzerfreigabe starten.
   - Doku-Agent über UI-, Workflow- und API-Auswirkungen informieren.
   - Offene Handoffs in `.agents/PROJECT_STATE.md` pflegen.

## Bekannte Ist-Lücken

- Der Wizard baut deterministische Dual-HAR-Kandidaten; Ollama wird per Klick
  aufgerufen und bleibt für den deterministischen Pfad optional.
- Dual-HAR-Regeln werden auf Producer-/Consumer-Werte in beiden Läufen geprüft.
  Flow-Nodes werden über HAR-Entry-IDs gebunden; vor dem Einbau wird zusätzlich
  kontrolliert, dass Extraktor und Substitution tatsächlich in den Nodes liegen.
- Replay erfordert eine lokale, pro exakter Ziel-Origin gespeicherte Freigabe.
  Zusätzliche Origins sind explizit einzutragen und die Freigabe ist widerrufbar.
  CDP blockiert nicht erlaubte Netzwerk-Origins; fehlende Fetch-Interception
  bricht den Replay-Start ab.
- Replay-Aktionsfehler, HTTP-Fehlerantworten sowie fehlgeschlagene Flow-
  Integration werden im Wizard angezeigt. Formularwerte werden nicht in
  Replay-Events/Diagnosen ausgegeben.
- Einstein-Karten unterstützen Annehmen, Ablehnen und Bearbeiten. Bearbeitete
  Extraktoren werden vor Übernahme wieder gegen beide Läufe geprüft.
- Der LLM-Kontext ersetzt Kandidatenwerte, redigiert sensible Header und
  strukturierte/textuelle Credential-Felder sowie typische JWT-, UUID-, E-Mail-
  und hoch-entropische opaque Werte. Diese Erkennung ist best-effort, da
  beliebige Geheimnisse nicht sicher anhand ihres Inhalts identifizierbar sind.
  Lernprofile enthalten nur Regelmerkmale und Entscheidungszähler.
- Replay-Start und Sitzungs-Stop/Abbruch erfordern Authentifizierung; aktive
  Sitzungen sind einem Benutzer zugeordnet. Nur dieser Benutzer kann sie stoppen,
  abbrechen oder durch eine neue Sitzung ersetzen. Die Widerruf-Aktion fordert
  während des Replays den serverseitigen Sitzungsabbruch an.

## Abnahmekriterien

- Ein dynamischer Wert in einem Request wird einer passenden früheren Response
  in beiden Aufzeichnungen zugeordnet.
- Ein Extraktor wird nur als verifiziert ausgewiesen, wenn beide Laufwerte
  exakt extrahiert und die passenden Consumer-Felder damit substituiert werden.
- Fehlerhafte oder mehrdeutige KI-Ausgaben erzeugen keinen Flow-Patch und
  bleiben mit verständlicher Begründung im Assistenten sichtbar.
- Bei nicht erreichbarem oder deaktiviertem Ollama funktioniert der
  deterministische Workflow weiterhin.
- Replay ist ohne passende Ziel-Freigabe blockiert; erlaubte Domains und
  Replay-Fehler sind für den Nutzer sichtbar.
- Die Assistenten-UI funktioniert in Dark-/Light-Theme, ist zugänglich und
  benötigt keine Animation oder Mikrofonberechtigung.
- Ein Flow-Vorschlag wird nicht freigegeben, wenn Producer-/Consumer-Node oder
  tatsächliche Extraktion/Substitution im Flow nicht nachweisbar sind.
- CDP blockiert HTTP(S)-Requests zu nicht freigegebenen Origins und verweigert
  den Start, wenn die Netzwerkbeschränkung nicht eingerichtet ist.
- Replay-Aktions-, HTTP- und Flow-Integrationsfehler erscheinen als Status;
  sensible Formularwerte fehlen in Event- und Fehlerdiagnosen.
- Der Replay-Endpunkt ist geschützt; ein fremder oder nicht authentifizierter
  Benutzer kann keine Replay-Session starten, stoppen, abbrechen oder ersetzen.
- Der LLM erhält nur gezielte Ausschnitte, keine vollständigen HAR-Dateien.
  Bekannte Kandidatenwerte werden ersetzt; zusätzliche Redaction ist
  best-effort und wird in der UI nicht als vollständige Geheimnis-Erkennung
  dargestellt.

## Ausführungsstatus

- Plan persistiert am 2026-11-20.
- Umgesetzt: deterministische Dual-HAR-Verifikation, optionaler Ollama-Pfad,
  Flow-Entry-ID-Zuordnung und geprüfte `config.extract`-/Substitutionsintegration.
- Umgesetzt: Einstein-Assistent mit Annahme/Ablehnung/Bearbeitung und
  datensparsamem, benutzerspezifischem Feedbackprofil.
- Umgesetzt: widerrufbare Origin-Freigabe, CDP-Netzwerk-Allowlist,
  Replay-Aktionsauswertung, authentifizierte inhabergebundene Session-Steuerung
  mit aktivem Replay-Abbruch und Redaktion von Event-/Diagnosedaten.
- Umgesetzt: best-effort Redaction von LLM-Ausschnitten mit explizitem UI-
  Hinweis, dass unbekannte Geheimnisse/PII unerkannt bleiben können.
- Test-Agent-Handoff für BDD-/Unit-Test-Refresh und Doku-Agent-Hinweis sind in
  `.agents/PROJECT_STATE.md` eingetragen; keine Testsuiten ausgeführt.
- Nur Syntax- und Diff-Validierung vorgesehen, keine echten Testziele oder
  Event-Replays ohne ausdrückliches Nutzersignal.
