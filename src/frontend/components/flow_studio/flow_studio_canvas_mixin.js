/**
 * flow_studio_canvas_mixin.js
 * Canvas lanes rendering shell, marquee box selection, multi-select toolbar,
 * zoom/navigation controls, node popovers, and phase tab bindings.
 */

import { renderFlowCanvasLanesTemplate } from './flow_canvas.template.js?v=20261127d';
import { removeNode } from '@shared/flow/ir/ir_model.js';

const MARQUEE_IGNORE_SELECTORS = [
  '.postman-flow-card',
  '.flow-satellite-node',
  '.flow-wire-group',
  '[data-action="delete-wire"]',
  '[data-port-type]',
  'button',
  'input',
  'select',
  '.flow-visual-group-header',
  '#flow-node-context-menu',
  '#flow-quick-add-picker',
  '.flow-node-note-popover'
];

export const flowStudioCanvasMixin = {
  /**
   * Renders the active phase canvas lanes and attaches all canvas-level interactions.
   */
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

    this._bindCanvasEmptyStateActions(lanesRoot);

    // Keep the active inspector tab visible without resetting scroll position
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

    if (viewport) {
      this._bindCanvasMarqueeSelection(viewport);
    }

    this._bindCanvasMultiSelectToolbar(lanesRoot);
    this._bindCanvasNavigationAndZoom(lanesRoot);
    this._bindCanvasPopoversAndMenus(lanesRoot);
    this._bindCanvasDocumentCloseHandler();

    // Delegate cards, group frames, satellites, wires, and drop zones
    this._attachCanvasCardsAndGroups(lanesRoot, plane, nodes, nodeMap);
    this._attachSatelliteNodeInteractions(lanesRoot, plane, nodes, nodeMap);
    this._attachCanvasWires(lanesRoot, plane, nodes, nodeMap);
    this._attachWireClickRemoval(lanesRoot, nodeMap);
    this._attachCanvasDrop(plane);

    // Phase tab switching (Run, Init, Finish)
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
  },

  /**
   * Binds empty-canvas onboarding buttons (load recording, start recorder, upload HAR).
   */
  _bindCanvasEmptyStateActions(lanesRoot) {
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
  },

  /**
   * Binds marquee box selection and empty-canvas click-to-deselect on the viewport.
   */
  _bindCanvasMarqueeSelection(viewport) {
    viewport.addEventListener('mousedown', (e) => {
      if (MARQUEE_IGNORE_SELECTORS.some(sel => e.target.closest(sel))) {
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

        if (!isMarquee || !marqueeEl) return;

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
        viewport.querySelectorAll('.postman-flow-card').forEach(cardEl => {
          const cardId = cardEl.getAttribute('data-node-id');
          if (!cardId || cardId.startsWith('group_')) return;
          const cardRect = cardEl.getBoundingClientRect();
          const intersects = !(
            boxClientLeft > cardRect.right ||
            boxClientRight < cardRect.left ||
            boxClientTop > cardRect.bottom ||
            boxClientBottom < cardRect.top
          );
          cardEl.classList.toggle('is-in-selection', intersects);
          if (intersects) {
            selectedNodeIdsSet.add(cardId);
          }
        });
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);

        if (marqueeEl) {
          marqueeEl.remove();
          marqueeEl = null;
        }

        viewport.querySelectorAll('.postman-flow-card.is-in-selection').forEach(c => {
          c.classList.remove('is-in-selection');
        });

        if (isMarquee) {
          selectedNodeIdsSet.forEach(id => this.selectedNodeIds.add(id));
          this._renderCanvasLanes();
          return;
        }

        // Empty canvas click clears selection and closes open popovers and menus
        this.selectedNodeId = null;
        this.selectedNodeIds.clear();
        this.openNoteNodeId = null;
        this.editingNoteNodeId = null;
        this._closeNodeContextMenu();
        this._closeQuickAddPicker();
        this._renderCanvasLanes();
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });
  },

  /**
   * Binds multi-selection toolbar actions (group, toggle disable, delete, clear, auto-layout).
   */
  _bindCanvasMultiSelectToolbar(lanesRoot) {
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
          this.flow.groups.push({
            id: groupId,
            name: `Gruppe ${this.flow.groups.length + 1}`,
            section: this.activePhaseTab,
            collapsed: true
          });
        }

        for (const nid of this.selectedNodeIds) {
          const n = this._findNodeInCurrentPhase(nid);
          if (n) n.groupId = groupId;
        }

        this.selectedNodeIds.clear();
        this.render(this.container);
        this._saveLayoutSettings();
      });
    });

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

    lanesRoot.querySelectorAll('[data-action="clear-selection"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedNodeIds.clear();
        this.selectedNodeId = null;
        this._renderCanvasLanes();
      });
    });

    lanesRoot.querySelectorAll('[data-action="auto-layout-canvas"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.autoLayoutNodes();
      });
    });
  },

  /**
   * Binds the floating bottom navigation pill, Ctrl/Cmd+wheel zoom, and restores saved zoom.
   */
  _bindCanvasNavigationAndZoom(lanesRoot) {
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

    if (this.canvasZoom && this.canvasZoom !== 1.0) {
      this._applyCanvasZoom(this.canvasZoom);
    }
  },

  /**
   * Binds quick-add picker triggers, node context menus, AI popover, and sticky note popovers.
   */
  _bindCanvasPopoversAndMenus(lanesRoot) {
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

        let x;
        let y;
        if (card) {
          const cardRect = card.getBoundingClientRect();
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
        if (!n) return;
        const val = e.target.value.trim();
        if (val) {
          n.note = val;
        } else {
          delete n.note;
        }
        this._saveLayoutSettings();
      });
    });

    lanesRoot.querySelectorAll('[data-action="delete-node-note"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nodeId = btn.getAttribute('data-node-id');
        const n = this._findNodeByIdInAllSections(nodeId);
        if (!n) return;
        delete n.note;
        this.openNoteNodeId = null;
        this.editingNoteNodeId = null;
        this._saveLayoutSettings();
        this.render(this.container);
        if (window.app?.appHeader) {
          window.app.appHeader.showMessage('Notiz gelöscht.', 'info', 1800);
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
  },

  /**
   * Registers a single document-level click listener to dismiss open menus and popovers.
   */
  _bindCanvasDocumentCloseHandler() {
    if (this._contextMenuCloseBound) return;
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
};
