/** Lifecycle-Mixin der App-Klasse (Auth, Projekte, Tabs, Speichern). */
import { navigationHistoryService } from './services/navigation_history_service.js';

export const appLifecycleMixin = {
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
      console.log(`👤 Angemeldet als ${user.name} (${user.email})`);
      await this.explorer.loadProjects();
      if (this.harStudioView?.script && (!this.harStudioView?.analysis || this.harStudioView?.sessionExpired) && this.activeProject) {
        this.harStudioView.open(this.activeProject, this.harStudioView.script, this.harStudioContainer, this.harStudioView.existingRecipe, this.harStudioView.activeEditingTargetScript);
      }
    } else {
      console.log('👤 Benutzer abgemeldet.');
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
    if (this.searchView) this.searchView.setProject(project);
    if (this.backlogView) this.backlogView.setProject(project);
    if (this.backlogSidebar) this.backlogSidebar.setProject(project);
    if (this.loadtestControllerView) this.loadtestControllerView.setProject(project);
    if (this.editor) {
      this.editor.loadProjectSlas(project);
      if (project?.config_json?.test_criteria) {
        this.editor.setProjectCriteria(project.config_json.test_criteria);
      }
      if (this.backlogView?.tasks) {
        this.editor.setProjectTasks(this.backlogView.tasks);
      }
    }
  },

  handleScriptSelect(script, project, skipPush = false) {
    if (!skipPush && script) {
      navigationHistoryService.push('explorer', { scriptId: script.id, scriptName: script.name }, script.name);
    }
    this.activeScript = script;
    this.activeProject = project;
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

  async handleTabChange(tab) {
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.flowStudioContainer) this.flowStudioContainer.classList.add('hidden');
    if (!tab) {
      this.activeScript = null;
      if (this.statusBar) this.statusBar.setActiveFile('');
      if (this.editorContainer) this.editorContainer.classList.remove('hidden');
      if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
      if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
      if (this.editor) this.editor.setActiveScript(null);
      this.editor.setContent('// Kein Skript geöffnet', 'readme.txt');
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

    if (tab.type === 'har_studio') {
      this.activeScript = tab.script;
      if (this.statusBar) this.statusBar.setActiveFile(tab.name);
      if (this.outputPanel) this.outputPanel.setActiveScript(tab.script);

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
      this.tabBar.markDirty(activeTab.id, true);
    }
  },

  async handleSave(targetTab = null) {
    const tab = targetTab || this.tabBar.getActiveTab();
    if (!tab || !this.activeProject) return;

    // Falls HAR Studio Tab aktiv ist, triggere die Generierung
    if (tab.type === 'har_studio') {
      if (this.harStudioView) {
        await this.harStudioView.generateScript();
      }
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

        // Sofort Git Quellkontrolle & Activity Bar Badge synchronisieren
        if (this.gitSidebar) {
          this.gitSidebar.refreshStatus();
        }
      }
    } catch (e) {
      console.error('Fehler beim Speichern:', e);
      if (this.appHeader) {
        this.appHeader.showMessage('Fehler beim Speichern des Skripts', 'error');
      }
    }
  },

  handleSaveAs(targetTab = null, targetScript = null, explicitContent = null, initialEngine = null) {
    if (!this.activeProject) return;

    let script = targetScript;
    let content = explicitContent;

    if (!script) {
      const tab = targetTab || this.tabBar.getActiveTab();
      if (tab) {
        if (tab.type === 'har_studio') {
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
