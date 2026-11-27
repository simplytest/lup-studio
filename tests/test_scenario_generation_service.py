"""Unit tests for OpenAPI-derived scenario generation."""

from src.backend.services.scenario_generation_service import ScenarioGenerationService


def test_loopback_first_prefers_a_remote_openapi_server():
    servers = [
        "http://localhost:8000/api",
        "https://api.example.com/v1",
        "http://127.0.0.1:8080/api",
    ]

    assert ScenarioGenerationService._preferred_openapi_server(servers) == (
        "https://api.example.com/v1"
    )


def test_loopback_first_is_kept_when_there_is_no_remote_alternative():
    servers = [
        "http://localhost:8000/api",
        "http://127.0.0.1:8080/api",
        "http://[::1]:8081/api",
    ]

    assert ScenarioGenerationService._preferred_openapi_server(servers) == servers[0]


def test_empty_openapi_server_list_returns_none():
    assert ScenarioGenerationService._preferred_openapi_server([]) is None


def test_login_is_inserted_before_protected_operations_and_binds_token():
    operations = [
        {
            "method": "POST",
            "path": "/api/users/token/login",
            "summary": "User login",
            "operation_id": "loginUser",
            "request_body": {
                "type": "json",
                "content": '{"username":"demo","password":"secret"}',
            },
            "response_token_path": "$.token",
            "security": [],
        },
        {
            "method": "POST",
            "path": "/api/pizzas",
            "summary": "Create pizza",
            "operation_id": "createPizza",
            "security": [{"authToken": []}],
        },
    ]

    flow = ScenarioGenerationService._build_flow_ir(
        "Create pizza",
        "Create a pizza",
        "https://api.example.com",
        operations,
        {
            "authToken": {
                "type": "apiKey",
                "in": "header",
                "name": "Authorization",
                "description": 'Format: "Token {token}"',
            }
        },
    )

    login_node, protected_node = flow["sections"]["action"]
    assert login_node["config"]["url"] == "{{ base_url }}/api/users/token/login"
    assert login_node["config"]["body"] == {
        "type": "json",
        "content": '{"username":"demo","password":"secret"}',
    }
    assert login_node["config"]["extract"] == [
        {
            "type": "jsonpath",
            "var": "authToken",
            "path": "$.token",
            "default": "",
        }
    ]
    assert protected_node["config"]["headers"]["Authorization"] == (
        "Token {{ vars.authToken }}"
    )
    assert {"name": "authToken", "value": ""} in flow["variables"]


def test_only_one_matching_login_is_inserted_when_swagger_has_multiple():
    operations = [
        {
            "method": "POST",
            "path": "/api/users/login",
            "summary": "User login",
            "operation_id": "userLogin",
            "response_token_path": "$.token",
            "security": [],
        },
        {
            "method": "POST",
            "path": "/api/admin/login",
            "summary": "Admin login",
            "operation_id": "adminLogin",
            "response_token_path": "$.token",
            "security": [],
        },
        {
            "method": "GET",
            "path": "/api/pizzas",
            "summary": "Create pizza",
            "operation_id": "createPizza",
            "security": [{"authToken": []}],
        },
    ]
    schemes = {
        "authToken": {
            "type": "apiKey",
            "in": "header",
            "name": "Authorization",
        }
    }

    flow = ScenarioGenerationService._build_flow_ir(
        "User pizza login", "Create pizza", "https://api.example.com",
        operations, schemes
    )

    action = flow["sections"]["action"]
    assert len(action) == 2
    assert action[0]["config"]["url"] == "{{ base_url }}/api/users/login"


def test_login_schema_token_path_resolves_local_openapi_refs():
    spec = {
        "components": {
            "schemas": {
                "LoginResponse": {
                    "type": "object",
                    "properties": {
                        "data": {"$ref": "#/components/schemas/TokenData"}
                    },
                },
                "TokenData": {
                    "type": "object",
                    "properties": {"access_token": {"type": "string"}},
                },
            }
        }
    }
    responses = {
        "200": {
            "content": {
                "application/json": {
                    "schema": {"$ref": "#/components/schemas/LoginResponse"}
                }
            }
        }
    }

    assert ScenarioGenerationService._openapi_response_token_path(
        responses, spec
    ) == "$.data.access_token"


def test_swagger_2_response_schema_can_supply_token_path():
    responses = {
        "200": {
            "schema": {
                "type": "object",
                "properties": {"token": {"type": "string"}},
            }
        }
    }

    assert ScenarioGenerationService._openapi_response_token_path(responses) == "$.token"


def test_login_request_body_uses_required_fields_from_a_referenced_schema():
    spec = {
        "components": {
            "requestBodies": {
                "LoginRequest": {
                    "content": {
                        "application/json": {
                            "schema": {"$ref": "#/components/schemas/Credentials"}
                        }
                    }
                }
            },
            "schemas": {
                "Credentials": {
                    "type": "object",
                    "required": ["username", "password"],
                    "properties": {
                        "username": {
                            "type": "string",
                            "example": "demo-user",
                        },
                        "password": {"type": "string"},
                    },
                }
            },
        }
    }

    request_body = ScenarioGenerationService._openapi_request_body_example(
        {"$ref": "#/components/requestBodies/LoginRequest"}, spec
    )

    assert request_body == {
        "type": "json",
        "content": '{"username": "demo-user", "password": ""}',
    }


def test_or_security_uses_available_token_scheme_without_adding_unbound_headers():
    operations = [
        {
            "method": "POST",
            "path": "/api/users/login",
            "summary": "Login",
            "operation_id": "login",
            "response_token_path": "$.token",
            "security": [],
        },
        {
            "method": "GET",
            "path": "/api/pizzas",
            "summary": "Pizza list",
            "operation_id": "listPizzas",
            "security": [{"clientCertificate": []}, {"authToken": []}],
        },
    ]
    schemes = {
        "authToken": {
            "type": "apiKey",
            "in": "header",
            "name": "Authorization",
            "description": "Authorization value uses Token {token}",
        },
        "clientCertificate": {"type": "mutualTLS"},
    }

    flow = ScenarioGenerationService._build_flow_ir(
        "Pizza list", "", "https://api.example.com", operations, schemes
    )

    request_headers = flow["sections"]["action"][1]["config"]["headers"]
    assert request_headers == {"Authorization": "Token {{ vars.authToken }}"}
