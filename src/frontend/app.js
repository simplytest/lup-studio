import { ActivityBar } from './components/activity_bar/activity_bar.js';
import { Explorer } from './components/explorer/explorer.js';
import { TabBar } from './components/editor/tab_bar.js';
import { Editor } from './components/editor/editor.js';
import { OutputPanel } from './components/output_panel/output_panel.js';
import { StatusBar } from './components/status_bar/status_bar.js';
import { AuthModal } from './components/auth/auth_modal.js';
import { themeService } from './services/theme_service.js';

class App {
  constructor() {
    this.activityBarContainer = document.getElementById('activity-bar-mount');
    this.sidebarContainer = document.getElementById('sidebar-mount');
    this.tabBarContainer = document.getElementById('tab-bar-mount');
    this.editorContainer = document.getElementById('editor-mount');
    this.outputPanelContainer = document.getElementById('output-panel-mount');
    this.statusBarContainer = document.getElementById('status-bar-mount');

    this.activeScript = null;
    this.activeProject = null;

    this.init();
  }

  async init() {
    // 1. Auth initialisieren
    this.authModal = new AuthModal((user) => {
      this.handleAuthChange(user);
    });

    // 2. Status Bar ganz unten initialisieren (vor allen anderen UI-Komponenten)
    this.statusBar = new StatusBar(() => this.handleOpenAgentsView());
    this.statusBar.render(this.statusBarContainer);

    // 3. Activity Bar initialisieren
    this.activityBar = new ActivityBar(
      (viewId, toggle) => this.handleViewChange(viewId, toggle),
      (anchorEl) => this.handleProfileClick(anchorEl)
    );
    this.activityBar.render(this.activityBarContainer);

    // 4. Explorer initialisieren
    this.explorer = new Explorer(
      (script, project) => this.handleScriptSelect(script, project),
      () => this.handleSave(),
      (project) => this.handleProjectChange(project)
    );
    this.explorer.render(this.sidebarContainer);

    // 5. Tab Bar initialisieren
    this.tabBar = new TabBar(
      (tab) => this.handleTabChange(tab),
      (action, tab) => this.handleDebugAction(action, tab)
    );
    this.tabBar.render(this.tabBarContainer);

    // 6. Monaco Editor initialisieren
    this.editor = new Editor(
      (newCode) => this.handleEditorContentChanged(newCode),
      () => this.handleSave()
    );
    this.editor.render(this.editorContainer);

    // 7. Output Panel initialisieren
    this.outputPanel = new OutputPanel();
    this.outputPanel.render(this.outputPanelContainer);

    console.log('🚀 luprunner VS-Code Frontend erfolgreich initialisiert.');

    // 8. Session prüfen
    await this.authModal.checkSession();
    if (this.authModal.currentUser) {
      this.activityBar.updateUser(this.authModal.currentUser);
      this.explorer.setCurrentUser(this.authModal.currentUser);
      await this.explorer.loadProjects();
    } else {
      this.authModal.open('login');
    }
  }

  handleOpenAgentsView() {
    console.log('Öffne Agenten & Cluster View...');
    this.activityBar.setActive('agents');
    // Öffne das Terminal und gib Cluster-Status aus
    const panel = document.getElementById('output-terminal');
    if (panel && panel.classList.contains('hidden')) {
      panel.classList.remove('hidden');
    }
    const logFn = window.outputTerminalAddLog || console.log;
    logFn('--- Lasttest-Cluster Agenten Status (4x Agenten aktiv) ---');
    logFn('[Agent 1] 10.0.1.11 - Bereit (CPU: 2%, RAM: 18%)');
    logFn('[Agent 2] 10.0.1.12 - Bereit (CPU: 1%, RAM: 19%)');
    logFn('[Agent 3] 10.0.1.13 - Bereit (CPU: 3%, RAM: 21%)');
    logFn('[Agent 4] 10.0.1.14 - Bereit (CPU: 2%, RAM: 17%)');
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
    this.activityBar.updateUser(user);
    this.explorer.setCurrentUser(user);
    if (user) {
      console.log(`👤 Angemeldet als ${user.name} (${user.email})`);
      await this.explorer.loadProjects();
    } else {
      console.log('👤 Benutzer abgemeldet.');
      this.explorer.projects = [];
      this.explorer.activeProject = null;
      this.explorer.render();
      this.tabBar.tabs = [];
      this.tabBar.render();
      this.editor.setContent('// Bitte anmelden um Skripte zu bearbeiten', 'info.js');
      if (this.statusBar) {
        this.statusBar.setProject(null);
        this.statusBar.setActiveFile('');
      }
    }
  }

  handleProjectChange(project) {
    this.activeProject = project;
    if (this.statusBar) this.statusBar.setProject(project);
    if (this.outputPanel) this.outputPanel.setActiveProject(project);
  }

  handleScriptSelect(script, project) {
    this.activeScript = script;
    this.activeProject = project;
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

  handleTabChange(tab) {
    if (!tab) {
      this.activeScript = null;
      if (this.statusBar) this.statusBar.setActiveFile('');
      this.editor.setContent('// Kein Skript geöffnet', 'readme.txt');
      return;
    }
    this.activeScript = tab.script;
    if (this.statusBar) this.statusBar.setActiveFile(tab.name);
    if (this.outputPanel) {
      this.outputPanel.setActiveScript(tab.script);
    }
    this.editor.setContent(tab.content, tab.name);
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
        console.log(`💾 Skript ${tab.name} erfolgreich gespeichert (v${updated.version}).`);
      }
    } catch (e) {
      console.error('Fehler beim Speichern:', e);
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
        } else {
          logFn(`[1-VU Run] Kein aktives Skript ausgewählt.`);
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
        logFn(`[Debug Stop] Testlauf abgebrochen durch Benutzer.`);
        break;
    }
  }

  handleViewChange(viewId, toggle) {
    if (toggle) {
      this.sidebarContainer.classList.toggle('hidden');
    } else {
      this.sidebarContainer.classList.remove('hidden');
    }
  }
}

// Start der Anwendung sobald DOM geladen ist
document.addEventListener('DOMContentLoaded', () => {
  new App();
});
