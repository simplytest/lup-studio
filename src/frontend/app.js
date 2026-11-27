import { ActivityBar } from './components/activity_bar/activity_bar.js?v=20261030i';
import { Explorer } from './components/explorer/explorer.js?v=20261120e';
import { TabBar } from './components/editor/tab_bar.js?v=20261120d';
import { Editor } from './components/editor/editor.js?v=20261030r';
import { OutputPanel } from './components/output_panel/output_panel.js?v=20261109c';
import { StatusBar } from './components/status_bar/status_bar.js?v=20261030i';
import { AuthModal } from './components/auth/auth_modal.js?v=20261118b';
import { HarStudioView } from './components/har_studio/har_studio_view.js?v=20261110a';
import { RecorderView } from './components/recorder/recorder_view.js?v=20261109c';
import { AppHeader } from './components/header/app_header.js';
import { BacklogView } from './components/backlog/backlog_view.js?v=20261030i';
import { BacklogSidebar } from './components/backlog/backlog_sidebar.js?v=20261030i';
import { ClusterMonitor } from './components/cluster_monitor/cluster_monitor.js?v=20261021c';
import { DatapoolsView } from './components/datapools/datapools_view.js';
import { LoadtestControllerView } from './components/controller/loadtest_controller_view.js?v=20261022f';
import { SearchView } from './components/search/search_view.js';
import { GitSidebar } from './components/git/git_sidebar.js?v=20261030i';
import { StandSidebar } from './components/stand/stand_sidebar.js?v=20261118b';
import { SettingsView } from './components/settings/settings_view.js?v=20261126c';
import { CalendarView } from './components/calendar/calendar_view.js?v=20261021b';
import { PlanningView } from './components/planning/planning_view.js?v=20261127d';
import { FlowStudioView } from './components/flow_studio/flow_studio_view.js?v=20261127e';
import { RequestWorkbench } from './components/request_workbench/request_workbench.js';
import { RecordingFlowWizard } from './components/wizard/recording_flow_wizard.js?v=20261126b';
import { themeService } from './services/theme_service.js?v=20261126c';
import { logService } from './services/log_service.js';
import { navigationHistoryService } from './services/navigation_history_service.js';
import { CommandPalette } from './components/header/command_palette.js?v=20261030i';
import { renderAppSidebarTemplate } from './app_shell.template.js?v=20261030i';
import { appLifecycleMixin } from './app_lifecycle.js?v=20261120d';
import { appHarMixin } from './app_har.js';
import { appViewRoutingMixin } from './app_view_routing.js?v=20261120d';
import { appGitSearchMixin } from './app_git_search.js';

