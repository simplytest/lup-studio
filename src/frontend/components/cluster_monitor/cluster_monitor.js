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
  renderClusterMonitorTemplate,
  renderLogLines
} from './cluster_monitor.template.js?v=20261020f';

export class ClusterMonitor {
  constructor(options = {}) {
    this.mainContainer = null;
    this.sidebarContainer = null;
    this.projects = options.projects || [];
    this.currentProject = options.currentProject || null;
    this.currentUser = options.currentUser || null;
    this.notifications = options.notifications || null;
    this.outputPanel = options.outputPanel || null;
    this.onSelectAgent = options.onSelectAgent || null;
    this.onAgentsUpdated = options.onAgentsUpdated || null;
    this.backlogTasks = options.backlogTasks || [];

    // Bindings
    this.selectAgent = this.selectAgent.bind(this);

    // State
    this.agents = [];
    this.groups = [{ name: 'Default Group', count: 0 }];
    this.listenerInfo = { cluster_listener_port: 9110, listener_port: 9110, status: 'listening' };
    this.selectedAgentId = null;
    this.selectedTreeNode = 'ALL';
    this.activeFilterTag = 'ALL';
    this.selectedStatusFilters = new Set();
    this.selectedTechFilters = new Set();
    this.statusComboboxOpen = false;
    this.techComboboxOpen = false;
    this.collapsedNodes = new Set();
    this.collapsedTableGroups = new Set();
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

    // Draft Notizen & Debounce Timers (Verhindert Datenverlust bei periodischem Polling)
    this.draftNotes = {}; // { [agentId]: string }
    this.noteDebounceTimers = {}; // { [agentId]: timer }

    // Remote-Konsole State
    this.consoleHistories = {}; // { [agentId]: [ { command, stdout, stderr, exit_code, cwd, duration_ms, timestamp } ] }
    this.consoleCwds = {}; // { [agentId]: string }
    this.consoleInputHistories = {}; // { [agentId]: string[] }
    this.consoleHistoryIndices = {}; // { [agentId]: number }
    this.isExecutingCommand = false;

    // Logs State
    this.agentLogs = {}; // { [agentId]: { lines: [], raw_logs: '', source: 'ALL' } }
    this.isLoadingLogs = false;
    this.logsFilter = '';
    this.logAutoRefresh = false;
    this.logRefreshTimer = null;

    // Splitter Breiten aus LocalStorage oder Defaults
    this.sidebarWidth = parseInt(localStorage.getItem('luprunner_sidebar_width') || '260', 10);
    this.inspectorWidth = parseInt(localStorage.getItem('luprunner_cluster_inspector_width') || '460', 10);
    this.treePropertiesHeight = parseInt(localStorage.getItem('luprunner_cluster_tree_prop_height') || '220', 10);

    // Polling Interval
    this.refreshTimer = null;

    // Globaler Klick-Listener zum Schließen geöffneter Filter-Comboboxen
    document.addEventListener('click', (e) => {
      if (this.statusComboboxOpen || this.techComboboxOpen) {
        const statusBox = this.mainContainer?.querySelector('#combobox-status-container');
        const techBox = this.mainContainer?.querySelector('#combobox-tech-container');
        const clickedInsideStatus = statusBox && statusBox.contains(e.target);
        const clickedInsideTech = techBox && techBox.contains(e.target);
        if (!clickedInsideStatus && !clickedInsideTech) {
          this.statusComboboxOpen = false;
          this.techComboboxOpen = false;
          this.render();
        }
      }
    });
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
    this.stopLogAutoRefresh();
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

  selectAgent(agentId) {
    this.selectedAgentId = agentId != null ? String(agentId) : null;
    const ag = this.selectedAgentId ? this.agents.find(a => String(a.id || a.agent_id) === this.selectedAgentId) : null;
    if (ag) {
      const agGroup = ag.group_name || (ag.groups && ag.groups[0]) || 'Default Group';
      // Wenn eine Gruppe aktiv selektiert war, wechsle synchron zur Gruppe des gewählten Agenten
      if (this.selectedTreeNode && this.selectedTreeNode.startsWith('GROUP:')) {
        this.selectedTreeNode = 'GROUP:' + agGroup;
      }
      this.collapsedNodes.delete('GROUP:' + agGroup);
      if (this.collapsedTableGroups) {
        this.collapsedTableGroups.delete(agGroup);
      }
    }
    if (this.onSelectAgent) {
      this.onSelectAgent(ag || null);
    }
    this.render();
  }

  render() {
    // 0. Vor dem Rendern: Fokus und Cursor von Formularfeldern (z.B. Notiz) sichern
    const activeEl = document.activeElement;
    const isNotesActive = activeEl && activeEl.id === 'tree-prop-agent-notes';
    const notesSelStart = isNotesActive ? activeEl.selectionStart : null;
    const notesSelEnd = isNotesActive ? activeEl.selectionEnd : null;

    // 1. Sidebar rendern (Links anstelle des Projektbaums)
    if (this.sidebarContainer) {
      this.sidebarContainer.innerHTML = renderClusterSidebarTemplate({
        agents: this.agents,
        selectedTreeNode: this.selectedTreeNode,
        selectedAgentId: this.selectedAgentId,
        groups: this.groups,
        collapsedNodes: this.collapsedNodes,
        listenerInfo: this.listenerInfo,
        sidebarWidth: this.sidebarWidth,
        backlogTasks: this.backlogTasks,
        propertiesHeight: this.treePropertiesHeight
      });
      this.attachSidebarEvents();

      // Fokus & Cursor im Notizfeld nahtlos wiederherstellen
      if (isNotesActive) {
        const restoredNotes = this.sidebarContainer.querySelector('#tree-prop-agent-notes');
        if (restoredNotes) {
          restoredNotes.focus();
          if (notesSelStart !== null && notesSelEnd !== null) {
            restoredNotes.setSelectionRange(notesSelStart, notesSelEnd);
          }
        }
      }
    }

    // 2. Hauptbereich rendern (Zentraler Arbeitsbereich)
    if (this.mainContainer) {
      // Vor dem Rendern Scrollpositionen von Tabelle und Arbeitsbereich sichern
      const tablePanel = this.mainContainer.querySelector('#cluster-table-panel');
      const savedScrollLeft = tablePanel ? tablePanel.scrollLeft : 0;
      const savedScrollTop = tablePanel ? tablePanel.scrollTop : 0;

      const activeAgentId = this.selectedAgentId;
      const currentConsoleHistory = activeAgentId ? (this.consoleHistories[activeAgentId] || []) : [];
      const currentConsoleCwd = activeAgentId ? (this.consoleCwds[activeAgentId] || '') : '';
      const currentLogs = activeAgentId ? (this.agentLogs[activeAgentId] || { lines: [], raw_logs: '', source: 'ALL' }) : { lines: [], raw_logs: '', source: 'ALL' };

      const consoleState = {
        history: currentConsoleHistory,
        cwd: currentConsoleCwd,
        isExecuting: this.isExecutingCommand
      };

      const logsState = {
        lines: currentLogs.lines || [],
        raw_logs: currentLogs.raw_logs || '',
        isLoading: this.isLoadingLogs,
        autoRefresh: this.logAutoRefresh,
        filter: this.logsFilter,
        source: currentLogs.source || 'ALL'
      };

      this.mainContainer.innerHTML = renderClusterMonitorTemplate({
        agents: this.agents,
        groups: this.groups,
        listenerInfo: this.listenerInfo,
        selectedAgentId: this.selectedAgentId,
        selectedTreeNode: this.selectedTreeNode,
        selectedStatusFilters: this.selectedStatusFilters,
        selectedTechFilters: this.selectedTechFilters,
        statusComboboxOpen: this.statusComboboxOpen,
        techComboboxOpen: this.techComboboxOpen,
        activeFilterTag: this.activeFilterTag,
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
        inspectorWidth: this.inspectorWidth,
        consoleState,
        logsState,
        collapsedTableGroups: this.collapsedTableGroups
      });
      this.attachMainEvents();

      // Scrollposition der Tabelle nach innerHTML-Update sofort nahtlos wiederherstellen!
      const newTablePanel = this.mainContainer.querySelector('#cluster-table-panel');
      if (newTablePanel) {
        newTablePanel.scrollLeft = savedScrollLeft;
        newTablePanel.scrollTop = savedScrollTop;
      }

      // Auto-Scroll für Konsole und Logs
      if (this.activeInspectorTab === 'CONSOLE') {
        const terminalOutput = this.mainContainer.querySelector('#agent-terminal-output');
        if (terminalOutput) {
          terminalOutput.scrollTop = terminalOutput.scrollHeight;
        }
      } else if (this.activeInspectorTab === 'LOGS') {
        const logScreen = this.mainContainer.querySelector('#agent-log-viewer-screen');
        if (logScreen) {
          logScreen.scrollTop = logScreen.scrollHeight;
        }
      }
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

    // Baum-Knoten Klick (Gesamt, Gruppen)
    this.sidebarContainer.querySelectorAll('[data-tree-node]').forEach(node => {
      node.addEventListener('click', (e) => {
        if (e.target.closest('.btn-toggle-tree-collapse')) return;
        const targetNode = node.getAttribute('data-tree-node') || 'ALL';
        this.selectedTreeNode = targetNode;
        this.activeFilterTag = 'ALL';
        if (targetNode === 'ALL') {
          this.selectAgent(null);
        } else {
          this.render();
        }
      });
    });

    // Direkter Klick auf einen Agenten-Knoten im Baum (analog zu Skript im Projektbaum)
    this.sidebarContainer.querySelectorAll('.tree-agent-item[data-agent-id]').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = item.getAttribute('data-agent-id');
        this.selectAgent(agentId);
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

    // Horizontaler Splitter für Agenten-Eigenschaften im Baum
    const propSplitter = this.sidebarContainer.querySelector('#cluster-tree-prop-splitter');
    if (propSplitter) {
      let isDragging = false;
      let startY = 0;
      let startHeight = this.treePropertiesHeight;

      propSplitter.onmousedown = (e) => {
        isDragging = true;
        startY = e.clientY;
        startHeight = this.treePropertiesHeight;
        document.body.style.cursor = 'ns-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          if (!isDragging) return;
          const delta = startY - moveEvt.clientY;
          const newHeight = Math.max(100, Math.min(480, startHeight + delta));
          this.treePropertiesHeight = newHeight;
          try {
            localStorage.setItem('luprunner_cluster_tree_prop_height', String(newHeight));
          } catch (_) {}
          const propPanel = this.sidebarContainer.querySelector('#cluster-tree-agent-properties');
          if (propPanel) propPanel.style.height = `${newHeight}px`;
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

    // Button Auswahl aufheben im Eigenschafts-Panel
    const closePropBtn = this.sidebarContainer.querySelector('#btn-tree-prop-close');
    if (closePropBtn) {
      closePropBtn.addEventListener('click', () => {
        this.selectAgent(null);
      });
    }

    // 1. Eigenschaft Notiz (Debounced Auto-Save & Lokaler Draft gegen Polling-Verlust)
    const propNotes = this.sidebarContainer.querySelector('#tree-prop-agent-notes');
    if (propNotes) {
      const agentId = propNotes.getAttribute('data-agent-id');
      const saveNote = (immediate = false) => {
        const notes = propNotes.value;
        const agent = this.agents.find(a => String(a.id || a.agent_id) === String(agentId));
        if (agent) {
          agent.notes = notes;
        }
        delete this.draftNotes[agentId];
        if (this.noteDebounceTimers[agentId]) {
          clearTimeout(this.noteDebounceTimers[agentId]);
          delete this.noteDebounceTimers[agentId];
        }
        this.updateAgentDetails(agentId, { notes: notes.trim() }, immediate ? 'Agenten-Notiz gespeichert.' : null);
      };

      propNotes.addEventListener('input', (e) => {
        const val = e.target.value;
        if (!this.draftNotes) this.draftNotes = {};
        this.draftNotes[agentId] = val;
        const agent = this.agents.find(a => String(a.id || a.agent_id) === String(agentId));
        if (agent) {
          agent.notes = val;
        }
        if (!this.noteDebounceTimers) this.noteDebounceTimers = {};
        clearTimeout(this.noteDebounceTimers[agentId]);
        this.noteDebounceTimers[agentId] = setTimeout(() => {
          saveNote(false);
        }, 800);
      });

      propNotes.addEventListener('change', () => saveNote(true));
      propNotes.addEventListener('blur', () => saveNote(true));
      propNotes.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          saveNote(true);
          propNotes.blur();
        }
      });
    }

    // 2. Eigenschaft Backlog (Checkbox-Dropdown & Direktlinks)
    const toggleBacklogBtn = this.sidebarContainer.querySelector('#btn-toggle-backlog-dropdown');
    const backlogMenu = this.sidebarContainer.querySelector('#dropdown-backlog-tasks-menu');
    if (toggleBacklogBtn && backlogMenu) {
      toggleBacklogBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        backlogMenu.classList.toggle('hidden');
      });
      document.addEventListener('click', (e) => {
        if (!toggleBacklogBtn.contains(e.target) && !backlogMenu.contains(e.target)) {
          backlogMenu.classList.add('hidden');
        }
      });
    }

