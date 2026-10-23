/**
 * flow_canvas.template.js
 * Postman-Flows-Architektur:
 * - Jede Node ist eine interaktive Karte mit Auf-/Zuklappen (Inline-Properties)
 * - Zugeklappt: Kompakter Header (38px) mit Methode, Titel, Badges & Ports
 * - Aufgeklappt: Vollwertiger Inline-Editor direkt im Canvas (kein externer Inspector nötig)
 * - Verzweigung (flow.if): Saubere Dann- und Sonst-Ports mit klaren Verbindungen
 * - Geschwungene Bezier-Wires von Ausgangs- zu Eingangs-Ports
 * Strikte Clean-Code-Trennung: Reines HTML, keine Inline-Styles, Klassen per main.css.
 */

import { escapeHtml } from '../../utils/html.js';
import { pluginRegistry } from '../../../shared/flow/plugins/plugin_registry.js';
import { renderNodeInspectorForm } from './inspectors/flow_inspectors.template.js';

export function renderFlowCanvasLanesTemplate({ 
  flow, 
  selectedNodeId = null, 
  activePhaseTab = 'action', // 'action' | 'init' | 'finish'
  testdataList = []
}) {
  if (!flow || !flow.sections) return '';

  const phases = [
    { id: 'action', title: 'VU Run (Hauptschleife)', icon: 'repeat', badge: 'Iterativ' },
    { id: 'init', title: 'VU Init (Start)', icon: 'log-in', badge: '1x pro VU' },
    { id: 'finish', title: 'VU Finish (Ende)', icon: 'log-out', badge: 'Cleanup' }
  ];

  const currentPhase = phases.find(p => p.id === activePhaseTab) || phases[0];
  const nodes = flow.sections[currentPhase.id] || [];

  // Berechne Wires für SVG
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const wiresSvgContent = renderWiresSvgContent(nodes, nodeMap);

  return `
    <div class="flex flex-col h-full space-y-3">
      
      <!-- Phase Tabs Leiste (Kompakt oben) -->
      <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-2 shrink-0">
        <div class="flex items-center space-x-1.5">
          ${phases.map(p => {
            const count = (flow.sections[p.id] || []).length;
            const isActive = p.id === activePhaseTab;
            return `
              <button class="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${isActive ? 'bg-teal-500/20 text-teal-400 border border-teal-500/40 shadow-sm' : 'bg-[var(--vscode-sidebar)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)]'}"
                      data-action="select-phase" data-phase-id="${escapeHtml(p.id)}">
                <i data-lucide="${escapeHtml(p.icon)}" class="w-3.5 h-3.5"></i>
                <span>${escapeHtml(p.title)}</span>
                <span class="text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? 'bg-teal-500/30 text-teal-200' : 'bg-[var(--bg-hover)] text-[var(--text-muted)]'}">${count}</span>
              </button>
            `;
          }).join('')}
        </div>

        <div class="text-[11px] text-[var(--text-muted)] font-medium flex items-center space-x-2">
          <span>Phase: <strong class="text-teal-400 uppercase">${escapeHtml(currentPhase.id)}</strong> (${nodes.length} Schritte)</span>
          <span class="opacity-40">•</span>
          <span class="text-[10px] opacity-75">Tipp: Klick auf <i data-lucide="chevron-down" class="inline w-3 h-3 text-teal-400"></i> öffnet Inline-Properties • Ports verbinden per Drag</span>
        </div>
      </div>

      <!-- Freies Canvas Viewport (Volle Bildschirmbreite) -->
      <div class="flex-1 overflow-auto rounded-lg border border-[var(--border-color)] relative" id="flow-canvas-viewport">
        <div class="flow-canvas-plane" id="flow-canvas-plane" data-lane-id="${escapeHtml(currentPhase.id)}">
          
          <!-- SVG Wires Layer -->
          <svg class="flow-wires-layer" id="flow-wires-svg" width="2600" height="1800" viewBox="0 0 2600 1800">
            <defs>
              <marker id="flow-wire-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
              <marker id="flow-wire-arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#14b8a6" />
              </marker>
            </defs>
            <g id="flow-wires-container">
              ${wiresSvgContent}
            </g>
            <path id="flow-draft-wire" d="" fill="none" stroke="#14b8a6" stroke-width="2.5" stroke-dasharray="4 4" marker-end="url(#flow-wire-arrow-active)" style="display: none;"/>
          </svg>

          <!-- Postman Flow Cards -->
          ${nodes.map((node, idx) => renderPostmanFlowCardTemplate({
            node,
            isSelected: node.id === selectedNodeId,
            index: idx,
            testdataList
          })).join('')}

          ${nodes.length === 0 ? `
            <div class="absolute top-16 left-16 text-xs text-[var(--text-muted)] italic py-8 px-8 border border-dashed border-[var(--border-color)] rounded-lg w-80 text-center flex flex-col items-center justify-center space-y-2 pointer-events-none">
              <i data-lucide="plus-circle" class="w-6 h-6 opacity-30 text-teal-400"></i>
              <span>Keine Aktionen in <strong>${escapeHtml(currentPhase.title)}</strong>.</span>
              <span class="text-[11px]">Ziehe Elemente aus der Palette links hierher.</span>
            </div>
          ` : ''}

        </div>
      </div>

    </div>
  `;
}