class App {
  constructor() {
    window.app = this;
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
    this.planungContainer = document.getElementById('planung-mount');
    this.flowStudioContainer = document.getElementById('flow-studio-mount');
    this.requestWorkbenchContainer = document.getElementById('request-workbench-mount');
    this.recordingWizardContainer = document.getElementById('recording-wizard-mount');
    this.outputPanelContainer = document.getElementById('output-panel-mount');
    this.statusBarContainer = document.getElementById('status-bar-mount');

    this.activeScript = null;
    this.activeProject = null;
    this.standsExpertMode = false;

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
    this.sidebarContainer.innerHTML = renderAppSidebarTemplate();
    this.explorerSidebarContainer = document.getElementById('explorer-sidebar-view');
    this.searchSidebarContainer = document.getElementById('search-sidebar-view');
    this.standSidebarContainer = document.getElementById('stand-sidebar-view');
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
    this.planningView = new PlanningView({
      notifications: this.outputPanel || null,
      currentUser: this.authModal?.currentUser
    });
    this.flowStudioView = new FlowStudioView();
    this.requestWorkbench = new RequestWorkbench();
    this.recordingWizard = new RecordingFlowWizard({
      onOpenFlowStudio: (flow, scriptObj) => {
        if (this.tabBar) {
          this.tabBar.openFlowStudioTab(scriptObj, flow);
        } else {
          this.openFlowStudioView(flow, scriptObj, this.activeProject);
        }
      },
      onOpenCodeEditor: (scriptObj) => {
        if (scriptObj) {
          this.handleScriptSelect(scriptObj, this.activeProject);
        }
      },
      onOpenHarStudio: (scriptObj) => {
        if (scriptObj) {
          this.openHarStudio(this.activeProject, scriptObj);
        }
      },
      onProjectUpdated: async () => {
        if (this.explorer) {
          await this.explorer.loadProjects();
          if (this.explorer.activeProject) {
            this.activeProject = this.explorer.activeProject;
          }
        }
      }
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
      onBackToStands: () => {
        this.standsExpertMode = false;
        this.openStandsView();
      }
    });
    if (this.gitSidebarContainer) {
      this.gitSidebar.mount(this.gitSidebarContainer);
    }

    // 4a0. Fachliche Stände- & Team-Übersicht (Teststände, Team-Stand, Arbeitskopie)
    this.standSidebar = new StandSidebar({
      onToggleExpert: (isExpert) => {
        this.standsExpertMode = Boolean(isExpert);
        this.openStandsView();
      },
      onNotify: (message, type) => {
        if (this.appHeader) this.appHeader.showMessage(message, type);
      },
      onOverviewChanged: (overview) => {
        if (this.activityBar) {
          this.activityBar.setBadge('stands', (overview?.test_stands || []).length);
        }
      }
    });
    if (this.standSidebarContainer) {
      this.standSidebar.mount(this.standSidebarContainer);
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
        if (!this.backlogView) return;
        this.backlogView.setInspectorEntity({ ...sla, type: 'sla' });
        this.backlogView.openSlaEditor(sla);
      },
      onSelectCriteria: (crit) => {
        if (!this.backlogView) return;
        this.backlogView.setInspectorEntity({ ...crit, type: 'criteria' });
        this.backlogView.openCriteriaEditor(crit);
      },
      onSelectTask: (task) => {
        if (!this.backlogView) return;
        this.backlogView.setInspectorEntity({ ...task, type: 'task' });
        this.backlogView.openTaskEditor(task);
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
      },
      (flow, syntheticScript = null) => {
        const flowName = syntheticScript?.name || `${(this.harStudioView?.script?.name || 'recording').replace(/\.har$/i, '')}.flow.json`;
        const scriptObj = syntheticScript || {
          name: flowName,
          isNew: true
        };
        if (this.tabBar) {
          this.tabBar.openFlowStudioTab(scriptObj, flow);
        } else {
          this.openFlowStudioView(flow, scriptObj, this.activeProject);
        }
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
        if (this.flowStudioView) this.flowStudioView.availableSlas = slas;
        if (this.backlogSidebar) this.backlogSidebar.setSlas(slas);
        if (this.editor) this.editor.setProjectSlas(slas);
      },
      (criteria) => {
        if (this.flowStudioView) this.flowStudioView.availableGoals = criteria;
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
    window.openFlowStudio = (project, script, flowData = null) => {
      if (typeof this.openFlowStudioScript === 'function') {
        this.openFlowStudioScript(script, project, flowData);
      } else {
        this.openFlowStudioView(flowData, script, project);
      }
    };
    window.openRequestWorkbench = (project, script) => {
      this.openRequestWorkbenchScript(script, project);
    };
    window.openFlowFromHar = (project, script) => {
      this.openFlowFromHar(project, script);
    };
    window.openRecordingWizard = (project, script = null) => {
      this.openRecordingWizard(project, script);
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

    window.openWorkspaceManifestInEditor = async (project) => {
      const proj = project || this.activeProject;
      if (!proj) return;
      const token = localStorage.getItem('luprunner_token');
      try {
        const res = await fetch(`/api/v1/projects/${proj.id}/workspace/manifest`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || 'workspace.json konnte nicht geladen werden.');
        }
        const data = await res.json();
        let formatted = data.content || '';
        try {
          formatted = JSON.stringify(JSON.parse(formatted), null, 2);
        } catch (_) {}
        this.openExplorerView();
        if (this.tabBar) {
          this.tabBar.openManifestTab(formatted);
        }
      } catch (err) {
        console.error('Fehler beim Öffnen von workspace.json:', err);
        if (window.luprunnerNotify) {
          window.luprunnerNotify(err.message, 'error', 4000);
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

    // 11a. Native Menübar (nur Desktop-App): Befehls-IDs auf bestehende Handler routen.
    if (window.luprunnerMenu?.onAction) {
      window.luprunnerMenu.onAction((actionId) => this.handleMenuAction(actionId));
    }

    // Startzeile persistieren (-> <log_root>/frontend/ui.log), ohne Header-Toast.
    logService.info('Frontend initialisiert.', 'Desktop', null, false);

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
}

Object.assign(App.prototype, appLifecycleMixin, appHarMixin, appViewRoutingMixin, appGitSearchMixin);

// Start der Anwendung sobald DOM geladen ist
document.addEventListener('DOMContentLoaded', () => {
  new App();
});
