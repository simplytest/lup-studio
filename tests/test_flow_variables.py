"""BDD-Schritte für Testdaten-Mappings und reversible Flow-Ersetzungen."""

import json
import subprocess
from pathlib import Path

from pytest_bdd import given, when, then, scenarios, parsers

scenarios("features/flow_variables.feature")

_HELPER = Path(__file__).resolve().parent / "helpers" / "flow_variables.mjs"


def _run_flow_operation(spec: dict) -> dict:
    result = subprocess.run(
        ["node", str(_HELPER)],
        input=json.dumps(spec),
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


@given('a flow has two test data tables with an "id" column and distinct previews')
def _given_testdata_tables(context):
    context["flow"] = {
        "testdata": [
            {
                "name": "users-production.csv",
                "columns": ["id"],
                "preview": {"id": "u-17"},
            },
            {
                "name": "admins production",
                "columns": ["id"],
                "preview": {"id": "a-99"},
            },
        ],
        "variable_mappings": [],
    }


@given('the flow maps "userId" and "adminId" to their respective table ids')
def _given_distinct_mappings(context):
    context["flow"]["variable_mappings"] = [
        {"variable": "userId", "source": "users_production_csv.id"},
        {"variable": "adminId", "source": "admins_production.id"},
    ]


@when("I resolve the flow variable mappings")
def _when_resolve_mappings(context):
    context["result"] = _run_flow_operation(
        {"op": "resolve-mappings", "flow": context["flow"]}
    )


@then(parsers.parse('"{variable}" resolves to "{value}"'))
def _then_mapping_value(context, variable, value):
    assert context["result"]["values"][variable] == value


@given('a request URL has two tracked "vars.session" replacements')
def _given_replaced_url(context):
    context["node"] = {
        "id": "repeated",
        "type": "http.request",
        "config": {
            "url": "{{ vars.session }}-{{ vars.session }}",
            "_replacements": [
                {"fieldKey": "url", "varName": "vars.session", "originalValue": "short"},
                {
                    "fieldKey": "url",
                    "varName": "vars.session",
                    "originalValue": "very-long-token",
                },
            ],
        },
    }


@when(parsers.parse('I undo occurrence {occurrence:d} of "{variable}" in the URL'))
def _when_undo_replacement(context, occurrence, variable):
    context["result"] = _run_flow_operation(
        {
            "op": "undo",
            "node": context["node"],
            "field_key": "url",
            "var_name": variable,
            "nth_index": occurrence - 1,
        }
    )


@then("the undo succeeds")
def _then_undo_succeeds(context):
    assert context["result"]["did_undo"] is True


@then(parsers.parse('the URL is "{url}"'))
def _then_url_value(context, url):
    assert context["result"]["node"]["config"]["url"] == url


@then(parsers.parse("one tracked replacement remains"))
def _then_one_replacement_remains(context):
    assert len(context["result"]["node"]["config"]["_replacements"]) == 1


@given('an HTTP flow has the literal value "a+b" in a request before and after the source node')
def _given_later_request_values(context):
    before = {
        "id": "before",
        "type": "http.request",
        "config": {"url": "https://api.example.test/a+b"},
    }
    source = {"id": "source", "type": "http.request", "config": {"url": "/login"}}
    later = {
        "id": "later",
        "type": "http.request",
        "config": {
            "url": "https://api.example.test/a+b/a+b",
            "query": {"q": "a+b"},
            "headers": {"X-Value": "a+b"},
            "cookies": {"session": "a+b"},
            "body": {"content": "a+b"},
        },
    }
    context["flow"] = {
        "sections": {
            "setup": [before, source],
            "init": [],
            "action": [later],
            "finish": [],
            "teardown": [],
        }
    }


@when(parsers.parse('I replace "{value}" in all subsequent requests with "{variable}"'))
def _when_replace_subsequent(context, value, variable):
    context["result"] = _run_flow_operation(
        {
            "op": "replace-subsequent",
            "flow": context["flow"],
            "source_id": "source",
            "value": value,
            "var_name": variable,
        }
    )


@then(parsers.parse("{count:d} occurrences are replaced and tracked"))
def _then_replacements_tracked(context, count):
    assert context["result"]["count"] == count
    later = context["result"]["flow"]["sections"]["action"][0]
    assert len(later["config"]["_replacements"]) == count


@then('all later request fields use "{{ vars.session_id }}"')
def _then_later_fields_replaced(context):
    config = context["result"]["flow"]["sections"]["action"][0]["config"]
    assert config["url"] == (
        "https://api.example.test/{{ vars.session_id }}/{{ vars.session_id }}"
    )
    assert config["query"]["q"] == "{{ vars.session_id }}"
    assert config["headers"]["X-Value"] == "{{ vars.session_id }}"
    assert config["cookies"]["session"] == "{{ vars.session_id }}"
    assert config["body"]["content"] == "{{ vars.session_id }}"


@then("the earlier request remains unchanged")
def _then_earlier_request_unchanged(context):
    before = context["result"]["flow"]["sections"]["setup"][0]
    assert before["config"]["url"] == "https://api.example.test/a+b"
