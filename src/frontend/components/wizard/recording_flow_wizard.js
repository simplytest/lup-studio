/**
 * recording_flow_wizard.js
 * Controller für den vierstufigen Recording-to-Flow Workflow.
 *
 * Strikte Clean-Code-Trennung gemäß AGENTS.md Rule 1: Reiner Controller ohne Inline-HTML.
 */

import { renderRecordingFlowWizardTemplate, getHarDisplayName } from './recording_flow_wizard.template.js?v=20261110a';
import { analyzeDualHarCorrelations } from '@shared/flow/correlate/dual_har_correlator.js';
import { getAllCorrelationRules, scanHarEntriesWithCatalogRules } from '@shared/flow/correlate/correlation_rules_catalog.js';
import { harToFlowIR } from '@shared/flow/transpile/har_to_flow.js';
import { compileFlowToK6 } from '@shared/flow/compile/k6_compiler.js';
import { compileFlowToJMeter } from '@shared/flow/compile/jmeter_compiler.js';
import '@shared/flow/plugins/index.js'; // Stellt sicher, dass Builtin-Flow-Plugins registriert sind

export class RecordingFlowWizard {
  constructor(options = {}) {
    this.onOpenFlowStudio = options.onOpenFlowStudio || null;
    this.onOpenCodeEditor = options.onOpenCodeEditor || null;
    this.onOpenHarStudio = options.onOpenHarStudio || null;
    this.onProjectUpdated = options.onProjectUpdated || null;

    this.container = null;
    this.project = null;
    this.currentStep = 1;
    this.notice = null;

    // Step 1 State
    this.startUrl = 'https://test.k6.io';
    this.recordingScriptName = 'user_journey.har';
    this.recordingEngine = 'cdp';
    this.selectedBrowserId = 'chrome';
    this.availableBrowsers = [];
    this.captureBrowserEvents = true;
    this.isRecordingPrimary = false;
    this.recordingStartTime = null;
    this.recordingElapsed = '00:00';
    this.liveRequestsCount = 0;
    this.liveEventsCount = 0;
    this.pollTimer = null;

    // Primary and replay HAR state.
    this.primaryHarScript = null;
    this.primaryAnalysis = null;
    this.primaryRawHarObj = null;
    this.primaryEvents = [];
    this.primarySelectedEntryIds = new Set();
    this.previewEntryId = null;

    this.replayHarScript = null;
    this.replayAnalysis = null;
    this.replayRawHarText = null;
    this.replayRawHarObj = null;
    this.replaySelectedEntryIds = new Set();
    this.replayError = null;
    this.replayRunStarted = false;

    // Shared request filters applied to both HAR analyses.
    this.filterHideStatic = true;
    this.filterHideScripts = true;
    this.filterHide304 = true;
    this.excludedDomains = new Set();
    this.harFilterSearch = '';
    this.harFilterCategory = 'all';

    // Event-driven replay state.
    this.eventActions = [];
    this.replayStepDelay = 0.8;
    this.isRunningReplay = false;

    // Correlation rules and generated Flow state.
    this.detectedCorrelations = [];
    this.manualCorrelations = [];
    this.correlationRuleCatalog = [];
    this.approvedCorrelationIds = new Set();
    this.selectedCorrelationIds = new Set();
    this.correlationSelectionApplied = false;
    this.transpiledFlow = null;
    this.flowFileName = 'user_journey.flow.json';
    this.artifactStack = [];

    this.selectedOutputTypes = new Set(['k6_http']);
    this.outputNames = {};
    this.outputArtifacts = [];
    this.saveRecipe = false;
    this.saveReplayRecording = false;
    this.isSavingOutputs = false;
  }

  async open(project, container, initialHarScript = null) {
    this.project = project;
    if (container) this.container = container;
    this.notice = null;
    this.primaryHarScript = null;
    this.primaryAnalysis = null;
    this.primaryRawHarObj = null;
    this.primaryEvents = [];
    this.primarySelectedEntryIds = new Set();
    this.previewEntryId = null;
    this.replayHarScript = null;
    this.replayAnalysis = null;
    this.replayRawHarText = null;
    this.replayRawHarObj = null;
    this.replaySelectedEntryIds = new Set();
    this.replayError = null;
    this.replayRunStarted = false;
    this.filterHideStatic = true;
    this.filterHideScripts = true;
    this.filterHide304 = true;
    this.excludedDomains = new Set();
    this.harFilterSearch = '';
    this.harFilterCategory = 'all';
    this.detectedCorrelations = [];
    this.manualCorrelations = [];
    this.correlationRuleCatalog = getAllCorrelationRules();
    this.approvedCorrelationIds = new Set();
    this.selectedCorrelationIds = new Set();
    this.correlationSelectionApplied = false;
    this.transpiledFlow = null;
    this.artifactStack = [];
    this.selectedOutputTypes = new Set(['k6_http']);
    this.outputNames = {};
    this.outputArtifacts = [];
    this.saveRecipe = false;
    this.saveReplayRecording = false;
    this.isSavingOutputs = false;

    await this.loadPreferredBrowserSetting();

    if (initialHarScript) {
      await this.loadHarScriptIntoWizard(initialHarScript, 'primary');
      this.currentStep = 1;
    } else {
      this.currentStep = 1;
    }

    this.render();
  }

  async loadPreferredBrowserSetting() {
    let pref = 'auto';
    try {
      const raw = localStorage.getItem('luprunner_settings');
      if (raw) {
        const parsed = JSON.parse(raw);
        const recordingSettings = parsed.recordingSettings || {};
        if (parsed.preferredBrowserId || recordingSettings.preferredBrowserId) {
          pref = parsed.preferredBrowserId || recordingSettings.preferredBrowserId;
        }
      }
    } catch (_) {}

    try {
      const res = await fetch('/api/v1/recording/browsers');
      if (res.ok) {
        const all = await res.json();
        const chromiumIds = new Set(['chrome', 'vivaldi', 'brave', 'edge', 'chromium']);
        this.availableBrowsers = all.filter(b => b.installed && (b.is_chromium || chromiumIds.has(b.id)));
      }
    } catch (_) {}

    if (pref && pref !== 'auto' && this.availableBrowsers.some(b => b.id === pref)) {
      this.selectedBrowserId = pref;
    } else if (this.availableBrowsers.length > 0) {
      this.selectedBrowserId = this.availableBrowsers[0].id;
    } else {
      this.selectedBrowserId = pref !== 'auto' ? pref : 'chrome';
    }
  }

  showNotice(text, type = 'success') {
    this.notice = { text, type };
    this.render();
  }

