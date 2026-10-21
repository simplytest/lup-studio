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
  editingCriteriaId = null,
  isCreatingCriteria = false,
  isEditing = false
}) {
  const activeEditId = editingCriteriaId || (isEditing && selectedCriteria ? selectedCriteria.id : null);
  const activeIsCreating = isCreatingCriteria || (isEditing && selectedCriteria && !selectedCriteria.id);

  return `
    <div class="space-y-6 animate-fadeIn">
      ${renderTestCriteriaTableTemplate({
        criteriaList,
        selectedCriteria,
        editingCriteriaId: activeEditId,
        isCreatingCriteria: activeIsCreating
      })}
    </div>
  `;
}

export function renderTestCriteriaTableTemplate({
  criteriaList = [],
  selectedCriteria = null,
  editingCriteriaId = null,
  isCreatingCriteria = false
}) {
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
            Definieren Sie Lastklassen (Spike, Stress, Baseline, Soak, Skalierbarkeit) mit Ziel-VUs, Durchsatz (RPS) und Abbruchkriterien. Klicke auf eine Zeile oder das Stift-Symbol, um Werte direkt inline zu bearbeiten.
          </p>
        </div>
        <div class="flex items-center gap-2">
          <button id="btn-create-criteria" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Neues Lastprofil / Ziel</span>
          </button>
        </div>
      </div>

      <!-- LASTPROFILE TABELLE (MASTER VIEW) -->
      <div class="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xs">
        <table class="w-full text-left text-xs text-[var(--text-main)] border-collapse">
          <thead>
            <tr class="border-b border-[var(--border-color)] bg-[var(--bg-subtle)]/80 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
              <th class="py-2.5 px-3 font-semibold min-w-[200px]">Lastprofil &amp; Beschreibung</th>
              <th class="py-2.5 px-3 font-semibold text-center min-w-[90px]">Typ</th>
              <th class="py-2.5 px-3 font-semibold text-right min-w-[80px]">Ziel-VUs</th>
              <th class="py-2.5 px-3 font-semibold text-center min-w-[80px]">Ramp-Up</th>
              <th class="py-2.5 px-3 font-semibold text-center min-w-[80px]">Dauer</th>
              <th class="py-2.5 px-3 font-semibold text-right min-w-[100px]">Ziel-RPS</th>
              <th class="py-2.5 px-3 font-semibold text-right min-w-[130px]">LuP-SLA (p95) <span class="font-sans normal-case text-[9px] text-[var(--text-muted)]">(opt.)</span></th>
              <th class="py-2.5 px-3 font-semibold text-right min-w-[90px]">Max. Fehler</th>
              <th class="py-2.5 px-3 font-semibold text-center min-w-[150px]">Aktionen</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border-color)]/60">
            ${isCreatingCriteria ? renderTestCriteriaInlineRow({
              criteria: {
                id: '',
                name: '',
                type: 'load',
                target_vus: 500,
                ramp_up: '2m',
                duration: '15m',
                target_rps: 1000,
                p95_limit_ms: null,
                max_error_pct: 0.5,
                description: ''
              },
              isNew: true
            }) : ''}
            ${criteriaList.length === 0 && !isCreatingCriteria ? `
              <tr>
                <td colspan="9" class="py-8 text-center text-[11px] text-[var(--text-muted)] italic">
                  Keine Lastprofile hinterlegt. Klicken Sie auf &bdquo;Neues Lastprofil / Ziel&ldquo;.
                </td>
              </tr>
            ` : criteriaList.map(item => {
              if (String(editingCriteriaId) === String(item.id)) {
                return renderTestCriteriaInlineRow({ criteria: item, isNew: false });
              }
              const isSelected = selectedCriteria && String(selectedCriteria.id) === String(item.id);
              const typeBadgeClass = getTypeBadge(item.type);
              return `
                <tr class="criteria-table-row group hover:bg-[var(--bg-hover)] transition cursor-pointer ${isSelected ? 'bg-indigo-500/10 font-medium border-l-2 border-indigo-500' : ''}" data-criteria-id="${item.id}">
                  <td class="py-2.5 px-3">
                    <div class="font-bold text-[var(--text-main)] group-hover:text-indigo-400 transition flex items-center gap-1.5">
                      <span>${escapeHtml(item.name)}</span>
                      ${isSelected ? '<span class="text-[9px] text-indigo-400 font-mono">(Aktiv)</span>' : ''}
                    </div>
                    ${item.description ? `
                      <div class="text-[10px] text-[var(--text-muted)] line-clamp-1 max-w-sm mt-0.5">
                        ${escapeHtml(item.description)}
                      </div>
                    ` : ''}
                  </td>
                  <td class="py-2.5 px-3 text-center">
                    <span class="badge ${typeBadgeClass} uppercase font-mono text-[9px] font-bold tracking-wider">${escapeHtml(item.type || 'Test')}</span>
                  </td>
                  <td class="py-2.5 px-3 text-right font-mono font-bold text-indigo-400">
                    ${item.target_vus || 0}
                  </td>
                  <td class="py-2.5 px-3 text-center font-mono text-[11px]">
                    ${escapeHtml(item.ramp_up || '–')}
                  </td>
                  <td class="py-2.5 px-3 text-center font-mono text-[11px] font-semibold text-[var(--text-main)]">
                    ${escapeHtml(item.duration || '10m')}
                  </td>
                  <td class="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">
                    ${item.target_rps ? `${item.target_rps} rps` : '–'}
                  </td>
                  <td class="py-2.5 px-3 text-right font-mono text-[11px]">
                    ${item.p95_limit_ms ? `
                      <span class="text-amber-400 font-bold" title="Übergeordnetes LuP Lasttest-SLA (stärker als Transaktions-SLAs)">&le; ${item.p95_limit_ms}ms</span>
                    ` : `
                      <span class="text-[var(--text-muted)] italic text-[11px] font-sans" title="Kein übergeordnetes LuP-SLA – Transaktions-SLAs ziehen exklusiv">– (optional)</span>
                    `}
                  </td>
                  <td class="py-2.5 px-3 text-right font-mono text-[11px] text-rose-400">
                    &le; ${item.max_error_pct || 1.0}%
                  </td>
                  <td class="py-2.5 px-3 text-center" onclick="event.stopPropagation()">
                    <div class="flex items-center justify-center gap-1">
                      <button class="btn btn-icon btn-xs btn-edit-criteria text-slate-400 hover:text-white p-1 rounded" data-criteria-id="${item.id}" title="Bearbeiten">
                        <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                      </button>
                      <button class="btn btn-icon btn-xs btn-delete-criteria text-slate-400 hover:text-rose-400 p-1 rounded" data-criteria-id="${item.id}" title="Löschen">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      <!-- INFO-KACHEL: WIE TESTZIELE & LASTPROFILE GREIFEN -->
      <div class="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-color)] flex items-start gap-3.5 text-xs">
        <div class="p-2 rounded bg-amber-500/10 text-amber-500 shrink-0 mt-0.5">
          <i data-lucide="shield-check" class="w-5 h-5"></i>
        </div>
        <div class="space-y-1.5 leading-relaxed text-[var(--text-muted)]">
          <div class="font-bold text-[var(--text-main)] text-xs">
            Wie Testziele, Lastprofile und das übergeordnete LuP-SLA greifen:
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Makroskopische Laststeuerung (VUs, Ramp-Up, Dauer &amp; RPS):</strong> Jedes Profil definiert das äußere Lastszenario (wie viele gleichzeitige virtuelle Nutzer, in welcher Anstiegszeit und über welche Testdauer gefahren wird).
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">LuP-SLA Priorität (sticht Transaktions-SLAs):</strong> Wenn im Lastprofil ein <span class="font-mono text-amber-400 font-semibold">LuP-SLA (p95)</span> hinterlegt ist, fungiert dieser Wert als übergeordneter Gesamtschwellwert (<span class="font-mono text-indigo-400">http_req_duration</span>) für den gesamten Testlauf. Selbst wenn einzelne Transaktionen großzügigere Schwellwerte erlauben, bricht der Test ab bzw. schlägt fehl, sobald das übergeordnete LuP-SLA gerissen wird.
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Optionalität (Kein LuP-SLA):</strong> Bleibt das Feld <span class="italic text-[var(--text-main)]">LuP-SLA</span> leer, zieht kein generischer Gesamtschwellwert. Es gelten dann ausschließlich die feingranularen Schwellwerte der einzelnen Transaktions- und Request-SLA-Klassen (<span class="font-mono text-indigo-400">group_duration</span> und <span class="font-mono text-indigo-400">sla_class</span>).
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Globale Fehlerrate (Max. Fehler %):</strong> Legt die maximale prozentuale Fehlerrate über alle HTTP-Requests fest (<span class="font-mono text-indigo-400">http_req_failed</span>). Wird dieser Wert überschritten (z. B. durch 5xx-Serverfehler oder Timeouts), gilt der Lasttest als nicht bestanden.
          </div>
          <div>
            • <strong class="text-[var(--text-main)]">Lastprofil-Typen im Vergleich:</strong>
            <span class="inline-block mt-0.5 space-x-1">
              <span class="badge badge-emerald text-[9px] uppercase font-mono font-bold">LOAD</span> <span class="text-[11px]">Normalbetrieb &amp; Baseline</span> &bull;
              <span class="badge badge-rose text-[9px] uppercase font-mono font-bold">STRESS</span> <span class="text-[11px]">Brechpunkt &amp; Überlastverhalten</span> &bull;
              <span class="badge badge-amber text-[9px] uppercase font-mono font-bold">SPIKE</span> <span class="text-[11px]">Extremer Laststoß (Flash-Sales)</span> &bull;
              <span class="badge badge-indigo text-[9px] uppercase font-mono font-bold">SOAK</span> <span class="text-[11px]">Langzeitstabilität &amp; Memory-Leaks</span> &bull;
              <span class="badge badge-purple text-[9px] uppercase font-mono font-bold">SCALABILITY</span> <span class="text-[11px]">Stufenweiser Ausbau (Auto-Scaling)</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderTestCriteriaInlineRow({ criteria = {}, isNew = false }) {
  const name = escapeHtml(criteria.name || '');
  const description = escapeHtml(criteria.description || '');
  const type = criteria.type || 'load';
  const rampUp = escapeHtml(criteria.ramp_up || '2m');
  const duration = escapeHtml(criteria.duration || '15m');

  return `
    <tr class="bg-[var(--bg-subtle)]/80 border-l-2 border-indigo-500 transition criteria-inline-edit-row" data-criteria-edit-id="${criteria.id || 'new'}">
      <!-- LASTPROFIL & BESCHREIBUNG -->
      <td class="py-2 px-3">
        <div class="w-full min-w-[190px] space-y-1">
          <input type="text" class="field-inline-crit-name w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2 py-1 text-xs font-bold focus:outline-none focus:border-indigo-500" value="${name}" placeholder="z. B. Standard Lasttest" autofocus>
          <input type="text" class="field-inline-crit-desc w-full bg-[var(--field-bg)] border border-[var(--border-color)]/60 text-[var(--text-muted)] rounded px-2 py-0.5 text-[10px] focus:outline-none focus:border-indigo-500" value="${description}" placeholder="Beschreibung (optional)">
        </div>
      </td>

      <!-- TYP -->
      <td class="py-2 px-3 text-center">
        <select class="field-inline-crit-type bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-1.5 py-1 text-[10px] font-mono uppercase font-bold focus:outline-none focus:border-indigo-500 cursor-pointer">
          <option value="load" ${type === 'load' ? 'selected' : ''}>LOAD</option>
          <option value="stress" ${type === 'stress' ? 'selected' : ''}>STRESS</option>
          <option value="spike" ${type === 'spike' ? 'selected' : ''}>SPIKE</option>
          <option value="soak" ${type === 'soak' ? 'selected' : ''}>SOAK</option>
          <option value="scalability" ${type === 'scalability' ? 'selected' : ''}>SCALABILITY</option>
          <option value="smoke" ${type === 'smoke' ? 'selected' : ''}>SMOKE</option>
        </select>
      </td>

      <!-- ZIEL-VUS -->
      <td class="py-2 px-3 text-right">
        <input type="number" min="1" max="100000" class="field-inline-crit-vus w-20 bg-[var(--field-bg)] border border-[var(--field-border)] text-indigo-400 font-bold rounded px-1.5 py-1 text-xs font-mono text-right focus:outline-none focus:border-indigo-500" value="${criteria.target_vus || 500}" placeholder="500">
      </td>

      <!-- RAMP-UP -->
      <td class="py-2 px-3 text-center">
        <input type="text" class="field-inline-crit-ramp w-16 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:border-indigo-500" value="${rampUp}" placeholder="2m">
      </td>

      <!-- DAUER -->
      <td class="py-2 px-3 text-center">
        <input type="text" class="field-inline-crit-duration w-16 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] font-semibold rounded px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:border-indigo-500" value="${duration}" placeholder="15m">
      </td>

      <!-- ZIEL-RPS -->
      <td class="py-2 px-3 text-right">
        <div class="flex items-center justify-end gap-1">
          <input type="number" min="1" class="field-inline-crit-rps w-18 bg-[var(--field-bg)] border border-[var(--field-border)] text-emerald-400 font-bold rounded px-1.5 py-1 text-xs font-mono text-right focus:outline-none focus:border-indigo-500" value="${criteria.target_rps || 1000}" placeholder="1000">
          <span class="text-[var(--text-muted)] text-[10px]">rps</span>
        </div>
      </td>

      <!-- SLA (P95) -->
      <td class="py-2 px-3 text-right">
        <div class="flex items-center justify-end gap-1 font-mono text-[11px]">
          <span class="text-[var(--text-muted)]">&le;</span>
          <input type="number" min="10" class="field-inline-crit-p95 w-20 bg-[var(--field-bg)] border border-[var(--field-border)] text-amber-400 font-semibold rounded px-1.5 py-1 text-xs font-mono text-right focus:outline-none focus:border-indigo-500" value="${criteria.p95_limit_ms ? criteria.p95_limit_ms : ''}" placeholder="opt. (ms)" title="Optional: Übergeordnetes LuP-SLA. Wenn gesetzt, ist es übergeordnet &amp; stärker als Transaktions-SLAs. Leer lassen = Transaktions-SLAs ziehen exklusiv">
          <span class="text-[var(--text-muted)] text-[10px]">ms</span>
        </div>
      </td>

      <!-- MAX FEHLER -->
      <td class="py-2 px-3 text-right">
        <div class="flex items-center justify-end gap-1 font-mono text-[11px]">
          <span class="text-[var(--text-muted)]">&le;</span>
          <input type="number" step="0.1" min="0" max="100" class="field-inline-crit-error w-14 bg-[var(--field-bg)] border border-[var(--field-border)] text-rose-400 rounded px-1 py-1 text-xs font-mono text-right focus:outline-none focus:border-indigo-500" value="${criteria.max_error_pct !== undefined ? criteria.max_error_pct : 0.5}" placeholder="0.5">
          <span class="text-[var(--text-muted)] text-[10px]">%</span>
        </div>
      </td>

      <!-- AKTIONEN -->
      <td class="py-2 px-3 text-center whitespace-nowrap">
        <div class="flex items-center justify-center gap-1.5 shrink-0">
          <button class="btn btn-primary btn-xs btn-inline-save-crit px-2.5 py-1 rounded flex items-center gap-1 shadow-sm shrink-0" data-crit-id="${criteria.id || ''}" title="Speichern">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Speichern</span>
          </button>
          <button class="btn btn-secondary btn-xs btn-inline-cancel-crit px-2.5 py-1 rounded flex items-center gap-1 text-[var(--text-muted)] hover:text-white shrink-0" title="Abbrechen">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
            <span>Abbrechen</span>
          </button>
        </div>
      </td>
    </tr>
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
              <label class="block text-[10px] font-semibold text-[var(--text-muted)]">LuP Lasttest-SLA (p95 Reaktionszeit in ms) – Optional</label>
              <input type="number" id="criteria-p95" value="${criteria.p95_limit_ms ? criteria.p95_limit_ms : ''}" min="10" placeholder="Optional leer lassen (Transaktions-SLAs ziehen)" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2.5 py-1.5 text-xs font-mono">
              <span class="text-[9px] text-[var(--text-muted)]">Optional: Wenn gesetzt, gilt dieses LuP-SLA als übergeordneter Gesamtschwellwert für den Testlauf (stärker als Transaktions-SLAs). Leer = Transaktions-SLAs ziehen exklusiv.</span>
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
