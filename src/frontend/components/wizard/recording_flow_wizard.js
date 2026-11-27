/**
 * recording_flow_wizard.js
 * Controller für den vierstufigen Recording-to-Flow Workflow.
 *
 * Strikte Clean-Code-Trennung gemäß AGENTS.md Rule 1: Reiner Controller ohne Inline-HTML.
 */

import { renderRecordingFlowWizardTemplate, getHarDisplayName } from './recording_flow_wizard.template.js?v=20261123a';
import { analyzeDualHarCorrelations } from '@shared/flow/correlate/dual_har_correlator.js';
import {
  analyzeDualHarCorrelationsWithOllama,
  suggestManualExtractionWithOllama,
  detectProducerForValue,
  validateDualHarExtractor
} from '@shared/flow/correlate/dual_har_llm_assistant.js';
import { getAllCorrelationRules, scanHarEntriesWithCatalogRules } from '@shared/flow/correlate/correlation_rules_catalog.js';
import { isDefaultPreset, describeDateFormat } from '@shared/flow/expr/date_formats.js';
import { harToFlowIR } from '@shared/flow/transpile/har_to_flow.js';
import { compileFlowToK6 } from '@shared/flow/compile/k6_compiler.js';
import { compileFlowToJMeter } from '@shared/flow/compile/jmeter_compiler.js';
import { apiFetch } from '../../services/api_client.js';
import { fetchRecordingBrowsers, BUNDLED_RECORDING_BROWSER_ID } from '../../services/recording_browser_client.js';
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
    this.hostAgentToken = null;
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
    this.showReplayDiff = false;
    this.replayDiffViewMode = 'pairings';
    this.replayDiffEditor = null;
    this.replayDiffOriginalModel = null;
    this.replayDiffModifiedModel = null;
    this.manualExtraction = null; // { value, consumerEntryId, consumerLocation, suggestion, loading, error }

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
    this.isRevokingReplay = false;
    this.replayCancelRequested = false;
    this.replayRequestController = null;

    // Correlation rules and generated Flow state.
    this.detectedCorrelations = [];
    this.manualCorrelations = [];
    this.correlationRuleCatalog = [];
    this.approvedCorrelationIds = new Set();
    this.selectedCorrelationIds = new Set();
    this.rejectedCorrelationIds = new Set();
    this.correlationSelectionApplied = false;
    this.transpiledFlow = null;
    this.flowFileName = 'user_journey.flow.json';
    this.artifactStack = [];
    this.ollamaSettings = {};
    this.isAiCorrelationAnalysisRunning = false;
    this.aiCorrelationMessage = '';
    this.aiCorrelationResults = {};
    this.correlationLearningProfile = { version: 1, rules: {} };
    this.editingCorrelationId = null;
    this.dateFormatSelections = {};
    this.replayExecutionLog = [];
    this.replayActionFailures = [];
    this.replayApproval = null;
    this.flowCorrelationValidation = [];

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
    this.showReplayDiff = false;
    this.replayDiffViewMode = 'pairings';
    this.disposeReplayDiffEditor();
    this.manualExtraction = null;
    this.isRunningReplay = false;
    this.isRevokingReplay = false;
    this.replayCancelRequested = false;
    this.replayRequestController = null;
    this.isAiCorrelationAnalysisRunning = false;
    this.aiCorrelationMessage = '';
    this.aiCorrelationResults = {};
    this.editingCorrelationId = null;
    this.dateFormatSelections = {};
    this.replayExecutionLog = [];
    this.replayActionFailures = [];
    this.replayApproval = null;
    this.flowCorrelationValidation = [];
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
    this.rejectedCorrelationIds = new Set();
    this.correlationSelectionApplied = false;
    this.transpiledFlow = null;
    this.artifactStack = [];
    this.selectedOutputTypes = new Set(['k6_http']);
    this.outputNames = {};
    this.outputArtifacts = [];
    this.saveRecipe = false;
    this.saveReplayRecording = false;
    this.isSavingOutputs = false;

    await this.loadAssistantSettings();
    await this.loadPreferredBrowserSetting();

    if (initialHarScript) {
      await this.loadHarScriptIntoWizard(initialHarScript, 'primary');
      this.currentStep = 1;
    } else {
      this.currentStep = 1;
    }

    this.render();
  }

  async loadAssistantSettings() {
    this.correlationLearningProfile = { version: 1, rules: {} };
    let localSettings = {};
    try {
      localSettings = JSON.parse(localStorage.getItem('luprunner_settings') || '{}');
    } catch (_) {}

    this.ollamaSettings = {
      endpoint: localSettings.ollama_endpoint || 'http://localhost:11434',
      model: localSettings.ollama_model || 'qwen2.5-coder:7b',
      temperature: localSettings.ollama_temperature ?? 0.2,
      timeoutSeconds: localSettings.ollama_timeout || 30
    };

    try {
      const response = await apiFetch('/api/v1/user/settings');
      if (!response.ok) return;
      const data = await response.json();
      const settings = data.settings_json || {};
      if (settings.ollamaSettings) {
        this.ollamaSettings = { ...this.ollamaSettings, ...settings.ollamaSettings };
      }
      const profile = settings.correlationLearningProfile;
      if (profile?.version === 1 && profile.rules && typeof profile.rules === 'object') {
        this.correlationLearningProfile = profile;
      }
    } catch (_) {}
  }

  correlationFeedbackKey(correlation) {
    const field = correlation.locations?.[0]?.split(':')[0] || correlation.extractor_type || 'unknown';
    return `${correlation.vendor || 'rule'}:${field}:${correlation.extractor_type || 'unknown'}`;
  }

  correlationFeedbackWeight(correlation) {
    const stats = this.correlationLearningProfile.rules[this.correlationFeedbackKey(correlation)] || {};
    const accepted = (stats.accepted || 0) + (stats.edited || 0);
    if (accepted + (stats.rejected || 0) < 3) return 0.5;
    return (accepted + 1) / (accepted + (stats.rejected || 0) + 2);
  }

  async recordCorrelationFeedback(correlation, decision) {
    const key = this.correlationFeedbackKey(correlation);
    const rules = { ...(this.correlationLearningProfile.rules || {}) };
    const stats = { ...(rules[key] || {}) };
    stats[decision] = (stats[decision] || 0) + 1;
    stats.updated_at = new Date().toISOString();
    rules[key] = stats;
    this.correlationLearningProfile = { version: 1, rules };

    try {
      const response = await apiFetch('/api/v1/user/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings_json: { correlationLearningProfile: this.correlationLearningProfile }
        })
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return true;
    } catch (_) {
      return false;
    }
  }

  async registerDateWorkExcerpt(correlation) {
    const format = this.dateFormatSelections?.[correlation.id]
      || correlation.ai_suggestion?.date_format
      || correlation.date_format
      || 'iso';
    // Standardformate sind app-seitig immer vorhanden – nur eigene Formate werden angehängt.
    if (isDefaultPreset(format)) return;
    try {
      await apiFetch('/api/v1/tdm/date-formats/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format_id: format,
          pattern: format.startsWith('custom:') ? format.slice(7) : undefined,
          label: describeDateFormat(format),
          sample_value: correlation.exact_value || undefined
        })
      });
    } catch (_) {
      // Der Work-Excerpt ist optional und blockiert die Entscheidung nicht.
    }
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
      const result = await fetchRecordingBrowsers();
      this.hostAgentToken = result.hostAgentToken;
      this.availableBrowsers = result.browsers.filter(b => b.installed && b.is_chromium);
    } catch (error) {
      this.availableBrowsers = [];
      this.browserDiscoveryError = error.message;
    }

    if (pref && pref !== 'auto' && this.availableBrowsers.some(b => b.id === pref)) {
      this.selectedBrowserId = pref;
    } else if (this.availableBrowsers.length > 0) {
      this.selectedBrowserId = this.availableBrowsers.find(b => b.id === BUNDLED_RECORDING_BROWSER_ID)?.id
        || this.availableBrowsers.find(b => b.id === 'vivaldi')?.id
        || this.availableBrowsers[0].id;
    } else {
      this.selectedBrowserId = pref !== 'auto' ? pref : BUNDLED_RECORDING_BROWSER_ID;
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
    this.detectedCorrelations.sort((a, b) =>
      this.correlationFeedbackWeight(b) - this.correlationFeedbackWeight(a)
    );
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
    const previousCorrelations = new Map(
      this.detectedCorrelations.map(correlation => [String(correlation.id), correlation])
    );
    const manualCorrs = this.manualCorrelations.filter(c =>
      this.primarySelectedEntryIds.has(c.source_entry_id)
    );
    [...baseCorrs, ...catalogCorrs, ...dualHarCorrs, ...manualCorrs].forEach(c => {
      const id = c.id || `${c.source_entry_id}:${c.token_name || c.var_name}`;
      const previous = previousCorrelations.get(String(id));
      uniqueCorrelations.set(id, previous ? { ...c, ...previous } : c);
    });
    this.detectedCorrelations = Array.from(uniqueCorrelations.values());
    this.detectedCorrelations.forEach(c => {
      const id = c.id || `${c.source_entry_id}:${c.token_name || c.var_name}`;
      c.id = id;
      if (!priorIds.has(id)) {
        if (!c.is_dual_diff && !c.is_date_field) {
          this.selectedCorrelationIds.add(id);
          this.approvedCorrelationIds.add(id);
        }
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

  getReplayDiffPairs() {
    if (!this.primaryAnalysis || !this.replayAnalysis) return [];

    const normalizePath = (rawUrl) => {
      if (!rawUrl) return '/';
      try { return new URL(rawUrl).pathname.replace(/\/+/g, '/') || '/'; }
      catch (_) { return String(rawUrl).split('?')[0]; }
    };

    const primaryEntries = (this.primaryAnalysis.entries || []).filter(e =>
      this.primarySelectedEntryIds.has(e.id)
    );
    const replayEntries = (this.replayAnalysis.entries || []).filter(e =>
      this.replaySelectedEntryIds.has(e.id)
    );

    // Replay-Entries nach (method + path) in Buckets gruppieren
    const replayBuckets = new Map();
    for (const re of replayEntries) {
      const key = `${(re.method || 'GET').toUpperCase()} ${normalizePath(re.url)}`;
      if (!replayBuckets.has(key)) replayBuckets.set(key, []);
      replayBuckets.get(key).push(re);
    }
    const cursor = new Map();

    const pairs = [];
    for (const pe of primaryEntries) {
      const key = `${(pe.method || 'GET').toUpperCase()} ${normalizePath(pe.url)}`;
      const bucket = replayBuckets.get(key) || [];
      const cur = cursor.get(key) || 0;
      const replay = cur < bucket.length ? bucket[cur] : null;
      cursor.set(key, cur + 1);

      // Unterschiede erkennen (Query, Status, Content-Type)
      const diffs = [];
      if (replay) {
        if ((pe.status || 0) !== (replay.status || 0)) {
          diffs.push({ kind: 'status', primary: pe.status, replay: replay.status });
        }
        const pq = new URL(pe.url).searchParams;
        const rq = new URL(replay.url).searchParams;
        for (const [k, v] of pq.entries()) {
          const rv = rq.get(k);
          if (rv !== undefined && rv !== v) diffs.push({ kind: 'query', name: k, primary: v, replay: rv });
        }
        const pMime = (pe.mime_type || '').toLowerCase();
        const rMime = (replay.mime_type || '').toLowerCase();
        if (pMime && rMime && pMime !== rMime) {
          diffs.push({ kind: 'mime', primary: pMime, replay: rMime });
        }
      }

      pairs.push({
        primary: pe,
        replay,
        method: pe.method,
        path: normalizePath(pe.url),
        matched: !!replay,
        diffs
      });
    }

    // Ungepaarte Replay-Requests anhängen
    const pairedReplayIds = new Set(pairs.filter(p => p.replay).map(p => p.replay.id));
    for (const re of replayEntries) {
      if (pairedReplayIds.has(re.id)) continue;
      pairs.push({
        primary: null,
        replay: re,
        method: re.method,
        path: normalizePath(re.url),
        matched: false,
        diffs: []
      });
    }

    return pairs;
  }

  buildReplayPairingTexts() {
    const pairs = this.getReplayDiffPairs();
    // Paarweise ausgerichtete JSON-Arrays: links nur die gefilterten Primär-Requests,
    // rechts die zugehörigen Replay-Requests in derselben Reihenfolge.
    // Fehlende Partner werden als Platzhalterobjekt markiert, damit der Diff
    // Unterschiede pro Request zeigt und der Detailgrad dem Raw-HAR-Modus entspricht.
    const placeholder = (note) => ({ _status: 'fehlend', _note: note });
    const original = JSON.stringify({
      _comment: 'Gefilterte Pairings – Primäraufnahme',
      entries: pairs.map(pair => pair.primary || placeholder('Kein passender Replay-Request'))
    }, null, 2);
    const modified = JSON.stringify({
      _comment: 'Gefilterte Pairings – Replayaufnahme',
      entries: pairs.map(pair => pair.replay || placeholder('Kein passender Primär-Request'))
    }, null, 2);
    return { language: 'json', original, modified };
  }

  buildReplayRawTexts() {
    const original = this.primaryRawHarObj
      ? JSON.stringify(this.primaryRawHarObj, null, 2)
      : '';
    const modified = this.replayRawHarObj
      ? JSON.stringify(this.replayRawHarObj, null, 2)
      : (this.replayRawHarText || '');
    return { language: 'json', original, modified };
  }

  buildReplayDiffContent() {
    return this.replayDiffViewMode === 'raw'
      ? this.buildReplayRawTexts()
      : this.buildReplayPairingTexts();
  }

  disposeReplayDiffEditor() {
    if (this.replayDiffEditor) {
      this.replayDiffEditor.dispose();
      this.replayDiffEditor = null;
    }
    if (this.replayDiffOriginalModel) {
      this.replayDiffOriginalModel.dispose();
      this.replayDiffOriginalModel = null;
    }
    if (this.replayDiffModifiedModel) {
      this.replayDiffModifiedModel.dispose();
      this.replayDiffModifiedModel = null;
    }
  }

  mountReplayDiffEditor() {
    if (this.currentStep !== 3 || !this.showReplayDiff) return;
    const host = this.container?.querySelector('#wizard-replay-diff-host');
    if (!host) return;

    // Monaco wird asynchron über den AMD-Loader geladen (index.html dispatches 'monaco-ready').
    // Ist es beim ersten Render noch nicht bereit, einmalig auf das Event warten.
    if (!window.monaco?.editor) {
      window.addEventListener('monaco-ready', () => this.mountReplayDiffEditor(), { once: true });
      return;
    }

    this.disposeReplayDiffEditor();

    const isLight = document.documentElement.classList.contains('light');
    this.replayDiffEditor = window.monaco.editor.createDiffEditor(host, {
      theme: isLight ? 'vscode-light-plus' : 'vscode-dark-plus',
      automaticLayout: true,
      fontSize: 12,
      fontFamily: "Menlo, Monaco, 'Courier New', monospace",
      readOnly: true,
      renderSideBySide: true,
      scrollBeyondLastLine: false,
      minimap: { enabled: false },
      renderOverviewRuler: false
    });

    const { language, original, modified } = this.buildReplayDiffContent();
    this.replayDiffOriginalModel = window.monaco.editor.createModel(original, language);
    this.replayDiffModifiedModel = window.monaco.editor.createModel(modified, language);
    this.replayDiffEditor.setModel({
      original: this.replayDiffOriginalModel,
      modified: this.replayDiffModifiedModel
    });
  }

  // --- Manuelle Extraktion aus dem Diff (mit Einstein-Unterstützung) ---

  findEntryForValue(value) {
    const norm = String(value || '').trim();
    if (!norm) return null;
    const entries = this.primaryAnalysis?.entries || [];
    for (const entry of entries) {
      // Request-Parameter
      const params = this.collectRequestParams(entry);
      for (const [location, paramValue] of params.entries()) {
        if (String(paramValue) === norm) {
          return { entry, location, side: 'request' };
        }
      }
      // Response-Header
      for (const header of (entry.response_headers || entry.response?.headers || [])) {
        if (String(header.value || '').trim() === norm) {
          return { entry, location: `response_header:${header.name}`, side: 'response' };
        }
      }
      // Response-Body
      const body = entry.response_body || entry.response?.content?.text || '';
      if (body.indexOf(norm) >= 0) {
        return { entry, location: 'response_body', side: 'response' };
      }
    }
    return null;
  }

  collectRequestParams(entry) {
    const map = new Map();
    try {
      const u = new URL(entry.url || '');
      for (const [k, v] of u.searchParams.entries()) map.set(`query:${k}`, v);
    } catch (_) {}
    const post = entry.post_data || '';
    if (post.includes('=') && !post.trim().startsWith('{') && !post.trim().startsWith('<')) {
      try {
        for (const [k, v] of new URLSearchParams(post).entries()) map.set(`form:${k}`, v);
      } catch (_) {}
    }
    try {
      if (post.trim().startsWith('{')) {
        const flat = (obj, prefix = '$') => {
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            for (const [k, v] of Object.entries(obj)) {
              if (v && typeof v === 'object') flat(v, `${prefix}.${k}`);
              else map.set(`json:${prefix}.${k}`, v == null ? '' : String(v));
            }
          }
        };
        flat(JSON.parse(post));
      }
    } catch (_) {}
    for (const header of (entry.request_headers || [])) {
      const name = String(header.name || '').toLowerCase();
      if (name && !['host','connection','content-length'].includes(name)) {
        map.set(`header:${name}`, header.value || '');
      }
    }
    return map;
  }

  extractSelectionFromDiff() {
    if (!this.replayDiffEditor) return;
    // Fokus-Pane bestimmen (original = Primär, modified = Replay).
    const originalEditor = this.replayDiffEditor.getOriginalEditor();
    const modifiedEditor = this.replayDiffEditor.getModifiedEditor();
    let value = '';
    let side = 'primary';
    const origSel = originalEditor.getSelection();
    const origVal = origSel ? originalEditor.getModel().getValueInRange(origSel) : '';
    const modSel = modifiedEditor.getSelection();
    const modVal = modSel ? modifiedEditor.getModel().getValueInRange(modSel) : '';
    if (origVal && origVal.length >= 2) { value = origVal; side = 'primary'; }
    else if (modVal && modVal.length >= 2) { value = modVal; side = 'replay'; }
    if (!value) {
      this.manualExtraction = { error: 'Bitte zuerst einen Wert im Diff markieren.', loading: false };
      this.render();
      return;
    }
    // Wert bereinigen (JSON-Quotes entfernen).
    value = value.replace(/^["']|["']$/g, '').trim();
    const found = this.findEntryForValue(value);
    if (!found) {
      this.manualExtraction = { value, error: 'Wert in keiner Aufnahme gefunden.', loading: false };
      this.render();
      return;
    }
    this.manualExtraction = {
      value,
      side,
      consumerEntryId: found.entry.id,
      consumerLocation: found.location,
      consumerSide: found.side,
      suggestion: null,
      loading: false,
      error: null
    };
    this.render();
  }

  async runManualExtractionAi() {
    if (!this.manualExtraction?.value || this.manualExtraction.loading) return;
    const entries = this.primaryAnalysis?.entries || [];
    const consumerIdx = entries.findIndex(entry => entry.id === this.manualExtraction.consumerEntryId);
    const priorEntries = consumerIdx >= 0 ? entries.slice(0, consumerIdx) : entries;
    const consumerEntry = entries.find(entry => entry.id === this.manualExtraction.consumerEntryId);
    this.manualExtraction.loading = true;
    this.manualExtraction.error = null;
    this.render();
    try {
      const result = await suggestManualExtractionWithOllama({
        value: this.manualExtraction.value,
        consumerRequest: {
          method: consumerEntry?.method,
          url: consumerEntry?.url,
          location: this.manualExtraction.consumerLocation
        },
        priorEntries,
        ...this.ollamaSettings
      });
      this.manualExtraction.suggestion = result;
    } catch (error) {
      this.manualExtraction.error = `Einstein-Fehler: ${error.message}`;
    } finally {
      this.manualExtraction.loading = false;
      this.render();
    }
  }

  commitManualExtraction() {
    const me = this.manualExtraction;
    if (!me?.value) return;
    const suggestion = me.suggestion;
    const consumerEntry = (this.primaryAnalysis?.entries || []).find(entry => entry.id === me.consumerEntryId);
    const id = `manual_${Date.now()}`;
    if (suggestion?.is_date_field) {
      this.detectedCorrelations.push({
        id,
        vendor: 'manual_diff',
        token_name: me.consumerLocation || 'Manuelles Datum',
        var_name: me.consumerLocation?.split(':').pop() || 'manual_date',
        is_date_field: true,
        date_format: suggestion.date_format || 'iso',
        date_preset: suggestion.is_default_format ? suggestion.date_format : null,
        date_pattern: !suggestion.is_default_format ? suggestion.date_format : null,
        is_default_format: !!suggestion.is_default_format,
        exact_value: me.value,
        replay_value: '',
        target_url: consumerEntry?.url || '',
        target_entry_ids: consumerEntry ? [consumerEntry.id] : [],
        replay_target_entry_ids: [],
        locations: [me.consumerLocation],
        is_dual_diff: false,
        verification_status: 'verified',
        verified_runs: ['primary'],
        manual: true
      });
    } else {
      const extractor = suggestion?.extractor || {};
      const producerEntry = (this.primaryAnalysis?.entries || []).find(entry =>
        entry.id === suggestion?.producer_entry_id || entry.id === suggestion?.producer?.entry?.id
      );
      this.detectedCorrelations.push({
        id,
        vendor: 'manual_diff',
        token_name: me.consumerLocation || 'Manuelle Korrelation',
        var_name: me.consumerLocation?.split(':').pop() || 'manual_value',
        exact_value: me.value,
        replay_value: '',
        source_url: producerEntry?.url || '',
        source_entry_id: producerEntry?.id || null,
        target_url: consumerEntry?.url || '',
        target_entry_ids: consumerEntry ? [consumerEntry.id] : [],
        replay_target_entry_ids: [],
        locations: [me.consumerLocation],
        extractor_type: extractor.type || 'boundary',
        extract_path: extractor.path || extractor.name || '',
        left_boundary: extractor.left || '',
        right_boundary: extractor.right || '',
        is_dual_diff: false,
        verification_status: 'verified',
        verified_runs: ['primary'],
        manual: true,
        ai_suggestion: suggestion
      });
    }
    this.manualExtraction = null;
    this.render();
  }

  cancelManualExtraction() {
    this.manualExtraction = null;
    this.render();
  }

  async runAiDualHarAnalysis() {
    const candidates = this.detectedCorrelations.filter(correlation =>
      (correlation.is_dual_diff && correlation.verification_status === 'verified') ||
      correlation.is_date_field
    );
    if (!candidates.length || this.isAiCorrelationAnalysisRunning) return;

    this.isAiCorrelationAnalysisRunning = true;
    this.aiCorrelationMessage = 'Einstein vergleicht die beiden Request-/Response-Läufe …';
    this.render();

    try {
      const results = await analyzeDualHarCorrelationsWithOllama({
        correlations: candidates,
        primaryEntries: this.primaryAnalysis?.entries || [],
        replayEntries: this.replayAnalysis?.entries || [],
        ...this.ollamaSettings
      });
      this.aiCorrelationResults = Object.fromEntries(results.map(result => [result.id, result]));

      for (const result of results) {
        const correlation = this.detectedCorrelations.find(item => item.id === result.id);
        if (correlation) correlation.ai_suggestion = result;
      }

      const verifiedCount = results.filter(result => result.valid).length;
      this.aiCorrelationMessage = verifiedCount
        ? `${verifiedCount} LLM-Vorschlag bzw. Vorschläge bestehen die Prüfung gegen beide Läufe.`
        : 'Die LLM-Vorschläge konnten nicht gegen beide Läufe bestätigt werden.';
    } catch (error) {
      this.aiCorrelationMessage = `KI-Analyse fehlgeschlagen: ${error.message}`;
    } finally {
      this.isAiCorrelationAnalysisRunning = false;
      this.render();
    }
  }

  async decideDualHarCorrelation(correlationId, decision, editedExtractor = null) {
    const correlation = this.detectedCorrelations.find(item => item.id === correlationId);
    if (!correlation || !['accepted', 'rejected', 'edited'].includes(decision)) return;

    if (decision === 'accepted' || decision === 'edited') {
      if (!correlation.is_date_field) {
        const extractor = decision === 'edited'
          ? editedExtractor
          : correlation.ai_suggestion?.extractor;
        if (extractor) {
          correlation.extractor_type = extractor.type;
          correlation.extract_path = extractor.path || extractor.name || '';
          correlation.left_boundary = extractor.left || '';
          correlation.right_boundary = extractor.right || '';
          correlation.extractor_prefix = extractor.strip_prefix || correlation.extractor_prefix || '';
        }
      }
      this.selectedCorrelationIds.add(correlationId);
      this.approvedCorrelationIds.add(correlationId);
    } else {
      this.selectedCorrelationIds.delete(correlationId);
      this.approvedCorrelationIds.delete(correlationId);
    }
    this.rejectedCorrelationIds ||= new Set();
    if (decision === 'rejected') this.rejectedCorrelationIds.add(correlationId);
    else this.rejectedCorrelationIds.delete(correlationId);

    if (correlation.is_date_field && decision !== 'rejected') {
      await this.registerDateWorkExcerpt(correlation);
    }

    this.editingCorrelationId = null;
    this.transpiledFlow = null;
    this.buildFlowAndCorrelations();
    const flowFailure = this.flowCorrelationValidation.find(item =>
      item.id === correlationId && !item.valid
    );
    if (decision !== 'rejected' && flowFailure) {
      this.aiCorrelationMessage = flowFailure.reason;
      this.render();
      return;
    }
    const persisted = await this.recordCorrelationFeedback(correlation, decision);
    this.aiCorrelationMessage = persisted
      ? `Entscheidung gespeichert: ${
        decision === 'rejected' ? 'Vorschlag abgelehnt' :
          decision === 'edited' ? 'Vorschlag bearbeitet und angenommen' : 'Vorschlag angenommen'
      }.`
      : 'Entscheidung gilt für diesen Wizard-Lauf; sie konnte nicht in den Benutzer-Einstellungen gespeichert werden.';
    this.render();
  }

  async saveEditedDualHarCorrelation(correlationId) {
    const correlation = this.detectedCorrelations.find(item => item.id === correlationId);
    const form = [...this.container.querySelectorAll('[data-corr-edit]')]
      .find(item => item.getAttribute('data-corr-edit') === String(correlationId));
    if (!correlation || !form) return;

    const type = form.querySelector('[name="extractor-type"]')?.value;
    const path = form.querySelector('[name="extractor-path"]')?.value.trim() || '';
    const producer = this.primaryAnalysis?.entries?.find(entry =>
      String(entry.id) === String(correlation.source_entry_id)
    );
    const selectedHeader = (producer?.response_headers || []).find(header =>
      (header.name || '').toLowerCase() === path.toLowerCase()
    );
    const extractor = {
      type,
      path,
      name: path,
      strip_prefix: type === 'header' && /^Bearer\s+/i.test(selectedHeader?.value || '') ? 'Bearer ' : '',
      left: form.querySelector('[name="extractor-left"]')?.value || '',
      right: form.querySelector('[name="extractor-right"]')?.value || ''
    };
    const validation = validateDualHarExtractor(
      correlation,
      extractor,
      this.primaryAnalysis?.entries || [],
      this.replayAnalysis?.entries || []
    );
    if (!validation.valid) {
      this.aiCorrelationMessage = `Bearbeiteter Extraktor nicht übernommen: ${validation.reason}`;
      this.render();
      return;
    }

    await this.decideDualHarCorrelation(correlationId, 'edited', extractor);
  }

  replaceInFlowValue(value, search, replacement) {
    if (!search) return value;
    if (typeof value === 'string') return value.split(search).join(replacement);
    if (Array.isArray(value)) return value.map(item => this.replaceInFlowValue(item, search, replacement));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [
        key,
        this.replaceInFlowValue(child, search, replacement)
      ]));
    }
    return value;
  }

  injectApprovedCorrelationsIntoFlow(flow, sourceEntryIds = []) {
    if (!flow || !Array.isArray(flow.sections?.action)) return;
    const actionNodes = flow.sections.action.filter(n => n.type === 'http.request');
    const activeCorrs = this.detectedCorrelations.filter(c => this.approvedCorrelationIds.has(c.id));
    this.flowCorrelationValidation = [];
    const sourceNodeByEntryId = new Map(
      actionNodes.map(node => [String(node._sourceHarEntryId), node])
    );

    for (const corr of activeCorrs) {
      const exactVal = corr.exact_value;
      const varName = corr.var_name;
      if (!varName) continue;

      // Client-generiertes Datumsfeld: kein Producer-Extraktor, sondern dynamischer now()-Ausdruck.
      if (corr.is_date_field) {
        const dateFormat = this.dateFormatSelections?.[corr.id]
          || corr.ai_suggestion?.date_format
          || corr.date_format
          || 'iso';
        const placeholder = `{{ now('${dateFormat}') }}`;
        const targetIds = new Set((corr.target_entry_ids || []).map(String));
        const targetNodes = actionNodes.filter(node =>
          targetIds.has(String(node._sourceHarEntryId))
        );
        for (const targetNode of targetNodes) {
          for (const key of ['url', 'query', 'headers', 'cookies', 'body']) {
            if (targetNode.config?.[key] !== undefined) {
              targetNode.config[key] = this.replaceInFlowValue(targetNode.config[key], exactVal, placeholder);
            }
          }
        }
        const substituted = targetNodes.some(targetNode =>
          ['url', 'query', 'headers', 'cookies', 'body'].some(key =>
            JSON.stringify(targetNode.config?.[key] || '').includes(placeholder)
          )
        );
        if (!targetNodes.length || !substituted) {
          this.flowCorrelationValidation.push({
            id: corr.id,
            valid: false,
            reason: 'Flow-Integration blockiert: dynamisches Datum ließ sich im Consumer nicht substituieren.'
          });
          this.approvedCorrelationIds.delete(corr.id);
          this.selectedCorrelationIds.delete(corr.id);
        } else {
          this.flowCorrelationValidation.push({
            id: corr.id,
            valid: true,
            reason: `Dynamisches Datum als {{ now('${dateFormat}') }} im Flow integriert.`
          });
        }
        continue;
      }

      let sourceNode = sourceNodeByEntryId.get(String(corr.source_entry_id));
      if (!sourceNode && !corr.is_dual_diff) {
        sourceNode = actionNodes.find(node =>
          (corr.source_url && node.config?.url?.includes(corr.source_url)) ||
          (exactVal && node.recordedResponse?.body?.includes(exactVal))
        );
      }

      const recordValidationFailure = reason => {
        this.flowCorrelationValidation.push({ id: corr.id, valid: false, reason });
        this.approvedCorrelationIds.delete(corr.id);
        this.selectedCorrelationIds.delete(corr.id);
      };
      if (!sourceNode) {
        if (corr.is_dual_diff) recordValidationFailure('Flow-Integration blockiert: Producer-Node fehlt im erzeugten Flow.');
        continue;
      }

      const srcNode = sourceNode;
      if (!Array.isArray(srcNode.config.extract)) srcNode.config.extract = [];
      const alreadyHas = srcNode.config.extract.some(ex => ex.var === varName);
      if (!alreadyHas) {
        if (corr.extractor_type === 'boundary' && corr.left_boundary) {
          srcNode.config.extract.push({
            type: 'boundary',
            left: corr.left_boundary,
            right: corr.right_boundary || '"',
            var: varName
          });
        } else if (corr.extractor_type === 'header') {
          srcNode.config.extract.push({
            type: 'header',
            name: corr.extract_path || corr.token_name,
            strip_prefix: corr.extractor_prefix || '',
            var: varName
          });
        } else if (corr.extractor_type === 'json_body' || corr.extractor_type === 'jsonpath') {
          srcNode.config.extract.push({
            type: 'jsonpath',
            path: corr.extract_path ? `$.${corr.extract_path.replace(/^\$\.?/, '')}` : `$.${varName}`,
            var: varName
          });
        } else {
          srcNode.config.extract.push({
            type: 'regex',
            from: 'body',
            expression: corr.extract_path || `${varName}=([^&"\\s]+)`,
            group: 1,
            var: varName
          });
        }
      }

      const targetIds = new Set((corr.target_entry_ids || []).map(String));
      const targetNodes = actionNodes.filter(node =>
        targetIds.has(String(node._sourceHarEntryId))
      );
      const placeholder = `{{ vars.${varName} }}`;
      for (const targetNode of targetNodes) {
        for (const key of ['url', 'query', 'headers', 'cookies', 'body']) {
          if (targetNode.config?.[key] !== undefined) {
            targetNode.config[key] = this.replaceInFlowValue(targetNode.config[key], exactVal, placeholder);
          }
        }
      }

      if (corr.is_dual_diff) {
        const extractorInstalled = srcNode.config.extract.some(ex => ex.var === varName);
        const hasSubstitution = targetNodes.some(targetNode =>
          ['url', 'query', 'headers', 'cookies', 'body'].some(key =>
            JSON.stringify(targetNode.config?.[key] || '').includes(placeholder)
          )
        );
        if (!extractorInstalled || !targetNodes.length || !hasSubstitution) {
          recordValidationFailure(
            !extractorInstalled
              ? 'Flow-Integration blockiert: Producer-Extraktor fehlt.'
              : !targetNodes.length
                ? 'Flow-Integration blockiert: verifizierter Consumer fehlt im Flow.'
                : 'Flow-Integration blockiert: dynamischer Wert ließ sich im Consumer nicht substituieren.'
          );
        } else {
          this.flowCorrelationValidation.push({ id: corr.id, valid: true, reason: 'Producer und Consumer im Flow verifiziert.' });
        }
      }
    }
  }

  render() {
    if (!this.container) return;

    this.disposeReplayDiffEditor();
    this.refreshReplayApprovalState();
    this.container.innerHTML = renderRecordingFlowWizardTemplate(this);
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
    this.bindEvents();
    this.mountReplayDiffEditor();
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
    if (step === 3 && !this.replayRunStarted && !this.replayAnalysis && this.isReplayTargetApproved()) {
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
              project_id: this.project?.id || null,
              host_agent_token: this.hostAgentToken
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
    this.container.querySelector('#btn-wiz-approve-replay')?.addEventListener('click', () => {
      this.approveReplayTarget();
    });
    this.container.querySelector('#btn-wiz-revoke-replay')?.addEventListener('click', () => {
      this.revokeReplayTarget();
    });
    this.container.querySelector('#btn-wiz-ai-correlate')?.addEventListener('click', () => {
      this.runAiDualHarAnalysis();
    });
    this.container.querySelector('#btn-wiz-toggle-replay-diff')?.addEventListener('click', () => {
      this.showReplayDiff = !this.showReplayDiff;
      this.render();
    });
    this.container.querySelectorAll('.wiz-replay-diff-mode').forEach(button => {
      button.addEventListener('click', () => {
        this.replayDiffViewMode = button.getAttribute('data-mode');
        this.render();
      });
    });
    this.container.querySelector('#btn-wiz-extract-selection')?.addEventListener('click', () => {
      this.extractSelectionFromDiff();
    });
    this.container.querySelector('#btn-wiz-manual-ai')?.addEventListener('click', () => {
      this.runManualExtractionAi();
    });
    this.container.querySelector('#btn-wiz-manual-commit')?.addEventListener('click', () => {
      this.commitManualExtraction();
    });
    this.container.querySelector('#btn-wiz-manual-cancel')?.addEventListener('click', () => {
      this.cancelManualExtraction();
    });
    this.container.querySelectorAll('.wiz-ai-correlation-feedback').forEach(button => {
      button.addEventListener('click', () => {
        this.decideDualHarCorrelation(
          button.getAttribute('data-corr-id'),
          button.getAttribute('data-decision')
        );
      });
    });
    this.container.querySelectorAll('.wiz-ai-correlation-edit').forEach(button => {
      button.addEventListener('click', () => {
        this.editingCorrelationId = button.getAttribute('data-corr-id');
        this.render();
      });
    });
    this.container.querySelectorAll('.wiz-ai-correlation-cancel-edit').forEach(button => {
      button.addEventListener('click', () => {
        this.editingCorrelationId = null;
        this.render();
      });
    });
    this.container.querySelectorAll('.wiz-ai-correlation-save-edit').forEach(button => {
      button.addEventListener('click', () => {
        this.saveEditedDualHarCorrelation(button.getAttribute('data-corr-id'));
      });
    });
    this.container.querySelectorAll('.wiz-date-format').forEach(select => {
      select.addEventListener('change', () => {
        this.dateFormatSelections[select.getAttribute('data-corr-id')] = select.value;
      });
    });
  }

  getReplayTargetUrl() {
    const firstNav = this.eventActions.find(action =>
      ['navigate', 'navigation'].includes((action.type || '').toLowerCase()) && action.url
    );
    return firstNav?.url || this.primaryHarScript?.script_options_json?.target_url || this.startUrl;
  }

  getReplayTargetOrigin() {
    try {
      const url = new URL(this.getReplayTargetUrl());
      return ['http:', 'https:'].includes(url.protocol) ? url.origin : '';
    } catch (_) {
      return '';
    }
  }

  readReplayApprovals() {
    try {
      const approvals = JSON.parse(localStorage.getItem('luprunner_replay_approvals_v1') || '{}');
      return approvals && typeof approvals === 'object' ? approvals : {};
    } catch (_) {
      return {};
    }
  }

  refreshReplayApprovalState() {
    this.replayTargetOrigin = this.getReplayTargetOrigin();
    const approval = this.readReplayApprovals()[this.replayTargetOrigin];
    this.replayApproval = approval?.targetOrigin === this.replayTargetOrigin ? approval : null;
    this.replayAllowedOrigins = this.replayApproval?.allowedOrigins || [];
  }

  isReplayTargetApproved() {
    this.refreshReplayApprovalState();
    return !!this.replayTargetOrigin &&
      Array.isArray(this.replayAllowedOrigins) &&
      this.replayAllowedOrigins.includes(this.replayTargetOrigin);
  }

  approveReplayTarget() {
    const targetOrigin = this.getReplayTargetOrigin();
    if (!targetOrigin) {
      this.replayError = 'Für das Replay muss eine gültige HTTP(S)-Ziel-Origin vorliegen.';
      this.render();
      return;
    }

    const rawDomains = this.container.querySelector('#wiz-replay-extra-origins')?.value || '';
    const allowedOrigins = new Set([targetOrigin]);
    for (const rawOrigin of rawDomains.split(',').map(value => value.trim()).filter(Boolean)) {
      try {
        const parsed = new URL(rawOrigin);
        if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== rawOrigin.replace(/\/+$/, '')) {
          throw new Error('Origin muss exakt als https://host[:port] angegeben werden.');
        }
        allowedOrigins.add(parsed.origin);
      } catch (error) {
        this.replayError = `Zusätzliche Domain ungültig: ${error.message}`;
        this.render();
        return;
      }
    }

    const approvals = this.readReplayApprovals();
    approvals[targetOrigin] = {
      targetOrigin,
      allowedOrigins: [...allowedOrigins],
      approvedAt: new Date().toISOString()
    };
    localStorage.setItem('luprunner_replay_approvals_v1', JSON.stringify(approvals));
    this.refreshReplayApprovalState();
    this.replayError = null;
    this.render();
    if (this.currentStep === 3) this.runEventReplay();
  }

  async revokeReplayTarget() {
    const targetOrigin = this.getReplayTargetOrigin();
    const approvals = this.readReplayApprovals();
    delete approvals[targetOrigin];
    localStorage.setItem('luprunner_replay_approvals_v1', JSON.stringify(approvals));
    this.replayApproval = null;
    this.replayAllowedOrigins = [];
    this.replayRunStarted = false;
    this.replayCancelRequested = this.isRunningReplay;
    this.replayError = this.isRunningReplay
      ? 'Replay-Abbruch wird angefordert; Ziel-Freigabe ist lokal widerrufen.'
      : 'Replay-Freigabe widerrufen.';
    this.isRevokingReplay = this.isRunningReplay;
    this.render();
    if (!this.replayCancelRequested) return;

    try {
      const response = await apiFetch('/api/v1/recording/session/replay/cancel', { method: 'POST' });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || 'Der laufende Replay konnte nicht abgebrochen werden.');
      }
      this.replayRequestController?.abort();
      this.replayError = 'Replay abgebrochen und Ziel-Freigabe widerrufen.';
    } catch (error) {
      this.replayError = `Ziel-Freigabe lokal widerrufen, aber Replay-Abbruch fehlgeschlagen: ${error.message}`;
    } finally {
      this.isRunningReplay = false;
      this.isRevokingReplay = false;
      this.render();
    }
  }

  async runEventReplay() {
    if (this.isRunningReplay || !this.primaryAnalysis) return;
    if (!this.isReplayTargetApproved()) {
      this.replayRunStarted = false;
      this.replayError = 'Replay ist blockiert, bis du die Ziel-Origin ausdrücklich freigibst.';
      this.render();
      return;
    }
    this.replayRunStarted = true;
    this.replayCancelRequested = false;
    this.replayError = null;
    this.isRunningReplay = true;
    this.render();

    try {
      const targetUrl = this.getReplayTargetUrl();
      const baseDisplayName = (getHarDisplayName(this.primaryHarScript) || 'flow').replace(/\.har$/i, '');
      const filenameStem = baseDisplayName.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const replayFilename = `${filenameStem}_replay_${Date.now()}.har`;
      const replayDisplayName = `${baseDisplayName} (Replay).har`;
      const token = localStorage.getItem('luprunner_token');
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      };
      this.replayRequestController = new AbortController();
      const replayResponse = await apiFetch('/api/v1/recording/session/replay-events', {
        method: 'POST',
        headers,
        signal: this.replayRequestController.signal,
        body: JSON.stringify({
          url: targetUrl,
          browser_id: this.selectedBrowserId || 'chrome',
          events: this.eventActions,
          target_origin: this.replayTargetOrigin,
          allowed_origins: this.replayAllowedOrigins,
          script_name: replayFilename,
          step_delay_sec: this.replayStepDelay,
          host_agent_token: this.hostAgentToken
        })
      });
      if (!replayResponse.ok) {
        const error = await replayResponse.json().catch(() => ({}));
        throw new Error(error.detail || 'Event-Replay mit HAR-Aufzeichnung fehlgeschlagen.');
      }

      const replayResult = await replayResponse.json();
      if (this.replayCancelRequested) return;
      this.replayExecutionLog = replayResult.execution_log || [];
      this.replayActionFailures = this.replayExecutionLog.filter(item => item.status !== 'ok');
      if (this.replayActionFailures.length) {
        this.replayError = `${this.replayActionFailures.length} Replay-Aktion(en) konnten nicht erfolgreich ausgeführt werden.`;
      }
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
        `Event-Replay abgeschlossen (${replayResult.flows_count || 0} Requests, ${this.replayActionFailures.length} Aktionsfehler).`,
        this.replayActionFailures.length ? 'warning' : 'success'
      );
    } catch (error) {
      if (this.replayCancelRequested) {
        this.isRunningReplay = false;
        this.replayRunStarted = false;
        this.render();
        return;
      }
      this.isRunningReplay = false;
      this.replayRunStarted = false;
      this.replayError = error.message;
      this.showNotice(error.message, 'error');
    } finally {
      this.replayRequestController = null;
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
