/**
 * http_inspector.template.js
 * Spezifischer, modularer Formular-Editor für HTTP-Requests (AGENTS.md Regel 1 & 9).
 * - Unterstützt alle Request-Typen (GET, POST, PUT, DELETE, PATCH, HEAD, OPTIONS)
 * - Bereitstellung bekannter HTTP-Header via Datalist und Schnellauswahl-Presets
 * - Strikte Clean-Code-Trennung: Reines HTML, escapeHtml, keine Event-Listener.
 */

import { escapeHtml } from '../../../utils/html.js';

export const COMMON_HTTP_HEADERS = [
  'Accept',
  'Accept-Charset',
  'Accept-Encoding',
  'Accept-Language',
  'Authorization',
  'Cache-Control',
  'Connection',
  'Content-Disposition',
  'Content-Encoding',
  'Content-Length',
  'Content-Type',
  'Cookie',
  'Host',
  'If-Modified-Since',
  'If-None-Match',
  'Origin',
  'Pragma',
  'Referer',
  'Sec-Fetch-Dest',
  'Sec-Fetch-Mode',
  'Sec-Fetch-Site',
  'User-Agent',
  'X-API-Key',
  'X-Auth-Token',
  'X-CSRF-Token',
  'X-Forwarded-For',
  'X-Requested-With'
];

export const COMMON_HEADER_VALUES = [
  'application/json',
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'application/xml',
  'text/plain',
  'text/html',
  '*/*',
  'Bearer {{ authToken }}',
  'Basic {{ credentials }}',
  'gzip, deflate, br',
  'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7',
  'no-cache',
  'XMLHttpRequest',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
];

