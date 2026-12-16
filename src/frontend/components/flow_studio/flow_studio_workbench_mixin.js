/**
 * flow_studio_workbench_mixin.js
 * Event bindings for the 3-column node workbench: header/AI panel controls,
 * shared request editor column, global variables & mappings, reversible replacements,
 * extractors/checks, response actions, and select-to-extract popover.
 */

import {
  setFlowVariable,
  removeFlowVariable,
  getFlowVariables,
  setFlowBaseUrl,
  setFlowVariableMapping,
  removeFlowVariableMapping,
  getFlowVariableMappings,
  replaceValueInSubsequentNodes,
  undoNthReplacement,
  undoAllReplacementsForField
} from '@shared/flow/ir/ir_model.js';
import { bindRequestEditorColumn } from '../request_editor/request_editor.js';
import { draftFromNodeConfig, applyDraftToNodeConfig } from '../request_editor/request_editor.template.js';

export const flowStudioWorkbenchMixin = {
  /**
   * Attaches all event listeners for the 3-column node workbench panel.
   */
  _attachWorkbenchEvents() {
    const wb = this.container.querySelector('#flow-node-workbench');
    if (!wb) return;

    const nodeId = wb.getAttribute('data-node-id');
    const node = this._findNodeByIdInAllSections(nodeId);
    if (!node) return;
    if (!node.config) node.config = {};

    if (typeof this._attachInspectorCardEvents === 'function') {
      this._attachInspectorCardEvents(wb, node);
    }

    this._bindWorkbenchHeaderAndAi(wb, node, nodeId);
    this._bindWorkbenchRequestColumn(wb, node);
    this._bindWorkbenchVariablesAndMappings(wb);
    this._bindWorkbenchReplacementsAndNote(wb, node);
    this._bindWorkbenchExtractorsAndChecks(wb, node);
    this._bindWorkbenchResponseAndActions(wb, node);
    this._bindWorkbenchSelectToExtract(wb, node);
  },

  /**
   * Binds close button, AI analysis panel visibility toggles, and node title input.
   */
  _bindWorkbenchHeaderAndAi(wb, node, nodeId) {
    wb.querySelectorAll('[data-action="close-workbench"]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.workbenchNodeId = null;
        this.render(this.container);
      });
    });

    wb.querySelector('[data-action="toggle-ai-analysis"]')?.addEventListener('click', () => {
      if (this.collapsedAiAnalysisNodeIds.has(nodeId)) {
        this.collapsedAiAnalysisNodeIds.delete(nodeId);
      } else {
        this.collapsedAiAnalysisNodeIds.add(nodeId);
      }
      this.render(this.container);
    });

    wb.querySelector('[data-action="hide-ai-analysis"]')?.addEventListener('click', () => {
      this.hiddenAiAnalysisNodeIds.add(nodeId);
      this.render(this.container);
    });

    wb.querySelector('[data-action="show-ai-analysis"]')?.addEventListener('click', () => {
      this.hiddenAiAnalysisNodeIds.delete(nodeId);
      this.collapsedAiAnalysisNodeIds.delete(nodeId);
      this.render(this.container);
    });

    wb.querySelector('[data-field="node-name"]')?.addEventListener('change', (e) => {
      node.name = e.target.value.trim();
      this._saveLayoutSettings();
    });
  },

  /**
   * Binds the shared middle request-editor column and SLA duration-check sync.
   */
  _bindWorkbenchRequestColumn(wb, node) {
    this._wbDraft = draftFromNodeConfig(node.config);
    bindRequestEditorColumn(wb, {
      mode: 'flow',
      getDraft: () => this._wbDraft,
      onCommit: () => {
        applyDraftToNodeConfig(this._wbDraft, node.config);
        this._saveLayoutSettings();
      },
      onRerender: () => this.render(this.container),
      onSlaChange: () => {
        this._saveLayoutSettings();
        this._renderCanvasLanes();
      },
      onSlaSyncCheck: () => {
        if (!node.config.checks) node.config.checks = [];
        const targetMs = node.config.sla_ms || 1500;
        const existing = node.config.checks.find(chk => chk.type === 'duration');
        if (existing) {
          existing.value = targetMs;
        } else {
          node.config.checks.push({
            id: `chk_${Date.now()}`,
            type: 'duration',
            op: 'lt',
            value: targetMs,
            on_fail: 'continue'
          });
        }
        this._saveLayoutSettings();
        this.render(this.container);
      },
      availableSlas: (this.availableSlas && this.availableSlas.length > 0)
        ? this.availableSlas
        : (window.app?.backlogView?.slas || [])
    });
  },

  /**
   * Binds Column 1 base URL, global flow variables, variable mappings, and chip insertion.
   */
  _bindWorkbenchVariablesAndMappings(wb) {
    wb.querySelector('[data-action="wb-set-base-url"]')?.addEventListener('change', (e) => {
      setFlowBaseUrl(this.flow, e.target.value.trim());
      this._saveLayoutSettings();
      if (window.app?.appHeader) {
        window.app.appHeader.showMessage('Base-URL aktualisiert.', 'success', 1500);
      }
    });

    wb.querySelectorAll('[data-action="wb-add-global-var"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const existingNames = new Set(getFlowVariables(this.flow).map(v => v.name));
        let name = 'neue_var';
        let i = 1;
        while (existingNames.has(name)) name = `neue_var_${i++}`;
        setFlowVariable(this.flow, name, '');
        this._saveLayoutSettings();
        this.render(this.container);
        this._focusLastWorkbenchInput('.wb-var-name');
      });
    });

    wb.querySelectorAll('[data-action="wb-set-global-var"]').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const row = e.target.closest('[data-var-idx]');
        if (!row) return;
        const nameInp = row.querySelector('.wb-var-name');
        const valueInp = row.querySelector('.wb-var-value');
        if (!nameInp || !valueInp) return;
        const oldName = nameInp.getAttribute('data-original-name') || nameInp.value;
        const newName = nameInp.value.replace(/[^a-zA-Z0-9_]/g, '_');
        const value = valueInp.value;
        if (oldName && oldName !== newName) {
          removeFlowVariable(this.flow, oldName);
        }
        if (newName) {
          setFlowVariable(this.flow, newName, value);
        }
        this._saveLayoutSettings();
        if (e.target === nameInp) {
          this.render(this.container);
        }
      });
    });

    wb.querySelectorAll('[data-action="wb-remove-global-var"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.getAttribute('data-var-name');
        if (!name) return;
        removeFlowVariable(this.flow, name);
        this._saveLayoutSettings();
        this.render(this.container);
        if (window.app?.appHeader) {
          window.app.appHeader.showMessage(`Globale Variable "${name}" entfernt.`, 'success', 1500);
        }
      });
    });

    wb.querySelectorAll('[data-action="wb-add-var-mapping"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const existing = new Set(getFlowVariableMappings(this.flow).map(m => m.variable));
        let name = 'mapping';
        let i = 1;
        while (existing.has(name)) name = `mapping_${i++}`;
        setFlowVariableMapping(this.flow, name, '');
        this._saveLayoutSettings();
        this.render(this.container);
        this._focusLastWorkbenchInput('.wb-map-var');
      });
    });

    wb.querySelectorAll('[data-action="wb-set-var-mapping"]').forEach(el => {
      el.addEventListener('change', (e) => {
        const row = e.target.closest('[data-map-idx]');
        if (!row) return;
        const varInp = row.querySelector('.wb-map-var');
        const sourceSel = row.querySelector('.wb-map-source');
        if (!varInp || !sourceSel) return;
        const variable = varInp.value.replace(/[^a-zA-Z0-9_]/g, '_');
        const source = sourceSel.value;
        if (variable) {
          setFlowVariableMapping(this.flow, variable, source);
        }
        this._saveLayoutSettings();
      });
    });

    wb.querySelectorAll('[data-action="wb-remove-var-mapping"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const variable = btn.getAttribute('data-map-var');
        if (!variable) return;
        removeFlowVariableMapping(this.flow, variable);
        this._saveLayoutSettings();
        this.render(this.container);
      });
    });

    wb.querySelectorAll('[data-action="wb-insert-variable"]').forEach(chip => {
      chip.addEventListener('click', () => {
        const varName = chip.getAttribute('data-var-name');
        if (!varName) return;
        const tag = `{{ ${varName} }}`;
        const activeElem = document.activeElement && wb.contains(document.activeElement) ? document.activeElement : null;
        const targetInput = (activeElem && (activeElem.tagName === 'INPUT' || activeElem.tagName === 'TEXTAREA'))
          ? activeElem
          : wb.querySelector('#wb-req-url');
        if (!targetInput) return;

        const start = targetInput.selectionStart ?? targetInput.value.length;
        const end = targetInput.selectionEnd ?? targetInput.value.length;
        const val = targetInput.value;
        targetInput.value = val.substring(0, start) + tag + val.substring(end);
        targetInput.focus();
        targetInput.selectionStart = targetInput.selectionEnd = start + tag.length;
        targetInput.dispatchEvent(new Event('input', { bubbles: true }));
        targetInput.dispatchEvent(new Event('change', { bubbles: true }));

        if (window.app?.appHeader) {
          window.app.appHeader.showMessage(`Variable ${tag} eingefügt.`, 'success', 1500);
        }
      });
    });
  },

  /**
   * Binds reversible value-replacement restore buttons and the node documentation textarea.
   */
  _bindWorkbenchReplacementsAndNote(wb, node) {
    wb.querySelectorAll('[data-role="restore-replacement"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const fieldKey = btn.getAttribute('data-field-key');
        const varName = btn.getAttribute('data-var-name');
        const nthIndex = parseInt(btn.getAttribute('data-nth-index') || '0', 10);
        if (!fieldKey) return;

        if (nthIndex === 0 && varName) {
          undoNthReplacement(node, fieldKey, varName, 0);
        } else if (nthIndex > 0) {
          undoNthReplacement(node, fieldKey, varName, nthIndex);
        } else {
          undoAllReplacementsForField(node, fieldKey);
        }

        this._wbDraft = draftFromNodeConfig(node.config);
        this._saveLayoutSettings();
        this.render(this.container);

        if (window.app?.appHeader) {
          window.app.appHeader.showMessage('Originalwert wiederhergestellt.', 'success', 1500);
        }
      });
    });

    wb.querySelector('#wb-node-note')?.addEventListener('input', (e) => {
      const val = e.target.value.trim();
      if (val) {
        node.note = val;
      } else {
        delete node.note;
      }
      this._saveLayoutSettings();
    });
  },

  /**
   * Binds add/edit/delete handlers for extractors, status/duration checks, and SLA backlog link.
   */
  _bindWorkbenchExtractorsAndChecks(wb, node) {
    wb.querySelector('#wb-btn-add-extractor')?.addEventListener('click', () => {
      if (!node.config.extract) node.config.extract = [];
      const idxName = `var_${node.config.extract.length + 1}`;
      node.config.extract.push({
        type: 'json',
        name: idxName,
        variable: idxName,
        expression: '$.data.id'
      });
      node._showSatellites = true;
      this.render(this.container);
    });

    wb.querySelectorAll('.extractor-card').forEach(card => {
      const idx = parseInt(card.getAttribute('data-idx'), 10);
      card.querySelector('.ext-name')?.addEventListener('change', (e) => {
        if (!node.config.extract?.[idx]) return;
        const trimmed = e.target.value.trim();
        node.config.extract[idx].name = trimmed;
        node.config.extract[idx].variable = trimmed;
        this.render(this.container);
      });
      card.querySelector('.ext-expr')?.addEventListener('change', (e) => {
        if (!node.config.extract?.[idx]) return;
        node.config.extract[idx].expression = e.target.value.trim();
        this.render(this.container);
      });
      card.querySelector('.btn-del-extractor')?.addEventListener('click', () => {
        node.config.extract.splice(idx, 1);
        this.render(this.container);
      });
    });

    wb.querySelector('#wb-btn-add-check-status')?.addEventListener('click', () => {
      if (!node.config.checks) node.config.checks = [];
      node.config.checks.push({ type: 'status', op: 'eq', value: 200, on_fail: 'continue' });
      node._showSatellites = true;
      this.render(this.container);
    });

    wb.querySelector('#wb-btn-add-check-duration')?.addEventListener('click', () => {
      if (!node.config.checks) node.config.checks = [];
      node.config.checks.push({ type: 'duration', op: 'lt', value: 1000, on_fail: 'continue' });
      node._showSatellites = true;
      this.render(this.container);
    });

    wb.querySelectorAll('.check-card').forEach(card => {
      const idx = parseInt(card.getAttribute('data-idx'), 10);
      card.querySelector('.chk-val')?.addEventListener('change', (e) => {
        if (!node.config.checks?.[idx]) return;
        node.config.checks[idx].value = parseInt(e.target.value, 10) || e.target.value;
        this.render(this.container);
      });
      card.querySelector('.chk-onfail')?.addEventListener('change', (e) => {
        if (!node.config.checks?.[idx]) return;
        node.config.checks[idx].on_fail = e.target.value;
      });
      card.querySelector('.btn-del-check')?.addEventListener('click', () => {
        node.config.checks.splice(idx, 1);
        this.render(this.container);
      });
    });

    wb.querySelectorAll('[data-action="wb-open-backlog-slas"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!window.app?.openBacklogView) return;
        window.app.openBacklogView();
        if (window.app.activityBar) {
          window.app.activityBar.setActive('backlog');
        }
      });
    });
  },

  /**
   * Binds Column 3 response view switch, clipboard copy, run step, set baseline, and AI actions.
   */
  _bindWorkbenchResponseAndActions(wb, node) {
    wb.querySelectorAll('[data-action="wb-switch-response-view"]').forEach(btn => {
      btn.addEventListener('click', () => {
        node._responseViewMode = btn.getAttribute('data-view');
        this.render(this.container);
      });
    });

    wb.querySelector('#wb-btn-copy-response')?.addEventListener('click', async () => {
      const pre = wb.querySelector('#wb-response-pre');
      if (!pre) return;
      try {
        await navigator.clipboard.writeText(pre.innerText || pre.textContent);
        if (window.app?.appHeader) {
          window.app.appHeader.showMessage('Response Body in Zwischenablage kopiert.', 'success', 2000);
        }
      } catch (_) {}
    });

    wb.querySelector('[data-action="workbench-run-node"]')?.addEventListener('click', async () => {
      await this.runFlowUpTo(node.id);
    });

    wb.querySelector('[data-action="workbench-set-baseline"]')?.addEventListener('click', () => {
      if (node._lastExecution) {
        node._baseExecution = JSON.parse(JSON.stringify(node._lastExecution));
        if (window.app?.appHeader) {
          window.app.appHeader.showMessage(`Schritt "${node.name || node.type}" als Baseline gespeichert.`, 'success', 2500);
        }
        this.render(this.container);
      } else if (window.app?.appHeader) {
        window.app.appHeader.showMessage('Bitte zuerst den Schritt ausführen, um eine Baseline zu setzen.', 'warning', 2500);
      }
    });

    wb.querySelector('[data-action="workbench-analyze-ai"]')?.addEventListener('click', async () => {
      if (typeof this.analyzeNodeWithAI === 'function') {
        await this.analyzeNodeWithAI(node.id);
      }
    });
  },

  /**
   * Binds text-selection popover in the response body to create extractors or contains checks.
   */
  _bindWorkbenchSelectToExtract(wb, node) {
    const resPreWrap = wb.querySelector('#wb-response-pre-wrap');
    const selPopover = wb.querySelector('#wb-selection-popover');
    if (!resPreWrap || !selPopover) return;

    let lastSelectedText = '';

    resPreWrap.addEventListener('mouseup', (e) => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      if (text && text.length > 0 && text.length < 500) {
        lastSelectedText = text;
        const rect = resPreWrap.getBoundingClientRect();
        selPopover.style.top = `${Math.max(4, e.clientY - rect.top - 40)}px`;
        selPopover.style.left = `${Math.max(10, e.clientX - rect.left - 40)}px`;
        selPopover.classList.remove('hidden');
      } else {
        selPopover.classList.add('hidden');
      }
    });

    wb.addEventListener('mousedown', (e) => {
      if (!e.target.closest('#wb-selection-popover') && !e.target.closest('#wb-response-pre-wrap')) {
        selPopover.classList.add('hidden');
      }
    });

    wb.querySelector('#wb-btn-extract-selection')?.addEventListener('click', (e) => {
      e.stopPropagation();
      selPopover.classList.add('hidden');
      if (!lastSelectedText) return;

      const varName = ('var_' + ((node.config.extract?.length || 0) + 1)).trim();
      if (!node.config.extract) node.config.extract = [];

      let isJson = false;
      try {
        JSON.parse(node.recordedResponse?.body || node._lastExecution?.response?.body || '');
        isJson = true;
      } catch (_) {}

      if (isJson) {
        node.config.extract.push({ type: 'jsonpath', var: varName, path: `$.${varName}`, name: varName });
      } else {
        node.config.extract.push({ type: 'boundary', var: varName, left: '', right: '', name: varName });
      }

      const replaceCount = this._replaceValueInSubsequentNodes(node, lastSelectedText, varName);
      node._showSatellites = true;
      this._saveLayoutSettings();
      this.render(this.container);
      this._focusLastWorkbenchInput('.ext-name');

      if (window.app?.appHeader) {
        const msg = replaceCount > 0
          ? `Extraktor {{ ${varName} }} angelegt! ${replaceCount} Ersetzung(en) in Folge-Schritten.`
          : `Extraktor {{ ${varName} }} angelegt! (keine Ersetzungen in Folge-Schritten)`;
        window.app.appHeader.showMessage(msg, 'success', 3000);
      }
    });

    wb.querySelector('#wb-btn-check-selection')?.addEventListener('click', (e) => {
      e.stopPropagation();
      selPopover.classList.add('hidden');
      if (!lastSelectedText) return;

      if (!node.config.checks) node.config.checks = [];
      node.config.checks.push({ type: 'contains', value: lastSelectedText, on_fail: 'continue' });

      this._saveLayoutSettings();
      this.render(this.container);

      if (window.app?.appHeader) {
        window.app.appHeader.showMessage('Inhalts-Check für markierten Text angelegt!', 'success', 2000);
      }
    });
  },

  /**
   * Focuses and selects the last matching input inside the workbench after re-render.
   */
  _focusLastWorkbenchInput(selector) {
    setTimeout(() => {
      const wbAfter = this.container.querySelector('#flow-node-workbench');
      if (!wbAfter) return;
      const inputs = wbAfter.querySelectorAll(selector);
      const last = inputs[inputs.length - 1];
      if (last) {
        last.focus();
        last.select();
      }
    }, 0);
  },

  /**
   * Replaces a static value in all subsequent request nodes with {{ vars.<varName> }}
   * while recording reversible replacement entries.
   * @returns {number} Number of replacements performed.
   */
  _replaceValueInSubsequentNodes(sourceNode, value, varName) {
    return replaceValueInSubsequentNodes(this.flow, sourceNode, value, varName);
  }
};
