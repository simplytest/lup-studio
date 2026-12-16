/**
 * settings_correlation_rules_mixin.js
 * Correlation rule catalog filtering, inline editing, live testing, and import/export for SettingsView.
 * Pure controller mixin without inline HTML (AGENTS.md §1).
 */

import {
  getAllCorrelationRules,
  loadCorrelationRulesConfig,
  saveCorrelationRulesConfig,
  testCorrelationRuleOnSample
} from '@shared/flow/correlate/correlation_rules_catalog.js';

/** Builds inline correlation-rule editor state, either blank or seeded from an existing rule. */
export function buildRuleFormState(rule = null, defaultVendor = 'custom') {
  return {
    name: rule?.name || '',
    vendor: rule?.vendor || defaultVendor,
    varName: rule?.varName || '',
    extractorType: rule?.extractorType || 'boundary',
    leftBoundary: rule?.leftBoundary || '',
    rightBoundary: rule?.rightBoundary || '',
    extractPath: rule?.extractPath || '',
    description: rule?.description || '',
    sampleResponse: ''
  };
}

/** Captures current custom-rule editor DOM field values into view.customRuleForm. */
function syncFormDraftFromDom(view) {
  const f = view.customRuleForm;
  const read = (sel, fallback) => view.mainContainer.querySelector(sel)?.value ?? fallback;
  view.customRuleForm = {
    name: read('#input-rule-name', f.name),
    vendor: read('#select-rule-vendor', f.vendor),
    varName: read('#input-rule-var-name', f.varName),
    extractorType: read('#select-rule-type', f.extractorType),
    leftBoundary: read('#input-rule-lb', f.leftBoundary),
    rightBoundary: read('#input-rule-rb', f.rightBoundary),
    extractPath: read('#input-rule-path', f.extractPath),
    description: read('#input-rule-desc', f.description),
    sampleResponse: read('#textarea-rule-sample', f.sampleResponse)
  };
}

/** Returns IDs of rules matching the active vendor filter and search query. */
function getFilteredRuleIds(view) {
  const q = (view.correlationSearchQuery || '').toLowerCase().trim();
  return view.correlationRulesList
    .filter(r => {
      if (view.correlationVendorFilter !== 'all' && r.vendor !== view.correlationVendorFilter) return false;
      if (!q) return true;
      const hay = `${r.name || ''} ${r.varName || ''} ${r.description || ''} ${r.leftBoundary || ''} ${r.rightBoundary || ''} ${r.extractPath || ''}`.toLowerCase();
      return hay.includes(q);
    })
    .map(r => r.id);
}

/** Scrolls the inline rule editor into view and focuses its name input. */
function scrollRuleEditorIntoView(view) {
  requestAnimationFrame(() => {
    const editorEl = view.mainContainer?.querySelector('#corr-rule-inline-editor');
    if (editorEl) editorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const nameInp = view.mainContainer?.querySelector('#input-rule-name');
    if (nameInp) {
      nameInp.focus();
      nameInp.select();
    }
  });
}

/** Validates custom-rule form fields and returns an error message or null when valid. */
function validateCustomRuleForm(form) {
  if (!form.name.trim() || !form.varName.trim()) {
    return 'Bitte Regel-Name und Ziel-Variablenname angeben.';
  }
  if (form.extractorType === 'boundary' && !form.leftBoundary) {
    return 'Bitte mindestens eine Left Boundary (LB) angeben.';
  }
  if (form.extractorType !== 'boundary' && !form.extractPath.trim()) {
    return 'Bitte das Suchmuster / den Extraktionspfad angeben.';
  }
  return null;
}

/** Converts a validated custom-rule draft into a persistable correlation rule entry. */
function buildCustomRulePayload(form, editingRuleId) {
  const isBoundary = form.extractorType === 'boundary';
  const locations =
    form.extractorType === 'header'
      ? ['header']
      : form.extractorType === 'cookie'
        ? ['cookie']
        : ['body', 'url', 'header'];

  return {
    id: editingRuleId || `custom_${Date.now()}`,
    vendor: form.vendor || 'custom',
    name: form.name.trim(),
    varName: form.varName.trim().replace(/[^a-zA-Z0-9_]/g, '_'),
    extractorType: form.extractorType,
    leftBoundary: isBoundary ? form.leftBoundary : '',
    rightBoundary: isBoundary ? form.rightBoundary : '',
    extractPath: isBoundary ? '' : form.extractPath.trim(),
    locations,
    description: form.description.trim() || 'Benutzerdefinierte Korrelations-Regel',
    enabled: true,
    isCustom: true
  };
}

