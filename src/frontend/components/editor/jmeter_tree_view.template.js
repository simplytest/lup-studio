/**
 * jmeter_tree_view.template.js
 * Reines HTML-Template für die visuelle Apache JMeter Baum- & Komponentenansicht.
 * Strikte Clean-Code-Trennung nach AGENTS.md Regel 1.
 * Keine DOM-Zugriffe, keine Event-Listener, reine Renderfunktionen.
 */

import { escapeHtml } from '../../utils/html.js';

export function getJMeterElementMeta(tag) {
  switch (tag) {
    case 'TestPlan':
      return { icon: 'book-open', color: 'tone-accent-fg', badgeBg: 'tone-accent-bg-strong tone-accent-fg tone-accent-bd', label: 'Test Plan' };
    case 'ThreadGroup':
    case 'SetupThreadGroup':
    case 'PostThreadGroup':
      return { icon: 'users', color: 'tone-success-fg', badgeBg: 'tone-success-bg-strong tone-success-fg tone-success-bd', label: tag === 'SetupThreadGroup' ? 'setUp Thread Gruppe' : (tag === 'PostThreadGroup' ? 'tearDown Thread Gruppe' : 'Thread Gruppe') };
    case 'TransactionController':
      return { icon: 'folder-git-2', color: 'tone-warning-fg', badgeBg: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd', label: 'Transaktion' };
    case 'LoopController':
      return { icon: 'repeat', color: 'tone-warning-fg', badgeBg: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd', label: 'Loop Controller' };
    case 'IfController':
      return { icon: 'git-branch', color: 'tone-warning-fg', badgeBg: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd', label: 'If Controller' };
    case 'WhileController':
      return { icon: 'refresh-cw', color: 'tone-warning-fg', badgeBg: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd', label: 'While Controller' };
    case 'ForeachController':
      return { icon: 'list-ordered', color: 'tone-warning-fg', badgeBg: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd', label: 'ForEach Controller' };
    case 'OnceOnlyController':
      return { icon: 'check-circle', color: 'tone-warning-fg', badgeBg: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd', label: 'Once Only Controller' };
    case 'GenericController':
      return { icon: 'folder', color: 'tone-warning-fg', badgeBg: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd', label: 'Simple Controller' };
    case 'HTTPSamplerProxy':
      return { icon: 'globe', color: 'tone-info-fg', badgeBg: 'tone-info-bg-strong tone-info-fg tone-info-bd', label: 'HTTP Request' };
    case 'TestAction':
      return { icon: 'pause-circle', color: 'tone-info-fg', badgeBg: 'tone-info-bg-strong tone-info-fg tone-info-bd', label: 'Flow Control Action' };
    case 'JSR223Sampler':
      return { icon: 'code-2', color: 'tone-info-fg', badgeBg: 'tone-info-bg-strong tone-info-fg tone-info-bd', label: 'JSR223 Sampler' };
    case 'DebugSampler':
      return { icon: 'bug', color: 'tone-info-fg', badgeBg: 'tone-info-bg-strong tone-info-fg tone-info-bd', label: 'Debug Sampler' };
    case 'HeaderManager':
      return { icon: 'sliders', color: 'tone-primary-fg', badgeBg: 'tone-primary-bg-strong tone-primary-fg tone-primary-bd', label: 'Header Manager' };
    case 'CookieManager':
      return { icon: 'cookie', color: 'tone-warning-fg', badgeBg: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd', label: 'Cookie Manager' };
    case 'CacheManager':
      return { icon: 'database', color: 'tone-info-fg', badgeBg: 'tone-info-bg-strong tone-info-fg tone-info-bd', label: 'Cache Manager' };
    case 'CSVDataSet':
      return { icon: 'file-spreadsheet', color: 'tone-primary-fg', badgeBg: 'tone-primary-bg-strong tone-primary-fg tone-primary-bd', label: 'CSV Data Set Config' };
    case 'ConfigTestElement':
      return { icon: 'settings-2', color: 'tone-primary-fg', badgeBg: 'tone-primary-bg-strong tone-primary-fg tone-primary-bd', label: 'HTTP Request Defaults' };
    case 'ConstantTimer':
    case 'UniformRandomTimer':
    case 'GaussianRandomTimer':
      return { icon: 'clock', color: 'tone-warning-fg', badgeBg: 'tone-warning-bg-strong tone-warning-fg tone-warning-bd', label: tag };
    case 'ResponseAssertion':
      return { icon: 'check-circle-2', color: 'tone-success-fg', badgeBg: 'tone-success-bg-strong tone-success-fg tone-success-bd', label: 'Response Assertion' };
    case 'JSONPathAssertion':
      return { icon: 'brackets', color: 'tone-success-fg', badgeBg: 'tone-success-bg-strong tone-success-fg tone-success-bd', label: 'JSON Assertion' };
    case 'DurationAssertion':
      return { icon: 'hourglass', color: 'tone-success-fg', badgeBg: 'tone-success-bg-strong tone-success-fg tone-success-bd', label: 'Duration Assertion' };
    case 'RegexExtractor':
      return { icon: 'regex', color: 'tone-accent-fg', badgeBg: 'tone-accent-bg-strong tone-accent-fg tone-accent-bd', label: 'Regex Extractor' };
    case 'JSONPostProcessor':
      return { icon: 'brackets', color: 'tone-accent-fg', badgeBg: 'tone-accent-bg-strong tone-accent-fg tone-accent-bd', label: 'JSON Extractor' };
    case 'BoundaryExtractor':
      return { icon: 'scissors', color: 'tone-accent-fg', badgeBg: 'tone-accent-bg-strong tone-accent-fg tone-accent-bd', label: 'Boundary Extractor' };
    case 'JSR223PostProcessor':
      return { icon: 'code-2', color: 'tone-accent-fg', badgeBg: 'tone-accent-bg-strong tone-accent-fg tone-accent-bd', label: 'JSR223 PostProcessor' };
    case 'UserParameters':
      return { icon: 'sliders', color: 'tone-accent-fg', badgeBg: 'tone-accent-bg-strong tone-accent-fg tone-accent-bd', label: 'User Parameters' };
    case 'JSR223PreProcessor':
      return { icon: 'code-2', color: 'tone-accent-fg', badgeBg: 'tone-accent-bg-strong tone-accent-fg tone-accent-bd', label: 'JSR223 PreProcessor' };
    case 'Arguments':
      return { icon: 'variable', color: 'tone-accent-fg', badgeBg: 'tone-accent-bg-strong tone-accent-fg tone-accent-bd', label: 'Variablen' };
    case 'ResultCollector':
      return { icon: 'list-tree', color: 'tone-info-fg', badgeBg: 'tone-info-bg-strong tone-info-fg tone-info-bd', label: 'View Results Tree' };
    default:
      return { icon: 'file-code', color: 'tone-neutral-fg', badgeBg: 'tone-neutral-bg-strong tone-neutral-fg-strong tone-neutral-bd', label: tag };
  }
}

export function renderJMeterToolbarTemplate({
  activeViewMode = 'tree', // 'tree' | 'code'
  isAddMenuOpen = false,
  isLaunching = false,
  filename = 'test.jmx',
  insertPosition = 'after',
  hasSelection = false,
  isHelperCollapsed = false
}) {
  const isTree = activeViewMode === 'tree';

  return `
    <div class="h-10 px-4 bg-[var(--bg-surface)] border-b border-[var(--border-color)] flex items-center justify-between shrink-0 select-none font-sans relative z-30">
      <div class="flex items-center space-x-3 min-w-0">
        <!-- MODUS TOGGLE: VISUELLER BAUM vs CODE -->
        <div class="flex items-center space-x-1 p-0.5 bg-[var(--bg-app)] rounded border border-[var(--border-color)]">
          <button id="btn-jmx-toggle-tree" class="px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition ${isTree ? 'tone-warning-solid text-white shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}">
            <i data-lucide="network" class="w-3.5 h-3.5"></i>
            <span>JMeter Baum (Visual)</span>
          </button>
          <button id="btn-jmx-toggle-code" class="px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition ${!isTree ? 'tone-primary-solid text-white shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}">
            <i data-lucide="code-2" class="w-3.5 h-3.5"></i>
            <span>Code (XML)</span>
          </button>
        </div>

        <span class="text-[11px] text-[var(--text-muted)] hidden xl:inline font-mono">
          ${escapeHtml(filename)}
        </span>
      </div>

      <div class="flex items-center space-x-2 shrink-0">
        <!-- IN EXTERNER JMETER GUI ÖFFNEN -->
        <button id="btn-jmx-launch-gui" class="btn btn-secondary btn-xs flex items-center gap-1.5 tone-warning-fg dark-tone-warning-fg tone-warning-bd hover-tone-warning-bg-strong transition shadow-xs" title="Apache JMeter GUI auf diesem Computer mit dem aktuellen Testplan starten">
          <i data-lucide="${isLaunching ? 'loader' : 'external-link'}" class="w-3.5 h-3.5 ${isLaunching ? 'animate-spin' : ''}"></i>
          <span>${isLaunching ? 'Startet...' : 'In JMeter GUI öffnen'}</span>
        </button>

        <!-- VOM DATENTRÄGER NEU LADEN -->
        <button id="btn-jmx-reload-from-disk" class="btn btn-secondary btn-xs flex items-center gap-1 text-[var(--text-main)] hover:bg-[var(--bg-hover)]" title="Aktuellen Stand von Festplatte neu laden (nachdem er in JMeter GUI gespeichert wurde)">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5 tone-info-fg"></i>
          <span>Neu laden</span>
        </button>
      </div>
    </div>
  `;
}

export function renderAddElementDropdownTemplate({ insertPosition = 'after', hasSelection = false } = {}) {
  return `
    <div id="jmeter-add-menu" class="absolute left-0 top-full mt-1.5 w-68 bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] rounded-lg shadow-2xl py-1 z-50 text-xs font-sans">
      <div class="px-3 py-1.5 text-[10px] uppercase tracking-wider font-bold text-[var(--text-muted)] border-b border-[var(--border-color)] flex items-center justify-between">
        <span>Element hinzufügen</span>
      </div>

      <!-- POSITION AUSWAHL (Davor / Danach / Hinein) -->
      <div class="p-2 bg-[var(--bg-subtle)] border-b border-[var(--border-color)]">
        <div class="flex items-center justify-between text-[10px] font-semibold text-[var(--text-muted)] mb-1.5 px-0.5">
          <span>Einfügen:</span>
          <span class="text-[9px] tone-warning-fg font-mono">${hasSelection ? 'relativ zur Auswahl' : 'an Testplan anfügen'}</span>
        </div>
        <div class="grid grid-cols-3 gap-1 bg-[var(--bg-app)] p-0.5 rounded border border-[var(--border-color)]">
          <button type="button" class="btn-select-insert-pos px-1.5 py-1 rounded text-[10px] font-bold transition flex items-center justify-center gap-1 ${insertPosition === 'after' ? 'tone-warning-solid text-white shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-pos="after" title="Unterhalb des aktuell ausgewählten Elements einfügen">
            <i data-lucide="arrow-down" class="w-3 h-3"></i>
            <span>Danach</span>
          </button>
          <button type="button" class="btn-select-insert-pos px-1.5 py-1 rounded text-[10px] font-bold transition flex items-center justify-center gap-1 ${insertPosition === 'before' ? 'tone-warning-solid text-white shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-pos="before" title="Oberhalb des aktuell ausgewählten Elements einfügen">
            <i data-lucide="arrow-up" class="w-3 h-3"></i>
            <span>Davor</span>
          </button>
          <button type="button" class="btn-select-insert-pos px-1.5 py-1 rounded text-[10px] font-bold transition flex items-center justify-center gap-1 ${insertPosition === 'child' ? 'tone-warning-solid text-white shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-pos="child" title="Als Kind in den Container des Elements einfügen">
            <i data-lucide="corner-down-right" class="w-3 h-3"></i>
            <span>Hinein</span>
          </button>
        </div>
      </div>

      <button data-add-element="ThreadGroup" class="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition">
        <i data-lucide="users" class="w-4 h-4 shrink-0 tone-success-fg"></i>
        <div>
          <div class="font-semibold text-[var(--text-main)]">Thread Gruppe</div>
          <div class="text-[10px] text-[var(--text-muted)]">Benutzer-Szenario / VU Steuerung</div>
        </div>
      </button>

      <button data-add-element="TransactionController" class="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition">
        <i data-lucide="folder-git-2" class="w-4 h-4 shrink-0 tone-warning-fg"></i>
        <div>
          <div class="font-semibold text-[var(--text-main)]">Transaktion (Controller)</div>
          <div class="text-[10px] text-[var(--text-muted)]">Klammert logische Schritte / Seiten</div>
        </div>
      </button>

      <button data-add-element="HTTPSamplerProxy" class="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition">
        <i data-lucide="globe" class="w-4 h-4 shrink-0 tone-info-fg"></i>
        <div>
          <div class="font-semibold text-[var(--text-main)]">HTTP Request (Sampler)</div>
          <div class="text-[10px] text-[var(--text-muted)]">GET, POST, PUT, DELETE Aufruf</div>
        </div>
      </button>

      <button data-add-element="ConstantTimer" class="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition">
        <i data-lucide="clock" class="w-4 h-4 shrink-0 tone-warning-fg"></i>
        <div>
          <div class="font-semibold text-[var(--text-main)]">Denkzeit (Timer)</div>
          <div class="text-[10px] text-[var(--text-muted)]">Feste Pause / Think Time in ms</div>
        </div>
      </button>

      <button data-add-element="ResponseAssertion" class="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition">
        <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0 tone-success-fg"></i>
        <div>
          <div class="font-semibold text-[var(--text-main)]">Response Assertion</div>
          <div class="text-[10px] text-[var(--text-muted)]">HTTP-Status oder Text validieren</div>
        </div>
      </button>

      <button data-add-element="RegexExtractor" class="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition">
        <i data-lucide="regex" class="w-4 h-4 shrink-0 tone-accent-fg"></i>
        <div>
          <div class="font-semibold text-[var(--text-main)]">Regex Extractor</div>
          <div class="text-[10px] text-[var(--text-muted)]">Dynamisches Token / Korrelation</div>
        </div>
      </button>

      <div class="my-1 border-t border-[var(--border-color)]"></div>

      <button data-add-element="HeaderManager" class="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition">
        <i data-lucide="sliders" class="w-4 h-4 shrink-0 tone-primary-fg"></i>
        <div>
          <div class="font-semibold text-[var(--text-main)]">HTTP Header Manager</div>
          <div class="text-[10px] text-[var(--text-muted)]">Benutzerdefinierte Request-Header</div>
        </div>
      </button>

      <button data-add-element="CookieManager" class="w-full text-left px-3 py-2 hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition">
        <i data-lucide="cookie" class="w-4 h-4 shrink-0 tone-warning-fg"></i>
        <div>
          <div class="font-semibold text-[var(--text-main)]">HTTP Cookie Manager</div>
          <div class="text-[10px] text-[var(--text-muted)]">Session- & Cookie-Verwaltung</div>
        </div>
      </button>
    </div>
  `;
}

export function renderJMeterTreeNodeTemplate(node, selectedNodeId, collapsedNodeIds = new Set(), depth = 0) {
  const isSelected = node.id === selectedNodeId;
  const isCollapsed = collapsedNodeIds.has(node.id);
  const meta = getJMeterElementMeta(node.tag);
  const hasChildren = node.children && node.children.length > 0;
  const safeName = escapeHtml(node.name || meta.label);

  const indentPx = depth * 16;

  let childrenHtml = '';
  if (hasChildren && !isCollapsed) {
    childrenHtml = node.children
      .map(child => renderJMeterTreeNodeTemplate(child, selectedNodeId, collapsedNodeIds, depth + 1))
      .join('');
  }

  return `
    <div class="flex flex-col select-none">
      <div 
        class="jmeter-tree-row group flex items-center h-7 px-2 cursor-pointer transition rounded ${isSelected ? 'tone-primary-bg-strong text-white border-l-2 tone-primary-bd' : 'hover:bg-[var(--bg-hover)] text-[var(--text-main)]'}"
        data-node-id="${escapeHtml(node.id)}"
        style="padding-left: ${indentPx + 8}px;"
      >
        <!-- EXPAND / COLLAPSE CHEVRON -->
        <span class="w-4 h-4 flex items-center justify-center shrink-0 mr-1 text-[var(--text-muted)] hover:text-[var(--text-main)]">
          ${hasChildren ? `
            <button class="btn-toggle-node-collapse p-0.5" data-node-id="${escapeHtml(node.id)}">
              <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
            </button>
          ` : '<span class="w-3 h-3"></span>'}
        </span>

        <!-- ELEMENT ICON -->
        <i data-lucide="${meta.icon}" class="w-3.5 h-3.5 ${meta.color} shrink-0 mr-2"></i>

        <!-- ELEMENT NAME -->
        <span class="text-xs truncate font-medium flex-1 ${node.enabled === false ? 'line-through opacity-50' : ''}" title="${safeName}">
          ${safeName}
        </span>

        <!-- ACTIONS ON HOVER: MOVE UP, MOVE DOWN, DUPLICATE, DELETE -->
        <div class="opacity-0 group-hover:opacity-100 flex items-center space-x-0.5 shrink-0 ml-1">
          ${node.tag !== 'TestPlan' ? `
            <button class="btn-tree-move-up p-1 text-[var(--text-muted)] hover-tone-warning-fg rounded hover:bg-[var(--bg-hover)]" data-node-id="${escapeHtml(node.id)}" title="Nach oben verschieben (Alt+↑)">
              <i data-lucide="arrow-up" class="w-3 h-3"></i>
            </button>
            <button class="btn-tree-move-down p-1 text-[var(--text-muted)] hover-tone-warning-fg rounded hover:bg-[var(--bg-hover)]" data-node-id="${escapeHtml(node.id)}" title="Nach unten verschieben (Alt+↓)">
              <i data-lucide="arrow-down" class="w-3 h-3"></i>
            </button>
          ` : ''}
          <button class="btn-tree-duplicate p-1 text-[var(--text-muted)] hover-tone-primary-fg rounded hover:bg-[var(--bg-hover)]" data-node-id="${escapeHtml(node.id)}" title="Element duplizieren">
            <i data-lucide="copy" class="w-3 h-3"></i>
          </button>
          ${node.tag !== 'TestPlan' ? `
            <button class="btn-tree-delete p-1 text-[var(--text-muted)] hover-tone-danger-fg rounded hover:bg-[var(--bg-hover)]" data-node-id="${escapeHtml(node.id)}" title="Element löschen (Entf)">
              <i data-lucide="trash-2" class="w-3 h-3"></i>
            </button>
          ` : ''}
        </div>
      </div>

      ${childrenHtml}
    </div>
  `;
}

export function renderJMeterPropertiesPanelTemplate(selectedNode) {
  if (!selectedNode) {
    return `
      <div class="h-full flex flex-col items-center justify-center text-center p-6 text-[var(--text-muted)]">
        <i data-lucide="mouse-pointer-click" class="w-10 h-10 mb-2 opacity-30"></i>
        <div class="text-sm font-semibold">Kein Element ausgewählt</div>
        <div class="text-xs max-w-xs mt-1">Wähle links ein Element im JMeter-Baum aus, um dessen Parameter und Optionen anzupassen.</div>
      </div>
    `;
  }

  const meta = getJMeterElementMeta(selectedNode.tag);
  const p = selectedNode.props || {};

  return `
    <div class="h-full flex flex-col overflow-y-auto p-5 font-sans select-text">
      <!-- HEADER MIT ELEMENT-TYP BADGE & NAME -->
      <div class="pb-4 mb-4 border-b border-[var(--border-color)] flex items-center justify-between">
        <div class="flex items-center space-x-2.5">
          <div class="p-2 rounded-lg bg-[var(--bg-app)] border border-[var(--border-color)]">
            <i data-lucide="${meta.icon}" class="w-5 h-5 ${meta.color}"></i>
          </div>
          <div>
            <div class="flex items-center gap-2">
              <span class="text-base font-bold text-[var(--text-main)]">${escapeHtml(meta.label)}</span>
              <span class="px-2 py-0.5 rounded text-[10px] font-bold border ${meta.badgeBg}">
                &lt;${escapeHtml(selectedNode.tag)}&gt;
              </span>
            </div>
            <div class="text-xs text-[var(--text-muted)] font-mono">Element-ID: ${escapeHtml(selectedNode.id)}</div>
          </div>
        </div>

        <label class="flex items-center gap-1.5 text-xs text-[var(--text-main)] cursor-pointer select-none">
          <input type="checkbox" id="prop-enabled" class="rounded tone-primary-fg focus:ring-0 cursor-pointer" ${selectedNode.enabled !== false ? 'checked' : ''}>
          <span>Aktiviert</span>
        </label>
      </div>

      <!-- ALLGEMEINE FELDER: NAME & KOMMENTAR -->
      <div class="grid grid-cols-1 gap-3 mb-5">
        <div>
          <label class="block text-xs font-bold text-[var(--text-main)] mb-1">Name (testname):</label>
          <input type="text" id="prop-testname" value="${escapeHtml(selectedNode.name || '')}" class="field font-medium">
        </div>

        <div>
          <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Kommentare:</label>
          <input type="text" id="prop-comments" value="${escapeHtml(p['TestPlan.comments'] || '')}" placeholder="Optionale Beschreibung..." class="field">
        </div>
      </div>

      <!-- SPEZIFISCHE PARAMETER ANHAND DES TAG-TYPS -->
      ${renderSpecificPropsHtml(selectedNode)}
    </div>
  `;
}

function renderSpecificPropsHtml(node) {
  const p = node.props || {};

  switch (node.tag) {
    case 'HTTPSamplerProxy':
      return `
        <div class="space-y-4 pt-2 border-t border-[var(--border-color)]">
          <div class="text-xs font-bold uppercase tracking-wider tone-info-fg flex items-center gap-1.5">
            <i data-lucide="globe" class="w-4 h-4"></i>
            <span>Web Server & HTTP Request Parameter</span>
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Protokoll:</label>
              <input type="text" id="prop-HTTPSampler-protocol" value="${escapeHtml(p['HTTPSampler.protocol'] || 'https')}" class="field">
            </div>

            <div class="col-span-2">
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Server Name oder IP:</label>
              <input type="text" id="prop-HTTPSampler-domain" value="${escapeHtml(p['HTTPSampler.domain'] || '')}" placeholder="z.B. example.com" class="field font-mono">
            </div>
          </div>

          <div class="grid grid-cols-4 gap-3">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Port:</label>
              <input type="text" id="prop-HTTPSampler-port" value="${escapeHtml(p['HTTPSampler.port'] || '')}" placeholder="443" class="field font-mono">
            </div>

            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Methode:</label>
              <select id="prop-HTTPSampler-method" class="field font-bold">
                ${['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'].map(m => `
                  <option value="${m}" ${(p['HTTPSampler.method'] || 'GET').toUpperCase() === m ? 'selected' : ''}>${m}</option>
                `).join('')}
              </select>
            </div>

            <div class="col-span-2">
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Pfad & Query:</label>
              <input type="text" id="prop-HTTPSampler-path" value="${escapeHtml(p['HTTPSampler.path'] || '/')}" placeholder="/" class="field font-mono">
            </div>
          </div>

          <div class="flex items-center space-x-5 py-2 text-xs">
            <label class="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" id="prop-HTTPSampler-follow_redirects" class="rounded tone-info-fg" ${p['HTTPSampler.follow_redirects'] !== 'false' ? 'checked' : ''}>
              <span>Follow Redirects</span>
            </label>
            <label class="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" id="prop-HTTPSampler-use_keepalive" class="rounded tone-info-fg" ${p['HTTPSampler.use_keepalive'] !== 'false' ? 'checked' : ''}>
              <span>Use KeepAlive</span>
            </label>
          </div>

          <div>
            <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Body Data (POST Payload):</label>
            <textarea id="prop-body-data" rows="5" placeholder="Payload / JSON Text..." class="field font-mono text-xs focus-tone-info-bd">${escapeHtml(p['body_text'] || '')}</textarea>
          </div>
        </div>
      `;

    case 'ThreadGroup':
      return `
        <div class="space-y-4 pt-2 border-t border-[var(--border-color)]">
          <div class="text-xs font-bold uppercase tracking-wider tone-success-fg flex items-center gap-1.5">
            <i data-lucide="users" class="w-4 h-4"></i>
            <span>Thread Eigenschaften (Lastprofil)</span>
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Anzahl Threads (VUs):</label>
              <input type="number" min="1" id="prop-ThreadGroup-num_threads" value="${escapeHtml(p['ThreadGroup.num_threads'] || '1')}" class="field font-bold">
            </div>

            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Ramp-Up Zeit (Sekunden):</label>
              <input type="number" min="0" id="prop-ThreadGroup-ramp_time" value="${escapeHtml(p['ThreadGroup.ramp_time'] || '1')}" class="field font-bold">
            </div>

            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Schleifen (Loop Count):</label>
              <input type="text" id="prop-LoopController-loops" value="${escapeHtml(p['LoopController.loops'] || '1')}" class="field font-bold">
            </div>
          </div>

          <div class="pt-2">
            <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Aktion bei Sampler-Fehler:</label>
            <select id="prop-ThreadGroup-on_sample_error" class="field">
              <option value="continue" ${p['ThreadGroup.on_sample_error'] === 'continue' ? 'selected' : ''}>Continue (Fortsetzen)</option>
              <option value="startnextloop" ${p['ThreadGroup.on_sample_error'] === 'startnextloop' ? 'selected' : ''}>Start Next Thread Loop</option>
              <option value="stopthread" ${p['ThreadGroup.on_sample_error'] === 'stopthread' ? 'selected' : ''}>Stop Thread</option>
              <option value="stoptest" ${p['ThreadGroup.on_sample_error'] === 'stoptest' ? 'selected' : ''}>Stop Test</option>
            </select>
          </div>
        </div>
      `;

    case 'TransactionController':
      return `
        <div class="space-y-4 pt-2 border-t border-[var(--border-color)]">
          <div class="text-xs font-bold uppercase tracking-wider tone-warning-fg flex items-center gap-1.5">
            <i data-lucide="folder-git-2" class="w-4 h-4"></i>
            <span>Transaktions-Optionen</span>
          </div>

          <div class="space-y-2 text-xs">
            <label class="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" id="prop-TransactionController-parent" class="rounded tone-warning-fg" ${p['TransactionController.parent'] !== 'false' ? 'checked' : ''}>
              <span><strong>Generate parent sample</strong> (Aggregierte Gesamtdauer als Haupt-Sample erfassen)</span>
            </label>

            <label class="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" id="prop-TransactionController-includeTimers" class="rounded tone-warning-fg" ${p['TransactionController.includeTimers'] === 'true' ? 'checked' : ''}>
              <span><strong>Include duration of timer</strong> (Denkzeiten in die gemessene Transaktionsdauer einrechnen)</span>
            </label>
          </div>
        </div>
      `;

    case 'ConstantTimer':
      return `
        <div class="space-y-4 pt-2 border-t border-[var(--border-color)]">
          <div class="text-xs font-bold uppercase tracking-wider tone-warning-fg flex items-center gap-1.5">
            <i data-lucide="clock" class="w-4 h-4"></i>
            <span>Denkzeit-Konfiguration</span>
          </div>

          <div>
            <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Thread Delay (Verzögerung in Millisekunden):</label>
            <div class="flex items-center gap-2">
              <input type="number" min="0" step="100" id="prop-ConstantTimer-delay" value="${escapeHtml(p['ConstantTimer.delay'] || '1000')}" class="field font-bold w-48">
              <span class="text-xs text-[var(--text-muted)]">ms (${((parseInt(p['ConstantTimer.delay'] || '1000', 10) || 0) / 1000).toFixed(1)}s)</span>
            </div>
          </div>
        </div>
      `;

    case 'ResponseAssertion':
      return `
        <div class="space-y-4 pt-2 border-t border-[var(--border-color)]">
          <div class="text-xs font-bold uppercase tracking-wider tone-success-fg flex items-center gap-1.5">
            <i data-lucide="check-circle-2" class="w-4 h-4"></i>
            <span>Assertion Regeln</span>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Prüffeld:</label>
              <select id="prop-Assertion-test_field" class="field">
                <option value="Assertion.response_code" ${p['Assertion.test_field'] === 'Assertion.response_code' ? 'selected' : ''}>Response Code (HTTP Status)</option>
                <option value="Assertion.response_data" ${p['Assertion.test_field'] === 'Assertion.response_data' ? 'selected' : ''}>Response Text / Body</option>
                <option value="Assertion.response_headers" ${p['Assertion.test_field'] === 'Assertion.response_headers' ? 'selected' : ''}>Response Headers</option>
              </select>
            </div>

            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Erwarteter Wert / Statuscode:</label>
              <input type="text" id="prop-Assertion-test_string" value="${escapeHtml(p['test_string'] || '200')}" placeholder="200" class="field font-mono font-bold">
            </div>
          </div>
        </div>
      `;

    case 'RegexExtractor':
      return `
        <div class="space-y-4 pt-2 border-t border-[var(--border-color)]">
          <div class="text-xs font-bold uppercase tracking-wider tone-accent-fg flex items-center gap-1.5">
            <i data-lucide="regex" class="w-4 h-4"></i>
            <span>Regulärer Ausdruck Extraktor (Korrelation)</span>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Referenzname (Variable):</label>
              <input type="text" id="prop-RegexExtractor-refname" value="${escapeHtml(p['RegexExtractor.refname'] || 'extracted_var')}" class="field font-mono font-bold">
            </div>

            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Template:</label>
              <input type="text" id="prop-RegexExtractor-template" value="${escapeHtml(p['RegexExtractor.template'] || '$1$')}" class="field font-mono">
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Regulärer Ausdruck:</label>
            <input type="text" id="prop-RegexExtractor-regex" value="${escapeHtml(p['RegexExtractor.regex'] || '"token":"([^"]+)"')}" class="field font-mono">
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Match No. (0=Random, 1=First):</label>
              <input type="text" id="prop-RegexExtractor-match_number" value="${escapeHtml(p['RegexExtractor.match_number'] || '1')}" class="field font-mono">
            </div>

            <div>
              <label class="block text-xs font-semibold text-[var(--text-muted)] mb-1">Default Wert:</label>
              <input type="text" id="prop-RegexExtractor-default" value="${escapeHtml(p['RegexExtractor.default'] || 'NOT_FOUND')}" class="field font-mono">
            </div>
          </div>
        </div>
      `;

    case 'HeaderManager':
      const headers = p.headers || [];
      return `
        <div class="space-y-4 pt-2 border-t border-[var(--border-color)]">
          <div class="flex items-center justify-between">
            <div class="text-xs font-bold uppercase tracking-wider tone-primary-fg flex items-center gap-1.5">
              <i data-lucide="sliders" class="w-4 h-4"></i>
              <span>HTTP Header Tabelle</span>
            </div>
            <button id="btn-add-header-row" class="btn btn-secondary btn-xs flex items-center gap-1 tone-primary-fg">
              <i data-lucide="plus" class="w-3 h-3"></i>
              <span>Header hinzufügen</span>
            </button>
          </div>

          <div class="border border-[var(--border-color)] rounded overflow-hidden">
            <table class="w-full text-xs font-sans">
              <thead class="bg-[var(--bg-subtle)] border-b border-[var(--border-color)] text-[var(--text-muted)]">
                <tr>
                  <th class="text-left px-3 py-1.5 font-semibold w-1/3">Header Name</th>
                  <th class="text-left px-3 py-1.5 font-semibold">Header Value</th>
                  <th class="w-8"></th>
                </tr>
              </thead>
              <tbody id="jmeter-headers-tbody">
                ${headers.length === 0 ? `
                  <tr>
                    <td colspan="3" class="px-3 py-2 text-center text-[var(--text-muted)] italic">Keine Header definiert</td>
                  </tr>
                ` : headers.map((h, i) => `
                  <tr class="border-b border-[var(--border-color)] last:border-0 hover:bg-[var(--bg-hover)]">
                    <td class="p-1">
                      <input type="text" class="header-name-input field font-mono" value="${escapeHtml(h.name)}" placeholder="z.B. Authorization">
                    </td>
                    <td class="p-1">
                      <input type="text" class="header-value-input field font-mono" value="${escapeHtml(h.value)}" placeholder="z.B. Bearer ...">
                    </td>
                    <td class="p-1 text-center">
                      <button class="btn-remove-header-row p-1 tone-danger-fg hover-tone-danger-fg" data-row-idx="${i}">
                        <i data-lucide="trash-2" class="w-3 h-3"></i>
                      </button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

    case 'CookieManager':
      return `
        <div class="space-y-4 pt-2 border-t border-[var(--border-color)]">
          <div class="text-xs font-bold uppercase tracking-wider tone-warning-fg flex items-center gap-1.5">
            <i data-lucide="cookie" class="w-4 h-4"></i>
            <span>Cookie Manager Optionen</span>
          </div>

          <label class="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" id="prop-CookieManager-clearEachIteration" class="rounded tone-warning-fg" ${p['CookieManager.clearEachIteration'] !== 'false' ? 'checked' : ''}>
            <span><strong>Clear cookies each iteration</strong> (Cookies bei jeder VU-Iteration neu initialisieren)</span>
          </label>
        </div>
      `;

    case 'TestPlan':
      return `
        <div class="space-y-3 pt-2 border-t border-[var(--border-color)] text-xs text-[var(--text-muted)]">
          <div class="text-xs font-bold uppercase tracking-wider tone-accent-fg flex items-center gap-1.5">
            <i data-lucide="book-open" class="w-4 h-4"></i>
            <span>Test Plan Wurzel</span>
          </div>
          <p>Dies ist das Wurzel-Element des Apache JMeter Testplans. Füge hier Thread-Gruppen oder globale Konfigurationselemente (Header, Cookies) hinzu.</p>
        </div>
      `;

    default:
      return '';
  }
}

export function renderJMeterTreeViewTemplate({
  parsedTree = [],
  selectedNode = null,
  collapsedNodeIds = new Set(),
  treeSearchQuery = '',
  treeWidth = 340
}) {
  const safeSearch = escapeHtml(treeSearchQuery);

  return `
    <div class="w-full h-full flex flex-row overflow-hidden relative font-sans bg-[var(--bg-app)] text-[var(--text-main)]">
      <!-- 1. LINKER JMETER BAUM BEREICH -->
      <div id="jmeter-tree-panel" style="width: ${treeWidth}px;" class="h-full bg-[var(--bg-surface)] border-r border-[var(--border-color)] flex flex-col shrink-0 overflow-hidden select-none">
        
        <!-- BAUM HEADER & SUCHE & ACTIONS -->
        <div class="p-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-1.5">
          <div class="relative flex-1 min-w-0">
            <i data-lucide="search" class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2 pointer-events-none"></i>
            <input 
              id="jmeter-tree-search-input"
              type="text" 
              placeholder="Elemente suchen..." 
              value="${safeSearch}"
              class="w-full pl-8 pr-2 py-1 text-xs bg-[var(--bg-app)] border border-[var(--border-color)] rounded text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus-tone-warning-bd"
            />
          </div>

          <div class="flex items-center space-x-0.5 shrink-0">
            <!-- KNOTEN VERSCHIEBEN ACTIONS -->
            <button id="btn-jmx-tree-move-up" class="btn btn-icon btn-xs ${selectedNode && selectedNode.tag !== 'TestPlan' ? 'text-[var(--text-main)] hover:bg-[var(--bg-hover)] hover-tone-warning-fg' : 'text-[var(--text-muted)] opacity-35 cursor-not-allowed'}" title="Ausgewähltes Element nach oben verschieben (Alt+↑)" ${!selectedNode || selectedNode.tag === 'TestPlan' ? 'disabled' : ''}>
              <i data-lucide="arrow-up" class="w-3.5 h-3.5"></i>
            </button>
            <button id="btn-jmx-tree-move-down" class="btn btn-icon btn-xs ${selectedNode && selectedNode.tag !== 'TestPlan' ? 'text-[var(--text-main)] hover:bg-[var(--bg-hover)] hover-tone-warning-fg' : 'text-[var(--text-muted)] opacity-35 cursor-not-allowed'}" title="Ausgewähltes Element nach unten verschieben (Alt+↓)" ${!selectedNode || selectedNode.tag === 'TestPlan' ? 'disabled' : ''}>
              <i data-lucide="arrow-down" class="w-3.5 h-3.5"></i>
            </button>
            <button id="btn-jmx-tree-delete" class="btn btn-icon btn-xs ${selectedNode && selectedNode.tag !== 'TestPlan' ? 'tone-danger-fg hover-tone-danger-bg-strong' : 'text-[var(--text-muted)] opacity-35 cursor-not-allowed'}" title="Ausgewähltes Element löschen (Entf)" ${!selectedNode || selectedNode.tag === 'TestPlan' ? 'disabled' : ''}>
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>

            <span class="w-[1px] h-3.5 bg-[var(--border-color)] mx-0.5"></span>

            <button id="btn-jmx-tree-expand-all" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Alle aufklappen">
              <i data-lucide="chevrons-down-up" class="w-3.5 h-3.5"></i>
            </button>
            <button id="btn-jmx-tree-collapse-all" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Alle zuklappen">
              <i data-lucide="chevrons-up-down" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <!-- BAUM HIERARCHIE KNOTEN -->
        <div class="flex-1 overflow-y-auto p-2" id="jmeter-tree-nodes-container">
          ${parsedTree.length === 0 ? `
            <div class="p-4 text-center text-xs text-[var(--text-muted)] italic">
              Kein gültiger TestPlan gefunden.
            </div>
          ` : parsedTree.map(rootNode => renderJMeterTreeNodeTemplate(rootNode, selectedNode?.id, collapsedNodeIds)).join('')}
        </div>
      </div>

      <!-- 2. SPLITTER ZWISCHEN BAUM UND EIGENSCHAFTEN -->
      <div id="jmeter-tree-splitter" class="w-1.5 bg-[var(--border-color)] hover-tone-warning-solid cursor-ew-resize shrink-0 transition-colors z-10" title="Ziehen zum Anpassen der Baum-Breite"></div>

      <!-- 3. RECHTER EIGENSCHAFTEN BEREICH -->
      <div class="flex-1 min-w-0 h-full overflow-hidden bg-[var(--bg-app)]" id="jmeter-properties-container">
        ${renderJMeterPropertiesPanelTemplate(selectedNode)}
      </div>
    </div>
  `;
}

/**
 * Gesamtes Layout: Toolbar oben + Baum & Eigenschaften im Hauptbereich.
 */
export function renderJMeterFullLayoutTemplate({ toolbarParams, treeParams }) {
  return `
    <div class="w-full h-full flex flex-col overflow-hidden bg-[var(--bg-app)]">
      <!-- 1. JMETER TOOLBAR (Eindeutiger Stacking Context z-30 für alle Dropdowns) -->
      <div class="relative z-30 shrink-0">
        ${renderJMeterToolbarTemplate(toolbarParams)}
      </div>

      <!-- 2. MAIN BEREICH (BAUM + EIGENSCHAFTEN) -->
      <div class="flex-1 min-h-0 relative overflow-hidden z-0" id="jmeter-tree-main-view">
        ${renderJMeterTreeViewTemplate(treeParams)}
      </div>
    </div>
  `;
}
