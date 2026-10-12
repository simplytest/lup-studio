/**
 * Output / Terminal Panel (VS Code Style)
 * Mit 1-VU Live-Traffic-Streaming, HTTP-Calls & Metriken (TTFB, TTR),
 * lokaler Testrun-Persistenz unter 'testruns/<script>/'
 * sowie interaktivem Multi-Terminal.
 */

import { logService } from '../../services/log_service.js';
import { renderLogsTabTemplate } from './logs_tab.template.js';

export class OutputPanel {
  constructor() {
    this.isCollapsed = false;
    this.height = parseInt(localStorage.getItem('luprunner_panel_height') || '240', 10);
    this.activeTab = '1vu'; // '1vu', 'logs', 'git', 'telemetry' oder 'term-X'
    this.vuSubTab = 'protocol'; // 'protocol' (Calls), 'metrics' (TTFB/TTR), 'console' (k6 Log)
    this.activeProject = null;
    this.activeScript = null;

    // Logs & Meldungen State
    this.logsFilterLevel = 'all';
    this.logsSearchQuery = '';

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

    // Protokoll Splitter Breite (gemerkt im LocalStorage)
    this.protoListWidth = parseInt(localStorage.getItem('luprunner_proto_list_width') || '360', 10);

    // Call Inspector Tabs & Suche
    this.callDetailTab = 'response'; // 'request' oder 'response'
    this.reqSubTab = 'headers'; // 'headers', 'cookies', 'body'
    this.resSubTab = 'preview'; // 'preview', 'headers', 'cookies'
    this.responseSearchQuery = '';
    this.previewMode = 'code'; // 'code' oder 'rendered'
    this.currentResponseRawBody = '';
    this.currentRequestRawBody = '';

    // Globale Log-Funktion für Systemmeldungen
    window.outputTerminalAddLog = (msg) => this.addSystemLog(msg);

    // Globaler Shortcut zum Öffnen des Logs-Tabs
    window.openLogsPanel = () => {
      this.isCollapsed = false;
      this.activeTab = 'logs';
      this.render();
    };

    // Reagieren auf neue Log-Einträge
    logService.addListener((entry) => {
      const isSearchActive = document.activeElement?.id === 'logs-search-input';
      if (entry?.level === 'error' && this.isCollapsed) {
        this.isCollapsed = false;
      }
      this.render();
      if (isSearchActive) {
        const searchInput = this.container?.querySelector('#logs-search-input');
        if (searchInput) {
          searchInput.focus();
          searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
        }
      }
    });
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

  async stop1VuRun() {
    if (!this.is1VuRunning) {
      this.vuLogs.push(`[STOP] Kein laufender Testlauf aktiv.\n`);
      this.render();
      return;
    }

    // 1. Browser-Stream via AbortController sofort unterbrechen
    if (this.abortController) {
      try {
        this.abortController.abort();
      } catch (e) {}
      this.abortController = null;
    }

    // 2. k6 Prozess im Backend sofort beenden
    if (this.activeProject && this.activeScript) {
      const token = localStorage.getItem('luprunner_token');
      try {
        await fetch(`/api/v1/execution/stop/${this.activeProject.id}/${this.activeScript.id}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          }
        });
      } catch (e) {
        console.warn('Backend Stop Fehler:', e);
      }
    }

    this.is1VuRunning = false;
    this.vuLogs.push(`\n⏹ [ABBRUCH] Testlauf manuell durch Benutzer abgebrochen.\n`);
    this.render();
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

    this.abortController = new AbortController();
    const token = localStorage.getItem('luprunner_token');
    try {
      const response = await fetch(`/api/v1/execution/run-stream/${project.id}/${script.id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ content: scriptContent }),
        signal: this.abortController.signal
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
      if (err.name === 'AbortError') {
        // Gewollter Abbruch durch Benutzer
        return;
      }
      this.vuLogs.push(`[ERROR] Verbindungsfehler: ${err.message}\n`);
      this.vuSubTab = 'console';
    } finally {
      this.abortController = null;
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
        const placeholder = scrollEl.querySelector('.text-slate-600');
        if (placeholder) placeholder.remove();
        const lineDiv = document.createElement('div');
        lineDiv.className = event.is_stderr ? 'text-amber-400' : 'text-slate-300';
        lineDiv.textContent = event.text;
        scrollEl.appendChild(lineDiv);
        scrollEl.scrollTop = scrollEl.scrollHeight;
      }
      const logTabBtn = this.container?.querySelector('[data-subtab="console"]');
      if (logTabBtn) {
        logTabBtn.textContent = `k6 Konsole (${this.vuLogs.length} Zeilen)`;
      }
    } else if (event.type === 'call') {
      this.vuCalls.push(event.call);
      if (this.vuCalls.length === 1) {
        this.selectedCallIndex = 1;
      }
      const protoTabBtn = this.container?.querySelector('[data-subtab="protocol"]');
      if (protoTabBtn) {
        protoTabBtn.textContent = `HTTP Protokoll (${this.vuCalls.length})`;
      }
      const mainBadge = this.container?.querySelector('[data-tab="1vu"] span.badge');
      if (mainBadge) {
        mainBadge.textContent = this.vuCalls.length;
      }
      if (this.activeTab === '1vu' && this.vuSubTab === 'protocol') {
        this.updateCallsView();
      }
    } else if (event.type === 'done') {
      this.vuSummary = event.summary;
      this.lastTestrunDir = event.testrun_dir || this.lastTestrunDir;
      this.vuLogs.push(`\n[FERTIG] Testlauf abgeschlossen mit Exit-Code ${event.exit_code}.\n`);
      this.vuLogs.push(`[SAVED] Ergebnisse & Protokolldaten lokal gesichert: ${this.lastTestrunDir}\n`);

      window.dispatchEvent(new CustomEvent('luprunner:testrun_completed', {
        detail: {
          project_id: this.activeProject?.id,
          script_id: this.activeScript?.id,
          script_name: event.summary?.script_name || this.activeScript?.name,
          exit_code: event.exit_code,
          summary: event.summary
        }
      }));

      this.render();
    } else if (event.type === 'error') {
      this.vuLogs.push(`[FEHLER] ${event.message}\n`);
      this.render();
    }
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    const allSystemLogs = logService.getLogs();
    const systemErrorCount = allSystemLogs.filter(l => l.level === 'error').length;

    this.container.innerHTML = `
      <div id="bottom-panel-wrap" class="bg-[var(--bg-app)] border-t border-[var(--border-color)] flex flex-col select-none relative" style="height: ${this.isCollapsed ? '32px' : this.height + 'px'}">
        <!-- 1. SPLITTER (DRAG HANDLE ZUM VERGRÖSSERN) -->
        <div id="panel-splitter" class="h-1.5 w-full bg-transparent hover:bg-indigo-500/50 cursor-ns-resize shrink-0 absolute -top-1 left-0 z-30 transition-colors" title="Klicken und ziehen, um die Leiste zu vergrößern"></div>

        <!-- 2. PANEL HEADER & TABS -->
        <div class="h-8 px-2 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between text-xs shrink-0 z-10">
          <!-- Terminal Tabs Liste -->
          <div class="flex items-center space-x-1 overflow-x-auto no-scrollbar h-full">
            <!-- 1-VU Output Tab -->
            <button class="tab ${this.activeTab === '1vu' ? 'is-active' : ''}" data-tab="1vu">
              <i data-lucide="${this.is1VuRunning ? 'loader-2' : 'play-circle'}" class="w-3.5 h-3.5 ${this.is1VuRunning ? 'animate-spin text-amber-400' : ''}"></i>
              <span>1-VU Output</span>
              ${this.vuCalls.length > 0 ? `<span class="badge badge-indigo">${this.vuCalls.length}</span>` : ''}
            </button>

            <!-- Logs & Meldungen Tab -->
            <button class="tab ${this.activeTab === 'logs' ? 'is-active' : ''}" data-tab="logs" title="Systemmeldungen, Toaster-Events & Fehlerprotokoll">
              <i data-lucide="scroll-text" class="w-3.5 h-3.5 ${systemErrorCount > 0 ? 'text-rose-400' : 'text-indigo-400'}"></i>
              <span>Logs</span>
              ${systemErrorCount > 0 ? `<span class="badge badge-rose text-[9px] py-0 px-1 font-mono">${systemErrorCount}</span>` : (allSystemLogs.length > 0 ? `<span class="badge badge-slate text-[9px] py-0 px-1 font-mono">${allSystemLogs.length}</span>` : '')}
            </button>

            <!-- Git Tab -->
            <button class="tab ${this.activeTab === 'git' ? 'is-active' : ''}" data-tab="git">
              <i data-lucide="git-commit" class="w-3.5 h-3.5"></i>
              <span>Git</span>
            </button>

            <!-- Cluster Telemetry Tab -->
            <button class="tab ${this.activeTab === 'telemetry' ? 'is-active' : ''}" data-tab="telemetry">
              <i data-lucide="activity" class="w-3.5 h-3.5"></i>
              <span>Cluster</span>
            </button>

            <!-- Trenner zu Terminals -->
            <div class="h-3 w-[1px] bg-[var(--border-color)] mx-1"></div>

            <!-- Interaktive Workspace-Terminal-Tabs -->
            ${this.terminals.map(term => `
              <div class="tab ${this.activeTab === term.id ? 'is-active' : ''} group" data-tab="${term.id}">
                <i data-lucide="terminal" class="w-3 h-3 text-emerald-500"></i>
                <span>${term.name}</span>
                <button class="btn btn-icon btn-close-term p-0.5 hover:text-rose-400 ml-1" data-term-id="${term.id}" title="Terminal schließen">
                  <i data-lucide="x" class="w-2.5 h-2.5"></i>
                </button>
              </div>
            `).join('')}
          </div>

          <!-- Rechte Aktionen (Clear, Plus für weiteres Terminal, Collapse, Close) -->
          <div class="flex items-center space-x-1 shrink-0 ml-2">
            <!-- CLEAR -->
            <button id="btn-clear-terminal" class="btn btn-icon" title="Ausgabe leeren">
              <i data-lucide="trash" class="w-3.5 h-3.5"></i>
            </button>
            <!-- PLUS (Neues Terminal) -->
            <button id="btn-add-terminal" class="btn btn-icon text-emerald-400" title="Neues Workspace-Terminal öffnen (+)">
              <i data-lucide="plus" class="w-3.5 h-3.5 text-emerald-400"></i>
            </button>
            <div class="h-3 w-[1px] bg-[#27272a] mx-0.5"></div>
            <!-- MINIMIEREN / AUFKLAPPEN -->
            <button id="btn-toggle-panel" class="btn btn-icon" title="${this.isCollapsed ? 'Panel aufklappen' : 'Panel ausblenden'}">
              <i data-lucide="${this.isCollapsed ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
            </button>
            <!-- SCHLIESSEN -->
            <button id="btn-close-panel" class="btn btn-icon" title="Panel schließen">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <!-- 3. PANEL CONTENT BODY -->
        <div id="panel-content-body" class="flex-1 overflow-hidden flex flex-col bg-[var(--bg-app)] select-text font-mono text-[11px] ${this.isCollapsed ? 'hidden' : ''}">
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

    if (this.activeTab === 'logs') {
      return this.renderLogsTab();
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

  renderLogsTab() {
    const allLogs = logService.getLogs();
    const filtered = logService.getFilteredLogs({
      level: this.logsFilterLevel,
      query: this.logsSearchQuery
    });
    const counts = {
      all: allLogs.length,
      error: allLogs.filter(l => l.level === 'error').length,
      warning: allLogs.filter(l => l.level === 'warning').length,
      info: allLogs.filter(l => l.level === 'info').length,
      success: allLogs.filter(l => l.level === 'success').length,
    };

    return renderLogsTabTemplate({
      logs: filtered,
      activeLevel: this.logsFilterLevel,
      searchQuery: this.logsSearchQuery,
      counts
    });
  }

  render1VuTab() {
    const activeCall = this.vuCalls.find(c => c.call_index === this.selectedCallIndex) || this.vuCalls[0];

    return `
      <div class="flex-1 flex flex-col h-full overflow-hidden">
        <!-- 1-VU SUB-NAVIGATION & RUN-STATUS -->
        <div class="h-7 px-3 bg-[#131317] border-b border-[#222227] flex items-center justify-between text-xs shrink-0">
          <div class="flex items-center space-x-1 h-full">
            <button class="tab ${this.vuSubTab === 'protocol' ? 'is-active' : ''}" data-subtab="protocol">
              HTTP Protokoll (${this.vuCalls.length})
            </button>
            <button class="tab ${this.vuSubTab === 'metrics' ? 'is-active' : ''}" data-subtab="metrics">
              Zeiten & Metriken (TTFB / TTR)
            </button>
            <button class="tab ${this.vuSubTab === 'console' ? 'is-active' : ''}" data-subtab="console">
              k6 Konsole (${this.vuLogs.length} Zeilen)
            </button>
          </div>

          <div class="flex items-center space-x-2 text-[10px]">
            ${this.is1VuRunning ? `
              <span class="flex items-center text-amber-400 font-bold mr-1">
                <span class="w-2 h-2 rounded-full bg-amber-400 animate-ping mr-1.5"></span>
                k6 1-VU aktiv...
              </span>
              <button id="btn-stop-vu-inline" class="btn btn-sm is-error" title="Testlauf sofort abbrechen (Shift+F5)">
                <i data-lucide="square" class="w-2.5 h-2.5 fill-current"></i>
                <span>Abbrechen</span>
              </button>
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

  parseRequestCookies(headers = {}) {
    let cookieHeader = '';
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === 'cookie') {
        cookieHeader = v;
        break;
      }
    }
    if (!cookieHeader) return [];

    return cookieHeader.split(';').map(part => {
      const trimmed = part.trim();
      if (!trimmed) return null;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) {
        return { name: trimmed, value: '' };
      }
      return {
        name: trimmed.substring(0, eqIdx).trim(),
        value: trimmed.substring(eqIdx + 1).trim()
      };
    }).filter(Boolean);
  }

  parseResponseCookies(headers = {}) {
    const rawCookies = [];
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === 'set-cookie') {
        const lines = String(v).split('\n');
        for (const line of lines) {
          if (line.trim()) rawCookies.push(line.trim());
        }
      }
    }
    if (rawCookies.length === 0) return [];

    return rawCookies.map(raw => {
      const parts = raw.split(';').map(p => p.trim());
      if (parts.length === 0) return null;
      const first = parts[0];
      const eqIdx = first.indexOf('=');
      const name = eqIdx !== -1 ? first.substring(0, eqIdx).trim() : first;
      const value = eqIdx !== -1 ? first.substring(eqIdx + 1).trim() : '';

      let domain = '';
      let path = '';
      let expires = '';
      let maxAge = '';
      let sameSite = '';
      let isSecure = false;
      let isHttpOnly = false;

      for (let i = 1; i < parts.length; i++) {
        const p = parts[i];
        const pEq = p.indexOf('=');
        const attrKey = (pEq !== -1 ? p.substring(0, pEq) : p).toLowerCase().trim();
        const attrVal = pEq !== -1 ? p.substring(pEq + 1).trim() : '';

        if (attrKey === 'domain') domain = attrVal;
        else if (attrKey === 'path') path = attrVal;
        else if (attrKey === 'expires') expires = attrVal;
        else if (attrKey === 'max-age') maxAge = attrVal;
        else if (attrKey === 'samesite') sameSite = attrVal;
        else if (attrKey === 'secure') isSecure = true;
        else if (attrKey === 'httponly') isHttpOnly = true;
      }

      return {
        name,
        value,
        domain,
        path,
        expires: expires || (maxAge ? `Max-Age: ${maxAge}s` : ''),
        sameSite,
        isSecure,
        isHttpOnly,
        raw
      };
    }).filter(Boolean);
  }

  highlightSearch(text, query) {
    if (!text) return '';
    const escapedText = this.escape(text);
    if (!query) return escapedText;
    const escapedQuery = this.escape(query);
    try {
      const regex = new RegExp(`(${escapedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      return escapedText.replace(regex, '<mark class="bg-amber-400 text-slate-900 font-bold px-0.5 rounded">$1</mark>');
    } catch (e) {
      return escapedText;
    }
  }

  countMatches(text, query) {
    if (!text || !query) return 0;
    try {
      const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      const matches = String(text).match(regex);
      return matches ? matches.length : 0;
    } catch (e) {
      return 0;
    }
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
            <button class="btn btn-sm is-error mt-2 font-mono" onclick="document.querySelector('[data-subtab=console]')?.click()">
              k6 Konsole anzeigen
            </button>
          ` : ''}
        </div>
      `;
    }

    const currentCall = activeCall || this.vuCalls.find(c => c.call_index === this.selectedCallIndex) || this.vuCalls[0];
    const status = currentCall?.response?.status || 0;
    const isOk = status >= 200 && status < 400;
    const method = currentCall?.request?.method || 'GET';
    const methodColor = method === 'GET' ? 'text-sky-400' : method === 'POST' ? 'text-emerald-400' : method === 'DELETE' ? 'text-rose-400' : 'text-amber-400';

    const reqHeaders = currentCall?.request?.headers || {};
    const reqHeadersList = Object.entries(reqHeaders);
    const reqCookies = this.parseRequestCookies(reqHeaders);
    const hasReqBody = !!currentCall?.request?.body;

    const resHeaders = currentCall?.response?.headers || {};
    const resHeadersList = Object.entries(resHeaders);
    const resCookies = this.parseResponseCookies(resHeaders);
    const resBody = currentCall?.response?.body || '';

    // Suchergebnis-Zähler für Response
    const searchQuery = (this.responseSearchQuery || '').trim().toLowerCase();
    let searchMatchesCount = null;
    if (searchQuery) {
      let bodyMatches = this.countMatches(resBody, searchQuery);
      let headerMatches = resHeadersList.filter(([k, v]) => k.toLowerCase().includes(searchQuery) || String(v).toLowerCase().includes(searchQuery)).length;
      let cookieMatches = resCookies.filter(c => c.name.toLowerCase().includes(searchQuery) || c.value.toLowerCase().includes(searchQuery)).length;
      searchMatchesCount = bodyMatches + headerMatches + cookieMatches;
    }

    return `
      <!-- GESAMTE PROTOKOLL-ANSICHT (2-SPALTIG MIT SPLITTER) -->
      <div class="flex-1 flex overflow-hidden w-full h-full">
        <!-- 1. LINKE SPALTE: CALLS LISTE -->
        <div id="proto-calls-col" class="proto-calls-col flex flex-col overflow-hidden shrink-0" style="width: ${this.protoListWidth}px;">
          <div class="px-2.5 py-1.5 proto-pane-header text-[10px] font-bold flex items-center justify-between shrink-0">
            <span class="flex items-center gap-1.5">
              <i data-lucide="radio" class="w-3 h-3 text-indigo-400"></i>
              <span>HTTP-Aufrufe</span>
            </span>
            <span class="font-normal opacity-70 font-mono">${this.vuCalls.length} Requests</span>
          </div>
          <div class="flex-1 overflow-y-auto divide-y divide-[#1e1e24] select-none" id="calls-list-container">
            ${this.vuCalls.map(c => {
              const isSelected = c.call_index === (currentCall?.call_index || 1);
              const cStatus = c.response?.status || 0;
              const cIsOk = cStatus >= 200 && cStatus < 400;
              const cMethod = c.request?.method || 'GET';
              const cMethodColor = cMethod === 'GET' ? 'text-sky-400' : cMethod === 'POST' ? 'text-emerald-400' : cMethod === 'DELETE' ? 'text-rose-400' : 'text-amber-400';

              return `
                <div class="call-row px-2.5 py-1.5 flex items-center justify-between cursor-pointer transition ${isSelected ? 'active bg-indigo-950/60 border-l-2 border-indigo-400 text-slate-100' : 'hover:bg-slate-900/60 text-slate-300'}" data-call-idx="${c.call_index}">
                  <div class="flex items-center space-x-2 truncate">
                    <span class="text-slate-500 font-mono text-[9px] w-4">${c.call_index}</span>
                    <span class="font-bold text-[10px] ${cMethodColor}">${cMethod}</span>
                    <span class="truncate text-[11px] font-mono" title="${this.escape(c.request?.url)}">${this.escape(c.request?.url || '/')}</span>
                  </div>
                  <div class="flex items-center space-x-2 shrink-0 text-[10px] font-mono">
                    <span class="badge ${cIsOk ? 'badge-emerald' : 'badge-rose'} font-bold">
                      ${cStatus || 'ERR'}
                    </span>
                    <span class="text-slate-400">${c.duration_ms}ms</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- 2. RESIZER SPLITTER (HORIZONTAL RESIZING) -->
        <div id="proto-col-splitter" title="Klicken & ziehen, um Spaltenbreite anzupassen"></div>

        <!-- 3. RECHTE SPALTE: DETAILS & INSPECTOR IN TABS -->
        <div class="flex-1 flex flex-col overflow-hidden proto-inspector-col min-w-0">
          ${currentCall ? `
            <!-- CALL HEADER BAR (URL, METHOD, STATUS, DAUER) -->
            <div class="h-8 px-3 proto-pane-header flex items-center justify-between text-xs shrink-0">
              <div class="flex items-center space-x-2 truncate min-w-0 mr-2">
                <span class="opacity-60 font-mono text-[10px]">#${currentCall.call_index}</span>
                <span class="font-bold text-[11px] ${methodColor}">${method}</span>
                <span class="truncate text-[11px] font-mono select-all" title="${this.escape(currentCall.request?.url)}">${this.escape(currentCall.request?.url)}</span>
                <button class="btn-copy-content p-0.5 hover:opacity-100 opacity-60 rounded transition shrink-0 cursor-pointer" data-copy-text="${this.escape(currentCall.request?.url)}" title="URL kopieren">
                  <i data-lucide="copy" class="w-3 h-3"></i>
                </button>
              </div>
              <div class="flex items-center space-x-2 shrink-0 font-mono text-[10px]">
                <span class="badge ${isOk ? 'badge-emerald' : 'badge-rose'} font-bold">${status || 'ERR'}</span>
                <span class="opacity-70">${currentCall.duration_ms}ms</span>
                <span class="opacity-60">${currentCall.response?.proto || currentCall.request?.proto || 'HTTP/1.1'}</span>
              </div>
            </div>

            <!-- HAUPT-TABS (REQUEST VS RESPONSE) + SUCHE -->
            <div class="h-8 px-2 proto-pane-nav flex items-center justify-between text-xs shrink-0">
              <!-- TABS -->
              <div class="flex items-center space-x-1">
                <button class="tab ${this.callDetailTab === 'request' ? 'is-active' : ''}" data-call-tab="request">
                  <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i>
                  <span>Request</span>
                  <span class="text-[9px] opacity-70 font-mono">(${reqHeadersList.length} Hdr${reqCookies.length > 0 ? `, ${reqCookies.length} Ck` : ''})</span>
                </button>
                <button class="tab ${this.callDetailTab === 'response' ? 'is-active' : ''}" data-call-tab="response">
                  <i data-lucide="arrow-down-left" class="w-3.5 h-3.5"></i>
                  <span>Response</span>
                  <span class="badge ${isOk ? 'is-success' : 'is-error'} text-[9px] py-0">${status || 'ERR'}</span>
                </button>
              </div>

              <!-- SUCHE FÜR RESPONSE -->
              ${this.callDetailTab === 'response' ? `
                <div class="flex items-center space-x-1.5">
                  <div class="relative flex items-center">
                    <i data-lucide="search" class="w-3 h-3 text-slate-400 absolute left-2 pointer-events-none"></i>
                    <input type="text" id="resp-search-input" value="${this.escape(this.responseSearchQuery)}" placeholder="In Response suchen..." class="field rounded pl-7 pr-6 py-0.5 text-[10px] font-mono w-48">
                    ${this.responseSearchQuery ? `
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
              ${this.callDetailTab === 'request' ? `
                <!-- REQUEST SUB-TABS (HEADERS / COOKIES / BODY) -->
                <div class="h-7 px-3 flex items-center space-x-1 shrink-0 bg-[#16161b] border-b border-[#222227]">
                  <button class="tab ${this.reqSubTab === 'headers' ? 'is-active' : ''}" data-req-subtab="headers">
                    Header (${reqHeadersList.length})
                  </button>
                  <button class="tab ${this.reqSubTab === 'cookies' ? 'is-active' : ''}" data-req-subtab="cookies">
                    Cookies (${reqCookies.length})
                  </button>
                  ${hasReqBody ? `
                    <button class="tab ${this.reqSubTab === 'body' ? 'is-active' : ''}" data-req-subtab="body">
                      Payload / Body
                    </button>
                  ` : ''}
                </div>

                <div class="flex-1 overflow-y-auto p-3 font-mono text-[11px] select-text">
                  ${this.reqSubTab === 'headers' ? this.renderRequestHeaders(reqHeadersList) : ''}
                  ${this.reqSubTab === 'cookies' ? this.renderRequestCookies(reqCookies) : ''}
                  ${this.reqSubTab === 'body' ? this.renderRequestBody(currentCall.request?.body) : ''}
                </div>
              ` : `
                <!-- RESPONSE SUB-TABS (PREVIEW / HEADERS / COOKIES) -->
                <div class="h-7 px-3 flex items-center justify-between shrink-0 bg-[#16161b] border-b border-[#222227]">
                  <div class="flex items-center space-x-1 h-full">
                    <button class="tab ${this.resSubTab === 'preview' ? 'is-active' : ''}" data-res-subtab="preview">
                      Preview / Body
                    </button>
                    <button class="tab ${this.resSubTab === 'headers' ? 'is-active' : ''}" data-res-subtab="headers">
                      Header (${resHeadersList.length})
                    </button>
                    <button class="tab ${this.resSubTab === 'cookies' ? 'is-active' : ''}" data-res-subtab="cookies">
                      Cookies (${resCookies.length})
                    </button>
                  </div>
                </div>

                <div class="flex-1 overflow-y-auto p-3 font-mono text-[11px] select-text">
                  ${this.resSubTab === 'preview' ? this.renderResponsePreview(resBody, searchQuery, currentCall.response?.headers?.['Content-Type'] || currentCall.response?.headers?.['content-type']) : ''}
                  ${this.resSubTab === 'headers' ? this.renderResponseHeaders(resHeadersList, searchQuery) : ''}
                  ${this.resSubTab === 'cookies' ? this.renderResponseCookies(resCookies, searchQuery) : ''}
                </div>
              `}
            </div>
          ` : `
            <div class="flex-1 p-6 flex items-center justify-center opacity-60">Wähle links einen Aufruf aus</div>
          `}
        </div>
      </div>
    `;
  }

  renderRequestHeaders(headersList) {
    if (!headersList || headersList.length === 0) {
      return '<div class="text-slate-500 p-3">Keine Request-Headers vorhanden.</div>';
    }
    return `
      <div class="proto-table-wrap">
        <table class="proto-kv-table">
          <thead>
            <tr>
              <th class="w-1/3">Header-Name</th>
              <th>Wert</th>
            </tr>
          </thead>
          <tbody>
            ${headersList.map(([k, v]) => `
              <tr>
                <td class="proto-kv-key font-bold text-slate-200">${this.escape(k)}</td>
                <td class="proto-kv-val text-slate-400 select-all">${this.escape(v)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  renderRequestCookies(cookies) {
    if (!cookies || cookies.length === 0) {
      return `
        <div class="p-6 text-center text-slate-500 space-y-2">
          <i data-lucide="cookie" class="w-8 h-8 text-slate-600 mx-auto"></i>
          <div>Keine Cookies im Request übertragen</div>
          <div class="text-[10px] text-slate-400">Dieser Aufruf enthält keinen 'Cookie' Request-Header.</div>
        </div>
      `;
    }
    return `
      <div class="proto-table-wrap">
        <table class="proto-kv-table">
          <thead>
            <tr>
              <th class="w-1/3">Cookie-Name</th>
              <th>Wert</th>
            </tr>
          </thead>
          <tbody>
            ${cookies.map(c => `
              <tr>
                <td class="proto-kv-key text-amber-300 font-bold">${this.escape(c.name)}</td>
                <td class="proto-kv-val text-slate-300 select-all">${this.escape(c.value)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  renderRequestBody(body) {
    this.currentRequestRawBody = body || '';
    if (!body) {
      return '<div class="opacity-60 p-3">Kein Request-Payload vorhanden.</div>';
    }
    const formatted = this.formatJsonOrText(body);
    return `
      <div class="space-y-2">
        <div class="flex items-center justify-between text-xs opacity-70">
          <span>Payload-Inhalt</span>
          <button class="btn btn-secondary btn-sm" id="btn-copy-req-body">
            <i data-lucide="copy" class="w-3 h-3"></i>
            <span>Kopieren</span>
          </button>
        </div>
        <pre class="proto-code-box p-3 rounded text-amber-200/90 whitespace-pre-wrap overflow-x-auto leading-relaxed max-h-[500px] select-text">${formatted}</pre>
      </div>
    `;
  }

  isBinaryData(body, contentType = '') {
    if (!body) return false;
    const ct = (contentType || '').toLowerCase();
    if (ct.includes('image/') && !ct.includes('svg')) return true;
    if (ct.includes('audio/') || ct.includes('video/') || ct.includes('font/') || 
        ct.includes('application/octet-stream') || ct.includes('application/pdf') || 
        ct.includes('application/zip') || ct.includes('application/gzip')) {
      return true;
    }
    // Gzip magic number (0x1f 0x8b) oder Bildsignaturen
    if (body.startsWith('\x1f\x8b') || body.startsWith('\x89PNG') || body.startsWith('GIF8') || body.startsWith('\xff\xd8\xff')) {
      return true;
    }
    // Pruefe auf nicht druckbare Zeichen oder Unicode-Ersatzzeichen \ufffd
    let nonPrintable = 0;
    const sampleLen = Math.min(body.length, 500);
    for (let i = 0; i < sampleLen; i++) {
      const code = body.charCodeAt(i);
      if (code === 0 || code === 65533 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) {
        nonPrintable++;
      }
    }
    return (nonPrintable / sampleLen) > 0.08;
  }

  renderBinaryView(body, contentType = '') {
    const ct = (contentType || 'application/octet-stream').toLowerCase();
    const byteLength = new Blob([body]).size;
    const sizeStr = byteLength > 1024 ? `${(byteLength / 1024).toFixed(1)} KB` : `${byteLength} B`;
    const isGzip = body.startsWith('\x1f\x8b') || ct.includes('gzip') || ct.includes('zip');

    // Erzeuge einen sauberen Hex-Dump der ersten 256 Bytes
    const sample = body.slice(0, 256);
    let hexDump = '';
    for (let i = 0; i < sample.length; i += 16) {
      const slice = sample.slice(i, i + 16);
      const hexPart = Array.from(slice).map(ch => ch.charCodeAt(0).toString(16).padStart(2, '0')).join(' ');
      const asciiPart = Array.from(slice).map(ch => {
        const c = ch.charCodeAt(0);
        return (c >= 32 && c <= 126) ? ch : '.';
      }).join('');
      hexDump += `${i.toString(16).padStart(4, '0')}  ${hexPart.padEnd(48, ' ')}  |${this.escape(asciiPart)}|\n`;
    }

    return `
      <div class="space-y-3">
        <div class="p-3 rounded border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs flex items-start gap-2.5">
          <i data-lucide="binary" class="w-4 h-4 text-amber-400 shrink-0 mt-0.5"></i>
          <div>
            <div class="font-bold text-amber-300">Binärdaten erkannt (${this.escape(ct || 'Binary')})</div>
            <div class="text-[11px] text-amber-200/80 mt-0.5">
              ${isGzip ? 'Diese Antwort wurde vom Server komprimiert übertragen (GZIP). Roh-Binärdaten können nicht als HTML gerendert werden. Für neue Testläufe wird automatisch Klartext (Accept-Encoding: identity) angefordert.' : 'Diese Antwort enthält Binärdaten und kann nicht als HTML-Text gerendert werden.'}
            </div>
          </div>
        </div>

        <div class="flex items-center justify-between text-xs opacity-70">
          <div class="flex items-center space-x-2">
            <span class="badge badge-amber font-mono">BINÄR</span>
            <span class="badge badge-slate">${this.escape(ct)}</span>
            <span class="opacity-70 font-mono text-[10px]">${sizeStr} (${body.length} Bytes)</span>
          </div>
          <button class="btn btn-secondary btn-sm" id="btn-copy-resp-body">
            <i data-lucide="copy" class="w-3 h-3"></i>
            <span>Rohdaten kopieren</span>
          </button>
        </div>

        <div class="space-y-1">
          <div class="text-[10px] font-bold opacity-70 uppercase tracking-wider font-mono">Hex-Dump (Erste ${sample.length} Bytes):</div>
          <pre class="proto-code-box p-3 rounded text-[11px] text-amber-200/90 whitespace-pre overflow-x-auto leading-relaxed select-text font-mono">${hexDump}</pre>
        </div>
      </div>
    `;
  }

  renderResponsePreview(body, query = '', contentType = '') {
    this.currentResponseRawBody = body || '';
    if (!body) {
      return `
        <div class="p-6 text-center opacity-60 space-y-2">
          <i data-lucide="file-text" class="w-8 h-8 opacity-40 mx-auto"></i>
          <div>Kein Response Body empfangen</div>
          <div class="text-[10px] opacity-70">Die Antwort des Servers enthält keinen Body (z. B. 204 No Content oder 304 Not Modified).</div>
        </div>
      `;
    }

    // Wenn Binärdaten erkannt werden, in die spezialisierte Binär-/Hex-Vorschau umwandeln
    if (this.isBinaryData(body, contentType)) {
      return this.renderBinaryView(body, contentType);
    }

    let isJson = false;
    let formattedText = body;
    try {
      const parsed = JSON.parse(body);
      formattedText = JSON.stringify(parsed, null, 2);
      isJson = true;
    } catch (e) {
      // not json
    }

    const isHtml = !isJson && (body.includes('<html') || body.includes('<!DOCTYPE') || body.includes('<body') || body.includes('<div') || body.includes('<p'));
    const byteLength = new Blob([body]).size;
    const sizeStr = byteLength > 1024 ? `${(byteLength / 1024).toFixed(1)} KB` : `${byteLength} B`;
    const highlightedContent = query ? this.highlightSearch(formattedText, query) : this.escape(formattedText);

    return `
      <div class="space-y-2">
        <div class="flex items-center justify-between text-xs opacity-70">
          <div class="flex items-center space-x-2">
            <span class="badge ${isJson ? 'badge-indigo' : isHtml ? 'badge-emerald' : 'badge-slate'}">${isJson ? 'JSON' : isHtml ? 'HTML' : 'Text'}</span>
            <span class="opacity-70 font-mono text-[10px]">${sizeStr} (${body.length} Zeichen)</span>

            ${isHtml ? `
              <div class="flex items-center space-x-1 proto-mode-switcher rounded p-0.5 ml-2">
                <button class="proto-mode-btn px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition ${this.previewMode === 'code' ? 'active font-bold' : ''}" id="btn-preview-mode-code">
                  Code
                </button>
                <button class="proto-mode-btn px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer transition ${this.previewMode === 'rendered' ? 'active font-bold' : ''}" id="btn-preview-mode-rendered">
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

        ${isHtml && this.previewMode === 'rendered' ? `
          <div class="bg-white rounded border border-[#222227] overflow-hidden" style="height: 480px;">
            <iframe id="resp-rendered-frame" class="w-full h-full border-0" sandbox="allow-same-origin"></iframe>
          </div>
        ` : `
          <pre class="proto-code-box p-3 rounded text-emerald-200/90 whitespace-pre-wrap overflow-x-auto leading-relaxed max-h-[500px] select-text">${highlightedContent}</pre>
        `}
      </div>
    `;
  }

  renderResponseHeaders(headersList, query = '') {
    if (!headersList || headersList.length === 0) {
      return '<div class="text-slate-500 p-3">Keine Response-Headers empfangen.</div>';
    }

    let filtered = headersList;
    if (query) {
      filtered = headersList.filter(([k, v]) => k.toLowerCase().includes(query) || String(v).toLowerCase().includes(query));
      if (filtered.length === 0) {
        return `<div class="text-slate-500 p-4 text-center">Keine Header entsprechen dem Suchbegriff '${this.escape(query)}'.</div>`;
      }
    }

    return `
      <div class="proto-table-wrap">
        <table class="proto-kv-table">
          <thead>
            <tr>
              <th class="w-1/3">Header-Name</th>
              <th>Wert</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map(([k, v]) => `
              <tr>
                <td class="proto-kv-key font-bold text-slate-200">${query ? this.highlightSearch(k, query) : this.escape(k)}</td>
                <td class="proto-kv-val text-slate-400 select-all">${query ? this.highlightSearch(String(v), query) : this.escape(v)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  renderResponseCookies(cookies, query = '') {
    if (!cookies || cookies.length === 0) {
      return `
        <div class="p-6 text-center text-slate-500 space-y-2">
          <i data-lucide="cookie" class="w-8 h-8 text-slate-600 mx-auto"></i>
          <div>Keine Cookies in dieser Response gesetzt</div>
          <div class="text-[10px] text-slate-400">Die Antwort enthält keine 'Set-Cookie' Header.</div>
        </div>
      `;
    }

    let filtered = cookies;
    if (query) {
      filtered = cookies.filter(c => c.name.toLowerCase().includes(query) || c.value.toLowerCase().includes(query) || (c.domain && c.domain.toLowerCase().includes(query)));
      if (filtered.length === 0) {
        return `<div class="text-slate-500 p-4 text-center">Keine Cookies entsprechen dem Suchbegriff '${this.escape(query)}'.</div>`;
      }
    }

    return `
      <div class="proto-table-wrap">
        <table class="proto-kv-table">
          <thead>
            <tr>
              <th class="w-1/4">Name</th>
              <th>Wert</th>
              <th>Domain / Pfad</th>
              <th>Gültigkeit</th>
              <th class="w-28 text-right">Flags</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map(c => `
              <tr>
                <td class="proto-kv-key text-emerald-400 font-bold">${query ? this.highlightSearch(c.name, query) : this.escape(c.name)}</td>
                <td class="proto-kv-val text-slate-300 select-all font-mono">${query ? this.highlightSearch(c.value, query) : this.escape(c.value)}</td>
                <td class="proto-kv-val text-slate-400 text-[10px]">
                  ${c.domain ? `<div><span class="text-slate-500">Domain:</span> ${this.escape(c.domain)}</div>` : ''}
                  ${c.path ? `<div><span class="text-slate-500">Pfad:</span> ${this.escape(c.path)}</div>` : ''}
                </td>
                <td class="proto-kv-val text-slate-400 text-[10px]">${this.escape(c.expires || 'Session')}</td>
                <td class="proto-kv-val text-right">
                  <div class="flex items-center justify-end gap-1">
                    ${c.isHttpOnly ? '<span class="badge badge-indigo text-[8px] px-1 py-0" title="HttpOnly">HttpOnly</span>' : ''}
                    ${c.isSecure ? '<span class="badge badge-emerald text-[8px] px-1 py-0" title="Secure">Secure</span>' : ''}
                    ${c.sameSite ? `<span class="badge badge-slate text-[8px] px-1 py-0" title="SameSite">${this.escape(c.sameSite)}</span>` : ''}
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  renderMetricsView() {
    const metrics = this.vuSummary?.metrics || {};
    const ttfb = metrics.ttfb || {};
    const ttr = metrics.ttr || {};
    const duration = metrics.http_req_duration || {};
    const groupDuration = metrics.group_duration || {};
    const groups = metrics.groups || [];
    const connecting = metrics.connecting || {};
    const tls = metrics.tls_handshaking || {};

    const maxGroupAvg = groups.length > 0 ? Math.max(...groups.map(g => g.avg_ms || 0), 1) : 1;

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
        <div class="grid grid-cols-4 gap-3">
          <!-- 1. TTFB (Time To First Byte) -->
          <div class="panel p-3">
            <div class="text-indigo-400 font-bold text-xs mb-1">TTFB (First Byte)</div>
            <div class="text-2xl font-bold">${ttfb.avg_ms ?? '-'} <span class="text-xs text-slate-400 font-normal">ms (avg)</span></div>
            <div class="mt-2 text-[10px] text-slate-400 space-y-0.5 border-t border-[var(--border-color)] pt-1.5">
              <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${ttfb.min_ms ?? '-'} / ${ttfb.med_ms ?? '-'} / ${ttfb.max_ms ?? '-'} ms</span></div>
              <div class="flex justify-between"><span>P90 / P95:</span> <span class="text-indigo-400 font-medium">${ttfb.p90_ms ?? '-'} / ${ttfb.p95_ms ?? '-'} ms</span></div>
            </div>
          </div>

          <!-- 2. TTR (Time To Receive / Content Download) -->
          <div class="panel p-3">
            <div class="text-emerald-500 font-bold text-xs mb-1">TTR (Receive)</div>
            <div class="text-2xl font-bold">${ttr.avg_ms ?? '-'} <span class="text-xs text-slate-400 font-normal">ms (avg)</span></div>
            <div class="mt-2 text-[10px] text-slate-400 space-y-0.5 border-t border-[var(--border-color)] pt-1.5">
              <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${ttr.min_ms ?? '-'} / ${ttr.med_ms ?? '-'} / ${ttr.max_ms ?? '-'} ms</span></div>
              <div class="flex justify-between"><span>P90 / P95:</span> <span class="text-emerald-500 font-medium">${ttr.p90_ms ?? '-'} / ${ttr.p95_ms ?? '-'} ms</span></div>
            </div>
          </div>

          <!-- 3. Gesamtdauer (Duration) -->
          <div class="panel p-3">
            <div class="text-sky-500 font-bold text-xs mb-1">Request Duration</div>
            <div class="text-2xl font-bold">${duration.avg_ms ?? '-'} <span class="text-xs text-slate-400 font-normal">ms (avg)</span></div>
            <div class="mt-2 text-[10px] text-slate-400 space-y-0.5 border-t border-[var(--border-color)] pt-1.5">
              <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${duration.min_ms ?? '-'} / ${duration.med_ms ?? '-'} / ${duration.max_ms ?? '-'} ms</span></div>
              <div class="flex justify-between"><span>P90 / P95:</span> <span class="text-sky-500 font-medium">${duration.p90_ms ?? '-'} / ${duration.p95_ms ?? '-'} ms</span></div>
            </div>
          </div>

          <!-- 4. Group Duration (Transaktionsdauer) -->
          <div class="panel p-3">
            <div class="vu-col-avg font-bold text-xs mb-1 flex items-center justify-between">
              <span>Group Duration</span>
              <span class="badge badge-indigo">Transaktionen</span>
            </div>
            <div class="text-2xl font-bold">${groupDuration.avg_ms ?? '-'} <span class="text-xs text-slate-400 font-normal">ms (avg)</span></div>
            <div class="mt-2 text-[10px] text-slate-400 space-y-0.5 border-t border-[var(--border-color)] pt-1.5">
              <div class="flex justify-between"><span>Min / Med / Max:</span> <span>${groupDuration.min_ms ?? '-'} / ${groupDuration.med_ms ?? '-'} / ${groupDuration.max_ms ?? '-'} ms</span></div>
              <div class="flex justify-between"><span>P90 / P95:</span> <span class="vu-col-avg font-bold">${groupDuration.p90_ms ?? '-'} / ${groupDuration.p95_ms ?? '-'} ms</span></div>
            </div>
          </div>
        </div>

        <!-- TRANSAKTIONEN / SCHRITTE BREAKDOWN -->
        <div class="panel p-3 space-y-2.5">
          <div class="flex items-center justify-between">
            <div class="font-bold text-slate-200 text-xs flex items-center gap-2">
              <span>Transaktions- & Schritt-Laufzeiten (k6 group)</span>
              <span class="badge badge-slate">${groups.length} Gruppen</span>
            </div>
          </div>

          ${groups.length > 0 ? (() => {
            const sortedGroups = [...groups].sort((a, b) => 
              a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
            );

            return `
              <div class="border border-[#1f1f26] rounded overflow-hidden vu-table-wrap">
                <table class="w-full text-left text-[11px] border-collapse vu-metric-table">
                  <thead>
                    <tr class="vu-table-header bg-[#181820] text-slate-400 border-b border-[#1f1f26]">
                      <th class="p-2 font-semibold">Gruppe / Schritt</th>
                      <th class="p-2 font-semibold text-right">Dauer (Avg)</th>
                      <th class="p-2 font-semibold text-right">Min / Max</th>
                      <th class="p-2 font-semibold text-right">P90 / P95</th>
                      <th class="p-2 font-semibold w-32">Verteilung</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-[#181820]">
                    ${sortedGroups.map(g => {
                      const pct = Math.round(((g.avg_ms || 0) / maxGroupAvg) * 100);
                      return `
                        <tr class="vu-table-row hover:bg-[#1a1a24] transition-colors">
                          <td class="p-2 font-medium text-slate-200 vu-col-name">
                            <span class="text-purple-400 mr-1.5">●</span>${this.escape(g.name)}
                          </td>
                          <td class="p-2 text-right font-bold text-purple-300 vu-col-avg">${g.avg_ms} ms</td>
                          <td class="p-2 text-right text-slate-400 vu-col-minmax">${g.min_ms} / ${g.max_ms} ms</td>
                          <td class="p-2 text-right text-slate-400 vu-col-percentile">${g.p90_ms} / ${g.p95_ms} ms</td>
                          <td class="p-2">
                            <div class="w-full bg-[#0a0a0d] vu-bar-track h-2 rounded overflow-hidden">
                              <div class="bg-purple-500 h-2 rounded" style="width: ${pct}%"></div>
                            </div>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            `;
          })() : `
            <div class="p-3 text-[11px] text-slate-500 bg-[#0e0e13] rounded border border-[#1b1b22] flex items-center gap-2">
              <span>Keine k6 groups im Skript erkannt. Tipp: Nutze <code class="text-purple-300 bg-purple-950/40 px-1 py-0.5 rounded">group('Schritt 1', () => { ... })</code>, um Transaktionslaufzeiten zu messen.</span>
            </div>
          `}
        </div>

        <!-- WEITERE DETAILS & DATEIEN -->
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
              <div>📄 <span class="text-slate-200">summary.json</span> (Aggregierte Metriken, TTFB, TTR, Groups)</div>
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
    this.container.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        if (e.target.closest('.btn-close-term')) return;
        this.activeTab = btn.getAttribute('data-tab');
        this.render();
      });
    });

    // 3. Subtab Navigation im 1-VU Tab
    this.container.querySelectorAll('[data-subtab]').forEach(btn => {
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

    // 4b. Horizontal Splitter für Protokoll-Spalten (Aufrufe vs. Inspector)
    const protoSplitter = this.container.querySelector('#proto-col-splitter');
    if (protoSplitter) {
      let isDraggingCol = false;
      let startX = 0;
      let startW = this.protoListWidth;

      const onColMouseMove = (e) => {
        if (!isDraggingCol) return;
        const delta = e.clientX - startX;
        const minW = 180;
        const maxW = Math.max(300, window.innerWidth - 300);
        const newW = Math.max(minW, Math.min(maxW, startW + delta));
        this.protoListWidth = newW;
        const colEl = this.container.querySelector('#proto-calls-col');
        if (colEl) colEl.style.width = `${newW}px`;
      };

      const onColMouseUp = () => {
        if (isDraggingCol) {
          isDraggingCol = false;
          protoSplitter.classList.remove('dragging');
          document.body.style.cursor = '';
          document.body.classList.remove('select-none');
          localStorage.setItem('luprunner_proto_list_width', this.protoListWidth);
        }
        document.removeEventListener('mousemove', onColMouseMove);
        document.removeEventListener('mouseup', onColMouseUp);
      };

      protoSplitter.addEventListener('mousedown', (e) => {
        isDraggingCol = true;
        startX = e.clientX;
        startW = this.protoListWidth;
        protoSplitter.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.classList.add('select-none');
        document.addEventListener('mousemove', onColMouseMove);
        document.addEventListener('mouseup', onColMouseUp);
        e.preventDefault();
      });
    }

    // 4c. Call Inspector Haupt-Tabs (Request vs. Response)
    this.container.querySelectorAll('[data-call-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.callDetailTab = btn.getAttribute('data-call-tab');
        this.render();
      });
    });

    // 4d. Request Sub-Tabs (Headers / Cookies / Body)
    this.container.querySelectorAll('[data-req-subtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.reqSubTab = btn.getAttribute('data-req-subtab');
        this.render();
      });
    });

    // 4e. Response Sub-Tabs (Preview / Headers / Cookies)
    this.container.querySelectorAll('[data-res-subtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.resSubTab = btn.getAttribute('data-res-subtab');
        this.render();
      });
    });

    // 4f. Suche in Response
    const respSearchInput = this.container.querySelector('#resp-search-input');
    if (respSearchInput) {
      respSearchInput.addEventListener('input', (e) => {
        this.responseSearchQuery = e.target.value.trim();
        this.render();
        const reInput = this.container.querySelector('#resp-search-input');
        if (reInput) {
          reInput.focus();
          const len = reInput.value.length;
          reInput.setSelectionRange(len, len);
        }
      });
    }

    const clearSearchBtn = this.container.querySelector('#btn-clear-resp-search');
    if (clearSearchBtn) {
      clearSearchBtn.addEventListener('click', () => {
        this.responseSearchQuery = '';
        this.render();
      });
    }

    // 4g. Kopieren-Buttons
    this.container.querySelectorAll('.btn-copy-content').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const text = btn.getAttribute('data-copy-text');
        if (text) {
          try {
            await navigator.clipboard.writeText(text);
            const origHtml = btn.innerHTML;
            btn.innerHTML = '<i data-lucide="check" class="w-3 h-3 text-emerald-400"></i><span class="text-emerald-400">Kopiert!</span>';
            if (window.lucide) window.lucide.createIcons();
            setTimeout(() => {
              btn.innerHTML = origHtml;
              if (window.lucide) window.lucide.createIcons();
            }, 1200);
          } catch (err) {
            console.warn('Kopieren fehlgeschlagen:', err);
          }
        }
      });
    });

    // 4h. Response Preview Modus (Code vs. Gerendertes HTML)
    const modeCodeBtn = this.container.querySelector('#btn-preview-mode-code');
    if (modeCodeBtn) {
      modeCodeBtn.onclick = () => {
        this.previewMode = 'code';
        this.render();
      };
    }

    const modeRenderedBtn = this.container.querySelector('#btn-preview-mode-rendered');
    if (modeRenderedBtn) {
      modeRenderedBtn.onclick = () => {
        this.previewMode = 'rendered';
        this.render();
      };
    }

    // Set srcdoc auf sicherem sandboxed iframe
    const renderedFrame = this.container.querySelector('#resp-rendered-frame');
    if (renderedFrame && this.currentResponseRawBody) {
      renderedFrame.srcdoc = this.currentResponseRawBody;
    }

    // 4i. Direkte Body-Kopierbuttons (ohne Attribut-Längenlimit)
    const copyRespBtn = this.container.querySelector('#btn-copy-resp-body');
    if (copyRespBtn) {
      copyRespBtn.onclick = async () => {
        if (this.currentResponseRawBody) {
          try {
            await navigator.clipboard.writeText(this.currentResponseRawBody);
            const orig = copyRespBtn.innerHTML;
            copyRespBtn.innerHTML = '<i data-lucide="check" class="w-3 h-3 text-emerald-400"></i><span class="text-emerald-400">Kopiert!</span>';
            if (window.lucide) window.lucide.createIcons();
            setTimeout(() => {
              copyRespBtn.innerHTML = orig;
              if (window.lucide) window.lucide.createIcons();
            }, 1200);
          } catch (e) {}
        }
      };
    }

    const copyReqBtn = this.container.querySelector('#btn-copy-req-body');
    if (copyReqBtn) {
      copyReqBtn.onclick = async () => {
        if (this.currentRequestRawBody) {
          try {
            await navigator.clipboard.writeText(this.currentRequestRawBody);
            const orig = copyReqBtn.innerHTML;
            copyReqBtn.innerHTML = '<i data-lucide="check" class="w-3 h-3 text-emerald-400"></i><span class="text-emerald-400">Kopiert!</span>';
            if (window.lucide) window.lucide.createIcons();
            setTimeout(() => {
              copyReqBtn.innerHTML = orig;
              if (window.lucide) window.lucide.createIcons();
            }, 1200);
          } catch (e) {}
        }
      };
    }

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
        } else if (this.activeTab === 'logs') {
          logService.clearLogs();
        } else if (this.activeTab.startsWith('term-')) {
          const term = this.terminals.find(t => t.id === this.activeTab);
          if (term) term.logs = [];
        }
        this.render();
      });
    }

    // 10. Logs Tab Events
    if (this.activeTab === 'logs') {
      this.container.querySelectorAll('.btn-log-filter').forEach(btn => {
        btn.addEventListener('click', () => {
          this.logsFilterLevel = btn.getAttribute('data-level') || 'all';
          this.render();
        });
      });

      const searchInput = this.container.querySelector('#logs-search-input');
      if (searchInput) {
        searchInput.addEventListener('input', () => {
          this.logsSearchQuery = searchInput.value;
          this.render();
          const reInput = this.container.querySelector('#logs-search-input');
          if (reInput) {
            reInput.focus();
            reInput.setSelectionRange(reInput.value.length, reInput.value.length);
          }
        });
      }

      this.container.querySelector('#btn-clear-logs-search')?.addEventListener('click', () => {
        this.logsSearchQuery = '';
        this.render();
      });

      this.container.querySelector('#btn-clear-logs')?.addEventListener('click', () => {
        logService.clearLogs();
        this.render();
      });

      this.container.querySelector('#btn-copy-logs')?.addEventListener('click', () => {
        const filtered = logService.getFilteredLogs({
          level: this.logsFilterLevel,
          query: this.logsSearchQuery
        });
        const text = filtered.map(l => `[${l.timeFormatted}] [${l.level.toUpperCase()}] [${l.source}]: ${l.message}${l.details ? '\n  ' + l.details : ''}`).join('\n');
        navigator.clipboard.writeText(text);
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`${filtered.length} Log-Einträge in Zwischenablage kopiert`, 'info', 2000);
        }
      });
    }

    // 11. Inline Stop Button im 1-VU Header
    const stopInlineBtn = this.container.querySelector('#btn-stop-vu-inline');
    if (stopInlineBtn) {
      stopInlineBtn.addEventListener('click', () => {
        this.stop1VuRun();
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
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
