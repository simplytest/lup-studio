"""Regression and security tests for Backend Wave 2 facade parity and security hardening."""

import copy
import inspect
import uuid
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from src.backend.api import project_router
from src.backend.main import app as backend_app
from src.backend.api.project_routes.scripts_router import _is_har_referenced_elsewhere
from src.backend.db.models import (
    DataPool,
    DatabaseConnection,
    Project,
    ProjectScript,
    RedisInstance,
    User,
)
from src.backend.services import git_workspace_service, testdata_service
from src.backend.services.git_workspace.git_utils import (
    resolve_contained_path,
    validate_safe_segment,
)
from src.backend.services.git_workspace_service import GitWorkspaceService
from src.backend.services.scenario_generation_service import ScenarioGenerationService
from src.backend.services.testdata.connection_security import (
    _mask_connection_url,
    _sanitize_pool_metadata,
    _sanitize_recipe_steps,
)
from src.backend.services.testdata.sql_query_service import _validate_read_only_sql


def _collect_router_routes(router, prefix: str = "") -> list[tuple[list[str], str]]:
    """Flatten FastAPI routes including nested `_IncludedRouter` wrappers."""
    collected = []
    for entry in router.routes:
        if hasattr(entry, "original_router"):
            sub_prefix = prefix + (entry.include_context.prefix or "")
            collected.extend(_collect_router_routes(entry.original_router, sub_prefix))
        elif hasattr(entry, "methods") and hasattr(entry, "path"):
            collected.append((sorted(entry.methods), prefix + entry.path))
    return collected


def _own_callable_names(cls) -> set[str]:
    """Return all non-dunder callable attributes declared across a class MRO."""
    names = set()
    for base in cls.__mro__:
        if base is object:
            continue
        for key, value in base.__dict__.items():
            if key.startswith("__"):
                continue
            if isinstance(value, (staticmethod, classmethod)) or callable(value):
                names.add(key)
    return names


# ---------------------------------------------------------------------------
# 1. Wave 2 Facade Parity
# ---------------------------------------------------------------------------


def test_project_router_facade_exposes_27_routes_with_static_precedence():
    """Verify project_router exposes all 27 routes with static paths before `/{project_id}`."""
    routes = _collect_router_routes(project_router.router)
    paths = [path for _methods, path in routes]

    assert len(routes) == 27
    assert callable(project_router._workspace_archive_path)

    convert_har_idx = paths.index("/api/v1/projects/convert-har")
    workspace_trash_idx = paths.index("/api/v1/projects/workspace-trash")
    first_param_idx = next(i for i, p in enumerate(paths) if "{project_id}" in p)

    assert convert_har_idx < first_param_idx
    assert workspace_trash_idx < first_param_idx


def test_wave2_service_facades_preserve_method_and_constant_parity():
    """Verify TestdataService, GitWorkspaceService, and ScenarioGenerationService facade surfaces."""
    tdm_callables = [
        name for name, val in inspect.getmembers(testdata_service.TestdataService)
        if not name.startswith("__") and callable(val)
    ]
    assert len(tdm_callables) == 53
    assert testdata_service._mask_connection_url is _mask_connection_url

    git_public_methods = [name for name in _own_callable_names(GitWorkspaceService) if not name.startswith("_")]
    assert len(git_public_methods) == 34
    expected_git_constants = {
        "GITIGNORE_TEMPLATE",
        "JMETER_STARTER_TEMPLATE",
        "K6_STARTER_TEMPLATE",
        "PRIMARY_STANDARD_FOLDERS",
        "README_TEMPLATE",
        "STANDARD_WORKSPACE_FOLDERS",
        "TRASH_DIR_NAME",
        "TRASH_ENTRIES_DIR_NAME",
    }
    assert expected_git_constants.issubset(set(git_workspace_service.__all__))
    for const_name in expected_git_constants:
        assert hasattr(git_workspace_service, const_name)

    scenario_methods = _own_callable_names(ScenarioGenerationService)
    assert len(scenario_methods) >= 31
    for required_method in (
        "_preferred_openapi_server",
        "_build_flow_ir",
        "_openapi_response_token_path",
        "_openapi_request_body_example",
        "_parse_json",
        "generate",
        "apply",
        "list_applied",
        "update_task",
        "delete_task",
        "delete_all_tasks",
    ):
        assert hasattr(ScenarioGenerationService, required_method)


