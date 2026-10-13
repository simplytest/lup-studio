/**
 * Pure HTML Template für die Recorder-View im Grafana k6 Studio Look & Feel.
 * Trennung nach Clean-Code-Standard: Reines HTML-Template ohne Business-Logik / DOM-Zugriffe.
 */

export function renderRecorderViewTemplate({
  startUrl = '',
  captureBrowserEvents = true,
  browsers = [],
  selectedBrowserId = 'chrome',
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
    <div class="h-full w-full flex bg-[#111217] text-slate-200 select-none overflow-hidden font-sans">
      <!-- HIDDEN INPUT FÜR HAR-IMPORT -->
      <input type="file" id="rec-file-import-har" accept=".har" class="hidden">

      <!-- =================================================================== -->
      <!-- LINKE SPALTE: RECORDINGS SIDEBAR & RECENT URLS (GRAFANA K6 STYLE)  -->
      <!-- =================================================================== -->
      <div class="w-[280px] bg-[#16171d] border-r border-[#262833] flex flex-col shrink-0 overflow-hidden">
        
        <!-- SIDEBAR HEADER: RECORDINGS + AKTIONEN -->
        <div class="h-11 px-3.5 border-b border-[#262833] flex items-center justify-between shrink-0">
          <div class="flex items-center gap-2">
            <i data-lucide="video" class="w-4 h-4 text-orange-400"></i>
            <span class="text-[11px] font-bold text-slate-300 tracking-wider">RECORDINGS</span>
          </div>
          <div class="flex items-center gap-1">
            <button id="btn-rec-import-har" class="p-1.5 hover:bg-[#20222b] text-slate-400 hover:text-slate-200 rounded transition" title="HAR-Aufzeichnung importieren">
              <i data-lucide="upload" class="w-3.5 h-3.5"></i>
            </button>
            <button id="btn-rec-new-recording" class="p-1.5 hover:bg-[#20222b] text-slate-400 hover:text-slate-200 rounded transition" title="Neue Aufzeichnung">
              <i data-lucide="plus" class="w-4 h-4"></i>
            </button>
          </div>
        </div>

        <!-- SEARCH INPUT -->
        <div class="p-2.5 border-b border-[#262833]/60 shrink-0">
          <div class="relative">
            <i data-lucide="search" class="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input type="text" 
                   id="rec-search-input" 
                   value="${escapeHtml(searchQuery)}" 
                   placeholder="Search recordings..." 
                   class="w-full bg-[#1e2029] border border-[#2b2d38] rounded px-2.5 py-1.5 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-orange-500/70 transition">
          </div>
        </div>

        <!-- RECORDINGS LISTE -->
        <div id="rec-recordings-list" class="flex-1 overflow-y-auto p-2 space-y-0.5">
          ${renderRecordingsList(recordings, searchQuery)}
        </div>

        <!-- BOTTOM SECTION: RECENT URLS -->
        <div class="border-t border-[#262833] bg-[#14151a] flex flex-col shrink-0 max-h-[220px]">
          <div class="h-9 px-3.5 flex items-center gap-2 text-slate-400 text-[11px] font-bold tracking-wider shrink-0 border-b border-[#262833]/40">
            <i data-lucide="history" class="w-3.5 h-3.5 text-slate-400"></i>
            <span>RECENT URLS</span>
          </div>
          <div id="rec-recent-urls-list" class="overflow-y-auto p-2 space-y-0.5 flex-1">
            ${renderRecentUrlsList(recentUrls)}
          </div>
        </div>
      </div>

      <!-- =================================================================== -->
      <!-- RECHTE HAUPTSPÄTE: RECORDER VIEW (GRAFANA HERO ODER LIVE SESSION)  -->
      <!-- =================================================================== -->
      <div class="flex-1 flex flex-col overflow-hidden bg-[#111217]">
        <!-- TOP BREADCRUMB / STATUS HEADER -->
        <div class="h-11 px-6 border-b border-[#262833] flex items-center justify-between shrink-0 bg-[#16171d]/60">
          <div class="flex items-center gap-2">
            <span class="text-xs font-semibold text-slate-200">Recorder</span>
          </div>

          <div class="flex items-center gap-3">
            ${isRecording ? `
              <div class="flex items-center gap-2 px-2.5 py-1 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                <span class="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
                <span class="font-bold text-[11px]">REC</span>
                <span class="font-mono text-slate-300 text-[11px] ml-1">⏱️ ${escapeHtml(elapsedTime)}</span>
              </div>
              <button id="btn-recorder-stop-view" class="bg-rose-600 hover:bg-rose-700 text-white font-medium text-xs px-3 py-1.5 rounded flex items-center gap-1.5 transition cursor-pointer shadow-sm">
                <i data-lucide="square" class="w-3.5 h-3.5 fill-white text-rose-600"></i>
                <span>Aufnahme beenden & öffnen</span>
              </button>
            ` : `
              <span class="text-[11px] text-slate-500 flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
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
            browsers,
            selectedBrowserId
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
    filtered = filtered.filter(s => (s.name || '').toLowerCase().includes(q));
  }

  if (filtered.length === 0) {
    return `
      <div class="py-6 px-3 text-center text-slate-500 text-xs italic">
        ${searchQuery ? 'Keine Treffer' : 'Keine Aufnahmen vorhanden'}
      </div>
    `;
  }

  return filtered.map(s => {
    const displayName = (s.name || '').replace(/\.har$/i, '');
    return `
      <div class="rec-item group flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-[#20222b] cursor-pointer text-xs text-slate-300 transition" 
           data-script-id="${escapeHtml(s.id)}" 
           data-script-name="${escapeHtml(s.name)}" 
           title="${escapeHtml(s.name)} (Klicken zum Öffnen)">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <i data-lucide="folder" class="w-3.5 h-3.5 text-orange-400 shrink-0 fill-orange-400/20"></i>
          <span class="truncate text-[12px] text-slate-200 group-hover:text-white font-mono">${escapeHtml(displayName)}</span>
        </div>
        <button class="rec-btn-rename opacity-0 group-hover:opacity-100 p-1 hover:text-white text-slate-400 hover:bg-[#2c2f3d] rounded transition ml-1 shrink-0" 
                data-script-id="${escapeHtml(s.id)}" 
                data-script-name="${escapeHtml(s.name)}" 
                title="Aufnahme umbenennen">
          <i data-lucide="edit-2" class="w-3 h-3"></i>
        </button>
      </div>
    `;
  }).join('');
}

/**
 * Rendert die RECENT URLS in der linken Sidebar.
 */
export function renderRecentUrlsList(recentUrls = []) {
  if (!recentUrls || recentUrls.length === 0) {
    return `
      <div class="py-3 px-2 text-center text-slate-500 text-[11px] italic">
        Noch keine URLs verwendet
      </div>
    `;
  }

  return recentUrls.map(url => `
    <div class="rec-recent-url-item flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-[#20222b] cursor-pointer text-xs text-slate-300 transition group" 
         data-url="${escapeHtml(url)}" 
         title="${escapeHtml(url)}">
      <i data-lucide="globe" class="w-3.5 h-3.5 text-sky-400 shrink-0"></i>
      <span class="truncate text-[12px] text-slate-300 group-hover:text-white font-mono">${escapeHtml(url)}</span>
    </div>
  `).join('');
}

/**
 * Rendert die Chips der zuletzt genutzten Domains unter dem Starting URL Input.
 */
export function renderRecentChips(recentUrls = []) {
  if (!recentUrls || recentUrls.length === 0) return '';

  return recentUrls.slice(0, 8).map(url => `
    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1e2029] hover:bg-[#272935] border border-[#2e313d] text-[11px] text-slate-300 transition shadow-sm font-mono">
      <span class="cursor-pointer rec-chip-url hover:text-white" data-url="${escapeHtml(url)}" title="URL übernehmen">${escapeHtml(url)}</span>
      <button class="rec-chip-remove text-slate-400 hover:text-rose-400 p-0.5 transition" data-url="${escapeHtml(url)}" title="Aus Verlauf entfernen">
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
  browsers,
  selectedBrowserId
}) {
  return `
    <div class="max-w-[580px] w-full space-y-6">
      
      <!-- HERO TITLE & SUBTITLE -->
      <div class="text-center space-y-1.5">
        <h1 class="text-3xl font-semibold text-slate-100 tracking-tight">Record your user flow</h1>
        <p class="text-xs text-slate-400">Once you begin recording, requests will appear in this area</p>
      </div>

      <!-- FEHLERBOX -->
      <div id="recorder-view-error" class="hidden p-3 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <i data-lucide="alert-circle" class="w-4 h-4 shrink-0 text-rose-400"></i>
          <span id="recorder-view-error-text" class="break-words"></span>
        </div>
        <button id="btn-recorder-view-logs" class="text-[11px] px-2 py-0.5 shrink-0 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 rounded transition">
          Logs öffnen
        </button>
      </div>

      <!-- FORM SECTION: STARTING URL -->
      <div class="space-y-1.5">
        <label class="block text-xs font-semibold text-slate-200">Starting URL</label>
        <p class="text-[11px] text-slate-400">Enter the URL of the website or service you want to test</p>
        
        <!-- COMBINED INPUT & START BUTTON -->
        <div class="flex items-stretch rounded border border-[#2e313d] bg-[#16171d] focus-within:border-orange-500 transition shadow-sm overflow-hidden">
          <input type="text" 
                 id="view-start-url" 
                 value="${escapeHtml(startUrl)}" 
                 placeholder="e.g. quickpizza.grafana.com" 
                 class="flex-1 bg-transparent px-3.5 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none font-mono">
          <button id="btn-recorder-start-main" class="bg-orange-500 hover:bg-orange-600 text-white font-medium text-xs px-4 py-2.5 flex items-center gap-2 shrink-0 transition cursor-pointer shadow-sm">
            <i data-lucide="circle-dot" class="w-3.5 h-3.5 fill-white text-orange-500"></i>
            <span>Start recording</span>
          </button>
        </div>

        <!-- RECENT URL CHIPS -->
        <div id="view-recent-chips" class="flex flex-wrap items-center gap-1.5 pt-1">
          ${renderRecentChips(recentUrls)}
        </div>
      </div>

      <!-- FORM SECTION: BROWSER EVENTS -->
      <div class="space-y-1 pt-1">
        <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <span>Browser Events</span>
          <i data-lucide="info" class="w-3.5 h-3.5 text-slate-400" title="Record user interactions in the browser alongside network requests."></i>
        </div>
        <p class="text-[11px] text-slate-400">Record user interactions in the browser alongside network requests.</p>
        
        <label class="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-200 pt-1.5">
          <input type="checkbox" 
                 id="view-capture-events" 
                 ${captureBrowserEvents ? 'checked' : ''} 
                 class="w-4 h-4 rounded border-[#3f4252] bg-[#16171d] text-orange-500 accent-orange-500 cursor-pointer">
          <span>Capture browser events</span>
        </label>
      </div>

      <!-- BROWSER AUSWAHL (KOMPAKT) -->
      <div class="pt-4 border-t border-[#262833] flex items-center justify-between text-xs text-slate-400">
        <span class="text-[11px] flex items-center gap-1.5">
          <i data-lucide="layout" class="w-3.5 h-3.5 text-slate-500"></i>
          <span>Browser Engine:</span>
        </span>
        <select id="view-browser-select" class="bg-[#1b1d24] border border-[#2b2d38] text-slate-300 text-xs rounded px-2.5 py-1 focus:outline-none focus:border-orange-500/60 cursor-pointer font-sans">
          ${browsers.map(b => `
            <option value="${escapeHtml(b.id)}" ${b.id === selectedBrowserId ? 'selected' : ''}>
              ${escapeHtml(b.name)} ${b.installed ? '🟢' : '⚪'}
            </option>
          `).join('')}
        </select>
      </div>

    </div>
  `;
}

/**
 * Rendert die Live-Timeline während einer aktiven Aufnahme.
 */
export function renderLiveStreamContent(transactions, events, requestsCount, elapsedTime) {
  return `
    <div class="space-y-4 font-mono text-xs max-w-3xl w-full mx-auto">
      <div class="p-3.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 flex items-center justify-between text-xs">
        <div class="flex items-center gap-2">
          <i data-lucide="check-circle" class="w-4 h-4 text-emerald-400"></i>
          <span>Chromium aktiv verbunden. Führe deine Testschritte im Browser aus.</span>
        </div>
        <div class="flex items-center gap-3 text-[11px] text-emerald-400/90 font-normal">
          <span>Requests: <strong class="text-white">${requestsCount}</strong></span>
          <span>Transaktionen: <strong class="text-white">${transactions.length}</strong></span>
          <span>LuP HUD aktiv</span>
        </div>
      </div>

      <div class="space-y-3">
        ${transactions.map((tx, idx) => `
          <div class="border border-[#262833] bg-[#16171d] p-3.5 rounded space-y-2">
            <div class="flex items-center justify-between pb-2 border-b border-[#262833]">
              <div class="flex items-center gap-2 font-bold text-orange-400 text-xs">
                <span>🚩</span>
                <span>Transaktion ${idx + 1}: ${escapeHtml(tx)}</span>
              </div>
              <span class="text-[10px] text-slate-500">k6 group('${escapeHtml(tx)}')</span>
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
    return `<div class="text-slate-500 italic text-[11px]">Warte auf Benutzeraktionen / Requests in dieser Phase...</div>`;
  }

  return matching.map(e => {
    if (e.type === 'assertion_add') {
      return `
        <div class="flex items-center gap-2 text-emerald-400 bg-emerald-500/5 p-1 rounded">
          <i data-lucide="check-circle-2" class="w-3.5 h-3.5 shrink-0"></i>
          <span>Check: "${escapeHtml(e.payload?.text || '')}" (${escapeHtml(e.payload?.selector || '')})</span>
        </div>
      `;
    }
    if (e.type === 'dom_click') {
      return `
        <div class="flex items-center gap-2 text-slate-300">
          <i data-lucide="mouse-pointer" class="w-3 h-3 text-orange-400 shrink-0"></i>
          <span>Klick auf &lt;${escapeHtml(e.payload?.tag)}&gt; "${escapeHtml(e.payload?.text || '')}"</span>
          <span class="text-slate-500 text-[10px]">${escapeHtml(e.payload?.selector || '')}</span>
        </div>
      `;
    }
    return `
      <div class="text-slate-400 text-[10px]">
        Event: ${escapeHtml(e.type)}
      </div>
    `;
  }).join('');
}

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
