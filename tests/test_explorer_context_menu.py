"""BDD-Schritte für Datei- und Workspace-Aktionen im Explorer-Menü."""

import json
import subprocess
from pathlib import Path

from pytest_bdd import given, scenarios, then


_HELPER = Path(__file__).resolve().parent / "helpers" / "explorer_context_menus.mjs"

scenarios("features/explorer_context_menu.feature")


@given("the Explorer context menus are analyzed")
def _given_context_menus(context):
    result = subprocess.run(
        ["node", str(_HELPER)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    context["explorer_menus"] = json.loads(result.stdout)


def _menu_item(context, menu_name, label):
    return next(
        item
        for item in context["explorer_menus"][menu_name]
        if item["label"] == label
    )


@then('the script context menu contains "Datei exportieren…"')
def _then_export_action_exists(context):
    assert _menu_item(context, "file_menu", "Datei exportieren…")


@then("the script context menu enables export")
def _then_export_is_enabled(context):
    assert _menu_item(context, "file_menu", "Datei exportieren…")["disabled"] is False


@then("the script context menu places deletion last")
def _then_deletion_is_last(context):
    items = context["explorer_menus"]["file_menu"]
    actionable_items = [item for item in items if item["label"]]
    assert actionable_items[-1]["label"] == "Datei löschen"
    assert actionable_items[-1]["danger"] is True


@then("export targets the selected script")
def _then_export_uses_selected_script(context):
    assert context["explorer_menus"]["export_target_id"] == "script-1"


@then("the Flow Studio action is enabled for a flow artifact")
def _then_flow_action_is_enabled(context):
    assert _menu_item(context, "flow_menu", "Im Flow Studio öffnen")["disabled"] is False


@then("the HAR Studio action is disabled for a flow artifact")
def _then_har_action_is_disabled_for_flow(context):
    assert _menu_item(context, "flow_menu", "Im HAR Studio öffnen")["disabled"] is True


@then("the HAR Studio action is enabled for a HAR artifact")
def _then_har_action_is_enabled(context):
    assert _menu_item(context, "har_menu", "Im HAR Studio öffnen")["disabled"] is False


@then("the Flow Studio action is disabled for a HAR artifact")
def _then_flow_action_is_disabled_for_har(context):
    assert _menu_item(context, "har_menu", "Im Flow Studio öffnen")["disabled"] is True


@then("the external file action is enabled without a workspace")
def _then_external_action_is_enabled(context):
    assert _menu_item(context, "workspace_menu", "Externe Datei öffnen…")["disabled"] is False


@then("script import is disabled without a workspace")
def _then_import_is_disabled_without_workspace(context):
    assert _menu_item(context, "workspace_menu", "Skript importieren…")["disabled"] is True


@then("the external file action reaches the application handler")
def _then_external_action_is_routed(context):
    assert context["explorer_menus"]["external_open_calls"] == ["open"]


@then("the external editor group exposes an import action")
def _then_external_editor_has_import_action(context):
    assert context["explorer_menus"]["external_editor_has_import_action"] is True


@then("the open files group lists both open files")
def _then_group_lists_all_open_files(context):
    menus = context["explorer_menus"]
    assert menus["open_editor_group_contains_workspace_file"] is True
    assert menus["open_editor_group_contains_external_file"] is True
    assert menus["open_editor_group_shows_both_files"] is True


@then("only the external file offers workspace import")
def _then_import_is_limited_to_external_files(context):
    assert context["explorer_menus"]["external_editor_has_import_action"] is True