  async loadHarScriptIntoWizard(script, mode = 'primary') {
    if (!this.project || !script) return;
    const token = localStorage.getItem('luprunner_token');
    const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

    try {
      // 1. HAR-Analyse vom Backend abrufen
      const res = await fetch(`/api/v1/projects/${this.project.id}/har/scripts/${script.id}/analysis`, { headers });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HAR-Analyse fehlgeschlagen (HTTP ${res.status})`);
      }
      const analysis = await res.json();

      // 2. Roh-HAR Content für späteres Flow-Transpiling laden
      let rawHarObj = null;
      let rawHarText = null;
      const scriptRes = await fetch(`/api/v1/projects/${this.project.id}/scripts/${script.id}`, { headers });
      if (scriptRes.ok) {
        const fullScript = await scriptRes.json();
        script.content = fullScript.content;
        rawHarText = fullScript.content || fullScript.raw_har_content || null;
        try {
          rawHarObj = JSON.parse(rawHarText);
        } catch (_) {}
      }

      if (mode === 'primary') {
        const recipe = script.script_options_json?.har_recipe || null;
        this.detectedCorrelations = [];
        this.selectedCorrelationIds.clear();
        this.approvedCorrelationIds.clear();
        this.correlationSelectionApplied = false;
        this.transpiledFlow = null;
        this.replayHarScript = null;
        this.replayAnalysis = null;
        this.replayRawHarText = null;
        this.replayRawHarObj = null;
        this.replaySelectedEntryIds.clear();
        this.replayError = null;
        this.replayRunStarted = false;
        this.manualCorrelations = (recipe?.correlations || [])
          .filter(correlation => correlation.manual)
          .map(correlation => ({
            ...correlation,
            source_entry_id: Number(correlation.source_entry_id)
          }));
        this.primaryHarScript = script;
        this.primaryAnalysis = analysis;
        this.primaryRawHarObj = rawHarObj;
        this.primaryEvents = analysis.browser_events || script.script_options_json?.raw_events_json || [];
        this.previewEntryId = analysis.entries?.[0]?.id ?? null;
        this.initEventActionsFromPrimary();

        this.excludedDomains.clear();
        if (Array.isArray(recipe?.excluded_domains)) {
          recipe.excluded_domains.forEach(domain => this.excludedDomains.add(domain));
        } else {
          (analysis.domains || []).forEach(d => {
            if (d.is_tracker) this.excludedDomains.add(d.domain);
          });
        }
        this.filterHideStatic = recipe?.filter_assets ?? true;
        this.filterHideScripts = recipe?.filter_scripts ?? true;
        this.filterHide304 = recipe?.filter_status_304 ?? true;
        this.applyFiltersToSet(this.primaryAnalysis, this.primarySelectedEntryIds);
        if (Array.isArray(recipe?.selected_entry_ids)) {
          const savedSelection = new Set(recipe.selected_entry_ids.map(Number));
          this.primarySelectedEntryIds = new Set(
            [...this.primarySelectedEntryIds].filter(id => savedSelection.has(Number(id)))
          );
        }
        this.refreshAutocorrelations();
        if (Array.isArray(recipe?.correlations)) {
          const savedIds = recipe.correlations.filter(correlation => correlation.auto_apply)
            .map(correlation => correlation.id);
          this.selectedCorrelationIds = new Set(savedIds);
          this.approvedCorrelationIds = new Set(savedIds);
          this.correlationSelectionApplied = true;
        }

        const disp = getHarDisplayName(script) || script.name || 'user_journey';
        const stem = disp.replace(/\.(har|flow\.json|js|jmx)$/i, '').replace(/[^a-zA-Z0-9_.-]/g, '_');
        this.flowFileName = `${stem}.flow.json`;
        this.outputNames = {
          flow: `${stem}.flow.json`,
          k6_http: `${stem}.k6.js`,
          jmeter: `${stem}.jmeter.jmx`
        };
        this.updateArtifactStack();
      } else {
        this.replayHarScript = script;
        this.replayAnalysis = analysis;
        this.replayRawHarText = rawHarText;
        this.replayRawHarObj = rawHarObj;
        this.saveReplayRecording = false;
        this.applyFiltersToSet(this.replayAnalysis, this.replaySelectedEntryIds);
        this.updateArtifactStack();
      }
    } catch (e) {
      this.showNotice(e.message, 'error');
    }
  }

  initEventActionsFromPrimary() {
    const rawEvents = this.primaryAnalysis?.browser_events || this.primaryEvents || [];
    const actions = [];
    const targetUrl =
      this.primaryHarScript?.script_options_json?.target_url ||
      this.primaryAnalysis?.entries?.[0]?.url ||
      this.startUrl;

    if (targetUrl) {
      actions.push({ type: 'navigate', url: targetUrl });
    }

    rawEvents.forEach(ev => {
      const p = ev.payload || ev;
      const t = (ev.type || '').toLowerCase();
      if (t === 'navigation' || t === 'navigate') {
        const navUrl = p.url || ev.url;
        if (navUrl && (!actions.length || actions[actions.length - 1].url !== navUrl)) {
          actions.push({ type: 'navigate', url: navUrl });
        }
      } else if (t === 'dom_click' || t === 'click') {
        actions.push({
          type: 'click',
          selector: p.selector || 'button',
          text: p.text || ''
        });
      } else if (t === 'dom_input' || t === 'fill') {
        actions.push({
          type: 'fill',
          selector: p.selector || 'input',
          value: p.value || ''
        });
      } else if (t === 'wait_timeout' || t === 'wait') {
        actions.push({
          type: 'wait_timeout',
          duration_ms: p.duration_ms || 1000
        });
      }
    });

    if (actions.length === 1 && actions[0].type === 'navigate') {
      actions.push({ type: 'wait_timeout', duration_ms: 1500 });
    }

    this.eventActions = actions;
  }

  applyFiltersToSet(analysis, targetSet) {
    targetSet.clear();
    if (!analysis || !Array.isArray(analysis.entries)) return;

    const staticCats = new Set(['image', 'images', 'font', 'fonts', 'stylesheet', 'styles', 'media']);
    for (const e of analysis.entries) {
      if (this.excludedDomains.has(e.domain)) continue;
      if (this.filterHide304 && e.status === 304) continue;
      const cat = (e.category || '').toLowerCase();
      if (this.filterHideStatic && staticCats.has(cat)) continue;
      if (this.filterHideScripts && (cat === 'script' || cat === 'scripts' || /\.js(\?.*)?$/i.test(e.url || ''))) continue;
      targetSet.add(e.id);
    }
  }

  refreshAutocorrelations() {
    if (!this.primaryAnalysis) return;
    const entries = (this.primaryAnalysis.entries || []).filter(e => this.primarySelectedEntryIds.has(e.id));
    const base = (this.primaryAnalysis.correlations || []).filter(c =>
      this.primarySelectedEntryIds.has(c.source_entry_id)
    );
    const manual = this.manualCorrelations.filter(c =>
      this.primarySelectedEntryIds.has(c.source_entry_id)
    );
    const detected = [...base, ...scanHarEntriesWithCatalogRules(entries, base), ...manual];
    const unique = new Map();
    detected.forEach(c => unique.set(c.id || `${c.source_entry_id}:${c.token_name || c.var_name}`, c));
    const priorIds = new Set(this.detectedCorrelations.map(c => c.id));
    this.detectedCorrelations = Array.from(unique.values());
    this.detectedCorrelations.forEach(c => {
      const id = c.id || `${c.source_entry_id}:${c.token_name || c.var_name}`;
      c.id = id;
      if (!priorIds.has(id)) this.selectedCorrelationIds.add(id);
    });
    const currentIds = new Set(this.detectedCorrelations.map(c => c.id));
    this.selectedCorrelationIds = new Set([...this.selectedCorrelationIds].filter(id => currentIds.has(id)));
    this.approvedCorrelationIds = new Set([...this.approvedCorrelationIds].filter(id => currentIds.has(id)));
    if (this.detectedCorrelations.some(correlation => !priorIds.has(correlation.id))) {
      this.correlationSelectionApplied = false;
    }
  }

  updateArtifactStack() {
    const stack = [];
    if (this.primaryHarScript) {
      stack.push({
        type: 'Recording',
        name: getHarDisplayName(this.primaryHarScript),
        count: this.primaryAnalysis?.entries?.length || 0,
        saved: !!this.primaryHarScript.id
      });
      stack.push({
        type: 'Verarbeitung',
        name: 'Regeln & Filter',
        count: this.primarySelectedEntryIds.size
      });
    }
    if (this.replayAnalysis) {
      stack.push({
        type: 'Replay',
        name: getHarDisplayName(this.replayHarScript),
        count: this.replaySelectedEntryIds.size,
        saved: !!this.replayHarScript?.id
      });
    }
    if (this.transpiledFlow) {
      stack.push({
        type: 'Flow-Entwurf',
        name: 'Noch nicht gespeichert',
        count: this.transpiledFlow.sections?.action?.length || 0
      });
    }
    (this.outputArtifacts || []).forEach(artifact => {
      stack.push({ type: artifact.type, name: artifact.name, count: null, saved: true });
    });
    this.artifactStack = stack;
  }

  buildFlowAndCorrelations() {
    if (!this.primaryAnalysis) return null;

    const primaryEntries = (this.primaryAnalysis.entries || []).filter(e =>
      this.primarySelectedEntryIds.has(e.id)
    );
    const replayEntries = (this.replayAnalysis?.entries || []).filter(e =>
      this.replaySelectedEntryIds.has(e.id)
    );

    // Add event-replay matches to the correlations found in the primary HAR.
    const baseCorrs = (this.primaryAnalysis.correlations || []).filter(c =>
      this.primarySelectedEntryIds.has(c.source_entry_id)
    );
    const priorIds = new Set(this.detectedCorrelations.map(c => c.id));
    const catalogCorrs = scanHarEntriesWithCatalogRules(primaryEntries, baseCorrs);
    const dualHarCorrs = analyzeDualHarCorrelations(primaryEntries, replayEntries, [...baseCorrs, ...catalogCorrs]);
    const uniqueCorrelations = new Map();
    const manualCorrs = this.manualCorrelations.filter(c =>
      this.primarySelectedEntryIds.has(c.source_entry_id)
    );
    [...baseCorrs, ...catalogCorrs, ...dualHarCorrs, ...manualCorrs].forEach(c => {
      uniqueCorrelations.set(c.id || `${c.source_entry_id}:${c.token_name || c.var_name}`, c);
    });
    this.detectedCorrelations = Array.from(uniqueCorrelations.values());
    this.detectedCorrelations.forEach(c => {
      const id = c.id || `${c.source_entry_id}:${c.token_name || c.var_name}`;
      c.id = id;
      if (!priorIds.has(id)) {
        this.selectedCorrelationIds.add(id);
        this.approvedCorrelationIds.add(id);
      }
    });

    // 2. Gefiltertes HAR-Objekt für harToFlowIR aufbauen
    let harForTranspile = this.primaryRawHarObj;
    if (!harForTranspile || !harForTranspile.log?.entries) {
      harForTranspile = {
        log: {
          version: '1.2',
          pages: [{ id: 'page_1', title: this.primaryHarScript?.name || 'Recorded Flow' }],
          entries: primaryEntries.map(e => ({
            _id: e.id,
            pageref: e.transaction || 'page_1',
            startedDateTime: e.started_date_time || new Date().toISOString(),
            time: e.time_ms || 50,
            request: {
              method: e.method || 'GET',
              url: e.url,
              headers: e.request_headers || [],
              postData: e.post_data ? { mimeType: e.post_mime || 'application/json', text: e.post_data } : undefined
            },
            response: {
              status: e.status || 200,
              headers: e.response_headers || [],
              content: {
                mimeType: e.mime_type || 'application/json',
                text: e.response_body || e.response_body_preview || ''
              }
            }
          }))
        }
      };
    } else {
      harForTranspile = JSON.parse(JSON.stringify(harForTranspile));
      harForTranspile.log.entries.forEach((entry, index) => {
        entry._id = this.primaryAnalysis.entries[index]?.id ?? index;
      });
    }

    try {
      const flowName = (this.flowFileName || 'user_journey').replace(/\.flow(\.json)?$/i, '');
      const selectedEntryIds = Array.from(this.primarySelectedEntryIds).filter(id => {
        if (!this.filterHideScripts) return true;
        const entry = this.primaryAnalysis.entries.find(item => item.id === id);
        return !entry || (
          !['script', 'scripts'].includes((entry.category || '').toLowerCase()) &&
          !/\.js(\?.*)?$/i.test(entry.url || '')
        );
      });
      const flow = harToFlowIR(harForTranspile, {
        name: flowName,
        filterAssets: false,
        filterScripts: false,
        filterStatus304: false,
        excludedDomains: [],
        blacklistedDomains: [],
        selectedEntryIds
      });

      this.injectApprovedCorrelationsIntoFlow(flow, selectedEntryIds);
      this.transpiledFlow = flow;
      this.updateArtifactStack();
      return flow;
    } catch (e) {
      this.showNotice(`Flow-Transpilierung Hinweis: ${e.message}`, 'error');
      return null;
    }
  }

  injectApprovedCorrelationsIntoFlow(flow, sourceEntryIds = []) {
    if (!flow || !Array.isArray(flow.sections?.action)) return;
    const actionNodes = flow.sections.action.filter(n => n.type === 'http.request');
    const activeCorrs = this.detectedCorrelations.filter(c => this.approvedCorrelationIds.has(c.id));
    const sourceNodeByEntryId = new Map(
      sourceEntryIds.map((entryId, index) => [Number(entryId), actionNodes[index]])
    );

    for (const corr of activeCorrs) {
      const exactVal = corr.exact_value;
      const varName = corr.var_name;
      if (!varName) continue;

      let sourceNode = sourceNodeByEntryId.get(Number(corr.source_entry_id));
      if (!sourceNode) {
        sourceNode = actionNodes.find(node =>
          (corr.source_url && node.config?.url?.includes(corr.source_url)) ||
          (exactVal && node.recordedResponse?.body?.includes(exactVal))
        );
      }

      if (sourceNode) {
        const srcNode = sourceNode;
        if (!Array.isArray(srcNode.config.extractors)) srcNode.config.extractors = [];
        const alreadyHas = srcNode.config.extractors.some(ex => ex.var === varName);
        if (!alreadyHas) {
          if (corr.extractor_type === 'boundary' && corr.left_boundary) {
            srcNode.config.extractors.push({
              type: 'boundary',
              from: 'body',
              left: corr.left_boundary,
              right: corr.right_boundary || '"',
              var: varName
            });
          } else if (corr.extractor_type === 'header') {
            srcNode.config.extractors.push({
              type: 'header',
              name: corr.extract_path || corr.token_name,
              var: varName
            });
          } else if (corr.extractor_type === 'cookie') {
            srcNode.config.extractors.push({
              type: 'cookie',
              name: corr.extract_path || corr.token_name,
              var: varName
            });
          } else if (corr.extractor_type === 'json_body') {
            srcNode.config.extractors.push({
              type: 'jsonpath',
              path: corr.extract_path ? `$.${corr.extract_path.replace(/^\$\.?/, '')}` : `$.${varName}`,
              var: varName
            });
          } else {
            srcNode.config.extractors.push({
              type: 'regex',
              from: 'body',
              expression: corr.extract_path || `${varName}=([^&"\\s]+)`,
              group: 1,
              var: varName
            });
          }
        }

