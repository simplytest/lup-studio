# luprunner – PoC / Prototyp (Archiv & Funktions-Referenz)

Dieser Ordner enthält den schnellen initialen Prototypen / Proof-of-Concept von `luprunner`.

## Zweck
* Dient als lauffähige Referenz für validierte Konzepte (Monaco Editor, VuGen HAR-Recorder, Git-Integration, Dateiverwaltung).
* Bleibt vollständig isoliert, damit die Produktivfassung (`src/`) frei von Altlasten und technischen Schulden von Grund auf sauber implementiert werden kann.

## Starten des Prototyps (falls benötigt)
```bash
# Aus dem luprunner Hauptverzeichnis:
source .venv/bin/activate
PYTHONPATH=prototype uvicorn controller.main:app --port 9100 --host 0.0.0.0
```
