/**
 * Pure HTML Template für die Recorder-View im Grafana k6 Studio Look & Feel.
 * Verwendet strikt die Design System CSS-Variablen (--bg-app, --text-main, etc.),
 * damit das Layout sowohl im Light- als auch im Dark-Mode fehlerfrei und kontraststark dargestellt wird.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderRecorderViewTemplate({
  startUrl = '',
  captureBrowserEvents = true,
  recordingEngine = 'cdp',
  browsers = [],
  selectedBrowserId = 'chrome',
  browserDiscoveryError = null,
  isRecording = false,
  elapsedTime = '00:00',
  transactions = [],
  events = [],
  requestsCount = 0,
  recordings = [],
  recentUrls = [],
  searchQuery = ''
}) {
  return `
    <div class="h-full w-full flex bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      <!-- HIDDEN INPUT FÜR HAR-IMPORT -->
      <input type="file" id="rec-file-import-har" accept=".har" class="hidden">

      <!-- =================================================================== -->
      <!-- LINKE SPALTE: RECORDINGS SIDEBAR & RECENT URLS (GRAFANA K6 STYLE)  -->
      <!-- =================================================================== -->
      <div class="w-[280px] bg-[var(--bg-sidebar)] border-r border-[var(--border-color)] flex flex-col shrink-0 overflow-hidden">
        
        <!-- SIDEBAR HEADER: RECORDINGS + AKTIONEN -->
        <div class="h-11 px-3.5 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div class="flex items-center gap-2">
            <i data-lucide="video" class="w-4 h-4 tone-warning-fg"></i>
            <span class="text-[11px] font-bold text-[var(--text-main)] tracking-wider">RECORDINGS</span>
          </div>
          <div class="flex items-center gap-1">
            <button id="btn-rec-import-har" class="p-1.5 hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] rounded transition" title="HAR-Aufzeichnung importieren">
              <i data-lucide="upload" class="w-3.5 h-3.5"></i>
            </button>
            <button id="btn-rec-new-recording" class="p-1.5 hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] rounded transition" title="Neue Aufzeichnung">
              <i data-lucide="plus" class="w-4 h-4"></i>
            </button>
          </div>
        </div>

        <!-- SEARCH INPUT -->
        <div class="p-2.5 border-b border-[var(--border-color)] shrink-0">
          <div class="relative">
            <i data-lucide="search" class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input type="text" 
                   id="rec-search-input" 
                   value="${escapeHtml(searchQuery)}" 
                   placeholder="Search recordings..." 
                   class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 pl-8 text-xs placeholder:text-[var(--field-placeholder)] focus:outline-none focus-tone-warning-bd transition">
          </div>
        </div>

        <!-- RECORDINGS LISTE -->
        <div id="rec-recordings-list" class="flex-1 overflow-y-auto p-2 space-y-0.5">
          ${renderRecordingsList(recordings, searchQuery)}
        </div>

        <!-- BOTTOM SECTION: RECENT URLS -->
        <div class="border-t border-[var(--border-color)] bg-[var(--bg-surface)] flex flex-col shrink-0 max-h-[220px]">
          <div class="h-9 px-3.5 flex items-center gap-2 text-[var(--text-muted)] text-[11px] font-bold tracking-wider shrink-0 border-b border-[var(--border-color)]">
            <i data-lucide="history" class="w-3.5 h-3.5 text-[var(--text-muted)]"></i>
            <span>RECENT URLS</span>
          </div>
          <div id="rec-recent-urls-list" class="overflow-y-auto p-2 space-y-0.5 flex-1">
            ${renderRecentUrlsList(recentUrls)}
          </div>
        </div>
      </div>

      <!-- =================================================================== -->
      <!-- RECHTE HAUPTSPALTE: RECORDER VIEW (GRAFANA HERO ODER LIVE SESSION) -->
      <!-- =================================================================== -->
      <div class="flex-1 flex flex-col overflow-hidden bg-[var(--bg-app)]">
        <!-- TOP BREADCRUMB / STATUS HEADER -->
        <div class="h-11 px-6 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 bg-[var(--bg-surface)]">
          <div class="flex items-center gap-2">
            <span class="text-xs font-semibold text-[var(--text-main)]">Recorder</span>
          </div>

          <div class="flex items-center gap-3">
            ${isRecording ? `
              <div class="flex items-center gap-2 px-2.5 py-1 rounded tone-danger-bg border tone-danger-bd tone-danger-fg text-xs font-medium">
                <span class="w-2 h-2 rounded-full tone-danger-solid animate-pulse"></span>
                <span class="font-bold text-[11px]">REC</span>
                <span class="font-mono text-[var(--text-main)] text-[11px] ml-1">⏱️ ${escapeHtml(elapsedTime)}</span>
              </div>
              <button id="btn-recorder-stop-view" class="tone-danger-solid hover-tone-danger-solid text-white font-medium text-xs px-3 py-1.5 rounded flex items-center gap-1.5 transition cursor-pointer shadow-sm">
                <i data-lucide="square" class="w-3.5 h-3.5 fill-white tone-danger-fg"></i>
                <span>Aufnahme beenden & öffnen</span>
              </button>
            ` : `
              <span class="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full tone-success-solid"></span>
                <span>Bereit für Aufzeichnung</span>
              </span>
            `}
          </div>
        </div>

        <!-- MAIN BODY -->
        <div class="flex-1 overflow-y-auto flex flex-col ${isRecording ? 'p-6' : 'p-8 justify-center items-center'}">
          ${isRecording ? renderLiveStreamContent(transactions, events, requestsCount, elapsedTime) : renderHeroForm({
            startUrl,
            recentUrls,
            captureBrowserEvents,
            recordingEngine,
            browsers,
            selectedBrowserId,
            browserDiscoveryError
          })}
        </div>
      </div>
    </div>
  `;
}

/**
 * Rendert die Recordings-Liste in der linken Sidebar.
 */