export function renderHttpRequestInspector(node) {
  const c = node.config || {};
  const activeTab = node._activeInspectorTab || 'request';
  const method = c.method || (node.type.startsWith('http.') ? node.type.replace('http.', '').toUpperCase() : 'GET');
  const isBodyMethod = ['POST', 'PUT', 'PATCH'].includes(method);

  const queryCount = Object.keys(c.query || {}).length;
  const headerCount = Object.keys(c.headers || {}).length;
  const cookieCount = Object.keys(c.cookies || {}).length;
  const extractCount = (c.extract || []).length;
  const checkCount = (c.checks || []).length;
  const hasBody = c.body && c.body.type !== 'none';

  const recorded = node.recordedResponse || node._baseExecution;
  const live = node._lastExecution?.response || (node._lastExecution?.statusCode ? node._lastExecution : null);
  const resp = live || recorded;
  const respStatusCode = resp ? (resp.statusCode ?? resp.status_code ?? 'N/A') : null;

  let methodInfo = '';
  if (method === 'GET') {
    methodInfo = `<div class="p-2 rounded bg-teal-500/10 border border-teal-500/20 text-[11px] text-teal-300 leading-tight">
      <span class="font-bold">GET:</span> Ruft Daten ab. Parameter werden über <strong>Query</strong> (?param=val) übergeben. Üblicherweise <em>kein Payload/Body</em>.
    </div>`;
  } else if (method === 'POST') {
    methodInfo = `<div class="p-2 rounded bg-blue-500/10 border border-blue-500/20 text-[11px] text-blue-300 leading-tight">
      <span class="font-bold">POST:</span> Erstellt neue Datenobjekte. Daten werden im <strong>Payload (JSON)</strong> gesendet. Erwarteter Status meist <strong>201 Created</strong> oder 200 OK.
    </div>`;
  } else if (method === 'PUT') {
    methodInfo = `<div class="p-2 rounded bg-cyan-500/10 border border-cyan-500/20 text-[11px] text-cyan-300 leading-tight">
      <span class="font-bold">PUT:</span> Ersetzt eine Ressource vollständig via <strong>Payload (JSON)</strong>. Erwarteter Status meist <strong>200 OK</strong>.
    </div>`;
  } else if (method === 'DELETE') {
    methodInfo = `<div class="p-2 rounded bg-red-500/10 border border-red-500/20 text-[11px] text-red-300 leading-tight">
      <span class="font-bold">DELETE:</span> Löscht eine Ressource (meist via ID in URL). Üblicherweise <em>kein Body</em>. Erwarteter Status meist <strong>204 No Content</strong> oder 200.
    </div>`;
  } else if (method === 'PATCH') {
    methodInfo = `<div class="p-2 rounded bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 leading-tight">
      <span class="font-bold">PATCH:</span> Partielle Aktualisierung (nur veränderte Attribute im <strong>Payload JSON</strong>). Status meist <strong>200 OK</strong>.
    </div>`;
  } else {
    methodInfo = `<div class="p-2 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] leading-tight">
      <span class="font-bold">${escapeHtml(method)}:</span> Standardmäßige HTTP-Anfrage mit konfigurierter Methode.
    </div>`;
  }

  return `
    <div class="space-y-3">
      <!-- Datalists für Autocomplete bekannter Header & Werte -->
      <datalist id="flow-common-headers">
        ${COMMON_HTTP_HEADERS.map(h => `<option value="${escapeHtml(h)}"></option>`).join('')}
      </datalist>
      <datalist id="flow-common-header-values">
        ${COMMON_HEADER_VALUES.map(v => `<option value="${escapeHtml(v)}"></option>`).join('')}
      </datalist>

      <!-- Tabs für alle Request-Parameter -->
      <div class="flex border-b border-[var(--border-color)] space-x-1 text-xs overflow-x-auto pb-1 no-scrollbar insp-tab-bar">
        <button class="px-2 py-1 border-b-2 font-medium shrink-0 ${activeTab === 'request' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="request">
          Request
        </button>
        <button class="px-2 py-1 border-b-2 font-medium shrink-0 ${activeTab === 'body' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="body">
          Payload ${hasBody ? `<span class="px-1 py-0.2 rounded text-[9px] bg-teal-500/20 text-teal-300 ml-1 font-mono uppercase">${escapeHtml(c.body.type)}</span>` : (isBodyMethod ? `<span class="text-[9px] text-[var(--text-muted)] ml-0.5">(leer)</span>` : `<span class="text-[9px] text-[var(--text-muted)] ml-0.5 opacity-60">(optional)</span>`)}
        </button>
        <button class="px-2 py-1 border-b-2 font-medium shrink-0 flex items-center space-x-1 ${activeTab === 'response' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="response">
          <span>Response</span>
          ${respStatusCode ? `<span class="px-1 py-0.2 rounded text-[9px] font-mono ${respStatusCode < 400 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}">${respStatusCode}</span>` : ''}
        </button>
        <button class="px-2 py-1 border-b-2 font-medium shrink-0 ${activeTab === 'query' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="query">
          Query (${queryCount})
        </button>
        <button class="px-2 py-1 border-b-2 font-medium shrink-0 ${activeTab === 'headers' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="headers">
          Headers (${headerCount})
        </button>
        <button class="px-2 py-1 border-b-2 font-medium shrink-0 ${activeTab === 'cookies' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="cookies">
          Cookies (${cookieCount})
        </button>
        <button class="px-2 py-1 border-b-2 font-medium shrink-0 ${activeTab === 'extract' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="extract">
          Extraktoren (${extractCount})
        </button>
        <button class="px-2 py-1 border-b-2 font-medium shrink-0 ${activeTab === 'checks' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="checks">
          Checks (${checkCount})
        </button>
        <button class="px-2 py-1 border-b-2 font-medium shrink-0 flex items-center space-x-1 ${activeTab === 'live' ? 'border-teal-400 text-teal-400 font-semibold' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-insp-tab="live">
          <span>Live / Diff</span>
          ${node._lastExecution ? `
            <span class="w-2 h-2 rounded-full inline-block ${node._lastExecution.success ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50' : 'bg-rose-500 shadow-sm shadow-rose-500/50'}"></span>
          ` : ''}
        </button>
      </div>

      <!-- Tab 1: Request (Methode & URL) -->
      <div class="space-y-2.5 ${activeTab === 'request' ? '' : 'hidden'}" id="insp-tab-pane-request">
        ${methodInfo}

        <div class="flex space-x-2">
          <div class="w-32 shrink-0">
            <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Request-Typ</label>
            <select id="inp-req-method" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold outline-none focus:border-teal-500 cursor-pointer">
              ${['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'].map(m => `
                <option value="${m}" ${method === m ? 'selected' : ''}>${m}</option>
              `).join('')}
            </select>
          </div>
          <div class="flex-1 min-w-0">
            <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Endpunkt / URL</label>
            <input type="text" id="inp-req-url" value="${escapeHtml(c.url || '')}" placeholder="https://api.example.com/v1/search" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono outline-none focus:border-teal-500" />
          </div>
        </div>

        <div class="text-[11px] text-[var(--text-muted)] leading-relaxed">
          Tipp: Nutze <code class="text-teal-400">{{ base_url }}</code> oder extrahierte Variablen wie <code class="text-teal-400">{{ authToken }}</code>.
        </div>

        <div class="pt-1">
          <div class="text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Parameter-Übersicht</div>
          <div class="flex flex-wrap gap-1 text-[10px]">
            <span class="px-1.5 py-0.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] font-mono ${queryCount > 0 ? 'text-amber-400 font-semibold' : 'text-[var(--text-muted)]'}">
              Query: ${queryCount} Param${queryCount === 1 ? '' : 's'}
            </span>
            <span class="px-1.5 py-0.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] font-mono ${headerCount > 0 ? 'text-blue-400 font-semibold' : 'text-[var(--text-muted)]'}">
              Header: ${headerCount}
            </span>
            <span class="px-1.5 py-0.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] font-mono ${cookieCount > 0 ? 'text-purple-400 font-semibold' : 'text-[var(--text-muted)]'}">
              Cookies: ${cookieCount}
            </span>
          </div>
        </div>
      </div>

      <!-- Tab 2: Payload / Body (JSON / Form / Raw / None) -->
      <div class="space-y-2.5 ${activeTab === 'body' ? '' : 'hidden'}" id="insp-tab-pane-body">
        <div class="flex items-center justify-between">
          <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase">Body Typ</label>
          <div class="flex items-center space-x-1">
            <button id="btn-req-format-json" class="px-2 py-0.5 text-[10px] rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-teal-400 ${c.body?.type === 'json' ? '' : 'hidden'}" title="JSON formatieren">
              JSON formatieren
            </button>
            <button id="btn-req-sample-json" class="px-2 py-0.5 text-[10px] rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-teal-400 ${c.body?.type === 'json' ? '' : 'hidden'}" title="Muster einfügen">
              Muster einfügen
            </button>
          </div>
        </div>
        <select id="inp-req-body-type" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500">
          <option value="none" ${!c.body || c.body.type === 'none' ? 'selected' : ''}>Kein Payload (None)</option>
          <option value="json" ${c.body?.type === 'json' ? 'selected' : ''}>JSON Payload (application/json)</option>
          <option value="form" ${c.body?.type === 'form' ? 'selected' : ''}>Form URL-Encoded (application/x-www-form-urlencoded)</option>
          <option value="raw" ${c.body?.type === 'raw' ? 'selected' : ''}>Raw Text</option>
        </select>
        <div class="${(!c.body || c.body.type === 'none') ? 'hidden' : ''}" id="inp-req-body-content-wrap">
          <div class="flex justify-between items-center mb-1">
            <label class="text-[10px] text-[var(--text-muted)]">Inhalt (unterstützt {{ variable }} und {{ env.VAR }})</label>
            <span class="text-[10px] text-[var(--text-muted)] font-mono">k6 Body</span>
          </div>
          <textarea id="inp-req-body-content" rows="6" placeholder='{\n  "key": "{{ value }}"\n}' class="w-full p-2 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs font-mono text-[var(--text-main)] outline-none focus:border-teal-500 leading-relaxed">${escapeHtml(c.body?.content || '')}</textarea>
        </div>
      </div>

      <!-- Tab 3: Query-Parameter -->
      <div class="space-y-2.5 ${activeTab === 'query' ? '' : 'hidden'}" id="insp-tab-pane-query">
        <div class="text-[11px] text-[var(--text-muted)]">Query-Parameter (werden automatisch URL-codiert an die URL angehängt):</div>
        <div id="insp-query-list" class="space-y-1.5 max-h-48 overflow-y-auto">
          ${Object.entries(c.query || {}).map(([key, val], idx) => `
            <div class="flex items-center space-x-1.5 query-row" data-idx="${idx}">
              <input type="text" value="${escapeHtml(key)}" placeholder="Parameter" class="w-1/2 px-2 py-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono query-key outline-none focus:border-teal-500" />
              <input type="text" value="${escapeHtml(val)}" placeholder="Wert / {{ var }}" class="w-1/2 px-2 py-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono query-val outline-none focus:border-teal-500" />
              <button class="p-1 text-red-400 hover:bg-[var(--bg-hover)] rounded btn-remove-query" title="Entfernen">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          `).join('')}
        </div>
        <button id="btn-add-query" class="text-xs text-teal-400 hover:text-teal-300 flex items-center space-x-1 mt-1 font-medium">
          <i data-lucide="plus" class="w-3 h-3"></i>
          <span>Query-Parameter hinzufügen</span>
        </button>
      </div>

      <!-- Tab 4: Headers (mit Schnellauswahl bekannter Header & Autocomplete) -->
      <div class="space-y-2.5 ${activeTab === 'headers' ? '' : 'hidden'}" id="insp-tab-pane-headers">
        <div class="flex items-center justify-between">
          <div class="text-[11px] text-[var(--text-muted)]">HTTP-Header für diesen Request:</div>
          <!-- Schnellauswahl bekannter Header Dropdown -->
          <select id="sel-add-known-header" class="px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-teal-500/40 text-[11px] text-teal-300 font-medium cursor-pointer outline-none hover:border-teal-400">
            <option value="" selected>+ Bekannter Header...</option>
            <option value="Content-Type|application/json">Content-Type: application/json</option>
            <option value="Authorization|Bearer {{ authToken }}">Authorization: Bearer {{ authToken }}</option>
            <option value="Accept|application/json">Accept: application/json</option>
            <option value="Accept-Encoding|gzip, deflate, br">Accept-Encoding: gzip, deflate, br</option>
            <option value="User-Agent|Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36">User-Agent: Chrome / Win</option>
            <option value="X-Requested-With|XMLHttpRequest">X-Requested-With: XMLHttpRequest</option>
            <option value="X-CSRF-Token|{{ csrfToken }}">X-CSRF-Token: {{ csrfToken }}</option>
            <option value="custom">Benutzerdefinierter Header...</option>
          </select>
        </div>

        <div id="insp-headers-list" class="space-y-1.5 max-h-48 overflow-y-auto">
          ${Object.entries(c.headers || {}).map(([key, val], idx) => `
            <div class="flex items-center space-x-1.5 header-row" data-idx="${idx}">
              <input type="text" list="flow-common-headers" value="${escapeHtml(key)}" placeholder="Header Name" class="w-1/2 px-2 py-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono header-key outline-none focus:border-teal-500" />
              <input type="text" list="flow-common-header-values" value="${escapeHtml(val)}" placeholder="Wert / {{ var }}" class="w-1/2 px-2 py-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono header-val outline-none focus:border-teal-500" />
              <button class="p-1 text-red-400 hover:bg-[var(--bg-hover)] rounded btn-remove-header" title="Entfernen">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          `).join('')}
        </div>

        <div class="flex items-center space-x-2 mt-1">
          <button id="btn-add-header" class="text-xs text-teal-400 hover:text-teal-300 flex items-center space-x-1 font-medium">
            <i data-lucide="plus" class="w-3 h-3"></i>
            <span>Leere Zeile</span>
          </button>
        </div>
      </div>

      <!-- Tab 5: Cookies -->
      <div class="space-y-2.5 ${activeTab === 'cookies' ? '' : 'hidden'}" id="insp-tab-pane-cookies">
        <div class="text-[11px] text-[var(--text-muted)]">Cookies für diese Anfrage (z. B. session_id, token):</div>
        <div id="insp-cookies-list" class="space-y-1.5 max-h-48 overflow-y-auto">
          ${Object.entries(c.cookies || {}).map(([key, val], idx) => `
            <div class="flex items-center space-x-1.5 cookie-row" data-idx="${idx}">
              <input type="text" value="${escapeHtml(key)}" placeholder="Cookie Name" class="w-1/2 px-2 py-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono cookie-key outline-none focus:border-teal-500" />
              <input type="text" value="${escapeHtml(val)}" placeholder="Wert / {{ var }}" class="w-1/2 px-2 py-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono cookie-val outline-none focus:border-teal-500" />
              <button class="p-1 text-red-400 hover:bg-[var(--bg-hover)] rounded btn-remove-cookie" title="Entfernen">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          `).join('')}
        </div>
        <button id="btn-add-cookie" class="text-xs text-teal-400 hover:text-teal-300 flex items-center space-x-1 mt-1 font-medium">
          <i data-lucide="plus" class="w-3 h-3"></i>
          <span>Cookie hinzufügen</span>
        </button>
      </div>

      <!-- Tab 6: Extraktoren (Boundary, JSONPath, Regex, Header, Cookie, CSS) -->
      <div class="space-y-3 ${activeTab === 'extract' ? '' : 'hidden'}" id="insp-tab-pane-extract">
        <!-- Schnellauswahl / Presets Bar -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span class="font-medium">Extraktor hinzufügen:</span>
            <span class="text-[10px]">Werte für Folgeschritte sichern</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button id="btn-add-extract-boundary" class="px-2 py-1 text-xs rounded bg-[var(--vscode-editor-background)] border border-teal-500/40 text-teal-400 hover:bg-teal-500/10 flex items-center space-x-1.5 font-medium shadow-sm transition-colors">
              <i data-lucide="split" class="w-3.5 h-3.5"></i>
              <span>Text davor / danach</span>
            </button>
            <button id="btn-add-extract-jsonpath" class="px-2 py-1 text-xs rounded bg-[var(--vscode-editor-background)] border border-teal-500/40 text-teal-400 hover:bg-teal-500/10 flex items-center space-x-1.5 font-medium shadow-sm transition-colors">
              <i data-lucide="brackets" class="w-3.5 h-3.5"></i>
              <span>JSONPath</span>
            </button>
            <button id="btn-add-extract-regex" class="px-2 py-1 text-xs rounded bg-[var(--vscode-editor-background)] border border-teal-500/40 text-teal-400 hover:bg-teal-500/10 flex items-center space-x-1.5 font-medium shadow-sm transition-colors">
              <i data-lucide="regex" class="w-3.5 h-3.5"></i>
              <span>RegExp</span>
            </button>
            <button id="btn-add-extract-header" class="px-2 py-1 text-xs rounded bg-[var(--vscode-editor-background)] border border-teal-500/40 text-teal-400 hover:bg-teal-500/10 flex items-center space-x-1.5 font-medium shadow-sm transition-colors">
              <i data-lucide="tag" class="w-3.5 h-3.5"></i>
              <span>Header-Wert</span>
            </button>
            <button id="btn-add-extract-cookie" class="px-2 py-1 text-xs rounded bg-[var(--vscode-editor-background)] border border-teal-500/40 text-teal-400 hover:bg-teal-500/10 flex items-center space-x-1.5 font-medium shadow-sm transition-colors">
              <i data-lucide="cookie" class="w-3.5 h-3.5"></i>
              <span>Cookie-Wert</span>
            </button>
          </div>
        </div>

        <!-- Liste der aktiven Extraktoren -->
        <div id="insp-extract-list" class="space-y-2 max-h-64 overflow-y-auto pt-1">
          ${(c.extract || []).map((ext, idx) => `
            <div class="p-2.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] space-y-2 extract-row" data-idx="${idx}">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold text-teal-400 uppercase tracking-wider flex items-center space-x-1.5">
                  <i data-lucide="${ext.type === 'boundary' ? 'split' : ext.type === 'jsonpath' ? 'brackets' : ext.type === 'regex' ? 'regex' : ext.type === 'header' ? 'tag' : 'cookie'}" class="w-3.5 h-3.5"></i>
                  <span>${ext.type === 'boundary' ? 'Textgrenzen (Links/Rechts)' : ext.type === 'jsonpath' ? 'JSONPath Ausdruck' : ext.type === 'regex' ? 'Regulärer Ausdruck' : ext.type === 'header' ? 'Header-Extraktion' : 'Cookie-Extraktion'}</span>
                </span>
                <button class="text-red-400 hover:bg-[var(--bg-hover)] p-1 rounded btn-remove-extract" title="Extraktor löschen">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
              </div>

              ${renderExtractorFields(ext)}
            </div>
          `).join('')}
          ${(c.extract || []).length === 0 ? `
            <div class="text-center py-4 text-xs text-[var(--text-muted)] italic border border-dashed border-[var(--border-color)] rounded">
              Keine Extraktoren definiert. Wähle oben einen Typ aus.
            </div>
          ` : ''}
        </div>
      </div>

      <!-- Tab 7: Checks & Assertions -->
      <div class="space-y-3 ${activeTab === 'checks' ? '' : 'hidden'}" id="insp-tab-pane-checks">
        <div class="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span class="font-medium">Prüfung hinzufügen:</span>
          <span class="text-[10px]">Validiert Antworten zur Laufzeit</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button id="btn-add-check-status" class="px-2 py-1 text-xs rounded bg-[var(--vscode-editor-background)] border border-teal-500/40 text-teal-400 hover:bg-teal-500/10 flex items-center space-x-1 font-medium shadow-sm transition-colors">
            <i data-lucide="shield-check" class="w-3.5 h-3.5"></i>
            <span>HTTP Status Code</span>
          </button>
          <button id="btn-add-check-duration" class="px-2 py-1 text-xs rounded bg-[var(--vscode-editor-background)] border border-teal-500/40 text-teal-400 hover:bg-teal-500/10 flex items-center space-x-1 font-medium shadow-sm transition-colors">
            <i data-lucide="timer" class="w-3.5 h-3.5"></i>
            <span>Antwortzeit (ms)</span>
          </button>
          <button id="btn-add-check-body" class="px-2 py-1 text-xs rounded bg-[var(--vscode-editor-background)] border border-teal-500/40 text-teal-400 hover:bg-teal-500/10 flex items-center space-x-1 font-medium shadow-sm transition-colors">
            <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
            <span>Text im Body</span>
          </button>
        </div>

        <div id="insp-checks-list" class="space-y-2 max-h-64 overflow-y-auto pt-1">
          ${(c.checks || []).map((chk, idx) => `
            <div class="p-2.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] space-y-2 check-row" data-idx="${idx}">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold text-teal-400 uppercase tracking-wider flex items-center space-x-1.5">
                  <i data-lucide="${chk.type === 'status' ? 'shield-check' : chk.type === 'duration' ? 'timer' : 'file-text'}" class="w-3.5 h-3.5"></i>
                  <span>${chk.type === 'status' ? 'HTTP Status-Check' : chk.type === 'duration' ? 'Antwortzeit-Check' : 'Body-Inhalts-Check'}</span>
                </span>
                <button class="text-red-400 hover:bg-[var(--bg-hover)] p-1 rounded btn-remove-check" title="Check löschen">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
              </div>

              ${renderCheckFields(chk)}
            </div>
          `).join('')}
          ${(c.checks || []).length === 0 ? `
            <div class="text-center py-4 text-xs text-[var(--text-muted)] italic border border-dashed border-[var(--border-color)] rounded">
              Keine Checks definiert. Klicke oben auf eine Prüfung.
            </div>
          ` : ''}
        </div>
      </div>

      <!-- Tab: Response (Aufzeichnung & Live) -->
      <div class="space-y-2.5 ${activeTab === 'response' ? '' : 'hidden'}" id="insp-tab-pane-response">
        ${renderResponsePane(node)}
      </div>

      <!-- Tab 8: Live / Diff & KI-Fehleranalyse -->
      <div class="space-y-2.5 ${activeTab === 'live' ? '' : 'hidden'}" id="insp-tab-pane-live">
        ${renderLiveDiffPane(node)}
      </div>
    </div>
  `;
}