/** Enables or disables all currently filtered correlation rules in one batch. */
async function setFilteredRulesEnabled(view, enabled) {
  const ids = new Set(getFilteredRuleIds(view));
  const cfg = loadCorrelationRulesConfig();
  if (enabled) {
    cfg.disabledRuleIds = (cfg.disabledRuleIds || []).filter(id => !ids.has(id));
  } else {
    const disabledSet = new Set(cfg.disabledRuleIds || []);
    for (const id of ids) disabledSet.add(id);
    cfg.disabledRuleIds = Array.from(disabledSet);
  }
  cfg.customRules = (cfg.customRules || []).map(r => (ids.has(r.id) ? { ...r, enabled } : r));
  await view.syncCorrelationRulesConfig(cfg);
  view.showNotification(`${ids.size} Regel(n) ${enabled ? 'aktiviert' : 'deaktiviert'}.`);
}

/** Wires vendor filter pills, live search input, and "new custom rule" trigger. */
function bindRuleFilterEvents(view) {
  view.mainContainer.querySelectorAll('.corr-vendor-pill').forEach(btn => {
    btn.onclick = () => {
      view.correlationVendorFilter = btn.getAttribute('data-vendor') || 'all';
      view.renderMain();
    };
  });

  const searchInp = view.mainContainer.querySelector('#input-corr-rule-search');
  if (searchInp) {
    searchInp.oninput = (e) => {
      view.correlationSearchQuery = e.target.value;
      view.renderMain();
      const nextInp = view.mainContainer.querySelector('#input-corr-rule-search');
      if (nextInp) {
        nextInp.focus();
        nextInp.selectionStart = nextInp.selectionEnd = nextInp.value.length;
      }
    };
  }

  const createBtn = view.mainContainer.querySelector('#btn-create-custom-rule');
  if (createBtn) {
    createBtn.onclick = () => {
      const defaultVendor = view.correlationVendorFilter !== 'all' ? view.correlationVendorFilter : 'custom';
      view.isCreatingCustomRule = true;
      view.editingCustomRuleId = null;
      view.customRuleTestResult = null;
      view.customRuleForm = buildRuleFormState(null, defaultVendor);
      view.renderMain();
    };
  }
}

/** Wires inline custom-rule editor controls (type switch, cancel, live test, and save). */
function bindCustomRuleFormEvents(view) {
  const typeSelect = view.mainContainer.querySelector('#select-rule-type');
  if (typeSelect) {
    typeSelect.onchange = () => {
      syncFormDraftFromDom(view);
      view.customRuleTestResult = null;
      view.renderMain();
    };
  }

  const cancelHandler = () => {
    view.isCreatingCustomRule = false;
    view.editingCustomRuleId = null;
    view.customRuleTestResult = null;
    view.renderMain();
  };
  const cancelBtn1 = view.mainContainer.querySelector('#btn-cancel-custom-rule');
  const cancelBtn2 = view.mainContainer.querySelector('#btn-cancel-custom-rule-bottom');
  if (cancelBtn1) cancelBtn1.onclick = cancelHandler;
  if (cancelBtn2) cancelBtn2.onclick = cancelHandler;

  const testBtn = view.mainContainer.querySelector('#btn-test-custom-rule');
  if (testBtn) {
    testBtn.onclick = () => {
      syncFormDraftFromDom(view);
      view.customRuleTestResult = testCorrelationRuleOnSample(
        view.customRuleForm,
        view.customRuleForm.sampleResponse
      );
      view.renderMain();
    };
  }

  const saveRuleBtn = view.mainContainer.querySelector('#btn-save-custom-rule');
  if (!saveRuleBtn) return;

  saveRuleBtn.onclick = async () => {
    syncFormDraftFromDom(view);
    const validationError = validateCustomRuleForm(view.customRuleForm);
    if (validationError) {
      view.showNotification(validationError, 'error');
      return;
    }

    const cfg = loadCorrelationRulesConfig();
    const ruleObj = buildCustomRulePayload(view.customRuleForm, view.editingCustomRuleId);
    if (view.editingCustomRuleId) {
      const idx = cfg.customRules.findIndex(r => r.id === view.editingCustomRuleId);
      if (idx >= 0) cfg.customRules[idx] = ruleObj;
      else cfg.customRules.unshift(ruleObj);
    } else {
      cfg.customRules.unshift(ruleObj);
    }

    await view.syncCorrelationRulesConfig(cfg);
    view.isCreatingCustomRule = false;
    view.editingCustomRuleId = null;
    view.customRuleTestResult = null;
    view.showNotification(`Korrelations-Regel '${ruleObj.name}' erfolgreich in Ihrer Bibliothek gespeichert.`);
    view.render();
  };
}

