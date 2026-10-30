/**
 * recording_flow_wizard.js
 * Controller für den 6-stufigen Recording-to-Flow Wizard:
 * 1. HAR Recording (Primär-Aufnahme oder Auswahl)
 * 2. HAR Studio Edit (Unnötige Requests & Domains aus Primär-HAR entfernen)
 * 3. Event-Driven Script mit automatischem Recording ausführen (Replay-Aufnahme)
 * 4. Recorded Replay-HAR Edit (Sekundär-HAR synchron bereinigen)
 * 5. Transpile to Flow (Flow-IR + Dual-HAR Diff & LoadRunner Katalog Korrelation)
 * 6. Optional Skript generieren (k6 HTTP / JMeter .jmx / Event-Driven Browser Skript)
 *
 * Strikte Clean-Code-Trennung gemäß AGENTS.md Rule 1: Reiner Controller ohne Inline-HTML.
 */

import { renderRecordingFlowWizardTemplate, getHarDisplayName } from './recording_flow_wizard.template.js';
import { analyzeDualHarCorrelations } from '../../../shared/flow/correlate/dual_har_correlator.js';
import { harToFlowIR } from '../../../shared/flow/transpile/har_to_flow.js';
import { compileFlowToK6 } from '../../../shared/flow/compile/k6_compiler.js';
import { compileFlowToJMeter } from '../../../shared/flow/compile/jmeter_compiler.js';
import '../../../shared/flow/plugins/index.js'; // Stellt sicher, dass Builtin-Flow-Plugins registriert sind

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

    // Primary & Replay HAR State (Steps 2 & 4)
    this.primaryHarScript = null;
    this.primaryAnalysis = null;
    this.primaryRawHarObj = null;
    this.primaryEvents = [];
    this.primarySelectedEntryIds = new Set();

    this.replayHarScript = null;
    this.replayAnalysis = null;
    this.replaySelectedEntryIds = new Set();

    // Shared Filter Settings (Step 2 -> automatically synced to Step 4)
    this.filterHideStatic = true;
    this.filterHideScripts = true;
    this.filterHide304 = true;
    this.excludedDomains = new Set();
    this.harFilterSearch = '';

    // Step 3 State (Event-Driven Replay)
    this.eventActions = [];
    this.replayStepDelay = 0.8;
    this.isRunningReplay = false;

    // Step 5 State (Transpile to Flow & Correlations)
    this.detectedCorrelations = [];
    this.approvedCorrelationIds = new Set();
    this.transpiledFlow = null;
    this.flowFileName = 'user_journey.flow.json';

    // Step 6 State (Script Generation)
    this.exportTargetType = 'k6_http'; // 'k6_http' | 'jmeter' | 'k6_browser'
    this.exportScriptName = 'user_journey.js';
    this.generatedCodePreview = '';
  }

  async open(project, container, initialHarScript = null) {
    this.project = project;
    if (container) this.container = container;
    this.notice = null;

    await this.loadPreferredBrowserSetting();

    if (initialHarScript) {
      await this.loadHarScriptIntoWizard(initialHarScript, 'primary');
      this.currentStep = 2;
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
        if (parsed.preferredBrowserId) pref = parsed.preferredBrowserId;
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
      const scriptRes = await fetch(`/api/v1/projects/${this.project.id}/scripts/${script.id}`, { headers });
      if (scriptRes.ok) {
        const fullScript = await scriptRes.json();
        script.content = fullScript.content;
        try {
          rawHarObj = JSON.parse(fullScript.content);
        } catch (_) {}
      }

      if (mode === 'primary') {
        this.primaryHarScript = script;
        this.primaryAnalysis = analysis;
        this.primaryRawHarObj = rawHarObj;
        this.primaryEvents = analysis.browser_events || script.script_options_json?.raw_events_json || [];
        this.initEventActionsFromPrimary();

        // Tracker-Domains initial ausschließen
        (analysis.domains || []).forEach(d => {
          if (d.is_tracker) this.excludedDomains.add(d.domain);
        });
        this.applyFiltersToSet(this.primaryAnalysis, this.primarySelectedEntryIds);

        const disp = getHarDisplayName(script) || script.name || 'user_journey';
        const stem = disp.replace(/\.(har|flow\.json|js|jmx)$/i, '').replace(/[^a-zA-Z0-9_.-]/g, '_');
        this.flowFileName = `${stem}.flow.json`;
        this.updateExportFilename(stem);
      } else {
        this.replayHarScript = script;
        this.replayAnalysis = analysis;
        this.applyFiltersToSet(this.replayAnalysis, this.replaySelectedEntryIds);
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

  buildStep5FlowAndCorrelations() {
    if (!this.primaryAnalysis) return;

    const primaryEntries = (this.primaryAnalysis.entries || []).filter(e =>
      this.primarySelectedEntryIds.has(e.id)
    );
    const replayEntries = (this.replayAnalysis?.entries || []).filter(e =>
      this.replaySelectedEntryIds.has(e.id)
    );

    // 1. Korrelationen berechnen (Dual-HAR Diff + LoadRunner Katalog + Backend-Korrelationen)
    const baseCorrs = (this.primaryAnalysis.correlations || []).filter(c =>
      this.primarySelectedEntryIds.has(c.source_entry_id)
    );
    this.detectedCorrelations = analyzeDualHarCorrelations(primaryEntries, replayEntries, baseCorrs);
    if (this.approvedCorrelationIds.size === 0) {
      this.detectedCorrelations.forEach(c => this.approvedCorrelationIds.add(c.id));
    }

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
    }

    try {
      const flowName = (this.flowFileName || 'user_journey').replace(/\.flow(\.json)?$/i, '');
      const flow = harToFlowIR(harForTranspile, {
        name: flowName,
        filterAssets: this.filterHideStatic,
        filterScripts: this.filterHideScripts,
        filterStatus304: this.filterHide304,
        excludedDomains: Array.from(this.excludedDomains)
      });

      this.injectApprovedCorrelationsIntoFlow(flow);
      this.transpiledFlow = flow;
      this.buildStep6Preview();
    } catch (e) {
      this.showNotice(`Flow-Transpilierung Hinweis: ${e.message}`, 'error');
    }
  }

  injectApprovedCorrelationsIntoFlow(flow) {
    if (!flow || !Array.isArray(flow.sections?.action)) return;
    const actionNodes = flow.sections.action.filter(n => n.type === 'http.request');
    const activeCorrs = this.detectedCorrelations.filter(c => this.approvedCorrelationIds.has(c.id));

    for (const corr of activeCorrs) {
      const exactVal = corr.exact_value;
      const varName = corr.var_name;
      if (!varName) continue;

      // Quell-Knoten finden (über URL-Pfad oder Response-Body)
      let sourceNodeIdx = -1;
      for (let i = 0; i < actionNodes.length; i++) {
        const n = actionNodes[i];
        const nUrl = n.config?.url || '';
        const resBody = n.meta?.recorded_response?.body || '';
        if (
          (corr.source_url && nUrl.includes(corr.source_url)) ||
          (exactVal && resBody && resBody.includes(exactVal))
        ) {
          sourceNodeIdx = i;
          break;
        }
      }
      if (sourceNodeIdx === -1 && actionNodes.length > 0) {
        sourceNodeIdx = 0;
      }

      if (sourceNodeIdx >= 0) {
        const srcNode = actionNodes[sourceNodeIdx];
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
              from: 'headers',
              key: corr.extract_path || corr.token_name,
              var: varName
            });
          } else if (corr.extractor_type === 'json_body') {
            srcNode.config.extractors.push({
              type: 'jsonpath',
              from: 'body',
              expression: corr.extract_path ? `$.${corr.extract_path.replace(/^\$\.?/, '')}` : `$.${varName}`,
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

  updateExportFilename(baseStem = null) {
    const rawName = baseStem || getHarDisplayName(this.primaryHarScript) || this.primaryHarScript?.name || 'user_journey';
    const stem = rawName.replace(/\.(har|flow\.json|js|jmx)$/i, '').replace(/[^a-zA-Z0-9_.-]/g, '_');
    if (this.exportTargetType === 'jmeter') {
      this.exportScriptName = `${stem}.jmx`;
    } else if (this.exportTargetType === 'k6_browser') {
      this.exportScriptName = `${stem}.browser.js`;
    } else {
      this.exportScriptName = `${stem}.js`;
    }
  }

  buildStep6Preview() {
    if (!this.transpiledFlow && this.primaryAnalysis) {
      this.buildStep5FlowAndCorrelations();
    }

    try {
      if (this.exportTargetType === 'jmeter' && this.transpiledFlow) {
        this.generatedCodePreview = compileFlowToJMeter(this.transpiledFlow);
      } else if (this.exportTargetType === 'k6_browser') {
        this.generatedCodePreview = this.generateEventDrivenBrowserCode();
      } else if (this.transpiledFlow) {
        this.generatedCodePreview = compileFlowToK6(this.transpiledFlow);
      }
    } catch (e) {
      this.generatedCodePreview = `// Fehler bei der Code-Generierung: ${e.message}`;
    }
  }

  generateEventDrivenBrowserCode() {
    const lines = [
      `// GENERATED by luprunner Recording-to-Flow Wizard (Event-Driven k6 Browser Script)`,
      `import { browser } from 'k6/browser';`,
      `import { check, sleep } from 'k6';`,
      ``,
      `export const options = {`,
      `  scenarios: {`,
      `    ui_flow: {`,
      `      executor: 'constant-vus',`,
      `      vus: 1,`,
      `      duration: '30s',`,
      `      options: { browser: { type: 'chromium' } },`,
      `    },`,
      `  },`,
      `};`,
      ``,
      `export default async function () {`,
      `  const page = await browser.newPage();`,
      `  try {`
    ];

    (this.eventActions || []).forEach((act, idx) => {
      lines.push(`    // Schritt ${idx + 1}: ${act.type}`);
      if (act.type === 'navigate') {
        lines.push(`    await page.goto(${JSON.stringify(act.url || 'https://test.k6.io')});`);
      } else if (act.type === 'fill') {
        lines.push(`    await page.locator(${JSON.stringify(act.selector || 'input')}).fill(${JSON.stringify(act.value || '')});`);
      } else if (act.type === 'click') {
        lines.push(`    await page.locator(${JSON.stringify(act.selector || 'button')}).click();`);
      } else if (act.type === 'wait_timeout') {
        const sec = Number(((act.duration_ms || 1000) / 1000).toFixed(2));
        lines.push(`    sleep(${sec});`);
      }
    });

    lines.push(
      `  } finally {`,
      `    await page.close();`,
      `  }`,
      `}`
    );
    return lines.join('\n');
  }

  render() {
    if (!this.container) return;
    if (this.currentStep === 5 && !this.transpiledFlow && this.primaryAnalysis) {
      this.buildStep5FlowAndCorrelations();
    } else if (this.currentStep === 6) {
      this.buildStep6Preview();
    }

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
        if (target >= 1 && target <= 6) {
          this.goToStep(target);
        }
      };
    });

    this.container.querySelector('#btn-wizard-prev')?.addEventListener('click', () => {
      if (this.currentStep > 1) this.goToStep(this.currentStep - 1);
    });

    this.container.querySelector('#btn-wizard-next')?.addEventListener('click', () => {
      if (this.currentStep < 6) this.goToStep(this.currentStep + 1);
    });

    this.container.querySelector('#btn-wizard-dismiss-notice')?.addEventListener('click', () => {
      this.notice = null;
      this.render();
    });

    // Step 1 Events
    if (this.currentStep === 1) {
      this.bindStep1Events();
    } else if (this.currentStep === 2 || this.currentStep === 4) {
      this.bindStep2Or4Events(this.currentStep === 4 ? 'replay' : 'primary');
    } else if (this.currentStep === 3) {
      this.bindStep3Events();
    } else if (this.currentStep === 5) {
      this.bindStep5Events();
    } else if (this.currentStep === 6) {
      this.bindStep6Events();
    }
  }

  goToStep(step) {
    if (step === 5 || step === 6) {
      this.buildStep5FlowAndCorrelations();
    }
    if (step === 6) {
      this.buildStep6Preview();
    }
    this.currentStep = step;
    this.render();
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

    this.container.querySelector('#btn-wiz-goto-step2')?.addEventListener('click', () => {
      this.goToStep(2);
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
      this.currentStep = 2;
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

  bindStep2Or4Events(mode) {
    const analysis = mode === 'replay' ? this.replayAnalysis : this.primaryAnalysis;
    const selectedSet = mode === 'replay' ? this.replaySelectedEntryIds : this.primarySelectedEntryIds;

    const reapplyBothIfPrimary = () => {
      this.applyFiltersToSet(this.primaryAnalysis, this.primarySelectedEntryIds);
      if (this.replayAnalysis) {
        this.applyFiltersToSet(this.replayAnalysis, this.replaySelectedEntryIds);
      }
      this.render();
    };

    this.container.querySelector('#wiz-chk-hide-static')?.addEventListener('change', (e) => {
      this.filterHideStatic = !!e.target.checked;
      reapplyBothIfPrimary();
    });

    this.container.querySelector('#wiz-chk-hide-scripts')?.addEventListener('change', (e) => {
      this.filterHideScripts = !!e.target.checked;
      reapplyBothIfPrimary();
    });

    this.container.querySelector('#wiz-chk-hide-304')?.addEventListener('change', (e) => {
      this.filterHide304 = !!e.target.checked;
      reapplyBothIfPrimary();
    });

    this.container.querySelectorAll('.wiz-domain-pill').forEach(btn => {
      btn.onclick = () => {
        const dom = btn.getAttribute('data-domain');
        if (!dom) return;
        if (this.excludedDomains.has(dom)) this.excludedDomains.delete(dom);
        else this.excludedDomains.add(dom);
        reapplyBothIfPrimary();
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

    this.container.querySelectorAll('.wiz-chk-entry').forEach(chk => {
      chk.onchange = () => {
        const id = parseInt(chk.getAttribute('data-entry-id'), 10);
        if (chk.checked) selectedSet.add(id);
        else selectedSet.delete(id);
        this.render();
      };
    });

    this.container.querySelector('#btn-wiz-select-all-reqs')?.addEventListener('click', () => {
      (analysis?.entries || []).forEach(e => selectedSet.add(e.id));
      this.render();
    });

    this.container.querySelector('#btn-wiz-deselect-all-reqs')?.addEventListener('click', () => {
      selectedSet.clear();
      this.render();
    });

    this.container.querySelector('#btn-wiz-sync-filters-from-primary')?.addEventListener('click', () => {
      this.applyFiltersToSet(this.replayAnalysis, this.replaySelectedEntryIds);
      this.showNotice('Filter der Primär-HAR wurden erneut synchron auf die Replay-HAR angewendet.');
    });

    this.container.querySelector('#btn-wiz-open-full-har-studio')?.addEventListener('click', () => {
      if (this.primaryHarScript && this.onOpenHarStudio) {
        this.onOpenHarStudio(this.project, this.primaryHarScript);
      }
    });
  }

  bindStep3Events() {
    const delayInp = this.container.querySelector('#wiz-input-replay-delay');
    if (delayInp) {
      delayInp.onchange = () => {
        this.replayStepDelay = parseFloat(delayInp.value || '0.8') || 0.8;
      };
    }

    this.container.querySelector('#btn-wiz-add-event-step')?.addEventListener('click', () => {
      this.eventActions.push({ type: 'click', selector: 'button' });
      this.render();
    });

    this.container.querySelectorAll('.wiz-event-type-select').forEach(sel => {
      sel.onchange = () => {
        const idx = parseInt(sel.getAttribute('data-idx'), 10);
        if (this.eventActions[idx]) {
          this.eventActions[idx].type = sel.value;
          this.render();
        }
      };
    });

    this.container.querySelectorAll('.wiz-event-target-input').forEach(inp => {
      inp.onchange = () => {
        const idx = parseInt(inp.getAttribute('data-idx'), 10);
        const act = this.eventActions[idx];
        if (!act) return;
        if (act.type === 'navigate') act.url = inp.value;
        else if (act.type === 'wait_timeout') act.duration_ms = parseInt(inp.value || '1000', 10);
        else act.selector = inp.value;
      };
    });

    this.container.querySelectorAll('.wiz-event-value-input').forEach(inp => {
      inp.onchange = () => {
        const idx = parseInt(inp.getAttribute('data-idx'), 10);
        if (this.eventActions[idx]) {
          this.eventActions[idx].value = inp.value;
        }
      };
    });

    this.container.querySelectorAll('.btn-wiz-del-event').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-idx'), 10);
        this.eventActions.splice(idx, 1);
        this.render();
      };
    });

    this.container.querySelectorAll('.wiz-select-replay-har').forEach(btn => {
      btn.onclick = async () => {
        const sid = btn.getAttribute('data-script-id');
        const script = (this.project?.scripts || []).find(s => s.id === sid);
        if (script) {
          await this.loadHarScriptIntoWizard(script, 'replay');
          this.showNotice(`Zweite HAR-Aufnahme '${getHarDisplayName(script)}' verknüpft und Filter aus Schritt 2 synchron angewendet.`);
        }
      };
    });

    this.container.querySelector('#btn-wiz-clear-replay-har')?.addEventListener('click', () => {
      this.replayHarScript = null;
      this.replayAnalysis = null;
      this.replaySelectedEntryIds.clear();
      this.showNotice('Replay-HAR Verknüpfung gelöst. Sie können nun eine andere Aufnahme wählen oder das Event-Driven Replay starten.', 'info');
    });

    this.container.querySelector('#btn-wiz-goto-step4')?.addEventListener('click', () => {
      this.goToStep(4);
    });

    const runReplayBtn = this.container.querySelector('#btn-wiz-run-event-replay');
    if (runReplayBtn) {
      runReplayBtn.onclick = async () => {
        this.isRunningReplay = true;
        this.render();

        try {
          const firstNav = this.eventActions.find(a => a.type === 'navigate' && a.url);
          const targetUrl = firstNav?.url || this.primaryHarScript?.script_options_json?.target_url || this.startUrl;
          const baseDisp = (getHarDisplayName(this.primaryHarScript) || 'flow').replace(/\.har$/i, '');
          const cleanStem = baseDisp.replace(/[^a-zA-Z0-9_.-]/g, '_');
          const replayFilename = `${cleanStem}_replay_${Date.now().toString().slice(-4)}.har`;
          const replayDisplayName = `${baseDisp} (Replay).har`;

          const token = localStorage.getItem('luprunner_token');
          const res = await fetch('/api/v1/recording/session/replay-events', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
              url: targetUrl,
              browser_id: this.selectedBrowserId || 'chrome',
              events: this.eventActions,
              script_name: replayFilename,
              step_delay_sec: this.replayStepDelay
            })
          });

          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Event-Driven Replay mit Auto-Recording fehlgeschlagen');
          }

          const replayResult = await res.json();
          const savedReplay = await this.saveHarToProject(
            replayFilename,
            replayResult.raw_har,
            replayResult.raw_events,
            targetUrl,
            replayDisplayName
          );

          if (savedReplay) {
            await this.loadHarScriptIntoWizard(savedReplay, 'replay');
            this.isRunningReplay = false;
            this.currentStep = 4;
            this.showNotice(
              `Event-Driven Replay abgeschlossen! Replay-HAR '${getHarDisplayName(savedReplay)}' (${replayResult.flows_count || 0} Requests) wurde gespeichert und synchron gefiltert.`
            );
          } else {
            throw new Error('Replay-HAR konnte nicht im Projekt gespeichert werden.');
          }
        } catch (e) {
          this.isRunningReplay = false;
          this.showNotice(e.message, 'error');
        }
      };
    }
  }

  bindStep5Events() {
    const flowNameInp = this.container.querySelector('#wiz-input-flow-name');
    if (flowNameInp) {
      flowNameInp.onchange = () => {
        this.flowFileName = flowNameInp.value.trim() || 'user_journey.flow.json';
      };
    }

    this.container.querySelectorAll('.wiz-chk-corr').forEach(chk => {
      chk.onchange = () => {
        const cid = chk.getAttribute('data-corr-id');
        if (chk.checked) this.approvedCorrelationIds.add(cid);
        else this.approvedCorrelationIds.delete(cid);
        this.buildStep5FlowAndCorrelations();
        this.render();
      };
    });

    this.container.querySelector('#btn-wiz-save-and-open-flow')?.addEventListener('click', async () => {
      if (!this.transpiledFlow || !this.project) return;
      let fname = this.container.querySelector('#wiz-input-flow-name')?.value?.trim() || this.flowFileName;
      if (!fname.endsWith('.flow.json') && !fname.endsWith('.flow')) {
        fname += '.flow.json';
      }
      this.flowFileName = fname;

      const savedFlowScript = await this.saveScriptFileToProject(
        fname,
        JSON.stringify(this.transpiledFlow, null, 2),
        'flow'
      );
      if (savedFlowScript) {
        this.showNotice(`Flow '${fname}' erfolgreich im Projekt gespeichert.`);
        if (this.onOpenFlowStudio) {
          this.onOpenFlowStudio(this.project, savedFlowScript, this.transpiledFlow);
        }
      }
    });

    this.container.querySelector('#btn-wiz-goto-step6')?.addEventListener('click', () => {
      this.goToStep(6);
    });
  }

  bindStep6Events() {
    this.container.querySelectorAll('.wiz-target-engine-card').forEach(card => {
      card.onclick = () => {
        this.exportTargetType = card.getAttribute('data-engine') || 'k6_http';
        this.updateExportFilename();
        this.buildStep6Preview();
        this.render();
      };
    });

    const fnInp = this.container.querySelector('#wiz-input-export-filename');
    if (fnInp) {
      fnInp.onchange = () => {
        this.exportScriptName = fnInp.value.trim() || this.exportScriptName;
      };
    }

    this.container.querySelector('#btn-wiz-save-generated-script')?.addEventListener('click', async () => {
      const fname = this.container.querySelector('#wiz-input-export-filename')?.value?.trim() || this.exportScriptName;
      const saved = await this.saveScriptFileToProject(fname, this.generatedCodePreview, this.exportTargetType);
      if (saved) {
        this.showNotice(`Skript '${saved.name}' erfolgreich gespeichert.`);
        if (this.onOpenCodeEditor) {
          this.onOpenCodeEditor(saved, this.project);
        }
      }
    });
  }

  async saveScriptFileToProject(filename, content, targetEngine) {
    if (!this.project) return null;
    const token = localStorage.getItem('luprunner_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };

    try {
      const existing = (this.project.scripts || []).find(s => s.name === filename);
      const url = existing
        ? `/api/v1/projects/${this.project.id}/scripts/${existing.id}`
        : `/api/v1/projects/${this.project.id}/scripts`;
      const method = existing ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers,
        body: JSON.stringify({
          name: filename,
          folder_id: null,
          content,
          script_options_json: {
            target_engine: targetEngine,
            source_har_id: this.primaryHarScript?.id || null,
            source_har_file: this.primaryHarScript?.name || null
          }
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Speichern fehlgeschlagen');
      }
      const saved = await res.json();
      if (this.onProjectUpdated) await this.onProjectUpdated();
      return saved;
    } catch (e) {
      this.showNotice(e.message, 'error');
      return null;
    }
  }
}