        // In nachfolgenden Knoten exactVal durch {{ vars.<varName> }} ersetzen
        if (exactVal && exactVal.length >= 4) {
          const placeholder = `{{ vars.${varName} }}`;
          const sourceNodeIdx = actionNodes.indexOf(srcNode);
          for (let j = sourceNodeIdx + 1; j < actionNodes.length; j++) {
            const targetNode = actionNodes[j];
            if (targetNode.config?.url && targetNode.config.url.includes(exactVal)) {
              targetNode.config.url = targetNode.config.url.split(exactVal).join(placeholder);
            }
            if (targetNode.config?.body?.content && typeof targetNode.config.body.content === 'string' && targetNode.config.body.content.includes(exactVal)) {
              targetNode.config.body.content = targetNode.config.body.content.split(exactVal).join(placeholder);
            }
            if (targetNode.config?.headers && typeof targetNode.config.headers === 'object') {
              for (const [hk, hv] of Object.entries(targetNode.config.headers)) {
                if (typeof hv === 'string' && hv.includes(exactVal)) {
                  targetNode.config.headers[hk] = hv.split(exactVal).join(placeholder);
                }
              }
            }
          }
        }
      }
    }
  }

  render() {
    if (!this.container) return;

    this.container.innerHTML = renderRecordingFlowWizardTemplate(this);
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
    this.bindEvents();
  }

  bindEvents() {
    if (!this.container) return;

    // Stepper Navigation
    this.container.querySelectorAll('.wizard-step-btn').forEach(btn => {
      btn.onclick = () => {
        const target = parseInt(btn.getAttribute('data-step'), 10);
        if (target >= 1 && target <= 4) {
          this.goToStep(target);
        }
      };
    });

    this.container.querySelector('#btn-wizard-prev')?.addEventListener('click', () => {
      if (this.currentStep > 1) this.goToStep(this.currentStep - 1);
    });

    this.container.querySelector('#btn-wizard-next')?.addEventListener('click', () => {
      if (this.currentStep < 4) this.goToStep(this.currentStep + 1);
    });

    this.container.querySelector('#btn-wizard-skip-step')?.addEventListener('click', () => {
      if (this.currentStep === 2) {
        this.selectedCorrelationIds.clear();
        this.approvedCorrelationIds.clear();
        this.correlationSelectionApplied = true;
        this.goToStep(3);
      }
    });

    this.container.querySelector('#btn-wizard-discard')?.addEventListener('click', () => {
      if (this.isRecordingPrimary || this.isRunningReplay) {
        this.showNotice('Beende zuerst die laufende Aufnahme, bevor du den Wizard schließt.', 'warning');
        return;
      }
      window.app?.tabBar?.closeTab('recording_wizard_tab');
    });

    this.container.querySelector('#btn-wizard-dismiss-notice')?.addEventListener('click', () => {
      this.notice = null;
      this.render();
    });

    // Step 1 Events
    if (this.currentStep === 1) {
      this.bindStep1Events();
      this.bindRequestSelectionEvents();
    } else if (this.currentStep === 2) {
      this.bindCorrelationEvents();
    } else if (this.currentStep === 3) {
      this.bindStep3Events();
    } else if (this.currentStep === 4) {
      this.bindOutputEvents();
    }
  }

  goToStep(step) {
    if (step < 1 || step > 4) return;
    if (step === 3 && !this.correlationSelectionApplied) {
      this.showNotice('Übernimm die Regelauswahl oder überspringe den Regelschritt, bevor das Replay startet.', 'warning');
      return;
    }
    if (step === 4 && !this.replayAnalysis) {
      this.showNotice('Das automatische Event-Replay muss abgeschlossen sein, bevor du Ergebnisse erzeugst.', 'warning');
      return;
    }
    if (step === 4) {
      this.buildFlowAndCorrelations();
    }
    this.currentStep = step;
    this.render();
    if (step === 3 && !this.replayRunStarted && !this.replayAnalysis) {
      this.replayRunStarted = true;
      this.runEventReplay();
    }
  }

  bindStep1Events() {
    const startBtn = this.container.querySelector('#btn-wiz-start-primary-rec');
    if (startBtn) {
      startBtn.onclick = async () => {
        this.startUrl = this.container.querySelector('#wiz-input-start-url')?.value?.trim() || 'https://test.k6.io';
        this.recordingScriptName = this.container.querySelector('#wiz-input-script-name')?.value?.trim() || 'primary_recording.har';
        if (!this.recordingScriptName.toLowerCase().endsWith('.har')) {
          this.recordingScriptName += '.har';
        }
        this.recordingEngine = this.container.querySelector('#wiz-select-rec-engine')?.value || 'cdp';
        this.selectedBrowserId = this.container.querySelector('#wiz-select-rec-browser')?.value || this.selectedBrowserId || 'chrome';
        this.captureBrowserEvents = !!this.container.querySelector('#wiz-check-capture-events')?.checked;

        try {
          const token = localStorage.getItem('luprunner_token');
          const res = await fetch('/api/v1/recording/session/start', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
              url: this.startUrl,
              browser_id: this.selectedBrowserId,
              recording_engine: this.recordingEngine,
              capture_browser_events: this.captureBrowserEvents,
              script_name: this.recordingScriptName,
              project_id: this.project?.id || null
            })
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Start der Aufnahme fehlgeschlagen');
          }
          this.isRecordingPrimary = true;
          this.recordingStartTime = Date.now();
          this.startRecordingPolling();
          this.render();
        } catch (e) {
          this.showNotice(e.message, 'error');
        }
      };
    }

    const stopBtn = this.container.querySelector('#btn-wiz-stop-primary-rec');
    if (stopBtn) {
      stopBtn.onclick = () => this.stopPrimaryRecording();
    }

    this.container.querySelectorAll('.wiz-select-existing-har').forEach(el => {
      el.onclick = async () => {
        const sid = el.getAttribute('data-script-id');
        const script = (this.project?.scripts || []).find(s => s.id === sid);
        if (script) {
          await this.loadHarScriptIntoWizard(script, 'primary');
          this.render();
        }
      };
    });

    this.container.querySelector('#btn-wiz-clear-primary-har')?.addEventListener('click', () => {
      this.primaryHarScript = null;
      this.primaryAnalysis = null;
      this.primaryRawHarObj = null;
      this.primarySelectedEntryIds.clear();
      this.showNotice('Primär-HAR Verknüpfung gelöst. Sie können nun eine andere Aufnahme wählen oder neu aufzeichnen.', 'info');
    });

  }

  startRecordingPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(async () => {
      try {
        const res = await fetch('/api/v1/recording/session/status');
        if (!res.ok) return;
        const data = await res.json();
        if (!data.active) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
          this.isRecordingPrimary = false;
          if (data.result) {
            await this.handlePrimaryRecordingResult(data.result);
          }
          return;
        }
        this.liveRequestsCount = data.flows_count || 0;
        this.liveEventsCount = data.events_count || 0;
        const secs = data.elapsed_seconds || Math.floor((Date.now() - this.recordingStartTime) / 1000);
        const mm = String(Math.floor(secs / 60)).padStart(2, '0');
        const ss = String(secs % 60).padStart(2, '0');
        this.recordingElapsed = `${mm}:${ss}`;
        this.render();
      } catch (_) {}
    }, 1000);
  }

  async stopPrimaryRecording() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.isRecordingPrimary = false;
    try {
      const token = localStorage.getItem('luprunner_token');
      const res = await fetch('/api/v1/recording/session/stop', {
        method: 'POST',
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const result = await res.json();
        await this.handlePrimaryRecordingResult(result);
      }
    } catch (e) {
      this.showNotice(e.message, 'error');
    }
  }

  async handlePrimaryRecordingResult(result) {
    if (!result || !result.raw_har || !this.project) {
      this.showNotice('Aufnahme beendet, aber keine HAR-Daten empfangen.', 'error');
      return;
    }
    const saved = await this.saveHarToProject(
      this.recordingScriptName || 'primary_recording.har',
      result.raw_har,
      result.raw_events,
      result.url || this.startUrl
    );
    if (saved) {
      await this.loadHarScriptIntoWizard(saved, 'primary');
      this.currentStep = 1;
      this.showNotice(`Primär-Aufnahme '${getHarDisplayName(saved)}' gespeichert (${result.flows_count || 0} Requests).`);
    }
  }

  async saveHarToProject(filename, rawHarStr, rawEventsStr, targetUrl, displayName = null) {
    if (!this.project) return null;
    const token = localStorage.getItem('luprunner_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
    const recFolder = (this.project.folders || []).find(f => (f.name || '').toLowerCase() === 'recordings');
    let parsedEvents = [];
    try {
      parsedEvents = typeof rawEventsStr === 'string' ? JSON.parse(rawEventsStr) : (rawEventsStr || []);
    } catch (_) {}

    const res = await fetch(`/api/v1/projects/${this.project.id}/scripts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: filename,
        folder_id: recFolder ? recFolder.id : null,
        content: rawHarStr,
        script_options_json: {
          display_name: displayName || filename,
          target_url: targetUrl,
          raw_events_json: parsedEvents
        }
      })
    });
    if (res.ok) {
      const created = await res.json();
      if (this.onProjectUpdated) await this.onProjectUpdated();
      return created;
    }
    return null;
  }

  bindRequestSelectionEvents() {
    const analysis = this.primaryAnalysis;
    const selectedSet = this.primarySelectedEntryIds;
    const getVisibleEntries = () => {
      const query = (this.harFilterSearch || '').trim().toLowerCase();
      const category = this.harFilterCategory || 'all';
      return (analysis?.entries || []).filter(entry => !query ||
        (entry.url || '').toLowerCase().includes(query) ||
        (entry.method || '').toLowerCase().includes(query) ||
        (entry.domain || '').toLowerCase().includes(query) ||
        (entry.category || '').toLowerCase().includes(query) ||
        (entry.mime_type || '').toLowerCase().includes(query) ||
        String(entry.status || '').includes(query)
      ).filter(entry =>
        category === 'all' || (entry.category || 'other') === category
      );
    };

    const reapplyFilters = () => {
      this.applyFiltersToSet(this.primaryAnalysis, this.primarySelectedEntryIds);
      if (this.replayAnalysis) {
        this.applyFiltersToSet(this.replayAnalysis, this.replaySelectedEntryIds);
      }
      this.refreshAutocorrelations();
      this.correlationSelectionApplied = false;
      this.transpiledFlow = null;
      this.updateArtifactStack();
      this.render();
    };

    this.container.querySelector('#wiz-chk-hide-static')?.addEventListener('change', (e) => {
      this.filterHideStatic = !!e.target.checked;
      reapplyFilters();
    });

    this.container.querySelector('#wiz-chk-hide-scripts')?.addEventListener('change', (e) => {
      this.filterHideScripts = !!e.target.checked;
      reapplyFilters();
    });

    this.container.querySelector('#wiz-chk-hide-304')?.addEventListener('change', (e) => {
      this.filterHide304 = !!e.target.checked;
      reapplyFilters();
    });

    this.container.querySelectorAll('.wiz-domain-pill').forEach(btn => {
      btn.onclick = () => {
        const dom = btn.getAttribute('data-domain');
        if (!dom) return;
        if (this.excludedDomains.has(dom)) this.excludedDomains.delete(dom);
        else this.excludedDomains.add(dom);
        reapplyFilters();
      };
    });

    const searchInp = this.container.querySelector('#wiz-input-har-search');
    if (searchInp) {
      searchInp.oninput = (e) => {
        this.harFilterSearch = e.target.value;
        this.render();
        const nextInp = this.container.querySelector('#wiz-input-har-search');
        if (nextInp) {
          nextInp.focus();
          nextInp.selectionStart = nextInp.selectionEnd = nextInp.value.length;
        }
      };
    }

    this.container.querySelector('#wiz-filter-category')?.addEventListener('change', event => {
      this.harFilterCategory = event.target.value || 'all';
      this.render();
    });

    this.container.querySelectorAll('.wiz-chk-entry').forEach(chk => {
      chk.onchange = () => {
        const id = parseInt(chk.getAttribute('data-entry-id'), 10);
        this.previewEntryId = id;
        if (chk.checked) selectedSet.add(id);
        else selectedSet.delete(id);
        this.refreshAutocorrelations();
        this.correlationSelectionApplied = false;
        this.transpiledFlow = null;
        this.updateArtifactStack();
        this.render();
      };
    });

    this.container.querySelectorAll('.wiz-preview-entry').forEach(row => {
      row.onclick = event => {
        if (event.target.closest('.wiz-chk-entry')) return;
        this.previewEntryId = row.getAttribute('data-entry-id');
        this.render();
      };
    });

    this.container.querySelector('#btn-wiz-select-all-reqs')?.addEventListener('click', () => {
      getVisibleEntries().forEach(e => selectedSet.add(e.id));
      this.refreshAutocorrelations();
      this.correlationSelectionApplied = false;
      this.transpiledFlow = null;
      this.updateArtifactStack();
      this.render();
    });

    this.container.querySelector('#btn-wiz-deselect-all-reqs')?.addEventListener('click', () => {
      getVisibleEntries().forEach(e => selectedSet.delete(e.id));
      this.refreshAutocorrelations();
      this.correlationSelectionApplied = false;
      this.transpiledFlow = null;
      this.updateArtifactStack();
      this.render();
    });

    this.container.querySelector('#btn-wiz-open-full-har-studio')?.addEventListener('click', () => {
      if (this.primaryHarScript && this.onOpenHarStudio) {
        this.onOpenHarStudio(this.primaryHarScript);
      }
    });
  }

  bindStep3Events() {
    this.container.querySelector('#btn-wiz-run-event-replay')?.addEventListener('click', () => {
      this.runEventReplay();
    });
  }

  async runEventReplay() {
    if (this.isRunningReplay || !this.primaryAnalysis) return;
    this.replayRunStarted = true;
    this.replayError = null;
    this.isRunningReplay = true;
    this.render();

    try {
      const firstNav = this.eventActions.find(action => action.type === 'navigate' && action.url);
      const targetUrl = firstNav?.url || this.primaryHarScript?.script_options_json?.target_url || this.startUrl;
      const baseDisplayName = (getHarDisplayName(this.primaryHarScript) || 'flow').replace(/\.har$/i, '');
      const filenameStem = baseDisplayName.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const replayFilename = `${filenameStem}_replay_${Date.now()}.har`;
      const replayDisplayName = `${baseDisplayName} (Replay).har`;
      const token = localStorage.getItem('luprunner_token');
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      };
      const replayResponse = await fetch('/api/v1/recording/session/replay-events', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: targetUrl,
          browser_id: this.selectedBrowserId || 'chrome',
          events: this.eventActions,
          script_name: replayFilename,
          step_delay_sec: this.replayStepDelay
        })
      });
      if (!replayResponse.ok) {
        const error = await replayResponse.json().catch(() => ({}));
        throw new Error(error.detail || 'Event-Replay mit HAR-Aufzeichnung fehlgeschlagen.');
      }

      const replayResult = await replayResponse.json();
      const analysisResponse = await fetch(`/api/v1/projects/${this.project.id}/har/analyze`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ har_content: replayResult.raw_har })
      });
      if (!analysisResponse.ok) {
        const error = await analysisResponse.json().catch(() => ({}));
        throw new Error(error.detail || 'Replay-HAR konnte nicht analysiert werden.');
      }

      this.replayHarScript = {
        id: null,
        name: replayFilename,
        display_name: replayDisplayName,
        script_options_json: {
          display_name: replayDisplayName,
          target_url: targetUrl,
          raw_events_json: replayResult.raw_events || []
        }
      };
      this.replayRawHarText = replayResult.raw_har;
      try {
        this.replayRawHarObj = JSON.parse(replayResult.raw_har);
      } catch (_) {
        this.replayRawHarObj = null;
      }
      this.replayAnalysis = await analysisResponse.json();
      this.applyFiltersToSet(this.replayAnalysis, this.replaySelectedEntryIds);
      this.buildFlowAndCorrelations();
      this.updateArtifactStack();
      this.isRunningReplay = false;
      this.showNotice(
        `Event-Replay abgeschlossen (${replayResult.flows_count || 0} Requests). Filter und Regeln wurden abgeglichen.`
      );
    } catch (error) {
      this.isRunningReplay = false;
      this.replayRunStarted = false;
      this.replayError = error.message;
      this.showNotice(error.message, 'error');
    }
  }

  bindCorrelationEvents() {
    this.container.querySelector('#wiz-rule-catalog')?.addEventListener('change', event => {
      const rule = this.correlationRuleCatalog.find(candidate => candidate.id === event.target.value);
      if (!rule) return;
      const extractorType = rule.extractorType === 'html_input' ? 'boundary' : rule.extractorType;
      const supportedType = ['boundary', 'cookie', 'header', 'json_body'].includes(extractorType) ? extractorType : 'regex';
      this.container.querySelector('#wiz-rule-token-name').value = rule.name || rule.varName || '';
      this.container.querySelector('#wiz-rule-var-name').value = rule.varName || '';
      this.container.querySelector('#wiz-rule-extractor-type').value = supportedType;
      this.container.querySelector('#wiz-rule-extract-path').value = rule.extractPath || '';
      this.container.querySelector('#wiz-rule-left-boundary').value = rule.leftBoundary || '';
      this.container.querySelector('#wiz-rule-right-boundary').value = rule.rightBoundary || '';
    });

    this.container.querySelector('#wiz-form-manual-correlation')?.addEventListener('submit', event => {
      event.preventDefault();
      const sourceEntryId = Number(this.container.querySelector('#wiz-rule-source-entry')?.value);
      const tokenName = this.container.querySelector('#wiz-rule-token-name')?.value.trim();
      const varName = (this.container.querySelector('#wiz-rule-var-name')?.value.trim() || tokenName || '')
        .replace(/[^a-zA-Z0-9_]/g, '_');
      const extractorType = this.container.querySelector('#wiz-rule-extractor-type')?.value || 'json_body';
      const extractPath = this.container.querySelector('#wiz-rule-extract-path')?.value.trim() || '';
      const leftBoundary = this.container.querySelector('#wiz-rule-left-boundary')?.value || '';
      const rightBoundary = this.container.querySelector('#wiz-rule-right-boundary')?.value || '';
      const exactValue = this.container.querySelector('#wiz-rule-exact-value')?.value || '';
      const sourceEntry = this.primaryAnalysis?.entries?.find(entry => entry.id === sourceEntryId);
      if (!sourceEntry || !tokenName || !varName) {
        this.showNotice('Bitte Tokenname, Variable und Quell-Request angeben.', 'warning');
        return;
      }
      if (extractorType === 'boundary' && (!leftBoundary || !rightBoundary)) {
        this.showNotice('Für Boundary-Extraktion werden linke und rechte Grenze benötigt.', 'warning');
        return;
      }
      if (extractorType !== 'boundary' && !extractPath) {
        this.showNotice('Bitte JSON-Pfad oder Headernamen für die Extraktion angeben.', 'warning');
        return;
      }

      const correlation = {
        id: `manual_corr_${Date.now()}`,
        token_name: tokenName,
        var_name: varName,
        extractor_type: extractorType,
        extract_path: extractPath,
        left_boundary: leftBoundary,
        right_boundary: rightBoundary,
        exact_value: exactValue,
        value_sample: exactValue,
        source_entry_id: sourceEntry.id,
        source_url: sourceEntry.path || sourceEntry.url,
        target_entry_ids: [],
        auto_apply: false,
        manual: true
      };
      this.manualCorrelations.push(correlation);
      this.detectedCorrelations.push(correlation);
      this.selectedCorrelationIds.add(correlation.id);
      this.correlationSelectionApplied = false;
      this.transpiledFlow = null;
      this.updateArtifactStack();
      this.render();
    });

    this.container.querySelectorAll('.wiz-delete-manual-correlation').forEach(button => {
      button.addEventListener('click', () => {
        const id = button.getAttribute('data-corr-id');
        this.manualCorrelations = this.manualCorrelations.filter(correlation => correlation.id !== id);
        this.detectedCorrelations = this.detectedCorrelations.filter(correlation => correlation.id !== id);
        this.selectedCorrelationIds.delete(id);
        this.approvedCorrelationIds.delete(id);
        this.correlationSelectionApplied = false;
        this.transpiledFlow = null;
        this.updateArtifactStack();
        this.render();
      });
    });

    this.container.querySelectorAll('.wiz-corr-group').forEach(groupCheckbox => {
      groupCheckbox.onchange = () => {
        const group = groupCheckbox.getAttribute('data-corr-group');
        this.container.querySelectorAll('.wiz-chk-corr').forEach(ruleCheckbox => {
          if (ruleCheckbox.getAttribute('data-corr-group') !== group) return;
          const id = ruleCheckbox.getAttribute('data-corr-id');
          if (groupCheckbox.checked) this.selectedCorrelationIds.add(id);
          else this.selectedCorrelationIds.delete(id);
        });
        this.correlationSelectionApplied = false;
        this.render();
      };
    });

    this.container.querySelectorAll('.wiz-chk-corr').forEach(chk => {
      chk.onchange = () => {
        const cid = chk.getAttribute('data-corr-id');
        if (chk.checked) this.selectedCorrelationIds.add(cid);
        else this.selectedCorrelationIds.delete(cid);
        this.correlationSelectionApplied = false;
        this.transpiledFlow = null;
        this.updateArtifactStack();
        this.render();
      };
    });

    this.container.querySelector('#btn-wiz-apply-correlations')?.addEventListener('click', () => {
      this.approvedCorrelationIds = new Set(this.selectedCorrelationIds);
      this.correlationSelectionApplied = true;
      this.transpiledFlow = null;
      this.showNotice(`${this.approvedCorrelationIds.size} Regel(n) für den Replay-Abgleich übernommen.`);
    });
  }

  bindOutputEvents() {
    this.container.querySelectorAll('.wiz-output-toggle').forEach(input => {
      input.onchange = () => {
        const output = input.getAttribute('data-output');
        if (input.checked) this.selectedOutputTypes.add(output);
        else this.selectedOutputTypes.delete(output);
        this.render();
      };
    });

    this.container.querySelectorAll('.wiz-output-name').forEach(input => {
      input.oninput = () => {
        this.outputNames[input.getAttribute('data-output')] = input.value;
      };
    });

    this.container.querySelector('#wiz-save-recipe')?.addEventListener('change', (event) => {
      this.saveRecipe = !!event.target.checked;
    });

    this.container.querySelector('#wiz-save-replay')?.addEventListener('change', (event) => {
      this.saveReplayRecording = !!event.target.checked;
    });

    this.container.querySelector('#btn-wiz-generate-outputs')?.addEventListener('click', () => {
      this.saveSelectedOutputs();
    });
  }

  buildHarRecipe(targetName, targetEngine, contentHash) {
    const recipeOnly = targetEngine === 'recipe';
    const recipeEngine = this.selectedOutputTypes.has('jmeter') ? 'jmeter' : 'k6_http';
    const recipeScriptName = this.selectedOutputTypes.has(recipeEngine)
      ? (this.outputNames[recipeEngine] || null)
      : null;
    return {
      version: '2.0',
      source_har_file: this.primaryHarScript?.name || null,
      source_har_id: this.primaryHarScript?.id || null,
      target_engine: recipeOnly ? recipeEngine : targetEngine === 'flow' ? recipeEngine : targetEngine,
      target_script_name: recipeOnly ? null : targetEngine === 'flow'
        ? recipeScriptName
        : targetName,
      generated_content_hash: contentHash,
      resource_filters: {
        documents_html: true,
        api_xhr: true,
        images: !this.filterHideStatic,
        fonts: !this.filterHideStatic,
        stylesheets: !this.filterHideStatic,
        media: !this.filterHideStatic
      },
      filter_assets: this.filterHideStatic,
      filter_scripts: this.filterHideScripts,
      filter_status_304: this.filterHide304,
      excluded_domains: Array.from(this.excludedDomains),
      selected_entry_ids: Array.from(this.primarySelectedEntryIds),
      correlations: this.detectedCorrelations.map(c => ({
        ...c,
        auto_apply: this.approvedCorrelationIds.has(c.id)
      })),
      replay_source_har_file: this.replayHarScript?.name || null,
      replay_source_har_id: this.replayHarScript?.id || null,
      output_types: Array.from(this.selectedOutputTypes),
      output_names: { ...this.outputNames },
      generated_at: new Date().toISOString()
    };
  }

  async sha256(content) {
    if (!globalThis.crypto?.subtle) return '';
    const bytes = new TextEncoder().encode(content);
    const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async saveSelectedOutputs() {
    if (this.isSavingOutputs || !this.project || !this.primaryHarScript) return;
    const outputTypes = Array.from(this.selectedOutputTypes);
    const saveReplay = this.saveReplayRecording && this.replayAnalysis && !this.replayHarScript?.id;
    if (!outputTypes.length && !this.saveRecipe && !saveReplay) {
      this.showNotice('Wähle mindestens eine Ausgabe, das optionale Rezept oder das Replay-Recording aus.', 'warning');
      return;
    }

    const names = {};
    for (const type of outputTypes) {
      const suffix = type === 'flow' ? '.flow.json' : type === 'jmeter' ? '.jmx' : '.js';
      let name = (this.outputNames[type] || '').trim();
      if (!name) {
        this.showNotice(`Bitte gib einen Dateinamen für ${type} an.`, 'warning');
        return;
      }
      if (!name.toLowerCase().endsWith(suffix)) name = `${name.replace(/\.(flow\.json|flow|js|jmx)$/i, '')}${suffix}`;
      names[type] = name;
      this.outputNames[type] = name;
    }

    const recipeNames = outputTypes.map(type =>
      `${names[type].replace(/\.[^.]+$/, '')}.har.recipe.json`.toLowerCase()
    );
    if (new Set(recipeNames).size !== recipeNames.length) {
      this.showNotice('Die Ausgaben brauchen unterschiedliche Dateistämme, damit ihre Rezepte getrennt bleiben.', 'warning');
      return;
    }

    const targetNames = Object.values(names);
    const collision = targetNames.find(name => (this.project.scripts || []).some(s => s.name === name));
    if (collision) {
      this.showNotice(`„${collision}“ existiert bereits. Bitte ändere den Dateinamen, damit kein vorhandenes Artefakt überschrieben wird.`, 'warning');
      return;
    }
    if (this.saveRecipe && this.primaryHarScript.script_options_json?.har_recipe &&
        !window.confirm('Für dieses Recording ist bereits ein Rezept gespeichert. Soll es durch die aktuelle Filter- und Korrelationskonfiguration ersetzt werden?')) {
      return;
    }

    this.isSavingOutputs = true;
    this.render();
    const savedArtifacts = [];
    const errors = [];
    try {
      if (saveReplay) {
        try {
          const savedReplay = await this.saveHarToProject(
            this.replayHarScript.name,
            this.replayRawHarText,
            this.replayHarScript.script_options_json?.raw_events_json || [],
            this.replayHarScript.script_options_json?.target_url || '',
            this.replayHarScript.display_name
          );
          if (!savedReplay) throw new Error('Das Replay-Recording konnte nicht gespeichert werden.');
          this.replayHarScript = savedReplay;
          this.saveReplayRecording = false;
          savedArtifacts.push({
            type: 'Replay-Recording',
            name: getHarDisplayName(savedReplay)
          });
        } catch (error) {
          errors.push(error.message);
        }
      }

      const flow = outputTypes.length ? this.buildFlowAndCorrelations() : null;
      if (!flow && outputTypes.length) throw new Error('Aus dem ausgewählten Recording konnte kein Flow aufgebaut werden.');

      for (const type of outputTypes) {
        try {
          let content;
          if (type === 'flow') content = JSON.stringify(flow, null, 2);
          else if (type === 'jmeter') content = compileFlowToJMeter(flow);
          else content = compileFlowToK6(flow);

          const targetName = names[type];
          const engine = type === 'flow' ? 'flow' : type;
          const extraOptions = engine === 'flow'
            ? {}
            : { har_recipe: this.buildHarRecipe(targetName, engine, await this.sha256(content)) };
          const saved = await this.saveScriptFileToProject(targetName, content, engine, extraOptions);
          if (!saved) throw new Error(`Speichern von ${targetName} fehlgeschlagen.`);
          savedArtifacts.push({ type: engine, name: saved.name });
        } catch (error) {
          errors.push(error.message);
        }
      }

      if (this.saveRecipe) {
        try {
          const recipe = this.buildHarRecipe('', 'recipe', '');
          const saved = await this.saveHarRecipeToSource(recipe);
          if (!saved) throw new Error('Das Rezept konnte am Quell-Recording nicht gespeichert werden.');
          savedArtifacts.push({
            type: 'Rezept',
            name: `${getHarDisplayName(this.primaryHarScript)}: Rezept`
          });
        } catch (error) {
          errors.push(error.message);
        }
      }

      this.outputArtifacts.push(...savedArtifacts.filter(item => item.type !== 'Replay-Recording'));
      this.updateArtifactStack();
      if (this.onProjectUpdated && savedArtifacts.length) await this.onProjectUpdated();
      const summary = savedArtifacts.length
        ? `Gespeichert: ${savedArtifacts.map(item => item.name).join(', ')}.`
        : 'Es wurde kein Artefakt gespeichert.';
      this.showNotice(errors.length ? `${summary} Fehler: ${errors.join(' ')}` : summary, errors.length ? 'warning' : 'success');
    } catch (error) {
      this.showNotice(error.message, 'error');
    } finally {
      this.isSavingOutputs = false;
      this.render();
    }
  }

  async saveHarRecipeToSource(recipe) {
    if (!this.project || !this.primaryHarScript?.id) return null;
    const token = localStorage.getItem('luprunner_token');
    const response = await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.primaryHarScript.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ script_options_json: { har_recipe: recipe } })
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.detail || 'Das Rezept konnte nicht gespeichert werden.');
    }
    const updated = await response.json();
    this.primaryHarScript = { ...this.primaryHarScript, ...updated };
    this.project.scripts = (this.project.scripts || []).map(script =>
      script.id === updated.id ? { ...script, ...updated } : script
    );
    return updated;
  }

  async saveScriptFileToProject(filename, content, targetEngine, extraOptions = {}, folderId = null, refreshProject = false) {
    if (!this.project) return null;
    const token = localStorage.getItem('luprunner_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };

    try {
      const res = await fetch(`/api/v1/projects/${this.project.id}/scripts`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: filename,
          folder_id: folderId,
          content,
          script_options_json: {
            target_engine: targetEngine,
            source_har_id: this.primaryHarScript?.id || null,
            source_har_file: this.primaryHarScript?.name || null,
            ...extraOptions
          }
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Speichern fehlgeschlagen');
      }
      const saved = await res.json();
      this.project.scripts = [...(this.project.scripts || []), saved];
      if (refreshProject && this.onProjectUpdated) await this.onProjectUpdated();
      return saved;
    } catch (e) {
      this.showNotice(e.message, 'error');
      return null;
    }
  }
}