/**
 * Rendert eine Postman-Flows-Karte (mit Auf-/Zuklappen für Inline-Properties)
 */
export function renderPostmanFlowCardTemplate({ node, isSelected = false, index = 0, testdataList = [] }) {
  const plugin = pluginRegistry.get(node.type);
  const category = plugin?.category || 'request';
  const icon = plugin?.icon || 'box';
  const isIfNode = node.type === 'flow.if';
  const isExpanded = Boolean(node._expanded);
  
  // Koordinaten mit Default-Fallback
  const posX = node.position?.x ?? (80 + index * 360);
  const posY = node.position?.y ?? 140;

  // Titel und Subtitel ableiten
  let mainTitle = node.name || plugin?.title || node.type;
  let methodBadge = '';
  let detailBadge = '';

  if (node.type === 'http.request') {
    const method = node.config?.method || 'GET';
    methodBadge = `<span class="flow-card-method flow-card-method--${escapeHtml(method.toLowerCase())}">${escapeHtml(method)}</span>`;
    mainTitle = node.name || (node.config?.url ? escapeHtml(node.config.url) : 'HTTP Request');
    if (mainTitle.toUpperCase().startsWith(`${method.toUpperCase()} `)) {
      mainTitle = mainTitle.substring(method.length + 1).trim();
    }
    const checkCount = (node.config?.checks || []).length;
    const extractCount = (node.config?.extract || []).length;
    if (checkCount > 0 || extractCount > 0) {
      detailBadge = `<span class="flow-card-badge">${extractCount ? `${extractCount}x var` : ''}${checkCount && extractCount ? ' • ' : ''}${checkCount ? `${checkCount}x check` : ''}</span>`;
    }
  } else if (node.type === 'timing.think') {
    const ms = node.config?.mode === 'random' ? `${node.config.recorded_ms || 2500}ms` : `${node.config?.max_ms || 3000}ms`;
    detailBadge = `<span class="flow-card-badge">${escapeHtml(ms)}</span>`;
  } else if (node.type === 'data.fetch') {
    detailBadge = `<span class="flow-card-badge">${escapeHtml(node.config?.testdata || 'default')}</span>`;
  } else if (node.type === 'flow.if') {
    const op = node.config?.condition?.all?.[0]?.op || '==';
    detailBadge = `<span class="flow-card-badge font-mono">${escapeHtml(op)}</span>`;
  }

  const cardWidth = 190;

  return `
    <div class="postman-flow-card ${isSelected ? 'is-selected' : ''} ${isExpanded ? 'is-expanded' : ''}"
         style="position: absolute; left: ${posX}px; top: ${posY}px; width: ${cardWidth}px; z-index: ${isExpanded ? 60 : (isSelected ? 20 : 2)};"
         data-node-id="${escapeHtml(node.id)}"
         data-node-category="${escapeHtml(category)}"
         data-card-width="${cardWidth}">
      
      <!-- Eingangs-Port (links) -->
      <span class="flow-card-port flow-card-port--in" data-port-type="in" data-node-id="${escapeHtml(node.id)}" title="Eingang"></span>

      <!-- 1. Header (Immer sichtbar, schlank ~28px, feste 190px Breite) -->
      <div class="flow-card-header">
        <div class="flex items-center space-x-1.5 min-w-0 flex-1">
          <div class="flow-card-icon-box">
            <i data-lucide="${escapeHtml(icon)}" class="w-3 h-3"></i>
          </div>
          ${methodBadge}
          <span class="flow-card-title truncate" title="${escapeHtml(mainTitle)}">${escapeHtml(mainTitle)}</span>
        </div>

        <div class="flex items-center space-x-0.5 shrink-0 ml-1">
          ${detailBadge}
          
          <!-- Auf-/Zuklappen Button -->
          <button class="flow-card-btn-action" data-action="toggle-expand" data-node-id="${escapeHtml(node.id)}" title="${isExpanded ? 'Eigenschaften einklappen' : 'Eigenschaften aufklappen'}">
            <i data-lucide="${isExpanded ? 'chevron-up' : 'chevron-down'}" class="w-3 h-3 text-teal-400"></i>
          </button>

          <!-- Löschen Button -->
          <button class="flow-card-btn-action hover:text-red-400" data-action="delete-node" data-node-id="${escapeHtml(node.id)}" title="Schritt löschen">
            <i data-lucide="trash-2" class="w-3 h-3"></i>
          </button>
        </div>
      </div>

      <!-- 2. Ausgangs-Ports: Einfach bei normalen Nodes, Dual bei flow.if -->
      ${isIfNode ? `
        <div class="flow-dual-ports-wrap">
          <div class="flow-port-row">
            <span class="flow-port-tag-then">Dann</span>
            <span class="flow-card-port flow-card-port--out flow-card-port--then" data-port-type="out" data-port-index="0" data-node-id="${escapeHtml(node.id)}" title="Bedingung wahr (Dann)"></span>
          </div>
          <div class="flow-port-row">
            <span class="flow-port-tag-else">Sonst</span>
            <span class="flow-card-port flow-card-port--out flow-card-port--else" data-port-type="out" data-port-index="1" data-node-id="${escapeHtml(node.id)}" title="Bedingung falsch (Sonst)"></span>
          </div>
        </div>
      ` : `
        <span class="flow-card-port flow-card-port--out" data-port-type="out" data-port-index="0" data-node-id="${escapeHtml(node.id)}" title="Ausgang verbinden"></span>
      `}

      <!-- 3. Popup-Editor (Unterhalb aufpoppend, 100% blickdicht) -->
      ${isExpanded ? `
        <div class="flow-card-popup-editor" data-node-id="${escapeHtml(node.id)}">
          <div class="mb-2">
            <label class="block text-[10px] text-[var(--text-muted)] uppercase font-semibold mb-0.5">Titel / Name</label>
            <input type="text" class="w-full px-2 py-1 rounded bg-[var(--field-bg)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold outline-none focus:border-teal-500" data-field="node-name" data-node-id="${escapeHtml(node.id)}" value="${escapeHtml(node.name || '')}" placeholder="${escapeHtml(plugin?.title || '')}" />
          </div>
          <div class="flow-card-inline-form" data-node-id="${escapeHtml(node.id)}">
            ${renderNodeInspectorForm({ node, testdataList })}
          </div>
        </div>
      ` : ''}

    </div>
  `;
}