export function renderRecordingsList(recordings = [], searchQuery = '') {
  let filtered = recordings || [];
  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    filtered = filtered.filter(s => getRecordingListName(s).toLowerCase().includes(q));
  }

  if (filtered.length === 0) {
    return `
      <div class="py-6 px-3 text-center text-[var(--text-muted)] text-xs italic">
        ${searchQuery ? 'Keine Treffer' : 'Keine Aufnahmen vorhanden'}
      </div>
    `;
  }

  return filtered.map(s => {
    const displayName = getRecordingListName(s);
    return `
      <div class="rec-item group flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer text-xs text-[var(--text-main)] transition" 
           data-script-id="${escapeHtml(s.id)}" 
           title="${escapeHtml(displayName)} (Klicken zum Öffnen)">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <i data-lucide="folder" class="w-3.5 h-3.5 tone-warning-fg shrink-0 tone-warning-fill"></i>
          <span class="truncate text-[12px] text-[var(--text-main)] font-mono">${escapeHtml(displayName)}</span>
        </div>
        <button class="rec-btn-edit btn btn-sm btn-secondary opacity-0 group-hover:opacity-100 ml-1 shrink-0"
                data-script-id="${escapeHtml(s.id)}" 
                aria-label="Aufnahme in HAR Studio bearbeiten"
                title="Aufnahme in HAR Studio bearbeiten">
          <i data-lucide="sliders" class="w-3 h-3"></i>
          <span>HAR Studio</span>
        </button>
      </div>
    `;
  }).join('');
}

function getRecordingListName(script) {
  const options = script?.script_options_json || {};
  const uuidLike = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.har)?$/i
    .test(String(value || '').trim());
  const display = options.display_name || script?.display_name || '';
  if (display && !uuidLike(display)) return display.replace(/\.har$/i, '');

  if (options.target_url) {
    try {
      const url = new URL(options.target_url);
      return `${url.hostname}${url.pathname !== '/' ? url.pathname : ''}`;
    } catch (_) {}
  }

  const physicalName = String(script?.name || '').replace(/\.har$/i, '');
  return physicalName && !uuidLike(physicalName) ? physicalName : 'Recording';
}

/**
 * Rendert die RECENT URLS in der linken Sidebar.
 */