# ---------------------------------------------------------------------------
# 2. Critical Search Auth & DB URL Masking
# ---------------------------------------------------------------------------


def test_project_search_requires_authentication(backend_client):
    """Unauthenticated POST /api/v1/projects/{id}/search must return 401."""
    response = backend_client.post(
        f"/api/v1/projects/{uuid.uuid4()}/search",
        json={"query": "http"},
    )
    assert response.status_code == 401


def test_project_search_rejects_unowned_project_with_404(backend_client, current_user, db):
    """Authenticated user searching another user's project must receive 404."""
    other_user = User(
        id=uuid.uuid4(),
        email=f"other-{uuid.uuid4().hex[:6]}@luprunner.dev",
        password_hash="unused",
        name="Other Owner",
        local_workspace_path="/tmp/luprunner_other_ws",
    )
    db.add(other_user)
    db.flush()

    other_project = Project(
        id=uuid.uuid4(),
        owner_id=other_user.id,
        name="Private Project",
        engine_type="k6",
        config_json={},
    )
    db.add(other_project)
    db.commit()

    response = backend_client.post(
        f"/api/v1/projects/{other_project.id}/search",
        json={"query": "http"},
    )
    assert response.status_code == 404


def test_project_search_masks_db_and_pool_urls_and_limits_regex_length(backend_client, current_user, db):
    """Owned project search masks DB connection URLs in matches and rejects regex > 256 chars."""
    project = Project(
        id=uuid.uuid4(),
        owner_id=current_user.id,
        name="Search Masking Project",
        engine_type="k6",
        config_json={},
    )
    db.add(project)
    db.flush()

    db_secret = "UltraSecret#DbPass1"
    pool_secret = "PoolSecret@Pass2"

    db.add(
        DatabaseConnection(
            id=uuid.uuid4(),
            name="Prod Warehouse",
            db_type="postgres",
            connection_url=f"postgresql://svc:{db_secret}@db.internal:5432/warehouse",
        )
    )
    db.add(
        DataPool(
            id=uuid.uuid4(),
            project_id=project.id,
            name="orders_pool",
            scope="project",
            metadata_json={
                "connection_url": f"postgresql://pool:{pool_secret}@db.internal:5432/orders",
            },
        )
    )
    db.commit()

    res = backend_client.post(
        f"/api/v1/projects/{project.id}/search",
        json={
            "query": "://",
            "scope_scripts": False,
            "scope_testdata": True,
            "scope_scenarios": False,
            "scope_sla": False,
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["total_matches"] >= 2
    assert "****" in res.text
    assert db_secret not in res.text
    assert pool_secret not in res.text

    # Regex queries exceeding 256 characters must be rejected with HTTP 400.
    long_regex_res = backend_client.post(
        f"/api/v1/projects/{project.id}/search",
        json={"query": "a" * 257, "is_regex": True},
    )
    assert long_regex_res.status_code == 400


# ---------------------------------------------------------------------------
# 3. TDM Credential Masking, Redis Masking & SQL Read-Only Guard
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw_url", "secret_fragment", "expected_contains"),
    [
        ("postgresql://admin:MyP#ss@db.local:5432/shop", "MyP#ss", "****"),
        ("postgresql://admin:p@ssword@db.local:5432/shop", "p@ssword", "****"),
        ("postgresql://admin:p?ss@db.local:5432/shop", "p?ss", "****"),
        ("redis://:secret@cache.local:6379/0", "secret", "redis://:****@cache.local:6379/0"),
        ("postgresql://db.local/shop?password=topsecret&ssl=1", "topsecret", "password=****"),
        ("Server=db.local;Database=shop;Pwd=Secret!;", "Secret!", "Pwd=****"),
    ],
)
def test_mask_connection_url_redacts_all_secret_variants(raw_url, secret_fragment, expected_contains):
    """Verify `_mask_connection_url` masks credentials with special characters and DSN parameters."""
    masked = _mask_connection_url(raw_url)
    assert secret_fragment not in masked
    assert expected_contains in masked


def test_mask_connection_url_preserves_sqlite_memory_url():
    """Verify credential-less SQLite URLs pass through `_mask_connection_url` untouched."""
    assert _mask_connection_url("sqlite:///:memory:") == "sqlite:///:memory:"


def test_tdm_connections_api_masks_secrets_and_tests_by_connection_id(backend_client, current_user, db):
    """Verify TDM connections mask URLs in API responses, store real URLs in DB, and test by connection_id."""
    secret = "RealDb#Secret99"
    pg_url = f"postgresql://svc:{secret}@pg.internal:5432/app"

    create_pg = backend_client.post(
        "/api/v1/tdm/connections",
        json={"name": "Masked PG", "db_type": "postgres", "connection_url": pg_url},
    )
    assert create_pg.status_code == 200, create_pg.text
    pg_dto = create_pg.json()
    assert secret not in pg_dto["connection_url"]
    assert "****" in pg_dto["connection_url"]

    # Confirm the database still stores the unmasked secret for server-side execution.
    db_row = db.query(DatabaseConnection).filter(DatabaseConnection.id == uuid.UUID(pg_dto["id"])).first()
    assert db_row is not None
    assert db_row.connection_url == pg_url

    list_res = backend_client.get("/api/v1/tdm/connections")
    assert list_res.status_code == 200
    assert secret not in list_res.text
    assert any(item["id"] == pg_dto["id"] and "****" in item["connection_url"] for item in list_res.json())

    # Create an in-memory SQLite profile and test connectivity via connection_id.
    create_sqlite = backend_client.post(
        "/api/v1/tdm/connections",
        json={"name": "Local SQLite", "db_type": "sqlite", "connection_url": "sqlite:///:memory:"},
    )
    assert create_sqlite.status_code == 200
    sqlite_id = create_sqlite.json()["id"]

    ok_test = backend_client.post("/api/v1/tdm/connections/test", json={"connection_id": sqlite_id})
    assert ok_test.status_code == 200
    assert ok_test.json()["status"] == "CONNECTED"

    unknown_test = backend_client.post("/api/v1/tdm/connections/test", json={"connection_id": str(uuid.uuid4())})
    assert unknown_test.status_code == 200
    assert unknown_test.json()["status"] == "ERROR"

    empty_test = backend_client.post("/api/v1/tdm/connections/test", json={})
    assert empty_test.status_code == 200
    assert empty_test.json()["status"] == "ERROR"


def test_sanitize_pool_metadata_and_recipe_steps_do_not_mutate_source():
    """Verify deep sanitization masks top-level and nested recipe step URLs without mutating input."""
    original_meta = {
        "connection_url": "postgresql://u:TopSecret#1@db:5432/a",
        "db_connection_url": "postgresql://u:TopSecret@2@db:5432/b",
        "recipe_steps": [
            {
                "id": "step_1",
                "type": "sql_query",
                "params": {
                    "connection_url": "postgresql://u:StepSecret?3@db:5432/c",
                    "db_connection_url": "redis://:RedisSecret4@cache:6379/0",
                    "sql_query": "SELECT 1",
                },
            }
        ],
    }
    snapshot = copy.deepcopy(original_meta)

    sanitized_meta = _sanitize_pool_metadata(original_meta)
    sanitized_steps = _sanitize_recipe_steps(original_meta["recipe_steps"])

    assert original_meta == snapshot
    for secret in ("TopSecret#1", "TopSecret@2", "StepSecret?3", "RedisSecret4"):
        assert secret not in str(sanitized_meta)
    assert "StepSecret?3" not in str(sanitized_steps)
    assert "RedisSecret4" not in str(sanitized_steps)
    assert "****" in sanitized_meta["connection_url"]
    assert "****" in sanitized_steps[0]["params"]["connection_url"]


def test_tdm_instances_endpoint_masks_redis_urls(backend_client, current_user, db, monkeypatch):
    """Verify GET /api/v1/tdm/instances returns masked master, prod, and docker URLs."""
    db.add(
        RedisInstance(
            id=uuid.uuid4(),
            name="Secured Redis",
            master_url="redis://:MasterPass#1@127.0.0.1:6382/0",
            prod_url="redis://produser:ProdPass@2@127.0.0.1:6380/0",
            docker_prod_url="redis://:DockerPass?3@luprunner-redis:6379/0",
            is_default=True,
            status="ONLINE",
        )
    )
    db.commit()

    fake_redis = MagicMock()
    fake_redis.ping.return_value = True
    monkeypatch.setattr("src.backend.services.testdata.redis_instances.redis.Redis.from_url", lambda *a, **kw: fake_redis)

    res = backend_client.get("/api/v1/tdm/instances")
    assert res.status_code == 200, res.text
    items = res.json()
    assert len(items) == 1
    for secret in ("MasterPass#1", "ProdPass@2", "DockerPass?3"):
        assert secret not in res.text
    assert "****" in items[0]["master_url"]
    assert "****" in items[0]["prod_url"]
    assert "****" in items[0]["docker_prod_url"]


@pytest.mark.parametrize(
    ("method", "path", "payload"),
    [
        ("GET", "/api/v1/tdm/pools", None),
        ("GET", "/api/v1/tdm/instances", None),
        ("GET", "/api/v1/tdm/connections", None),
        ("POST", "/api/v1/tdm/sql/preview", {"sql_query": "SELECT 1", "connection_url": "sqlite:///:memory:"}),
        ("POST", "/api/v1/tdm/lua-scripts/test", {"lua_code": "return 'ok'"}),
        ("GET", "/api/v1/tdm/backup/full", None),
    ],
)
def test_tdm_studio_routes_require_authentication(backend_client, method, path, payload):
    """Unauthenticated requests to Studio TDM routes must return HTTP 401."""
    res = backend_client.request(method, path, json=payload)
    assert res.status_code == 401, f"{method} {path} returned {res.status_code}: {res.text}"


def test_tdm_feed_routes_enforce_optional_feed_token(backend_client, monkeypatch):
    """Runtime feed routes allow open access when LUP_TDM_FEED_TOKEN is unset and enforce it when set."""
    batch_url = "/api/v1/tdm/feed/nonexistent/batch"
    batch_body = {"columns": ["id"], "count": 1}
    row_url = "/api/v1/tdm/feed/nonexistent/row?cols=id"

    # 1. Token unset: auth gate passes through to service layer (not 401).
    monkeypatch.delenv("LUP_TDM_FEED_TOKEN", raising=False)
    assert backend_client.post(batch_url, json=batch_body).status_code != 401
    assert backend_client.get(row_url).status_code != 401

    # 2. Token set: missing or wrong token returns 401.
    monkeypatch.setenv("LUP_TDM_FEED_TOKEN", "tdm-runtime-secret-42")
    assert backend_client.post(batch_url, json=batch_body).status_code == 401
    assert backend_client.get(row_url).status_code == 401
    assert backend_client.post(batch_url, json=batch_body, headers={"X-TDM-Token": "wrong"}).status_code == 401
    assert backend_client.get(row_url, headers={"Authorization": "Bearer wrong"}).status_code == 401

    # 3. Matching X-TDM-Token or Bearer token passes the auth gate (not 401).
    assert (
        backend_client.post(
            batch_url,
            json=batch_body,
            headers={"X-TDM-Token": "tdm-runtime-secret-42"},
        ).status_code
        != 401
    )
    assert (
        backend_client.get(
            row_url,
            headers={"Authorization": "Bearer tdm-runtime-secret-42"},
        ).status_code
        != 401
    )


def test_tdm_openapi_registers_all_48_operations():
    """Verify all 48 /api/v1/tdm/* operations remain registered in the FastAPI OpenAPI schema."""
    paths = backend_app.openapi()["paths"]
    tdm_operations = [
        (path, method)
        for path, methods in paths.items()
        if path.startswith("/api/v1/tdm")
        for method in methods
    ]
    assert len(tdm_operations) == 48


@pytest.mark.parametrize(
    "valid_sql",
    [
        "SELECT id, status FROM orders WHERE status != 'deleted';",
        "WITH active AS (SELECT id FROM users WHERE state = 'deleted') SELECT * FROM active;",
        "  SELECT 1  ",
    ],
)
def test_validate_read_only_sql_allows_safe_select_and_with_queries(valid_sql):
    """Allow single read-only SELECT and WITH queries, stripping any trailing semicolon."""
    cleaned = _validate_read_only_sql(valid_sql)
    assert not cleaned.endswith(";")
    assert cleaned.upper().startswith(("SELECT", "WITH"))


@pytest.mark.parametrize(
    "forbidden_sql",
    [
        "DROP TABLE users",
        "SELECT 1; DROP TABLE users",
        "WITH d AS (DELETE FROM users RETURNING *) SELECT * FROM d",
        "COPY users TO '/tmp/leak.csv'",
        "SELECT * INTO OUTFILE '/tmp/leak.csv' FROM users",
        "SELECT $$hello; DROP TABLE users$$",
        "SELECT 1 # mysql comment",
        r"SELECT 'foo\' ; DROP TABLE users'",
        "",
    ],
)
def test_validate_read_only_sql_rejects_mutations_and_parser_desyncs(forbidden_sql):
    """Reject DDL/DML, stacked statements, modifying CTEs, COPY/OUTFILE, dollar quotes, `#`, and backslash escapes."""
    with pytest.raises(ValueError, match="Only read-only SELECT queries are permitted"):
        _validate_read_only_sql(forbidden_sql)


# ---------------------------------------------------------------------------
# 4. Path Traversal, `.git` Symlink, Workspace Root & Cross-Tenant HAR Guards
# ---------------------------------------------------------------------------


def test_validate_safe_segment_and_resolve_contained_path_guards(tmp_path):
    """Verify safe relative paths succeed while traversal, flags, `.git`, and symlinks are rejected."""
    workspace = tmp_path / "ws"
    (workspace / "flows").mkdir(parents=True)
    (workspace / ".git" / "hooks").mkdir(parents=True)
    (workspace / ".git" / "hooks" / "pre-commit").write_text("#!/bin/sh\n", encoding="utf-8")

    outside_file = tmp_path / "outside.txt"
    outside_file.write_text("secret", encoding="utf-8")

    external_link = workspace / "flows" / "escape_link"
    external_link.symlink_to(outside_file)

    git_hook_link = workspace / "flows" / "hook_link"
    git_hook_link.symlink_to(workspace / ".git" / "hooks" / "pre-commit")

    # Valid path passes.
    resolved_ok = resolve_contained_path(workspace, "flows/my_flow.flow.json")
    assert resolved_ok == (workspace / "flows" / "my_flow.flow.json").resolve()
    assert validate_safe_segment("my_flow.flow.json") == "my_flow.flow.json"

    # Dangerous segments and paths fail.
    invalid_paths = [
        "../../.git/hooks/pre-commit",
        "/tmp/evil.js",
        "-flag",
        ".git/config",
        "flows/bad\x00name.js",
        r"flows\evil.js",
        "flows/escape_link",
        "flows/hook_link",
    ]
    for bad in invalid_paths:
        with pytest.raises(ValueError):
            resolve_contained_path(workspace, bad)

    for bad_seg in ("", "..", ".", ".git", "-v", "a/b", r"a\b", "x\x00y"):
        with pytest.raises(ValueError):
            validate_safe_segment(bad_seg)


def test_har_reference_check_is_strictly_project_scoped(db):
    """Verify `_is_har_referenced_elsewhere` ignores references in other projects."""
    owner = User(
        id=uuid.uuid4(),
        email=f"tenant-{uuid.uuid4().hex[:6]}@luprunner.dev",
        password_hash="unused",
        name="Tenant User",
        local_workspace_path="/tmp/luprunner_tenant_ws",
    )
    db.add(owner)
    db.flush()

    project_a = Project(id=uuid.uuid4(), owner_id=owner.id, name="Project A", engine_type="k6", config_json={})
    project_b = Project(id=uuid.uuid4(), owner_id=owner.id, name="Project B", engine_type="k6", config_json={})
    db.add_all([project_a, project_b])
    db.flush()

    har_a = ProjectScript(project_id=project_a.id, name="shared.har", content="{}")
    ref_in_b = ProjectScript(
        project_id=project_b.id,
        name="other.js",
        content="// ref",
        script_options_json={"har_recipe": {"source_har_file": "shared.har"}},
    )
    db.add_all([har_a, ref_in_b])
    db.commit()

    # Another project's reference must NOT mark Project A's HAR as referenced.
    assert _is_har_referenced_elsewhere(db, har_a) is False

    # A sibling script inside Project A referencing the HAR DOES mark it as referenced.
    ref_in_a = ProjectScript(
        project_id=project_a.id,
        name="local.js",
        content="// ref",
        script_options_json={"har_recipe": {"source_har_id": str(har_a.id)}},
    )
    db.add(ref_in_a)
    db.commit()
    assert _is_har_referenced_elsewhere(db, har_a) is True


def test_project_update_strips_disk_path_and_companion_and_folder_guards_reject_traversal(
    backend_client, current_user
):
    """Verify PUT strips local_disk_path/local_path, and companion/folder routes reject traversal & flags."""
    create_res = backend_client.post(
        "/api/v1/projects",
        json={"name": "Hardened Workspace", "engine_type": "k6"},
    )
    assert create_res.status_code == 201, create_res.text
    project = create_res.json()
    project_id = project["id"]
    original_disk_path = project["config_json"]["local_disk_path"]
    script_id = project["scripts"][0]["id"]

    # 1. PUT /api/v1/projects/{id} strips client-supplied local_disk_path / local_path.
    update_res = backend_client.put(
        f"/api/v1/projects/{project_id}",
        json={
            "config_json": {
                "local_disk_path": "/etc",
                "local_path": "/tmp/hijack",
                "custom_setting": "safe_value",
            }
        },
    )
    assert update_res.status_code == 200, update_res.text
    updated_cfg = update_res.json()["config_json"]
    assert updated_cfg["local_disk_path"] == original_disk_path
    assert "local_path" not in updated_cfg
    assert updated_cfg["custom_setting"] == "safe_value"

    # 2. Companion endpoint blocks slash traversal at routing/validation and rejects bad segments with HTTP 400.
    slash_trav_res = backend_client.get(
        f"/api/v1/projects/{project_id}/scripts/{script_id}/companion/..%2Fsecret"
    )
    assert slash_trav_res.status_code in (400, 404)

    for bad_filename in ("..%5Csecret", "secret..har", "*.har", "-flag.har", ".git"):
        comp_res = backend_client.get(
            f"/api/v1/projects/{project_id}/scripts/{script_id}/companion/{bad_filename}"
        )
        assert comp_res.status_code == 400, f"Expected 400 for {bad_filename}, got {comp_res.status_code}: {comp_res.text}"

    # 3. Folder creation rejects traversal, leading `-`, and `.git` with HTTP 400.
    for bad_folder in ("../escape", "-flag", ".git", "sub/nested"):
        folder_res = backend_client.post(
            f"/api/v1/projects/{project_id}/folders",
            json={"name": bad_folder},
        )
        assert folder_res.status_code == 400, f"Expected 400 for {bad_folder}, got {folder_res.status_code}: {folder_res.text}"
