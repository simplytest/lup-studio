/**
 * wizard_har_pipeline_mixin.js
 * HAR loading, request filtering, auto-correlation scanning, artifact stack updates,
 * and Flow IR transpilation for RecordingFlowWizard.
 */

import { getHarDisplayName } from './recording_flow_wizard.template.js?v=20261123a';
import { analyzeDualHarCorrelations } from '@shared/flow/correlate/dual_har_correlator.js';
import { scanHarEntriesWithCatalogRules } from '@shared/flow/correlate/correlation_rules_catalog.js';
import { harToFlowIR } from '@shared/flow/transpile/har_to_flow.js';

export const wizardHarPipelineMixin = {
  /**
   * Fetches HAR analysis and raw HAR payload for either the primary or replay slot.
   */
  async loadHarScriptIntoWizard(script, mode = 'primary') {
    if (!this.project || !script) return;
    const token = localStorage.getItem('luprunner_token');
    const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

    try {
      // 1. Fetch backend HAR analysis
      const res = await fetch(`/api/v1/projects/${this.project.id}/har/scripts/${script.id}/analysis`, { headers });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HAR-Analyse fehlgeschlagen (HTTP ${res.status})`);
      }
      const analysis = await res.json();

      // 2. Fetch raw HAR content for later Flow IR transpilation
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
  },

  /**
   * Builds the replayable browser action sequence from recorded primary browser events.
   */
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
  },

  /**
   * Populates targetSet with entry IDs that pass domain, status, asset, and script filters.
   */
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
  },

  /**
   * Re-scans selected primary HAR entries with catalog rules and merges manual correlations.
   */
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
  },

  /**
   * Recomputes the sidebar artifact stack representing the current pipeline state.
   */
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
  },

  /**
   * Runs dual-HAR correlation detection, transpiles filtered HAR entries into Flow IR,
   * and injects approved correlation extractors and placeholders into the Flow.
   */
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

    // Build filtered HAR structure for harToFlowIR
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
};