export function renderRecentUrlsList(recentUrls = []) {
  if (!recentUrls || recentUrls.length === 0) {
    return `
      <div class="py-3 px-2 text-center text-[var(--text-muted)] text-[11px] italic">
        Noch keine URLs verwendet
      </div>
    `;
  }

  return recentUrls.map(url => `
    <div class="rec-recent-url-item flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer text-xs transition group" 
         data-url="${escapeHtml(url)}" 
         title="${escapeHtml(url)}">
      <i data-lucide="globe" class="w-3.5 h-3.5 tone-info-fg shrink-0"></i>
      <span class="truncate text-[12px] text-[var(--text-main)] font-mono">${escapeHtml(url)}</span>
    </div>
  `).join('');
}

/**
 * Rendert die Chips der zuletzt genutzten Domains unter dem Starting URL Input.
 */
export function renderRecentChips(recentUrls = []) {
  if (!recentUrls || recentUrls.length === 0) return '';

  return recentUrls.slice(0, 8).map(url => `
    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[11px] text-[var(--text-main)] transition shadow-sm font-mono">
      <span class="cursor-pointer rec-chip-url hover-tone-warning-fg transition" data-url="${escapeHtml(url)}" title="URL übernehmen">${escapeHtml(url)}</span>
      <button class="rec-chip-remove text-[var(--text-muted)] hover-tone-danger-fg p-0.5 transition" data-url="${escapeHtml(url)}" title="Aus Verlauf entfernen">
        <i data-lucide="x" class="w-3 h-3"></i>
      </button>
    </span>
  `).join('');
}

/**
 * Rendert das Haupt-Formular im Grafana k6 Studio Stil.
 */
