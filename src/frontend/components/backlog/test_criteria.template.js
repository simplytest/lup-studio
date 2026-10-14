/**
 * test_criteria.template.js
 * Reine HTML-Templates für Testziele, Lastprofile & Kriterien (Spike, Stress, Load, Soak etc.).
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 */

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderTestCriteriaTabTemplate({
  criteriaList = [],
  selectedCriteria = null,
  isEditing = false
}) {
  if (isEditing && selectedCriteria) {
    return renderTestCriteriaEditorTemplate({ criteria: selectedCriteria, isNew: !selectedCriteria.id });
  }

  return renderTestCriteriaOverviewTemplate({ criteriaList });
}

export function renderTestCriteriaOverviewTemplate({ criteriaList = [] }) {
  return `
    <div class="space-y-6 animate-fadeIn">
      <!-- HEADER & ACTIONS -->
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
            <span>Testziele, Lastprofile &amp; Kriterien</span>
            <span class="badge badge-slate text-[10px] px-2 py-0.5">${criteriaList.length} Profile</span>
          </h3>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Definieren Sie Lastklassen (Spike, Stress, Baseline, Soak, Skalierbarkeit) mit Ziel-VUs, Durchsatz (RPS) und Abbruchkriterien.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button id="btn-create-criteria" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Neues Lastprofil / Ziel</span>
          </button>
        </div>
      </div>

      <!-- KARTEN-GRID ALLER PROFILE -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        ${criteriaList.map(item => {
          const typeBadgeClass = getTypeBadge(item.type);
          return `
            <div class="criteria-card group p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-indigo-500/50 transition cursor-pointer flex flex-col justify-between shadow-xs" data-criteria-id="${item.id}">
              <div class="space-y-3">
                <div class="flex items-center justify-between">
                  <span class="badge ${typeBadgeClass} uppercase font-mono text-[9px] font-bold tracking-wider">${escapeHtml(item.type || 'Test')}</span>
                  <div class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                    <button class="btn btn-icon btn-xs btn-edit-criteria text-slate-400 hover:text-white" data-criteria-id="${item.id}" title="Bearbeiten">
                      <i data-lucide="edit-2" class="w-3 h-3"></i>
                    </button>
                    <button class="btn btn-icon btn-xs btn-delete-criteria text-slate-400 hover:text-rose-400" data-criteria-id="${item.id}" title="Löschen">
                      <i data-lucide="trash-2" class="w-3 h-3"></i>
                    </button>
                  </div>
                </div>

                <div>
                  <h4 class="text-xs font-bold text-[var(--text-main)] group-hover:text-indigo-400 transition truncate">${escapeHtml(item.name)}</h4>
                  <p class="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-1 leading-relaxed">
                    ${escapeHtml(item.description || 'Keine Beschreibung hinterlegt.')}
                  </p>
                </div>

                <!-- KENNZAHLEN KACHELN -->
                <div class="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-color)]/60 text-center font-mono">
                  <div class="p-1.5 rounded bg-[var(--bg-subtle)]">
                    <div class="text-[9px] uppercase text-[var(--text-muted)]">Ziel-VUs</div>
                    <div class="text-xs font-bold text-indigo-400">${item.target_vus || 0}</div>
                  </div>
                  <div class="p-1.5 rounded bg-[var(--bg-subtle)]">
                    <div class="text-[9px] uppercase text-[var(--text-muted)]">Ramp / Dauer</div>
                    <div class="text-xs font-semibold text-[var(--text-main)] truncate">${item.duration || '10m'}</div>
                  </div>
                  <div class="p-1.5 rounded bg-[var(--bg-subtle)]">
                    <div class="text-[9px] uppercase text-[var(--text-muted)]">Durchsatz</div>
                    <div class="text-xs font-bold text-emerald-400">${item.target_rps ? `${item.target_rps} rps` : '–'}</div>
                  </div>
                </div>
              </div>

              <!-- FUSSZEILE -->
              <div class="pt-3 mt-3 border-t border-[var(--border-color)]/40 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                <span>p95: <strong class="text-slate-300 font-mono">≤ ${item.p95_limit_ms || 1000}ms</strong></span>
                <span>Fehler: <strong class="text-rose-400 font-mono">≤ ${item.max_error_pct || 1.0}%</strong></span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

export function renderTestCriteriaEditorTemplate({ criteria = {}, isNew = false }) {
  const name = escapeHtml(criteria.name || '');
  const type = criteria.type || 'load';
  const targetVus = criteria.target_vus || 500;
  const rampUp = escapeHtml(criteria.ramp_up || '1m');
  const duration = escapeHtml(criteria.duration || '15m');
  const targetRps = criteria.target_rps || 1000;
  const maxErrorPct = criteria.max_error_pct !== undefined ? criteria.max_error_pct : 1.0;
  const p95LimitMs = criteria.p95_limit_ms || 800;
  const description = escapeHtml(criteria.description || '');

  return `
    <div class="max-w-3xl mx-auto space-y-5 animate-fadeIn">
      <!-- HEADER MIT ZURÜCK BUTTON -->
      <div class="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
        <div class="flex items-center gap-2.5">
          <button id="btn-back-to-criteria" class="btn btn-secondary btn-xs flex items-center gap-1 text-[var(--text-muted)] hover:text-white">
            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            <span>Zurück zur Übersicht</span>
          </button>
          <span class="text-xs font-bold text-[var(--text-main)]">
            ${isNew ? 'Neues Lastprofil definieren' : `Lastprofil bearbeiten: ${name}`}
          </span>
        </div>
        <div class="flex items-center gap-2">
          ${!isNew ? `
            <button id="btn-delete-active-criteria" class="btn btn-secondary btn-sm text-rose-400 hover:bg-rose-500/10">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              <span>Löschen</span>
            </button>
          ` : ''}
          <button id="btn-save-criteria" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Profil Speichern</span>
          </button>
        </div>
      </div>

      <!-- FORMULAR FELDER -->
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-5 space-y-4">
        <!-- 1. NAME & TYP -->
        <div class="grid grid-cols-3 gap-4">
          <div class="col-span-2 space-y-1">
            <label class="block text-[11px] font-semibold text-[var(--text-main)]">Name des Lastprofils *</label>
            <input type="text" id="criteria-name" value="${name}" placeholder="z. B. Spike Test – Flash Sale Ansturm" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-indigo-500 font-sans">
          </div>
          <div class="space-y-1">
            <label class="block text-[11px] font-semibold text-[var(--text-main)]">Lasttest-Typ *</label>
            <select id="criteria-type" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-indigo-500 font-sans cursor-pointer">
              <option value="load" ${type === 'load' ? 'selected' : ''}>Standard Lasttest (Load)</option>
              <option value="stress" ${type === 'stress' ? 'selected' : ''}>Stresstest (Stress / Saturation)</option>
              <option value="spike" ${type === 'spike' ? 'selected' : ''}>Spiketext (Spike / Sudden Burst)</option>
              <option value="soak" ${type === 'soak' ? 'selected' : ''}>Dauertest (Soak / Endurance)</option>
              <option value="scalability" ${type === 'scalability' ? 'selected' : ''}>Skalierbarkeit (Scalability)</option>
              <option value="smoke" ${type === 'smoke' ? 'selected' : ''}>Smoke / Sanity Test</option>
            </select>
          </div>
        </div>

        <!-- 2. BESCHREIBUNG -->
        <div class="space-y-1">
          <label class="block text-[11px] font-semibold text-[var(--text-main)]">Beschreibung &amp; Zielsetzung</label>
          <textarea id="criteria-description" rows="2" placeholder="Beschreiben Sie Szenario, Erwartungshaltung und Zielsysteme..." class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-indigo-500 font-sans">${description}</textarea>
        </div>

        <!-- 3. LASTPARAMETER (VUs, DAUER, DURCHSATZ) -->
        <div class="pt-3 border-t border-[var(--border-color)]">
          <div class="font-bold text-[11px] uppercase tracking-wider text-indigo-400 mb-3">
            Last-Dimensionierung &amp; Phasen
          </div>
          <div class="grid grid-cols-4 gap-3">
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Ziel VUs (Gleichzeitige Nutzer)</label>
              <input type="number" id="criteria-vus" value="${targetVus}" min="1" max="100000" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Ramp-Up Zeit</label>
              <input type="text" id="criteria-rampup" value="${rampUp}" placeholder="z. B. 30s oder 2m" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Gesamte Testdauer</label>
              <input type="text" id="criteria-duration" value="${duration}" placeholder="z. B. 15m oder 2h" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Ziel-Durchsatz (RPS)</label>
              <input type="number" id="criteria-rps" value="${targetRps}" min="1" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
            </div>
          </div>
        </div>

        <!-- 4. ERFOLGSKRITERIEN (QUALITÄTSZIELE) -->
        <div class="pt-3 border-t border-[var(--border-color)]">
          <div class="font-bold text-[11px] uppercase tracking-wider text-emerald-400 mb-3">
            Akzeptanzkriterien &amp; Schwellwerte
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">Max. erlaubte Fehlerrate (%)</label>
              <input type="number" id="criteria-error-pct" value="${maxErrorPct}" step="0.1" min="0" max="100" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
              <span class="text-[9px] text-[var(--text-muted)]">Beispiel: 0.5% (mindestens 99.5% aller HTTP-Anfragen müssen 2xx/3xx sein)</span>
            </div>
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">p95 Reaktionszeit-Limit (ms)</label>
              <input type="number" id="criteria-p95" value="${p95LimitMs}" min="10" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
              <span class="text-[9px] text-[var(--text-muted)]">95% aller Anfragen müssen schneller als dieser Schwellwert sein</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function getTypeBadge(type) {
  switch (type) {
    case 'spike': return 'badge-amber';
    case 'stress': return 'badge-rose';
    case 'soak': return 'badge-indigo';
    case 'scalability': return 'badge-purple';
    case 'smoke': return 'badge-slate';
    case 'load':
    default:
      return 'badge-emerald';
  }
}
