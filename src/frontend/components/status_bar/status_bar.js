import { APP_CONFIG } from '../../config.js';
import { themeService } from '../../services/theme_service.js';
import { renderStatusBarTemplate } from './status_bar.template.js';

export class StatusBar {
  constructor(onOpenAgentsView) {
    this.onOpenAgentsView = onOpenAgentsView;
    this.branch = 'main';
    this.changesCount = 0;
    this.version = APP_CONFIG.version || '';
    this.buildDate = APP_CONFIG.buildDate || '';
    this.versionRequested = false;
    this.projectName = '';
    this.projectIcon = '';
    this.activeFileName = '';
    this.engineType = 'k6';
    this.agents = {
      ready: 0,
      busy: 0,
      offline: 0,
      standby: 0
    };
    this.timer = null;

    window.addEventListener('theme-changed', () => {
      this.render();
    });
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    this.container.innerHTML = renderStatusBarTemplate({
      branch: this.branch,
      changesCount: this.changesCount,
      projectName: this.projectName,
      projectIcon: this.projectIcon,
      activeFileName: this.activeFileName,
      engineType: this.engineType,
      agents: this.agents,
      version: this.version,
      buildDate: this.buildDate,
      theme: themeService.getTheme()
    });

    this.startClock();
    if (!this.version && !this.versionRequested) {
      this.versionRequested = true;
      this.loadVersion();
    }
    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  /** Lädt die laufende Version aus dem Backend nach (Web-Fall ohne Injektion). */
  async loadVersion() {
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/api/v1/system/frontend-version`);
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.version) {
        this.version = data.version;
        this.buildDate = data.buildDate || this.buildDate;
        this.render();
      }
    } catch (_) {
      /* Version bleibt im Fallback */
    }
  }

  bindEvents() {
    const agentsBtn = this.container.querySelector('#btn-status-cluster-agents');
    if (agentsBtn) {
      agentsBtn.onclick = () => {
        if (this.onOpenAgentsView) this.onOpenAgentsView();
      };
    }

    const themeBtn = this.container.querySelector('#btn-status-theme-toggle');
    if (themeBtn) {
      themeBtn.onclick = () => {
        themeService.toggleTheme();
      };
    }
  }

  startClock() {
    const updateTime = () => {
      const el = document.getElementById('status-live-datetime');
      if (!el) return;
      const now = new Date();
      el.textContent = now.toLocaleString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    };

    updateTime();
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(updateTime, 1000);
  }

  setProject(project) {
    if (project) {
      this.projectName = project.name;
      this.projectIcon = project.config_json?.icon || (project.engine_type === 'k6' ? '⚡' : '☕');
      this.engineType = project.engine_type || 'k6';
    } else {
      this.projectName = '';
      this.projectIcon = '';
      this.engineType = 'k6';
    }
    this.render();
  }

  setActiveFile(fileName) {
    this.activeFileName = fileName || '';
    this.render();
  }

  setGitStatus(branch, changesCount) {
    this.branch = branch;
    this.changesCount = changesCount;
    this.render();
  }

  setAgentStatus(statusObj = {}) {
    this.agents = { ...this.agents, ...statusObj };
    this.render();
  }
}
