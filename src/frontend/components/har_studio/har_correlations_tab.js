/**
 * har_correlations_tab.js
 * Korrelations- & Token-Regelsystem Komponente für das HAR Studio.
 */

export function getExtractorBadge(type, escapeFn) {
  const esc = escapeFn || (s => s);
  switch (type) {
    case 'json_body':
    case 'json':
      return '<span class="badge badge-indigo">JSON Body</span>';
    case 'cookie':
      return '<span class="badge badge-amber">Cookie</span>';
    case 'header':
      return '<span class="badge badge-indigo">Response Header</span>';
    case 'regex':
    case 'regular_expression':
      return '<span class="badge badge-emerald">Regex</span>';
    case 'html_input':
      return '<span class="badge badge-rose">HTML CSRF</span>';
    default:
      return `<span class="badge badge-slate">${esc(type || 'Auto')}</span>`;
  }
}

export function renderCorrelationsTab(view) {
  const q = (view.searchQuery || '').trim().toLowerCase();
  const allCorrs = view.getAllCorrelations();
  const correlations = q ? allCorrs.filter(c => 
    (c.token_name || '').toLowerCase().includes(q) ||
    (c.var_name || '').toLowerCase().includes(q) ||
    (c.source_url || '').toLowerCase().includes(q) ||
    (c.target_url || '').toLowerCase().includes(q) ||
    (c.extractor_type || '').toLowerCase().includes(q) ||
    (c.value_sample || '').toLowerCase().includes(q)
  ) : allCorrs;

  const activeCount = allCorrs.filter(c => view.approvedCorrelations.has(c.id)).length;

  return `
    <div class="space-y-4 max-w-5xl mx-auto">
      <!-- HEADER REGEL-TOOLBAR -->
      <div class="panel p-4 flex items-center justify-between flex-wrap gap-3">
        <div>
          <div class="text-xs font-bold text-[var(--text-main)] mb-0.5 flex items-center space-x-2">
            <span>Korrelations- & Token-Regelsystem (Dynamic Correlation Rules)</span>
            <span class="badge badge-indigo font-bold">
              ${activeCount} von ${allCorrs.length} Regeln aktiv
            </span>
          </div>
          <div class="text-[11px] text-[var(--text-muted)]">
            Dynamische Tokens (JWT, CSRF, Session IDs), die der Server in Response A liefert, werden als JavaScript-Variablen extrahiert und in nachfolgenden Requests eingesetzt.
          </div>
        </div>

        <div class="flex items-center space-x-2 shrink-0">
          <button id="btn-activate-all-rules" class="btn btn-secondary btn-sm">
            Alle aktivieren
          </button>
          <button id="btn-deactivate-all-rules" class="btn btn-secondary btn-sm">
            Alle deaktivieren
          </button>
          <button id="btn-add-correlation-rule" class="btn btn-primary btn-sm">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Eigene Regel hinzufügen</span>
          </button>
        </div>
      </div>

      <!-- REGEL LISTE -->
      <div class="space-y-3">
        ${allCorrs.length === 0 ? `
          <div class="panel p-12 text-center text-[var(--text-muted)] space-y-3 max-w-lg mx-auto">
            <i data-lucide="key" class="w-10 h-10 mx-auto text-[var(--text-muted)] opacity-60"></i>
            <div class="text-sm font-semibold text-[var(--text-main)]">Keine Korrelationsregeln vorhanden</div>
            <div class="text-xs text-[var(--text-muted)]">Es wurden keine automatischen Tokens erkannt. Klicke auf <strong>"Eigene Regel hinzufügen"</strong>, um benutzerdefinierte JWT- oder Session-Tokens zu korrelieren.</div>
            <button id="btn-add-first-rule" class="btn btn-primary btn-sm mt-2">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Erste Regel definieren</span>
            </button>
          </div>
        ` : correlations.length === 0 ? `
          <div class="panel p-8 text-center text-[var(--text-muted)] text-xs">
            Keine Regeln passend zu "${view.escape(q)}" gefunden.
          </div>
        ` : correlations.map(c => {
          const isApproved = view.approvedCorrelations.has(c.id);
          const isCustom = c.is_custom === true;
          const extractorBadge = getExtractorBadge(c.extractor_type, view.escape);

          return `
            <div class="panel p-4 flex items-start justify-between space-x-4 transition shadow-sm ${!isApproved ? 'opacity-60' : ''}">
              <div class="flex items-start space-x-3.5 min-w-0 flex-1">
                <input type="checkbox" class="corr-chk mt-1 rounded tone-primary-fg focus:ring-0 cursor-pointer" data-corr-id="${c.id}" ${isApproved ? 'checked' : ''}>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center space-x-2 flex-wrap gap-y-1">
                    <span class="text-xs font-bold tone-warning-fg font-mono">${view.escape(c.token_name || c.var_name)}</span>
                    <span class="text-[var(--text-muted)]">→</span>
                    <span class="text-xs font-bold tone-success-fg font-mono">let ${view.escape(c.var_name)}</span>
                    ${extractorBadge}
                    ${isCustom ? '<span class="badge badge-indigo">Benutzerdefiniert</span>' : ''}
                    ${(c.locations || []).length > 0 ? `<span class="badge badge-slate">${c.locations.join(', ')}</span>` : ''}
                  </div>

                  <div class="text-[11px] text-[var(--text-muted)] mt-2 space-y-1 font-mono">
                    <div class="truncate">
                      <span class="text-[var(--text-muted)] font-sans font-semibold">1. Extrahiert aus:</span>
                      <span class="text-[var(--text-main)] ml-1 font-mono">${view.escape(c.source_url || 'Beliebiger Request')}</span>
                      ${c.extract_path ? `<span class="text-[var(--text-muted)] ml-1 font-mono">(Pfad: ${view.escape(c.extract_path)})</span>` : ''}
                    </div>
                    <div class="truncate">
                      <span class="text-[var(--text-muted)] font-sans font-semibold">2. Eingesetzt in:</span>
                      <span class="text-[var(--text-main)] ml-1 font-mono">${view.escape(c.target_url || 'Nachfolgende Requests')}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="text-right shrink-0 flex flex-col items-end space-y-2">
                <div>
                  <div class="text-[10px] text-[var(--text-muted)] font-mono">Beispielwert:</div>
                  <div class="text-[10px] text-[var(--text-main)] font-mono bg-[var(--bg-subtle)] px-2 py-0.5 rounded border border-[var(--border-color)] max-w-[200px] truncate" title="${view.escape(c.exact_value || c.value_sample || '')}">
                    ${view.escape(c.value_sample || c.exact_value || 'n/a')}
                  </div>
                </div>

                <div class="flex items-center space-x-1 pt-1">
                  <button class="btn btn-icon btn-edit-corr-rule" data-corr-id="${c.id}" title="Regel bearbeiten">
                    <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                  </button>
                  ${isCustom ? `
                    <button class="btn btn-icon btn-delete-corr-rule tone-danger-fg hover-tone-danger-fg" data-corr-id="${c.id}" title="Regel löschen">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    </button>
                  ` : ''}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

export function bindCorrelationsTabEvents(view) {
  if (!view.container) return;

  view.container.querySelectorAll('.corr-chk').forEach(chk => {
    chk.addEventListener('change', () => {
      const id = chk.getAttribute('data-corr-id');
      if (chk.checked) {
        view.approvedCorrelations.add(id);
      } else {
        view.approvedCorrelations.delete(id);
      }
      view.render();
    });
  });

  view.container.querySelector('#btn-activate-all-rules')?.addEventListener('click', () => {
    view.getAllCorrelations().forEach(c => view.approvedCorrelations.add(c.id));
    view.render();
  });

  view.container.querySelector('#btn-deactivate-all-rules')?.addEventListener('click', () => {
    view.approvedCorrelations.clear();
    view.render();
  });

  const openModalBtn = view.container.querySelector('#btn-add-correlation-rule') || view.container.querySelector('#btn-add-first-rule');
  if (openModalBtn) {
    openModalBtn.addEventListener('click', () => {
      view.editingRuleId = null;
      view.isRuleModalOpen = true;
      view.render();
    });
  }

  view.container.querySelectorAll('.btn-edit-corr-rule').forEach(btn => {
    btn.addEventListener('click', () => {
      view.editingRuleId = btn.getAttribute('data-corr-id');
      view.isRuleModalOpen = true;
      view.render();
    });
  });

  view.container.querySelectorAll('.btn-delete-corr-rule').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-corr-id');
      view.customCorrelations = view.customCorrelations.filter(c => c.id !== id);
      view.approvedCorrelations.delete(id);
      view.render();
    });
  });
}
