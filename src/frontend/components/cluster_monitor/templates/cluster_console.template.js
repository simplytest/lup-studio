/**
 * cluster_console.template.js
 * Konsolen- und Log-Render-Templates des Lasttest-Clusters.
 */

import { escapeHtml } from '../../../utils/html.js';

/**
 * Hilfsfunktion zum Rendern eines Eintrags in der interaktiven Agenten-Konsole.
 */
export function renderConsoleHistoryEntry(entry, hostname) {
  const isSuccess = entry.exit_code === 0;
  const exitClass = isSuccess ? 'tone-success-fg' : 'tone-danger-fg';
  const timeStr = entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString() : '';

  return `
    <div class="space-y-1 pb-2 border-b tone-neutral-bd last:border-b-0">
      <div class="flex items-center justify-between text-[10px] tone-neutral-fg select-none">
        <div class="flex items-center space-x-1.5 truncate">
          <span class="tone-success-fg font-bold">agent@${escapeHtml(hostname)}</span>
          <span class="tone-neutral-fg-subtle">:</span>
          <span class="tone-info-fg truncate">${escapeHtml(entry.cwd || '~')}</span>
          <span class="tone-neutral-fg font-bold">$</span>
          <span class="tone-neutral-fg-strong font-semibold font-mono">${escapeHtml(entry.command)}</span>
        </div>
        <div class="flex items-center space-x-2 shrink-0">
          <span class="${exitClass} text-[10px] font-mono font-medium">[Code ${entry.exit_code !== undefined ? entry.exit_code : 0}]</span>
          ${entry.duration_ms !== undefined ? `<span class="tone-neutral-fg font-mono text-[10px]">${entry.duration_ms}ms</span>` : ''}
          ${timeStr ? `<span class="tone-neutral-fg-subtle text-[9px]">${escapeHtml(timeStr)}</span>` : ''}
        </div>
      </div>
      ${entry.stdout ? `
        <pre class="tone-neutral-fg-strong whitespace-pre-wrap font-mono text-[11px] select-text pl-2 border-l tone-neutral-bd">${escapeHtml(entry.stdout)}</pre>
      ` : ''}
      ${entry.stderr ? `
        <pre class="tone-danger-fg whitespace-pre-wrap font-mono text-[11px] select-text pl-2 border-l tone-danger-bd">${escapeHtml(entry.stderr)}</pre>
      ` : ''}
      ${!entry.stdout && !entry.stderr && isSuccess ? `
        <div class="tone-neutral-fg-subtle italic text-[10px] pl-2 font-mono">(Keine Ausgabe - Befehl mit Code 0 beendet)</div>
      ` : ''}
    </div>
  `;
}

/**
 * Hilfsfunktion zum Rendern formatierter Zeilen im Log-Viewer.
 */
export function renderLogLines(lines, filter) {
  if (!lines || lines.length === 0) {
    return `<div class="tone-neutral-fg-subtle italic py-6 text-center select-none font-mono text-xs">Noch keine Log-Einträge geladen. Klicke oben auf 'Aktualisieren'.</div>`;
  }

  const cleanFilter = (filter || '').toLowerCase();
  const filtered = cleanFilter 
    ? lines.filter(l => String(l).toLowerCase().includes(cleanFilter))
    : lines;

  if (filtered.length === 0) {
    return `<div class="tone-neutral-fg-subtle italic py-6 text-center select-none font-mono text-xs">Keine Logs entsprechen dem Filter "${escapeHtml(filter)}".</div>`;
  }

  return filtered.map((line, idx) => {
    const strLine = String(line);
    let colorClass = 'tone-neutral-fg-strong';
    if (strLine.includes('[ERROR]') || strLine.includes('ERR') || strLine.includes('Failed')) {
      colorClass = 'tone-danger-fg font-medium';
    } else if (strLine.includes('[WARN]') || strLine.includes('WARNING')) {
      colorClass = 'tone-warning-fg';
    } else if (strLine.includes('[INFO]')) {
      colorClass = 'tone-neutral-fg-strong';
    } else if (strLine.includes('[DEBUG]')) {
      colorClass = 'tone-neutral-fg';
    }

    return `
      <div class="flex items-start space-x-2 py-0.5 hover-tone-neutral-bg-strong rounded px-1 transition-colors">
        <span class="tone-neutral-fg-subtle select-none text-[10px] w-7 text-right shrink-0">${idx + 1}</span>
        <span class="${colorClass} whitespace-pre-wrap break-all flex-1 font-mono">${escapeHtml(strLine)}</span>
      </div>
    `;
  }).join('');
}

