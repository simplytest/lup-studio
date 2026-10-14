/**
 * Pure HTML Template für den LuP Studio Recorder (User Flow Aufzeichnung).
 * Trennung nach Option A: Reines HTML-Template ohne Logik.
 */

export function renderRecorderModalTemplate({
  startUrl,
  domainFilters,
  recordingEngine = 'cdp',
  captureBrowserEvents,
  scriptName,
  browsers,
  selectedBrowserId,
  isRecording,
  capturedStats
}) {
  return `
    <div class="panel max-w-xl w-full shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-xs select-none border border-[var(--border-color)]">
      <!-- HEADER -->
      <div class="panel-header shrink-0 flex items-center justify-between border-b border-[var(--border-color)] px-4 py-3 bg-[var(--vscode-activitybar)]">
        <div class="flex items-center space-x-2.5">
          <div class="w-7 h-7 rounded bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <i data-lucide="video" class="w-4 h-4"></i>
          </div>
          <div>
            <div class="modal-title font-bold text-slate-100 text-sm flex items-center gap-2">
              <span>User Flow aufzeichnen</span>
              <span class="badge border border-indigo-500/40 text-indigo-300 bg-indigo-500/10 text-[10px] px-1.5 py-0.2 rounded font-mono">LuP Engine</span>
            </div>
            <div class="text-[11px] text-slate-400">HTTP-Traffic & Browser-Interaktionen live im Studio erfassen</div>
          </div>
        </div>
        <button id="btn-close-recorder-modal" class="btn btn-icon text-slate-400 hover:text-white" title="Schließen">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <!-- BODY -->
      <div class="panel-body flex-1 overflow-y-auto p-5 space-y-4">
        <div id="recorder-error-box" class="hidden p-2.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px] flex items-center gap-2">
          <i data-lucide="alert-circle" class="w-4 h-4 shrink-0"></i>
          <span id="recorder-error-text"></span>
        </div>

        <!-- 1. STARTING URL & PRIMARY ACTION BAR -->
        <div class="space-y-1.5">
          <label class="text-slate-300 font-semibold flex items-center justify-between">
            <span class="flex items-center gap-1.5">
              <i data-lucide="globe" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Start-URL (Zielanwendung):</span>
            </span>
            <span class="text-[10px] text-slate-500 font-normal">z. B. Webshop, Portal, API-Frontend</span>
          </label>
          <div class="flex items-stretch gap-2">
            <div class="relative flex-1">
              <input type="url" 
                     id="recorder-start-url" 
                     value="${escapeHtml(startUrl)}" 
                     placeholder="https://simplytest.de" 
                     class="field w-full pl-3 pr-8 py-2 text-[12px] font-mono focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40">
              <button id="btn-clear-url" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs ${startUrl ? '' : 'hidden'}" title="Leeren">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
            <button id="btn-start-recording-primary" class="btn btn-primary px-4 py-2 font-medium flex items-center gap-2 shadow-lg shadow-indigo-600/20 shrink-0">
              <span class="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"></span>
              <span>Aufnahme starten</span>
            </button>
          </div>
        </div>

        <!-- 2. RECORDING ENGINE (CDP vs. PROXY) -->
        <div class="space-y-1.5">
          <label class="text-slate-300 font-semibold flex items-center justify-between">
            <span class="flex items-center gap-1.5">
              <i data-lucide="cpu" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Recording Engine:</span>
            </span>
            <span class="text-[10px] text-slate-500 font-normal">Aufzeichnungsmodus</span>
          </label>
          <div class="grid grid-cols-2 gap-2">
            <!-- CDP Card -->
            <label class="recorder-engine-card relative flex items-start gap-2.5 p-3 rounded border cursor-pointer transition ${recordingEngine === 'cdp' ? 'border-indigo-500 bg-indigo-500/10 shadow-sm shadow-indigo-500/10' : 'border-[#3f3f46]/60 bg-[#141418] hover:border-slate-500'}">
              <input type="radio" name="recorder-engine" value="cdp" class="mt-0.5 text-indigo-600 focus:ring-0 cursor-pointer" ${recordingEngine === 'cdp' ? 'checked' : ''}>
              <div class="flex-1 min-w-0">
                <div class="font-semibold text-slate-200 text-xs flex items-center gap-1.5">
                  <span>CDP (Chrome DevTools)</span>
                  <span class="badge border border-emerald-500/40 text-emerald-300 bg-emerald-500/10 text-[9px] px-1 rounded font-mono">k6 Studio</span>
                </div>
                <div class="text-[10px] text-slate-400 mt-1 leading-snug">
                  Nativer Browser-Traffic, echte Timings, kein Proxy-Zertifikat nötig. 1:1 identisch zu k6 Studio.
                </div>
              </div>
            </label>

            <!-- Proxy Card -->
            <label class="recorder-engine-card relative flex items-start gap-2.5 p-3 rounded border cursor-pointer transition ${recordingEngine === 'proxy' ? 'border-indigo-500 bg-indigo-500/10 shadow-sm shadow-indigo-500/10' : 'border-[#3f3f46]/60 bg-[#141418] hover:border-slate-500'}">
              <input type="radio" name="recorder-engine" value="proxy" class="mt-0.5 text-indigo-600 focus:ring-0 cursor-pointer" ${recordingEngine === 'proxy' ? 'checked' : ''}>
              <div class="flex-1 min-w-0">
                <div class="font-semibold text-slate-200 text-xs flex items-center gap-1.5">
                  <span>LuP Proxy (mitmproxy)</span>
                  <span class="badge border border-slate-600 text-slate-400 bg-slate-800 text-[9px] px-1 rounded font-mono">Proxy</span>
                </div>
                <div class="text-[10px] text-slate-400 mt-1 leading-snug">
                  Klassischer Man-in-the-Middle Netzwerk-Proxy. Fängt auch externen Traffic und Non-Chrome Clients ab.
                </div>
              </div>
            </label>
          </div>
        </div>

        <!-- 3. DOMAIN FILTER TAGS (WHITELIST) -->
        <div class="panel p-3 bg-[#141418] border border-[var(--border-color)] rounded-md space-y-2">
          <div class="flex items-center justify-between text-[11px]">
            <span class="font-semibold text-slate-300 flex items-center gap-1.5">
              <i data-lucide="shield-check" class="w-3.5 h-3.5 text-emerald-400"></i>
              <span>Erfasste Domains (Traffic-Filter):</span>
            </span>
            <span class="text-[10px] text-slate-500">Filtert Werbe-CDNs & Third-Party Tracker</span>
          </div>

          <!-- CHIPS LISTE -->
          <div id="recorder-domain-chips" class="flex flex-wrap items-center gap-1.5 min-h-[28px]">
            ${renderDomainChips(domainFilters)}
            
            <!-- INPUT ZUM HINZUFÜGEN WEITERER DOMAINS -->
            <div class="inline-flex items-center gap-1 border border-dashed border-[#3f3f46] hover:border-indigo-400/50 rounded px-2 py-0.5 text-[11px] bg-black/20 focus-within:border-indigo-500 transition">
              <i data-lucide="plus" class="w-3 h-3 text-slate-400"></i>
              <input type="text" 
                     id="recorder-add-domain-input" 
                     placeholder="+ Domain hinzufügen" 
                     class="bg-transparent border-none text-[11px] text-slate-200 outline-none w-28 placeholder:text-slate-500 py-0.5">
            </div>
          </div>
          <div class="text-[10px] text-slate-500 flex items-center gap-1">
            <i data-lucide="info" class="w-3 h-3 shrink-0 text-slate-400"></i>
            <span>Requests außerhalb dieser Domains werden ignoriert, damit das k6-Lastskript schlank bleibt.</span>
          </div>
        </div>

        <!-- 4. BROWSER EVENTS OPTION -->
        <div class="panel p-3.5 bg-[#141418] border border-[var(--border-color)] hover:border-indigo-500/40 rounded-md transition space-y-1.5">
          <label class="flex items-start space-x-3 cursor-pointer">
            <input type="checkbox" 
                   id="recorder-capture-events" 
                   ${captureBrowserEvents ? 'checked' : ''} 
                   class="mt-1 rounded border-slate-700 text-indigo-600 focus:ring-0 w-4 h-4 cursor-pointer">
            <div class="flex-1">
              <div class="font-semibold text-slate-200 text-xs flex items-center gap-2">
                <span>Browser-Events aufzeichnen (Klicks, Eingaben, Navigationen)</span>
                <span class="badge border border-emerald-500/40 text-emerald-300 bg-emerald-500/10 text-[9px] px-1.5 rounded">Empfohlen</span>
              </div>
              <p class="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                Zeichnet Benutzerinteraktionen im DOM parallel zu den HTTP-Requests auf. Ermöglicht später die automatische Wahl zwischen <strong>reinem HTTP-Lasttest (50k VUs)</strong> und <strong>k6-Browser / End-to-End-Skripten</strong>.
              </p>
            </div>
          </label>
        </div>

        <!-- 4. ERWEITERTE EINSTELLUNGEN (SKRIPTNAME & BROWSER) -->
        <div class="grid grid-cols-2 gap-3 pt-1">
          <div>
            <label class="text-slate-300 block mb-1 font-semibold flex items-center justify-between">
              <span>Browser:</span>
              <span class="text-[10px] text-slate-500 font-normal">Host-System</span>
            </label>
            <select id="recorder-browser-select" class="field cursor-pointer">
              ${browsers.map(b => `
                <option value="${b.id}" ${b.id === selectedBrowserId ? 'selected' : ''}>
                  ${b.name} ${b.installed ? '🟢' : '⚪ (Nicht installiert)'}
                </option>
              `).join('')}
            </select>
          </div>

          <div>
            <label class="text-slate-300 block mb-1 font-semibold">HAR-Dateiname für Ziel:</label>
            <input type="text" id="recorder-script-name" value="${escapeHtml(scriptName)}" placeholder="user_flow.har" class="field font-mono text-[11px]">
          </div>
        </div>

        <!-- 5. IN-BROWSER HUD INFORMATION & VORSCHAU -->
        <div class="p-3 rounded bg-indigo-950/20 border border-indigo-500/20 flex items-start gap-3">
          <div class="w-6 h-6 rounded bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
            <i data-lucide="layout-template" class="w-3.5 h-3.5"></i>
          </div>
          <div class="text-[11px] text-slate-300 space-y-1">
            <div class="font-semibold text-indigo-300">In-Browser Recording Dock (LuP HUD)</div>
            <p class="text-slate-400 leading-normal">
              Während der Aufzeichnung steht dir im Browser ein schwebendes LuP-Dock zur Verfügung, mit dem du per Klick <strong>Transaktionen definierst</strong> (z. B. <code class="text-indigo-300">01_Login</code>), <strong>Checks/Assertions</strong> setzt und die Aufnahme beendest.
            </p>
          </div>
        </div>
      </div>

      <!-- FOOTER -->
      <div class="panel-footer shrink-0 flex items-center justify-between border-t border-[var(--border-color)] px-4 py-3 bg-[var(--vscode-activitybar)]">
        <button id="btn-cancel-recorder" class="btn btn-secondary">
          Abbrechen
        </button>
        <button id="btn-start-recording-footer" class="btn btn-primary flex items-center gap-2">
          <i data-lucide="radio" class="w-3.5 h-3.5 text-rose-400"></i>
          <span>Session starten</span>
        </button>
      </div>
    </div>
  `;
}

export function renderDomainChips(domains) {
  if (!domains || domains.length === 0) {
    return `<span class="text-slate-500 text-[11px] italic">Keine Filter aktiv (alle Requests werden erfasst)</span>`;
  }

  return domains.map(domain => `
    <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-[11px] font-mono">
      <span>${escapeHtml(domain)}</span>
      <button class="btn-remove-domain hover:text-rose-400 transition" data-domain="${escapeHtml(domain)}" title="Domain entfernen">
        <i data-lucide="x" class="w-3 h-3"></i>
      </button>
    </span>
  `).join('');
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
