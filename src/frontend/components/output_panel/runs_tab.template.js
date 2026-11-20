/**
 * runs_tab.template.js
 * Reines HTML-Template für den "Läufe & Reports"-Tab im Output-Panel.
 * Zeigt Testläufe (TestRun-Modell) mit Filterung nach Projekt, Skript, Status,
 * Nutzer und Zeitraum. Strikte Clean-Code-Trennung: nur Markup, keine Logik.
 */

import { escapeHtml } from '../../utils/html.js';

const STATUS_BADGE = {
  pending: 'badge-slate',
  running: 'badge-indigo',
  completed: 'badge-emerald',
  aborted: 'badge-amber',
  failed: 'badge-rose',
};

const STATUS_LABEL = {
  pending: 'Wartend',
  running: 'Läuft',
  completed: 'Abgeschlossen',
  aborted: 'Abgebrochen',
  failed: 'Fehlgeschlagen',
};

function statusBadge(status) {
  const cls = STATUS_BADGE[status] || 'badge-slate';
  const label = STATUS_LABEL[status] || status;
  return `<span class="badge ${cls} uppercase font-bold text-[9px]">${escapeHtml(label)}</span>`;
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('de-DE', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  } catch {
    return escapeHtml(String(iso));
  }
}

function formatDuration(seconds) {
  if (!seconds || seconds < 1) return '—';
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function metricValue(summary, key) {
  if (!summary) return '—';
  const parts = key.split('.');
  let cur = summary;
  for (const p of parts) {
    if (cur && typeof cur === 'object' && p in cur) cur = cur[p];
    else return '—';
  }
  return typeof cur === 'number' ? cur.toFixed(1) : escapeHtml(String(cur));
}

export function renderRunsTabTemplate({
  runs = [],
  projects = [],
  scripts = [],
  filters = {},
  isLoading = false,
  error = null,
  selectedRunId = null,
  totalCount = 0
}) {
  const {
    projectId = '',
    scriptId = '',
    status = '',
    dateFrom = '',
    dateTo = '',
    search = ''
  } = filters;

  const statusOptions = ['pending', 'running', 'completed', 'aborted', 'failed'];

  return `
    <div class="h-full flex flex-col font-sans text-xs select-none">
      <!-- 1. TOOLBAR: FILTER -->
      <div class="px-3 py-1.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center flex-wrap gap-2 shrink-0">

        <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] mr-1">Filter:</span>

        <!-- Projekt -->
        <select id="runs-filter-project" class="field py-0.5 text-xs w-36" title="Nach Projekt filtern">
          <option value="">Alle Projekte</option>
          ${projects.map(p => `
            <option value="${escapeHtml(p.id)}" ${projectId === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>
          `).join('')}
        </select>

        <!-- Skript -->
        <select id="runs-filter-script" class="field py-0.5 text-xs w-36" title="Nach Skript filtern">
          <option value="">Alle Skripte</option>
          ${scripts.map(s => `
            <option value="${escapeHtml(s.id)}" ${scriptId === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>
          `).join('')}
        </select>

        <!-- Status -->
        <select id="runs-filter-status" class="field py-0.5 text-xs w-28" title="Nach Status filtern">
          <option value="">Alle Status</option>
          ${statusOptions.map(s => `
            <option value="${s}" ${status === s ? 'selected' : ''}>${STATUS_LABEL[s]}</option>
          `).join('')}
        </select>

        <!-- Datum von -->
        <input type="datetime-local" id="runs-filter-date-from" value="${escapeHtml(dateFrom)}"
               class="field py-0.5 text-xs w-40" title="Nur Läufe ab diesem Zeitpunkt" />

        <!-- Datum bis -->
        <input type="datetime-local" id="runs-filter-date-to" value="${escapeHtml(dateTo)}"
               class="field py-0.5 text-xs w-40" title="Nur Läufe bis zu diesem Zeitpunkt" />

        <!-- Suche -->
        <div class="relative flex items-center ml-auto">
          <i data-lucide="search" class="w-3 h-3 absolute left-2 opacity-60 pointer-events-none"></i>
          <input type="text" id="runs-search-input" value="${escapeHtml(search)}"
                 placeholder="Szenario/Projekt durchsuchen..."
                 class="field pl-7 pr-6 py-0.5 text-xs font-mono w-48 focus:w-64 transition-all" />
          ${search ? `
            <button id="btn-clear-runs-search" class="btn btn-icon absolute right-1 p-0.5" title="Suche leeren">
              <i data-lucide="x" class="w-2.5 h-2.5"></i>
            </button>
          ` : ''}
        </div>

        <!-- Aktualisieren -->
        <button id="btn-refresh-runs" class="btn btn-secondary btn-xs flex items-center gap-1" title="Läufe neu laden">
          <i data-lucide="refresh-cw" class="w-3 h-3 ${isLoading ? 'animate-spin' : ''}"></i>
          <span>Aktualisieren</span>
        </button>

        <!-- Reset -->
        <button id="btn-reset-runs-filters" class="btn btn-secondary btn-xs" title="Alle Filter zurücksetzen">
          <i data-lucide="rotate-ccw" class="w-3 h-3"></i>
        </button>
      </div>

      <!-- 2. COUNTER BAR -->
      <div class="px-3 py-1 border-b border-[var(--border-color)] bg-[var(--bg-app)] flex items-center justify-between text-[10px] text-[var(--text-muted)] shrink-0">
        <span>
          <strong class="text-[var(--text-main)]">${runs.length}</strong> von ${totalCount} Läufen
          ${status ? ` · Status: <span class="font-medium">${STATUS_LABEL[status] || status}</span>` : ''}
        </span>
        <span>Neueste zuerst</span>
      </div>

      <!-- 3. RUNS TABLE BODY -->
      ${error ? `
        <div class="flex-1 overflow-y-auto p-8 text-center space-y-2">
          <i data-lucide="alert-triangle" class="w-8 h-8 mx-auto tone-warning-fg"></i>
          <div class="tone-warning-fg font-medium">Fehler beim Laden der Läufe</div>
          <div class="text-[var(--text-muted)] font-mono text-[11px]">${escapeHtml(error)}</div>
        </div>
      ` : isLoading && runs.length === 0 ? `
        <div class="flex-1 overflow-y-auto p-12 text-center text-[var(--text-muted)] space-y-2">
          <i data-lucide="loader-2" class="w-8 h-8 mx-auto animate-spin tone-primary-fg"></i>
          <div class="text-xs">Läufe werden geladen...</div>
        </div>
      ` : runs.length === 0 ? `
        <div class="flex-1 overflow-y-auto p-12 text-center text-[var(--text-muted)] space-y-2">
          <i data-lucide="clipboard-list" class="w-8 h-8 mx-auto opacity-40"></i>
          <div class="font-semibold text-xs text-[var(--text-main)]">Keine Läufe gefunden</div>
          <div class="text-[11px]">
            ${(projectId || scriptId || status || search) ? 'Keine Läufe entsprechen den aktuellen Filterkriterien.' : 'Es wurden noch keine Testläufe in der Datenbank gespeichert.'}
          </div>
        </div>
      ` : `
        <div class="flex-1 overflow-auto">
          <table class="w-full text-left text-[11px] font-mono">
            <thead class="sticky top-0 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] z-10">
              <tr class="text-[var(--text-muted)] uppercase text-[9px]">
                <th class="px-3 py-1.5 font-semibold">Status</th>
                <th class="px-3 py-1.5 font-semibold">Szenario</th>
                <th class="px-3 py-1.5 font-semibold">Projekt</th>
                <th class="px-3 py-1.5 font-semibold">Engine</th>
                <th class="px-3 py-1.5 font-semibold text-right">VUs</th>
                <th class="px-3 py-1.5 font-semibold text-right">Dauer</th>
                <th class="px-3 py-1.5 font-semibold text-right">Ø Resp.</th>
                <th class="px-3 py-1.5 font-semibold text-right">p95</th>
                <th class="px-3 py-1.5 font-semibold text-right">Iter.</th>
                <th class="px-3 py-1.5 font-semibold">Gestartet</th>
                <th class="px-3 py-1.5 font-semibold">Nutzer</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border-color)]">
              ${runs.map(run => {
                const isSelected = selectedRunId === run.id;
                return `
                  <tr class="hover:bg-[var(--bg-hover)] cursor-pointer transition-colors ${isSelected ? 'bg-[var(--bg-hover)]' : ''}"
                      data-run-id="${escapeHtml(run.id)}">
                    <td class="px-3 py-1.5">${statusBadge(run.status)}</td>
                    <td class="px-3 py-1.5 font-medium text-[var(--text-main)]">${escapeHtml(run.script_name || run.scenario_name || '—')}</td>
                    <td class="px-3 py-1.5 text-[var(--text-muted)]">${escapeHtml(run.project_name || '—')}</td>
                    <td class="px-3 py-1.5"><span class="badge badge-indigo uppercase text-[9px]">${escapeHtml(run.engine_type)}</span></td>
                    <td class="px-3 py-1.5 text-right">${run.target_vus}</td>
                    <td class="px-3 py-1.5 text-right">${formatDuration(run.duration_seconds)}</td>
                    <td class="px-3 py-1.5 text-right">${metricValue(run.metrics_summary_json, 'http_req_duration.avg')} ms</td>
                    <td class="px-3 py-1.5 text-right">${metricValue(run.metrics_summary_json, 'http_req_duration.p95')} ms</td>
                    <td class="px-3 py-1.5 text-right">${metricValue(run.metrics_summary_json, 'iterations')}</td>
                    <td class="px-3 py-1.5 text-[var(--text-muted)]">${formatDate(run.created_at)}</td>
                    <td class="px-3 py-1.5 text-[var(--text-muted)]">${escapeHtml(run.creator_name || '—')}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}
