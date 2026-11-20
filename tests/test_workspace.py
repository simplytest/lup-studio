"""
BDD-Schritte für das Workspace-Management (workspace_router).

Deckt die fachlichen Workspace-Endpunkte ab: Übersicht, Manifest (lesen/speichern),
Teststände (anlegen/wechseln/fixieren/vergleichen), Team-Stand
(konfigurieren/veröffentlichen/abgleichen) und das physische Klonen.

Die Tests arbeiten auf echten, temporären Workspace-Ordnern mit Git-Repository,
damit die Services ohne Mocking gegen das Dateisystem laufen.
"""

import json
import subprocess
import uuid
import zipfile
from pathlib import Path

from pytest_bdd import given, when, then, scenarios, parsers

from src.backend.api import project_router
from src.backend.db.models import Project
from src.backend.services.portable_sync_service import PortableSyncService
from src.backend.services.workspace_manifest_service import (
    normalize_manifest,
    write_manifest,
)

scenarios("features/workspace.feature")

DEFAULT_WORKSPACE_NAME = "BDD Workspace"


# --- Hilfsfunktionen --------------------------------------------------------
def _git(repo_path: Path, args: list) -> None:
    """Führt einen Git-Befehl im Workspace aus (Fehler bewusst ignorieren)."""
    subprocess.run(
        ["git", "-C", str(repo_path), *args],
        capture_output=True,
        text=True,
        check=False,
    )


def _make_git_workspace(root: Path, with_manifest: bool = True) -> Path:
    """Legt einen physischen Workspace-Ordner mit Git-Repository an."""
    workspace = root / "ws"
    workspace.mkdir(parents=True, exist_ok=True)
    _git(workspace, ["init"])
    _git(workspace, ["config", "user.name", "luprunner"])
    _git(workspace, ["config", "user.email", "studio@luprunner.internal"])

    if with_manifest:
        manifest = normalize_manifest(
            None,
            workspace_id=str(uuid.uuid4()),
            workspace_name=DEFAULT_WORKSPACE_NAME,
            default_engine="k6",
        )
        write_manifest(workspace, manifest)

    (workspace / "README.md").write_text("# Workspace", encoding="utf-8")
    _git(workspace, ["add", "-A"])
    _git(workspace, ["commit", "-m", "Initial"])
    return workspace


