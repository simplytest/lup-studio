/**
 * Pure HTML Template für das Output/Terminal-Panel (VS Code Look & Feel).
 * Strikte Trennung gemäß Clean-Code-Standard: reine Renderfunktion, keine DOM-Zugriffe.
 */

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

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
      <div id="panel-splitter" class="h-1.5 w-full bg-transparent hover:bg-indigo-500/50 cursor-ns-resize shrink-0 absolute -top-1 left-0 z-30 transition-colors" title="Klicken und ziehen, um die Leiste zu vergrößern"></div>

      <!-- 2. PANEL HEADER & TABS -->
      <div class="h-8 px-2 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between text-xs shrink-0 z-10">
        <!-- Terminal Tabs Liste -->
        <div class="flex items-center space-x-1 overflow-x-auto no-scrollbar h-full">
          <!-- 1-VU Output Tab -->
          <button class="tab ${activeTab === '1vu' ? 'is-active' : ''}" data-tab="1vu">
            <i data-lucide="${is1VuRunning ? 'loader-2' : 'play-circle'}" class="w-3.5 h-3.5 ${is1VuRunning ? 'animate-spin text-amber-400' : ''}"></i>
            <span>1-VU Output</span>
            ${vuCallsCount > 0 ? `<span class="badge badge-indigo">${vuCallsCount}</span>` : ''}
          </button>

          <!-- Logs & Meldungen Tab -->
          <button class="tab ${activeTab === 'logs' ? 'is-active' : ''}" data-tab="logs" title="Systemmeldungen, Toaster-Events & Fehlerprotokoll">
            <i data-lucide="scroll-text" class="w-3.5 h-3.5 ${systemErrorCount > 0 ? 'text-rose-400' : 'text-indigo-400'}"></i>
            <span>Logs</span>
            ${systemErrorCount > 0 ? `<span class="badge badge-rose text-[9px] py-0 px-1 font-mono">${systemErrorCount}</span>` : (allSystemLogs.length > 0 ? `<span class="badge badge-slate text-[9px] py-0 px-1 font-mono">${allSystemLogs.length}</span>` : '')}
          </button>

          <!-- Git Tab -->
          <button class="tab ${activeTab === 'git' ? 'is-active' : ''}" data-tab="git">
            <i data-lucide="git-commit" class="w-3.5 h-3.5"></i>
            <span>Git</span>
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
              <i data-lucide="terminal" class="w-3 h-3 text-emerald-500"></i>
              <span>${escapeHtml(term.name)}</span>
              <button class="btn btn-icon btn-close-term p-0.5 hover:text-rose-400 ml-1" data-term-id="${escapeHtml(term.id)}" title="Terminal schließen">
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
          <button id="btn-add-terminal" class="btn btn-icon text-emerald-400" title="Neues Workspace-Terminal öffnen (+)">
            <i data-lucide="plus" class="w-3.5 h-3.5 text-emerald-400"></i>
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
