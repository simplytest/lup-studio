/**
 * request_editor.template.js
 * Gemeinsame Request-Editor-Spalte (reines HTML) für Flow-Studio und
 * Request-Werkbank (Sammlung).
 *
 * Kontexte:
 *   mode: 'flow'       – Editor eines Flow-Schritts (Header/Query als Objekt,
 *                        zusätzlich SLA- und Performance-Ziele).
 *   mode: 'collection' – Postman-fachlicher Request (Header/Query/Cookies/
 *                        Variablen mit Aktiv-Flag, erwarteter Statuscode).
 *
 * Strikte Clean-Code-Trennung: reine Renderfunktionen, kein DOM-Zugriff,
 * keine Event-Listener, keine Business-Logik. Dynamische Werte via escapeHtml.
 * Das Verhalten wird ausschließlich über `data-role`-Attribute gebunden.
 */

import { escapeHtml } from '../../utils/html.js';

export const REQUEST_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
export const REQUEST_BODY_TYPES = [
  { value: 'none', label: 'Kein Body' },
  { value: 'json', label: 'JSON (application/json)' },
  { value: 'form', label: 'Form-Data (URL-encoded)' },
  { value: 'raw', label: 'Raw Text' }
];

const METHOD_CLASS = {
  GET: 'badge-indigo',
  POST: 'badge-emerald',
  PUT: 'badge-amber',
  PATCH: 'badge-amber',
  DELETE: 'badge-rose',
  HEAD: 'badge-slate',
  OPTIONS: 'badge-slate'
};

export function methodBadgeClass(method) {
  return METHOD_CLASS[(method || 'GET').toUpperCase()] || 'badge-slate';
}

/* --------------------------------------------------------------------------
 * Normalisierte Entwurfsform (Draft)
 * ------------------------------------------------------------------------ */

export function createRequestDraft() {
  return {
    method: 'GET',
    url: '',
    bodyType: 'none',
    bodyContent: '',
    headers: [],
    query: [],
    cookies: [],
    variables: [],
    expectStatus: 200,
    testdataRef: '',
    slaClass: null,
    slaMs: null
  };
}

function objectToRows(obj, withEnabled) {
  return Object.entries(obj || {}).map(([key, value]) => ({
    key,
    value: String(value ?? ''),
    ...(withEnabled ? { enabled: true } : {})
  }));
}

function rowsToObject(rows) {
  const out = {};
  (rows || []).forEach((row) => {
    if (row && row.key && row.enabled !== false) out[row.key] = row.value ?? '';
  });
  return out;
}

/** Flow-Node-Config → Draft. */
export function draftFromNodeConfig(config = {}) {
  const draft = createRequestDraft();
  draft.method = (config.method || 'GET').toUpperCase();
  draft.url = config.url || '';
  draft.bodyType = config.body?.type || 'none';
  draft.bodyContent = config.body?.content || config.body?.json || config.body?.raw || '';
  draft.headers = objectToRows(config.headers, false);
  draft.query = objectToRows(config.query, false);
  draft.slaClass = config.sla_class || null;
  draft.slaMs = config.sla_ms != null ? config.sla_ms : null;
  return draft;
}

/** Draft → Flow-Node-Config (in-place). */
export function applyDraftToNodeConfig(draft, config = {}) {
  config.method = draft.method;
  config.url = draft.url;
  config.body = {
    type: draft.bodyType,
    content: draft.bodyContent,
    ...(draft.bodyType === 'json' ? { json: draft.bodyContent } : {}),
    ...(draft.bodyType === 'raw' ? { raw: draft.bodyContent } : {})
  };
  config.headers = rowsToObject(draft.headers);
  config.query = rowsToObject(draft.query);
  config.sla_class = draft.slaClass || null;
  config.sla_ms = draft.slaMs != null ? draft.slaMs : null;
  return config;
}

/** Sammlungs-Request → Draft. */
export function draftFromCollectionRequest(req = {}) {
  const draft = createRequestDraft();
  draft.method = (req.method || 'GET').toUpperCase();
  draft.url = req.url || '';
  draft.bodyType = req.body_type || 'none';
  draft.bodyContent = req.body || '';
  draft.headers = (req.headers || []).map((h) => ({ key: h.key || '', value: h.value ?? '', enabled: h.enabled !== false }));
  draft.query = (req.query || []).map((q) => ({ key: q.key || '', value: q.value ?? '', enabled: q.enabled !== false }));
  draft.cookies = (req.cookies || []).map((c) => ({ key: c.key || '', value: c.value ?? '', enabled: c.enabled !== false }));
  draft.variables = (req.variables || []).map((v) => ({ key: v.key || '', value: v.value ?? '' }));
  draft.expectStatus = req.expect?.status ?? 200;
  draft.testdataRef = req.testdata_ref || '';
  return draft;
}

