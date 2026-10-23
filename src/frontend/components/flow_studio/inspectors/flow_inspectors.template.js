/**
 * flow_inspectors.template.js
 * Spezifische, strukturierte Editoren für Node-Typen (AGENTS.md Regel 1 & 9).
 * Kein JSON-Gefrickel, sondern Formularfelder, Dropdowns, Checkboxen und Tabs.
 * Strikte Clean-Code-Trennung: Reines HTML, escapeHtml, keine Event-Listener.
 */

import { escapeHtml } from '../../../utils/html.js';

export function renderNodeInspectorForm({ node, testdataList = [] }) {
  if (!node) return '';

  switch (node.type) {
    case 'http.request':
      return renderHttpRequestInspector(node);
    case 'timing.think':
      return renderThinkTimeInspector(node);
    case 'data.fetch':
      return renderDataFetchInspector(node, testdataList);
    case 'flow.if':
      return renderFlowIfInspector(node);
    case 'flow.transaction':
      return renderTransactionInspector(node);
    case 'flow.stop':
      return renderFlowStopInspector(node);
    default:
      return renderGenericInspector(node);
  }
}

function renderHttpRequestInspector(node) {
  const c = node.config || {};
  const activeTab = node._activeInspectorTab || 'request';

  return `
    <div class="space-y-3">
      <!-- Tabs für Request-Karte (Anti-JMeter Prinzip) -->
      <div class="flex border-b border-[var(--border-color)] space-x-1 text-xs">
        <button class="px-2.5 py-1 border-b-2 font-medium ${activeTab === 'request' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="request">
          Request
        </button>
        <button class="px-2.5 py-1 border-b-2 font-medium ${activeTab === 'headers' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="headers">
          Headers
        </button>
        <button class="px-2.5 py-1 border-b-2 font-medium ${activeTab === 'extract' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="extract">
          Extraktoren (${(c.extract || []).length})
        </button>
        <button class="px-2.5 py-1 border-b-2 font-medium ${activeTab === 'checks' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="checks">
          Checks (${(c.checks || []).length})
        </button>
      </div>

      <!-- Tab: Request -->
      <div class="space-y-2.5 ${activeTab === 'request' ? '' : 'hidden'}" id="insp-tab-pane-request">
        <div class="flex space-x-2">
          <div class="w-28 shrink-0">
            <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Methode</label>
            <select id="inp-req-method" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold outline-none focus:border-teal-500">
              ${['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'].map(m => `
                <option value="${m}" ${c.method === m ? 'selected' : ''}>${m}</option>
              `).join('')}
            </select>
          </div>
          <div class="flex-1">
            <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">URL oder Pfad</label>
            <input type="text" id="inp-req-url" value="${escapeHtml(c.url || '')}" placeholder="{{ base_url }}/api/..." class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono outline-none focus:border-teal-500" />
          </div>
        </div>

        <div>
          <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Body Typ</label>
          <select id="inp-req-body-type" class="w-full px-2 py-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] mb-1.5 outline-none focus:border-teal-500">
            <option value="none" ${!c.body || c.body.type === 'none' ? 'selected' : ''}>Kein Payload (None)</option>
            <option value="json" ${c.body?.type === 'json' ? 'selected' : ''}>JSON Payload</option>
            <option value="form" ${c.body?.type === 'form' ? 'selected' : ''}>Form URL-Encoded</option>
            <option value="raw" ${c.body?.type === 'raw' ? 'selected' : ''}>Raw Text</option>
          </select>
          <div class="${(!c.body || c.body.type === 'none') ? 'hidden' : ''}" id="inp-req-body-content-wrap">
            <label class="block text-[10px] text-[var(--text-muted)] mb-1">Body Inhalt (Unterstützt {{ variables }})</label>
            <textarea id="inp-req-body-content" rows="4" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs font-mono text-[var(--text-main)] outline-none focus:border-teal-500">${escapeHtml(c.body?.content || '')}</textarea>
          </div>
        </div>
      </div>

      <!-- Tab: Headers -->
      <div class="space-y-2.5 ${activeTab === 'headers' ? '' : 'hidden'}" id="insp-tab-pane-headers">
        <div class="text-[11px] text-[var(--text-muted)]">Zusätzliche Header für diesen Request:</div>
        <div id="insp-headers-list" class="space-y-1.5">
          ${Object.entries(c.headers || {}).map(([key, val], idx) => `
            <div class="flex items-center space-x-1.5 header-row">
              <input type="text" value="${escapeHtml(key)}" placeholder="Header Name" class="w-1/2 px-2 py-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] header-key outline-none focus:border-teal-500" />
              <input type="text" value="${escapeHtml(val)}" placeholder="Wert" class="w-1/2 px-2 py-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] header-val outline-none focus:border-teal-500" />
              <button class="p-1 text-red-400 hover:bg-[var(--bg-hover)] rounded btn-remove-header" title="Entfernen">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          `).join('')}
        </div>
        <button id="btn-add-header" class="text-xs text-teal-400 hover:text-teal-300 flex items-center space-x-1 mt-1 font-medium">
          <i data-lucide="plus" class="w-3 h-3"></i>
          <span>Header hinzufügen</span>
        </button>
      </div>

      <!-- Tab: Extraktoren -->
      <div class="space-y-2.5 ${activeTab === 'extract' ? '' : 'hidden'}" id="insp-tab-pane-extract">
        <div class="text-[11px] text-[var(--text-muted)]">Variablen aus der Antwort extrahieren:</div>
        <div id="insp-extract-list" class="space-y-2">
          ${(c.extract || []).map((ext, idx) => `
            <div class="p-2 border border-[var(--border-color)] rounded bg-[var(--vscode-editor-background)] space-y-1.5 extract-card" data-idx="${idx}">
              <div class="flex items-center justify-between">
                <div class="flex items-center space-x-1.5">
                  <span class="text-[10px] font-semibold text-teal-400 uppercase">${escapeHtml(ext.type)}</span>
                  <span class="text-xs font-mono font-bold text-[var(--text-main)]">→ vars.${escapeHtml(ext.var || 'neu')}</span>
                </div>
                <button class="text-red-400 p-0.5 hover:bg-[var(--bg-hover)] rounded btn-remove-extract">
                  <i data-lucide="trash-2" class="w-3 h-3"></i>
                </button>
              </div>
              <div class="grid grid-cols-2 gap-1.5 text-xs">
                <div>
                  <span class="text-[10px] text-[var(--text-muted)]">Zielvariable</span>
                  <input type="text" value="${escapeHtml(ext.var || '')}" class="w-full px-1.5 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] ext-field-var" />
                </div>
                <div>
                  <span class="text-[10px] text-[var(--text-muted)]">${ext.type === 'boundary' ? 'Links' : (ext.type === 'jsonpath' ? 'JSONPath' : 'Regex')}</span>
                  <input type="text" value="${escapeHtml(ext.left || ext.path || ext.expression || '')}" class="w-full px-1.5 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] ext-field-expr font-mono" />
                </div>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="flex space-x-2 pt-1">
          <button id="btn-add-extract-boundary" class="text-xs text-teal-400 hover:text-teal-300 font-medium flex items-center space-x-1">
            <i data-lucide="plus" class="w-3 h-3"></i><span>+ Boundary</span>
          </button>
          <button id="btn-add-extract-jsonpath" class="text-xs text-teal-400 hover:text-teal-300 font-medium flex items-center space-x-1">
            <i data-lucide="plus" class="w-3 h-3"></i><span>+ JSONPath</span>
          </button>
        </div>
      </div>

      <!-- Tab: Checks -->
      <div class="space-y-2.5 ${activeTab === 'checks' ? '' : 'hidden'}" id="insp-tab-pane-checks">
        <div class="text-[11px] text-[var(--text-muted)]">Prüfungen & Antwort-Validierung:</div>
        <div id="insp-checks-list" class="space-y-1.5">
          ${(c.checks || []).map((ch, idx) => `
            <div class="p-2 border border-[var(--border-color)] rounded bg-[var(--vscode-editor-background)] flex items-center justify-between text-xs check-row" data-idx="${idx}">
              <div class="flex items-center space-x-2">
                <span class="font-semibold text-teal-400">${escapeHtml(ch.type === 'status' ? 'HTTP Status' : (ch.type === 'duration' ? 'Max Dauer' : 'Body Text'))}</span>
                <span class="font-mono">${escapeHtml(String(ch.op || 'eq'))}</span>
                <span class="font-bold text-[var(--text-main)]">${escapeHtml(String(ch.value ?? '200'))}</span>
              </div>
              <div class="flex items-center space-x-2">
                <span class="text-[10px] text-[var(--text-muted)]">Bei Fehler: ${escapeHtml(ch.on_fail || 'continue')}</span>
                <button class="text-red-400 p-0.5 hover:bg-[var(--bg-hover)] rounded btn-remove-check">
                  <i data-lucide="trash-2" class="w-3 h-3"></i>
                </button>
              </div>
            </div>
          `).join('')}
        </div>
        <button id="btn-add-check" class="text-xs text-teal-400 hover:text-teal-300 flex items-center space-x-1 mt-1 font-medium">
          <i data-lucide="plus" class="w-3 h-3"></i>
          <span>Check hinzufügen (z. B. Status 200)</span>
        </button>
      </div>
    </div>
  `;
}

function renderThinkTimeInspector(node) {
  const c = node.config || {};
  return `
    <div class="space-y-3 text-xs">
      <div>
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Wartezeit-Modus</label>
        <div class="space-y-1.5">
          ${[
            { id: 'random', title: 'Zufällig zwischen 0 und n ms', desc: 'Realistisches Benutzerverhalten' },
            { id: 'recorded', title: 'Aufgezeichneter Wert', desc: `Exakt ${c.recorded_ms ?? 0} ms aus Aufzeichnung` },
            { id: 'fixed', title: 'Fester Wert (ms)', desc: 'Konstante Pause' },
            { id: 'none', title: 'Keine Pause (0 ms)', desc: 'Für schnelle Smoke-Tests' }
          ].map(opt => `
            <label class="flex items-start space-x-2 p-2 rounded border border-[var(--border-color)] bg-[var(--vscode-editor-background)] cursor-pointer hover:border-teal-500/60">
              <input type="radio" name="think-mode" value="${opt.id}" ${c.mode === opt.id ? 'checked' : ''} class="mt-0.5 text-teal-500 focus:ring-0" />
              <div>
                <div class="font-semibold text-[var(--text-main)]">${escapeHtml(opt.title)}</div>
                <div class="text-[10px] text-[var(--text-muted)]">${escapeHtml(opt.desc)}</div>
              </div>
            </label>
          `).join('')}
        </div>
      </div>

      <div class="${c.mode === 'random' ? '' : 'hidden'}" id="wrap-think-random">
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Maximaldauer (n in ms)</label>
        <input type="number" id="inp-think-max" value="${c.max_ms ?? 3000}" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500 font-mono" />
      </div>

      <div class="${c.mode === 'fixed' ? '' : 'hidden'}" id="wrap-think-fixed">
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Feste Dauer (ms)</label>
        <input type="number" id="inp-think-fixed" value="${c.fixed_ms ?? 2000}" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500 font-mono" />
      </div>
    </div>
  `;
}

function renderDataFetchInspector(node, testdataList = []) {
  const c = node.config || {};
  return `
    <div class="space-y-3 text-xs">
      <div>
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Testdatenquelle auswählen</label>
        <select id="inp-fetch-pool" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold outline-none focus:border-teal-500">
          <option value="" disabled ${!c.testdata ? 'selected' : ''}>-- Bitte Testdaten wählen --</option>
          ${testdataList.map(td => `
            <option value="${escapeHtml(td.name)}" ${c.testdata === td.name ? 'selected' : ''}>${escapeHtml(td.name)} (${escapeHtml(td.source?.type || 'pool')})</option>
          `).join('')}
        </select>
      </div>

      <div class="p-2 rounded bg-teal-500/10 border border-teal-500/20 text-[11px] text-teal-400">
        Die Spalten dieser Testdaten stehen ab dieser Node über <span class="font-mono font-bold">{{ ${c.testdata || 'pool'}.spaltenname }}</span> in allen Folge-Requests zur Verfügung.
      </div>
    </div>
  `;
}

function renderFlowIfInspector(node) {
  const c = node.config || {};
  const cond = c.condition?.all?.[0] || { left: '{{ last.status }}', op: 'eq', right: '200' };

  return `
    <div class="space-y-3 text-xs">
      <div class="text-[11px] font-semibold text-[var(--text-muted)] uppercase">Bedingung (Wenn / Dann)</div>
      
      <div class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--vscode-editor-background)] space-y-2">
        <div>
          <label class="block text-[10px] text-[var(--text-muted)] uppercase mb-1">Prüfwert (Links)</label>
          <input type="text" id="inp-if-left" value="${escapeHtml(cond.left || '')}" placeholder="{{ last.status }}" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] font-mono text-xs text-[var(--text-main)] outline-none focus:border-teal-500" />
        </div>

        <div>
          <label class="block text-[10px] text-[var(--text-muted)] uppercase mb-1">Vergleichsoperator</label>
          <select id="inp-if-op" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500 font-semibold">
            <option value="eq" ${cond.op === 'eq' ? 'selected' : ''}>Gleich (==)</option>
            <option value="ne" ${cond.op === 'ne' ? 'selected' : ''}>Ungleich (!=)</option>
            <option value="contains" ${cond.op === 'contains' ? 'selected' : ''}>Enthält (contains)</option>
            <option value="not_contains" ${cond.op === 'not_contains' ? 'selected' : ''}>Enthält nicht</option>
            <option value="gt" ${cond.op === 'gt' ? 'selected' : ''}>Größer als (&gt;)</option>
            <option value="lt" ${cond.op === 'lt' ? 'selected' : ''}>Kleiner als (&lt;)</option>
            <option value="not_empty" ${cond.op === 'not_empty' ? 'selected' : ''}>Ist nicht leer</option>
            <option value="is_empty" ${cond.op === 'is_empty' ? 'selected' : ''}>Ist leer</option>
          </select>
        </div>

        <div>
          <label class="block text-[10px] text-[var(--text-muted)] uppercase mb-1">Erwarteter Wert (Rechts)</label>
          <input type="text" id="inp-if-right" value="${escapeHtml(cond.right || '')}" placeholder="200" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] font-mono text-xs text-[var(--text-main)] outline-none focus:border-teal-500" />
        </div>
      </div>
    </div>
  `;
}

function renderTransactionInspector(node) {
  return `
    <div class="space-y-3 text-xs">
      <div>
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Transaktions-Name</label>
        <input type="text" id="inp-tx-name" value="${escapeHtml(node.config?.name || node.name || '')}" placeholder="01_Login" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500 font-semibold" />
      </div>
      <div class="text-[11px] text-[var(--text-muted)]">
        Fasst die darin liegenden Requests als k6 <code class="text-teal-400">group(...)</code> zusammen und misst die kumulierte Antwortzeit.
      </div>
    </div>
  `;
}

function renderFlowStopInspector(node) {
  const c = node.config || {};
  return `
    <div class="space-y-3 text-xs">
      <div>
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Abbruch-Reichweite</label>
        <select id="inp-stop-scope" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold outline-none focus:border-teal-500">
          <option value="iteration" ${c.scope === 'iteration' ? 'selected' : ''}>Aktuelle Iteration abbrechen (nächste Schleife)</option>
          <option value="vu" ${c.scope === 'vu' ? 'selected' : ''}>Virtuellen Benutzer beenden</option>
          <option value="test" ${c.scope === 'test' ? 'selected' : ''}>Gesamten Lasttest sofort abbrechen</option>
        </select>
      </div>
    </div>
  `;
}

function renderGenericInspector(node) {
  return `
    <div class="space-y-3 text-xs">
      <div>
        <label class="block text-[11px] text-[var(--text-muted)] uppercase font-semibold mb-1">Titel / Name</label>
        <input type="text" id="inp-generic-name" value="${escapeHtml(node.name || '')}" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500" />
      </div>
    </div>
  `;
}
