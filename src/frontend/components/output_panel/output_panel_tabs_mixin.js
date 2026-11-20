/**
 * output_panel_tabs_mixin.js
 * Mixin für OutputPanel (Tabs: Git-Log & Logs). Reines Code-Refactoring.
 */

import { logService } from '../../services/log_service.js';
import { renderLogsTabTemplate } from './logs_tab.template.js';
import { renderGitLogTemplate } from '../git/git_log.template.js';

export const outputPanelTabsMixin = {
  openGitTab() {
    this.isCollapsed = false;
    this.activeTab = 'git';
    this.loadGitLog();
    this.render();
  },

  setGitCurrentBranch(branch) {
    this.gitCurrentBranch = branch || 'main';
    if (this.activeTab === 'git') {
      this.render();
    }
  },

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
  },

  renderGitLogTab() {
    return renderGitLogTemplate({
      commits: this.gitCommits,
      searchQuery: this.gitLogSearchQuery,
      currentBranch: this.gitCurrentBranch,
      isLoading: this.gitLogLoading,
      selectedCommitHash: this.gitLogSelectedHash,
      error: this.gitLogError
    });
  },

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
      agentAutoRefresh: this.agentLogAutoRefresh,
      fileSource: this.logFileSource,
      fileContent: this.logFileContent,
      isFileLoading: this.isLogFileLoading,
      executorRuns: this.executorRuns,
      selectedExecutorRun: this.selectedExecutorRun
    });
  },

  /**
   * Wechselt die persistierte Datei-Log-Quelle (Frontend/Agent/Backend/Executor).
   * Bei 'none' wird wieder die Live-/Agent-Ansicht angezeigt.
   */
  async setLogFileSource(source) {
    const allowed = ['none', 'frontend', 'agent', 'backend', 'executor'];
    this.logFileSource = allowed.includes(source) ? source : 'none';
    this.logFileContent = '';
    this.selectedExecutorRun = '';

    if (this.logFileSource === 'executor') {
      this.executorRuns = await logService.listExecutorRuns();
      if (this.executorRuns.length > 0) {
        this.selectedExecutorRun = this.executorRuns[0].run_id;
      }
    }
    await this.loadLogFileContent();
    this.render();
  },

  /** Wählt einen Executor-Run aus und lädt dessen Log. */
  async setSelectedExecutorRun(runId) {
    this.selectedExecutorRun = runId || '';
    await this.loadLogFileContent();
    this.render();
  },

  /** Lädt den Inhalt der aktuell gewählten Datei-Log-Quelle. */
  async loadLogFileContent() {
    if (this.logFileSource === 'none') {
      this.logFileContent = '';
      return;
    }
    this.isLogFileLoading = true;
    this.render();

    try {
      if (this.logFileSource === 'frontend') {
        this.logFileContent = await logService.readUiLogFile({ lines: 500 });
      } else if (this.logFileSource === 'agent') {
        this.logFileContent = await logService.readLogFile('agent', 500);
      } else if (this.logFileSource === 'backend') {
        this.logFileContent = await logService.readLogFile('backend', 500);
      } else if (this.logFileSource === 'executor') {
        this.logFileContent = this.selectedExecutorRun
          ? await logService.readExecutorRun(this.selectedExecutorRun, 500)
          : '';
      }
    } finally {
      this.isLogFileLoading = false;
      this.render();
    }
  }
};
