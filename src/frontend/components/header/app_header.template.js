/**
 * Pure HTML Template für die AppHeader Komponente.
 * Enthält keinerlei Geschäftslogik oder State.
 */
export function renderAppHeaderTemplate({ projectName = 'Kein Projekt geöffnet', engineType = '', isDark = true, canGoBack = false, canGoForward = false }) {
  const safeProjectName = escapeHtml(projectName);

  return `
    <header class="app-header h-10 flex items-center justify-between px-3 shrink-0 z-40 select-none relative transition-colors">
      <!-- LINKS: 32x32 Icon + App-Name "LuP Studio" mit DEV-Badge -->
      <div class="flex items-center space-x-2.5 shrink-0 z-10">
        <img src="./assets/app_icon_32.png" 
             alt="LuP Studio" 
             class="w-8 h-8 rounded object-cover shadow-sm ring-1 ring-white/10 shrink-0" 
             width="32" 
             height="32">
        <div class="flex items-center space-x-2">
          <span class="font-bold text-[13px] tracking-tight text-[var(--text-main)] font-sans flex items-center gap-1.5">
            <span>LuP Studio</span>
            <span class="badge text-[9px] py-0 px-1 font-mono uppercase tracking-normal bg-amber-500/15 text-amber-400 border-amber-500/30">DEV</span>
          </span>
        </div>
      </div>

      <!-- MITTE: VS Code Command Center (Navi-Pfeile + Zentrale Befehlszeile & Projekt) -->
      <div class="flex-1 flex items-center justify-center px-4 overflow-hidden relative h-full">
        <!-- COMMAND CENTER BLOCK (Zentriert im VS-Code-Style) -->
        <div id="header-command-center-wrap" class="flex items-center space-x-1.5 max-w-xl w-full justify-center">
          
          <!-- Navigation Vor / Zurück -->
          <div class="flex items-center space-x-0.5 shrink-0 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-0.5 py-0.5 shadow-xs">
            <button id="header-btn-nav-back" class="btn btn-icon p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] disabled:opacity-25 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-all cursor-pointer" title="Zurück (Alt+Links / ⌘[)" ${!canGoBack ? 'disabled' : ''}>
              <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            </button>
            <button id="header-btn-nav-forward" class="btn btn-icon p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] disabled:opacity-25 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-all cursor-pointer" title="Vorwärts (Alt+Rechts / ⌘])" ${!canGoForward ? 'disabled' : ''}>
              <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
            </button>
          </div>

          <!-- Zentrale Such- und Befehlsleiste (Command Center) -->
          <button id="header-btn-command-palette" class="flex-1 max-w-lg flex items-center justify-between px-3 py-1 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] hover:border-indigo-500/50 rounded text-xs text-[var(--text-main)] shadow-inner transition-all cursor-pointer group select-none" title="Quick Open / Befehlspalette öffnen (⌘P oder : für Kategorien)">
            <div class="flex items-center space-x-2 truncate min-w-0">
              <i data-lucide="search" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-indigo-400 shrink-0"></i>
              <span class="truncate text-[var(--text-muted)] group-hover:text-[var(--text-main)]" id="header-project-name">
                ${projectName && projectName !== 'Kein Projekt geöffnet' ? `<span class="text-indigo-400 font-semibold">${safeProjectName}</span> <span class="opacity-40">›</span> ` : ''}Suchen oder <span class="font-mono text-indigo-400 font-bold">:</span> für Kategorien...
              </span>
              ${engineType ? `
                <span class="badge text-[9px] py-0 px-1 font-mono uppercase shrink-0">${escapeHtml(engineType)}</span>
              ` : ''}
            </div>
            <kbd class="hidden sm:inline-block font-mono text-[10px] text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-color)] px-1.5 py-0.2 rounded shrink-0 ml-2">⌘P</kbd>
          </button>

        </div>

        <!-- POPUP MESSAGE TOAST IM HEADER (Verschwindet automatisch) -->
        <div id="header-toast" class="absolute inset-0 flex items-center justify-center pointer-events-none transition-all duration-300 transform -translate-y-full opacity-0">
          <div id="header-toast-pill" class="flex items-center space-x-2 px-3.5 py-1 rounded-full text-xs font-medium shadow-xl border pointer-events-auto backdrop-blur-md transition-all cursor-pointer" title="Klicken, um Logs & Meldungen im unteren Panel anzuzeigen">
            <i id="header-toast-icon" data-lucide="check-circle" class="w-3.5 h-3.5 shrink-0"></i>
            <span id="header-toast-text" class="truncate max-w-sm"></span>
            <span class="text-[10px] opacity-70 underline ml-1 hover:opacity-100 hidden sm:inline">Logs</span>
            <button id="header-toast-close" class="hover:opacity-75 p-0.5 ml-1 opacity-70 cursor-pointer" title="Schließen">
              <i data-lucide="x" class="w-2.5 h-2.5"></i>
            </button>
          </div>
        </div>
      </div>

      <!-- RECHTS: Schnellaktionen (Theme & Hilfe) -->
      <div class="flex items-center space-x-1.5 text-xs shrink-0 z-10">
        <!-- THEME SWITCHER -->
        <button id="header-btn-theme" class="btn btn-icon p-1.5" title="Design wechseln (${isDark ? 'Zu Hell wechseln' : 'Zu Dunkel wechseln'})">
          <i data-lucide="${isDark ? 'sun' : 'moon'}" class="w-4 h-4 ${isDark ? 'text-amber-400' : 'text-indigo-400'}"></i>
        </button>

        <!-- HILFE & TASTENKÜRZEL (?) -->
        <button id="header-btn-help" class="btn btn-icon p-1.5" title="Hilfe & Dokumentation (?)">
          <i data-lucide="help-circle" class="w-4 h-4 text-slate-400 hover:text-indigo-400"></i>
        </button>
      </div>
    </header>
  `;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