export function renderLiveDiffPane(node) {
  const last = node._lastExecution;
  const base = node._baseExecution;
  const ai = node._aiAnalysis;

  return `
    <div class="space-y-3">
      <!-- Toolbar: Live Ausführen, Baseline setzen, KI Analyse -->
      <div class="flex items-center justify-between gap-2 p-2 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)]">
        <div class="flex items-center space-x-2">
          <button class="px-2.5 py-1 text-xs rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 hover:bg-sky-500/30 font-medium flex items-center space-x-1.5 transition-colors" data-action="run-node-live" data-node-id="${escapeHtml(node.id)}">
            <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
            <span>Ausführen bis hierhin</span>
          </button>
          <button class="px-2 py-1 text-xs rounded bg-[var(--vscode-sidebar)] text-[var(--text-muted)] hover:text-amber-300 border border-[var(--border-color)] flex items-center space-x-1 transition-colors" data-action="set-as-baseline" data-node-id="${escapeHtml(node.id)}" title="Aktuelle Ausführung als Soll-Zustand (Baseline) speichern">
            <i data-lucide="bookmark" class="w-3.5 h-3.5"></i>
            <span>Als Baseline festlegen</span>
          </button>
        </div>
        <div>
          <button class="px-2.5 py-1 text-xs rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 hover:bg-purple-500/30 font-medium flex items-center space-x-1.5 transition-colors ${last ? '' : 'opacity-50 pointer-events-none'}" data-action="analyze-diff-ai" data-node-id="${escapeHtml(node.id)}" title="Untersucht Abweichungen zwischen Soll und Ist per lokalem Ollama LLM">
            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
            <span>KI-Analyse (Ollama)</span>
          </button>
        </div>
      </div>

      <!-- Baseline vs Live Vergleich -->
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div class="p-2.5 rounded bg-[var(--vscode-editor-background)] border ${base ? 'border-amber-500/30' : 'border-[var(--border-color)] border-dashed'}">
          <div class="text-[10px] font-bold text-amber-400 uppercase tracking-wider mb-1 flex items-center justify-between">
            <span>📌 Baseline (Soll-Zustand)</span>
            ${base ? `<span class="font-mono text-[9px] text-[var(--text-muted)]">${new Date(base.timestamp).toLocaleTimeString()}</span>` : ''}
          </div>
          ${base ? `
            <div class="space-y-1 font-mono text-[11px]">
              <div class="flex justify-between">
                <span class="text-[var(--text-muted)]">Status:</span>
                <span class="font-bold ${base.success ? 'text-emerald-400' : 'text-red-400'}">${escapeHtml(String(base.statusCode || 'N/A'))} ${escapeHtml(base.statusText || '')}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-[var(--text-muted)]">Dauer:</span>
                <span class="text-[var(--text-main)]">${base.durationMs || 0} ms</span>
              </div>
              <div class="flex justify-between">
                <span class="text-[var(--text-muted)]">Body-Länge:</span>
                <span class="text-[var(--text-main)]">${base.body ? (typeof base.body === 'string' ? base.body.length : JSON.stringify(base.body).length) : 0} Zeichen</span>
              </div>
            </div>
          ` : `
            <div class="text-[11px] text-[var(--text-muted)] italic py-2">
              Keine Baseline festgelegt. Führe den Schritt aus und klicke auf "Als Baseline festlegen".
            </div>
          `}
        </div>

        <div class="p-2.5 rounded bg-[var(--vscode-editor-background)] border ${last ? (last.success ? 'border-emerald-500/30' : 'border-rose-500/30') : 'border-[var(--border-color)] border-dashed'}">
          <div class="text-[10px] font-bold uppercase tracking-wider mb-1 flex items-center justify-between ${last ? (last.success ? 'text-emerald-400' : 'text-rose-400') : 'text-[var(--text-muted)]'}">
            <span>⚡ Letzte Live-Ausführung</span>
            ${last ? `<span class="font-mono text-[9px] text-[var(--text-muted)]">${new Date(last.timestamp).toLocaleTimeString()}</span>` : ''}
          </div>
          ${last ? `
            <div class="space-y-1 font-mono text-[11px]">
              <div class="flex justify-between">
                <span class="text-[var(--text-muted)]">Status:</span>
                <span class="font-bold ${last.success ? 'text-emerald-400' : 'text-rose-400'}">${escapeHtml(String(last.statusCode || 'N/A'))} ${escapeHtml(last.statusText || '')}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-[var(--text-muted)]">Dauer:</span>
                <span class="text-[var(--text-main)]">${last.durationMs || 0} ms</span>
              </div>
              <div class="flex justify-between">
                <span class="text-[var(--text-muted)]">Body-Länge:</span>
                <span class="text-[var(--text-main)]">${last.body ? (typeof last.body === 'string' ? last.body.length : JSON.stringify(last.body).length) : 0} Zeichen</span>
              </div>
            </div>
          ` : `
            <div class="text-[11px] text-[var(--text-muted)] italic py-2">
              Noch nicht ausgeführt. Klicke auf "Ausführen bis hierhin".
            </div>
          `}
        </div>
      </div>

      <!-- KI Analyse-Box (falls vorhanden oder aktiv) -->
      ${ai ? `
        <div class="p-3 rounded bg-purple-950/20 border border-purple-500/30 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-purple-300 flex items-center space-x-1.5">
              <i data-lucide="bot" class="w-4 h-4"></i>
              <span>KI Fehler- & Ursachenanalyse (${escapeHtml(ai.source || 'Ollama')})</span>
            </span>
            <span class="text-[10px] text-purple-400/80 font-mono">${ai.model || 'lokal'}</span>
          </div>
          <div class="text-xs text-purple-200/90 leading-relaxed font-sans whitespace-pre-wrap bg-purple-900/20 p-2.5 rounded border border-purple-500/20">
            ${escapeHtml(ai.explanation || '')}
          </div>
        </div>
      ` : ''}

      <!-- Response Body & Header Details -->
      ${last ? `
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase">Live Response Body</label>
            <span class="text-[10px] text-[var(--text-muted)] font-mono">${escapeHtml(last.url || '')}</span>
          </div>
          <div class="p-2 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)] max-h-48 overflow-auto select-text">
            <pre class="m-0 whitespace-pre-wrap break-all">${escapeHtml(typeof last.body === 'object' ? JSON.stringify(last.body, null, 2) : String(last.body || '(kein Response Body)'))}</pre>
          </div>

          <!-- Response Headers Akkordeon -->
          <details class="text-xs">
            <summary class="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-main)] font-semibold uppercase text-[10px] py-1 select-none">
              Response Headers anzeigen (${last.headers ? Object.keys(last.headers).length : 0})
            </summary>
            <div class="p-2 mt-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] font-mono text-[10px] text-[var(--text-muted)] max-h-36 overflow-auto">
              ${last.headers ? Object.entries(last.headers).map(([k, v]) => `
                <div class="flex py-0.5 border-b border-[var(--border-color)]/30"><span class="font-bold text-[var(--text-main)] w-36 shrink-0 truncate">${escapeHtml(k)}:</span><span class="break-all ml-2">${escapeHtml(String(v))}</span></div>
              `).join('') : '<span class="italic">Keine Header vorhanden</span>'}
            </div>
          </details>
        </div>
      ` : ''}
    </div>
  `;
}

