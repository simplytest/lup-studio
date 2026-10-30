/**
 * har_rule_modal.js
 * Controller für den Modal-Dialog zum Erstellen und Bearbeiten von Korrelations-Regeln.
 * Strikte Clean-Code-Trennung gemäß AGENTS.md Rule 1: Reiner Controller ohne Inline-HTML.
 */

import { renderRuleModalTemplate } from './har_rule_modal.template.js';
import {
  getAllCorrelationRules,
  extractValueWithCatalogRule,
  saveCustomRuleToLibrary
} from '../../../shared/flow/correlate/correlation_rules_catalog.js';

export function renderRuleModal(view) {
  const isEdit = !!view.editingRuleId;
  const rule = isEdit ? view.getAllCorrelations().find(r => r.id === view.editingRuleId) : null;
  const entries = view.analysis?.entries || [];
  const catalogRules = getAllCorrelationRules();

  return renderRuleModalTemplate({
    isEdit,
    rule,
    entries,
    catalogRules
  });
}

export function bindRuleModalEvents(view) {
  if (!view.container || !view.isRuleModalOpen) return;

  const closeModal = () => {
    view.isRuleModalOpen = false;
    view.editingRuleId = null;
    view.render();
  };

  view.container.querySelector('#btn-close-corr-modal')?.addEventListener('click', closeModal);
  view.container.querySelector('#btn-cancel-corr-modal')?.addEventListener('click', closeModal);
  view.container.querySelector('#corr-rule-modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'corr-rule-modal-backdrop') closeModal();
  });

  const typeSelect = view.container.querySelector('#modal-rule-extractor-type');
  const boundaryWrap = view.container.querySelector('#modal-rule-boundary-wrap');
  const pathWrap = view.container.querySelector('#modal-rule-path-wrap');
  if (typeSelect) {
    typeSelect.addEventListener('change', () => {
      const isBoundary = typeSelect.value === 'boundary';
      if (boundaryWrap) boundaryWrap.classList.toggle('hidden', !isBoundary);
      if (pathWrap) pathWrap.classList.toggle('hidden', isBoundary);
    });
  }

  // Katalog-Vorlage wählen -> Felder automatisch ausfüllen und gegen HAR-Entries testen
  const catalogSelect = view.container.querySelector('#modal-rule-catalog-select');
  if (catalogSelect) {
    catalogSelect.addEventListener('change', () => {
      const ruleId = catalogSelect.value;
      if (!ruleId) return;
      const catalogRules = getAllCorrelationRules();
      const tpl = catalogRules.find(r => r.id === ruleId);
      if (!tpl) return;

      const tokenInp = view.container.querySelector('#modal-rule-token-name');
      const varInp = view.container.querySelector('#modal-rule-var-name');
      const lbInp = view.container.querySelector('#modal-rule-left-boundary');
      const rbInp = view.container.querySelector('#modal-rule-right-boundary');
      const pathInp = view.container.querySelector('#modal-rule-extract-path');
      const srcSelect = view.container.querySelector('#modal-rule-source-url');
      const valInp = view.container.querySelector('#modal-rule-exact-value');
      const saveLibChk = view.container.querySelector('#modal-rule-save-to-library');

      if (tokenInp) tokenInp.value = tpl.name || tpl.varName;
      if (varInp) varInp.value = tpl.varName || '';
      if (typeSelect) {
        typeSelect.value = tpl.extractorType || 'boundary';
        const isBoundary = typeSelect.value === 'boundary';
        if (boundaryWrap) boundaryWrap.classList.toggle('hidden', !isBoundary);
        if (pathWrap) pathWrap.classList.toggle('hidden', isBoundary);
      }
      if (lbInp) lbInp.value = tpl.leftBoundary || '';
      if (rbInp) rbInp.value = tpl.rightBoundary || '';
      if (pathInp) pathInp.value = tpl.extractPath || '';
      if (saveLibChk) saveLibChk.checked = false; // Bereits im Katalog vorhanden

      // Automatisch in den HAR-Entries nach dem ersten Treffer suchen
      const entries = view.analysis?.entries || [];
      for (const entry of entries) {
        const resBody = entry.response_body || entry.response?.content?.text || '';
        const resHeaders = entry.response_headers || entry.response?.headers || [];
        const matchedVal = extractValueWithCatalogRule(tpl, resBody, resHeaders);
        if (matchedVal) {
          if (srcSelect) srcSelect.value = entry.url || '';
          if (valInp) valInp.value = matchedVal;
          break;
        }
      }
    });
  }

  const form = view.container.querySelector('#form-corr-rule');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();

      const tokenName = view.container.querySelector('#modal-rule-token-name')?.value.trim();
      let varName = view.container.querySelector('#modal-rule-var-name')?.value.trim().replace(/[^a-zA-Z0-9_]/g, '_');
      if (!varName) varName = 'custom_token';
      const extractorType = view.container.querySelector('#modal-rule-extractor-type')?.value || 'json_body';
      const leftBoundary = view.container.querySelector('#modal-rule-left-boundary')?.value || '';
      const rightBoundary = view.container.querySelector('#modal-rule-right-boundary')?.value || '';
      const extractPath = view.container.querySelector('#modal-rule-extract-path')?.value.trim() || '';
      const sourceUrl = view.container.querySelector('#modal-rule-source-url')?.value.trim() || '';
      const exactValue = view.container.querySelector('#modal-rule-exact-value')?.value.trim() || '';
      const saveToLibrary = !!view.container.querySelector('#modal-rule-save-to-library')?.checked;

      if (saveToLibrary) {
        saveCustomRuleToLibrary({
          name: tokenName || varName,
          vendor: 'custom',
          varName,
          extractorType,
          leftBoundary: extractorType === 'boundary' ? leftBoundary : '',
          rightBoundary: extractorType === 'boundary' ? rightBoundary : '',
          extractPath: extractorType === 'boundary' ? '' : extractPath,
          description: `Aus HAR Studio gespeichert (${sourceUrl || 'Auto'})`
        });
      }

      if (view.editingRuleId) {
        const rule = view.getAllCorrelations().find(r => r.id === view.editingRuleId);
        if (rule) {
          rule.token_name = tokenName;
          rule.var_name = varName;
          rule.extractor_type = extractorType;
          rule.left_boundary = extractorType === 'boundary' ? leftBoundary : '';
          rule.right_boundary = extractorType === 'boundary' ? rightBoundary : '';
          rule.extract_path = extractorType === 'boundary' ? `${leftBoundary}...${rightBoundary}` : extractPath;
          rule.source_url = sourceUrl;
          rule.exact_value = exactValue;
          rule.value_sample = exactValue;
        }
      } else {
        const newId = `custom_corr_${Date.now()}`;
        const newRule = {
          id: newId,
          token_name: tokenName,
          var_name: varName,
          extractor_type: extractorType,
          left_boundary: extractorType === 'boundary' ? leftBoundary : '',
          right_boundary: extractorType === 'boundary' ? rightBoundary : '',
          extract_path: extractorType === 'boundary' ? `${leftBoundary}...${rightBoundary}` : extractPath,
          source_url: sourceUrl,
          target_url: '',
          exact_value: exactValue,
          value_sample: exactValue,
          locations: ['body', 'url', 'header'],
          auto_apply: true,
          is_custom: true
        };
        view.customCorrelations.push(newRule);
        view.approvedCorrelations.add(newId);
      }

      closeModal();
    });
  }
}
