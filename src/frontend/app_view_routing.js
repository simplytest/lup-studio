/** View-Routing- und Navigations-Mixin der App-Klasse. */
import { themeService } from './services/theme_service.js';
import { navigationHistoryService } from './services/navigation_history_service.js';
import { ensureLocalAgent } from './services/agent_client.js';

// Ansichten, die den gesamten Arbeitsbereich beanspruchen und das untere Panel überflüssig machen.
const FULL_HEIGHT_VIEW_IDS = new Set(['backlog', 'planung', 'goals', 'agents', 'datapools', 'controller', 'calendar', 'flow', 'settings', 'stands', 'git']);

// Befehls-IDs der nativen Menübar -> Ansichts-IDs.
const MENU_VIEW_ACTIONS = {
  'view-explorer': 'explorer',
  'view-search': 'search',
  'view-backlog': 'backlog',
  'view-planung': 'planung',
  'view-goals': 'goals',
  'view-agents': 'agents',
  'view-datapools': 'datapools',
  'view-controller': 'controller',
  'view-calendar': 'calendar',
  'view-flow': 'flow',
  'view-stands': 'stands',
  'view-git': 'git',
};

export const appViewRoutingMixin = {
  collapseOutputPanel() {
    const panel = this.outputPanel;
    if (!panel || panel.isCollapsed || panel.is1VuRunning) return;
    panel.collapse();
  },

  handleViewChange(viewId, toggle, skipPush = false) {
    document.body.setAttribute('data-active-view', viewId);

    if (toggle) {
      this.sidebarContainer.classList.toggle('hidden');
      return;
    }

    // Beim Verlassen des Papierkorbs wieder den regulären Dateibaum zeigen
    if (viewId !== 'trash' && this.explorer?.showingTrash) {
      this.explorer.closeTrash();
    }

    if (FULL_HEIGHT_VIEW_IDS.has(viewId)) {
      this.collapseOutputPanel();
    }

    // Beim Wechsel in eine andere Ansicht die Planungsansicht ausblenden
    if (viewId !== 'planung' && this.planungContainer) {
      this.planungContainer.classList.add('hidden');
    }

    if (!skipPush) {
      navigationHistoryService.push(viewId, {}, viewId);
    }

    if (viewId === 'settings') {
      this.openSettingsView();
      return;
    }

    if (viewId === 'flow') {
      this.openFlowStudioView();
      return;
    }

    if (viewId === 'calendar') {
      this.openCalendarView();
      return;
    }

    if (viewId === 'backlog') {
      this.openBacklogView('backlog');
      return;
    }

    if (viewId === 'planung') {
      this.openPlanungView();
      return;
    }

    if (viewId === 'goals') {
      this.openGoalsView();
      return;
    }

    if (viewId === 'agents') {
      this.openAgentsClusterView();
      return;
    }

    if (viewId === 'datapools') {
      this.openDatapoolsView();
      return;
    }

    if (viewId === 'controller') {
      this.openControllerView();
      return;
    }

    if (viewId === 'search') {
      this.openSearchView();
      return;
    }

    if (viewId === 'stands') {
      this.openStandsView();
      return;
    }

    if (viewId === 'git') {
      this.standsExpertMode = true;
      this.openStandsView();
      return;
    }

    if (viewId === 'trash') {
      this.openExplorerView();
      this.explorer?.openTrash?.();
      return;
    }

    if (viewId === 'explorer') {
      this.openExplorerView();
      return;
    }

    // Default: Zurück zu Explorer, falls nicht anders belegt
    this.openExplorerView();
  },

  navigateBack() {
    navigationHistoryService.isNavigating = true;
    try {
      const target = navigationHistoryService.back();
      if (target) {
        this.applyNavState(target);
      }
    } finally {
      navigationHistoryService.isNavigating = false;
    }
  },

  navigateForward() {
    navigationHistoryService.isNavigating = true;
    try {
      const target = navigationHistoryService.forward();
      if (target) {
        this.applyNavState(target);
      }
    } finally {
      navigationHistoryService.isNavigating = false;
    }
  },

  applyNavState(target) {
    if (!target || !target.viewId) return;
    const { viewId, detail } = target;

    // 1. ActivityBar Icon aktualisieren
    if (this.activityBar) {
      this.activityBar.setActive(viewId);
    }

    // 2. Ansicht umschalten (skipPush = true)
    this.handleViewChange(viewId, false, true);

    // 3. Detailzustände je nach View wiederherstellen
    if (viewId === 'explorer') {
      if (detail?.scriptId && this.activeProject) {
        const script = (this.activeProject.scripts || []).find(s => String(s.id) === String(detail.scriptId));
        if (script) {
          if (this.explorer) this.explorer.selectScript(script.id);
          else this.handleScriptSelect(script, this.activeProject, true);
        }
      }
    } else if (viewId === 'agents') {
      if (this.clusterMonitor) {
        if (detail?.agentId) {
          this.clusterMonitor.selectAgent(detail.agentId);
        } else if (detail?.treeNode) {
          this.clusterMonitor.selectedTreeNode = detail.treeNode;
          this.clusterMonitor.render();
        }
      }
    } else if (viewId === 'backlog') {
      if (this.backlogView && detail?.taskId) {
        window.openTaskInBacklog(this.activeProject, detail.taskId);
      }
    }
  },

  openExplorerView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.remove('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.add('hidden');
    if (this.standSidebarContainer) this.standSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');

    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    const activeTab = this.tabBar?.getActiveTab ? this.tabBar.getActiveTab() : null;
    if (activeTab && activeTab.type !== 'settings') {
      this.handleTabChange(activeTab, true);
    } else {
      const fallbackTab = (this.tabBar?.tabs || []).find(t => t.type !== 'settings') || null;
      if (fallbackTab) {
        this.tabBar.tabs.forEach(t => t.active = (String(t.id) === String(fallbackTab.id)));
        this.tabBar.render();
        this.handleTabChange(fallbackTab, true);
      } else {
        if (this.tabBar?.tabs) {
          this.tabBar.tabs.forEach(t => t.active = false);
          this.tabBar.render();
        }
        if (this.editorContainer) {
          this.editorContainer.classList.remove('hidden');
        }
      }
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile(this.activeScript?.name || '');
    }
  },

  handlePaletteCommand(commandId) {
    switch (commandId) {
      case 'new-script':
        this.handleViewChange('explorer');
        this._openNewItem('script');
        break;
      case 'new-flow':
        this.handleViewChange('explorer');
        this._openNewItem('flow');
        break;
      case 'new-request-collection':
        this.handleViewChange('explorer');
        this._openNewItem('requests');
        break;
      case 'new-folder':
        this.handleViewChange('explorer');
        this._openNewItem('folder');
        break;
      case 'new-workspace':
        this.handleViewChange('explorer');
        this._openNewWorkspace();
        break;
      case 'rename-workspace':
        this.handleViewChange('explorer');
        this.explorer?.renameActiveProject?.();
        break;
      case 'clone-workspace':
        this.handleViewChange('stands');
        this._openCloneWorkspaceModal();
        break;
      case 'sync-workspace':
        this.handleViewChange('explorer');
        this.explorer?.syncActiveProject?.();
        break;
      case 'release-workspace':
        this.handleViewChange('explorer');
        this.explorer?.releaseActiveProject?.();
        break;
      case 'delete-workspace':
        this.handleViewChange('explorer');
        this.explorer?.deleteActiveProject?.();
        break;
      case 'import-script':
        this.handleViewChange('explorer');
        this._triggerImport('script');
        break;
      case 'import-har':
        this.handleViewChange('explorer');
        this._triggerImport('har');
        break;
      case 'open-recorder':
        this.openRecorderTab();
        break;
      case 'open-recording-wizard':
        this.openRecordingWizard(this.activeProject, this.activeScript);
        break;
      case 'open-har-studio':
        this.openHarStudio(this.activeProject, this.activeScript);
        break;
      case 'new-task':
        this.handleViewChange('backlog');
        if (this.backlogSidebar) this.backlogSidebar.onCreateTask?.();
        break;
      case 'refresh-cluster':
        if (this.clusterMonitor) {
          this.clusterMonitor.fetchClusterData(true);
          window.luprunnerNotify?.('Cluster-Agenten werden aktualisiert...', 'info', 2000);
        }
        break;
      case 'toggle-theme':
        themeService.toggleTheme();
        if (this.appHeader) this.appHeader.render(this.appHeaderContainer);
        break;
      case 'open-output':
        if (typeof window.openLogsPanel === 'function') window.openLogsPanel();
        break;
      case 'open-help':
        if (this.appHeader?.helpModal) this.appHeader.helpModal.open();
        break;
    }
  },

  /** Öffnet den NewItem-Modal für Skripte/Flows/Requests/Ordner. */
  _openNewItem(type) {
    if (!this.explorer?.newItemModal || !this.explorer.activeProject) return;
    const proj = this.explorer.activeProject;
    const folderId = this.explorer.activeFolderId;
    if (type === 'script') {
      this.explorer.newItemModal.open('script', proj.id, folderId, proj.engine_type);
    } else if (type === 'folder') {
      this.explorer.newItemModal.open('folder', proj.id, folderId);
    } else {
      // flow / requests gehören in den Root (kein Ordner)
      this.explorer.newItemModal.open(type, proj.id, null);
    }
  },

  /** Öffnet den Projekt-Modal zum Anlegen eines neuen Workspace. */
  _openNewWorkspace() {
    if (!this.explorer?.projectModal) return;
    const defaultWs = this.explorer.currentUser?.local_workspace_path || '~/.luprunner/workspaces';
    this.explorer.projectModal.open(defaultWs);
  },

  /** Öffnet den Clone-Modal der Stände-Ansicht. */
  _openCloneWorkspaceModal() {
    if (!this.standSidebar) return;
    const stands = this.standSidebar.overview?.test_stands || [];
    this.standSidebar.openModal('clone', {
      stands,
      activeStandId: this.standSidebar.overview?.active_test_stand_id,
      mode: 'current'
    });
  },

  /** Löst den versteckten Datei-Import im Explorer aus. */
  _triggerImport(type) {
    if (!this.explorer?.container) return;
    const id = type === 'har' ? '#input-import-har-file' : '#input-import-script-file';
    const input = this.explorer.container.querySelector(id);
    if (input) {
      input.value = '';
      input.click();
    }
  },

  /**
   * Dispatcher für die native Menübar (IPC-Event `menu:action`).
   * Routet die Befehls-IDs auf dieselben Handler wie die Command Palette.
   */
  handleMenuAction(actionId) {
    if (!actionId) return;

    const viewId = MENU_VIEW_ACTIONS[actionId];
    if (viewId) {
      this.handleViewChange(viewId);
      return;
    }

    switch (actionId) {
      case 'new-script':
      case 'new-flow':
      case 'new-request-collection':
      case 'new-folder':
      case 'new-workspace':
      case 'rename-workspace':
      case 'clone-workspace':
      case 'sync-workspace':
      case 'release-workspace':
      case 'delete-workspace':
      case 'import-script':
      case 'import-har':
      case 'new-task':
      case 'open-recorder':
      case 'open-recording-wizard':
      case 'open-har-studio':
      case 'refresh-cluster':
      case 'toggle-theme':
      case 'open-output':
      case 'open-help':
        this.handlePaletteCommand(actionId);
        break;
      case 'settings':
        this.handleViewChange('settings');
        break;
      case 'open-command-palette':
        if (this.commandPalette?.isOpen) this.commandPalette.close();
        else this.commandPalette?.open();
        break;
      case 'open-commands':
        this.commandPalette?.open(':c ');
        break;
      case 'open-trash':
        this.activityBar?.setActive?.('trash');
        this.handleViewChange('trash');
        break;
      case 'open-external-file':
        this.openExternalFile();
        break;
      case 'save':
        this.handleSave();
        break;
      case 'save-as':
        this.handleSaveAs();
        break;
      case 'close':
        this.closeActiveEditorTab();
        break;
      case 'run-active-script':
        this.handleDebugAction('run', this.tabBar?.getActiveTab?.());
        break;
      case 'stop-run':
        this.handleDebugAction('stop', this.tabBar?.getActiveTab?.());
        break;
      case 'agent-start':
        this.startLocalAgent();
        break;
      case 'agent-stop':
        this.stopLocalAgent();
        break;
    }
  },

  closeActiveEditorTab() {
    const tab = this.tabBar?.getActiveTab?.();
    if (tab && this.tabBar?.closeTab) this.tabBar.closeTab(tab.id);
  },

  async startLocalAgent() {
    const res = await ensureLocalAgent();
    if (res.ok) {
      window.luprunnerNotify?.(
        res.started ? 'Lokaler Agent gestartet.' : 'Lokaler Agent läuft bereits.',
        'success', 2000
      );
    } else if (res.needsManualStart) {
      window.luprunnerNotify?.(
        'Agent im Browser nicht automatisch startbar – bitte `python -m src.agent.main` starten.',
        'warning', 4000
      );
    } else {
      window.luprunnerNotify?.(res.error || 'Agent konnte nicht gestartet werden.', 'error', 4000);
    }
  },

  async stopLocalAgent() {
    const bridge = typeof window !== 'undefined' ? window.luprunnerAgent : null;
    if (bridge?.stop) {
      await bridge.stop();
      window.luprunnerNotify?.('Lokaler Agent gestoppt.', 'info', 2000);
    } else {
      window.luprunnerNotify?.('Agent-Steuerung nur in der Desktop-App verfügbar.', 'warning', 3000);
    }
  },

  openGoalsView() {
    this.openBacklogView('goals');
  },

  openBacklogView(scope = 'backlog') {
    const isGoals = scope === 'goals';
    this.backlogScope = scope;
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.add('hidden');
    if (this.standSidebarContainer) this.standSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) {
      this.backlogSidebarContainer.classList.remove('hidden');
      if (this.backlogSidebar) {
        this.backlogSidebar.setScope(scope);
        this.backlogSidebar.setProject(this.activeProject);
        this.backlogSidebar.render();
      }
    }

    if (this.editorContainer) this.editorContainer.classList.add('hidden');
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    if (this.backlogContainer) {
      this.backlogContainer.classList.remove('hidden');
      if (this.backlogView) {
        this.backlogView.container = this.backlogContainer;
        this.backlogView.setScope(scope);
        this.backlogView.setProject(this.activeProject);
        this.backlogView.render(this.backlogContainer);
      }
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile(isGoals ? 'SLAs & Testziele' : 'Backlog');
    }
  },

  openAgentsClusterView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.add('hidden');
    if (this.standSidebarContainer) this.standSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.remove('hidden');

    if (this.editorContainer) this.editorContainer.classList.add('hidden');
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();

    if (this.clusterMonitorContainer) {
      this.clusterMonitorContainer.classList.remove('hidden');
      if (this.clusterMonitor) {
        this.clusterMonitor.setProjects(this.explorer?.projects || []);
        this.clusterMonitor.setCurrentUser(this.authModal?.currentUser);
        this.clusterMonitor.setBacklogTasks(this.backlogView?.tasks || this.activeProject?.config_json?.tasks || []);
        this.clusterMonitor.mount(this.clusterMonitorContainer, this.clusterSidebarContainer);
      }
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile('Lasttest-Cluster & Agenten');
    }
  },

  openDatapoolsView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.add('hidden');
    if (this.standSidebarContainer) this.standSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.remove('hidden');

    if (this.editorContainer) this.editorContainer.classList.add('hidden');
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();

    if (this.datapoolsContainer) {
      this.datapoolsContainer.classList.remove('hidden');
      if (this.datapoolsView) {
        this.datapoolsView.setCurrentUser(this.authModal?.currentUser);
        this.datapoolsView.mount(this.datapoolsContainer, this.datapoolsSidebarContainer);
      }
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile('Testdaten-Pools (Redis)');
    }
  },

  openControllerView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.add('hidden');
    if (this.standSidebarContainer) this.standSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.remove('hidden');

    if (this.editorContainer) this.editorContainer.classList.add('hidden');
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    if (this.controllerContainer) {
      this.controllerContainer.classList.remove('hidden');
      if (this.loadtestControllerView) {
        const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]) || null;
        this.loadtestControllerView.setCurrentUser(this.authModal?.currentUser);
        this.loadtestControllerView.setProject(project);
        this.loadtestControllerView.mount(this.controllerContainer, this.controllerSidebarContainer);
      }
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile('Lasttest-Controller (Szenario Studio)');
    }
  },

  openSearchView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.add('hidden');
    if (this.standSidebarContainer) this.standSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.remove('hidden');

    // In VS Code bleibt der zentrale Editor geöffnet
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    const activeTab = this.tabBar?.getActiveTab ? this.tabBar.getActiveTab() : null;
    if (activeTab && activeTab.type !== 'settings') {
      this.handleTabChange(activeTab, true);
    } else {
      const fallbackTab = (this.tabBar?.tabs || []).find(t => t.type !== 'settings') || null;
      if (fallbackTab) {
        this.tabBar.tabs.forEach(t => t.active = (String(t.id) === String(fallbackTab.id)));
        this.tabBar.render();
        this.handleTabChange(fallbackTab, true);
      } else {
        if (this.tabBar?.tabs) {
          this.tabBar.tabs.forEach(t => t.active = false);
          this.tabBar.render();
        }
        if (this.editorContainer) {
          this.editorContainer.classList.remove('hidden');
        }
      }
    }

    if (this.searchView) {
      const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]) || null;
      this.searchView.setProject(project);
      this.searchView.mount(this.searchSidebarContainer);
    }

    if (this.statusBar) {
      this.statusBar.setActiveFile('Projektweite Suche');
    }
  },

  openStandsView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');

    const showExpert = Boolean(this.standsExpertMode);
    if (this.standSidebarContainer) this.standSidebarContainer.classList.toggle('hidden', showExpert);
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.toggle('hidden', !showExpert);

    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    const activeTab = this.tabBar?.getActiveTab ? this.tabBar.getActiveTab() : null;
    if (activeTab && activeTab.type !== 'settings') {
      this.handleTabChange(activeTab, true);
    } else {
      const fallbackTab = (this.tabBar?.tabs || []).find(t => t.type !== 'settings') || null;
      if (fallbackTab) {
        this.tabBar.tabs.forEach(t => t.active = (String(t.id) === String(fallbackTab.id)));
        this.tabBar.render();
        this.handleTabChange(fallbackTab, true);
      } else {
        if (this.tabBar?.tabs) {
          this.tabBar.tabs.forEach(t => t.active = false);
          this.tabBar.render();
        }
        if (this.editorContainer) {
          this.editorContainer.classList.remove('hidden');
        }
      }
    }

    const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]) || null;

    if (showExpert) {
      if (this.gitSidebar) {
        this.gitSidebar.setProject(project);
        this.gitSidebar.mount(this.gitSidebarContainer);
      }
      if (this.statusBar) {
        this.statusBar.setActiveFile(`Stände – Expertenansicht (${this.gitSidebar?.branch || 'main'})`);
      }
    } else {
      if (this.standSidebar) {
        this.standSidebar.expertMode = false;
        this.standSidebar.mount(this.standSidebarContainer);
        this.standSidebar.setProject(project);
      }
      if (this.statusBar) {
        this.statusBar.setActiveFile(`Stände & Team-Stand (${this.standSidebar?.overview?.workspace_name || 'Arbeitskopie'})`);
      }
    }
  },

  openSettingsView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.add('hidden');
    if (this.standSidebarContainer) this.standSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.remove('hidden');

    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    if (this.tabBar) {
      this.tabBar.openSettingsTab();
    } else {
      if (this.editorContainer) this.editorContainer.classList.add('hidden');
      if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
      if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
      if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
      if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
      if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
      if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
      if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
      if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
      if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');

      if (this.settingsContainer) {
        this.settingsContainer.classList.remove('hidden');
        if (this.settingsView) {
          this.settingsView.setCurrentUser(this.authModal?.currentUser);
          this.settingsView.mount(this.settingsContainer, this.settingsSidebarContainer);
        }
      }
      if (this.statusBar) {
        this.statusBar.setActiveFile('Einstellungen & Benutzerverwaltung');
      }
    }
  },

  openCalendarView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.add('hidden');
    if (this.standSidebarContainer) this.standSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.remove('hidden');

    if (this.editorContainer) this.editorContainer.classList.add('hidden');
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    if (this.calendarContainer) {
      this.calendarContainer.classList.remove('hidden');
      if (this.calendarView) {
        this.calendarView.setCurrentUser(this.authModal?.currentUser);
        this.calendarView.mount(this.calendarContainer, this.calendarSidebarContainer);
      }
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile('Ressourcen- & Reservierungskalender (SUT, Agenten, Tester)');
    }
  },

  openPlanungView() {
    // Planung nutzt ein integriertes 2-Spalten-Layout (Dokumente | Review) und
    // verzichtet auf die globale Sidebar.
    this.sidebarContainer.classList.add('hidden');

    if (this.editorContainer) this.editorContainer.classList.add('hidden');
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    if (this.planungContainer) {
      this.planungContainer.classList.remove('hidden');
      if (this.planningView) {
        const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]) || null;
        this.planningView.setCurrentUser(this.authModal?.currentUser);
        this.planningView.setProject(project);
        this.planningView.mount(this.planungContainer);
      }
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile('Planung & Anforderungen (Testplan-Assistent)');
    }
  },

  openFlowStudioView(flowData = null, script = null, project = null) {
    if (this.activityBar) {
      this.activityBar.setActive('flow', this.activityBarContainer);
    }
    // Flow Studio verwendet ein eigenes integriertes Layout mit Palette links
    this.sidebarContainer.classList.add('hidden');

    if (this.editorContainer) this.editorContainer.classList.add('hidden');
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    const proj = project || this.activeProject;
    const scr = script || this.activeScript;

    if (this.flowStudioContainer) {
      this.flowStudioContainer.classList.remove('hidden');
      if (this.flowStudioView) {
        this.flowStudioView.open(proj, scr, this.flowStudioContainer, flowData);
      }
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile(scr ? `Flow: ${scr.name}` : 'Flow Studio (Visueller Lasttest-Flows Editor)');
    }
  },

  async openFlowFromHar(project, harScript) {
    const proj = project || this.activeProject;
    if (!proj || !harScript) return;
    const token = localStorage.getItem('luprunner_token');
    let harData = null;
    try {
      if (harScript.raw_har_content) {
        harData = typeof harScript.raw_har_content === 'string'
          ? JSON.parse(harScript.raw_har_content)
          : harScript.raw_har_content;
      } else if (harScript.content) {
        harData = JSON.parse(harScript.content);
      } else if (harScript.id) {
        const res = await fetch(`/api/v1/projects/${proj.id}/scripts/${harScript.id}`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (res.ok) {
          const full = await res.json();
          harData = JSON.parse(full.content);
        }
      }
    } catch (e) {
      console.error('Fehler beim Laden der HAR-Datei für Flow-Import:', e);
      alert(`HAR konnte nicht geladen werden: ${e.message}`);
      return;
    }

    if (harData) {
      const { harToFlowIR } = await import('@shared/flow/transpile/har_to_flow.js');
      const flow = harToFlowIR(harData, {
        name: (harScript.name || 'Imported_Flow').replace(/\.har$/i, ''),
        baseUrl: ''
      });
      const syntheticScript = {
        name: `${(harScript.name || 'flow').replace(/\.har$/i, '')}.flow.json`,
        isNew: true
      };
      if (this.tabBar) {
        this.tabBar.openFlowStudioTab(syntheticScript, flow);
      } else {
        this.openFlowStudioView(flow, syntheticScript, proj);
      }
    }
  },
};
