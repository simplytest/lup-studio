/**
 * Pure HTML Template für die Recorder-View (Editor Tab).
 * Trennung nach Option A: Reines HTML-Template ohne Logik.
 */

export function renderRecorderViewTemplate({
  startUrl,
  domainFilters,
  captureBrowserEvents,
  scriptName,
  browsers,
  selectedBrowserId,
  isRecording,
  elapsedTime,
  transactions,
  events,
  requestsCount
}) {
  return `
    <div class="h-full w-full flex flex-col bg-[var(--vscode-bg)] text-slate-200 select-none overflow-hidden">
      <!-- TOP STATUS & TOOLBAR LEISTE DER RECORDER VIEW -->
      <div class="h-10 px-4 border-b border-[var(--border-color)] bg-transparent flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3">
          <div class="w-6 h-6 rounded bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400" title="LuP User Flow Recorder Engine">
            <i data-lucide="video" class="w-3.5 h-3.5"></i>
          </div>

          <!-- SESSION STATUS ANZEIGE (TRANSPARENT MIT TOOLTIP) -->
          ${isRecording ? `
            <div class="flex items-center space-x-2 px-2.5 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs" title="Aufnahme läuft – Chromium mit LuP In-Browser Dock ist verbunden">
              <span class="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
              <span class="font-semibold text-[11px]">REC</span>
              <span class="font-mono text-slate-300 text-[11px] ml-0.5">⏱️ ${escapeHtml(elapsedTime)}</span>
            </div>
          ` : `
            <div class="flex items-center space-x-1.5 text-slate-400 text-xs" title="Bereit für Aufzeichnung">
              <span class="w-2 h-2 rounded-full bg-slate-600"></span>
              <span class="text-[11px]">Bereit</span>
            </div>
          `}
        </div>

        <!-- RECHTE AKTIONEN (KOMPAKTE ICONS MIT TOOLTIP) -->
        <div class="flex items-center space-x-2">
          ${isRecording ? `
            <button id="btn-recorder-stop-view" class="btn btn-icon bg-rose-600/20 hover:bg-rose-600/40 text-rose-200 border border-rose-500/50 px-2.5 py-1 rounded flex items-center gap-1.5 text-xs transition" title="Aufnahme beenden & im HAR Studio öffnen">
              <i data-lucide="square" class="w-3.5 h-3.5 fill-current text-rose-400"></i>
              <span class="text-[11px] font-medium">Stopp & Öffnen</span>
            </button>
          ` : `
            <button id="btn-recorder-start-top" class="btn btn-icon bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 px-2.5 py-1 rounded flex items-center gap-1.5 text-xs transition" title="Aufnahme starten (Chromium mit LuP Dock öffnen)">
              <span class="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
              <span class="text-[11px] font-medium">Start</span>
            </button>
          `}
        </div>
      </div>

      <!-- MASTER-DETAIL VIEW BODY (SPLIT-SCREEN) -->
      <div class="flex-1 flex overflow-hidden">
        <!-- LINKE SPALTE: SETUP & FILTER (ca. 420px) -->
        <div class="w-[430px] border-r border-[var(--border-color)] p-5 overflow-y-auto space-y-4 bg-[var(--vscode-bg)] shrink-0">
          <div id="recorder-view-error" class="hidden p-2.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <i data-lucide="alert-circle" class="w-4 h-4 shrink-0"></i>
              <span id="recorder-view-error-text" class="break-words"></span>
            </div>
            <button id="btn-recorder-view-logs" class="btn btn-secondary text-[10px] px-2 py-0.5 shrink-0 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-500/40" title="Output-Panel mit detaillierten Logs öffnen">
              Logs öffnen
            </button>
          </div>

          <!-- 1. START-URL MIT HAUPT-BUTTON -->
          <div class="space-y-1.5">
            <label class="text-slate-300 font-semibold text-xs flex items-center justify-between">
              <span class="flex items-center gap-1.5">
                <i data-lucide="globe" class="w-3.5 h-3.5 text-indigo-400"></i>
                <span>Start-URL (Zielanwendung):</span>
              </span>
              <span class="text-[10px] text-slate-500 font-normal">Host / Port / Pfad</span>
            </label>
            <div class="flex items-stretch gap-2">
              <div class="relative flex-1">
                <input type="url" 
                       id="view-start-url" 
                       value="${escapeHtml(startUrl)}" 
                       placeholder="https://test.k6.io" 
                       class="field w-full pl-3 pr-8 py-2 text-xs font-mono focus:border-indigo-500">
                <button id="view-btn-clear-url" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs ${startUrl ? '' : 'hidden'}" title="Leeren">
                  <i data-lucide="x" class="w-3.5 h-3.5"></i>
                </button>
              </div>
              <button id="btn-recorder-start-main" class="btn btn-primary px-3.5 py-2 font-medium flex items-center gap-1.5 shrink-0 ${isRecording ? 'opacity-50 pointer-events-none' : ''}">
                <span class="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
                <span>Aufnahme starten</span>
              </button>
            </div>
          </div>

          <!-- 2. DOMAIN FILTER TAGS (WHITELIST) -->
          <div class="panel p-3.5 bg-[#141418] border border-[var(--border-color)] rounded-md space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-slate-200 flex items-center gap-1.5">
                <i data-lucide="shield-check" class="w-3.5 h-3.5 text-emerald-400"></i>
                <span>Erfasste Domains (Traffic-Filter):</span>
              </span>
              <span class="text-[10px] text-slate-500">Filtert CDNs & Tracker</span>
            </div>

            <!-- CHIPS LISTE -->
            <div id="view-domain-chips" class="flex flex-wrap items-center gap-1.5 min-h-[28px]">
              ${renderViewDomainChips(domainFilters)}
              
              <!-- INPUT WEITERE DOMAINS -->
              <div class="inline-flex items-center gap-1 border border-dashed border-[#3f3f46] hover:border-indigo-400/50 rounded px-2 py-0.5 text-xs bg-black/20 focus-within:border-indigo-500 transition">
                <i data-lucide="plus" class="w-3 h-3 text-slate-400"></i>
                <input type="text" 
                       id="view-add-domain-input" 
                       placeholder="+ Domain hinzufügen" 
                       class="bg-transparent border-none text-[11px] text-slate-200 outline-none w-28 placeholder:text-slate-500 py-0.5">
              </div>
            </div>
            <p class="text-[10px] text-slate-400 leading-normal">
              Requests außerhalb dieser Domains werden verworfen, damit das generierte Skript frei von Tracking-Ballast bleibt.
            </p>
          </div>

          <!-- 3. BROWSER EVENTS OPTION -->
          <div class="panel p-3.5 bg-[#141418] border border-[var(--border-color)] hover:border-indigo-500/40 rounded-md transition space-y-1.5">
            <label class="flex items-start space-x-3 cursor-pointer">
              <input type="checkbox" 
                     id="view-capture-events" 
                     ${captureBrowserEvents ? 'checked' : ''} 
                     class="mt-0.5 rounded border-slate-700 text-indigo-600 focus:ring-0 w-4 h-4 cursor-pointer">
              <div class="flex-1">
                <div class="font-semibold text-slate-200 text-xs flex items-center gap-2">
                  <span>Browser-Events aufzeichnen</span>
                  <span class="badge border border-emerald-500/40 text-emerald-300 bg-emerald-500/10 text-[9px] px-1.5 rounded">Empfohlen</span>
                </div>
                <p class="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                  Zeichnet Klicks, Navigationen & Formulareingaben parallel zum Traffic auf. Ermöglicht später die Wahl zwischen <strong>reinem HTTP-Lasttest (50k VUs)</strong> und <strong>k6-Browser Skripten</strong>.
                </p>
              </div>
            </label>
          </div>

          <!-- 4. HOST-BROWSER & SKRIPTNAME -->
          <div class="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label class="text-slate-300 block mb-1 font-semibold text-xs">Browser:</label>
              <select id="view-browser-select" class="field cursor-pointer text-xs">
                ${browsers.map(b => `
                  <option value="${b.id}" ${b.id === selectedBrowserId ? 'selected' : ''}>
                    ${b.name} ${b.installed ? '🟢' : '⚪'}
                  </option>
                `).join('')}
              </select>
            </div>

            <div>
              <label class="text-slate-300 block mb-1 font-semibold text-xs">Aufnahme-Dateiname (.har):</label>
              <input type="text" id="view-script-name" value="${escapeHtml(scriptName)}" placeholder="user_flow.har" class="field font-mono text-[11px]">
            </div>
          </div>

          <!-- 5. IN-BROWSER HUD ERKLÄRUNG -->
          <div class="p-3.5 rounded bg-indigo-950/20 border border-indigo-500/20 flex items-start gap-3">
            <div class="w-6 h-6 rounded bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
              <i data-lucide="layout-template" class="w-3.5 h-3.5"></i>
            </div>
            <div class="text-[11px] text-slate-300 space-y-1">
              <div class="font-semibold text-indigo-300">LuP In-Browser Dock (HUD)</div>
              <p class="text-slate-400 leading-normal">
                Beim Start öffnet sich Chromium mit dem schwebenden LuP-Dock. Du kannst direkt im Browser per Klick <strong>Transaktionen definieren</strong> (<code class="text-indigo-300">01_Login</code>), <strong>Assertions/Checks</strong> setzen und die Aufnahme beenden.
              </p>
            </div>
          </div>
        </div>

        <!-- RECHTE SPALTE: LIVE STREAM & TRANSAKTIONEN (FLEX-1) -->
        <div class="flex-1 flex flex-col overflow-hidden bg-[var(--vscode-bg)]">
          <div class="h-10 px-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 bg-[var(--vscode-activitybar)]">
            <div class="flex items-center space-x-2 text-xs font-semibold text-slate-300">
              <i data-lucide="activity" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Live Session Monitor & Transaktions-Timeline</span>
            </div>
            <div class="text-[11px] text-slate-400 flex items-center gap-3">
              <span>Transaktionen: <strong class="text-slate-200">${transactions.length}</strong></span>
              <span>Events: <strong class="text-slate-200">${events.length}</strong></span>
              <span>Requests: <strong class="text-indigo-400">${requestsCount}</strong></span>
            </div>
          </div>

          <!-- STREAM CONTENT -->
          <div class="flex-1 overflow-y-auto p-5" id="view-live-stream-container">
            ${isRecording ? renderLiveStreamContent(transactions, events) : renderIdlePlaceholder()}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderViewDomainChips(domains) {
  if (!domains || domains.length === 0) {
    return `<span class="text-slate-500 text-[11px] italic">Keine Filter aktiv</span>`;
  }

  return domains.map(domain => `
    <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-[11px] font-mono">
      <span>${escapeHtml(domain)}</span>
      <button class="view-btn-remove-domain hover:text-rose-400 transition" data-domain="${escapeHtml(domain)}" title="Domain entfernen">
        <i data-lucide="x" class="w-3 h-3"></i>
      </button>
    </span>
  `).join('');
}

function renderIdlePlaceholder() {
  return `
    <div class="h-full flex flex-col items-center justify-center text-center p-8 max-w-md mx-auto space-y-4 select-none opacity-80">
      <div class="w-16 h-16 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-xl">
        <i data-lucide="radio" class="w-8 h-8 text-indigo-400"></i>
      </div>
      <div class="space-y-1">
        <div class="text-base font-bold text-slate-100">Bereit für deine Aufzeichnung</div>
        <p class="text-xs text-slate-400 leading-relaxed">
          Klicke links auf <strong>„Aufnahme starten“</strong>. Der Browser öffnet sich automatisch mit dem LuP In-Browser Dock. Alle HTTP-Requests, Transaktionsstarts und gesetzten Checks laufen hier in Echtzeit ein.
        </p>
      </div>
      <div class="grid grid-cols-3 gap-3 w-full text-left pt-2 text-[11px]">
        <div class="panel p-2.5 border-[var(--border-color)]">
          <div class="font-semibold text-slate-300">1. Starten</div>
          <div class="text-slate-500 mt-0.5">Browser öffnet isoliertes Profil</div>
        </div>
        <div class="panel p-2.5 border-[var(--border-color)]">
          <div class="font-semibold text-slate-300">2. Klicken & Taggen</div>
          <div class="text-slate-500 mt-0.5">Transaktionen im Browser benennen</div>
        </div>
        <div class="panel p-2.5 border-[var(--border-color)]">
          <div class="font-semibold text-slate-300">3. Konfigurieren</div>
          <div class="text-slate-500 mt-0.5">HAR im Studio filtern & k6 erzeugen</div>
        </div>
      </div>
    </div>
  `;
}

function renderLiveStreamContent(transactions, events) {
  return `
    <div class="space-y-4 font-mono text-xs max-w-3xl">
      <div class="p-3 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 flex items-center justify-between text-xs">
        <div class="flex items-center gap-2">
          <i data-lucide="check-circle" class="w-4 h-4 text-emerald-400"></i>
          <span>Chromium aktiv verbunden. Führe jetzt deine Testschritte im Browser aus.</span>
        </div>
        <span class="text-[10px] text-emerald-400/80 font-normal">LuP HUD injiziert</span>
      </div>

      <div class="space-y-3">
        ${transactions.map((tx, idx) => `
          <div class="panel border-[var(--border-color)] p-3 rounded-md space-y-2">
            <div class="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
              <div class="flex items-center gap-2 font-bold text-indigo-300 text-xs">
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
  const matching = events.filter(e => e.payload?.transaction === txName || e.payload?.transaction_name === txName);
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
          <i data-lucide="mouse-pointer" class="w-3 h-3 text-indigo-400 shrink-0"></i>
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

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
