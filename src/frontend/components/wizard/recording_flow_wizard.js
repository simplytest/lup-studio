/**
 * recording_flow_wizard.js
 * Core controller for the four-step Recording-to-Flow wizard.
 * Composes focused step/pipeline mixins onto RecordingFlowWizard.prototype (AGENTS.md §1).
 */

import { renderRecordingFlowWizardTemplate } from './recording_flow_wizard.template.js?v=20261123a';
import { getAllCorrelationRules } from '@shared/flow/correlate/correlation_rules_catalog.js';
import { isDefaultPreset, describeDateFormat } from '@shared/flow/expr/date_formats.js';
import { apiFetch } from '../../services/api_client.js';
import { fetchRecordingBrowsers, BUNDLED_RECORDING_BROWSER_ID } from '../../services/recording_browser_client.js';
import '@shared/flow/plugins/index.js'; // Ensures builtin flow plugins are registered
import { wizardHarPipelineMixin } from './wizard_har_pipeline_mixin.js';
import { wizardDiffExtractionMixin } from './wizard_diff_extraction_mixin.js';
import { wizardAiCorrelationMixin } from './wizard_ai_correlation_mixin.js';
import { wizardRecordingStepMixin } from './wizard_recording_step_mixin.js';
import { wizardReplayStepMixin } from './wizard_replay_step_mixin.js';
import { wizardOutputMixin } from './wizard_output_mixin.js';

function resetWizardSessionState(wizard) {
  wizard.notice = null;
  wizard.primaryHarScript = null;
  wizard.primaryAnalysis = null;
  wizard.primaryRawHarObj = null;
  wizard.primaryEvents = [];
  wizard.primarySelectedEntryIds = new Set();
  wizard.previewEntryId = null;

  wizard.replayHarScript = null;
  wizard.replayAnalysis = null;
  wizard.replayRawHarText = null;
  wizard.replayRawHarObj = null;
  wizard.replaySelectedEntryIds = new Set();
  wizard.replayError = null;
  wizard.replayRunStarted = false;
  wizard.showReplayDiff = false;
  wizard.replayDiffViewMode = 'pairings';
  wizard.manualExtraction = null; // { value, consumerEntryId, consumerLocation, suggestion, loading, error }

  // Shared request filters applied to both HAR analyses
  wizard.filterHideStatic = true;
  wizard.filterHideScripts = true;
  wizard.filterHide304 = true;
  wizard.excludedDomains = new Set();
  wizard.harFilterSearch = '';
  wizard.harFilterCategory = 'all';

  wizard.isRunningReplay = false;
  wizard.isRevokingReplay = false;
  wizard.replayCancelRequested = false;
  wizard.replayRequestController = null;

  wizard.detectedCorrelations = [];
  wizard.manualCorrelations = [];
  wizard.approvedCorrelationIds = new Set();
  wizard.selectedCorrelationIds = new Set();
  wizard.rejectedCorrelationIds = new Set();
  wizard.correlationSelectionApplied = false;
  wizard.transpiledFlow = null;
  wizard.artifactStack = [];
  wizard.isAiCorrelationAnalysisRunning = false;
  wizard.aiCorrelationMessage = '';
  wizard.aiCorrelationResults = {};
  wizard.editingCorrelationId = null;
  wizard.dateFormatSelections = {};
  wizard.replayExecutionLog = [];
  wizard.replayActionFailures = [];
  wizard.replayApproval = null;
  wizard.flowCorrelationValidation = [];

  wizard.selectedOutputTypes = new Set(['k6_http']);
  wizard.outputNames = {};
  wizard.outputArtifacts = [];
  wizard.saveRecipe = false;
  wizard.saveReplayRecording = false;
  wizard.isSavingOutputs = false;
}

export class RecordingFlowWizard {
  constructor(options = {}) {
    this.onOpenFlowStudio = options.onOpenFlowStudio || null;
    this.onOpenCodeEditor = options.onOpenCodeEditor || null;
    this.onOpenHarStudio = options.onOpenHarStudio || null;
    this.onProjectUpdated = options.onProjectUpdated || null;

    this.container = null;
    this.project = null;
    this.currentStep = 1;

    // Step 1 live recording state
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

    // Monaco diff editor handles and replay config
    this.replayDiffEditor = null;
    this.replayDiffOriginalModel = null;
    this.replayDiffModifiedModel = null;
    this.eventActions = [];
    this.replayStepDelay = 0.8;

    // Persistent profile and catalog defaults
    this.correlationRuleCatalog = [];
    this.flowFileName = 'user_journey.flow.json';
    this.ollamaSettings = {};
    this.correlationLearningProfile = { version: 1, rules: {} };

    resetWizardSessionState(this);
  }

  /**
   * Resets wizard state, loads user/browser settings, and optionally preloads a primary HAR.
   */
  async open(project, container, initialHarScript = null) {
    this.project = project;
    if (container) this.container = container;
    this.disposeReplayDiffEditor();
    resetWizardSessionState(this);
    this.correlationRuleCatalog = getAllCorrelationRules();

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

  /**
   * Loads Ollama connection settings and correlation learning profile from local/user settings.
   */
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

  /**
   * Builds a stable feedback profile key for a correlation rule.
   */
  correlationFeedbackKey(correlation) {
    const field = correlation.locations?.[0]?.split(':')[0] || correlation.extractor_type || 'unknown';
    return `${correlation.vendor || 'rule'}:${field}:${correlation.extractor_type || 'unknown'}`;
  }

  /**
   * Computes a Laplace-smoothed acceptance weight used to sort detected correlations.
   */
  correlationFeedbackWeight(correlation) {
    const stats = this.correlationLearningProfile.rules[this.correlationFeedbackKey(correlation)] || {};
    const accepted = (stats.accepted || 0) + (stats.edited || 0);
    if (accepted + (stats.rejected || 0) < 3) return 0.5;
    return (accepted + 1) / (accepted + (stats.rejected || 0) + 2);
  }

  /**
   * Records a user accept/edit/reject decision into the persisted correlation learning profile.
   */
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

  /**
   * Registers custom non-default date formats in the backend TDM date-format catalog.
   */
  async registerDateWorkExcerpt(correlation) {
    const format = this.dateFormatSelections?.[correlation.id]
      || correlation.ai_suggestion?.date_format
      || correlation.date_format
      || 'iso';
    // Built-in presets are always present app-side; only register custom formats.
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
      // Work-excerpt registration is optional and must not block the decision.
    }
  }

  /**
   * Discovers installed Chromium recording browsers and resolves the preferred browser ID.
   */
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

  /**
   * Displays a wizard notice banner and triggers a re-render.
   */
  showNotice(text, type = 'success') {
    this.notice = { text, type };
    this.render();
  }

  /**
   * Renders the active wizard step template and rebinds events and Monaco diff editor.
   */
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

  /**
   * Binds shared stepper/navigation actions and delegates active-step listeners.
   */
  bindEvents() {
    if (!this.container) return;

    // Stepper navigation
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

  /**
   * Transitions to the requested wizard step after validating prerequisite step guards.
   */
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
}

Object.assign(
  RecordingFlowWizard.prototype,
  wizardHarPipelineMixin,
  wizardDiffExtractionMixin,
  wizardAiCorrelationMixin,
  wizardRecordingStepMixin,
  wizardReplayStepMixin,
  wizardOutputMixin
);
