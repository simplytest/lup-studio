"""
Unit-Tests für den Live-Einzelschritt-Runner (flow_step_runner.js).

Fokus: Der Request-Body wird aus dem kanonischen Feld ``body.content``
aufgebaut (konsistent zu Flow-Editor, Plugin-Defaults und k6-/JMeter-Compiler).
Damit werden auch nicht aufgezeichnete REST-APIs (z. B. POST mit JSON-Payload)
im Flow-Element-Editor korrekt getestet.
"""

import json
import subprocess
from pathlib import Path

_HELPER = Path(__file__).resolve().parent / "helpers" / "flow_step_runner_body.mjs"


def _run_runner(
    flow: dict,
    vars: dict | None = None,
    target_node_id: str | None = None,
    responses: list[dict] | None = None,
) -> dict:
    spec = {
        "flow": flow,
        "vars": vars or {},
        "targetNodeId": target_node_id,
        "responses": responses or [],
    }
    result = subprocess.run(
        ["node", str(_HELPER)],
        input=json.dumps(spec),
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def _flow_with_node(node_config: dict, method: str = "POST") -> dict:
    return {
        "variables": {},
        "config": {"baseUrl": "https://api.example.com"},
        "sections": {
            "action": [
                {
                    "id": "n1",
                    "type": "http.request",
                    "name": "Test Step",
                    "config": {"method": method, "url": "https://api.example.com/v1/items", **node_config},
                    "wires": [[]],
                }
            ]
        },
    }


def test_json_body_from_content_field_is_sent():
    flow = _flow_with_node({"headers": {"Content-Type": "application/json"}, "body": {"type": "json", "content": '{"name": "{{ itemName }}"}'}})
    out = _run_runner(flow, vars={"itemName": "Widget"})
    assert out["ok"] is True
    assert out["captured"]["payload"]["method"] == "POST"
    assert out["captured"]["payload"]["body"] == '{"name": "Widget"}'


def test_legacy_json_field_is_still_supported():
    flow = _flow_with_node({"body": {"type": "json", "json": '{"x": 1}'}})
    out = _run_runner(flow)
    assert out["captured"]["payload"]["body"] == '{"x": 1}'


def test_raw_body_is_sent_for_put():
    flow = _flow_with_node({"body": {"type": "raw", "content": "plain text"}}, method="PUT")
    out = _run_runner(flow)
    assert out["captured"]["payload"]["body"] == "plain text"


def test_no_body_when_type_is_none():
    flow = _flow_with_node({"body": {"type": "none", "content": "ignored"}})
    out = _run_runner(flow)
    assert out["captured"]["payload"]["body"] is None


def test_no_body_for_get_request():
    flow = _flow_with_node({"body": {"type": "json", "content": '{"a": 1}'}}, method="GET")
    out = _run_runner(flow)
    assert out["captured"]["payload"]["body"] is None


def test_json_body_gets_content_type_header_automatically():
    flow = _flow_with_node({"body": {"type": "json", "content": '{"a": 1}'}})
    out = _run_runner(flow)
    assert out["captured"]["payload"]["headers"].get("Content-Type") == "application/json"


def test_form_body_gets_urlencoded_content_type_header():
    flow = _flow_with_node({"body": {"type": "form", "content": "a=1&b=2"}})
    out = _run_runner(flow)
    assert out["captured"]["payload"]["headers"].get("Content-Type") == "application/x-www-form-urlencoded"


def test_explicit_content_type_is_not_overwritten():
    flow = _flow_with_node({"headers": {"Content-Type": "application/json; charset=utf-8"}, "body": {"type": "json", "content": '{"a": 1}'}})
    out = _run_runner(flow)
    assert out["captured"]["payload"]["headers"].get("Content-Type") == "application/json; charset=utf-8"


def test_no_content_type_header_without_body():
    flow = _flow_with_node({"body": {"type": "none", "content": ""}})
    out = _run_runner(flow)
    assert "Content-Type" not in out["captured"]["payload"]["headers"]


def test_callbacks_report_start_completion_and_skipped_nodes():
    flow = _flow_with_node({})
    flow["sections"]["action"].append(
        {
            "id": "n2",
            "type": "control.noop",
            "name": "Skipped Step",
            "config": {},
            "wires": [[]],
        }
    )

    out = _run_runner(flow)

    assert out["callback_events"] == [
        {
            "nodeId": "n1",
            "index": 0,
            "total": 2,
            "status": "running",
            "success": None,
            "executionStatusCode": None,
        },
        {
            "nodeId": "n1",
            "index": 0,
            "total": 2,
            "status": "completed",
            "success": True,
            "executionStatusCode": 200,
        },
        {
            "nodeId": "n2",
            "index": 1,
            "total": 2,
            "status": "running",
            "success": None,
            "executionStatusCode": None,
        },
        {
            "nodeId": "n2",
            "index": 1,
            "total": 2,
            "status": "skipped",
            "success": None,
            "executionStatusCode": None,
        },
    ]


def test_login_token_is_extracted_and_sent_on_the_following_request():
    flow = {
        "variables": [{"name": "authToken", "value": ""}],
        "settings": {"base_url": "https://api.example.com"},
        "sections": {
            "action": [
                {
                    "id": "login",
                    "type": "http.request",
                    "name": "Login",
                    "config": {
                        "method": "POST",
                        "url": "{{ base_url }}/api/users/token/login",
                        "headers": {},
                        "body": {"type": "json", "content": '{"username":"demo"}'},
                        "extract": [
                            {
                                "type": "jsonpath",
                                "var": "authToken",
                                "path": "$.token",
                                "default": "",
                            }
                        ],
                    },
                },
                {
                    "id": "protected",
                    "type": "http.request",
                    "name": "Protected request",
                    "config": {
                        "method": "GET",
                        "url": "{{ base_url }}/api/pizzas",
                        "headers": {
                            "Authorization": "Token {{ vars.authToken }}"
                        },
                    },
                },
            ]
        },
    }

    out = _run_runner(
        flow,
        responses=[{"body": '{"token":"session-123"}'}, {"body": '{"items":[]}'}],
    )

    assert out["executed_count"] == 2
    assert out["captured_requests"][1]["payload"]["headers"]["Authorization"] == (
        "Token session-123"
    )
