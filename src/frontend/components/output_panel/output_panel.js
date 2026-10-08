/**
 * Output / Terminal Panel (VS Code Style)
 * Mit größenverstellbarem Splitter, interaktivem Workspace-Terminal,
 * Multi-Terminal-Tabs (+) und schließbaren Fenstern (x).
 */

export class OutputPanel {
  constructor() {
    this.isCollapsed = false;
    this.height = parseInt(localStorage.getItem('luprunner_panel_height') || '200', 10);
    this.activeTab = '1vu'; // '1vu', 'git', 'telemetry' oder 'term-X'
    this.activeProject = null;
    this.terminalCounter = 1;
    this.terminals = [
      {
        id: 'term-1',
        name: 'Terminal 1',
        cwd: '',
        logs: [],
        cmdHistory: [],
        historyIdx: -1
      }
    ];

    // Globale Log-Funktion für Systemmeldungen bereitstellen
    window.outputTerminalAddLog = (msg) => this.addSystemLog(msg);
  }

  setActiveProject(project) {
    this.activeProject = project;
    const initialCwd = project?.config_json?.local_disk_path || '';
    this.terminals.forEach(t => {
      if (!t.cwd && initialCwd) t.cwd = initialCwd;
    });
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    this.container.innerHTML = `
      <div id="bottom-panel-wrap" class="bg-[#111115] border-t border-[#27272a] flex flex-col select-none relative" style="height: ${this.isCollapsed ? '32px' : this.height + 'px'}">
        <!-- 1. SPLITTER (DRAG HANDLE ZUM VERGRÖSSERN) -->
        <div id="panel-splitter" class="h-1.5 w-full bg-transparent hover:bg-indigo-500/50 cursor-ns-resize shrink-0 absolute -top-1 left-0 z-30 transition-colors" title="Klicken und ziehen, um die Leiste zu vergrößern"></div>

        <!-- 2. PANEL HEADER & TABS -->
        <div class="h-8 px-2 bg-[#16161b] border-b border-[#27272a] flex items-center justify-between text-xs shrink-0 z-10 overflow-x-auto">
          <!-- Terminal Tabs Liste -->
          <div class="flex items-center space-x-1 overflow-x-auto no-scrollbar py-0.5">
            <!-- System-Tabs -->
            <button class="panel-tab-btn flex items-center space-x-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${this.activeTab === '1vu' ? 'bg-[#1e1e24] text-indigo-400 font-semibold' : 'text-slate-400 hover:text-slate-200'}" data-tab="1vu">
              <i data-lucide="play-circle" class="w-3.5 h-3.5"></i>
              <span>1-VU Output</span>
            </button>
            <button class="panel-tab-btn flex items-center space-x-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${this.activeTab === 'git' ? 'bg-[#1e1e24] text-indigo-400 font-semibold' : 'text-slate-400 hover:text-slate-200'}" data-tab="git">
              <i data-lucide="git-commit" class="w-3.5 h-3.5"></i>
              <span>Git</span>
            </button>
            <button class="panel-tab-btn flex items-center space-x-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${this.activeTab === 'telemetry' ? 'bg-[#1e1e24] text-indigo-400 font-semibold' : 'text-slate-400 hover:text-slate-200'}" data-tab="telemetry">
              <i data-lucide="activity" class="w-3.5 h-3.5"></i>
              <span>Cluster</span>
            </button>

            <!-- Trenner zu Terminals -->
            <div class="h-3 w-[1px] bg-[#27272a] mx-1"></div>

            <!-- Interaktive Workspace-Terminal-Tabs -->
            ${this.terminals.map(term => `
              <div class="panel-tab-btn flex items-center space-x-1 px-2.5 py-1 rounded text-[11px] font-mono transition cursor-pointer group ${this.activeTab === term.id ? 'bg-[#1e1e24] text-emerald-400 font-semibold border-b-2 border-emerald-500' : 'text-slate-400 hover:text-slate-200'}" data-tab="${term.id}">
                <i data-lucide="terminal" class="w-3 h-3 text-emerald-500"></i>
                <span>${term.name}</span>
                <button class="btn-close-term p-0.5 rounded hover:bg-rose-950/60 hover:text-rose-400 text-slate-500 transition ml-1" data-term-id="${term.id}" title="Terminal schließen">
                  <i data-lucide="x" class="w-2.5 h-2.5"></i>
                </button>
              </div>
            `).join('')}
          </div>

          <!-- Rechte Aktionen (Clear, Plus für weiteres Terminal, Collapse, Close) -->
          <div class="flex items-center space-x-1 text-slate-400 shrink-0 ml-2">
            <!-- 1. CLEAR (Mülleimer) -->
            <button id="btn-clear-terminal" class="p-1 hover:text-slate-200 rounded hover:bg-slate-800 transition" title="Konsole leeren">
              <i data-lucide="trash" class="w-3.5 h-3.5"></i>
            </button>
            <!-- 2. PLUS (WEITERES TERMINAL FENSTER ÖFFNEN) -->
            <button id="btn-add-terminal" class="p-1 hover:text-emerald-400 rounded hover:bg-slate-800 transition" title="Neues Workspace-Terminal öffnen (+)">
              <i data-lucide="plus" class="w-3.5 h-3.5 text-emerald-400"></i>
            </button>
            <div class="h-3 w-[1px] bg-[#27272a] mx-0.5"></div>
            <!-- 3. MINIMIEREN / AUFKLAPPEN -->
            <button id="btn-toggle-panel" class="p-1 hover:text-slate-200 rounded hover:bg-slate-800 transition" title="${this.isCollapsed ? 'Panel aufklappen' : 'Panel ausblenden'}">
              <i data-lucide="${this.isCollapsed ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
            </button>
            <!-- 4. SCHLIESSEN -->
            <button id="btn-close-panel" class="p-1 hover:text-slate-200 rounded hover:bg-slate-800 transition" title="Panel schließen">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <!-- 3. PANEL CONTENT BODY -->
        <div id="panel-content-body" class="flex-1 overflow-hidden flex flex-col bg-[#0e0e12] select-text font-mono text-[11px] ${this.isCollapsed ? 'hidden' : ''}">
          ${this.renderBodyContent()}
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  renderBodyContent() {
    if (this.activeTab.startsWith('term-')) {
      const term = this.terminals.find(t => t.id === this.activeTab);
      const cwdDisplay = term?.cwd ? term.cwd.split('/').slice(-2).join('/') : 'workspace';
      return `
        <div id="terminal-scroll-area" class="flex-1 overflow-y-auto p-3 font-mono text-[11px] space-y-1 select-text cursor-text">
          <div class="text-slate-500">// luprunner Workspace Terminal (${term?.cwd || 'Aktiv'})</div>
          <div class="text-slate-500 text-[10px] mb-1.5">// Interaktive Konsole. Befehle ausführen mit Enter (z. B. ls -la, git status, pwd):</div>
          ${(term?.logs || []).map(l => `
            <div class="${l.type === 'cmd' ? 'text-indigo-400 font-semibold' : l.type === 'err' ? 'text-rose-400' : 'text-slate-300'} whitespace-pre-wrap">${this.escape(l.text)}</div>
          `).join('')}

          <!-- AKTIVER PROMPT DIREKT IM TERMINAL BUFFER (WIE IN VS CODE / MACOS TERMINAL) -->
          <div class="flex items-center space-x-2 pt-1" id="terminal-active-line">
            <span class="text-emerald-400 font-bold select-none shrink-0">${cwdDisplay} $</span>
            <input type="text" id="term-cmd-input" autofocus autocomplete="off" spellcheck="false" class="flex-1 bg-transparent border-none outline-none text-slate-100 font-mono text-[11px] p-0 focus:ring-0 focus:outline-none" placeholder="Befehl eingeben...">
          </div>
        </div>
      `;
    }

    // Standard 1-VU, Git oder Cluster Output
    return `
      <div id="terminal-scroll-area" class="flex-1 overflow-y-auto p-3 space-y-0.5 text-slate-300 font-mono text-[11px]">
        <div class="text-slate-500">// luprunner Sandbox initialisiert...</div>
        <div class="text-indigo-400 font-bold">[SYSTEM] ⚡ Initialisiere isolierten Runner...</div>
        <div class="text-emerald-400">✓ Step 01 OK - GET /get?session=test (Status: 200, 114ms)</div>
        <div class="text-emerald-400 font-bold">[SYSTEM] ✅ Probelauf erfolgreich abgeschlossen.</div>
      </div>
    `;
  }

  bindEvents() {
    // 1. Splitter Drag Handling
    const splitter = this.container.querySelector('#panel-splitter');
    if (splitter) {
      let isDragging = false;
      let startY = 0;
      let startHeight = this.height;

      const onMouseMove = (e) => {
        if (!isDragging) return;
        const delta = startY - e.clientY;
        const newH = Math.max(90, Math.min(window.innerHeight - 150, startHeight + delta));
        this.height = newH;
        const wrap = this.container.querySelector('#bottom-panel-wrap');
        if (wrap && !this.isCollapsed) wrap.style.height = `${newH}px`;
      };

      const onMouseUp = () => {
        if (isDragging) {
          isDragging = false;
          localStorage.setItem('luprunner_panel_height', this.height.toString());
          document.body.style.cursor = '';
        }
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };

      splitter.addEventListener('mousedown', (e) => {
        isDragging = true;
        startY = e.clientY;
        startHeight = this.height;
        document.body.style.cursor = 'ns-resize';
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        e.preventDefault();
      });
    }

    // 2. Tab Navigation
    this.container.querySelectorAll('.panel-tab-btn[data-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        if (e.target.closest('.btn-close-term')) return;
        this.activeTab = btn.getAttribute('data-tab');
        this.render(this.container);
      });
    });

    // 3. Plus: Neues Terminal öffnen
    const addBtn = this.container.querySelector('#btn-add-terminal');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        this.terminalCounter++;
        const newId = `term-${this.terminalCounter}`;
        this.terminals.push({
          id: newId,
          name: `Terminal ${this.terminalCounter}`,
          cwd: this.activeProject?.config_json?.local_disk_path || '',
          logs: [],
          cmdHistory: [],
          historyIdx: -1
        });
        this.activeTab = newId;
        this.render(this.container);
      });
    }

    // 4. Terminal Tab schließen (x)
    this.container.querySelectorAll('.btn-close-term').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const termId = btn.getAttribute('data-term-id');
        this.terminals = this.terminals.filter(t => t.id !== termId);
        if (this.activeTab === termId) {
          this.activeTab = this.terminals.length > 0 ? this.terminals[this.terminals.length - 1].id : '1vu';
        }
        this.render(this.container);
      });
    });

    // 5. Terminal Input Handler & Klick-zum-Fokussieren
    const scrollArea = this.container.querySelector('#terminal-scroll-area');
    const input = this.container.querySelector('#term-cmd-input');
    if (scrollArea && input) {
      scrollArea.addEventListener('click', () => {
        if (!window.getSelection().toString()) {
          input.focus();
        }
      });
      setTimeout(() => {
        input.focus();
        scrollArea.scrollTop = scrollArea.scrollHeight;
      }, 40);
    }

    if (input) {
      input.addEventListener('keydown', async (e) => {
        const term = this.terminals.find(t => t.id === this.activeTab);
        if (!term) return;

        if (e.key === 'Enter') {
          const cmd = input.value.trim();
          input.value = '';
          if (!cmd) return;

          term.cmdHistory.push(cmd);
          term.historyIdx = term.cmdHistory.length;
          term.logs.push({ type: 'cmd', text: `$ ${cmd}` });
          this.render(this.container);

          await this.executeCommand(cmd, term);
        } else if (e.key === 'ArrowUp') {
          if (term.cmdHistory.length > 0 && term.historyIdx > 0) {
            term.historyIdx--;
            input.value = term.cmdHistory[term.historyIdx];
          }
        } else if (e.key === 'ArrowDown') {
          if (term.historyIdx < term.cmdHistory.length - 1) {
            term.historyIdx++;
            input.value = term.cmdHistory[term.historyIdx];
          } else {
            term.historyIdx = term.cmdHistory.length;
            input.value = '';
          }
        }
      });
    }

    // 6. Clear Konsole
    const clearBtn = this.container.querySelector('#btn-clear-terminal');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        const term = this.terminals.find(t => t.id === this.activeTab);
        if (term) term.logs = [];
        this.render(this.container);
      });
    }

    // 7. Toggle & Close Panel
    const toggleBtn = this.container.querySelector('#btn-toggle-panel');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        this.isCollapsed = !this.isCollapsed;
        this.render(this.container);
      });
    }

    const closeBtn = this.container.querySelector('#btn-close-panel');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.isCollapsed = true;
        this.render(this.container);
      });
    }
  }

  async executeCommand(cmd, term) {
    if (cmd === 'clear') {
      term.logs = [];
      this.render(this.container);
      return;
    }

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch('/api/v1/terminal/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          command: cmd,
          cwd: term.cwd || null,
          project_id: this.activeProject?.id || null
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.cwd) term.cwd = data.cwd;
        if (data.stdout) term.logs.push({ type: 'out', text: data.stdout.trimEnd() });
        if (data.stderr) term.logs.push({ type: 'err', text: data.stderr.trimEnd() });
      } else {
        const err = await res.json();
        term.logs.push({ type: 'err', text: err.detail || 'Fehler beim Ausführen.' });
      }
    } catch (e) {
      term.logs.push({ type: 'err', text: `Verbindungsfehler: ${e.message}` });
    }

    this.render(this.container);
    // Auto-scroll nach unten
    setTimeout(() => {
      const area = this.container.querySelector('#terminal-scroll-area');
      if (area) area.scrollTop = area.scrollHeight;
    }, 20);
  }

  addSystemLog(text) {
    if (this.isCollapsed) {
      this.isCollapsed = false;
      this.render(this.container);
    }
  }

  escape(str) {
    return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}