/** Wires single-rule enable toggles and bulk enable/disable actions for filtered rules. */
function bindRuleToggleEvents(view) {
  view.mainContainer.querySelectorAll('.cb-toggle-corr-rule').forEach(cb => {
    cb.onchange = async () => {
      const ruleId = cb.getAttribute('data-rule-id');
      if (!ruleId) return;
      const enabled = !!cb.checked;
      const cfg = loadCorrelationRulesConfig();
      const customIdx = cfg.customRules.findIndex(r => r.id === ruleId);
      if (customIdx >= 0) {
        cfg.customRules[customIdx].enabled = enabled;
      } else {
        cfg.disabledRuleIds = (cfg.disabledRuleIds || []).filter(id => id !== ruleId);
        if (!enabled) cfg.disabledRuleIds.push(ruleId);
      }
      await view.syncCorrelationRulesConfig(cfg);
      view.renderMain();
    };
  });

  const enableAllBtn = view.mainContainer.querySelector('#btn-enable-all-filtered-rules');
  if (enableAllBtn) enableAllBtn.onclick = () => setFilteredRulesEnabled(view, true);

  const disableAllBtn = view.mainContainer.querySelector('#btn-disable-all-filtered-rules');
  if (disableAllBtn) disableAllBtn.onclick = () => setFilteredRulesEnabled(view, false);
}

/** Wires row-level clone, edit, delete, and built-in catalog restore actions. */
function bindRuleRowActionEvents(view) {
  view.mainContainer.querySelectorAll('.btn-clone-corr-rule').forEach(btn => {
    btn.onclick = async () => {
      const rule = view.correlationRulesList.find(r => r.id === btn.getAttribute('data-rule-id'));
      if (!rule) return;

      const cfg = loadCorrelationRulesConfig();
      const clonedRule = {
        id: `custom_${Date.now()}`,
        vendor: 'custom',
        name: `${rule.name} (Kopie)`,
        varName: `${rule.varName}_copy`,
        extractorType: rule.extractorType || 'boundary',
        leftBoundary: rule.leftBoundary || '',
        rightBoundary: rule.rightBoundary || '',
        extractPath: rule.extractPath || '',
        locations: Array.isArray(rule.locations) ? [...rule.locations] : ['body', 'url', 'header'],
        description: rule.description || 'Kopierte Korrelations-Regel',
        enabled: true,
        isCustom: true
      };
      cfg.customRules = [clonedRule, ...(cfg.customRules || [])];
      await view.syncCorrelationRulesConfig(cfg);

      view.isCreatingCustomRule = false;
      view.editingCustomRuleId = clonedRule.id;
      view.customRuleTestResult = null;
      view.customRuleForm = buildRuleFormState(clonedRule);
      view.showNotification(`Regel '${rule.name}' wurde als eigene Regel kopiert und zum Bearbeiten geöffnet.`);
      view.render();
      scrollRuleEditorIntoView(view);
    };
  });

  view.mainContainer.querySelectorAll('.btn-edit-corr-rule').forEach(btn => {
    btn.onclick = () => {
      const rule = view.correlationRulesList.find(r => r.id === btn.getAttribute('data-rule-id'));
      if (!rule) return;
      view.isCreatingCustomRule = false;
      view.editingCustomRuleId = rule.id;
      view.customRuleTestResult = null;
      view.customRuleForm = buildRuleFormState(rule);
      view.renderMain();
      scrollRuleEditorIntoView(view);
    };
  });

  view.mainContainer.querySelectorAll('.btn-delete-corr-rule').forEach(btn => {
    btn.onclick = async () => {
      const ruleId = btn.getAttribute('data-rule-id');
      const rule = view.correlationRulesList.find(r => r.id === ruleId);
      if (!rule) return;
      const cfg = loadCorrelationRulesConfig();
      cfg.customRules = (cfg.customRules || []).filter(r => r.id !== ruleId);
      if (!rule.isCustom) {
        const delSet = new Set(cfg.deletedRuleIds || []);
        delSet.add(ruleId);
        cfg.deletedRuleIds = Array.from(delSet);
      }
      if (view.editingCustomRuleId === ruleId) {
        view.editingCustomRuleId = null;
        view.isCreatingCustomRule = false;
      }
      await view.syncCorrelationRulesConfig(cfg);
      view.showNotification(`Regel '${rule.name}' wurde gelöscht.`);
      view.render();
    };
  });

  const restoreBtn = view.mainContainer.querySelector('#btn-restore-builtin-corr-rules');
  if (restoreBtn) {
    restoreBtn.onclick = async () => {
      const cfg = loadCorrelationRulesConfig();
      cfg.deletedRuleIds = [];
      cfg.disabledRuleIds = [];
      // Preserve true custom rules (custom_*) while clearing overrides of built-in rules.
      cfg.customRules = (cfg.customRules || []).filter(r => String(r.id || '').startsWith('custom_'));
      await view.syncCorrelationRulesConfig(cfg);
      view.showNotification('Alle Standard-Korrelationsregeln wurden auf den Auslieferungszustand zurückgesetzt.');
      view.render();
    };
  }
}

