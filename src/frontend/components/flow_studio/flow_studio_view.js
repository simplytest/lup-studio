/**
 * flow_studio_view.js
 * Slim main controller for Flow Studio (AGENTS.md §1, §4 & §9).
 * Holds core state initialization, lifecycle (open/render), and composes
 * focused ES-module mixins onto FlowStudioView.prototype.
 */

import { renderFlowStudioViewTemplate } from './flow_studio_view.template.js?v=20261127d';
import { pluginRegistry } from '@shared/flow/plugins/plugin_registry.js';
import { registerBuiltinPlugins } from '@shared/flow/plugins/index.js';
import { validateFlow } from '@shared/flow/ir/ir_validate.js';
import { compileFlowToK6 } from '@shared/flow/compile/k6_compiler.js';
import { compileFlowToJMeter } from '@shared/flow/compile/jmeter_compiler.js';

import { flowStudioCardsMixin } from './flow_studio_cards_mixin.js';
import { flowStudioDndMixin } from './flow_studio_dnd_mixin.js';
import { flowStudioDemoMixin } from './flow_studio_demo_mixin.js';
import { flowStudioCanvasMixin } from './flow_studio_canvas_mixin.js';
import { flowStudioCardsEventsMixin } from './flow_studio_cards_events_mixin.js';
import { flowStudioSatellitesMixin } from './flow_studio_satellites_mixin.js';
import { flowStudioToolbarMixin } from './flow_studio_toolbar_mixin.js';
import { flowStudioActionsMixin } from './flow_studio_actions_mixin.js';
import { flowStudioWorkbenchMixin } from './flow_studio_workbench_mixin.js';
import { flowStudioMenusMixin } from './flow_studio_menus_mixin.js';

export class FlowStudioView {
  constructor() {
    registerBuiltinPlugins();

    const savedLayout = this._loadLayoutSettings();
    this.paletteWidth = savedLayout.paletteWidth || 260;
    this.paletteCollapsed = Boolean(savedLayout.paletteCollapsed);
    this.activePhaseTab = savedLayout.activePhaseTab || 'action'; // 'action' | 'init' | 'finish'
    this.editorWidth = savedLayout.editorWidth || 380;
    this.editorHeight = savedLayout.editorHeight || null;
    this.canvasZoom = 1.0;

    this.activeTab = 'flow';
    this.selectedNodeId = null;
    this.selectedNodeIds = new Set();
    this.workbenchNodeId = null;
    this.runningNodeId = null;
    this.isFlowRunning = false;
    this.collapsedAiAnalysisNodeIds = new Set();
    this.hiddenAiAnalysisNodeIds = new Set();
    this.openNoteNodeId = null;
    this.editingNoteNodeId = null;
    this.openAiNodeId = null;
    this.paletteActiveGroupId = null;
    this.paletteFilterQuery = '';
    this.collapsedPaletteCategories = new Set();
    this.irParseError = null;

    // Autocorrelation & Ollama state
    this.autocorrelateOpen = false;
    this.isAnalyzingCorrelations = false;
    this.ollamaStatus = null;
    this.useOllama = true;
    this.detectedCorrelations = [];
    this.dualRunHar = null;
    this.correlationAppliedMessage = '';

    // Workspace & persistence state
    this.project = null;
    this.activeScript = null;
    this.importRecordingModalOpen = false;

    this.flow = this._createEmptyFlow();
    this.availableSlas = [];
    this.availableGoals = [];
    this.container = null;
  }

  /**
   * Returns all HAR recording scripts available in the active project.
   */
  _getProjectRecordings() {
    const scripts = this.project?.scripts || window.app?.activeProject?.scripts || [];
    return scripts.filter(s => (s.name || '').toLowerCase().endsWith('.har'));
  }

  /**
   * Creates a blank Flow IR document structure.
   */
  _createEmptyFlow(name = 'Untitled_Flow') {
    return {
      version: '1.0',
      meta: {
        name: name.replace(/\.flow(\.json)?$/i, ''),
        description: 'Visueller Lasttest-Flow',
        created: new Date().toISOString()
      },
      config: {
        baseUrl: 'https://example.com',
        iterations: 1,
        vus: 1,
        duration: '10s'
      },
      sections: {
        init: [],
        action: [],
        finish: []
      }
    };
  }

