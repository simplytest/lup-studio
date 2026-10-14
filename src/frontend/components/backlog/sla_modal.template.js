/**
 * sla_modal.template.js
 * Reines HTML-Template für das SLA-Bearbeiten/Erstellen-Modal.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 */

export function renderSlaModalTemplate({
  isEdit = false,
  sla = null
}) {
  const name = escapeHtml(sla?.name || '');
  const description = escapeHtml(sla?.description || '');
  const color = escapeHtml(sla?.color || '#10b981');
  const isGlobal = sla ? !!sla.is_global : true;

  const m = sla?.metrics || {};
  const p90 = m.p90_ms || '';
  const p95 = m.p95_ms || '';
  const p99 = m.p99_ms || '';
  const avg = m.avg_ms || '';
  const max = m.max_ms || '';
  const ttfb = m.ttfb_p95_ms || '';

  const t = sla?.tolerance || {};
  const consecutive = t.consecutive_breaches !== undefined ? t.consecutive_breaches : 3;
  const warmup = t.warmup_grace_seconds !== undefined ? t.warmup_grace_seconds : 15;
  const errorRate = t.error_rate_percent !== undefined ? t.error_rate_percent : 1.0;
  const abortOnBreach = !!t.abort_on_breach;

  return `
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans select-none animate-fadeIn">
      <div class="w-full max-w-lg bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl overflow-hidden flex flex-col text-[var(--text-main)]">
        
        <!-- HEADER -->
        <div class="px-5 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-7 h-7 rounded-lg bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-500">
              <i data-lucide="shield" class="w-4 h-4"></i>
            </div>
            <div>
              <h2 class="text-xs font-bold text-[var(--text-main)] tracking-wide uppercase">
                ${isEdit ? 'SLA-Klasse bearbeiten' : 'Neue SLA-Klasse definieren'}
              </h2>
              <div class="text-[10px] text-[var(--text-muted)]">Zentral in der PostgreSQL-Datenbank gespeichert</div>
            </div>
          </div>
          <button id="btn-close-sla-modal" class="p-1 hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] rounded transition" title="Schließen">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- FORM BODY -->
        <div class="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          
          <!-- 1. NAME & FARBE -->
          <div class="grid grid-cols-4 gap-3">
            <div class="col-span-3 space-y-1">
              <label class="block text-[11px] font-semibold text-[var(--text-main)]">Name der SLA-Klasse *</label>
              <input type="text" 
                     id="sla-name" 
                     value="${name}" 
                     placeholder="z. B. Gold (Kritische Kern-APIs)" 
                     class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-orange-500 transition font-sans">
            </div>
            <div class="space-y-1">
              <label class="block text-[11px] font-semibold text-[var(--text-main)]">Farbe</label>
              <div class="flex items-center gap-2">
                <input type="color" 
                       id="sla-color" 
                       value="${color}" 
                       class="w-8 h-8 rounded border border-[var(--border-color)] bg-transparent cursor-pointer">
              </div>
            </div>
          </div>

          <!-- 2. BESCHREIBUNG -->
          <div class="space-y-1">
            <label class="block text-[11px] font-semibold text-[var(--text-main)]">Beschreibung / Anwendungsbereich</label>
            <input type="text" 
                   id="sla-description" 
                   value="${description}" 
                   placeholder="z. B. Authentifizierung, Warenkorb, Zahlungs-Gateways..." 
                   class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-orange-500 transition font-sans">
          </div>

          <!-- 3. SCOPE (GELTUNGSBEREICH) & PROJEKTÜBERGREIFEND -->
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="block text-[11px] font-semibold text-[var(--text-main)]">Geltungsbereich (Scope)</label>
              <select id="sla-scope" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-orange-500 font-sans">
                <option value="both" ${(m.scope === 'both' || !m.scope) ? 'selected' : ''}>Universell (Transaktionen & Requests)</option>
                <option value="transaction" ${m.scope === 'transaction' ? 'selected' : ''}>Transaktionen (group_duration)</option>
                <option value="request" ${m.scope === 'request' ? 'selected' : ''}>HTTP-Requests (http_req_duration)</option>
              </select>
            </div>
            <div class="flex items-center pt-5">
              <label class="inline-flex items-center gap-2 cursor-pointer text-xs text-[var(--text-main)] font-semibold">
                <input type="checkbox" 
                       id="sla-is-global" 
                       ${isGlobal ? 'checked' : ''} 
                       class="w-4 h-4 rounded border-[var(--field-border)] bg-[var(--field-bg)] text-orange-500 accent-orange-500 cursor-pointer">
                <span>Projektübergreifend</span>
              </label>
            </div>
          </div>

          <!-- 4. PERZENTILE & REAKTIONSZEITEN -->
          <div class="space-y-2 pt-1 border-t border-[var(--border-color)]">
            <div class="font-bold text-[var(--text-main)] text-[11px] uppercase tracking-wider flex items-center gap-1.5">
              <i data-lucide="clock" class="w-3.5 h-3.5 text-emerald-400"></i>
              <span>Reaktionszeiten & Perzentile (in ms)</span>
            </div>
            
            <div class="grid grid-cols-3 gap-2.5">
              <div class="space-y-1">
                <label class="block text-[10px] font-mono text-[var(--text-muted)]">p(90) Ziel</label>
                <input type="number" 
                       id="sla-p90" 
                       value="${p90}" 
                       placeholder="z.B. 300" 
                       class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-orange-500">
              </div>
              <div class="space-y-1">
                <label class="block text-[10px] font-mono font-semibold text-emerald-400">p(95) Ziel (Core)</label>
                <input type="number" 
                       id="sla-p95" 
                       value="${p95}" 
                       placeholder="z.B. 500" 
                       class="w-full bg-[var(--field-bg)] border border-emerald-500/40 text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-emerald-500 font-bold">
              </div>
              <div class="space-y-1">
                <label class="block text-[10px] font-mono text-[var(--text-muted)]">p(99) Ziel</label>
                <input type="number" 
                       id="sla-p99" 
                       value="${p99}" 
                       placeholder="z.B. 800" 
                       class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-orange-500">
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2.5 pt-1">
              <div class="space-y-1">
                <label class="block text-[10px] font-mono text-[var(--text-muted)]">Maximalzeit (Max)</label>
                <input type="number" 
                       id="sla-max" 
                       value="${max}" 
                       placeholder="z.B. 1500" 
                       class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-orange-500">
              </div>
              <div class="space-y-1">
                <label class="block text-[10px] font-mono text-[var(--text-muted)]">Durchschnitt (Avg)</label>
                <input type="number" 
                       id="sla-avg" 
                       value="${avg}" 
                       placeholder="z.B. 250" 
                       class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-orange-500">
              </div>
              <div class="space-y-1">
                <label class="block text-[10px] font-mono text-[var(--text-muted)]">TTFB Server (p95)</label>
                <input type="number" 
                       id="sla-ttfb" 
                       value="${ttfb}" 
                       placeholder="z.B. 200" 
                       class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-orange-500">
              </div>
            </div>
          </div>

          <!-- 5. UNSCHÄRFE & SPIKE-TOLERANZ -->
          <div class="space-y-2 pt-2 border-t border-[var(--border-color)]">
            <div class="font-bold text-[var(--text-main)] text-[11px] uppercase tracking-wider flex items-center gap-1.5">
              <i data-lucide="sliders" class="w-3.5 h-3.5 text-amber-500"></i>
              <span>Unschärfe & Spike-Toleranz (Flapping-Schutz)</span>
            </div>

            <div class="grid grid-cols-3 gap-2.5">
              <div class="space-y-1">
                <label class="block text-[10px] font-medium text-[var(--text-main)]">Fehlerrate Max (%)</label>
                <input type="number" 
                       id="sla-error-rate" 
                       value="${errorRate}" 
                       step="0.1" 
                       min="0" 
                       max="100" 
                       class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-orange-500">
                <p class="text-[9px] text-[var(--text-muted)]">z.B. 1.0 = max 1% Fehler</p>
              </div>

              <div class="space-y-1">
                <label class="block text-[10px] font-medium text-[var(--text-main)]">Consecutive Breaches</label>
                <input type="number" 
                       id="sla-consecutive" 
                       value="${consecutive}" 
                       min="1" 
                       max="10" 
                       class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-orange-500">
                <p class="text-[9px] text-[var(--text-muted)]">Zyklen in Folge über SLA</p>
              </div>

              <div class="space-y-1">
                <label class="block text-[10px] font-medium text-[var(--text-main)]">Warmup Grace (s)</label>
                <input type="number" 
                       id="sla-warmup" 
                       value="${warmup}" 
                       min="0" 
                       class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-orange-500">
                <p class="text-[9px] text-[var(--text-muted)]">Schonfrist ohne Abbruch</p>
              </div>
            </div>

            <div class="pt-1">
              <label class="inline-flex items-center gap-2 cursor-pointer text-xs text-[var(--text-main)]">
                <input type="checkbox" 
                       id="sla-abort-on-breach" 
                       ${abortOnBreach ? 'checked' : ''} 
                       class="w-4 h-4 rounded border-[var(--field-border)] bg-[var(--field-bg)] text-rose-500 accent-rose-500 cursor-pointer">
                <span>Testlauf bei anhaltender Verletzung automatisch abbrechen (k6 abortOnFail)</span>
              </label>
            </div>
          </div>

        </div>

        <!-- FOOTER ACTIONS -->
        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
          <span class="text-[10px] text-[var(--text-muted)] font-mono">Gespeichert in PostgreSQL</span>
          <div class="flex items-center gap-2">
            <button id="btn-cancel-sla-modal" class="btn btn-secondary btn-sm">
              Abbrechen
            </button>
            <button id="btn-save-sla-modal" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow-sm">
              <i data-lucide="check" class="w-3.5 h-3.5"></i>
              <span>Speichern</span>
            </button>
          </div>
        </div>

      </div>
    </div>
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