export function renderExtractorFields(ext) {
  if (ext.type === 'boundary' || ext.type === 'regex') {
    return `
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Zielvariable</label>
          <input type="text" value="${escapeHtml(ext.var || '')}" placeholder="z. B. authToken" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-var outline-none focus:border-teal-500" />
        </div>
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Durchsuchen (Quelle)</label>
          <select class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] ext-field-source outline-none focus:border-teal-500">
            <option value="body" ${ext.source === 'body' || !ext.source ? 'selected' : ''}>Response Body (Inhalt)</option>
            <option value="header" ${ext.source === 'header' ? 'selected' : ''}>Response Header</option>
            <option value="url" ${ext.source === 'url' ? 'selected' : ''}>Request URL</option>
          </select>
        </div>
      </div>
      ${ext.type === 'boundary' ? `
        <div class="grid grid-cols-2 gap-2 text-xs">
          <div>
            <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Text davor (Links)</label>
            <input type="text" value="${escapeHtml(ext.left || '')}" placeholder='token": "' class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-left outline-none focus:border-teal-500" />
          </div>
          <div>
            <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Text danach (Rechts)</label>
            <input type="text" value="${escapeHtml(ext.right || '')}" placeholder='"' class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-right outline-none focus:border-teal-500" />
          </div>
        </div>
      ` : `
        <div class="text-xs">
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Regulärer Ausdruck (mit Erfassungsgruppe)</label>
          <input type="text" value="${escapeHtml(ext.expression || '')}" placeholder="id=([0-9a-f]+)" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-expr outline-none focus:border-teal-500" />
        </div>
      `}
    `;
  } else if (ext.type === 'jsonpath') {
    return `
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Zielvariable</label>
          <input type="text" value="${escapeHtml(ext.var || '')}" placeholder="z. B. userId" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-var outline-none focus:border-teal-500" />
        </div>
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">JSONPath Ausdruck</label>
          <input type="text" value="${escapeHtml(ext.path || '')}" placeholder="$.data.user.id" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-path outline-none focus:border-teal-500" />
        </div>
      </div>
    `;
  } else if (ext.type === 'header') {
    return `
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Zielvariable</label>
          <input type="text" value="${escapeHtml(ext.var || '')}" placeholder="z. B. sessionToken" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-var outline-none focus:border-teal-500" />
        </div>
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Header Name</label>
          <input type="text" list="flow-common-headers" value="${escapeHtml(ext.name || '')}" placeholder="Authorization, X-CSRF-Token..." class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-name outline-none focus:border-teal-500" />
        </div>
      </div>
    `;
  } else if (ext.type === 'cookie') {
    return `
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Zielvariable</label>
          <input type="text" value="${escapeHtml(ext.var || '')}" placeholder="z. B. sid" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-var outline-none focus:border-teal-500" />
        </div>
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Cookie Name</label>
          <input type="text" value="${escapeHtml(ext.name || '')}" placeholder="session_id" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono ext-field-name outline-none focus:border-teal-500" />
        </div>
      </div>
    `;
  }
  return '';
}