def _make_project(db, owner_id, workspace_path: Path, name: str = DEFAULT_WORKSPACE_NAME) -> Project:
    project = Project(
        owner_id=owner_id,
        name=name,
        engine_type="k6",
        config_json={"local_disk_path": str(workspace_path)},
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return project


def _isolate_workspace_archive_path(monkeypatch, tmp_path):
    monkeypatch.setattr(
        project_router,
        "_workspace_archive_path",
        lambda owner_id, project_id: (
            tmp_path / ".trash" / str(owner_id) / f"{project_id}.zip"
        ),
    )


def _workspace_url(context, suffix: str = "") -> str:
    return f"/api/v1/projects/{context['project'].id}/workspace{suffix}"


def _create_stand(backend_client, context, name: str, version: str):
    response = backend_client.post(
        f"/api/v1/projects/{context['project'].id}/test-stands",
        json={"display_name": name, "sut_version": version},
    )
    assert response.status_code == 201, response.text
    stand = response.json()
    context["stand"] = stand
    context.setdefault("stands", []).append(stand)
    return stand


# --- Given ------------------------------------------------------------------
@given("a project with a physical workspace")
def _given_project_with_workspace(current_user, db, context, tmp_path, monkeypatch):
    _isolate_workspace_archive_path(monkeypatch, tmp_path)
    workspace = _make_git_workspace(tmp_path)
    context["workspace_path"] = workspace
    context["project"] = _make_project(db, current_user.id, workspace)


@given("a project with a physical workspace without a manifest")
def _given_project_without_manifest(current_user, db, context, tmp_path):
    workspace = _make_git_workspace(tmp_path, with_manifest=False)
    context["workspace_path"] = workspace
    context["project"] = _make_project(db, current_user.id, workspace)


@given("an authenticated user with a project without a physical workspace")
def _given_project_without_workspace(current_user, db, context):
    project = Project(
        owner_id=current_user.id,
        name="Workspace ohne Pfad",
        engine_type="k6",
        config_json={},
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    context["project"] = project


@given(parsers.parse('a test stand named "{name}" with version "{version}"'))
def _given_test_stand(backend_client, context, name, version):
    _create_stand(backend_client, context, name, version)


@given("a second project with a physical workspace")
def _given_second_project_with_workspace(current_user, db, context, tmp_path, monkeypatch):
    _isolate_workspace_archive_path(monkeypatch, tmp_path)
    workspace = _make_git_workspace(tmp_path / "second")
    project = _make_project(db, current_user.id, workspace, name="Second BDD Workspace")
    context["second_workspace_path"] = workspace
    context["second_project"] = project


@when("I create conflicting content at the original workspace destination")
def _when_create_workspace_destination_conflict(context):
    destination = context["workspace_path"]
    destination.mkdir(parents=True, exist_ok=True)
    (destination / "README.md").write_text("keep this destination", encoding="utf-8")


# --- When -------------------------------------------------------------------
@when("I request the workspace overview")
def _when_request_overview(backend_client, context):
    context["response"] = backend_client.get(_workspace_url(context))


@when("I request the workspace overview of a random project")
def _when_request_overview_random_project(backend_client, context):
    context["response"] = backend_client.get(f"/api/v1/projects/{uuid.uuid4()}/workspace")


@when("I request the workspace manifest")
def _when_request_manifest(backend_client, context):
    context["response"] = backend_client.get(_workspace_url(context, "/manifest"))


def _delete_workspace(backend_client, db, project, workspace_path):
    response = backend_client.delete(f"/api/v1/projects/{project.id}")
    if response.status_code == 204:
        db.expire_all()
        row = db.query(Project).filter(Project.id == project.id).one_or_none()
        return response, {
            "archive_path": Path(row.trash_archive_path) if row and row.trash_archive_path else None,
            "workspace_path": workspace_path,
            "project_id": project.id,
        }
    return response, None


@when("I delete the project workspace")
def _when_delete_project_workspace(backend_client, db, context):
    response, archived = _delete_workspace(
        backend_client,
        db,
        context["project"],
        context["workspace_path"],
    )
    context["response"] = response
    if archived:
        context["deleted_workspace"] = archived


@when("I request the project list")
def _when_request_project_list(backend_client, context):
    context["response"] = backend_client.get("/api/v1/projects")


@when("I request the workspace trash")
def _when_request_workspace_trash(backend_client, context):
    context["response"] = backend_client.get("/api/v1/projects/workspace-trash")
    context["trash_entries"] = context["response"].json()


@when("I restore the deleted workspace")
def _when_restore_deleted_workspace(backend_client, context):
    project_id = context["deleted_workspace"]["project_id"]
    context["response"] = backend_client.post(f"/api/v1/projects/{project_id}/restore")


@when("I purge the deleted workspace")
def _when_purge_deleted_workspace(backend_client, context):
    project_id = context["deleted_workspace"]["project_id"]
    context["response"] = backend_client.delete(
        f"/api/v1/projects/workspace-trash/{project_id}"
    )


@when("I delete both project workspaces")
def _when_delete_both_workspaces(backend_client, db, context):
    first_response, first = _delete_workspace(
        backend_client,
        db,
        context["project"],
        context["workspace_path"],
    )
    assert first_response.status_code == 204, first_response.text
    second_response, second = _delete_workspace(
        backend_client,
        db,
        context["second_project"],
        context["second_workspace_path"],
    )
    context["response"] = second_response
    assert second_response.status_code == 204, second_response.text
    context["deleted_workspaces"] = [first, second]


@when("I purge all workspaces in the trash")
def _when_purge_all_workspaces(backend_client, context):
    context["response"] = backend_client.delete("/api/v1/projects/workspace-trash")


@when(parsers.parse('I save a valid workspace manifest with workspace name "{name}"'))
def _when_save_valid_manifest(backend_client, context, name):
    manifest = normalize_manifest(
        None,
        workspace_id=str(uuid.uuid4()),
        workspace_name=name,
        default_engine="k6",
    )
    context["response"] = backend_client.put(
        _workspace_url(context, "/manifest"),
        json={"content": json.dumps(manifest)},
    )


@when("I save a workspace manifest with malformed JSON")
def _when_save_malformed_manifest(backend_client, context):
    context["response"] = backend_client.put(
        _workspace_url(context, "/manifest"),
        json={"content": '{"workspace": '},
    )


@when("I save a workspace manifest with a JSON array")
def _when_save_array_manifest(backend_client, context):
    context["response"] = backend_client.put(
        _workspace_url(context, "/manifest"),
        json={"content": "[]"},
    )


@when(parsers.parse('I create a test stand named "{name}" with version "{version}"'))
def _when_create_stand(backend_client, context, name, version):
    response = backend_client.post(
        f"/api/v1/projects/{context['project'].id}/test-stands",
        json={"display_name": name, "sut_version": version},
    )
    context["response"] = response
    if response.status_code == 201:
        context["stand"] = response.json()
        context.setdefault("stands", []).append(response.json())


@when("I create a test stand without a display name")
def _when_create_stand_without_name(backend_client, context):
    context["response"] = backend_client.post(
        f"/api/v1/projects/{context['project'].id}/test-stands",
        json={"sut_version": "1.0"},
    )


@when("I activate that test stand")
def _when_activate_that_stand(backend_client, context):
    context["response"] = backend_client.post(
        f"/api/v1/projects/{context['project'].id}/test-stands/{context['stand']['id']}/activate",
        json={},
    )


@when(parsers.parse('I activate the test stand "{stand_id}"'))
def _when_activate_named_stand(backend_client, context, stand_id):
    context["response"] = backend_client.post(
        f"/api/v1/projects/{context['project'].id}/test-stands/{stand_id}/activate",
        json={},
    )


@when("I freeze that test stand")
def _when_freeze_that_stand(backend_client, context):
    context["response"] = backend_client.post(
        f"/api/v1/projects/{context['project'].id}/test-stands/{context['stand']['id']}/freeze",
        json={},
    )


@when("I compare the last two test stands")
def _when_compare_last_two_stands(backend_client, context):
    stands = context["stands"]
    context["response"] = backend_client.post(
        f"/api/v1/projects/{context['project'].id}/test-stands/compare",
        json={"base_stand_id": stands[-2]["id"], "target_stand_id": stands[-1]["id"]},
    )


@when(parsers.parse('I configure the team stand with mode "{mode}" and label "{label}"'))
def _when_configure_team_stand(backend_client, context, mode, label):
    context["response"] = backend_client.put(
        _workspace_url(context, "/team-stand"),
        json={"mode": mode, "source_label": label},
    )


@when("I publish the workspace changes")
def _when_publish_changes(backend_client, context):
    context["response"] = backend_client.post(_workspace_url(context, "/publish"))


@when("I sync the workspace from the team stand")
def _when_sync_team_stand(backend_client, context):
    context["response"] = backend_client.post(_workspace_url(context, "/sync-stand"))


@when(parsers.parse('I clone the workspace in mode "{mode}" into a new target'))
def _when_clone_workspace(backend_client, context, tmp_path, mode):
    target = tmp_path / f"clone-{mode}"
    context["response"] = backend_client.post(
        _workspace_url(context, "/clone"),
        json={"target_path": str(target), "mode": mode},
    )


@when("I clone the workspace into a non-empty target")
def _when_clone_into_non_empty_target(backend_client, context, tmp_path):
    target = tmp_path / "nonempty-clone"
    target.mkdir()
    (target / "existing.txt").write_text("nicht leer", encoding="utf-8")
    context["response"] = backend_client.post(
        _workspace_url(context, "/clone"),
        json={"target_path": str(target), "mode": "current"},
    )


# --- Then -------------------------------------------------------------------
@then(parsers.parse('the overview reports the workspace name "{name}"'))
def _then_overview_workspace_name(context, name):
    assert context["response"].json()["workspace_name"] == name


@then("the overview exposes at least one test stand")
def _then_overview_has_stand(context):
    assert len(context["response"].json()["test_stands"]) >= 1


@then("the manifest content contains the schema version")
def _then_manifest_has_schema_version(context):
    assert "4.0" in context["response"].json()["content"]


@then(parsers.parse('the manifest content contains "{text}"'))
def _then_manifest_contains(context, text):
    assert text in context["response"].json()["content"]


@then(parsers.parse('the created test stand is named "{name}"'))
def _then_created_stand_named(context, name):
    assert context["response"].json()["display_name"] == name


@then("the workspace overview reports that test stand as active")
def _then_overview_active_stand(backend_client, context):
    overview = backend_client.get(_workspace_url(context)).json()
    assert overview["active_test_stand_id"] == context["stand"]["id"]


@then(parsers.parse('the returned test stand has kind "{kind}"'))
def _then_stand_has_kind(context, kind):
    assert context["response"].json()["kind"] == kind


@then("the action result is ok")
def _then_action_ok(context):
    assert context["response"].json()["ok"] is True


@then("the workspace archive exists and contains its files")
def _then_workspace_archive_exists(context):
    archive = context["deleted_workspace"]["archive_path"]
    assert archive is not None and archive.is_file()
    with zipfile.ZipFile(archive) as zipped:
        names = set(zipped.namelist())
        assert "README.md" in names
        assert "workspace.json" in names


@then("the project row is soft-deleted")
def _then_project_row_is_soft_deleted(db, context):
    project_id = context["deleted_workspace"]["project_id"]
    row = db.query(Project).filter(Project.id == project_id).one_or_none()
    assert row is not None
    assert row.deleted_at is not None
    assert row.deleted_workspace_path == str(context["workspace_path"])
    assert row.trash_archive_path == str(context["deleted_workspace"]["archive_path"])
    assert not context["workspace_path"].exists()


@then("the deleted project is hidden from the project list")
def _then_deleted_project_hidden(context):
    project_ids = {project["id"] for project in context["response"].json()}
    assert str(context["deleted_workspace"]["project_id"]) not in project_ids


@then("the deleted project is listed in the workspace trash")
def _then_deleted_project_listed_in_trash(context):
    entry_ids = {entry["id"] for entry in context["trash_entries"]}
    assert str(context["deleted_workspace"]["project_id"]) in entry_ids


@then("the workspace files and active database status are restored")
def _then_workspace_files_and_status_restored(db, backend_client, context):
    project_id = context["deleted_workspace"]["project_id"]
    workspace_path = context["workspace_path"]
    assert workspace_path.is_dir()
    assert (workspace_path / "README.md").read_text(encoding="utf-8") == "# Workspace"
    db.expire_all()
    row = db.query(Project).filter(Project.id == project_id).one()
    assert row.deleted_at is None
    assert row.deleted_workspace_path is None
    assert row.trash_archive_path is None
    assert row.config_json["local_disk_path"] == str(workspace_path)
    assert backend_client.get(f"/api/v1/projects/{project_id}").status_code == 200


@then("the destination content and archived workspace remain unchanged")
def _then_conflict_preserves_destination_and_archive(db, context):
    destination = context["workspace_path"]
    assert (destination / "README.md").read_text(encoding="utf-8") == "keep this destination"
    archive = context["deleted_workspace"]["archive_path"]
    assert archive is not None and archive.is_file()
    db.expire_all()
    row = db.query(Project).filter(
        Project.id == context["deleted_workspace"]["project_id"]
    ).one()
    assert row.deleted_at is not None


@then("the purged workspace archive and database row are removed")
def _then_purged_workspace_is_removed(db, context):
    deleted = context["deleted_workspace"]
    assert deleted["archive_path"] is not None
    assert not deleted["archive_path"].exists()
    assert db.query(Project).filter(Project.id == deleted["project_id"]).one_or_none() is None


@then("all purged workspace archives and database rows are removed")
def _then_all_purged_workspaces_are_removed(backend_client, db, context):
    for deleted in context["deleted_workspaces"]:
        assert deleted["archive_path"] is not None
        assert not deleted["archive_path"].exists()
        assert db.query(Project).filter(Project.id == deleted["project_id"]).one_or_none() is None
    response = backend_client.get("/api/v1/projects/workspace-trash")
    assert response.status_code == 200, response.text
    assert response.json() == []
    assert context["response"].json()["deleted_count"] == len(context["deleted_workspaces"])


@then("the action result reports no update")
def _then_action_no_update(context):
    assert context["response"].json()["detail"].get("updated") is False


@then(parsers.parse('the returned team stand has mode "{mode}"'))
def _then_team_stand_mode(context, mode):
    assert context["response"].json()["mode"] == mode


@then(parsers.parse('the returned team stand has label "{label}"'))
def _then_team_stand_label(context, label):
    assert context["response"].json()["source_label"] == label


@then("the clone includes the active test stand")
def _then_clone_includes_active(backend_client, context):
    active_id = backend_client.get(_workspace_url(context)).json()["active_test_stand_id"]
    included = context["response"].json()["detail"]["stands_included"]
    assert active_id in included


@then(parsers.re(r"the clone includes at least (?P<count>\d+) test stands"))
def _then_clone_includes_count(context, count):
    included = context["response"].json()["detail"]["stands_included"]
    assert len(included) >= int(count)


# --- Portable / Mehrrechner -------------------------------------------------
UNREACHABLE_REMOTE = "file:///nonexistent/team-stand.git"


@given("portability is enabled with an unreachable remote")
def _given_portability_unreachable(context):
    PortableSyncService.enable_portable(context["workspace_path"], remote_url=UNREACHABLE_REMOTE)


@when(parsers.parse('I enable portability with source location "{location}"'))
def _when_enable_portability(backend_client, context, location):
    context["response"] = backend_client.put(
        _workspace_url(context, "/portable"),
        json={"enabled": True, "source_location": location},
    )


@when("I disable portability")
def _when_disable_portability(backend_client, context):
    context["response"] = backend_client.put(
        _workspace_url(context, "/portable"),
        json={"enabled": False},
    )


@when("I sync the portable workspace")
def _when_sync_portable(backend_client, context):
    context["response"] = backend_client.post(_workspace_url(context, "/portable/sync"))


@when("I trigger the portable sync for all workspaces")
def _when_trigger_sync_all(backend_client, context):
    context["response"] = backend_client.post("/api/v1/portable/sync-all")


@then("the overview reports portable as inactive")
def _then_overview_portable_inactive(backend_client, context):
    overview = backend_client.get(_workspace_url(context)).json()
    assert overview["portable"]["portable"] is False


@then("the portable status is active")
def _then_portable_active(context):
    assert context["response"].json()["portable"] is True


@then("the portable status is inactive")
def _then_portable_inactive(context):
    assert context["response"].json()["portable"] is False


@then(parsers.parse('the portable remote url is "{url}"'))
def _then_portable_remote(context, url):
    assert context["response"].json()["remote_url"] == url


@then(parsers.parse('the portable branch starts with "{prefix}"'))
def _then_portable_branch_prefix(context, prefix):
    assert (context["response"].json()["branch"] or "").startswith(prefix)


@then("the action result is not ok")
def _then_action_not_ok(context):
    assert context["response"].json()["ok"] is False


@then(parsers.parse("the sync summary reports {count:d} workspaces"))
def _then_sync_summary_count(context, count):
    assert context["response"].json()["count"] == count


# --- HAR-Rezept: schlanke Persistenz ---------------------------------------
# Rezept mit impliziten Standard-Zuordnungen (tx_1 = transactions[0]) und einer
# expliziten Nicht-Standard-Zuordnung (tx_2). Beim Speichern sollen nur die
# expliziten Zuordnungen übrig bleiben.
def _mixed_transaction_recipe() -> dict:
    return {
        "version": 1,
        "transactions": [
            {"id": "tx_1", "name": "Default", "parentId": None},
            {"id": "tx_2", "name": "Login", "parentId": None},
        ],
        "entry_transaction_map": {"0": "tx_1", "1": "tx_1", "2": "tx_2"},
    }


def _create_recipe_script(backend_client, context, name: str) -> dict:
    response = backend_client.post(
        f"/api/v1/projects/{context['project'].id}/scripts",
        json={
            "name": name,
            "content": "export default function () {}",
            "script_options_json": {"har_recipe": _mixed_transaction_recipe()},
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


@given("a script saved with a HAR recipe that mixes default and explicit transaction assignments")
def _given_script_with_mixed_recipe(backend_client, context):
    context["script"] = _create_recipe_script(backend_client, context, "bdd_recipe_existing.js")


@when("I create a script with a HAR recipe that mixes default and explicit transaction assignments")
def _when_create_script_with_recipe(backend_client, context):
    context["response"] = backend_client.post(
        f"/api/v1/projects/{context['project'].id}/scripts",
        json={
            "name": "bdd_recipe_created.js",
            "content": "export default function () {}",
            "script_options_json": {"har_recipe": _mixed_transaction_recipe()},
        },
    )


@when("I update that script with a HAR recipe that mixes default and explicit transaction assignments")
def _when_update_script_with_recipe(backend_client, context):
    context["response"] = backend_client.put(
        f"/api/v1/projects/{context['project'].id}/scripts/{context['script']['id']}",
        json={"script_options_json": {"har_recipe": _mixed_transaction_recipe()}},
    )


@then("the stored HAR recipe keeps only explicit non-default transaction assignments")
def _then_recipe_compacted(context):
    body = context["response"].json()
    recipe = body["script_options_json"]["har_recipe"]
    # In der Antwort (DB) steht nur noch die explizite Zuordnung.
    assert recipe["entry_transaction_map"] == {"2": "tx_2"}

    # Auch die Rezept-Datei auf der Festplatte ist entschlackt. Sie liegt im
    # Standard-Unterordner des Skript-Buckets (z. B. scripts/), daher rekursiv suchen.
    stem = Path(body["name"]).stem
    matches = list(context["workspace_path"].rglob(f"{stem}.har.recipe.json"))
    assert matches, f"Rezeptdatei fehlt unter {context['workspace_path']}"
    on_disk = json.loads(matches[0].read_text(encoding="utf-8"))
    assert on_disk["entry_transaction_map"] == {"2": "tx_2"}


# --- Unit-Tests des PortableSyncService (ohne HTTP) -------------------------
def test_user_branch_naming():
    assert PortableSyncService.user_branch("QA Tester", "BDD Workspace") == "homeoffice/qa-tester/bdd-workspace"


def test_remote_url_is_none_for_local_team_stand():
    manifest = normalize_manifest(None, workspace_name="Lokal")
    assert PortableSyncService.remote_url(manifest) is None


def test_remote_url_uses_team_stand_source_for_server_mode():
    manifest = normalize_manifest(None, workspace_name="Team")
    manifest["team_stand"]["mode"] = "server"
    manifest["team_stand"]["source_location"] = "ssh://git@team/stand.git"
    assert PortableSyncService.remote_url(manifest) == "ssh://git@team/stand.git"


def test_sync_all_skips_entries_without_remote(tmp_path):
    summary = PortableSyncService.sync_all([
        {
            "workspace_name": "Ohne Remote",
            "workspace_path": str(tmp_path / "missing"),
            "remote_url": None,
            "branch": None,
        }
    ])
    assert summary["count"] == 1
    assert summary["results"][0]["action"] == "skip"
    assert summary["results"][0]["ok"] is False
