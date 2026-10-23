/** Mixin: Daten-/Aktions- und Refresh-Methoden des Cluster-Monitors. */

import { renderLogLines } from './cluster_monitor.template.js?v=20261021c';

export const clusterActionsMixin = {
  async fetchClusterData(isManual = false) {
    if (this.isRefreshing) return;
    this.isRefreshing = true;
    if (isManual) this.render();

    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const [agentsRes, handshakeRes, groupsRes] = await Promise.all([
        fetch('/api/v1/cluster/agents', { headers }),
        fetch('/api/v1/cluster/handshake', { headers }),
        fetch('/api/v1/cluster/groups', { headers })
      ]);

      if (agentsRes.ok) {
        const incomingAgents = await agentsRes.json();
        // Behalte lokale Notizen-Entwürfe bei, damit sie nicht von älteren Serverdaten überschrieben werden
        if (this.draftNotes && Object.keys(this.draftNotes).length > 0) {
          incomingAgents.forEach(ia => {
            const id = String(ia.id || ia.agent_id);
            if (this.draftNotes[id] !== undefined) {
              ia.notes = this.draftNotes[id];
            }
          });
        }
        this.agents = incomingAgents;
      }
      if (handshakeRes.ok) {
        this.listenerInfo = await handshakeRes.json();
      }
      if (groupsRes && groupsRes.ok) {
        this.groups = await groupsRes.json();
      }

      if (this.selectedAgentId && this.onSelectAgent) {
        const ag = this.agents.find(a => String(a.id || a.agent_id) === String(this.selectedAgentId));
        this.onSelectAgent(ag || null);
      }

      if (this.onAgentsUpdated) {
        this.onAgentsUpdated(this.agents);
      }
    } catch (err) {
      console.warn('Cluster-Daten konnten nicht geladen werden:', err);
    } finally {
      this.isRefreshing = false;
      if (!isManual) {
        // Prüfen, ob der Benutzer gerade in ein Feld tippt oder interagiert
        const activeEl = document.activeElement;
        const isEditing = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT');
        const isFocusedInSidebar = this.sidebarContainer?.contains(activeEl);
        const isFocusedInMain = this.mainContainer?.contains(activeEl);
        const hasActiveDraft = this.draftNotes && Object.keys(this.draftNotes).length > 0;

        if (hasActiveDraft || (isEditing && (isFocusedInSidebar || isFocusedInMain))) {
          // Hintergrund-Aktualisierung überspringen, um Benutzereingaben, Cursor und Fokus nicht zu stören!
          return;
        }
      }
      this.render();
    }
  },

  /**
   * Verschiebt einen Agenten augenblicklich lokal (Optimistic Update)
   * in Baum und Tabelle und synchronisiert im Hintergrund mit dem Backend.
   */
  moveAgentToGroupLocally(agentId, targetGroup) {
    if (!agentId || !targetGroup) return;
    const cleanGroup = String(targetGroup).trim() || 'Default Group';
    const agent = this.agents.find(a => String(a.id || a.agent_id) === String(agentId));
    if (agent) {
      // 1. Lokale Zuordnung aktualisieren
      agent.group_name = cleanGroup;
      agent.groups = [cleanGroup];
      if (!agent.capabilities_json) agent.capabilities_json = {};
      agent.capabilities_json.group = cleanGroup;
      agent.capabilities_json.groups = [cleanGroup];

      // 2. Zielgruppe im Baum und in der Tabelle automatisch aufklappen
      this.collapsedNodes.delete('GROUP:' + cleanGroup);
      if (this.collapsedTableGroups) {
        this.collapsedTableGroups.delete(cleanGroup);
      }

      // 3. Wenn ein Gruppenfilter aktiv war, synchronisiere zur neuen Gruppe
      if (this.selectedTreeNode && this.selectedTreeNode.startsWith('GROUP:')) {
        this.selectedTreeNode = 'GROUP:' + cleanGroup;
      }

      // 4. Sofort neu rendern – der Agent springt augenblicklich in die neue Gruppe!
      this.render();
    }

    // 5. Backend im Hintergrund aktualisieren
    this.updateAgentDetails(agentId, { group_name: cleanGroup }, `Agent in Gruppe "${cleanGroup}" verschoben.`);
  },

  async updateAgentDetails(agentId, payload, successMsg = null) {
    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch(`/api/v1/cluster/agents/${encodeURIComponent(agentId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || 'Fehler beim Aktualisieren des Agenten');
      }

      const updatedAgent = await res.json();
      const idx = this.agents.findIndex(a => String(a.id || a.agent_id) === String(agentId));
      if (idx !== -1) {
        this.agents[idx] = updatedAgent;
      }

      if (this.onAgentsUpdated) {
        this.onAgentsUpdated(this.agents);
      }

      if (this.notifications && successMsg) {
        this.notifications.show(successMsg, 'success');
      }

      // Re-rendern mit erhaltener Scrollposition (ohne störenden Full-Network-Reload!)
      this.render();
    } catch (err) {
      console.error('Fehler bei updateAgentDetails:', err);
      if (this.notifications) {
        this.notifications.show(err.message, 'error');
      }
    }
  },

  async restartAgent(agentId) {
    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch(`/api/v1/cluster/agents/${encodeURIComponent(agentId)}/restart`, {
        method: 'POST',
        headers
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Fehler beim Neustart');

      if (this.notifications) {
        this.notifications.show(data.message || 'Neustart-Befehl erfolgreich gesendet', 'info');
      }
      this.fetchClusterData(true);
    } catch (err) {
      if (this.notifications) {
        this.notifications.show(err.message, 'error');
      }
    }
  },

  async toggleAgentDisabled(agentId) {
    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch(`/api/v1/cluster/agents/${encodeURIComponent(agentId)}/toggle-disabled`, {
        method: 'POST',
        headers
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Fehler beim Ändern des Agenten-Status');

      const actionText = data.is_disabled ? 'deaktiviert (Wartungsmodus)' : 'aktiviert (Bereit)';
      if (this.notifications) {
        this.notifications.show(`Agent wurde ${actionText}.`, 'info');
      }
      this.fetchClusterData(true);
    } catch (err) {
      if (this.notifications) {
        this.notifications.show(err.message, 'error');
      }
    }
  },

  async pingAgent(agentId) {
    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch(`/api/v1/cluster/agents/${encodeURIComponent(agentId)}/health`, {
        headers
      });
      if (res.ok) {
        if (this.notifications) this.notifications.show(`⚡ Ping erfolgreich: Agent '${agentId}' antwortet (Status 200 OK)`, 'success');
      } else {
        if (this.notifications) this.notifications.show(`⚠️ Ping fehlgeschlagen: Agent '${agentId}' antwortet mit Status ${res.status}`, 'warning');
      }
      this.fetchClusterData(true);
    } catch (err) {
      if (this.notifications) this.notifications.show(`Ping-Fehler: ${err.message}`, 'error');
    }
  },

  async triggerInstall(agentId, engine) {
    if (this.installingEngine) return;
    this.installingEngine = engine;
    this.installError = null;
    this.installSuccess = null;
    this.render();

    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch(`/api/v1/cluster/agents/${encodeURIComponent(agentId)}/install-executor`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ engine })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || `Fehler bei der Installation von ${engine}`);
      }

      this.installSuccess = `Installation von ${engine.toUpperCase()} erfolgreich gestartet! Der Agent aktualisiert seine Fähigkeiten.`;
      if (this.notifications) {
        this.notifications.show(`Executor ${engine} auf Agent ${agentId} wird installiert`, 'info');
      }

      setTimeout(() => this.fetchClusterData(true), 3000);
      setTimeout(() => this.fetchClusterData(true), 8000);
    } catch (err) {
      this.installError = err.message;
      if (this.notifications) {
        this.notifications.show(err.message, 'error');
      }
    } finally {
      this.installingEngine = null;
      this.render();
    }
  },

  async submitBooking(agentId) {
    const projectSelect = this.mainContainer.querySelector('#booking-project-select');
    const startTimeInput = this.mainContainer.querySelector('#booking-start-time');
    const endTimeInput = this.mainContainer.querySelector('#booking-end-time');
    const errorBox = this.mainContainer.querySelector('#booking-error-box');
    const errorText = this.mainContainer.querySelector('#booking-error-text');

    const projectId = projectSelect ? parseInt(projectSelect.value, 10) || null : null;
    const startTimeVal = startTimeInput ? startTimeInput.value : '';
    const endTimeVal = endTimeInput ? endTimeInput.value : '';

    if (!startTimeVal || !endTimeVal) {
      if (errorBox && errorText) {
        errorBox.classList.remove('hidden');
        errorText.textContent = 'Bitte Start- und Endzeitpunkt angeben.';
      }
      return;
    }

    const startIso = new Date(startTimeVal).toISOString();
    const endIso = new Date(endTimeVal).toISOString();

    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch('/api/v1/cluster/agents/book', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          agent_id: agentId,
          project_id: projectId,
          booked_by: this.currentUser ? this.currentUser.name || this.currentUser.email : 'Studio User',
          start_time: startIso,
          end_time: endIso
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Fehler beim Buchen des Agenten.');
      }

      if (this.notifications) {
        this.notifications.show(`Agent ${agentId} erfolgreich reserviert!`, 'success');
      }
      this.bookingModalAgent = null;
      this.fetchClusterData(true);
    } catch (err) {
      if (errorBox && errorText) {
        errorBox.classList.remove('hidden');
        errorText.textContent = err.message;
      }
    }
  },

  async stopAgentRun(agentId, runId) {
    if (!confirm(`Soll der aktive Lastlauf ${runId} auf Agent ${agentId} wirklich abgebrochen werden?`)) {
      return;
    }

    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch(`/api/v1/cluster/agents/${encodeURIComponent(agentId)}/runs/${encodeURIComponent(runId)}/stop`, {
        method: 'POST',
        headers
      });
      if (res.ok) {
        if (this.notifications) {
          this.notifications.show(`Lauf ${runId} erfolgreich abgebrochen`, 'info');
        }
        this.fetchClusterData(true);
      }
    } catch (err) {
      console.error('Fehler beim Stoppen des Laufs:', err);
    }
  },

  startAutoRefresh(seconds = 5) {
    this.stopAutoRefresh();
    this.refreshTimer = setInterval(() => {
      if (!this.installModalAgent && !this.bookingModalAgent && !this.guideModalOpen && !this.groupModalOpen) {
        this.fetchClusterData(false);
      }
    }, seconds * 1000);
  },

  stopAutoRefresh() {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  },

  async executeConsoleCommand(agentId, command) {
    const cleanCmd = (command || '').trim();
    if (!cleanCmd) return;

    if (!this.consoleHistories[agentId]) {
      this.consoleHistories[agentId] = [];
    }
    if (!this.consoleInputHistories[agentId]) {
      this.consoleInputHistories[agentId] = [];
    }

    const inputHist = this.consoleInputHistories[agentId];
    if (inputHist[inputHist.length - 1] !== cleanCmd) {
      inputHist.push(cleanCmd);
    }
    this.consoleHistoryIndices[agentId] = -1;

    this.isExecutingCommand = true;
    this.render();

    const currentCwd = this.consoleCwds[agentId] || '';
    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch(`/api/v1/cluster/agents/${encodeURIComponent(agentId)}/exec`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          command: cleanCmd,
          cwd: currentCwd,
          timeout_seconds: 30
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || `HTTP ${res.status}: Fehler bei Befehlsausführung`);
      }

      if (data.cwd) {
        this.consoleCwds[agentId] = data.cwd;
      }

      this.consoleHistories[agentId].push({
        command: cleanCmd,
        stdout: data.stdout || '',
        stderr: data.stderr || '',
        exit_code: data.exit_code !== undefined ? data.exit_code : 0,
        cwd: data.cwd || currentCwd,
        duration_ms: data.duration_ms,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      this.consoleHistories[agentId].push({
        command: cleanCmd,
        stdout: '',
        stderr: err.message || 'Verbindung zum Server oder Agent fehlgeschlagen.',
        exit_code: -1,
        cwd: currentCwd,
        duration_ms: 0,
        timestamp: new Date().toISOString()
      });
      if (this.notifications) {
        this.notifications.show(`Fehler bei Befehl: ${err.message}`, 'error');
      }
    } finally {
      this.isExecutingCommand = false;
      this.render();

      const input = this.mainContainer?.querySelector('#agent-terminal-input');
      if (input) {
        input.value = '';
        input.focus();
      }
      const termOut = this.mainContainer?.querySelector('#agent-terminal-output');
      if (termOut) {
        termOut.scrollTop = termOut.scrollHeight;
      }
    }
  },

  async fetchAgentLogs(agentId, isSilent = false) {
    if (!agentId) return;

    if (!isSilent) {
      this.isLoadingLogs = true;
      this.render();
    }

    const token = localStorage.getItem('luprunner_token');
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      const res = await fetch(`/api/v1/cluster/agents/${encodeURIComponent(agentId)}/logs?lines=200`, {
        headers
      });
      if (res.ok) {
        const data = await res.json();
        this.agentLogs[agentId] = {
          lines: data.lines || [],
          raw_logs: data.raw_logs || '',
          source: data.source || 'ALL'
        };
      }
    } catch (err) {
      console.error('Fehler beim Laden der Agenten-Logs:', err);
    } finally {
      if (!isSilent) {
        this.isLoadingLogs = false;
        this.render();
      } else {
        const logScreen = this.mainContainer?.querySelector('#agent-log-viewer-screen');
        if (logScreen) {
          logScreen.innerHTML = renderLogLines(this.agentLogs[agentId]?.lines || [], this.logsFilter);
        }
      }
    }
  },

  startLogAutoRefresh(agentId, intervalMs = 3000) {
    this.stopLogAutoRefresh();
    this.logRefreshTimer = setInterval(() => {
      if (this.activeInspectorTab === 'LOGS' && this.selectedAgentId === agentId) {
        this.fetchAgentLogs(agentId, true);
      } else {
        this.stopLogAutoRefresh();
      }
    }, intervalMs);
  },

  stopLogAutoRefresh() {
    if (this.logRefreshTimer) {
      clearInterval(this.logRefreshTimer);
      this.logRefreshTimer = null;
    }
  }
};