export function renderCheckFields(chk) {
  if (chk.type === 'status') {
    return `
      <div class="grid grid-cols-3 gap-2 text-xs">
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Vergleich</label>
          <select class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] chk-field-op outline-none focus:border-teal-500">
            <option value="eq" ${chk.op === 'eq' || !chk.op ? 'selected' : ''}>Gleich (==)</option>
            <option value="ne" ${chk.op === 'ne' ? 'selected' : ''}>Ungleich (!=)</option>
            <option value="lt" ${chk.op === 'lt' ? 'selected' : ''}>Kleiner (&lt;)</option>
          </select>
        </div>
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Statuscode</label>
          <input type="number" value="${chk.value ?? 200}" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono chk-field-val outline-none focus:border-teal-500" />
        </div>
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Bei Fehler</label>
          <select class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] chk-field-onfail outline-none focus:border-teal-500">
            <option value="continue" ${chk.on_fail === 'continue' || !chk.on_fail ? 'selected' : ''}>Weiterlaufen</option>
            <option value="stop_iteration" ${chk.on_fail === 'stop_iteration' ? 'selected' : ''}>Iteration abbrechen</option>
            <option value="stop_vu" ${chk.on_fail === 'stop_vu' ? 'selected' : ''}>VU beenden</option>
          </select>
        </div>
      </div>
    `;
  } else if (chk.type === 'duration') {
    return `
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Max. Antwortzeit (ms)</label>
          <input type="number" value="${chk.value ?? 2000}" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono chk-field-val outline-none focus:border-teal-500" />
        </div>
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Bei Überschreitung</label>
          <select class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] chk-field-onfail outline-none focus:border-teal-500">
            <option value="continue" ${chk.on_fail === 'continue' || !chk.on_fail ? 'selected' : ''}>Warnen & weiterlaufen</option>
            <option value="stop_iteration" ${chk.on_fail === 'stop_iteration' ? 'selected' : ''}>Iteration abbrechen</option>
          </select>
        </div>
      </div>
    `;
  } else if (chk.type === 'body_contains') {
    return `
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Gesuchter Text im Body</label>
          <input type="text" value="${escapeHtml(chk.value ?? '')}" placeholder="z. B. success: true" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono chk-field-val outline-none focus:border-teal-500" />
        </div>
        <div>
          <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase mb-0.5">Bei Fehlen</label>
          <select class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] chk-field-onfail outline-none focus:border-teal-500">
            <option value="continue" ${chk.on_fail === 'continue' || !chk.on_fail ? 'selected' : ''}>Weiterlaufen</option>
            <option value="stop_iteration" ${chk.on_fail === 'stop_iteration' ? 'selected' : ''}>Iteration abbrechen</option>
            <option value="stop_vu" ${chk.on_fail === 'stop_vu' ? 'selected' : ''}>VU beenden</option>
          </select>
        </div>
      </div>
    `;
  }
  return '';
}

