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
import { pluginRegistry } from '@shared/flow/plugins/plugin_registry.js';
import { renderNodeInspectorForm } from './inspectors/flow_inspectors.template.js';

const ALLOWED_MARKDOWN_URL_RE = /^(https?:|mailto:)/i;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

/**
 * Coerces a layout coordinate or dimension to a finite number to prevent CSS style injection.
 */
function toFiniteNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Decodes basic HTML entities produced by escapeHtml so URL schemes can be validated accurately.
 */
function decodeBasicHtmlEntities(value) {
  return String(value)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function renderFlowCanvasLanesTemplate({ 
  flow, 
  selectedNodeId = null, 
  selectedNodeIds = new Set(),
  openNoteNodeId = null,
  editingNoteNodeId = null,
  openAiNodeId = null,
  runningNodeId = null,
  activePhaseTab = 'action', // 'action' | 'init' | 'finish'
  testdataList = [],
  editorWidth = 380,
  editorHeight = null
}) {
  if (!flow || !flow.sections) return '';

  const phases = [
    { id: 'init', title: 'Init', sub: 'VU Vorbereitung', icon: 'log-in', badge: '1x pro VU' },
    { id: 'action', title: 'Run', sub: 'Hauptablauf', icon: 'repeat', badge: 'Iterativ' },
    { id: 'finish', title: 'Teardown', sub: 'Nachbereitung', icon: 'log-out', badge: 'Cleanup' }
  ];

  const currentPhase = phases.find(p => p.id === activePhaseTab) || phases[0];
  const nodes = flow.sections[currentPhase.id] || [];
  const groups = (flow.groups || []).filter(g => (g.section || 'action') === currentPhase.id);
  const groupMap = new Map(groups.map(g => [g.id, g]));

  // Determine maximum node extent for dynamic SVG and canvas sizing
  let maxCoordX = 80;
  let maxCoordY = 140;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const defaultX = 60 + (i % 6) * 160;
    const defaultY = 80 + Math.floor(i / 6) * 110;
    const nx = toFiniteNumber(n.position?.x ?? defaultX, defaultX);
    const ny = toFiniteNumber(n.position?.y ?? defaultY, defaultY);
    const nw = 42;
    const nh = 80;
    if (nx + nw > maxCoordX) maxCoordX = nx + nw;
    if (ny + nh > maxCoordY) maxCoordY = ny + nh;
  }
  const planeWidth = toFiniteNumber(Math.max(2000, maxCoordX + 400), 2000);
  const planeHeight = toFiniteNumber(Math.max(1400, maxCoordY + 400), 1400);

  // Berechne Wires für SVG
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const wiresSvgContent = renderWiresSvgContent(nodes, nodeMap, groups);

  // Bounding Boxes für aufgeklappte Gruppen (farbig hervorgehobener Hintergrund)
  const groupFramesHtml = groups.filter(g => !g.collapsed).map(group => {
    const memberNodes = nodes.filter(n => n.groupId === group.id);
    if (memberNodes.length === 0) return '';

    const minX = toFiniteNumber(
      Math.min(...memberNodes.map(n => {
        const fallbackX = 80 + nodes.indexOf(n) * 360;
        return toFiniteNumber(n.position?.x ?? fallbackX, fallbackX);
      })) - 24,
      0
    );
    const minY = toFiniteNumber(
      Math.min(...memberNodes.map(n => toFiniteNumber(n.position?.y ?? 140, 140))) - 38,
      0
    );
    const maxX = toFiniteNumber(
      Math.max(...memberNodes.map(n => {
        const fallbackX = 80 + nodes.indexOf(n) * 360;
        return toFiniteNumber(n.position?.x ?? fallbackX, fallbackX) + toFiniteNumber(n.width || 42, 42) + 30;
      })) + 24,
      220
    );
    const maxY = toFiniteNumber(
      Math.max(...memberNodes.map(n => toFiniteNumber(n.position?.y ?? 140, 140) + toFiniteNumber(n.height || 42, 42) + 40)) + 24,
      90
    );
    const frameW = toFiniteNumber(Math.max(maxX - minX, 220), 220);
    const frameH = toFiniteNumber(Math.max(maxY - minY, 90), 90);

    return `
      <div class="flow-visual-group-frame" data-group-id="${escapeHtml(group.id)}" style="left: ${minX}px; top: ${minY}px; width: ${frameW}px; height: ${frameH}px;">
        <div class="flow-visual-group-header" data-group-id="${escapeHtml(group.id)}">
          <div class="flex items-center space-x-1.5 min-w-0">
            <i data-lucide="boxes" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
            <input type="text" class="flow-visual-group-title-input" data-action="rename-group" data-group-id="${escapeHtml(group.id)}" value="${escapeHtml(group.name || 'Gruppe')}" placeholder="Gruppenname" />
            <span class="text-[10px] text-indigo-300 font-mono shrink-0">(${memberNodes.length} Schritte)</span>
          </div>
          <div class="flex items-center space-x-1 shrink-0">
            <button type="button" class="flow-group-btn-collapse" data-action="toggle-group-collapse" data-group-id="${escapeHtml(group.id)}" title="Gruppe zuklappen">
              <i data-lucide="minimize-2" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" class="flow-group-btn-ungroup" data-action="ungroup-nodes" data-group-id="${escapeHtml(group.id)}" title="Gruppe auflösen">
              <i data-lucide="ungroup" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
        <!-- Corner Resizer für Gruppen-Rahmen (unten rechts) -->
        <div class="flow-group-corner-resizer" data-group-id="${escapeHtml(group.id)}" title="Gruppengröße anpassen (Ecke ziehen)">
          <svg viewBox="0 0 8 8" width="8" height="8" class="pointer-events-none opacity-60">
            <path d="M7 1L1 7M7 4L4 7M7 7L7 7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
          </svg>
        </div>
      </div>
    `;
  }).join('');

  // Render Nodes: Eingeklappte Gruppen als einzelne Proxy-Karte, sonst normale Karten
  const renderedNodeHtml = [];
  const processedCollapsedGroupIds = new Set();

  for (let idx = 0; idx < nodes.length; idx++) {
    const node = nodes[idx];
    const group = node.groupId ? groupMap.get(node.groupId) : null;

    if (group && group.collapsed) {
      if (!processedCollapsedGroupIds.has(group.id)) {
        processedCollapsedGroupIds.add(group.id);
        const memberNodes = nodes.filter(n => n.groupId === group.id);
        renderedNodeHtml.push(renderCollapsedGroupProxyCardTemplate({
          group,
          memberNodes,
          index: idx,
          isSelected: selectedNodeIds.has(`group_${group.id}`) || selectedNodeId === `group_${group.id}`
        }));
      }
      continue;
    }

    const validNodeIds = new Set(nodes.map(n => n.id));
    renderedNodeHtml.push(renderPostmanFlowCardTemplate({
      node,
      isSelected: node.id === selectedNodeId,
      isMarked: selectedNodeIds.has(node.id),
      index: idx,
      testdataList,
      editorWidth,
      editorHeight,
      activePhaseTab,
      openNoteNodeId,
      editingNoteNodeId,
      openAiNodeId,
      runningNodeId,
      validNodeIds
    }));
  }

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
        </div>
      </div>

      <!-- Freies Canvas Viewport (Volle Bildschirmbreite) -->
      <div class="flex-1 overflow-auto rounded-lg border border-[var(--border-color)] relative" id="flow-canvas-viewport">

        <div class="flow-canvas-plane" id="flow-canvas-plane" data-lane-id="${escapeHtml(currentPhase.id)}" style="min-width: ${planeWidth}px; min-height: ${planeHeight}px;">
          
          <!-- SVG Wires Layer -->
          <svg class="flow-wires-layer" id="flow-wires-svg" width="${planeWidth}" height="${planeHeight}" viewBox="0 0 ${planeWidth} ${planeHeight}">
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
            <path id="flow-draft-wire" class="flow-draft-wire" d="" fill="none" stroke="#10b981" stroke-width="2.5" stroke-dasharray="5 4"/>
          </svg>

          <!-- Farbig hervorgehobene Gruppen-Rahmen (Z-Index 1, hinter den Karten) -->
          ${groupFramesHtml}

          <!-- Postman Flow Cards & Eingeklappte Gruppen-Karten -->
          ${renderedNodeHtml.join('')}

          ${nodes.length === 0 ? `
            <div class="absolute top-12 left-12 p-5 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--vscode-sidebar)]/80 backdrop-blur-sm max-w-md space-y-3.5 shadow-sm z-10">
              <div class="flex items-center space-x-2.5">
                <div class="w-8 h-8 rounded-lg bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400 shrink-0">
                  <i data-lucide="workflow" class="w-4 h-4"></i>
                </div>
                <div>
                  <h4 class="text-xs font-bold text-[var(--text-main)]">Phase ${escapeHtml(currentPhase.title)} ist noch leer</h4>
                  <p class="text-[11px] text-[var(--text-muted)]">Wähle eine Aktion, um den Flow mit Schritten zu befüllen:</p>
                </div>
              </div>

              <div class="space-y-2">
                <button class="w-full flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--vscode-editor-background)] hover:border-teal-500/60 hover:bg-teal-500/10 text-xs text-left transition group cursor-pointer" data-action="empty-load-recording">
                  <div class="flex items-center space-x-2.5 min-w-0">
                    <i data-lucide="video" class="w-4 h-4 text-purple-400 shrink-0"></i>
                    <div class="truncate">
                      <div class="font-bold text-[var(--text-main)] group-hover:text-teal-300">Aufzeichnung aus Workspace übernehmen</div>
                      <div class="text-[10px] text-[var(--text-muted)]">Vorhandene HAR-Aufzeichnung direkt in diesen Flow importieren</div>
                    </div>
                  </div>
                  <i data-lucide="chevron-right" class="w-4 h-4 text-[var(--text-muted)] group-hover:text-teal-400 shrink-0"></i>
                </button>

                <button class="w-full flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--vscode-editor-background)] hover:border-teal-500/60 hover:bg-teal-500/10 text-xs text-left transition group cursor-pointer" data-action="empty-start-recording">
                  <div class="flex items-center space-x-2.5 min-w-0">
                    <i data-lucide="circle-dot" class="w-4 h-4 text-rose-400 shrink-0"></i>
                    <div class="truncate">
                      <div class="font-bold text-[var(--text-main)] group-hover:text-teal-300">Neue Browser-Aufzeichnung starten</div>
                      <div class="text-[10px] text-[var(--text-muted)]">Öffnet den interaktiven Recorder zur Live-Aufnahme</div>
                    </div>
                  </div>
                  <i data-lucide="chevron-right" class="w-4 h-4 text-[var(--text-muted)] group-hover:text-teal-400 shrink-0"></i>
                </button>

                <button class="w-full flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--vscode-editor-background)] hover:border-teal-500/60 hover:bg-teal-500/10 text-xs text-left transition group cursor-pointer" data-action="empty-upload-har">
                  <div class="flex items-center space-x-2.5 min-w-0">
                    <i data-lucide="upload" class="w-4 h-4 text-sky-400 shrink-0"></i>
                    <div class="truncate">
                      <div class="font-bold text-[var(--text-main)] group-hover:text-teal-300">Externe HAR-Datei hochladen</div>
                      <div class="text-[10px] text-[var(--text-muted)]">HAR-Datei von der Festplatte importieren</div>
                    </div>
                  </div>
                  <i data-lucide="chevron-right" class="w-4 h-4 text-[var(--text-muted)] group-hover:text-teal-400 shrink-0"></i>
                </button>
              </div>

              <div class="pt-1 text-[10px] text-[var(--text-muted)] flex items-center gap-1.5 border-t border-[var(--border-color)]">
                <i data-lucide="info" class="w-3.5 h-3.5 text-teal-400 shrink-0"></i>
                <span>Oder ziehe einzelne Bausteine aus der <strong>Toolbox rechts</strong> auf die Fläche.</span>
              </div>
            </div>
          ` : ''}

        </div>

        <!-- Floating Navigation & Zoom Pill unten links (n8n Style) -->
        <div class="flow-canvas-bottom-nav" id="flow-canvas-bottom-nav">
          <button type="button" class="flow-nav-btn" data-action="canvas-zoom-fit" title="An Bildschirm anpassen (Fit view)">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <path d="M4 8V5a1 1 0 0 1 1-1h3"/>
              <path d="M16 4h3a1 1 0 0 1 1 1v3"/>
              <path d="M4 16v3a1 1 0 0 0 1 1h3"/>
              <path d="M16 20h3a1 1 0 0 0 1-1v-3"/>
            </svg>
          </button>
          <button type="button" class="flow-nav-btn" data-action="canvas-zoom-in" title="Vergrößern (Zoom in)">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <circle cx="11" cy="11" r="7"/>
              <line x1="20" y1="20" x2="16" y2="16"/>
              <line x1="11" y1="8" x2="11" y2="14"/>
              <line x1="8" y1="11" x2="14" y2="11"/>
            </svg>
          </button>
          <button type="button" class="flow-nav-btn" data-action="canvas-zoom-out" title="Verkleinern (Zoom out)">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <circle cx="11" cy="11" r="7"/>
              <line x1="20" y1="20" x2="16" y2="16"/>
              <line x1="8" y1="11" x2="14" y2="11"/>
            </svg>
          </button>
          <button type="button" class="flow-nav-btn flow-nav-btn--broom" data-action="canvas-tidy-up" title="Workflow aufräumen (Tidy up)">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
              <path d="M19.7 4.3a1 1 0 0 0-1.4 0L12 10.6l-1.6-1.6a1 1 0 0 0-1.4 0L7.5 10.5a1 1 0 0 0 0 1.4l1.6 1.6-4.8 4.8a2 2 0 0 0 0 2.8l.4.4a2 2 0 0 0 2.8 0l4.8-4.8 1.6 1.6a1 1 0 0 0 1.4 0l1.5-1.5a1 1 0 0 0 0-1.4l-1.6-1.6 6.3-6.3a1 1 0 0 0 0-1.4l-1.4-1.4z"/>
            </svg>
          </button>
        </div>

      </div>

    </div>
  `;
}

/**
 * Rendert ein Flow-Icon (SVG für Ampel und Stoppschild oder Lucide-Icon)
 */
export function renderFlowIconTemplate(icon, className = 'w-3 h-3') {
  if (icon === 'traffic-light' || icon === 'traffic-green') {
    return `
      <svg viewBox="0 0 24 24" width="13" height="13" class="${className} inline-block shrink-0" aria-label="Ampel Grün (Go)">
        <rect x="6" y="2" width="12" height="20" rx="3.5" fill="#18181b" stroke="#3f3f46" stroke-width="1.2"/>
        <circle cx="12" cy="6" r="2.2" fill="#450a0a"/>
        <circle cx="12" cy="12" r="2.2" fill="#422006"/>
        <circle cx="12" cy="18" r="2.5" fill="#22c55e"/>
        <circle cx="12" cy="18" r="1.2" fill="#86efac"/>
      </svg>
    `;
  }
  if (icon === 'stop-sign') {
    return `
      <svg viewBox="0 0 24 24" width="13" height="13" class="${className} inline-block shrink-0" aria-label="Stoppschild">
        <polygon points="7.86,2 16.14,2 22,7.86 22,16.14 16.14,22 7.86,22 2,16.14 2,7.86" fill="#dc2626" stroke="#ffffff" stroke-width="1.2"/>
        <text x="12" y="14" text-anchor="middle" font-size="5.8" font-weight="900" font-family="system-ui, -apple-system, sans-serif" fill="#ffffff" letter-spacing="0.4">STOP</text>
      </svg>
    `;
  }
  return `<i data-lucide="${escapeHtml(icon)}" class="${className}"></i>`;
}



/**
 * Rendert einen kreisförmigen n8n-Style Satelliten-Knoten (Tools: Extraktoren & Validatoren)
 */
export function renderCircularSatelliteNodeTemplate({
  node,
  isSelected,
  isMarked,
  posX,
  posY,
  isRunning = false,
  openNoteNodeId = null,
  editingNoteNodeId = null,
  openAiNodeId = null
}) {
  const isExtractor = node.type.startsWith('extractor.');
  const icon = isExtractor ? (node.type.includes('regex') ? 'binary' : 'search') : (node.type.includes('duration') ? 'timer' : 'shield-check');
  
  let subLabel = '';
  if (node.type === 'extractor.json') {
    subLabel = `{{ ${node.config?.variable || 'token'} }}`;
  } else if (node.type === 'extractor.regex') {
    subLabel = `{{ ${node.config?.variable || 'csrf'} }}`;
  } else if (node.type === 'check.status') {
    subLabel = `== ${node.config?.expectedStatus ?? 200}`;
  } else if (node.type === 'check.duration') {
    subLabel = `< ${node.config?.maxMs ?? 1000}ms`;
  } else if (node.type === 'check.body') {
    subLabel = `"${node.config?.containsText || ''}"`;
  }

  const borderClass = isExtractor ? 'flow-satellite-circle--extractor' : 'flow-satellite-circle--check';
  const safePosX = toFiniteNumber(posX, 0);
  const safePosY = toFiniteNumber(posY, 0);
  const zIndex = toFiniteNumber(openNoteNodeId === node.id ? 80 : (isSelected ? 20 : 2), 2);

  return `
    <div class="flow-satellite-node flow-node--squircle ${isSelected ? 'is-selected' : ''} ${isMarked ? 'is-marked' : ''} ${isRunning ? 'is-active' : ''} ${node.disabled ? 'is-disabled' : ''} ${openNoteNodeId === node.id ? 'has-open-note' : ''}"
         style="position: absolute; left: ${safePosX}px; top: ${safePosY}px; width: 42px; height: 42px; z-index: ${zIndex};"
         data-node-id="${escapeHtml(node.id)}"
         data-node-category="tools">
      
      <!-- Top Diamond Port (🔷) zum Empfangen der Verbindung vom übergeordneten Schritt -->
      <span class="flow-card-port flow-card-port--diamond flow-satellite-port--top" 
            data-port-type="in" 
            data-node-id="${escapeHtml(node.id)}" 
            title="Verbindung vom übergeordneten Schritt (🔷)"></span>

      <!-- Notiz-Badge am Satelliten wenn vorhanden -->
      ${node.note ? `
        <div class="flow-node-note-badge" 
             data-action="toggle-node-note" 
             data-node-id="${escapeHtml(node.id)}" 
             title="Notiz: ${escapeHtml(node.note)}">
          <i data-lucide="sticky-note" class="w-2.5 h-2.5 text-amber-400"></i>
        </div>
      ` : ''}

      <!-- Schwebende Mini-Toolbar auf Hover (Alles vereint) -->
      <div class="flow-card-hover-toolbar">
        <button class="sat-tool-btn ${node.disabled ? 'text-amber-400 font-bold' : 'text-slate-400 hover:text-amber-400'}" data-action="toggle-disable-node" data-node-id="${escapeHtml(node.id)}" title="${node.disabled ? 'Aktivieren' : 'Deaktivieren'}">
          <i data-lucide="power" class="w-3.5 h-3.5 ${node.disabled ? 'text-amber-400' : ''}"></i>
        </button>
        <button class="sat-tool-btn text-teal-400 hover:text-teal-300 cursor-pointer" data-action="open-workbench" data-node-id="${escapeHtml(node.id)}" title="Details & Parameter">
          <i data-lucide="sliders" class="w-3.5 h-3.5"></i>
        </button>
        <button class="sat-tool-btn flow-ai-node-action cursor-pointer" data-action="ai-chat-node" data-node-id="${escapeHtml(node.id)}" title="KI-Analyse (✨)">
          <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
        </button>
        <button class="sat-tool-btn ${node.note ? 'text-amber-400' : 'text-slate-400 hover:text-amber-400'} cursor-pointer" data-action="toggle-node-note" data-node-id="${escapeHtml(node.id)}" title="${node.note ? 'Notiz: ' + escapeHtml(node.note) : 'Notiz schreiben'}">
          <i data-lucide="sticky-note" class="w-3.5 h-3.5"></i>
        </button>
        <button class="sat-tool-btn hover:text-red-400 cursor-pointer" data-action="delete-node" data-node-id="${escapeHtml(node.id)}" title="Löschen">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
        <button class="sat-tool-btn text-slate-400 hover:text-white cursor-pointer" data-action="open-node-menu" data-node-id="${escapeHtml(node.id)}" title="Weitere Aktionen (...)">
          <i data-lucide="more-horizontal" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <!-- Inline Sticky-Note Popover -->
      ${openNoteNodeId === node.id ? `
        <div class="flow-node-note-popover" data-node-id="${escapeHtml(node.id)}">
          <div class="flow-node-note-box">
            <div class="flex items-center justify-between pb-1.5 border-b border-amber-500/20 text-xs font-semibold text-amber-400">
              <div class="flex items-center gap-1.5">
                <i data-lucide="sticky-note" class="w-3.5 h-3.5"></i>
                <span>Notiz zu diesem Schritt</span>
              </div>
              <button type="button" class="text-amber-400/70 hover:text-amber-300 cursor-pointer p-0.5" data-action="close-node-note" title="Schließen (Esc)">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
            <textarea class="flow-node-note-textarea" rows="3" placeholder="Notiz oder Kommentar eingeben..." data-node-id="${escapeHtml(node.id)}" data-action="edit-node-note-text">${escapeHtml(node.note || '')}</textarea>
            <div class="flex items-center justify-between pt-1">
              ${node.note ? `
                <button type="button" class="text-[11px] text-red-400 hover:text-red-300 flex items-center gap-1 cursor-pointer" data-action="delete-node-note" data-node-id="${escapeHtml(node.id)}">
                  <i data-lucide="trash-2" class="w-3 h-3"></i>
                  <span>Löschen</span>
                </button>
              ` : '<span></span>'}
              <button type="button" class="px-2 py-0.5 text-xs rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 cursor-pointer font-medium" data-action="close-node-note">
                Fertig
              </button>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- Inline KI-Analyse Popover -->
      ${openAiNodeId === node.id ? `
        <div class="flow-node-ai-popover" data-node-id="${escapeHtml(node.id)}">
          <div class="flow-node-ai-box">
            <div class="flow-node-ai-heading">
              <div class="flow-node-ai-title">
                <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                <span>KI-Analyse (Ollama)</span>
              </div>
              <button type="button" class="btn btn-icon btn-sm" data-action="close-node-ai" title="Schließen" aria-label="KI-Analyse schließen">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>

            ${node._aiAnalyzing ? `
              <div class="flow-node-ai-loading">
                <div class="flow-node-ai-spinner"></div>
                <div>Analysiere Schritt mit KI...</div>
                <p>Untersuche Konfiguration, Serverantworten &amp; Header</p>
              </div>
            ` : (node._aiAnalysis ? `
              <div class="flow-node-ai-content">
                <div class="flow-node-ai-meta">
                  <span class="flow-node-ai-source">
                    ${escapeHtml(node._aiAnalysis.source || 'Ollama')}
                  </span>
                  <span class="flow-node-ai-status">${node._aiAnalysis.success ? 'Empfehlung bereit' : 'Hinweis'}</span>
                </div>
                <div class="flow-node-ai-text">
                  ${escapeHtml(node._aiAnalysis.explanation || node._aiAnalysis.analysis || 'Keine Details verfügbar.')}
                </div>
                <div class="flow-node-ai-actions">
                  <button type="button" class="btn btn-secondary btn-sm" data-action="open-workbench" data-node-id="${escapeHtml(node.id)}" title="Analyse in Details öffnen">
                    <i data-lucide="sliders" class="w-3 h-3"></i>
                    <span>In Details öffnen</span>
                  </button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="close-node-ai">
                    Schließen
                  </button>
                </div>
              </div>
            ` : `
              <div class="flow-node-ai-empty">
                Keine Analyse-Ergebnisse vorhanden.
              </div>
            `)}
          </div>
        </div>
      ` : ''}

      <!-- Kreisförmiger Knoten-Körper (42x42px) -->
      <div class="flow-satellite-circle ${borderClass}">
        <div class="flow-satellite-circle-icon">
          ${renderFlowIconTemplate(icon, 'w-5 h-5')}
        </div>
      </div>

      <!-- Beschriftung unter dem Kreis -->
      <div class="flow-node-labels">
        <span class="flow-node-title" title="${escapeHtml(node.name || node.type)}">${escapeHtml(node.name || node.type)}</span>
        ${subLabel ? `<span class="flow-node-subtitle" title="${escapeHtml(subLabel)}">${escapeHtml(subLabel)}</span>` : ''}
      </div>
    </div>
  `;
}

export function renderPostmanFlowCardTemplate({ 
  node, 
  isSelected = false, 
  isMarked = false,
  index = 0, 
  testdataList = [],
  editorWidth = 380,
  editorHeight = null,
  activePhaseTab = 'action',
  openNoteNodeId = null,
  editingNoteNodeId = null,
  openAiNodeId = null,
  runningNodeId = null,
  validNodeIds = null
}) {
  const plugin = pluginRegistry.get(node.type);
  const category = plugin?.category || 'request';
  const icon = plugin?.icon || 'box';
  const isIfNode = node.type === 'flow.if';
  const isStartNode = node.type === 'flow.start';
  const isStopNode = node.type === 'flow.stop';
  const isTiming = node.type === 'timing.think';
  const isTransaction = node.type === 'flow.transaction';
  const isHttpNode = node.type.startsWith('http.');
  const isTool = node.type.startsWith('extractor.') || node.type.startsWith('check.') || category === 'tools';
  const extractList = node.config?.extract || [];
  const checkList = node.config?.checks || [];
  
  // Coordinates with default fallback (compact 6-column grid: colSpacing 160, rowSpacing 110)
  const defaultPosX = 60 + (index % 6) * 160;
  const defaultPosY = 80 + Math.floor(index / 6) * 110;
  const posX = toFiniteNumber(node.position?.x ?? defaultPosX, defaultPosX);
  const posY = toFiniteNumber(node.position?.y ?? defaultPosY, defaultPosY);

  // Wenn es sich um ein Tool / Satellit handelt -> Rendere kompakten 42x42 Satellit-Knoten!
  if (isTool) {
    return renderCircularSatelliteNodeTemplate({
      node,
      isSelected,
      isMarked,
      posX,
      posY,
      openNoteNodeId,
      editingNoteNodeId,
      isRunning: runningNodeId === node.id
    });
  }

  let roleClass = 'flow-node--default';
  let mainTitle = node.name || plugin?.title || node.type;
  let subtitleText = '';

  if (isHttpNode) {
    roleClass = 'flow-node--http';
    const defaultM = node.type === 'http.request' ? 'GET' : node.type.replace('http.', '').toUpperCase();
    const method = node.config?.method || defaultM;
    const rawUrl = node.config?.url || '';
    let urlDisplay = rawUrl;
    try {
      if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
        const u = new URL(rawUrl);
        urlDisplay = u.pathname + u.search;
      }
    } catch (_) {}
    if (!urlDisplay) urlDisplay = `${method} Request`;

    mainTitle = node.name || 'HTTP Request';
    subtitleText = rawUrl ? `${method}: ${rawUrl}` : `${method} Request`;
  } else if (isIfNode) {
    roleClass = 'flow-node--if';
    mainTitle = node.name || 'Wenn / Dann';
    const condAll = node.config?.condition?.all || [];
    const condFirst = condAll[0];
    subtitleText = condFirst ? `${condFirst.fact || 'status'} ${condFirst.op || '=='} ${condFirst.value ?? 200}` : 'Bedingung prüfen';
  } else if (isTiming) {
    roleClass = 'flow-node--timing';
    mainTitle = node.name || 'Denkzeit';
    subtitleText = node.config?.mode === 'random' ? `${node.config.recorded_ms || 2500}ms (Zufall)` : `${node.config?.max_ms || 3000}ms`;
  } else if (isTransaction) {
    roleClass = 'flow-node--transaction';
    mainTitle = node.name || node.config?.name || 'Transaktion';
    const childCount = (node.slots?.body || []).length;
    subtitleText = `${childCount} Schritte`;
  } else if (isStartNode) {
    roleClass = 'flow-node--start';
    mainTitle = 'Start';
    subtitleText = 'VU Init';
  } else if (isStopNode) {
    roleClass = 'flow-node--stop';
    mainTitle = 'Ende';
    subtitleText = 'VU Finish';
  }

  const cardWidth = 42;
  const cardHeight = 42;
  const zIndex = toFiniteNumber(openNoteNodeId === node.id ? 80 : (isSelected ? 20 : 2), 2);
  const extractorsTitle = escapeHtml(extractList.map(e => e.var || e.name || 'var').join(', '));
  const slaMsLabel = node.config?.sla_ms ? escapeHtml(`${node.config.sla_ms}ms`) : '';

  return `
    <div class="postman-flow-card flow-node--squircle ${roleClass} ${isSelected ? 'is-selected' : ''} ${isMarked ? 'is-marked' : ''} ${runningNodeId === node.id ? 'is-active' : ''} ${node.disabled ? 'is-disabled' : ''} ${openNoteNodeId === node.id ? 'has-open-note' : ''}"
         style="position: absolute; left: ${posX}px; top: ${posY}px; width: ${cardWidth}px; height: ${cardHeight}px; z-index: ${zIndex};"
         data-node-id="${escapeHtml(node.id)}"
         data-node-category="${escapeHtml(category)}">

      <!-- Notiz-Badge am Knoten wenn vorhanden -->
      ${node.note ? `
        <div class="flow-node-note-badge" 
             data-action="toggle-node-note" 
             data-node-id="${escapeHtml(node.id)}" 
             title="Notiz: ${escapeHtml(node.note)}">
          <i data-lucide="sticky-note" class="w-2.5 h-2.5 text-amber-400"></i>
        </div>
      ` : ''}

      <!-- Extraktor-Badge am Knoten wenn vorhanden -->
      ${extractList.length > 0 ? `
        <div class="flow-node-extractor-badge" 
             data-action="open-workbench" 
             data-node-id="${escapeHtml(node.id)}" 
             title="${extractList.length} Extraktor(en): ${extractorsTitle}">
          <i data-lucide="search" class="w-2.5 h-2.5 text-teal-300"></i>
          ${extractList.length > 1 ? `<span class="text-[8px] font-bold font-mono text-teal-300">${extractList.length}</span>` : ''}
        </div>
      ` : ''}

      <!-- Check-/Validator-Badge am Knoten wenn vorhanden -->
      ${checkList.length > 0 ? `
        <div class="flow-node-check-badge" 
             data-action="open-workbench" 
             data-node-id="${escapeHtml(node.id)}" 
             title="${checkList.length} Check(s)/Validierung(en)">
          <i data-lucide="shield-check" class="w-2.5 h-2.5 text-emerald-300"></i>
          ${checkList.length > 1 ? `<span class="text-[8px] font-bold font-mono text-emerald-300">${checkList.length}</span>` : ''}
        </div>
      ` : ''}

      <!-- SLA-Badge am Knoten wenn vorhanden -->
      ${(node.config?.sla_ms || node.config?.sla_class) ? `
        <div class="flow-node-sla-badge" 
             data-action="open-workbench" 
             data-node-id="${escapeHtml(node.id)}" 
             title="SLA: ${escapeHtml(node.config.sla_class || '')} ${slaMsLabel}">
          <i data-lucide="clock" class="w-2.5 h-2.5 text-purple-200"></i>
        </div>
      ` : ''}

      <!-- Schwebende Mini-Toolbar auf Hover (Alles vereint in einer Leiste) -->
      <div class="flow-card-hover-toolbar">
        <button class="sat-tool-btn text-sky-400 hover:text-sky-300 cursor-pointer" data-action="run-up-to-node" data-node-id="${escapeHtml(node.id)}" title="Ausführen bis hierhin (1-VU Debug)">
          <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
        </button>
        <button class="sat-tool-btn ${node.disabled ? 'text-amber-400 font-bold' : 'text-slate-400 hover:text-amber-400'} cursor-pointer" data-action="toggle-disable-node" data-node-id="${escapeHtml(node.id)}" title="${node.disabled ? 'Schritt aktivieren' : 'Schritt deaktivieren (Bypass)'}">
          <i data-lucide="${node.disabled ? 'eye-off' : 'eye'}" class="w-3.5 h-3.5"></i>
        </button>
        <button class="sat-tool-btn text-teal-400 hover:text-teal-300 cursor-pointer" data-action="open-workbench" data-node-id="${escapeHtml(node.id)}" title="Details & Parameter">
          <i data-lucide="sliders" class="w-3.5 h-3.5"></i>
        </button>
        <button class="sat-tool-btn flow-ai-node-action cursor-pointer" data-action="ai-chat-node" data-node-id="${escapeHtml(node.id)}" title="KI-Analyse (✨)">
          <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
        </button>
        <button class="sat-tool-btn ${node.note ? 'text-amber-400' : 'text-slate-400 hover:text-amber-400'} cursor-pointer" data-action="toggle-node-note" data-node-id="${escapeHtml(node.id)}" title="${node.note ? 'Notiz: ' + escapeHtml(node.note) : 'Notiz schreiben'}">
          <i data-lucide="sticky-note" class="w-3.5 h-3.5"></i>
        </button>
        ${!isStartNode && !isStopNode ? `
          <button class="sat-tool-btn hover:text-red-400 cursor-pointer" data-action="delete-node" data-node-id="${escapeHtml(node.id)}" title="Schritt löschen">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        ` : ''}
        <button class="sat-tool-btn text-slate-400 hover:text-white cursor-pointer" data-action="open-node-menu" data-node-id="${escapeHtml(node.id)}" title="Weitere Aktionen (...)">
          <i data-lucide="more-horizontal" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <!-- Eingangs-Port (links) - nicht für Start-Knoten -->
      ${!isStartNode ? `
        <span class="flow-card-port flow-card-port--in" data-port-type="in" data-node-id="${escapeHtml(node.id)}" title="Eingang"></span>
      ` : ''}

      <!-- Knoten-Icon zentriert im 42x42 Squircle -->
      <div class="flow-card-icon-box">
        ${renderFlowIconTemplate(icon, 'w-5 h-5')}
      </div>

      <!-- Ausgangs-Ports: Nicht für Stop-Knoten; Einfach bei normalen Nodes, Dual bei flow.if -->
      ${isStopNode ? '' : (isIfNode ? `
        <span class="flow-card-port flow-card-port--out flow-card-port--then" data-port-type="out" data-port-index="0" data-node-id="${escapeHtml(node.id)}" title="Bedingung wahr (true)"></span>
        <span class="flow-card-port flow-card-port--out flow-card-port--else" data-port-type="out" data-port-index="1" data-node-id="${escapeHtml(node.id)}" title="Bedingung falsch (false)"></span>
      ` : `
        <span class="flow-card-port flow-card-port--out" data-port-type="out" data-port-index="0" data-node-id="${escapeHtml(node.id)}" title="Ausgang verbinden"></span>
      `)}

      <!-- Rauten-Port (🔷) an der Unterseite für HTTP-Nodes zum Andocken von Checks/Tools -->
      ${isHttpNode ? `
        <span class="flow-card-port flow-card-port--diamond flow-card-port--bottom-diamond" data-port-type="out" data-port-index="1" data-node-id="${escapeHtml(node.id)}" title="Check / Extraktor verbinden (🔷)"></span>
      ` : ''}

      <!-- n8n '+' Button für schnelles Hinzufügen des nächsten Schritts (sichtbar wenn Ausgang frei oder Zielknoten nicht mehr existiert) -->
      ${(() => {
        const hasOutgoingWire = Array.isArray(node.wires) && 
          Array.isArray(node.wires[0]) && 
          node.wires[0].some(id => (validNodeIds ? validNodeIds.has(id) : true) || id.startsWith('group_'));
        return !isStopNode && !hasOutgoingWire ? `
          <button type="button" class="flow-card-quick-add" data-action="quick-add-step" data-node-id="${escapeHtml(node.id)}" title="Nächsten Schritt anfügen (+)">
            <i data-lucide="plus" class="w-2.5 h-2.5"></i>
          </button>
        ` : '';
      })()}

      <!-- Beschriftung UNTER DEM KNOTEN (wie in n8n) -->
      <div class="flow-node-labels">
        <span class="flow-node-title" title="${escapeHtml(mainTitle)}">${escapeHtml(mainTitle)}</span>
        ${subtitleText ? `<span class="flow-node-subtitle" title="${escapeHtml(subtitleText)}">${escapeHtml(subtitleText)}</span>` : ''}
        ${extractList.length > 0 ? `
          <div class="flex items-center justify-center gap-1 mt-0.5 flex-wrap">
            ${extractList.map(e => `
              <span class="inline-flex items-center px-1 py-0.2 rounded text-[8px] font-mono bg-teal-500/20 text-teal-300 border border-teal-500/30 truncate max-w-[100px]" title="Exportiert: {{ ${escapeHtml(e.var || e.name || 'var')} }}">
                {{ ${escapeHtml(e.var || e.name || 'var')} }}
              </span>
            `).join('')}
          </div>
        ` : ''}
        ${(node.config?.sla_ms || node.config?.sla_class) ? `
          <div class="flex items-center justify-center gap-1 mt-0.5">
            <span class="inline-flex items-center px-1 py-0.2 rounded text-[8px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30 truncate max-w-[110px]" title="SLA-Ziel: ${escapeHtml(node.config.sla_class || '')} ${slaMsLabel}">
              ⏱️ ${escapeHtml(node.config.sla_class ? node.config.sla_class : (node.config.sla_ms + 'ms'))}
            </span>
          </div>
        ` : ''}
      </div>

      <!-- Inline Sticky-Note Popover -->
      ${openNoteNodeId === node.id ? `
        <div class="flow-node-note-popover" data-node-id="${escapeHtml(node.id)}">
          <div class="flow-node-note-box">
            <div class="flex items-center justify-between pb-1.5 border-b border-amber-500/20 text-xs font-semibold text-amber-400">
              <div class="flex items-center gap-1.5">
                <i data-lucide="sticky-note" class="w-3.5 h-3.5"></i>
                <span>Notiz zu diesem Schritt</span>
              </div>
              <button type="button" class="text-amber-400/70 hover:text-amber-300 cursor-pointer p-0.5" data-action="close-node-note" title="Schließen (Esc)">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
            <textarea class="flow-node-note-textarea" rows="3" placeholder="Notiz oder Kommentar eingeben..." data-node-id="${escapeHtml(node.id)}" data-action="edit-node-note-text">${escapeHtml(node.note || '')}</textarea>
            <div class="flex items-center justify-between pt-1">
              ${node.note ? `
                <button type="button" class="text-[11px] text-red-400 hover:text-red-300 flex items-center gap-1 cursor-pointer" data-action="delete-node-note" data-node-id="${escapeHtml(node.id)}">
                  <i data-lucide="trash-2" class="w-3 h-3"></i>
                  <span>Löschen</span>
                </button>
              ` : '<span></span>'}
              <button type="button" class="px-2 py-0.5 text-xs rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 cursor-pointer font-medium" data-action="close-node-note">
                Fertig
              </button>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- Inline KI-Analyse Popover -->
      ${openAiNodeId === node.id ? `
        <div class="flow-node-ai-popover" data-node-id="${escapeHtml(node.id)}">
          <div class="flow-node-ai-box">
            <div class="flow-node-ai-heading">
              <div class="flow-node-ai-title">
                <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                <span>KI-Analyse (Ollama)</span>
              </div>
              <button type="button" class="btn btn-icon btn-sm" data-action="close-node-ai" title="Schließen" aria-label="KI-Analyse schließen">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>

            ${node._aiAnalyzing ? `
              <div class="flow-node-ai-loading">
                <div class="flow-node-ai-spinner"></div>
                <div>Analysiere Schritt mit KI...</div>
                <p>Untersuche Konfiguration, Serverantworten &amp; Header</p>
              </div>
            ` : (node._aiAnalysis ? `
              <div class="flow-node-ai-content">
                <div class="flow-node-ai-meta">
                  <span class="flow-node-ai-source">
                    ${escapeHtml(node._aiAnalysis.source || 'Ollama')}
                  </span>
                  <span class="flow-node-ai-status">${node._aiAnalysis.success ? 'Empfehlung bereit' : 'Hinweis'}</span>
                </div>
                <div class="flow-node-ai-text">
                  ${escapeHtml(node._aiAnalysis.explanation || node._aiAnalysis.analysis || 'Keine Details verfügbar.')}
                </div>
                <div class="flow-node-ai-actions">
                  <button type="button" class="btn btn-secondary btn-sm" data-action="open-workbench" data-node-id="${escapeHtml(node.id)}" title="Analyse in Details öffnen">
                    <i data-lucide="sliders" class="w-3 h-3"></i>
                    <span>In Details öffnen</span>
                  </button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="close-node-ai">
                    Schließen
                  </button>
                </div>
              </div>
            ` : `
              <div class="flow-node-ai-empty">
                Keine Analyse-Ergebnisse vorhanden.
              </div>
            `)}
          </div>
        </div>
      ` : ''}

    </div>
  `;
}

/**
 * Rendert eine kompakte Proxy-Karte für eine eingeklappte Gruppe (Spart maximal Platz auf dem Canvas)
 */
export function renderCollapsedGroupProxyCardTemplate({
  group,
  memberNodes = [],
  index = 0,
  isSelected = false
}) {
  const minX = memberNodes.length
    ? Math.min(...memberNodes.map((n, i) => toFiniteNumber(n.position?.x ?? (80 + i * 360), 80 + i * 360)))
    : 80;
  const minY = memberNodes.length
    ? Math.min(...memberNodes.map(n => toFiniteNumber(n.position?.y ?? 140, 140)))
    : 140;
  const posX = toFiniteNumber(group.position?.x ?? minX, minX);
  const posY = toFiniteNumber(group.position?.y ?? minY, minY);

  const groupWidth = toFiniteNumber(group.width || 190, 190);

  return `
    <div class="postman-flow-card flow-group-collapsed-card ${isSelected ? 'is-selected' : ''}" 
         data-node-id="group_${escapeHtml(group.id)}" 
         data-group-id="${escapeHtml(group.id)}"
         style="left: ${posX}px; top: ${posY}px; width: ${groupWidth}px;">
      
      <!-- Input Port -->
      <span class="flow-card-port flow-card-port--in" data-port-type="in" data-node-id="group_${escapeHtml(group.id)}" title="Eingang"></span>

      <!-- Header -->
      <div class="flow-card-header flex items-center justify-between">
        <div class="flex items-center space-x-1.5 min-w-0 pr-1">
          <div class="flow-card-icon-box shrink-0">
            <i data-lucide="boxes" class="w-3.5 h-3.5 text-indigo-400"></i>
          </div>
          <span class="flow-card-title truncate font-bold text-indigo-300" title="${escapeHtml(group.name || 'Gruppe')}">${escapeHtml(group.name || 'Gruppe')}</span>
        </div>

        <div class="flex items-center space-x-1 shrink-0">
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 font-mono" title="${memberNodes.length} Schritte zusammengefasst">⊞ ${memberNodes.length}</span>
          <button type="button" class="flow-card-header-btn text-indigo-300 hover:text-white hover:bg-indigo-500/30" data-action="toggle-group-collapse" data-group-id="${escapeHtml(group.id)}" title="Gruppe aufklappen">
            <i data-lucide="maximize-2" class="w-3 h-3"></i>
          </button>
        </div>
      </div>

      <!-- Output Port -->
      <span class="flow-card-port flow-card-port--out" data-port-type="out" data-node-id="group_${escapeHtml(group.id)}" data-port-index="0" title="Ausgang"></span>

      <!-- Resize Grip Ecke unten rechts -->
      <div class="flow-card-corner-resizer" data-node-id="group_${escapeHtml(group.id)}" data-group-id="${escapeHtml(group.id)}" title="Gruppengröße anpassen (Ecke ziehen)">
        <svg viewBox="0 0 8 8" width="8" height="8" class="pointer-events-none opacity-50">
          <path d="M7 1L1 7M7 4L4 7M7 7L7 7" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
        </svg>
      </div>
    </div>
  `;
}

/**
 * Erzeugt die SVG-Pfade für alle Verbindungsdrähte im aktuellen Canvas
 */
export function renderWiresSvgContent(nodes, nodeMap, groups = []) {
  let svg = '';
  const cardWidth = 190;
  const groupMap = new Map((groups || []).map(g => [g.id, g]));

  const getEffectivePortCoords = (nodeId, isSource, portIdx = 0) => {
    const node = nodeMap.get(nodeId);
    if (!node || node.type === 'flow.note') return null;

    const group = node.groupId ? groupMap.get(node.groupId) : null;
    if (group && group.collapsed) {
      const memberNodes = nodes.filter(n => n.groupId === group.id);
      const minX = memberNodes.length
        ? Math.min(...memberNodes.map(n => {
            const fallbackX = 80 + nodes.indexOf(n) * 360;
            return toFiniteNumber(n.position?.x ?? fallbackX, fallbackX);
          }))
        : 80;
      const minY = memberNodes.length
        ? Math.min(...memberNodes.map(n => toFiniteNumber(n.position?.y ?? 140, 140)))
        : 140;
      const posX = toFiniteNumber(group.position?.x ?? minX, minX);
      const posY = toFiniteNumber(group.position?.y ?? minY, minY);

      if (isSource) {
        return {
          id: `group_${group.id}`,
          x: posX + 190,
          y: posY + 19,
          groupId: group.id
        };
      } else {
        return {
          id: `group_${group.id}`,
          x: posX,
          y: posY + 19,
          groupId: group.id
        };
      }
    }

    const idx = nodes.indexOf(node);
    const defaultSrcX = 60 + (idx % 6) * 160;
    const defaultSrcY = 80 + Math.floor(idx / 6) * 110;
    const srcX = toFiniteNumber(node.position?.x ?? defaultSrcX, defaultSrcX);
    const srcY = toFiniteNumber(node.position?.y ?? defaultSrcY, defaultSrcY);
    const isIfNode = node.type === 'flow.if';
    const isTool = node.type.startsWith('extractor.') || node.type.startsWith('check.') || node.category === 'tools';
    const effectiveW = 42;
    const effectiveH = 42;

    if (isSource) {
      if (isTool || (portIdx > 0 && !isIfNode)) {
        // Rauten-Port an der Unterseite (für Extraktor / Check / Tool)
        return { id: node.id, x: srcX + 21, y: srcY + 42, isAttachment: true, groupId: null };
      }
      const portY = isIfNode ? (portIdx === 0 ? srcY + 14 : srcY + 28) : (srcY + 21);
      return {
        id: node.id,
        x: srcX + 42,
        y: portY,
        isAttachment: false,
        groupId: null
      };
    } else {
      if (isTool) {
        // Obere Raute des Tools
        return {
          id: node.id,
          x: srcX + 21,
          y: srcY,
          isAttachment: true,
          groupId: null
        };
      }
      return {
        id: node.id,
        x: srcX,
        y: srcY + 21,
        isAttachment: false,
        groupId: null
      };
    }
  };

  const renderedWireKeys = new Set();

  for (let idx = 0; idx < nodes.length; idx++) {
    const node = nodes[idx];
    const wires = node.wires;
    if (!Array.isArray(wires)) continue;

    for (let portIdx = 0; portIdx < wires.length; portIdx++) {
      const portWires = wires[portIdx] || [];

      for (const targetId of portWires) {
        const srcCoords = getEffectivePortCoords(node.id, true, portIdx);
        const tgtCoords = getEffectivePortCoords(targetId, false, 0);

        if (!srcCoords || !tgtCoords) continue;

        // Wenn beide in der gleichen eingeklappten Gruppe liegen -> interne Drahtverbindung verbergen!
        if (srcCoords.groupId && tgtCoords.groupId && srcCoords.groupId === tgtCoords.groupId) {
          continue;
        }

        const wireKey = `${srcCoords.id}__${portIdx}__${tgtCoords.id}`;
        if (renderedWireKeys.has(wireKey)) continue;
        renderedWireKeys.add(wireKey);

        const isAttachment = Boolean(srcCoords.isAttachment || tgtCoords.isAttachment);
        const pathData = isAttachment
          ? createVerticalAttachmentPath(srcCoords.x, srcCoords.y, tgtCoords.x, tgtCoords.y)
          : createBezierWirePath(srcCoords.x, srcCoords.y, tgtCoords.x, tgtCoords.y);

        if (isAttachment) {
          const midX = (srcCoords.x + tgtCoords.x) / 2;
          const midY = (srcCoords.y + tgtCoords.y) / 2;
          svg += `
            <g class="flow-wire-group flow-wire-group--attachment" data-wire-from="${escapeHtml(srcCoords.id)}" data-wire-port="${portIdx}" data-wire-to="${escapeHtml(tgtCoords.id)}">
              <path class="flow-wire-hitbox" d="${pathData}" />
              <path class="flow-wire-attachment-line" d="${pathData}" />
              <rect x="${midX - 18}" y="${midY - 7}" width="36" height="15" rx="4" class="flow-wire-pill-bg" />
              <text x="${midX}" y="${midY + 4}" text-anchor="middle" class="flow-wire-pill-text">1 item</text>
              <g class="flow-wire-trash-btn" data-action="delete-wire" data-wire-from="${escapeHtml(srcCoords.id)}" data-wire-port="${portIdx}" data-wire-to="${escapeHtml(tgtCoords.id)}" transform="translate(${midX}, ${midY})">
                <circle r="11" class="flow-wire-trash-circle" />
                <path class="flow-wire-trash-icon" d="M -4.5 -2.5 h 9 M -2 -2.5 v -1 a 1 1 0 0 1 1 -1 h 2 a 1 1 0 0 1 1 1 v 1 M -3.5 -0.5 v 5 a 1.2 1.2 0 0 0 1.2 1.2 h 4.6 a 1.2 1.2 0 0 0 1.2 -1.2 v -5 M -1.2 0.8 v 3.2 M 1.2 0.8 v 3.2" />
              </g>
            </g>
          `;
        } else {
          const midX = (srcCoords.x + tgtCoords.x) / 2;
          const midY = (srcCoords.y + tgtCoords.y) / 2;
          svg += `
            <g class="flow-wire-group" data-wire-from="${escapeHtml(srcCoords.id)}" data-wire-port="${portIdx}" data-wire-to="${escapeHtml(tgtCoords.id)}">
              <path class="flow-wire-hitbox" d="${pathData}" />
              <path class="flow-wire-line" d="${pathData}" marker-end="url(#flow-wire-arrow)" />
              <rect x="${midX - 18}" y="${midY - 14}" width="36" height="15" rx="4" class="flow-wire-pill-bg" />
              <text x="${midX}" y="${midY - 3}" text-anchor="middle" class="flow-wire-pill-text">1 item</text>
              <g class="flow-wire-trash-btn" data-action="delete-wire" data-wire-from="${escapeHtml(srcCoords.id)}" data-wire-port="${portIdx}" data-wire-to="${escapeHtml(tgtCoords.id)}" transform="translate(${midX}, ${midY})">
                <circle r="11" class="flow-wire-trash-circle" />
                <path class="flow-wire-trash-icon" d="M -4.5 -2.5 h 9 M -2 -2.5 v -1 a 1 1 0 0 1 1 -1 h 2 a 1 1 0 0 1 1 1 v 1 M -3.5 -0.5 v 5 a 1.2 1.2 0 0 0 1.2 1.2 h 4.6 a 1.2 1.2 0 0 0 1.2 -1.2 v -5 M -1.2 0.8 v 3.2 M 1.2 0.8 v 3.2" />
              </g>
            </g>
          `;
        }
      }
    }
  }

  return svg;
}

export function createVerticalAttachmentPath(x1, y1, x2, y2) {
  const dy = Math.max(30, Math.abs(y2 - y1) * 0.5);
  const cy1 = y2 >= y1 ? y1 + dy : y1 - dy;
  const cy2 = y2 >= y1 ? y2 - dy : y2 + dy;
  return `M ${x1} ${y1} C ${x1} ${cy1}, ${x2} ${cy2}, ${x2} ${y2}`;
}

/**
 * Berechnet die Bezier-Kurve zwischen Start- und Zielkoordinaten
 */
export function createBezierWirePath(x1, y1, x2, y2) {
  if (x2 >= x1) {
    const dx = Math.max(30, (x2 - x1) * 0.5);
    const cx1 = x1 + dx;
    const cx2 = x2 - dx;
    return `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;
  } else {
    // S-Kurve / Umbruch, wenn Ziel links oder unterhalb des Startpunkts liegt:
    // Startet horizontal nach rechts und schwingt sauber von links in den Ziel-Port ein
    const dy = Math.abs(y2 - y1);
    const loopOffset = Math.max(40, Math.min(100, dy * 0.45 + (x1 - x2) * 0.25));
    const cx1 = x1 + loopOffset;
    const cy1 = y1;
    const cx2 = x2 - loopOffset;
    const cy2 = y2;
    return `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
  }
}

/**
 * Rendert das n8n-inspirierte Node Actions Context-Menü
 */
export function renderNodeContextMenuTemplate({ node, posX, posY, isMac = true, selectedCount = 0 }) {
  const modKey = isMac ? '⌘' : 'Ctrl';
  const altKey = isMac ? '⌥' : 'Alt';
  const shiftKey = isMac ? '⇧' : 'Shift';
  const isDeactivated = Boolean(node.disabled);
  const multi = selectedCount > 1;
  const safePosX = toFiniteNumber(posX, 0);
  const safePosY = toFiniteNumber(posY, 0);

  return `
    <div class="flow-node-context-menu" id="flow-node-context-menu" style="left: ${safePosX}px; top: ${safePosY}px;" data-node-id="${escapeHtml(node.id)}">
      
      <!-- In Transaktion gruppieren -->
      <button type="button" class="flow-context-item" data-menu-action="group-node" data-node-id="${escapeHtml(node.id)}">
        <div class="flex items-center space-x-2">
          <i data-lucide="boxes" class="w-3.5 h-3.5 text-indigo-400"></i>
          <span>${multi ? `${selectedCount} Schritte in Transaktion gruppieren` : 'In Transaktion gruppieren'}</span>
        </div>
        <div class="flow-context-shortcut">
          <span>${modKey}</span>
          <span>G</span>
        </div>
      </button>

      <!-- Schritt in Transaktion vs. außerhalb hinzufügen falls Node in Gruppe -->
      ${node.groupId ? `
        <button type="button" class="flow-context-item" data-menu-action="add-step-inside" data-node-id="${escapeHtml(node.id)}">
          <div class="flex items-center space-x-2">
            <i data-lucide="plus-circle" class="w-3.5 h-3.5 text-indigo-400"></i>
            <span>Schritt in Transaktion einfügen</span>
          </div>
        </button>
        <button type="button" class="flow-context-item" data-menu-action="add-step-outside" data-node-id="${escapeHtml(node.id)}">
          <div class="flex items-center space-x-2">
            <i data-lucide="log-out" class="w-3.5 h-3.5 text-emerald-400"></i>
            <span>Schritt nach Transaktion fortsetzen</span>
          </div>
        </button>
      ` : ''}

      <!-- Deactivate / Activate -->
      <button type="button" class="flow-context-item" data-menu-action="toggle-disable" data-node-id="${escapeHtml(node.id)}">
        <div class="flex items-center space-x-2">
          <i data-lucide="${isDeactivated ? 'eye' : 'eye-off'}" class="w-3.5 h-3.5 ${isDeactivated ? 'text-amber-400' : 'text-slate-400'}"></i>
          <span>${multi ? `${selectedCount} Schritte ${isDeactivated ? 'aktivieren' : 'deaktivieren'}` : (isDeactivated ? 'Aktivieren' : 'Deaktivieren')}</span>
        </div>
        <div class="flow-context-shortcut">
          <span>D</span>
        </div>
      </button>

      <!-- Rename -->
      <button type="button" class="flow-context-item" data-menu-action="rename-node" data-node-id="${escapeHtml(node.id)}">
        <div class="flex items-center space-x-2">
          <i data-lucide="pencil" class="w-3.5 h-3.5 text-slate-400"></i>
          <span>Umbenennen</span>
        </div>
        <div class="flow-context-shortcut">
          <span>Space</span>
        </div>
      </button>

      <!-- Duplicate -->
      <button type="button" class="flow-context-item" data-menu-action="duplicate-node" data-node-id="${escapeHtml(node.id)}">
        <div class="flex items-center space-x-2">
          <i data-lucide="copy" class="w-3.5 h-3.5 text-slate-400"></i>
          <span>Duplizieren</span>
        </div>
        <div class="flow-context-shortcut">
          <span>${modKey}</span>
          <span>D</span>
        </div>
      </button>

      <!-- Notiz hinzufügen / bearbeiten / entfernen -->
      ${node.note ? `
        <button type="button" class="flow-context-item" data-menu-action="edit-node-note" data-node-id="${escapeHtml(node.id)}">
          <div class="flex items-center space-x-2">
            <i data-lucide="edit-3" class="w-3.5 h-3.5 text-amber-400"></i>
            <span>Notiz bearbeiten</span>
          </div>
        </button>
        <button type="button" class="flow-context-item" data-menu-action="delete-node-note" data-node-id="${escapeHtml(node.id)}">
          <div class="flex items-center space-x-2">
            <i data-lucide="message-square-off" class="w-3.5 h-3.5 text-rose-400"></i>
            <span>Notiz entfernen</span>
          </div>
        </button>
      ` : `
        <button type="button" class="flow-context-item" data-menu-action="add-node-note" data-node-id="${escapeHtml(node.id)}">
          <div class="flex items-center space-x-2">
            <i data-lucide="sticky-note" class="w-3.5 h-3.5 text-amber-400"></i>
            <span>Notiz hinzufügen</span>
          </div>
        </button>
      `}

      <div class="flow-context-divider"></div>

      <!-- Execute step -->
      <button type="button" class="flow-context-item" data-menu-action="execute-step" data-node-id="${escapeHtml(node.id)}">
        <div class="flex items-center space-x-2">
          <i data-lucide="play" class="w-3.5 h-3.5 text-sky-400"></i>
          <span>Ausführen bis hierhin</span>
        </div>
      </button>

      <!-- Open details -->
      <button type="button" class="flow-context-item" data-menu-action="open-workbench" data-node-id="${escapeHtml(node.id)}">
        <div class="flex items-center space-x-2">
          <i data-lucide="sliders" class="w-3.5 h-3.5 text-teal-400"></i>
          <span>Details & Parameter</span>
        </div>
        <div class="flow-context-shortcut">
          <span>↵</span>
        </div>
      </button>

      <!-- Add node to chat -->
      <button type="button" class="flow-context-item flow-context-item--ai" data-menu-action="add-to-chat" data-node-id="${escapeHtml(node.id)}">
        <div class="flex items-center space-x-2">
          <i data-lucide="sparkles" class="w-3.5 h-3.5 text-purple-400"></i>
          <span>An KI-Chat übergeben</span>
        </div>
        <div class="flow-context-shortcut">
          <span>${altKey}</span>
          <span>I</span>
        </div>
      </button>

      <div class="flow-context-divider"></div>

      <!-- Tidy up workflow -->
      <button type="button" class="flow-context-item" data-menu-action="tidy-up">
        <div class="flex items-center space-x-2">
          <i data-lucide="layout-grid" class="w-3.5 h-3.5 text-indigo-400"></i>
          <span>Auto-Layout (Aufräumen)</span>
        </div>
      </button>

      <!-- Select all -->
      <button type="button" class="flow-context-item" data-menu-action="select-all">
        <div class="flex items-center space-x-2">
          <i data-lucide="check-square" class="w-3.5 h-3.5 text-slate-400"></i>
          <span>Alle auswählen</span>
        </div>
        <div class="flow-context-shortcut">
          <span>${modKey}</span>
          <span>A</span>
        </div>
      </button>

      <!-- Clear selection -->
      <button type="button" class="flow-context-item" data-menu-action="clear-selection">
        <div class="flex items-center space-x-2">
          <i data-lucide="square" class="w-3.5 h-3.5 text-slate-400"></i>
          <span>Auswahl aufheben</span>
        </div>
      </button>

      <div class="flow-context-divider"></div>

      <!-- Delete -->
      <button type="button" class="flow-context-item flow-context-item--danger" data-menu-action="delete-node" data-node-id="${escapeHtml(node.id)}">
        <div class="flex items-center space-x-2">
          <i data-lucide="trash-2" class="w-3.5 h-3.5 text-rose-400"></i>
          <span>${multi ? `${selectedCount} Schritte löschen` : 'Löschen'}</span>
        </div>
        <div class="flow-context-shortcut">
          <span>Del</span>
        </div>
      </button>

    </div>
  `;
}

/**
 * Rendert das Auswahl-Menü für den nächsten Schritt nach Klick auf '+'
 */
export function renderQuickAddPickerTemplate({ nodeId, posX, posY, isInTransaction = false, groupName = '', activeScope = 'inside' }) {
  const safePosX = toFiniteNumber(posX, 0);
  const safePosY = toFiniteNumber(posY, 0);
  return `
    <div class="flow-quick-add-picker" id="flow-quick-add-picker" style="left: ${safePosX}px; top: ${safePosY}px;" data-source-node-id="${escapeHtml(nodeId)}">
      <div class="flow-quick-picker-header">
        <span>Nächsten Schritt auswählen</span>
        <button type="button" class="flow-quick-picker-close" data-action="close-quick-picker" title="Schließen">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      ${isInTransaction ? `
        <!-- Scope Switcher: In Transaktion vs. Außerhalb -->
        <div class="flow-quick-picker-scope-toggle">
          <button type="button" class="flow-picker-scope-btn ${activeScope === 'inside' ? 'is-active' : ''}" data-scope="inside" title="Neuen Schritt innerhalb von '${escapeHtml(groupName)}' einbetten">
            <i data-lucide="corner-down-right" class="w-3.5 h-3.5"></i>
            <span class="truncate">In "${escapeHtml(groupName)}"</span>
          </button>
          <button type="button" class="flow-picker-scope-btn ${activeScope === 'outside' ? 'is-active' : ''}" data-scope="outside" title="Neuen Schritt außerhalb der Transaktion anfügen">
            <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
            <span class="truncate">Außerhalb</span>
          </button>
        </div>
      ` : ''}
      <div class="flow-quick-picker-list">
        <button type="button" class="flow-quick-picker-item" data-plugin-type="http.request">
          <div class="flow-quick-picker-icon text-sky-400"><i data-lucide="globe" class="w-4 h-4"></i></div>
          <div class="flow-quick-picker-info">
            <span class="flow-quick-picker-title">HTTP Request</span>
            <span class="flow-quick-picker-desc">Web-Abfrage (GET, POST, Header)</span>
          </div>
        </button>
        <button type="button" class="flow-quick-picker-item" data-plugin-type="flow.transaction">
          <div class="flow-quick-picker-icon text-purple-400"><i data-lucide="folder" class="w-4 h-4"></i></div>
          <div class="flow-quick-picker-info">
            <span class="flow-quick-picker-title">Transaktion</span>
            <span class="flow-quick-picker-desc">Gruppe / Messbereich mit SLA</span>
          </div>
        </button>
        <button type="button" class="flow-quick-picker-item" data-plugin-type="timing.think">
          <div class="flow-quick-picker-icon text-amber-400"><i data-lucide="clock" class="w-4 h-4"></i></div>
          <div class="flow-quick-picker-info">
            <span class="flow-quick-picker-title">Denkzeit / Pause</span>
            <span class="flow-quick-picker-desc">Benutzer-Verzögerung simulieren</span>
          </div>
        </button>
        <button type="button" class="flow-quick-picker-item" data-plugin-type="flow.if">
          <div class="flow-quick-picker-icon text-teal-400"><i data-lucide="git-branch" class="w-4 h-4"></i></div>
          <div class="flow-quick-picker-info">
            <span class="flow-quick-picker-title">Bedingung (If / Else)</span>
            <span class="flow-quick-picker-desc">Verzweigung basierend auf Status/Variablen</span>
          </div>
        </button>
        <button type="button" class="flow-quick-picker-item" data-plugin-type="flow.stop">
          <div class="flow-quick-picker-icon text-rose-400"><i data-lucide="octagon-x" class="w-4 h-4"></i></div>
          <div class="flow-quick-picker-info">
            <span class="flow-quick-picker-title">Stop VU</span>
            <span class="flow-quick-picker-desc">Virtuellen Benutzer beenden</span>
          </div>
        </button>
      </div>
    </div>
  `;
}

/**
 * Wandelt Markdown-Syntax sicher in formatiertes HTML um
 */
export function renderMarkdownHtml(mdText) {
  if (!mdText || typeof mdText !== 'string' || !mdText.trim()) {
    return '<span class="text-xs text-[var(--text-muted)] italic">Keine Notizen erfasst. Doppelklicken zum Bearbeiten.</span>';
  }

  // 1. Zuerst HTML escapen (XSS-Schutz)
  let html = escapeHtml(mdText);

  // 2. Fenced Code Blocks (```lang ... ```)
  html = html.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (match, lang, code) => {
    return `<pre class="flow-note-code-block"><code>${code.trim()}</code></pre>`;
  });

  // 3. Inline Code (`code`)
  html = html.replace(/`([^`]+)`/g, '<code class="flow-note-code-inline">$1</code>');

  // 4. Überschriften (#, ##, ###)
  html = html.replace(/^### (.*$)/gim, '<h4 class="flow-note-h4">$1</h4>');
  html = html.replace(/^## (.*$)/gim, '<h3 class="flow-note-h3">$1</h3>');
  html = html.replace(/^# (.*$)/gim, '<h2 class="flow-note-h2">$1</h2>');

  // 5. Checkboxen / Task-Listen (- [x] und - [ ])
  html = html.replace(/^- \[x\] (.*$)/gim, '<div class="flow-note-task is-checked"><span class="flow-note-check">✓</span><span>$1</span></div>');
  html = html.replace(/^- \[ \] (.*$)/gim, '<div class="flow-note-task"><span class="flow-note-box"></span><span>$1</span></div>');

  // 6. Listenpunkte (- text oder * text)
  html = html.replace(/^[-*] (.*$)/gim, '<li class="flow-note-li">$1</li>');

  // 7. Zitate / Blockquotes (> text)
  html = html.replace(/^> (.*$)/gim, '<blockquote class="flow-note-quote">$1</blockquote>');

  // 8. Fett (**text**) und Kursiv (*text*)
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // 9. Links [text](url) with strict protocol allowlist
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label, rawHref) => {
    const normalizedUrl = decodeBasicHtmlEntities(rawHref).trim();
    if (!ALLOWED_MARKDOWN_URL_RE.test(normalizedUrl) || CONTROL_CHAR_RE.test(normalizedUrl)) {
      return label;
    }
    return `<a href="${escapeHtml(normalizedUrl)}" target="_blank" rel="noopener noreferrer" class="flow-note-link">${label}</a>`;
  });

  // 10. Zeilenumbrüche
  html = html.replace(/\n/g, '<br>');

  // Aufräumen von Zeilenumbrüchen nach Block-Elementen
  html = html.replace(/(<\/h[234]>|<\/pre>|<\/blockquote>|<\/li>|<\/div>)<br>/g, '$1');

  return html;
}

/**
 * Rendert eine Notiz-Karte (Sticky Note) für den Canvas:
 * - Nicht konnektierbar (keine Ports)
 * - Einklappbar / Aufklappbar
 * - Formatiertes Markdown im View-Modus & Direkter Inline-Editor im Edit-Modus
 */
export function renderNoteCardTemplate({ node, isSelected = false, isMarked = false, index = 0 }) {
  const isCollapsed = Boolean(node.config?.collapsed);
  const isEditing = Boolean(node._editing);
  const color = node.config?.color || 'amber';
  const title = node.name || node.config?.title || 'Notiz';
  const text = node.config?.text || '';

  const defaultPosX = 80 + (index % 4) * 280;
  const defaultPosY = 100 + Math.floor(index / 4) * 160;
  const posX = toFiniteNumber(node.position?.x ?? defaultPosX, defaultPosX);
  const posY = toFiniteNumber(node.position?.y ?? defaultPosY, defaultPosY);
  const cardWidth = isCollapsed
    ? toFiniteNumber(node.width || 230, 230)
    : toFiniteNumber(node.width || 320, 320);
  const cardHeight = isCollapsed ? 38 : toFiniteNumber(node.height || 220, 220);
  const zIndex = toFiniteNumber(isSelected ? 25 : 3, 3);

  if (isCollapsed) {
    return `
      <div class="flow-note-card flow-note-card--${escapeHtml(color)} is-collapsed ${isSelected ? 'is-selected' : ''} ${isMarked ? 'is-marked' : ''}"
           style="position: absolute; left: ${posX}px; top: ${posY}px; width: ${cardWidth}px; height: 38px; z-index: ${zIndex};"
           data-node-id="${escapeHtml(node.id)}"
           data-is-note="true">
        <div class="flow-note-header flow-note-drag-handle">
          <div class="flex items-center gap-2 overflow-hidden flex-1">
            <i data-lucide="sticky-note" class="w-4 h-4 text-amber-400 shrink-0"></i>
            <span class="flow-note-title text-xs font-semibold truncate" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" class="flow-note-btn" data-action="toggle-collapse-note" data-node-id="${escapeHtml(node.id)}" title="Notiz aufklappen">
              <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" class="flow-note-btn text-rose-400 hover:text-rose-300" data-action="delete-node" data-node-id="${escapeHtml(node.id)}" title="Notiz löschen">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="flow-note-card flow-note-card--${escapeHtml(color)} ${isSelected ? 'is-selected' : ''} ${isMarked ? 'is-marked' : ''}"
         style="position: absolute; left: ${posX}px; top: ${posY}px; width: ${cardWidth}px; height: ${cardHeight}px; z-index: ${zIndex};"
         data-node-id="${escapeHtml(node.id)}"
         data-is-note="true">
      
      <!-- Notiz Header mit Drag Handle -->
      <div class="flow-note-header flow-note-drag-handle">
        <div class="flex items-center gap-1.5 overflow-hidden flex-1">
          <i data-lucide="sticky-note" class="w-4 h-4 text-amber-400 shrink-0"></i>
          <input type="text" class="flow-note-title-input text-xs font-semibold bg-transparent border-none outline-none focus:bg-white/10 rounded px-1 flex-1 truncate" value="${escapeHtml(title)}" data-node-id="${escapeHtml(node.id)}" placeholder="Titel der Notiz...">
        </div>

        <div class="flex items-center gap-1 shrink-0">
          <button type="button" class="flow-note-btn flow-note-color-btn" data-action="cycle-note-color" data-node-id="${escapeHtml(node.id)}" title="Farbe wechseln">
            <span class="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
          </button>
          <button type="button" class="flow-note-btn ${isEditing ? 'text-teal-400 bg-teal-500/20' : 'text-slate-400'}" data-action="toggle-edit-note" data-node-id="${escapeHtml(node.id)}" title="${isEditing ? 'Markdown-Vorschau' : 'Markdown bearbeiten'}">
            <i data-lucide="${isEditing ? 'eye' : 'edit-3'}" class="w-3.5 h-3.5"></i>
          </button>
          <button type="button" class="flow-note-btn" data-action="toggle-collapse-note" data-node-id="${escapeHtml(node.id)}" title="Notiz einklappen">
            <i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>
          </button>
          <button type="button" class="flow-note-btn text-rose-400 hover:text-rose-300" data-action="delete-node" data-node-id="${escapeHtml(node.id)}" title="Notiz löschen">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- Notiz Inhalt -->
      <div class="flow-note-body">
        ${isEditing ? `
          <textarea class="flow-note-textarea font-mono text-xs" data-node-id="${escapeHtml(node.id)}" placeholder="Markdown eingeben... (# Überschrift, - Liste, **Fett**, 'Code')">${escapeHtml(text)}</textarea>
        ` : `
          <div class="flow-note-markdown select-text" data-action="dblclick-edit-note" data-node-id="${escapeHtml(node.id)}" title="Doppelklick zum Bearbeiten">
            ${renderMarkdownHtml(text)}
          </div>
        `}
      </div>

      <!-- Corner Resizer Handle für Notiz-Größe -->
      <span class="flow-card-corner-resizer" data-node-id="${escapeHtml(node.id)}" title="Größe anpassen"></span>
    </div>
  `;
}

/**
 * Renders the 42x42 squircle drag-ghost element with role styling, ports, and icon.
 */
export function renderSquircleDragGhostTemplate({
  icon = 'box',
  roleClass = '',
  showInPort = false,
  showOutPort = false,
  showBottomDiamond = false,
  showTopDiamond = false
} = {}) {
  const safeRoleClass = roleClass ? ` ${escapeHtml(roleClass)}` : '';
  return `
    <div class="flow-drag-ghost-squircle${safeRoleClass}">
      ${showInPort ? '<span class="flow-drag-ghost-port flow-drag-ghost-port--in"></span>' : ''}
      ${showOutPort ? '<span class="flow-drag-ghost-port flow-drag-ghost-port--out"></span>' : ''}
      ${showBottomDiamond ? '<span class="flow-drag-ghost-port flow-drag-ghost-port--bottom-diamond"></span>' : ''}
      ${showTopDiamond ? '<span class="flow-drag-ghost-port flow-drag-ghost-port--top-diamond"></span>' : ''}
      <div class="flow-drag-ghost-icon">
        ${renderFlowIconTemplate(icon, 'w-5 h-5')}
      </div>
    </div>
  `;
}