  /**
   * Opens a project/script/flowData payload in Flow Studio and triggers rendering.
   */
  open(project, script = null, container = null, flowData = null) {
    this.project = project || window.app?.activeProject;
    this.activeScript = script;
    this.runningNodeId = null;
    this.isFlowRunning = false;
    this.collapsedAiAnalysisNodeIds.clear();
    this.hiddenAiAnalysisNodeIds.clear();

    if (flowData) {
      this.flow = flowData;
    } else if (script?.content) {
      try {
        this.flow = JSON.parse(script.content);
      } catch (err) {
        console.warn('Konnte Skript-Inhalt nicht als Flow-JSON parsen:', err);
        this.flow = this._createEmptyFlow(script.name || 'Flow');
      }
    } else if (!this.flow) {
      this.flow = this._createEmptyFlow(script?.name || 'Untitled_Flow');
    }

    if (this.flow?.meta && script?.name) {
      this.flow.meta.name = script.name.replace(/\.flow(\.json)?$/i, '');
    }
    if (container) {
      this.container = container;
    }
    if (this.container) {
      this.render(this.container);
    }
  }

  /**
   * Renders the Flow Studio shell, compiles active preview tabs, and wires all interactive mixins.
   */
  render(container) {
    this.container = container;
    const categories = pluginRegistry.getPaletteCategories();
    const issues = validateFlow(this.flow);

    let k6PreviewCode = '';
    let jmeterPreviewCode = '';
    let irCodeText = '';

    if (this.activeTab === 'k6') {
      try {
        k6PreviewCode = compileFlowToK6(this.flow);
      } catch (err) {
        k6PreviewCode = `// Fehler bei der k6-Generierung:\n// ${err.message}`;
      }
    } else if (this.activeTab === 'jmeter') {
      try {
        jmeterPreviewCode = compileFlowToJMeter(this.flow);
      } catch (err) {
        jmeterPreviewCode = `<!-- Fehler bei der JMeter-Generierung:\n${err.message} -->`;
      }
    } else if (this.activeTab === 'ir') {
      try {
        irCodeText = JSON.stringify(this.flow, null, 2);
      } catch (err) {
        irCodeText = `// Fehler beim Serialisieren: ${err.message}`;
      }
    }

    this.container.innerHTML = renderFlowStudioViewTemplate({
      flowName: this.flow.meta?.name || 'Flow',
      activeScriptName: this.activeScript?.name || '',
      categories,
      activeTab: this.activeTab,
      k6PreviewCode,
      jmeterPreviewCode,
      irCodeText,
      irParseError: this.irParseError,
      issues,
      paletteCollapsed: this.paletteCollapsed,
      paletteActiveGroupId: this.paletteActiveGroupId,
      paletteFilterQuery: this.paletteFilterQuery,
      paletteWidth: this.paletteWidth,
      autocorrelateOpen: this.autocorrelateOpen,
      importRecordingModalOpen: this.importRecordingModalOpen,
      projectRecordings: this._getProjectRecordings(),
      workbenchNode: this.workbenchNodeId ? this._findNodeByIdInAllSections(this.workbenchNodeId) : null,
      aiAnalysisCollapsed: this.collapsedAiAnalysisNodeIds.has(this.workbenchNodeId),
      aiAnalysisHidden: this.hiddenAiAnalysisNodeIds.has(this.workbenchNodeId),
      flow: this.flow,
      activePhaseTab: this.activePhaseTab,
      autocorrelateState: {
        ollamaStatus: this.ollamaStatus,
        useOllama: this.useOllama,
        isAnalyzing: this.isAnalyzingCorrelations,
        correlations: this.detectedCorrelations,
        dualRunFileName: this.dualRunFileName,
        appliedMessage: this.correlationAppliedMessage
      },
      availableSlas: (this.availableSlas && this.availableSlas.length > 0)
        ? this.availableSlas
        : (window.app?.backlogView?.slas || []),
      availableGoals: (this.availableGoals && this.availableGoals.length > 0)
        ? this.availableGoals
        : (window.app?.backlogView?.criteriaList || [])
    });

    this._renderCanvasLanes();
    this._attachEvents();
    this._attachWorkbenchEvents();
    this._initSplitters();

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }
}

Object.assign(
  FlowStudioView.prototype,
  flowStudioCardsMixin,
  flowStudioDndMixin,
  flowStudioDemoMixin,
  flowStudioCanvasMixin,
  flowStudioCardsEventsMixin,
  flowStudioSatellitesMixin,
  flowStudioToolbarMixin,
  flowStudioActionsMixin,
  flowStudioWorkbenchMixin,
  flowStudioMenusMixin
);
