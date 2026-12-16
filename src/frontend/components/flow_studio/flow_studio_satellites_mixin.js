/**
 * flow_studio_satellites_mixin.js
 * Interactions for circular satellite tool nodes, sticky note cards,
 * palette drag-ghost creation, and cross-section node lookup helpers.
 */

import { renderSquircleDragGhostTemplate } from './flow_canvas.template.js?v=20261127d';
import { pluginRegistry } from '@shared/flow/plugins/plugin_registry.js';
import { removeNode, findNodeById } from '@shared/flow/ir/ir_model.js';

const STICKY_NOTE_COLORS = ['amber', 'sky', 'emerald', 'purple', 'rose'];

export const flowStudioSatellitesMixin = {
  /**
   * Binds drag, double-click, and action controls for circular satellite tool nodes and sticky notes.
   */
  _attachSatelliteNodeInteractions(lanesRoot, plane, nodes, nodeMap) {
    lanesRoot.querySelectorAll('.flow-satellite-node').forEach((satNode) => {
      const nodeId = satNode.getAttribute('data-node-id');
      const node = this._findNodeInCurrentPhase(nodeId) || nodeMap.get(nodeId);
      if (!node) return;
      this._bindSatelliteNodeCard(lanesRoot, satNode, node, nodeId);
    });

    lanesRoot.querySelectorAll('.flow-note-card').forEach((noteCard) => {
      const nodeId = noteCard.getAttribute('data-node-id');
      const node = this._findNodeInCurrentPhase(nodeId);
      if (!node) return;
      this._bindStickyNoteCard(noteCard, node, nodeId);
    });
  },

  /**
   * Binds drag, selection, double-click workbench, and action icons on a single satellite node.
   */
  _bindSatelliteNodeCard(lanesRoot, satNode, node, nodeId) {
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

        if (node.groupId) {
          this._updateGroupFrameRealtime(lanesRoot, node.groupId, nodeId, finalX, finalY);
        }
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        if (hasMoved) {
          node.position = { x: finalX, y: finalY };
          if (node.groupId) {
            this._syncGroupBounds(node.groupId);
          }
          this._saveLayoutSettings();
          this.render(this.container);
          return;
        }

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
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });

    satNode.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      this.workbenchNodeId = nodeId;
      this.render(this.container);
    });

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
  },

  /**
   * Binds drag, resize, collapse, markdown edit, color cycling, and delete on a sticky note card.
   */
  _bindStickyNoteCard(noteCard, node, nodeId) {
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

    noteCard.querySelectorAll('[data-action="toggle-collapse-note"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!node.config) node.config = {};
        node.config.collapsed = !node.config.collapsed;
        this.render(this.container);
      });
    });

    noteCard.querySelectorAll('[data-action="toggle-edit-note"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        node._editing = !node._editing;
        this.render(this.container);
      });
    });

    noteCard.querySelectorAll('[data-action="dblclick-edit-note"]').forEach(el => {
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        node._editing = true;
        this.render(this.container);
      });
    });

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

    noteCard.querySelectorAll('.flow-note-textarea').forEach(ta => {
      ta.addEventListener('input', () => {
        if (!node.config) node.config = {};
        node.config.text = ta.value;
      });
      ta.addEventListener('blur', () => {
        this._saveLayoutSettings();
      });
    });

    noteCard.querySelectorAll('[data-action="cycle-note-color"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!node.config) node.config = {};
        const currIdx = STICKY_NOTE_COLORS.indexOf(node.config.color || 'amber');
        node.config.color = STICKY_NOTE_COLORS[(currIdx + 1) % STICKY_NOTE_COLORS.length];
        this.render(this.container);
      });
    });

    noteCard.querySelectorAll('[data-action="delete-node"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.flow = removeNode(this.flow, nodeId);
        if (this.selectedNodeId === nodeId) this.selectedNodeId = null;
        this.selectedNodeIds.delete(nodeId);
        this.render(this.container);
      });
    });
  },

  /**
   * Creates the 42x42 squircle drag-ghost element with ports and role styling for HTML5 drag-and-drop.
   */
  _createSquircleDragGhost(type) {
    const plugin = pluginRegistry.get(type);
    const category = plugin?.category || 'request';
    const icon = plugin?.icon || 'box';
    const isStart = type === 'flow.start';
    const isStop = type === 'flow.stop';
    const isHttp = type.startsWith('http.');
    const isTool = type.startsWith('extractor.') || type.startsWith('check.') || category === 'tools';

    const roleClass = this._resolveDragGhostRoleClass(type);
    const wrapper = document.createElement('div');
    wrapper.innerHTML = renderSquircleDragGhostTemplate({
      icon,
      roleClass,
      showInPort: !isStart && !isTool,
      showOutPort: !isStop && !isTool,
      showBottomDiamond: isHttp,
      showTopDiamond: isTool
    });
    const ghost = wrapper.firstElementChild;
    if (!ghost) return null;

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons({ root: ghost });
    }

    return ghost;
  },

  /**
   * Maps a plugin node type to its drag-ghost CSS role modifier class.
   */
  _resolveDragGhostRoleClass(type) {
    if (type.startsWith('http.')) return 'flow-drag-ghost--http';
    if (type === 'flow.if') return 'flow-drag-ghost--if';
    if (type === 'flow.start') return 'flow-drag-ghost--start';
    if (type === 'flow.stop') return 'flow-drag-ghost--stop';
    if (type === 'timing.think') return 'flow-drag-ghost--timing';
    if (type === 'flow.transaction') return 'flow-drag-ghost--transaction';
    if (type.startsWith('extractor.')) return 'flow-drag-ghost--extractor';
    if (type.startsWith('check.')) return 'flow-drag-ghost--check';
    return '';
  },

  /**
   * Searches for a node by ID across all flow sections.
   */
  _findNodeByIdInAllSections(nodeId) {
    if (!nodeId || !this.flow) return null;
    const res = findNodeById(this.flow, nodeId);
    return res ? res.node : null;
  },

  /**
   * Searches for a node by ID in the currently active phase section (including nested slots).
   */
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
};
