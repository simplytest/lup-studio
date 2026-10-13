/**
 * sla_tab.template.js
 * Reines HTML-Template für den SLA-Definitionen-Tab.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 * Verwendet Design System CSS-Variablen.
 */

export function renderSlaTabTemplate({
  slaClasses = [],
  isLoading = false,
  errorMessage = ''
}) {
  if (isLoading) {
    return `
      <div class="h-64 flex flex-col items-center justify-center space-y-3 text-[var(--text-muted)]">
        <i data-lucide="loader-2" class="w-6 h-6 animate-spin text-orange-500"></i>
        <div class="text-xs">Lade SLA-Klassen aus der Datenbank...</div>
      </div>
    `;
  }

  if (errorMessage) {
    return `
      <div class="p-4 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center justify-between">
        <div class="flex items-center gap-2">
          <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0"></i>
          <span>${escapeHtml(errorMessage)}</span>
        </div>
        <button id="btn-retry-slas" class="btn btn-secondary btn-xs">Erneut versuchen</button>
      </div>
    `;
  }

  return `
    <div class="space-y-6">
      <!-- HEADER & ACTIONS -->
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
            <span>SLA-Klassen & Schwellwerte</span>
            <span class="badge badge-slate text-[10px] px-2 py-0.5">${slaClasses.length} Klassen</span>
          </h3>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Zentral in der Datenbank verwaltet. Projektübergreifend wiederverwendbar für k6 & JMeter Instrumentierung.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button id="btn-create-sla" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Neue SLA-Klasse</span>
          </button>
        </div>
      </div>

      <!-- SLA-TABELLE -->
      <div class="border border-[var(--border-color)] rounded-lg bg-[var(--bg-surface)] overflow-hidden shadow-sm">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="bg-[var(--bg-subtle)] border-b border-[var(--border-color)] text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                <th class="py-2.5 px-3">Klasse / Name</th>
                <th class="py-2.5 px-3">Gültigkeit</th>
                <th class="py-2.5 px-3 font-mono">p(90)</th>
                <th class="py-2.5 px-3 font-mono">p(95)</th>
                <th class="py-2.5 px-3 font-mono">p(99)</th>
                <th class="py-2.5 px-3 font-mono">Max / Avg</th>
                <th class="py-2.5 px-3">Unschärfe / Toleranz</th>
                <th class="py-2.5 px-3 text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border-subtle)] font-sans">
              ${slaClasses.length === 0 ? `
                <tr>
                  <td colspan="8" class="text-center py-8 text-[var(--text-muted)] italic text-xs">
                    Keine SLA-Klassen definiert. Klicke auf "+ Neue SLA-Klasse", um Qualitätsziele festzulegen.
                  </td>
                </tr>
              ` : slaClasses.map(sla => renderSlaRow(sla)).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- INFO-KACHEL: UNSCHÄRFE & INSTRUMENTIERUNG -->
      <div class="p-4 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-color)] flex items-start gap-3.5 text-xs">
        <div class="p-2 rounded bg-amber-500/10 text-amber-500 shrink-0 mt-0.5">
          <i data-lucide="shield-check" class="w-5 h-5"></i>
        </div>
        <div class="space-y-1.5 leading-relaxed text-[var(--text-muted)]">
          <div class="font-bold text-[var(--text-main)] text-xs">
            Wie die Unschärfe und Schwellwerte in Lasttests greifen:
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Spike-Toleranz (Consecutive Breaches):</strong> Ein Test schlägt erst fehl, wenn der Schwellwert z. B. 3 aufeinanderfolgende Auswertungszyklen gerissen wird. Einzelne Kaltstarts oder GC-Pausen führen nicht zum Abbruch.
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Warmup-Grace:</strong> In den ersten z. B. 15 Sekunden nach Teststart werden Ausreißer toleriert, bis sich das Zielsystem eingependelt hat.
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Automatische Instrumentierung:</strong> Im HAR Studio & Generator weisen Sie Ihren Requests oder Transaktions-Gruppen einfach diese SLA-Klassen zu. Luprunner generiert daraus automatisch die passenden <span class="font-mono text-indigo-400">options.thresholds</span> in k6.
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderSlaRow(sla) {
  const m = sla.metrics || {};
  const t = sla.tolerance || {};
  const isGlobal = !!sla.is_global;
  const color = escapeHtml(sla.color || '#10b981');

  return `
    <tr class="hover:bg-[var(--bg-hover)] transition group">
      <!-- NAME & FARBE -->
      <td class="py-2.5 px-3">
        <div class="flex items-center gap-2.5 min-w-[180px]">
          <div class="w-3 h-3 rounded-full shrink-0 shadow-sm" style="background-color: ${color};"></div>
          <div>
            <div class="font-bold text-[var(--text-main)]">${escapeHtml(sla.name)}</div>
            ${sla.description ? `<div class="text-[10px] text-[var(--text-muted)] mt-0.5 line-clamp-1">${escapeHtml(sla.description)}</div>` : ''}
          </div>
        </div>
      </td>

      <!-- GÜLTIGKEIT -->
      <td class="py-2.5 px-3 whitespace-nowrap">
        ${isGlobal ? `
          <span class="badge border border-emerald-500/30 text-emerald-500 bg-emerald-500/10 text-[10px] px-1.5 py-0.5 flex items-center gap-1 w-fit">
            <i data-lucide="globe" class="w-3 h-3"></i>
            <span>Global</span>
          </span>
        ` : `
          <span class="badge border border-indigo-500/30 text-indigo-400 bg-indigo-500/10 text-[10px] px-1.5 py-0.5 flex items-center gap-1 w-fit">
            <i data-lucide="folder" class="w-3 h-3"></i>
            <span>Projekt</span>
          </span>
        `}
      </td>

      <!-- P90 -->
      <td class="py-2.5 px-3 font-mono font-medium text-[var(--text-main)] whitespace-nowrap">
        ${m.p90_ms ? `${m.p90_ms} ms` : '–'}
      </td>

      <!-- P95 -->
      <td class="py-2.5 px-3 font-mono font-semibold text-emerald-400 whitespace-nowrap">
        ${m.p95_ms ? `${m.p95_ms} ms` : '–'}
      </td>

      <!-- P99 -->
      <td class="py-2.5 px-3 font-mono font-medium text-[var(--text-main)] whitespace-nowrap">
        ${m.p99_ms ? `${m.p99_ms} ms` : '–'}
      </td>

      <!-- MAX / AVG -->
      <td class="py-2.5 px-3 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
        <div>Max: ${m.max_ms ? `${m.max_ms} ms` : '–'}</div>
        <div class="text-[10px]">Avg: ${m.avg_ms ? `${m.avg_ms} ms` : '–'}</div>
      </td>

      <!-- UNSCHÄRFE / TOLERANZ -->
      <td class="py-2.5 px-3 text-[11px] text-[var(--text-muted)] whitespace-nowrap">
        <div class="flex items-center gap-1.5">
          <span class="badge badge-slate text-[10px] px-1.5 py-0.2" title="Wiederholte Schwellwertverletzungen bis Abbruch">
            ${t.consecutive_breaches || 3}x Consecutive
          </span>
          <span class="badge badge-slate text-[10px] px-1.5 py-0.2" title="Warmup Schonfrist">
            ${t.warmup_grace_seconds || 15}s Grace
          </span>
        </div>
      </td>

      <!-- AKTIONEN -->
      <td class="py-2.5 px-3 text-right whitespace-nowrap">
        <div class="flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100 transition">
          <button class="btn btn-icon btn-xs btn-edit-sla p-1 text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)] rounded" 
                  data-sla-id="${escapeHtml(sla.id)}" 
                  title="SLA-Klasse bearbeiten">
            <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
          </button>
          <button class="btn btn-icon btn-xs btn-delete-sla p-1 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded" 
                  data-sla-id="${escapeHtml(sla.id)}" 
                  data-sla-name="${escapeHtml(sla.name)}" 
                  title="SLA-Klasse löschen">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </td>
    </tr>
  `;
}

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
