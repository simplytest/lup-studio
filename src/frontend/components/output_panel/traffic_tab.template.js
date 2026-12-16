/**
 * Pure HTML Template für den 1-VU HTTP-Traffic & Protokoll Tab.
 * Strikte Clean-Code-Trennung: reine Renderfunktionen, keine DOM-Zugriffe, keine Event-Listener.
 * Unterstützt Dark & Light Theme nahtlos über semantische Design-System-Tokens.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Coerces a layout dimension to a finite number to prevent CSS style breakout.
 */
function toFiniteNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function highlightSearch(text, query) {
  if (!text) return '';
  const escapedText = escapeHtml(text);
  if (!query) return escapedText;
  const escapedQuery = escapeHtml(query);
  try {
    const regex = new RegExp(`(${escapedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    return escapedText.replace(regex, '<mark class="tone-warning-bg-strong tone-neutral-fg-subtle font-bold px-0.5 rounded">$1</mark>');
  } catch (e) {
    return escapedText;
  }
}

/**
 * Unescaped Go/Logrus Artefakte falls die Daten noch Escapes enthalten (\", \t, \r, \n)
 */
export function sanitizeBodyText(text) {
  if (!text || typeof text !== 'string') return '';
  let res = text;
  if (res.includes('\\"') || res.includes('\\t') || res.includes('\\r') || res.includes('\\n') || res.includes('\\/')) {
    res = res
      .replace(/\\"/g, '"')
      .replace(/\\t/g, '\t')
      .replace(/\\r/g, '\r')
      .replace(/\\n/g, '\n')
      .replace(/\\\//g, '/');
  }
  return res;
}

/**
 * Bereitet HTML für die iframe-Vorschau vor:
 * - Unescaped Sonderzeichen und Tabs
 * - Injiziert <base href="..."> für CSS, Bilder und Fonts der Originaldomain
 * - Entfernt <script> Blöcke gegen unerwünschte Redirects
 */
export function prepareHtmlForPreview(html, targetUrl = '') {
  let cleanHtml = sanitizeBodyText(html);
  if (!cleanHtml) return '';

  try {
    let baseTag = '';
    if (targetUrl && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://'))) {
      const parsed = new URL(targetUrl);
      let origin = parsed.origin;
      if (origin.startsWith('http://') && !origin.includes('localhost') && !origin.includes('127.0.0.1')) {
        origin = origin.replace('http://', 'https://');
      }
      baseTag = `<base href="${origin}/">`;
    }

    // Scripts entfernen, um Weiterleitungen und Fehler im Sandkasten zu verhindern
    cleanHtml = cleanHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

    if (baseTag) {
      if (/<head\b[^>]*>/i.test(cleanHtml)) {
        cleanHtml = cleanHtml.replace(/<head\b[^>]*>/i, match => `${match}${baseTag}`);
      } else if (/<html\b[^>]*>/i.test(cleanHtml)) {
        cleanHtml = cleanHtml.replace(/<html\b[^>]*>/i, match => `${match}<head>${baseTag}</head>`);
      } else {
        cleanHtml = `${baseTag}${cleanHtml}`;
      }
    }
  } catch (e) {
    // Fallback falls URL fehlerhaft
  }

  return cleanHtml;
}

/**
 * Rendert das Haupt-Layout des 1-VU Tabs mit Sub-Navigation (Protokoll, Metriken, Konsole)
 */
export function render1VuTabTemplate({
  vuSubTab = 'protocol',
  vuCalls = [],
  vuLogs = [],
  is1VuRunning = false,
  vuSummary = null,
  lastTestrunDir = '',
  bodyContent = '',
  engineName = 'k6'
}) {
  const lastFolder = lastTestrunDir ? lastTestrunDir.split('/').pop() : '';

  return `
    <div class="flex-1 flex flex-col h-full overflow-hidden bg-[var(--bg-app)] text-[var(--text-main)]">
      <!-- 1-VU SUB-NAVIGATION & RUN-STATUS -->
      <div class="h-7 px-3 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between text-xs shrink-0">
        <div class="flex items-center space-x-1 h-full">
          <button class="tab ${vuSubTab === 'protocol' ? 'is-active' : ''}" data-subtab="protocol">
            HTTP Protokoll (${vuCalls.length})
          </button>
          <button class="tab ${vuSubTab === 'metrics' ? 'is-active' : ''}" data-subtab="metrics">
            Zeiten & Metriken (TTFB / TTR)
          </button>
          <button class="tab ${vuSubTab === 'console' ? 'is-active' : ''}" data-subtab="console">
            ${escapeHtml(engineName)} Konsole (${vuLogs.length} Zeilen)
          </button>
        </div>

        <div class="flex items-center space-x-2 text-[10px]">
          ${is1VuRunning ? `
            <span class="flex items-center tone-warning-fg dark-tone-warning-fg font-bold mr-1">
              <span class="w-2 h-2 rounded-full tone-warning-bg-strong animate-ping mr-1.5"></span>
              ${escapeHtml(engineName)} 1-VU aktiv...
            </span>
            <button id="btn-stop-vu-inline" class="btn btn-sm is-error" title="Testlauf sofort abbrechen (Shift+F5)">
              <i data-lucide="square" class="w-2.5 h-2.5 fill-current"></i>
              <span>Abbrechen</span>
            </button>
          ` : vuSummary ? `
            <span class="tone-success-fg dark-tone-success-fg font-medium flex items-center">
              <i data-lucide="check-circle" class="w-3 h-3 mr-1 inline"></i>
              Letzter Lauf abgeschlossen (Exit 0)
            </span>
          ` : `
            <span class="text-[var(--text-muted)]">Bereit für Ausführung (Play-Button)</span>
          `}

          ${lastFolder ? `
            <span class="text-[var(--text-subtle)] truncate max-w-[260px] border-l border-[var(--border-color)] pl-2" title="Gespeichert unter: ${escapeHtml(lastTestrunDir)}">
              📁 testruns/${escapeHtml(lastFolder)}
            </span>
          ` : ''}
        </div>
      </div>

      <!-- 1-VU VIEW BODY JE NACH SUBTAB -->
      <div class="flex-1 overflow-hidden flex">
        ${bodyContent}
      </div>
    </div>
  `;
}

/**
 * Rendert die 2-spaltige Protokoll-Ansicht (Calls-Liste links, Inspector rechts)
 */
export function renderProtocolViewTemplate({
  is1VuRunning = false,
  vuCalls = [],
  vuLogs = [],
  currentCall = null,
  protoListWidth = 260,
  callDetailTab = 'response',
  reqSubTab = 'headers',
  resSubTab = 'preview',
  responseSearchQuery = '',
  searchMatchesCount = null,
  inspectorContent = '',
  engineName = 'k6'
}) {
  if (is1VuRunning && vuCalls.length === 0) {
    return `
      <div class="flex-1 p-6 flex flex-col items-center justify-center tone-warning-fg dark-tone-warning-fg space-y-3">
        <i data-lucide="loader-2" class="w-8 h-8 animate-spin tone-warning-fg"></i>
        <div class="font-bold text-sm">${escapeHtml(engineName)} 1-VU Probelauf wird ausgeführt...</div>
        <div class="text-[10px] text-[var(--text-muted)]">${engineName === 'JMeter' ? 'Erfasse HTTP-Verkehrsdaten mit Apache JMeter...' : 'Erfasse HTTP-Verkehrsdaten mit --http-debug=full...'}</div>
      </div>
    `;
  }

  if (vuCalls.length === 0) {
    const hasErrors = vuLogs.some(l => l.includes('[ERROR]') || l.includes('[FEHLER]'));
    return `
      <div class="flex-1 p-6 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-2">
        <i data-lucide="${hasErrors ? 'alert-triangle' : 'activity'}" class="w-8 h-8 ${hasErrors ? 'tone-danger-fg' : 'text-[var(--text-subtle)]'}"></i>
        <div class="font-medium">${hasErrors ? 'Beim Starten des Laufs ist ein Fehler aufgetreten.' : 'Noch keine HTTP-Verkehrsdaten vorhanden.'}</div>
        <div class="text-[10px] text-[var(--text-subtle)]">${hasErrors ? `Prüfe den Tab "${escapeHtml(engineName)} Konsole" für Fehlermeldungen.` : 'Klicke oben rechts auf den grünen Play-Button (F5 / Run), um den 1-VU Probelauf mit Verkehrsaufzeichnung zu starten.'}</div>
        ${hasErrors ? `
          <button class="btn btn-sm is-error mt-2 font-mono" onclick="document.querySelector('[data-subtab=console]')?.click()">
            ${escapeHtml(engineName)} Konsole anzeigen
          </button>
        ` : ''}
      </div>
    `;
  }

  const status = currentCall?.response?.status || 0;
  const isOk = status >= 200 && status < 400;
  const rawCurrentMethod = currentCall?.request?.method || 'GET';
  const method = (rawCurrentMethod && rawCurrentMethod !== 'null') ? rawCurrentMethod : 'GET';
  const methodColor = method === 'GET' ? 'tone-info-fg dark-tone-info-fg' : method === 'POST' ? 'tone-success-fg dark-tone-success-fg' : method === 'DELETE' ? 'tone-danger-fg dark-tone-danger-fg' : (method === 'TX' || method === 'CALL') ? 'tone-accent-fg dark-tone-accent-fg' : 'tone-warning-fg dark-tone-warning-fg';

  const rawCurrentUrl = currentCall?.request?.url;
  const displayCurrentUrl = (rawCurrentUrl && rawCurrentUrl !== 'null' && rawCurrentUrl !== 'None') ? rawCurrentUrl : (currentCall?.request?.label || '/');

  const reqHeaders = currentCall?.request?.headers || {};
  const reqHeadersCount = Object.keys(reqHeaders).length;
  const hasCookies = !!reqHeaders['Cookie'] || !!reqHeaders['cookie'];

  return `
    <div class="flex-1 flex overflow-hidden w-full h-full bg-[var(--bg-app)]">
      <!-- 1. LINKE SPALTE: CALLS LISTE -->
      <div id="proto-calls-col" class="proto-calls-col flex flex-col overflow-hidden shrink-0 border-r border-[var(--border-color)] bg-[var(--bg-subtle)]" style="width: ${toFiniteNumber(protoListWidth, 260)}px;">
        <div class="px-2.5 py-1.5 border-b border-[var(--border-color)] text-[10px] font-bold flex items-center justify-between shrink-0 bg-[var(--bg-subtle)] text-[var(--text-main)]">
          <span class="flex items-center gap-1.5">
            <i data-lucide="radio" class="w-3 h-3 tone-primary-fg"></i>
            <span>HTTP-Aufrufe</span>
          </span>
          <span class="font-normal text-[var(--text-muted)] font-mono">${vuCalls.length} Requests</span>
        </div>
        <div class="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)] select-none bg-[var(--bg-surface)]" id="calls-list-container">
          ${vuCalls.map(c => {
            const isSelected = c.call_index === (currentCall?.call_index || 1);
            const cStatus = c.response?.status || 0;
            const cIsOk = cStatus >= 200 && cStatus < 400;
            const rawMethod = c.request?.method || 'GET';
            const cMethod = (rawMethod && rawMethod !== 'null') ? rawMethod : 'GET';
            const cMethodColor = cMethod === 'GET' ? 'tone-info-fg dark-tone-info-fg' : cMethod === 'POST' ? 'tone-success-fg dark-tone-success-fg' : cMethod === 'DELETE' ? 'tone-danger-fg dark-tone-danger-fg' : (cMethod === 'TX' || cMethod === 'CALL') ? 'tone-accent-fg dark-tone-accent-fg' : 'tone-warning-fg dark-tone-warning-fg';
            const rawUrl = c.request?.url;
            const displayUrl = (rawUrl && rawUrl !== 'null' && rawUrl !== 'None') ? rawUrl : (c.request?.label || '/');
            const safeCallIndex = escapeHtml(c.call_index);

            return `
              <div class="call-row px-2.5 py-1.5 flex items-center justify-between cursor-pointer transition select-none ${isSelected ? 'active tone-primary-bg-strong border-l-2 tone-primary-bd text-[var(--text-main)] font-semibold' : 'hover:bg-[var(--bg-hover)] text-[var(--text-muted)]'}" data-call-idx="${safeCallIndex}">
                <div class="flex items-center space-x-2 truncate min-w-0 pr-2">
                  <span class="text-[var(--text-subtle)] font-mono text-[9px] w-4 shrink-0">${safeCallIndex}</span>
                  <span class="font-bold text-[10px] shrink-0 ${cMethodColor}">${escapeHtml(cMethod)}</span>
                  <span class="truncate text-[11px] font-mono text-[var(--text-main)]" title="${escapeHtml(displayUrl)}">${escapeHtml(displayUrl)}</span>
                </div>
                <div class="flex items-center space-x-1.5 shrink-0 text-[10px] font-mono">
                  <span class="badge ${cIsOk ? 'badge-emerald' : 'badge-rose'} font-bold">
                    ${escapeHtml(cStatus || 'ERR')}
                  </span>
                  <span class="text-[var(--text-subtle)]">${escapeHtml(c.duration_ms)}ms</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- 2. RESIZER SPLITTER -->
      <div id="proto-col-splitter" title="Klicken & ziehen, um Spaltenbreite anzupassen"></div>

      <!-- 3. RECHTE SPALTE: DETAILS & INSPECTOR IN TABS -->
      <div class="flex-1 flex flex-col overflow-hidden proto-inspector-col min-w-0 bg-[var(--bg-app)]">
        ${currentCall ? `
          <!-- CALL HEADER BAR (URL, METHOD, STATUS, DAUER) -->
          <div class="h-8 px-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between text-xs shrink-0 text-[var(--text-main)]">
            <div class="flex items-center space-x-2 truncate min-w-0 mr-2">
              <span class="text-[var(--text-subtle)] font-mono text-[10px]">#${escapeHtml(currentCall.call_index)}</span>
              <span class="font-bold text-[11px] ${methodColor}">${escapeHtml(method)}</span>
              <span class="truncate text-[11px] font-mono select-all text-[var(--text-main)]" title="${escapeHtml(displayCurrentUrl)}">${escapeHtml(displayCurrentUrl)}</span>
              <button class="btn-copy-content p-0.5 hover:opacity-100 opacity-60 rounded transition shrink-0 cursor-pointer" data-copy-text="${escapeHtml(displayCurrentUrl)}" title="URL kopieren">
                <i data-lucide="copy" class="w-3 h-3"></i>
              </button>
            </div>
            <div class="flex items-center space-x-2 shrink-0 font-mono text-[10px]">
              <span class="badge ${isOk ? 'badge-emerald' : 'badge-rose'} font-bold">${escapeHtml(status || 'ERR')}</span>
              <span class="text-[var(--text-muted)]">${escapeHtml(currentCall.duration_ms)}ms</span>
              <span class="text-[var(--text-subtle)]">${escapeHtml(currentCall.response?.proto || currentCall.request?.proto || 'HTTP/1.1')}</span>
            </div>
          </div>

          <!-- HAUPT-TABS (REQUEST VS RESPONSE) + SUCHE -->
          <div class="h-8 px-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between text-xs shrink-0">
            <!-- TABS -->
            <div class="flex items-center space-x-1">
              <button class="tab ${callDetailTab === 'request' ? 'is-active' : ''}" data-call-tab="request">
                <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i>
                <span>Request</span>
                <span class="text-[9px] opacity-70 font-mono">(${reqHeadersCount} Hdr${hasCookies ? ', Ck' : ''})</span>
              </button>
              <button class="tab ${callDetailTab === 'response' ? 'is-active' : ''}" data-call-tab="response">
                <i data-lucide="arrow-down-left" class="w-3.5 h-3.5"></i>
                <span>Response</span>
                <span class="badge ${isOk ? 'is-success' : 'is-error'} text-[9px] py-0">${escapeHtml(status || 'ERR')}</span>
              </button>
            </div>

            <!-- SUCHE FÜR RESPONSE -->
            ${callDetailTab === 'response' ? `
              <div class="flex items-center space-x-1.5">
                <div class="relative flex items-center">
                  <i data-lucide="search" class="w-3 h-3 text-[var(--text-subtle)] absolute left-2 pointer-events-none"></i>
                  <input type="text" id="resp-search-input" value="${escapeHtml(responseSearchQuery)}" placeholder="In Response suchen..." class="field rounded pl-7 pr-6 py-0.5 text-[10px] font-mono w-48">
                  ${responseSearchQuery ? `
                    <button id="btn-clear-resp-search" class="btn btn-icon absolute right-1 p-0.5" title="Suche leeren">
                      <i data-lucide="x" class="w-2.5 h-2.5"></i>
                    </button>
                  ` : ''}
                </div>
                ${searchMatchesCount !== null ? `
                  <span class="badge ${searchMatchesCount > 0 ? 'badge-amber' : 'badge-slate'} text-[9px]">${searchMatchesCount} Treffer</span>
                ` : ''}
              </div>
            ` : ''}
          </div>

          <!-- DETAIL-INHALT JE NACH HAUPT-TAB -->
          <div class="flex-1 overflow-hidden flex flex-col">
            ${inspectorContent}
          </div>
        ` : `
          <div class="flex-1 p-6 flex items-center justify-center text-[var(--text-muted)]">Wähle links einen Aufruf aus</div>
        `}
      </div>
    </div>
  `;
}

/**
 * Rendert die Sub-Tabs und den Inhalt des Request-Inspektors
 */
export function renderRequestInspectorTemplate({
  reqSubTab = 'headers',
  headersCount = 0,
  cookiesCount = 0,
  hasBody = false,
  subContent = ''
}) {
  return `
    <div class="h-7 px-3 flex items-center space-x-1 shrink-0 bg-[var(--bg-subtle)] border-b border-[var(--border-color)]">
      <button class="tab ${reqSubTab === 'headers' ? 'is-active' : ''}" data-req-subtab="headers">
        Header (${headersCount})
      </button>
      <button class="tab ${reqSubTab === 'cookies' ? 'is-active' : ''}" data-req-subtab="cookies">
        Cookies (${cookiesCount})
      </button>
      ${hasBody ? `
        <button class="tab ${reqSubTab === 'body' ? 'is-active' : ''}" data-req-subtab="body">
          Payload / Body
        </button>
      ` : ''}
    </div>
    <div class="flex-1 overflow-y-auto p-3 font-mono text-[11px] select-text bg-[var(--bg-app)]">
      ${subContent}
    </div>
  `;
}

/**
 * Rendert die Sub-Tabs und den Inhalt des Response-Inspektors
 */
export function renderResponseInspectorTemplate({
  resSubTab = 'preview',
  headersCount = 0,
  cookiesCount = 0,
  subContent = ''
}) {
  return `
    <div class="h-7 px-3 flex items-center justify-between shrink-0 bg-[var(--bg-subtle)] border-b border-[var(--border-color)]">
      <div class="flex items-center space-x-1 h-full">
        <button class="tab ${resSubTab === 'preview' ? 'is-active' : ''}" data-res-subtab="preview">
          Preview / Body
        </button>
        <button class="tab ${resSubTab === 'headers' ? 'is-active' : ''}" data-res-subtab="headers">
          Header (${headersCount})
        </button>
        <button class="tab ${resSubTab === 'cookies' ? 'is-active' : ''}" data-res-subtab="cookies">
          Cookies (${cookiesCount})
        </button>
      </div>
    </div>
    <div class="flex-1 overflow-y-auto p-3 font-mono text-[11px] select-text bg-[var(--bg-app)]">
      ${subContent}
    </div>
  `;
}

/**
 * Rendert die Vorschau des Response Body (Code-Ansicht oder sandboxed iframe)
 */
export function renderResponsePreviewTemplate({
  body = '',
  query = '',
  contentType = '',
  previewMode = 'code',
  isJson = false,
  isHtml = false,
  formattedText = '',
  previewHtml = ''
}) {
  if (!body) {
    return `
      <div class="p-6 text-center text-[var(--text-muted)] space-y-2">
        <i data-lucide="file-text" class="w-8 h-8 opacity-40 mx-auto"></i>
        <div>Kein Response Body empfangen</div>
        <div class="text-[10px] text-[var(--text-subtle)]">Die Antwort des Servers enthält keinen Body (z. B. 204 No Content oder 304 Not Modified).</div>
      </div>
    `;
  }

  const cleanBody = sanitizeBodyText(formattedText || body);
  const byteLength = new Blob([body]).size;
  const sizeStr = byteLength > 1024 ? `${(byteLength / 1024).toFixed(1)} KB` : `${byteLength} B`;
  const highlightedContent = query ? highlightSearch(cleanBody, query) : escapeHtml(cleanBody);
  const finalPreview = previewHtml || cleanBody;

  return `
    <div class="space-y-2">
      <div class="flex items-center justify-between text-xs">
        <div class="flex items-center space-x-2">
          <span class="badge ${isJson ? 'badge-indigo' : isHtml ? 'badge-emerald' : 'badge-slate'} font-mono font-bold">${isJson ? 'JSON' : isHtml ? 'HTML' : 'Text'}</span>
          <span class="text-[var(--text-muted)] font-mono text-[10px]">${sizeStr} (${body.length} Zeichen)</span>

          ${isHtml ? `
            <div class="flex items-center space-x-1 bg-[var(--bg-subtle)] p-0.5 rounded border border-[var(--border-color)] ml-2">
              <button class="px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition ${previewMode === 'code' ? 'bg-[var(--color-primary)] text-white font-bold shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" id="btn-preview-mode-code">
                Code
              </button>
              <button class="px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition ${previewMode === 'rendered' ? 'bg-[var(--color-primary)] text-white font-bold shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" id="btn-preview-mode-rendered">
                HTML Vorschau
              </button>
            </div>
          ` : ''}
        </div>
        <button class="btn btn-secondary btn-sm" id="btn-copy-resp-body">
          <i data-lucide="copy" class="w-3 h-3"></i>
          <span>Kopieren</span>
        </button>
      </div>

      ${isHtml && previewMode === 'rendered' ? `
        <div class="traffic-html-preview-frame bg-white rounded-lg border border-[var(--border-color)] overflow-hidden shadow-sm">
          <iframe id="resp-rendered-frame" class="w-full h-full border-0" sandbox="" srcdoc="${escapeHtml(finalPreview)}"></iframe>
        </div>
      ` : `
        <pre class="proto-code-box p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-main)] whitespace-pre-wrap overflow-x-auto leading-relaxed max-h-[500px] select-text font-mono text-[11px] shadow-sm">${highlightedContent}</pre>
      `}
    </div>
  `;
}

/**
 * Rendert die Header-Tabelle
 */
export function renderHeadersTableTemplate({
  headersList = [],
  query = '',
  emptyMessage = 'Keine Header empfangen.'
}) {
  if (!headersList || headersList.length === 0) {
    return `<div class="text-[var(--text-muted)] p-3 italic">${escapeHtml(emptyMessage)}</div>`;
  }

  let filtered = headersList;
  if (query) {
    const qLower = query.toLowerCase();
    filtered = headersList.filter(([k, v]) => k.toLowerCase().includes(qLower) || String(v).toLowerCase().includes(qLower));
    if (filtered.length === 0) {
      return `<div class="text-[var(--text-muted)] p-4 text-center">Keine Header entsprechen dem Suchbegriff '${escapeHtml(query)}'.</div>`;
    }
  }

  return `
    <div class="border border-[var(--border-color)] rounded-lg overflow-hidden bg-[var(--bg-surface)] shadow-sm">
      <table class="w-full text-left border-collapse text-xs">
        <thead>
          <tr class="bg-[var(--bg-subtle)] text-[var(--text-muted)] font-semibold text-[10px] uppercase tracking-wider border-b border-[var(--border-color)]">
            <th class="p-2.5 w-1/3">Header-Name</th>
            <th class="p-2.5">Wert</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--border-subtle)]">
          ${filtered.map(([k, v]) => `
            <tr class="hover:bg-[var(--bg-hover)] transition-colors">
              <td class="p-2.5 font-bold text-[var(--text-main)] font-mono break-all">${query ? highlightSearch(k, query) : escapeHtml(k)}</td>
              <td class="p-2.5 text-[var(--text-muted)] font-mono select-all break-all">${query ? highlightSearch(String(v), query) : escapeHtml(v)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * Rendert die Cookies-Tabelle
 */
export function renderCookiesTableTemplate({
  cookies = [],
  query = '',
  emptyTitle = 'Keine Cookies gesetzt',
  emptyDesc = 'Die Antwort enthält keine Cookie-Informationen.'
}) {
  if (!cookies || cookies.length === 0) {
    return `
      <div class="p-6 text-center text-[var(--text-muted)] space-y-2">
        <i data-lucide="cookie" class="w-8 h-8 text-[var(--text-subtle)] mx-auto"></i>
        <div class="font-medium">${escapeHtml(emptyTitle)}</div>
        <div class="text-[10px] text-[var(--text-subtle)]">${escapeHtml(emptyDesc)}</div>
      </div>
    `;
  }

  let filtered = cookies;
  if (query) {
    const qLower = query.toLowerCase();
    filtered = cookies.filter(c => c.name.toLowerCase().includes(qLower) || c.value.toLowerCase().includes(qLower) || (c.domain && c.domain.toLowerCase().includes(qLower)));
    if (filtered.length === 0) {
      return `<div class="text-[var(--text-muted)] p-4 text-center">Keine Cookies entsprechen dem Suchbegriff '${escapeHtml(query)}'.</div>`;
    }
  }

  return `
    <div class="border border-[var(--border-color)] rounded-lg overflow-hidden bg-[var(--bg-surface)] shadow-sm">
      <table class="w-full text-left border-collapse text-xs">
        <thead>
          <tr class="bg-[var(--bg-subtle)] text-[var(--text-muted)] font-semibold text-[10px] uppercase tracking-wider border-b border-[var(--border-color)]">
            <th class="p-2.5 w-1/4">Name</th>
            <th class="p-2.5">Wert</th>
            <th class="p-2.5">Domain / Pfad</th>
            <th class="p-2.5">Gültigkeit</th>
            <th class="p-2.5 w-28 text-right">Flags</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--border-subtle)]">
          ${filtered.map(c => `
            <tr class="hover:bg-[var(--bg-hover)] transition-colors">
              <td class="p-2.5 font-bold tone-success-fg dark-tone-success-fg font-mono">${query ? highlightSearch(c.name, query) : escapeHtml(c.name)}</td>
              <td class="p-2.5 text-[var(--text-main)] font-mono select-all break-all">${query ? highlightSearch(c.value, query) : escapeHtml(c.value)}</td>
              <td class="p-2.5 text-[var(--text-muted)] text-[10px]">
                ${c.domain ? `<div><span class="text-[var(--text-subtle)]">Domain:</span> ${escapeHtml(c.domain)}</div>` : ''}
                ${c.path ? `<div><span class="text-[var(--text-subtle)]">Pfad:</span> ${escapeHtml(c.path)}</div>` : ''}
              </td>
              <td class="p-2.5 text-[var(--text-muted)] text-[10px]">${escapeHtml(c.expires || 'Session')}</td>
              <td class="p-2.5 text-right">
                <div class="flex items-center justify-end gap-1">
                  ${c.isHttpOnly ? '<span class="badge badge-indigo text-[8px] px-1 py-0" title="HttpOnly">HttpOnly</span>' : ''}
                  ${c.isSecure ? '<span class="badge badge-emerald text-[8px] px-1 py-0" title="Secure">Secure</span>' : ''}
                  ${c.sameSite ? `<span class="badge badge-slate text-[8px] px-1 py-0" title="SameSite">${escapeHtml(c.sameSite)}</span>` : ''}
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * Rendert den Request-Payload / Body
 */
export function renderRequestBodyTemplate({ body = '', formatted = '' }) {
  if (!body) {
    return '<div class="text-[var(--text-muted)] p-3 italic">Kein Request-Payload vorhanden.</div>';
  }

  const cleanBody = sanitizeBodyText(formatted || body);

  return `
    <div class="space-y-2">
      <div class="flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span>Payload-Inhalt</span>
        <button class="btn btn-secondary btn-sm" id="btn-copy-req-body">
          <i data-lucide="copy" class="w-3 h-3"></i>
          <span>Kopieren</span>
        </button>
      </div>
      <pre class="proto-code-box p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-main)] whitespace-pre-wrap overflow-x-auto leading-relaxed max-h-[500px] select-text font-mono text-[11px] shadow-sm">${escapeHtml(cleanBody)}</pre>
    </div>
  `;
}

/**
 * Rendert die Binär- und Hex-Dump-Ansicht
 */
export function renderBinaryViewTemplate({ body = '', contentType = '', hexDump = '', sampleLength = 0 }) {
  const ct = contentType || 'application/octet-stream';
  const byteLength = new Blob([body]).size;
  const sizeStr = byteLength > 1024 ? `${(byteLength / 1024).toFixed(1)} KB` : `${byteLength} B`;
  const isGzip = body.startsWith('\x1f\x8b') || ct.toLowerCase().includes('gzip') || ct.toLowerCase().includes('zip');

  return `
    <div class="space-y-3">
      <div class="p-3 rounded-lg border tone-warning-bd tone-warning-bg tone-warning-fg dark-tone-warning-fg text-xs flex items-start gap-2.5">
        <i data-lucide="binary" class="w-4 h-4 tone-warning-fg shrink-0 mt-0.5"></i>
        <div>
          <div class="font-bold tone-warning-fg dark-tone-warning-fg">Binärdaten erkannt (${escapeHtml(ct)})</div>
          <div class="text-[11px] opacity-90 mt-0.5">
            ${isGzip ? 'Diese Antwort wurde vom Server komprimiert übertragen (GZIP). Roh-Binärdaten können nicht als HTML gerendert werden.' : 'Diese Antwort enthält Binärdaten und kann nicht als HTML-Text gerendert werden.'}
          </div>
        </div>
      </div>

      <div class="flex items-center justify-between text-xs">
        <div class="flex items-center space-x-2">
          <span class="badge badge-amber font-mono font-bold">BINÄR</span>
          <span class="badge badge-slate">${escapeHtml(ct)}</span>
          <span class="text-[var(--text-muted)] font-mono text-[10px]">${sizeStr} (${body.length} Bytes)</span>
        </div>
        <button class="btn btn-secondary btn-sm" id="btn-copy-resp-body">
          <i data-lucide="copy" class="w-3 h-3"></i>
          <span>Rohdaten kopieren</span>
        </button>
      </div>

      <div class="space-y-1">
        <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider font-mono">Hex-Dump (Erste ${sampleLength} Bytes):</div>
        <pre class="proto-code-box p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-main)] whitespace-pre overflow-x-auto leading-relaxed select-text font-mono text-[11px] shadow-sm">${escapeHtml(hexDump)}</pre>
      </div>
    </div>
  `;
}

/**
 * Rendert die Performance- und Zeiten-Protokoll-Ansicht (Metriken-Tab)
 */
export function renderMetricsViewTemplate({
  metrics = {},
  lastTestrunDir = '',
  totalCallsCount = 0,
  engineName = 'k6'
}) {
  const ttfb = metrics.ttfb || {};
  const ttr = metrics.ttr || {};
  const duration = metrics.http_req_duration || {};
  const groupDuration = metrics.group_duration || {};
  const groups = metrics.groups || [];
  const connecting = metrics.connecting || {};
  const tls = metrics.tls_handshaking || {};

  const maxGroupAvg = groups.length > 0 ? Math.max(...groups.map(g => g.avg_ms || 0), 1) : 1;
  const sortedGroups = [...groups].sort((a, b) => 
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  return `
    <div class="flex-1 overflow-y-auto p-4 space-y-4 font-mono select-text bg-[var(--bg-app)] text-[var(--text-main)]">
      <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
        <div>
          <div class="text-sm font-bold text-[var(--text-main)]">Performance- und Zeiten-Protokoll</div>
          <div class="text-[10px] text-[var(--text-muted)]">Messwerte des letzten 1-VU Laufs mit Standalone-${escapeHtml(engineName)}</div>
        </div>
        ${lastTestrunDir ? `
          <div class="text-right text-[10px] text-[var(--text-muted)]">
            <span class="text-[var(--text-subtle)]">Lokaler Speicherpfad:</span><br/>
            <span class="tone-primary-fg dark-tone-primary-fg font-bold">${escapeHtml(lastTestrunDir)}</span>
          </div>
        ` : ''}
      </div>

      <!-- METRIK KARTEN GRID -->
      <div class="grid grid-cols-4 gap-3">
        <!-- 1. TTFB (Time To First Byte) -->
        <div class="panel p-3 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg">
          <div class="tone-primary-fg dark-tone-primary-fg font-bold text-xs mb-1">TTFB (First Byte)</div>
          <div class="text-2xl font-bold">${ttfb.avg_ms ?? '-'} <span class="text-xs text-[var(--text-muted)] font-normal">ms (avg)</span></div>
          <div class="mt-2 text-[10px] text-[var(--text-muted)] space-y-0.5 border-t border-[var(--border-subtle)] pt-1.5">
            <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${ttfb.min_ms ?? '-'} / ${ttfb.med_ms ?? '-'} / ${ttfb.max_ms ?? '-'} ms</span></div>
            <div class="flex justify-between"><span>P90 / P95:</span> <span class="tone-primary-fg dark-tone-primary-fg font-medium">${ttfb.p90_ms ?? '-'} / ${ttfb.p95_ms ?? '-'} ms</span></div>
          </div>
        </div>

        <!-- 2. TTR (Time To Receive / Content Download) -->
        <div class="panel p-3 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg">
          <div class="tone-success-fg dark-tone-success-fg font-bold text-xs mb-1">TTR (Receive)</div>
          <div class="text-2xl font-bold">${ttr.avg_ms ?? '-'} <span class="text-xs text-[var(--text-muted)] font-normal">ms (avg)</span></div>
          <div class="mt-2 text-[10px] text-[var(--text-muted)] space-y-0.5 border-t border-[var(--border-subtle)] pt-1.5">
            <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${ttr.min_ms ?? '-'} / ${ttr.med_ms ?? '-'} / ${ttr.max_ms ?? '-'} ms</span></div>
            <div class="flex justify-between"><span>P90 / P95:</span> <span class="tone-success-fg dark-tone-success-fg font-medium">${ttr.p90_ms ?? '-'} / ${ttr.p95_ms ?? '-'} ms</span></div>
          </div>
        </div>

        <!-- 3. Gesamtdauer (Duration) -->
        <div class="panel p-3 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg">
          <div class="tone-info-fg dark-tone-info-fg font-bold text-xs mb-1">Request Duration</div>
          <div class="text-2xl font-bold">${duration.avg_ms ?? '-'} <span class="text-xs text-[var(--text-muted)] font-normal">ms (avg)</span></div>
          <div class="mt-2 text-[10px] text-[var(--text-muted)] space-y-0.5 border-t border-[var(--border-subtle)] pt-1.5">
            <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${duration.min_ms ?? '-'} / ${duration.med_ms ?? '-'} / ${duration.max_ms ?? '-'} ms</span></div>
            <div class="flex justify-between"><span>P90 / P95:</span> <span class="tone-info-fg dark-tone-info-fg font-medium">${duration.p90_ms ?? '-'} / ${duration.p95_ms ?? '-'} ms</span></div>
          </div>
        </div>

        <!-- 4. Group Duration (Transaktionsdauer) -->
        <div class="panel p-3 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg">
          <div class="font-bold text-xs mb-1 flex items-center justify-between tone-accent-fg dark-tone-accent-fg">
            <span>${engineName === 'JMeter' ? 'Transaktions- / Sampler-Dauer' : 'Group Duration'}</span>
            <span class="badge badge-indigo">Transaktionen</span>
          </div>
          <div class="text-2xl font-bold">${groupDuration.avg_ms ?? '-'} <span class="text-xs text-[var(--text-muted)] font-normal">ms (avg)</span></div>
          <div class="mt-2 text-[10px] text-[var(--text-muted)] space-y-0.5 border-t border-[var(--border-subtle)] pt-1.5">
            <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${groupDuration.min_ms ?? '-'} / ${groupDuration.med_ms ?? '-'} / ${groupDuration.max_ms ?? '-'} ms</span></div>
            <div class="flex justify-between"><span>P90 / P95:</span> <span class="font-bold tone-accent-fg dark-tone-accent-fg">${groupDuration.p90_ms ?? '-'} / ${groupDuration.p95_ms ?? '-'} ms</span></div>
          </div>
        </div>
      </div>

      <!-- TRANSAKTIONEN / SCHRITTE BREAKDOWN -->
      <div class="panel p-3.5 space-y-2.5 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg">
        <div class="flex items-center justify-between">
          <div class="font-bold text-[var(--text-main)] text-xs flex items-center gap-2">
            <span>${engineName === 'JMeter' ? 'Transaktions- & Sampler-Laufzeiten' : 'Transaktions- & Schritt-Laufzeiten (k6 group)'}</span>
            <span class="badge badge-slate">${groups.length} Gruppen</span>
          </div>
        </div>

        ${groups.length > 0 ? `
          <div class="border border-[var(--border-color)] rounded-lg overflow-hidden bg-[var(--bg-surface)]">
            <table class="w-full text-left text-[11px] border-collapse">
              <thead>
                <tr class="bg-[var(--bg-subtle)] text-[var(--text-muted)] border-b border-[var(--border-color)]">
                  <th class="p-2 font-semibold">${engineName === 'JMeter' ? 'Sampler / Controller' : 'Gruppe / Schritt'}</th>
                  <th class="p-2 font-semibold text-right">Dauer (Avg)</th>
                  <th class="p-2 font-semibold text-right">Min / Max</th>
                  <th class="p-2 font-semibold text-right">P90 / P95</th>
                  <th class="p-2 font-semibold w-32">Verteilung</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border-subtle)]">
                ${sortedGroups.map(g => {
                  const pct = Math.round(((g.avg_ms || 0) / maxGroupAvg) * 100);
                  return `
                    <tr class="hover:bg-[var(--bg-hover)] transition-colors">
                      <td class="p-2 font-medium text-[var(--text-main)]">
                        <span class="tone-accent-fg mr-1.5">●</span>${escapeHtml(g.name)}
                      </td>
                      <td class="p-2 text-right font-bold tone-accent-fg dark-tone-accent-fg">${g.avg_ms} ms</td>
                      <td class="p-2 text-right text-[var(--text-muted)]">${g.min_ms} / ${g.max_ms} ms</td>
                      <td class="p-2 text-right text-[var(--text-muted)]">${g.p90_ms} / ${g.p95_ms} ms</td>
                      <td class="p-2">
                        <div class="w-full bg-[var(--bg-subtle)] h-2 rounded overflow-hidden">
                          <div class="tone-accent-solid h-2 rounded" style="width: ${pct}%"></div>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="p-3 text-[11px] text-[var(--text-muted)] bg-[var(--bg-subtle)] rounded-lg border border-[var(--border-subtle)] flex items-center gap-2">
            <span>Keine ${engineName === 'JMeter' ? 'Sampler' : 'k6 groups'} im Skript erkannt.${engineName === 'JMeter' ? '' : ' Tipp: Nutze <code class="tone-accent-fg dark-tone-accent-fg tone-accent-bg px-1 py-0.5 rounded font-mono">group(\'Schritt 1\', () => { ... })</code>, um Transaktionslaufzeiten zu messen.'}</span>
          </div>
        `}
      </div>

      <!-- WEITERE DETAILS & DATEIEN -->
      <div class="grid grid-cols-2 gap-3 text-[11px]">
        <div class="border border-[var(--border-color)] rounded-lg p-3 bg-[var(--bg-surface)] space-y-2">
          <div class="font-bold text-[var(--text-main)]">Netzwerk & Verbindungen</div>
          <div class="flex justify-between text-[var(--text-muted)]"><span>TCP Connect (avg):</span> <span>${connecting.avg_ms ?? 0} ms</span></div>
          <div class="flex justify-between text-[var(--text-muted)]"><span>TLS Handshake (avg):</span> <span>${tls.avg_ms ?? 0} ms</span></div>
          <div class="flex justify-between text-[var(--text-muted)]"><span>Gesamte Requests:</span> <span class="text-[var(--text-main)] font-bold">${metrics.total_requests || totalCallsCount}</span></div>
          <div class="flex justify-between text-[var(--text-muted)]"><span>Fehlgeschlagene Requests:</span> <span class="${metrics.failed_requests > 0 ? 'tone-danger-fg font-bold' : 'tone-success-fg'}">${metrics.failed_requests || 0}</span></div>
        </div>

        <div class="border border-[var(--border-color)] rounded-lg p-3 bg-[var(--bg-surface)] space-y-2">
          <div class="font-bold text-[var(--text-main)]">Gespeicherte Testrun-Dateien</div>
          <div class="text-[10px] text-[var(--text-subtle)]">Nur die aktuellste Instanz bleibt gespeichert (Klick öffnet Datei oben im Editor):</div>
          <div class="text-[11px] space-y-1.5">
            <div class="flex items-center gap-1.5">
              <span>📄</span>
              <button class="btn-open-testrun-file text-left tone-primary-fg dark-tone-primary-fg hover:underline cursor-pointer font-bold" data-file="summary.json" title="Klicken, um summary.json oben im Editor zu öffnen">
                summary.json
              </button>
              <span class="text-[var(--text-muted)] text-[10px]">(Aggregierte Metriken, TTFB, TTR, Groups)</span>
            </div>
            <div class="flex items-center gap-1.5">
              <span>📄</span>
              <button class="btn-open-testrun-file text-left tone-primary-fg dark-tone-primary-fg hover:underline cursor-pointer font-bold" data-file="traffic.json" title="Klicken, um traffic.json oben im Editor zu öffnen">
                traffic.json
              </button>
              <span class="text-[var(--text-muted)] text-[10px]">(${totalCallsCount} protokollierten Calls inkl. Headers & Bodies)</span>
            </div>
            <div class="flex items-center gap-1.5">
              <span>📄</span>
              <button class="btn-open-testrun-file text-left tone-primary-fg dark-tone-primary-fg hover:underline cursor-pointer font-bold" data-file="${engineName === 'JMeter' ? 'jmeter_console.log' : 'k6_console.log'}" title="Klicken, um Konsole-Log oben im Editor zu öffnen">
                ${engineName === 'JMeter' ? 'jmeter_console.log' : 'k6_console.log'}
              </button>
              <span class="text-[var(--text-muted)] text-[10px]">(Vollständiger Textauszug)</span>
            </div>
            ${engineName === 'JMeter' ? `
              <div class="flex items-center gap-1.5">
                <span>📄</span>
                <button class="btn-open-testrun-file text-left tone-primary-fg dark-tone-primary-fg hover:underline cursor-pointer font-bold" data-file="results.jtl" title="Klicken, um results.jtl oben im Editor zu öffnen">
                  results.jtl
                </button>
                <span class="text-[var(--text-muted)] text-[10px]">(Rohdaten / XML-Testlauf-Ergebnisse)</span>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Rendert die Konsole (k6 oder JMeter)
 */
export function renderConsoleViewTemplate({ vuLogs = [], engineName = 'k6' }) {
  return `
    <div id="k6-console-scroll" class="flex-1 overflow-y-auto p-3 font-mono text-[11px] space-y-0.5 text-[var(--text-main)] bg-[var(--bg-subtle)] whitespace-pre-wrap select-text">
      ${vuLogs.length === 0 ? `
        <div class="text-[var(--text-muted)] italic">// Noch keine Ausgaben. Starte den Lauf über den Play-Button.</div>
      ` : vuLogs.map(l => escapeHtml(l)).join('')}
    </div>
  `;
}
