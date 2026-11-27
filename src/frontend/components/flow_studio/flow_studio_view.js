/**
 * flow_studio_view.js
 * Schlanker Haupt-Controller für das Flow Studio (AGENTS.md Regel 1, 4 & 9).
 * Reiner Controller ohne Inline-HTML.
 * Modularisiert via Mixins (Cards, DnD, Demo).
 */

import { renderFlowStudioViewTemplate } from './flow_studio_view.template.js?v=20261127d';
import { renderFlowCanvasLanesTemplate, renderNodeContextMenuTemplate, renderQuickAddPickerTemplate, renderFlowIconTemplate } from './flow_canvas.template.js?v=20261127d';
import { pluginRegistry } from '@shared/flow/plugins/plugin_registry.js';
import { registerBuiltinPlugins } from '@shared/flow/plugins/index.js';
import { removeNode, findNodeById, insertNode, setFlowVariable, removeFlowVariable, getFlowVariables, setFlowBaseUrl, setFlowVariableMapping, removeFlowVariableMapping, getFlowVariableMappings, replaceValueInSubsequentNodes, undoNthReplacement, undoAllReplacementsForField } from '@shared/flow/ir/ir_model.js';
import { validateFlow } from '@shared/flow/ir/ir_validate.js';
import { compileFlowToK6 } from '@shared/flow/compile/k6_compiler.js';
import { compileFlowToJMeter } from '@shared/flow/compile/jmeter_compiler.js';
import { harToFlowIR } from '@shared/flow/transpile/har_to_flow.js';
import { checkLlmStatus, queryLlm } from '@shared/flow/correlate/llm_client.js';
import { detectFlowCorrelations, applyCorrelationsToFlow, diffDualRunHar } from '@shared/flow/correlate/autocorrelate_engine.js';
import { executeFlowUpToNode, compareWithBaseline, analyzeDiffWithLLM } from '@shared/flow/runtime/flow_step_runner.js';

