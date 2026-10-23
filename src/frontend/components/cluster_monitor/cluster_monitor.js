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
} from './cluster_monitor.template.js?v=20261021c';

import { clusterEventsSidebarMixin } from './cluster_events_sidebar.js';
import { clusterEventsMainMixin } from './cluster_events_main.js';
import { clusterActionsMixin } from './cluster_actions.js';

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
}

Object.assign(ClusterMonitor.prototype, clusterEventsSidebarMixin, clusterEventsMainMixin, clusterActionsMixin);
