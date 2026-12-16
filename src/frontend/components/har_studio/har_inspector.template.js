/**
 * Pure HTML templates for the HAR Studio request detail inspector
 * (headers, payload, response preview, cookies, query parameters, and timings).
 * Strictly pure render functions with escapeHtml on all dynamic values.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Pretty-prints JSON strings when valid, returning the original string otherwise.
 */
function formatJsonPreview(rawText) {
  try {
    return JSON.stringify(JSON.parse(rawText), null, 2);
  } catch (_) {
    return rawText;
  }
}

/**
 * Renders a single timing metric progress row with dynamic percentage width.
 */
function renderTimingBarRow({ label, durationMs, totalMs, barClass }) {
  const widthPct = totalMs > 0 ? (durationMs / totalMs) * 100 : 0;
  return `
    <div>
      <div class="flex justify-between text-[var(--text-muted)] mb-1">
        <span>${escapeHtml(label)}</span>
        <span class="text-[var(--text-main)] font-bold">${escapeHtml(durationMs)} ms</span>
      </div>
      <div class="w-full bg-[var(--bg-app)] border border-[var(--border-color)] h-2 rounded-full overflow-hidden">
        <div class="${escapeHtml(barClass)} h-full" style="width: ${widthPct}%"></div>
      </div>
    </div>
  `;
}

/**
 * Renders the full request inspector header, sub-tab bar, and active tab body.
 */
export function renderRequestInspector(view, entry) {
  const statusBadge = entry.status >= 200 && entry.status < 400 ? 'badge-emerald' : 'badge-rose';
  const methodBadge = entry.method === 'GET' ? 'badge-indigo' : entry.method === 'POST' ? 'badge-emerald' : 'badge-amber';
  const sizeKb = Math.round((entry.size_bytes || 0) / 1024);
  const headerCount = (entry.request_headers || []).length + (entry.response_headers || []).length;
  const cookieCount = (entry.request_cookies || []).length + (entry.response_cookies || []).length;
  const paramCount = (entry.query_params || []).length;

  return `
    <!-- INSPEKTOR HEADER -->
    <div class="px-4 py-3 panel-header border-b border-[var(--border-color)] shrink-0">
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center space-x-2 min-w-0 flex-1">
          <span class="badge ${methodBadge} text-xs py-0.5 px-2 font-bold">${escapeHtml(entry.method)}</span>
          <span class="text-xs font-mono font-bold text-[var(--text-main)] truncate select-all" title="${escapeHtml(entry.url)}">${escapeHtml(entry.url)}</span>
        </div>
        <div class="flex items-center space-x-2 shrink-0">
          <button id="btn-copy-req-url" class="btn btn-icon" data-url="${escapeHtml(entry.url)}" title="URL in Zwischenablage kopieren">
            <i data-lucide="copy" class="w-3.5 h-3.5"></i>
          </button>
          <span class="badge ${statusBadge} text-xs py-0.5 px-2 font-bold">${escapeHtml(entry.status)} ${escapeHtml(entry.status_text || '')}</span>
        </div>
      </div>

      <div class="flex items-center space-x-4 text-[10px] font-mono text-[var(--text-muted)] mt-2">
        <span>Dauer: <strong>${escapeHtml(entry.time_ms)} ms</strong></span>
        <span>Größe: <strong>${sizeKb} KB</strong></span>
        <span>Protokoll: <strong>${escapeHtml(entry.http_version || 'HTTP/1.1')}</strong></span>
        <span>Typ: <strong>${escapeHtml(entry.mime_type || entry.category || 'other')}</strong></span>
      </div>
    </div>

    <!-- INSPEKTOR SUB-TABS -->
    <div class="px-3 flex items-center space-x-1 shrink-0 py-1.5 text-xs bg-[var(--bg-subtle)] border-b border-[var(--border-color)]">
      <button class="tab ${view.inspectorTab === 'headers' ? 'is-active' : ''}" data-inspector-tab="headers">
        Headers (${headerCount})
      </button>
      <button class="tab ${view.inspectorTab === 'payload' ? 'is-active' : ''}" data-inspector-tab="payload">
        Payload / Body ${entry.post_data ? '●' : ''}
      </button>
      <button class="tab ${view.inspectorTab === 'response' ? 'is-active' : ''}" data-inspector-tab="response">
        Response Preview
      </button>
      <button class="tab ${view.inspectorTab === 'cookies' ? 'is-active' : ''}" data-inspector-tab="cookies">
        Cookies (${cookieCount})
      </button>
      <button class="tab ${view.inspectorTab === 'params' ? 'is-active' : ''}" data-inspector-tab="params">
        Query Params (${paramCount})
      </button>
      <button class="tab ${view.inspectorTab === 'timings' ? 'is-active' : ''}" data-inspector-tab="timings">
        Timings
      </button>
    </div>

    <!-- INSPEKTOR BODY -->
    <div class="flex-1 overflow-y-auto p-4 select-text">
      ${renderInspectorTabContent(view, entry)}
    </div>
  `;
}

