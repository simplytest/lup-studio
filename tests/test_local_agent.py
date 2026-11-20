"""
BDD-Schritte für den lokalen Agenten (on-demand 1-VU-Validierungsläufe).

Deckt Health-Status, Skript-Deploy, die Ablehnung eines Starts ohne Deploy
sowie die Ausführung von Shell-Befehlen über den Agenten ab.
"""

from pytest_bdd import when, then, scenarios, parsers

from src.agent.config import AgentConfig

scenarios("features/local_agent.feature")


# --- When -------------------------------------------------------------------
@when("I request the agent health status")
def _when_agent_health(agent_client, context):
    context["response"] = agent_client.get("/health")


@when(parsers.parse('I deploy a k6 script named "{script_name}" for run "{run_id}"'))
def _when_deploy_script(agent_client, context, script_name, run_id):
    context["run_id"] = run_id
    context["response"] = agent_client.post(
        f"/api/v1/agent/runs/{run_id}/deploy",
        json={
            "engine": "k6",
            "script_name": script_name,
            "script_content": "export default function () {}",
        },
    )


@when(parsers.parse('I start run "{run_id}" for script "{script_name}"'))
def _when_start_run(agent_client, context, run_id, script_name):
    context["response"] = agent_client.post(
        f"/api/v1/agent/runs/{run_id}/start",
        json={"engine": "k6", "script_name": script_name, "vus": 1, "duration": "5s"},
    )


@when(parsers.parse('I execute the command "{command}"'))
def _when_execute_command(agent_client, context, command):
    context["response"] = agent_client.post("/api/v1/agent/exec", json={"command": command})


# --- Then -------------------------------------------------------------------
@then(parsers.parse('the agent runtime status is "{expected_status}"'))
def _then_runtime_status(context, expected_status):
    assert context["response"].json()["runtime"]["status"] == expected_status


@then(parsers.parse('the deployed run workspace contains the script "{script_name}"'))
def _then_workspace_contains_script(context, script_name):
    script_path = AgentConfig.RUNS_DIR / context["run_id"] / "workspace" / script_name
    assert script_path.exists()


@then(parsers.parse('the command output contains "{expected}"'))
def _then_command_output_contains(context, expected):
    assert expected in context["response"].json()["stdout"]
