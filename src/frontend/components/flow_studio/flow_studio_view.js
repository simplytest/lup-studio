/**
 * flow_studio_view.js
 * Controller für das Flow Studio (AGENTS.md Regel 1, 3 & 4).
 * Reiner Controller ohne Inline-HTML.
 * Verwaltet Splitter-Drag-Events, Sektions-Einklappen (Accordion), Layout-Persistenz und Orientierung.
 */

import { renderFlowStudioViewTemplate } from './flow_studio_view.template.js';
import { renderFlowCanvasLanesTemplate, createBezierWirePath } from './flow_canvas.template.js';
import { pluginRegistry } from '../../../shared/flow/plugins/plugin_registry.js';
import { registerBuiltinPlugins } from '../../../shared/flow/plugins/index.js';
import { createEmptyFlow, insertNode, updateNodeConfig, findNodeById, removeNode, moveNode } from '../../../shared/flow/ir/ir_model.js';
import { validateFlow } from '../../../shared/flow/ir/ir_validate.js';
import { compileFlowToK6 } from '../../../shared/flow/compile/k6_compiler.js';

export class FlowStudioView {
  constructor() {
    registerBuiltinPlugins();

    // Persistenz des Layouts & Breiten gemäß Spezifikation §10.1 & AGENTS.md
    const savedLayout = this._loadLayoutSettings();
    this.paletteWidth = savedLayout.paletteWidth || 260;
    this.paletteCollapsed = Boolean(savedLayout.paletteCollapsed);
    this.activePhaseTab = savedLayout.activePhaseTab || 'action'; // 'action' | 'init' | 'finish'

    this.activeTab = 'flow';
    this.selectedNodeId = null;
    this.paletteFilterQuery = '';
    this.collapsedPaletteCategories = new Set();
    this.flow = this._createDemoFlow();
    this.container = null;
  }

