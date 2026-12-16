"""
BDD-Schritte für das Testdaten-Management (TDM-API).

Beschränkt sich bewusst auf Redis-freie Pfade (Instanzen, Pools ohne Spalten),
damit die Tests ohne laufenden Redis-Dienst deterministisch bleiben.
"""

import uuid

import pytest
from pytest_bdd import given, when, then, scenarios, parsers

pytestmark = pytest.mark.usefixtures("current_user")

scenarios("features/test_data_management.feature")


def _create_empty_pool(backend_client, name: str):
    return backend_client.post("/api/v1/tdm/pools", json={"name": name, "columns": []})


# --- Given ------------------------------------------------------------------
@given(parsers.parse('an empty data pool named "{pool_name}"'))
def _given_empty_pool(backend_client, context, pool_name):
    response = _create_empty_pool(backend_client, pool_name)
    assert response.status_code == 200, response.text
    context["pool"] = response.json()


# --- When -------------------------------------------------------------------
@when(parsers.parse('I create a Redis instance named "{instance_name}"'))
def _when_create_instance(backend_client, context, instance_name):
    context["response"] = backend_client.post(
        "/api/v1/tdm/instances", json={"name": instance_name}
    )


@when(parsers.parse('I create an empty data pool named "{pool_name}"'))
def _when_create_empty_pool(backend_client, context, pool_name):
    context["response"] = _create_empty_pool(backend_client, pool_name)


@when("I list the data pools")
def _when_list_pools(backend_client, context):
    context["response"] = backend_client.get("/api/v1/tdm/pools")


@when("I request the pool with a random identifier")
def _when_request_random_pool(backend_client, context):
    context["response"] = backend_client.get(f"/api/v1/tdm/pools/{uuid.uuid4()}")


@when("I delete that pool")
def _when_delete_pool(backend_client, context):
    delete_resp = backend_client.delete(f"/api/v1/tdm/pools/{context['pool']['id']}")
    context["response"] = delete_resp
    # Pool-Liste nach dem Löschen neu laden, damit die "does not contain"-Prüfung greift
    context["pool_list_response"] = backend_client.get("/api/v1/tdm/pools")


# --- Then -------------------------------------------------------------------
@then(parsers.parse('the created instance is named "{instance_name}"'))
def _then_instance_named(context, instance_name):
    assert context["response"].json()["name"] == instance_name


@then(parsers.parse('the created pool is named "{pool_name}"'))
def _then_pool_named(context, pool_name):
    assert context["response"].json()["name"] == pool_name


@then(parsers.parse('the pool list contains "{pool_name}"'))
def _then_pool_list_contains(context, pool_name):
    resp = context.get("pool_list_response", context["response"])
    names = {p["name"] for p in resp.json()}
    assert pool_name in names


@then(parsers.parse('the pool list does not contain "{pool_name}"'))
def _then_pool_list_not_contains(context, pool_name):
    resp = context.get("pool_list_response", context["response"])
    names = {p["name"] for p in resp.json()}
    assert pool_name not in names
