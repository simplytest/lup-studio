/**
 * wizard_replay_step_mixin.js
 * Replay origin approval guards, automated event-replay execution, and event bindings
 * for Step 2 (correlations), Step 3 (replay & diff), and Step 4 (outputs) in RecordingFlowWizard.
 */

import { getHarDisplayName } from './recording_flow_wizard.template.js?v=20261123a';
import { apiFetch } from '../../services/api_client.js';

export const wizardReplayStepMixin = {
  // Binds Step 3 controls for event replay, target origin approval, diff inspection, and AI feedback.
  bindStep3Events() {
    const onClick = (selector, handler) => this.container.querySelector(selector)?.addEventListener('click', handler);
    onClick('#btn-wiz-run-event-replay', () => this.runEventReplay());
    onClick('#btn-wiz-approve-replay', () => this.approveReplayTarget());
    onClick('#btn-wiz-revoke-replay', () => this.revokeReplayTarget());
    onClick('#btn-wiz-ai-correlate', () => this.runAiDualHarAnalysis());
    onClick('#btn-wiz-toggle-replay-diff', () => { this.showReplayDiff = !this.showReplayDiff; this.render(); });
    onClick('#btn-wiz-extract-selection', () => this.extractSelectionFromDiff());
    onClick('#btn-wiz-manual-ai', () => this.runManualExtractionAi());
    onClick('#btn-wiz-manual-commit', () => this.commitManualExtraction());
    onClick('#btn-wiz-manual-cancel', () => this.cancelManualExtraction());

    this.container.querySelectorAll('.wiz-replay-diff-mode').forEach(button => {
      button.addEventListener('click', () => {
        this.replayDiffViewMode = button.getAttribute('data-mode');
        this.render();
      });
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
  },

  // Resolves the initial URL targeted by the automated event replay.
  getReplayTargetUrl() {
    const firstNav = this.eventActions.find(action =>
      ['navigate', 'navigation'].includes((action.type || '').toLowerCase()) && action.url
    );
    return firstNav?.url || this.primaryHarScript?.script_options_json?.target_url || this.startUrl;
  },

  // Extracts the validated HTTP(S) origin of the replay target URL.
  getReplayTargetOrigin() {
    try {
      const url = new URL(this.getReplayTargetUrl());
      return ['http:', 'https:'].includes(url.protocol) ? url.origin : '';
    } catch (_) {
      return '';
    }
  },

  // Reads persisted replay target origin approvals from localStorage.
  readReplayApprovals() {
    try {
      const approvals = JSON.parse(localStorage.getItem('luprunner_replay_approvals_v1') || '{}');
      return approvals && typeof approvals === 'object' ? approvals : {};
    } catch (_) {
      return {};
    }
  },

  // Synchronizes replayTargetOrigin, replayApproval, and replayAllowedOrigins from storage.
  refreshReplayApprovalState() {
    this.replayTargetOrigin = this.getReplayTargetOrigin();
    const approval = this.readReplayApprovals()[this.replayTargetOrigin];
    this.replayApproval = approval?.targetOrigin === this.replayTargetOrigin ? approval : null;
    this.replayAllowedOrigins = this.replayApproval?.allowedOrigins || [];
  },

  // Returns whether the current replay target origin has an explicit approval record.
  isReplayTargetApproved() {
    this.refreshReplayApprovalState();
    return !!this.replayTargetOrigin &&
      Array.isArray(this.replayAllowedOrigins) &&
      this.replayAllowedOrigins.includes(this.replayTargetOrigin);
  },

  // Persists explicit user approval for the replay target origin and optional extra origins.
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
  },

  // Revokes local approval for the replay origin and cancels any in-flight backend replay.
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
  },

  // Executes the automated browser event replay, analyzes its HAR, and updates correlations.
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
  },

  // Binds Step 2 correlation catalog selection, manual rule creation, deletion, and approval.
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
  },

  // Binds Step 4 output selection toggles, filename inputs, recipe options, and generate action.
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
};
