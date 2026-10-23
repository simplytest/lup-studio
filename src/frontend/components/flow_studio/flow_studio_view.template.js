/**
 * flow_studio_view.template.js
 * Reine Renderfunktionen für das Flow Studio (AGENTS.md Regel 1 & 4).
 * Strikte Clean-Code-Trennung: Reines HTML, escapeHtml, keine Event-Listener.
 * Enthält Splitter-Elemente, Kontrast-optimierte Buttons und einklappbare Panels.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderFlowStudioViewTemplate({
  flowName = 'Untitled_Flow',
  categories = [],
  activeTab = 'flow',               // 'flow' | 'k6'
  k6PreviewCode = '',
  issues = [],
  paletteCollapsed = false,
  paletteWidth = 260
}) {
  const errorCount = issues.filter(i => i.severity === 'error').length;
  const warnCount = issues.filter(i => i.severity === 'warning').length;

  return `
    <div class="flex-1 flex flex-col h-full bg-[var(--vscode-editor-background)] text-[var(--text-main)] overflow-hidden select-none" id="flow-studio-root">
      
      <!-- 1. Toolbar oben -->
      <div class="h-10 border-b border-[var(--border-color)] bg-[var(--vscode-sidebar)] px-3 flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3">
          <div class="flex items-center space-x-2">
            <i data-lucide="workflow" class="w-4 h-4 text-teal-400"></i>
            <span class="font-semibold text-xs tracking-wide uppercase">${escapeHtml(flowName)}</span>
          </div>
          
          <div class="h-4 w-[1px] bg-[var(--border-color)]"></div>

          <!-- View Mode Tabs (starker Kontrast, Dark & Light Mode sicher) -->
          <div class="flex items-center space-x-1 bg-[var(--vscode-editor-background)] p-0.5 rounded border border-[var(--border-color)]">
            <button class="flow-tab-btn px-2.5 py-1 text-xs rounded font-medium ${activeTab === 'flow' ? 'is-active' : ''}" id="btn-tab-flow">
              Canvas Flow
            </button>
            <button class="flow-tab-btn px-2.5 py-1 text-xs rounded font-medium ${activeTab === 'k6' ? 'is-active' : ''}" id="btn-tab-k6">
              k6 Code Vorschau
            </button>
          </div>
        </div>

        <div class="flex items-center space-x-2">
          <!-- Run / Debug Action -->
          <button class="flex items-center space-x-1.5 px-2.5 py-1 text-xs rounded tone-success-solid font-medium text-white shadow-sm hover:opacity-90" id="btn-flow-run">
            <i data-lucide="play" class="w-3.5 h-3.5"></i>
            <span>1-VU Test</span>
          </button>
        </div>
      </div>

      <!-- 2. Haupt-Arbeitsbereich: Palette links, Canvas volle Breite -->
      <div class="flex-1 flex overflow-hidden flex-row">
        
        <!-- Bereich Links: Palette & Werkzeuge (mit Splitter & Einklappen) -->
        <div class="border-r border-[var(--border-color)] bg-[var(--vscode-sidebar)] flex flex-col shrink-0 transition-all ${paletteCollapsed ? 'flow-sidebar--collapsed' : ''}" 
             id="flow-palette-container" style="width: ${paletteCollapsed ? '36px' : `${paletteWidth}px`};">
          
          <!-- Palette Header mit Toggle-Button -->
          <div class="p-2 border-b border-[var(--border-color)] text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider flex justify-between items-center bg-[var(--vscode-sidebar)]">
            ${paletteCollapsed ? `
              <button class="w-full flex justify-center hover:text-[var(--text-main)]" id="btn-toggle-palette" title="Werkzeuge aufklappen">
                <i data-lucide="panel-left-open" class="w-4 h-4 text-teal-400"></i>
              </button>
            ` : `
              <span class="flex items-center space-x-1.5">
                <i data-lucide="box" class="w-3.5 h-3.5 text-teal-400"></i>
                <span>Werkzeuge / Palette</span>
              </span>
              <button class="p-1 hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)] rounded" id="btn-toggle-palette" title="Werkzeuge einklappen">
                <i data-lucide="panel-left-close" class="w-3.5 h-3.5"></i>
              </button>
            `}
          </div>

          <!-- Suchfeld für Werkzeuge / Palette -->
          <div class="px-2 pt-2 pb-1.5 border-b border-[var(--border-color)] ${paletteCollapsed ? 'hidden' : ''}">
            <div class="relative flex items-center">
              <i data-lucide="search" class="w-3 h-3 absolute left-2 text-[var(--text-muted)] pointer-events-none"></i>
              <input type="text" id="inp-palette-filter" placeholder="Bausteine filtern..." class="w-full pl-6 pr-5 py-1 text-[11px] rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none focus:border-teal-500" />
              <button id="btn-clear-palette-filter" class="absolute right-1.5 text-[var(--text-muted)] hover:text-[var(--text-main)] hidden" title="Filter leeren">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            </div>
          </div>

          <!-- Palette Inhalt mit einklappbaren Kategorien -->
          <div class="flex-1 overflow-y-auto p-2 space-y-2 flow-sidebar-content ${paletteCollapsed ? 'hidden' : ''}">
            ${categories.map(cat => `
              <div class="flow-palette-group" data-cat-id="${escapeHtml(cat.id)}">
                <button class="flow-palette-cat-header flex items-center justify-between w-full py-1 px-1 rounded text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)] uppercase tracking-wider transition-colors" data-action="toggle-palette-cat" data-cat-id="${escapeHtml(cat.id)}">
                  <div class="flex items-center space-x-1.5 truncate">
                    <i data-lucide="${escapeHtml(cat.icon)}" class="w-3 h-3 text-teal-400 shrink-0"></i>
                    <span class="truncate">${escapeHtml(cat.title)}</span>
                  </div>
                  <i data-lucide="chevron-down" class="w-3 h-3 text-[var(--text-muted)] transition-transform flow-cat-chevron"></i>
                </button>
                <div class="flow-palette-cat-items space-y-1 mt-1">
                  ${cat.items.map(item => `
                    <div class="flow-palette-pill"
                         draggable="true"
                         data-node-type="${escapeHtml(item.type)}"
                         data-node-category="${escapeHtml(cat.id)}"
                         data-item-title="${escapeHtml(item.title.toLowerCase())}"
                         title="${escapeHtml(item.description || item.title)}">
                      <div class="flow-palette-icon-box">
                        <i data-lucide="${escapeHtml(item.icon)}" class="w-3 h-3"></i>
                      </div>
                      <span class="flow-palette-title">${escapeHtml(item.title)}</span>
                      <span class="flow-node-port flow-node-port--out" style="right: -4px;"></span>
                    </div>
                  `).join('')}
                </div>
              </div>
            `).join('')}
            <div id="flow-palette-no-results" class="text-center py-4 text-xs text-[var(--text-muted)] italic hidden">
              Keine Bausteine gefunden
            </div>
          </div>
        </div>

        <!-- Splitter: Zwischen Palette und Canvas (horizontaler Drag) -->
        <div id="flow-palette-splitter" class="w-1 cursor-ew-resize hover:bg-teal-500 ${paletteCollapsed ? 'hidden' : ''}"></div>

        <!-- Bereich Mitte: Canvas mit Lanes oder k6 Code-Vorschau (Volle Restbreite) -->
        <div class="flex-1 flex flex-col overflow-hidden relative" id="flow-canvas-container">
          ${activeTab === 'flow' ? `
            <div class="flex-1 overflow-auto p-4 flow-canvas--horizontal" id="flow-canvas-viewport">
              <div id="flow-canvas-lanes" class="h-full">
                <!-- Lanes werden dynamisch durch Canvas-Renderer befüllt -->
              </div>
            </div>
          ` : `
            <div class="flex-1 overflow-auto p-4 font-mono text-xs bg-[var(--vscode-editor-background)]">
              <pre class="text-emerald-400"><code>${escapeHtml(k6PreviewCode)}</code></pre>
            </div>
          `}
        </div>

      </div>

      <!-- 3. Statusleiste unten: Problems & Lineage -->
      <div class="h-6 border-t border-[var(--border-color)] bg-[var(--vscode-statusbar)] px-3 flex items-center justify-between text-[11px] shrink-0 text-[var(--text-muted)]">
        <div class="flex items-center space-x-3">
          <span class="flex items-center space-x-1 ${errorCount > 0 ? 'text-red-400 font-semibold' : ''}">
            <i data-lucide="alert-circle" class="w-3 h-3"></i>
            <span>${errorCount} Fehler</span>
          </span>
          <span class="flex items-center space-x-1 ${warnCount > 0 ? 'text-amber-400' : ''}">
            <i data-lucide="alert-triangle" class="w-3 h-3"></i>
            <span>${warnCount} Warnungen</span>
          </span>
        </div>
        <div>
          <span>Luprunner Flow IR v1.0 • Target: k6</span>
        </div>
      </div>

    </div>
  `;
}
