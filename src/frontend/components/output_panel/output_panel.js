/**
 * Output / Terminal Panel (VS Code Style)
 * Mit 1-VU Live-Traffic-Streaming, HTTP-Calls & Metriken (TTFB, TTR),
 * lokaler Testrun-Persistenz unter 'testruns/<script>/'
 * sowie interaktivem Multi-Terminal.
 */

export class OutputPanel {
  constructor() {
    this.isCollapsed = false;
    this.height = parseInt(localStorage.getItem('luprunner_panel_height') || '240', 10);
    this.activeTab = '1vu'; // '1vu', 'git', 'telemetry' oder 'term-X'
    this.vuSubTab = 'protocol'; // 'protocol' (Calls), 'metrics' (TTFB/TTR), 'console' (k6 Log)
    this.activeProject = null;
    this.activeScript = null;

    // 1-VU Execution & Testrun State
    this.is1VuRunning = false;
    this.vuLogs = [];
    this.vuCalls = [];
    this.vuSummary = null;
    this.selectedCallIndex = 1;
    this.lastTestrunDir = '';

    // Multi-Terminals
    this.terminalCounter = 1;
    this.terminals = [
      {
        id: 'term-1',
        name: 'Terminal 1',
        cwd: '',
        logs: [],
        cmdHistory: [],
        historyIdx: -1
      }
    ];

    // Globale Log-Funktion für Systemmeldungen
    window.outputTerminalAddLog = (msg) => this.addSystemLog(msg);
  }

  setActiveProject(project) {
    this.activeProject = project;
    const initialCwd = project?.config_json?.local_disk_path || '';
    this.terminals.forEach(t => {
      if (!t.cwd && initialCwd) t.cwd = initialCwd;
    });
  }

  setActiveScript(script) {
    if (this.activeScript?.id !== script?.id) {
      this.activeScript = script;
      if (this.activeProject && script) {
        this.loadLatestTestrun(this.activeProject, script);
      }
    }
  }

