/**
 * cluster_monitor.js
 * Controller-Komponente für das Lasttest-Cluster & verteilte Agenten.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 * Sämtliches HTML liegt in ./cluster_monitor.template.js
 * 
 * Steuert:
 *   - Sidebar-Mount: Cluster-Baum & 1:1 Gruppen-Filter mit aufklappbaren Agenten-Blattknoten
 *   - Haupt-Mount: High-Density Liste, Detail-Inspector mit Notizen, Backlog-Backlinks, Ausführungskonfig & Modals
 */

import { 
  renderClusterSidebarTemplate, 
  renderClusterMonitorTemplate 
} from './cluster_monitor.template.js';

export class ClusterMonitor {
  constructor(options = {}) {
    this.mainContainer = null;
    this.sidebarContainer = null;
    this.projects = options.projects || [];
    this.currentProject = options.currentProject || null;
    this.currentUser = options.currentUser || null;
    this.notifications = options.notifications || null;
    this.backlogTasks = options.backlogTasks || [];

    // State
    this.agents = [];
    this.groups = [{ name: 'Default Group', count: 0 }];
    this.listenerInfo = { cluster_listener_port: 9110, listener_port: 9110, status: 'listening' };
    this.selectedAgentId = null;
    this.selectedTreeNode = 'ALL';
    this.collapsedNodes = new Set();
    this.activeInspectorTab = 'OVERVIEW';
    this.isRefreshing = false;
    this.searchQuery = '';
    this.installModalAgent = null;
    this.bookingModalAgent = null;
    this.guideModalOpen = false;
    this.groupModalOpen = false;
    this.installingEngine = null;
    this.installError = null;
    this.installSuccess = null;

    // Splitter Breiten aus LocalStorage oder Defaults
    this.sidebarWidth = parseInt(localStorage.getItem('luprunner_sidebar_width') || '260', 10);
    this.inspectorWidth = parseInt(localStorage.getItem('luprunner_cluster_inspector_width') || '460', 10);

    // Polling Interval
    this.refreshTimer = null;
  }

  mount(mainContainer, sidebarContainer = null) {
    this.mainContainer = mainContainer;
    if (sidebarContainer) {
      this.sidebarContainer = sidebarContainer;
    }
    this.fetchClusterData();
    this.startAutoRefresh();
  }

  destroy() {
    this.stopAutoRefresh();
  }

  setProjects(projects) {
    this.projects = projects || [];
    if (this.mainContainer || this.sidebarContainer) {
      this.render();
    }
  }

  setBacklogTasks(tasks) {
    this.backlogTasks = tasks || [];
    if (this.mainContainer) {
      this.render();
    }
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  render() {
    // 1. Sidebar rendern (Links anstelle des Projektbaums)
    if (this.sidebarContainer) {
      this.sidebarContainer.innerHTML = renderClusterSidebarTemplate({
        agents: this.agents,
        selectedTreeNode: this.selectedTreeNode,
        selectedAgentId: this.selectedAgentId,
        groups: this.groups,
        collapsedNodes: this.collapsedNodes,
        listenerInfo: this.listenerInfo,
        sidebarWidth: this.sidebarWidth
      });
      this.attachSidebarEvents();
    }

    // 2. Hauptbereich rendern (Zentraler Arbeitsbereich)
    if (this.mainContainer) {
      this.mainContainer.innerHTML = renderClusterMonitorTemplate({
        agents: this.agents,
        groups: this.groups,
        listenerInfo: this.listenerInfo,
        selectedAgentId: this.selectedAgentId,
        selectedTreeNode: this.selectedTreeNode,
        activeInspectorTab: this.activeInspectorTab,
        isRefreshing: this.isRefreshing,
        searchQuery: this.searchQuery,
        installModalAgent: this.installModalAgent,
        bookingModalAgent: this.bookingModalAgent,
        guideModalOpen: this.guideModalOpen,
        groupModalOpen: this.groupModalOpen,
        installingEngine: this.installingEngine,
        installError: this.installError,
        installSuccess: this.installSuccess,
        projects: this.projects,
        backlogTasks: this.backlogTasks,
        inspectorWidth: this.inspectorWidth
      });
      this.attachMainEvents();
    }

    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  attachSidebarEvents() {
    if (!this.sidebarContainer) return;

    // Baum-Aufklapp/Zuklapp Chevron Klick
    this.sidebarContainer.querySelectorAll('.btn-toggle-tree-collapse[data-collapse-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const collapseId = btn.getAttribute('data-collapse-id');
        if (this.collapsedNodes.has(collapseId)) {
          this.collapsedNodes.delete(collapseId);
        } else {
          this.collapsedNodes.add(collapseId);
        }
        this.render();
      });
    });

