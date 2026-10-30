/**
 * flow_studio_dnd_mixin.js
 * Drag & Drop-, Drahtzieh- und Splitter-Logik für das Flow Studio (AGENTS.md Regel 1 & 4).
 * Modularisiert für saubere Dateigrößen und Wartbarkeit.
 */

import { createBezierWirePath, createVerticalAttachmentPath } from './flow_canvas.template.js';
import { pluginRegistry } from '../../../shared/flow/plugins/plugin_registry.js';
import { insertNode } from '../../../shared/flow/ir/ir_model.js';

export const flowStudioDndMixin = {
  /**
   * Bindet Drahtzieh-Events (Wires) von Ausgangs- zu Eingangs-Ports (inkl. Rauten-Ports)
   */
  _attachCanvasWires(lanesRoot, plane, nodes, nodeMap) {
    lanesRoot.querySelectorAll('[data-port-type="out"], [data-port-type="diamond"], .flow-satellite-port--top').forEach(outPort => {
      outPort.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();

        const srcNodeId = outPort.getAttribute('data-node-id');
        const isSatelliteTop = outPort.classList.contains('flow-satellite-port--top');
        const portIdx = parseInt(outPort.getAttribute('data-port-index') || (isSatelliteTop ? '1' : '0'), 10);
        const isDiamond = outPort.getAttribute('data-port-type') === 'diamond' || isSatelliteTop;
        const planeRect = plane.getBoundingClientRect();
        const portRect = outPort.getBoundingClientRect();
        const startX = portRect.left + portRect.width / 2 - planeRect.left;
        const startY = portRect.top + portRect.height / 2 - planeRect.top;

        const draftWire = lanesRoot.querySelector('#flow-draft-wire');
        if (draftWire) {
          draftWire.style.display = 'block';
          if (isDiamond) {
            draftWire.setAttribute('stroke-dasharray', '5 4');
            draftWire.setAttribute('stroke', '#10b981');
          } else {
            draftWire.setAttribute('stroke-dasharray', 'none');
            draftWire.setAttribute('stroke', '#14b8a6');
          }
        }

        const onMouseMove = (ev) => {
          if (!draftWire) return;
          let curX = ev.clientX - planeRect.left;
          let curY = ev.clientY - planeRect.top;

          // Magnetischer Snap auf Eingangs-Ports in der Nähe
          const elemBelow = document.elementFromPoint(ev.clientX, ev.clientY);
          const inPort = elemBelow?.closest('[data-port-type="in"]') || elemBelow?.closest('.flow-satellite-node');
          if (inPort) {
            const inRect = inPort.getBoundingClientRect();
            curX = inRect.left + inRect.width / 2 - planeRect.left;
            curY = inRect.top + inRect.height / 2 - planeRect.top;
          }

          draftWire.setAttribute('d', isDiamond ? createVerticalAttachmentPath(startX, startY, curX, curY) : createBezierWirePath(startX, startY, curX, curY));
        };

        const onMouseUp = (ev) => {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
          if (draftWire) draftWire.style.display = 'none';

          const elemBelow = document.elementFromPoint(ev.clientX, ev.clientY);

          if (isSatelliteTop) {
            // Vom oberen Rauten-Port des Satelliten nach oben zum übergeordneten Schritt gezogen!
            const parentCard = elemBelow?.closest('.postman-flow-card');
            if (parentCard) {
              const parentId = parentCard.getAttribute('data-node-id');
              if (parentId && parentId !== srcNodeId) {
                const parentNode = nodeMap.get(parentId);
                const satNode = nodeMap.get(srcNodeId);
                if (parentNode) {
                  if (!Array.isArray(parentNode.wires)) parentNode.wires = [[]];
                  const isCheck = satNode?.type?.startsWith('check.');
                  const pIdx = isCheck ? 2 : 1;
                  while (parentNode.wires.length <= pIdx) parentNode.wires.push([]);
                  if (!parentNode.wires[pIdx].includes(srcNodeId)) {
                    parentNode.wires[pIdx].push(srcNodeId);
                    this.render(this.container);
                  }
                }
              }
            }
            return;
          }
          const inPort = elemBelow?.closest('[data-port-type="in"]') || elemBelow?.closest('.flow-satellite-node');
          if (inPort) {
            let tgtNodeId = inPort.getAttribute('data-node-id');
            if (tgtNodeId && tgtNodeId !== srcNodeId) {
              if (tgtNodeId.startsWith('group_')) {
                const gid = tgtNodeId.replace('group_', '');
                const firstMember = (this.flow.sections[this.activePhaseTab] || []).find(n => n.groupId === gid);
                if (firstMember) tgtNodeId = firstMember.id;
              }

              let srcNode = nodeMap.get(srcNodeId);
              if (!srcNode && srcNodeId.startsWith('group_')) {
                const gid = srcNodeId.replace('group_', '');
                const memberList = (this.flow.sections[this.activePhaseTab] || []).filter(n => n.groupId === gid);
                if (memberList.length > 0) srcNode = memberList[memberList.length - 1];
              }

              if (srcNode && tgtNodeId !== srcNode.id) {
                if (!Array.isArray(srcNode.wires)) {
                  srcNode.wires = srcNode.type === 'flow.if' ? [[], []] : [[]];
                }
                while (srcNode.wires.length <= portIdx) srcNode.wires.push([]);
                if (!srcNode.wires[portIdx].includes(tgtNodeId)) {
                  srcNode.wires[portIdx].push(tgtNodeId);
                  this.render(this.container);
                }
              }
            }
          }
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      });
    });
  },

  // Wires löschen per Mülleimer-Icon (oder Klick)
  _attachWireClickRemoval(lanesRoot, nodeMap) {
    lanesRoot.querySelectorAll('.flow-wire-group').forEach(wireGroup => {
      wireGroup.addEventListener('click', (e) => {
        const trashBtn = e.target.closest('[data-action="delete-wire"]');
        // Wenn ein Mülleimer vorhanden ist: Nur löschen wenn der Mülleimer angeklickt wird (verhindert versehentliches Löschen)
        if (!trashBtn && wireGroup.querySelector('[data-action="delete-wire"]')) {
          return;
        }

        e.stopPropagation();
        e.preventDefault();

        const fromId = wireGroup.getAttribute('data-wire-from');
        const portIdx = parseInt(wireGroup.getAttribute('data-wire-port') || '0', 10);
        const toId = wireGroup.getAttribute('data-wire-to');
        
        let srcNode = nodeMap.get(fromId);
        if (!srcNode && fromId.startsWith('group_')) {
          const gid = fromId.replace('group_', '');
          const memberList = (this.flow.sections[this.activePhaseTab] || []).filter(n => n.groupId === gid);
          if (memberList.length > 0) srcNode = memberList[memberList.length - 1];
        }

        if (srcNode && Array.isArray(srcNode.wires) && srcNode.wires[portIdx]) {
          srcNode.wires[portIdx] = srcNode.wires[portIdx].filter(id => id !== toId && (!toId.startsWith('group_') || nodeMap.get(id)?.groupId !== toId.replace('group_', '')));
          this._saveLayoutSettings();
          this.render(this.container);
          if (window.app?.appHeader) {
            window.app.appHeader.showMessage('Verbindung entfernt', 'info', 1800);
          }
        }
      });
    });
  },

  /**
   * Bindet Drag & Drop aus der Palette frei auf das 2D-Canvas
   */
  _attachCanvasDrop(plane) {
    if (!plane) return;

    plane.addEventListener('dragover', (e) => {
      e.preventDefault();
      plane.classList.add('is-drag-over');
    });

    plane.addEventListener('dragleave', (e) => {
      if (!plane.contains(e.relatedTarget)) {
        plane.classList.remove('is-drag-over');
      }
    });

    plane.addEventListener('drop', (e) => {
      e.preventDefault();
      plane.classList.remove('is-drag-over');
      const raw = e.dataTransfer.getData('application/json');
      if (!raw) return;
      let data;
      try { data = JSON.parse(raw); } catch (_) { return; }

      if (data.source === 'palette') {
        const plugin = pluginRegistry.get(data.type);
        if (plugin) {
          const planeRect = plane.getBoundingClientRect();
          const dropX = Math.max(20, Math.round((e.clientX - planeRect.left - 21) / 10) * 10);
          const dropY = Math.max(20, Math.round((e.clientY - planeRect.top - 21) / 10) * 10);

          const isNote = plugin.type === 'flow.note';
          const newNode = {
            id: isNote ? `n_note_${Math.random().toString(36).substring(2, 6)}` : `n_${Math.random().toString(36).substring(2, 6)}`,
            type: plugin.type,
            name: plugin.title,
            config: plugin.defaults(),
            position: { x: dropX, y: dropY },
            width: isNote ? 320 : undefined,
            height: isNote ? 220 : undefined,
            wires: isNote ? [] : (plugin.type === 'flow.if' ? [[], []] : [[]])
          };

          this.flow = insertNode(this.flow, newNode, { section: this.activePhaseTab });
          this.selectedNodeId = newNode.id;
          this.render(this.container);
        }
      }
    });
  },

  /**
   * Aktualisiert Wires-Pfade in Echtzeit während eine Node verschoben wird (60fps)
   */
  _updateNodeWiresSvg(lanesRoot, movedNodeId, newX, newY) {
    const nodes = this.flow.sections[this.activePhaseTab] || [];
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const cardWidth = 190;

    const getNodePos = (id, isSource, portIdx = 0) => {
      const movedNode = id === movedNodeId ? (nodeMap.get(id) || this._findNodeInCurrentPhase?.(id)) : null;
      const isMovedTool = movedNode?.type?.startsWith('extractor.') || movedNode?.type?.startsWith('check.') || movedNode?.category === 'tools';

      if (id === movedNodeId) {
        if (id.startsWith('group_')) {
          const grpId = id.replace('group_', '');
          const grp = (this.flow.groups || []).find(g => g.id === grpId);
          const w = grp?.collapsed ? 190 : (grp?.width || 215);
          return isSource ? { x: newX + w, y: newY + 19 } : { x: newX, y: newY + 19 };
        }
        if (isMovedTool) {
          return isSource
            ? { x: newX + 21, y: newY + 42 } // Ausgehend unten (Raute)
            : { x: newX + 21, y: newY };      // Eingehend oben (Raute)
        }
        const isIf = movedNode?.type === 'flow.if';
        if (isSource) {
          if (portIdx > 0 && !isIf) return { x: newX + 21, y: newY + 42 };
          const py = isIf ? (portIdx === 0 ? newY + 14 : newY + 28) : (newY + 28);
          return { x: newX + 42, y: py };
        } else {
          return { x: newX, y: newY + 21 };
        }
      }

      if (id.startsWith('group_')) {
        const cardEl = lanesRoot.querySelector(`.postman-flow-card[data-node-id="${id}"]`);
        const grpId = id.replace('group_', '');
        const grp = (this.flow.groups || []).find(g => g.id === grpId);
        const x = cardEl ? (parseInt(cardEl.style.left, 10) || 80) : 80;
        const y = cardEl ? (parseInt(cardEl.style.top, 10) || 140) : 140;
        const w = grp?.width || (cardEl ? cardEl.offsetWidth : 215);
        return isSource ? { x: x + w, y: y + 28 } : { x, y: y + 28 };
      }

      const n = nodeMap.get(id);
      if (!n) return null;
      const idx = nodes.indexOf(n);
      const x = n.position?.x ?? (60 + (idx % 6) * 160);
      const y = n.position?.y ?? (80 + Math.floor(idx / 6) * 110);
      const isTool = n.type?.startsWith('extractor.') || n.type?.startsWith('check.') || n.category === 'tools';
      const isIf = n.type === 'flow.if';

      if (isSource) {
        if (portIdx > 0 && !isIf) return { x: x + 21, y: y + 42 };
        const py = isIf ? (portIdx === 0 ? y + 14 : y + 28) : (y + 21);
        return { x: x + 42, y: py };
      } else {
        if (isTool) return { x: x + 21, y };
        return { x, y: y + 21 };
      }
    };

    lanesRoot.querySelectorAll('.flow-wire-group').forEach(group => {
      const fromId = group.getAttribute('data-wire-from');
      const toId = group.getAttribute('data-wire-to');
      const portIdx = parseInt(group.getAttribute('data-wire-port') || '0', 10);

      if (fromId === movedNodeId || toId === movedNodeId) {
        const src = getNodePos(fromId, true, portIdx);
        const tgt = getNodePos(toId, false, 0);
        if (src && tgt) {
          const isAttachment = group.classList.contains('flow-wire-group--attachment');
          const d = isAttachment
            ? createVerticalAttachmentPath(src.x, src.y, tgt.x, tgt.y)
            : createBezierWirePath(src.x, src.y, tgt.x, tgt.y);
          group.querySelectorAll('path').forEach(p => p.setAttribute('d', d));

          const pill = group.querySelector('.flow-wire-pill-bg');
          const text = group.querySelector('.flow-wire-pill-text');
          const trashBtn = group.querySelector('.flow-wire-trash-btn');
          const midX = (src.x + tgt.x) / 2;
          const midY = (src.y + tgt.y) / 2;
          if (pill) pill.setAttribute('x', midX - 18);
          if (pill) pill.setAttribute('y', midY + (isAttachment ? -7 : -14));
          if (text) text.setAttribute('x', midX);
          if (text) text.setAttribute('y', midY + (isAttachment ? 4 : -3));
          if (trashBtn) trashBtn.setAttribute('transform', `translate(${midX}, ${midY})`);
        }
      }
    });
  },

  /**
   * Initialisiert Splitter (Palette Breitenanpassung per Drag)
   */
  _initSplitters() {
    const palSplitter = this.container.querySelector('#flow-palette-splitter');
    const palContainer = this.container.querySelector('#flow-palette-container');
    if (palSplitter && palContainer && !this.paletteCollapsed) {
      palSplitter.onmousedown = (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = palContainer.offsetWidth;
        palSplitter.classList.add('is-dragging');
        document.body.style.cursor = 'ew-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (ev) => {
          const diff = startX - ev.clientX;
          const newWidth = Math.max(180, Math.min(startWidth + diff, 480));
          palContainer.style.width = `${newWidth}px`;
          this.paletteWidth = newWidth;
        };

        const onMouseUp = () => {
          palSplitter.classList.remove('is-dragging');
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          this._saveLayoutSettings();
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      };
    }
  }
};
