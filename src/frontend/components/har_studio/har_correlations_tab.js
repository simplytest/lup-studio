/**
 * har_correlations_tab.js
 * Controller für das Korrelations- & Token-Regelsystem im HAR Studio.
 * Strikte Clean-Code-Trennung gemäß AGENTS.md Rule 1: Reiner Controller ohne Inline-HTML.
 */

import {
  getExtractorBadge,
  renderCorrelationsTabTemplate
} from './har_correlations_tab.template.js';

export { getExtractorBadge };

export function renderCorrelationsTab(view) {
  const q = (view.searchQuery || '').trim().toLowerCase();
  const allCorrs = view.getAllCorrelations();
  const correlations = q
    ? allCorrs.filter(c =>
        (c.token_name || '').toLowerCase().includes(q) ||
        (c.var_name || '').toLowerCase().includes(q) ||
        (c.source_url || '').toLowerCase().includes(q) ||
        (c.target_url || '').toLowerCase().includes(q) ||
        (c.extractor_type || '').toLowerCase().includes(q) ||
        (c.value_sample || '').toLowerCase().includes(q) ||
        (c.vendor || '').toLowerCase().includes(q)
      )
    : allCorrs;

  const activeCount = allCorrs.filter(c => view.approvedCorrelations.has(c.id)).length;

  return renderCorrelationsTabTemplate({
    allCorrs,
    correlations,
    activeCount,
    searchQuery: q,
    approvedIds: view.approvedCorrelations
  });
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

  view.container.querySelector('#btn-open-corr-rules-catalog')?.addEventListener('click', () => {
    if (window.app?.settingsView) {
      window.app.settingsView.activeCategory = 'correlation_rules';
    }
    if (window.app?.switchSidebarView) {
      window.app.switchSidebarView('settings');
    }
  });

  const openModalBtn =
    view.container.querySelector('#btn-add-correlation-rule') ||
    view.container.querySelector('#btn-add-first-rule');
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