/** Draft → Sammlungs-Request (in-place). */
export function applyDraftToCollectionRequest(draft, req = {}) {
  req.method = draft.method;
  req.url = draft.url;
  req.body_type = draft.bodyType;
  req.body = draft.bodyContent;
  req.headers = (draft.headers || []).map((h) => ({ key: h.key, value: h.value, enabled: h.enabled !== false }));
  req.query = (draft.query || []).map((q) => ({ key: q.key, value: q.value, enabled: q.enabled !== false }));
  req.cookies = (draft.cookies || []).map((c) => ({ key: c.key, value: c.value, enabled: c.enabled !== false }));
  req.variables = (draft.variables || []).map((v) => ({ key: v.key, value: v.value }));
  req.expect = { ...(req.expect || {}), status: Number(draft.expectStatus) || 200 };
  req.testdata_ref = draft.testdataRef || '';
  return req;
}

/* --------------------------------------------------------------------------
 * Markup
 * ------------------------------------------------------------------------ */

/**
 * Rendert einen kleinen "↺ Original"-Badge für ein Feld, das Ersetzungen
 * enthält. data-role="restore-replacement" mit fieldKey + optionalem
 * varName/nthIndex für die Rückgängigmachung.
 */
function renderRestoreBadge(fieldKey, varName, nthIndex, originalValue) {
  const preview = (originalValue || '').replace(/[<>&]/g, (c) =>
    c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&amp;'
  ).substring(0, 40);
  return `
    <button type="button"
            class="flow-restore-btn"
            data-role="restore-replacement"
            data-field-key="${escapeHtml(fieldKey)}"
            data-var-name="${escapeHtml(varName || '')}"
            data-nth-index="${nthIndex ?? 0}"
            title="Originalwert wiederherstellen: ${escapeHtml(preview)}">
      <i data-lucide="rotate-ccw" class="w-3 h-3"></i>
    </button>
  `;
}

function renderKvList(rows, role, { placeholderKey, placeholderValue, showEnabled, emptyText, replacements }) {
  const body = (rows || []).map((row, idx) => {
    const fieldKey = `${role}.${row.key}`;
    const rowReplacements = (replacements || []).filter((r) => r.fieldKey === fieldKey);
    return `
    <div class="flow-workbench-kv-row" data-role="${role}-row" data-index="${idx}">
      ${showEnabled ? `
        <input type="checkbox" class="flow-workbench-kv-enabled" data-role="${role}-enabled" data-index="${idx}"
               ${row.enabled === false ? '' : 'checked'} title="Aktiv" aria-label="Aktiv" />` : ''}
      <input type="text" class="flow-workbench-input flex-1 font-mono text-[11px]" data-role="${role}-key" data-index="${idx}"
             value="${escapeHtml(row.key || '')}" placeholder="${escapeHtml(placeholderKey)}" />
      <input type="text" class="flow-workbench-input flex-1 font-mono text-[11px] ${rowReplacements.length ? 'is-replaced' : ''}" data-role="${role}-value" data-index="${idx}"
             value="${escapeHtml(row.value ?? '')}" placeholder="${escapeHtml(placeholderValue)}" />
      ${rowReplacements.length ? renderRestoreBadge(fieldKey, rowReplacements[0].varName, 0, rowReplacements[0].originalValue) : ''}
      <button type="button" class="flow-workbench-kv-del" data-role="${role}-del" data-index="${idx}"
              title="Entfernen" aria-label="Entfernen">×</button>
    </div>
  `;
  }).join('');
  return `
    <div class="flow-workbench-kv-list" data-list="${role}">
      ${body || `<div class="flow-workbench-kv-empty">${escapeHtml(emptyText)}</div>`}
    </div>
    <button type="button" class="flow-workbench-add-row" data-role="${role}-add">+ Eintrag hinzufügen</button>
  `;
}

