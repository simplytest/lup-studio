/**
 * flow_studio_cards_events_mixin.js
 * Event handlers for flow cards, collapsed group proxies, visual group frames,
 * auto-layout arrangement, and group bounding-box synchronization.
 */

import { removeNode } from '@shared/flow/ir/ir_model.js';

/**
 * Registers temporary window mousemove/mouseup listeners for drag or resize operations.
 */
function bindWindowDrag(onMove, onUp) {
  const handleUp = (ev) => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', handleUp);
    onUp(ev);
  };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', handleUp);
}

/**
 * Computes the padded bounding box enclosing all member nodes of a visual group.
 */
function computeGroupBounds(memberNodes, { movedNodeId = null, movedX = 0, movedY = 0, defaultW = 42, defaultH = 42, extraW = 30, extraH = 40 } = {}) {
  const posX = (n) => (n.id === movedNodeId ? movedX : (n.position?.x ?? 80));
  const posY = (n) => (n.id === movedNodeId ? movedY : (n.position?.y ?? 140));
  const minX = Math.min(...memberNodes.map(posX)) - 24;
  const minY = Math.min(...memberNodes.map(posY)) - 38;
  const maxX = Math.max(...memberNodes.map(n => posX(n) + (n.width || defaultW) + extraW)) + 24;
  const maxY = Math.max(...memberNodes.map(n => posY(n) + (n.height || defaultH) + extraH)) + 24;
  return { minX, minY, width: maxX - minX, height: maxY - minY };
}

