/**
 * menu_actions.mjs
 * Node-Helfer für Tests der nativen Menübar (electron/menu.js) und ihres
 * Renderer-Dispatchers (src/frontend/app_view_routing.js).
 *
 * Beide Dateien sind statisch analysierbar (kein DOM/Electron nötig):
 * - `electron/menu.js` sendet für jeden fachlichen Eintrag `send('<action-id>')`.
 * - `app_view_routing.js` behandelt die IDs über `MENU_VIEW_ACTIONS` (Ansichten)
 *   und über die `case`-Zweige in `handleMenuAction()`.
 *
 * Der Helfer extrahiert diese Mengen und meldet IDs, die im Menü existieren,
 * aber im Dispatcher fehlen (genau die Fehlerklasse "Menüeintrag ohne Handler").
 *
 * Ausgabe: {
 *   ok, menu_action_ids, view_action_keys, view_action_values,
 *   handled_ids, unhandled_ids, unknown_view_targets, duplicate_menu_ids
 * }
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const MENU_FILE = resolve(REPO_ROOT, 'electron', 'menu.js');
const ROUTING_FILE = resolve(REPO_ROOT, 'src', 'frontend', 'app_view_routing.js');

/** Schneidet den Text zwischen erster `{` nach `marker` und der passenden `}`. */
function sliceBlock(text, marker) {
  const at = text.indexOf(marker);
  if (at < 0) return null;
  const open = text.indexOf('{', at);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(open, i + 1);
    }
  }
  return null;
}

/** Alle IDs, die per `send('<id>')` aus dem Menü gesendet werden. */
function extractMenuActionIds(menuSource) {
  const ids = [];
  const re = /send\(\s*'([^']+)'\s*\)/g;
  let match;
  while ((match = re.exec(menuSource)) !== null) ids.push(match[1]);
  return ids;
}

/** Schlüssel/Werte des `MENU_VIEW_ACTIONS`-Objekts. */
function extractViewActions(routingSource) {
  const block = sliceBlock(routingSource, 'MENU_VIEW_ACTIONS');
  const keys = [];
  const values = [];
  if (!block) return { keys, values };
  const re = /['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = re.exec(block)) !== null) {
    keys.push(match[1]);
    values.push(match[2]);
  }
  return { keys, values };
}

/** Alle `case '<id>':`-Labels innerhalb von `handleMenuAction()`. */
function extractHandledCaseIds(routingSource) {
  const block = sliceBlock(routingSource, 'handleMenuAction(actionId)');
  if (!block) return [];
  const ids = [];
  const re = /case\s+'([^']+)'/g;
  let match;
  while ((match = re.exec(block)) !== null) ids.push(match[1]);
  return ids;
}

/** Alle `viewId === '<id>'`-Vergleiche aus `handleViewChange()`. */
function extractKnownViewIds(routingSource) {
  const block = sliceBlock(routingSource, 'handleViewChange(viewId');
  if (!block) return [];
  const ids = [];
  const re = /viewId\s*===\s*'([^']+)'/g;
  let match;
  while ((match = re.exec(block)) !== null) ids.push(match[1]);
  return ids;
}

function duplicates(list) {
  const seen = new Set();
  const dupes = new Set();
  list.forEach((item) => {
    if (seen.has(item)) dupes.add(item);
    else seen.add(item);
  });
  return [...dupes];
}

function main() {
  const menuSource = readFileSync(MENU_FILE, 'utf-8');
  const routingSource = readFileSync(ROUTING_FILE, 'utf-8');

  const menuIds = extractMenuActionIds(menuSource);
  const { keys: viewKeys, values: viewValues } = extractViewActions(routingSource);
  const handledCaseIds = extractHandledCaseIds(routingSource);
  const knownViewIds = extractKnownViewIds(routingSource);

  const handled = new Set([...viewKeys, ...handledCaseIds]);
  const knownViews = new Set(knownViewIds);

  const result = {
    ok: true,
    menu_action_ids: menuIds,
    view_action_keys: viewKeys,
    view_action_values: viewValues,
    handled_ids: [...handled],
    unhandled_ids: [...new Set(menuIds)].filter((id) => !handled.has(id)),
    unknown_view_targets: [...new Set(viewValues)].filter((v) => !knownViews.has(v)),
    duplicate_menu_ids: duplicates(menuIds),
    duplicate_view_keys: duplicates(viewKeys),
  };
  process.stdout.write(JSON.stringify(result));
}

try {
  main();
} catch (err) {
  process.stdout.write(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
}