    // Baum-Knoten Klick (Gesamt, Gruppen, Status, Typen)
    this.sidebarContainer.querySelectorAll('[data-tree-node]').forEach(node => {
      node.addEventListener('click', (e) => {
        if (e.target.closest('.btn-toggle-tree-collapse')) return;
        this.selectedTreeNode = node.getAttribute('data-tree-node') || 'ALL';
        this.render();
      });
    });

    // Direkter Klick auf einen Agenten-Knoten im Baum (analog zu Skript im Projektbaum)
    this.sidebarContainer.querySelectorAll('.tree-agent-item[data-agent-id]').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = item.getAttribute('data-agent-id');
        this.selectedAgentId = agentId;
        this.render();
      });
    });

    // Neue Gruppe anlegen Button
    const createGroupBtn = this.sidebarContainer.querySelector('#btn-tree-create-group');
    if (createGroupBtn) {
      createGroupBtn.addEventListener('click', () => {
        this.groupModalOpen = true;
        this.render();
      });
    }

    // Agent anbinden Button im Sidebar Footer
    const addAgentBtn = this.sidebarContainer.querySelector('#btn-tree-add-agent');
    if (addAgentBtn) {
      addAgentBtn.addEventListener('click', () => {
        this.guideModalOpen = true;
        this.render();
      });
    }

    // Vertikaler Sidebar Splitter Drag & Resize
    const sidebarSplitter = this.sidebarContainer.querySelector('#cluster-sidebar-splitter');
    if (sidebarSplitter) {
      let isDragging = false;
      let startX = 0;
      let startWidth = this.sidebarWidth;

      sidebarSplitter.onmousedown = (e) => {
        isDragging = true;
        startX = e.clientX;
        startWidth = this.sidebarWidth;
        document.body.style.cursor = 'ew-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          if (!isDragging) return;
          const delta = moveEvt.clientX - startX;
          const newWidth = Math.max(180, Math.min(650, startWidth + delta));
          this.sidebarWidth = newWidth;
          try {
            localStorage.setItem('luprunner_sidebar_width', String(newWidth));
          } catch (_) {}
          const wrap = this.sidebarContainer.querySelector('#cluster-sidebar-wrap');
          if (wrap) wrap.style.width = `${newWidth}px`;
          const expWrap = document.getElementById('explorer-panel-wrap');
          if (expWrap) expWrap.style.width = `${newWidth}px`;
          const bklWrap = document.getElementById('backlog-sidebar-wrap');
          if (bklWrap) bklWrap.style.width = `${newWidth}px`;
          window.dispatchEvent(new Event('resize'));
        };

        const onMouseUp = () => {
          isDragging = false;
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      };
    }
  }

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

    // Reset Filter Button
    const resetFilterBtn = this.mainContainer.querySelector('#btn-reset-tree-filter');
    if (resetFilterBtn) {
      resetFilterBtn.addEventListener('click', () => {
        this.selectedTreeNode = 'ALL';
        this.render();
      });
    }

    // Table Row Selection
    this.mainContainer.querySelectorAll('.table-agent-row[data-agent-id]').forEach(row => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const agentId = row.getAttribute('data-agent-id');
        this.selectedAgentId = this.selectedAgentId === agentId ? null : agentId;
        this.render();
      });
    });

    // Deselect Agent / Close Inspector
    const deselectBtn = this.mainContainer.querySelector('#btn-deselect-agent');
    if (deselectBtn) {
      deselectBtn.addEventListener('click', () => {
        this.selectedAgentId = null;
        this.render();
      });
    }
    const closeInspectorBtn = this.mainContainer.querySelector('#btn-close-inspector');
    if (closeInspectorBtn) {
      closeInspectorBtn.addEventListener('click', () => {
        this.selectedAgentId = null;
        this.render();
      });
    }

    // Inspector Tab Switching
    this.mainContainer.querySelectorAll('.inspector-tab-btn[data-tab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', () => {
        this.activeInspectorTab = tabBtn.getAttribute('data-tab') || 'OVERVIEW';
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

    // Gruppe verschieben (1:1 Modell)
    const saveGroupMoveBtn = this.mainContainer.querySelector('#btn-save-group-move');
    if (saveGroupMoveBtn) {
      saveGroupMoveBtn.addEventListener('click', () => {
        const agentId = saveGroupMoveBtn.getAttribute('data-agent-id');
        const select = this.mainContainer.querySelector('#select-move-agent-group');
        const newGroup = select ? select.value : 'Default Group';
        this.updateAgentDetails(agentId, { group_name: newGroup }, `Agent in Gruppe "${newGroup}" verschoben.`);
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

    const closeGroupBtn = this.mainContainer.querySelector('#btn-close-group-modal');
    const closeGroupCancel = this.mainContainer.querySelector('#btn-close-group-modal-cancel');
    if (closeGroupBtn) closeGroupBtn.addEventListener('click', () => { this.groupModalOpen = false; this.render(); });
    if (closeGroupCancel) closeGroupCancel.addEventListener('click', () => { this.groupModalOpen = false; this.render(); });

    const submitGroupBtn = this.mainContainer.querySelector('#btn-submit-create-group');
    const groupNameInput = this.mainContainer.querySelector('#input-create-group-name');
    if (submitGroupBtn && groupNameInput) {
      const handleCreateGroup = () => {
        const name = groupNameInput.value.trim();
        if (name) {
          if (!this.groups.some(g => g.name === name)) {
            this.groups.push({ name, count: 0 });
          }
          this.selectedTreeNode = 'GROUP:' + name;
          this.groupModalOpen = false;
          this.render();
          if (this.notifications) {
            this.notifications.show(`Gruppe "${name}" angelegt. Weise nun Agenten dieser Gruppe zu.`, 'info');
          }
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

    // Vertikaler Inspector Splitter Drag & Resize
    const inspectorSplitter = this.mainContainer.querySelector('#cluster-inspector-splitter');
    if (inspectorSplitter) {
      let isDragging = false;
      let startX = 0;
      let startWidth = this.inspectorWidth;

      inspectorSplitter.onmousedown = (e) => {
        isDragging = true;
        startX = e.clientX;
        startWidth = this.inspectorWidth;
        document.body.style.cursor = 'ew-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          if (!isDragging) return;
          const delta = startX - moveEvt.clientX;
          const containerWidth = this.mainContainer.clientWidth || 1000;
          const maxWidth = Math.max(300, containerWidth - 300);
          const newWidth = Math.max(280, Math.min(maxWidth, startWidth + delta));
          this.inspectorWidth = newWidth;
          try {
            localStorage.setItem('luprunner_cluster_inspector_width', String(newWidth));
          } catch (_) {}
          const panel = this.mainContainer.querySelector('#cluster-inspector-panel');
          if (panel) panel.style.width = `${newWidth}px`;
          window.dispatchEvent(new Event('resize'));
        };

        const onMouseUp = () => {
          isDragging = false;
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      };
    }
  }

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
        this.agents = await agentsRes.json();
      }
      if (handshakeRes.ok) {
        this.listenerInfo = await handshakeRes.json();
      }
      if (groupsRes && groupsRes.ok) {
        this.groups = await groupsRes.json();
      }
    } catch (err) {
      console.warn('Cluster-Daten konnten nicht geladen werden:', err);
    } finally {
      this.isRefreshing = false;
      this.render();
    }
  }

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
      const idx = this.agents.findIndex(a => (a.id || a.agent_id) === agentId);
      if (idx !== -1) {
        this.agents[idx] = updatedAgent;
      }

      if (this.notifications && successMsg) {
        this.notifications.show(successMsg, 'success');
      }
      this.fetchClusterData(false);
    } catch (err) {
      console.error('Fehler bei updateAgentDetails:', err);
      if (this.notifications) {
        this.notifications.show(err.message, 'error');
      }
    }
  }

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
  }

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
  }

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
  }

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
  }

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
  }

  startAutoRefresh(seconds = 5) {
    this.stopAutoRefresh();
    this.refreshTimer = setInterval(() => {
      if (!this.installModalAgent && !this.bookingModalAgent && !this.guideModalOpen && !this.groupModalOpen) {
        this.fetchClusterData(false);
      }
    }, seconds * 1000);
  }

  stopAutoRefresh() {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }
}
