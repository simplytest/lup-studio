"""
BDD-Schritte für den Shared Flow-Compiler.

Ruft die echte Flow-Studio-Pipeline (Plugin-Registry -> IR-Modell ->
k6-Compiler) über einen kleinen Node-Helfer auf und prüft das Ergebnis.
"""

import json
import subprocess
from pathlib import Path

from pytest_bdd import given, when, then, scenarios, parsers

scenarios("features/flow_compiler.feature")

_HELPER = Path(__file__).resolve().parent / "helpers" / "compile_flow.mjs"


def _compile_flow(spec: dict) -> dict:
    """Kompiliert eine Flow-Spezifikation über den Node-Helfer und liefert das Ergebnis-JSON."""
    result = subprocess.run(
        ["node", str(_HELPER)],
        input=json.dumps(spec),
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


# --- Given ------------------------------------------------------------------
@given(parsers.parse('an empty flow named "{flow_name}"'))
def _given_empty_flow(context, flow_name):
    context["spec"] = {"name": flow_name, "nodes": []}


@given(
    parsers.parse(
        'the flow contains an HTTP GET request to "{url}" with a status check of {expected_status:d}'
    )
)
def _given_http_request(context, url, expected_status):
    node = {
        "id": "n_http",
        "type": "http.request",
        "name": "GET request",
        "config": {
            "method": "GET",
            "url": url,
            "checks": [
                {"type": "status", "op": "eq", "value": expected_status, "on_fail": "continue"}
            ],
        },
    }
    context["spec"]["nodes"].append({"node": node, "target": {"section": "action"}})


@given(parsers.parse('the flow contains a node of unknown type "{node_type}"'))
def _given_unknown_node(context, node_type):
    node = {"id": "n_unknown", "type": node_type, "name": "Unknown", "config": {}}
    context["spec"]["nodes"].append({"node": node, "target": {"section": "action"}})


@given(parsers.parse('the flow declares a test data source "{source_name}" with columns "{columns}"'))
def _given_testdata_source(context, source_name, columns):
    context["spec"]["testdata"] = [
        {"name": source_name, "columns": [c.strip() for c in columns.split(",") if c.strip()]}
    ]


# --- When -------------------------------------------------------------------
@when("I compile the flow")
def _when_compile_flow(context):
    context["result"] = _compile_flow(context["spec"])


# --- Then -------------------------------------------------------------------
@then("the compilation succeeds")
def _then_compilation_succeeds(context):
    assert context["result"]["ok"] is True, context["result"].get("error")


@then("the compilation fails")
def _then_compilation_fails(context):
    assert context["result"]["ok"] is False


@then("the generated script imports the luprunner flow runtime")
def _then_imports_runtime(context):
    assert "./luprunner/flow_runtime.js" in context["result"]["code"]


@then(parsers.parse('the generated script calls "{snippet}"'))
def _then_script_calls(context, snippet):
    assert snippet in context["result"]["code"]


@then(parsers.parse('the generated script contains "{snippet}"'))
def _then_script_contains(context, snippet):
    assert snippet in context["result"]["code"]
