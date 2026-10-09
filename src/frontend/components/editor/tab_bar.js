/**
 * Tab-Bar Komponente (Multi-Tab Verwaltung wie in VS Code)
 * Mit VS Code Debug/Execution Leiste (Run, Pause, Step Over, Stop)
 */

export class TabBar {
  constructor(onTabChange, onDebugAction, onOpenHarStudio) {
    this.onTabChange = onTabChange;
    this.onDebugAction = onDebugAction;
    this.onOpenHarStudio = onOpenHarStudio;
    this.tabs = [];
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    const activeTab = this.getActiveTab();
    const hasActiveTab = !!activeTab;
    const isHarTab = activeTab?.type === 'har_studio';
    const hasHar = hasActiveTab && (isHarTab || activeTab?.script?.raw_har_content || activeTab?.script?.has_companion || (activeTab?.script?.companion_files && activeTab.script.companion_files.length > 0));

    this.container.innerHTML = `
      <div class="h-9 bg-[#141418] border-b border-[#27272a] flex items-center justify-between select-none overflow-x-auto shrink-0">
        <!-- Tabs Liste -->
        <div class="flex items-center h-full overflow-x-auto no-scrollbar">
          ${this.tabs.map(tab => `
            <div class="tab editor-tab ${tab.active ? 'is-active' : ''} group" 
                 data-tab-id="${tab.id}">
              <i data-lucide="${tab.type === 'har_studio' ? 'sliders' : (tab.name.endsWith('.jmx') ? 'file-type-xml' : 'file-code')}" class="w-3.5 h-3.5 mr-1.5 ${tab.active ? 'text-indigo-400' : 'text-slate-500'}"></i>
              <span class="font-mono text-xs truncate max-w-[130px]">${tab.name}</span>
              ${tab.isDirty ? '<span class="w-2 h-2 rounded-full bg-amber-400 ml-1.5" title="Ungespeicherte Änderungen"></span>' : ''}
              <button class="btn btn-icon btn-close-tab ml-2 p-0.5" data-tab-id="${tab.id}" title="Tab schließen">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            </div>
          `).join('')}
        </div>

        <!-- Rechte VS Code Debug / Execution Toolbar -->
        <div class="flex items-center space-x-2 px-3 shrink-0 ${hasActiveTab ? '' : 'opacity-25 pointer-events-none'}" id="debug-toolbar">
          <div class="flex items-center space-x-0.5 panel px-1 py-0.5 shadow-sm">
            <span class="text-slate-400 p-0.5 cursor-grab opacity-50 flex items-center" title="Debug Toolbar">
              <i data-lucide="grip-vertical" class="w-3.5 h-3.5"></i>
            </span>
            <!-- RUN (GRÜN) -->
            <button id="btn-debug-run" class="btn btn-icon btn-debug-run" title="Ausführen / 1-VU Probelauf (F5)">
              <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
            </button>
            <!-- PAUSE (GELB / AMBER) -->
            <button id="btn-debug-pause" class="btn btn-icon btn-debug-pause" title="Pausieren (F6)">
              <i data-lucide="pause" class="w-3.5 h-3.5 fill-current"></i>
            </button>
            <!-- STEP OVER (BLAU / SKY) -->
            <button id="btn-debug-step" class="btn btn-icon btn-debug-step" title="Einzelschritt (Step Over / F10)">
              <i data-lucide="step-forward" class="w-3.5 h-3.5"></i>
            </button>
            <!-- STOP (ROT) -->
            <button id="btn-debug-stop" class="btn btn-icon btn-debug-stop" title="Stoppen / Abbrechen (Shift+F5)">
              <i data-lucide="square" class="w-3.5 h-3.5 fill-current"></i>
            </button>
          </div>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  bindEvents() {
    this.container.querySelectorAll('.editor-tab').forEach(tabEl => {
      tabEl.addEventListener('click', (e) => {
        if (e.target.closest('.btn-close-tab')) return;
        const tabId = tabEl.getAttribute('data-tab-id');
        this.setActive(tabId);
      });
    });

    this.container.querySelectorAll('.btn-close-tab').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tabId = btn.getAttribute('data-tab-id');
        this.closeTab(tabId);
      });
    });

    // Debug Action Buttons
    const setupDebugBtn = (id, type) => {
      const btn = this.container.querySelector(id);
      if (btn) {
        btn.onclick = () => {
          const active = this.getActiveTab();
          if (this.onDebugAction) {
            this.onDebugAction(type, active);
          }
        };
      }
    };

    setupDebugBtn('#btn-debug-run', 'run');
    setupDebugBtn('#btn-debug-pause', 'pause');
    setupDebugBtn('#btn-debug-step', 'step');
    setupDebugBtn('#btn-debug-stop', 'stop');

    // Globale Tastenkombinationen (F5 = Run, Shift+F5 = Stop)
    if (!this._hasBoundShortcuts) {
      this._hasBoundShortcuts = true;
      window.addEventListener('keydown', (e) => {
        if (e.key === 'F5') {
          e.preventDefault();
          const active = this.getActiveTab();
          if (e.shiftKey) {
            if (this.onDebugAction) this.onDebugAction('stop', active);
          } else {
            if (this.onDebugAction) this.onDebugAction('run', active);
          }
        }
      });
    }
  }

  openTab(script) {
    let tab = this.tabs.find(t => t.id === script.id);
    if (!tab) {
      tab = {
        id: script.id,
        name: script.name,
        script: script,
        content: script.content,
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.script = script;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openHarStudioTab(script) {
    const tabId = `har_studio_${script.id}`;
    let tab = this.tabs.find(t => t.id === tabId);
    if (!tab) {
      tab = {
        id: tabId,
        name: `HAR: ${script.name}`,
        script: script,
        type: 'har_studio',
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.script = script;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  closeTab(tabId) {
    const idx = this.tabs.findIndex(t => t.id === tabId);
    if (idx === -1) return;

    const wasActive = this.tabs[idx].active;
    this.tabs.splice(idx, 1);

    if (wasActive && this.tabs.length > 0) {
      const nextTab = this.tabs[Math.max(0, idx - 1)];
      nextTab.active = true;
      this.render();
      if (this.onTabChange) this.onTabChange(nextTab);
    } else {
      this.render();
      if (this.tabs.length === 0 && this.onTabChange) {
        this.onTabChange(null);
      }
    }
  }

  setActive(tabId) {
    this.tabs.forEach(t => t.active = (t.id === tabId));
    this.render();
    const active = this.getActiveTab();
    if (active && this.onTabChange) this.onTabChange(active);
  }

  getActiveTab() {
    return this.tabs.find(t => t.active) || null;
  }

  markDirty(tabId, isDirty) {
    const tab = this.tabs.find(t => t.id === tabId);
    if (tab && tab.isDirty !== isDirty) {
      tab.isDirty = isDirty;
      this.render();
    }
  }
}
