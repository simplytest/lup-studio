"""Regression and security tests for Frontend Wave 1 templates, XSS quick-fixes, CSS partials, and Wave 3 mixins."""

import json
import re
import subprocess
from pathlib import Path

import pytest

_TESTS_DIR = Path(__file__).resolve().parent
_REPO_ROOT = _TESTS_DIR.parent
_HELPER = _TESTS_DIR / "helpers" / "frontend_wave1_wave3_checks.mjs"


@pytest.fixture(scope="module")
def frontend_report() -> dict:
    """Run the Node ESM verification helper once and return its structured JSON report."""
    result = subprocess.run(
        ["node", "--no-warnings", str(_HELPER)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, f"Node helper failed:\nSTDOUT: {result.stdout}\nSTDERR: {result.stderr}"
    payload = json.loads(result.stdout)
    assert payload.get("ok") is True, payload.get("error")
    return payload


def test_har_inspector_six_tabs_xss_escaping_and_reexports(frontend_report):
    """Verify all 6 HAR inspector sub-tabs escape XSS payloads and preserve controller re-exports."""
    data = frontend_report["harInspector"]
    assert data["reexportsMatch"] is True
    assert data["renderedTabs"] == ["headers", "payload", "response", "cookies", "params", "timings"]
    assert data["allTabsEscapeXss"] is True
    assert data["timingsHasAllPhases"] is True


def test_settings_templates_escape_models_loading_and_render_10_categories(frontend_report):
    """Verify Settings template helpers escape `<`, `\"`, `&` and expose all 10 sidebar categories."""
    data = frontend_report["settingsTemplates"]
    assert data["datalistEscapesSpecialChars"] is True
    assert data["loadingEscapesPayload"] is True
    assert data["sidebarHasAll10Categories"] is True


def test_datapools_connection_masking_and_modal_secret_suppression(frontend_report):
    """Verify URL password masking edge cases and that DB/SQL modals never emit `data-url` or plaintext secrets."""
    data = frontend_report["datapoolsTemplates"]
    assert data["iconBtnEscapesXss"] is True

    masks = data["maskCases"]
    assert masks["hashSecret"] == "postgresql://admin:****@db.local:5432/shop"
    assert masks["atSecret"] == "postgresql://admin:****@db.local:5432/shop"
    assert masks["questionSecret"] == "postgresql://admin:****@db.local:5432/shop"
    assert masks["usernamelessRedis"] == "redis://:****@cache.local:6379/0"
    assert "topsecret" not in masks["queryPassword"]
    assert "password=****" in masks["queryPassword"]
    assert "Secret!" not in masks["dsnPwd"]
    assert "Pwd=****" in masks["dsnPwd"]
    assert masks["sqliteMemory"] == "sqlite:///:memory:"

    assert data["dbModalNoDataUrl"] is True
    assert data["dbModalNoPlaintextSecret"] is True
    assert data["dbModalEscapesName"] is True
    assert data["sqlModalNoDataUrl"] is True
    assert data["sqlModalNoPlaintextSecret"] is True


def test_output_panel_and_traffic_tab_xss_and_numeric_width_guard(frontend_report):
    """Verify copy feedback escaping, traffic tab field escaping, and finite width coercion."""
    data = frontend_report["outputAndTraffic"]
    assert data["copyEscapesXss"] is True
    assert data["vuTabEscapesEngine"] is True
    assert data["protoEscapesFields"] is True
    assert data["protoWidthFallbackSafe"] is True


def test_flow_canvas_drag_ghost_markdown_allowlist_and_coordinate_guards(frontend_report):
    """Verify squircle drag ghost, markdown URL allowlist, card title escaping, and finite coordinates."""
    data = frontend_report["flowCanvas"]
    assert data["ghostHasPortsAndEscapes"] is True
    assert data["noteAllowsSafeLinks"] is True
    assert data["noteRejectsDangerousLinks"] is True
    assert data["noteFallbackCoordinatesFinite"] is True
    assert data["cardEscapesExtractorAndSlaTitle"] is True
    assert data["cardFallbackCoordinatesFinite"] is True


def test_svg_load_curve_and_har_generator_escape_xss_payloads(frontend_report):
    """Verify multi-script SVG load curve and HAR HTTP generator templates escape crafted XSS payloads."""
    data = frontend_report["svgAndHarGen"]
    assert data["curveEscapesSvgPayload"] is True
    assert data["harEscapesFields"] is True


def test_planning_markdown_renderer_allowlist_and_href_emphasis_protection(frontend_report):
    """Verify Planning markdown renderer allows safe schemes, protects href underscores, and blocks unsafe schemes."""
    data = frontend_report["planningMarkdown"]
    assert data["allowsSafeAndPreservesUnderscores"] is True
    assert data["blocksUnsafeSchemes"] is True


def test_main_css_partials_exist_are_balanced_and_define_wave1_classes(frontend_report):
    """Verify all `main.css` partial imports exist, have balanced braces, and define required Wave 1 classes."""
    data = frontend_report["cssPartials"]
    assert data["importCount"] == 12
    assert data["missingPartials"] == []
    assert data["unbalancedPartials"] == []
    assert data["missingSelectors"] == []


def test_wave3_prototype_mixin_composition_parity_and_zero_inline_html(frontend_report):
    """Verify Wave 3 view mixin composition parity, pure smoke checks, and zero inline HTML in controllers."""
    data = frontend_report["wave3Mixins"]
    assert data["flowMethodCount"] >= 42
    assert data["flowHasKeyMixinMethods"] is True
    assert data["flowSmokeOk"] is True

    assert data["wizardMethodCount"] == 57
    assert data["wizardHasKeyMixinMethods"] is True
    assert data["wizardSmokeOk"] is True

    assert data["settingsMethodCount"] == 37
    assert data["settingsHasKeyMixinMethods"] is True
    assert data["settingsSmokeOk"] is True

    assert data["planningMethodCount"] >= 53
    assert data["planningHasKeyMixinMethods"] is True
    assert data["planningSmokeOk"] is True

    assert data["inlineHtmlOffenders"] == [], (
        f"Inline HTML detected in Wave 3 controllers: {data['inlineHtmlOffenders']}"
    )


def test_wave3_controller_and_mixin_modules_pass_node_esm_syntax_check(frontend_report):
    """Verify every Wave 3 ES module passes `node --input-type=module --check`."""
    files = frontend_report["wave3Mixins"]["wave3ControllerFiles"]
    assert len(files) >= 24

    for rel_file in files:
        abs_path = _REPO_ROOT / rel_file
        result = subprocess.run(
            ["node", "--input-type=module", "--check"],
            input=abs_path.read_text(encoding="utf-8"),
            capture_output=True,
            text=True,
            check=False,
        )
        assert result.returncode == 0, f"ESM syntax check failed for {rel_file}: {result.stderr}"


def test_frontend_has_no_raw_fetch_or_window_open_for_tdm_api():
    """Ensure all Studio TDM API calls use authenticated apiFetch rather than raw fetch/window.open."""
    frontend_root = _REPO_ROOT / "src" / "frontend"
    forbidden_re = re.compile(r"""(?:(?<!\w)fetch|window\.open)\s*\(\s*['"`]/api/v1/tdm""")
    offenders = []

    for js_file in sorted(frontend_root.rglob("*.js")):
        content = js_file.read_text(encoding="utf-8")
        if forbidden_re.search(content):
            offenders.append(str(js_file.relative_to(_REPO_ROOT)))

    assert offenders == [], f"Raw fetch()/window.open() to /api/v1/tdm found in: {offenders}"
