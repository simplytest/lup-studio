/**
 * Pure HTML Template für die AppHeader Komponente.
 * Enthält keinerlei Geschäftslogik oder State.
 */
export function renderAppHeaderTemplate({ projectName = 'Kein Projekt geöffnet', engineType = '', isDark = true }) {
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
          <span class="font-bold text-[13px] tracking-tight text-slate-100 font-sans flex items-center gap-1.5">
            <span>LuP Studio</span>
            <span class="badge text-[9px] py-0 px-1 font-mono uppercase tracking-normal bg-amber-500/15 text-amber-400 border-amber-500/30">DEV</span>
          </span>
        </div>
      </div>

      <!-- MITTE: Aktives Projekt oder Dynamische Popup-Nachricht -->
      <div class="flex-1 flex items-center justify-center px-4 overflow-hidden relative h-full">
        <!-- STANDARD-ANZEIGE: Aktives Projekt (Command Center Style) -->
        <div id="header-project-badge" class="flex items-center space-x-2 text-xs bg-[#18181f] border border-[#27272a] rounded px-3 py-1 shadow-inner truncate transition-all duration-200">
          <i data-lucide="${projectName && projectName !== 'Kein Projekt geöffnet' ? 'folder-check' : 'folder'}" class="w-3.5 h-3.5 ${projectName && projectName !== 'Kein Projekt geöffnet' ? 'text-indigo-400' : 'text-slate-500'} shrink-0"></i>
          <span class="font-medium text-slate-300 truncate" id="header-project-name">${safeProjectName}</span>
          ${engineType ? `
            <span class="badge text-[9px] py-0 px-1 font-mono uppercase shrink-0">${escapeHtml(engineType)}</span>
          ` : ''}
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