    // Checkboxen zum Verbinden/Trennen von Tasks
    this.sidebarContainer.querySelectorAll('.cb-toggle-agent-task').forEach(cb => {
      cb.addEventListener('change', () => {
        const agentId = cb.getAttribute('data-agent-id');
        const taskId = cb.getAttribute('data-task-id');
        const isChecked = cb.checked;
        const agent = this.agents.find(a => String(a.id || a.agent_id) === String(agentId));
        const currentConfig = agent?.config || agent?.config_json || {};
        const currentTaskIds = (currentConfig.backlog_task_ids || []).map(String);
        
        let updated;
        if (isChecked) {
          updated = Array.from(new Set([...currentTaskIds, String(taskId)]));
        } else {
          updated = currentTaskIds.filter(id => id !== String(taskId));
        }

        this.updateAgentDetails(
          agentId, 
          { backlog_task_ids: updated }, 
          isChecked ? `Task #${taskId} mit Agent verknüpft.` : `Verknüpfung zu Task #${taskId} entfernt.`
        );
      });
    });

    // Direktlinks zum Backlog (Öffnet den Backlog-Bereich und die Anforderung direkt)
    this.sidebarContainer.querySelectorAll('.btn-jump-to-backlog').forEach(btn => {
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

    // 3. Baum: Drag & Drop zum Verschieben von Agenten in Gruppen (Anforderung 3)
    this.sidebarContainer.querySelectorAll('.tree-agent-item[draggable="true"]').forEach(item => {
      item.addEventListener('dragstart', (e) => {
        const agentId = item.getAttribute('data-agent-id');
        e.dataTransfer.setData('text/plain', agentId);
        e.dataTransfer.effectAllowed = 'move';
        item.classList.add('opacity-50');
      });
      item.addEventListener('dragend', () => {
        item.classList.remove('opacity-50');
      });
    });

    this.sidebarContainer.querySelectorAll('.tree-group-dropzone[data-drop-group]').forEach(dropzone => {
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        dropzone.classList.add('ring-2', 'ring-purple-400', 'bg-purple-900/40');
      });
      dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('ring-2', 'ring-purple-400', 'bg-purple-900/40');
      });
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('ring-2', 'ring-purple-400', 'bg-purple-900/40');
        const agentId = e.dataTransfer.getData('text/plain');
        const targetGroup = dropzone.getAttribute('data-drop-group');
        if (agentId && targetGroup) {
          this.moveAgentToGroupLocally(agentId, targetGroup);
        }
      });
    });

    // 4. Baum: Inline Schnellverschiebe-Select
    this.sidebarContainer.querySelectorAll('.tree-quick-move-select').forEach(select => {
      select.addEventListener('change', (e) => {
        e.stopPropagation();
        const agentId = select.getAttribute('data-agent-id');
        const targetGroup = select.value;
        if (agentId && targetGroup) {
          this.moveAgentToGroupLocally(agentId, targetGroup);
        }
      });
    });

    // 5. Gruppe wechseln (Sofortiges lokales Verschieben in Baum & Tabelle + Netzanbindung geerbt)
    const propGroup = this.sidebarContainer.querySelector('#tree-prop-agent-group');
    if (propGroup) {
      propGroup.addEventListener('change', () => {
        const agentId = propGroup.getAttribute('data-agent-id');
        const newGroup = propGroup.value;
        this.moveAgentToGroupLocally(agentId, newGroup);
      });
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
  }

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
  }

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
  }

  startLogAutoRefresh(agentId, intervalMs = 3000) {
    this.stopLogAutoRefresh();
    this.logRefreshTimer = setInterval(() => {
      if (this.activeInspectorTab === 'LOGS' && this.selectedAgentId === agentId) {
        this.fetchAgentLogs(agentId, true);
      } else {
        this.stopLogAutoRefresh();
      }
    }, intervalMs);
  }

  stopLogAutoRefresh() {
    if (this.logRefreshTimer) {
      clearInterval(this.logRefreshTimer);
      this.logRefreshTimer = null;
    }
  }
}
