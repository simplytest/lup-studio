/** loadtest_events.js – Mixin für DOM-Event-Bindung von Sidebar und Hauptbereich. */

export const loadtestEventsMixin = {
  attachSidebarEvents() {
    if (!this.sidebarContainer) return;

    // Tree Node Toggle: Presets
    const togglePresets = this.sidebarContainer.querySelector('#btn-toggle-presets-tree');
    if (togglePresets) {
      togglePresets.addEventListener('click', () => {
        this.presetsExpanded = !this.presetsExpanded;
        this.render();
      });
    }

    // Tree Node Toggle: Scenarios
    const toggleScenarios = this.sidebarContainer.querySelector('#btn-toggle-scenarios-tree');
    if (toggleScenarios) {
      toggleScenarios.addEventListener('click', () => {
        this.scenariosExpanded = !this.scenariosExpanded;
        this.render();
      });
    }

    // Preset Klick & Quick-Create
    this.sidebarContainer.querySelectorAll('.preset-tree-item, .btn-create-from-preset').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const type = el.getAttribute('data-preset-type');
        if (type) {
          this.createNewScenario(type);
        }
      });
    });

    // Szenario Klick
    this.sidebarContainer.querySelectorAll('.scenario-tree-item').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.btn-delete-scenario') || e.target.closest('.btn-clone-scenario')) return;
        const id = el.getAttribute('data-scenario-id');
        this.selectScenario(id);
        this.fetchCapacityPreview();
      });
    });

    // Szenario Klonen / Duplizieren
    this.sidebarContainer.querySelectorAll('.btn-clone-scenario').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-scenario-id');
        this.duplicateScenario(id);
      });
    });

    // Szenario Löschen
    this.sidebarContainer.querySelectorAll('.btn-delete-scenario').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-scenario-id');
        this.deleteScenario(id);
      });
    });

    // Neu Buttons
    const newBtn = this.sidebarContainer.querySelector('#btn-new-scenario');
    if (newBtn) newBtn.addEventListener('click', () => this.createNewScenario());

    const emptyNewBtn = this.sidebarContainer.querySelector('#btn-new-scenario-empty');
    if (emptyNewBtn) emptyNewBtn.addEventListener('click', () => this.createNewScenario());

    // Suche mit Beibehaltung des Focus und Cursors
    const searchInput = this.sidebarContainer.querySelector('#input-scenario-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        const cursor = e.target.selectionStart;
        this.render();
        const newInp = this.sidebarContainer.querySelector('#input-scenario-search');
        if (newInp) {
          newInp.focus();
          newInp.setSelectionRange(cursor, cursor);
        }
      });
    }

    const clearSearch = this.sidebarContainer.querySelector('#btn-clear-scenario-search');
    if (clearSearch) {
      clearSearch.addEventListener('click', () => {
        this.searchQuery = '';
        this.render();
      });
    }

    // Sidebar Splitter Resize (User Rule 4)
    const splitter = this.sidebarContainer.querySelector('#loadtest-sidebar-splitter');
    if (splitter) {
      splitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = this.sidebarWidth;
        splitter.classList.add('dragging');

        const onMouseMove = (moveEv) => {
          const newWidth = Math.max(220, Math.min(600, startWidth + (moveEv.clientX - startX)));
          this.sidebarWidth = newWidth;
          this.sidebarContainer.style.width = `${newWidth}px`;
        };

        const onMouseUp = () => {
          splitter.classList.remove('dragging');
          localStorage.setItem('luprunner_controller_sidebar_width', this.sidebarWidth);
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      });
    }
  },

  attachMainEvents() {
    if (!this.mainContainer) return;

    // Wenn kein Szenario ausgewählt ist
    const centerNewBtn = this.mainContainer.querySelector('#btn-create-scenario-center');
    if (centerNewBtn) {
      centerNewBtn.addEventListener('click', () => this.createNewScenario());
      return;
    }

    // Header Toolbar Buttons
    const saveBtn = this.mainContainer.querySelector('#btn-save-scenario');
    if (saveBtn) saveBtn.addEventListener('click', () => this.saveScenario());

    const capBtn = this.mainContainer.querySelector('#btn-capacity-preview');
    if (capBtn) capBtn.addEventListener('click', () => this.fetchCapacityPreview());

    const runBtn = this.mainContainer.querySelector('#btn-start-run');
    if (runBtn) runBtn.addEventListener('click', () => this.startTestRun());

    const toggleInspBtn = this.mainContainer.querySelector('#btn-toggle-inspector');
    if (toggleInspBtn) {
      toggleInspBtn.addEventListener('click', () => {
        this.isInspectorOpen = !this.isInspectorOpen;
        this.render();
      });
    }

    // Szenario Name Input
    const nameInput = this.mainContainer.querySelector('#input-scenario-name');
    if (nameInput) {
      nameInput.addEventListener('change', (e) => {
        if (this.activeScenario) this.activeScenario.name = e.target.value;
      });
    }

    // Sub-Tabs Switching
    this.mainContainer.querySelectorAll('.controller-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab');
        this.activeTab = tab;
        this.render();
      });
    });

    // Preset Cards Klick (Wizard)
    this.mainContainer.querySelectorAll('.preset-card').forEach(card => {
      card.addEventListener('click', () => {
        const type = card.getAttribute('data-preset-type');
        this.applyPreset(type);
      });
    });

    // Workload-Type Toggle
    this.mainContainer.querySelectorAll('.btn-set-workload-type').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-type');
        if (this.activeScenario) {
          this.activeScenario.workload_type = type;
          this.render();
          this.fetchCapacityPreview();
        }
      });
    });

    this.mainContainer.querySelectorAll('.btn-set-load-profile-mode').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-mode') || 'phases';
        this.setLoadProfileMode(mode);
      });
    });

    // Basisdaten Inputs
    const descInput = this.mainContainer.querySelector('#input-scenario-desc');
    if (descInput) {
      descInput.addEventListener('change', (e) => {
        if (this.activeScenario) this.activeScenario.description = e.target.value;
      });
    }

    const targetVusInput = this.mainContainer.querySelector('#input-scenario-target-vus');
    if (targetVusInput) {
      targetVusInput.addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10) || 100;
        if (this.activeScenario) {
          this.setTargetVus(val);
          this.render();
          this.fetchCapacityPreview();
        }
      });
    }

    const durationInput = this.mainContainer.querySelector('#input-scenario-duration');
    if (durationInput) {
      durationInput.addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10) || 15;
        if (this.activeScenario) {
          this.setScenarioDuration(val);
          this.render();
          this.fetchCapacityPreview();
        }
      });
    }

    // Phasen-Dauer: Startup & Teardown (Punkt 8)
    const startupInput = this.mainContainer.querySelector('#input-startup-duration');
    if (startupInput) {
      startupInput.addEventListener('change', (e) => {
        if (this.activeScenario) this.activeScenario.startup_duration = e.target.value;
      });
    }

    const teardownInput = this.mainContainer.querySelector('#input-teardown-duration');
    if (teardownInput) {
      teardownInput.addEventListener('change', (e) => {
        if (this.activeScenario) this.activeScenario.teardown_duration = e.target.value;
      });
    }

    // Kurven-Fokus Scope (Punkt 9)
    this.mainContainer.querySelectorAll('.btn-curve-scope').forEach(btn => {
      btn.addEventListener('click', () => {
        if (this._getLoadProfileMode() !== 'scripts') {
          this.curveScope = 'all';
          this.selectedScriptCurveId = null;
          this.render();
          return;
        }
        this.curveScope = btn.getAttribute('data-scope') || 'all';
        this.selectedScriptCurveId = this.curveScope === 'all' ? null : this.curveScope;
        this.render();
      });
    });

    // Sprung von Skript-Tabelle direkt zur individuellen Kurve (Punkt 9)
    this.mainContainer.querySelectorAll('.btn-goto-script-curve').forEach(btn => {
      btn.addEventListener('click', () => {
        const scId = btn.getAttribute('data-script-id');
        if (scId) {
          if (this._getLoadProfileMode() === 'scripts') {
            this.curveScope = scId;
          }
          this.selectedScriptCurveId = scId;
          this.activeTab = 'curve';
          this.render();
        }
      });
    });

    // Sprung zum Gesamtgraphen
    this.mainContainer.querySelectorAll('.btn-goto-all-scripts-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeTab = 'curve';
        this.render();
      });
    });

    // Sprung aus der Multi-Skript Timeline-Tabelle direkt in den Stufen-Editor des Skripts
    this.mainContainer.querySelectorAll('.btn-goto-script-stages-from-all').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const scId = btn.getAttribute('data-script-id');
        if (scId) {
          if (this._getLoadProfileMode() === 'scripts') {
            this.curveScope = scId;
          } else {
            this.curveScope = 'all';
          }
          this.selectedScriptCurveId = scId;
          this.activeTab = 'curve';
          this.render();
          const stagesCard = this.mainContainer.querySelector('#stages-editor-card');
          if (stagesCard) stagesCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    });

    // STAGES EVENTS
    const addStageBtn = this.mainContainer.querySelector('#btn-add-stage');
    if (addStageBtn) addStageBtn.addEventListener('click', () => this.addStage());

    const addTeardownBtn = this.mainContainer.querySelector('#btn-add-teardown-stage');
    if (addTeardownBtn) addTeardownBtn.addEventListener('click', () => this.addTeardownStage());

    const reloadPresetBtn = this.mainContainer.querySelector('#btn-reload-stages-preset');
    if (reloadPresetBtn) {
      reloadPresetBtn.addEventListener('click', () => {
        if (this.activeScenario) this.applyPreset(this.activeScenario.test_type);
      });
    }

    // Interaktive Multi-Skript-Lastkurve initialisieren
    this.initInteractiveMultiCurve();

    this.mainContainer.querySelectorAll('.stage-row').forEach(row => {
      const idx = parseInt(row.getAttribute('data-stage-index'), 10);

      const typeSelect = row.querySelector('.stage-field-type');
      if (typeSelect) {
        typeSelect.addEventListener('change', (e) => {
          this.updateStage(idx, 'ramp_type', e.target.value);
          if (e.target.value === 'ramp-down') {
            this.updateStage(idx, 'target_vus', 0);
          }
        });
      }

      const targetInput = row.querySelector('.stage-field-target');
      if (targetInput) {
        targetInput.addEventListener('change', (e) => this.updateStage(idx, 'target_vus', e.target.value));
        targetInput.addEventListener('input', (e) => {
          const val = parseInt(e.target.value, 10);
          if (!isNaN(val)) {
            const stages = this._getActiveStages();
            if (stages && stages[idx]) {
              stages[idx].target_vus = Math.max(0, val);
              const svg = this.mainContainer?.querySelector('#loadtest-multi-curve-svg');
              if (svg) this.updateMultiSvgInPlace(svg);
            }
          }
        });
      }

      const durInput = row.querySelector('.stage-field-duration');
      if (durInput) {
        durInput.addEventListener('change', (e) => this.updateStage(idx, 'duration_str', e.target.value));
        durInput.addEventListener('input', (e) => {
          const sec = this.parseDurationSec(e.target.value);
          if (sec > 0) {
            const stages = this._getActiveStages();
            if (stages && stages[idx]) {
              stages[idx].duration_seconds = sec;
              stages[idx].duration_str = e.target.value;
              const svg = this.mainContainer?.querySelector('#loadtest-multi-curve-svg');
              if (svg) this.updateMultiSvgInPlace(svg);
            }
          }
        });
      }

      const descInp = row.querySelector('.stage-field-desc');
      if (descInp) {
        descInp.addEventListener('change', (e) => this.updateStage(idx, 'description', e.target.value));
      }

      const removeBtn = row.querySelector('.btn-remove-stage');
      if (removeBtn) {
        removeBtn.addEventListener('click', () => this.removeStage(idx));
      }
    });

    // SKRIPTE EVENTS & WEIGHTS
    this.mainContainer.querySelectorAll('.script-checkbox').forEach(cb => {
      cb.addEventListener('change', (e) => {
        const scriptId = cb.getAttribute('data-script-id');
        this.toggleScript(scriptId, cb.checked);
      });
    });

    // Allokations-Modus Toggle (% vs VUs) (Punkt 8)
    this.mainContainer.querySelectorAll('.btn-toggle-alloc-mode').forEach(btn => {
      btn.addEventListener('click', () => {
        const scriptId = btn.getAttribute('data-script-id');
        const item = this.activeScenario?.scripts_distribution?.find(d => d.script_id === scriptId);
        if (item) {
          const curMode = item.allocation_mode || 'percent';
          if (curMode === 'percent') {
            item.allocation_mode = 'absolute';
            item.target_vus = item.target_vus || this._getScriptEffectiveVus(item) || 20;
          } else {
            item.allocation_mode = 'percent';
            item.weight_percent = item.weight_percent || 20;
          }
          this.render();
          this.fetchCapacityPreview();
        }
      });
    });

    // Absolute VUs Input (Punkt 8)
    this.mainContainer.querySelectorAll('.script-absolute-vus-input').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        const item = this.activeScenario?.scripts_distribution?.find(d => d.script_id === scriptId);
        if (item) {
          item.target_vus = Math.max(0, parseInt(e.target.value, 10) || 0);
          this.render();
          this.fetchCapacityPreview();
        }
      });
    });

    this.mainContainer.querySelectorAll('.script-weight-slider').forEach(slider => {
      slider.addEventListener('input', (e) => {
        const scriptId = slider.getAttribute('data-script-id');
        this.adjustScriptWeightsIntelligently(scriptId, e.target.value);
      });
      slider.addEventListener('change', () => {
        this.fetchCapacityPreview();
      });
    });

    this.mainContainer.querySelectorAll('.script-weight-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        this.adjustScriptWeightsIntelligently(scriptId, e.target.value);
      });
      inp.addEventListener('change', () => {
        this.fetchCapacityPreview();
      });
    });

    this.mainContainer.querySelectorAll('.script-pacing-input').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        if (this.activeScenario?.scripts_distribution) {
          const item = this.activeScenario.scripts_distribution.find(d => d.script_id === scriptId);
          if (item) item.pacing_seconds = e.target.value;
        }
      });
    });

    // Start-Offset Änderungen in der Skript-Tabelle (Reiter 4)
    this.mainContainer.querySelectorAll('.script-offset-input').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        if (this.activeScenario?.scripts_distribution) {
          const item = this.activeScenario.scripts_distribution.find(d => d.script_id === scriptId);
          if (item) {
            item.start_offset = e.target.value.trim() || '0s';
            this.render();
          }
        }
      });
    });

    // Start-Offset Änderungen im Multi-Skript Graphen (Reiter 3)
    this.mainContainer.querySelectorAll('.script-offset-input-curve-tab').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        if (this.activeScenario?.scripts_distribution) {
          const item = this.activeScenario.scripts_distribution.find(d => d.script_id === scriptId);
          if (item) {
            item.start_offset = e.target.value.trim() || '0s';
            const tab4Inp = this.mainContainer.querySelector(`.script-offset-input[data-script-id="${scriptId}"]`);
            if (tab4Inp) tab4Inp.value = item.start_offset;
            this.updateMultiScriptElementsInPlace(scriptId);
          }
        }
      });
      inp.addEventListener('change', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        if (this.activeScenario?.scripts_distribution) {
          const item = this.activeScenario.scripts_distribution.find(d => d.script_id === scriptId);
          if (item) {
            item.start_offset = e.target.value.trim() || '0s';
            this.updateMultiScriptElementsInPlace(scriptId);
          }
        }
      });
    });

    // Skript-Dauer Änderungen im Multi-Skript Graphen (Reiter 2 Timeline)
    this.mainContainer.querySelectorAll('.script-duration-input-curve-tab').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        this.setScriptDuration(scriptId, e.target.value.trim());
      });
    });

    // Skript-Dauer Änderungen in der Skript-Tabelle (Reiter 3 Workload & Mix)
    this.mainContainer.querySelectorAll('.script-duration-input').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        this.setScriptDuration(scriptId, e.target.value.trim());
      });
    });

    // Allokations-Änderungen im Multi-Skript Graphen (Reiter 3) - Slider & Input
    this.mainContainer.querySelectorAll('.script-all-tab-weight-slider').forEach(slider => {
      slider.addEventListener('input', (e) => {
        const scriptId = slider.getAttribute('data-script-id');
        this.adjustScriptWeightsIntelligently(scriptId, e.target.value);
      });
      slider.addEventListener('change', () => {
        this.fetchCapacityPreview();
      });
    });

    this.mainContainer.querySelectorAll('.script-all-tab-weight-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        this.adjustScriptWeightsIntelligently(scriptId, e.target.value);
      });
      inp.addEventListener('change', () => {
        this.fetchCapacityPreview();
      });
    });

    // Allokations-Änderungen im Multi-Skript Graphen (Reiter 3) - Feste VUs
    this.mainContainer.querySelectorAll('.script-all-tab-vus-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        if (this.activeScenario?.scripts_distribution) {
          const item = this.activeScenario.scripts_distribution.find(d => d.script_id === scriptId);
          if (item) {
            item.target_vus = Math.max(0, parseInt(e.target.value, 10) || 0);
            const tab4Inp = this.mainContainer.querySelector(`.script-absolute-vus-input[data-script-id="${scriptId}"]`);
            if (tab4Inp) tab4Inp.value = item.target_vus;
            this.updateMultiScriptElementsInPlace(scriptId);
          }
        }
      });
      inp.addEventListener('change', () => {
        const scriptId = inp.getAttribute('data-script-id');
        this.updateMultiScriptElementsInPlace(scriptId);
        this.fetchCapacityPreview();
      });
    });

    // Kurven-Sichtbarkeit im Multi-Skript Graphen umschalten
    this.mainContainer.querySelectorAll('.btn-toggle-script-curve-visibility').forEach(btn => {
      btn.addEventListener('click', () => {
        const scriptId = btn.getAttribute('data-script-id');
        if (scriptId) {
          if (this.hiddenScriptCurveIds.has(scriptId)) {
            this.hiddenScriptCurveIds.delete(scriptId);
          } else {
            this.hiddenScriptCurveIds.add(scriptId);
          }
          this.render();
        }
      });
    });

    // Zeilen-Klick in der Multi-Kurven Tabelle zur Selektion & Vordergrund-Fokussierung im Graphen
    this.mainContainer.querySelectorAll('.multi-curve-table-row').forEach(row => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('input, button, a, select')) return;
        const scriptId = row.getAttribute('data-script-id');
        if (scriptId) {
          this.selectScriptCurve(scriptId);
        }
      });
    });

    // Klick auf Legenden-Badge über dem Graphen zur Selektion
    this.mainContainer.querySelectorAll('.multi-curve-legend-item').forEach(item => {
      item.addEventListener('click', (e) => {
        if (e.target.closest('button, .btn-toggle-script-curve-visibility')) return;
        const scriptId = item.getAttribute('data-script-id');
        if (scriptId) {
          this.selectScriptCurve(scriptId);
        }
      });
    });

    const balanceBtn = this.mainContainer.querySelector('#btn-balance-scripts');
    if (balanceBtn) balanceBtn.addEventListener('click', () => this.balanceScriptWeights());

    // AGENT ALLOCATION MODE
    const agentModeSelect = this.mainContainer.querySelector('#select-agent-mode');
    if (agentModeSelect) {
      agentModeSelect.addEventListener('change', (e) => {
        if (this.activeScenario) {
          this.activeScenario.agent_allocation_mode = e.target.value;
          this.fetchCapacityPreview();
        }
      });
    }

    // SLA CHECKBOXES
    this.mainContainer.querySelectorAll('.sla-checkbox').forEach(cb => {
      cb.addEventListener('change', (e) => {
        const slaId = cb.getAttribute('data-sla-id');
        this.toggleSla(slaId, cb.checked);
      });
    });

    // CIRCUIT BREAKER INPUTS
    const circuitErr = this.mainContainer.querySelector('#circuit-max-error-rate');
    if (circuitErr) {
      circuitErr.addEventListener('change', (e) => {
        if (!this.activeScenario.circuit_breaker) this.activeScenario.circuit_breaker = {};
        this.activeScenario.circuit_breaker.max_error_rate_pct = parseFloat(e.target.value) || 10;
      });
    }

    const circuitP95 = this.mainContainer.querySelector('#circuit-max-p95');
    if (circuitP95) {
      circuitP95.addEventListener('change', (e) => {
        if (!this.activeScenario.circuit_breaker) this.activeScenario.circuit_breaker = {};
        this.activeScenario.circuit_breaker.max_p95_ms = parseInt(e.target.value, 10) || 5000;
      });
    }

    const circuitWin = this.mainContainer.querySelector('#circuit-window-sec');
    if (circuitWin) {
      circuitWin.addEventListener('change', (e) => {
        if (!this.activeScenario.circuit_breaker) this.activeScenario.circuit_breaker = {};
        this.activeScenario.circuit_breaker.time_window_seconds = parseInt(e.target.value, 10) || 30;
      });
    }

    const circuitAbortAgent = this.mainContainer.querySelector('#circuit-abort-agent');
    if (circuitAbortAgent) {
      circuitAbortAgent.addEventListener('change', (e) => {
        if (!this.activeScenario.circuit_breaker) this.activeScenario.circuit_breaker = {};
        this.activeScenario.circuit_breaker.abort_on_agent_failure = e.target.checked;
      });
    }

    // RELEASE SELECTOR
    const releaseSelect = this.mainContainer.querySelector('#select-controller-release');
    if (releaseSelect) {
      releaseSelect.addEventListener('change', (e) => {
        this.selectedReleaseId = e.target.value;
        this._syncScriptsFromRelease();
        this.render();
      });
    }

    // RELEASE BUTTON (IN TAB 3)
    const releaseNewBtn = this.mainContainer.querySelector('#btn-release-new-version');
    if (releaseNewBtn) {
      releaseNewBtn.addEventListener('click', () => this.promptCreateRelease());
    }

    // INSPECTOR RECALCULATE & CLOSE
    const recalcBtn = this.mainContainer.querySelector('#btn-recalculate-capacity');
    if (recalcBtn) recalcBtn.addEventListener('click', () => this.fetchCapacityPreview());

    const closeInspBtn = this.mainContainer.querySelector('#btn-close-inspector');
    if (closeInspBtn) {
      closeInspBtn.addEventListener('click', () => {
        this.isInspectorOpen = false;
        this.render();
      });
    }

    // INSPECTOR SPLITTER DRAG (User Rule 4)
    const inspSplitter = this.mainContainer.querySelector('#loadtest-inspector-splitter');
    const inspContainer = this.mainContainer.querySelector('#loadtest-inspector-container');
    if (inspSplitter && inspContainer) {
      inspSplitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = this.inspectorWidth;
        inspSplitter.classList.add('dragging');

        const onMouseMove = (moveEv) => {
          // Drag nach links vergrößert Inspector
          const diff = startX - moveEv.clientX;
          const newWidth = Math.max(260, Math.min(600, startWidth + diff));
          this.inspectorWidth = newWidth;
          inspContainer.style.width = `${newWidth}px`;
        };

        const onMouseUp = () => {
          inspSplitter.classList.remove('dragging');
          localStorage.setItem('luprunner_controller_inspector_width', this.inspectorWidth);
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      });
    }
  }
};
