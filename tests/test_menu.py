"""
Unit-Tests für die native Menübar und ihren Renderer-Dispatcher.

Prüft statisch (ohne Electron/DOM), dass jeder fachliche Menüeintrag aus
``electron/menu.js`` von ``handleMenuAction()`` in ``src/frontend/app_view_routing.js``
auch behandelt wird – entweder als Ansicht (``MENU_VIEW_ACTIONS``) oder als
expliziter ``case``-Zweig. Damit wird die Fehlerklasse "Menüeintrag ohne Handler"
verhindert (z. B. ein Befehl, der ins Leere läuft).

Die Analyse erfolgt über den Node-Helfer ``helpers/menu_actions.mjs``.
"""

import json
import subprocess
from pathlib import Path

_HELPER = Path(__file__).resolve().parent / "helpers" / "menu_actions.mjs"


def _analyze() -> dict:
    """Führt die statische Menü-Analyse aus und liefert das Ergebnis-Dict."""
    result = subprocess.run(
        ["node", str(_HELPER)],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    data = json.loads(result.stdout)
    assert data.get("ok") is True, data.get("error")
    return data


def test_menu_and_dispatcher_are_parsed():
    """Grund-Sanity: Der Parser findet Menüeinträge und Dispatcher-Zweige."""
    data = _analyze()
    assert len(data["menu_action_ids"]) > 0, "Keine Menü-Aktionen gefunden."
    assert len(data["handled_ids"]) > 0, "Keine Dispatcher-Zweige gefunden."


def test_every_menu_action_has_a_handler():
    """Jede im Menü gesendete Action-ID muss im Dispatcher behandelt werden."""
    data = _analyze()
    assert data["unhandled_ids"] == [], (
        "Menüeinträge ohne Handler: " + ", ".join(data["unhandled_ids"])
    )


def test_menu_view_actions_target_existing_views():
    """Jede Ansichts-Aktion muss auf eine in handleViewChange() bekannte View zeigen."""
    data = _analyze()
    assert data["unknown_view_targets"] == [], (
        "Ansichts-Aktionen mit unbekanntem Ziel: " + ", ".join(data["unknown_view_targets"])
    )


def test_menu_action_ids_are_unique():
    """Kein Menüeintrag darf dieselbe Action-ID doppelt senden."""
    data = _analyze()
    assert data["duplicate_menu_ids"] == [], (
        "Doppelte Menü-IDs: " + ", ".join(data["duplicate_menu_ids"])
    )


def test_menu_view_action_keys_are_unique():
    """Die Zuordnung Menü-ID -> View darf keine doppelten Schlüssel enthalten."""
    data = _analyze()
    assert data["duplicate_view_keys"] == [], (
        "Doppelte Ansichts-Schlüssel: " + ", ".join(data["duplicate_view_keys"])
    )


def test_file_menu_has_no_backlog_task_entry():
    """Regression: Backlog-Tasks gehören nicht ins Datei-Menü (eigener Bereich)."""
    data = _analyze()
    offenders = [action for action in data["menu_action_ids"] if "task" in action.lower()]
    assert offenders == [], (
        "Task-Aktion fälschlich im Menü: " + ", ".join(offenders)
    )