/**
 * Erzeugt die SVG-Pfade für alle Verbindungsdrähte im aktuellen Canvas
 */
export function renderWiresSvgContent(nodes, nodeMap) {
  let svg = '';
  const cardWidth = 190;

  for (let idx = 0; idx < nodes.length; idx++) {
    const node = nodes[idx];
    const srcX = node.position?.x ?? (80 + idx * 360);
    const srcY = node.position?.y ?? 140;
    const isIfNode = node.type === 'flow.if';

    const wires = node.wires;
    if (!Array.isArray(wires)) continue;

    for (let portIdx = 0; portIdx < wires.length; portIdx++) {
      const portWires = wires[portIdx] || [];
      // Port-Y Koordinaten:
      // Für if: Port 0 (Dann) bei 7px, Port 1 (Sonst) bei 19px
      // Für normale Nodes: Port 0 bei 14px (Center von 28px)
      const portY = isIfNode ? (portIdx === 0 ? srcY + 7 : srcY + 19) : srcY + 14;
      const portX = srcX + cardWidth;

      for (const targetId of portWires) {
        const targetNode = nodeMap.get(targetId);
        if (!targetNode) continue;

        const targetIdx = nodes.indexOf(targetNode);
        const tgtX = targetNode.position?.x ?? (80 + targetIdx * 360);
        const tgtY = (targetNode.position?.y ?? 140) + 14;

        const pathData = createBezierWirePath(portX, portY, tgtX, tgtY);

        svg += `
          <g class="flow-wire-group" data-wire-from="${escapeHtml(node.id)}" data-wire-port="${portIdx}" data-wire-to="${escapeHtml(targetId)}">
            <path class="flow-wire-hitbox" d="${pathData}" />
            <path class="flow-wire-line" d="${pathData}" marker-end="url(#flow-wire-arrow)" />
          </g>
        `;
      }
    }
  }

  return svg;
}

/**
 * Berechnet die Bezier-Kurve zwischen Start- und Zielkoordinaten
 */
export function createBezierWirePath(x1, y1, x2, y2) {
  const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
  const cx1 = x1 + dx;
  const cx2 = x2 - dx;
  return `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;
}



