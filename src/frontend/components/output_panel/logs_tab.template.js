/**
 * logs_tab.template.js
 * Reines HTML-Template für den persistenten Logs- & Meldungs-Tab im Output-Panel.
 * Strikte Clean-Code-Trennung: Reines Markup ohne Geschäftslogik oder DOM-Zugriffe.
 */

export function renderLogsTabTemplate({
  logs = [],
  activeLevel = 'all',
  searchQuery = '',
  counts = { all: 0, error: 0, warning: 0, info: 0, success: 0 }
}) {
  const safeQuery = escapeHtml(searchQuery);

  return `
    <div class="h-full flex flex-col font-sans text-xs select-none">
      <!-- 1. TOOLBAR: LEVEL-FILTER, SUCHE & AKTIONEN -->
      <div class="px-3 py-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between flex-wrap gap-2 shrink-0">
        
        <!-- LEVEL FILTER BUTTONS -->
        <div class="flex items-center space-x-1.5 flex-wrap gap-y-1">
          <button class="btn btn-xs ${activeLevel === 'all' ? 'btn-primary' : 'btn-secondary'} btn-log-filter" data-level="all">
            <span>Alle</span>
            <span class="badge ${activeLevel === 'all' ? 'badge-indigo' : 'badge-slate'} ml-1 font-mono text-[10px]">${counts.all}</span>
          </button>
          
          <button class="btn btn-xs ${activeLevel === 'error' ? 'bg-rose-600 text-white' : 'btn-secondary'} btn-log-filter" data-level="error">
            <i data-lucide="alert-circle" class="w-3 h-3 text-rose-400"></i>
            <span>Fehler</span>
            <span class="badge badge-rose ml-1 font-mono text-[10px]">${counts.error}</span>
          </button>
          
          <button class="btn btn-xs ${activeLevel === 'warning' ? 'bg-amber-600 text-white' : 'btn-secondary'} btn-log-filter" data-level="warning">
            <i data-lucide="alert-triangle" class="w-3 h-3 text-amber-400"></i>
            <span>Warnungen</span>
            <span class="badge badge-amber ml-1 font-mono text-[10px]">${counts.warning}</span>
          </button>
          
          <button class="btn btn-xs ${activeLevel === 'info' ? 'bg-indigo-600 text-white' : 'btn-secondary'} btn-log-filter" data-level="info">
            <i data-lucide="info" class="w-3 h-3 text-indigo-400"></i>
            <span>Infos</span>
            <span class="badge badge-indigo ml-1 font-mono text-[10px]">${counts.info}</span>
          </button>

          <button class="btn btn-xs ${activeLevel === 'success' ? 'bg-emerald-600 text-white' : 'btn-secondary'} btn-log-filter" data-level="success">
            <i data-lucide="check-circle" class="w-3 h-3 text-emerald-400"></i>
            <span>Erfolge</span>
            <span class="badge badge-emerald ml-1 font-mono text-[10px]">${counts.success}</span>
          </button>
        </div>

        <!-- RECHTE AKTIONEN: SUCHE & BUTTONS -->
        <div class="flex items-center space-x-2 shrink-0">
          <!-- LIVE SUCHE -->
          <div class="relative flex items-center">
            <i data-lucide="search" class="w-3 h-3 absolute left-2 opacity-60 pointer-events-none"></i>
            <input type="text" id="logs-search-input" 
                   value="${safeQuery}" 
                   placeholder="Logs filtern & suchen..." 
                   class="field pl-7 pr-6 py-0.5 text-xs font-mono w-48 focus:w-64 transition-all">
            ${safeQuery ? `
              <button id="btn-clear-logs-search" class="btn btn-icon absolute right-1 p-0.5" title="Suche leeren">
                <i data-lucide="x" class="w-2.5 h-2.5"></i>
              </button>
            ` : ''}
          </div>

          <!-- KOPIEREN -->
          <button id="btn-copy-logs" class="btn btn-secondary btn-xs flex items-center gap-1" title="Gefilterte Logs in Zwischenablage kopieren">
            <i data-lucide="copy" class="w-3 h-3"></i>
            <span>Kopieren</span>
          </button>

          <!-- LEEREN -->
          <button id="btn-clear-logs" class="btn btn-secondary btn-xs text-rose-400 hover:border-rose-500 hover:text-rose-500 flex items-center gap-1" title="Alle Logs dauerhaft löschen">
            <i data-lucide="trash-2" class="w-3 h-3"></i>
            <span>Leeren</span>
          </button>
        </div>
      </div>

      <!-- 2. LOG-EINTRÄGE TABELLE / LISTE -->
      <div id="logs-list-scroll-pane" class="flex-1 overflow-y-auto divide-y divide-[var(--border-color)] select-text font-mono text-[11px]">
        ${logs.length === 0 ? `
          <div class="p-12 text-center text-[var(--text-muted)] space-y-2">
            <i data-lucide="clipboard-check" class="w-8 h-8 mx-auto opacity-40"></i>
            <div class="font-semibold text-xs text-[var(--text-main)]">Keine Meldungen vorhanden</div>
            <div class="text-[11px]">
              ${safeQuery || activeLevel !== 'all' ? 'Keine Log-Einträge entsprechen den aktuellen Filterkriterien.' : 'Systemmeldungen, Fehler und Toaster-Events werden hier persistent protokolliert.'}
            </div>
          </div>
        ` : logs.map(entry => {
          const badgeClass = getLevelBadgeClass(entry.level);
          const iconName = getLevelIcon(entry.level);
          const safeMessage = escapeHtml(entry.message);
          const safeSource = escapeHtml(entry.source || 'System');
          const hasDetails = !!entry.details;

          return `
            <div class="px-3 py-1.5 flex items-start space-x-2.5 hover:bg-[var(--bg-hover)] transition group">
              <!-- ZEITSTEMPEL -->
              <span class="text-[var(--text-muted)] shrink-0 w-16 text-[10px] pt-0.5">${entry.timeFormatted}</span>

              <!-- SCHWEREGRAD BADGE -->
              <span class="badge ${badgeClass} uppercase font-bold text-[9px] shrink-0 w-14 justify-center py-0">
                <i data-lucide="${iconName}" class="w-2.5 h-2.5 mr-0.5"></i>
                ${entry.level}
              </span>

              <!-- MODUL / QUELLE -->
              <span class="badge badge-slate text-[10px] shrink-0 font-sans font-medium">
                ${safeSource}
              </span>

              <!-- MELDUNGSTEXT -->
              <div class="min-w-0 flex-1 break-words font-sans text-xs text-[var(--text-main)] pt-0.5 leading-snug">
                <span>${safeMessage}</span>
                ${hasDetails ? `
                  <details class="mt-1 font-mono text-[10px] text-[var(--text-muted)]">
                    <summary class="cursor-pointer hover:text-[var(--text-main)] transition select-none">Details anzeigen</summary>
                    <pre class="mt-1 p-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] whitespace-pre-wrap overflow-x-auto">${escapeHtml(entry.details)}</pre>
                  </details>
                ` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function getLevelBadgeClass(level) {
  switch (level) {
    case 'error': return 'badge-rose';
    case 'warning': return 'badge-amber';
    case 'info': return 'badge-indigo';
    case 'success': return 'badge-emerald';
    default: return 'badge-slate';
  }
}

function getLevelIcon(level) {
  switch (level) {
    case 'error': return 'alert-circle';
    case 'warning': return 'alert-triangle';
    case 'info': return 'info';
    case 'success': return 'check-circle-2';
    default: return 'circle';
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
