/** Lifecycle-Mixin der App-Klasse (Auth, Projekte, Tabs, Speichern). */
import { navigationHistoryService } from './services/navigation_history_service.js';
import { logService } from './services/log_service.js';

// Tab-Typen mit eigenem Vollflächen-Layout; beim Öffnen wird das untere Panel eingeklappt.
const FULL_HEIGHT_TAB_TYPES = new Set(['har_studio', 'recorder', 'recording_wizard', 'flow_studio', 'request_workbench', 'settings']);

export const appLifecycleMixin = {
  async openExternalFile() {
    const bridge = window.luprunnerFiles;
    if (!bridge?.openExternal) {
      this.explorer?.openExternalFilePicker?.();
      return;
    }

    try {
      const result = await bridge.openExternal();
      if (result?.canceled) return;
      if (!result?.ok) {
        this.appHeader?.showMessage(result?.error || 'Datei konnte nicht geöffnet werden.', 'error');
        return;
      }
      this.openExternalEditorFile(result);
    } catch (error) {
      this.appHeader?.showMessage(error.message || 'Datei konnte nicht geöffnet werden.', 'error');
    }
  },

  openExternalEditorFile({ name, content = '', sourceId = null } = {}) {
    if (!name || !this.tabBar) return null;
    return this.tabBar.openExternalFileTab({ name, content, sourceId });
  },

  handleOpenAgentsView() {
    this.activityBar.setActive('agents');
    this.openAgentsClusterView();
  },

  handleProfileClick(anchorEl) {
    if (!this.authModal.currentUser) {
      this.authModal.open('login');
    } else {
      this.authModal.showProfileMenu(anchorEl, () => {
        this.authModal.logout();
      });
    }
  },

  async handleAuthChange(user) {
    if (this.appHeader) this.appHeader.setUser(user);
    this.activityBar.updateUser(user);
    this.explorer.setCurrentUser(user);
    if (this.settingsView) this.settingsView.setCurrentUser(user);
    if (user) {
      logService.info(`Angemeldet als ${user.name} (${user.email}).`, 'Session', null, false);
      await this.explorer.loadProjects();
      if (this.harStudioView?.script && (!this.harStudioView?.analysis || this.harStudioView?.sessionExpired) && this.activeProject) {
        this.harStudioView.open(this.activeProject, this.harStudioView.script, this.harStudioContainer, this.harStudioView.existingRecipe, this.harStudioView.activeEditingTargetScript);
      }
    } else {
      logService.info('Benutzer abgemeldet.', 'Session', null, false);
      this.explorer.projects = [];
      this.explorer.activeProject = null;
      this.explorer.render();
      this.tabBar.tabs = [];
      this.tabBar.render();
      this.editor.setContent('// Bitte anmelden um Skripte zu bearbeiten', 'info.js');
      if (this.appHeader) this.appHeader.setProject(null);
      if (this.statusBar) {
        this.statusBar.setProject(null);
        this.statusBar.setActiveFile('');
      }
    }
  },

  handleProjectChange(project) {
    this.activeProject = project;
    if (this.appHeader) this.appHeader.setProject(project);
    if (this.statusBar) this.statusBar.setProject(project);
    if (this.outputPanel) this.outputPanel.setActiveProject(project);
    if (this.gitSidebar) this.gitSidebar.setProject(project);
    if (this.standSidebar) this.standSidebar.setProject(project);
    if (this.searchView) this.searchView.setProject(project);
    if (this.backlogView) this.backlogView.setProject(project);
    if (this.backlogSidebar) this.backlogSidebar.setProject(project);
    if (this.loadtestControllerView) this.loadtestControllerView.setProject(project);
    if (this.editor) {
      this.editor.loadProjectSlas(project);
      if (this.backlogView?.tasks) {
        this.editor.setProjectTasks(this.backlogView.tasks);
      }
    }
    if (this.flowStudioView) {
      if (this.backlogView?.slas) this.flowStudioView.availableSlas = this.backlogView.slas;
      if (this.backlogView?.criteriaList) this.flowStudioView.availableGoals = this.backlogView.criteriaList;
    }
  },

  handleScriptSelect(script, project, skipPush = false) {
    if (!skipPush && script) {
      navigationHistoryService.push('explorer', { scriptId: script.id, scriptName: script.name }, script.name);
    }
    this.activeScript = script;
    this.activeProject = project;

    const isFlow = (script?.name || '').toLowerCase().endsWith('.flow.json') || (script?.name || '').toLowerCase().endsWith('.flow');
    if (isFlow) {
      this.openFlowStudioScript(script, project);
      return;
    }

    const isRequests = (script?.name || '').toLowerCase().endsWith('.requests.json');
    if (isRequests) {
      this.openRequestWorkbenchScript(script, project);
      return;
    }

    if (this.editor) {
      this.editor.setActiveScript(script, project || this.activeProject);
      if (project) this.editor.loadProjectSlas(project);
    }
    if (this.statusBar) {
      this.statusBar.setProject(project);
      this.statusBar.setActiveFile(script ? script.name : '');
    }
    if (this.outputPanel) {
      this.outputPanel.setActiveProject(project);
      this.outputPanel.setActiveScript(script);
    }
    this.tabBar.openTab(script);
  },

  async openFlowStudioScript(script, project, flowData = null) {
    const proj = project || this.activeProject;
    this.activeProject = proj;
    this.activeScript = script;

    if (script && (!script.content || script.content === '') && script.id && proj) {
      const token = localStorage.getItem('luprunner_token');
      try {
        const res = await fetch(`/api/v1/projects/${proj.id}/scripts/${script.id}`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (res.ok) {
          const full = await res.json();
          script.content = full.content || '';
        }
      } catch (e) {
        console.error('Fehler beim Laden des Flow-Skripts:', e);
      }
    }

    let parsedFlow = flowData;
    if (!parsedFlow && script?.content) {
      try {
        parsedFlow = JSON.parse(script.content);
      } catch (e) {
        console.warn('Flow-Datei enthält kein valides JSON:', e);
      }
    }

    if (this.tabBar) {
      this.tabBar.openFlowStudioTab(script, parsedFlow);
    }
  },

  async openRequestWorkbenchScript(script, project) {
    const proj = project || this.activeProject;
    this.activeProject = proj;
    this.activeScript = script;

    if (script && (!script.content || script.content === '') && script.id && proj) {
      const token = localStorage.getItem('luprunner_token');
      try {
        const res = await fetch(`/api/v1/projects/${proj.id}/scripts/${script.id}`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (res.ok) {
          const full = await res.json();
          script.content = full.content || '';
        }
      } catch (e) {
        console.error('Fehler beim Laden der Request-Sammlung:', e);
      }
    }

    if (this.tabBar) {
      this.tabBar.openRequestWorkbenchTab(script);
    }
  },

  async handleTabChange(tab, preserveSidebar = false) {
    if (FULL_HEIGHT_TAB_TYPES.has(tab?.type)) {
      this.collapseOutputPanel();
    }

    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.settingsContainer) this.settingsContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.requestWorkbenchContainer) this.requestWorkbenchContainer.classList.add('hidden');
    if (this.recordingWizardContainer) this.recordingWizardContainer.classList.add('hidden');
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');

    // Wenn der Settings-Sidebar noch aktiv war und zu einem anderen Tab gewechselt wird: Explorer wiederherstellen (sofern nicht Search/Git geöffnet wird)
    if (!preserveSidebar && tab?.type !== 'settings' && this.settingsSidebarContainer && !this.settingsSidebarContainer.classList.contains('hidden')) {
      this.settingsSidebarContainer.classList.add('hidden');
      const currentView = this.activityBar?.activeView;
      if (currentView === 'search' && this.searchSidebarContainer) {
        this.searchSidebarContainer.classList.remove('hidden');
      } else if (currentView === 'stands' && this.standSidebarContainer) {
        if (this.standsExpertMode && this.gitSidebarContainer) {
          this.gitSidebarContainer.classList.remove('hidden');
        } else {
          this.standSidebarContainer.classList.remove('hidden');
        }
      } else if ((currentView === 'backlog' || currentView === 'goals') && this.backlogSidebarContainer) {
        this.backlogSidebarContainer.classList.remove('hidden');
      } else {
        if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.remove('hidden');
        if (this.activityBar) this.activityBar.setActive('explorer');
      }
    }

    if (!tab) {
      this.activeScript = null;
      if (this.statusBar) this.statusBar.setActiveFile('');
      if (this.editorContainer) this.editorContainer.classList.remove('hidden');
      if (this.editor) this.editor.setActiveScript(null);
      this.editor.setContent('// Kein Skript geöffnet', 'readme.txt');
      return;
    }

    if (tab.isExternalFile) {
      this.activeScript = tab.script;
      if (this.statusBar) this.statusBar.setActiveFile(`Extern: ${tab.name}`);
      if (this.outputPanel) this.outputPanel.setActiveScript(null);
      if (this.editorContainer) this.editorContainer.classList.remove('hidden');
      if (this.editor) {
        this.editor.setActiveScript(tab.script, null);
        this.editor.setReadOnly(false);
        this.editor.setContent(tab.content || '', tab.name);
        this.editor.layout();
      }
      this.explorer?.render?.();
      return;
    }

    if (tab.type === 'settings') {
      this.activeScript = null;
      if (this.statusBar) this.statusBar.setActiveFile('Einstellungen & Benutzerverwaltung');
      if (this.outputPanel) this.outputPanel.setActiveScript(null);
      if (this.editorContainer) this.editorContainer.classList.add('hidden');

      if (this.settingsContainer) {
        this.settingsContainer.classList.remove('hidden');
        if (this.settingsView) {
          this.settingsView.setCurrentUser(this.authModal?.currentUser);
          this.settingsView.mount(this.settingsContainer, this.settingsSidebarContainer);
        }
      }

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
      if (this.activityBar) this.activityBar.setActive('settings');
      return;
    }

    if (tab.type === 'diff') {
      this.activeScript = null;
      if (this.statusBar) this.statusBar.setActiveFile(tab.name);
      if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
      if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
      if (this.editorContainer) this.editorContainer.classList.remove('hidden');
      if (this.editor) {
        this.editor.showDiff(tab.filePath, tab.oldContent, tab.newContent, tab.staged);
      }
      return;
    }

    if (tab.type === 'recorder') {
      this.activeScript = null;
      if (this.statusBar) this.statusBar.setActiveFile(tab.name);
      if (this.editorContainer) this.editorContainer.classList.add('hidden');
      if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
      if (this.recorderContainer) {
        this.recorderContainer.classList.remove('hidden');
        this.recorderView.open(this.activeProject, tab.folderId, this.recorderContainer);
      }
      return;
    }

    if (tab.type === 'recording_wizard') {
      this.activeScript = tab.script || null;
      if (this.statusBar) this.statusBar.setActiveFile(tab.name);
      if (this.editorContainer) this.editorContainer.classList.add('hidden');
      if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
      if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
      if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (this.requestWorkbenchContainer) this.requestWorkbenchContainer.classList.add('hidden');
      if (this.recordingWizardContainer) {
        this.recordingWizardContainer.classList.remove('hidden');
        if (this.recordingWizard) {
          this.recordingWizard.open(this.activeProject, this.recordingWizardContainer, tab.script || null);
        }
      }
      return;
    }

    if (tab.type === 'flow_studio') {
      this.activeScript = tab.script;
      if (this.statusBar) this.statusBar.setActiveFile(`Flow: ${tab.name}`);
      if (this.outputPanel) this.outputPanel.setActiveScript(tab.script);
      if (this.explorer && typeof this.explorer.revealScriptInTree === 'function') {
        this.explorer.revealScriptInTree(tab.script);
      }

      if (this.editorContainer) this.editorContainer.classList.add('hidden');
      if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
      if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
      if (this.flowStudioContainer) {
        this.flowStudioContainer.classList.remove('hidden');
        if (this.flowStudioView) {
          this.flowStudioView.open(this.activeProject, tab.script, this.flowStudioContainer, tab.flowData);
        }
      }
      return;
    }

    if (tab.type === 'request_workbench') {
      this.activeScript = tab.script;
      if (this.statusBar) this.statusBar.setActiveFile(`Requests: ${tab.name}`);
      if (this.outputPanel) this.outputPanel.setActiveScript(tab.script);
      if (this.explorer && typeof this.explorer.revealScriptInTree === 'function') {
        this.explorer.revealScriptInTree(tab.script);
      }

      if (this.editorContainer) this.editorContainer.classList.add('hidden');
      if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
      if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
      if (this.requestWorkbenchContainer) {
        this.requestWorkbenchContainer.classList.remove('hidden');
        if (this.requestWorkbench) {
          this.requestWorkbench.open(this.activeProject, tab.script, this.requestWorkbenchContainer);
        }
      }
      return;
    }

    if (tab.type === 'har_studio') {
      this.activeScript = tab.script;
      if (this.statusBar) this.statusBar.setActiveFile(tab.name);
      if (this.outputPanel) this.outputPanel.setActiveScript(tab.script);
      if (this.explorer && typeof this.explorer.revealScriptInTree === 'function') {
        this.explorer.revealScriptInTree(tab.targetScript || tab.script);
      }

      if (this.editorContainer) this.editorContainer.classList.add('hidden');
      if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
      if (this.harStudioContainer) {
        this.harStudioContainer.classList.remove('hidden');
        this.harStudioView.open(this.activeProject, tab.script, this.harStudioContainer, tab.existingRecipe, tab.targetScript);
      }
      return;
    }

    // Normaler Code-Tab (k6 js, jmx, etc.)
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.editorContainer) {
      this.editorContainer.classList.remove('hidden');
      if (this.editor) this.editor.layout();
    }

    this.activeScript = tab.script;
    if (this.explorer && typeof this.explorer.revealScriptInTree === 'function') {
      this.explorer.revealScriptInTree(tab.script);
    }
    if (this.statusBar) this.statusBar.setActiveFile(tab.name);
    if (this.outputPanel) {
      this.outputPanel.setActiveScript(tab.script);
    }
    if (this.editor) {
      this.editor.setActiveScript(tab.script, this.activeProject);
    }

    // On-Demand Lazy-Loading des Skriptinhalts, falls schlank aus Projektbaum geladen
    if (!tab.isReadOnly && !tab.isNew && tab.id && (!tab.content || tab.content === '') && this.activeProject) {
      const token = localStorage.getItem('luprunner_token');
      try {
        const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${tab.id}`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (res.ok) {
          const fullScript = await res.json();
          tab.content = fullScript.content || '';
          if (tab.script) tab.script.content = tab.content;
        }
      } catch (e) {
        console.error('Lazy-loading script error:', e);
      }
    }

    this.editor.setContent(tab.content || '', tab.name);
  },

  handleEditorContentChanged(newCode) {
    const activeTab = this.tabBar.getActiveTab();
    if (activeTab) {
      activeTab.content = newCode;
      if (activeTab.script) activeTab.script.content = newCode;
      this.tabBar.markDirty(activeTab.id, true);
    }
  },

  async handleSave(targetTab = null) {
    const tab = targetTab || this.tabBar.getActiveTab();
    if (!tab) return;

    if (tab.isExternalFile) {
      await this.saveExternalEditorFile(tab, this.editor.getValue());
      return;
    }

    if (!this.activeProject) return;

    // Falls Flow Studio Tab aktiv ist, triggere Flow Speichern
    if (tab.type === 'flow_studio') {
      if (this.flowStudioView) {
        await this.flowStudioView.saveFlow(false);
      }
      return;
    }

    // Falls HAR Studio Tab aktiv ist, triggere die Generierung
    if (tab.type === 'har_studio') {
      if (this.harStudioView) {
        await this.harStudioView.generateScript();
      }
      return;
    }

    // Falls Request-Werkbank aktiv ist, Sammlung speichern
    if (tab.type === 'request_workbench') {
      if (this.requestWorkbench) {
        await this.requestWorkbench.save();
      }
      return;
    }

    // Zentrales Workspace-Manifest (bearbeitbar, eigener Endpunkt)
    if (tab.type === 'manifest') {
      await this.saveWorkspaceManifest(tab);
      return;
    }

    if (tab.type === 'file' || tab.isReadOnly) {
      if (this.notifications) {
        this.notifications.show(`'${tab.name}' ist eine schreibgeschützte Testrun-Datei.`, 'info');
      }
      return;
    }

    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    const content = this.editor.getValue();
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${tab.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ content })
      });

      if (res.ok) {
        const updated = await res.json();
        tab.content = updated.content;
        tab.script.version = updated.version;
        this.tabBar.markDirty(tab.id, false);
        this.explorer.render();
        if (this.appHeader) {
          this.appHeader.showMessage(`Skript '${tab.name}' gespeichert`, 'success');
        }
        console.log(`💾 Skript ${tab.name} erfolgreich gespeichert.`);

        // Sofort Stände-Übersicht & Expertenansicht synchronisieren
        if (this.gitSidebar) {
          this.gitSidebar.refreshStatus();
        }
        if (this.standSidebar) {
          this.standSidebar.refreshOverview();
        }
      }
    } catch (e) {
      console.error('Fehler beim Speichern:', e);
      if (this.appHeader) {
        this.appHeader.showMessage('Fehler beim Speichern des Skripts', 'error');
      }
    }
  },

  async saveExternalEditorFile(tab, content, saveAs = false) {
    const fileBridge = window.luprunnerFiles;
    try {
      let result = null;
      if (!saveAs && tab.sourceId && fileBridge?.saveExternal) {
        result = await fileBridge.saveExternal({ sourceId: tab.sourceId, content });
      } else if (fileBridge?.saveAs) {
        result = await fileBridge.saveAs({ name: tab.name, content });
      } else {
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = tab.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        result = { ok: true };
      }

      if (result?.canceled) return;
      if (result?.error || result?.ok === false) {
        throw new Error(result.error || 'Datei konnte nicht gespeichert werden.');
      }
      if (result?.sourceId) {
        if (tab.sourceId && tab.sourceId !== result.sourceId) {
          fileBridge?.releaseExternal?.(tab.sourceId)?.catch?.(() => {});
        }
        tab.sourceId = result.sourceId;
      }
      if (result?.name) {
        tab.name = result.name;
        if (tab.script) tab.script.name = result.name;
        if (this.editor) this.editor.setContent(content, result.name);
      }
      tab.content = content;
      if (tab.script) tab.script.content = content;
      this.tabBar.markDirty(tab.id, false);
      this.appHeader?.showMessage(`Externe Datei '${tab.name}' gespeichert`, 'success');
    } catch (error) {
      this.appHeader?.showMessage(error.message || 'Externe Datei konnte nicht gespeichert werden.', 'error');
    }
  },

  async saveWorkspaceManifest(tab) {
    const token = localStorage.getItem('luprunner_token');
    if (!token || !this.activeProject) return;

    const content = this.editor.getValue();
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/workspace/manifest`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ content })
      });

      if (res.ok) {
        const data = await res.json();
        tab.content = data.content;
        this.tabBar.markDirty(tab.id, false);
        if (this.appHeader) {
          this.appHeader.showMessage('workspace.json gespeichert', 'success');
        }
        if (this.standSidebar) {
          this.standSidebar.refreshOverview();
        }
      } else {
        const err = await res.json().catch(() => ({}));
        if (this.appHeader) {
          this.appHeader.showMessage(err.detail || 'Fehler beim Speichern von workspace.json', 'error');
        }
      }
    } catch (e) {
      console.error('Fehler beim Speichern von workspace.json:', e);
      if (this.appHeader) {
        this.appHeader.showMessage('Fehler beim Speichern von workspace.json', 'error');
      }
    }
  },

  async handleSaveAs(targetTab = null, targetScript = null, explicitContent = null, initialEngine = null) {
    const activeTab = targetTab || this.tabBar.getActiveTab();
    if (activeTab?.isExternalFile) {
      await this.saveExternalEditorFile(
        activeTab,
        explicitContent ?? this.editor.getValue(),
        true
      );
      return;
    }

    if (!this.activeProject) return;

    let script = targetScript;
    let content = explicitContent;

    if (!script) {
      const tab = targetTab || this.tabBar.getActiveTab();
      if (tab) {
        if (tab.type === 'flow_studio') {
          if (this.flowStudioView) {
            this.flowStudioView.saveFlow(true);
          }
          return;
        } else if (tab.type === 'har_studio') {
          script = this.harStudioView?.script;
          content = null;
        } else {
          script = tab.script || (this.activeProject.scripts || []).find(s => s.id === tab.id);
          content = this.editor.getValue();
        }
      }
    }

    if (!script) {
      script = (this.activeProject.scripts || []).find(s => s.id === this.explorer.activeScriptId);
    }

    if (!script && this.activeProject.scripts && this.activeProject.scripts.length > 0) {
      script = this.activeProject.scripts[0];
    }

    if (!script) {
      if (this.appHeader) {
        this.appHeader.showMessage('Keine Datei zum Speichern unter ausgewählt.', 'info');
      }
      return;
    }

    if (this.explorer?.promptSaveAs) {
      this.explorer.promptSaveAs(script, content, initialEngine);
    }
  },

  handleDebugAction(action, tab) {
    const logFn = window.outputTerminalAddLog || console.log;

    switch (action) {
      case 'run':
        console.log('▶ 1-VU Probelauf gestartet für:', tab?.name);
        if (this.outputPanel && this.activeProject && tab?.script) {
          const currentCode = this.editor.getValue();
          this.outputPanel.start1VuRun(this.activeProject, tab.script, currentCode);
          if (this.appHeader) {
            this.appHeader.showMessage(`1-VU Probelauf gestartet (${tab?.name})`, 'info');
          }
        } else {
          logFn(`[1-VU Run] Kein aktives Skript ausgewählt.`);
          if (this.appHeader) {
            this.appHeader.showMessage('Kein aktives Skript ausgewählt', 'warning');
          }
        }
        break;
      case 'pause':
        console.log('⏸ Ausführung pausiert für:', tab?.name);
        logFn(`[Debug Pause] Ausführung pausiert an Breakpoint.`);
        break;
      case 'step':
        console.log('↷ Step Over für:', tab?.name);
        logFn(`[Debug Step] Step Over zur nächsten Anweisung.`);
        break;
      case 'stop':
        console.log('⏹ Ausführung gestoppt für:', tab?.name);
        if (this.outputPanel) {
          this.outputPanel.stop1VuRun();
          if (this.appHeader) {
            this.appHeader.showMessage('Testlauf abgebrochen', 'warning');
          }
        } else {
          logFn(`[Debug Stop] Testlauf abgebrochen durch Benutzer.`);
        }
        break;
    }
  },
};
