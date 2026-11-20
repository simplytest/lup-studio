/**
 * logs_tab.template.js
 * Reines HTML-Template für den persistenten Logs- & Meldungs-Tab im Output-Panel.
 * Strikte Clean-Code-Trennung: Reines Markup ohne Geschäftslogik oder DOM-Zugriffe.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderLogsTabTemplate({
  logs = [],
  activeLevel = 'all',
  searchQuery = '',
  counts = { all: 0, error: 0, warning: 0, info: 0, success: 0 },
  selectedAgent = null,
  logTarget = 'local', // 'local' oder 'agent'
  agentLogs = [],
  isAgentLoading = false,
  agentAutoRefresh = false,
  fileSource = 'none', // 'none' | 'frontend' | 'agent' | 'backend' | 'executor'
  fileContent = '',
  isFileLoading = false,
  executorRuns = [],
  selectedExecutorRun = ''
}) {
  const safeQuery = escapeHtml(searchQuery);
  const isAgent = logTarget === 'agent' && selectedAgent;
  const isFile = fileSource !== 'none';
  const agentHost = selectedAgent ? (selectedAgent.hostname || (selectedAgent.capabilities_json || {}).physical_hostname || 'Agent') : 'Agent';
  const agentIp = selectedAgent ? (selectedAgent.physical_ip || selectedAgent.ip_address || '127.0.0.1') : '';

  return `
    <div class="h-full flex flex-col font-sans text-xs select-none">
      <!-- 1. TOOLBAR: ZIEL-UMSCHALTER, FILTER, SUCHE & AKTIONEN -->
      <div class="px-3 py-1.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between flex-wrap gap-2 shrink-0">
        
        <div class="flex items-center space-x-2 flex-wrap gap-y-1">
          <!-- ZIEL-UMSCHALTER: LOKAL VS AGENT -->
          <div class="flex items-center bg-[var(--bg-elevated)] p-0.5 rounded border border-[var(--border-color)] mr-1">
            <button class="px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${!isAgent ? 'tone-primary-solid text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'} btn-log-target-switch" data-target="local" title="Studio- & Systemlogs anzeigen">
              <i data-lucide="laptop" class="w-3 h-3 inline mr-1"></i>Lokal
            </button>
            ${selectedAgent ? `
              <button class="px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${isAgent ? 'tone-info-solid text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'} btn-log-target-switch" data-target="agent" title="Live-Logs des ausgewählten Agenten anzeigen">
                <span class="w-1.5 h-1.5 rounded-full ${selectedAgent.status === 'OFFLINE' ? 'tone-neutral-solid' : 'tone-success-bg-strong animate-pulse'} inline-block mr-1"></span>
                Agent: ${escapeHtml(agentHost)}
              </button>
            ` : ''}
          </div>

          <!-- PERSISTENTE DATEI-LOGS (FRONTEND/AGENT/BACKEND/EXECUTOR) -->
          <div class="flex items-center gap-1 ml-1 pl-2 border-l border-[var(--border-color)]">
            <select id="log-source-select" class="field py-0.5 px-1 text-[10px] font-mono" title="Persistierte Datei-Logs anzeigen (Rotation 10 Tage)">
              <option value="none" ${!isFile ? 'selected' : ''}>Datei-Logs: Aus</option>
              <option value="frontend" ${fileSource === 'frontend' ? 'selected' : ''}>Frontend (ui.log)</option>
              <option value="agent" ${fileSource === 'agent' ? 'selected' : ''}>Agent (agent.log)</option>
              <option value="backend" ${fileSource === 'backend' ? 'selected' : ''}>Backend (backend.log)</option>
              <option value="executor" ${fileSource === 'executor' ? 'selected' : ''}>Executor-Runs</option>
            </select>
            ${isFile ? `
              <button id="btn-refresh-file-logs" class="btn btn-secondary btn-xs flex items-center gap-1" title="Datei-Logs neu laden">
                <i data-lucide="refresh-cw" class="w-3 h-3 ${isFileLoading ? 'animate-spin' : ''}"></i>
              </button>
            ` : ''}
            ${fileSource === 'executor' ? `
              <select id="executor-run-select" class="field py-0.5 px-1 text-[10px] font-mono" title="Executor-Run auswählen">
                <option value="">Run wählen…</option>
                ${executorRuns.map(r => `<option value="${escapeHtml(r.run_id)}" ${selectedExecutorRun === r.run_id ? 'selected' : ''}>${escapeHtml(r.run_id)}</option>`).join('')}
              </select>
            ` : ''}
          </div>

          ${!isAgent && !isFile ? `
            <!-- LEVEL FILTER BUTTONS (FÜR LOKAL) -->
            <button class="btn btn-xs ${activeLevel === 'all' ? 'btn-primary' : 'btn-secondary'} btn-log-filter" data-level="all">
              <span>Alle</span>
              <span class="badge ${activeLevel === 'all' ? 'badge-indigo' : 'badge-slate'} ml-1 font-mono text-[10px]">${counts.all}</span>
            </button>
            
            <button class="btn btn-xs ${activeLevel === 'error' ? 'tone-danger-solid text-white' : 'btn-secondary'} btn-log-filter" data-level="error">
              <i data-lucide="alert-circle" class="w-3 h-3 tone-danger-fg"></i>
              <span>Fehler</span>
              <span class="badge badge-rose ml-1 font-mono text-[10px]">${counts.error}</span>
            </button>
            
            <button class="btn btn-xs ${activeLevel === 'warning' ? 'tone-warning-solid text-white' : 'btn-secondary'} btn-log-filter" data-level="warning">
              <i data-lucide="alert-triangle" class="w-3 h-3 tone-warning-fg"></i>
              <span>Warnungen</span>
              <span class="badge badge-amber ml-1 font-mono text-[10px]">${counts.warning}</span>
            </button>
            
            <button class="btn btn-xs ${activeLevel === 'info' ? 'tone-primary-solid text-white' : 'btn-secondary'} btn-log-filter" data-level="info">
              <i data-lucide="info" class="w-3 h-3 tone-primary-fg"></i>
              <span>Infos</span>
              <span class="badge badge-indigo ml-1 font-mono text-[10px]">${counts.info}</span>
            </button>

            <button class="btn btn-xs ${activeLevel === 'success' ? 'tone-success-solid text-white' : 'btn-secondary'} btn-log-filter" data-level="success">
              <i data-lucide="check-circle" class="w-3 h-3 tone-success-fg"></i>
              <span>Erfolge</span>
              <span class="badge badge-emerald ml-1 font-mono text-[10px]">${counts.success}</span>
            </button>
          ` : `
            <!-- AGENT LOG STEUERUNG (AKTUALISIEREN & AUTO-REFRESH) -->
            <button id="btn-refresh-agent-panel-logs" class="btn btn-secondary btn-xs flex items-center gap-1 text-[11px]" title="Agent-Logs vom Server/Daemon abrufen">
              <i data-lucide="refresh-cw" class="w-3 h-3 ${isAgentLoading ? 'animate-spin tone-info-fg' : ''}"></i>
              <span>Aktualisieren</span>
            </button>
            <label class="flex items-center space-x-1 text-[11px] text-[var(--text-muted)] cursor-pointer select-none ml-1">
              <input type="checkbox" id="checkbox-agent-panel-autorefresh" class="rounded tone-info-fg focus:ring-0 bg-[var(--bg-surface)] border-[var(--border-color)]" ${agentAutoRefresh ? 'checked' : ''} />
              <span>Auto (3s)</span>
            </label>
          `}
        </div>

        <!-- RECHTE AKTIONEN: SUCHE & BUTTONS -->
        <div class="flex items-center space-x-2 shrink-0">
          <!-- LIVE SUCHE -->
          <div class="relative flex items-center">
            <i data-lucide="search" class="w-3 h-3 absolute left-2 opacity-60 pointer-events-none"></i>
            <input type="text" id="logs-search-input" 
                   value="${safeQuery}" 
                   placeholder="${isAgent ? 'Agent-Logs filtern...' : 'Logs filtern & suchen...'}" 
                   class="field pl-7 pr-6 py-0.5 text-xs font-mono w-44 focus:w-60 transition-all">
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
          <button id="btn-clear-logs" class="btn btn-secondary btn-xs tone-danger-fg hover-tone-danger-bd hover-tone-danger-fg flex items-center gap-1" title="${isAgent ? 'Angezeigte Agent-Logs leeren' : 'Alle System-Logs leeren'}">
            <i data-lucide="trash-2" class="w-3 h-3"></i>
            <span>Leeren</span>
          </button>
        </div>
      </div>

      ${isAgent && selectedAgent?.active_run_id ? `
        <!-- ACTIVE RUN BANNER FÜR AGENT -->
        <div class="px-3 py-1.5 tone-danger-bg-strong border-b tone-danger-bd flex items-center justify-between text-xs font-mono">
          <div class="flex items-center space-x-2 tone-danger-fg">
            <span class="w-2 h-2 rounded-full tone-danger-solid animate-ping"></span>
            <span>Aktiver Lastlauf: <strong>${escapeHtml(selectedAgent.active_run_id)}</strong></span>
          </div>
          <button id="btn-stop-agent-run-panel" class="px-2 py-0.5 rounded text-[11px] tone-danger-solid hover-tone-danger-solid text-white font-medium" data-agent-id="${escapeHtml(selectedAgent.id || '')}" data-run-id="${escapeHtml(selectedAgent.active_run_id)}">
            Lauf stoppen
          </button>
        </div>
      ` : ''}

      <!-- 2. LOG-EINTRÄGE BODY -->
      ${isFile
        ? renderFileLogsBody(fileContent, searchQuery, isFileLoading, fileSource === 'executor' && !selectedExecutorRun)
        : (isAgent ? renderAgentLogsBody(agentLogs, searchQuery) : renderLocalLogsBody(logs, searchQuery, activeLevel))}
    </div>
  `;
}

function renderAgentLogsBody(agentLogs, searchQuery) {
  const cleanQuery = (searchQuery || '').toLowerCase();
  const filtered = cleanQuery
    ? agentLogs.filter(l => String(l).toLowerCase().includes(cleanQuery))
    : agentLogs;

  if (filtered.length === 0) {
    return renderEmptyLogBody({
      title: 'Keine Agent-Logs vorhanden',
      hint: cleanQuery
        ? 'Keine Zeilen entsprechen dem Suchfilter.'
        : 'Klicke oben auf "Aktualisieren", um aktuelle Logs des Daemons oder aktiven Laufs abzurufen.'
    });
  }
  return renderRawLogLines(filtered);
}

function renderFileLogsBody(fileContent, searchQuery, isLoading, needsRunSelection) {
  if (isLoading) {
    return renderEmptyLogBody({ title: 'Log-Datei wird geladen…', hint: '', spinner: true });
  }
  if (needsRunSelection) {
    return renderEmptyLogBody({
      title: 'Kein Run ausgewählt',
      hint: 'Wähle oben einen Executor-Run aus, um dessen Logs anzuzeigen.'
    });
  }

  const lines = (fileContent || '').length ? fileContent.split(/\r?\n/) : [];
  const cleanQuery = (searchQuery || '').toLowerCase();
  const filtered = cleanQuery ? lines.filter(l => l.toLowerCase().includes(cleanQuery)) : lines;

  if (filtered.length === 0) {
    return renderEmptyLogBody({
      title: 'Keine Log-Zeilen vorhanden',
      hint: cleanQuery
        ? 'Keine Zeilen entsprechen dem Suchfilter.'
        : 'Für diese Quelle liegen (noch) keine persistierten Datei-Logs vor.'
    });
  }
  return renderRawLogLines(filtered);
}

/** Gemeinsames Rendering roher Log-Zeilen (Agent-Live & Datei-Quellen). */
function renderRawLogLines(lines) {
  return `
    <div id="logs-list-scroll-pane" class="flex-1 overflow-y-auto p-2 space-y-0.5 select-text font-mono text-[11px] bg-[var(--bg-app)]">
      ${lines.map((line, idx) => {
        const strLine = String(line);
        let colorClass = 'text-[var(--text-main)]';
        if (strLine.includes('[ERROR]') || strLine.includes('ERR') || strLine.includes('Failed')) {
          colorClass = 'tone-danger-fg font-medium';
        } else if (strLine.includes('[WARN]') || strLine.includes('WARNING')) {
          colorClass = 'tone-warning-fg';
        } else if (strLine.includes('[INFO]')) {
          colorClass = 'text-[var(--text-main)]';
        } else if (strLine.includes('[DEBUG]')) {
          colorClass = 'text-[var(--text-muted)]';
        }

        return `
          <div class="flex items-start space-x-2 py-0.5 px-1 hover:bg-[var(--bg-hover)] rounded transition-colors">
            <span class="text-[var(--text-muted)] select-none text-[10px] w-8 text-right shrink-0 opacity-60">${idx + 1}</span>
            <span class="${colorClass} whitespace-pre-wrap break-all flex-1">${escapeHtml(strLine)}</span>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

/** Einheitlicher Leer-/Ladezustand für Log-Bodys. */
function renderEmptyLogBody({ title, hint, spinner = false }) {
  return `
    <div id="logs-list-scroll-pane" class="flex-1 overflow-y-auto p-12 text-center text-[var(--text-muted)] space-y-2 font-mono text-[11px]">
      <i data-lucide="${spinner ? 'loader-2' : 'clipboard-check'}" class="w-8 h-8 mx-auto opacity-40 ${spinner ? 'animate-spin' : ''}"></i>
      <div class="font-semibold text-xs text-[var(--text-main)]">${escapeHtml(title)}</div>
      ${hint ? `<div class="text-[11px]">${escapeHtml(hint)}</div>` : ''}
    </div>
  `;
}

function renderLocalLogsBody(logs, safeQuery, activeLevel) {
  return `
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
            <span class="text-[var(--text-muted)] shrink-0 w-16 text-[10px] pt-0.5">${entry.timeFormatted}</span>
            <span class="badge ${badgeClass} uppercase font-bold text-[9px] shrink-0 w-14 justify-center py-0">
              <i data-lucide="${iconName}" class="w-2.5 h-2.5 mr-0.5"></i>
              ${entry.level}
            </span>
            <span class="badge badge-slate text-[10px] shrink-0 font-sans font-medium">
              ${safeSource}
            </span>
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
