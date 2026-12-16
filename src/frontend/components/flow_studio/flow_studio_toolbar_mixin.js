/**
 * flow_studio_toolbar_mixin.js
 * Top toolbar tabs, IR code apply, HAR import modal, Save/Save As, global keyboard shortcuts,
 * autocorrelate drawer controls, and node palette search/navigation/drag-start bindings.
 */

import { validateFlow } from '@shared/flow/ir/ir_validate.js';
import { harToFlowIR } from '@shared/flow/transpile/har_to_flow.js';
import { checkLlmStatus } from '@shared/flow/correlate/llm_client.js';
import { detectFlowCorrelations, applyCorrelationsToFlow, diffDualRunHar } from '@shared/flow/correlate/autocorrelate_engine.js';

export const flowStudioToolbarMixin = {
  /**
   * Attaches all toolbar, modal, keyboard shortcut, autocorrelate drawer, and palette listeners.
   */
  _attachEvents() {
    this._bindToolbarTabsAndIr();
    this._bindHarImportAndSaveEvents();
    this._bindGlobalKeyDown();
    this._bindAutocorrelateDrawerEvents();
    this._bindPaletteEvents();
  },

  /**
   * Binds view tab switches (Flow / IR / k6 / JMeter) and IR code apply action.
   */
  _bindToolbarTabsAndIr() {
    this.container.querySelector('#btn-tab-flow')?.addEventListener('click', () => {
      this.activeTab = 'flow';
      this.render(this.container);
    });
    this.container.querySelector('#btn-tab-ir')?.addEventListener('click', () => {
      this.activeTab = 'ir';
      this.render(this.container);
    });
    this.container.querySelector('#btn-tab-k6')?.addEventListener('click', () => {
      this.activeTab = 'k6';
      this.render(this.container);
    });
    this.container.querySelector('#btn-tab-jmeter')?.addEventListener('click', () => {
      this.activeTab = 'jmeter';
      this.render(this.container);
    });

    const btnApplyIr = this.container.querySelector('#btn-apply-ir-code');
    const irEditor = this.container.querySelector('#flow-ir-code-editor');
    if (btnApplyIr && irEditor) {
      btnApplyIr.addEventListener('click', () => {
        try {
          const parsed = JSON.parse(irEditor.value);
          const validationIssues = validateFlow(parsed);
          const errors = validationIssues.filter(i => i.severity === 'error');
          if (errors.length > 0) {
            this.irParseError = `Validierungsfehler: ${errors[0].message}`;
            this.render(this.container);
            return;
          }
          this.flow = parsed;
          this.irParseError = null;
          this.render(this.container);
        } catch (err) {
          this.irParseError = `Syntaxfehler: ${err.message}`;
          this.render(this.container);
        }
      });
    }
  },

  /**
   * Binds HAR import modal triggers, file input upload, 1-VU run button, and Save/Save As buttons.
   */
  _bindHarImportAndSaveEvents() {
    const harFileInput = this.container.querySelector('#flow-har-file-input');

    this.container.querySelector('#btn-flow-import-har')?.addEventListener('click', () => {
      this.importRecordingModalOpen = true;
      this.render(this.container);
    });

    this.container.querySelector('#btn-flow-run')?.addEventListener('click', async () => {
      await this.runFlowUpTo(null);
    });

    if (harFileInput) {
      harFileInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            const transpiledFlow = harToFlowIR(ev.target.result, {
              name: file.name.replace(/\.har$/i, '')
            });
            this.flow = transpiledFlow;
            this.activeScript = null;
            this.activeTab = 'flow';
            this.selectedNodeIds.clear();
            this.selectedNodeId = null;
            this.importRecordingModalOpen = false;
            this.render(this.container);
            if (window.app?.appHeader) {
              window.app.appHeader.showMessage(`Aufzeichnung "${file.name}" erfolgreich importiert.`, 'success');
            }
          } catch (err) {
            this._showError(`Fehler beim HAR-Import: ${err.message}`);
          }
        };
        reader.readAsText(file);
      });
    }

    const closeImportModal = () => {
      this.importRecordingModalOpen = false;
      this.render(this.container);
    };
    this.container.querySelector('#btn-close-import-modal')?.addEventListener('click', closeImportModal);
    this.container.querySelector('#btn-cancel-import-modal')?.addEventListener('click', closeImportModal);

    this.container.querySelector('#btn-modal-start-recording')?.addEventListener('click', () => {
      this.importRecordingModalOpen = false;
      this.render(this.container);
      if (window.openRecorder) {
        window.openRecorder(this.project || window.app?.activeProject);
      }
    });

    this.container.querySelector('#btn-modal-upload-har')?.addEventListener('click', () => {
      this.importRecordingModalOpen = false;
      this.render(this.container);
      if (harFileInput) {
        harFileInput.value = '';
        harFileInput.click();
      }
    });

    this.container.querySelectorAll('.btn-select-workspace-recording').forEach(btn => {
      btn.addEventListener('click', () => {
        const scriptId = btn.getAttribute('data-script-id');
        this.loadRecordingToFlow(scriptId);
      });
    });

    this.container.querySelector('#btn-flow-save')?.addEventListener('click', () => this.saveFlow(false));
    this.container.querySelector('#btn-flow-save-as')?.addEventListener('click', () => this.saveFlow(true));
  },

  /**
   * Registers global window keydown shortcuts (Cmd/Ctrl+S save and Escape workbench close),
   * replacing any previously bound handler.
   */
  _bindGlobalKeyDown() {
    if (this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    this._onKeyDown = (e) => {
      if (e.key === 'Escape' && this.workbenchNodeId) {
        this.workbenchNodeId = null;
        this.render(this.container);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        const root = document.getElementById('flow-studio-root');
        if (root && !root.closest('.hidden')) {
          e.preventDefault();
          e.stopPropagation();
          this.saveFlow(false);
        }
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
  },

  /**
   * Binds autocorrelate drawer open/close, Ollama toggle, dual-run HAR upload, analysis, and apply.
   */
  _bindAutocorrelateDrawerEvents() {
    this.container.querySelector('#btn-flow-autocorrelate')?.addEventListener('click', async () => {
      this.autocorrelateOpen = !this.autocorrelateOpen;
      if (this.autocorrelateOpen && !this.ollamaStatus) {
        this.ollamaStatus = await checkLlmStatus();
      }
      this.render(this.container);
    });

    this.container.querySelector('#btn-close-autocorrelate')?.addEventListener('click', () => {
      this.autocorrelateOpen = false;
      this.render(this.container);
    });

    this.container.querySelector('#chk-use-ollama')?.addEventListener('change', (e) => {
      this.useOllama = e.target.checked;
    });

    const btnDualRun = this.container.querySelector('#btn-select-dual-run-har');
    const dualRunInput = this.container.querySelector('#dual-run-har-input');
    if (btnDualRun && dualRunInput) {
      btnDualRun.addEventListener('click', () => {
        dualRunInput.value = '';
        dualRunInput.click();
      });
      dualRunInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            this.dualRunHar = JSON.parse(ev.target.result);
            this.dualRunFileName = file.name;
            this.render(this.container);
          } catch (err) {
            this._showError(`Ungültige HAR-Datei: ${err.message}`);
          }
        };
        reader.readAsText(file);
      });
    }

    this.container.querySelector('#btn-clear-dual-run-har')?.addEventListener('click', () => {
      this.dualRunHar = null;
      this.dualRunFileName = '';
      this.render(this.container);
    });

    this.container.querySelector('#btn-run-autocorrelate-analysis')?.addEventListener('click', async () => {
      this.isAnalyzingCorrelations = true;
      this.correlationAppliedMessage = '';
      this.render(this.container);

      try {
        let dualRunDiffs = null;
        if (this.dualRunHar) {
          const har1 = this.flow.meta?.source?.har || {
            log: { entries: (this.flow.sections.action || []).map(n => n.source || {}) }
          };
          dualRunDiffs = diffDualRunHar(har1, this.dualRunHar);
        }

        const corrs = await detectFlowCorrelations(this.flow, {
          useOllama: this.useOllama && this.ollamaStatus?.available,
          ollamaModel: this.ollamaStatus?.selectedModel,
          dualRunDiffs
        });
        this.detectedCorrelations = corrs;
      } catch (err) {
        this._showError(`Fehler bei der Autokorrelation: ${err.message}`);
      } finally {
        this.isAnalyzingCorrelations = false;
        this.render(this.container);
      }
    });

    this.container.querySelectorAll('.corr-item-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const corrId = chk.getAttribute('data-corr-id');
        const item = this.detectedCorrelations.find(c => c.id === corrId);
        if (item) {
          item.autoApply = e.target.checked;
        }
      });
    });

    this.container.querySelector('#btn-apply-correlations-action')?.addEventListener('click', () => {
      this.flow = applyCorrelationsToFlow(this.flow, this.detectedCorrelations);
      const appliedCount = this.detectedCorrelations.filter(c => c.autoApply !== false).length;
      this.correlationAppliedMessage = `✨ ${appliedCount} Korrelationen erfolgreich auf den Flow angewendet! Variable Werte wurden parametrisiert.`;
      this.detectedCorrelations = [];
      this.render(this.container);
    });
  },

  /**
   * Binds palette collapse, group drill-down, live filter search, and leaf-node drag-start with squircle ghost.
   */
  _bindPaletteEvents() {
    this.container.querySelector('#btn-toggle-palette')?.addEventListener('click', () => {
      this.paletteCollapsed = !this.paletteCollapsed;
      this._saveLayoutSettings();
      this.render(this.container);
    });

    this.container.querySelectorAll('[data-action="open-palette-group"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.paletteActiveGroupId = btn.getAttribute('data-cat-id');
        this.paletteFilterQuery = '';
        this.render(this.container);
      });
    });

    this.container.querySelectorAll('[data-action="palette-go-back"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.paletteActiveGroupId = null;
        this.paletteFilterQuery = '';
        this.render(this.container);
      });
    });

    const filterInput = this.container.querySelector('#inp-palette-filter');
    const clearFilterBtn = this.container.querySelector('#btn-clear-palette-filter');
    if (filterInput) {
      if (this.paletteFilterQuery) {
        filterInput.value = this.paletteFilterQuery;
        if (clearFilterBtn) clearFilterBtn.classList.remove('hidden');
      }
      filterInput.addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        this.paletteFilterQuery = q;
        if (clearFilterBtn) clearFilterBtn.classList.toggle('hidden', !q);

        const searchCont = this.container.querySelector('#flow-palette-search-container');
        const drillCont = this.container.querySelector('#flow-palette-drilldown-container');
        const groupsCont = this.container.querySelector('#flow-palette-groups-container');

        if (q) {
          if (searchCont) searchCont.classList.remove('hidden');
          if (drillCont) drillCont.classList.add('hidden');
          if (groupsCont) groupsCont.classList.add('hidden');

          let totalVisible = 0;
          if (searchCont) {
            searchCont.querySelectorAll('.flow-palette-node').forEach(node => {
              const title = node.getAttribute('data-item-title') || '';
              const desc = node.getAttribute('data-item-desc') || '';
              const match = title.includes(q) || desc.includes(q);
              node.classList.toggle('hidden', !match);
              if (match) totalVisible++;
            });
            const noRes = searchCont.querySelector('#flow-palette-no-results');
            if (noRes) noRes.classList.toggle('hidden', totalVisible > 0);
          }
        } else {
          if (searchCont) searchCont.classList.add('hidden');
          if (drillCont) drillCont.classList.remove('hidden');
          if (groupsCont) groupsCont.classList.remove('hidden');
        }
      });
    }

    if (clearFilterBtn) {
      clearFilterBtn.addEventListener('click', () => {
        if (!filterInput) return;
        filterInput.value = '';
        this.paletteFilterQuery = '';
        filterInput.dispatchEvent(new Event('input'));
        filterInput.focus();
      });
    }

    // Only leaf palette items (.flow-palette-node) are draggable
    this.container.querySelectorAll('.flow-palette-node').forEach(pill => {
      pill.addEventListener('dragstart', (e) => {
        const type = pill.getAttribute('data-node-type');
        e.dataTransfer.setData('application/json', JSON.stringify({
          source: 'palette',
          type
        }));
        e.dataTransfer.effectAllowed = 'copy';

        const ghost = this._createSquircleDragGhost(type);
        if (ghost) {
          document.body.appendChild(ghost);
          e.dataTransfer.setDragImage(ghost, 21, 21);
          const cleanGhost = () => {
            ghost.remove();
            window.removeEventListener('dragend', cleanGhost);
          };
          window.addEventListener('dragend', cleanGhost);
        }
      });
    });
  }
};
