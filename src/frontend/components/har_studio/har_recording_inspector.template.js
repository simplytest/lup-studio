/**
 * har_recording_inspector.template.js
 * Reines HTML-Template für den Recording-Inspector im einheitlichen luprunner Design System.
 * Entspricht strikt: .github/instructions/frontend-css.instructions.md und main.css.
 * Komponenten: .btn, .tab, .badge, .field, .panel
 * Zustände:    .is-active, .is-disabled, .is-success, .is-warning, .is-error
 * Keine Inline-Styles, automatische Dark- & Light-Theme Unterstützung über CSS-Variablen.
 */

export function renderRecordingInspectorTemplate({
  recordingName = 'recording',
  displayName = '',
  tags = [],
  notes = '',
  entries = [],
  allEntries = [],
  events = [],
  groups = [],
  selectedEntry = null,
  activeSubTab = 'requests', // 'requests' | 'browser_events'
  showStaticAssets = false,
  staticAssetsCount = 0,
  mainRequestsCount = 0,
  searchQuery = '',
  reqTab = 'headers', // 'headers' | 'payload' | 'cookies' | 'params'
  resTab = 'headers', // 'headers' | 'content' | 'cookies'
  resContentMode = 'content', // 'content' | 'preview'
  isCreateDropdownOpen = false,
  hasManualEdits = false,
  targetScriptName = ''
}) {
  const safeName = escapeHtml(recordingName);
  const safeSearch = escapeHtml(searchQuery);

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      
      <!-- 1. TOP HEADER: RECORDING TITEL & CREATE TEST DROPDOWN -->
      <div class="h-12 px-5 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3 min-w-0">
          <span class="text-xs font-semibold text-[var(--text-muted)]">Recording</span>
          <div class="h-3.5 w-px bg-[var(--border-color)]"></div>
          <div class="flex items-center space-x-2 min-w-0">
            <span class="text-sm font-bold text-[var(--text-main)] truncate" title="${displayName ? escapeHtml(displayName) : safeName}">${displayName ? escapeHtml(displayName) : safeName}</span>
            <button id="btn-inspector-edit-metadata" class="btn btn-icon btn-sm text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Metadaten & Notizen bearbeiten">
              <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <div class="flex items-center space-x-2 shrink-0">
          <!-- NEW RECORDING -->
          <button id="btn-inspector-new-recording" class="btn btn-secondary btn-sm flex items-center gap-1.5" title="Neue Aufzeichnung starten">
            <i data-lucide="video" class="w-3.5 h-3.5 text-amber-500"></i>
            <span>New recording</span>
          </button>

          <!-- CREATE TEST DROPDOWN BUTTON -->
          <div class="relative inline-block text-left" id="create-test-dropdown-wrap">
            <button id="btn-toggle-create-test" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow" title="Test erstellen">
              <span>Create test</span>
              <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
            </button>

            <!-- DROPDOWN MENÜ -->
            ${isCreateDropdownOpen ? `
              <div id="create-test-menu" class="origin-top-right absolute right-0 mt-1.5 w-64 rounded-md shadow-2xl panel bg-[var(--bg-elevated)] border border-[var(--border-color)] divide-y divide-[var(--border-subtle)] z-50 animate-in fade-in zoom-in-95 duration-100">
                <div class="p-1">
                  <button id="btn-create-http-test" class="w-full text-left px-3 py-2.5 rounded hover:bg-[var(--bg-hover)] transition flex items-start gap-3 group">
                    <div class="p-1.5 rounded bg-indigo-500/10 text-indigo-400 group-hover:bg-indigo-500/20 shrink-0 mt-0.5">
                      <i data-lucide="zap" class="w-4 h-4"></i>
                    </div>
                    <div>
                      <div class="font-bold text-xs text-[var(--text-main)] group-hover:text-indigo-400">HTTP test (k6)</div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">Generate a k6 script from HTTP requests using rules (bis 50k VUs)</div>
                    </div>
                  </button>

                  <button id="btn-create-jmeter-test" class="w-full text-left px-3 py-2.5 rounded hover:bg-[var(--bg-hover)] transition flex items-start gap-3 group">
                    <div class="p-1.5 rounded bg-rose-500/10 text-rose-400 group-hover:bg-rose-500/20 shrink-0 mt-0.5">
                      <i data-lucide="file-code" class="w-4 h-4"></i>
                    </div>
                    <div>
                      <div class="font-bold text-xs text-[var(--text-main)] group-hover:text-rose-400">JMeter test (.jmx)</div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">Apache JMeter Testplan mit Thread-Groups & HTTP-Samplern</div>
                    </div>
                  </button>

                  <button id="btn-create-browser-test" class="w-full text-left px-3 py-2.5 rounded hover:bg-[var(--bg-hover)] transition flex items-start gap-3 group">
                    <div class="p-1.5 rounded bg-amber-500/10 text-amber-500 group-hover:bg-amber-500/20 shrink-0 mt-0.5">
                      <i data-lucide="monitor" class="w-4 h-4"></i>
                    </div>
                    <div>
                      <div class="font-bold text-xs text-[var(--text-main)] group-hover:text-amber-500">Browser test (k6-browser)</div>
                      <div class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">Create a browser test from recorded interactions (k6-browser)</div>
                    </div>
                  </button>
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
      ${hasManualEdits ? `
      <!-- DRIFT / MANUELLE ÄNDERUNGEN BANNER -->
      <div class="bg-amber-500/15 border-b border-amber-500/30 px-5 py-2.5 flex items-center justify-between text-xs text-amber-200 shrink-0">
        <div class="flex items-center gap-2.5 min-w-0 mr-4">
          <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-400 shrink-0"></i>
          <span class="truncate">
            <strong>Manuelle Code-Änderungen erkannt:</strong> Das Zielskript <code class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[11px]">${escapeHtml(targetScriptName)}</code> wurde manuell im Editor angepasst.
          </span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button id="btn-inspector-view-script" class="btn btn-secondary btn-xs text-amber-300 border-amber-500/40 hover:bg-amber-500/20 flex items-center gap-1" title="Im Code-Editor öffnen">
            <i data-lucide="external-link" class="w-3 h-3"></i>
            <span>Im Editor öffnen</span>
          </button>
          <button id="btn-inspector-save-as" class="btn btn-primary btn-xs bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1" title="Als neues Skript speichern unter...">
            <i data-lucide="file-plus" class="w-3 h-3"></i>
            <span>Speichern unter...</span>
          </button>
        </div>
      </div>
      ` : ''}

      <!-- 2. SUB-TABS: REQUESTS (X) | BROWSER EVENTS (Y) -->
      <div class="h-10 px-5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2 h-full py-1">
          <button class="tab ${activeSubTab === 'requests' ? 'is-active' : ''}" data-inspector-subtab="requests">
            <span>Requests</span>
            <span class="badge ${activeSubTab === 'requests' ? 'badge-indigo' : 'badge-slate'} ml-1.5">${allEntries.length}</span>
          </button>

          <button class="tab ${activeSubTab === 'browser_events' ? 'is-active' : ''}" data-inspector-subtab="browser_events">
            <span>Browser events</span>
            <span class="badge ${activeSubTab === 'browser_events' ? 'badge-indigo' : 'badge-slate'} ml-1.5">${events.length}</span>
          </button>
        </div>
      </div>

      <!-- 3. SUBTAB CONTENT -->
      <div class="flex-1 overflow-hidden flex flex-col">
        ${activeSubTab === 'requests' ? renderRequestsView({
          entries,
          allEntries,
          groups,
          selectedEntry,
          showStaticAssets,
          staticAssetsCount,
          mainRequestsCount,
          searchQuery: safeSearch,
          reqTab,
          resTab,
          resContentMode
        }) : renderBrowserEventsView({ events })}
      </div>

    </div>
  `;
}

function renderRequestsView({
  entries,
  allEntries,
  groups,
  selectedEntry,
  showStaticAssets,
  staticAssetsCount,
  mainRequestsCount,
  searchQuery,
  reqTab,
  resTab,
  resContentMode
}) {
  return `
    <div class="flex-1 flex flex-col overflow-hidden">
      <!-- FILTER & SUCHE LEISTE -->
      <div class="h-10 px-5 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0 text-xs">
        <div class="flex items-center space-x-4">
          <span class="text-[var(--text-main)] font-semibold">Requests (${entries.length})</span>
          
          <div class="h-3 w-px bg-[var(--border-color)]"></div>

          <!-- TOGGLE: SHOW STATIC ASSETS -->
          <label class="flex items-center space-x-2 cursor-pointer select-none">
            <input type="checkbox" id="toggle-static-assets" ${showStaticAssets ? 'checked' : ''} class="rounded text-[var(--color-primary)] border-[var(--border-color)] focus:ring-0">
            <span class="text-[var(--text-muted)] hover:text-[var(--text-main)] text-xs">Show static assets (${staticAssetsCount})</span>
          </label>
        </div>

        <!-- SEARCH INPUT -->
        <div class="relative flex items-center">
          <i data-lucide="search" class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none"></i>
          <input type="text" id="inspector-search-input" value="${searchQuery}" placeholder="Search all request data" class="field pl-8 pr-7 py-1 text-xs w-64 focus:w-80">
          ${searchQuery ? `
            <button id="btn-clear-inspector-search" class="btn btn-icon btn-sm absolute right-1 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Suche leeren">
              <i data-lucide="x" class="w-3 h-3"></i>
            </button>
          ` : ''}
        </div>
      </div>

      <!-- SPLIT VIEW: LINKS REQUESTS TABELLE (50%), RECHTS DETAIL INSPEKTOR (50%) -->
      <div class="flex-1 flex w-full overflow-hidden" style="min-height: 0;">
        
        <!-- LINKS: REQUESTS TABELLE (50% BREITE, MIN-W-0) -->
        <div class="w-1/2 min-w-0 border-r border-[var(--border-color)] flex flex-col overflow-hidden bg-[var(--bg-app)]">
          <!-- TABELLEN HEADER -->
          <div class="h-8 px-4 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center gap-2 text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase select-none shrink-0">
            <div class="w-14 shrink-0">METHOD</div>
            <div class="w-14 shrink-0">STATUS</div>
            <div class="w-16 shrink-0">TYPE</div>
            <div class="w-36 min-w-0 flex-1 truncate">HOST</div>
            <div class="w-36 min-w-0 flex-1 truncate">PATH</div>
          </div>

          <!-- TABELLEN INHALT NACH GRUPPEN -->
          <div class="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[11px]" id="inspector-requests-list">
            ${renderGroupedRequestsTable(entries, selectedEntry)}
          </div>
        </div>

        <!-- RECHTS: MASTER-DETAIL INSPEKTOR (50% BREITE, MIN-W-0) -->
        <div class="w-1/2 min-w-0 flex flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-main)]">
          ${selectedEntry ? renderSplitInspectorDetail({
            entry: selectedEntry,
            reqTab,
            resTab,
            resContentMode
          }) : `
            <div class="h-full flex flex-col items-center justify-center p-8 text-center text-[var(--text-muted)]">
              <i data-lucide="mouse-pointer-click" class="w-8 h-8 mb-2 opacity-50"></i>
              <div class="text-xs">Klicke auf einen Request in der Liste links, um Details anzuzeigen.</div>
            </div>
          `}
        </div>

      </div>
    </div>
  `;
}

function renderGroupedRequestsTable(entries, selectedEntry) {
  if (entries.length === 0) {
    return `
      <div class="p-8 text-center text-[var(--text-muted)] text-xs">
        Keine Requests für die aktuellen Filterkriterien gefunden.
      </div>
    `;
  }

  // Gruppierung nach Transaktionsnamen
  const groupsMap = new Map();
  entries.forEach(e => {
    const groupName = e.group_name || e.transaction || 'Default group';
    if (!groupsMap.has(groupName)) {
      groupsMap.set(groupName, []);
    }
    groupsMap.get(groupName).push(e);
  });

  let html = '';
  for (const [groupName, groupEntries] of groupsMap.entries()) {
    html += `
      <div class="group-section">
        <div class="px-4 py-1.5 bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] flex items-center space-x-2 text-xs font-semibold text-[var(--text-main)]">
          <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-[var(--text-muted)]"></i>
          <span>${escapeHtml(groupName)} (${groupEntries.length})</span>
        </div>

        <div class="divide-y divide-[var(--border-subtle)]">
          ${groupEntries.map(e => {
            const isSelected = selectedEntry && selectedEntry.id === e.id;
            const methodBadge = getMethodBadgeClass(e.method);
            const statusBadge = getStatusBadgeClass(e.status);
            const typeLabel = e.category || 'fetch';

            let host = '';
            let path = e.path || '/';
            try {
              const u = new URL(e.url);
              host = u.hostname;
              path = u.pathname + (u.search || '');
            } catch (_) {
              host = e.domain || '';
            }

            return `
              <div class="req-row-item px-4 py-2 flex items-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer transition select-text border-b border-[var(--border-subtle)] ${isSelected ? 'bg-[var(--bg-hover)] border-l-2 border-[var(--color-primary)] font-semibold' : ''}" data-entry-id="${e.id}">
                <!-- METHOD -->
                <div class="w-14 shrink-0"><span class="badge ${methodBadge} w-12 justify-center">${e.method}</span></div>
                <!-- STATUS -->
                <div class="w-14 shrink-0"><span class="badge ${statusBadge}">${e.status || '-'}</span></div>
                <!-- TYPE -->
                <div class="w-16 shrink-0 text-[var(--text-muted)] text-[10px] truncate">${typeLabel}</div>
                <!-- HOST -->
                <div class="w-36 min-w-0 flex-1 text-[var(--text-main)] font-medium truncate" title="${escapeHtml(host)}">${escapeHtml(host)}</div>
                <!-- PATH -->
                <div class="w-36 min-w-0 flex-1 text-[var(--text-muted)] truncate flex items-center gap-1.5" title="${escapeHtml(path)}">
                  <span class="truncate">${escapeHtml(path)}</span>
                  ${(e.note || e.comment) ? `<span class="badge badge-amber text-[9px] shrink-0 px-1 py-0.5" title="${escapeHtml(e.note || e.comment)}">💬 Notiz</span>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }
  return html;
}

function renderSplitInspectorDetail({
  entry,
  reqTab,
  resTab,
  resContentMode
}) {
  return `
    <div class="h-full flex flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-main)]">
      ${(entry.note || entry.comment) ? `
        <div class="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 flex items-center space-x-2 text-xs text-amber-300">
          <i data-lucide="message-square" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
          <span class="font-bold text-amber-400">Notiz:</span>
          <span class="italic font-mono">${escapeHtml(entry.note || entry.comment)}</span>
        </div>
      ` : ''}
      <!-- OBERER TEIL: REQUEST INSPEKTOR -->
      <div class="flex-1 flex flex-col border-b border-[var(--border-color)] overflow-hidden">
        <!-- HEADER REQUEST -->
        <div class="px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-3">
            <span class="text-xs font-bold text-[var(--text-main)]">Request</span>
            <div class="flex items-center space-x-1">
              <button class="tab ${reqTab === 'headers' ? 'is-active' : ''}" data-inspector-tab="req-headers">Headers</button>
              <button class="tab ${reqTab === 'payload' ? 'is-active' : ''}" data-inspector-tab="req-payload">Payload</button>
              <button class="tab ${reqTab === 'cookies' ? 'is-active' : ''}" data-inspector-tab="req-cookies">Cookies</button>
              <button class="tab ${reqTab === 'params' ? 'is-active' : ''}" data-inspector-tab="req-params">Query parameters</button>
            </div>
          </div>
          <button id="btn-copy-inspector-url" data-url="${escapeHtml(entry.url)}" class="btn btn-icon btn-sm" title="URL kopieren">
            <i data-lucide="copy" class="w-3.5 h-3.5"></i>
          </button>
        </div>

        <!-- BODY REQUEST -->
        <div class="flex-1 overflow-y-auto p-4 font-mono text-[11px] select-text bg-[var(--bg-app)]">
          ${renderReqTabContent(entry, reqTab)}
        </div>
      </div>

      <!-- UNTERER TEIL: RESPONSE INSPEKTOR -->
      <div class="flex-1 flex flex-col overflow-hidden">
        <!-- HEADER RESPONSE -->
        <div class="px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-3">
            <span class="text-xs font-bold text-[var(--text-main)]">Response</span>
            <div class="flex items-center space-x-1">
              <button class="tab ${resTab === 'headers' ? 'is-active' : ''}" data-inspector-tab="res-headers">Headers</button>
              <button class="tab ${resTab === 'content' ? 'is-active' : ''}" data-inspector-tab="res-content">Content</button>
              <button class="tab ${resTab === 'cookies' ? 'is-active' : ''}" data-inspector-tab="res-cookies">Cookies</button>
            </div>
          </div>

          ${resTab === 'content' ? `
            <div class="flex items-center space-x-1">
              <button class="tab ${resContentMode === 'content' ? 'is-active' : ''}" data-content-mode="content">Content</button>
              <button class="tab ${resContentMode === 'preview' ? 'is-active' : ''}" data-content-mode="preview">Preview</button>
            </div>
          ` : ''}
        </div>

        <!-- BODY RESPONSE -->
        <div class="flex-1 overflow-y-auto p-4 font-mono text-[11px] select-text bg-[var(--bg-app)]">
          ${renderResTabContent(entry, resTab, resContentMode)}
        </div>
      </div>
    </div>
  `;
}

function renderReqTabContent(entry, tab) {
  if (tab === 'payload') {
    const postData = entry.post_data || '';
    if (!postData) return `<div class="text-[var(--text-muted)] italic">Kein Request-Payload vorhanden.</div>`;
    let formatted = postData;
    try {
      formatted = JSON.stringify(JSON.parse(postData), null, 2);
    } catch (_) {}
    return `<pre class="text-[var(--color-success-fg)] bg-[var(--bg-surface)] p-3 rounded border border-[var(--border-color)] leading-relaxed font-mono whitespace-pre-wrap">${escapeHtml(formatted)}</pre>`;
  }

  if (tab === 'cookies') {
    const cookies = entry.request_cookies || [];
    if (cookies.length === 0) return `<div class="text-[var(--text-muted)] italic">Keine Request Cookies gesendet.</div>`;
    return `
      <div class="space-y-1">
        ${cookies.map(c => `
          <div class="flex items-start gap-2 py-0.5 border-b border-[var(--border-subtle)]">
            <span class="text-indigo-400 font-bold shrink-0">${escapeHtml(c.name)}:</span>
            <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(c.value)}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  if (tab === 'params') {
    const params = entry.query_params || [];
    if (params.length === 0) return `<div class="text-[var(--text-muted)] italic">Keine Query-Parameter vorhanden.</div>`;
    return `
      <div class="space-y-1">
        ${params.map(p => `
          <div class="flex items-start gap-2 py-0.5 border-b border-[var(--border-subtle)]">
            <span class="text-amber-500 font-bold shrink-0">${escapeHtml(p.name)}:</span>
            <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(p.value)}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  // General & Headers (Default)
  const headers = entry.request_headers || [];
  return `
    <div class="space-y-3">
      <div class="panel p-3 space-y-1.5 text-xs">
        <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">General</div>
        <div class="flex items-baseline gap-2">
          <span class="text-[var(--text-muted)] w-28 shrink-0">Request URL:</span>
          <span class="text-[var(--text-main)] select-all break-all font-mono">${escapeHtml(entry.url)}</span>
        </div>
        <div class="flex items-baseline gap-2">
          <span class="text-[var(--text-muted)] w-28 shrink-0">Request method:</span>
          <span class="text-[var(--text-main)] font-bold">${escapeHtml(entry.method)}</span>
        </div>
      </div>

      <div class="space-y-1">
        <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Headers (${headers.length})</div>
        ${headers.map(h => `
          <div class="flex items-start gap-2 py-0.5 border-b border-[var(--border-subtle)]">
            <span class="text-[var(--text-muted)] font-medium shrink-0 min-w-[140px]">${escapeHtml(h.name)}:</span>
            <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(h.value)}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderResTabContent(entry, tab, mode) {
  if (tab === 'content') {
    const resText = entry.response_body || entry.response_body_preview || entry.res_preview || '';
    if (!resText) return `<div class="text-[var(--text-muted)] italic">Kein Response Body verfügbar.</div>`;

    if (mode === 'preview') {
      const mime = (entry.mime_type || '').toLowerCase();
      if (mime.includes('html')) {
        let previewHtml = resText;
        try {
          const parsed = new URL(entry.url);
          const baseTag = `<base href="${parsed.origin}/">`;
          // Skripte für die statische Vorschau entfernen (verhindert Ausführung & 404-Fehler lokaler Assets)
          previewHtml = previewHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
          if (previewHtml.includes('<head>')) {
            previewHtml = previewHtml.replace('<head>', `<head>${baseTag}`);
          } else if (previewHtml.includes('<html>')) {
            previewHtml = previewHtml.replace('<html>', `<html><head>${baseTag}</head>`);
          } else {
            previewHtml = `${baseTag}${previewHtml}`;
          }
        } catch (_) {}

        return `
          <div class="w-full h-96 border border-[var(--border-color)] rounded overflow-hidden bg-white">
            <iframe sandbox="" srcdoc="${escapeHtml(previewHtml)}" class="w-full h-full border-none"></iframe>
          </div>
        `;
      }
      if (mime.includes('image')) {
        return `
          <div class="flex items-center justify-center p-4 bg-[var(--bg-surface)] rounded border border-[var(--border-color)]">
            <img src="${escapeHtml(entry.url)}" alt="Preview" class="max-w-full max-h-80 object-contain rounded">
          </div>
        `;
      }
    }

    let formatted = resText;
    try {
      formatted = JSON.stringify(JSON.parse(resText), null, 2);
    } catch (_) {}
    return `<pre class="text-[var(--text-main)] bg-[var(--bg-surface)] p-3 rounded border border-[var(--border-color)] leading-relaxed font-mono whitespace-pre-wrap">${escapeHtml(formatted)}</pre>`;
  }

  if (tab === 'cookies') {
    const cookies = entry.response_cookies || [];
    if (cookies.length === 0) return `<div class="text-[var(--text-muted)] italic">Keine Response Cookies gesetzt.</div>`;
    return `
      <div class="space-y-1">
        ${cookies.map(c => `
          <div class="flex items-start gap-2 py-0.5 border-b border-[var(--border-subtle)]">
            <span class="text-[var(--color-success-fg)] font-bold shrink-0">${escapeHtml(c.name)}:</span>
            <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(c.value)}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  // General & Response Headers (Default)
  const headers = entry.response_headers || [];
  return `
    <div class="space-y-3">
      <div class="panel p-3 space-y-1.5 text-xs">
        <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">General</div>
        <div class="flex items-baseline gap-2">
          <span class="text-[var(--text-muted)] w-28 shrink-0">Status code:</span>
          <span class="text-[var(--text-main)] font-bold">${entry.status || 0}</span>
        </div>
        <div class="flex items-baseline gap-2">
          <span class="text-[var(--text-muted)] w-28 shrink-0">Duration:</span>
          <span class="text-[var(--text-main)]">${entry.time_ms || 0} ms</span>
        </div>
        <div class="flex items-baseline gap-2">
          <span class="text-[var(--text-muted)] w-28 shrink-0">Size:</span>
          <span class="text-[var(--text-main)]">${Math.round((entry.size_bytes || 0) / 1024)} KB</span>
        </div>
      </div>

      <div class="space-y-1">
        <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Headers (${headers.length})</div>
        ${headers.map(h => `
          <div class="flex items-start gap-2 py-0.5 border-b border-[var(--border-subtle)]">
            <span class="text-[var(--text-muted)] font-medium shrink-0 min-w-[140px]">${escapeHtml(h.name)}:</span>
            <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(h.value)}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderBrowserEventsView({ events }) {
  const cleanEvents = (events || []).filter(e => !['hud_mounted', 'stop_recording', 'recording_pause', 'recording_resume'].includes(e.type));
  if (cleanEvents.length === 0) {
    return `
      <div class="h-full flex flex-col items-center justify-center p-8 text-center text-[var(--text-muted)]">
        <i data-lucide="radio" class="w-8 h-8 mb-2 opacity-40"></i>
        <div class="text-xs">Keine Browser-Events aufgezeichnet.</div>
        <div class="text-[11px] mt-1 opacity-70">Aktiviere beim Aufnehmen „Browser-Events aufzeichnen“, um Klicks und Interaktionen zu erfassen.</div>
      </div>
    `;
  }

  return `
    <div class="flex-1 overflow-y-auto p-5 font-sans bg-[var(--bg-app)]">
      <div class="max-w-4xl mx-auto space-y-3 font-mono text-xs">
        <div class="flex items-center justify-between pb-2 border-b border-[var(--border-color)] text-[var(--text-muted)] text-[11px]">
          <span>Aufgezeichnete Benutzeraktionen (${cleanEvents.length})</span>
          <span class="badge badge-emerald font-semibold">100% Interaktions-Treue</span>
        </div>

        <div class="space-y-2">
          ${cleanEvents.map((ev, idx) => {
            const p = ev.payload || {};
            const txName = p.transaction || p.transaction_name || '';

            if (ev.type === 'navigation') {
              return `
                <div class="panel p-3 flex items-center justify-between">
                  <div class="flex items-center space-x-3">
                    <div class="w-7 h-7 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shrink-0">
                      <i data-lucide="globe" class="w-3.5 h-3.5"></i>
                    </div>
                    <div>
                      <div class="text-[var(--text-main)] font-bold select-all">Navigated to <strong class="text-indigo-400 font-mono">${escapeHtml(p.url)}</strong></div>
                      ${txName ? `<div class="text-[10px] text-[var(--text-muted)] mt-0.5">Gruppe: ${escapeHtml(txName)}</div>` : ''}
                    </div>
                  </div>
                  <span class="badge badge-slate text-[10px]">#${idx + 1}</span>
                </div>
              `;
            }

            if (ev.type === 'dom_click') {
              return `
                <div class="panel p-3 flex items-center justify-between">
                  <div class="flex items-center space-x-3">
                    <div class="w-7 h-7 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
                      <i data-lucide="mouse-pointer" class="w-3.5 h-3.5"></i>
                    </div>
                    <div>
                      <div class="flex items-center space-x-2">
                        <span class="badge badge-amber text-[10px]">Clicked</span>
                        <span class="text-[var(--text-muted)]">on element</span>
                        <span class="px-1.5 py-0.2 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] font-mono text-[10px]">&lt;${escapeHtml(p.tag || 'button')}&gt; "${escapeHtml(p.text || '')}"</span>
                      </div>
                      <div class="text-[10px] text-[var(--text-muted)] mt-1 select-all font-mono">${escapeHtml(p.selector || '')}</div>
                    </div>
                  </div>
                  <span class="badge badge-slate text-[10px]">#${idx + 1}</span>
                </div>
              `;
            }

            if (ev.type === 'dom_input') {
              return `
                <div class="panel p-3 flex items-center justify-between">
                  <div class="flex items-center space-x-3">
                    <div class="w-7 h-7 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-500 flex items-center justify-center shrink-0">
                      <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                    </div>
                    <div>
                      <div class="flex items-center space-x-2">
                        <span class="badge badge-indigo text-[10px]">Input</span>
                        <span class="text-[var(--text-muted)]">filled value</span>
                        <span class="px-1.5 py-0.2 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] font-mono text-[10px]">"${p.isPassword ? '••••••••' : escapeHtml(p.value || '')}"</span>
                      </div>
                      <div class="text-[10px] text-[var(--text-muted)] mt-1 select-all font-mono">${escapeHtml(p.selector || '')}</div>
                    </div>
                  </div>
                  <span class="badge badge-slate text-[10px]">#${idx + 1}</span>
                </div>
              `;
            }

            if (ev.type === 'assertion_add') {
              return `
                <div class="panel p-3 border-emerald-500/30 flex items-center justify-between">
                  <div class="flex items-center space-x-3">
                    <div class="w-7 h-7 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 flex items-center justify-center shrink-0">
                      <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
                    </div>
                    <div>
                      <div class="flex items-center space-x-2">
                        <span class="badge badge-emerald text-[10px]">Check</span>
                        <span class="text-[var(--text-muted)]">verifies text contains</span>
                        <span class="px-1.5 py-0.2 rounded bg-[var(--bg-elevated)] text-[var(--color-success-fg)] font-mono text-[10px]">"${escapeHtml(p.text || '')}"</span>
                      </div>
                      <div class="text-[10px] text-[var(--text-muted)] mt-1 select-all font-mono">${escapeHtml(p.selector || '')}</div>
                    </div>
                  </div>
                  <span class="badge badge-slate text-[10px]">#${idx + 1}</span>
                </div>
              `;
            }

            if (ev.type === 'note_add') {
              return `
                <div class="panel p-3 border-amber-500/30 flex items-center justify-between bg-amber-500/5">
                  <div class="flex items-center space-x-3">
                    <div class="w-7 h-7 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
                      <i data-lucide="message-square" class="w-3.5 h-3.5"></i>
                    </div>
                    <div>
                      <div class="flex items-center space-x-2">
                        <span class="badge badge-amber text-[10px]">Notiz / Kommentar</span>
                        <span class="text-amber-200 font-mono text-[11px] font-medium">"${escapeHtml(p.note || '')}"</span>
                      </div>
                      ${txName ? `<div class="text-[10px] text-[var(--text-muted)] mt-0.5">Gruppe: ${escapeHtml(txName)}</div>` : ''}
                    </div>
                  </div>
                  <span class="badge badge-amber text-[10px]">#${idx + 1}</span>
                </div>
              `;
            }

            if (ev.type === 'recording_pause') {
              return `
                <div class="panel p-2.5 border-amber-500/20 flex items-center justify-between text-amber-400 text-xs">
                  <div class="flex items-center space-x-2">
                    <i data-lucide="pause-circle" class="w-3.5 h-3.5"></i>
                    <span class="font-medium">Aufzeichnung pausiert</span>
                  </div>
                  <span class="badge badge-slate text-[10px]">#${idx + 1}</span>
                </div>
              `;
            }

            if (ev.type === 'recording_resume') {
              return `
                <div class="panel p-2.5 border-emerald-500/20 flex items-center justify-between text-emerald-400 text-xs">
                  <div class="flex items-center space-x-2">
                    <i data-lucide="play-circle" class="w-3.5 h-3.5"></i>
                    <span class="font-medium">Aufzeichnung fortgesetzt</span>
                  </div>
                  <span class="badge badge-slate text-[10px]">#${idx + 1}</span>
                </div>
              `;
            }

            return `
              <div class="panel p-2.5 text-[var(--text-muted)] text-[11px]">
                Event: ${escapeHtml(ev.type)} (${JSON.stringify(p)})
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

function getMethodBadgeClass(method) {
  switch ((method || '').toUpperCase()) {
    case 'GET': return 'badge-emerald';
    case 'POST': return 'badge-amber';
    case 'PUT': return 'badge-indigo';
    case 'DELETE': return 'badge-rose';
    case 'PATCH': return 'badge-indigo';
    default: return 'badge-slate';
  }
}

function getStatusBadgeClass(status) {
  const s = parseInt(status, 10);
  if (s >= 200 && s < 300) return 'badge-emerald';
  if (s >= 300 && s < 400) return 'badge-indigo';
  if (s >= 400 && s < 500) return 'badge-amber';
  if (s >= 500) return 'badge-rose';
  return 'badge-slate';
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
