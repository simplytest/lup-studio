/**
 * wizard_ai_correlation_mixin.js
 * Ollama dual-HAR correlation analysis, human review decisions/edits,
 * and Flow IR extractor/placeholder injection for RecordingFlowWizard.
 */

import {
  analyzeDualHarCorrelationsWithOllama,
  validateDualHarExtractor
} from '@shared/flow/correlate/dual_har_llm_assistant.js';

export const wizardAiCorrelationMixin = {
  /**
   * Runs Ollama-assisted correlation analysis across verified dual-HAR candidates and date fields.
   */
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
  },

  /**
   * Applies an accept, edit, or reject decision to a dual-HAR correlation and records feedback.
   */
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
  },

  /**
   * Validates and persists a manually edited extractor definition for a correlation.
   */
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
  },

  /**
   * Recursively replaces exact recorded values with variable placeholders inside Flow node configs.
   */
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
  },

  /**
   * Injects approved correlation extractors and consumer placeholders into the transpiled Flow IR.
   */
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

      // Client-generated date field: substitute directly with dynamic now() expression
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
};
