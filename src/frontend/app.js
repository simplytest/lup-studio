import { ActivityBar } from './components/activity_bar/activity_bar.js';
import { Explorer } from './components/explorer/explorer.js';
import { TabBar } from './components/editor/tab_bar.js';
import { Editor } from './components/editor/editor.js';
import { OutputPanel } from './components/output_panel/output_panel.js?v=20261019d';
import { StatusBar } from './components/status_bar/status_bar.js?v=20261019d';
import { AuthModal } from './components/auth/auth_modal.js';
import { HarStudioView } from './components/har_studio/har_studio_view.js';
import { RecorderView } from './components/recorder/recorder_view.js';
import { AppHeader } from './components/header/app_header.js';
import { BacklogView } from './components/backlog/backlog_view.js';
import { BacklogSidebar } from './components/backlog/backlog_sidebar.js';
import { ClusterMonitor } from './components/cluster_monitor/cluster_monitor.js?v=20261020f';
import { DatapoolsView } from './components/datapools/datapools_view.js';
import { LoadtestControllerView } from './components/controller/loadtest_controller_view.js?v=20261018g';
import { SearchView } from './components/search/search_view.js';
import { GitSidebar } from './components/git/git_sidebar.js';
import { SettingsView } from './components/settings/settings_view.js';
import { CalendarView } from './components/calendar/calendar_view.js?v=20261020e';
import { themeService } from './services/theme_service.js';
import { navigationHistoryService } from './services/navigation_history_service.js';
import { CommandPalette } from './components/header/command_palette.js';

class App {
  constructor() {
    this.appHeaderContainer = document.getElementById('app-header-mount');
    this.activityBarContainer = document.getElementById('activity-bar-mount');
    this.sidebarContainer = document.getElementById('sidebar-mount');
    this.tabBarContainer = document.getElementById('tab-bar-mount');
    this.editorContainer = document.getElementById('editor-mount');
    this.harStudioContainer = document.getElementById('har-studio-mount');
    this.recorderContainer = document.getElementById('recorder-mount');
    this.backlogContainer = document.getElementById('backlog-mount');
    this.clusterMonitorContainer = document.getElementById('cluster-monitor-mount');
    this.datapoolsContainer = document.getElementById('datapools-mount');
    this.controllerContainer = document.getElementById('controller-mount');
    this.settingsContainer = document.getElementById('settings-mount');
    this.calendarContainer = document.getElementById('calendar-mount');
    this.outputPanelContainer = document.getElementById('output-panel-mount');
    this.statusBarContainer = document.getElementById('status-bar-mount');

    this.activeScript = null;
    this.activeProject = null;

    this.init();
  }

