"""
BDD-Schritte für die Request-Sammlung (Postman-fachliche Request-Werkbank).

Prüft das DOM-freie Shared-Modul ``request_collection_model.js`` über einen
kleinen Node-Helfer (Roundtrip, Stapel-Filter, Flow-Promotion, Testdaten-
Interpolation, Livelauf-Payload) sowie die Backend-Verankerung der Entität
(``classify_storage_bucket`` → Bucket ``requests``).
"""

import json
import subprocess
from pathlib import Path

from pytest_bdd import given, when, then, scenarios, parsers

from src.backend.services.git_workspace_service import GitWorkspaceService

scenarios("features/request_collection.feature")

_HELPER = Path(__file__).resolve().parent / "helpers" / "request_collection_pipeline.mjs"


def _run_model(spec: dict) -> dict:
    """Wendet eine Operation auf das Shared-Modul an und liefert das Ergebnis-JSON."""
    result = subprocess.run(
        ["node", str(_HELPER)],
        input=json.dumps(spec),
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def _request(url: str, method: str = "GET", stacked: bool = False, status: int = 200) -> dict:
    return {
        "id": f"req_{abs(hash((method, url, stacked))) % 100000}",
        "name": f"{method} {url}",
        "method": method,
        "url": url,
        "headers": [],
        "query": [],
        "cookies": [],
        "variables": [],
        "body": "",
        "body_type": "none",
        "stacked": stacked,
        "expect": {"status": status},
    }


# --- Given ------------------------------------------------------------------
@given(parsers.parse('a request collection with one GET request to "{url}"'))
def _given_collection_single_get(context, url):
    context["collection"] = {"meta": {"name": "BDD"}, "requests": [_request(url)]}


@given("a malformed request collection payload")
def _given_malformed_collection(context):
    context["raw_content"] = '{"requests": '


@given(parsers.parse('a request collection with a stacked request to "{url}"'))
def _given_collection_with_stacked(context, url):
    context["collection"] = {"meta": {"name": "BDD"}, "requests": [_request(url, stacked=True)]}


@given(parsers.parse('a request to "{url}" that is not stacked'))
def _given_additional_unstacked(context, url):
    context["collection"]["requests"].append(_request(url, stacked=False))


@given(
    parsers.parse(
        'a request collection with a stacked POST request to "{url}" expecting status {status:d}'
    )
)
def _given_collection_stacked_post(context, url, status):
    context["collection"] = {
        "meta": {"name": "BDD"},
        "requests": [_request(url, method="POST", stacked=True, status=status)],
    }


@given(parsers.parse('a request to "{url}" with body type "{body_type}"'))
def _given_request_with_body_type(context, url, body_type):
    request = _request(url)
    request["body_type"] = body_type
    context["request"] = request


@given(parsers.parse('a request to "{url}"'))
def _given_request(context, url):
    context["request"] = _request(url)


@given(parsers.parse('the request declares the variable "{key}" with value "{value}"'))
def _given_request_variable(context, key, value):
    context["request"].setdefault("variables", []).append({"key": key, "value": value})


@given(parsers.parse('the request has the query parameter "{key}" with value "{value}"'))
def _given_request_query(context, key, value):
    context["request"].setdefault("query", []).append(
        {"key": key, "value": value, "enabled": True}
    )


@given(parsers.parse('the request has a disabled header "{key}" with value "{value}"'))
def _given_request_disabled_header(context, key, value):
    context["request"].setdefault("headers", []).append(
        {"key": key, "value": value, "enabled": False}
    )


@given(parsers.parse('the request has the header "{key}" with value "{value}"'))
def _given_request_header(context, key, value):
    context["request"].setdefault("headers", []).append(
        {"key": key, "value": value, "enabled": True}
    )


@given(parsers.parse('the request has the cookie "{key}" with value "{value}"'))
def _given_request_cookie(context, key, value):
    context["request"].setdefault("cookies", []).append(
        {"key": key, "value": value, "enabled": True}
    )


# --- When -------------------------------------------------------------------
@when("I serialize and parse the request collection")
def _when_serialize_and_parse(context):
    context["result"] = _run_model({"op": "roundtrip", "collection": context["collection"]})


@when("I parse the request collection")
def _when_parse_collection(context):
    context["result"] = _run_model({"op": "tolerate", "raw_content": context["raw_content"]})


@when("I promote the request collection to a flow")
def _when_promote(context):
    context["result"] = _run_model({"op": "stack", "collection": context["collection"]})


@when("I build the execution payload")
def _when_build_payload(context):
    context["result"] = _run_model({"op": "payload", "request": context["request"]})


# --- Then -------------------------------------------------------------------
@then(parsers.parse('the collection keeps one request with method "{method}" and url "{url}"'))
def _then_collection_roundtrip(context, method, url):
    result = context["result"]
    assert result["ok"] is True
    assert len(result["requests"]) == 1
    assert result["requests"][0]["method"] == method
    assert result["requests"][0]["url"] == url


@then("the serialized collection carries an updated timestamp")
def _then_updated_timestamp(context):
    assert context["result"]["has_updated_at"] is True


@then(parsers.parse("the parsed payload is a valid request collection with {count:d} requests"))
def _then_tolerant_parse(context, count):
    result = context["result"]
    assert result["ok"] is True
    assert result["is_collection"] is True
    assert result["request_count"] == count


@then(parsers.parse("the flow contains {count:d} http request node"))
def _then_flow_node_count(context, count):
    assert context["result"]["node_count"] == count


@then(parsers.parse("the stacked request count is {count:d}"))
def _then_stacked_count(context, count):
    assert context["result"]["stacked_count"] == count


@then(parsers.parse('the flow node type is "{node_type}"'))
def _then_flow_node_type(context, node_type):
    assert context["result"]["node_types"] == [node_type]


@then(parsers.parse('the flow node url is "{url}"'))
def _then_flow_node_url(context, url):
    assert context["result"]["node_urls"] == [url]


@then(parsers.parse("the flow node expects status {status:d}"))
def _then_flow_node_status(context, status):
    node = context["result"]["flow"]["sections"]["action"][0]
    assert node["config"]["checks"][0]["value"] == status


@then(parsers.parse('the payload url is "{url}"'))
def _then_payload_url(context, url):
    assert context["result"]["payload"]["url"] == url


@then(parsers.parse('the payload does not contain the header "{key}"'))
def _then_payload_header_absent(context, key):
    assert key not in context["result"]["payload"]["headers"]


@then(parsers.parse('the payload header "{key}" is "{value}"'))
def _then_payload_header_equals(context, key, value):
    assert context["result"]["payload"]["headers"].get(key) == value


@then("the payload body is empty")
def _then_payload_body_empty(context):
    assert context["result"]["payload"]["body"] is None


# --- Backend-Verankerung: Bucket-Klassifizierung ----------------------------
def test_requests_file_is_classified_into_requests_bucket():
    assert GitWorkspaceService.classify_storage_bucket("api_smoke.requests.json") == "requests"


def test_request_collection_file_type_overrides_extension():
    assert (
        GitWorkspaceService.classify_storage_bucket(
            "beliebig.json", script_options={"file_type": "request_collection"}
        )
        == "requests"
    )


def test_request_collection_bucket_is_standard():
    folders = GitWorkspaceService.get_standard_workspace_folders()
    assert "requests" in folders