export const flowStudioCardsEventsMixin = {
  /**
   * Binds click, drag, resize, inline form, and group-frame interactions for canvas cards.
   */
  _attachCanvasCardsAndGroups(lanesRoot, plane, nodes, nodeMap) {
    lanesRoot.querySelectorAll('.postman-flow-card').forEach((card, idx) => {
      const nodeId = card.getAttribute('data-node-id');
      if (card.classList.contains('flow-group-collapsed-card')) {
        this._bindCollapsedGroupProxyDrag(lanesRoot, card, nodeId, nodes);
        return;
      }

      const node = this._findNodeInCurrentPhase(nodeId) || nodeMap.get(nodeId);
      if (!node) return;

      this._bindFlowCardActions(card, node, nodeId);
      this._bindFlowCardDragAndSelect(lanesRoot, plane, card, node, nodeId);
      this._bindFlowCardCornerResizer(lanesRoot, card, node, nodeId, idx);

      if (node._expanded) {
        card.querySelector('.flow-card-popup-editor')?.addEventListener('mousedown', (e) => e.stopPropagation());
        this._attachInlineCardEvents(card, node);
      }
    });

    this._bindGroupFrameEvents(lanesRoot, nodes);
  },

  /**
   * Binds header dragging for a collapsed group proxy card and shifts all member nodes.
   */
  _bindCollapsedGroupProxyDrag(lanesRoot, card, nodeId, nodes) {
    const groupId = card.getAttribute('data-group-id');
    const group = (this.flow.groups || []).find(g => g.id === groupId);
    const memberNodes = nodes.filter(n => n.groupId === groupId);
    const header = card.querySelector('.flow-card-header');
    if (!header || !group) return;

    header.addEventListener('mousedown', (e) => {
      if (e.target.closest('[data-port-type], [data-action], button')) return;
      e.stopPropagation();
      this.selectedNodeId = nodeId;
      lanesRoot.querySelectorAll('.postman-flow-card').forEach(c => c.classList.remove('is-selected'));
      card.classList.add('is-selected');

      const { clientX: startMouseX, clientY: startMouseY } = e;
      const initX = parseInt(card.style.left, 10) || 80;
      const initY = parseInt(card.style.top, 10) || 140;
      let finalX = initX;
      let finalY = initY;

      bindWindowDrag(
        (ev) => {
          finalX = Math.max(20, Math.round((initX + (ev.clientX - startMouseX)) / 10) * 10);
          finalY = Math.max(20, Math.round((initY + (ev.clientY - startMouseY)) / 10) * 10);
          card.style.left = `${finalX}px`;
          card.style.top = `${finalY}px`;
          this._updateNodeWiresSvg(lanesRoot, `group_${groupId}`, finalX, finalY);
        },
        () => {
          const shiftX = finalX - initX;
          const shiftY = finalY - initY;
          group.position = { x: finalX, y: finalY };
          memberNodes.forEach(m => {
            const curX = m.position?.x ?? (80 + nodes.indexOf(m) * 360);
            const curY = m.position?.y ?? 140;
            m.position = { x: curX + shiftX, y: curY + shiftY };
          });
          this._saveLayoutSettings();
        }
      );
    });
  },

  /**
   * Binds card-local action controls (expand/collapse, workbench, satellites, run, disable, delete, method).
   */
  _bindFlowCardActions(card, node, nodeId) {
    card.querySelector('[data-action="toggle-expand"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      node._expanded = !node._expanded;
      this.selectedNodeId = nodeId;
      this.render(this.container);
    });

    card.querySelectorAll('[data-action="close-popup"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        node._expanded = false;
        this.render(this.container);
      });
    });

    card.querySelector('[data-action="toggle-editor-widescreen"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const popup = card.querySelector('.flow-card-popup-editor');
      if (!popup) return;
      const newW = popup.offsetWidth > 500 ? 380 : 640;
      popup.style.width = `${newW}px`;
      this.editorWidth = newW;
      node._editorWidth = newW;
      this._saveLayoutSettings();
    });

    card.querySelectorAll('[data-action="open-workbench"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.workbenchNodeId = nodeId;
        this.render(this.container);
      });
    });

    card.querySelector('[data-action="toggle-satellites"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      node._showSatellites = !(node._showSatellites !== false);
      this.render(this.container);
    });

    const bindSatelliteRemoval = (action, listKey) => {
      card.querySelectorAll(`[data-action="${action}"]`).forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const itemIdx = parseInt(btn.getAttribute('data-idx'), 10);
          if (node.config?.[listKey]) {
            node.config[listKey].splice(itemIdx, 1);
            this.render(this.container);
          }
        });
      });
    };
    bindSatelliteRemoval('remove-satellite-extractor', 'extract');
    bindSatelliteRemoval('remove-satellite-check', 'checks');

    card.querySelector('[data-action="delete-node"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.flow = removeNode(this.flow, nodeId);
      if (this.selectedNodeId === nodeId) this.selectedNodeId = null;
      this.render(this.container);
    });

    card.querySelector('[data-action="run-up-to-node"]')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      await this.runFlowUpTo(nodeId);
    });

    card.querySelector('[data-action="toggle-disable-node"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      node.disabled = !node.disabled;
      this.render(this.container);
    });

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
  },

  /**
   * Binds 2D canvas drag, click-to-select (single/multi), and double-click workbench opening on a card.
   */
  _bindFlowCardDragAndSelect(lanesRoot, plane, card, node, nodeId) {
    const dragHandle = card.querySelector('.flow-card-header') || card;
    if (!dragHandle || card.parentElement !== plane) return;

    dragHandle.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      this.workbenchNodeId = nodeId;
      this.render(this.container);
    });

    dragHandle.addEventListener('mousedown', (e) => {
      if (e.target.closest('[data-port-type], [data-action], input, select, button')) return;

      e.stopPropagation();
      const isMulti = e.shiftKey || e.metaKey || e.ctrlKey;
      const { clientX: startMouseX, clientY: startMouseY } = e;
      const initX = node.position?.x ?? (parseInt(card.style.left, 10) || 60);
      const initY = node.position?.y ?? (parseInt(card.style.top, 10) || 80);
      let finalX = initX;
      let finalY = initY;
      let hasMoved = false;

      bindWindowDrag(
        (ev) => {
          const dx = ev.clientX - startMouseX;
          const dy = ev.clientY - startMouseY;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasMoved = true;
          finalX = Math.max(20, Math.round((initX + dx) / 10) * 10);
          finalY = Math.max(20, Math.round((initY + dy) / 10) * 10);

          card.style.left = `${finalX}px`;
          card.style.top = `${finalY}px`;
          this._updateNodeWiresSvg(lanesRoot, nodeId, finalX, finalY);
          if (node.groupId) {
            this._updateGroupFrameRealtime(lanesRoot, node.groupId, nodeId, finalX, finalY);
          }
        },
        () => {
          if (hasMoved) {
            node.position = { x: finalX, y: finalY };
            if (node.groupId) this._syncGroupBounds(node.groupId);
            this._saveLayoutSettings();
            this.render(this.container);
            return;
          }

          if (isMulti) {
            if (this.selectedNodeIds.has(nodeId)) this.selectedNodeIds.delete(nodeId);
            else this.selectedNodeIds.add(nodeId);
          } else {
            this.selectedNodeIds.clear();
            this.selectedNodeIds.add(nodeId);
          }
          this.selectedNodeId = nodeId;
          this._renderCanvasLanes();
        }
      );
    });
  },

  /**
   * Binds bottom-right corner resizing for a flow card.
   */
  _bindFlowCardCornerResizer(lanesRoot, card, node, nodeId, idx) {
    const cardResizer = card.querySelector('.flow-card-corner-resizer');
    if (!cardResizer) return;

    cardResizer.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const { clientX: startMouseX, clientY: startMouseY } = e;
      const { offsetWidth: startW, offsetHeight: startH } = card;
      const initX = node.position?.x ?? (80 + idx * 360);
      const initY = node.position?.y ?? 140;

      bindWindowDrag(
        (ev) => {
          ev.preventDefault();
          const finalW = Math.max(160, Math.min(850, startW + (ev.clientX - startMouseX)));
          const finalH = Math.max(34, Math.min(650, startH + (ev.clientY - startMouseY)));
          card.style.width = `${finalW}px`;
          card.setAttribute('data-card-width', finalW);
          node.width = finalW;
          if (node._expanded || finalH > 38) {
            card.style.height = `${finalH}px`;
            node.height = finalH;
          }
          this._updateNodeWiresSvg(lanesRoot, nodeId, initX, initY);
        },
        () => this._saveLayoutSettings()
      );
    });
  },

  /**
   * Binds group frame resize, collapse/expand, ungroup, rename, and group-header drag.
   */
  _bindGroupFrameEvents(lanesRoot, nodes) {
    lanesRoot.querySelectorAll('.flow-group-corner-resizer').forEach(resizer => {
      resizer.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const gid = resizer.getAttribute('data-group-id');
        const group = (this.flow.groups || []).find(g => g.id === gid);
        const frame = resizer.closest('.flow-visual-group-frame');
        if (!group || !frame) return;

        const { clientX: startX, clientY: startY } = e;
        const { offsetWidth: startW, offsetHeight: startH } = frame;

        bindWindowDrag(
          (ev) => {
            ev.preventDefault();
            const newW = Math.max(180, startW + (ev.clientX - startX));
            const newH = Math.max(70, startH + (ev.clientY - startY));
            frame.style.width = `${newW}px`;
            frame.style.height = `${newH}px`;
            group.width = newW;
            group.height = newH;
          },
          () => this._saveLayoutSettings()
        );
      });
    });

    lanesRoot.querySelectorAll('[data-action="toggle-group-collapse"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const gid = btn.getAttribute('data-group-id');
        const grp = (this.flow.groups || []).find(g => g.id === gid);
        if (!grp) return;
        grp.collapsed = !grp.collapsed;
        if (grp.collapsed) {
          const members = (this.flow.sections[this.activePhaseTab] || []).filter(n => n.groupId === gid);
          if (members.length > 0) {
            grp.position = {
              x: Math.min(...members.map(n => n.position?.x ?? 80)),
              y: Math.min(...members.map(n => n.position?.y ?? 140))
            };
          }
        }
        this._saveLayoutSettings();
        this.render(this.container);
      });
    });

    lanesRoot.querySelectorAll('[data-action="ungroup-nodes"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const gid = btn.getAttribute('data-group-id');
        for (const n of nodes) {
          if (n.groupId === gid) delete n.groupId;
        }
        if (this.flow.groups) {
          this.flow.groups = this.flow.groups.filter(g => g.id !== gid);
        }
        this.render(this.container);
      });
    });

    lanesRoot.querySelectorAll('[data-action="rename-group"]').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const gid = inp.getAttribute('data-group-id');
        const grp = (this.flow.groups || []).find(g => g.id === gid);
        if (grp) grp.name = e.target.value;
      });
    });

    lanesRoot.querySelectorAll('.flow-visual-group-header').forEach(header => {
      header.addEventListener('mousedown', (e) => {
        if (e.target.closest('[data-action], input, button')) return;
        e.stopPropagation();
        const gid = header.getAttribute('data-group-id');
        const memberNodes = nodes.filter(n => n.groupId === gid);
        if (memberNodes.length === 0) return;

        const { clientX: startX, clientY: startY } = e;
        const initialPositions = memberNodes.map(n => ({
          node: n,
          x: n.position?.x ?? (80 + nodes.indexOf(n) * 360),
          y: n.position?.y ?? 140
        }));

        bindWindowDrag(
          (ev) => {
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

            const frameEl = header.closest('.flow-visual-group-frame');
            if (frameEl) {
              frameEl.style.left = `${Math.min(...initialPositions.map(i => i.node.position.x)) - 16}px`;
              frameEl.style.top = `${Math.min(...initialPositions.map(i => i.node.position.y)) - 36}px`;
            }
          },
          () => this._saveLayoutSettings()
        );
      });
    });
  },

  /**
   * Arranges all nodes of the active phase in a compact multi-row grid and ensures sequential wires.
   */
  autoLayoutNodes(itemsPerRow) {
    if (!this.flow || !this.flow.sections) return;
    const nodes = this.flow.sections[this.activePhaseTab] || [];
    if (nodes.length === 0) return;

    if (!itemsPerRow) {
      const vpWidth = this.container.querySelector('#flow-canvas-viewport')?.clientWidth || 1150;
      itemsPerRow = Math.max(4, Math.min(8, Math.floor((vpWidth - 60) / 160)));
    }

    nodes.forEach((node, idx) => {
      node.position = {
        x: 60 + (idx % itemsPerRow) * 160,
        y: 80 + Math.floor(idx / itemsPerRow) * 110
      };
      node.width = 42;
      node.height = 42;
    });

    for (let i = 0; i < nodes.length - 1; i++) {
      if (!Array.isArray(nodes[i].wires) || nodes[i].wires.length === 0) {
        nodes[i].wires = [[]];
      }
      if (nodes[i].type !== 'flow.if' && (!nodes[i].wires[0] || nodes[i].wires[0].length === 0)) {
        nodes[i].wires[0] = [nodes[i + 1].id];
      }
    }

    if (Array.isArray(this.flow.groups)) {
      this.flow.groups.forEach(g => {
        if ((g.section || 'action') !== this.activePhaseTab) return;
        const memberNodes = nodes.filter(n => n.groupId === g.id);
        if (memberNodes.length === 0) return;
        const minX = Math.min(...memberNodes.map(n => n.position.x));
        const maxX = Math.max(...memberNodes.map(n => n.position.x + 42));
        const minY = Math.min(...memberNodes.map(n => n.position.y));
        const maxY = Math.max(...memberNodes.map(n => n.position.y + 75));
        g.position = { x: Math.max(20, minX - 16), y: Math.max(40, minY - 36) };
        g.width = Math.max(140, maxX - minX + 32);
        g.height = Math.max(80, maxY - minY + 48);
      });
    }

    this._saveLayoutSettings();
    this.render(this.container);
    window.app?.appHeader?.showMessage(`Knoten im kompakten Raster (${itemsPerRow} Spalten) angeordnet und verbunden.`, 'success', 2500);
  },

  /**
   * Adjusts a visual group frame's bounding box in real time while a member node is dragged.
   */
  _updateGroupFrameRealtime(lanesRoot, groupId, movedNodeId, movedX, movedY) {
    if (!groupId) return;
    const frameEl = lanesRoot.querySelector(`.flow-visual-group-frame[data-group-id="${groupId}"]`);
    if (!frameEl) return;

    const memberNodes = (this.flow?.sections?.[this.activePhaseTab] || []).filter(n => n.groupId === groupId);
    if (memberNodes.length === 0) return;

    const bounds = computeGroupBounds(memberNodes, { movedNodeId, movedX, movedY });
    frameEl.style.left = `${bounds.minX}px`;
    frameEl.style.top = `${bounds.minY}px`;
    frameEl.style.width = `${Math.max(bounds.width, 220)}px`;
    frameEl.style.height = `${Math.max(bounds.height, 90)}px`;
  },

  /**
   * Recomputes and stores a group's final position and dimensions after member moves.
   */
  _syncGroupBounds(groupId) {
    if (!groupId || !Array.isArray(this.flow?.groups)) return;
    const grp = this.flow.groups.find(g => g.id === groupId);
    if (!grp) return;

    const memberNodes = (this.flow?.sections?.[this.activePhaseTab] || []).filter(n => n.groupId === groupId);
    if (memberNodes.length === 0) return;

    const bounds = computeGroupBounds(memberNodes);
    grp.position = { x: bounds.minX, y: bounds.minY };
    grp.width = Math.max(bounds.width, 220);
    grp.height = Math.max(bounds.height, 90);
  },

  /**
   * Expands a visual group frame's stored dimensions to enclose all member nodes and persists layout.
   */
  _updateGroupBounds(groupId) {
    if (!this.flow || !Array.isArray(this.flow.groups)) return;
    const group = this.flow.groups.find(g => g.id === groupId);
    if (!group) return;

    const memberNodes = (this.flow.sections?.[this.activePhaseTab] || []).filter(n => n.groupId === groupId);
    if (memberNodes.length === 0) return;

    const bounds = computeGroupBounds(memberNodes, { defaultW: 120, defaultH: 75, extraW: 0, extraH: 0 });
    group.position = { x: bounds.minX, y: bounds.minY };
    group.width = Math.max(group.width || 0, bounds.width, 220);
    group.height = Math.max(group.height || 0, bounds.height, 90);
    this._saveLayoutSettings();
  }
};
