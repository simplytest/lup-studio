/**
 * editor.template.js
 * Reines HTML-Template für Monaco-Editor mit Tree-View Hilfsleiste & Tooltips.
 * Strikte Clean-Code-Trennung nach AGENTS.md Regel 1.
 * Optimiert für hohen Kontrast in Light- & Dark-Mode.
 */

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
  linkedTasks = []
}) {
  const safeSearch = escapeHtml(searchQuery);

  return `
    <div class="w-full h-full flex flex-row overflow-hidden relative font-sans bg-[var(--bg-app)]">
      <!-- 1. MONACO EDITOR BEREICH -->
      <div id="monaco-host-wrapper" class="flex-1 min-w-0 h-full relative overflow-hidden">
        <div id="monaco-host" class="w-full h-full bg-[#18181b]"></div>

        ${isHelperCollapsed ? `
          <!-- AUSGEKLAPPT-BUTTON BEI MINIMIERTEM HILFE-PANEL -->
          <button id="btn-expand-editor-helper" class="absolute top-2.5 right-3 z-20 btn btn-secondary btn-xs flex items-center gap-1.5 shadow-md border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" title="JS & k6 Snippets einblenden">
            <i data-lucide="code-2" class="w-3.5 h-3.5 text-indigo-500"></i>
            <span class="text-xs font-bold text-[var(--text-main)]">Hilfe & Snippets</span>
            <i data-lucide="chevron-left" class="w-3.5 h-3.5 text-[var(--text-muted)]"></i>
          </button>
        ` : ''}
      </div>

      ${!isHelperCollapsed ? `
        <!-- 2. VERTIKALER SPLITTER (RESIZER) -->
        <div id="editor-helper-splitter" class="w-1.5 bg-[var(--border-color)] hover:bg-indigo-500 cursor-ew-resize shrink-0 transition-colors relative z-20" title="Klicken & ziehen, um Breite anzupassen"></div>

        <!-- 3. RECHTES TREE-HILFE-PANEL -->
        <aside id="editor-helper-panel" style="width: ${Math.max(260, Math.min(helperWidth, 700))}px;" class="h-full bg-[var(--bg-surface)] border-l border-[var(--border-color)] flex flex-col shrink-0 overflow-hidden select-none font-sans z-10 text-[var(--text-main)]">
          
          <!-- PANEL HEADER -->
          <div class="h-10 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 bg-[var(--bg-subtle)]">
            <div class="flex items-center space-x-2 min-w-0">
              <i data-lucide="folder-tree" class="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0"></i>
              <span class="text-xs font-bold text-[var(--text-main)] truncate">Funktionen & Vorlagen</span>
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

        </aside>
      ` : ''}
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
