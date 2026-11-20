/**
 * Output / Terminal Panel (VS Code Style)
 * Mit 1-VU Live-Traffic-Streaming, HTTP-Calls & Metriken (TTFB, TTR),
 * lokaler Testrun-Persistenz unter 'testruns/<script>/'
 * sowie interaktivem Multi-Terminal.
 */

import { logService } from '../../services/log_service.js';
import { renderOutputPanelTemplate, renderTerminalTabTemplate } from './output_panel.template.js';
import { outputPanelTrafficMixin } from './output_panel_traffic_mixin.js';
import { outputPanelTabsMixin } from './output_panel_tabs_mixin.js';
import { outputPanelRunsMixin } from './output_panel_runs_mixin.js';
import { outputPanelEventsMixin } from './output_panel_events_mixin.js';
import { outputPanelAgentsMixin } from './output_panel_agents_mixin.js';
import { outputPanelRunsHistoryMixin } from './output_panel_runs_history_mixin.js';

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

    // Persistierte Datei-Logs (Frontend/Agent/Backend/Executor-Run)
    this.logFileSource = 'none'; // 'none' | 'frontend' | 'agent' | 'backend' | 'executor'
    this.logFileContent = '';
    this.isLogFileLoading = false;
    this.executorRuns = [];
    this.selectedExecutorRun = '';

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

  collapse() {
    if (this.isCollapsed) return;
    this.isCollapsed = true;
    this.isMaximized = false;
    this.render();
    window.dispatchEvent(new Event('resize'));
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

    if (this.activeTab === 'runs') {
      return this.renderRunsTab();
    }

    // Telemetry Standard-Fallback
    return `
      <div id="terminal-scroll-area" class="flex-1 overflow-y-auto p-3 space-y-0.5 text-[var(--text-main)] font-mono text-[11px] bg-[var(--bg-app)]">
        <div class="text-[var(--text-muted)]">// luprunner Systemkonsole initialisiert...</div>
        <div class="text-[var(--text-subtle)]">Cluster-Telemetrie aktiv.</div>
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
}

Object.assign(
  OutputPanel.prototype,
  outputPanelTrafficMixin,
  outputPanelTabsMixin,
  outputPanelRunsMixin,
  outputPanelEventsMixin,
  outputPanelAgentsMixin,
  outputPanelRunsHistoryMixin
);