function renderSlaBlock(draft, availableSlas) {
  return `
    <div class="flow-workbench-sla">
      <div class="flex items-center justify-between">
        <span class="text-[10px] font-bold uppercase tracking-wider text-purple-300 flex items-center space-x-1.5">
          <i data-lucide="shield" class="w-3.5 h-3.5 text-purple-400"></i>
          <span>SLA &amp; Performance-Ziele (Goals)</span>
        </span>
        <button type="button"
                class="text-[10px] text-purple-300 hover:text-purple-200 hover:underline flex items-center space-x-1 cursor-pointer"
                data-action="wb-open-backlog-slas"
                title="Öffnet die globale SLA- und Testziele-Verwaltung im Backlog">
          <span>Backlog öffnen</span>
          <i data-lucide="external-link" class="w-3 h-3"></i>
        </button>
      </div>
      <div class="space-y-1 pt-2">
        <div class="flex items-center justify-between">
          <label class="text-[10px] font-semibold text-[var(--text-muted)] uppercase">SLA-Klasse (Projekt)</label>
          <span class="text-[9px] text-purple-300/80 font-mono">${(availableSlas || []).length} verfügbar</span>
        </div>
        <select data-role="sla-class" class="flow-workbench-select w-full text-xs font-semibold">
          <option value="">– Keine SLA-Klasse zugewiesen –</option>
          ${(availableSlas || []).map((s) => `
            <option value="${escapeHtml(s.name)}" ${draft.slaClass === s.name ? 'selected' : ''}>
              ${escapeHtml(s.name)} (P95: &lt; ${s.max_response_time_ms || 1500}ms)
            </option>
          `).join('')}
        </select>
      </div>
      <div class="space-y-1 pt-2">
        <div class="flex items-center justify-between">
          <label class="text-[10px] font-semibold text-[var(--text-muted)] uppercase">Max. Reaktionszeit (ms)</label>
          <span class="text-[9px] text-[var(--text-muted)]">SLA-Ziel Schwellenwert</span>
        </div>
        <div class="flex items-center space-x-1.5">
          <div class="relative flex-1">
            <input type="number" data-role="sla-ms" class="flow-workbench-input w-full font-mono text-xs pr-8 text-purple-200"
                   value="${draft.slaMs != null ? escapeHtml(draft.slaMs) : ''}" placeholder="z. B. 1500" />
            <span class="absolute right-2 top-1.5 text-[10px] text-[var(--text-muted)] font-mono">ms</span>
          </div>
          <div class="flex items-center space-x-1 shrink-0">
            ${[500, 1000, 1500, 2500].map((ms) => `
              <button type="button" class="flow-workbench-sla-preset" data-role="sla-preset" data-ms="${ms}">
                ${ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`}
              </button>
            `).join('')}
          </div>
        </div>
      </div>
      <div class="pt-2 text-[10px] text-[var(--text-muted)] flex items-center justify-between border-t border-purple-500/20">
        <span class="font-mono text-purple-300/90 truncate">
          ${draft.slaClass ? `k6 Tag: { sla_class: '${escapeHtml(draft.slaClass)}' }` : (draft.slaMs ? `Ziel: max. ${escapeHtml(draft.slaMs)}ms` : 'Kein Schwellenwert')}
        </span>
        <button type="button" data-role="sla-sync-check"
                class="text-teal-400 hover:text-teal-300 hover:underline font-semibold cursor-pointer shrink-0"
                title="Überträgt diesen Schwellenwert als Latenz-Check in Spalte 3">
          + Als Check übernehmen
        </button>
      </div>
    </div>
  `;
}

/**
 * Rendert die Request-Editor-Spalte (Mitte).
 * @param {{ draft: object, mode: 'flow'|'collection', availableSlas?: array, replacements?: array }} params
 *   replacements: [{ fieldKey, varName, originalValue }] aus node.config._replacements
 */
export function renderRequestEditorColumn({ draft, mode = 'flow', availableSlas = [], replacements = [] } = {}) {
  const d = draft || createRequestDraft();
  const showCollection = mode === 'collection';
  const bodyHidden = !d.bodyType || d.bodyType === 'none';

  // Prüfe, welche Felder Ersetzungen enthalten
  const urlReplacements = replacements.filter((r) => r.fieldKey === 'url');
  const bodyReplacements = replacements.filter((r) => r.fieldKey === 'body');

  const methodOptions = REQUEST_METHODS.map((m) => `
    <option value="${m}" ${d.method === m ? 'selected' : ''}>${m}</option>
  `).join('');

  const bodyTypeOptions = REQUEST_BODY_TYPES.map((bt) => `
    <option value="${bt.value}" ${d.bodyType === bt.value ? 'selected' : ''}>${escapeHtml(bt.label)}</option>
  `).join('');

  return `
    <div class="flow-workbench-col-content space-y-3">
      <div class="space-y-1">
        <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase">Methode &amp; URL</label>
        <div class="flex space-x-1.5">
          <select data-role="method" class="flow-workbench-select w-28 shrink-0 font-mono font-bold">${methodOptions}</select>
          <input type="text" data-role="url" class="flow-workbench-input flex-1 font-mono text-xs selection:bg-teal-900 ${urlReplacements.length ? 'is-replaced' : ''}"
                 value="${escapeHtml(d.url || '')}" placeholder="{{ base_url }}/api/v1/resource"
                 title="Ziel-URL (unterstützt {{ variablen }})" />
          ${urlReplacements.length ? renderRestoreBadge('url', urlReplacements[0].varName, 0, urlReplacements[0].originalValue) : ''}
        </div>
      </div>

      <div class="space-y-1">
        <div class="flex items-center justify-between">
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase">Payload / Body</label>
          <select data-role="body-type" class="flow-workbench-select text-[11px] py-0.5 px-1.5">${bodyTypeOptions}</select>
        </div>
        <div class="relative ${bodyHidden ? 'hidden' : ''}" data-role="body-wrap">
          <textarea data-role="body-content" class="flow-workbench-textarea font-mono text-xs leading-relaxed ${bodyReplacements.length ? 'is-replaced' : ''}" rows="7"
                    placeholder='{\n  "key": "value"\n}'>${escapeHtml(d.bodyContent || '')}</textarea>
          ${bodyReplacements.length ? renderRestoreBadge('body', bodyReplacements[0].varName, 0, bodyReplacements[0].originalValue) : ''}
        </div>
      </div>

      <div class="space-y-2 pt-1">
        <details class="flow-workbench-details" open>
          <summary class="flow-workbench-summary">
            <span>Request Headers (${(d.headers || []).length})</span>
            <span class="text-[10px] text-teal-400 font-mono">+ Header</span>
          </summary>
          <div class="p-2 space-y-1.5">
            ${renderKvList(d.headers, 'header', { placeholderKey: 'Header Name', placeholderValue: 'Wert', showEnabled: showCollection, emptyText: 'Keine benutzerdefinierten Header.', replacements })}
          </div>
        </details>

        <details class="flow-workbench-details">
          <summary class="flow-workbench-summary">
            <span>Query Parameter (${(d.query || []).length})</span>
            <span class="text-[10px] text-teal-400 font-mono">+ Param</span>
          </summary>
          <div class="p-2 space-y-1.5">
            ${renderKvList(d.query, 'query', { placeholderKey: 'Parameter Name', placeholderValue: 'Wert', showEnabled: showCollection, emptyText: 'Keine Query-Parameter vorhanden.', replacements })}
          </div>
        </details>

        ${showCollection ? `
          <details class="flow-workbench-details">
            <summary class="flow-workbench-summary">
              <span>Cookies (${(d.cookies || []).length})</span>
              <span class="text-[10px] text-teal-400 font-mono">+ Cookie</span>
            </summary>
            <div class="p-2 space-y-1.5">
              ${renderKvList(d.cookies, 'cookie', { placeholderKey: 'Cookie', placeholderValue: 'Wert', showEnabled: true, emptyText: 'Keine Cookies.', replacements })}
            </div>
          </details>
        ` : ''}
      </div>

      ${showCollection ? `
        <div class="space-y-2 pt-1">
          <div class="flow-workbench-details">
            <div class="flow-workbench-summary"><span>Tests</span></div>
            <div class="p-2 space-y-1.5">
              <div class="flex items-center space-x-2 text-xs">
                <span class="text-[11px] text-[var(--text-muted)] shrink-0">Erwarteter Statuscode:</span>
                <input type="number" data-role="expect-status" class="flow-workbench-input font-mono text-[11px] w-24"
                       value="${escapeHtml(d.expectStatus ?? 200)}" />
              </div>
            </div>
          </div>

          <div class="flow-workbench-details">
            <div class="flow-workbench-summary"><span>Variablen (${(d.variables || []).length})</span></div>
            <div class="p-2 space-y-1.5">
              <div class="space-y-1">
                <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase">Testdaten-Quelle</label>
                <input type="text" data-role="testdata-ref" class="flow-workbench-input font-mono text-[11px]"
                       value="${escapeHtml(d.testdataRef || '')}" placeholder="z. B. testdata_local/users.csv" />
              </div>
              ${renderKvList(d.variables, 'var', { placeholderKey: 'Variable', placeholderValue: 'Wert', showEnabled: false, emptyText: 'Keine Variablen. Platzhalter {{ name }} werden ersetzt.', replacements })}
            </div>
          </div>
        </div>
      ` : ''}

      ${mode === 'flow' ? renderSlaBlock(d, availableSlas) : ''}
    </div>
  `;
}

/** Kopfzeile der Editor-Spalte (Titel + Kontext-Badge). */
export function renderRequestEditorHeader({ mode = 'flow', badgeHtml = '' } = {}) {
  return `
    <div class="flow-workbench-col-header">
      <div class="flex items-center space-x-1.5">
        <span class="w-2 h-2 rounded-full bg-sky-400"></span>
        <span class="font-bold text-xs uppercase tracking-wider text-[var(--text-main)]">2. Request (Properties)</span>
      </div>
      ${badgeHtml || '<span class="text-[10px] text-[var(--text-muted)] font-mono">Was wird gesendet?</span>'}
    </div>
  `;
}
