/**
 * Tab-Bar Komponente (Multi-Tab Verwaltung wie in VS Code)
 */

export class TabBar {
  constructor(onTabChange, onSaveRequest, onRunRequest) {
    this.onTabChange = onTabChange;
    this.onSaveRequest = onSaveRequest;
    this.onRunRequest = onRunRequest;
    this.tabs = [];
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    this.container.innerHTML = `
      <div class="h-9 bg-[#141418] border-b border-[#27272a] flex items-center justify-between select-none overflow-x-auto shrink-0">
        <!-- Tabs Liste -->
        <div class="flex items-center h-full overflow-x-auto no-scrollbar">
          ${this.tabs.map(tab => `
            <div class="editor-tab ${tab.active ? 'active' : ''} group flex items-center px-3 py-2 border-r border-[#27272a] cursor-pointer text-xs ${tab.active ? 'bg-[#18181b] text-indigo-300 font-semibold border-t-2 border-t-indigo-500' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'}" 
                 data-tab-id="${tab.id}">
              <i data-lucide="${tab.name.endsWith('.jmx') ? 'file-type-xml' : 'file-code'}" class="w-3.5 h-3.5 mr-1.5 ${tab.active ? 'text-indigo-400' : 'text-slate-500'}"></i>
              <span class="font-mono text-xs truncate max-w-[120px]">${tab.name}</span>
              ${tab.isDirty ? '<span class="w-2 h-2 rounded-full bg-amber-400 ml-1.5" title="Ungespeicherte Änderungen"></span>' : ''}
              <button class="btn-close-tab ml-2 p-0.5 rounded hover:bg-slate-700/60 text-slate-500 hover:text-white" data-tab-id="${tab.id}" title="Tab schließen">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            </div>
          `).join('')}
        </div>

        <!-- Rechte Editor Aktionen (Run & Save) -->
        <div class="flex items-center space-x-2 px-3 shrink-0">
          <button id="btn-save-script" class="flex items-center space-x-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-xs transition border border-slate-700 shadow-sm" title="Skript speichern (Cmd+S)">
            <i data-lucide="save" class="w-3.5 h-3.5 text-indigo-400"></i>
            <span>Speichern</span>
          </button>
          <button id="btn-run-1vu" class="flex items-center space-x-1 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold shadow transition" title="1-VU Probelauf im Terminal starten">
            <i data-lucide="play" class="w-3 h-3 fill-current"></i>
            <span>1-VU Test</span>
          </button>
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

    const saveBtn = this.container.querySelector('#btn-save-script');
    if (saveBtn) {
      saveBtn.onclick = () => {
        const active = this.getActiveTab();
        if (active && this.onSaveRequest) this.onSaveRequest(active);
      };
    }

    const runBtn = this.container.querySelector('#btn-run-1vu');
    if (runBtn) {
      runBtn.onclick = () => {
        const active = this.getActiveTab();
        if (active && this.onRunRequest) this.onRunRequest(active);
      };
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
      tab.script = script; // Aktualisiere Objektreferenz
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
