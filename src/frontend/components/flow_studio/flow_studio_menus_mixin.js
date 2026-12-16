/**
 * flow_studio_menus_mixin.js
 * Node context menu, node manipulation actions (duplicate, rename, group, select all),
 * canvas zoom/fit controls, and quick-add step picker.
 */

import { renderNodeContextMenuTemplate, renderQuickAddPickerTemplate } from './flow_canvas.template.js?v=20261127d';
import { pluginRegistry } from '@shared/flow/plugins/plugin_registry.js';
import { removeNode, insertNode } from '@shared/flow/ir/ir_model.js';

export const flowStudioMenusMixin = {
  /**
   * Opens the node context menu at canvas coordinates (posX, posY).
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

    menuEl.querySelectorAll('[data-menu-action]').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = item.getAttribute('data-menu-action');
        this._closeNodeContextMenu();
        this._handleNodeMenuAction(action, nodeId);
      });
    });
  },

  /**
   * Removes any currently open node context menu from the DOM.
   */
  _closeNodeContextMenu() {
    const existing = this.container.querySelector('#flow-node-context-menu');
    if (existing) existing.remove();
  },

  /**
   * Dispatches a selected action from the node context menu.
   */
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
        const { x, y } = this._computeQuickAddAnchorPosition(node, nodeId);
        this._openQuickAddPicker(nodeId, x, y, 'inside');
        break;
      }
      case 'add-step-outside': {
        const { x, y } = this._computeQuickAddAnchorPosition(node, nodeId);
        this._openQuickAddPicker(nodeId, x, y, 'outside');
        break;
      }
      case 'add-node-note':
      case 'edit-node-note':
        this.openNoteNodeId = nodeId;
        this.editingNoteNodeId = nodeId;
        this.render(this.container);
        break;
      case 'delete-node-note':
        delete node.note;
        if (this.openNoteNodeId === nodeId) this.openNoteNodeId = null;
        this.render(this.container);
        if (window.app?.appHeader) {
          window.app.appHeader.showMessage('Notiz entfernt.', 'info', 2000);
        }
        break;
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
  },

  /**
   * Computes canvas coordinates to anchor the quick-add picker next to a node's '+' trigger.
   */
  _computeQuickAddAnchorPosition(node, nodeId) {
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
    return { x, y };
  },

  /**
   * Deep-clones a node in the current phase and places it to the right of the source node.
   */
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
  },

  /**
   * Opens an inline prompt to rename the specified node.
   */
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
  },

  /**
   * Groups the target node (or all currently selected nodes) into a new visual transaction group.
   */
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
  },

  /**
   * Marks all nodes in the active phase section.
   */
  _selectAllNodes() {
    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    this.markedNodeIds = new Set(nodes.map(n => n.id));
    this._renderCanvasLanes();
  },

  /**
   * Adjusts canvas zoom by delta within [0.35, 2.0].
   */
  _zoomCanvas(delta) {
    const current = this.canvasZoom || 1.0;
    const next = Math.max(0.35, Math.min(2.0, Math.round((current + delta) * 100) / 100));
    this._applyCanvasZoom(next);
  },

  /**
   * Applies the given CSS transform scale to the canvas plane.
   */
  _applyCanvasZoom(scale) {
    this.canvasZoom = scale;
    const plane = this.container.querySelector('#flow-canvas-plane');
    if (plane) {
      plane.style.transform = `scale(${this.canvasZoom})`;
      plane.style.transformOrigin = '0 0';
    }
  },

  /**
   * Computes a zoom factor and scroll position that fits all active-phase nodes into the viewport.
   */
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
  },

  /**
   * Opens the quick-add step picker anchored at (posX, posY) for a source node.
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
          b.classList.toggle('is-active', b.getAttribute('data-scope') === currentScope);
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
  },

  /**
   * Removes any currently open quick-add picker from the DOM.
   */
  _closeQuickAddPicker() {
    const existing = this.container.querySelector('#flow-quick-add-picker');
    if (existing) existing.remove();
  },

  /**
   * Instantiates and wires a new step (or transaction group with initial HTTP request) after srcNodeId.
   */
  _addNextStepFromPlugin(srcNodeId, pluginType, targetScope = 'inside') {
    const srcNode = this._findNodeInCurrentPhase(srcNodeId);
    if (!srcNode) return;
    const plugin = pluginRegistry.get(pluginType) || pluginRegistry.all()[0];
    if (!plugin) return;

    const nodes = this.flow?.sections?.[this.activePhaseTab] || [];
    const isInTransaction = Boolean(srcNode.groupId);
    const stayInside = isInTransaction && targetScope === 'inside';

    if (pluginType === 'flow.transaction') {
      const httpPlugin = pluginRegistry.get('http.request') || pluginRegistry.all()[0];
      if (!this.flow.groups) this.flow.groups = [];
      const grpId = 'grp_' + Math.random().toString(36).substring(2, 6);
      const grpIndex = this.flow.groups.length + 1;
      const newGroupName = `0${grpIndex}_Transaktion`;

      let startX = (srcNode.position?.x ?? 60) + 160;
      const startY = srcNode.position?.y ?? 80;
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
    const newPosY = srcNode.position?.y ?? 80;

    let targetGroupId;
    if (stayInside) {
      targetGroupId = srcNode.groupId;
    } else if (isInTransaction && targetScope === 'outside') {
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
    if (targetGroupId) {
      this._updateGroupBounds(targetGroupId);
    }

    this.selectedNodeId = newNode.id;
    this.render(this.container);

    if (window.app?.appHeader) {
      const msg = targetGroupId
        ? `Schritt "${plugin.title}" in Transaktion hinzugefügt (Rahmen erweitert).`
        : (isInTransaction
          ? `Schritt "${plugin.title}" nach Transaktion (außerhalb) fortgesetzt.`
          : `Schritt "${plugin.title}" hinzugefügt & verbunden.`);
      window.app.appHeader.showMessage(msg, 'success', 2200);
    }
  }
};
