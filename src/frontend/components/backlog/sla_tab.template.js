/**
 * sla_tab.template.js
 * Reines HTML-Template für den SLA-Definitionen-Tab inklusive Inline-Editor im Center-View.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 * Verwendet Design System CSS-Variablen (keine Modale!).
 */

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderSlaTabTemplate({
  slaClasses = [],
  selectedSla = null,
  editingSlaId = null,
  isCreatingSla = false,
  isEditing = false,
  isLoading = false,
  errorMessage = ''
}) {
  const activeEditId = editingSlaId || (isEditing && selectedSla ? selectedSla.id : null);
  const activeIsCreating = isCreatingSla || (isEditing && selectedSla && !selectedSla.id);

  return renderSlaOverviewTemplate({
    slaClasses,
    editingSlaId: activeEditId,
    isCreatingSla: activeIsCreating,
    isLoading,
    errorMessage
  });
}

export function renderSlaOverviewTemplate({
  slaClasses = [],
  editingSlaId = null,
  isCreatingSla = false,
  isLoading = false,
  errorMessage = ''
}) {
  if (isLoading) {
    return `
      <div class="h-64 flex flex-col items-center justify-center space-y-3 text-[var(--text-muted)] animate-fadeIn">
        <i data-lucide="loader-2" class="w-6 h-6 animate-spin text-orange-500"></i>
        <div class="text-xs">Lade SLA-Klassen aus der Datenbank...</div>
      </div>
    `;
  }

  if (errorMessage) {
    return `
      <div class="p-4 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center justify-between animate-fadeIn">
        <div class="flex items-center gap-2">
          <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0"></i>
          <span>${escapeHtml(errorMessage)}</span>
        </div>
        <button id="btn-retry-slas" class="btn btn-secondary btn-xs">Erneut versuchen</button>
      </div>
    `;
  }

  return `
    <div class="space-y-6 animate-fadeIn">
      <!-- HEADER & ACTIONS -->
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
            <span>SLA-Klassen &amp; Schwellwerte</span>
            <span class="badge badge-slate text-[10px] px-2 py-0.5">${slaClasses.length} Klassen</span>
          </h3>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Zentral in der PostgreSQL-Datenbank verwaltet. Klicke auf eine Zeile oder das Stift-Symbol, um Werte direkt inline zu bearbeiten.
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
      <div class="border border-[var(--border-color)] rounded-xl bg-[var(--bg-surface)] overflow-hidden shadow-xs">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="bg-[var(--bg-subtle)] border-b border-[var(--border-color)] text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                <th class="py-2.5 px-3 min-w-[200px]">Klasse / Name</th>
                <th class="py-2.5 px-3 min-w-[90px]">Gültigkeit</th>
                <th class="py-2.5 px-3 font-mono min-w-[80px]">p(90)</th>
                <th class="py-2.5 px-3 font-mono min-w-[80px]">p(95)</th>
                <th class="py-2.5 px-3 font-mono min-w-[80px]">p(99)</th>
                <th class="py-2.5 px-3 font-mono min-w-[140px]">Max / Avg</th>
                <th class="py-2.5 px-3 min-w-[130px]">Unschärfe / Toleranz</th>
                <th class="py-2.5 px-3 text-right min-w-[150px]">Aktionen</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border-subtle)] font-sans">
              ${isCreatingSla ? renderSlaInlineRow({
                sla: {
                  id: '',
                  name: '',
                  description: '',
                  color: '#10b981',
                  is_global: true,
                  metrics: { p90_ms: 400, p95_ms: 500, p99_ms: 1200, max_ms: 2000, avg_ms: 300 },
                  tolerance: { consecutive_breaches: 3, warmup_grace_seconds: 15 }
                },
                isNew: true
              }) : ''}
              ${slaClasses.length === 0 && !isCreatingSla ? `
                <tr>
                  <td colspan="8" class="text-center py-8 text-[var(--text-muted)] italic text-xs">
                    Keine SLA-Klassen definiert. Klicke auf "+ Neue SLA-Klasse", um Qualitätsziele festzulegen.
                  </td>
                </tr>
              ` : slaClasses.map(sla => String(editingSlaId) === String(sla.id) ? renderSlaInlineRow({ sla, isNew: false }) : renderSlaRow(sla)).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- INFO-KACHEL: UNSCHÄRFE & INSTRUMENTIERUNG -->
      <div class="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-color)] flex items-start gap-3.5 text-xs">
        <div class="p-2 rounded bg-amber-500/10 text-amber-500 shrink-0 mt-0.5">
          <i data-lucide="shield-check" class="w-5 h-5"></i>
        </div>
        <div class="space-y-1.5 leading-relaxed text-[var(--text-muted)]">
          <div class="font-bold text-[var(--text-main)] text-xs">
            Wie die Unschärfe und Schwellwerte in Lasttests greifen:
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Spike-Toleranz (Consecutive Breaches):</strong> Ein Test schlägt erst fehl, wenn der Schwellwert z. B. 3 aufeinanderfolgende Zyklen gerissen wird. Einzelne Kaltstarts führen nicht zum Abbruch.
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Warmup-Grace:</strong> In den ersten z. B. 15 Sekunden nach Teststart werden Ausreißer toleriert, bis sich das Zielsystem eingependelt hat.
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Automatische Instrumentierung:</strong> Im HAR Studio weisen Sie Ihren Requests oder Gruppen einfach diese SLA-Klassen zu. Luprunner generiert daraus automatisch die passenden <span class="font-mono text-indigo-400">options.thresholds</span> in k6.
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderSlaInlineRow({ sla = {}, isNew = false }) {
  const m = sla.metrics || {};
  const t = sla.tolerance || {};
  const isGlobal = sla.is_global !== undefined ? !!sla.is_global : true;
  const color = escapeHtml(sla.color || '#10b981');
  const name = escapeHtml(sla.name || '');
  const description = escapeHtml(sla.description || '');

  return `
    <tr class="bg-[var(--bg-subtle)]/80 border-l-2 border-orange-500 transition sla-inline-edit-row" data-sla-edit-id="${sla.id || 'new'}">
      <!-- NAME, FARBE & BESCHREIBUNG -->
      <td class="py-2 px-3">
        <div class="flex items-center gap-2">
          <input type="color" class="field-inline-sla-color w-6 h-6 p-0 border border-[var(--border-color)] rounded cursor-pointer shrink-0 bg-transparent" value="${color}" title="Farbe wählen">
          <div class="w-full min-w-[170px] space-y-1">
            <input type="text" class="field-inline-sla-name w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2 py-1 text-xs font-semibold focus:outline-none focus:border-orange-500" value="${name}" placeholder="z. B. Gold (Kritische Kern-APIs)" autofocus>
            <input type="text" class="field-inline-sla-desc w-full bg-[var(--field-bg)] border border-[var(--border-color)]/60 text-[var(--text-muted)] rounded px-2 py-0.5 text-[10px] focus:outline-none focus:border-orange-500" value="${description}" placeholder="Beschreibung (optional)">
          </div>
        </div>
      </td>

      <!-- GÜLTIGKEIT -->
      <td class="py-2 px-3">
        <select class="field-inline-sla-is-global bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-1.5 py-1 text-xs focus:outline-none focus:border-orange-500 font-sans cursor-pointer">
          <option value="true" ${isGlobal ? 'selected' : ''}>Global</option>
          <option value="false" ${!isGlobal ? 'selected' : ''}>Projekt</option>
        </select>
      </td>

      <!-- P90 -->
      <td class="py-2 px-3 font-mono">
        <div class="flex items-center gap-1">
          <span class="text-[var(--text-muted)] text-[11px]">&le;</span>
          <input type="number" min="1" class="field-inline-sla-p90 w-16 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-1.5 py-1 text-xs font-mono text-right focus:outline-none focus:border-orange-500" value="${m.p90_ms || ''}" placeholder="400">
          <span class="text-[var(--text-muted)] text-[10px]">ms</span>
        </div>
      </td>

      <!-- P95 -->
      <td class="py-2 px-3 font-mono">
        <div class="flex items-center gap-1">
          <span class="text-[var(--text-muted)] text-[11px]">&le;</span>
          <input type="number" min="1" class="field-inline-sla-p95 w-16 bg-[var(--field-bg)] border border-orange-500/70 text-orange-400 font-bold rounded px-1.5 py-1 text-xs font-mono text-right focus:outline-none focus:border-orange-500" value="${m.p95_ms || 500}" placeholder="500">
          <span class="text-[var(--text-muted)] text-[10px]">ms</span>
        </div>
      </td>

      <!-- P99 -->
      <td class="py-2 px-3 font-mono">
        <div class="flex items-center gap-1">
          <span class="text-[var(--text-muted)] text-[11px]">&le;</span>
          <input type="number" min="1" class="field-inline-sla-p99 w-16 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-1.5 py-1 text-xs font-mono text-right focus:outline-none focus:border-orange-500" value="${m.p99_ms || ''}" placeholder="1200">
          <span class="text-[var(--text-muted)] text-[10px]">ms</span>
        </div>
      </td>

      <!-- MAX / AVG -->
      <td class="py-2 px-3 font-mono">
        <div class="flex items-center gap-1 text-[11px]">
          <span class="text-[var(--text-muted)] text-[10px]">Max:</span>
          <input type="number" min="1" class="field-inline-sla-max w-14 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-1 py-1 text-xs font-mono text-right focus:outline-none focus:border-orange-500" value="${m.max_ms || ''}" placeholder="2000">
          <span class="text-[var(--text-muted)] text-[10px]">| Avg:</span>
          <input type="number" min="1" class="field-inline-sla-avg w-14 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-1 py-1 text-xs font-mono text-right focus:outline-none focus:border-orange-500" value="${m.avg_ms || ''}" placeholder="300">
        </div>
      </td>

      <!-- TOLERANZ -->
      <td class="py-2 px-3">
        <div class="flex items-center gap-1 text-[11px]">
          <input type="number" min="1" max="20" class="field-inline-sla-breaches w-11 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-1 py-1 text-xs font-mono text-center focus:outline-none focus:border-orange-500" value="${t.consecutive_breaches !== undefined ? t.consecutive_breaches : 3}" title="Consecutive Breaches" placeholder="3">
          <span class="text-[var(--text-muted)]">x</span>
          <input type="number" min="0" max="300" class="field-inline-sla-warmup w-13 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-1 py-1 text-xs font-mono text-center focus:outline-none focus:border-orange-500" value="${t.warmup_grace_seconds !== undefined ? t.warmup_grace_seconds : 15}" title="Warmup Sekunden" placeholder="15">
          <span class="text-[var(--text-muted)]">s</span>
        </div>
      </td>

      <!-- AKTIONEN -->
      <td class="py-2 px-3 text-right whitespace-nowrap">
        <div class="flex items-center justify-end gap-1.5 shrink-0">
          <button class="btn btn-primary btn-xs btn-inline-save-sla px-2.5 py-1 rounded flex items-center gap-1 shadow-sm shrink-0" data-sla-id="${sla.id || ''}" title="Speichern">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Speichern</span>
          </button>
          <button class="btn btn-secondary btn-xs btn-inline-cancel-sla px-2.5 py-1 rounded flex items-center gap-1 text-[var(--text-muted)] hover:text-white shrink-0" title="Abbrechen">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
            <span>Abbrechen</span>
          </button>
        </div>
      </td>
    </tr>
  `;
}

function renderSlaRow(sla) {
  const m = sla.metrics || {};
  const t = sla.tolerance || {};
  const isGlobal = !!sla.is_global;
  const color = escapeHtml(sla.color || '#10b981');

  return `
    <tr class="hover:bg-[var(--bg-hover)] transition group cursor-pointer" data-sla-row-id="${sla.id}">
      <!-- NAME & FARBE -->
      <td class="py-2.5 px-3">
        <div class="flex items-center gap-2.5 min-w-[180px]">
          <div class="w-3 h-3 rounded-full shrink-0 shadow-sm" style="background-color: ${color};"></div>
          <div>
            <div class="font-semibold text-[var(--text-main)] group-hover:text-orange-400 transition">${escapeHtml(sla.name)}</div>
            ${sla.description ? `<div class="text-[10px] text-[var(--text-muted)] truncate max-w-[240px]">${escapeHtml(sla.description)}</div>` : ''}
          </div>
        </div>
      </td>

      <!-- SCOPE -->
      <td class="py-2.5 px-3">
        <span class="badge ${isGlobal ? 'badge-indigo' : 'badge-emerald'} text-[10px]">
          ${isGlobal ? 'Global' : 'Projekt'}
        </span>
      </td>

      <!-- P90 -->
      <td class="py-2.5 px-3 font-mono text-[var(--text-main)]">
        ${m.p90_ms ? `≤ ${m.p90_ms} ms` : '–'}
      </td>

      <!-- P95 -->
      <td class="py-2.5 px-3 font-mono font-bold text-orange-400">
        ${m.p95_ms ? `≤ ${m.p95_ms} ms` : '–'}
      </td>

      <!-- P99 -->
      <td class="py-2.5 px-3 font-mono text-[var(--text-main)]">
        ${m.p99_ms ? `≤ ${m.p99_ms} ms` : '–'}
      </td>

      <!-- MAX / AVG -->
      <td class="py-2.5 px-3 font-mono text-[var(--text-muted)] text-[11px]">
        ${m.max_ms ? `Max: ${m.max_ms}ms` : ''}
        ${m.avg_ms ? ` | Avg: ${m.avg_ms}ms` : ''}
        ${!m.max_ms && !m.avg_ms ? '–' : ''}
      </td>

      <!-- TOLERANZ -->
      <td class="py-2.5 px-3 text-[11px] text-[var(--text-muted)]">
        <span class="inline-flex items-center gap-1">
          <i data-lucide="zap" class="w-3 h-3 text-amber-400"></i>
          <span>${t.consecutive_breaches !== undefined ? `${t.consecutive_breaches}x Breaches` : '3x'}</span>
          <span class="text-[10px] opacity-60">(${t.warmup_grace_seconds !== undefined ? `${t.warmup_grace_seconds}s Warmup` : '15s'})</span>
        </span>
      </td>

      <!-- AKTIONEN -->
      <td class="py-2.5 px-3 text-right" onclick="event.stopPropagation()">
        <div class="flex items-center justify-end gap-1">
          <button class="btn btn-icon btn-xs btn-edit-sla text-[var(--text-muted)] hover:text-white p-1 rounded" data-sla-id="${sla.id}" title="Bearbeiten">
            <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
          </button>
          <button class="btn btn-icon btn-xs btn-delete-sla text-[var(--text-muted)] hover:text-rose-400 p-1 rounded" data-sla-id="${sla.id}" data-sla-name="${escapeHtml(sla.name)}" title="Löschen">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </td>
    </tr>
  `;
}

export function renderSlaInlineEditorTemplate({ sla = {}, isNew = false, errorMessage = '' }) {
  const name = escapeHtml(sla.name || '');
  const description = escapeHtml(sla.description || '');
  const color = escapeHtml(sla.color || '#10b981');
  const isGlobal = sla.is_global !== undefined ? !!sla.is_global : true;

  const m = sla.metrics || {};
  const scope = m.scope || 'both';
  const p90 = m.p90_ms || '';
  const p95 = m.p95_ms || '';
  const p99 = m.p99_ms || '';
  const avg = m.avg_ms || '';
  const max = m.max_ms || '';
  const ttfb = m.ttfb_p95_ms || '';
  const errorRate = m.error_rate_pct !== undefined ? m.error_rate_pct : '';
  const minRequests = m.min_request_count !== undefined ? m.min_request_count : '';

  const t = sla.tolerance || {};
  const consecutive = t.consecutive_breaches !== undefined ? t.consecutive_breaches : 3;
  const warmup = t.warmup_grace_seconds !== undefined ? t.warmup_grace_seconds : 15;
  const abortOnBreach = !!t.abort_on_breach;

  return `
    <div class="max-w-3xl mx-auto space-y-5 animate-fadeIn">
      <!-- HEADER MIT ZURÜCK BUTTON -->
      <div class="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
        <div class="flex items-center gap-2.5">
          <button id="btn-back-to-sla-list" class="btn btn-secondary btn-xs flex items-center gap-1 text-[var(--text-muted)] hover:text-white">
            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            <span>Zurück zur Übersicht</span>
          </button>
          <span class="text-xs font-bold text-[var(--text-main)]">
            ${isNew ? 'Neue SLA-Klasse definieren' : `SLA-Klasse bearbeiten: ${name}`}
          </span>
        </div>
        <div class="flex items-center gap-2">
          ${!isNew ? `
            <button id="btn-delete-active-sla" class="btn btn-secondary btn-sm text-rose-400 hover:bg-rose-500/10" data-sla-id="${sla.id}">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              <span>Löschen</span>
            </button>
          ` : ''}
          <button id="btn-save-sla" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow" data-sla-id="${sla.id || ''}">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>SLA Speichern</span>
          </button>
        </div>
      </div>

      ${errorMessage ? `
        <div class="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
          ${escapeHtml(errorMessage)}
        </div>
      ` : ''}

      <!-- FORMULAR BODY -->
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-5 space-y-4 text-xs">
        <!-- 1. NAME & FARBE -->
        <div class="grid grid-cols-4 gap-3">
          <div class="col-span-3 space-y-1">
            <label class="block text-[11px] font-semibold text-[var(--text-main)]">Name der SLA-Klasse *</label>
            <input type="text" id="sla-name" value="${name}" placeholder="z. B. Gold (Kritische Kern-APIs)" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-orange-500 font-sans">
          </div>
          <div class="space-y-1">
            <label class="block text-[11px] font-semibold text-[var(--text-main)]">Farbe</label>
            <input type="color" id="sla-color" value="${color}" class="w-full h-8 rounded border border-[var(--border-color)] bg-transparent cursor-pointer">
          </div>
        </div>

        <!-- 2. BESCHREIBUNG -->
        <div class="space-y-1">
          <label class="block text-[11px] font-semibold text-[var(--text-main)]">Beschreibung / Anwendungsbereich</label>
          <input type="text" id="sla-description" value="${description}" placeholder="z. B. Authentifizierung, Warenkorb, Checkout-APIs..." class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-orange-500 font-sans">
        </div>

        <!-- 3. SCOPE (GELTUNGSBEREICH) & PROJEKTÜBERGREIFEND -->
        <div class="grid grid-cols-2 gap-3 p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-color)]">
          <div class="space-y-1">
            <label class="block text-[11px] font-semibold text-[var(--text-main)]">Geltungsbereich (Scope)</label>
            <select id="sla-scope" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-orange-500 font-sans">
              <option value="both" ${(scope === 'both' || !scope) ? 'selected' : ''}>Universell (Transaktionen & Requests)</option>
              <option value="transaction" ${scope === 'transaction' ? 'selected' : ''}>Transaktionen (group_duration)</option>
              <option value="request" ${scope === 'request' ? 'selected' : ''}>HTTP-Requests (http_req_duration)</option>
            </select>
            <p class="text-[10px] text-[var(--text-muted)]">Steuert, für welche k6 Metriken die Grenzwerte im Skript gelten</p>
          </div>
          <div class="space-y-1 flex flex-col justify-center">
            <label class="inline-flex items-center gap-2 cursor-pointer text-xs text-[var(--text-main)] font-semibold">
              <input type="checkbox" id="sla-is-global" ${isGlobal ? 'checked' : ''} class="w-4 h-4 rounded border-[var(--field-border)] text-orange-500 accent-orange-500 cursor-pointer">
              <span>Projektübergreifend verfügbar (Global)</span>
            </label>
            <p class="text-[10px] text-[var(--text-muted)] pl-6">
              Wenn aktiv, steht diese SLA-Klasse in allen Projekten Ihres Accounts zur Verfügung.
            </p>
          </div>
        </div>

        <!-- 4. PERZENTILE & REAKTIONSZEITEN -->
        <div class="pt-3 border-t border-[var(--border-color)]">
          <div class="font-bold text-[11px] uppercase tracking-wider text-orange-400 mb-3 flex items-center gap-1.5">
            <i data-lucide="gauge" class="w-3.5 h-3.5"></i>
            <span>Reaktionszeit-Schwellwerte (Perzentile in Millisekunden)</span>
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">p(90) Limit (ms)</label>
              <input type="number" id="sla-p90" value="${p90}" placeholder="z. B. 400" min="1" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-orange-400">p(95) Limit (ms) *</label>
              <input type="number" id="sla-p95" value="${p95}" placeholder="z. B. 500" min="1" class="w-full bg-[var(--field-bg)] border border-orange-500/50 text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">p(99) Limit (ms)</label>
              <input type="number" id="sla-p99" value="${p99}" placeholder="z. B. 1200" min="1" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
          </div>

          <div class="grid grid-cols-3 gap-3 mt-3">
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Max. Latenz Limit (ms)</label>
              <input type="number" id="sla-max" value="${max}" placeholder="z. B. 2500" min="1" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Durchschnittliche Latenz (Avg ms)</label>
              <input type="number" id="sla-avg" value="${avg}" placeholder="z. B. 300" min="1" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">TTFB Server Limit (p95 ms)</label>
              <input type="number" id="sla-ttfb" value="${ttfb}" placeholder="z. B. 200" min="1" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
          </div>
        </div>

        <!-- 5. FEHLERRATE & MIN REQUESTS -->
        <div class="pt-3 border-t border-[var(--border-color)] grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Max. Fehlerrate (%)</label>
            <input type="number" id="sla-error-rate" value="${errorRate}" step="0.1" min="0" max="100" placeholder="z. B. 1.0" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
          </div>
          <div class="space-y-1">
            <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Mindest-Request-Anzahl für Gültigkeit</label>
            <input type="number" id="sla-min-requests" value="${minRequests}" min="0" placeholder="z. B. 10" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
          </div>
        </div>

        <!-- 6. TOLERANZEN & UNSCHÄRFE -->
        <div class="pt-3 border-t border-[var(--border-color)] space-y-3">
          <div class="font-bold text-[11px] uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <i data-lucide="zap" class="w-3.5 h-3.5"></i>
            <span>Toleranzen &amp; Unschärfe-Filter</span>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Spike-Toleranz (Consecutive Breaches)</label>
              <input type="number" id="sla-consecutive-breaches" value="${consecutive}" min="1" max="20" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
              <span class="text-[9px] text-[var(--text-muted)]">Test scheitert erst bei N aufeinanderfolgenden Verletzungen</span>
            </div>
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Warmup-Grace (Sekunden)</label>
              <input type="number" id="sla-warmup-grace" value="${warmup}" min="0" max="300" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
              <span class="text-[9px] text-[var(--text-muted)]">Verletzungen in dieser Anfangsphase werden ignoriert (k6 delayAbortEval)</span>
            </div>
          </div>
          <div class="pt-1">
            <label class="inline-flex items-center gap-2 cursor-pointer text-xs text-[var(--text-main)]">
              <input type="checkbox" id="sla-abort-on-breach" ${abortOnBreach ? 'checked' : ''} class="w-4 h-4 rounded border-[var(--field-border)] bg-[var(--field-bg)] text-rose-500 accent-rose-500 cursor-pointer">
              <span>Testlauf bei anhaltender Verletzung automatisch abbrechen (k6 abortOnFail)</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  `;
}