  async init() {
    // 0a. VS-Code-Style Command Palette (Befehlszeile & Schnellsuche)
    this.commandPalette = new CommandPalette({
      dataProvider: () => ({
        scripts: this.activeProject?.scripts || [],
        agents: this.clusterMonitor?.agents || [],
        groups: this.clusterMonitor?.groups || [],
        tasks: this.backlogView?.tasks || this.backlogSidebar?.tasks || [],
        slas: this.backlogView?.slas || [],
        currentProject: this.activeProject
      }),
      onSelectScript: (script) => {
        if (script && this.activeProject) {
          if (this.explorer) this.explorer.selectScript(script.id);
          else this.handleScriptSelect(script, this.activeProject);
        }
      },
      onSelectAgent: (agent) => {
        this.handleViewChange('agents');
        if (this.clusterMonitor && agent) {
          this.clusterMonitor.selectAgent(agent.id || agent.agent_id);
        }
      },
      onSelectGroup: (groupName) => {
        this.handleViewChange('agents');
        if (this.clusterMonitor && groupName) {
          this.clusterMonitor.selectedTreeNode = 'GROUP:' + groupName;
          this.clusterMonitor.render();
        }
      },
      onSelectTask: (task) => {
        if (task && window.openTaskInBacklog) {
          window.openTaskInBacklog(this.activeProject, task.id);
        }
      },
      onSelectView: (viewId) => {
        this.handleViewChange(viewId);
      },
      onExecuteCommand: (commandId) => {
        this.handlePaletteCommand(commandId);
      }
    });

    // 0b. App Header ganz oben initialisieren (LuP Studio 32x32 Icon & DEV Branding + Vor/Zurück Navigation + Command Center)
    this.appHeader = new AppHeader(
      () => {
        themeService.toggleTheme();
        this.appHeader.render(this.appHeaderContainer);
      },
      () => this.navigateBack(),
      () => this.navigateForward(),
      () => this.commandPalette?.open()
    );
    this.appHeader.render(this.appHeaderContainer);

    // Synchronisiere Back/Forward-Button-Zustände im Header
    navigationHistoryService.subscribe(({ canGoBack, canGoForward }) => {
      if (this.appHeader) {
        this.appHeader.setNavState(canGoBack, canGoForward);
      }
    });

    // Tastenkürzel für Vor / Zurück wie in VS Code: Alt+Links / Alt+Rechts oder Cmd+[ / Cmd+] (Mac)
    window.addEventListener('keydown', (e) => {
      if ((e.altKey && e.key === 'ArrowLeft') || (e.metaKey && e.key === '[')) {
        e.preventDefault();
        this.navigateBack();
      } else if ((e.altKey && e.key === 'ArrowRight') || (e.metaKey && e.key === ']')) {
        e.preventDefault();
        this.navigateForward();
      }
    });

    // Browser Popstate (z. B. Vor-/Zurück-Buttons der Maus oder des Browsers)
    window.addEventListener('popstate', (e) => {
      if (e.state && typeof e.state.luprunnerNavIndex === 'number') {
        const target = navigationHistoryService.jumpToIndex(e.state.luprunnerNavIndex);
        if (target) {
          this.applyNavState(target);
        }
      }
    });

    // Initialen Zustand für Explorer registrieren
    navigationHistoryService.push('explorer', {}, 'Explorer');

    window.addEventListener('theme-changed', () => {
      if (this.appHeader) this.appHeader.render(this.appHeaderContainer);
    });

    // 1. Auth initialisieren
    this.authModal = new AuthModal(
      (user) => {
        this.handleAuthChange(user);
      },
      () => {
        this.activityBar.setActive('settings');
        this.handleViewChange('settings');
      }
    );
    window.authModal = this.authModal;

    // 2. Status Bar ganz unten initialisieren (vor allen anderen UI-Komponenten)
    this.statusBar = new StatusBar(() => this.handleOpenAgentsView());
    this.statusBar.render(this.statusBarContainer);

    // 3. Activity Bar initialisieren
    this.activityBar = new ActivityBar(
      (viewId, toggle) => this.handleViewChange(viewId, toggle),
      (anchorEl) => this.handleProfileClick(anchorEl)
    );
    this.activityBar.render(this.activityBarContainer);

    // 4. Sidebar Wrapper initialisieren (für Explorer, Search, Git, Backlog, Cluster, Datapools, Controller und Settings-Sidebar)
    this.sidebarContainer.innerHTML = `
      <div id="explorer-sidebar-view" class="h-full"></div>
      <div id="search-sidebar-view" class="h-full hidden"></div>
      <div id="git-sidebar-view" class="h-full hidden"></div>
      <div id="backlog-sidebar-view" class="h-full hidden"></div>
      <div id="cluster-sidebar-view" class="h-full hidden"></div>
      <div id="datapools-sidebar-view" class="h-full hidden"></div>
      <div id="controller-sidebar-view" class="h-full hidden"></div>
      <div id="settings-sidebar-view" class="h-full hidden"></div>
      <div id="calendar-sidebar-view" class="h-full hidden"></div>
    `;
    this.explorerSidebarContainer = document.getElementById('explorer-sidebar-view');
    this.searchSidebarContainer = document.getElementById('search-sidebar-view');
    this.gitSidebarContainer = document.getElementById('git-sidebar-view');
    this.backlogSidebarContainer = document.getElementById('backlog-sidebar-view');
    this.clusterSidebarContainer = document.getElementById('cluster-sidebar-view');
    this.datapoolsSidebarContainer = document.getElementById('datapools-sidebar-view');
    this.controllerSidebarContainer = document.getElementById('controller-sidebar-view');
    this.settingsSidebarContainer = document.getElementById('settings-sidebar-view');
    this.calendarSidebarContainer = document.getElementById('calendar-sidebar-view');

    this.settingsView = new SettingsView({
      currentUser: this.authModal?.currentUser,
      themeService: themeService,
      onUserUpdated: (updatedUser) => {
        if (this.authModal) {
          this.authModal.currentUser = updatedUser;
        }
        if (this.appHeader) {
          this.appHeader.setUser(updatedUser);
        }
        if (this.activityBar) {
          this.activityBar.updateUser(updatedUser);
        }
      }
    });

    this.datapoolsView = new DatapoolsView();
    this.loadtestControllerView = new LoadtestControllerView();
    this.calendarView = new CalendarView({
      notifications: this.outputPanel || null,
      currentUser: this.authModal?.currentUser
    });
    this.searchView = new SearchView({
      onSelectMatch: (matchInfo) => this.handleSearchMatchSelect(matchInfo)
    });
    this.gitSidebar = new GitSidebar({
      onSelectDiff: (info) => this.handleGitDiffSelect(info),
      onOpenGitLog: () => this.handleOpenGitLog(),
      onBranchChanged: (branch) => {
        if (this.outputPanel && typeof this.outputPanel.setGitCurrentBranch === 'function') {
          this.outputPanel.setGitCurrentBranch(branch);
        }
      },
      onStatusChanged: (status) => {
        if (this.activityBar) {
          this.activityBar.setBadge('git', status.totalCount);
        }
      }
    });
    if (this.gitSidebarContainer) {
      this.gitSidebar.mount(this.gitSidebarContainer);
    }

    // 4a. Projekt-Explorer initialisieren
    this.explorer = new Explorer(
      (script, project) => this.handleScriptSelect(script, project),
      () => this.handleSave(),
      (project) => this.handleProjectChange(project),
      (script) => this.handleSaveAs(null, script)
    );
    this.explorer.render(this.explorerSidebarContainer);

    // 4b. Backlog & SLA Sidebar initialisieren
    this.backlogSidebar = new BacklogSidebar({
      project: this.activeProject,
      onSelectSla: (sla) => {
        if (this.backlogView) {
          this.backlogView.openSlaEditor(sla);
        }
      },
      onSelectCriteria: (crit) => {
        if (this.backlogView) {
          this.backlogView.openCriteriaEditor(crit);
        }
      },
      onSelectTask: (task) => {
        if (this.backlogView) {
          this.backlogView.openTaskEditor(task);
        }
      },
      onOpenKanban: () => {
        if (this.backlogView) {
          this.backlogView.activeTab = 'kanban';
          this.backlogView.isEditingTask = false;
          this.backlogView.render();
        }
      },
      onCreateSla: () => {
        if (this.backlogView) {
          this.backlogView.openSlaEditor(null);
        }
      },
      onCreateCriteria: () => {
        if (this.backlogView) {
          this.backlogView.openCriteriaEditor(null);
        }
      },
      onCreateTask: () => {
        if (this.backlogView) {
          this.backlogView.openTaskEditor(null);
        }
      }
    });
    this.backlogSidebar.render(this.backlogSidebarContainer);

    // 5. Tab Bar initialisieren
    this.tabBar = new TabBar(
      (tab) => this.handleTabChange(tab),
      (action, tab) => this.handleDebugAction(action, tab),
      (tab) => this.openHarStudio(this.activeProject, tab?.script),
      () => this.openRecorderTab(),
      () => this.recorderView?.stopRecording()
    );
    this.tabBar.render(this.tabBarContainer);

    // Wenn ein Skript im Explorer gelöscht wird, zugehörige offene Tabs schließen
    window.addEventListener('luprunner:script_deleted', (e) => {
      if (e.detail?.scriptId) {
        this.tabBar.closeTabsForScript(e.detail.scriptId);
      }
    });

    // 6. Monaco Editor initialisieren
    this.editor = new Editor(
      (newCode) => this.handleEditorContentChanged(newCode),
      () => this.handleSave(),
      () => this.handleSaveAs()
    );
    this.editor.render(this.editorContainer);

    // 7. Output Panel initialisieren
    this.outputPanel = new OutputPanel();
    window.outputPanel = this.outputPanel;
    this.outputPanel.render(this.outputPanelContainer);

    // Event-Listener für Lasttest-Ausführung aus dem Controller
    window.addEventListener('loadtest:start-execution', (e) => {
      const scenario = e.detail?.scenario;
      if (scenario) {
        if (this.appHeader) {
          this.appHeader.showMessage(`Lasttest gestartet: ${scenario.name} (${scenario.target_vus} ${scenario.workload_type === 'tps' ? 'TPS' : 'VUs'})`, 'info');
        }
        if (this.outputPanel) {
          this.outputPanel.isCollapsed = false;
          this.outputPanel.activeTab = '1vu';
          this.outputPanel.handleStreamEvent({
            type: 'start',
            script: scenario.name,
            testrun_dir: `runs/cluster/${scenario.id}`
          });
          this.outputPanel.handleStreamEvent({
            type: 'log',
            text: `[CONTROLLER] Starte Lasttest auf dem Cluster... Szenario: "${scenario.name}", Profil: ${scenario.test_type.toUpperCase()}, Dauer: ${scenario.duration_minutes}m, Ziel: ${scenario.target_vus} ${scenario.workload_type === 'tps' ? 'TPS' : 'VUs'}\n`,
            is_stderr: false
          });
          this.outputPanel.render();
        }
      }
    });

    // Klick auf Skript-Statuspunkt (grau/rot/grün) öffnet das Protokoll / Werte des letzten Testlaufs
    this.explorer.onShowScriptTestrun = async (script, project) => {
      this.handleScriptSelect(script, project);
      if (this.outputPanel) {
        this.outputPanel.isCollapsed = false;
        this.outputPanel.setActiveProject(project);
        this.outputPanel.setActiveScript(script);
        this.outputPanel.activeTab = '1vu';
        await this.outputPanel.loadLatestTestrun(project, script);
        this.outputPanel.vuSubTab = (this.outputPanel.vuCalls && this.outputPanel.vuCalls.length > 0) ? 'protocol' : 'metrics';
        this.outputPanel.render();
      }
    };

    // 8. HAR Studio View initialisieren (In-App Tab View)
    this.harStudioView = new HarStudioView(
      (updatedScript) => {
        this.handleHarScriptGenerated(updatedScript);
      },
      () => {
        this.openRecorderTab();
      }
    );
    this.harStudioView.onValidateScript = async (code, script) => {
      const targetScript = script || this.harStudioView.script;
      if (this.outputPanel && this.activeProject && targetScript) {
        this.outputPanel.start1VuRun(this.activeProject, targetScript, code);
        if (this.appHeader) {
          this.appHeader.showMessage(`1-VU Probelauf gestartet (${targetScript.name})`, 'info');
        }
      }
    };

    // 8a. Backlog & SLA-Klassen View initialisieren
    this.backlogView = new BacklogView(
      (slas) => {
        if (this.harStudioView) this.harStudioView.availableSlas = slas;
        if (this.backlogSidebar) this.backlogSidebar.setSlas(slas);
        if (this.editor) this.editor.setProjectSlas(slas);
      },
      (criteria) => {
        if (this.backlogSidebar) this.backlogSidebar.setCriteria(criteria);
        if (this.editor) this.editor.setProjectCriteria(criteria);
      },
      (tasks) => {
        if (this.backlogSidebar) this.backlogSidebar.setTasks(tasks);
        if (this.editor) this.editor.setProjectTasks(tasks);
      }
    );
    window.openHarStudio = (project, script, existingRecipe = null, targetScript = null) => {
      this.openHarStudio(project, script, existingRecipe, targetScript);
    };
    window.openScriptInCodeEditor = (project, scriptOrId) => {
      this.openExplorerView();
      const proj = project || this.activeProject;
      let targetScript = null;
      if (typeof scriptOrId === 'string') {
        targetScript = (proj?.scripts || []).find(s => String(s.id) === String(scriptOrId) || s.name === scriptOrId);
      } else if (scriptOrId?.id) {
        targetScript = scriptOrId;
      }
      if (targetScript) {
        navigationHistoryService.push('explorer', { scriptId: targetScript.id, scriptName: targetScript.name }, targetScript.name);
      }
      if (targetScript && this.explorer) {
        this.explorer.selectScript(targetScript.id);
      } else if (targetScript) {
        this.handleScriptSelect(targetScript, proj);
      }
    };
    window.openTaskInBacklog = (project, taskId) => {
      navigationHistoryService.push('backlog', { taskId: String(taskId) }, `Task #${taskId}`);
      this.openBacklogView();
      if (this.backlogView) {
        this.backlogView.activeTab = 'kanban';
        this.backlogView.isEditingTask = false;
        const task = (this.backlogView.tasks || []).find(t => String(t.id) === String(taskId));
        if (task) {
          this.backlogView.openTaskEditor(task);
        } else {
          this.backlogView.render();
        }
      }
    };
    window.createTaskForScript = (project, script) => {
      this.openBacklogView();
      if (this.backlogView) {
        this.backlogView.openTaskEditor(null, {
          title: script?.name ? `Lasttest: ${script.name}` : '',
          script_id: script?.id || null,
          script_ids: script?.id ? [script.id] : [],
          script_name: script?.name || null,
          script_names: script?.name ? [script.name] : []
        });
      }
    };

    window.openTestrunFileInEditor = async (project, script, filename) => {
      if (!project || !script || !filename) return;
      const token = localStorage.getItem('luprunner_token');
      try {
        const res = await fetch(`/api/v1/execution/testrun-file/${project.id}/${script.id}/${filename}`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || `Datei ${filename} konnte nicht geladen werden`);
        }
        const data = await res.json();
        this.openExplorerView();
        if (this.tabBar) {
          this.tabBar.openReadOnlyFileTab(filename, data.content || '');
        }
      } catch (err) {
        console.error('Fehler beim Öffnen der Testrun-Datei:', err);
        if (this.notifications) {
          this.notifications.show(err.message, 'error');
        }
      }
    };

