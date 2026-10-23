/** Mixin: Hauptbereich-Event-Bindings des Cluster-Monitors. */

import { renderLogLines } from './cluster_monitor.template.js?v=20261021c';

export const clusterEventsMainMixin = {
  attachMainEvents() {
    if (!this.mainContainer) return;

    // Refresh Button
    const refreshBtn = this.mainContainer.querySelector('#btn-cluster-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        this.fetchClusterData(true);
      });
    }

    // Guide Button
    const guideBtn = this.mainContainer.querySelector('#btn-cluster-guide');
    if (guideBtn) {
      guideBtn.addEventListener('click', () => {
        this.guideModalOpen = true;
        this.render();
      });
    }

    // Search Input
    const searchInput = this.mainContainer.querySelector('#cluster-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.render();
        const newInput = this.mainContainer.querySelector('#cluster-search-input');
        if (newInput) {
          newInput.focus();
          newInput.setSelectionRange(this.searchQuery.length, this.searchQuery.length);
        }
      });
    }

    // Combobox Status Toggle
    const btnToggleStatus = this.mainContainer.querySelector('#btn-toggle-status-combobox');
    if (btnToggleStatus) {
      btnToggleStatus.addEventListener('click', (e) => {
        e.stopPropagation();
        this.statusComboboxOpen = !this.statusComboboxOpen;
        this.techComboboxOpen = false;
        this.render();
      });
    }

    // Status Checkboxen (OR-Auswahl)
    this.mainContainer.querySelectorAll('.cb-filter-status').forEach(cb => {
      cb.addEventListener('change', (e) => {
        e.stopPropagation();
        const tag = cb.getAttribute('data-tag');
        if (cb.checked) {
          this.selectedStatusFilters.add(tag);
        } else {
          this.selectedStatusFilters.delete(tag);
        }
        this.render();
      });
    });

    // Status Filter abwählen
    const btnClearStatus = this.mainContainer.querySelector('#btn-clear-status-filters');
    if (btnClearStatus) {
      btnClearStatus.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedStatusFilters.clear();
        this.render();
      });
    }

    // Combobox Tech Toggle
    const btnToggleTech = this.mainContainer.querySelector('#btn-toggle-tech-combobox');
    if (btnToggleTech) {
      btnToggleTech.addEventListener('click', (e) => {
        e.stopPropagation();
        this.techComboboxOpen = !this.techComboboxOpen;
        this.statusComboboxOpen = false;
        this.render();
      });
    }

    // Tech Checkboxen (OR-Auswahl)
    this.mainContainer.querySelectorAll('.cb-filter-tech').forEach(cb => {
      cb.addEventListener('change', (e) => {
        e.stopPropagation();
        const tag = cb.getAttribute('data-tag');
        if (cb.checked) {
          this.selectedTechFilters.add(tag);
        } else {
          this.selectedTechFilters.delete(tag);
        }
        this.render();
      });
    });

    // Tech Filter abwählen
    const btnClearTech = this.mainContainer.querySelector('#btn-clear-tech-filters');
    if (btnClearTech) {
      btnClearTech.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedTechFilters.clear();
        this.render();
      });
    }

    // Reset All Cluster Filters Button
    const btnResetAll = this.mainContainer.querySelector('#btn-reset-cluster-filters');
    if (btnResetAll) {
      btnResetAll.addEventListener('click', () => {
        this.selectedStatusFilters.clear();
        this.selectedTechFilters.clear();
        this.activeFilterTag = 'ALL';
        this.render();
      });
    }

    // Schließen Button im Gruppen-Eigenschaften-Balken
    const closeGroupPropertiesBtn = this.mainContainer.querySelector('#btn-close-group-properties');
    if (closeGroupPropertiesBtn) {
      closeGroupPropertiesBtn.addEventListener('click', () => {
        this.selectedTreeNode = 'ALL';
        this.selectedAgentId = null;
        this.activeFilterTag = 'ALL';
        this.selectedStatusFilters.clear();
        this.selectedTechFilters.clear();
        this.render();
      });
    }

    // Table Group Accordion Toggle (Auf- und Zuklappen von Gruppen in der Gesamtübersicht)
    this.mainContainer.querySelectorAll('.table-group-header-row').forEach(row => {
      row.addEventListener('click', () => {
        const groupName = row.getAttribute('data-group-name');
        if (!groupName) return;
        if (this.collapsedTableGroups.has(groupName)) {
          this.collapsedTableGroups.delete(groupName);
        } else {
          this.collapsedTableGroups.add(groupName);
        }
        this.render();
      });
    });

    // Table Row Selection (ignoriert Klicks auf Formular-Elemente wie Dropdowns oder Textfelder)
    this.mainContainer.querySelectorAll('.table-agent-row[data-agent-id]').forEach(row => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('select') || e.target.closest('input')) return;
        const agentId = row.getAttribute('data-agent-id');
        this.selectAgent(this.selectedAgentId === agentId ? null : agentId);
      });
    });

    // ==========================================
    // INLINE TABELLEN-EDITOREN & SYMBOLE
    // ==========================================

    // 2. Klick auf Notiz- oder Backlog-Symbol selektiert den Agenten (öffnet Eigenschaften im linken Baum)
    this.mainContainer.querySelectorAll('.btn-cell-select-agent[data-agent-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = btn.getAttribute('data-agent-id');
        this.selectAgent(agentId);
      });
    });

    // 5. Inline Aktionen Dropdown
    this.mainContainer.querySelectorAll('.select-inline-agent-action').forEach(select => {
      select.addEventListener('change', (e) => {
        e.stopPropagation();
        const agentId = select.getAttribute('data-agent-id');
        const action = select.value;
        select.value = '';
        if (!action) return;

        if (action === 'restart') {
          this.restartAgent(agentId);
        } else if (action === 'toggle') {
          this.toggleAgentDisabled(agentId);
        } else if (action === 'open_cli') {
          const ag = this.agents.find(a => (a.id || a.agent_id) === agentId);
          if (this.outputPanel) {
            this.outputPanel.openAgentTerminal(ag);
          } else if (window.outputPanel) {
            window.outputPanel.openAgentTerminal(ag);
          }
        } else if (action === 'open_logs') {
          const ag = this.agents.find(a => (a.id || a.agent_id) === agentId);
          if (this.outputPanel) {
            this.outputPanel.openAgentLogs(ag);
          } else if (window.outputPanel) {
            window.outputPanel.openAgentLogs(ag);
          }
        } else if (action === 'inspector') {
          this.selectAgent(this.selectedAgentId === agentId ? null : agentId);
        }
      });
    });

    // Deselect Agent / Close Inspector
    const deselectBtn = this.mainContainer.querySelector('#btn-deselect-agent');
    if (deselectBtn) {
      deselectBtn.addEventListener('click', () => {
        this.selectAgent(null);
      });
    }
    const closeInspectorBtn = this.mainContainer.querySelector('#btn-close-inspector');
    if (closeInspectorBtn) {
      closeInspectorBtn.addEventListener('click', () => {
        this.selectAgent(null);
      });
    }

    // Inspector Tab Switching
    this.mainContainer.querySelectorAll('.inspector-tab-btn[data-tab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', () => {
        const nextTab = tabBtn.getAttribute('data-tab') || 'OVERVIEW';
        this.activeInspectorTab = nextTab;
        if (nextTab === 'CONSOLE' && this.selectedAgentId) {
          if (!this.consoleCwds[this.selectedAgentId]) {
            const ag = this.agents.find(a => (a.id || a.agent_id) === this.selectedAgentId);
            this.consoleCwds[this.selectedAgentId] = ag?.config?.root_folder || ag?.config_json?.root_folder || '/app/workspace';
          }
          if (!this.consoleHistories[this.selectedAgentId]) {
            this.consoleHistories[this.selectedAgentId] = [];
          }
          if (!this.consoleInputHistories[this.selectedAgentId]) {
            this.consoleInputHistories[this.selectedAgentId] = [];
          }
          this.consoleHistoryIndices[this.selectedAgentId] = -1;
        } else if (nextTab === 'LOGS' && this.selectedAgentId) {
          if (!this.agentLogs[this.selectedAgentId]) {
            this.fetchAgentLogs(this.selectedAgentId);
          }
          if (this.logAutoRefresh) {
            this.startLogAutoRefresh(this.selectedAgentId);
          }
        } else {
          this.stopLogAutoRefresh();
        }
        this.render();
      });
    });

    // Quick Install Executor Button
    this.mainContainer.querySelectorAll('.btn-quick-install-executor').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = btn.getAttribute('data-agent-id');
        const engine = btn.getAttribute('data-engine');
        const targetAgent = this.agents.find(a => (a.id || a.agent_id) === agentId);
        if (targetAgent) {
          this.installModalAgent = targetAgent;
          this.installError = null;
          this.installSuccess = null;
          this.render();
        }
      });
    });

    // Open Booking Modal Button
    this.mainContainer.querySelectorAll('.btn-open-booking-modal').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = btn.getAttribute('data-agent-id');
        const targetAgent = this.agents.find(a => (a.id || a.agent_id) === agentId);
        if (targetAgent) {
          this.bookingModalAgent = targetAgent;
          this.render();
        }
      });
    });

    // ==========================================
    // AGENT-AKTIVITÄTEN (Restart, Deaktivieren, Gruppe)
    // ==========================================

    // Agent Neustarten
    this.mainContainer.querySelectorAll('.btn-action-restart-agent').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = btn.getAttribute('data-agent-id');
        this.restartAgent(agentId);
      });
    });

    // Agent Deaktivieren / Aktivieren
    this.mainContainer.querySelectorAll('.btn-action-toggle-disabled').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = btn.getAttribute('data-agent-id');
        this.toggleAgentDisabled(agentId);
      });
    });

    // Agent-Aktionen & Tools über das Header-Dropdown ausführen (inkl. CLI & Logs)
    this.mainContainer.querySelectorAll('.header-agent-action-dropdown').forEach(select => {
      select.addEventListener('change', (e) => {
        const agentId = select.getAttribute('data-agent-id');
        const action = select.value;
        if (!action) return;

        // Reset Auswahl auf Standard-Placeholder
        select.value = '';

        if (action === 'open_cli') {
          const ag = this.agents.find(a => (a.id || a.agent_id) === agentId);
          if (this.outputPanel) {
            this.outputPanel.openAgentTerminal(ag);
          } else if (window.outputPanel) {
            window.outputPanel.openAgentTerminal(ag);
          }
        } else if (action === 'open_logs') {
          const ag = this.agents.find(a => (a.id || a.agent_id) === agentId);
          if (this.outputPanel) {
            this.outputPanel.openAgentLogs(ag);
          } else if (window.outputPanel) {
            window.outputPanel.openAgentLogs(ag);
          }
        } else if (action === 'restart') {
          this.restartAgent(agentId);
        } else if (action === 'toggle') {
          this.toggleAgentDisabled(agentId);
        } else if (action === 'ping') {
          this.pingAgent(agentId);
        }
      });
    });

    // Gruppe verschieben (1:1 Modell mit sofortigem lokalen Verschieben)
    const saveGroupMoveBtn = this.mainContainer.querySelector('#btn-save-group-move');
    if (saveGroupMoveBtn) {
      saveGroupMoveBtn.addEventListener('click', () => {
        const agentId = saveGroupMoveBtn.getAttribute('data-agent-id');
        const select = this.mainContainer.querySelector('#select-move-agent-group');
        const newGroup = select ? select.value : 'Default Group';
        this.moveAgentToGroupLocally(agentId, newGroup);
      });
    }

    // ==========================================
    // NOTIZEN & BACKLOG-TASKS
    // ==========================================

    // Notizen speichern
    const saveNotesBtn = this.mainContainer.querySelector('#btn-save-agent-notes');
    if (saveNotesBtn) {
      saveNotesBtn.addEventListener('click', () => {
        const agentId = saveNotesBtn.getAttribute('data-agent-id');
        const textarea = this.mainContainer.querySelector('#textarea-agent-notes');
        const notes = textarea ? textarea.value : '';
        this.updateAgentDetails(agentId, { notes }, 'Agenten-Notizen erfolgreich gespeichert.');
      });
    }

    // Backlog-Task verknüpfen
    const linkTaskBtn = this.mainContainer.querySelector('#btn-link-backlog-task');
    if (linkTaskBtn) {
      linkTaskBtn.addEventListener('click', () => {
        const agentId = linkTaskBtn.getAttribute('data-agent-id');
        const select = this.mainContainer.querySelector('#select-add-backlog-task');
        const taskId = select ? select.value : '';
        if (taskId) {
          const agent = this.agents.find(a => (a.id || a.agent_id) === agentId);
          const currentConfig = agent?.config || agent?.config_json || {};
          const currentTaskIds = (currentConfig.backlog_task_ids || []).map(String);
          if (!currentTaskIds.includes(String(taskId))) {
            const updated = [...currentTaskIds, String(taskId)];
            this.updateAgentDetails(agentId, { backlog_task_ids: updated }, 'Backlog-Task erfolgreich verknüpft.');
          }
        }
      });
    }

    // Backlog-Task Verknüpfung aufheben
    this.mainContainer.querySelectorAll('.btn-unlink-agent-task').forEach(btn => {
      btn.addEventListener('click', () => {
        const agentId = btn.getAttribute('data-agent-id');
        const taskId = btn.getAttribute('data-task-id');
        const agent = this.agents.find(a => (a.id || a.agent_id) === agentId);
        const currentConfig = agent?.config || agent?.config_json || {};
        const currentTaskIds = (currentConfig.backlog_task_ids || []).map(String);
        const updated = currentTaskIds.filter(id => id !== String(taskId));
        this.updateAgentDetails(agentId, { backlog_task_ids: updated }, 'Verknüpfung zum Backlog-Task entfernt.');
      });
    });

    // Direktlinks zum Backlog aus der Tabelle oder dem Inspector
    this.mainContainer.querySelectorAll('.btn-jump-to-backlog').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const taskId = btn.getAttribute('data-task-id');
        if (window.openTaskInBacklog) {
          window.openTaskInBacklog(null, taskId);
        } else {
          window.dispatchEvent(new CustomEvent('open-backlog-task', { detail: { taskId } }));
        }
      });
    });

    // ==========================================
    // WORKSPACE & AUSFÜHRUNGSKONFIGURATION
    // ==========================================
    const saveConfigBtn = this.mainContainer.querySelector('#btn-save-agent-config');
    if (saveConfigBtn) {
      saveConfigBtn.addEventListener('click', () => {
        const agentId = saveConfigBtn.getAttribute('data-agent-id');
        const rootFolder = this.mainContainer.querySelector('#input-cfg-root-folder')?.value || '/app/workspace';
        const retentionRuns = parseInt(this.mainContainer.querySelector('#input-cfg-history-runs')?.value || '10', 10);
        const retentionDays = parseInt(this.mainContainer.querySelector('#input-cfg-history-days')?.value || '7', 10);
        const autoTransfer = Boolean(this.mainContainer.querySelector('#checkbox-cfg-auto-transfer')?.checked);
        const cleanupWorkspace = Boolean(this.mainContainer.querySelector('#checkbox-cfg-cleanup-workspace')?.checked);

        const configPayload = {
          root_folder: rootFolder.trim(),
          history_retention_runs: isNaN(retentionRuns) ? 10 : retentionRuns,
          history_retention_days: isNaN(retentionDays) ? 7 : retentionDays,
          auto_transfer_test_data: autoTransfer,
          cleanup_workspace_after_run: cleanupWorkspace
        };

        this.updateAgentDetails(agentId, { config: configPayload }, 'Workspace- & Ausführungskonfiguration gespeichert.');
      });
    }

    // Stop Active Run Button
    this.mainContainer.querySelectorAll('.btn-stop-agent-run').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = btn.getAttribute('data-agent-id');
        const runId = btn.getAttribute('data-run-id');
        this.stopAgentRun(agentId, runId);
      });
    });

    // CLI & Logs unten im dedizierten Output-Panel öffnen
    const openCliBottomBtn = this.mainContainer.querySelector('#btn-open-agent-cli-bottom');
    if (openCliBottomBtn) {
      openCliBottomBtn.addEventListener('click', () => {
        const agentId = openCliBottomBtn.getAttribute('data-agent-id') || this.selectedAgentId;
        const ag = this.agents.find(a => (a.id || a.agent_id) === agentId);
        if (this.outputPanel) {
          this.outputPanel.openAgentTerminal(ag);
        } else if (window.outputPanel) {
          window.outputPanel.openAgentTerminal(ag);
        }
      });
    }

    const openLogsBottomBtn = this.mainContainer.querySelector('#btn-open-agent-logs-bottom');
    if (openLogsBottomBtn) {
      openLogsBottomBtn.addEventListener('click', () => {
        const agentId = openLogsBottomBtn.getAttribute('data-agent-id') || this.selectedAgentId;
        const ag = this.agents.find(a => (a.id || a.agent_id) === agentId);
        if (this.outputPanel) {
          this.outputPanel.openAgentLogs(ag);
        } else if (window.outputPanel) {
          window.outputPanel.openAgentLogs(ag);
        }
      });
    }

    // ==========================================
    // INTERAKTIVE AGENTEN-KONSOLE (CLI)
    // ==========================================
    const terminalInput = this.mainContainer.querySelector('#agent-terminal-input');
    const execTerminalBtn = this.mainContainer.querySelector('#btn-exec-agent-terminal');
    const clearConsoleBtn = this.mainContainer.querySelector('#btn-clear-agent-console');

    if (terminalInput) {
      terminalInput.focus();

      terminalInput.addEventListener('keydown', (e) => {
        const agentId = this.selectedAgentId;
        if (!agentId) return;

        if (e.key === 'Enter') {
          e.preventDefault();
          const cmd = terminalInput.value;
          this.executeConsoleCommand(agentId, cmd);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          const history = this.consoleInputHistories[agentId] || [];
          if (history.length > 0) {
            let idx = this.consoleHistoryIndices[agentId];
            if (idx === -1 || idx === undefined) {
              idx = history.length - 1;
            } else if (idx > 0) {
              idx--;
            }
            this.consoleHistoryIndices[agentId] = idx;
            terminalInput.value = history[idx] || '';
          }
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          const history = this.consoleInputHistories[agentId] || [];
          if (history.length > 0) {
            let idx = this.consoleHistoryIndices[agentId];
            if (idx !== -1 && idx < history.length - 1) {
              idx++;
              this.consoleHistoryIndices[agentId] = idx;
              terminalInput.value = history[idx] || '';
            } else {
              this.consoleHistoryIndices[agentId] = -1;
              terminalInput.value = '';
            }
          }
        }
      });
    }

    if (execTerminalBtn) {
      execTerminalBtn.addEventListener('click', () => {
        const agentId = execTerminalBtn.getAttribute('data-agent-id') || this.selectedAgentId;
        const input = this.mainContainer.querySelector('#agent-terminal-input');
        if (agentId && input) {
          this.executeConsoleCommand(agentId, input.value);
        }
      });
    }

    this.mainContainer.querySelectorAll('.btn-quick-console-cmd').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = btn.getAttribute('data-agent-id') || this.selectedAgentId;
        const cmd = btn.getAttribute('data-cmd');
        if (agentId && cmd) {
          this.executeConsoleCommand(agentId, cmd);
        }
      });
    });

    if (clearConsoleBtn) {
      clearConsoleBtn.addEventListener('click', () => {
        const agentId = clearConsoleBtn.getAttribute('data-agent-id') || this.selectedAgentId;
        if (agentId) {
          this.consoleHistories[agentId] = [];
          this.render();
        }
      });
    }

    // ==========================================
    // AGENTEN- & RUN-LOGS
    // ==========================================
    const refreshLogsBtn = this.mainContainer.querySelector('#btn-refresh-agent-logs');
    if (refreshLogsBtn) {
      refreshLogsBtn.addEventListener('click', () => {
        const agentId = refreshLogsBtn.getAttribute('data-agent-id') || this.selectedAgentId;
        if (agentId) {
          this.fetchAgentLogs(agentId);
        }
      });
    }

    const autoRefreshCheckbox = this.mainContainer.querySelector('#checkbox-agent-logs-autorefresh');
    if (autoRefreshCheckbox) {
      autoRefreshCheckbox.addEventListener('change', (e) => {
        this.logAutoRefresh = Boolean(e.target.checked);
        if (this.logAutoRefresh && this.selectedAgentId) {
          this.startLogAutoRefresh(this.selectedAgentId);
        } else {
          this.stopLogAutoRefresh();
        }
      });
    }

    const logFilterInput = this.mainContainer.querySelector('#input-filter-agent-logs');
    if (logFilterInput) {
      logFilterInput.addEventListener('input', (e) => {
        this.logsFilter = e.target.value;
        const logScreen = this.mainContainer.querySelector('#agent-log-viewer-screen');
        if (logScreen && this.selectedAgentId) {
          const currentLogs = this.agentLogs[this.selectedAgentId]?.lines || [];
          logScreen.innerHTML = renderLogLines(currentLogs, this.logsFilter);
        }
      });
    }

    const copyLogsBtn = this.mainContainer.querySelector('#btn-copy-agent-logs');
    if (copyLogsBtn) {
      copyLogsBtn.addEventListener('click', () => {
        const agentId = this.selectedAgentId;
        const logsData = agentId ? this.agentLogs[agentId] : null;
        const textToCopy = logsData ? (logsData.raw_logs || (logsData.lines || []).join('\n')) : '';
        if (navigator.clipboard) {
          navigator.clipboard.writeText(textToCopy).then(() => {
            if (this.notifications) {
              this.notifications.show('Agent-Logs in die Zwischenablage kopiert', 'info');
            }
          }).catch(err => {
            console.error('Kopieren fehlgeschlagen:', err);
          });
        }
      });
    }

    // ==========================================
    // MODAL EVENTS
    // ==========================================
    const closeInstallBtn = this.mainContainer.querySelector('#btn-close-install-modal');
    const closeInstallFooter = this.mainContainer.querySelector('#btn-close-install-modal-footer');
    if (closeInstallBtn) closeInstallBtn.addEventListener('click', () => { this.installModalAgent = null; this.render(); });
    if (closeInstallFooter) closeInstallFooter.addEventListener('click', () => { this.installModalAgent = null; this.render(); });

    this.mainContainer.querySelectorAll('.btn-confirm-install-executor').forEach(btn => {
      btn.addEventListener('click', () => {
        const agentId = btn.getAttribute('data-agent-id');
        const engine = btn.getAttribute('data-engine');
        this.triggerInstall(agentId, engine);
      });
    });

    const closeBookingBtn = this.mainContainer.querySelector('#btn-close-booking-modal');
    const closeBookingCancel = this.mainContainer.querySelector('#btn-close-booking-modal-cancel');
    if (closeBookingBtn) closeBookingBtn.addEventListener('click', () => { this.bookingModalAgent = null; this.render(); });
    if (closeBookingCancel) closeBookingCancel.addEventListener('click', () => { this.bookingModalAgent = null; this.render(); });

    const submitBookingBtn = this.mainContainer.querySelector('#btn-submit-booking');
    if (submitBookingBtn) {
      submitBookingBtn.addEventListener('click', () => {
        const agentId = submitBookingBtn.getAttribute('data-agent-id');
        this.submitBooking(agentId);
      });
    }

    const closeGuideBtn = this.mainContainer.querySelector('#btn-close-guide-modal');
    const closeGuideAction = this.mainContainer.querySelector('#btn-close-guide-modal-action');
    if (closeGuideBtn) closeGuideBtn.addEventListener('click', () => { this.guideModalOpen = false; this.render(); });
    if (closeGuideAction) closeGuideAction.addEventListener('click', () => { this.guideModalOpen = false; this.render(); });

    const closeGroupModalBtn = this.mainContainer.querySelector('#btn-close-group-modal');
    const closeGroupCancel = this.mainContainer.querySelector('#btn-close-group-modal-cancel');
    if (closeGroupModalBtn) closeGroupModalBtn.addEventListener('click', () => { this.groupModalOpen = false; this.render(); });
    if (closeGroupCancel) closeGroupCancel.addEventListener('click', () => { this.groupModalOpen = false; this.render(); });

    const submitGroupBtn = this.mainContainer.querySelector('#btn-submit-create-group');
    const groupNameInput = this.mainContainer.querySelector('#input-create-group-name');
    if (submitGroupBtn && groupNameInput) {
      const handleCreateGroup = async () => {
        const name = groupNameInput.value.trim();
        if (!name) return;
        try {
          submitGroupBtn.disabled = true;
          const res = await fetch('/api/v1/cluster/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name,
              network_speed: '1 Gbit/s LAN',
              is_disabled: false
            })
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Anlegen der Gruppe');
          }
          this.selectedTreeNode = 'GROUP:' + name;
          this.groupModalOpen = false;
          await this.fetchClusterData(true);
          this.render();
          if (this.notifications) {
            this.notifications.show(`Gruppe "${name}" erfolgreich angelegt.`, 'success');
          }
        } catch (err) {
          if (this.notifications) {
            this.notifications.show(err.message, 'error');
          }
        } finally {
          submitGroupBtn.disabled = false;
        }
      };
      submitGroupBtn.addEventListener('click', handleCreateGroup);
      groupNameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleCreateGroup();
        }
      });
    }

    // Gruppen-Eigenschaften im Filterbereich (Automatische Vererbung an alle Agenten)
    const btnSaveGroup = this.mainContainer.querySelector('#btn-save-group-properties');
    const netSelect = this.mainContainer.querySelector('#group-prop-network');
    const disToggle = this.mainContainer.querySelector('#group-prop-disabled');
    const reasonInput = this.mainContainer.querySelector('#group-prop-reason');

    const handleUpdateGroup = async (sourceElement) => {
      const groupName = (sourceElement && sourceElement.getAttribute('data-group-name'))
        || (btnSaveGroup && btnSaveGroup.getAttribute('data-group-name'))
        || (netSelect && netSelect.getAttribute('data-group-name'))
        || (disToggle && disToggle.getAttribute('data-group-name'));

      if (!groupName) return;

      const network_speed = netSelect ? netSelect.value : undefined;
      const is_disabled = disToggle ? disToggle.checked : false;
      const disabled_reason = reasonInput ? reasonInput.value.trim() : '';

      try {
        if (btnSaveGroup) btnSaveGroup.disabled = true;
        const res = await fetch(`/api/v1/cluster/groups/${encodeURIComponent(groupName)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            network_speed,
            is_disabled,
            disabled_reason,
            apply_to_agents: true
          })
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.detail || 'Fehler beim Aktualisieren der Gruppe');
        }
        if (this.notifications) {
          this.notifications.show(`Gruppe "${groupName}" aktualisiert: Einstellungen automatisch an alle Agenten vererbt.`, 'success');
        }
        await this.fetchClusterData(true);
        this.render();
      } catch (err) {
        if (this.notifications) {
          this.notifications.show(err.message, 'error');
        }
      } finally {
        if (btnSaveGroup) btnSaveGroup.disabled = false;
      }
    };

    if (netSelect) {
      netSelect.addEventListener('change', () => handleUpdateGroup(netSelect));
    }
    if (disToggle) {
      disToggle.addEventListener('change', () => handleUpdateGroup(disToggle));
    }
    if (reasonInput) {
      reasonInput.addEventListener('change', () => handleUpdateGroup(reasonInput));
      reasonInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          reasonInput.blur();
        }
      });
    }
    if (btnSaveGroup) {
      btnSaveGroup.addEventListener('click', () => handleUpdateGroup(btnSaveGroup));
    }

    // Gruppe löschen
    const btnDeleteGroup = this.mainContainer.querySelector('#btn-delete-group');
    if (btnDeleteGroup) {
      btnDeleteGroup.addEventListener('click', async () => {
        const groupName = btnDeleteGroup.getAttribute('data-group-name');
        if (!confirm(`Gruppe "${groupName}" wirklich löschen? Alle zugeordneten Agenten wechseln in die Standard-Gruppe.`)) return;
        try {
          btnDeleteGroup.disabled = true;
          const res = await fetch(`/api/v1/cluster/groups/${encodeURIComponent(groupName)}`, {
            method: 'DELETE'
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Löschen der Gruppe');
          }
          this.selectedTreeNode = 'ALL';
          if (this.notifications) {
            this.notifications.show(`Gruppe "${groupName}" gelöscht.`, 'info');
          }
          await this.fetchClusterData(true);
          this.render();
        } catch (err) {
          if (this.notifications) {
            this.notifications.show(err.message, 'error');
          }
        } finally {
          btnDeleteGroup.disabled = false;
        }
      });
    }
  }
};