/**
 * Dispatches rendering for the currently active inspector sub-tab.
 */
export function renderInspectorTabContent(view, entry) {
  switch (view.inspectorTab) {
    case 'headers':
      return renderInspectorHeaders(view, entry);
    case 'payload':
      return renderInspectorPayload(view, entry);
    case 'response':
      return renderInspectorResponse(view, entry);
    case 'cookies':
      return renderInspectorCookies(view, entry);
    case 'params':
      return renderInspectorParams(view, entry);
    case 'timings':
      return renderInspectorTimings(view, entry);
    default:
      return '';
  }
}

/**
 * Renders general request metadata together with response and request headers.
 */
export function renderInspectorHeaders(view, entry) {
  const reqHeaders = entry.request_headers || [];
  const resHeaders = entry.response_headers || [];

  return `
    <div class="space-y-4 font-mono text-[11px]">
      <!-- GENERAL INFO -->
      <div class="border border-[var(--border-color)] rounded-lg p-3 bg-[var(--bg-subtle)] space-y-1.5">
        <div class="text-xs font-bold text-[var(--text-main)] font-sans border-b border-[var(--border-color)] pb-1 mb-2">Allgemeine Informationen</div>
        <div class="flex items-baseline"><span class="text-[var(--text-muted)] w-36 shrink-0 font-sans">Request URL:</span> <span class="text-[var(--text-main)] truncate select-all">${escapeHtml(entry.url)}</span></div>
        <div class="flex items-baseline"><span class="text-[var(--text-muted)] w-36 shrink-0 font-sans">Request Method:</span> <span class="text-[var(--text-main)]">${escapeHtml(entry.method)}</span></div>
        <div class="flex items-baseline"><span class="text-[var(--text-muted)] w-36 shrink-0 font-sans">Status Code:</span> <span class="text-[var(--text-main)]">${escapeHtml(entry.status)} ${escapeHtml(entry.status_text || '')}</span></div>
        <div class="flex items-baseline"><span class="text-[var(--text-muted)] w-36 shrink-0 font-sans">HTTP Protokoll:</span> <span class="text-[var(--text-main)]">${escapeHtml(entry.http_version || 'HTTP/1.1')}</span></div>
      </div>

      <!-- RESPONSE HEADERS -->
      <div class="border border-[var(--border-color)] rounded-lg p-3 bg-[var(--bg-subtle)] space-y-1.5">
        <div class="text-xs font-bold text-[var(--text-main)] font-sans border-b border-[var(--border-color)] pb-1 mb-2 flex items-center justify-between">
          <span>Response Headers (${resHeaders.length})</span>
        </div>
        ${resHeaders.length === 0 ? '<div class="text-[var(--text-muted)] text-xs font-sans">Keine Response-Header im HAR hinterlegt.</div>' : resHeaders.map(h => `
          <div class="flex items-baseline py-0.5 border-b border-[var(--border-color)] last:border-none">
            <span class="tone-primary-fg font-bold w-48 shrink-0 truncate">${escapeHtml(h.name)}:</span>
            <span class="text-[var(--text-muted)] select-all break-all flex-1">${escapeHtml(h.value)}</span>
          </div>
        `).join('')}
      </div>

      <!-- REQUEST HEADERS -->
      <div class="border border-[var(--border-color)] rounded-lg p-3 bg-[var(--bg-subtle)] space-y-1.5">
        <div class="text-xs font-bold text-[var(--text-main)] font-sans border-b border-[var(--border-color)] pb-1 mb-2 flex items-center justify-between">
          <span>Request Headers (${reqHeaders.length})</span>
        </div>
        ${reqHeaders.length === 0 ? '<div class="text-[var(--text-muted)] text-xs font-sans">Keine Request-Header im HAR hinterlegt.</div>' : reqHeaders.map(h => `
          <div class="flex items-baseline py-0.5 border-b border-[var(--border-color)] last:border-none">
            <span class="tone-info-fg font-bold w-48 shrink-0 truncate">${escapeHtml(h.name)}:</span>
            <span class="text-[var(--text-muted)] select-all break-all flex-1">${escapeHtml(h.value)}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

/**
 * Renders the request payload / body tab with formatted JSON preview when applicable.
 */
export function renderInspectorPayload(view, entry) {
  if (!entry.post_data) {
    return `
      <div class="p-8 text-center tone-neutral-fg text-xs">
        <i data-lucide="file-x" class="w-8 h-8 mx-auto mb-2 tone-neutral-fg-subtle"></i>
        <div>Kein POST/PUT Payload für diesen Request vorhanden.</div>
        <div class="text-[10px] tone-neutral-fg-subtle mt-1">Dieser Aufruf wurde als GET oder ohne Request-Body abgesetzt.</div>
      </div>
    `;
  }

  const formatted = formatJsonPreview(entry.post_data);

  return `
    <div class="space-y-3 font-mono text-[11px]">
      <div class="flex items-center justify-between text-xs font-sans">
        <span class="text-[var(--text-muted)]">Content-Type: <strong>${escapeHtml(entry.post_mime || 'text/plain')}</strong></span>
        <button id="btn-copy-payload" class="btn btn-secondary btn-sm" data-content="${escapeHtml(entry.post_data)}">
          <i data-lucide="copy" class="w-3.5 h-3.5"></i>
          <span>Payload kopieren</span>
        </button>
      </div>
      <pre class="p-3 bg-[var(--bg-subtle)] border border-[var(--border-color)] rounded-lg text-[var(--text-main)] overflow-x-auto text-[11px] leading-relaxed max-h-[380px]">${escapeHtml(formatted)}</pre>
    </div>
  `;
}

/**
 * Renders the response body preview tab with formatted JSON preview when applicable.
 */
export function renderInspectorResponse(view, entry) {
  if (!entry.response_body_preview) {
    return `
      <div class="p-8 text-center text-[var(--text-muted)] text-xs">
        <i data-lucide="file-text" class="w-8 h-8 mx-auto mb-2 opacity-50"></i>
        <div>Kein Response-Body im HAR-Archiv erfasst.</div>
        <div class="text-[10px] opacity-75 mt-1">Der Server lieferte entweder einen leeren Body oder das HAR speicherte nur Header (304 / 204).</div>
      </div>
    `;
  }

  const formatted = formatJsonPreview(entry.response_body_preview);

  return `
    <div class="space-y-3 font-mono text-[11px]">
      <div class="flex items-center justify-between text-xs font-sans">
        <span class="text-[var(--text-muted)]">Vorschau (bis 4000 Zeichen) • MIME: <strong>${escapeHtml(entry.mime_type || 'unbekannt')}</strong></span>
        <button id="btn-copy-response" class="btn btn-secondary btn-sm" data-content="${escapeHtml(entry.response_body_preview)}">
          <i data-lucide="copy" class="w-3.5 h-3.5"></i>
          <span>Response kopieren</span>
        </button>
      </div>
      <pre class="p-3 bg-[var(--bg-subtle)] border border-[var(--border-color)] rounded-lg text-[var(--text-main)] overflow-x-auto text-[11px] leading-relaxed max-h-[380px]">${escapeHtml(formatted)}</pre>
    </div>
  `;
}

/**
 * Renders response Set-Cookie entries and outgoing request cookies.
 */
export function renderInspectorCookies(view, entry) {
  const reqCookies = entry.request_cookies || [];
  const resCookies = entry.response_cookies || [];

  return `
    <div class="space-y-4 font-mono text-[11px]">
      <!-- RESPONSE COOKIES (Set-Cookie) -->
      <div class="border border-[var(--border-color)] rounded-lg p-3 bg-[var(--bg-subtle)] space-y-1.5">
        <div class="text-xs font-bold text-[var(--text-main)] font-sans border-b border-[var(--border-color)] pb-1 mb-2">
          Response Cookies (Set-Cookie) (${resCookies.length})
        </div>
        ${resCookies.length === 0 ? '<div class="text-[var(--text-muted)] text-xs font-sans">Keine Set-Cookie Header in diesem Response.</div>' : resCookies.map(c => `
          <div class="py-1 border-b border-[var(--border-color)] last:border-none">
            <div class="flex items-baseline space-x-2">
              <span class="tone-warning-fg font-bold">${escapeHtml(c.name || '')}:</span>
              <span class="text-[var(--text-main)] select-all break-all">${escapeHtml(c.value || '')}</span>
            </div>
            <div class="text-[10px] text-[var(--text-muted)] mt-0.5 space-x-2 font-sans">
              ${c.domain ? `<span>Domain: ${escapeHtml(c.domain)}</span>` : ''}
              ${c.path ? `<span>Path: ${escapeHtml(c.path)}</span>` : ''}
              ${c.httpOnly ? '<span class="tone-primary-fg">HttpOnly</span>' : ''}
              ${c.secure ? '<span class="tone-success-fg">Secure</span>' : ''}
            </div>
          </div>
        `).join('')}
      </div>

      <!-- REQUEST COOKIES -->
      <div class="border border-[var(--border-color)] rounded-lg p-3 bg-[var(--bg-subtle)] space-y-1.5">
        <div class="text-xs font-bold text-[var(--text-main)] font-sans border-b border-[var(--border-color)] pb-1 mb-2">
          Mitgesendete Request Cookies (${reqCookies.length})
        </div>
        ${reqCookies.length === 0 ? '<div class="text-[var(--text-muted)] text-xs font-sans">Keine Cookies in der Anfrage übermittelt.</div>' : reqCookies.map(c => `
          <div class="flex items-baseline py-1 border-b border-[var(--border-color)] last:border-none">
            <span class="tone-info-fg font-bold w-48 shrink-0 truncate">${escapeHtml(c.name || '')}:</span>
            <span class="text-[var(--text-main)] select-all break-all flex-1">${escapeHtml(c.value || '')}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

/**
 * Renders decoded URL query parameters for the selected request.
 */
export function renderInspectorParams(view, entry) {
  const params = entry.query_params || [];

  return `
    <div class="space-y-3 font-mono text-[11px]">
      <div class="text-xs font-bold text-[var(--text-main)] font-sans">URL Query Parameter (${params.length})</div>
      ${params.length === 0 ? `
        <div class="p-8 text-center text-[var(--text-muted)] text-xs font-sans">
          Keine URL Query-Parameter (?param=value) in dieser Anfrage.
        </div>
      ` : `
        <div class="border border-[var(--border-color)] rounded-lg overflow-hidden bg-[var(--bg-subtle)] divide-y divide-[var(--border-color)]">
          ${params.map(p => `
            <div class="px-3.5 py-2 flex items-baseline space-x-3">
              <span class="tone-primary-fg font-bold w-44 shrink-0 truncate">${escapeHtml(p.name)}:</span>
              <span class="text-[var(--text-main)] select-all break-all flex-1">${escapeHtml(p.value)}</span>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;
}

/**
 * Renders the request timing breakdown (TTFB, download, send, DNS, TCP, TLS).
 */
export function renderInspectorTimings(view, entry) {
  const t = entry.timings || {};
  const wait = Math.max(0, t.wait || 0);
  const send = Math.max(0, t.send || 0);
  const receive = Math.max(0, t.receive || 0);
  const dns = Math.max(0, t.dns || 0);
  const connect = Math.max(0, t.connect || 0);
  const ssl = Math.max(0, t.ssl || 0);
  const total = entry.time_ms || (wait + send + receive + dns + connect);

  return `
    <div class="space-y-4 text-xs font-sans">
      <div class="border border-[var(--border-color)] rounded-lg p-3 bg-[var(--bg-subtle)] space-y-3">
        <div class="font-bold text-[var(--text-main)]">Laufzeit-Aufschlüsselung (Total: ${escapeHtml(total)} ms)</div>

        <div class="space-y-2 font-mono text-[11px]">
          ${renderTimingBarRow({ label: 'Warten auf Server (TTFB / Wait):', durationMs: wait, totalMs: total, barClass: 'tone-primary-solid' })}
          ${renderTimingBarRow({ label: 'Antwort empfangen (Receive / Download):', durationMs: receive, totalMs: total, barClass: 'tone-success-solid' })}
          ${renderTimingBarRow({ label: 'Anfrage senden (Send):', durationMs: send, totalMs: total, barClass: 'tone-warning-solid' })}

          ${dns > 0 ? `
            <div class="flex justify-between text-[var(--text-muted)] pt-1">
              <span>DNS Lookup:</span>
              <span class="text-[var(--text-main)] font-bold">${escapeHtml(dns)} ms</span>
            </div>
          ` : ''}

          ${connect > 0 ? `
            <div class="flex justify-between text-[var(--text-muted)]">
              <span>TCP Connect / Handshake:</span>
              <span class="text-[var(--text-main)] font-bold">${escapeHtml(connect)} ms</span>
            </div>
          ` : ''}

          ${ssl > 0 ? `
            <div class="flex justify-between text-[var(--text-muted)]">
              <span>SSL / TLS Verhandlung:</span>
              <span class="text-[var(--text-main)] font-bold">${escapeHtml(ssl)} ms</span>
            </div>
          ` : ''}
        </div>
      </div>
    </div>
  `;
}
