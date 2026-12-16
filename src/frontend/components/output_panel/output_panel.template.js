/**
 * Pure HTML Template für das Output/Terminal-Panel (VS Code Look & Feel).
 * Strikte Trennung gemäß Clean-Code-Standard: reine Renderfunktion, keine DOM-Zugriffe.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderOutputPanelTemplate({
  isCollapsed = false,
  isMaximized = false,
  height = 240,
  activeTab = '1vu',
  is1VuRunning = false,
  vuCallsCount = 0,
  allSystemLogs = [],
  systemErrorCount = 0,
  terminals = [],
  bodyContent = ''
}) {
  const panelHeight = isCollapsed ? '32px' : (isMaximized ? 'calc(100vh - 100px)' : `${height}px`);

  return `
    <div id="bottom-panel-wrap" class="bg-[var(--bg-app)] border-t border-[var(--border-color)] flex flex-col select-none relative" style="height: ${panelHeight}">
      <!-- 1. SPLITTER (DRAG HANDLE ZUM VERGRÖSSERN) -->
      <div id="panel-splitter" class="h-1.5 w-full bg-transparent hover-tone-primary-bg-strong cursor-ns-resize shrink-0 absolute -top-1 left-0 z-30 transition-colors" title="Klicken und ziehen, um die Leiste zu vergrößern"></div>

      <!-- 2. PANEL HEADER & TABS -->
      <div class="h-8 px-2 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between text-xs shrink-0 z-10">
        <!-- Terminal Tabs Liste -->
        <div class="flex items-center space-x-1 overflow-x-auto no-scrollbar h-full">
          <!-- 1-VU Output Tab -->
          <button class="tab ${activeTab === '1vu' ? 'is-active' : ''}" data-tab="1vu">
            <i data-lucide="${is1VuRunning ? 'loader-2' : 'play-circle'}" class="w-3.5 h-3.5 ${is1VuRunning ? 'animate-spin tone-warning-fg' : ''}"></i>
            <span>1-VU Output</span>
            ${vuCallsCount > 0 ? `<span class="badge badge-indigo">${vuCallsCount}</span>` : ''}
          </button>

          <!-- Logs & Meldungen Tab -->
          <button class="tab ${activeTab === 'logs' ? 'is-active' : ''}" data-tab="logs" title="Systemmeldungen, Toaster-Events & Fehlerprotokoll">
            <i data-lucide="scroll-text" class="w-3.5 h-3.5 ${systemErrorCount > 0 ? 'tone-danger-fg' : 'tone-primary-fg'}"></i>
            <span>Logs</span>
            ${systemErrorCount > 0 ? `<span class="badge badge-rose text-[9px] py-0 px-1 font-mono">${systemErrorCount}</span>` : (allSystemLogs.length > 0 ? `<span class="badge badge-slate text-[9px] py-0 px-1 font-mono">${allSystemLogs.length}</span>` : '')}
          </button>

          <!-- Verlauf (Versionshistorie) Tab -->
          <button class="tab ${activeTab === 'git' ? 'is-active' : ''}" data-tab="git" title="Versionshistorie der Stände">
            <i data-lucide="history" class="w-3.5 h-3.5"></i>
            <span>Verlauf</span>
          </button>

          <!-- Läufe & Reports Tab -->
          <button class="tab ${activeTab === 'runs' ? 'is-active' : ''}" data-tab="runs" title="Testläufe und Reports mit Filterung">
            <i data-lucide="list-checks" class="w-3.5 h-3.5"></i>
            <span>Läufe</span>
          </button>

          <!-- Cluster Telemetry Tab -->
          <button class="tab ${activeTab === 'telemetry' ? 'is-active' : ''}" data-tab="telemetry">
            <i data-lucide="activity" class="w-3.5 h-3.5"></i>
            <span>Cluster</span>
          </button>

          <!-- Trenner zu Terminals -->
          <div class="h-3 w-[1px] bg-[var(--border-color)] mx-1"></div>

          <!-- Interaktive Workspace-Terminal-Tabs -->
          ${terminals.map(term => `
            <div class="tab ${activeTab === term.id ? 'is-active' : ''} group" data-tab="${escapeHtml(term.id)}">
              <i data-lucide="terminal" class="w-3 h-3 tone-success-fg"></i>
              <span>${escapeHtml(term.name)}</span>
              <button class="btn btn-icon btn-close-term p-0.5 hover-tone-danger-fg ml-1" data-term-id="${escapeHtml(term.id)}" title="Terminal schließen">
                <i data-lucide="x" class="w-2.5 h-2.5"></i>
              </button>
            </div>
          `).join('')}
        </div>

        <!-- Rechte Aktionen (Clear, Plus für weiteres Terminal, Collapse, Maximize, Close) -->
        <div class="flex items-center space-x-1 shrink-0 ml-2">
          <!-- CLEAR -->
          <button id="btn-clear-terminal" class="btn btn-icon" title="Ausgabe leeren">
            <i data-lucide="trash" class="w-3.5 h-3.5"></i>
          </button>
          <!-- PLUS (Neues Terminal) -->
          <button id="btn-add-terminal" class="btn btn-icon tone-success-fg" title="Neues Workspace-Terminal öffnen (+)">
            <i data-lucide="plus" class="w-3.5 h-3.5 tone-success-fg"></i>
          </button>
          <div class="h-3 w-[1px] bg-[var(--border-color)] mx-0.5"></div>
          <!-- MINIMIEREN / AUFKLAPPEN -->
          <button id="btn-toggle-panel" class="btn btn-icon" title="${isCollapsed ? 'Panel aufklappen' : 'Panel minimieren'}">
            <i data-lucide="${isCollapsed ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
          </button>
          <!-- MAXIMIEREN / WIEDERHERSTELLEN -->
          <button id="btn-maximize-panel" class="btn btn-icon" title="${isMaximized ? 'Panel verkleinern / wiederherstellen' : 'Panel maximieren'}">
            <i data-lucide="${isMaximized ? 'minimize-2' : 'maximize-2'}" class="w-3.5 h-3.5"></i>
          </button>
          <!-- SCHLIESSEN -->
          <button id="btn-close-panel" class="btn btn-icon" title="Panel schließen">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- 3. PANEL CONTENT BODY -->
      <div id="panel-content-body" class="flex-1 overflow-hidden flex flex-col bg-[var(--bg-app)] select-text font-mono text-[11px] ${isCollapsed ? 'hidden' : ''}">
        ${bodyContent}
      </div>
    </div>
  `;
}

export function renderTerminalTabTemplate({
  term,
  selectedAgent = null,
  targetMode = 'local', // 'local' oder 'agent'
  isExecuting = false
}) {
  const isAgent = targetMode === 'agent' && selectedAgent;
  const agentHost = selectedAgent ? (selectedAgent.hostname || (selectedAgent.capabilities_json || {}).physical_hostname || 'Agent') : 'Agent';
  const agentIp = selectedAgent ? (selectedAgent.physical_ip || selectedAgent.ip_address || selectedAgent.ip || (selectedAgent.capabilities_json || {}).ip || '127.0.0.1') : '';
  let effectiveCwd = term?.agentCwd;
  if (!effectiveCwd || effectiveCwd.startsWith('/Users/')) {
    effectiveCwd = (selectedAgent?.config || {}).root_folder || (selectedAgent?.config_json || {}).root_folder || '/app/workspace';
  }
  const cwdDisplay = isAgent 
    ? effectiveCwd
    : (term?.cwd ? term.cwd.split('/').slice(-2).join('/') : 'workspace');

  return `
    <div class="h-full flex flex-col font-mono text-[11px] select-none bg-[var(--bg-app)]">
      <!-- Target Switcher Toolbar (Lokal vs Agent) & Quick Commands -->
      <div class="px-3 py-1.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between flex-wrap gap-2 text-xs shrink-0 select-none">
        
        <!-- Target Mode Toggle Switcher -->
        <div class="flex items-center space-x-1.5">
          <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] mr-1">Ziel:</span>
          
          <button class="btn btn-xs ${!isAgent ? 'btn-primary' : 'btn-secondary'} btn-term-target-switch" data-target="local" title="Befehle lokal auf dem Entwicklungsrechner / Controller ausführen">
            <i data-lucide="laptop" class="w-3 h-3"></i>
            <span>Lokal (Host)</span>
          </button>

          ${selectedAgent ? `
            <button class="btn btn-xs ${isAgent ? 'tone-info-solid text-white' : 'btn-secondary tone-info-fg hover-tone-info-fg'} btn-term-target-switch" data-target="agent" title="Befehle direkt auf dem ausgewählten Last-Agenten ausführen">
              <span class="w-2 h-2 rounded-full ${selectedAgent.status === 'OFFLINE' ? 'tone-neutral-solid' : 'tone-success-bg-strong animate-pulse'} inline-block mr-1"></span>
              <i data-lucide="server" class="w-3 h-3 inline"></i>
              <span>Agent: ${escapeHtml(agentHost)}</span>
              <span class="text-[10px] opacity-75 font-mono ml-1">(${escapeHtml(agentIp)})</span>
            </button>
          ` : `
            <span class="text-[10px] text-[var(--text-muted)] italic px-1.5" title="Klicke im Cluster Monitor auf einen Agenten, um hier die Remote-CLI zu nutzen">
              (Kein Agent ausgewählt)
            </span>
          `}
        </div>

        <!-- Quick Commands (nur wenn Agent-Modus aktiv) -->
        ${isAgent ? `
          <div class="flex items-center space-x-1 overflow-x-auto no-scrollbar">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] mr-1">Schnell:</span>
            <button class="btn-quick-terminal-cmd px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-elevated)] hover-tone-info-solid tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition" data-cmd="ls -la">ls -la</button>
            <button class="btn-quick-terminal-cmd px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-elevated)] hover-tone-info-solid tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition" data-cmd="pwd">pwd</button>
            <button class="btn-quick-terminal-cmd px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-elevated)] hover-tone-info-solid tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition" data-cmd="mkdir -p test_dir">mkdir test_dir</button>
            <button class="btn-quick-terminal-cmd px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-elevated)] hover-tone-info-solid tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition" data-cmd="df -h">df -h</button>
            <button class="btn-quick-terminal-cmd px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-elevated)] hover-tone-info-solid tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition" data-cmd="free -m 2>/dev/null || vm_stat">free -m</button>
            <button class="btn-quick-terminal-cmd px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-elevated)] hover-tone-info-solid tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition" data-cmd="k6 version">k6 version</button>
            <button class="btn-quick-terminal-cmd px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-elevated)] hover-tone-info-solid tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition" data-cmd="which jmeter 2>/dev/null || jmeter -v">jmeter -v</button>
          </div>
        ` : ''}

        <!-- CWD Anzeige -->
        <div class="flex items-center space-x-1.5 text-[10px] text-[var(--text-muted)] font-mono shrink-0">
          <span class="truncate max-w-[220px]" title="Arbeitsverzeichnis">
            <i data-lucide="folder" class="w-3 h-3 inline mr-1 tone-info-fg"></i>${escapeHtml(cwdDisplay)}
          </span>
        </div>
      </div>

      <!-- Terminal Output Screen -->
      <div id="terminal-scroll-area" class="flex-1 overflow-y-auto p-3 space-y-1 select-text cursor-text bg-[var(--bg-app)]">
        <div class="text-[var(--text-muted)] select-none">
          // luprunner ${isAgent ? `Remote-Terminal für Agent [${escapeHtml(agentHost)}] (${escapeHtml(agentIp)})` : `Workspace Terminal (Lokal)`}
        </div>
        <div class="text-[var(--text-subtle)] text-[10px] mb-1.5 select-none">
          // Befehle ausführen mit Enter (z. B. ${isAgent ? 'mkdir, ls -la, pwd, df -h, k6 version' : 'ls -la, git status, pwd'}):
        </div>

        ${(term?.logs || []).map(l => `
          <div class="${l.type === 'cmd' ? (isAgent ? 'tone-info-fg font-semibold' : 'tone-primary-fg font-semibold') : l.type === 'err' ? 'tone-danger-fg font-semibold' : 'text-[var(--text-main)]'} whitespace-pre-wrap">${escapeHtml(l.text)}</div>
        `).join('')}

        ${isExecuting ? `
          <div class="flex items-center space-x-2 tone-info-fg animate-pulse text-[11px] py-1 select-none">
            <i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i>
            <span>Befehl wird ausgeführt...</span>
          </div>
        ` : ''}

        <div class="flex items-center space-x-2 pt-1" id="terminal-active-line">
          <span class="${isAgent ? 'tone-info-fg' : 'tone-success-fg'} font-bold select-none shrink-0 font-mono">
            ${isAgent ? `agent@${escapeHtml(agentHost)}:${escapeHtml(cwdDisplay)} $` : `${escapeHtml(cwdDisplay)} $`}
          </span>
          <input 
            type="text" 
            id="term-cmd-input" 
            autofocus 
            autocomplete="off" 
            spellcheck="false" 
            class="flex-1 bg-transparent border-none outline-none text-[var(--text-main)] font-mono text-[11px] p-0 focus:ring-0 focus:outline-none" 
            placeholder="Befehl eingeben..."
            ${isExecuting ? 'disabled' : ''}
          />
        </div>
      </div>
    </div>
  `;
}

/**
 * Renders transient clipboard-copy confirmation markup for output panel buttons.
 */
export function renderCopyFeedbackTemplate({
  icon = 'check',
  label = 'Kopiert!',
  iconClass = 'w-3 h-3 tone-success-fg',
  labelClass = 'tone-success-fg'
} = {}) {
  return `<i data-lucide="${escapeHtml(icon)}" class="${escapeHtml(iconClass)}"></i><span class="${escapeHtml(labelClass)}">${escapeHtml(label)}</span>`;
}