function renderHeroForm({
  startUrl,
  recentUrls,
  captureBrowserEvents,
  recordingEngine = 'cdp',
  browsers,
  selectedBrowserId,
  browserDiscoveryError
}) {
  return `
    <div class="max-w-[580px] w-full space-y-5">
      
      <!-- HERO TITLE & SUBTITLE -->
      <div class="text-center space-y-1.5">
        <h1 class="text-3xl font-bold text-[var(--text-main)] tracking-tight">Record your user flow</h1>
        <p class="text-xs text-[var(--text-muted)]">Once you begin recording, requests will appear in this area</p>
      </div>

      <!-- FEHLERBOX -->
      <div id="recorder-view-error" class="hidden p-3 rounded tone-danger-bg border tone-danger-bd tone-danger-fg text-xs flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <i data-lucide="alert-circle" class="w-4 h-4 shrink-0 tone-danger-fg"></i>
          <span id="recorder-view-error-text" class="break-words font-medium"></span>
        </div>
        <button id="btn-recorder-view-logs" class="text-[11px] px-2 py-0.5 shrink-0 tone-danger-bg-strong hover-tone-danger-bg-strong tone-danger-fg border tone-danger-bd rounded transition">
          Logs öffnen
        </button>
      </div>

      <!-- FORM SECTION: STARTING URL -->
      <div class="space-y-1.5">
        <label class="block text-xs font-semibold text-[var(--text-main)]">Starting URL</label>
        <p class="text-[11px] text-[var(--text-muted)]">Enter the URL of the website or service you want to test</p>
        
        <!-- COMBINED INPUT & START BUTTON -->
        <div class="flex items-stretch rounded-md border border-[var(--field-border)] bg-[var(--field-bg)] focus-within-tone-warning-bd focus-within:ring-1 focus-within-tone-warning-ring transition shadow-sm overflow-hidden">
          <input type="text" 
                 id="view-start-url" 
                 value="${escapeHtml(startUrl)}" 
                 placeholder="e.g. quickpizza.grafana.com" 
                 class="flex-1 bg-transparent px-3.5 py-2.5 text-xs text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] focus:outline-none font-mono">
          <button id="btn-recorder-start-main" class="tone-warning-solid hover-tone-warning-solid active-tone-warning-solid text-white font-semibold text-xs px-4 py-2.5 flex items-center gap-2 shrink-0 transition cursor-pointer shadow-sm">
            <i data-lucide="circle-dot" class="w-3.5 h-3.5 fill-white tone-warning-fg"></i>
            <span>Start recording</span>
          </button>
        </div>

        <!-- RECENT URL CHIPS -->
        <div id="view-recent-chips" class="flex flex-wrap items-center gap-1.5 pt-1 min-h-[28px]">
          ${renderRecentChips(recentUrls)}
        </div>
      </div>

      <!-- FORM SECTION: BROWSER EVENTS -->
      <div class="space-y-1 pt-1">
        <div class="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-main)]">
          <span>Browser Events</span>
          <i data-lucide="info" class="w-3.5 h-3.5 text-[var(--text-muted)]" title="Record user interactions in the browser alongside network requests."></i>
        </div>
        <p class="text-[11px] text-[var(--text-muted)]">Record user interactions in the browser alongside network requests.</p>
        
        <label class="inline-flex items-center gap-2 cursor-pointer text-xs text-[var(--text-main)] pt-1.5">
          <input type="checkbox" 
                 id="view-capture-events" 
                 ${captureBrowserEvents ? 'checked' : ''} 
                 class="w-4 h-4 rounded border-[var(--field-border)] bg-[var(--field-bg)] tone-warning-fg tone-warning-accent cursor-pointer">
          <span>Capture browser events</span>
        </label>
      </div>

      <!-- FORM SECTION: RECORDING ENGINE (CDP VS. PROXY) -->
      <div class="space-y-1.5 pt-1">
        <div class="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-main)]">
          <i data-lucide="cpu" class="w-3.5 h-3.5 tone-warning-fg"></i>
          <span>Recording Engine</span>
        </div>
        <p class="text-[11px] text-[var(--text-muted)]">Wähle die Engine für Netzwerk-Traffic und Timings:</p>

        <div class="grid grid-cols-2 gap-2 pt-0.5">
          <!-- CDP Card -->
          <label class="view-engine-card relative flex items-start gap-2.5 p-3 rounded-md border cursor-pointer transition ${recordingEngine === 'cdp' ? 'tone-warning-bd tone-warning-bg shadow-sm' : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)]'}">
            <input type="radio" name="view-recording-engine" value="cdp" class="mt-0.5 tone-warning-accent cursor-pointer" ${recordingEngine === 'cdp' ? 'checked' : ''}>
            <div class="flex-1 min-w-0">
              <div class="font-semibold text-xs text-[var(--text-main)] flex items-center gap-1.5">
                <span>CDP (Chrome Protocol)</span>
                <span class="text-[9px] px-1.5 py-0.2 rounded tone-success-bg tone-success-fg border tone-success-bd font-medium">Standard</span>
              </div>
              <p class="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                Nativer Browser-Traffic, exakte Timings, HTTP/2/3, kein Proxy-Zertifikat nötig. Identisch zu k6 Studio.
              </p>
            </div>
          </label>

          <!-- Proxy Card -->
          <label class="view-engine-card relative flex items-start gap-2.5 p-3 rounded-md border cursor-pointer transition ${recordingEngine === 'proxy' ? 'tone-warning-bd tone-warning-bg shadow-sm' : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)]'}">
            <input type="radio" name="view-recording-engine" value="proxy" class="mt-0.5 tone-warning-accent cursor-pointer" ${recordingEngine === 'proxy' ? 'checked' : ''}>
            <div class="flex-1 min-w-0">
              <div class="font-semibold text-xs text-[var(--text-main)] flex items-center gap-1.5">
                <span>LuP Proxy (mitmproxy)</span>
                <span class="text-[9px] px-1.5 py-0.2 rounded bg-[var(--bg-hover)] text-[var(--text-muted)] border border-[var(--border-color)] font-medium">Proxy</span>
              </div>
              <p class="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                Klassischer Netzwerk-Proxy für Nicht-Chrome Clients oder externen Traffic.
              </p>
            </div>
          </label>
        </div>
      </div>

      <!-- BROWSER AUSWAHL (KOMPAKT) -->
      <div class="pt-4 border-t border-[var(--border-color)] flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span class="text-[11px] flex items-center gap-1.5">
          <i data-lucide="layout" class="w-3.5 h-3.5 text-[var(--text-muted)]"></i>
          <span>Browser Engine:</span>
        </span>
        <select id="view-browser-select" class="bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] text-xs rounded px-2.5 py-1 focus:outline-none focus-tone-warning-bd cursor-pointer font-sans">
          ${browsers.map(b => `
            <option value="${escapeHtml(b.id)}" ${b.id === selectedBrowserId ? 'selected' : ''}>
              ${escapeHtml(b.name)} ${b.installed ? '🟢' : '⚪'}
            </option>
          `).join('')}
        </select>
      </div>
      ${browserDiscoveryError ? `<p class="compact-muted is-error">${escapeHtml(browserDiscoveryError)}</p>` : ''}

    </div>
  `;
}

