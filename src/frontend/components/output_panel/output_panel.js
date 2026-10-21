/**
 * Output / Terminal Panel (VS Code Style)
 * Mit 1-VU Live-Traffic-Streaming, HTTP-Calls & Metriken (TTFB, TTR),
 * lokaler Testrun-Persistenz unter 'testruns/<script>/'
 * sowie interaktivem Multi-Terminal.
 */

import { logService } from '../../services/log_service.js';
import { renderLogsTabTemplate } from './logs_tab.template.js';
import { renderOutputPanelTemplate, renderTerminalTabTemplate } from './output_panel.template.js';
import { renderGitLogTemplate } from '../git/git_log.template.js';
import {
  escapeHtml,
  sanitizeBodyText,
  prepareHtmlForPreview,
  render1VuTabTemplate,
  renderProtocolViewTemplate,
  renderRequestInspectorTemplate,
  renderResponseInspectorTemplate,
  renderResponsePreviewTemplate,
  renderHeadersTableTemplate,
  renderCookiesTableTemplate,
  renderRequestBodyTemplate,
  renderBinaryViewTemplate,
  renderMetricsViewTemplate,
  renderConsoleViewTemplate
} from './traffic_tab.template.js';

export class OutputPanel {
  constructor() {
    this.isCollapsed = false;
    this.isMaximized = false;
    this.height = parseInt(localStorage.getItem('luprunner_panel_height') || '240', 10);
    this.activeTab = '1vu'; // '1vu', 'logs', 'git', 'telemetry' oder 'term-X'
    this.vuSubTab = 'protocol'; // 'protocol' (Calls), 'metrics' (TTFB/TTR), 'console' (k6 Log)
    this.activeProject = null;
    this.activeScript = null;

    // Logs & Meldungen State
    this.logsFilterLevel = 'all';
    this.logsSearchQuery = '';

    // Git Log State
    this.gitCommits = [];
    this.gitLogSearchQuery = '';
    this.gitLogSelectedHash = null;
    this.gitLogLoading = false;
    this.gitLogError = null;
    this.gitCurrentBranch = 'main';
    this.gitSearchDebounce = null;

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
        agentCwd: '',
        logs: [],
        cmdHistory: [],
        historyIdx: -1
      }
    ];

    // Agent CLI & Logs Integration State
    this.selectedAgent = null;
    this.termTargetMode = 'local'; // 'local' oder 'agent'
    this.isTermExecuting = false;
    this.logTargetMode = 'local';  // 'local' oder 'agent'
    this.agentLogs = [];
    this.isAgentLogsLoading = false;
    this.agentLogAutoRefresh = false;
    this.agentLogTimer = null;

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
    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    const engineLabel = isJmx ? 'Apache JMeter' : 'k6';

    if (event.type === 'start') {
      this.lastTestrunDir = event.testrun_dir || '';
      this.vuLogs.push(`[START] ${engineLabel} Standalone-Lauf für '${event.script}' gestartet...\n`);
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
        logTabBtn.textContent = `${isJmx ? 'JMeter' : 'k6'} Konsole (${this.vuLogs.length} Zeilen)`;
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

    // Aktuellen Terminal-Input-Zustand merken, damit kein Prompt-Überschreiben erfolgt
    const activeTermInput = this.container.querySelector('#term-cmd-input');
    const savedInputValue = activeTermInput ? activeTermInput.value : '';
    const isTermInputFocused = document.activeElement === activeTermInput;
    const termSelectionStart = activeTermInput?.selectionStart;
    const termSelectionEnd = activeTermInput?.selectionEnd;

    const allSystemLogs = logService.getLogs();
    const systemErrorCount = allSystemLogs.filter(l => l.level === 'error').length;

    this.container.innerHTML = renderOutputPanelTemplate({
      isCollapsed: this.isCollapsed,
      isMaximized: this.isMaximized,
      height: this.height,
      activeTab: this.activeTab,
      is1VuRunning: this.is1VuRunning,
      vuCallsCount: this.vuCalls.length,
      allSystemLogs: allSystemLogs,
      systemErrorCount: systemErrorCount,
      terminals: this.terminals,
      bodyContent: this.renderBodyContent()
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();

    // Eingabefeld-Inhalt & Cursor nach dem Rendern nahtlos wiederherstellen
    if (this.activeTab.startsWith('term-')) {
      const newTermInput = this.container.querySelector('#term-cmd-input');
      if (newTermInput) {
        if (savedInputValue) newTermInput.value = savedInputValue;
        if (isTermInputFocused) {
          newTermInput.focus();
          if (termSelectionStart != null) {
            newTermInput.setSelectionRange(termSelectionStart, termSelectionEnd);
          }
        }
      }
    }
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
      return renderTerminalTabTemplate({
        term,
        selectedAgent: this.selectedAgent,
        targetMode: this.termTargetMode,
        isExecuting: this.isTermExecuting
      });
    }

    if (this.activeTab === 'git') {
      return this.renderGitLogTab();
    }

    // Telemetry Standard-Fallback
    return `
      <div id="terminal-scroll-area" class="flex-1 overflow-y-auto p-3 space-y-0.5 text-[var(--text-main)] font-mono text-[11px] bg-[var(--bg-app)]">
        <div class="text-[var(--text-muted)]">// luprunner Systemkonsole initialisiert...</div>
        <div class="text-[var(--text-subtle)]">Cluster-Telemetrie aktiv.</div>
      </div>
    `;
  }

  openGitTab() {
    this.isCollapsed = false;
    this.activeTab = 'git';
    this.loadGitLog();
    this.render();
  }

  setGitCurrentBranch(branch) {
    this.gitCurrentBranch = branch || 'main';
    if (this.activeTab === 'git') {
      this.render();
    }
  }

  async loadGitLog(search = null) {
    if (!this.activeProject) return;
    this.gitLogLoading = true;
    this.gitLogError = null;
    if (search !== null) {
      this.gitLogSearchQuery = search;
    }
    this.render();

    const token = localStorage.getItem('luprunner_token');
    try {
      const q = encodeURIComponent(this.gitLogSearchQuery || '');
      const url = `/api/v1/projects/${this.activeProject.id}/git/log?limit=100${q ? `&search=${q}` : ''}`;
      const res = await fetch(url, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.gitLogError = err.detail || 'Fehler beim Laden des Git Logs.';
      } else {
        this.gitCommits = await res.json();
      }
    } catch (e) {
      this.gitLogError = e.message;
    } finally {
      this.gitLogLoading = false;
      this.render();
    }
  }

  renderGitLogTab() {
    return renderGitLogTemplate({
      commits: this.gitCommits,
      searchQuery: this.gitLogSearchQuery,
      currentBranch: this.gitCurrentBranch,
      isLoading: this.gitLogLoading,
      selectedCommitHash: this.gitLogSelectedHash,
      error: this.gitLogError
    });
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
      counts,
      selectedAgent: this.selectedAgent,
      logTarget: this.logTargetMode,
      agentLogs: this.agentLogs,
      isAgentLoading: this.isAgentLogsLoading,
      agentAutoRefresh: this.agentLogAutoRefresh
    });
  }

  render1VuTab() {
    let bodyContent = '';
    if (this.vuSubTab === 'protocol') {
      const activeCall = this.vuCalls.find(c => c.call_index === this.selectedCallIndex) || this.vuCalls[0];
      bodyContent = this.renderProtocolView(activeCall);
    } else if (this.vuSubTab === 'metrics') {
      bodyContent = this.renderMetricsView();
    } else if (this.vuSubTab === 'console') {
      bodyContent = this.renderConsoleView();
    }

    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    return render1VuTabTemplate({
      vuSubTab: this.vuSubTab,
      vuCalls: this.vuCalls,
      vuLogs: this.vuLogs,
      is1VuRunning: this.is1VuRunning,
      vuSummary: this.vuSummary,
      lastTestrunDir: this.lastTestrunDir,
      bodyContent,
      engineName: isJmx ? 'JMeter' : 'k6'
    });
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
    const currentCall = activeCall || this.vuCalls.find(c => c.call_index === this.selectedCallIndex) || this.vuCalls[0];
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

    let inspectorContent = '';
    if (this.callDetailTab === 'request') {
      let subContent = '';
      if (this.reqSubTab === 'headers') {
        subContent = this.renderRequestHeaders(reqHeadersList);
      } else if (this.reqSubTab === 'cookies') {
        subContent = this.renderRequestCookies(reqCookies);
      } else if (this.reqSubTab === 'body') {
        subContent = this.renderRequestBody(currentCall?.request?.body);
      }
      inspectorContent = renderRequestInspectorTemplate({
        reqSubTab: this.reqSubTab,
        headersCount: reqHeadersList.length,
        cookiesCount: reqCookies.length,
        hasBody: hasReqBody,
        subContent
      });
    } else {
      let subContent = '';
      if (this.resSubTab === 'preview') {
        subContent = this.renderResponsePreview(
          resBody,
          searchQuery,
          currentCall?.response?.headers?.['Content-Type'] || currentCall?.response?.headers?.['content-type'],
          currentCall?.request?.url || ''
        );
      } else if (this.resSubTab === 'headers') {
        subContent = this.renderResponseHeaders(resHeadersList, searchQuery);
      } else if (this.resSubTab === 'cookies') {
        subContent = this.renderResponseCookies(resCookies, searchQuery);
      }
      inspectorContent = renderResponseInspectorTemplate({
        resSubTab: this.resSubTab,
        headersCount: resHeadersList.length,
        cookiesCount: resCookies.length,
        subContent
      });
    }

    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    return renderProtocolViewTemplate({
      is1VuRunning: this.is1VuRunning,
      vuCalls: this.vuCalls,
      vuLogs: this.vuLogs,
      currentCall,
      protoListWidth: this.protoListWidth,
      callDetailTab: this.callDetailTab,
      reqSubTab: this.reqSubTab,
      resSubTab: this.resSubTab,
      responseSearchQuery: this.responseSearchQuery,
      searchMatchesCount,
      inspectorContent,
      engineName: isJmx ? 'JMeter' : 'k6'
    });
  }

  renderRequestHeaders(headersList) {
    return renderHeadersTableTemplate({
      headersList,
      query: '',
      emptyMessage: 'Keine Request-Headers vorhanden.'
    });
  }

  renderRequestCookies(cookies) {
    return renderCookiesTableTemplate({
      cookies,
      query: '',
      emptyTitle: 'Keine Cookies im Request übertragen',
      emptyDesc: "Dieser Aufruf enthält keinen 'Cookie' Request-Header."
    });
  }

  renderRequestBody(body) {
    const cleanBody = sanitizeBodyText(body || '');
    this.currentRequestRawBody = cleanBody;
    if (!body) {
      return renderRequestBodyTemplate({ body: '' });
    }
    const formatted = this.formatJsonOrText(cleanBody);
    return renderRequestBodyTemplate({ body: cleanBody, formatted });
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
    if (body.startsWith('\x1f\x8b') || body.startsWith('\x89PNG') || body.startsWith('GIF8') || body.startsWith('\xff\xd8\xff')) {
      return true;
    }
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
    const sample = body.slice(0, 256);
    let hexDump = '';
    for (let i = 0; i < sample.length; i += 16) {
      const slice = sample.slice(i, i + 16);
      const hexPart = Array.from(slice).map(ch => ch.charCodeAt(0).toString(16).padStart(2, '0')).join(' ');
      const asciiPart = Array.from(slice).map(ch => {
        const c = ch.charCodeAt(0);
        return (c >= 32 && c <= 126) ? ch : '.';
      }).join('');
      hexDump += `${i.toString(16).padStart(4, '0')}  ${hexPart.padEnd(48, ' ')}  |${escapeHtml(asciiPart)}|\n`;
    }

    return renderBinaryViewTemplate({
      body,
      contentType,
      hexDump,
      sampleLength: sample.length
    });
  }

  renderResponsePreview(body, query = '', contentType = '', targetUrl = '') {
    const cleanBody = sanitizeBodyText(body || '');
    this.currentResponseRawBody = cleanBody;
    this.currentPreviewHtml = prepareHtmlForPreview(cleanBody, targetUrl);

    if (!body) {
      return renderResponsePreviewTemplate({ body: '' });
    }

    if (this.isBinaryData(cleanBody, contentType)) {
      return this.renderBinaryView(cleanBody, contentType);
    }

    let isJson = false;
    let formattedText = cleanBody;
    try {
      const parsed = JSON.parse(cleanBody);
      formattedText = JSON.stringify(parsed, null, 2);
      isJson = true;
    } catch (e) {
      // not json
    }

    const isHtml = !isJson && (cleanBody.includes('<html') || cleanBody.includes('<!DOCTYPE') || cleanBody.includes('<!doctype') || cleanBody.includes('<body') || cleanBody.includes('<div') || cleanBody.includes('<p'));

    return renderResponsePreviewTemplate({
      body: cleanBody,
      query,
      contentType,
      previewMode: this.previewMode,
      isJson,
      isHtml,
      formattedText,
      previewHtml: this.currentPreviewHtml
    });
  }

  renderResponseHeaders(headersList, query = '') {
    return renderHeadersTableTemplate({
      headersList,
      query,
      emptyMessage: 'Keine Response-Headers empfangen.'
    });
  }

  renderResponseCookies(cookies, query = '') {
    return renderCookiesTableTemplate({
      cookies,
      query,
      emptyTitle: 'Keine Cookies in dieser Response gesetzt',
      emptyDesc: "Die Antwort enthält keine 'Set-Cookie' Header."
    });
  }

  renderMetricsView() {
    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    return renderMetricsViewTemplate({
      metrics: this.vuSummary?.metrics || {},
      lastTestrunDir: this.lastTestrunDir,
      totalCallsCount: this.vuCalls.length,
      engineName: isJmx ? 'JMeter' : 'k6'
    });
  }

  renderConsoleView() {
    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    return renderConsoleViewTemplate({
      vuLogs: this.vuLogs,
      engineName: isJmx ? 'JMeter' : 'k6'
    });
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
        this.isMaximized = false;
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
        const tab = btn.getAttribute('data-tab');
        this.activeTab = tab;
        if (tab === 'git') {
          this.loadGitLog();
        }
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
    if (renderedFrame && (this.currentPreviewHtml || this.currentResponseRawBody)) {
      renderedFrame.srcdoc = this.currentPreviewHtml || this.currentResponseRawBody;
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

    // 4h. Gespeicherte Testrun-Dateien per Klick im Editor oben öffnen
    this.container.querySelectorAll('.btn-open-testrun-file').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        const filename = btn.getAttribute('data-file');
        if (!filename || !this.activeProject || !this.activeScript) return;
        if (window.openTestrunFileInEditor) {
          await window.openTestrunFileInEditor(this.activeProject, this.activeScript, filename);
        }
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

    // 7. Panel Ein-/Ausklappen, Maximieren & Schließen
    const toggleBtn = this.container.querySelector('#btn-toggle-panel');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (this.isMaximized) {
          this.isMaximized = false;
          this.isCollapsed = true;
        } else {
          this.isCollapsed = !this.isCollapsed;
        }
        this.render();
        window.dispatchEvent(new Event('resize'));
      });
    }

    const maxBtn = this.container.querySelector('#btn-maximize-panel');
    if (maxBtn) {
      maxBtn.addEventListener('click', () => {
        if (this.isCollapsed) {
          this.isCollapsed = false;
          this.isMaximized = true;
        } else {
          this.isMaximized = !this.isMaximized;
        }
        this.render();
        window.dispatchEvent(new Event('resize'));
      });
    }

    const closeBtn = this.container.querySelector('#btn-close-panel');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.isCollapsed = true;
        this.isMaximized = false;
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
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (term.cmdHistory.length > 0) {
            if (term.historyIdx > 0) term.historyIdx--;
            input.value = term.cmdHistory[term.historyIdx] || '';
          }
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (term.historyIdx < term.cmdHistory.length - 1) {
            term.historyIdx++;
            input.value = term.cmdHistory[term.historyIdx] || '';
          } else {
            term.historyIdx = term.cmdHistory.length;
            input.value = '';
          }
        }
      });
    }

    // Terminal Target Switcher (Lokal vs Agent)
    this.container.querySelectorAll('.btn-term-target-switch').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-target');
        if (target === 'agent' && !this.selectedAgent) {
          if (window.luprunnerNotify) {
            window.luprunnerNotify('Wähle zuerst im Cluster Monitor einen Agenten aus', 'warning', 2500);
          }
          return;
        }
        this.termTargetMode = target;
        this.render();
      });
    });

    // Quick Command Chips für Terminal
    this.container.querySelectorAll('.btn-quick-terminal-cmd').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cmd = btn.getAttribute('data-cmd');
        const term = this.terminals.find(t => t.id === this.activeTab);
        if (!cmd || !term) return;
        term.cmdHistory.push(cmd);
        term.historyIdx = term.cmdHistory.length;
        term.logs.push({ type: 'cmd', text: `$ ${cmd}` });
        await this.executeCommand(cmd, term);
      });
    });

    // 9. Clear Button
    const clearBtn = this.container.querySelector('#btn-clear-terminal');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (this.activeTab === '1vu') {
          this.vuLogs = [];
          this.vuCalls = [];
          this.vuSummary = null;
        } else if (this.activeTab === 'logs') {
          if (this.logTargetMode === 'agent') {
            this.agentLogs = [];
          } else {
            logService.clearLogs();
          }
        } else if (this.activeTab.startsWith('term-')) {
          const term = this.terminals.find(t => t.id === this.activeTab);
          if (term) term.logs = [];
        }
        this.render();
      });
    }

    // 10. Logs Tab Events
    if (this.activeTab === 'logs') {
      // Log Target Switcher (Lokal vs Agent)
      this.container.querySelectorAll('.btn-log-target-switch').forEach(btn => {
        btn.addEventListener('click', () => {
          const target = btn.getAttribute('data-target');
          if (target === 'agent' && !this.selectedAgent) {
            if (window.luprunnerNotify) {
              window.luprunnerNotify('Wähle zuerst im Cluster Monitor einen Agenten aus', 'warning', 2500);
            }
            return;
          }
          this.logTargetMode = target;
          if (this.logTargetMode === 'agent' && this.selectedAgent?.id) {
            this.fetchAgentLogs(this.selectedAgent.id);
          } else {
            this.stopAgentLogAutoRefresh();
          }
          this.render();
        });
      });

      // Agent Log Aktionen
      this.container.querySelector('#btn-refresh-agent-panel-logs')?.addEventListener('click', () => {
        if (this.selectedAgent?.id) {
          this.fetchAgentLogs(this.selectedAgent.id);
        }
      });

      const autoRefreshCb = this.container.querySelector('#checkbox-agent-panel-autorefresh');
      if (autoRefreshCb) {
        autoRefreshCb.addEventListener('change', (e) => {
          this.agentLogAutoRefresh = e.target.checked;
          if (this.agentLogAutoRefresh && this.selectedAgent?.id) {
            this.startAgentLogAutoRefresh(this.selectedAgent.id);
          } else {
            this.stopAgentLogAutoRefresh();
          }
        });
      }

      // Stop Button für aktiven Run auf Agent
      this.container.querySelector('#btn-stop-agent-run-panel')?.addEventListener('click', async (e) => {
        const agentId = e.currentTarget.getAttribute('data-agent-id');
        if (!agentId) return;
        try {
          const token = localStorage.getItem('luprunner_token');
          const res = await fetch(`/api/v1/cluster/agents/${agentId}/stop`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            if (window.luprunnerNotify) window.luprunnerNotify('Lastlauf auf Agent gestoppt', 'info', 2000);
            this.fetchAgentLogs(agentId);
          }
        } catch (err) {
          console.error('Failed to stop agent run:', err);
        }
      });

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
        if (this.logTargetMode === 'agent') {
          this.agentLogs = [];
        } else {
          logService.clearLogs();
        }
        this.render();
      });

      this.container.querySelector('#btn-copy-logs')?.addEventListener('click', () => {
        if (this.logTargetMode === 'agent') {
          const cleanQuery = (this.logsSearchQuery || '').toLowerCase();
          const filtered = cleanQuery 
            ? this.agentLogs.filter(l => String(l).toLowerCase().includes(cleanQuery)) 
            : this.agentLogs;
          navigator.clipboard.writeText(filtered.join('\n'));
          if (window.luprunnerNotify) {
            window.luprunnerNotify(`${filtered.length} Agent-Log-Zeilen kopiert`, 'info', 2000);
          }
          return;
        }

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

    // 12. Git Log Tab Events
    if (this.activeTab === 'git') {
      const gitSearchInput = this.container.querySelector('#git-log-search-input');
      if (gitSearchInput) {
        gitSearchInput.addEventListener('input', () => {
          this.gitLogSearchQuery = gitSearchInput.value;
          clearTimeout(this.gitSearchDebounce);
          this.gitSearchDebounce = setTimeout(() => {
            this.loadGitLog(this.gitLogSearchQuery);
          }, 350);
        });
      }

      this.container.querySelector('#btn-clear-git-log-search')?.addEventListener('click', () => {
        this.gitLogSearchQuery = '';
        this.loadGitLog('');
      });

      this.container.querySelector('#btn-git-log-refresh')?.addEventListener('click', () => {
        this.loadGitLog();
      });

      // Commit-Auswahl
      this.container.querySelectorAll('.git-log-row').forEach(row => {
        row.addEventListener('click', (e) => {
          if (e.target.closest('.btn-copy-hash')) return;
          const hash = row.getAttribute('data-commit-hash');
          this.gitLogSelectedHash = this.gitLogSelectedHash === hash ? null : hash;
          this.render();
        });
      });

      // Hash kopieren
      this.container.querySelectorAll('.btn-copy-hash').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const hash = btn.getAttribute('data-hash');
          if (hash) {
            navigator.clipboard.writeText(hash);
            if (window.luprunnerNotify) {
              window.luprunnerNotify(`Commit-Hash ${hash.substring(0, 7)} kopiert`, 'info', 1500);
            }
          }
        });
      });
    }
  }

  async executeCommand(cmd, term) {
    this.isTermExecuting = true;
    this.render();

    const token = localStorage.getItem('luprunner_token');
    try {
      if (this.termTargetMode === 'agent' && this.selectedAgent?.id) {
        // Bereinige CWD, falls versehentlich noch ein lokaler Mac-Pfad hinterlegt ist
        let sendCwd = term.agentCwd || null;
        if (sendCwd && sendCwd.startsWith('/Users/')) {
          sendCwd = null;
        }

        // Agent CLI Remote-Ausführung
        const res = await fetch(`/api/v1/cluster/agents/${this.selectedAgent.id}/exec`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            command: cmd,
            cwd: sendCwd
          })
        });

        if (res.ok) {
          const data = await res.json();
          if (data.cwd && !data.cwd.startsWith('/Users/')) {
            term.agentCwd = data.cwd;
          }
          if (data.stdout) term.logs.push({ type: 'out', text: data.stdout });
          if (data.stderr) term.logs.push({ type: 'err', text: data.stderr });
        } else {
          const err = await res.json().catch(() => ({ detail: 'HTTP Fehler' }));
          term.logs.push({ type: 'err', text: `Fehler [${res.status}]: ${err.detail || res.statusText}` });
        }
      } else {
        // Lokale Workspace-Ausführung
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
        } else {
          const err = await res.json().catch(() => ({ detail: 'HTTP Fehler' }));
          term.logs.push({ type: 'err', text: `Fehler [${res.status}]: ${err.detail || res.statusText}` });
        }
      }
    } catch (e) {
      term.logs.push({ type: 'err', text: `Verbindungsfehler: ${e.message}` });
    } finally {
      this.isTermExecuting = false;
      this.render();
    }
  }

  setSelectedAgent(agent) {
    const prevAgentId = this.selectedAgent?.id;
    const nextAgentId = agent?.id;
    this.selectedAgent = agent;
    if (!agent) {
      if (this.termTargetMode === 'agent') this.termTargetMode = 'local';
      if (this.logTargetMode === 'agent') {
        this.logTargetMode = 'local';
        this.stopAgentLogAutoRefresh();
      }
    }

    // Nur neu rendern, wenn sich der ausgewählte Agent tatsächlich geändert hat!
    if (prevAgentId !== nextAgentId) {
      const term = this.terminals.find(t => t.id === this.activeTab) || this.terminals[0];
      if (term && (!term.agentCwd || term.agentCwd.startsWith('/Users/'))) {
        term.agentCwd = (agent?.config || {}).root_folder || (agent?.config_json || {}).root_folder || '/app/workspace';
      }
      if (this.activeTab.startsWith('term-') || this.activeTab === 'logs') {
        this.render();
      }
    }
  }

  openAgentTerminal(agent) {
    if (agent) this.selectedAgent = agent;
    this.termTargetMode = 'agent';
    this.isCollapsed = false;
    if (!this.activeTab.startsWith('term-')) {
      this.activeTab = this.terminals[0]?.id || 'term-1';
    }
    this.render();
  }

  openAgentLogs(agent) {
    if (agent) this.selectedAgent = agent;
    this.logTargetMode = 'agent';
    this.isCollapsed = false;
    this.activeTab = 'logs';
    if (agent?.id) {
      this.fetchAgentLogs(agent.id);
    }
    this.render();
  }

  async fetchAgentLogs(agentId, isSilent = false) {
    if (!agentId) return;
    if (!isSilent) {
      this.isAgentLogsLoading = true;
      this.render();
    }
    try {
      const token = localStorage.getItem('luprunner_token');
      const res = await fetch(`/api/v1/cluster/agents/${agentId}/logs?tail=200`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        this.agentLogs = data.lines || [];
      }
    } catch (e) {
      console.error('Failed to fetch agent logs:', e);
    } finally {
      this.isAgentLogsLoading = false;
      this.render();
    }
  }

  startAgentLogAutoRefresh(agentId) {
    this.stopAgentLogAutoRefresh();
    this.agentLogAutoRefresh = true;
    this.agentLogTimer = setInterval(() => {
      if (this.logTargetMode === 'agent' && this.selectedAgent?.id && !this.isCollapsed && this.activeTab === 'logs') {
        this.fetchAgentLogs(this.selectedAgent.id, true);
      } else {
        this.stopAgentLogAutoRefresh();
      }
    }, 3000);
  }

  stopAgentLogAutoRefresh() {
    if (this.agentLogTimer) {
      clearInterval(this.agentLogTimer);
      this.agentLogTimer = null;
    }
    this.agentLogAutoRefresh = false;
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