  render(container) {
    this.container = container;
    const categories = pluginRegistry.getPaletteCategories();
    const issues = validateFlow(this.flow);
    const selectedNode = this.selectedNodeId ? findNodeById(this.flow, this.selectedNodeId)?.node : null;

    let k6PreviewCode = '';
    if (this.activeTab === 'k6') {
      try {
        k6PreviewCode = compileFlowToK6(this.flow);
      } catch (err) {
        k6PreviewCode = `// Fehler bei der k6-Generierung:\n// ${err.message}`;
      }
    }

    this.container.innerHTML = renderFlowStudioViewTemplate({
      flowName: this.flow.meta?.name || 'Flow',
      categories,
      activeTab: this.activeTab,
      k6PreviewCode,
      issues,
      paletteCollapsed: this.paletteCollapsed,
      paletteWidth: this.paletteWidth
    });

    this._renderCanvasLanes();
    this._attachEvents();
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
      activePhaseTab: this.activePhaseTab,
      testdataList: this.flow.testdata || []
    });

    const plane = lanesRoot.querySelector('#flow-canvas-plane');
    const nodes = this.flow.sections[this.activePhaseTab] || [];
    const nodeMap = new Map(nodes.map(n => [n.id, n]));

    // 1. Postman Flow Cards: Klick, Toggle Expand, Löschen & Header Dragging
    lanesRoot.querySelectorAll('.postman-flow-card').forEach((card, idx) => {
      const nodeId = card.getAttribute('data-node-id');
      const node = nodeMap.get(nodeId);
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

      // Header Dragging auf dem 2D-Canvas
      const header = card.querySelector('.flow-card-header');
      if (header) {
        header.addEventListener('mousedown', (e) => {
          // Ignorieren falls auf Port, Button oder Eingabefeld geklickt wurde
          if (e.target.closest('[data-port-type]') || e.target.closest('[data-action]') || e.target.closest('input') || e.target.closest('select') || e.target.closest('button')) {
            return;
          }

          e.stopPropagation();
          this.selectedNodeId = nodeId;
          lanesRoot.querySelectorAll('.postman-flow-card').forEach(c => c.classList.remove('is-selected'));
          card.classList.add('is-selected');

          const startMouseX = e.clientX;
          const startMouseY = e.clientY;
          const initX = node.position?.x ?? (80 + idx * 360);
          const initY = node.position?.y ?? 140;
          let finalX = initX;
          let finalY = initY;

          const onMouseMove = (ev) => {
            const dx = ev.clientX - startMouseX;
            const dy = ev.clientY - startMouseY;
            // 10px Raster-Snapping
            finalX = Math.max(20, Math.round((initX + dx) / 10) * 10);
            finalY = Math.max(20, Math.round((initY + dy) / 10) * 10);

            card.style.left = `${finalX}px`;
            card.style.top = `${finalY}px`;

            // Wires in Echtzeit mitbewegen
            this._updateNodeWiresSvg(lanesRoot, nodeId, finalX, finalY);
          };

          const onMouseUp = () => {
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            node.position = { x: finalX, y: finalY };
            this._saveLayoutSettings();
          };

          window.addEventListener('mousemove', onMouseMove);
          window.addEventListener('mouseup', onMouseUp);
        });
      }

      // Inline-Formular-Events falls Karte aufgeklappt ist
      if (node._expanded) {
        const popupEditor = card.querySelector('.flow-card-popup-editor');
        if (popupEditor) {
          popupEditor.addEventListener('mousedown', (e) => {
            e.stopPropagation();
          });
        }
        this._attachInlineCardEvents(card, node);
      }
    });

    // 2. Interaktives Drahtziehen (Wire Dragging von Ausgangs-Port zu Eingangs-Port)
    lanesRoot.querySelectorAll('[data-port-type="out"]').forEach(outPort => {
      outPort.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();

        const srcNodeId = outPort.getAttribute('data-node-id');
        const portIdx = parseInt(outPort.getAttribute('data-port-index') || '0', 10);
        const planeRect = plane.getBoundingClientRect();
        const portRect = outPort.getBoundingClientRect();
        const startX = portRect.left + portRect.width / 2 - planeRect.left;
        const startY = portRect.top + portRect.height / 2 - planeRect.top;

        const draftWire = lanesRoot.querySelector('#flow-draft-wire');
        if (draftWire) draftWire.style.display = 'block';

        const onMouseMove = (ev) => {
          if (!draftWire) return;
          const curX = ev.clientX - planeRect.left;
          const curY = ev.clientY - planeRect.top;
          draftWire.setAttribute('d', createBezierWirePath(startX, startY, curX, curY));
        };

        const onMouseUp = (ev) => {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
          if (draftWire) draftWire.style.display = 'none';

          // Prüfen, ob über einem Eingangs-Port losgelassen wurde
          const elemBelow = document.elementFromPoint(ev.clientX, ev.clientY);
          const inPort = elemBelow?.closest('[data-port-type="in"]');
          if (inPort) {
            const tgtNodeId = inPort.getAttribute('data-node-id');
            if (tgtNodeId && tgtNodeId !== srcNodeId) {
              const srcNode = nodeMap.get(srcNodeId);
              if (srcNode) {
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

    // 3. Wires anklicken zum Löschen / Trennen
    lanesRoot.querySelectorAll('.flow-wire-group').forEach(wireGroup => {
      wireGroup.addEventListener('click', (e) => {
        e.stopPropagation();
        const fromId = wireGroup.getAttribute('data-wire-from');
        const portIdx = parseInt(wireGroup.getAttribute('data-wire-port') || '0', 10);
        const toId = wireGroup.getAttribute('data-wire-to');
        const srcNode = nodeMap.get(fromId);
        if (srcNode && Array.isArray(srcNode.wires) && srcNode.wires[portIdx]) {
          srcNode.wires[portIdx] = srcNode.wires[portIdx].filter(id => id !== toId);
          this.render(this.container);
        }
      });
    });

    // 4. Drop aus der linken Werkzeug-Palette frei auf das 2D-Canvas-Raster
    if (plane) {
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
            // Drop-Koordinaten mit 10px-Raster
            const dropX = Math.max(20, Math.round((e.clientX - planeRect.left) / 10) * 10);
            const dropY = Math.max(20, Math.round((e.clientY - planeRect.top) / 10) * 10);

            const newNode = {
              id: `n_${Math.random().toString(36).substring(2, 6)}`,
              type: plugin.type,
              name: plugin.title,
              config: plugin.defaults(),
              position: { x: dropX, y: dropY },
              wires: plugin.type === 'flow.if' ? [[], []] : [[]]
            };

            this.flow = insertNode(this.flow, newNode, { section: this.activePhaseTab });
            this.selectedNodeId = newNode.id;
            this.render(this.container);
          }
        }
      });
    }

    // 5. Phase Tab Klick (Run, Init, Finish)
    lanesRoot.querySelectorAll('[data-action="select-phase"]').forEach(btn => {
      btn.addEventListener('click', () => {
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
   * Bindet Formular-Events im aufgeklappten Postman-Flow-Kartenkörper
   */
  _attachInlineCardEvents(card, node) {
    // 1. Titel / Name
    const nameInput = card.querySelector('[data-field="node-name"]');
    if (nameInput) {
      nameInput.addEventListener('input', (e) => {
        node.name = e.target.value;
      });
      nameInput.addEventListener('change', () => {
        this.render(this.container);
      });
    }

    // 2. Tabs im Formular (Request / Headers / Extract / Checks)
    card.querySelectorAll('[data-insp-tab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        node._activeInspectorTab = tabBtn.getAttribute('data-insp-tab');
        this.render(this.container);
      });
    });

    // 3. HTTP Request
    if (node.type === 'http.request') {
      const methodSel = card.querySelector('#inp-req-method');
      if (methodSel) {
        methodSel.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          node.config.method = e.target.value;
          this.render(this.container);
        });
      }

      const urlInp = card.querySelector('#inp-req-url');
      if (urlInp) {
        urlInp.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          node.config.url = e.target.value;
          this.render(this.container);
        });
      }

      const bodyTypeSel = card.querySelector('#inp-req-body-type');
      const bodyWrap = card.querySelector('#inp-req-body-content-wrap');
      const bodyContent = card.querySelector('#inp-req-body-content');
      if (bodyTypeSel) {
        bodyTypeSel.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          if (!node.config.body) node.config.body = {};
          node.config.body.type = e.target.value;
          if (bodyWrap) bodyWrap.classList.toggle('hidden', e.target.value === 'none');
        });
      }
      if (bodyContent) {
        bodyContent.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          if (!node.config.body) node.config.body = {};
          node.config.body.content = e.target.value;
        });
      }

      // Headers
      const btnAddHeader = card.querySelector('#btn-add-header');
      if (btnAddHeader) {
        btnAddHeader.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config.headers) node.config.headers = {};
          node.config.headers['Neuer-Header'] = '';
          this.render(this.container);
        });
      }

      card.querySelectorAll('.btn-remove-header').forEach((btn, idx) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const keys = Object.keys(node.config.headers || {});
          if (keys[idx]) {
            delete node.config.headers[keys[idx]];
            this.render(this.container);
          }
        });
      });

      card.querySelectorAll('.header-row').forEach(row => {
        const kInp = row.querySelector('.header-key');
        const vInp = row.querySelector('.header-val');
        const saveHeaders = () => {
          const newHeaders = {};
          card.querySelectorAll('.header-row').forEach(r => {
            const k = r.querySelector('.header-key')?.value?.trim();
            const v = r.querySelector('.header-val')?.value || '';
            if (k) newHeaders[k] = v;
          });
          node.config.headers = newHeaders;
        };
        kInp?.addEventListener('change', saveHeaders);
        vInp?.addEventListener('change', saveHeaders);
      });

      // Extraktoren
      const btnAddExtBound = card.querySelector('#btn-add-extract-boundary');
      if (btnAddExtBound) {
        btnAddExtBound.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config.extract) node.config.extract = [];
          node.config.extract.push({ type: 'boundary', left: 'token":"', right: '"', var: 'myVar' });
          this.render(this.container);
        });
      }

      const btnAddExtJson = card.querySelector('#btn-add-extract-json');
      if (btnAddExtJson) {
        btnAddExtJson.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config.extract) node.config.extract = [];
          node.config.extract.push({ type: 'jsonpath', path: '$.data.id', var: 'myId' });
          this.render(this.container);
        });
      }

      card.querySelectorAll('.btn-remove-extract').forEach((btn, idx) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          node.config.extract.splice(idx, 1);
          this.render(this.container);
        });
      });

      card.querySelectorAll('.extract-card').forEach((extCard, idx) => {
        const vInp = extCard.querySelector('.ext-field-var');
        const eInp = extCard.querySelector('.ext-field-expr');
        const saveExt = () => {
          if (!node.config.extract || !node.config.extract[idx]) return;
          const varName = vInp?.value?.trim() || '';
          const expr = eInp?.value?.trim() || '';
          node.config.extract[idx].var = varName;
          if (node.config.extract[idx].type === 'boundary') {
            node.config.extract[idx].left = expr;
          } else if (node.config.extract[idx].type === 'jsonpath') {
            node.config.extract[idx].path = expr;
          }
        };
        vInp?.addEventListener('change', saveExt);
        eInp?.addEventListener('change', saveExt);
      });

      // Checks
      const btnAddCheck = card.querySelector('#btn-add-check');
      if (btnAddCheck) {
        btnAddCheck.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config.checks) node.config.checks = [];
          node.config.checks.push({ type: 'status', op: 'eq', value: 200, on_fail: 'continue' });
          this.render(this.container);
        });
      }

      card.querySelectorAll('.btn-remove-check').forEach((btn, idx) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          node.config.checks.splice(idx, 1);
          this.render(this.container);
        });
      });
    }

    // 4. Timing Think
    else if (node.type === 'timing.think') {
      card.querySelectorAll('input[name="think-mode"]').forEach(radio => {
        radio.addEventListener('change', () => {
          if (!node.config) node.config = {};
          node.config.mode = radio.value;
          const wrapR = card.querySelector('#wrap-think-random');
          const wrapF = card.querySelector('#wrap-think-fixed');
          if (wrapR) wrapR.classList.toggle('hidden', radio.value !== 'random');
          if (wrapF) wrapF.classList.toggle('hidden', radio.value !== 'fixed');
        });
      });
      const maxInp = card.querySelector('#inp-think-max');
      if (maxInp) {
        maxInp.addEventListener('change', (e) => {
          node.config.max_ms = parseInt(e.target.value, 10) || 3000;
        });
      }
      const fixInp = card.querySelector('#inp-think-fixed');
      if (fixInp) {
        fixInp.addEventListener('change', (e) => {
          node.config.fixed_ms = parseInt(e.target.value, 10) || 2000;
        });
      }
    }

    // 5. Data Fetch
    else if (node.type === 'data.fetch') {
      const poolSel = card.querySelector('#inp-fetch-pool');
      if (poolSel) {
        poolSel.addEventListener('change', (e) => {
          node.config.testdata = e.target.value;
          this.render(this.container);
        });
      }
    }

    // 6. Flow If
    else if (node.type === 'flow.if') {
      const leftInp = card.querySelector('#inp-if-left');
      const opSel = card.querySelector('#inp-if-op');
      const rightInp = card.querySelector('#inp-if-right');
      const saveIf = () => {
        node.config.condition = {
          all: [{
            left: leftInp?.value || '',
            op: opSel?.value || 'eq',
            right: rightInp?.value || ''
          }]
        };
      };
      leftInp?.addEventListener('change', saveIf);
      opSel?.addEventListener('change', () => { saveIf(); this.render(this.container); });
      rightInp?.addEventListener('change', saveIf);
    }

    // 7. Flow Stop
    else if (node.type === 'flow.stop') {
      const scopeSel = card.querySelector('#inp-stop-scope');
      if (scopeSel) {
        scopeSel.addEventListener('change', (e) => {
          node.config.scope = e.target.value;
        });
      }
    }
  }

  /**
   * Aktualisiert Wires-Pfade in Echtzeit während eine Node verschoben wird (60fps)
   */
  _updateNodeWiresSvg(lanesRoot, movedNodeId, newX, newY) {
    const nodes = this.flow.sections[this.activePhaseTab] || [];
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const movedNode = nodeMap.get(movedNodeId);
    if (!movedNode) return;

    const cardWidth = 190;
    const isIf = movedNode.type === 'flow.if';

    lanesRoot.querySelectorAll('.flow-wire-group').forEach(group => {
      const fromId = group.getAttribute('data-wire-from');
      const toId = group.getAttribute('data-wire-to');
      const portIdx = parseInt(group.getAttribute('data-wire-port') || '0', 10);

      if (fromId === movedNodeId) {
        // Ausgang von der verschobenen Node
        const portY = isIf ? (portIdx === 0 ? newY + 7 : newY + 19) : newY + 14;
        const portX = newX + cardWidth;
        const tgtNode = nodeMap.get(toId);
        if (tgtNode) {
          const tgtIdx = nodes.indexOf(tgtNode);
          const tgtX = tgtNode.position?.x ?? (80 + tgtIdx * 360);
          const tgtY = (tgtNode.position?.y ?? 140) + 14;
          const d = createBezierWirePath(portX, portY, tgtX, tgtY);
          group.querySelectorAll('path').forEach(p => p.setAttribute('d', d));
        }
      } else if (toId === movedNodeId) {
        // Eingang in die verschobene Node
        const tgtX = newX;
        const tgtY = newY + 14;
        const srcNode = nodeMap.get(fromId);
        if (srcNode) {
          const srcIdx = nodes.indexOf(srcNode);
          const srcX = (srcNode.position?.x ?? (80 + srcIdx * 360)) + cardWidth;
          const srcIsIf = srcNode.type === 'flow.if';
          const srcY = srcIsIf ? (portIdx === 0 ? (srcNode.position?.y ?? 140) + 7 : (srcNode.position?.y ?? 140) + 19) : (srcNode.position?.y ?? 140) + 14;
          const d = createBezierWirePath(srcX, srcY, tgtX, tgtY);
          group.querySelectorAll('path').forEach(p => p.setAttribute('d', d));
        }
      }
    });
  }

  _attachEvents() {
    // 1. Tab Umschalter (Canvas Flow / k6 Vorschau)
    const btnFlow = this.container.querySelector('#btn-tab-flow');
    const btnK6 = this.container.querySelector('#btn-tab-k6');
    if (btnFlow) btnFlow.addEventListener('click', () => { this.activeTab = 'flow'; this.render(this.container); });
    if (btnK6) btnK6.addEventListener('click', () => { this.activeTab = 'k6'; this.render(this.container); });

    // 2. Palette ein-/ausklappen
    const btnTogglePalette = this.container.querySelector('#btn-toggle-palette');
    if (btnTogglePalette) {
      btnTogglePalette.addEventListener('click', () => {
        this.paletteCollapsed = !this.paletteCollapsed;
        this._saveLayoutSettings();
        this.render(this.container);
      });
    }

    // 5b. Palette Suche & Filter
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
        
        let totalVisible = 0;
        this.container.querySelectorAll('.flow-palette-group').forEach(group => {
          let groupHasMatches = false;
          group.querySelectorAll('.flow-palette-pill').forEach(pill => {
            const title = pill.getAttribute('data-item-title') || '';
            const match = !q || title.includes(q);
            pill.classList.toggle('hidden', !match);
            if (match) {
              groupHasMatches = true;
              totalVisible++;
            }
          });
          group.classList.toggle('hidden', !groupHasMatches);
          if (q && groupHasMatches) {
            group.classList.remove('is-collapsed');
          }
        });

        const noRes = this.container.querySelector('#flow-palette-no-results');
        if (noRes) noRes.classList.toggle('hidden', totalVisible > 0);
      });

      if (this.paletteFilterQuery) {
        filterInput.dispatchEvent(new Event('input'));
      }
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

    // 5c. Palette Kategorien einklappen (Accordion)
    this.container.querySelectorAll('[data-action="toggle-palette-cat"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const catId = btn.getAttribute('data-cat-id');
        const group = this.container.querySelector(`.flow-palette-group[data-cat-id="${catId}"]`);
        if (group) {
          if (this.collapsedPaletteCategories.has(catId)) {
            this.collapsedPaletteCategories.delete(catId);
            group.classList.remove('is-collapsed');
          } else {
            this.collapsedPaletteCategories.add(catId);
            group.classList.add('is-collapsed');
          }
        }
      });
    });

    // Wiederherstellen des eingeklappten Zustands nach re-render
    if (this.collapsedPaletteCategories) {
      this.collapsedPaletteCategories.forEach(catId => {
        const group = this.container.querySelector(`.flow-palette-group[data-cat-id="${catId}"]`);
        if (group) group.classList.add('is-collapsed');
      });
    }

    // 6. Palette Klick: Node in die aktuell gewählte Phase einfügen
    this.container.querySelectorAll('[data-node-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-node-type');
        const plugin = pluginRegistry.get(type);
        if (plugin) {
          const newNode = {
            id: `n_${Math.random().toString(36).substring(2, 6)}`,
            type: plugin.type,
            name: plugin.title,
            config: plugin.defaults()
          };
          this.flow = insertNode(this.flow, newNode, { section: this.activePhaseTab });
          this.selectedNodeId = newNode.id;
          this.render(this.container);
        }
      });
    });

    // 7. Palette Drag & Drop: Drag von Palette starten
    this.container.querySelectorAll('.flow-palette-pill').forEach(pill => {
      pill.addEventListener('dragstart', (e) => {
        const type = pill.getAttribute('data-node-type');
        e.dataTransfer.setData('application/json', JSON.stringify({
          source: 'palette',
          type
        }));
        e.dataTransfer.effectAllowed = 'copy';
      });
    });
  }

  _initSplitters() {
    // 1. Splitter Palette (horizontal resize)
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
          const diff = ev.clientX - startX;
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

  _loadLayoutSettings() {
    try {
      const raw = localStorage.getItem('luprunner.flowStudio.layout');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  _saveLayoutSettings() {
    try {
      localStorage.setItem('luprunner.flowStudio.layout', JSON.stringify({
        paletteWidth: this.paletteWidth,
        paletteCollapsed: this.paletteCollapsed
      }));
    } catch (e) {
      console.warn('Layout-Einstellungen konnten nicht gespeichert werden:', e);
    }
  }

  _createDemoFlow() {
    let flow = createEmptyFlow('ECommerce_Checkout_Flow');
    flow.testdata.push({ name: 'users', source: { type: 'redis', pool: 'perf_users' } });

    // Init: Testdaten ziehen & Login Request
    flow = insertNode(flow, {
      id: 'n_init_td',
      type: 'data.fetch',
      config: { testdata: 'users' },
      position: { x: 60, y: 130 },
      wires: [['n_init_login']]
    }, { section: 'init' });

    flow = insertNode(flow, {
      id: 'n_init_login',
      type: 'http.request',
      name: 'POST /api/login',
      config: {
        method: 'POST',
        url: '{{ base_url }}/api/login',
        extract: [{ type: 'boundary', left: 'token":"', right: '"', var: 'authToken' }],
        checks: [{ type: 'status', op: 'eq', value: 200, on_fail: 'stop_vu' }]
      },
      position: { x: 310, y: 130 },
      wires: [[]]
    }, { section: 'init' });

    // Action: Suche -> Wenn/Sonst (Status 200?) -> Dann: Denkzeit | Sonst: VU Beenden
    flow = insertNode(flow, {
      id: 'n_act_search',
      type: 'http.request',
      name: 'GET /search',
      config: {
        method: 'GET',
        url: '{{ base_url }}/search?q=notebook',
        headers: { 'Authorization': 'Bearer {{ authToken }}' }
      },
      position: { x: 60, y: 150 },
      wires: [['n_act_if']]
    }, { section: 'action' });

    flow = insertNode(flow, {
      id: 'n_act_if',
      type: 'flow.if',
      name: 'Status 200?',
      config: {
        condition: { all: [{ left: '{{ last.status }}', op: 'eq', right: '200' }] }
      },
      position: { x: 310, y: 150 },
      wires: [['n_act_wait'], ['n_act_stop']]
    }, { section: 'action' });

    flow = insertNode(flow, {
      id: 'n_act_wait',
      type: 'timing.think',
      name: 'Denkzeit',
      config: { mode: 'random', max_ms: 3000, recorded_ms: 2500 },
      position: { x: 560, y: 90 },
      wires: [[]]
    }, { section: 'action' });

    flow = insertNode(flow, {
      id: 'n_act_stop',
      type: 'flow.stop',
      name: 'VU Beenden',
      config: { scope: 'iteration' },
      position: { x: 560, y: 200 },
      wires: [[]]
    }, { section: 'action' });

    // Finish: Logout
    flow = insertNode(flow, {
      id: 'n_fin_logout',
      type: 'http.request',
      name: 'POST /api/logout',
      config: {
        method: 'POST',
        url: '{{ base_url }}/api/logout',
        headers: { 'Authorization': 'Bearer {{ authToken }}' }
      },
      position: { x: 60, y: 130 },
      wires: [[]]
    }, { section: 'finish' });

    return flow;
  }
}
