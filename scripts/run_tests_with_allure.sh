#!/usr/bin/env bash
# Führt die BDD-Tests aus, generiert einen Allure-Report mit History und startet
# anschließend den Report-Server im Browser.
#
# Ablauf:
#   1. Vorherige Report-History (falls vorhanden) in ein Temp-Verzeichnis sichern
#   2. Tests ausführen (--clean-alluredir löscht alles inkl. history/)
#   3. Gesicherte History nach allure-results/history/ zurückkopieren
#   4. Allure-Report generieren (merged die History)
#   5. Report-Server starten (blockiert bis Strg+C; mit --no-serve überspringen)
#
# Hintergrund: --clean-alluredir aus pytest.ini löscht das komplette allure-results
# inkl. history/. Daher muss die History außerhalb von allure-results zwischengespeichert
# und nach dem Testlauf wiederhergestellt werden, damit Allure die Testfall-Historie
# (pro Testfall) und die Trends korrekt übernehmen kann.

set -e

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

HISTORY_BACKUP="$(mktemp -d)/allure-history"

# 1. History aus dem letzten Report sichern (falls vorhanden)
if [ -d "allure-report/history" ]; then
  echo "ℹ️  Sichere vorherige Test-History..."
  cp -R allure-report/history "$HISTORY_BACKUP"
else
  echo "ℹ️  Keine vorherige History gefunden (erster Lauf)."
fi

# 2. Tests ausführen (--clean-alluredir säubert allure-results komplett)
echo "▶️  Führe Tests aus..."
.venv/bin/python3 -m pytest tests/

# 3. Gesicherte History zurück nach allure-results/history kopieren
if [ -d "$HISTORY_BACKUP" ]; then
  echo "♻️  Stelle History wieder her..."
  mkdir -p allure-results/history
  cp -R "$HISTORY_BACKUP/." allure-results/history/
fi

# 4. Report generieren (Allure merged die History automatisch)
echo "📊 Generiere Allure-Report..."
npx allure generate allure-results -o allure-report --clean

# Aufräumen
rm -rf "$(dirname "$HISTORY_BACKUP")"

# 5. Report-Server starten (blockiert bis Strg+C)
if [ "$1" = "--no-serve" ]; then
  echo ""
  echo "✅ Fertig! Report ansehen mit: npm run allure:open"
  echo "   (History ist im Report unter 'History' sichtbar)"
  exit 0
fi

echo ""
echo "🌐 Starte Allure-Report-Server (Beenden mit Strg+C)..."
npx allure open allure-report
