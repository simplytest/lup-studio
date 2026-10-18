/**
 * editor.template.js
 * Reines HTML-Template für Monaco-Editor mit Tree-View Hilfsleiste & Tooltips.
 * Strikte Clean-Code-Trennung nach AGENTS.md Regel 1.
 * Optimiert für hohen Kontrast in Light- & Dark-Mode.
 */

import { renderJMeterPaletteTemplate } from './jmeter_palette.template.js';

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderEditorTemplate({
  isHelperCollapsed = false,
  helperWidth = 320,
  searchQuery = '',
  categories = [],
  categorySnippetsMap = new Map(),
  collapsedCategoryIds = new Set(),
  totalSnippetsCount = 0,
  linkedTasks = [],
  isJmx = false,
  jmeterViewMode = 'tree',
  jmeterPaletteSearchQuery = '',
  jmeterPaletteCollapsedCats = new Set(),
  jmeterInsertPosition = 'after',
  jmeterHasSelection = false,
  hasActiveScript = true,
  noScriptHelperMode = 'k6'
}) {
  const safeSearch = escapeHtml(searchQuery);
  const panelWidth = isHelperCollapsed ? '32px' : `${Math.max(260, Math.min(helperWidth, 700))}px`;
  const isJmxMode = isJmx || (!hasActiveScript && noScriptHelperMode === 'jmeter');

  let panelContent = '';
  if (isHelperCollapsed) {
    panelContent = `
      <!-- EINGEKLAPPTER DOCK-ZUSTAND (32px LEISTE RECHTS WIE LOGS UNTEN) -->
      <button id="btn-expand-editor-helper" 
              type="button" 
              class="w-full h-full flex flex-col items-center py-2.5 px-0 gap-3 bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer transition select-none group focus:outline-none" 
              title="${isJmxMode ? 'JMeter Komponenten-Palette ausklappen' : 'Hilfe & Snippets ausklappen'}">
        <!-- PFEIL LINKS -->
        <div class="p-1 rounded text-[var(--text-muted)] group-hover:text-[var(--text-main)] group-hover:bg-[var(--bg-surface)] transition">
          <i data-lucide="chevron-left" class="w-4 h-4"></i>
        </div>
        <!-- ICON -->
        <i data-lucide="${isJmxMode ? 'layers' : 'code-2'}" class="w-4 h-4 ${isJmxMode ? 'text-amber-500' : 'text-indigo-500'} shrink-0"></i>
        <!-- VERTIKALER TEXT -->
        <span class="text-xs font-bold tracking-wide whitespace-nowrap" style="writing-mode: vertical-rl; transform: rotate(180deg);">
          ${isJmxMode ? 'Komponenten' : 'Hilfe & Snippets'}
        </span>
        ${!isJmxMode && totalSnippetsCount > 0 ? `
          <span class="mt-1 px-1 py-0.5 rounded text-[9px] font-bold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 font-mono">
            ${totalSnippetsCount}
          </span>
        ` : ''}
      </button>
    `;
  } else if (isJmxMode) {
    panelContent = renderJMeterPaletteTemplate({
      searchQuery: jmeterPaletteSearchQuery,
      collapsedCategories: jmeterPaletteCollapsedCats,
      insertPosition: jmeterInsertPosition,
      hasSelection: jmeterHasSelection,
      hasActiveScript,
      noScriptHelperMode
    });
  } else {
    panelContent = `
      <!-- PANEL HEADER -->
      <div class="h-10 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 bg-[var(--bg-subtle)]">
        <div class="flex items-center space-x-2 min-w-0">
          <i data-lucide="code-2" class="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0"></i>
          ${!hasActiveScript ? `
            <select id="select-no-script-helper-mode" class="h-6 text-[11px] font-semibold bg-[var(--bg-app)] border border-[var(--border-color)] rounded px-1.5 py-0 text-[var(--text-main)] cursor-pointer hover:border-indigo-500 focus:outline-none focus:border-indigo-500 transition shadow-xs" title="Auswahl was angezeigt wird, wenn kein Skript geöffnet ist">
              <option value="k6" ${noScriptHelperMode === 'k6' ? 'selected' : ''}>⚡ k6 / JS Funktionen</option>
              <option value="jmeter" ${noScriptHelperMode === 'jmeter' ? 'selected' : ''}>📦 JMeter Komponenten</option>
            </select>
          ` : `
            <span class="text-xs font-bold text-[var(--text-main)] truncate">Hilfe & Snippets</span>
          `}
          <span class="px-1.5 py-0.2 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30">
            ${totalSnippetsCount}
          </span>
        </div>

        <div class="flex items-center space-x-1 shrink-0">
          <button id="btn-tree-expand-all" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Alle Kategorien aufklappen">
            <i data-lucide="chevrons-down-up" class="w-3.5 h-3.5"></i>
          </button>
          <button id="btn-tree-collapse-all" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Alle Kategorien zuklappen">
            <i data-lucide="chevrons-up-down" class="w-3.5 h-3.5"></i>
          </button>
          <div class="h-3 w-px bg-[var(--border-color)] mx-0.5"></div>
          <button id="btn-collapse-editor-helper" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Hilfe-Fenster einklappen">
            <i data-lucide="chevron-right" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- SUCHE -->
      <div class="p-2 border-b border-[var(--border-color)] shrink-0 bg-[var(--bg-surface)]">
        <div class="relative flex items-center">
          <i data-lucide="search" class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none"></i>
          <input
            id="editor-helper-search-input"
            type="text"
            placeholder="Funktion, SLA oder Task suchen..."
            value="${safeSearch}"
            class="w-full pl-8 pr-7 py-1 text-xs bg-[var(--bg-app)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-medium placeholder-[var(--text-muted)] focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition"
          />
          ${searchQuery ? `
            <button id="btn-clear-helper-search" class="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-main)] p-0.5">
              <i data-lucide="x" class="w-3 h-3"></i>
            </button>
          ` : ''}
        </div>
      </div>

      <!-- HINWEIS-INFO, SMART GENERATOR & TASK BACKLINK -->
      <div class="px-2.5 py-1.5 bg-indigo-500/10 border-b border-indigo-500/20 text-[10px] text-indigo-700 dark:text-indigo-300 font-medium flex items-center justify-between gap-1 shrink-0">
        <div class="flex items-center gap-1.5 min-w-0">
          ${linkedTasks.length > 0 ? `
            <button id="btn-editor-jump-tasks" class="px-1.5 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 font-bold flex items-center gap-1 text-[10px] shadow-xs transition shrink-0 cursor-pointer" title="Verknüpfte Tasks im Backlog/Kanban öffnen">
              <i data-lucide="check-square" class="w-3 h-3 text-emerald-400"></i>
              <span>${linkedTasks.length} ${linkedTasks.length === 1 ? 'Task' : 'Tasks'}</span>
              <i data-lucide="arrow-up-right" class="w-2.5 h-2.5 opacity-80"></i>
            </button>
          ` : ''}
          <span class="truncate text-[10px] text-[var(--text-muted)]"><b>?</b> Hilfe</span>
        </div>
        <button id="btn-generate-thresholds" class="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1 text-[10px] shadow-sm transition shrink-0 cursor-pointer" title="Analysiert group() Transaktionen und sla_class Tags im Skript und generiert/aktualisiert options.thresholds">
          <i data-lucide="zap" class="w-3 h-3 text-amber-300"></i>
          <span>⚡ Thresholds sync</span>
        </button>
      </div>

      <!-- TREE BEREICH (KATEGORIEN & FUNKTIONEN) -->
      <div class="flex-1 overflow-y-auto p-1.5 space-y-1 bg-[var(--bg-app)]" data-scroll-key="editor-snippets-scroll">
        ${categories.length === 0 || totalSnippetsCount === 0 ? `
          <div class="py-8 text-center text-[var(--text-muted)] text-xs space-y-1">
            <i data-lucide="search-x" class="w-6 h-6 mx-auto opacity-60"></i>
            <p class="font-medium text-[var(--text-main)]">Keine passenden Funktionen gefunden</p>
            <p class="text-[10px] text-[var(--text-muted)]">Suchfilter anpassen</p>
          </div>
        ` : categories.map(cat => {
          const snippetsInCat = categorySnippetsMap.get(cat.id) || [];
          if (snippetsInCat.length === 0) return '';
          const isCollapsed = collapsedCategoryIds.has(cat.id);

          return `
            <div class="rounded overflow-hidden" data-category-group="${escapeHtml(cat.id)}">
              <!-- KATEGORIE KNOTEN (HEADER) -->
              <div
                class="folder-header group px-2 py-1.5 rounded cursor-pointer flex items-center justify-between text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-hover)] transition"
                data-toggle-category="${escapeHtml(cat.id)}"
                title="Kategorie ${isCollapsed ? 'aufklappen' : 'zuklappen'}"
              >
                <div class="flex items-center space-x-1.5 min-w-0">
                  <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 transition-transform"></i>
                  ${cat.icon ? `<i data-lucide="${escapeHtml(cat.icon)}" class="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0"></i>` : ''}
                  <span class="truncate tracking-tight">${escapeHtml(cat.name)}</span>
                </div>
                <span class="px-1.5 py-0.2 rounded text-[10px] font-semibold text-[var(--text-main)] bg-[var(--bg-subtle)] border border-[var(--border-color)]">
                  ${snippetsInCat.length}
                </span>
              </div>

              <!-- FUNKTIONEN BLÄTTER (UNTERELEMENTE) -->
              ${!isCollapsed ? `
                <div class="mt-0.5 ml-2.5 pl-2 border-l border-[var(--border-color)] space-y-0.5">
                  ${snippetsInCat.map(s => renderSnippetTreeItem(s)).join('')}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  return `
    <div class="w-full h-full flex flex-row overflow-hidden relative font-sans bg-[var(--bg-app)]">
      <!-- 1. MONACO & JMETER EDITOR BEREICH -->
      <div id="monaco-host-wrapper" class="flex-1 min-w-0 h-full relative overflow-hidden flex flex-col">
        <!-- 1a. JMETER VISUELLER CONTAINER (FÜR .JMX DATEIEN IM TREE-MODUS) -->
        <div id="jmeter-visual-host" class="w-full flex-1 min-h-0 bg-[var(--bg-app)] ${isJmx && jmeterViewMode === 'tree' ? 'flex flex-col' : 'hidden'}"></div>

        <!-- 1b. JMETER CODE TOOLBAR HOST (WENN .JMX IM CODE-MODUS) -->
        <div id="jmeter-code-toolbar-host" class="${isJmx && jmeterViewMode === 'code' ? 'block' : 'hidden'}"></div>

        <!-- 1c. MONACO CODE EDITOR HOST -->
        <div id="monaco-host" class="w-full flex-1 h-full min-h-0 bg-[#18181b] relative overflow-hidden ${isJmx && jmeterViewMode === 'tree' ? 'hidden' : 'block'}"></div>

        <!-- 1d. MONACO DIFF VIEWER HOST (GIT DIFF) -->
        <div id="monaco-diff-host" class="w-full flex-1 h-full min-h-0 bg-[#18181b] relative overflow-hidden hidden"></div>
      </div>

      <!-- 2. VERTIKALER SPLITTER (RESIZER) - NUR WENN AUSGEKLAPPT -->
      <div id="editor-helper-splitter" 
           class="w-1.5 bg-[var(--border-color)] hover:bg-indigo-500 cursor-ew-resize shrink-0 transition-colors relative z-20 ${isHelperCollapsed ? 'hidden' : ''}" 
           title="Klicken & ziehen, um Breite anzupassen"></div>

      <!-- 3. RECHTES TREE-HILFE-PANEL - IMMER AM RECHTEN RAND ANGEDOCKT -->
      <aside id="editor-helper-panel" 
             style="width: ${panelWidth};" 
             class="h-full ${isHelperCollapsed ? 'bg-[var(--bg-subtle)]' : 'bg-[var(--bg-surface)]'} border-l border-[var(--border-color)] flex flex-col shrink-0 overflow-hidden select-none font-sans z-10 text-[var(--text-main)]">
        ${panelContent}
      </aside>
    </div>
  `;
}

function renderSnippetTreeItem(snippet) {
  const safeId = escapeHtml(snippet.id);
  const safeTitle = escapeHtml(snippet.title);
  const safeRole = escapeHtml(snippet.role || 'Fn');

  return `
    <div
      class="group relative px-2 py-1 rounded cursor-pointer flex items-center justify-between text-xs text-[var(--text-main)] hover:bg-[var(--bg-hover)] transition select-none"
      data-snippet-tree-item="${safeId}"
      title="${snippet.isTask ? 'Klick / Pfeil: Im Backlog öffnen | Doppelklick: Kommentar einfügen' : 'Doppelklick: An Cursor-Position einfügen'}"
    >
      <!-- TITEL, ICON & ROLLE -->
      <div class="flex items-center space-x-1.5 min-w-0 flex-1">
        <i data-lucide="${snippet.isTask ? 'check-square' : snippet.isCreateTaskAction ? 'plus-circle' : 'code'}" class="w-3 h-3 text-[var(--text-muted)] group-hover:text-indigo-600 dark:group-hover:text-indigo-400 shrink-0 transition-colors"></i>
        <span class="font-mono text-[11px] font-semibold truncate text-[var(--text-main)]">${safeTitle}</span>
        <span class="px-1 py-0.2 rounded text-[9px] font-bold uppercase bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 shrink-0">
          ${safeRole}
        </span>
      </div>

      <!-- AKTIONEN: ? (HILFE-HOVER) & EINFÜGEN/KOPIEREN/JUMP -->
      <div class="flex items-center space-x-0.5 shrink-0">
        ${snippet.isTask ? `
          <!-- DIREKTER TASK JUMP BUTTON -->
          <button
            type="button"
            data-action="jump-task"
            data-task-id="${snippet.taskId}"
            class="p-1 rounded text-indigo-400 hover:text-white hover:bg-indigo-600 transition cursor-pointer"
            title="Diesen Task im Backlog/Kanban öffnen"
          >
            <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i>
          </button>
        ` : snippet.isCreateTaskAction ? `
          <!-- TASK ERSTELLEN BUTTON -->
          <button
            type="button"
            data-action="create-task"
            class="p-1 rounded text-emerald-400 hover:text-white hover:bg-emerald-600 transition cursor-pointer"
            title="Neuen Task für dieses Skript anlegen"
          >
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          </button>
        ` : `
          <!-- DEDIZIERTES ? ICON FÜR DIE MOUSE-OVER HILFE -->
          <button
            type="button"
            data-action="help"
            data-snippet-id="${safeId}"
            class="p-1 rounded text-[var(--text-muted)] hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-500/15 transition cursor-help"
            title="Hilfe, Beschreibung & Parameter-Template anzeigen"
          >
            <i data-lucide="help-circle" class="w-3.5 h-3.5"></i>
          </button>

          <!-- SCHNELLE BUTTONS BEI HOVER -->
          <div class="flex items-center space-x-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              data-action="insert"
              data-snippet-id="${safeId}"
              class="p-1 rounded text-indigo-600 dark:text-indigo-400 hover:text-white hover:bg-indigo-600 transition"
              title="An Cursor-Position einfügen"
            >
              <i data-lucide="plus" class="w-3 h-3"></i>
            </button>
            <button
              type="button"
              data-action="copy"
              data-snippet-id="${safeId}"
              class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-surface)] transition"
              title="Code kopieren"
            >
              <i data-lucide="copy" class="w-3 h-3"></i>
            </button>
          </div>
        `}
      </div>
    </div>
  `;
}

/**
 * Reines HTML für den schwebenden Mouse-Over Hilfs-Tooltip
 */
export function renderSnippetTooltipHtml(snippet) {
  if (!snippet) return '';

  const safeTitle = escapeHtml(snippet.title);
  const safeRole = escapeHtml(snippet.role || 'Funktion');
  const safeSignature = escapeHtml(snippet.signature || '');
  const safeDesc = escapeHtml(snippet.description || '');
  const safeCode = escapeHtml(snippet.code || '');
  const safeReturn = escapeHtml(snippet.returnValue || '');
  const hasParams = Array.isArray(snippet.params) && snippet.params.length > 0;

  return `
    <div class="font-sans space-y-2.5 text-xs text-zinc-100">
      <!-- HEADER -->
      <div class="pb-1.5 border-b border-[#3f3f46] flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="font-bold text-white font-mono text-xs flex items-center gap-1.5">
            <span>${safeTitle}</span>
            <span class="px-1 py-0.2 rounded text-[9px] font-bold uppercase bg-indigo-500/25 text-indigo-300 border border-indigo-500/40">
              ${safeRole}
            </span>
          </div>
          ${safeSignature ? `<div class="text-[10px] text-zinc-300 font-mono mt-0.5">${safeSignature}</div>` : ''}
        </div>
      </div>

      <!-- BESCHREIBUNG -->
      <div class="text-zinc-200 text-[11px] leading-relaxed">
        ${safeDesc}
      </div>

      <!-- PARAMETER DETAILS -->
      ${hasParams ? `
        <div class="space-y-1 bg-[#121214] p-2 rounded border border-[#27272a] text-[10px]">
          <div class="font-bold text-zinc-300 uppercase text-[9px] tracking-wider mb-1">Parameter:</div>
          ${snippet.params.map(p => `
            <div class="flex items-start gap-1.5">
              <code class="font-mono text-indigo-300 font-bold shrink-0">${escapeHtml(p.name)}</code>
              <span class="text-[9px] text-zinc-400 font-mono shrink-0">(${escapeHtml(p.type)}${p.optional ? ', optional' : ''})</span>
              <span class="text-zinc-300 flex-1 leading-tight">${escapeHtml(p.desc || '')}</span>
            </div>
          `).join('')}
        </div>
      ` : ''}

      <!-- CODE BEISPIEL -->
      <div class="space-y-1">
        <div class="font-bold text-zinc-300 uppercase text-[9px] tracking-wider">Beispiel / Vorlage:</div>
        <div class="bg-[#121214] border border-[#27272a] rounded p-2 overflow-x-auto text-[11px] font-mono text-emerald-400 select-text leading-tight max-h-48">
          <pre class="whitespace-pre">${safeCode}</pre>
        </div>
      </div>

      <!-- RÜCKGABEWERT & FOOTER -->
      <div class="pt-1.5 border-t border-[#27272a] flex items-center justify-between text-[10px] text-zinc-400">
        ${safeReturn ? `<span>↪ Rückgabe: <span class="text-zinc-200 font-medium">${safeReturn}</span></span>` : '<span></span>'}
        <span class="text-indigo-400 font-bold">💡 Doppelklick zum Einfügen</span>
      </div>
    </div>
  `;
}

/**
 * Reines HTML-Modal für das Monaco Kontextmenü: "🔄 Durch Testdaten ersetzen..."
 */
export function renderReplaceWithTestdataModalTemplate({ pools = [], selectedText = '' }) {
  const safeText = escapeHtml(selectedText);
  return `
    <div id="modal-replace-testdata" class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-150">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-150 flex flex-col">
        <!-- Header -->
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 bg-[var(--bg-elevated)]">
          <div class="flex items-center space-x-2.5">
            <div class="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <i data-lucide="database" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="text-sm font-bold text-[var(--text-main)]">Durch Testdaten ersetzen</h3>
              <p class="text-[11px] text-[var(--text-subtle)]">Verbindet den markierten Wert mit dem Testdaten-Management (TDM)</p>
            </div>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Body -->
        <div class="p-5 space-y-4 text-xs font-sans">
          <!-- Markierter Wert Preview -->
          <div>
            <label class="block text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Markierter Wert im Code:</label>
            <div class="p-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] font-mono text-emerald-400 text-xs truncate">
              "${safeText}"
            </div>
          </div>

          <!-- Pool Auswahl -->
          <div>
            <label for="select-tdm-pool" class="block text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Testdaten-Pool (Tabelle):</label>
            <select id="select-tdm-pool" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[var(--text-main)] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-emerald-500">
              ${pools.length === 0 ? '<option value="" disabled selected>Keine Pools vorhanden (zuerst in TDM anlegen)</option>' : ''}
              ${pools.map(p => `
                <option value="${escapeHtml(p.name)}" data-pool-id="${escapeHtml(p.id)}">
                  ${escapeHtml(p.name)} (${p.total_rows || 0} Zeilen, ${(p.columns || []).length} Spalten)
                </option>
              `).join('')}
            </select>
          </div>

          <!-- Spalten Auswahl -->
          <div>
            <label for="select-tdm-col" class="block text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Spalte:</label>
            <select id="select-tdm-col" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[var(--text-main)] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-emerald-500 font-mono">
              <!-- Dynamisch befüllt -->
            </select>
          </div>

          <!-- Modus Auswahl (Radio Cards) -->
          <div>
            <label class="block text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-2">Zugriffs-Modus:</label>
            <div class="grid grid-cols-2 gap-2.5">
              <!-- Option 1: Iterationsweit -->
              <label class="flex flex-col p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-emerald-500/50 cursor-pointer transition select-none has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-500/5">
                <div class="flex items-center space-x-2 mb-1.5">
                  <input type="radio" name="tdm-mode" value="iteration" checked class="text-emerald-500 focus:ring-0">
                  <span class="font-bold text-[var(--text-main)] text-xs">Iterationsweit</span>
                </div>
                <p class="text-[10px] text-[var(--text-muted)] leading-tight">
                  Bleibt während der gesamten VU-Iteration stabil. Neuer Wert erst im nächsten Durchlauf.
                </p>
                <div class="mt-2 pt-1.5 border-t border-[var(--border-color)] font-mono text-[10px] text-emerald-400 font-semibold" id="preview-iteration-syntax">
                  \${vars.SPALTE}
                </div>
              </label>

              <!-- Option 2: Bei jedem Zugriff neu -->
              <label class="flex flex-col p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-emerald-500/50 cursor-pointer transition select-none has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-500/5">
                <div class="flex items-center space-x-2 mb-1.5">
                  <input type="radio" name="tdm-mode" value="next" class="text-emerald-500 focus:ring-0">
                  <span class="font-bold text-[var(--text-main)] text-xs">Bei jedem Zugriff neu</span>
                </div>
                <p class="text-[10px] text-[var(--text-muted)] leading-tight">
                  Holt bei jedem Aufruf sofort den nächsten Wert (z.B. für Bestell-IDs oder Einmal-Token).
                </p>
                <div class="mt-2 pt-1.5 border-t border-[var(--border-color)] font-mono text-[10px] text-emerald-400 font-semibold" id="preview-next-syntax">
                  \${vars.next.SPALTE}
                </div>
              </label>
            </div>
          </div>

          <!-- Format Option (Template-String vs Direkt) -->
          <div class="flex items-center justify-between p-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)]">
            <div class="flex items-center space-x-2">
              <input type="checkbox" id="chk-use-template-interpolation" checked class="rounded text-emerald-500 focus:ring-0">
              <label for="chk-use-template-interpolation" class="text-[11px] text-[var(--text-main)] cursor-pointer select-none">
                Als Template-Platzhalter einfügen: <code>\${vars...}</code>
              </label>
            </div>
            <span class="text-[10px] text-[var(--text-subtle)]">(deaktivieren für <code>vars.SPALTE</code>)</span>
          </div>

          <!-- Boilerplate Checkbox -->
          <div class="flex items-center space-x-2 text-[11px] text-[var(--text-muted)]">
            <input type="checkbox" id="chk-auto-inject-boilerplate" checked class="rounded text-emerald-500 focus:ring-0">
            <label for="chk-auto-inject-boilerplate" class="cursor-pointer select-none">
              TDM-Verbindung & <code>vars.bind()</code> automatisch im Skript sicherstellen
            </label>
          </div>
        </div>

        <!-- Footer -->
        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end space-x-2 shrink-0">
          <button class="btn-close-modal px-3.5 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] font-medium text-xs">
            Abbrechen
          </button>
          <button id="btn-confirm-replace-testdata" class="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs flex items-center space-x-1.5 transition-colors shadow-sm">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Ersetzen & Verknüpfen</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

