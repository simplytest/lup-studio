/**
 * loadtest_controller_view.template.js
 * Reine Template-Funktionen für den Lasttest-Controller / Szenario Studio.
 * Strikte Clean-Code-Trennung: Reines HTML, keine DOM-Zugriffe, keine Event-Listener (User Rule 1).
 *
 * Beachtet strikt User Rule 4 (Styleguide):
 *   - 4-Bereiche-Architektur (Tree links, Editor Mitte, Inspector rechts, Log unten)
 *   - Dynamische Splitter (Sidebar-Splitter und Inspector-Splitter)
 *   - Neutrale Teilbereichs-Header, immer etwas dunkler als die Inhalte
 *   - Minimalismus & hoher barrierefreier Kontrast
 */

export { PRESET_CONFIGS, getPresetBadge } from './templates/loadtest_presets.template.js?v=20261022f';
export { parseSec, SCRIPT_PALETTE, parseOffsetSeconds, formatSecondsToDuration } from './templates/loadtest_curve_single.template.js?v=20261022f';
export { renderSvgMultiScriptLoadCurve } from './templates/loadtest_curve_multi.template.js?v=20261022f';
export { renderLoadtestControllerSidebarTemplate } from './templates/loadtest_sidebar.template.js?v=20261022f';
export { renderLoadtestControllerMainTemplate } from './templates/loadtest_main.template.js?v=20261022f';
export { renderLoadtestControllerInspectorTemplate } from './templates/loadtest_inspector.template.js?v=20261022f';
