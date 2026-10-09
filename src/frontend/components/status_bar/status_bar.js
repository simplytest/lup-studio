import { themeService } from '../../services/theme_service.js';

export class StatusBar {
  constructor(onOpenAgentsView) {
    this.onOpenAgentsView = onOpenAgentsView;
    this.branch = 'main';
    this.changesCount = 0;
    this.projectName = '';
    this.projectIcon = '';
    this.activeFileName = '';
    this.engineType = 'k6';
    this.agents = {
      ready: 4,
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

    this.container.innerHTML = `
      <footer class="h-6 bg-[#101014] border-t border-[#27272a] px-2.5 flex items-center justify-between text-[11px] text-slate-400 select-none shrink-0 font-mono z-30">
        <!-- LINKE SEITE: LUPRUNNER VERSION, GIT, PROJEKT & DATEI -->
        <div class="flex items-center space-x-2.5 overflow-hidden">
          <!-- 1. Luprunner Logo & Version -->
          <div class="flex items-center space-x-1.5 text-slate-300 font-sans cursor-default shrink-0" title="luprunner Studio v2.0 Clean Architecture">
            <div class="w-3.5 h-3.5 rounded-full bg-indigo-500 flex items-center justify-center text-[9px] font-bold text-white shadow-sm">L</div>
            <span class="font-bold tracking-wider text-slate-200">luprunner</span>
            <span class="text-[10px] text-slate-500 font-mono">v2.0</span>
          </div>

          <span class="text-slate-700 shrink-0">|</span>

          <!-- 2. Git Branch & Changes -->
          <button class="btn btn-ghost btn-sm shrink-0" title="Aktiver Git Branch">
            <i data-lucide="git-branch" class="w-3 h-3 text-indigo-400"></i>
            <span class="font-semibold text-slate-300" id="status-git-branch">${this.branch}</span>
          </button>

          <button class="btn btn-ghost btn-sm shrink-0" title="Ungespeicherte / geänderte Dateien">
            <i data-lucide="git-commit" class="w-3 h-3 text-amber-400"></i>
            <span class="text-amber-400 font-semibold" id="status-git-changes">${this.changesCount}</span>
          </button>

          <span class="text-slate-700 shrink-0">|</span>

          <!-- 3. Aktives Projekt & Aktuelle Datei -->
          <div class="flex items-center space-x-1 text-slate-300 truncate" id="status-project-file">
            <span class="text-slate-300 font-medium truncate" id="status-active-project">
              ${this.projectIcon ? this.projectIcon + ' ' : ''}${this.projectName || 'Kein Projekt'}
            </span>
            ${this.activeFileName ? `
              <span class="text-slate-600">/</span>
              <span class="text-indigo-400 font-semibold truncate flex items-center space-x-1" id="status-active-file">
                <i data-lucide="file-code" class="w-3 h-3 text-indigo-400 shrink-0"></i>
                <span class="truncate">${this.activeFileName}</span>
              </span>
            ` : ''}
          </div>
        </div>

        <!-- RECHTE SEITE: CLUSTER AGENTEN STATUS, ENGINE, UTF-8 & UHRZEIT -->
        <div class="flex items-center space-x-2.5 text-slate-400 shrink-0">
          <!-- 1. Cluster Agenten Status (Rot / Gelb / Grün / Grau) -->
          <button id="btn-status-cluster-agents" class="btn btn-ghost btn-sm shrink-0" title="Lasttest-Cluster & Agenten-Status (Klicken für Detail-View)">
            <i data-lucide="server" class="w-3 h-3 text-slate-400"></i>
            <span class="text-slate-400 hidden sm:inline">Cluster:</span>
            <div class="flex items-center space-x-1.5 font-mono" id="status-agent-dots">
              <!-- Grün (Bereit) -->
              <span class="flex items-center space-x-0.5 text-emerald-400" title="${this.agents.ready} Agenten bereit">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                <span>${this.agents.ready}</span>
              </span>
              <!-- Gelb (Ausgelastet) -->
              <span class="flex items-center space-x-0.5 text-amber-400" title="${this.agents.busy} Agenten aktiv">
                <span class="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block"></span>
                <span>${this.agents.busy}</span>
              </span>
              <!-- Rot (Offline / Fehler) -->
              <span class="flex items-center space-x-0.5 text-rose-400" title="${this.agents.offline} Agenten offline">
                <span class="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block"></span>
                <span>${this.agents.offline}</span>
              </span>
              <!-- Grau (Standby / Idle) -->
              <span class="flex items-center space-x-0.5 text-slate-500" title="${this.agents.standby} Agenten Standby">
                <span class="w-1.5 h-1.5 rounded-full bg-slate-500 inline-block"></span>
                <span>${this.agents.standby}</span>
              </span>
            </div>
          </button>

          <span class="text-slate-700">|</span>

          <!-- 2. Engine -->
          <span class="hover:text-slate-200 cursor-default uppercase font-mono text-[10px]" id="status-engine">${this.engineType}</span>

          <span class="text-slate-700">|</span>

          <!-- 3. Codierung -->
          <span class="hover:text-slate-200 cursor-default">UTF-8</span>

          <span class="text-slate-700">|</span>

          <!-- 4. Design-Umschalter (Hell / Dunkel) -->
          <button id="btn-status-theme-toggle" class="btn btn-ghost btn-sm shrink-0" title="Design wechseln (Hell / Dunkel)">
            <i data-lucide="${themeService.getTheme() === 'dark' ? 'sun' : 'moon'}" class="w-3 h-3 ${themeService.getTheme() === 'dark' ? 'text-amber-400' : 'text-indigo-500'}"></i>
            <span class="font-sans hidden sm:inline">${themeService.getTheme() === 'dark' ? 'Hell' : 'Dunkel'}</span>
          </button>

          <span class="text-slate-700">|</span>

          <!-- 5. Live Datum & Uhrzeit -->
          <div class="flex items-center space-x-1 text-slate-300">
            <i data-lucide="clock" class="w-3 h-3 text-slate-500"></i>
            <span id="status-live-datetime">--.--.----, --:--:--</span>
          </div>
        </div>
      </footer>
    `;

    this.startClock();
    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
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
