/**
 * flow_studio_actions_mixin.js
 * Execution (1-VU debug run), LLM/AI node analysis, workspace persistence (save/save-as),
 * HAR recording import from project scripts, error toasts, and inline prompt dialog.
 */

import { harToFlowIR } from '@shared/flow/transpile/har_to_flow.js';
import { queryLlm } from '@shared/flow/correlate/llm_client.js';
import { executeFlowUpToNode, compareWithBaseline, analyzeDiffWithLLM } from '@shared/flow/runtime/flow_step_runner.js';
import { ensureLocalAgent } from '../../services/agent_client.js';
import { logService } from '../../services/log_service.js';

export const flowStudioActionsMixin = {
  /**
   * Executes the active phase up to the specified target node (or the entire phase when null)
   * in a 1-VU debug run via the local agent.
   */
  async runFlowUpTo(targetNodeId = null) {
    if (this.isFlowRunning) {
      window.app?.appHeader?.showMessage('Ein Flow-Lauf ist bereits aktiv.', 'info');
      return;
    }

    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    if (nodes.length === 0) {
      window.app?.appHeader?.showMessage('Keine Schritte in der aktuellen Phase vorhanden.', 'info');
      return;
    }

    const targetNode = targetNodeId ? this._findNodeByIdInAllSections(targetNodeId) : nodes[nodes.length - 1];
    const targetTitle = targetNodeId
      ? (targetNode?.name || targetNode?.type || targetNodeId)
      : `Gesamter Ablauf (${nodes.length} Schritte)`;
    const runId = `flow-${Date.now()}`;
    this.isFlowRunning = true;
    this.runningNodeId = null;

    window.app?.appHeader?.showMessage(`Führe Flow aus: "${targetTitle}" (1 VU Test)...`, 'info');
    logService.info(`Flow-Lauf gestartet: ${targetTitle}`, 'Flow Studio', {
      runId,
      phase: this.activePhaseTab,
      stepCount: targetNodeId ? nodes.findIndex(node => node.id === targetNodeId) + 1 : nodes.length
    }, false);
    window.openLogsPanel?.();
    this.render(this.container);

    try {
      const agent = await ensureLocalAgent();
      if (!agent.ok) {
        throw new Error(agent.needsManualStart
          ? 'Lokaler Agent ist nicht erreichbar. Bitte den Agenten starten.'
          : (agent.error || 'Lokaler Agent ist nicht erreichbar.'));
      }
      const res = await executeFlowUpToNode(
        this.flow,
        targetNodeId,
        this.activePhaseTab,
        {},
        (node, index, total, event = {}) => this._handleRunStepEvent(runId, node, index, total, event)
      );

      if (targetNode) {
        targetNode._activeInspectorTab = 'live';
        if (targetNode._baseExecution && targetNode._lastExecution) {
          targetNode._diffSummary = compareWithBaseline(targetNode._baseExecution, targetNode._lastExecution);
        }
      }

      const executedCount = res?.executedCount || 0;
      const allOk = res?.success;
      const lastExecution = targetNode?._lastExecution || res?.lastNode?._lastExecution;

      if (allOk) {
        logService.success(`Flow-Lauf abgeschlossen: ${executedCount} Schritte ausgeführt.`, 'Flow Studio', {
          runId, phase: this.activePhaseTab, durationMs: lastExecution?.durationMs ?? null
        }, false);
        window.app?.appHeader?.showMessage(
          `1-VU Test erfolgreich: ${executedCount} Schritte ausgeführt${lastExecution?.durationMs ? ` (letzter Schritt ${lastExecution.durationMs}ms)` : ''}.`,
          'success',
          3500
        );
      } else {
        logService.warn(`Flow-Lauf mit Fehlern beendet: ${executedCount} Schritte ausgeführt.`, 'Flow Studio', {
          runId, phase: this.activePhaseTab
        }, false);
        window.app?.appHeader?.showMessage(
          `1-VU Test mit Abweichung/Fehler: ${executedCount} Schritte ausgeführt. Siehe rot markierte Karte oder Tab "Live / Diff".`,
          'warning',
          4500
        );
      }

      this.render(this.container);
    } catch (err) {
      console.error('runFlowUpTo Fehler:', err);
      logService.error(`Flow-Lauf fehlgeschlagen: ${err.message}`, 'Flow Studio', {
        runId, phase: this.activePhaseTab, nodeId: this.runningNodeId
      }, false);
      window.app?.appHeader?.showMessage(`Fehler beim Debug-Lauf: ${err.message}`, 'error');
    } finally {
      this.isFlowRunning = false;
      this.runningNodeId = null;
      this.render(this.container);
    }
  },

  /**
   * Processes per-step status callbacks during a 1-VU flow execution and logs progress.
   */
  _handleRunStepEvent(runId, node, index, total, event) {
    if (event.status === 'running') {
      this.runningNodeId = node.id;
      logService.info(`Schritt ${index + 1}/${total} gestartet: ${node.name || node.type}`, 'Flow Studio', {
        runId,
        nodeId: node.id,
        nodeType: node.type,
        method: node.config?.method || null,
        url: node.config?.url || null
      }, false);
    } else if (event.status === 'completed') {
      this.runningNodeId = null;
      const execution = event.execution || node._lastExecution;
      const response = execution?.response || {};
      const succeeded = event.success !== false;
      const message = `Schritt ${index + 1}/${total} ${succeeded ? 'abgeschlossen' : 'fehlgeschlagen'}: ${node.name || node.type}`;
      const details = {
        runId,
        nodeId: node.id,
        nodeType: node.type,
        method: execution?.request?.method || node.config?.method || null,
        url: execution?.request?.url || node.config?.url || null,
        statusCode: response.status_code ?? null,
        statusText: response.status_text || null,
        durationMs: execution?.durationMs ?? null,
        error: response.error || null,
        responseBody: response.error ? response.body || null : null
      };
      if (succeeded) logService.success(message, 'Flow Studio', details, false);
      else logService.error(message, 'Flow Studio', details, false);
    } else {
      this.runningNodeId = null;
      logService.info(`Schritt ${index + 1}/${total} übersprungen: ${node.name || node.type}`, 'Flow Studio', {
        runId, nodeId: node.id, nodeType: node.type
      }, false);
    }
    this.render(this.container);
  },

  /**
   * Analyzes errors, response diffs, or static configuration of a node via Ollama LLM.
   */
  async analyzeNodeWithAI(nodeId) {
    const node = this._findNodeByIdInAllSections(nodeId);
    if (!node) return;

    this.openAiNodeId = nodeId;
    node._aiAnalyzing = true;
    this.render(this.container);
    window.app?.appHeader?.showMessage(`Analysiere "${node.name || node.type}" mit KI...`, 'info', 2500);

    if (!node._lastExecution) {
      try {
        await this.runFlowUpTo(nodeId);
      } catch (err) {
        console.warn('Auto-Run vor KI-Analyse:', err);
      }
    }

    try {
      let settings = {};
      try {
        const raw = localStorage.getItem('luprunner_settings');
        if (raw) settings = JSON.parse(raw);
      } catch (_) {}

      const ollamaConfig = {
        endpoint: settings.ollama_endpoint || 'http://localhost:11434',
        model: settings.ollama_model || 'qwen2.5-coder:7b'
      };

      const result = node._lastExecution
        ? await analyzeDiffWithLLM(node._baseExecution, node._lastExecution, node.name || node.type, ollamaConfig)
        : await this._analyzeNodeConfigWithLLM(node, ollamaConfig);

      node._aiAnalysis = result;
      node._aiAnalyzing = false;
      this.openAiNodeId = nodeId;
      this.hiddenAiAnalysisNodeIds.delete(nodeId);
      const persisted = await this._persistAiAnalysis(node);

      window.app?.appHeader?.showMessage(
        persisted
          ? `KI-Analyse abgeschlossen und im Flow gespeichert (${result.source}).`
          : `KI-Analyse abgeschlossen, aber nicht im Workspace gespeichert (${result.source}).`,
        persisted ? 'success' : 'warning',
        3500
      );
      this.render(this.container);
    } catch (err) {
      console.error('analyzeNodeWithAI Fehler:', err);
      node._aiAnalyzing = false;
      node._aiAnalysis = { success: false, explanation: `Analyse-Fehler: ${err.message}`, source: 'Fehler' };
      this.openAiNodeId = nodeId;
      const persisted = await this._persistAiAnalysis(node);
      this.render(this.container);
      const persistenceMessage = persisted ? '' : ' Die Ausgabe konnte außerdem nicht im Workspace gespeichert werden.';
      window.app?.appHeader?.showMessage(`KI-Analyse fehlgeschlagen: ${err.message}.${persistenceMessage}`, 'error', 4500);
    }
  },

  /**
   * Auto-saves the flow silently so the latest AI output is persisted with the script.
   */
  async _persistAiAnalysis(node) {
    const saved = await this.saveFlow(false, { autoSave: true, silent: true });
    const meta = { nodeId: node.id, flowName: this.flow.meta?.name };
    if (saved) {
      logService.success(`Letzte KI-Ausgabe für "${node.name || node.type}" im Flow gespeichert.`, 'Flow Studio', meta, false);
      return true;
    }
    logService.error(`KI-Ausgabe für "${node.name || node.type}" konnte nicht im Workspace gespeichert werden.`, 'Flow Studio', meta, false);
    return false;
  },

  /**
   * Performs static LLM analysis of a node's HTTP configuration when no live execution exists.
   */
  async _analyzeNodeConfigWithLLM(node, ollamaConfig) {
    const prompt = `Du bist ein erfahrener Experte für HTTP-Protokolle, Lasttests und Performance-Engineering.
Analysiere die Konfiguration dieses Lasttest-Knotens und gib prägnante Empfehlungen:

KNOTEN: ${node.name || node.type} (${node.type})
METHODE & URL: ${node.config?.method || 'GET'} ${node.config?.url || '(keine URL)'}
HEADERS: ${JSON.stringify(node.config?.headers || {})}
QUERY / PARAMS: ${JSON.stringify(node.config?.params || {})}
BODY: ${typeof node.config?.body === 'string' ? node.config.body.substring(0, 300) : JSON.stringify(node.config?.body || '')}

BITTE PRÜFE:
1. Fehlen wichtige Header (z. B. Content-Type, Accept, Authorization)?
2. Gibt es dynamische Werte (Session, CSRF, IDs) in der URL oder im Body, die korreliert werden sollten?
3. Welche automatischen Checks (Statuscode, Antwortdauer, Antwortinhalt) sind hier sinnvoll?

Antworte kurz, präzise und strukturiert in maximal 4 Sätzen auf Deutsch.`;

    try {
      const res = await queryLlm(prompt, ollamaConfig);
      return {
        success: true,
        explanation: res.text,
        analysis: res.text,
        source: `${res.providerLabel || 'LLM'} (${res.model || 'Standard'})`,
        model: res.model || '',
        diff: { hasBaseline: false }
      };
    } catch (err) {
      return {
        success: false,
        explanation: 'Statische Konfigurations-Prüfung:\n' +
          `• Methode & URL: ${node.config?.method || 'GET'} ${node.config?.url || 'Keine URL definiert'}\n` +
          `• Header: ${Object.keys(node.config?.headers || {}).length} Header definiert\n` +
          `• Hinweis: Führe den Schritt mit "Ausführen" aus, um Live-Serverantworten zu vergleichen. (Ollama: ${err.message})`,
        analysis: `Statische Analyse für ${node.name || node.type}`,
        source: 'Heuristische Konfigurationsanalyse',
        model: 'Heuristik',
        diff: { hasBaseline: false }
      };
    }
  },

  /**
   * Saves the active flow JSON to the workspace project (Save or Save As).
   */
  async saveFlow(saveAs = false, { autoSave = false, silent = false } = {}) {
    if (this.activeTab === 'ir' && this.container) {
      const irEditor = this.container.querySelector('#flow-ir-code-editor');
      if (irEditor && irEditor.value) {
        try {
          this.flow = JSON.parse(irEditor.value);
          this.irParseError = null;
        } catch (e) {
          this._showError(`Flow IR Code enthält Syntaxfehler: ${e.message}. Bitte korrigiere den JSON-Code vor dem Speichern.`);
          return false;
        }
      }
    }

    const project = this.project || window.app?.activeProject;
    if (!project) {
      if (!silent && window.app?.appHeader) {
        window.app.appHeader.showMessage('Bitte wähle zuerst ein aktives Projekt im Workspace aus.', 'warning');
      } else if (!silent) {
        this._showError('Kein aktives Projekt ausgewählt. Bitte wähle zuerst ein Projekt aus.');
      }
      return false;
    }

    const token = localStorage.getItem('luprunner_token');
    const defaultStem = this.flow?.meta?.name || 'user_flow';
    const defaultFileName = (this.activeScript?.name && !saveAs)
      ? this.activeScript.name
      : (defaultStem.toLowerCase().endsWith('.flow.json') ? defaultStem : `${defaultStem}.flow.json`);

    let targetName = this.activeScript?.name;
    if (saveAs || !this.activeScript) {
      if (autoSave && !saveAs) {
        targetName = defaultFileName;
      } else {
        const inputName = await this._inlinePrompt({
          message: 'Flow-Dateiname im Workspace speichern unter (.flow.json):',
          defaultValue: defaultFileName,
          placeholder: 'z. B. mein_flow.flow.json'
        });
        if (!inputName || !inputName.trim()) return false;
        targetName = inputName.trim();
        if (!targetName.toLowerCase().endsWith('.flow.json') && !targetName.toLowerCase().endsWith('.flow')) {
          targetName += '.flow.json';
        }
      }
    }

    this.flow.meta = this.flow.meta || {};
    this.flow.meta.name = targetName.replace(/\.flow(\.json)?$/i, '');
    this.flow.meta.updated = new Date().toISOString();
    const flowContent = JSON.stringify(this.flow, null, 2);

    try {
      const savedScript = await this._persistFlowScript(project, targetName, flowContent, saveAs, token);
      this.activeScript = savedScript;
      this.project = project;

      if (window.app?.tabBar) {
        const activeTab = window.app.tabBar.getActiveTab();
        if (activeTab && activeTab.type === 'flow_studio') {
          activeTab.name = targetName;
          activeTab.script = savedScript;
          window.app.tabBar.markDirty(activeTab.id, false);
          window.app.tabBar.render();
        }
      }

      if (!silent) {
        window.app?.appHeader?.showMessage(`Flow '${targetName}' erfolgreich im Workspace gesichert!`, 'success');
      }
      window.app?.sidebar?.loadProjects?.();
      this.render(this.container);
      return true;
    } catch (e) {
      console.error('saveFlow Fehler:', e);
      if (!silent) this._showError(`Fehler beim Speichern des Flows: ${e.message}`);
      return false;
    }
  },

  /**
   * Sends the PUT or POST request to persist a flow script into the workspace backend.
   */
  async _persistFlowScript(project, targetName, flowContent, saveAs, token) {
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
    const existing = (project.scripts || []).find(s => s.name.toLowerCase() === targetName.toLowerCase());

    let url;
    let method;
    let payload;
    let fallbackError;

    if (!saveAs && this.activeScript) {
      url = `/api/v1/projects/${project.id}/scripts/${this.activeScript.id}`;
      method = 'PUT';
      payload = { content: flowContent };
      fallbackError = 'Fehler beim Speichern des Flows.';
    } else if (existing) {
      url = `/api/v1/projects/${project.id}/scripts/${existing.id}`;
      method = 'PUT';
      payload = { content: flowContent };
      fallbackError = 'Fehler beim Überschreiben des Flows.';
    } else {
      url = `/api/v1/projects/${project.id}/scripts`;
      method = 'POST';
      payload = { name: targetName, content: flowContent, folder_id: null };
      fallbackError = 'Fehler beim Erstellen des Flows.';
    }

    const res = await fetch(url, { method, headers, body: JSON.stringify(payload) });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || fallbackError);
    }
    return res.json();
  },

  /**
   * Loads a HAR recording script from the current project and transpiles it into a Flow IR.
   */
  async loadRecordingToFlow(scriptId) {
    const project = this.project || window.app?.activeProject;
    if (!project) return;
    const script = (project.scripts || []).find(s => s.id === scriptId);
    if (!script) return;

    let rawHarContent = script.content || script.raw_har_content;
    if (!rawHarContent) {
      try {
        const token = localStorage.getItem('luprunner_token');
        const res = await fetch(`/api/v1/projects/${project.id}/scripts/${script.id}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (res.ok) {
          const fullScript = await res.json();
          rawHarContent = fullScript.content || fullScript.raw_har_content;
        }
      } catch (err) {
        console.warn('Fehler beim Laden des HAR-Inhalts:', err);
      }
    }

    if (!rawHarContent) {
      this._showError(`Konnte den Inhalt der HAR-Aufzeichnung "${script.name}" nicht laden.`);
      return;
    }

    try {
      const effectiveName = script.script_options_json?.display_name || script.display_name || script.name;
      this.flow = harToFlowIR(rawHarContent, { name: effectiveName.replace(/\.har$/i, '') });
      this.activeScript = null;
      this.activeTab = 'flow';
      this.selectedNodeIds.clear();
      this.selectedNodeId = null;
      this.importRecordingModalOpen = false;
      this.render(this.container);
      window.app?.appHeader?.showMessage(`Aufzeichnung "${effectiveName}" erfolgreich in Flow Studio importiert.`, 'success');
    } catch (err) {
      this._showError(`Fehler beim Konvertieren der HAR in Flow: ${err.message}`);
    }
  },

  /**
   * Displays an error toast via the app header (replaces blocked native window.alert in Electron).
   */
  _showError(message) {
    if (window.app?.appHeader) {
      window.app.appHeader.showMessage(message, 'error', 5000);
    } else {
      console.error('[flow_studio]', message);
    }
  },

  /**
   * Inline text input dialog replacing blocked native window.prompt in Electron.
   * Uses document.createElement to avoid inline HTML strings (AGENTS.md §1 & §4.9).
   * @returns {Promise<string|null>}
   */
  _inlinePrompt({ message, defaultValue = '', placeholder = '' }) {
    return new Promise((resolve) => {
      const host = this.container.querySelector('#flow-studio-root') || this.container;
      if (!host) { resolve(null); return; }

      const root = document.createElement('div');
      root.className = 'flow-inline-prompt';
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-label', message);

      const label = document.createElement('div');
      label.className = 'flow-inline-prompt-label';
      label.textContent = message;

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'flow-workbench-input flow-inline-prompt-input';
      input.placeholder = placeholder;
      input.value = defaultValue;

      root.appendChild(label);
      root.appendChild(input);
      host.appendChild(root);

      const finish = (committed) => {
        const val = input.value;
        root.remove();
        resolve(committed ? val : null);
      };

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      });
      input.addEventListener('blur', () => finish(false));

      setTimeout(() => { input.focus(); input.select(); }, 0);
    });
  }
};
