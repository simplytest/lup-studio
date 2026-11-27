/**
 * flow_studio_view.template.js
 * Reine Renderfunktionen für das Flow Studio (AGENTS.md Regel 1 & 4).
 * Strikte Clean-Code-Trennung: Reines HTML, escapeHtml, keine Event-Listener.
 * Enthält Splitter-Elemente, Kontrast-optimierte Buttons und einklappbare Panels.
 */

import { escapeHtml } from '../../utils/html.js';
import { renderFlowIconTemplate } from './flow_canvas.template.js?v=20261127d';
import { renderNodeWorkbenchTemplate } from './node_workbench.template.js?v=20261127d';

export function renderFlowStudioViewTemplate({
  flowName = 'Untitled_Flow',
  activeScriptName = '',
  categories = [],
  activeTab = 'flow',               // 'flow' | 'ir' | 'k6' | 'jmeter'
  k6PreviewCode = '',
  jmeterPreviewCode = '',
  irCodeText = '',
  irParseError = null,
  issues = [],
  paletteCollapsed = false,
  paletteActiveGroupId = null,
  paletteFilterQuery = '',
  paletteWidth = 260,
  autocorrelateOpen = false,
  autocorrelateState = {},
  importRecordingModalOpen = false,
  projectRecordings = [],
  workbenchNode = null,
  aiAnalysisCollapsed = false,
  aiAnalysisHidden = false,
  responseViewMode = null,
  flow = null,
  activePhaseTab = 'action',
  availableSlas = [],
  availableGoals = []
}) {
  const errorCount = issues.filter(i => i.severity === 'error').length;
  const warnCount = issues.filter(i => i.severity === 'warning').length;

  return `
    <div class="flex-1 flex flex-col h-full bg-[var(--vscode-editor-background)] text-[var(--text-main)] overflow-hidden select-none relative" id="flow-studio-root">
      ${importRecordingModalOpen ? renderImportRecordingModalTemplate(projectRecordings) : ''}
      
      <!-- 1. Toolbar oben -->
      <div class="h-10 border-b border-[var(--border-color)] bg-[var(--vscode-sidebar)] px-3 flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3 min-w-0">
          <div class="flex items-center space-x-2 min-w-0">
            <i data-lucide="workflow" class="w-4 h-4 text-teal-400 shrink-0"></i>
            <span class="font-bold text-xs text-[var(--text-main)] truncate" title="Flow Name">${escapeHtml(flowName)}</span>
            ${activeScriptName ? `
              <span class="badge badge-indigo text-[10px] py-0.5 px-2 font-mono shrink-0" title="Gespeicherte Workspace-Datei">
                <i data-lucide="file-check" class="w-3 h-3 mr-1 inline"></i>${escapeHtml(activeScriptName)}
              </span>
            ` : `
              <span class="badge badge-amber text-[10px] py-0.5 px-2 font-mono shrink-0" title="Noch nicht im Workspace gesichert">
                <i data-lucide="alert-circle" class="w-3 h-3 mr-1 inline"></i>Nicht gesichert
              </span>
            `}
          </div>
          
          <div class="h-4 w-[1px] bg-[var(--border-color)] shrink-0"></div>

          <!-- View Mode Tabs (Canvas, Flow IR Code, k6, JMeter) -->
          <div class="flow-tabs flex items-center space-x-1 bg-[var(--vscode-editor-background)] p-0.5 rounded border border-[var(--border-color)]">
            <button class="flow-tab-btn px-2.5 py-1 text-xs rounded font-medium ${activeTab === 'flow' ? 'is-active' : ''}" id="btn-tab-flow" title="Visuelle Canvas-Ansicht">
              Canvas Flow
            </button>
            <button class="flow-tab-btn px-2.5 py-1 text-xs rounded font-medium ${activeTab === 'ir' ? 'is-active' : ''}" id="btn-tab-ir" title="Flow Intermediate Representation (JSON-Code) direkt ansehen und editieren">
              Flow IR (Code)
            </button>
            <button class="flow-tab-btn px-2.5 py-1 text-xs rounded font-medium ${activeTab === 'k6' ? 'is-active' : ''}" id="btn-tab-k6" title="Generierter k6-Code">
              k6 Code
            </button>
            <button class="flow-tab-btn px-2.5 py-1 text-xs rounded font-medium ${activeTab === 'jmeter' ? 'is-active' : ''}" id="btn-tab-jmeter" title="Generierter Apache JMeter JMX-Testplan">
              JMeter (JMX)
            </button>
          </div>
        </div>

        <div class="flex items-center space-x-2 shrink-0">
          <!-- Speichern Actions -->
          <button class="flex items-center space-x-1.5 px-2.5 py-1 text-xs rounded bg-[var(--vscode-editor-background)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] font-medium text-[var(--text-main)] transition cursor-pointer" id="btn-flow-save" title="Flow im Projekt-Workspace speichern (Cmd+S / Strg+S)">
            <i data-lucide="save" class="w-3.5 h-3.5 text-emerald-400"></i>
            <span>Speichern</span>
          </button>

          <button class="flex items-center space-x-1.5 px-2.5 py-1 text-xs rounded bg-[var(--vscode-editor-background)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] font-medium text-[var(--text-main)] transition cursor-pointer" id="btn-flow-save-as" title="Flow unter neuem Namen im Workspace speichern">
            <i data-lucide="copy" class="w-3.5 h-3.5 text-slate-400"></i>
            <span>Speichern unter...</span>
          </button>

          <!-- Autokorrelation Action -->
          <button class="flex items-center space-x-1.5 px-2.5 py-1 text-xs rounded ${autocorrelateOpen ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-[var(--vscode-editor-background)] text-[var(--text-main)] border-[var(--border-color)]'} hover:bg-[var(--bg-hover)] border font-medium transition cursor-pointer" id="btn-flow-autocorrelate" title="Automatische Korrelation dynamischer Tokens (Dual-Run / LLM / Heuristik)">
            <i data-lucide="sparkles" class="w-3.5 h-3.5 text-amber-400"></i>
            <span>Autokorrelation</span>
          </button>

          <!-- HAR Import Action -->
          <button class="flex items-center space-x-1.5 px-2.5 py-1 text-xs rounded bg-[var(--vscode-editor-background)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] font-medium text-[var(--text-main)] transition" id="btn-flow-import-har" title="HAR-Datei importieren und als Flow transpilieren">
            <i data-lucide="upload" class="w-3.5 h-3.5 text-teal-400"></i>
            <span>HAR importieren</span>
          </button>
          <input type="file" id="flow-har-file-input" accept=".har,application/json" class="hidden" />

          <!-- Run / Debug Action -->
          <button class="flex items-center space-x-1.5 px-2.5 py-1 text-xs rounded tone-success-solid font-medium text-white shadow-sm hover:opacity-90 cursor-pointer" id="btn-flow-run">
            <i data-lucide="play" class="w-3.5 h-3.5"></i>
            <span>1-VU Test</span>
          </button>
        </div>
      </div>

      <!-- Slide-down Autokorrelations-Drawer (Regel 9: Kein blockierendes Modal) -->
      ${autocorrelateOpen ? renderAutocorrelateDrawerTemplate(autocorrelateState) : ''}

      <!-- 2. Haupt-Arbeitsbereich: Canvas Mitte (volle Breite), Toolbox / Plugins rechts -->
      <div class="flex-1 flex overflow-hidden flex-row">
        
        <!-- Bereich Mitte: Canvas mit Lanes, Flow IR Code-Editor oder k6 Code-Vorschau -->
        <div class="flex-1 flex flex-col overflow-hidden relative" id="flow-canvas-container">
          ${activeTab === 'flow' ? `
            <div class="flex-1 overflow-auto p-4 flow-canvas--horizontal" id="flow-canvas-viewport">
              <div id="flow-canvas-lanes" class="h-full">
                <!-- Lanes werden dynamisch durch Canvas-Renderer befüllt -->
              </div>
            </div>
            <!-- n8n Node-Workbench (3-Spalten Overlay) -->
            ${workbenchNode ? renderNodeWorkbenchTemplate({
              node: workbenchNode,
              flow,
              activePhaseTab,
              responseViewMode,
              availableSlas,
              availableGoals,
              aiAnalysisCollapsed,
              aiAnalysisHidden
            }) : ''}
          ` : (activeTab === 'ir' ? `
            <div class="flex-1 flex flex-col overflow-hidden bg-[var(--vscode-editor-background)] select-text">
              <div class="h-9 px-4 border-b border-[var(--border-color)] bg-[var(--vscode-sidebar)] flex items-center justify-between shrink-0 text-xs">
                <div class="flex items-center space-x-2">
                  <span class="font-mono text-[11px] font-semibold text-teal-400">Intermediate Representation AST (JSON)</span>
                  <span class="text-[10px] text-[var(--text-muted)]">• Beliebig als Programmier-Code editierbar (Escape Hatch)</span>
                </div>
                <div class="flex items-center space-x-2">
                  ${irParseError ? `<span class="text-xs text-red-400 font-mono flex items-center gap-1"><i data-lucide="alert-circle" class="w-3.5 h-3.5"></i> ${escapeHtml(irParseError)}</span>` : ''}
                  <button id="btn-apply-ir-code" class="flex items-center space-x-1.5 px-3 py-1 text-xs rounded tone-primary-solid font-medium text-white shadow-sm hover:opacity-90 cursor-pointer">
                    <i data-lucide="check" class="w-3.5 h-3.5"></i>
                    <span>Code übernehmen & aktualisieren</span>
                  </button>
                </div>
              </div>
              <textarea id="flow-ir-code-editor" class="flex-1 w-full p-4 font-mono text-xs bg-[var(--vscode-editor-background)] text-teal-300 border-none outline-none resize-none selection:bg-teal-900 leading-relaxed overflow-auto" spellcheck="false">${escapeHtml(irCodeText)}</textarea>
            </div>
          ` : (activeTab === 'jmeter' ? `
            <div class="flex-1 overflow-auto p-4 font-mono text-xs bg-[var(--vscode-editor-background)]">
              <pre class="text-amber-300"><code>${escapeHtml(jmeterPreviewCode)}</code></pre>
            </div>
          ` : `
            <div class="flex-1 overflow-auto p-4 font-mono text-xs bg-[var(--vscode-editor-background)]">
              <pre class="text-emerald-400"><code>${escapeHtml(k6PreviewCode)}</code></pre>
            </div>
          `))}
        </div>

        <!-- Splitter: Zwischen Canvas und Toolbox (horizontaler Drag) -->
        <div id="flow-palette-splitter" class="w-1 cursor-ew-resize hover:bg-teal-500 ${paletteCollapsed ? 'hidden' : ''}"></div>

        <!-- Bereich Rechts: Toolbox & Werkzeuge (mit Splitter & Einklappen) -->
        <div class="border-l border-[var(--border-color)] bg-[var(--vscode-sidebar)] flex flex-col shrink-0 transition-all ${paletteCollapsed ? 'flow-sidebar--collapsed' : ''}" 
             id="flow-palette-container" style="width: ${paletteCollapsed ? '36px' : `${paletteWidth}px`};">
          
          <!-- Palette Header mit Toggle-Button -->
          <div class="p-2 border-b border-[var(--border-color)] text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider flex justify-between items-center bg-[var(--vscode-sidebar)]">
            ${paletteCollapsed ? `
              <button class="w-full flex justify-center hover:text-[var(--text-main)]" id="btn-toggle-palette" title="Toolbox aufklappen">
                <i data-lucide="panel-right-open" class="w-4 h-4 text-teal-400"></i>
              </button>
            ` : `
              <span class="flex items-center space-x-1.5">
                <i data-lucide="boxes" class="w-3.5 h-3.5 text-teal-400"></i>
                <span>Toolbox (Plugins)</span>
              </span>
              <button class="p-1 hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)] rounded" id="btn-toggle-palette" title="Toolbox einklappen">
                <i data-lucide="panel-right-close" class="w-3.5 h-3.5"></i>
              </button>
            `}
          </div>

          <!-- Suchfeld für Werkzeuge / Palette (n8n Style) -->
          <div class="px-2 pt-2 pb-2 border-b border-[var(--border-color)] ${paletteCollapsed ? 'hidden' : ''}">
            <div class="relative flex items-center">
              <i data-lucide="search" class="w-3 h-3 absolute left-2.5 text-purple-400 pointer-events-none"></i>
              <input type="text" id="inp-palette-filter" placeholder="Knoten suchen..." class="w-full pl-7 pr-6 py-1.5 text-[11.5px] rounded bg-[var(--vscode-editor-background)] border border-purple-500/40 text-[var(--text-main)] placeholder-[var(--text-muted)] outline-none focus:border-purple-400 focus:ring-1 focus:ring-purple-400/40 transition-all shadow-sm" />
              <button id="btn-clear-palette-filter" class="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-main)] hidden" title="Filter leeren">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            </div>
          </div>

          <!-- Palette Inhalt (Hierarchisch: Gruppen vs. Drilldown vs. Suche) -->
          <div class="flex-1 overflow-y-auto p-2 space-y-1.5 flow-sidebar-content ${paletteCollapsed ? 'hidden' : ''}">

            <!-- 1. FLATSCHE SUCHERGEBNISSE (sichtbar wenn gesucht wird) -->
            <div id="flow-palette-search-container" class="space-y-1 ${paletteFilterQuery ? '' : 'hidden'}">
              <div class="text-[10px] uppercase font-bold text-[var(--text-muted)] tracking-wider px-1 pb-1">Suchergebnisse</div>
              ${categories.flatMap(c => c.items.map(it => ({ ...it, catId: c.id, catTitle: c.title }))).map(item => {
                const role = item.type.split('.')[0] || 'default';
                const subRole = item.type.split('.')[1] || '';
                const roleClass = (subRole === 'start' || subRole === 'stop') ? `flow-icon--${subRole}` : `flow-icon--${role}`;
                return `
                  <div class="flow-palette-item flow-palette-node flow-palette-pill"
                       draggable="true"
                       data-node-type="${escapeHtml(item.type)}"
                       data-node-category="${escapeHtml(item.catId)}"
                       data-item-title="${escapeHtml(item.title.toLowerCase())}"
                       data-item-desc="${escapeHtml((item.description || '').toLowerCase())}"
                       title="${escapeHtml(item.description || item.title)}">
                    <div class="flow-palette-item-icon ${roleClass}">
                      ${renderFlowIconTemplate(item.icon, 'w-3.5 h-3.5')}
                    </div>
                    <div class="flow-palette-item-info">
                      <span class="flow-palette-item-title">${escapeHtml(item.title)}</span>
                      <span class="flow-palette-item-desc">${escapeHtml(item.description || item.title)}</span>
                    </div>
                  </div>
                `;
              }).join('')}
              <div id="flow-palette-no-results" class="text-center py-4 text-xs text-[var(--text-muted)] italic hidden">
                Keine Knoten gefunden
              </div>
            </div>

            <!-- 2. IN DER AKTIVEN GRUPPE: DRILLDOWN (wenn eine Gruppe geöffnet ist) -->
            ${paletteActiveGroupId ? (() => {
              const activeCat = categories.find(c => c.id === paletteActiveGroupId);
              if (!activeCat) return '';
              return `
                <div id="flow-palette-drilldown-container" class="${paletteFilterQuery ? 'hidden' : ''}">
                  <div class="flex items-center justify-between py-1.5 px-2 mb-2 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)]">
                    <button class="flex items-center space-x-1.5 text-xs text-purple-400 hover:text-purple-300 font-semibold transition-colors cursor-pointer" data-action="palette-go-back" title="Zurück zu allen Gruppen">
                      <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
                      <span>Alle Gruppen</span>
                    </button>
                    <div class="flex items-center space-x-1.5 text-xs text-[var(--text-main)] font-bold truncate">
                      <i data-lucide="${escapeHtml(activeCat.icon)}" class="w-3.5 h-3.5 text-purple-400"></i>
                      <span class="truncate">${escapeHtml(activeCat.title)}</span>
                    </div>
                  </div>
                  <div class="flow-palette-items-list space-y-1">
                    ${activeCat.items.map(item => {
                      const role = item.type.split('.')[0] || 'default';
                      const subRole = item.type.split('.')[1] || '';
                      const roleClass = (subRole === 'start' || subRole === 'stop') ? `flow-icon--${subRole}` : `flow-icon--${role}`;
                      return `
                        <div class="flow-palette-item flow-palette-node flow-palette-pill"
                             draggable="true"
                             data-node-type="${escapeHtml(item.type)}"
                             data-node-category="${escapeHtml(activeCat.id)}"
                             data-item-title="${escapeHtml(item.title.toLowerCase())}"
                             data-item-desc="${escapeHtml((item.description || '').toLowerCase())}"
                             title="${escapeHtml(item.description || item.title)}">
                          <div class="flow-palette-item-icon ${roleClass}">
                            ${renderFlowIconTemplate(item.icon, 'w-3.5 h-3.5')}
                          </div>
                          <div class="flow-palette-item-info">
                            <span class="flow-palette-item-title">${escapeHtml(item.title)}</span>
                            <span class="flow-palette-item-desc">${escapeHtml(item.description || item.title)}</span>
                          </div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              `;
            })() : `
              <!-- 3. HAUPTANSICHT: GRUPPEN MIT PFEIL NACH RECHTS (NICHT DRAGGABLE) -->
              <div id="flow-palette-groups-container" class="space-y-1 ${paletteFilterQuery ? 'hidden' : ''}">
                ${categories.map(cat => `
                  <div class="flow-palette-item flow-palette-group-row cursor-pointer"
                       data-action="open-palette-group"
                       data-cat-id="${escapeHtml(cat.id)}"
                       title="${cat.items.length} Knoten in '${escapeHtml(cat.title)}' anzeigen">
                    <div class="flow-palette-item-icon flow-icon--group">
                      <i data-lucide="${escapeHtml(cat.icon)}" class="w-3.5 h-3.5 text-purple-400"></i>
                    </div>
                    <div class="flow-palette-item-info">
                      <span class="flow-palette-item-title">${escapeHtml(cat.title)}</span>
                      <span class="flow-palette-item-desc">${escapeHtml(cat.description || `${cat.items.length} Knoten`)}</span>
                    </div>
                    <div class="flow-palette-item-arrow">
                      <i data-lucide="chevron-right" class="w-4 h-4 text-[var(--text-muted)]"></i>
                    </div>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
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
          <span>Luprunner Flow IR v1.0 • Multi-Target: k6 &amp; Apache JMeter</span>
        </div>
      </div>

    </div>
  `;
}

/**
 * Rendert den ausfahrbaren Inline-Drawer für Autokorrelation (AGENTS.md Regel 9: kein blockierendes Modal)
 */
export function renderAutocorrelateDrawerTemplate({
  ollamaStatus = null,
  useOllama = true,
  isAnalyzing = false,
  correlations = [],
  dualRunFileName = '',
  appliedMessage = ''
}) {
  const isOllamaOnline = Boolean(ollamaStatus?.available);
  const ollamaModel = ollamaStatus?.selectedModel || 'llama3.2';

  return `
    <div id="flow-autocorrelate-drawer" class="border-b border-[var(--border-color)] bg-[var(--vscode-sidebar)] px-4 py-3 flex flex-col space-y-3 shrink-0 shadow-lg">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <div class="flex items-center space-x-2.5">
          <div class="w-6 h-6 rounded flex items-center justify-center bg-amber-500/20 text-amber-400">
            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
          </div>
          <span class="text-xs font-bold text-[var(--text-main)]">Autokorrelation & Token-Erkennung</span>
          
          <div class="flex items-center space-x-2 pl-3 border-l border-[var(--border-color)] text-[11px]">
            <span class="inline-flex items-center space-x-1 px-2 py-0.5 rounded ${isOllamaOnline ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-slate-700/50 text-slate-400 border border-slate-600/30'}">
              <span class="w-1.5 h-1.5 rounded-full ${isOllamaOnline ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}"></span>
              <span>${isOllamaOnline ? `Ollama aktiv (${escapeHtml(ollamaModel)})` : 'Ollama offline (Deterministische Heuristik)'}</span>
            </span>
            ${isOllamaOnline ? `
              <label class="flex items-center space-x-1 cursor-pointer select-none">
                <input type="checkbox" id="chk-use-ollama" class="rounded text-teal-400 focus:ring-0" ${useOllama ? 'checked' : ''} />
                <span class="text-[11px] text-[var(--text-muted)]">LLM zuschalten</span>
              </label>
            ` : ''}
          </div>
        </div>

        <div class="flex items-center space-x-2">
          <!-- 2. HAR für Dual-Run Diff -->
          <input type="file" id="dual-run-har-input" accept=".har,application/json" class="hidden" />
          <button id="btn-select-dual-run-har" class="px-2.5 py-1 text-xs rounded border border-[var(--border-color)] bg-[var(--vscode-editor-background)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] flex items-center space-x-1.5 cursor-pointer">
            <i data-lucide="git-compare" class="w-3 h-3 text-indigo-400"></i>
            <span>${dualRunFileName ? `Lauf 2: ${escapeHtml(dualRunFileName)}` : '2. HAR-Lauf für Diff laden...'}</span>
          </button>
          ${dualRunFileName ? `
            <button id="btn-clear-dual-run-har" class="p-1 hover:text-red-400 text-[var(--text-muted)] cursor-pointer" title="Dual-Run entfernen">
              <i data-lucide="x" class="w-3 h-3"></i>
            </button>
          ` : ''}

          <!-- Analyse Button -->
          <button id="btn-run-autocorrelate-analysis" class="btn btn-primary btn-sm flex items-center gap-1.5 px-3 ${isAnalyzing ? 'opacity-50 pointer-events-none' : ''}">
            <i data-lucide="${isAnalyzing ? 'loader-2' : 'play'}" class="w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}"></i>
            <span>${isAnalyzing ? 'Analysiere...' : 'Analyse starten'}</span>
          </button>

          <!-- Drawer Schließen -->
          <button id="btn-close-autocorrelate" class="p-1 text-[var(--text-muted)] hover:text-[var(--text-main)] rounded cursor-pointer" title="Schließen">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      ${appliedMessage ? `
        <div class="p-2 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center space-x-2">
          <i data-lucide="check-circle" class="w-4 h-4 shrink-0"></i>
          <span>${escapeHtml(appliedMessage)}</span>
        </div>
      ` : ''}

      <!-- Korrelations-Ergebnisse -->
      ${correlations && correlations.length > 0 ? `
        <div class="space-y-2 pt-1 border-t border-[var(--border-color)]">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-teal-400">${correlations.length} Korrelationskandidaten gefunden:</span>
            <button id="btn-apply-correlations-action" class="btn btn-primary btn-sm flex items-center gap-1.5 py-1 px-3">
              <i data-lucide="wand-2" class="w-3.5 h-3.5"></i>
              <span>Ausgewählte Korrelationen im Flow anwenden</span>
            </button>
          </div>

          <div class="max-h-60 overflow-y-auto space-y-1.5 pr-1">
            ${correlations.map(corr => `
              <div class="p-2 rounded border border-[var(--border-color)] bg-[var(--vscode-editor-background)] flex items-center justify-between text-xs gap-3">
                <div class="flex items-center space-x-2.5 min-w-0">
                  <input type="checkbox" class="rounded text-teal-400 focus:ring-0 corr-item-chk" data-corr-id="${escapeHtml(corr.id)}" ${corr.autoApply !== false ? 'checked' : ''} />
                  <div class="space-y-0.5 min-w-0">
                    <div class="flex items-center space-x-2">
                      <span class="font-mono font-bold text-amber-300">{{ vars.${escapeHtml(corr.varName)} }}</span>
                      <span class="badge badge-indigo text-[10px] py-0 px-1.5">${escapeHtml(corr.extractorType)}</span>
                      <span class="text-[10px] text-[var(--text-muted)] font-mono truncate" title="${escapeHtml(corr.value)}">Wert: ${escapeHtml(corr.valueSample)}</span>
                    </div>
                    <div class="text-[11px] text-[var(--text-muted)] flex items-center space-x-1.5 truncate">
                      <span>Quelle: <strong class="text-teal-300">${escapeHtml(corr.sourceNodeName)}</strong></span>
                      <span>➔</span>
                      <span>Ziele: <strong class="text-indigo-300">${corr.targetNodes.length} Schritte</strong></span>
                    </div>
                  </div>
                </div>

                <div class="shrink-0 flex items-center space-x-2">
                  <span class="text-[10px] font-mono text-slate-400 bg-slate-800/60 px-2 py-0.5 rounded border border-slate-700/50">
                    ${corr.extractorType === 'boundary' ? `L: "${escapeHtml(corr.extractorConfig?.left || '')}"` : (corr.extractorConfig?.path || corr.tokenName)}
                  </span>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : (isAnalyzing ? `
        <div class="py-4 text-center text-xs text-[var(--text-muted)] italic flex items-center justify-center space-x-2">
          <i data-lucide="loader-2" class="w-4 h-4 animate-spin text-teal-400"></i>
          <span>Scanne Requests, Responses und Dual-Run Diff nach dynamischen Tokens...</span>
        </div>
      ` : `
        <div class="py-2 text-[11px] text-[var(--text-muted)] flex items-center justify-between">
          <span>💡 <strong>Tipp:</strong> Klicke auf <strong>"Analyse starten"</strong>, um Session-Tokens, CSRF-Header und dynamische Query-Parameter automatisch zu erkennen und in den Knoten durch <code>{{ vars.&lt;name&gt; }}</code> zu ersetzen.</span>
        </div>
      `)}
    </div>
  `;
}

/**
 * Rendert das Modal zur Auswahl einer Workspace-Aufnahme oder zum Hochladen/Aufzeichnen
 */
export function renderImportRecordingModalTemplate(recordings = []) {
  return `
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" id="modal-import-recording-overlay">
      <div class="bg-[var(--vscode-sidebar)] border border-[var(--border-color)] rounded-lg shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[85vh]">
        <!-- Header -->
        <div class="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--vscode-editor-background)]">
          <div class="flex items-center space-x-2">
            <i data-lucide="video" class="w-4 h-4 text-amber-400"></i>
            <span class="font-bold text-sm text-[var(--text-main)]">Aufzeichnung in Flow importieren</span>
          </div>
          <button id="btn-close-import-modal" class="p-1 text-[var(--text-muted)] hover:text-[var(--text-main)] rounded cursor-pointer" title="Schließen">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Body -->
        <div class="p-4 space-y-4 overflow-y-auto flex-1">
          <!-- Schnellaktionen -->
          <div class="grid grid-cols-2 gap-2.5">
            <button id="btn-modal-start-recording" class="p-3 rounded border border-[var(--border-color)] bg-[var(--vscode-editor-background)] hover:bg-[var(--bg-hover)] flex flex-col items-center text-center gap-1.5 transition cursor-pointer group">
              <div class="w-8 h-8 rounded-full bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
                <i data-lucide="radio" class="w-4 h-4"></i>
              </div>
              <span class="text-xs font-semibold text-[var(--text-main)]">Neu aufzeichnen</span>
              <span class="text-[10px] text-[var(--text-muted)]">Browser-Recorder starten</span>
            </button>

            <button id="btn-modal-upload-har" class="p-3 rounded border border-[var(--border-color)] bg-[var(--vscode-editor-background)] hover:bg-[var(--bg-hover)] flex flex-col items-center text-center gap-1.5 transition cursor-pointer group">
              <div class="w-8 h-8 rounded-full bg-teal-500/15 flex items-center justify-center text-teal-400 group-hover:scale-110 transition-transform">
                <i data-lucide="upload" class="w-4 h-4"></i>
              </div>
              <span class="text-xs font-semibold text-[var(--text-main)]">HAR hochladen</span>
              <span class="text-[10px] text-[var(--text-muted)]">Von lokaler Festplatte (.har)</span>
            </button>
          </div>

          <!-- Divider -->
          <div class="flex items-center space-x-2 text-[11px] text-[var(--text-muted)] uppercase tracking-wider font-semibold pt-1">
            <span class="h-[1px] bg-[var(--border-color)] flex-1"></span>
            <span>Aufnahmen im Projekt (${recordings.length})</span>
            <span class="h-[1px] bg-[var(--border-color)] flex-1"></span>
          </div>

          <!-- Liste der Workspace Aufnahmen -->
          <div class="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            ${recordings.length > 0 ? recordings.map(rec => {
              const displayName = rec.script_options_json?.display_name || rec.display_name || rec.name || 'Aufnahme.har';
              const rawFileName = rec.name;
              const hasEvents = !!(rec.raw_events_json || rec.script_options_json?.raw_events_json);
              const targetUrl = rec.script_options_json?.har_studio_manifest?.target_url || '';
              return `
                <div class="p-2.5 rounded border border-[var(--border-color)] bg-[var(--vscode-editor-background)] hover:border-teal-500/50 flex items-center justify-between gap-3 transition">
                  <div class="flex items-center space-x-2.5 min-w-0">
                    <i data-lucide="file-video" class="w-4 h-4 text-amber-400 shrink-0"></i>
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-[var(--text-main)] truncate" title="${escapeHtml(displayName)}">${escapeHtml(displayName)}</div>
                      <div class="text-[10px] text-[var(--text-muted)] flex items-center gap-2 truncate">
                        <span class="shrink-0">HAR-Aufzeichnung</span>
                        ${targetUrl ? `<span class="truncate opacity-80" title="${escapeHtml(targetUrl)}">• ${escapeHtml(targetUrl)}</span>` : ''}
                        ${hasEvents ? '<span class="text-indigo-400 shrink-0">• mit Browser-Events</span>' : ''}
                      </div>
                    </div>
                  </div>
                  <button class="btn-select-workspace-recording px-2.5 py-1 text-xs rounded tone-primary-solid font-medium text-white shadow-sm hover:opacity-90 shrink-0 cursor-pointer flex items-center gap-1" data-script-id="${escapeHtml(rec.id)}">
                    <i data-lucide="workflow" class="w-3 h-3"></i>
                    <span>In Flow laden</span>
                  </button>
                </div>
              `;
            }).join('') : `
              <div class="text-center py-6 px-4 rounded border border-dashed border-[var(--border-color)] text-xs text-[var(--text-muted)]">
                <i data-lucide="inbox" class="w-6 h-6 mx-auto mb-1.5 opacity-40"></i>
                <div>Keine Aufnahmen (.har) im aktuellen Projekt gefunden.</div>
                <div class="text-[11px] mt-1 opacity-75">Nutze den Button oben, um eine neue Aufzeichnung zu starten oder eine HAR-Datei hochzuladen.</div>
              </div>
            `}
          </div>
        </div>

        <!-- Footer -->
        <div class="px-4 py-2.5 border-t border-[var(--border-color)] bg-[var(--vscode-editor-background)] flex justify-end">
          <button id="btn-cancel-import-modal" class="px-3 py-1 text-xs rounded border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)] cursor-pointer">
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  `;
}