import { ensureLocalAgent } from '../../services/agent_client.js';
import { logService } from '../../services/log_service.js';
import { bindRequestEditorColumn } from '../request_editor/request_editor.js';
import { draftFromNodeConfig, applyDraftToNodeConfig } from '../request_editor/request_editor.template.js';
import { flowStudioCardsMixin } from './flow_studio_cards_mixin.js';
import { flowStudioDndMixin } from './flow_studio_dnd_mixin.js';
import { flowStudioDemoMixin } from './flow_studio_demo_mixin.js';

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

    // Autokorrelation & Ollama State
    this.autocorrelateOpen = false;
    this.isAnalyzingCorrelations = false;
    this.ollamaStatus = null;
    this.useOllama = true;
    this.detectedCorrelations = [];
    this.dualRunHar = null;
    this.correlationAppliedMessage = '';

    // Workspace & Persistenz
    this.project = null;
    this.activeScript = null;
    this.importRecordingModalOpen = false;

    this.flow = this._createEmptyFlow();
    this.availableSlas = [];
    this.availableGoals = [];
    this.container = null;
  }

  _getProjectRecordings() {
    const scripts = this.project?.scripts || window.app?.activeProject?.scripts || [];
    return scripts.filter(s => (s.name || '').toLowerCase().endsWith('.har'));
  }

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
      availableSlas: (this.availableSlas && this.availableSlas.length > 0) ? this.availableSlas : (window.app?.backlogView?.slas || []),
      availableGoals: (this.availableGoals && this.availableGoals.length > 0) ? this.availableGoals : (window.app?.backlogView?.criteriaList || [])
    });

    this._renderCanvasLanes();
    this._attachEvents();
    this._attachWorkbenchEvents();
    this._initSplitters();

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  _renderCanvasLanes() {
    const lanesRoot = this.container.querySelector('#flow-canvas-lanes');
    if (!lanesRoot) return;

    lanesRoot.innerHTML = renderFlowCanvasLanesTemplate({
      flow: this.flow,
      selectedNodeId: this.selectedNodeId,
      selectedNodeIds: this.selectedNodeIds,
      openNoteNodeId: this.openNoteNodeId,
      editingNoteNodeId: this.editingNoteNodeId,
      openAiNodeId: this.openAiNodeId,
      runningNodeId: this.runningNodeId,
      activePhaseTab: this.activePhaseTab,
      testdataList: this.flow.testdata || [],
      editorWidth: this.editorWidth,
      editorHeight: this.editorHeight
    });

    // Aktionen auf leerem Canvas
    lanesRoot.querySelectorAll('[data-action="empty-load-recording"]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.importRecordingModalOpen = true;
        this.render(this.container);
      });
    });
    lanesRoot.querySelectorAll('[data-action="empty-start-recording"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.openRecorder) {
          window.openRecorder(this.project || window.app?.activeProject);
        }
      });
    });
    lanesRoot.querySelectorAll('[data-action="empty-upload-har"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const fileInput = this.container.querySelector('#flow-har-file-input');
        if (fileInput) {
          fileInput.value = '';
          fileInput.click();
        }
      });
    });



    // Aktiven Tab in Sichtfeld halten (verhindert Scrollbar-Rücksprung)
    lanesRoot.querySelectorAll('.insp-tab-bar').forEach(tabBar => {
      const activeBtn = tabBar.querySelector('[data-insp-tab].font-semibold');
      if (activeBtn) {
        activeBtn.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      }
    });

    const plane = lanesRoot.querySelector('#flow-canvas-plane');
    const nodes = this.flow.sections[this.activePhaseTab] || [];
    const nodeMap = new Map(nodes.map(n => [n.id, n]));

    const viewport = lanesRoot.querySelector('#flow-canvas-viewport') || plane;

    // Bereichsauswahl mit der Maus: Rahmen über Elemente ziehen -> Werden sofort zur Gruppe zusammengefasst!
    if (viewport) {
      viewport.addEventListener('mousedown', (e) => {
        // Nicht starten, wenn eine Karte, ein Wire/Mülleimer, ein Port, ein Button oder ein Formularfeld angeklickt wird
        if (e.target.closest('.postman-flow-card') || 
            e.target.closest('.flow-satellite-node') ||
            e.target.closest('.flow-wire-group') ||
            e.target.closest('[data-action="delete-wire"]') ||
            e.target.closest('[data-port-type]') || 
            e.target.closest('button') || 
            e.target.closest('input') || 
            e.target.closest('select') || 
            e.target.closest('.flow-visual-group-header') ||
            e.target.closest('#flow-node-context-menu') ||
            e.target.closest('#flow-quick-add-picker') ||
            e.target.closest('.flow-node-note-popover')) {
          return;
        }

        const startClientX = e.clientX;
        const startClientY = e.clientY;
        let isMarquee = false;
        let marqueeEl = null;
        const selectedNodeIdsSet = new Set();

        const onMouseMove = (ev) => {
          const dx = ev.clientX - startClientX;
          const dy = ev.clientY - startClientY;
          if (!isMarquee && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
            isMarquee = true;
            marqueeEl = document.createElement('div');
            marqueeEl.className = 'flow-selection-marquee';
            viewport.appendChild(marqueeEl);
          }

          if (isMarquee && marqueeEl) {
            const vpRect = viewport.getBoundingClientRect();
            const boxClientLeft = Math.min(startClientX, ev.clientX);
            const boxClientTop = Math.min(startClientY, ev.clientY);
            const boxClientRight = Math.max(startClientX, ev.clientX);
            const boxClientBottom = Math.max(startClientY, ev.clientY);

            marqueeEl.style.left = `${boxClientLeft - vpRect.left + viewport.scrollLeft}px`;
            marqueeEl.style.top = `${boxClientTop - vpRect.top + viewport.scrollTop}px`;
            marqueeEl.style.width = `${boxClientRight - boxClientLeft}px`;
            marqueeEl.style.height = `${boxClientBottom - boxClientTop}px`;

            selectedNodeIdsSet.clear();

            // Prüfe Schnittmenge mit allen Karten im Canvas
            viewport.querySelectorAll('.postman-flow-card').forEach(cardEl => {
              const cardId = cardEl.getAttribute('data-node-id');
              if (!cardId || cardId.startsWith('group_')) return;
              const cardRect = cardEl.getBoundingClientRect();

              const intersects = !(boxClientLeft > cardRect.right || 
                                   boxClientRight < cardRect.left || 
                                   boxClientTop > cardRect.bottom || 
                                   boxClientBottom < cardRect.top);

              cardEl.classList.toggle('is-in-selection', intersects);
              if (intersects) {
                selectedNodeIdsSet.add(cardId);
              }
            });
          }
        };

        const onMouseUp = (ev) => {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);

          if (marqueeEl) {
            marqueeEl.remove();
            marqueeEl = null;
          }

          viewport.querySelectorAll('.postman-flow-card.is-in-selection').forEach(c => {
            c.classList.remove('is-in-selection');
          });

          // Erst mit der Maus markieren: Gefundene Elemente zur Markierung hinzufügen
          if (isMarquee) {
            selectedNodeIdsSet.forEach(id => this.selectedNodeIds.add(id));
            this._renderCanvasLanes();
          } else {
            // Klick auf den leeren Canvas außerhalb eines Knotens:
            // 1. Alle Selektionen aufheben
            this.selectedNodeId = null;
            this.selectedNodeIds.clear();
            // 2. Offene Notiz & Inline-Editor schließen
            this.openNoteNodeId = null;
            this.editingNoteNodeId = null;
            // 3. Kontextmenü & Quick-Picker schließen
            this._closeNodeContextMenu();
            this._closeQuickAddPicker();
            // 4. Neu rendern -> entfernt is-selected, schließt Hover-Menüs
            this._renderCanvasLanes();
          }
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      });
    }

    // Gruppe zuordnen Button in der Leiste oben (nach Markierung)
    lanesRoot.querySelectorAll('[data-action="group-selected-nodes"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.selectedNodeIds || this.selectedNodeIds.size === 0) return;

        const targetSelect = lanesRoot.querySelector('[data-action="select-group-target"]');
        const targetGroupId = targetSelect ? targetSelect.value : '__new__';

        if (!this.flow.groups) this.flow.groups = [];

        let groupId = targetGroupId;
        if (targetGroupId === '__new__' || !this.flow.groups.find(g => g.id === targetGroupId)) {
          groupId = 'grp_' + Math.random().toString(36).substring(2, 6);
          const newGroup = {
            id: groupId,
            name: `Gruppe ${this.flow.groups.length + 1}`,
            section: this.activePhaseTab,
            collapsed: true // Direkt kompakt zum Aufklappen wie gewünscht
          };
          this.flow.groups.push(newGroup);
        }

        for (const nid of this.selectedNodeIds) {
          const n = this._findNodeInCurrentPhase(nid);
          if (n) {
            n.groupId = groupId;
          }
        }

        this.selectedNodeIds.clear();
        this.render(this.container);
        this._saveLayoutSettings();
      });
    });

    // Markierte Elemente aktivieren / deaktivieren (Bypass) Button
    lanesRoot.querySelectorAll('[data-action="toggle-disable-selected-nodes"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.selectedNodeIds || this.selectedNodeIds.size === 0) return;

        const currentNodes = this.flow.sections[this.activePhaseTab] || [];
        const selectedNodes = currentNodes.filter(n => this.selectedNodeIds.has(n.id));
        const anyActive = selectedNodes.some(n => !n.disabled);
        selectedNodes.forEach(n => {
          n.disabled = anyActive;
        });

        this.render(this.container);
      });
    });

    // Markierte Elemente löschen Button
    lanesRoot.querySelectorAll('[data-action="delete-selected-nodes"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.selectedNodeIds || this.selectedNodeIds.size === 0) return;

        for (const nid of this.selectedNodeIds) {
          this.flow = removeNode(this.flow, nid);
        }

        this.selectedNodeIds.clear();
        this.selectedNodeId = null;
        this.render(this.container);
        this._saveLayoutSettings();
      });
    });

    // Markierung aufheben Button
    lanesRoot.querySelectorAll('[data-action="clear-selection"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedNodeIds.clear();
        this.selectedNodeId = null;
        this._renderCanvasLanes();
      });
    });

    // Auto-Layout Button: Knoten im sichtbaren Bereich kompakt anordnen und Sequenz verbinden
    lanesRoot.querySelectorAll('[data-action="auto-layout-canvas"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.autoLayoutNodes();
      });
    });

    // Floating Nav Pill (unten links): Fit, Zoom In, Zoom Out, Tidy Up
    const navPill = lanesRoot.querySelector('#flow-canvas-bottom-nav');
    if (navPill) {
      navPill.querySelector('[data-action="canvas-zoom-fit"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this._fitCanvasView();
      });
      navPill.querySelector('[data-action="canvas-zoom-in"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this._zoomCanvas(0.15);
      });
      navPill.querySelector('[data-action="canvas-zoom-out"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this._zoomCanvas(-0.15);
      });
      navPill.querySelector('[data-action="canvas-tidy-up"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.autoLayoutNodes();
      });
    }

    // Zoom per Mausrad (Cmd / Ctrl + Scroll)
    const vp = lanesRoot.querySelector('#flow-canvas-viewport');
    if (vp) {
      vp.addEventListener('wheel', (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.08 : -0.08;
          this._zoomCanvas(delta);
        }
      }, { passive: false });
    }

    // Nach Render aktuellen Zoom wiederherstellen falls gesetzt
    if (this.canvasZoom && this.canvasZoom !== 1.0) {
      this._applyCanvasZoom(this.canvasZoom);
    }

    // n8n '+' Button: Quick-Picker für nächsten Schritt öffnen
    lanesRoot.querySelectorAll('[data-action="quick-add-step"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const srcNodeId = btn.getAttribute('data-node-id');
        const plane = lanesRoot.querySelector('#flow-canvas-plane');
        if (!plane) return;
        const btnRect = btn.getBoundingClientRect();
        const planeRect = plane.getBoundingClientRect();
        const zoom = this.canvasZoom || 1.0;
        const x = (btnRect.right - planeRect.left) / zoom + 8;
        const y = (btnRect.top - planeRect.top) / zoom - 6;
        this._openQuickAddPicker(srcNodeId, x, y);
      });
    });

    // Context-Menü Button (...) auf dem Knoten
    lanesRoot.querySelectorAll('[data-action="open-node-menu"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const nodeId = btn.getAttribute('data-node-id');
        const plane = lanesRoot.querySelector('#flow-canvas-plane');
        if (!plane) return;
        const card = btn.closest('.postman-flow-card') || btn.closest('.flow-satellite-node');
        const planeRect = plane.getBoundingClientRect();
        const zoom = this.canvasZoom || 1.0;

        let x, y;
        if (card) {
          const cardRect = card.getBoundingClientRect();
          // Angenehm nah (8px) rechts an der Kante des Knotens andocken
          x = (cardRect.right - planeRect.left) / zoom + 8;
          y = (cardRect.top - planeRect.top) / zoom - 4;
        } else {
          const btnRect = btn.getBoundingClientRect();
          x = (btnRect.right - planeRect.left) / zoom + 6;
          y = (btnRect.top - planeRect.top) / zoom - 4;
        }
        this._openNodeContextMenu(nodeId, x, y);
      });
    });

    // Rechtsklick (Contextmenu) auf alle Flow-Knoten
    lanesRoot.querySelectorAll('.postman-flow-card, .flow-satellite-node').forEach(card => {
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const nodeId = card.getAttribute('data-node-id');
        if (!nodeId || nodeId.startsWith('group_')) return;
        const plane = lanesRoot.querySelector('#flow-canvas-plane');
        if (!plane) return;
        const planeRect = plane.getBoundingClientRect();
        const zoom = this.canvasZoom || 1.0;
        const x = (e.clientX - planeRect.left) / zoom + 2;
        const y = (e.clientY - planeRect.top) / zoom + 2;
        this._openNodeContextMenu(nodeId, x, y);
      });
    });

    // AI Chat Button (✨) auf dem Knoten
    lanesRoot.querySelectorAll('[data-action="ai-chat-node"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nodeId = btn.getAttribute('data-node-id');
        if (typeof this.analyzeNodeWithAI === 'function') {
          this.analyzeNodeWithAI(nodeId);
        } else if (window.app?.appHeader) {
          window.app.appHeader.showMessage('KI-Analyse für diesen Schritt wird gestartet...', 'info', 2000);
        }
      });
    });

    // Notiz-Button (Sticky-Note) toggled kompaktes Notiz-Popover direkt am Knoten
    lanesRoot.querySelectorAll('[data-action="toggle-node-note"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nodeId = btn.getAttribute('data-node-id');
        this.openNoteNodeId = this.openNoteNodeId === nodeId ? null : nodeId;
        this.editingNoteNodeId = this.openNoteNodeId;
        this.render(this.container);
      });
    });

    lanesRoot.querySelectorAll('[data-action="close-node-note"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openNoteNodeId = null;
        this.editingNoteNodeId = null;
        this.render(this.container);
      });
    });

    lanesRoot.querySelectorAll('[data-action="edit-node-note-text"]').forEach(ta => {
      ta.addEventListener('click', (e) => e.stopPropagation());
      ta.addEventListener('mousedown', (e) => e.stopPropagation());
      ta.addEventListener('input', (e) => {
        const nodeId = ta.getAttribute('data-node-id');
        const n = this._findNodeByIdInAllSections(nodeId);
        if (n) {
          const val = e.target.value.trim();
          if (val) {
            n.note = val;
          } else {
            delete n.note;
          }
          this._saveLayoutSettings();
        }
      });
    });

    lanesRoot.querySelectorAll('[data-action="delete-node-note"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nodeId = btn.getAttribute('data-node-id');
        const n = this._findNodeByIdInAllSections(nodeId);
        if (n) {
          delete n.note;
          this.openNoteNodeId = null;
          this.editingNoteNodeId = null;
          this._saveLayoutSettings();
          this.render(this.container);
          if (window.app?.appHeader) {
            window.app.appHeader.showMessage('Notiz gelöscht.', 'info', 1800);
          }
        }
      });
    });

    lanesRoot.querySelectorAll('[data-action="close-node-ai"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openAiNodeId = null;
        this.render(this.container);
      });
    });

    // Klick außerhalb schließt Context-Menü, Quick-Picker, Notiz und KI-Popover
    if (!this._contextMenuCloseBound) {
      this._contextMenuCloseBound = true;
      document.addEventListener('click', (e) => {
        if (!e.target.closest('#flow-node-context-menu') && !e.target.closest('[data-action="open-node-menu"]')) {
          this._closeNodeContextMenu();
        }
        if (!e.target.closest('#flow-quick-add-picker') && !e.target.closest('[data-action="quick-add-step"]')) {
          this._closeQuickAddPicker();
        }
        if (!e.target.closest('.flow-node-note-popover') && !e.target.closest('[data-action="toggle-node-note"]')) {
          if (this.openNoteNodeId) {
            this.openNoteNodeId = null;
            this.editingNoteNodeId = null;
            this._renderCanvasLanes();
          }
        }
        if (!e.target.closest('.flow-node-ai-popover') && !e.target.closest('[data-action="ai-chat-node"]')) {
          if (this.openAiNodeId) {
            this.openAiNodeId = null;
            this._renderCanvasLanes();
          }
        }
      });
    }

    // 1. Postman Flow Cards: Klick, Toggle Expand, Löschen & Dragging
    lanesRoot.querySelectorAll('.postman-flow-card').forEach((card, idx) => {
      const nodeId = card.getAttribute('data-node-id');
      const isGroupProxy = card.classList.contains('flow-group-collapsed-card');

      if (isGroupProxy) {
        // Dragging für eingeklappte Gruppen-Proxy-Karte
        const groupId = card.getAttribute('data-group-id');
        const group = (this.flow.groups || []).find(g => g.id === groupId);
        const memberNodes = nodes.filter(n => n.groupId === groupId);
        const header = card.querySelector('.flow-card-header');

        if (header && group) {
          header.addEventListener('mousedown', (e) => {
            if (e.target.closest('[data-port-type]') || e.target.closest('[data-action]') || e.target.closest('button')) {
              return;
            }
            e.stopPropagation();
            this.selectedNodeId = nodeId;
            lanesRoot.querySelectorAll('.postman-flow-card').forEach(c => c.classList.remove('is-selected'));
            card.classList.add('is-selected');

            const startMouseX = e.clientX;
            const startMouseY = e.clientY;
            const initX = parseInt(card.style.left, 10) || 80;
            const initY = parseInt(card.style.top, 10) || 140;
            let finalX = initX;
            let finalY = initY;

            const onMouseMove = (ev) => {
              const dx = ev.clientX - startMouseX;
              const dy = ev.clientY - startMouseY;
              finalX = Math.max(20, Math.round((initX + dx) / 10) * 10);
              finalY = Math.max(20, Math.round((initY + dy) / 10) * 10);

              card.style.left = `${finalX}px`;
              card.style.top = `${finalY}px`;
              this._updateNodeWiresSvg(lanesRoot, `group_${groupId}`, finalX, finalY);
            };

            const onMouseUp = () => {
              window.removeEventListener('mousemove', onMouseMove);
              window.removeEventListener('mouseup', onMouseUp);
              const shiftX = finalX - initX;
              const shiftY = finalY - initY;
              group.position = { x: finalX, y: finalY };
              memberNodes.forEach(m => {
                const curX = m.position?.x ?? (80 + nodes.indexOf(m) * 360);
                const curY = m.position?.y ?? 140;
                m.position = { x: curX + shiftX, y: curY + shiftY };
              });
              this._saveLayoutSettings();
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
          });
        }
        return;
      }

      const node = this._findNodeInCurrentPhase(nodeId) || nodeMap.get(nodeId);
      if (!node) return;

      // Auf-/Zuklappen Button
      const toggleBtn = card.querySelector('[data-action="toggle-expand"]');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          node._expanded = !node._expanded;
          this.selectedNodeId = nodeId;
          this.render(this.container);
        });
      }

      // Schließen über Apple-Style Close Button im Popup-Editor
      const appleCloseBtns = card.querySelectorAll('[data-action="close-popup"]');
      appleCloseBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          node._expanded = false;
          this.render(this.container);
        });
      });

      // Widescreen Toggle über grünen Apple Dot
      const appleWideBtn = card.querySelector('[data-action="toggle-editor-widescreen"]');
      if (appleWideBtn) {
        appleWideBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const popup = card.querySelector('.flow-card-popup-editor');
          if (popup) {
            const isWide = popup.offsetWidth > 500;
            const newW = isWide ? 380 : 640;
            popup.style.width = `${newW}px`;
            this.editorWidth = newW;
            node._editorWidth = newW;
            this._saveLayoutSettings();
          }
        });
      }

      // n8n Node Workbench öffnen (Klick auf Icon oder Button)
      card.querySelectorAll('[data-action="open-workbench"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.workbenchNodeId = nodeId;
          this.render(this.container);
        });
      });

      // Satelliten ein-/ausklappen
      const toggleSatellitesBtn = card.querySelector('[data-action="toggle-satellites"]');
      if (toggleSatellitesBtn) {
        toggleSatellitesBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          node._showSatellites = !(node._showSatellites !== false);
          this.render(this.container);
        });
      }

      // Satelliten-Karten: Extraktor / Check löschen
      card.querySelectorAll('[data-action="remove-satellite-extractor"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(btn.getAttribute('data-idx'), 10);
          if (node.config?.extract) {
            node.config.extract.splice(idx, 1);
            this.render(this.container);
          }
        });
      });
      card.querySelectorAll('[data-action="remove-satellite-check"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(btn.getAttribute('data-idx'), 10);
          if (node.config?.checks) {
            node.config.checks.splice(idx, 1);
            this.render(this.container);
          }
        });
      });

      // Quick Delete Button auf der Karte
      const delBtn = card.querySelector('[data-action="delete-node"]');
      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.flow = removeNode(this.flow, nodeId);
          if (this.selectedNodeId === nodeId) this.selectedNodeId = null;
          this.render(this.container);
        });
      }

      // Quick Run (Ausführen bis hierhin) Button auf der Karte
      const runUpToBtn = card.querySelector('[data-action="run-up-to-node"]');
      if (runUpToBtn) {
        runUpToBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await this.runFlowUpTo(nodeId);
        });
      }

      // Quick Disable / Enable Toggle Button auf der Karte
      const toggleDisableBtn = card.querySelector('[data-action="toggle-disable-node"]');
      if (toggleDisableBtn) {
        toggleDisableBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          node.disabled = !node.disabled;
          this.render(this.container);
        });
      }

      // HTTP-Methode direkt auf der Karte ändern
      const cardMethodSel = card.querySelector('[data-action="change-card-method"]');
      if (cardMethodSel) {
        cardMethodSel.addEventListener('click', (e) => e.stopPropagation());
        cardMethodSel.addEventListener('mousedown', (e) => e.stopPropagation());
        cardMethodSel.addEventListener('change', (e) => {
          e.stopPropagation();
          if (!node.config) node.config = {};
          node.config.method = e.target.value;
          this.render(this.container);
        });
      }

      // Card / Header Dragging & Klick-Markierung auf dem 2D-Canvas
      const dragHandle = card.querySelector('.flow-card-header') || card;
      if (dragHandle && card.parentElement === plane) {
        dragHandle.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          this.workbenchNodeId = nodeId;
          this.render(this.container);
        });

        dragHandle.addEventListener('mousedown', (e) => {
          if (e.target.closest('[data-port-type]') || e.target.closest('[data-action]') || e.target.closest('input') || e.target.closest('select') || e.target.closest('button')) {
            return;
          }

          e.stopPropagation();
          const isMulti = e.shiftKey || e.metaKey || e.ctrlKey;

          const startMouseX = e.clientX;
          const startMouseY = e.clientY;
          const initX = node ? (node.position?.x ?? (parseInt(card.style.left, 10) || 60)) : (parseInt(card.style.left, 10) || 60);
          const initY = node ? (node.position?.y ?? (parseInt(card.style.top, 10) || 80)) : (parseInt(card.style.top, 10) || 80);
          let finalX = initX;
          let finalY = initY;
          let hasMoved = false;

          const onMouseMove = (ev) => {
            const dx = ev.clientX - startMouseX;
            const dy = ev.clientY - startMouseY;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
              hasMoved = true;
            }
            finalX = Math.max(20, Math.round((initX + dx) / 10) * 10);
            finalY = Math.max(20, Math.round((initY + dy) / 10) * 10);

            card.style.left = `${finalX}px`;
            card.style.top = `${finalY}px`;

            this._updateNodeWiresSvg(lanesRoot, nodeId, finalX, finalY);

            if (node?.groupId) {
              this._updateGroupFrameRealtime(lanesRoot, node.groupId, nodeId, finalX, finalY);
            }
          };

          const onMouseUp = () => {
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            if (hasMoved) {
              node.position = { x: finalX, y: finalY };
              if (node?.groupId) {
                this._syncGroupBounds(node.groupId);
              }
              this._saveLayoutSettings();
              this.render(this.container);
            } else {
              // Einfacher Klick auf eine Karte:
              if (isMulti) {
                if (this.selectedNodeIds.has(nodeId)) {
                  this.selectedNodeIds.delete(nodeId);
                } else {
                  this.selectedNodeIds.add(nodeId);
                }
              } else {
                // Normaler Klick ohne Shift/Cmd: Nur diesen Knoten markieren
                this.selectedNodeIds.clear();
                this.selectedNodeIds.add(nodeId);
              }
              this.selectedNodeId = nodeId;
              this._renderCanvasLanes();
            }
          };

          window.addEventListener('mousemove', onMouseMove);
          window.addEventListener('mouseup', onMouseUp);
        });
      }

      // Corner Resizer Handle für die Karte (Ecke unten rechts ziehen)
      const cardResizer = card.querySelector('.flow-card-corner-resizer');
      if (cardResizer) {
        cardResizer.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          e.preventDefault();
          const startMouseX = e.clientX;
          const startMouseY = e.clientY;
          const startW = card.offsetWidth;
          const startH = card.offsetHeight;
          const initX = node ? (node.position?.x ?? (80 + idx * 360)) : (parseInt(card.style.left, 10) || 80);
          const initY = node ? (node.position?.y ?? 140) : (parseInt(card.style.top, 10) || 140);

          let finalW = startW;
          let finalH = startH;

          const onMouseMove = (ev) => {
            ev.preventDefault();
            finalW = Math.max(160, Math.min(850, startW + (ev.clientX - startMouseX)));
            finalH = Math.max(34, Math.min(650, startH + (ev.clientY - startMouseY)));

            card.style.width = `${finalW}px`;
            card.setAttribute('data-card-width', finalW);

            if (isGroupProxy) {
              const grp = (this.flow.groups || []).find(g => g.id === cardResizer.getAttribute('data-group-id'));
              if (grp) grp.width = finalW;
              this._updateNodeWiresSvg(lanesRoot, nodeId, initX, initY);
            } else if (node) {
              node.width = finalW;
              if (node._expanded || finalH > 38) {
                card.style.height = `${finalH}px`;
                node.height = finalH;
              }
              this._updateNodeWiresSvg(lanesRoot, nodeId, initX, initY);
            }
          };

          const onMouseUp = () => {
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            this._saveLayoutSettings();
          };

          window.addEventListener('mousemove', onMouseMove);
          window.addEventListener('mouseup', onMouseUp);
        });
      }

      // Inline-Formular-Events falls Karte aufgeklappt ist
      if (node && node._expanded) {
        const popupEditor = card.querySelector('.flow-card-popup-editor');
        if (popupEditor) {
          popupEditor.addEventListener('mousedown', (e) => {
            e.stopPropagation();
          });
        }
        this._attachInlineCardEvents(card, node);
      }
    });

    // Corner Resizer für Gruppen-Hintergrundrahmen
    lanesRoot.querySelectorAll('.flow-group-corner-resizer').forEach(resizer => {
      resizer.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const gid = resizer.getAttribute('data-group-id');
        const group = (this.flow.groups || []).find(g => g.id === gid);
        const frame = resizer.closest('.flow-visual-group-frame');
        if (!group || !frame) return;

        const startX = e.clientX;
        const startY = e.clientY;
        const startW = frame.offsetWidth;
        const startH = frame.offsetHeight;

        const onMouseMove = (ev) => {
          ev.preventDefault();
          const newW = Math.max(180, startW + (ev.clientX - startX));
          const newH = Math.max(70, startH + (ev.clientY - startY));
          frame.style.width = `${newW}px`;
          frame.style.height = `${newH}px`;
          group.width = newW;
          group.height = newH;
        };

        const onMouseUp = () => {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
          this._saveLayoutSettings();
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      });
    });

    // Gruppen-Aktionen: Auf-/Zuklappen
    lanesRoot.querySelectorAll('[data-action="toggle-group-collapse"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const gid = btn.getAttribute('data-group-id');
        const grp = (this.flow.groups || []).find(g => g.id === gid);
        if (grp) {
          grp.collapsed = !grp.collapsed;
          if (grp.collapsed) {
            const memberNodes = (this.flow.sections[this.activePhaseTab] || []).filter(n => n.groupId === gid);
            if (memberNodes.length > 0) {
              const minX = Math.min(...memberNodes.map(n => n.position?.x ?? 80));
              const minY = Math.min(...memberNodes.map(n => n.position?.y ?? 140));
              grp.position = { x: minX, y: minY };
            }
          }
          this._saveLayoutSettings();
          this.render(this.container);
        }
      });
    });

    // Gruppen-Aktionen: Auflösen (Ungroup)
    lanesRoot.querySelectorAll('[data-action="ungroup-nodes"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const gid = btn.getAttribute('data-group-id');
        for (const n of nodes) {
          if (n.groupId === gid) {
            delete n.groupId;
          }
        }
        if (this.flow.groups) {
          this.flow.groups = this.flow.groups.filter(g => g.id !== gid);
        }
        this.render(this.container);
      });
    });

    // Gruppen-Aktionen: Umbenennen
    lanesRoot.querySelectorAll('[data-action="rename-group"]').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const gid = inp.getAttribute('data-group-id');
        const grp = (this.flow.groups || []).find(g => g.id === gid);
        if (grp) {
          grp.name = e.target.value;
        }
      });
    });

    // Dragging des hervorgehobenen Gruppenrahmens (verschiebt alle Mitgliedskarten synchron)
    lanesRoot.querySelectorAll('.flow-visual-group-header').forEach(header => {
      header.addEventListener('mousedown', (e) => {
        if (e.target.closest('[data-action]') || e.target.closest('input') || e.target.closest('button')) {
          return;
        }
        e.stopPropagation();
        const gid = header.getAttribute('data-group-id');
        const memberNodes = nodes.filter(n => n.groupId === gid);
        if (memberNodes.length === 0) return;

        const startX = e.clientX;
        const startY = e.clientY;
        const initialPositions = memberNodes.map(n => ({
          node: n,
          x: n.position?.x ?? (80 + nodes.indexOf(n) * 360),
          y: n.position?.y ?? 140
        }));

        const onMouseMove = (ev) => {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;

          initialPositions.forEach(item => {
            const nx = Math.max(20, Math.round((item.x + dx) / 10) * 10);
            const ny = Math.max(20, Math.round((item.y + dy) / 10) * 10);
            item.node.position = { x: nx, y: ny };
            const cardEl = lanesRoot.querySelector(`.postman-flow-card[data-node-id="${item.node.id}"]`);
            if (cardEl) {
              cardEl.style.left = `${nx}px`;
              cardEl.style.top = `${ny}px`;
            }
            this._updateNodeWiresSvg(lanesRoot, item.node.id, nx, ny);
          });

          // Bounding Box mitverschieben
          const minX = Math.min(...initialPositions.map(i => i.node.position.x)) - 16;
          const minY = Math.min(...initialPositions.map(i => i.node.position.y)) - 36;
          const frameEl = header.closest('.flow-visual-group-frame');
          if (frameEl) {
            frameEl.style.left = `${minX}px`;
            frameEl.style.top = `${minY}px`;
          }
        };

        const onMouseUp = () => {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
          this._saveLayoutSettings();
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      });
    });

    // 1b. Satelliten-Knoten (Tools: Extraktoren & Validatoren) Interaktionen
    this._attachSatelliteNodeInteractions(lanesRoot, plane, nodes, nodeMap);

    // 2. Wires Dragging & Löschen (via Mixin)
    this._attachCanvasWires(lanesRoot, plane, nodes, nodeMap);
    this._attachWireClickRemoval(lanesRoot, nodeMap);

    // 3. Drop aus Palette auf Canvas (via Mixin)
    this._attachCanvasDrop(plane);

    // 4. Phase Tab Klick (Run, Init, Finish)
    lanesRoot.querySelectorAll('[data-action="select-phase"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.activePhaseTab = btn.getAttribute('data-phase-id');
        this._saveLayoutSettings();
        this._renderCanvasLanes();
      });
    });

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  /**
   * Bindet Drag & Drop, Doppel-Klick und Command-Icons für kreisförmige Satelliten-Knoten (Tools)
   */
  _attachSatelliteNodeInteractions(lanesRoot, plane, nodes, nodeMap) {
    lanesRoot.querySelectorAll('.flow-satellite-node').forEach((satNode) => {
      const nodeId = satNode.getAttribute('data-node-id');
      const node = this._findNodeInCurrentPhase(nodeId) || nodeMap.get(nodeId);
      if (!node) return;

      // 1. Dragging auf dem 2D-Canvas
      satNode.addEventListener('mousedown', (e) => {
        if (e.target.closest('[data-port-type]') || e.target.closest('[data-action]') || e.target.closest('button')) {
          return;
        }

        e.stopPropagation();
        this.selectedNodeId = nodeId;
        lanesRoot.querySelectorAll('.postman-flow-card, .flow-satellite-node').forEach(c => c.classList.remove('is-selected'));
        satNode.classList.add('is-selected');

        const startMouseX = e.clientX;
        const startMouseY = e.clientY;
        const initX = parseInt(satNode.style.left, 10) || 80;
        const initY = parseInt(satNode.style.top, 10) || 140;
        let finalX = initX;
        let finalY = initY;
        let hasMoved = false;

        const onMouseMove = (ev) => {
          const dx = ev.clientX - startMouseX;
          const dy = ev.clientY - startMouseY;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
            hasMoved = true;
          }
          finalX = Math.max(20, Math.round((initX + dx) / 10) * 10);
          finalY = Math.max(20, Math.round((initY + dy) / 10) * 10);

          satNode.style.left = `${finalX}px`;
          satNode.style.top = `${finalY}px`;

          this._updateNodeWiresSvg(lanesRoot, nodeId, finalX, finalY);

          if (node?.groupId) {
            this._updateGroupFrameRealtime(lanesRoot, node.groupId, nodeId, finalX, finalY);
          }
        };

        const onMouseUp = () => {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
          if (hasMoved) {
            node.position = { x: finalX, y: finalY };
            if (node?.groupId) {
              this._syncGroupBounds(node.groupId);
            }
            this._saveLayoutSettings();
            this.render(this.container);
          } else {
            const isMulti = e.shiftKey || e.metaKey || e.ctrlKey;
            if (isMulti) {
              if (this.selectedNodeIds.has(nodeId)) {
                this.selectedNodeIds.delete(nodeId);
              } else {
                this.selectedNodeIds.add(nodeId);
              }
            } else {
              this.selectedNodeIds.clear();
              this.selectedNodeIds.add(nodeId);
            }
            this.selectedNodeId = nodeId;
            this._renderCanvasLanes();
          }
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      });

      // 2. Doppelklick: Workbench / Inspector öffnen
      satNode.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        this.workbenchNodeId = nodeId;
        this.render(this.container);
      });

      // 3. Command Icons
      satNode.querySelectorAll('[data-action="toggle-disable-node"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          node.disabled = !node.disabled;
          this.render(this.container);
        });
      });

      satNode.querySelectorAll('[data-action="delete-node"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.flow = removeNode(this.flow, nodeId);
          if (this.selectedNodeId === nodeId) this.selectedNodeId = null;
          this.selectedNodeIds.delete(nodeId);
          this.render(this.container);
        });
      });

      satNode.querySelectorAll('[data-action="open-workbench"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.workbenchNodeId = nodeId;
          this.render(this.container);
        });
      });
    });

    // ========================================================
    // Notiz-Karten (Sticky Notes): Dragging, Resize, Toggle, Edit
    // ========================================================
    lanesRoot.querySelectorAll('.flow-note-card').forEach(noteCard => {
      const nodeId = noteCard.getAttribute('data-node-id');
      const node = this._findNodeInCurrentPhase(nodeId);
      if (!node) return;

      // 1. Dragging über den Header
      const dragHandle = noteCard.querySelector('.flow-note-drag-handle');
      if (dragHandle) {
        dragHandle.addEventListener('mousedown', (e) => {
          if (e.target.closest('button') || e.target.closest('input') || e.target.closest('textarea')) return;
          e.stopPropagation();

          const startMouseX = e.clientX;
          const startMouseY = e.clientY;
          const initX = node.position?.x ?? (parseInt(noteCard.style.left, 10) || 80);
          const initY = node.position?.y ?? (parseInt(noteCard.style.top, 10) || 100);
          let finalX = initX;
          let finalY = initY;
          let hasMoved = false;

          const onMouseMove = (ev) => {
            const dx = ev.clientX - startMouseX;
            const dy = ev.clientY - startMouseY;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasMoved = true;
            finalX = Math.max(20, Math.round((initX + dx) / 10) * 10);
            finalY = Math.max(20, Math.round((initY + dy) / 10) * 10);
            noteCard.style.left = `${finalX}px`;
            noteCard.style.top = `${finalY}px`;
          };

          const onMouseUp = () => {
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            if (hasMoved) {
              node.position = { x: finalX, y: finalY };
              this._saveLayoutSettings();
            } else {
              this.selectedNodeId = nodeId;
              this._renderCanvasLanes();
            }
          };

          window.addEventListener('mousemove', onMouseMove);
          window.addEventListener('mouseup', onMouseUp);
        });
      }

      // 2. Corner Resizer für Notizkarte
      const resizer = noteCard.querySelector('.flow-card-corner-resizer');
      if (resizer) {
        resizer.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          e.preventDefault();
          const startMouseX = e.clientX;
          const startMouseY = e.clientY;
          const startW = noteCard.offsetWidth;
          const startH = noteCard.offsetHeight;

          const onMouseMove = (ev) => {
            ev.preventDefault();
            const finalW = Math.max(180, Math.min(800, startW + (ev.clientX - startMouseX)));
            const finalH = Math.max(90, Math.min(800, startH + (ev.clientY - startMouseY)));
            noteCard.style.width = `${finalW}px`;
            noteCard.style.height = `${finalH}px`;
            node.width = finalW;
            node.height = finalH;
          };

          const onMouseUp = () => {
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            this._saveLayoutSettings();
          };

          window.addEventListener('mousemove', onMouseMove);
          window.addEventListener('mouseup', onMouseUp);
        });
      }

      // 3. Auf-/Zuklappen Toggle
      noteCard.querySelectorAll('[data-action="toggle-collapse-note"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config) node.config = {};
          node.config.collapsed = !node.config.collapsed;
          this.render(this.container);
        });
      });

      // 4. Edit-Modus Toggle (Eye / Edit Icon)
      noteCard.querySelectorAll('[data-action="toggle-edit-note"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          node._editing = !node._editing;
          this.render(this.container);
        });
      });

      // 5. Doppelklick auf Markdown-Vorschau aktiviert direkt den Edit-Modus
      noteCard.querySelectorAll('[data-action="dblclick-edit-note"]').forEach(el => {
        el.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          node._editing = true;
          this.render(this.container);
        });
      });

      // 6. Inline-Titel-Eingabe
      noteCard.querySelectorAll('.flow-note-title-input').forEach(inp => {
        inp.addEventListener('input', () => {
          node.name = inp.value;
          if (!node.config) node.config = {};
          node.config.title = inp.value;
        });
        inp.addEventListener('blur', () => {
          this._saveLayoutSettings();
        });
      });

      // 7. Markdown-Textarea Auto-Save
      noteCard.querySelectorAll('.flow-note-textarea').forEach(ta => {
        ta.addEventListener('input', () => {
          if (!node.config) node.config = {};
          node.config.text = ta.value;
        });
        ta.addEventListener('blur', () => {
          this._saveLayoutSettings();
        });
      });

      // 8. Farb-Umschalter
      const noteColors = ['amber', 'sky', 'emerald', 'purple', 'rose'];
      noteCard.querySelectorAll('[data-action="cycle-note-color"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config) node.config = {};
          const currIdx = noteColors.indexOf(node.config.color || 'amber');
          node.config.color = noteColors[(currIdx + 1) % noteColors.length];
          this.render(this.container);
        });
      });

      // 9. Löschen
      noteCard.querySelectorAll('[data-action="delete-node"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.flow = removeNode(this.flow, nodeId);
          if (this.selectedNodeId === nodeId) this.selectedNodeId = null;
          this.selectedNodeIds.delete(nodeId);
          this.render(this.container);
        });
      });
    });
  }

  _attachEvents() {
    // 1. Tab Umschalter (Canvas Flow / Flow IR Code / k6 Vorschau / JMeter JMX)
    const btnFlow = this.container.querySelector('#btn-tab-flow');
    const btnIr = this.container.querySelector('#btn-tab-ir');
    const btnK6 = this.container.querySelector('#btn-tab-k6');
    const btnJmeter = this.container.querySelector('#btn-tab-jmeter');
    if (btnFlow) btnFlow.addEventListener('click', () => { this.activeTab = 'flow'; this.render(this.container); });
    if (btnIr) btnIr.addEventListener('click', () => { this.activeTab = 'ir'; this.render(this.container); });
    if (btnK6) btnK6.addEventListener('click', () => { this.activeTab = 'k6'; this.render(this.container); });
    if (btnJmeter) btnJmeter.addEventListener('click', () => { this.activeTab = 'jmeter'; this.render(this.container); });

    // 1b. Flow IR Code übernehmen & anwenden (Escape Hatch)
    const btnApplyIr = this.container.querySelector('#btn-apply-ir-code');
    const irEditor = this.container.querySelector('#flow-ir-code-editor');
    if (btnApplyIr && irEditor) {
      btnApplyIr.addEventListener('click', () => {
        try {
          const parsed = JSON.parse(irEditor.value);
          const validationIssues = validateFlow(parsed);
          const errors = validationIssues.filter(i => i.severity === 'error');
          if (errors.length > 0) {
            this.irParseError = `Validierungsfehler: ${errors[0].message}`;
            this.render(this.container);
            return;
          }
          this.flow = parsed;
          this.irParseError = null;
          this.render(this.container);
        } catch (err) {
          this.irParseError = `Syntaxfehler: ${err.message}`;
          this.render(this.container);
        }
      });
    }

    // 1c. HAR-Datei importieren (Öffnet Workspace-Auswahl oder Direkt-Upload)
    const btnImportHar = this.container.querySelector('#btn-flow-import-har');
    const harFileInput = this.container.querySelector('#flow-har-file-input');
    if (btnImportHar) {
      btnImportHar.addEventListener('click', () => {
        this.importRecordingModalOpen = true;
        this.render(this.container);
      });
    }

    // 1d. 1-VU Test Run (Gesamten Flow ausführen)
    const btnFlowRun = this.container.querySelector('#btn-flow-run');
    if (btnFlowRun) {
      btnFlowRun.addEventListener('click', async () => {
        await this.runFlowUpTo(null);
      });
    }

    if (harFileInput) {
      harFileInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            const transpiledFlow = harToFlowIR(ev.target.result, {
              name: file.name.replace(/\.har$/i, '')
            });
            this.flow = transpiledFlow;
            this.activeScript = null; // Neue, noch nicht gespeicherte Flow-Datei
            this.activeTab = 'flow';
            this.selectedNodeIds.clear();
            this.selectedNodeId = null;
            this.importRecordingModalOpen = false;
            this.render(this.container);
            if (window.app?.appHeader) {
              window.app.appHeader.showMessage(`Aufzeichnung "${file.name}" erfolgreich importiert.`, 'success');
            }
          } catch (err) {
            this._showError(`Fehler beim HAR-Import: ${err.message}`);
          }
        };
        reader.readAsText(file);
      });
    }

    // Modal Events für Import
    this.container.querySelector('#btn-close-import-modal')?.addEventListener('click', () => {
      this.importRecordingModalOpen = false;
      this.render(this.container);
    });
    this.container.querySelector('#btn-cancel-import-modal')?.addEventListener('click', () => {
      this.importRecordingModalOpen = false;
      this.render(this.container);
    });
    this.container.querySelector('#btn-modal-start-recording')?.addEventListener('click', () => {
      this.importRecordingModalOpen = false;
      this.render(this.container);
      if (window.openRecorder) {
        window.openRecorder(this.project || window.app?.activeProject);
      }
    });
    this.container.querySelector('#btn-modal-upload-har')?.addEventListener('click', () => {
      this.importRecordingModalOpen = false;
      this.render(this.container);
      if (harFileInput) {
        harFileInput.value = '';
        harFileInput.click();
      }
    });
    this.container.querySelectorAll('.btn-select-workspace-recording').forEach(btn => {
      btn.addEventListener('click', () => {
        const scriptId = btn.getAttribute('data-script-id');
        this.loadRecordingToFlow(scriptId);
      });
    });

    // 1e. Flow Speichern & Speichern unter
    const btnSave = this.container.querySelector('#btn-flow-save');
    const btnSaveAs = this.container.querySelector('#btn-flow-save-as');
    if (btnSave) btnSave.addEventListener('click', () => this.saveFlow(false));
    if (btnSaveAs) btnSaveAs.addEventListener('click', () => this.saveFlow(true));

    // Globaler Shortcut Cmd+S / Strg+S & Esc für Workbench
    if (this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    this._onKeyDown = (e) => {
      if (e.key === 'Escape' && this.workbenchNodeId) {
        this.workbenchNodeId = null;
        this.render(this.container);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        const root = document.getElementById('flow-studio-root');
        if (root && !root.closest('.hidden')) {
          e.preventDefault();
          e.stopPropagation();
          this.saveFlow(false);
        }
      }
    };
    window.addEventListener('keydown', this._onKeyDown);

    // 1d. Autokorrelation Drawer Actions
    const btnAutocorr = this.container.querySelector('#btn-flow-autocorrelate');
    if (btnAutocorr) {
      btnAutocorr.addEventListener('click', async () => {
        this.autocorrelateOpen = !this.autocorrelateOpen;
        if (this.autocorrelateOpen && !this.ollamaStatus) {
          this.ollamaStatus = await checkLlmStatus();
        }
        this.render(this.container);
      });
    }

    this.container.querySelector('#btn-close-autocorrelate')?.addEventListener('click', () => {
      this.autocorrelateOpen = false;
      this.render(this.container);
    });

    this.container.querySelector('#chk-use-ollama')?.addEventListener('change', (e) => {
      this.useOllama = e.target.checked;
    });

    // Dual-Run 2. HAR Upload
    const btnDualRun = this.container.querySelector('#btn-select-dual-run-har');
    const dualRunInput = this.container.querySelector('#dual-run-har-input');
    if (btnDualRun && dualRunInput) {
      btnDualRun.addEventListener('click', () => {
        dualRunInput.value = '';
        dualRunInput.click();
      });
      dualRunInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            this.dualRunHar = JSON.parse(ev.target.result);
            this.dualRunFileName = file.name;
            this.render(this.container);
          } catch (err) {
            this._showError(`Ungültige HAR-Datei: ${err.message}`);
          }
        };
        reader.readAsText(file);
      });
    }
    this.container.querySelector('#btn-clear-dual-run-har')?.addEventListener('click', () => {
      this.dualRunHar = null;
      this.dualRunFileName = '';
      this.render(this.container);
    });

    // Analyse starten
    this.container.querySelector('#btn-run-autocorrelate-analysis')?.addEventListener('click', async () => {
      this.isAnalyzingCorrelations = true;
      this.correlationAppliedMessage = '';
      this.render(this.container);

      try {
        let dualRunDiffs = null;
        if (this.dualRunHar) {
          const har1 = this.flow.meta?.source?.har || { log: { entries: (this.flow.sections.action || []).map(n => n.source || {}) } };
          dualRunDiffs = diffDualRunHar(har1, this.dualRunHar);
        }

        const corrs = await detectFlowCorrelations(this.flow, {
          useOllama: this.useOllama && this.ollamaStatus?.available,
          ollamaModel: this.ollamaStatus?.selectedModel,
          dualRunDiffs
        });

        this.detectedCorrelations = corrs;
      } catch (err) {
        this._showError(`Fehler bei der Autokorrelation: ${err.message}`);
      } finally {
        this.isAnalyzingCorrelations = false;
        this.render(this.container);
      }
    });

    // Checkbox für Korrelationselemente
    this.container.querySelectorAll('.corr-item-chk').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const corrId = chk.getAttribute('data-corr-id');
        const item = this.detectedCorrelations.find(c => c.id === corrId);
        if (item) {
          item.autoApply = e.target.checked;
        }
      });
    });

    // Korrelationen im Flow anwenden
    this.container.querySelector('#btn-apply-correlations-action')?.addEventListener('click', () => {
      this.flow = applyCorrelationsToFlow(this.flow, this.detectedCorrelations);
      const appliedCount = this.detectedCorrelations.filter(c => c.autoApply !== false).length;
      this.correlationAppliedMessage = `✨ ${appliedCount} Korrelationen erfolgreich auf den Flow angewendet! Variable Werte wurden parametrisiert.`;
      this.detectedCorrelations = [];
      this.render(this.container);
    });

    // 2. Palette ein-/ausklappen
    const btnTogglePalette = this.container.querySelector('#btn-toggle-palette');
    if (btnTogglePalette) {
      btnTogglePalette.addEventListener('click', () => {
        this.paletteCollapsed = !this.paletteCollapsed;
        this._saveLayoutSettings();
        this.render(this.container);
      });
    }

    // 3. Palette Gruppen-Navigation (Drill-Down & Zurück)
    this.container.querySelectorAll('[data-action="open-palette-group"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const catId = btn.getAttribute('data-cat-id');
        this.paletteActiveGroupId = catId;
        this.paletteFilterQuery = '';
        this.render(this.container);
      });
    });

    this.container.querySelectorAll('[data-action="palette-go-back"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.paletteActiveGroupId = null;
        this.paletteFilterQuery = '';
        this.render(this.container);
      });
    });

    // 4. Palette Suche & Live-Filterung
    const filterInput = this.container.querySelector('#inp-palette-filter');
    const clearFilterBtn = this.container.querySelector('#btn-clear-palette-filter');
    if (filterInput) {
      if (this.paletteFilterQuery) {
        filterInput.value = this.paletteFilterQuery;
        if (clearFilterBtn) clearFilterBtn.classList.remove('hidden');
      }
      filterInput.addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        this.paletteFilterQuery = q;
        if (clearFilterBtn) clearFilterBtn.classList.toggle('hidden', !q);

        const searchCont = this.container.querySelector('#flow-palette-search-container');
        const drillCont = this.container.querySelector('#flow-palette-drilldown-container');
        const groupsCont = this.container.querySelector('#flow-palette-groups-container');

        if (q) {
          if (searchCont) searchCont.classList.remove('hidden');
          if (drillCont) drillCont.classList.add('hidden');
          if (groupsCont) groupsCont.classList.add('hidden');

          let totalVisible = 0;
          if (searchCont) {
            searchCont.querySelectorAll('.flow-palette-node').forEach(node => {
              const title = node.getAttribute('data-item-title') || '';
              const desc = node.getAttribute('data-item-desc') || '';
              const match = title.includes(q) || desc.includes(q);
              node.classList.toggle('hidden', !match);
              if (match) totalVisible++;
            });
            const noRes = searchCont.querySelector('#flow-palette-no-results');
            if (noRes) noRes.classList.toggle('hidden', totalVisible > 0);
          }
        } else {
          if (searchCont) searchCont.classList.add('hidden');
          if (drillCont) drillCont.classList.remove('hidden');
          if (groupsCont) groupsCont.classList.remove('hidden');
        }
      });
    }

    if (clearFilterBtn) {
      clearFilterBtn.addEventListener('click', () => {
        if (filterInput) {
          filterInput.value = '';
          this.paletteFilterQuery = '';
          filterInput.dispatchEvent(new Event('input'));
          filterInput.focus();
        }
      });
    }

    // 5. Palette Drag & Drop: Drag von Palette starten mit echtem Drop-Symbol (Squircle)
    // NUR Leaf-Nodes (.flow-palette-node) sind draggable! Gruppen (.flow-palette-group-row) sind es NICHT!
    this.container.querySelectorAll('.flow-palette-node').forEach(pill => {
      pill.addEventListener('dragstart', (e) => {
        const type = pill.getAttribute('data-node-type');
        e.dataTransfer.setData('application/json', JSON.stringify({
          source: 'palette',
          type
        }));
        e.dataTransfer.effectAllowed = 'copy';

        // Custom Drop-Symbol (Squircle) als Drag-Ghost anzeigen!
        const ghost = this._createSquircleDragGhost(type);
        if (ghost) {
          document.body.appendChild(ghost);
          e.dataTransfer.setDragImage(ghost, 21, 21);
          const cleanGhost = () => {
            ghost.remove();
            window.removeEventListener('dragend', cleanGhost);
          };
          window.addEventListener('dragend', cleanGhost);
        }
      });
    });
  }

  /**
   * Erzeugt das exakte visuelle Drop-Symbol (42x42 Squircle mit Ports & Icon) als Drag-Ghost
   */
  _createSquircleDragGhost(type) {
    const plugin = pluginRegistry.get(type);
    const category = plugin?.category || 'request';
    const icon = plugin?.icon || 'box';
    const isStart = type === 'flow.start';
    const isStop = type === 'flow.stop';
    const isIf = type === 'flow.if';
    const isHttp = type.startsWith('http.');
    const isTool = type.startsWith('extractor.') || type.startsWith('check.') || category === 'tools';
    const isExtractor = type.startsWith('extractor.');
    const isCheck = type.startsWith('check.');
    const isTiming = type === 'timing.think';
    const isTransaction = type === 'flow.transaction';

    let roleBorder = '#3f3f46';
    let iconColor = '#94a3b8';
    if (isHttp) { roleBorder = '#818cf8'; iconColor = '#818cf8'; }
    else if (isIf) { roleBorder = '#f59e0b'; iconColor = '#f59e0b'; }
    else if (isStart) { roleBorder = '#10b981'; iconColor = '#10b981'; }
    else if (isStop) { roleBorder = '#94a3b8'; iconColor = '#dc2626'; }
    else if (isTiming) { roleBorder = '#06b6d4'; iconColor = '#06b6d4'; }
    else if (isTransaction) { roleBorder = '#a855f7'; iconColor = '#a855f7'; }
    else if (isExtractor) { roleBorder = '#2dd4bf'; iconColor = '#2dd4bf'; }
    else if (isCheck) { roleBorder = '#10b981'; iconColor = '#10b981'; }

    const isLight = document.documentElement.classList.contains('light');
    const bgColor = isLight ? '#ffffff' : '#222328';

    const ghost = document.createElement('div');
    ghost.className = 'flow-drag-ghost-squircle';
    ghost.style.position = 'fixed';
    ghost.style.top = '-1000px';
    ghost.style.left = '-1000px';
    ghost.style.width = '42px';
    ghost.style.height = '42px';
    ghost.style.borderRadius = '10px';
    ghost.style.backgroundColor = bgColor;
    ghost.style.border = `2px solid ${roleBorder}`;
    ghost.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.45)';
    ghost.style.display = 'flex';
    ghost.style.alignItems = 'center';
    ghost.style.justifyContent = 'center';
    ghost.style.color = iconColor;
    ghost.style.zIndex = '99999';
    ghost.style.pointerEvents = 'none';

    let portsHtml = '';
    if (!isStart && !isTool) {
      portsHtml += '<span style="position: absolute; left: -4px; top: 17px; width: 7px; height: 7px; border-radius: 50%; background: #27272a; border: 1.5px solid #71717a;"></span>';
    }
    if (!isStop && !isTool) {
      portsHtml += '<span style="position: absolute; right: -4px; top: 17px; width: 7px; height: 7px; border-radius: 50%; background: #27272a; border: 1.5px solid #71717a;"></span>';
    }
    if (isHttp) {
      portsHtml += '<span style="position: absolute; bottom: -4px; left: 17px; width: 7px; height: 7px; transform: rotate(45deg); background: #10b981; border: 1px solid #059669;"></span>';
    }
    if (isTool) {
      portsHtml += '<span style="position: absolute; top: -4px; left: 17px; width: 7px; height: 7px; transform: rotate(45deg); background: #10b981; border: 1px solid #059669;"></span>';
    }

    const iconHtml = renderFlowIconTemplate(icon, 'w-5 h-5');
    ghost.innerHTML = `
      ${portsHtml}
      <div style="width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
        ${iconHtml}
      </div>
    `;

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons({ root: ghost });
    }

    return ghost;
  }

  _findNodeByIdInAllSections(nodeId) {
    if (!nodeId || !this.flow) return null;
    const res = findNodeById(this.flow, nodeId);
    return res ? res.node : null;
  }

  _findNodeInCurrentPhase(nodeId) {
    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    for (const n of nodes) {
      if (n.id === nodeId) return n;
      if (n.slots) {
        for (const slotList of Object.values(n.slots)) {
          if (Array.isArray(slotList)) {
            const found = slotList.find(c => c.id === nodeId);
            if (found) return found;
          }
        }
      }
    }
    return null;
  }

  /**
   * Führt den Flow bis zum angegebenen Zielknoten (oder komplett bei null) in einem 1-VU Debug-Lauf aus
   */
  async runFlowUpTo(targetNodeId = null) {
    if (this.isFlowRunning) {
      if (window.app?.appHeader) {
        window.app.appHeader.showMessage('Ein Flow-Lauf ist bereits aktiv.', 'info');
      }
      return;
    }

    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    if (nodes.length === 0) {
      if (window.app?.appHeader) {
        window.app.appHeader.showMessage('Keine Schritte in der aktuellen Phase vorhanden.', 'info');
      }
      return;
    }

    const targetNode = targetNodeId ? this._findNodeByIdInAllSections(targetNodeId) : nodes[nodes.length - 1];
    const targetTitle = targetNodeId 
      ? (targetNode?.name || targetNode?.type || targetNodeId)
      : `Gesamter Ablauf (${nodes.length} Schritte)`;
    const runId = `flow-${Date.now()}`;
    this.isFlowRunning = true;
    this.runningNodeId = null;

    if (window.app?.appHeader) {
      window.app.appHeader.showMessage(`Führe Flow aus: "${targetTitle}" (1 VU Test)...`, 'info');
    }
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
      const vars = {};
      const res = await executeFlowUpToNode(
        this.flow,
        targetNodeId,
        this.activePhaseTab,
        vars,
        (node, index, total, event = {}) => {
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
              runId,
              nodeId: node.id,
              nodeType: node.type
            }, false);
          }
          this.render(this.container);
        }
      );

      // Falls Target-Knoten ausgeführt wurde, Tab auf 'live' setzen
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
          runId,
          phase: this.activePhaseTab,
          durationMs: lastExecution?.durationMs ?? null
        }, false);
      } else {
        logService.warn(`Flow-Lauf mit Fehlern beendet: ${executedCount} Schritte ausgeführt.`, 'Flow Studio', {
          runId,
          phase: this.activePhaseTab
        }, false);
      }

      if (window.app?.appHeader) {
        if (allOk) {
          window.app.appHeader.showMessage(
            `1-VU Test erfolgreich: ${executedCount} Schritte ausgeführt${lastExecution?.durationMs ? ` (letzter Schritt ${lastExecution.durationMs}ms)` : ''}.`,
            'success',
            3500
          );
        } else {
          window.app.appHeader.showMessage(
            `1-VU Test mit Abweichung/Fehler: ${executedCount} Schritte ausgeführt. Siehe rot markierte Karte oder Tab "Live / Diff".`,
            'warning',
            4500
          );
        }
      }

      this.render(this.container);
    } catch (err) {
      console.error('runFlowUpTo Fehler:', err);
      logService.error(`Flow-Lauf fehlgeschlagen: ${err.message}`, 'Flow Studio', {
        runId,
        phase: this.activePhaseTab,
        nodeId: this.runningNodeId
      }, false);
      if (window.app?.appHeader) {
        window.app.appHeader.showMessage(`Fehler beim Debug-Lauf: ${err.message}`, 'error');
      }
    } finally {
      this.isFlowRunning = false;
      this.runningNodeId = null;
      this.render(this.container);
    }
  }

  /**
   * Analysiert Fehler, Differenzen oder Konfiguration eines Knotens mittels Ollama KI
   */
  async analyzeNodeWithAI(nodeId) {
    const node = this._findNodeByIdInAllSections(nodeId);
    if (!node) return;

    // Sofort Popover öffnen und Lade-Spinner anzeigen!
    this.openAiNodeId = nodeId;
    node._aiAnalyzing = true;
    this.render(this.container);

    if (window.app?.appHeader) {
      window.app.appHeader.showMessage(`Analysiere "${node.name || node.type}" mit KI...`, 'info', 2500);
    }

    // Wenn der Knoten noch keine Live-Daten hat: Automatisch im Hintergrund ausführen
    if (!node._lastExecution) {
      try {
        await this.runFlowUpTo(nodeId);
      } catch (err) {
        console.warn('Auto-Run vor KI-Analyse:', err);
      }
    }

    try {
      // Ollama-Konfiguration aus Settings oder Default
      let settings = {};
      try {
        const raw = localStorage.getItem('luprunner_settings');
        if (raw) settings = JSON.parse(raw);
      } catch (e) {}

      const ollamaConfig = {
        endpoint: settings.ollama_endpoint || 'http://localhost:11434',
        model: settings.ollama_model || 'qwen2.5-coder:7b'
      };

      let result;
      if (node._lastExecution) {
        result = await analyzeDiffWithLLM(
          node._baseExecution,
          node._lastExecution,
          node.name || node.type,
          ollamaConfig
        );
      } else {
        // Falls der Schritt nicht live ausgeführt werden konnte: Statische Konfigurations-Prüfung via Ollama
        result = await this._analyzeNodeConfigWithLLM(node, ollamaConfig);
      }

      node._aiAnalysis = result;
      node._aiAnalyzing = false;
      this.openAiNodeId = nodeId;
      this.hiddenAiAnalysisNodeIds.delete(nodeId);
      const persisted = await this._persistAiAnalysis(node);

      if (window.app?.appHeader) {
        window.app.appHeader.showMessage(
          persisted
            ? `KI-Analyse abgeschlossen und im Flow gespeichert (${result.source}).`
            : `KI-Analyse abgeschlossen, aber nicht im Workspace gespeichert (${result.source}).`,
          persisted ? 'success' : 'warning',
          3500
        );
      }

      this.render(this.container);
    } catch (err) {
      console.error('analyzeNodeWithAI Fehler:', err);
      node._aiAnalyzing = false;
      node._aiAnalysis = {
        success: false,
        explanation: `Analyse-Fehler: ${err.message}`,
        source: 'Fehler'
      };
      this.openAiNodeId = nodeId;
      const persisted = await this._persistAiAnalysis(node);
      this.render(this.container);
      if (window.app?.appHeader) {
        const persistenceMessage = persisted ? '' : ' Die Ausgabe konnte außerdem nicht im Workspace gespeichert werden.';
        window.app.appHeader.showMessage(`KI-Analyse fehlgeschlagen: ${err.message}.${persistenceMessage}`, 'error', 4500);
      }
    }
  }

  async _persistAiAnalysis(node) {
    const saved = await this.saveFlow(false, { autoSave: true, silent: true });
    if (saved) {
      logService.success(`Letzte KI-Ausgabe für "${node.name || node.type}" im Flow gespeichert.`, 'Flow Studio', {
        nodeId: node.id,
        flowName: this.flow.meta?.name
      }, false);
      return true;
    }

    logService.error(`KI-Ausgabe für "${node.name || node.type}" konnte nicht im Workspace gespeichert werden.`, 'Flow Studio', {
      nodeId: node.id,
      flowName: this.flow.meta?.name
    }, false);
    return false;
  }

  /**
   * Statische Analyse der Knoten-Konfiguration via Ollama LLM (wenn keine Live-Daten vorliegen)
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
        explanation: `Statische Konfigurations-Prüfung:\n` +
          `• Methode & URL: ${node.config?.method || 'GET'} ${node.config?.url || 'Keine URL definiert'}\n` +
          `• Header: ${Object.keys(node.config?.headers || {}).length} Header definiert\n` +
          `• Hinweis: Führe den Schritt mit "Ausführen" aus, um Live-Serverantworten zu vergleichen. (Ollama: ${err.message})`,
        analysis: `Statische Analyse für ${node.name || node.type}`,
        source: 'Heuristische Konfigurationsanalyse',
        model: 'Heuristik',
        diff: { hasBaseline: false }
      };
    }
  }

  async saveFlow(saveAs = false, { autoSave = false, silent = false } = {}) {
    // Falls der IR-Code-Tab aktiv ist, ungesicherte Änderungen im Textbereich prüfen & übernehmen
    if (this.activeTab === 'ir' && this.container) {
      const irEditor = this.container.querySelector('#flow-ir-code-editor');
      if (irEditor && irEditor.value) {
        try {
          const parsed = JSON.parse(irEditor.value);
          this.flow = parsed;
          this.irParseError = null;
        } catch (e) {
          this._showError(`Flow IR Code enthält Syntaxfehler: ${e.message}. Bitte korrigiere den JSON-Code vor dem Speichern.`);
          return;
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

    // Flow-Metadaten synchronisieren
    this.flow.meta = this.flow.meta || {};
    this.flow.meta.name = targetName.replace(/\.flow(\.json)?$/i, '');
    this.flow.meta.updated = new Date().toISOString();

    const flowContent = JSON.stringify(this.flow, null, 2);

    try {
      let savedScript = null;
      const existing = (project.scripts || []).find(s => s.name.toLowerCase() === targetName.toLowerCase());

      if (!saveAs && this.activeScript) {
        const res = await fetch(`/api/v1/projects/${project.id}/scripts/${this.activeScript.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify({ content: flowContent })
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || 'Fehler beim Speichern des Flows.');
        }
        savedScript = await res.json();
      } else if (existing) {
        const res = await fetch(`/api/v1/projects/${project.id}/scripts/${existing.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify({ content: flowContent })
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || 'Fehler beim Überschreiben des Flows.');
        }
        savedScript = await res.json();
      } else {
        const res = await fetch(`/api/v1/projects/${project.id}/scripts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            name: targetName,
            content: flowContent,
            folder_id: null
          })
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || 'Fehler beim Erstellen des Flows.');
        }
        savedScript = await res.json();
      }

      this.activeScript = savedScript;
      this.project = project;

      // Tab aktualisieren
      if (window.app?.tabBar) {
        const activeTab = window.app.tabBar.getActiveTab();
        if (activeTab && activeTab.type === 'flow_studio') {
          activeTab.name = targetName;
          activeTab.script = savedScript;
          window.app.tabBar.markDirty(activeTab.id, false);
          window.app.tabBar.render();
        }
      }

      if (!silent && window.app?.appHeader) {
        window.app.appHeader.showMessage(`Flow '${targetName}' erfolgreich im Workspace gesichert!`, 'success');
      }

      // Projektbaum aktualisieren
      if (window.app?.sidebar?.loadProjects) {
        window.app.sidebar.loadProjects();
      }

      this.render(this.container);
      return true;
    } catch (e) {
      console.error('saveFlow Fehler:', e);
      if (!silent) this._showError(`Fehler beim Speichern des Flows: ${e.message}`);
      return false;
    }
  }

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
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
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
      const transpiledFlow = harToFlowIR(rawHarContent, {
        name: effectiveName.replace(/\.har$/i, '')
      });
      this.flow = transpiledFlow;
      this.activeScript = null; // Neuer Flow, noch nicht als .flow.json gespeichert
      this.activeTab = 'flow';
      this.selectedNodeIds.clear();
      this.selectedNodeId = null;
      this.importRecordingModalOpen = false;
      this.render(this.container);

      if (window.app?.appHeader) {
        window.app.appHeader.showMessage(`Aufzeichnung "${effectiveName}" erfolgreich in Flow Studio importiert.`, 'success');
      }
    } catch (err) {
      this._showError(`Fehler beim Konvertieren der HAR in Flow: ${err.message}`);
    }
  }

  /**
   * Ordnet alle Knoten der aktiven Phase in einem kompakten, mehrzeiligen Raster an
   * und stellt sicher, dass die Sequenz lückenlos verbunden ist.
   */
  autoLayoutNodes(itemsPerRow) {
    if (!this.flow || !this.flow.sections) return;
    const nodes = this.flow.sections[this.activePhaseTab] || [];
    if (nodes.length === 0) return;

    // Dynamische Spaltenanzahl basierend auf der tatsächlichen Viewport-Breite (oder default 6)
    if (!itemsPerRow) {
      const vpWidth = this.container.querySelector('#flow-canvas-viewport')?.clientWidth || 1150;
      itemsPerRow = Math.max(4, Math.min(8, Math.floor((vpWidth - 60) / 160)));
    }

    const startX = 60;
    const startY = 80;
    const colSpacing = 160;
    const rowSpacing = 110;

    // 1. Positionen im kompakten Raster vergeben
    nodes.forEach((node, idx) => {
      const col = idx % itemsPerRow;
      const row = Math.floor(idx / itemsPerRow);
      node.position = {
        x: startX + col * colSpacing,
        y: startY + row * rowSpacing
      };
      node.width = 42;
      node.height = 42;
    });

    // 2. Lückenlose sequentielle Verdrahtung wiederherstellen (falls Wires fehlen oder getrennt sind)
    for (let i = 0; i < nodes.length - 1; i++) {
      if (!Array.isArray(nodes[i].wires) || nodes[i].wires.length === 0) {
        nodes[i].wires = [[]];
      }
      const nextId = nodes[i + 1].id;
      // Bei normalen Knoten (nicht flow.if Verzweigungen) sicherstellen, dass Port 0 zum nächsten Knoten führt
      if (nodes[i].type !== 'flow.if') {
        if (!nodes[i].wires[0] || nodes[i].wires[0].length === 0) {
          nodes[i].wires[0] = [nextId];
        }
      }
    }

    // 3. Visuelle Gruppenrahmen automatisch um ihre enthaltenen Knoten anpassen
    if (Array.isArray(this.flow.groups)) {
      this.flow.groups.forEach(g => {
        if ((g.section || 'action') !== this.activePhaseTab) return;
        const memberNodes = nodes.filter(n => n.groupId === g.id);
        if (memberNodes.length > 0) {
          const minX = Math.min(...memberNodes.map(n => n.position.x));
          const maxX = Math.max(...memberNodes.map(n => n.position.x + 42));
          const minY = Math.min(...memberNodes.map(n => n.position.y));
          const maxY = Math.max(...memberNodes.map(n => n.position.y + 75));
          g.position = { x: Math.max(20, minX - 16), y: Math.max(40, minY - 36) };
          g.width = Math.max(140, maxX - minX + 32);
          g.height = Math.max(80, maxY - minY + 48);
        }
      });
    }

    this._saveLayoutSettings();
    this.render(this.container);

    if (window.app?.appHeader) {
      window.app.appHeader.showMessage(`Knoten im kompakten Raster (${itemsPerRow} Spalten) angeordnet und verbunden.`, 'success', 2500);
    }
  }

  /**
   * Passt die Bounding Box des optischen Gruppenrahmens in Echtzeit an, wenn ein Mitgliedsknoten verschoben wird.
   */
  _updateGroupFrameRealtime(lanesRoot, groupId, movedNodeId, movedX, movedY) {
    if (!groupId) return;
    const frameEl = lanesRoot.querySelector(`.flow-visual-group-frame[data-group-id="${groupId}"]`);
    if (!frameEl) return;

    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    const memberNodes = nodes.filter(n => n.groupId === groupId);
    if (memberNodes.length === 0) return;

    const minX = Math.min(...memberNodes.map(n => (n.id === movedNodeId ? movedX : (n.position?.x ?? 80)))) - 24;
    const minY = Math.min(...memberNodes.map(n => (n.id === movedNodeId ? movedY : (n.position?.y ?? 140)))) - 38;
    const maxX = Math.max(...memberNodes.map(n => (n.id === movedNodeId ? movedX : (n.position?.x ?? 80)) + (n.width || 42) + 30)) + 24;
    const maxY = Math.max(...memberNodes.map(n => (n.id === movedNodeId ? movedY : (n.position?.y ?? 140)) + (n.height || 42) + 40)) + 24;
    const frameW = Math.max(maxX - minX, 220);
    const frameH = Math.max(maxY - minY, 90);

    frameEl.style.left = `${minX}px`;
    frameEl.style.top = `${minY}px`;
    frameEl.style.width = `${frameW}px`;
    frameEl.style.height = `${frameH}px`;
  }

  /**
   * Berechnet die gespeicherten Positions- und Abmessungswerte einer Gruppe final neu.
   */
  _syncGroupBounds(groupId) {
    if (!groupId || !Array.isArray(this.flow?.groups)) return;
    const grp = this.flow.groups.find(g => g.id === groupId);
    if (!grp) return;

    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    const memberNodes = nodes.filter(n => n.groupId === groupId);
    if (memberNodes.length === 0) return;

    const minX = Math.min(...memberNodes.map(n => n.position?.x ?? 80)) - 24;
    const minY = Math.min(...memberNodes.map(n => n.position?.y ?? 140)) - 38;
    const maxX = Math.max(...memberNodes.map(n => (n.position?.x ?? 80) + (n.width || 42) + 30)) + 24;
    const maxY = Math.max(...memberNodes.map(n => (n.position?.y ?? 140) + (n.height || 42) + 40)) + 24;

    grp.position = { x: minX, y: minY };
    grp.width = Math.max(maxX - minX, 220);
    grp.height = Math.max(maxY - minY, 90);
  }

  /**
   * Zeigt eine Fehlermeldung als Toast an (Ersatz für window.alert, das in Electron blockiert/nativ ist).
   */
  _showError(message) {
    if (window.app?.appHeader) {
      window.app.appHeader.showMessage(message, 'error', 5000);
    } else {
      console.error('[flow_studio]', message);
    }
  }

  /**
   * Inline-Eingabedialog als Ersatz für window.prompt (in Electron mit contextIsolation blockiert).
   * Regelkonform: keine Browser-Popups, Inline-Editor (§4.9). Nutzt createElement statt Template-Strings.
   * @returns {Promise<string|null>} Eingegebener Wert oder null bei Abbruch.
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

  /**
   * Bindet alle Event-Listener der n8n-inspirierten 3-Spalten Workbench
   */
  _attachWorkbenchEvents() {
    const wb = this.container.querySelector('#flow-node-workbench');
    if (!wb) return;

    const nodeId = wb.getAttribute('data-node-id');
    const node = this._findNodeByIdInAllSections(nodeId);
    if (!node) return;
    if (!node.config) node.config = {};

    // Nicht-HTTP spezifische Formular-Events (Pause, Transaktion, Bedingung, Testdaten)
    if (typeof this._attachInspectorCardEvents === 'function') {
      this._attachInspectorCardEvents(wb, node);
    }

    // Schließen
    wb.querySelectorAll('[data-action="close-workbench"]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.workbenchNodeId = null;
        this.render(this.container);
      });
    });

    wb.querySelector('[data-action="toggle-ai-analysis"]')?.addEventListener('click', () => {
      if (this.collapsedAiAnalysisNodeIds.has(nodeId)) {
        this.collapsedAiAnalysisNodeIds.delete(nodeId);
      } else {
        this.collapsedAiAnalysisNodeIds.add(nodeId);
      }
      this.render(this.container);
    });
    wb.querySelector('[data-action="hide-ai-analysis"]')?.addEventListener('click', () => {
      this.hiddenAiAnalysisNodeIds.add(nodeId);
      this.render(this.container);
    });
    wb.querySelector('[data-action="show-ai-analysis"]')?.addEventListener('click', () => {
      this.hiddenAiAnalysisNodeIds.delete(nodeId);
      this.collapsedAiAnalysisNodeIds.delete(nodeId);
      this.render(this.container);
    });

    // Titel
    const titleInput = wb.querySelector('[data-field="node-name"]');
    if (titleInput) {
      titleInput.addEventListener('change', (e) => {
        node.name = e.target.value.trim();
        this._saveLayoutSettings();
      });
    }

    // Gemeinsame Request-Editor-Spalte (geteilt mit der Request-Werkbank)
    this._wbDraft = draftFromNodeConfig(node.config);
    bindRequestEditorColumn(wb, {
      mode: 'flow',
      getDraft: () => this._wbDraft,
      onCommit: () => {
        applyDraftToNodeConfig(this._wbDraft, node.config);
        this._saveLayoutSettings();
      },
      onRerender: () => this.render(this.container),
      onSlaChange: () => {
        this._saveLayoutSettings();
        this._renderCanvasLanes();
      },
      onSlaSyncCheck: () => {
        if (!node.config.checks) node.config.checks = [];
        const targetMs = node.config.sla_ms || 1500;
        const existing = node.config.checks.find(chk => chk.type === 'duration');
        if (existing) {
          existing.value = targetMs;
        } else {
          node.config.checks.push({
            id: `chk_${Date.now()}`,
            type: 'duration',
            op: 'lt',
            value: targetMs,
            on_fail: 'continue'
          });
        }
        this._saveLayoutSettings();
        this.render(this.container);
      },
      availableSlas: (this.availableSlas && this.availableSlas.length > 0) ? this.availableSlas : (window.app?.backlogView?.slas || [])
    });

    // ==================== Variablen-Verwaltung (Spalte 1) ====================

    // Base-URL setzen
    const baseUrlInput = wb.querySelector('[data-action="wb-set-base-url"]');
    if (baseUrlInput) {
      baseUrlInput.addEventListener('change', (e) => {
        setFlowBaseUrl(this.flow, e.target.value.trim());
        this._saveLayoutSettings();
        if (window.app?.appHeader) {
          window.app.appHeader.showMessage('Base-URL aktualisiert.', 'success', 1500);
        }
      });
    }

    // Globale Variable hinzufügen (Inline: leere Zeile anlegen + Fokus auf Namensfeld)
    wb.querySelectorAll('[data-action="wb-add-global-var"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const existingNames = new Set(getFlowVariables(this.flow).map(v => v.name));
        let name = 'neue_var';
        let i = 1;
        while (existingNames.has(name)) name = `neue_var_${i++}`;
        setFlowVariable(this.flow, name, '');
        this._saveLayoutSettings();
        this.render(this.container);
        setTimeout(() => {
          const wb2 = this.container.querySelector('#flow-node-workbench');
          if (wb2) {
            const inputs = wb2.querySelectorAll('.wb-var-name');
            const last = inputs[inputs.length - 1];
            if (last) { last.focus(); last.select(); }
          }
        }, 0);
      });
    });

    // Globale Variable bearbeiten (Name oder Wert)
    wb.querySelectorAll('[data-action="wb-set-global-var"]').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const row = e.target.closest('[data-var-idx]');
        if (!row) return;
        const nameInp = row.querySelector('.wb-var-name');
        const valueInp = row.querySelector('.wb-var-value');
        if (!nameInp || !valueInp) return;
        const oldName = nameInp.getAttribute('data-original-name') || nameInp.value;
        const newName = nameInp.value.replace(/[^a-zA-Z0-9_]/g, '_');
        const value = valueInp.value;
        if (oldName && oldName !== newName) {
          removeFlowVariable(this.flow, oldName);
        }
        if (newName) {
          setFlowVariable(this.flow, newName, value);
        }
        this._saveLayoutSettings();
        if (e.target === nameInp) {
          this.render(this.container);
        }
      });
    });

    // Globale Variable entfernen (Inline, kein Browser-Confirm)
    wb.querySelectorAll('[data-action="wb-remove-global-var"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.getAttribute('data-var-name');
        if (name) {
          removeFlowVariable(this.flow, name);
          this._saveLayoutSettings();
          this.render(this.container);
          if (window.app?.appHeader) {
            window.app.appHeader.showMessage(`Globale Variable "${name}" entfernt.`, 'success', 1500);
          }
        }
      });
    });

    // Variable-Mapping hinzufügen (Inline: leere Zeile anlegen + Fokus)
    wb.querySelectorAll('[data-action="wb-add-var-mapping"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const existing = new Set(getFlowVariableMappings(this.flow).map(m => m.variable));
        let name = 'mapping';
        let i = 1;
        while (existing.has(name)) name = `mapping_${i++}`;
        setFlowVariableMapping(this.flow, name, '');
        this._saveLayoutSettings();
        this.render(this.container);
        setTimeout(() => {
          const wb2 = this.container.querySelector('#flow-node-workbench');
          if (wb2) {
            const inputs = wb2.querySelectorAll('.wb-map-var');
            const last = inputs[inputs.length - 1];
            if (last) { last.focus(); last.select(); }
          }
        }, 0);
      });
    });

    // Variable-Mapping bearbeiten
    wb.querySelectorAll('[data-action="wb-set-var-mapping"]').forEach(el => {
      el.addEventListener('change', (e) => {
        const row = e.target.closest('[data-map-idx]');
        if (!row) return;
        const varInp = row.querySelector('.wb-map-var');
        const sourceSel = row.querySelector('.wb-map-source');
        if (!varInp || !sourceSel) return;
        const variable = varInp.value.replace(/[^a-zA-Z0-9_]/g, '_');
        const source = sourceSel.value;
        if (variable) {
          setFlowVariableMapping(this.flow, variable, source);
        }
        this._saveLayoutSettings();
      });
    });

    // Variable-Mapping entfernen
    wb.querySelectorAll('[data-action="wb-remove-var-mapping"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const variable = btn.getAttribute('data-map-var');
        if (variable) {
          removeFlowVariableMapping(this.flow, variable);
          this._saveLayoutSettings();
          this.render(this.container);
        }
      });
    });

    // ==================== Reversible Ersetzung (Spalte 2) ====================

    // Originalwert wiederherstellen
    wb.querySelectorAll('[data-role="restore-replacement"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const fieldKey = btn.getAttribute('data-field-key');
        const varName = btn.getAttribute('data-var-name');
        const nthIndex = parseInt(btn.getAttribute('data-nth-index') || '0', 10);
        if (!fieldKey) return;

        if (nthIndex === 0 && varName) {
          // Einfacher Fall: erste Ersetzung dieser Variable im Feld
          undoNthReplacement(node, fieldKey, varName, 0);
        } else if (nthIndex > 0) {
          undoNthReplacement(node, fieldKey, varName, nthIndex);
        } else {
          // Fallback: alle Ersetzungen im Feld rückgängig
          undoAllReplacementsForField(node, fieldKey);
        }

        // Draft synchronisieren
        this._wbDraft = draftFromNodeConfig(node.config);
        this._saveLayoutSettings();
        this.render(this.container);

        if (window.app?.appHeader) {
          window.app.appHeader.showMessage('Originalwert wiederhergestellt.', 'success', 1500);
        }
      });
    });

    // Notiz / Dokumentation
    const noteInput = wb.querySelector('#wb-node-note');
    if (noteInput) {
      noteInput.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        if (val) {
          node.note = val;
        } else {
          delete node.note;
        }
        this._saveLayoutSettings();
      });
    }

    // + Extraktor anheften
    const btnAddExtractor = wb.querySelector('#wb-btn-add-extractor');
    if (btnAddExtractor) {
      btnAddExtractor.addEventListener('click', () => {
        if (!node.config.extract) node.config.extract = [];
        node.config.extract.push({
          type: 'json',
          name: `var_${node.config.extract.length + 1}`,
          variable: `var_${node.config.extract.length + 1}`,
          expression: '$.data.id'
        });
        node._showSatellites = true;
        this.render(this.container);
      });
    }

    // Extraktoren bearbeiten & löschen
    wb.querySelectorAll('.extractor-card').forEach(card => {
      const idx = parseInt(card.getAttribute('data-idx'), 10);
      const nameInp = card.querySelector('.ext-name');
      const exprInp = card.querySelector('.ext-expr');
      const delBtn = card.querySelector('.btn-del-extractor');

      if (nameInp) {
        nameInp.addEventListener('change', (e) => {
          if (node.config.extract?.[idx]) {
            node.config.extract[idx].name = e.target.value.trim();
            node.config.extract[idx].variable = e.target.value.trim();
            this.render(this.container);
          }
        });
      }
      if (exprInp) {
        exprInp.addEventListener('change', (e) => {
          if (node.config.extract?.[idx]) {
            node.config.extract[idx].expression = e.target.value.trim();
            this.render(this.container);
          }
        });
      }
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          node.config.extract.splice(idx, 1);
          this.render(this.container);
        });
      }
    });

    // + Status Check
    const btnAddStatusCheck = wb.querySelector('#wb-btn-add-check-status');
    if (btnAddStatusCheck) {
      btnAddStatusCheck.addEventListener('click', () => {
        if (!node.config.checks) node.config.checks = [];
        node.config.checks.push({
          type: 'status',
          op: 'eq',
          value: 200,
          on_fail: 'continue'
        });
        node._showSatellites = true;
        this.render(this.container);
      });
    }

    // + Dauer Check
    const btnAddDurationCheck = wb.querySelector('#wb-btn-add-check-duration');
    if (btnAddDurationCheck) {
      btnAddDurationCheck.addEventListener('click', () => {
        if (!node.config.checks) node.config.checks = [];
        node.config.checks.push({
          type: 'duration',
          op: 'lt',
          value: 1000,
          on_fail: 'continue'
        });
        node._showSatellites = true;
        this.render(this.container);
      });
    }

    // Checks bearbeiten & löschen
    wb.querySelectorAll('.check-card').forEach(card => {
      const idx = parseInt(card.getAttribute('data-idx'), 10);
      const valInp = card.querySelector('.chk-val');
      const onFailSel = card.querySelector('.chk-onfail');
      const delBtn = card.querySelector('.btn-del-check');

      if (valInp) {
        valInp.addEventListener('change', (e) => {
          if (node.config.checks?.[idx]) {
            node.config.checks[idx].value = parseInt(e.target.value, 10) || e.target.value;
            this.render(this.container);
          }
        });
      }
      if (onFailSel) {
        onFailSel.addEventListener('change', (e) => {
          if (node.config.checks?.[idx]) {
            node.config.checks[idx].on_fail = e.target.value;
          }
        });
      }
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          node.config.checks.splice(idx, 1);
          this.render(this.container);
        });
      }
    });

    wb.querySelectorAll('[data-action="wb-open-backlog-slas"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.app?.openBacklogView) {
          window.app.openBacklogView();
          if (window.app.activityBar) {
            window.app.activityBar.setActive('backlog');
          }
        }
      });
    });

    // Response Ansicht Umschalter (Aufzeichnung vs. Live)
    wb.querySelectorAll('[data-action="wb-switch-response-view"]').forEach(btn => {
      btn.addEventListener('click', () => {
        node._responseViewMode = btn.getAttribute('data-view');
        this.render(this.container);
      });
    });

    // Body kopieren
    const btnCopy = wb.querySelector('#wb-btn-copy-response');
    if (btnCopy) {
      btnCopy.addEventListener('click', async () => {
        const pre = wb.querySelector('#wb-response-pre');
        if (pre) {
          try {
            await navigator.clipboard.writeText(pre.innerText || pre.textContent);
            if (window.app?.appHeader) {
              window.app.appHeader.showMessage('Response Body in Zwischenablage kopiert.', 'success', 2000);
            }
          } catch (_) {}
        }
      });
    }

    // Schnell-Aktionen: Schritt testen
    const btnRunNode = wb.querySelector('[data-action="workbench-run-node"]');
    if (btnRunNode) {
      btnRunNode.addEventListener('click', async () => {
        await this.runFlowUpTo(node.id);
      });
    }

    // Schnell-Aktionen: Baseline festlegen
    const btnSetBaseline = wb.querySelector('[data-action="workbench-set-baseline"]');
    if (btnSetBaseline) {
      btnSetBaseline.addEventListener('click', () => {
        if (node._lastExecution) {
          node._baseExecution = JSON.parse(JSON.stringify(node._lastExecution));
          if (window.app?.appHeader) {
            window.app.appHeader.showMessage(`Schritt "${node.name || node.type}" als Baseline gespeichert.`, 'success', 2500);
          }
          this.render(this.container);
        } else if (window.app?.appHeader) {
          window.app.appHeader.showMessage('Bitte zuerst den Schritt ausführen, um eine Baseline zu setzen.', 'warning', 2500);
        }
      });
    }

    // Schnell-Aktionen: KI Analyse
    const btnAi = wb.querySelector('[data-action="workbench-analyze-ai"]');
    if (btnAi) {
      btnAi.addEventListener('click', async () => {
        if (typeof this.analyzeNodeWithAI === 'function') {
          await this.analyzeNodeWithAI(node.id);
        }
      });
    }

    // Klick auf Variable in Spalte 1 (Eingang) -> Einfügen an Cursor-Position oder ins aktive Feld
    wb.querySelectorAll('[data-action="wb-insert-variable"]').forEach(chip => {
      chip.addEventListener('click', () => {
        const varName = chip.getAttribute('data-var-name');
        if (!varName) return;
        const tag = `{{ ${varName} }}`;

        // Aktives Input-Feld in Spalte 2 ermitteln (oder Fallback auf URL)
        const activeElem = document.activeElement && wb.contains(document.activeElement) ? document.activeElement : null;
        const targetInput = (activeElem && (activeElem.tagName === 'INPUT' || activeElem.tagName === 'TEXTAREA'))
          ? activeElem
          : wb.querySelector('#wb-req-url');

        if (targetInput) {
          const start = targetInput.selectionStart ?? targetInput.value.length;
          const end = targetInput.selectionEnd ?? targetInput.value.length;
          const val = targetInput.value;
          targetInput.value = val.substring(0, start) + tag + val.substring(end);
          targetInput.focus();
          targetInput.selectionStart = targetInput.selectionEnd = start + tag.length;
          targetInput.dispatchEvent(new Event('input', { bubbles: true }));
          targetInput.dispatchEvent(new Event('change', { bubbles: true }));

          if (window.app?.appHeader) {
            window.app.appHeader.showMessage(`Variable ${tag} eingefügt.`, 'success', 1500);
          }
        }
      });
    });

    // Text-Markierung im Response-Body für interaktive Extraktion & Validierung (Select-to-Extract)
    const resPreWrap = wb.querySelector('#wb-response-pre-wrap');
    const selPopover = wb.querySelector('#wb-selection-popover');
    let lastSelectedText = '';

    if (resPreWrap && selPopover) {
      resPreWrap.addEventListener('mouseup', (e) => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : '';
        if (text && text.length > 0 && text.length < 500) {
          lastSelectedText = text;
          const rect = resPreWrap.getBoundingClientRect();
          selPopover.style.top = `${Math.max(4, e.clientY - rect.top - 40)}px`;
          selPopover.style.left = `${Math.max(10, e.clientX - rect.left - 40)}px`;
          selPopover.classList.remove('hidden');
        } else {
          selPopover.classList.add('hidden');
        }
      });

      // Klick außerhalb verbirgt das Popover
      wb.addEventListener('mousedown', (e) => {
        if (!e.target.closest('#wb-selection-popover') && !e.target.closest('#wb-response-pre-wrap')) {
          selPopover.classList.add('hidden');
        }
      });

      // [+ Als Extraktor anlegen]
      const btnExtractSel = wb.querySelector('#wb-btn-extract-selection');
      if (btnExtractSel) {
        btnExtractSel.addEventListener('click', (e) => {
          e.stopPropagation();
          selPopover.classList.add('hidden');
          if (!lastSelectedText) return;

          const varName = 'var_' + ((node.config.extract?.length || 0) + 1);

          if (!node.config.extract) node.config.extract = [];
          
          let isJson = false;
          try {
            JSON.parse(node.recordedResponse?.body || node._lastExecution?.response?.body || '');
            isJson = true;
          } catch (_) {}

          if (isJson) {
            node.config.extract.push({
              type: 'jsonpath',
              var: varName.trim(),
              path: `$.${varName.trim()}`,
              name: varName.trim()
            });
          } else {
            node.config.extract.push({
              type: 'boundary',
              var: varName.trim(),
              left: '',
              right: '',
              name: varName.trim()
            });
          }

          // Werte in nachfolgenden Requests ersetzen (mit reversibler Tracking)
          const replaceCount = this._replaceValueInSubsequentNodes(node, lastSelectedText, varName.trim());

          node._showSatellites = true;
          this._saveLayoutSettings();
          this.render(this.container);

          // Fokus auf das neue Extraktor-Namensfeld setzen (Inline-Edit statt prompt)
          setTimeout(() => {
            const wbAfter = this.container.querySelector('#flow-node-workbench');
            if (wbAfter) {
              const extNames = wbAfter.querySelectorAll('.ext-name');
              const lastExt = extNames[extNames.length - 1];
              if (lastExt) { lastExt.focus(); lastExt.select(); }
            }
          }, 0);

          if (window.app?.appHeader) {
            const msg = replaceCount > 0
              ? `Extraktor {{ ${varName.trim()} }} angelegt! ${replaceCount} Ersetzung(en) in Folge-Schritten.`
              : `Extraktor {{ ${varName.trim()} }} angelegt! (keine Ersetzungen in Folge-Schritten)`;
            window.app.appHeader.showMessage(msg, 'success', 3000);
          }
        });
      }

      // [+ Als Check anlegen]
      const btnCheckSel = wb.querySelector('#wb-btn-check-selection');
      if (btnCheckSel) {
        btnCheckSel.addEventListener('click', (e) => {
          e.stopPropagation();
          selPopover.classList.add('hidden');
          if (!lastSelectedText) return;

          if (!node.config.checks) node.config.checks = [];
          node.config.checks.push({
            type: 'contains',
            value: lastSelectedText,
            on_fail: 'continue'
          });

          this._saveLayoutSettings();
          this.render(this.container);

          if (window.app?.appHeader) {
            window.app.appHeader.showMessage('Inhalts-Check für markierten Text angelegt!', 'success', 2000);
          }
        });
      }
    }
  }

  /**
   * Ersetzt einen statischen Wert in allen NACHFOLGENDEN Requests durch
   * {{ vars.<varName> }}. Jede Fundstelle wird reversibel getrackt.
   * @returns {number} Anzahl der vorgenommenen Ersetzungen.
   */
  _replaceValueInSubsequentNodes(sourceNode, value, varName) {
    return replaceValueInSubsequentNodes(this.flow, sourceNode, value, varName);
  }

  /**
   * Öffnet das n8n-Style Node Actions Menü an Position (posX, posY)
   */
  _openNodeContextMenu(nodeId, posX, posY) {
    this._closeNodeContextMenu();
    const node = this._findNodeInCurrentPhase(nodeId);
    if (!node) return;

    const plane = this.container.querySelector('#flow-canvas-plane');
    if (!plane) return;

    this.selectedNodeId = nodeId;
    const isMac = navigator.platform.toUpperCase().includes('MAC');
    const selectedCount = (this.selectedNodeIds && this.selectedNodeIds.has(nodeId)) ? this.selectedNodeIds.size : 1;
    const menuHtml = renderNodeContextMenuTemplate({ node, posX, posY, isMac, selectedCount });
    
    const wrapper = document.createElement('div');
    wrapper.innerHTML = menuHtml;
    const menuEl = wrapper.firstElementChild;
    plane.appendChild(menuEl);

    if (window.lucide) window.lucide.createIcons({ root: menuEl });

    // Menu Actions binden
    menuEl.querySelectorAll('[data-menu-action]').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = item.getAttribute('data-menu-action');
        this._closeNodeContextMenu();
        this._handleNodeMenuAction(action, nodeId);
      });
    });
  }

  _closeNodeContextMenu() {
    const existing = this.container.querySelector('#flow-node-context-menu');
    if (existing) existing.remove();
  }

  _handleNodeMenuAction(action, nodeId) {
    const node = this._findNodeInCurrentPhase(nodeId);
    if (!node) return;

    switch (action) {
      case 'add-to-chat':
        if (typeof this.analyzeNodeWithAI === 'function') {
          this.analyzeNodeWithAI(nodeId);
        } else if (window.app?.appHeader) {
          window.app.appHeader.showMessage(`✨ "${node.name || node.type}" an KI-Assistent übergeben.`, 'info', 3000);
        }
        break;
      case 'open-workbench':
        this.selectedNodeId = nodeId;
        this.openWorkbench();
        break;
      case 'execute-step':
        this.runFlowUpTo(nodeId);
        break;
      case 'rename-node':
        this._renameNode(nodeId);
        break;
      case 'add-step-inside': {
        const btn = this.container.querySelector(`[data-action="quick-add-step"][data-node-id="${nodeId}"]`);
        const plane = this.container.querySelector('#flow-canvas-plane');
        let x = (node.position?.x ?? 80) + 120;
        let y = (node.position?.y ?? 80) + 20;
        if (btn && plane) {
          const btnRect = btn.getBoundingClientRect();
          const planeRect = plane.getBoundingClientRect();
          x = btnRect.right - planeRect.left + 8;
          y = btnRect.top - planeRect.top - 6;
        }
        this._openQuickAddPicker(nodeId, x, y, 'inside');
        break;
      }
      case 'add-step-outside': {
        const btn = this.container.querySelector(`[data-action="quick-add-step"][data-node-id="${nodeId}"]`);
        const plane = this.container.querySelector('#flow-canvas-plane');
        let x = (node.position?.x ?? 80) + 120;
        let y = (node.position?.y ?? 80) + 20;
        if (btn && plane) {
          const btnRect = btn.getBoundingClientRect();
          const planeRect = plane.getBoundingClientRect();
          x = btnRect.right - planeRect.left + 8;
          y = btnRect.top - planeRect.top - 6;
        }
        this._openQuickAddPicker(nodeId, x, y, 'outside');
        break;
      }
      case 'add-node-note':
      case 'edit-node-note': {
        this.openNoteNodeId = nodeId;
        this.editingNoteNodeId = nodeId;
        this.render(this.container);
        break;
      }
      case 'delete-node-note': {
        delete node.note;
        if (this.openNoteNodeId === nodeId) this.openNoteNodeId = null;
        this.render(this.container);
        if (window.app?.appHeader) {
          window.app.appHeader.showMessage('Notiz entfernt.', 'info', 2000);
        }
        break;
      }
      case 'toggle-disable': {
        const targetIds = (this.selectedNodeIds && this.selectedNodeIds.has(nodeId)) ? Array.from(this.selectedNodeIds) : [nodeId];
        const nextDisabled = !node.disabled;
        targetIds.forEach(id => {
          const n = this._findNodeInCurrentPhase(id);
          if (n) n.disabled = nextDisabled;
        });
        this.render(this.container);
        break;
      }
      case 'duplicate-node':
        this._duplicateNode(nodeId);
        break;
      case 'tidy-up':
        this.autoLayoutNodes();
        break;
      case 'group-node':
        this._groupNode(nodeId);
        break;
      case 'select-all':
        this._selectAllNodes();
        break;
      case 'clear-selection':
        this.selectedNodeId = null;
        this.markedNodeIds = new Set();
        this._renderCanvasLanes();
        break;
      case 'delete-node': {
        const targetIds = (this.selectedNodeIds && this.selectedNodeIds.has(nodeId)) ? Array.from(this.selectedNodeIds) : [nodeId];
        targetIds.forEach(id => {
          this.flow = removeNode(this.flow, id);
          if (this.selectedNodeIds) this.selectedNodeIds.delete(id);
        });
        this.selectedNodeId = null;
        this.render(this.container);
        break;
      }
    }
  }

  _duplicateNode(nodeId) {
    const node = this._findNodeInCurrentPhase(nodeId);
    if (!node) return;
    const clone = JSON.parse(JSON.stringify(node));
    clone.id = `n_${Math.random().toString(36).substring(2, 6)}`;
    clone.name = `${node.name || 'Knoten'} (Kopie)`;
    clone.position = {
      x: (node.position?.x ?? 60) + 160,
      y: (node.position?.y ?? 80)
    };
    clone.wires = [[]];
    this.flow = insertNode(this.flow, clone, { section: this.activePhaseTab });
    this.selectedNodeId = clone.id;
    this.render(this.container);
    if (window.app?.appHeader) {
      window.app.appHeader.showMessage(`Knoten dupliziert: ${clone.name}`, 'success', 2000);
    }
  }

  async _renameNode(nodeId) {
    const node = this._findNodeInCurrentPhase(nodeId);
    if (!node) return;
    const newName = await this._inlinePrompt({
      message: 'Knoten umbenennen:',
      defaultValue: node.name || '',
      placeholder: 'Neuer Name'
    });
    if (newName !== null && newName.trim()) {
      node.name = newName.trim();
      this._saveLayoutSettings();
      this.render(this.container);
    }
  }

  _groupNode(nodeId) {
    const targetNodeIds = (this.selectedNodeIds && this.selectedNodeIds.size > 0 && this.selectedNodeIds.has(nodeId))
      ? Array.from(this.selectedNodeIds)
      : [nodeId];

    if (!this.flow.groups) this.flow.groups = [];
    const grpId = 'grp_' + Math.random().toString(36).substring(2, 6);
    const grpIndex = this.flow.groups.length + 1;
    const newGroupName = `0${grpIndex}_Transaktion`;

    this.flow.groups.push({
      id: grpId,
      name: newGroupName,
      section: this.activePhaseTab,
      sla_ms: 1500,
      collapsed: false
    });

    targetNodeIds.forEach(id => {
      const n = this._findNodeInCurrentPhase(id);
      if (n) n.groupId = grpId;
    });

    if (this.selectedNodeIds) this.selectedNodeIds.clear();
    this.autoLayoutNodes();

    if (window.app?.appHeader) {
      window.app.appHeader.showMessage(`${targetNodeIds.length} Schritte in Transaktion "${newGroupName}" gruppiert.`, 'success', 2500);
    }
  }

  _selectAllNodes() {
    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    this.markedNodeIds = new Set(nodes.map(n => n.id));
    this._renderCanvasLanes();
  }

  /**
   * Zoom & Pan Methoden für die Floating Canvas Navigation Pill (unten links)
   */
  _zoomCanvas(delta) {
    const current = this.canvasZoom || 1.0;
    const next = Math.max(0.35, Math.min(2.0, Math.round((current + delta) * 100) / 100));
    this._applyCanvasZoom(next);
  }

  _applyCanvasZoom(scale) {
    this.canvasZoom = scale;
    const plane = this.container.querySelector('#flow-canvas-plane');
    if (plane) {
      plane.style.transform = `scale(${this.canvasZoom})`;
      plane.style.transformOrigin = '0 0';
    }
  }

  _fitCanvasView() {
    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    const vp = this.container.querySelector('#flow-canvas-viewport');
    if (!vp) return;

    if (nodes.length === 0) {
      this._applyCanvasZoom(1.0);
      vp.scrollLeft = 0;
      vp.scrollTop = 0;
      return;
    }

    const minX = Math.min(...nodes.map(n => n.position?.x ?? 60));
    const maxX = Math.max(...nodes.map(n => (n.position?.x ?? 60) + 42));
    const minY = Math.min(...nodes.map(n => n.position?.y ?? 80));
    const maxY = Math.max(...nodes.map(n => (n.position?.y ?? 80) + 75));

    const contentW = Math.max(200, maxX - minX + 80);
    const contentH = Math.max(160, maxY - minY + 80);

    const vpW = vp.clientWidth || 1000;
    const vpH = vp.clientHeight || 700;

    const scaleX = (vpW - 60) / contentW;
    const scaleY = (vpH - 60) / contentH;
    const fitZoom = Math.max(0.4, Math.min(1.2, Math.min(scaleX, scaleY)));

    this._applyCanvasZoom(Math.round(fitZoom * 100) / 100);

    // Scrollen, sodass Inhalt zentriert ist
    const targetScrollX = Math.max(0, (minX - 40) * fitZoom - (vpW - contentW * fitZoom) / 2);
    const targetScrollY = Math.max(0, (minY - 40) * fitZoom - (vpH - contentH * fitZoom) / 2);

    vp.scrollTo({
      left: targetScrollX,
      top: targetScrollY,
      behavior: 'smooth'
    });

    if (window.app?.appHeader) {
      window.app.appHeader.showMessage(`Zoom angepasst: ${Math.round(fitZoom * 100)}% (Fit View)`, 'info', 1800);
    }
  }

  /**
   * Berechnet und aktualisiert die Rahmen-Dimensionen einer visuellen Gruppe automatisch
   */
  _updateGroupBounds(groupId) {
    if (!this.flow || !Array.isArray(this.flow.groups)) return;
    const group = this.flow.groups.find(g => g.id === groupId);
    if (!group) return;

    const nodes = this.flow.sections?.[this.activePhaseTab] || [];
    const memberNodes = nodes.filter(n => n.groupId === groupId);
    if (memberNodes.length === 0) return;

    const minX = Math.min(...memberNodes.map(n => n.position?.x ?? 80)) - 24;
    const minY = Math.min(...memberNodes.map(n => n.position?.y ?? 140)) - 38;
    const maxX = Math.max(...memberNodes.map(n => (n.position?.x ?? 80) + (n.width || 120))) + 24;
    const maxY = Math.max(...memberNodes.map(n => (n.position?.y ?? 140) + (n.height || 75))) + 24;

    group.position = { x: minX, y: minY };
    group.width = Math.max(group.width || 0, maxX - minX, 220);
    group.height = Math.max(group.height || 0, maxY - minY, 90);
    this._saveLayoutSettings();
  }

  /**
   * Quick Add Picker Methoden (Auswahl des nächsten Knotens bei Klick auf '+')
   */
  _openQuickAddPicker(srcNodeId, posX, posY, defaultScope = 'inside') {
    this._closeQuickAddPicker();
    const plane = this.container.querySelector('#flow-canvas-plane');
    if (!plane) return;

    const srcNode = this._findNodeInCurrentPhase(srcNodeId);
    const isInTransaction = Boolean(srcNode?.groupId);
    const currentGroup = isInTransaction ? (this.flow.groups || []).find(g => g.id === srcNode.groupId) : null;
    const groupName = currentGroup?.name || 'Transaktion';

    let currentScope = defaultScope;

    const html = renderQuickAddPickerTemplate({
      nodeId: srcNodeId,
      posX,
      posY,
      isInTransaction,
      groupName,
      activeScope: currentScope
    });
    const wrapper = document.createElement('div');
    wrapper.innerHTML = html;
    const pickerEl = wrapper.firstElementChild;
    plane.appendChild(pickerEl);

    if (window.lucide) window.lucide.createIcons({ root: pickerEl });

    pickerEl.querySelector('[data-action="close-quick-picker"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._closeQuickAddPicker();
    });

    pickerEl.querySelectorAll('.flow-picker-scope-btn').forEach(scopeBtn => {
      scopeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        currentScope = scopeBtn.getAttribute('data-scope');
        pickerEl.querySelectorAll('.flow-picker-scope-btn').forEach(b => {
          const isAct = b.getAttribute('data-scope') === currentScope;
          b.classList.toggle('is-active', isAct);
        });
      });
    });

    pickerEl.querySelectorAll('.flow-quick-picker-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const pluginType = item.getAttribute('data-plugin-type');
        this._closeQuickAddPicker();
        this._addNextStepFromPlugin(srcNodeId, pluginType, currentScope);
      });
    });
  }

  _closeQuickAddPicker() {
    const existing = this.container.querySelector('#flow-quick-add-picker');
    if (existing) existing.remove();
  }

  _addNextStepFromPlugin(srcNodeId, pluginType, targetScope = 'inside') {
    const srcNode = this._findNodeInCurrentPhase(srcNodeId);
    if (!srcNode) return;
    const plugin = pluginRegistry.get(pluginType) || pluginRegistry.all()[0];
    if (!plugin) return;

    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    const isInTransaction = Boolean(srcNode.groupId);
    const stayInside = isInTransaction && targetScope === 'inside';

    if (pluginType === 'flow.transaction') {
      // Transaktion als Visual Group (Frame) mit initialem Request erstellen
      const httpPlugin = pluginRegistry.get('http.request') || pluginRegistry.all()[0];
      if (!this.flow.groups) this.flow.groups = [];
      const grpId = 'grp_' + Math.random().toString(36).substring(2, 6);
      const grpIndex = this.flow.groups.length + 1;
      const newGroupName = `0${grpIndex}_Transaktion`;

      let startX = (srcNode?.position?.x ?? 60) + 160;
      let startY = srcNode?.position?.y ?? 80;
      if (isInTransaction) {
        const parentGrp = (this.flow.groups || []).find(g => g.id === srcNode.groupId);
        if (parentGrp) {
          const parentMembers = nodes.filter(n => n.groupId === parentGrp.id);
          const maxParentX = Math.max(...parentMembers.map(n => (n.position?.x ?? 80) + (n.width || 120)));
          startX = Math.max(startX, maxParentX + 80);
        }
      }

      this.flow.groups.push({
        id: grpId,
        name: newGroupName,
        section: this.activePhaseTab,
        sla_ms: 1500,
        collapsed: false,
        position: { x: startX - 24, y: startY - 38 },
        width: 240,
        height: 110
      });

      const newNode = {
        id: `n_${Math.random().toString(36).substring(2, 6)}`,
        type: 'http.request',
        name: 'HTTP Request',
        config: httpPlugin.defaults(),
        position: { x: startX, y: startY },
        groupId: grpId,
        wires: [[]]
      };

      if (!Array.isArray(srcNode.wires)) srcNode.wires = [[]];
      if (!srcNode.wires[0]) srcNode.wires[0] = [];
      srcNode.wires[0].push(newNode.id);

      this.flow = insertNode(this.flow, newNode, { section: this.activePhaseTab });
      this.selectedNodeId = newNode.id;
      this.render(this.container);

      if (window.app?.appHeader) {
        window.app.appHeader.showMessage(`Transaktion "${newGroupName}" angelegt und verbunden.`, 'success', 2500);
      }
      return;
    }

    let newPosX = (srcNode.position?.x ?? 60) + 160;
    let newPosY = srcNode.position?.y ?? 80;

    let targetGroupId = undefined;
    if (stayInside) {
      targetGroupId = srcNode.groupId;
    } else if (isInTransaction && targetScope === 'outside') {
      targetGroupId = undefined;
      const parentGrp = (this.flow.groups || []).find(g => g.id === srcNode.groupId);
      if (parentGrp) {
        const parentMembers = nodes.filter(n => n.groupId === parentGrp.id);
        const maxParentX = Math.max(...parentMembers.map(n => (n.position?.x ?? 80) + (n.width || 120)));
        newPosX = Math.max(newPosX, maxParentX + 80);
      }
    }

    const newNode = {
      id: `n_${Math.random().toString(36).substring(2, 6)}`,
      type: plugin.type,
      name: plugin.title,
      config: plugin.defaults(),
      position: { x: newPosX, y: newPosY },
      groupId: targetGroupId,
      wires: plugin.type === 'flow.if' ? [[], []] : [[]]
    };

    if (!Array.isArray(srcNode.wires)) srcNode.wires = [[]];
    if (!srcNode.wires[0]) srcNode.wires[0] = [];
    srcNode.wires[0].push(newNode.id);

    this.flow = insertNode(this.flow, newNode, { section: this.activePhaseTab });

    // Wenn der Knoten IN der Transaktion gelandet ist -> Gruppe sofort mitwachsen lassen!
    if (targetGroupId) {
      this._updateGroupBounds(targetGroupId);
    }

    this.selectedNodeId = newNode.id;
    this.render(this.container);

    if (window.app?.appHeader) {
      const msg = targetGroupId 
        ? `Schritt "${plugin.title}" in Transaktion hinzugefügt (Rahmen erweitert).` 
        : (isInTransaction ? `Schritt "${plugin.title}" nach Transaktion (außerhalb) fortgesetzt.` : `Schritt "${plugin.title}" hinzugefügt & verbunden.`);
      window.app.appHeader.showMessage(msg, 'success', 2200);
    }
  }
}

// Composition der Mixins nach dem gleichen Muster wie editor.js und output_panel.js
Object.assign(
  FlowStudioView.prototype,
  flowStudioCardsMixin,
  flowStudioDndMixin,
  flowStudioDemoMixin
);
