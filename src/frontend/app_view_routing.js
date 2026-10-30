/** View-Routing- und Navigations-Mixin der App-Klasse. */
import { themeService } from './services/theme_service.js';
import { navigationHistoryService } from './services/navigation_history_service.js';

export const appViewRoutingMixin = {
  handleViewChange(viewId, toggle, skipPush = false) {
    document.body.setAttribute('data-active-view', viewId);

    if (toggle) {
      this.sidebarContainer.classList.toggle('hidden');
      return;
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
      this.openBacklogView();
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

    if (viewId === 'git') {
      this.openGitView();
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
        if (this.explorer) this.explorer.openNewScriptModal?.();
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

  openBacklogView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) {
      this.backlogSidebarContainer.classList.remove('hidden');
      if (this.backlogSidebar) {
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
        this.backlogView.setProject(this.activeProject);
        this.backlogView.render(this.backlogContainer);
      }
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile('Backlog & SLA');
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

  openGitView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
    if (this.settingsSidebarContainer) this.settingsSidebarContainer.classList.add('hidden');
    if (this.calendarSidebarContainer) this.calendarSidebarContainer.classList.add('hidden');
    if (this.gitSidebarContainer) this.gitSidebarContainer.classList.remove('hidden');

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

    if (this.gitSidebar) {
      const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]) || null;
      this.gitSidebar.setProject(project);
      this.gitSidebar.mount(this.gitSidebarContainer);
    }

    if (this.statusBar) {
      this.statusBar.setActiveFile(`Git Quellkontrolle (${this.gitSidebar?.branch || 'main'})`);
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
      const { harToFlowIR } = await import('../shared/flow/transpile/har_to_flow.js');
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
