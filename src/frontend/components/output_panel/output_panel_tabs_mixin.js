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
      agentAutoRefresh: this.agentLogAutoRefresh
    });
  }
};
