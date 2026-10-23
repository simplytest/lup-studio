/**
 * output_panel_agents_mixin.js
 * Mixin für OutputPanel (Terminal-Ausführung & Agent-Logs/CLI). Reines Code-Refactoring.
 */

export const outputPanelAgentsMixin = {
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
  },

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
  },

  openAgentTerminal(agent) {
    if (agent) this.selectedAgent = agent;
    this.termTargetMode = 'agent';
    this.isCollapsed = false;
    if (!this.activeTab.startsWith('term-')) {
      this.activeTab = this.terminals[0]?.id || 'term-1';
    }
    this.render();
  },

  openAgentLogs(agent) {
    if (agent) this.selectedAgent = agent;
    this.logTargetMode = 'agent';
    this.isCollapsed = false;
    this.activeTab = 'logs';
    if (agent?.id) {
      this.fetchAgentLogs(agent.id);
    }
    this.render();
  },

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
  },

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
  },

  stopAgentLogAutoRefresh() {
    if (this.agentLogTimer) {
      clearInterval(this.agentLogTimer);
      this.agentLogTimer = null;
    }
    this.agentLogAutoRefresh = false;
  },

  addSystemLog(msg) {
    if (this.activeTab === '1vu') {
      this.vuLogs.push(msg + '\n');
    } else {
      const term = this.terminals[0];
      if (term) term.logs.push({ type: 'out', text: msg });
    }
    this.render();
  },

  formatJsonOrText(content) {
    if (!content) return '';
    try {
      const parsed = typeof content === 'string' ? JSON.parse(content) : content;
      return JSON.stringify(parsed, null, 2);
    } catch (e) {
      return this.escape(content);
    }
  },

  escape(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
};