/** Wires JSON export and import handlers for custom correlation rules. */
function bindRuleTransferEvents(view) {
  const exportBtn = view.mainContainer.querySelector('#btn-export-custom-rules');
  if (exportBtn) {
    exportBtn.onclick = () => {
      const cfg = loadCorrelationRulesConfig();
      const payload = {
        exportedAt: new Date().toISOString(),
        version: '2.0',
        customRules: cfg.customRules || [],
        disabledRuleIds: cfg.disabledRuleIds || []
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'luprunner-correlation-rules.json';
      a.click();
      URL.revokeObjectURL(url);
      view.showNotification('Korrelations-Regeln erfolgreich als JSON exportiert.');
    };
  }

  const importBtn = view.mainContainer.querySelector('#btn-import-custom-rules');
  const importFileInp = view.mainContainer.querySelector('#input-import-custom-rules-file');
  if (!importBtn || !importFileInp) return;

  importBtn.onclick = () => importFileInp.click();
  importFileInp.onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const importedRules = Array.isArray(parsed) ? parsed : (parsed.customRules || []);
      const cfg = loadCorrelationRulesConfig();
      const existingById = new Map((cfg.customRules || []).map(r => [r.id, r]));
      for (const r of importedRules) {
        if (r && r.name && r.varName) {
          const id = r.id || `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          existingById.set(id, { ...r, id, isCustom: true, enabled: r.enabled !== false });
        }
      }
      cfg.customRules = Array.from(existingById.values());
      await view.syncCorrelationRulesConfig(cfg);
      view.showNotification(`${importedRules.length} eigene Regel(n) erfolgreich importiert.`);
      view.render();
    } catch (err) {
      view.showNotification(`Import fehlgeschlagen: ${err.message}`, 'error');
    }
  };
}

export const settingsCorrelationRulesMixin = {
  /** Refreshes the correlation rules list and binds all catalog interactions. */
  attachCorrelationRulesEvents() {
    this.correlationRulesList = getAllCorrelationRules();
    bindRuleFilterEvents(this);
    bindCustomRuleFormEvents(this);
    bindRuleToggleEvents(this);
    bindRuleRowActionEvents(this);
    bindRuleTransferEvents(this);
  },

  /** Saves correlation rule configuration locally and persists it to user settings. */
  async syncCorrelationRulesConfig(cfg) {
    saveCorrelationRulesConfig(cfg);
    this.correlationRulesList = getAllCorrelationRules();
    await this.persistSettings({
      correlationRulesConfig: cfg,
      correlationRulesSettings: cfg
    });
  }
};