/**
 * Rendert die Live-Timeline während einer aktiven Aufnahme.
 */
export function renderLiveStreamContent(transactions, events, requestsCount, elapsedTime) {
  return `
    <div class="space-y-4 font-mono text-xs max-w-3xl w-full mx-auto">
      <div class="p-3.5 rounded tone-success-bg border tone-success-bd tone-success-fg dark-tone-success-fg flex items-center justify-between text-xs">
        <div class="flex items-center gap-2">
          <i data-lucide="check-circle" class="w-4 h-4 tone-success-fg"></i>
          <span class="font-medium">Chromium aktiv verbunden. Führe deine Testschritte im Browser aus.</span>
        </div>
        <div class="flex items-center gap-3 text-[11px] font-normal">
          <span>Requests: <strong class="text-[var(--text-main)]">${requestsCount}</strong></span>
          <span>Transaktionen: <strong class="text-[var(--text-main)]">${transactions.length}</strong></span>
          <span class="badge border tone-success-bd tone-success-fg dark-tone-success-fg">LuP HUD aktiv</span>
        </div>
      </div>

      <div class="space-y-3">
        ${transactions.map((tx, idx) => `
          <div class="border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 rounded-lg space-y-2 shadow-sm">
            <div class="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
              <div class="flex items-center gap-2 font-bold tone-warning-fg text-xs">
                <span>🚩</span>
                <span>Transaktion ${idx + 1}: ${escapeHtml(tx)}</span>
              </div>
              <span class="text-[10px] text-[var(--text-muted)] font-mono">k6 group('${escapeHtml(tx)}')</span>
            </div>

            <!-- EVENTS IN DIESER TRANSAKTION -->
            <div class="space-y-1.5 pl-4 text-[11px]">
              ${renderTransactionEvents(tx, events)}
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderTransactionEvents(txName, events) {
  const matching = (events || []).filter(e => e.payload?.transaction === txName || e.payload?.transaction_name === txName);
  if (matching.length === 0) {
    return `<div class="text-[var(--text-muted)] italic text-[11px]">Warte auf Benutzeraktionen / Requests in dieser Phase...</div>`;
  }

  return matching.map(e => {
    if (e.type === 'assertion_add') {
      return `
        <div class="flex items-center gap-2 tone-success-fg dark-tone-success-fg tone-success-bg p-1 rounded">
          <i data-lucide="check-circle-2" class="w-3.5 h-3.5 shrink-0"></i>
          <span>Check: "${escapeHtml(e.payload?.text || '')}" (${escapeHtml(e.payload?.selector || '')})</span>
        </div>
      `;
    }
    if (e.type === 'dom_click') {
      return `
        <div class="flex items-center gap-2 text-[var(--text-main)]">
          <i data-lucide="mouse-pointer" class="w-3 h-3 tone-warning-fg shrink-0"></i>
          <span>Klick auf &lt;${escapeHtml(e.payload?.tag)}&gt; "${escapeHtml(e.payload?.text || '')}"</span>
          <span class="text-[var(--text-muted)] text-[10px]">${escapeHtml(e.payload?.selector || '')}</span>
        </div>
      `;
    }
    return `
      <div class="text-[var(--text-muted)] text-[10px]">
        Event: ${escapeHtml(e.type)}
      </div>
    `;
  }).join('');
}
