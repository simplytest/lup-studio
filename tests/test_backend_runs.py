"""
BDD-Schritte für die Lauf- und Report-Historie des Backends (runs_router).

Deckt die Listen-Endpunkte (projektbezogen und projektübergreifend), die
Filterung nach Status sowie die Auflösung der Anzeigenamen im Detail ab.
"""

import uuid

from pytest_bdd import given, when, then, scenarios, parsers

from src.backend.db.models import Project, ProjectScript, TestRun, User

scenarios("features/backend_runs.feature")


# --- Hilfsfunktionen --------------------------------------------------------
def _create_project_with_script(db, owner_id, project_name, script_name):
    project = Project(
        owner_id=owner_id,
        name=project_name,
        engine_type="k6",
        config_json={},
    )
    db.add(project)
    db.flush()

    script = ProjectScript(
        project_id=project.id,
        name=script_name,
        version=1,
        content="export default function () {}",
        script_options_json={},
    )
    db.add(script)
    db.commit()
    db.refresh(project)
    db.refresh(script)
    return project, script


def _create_user(db, name):
    user = User(
        id=uuid.uuid4(),
        email=f"other-{uuid.uuid4().hex[:6]}@luprunner.dev",
        password_hash="not-used-in-tests",
        name=name,
        local_workspace_path="/tmp/luprunner-bdd-other",
    )
    db.add(user)
    db.flush()
    return user


# --- Given ------------------------------------------------------------------
@given(
    parsers.parse(
        'an authenticated user with a project named "{project_name}" and a script named "{script_name}"'
    )
)
def _given_project_with_script(current_user, db, context, project_name, script_name):
    project, script = _create_project_with_script(db, current_user.id, project_name, script_name)
    context["project"] = project
    context["script"] = script


@given(parsers.parse('a run for the script with status "{run_status}"'))
def _given_run_for_script(current_user, db, context, run_status):
    run = TestRun(
        project_id=context["project"].id,
        script_id=context["script"].id,
        created_by=current_user.id,
        scenario_name=f"scenario-{run_status}",
        engine_type="k6",
        target_vus=10,
        duration_seconds=60,
        status=run_status,
        metrics_summary_json={"http_reqs": 42},
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    context.setdefault("runs", []).append(run)


@given("a project owned by another user")
def _given_foreign_project(db, context):
    other = _create_user(db, "Other User")
    project, _ = _create_project_with_script(db, other.id, "Foreign Project", "foreign.js")
    context["foreign_project"] = project


@given("a run of another user in a foreign project")
def _given_foreign_run(db, context):
    other = _create_user(db, "Other User")
    project, script = _create_project_with_script(db, other.id, "Foreign Project", "foreign.js")
    run = TestRun(
        project_id=project.id,
        script_id=script.id,
        created_by=other.id,
        scenario_name="foreign-scenario",
        engine_type="k6",
        target_vus=1,
        duration_seconds=10,
        status="completed",
        metrics_summary_json={},
    )
    db.add(run)
    db.commit()


# --- When -------------------------------------------------------------------
@when("the user requests the runs of the project")
def _when_project_runs(backend_client, context):
    context["response"] = backend_client.get(f"/api/v1/projects/{context['project'].id}/runs")


@when(parsers.parse('the user requests the runs of the project filtered by status "{status_filter}"'))
def _when_project_runs_filtered(backend_client, context, status_filter):
    context["response"] = backend_client.get(
        f"/api/v1/projects/{context['project'].id}/runs",
        params={"status": status_filter},
    )


@when("the user requests the runs of the foreign project")
def _when_foreign_project_runs(backend_client, context):
    context["response"] = backend_client.get(
        f"/api/v1/projects/{context['foreign_project'].id}/runs"
    )


@when("the user requests the detail of that run")
def _when_run_detail(backend_client, context):
    run = context["runs"][-1]
    context["response"] = backend_client.get(
        f"/api/v1/projects/{context['project'].id}/runs/{run.id}"
    )


@when("the user requests all runs")
def _when_all_runs(backend_client, context):
    context["response"] = backend_client.get("/api/v1/runs")


# --- Then -------------------------------------------------------------------
@then(parsers.re(r"the response contains (?P<count>\d+) runs?"))
def _then_run_count(context, count):
    assert len(context["response"].json()) == int(count)


@then(parsers.parse('all returned runs have status "{expected_status}"'))
def _then_all_have_status(context, expected_status):
    statuses = {run["status"] for run in context["response"].json()}
    assert statuses == {expected_status}


@then("the run detail resolves the project name and script name and creator name")
def _then_detail_names(context):
    data = context["response"].json()
    assert data["project_name"] == context["project"].name
    assert data["script_name"] == context["script"].name
    assert data["creator_name"] == "QA Tester"