  async loadLatestTestrun(project, script) {
    if (!project || !script) return;
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      const res = await fetch(`/api/v1/execution/latest-testrun/${project.id}/${script.id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.testrun && !this.is1VuRunning) {
          this.vuCalls = data.testrun.traffic || [];
          this.vuSummary = data.testrun.summary || null;
          this.lastTestrunDir = data.testrun.testrun_dir || '';
          if (this.vuCalls.length > 0 && !this.selectedCallIndex) {
            this.selectedCallIndex = 1;
          }
          if (this.activeTab === '1vu') {
            this.render();
          }
        }
      }
    } catch (e) {
      console.warn('Konnte letzten Testrun nicht laden:', e);
    }
  }

  async start1VuRun(project, script, scriptContent) {
    if (!project || !script) return;
    this.activeProject = project;
    this.activeScript = script;
    this.is1VuRunning = true;
    this.activeTab = '1vu';
    this.isCollapsed = false;
    this.vuLogs = [];
    this.vuCalls = [];
    this.vuSummary = null;
    this.selectedCallIndex = 1;
    this.lastTestrunDir = '';
    this.render();

    const token = localStorage.getItem('luprunner_token');
    try {
      const response = await fetch(`/api/v1/execution/run-stream/${project.id}/${script.id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ content: scriptContent })
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ detail: 'HTTP ' + response.status }));
        this.vuLogs.push(`[ERROR] Start fehlgeschlagen (${response.status}): ${err.detail || 'Unbekannter Fehler'}\n`);
        this.is1VuRunning = false;
        this.vuSubTab = 'console';
        this.render();
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';

        for (const block of blocks) {
          const trimmed = block.trim();
          if (trimmed.startsWith('data: ')) {
            try {
              const eventData = JSON.parse(trimmed.substring(6));
              this.handleStreamEvent(eventData);
            } catch (e) {
              console.error('SSE Parse Error:', e);
            }
          }
        }
      }
    } catch (err) {
      this.vuLogs.push(`[ERROR] Verbindungsfehler: ${err.message}\n`);
      this.vuSubTab = 'console';
    } finally {
      this.is1VuRunning = false;
      this.render();
    }
  }

  handleStreamEvent(event) {
    if (event.type === 'start') {
      this.lastTestrunDir = event.testrun_dir || '';
      this.vuLogs.push(`[START] k6 Standalone-Lauf für '${event.script}' gestartet...\n`);
      this.vuLogs.push(`[WORKSPACE] Protokolldaten werden gespeichert in: ${event.testrun_dir}\n`);
      this.render();
    } else if (event.type === 'log') {
      this.vuLogs.push(event.text);
      const scrollEl = this.container?.querySelector('#k6-console-scroll');
      if (scrollEl) {
        scrollEl.scrollTop = scrollEl.scrollHeight;
      }
    } else if (event.type === 'call') {
      this.vuCalls.push(event.call);
      if (this.vuCalls.length === 1) {
        this.selectedCallIndex = 1;
      }
      // Wenn wir im Protokoll-Tab sind, UI dynamisch aktualisieren
      if (this.activeTab === '1vu' && this.vuSubTab === 'protocol') {
        this.updateCallsView();
      }
    } else if (event.type === 'done') {
      this.vuSummary = event.summary;
      this.lastTestrunDir = event.testrun_dir || this.lastTestrunDir;
      this.vuLogs.push(`\n[FERTIG] Testlauf abgeschlossen mit Exit-Code ${event.exit_code}.\n`);
      this.vuLogs.push(`[SAVED] Ergebnisse & Protokolldaten lokal gesichert: ${this.lastTestrunDir}\n`);
      this.render();
    } else if (event.type === 'error') {
      this.vuLogs.push(`[FEHLER] ${event.message}\n`);
      this.render();
    }
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    this.container.innerHTML = `
      <div id="bottom-panel-wrap" class="bg-[#111115] border-t border-[#27272a] flex flex-col select-none relative" style="height: ${this.isCollapsed ? '32px' : this.height + 'px'}">
        <!-- 1. SPLITTER (DRAG HANDLE ZUM VERGRÖSSERN) -->
        <div id="panel-splitter" class="h-1.5 w-full bg-transparent hover:bg-indigo-500/50 cursor-ns-resize shrink-0 absolute -top-1 left-0 z-30 transition-colors" title="Klicken und ziehen, um die Leiste zu vergrößern"></div>

        <!-- 2. PANEL HEADER & TABS -->
        <div class="h-8 px-2 bg-[#16161b] border-b border-[#27272a] flex items-center justify-between text-xs shrink-0 z-10 overflow-x-auto">
          <!-- Terminal Tabs Liste -->
          <div class="flex items-center space-x-1 overflow-x-auto no-scrollbar py-0.5">
            <!-- 1-VU Output Tab -->
            <button class="panel-tab-btn flex items-center space-x-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${this.activeTab === '1vu' ? 'bg-[#1e1e24] text-indigo-400 font-semibold' : 'text-slate-400 hover:text-slate-200'}" data-tab="1vu">
              <i data-lucide="${this.is1VuRunning ? 'loader-2' : 'play-circle'}" class="w-3.5 h-3.5 ${this.is1VuRunning ? 'animate-spin text-amber-400' : ''}"></i>
              <span>1-VU Output</span>
              ${this.vuCalls.length > 0 ? `<span class="px-1.5 py-0.2 rounded-full text-[9px] font-mono bg-indigo-900/60 text-indigo-300 font-bold">${this.vuCalls.length}</span>` : ''}
            </button>

            <!-- Git Tab -->
            <button class="panel-tab-btn flex items-center space-x-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${this.activeTab === 'git' ? 'bg-[#1e1e24] text-indigo-400 font-semibold' : 'text-slate-400 hover:text-slate-200'}" data-tab="git">
              <i data-lucide="git-commit" class="w-3.5 h-3.5"></i>
              <span>Git</span>
            </button>

            <!-- Cluster Telemetry Tab -->
            <button class="panel-tab-btn flex items-center space-x-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${this.activeTab === 'telemetry' ? 'bg-[#1e1e24] text-indigo-400 font-semibold' : 'text-slate-400 hover:text-slate-200'}" data-tab="telemetry">
              <i data-lucide="activity" class="w-3.5 h-3.5"></i>
              <span>Cluster</span>
            </button>

            <!-- Trenner zu Terminals -->
            <div class="h-3 w-[1px] bg-[#27272a] mx-1"></div>

            <!-- Interaktive Workspace-Terminal-Tabs -->
            ${this.terminals.map(term => `
              <div class="panel-tab-btn flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-mono transition cursor-pointer group ${this.activeTab === term.id ? 'bg-[#1e1e24] text-emerald-400 font-semibold border-b-2 border-emerald-500' : 'text-slate-400 hover:text-slate-200'}" data-tab="${term.id}">
                <i data-lucide="terminal" class="w-3 h-3 text-emerald-500"></i>
                <span>${term.name}</span>
                <button class="btn-close-term p-0.5 rounded hover:bg-rose-950/60 hover:text-rose-400 text-slate-500 transition ml-1" data-term-id="${term.id}" title="Terminal schließen">
                  <i data-lucide="x" class="w-2.5 h-2.5"></i>
                </button>
              </div>
            `).join('')}
          </div>

          <!-- Rechte Aktionen (Clear, Plus für weiteres Terminal, Collapse, Close) -->
          <div class="flex items-center space-x-1 text-slate-400 shrink-0 ml-2">
            <!-- CLEAR -->
            <button id="btn-clear-terminal" class="p-1 hover:text-slate-200 rounded hover:bg-slate-800 transition" title="Ausgabe leeren">
              <i data-lucide="trash" class="w-3.5 h-3.5"></i>
            </button>
            <!-- PLUS (Neues Terminal) -->
            <button id="btn-add-terminal" class="p-1 hover:text-emerald-400 rounded hover:bg-slate-800 transition" title="Neues Workspace-Terminal öffnen (+)">
              <i data-lucide="plus" class="w-3.5 h-3.5 text-emerald-400"></i>
            </button>
            <div class="h-3 w-[1px] bg-[#27272a] mx-0.5"></div>
            <!-- MINIMIEREN / AUFKLAPPEN -->
            <button id="btn-toggle-panel" class="p-1 hover:text-slate-200 rounded hover:bg-slate-800 transition" title="${this.isCollapsed ? 'Panel aufklappen' : 'Panel ausblenden'}">
              <i data-lucide="${this.isCollapsed ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
            </button>
            <!-- SCHLIESSEN -->
            <button id="btn-close-panel" class="p-1 hover:text-slate-200 rounded hover:bg-slate-800 transition" title="Panel schließen">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <!-- 3. PANEL CONTENT BODY -->
        <div id="panel-content-body" class="flex-1 overflow-hidden flex flex-col bg-[#0e0e12] select-text font-mono text-[11px] ${this.isCollapsed ? 'hidden' : ''}">
          ${this.renderBodyContent()}
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  renderBodyContent() {
    if (this.activeTab === '1vu') {
      return this.render1VuTab();
    }

    if (this.activeTab.startsWith('term-')) {
      const term = this.terminals.find(t => t.id === this.activeTab);
      const cwdDisplay = term?.cwd ? term.cwd.split('/').slice(-2).join('/') : 'workspace';
      return `
        <div id="terminal-scroll-area" class="flex-1 overflow-y-auto p-3 font-mono text-[11px] space-y-1 select-text cursor-text">
          <div class="text-slate-500">// luprunner Workspace Terminal (${term?.cwd || 'Aktiv'})</div>
          <div class="text-slate-500 text-[10px] mb-1.5">// Interaktive Konsole. Befehle ausführen mit Enter (z. B. ls -la, git status, pwd):</div>
          ${(term?.logs || []).map(l => `
            <div class="${l.type === 'cmd' ? 'text-indigo-400 font-semibold' : l.type === 'err' ? 'text-rose-400' : 'text-slate-300'} whitespace-pre-wrap">${this.escape(l.text)}</div>
          `).join('')}

          <div class="flex items-center space-x-2 pt-1" id="terminal-active-line">
            <span class="text-emerald-400 font-bold select-none shrink-0">${cwdDisplay} $</span>
            <input type="text" id="term-cmd-input" autofocus autocomplete="off" spellcheck="false" class="flex-1 bg-transparent border-none outline-none text-slate-100 font-mono text-[11px] p-0 focus:ring-0 focus:outline-none" placeholder="Befehl eingeben...">
          </div>
        </div>
      `;
    }

    // Git / Telemetry Standard-Fallback
    return `
      <div id="terminal-scroll-area" class="flex-1 overflow-y-auto p-3 space-y-0.5 text-slate-300 font-mono text-[11px]">
        <div class="text-slate-500">// luprunner Systemkonsole initialisiert...</div>
        <div class="text-slate-400">${this.activeTab === 'git' ? 'Git Workspace bereit auf branch main.' : 'Cluster-Telemetrie aktiv.'}</div>
      </div>
    `;
  }

  render1VuTab() {
    const activeCall = this.vuCalls.find(c => c.call_index === this.selectedCallIndex) || this.vuCalls[0];

    return `
      <div class="flex-1 flex flex-col h-full overflow-hidden">
        <!-- 1-VU SUB-NAVIGATION & RUN-STATUS -->
        <div class="h-7 px-3 bg-[#131317] border-b border-[#222227] flex items-center justify-between text-xs shrink-0">
          <div class="flex items-center space-x-2">
            <button class="vu-subtab-btn px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition ${this.vuSubTab === 'protocol' ? 'bg-indigo-950/80 text-indigo-300 font-bold border border-indigo-500/40' : 'text-slate-400 hover:text-slate-200'}" data-subtab="protocol">
              HTTP Protokoll (${this.vuCalls.length})
            </button>
            <button class="vu-subtab-btn px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition ${this.vuSubTab === 'metrics' ? 'bg-indigo-950/80 text-indigo-300 font-bold border border-indigo-500/40' : 'text-slate-400 hover:text-slate-200'}" data-subtab="metrics">
              Zeiten & Metriken (TTFB / TTR)
            </button>
            <button class="vu-subtab-btn px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition ${this.vuSubTab === 'console' ? 'bg-indigo-950/80 text-indigo-300 font-bold border border-indigo-500/40' : 'text-slate-400 hover:text-slate-200'}" data-subtab="console">
              k6 Konsole (${this.vuLogs.length} Zeilen)
            </button>
          </div>

          <div class="flex items-center space-x-2 text-[10px]">
            ${this.is1VuRunning ? `
              <span class="flex items-center text-amber-400 font-bold">
                <span class="w-2 h-2 rounded-full bg-amber-400 animate-ping mr-1.5"></span>
                k6 1-VU Testlauf aktiv...
              </span>
            ` : this.vuSummary ? `
              <span class="text-emerald-400 font-medium flex items-center">
                <i data-lucide="check-circle" class="w-3 h-3 mr-1 inline"></i>
                Letzter Lauf abgeschlossen (Exit 0)
              </span>
            ` : `
              <span class="text-slate-500">Bereit für Ausführung (Play-Button)</span>
            `}

            ${this.lastTestrunDir ? `
              <span class="text-slate-500 truncate max-w-[260px] border-l border-slate-800 pl-2" title="Gespeichert unter: ${this.lastTestrunDir}">
                📁 testruns/${this.lastTestrunDir.split('/').pop()}
              </span>
            ` : ''}
          </div>
        </div>

        <!-- 1-VU VIEW BODY JE NACH SUBTAB -->
        <div class="flex-1 overflow-hidden flex">
          ${this.vuSubTab === 'protocol' ? this.renderProtocolView(activeCall) : ''}
          ${this.vuSubTab === 'metrics' ? this.renderMetricsView() : ''}
          ${this.vuSubTab === 'console' ? this.renderConsoleView() : ''}
        </div>
      </div>
    `;
  }

  renderProtocolView(activeCall) {
    if (this.is1VuRunning && this.vuCalls.length === 0) {
      return `
        <div class="flex-1 p-6 flex flex-col items-center justify-center text-amber-400 space-y-3">
          <i data-lucide="loader-2" class="w-8 h-8 animate-spin text-amber-400"></i>
          <div class="font-bold text-sm">k6 1-VU Probelauf wird ausgeführt...</div>
          <div class="text-[10px] text-slate-400">Erfasse HTTP-Verkehrsdaten mit --http-debug=full...</div>
        </div>
      `;
    }

    if (this.vuCalls.length === 0) {
      const hasErrors = this.vuLogs.some(l => l.includes('[ERROR]') || l.includes('[FEHLER]'));
      return `
        <div class="flex-1 p-6 flex flex-col items-center justify-center text-slate-500 space-y-2">
          <i data-lucide="${hasErrors ? 'alert-triangle' : 'activity'}" class="w-8 h-8 ${hasErrors ? 'text-rose-500' : 'text-slate-600'}"></i>
          <div>${hasErrors ? 'Beim Starten des Laufs ist ein Fehler aufgetreten.' : 'Noch keine HTTP-Verkehrsdaten vorhanden.'}</div>
          <div class="text-[10px] text-slate-400">${hasErrors ? 'Prüfe den Tab "k6 Konsole" für Fehlermeldungen.' : 'Klicke oben rechts auf den grünen Play-Button (F5 / Run), um den 1-VU Probelauf mit Verkehrsaufzeichnung zu starten.'}</div>
          ${hasErrors ? `
            <button class="mt-2 px-3 py-1 bg-rose-950/60 hover:bg-rose-900 border border-rose-500/50 text-rose-300 rounded text-[10px] font-mono cursor-pointer" onclick="document.querySelector('.vu-subtab-btn[data-subtab=console]')?.click()">
              k6 Konsole anzeigen
            </button>
          ` : ''}
        </div>
      `;
    }

    return `
      <!-- LINKE SPALTE: CALLS LISTE -->
      <div class="w-1/2 border-r border-[#222227] flex flex-col overflow-hidden bg-[#0c0c10]">
        <div class="px-2.5 py-1 bg-[#141418] border-b border-[#222227] text-[10px] font-bold text-slate-400 flex items-center justify-between">
          <span>Aufgezeichnete HTTP-Aufrufe</span>
          <span class="font-normal text-slate-500">${this.vuCalls.length} Requests</span>
        </div>
        <div class="flex-1 overflow-y-auto divide-y divide-[#1e1e24] select-none" id="calls-list-container">
          ${this.vuCalls.map(c => {
            const isSelected = c.call_index === (activeCall?.call_index || 1);
            const status = c.response?.status || 0;
            const isOk = status >= 200 && status < 400;
            const method = c.request?.method || 'GET';
            const methodColor = method === 'GET' ? 'text-sky-400' : method === 'POST' ? 'text-emerald-400' : method === 'DELETE' ? 'text-rose-400' : 'text-amber-400';

            return `
              <div class="call-row px-2.5 py-1.5 flex items-center justify-between cursor-pointer transition ${isSelected ? 'bg-indigo-950/60 border-l-2 border-indigo-400 text-slate-100' : 'hover:bg-slate-900/60 text-slate-300'}" data-call-idx="${c.call_index}">
                <div class="flex items-center space-x-2 truncate">
                  <span class="text-slate-500 font-mono text-[9px] w-4">${c.call_index}</span>
                  <span class="font-bold text-[10px] ${methodColor}">${method}</span>
                  <span class="truncate text-[11px] font-mono" title="${c.request?.url}">${c.request?.url || '/'}</span>
                </div>
                <div class="flex items-center space-x-2 shrink-0 text-[10px] font-mono">
                  <span class="px-1.5 py-0.2 rounded ${isOk ? 'bg-emerald-950/70 text-emerald-400' : 'bg-rose-950/70 text-rose-400'} font-bold">
                    ${status || 'ERR'}
                  </span>
                  <span class="text-slate-400">${c.duration_ms}ms</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- RECHTE SPALTE: DETAILS & INSPECTOR FÜR GEWÄHLTEN CALL -->
      <div class="w-1/2 flex flex-col overflow-hidden bg-[#0e0e13]">
        ${activeCall ? `
          <div class="px-3 py-1 bg-[#141418] border-b border-[#222227] text-[10px] font-bold text-slate-400 flex items-center justify-between">
            <span class="truncate">Call #${activeCall.call_index}: ${activeCall.request?.method} ${activeCall.request?.url}</span>
            <span class="text-slate-500 font-mono">${activeCall.duration_ms}ms</span>
          </div>

          <div class="flex-1 overflow-y-auto p-3 space-y-3 font-mono text-[10px]">
            <!-- 1. REQUEST BLOCK -->
            <div class="border border-[#222227] rounded p-2.5 bg-[#121217]">
              <div class="text-indigo-400 font-bold mb-1.5 flex items-center justify-between">
                <span>REQUEST (${activeCall.request?.method})</span>
                <span class="text-slate-500 text-[9px]">${activeCall.request?.proto}</span>
              </div>
              <div class="text-slate-300 break-all mb-2">${activeCall.request?.url}</div>

              <!-- Headers -->
              <div class="text-slate-500 font-semibold mb-1">Header (${Object.keys(activeCall.request?.headers || {}).length}):</div>
              <div class="bg-[#0a0a0d] p-2 rounded max-h-28 overflow-y-auto text-slate-400 space-y-0.5">
                ${Object.entries(activeCall.request?.headers || {}).map(([k, v]) => `
                  <div><span class="text-slate-300 font-medium">${k}:</span> ${this.escape(v)}</div>
                `).join('')}
              </div>

              <!-- Body falls vorhanden -->
              ${activeCall.request?.body ? `
                <div class="text-slate-500 font-semibold mt-2 mb-1">Payload / Body:</div>
                <div class="bg-[#0a0a0d] p-2 rounded max-h-28 overflow-y-auto text-amber-200/90 whitespace-pre-wrap">${this.formatJsonOrText(activeCall.request?.body)}</div>
              ` : ''}
            </div>

            <!-- 2. RESPONSE BLOCK -->
            <div class="border border-[#222227] rounded p-2.5 bg-[#121217]">
              <div class="text-emerald-400 font-bold mb-1.5 flex items-center justify-between">
                <span>RESPONSE (${activeCall.response?.status} ${activeCall.response?.status_text || ''})</span>
                <span class="text-slate-500 text-[9px]">${activeCall.response?.proto}</span>
              </div>

              <!-- Headers -->
              <div class="text-slate-500 font-semibold mb-1">Response Headers (${Object.keys(activeCall.response?.headers || {}).length}):</div>
              <div class="bg-[#0a0a0d] p-2 rounded max-h-28 overflow-y-auto text-slate-400 space-y-0.5">
                ${Object.entries(activeCall.response?.headers || {}).map(([k, v]) => `
                  <div><span class="text-slate-300 font-medium">${k}:</span> ${this.escape(v)}</div>
                `).join('')}
              </div>

              <!-- Body falls vorhanden -->
              ${activeCall.response?.body ? `
                <div class="text-slate-500 font-semibold mt-2 mb-1">Response Body:</div>
                <div class="bg-[#0a0a0d] p-2 rounded max-h-40 overflow-y-auto text-emerald-200/90 whitespace-pre-wrap">${this.formatJsonOrText(activeCall.response?.body)}</div>
              ` : ''}
            </div>
          </div>
        ` : `
          <div class="flex-1 p-6 flex items-center justify-center text-slate-500">Wähle links einen Aufruf aus</div>
        `}
      </div>
    `;
  }

  renderMetricsView() {
    const metrics = this.vuSummary?.metrics || {};
    const ttfb = metrics.ttfb || {};
    const ttr = metrics.ttr || {};
    const duration = metrics.http_req_duration || {};
    const connecting = metrics.connecting || {};
    const tls = metrics.tls_handshaking || {};

    return `
      <div class="flex-1 overflow-y-auto p-4 space-y-4 font-mono select-text bg-[#0e0e13]">
        <div class="flex items-center justify-between border-b border-[#222227] pb-2">
          <div>
            <div class="text-sm font-bold text-slate-100">Performance- und Zeiten-Protokoll</div>
            <div class="text-[10px] text-slate-500">Messwerte des letzten 1-VU Laufs mit Standalone-k6</div>
          </div>
          ${this.lastTestrunDir ? `
            <div class="text-right text-[10px] text-slate-400">
              <span class="text-slate-500">Lokaler Speicherpfad:</span><br/>
              <span class="text-indigo-400 font-bold">${this.lastTestrunDir}</span>
            </div>
          ` : ''}
        </div>

        <!-- METRIK KARTEN GRID -->
        <div class="grid grid-cols-3 gap-3">
          <!-- 1. TTFB (Time To First Byte) -->
          <div class="border border-[#222227] rounded p-3 bg-[#131318]">
            <div class="text-indigo-400 font-bold text-xs mb-1">TTFB (Time to First Byte)</div>
            <div class="text-2xl font-bold text-slate-100">${ttfb.avg_ms ?? '-'} <span class="text-xs text-slate-400 font-normal">ms (avg)</span></div>
            <div class="mt-2 text-[10px] text-slate-400 space-y-0.5 border-t border-[#1f1f26] pt-1.5">
              <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${ttfb.min_ms ?? '-'} / ${ttfb.med_ms ?? '-'} / ${ttfb.max_ms ?? '-'} ms</span></div>
              <div class="flex justify-between"><span>P90 / P95:</span> <span class="text-indigo-300">${ttfb.p90_ms ?? '-'} / ${ttfb.p95_ms ?? '-'} ms</span></div>
            </div>
          </div>

          <!-- 2. TTR (Time To Receive / Content Download) -->
          <div class="border border-[#222227] rounded p-3 bg-[#131318]">
            <div class="text-emerald-400 font-bold text-xs mb-1">TTR (Time to Receive)</div>
            <div class="text-2xl font-bold text-slate-100">${ttr.avg_ms ?? '-'} <span class="text-xs text-slate-400 font-normal">ms (avg)</span></div>
            <div class="mt-2 text-[10px] text-slate-400 space-y-0.5 border-t border-[#1f1f26] pt-1.5">
              <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${ttr.min_ms ?? '-'} / ${ttr.med_ms ?? '-'} / ${ttr.max_ms ?? '-'} ms</span></div>
              <div class="flex justify-between"><span>P90 / P95:</span> <span class="text-emerald-300">${ttr.p90_ms ?? '-'} / ${ttr.p95_ms ?? '-'} ms</span></div>
            </div>
          </div>

          <!-- 3. Gesamtdauer (Duration) -->
          <div class="border border-[#222227] rounded p-3 bg-[#131318]">
            <div class="text-sky-400 font-bold text-xs mb-1">Request Duration</div>
            <div class="text-2xl font-bold text-slate-100">${duration.avg_ms ?? '-'} <span class="text-xs text-slate-400 font-normal">ms (avg)</span></div>
            <div class="mt-2 text-[10px] text-slate-400 space-y-0.5 border-t border-[#1f1f26] pt-1.5">
              <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${duration.min_ms ?? '-'} / ${duration.med_ms ?? '-'} / ${duration.max_ms ?? '-'} ms</span></div>
              <div class="flex justify-between"><span>P90 / P95:</span> <span class="text-sky-300">${duration.p90_ms ?? '-'} / ${duration.p95_ms ?? '-'} ms</span></div>
            </div>
          </div>
        </div>

        <!-- WEITERE DETAILS & CHECKS -->
        <div class="grid grid-cols-2 gap-3 text-[11px]">
          <div class="border border-[#222227] rounded p-3 bg-[#131318] space-y-2">
            <div class="font-bold text-slate-300">Netzwerk & Verbindungen</div>
            <div class="flex justify-between text-slate-400"><span>TCP Connect (avg):</span> <span>${connecting.avg_ms ?? 0} ms</span></div>
            <div class="flex justify-between text-slate-400"><span>TLS Handshake (avg):</span> <span>${tls.avg_ms ?? 0} ms</span></div>
            <div class="flex justify-between text-slate-400"><span>Gesamte Requests:</span> <span class="text-slate-200 font-bold">${metrics.total_requests || this.vuCalls.length}</span></div>
            <div class="flex justify-between text-slate-400"><span>Fehlgeschlagene Requests:</span> <span class="${metrics.failed_requests > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400'}">${metrics.failed_requests || 0}</span></div>
          </div>

          <div class="border border-[#222227] rounded p-3 bg-[#131318] space-y-2">
            <div class="font-bold text-slate-300">Gespeicherte Testrun-Dateien</div>
            <div class="text-[10px] text-slate-400">Nur die aktuellste Instanz bleibt gespeichert:</div>
            <div class="text-[10px] space-y-1 text-indigo-300">
              <div>📄 <span class="text-slate-200">summary.json</span> (Aggregierte Metriken, TTFB, TTR)</div>
              <div>📄 <span class="text-slate-200">traffic.json</span> (${this.vuCalls.length} protokollierten Calls inkl. Headers & Bodies)</div>
              <div>📄 <span class="text-slate-200">k6_console.log</span> (Vollständiger Textauszug)</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  renderConsoleView() {
    return `
      <div id="k6-console-scroll" class="flex-1 overflow-y-auto p-3 font-mono text-[11px] space-y-0.5 text-slate-300 bg-[#0a0a0d] whitespace-pre-wrap select-text">
        ${this.vuLogs.length === 0 ? `
          <div class="text-slate-600">// Noch keine Ausgaben. Starte den Lauf über den Play-Button.</div>
        ` : this.vuLogs.map(l => this.escape(l)).join('')}
      </div>
    `;
  }

  updateCallsView() {
    // Falls nur die Calls-Liste neu gerendert werden muss
    const container = this.container?.querySelector('#panel-content-body');
    if (container) {
      container.innerHTML = this.renderBodyContent();
      if (window.lucide) window.lucide.createIcons();
      this.bindEvents();
    }
  }

  bindEvents() {
    // 1. Splitter Drag Handling
    const splitter = this.container.querySelector('#panel-splitter');
    if (splitter) {
      let isDragging = false;
      let startY = 0;
      let startHeight = this.height;

      const onMouseMove = (e) => {
        if (!isDragging) return;
        const delta = startY - e.clientY;
        const newH = Math.max(90, Math.min(window.innerHeight - 150, startHeight + delta));
        this.height = newH;
        const wrap = this.container.querySelector('#bottom-panel-wrap');
        if (wrap && !this.isCollapsed) wrap.style.height = `${newH}px`;
      };

      const onMouseUp = () => {
        if (isDragging) {
          isDragging = false;
          splitter.classList.remove('bg-indigo-500');
          document.body.style.cursor = '';
          localStorage.setItem('luprunner_panel_height', this.height);
          window.dispatchEvent(new Event('resize'));
        }
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };

      splitter.addEventListener('mousedown', (e) => {
        isDragging = true;
        startY = e.clientY;
        startHeight = this.height;
        document.body.style.cursor = 'ns-resize';
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        e.preventDefault();
      });
    }

    // 2. Tab Navigation (1-VU, Git, Telemetry, Terminals)
    this.container.querySelectorAll('.panel-tab-btn[data-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        if (e.target.closest('.btn-close-term')) return;
        this.activeTab = btn.getAttribute('data-tab');
        this.render();
      });
    });

    // 3. Subtab Navigation im 1-VU Tab
    this.container.querySelectorAll('.vu-subtab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.vuSubTab = btn.getAttribute('data-subtab');
        this.render();
      });
    });

    // 4. Klick auf einzelnen HTTP-Call
    this.container.querySelectorAll('.call-row').forEach(row => {
      row.addEventListener('click', () => {
        const idx = parseInt(row.getAttribute('data-call-idx'), 10);
        this.selectedCallIndex = idx;
        this.render();
      });
    });

    // 5. Plus: Neues Terminal öffnen
    const addBtn = this.container.querySelector('#btn-add-terminal');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        this.terminalCounter++;
        const newId = `term-${this.terminalCounter}`;
        this.terminals.push({
          id: newId,
          name: `Terminal ${this.terminalCounter}`,
          cwd: this.activeProject?.config_json?.local_disk_path || '',
          logs: [],
          cmdHistory: [],
          historyIdx: -1
        });
        this.activeTab = newId;
        this.render();
      });
    }

    // 6. Terminal Tab schließen (x)
    this.container.querySelectorAll('.btn-close-term').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const termId = btn.getAttribute('data-term-id');
        this.terminals = this.terminals.filter(t => t.id !== termId);
        if (this.activeTab === termId) {
          this.activeTab = this.terminals.length > 0 ? this.terminals[this.terminals.length - 1].id : '1vu';
        }
        this.render();
      });
    });

    // 7. Panel Ein-/Ausklappen & Schließen
    const toggleBtn = this.container.querySelector('#btn-toggle-panel');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        this.isCollapsed = !this.isCollapsed;
        this.render();
        window.dispatchEvent(new Event('resize'));
      });
    }

    const closeBtn = this.container.querySelector('#btn-close-panel');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.isCollapsed = true;
        this.render();
        window.dispatchEvent(new Event('resize'));
      });
    }

    // 8. Terminal Input Handler
    const scrollArea = this.container.querySelector('#terminal-scroll-area');
    const input = this.container.querySelector('#term-cmd-input');
    if (scrollArea && input) {
      scrollArea.addEventListener('click', () => {
        if (!window.getSelection().toString()) {
          input.focus();
        }
      });
      setTimeout(() => {
        input.focus();
        scrollArea.scrollTop = scrollArea.scrollHeight;
      }, 40);
    }

    if (input) {
      input.addEventListener('keydown', async (e) => {
        const term = this.terminals.find(t => t.id === this.activeTab);
        if (!term) return;

        if (e.key === 'Enter') {
          const cmd = input.value.trim();
          input.value = '';
          if (!cmd) return;

          term.cmdHistory.push(cmd);
          term.historyIdx = term.cmdHistory.length;
          term.logs.push({ type: 'cmd', text: `$ ${cmd}` });
          await this.executeCommand(cmd, term);
          this.render();
        }
      });
    }

    // 9. Clear Button
    const clearBtn = this.container.querySelector('#btn-clear-terminal');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (this.activeTab === '1vu') {
          this.vuLogs = [];
          this.vuCalls = [];
          this.vuSummary = null;
        } else if (this.activeTab.startsWith('term-')) {
          const term = this.terminals.find(t => t.id === this.activeTab);
          if (term) term.logs = [];
        }
        this.render();
      });
    }
  }

  async executeCommand(cmd, term) {
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch('/api/v1/terminal/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          command: cmd,
          project_id: this.activeProject?.id || null,
          cwd: term.cwd || null
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.cwd) term.cwd = data.cwd;
        if (data.stdout) term.logs.push({ type: 'out', text: data.stdout });
        if (data.stderr) term.logs.push({ type: 'err', text: data.stderr });
      }
    } catch (e) {
      term.logs.push({ type: 'err', text: `Verbindungsfehler: ${e.message}` });
    }
  }

  addSystemLog(msg) {
    if (this.activeTab === '1vu') {
      this.vuLogs.push(msg + '\n');
    } else {
      const term = this.terminals[0];
      if (term) term.logs.push({ type: 'out', text: msg });
    }
    this.render();
  }

  formatJsonOrText(content) {
    if (!content) return '';
    try {
      const parsed = typeof content === 'string' ? JSON.parse(content) : content;
      return JSON.stringify(parsed, null, 2);
    } catch (e) {
      return this.escape(content);
    }
  }

  escape(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