/**
 * Rendert die Detailansicht der Response (sowohl aus der HAR-Aufzeichnung als auch aus Live-Testläufen)
 */
export function renderResponsePane(node) {
  const recorded = node.recordedResponse || node._baseExecution;
  const live = node._lastExecution?.response || (node._lastExecution?.statusCode ? node._lastExecution : null);

  const viewMode = node._responseViewMode || (recorded ? 'recorded' : 'live');
  const res = viewMode === 'live' && live ? live : (recorded || live);

  if (!res) {
    return `
      <div class="p-6 text-center rounded border border-dashed border-[var(--border-color)] bg-[var(--vscode-editor-background)] space-y-2">
        <i data-lucide="file-question" class="w-8 h-8 text-[var(--text-muted)] mx-auto opacity-50"></i>
        <div class="text-xs font-semibold text-[var(--text-main)]">Keine Response-Daten vorhanden</div>
        <p class="text-[11px] text-[var(--text-muted)] max-w-sm mx-auto leading-relaxed">
          Für diesen Knoten wurden weder bei der HAR-Aufzeichnung noch bei einem Testlauf Antworten erfasst. Führe den Schritt mit "1-VU Test" oder "Ausführen bis hierhin" aus, um Live-Daten abzurufen.
        </p>
      </div>
    `;
  }

  const statusCode = res.statusCode ?? res.status_code ?? 'N/A';
  const statusText = res.statusText || res.status_text || 'OK';
  const numericStatusCode = Number(statusCode);
  const isOk = Number.isFinite(numericStatusCode) && numericStatusCode >= 200 && numericStatusCode < 400;
  const durationMs = res.durationMs || res.duration_ms || 0;
  const mimeType = res.mimeType || res.mime || (res.headers?.['content-type'] || res.headers?.['Content-Type'] || '');
  const bodyText = typeof res.body === 'object' ? JSON.stringify(res.body, null, 2) : String(res.body || '');
  const headers = res.headers || {};
  const headerEntries = Object.entries(headers);

  // Hübsche JSON-Formatierung versuchen
  let formattedBody = bodyText;
  let isJson = false;
  if (bodyText && (mimeType.includes('json') || bodyText.trim().startsWith('{') || bodyText.trim().startsWith('['))) {
    try {
      const parsed = JSON.parse(bodyText);
      formattedBody = JSON.stringify(parsed, null, 2);
      isJson = true;
    } catch (_) {}
  }

  return `
    <div class="space-y-3">
      <!-- Toolbar mit Umschalter Aufzeichnung vs. Live & Copy Button -->
      <div class="flex items-center justify-between gap-2 p-2 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)]">
        <div class="flex items-center space-x-1.5">
          <div class="inline-flex rounded-md p-0.5 bg-[var(--vscode-sidebar)] border border-[var(--border-color)]">
            <button type="button" 
                    class="px-2 py-0.5 text-[11px] rounded font-medium transition cursor-pointer ${viewMode === 'recorded' ? 'bg-teal-500/20 text-teal-300 font-semibold shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'} ${!recorded ? 'opacity-40 pointer-events-none' : ''}" 
                    data-action="switch-response-view" 
                    data-view="recorded" 
                    data-node-id="${escapeHtml(node.id)}">
              Aufzeichnung ${recorded ? `(${recorded.statusCode ?? recorded.status_code ?? 'N/A'})` : ''}
            </button>
            <button type="button" 
                    class="px-2 py-0.5 text-[11px] rounded font-medium transition cursor-pointer ${viewMode === 'live' ? 'bg-sky-500/20 text-sky-300 font-semibold shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'} ${!live ? 'opacity-40 pointer-events-none' : ''}" 
                    data-action="switch-response-view" 
                    data-view="live" 
                    data-node-id="${escapeHtml(node.id)}">
              Live-Test ${live ? `(${live.statusCode ?? live.status_code ?? 'N/A'})` : ''}
            </button>
          </div>
          <span class="text-[10px] text-[var(--text-muted)] uppercase font-semibold pl-1">
            ${viewMode === 'recorded' ? 'Aus HAR-Aufzeichnung' : 'Aus Live-Debuglauf'}
          </span>
        </div>

        <div class="flex items-center space-x-1.5">
          <button type="button" 
                  class="px-2 py-1 text-xs rounded bg-[var(--vscode-sidebar)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] font-medium text-[var(--text-main)] flex items-center space-x-1 transition cursor-pointer" 
                  data-action="copy-response-body" 
                  data-node-id="${escapeHtml(node.id)}"
                  title="Response Body in Zwischenablage kopieren">
            <i data-lucide="copy" class="w-3.5 h-3.5"></i>
            <span>Kopieren</span>
          </button>
        </div>
      </div>

      <!-- Metadaten Badges -->
      <div class="flex flex-wrap items-center gap-2 p-2.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs">
        <span class="inline-flex items-center px-2 py-0.5 rounded font-mono font-bold ${isOk ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'}">
          ${escapeHtml(String(statusCode))} ${escapeHtml(statusText)}
        </span>
        <span class="inline-flex items-center px-2 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] font-mono text-[var(--text-main)]" title="Latenz / Dauer">
          ⏱️ ${durationMs} ms
        </span>
        ${mimeType ? `
          <span class="inline-flex items-center px-2 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] font-mono text-[10px] text-[var(--text-muted)] truncate max-w-xs" title="Content-Type">
            ${escapeHtml(mimeType)}
          </span>
        ` : ''}
        <span class="text-[11px] text-[var(--text-muted)] ml-auto font-mono">
          ${formattedBody.length.toLocaleString('de-DE')} Zeichen
        </span>
      </div>

      <!-- Response Body -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between">
          <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase">
            Response Body ${isJson ? '<span class="text-teal-400 text-[10px] font-mono normal-case">(JSON formatiert)</span>' : ''}
          </label>
        </div>
        <div class="p-2.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)] max-h-72 overflow-auto select-text leading-relaxed">
          <pre class="m-0 whitespace-pre-wrap break-all" id="flow-insp-response-pre">${escapeHtml(formattedBody || '(Leerer Body)')}</pre>
        </div>
      </div>

      <!-- Response Headers (Akkordeon) -->
      <details class="text-xs">
        <summary class="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-main)] font-semibold uppercase text-[10px] py-1 select-none flex items-center justify-between">
          <span>Response Headers anzeigen (${headerEntries.length})</span>
        </summary>
        <div class="p-2 mt-1 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] font-mono text-[10px] text-[var(--text-muted)] max-h-48 overflow-auto">
          ${headerEntries.length > 0 ? headerEntries.map(([k, v]) => `
            <div class="flex py-0.5 border-b border-[var(--border-color)]/30">
              <span class="font-bold text-[var(--text-main)] w-40 shrink-0 truncate ${k.toLowerCase() === 'set-cookie' ? 'text-amber-400' : ''}">${escapeHtml(k)}:</span>
              <span class="break-all ml-2 select-text">${escapeHtml(String(v))}</span>
            </div>
          `).join('') : '<span class="italic">Keine Header vorhanden</span>'}
        </div>
      </details>
    </div>
  `;
}