    window.promptSaveAsScript = (project, script, content = null, initialEngine = null) => {
      this.handleSaveAs(null, script, content, initialEngine);
    };

    // Globale Tastenkombinationen (Cmd+S / Cmd+Shift+S)
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        this.handleSaveAs();
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
        // Nur wenn nicht bereits Monaco den Fokus hat
        if (!e.target.closest('#monaco-host')) {
          e.preventDefault();
          this.handleSave();
        }
      }
    });

    // 9. Recorder View initialisieren (In-App Tab View)
    this.recorderView = new RecorderView(
      (newScript) => this.handleRecorderScriptCreated(newScript),
      (isRecording, timer) => this.tabBar.setRecordingState(isRecording, timer)
    );
    window.openRecorder = (project, folderId) => {
      this.openRecorderTab(project, folderId);
    };

    // 10. Cluster & Agent Monitor initialisieren
    this.clusterMonitor = new ClusterMonitor({
      projects: this.explorer?.projects || [],
      currentProject: this.activeProject,
      currentUser: this.authModal?.currentUser,
      notifications: this.outputPanel,
      outputPanel: this.outputPanel,
      onSelectAgent: (agent) => {
        this.outputPanel?.setSelectedAgent(agent);
        if (agent) {
          const agentId = agent.id || agent.agent_id;
          navigationHistoryService.push('agents', { agentId }, `Agent: ${agent.hostname || agentId}`);
        }
      },
      onAgentsUpdated: (agents) => this.updateStatusBarAgents(agents)
    });

    // 11. Hintergrund-Polling für Cluster-Agenten Status in der Statusleiste
    this.startClusterPolling();

    console.log('🚀 luprunner VS-Code Frontend erfolgreich initialisiert.');

    // 8. Session prüfen
    await this.authModal.checkSession();
    if (this.authModal.currentUser) {
      if (this.appHeader) this.appHeader.setUser(this.authModal.currentUser);
      this.activityBar.updateUser(this.authModal.currentUser);
      this.explorer.setCurrentUser(this.authModal.currentUser);
      if (this.settingsView) this.settingsView.setCurrentUser(this.authModal.currentUser);
      await this.explorer.loadProjects();
    } else {
      if (this.appHeader) this.appHeader.setUser(null);
      this.authModal.open('login');
    }
  }

  handleOpenAgentsView() {
    this.activityBar.setActive('agents');
    this.openAgentsClusterView();
  }

  handleProfileClick(anchorEl) {
    if (!this.authModal.currentUser) {
      this.authModal.open('login');
    } else {
      this.authModal.showProfileMenu(anchorEl, () => {
        this.authModal.logout();
      });
    }
  }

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
  }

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
  }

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
  }

  async handleTabChange(tab) {
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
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
  }

  handleEditorContentChanged(newCode) {
    const activeTab = this.tabBar.getActiveTab();
    if (activeTab) {
      activeTab.content = newCode;
      this.tabBar.markDirty(activeTab.id, true);
    }
  }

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
  }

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
  }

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
  }

  async openHarStudio(project, script, existingRecipe = null, targetScript = null) {
    const proj = project || this.activeProject;
    const scr = script || this.activeScript;
    if (!proj || !scr) {
      alert('Bitte wähle zuerst ein Projekt und Skript aus.');
      return;
    }
    this.activeProject = proj;

    if (targetScript && !targetScript.content && targetScript.id) {
      const token = localStorage.getItem('luprunner_token');
      try {
        const res = await fetch(`/api/v1/projects/${proj.id}/scripts/${targetScript.id}`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (res.ok) {
          const full = await res.json();
          targetScript.content = full.content || '';
        }
      } catch (e) {
        console.error('Failed to load targetScript content for HAR studio:', e);
      }
    }

    this.tabBar.openHarStudioTab(scr, existingRecipe, targetScript);
  }

  async handleHarScriptGenerated(updatedScript) {
    if (!updatedScript) return;

    if (this.activeProject) {
      try {
        const token = localStorage.getItem('luprunner_token');
        let res;

        if (updatedScript.id) {
          // Bereits persistiertes Skript aktualisieren
          res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${updatedScript.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              name: updatedScript.name,
              folder_id: updatedScript.folder_id || null,
              content: updatedScript.content,
              script_options_json: {
                target_engine: updatedScript.target_engine || 'k6_http',
                display_name: updatedScript.name,
                har_recipe: updatedScript.har_recipe
              }
            })
          });
        } else {
          // Prüfen ob bereits ein Skript gleichen Namens existiert
          const existing = this.activeProject.scripts?.find(s => 
            s.name === updatedScript.name && String(s.folder_id || '') === String(updatedScript.folder_id || '')
          );

          if (existing) {
            res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${existing.id}`, {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                name: updatedScript.name,
                folder_id: updatedScript.folder_id || null,
                content: updatedScript.content,
                script_options_json: {
                  target_engine: updatedScript.target_engine || 'k6_http',
                  display_name: updatedScript.name,
                  har_recipe: updatedScript.har_recipe
                }
              })
            });
          } else {
            res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                name: updatedScript.name,
                folder_id: updatedScript.folder_id || null,
                content: updatedScript.content,
                script_options_json: {
                  target_engine: updatedScript.target_engine || 'k6_http',
                  display_name: updatedScript.name,
                  har_recipe: updatedScript.har_recipe
                }
              })
            });
          }
        }

        if (res && !res.ok && res.status === 400) {
          // Falls die Datei bereits existiert: Hole das Projekt neu und aktualisiere per PUT
          const allRes = await fetch(`/api/v1/projects/${this.activeProject.id}`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (allRes.ok) {
            const projData = await allRes.json();
            const existingScript = projData.scripts?.find(s => s.name === updatedScript.name);
            if (existingScript) {
              res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${existingScript.id}`, {
                method: 'PUT',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                  name: updatedScript.name,
                  folder_id: updatedScript.folder_id || null,
                  content: updatedScript.content,
                  script_options_json: {
                    target_engine: updatedScript.target_engine || 'k6_http',
                    display_name: updatedScript.name,
                    har_recipe: updatedScript.har_recipe
                  }
                })
              });
            }
          }
        }

        if (res && res.ok) {
          const saved = await res.json();
          updatedScript = saved;
        }
      } catch (err) {
        console.error('Fehler beim Speichern des generierten Skripts:', err);
      }
    }

    this.activeScript = updatedScript;

    // 0. HAR Studio View über das gespeicherte Skript und Rezept informieren
    if (this.harStudioView) {
      this.harStudioView.activeEditingTargetScript = updatedScript;
      if (updatedScript.script_options_json?.har_recipe) {
        this.harStudioView.existingRecipe = updatedScript.script_options_json.har_recipe;
      }
    }

    // 1. Aktualisiere zugehöriges Skript im Tab falls vorhanden
    let codeTab = this.tabBar.tabs.find(t => String(t.id) === String(updatedScript.id));
    if (codeTab) {
      codeTab.script = updatedScript;
      codeTab.content = updatedScript.content;
      codeTab.isDirty = false;
    }

    // 2. Auch im HAR Studio Tab aktualisieren
    let harTab = this.tabBar.tabs.find(t => t.type === 'har_studio');
    if (harTab) {
      harTab.targetScript = updatedScript;
      if (updatedScript.script_options_json?.har_recipe) {
        harTab.existingRecipe = updatedScript.script_options_json.har_recipe;
      }
    }

    this.tabBar.render();

    // 3. Monaco Editor Inhalt aktualisieren
    if (this.editor) {
      this.editor.setContent(updatedScript.content || '', updatedScript.name);
    }

    // 4. Explorer-Baum synchronisieren damit das neue Skript im Ordner erscheint
    if (this.explorer) {
      await this.explorer.loadProjects();
      if (this.explorer.activeProject) {
        this.activeProject = this.explorer.activeProject;
      }
    }

    // 5. Code-Editor Tab für das generierte Skript aktivieren
    this.tabBar.openTab(updatedScript);

    const versionStr = updatedScript.version ? ` (v${updatedScript.version})` : '';
    const isJmx = (updatedScript.name || '').endsWith('.jmx');
    const label = isJmx ? 'Apache JMeter Testplan' : 'k6-Skript';
    if (this.outputPanel) {
      this.outputPanel.addSystemLog(`✨ ${label} '${updatedScript.name}' über HAR Studio neu generiert & gespeichert${versionStr}.`);
    }
    if (this.appHeader) {
      this.appHeader.showMessage(`${label} '${updatedScript.name}' generiert & gespeichert`, 'success');
    }
    console.log(`✨ ${label} '${updatedScript.name}' über HAR Studio erfolgreich generiert.`);
  }

  openRecorderTab(project = null, folderId = null) {
    const proj = project || this.activeProject;
    if (!proj) {
      alert('Bitte zuerst ein Projekt im Explorer auswählen.');
      return;
    }
    this.tabBar.openRecorderTab(proj, folderId);
  }

  async handleRecorderScriptCreated(newScriptData) {
    if (!this.activeProject) return;
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      let scriptName = (newScriptData.name || 'user_flow_k6.js').trim();
      const folderId = newScriptData.folder_id || null;

      // Auto-Deduplizierung falls Skriptname im Ordner/Projekt bereits existiert
      const existingScripts = (this.activeProject.scripts || []).filter(s => (s.folder_id || null) === folderId);
      if (existingScripts.some(s => (s.name || '').toLowerCase() === scriptName.toLowerCase())) {
        const dotIdx = scriptName.lastIndexOf('.');
        const prefix = dotIdx !== -1 ? scriptName.substring(0, dotIdx) : scriptName;
        const ext = dotIdx !== -1 ? scriptName.substring(dotIdx) : '';
        let counter = 2;
        while (existingScripts.some(s => (s.name || '').toLowerCase() === `${prefix} (${counter})${ext}`.toLowerCase())) {
          counter++;
        }
        scriptName = `${prefix} (${counter})${ext}`;
      }

      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: scriptName,
          folder_id: folderId,
          content: newScriptData.content,
          raw_har_content: newScriptData.raw_har_content || null,
          raw_events_json: newScriptData.raw_events_json || null,
          script_options_json: newScriptData.script_options_json || {}
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errMsg = errData.detail || 'Fehler beim Speichern des aufgezeichneten Skripts.';
        if (this.appHeader) {
          this.appHeader.showMessage(errMsg, 'error', 6000);
        } else {
          alert(errMsg);
        }
        return;
      }

      const createdScript = await res.json();
      // Projekt-Dateibaum neu laden
      await this.explorer.loadProjects();
      if (this.explorer.activeProject) {
        this.activeProject = this.explorer.activeProject;
      }

      // Direkt im HAR Studio öffnen zur Konfiguration & Filterung vor Skript-Generierung
      this.openHarStudio(this.activeProject, createdScript);

      // Recorder-Tab schließen (ohne fälschlicherweise einen alten Tab zwischenzeitlich zu aktivieren)
      this.tabBar.closeTab('recorder_tab', false);

      if (this.appHeader) {
        this.appHeader.showMessage(`Aufnahme abgeschlossen! Konfiguriere das Szenario im HAR Studio (${createdScript.name})`, 'success', 5000);
      }
    } catch (err) {
      console.error('Fehler beim Speichern des aufgezeichneten Skripts:', err);
      if (this.appHeader) {
        this.appHeader.showMessage(`Fehler beim Speichern: ${err.message}`, 'error', 5000);
      }
    }
  }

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
  }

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
  }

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
  }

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
  }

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
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    const activeTab = this.tabBar.getActiveTab();
    if (activeTab) {
      this.handleTabChange(activeTab);
    } else if (this.editorContainer) {
      this.editorContainer.classList.remove('hidden');
    }
    if (this.statusBar) {
      this.statusBar.setActiveFile(this.activeScript?.name || '');
    }
  }

  handlePaletteCommand(commandId) {
    switch (commandId) {
      case 'new-script':
        this.handleViewChange('explorer');
        if (this.explorer) this.explorer.openNewScriptModal?.();
        break;
      case 'open-recorder':
        this.openRecorderTab();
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
  }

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
  }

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
  }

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
  }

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
  }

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
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    const activeTab = this.tabBar.getActiveTab();
    if (activeTab) {
      this.handleTabChange(activeTab);
    } else if (this.editorContainer) {
      this.editorContainer.classList.remove('hidden');
    }

    if (this.searchView) {
      const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]) || null;
      this.searchView.setProject(project);
      this.searchView.mount(this.searchSidebarContainer);
    }

    if (this.statusBar) {
      this.statusBar.setActiveFile('Projektweite Suche');
    }
  }

  openGitView() {
    this.sidebarContainer.classList.remove('hidden');
    if (this.explorerSidebarContainer) this.explorerSidebarContainer.classList.add('hidden');
    if (this.searchSidebarContainer) this.searchSidebarContainer.classList.add('hidden');
    if (this.backlogSidebarContainer) this.backlogSidebarContainer.classList.add('hidden');
    if (this.clusterSidebarContainer) this.clusterSidebarContainer.classList.add('hidden');
    if (this.datapoolsSidebarContainer) this.datapoolsSidebarContainer.classList.add('hidden');
    if (this.controllerSidebarContainer) this.controllerSidebarContainer.classList.add('hidden');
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
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

    const activeTab = this.tabBar.getActiveTab();
    if (activeTab) {
      this.handleTabChange(activeTab);
    } else if (this.editorContainer) {
      this.editorContainer.classList.remove('hidden');
    }

    if (this.gitSidebar) {
      const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]) || null;
      this.gitSidebar.setProject(project);
      this.gitSidebar.mount(this.gitSidebarContainer);
    }

    if (this.statusBar) {
      this.statusBar.setActiveFile(`Git Quellkontrolle (${this.gitSidebar?.branch || 'main'})`);
    }
  }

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

    if (this.editorContainer) this.editorContainer.classList.add('hidden');
    if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
    if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
    if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
    if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
    if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
    if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
    if (this.calendarContainer) this.calendarContainer.classList.add('hidden');
    if (this.calendarView) this.calendarView.closeModals();
    if (this.clusterMonitor) this.clusterMonitor.destroy();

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
  }

  async handleGitDiffSelect({ path, staged }) {
    const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]);
    if (!project || !path) return;

    try {
      const token = localStorage.getItem('luprunner_token');
      const url = `/api/v1/projects/${project.id}/git/diff?path=${encodeURIComponent(path)}&staged=${staged ? 'true' : 'false'}`;
      const res = await fetch(url, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const data = await res.json();
        this.tabBar.openDiffTab(path, staged, data.old_content, data.new_content);
      }
    } catch (e) {
      console.error('Fehler beim Abrufen des Diffs:', e);
    }
  }

  handleOpenGitLog() {
    if (this.outputPanel) {
      const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]) || null;
      if (project) this.outputPanel.setActiveProject(project);
      this.outputPanel.openGitTab();
    }
  }

  async handleSearchMatchSelect({ scriptId, entityId, entityType = 'script', fileName, relativePath, lineNumber, column, matchLength, project }) {
    const proj = project || this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]);

    // 1. Navigation zu Testdaten
    if (entityType === 'testdata') {
      if (this.activityBar) {
        this.activityBar.setActive('datapools', this.activityBarContainer);
      }
      return;
    }

    // 2. Navigation zu Lasttest-Szenarien
    if (entityType === 'scenario') {
      if (this.activityBar) {
        this.activityBar.setActive('controller', this.activityBarContainer);
      }
      return;
    }

    // 3. Navigation zu SLAs & Backlog
    if (entityType === 'sla' || entityType === 'backlog') {
      if (this.activityBar) {
        this.activityBar.setActive('backlog', this.activityBarContainer);
      }
      return;
    }

    // 4. Skript im Monaco Editor öffnen und zur Zeile navigieren
    let script = null;

    if (proj) {
      if (scriptId) {
        // Skript aus Projekt suchen oder laden
        const findInList = (list) => (list || []).find(s => s.id === scriptId);
        script = findInList(proj.scripts);
        if (!script && proj.folders) {
          const searchFolders = (folders) => {
            for (const f of (folders || [])) {
              const found = findInList(f.scripts);
              if (found) return found;
              const sub = searchFolders(f.subfolders);
              if (sub) return sub;
            }
            return null;
          };
          script = searchFolders(proj.folders);
        }

        if (!script) {
          try {
            const token = localStorage.getItem('luprunner_token');
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
            const res = await fetch(`/api/v1/projects/${proj.id}/scripts/${scriptId}`, { headers });
            if (res.ok) {
              script = await res.json();
            }
          } catch (e) {
            console.error('[Search] Fehler beim Nachladen des Skripts:', e);
          }
        }
      } else if (fileName) {
        script = (proj.scripts || []).find(s => s.name === fileName);
      }
    }

    if (script) {
      this.handleScriptSelect(script, proj);

      // Zentralen Editor anzeigen
      if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
      if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
      if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
      if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
      if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
      if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
      if (this.editorContainer) this.editorContainer.classList.remove('hidden');

      // Nach kurzer Render-Pause zu Zeile springen und Treffer markieren
      setTimeout(() => {
        if (this.editor) {
          this.editor.goToLine(lineNumber, column, matchLength);
        }
      }, 80);
    }
  }

  calculateAgentCounts(agents) {
    let ready = 0;
    let busy = 0;
    let offline = 0;
    let standby = 0;

    for (const a of agents || []) {
      if (a.is_disabled || a.status === 'DISABLED') {
        standby++;
      } else if (!a.is_online || a.status === 'OFFLINE') {
        offline++;
      } else if (a.active_run_id || a.status === 'RUNNING' || a.status === 'BUSY') {
        busy++;
      } else {
        ready++;
      }
    }
    return { ready, busy, offline, standby };
  }

  updateStatusBarAgents(agents) {
    if (this.statusBar) {
      const counts = this.calculateAgentCounts(agents);
      this.statusBar.setAgentStatus(counts);
    }
  }

  startClusterPolling() {
    const fetchStatus = async () => {
      try {
        const token = localStorage.getItem('luprunner_token');
        const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
        const res = await fetch('/api/v1/cluster/agents', { headers });
        if (res.ok) {
          const agents = await res.json();
          this.updateStatusBarAgents(agents);
        }
      } catch (e) {
        // Stiller Fehler bei temporären Netzwerkunterbrechungen
      }
    };

    fetchStatus();
    setInterval(fetchStatus, 5000);
  }
}

// Start der Anwendung sobald DOM geladen ist
document.addEventListener('DOMContentLoaded', () => {
  new App();
});
