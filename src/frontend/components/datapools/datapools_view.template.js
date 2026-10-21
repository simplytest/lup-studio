/**
 * datapools_view.template.js
 * Reine Template-Funktionen für das Testdaten-Management (TDM) mit Redis.
 * Strikte Clean-Code-Trennung (User Rule 1): Reines HTML, keine DOM-Zugriffe, keine Event-Listener.
 * 
 * Beachtet strikt User Rule 4 (Styleguide):
 *   - 4-Bereiche-Architektur (Tree links, Data Grid Mitte, Inspector rechts, Log unten)
 *   - Dynamische Splitter (Sidebar-Splitter und Inspector-Splitter)
 *   - Pastel-Header-Farbvererbung via main.css
 *   - Minimalismus & hoher barrierefreier Kontrast
 */

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 1. SIDEBAR-TEMPLATE (Links: Tree View mit Tabellen/Pools)
 */
export function renderDatapoolsSidebarTemplate({
  instances = [],
  pools = [],
  recipes = [],
  selectedPoolId = null,
  selectedInstanceId = null,
  selectedStepId = null,
  searchQuery = '',
  sidebarWidth = 280,
  expandedPoolIds = new Set()
}) {
  const activeInstance = instances.find(i => String(i.id) === String(selectedInstanceId))
    || instances.find(i => i.is_default)
    || instances[0];

  const filteredPools = pools.filter(p => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    const matchName = (p.name || '').toLowerCase().includes(q);
    const matchScript = (p.target_script_name || '').toLowerCase().includes(q);
    const matchCol = (p.columns || []).some(c => (c.column_name || '').toLowerCase().includes(q));
    return matchName || matchScript || matchCol;
  });

  return `
    <div id="datapools-sidebar-root" class="h-full flex flex-col bg-[var(--bg-surface)] border-r border-[var(--border-color)] select-none text-[var(--text-main)] relative" style="width: ${sidebarWidth}px; min-width: 240px; max-width: 500px;">
      <!-- Header: Titel & Instanz-Auswahl -->
      <div class="p-3 border-b border-[var(--border-color)] space-y-2 shrink-0">
        <div class="flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="database" class="w-4 h-4 text-emerald-400"></i>
            <span class="text-xs font-bold uppercase tracking-wider text-[var(--text-main)]">Testdaten-Pools</span>
          </div>
          <button id="btn-open-create-instance-modal" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400" title="Neue Redis-Instanz konfigurieren">
            <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i>
          </button>
        </div>

        <!-- Instanz-Dropdown -->
        <div class="flex items-center space-x-1.5">
          <select id="select-active-redis-instance" class="flex-1 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus:border-emerald-500 font-mono">
            ${instances.map(inst => `
              <option value="${escapeHtml(inst.id)}" ${activeInstance && String(activeInstance.id) === String(inst.id) ? 'selected' : ''}>
                ${escapeHtml(inst.name)}${inst.is_default ? ' (Standard)' : ''}
              </option>
            `).join('')}
          </select>
          <span class="w-2.5 h-2.5 rounded-full ${activeInstance && activeInstance.status === 'ONLINE' ? 'bg-emerald-500' : 'bg-rose-500'}" title="${activeInstance ? activeInstance.status : 'OFFLINE'}"></span>
        </div>

        <!-- Suchfeld -->
        <div class="relative pt-1">
          <i data-lucide="search" class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2 top-2.5 pointer-events-none"></i>
          <input 
            id="input-search-datapools" 
            type="text" 
            value="${escapeHtml(searchQuery)}" 
            placeholder="Tabelle oder Spalte suchen..." 
            class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded pl-7 pr-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      <!-- Schlanke, einheitliche Tabellenliste (Unabhängige Testdaten mit Subnodes) -->
      <div class="flex-1 overflow-y-auto p-2 space-y-1 text-xs" id="datapools-tree-container">
        <div class="px-2 py-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          <div class="flex items-center space-x-1">
            <i data-lucide="table" class="w-3 h-3 text-emerald-400"></i>
            <span>Aktive Tabellen</span>
          </div>
          <div class="flex items-center space-x-1.5">
            <span class="px-1.5 py-0.2 rounded-full bg-[var(--bg-elevated)] font-mono text-[9px]">${filteredPools.length}</span>
            <button id="btn-open-create-pool-modal" class="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400 transition-colors" title="Neue Tabelle anlegen">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        ${filteredPools.length === 0 ? `
          <div class="px-3 py-6 text-center text-[11px] text-[var(--text-muted)] italic">
            Keine Tabellen vorhanden.<br/>
            <span class="text-[10px] text-[var(--text-subtle)]">Neue Tabelle per '+' oben anlegen oder im Arbeitsbereich importieren.</span>
          </div>
        ` : filteredPools.map(pool => renderPoolTreeCard(pool, selectedPoolId, selectedStepId, expandedPoolIds.has(String(pool.id)))).join('')}
      </div>

      <!-- Baupläne & Historie (Rebuild Bereich) -->
      <div class="border-t border-[var(--border-color)] bg-[var(--bg-elevated)]/40 p-2 space-y-1.5 text-xs shrink-0 max-h-60 overflow-y-auto" id="datapools-history-container">
        <div class="px-2 py-0.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          <div class="flex items-center space-x-1.5" title="Archivierte Tabellen-Rezepte zum Wiederaufbau (Rebuild) in Redis">
            <i data-lucide="history" class="w-3 h-3 text-amber-400"></i>
            <span>Baupläne & Historie</span>
          </div>
          <div class="flex items-center space-x-1">
            <span class="px-1.5 py-0.2 rounded-full bg-[var(--bg-elevated)] font-mono text-[9px] text-amber-400 font-bold">${recipes.length}</span>
            ${recipes.length > 0 ? `
              <button id="btn-clear-recipe-history" class="p-0.5 rounded hover:bg-rose-500/20 text-[var(--text-muted)] hover:text-rose-400 transition-colors" title="Gesamte Historie endgültig leeren">
                <i data-lucide="trash-2" class="w-3 h-3"></i>
              </button>
            ` : ''}
          </div>
        </div>

        ${recipes.length === 0 ? `
          <div class="px-2 py-2 text-center text-[10px] text-[var(--text-subtle)] italic">
            Keine archivierten Baupläne vorhanden.
          </div>
        ` : recipes.map(r => renderRecipeTreeCard(r, selectedStepId, expandedPoolIds.has(String(r.id)))).join('')}
      </div>

      <!-- Footer: Master- & Prod-Status -->
      <div class="p-2 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] text-[10px] font-mono text-[var(--text-muted)] space-y-1 shrink-0">
        <div class="flex items-center justify-between">
          <span class="flex items-center space-x-1">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            <span>Master (:6382 AOF)</span>
          </span>
          <span class="text-emerald-400 font-semibold">PERSISTENT</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="flex items-center space-x-1">
            <span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
            <span>Prod (:6380 Runtime)</span>
          </span>
          <span class="text-blue-400 font-semibold">FEED AKTIV</span>
        </div>
      </div>

      <!-- Vertikaler Resize-Splitter -->
      <div id="datapools-sidebar-splitter" class="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-emerald-500/50 transition-colors z-10" title="Sidebar-Breite anpassen"></div>
    </div>
  `;
}

function renderPoolTreeCard(pool, selectedPoolId, selectedStepId, isExpanded = false) {
  const isSelected = String(pool.id) === String(selectedPoolId);
  const totalCount = pool.total_records || (pool.columns || []).reduce((acc, c) => acc + (c.total_items || 0), 0);
  const cols = pool.columns || [];
  const meta = pool.metadata_json || {};
  const isSql = meta.source_type === 'sql';
  const steps = meta.recipe_steps || [];

  return `
    <div class="pool-tree-node rounded-md transition-all ${isSelected ? 'bg-emerald-500/5 border border-emerald-500/30' : 'hover:bg-[var(--bg-hover)] border border-transparent'}">
      <!-- Haupt-Knoten der Tabelle -->
      <div 
        class="tree-pool-item px-2 py-1.5 flex items-center justify-between cursor-pointer group"
        data-pool-id="${escapeHtml(pool.id)}"
        title="${escapeHtml(pool.name)}${isSql ? ` (SQL: ${escapeHtml(meta.connection_name || 'DB')})` : ''}"
      >
        <div class="flex items-center space-x-1.5 truncate">
          <button class="btn-toggle-pool-steps p-0.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-emerald-400 shrink-0 transition-transform" data-pool-id="${escapeHtml(pool.id)}" title="Schritte ein-/ausklappen">
            <i data-lucide="${isExpanded ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5"></i>
          </button>
          <i data-lucide="${isSql ? 'database' : 'table'}" class="w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-emerald-400' : (isSql ? 'text-amber-400' : 'text-[var(--text-muted)] group-hover:text-emerald-400')}"></i>
          <div class="truncate">
            <div class="font-medium text-xs truncate ${isSelected ? 'text-emerald-400 font-semibold' : 'text-[var(--text-main)]'}">
              ${escapeHtml(pool.name)}
            </div>
            ${isSql ? `
              <div class="text-[9px] text-amber-400/80 truncate font-mono">SQL: ${escapeHtml(meta.connection_name || 'DB')}</div>
            ` : ''}
          </div>
        </div>
        <div class="flex items-center space-x-1 shrink-0 ml-1">
          <span class="text-[9px] font-mono px-1 py-0.2 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-color)]">${cols.length} Sp.</span>
          <span class="text-[9px] font-mono px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">${totalCount}</span>
          ${steps.length > 0 ? `
            <span class="text-[9px] font-mono px-1 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20" title="${steps.length} Bauplan-Schritte">${steps.length} S.</span>
          ` : ''}
          <button class="btn-tree-rename-pool p-1 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle umbenennen">
            <i data-lucide="edit-2" class="w-3 h-3"></i>
          </button>
          <button class="btn-tree-delete-pool p-1 rounded hover:bg-rose-500/20 text-[var(--text-muted)] hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle löschen (Bauplan bleibt in Historie erhalten)">
            <i data-lucide="trash" class="w-3 h-3"></i>
          </button>
        </div>
      </div>

      <!-- Subnodes: Chronologische Rezeptschritte / Bauplan-Leaves -->
      ${isExpanded ? `
        <div class="tree-subnodes-container pl-5 pr-1.5 pb-1 space-y-0.5 border-l-2 border-emerald-500/30 ml-4 my-0.5">
          ${steps.length === 0 ? `
            <div class="text-[10px] text-[var(--text-subtle)] italic py-0.5">Keine Schritte erfasst</div>
          ` : steps.map((step, idx) => {
            const isStepSelected = String(selectedStepId) === String(step.id);
            const stepIcon = step.type === 'sql_query' ? 'database' : (step.type === 'lua_generator' ? 'zap' : (step.type === 'csv_import' ? 'file-text' : 'edit-3'));
            const stepColor = step.type === 'sql_query' ? 'text-amber-400' : (step.type === 'lua_generator' ? 'text-purple-400' : (step.type === 'csv_import' ? 'text-blue-400' : 'text-emerald-400'));
            return `
              <div 
                class="tree-step-item px-1.5 py-1 rounded flex items-center justify-between group/step cursor-pointer transition-colors ${isStepSelected ? 'bg-emerald-500/15 text-emerald-300 font-semibold' : 'hover:bg-[var(--bg-hover)] text-[var(--text-muted)]'}"
                data-pool-id="${escapeHtml(pool.id)}"
                data-step-id="${escapeHtml(step.id)}"
                data-step-type="${escapeHtml(step.type)}"
                title="Klicken zum Bearbeiten / Inspizieren: ${escapeHtml(step.title || step.type)}"
              >
                <div class="flex items-center space-x-1.5 truncate">
                  <span class="text-[9px] font-mono text-[var(--text-subtle)] shrink-0">${idx + 1}.</span>
                  <i data-lucide="${stepIcon}" class="w-3 h-3 shrink-0 ${stepColor}"></i>
                  <span class="text-[11px] truncate ${isStepSelected ? 'text-emerald-300' : 'text-[var(--text-main)] group-hover/step:text-emerald-400'}">
                    ${escapeHtml(step.title || step.type)}
                  </span>
                </div>
                <div class="flex items-center space-x-0.5 opacity-0 group-hover/step:opacity-100 transition-opacity shrink-0">
                  <button class="btn-run-single-step p-0.5 rounded hover:bg-emerald-500/20 text-emerald-400" data-pool-id="${escapeHtml(pool.id)}" data-step-id="${escapeHtml(step.id)}" title="Diesen Schritt einzeln ausführen">
                    <i data-lucide="play" class="w-2.5 h-2.5"></i>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderRecipeTreeCard(recipe, selectedStepId, isExpanded = true) {
  const meta = recipe.metadata_json || {};
  const steps = meta.recipe_steps || [];
  const cols = recipe.columns || [];

  return `
    <div class="tree-recipe-card rounded border border-amber-500/20 bg-amber-500/5 p-1.5 mb-1.5 text-xs transition-colors hover:border-amber-500/40">
      <div class="flex items-center justify-between">
        <div class="flex items-center space-x-1.5 truncate">
          <button class="btn-toggle-recipe-steps p-0.5 rounded hover:bg-[var(--bg-elevated)] text-amber-400 shrink-0" data-pool-id="${escapeHtml(recipe.id)}" title="Schritte ein-/ausklappen">
            <i data-lucide="${isExpanded ? 'chevron-down' : 'chevron-right'}" class="w-3 h-3"></i>
          </button>
          <i data-lucide="archive" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
          <span class="font-medium text-[11px] text-[var(--text-main)] truncate" title="${escapeHtml(recipe.name)}">${escapeHtml(recipe.name)}</span>
          <span class="text-[9px] font-mono px-1 py-0.2 rounded bg-amber-500/15 text-amber-300 shrink-0 font-bold">${steps.length} Schr.</span>
        </div>
        <div class="flex items-center space-x-1 shrink-0 ml-1">
          <button class="btn-rebuild-pool px-1.5 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 text-[10px] font-medium flex items-center space-x-1 transition-colors" data-pool-id="${escapeHtml(recipe.id)}" title="Tabelle anhand dieses Bauplans in Redis wieder aufbauen">
            <i data-lucide="refresh-cw" class="w-2.5 h-2.5"></i>
            <span>Rebuild</span>
          </button>
          <button class="btn-delete-recipe-permanent p-1 rounded hover:bg-rose-500/20 text-[var(--text-muted)] hover:text-rose-400 transition-colors" data-pool-id="${escapeHtml(recipe.id)}" title="Diesen Bauplan endgültig aus der Datenbank löschen">
            <i data-lucide="trash" class="w-3 h-3"></i>
          </button>
        </div>
      </div>

      <!-- Subnodes: Steps der archivierten Tabelle -->
      ${isExpanded && steps.length > 0 ? `
        <div class="pl-4 pr-1 pt-1 pb-0.5 space-y-0.5 border-l border-amber-500/30 ml-2 mt-1">
          ${steps.map((step, idx) => {
            const stepIcon = step.type === 'sql_query' ? 'database' : (step.type === 'lua_generator' ? 'zap' : (step.type === 'csv_import' ? 'file-text' : 'edit-3'));
            const stepColor = step.type === 'sql_query' ? 'text-amber-400' : (step.type === 'lua_generator' ? 'text-purple-400' : (step.type === 'csv_import' ? 'text-blue-400' : 'text-emerald-400'));
            return `
              <div 
                class="tree-recipe-step flex items-center justify-between px-1.5 py-0.5 rounded hover:bg-[var(--bg-hover)] text-[10px] text-[var(--text-muted)] cursor-pointer group/step"
                data-pool-id="${escapeHtml(recipe.id)}"
                data-step-id="${escapeHtml(step.id)}"
                title="${escapeHtml(step.title || step.type)}"
              >
                <div class="flex items-center space-x-1.5 truncate">
                  <span class="text-[9px] font-mono text-[var(--text-subtle)]">${idx + 1}.</span>
                  <i data-lucide="${stepIcon}" class="w-2.5 h-2.5 shrink-0 ${stepColor}"></i>
                  <span class="truncate group-hover/step:text-[var(--text-main)]">${escapeHtml(step.title || step.type)}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

/**
 * 2. ZENTRALES ARBEITSBEREICH-TEMPLATE (Mitte: Data Grid + Rechts: Inspector)
 */
export function renderDatapoolsMainTemplate({
  pool = null,
  gridData = null, // { columns: [], rows: [], total_rows, page, page_size, total_pages }
  isLoading = false,
  isInspectorOpen = true,
  inspectorWidth = 320,
  activeColumnName = null,
  isEditingName = false,
  luaScripts = []
}) {
  if (!pool) {
    return `
      <div class="h-full flex flex-col items-center justify-center text-center p-8 bg-[var(--bg-main)] text-[var(--text-muted)] select-none">
        <div class="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-4 text-emerald-400">
          <i data-lucide="database" class="w-8 h-8"></i>
        </div>
        <h2 class="text-base font-bold text-[var(--text-main)] mb-1">Kein Testdaten-Pool ausgewählt</h2>
        <p class="text-xs max-w-md text-[var(--text-subtle)] mb-6">
          Wählen Sie links eine Redis-Tabelle aus oder legen Sie einen neuen Testdaten-Pool an. 
          Testdaten werden zeilen- und spaltenbasiert editiert und für Lasttests automatisiert auf die Prod-Instanz repliziert.
        </p>
        <button id="btn-main-create-pool" class="btn px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-medium flex items-center space-x-2">
          <i data-lucide="plus" class="w-4 h-4"></i>
          <span>Neue Tabelle anlegen</span>
        </button>
      </div>
    `;
  }

  const cols = gridData?.columns || pool.columns || [];
  const rows = gridData?.rows || [];
  const totalRows = gridData?.total_rows !== undefined ? gridData.total_rows : (pool.total_records || 0);
  const page = gridData?.page || 1;
  const pageSize = gridData?.page_size || 50;
  const totalPages = gridData?.total_pages || Math.max(1, Math.ceil(totalRows / pageSize));
  const prodItems = pool.prod_items_count || 0;

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] text-[var(--text-main)] overflow-hidden">
      <!-- Oberer Aktions- und Status-Header -->
      <div id="datapools-main-header" class="px-4 py-2.5 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <!-- Metadaten & Status -->
        <div class="flex items-center space-x-3">
          <span class="text-[10px] font-mono uppercase px-2 py-0.5 rounded ${pool.scope === 'shared'
      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
      : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20'
    } font-bold">
            ${escapeHtml(pool.scope)}
          </span>
          <div class="flex items-center space-x-2">
            ${isEditingName ? `
              <div class="flex items-center space-x-1.5">
                <input id="input-inline-pool-name" type="text" value="${escapeHtml(pool.name)}" class="bg-[var(--bg-elevated)] border border-emerald-500 rounded px-2 py-0.5 text-xs font-bold text-[var(--text-main)] font-mono focus:outline-none" />
                <button id="btn-save-inline-pool-name" class="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white" title="Speichern"><i data-lucide="check" class="w-3.5 h-3.5"></i></button>
                <button id="btn-cancel-inline-pool-name" class="p-1 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-rose-400" title="Abbrechen"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
              </div>
            ` : `
              <h1 class="text-sm font-bold text-[var(--text-main)] font-mono">${escapeHtml(pool.name)}</h1>
              <button id="btn-rename-pool-header" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle umbenennen">
                <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
              </button>
            `}
            <span class="text-[11px] text-[var(--text-muted)] font-mono">(${cols.length} Spalten, ${totalRows} Zeilen)</span>
          </div>
          <div class="hidden md:flex items-center space-x-2 text-[11px] text-[var(--text-muted)] font-mono pl-2 border-l border-[var(--border-color)]">
            <span>Master: <strong class="text-emerald-400">${pool.total_records || 0}</strong></span>
            <span>Prod-Laufzeit: <strong class="text-blue-400">${prodItems}</strong></span>
          </div>
        </div>

        <!-- Aktions-Toolbar -->
        <div class="flex items-center space-x-1.5 flex-wrap">
          <!-- 1. Dropdown: Data import -->
          <div class="relative inline-block" id="dropdown-data-import-wrap">
            <button id="btn-data-import-dropdown" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] rounded font-medium flex items-center space-x-1.5 transition-colors shadow-sm" title="Daten in diese Tabelle oder eine neue Tabelle importieren">
              <i data-lucide="download-cloud" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Data import</span>
              <i data-lucide="chevron-down" class="w-3 h-3 text-[var(--text-muted)] ml-0.5"></i>
            </button>
            <div id="menu-data-import" class="hidden absolute left-0 top-full mt-1.5 w-56 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg shadow-2xl py-1.5 z-50 text-xs font-sans">
              <button type="button" class="dropdown-item" id="opt-import-csv" data-pool-id="${escapeHtml(pool.id)}">
                <i data-lucide="file-spreadsheet" class="w-4 h-4 text-emerald-400 shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">CSV</span>
                  <span class="text-[10px] text-[var(--text-muted)]">Komma- / Semikolon-getrennt</span>
                </div>
              </button>
              <button type="button" class="dropdown-item" id="opt-import-tsv" data-pool-id="${escapeHtml(pool.id)}">
                <i data-lucide="table" class="w-4 h-4 text-cyan-400 shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">TSV</span>
                  <span class="text-[10px] text-[var(--text-muted)]">Tabulator-getrennte Spalten</span>
                </div>
              </button>
              <button type="button" class="dropdown-item" id="opt-import-fixed-width" data-pool-id="${escapeHtml(pool.id)}">
                <i data-lucide="align-justify" class="w-4 h-4 text-purple-400 shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">Feste Breite</span>
                  <span class="text-[10px] text-[var(--text-muted)]">Feste Spaltenzeichenbreiten</span>
                </div>
              </button>
              <div class="border-t border-[var(--border-color)] my-1"></div>
              <button type="button" class="dropdown-item" id="opt-import-sql" data-pool-id="${escapeHtml(pool.id)}">
                <i data-lucide="database" class="w-4 h-4 text-amber-400 shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">SQL Query</span>
                  <span class="text-[10px] text-[var(--text-muted)]">SQL Studio & DB Import-Assistent</span>
                </div>
              </button>
              <button type="button" class="dropdown-item" id="opt-import-lua">
                <i data-lucide="file-code" class="w-4 h-4 text-teal-400 shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">Lua</span>
                  <span class="text-[10px] text-[var(--text-muted)]">Skript-Bibliothek & Generatoren</span>
                </div>
              </button>
            </div>
          </div>

          <!-- 2. Zeile testen -->
          <button id="btn-test-logical-row" class="btn px-2.5 py-1 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded font-medium flex items-center space-x-1 shadow-sm transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Simuliert Datenabruf (k6 VU Feed)">
            <i data-lucide="play" class="w-3.5 h-3.5"></i>
            <span>Zeile testen</span>
          </button>

          <!-- 3. Replicate -->
          <button id="btn-replicate-to-prod" class="btn px-2.5 py-1 text-xs bg-indigo-600 hover:bg-indigo-500 text-white rounded font-medium flex items-center space-x-1 shadow-sm transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Kopiert Testdaten vom Master auf die Prod-Instanz als Testvorbereitung">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}"></i>
            <span>Replicate</span>
          </button>

          <!-- 4. CSV Export & Backup -->
          <button id="btn-export-csv" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] rounded font-medium flex items-center space-x-1 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle als CSV herunterladen">
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Export CSV</span>
          </button>

          <button id="btn-export-full-backup" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400 border border-[var(--border-color)] rounded font-medium flex items-center space-x-1 transition-colors" title="Vollständiges TDM Backup aller Tabellen und Instanzen herunterladen">
            <i data-lucide="download-cloud" class="w-3.5 h-3.5 text-emerald-400"></i>
            <span>Backup</span>
          </button>

          <!-- 5. Code Snippets (k6 & JMeter) -->
          <button id="btn-open-k6-snippet-modal" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-emerald-400 border border-emerald-500/30 rounded font-medium flex items-center space-x-1.5 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Generischen k6- & JMeter-Code für diesen Testdaten-Pool anzeigen">
            <i data-lucide="code" class="w-3.5 h-3.5"></i>
            <span>Skript-Code (k6 / JMeter)</span>
          </button>

          <!-- 6. Inspector Toggle -->
          <button id="btn-toggle-inspector" class="p-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400 border border-[var(--border-color)] ${isInspectorOpen ? 'text-emerald-400 border-emerald-500/40' : ''}" title="Rechtes Inspector-Panel ein-/ausblenden">
            <i data-lucide="sidebar" class="w-3.5 h-3.5"></i>
          </button>

          <!-- 7. Pool löschen -->
          <button id="btn-delete-pool" class="p-1.5 text-xs text-[var(--text-muted)] hover:text-rose-400 rounded hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle unwiderruflich löschen">
            <i data-lucide="trash" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- Zentraler Bereich: Grid + Splitter + Inspector -->
      <div class="flex-1 flex overflow-hidden relative">
        <!-- Grid-Container -->
        <div class="flex-1 flex flex-col overflow-hidden bg-[var(--bg-main)]">
          ${cols.length === 0 ? renderEmptyGridState(pool) : renderTableGrid(pool, cols, rows, page, pageSize, totalRows, totalPages, isLoading, activeColumnName)}
        </div>

        <!-- Dynamischer Inspector Splitter (User Rule 4) -->
        ${isInspectorOpen ? `
          <div id="datapools-inspector-splitter" class="w-1.5 h-full cursor-col-resize hover:bg-emerald-500/50 bg-[var(--border-color)] transition-colors shrink-0 z-10" title="Inspector-Breite anpassen"></div>
          <div id="datapools-inspector-container" class="h-full bg-[var(--bg-surface)] border-l border-[var(--border-color)] flex flex-col overflow-hidden shrink-0" style="width: ${inspectorWidth}px; min-width: 250px; max-width: 600px;">
            ${renderDatapoolsInspectorTemplate({ pool, cols, activeColumnName, luaScripts })}
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function renderEmptyGridState(pool) {
  return `
    <div class="h-full flex flex-col items-center justify-center text-center p-8 select-none">
      <div class="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-3 text-emerald-400">
        <i data-lucide="columns" class="w-6 h-6"></i>
      </div>
      <h3 class="text-sm font-bold text-[var(--text-main)] mb-1">Noch keine Spalten in dieser Tabelle</h3>
      <p class="text-xs text-[var(--text-subtle)] max-w-sm mb-5">
        Fügen Sie manuell Spalten hinzu oder importieren Sie eine CSV- bzw. TSV-Datei. Spalten werden beim Import automatisch erstellt.
      </p>
      <div class="flex items-center space-x-2">
        <button id="btn-empty-add-column" class="btn px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-medium flex items-center space-x-1.5" data-pool-id="${escapeHtml(pool.id)}">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          <span>Spalte hinzufügen</span>
        </button>
        <button id="btn-empty-import-csv" class="btn px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-medium flex items-center space-x-1.5" data-pool-id="${escapeHtml(pool.id)}">
          <i data-lucide="upload" class="w-3.5 h-3.5"></i>
          <span>CSV importieren</span>
        </button>
      </div>
    </div>
  `;
}

/**
 * Kompaktes Data Grid mit Spalten-Header, Typ-Badges, Menü und Zeilen-Aktionen
 */
function renderTableGrid(pool, cols, rows, page, pageSize, totalRows, totalPages, isLoading, activeColumnName = null) {
  const startRowIdx = (page - 1) * pageSize;

  return `
    <!-- Tabellen-Container (Scrollable) -->
    <div class="flex-1 overflow-auto bg-[var(--bg-main)]">
      <table class="w-full border-collapse text-xs font-mono select-none" id="tdm-data-grid">
        <!-- Spalten-Header -->
        <thead class="sticky top-0 bg-[var(--bg-elevated)] border-b border-[var(--border-color)] z-10 shadow-sm">
          <tr>
            <!-- Zeilennummer Spalte (rein visuelle Orientierung) -->
            <th class="w-12 px-2 py-2 text-center text-[10px] uppercase font-bold text-[var(--text-muted)] border-r border-[var(--border-color)] bg-[var(--bg-elevated)]">
              #
            </th>

            <!-- Daten-Spalten: Rein spaltenbasiert -->
            ${cols.map(col => {
    let badgeColor = 'bg-rose-500/10 text-rose-400 border-rose-500/30';
    let badgeText = 'U';
    let badgeTitle = 'Unique: Atomar verbrannt per LPOP';

    if (col.data_type === 'reusable') {
      badgeColor = 'bg-purple-500/10 text-purple-400 border-purple-500/30';
      badgeText = 'R';
      badgeTitle = 'Reusable: Mehrfach verwendbar';
    } else if (col.data_type === 'virtual') {
      badgeColor = 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30';
      badgeText = 'V';
      badgeTitle = `Virtuell (${col.generator_type || 'seq'}): Dynamisch generiert`;
    }

    const isVirtual = col.data_type === 'virtual';
    const isSelected = col.column_name === activeColumnName;

    return `
                <th 
                  class="col-header-cell px-3 py-2 text-left border-r border-[var(--border-color)] group min-w-[160px] max-w-[320px] cursor-pointer transition-colors ${isSelected ? 'bg-emerald-500/10 border-b-2 border-b-emerald-400' : 'hover:bg-[var(--bg-hover)]/40'}"
                  data-column-name="${escapeHtml(col.column_name)}"
                  data-pool-id="${escapeHtml(pool.id)}"
                  title="Klicken, um Spalte '${escapeHtml(col.column_name)}' im Inspector auszuwählen"
                >
                  <div class="space-y-1.5">
                    <!-- Spaltentitel & Badges -->
                    <div class="flex items-center justify-between space-x-1.5">
                      <div class="flex items-center space-x-1.5 truncate">
                        <span class="w-4 h-4 flex items-center justify-center rounded font-mono font-bold text-[9px] border ${badgeColor}" title="${escapeHtml(badgeTitle)}">
                          ${badgeText}
                        </span>
                        <span class="font-bold text-xs ${isSelected ? 'text-emerald-400 underline decoration-emerald-500/40 underline-offset-2' : 'text-[var(--text-main)]'} truncate" title="${escapeHtml(col.column_name)}">
                          ${escapeHtml(col.column_name)}
                        </span>
                        ${isSelected ? '<span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" title="Aktive Spalte im Inspector"></span>' : ''}
                      </div>

                      <span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)] font-normal shrink-0">
                        ${isVirtual ? 'Dynamisch' : `${col.total_items} W.`}
                      </span>
                    </div>

                    <!-- Spalten-Toolbar: Werte oben einfügen / Spaltenoperationen -->
                    <div class="flex items-center justify-between pt-1 border-t border-[var(--border-color)]/50">
                      <!-- Spalten-Level Werte-Einfügen oben -->
                      ${!isVirtual ? `
                        <button 
                          class="btn-col-add-top text-[10px] text-emerald-400 hover:text-emerald-300 font-medium flex items-center space-x-0.5 px-1 py-0.5 rounded hover:bg-emerald-500/10 transition-colors"
                          data-pool-id="${escapeHtml(pool.id)}" 
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Neuen Wert ganz oben in dieser Spalte einfügen (LPUSH - verschiebt nach unten)"
                        >
                          <i data-lucide="plus" class="w-3 h-3"></i>
                          <span>Oben</span>
                        </button>
                      ` : `
                        <span class="text-[9px] text-cyan-400 font-mono">⚡ Generator</span>
                      `}

                      <!-- Spalten-Struktur Aktionen -->
                      <div class="opacity-0 group-hover:opacity-100 flex items-center space-x-0.5 shrink-0 transition-opacity">
                        <button 
                          class="btn-col-insert-left p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400" 
                          data-pool-id="${escapeHtml(pool.id)}" 
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Spalte links einfügen"
                        >
                          <i data-lucide="arrow-left-to-line" class="w-3 h-3"></i>
                        </button>
                        <button 
                          class="btn-col-insert-right p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400" 
                          data-pool-id="${escapeHtml(pool.id)}" 
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Spalte rechts einfügen"
                        >
                          <i data-lucide="arrow-right-to-line" class="w-3 h-3"></i>
                        </button>
                        <button 
                          class="btn-col-rename p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-blue-400" 
                          data-pool-id="${escapeHtml(pool.id)}" 
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Spalte umbenennen"
                        >
                          <i data-lucide="edit-2" class="w-3 h-3"></i>
                        </button>
                        <button 
                          class="btn-col-delete p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-rose-400" 
                          data-pool-id="${escapeHtml(pool.id)}" 
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Spalte löschen"
                        >
                          <i data-lucide="x" class="w-3 h-3"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                </th>
              `;
  }).join('')}
          </tr>
        </thead>

        <!-- Tabellen-Zeilen -->
        <tbody class="divide-y divide-[var(--border-color)]">
          ${rows.length === 0 ? `
            <tr>
              <td class="px-2 py-2 text-center text-[10px] font-mono text-[var(--text-subtle)] border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20 select-none">
                1
              </td>
              ${cols.map(col => {
                const isVirtual = col.data_type === 'virtual';
                if (isVirtual) {
                  return `
                    <td class="px-3 py-1.5 border-r border-[var(--border-color)] text-[var(--text-subtle)] text-[10px] select-none bg-cyan-500/5 max-w-[320px] italic">
                      <span class="opacity-60">⚡ Virtuell (Redis Lua)</span>
                    </td>
                  `;
                }
                return `
                  <td class="px-2 py-1.5 border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20">
                    <button 
                      class="btn-cell-append w-full py-1 px-2 rounded border border-dashed border-emerald-500/40 hover:border-emerald-500 hover:bg-emerald-500/10 text-emerald-400 text-[10px] font-medium flex items-center justify-center space-x-1 transition-colors cursor-pointer"
                      data-pool-id="${escapeHtml(pool.id)}"
                      data-column-name="${escapeHtml(col.column_name)}"
                      title="Wert an '${escapeHtml(col.column_name)}' anhängen (RPUSH)"
                    >
                      <i data-lucide="plus" class="w-3 h-3"></i>
                      <span>Wert anhängen</span>
                    </button>
                  </td>
                `;
              }).join('')}
            </tr>
          ` : `
            ${rows.map((row, rowIdx) => {
              const actualIndex = startRowIdx + rowIdx;
              const rowNumber = actualIndex + 1;

              return `
                <tr class="hover:bg-[var(--bg-hover)]/40 transition-colors">
                  <!-- Zeilennummer (rein visuelle Orientierung) -->
                  <td class="px-2 py-1.5 text-center text-[10px] font-mono text-[var(--text-subtle)] border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20 select-none">
                    ${rowNumber}
                  </td>

                  <!-- Spaltenwerte: Rein spaltenbasiert! -->
                  ${cols.map(col => {
                    const val = row[col.column_name];
                    const isVirtual = col.data_type === 'virtual';
                    const hasValue = !isVirtual && actualIndex < (col.total_items || 0);
                    const isFirstEmptySlot = !isVirtual && actualIndex === (col.total_items || 0);

                    if (isVirtual) {
                      if (actualIndex === 0) {
                        return `
                          <td class="px-3 py-1.5 border-r border-[var(--border-color)] text-cyan-400 bg-cyan-500/5 max-w-[320px]">
                            <div class="flex items-center justify-between space-x-1">
                              <span class="truncate font-mono font-bold text-xs cell-virtual-value" data-column-name="${escapeHtml(col.column_name)}" title="Aktueller Wert (On-the-fly berechnet)">${escapeHtml(col.latest_virtual_value || val || '—')}</span>
                              <button 
                                class="btn-get-next-virtual-value text-[9px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-400 border border-cyan-500/30 shrink-0 font-bold flex items-center space-x-1 transition-colors"
                                data-pool-id="${escapeHtml(pool.id)}"
                                data-column-name="${escapeHtml(col.column_name)}"
                                title="Lua-Skript in Redis ausführen und nächsten Wert ziehen"
                              >
                                <i data-lucide="zap" class="w-2.5 h-2.5"></i>
                                <span>Get Next Value</span>
                              </button>
                            </div>
                          </td>
                        `;
                      } else {
                        return `
                          <td class="px-3 py-1.5 border-r border-[var(--border-color)] text-[var(--text-subtle)] text-[10px] select-none bg-cyan-500/5 max-w-[320px] italic">
                            <span class="opacity-60">⚡ Virtuell (Redis Lua)</span>
                          </td>
                        `;
                      }
                    }

                    if (hasValue) {
                      return `
                        <td 
                          class="px-3 py-1.5 border-r border-[var(--border-color)] group tdm-cell cursor-pointer text-[var(--text-main)] max-w-[320px] hover:bg-emerald-500/5 transition-colors"
                          data-pool-id="${escapeHtml(pool.id)}"
                          data-column-name="${escapeHtml(col.column_name)}"
                          data-row-index="${actualIndex}"
                          title="${escapeHtml(val)} (Doppelklick zum Bearbeiten)"
                        >
                          <div class="flex items-center justify-between space-x-1">
                            <span class="truncate cell-value-text font-mono">${escapeHtml(val)}</span>
                            
                            <!-- Spalten-spezifische Zellaktionen -->
                            <div class="opacity-0 group-hover:opacity-100 flex items-center space-x-0.5 shrink-0 transition-opacity bg-[var(--bg-elevated)]/90 px-1 py-0.5 rounded border border-[var(--border-color)] shadow-sm">
                              <!-- Darüber in dieser Spalte einfügen -->
                              <button 
                                class="btn-cell-insert-above p-0.5 text-[var(--text-muted)] hover:text-emerald-400" 
                                data-pool-id="${escapeHtml(pool.id)}" 
                                data-column-name="${escapeHtml(col.column_name)}"
                                data-row-index="${actualIndex}"
                                title="Neuen Wert in DIESER Spalte darüber einfügen (Verschiebt nachfolgende Werte dieser Spalte nach unten)"
                              >
                                <i data-lucide="arrow-up-to-line" class="w-3 h-3"></i>
                              </button>

                              <!-- Darunter in dieser Spalte einfügen -->
                              <button 
                                class="btn-cell-insert-below p-0.5 text-[var(--text-muted)] hover:text-emerald-400" 
                                data-pool-id="${escapeHtml(pool.id)}" 
                                data-column-name="${escapeHtml(col.column_name)}"
                                data-row-index="${actualIndex + 1}"
                                title="Neuen Wert in DIESER Spalte darunter einfügen"
                              >
                                <i data-lucide="arrow-down-to-line" class="w-3 h-3"></i>
                              </button>

                              <!-- Editieren -->
                              <button 
                                class="btn-cell-edit p-0.5 text-[var(--text-muted)] hover:text-blue-400" 
                                title="Wert in dieser Spalte bearbeiten"
                              >
                                <i data-lucide="edit-3" class="w-3 h-3"></i>
                              </button>

                              <!-- Löschen in dieser Spalte -->
                              <button 
                                class="btn-cell-delete p-0.5 text-[var(--text-muted)] hover:text-rose-400" 
                                data-pool-id="${escapeHtml(pool.id)}" 
                                data-column-name="${escapeHtml(col.column_name)}"
                                data-row-index="${actualIndex}"
                                title="Wert aus DIESER Spalte löschen (Unterliegende Werte dieser Spalte rücken nach oben)"
                              >
                                <i data-lucide="trash-2" class="w-3 h-3"></i>
                              </button>
                            </div>
                          </div>
                        </td>
                      `;
                    }

                    if (isFirstEmptySlot) {
                      return `
                        <td class="px-2 py-1.5 border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20">
                          <button 
                            class="btn-cell-append w-full py-1 px-2 rounded border border-dashed border-emerald-500/40 hover:border-emerald-500 hover:bg-emerald-500/10 text-emerald-400 text-[10px] font-medium flex items-center justify-center space-x-1 transition-colors cursor-pointer"
                            data-pool-id="${escapeHtml(pool.id)}"
                            data-column-name="${escapeHtml(col.column_name)}"
                            title="Wert an '${escapeHtml(col.column_name)}' anhängen (RPUSH)"
                          >
                            <i data-lucide="plus" class="w-3 h-3"></i>
                            <span>Wert anhängen</span>
                          </button>
                        </td>
                      `;
                    }

                    // actualIndex > col.total_items
                    return `
                      <td class="px-3 py-1.5 border-r border-[var(--border-color)] text-center text-[var(--text-subtle)] text-[10px] select-none bg-[var(--bg-surface)]/10">
                        —
                      </td>
                    `;
                  }).join('')}
                </tr>
              `;
            }).join('')}

            ${(page === totalPages && cols.some(c => c.data_type !== 'virtual' && (c.total_items || 0) === (startRowIdx + rows.length))) ? `
              <tr class="bg-[var(--bg-surface)]/10">
                <td class="px-2 py-1.5 text-center text-[10px] font-mono text-emerald-400/80 border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20 select-none">
                  +
                </td>
                ${cols.map(col => {
                  const isVirtual = col.data_type === 'virtual';
                  const needsAppend = !isVirtual && (col.total_items || 0) === (startRowIdx + rows.length);
                  if (needsAppend) {
                    return `
                      <td class="px-2 py-1.5 border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20">
                        <button 
                          class="btn-cell-append w-full py-1 px-2 rounded border border-dashed border-emerald-500/40 hover:border-emerald-500 hover:bg-emerald-500/10 text-emerald-400 text-[10px] font-medium flex items-center justify-center space-x-1 transition-colors cursor-pointer"
                          data-pool-id="${escapeHtml(pool.id)}"
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Wert an '${escapeHtml(col.column_name)}' anhängen (RPUSH)"
                        >
                          <i data-lucide="plus" class="w-3 h-3"></i>
                          <span>Wert anhängen</span>
                        </button>
                      </td>
                    `;
                  }
                  return `
                    <td class="px-3 py-1.5 border-r border-[var(--border-color)] text-center text-[var(--text-subtle)] text-[10px] select-none bg-[var(--bg-surface)]/5">
                      —
                    </td>
                  `;
                }).join('')}
              </tr>
            ` : ''}
          `}
        </tbody>
      </table>
    </div>

    <!-- Paginierungs-Leiste Unten -->
    <div class="px-4 py-2 border-t border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between text-xs text-[var(--text-muted)] font-mono shrink-0 select-none">
      <div class="flex items-center space-x-3">
        <span>Zeige <strong class="text-[var(--text-main)]">${totalRows === 0 ? 0 : startRowIdx + 1}-${Math.min(startRowIdx + pageSize, totalRows)}</strong> von <strong class="text-emerald-400">${totalRows}</strong> Zeilen</span>
        <div class="flex items-center space-x-1 pl-3 border-l border-[var(--border-color)]">
          <span>Pro Seite:</span>
          <select id="select-grid-page-size" class="bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-0.5 text-xs text-[var(--text-main)] font-mono">
            <option value="50" ${pageSize === 50 ? 'selected' : ''}>50</option>
            <option value="100" ${pageSize === 100 ? 'selected' : ''}>100</option>
            <option value="200" ${pageSize === 200 ? 'selected' : ''}>200</option>
          </select>
        </div>
      </div>

      <!-- Navigation & Seitensprung -->
      <div class="flex items-center space-x-1.5">
        <button id="btn-grid-first-page" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-30 disabled:pointer-events-none" ${page <= 1 ? 'disabled' : ''} title="Erste Seite">
          <i data-lucide="chevrons-left" class="w-3.5 h-3.5"></i>
        </button>
        <button id="btn-grid-prev-page" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-30 disabled:pointer-events-none" ${page <= 1 ? 'disabled' : ''} title="Vorherige Seite">
          <i data-lucide="chevron-left" class="w-3.5 h-3.5"></i>
        </button>

        <span class="px-2">Seite <strong class="text-[var(--text-main)]">${page}</strong> von <strong>${totalPages}</strong></span>

        <button id="btn-grid-next-page" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-30 disabled:pointer-events-none" ${page >= totalPages ? 'disabled' : ''} title="Nächste Seite">
          <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
        </button>
        <button id="btn-grid-last-page" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] disabled:opacity-30 disabled:pointer-events-none" ${page >= totalPages ? 'disabled' : ''} title="Letzte Seite">
          <i data-lucide="chevrons-right" class="w-3.5 h-3.5"></i>
        </button>

        <div class="flex items-center space-x-1 pl-2 border-l border-[var(--border-color)]">
          <input id="input-grid-jump-page" type="number" min="1" max="${totalPages}" placeholder="${page}" class="w-12 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-1.5 py-0.5 text-xs text-center text-[var(--text-main)] font-mono" />
          <button id="btn-grid-jump" class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] text-[10px] font-bold">GO</button>
        </div>
      </div>
    </div>
  `;
}

/**
 * 3. RECHTES INSPECTOR-TEMPLATE (User Rule 4: Hilfsfunktionen, Details & Konfiguration)
 */
export function renderDatapoolsInspectorTemplate({ pool, cols = [], activeColumnName = null, luaScripts = [] }) {
  const activeCol = cols.find(c => c.column_name === activeColumnName) || cols[0] || null;

  return `
    <div class="h-full flex flex-col text-xs text-[var(--text-main)] select-none">
      <!-- Inspector Header -->
      <div class="p-3 border-b border-[var(--border-color)] bg-[var(--bg-elevated)]/60 flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-1.5">
          <i data-lucide="sliders" class="w-4 h-4 text-emerald-400"></i>
          <span class="font-bold uppercase tracking-wider text-[11px] text-[var(--text-main)]">Spalten-Inspector</span>
        </div>
        <button id="btn-close-inspector" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Inspector schließen">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <!-- Inspector Body (Scrollable) -->
      <div class="flex-1 overflow-y-auto p-3 space-y-4">
        
        <!-- 1. METADATEN DER AKTIVEN SPALTE (Oben platziert für sofortige Einsicht) -->
        ${activeCol ? `
          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3 shadow-sm">
            <div class="flex items-center justify-between">
              <span class="font-bold text-[10px] uppercase tracking-wider text-[var(--text-muted)] flex items-center space-x-1">
                <i data-lucide="info" class="w-3 h-3 text-emerald-400"></i>
                <span>Spalten-Metadaten</span>
              </span>
              <span class="text-[9px] font-mono px-1.5 py-0.5 rounded border font-bold ${activeCol.data_type === 'unique' ? 'bg-rose-500/10 text-rose-400 border-rose-500/30' :
        activeCol.data_type === 'virtual' ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30' :
          'bg-purple-500/10 text-purple-400 border-purple-500/30'
      }">
                ${escapeHtml(activeCol.data_type.toUpperCase())}
              </span>
            </div>

            <!-- Name & Indikator mit Schnell-Aktionen (Inline-Edit / Umbenennen / Löschen) -->
            <div class="flex items-center justify-between gap-1.5">
              <div class="flex items-center space-x-2 min-w-0">
                <span class="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
                <div class="font-mono text-sm font-bold text-[var(--text-main)] truncate" title="${escapeHtml(activeCol.column_name)}">
                  ${escapeHtml(activeCol.column_name)}
                </div>
              </div>
              <div class="flex items-center space-x-1 shrink-0">
                <button 
                  class="btn-col-rename p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400 transition-colors cursor-pointer" 
                  data-pool-id="${escapeHtml(pool.id)}" 
                  data-column-name="${escapeHtml(activeCol.column_name)}"
                  title="Spalte umbenennen"
                >
                  <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                </button>
                <button 
                  class="btn-col-delete p-1 rounded hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-400 transition-colors cursor-pointer" 
                  data-pool-id="${escapeHtml(pool.id)}" 
                  data-column-name="${escapeHtml(activeCol.column_name)}"
                  title="Spalte löschen"
                >
                  <i data-lucide="trash" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>

            <!-- Metadaten Grid -->
            <div class="space-y-2 text-[11px] font-mono">
              <div class="p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]/60 space-y-1">
                <div class="flex justify-between text-[10px] text-[var(--text-muted)]">
                  <span>VERWENDUNG / MODUS</span>
                </div>
                <div class="text-[var(--text-main)] font-sans font-medium text-xs">
                  ${activeCol.data_type === 'unique' ? 'Einweg-Pool (atomarer Verbrauch per LPOP / RPOP)' :
        activeCol.data_type === 'virtual' ? `Virtuell / Dynamisch (${activeCol.generator_type || 'seq'})` :
          'Wiederverwendbar (Standard String, List FIFO)'}
                </div>
              </div>

              <div class="p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]/60 flex items-center justify-between">
                <span class="text-[10px] text-[var(--text-muted)] uppercase">Einträge Master:</span>
                <strong class="text-emerald-400 text-xs font-mono">
                  ${activeCol.data_type === 'virtual' ? 'Dynamisch (on-the-fly)' : `${activeCol.total_items} Werte`}
                </strong>
              </div>

              <!-- Redis Keys -->
              <div class="p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]/60 space-y-2">
                <div>
                  <div class="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                    <span>REDIS MASTER KEY</span>
                    <button type="button" class="btn-copy-text text-[9px] text-emerald-400 hover:text-emerald-300 flex items-center space-x-0.5 cursor-pointer" data-copy="pool:${pool.name}:col:${activeCol.column_name}:${activeCol.data_type}" title="Key in Zwischenablage kopieren">
                      <i data-lucide="copy" class="w-2.5 h-2.5"></i>
                      <span>Kopieren</span>
                    </button>
                  </div>
                  <div class="text-[10px] text-[var(--text-main)] font-mono break-all bg-[var(--bg-elevated)] p-1 rounded mt-0.5 select-all">
                    pool:${escapeHtml(pool.name)}:col:${escapeHtml(activeCol.column_name)}:${escapeHtml(activeCol.data_type)}
                  </div>
                </div>

                <div>
                  <div class="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                    <span>REDIS PROD KEY (Laufzeit)</span>
                    <button type="button" class="btn-copy-text text-[9px] text-emerald-400 hover:text-emerald-300 flex items-center space-x-0.5 cursor-pointer" data-copy="prod:pool:${pool.name}:col:${activeCol.column_name}:${activeCol.data_type}" title="Key in Zwischenablage kopieren">
                      <i data-lucide="copy" class="w-2.5 h-2.5"></i>
                      <span>Kopieren</span>
                    </button>
                  </div>
                  <div class="text-[10px] text-[var(--text-muted)] font-mono break-all bg-[var(--bg-elevated)] p-1 rounded mt-0.5 select-all">
                    prod:pool:${escapeHtml(pool.name)}:col:${escapeHtml(activeCol.column_name)}:${escapeHtml(activeCol.data_type)}
                  </div>
                </div>
              </div>

              <!-- Virtuelle Spalten-Konfiguration & Lua Workbench Link -->
              ${activeCol.data_type === 'virtual' ? `
                <div class="p-2.5 rounded bg-cyan-500/5 border border-cyan-500/20 space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold text-cyan-400 uppercase tracking-wider flex items-center space-x-1">
                      <i data-lucide="code" class="w-3 h-3"></i>
                      <span>Virtuelle Konfiguration</span>
                    </span>
                    <span class="text-[9px] font-mono text-cyan-300 bg-cyan-500/20 px-1.5 py-0.5 rounded">
                      ${escapeHtml(activeCol.generator_type || 'seq')}
                    </span>
                  </div>

                  <div class="text-[11px] text-[var(--text-muted)] font-mono space-y-1">
                    ${activeCol.generator_type === 'seq' ? `
                      <div class="flex justify-between"><span>Startwert:</span> <strong class="text-[var(--text-main)]">${activeCol.generator_config_json?.start ?? 1}</strong></div>
                      <div class="flex justify-between"><span>Schrittweite:</span> <strong class="text-[var(--text-main)]">${activeCol.generator_config_json?.step ?? 1}</strong></div>
                      ${activeCol.generator_config_json?.prefix ? `<div class="flex justify-between"><span>Präfix:</span> <strong class="text-[var(--text-main)]">${escapeHtml(activeCol.generator_config_json.prefix)}</strong></div>` : ''}
                    ` : activeCol.generator_type === 'rnd_int' ? `
                      <div class="flex justify-between"><span>Min:</span> <strong class="text-[var(--text-main)]">${activeCol.generator_config_json?.min ?? 1}</strong></div>
                      <div class="flex justify-between"><span>Max:</span> <strong class="text-[var(--text-main)]">${activeCol.generator_config_json?.max ?? 99999}</strong></div>
                    ` : activeCol.generator_type === 'rnd_string' ? `
                      <div class="flex justify-between"><span>Charset:</span> <strong class="text-[var(--text-main)]">${activeCol.generator_config_json?.charset || 'alphanumeric'}</strong></div>
                      <div class="flex justify-between"><span>Länge:</span> <strong class="text-[var(--text-main)]">${activeCol.generator_config_json?.length || 8}</strong></div>
                    ` : activeCol.generator_type === 'date_time' ? `
                      <div class="flex justify-between"><span>Format:</span> <strong class="text-[var(--text-main)]">${escapeHtml(activeCol.generator_config_json?.format || 'Standard')}</strong></div>
                    ` : `
                      <div class="truncate text-[10px] text-[var(--text-muted)]">Benutzerdefiniertes Lua-Skript</div>
                    `}
                  </div>

                  <button 
                    type="button" 
                    id="btn-inspector-edit-lua" 
                    data-column-name="${escapeHtml(activeCol.column_name)}"
                    class="w-full mt-1.5 px-2.5 py-1.5 rounded bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/30 font-medium text-xs flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    <i data-lucide="play-circle" class="w-3.5 h-3.5"></i>
                    <span>Im Lua Studio bearbeiten & testen</span>
                  </button>
                </div>
              ` : ''}
            </div>

          </div>
        ` : ''}

        <!-- 2. SPALTENÜBERSICHT IM POOL (Mit Klick-Auswahl) -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2">
          <div class="flex items-center justify-between">
            <span class="font-bold text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Spalten im Pool (${cols.length})</span>
            <span class="text-[9px] text-[var(--text-muted)]">Klicken zum Auswählen</span>
          </div>
          <div class="space-y-1">
            ${cols.map(c => {
            const isSel = c.column_name === (activeCol?.column_name || activeColumnName);
            let bTxt = 'R';
            let bCls = 'bg-purple-500/10 text-purple-400 border-purple-500/30';
            if (c.data_type === 'unique') {
              bTxt = 'U';
              bCls = 'bg-rose-500/10 text-rose-400 border-rose-500/30';
            } else if (c.data_type === 'virtual') {
              bTxt = 'V';
              bCls = 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30';
            }
            return `
                <div 
                  class="btn-inspector-select-col px-2.5 py-1.5 rounded border flex items-center justify-between font-mono text-[11px] cursor-pointer transition-all ${isSel ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 font-bold shadow-sm' : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border-[var(--border-color)]/60 text-[var(--text-main)]'}"
                  data-column-name="${escapeHtml(c.column_name)}"
                  title="Spalte '${escapeHtml(c.column_name)}' auswählen"
                >
                  <div class="flex items-center space-x-1.5 truncate">
                    <span class="w-3.5 h-3.5 flex items-center justify-center rounded text-[8px] font-bold border ${bCls}">
                      ${bTxt}
                    </span>
                    <span class="truncate">${escapeHtml(c.column_name)}</span>
                  </div>
                  <span class="text-[9px] ${isSel ? 'text-emerald-400' : 'text-[var(--text-muted)]'} shrink-0 ml-1.5">
                    ${c.data_type === 'virtual' ? 'Dynamisch' : `${c.total_items} W.`}
                  </span>
                </div>
              `;
          }).join('')}
          </div>
        </div>

        <!-- 3. NEUE SPALTE HINZUFÜGEN (Sauber unten platziert) -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3">
          <div class="flex items-center justify-between">
            <span class="font-bold text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Neue Spalte anlegen</span>
            <i data-lucide="plus-circle" class="w-3.5 h-3.5 text-emerald-400"></i>
          </div>

          <form id="form-inspector-add-column" class="space-y-2.5">
            <div>
              <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Spaltenname</label>
              <input 
                name="column_name" 
                type="text" 
                required 
                placeholder="z. B. account_id, token, zipcode" 
                class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Typ & Verwendung</label>
              <select id="inspector-select-col-type" name="data_type" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-emerald-500">
                <option value="reusable" selected>Reusable (Standard String / Wiederverwendbar)</option>
                <option value="unique">Unique (Standard String / Einweg atomar verbrannt)</option>
                <option value="virtual">Virtuell (On-the-fly Generator)</option>
              </select>
            </div>

            <!-- Virtuelle Optionen -->
            <div id="inspector-virtual-box" class="p-2.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2 hidden">
              <div>
                <label class="block text-[9px] uppercase font-bold text-[var(--text-muted)] mb-0.5">Generator</label>
                <select id="inspector-select-generator" name="generator_type" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)]">
                  <option value="seq">seq (Sequenz / Inkrement)</option>
                  <option value="rnd_int">rnd_int (Zufallszahl)</option>
                  <option value="rnd_string">rnd_string (Zufallszeichen)</option>
                  <option value="date_time">date_time (Timestamp / Datum)</option>
                  <option value="lua_lib">lua_lib (Lua-Skript-Bibliothek)</option>
                </select>
              </div>

              <!-- seq params -->
              <div id="inspector-gen-seq" class="grid grid-cols-3 gap-1.5">
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">Start</label>
                  <input name="gen_seq_start" type="number" value="1000" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs font-mono" />
                </div>
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">Schritt</label>
                  <input name="gen_seq_step" type="number" value="1" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs font-mono" />
                </div>
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">Präfix</label>
                  <input name="gen_seq_prefix" type="text" placeholder="TX_" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs font-mono" />
                </div>
              </div>

              <!-- rnd_int params -->
              <div id="inspector-gen-rnd_int" class="grid grid-cols-2 gap-2 hidden">
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">Min</label>
                  <input name="gen_rnd_min" type="number" value="1" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono" />
                </div>
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">Max</label>
                  <input name="gen_rnd_max" type="number" value="99999" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono" />
                </div>
              </div>

              <!-- rnd_string params -->
              <div id="inspector-gen-rnd_string" class="grid grid-cols-2 gap-2 hidden">
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">Charset</label>
                  <select name="gen_str_charset" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs">
                    <option value="alphanumeric">Alphanumerisch</option>
                    <option value="alpha">Buchstaben</option>
                    <option value="numeric">Ziffern</option>
                    <option value="uuid">UUID v4</option>
                  </select>
                </div>
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">Länge</label>
                  <input name="gen_str_length" type="number" value="8" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono" />
                </div>
              </div>

              <!-- date_time params -->
              <div id="inspector-gen-date_time" class="grid grid-cols-2 gap-2 hidden">
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">Format</label>
                  <select name="gen_date_format" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-1.5 py-1 text-xs font-mono">
                    <option value="%Y-%m-%d %H:%M:%S">Standard</option>
                    <option value="iso">ISO-8601</option>
                    <option value="timestamp">Unix Ts</option>
                  </select>
                </div>
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">Offset (Tage)</label>
                  <input name="gen_date_offset" type="number" value="0" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono" />
                </div>
              </div>

              <!-- lua_lib params -->
              <div id="inspector-gen-lua_lib" class="space-y-2 hidden">
                <div>
                  <div class="flex items-center justify-between mb-0.5">
                    <label class="block text-[8px] uppercase text-[var(--text-muted)] font-bold">Lua-Funktion</label>
                    <button type="button" id="btn-inspector-open-lua-library" class="text-[9px] text-cyan-400 hover:underline flex items-center space-x-0.5 cursor-pointer">
                      <i data-lucide="external-link" class="w-2.5 h-2.5"></i>
                      <span>Bibliothek öffnen</span>
                    </button>
                  </div>
                  <select name="gen_lua_script_name" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono">
                    ${luaScripts.map(s => `
                      <option value="${escapeHtml(s.name)}">${escapeHtml(s.display_name)} (${escapeHtml(s.name)})</option>
                    `).join('')}
                    ${luaScripts.length === 0 ? '<option value="atomic_counter">Atomarer Zähler (atomic_counter)</option>' : ''}
                  </select>
                </div>
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">KEYS (optional, z. B. {pool}:{col}:seq)</label>
                  <input name="gen_lua_keys" type="text" placeholder="{pool}:{col}:seq" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono" />
                </div>
                <div>
                  <label class="block text-[8px] uppercase text-[var(--text-muted)]">ARGV (optional, z. B. USR-, 1)</label>
                  <input name="gen_lua_argv" type="text" placeholder="PREFIX-, 1" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono" />
                </div>
              </div>
            </div>

            <button type="submit" class="w-full btn px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium shadow-sm flex items-center justify-center space-x-1.5 transition-colors cursor-pointer">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Spalte hinzufügen</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  `;
}

/**
 * 4. MODAL: CSV / TSV IMPORT (Append vs. Drop, Neue Tabelle Option, Header-Erkennung)
 */
export function renderImportCsvModalTemplate({ pool = null, pools = [], prefillTableName = '', initialFormat = 'csv' }) {
  const currentPoolName = pool ? pool.name : '';
  const isTsv = initialFormat === 'tsv';
  const isFixed = initialFormat === 'fixed_width';
  const isCsv = !isTsv && !isFixed;

  const titleText = isTsv ? 'TSV Import (Tab-getrennt)' : (isFixed ? 'Feste Breite Import' : 'CSV Import');
  const fileAccept = isTsv ? '.tsv,.txt' : (isFixed ? '.txt,.dat' : '.csv,.txt');
  const placeholderText = isTsv
    ? 'username\tpassword\ttoken\nuser_1\tsecret123\tTOK-9001\nuser_2\tsecret123\tTOK-9002\nuser_3\tsecret123\tTOK-9003'
    : (isFixed
      ? 'ID        NAME                ROLE\n1001      Max Mustermann      Admin\n1002      Erika Musterfrau    User\n1003      Thomas Schmidt      User'
      : 'username,password,token\nuser_1,secret123,TOK-9001\nuser_2,secret123,TOK-9002\nuser_3,secret123,TOK-9003');

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="${isFixed ? 'align-justify' : (isTsv ? 'table' : 'file-spreadsheet')}" class="w-4 h-4 ${isFixed ? 'text-purple-400' : (isTsv ? 'text-cyan-400' : 'text-emerald-400')}"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]" id="import-modal-title">${escapeHtml(titleText)}</h3>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form id="form-import-csv" class="p-5 space-y-4 text-xs">
          <!-- Format-Umschalter: CSV / TSV / Feste Breite -->
          <div class="p-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] flex items-center space-x-1" id="import-format-selector">
            <button type="button" class="btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all ${isCsv ? 'bg-emerald-600 text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-format="csv">CSV</button>
            <button type="button" class="btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all ${isTsv ? 'bg-cyan-600 text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-format="tsv">TSV</button>
            <button type="button" class="btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all ${isFixed ? 'bg-purple-600 text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-format="fixed_width">Feste Breite</button>
            <input type="hidden" name="active_format" id="input-active-format" value="${escapeHtml(initialFormat)}" />
          </div>

          <!-- Ziel-Auswahl: In bestehende Tabelle oder Neue Tabelle -->
          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2">
            <div class="font-bold text-[10px] uppercase text-[var(--text-muted)]">Import-Ziel</div>
            <div class="grid grid-cols-2 gap-3">
              <label class="flex items-center space-x-2 cursor-pointer p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <input type="radio" name="target_choice" value="existing" ${pool ? 'checked' : 'disabled'} class="text-indigo-600 focus:ring-0" />
                <div>
                  <span class="font-semibold text-xs text-[var(--text-main)]">Bestehende Tabelle</span>
                  <p class="text-[10px] text-[var(--text-muted)] truncate">${currentPoolName || 'Keine ausgewählt'}</p>
                </div>
              </label>

              <label class="flex items-center space-x-2 cursor-pointer p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <input type="radio" name="target_choice" value="new" ${!pool ? 'checked' : ''} class="text-indigo-600 focus:ring-0" />
                <div>
                  <span class="font-semibold text-xs text-emerald-400">Neue Tabelle anlegen</span>
                  <p class="text-[10px] text-[var(--text-muted)]">Name aus Dateinamen</p>
                </div>
              </label>
            </div>

            <!-- Feld für neuen Tabellennamen (wird bei Dateiauswahl automatisch ausgefüllt) -->
            <div id="wrapper-new-pool-name" class="${pool ? 'hidden' : ''} pt-2 space-y-2">
              <div>
                <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Neuer Tabellen-Name</label>
                <input 
                  id="input-new-pool-name" 
                  name="new_pool_name" 
                  type="text" 
                  value="${escapeHtml(prefillTableName)}" 
                  placeholder="z. B. customer_logins" 
                  class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-[9px] uppercase font-bold text-[var(--text-muted)] mb-1">Scope</label>
                  <select name="scope" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)]">
                    <option value="shared">Shared</option>
                    <option value="script_scoped">Skript-Spezifisch</option>
                  </select>
                </div>
                <div>
                  <label class="block text-[9px] uppercase font-bold text-[var(--text-muted)] mb-1">Ziel-Skript (optional)</label>
                  <input name="target_script_name" type="text" placeholder="k6_test.js" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono" />
                </div>
              </div>
            </div>
          </div>

          <!-- Feste-Breite-Optionen (nur sichtbar bei Format: fixed_width) -->
          <div id="wrapper-fixed-width" class="${isFixed ? '' : 'hidden'} p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-1.5">
            <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)]">Spaltenbreiten (Zeichenanzahl)</label>
            <input 
              id="input-fixed-widths" 
              name="fixed_widths" 
              type="text" 
              placeholder="z. B. 10, 20, 15 (oder leer für automatische Erkennung)" 
              class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-purple-500"
            />
            <p class="text-[10px] text-[var(--text-muted)]">
              Geben Sie die Breiten der Spalten kommagetrennt ein oder lassen Sie das Feld leer für automatische Erkennung anhand von Mehrfach-Leerzeichen.
            </p>
          </div>

          <!-- Modus: Append vs. Drop & Header Checkbox -->
          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3">
            <div class="grid grid-cols-2 gap-3">
              <label class="flex items-center space-x-2 cursor-pointer p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <input type="radio" name="import_mode" value="append" checked class="text-indigo-600 focus:ring-0" />
                <div>
                  <span class="font-semibold text-xs text-[var(--text-main)]">Anhängen (Append)</span>
                  <p class="text-[10px] text-[var(--text-muted)]">Bestehendes bleibt erhalten.</p>
                </div>
              </label>

              <label class="flex items-center space-x-2 cursor-pointer p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <input type="radio" name="import_mode" value="drop" class="text-indigo-600 focus:ring-0" />
                <div>
                  <span class="font-semibold text-xs text-rose-400">Vorher leeren (Drop)</span>
                  <p class="text-[10px] text-[var(--text-muted)]">Ersetzt alle Werte.</p>
                </div>
              </label>
            </div>

            <!-- User-Vorgabe: Checkbox Spaltennamen in Zeile 1 -->
            <label class="flex items-center space-x-2 cursor-pointer pt-1 text-xs">
              <input type="checkbox" id="checkbox-has-header" name="has_header" checked class="rounded border-[var(--border-color)] text-indigo-600 focus:ring-0" />
              <span class="font-medium text-[var(--text-main)]">Erste Zeile enthält Spaltennamen</span>
            </label>
            <p class="text-[10px] text-[var(--text-subtle)] pl-5">
              Falls deaktiviert, werden die Spalten automatisch mit <code>column_001</code>, <code>column_002</code> benannt.
            </p>
          </div>

          <!-- Datei-Upload oder Textarea -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="font-bold text-[var(--text-muted)] uppercase text-[10px]" id="label-file-picker">Datei wählen oder Text einfügen</label>
              <input type="file" id="input-csv-file-picker" accept="${escapeHtml(fileAccept)}" class="text-[11px] text-[var(--text-muted)]" />
            </div>
            <textarea 
              id="textarea-csv-content" 
              name="csv_content" 
              rows="6" 
              required 
              placeholder="${escapeHtml(placeholderText)}" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded p-2 text-xs font-mono text-[var(--text-main)] focus:outline-none focus:border-indigo-500"
            ></textarea>
            <div class="flex items-center space-x-1.5 text-[10px] text-emerald-400">
              <i data-lucide="check-circle" class="w-3 h-3"></i>
              <span>Automatische Filterung: Leere Werte ("" oder Whitespace) werden strikt herausgefiltert.</span>
            </div>
          </div>

          <div class="pt-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2">
            <button type="button" class="btn-close-modal px-3 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium">Abbrechen</button>
            <button type="submit" class="btn px-4 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-medium shadow-sm">Import starten</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * 5. MODAL: POOL / TABELLE ANLEGEN
 */
export function renderCreatePoolModalTemplate({ instances = [] }) {
  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="table" class="w-4 h-4 text-emerald-400"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]">Neue Redis-Tabelle erstellen</h3>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form id="form-create-datapool" class="p-5 space-y-4 text-xs">
          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Tabellen-Name</label>
            <input 
              name="name" 
              type="text" 
              required 
              placeholder="z. B. customer_accounts oder payment_tokens" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Sichtbarkeit / Scope</label>
            <select name="scope" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-emerald-500">
              <option value="shared">Shared (Global für alle Lasttests verfügbar)</option>
              <option value="script_scoped">Skript-Spezifisch (An bestimmtes Lasttest-Skript gekoppelt)</option>
            </select>
          </div>

          <div id="wrapper-target-script" class="hidden">
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Ziel-Skriptname</label>
            <input 
              name="target_script_name" 
              type="text" 
              placeholder="z. B. k6_checkout.js" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Redis-Instanz</label>
            <select name="instance_id" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-emerald-500">
              ${instances.map(inst => `
                <option value="${escapeHtml(inst.id)}">${escapeHtml(inst.name)}${inst.is_default ? ' (Standard)' : ''}</option>
              `).join('')}
            </select>
          </div>

          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Beschreibung / Notiz</label>
            <textarea 
              name="description" 
              rows="2" 
              placeholder="Optional: Notizen zu Datenformat oder Verwendung..." 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-emerald-500"
            ></textarea>
          </div>

          <div class="pt-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2">
            <button type="button" class="btn-close-modal px-3 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium">Abbrechen</button>
            <button type="submit" class="btn px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium shadow-sm">Tabelle anlegen</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * 6. MODAL: ADJACENT SPALTE EINFÜGEN (Links oder Rechts von bestehender Spalte)
 */
export function renderInsertAdjacentColumnModalTemplate({ poolName, adjacentColumn, direction = 'right' }) {
  const dirLabel = direction === 'left' ? 'links von' : 'rechts von';

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="columns" class="w-4 h-4 text-emerald-400"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]">Spalte ${dirLabel} '${escapeHtml(adjacentColumn)}' einfügen</h3>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form id="form-insert-adjacent-column" class="p-5 space-y-4 text-xs">
          <input type="hidden" name="adjacent_column" value="${escapeHtml(adjacentColumn)}" />
          <input type="hidden" name="direction" value="${escapeHtml(direction)}" />

          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Neuer Spaltenname</label>
            <input 
              name="new_column_name" 
              type="text" 
              required 
              placeholder="z. B. email, token, zip_code" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Typ & Verwendung</label>
            <select name="data_type" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-emerald-500">
              <option value="reusable" selected>Reusable (Standard String / Wiederverwendbar)</option>
              <option value="unique">Unique (Standard String / Einweg atomar verbrannt)</option>
              <option value="virtual">Virtuell (On-the-fly Generator)</option>
            </select>
          </div>

          <div class="pt-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2">
            <button type="button" class="btn-close-modal px-3 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium">Abbrechen</button>
            <button type="submit" class="btn px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium shadow-sm">Spalte einfügen</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * 7. MODAL: SPALTE UMBENENNEN
 */
export function renderRenameColumnModalTemplate({ poolName, currentName }) {
  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="edit-2" class="w-4 h-4 text-blue-400"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]">Spalte umbenennen</h3>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form id="form-rename-column" class="p-5 space-y-4 text-xs">
          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Aktueller Name</label>
            <input type="text" disabled value="${escapeHtml(currentName)}" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-muted)] font-mono" />
          </div>

          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Neuer Name</label>
            <input 
              name="new_column_name" 
              type="text" 
              required 
              value="${escapeHtml(currentName)}" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-blue-500"
            />
          </div>

          <div class="pt-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2">
            <button type="button" class="btn-close-modal px-3 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium">Abbrechen</button>
            <button type="submit" class="btn px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium shadow-sm">Speichern</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * 8. MODAL: LIVE-TEST LOGISCHE ROW (FEED SIMULATION)
 */
export function renderTestLogicalRowModalTemplate({ pool, resultRows = [], exhausted = false, exhaustedColumn = null, isLoading = false }) {
  const cols = pool.columns || [];

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="play" class="w-4 h-4 text-emerald-400"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]">Live-Feed Test: '${escapeHtml(pool.name)}'</h3>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-5 space-y-4 text-xs">
          <p class="text-[var(--text-subtle)]">
            Simuliert den Datenabruf einer Lasttest-VU. Angefragte Spalten werden aus der <strong>Prod-Testdatenbank</strong> bezogen. 
            Unique-Werte werden atomar per LPOP verbraucht!
          </p>

          <!-- Spaltenauswahl & Batch-Size -->
          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3">
            <div class="font-bold text-[10px] uppercase text-[var(--text-muted)]">Abzufragende Spalten wählen</div>
            <div class="flex flex-wrap gap-2" id="test-feed-columns-selection">
              ${cols.map(c => `
                <label class="px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center space-x-1.5 cursor-pointer text-xs font-mono">
                  <input type="checkbox" name="test_col" value="${escapeHtml(c.column_name)}" checked class="text-emerald-500 rounded focus:ring-0" />
                  <span>${escapeHtml(c.column_name)}</span>
                </label>
              `).join('')}
            </div>

            <div class="flex items-center space-x-3 pt-2 border-t border-[var(--border-color)]/60">
              <label class="text-[11px] text-[var(--text-muted)]">Batch-Größe:</label>
              <select id="select-test-batch-count" class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs font-mono">
                <option value="1">1 Row (Single)</option>
                <option value="10" selected>10 Rows (VU Batch-Prefetch)</option>
                <option value="25">25 Rows</option>
              </select>

              <button id="btn-execute-test-feed" class="btn px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center space-x-1.5 shadow-sm">
                <i data-lucide="sparkles" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}"></i>
                <span>Jetzt abrufen</span>
              </button>
            </div>
          </div>

          <!-- Ergebnis-Anzeige -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <span class="font-bold text-[10px] uppercase text-[var(--text-muted)]">Ergebnis (${resultRows.length} Zeilen)</span>
              ${exhausted ? `
                <span class="px-2 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/30 font-bold text-[10px]">
                  ⚠️ POOL ERSCHÖPFT (Spalte: ${escapeHtml(exhaustedColumn)})
                </span>
              ` : ''}
            </div>

            <pre class="w-full h-56 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg p-3 text-xs font-mono text-emerald-400 overflow-y-auto">${resultRows.length > 0
      ? escapeHtml(JSON.stringify(resultRows, null, 2))
      : '// Klicken Sie auf "Jetzt abrufen", um Testdaten live aus Prod zu ziehen.'
    }</pre>
          </div>
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end">
          <button class="btn-close-modal px-4 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] font-medium">Schließen</button>
        </div>
      </div>
    </div>
  `;
}

/**
 * 9. MODAL: GENERISCHER CODE-SNIPPET GENERATOR (k6 & JMeter TdmClient)
 */
export function renderCodeSnippetModalTemplate({ pool, cols = [], activeTab = 'k6' }) {
  const colNames = cols.map(c => c.column_name);
  const jsonCols = JSON.stringify(colNames);
  const jsonColsGroovy = `[${colNames.map(c => `'${c}'`).join(', ')}]`;

  const k6SampleCode = `import http from 'k6/http';
import { check } from 'k6';
import { TdmClient } from './lib/tdm.js';

// 1. In init-Phase: TdmClient verbinden (direkte Redis RESP-Verbindung!)
const tdm = new TdmClient(__ENV.LUP_REDIS_URL || 'redis://localhost:6380');
tdm.connect();

export default function () {
  // 2. Lesender Zugriff: EXAKT die angefragten Spalten werden zurückgeliefert
  // Ein interner Spalten-Puffer holt automatisch im Batch (z.B. 10 Stück) aus Redis nach,
  // sobald für eine Spalte keine Daten mehr vorliegen.
  const record1 = tdm.getRecord('${escapeHtml(pool.name)}', ${jsonCols});
  // record1 enthält genau: { ${colNames[0] || 'col1'}: "...", ${colNames[1] || 'col2'}: "..." }

  // Beispiel-Request:
  const res = http.post('https://api.example.com/checkout', JSON.stringify(record1), {
    headers: { 'Content-Type': 'application/json' }
  });
  check(res, { 'status is 200': (r) => r.status === 200 });

  // 3. Nachfolgender Zugriff mit ANDERER Spaltenauswahl:
  // tdm liefert nur die hier geforderten Spalten zurück.
  // Werte aus noch gefüllten Puffern werden ohne Redis-Call bedient; nicht mehr genutzte Spalten verfallen am Ende.
  const record2 = tdm.getRecord('${escapeHtml(pool.name)}', ['${colNames[0] || 'col1'}']);

  // 4. Schreibender Zugriff (optional: neu erzeugte IDs zurück in Pool schreiben):
  // tdm.writeValue('${escapeHtml(pool.name)}', '${colNames[0] || 'id'}', 'NEW_VAL_99', 'append');
}

export function teardown() {
  // 5. In teardown-Phase: Verbindung sauber schließen
  tdm.disconnect();
}`;

  const jmeterSampleCode = `// ====================================================================
// Apache JMeter JSR223 PreProcessor oder Sampler (Groovy)
// Direkter Testdaten-Zugriff via TdmClient (Redis RESP Protokoll)
// ====================================================================
import luprunner.tdm.TdmClient

// 1. Client holen / verbinden (wird automatisch pro VU-Thread gecacht)
def tdm = TdmClient.getOrCreate(vars)

// 2. Lesender Zugriff: Liefert EXAKT die geforderten Spalten
// Spalten-Puffer holt automatisch im Batch (z. B. 10 Stück) aus Redis nach, sobald leer.
def record = tdm.getRecord("${escapeHtml(pool.name)}", ${jsonColsGroovy})

// 3. Werte direkt in JMeter-Variablen injizieren (\${${colNames[0] || 'spalte'}}, etc.)
// Steht danach in allen nachfolgenden Samplern als Standard-JMeter-Variable bereit:
tdm.injectVars(vars, record)

// 4. Weiterer Zugriff mit Teilmenge von Spalten (z. B. nur eine Spalte):
// def partial = tdm.getRecord("${escapeHtml(pool.name)}", ['${colNames[0] || 'spalte'}'])

// 5. (Optional) Schreibender Zugriff (neu erzeugte IDs zurückschreiben):
// tdm.writeValue("${escapeHtml(pool.name)}", "${colNames[0] || 'id'}", "NEW_ORDER_99", "append")

// 6. In tearDown Thread Group (JSR223 Sampler) sauber schließen:
// TdmClient.closeFrom(vars)`;

  const currentCode = activeTab === 'jmeter' ? jmeterSampleCode : k6SampleCode;

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2.5">
            <div class="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <i data-lucide="code" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="text-sm font-bold text-[var(--text-main)]">Skript-Integration für '${escapeHtml(pool.name)}'</h3>
              <p class="text-[11px] text-[var(--text-subtle)]">Generischer TdmClient für k6 & Apache JMeter</p>
            </div>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Tab-Leiste (k6 vs JMeter) -->
        <div class="flex items-center space-x-2 px-5 pt-3 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] shrink-0">
          <button id="tab-btn-k6" class="tab-snippet-btn px-3 py-1.5 text-xs font-semibold rounded-t-lg transition-colors flex items-center space-x-1.5 border-b-2 ${activeTab === 'k6' ? 'text-emerald-400 border-emerald-400 bg-[var(--bg-surface)]' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] border-transparent'}" data-tab="k6">
            <i data-lucide="zap" class="w-3.5 h-3.5"></i>
            <span>k6 (JavaScript)</span>
          </button>
          <button id="tab-btn-jmeter" class="tab-snippet-btn px-3 py-1.5 text-xs font-semibold rounded-t-lg transition-colors flex items-center space-x-1.5 border-b-2 ${activeTab === 'jmeter' ? 'text-emerald-400 border-emerald-400 bg-[var(--bg-surface)]' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] border-transparent'}" data-tab="jmeter">
            <i data-lucide="cpu" class="w-3.5 h-3.5"></i>
            <span>Apache JMeter (Groovy / JSR223)</span>
          </button>
        </div>

        <div class="p-5 overflow-y-auto space-y-4 text-xs font-mono flex-1">
          <div class="flex items-center justify-between">
            <span class="text-[var(--text-subtle)] text-[11px]">
              ${activeTab === 'jmeter' ? 'Groovy JSR223 Schnipsel (ohne externe JARs, pure RESP-Kommunikation):' : 'k6 ECMAScript Schnipsel (direkte Redis RESP-Verbindung):'}
            </span>
            <button id="btn-copy-code-snippet" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center space-x-1 transition-colors text-[11px]">
              <i data-lucide="copy" class="w-3 h-3"></i>
              <span>Code kopieren</span>
            </button>
          </div>

          <pre id="pre-snippet-code" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg p-3.5 text-xs text-emerald-400 overflow-x-auto select-all font-mono leading-relaxed max-h-[340px]">${escapeHtml(currentCode)}</pre>

          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-1.5 text-[11px] text-[var(--text-muted)] font-sans">
            <div class="flex items-center space-x-1.5 text-emerald-400 font-bold">
              <i data-lucide="check-circle" class="w-3.5 h-3.5"></i>
              <span>${activeTab === 'jmeter' ? 'JMeter Groovy Integration' : 'k6 Integration'}</span>
            </div>
            <p class="leading-relaxed">
              ${activeTab === 'jmeter'
      ? 'Der JMeter <code>TdmClient</code> puffert Daten <strong>automatisch pro Spalte im Speicher</strong>. <code>getRecord(pool, cols)</code> liefert nur die geforderten Spalten. Ein neuer Batch wird nur für Spalten mit leerem Puffer aus Redis geholt. <code>injectVars(vars, record)</code> setzt alle Spaltenwerte direkt als JMeter-Variablen <code>\${spalte}</code>.'
      : 'Der k6 <code>TdmClient</code> puffert Daten <strong>automatisch pro Spalte im Speicher</strong>. <code>getRecord(pool, cols)</code> liefert genau die angefragten Spalten. Ein neuer Batch wird nur für Spalten mit leerem Puffer aus Redis geholt; ungenutzte Spalten verfallen am Ende sauber.'}
            </p>
          </div>
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end shrink-0">
          <button class="btn-close-modal px-4 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] font-medium">Schließen</button>
        </div>
      </div>
    </div>
  `;
}

// Rückwärtskompatibler Alias
export const renderK6SnippetModalTemplate = renderCodeSnippetModalTemplate;

/**
 * 10. MODAL: TABELLE UMBENENNEN
 */
export function renderRenamePoolModalTemplate({ pool }) {
  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2.5">
            <div class="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <i data-lucide="edit-2" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="text-sm font-bold text-[var(--text-main)]">Tabelle umbenennen</h3>
              <p class="text-[11px] text-[var(--text-subtle)]">Aktualisiert Metadaten und Redis-Schlüssel synchron</p>
            </div>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-5 space-y-4 text-xs">
          <div class="space-y-1.5">
            <label class="font-medium text-[var(--text-muted)]">Neuer Tabellenname</label>
            <input 
              id="input-rename-pool-name" 
              type="text" 
              value="${escapeHtml(pool ? pool.name : '')}" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-emerald-500 font-mono"
              placeholder="z. B. customer_orders"
            />
          </div>

          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] space-y-1">
            <span class="font-semibold text-emerald-400 flex items-center space-x-1">
              <i data-lucide="info" class="w-3.5 h-3.5"></i>
              <span>Automatische Redis-Migration</span>
            </span>
            <p>Alle Spalten-Schlüssel (Master & Prod) werden in Redis automatisch auf den neuen Tabellennamen migriert.</p>
          </div>
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end space-x-2">
          <button class="btn-close-modal px-4 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] font-medium">Abbrechen</button>
          <button id="btn-submit-rename-pool" class="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center space-x-1.5" data-pool-id="${escapeHtml(pool ? pool.id : '')}">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Umbenennen</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

/**
 * 11. MODAL: DATENBANK-VERBINDUNGEN (Connect Strings)
 */
export function renderDbConnectionsModalTemplate({ connections = [], testResult = null }) {
  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2.5">
            <div class="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <i data-lucide="plug" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="text-sm font-bold text-[var(--text-main)]">Datenbank-Verbindungen (Connect Strings)</h3>
              <p class="text-[11px] text-[var(--text-subtle)]">Gespeicherte Quell-Datenbanken für SQL-Abfragen & Testdaten-Import</p>
            </div>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-5 overflow-y-auto space-y-5 text-xs flex-1">
          <!-- Gespeicherte Verbindungen Liste -->
          <div class="space-y-2">
            <h4 class="font-bold text-[var(--text-muted)] uppercase tracking-wider text-[10px]">Gespeicherte Verbindungen (${connections.length})</h4>
            ${connections.length === 0 ? `
              <div class="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-center text-[var(--text-muted)] italic">
                Noch keine Datenbank-Verbindungen hinterlegt.
              </div>
            ` : `
              <div class="space-y-1.5">
                ${connections.map(c => `
                  <div class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between group hover:border-indigo-500/40 transition-colors">
                    <div class="space-y-0.5 truncate pr-2">
                      <div class="flex items-center space-x-2">
                        <span class="font-bold text-[var(--text-main)]">${escapeHtml(c.name)}</span>
                        <span class="px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/30 text-[9px] font-mono uppercase">${escapeHtml(c.db_type)}</span>
                      </div>
                      <div class="font-mono text-[10px] text-[var(--text-muted)] truncate">${escapeHtml(c.connection_url)}</div>
                    </div>
                    <div class="flex items-center space-x-1.5 shrink-0">
                      <button class="btn-test-conn-item px-2 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-emerald-400 border border-emerald-500/30 text-[11px] flex items-center space-x-1 transition-colors" data-url="${escapeHtml(c.connection_url)}" title="Verbindung testen">
                        <i data-lucide="zap" class="w-3 h-3"></i>
                        <span>Testen</span>
                      </button>
                      <button class="btn-delete-conn-item p-1 rounded hover:bg-rose-500/20 text-[var(--text-muted)] hover:text-rose-400 transition-colors" data-conn-id="${escapeHtml(c.id)}" title="Verbindung löschen">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      </button>
                    </div>
                  </div>
                `).join('')}
              </div>
            `}
          </div>

          <!-- Neue Verbindung hinzufügen Formular -->
          <div class="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] space-y-3">
            <div class="flex items-center space-x-1.5 text-xs font-bold text-[var(--text-main)]">
              <i data-lucide="plus-circle" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Neue Verbindung anlegen</span>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--text-muted)]">Profilname</label>
                <input id="input-new-conn-name" type="text" placeholder="z. B. Shop PostgreSQL" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-indigo-500" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--text-muted)]">Datenbanktyp</label>
                <select id="select-new-conn-type" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-indigo-500 font-mono">
                  <option value="postgres">PostgreSQL</option>
                  <option value="mysql">MySQL / MariaDB</option>
                  <option value="sqlite">SQLite</option>
                  <option value="oracle">Oracle</option>
                  <option value="mssql">MS SQL Server</option>
                  <option value="generic">Generisch (SQLAlchemy)</option>
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--text-muted)]">Beschreibung (optional)</label>
                <input id="input-new-conn-desc" type="text" placeholder="z. B. Staging Umgebung" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-indigo-500" />
              </div>
            </div>

            <div class="space-y-1">
              <label class="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                <span>Connection String / URL</span>
                <span class="text-[10px] text-[var(--text-subtle)] font-mono">postgresql://user:pass@host:5432/db</span>
              </label>
              <input id="input-new-conn-url" type="text" placeholder="postgresql://user:secret@localhost:5432/shopdb" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-indigo-500 font-mono" />
            </div>

            <div class="flex items-center justify-between pt-1">
              <button id="btn-test-new-conn" class="px-3 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-emerald-400 border border-emerald-500/30 text-xs font-medium flex items-center space-x-1 transition-colors">
                <i data-lucide="zap" class="w-3.5 h-3.5"></i>
                <span>Verbindung testen</span>
              </button>
              <button id="btn-save-new-conn" class="px-4 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center space-x-1 shadow-sm transition-colors">
                <i data-lucide="save" class="w-3.5 h-3.5"></i>
                <span>Verbindung speichern</span>
              </button>
            </div>

            <div id="conn-test-result-box" class="hidden"></div>
          </div>
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end shrink-0">
          <button class="btn-close-modal px-4 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] font-medium">Schließen</button>
        </div>
      </div>
    </div>
  `;
}

/**
 * 12. MODAL: SQL QUERY & DATEN-IMPORT
 */
export function renderSqlQueryModalTemplate({
  pool = null,
  pools = [],
  connections = [],
  previewData = null,
  selectedConnectionId = null,
  connectionUrl = '',
  sqlQuery = '',
  isLoading = false
}) {
  const defaultQuery = sqlQuery || (pool && pool.metadata_json && pool.metadata_json.sql_query
    ? pool.metadata_json.sql_query
    : 'SELECT id, username, email, created_at FROM users LIMIT 1000;');

  const activeUrl = connectionUrl || (connections[0] ? connections[0].connection_url : '');

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-4xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]">
        <!-- Modal Header -->
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2.5">
            <div class="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <i data-lucide="database" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="text-sm font-bold text-[var(--text-main)]">Datenimport über SQL-Abfrage</h3>
              <p class="text-[11px] text-[var(--text-subtle)]">Query ausführen, Daten in Vorschau prüfen, Query in Metadaten sichern und nach Redis übernehmen</p>
            </div>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          <!-- 1. Verbindungsauswahl & Connectstring -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)]">
            <div class="space-y-1">
              <label class="text-[11px] font-bold text-[var(--text-muted)]">DB-Verbindungsprofil</label>
              <select id="select-sql-connection" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono">
                ${connections.map(c => `
                  <option value="${escapeHtml(c.id)}" data-url="${escapeHtml(c.connection_url)}" ${String(c.id) === String(selectedConnectionId) ? 'selected' : ''}>
                    ${escapeHtml(c.name)} (${escapeHtml(c.db_type)})
                  </option>
                `).join('')}
                <option value="custom" ${!connections.length ? 'selected' : ''}>-- Eigener Connection-String --</option>
              </select>
            </div>

            <div class="space-y-1 md:col-span-2">
              <label class="text-[11px] font-bold text-[var(--text-muted)] flex items-center justify-between">
                <span>Connect String (SQLAlchemy URL)</span>
                <button id="btn-sql-test-conn" class="text-amber-400 hover:underline flex items-center space-x-1 text-[10px]">
                  <i data-lucide="zap" class="w-3 h-3"></i>
                  <span>Verbindung testen</span>
                </button>
              </label>
              <input 
                id="input-sql-connection-url" 
                type="text" 
                value="${escapeHtml(activeUrl)}" 
                placeholder="postgresql://user:pass@host:5432/dbname" 
                class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono"
              />
            </div>
            <div id="sql-conn-status-pill" class="hidden md:col-span-3 text-[11px]"></div>
          </div>

          <!-- 2. Ziel-Tabelle -->
          <div class="p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] space-y-2">
            <label class="text-[11px] font-bold text-[var(--text-muted)]">Ziel-Tabelle in luprunner TDM</label>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label class="flex items-start space-x-2 p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] cursor-pointer hover:border-amber-500/40">
                <input type="radio" name="sql_target_mode" value="current" class="mt-0.5 text-amber-500" ${pool ? 'checked' : 'disabled'} />
                <div class="space-y-1 truncate">
                  <span class="font-medium text-[var(--text-main)]">In bestehende Tabelle: <strong>${escapeHtml(pool ? pool.name : 'Keine ausgewählt')}</strong></span>
                  <div class="flex items-center space-x-3 text-[10px] text-[var(--text-muted)]">
                    <label class="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="sql_write_mode" value="append" checked />
                      <span>Anfügen (Append)</span>
                    </label>
                    <label class="flex items-center space-x-1 cursor-pointer">
                      <input type="radio" name="sql_write_mode" value="drop" />
                      <span>Ersetzen (Drop & Replace)</span>
                    </label>
                  </div>
                </div>
              </label>

              <label class="flex items-start space-x-2 p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] cursor-pointer hover:border-amber-500/40">
                <input type="radio" name="sql_target_mode" value="new" class="mt-0.5 text-amber-500" ${!pool ? 'checked' : ''} />
                <div class="space-y-1 w-full">
                  <span class="font-medium text-[var(--text-main)]">Als neue Tabelle anlegen:</span>
                  <input 
                    id="input-sql-new-pool-name" 
                    type="text" 
                    placeholder="z. B. customer_sql_feed" 
                    class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              </label>
            </div>
          </div>

          <!-- 3. SQL Query Editor -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-[11px] font-bold text-[var(--text-muted)] flex items-center space-x-1">
                <i data-lucide="terminal" class="w-3.5 h-3.5 text-amber-400"></i>
                <span>SQL-Abfrage (SELECT Statement)</span>
              </label>
              <button id="btn-sql-preview" class="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs flex items-center space-x-1 shadow-sm transition-colors ${isLoading ? 'opacity-50 pointer-events-none' : ''}">
                <i data-lucide="play" class="w-3.5 h-3.5"></i>
                <span>▶ Vorschau ausführen (20 Zeilen)</span>
              </button>
            </div>
            <textarea 
              id="textarea-sql-query" 
              rows="5" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg p-3 text-xs text-amber-300 font-mono focus:outline-none focus:border-amber-500 leading-relaxed resize-y"
              placeholder="SELECT customer_id, email, status, balance FROM customers WHERE active = true LIMIT 5000;"
            >${escapeHtml(defaultQuery)}</textarea>
          </div>

          <!-- 4. Datenvorschau Container -->
          <div id="sql-preview-container" class="space-y-2">
            ${previewData ? renderSqlPreviewTable(previewData) : `
              <div class="p-6 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] text-center text-[var(--text-muted)] space-y-1">
                <i data-lucide="table" class="w-6 h-6 mx-auto text-[var(--text-subtle)]"></i>
                <p>Klicke auf <strong>"▶ Vorschau ausführen"</strong>, um die ersten Datenzeilen und Spalten zu überprüfen.</p>
              </div>
            `}
          </div>
        </div>

        <!-- Modal Footer -->
        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between shrink-0">
          <span class="text-[11px] text-[var(--text-muted)] font-mono">
            Max. Import: 50.000 Zeilen
          </span>
          <div class="flex items-center space-x-2">
            <button class="btn-close-modal px-4 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] font-medium">Abbrechen</button>
            <button id="btn-sql-import-execute" class="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center space-x-1.5 shadow-sm transition-colors ${isLoading ? 'opacity-50 pointer-events-none' : ''}">
              <i data-lucide="check-circle" class="w-3.5 h-3.5"></i>
              <span>💾 Query sichern & in Redis übernehmen</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 12b. SQL PREVIEW DATA GRID (SQuirreL / DBeaver Style)
 */
export function renderSqlPreviewTable(previewData) {
  if (!previewData) return '';
  const columns = previewData.columns || [];
  const rows = previewData.rows || [];
  const duration = previewData.execution_time_ms !== undefined ? previewData.execution_time_ms : null;
  const total = previewData.total_preview_count !== undefined ? previewData.total_preview_count : rows.length;

  if (columns.length === 0) {
    return `
      <div class="h-full flex flex-col items-center justify-center p-8 text-center text-xs text-[var(--text-muted)] space-y-2">
        <i data-lucide="info" class="w-8 h-8 text-[var(--text-subtle)] opacity-50"></i>
        <div class="font-semibold text-[var(--text-main)]">Keine Spalten oder leere Ergebnismenge</div>
        <p class="text-[11px] max-w-md">Die SQL-Abfrage wurde erfolgreich ausgeführt, lieferte jedoch keine Spalten oder Zeilen zurück.</p>
      </div>
    `;
  }

  return `
    <div class="h-full flex flex-col overflow-hidden bg-[var(--bg-surface)]">
      <!-- Status Bar oben am Grid -->
      <div class="px-4 py-2 bg-[var(--bg-elevated)] border-b border-[var(--border-color)] flex items-center justify-between text-xs shrink-0 select-none">
        <div class="flex items-center space-x-3 font-mono">
          <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <i data-lucide="check" class="w-3 h-3 mr-1"></i> ${total.toLocaleString()} Zeilen geladen
          </span>
          ${duration !== null ? `
            <span class="text-[var(--text-muted)] text-[11px] flex items-center">
              <i data-lucide="clock" class="w-3 h-3 mr-1 text-amber-400"></i> ${duration} ms
            </span>
          ` : ''}
          <span class="text-[var(--text-muted)] text-[11px]">| ${columns.length} Spalten</span>
        </div>
        <div class="text-[11px] text-[var(--text-muted)] flex items-center space-x-2">
          <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
          <span class="font-mono">SQL-Result Grid</span>
        </div>
      </div>

      <!-- Scrollable High-Density Table Grid -->
      <div class="flex-1 overflow-auto">
        <table class="w-full text-left text-xs font-mono border-collapse select-text">
          <thead class="sticky top-0 bg-[var(--bg-elevated)] border-b border-[var(--border-color)] z-10 shadow-sm">
            <tr>
              <th class="px-2.5 py-1.5 text-[10px] font-bold text-[var(--text-muted)] border-r border-[var(--border-color)] w-12 text-center bg-[var(--bg-elevated)] select-none">#</th>
              ${columns.map(c => `
                <th class="px-3 py-1.5 font-semibold text-[var(--text-main)] border-r border-[var(--border-color)] whitespace-nowrap bg-[var(--bg-elevated)]">
                  <div class="flex items-center justify-between space-x-2">
                    <span class="text-amber-300 font-bold">${escapeHtml(c)}</span>
                  </div>
                </th>
              `).join('')}
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border-color)]/40">
            ${rows.length === 0 ? `
              <tr>
                <td colspan="${columns.length + 1}" class="px-4 py-12 text-center text-[var(--text-muted)] italic">
                  Abfrage ergab keine Datensätze (0 Zeilen).
                </td>
              </tr>
            ` : rows.map((r, rowIdx) => `
              <tr class="hover:bg-[var(--bg-hover)] transition-colors ${rowIdx % 2 === 1 ? 'bg-[var(--bg-elevated)]/25' : ''}">
                <td class="px-2.5 py-1 text-[10px] text-[var(--text-muted)] text-center border-r border-[var(--border-color)] bg-[var(--bg-elevated)]/40 select-none">${rowIdx + 1}</td>
                ${columns.map(c => {
    const val = r[c];
    const isNull = val === null || val === undefined;
    return `
                    <td class="px-3 py-1 border-r border-[var(--border-color)] whitespace-nowrap max-w-xs truncate ${isNull ? 'text-gray-500 italic' : 'text-[var(--text-main)]'}" title="${escapeHtml(String(val ?? 'NULL'))}">
                      ${isNull ? '<span class="opacity-40 select-none">[NULL]</span>' : escapeHtml(String(val))}
                    </td>
                  `;
  }).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/**
 * 13. IN-PLACE SQL QUERY STUDIO (SQuirreL SQL / DBeaver Style)
 */
export function renderDatapoolsSqlWizardTemplate({
  pool = null,
  pools = [],
  connections = [],
  selectedConnectionId = null,
  schema = null,
  isSchemaLoading = false,
  schemaError = null,
  expandedTables = true,
  expandedViews = true,
  expandedTableColumns = {},
  sqlQuery = '',
  previewData = null,
  isPreviewLoading = false,
  targetMode = 'current',
  writeMode = 'append',
  newPoolName = '',
  isImporting = false
}) {
  const activeConn = connections.find(c => String(c.id) === String(selectedConnectionId)) || connections[0] || null;
  const activeConnId = activeConn ? activeConn.id : '';
  const tables = schema?.tables || [];
  const views = schema?.views || [];
  const tableColumns = schema?.table_columns || {};
  const dialect = schema?.dialect || (activeConn?.db_type || 'postgresql');

  // Dialekt-Icon & Name
  let dialectIcon = 'database';
  let dialectBadge = dialect.toUpperCase();
  if (dialect.includes('postgres')) {
    dialectIcon = 'database';
    dialectBadge = 'PostgreSQL';
  } else if (dialect.includes('mysql')) {
    dialectBadge = 'MySQL / MariaDB';
  } else if (dialect.includes('sqlite')) {
    dialectBadge = 'SQLite';
  } else if (dialect.includes('oracle')) {
    dialectBadge = 'Oracle';
  }

  // Standard-Query Vorschlag
  let defaultQuery = sqlQuery;
  if (!defaultQuery) {
    if (pool && pool.metadata_json && pool.metadata_json.sql_query) {
      defaultQuery = pool.metadata_json.sql_query;
    } else if (tables.includes('orders') && tables.includes('customers')) {
      defaultQuery = `SELECT 
    c.customer_number,
    c.first_name,
    c.last_name,
    c.email,
    c.country,
    o.order_number,
    o.amount,
    o.currency,
    o.status,
    o.order_date
FROM customers c
JOIN orders o ON o.customer_id = c.id
ORDER BY o.id DESC
LIMIT 1000;`;
    } else if (tables.length > 0) {
      defaultQuery = `SELECT * FROM ${tables[0]} LIMIT 1000;`;
    } else {
      defaultQuery = 'SELECT 1 AS status, CURRENT_TIMESTAMP AS server_time;';
    }
  }

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] text-[var(--text-main)] overflow-hidden select-none">
      
      <!-- 1. Header Toolbar (SQuirreL / DBeaver Studio Header) -->
      <div id="datapools-wizard-header" class="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between shrink-0 shadow-sm">
        <div class="flex items-center space-x-3">
          <button id="btn-wizard-back-to-grid" class="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-sm">
            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            <span>Zurück zur Daten-Tabelle</span>
          </button>
          
          <div class="h-4 w-px bg-[var(--border-color)]"></div>

          <div class="flex items-center space-x-2">
            <div class="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <i data-lucide="${dialectIcon}" class="w-4 h-4"></i>
            </div>
            <div>
              <div class="flex items-center space-x-2">
                <h2 class="text-xs font-bold uppercase tracking-wider text-[var(--text-main)]">SQL Studio & Query Workbench</h2>
                <span class="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-mono font-semibold">${escapeHtml(dialectBadge)}</span>
              </div>
              <p class="text-[11px] text-[var(--text-muted)]">Interaktive SQL-Workbench mit Objekthierarchie, Live-Abfrage & Übernahme in Redis-Testdatenpools</p>
            </div>
          </div>
        </div>

        <!-- Aktiver Verbindungs-Status -->
        <div class="flex items-center space-x-3 text-xs">
          ${activeConn ? `
            <div class="flex items-center space-x-2 px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-[11px]">
              <span class="w-2 h-2 rounded-full ${schemaError ? 'bg-rose-500' : 'bg-emerald-500 animate-pulse'}"></span>
              <span class="text-[var(--text-main)] font-semibold truncate max-w-[200px]" title="${escapeHtml(activeConn.name)}">${escapeHtml(activeConn.name)}</span>
            </div>
          ` : `
            <span class="text-rose-400 font-mono text-[11px]">Keine DB-Verbindung</span>
          `}
        </div>
      </div>

      <!-- 2. Hauptbereich: Split Layout (Links: DB-Navigator | Rechts: SQL Editor + Result Grid) -->
      <div class="flex-1 flex overflow-hidden">

        <!-- ================================================================= -->
        <!-- LINKER BEREICH: DATENBANK-NAVIGATOR (SQuirreL / DBeaver Tree)     -->
        <!-- ================================================================= -->
        <aside class="w-72 md:w-80 border-r border-[var(--border-color)] bg-[var(--bg-sidebar)] flex flex-col shrink-0 overflow-hidden select-none">
          
          <!-- Navigator Header -->
          <div class="p-3 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] space-y-2 shrink-0">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center space-x-1.5">
                <i data-lucide="database" class="w-3.5 h-3.5 text-amber-400"></i>
                <span>Datenbank-Verbindung</span>
              </span>
              <div class="flex items-center space-x-1">
                <button id="btn-wizard-add-connection" class="p-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-main)] hover:text-amber-400 transition-colors" title="Neue Datenbank-Verbindung hinzufügen">
                  <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                </button>
                <button class="btn-wizard-refresh-schema p-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-main)] hover:text-amber-400 transition-colors ${isSchemaLoading ? 'animate-spin text-amber-400' : ''}" data-id="${escapeHtml(activeConnId)}" title="Schema aktualisieren">
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>

            <!-- Verbindungsauswahl Dropdown -->
            <select id="wizard-select-connection" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-main)] font-medium focus:outline-none focus:border-amber-500 truncate cursor-pointer shadow-sm">
              ${connections.length === 0 ? `
                <option value="">(Keine Verbindungen vorhanden)</option>
              ` : connections.map(c => `
                <option value="${escapeHtml(c.id)}" ${String(c.id) === String(activeConnId) ? 'selected' : ''}>
                  ${escapeHtml(c.name)} (${escapeHtml(c.db_type)})
                </option>
              `).join('')}
            </select>
            
            ${activeConn && activeConn.connection_url ? `
              <div class="text-[10px] font-mono text-[var(--text-muted)] truncate px-1" title="${escapeHtml(activeConn.connection_url)}">
                ${escapeHtml(activeConn.connection_url.replace(/:[^:@]+@/, ':****@'))}
              </div>
            ` : ''}
          </div>

          <!-- Navigator Baumstruktur (Tabellen, Views & Vorlagen) -->
          <div class="flex-1 overflow-y-auto p-2 space-y-3">
            
            <!-- Lade-Status -->
            ${isSchemaLoading ? `
              <div class="p-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)] space-y-2">
                <i data-lucide="refresh-cw" class="w-5 h-5 mx-auto animate-spin text-amber-400"></i>
                <div>Lade Datenbank-Objekte...</div>
              </div>
            ` : schemaError ? `
              <div class="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs space-y-2">
                <div class="font-bold flex items-center space-x-1">
                  <i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i>
                  <span>Verbindungsfehler</span>
                </div>
                <div class="font-mono text-[10px] break-words">${escapeHtml(schemaError)}</div>
                <button class="btn-wizard-refresh-schema px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-semibold text-[10px] transition-colors" data-id="${escapeHtml(activeConnId)}">
                  Erneut versuchen
                </button>
              </div>
            ` : `
              <!-- 1. TABELLEN ORDNER -->
              <div class="space-y-1">
                <div class="btn-toggle-tables flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer text-xs font-semibold text-[var(--text-main)] transition-colors">
                  <div class="flex items-center space-x-1.5">
                    <i data-lucide="${expandedTables ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5 text-[var(--text-muted)]"></i>
                    <i data-lucide="folder" class="w-3.5 h-3.5 text-amber-400"></i>
                    <span>Tabellen</span>
                  </div>
                  <span class="text-[10px] font-mono text-[var(--text-muted)] bg-[var(--bg-elevated)] px-1.5 py-0.2 rounded border border-[var(--border-color)]">${tables.length}</span>
                </div>

                ${expandedTables ? `
                  <div class="pl-4 space-y-0.5 border-l border-[var(--border-color)]/60 ml-3.5 mt-0.5">
                    ${tables.length === 0 ? `
                      <div class="px-2 py-1 text-[11px] text-[var(--text-muted)] italic">Keine Tabellen gefunden</div>
                    ` : tables.map(t => {
    const cols = tableColumns[t] || [];
    const isColsExpanded = !!expandedTableColumns[t];
    return `
                        <div class="space-y-0.5">
                          <!-- Tabellenzeile -->
                          <div class="group flex items-center justify-between px-2 py-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer transition-colors text-xs">
                            <div class="flex items-center space-x-1.5 truncate flex-1 mr-1">
                              <button class="btn-toggle-table-cols p-0.5 text-[var(--text-muted)] hover:text-white" data-table="${escapeHtml(t)}" title="Spalten ein-/ausblenden">
                                <i data-lucide="${isColsExpanded ? 'chevron-down' : 'chevron-right'}" class="w-3 h-3"></i>
                              </button>
                              <i data-lucide="table" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                              <span class="font-mono text-xs font-medium text-[var(--text-main)] truncate btn-wizard-pick-object" data-name="${escapeHtml(t)}" title="Klicken: In Editor übernehmen">${escapeHtml(t)}</span>
                            </div>
                            
                            <div class="flex items-center space-x-1 shrink-0">
                              <span class="text-[10px] font-mono text-[var(--text-muted)] bg-[var(--bg-elevated)] px-1 rounded">${cols.length}</span>
                              <button class="btn-wizard-pick-object opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-mono text-[9px] font-bold transition-all" data-name="${escapeHtml(t)}" title="SELECT * ausführen">
                                SELECT
                              </button>
                            </div>
                          </div>

                          <!-- Spalten der Tabelle (bei Klick auf Caret) -->
                          ${isColsExpanded && cols.length > 0 ? `
                            <div class="pl-5 space-y-0.5 border-l border-[var(--border-color)]/40 ml-2 py-0.5">
                              ${cols.map(c => `
                                <div class="flex items-center justify-between px-1.5 py-0.5 rounded hover:bg-[var(--bg-hover)] text-[11px] font-mono transition-colors">
                                  <div class="flex items-center space-x-1.5 truncate">
                                    <span class="text-[10px]">${c.primary_key ? '🔑' : '🔹'}</span>
                                    <span class="${c.primary_key ? 'text-amber-300 font-bold' : 'text-[var(--text-main)]'} truncate" title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</span>
                                  </div>
                                  <span class="text-[9px] text-[var(--text-muted)] uppercase shrink-0">${escapeHtml(c.type.split('(')[0])}</span>
                                </div>
                              `).join('')}
                            </div>
                          ` : ''}
                        </div>
                      `;
  }).join('')}
                  </div>
                ` : ''}
              </div>

              <!-- 2. VIEWS ORDNER -->
              <div class="space-y-1">
                <div class="btn-toggle-views flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer text-xs font-semibold text-[var(--text-main)] transition-colors">
                  <div class="flex items-center space-x-1.5">
                    <i data-lucide="${expandedViews ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5 text-[var(--text-muted)]"></i>
                    <i data-lucide="eye" class="w-3.5 h-3.5 text-cyan-400"></i>
                    <span>Views</span>
                  </div>
                  <span class="text-[10px] font-mono text-[var(--text-muted)] bg-[var(--bg-elevated)] px-1.5 py-0.2 rounded border border-[var(--border-color)]">${views.length}</span>
                </div>

                ${expandedViews && views.length > 0 ? `
                  <div class="pl-4 space-y-0.5 border-l border-[var(--border-color)]/60 ml-3.5 mt-0.5">
                    ${views.map(v => `
                      <div class="group flex items-center justify-between px-2 py-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer transition-colors text-xs btn-wizard-pick-object" data-name="${escapeHtml(v)}">
                        <div class="flex items-center space-x-1.5 truncate">
                          <i data-lucide="eye" class="w-3 h-3 text-cyan-400"></i>
                          <span class="font-mono text-xs text-[var(--text-main)] truncate">${escapeHtml(v)}</span>
                        </div>
                        <button class="opacity-0 group-hover:opacity-100 px-1 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono text-[9px]">SELECT</button>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>

              <!-- 3. QUICK ABFRAGE-VORLAGEN -->
              <div class="pt-2 border-t border-[var(--border-color)] space-y-1.5">
                <span class="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center space-x-1">
                  <i data-lucide="sparkles" class="w-3 h-3 text-amber-400"></i>
                  <span>SQL-Vorlagen & Snippets</span>
                </span>

                <div class="space-y-1">
                  <button class="btn-sql-template w-full text-left px-2 py-1.5 rounded-lg border border-[var(--border-color)] hover:border-amber-500/40 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] transition-all flex flex-col space-y-0.5" data-template="join_customers_orders">
                    <span class="text-xs font-semibold text-amber-300">⚡ 1:n Join (Kunden & Bestellungen)</span>
                    <span class="text-[10px] text-[var(--text-muted)]">Kombiniert Kundenstammdaten mit 10.000 Orders</span>
                  </button>

                  <button class="btn-sql-template w-full text-left px-2 py-1.5 rounded-lg border border-[var(--border-color)] hover:border-amber-500/40 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] transition-all flex flex-col space-y-0.5" data-template="customers_limit">
                    <span class="text-xs font-semibold text-[var(--text-main)]">📋 Kunden-Stammdaten (Top 1000)</span>
                    <span class="text-[10px] text-[var(--text-muted)]">SELECT id, customer_number, email, country</span>
                  </button>

                  <button class="btn-sql-template w-full text-left px-2 py-1.5 rounded-lg border border-[var(--border-color)] hover:border-amber-500/40 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] transition-all flex flex-col space-y-0.5" data-template="orders_by_status">
                    <span class="text-xs font-semibold text-[var(--text-main)]">📊 Bestellungen aggregiert nach Status</span>
                    <span class="text-[10px] text-[var(--text-muted)]">COUNT, SUM(amount), AVG nach Status</span>
                  </button>
                </div>
              </div>
            `}

          </div>
        </aside>

        <!-- ================================================================= -->
        <!-- RECHTER BEREICH: SQL EDITOR & ERGEBNIS-GRID (SQuirreL Workbench)  -->
        <!-- ================================================================= -->
        <main class="flex-1 flex flex-col min-w-0 bg-[var(--bg-main)] overflow-hidden">
          
          <!-- OBERE HÄLFTE: SQL-EDITOR & TOOLBAR -->
          <div class="h-[42%] min-h-[190px] max-h-[360px] flex flex-col border-b border-[var(--border-color)] bg-[var(--bg-surface)] shrink-0">
            
            <!-- Editor Toolbar -->
            <div class="px-3 py-2 bg-[var(--bg-elevated)] border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
              <div class="flex items-center space-x-2">
                <!-- Haupt-Aktionsbutton: Ausführen -->
                <button id="btn-wizard-run-preview" class="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs flex items-center space-x-1.5 shadow-sm transition-all active:scale-95 ${isPreviewLoading ? 'opacity-50 pointer-events-none' : ''}">
                  <i data-lucide="${isPreviewLoading ? 'refresh-cw' : 'play'}" class="w-3.5 h-3.5 ${isPreviewLoading ? 'animate-spin' : ''}"></i>
                  <span>Query ausführen</span>
                  <span class="text-[10px] bg-black/20 text-black px-1.5 py-0.2 rounded font-mono font-normal">F9 / ↵</span>
                </button>

                <div class="h-4 w-px bg-[var(--border-color)]"></div>

                <!-- Schnell-Filter Buttons -->
                <div class="flex items-center space-x-1 text-xs">
                  <button class="btn-sql-snippet px-2 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] font-mono text-[11px]" data-snippet="limit100">
                    LIMIT 100
                  </button>
                  <button class="btn-sql-snippet px-2 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] font-mono text-[11px]" data-snippet="limit1000">
                    LIMIT 1000
                  </button>
                  <button class="btn-sql-snippet px-2 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] font-mono text-[11px]" data-snippet="limit10000">
                    LIMIT 10000
                  </button>
                  <button class="btn-sql-snippet px-2 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)] font-mono text-[11px]" data-snippet="count">
                    COUNT(*)
                  </button>
                </div>
              </div>

              <div class="flex items-center space-x-2">
                <button id="btn-wizard-clear-sql" class="px-2 py-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-white text-xs flex items-center space-x-1 transition-colors" title="Editor leeren">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  <span>Leeren</span>
                </button>
              </div>
            </div>

            <!-- Monospace Editor Host (Monaco SQL Editor mit Textarea-Fallback) -->
            <div class="flex-1 relative bg-[var(--bg-surface)] overflow-hidden">
              <div id="sql-monaco-host" class="w-full h-full"></div>
              <textarea 
                id="wizard-textarea-sql-query" 
                class="hidden w-full h-full bg-transparent text-amber-300 font-mono text-xs p-2 focus:outline-none leading-relaxed resize-none border-0 select-text"
                placeholder="-- Schreibe hier deine SQL-Query oder wähle links eine Tabelle/Vorlage aus&#10;SELECT * FROM customers LIMIT 1000;"
                spellcheck="false"
              >${escapeHtml(defaultQuery)}</textarea>
            </div>
          </div>

          <!-- UNTERE HÄLFTE: ERGEBNIS-GRID & STATUS -->
          <div class="flex-1 flex flex-col min-h-0 bg-[var(--bg-surface)] overflow-hidden">
            ${isPreviewLoading ? `
              <div class="h-full flex flex-col items-center justify-center p-8 space-y-3">
                <i data-lucide="refresh-cw" class="w-8 h-8 animate-spin text-amber-400"></i>
                <div class="text-xs font-semibold text-[var(--text-main)]">Führe SQL-Abfrage aus...</div>
                <p class="text-[11px] text-[var(--text-muted)] font-mono">Lade Daten aus ${escapeHtml(activeConn?.name || 'Datenbank')}</p>
              </div>
            ` : previewData ? renderSqlPreviewTable(previewData) : `
              <div class="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
                <div class="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center border border-amber-500/20 shadow-inner">
                  <i data-lucide="terminal" class="w-6 h-6"></i>
                </div>
                <div>
                  <h4 class="text-xs font-bold uppercase tracking-wider text-[var(--text-main)]">SQuirreL SQL Ergebnis-Bereich</h4>
                  <p class="text-[11px] text-[var(--text-muted)] max-w-md mt-1">
                    Klicken Sie auf <strong>"Query ausführen (F9 / Ctrl+Enter)"</strong> oder wählen Sie links eine Tabelle / Vorlage aus, um die ersten Datensätze hier interaktiv zu prüfen.
                  </p>
                </div>
              </div>
            `}
          </div>

          <!-- 3. FOOTER: TESTDATEN-POOL ZIEL & IMPORT-AKTION -->
          <div class="p-3 bg-[var(--bg-elevated)] border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-lg select-none">
            <div class="flex items-center space-x-6 text-xs">
              
              <!-- Ziel-Auswahl -->
              <div class="flex items-center space-x-3 flex-wrap gap-y-2">
                <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] shrink-0">Ziel-Tabelle:</span>
                
                ${pool ? `
                  <div class="flex items-center space-x-2">
                    <label class="flex items-center space-x-1.5 cursor-pointer py-1 px-2 rounded hover:bg-[var(--bg-hover)] transition-colors">
                      <input type="radio" name="wizard_target_mode" value="current" ${targetMode === 'current' ? 'checked' : ''} class="text-emerald-500 cursor-pointer" />
                      <span class="text-[var(--text-main)] font-semibold">In aktuelle Tabelle &bdquo;${escapeHtml(pool.name)}&ldquo;</span>
                    </label>

                    <div id="wizard-write-mode-box" class="flex items-center space-x-2 pl-2 border-l border-[var(--border-color)] ${targetMode === 'current' ? '' : 'hidden opacity-50'}">
                      <label class="flex items-center space-x-1 cursor-pointer text-xs">
                        <input type="radio" name="wizard_write_mode" value="append" ${writeMode === 'append' ? 'checked' : ''} class="cursor-pointer" />
                        <span>Anfügen</span>
                      </label>
                      <label class="flex items-center space-x-1 cursor-pointer text-xs">
                        <input type="radio" name="wizard_write_mode" value="drop" ${writeMode === 'drop' ? 'checked' : ''} class="cursor-pointer" />
                        <span>Ersetzen</span>
                      </label>
                    </div>
                  </div>
                ` : ''}

                <!-- Option: Als neue Tabelle -->
                <div class="flex items-center space-x-2 py-1 px-2.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-sm">
                  <label class="flex items-center space-x-1.5 cursor-pointer">
                    <input type="radio" name="wizard_target_mode" value="new" ${targetMode === 'new' || !pool ? 'checked' : ''} class="text-emerald-500 cursor-pointer" />
                    <span class="font-semibold text-xs text-[var(--text-main)]">Als neue Tabelle:</span>
                  </label>

                  <input 
                    id="wizard-input-new-pool-name" 
                    type="text" 
                    value="${escapeHtml(newPoolName || (tables.length > 0 ? `${tables[0]}_pool` : 'sql_data_pool'))}" 
                    placeholder="Name der neuen Tabelle..." 
                    class="bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2.5 py-1 text-xs text-emerald-400 font-mono font-bold focus:outline-none focus:border-emerald-500 w-52 transition-opacity ${targetMode === 'current' && pool ? 'opacity-40 pointer-events-none' : ''}"
                    title="Geben Sie hier den Namen der neuen Tabelle ein"
                  />
                </div>

              </div>

            </div>

            <!-- Import Button -->
            <button id="btn-wizard-execute-import" class="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-2 shadow-lg transition-all active:scale-95 ${isImporting ? 'opacity-50 pointer-events-none' : ''}">
              <i data-lucide="${isImporting ? 'refresh-cw' : 'download'}" class="w-4 h-4 ${isImporting ? 'animate-spin' : ''}"></i>
              <span>💾 In Testdaten-Pool übernehmen (Redis)</span>
            </button>
          </div>

        </main>

      </div>

    </div>
  `;
}


/**
 * 7. LUA SCRIPT BIBLIOTHEK MODAL (User Rule 1 & Rule 4)
 */

export const LUA_BOILERPLATES = {
  counter: {
    name: 'counter',
    label: 'Atomarer Zähler (Redis INCRBY)',
    category: 'Zähler & Sequenzen',
    code: `-- Luprunner Redis Lua Generator: Atomarer Zähler
-- KEYS[1] = Redis Zähler-Key (z.B. tdm:seq:counter)
-- ARGV[1] = Präfix (z.B. "CUST-")
-- ARGV[2] = Schrittweite (z.B. 1)

local key = KEYS[1]
if not key or key == "" then
    key = "tdm:lua:default_counter"
end

local prefix = ARGV[1] or ""
local step = tonumber(ARGV[2] or 1)

local next_val = redis.call("INCRBY", key, step)
return prefix .. tostring(next_val)`
  },
  token: {
    name: 'token',
    label: 'Token & Hash Generator (SHA1)',
    category: 'Sicherheit & Hashing',
    code: `-- Luprunner Redis Lua Generator: Eindeutiges Token
-- KEYS[1] = Optionaler Entitäts-Schlüssel
-- ARGV[1] = Präfix (z.B. "tok_")

local id = KEYS[1] or "sess"
local pfx = ARGV[1] or "tok_"
local time = redis.call("TIME")
local seed = tostring(time[1]) .. "_" .. tostring(time[2]) .. "_" .. tostring(math.random(1000, 9999))
local sha = redis.sha1hex(seed .. id)

return pfx .. string.sub(sha, 1, 24)`
  },
  picker: {
    name: 'picker',
    label: 'Zufallsauswahl aus Werteliste',
    category: 'Transformationen',
    code: `-- Luprunner Redis Lua Generator: Zufallsauswahl
-- ARGV[1] = Komma-separierte Liste von Werten (z.B. "STANDARD,PREMIUM,VIP")

local items_str = ARGV[1] or "STANDARD,PREMIUM,VIP"
local items = {}
for item in string.gmatch(items_str, "([^,]+)") do
    table.insert(items, item)
end

if #items == 0 then return "NONE" end

local time = redis.call("TIME")
math.randomseed(tonumber(time[2]))
local idx = math.random(1, #items)

return items[idx]`
  },
  timestamp: {
    name: 'timestamp',
    label: 'Dynamischer Zeitstempel mit Offset',
    category: 'Generatoren',
    code: `-- Luprunner Redis Lua Generator: Unix Timestamp mit Offset
-- ARGV[1] = Offset in Sekunden (z.B. 3600 für +1 Stunde, -86400 für gestern)

local offset = tonumber(ARGV[1] or 0)
local time = redis.call("TIME")
local current_sec = tonumber(time[1])
local target_sec = current_sec + offset

return tostring(target_sec)`
  },
  blank: {
    name: 'blank',
    label: 'Minimaler Boilerplate (Leere Vorlage)',
    category: 'Generatoren',
    code: `-- Luprunner Redis Lua Generator
-- KEYS: Array von Schlüsseln (1-basiert)
-- ARGV: Array von Argumenten (1-basiert)

local key = KEYS[1]
local arg = ARGV[1]

-- Eigener Code hier...
return "custom_val"`
  }
};

export function renderLuaTestResultTemplate(testResult = null) {
  if (!testResult) {
    return `
      <div class="text-[11px] text-[var(--text-muted)] italic">
        Klicken Sie auf &bdquo;Skript in Redis ausführen&ldquo;, um die Rückgabe und Ausführungszeit zu prüfen.
      </div>
    `;
  }
  const isSuccess = !!testResult.success;
  const resStr = testResult.result !== null && testResult.result !== undefined ? String(testResult.result) : 'nil';
  return `
    <div class="p-2.5 rounded-lg border text-xs font-mono flex items-center justify-between ${isSuccess
      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
      : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
    }">
      <div class="flex items-center space-x-2 truncate">
        <i data-lucide="${isSuccess ? 'check-circle' : 'alert-triangle'}" class="w-4 h-4 shrink-0"></i>
        <span class="truncate">
          ${isSuccess ? `Rückgabewert: <strong>${escapeHtml(resStr)}</strong>` : `Fehler: ${escapeHtml(testResult.error || 'Fehler beim Testlauf')}`}
        </span>
      </div>
      <span class="text-[10px] opacity-80 shrink-0 ml-2 font-mono">${testResult.execution_time_ms || 0} ms</span>
    </div>
  `;
}

export function renderLuaLibraryModalTemplate({
  scripts = [],
  activeScript = null,
  isNew = false,
  testResult = null,
  activeCategory = 'Alle',
  categories = []
}) {
  const currentScript = activeScript || (scripts.length > 0 ? scripts[0] : null);
  const sampleParams = currentScript?.sample_params || { keys: [], argv: [] };
  const sampleKeys = (sampleParams.keys || []).join(', ');
  const sampleArgv = (sampleParams.argv || []).join(', ');

  const filteredScripts = activeCategory === 'Alle'
    ? scripts
    : scripts.filter(s => s.category === activeCategory);

  return `
    <div class="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <!-- MODAL HEADER -->
        <div class="px-5 py-3 border-b border-[var(--border-color)] bg-[var(--bg-elevated)]/60 flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2.5">
            <div class="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <i data-lucide="file-code" class="w-4 h-4"></i>
            </div>
            <div>
              <h2 class="text-sm font-bold text-[var(--text-main)] flex items-center space-x-2">
                <span>Lua-Skript-Bibliothek</span>
                <span class="text-[10px] font-normal font-mono px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">Virtuelle Spalten &bull; Redis In-Memory</span>
              </h2>
              <p class="text-[11px] text-[var(--text-muted)]">
                Verwalte, entwickle und teste serverseitige Lua-Generatoren für virtuelle Testdaten-Spalten.
              </p>
            </div>
          </div>
          <button id="btn-close-lua-modal" class="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors" title="Schließen">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- MODAL BODY: SPLIT VIEW (Tree links, Editor & Test rechts) -->
        <div class="flex-1 flex overflow-hidden">
          <!-- LINKE SPALTE: Baum / Funktionsliste -->
          <div class="w-72 border-r border-[var(--border-color)] bg-[var(--bg-card)] flex flex-col shrink-0 select-none">
            <!-- Toolbar & Filter -->
            <div class="p-3 border-b border-[var(--border-color)] space-y-2">
              <button id="btn-lua-new-script" class="w-full btn px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center space-x-1.5 shadow-sm transition-colors">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>Neue Funktion schreiben</span>
              </button>

              <div>
                <label class="block text-[9px] uppercase font-bold text-[var(--text-muted)] mb-1">Kategorie</label>
                <select id="select-lua-category-filter" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] cursor-pointer">
                  <option value="Alle" ${activeCategory === 'Alle' ? 'selected' : ''}>Alle Kategorien (${scripts.length})</option>
                  ${categories.map(cat => `
                    <option value="${escapeHtml(cat)}" ${activeCategory === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>
                  `).join('')}
                </select>
              </div>
            </div>

            <!-- Liste der Skripte -->
            <div class="flex-1 overflow-y-auto p-2 space-y-1">
              ${filteredScripts.map(s => {
    const isSelected = (!isNew && currentScript && currentScript.id === s.id);
    return `
                  <div 
                    class="lua-script-item p-2.5 rounded-lg cursor-pointer transition-all border ${isSelected
        ? 'bg-cyan-500/10 border-cyan-500/40 text-[var(--text-main)] shadow-sm'
        : 'bg-[var(--bg-surface)]/60 hover:bg-[var(--bg-hover)] border-[var(--border-color)] text-[var(--text-subtle)]'
      }" 
                    data-script-id="${escapeHtml(s.id)}"
                  >
                    <div class="flex items-center justify-between mb-1">
                      <span class="font-bold text-xs truncate ${isSelected ? 'text-cyan-400' : 'text-[var(--text-main)]'}">
                        ${escapeHtml(s.display_name)}
                      </span>
                      ${s.is_builtin ? `
                        <span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20">Standard</span>
                      ` : `
                        <span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Custom</span>
                      `}
                    </div>
                    <div class="flex items-center justify-between text-[10px] text-[var(--text-muted)] font-mono">
                      <span class="truncate">${escapeHtml(s.name)}</span>
                      <span class="shrink-0 text-[9px] text-[var(--text-subtle)]">${escapeHtml(s.category)}</span>
                    </div>
                  </div>
                `;
  }).join('')}

              ${filteredScripts.length === 0 ? `
                <div class="p-4 text-center text-xs text-[var(--text-muted)]">
                  Keine Funktionen in dieser Kategorie.
                </div>
              ` : ''}
            </div>
          </div>

          <!-- RECHTE SPALTE: Editor & Live-Testbereich -->
          <div class="flex-1 flex flex-col overflow-y-auto bg-[var(--bg-surface)] p-5 space-y-4">
            ${isNew || currentScript ? `
              <!-- Metadaten-Kopfbereich -->
              <div class="panel p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
                <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-2.5">
                  <div class="flex items-center space-x-2">
                    <i data-lucide="edit-3" class="w-4 h-4 text-cyan-400"></i>
                    <h3 class="font-bold text-xs text-[var(--text-main)]">
                      ${isNew ? 'Neue Lua-Funktion erstellen' : `Funktion: ${escapeHtml(currentScript.display_name)}`}
                    </h3>
                  </div>
                  ${currentScript?.is_builtin && !isNew ? `
                    <span class="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded flex items-center space-x-1">
                      <i data-lucide="shield-check" class="w-3 h-3"></i>
                      <span>Standard-Funktion (Name gesperrt)</span>
                    </span>
                  ` : ''}
                </div>

                <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Technischer Name (Bezeichner)</label>
                    <input 
                      id="input-lua-name" 
                      type="text" 
                      value="${escapeHtml(isNew ? '' : currentScript?.name || '')}" 
                      placeholder="z.B. custom_luhn_gen" 
                      ${currentScript?.is_builtin && !isNew ? 'disabled' : ''}
                      class="field w-full font-mono text-xs ${currentScript?.is_builtin && !isNew ? 'opacity-60 cursor-not-allowed' : ''}"
                    />
                  </div>
                  <div>
                    <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Anzeigename</label>
                    <input 
                      id="input-lua-display-name" 
                      type="text" 
                      value="${escapeHtml(isNew ? '' : currentScript?.display_name || '')}" 
                      placeholder="z.B. Eigene Kreditkartennummer" 
                      class="field w-full text-xs"
                    />
                  </div>
                  <div>
                    <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Kategorie</label>
                    <input 
                      id="input-lua-category" 
                      type="text" 
                      list="lua-categories-datalist" 
                      value="${escapeHtml(isNew ? 'Generatoren' : currentScript?.category || 'Generatoren')}" 
                      placeholder="Generatoren" 
                      class="field w-full text-xs"
                    />
                    <datalist id="lua-categories-datalist">
                      <option value="Generatoren">
                      <option value="Zähler & Sequenzen">
                      <option value="Transformationen">
                      <option value="Sicherheit & Hashing">
                      <option value="Eigene Skripte">
                    </datalist>
                  </div>
                </div>

                <div>
                  <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Beschreibung / Dokumentation</label>
                  <input 
                    id="input-lua-description" 
                    type="text" 
                    value="${escapeHtml(isNew ? '' : currentScript?.description || '')}" 
                    placeholder="Erkläre kurz Eingaben, KEYS/ARGV und das Rückgabeformat..." 
                    class="field w-full text-xs"
                  />
                </div>
              </div>

              <!-- Editor & Boilerplate Leiste -->
              <div class="panel p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3 flex-1 flex flex-col">
                <div class="flex items-center justify-between flex-wrap gap-2">
                  <div class="flex items-center space-x-2">
                    <i data-lucide="code" class="w-4 h-4 text-emerald-400"></i>
                    <span class="font-bold text-xs text-[var(--text-main)]">Lua Script Code</span>
                    <span class="text-[10px] text-[var(--text-muted)] font-mono">(wird atomar auf Redis EVAL ausgeführt)</span>
                  </div>

                  <!-- Boilerplate Generator Auswahlliste -->
                  <div class="flex items-center space-x-2">
                    <span class="text-[10px] text-[var(--text-muted)]">Boilerplate:</span>
                    <select id="select-lua-boilerplate" class="bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] cursor-pointer">
                      <option value="counter">Vorlage: Atomarer Zähler (INCRBY)</option>
                      <option value="token">Vorlage: Token &amp; Hash (SHA1)</option>
                      <option value="picker">Vorlage: Zufallsauswahl aus Liste</option>
                      <option value="timestamp">Vorlage: Unix Timestamp mit Offset</option>
                      <option value="blank">Vorlage: Minimaler Boilerplate</option>
                    </select>
                    <button id="btn-lua-apply-boilerplate" class="btn px-2.5 py-1 text-xs bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 rounded font-medium flex items-center space-x-1 transition-colors" title="Fügt die gewählte Vorlage in den Editor ein">
                      <i data-lucide="copy" class="w-3 h-3"></i>
                      <span>Boilerplate einfügen</span>
                    </button>
                  </div>
                </div>

                <!-- Der eigentliche Lua Code-Editor -->
                <div class="flex-1 flex flex-col">
                  <textarea 
                    id="input-lua-code" 
                    spellcheck="false" 
                    class="w-full h-72 font-mono text-xs p-3.5 bg-[#18181b] text-emerald-300 border border-[var(--border-color)] rounded-lg leading-relaxed focus:outline-none focus:border-cyan-500 shadow-inner resize-y"
                    placeholder="-- Lua Skriptcode hier eingeben..."
                  >${escapeHtml(isNew ? LUA_BOILERPLATES.counter.code : currentScript?.script_code || '')}</textarea>
                </div>
              </div>

              <!-- Live-Testbereich auf Redis Master -->
              <div class="panel p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
                <div class="flex items-center justify-between">
                  <div class="flex items-center space-x-2">
                    <i data-lucide="play-circle" class="w-4 h-4 text-cyan-400"></i>
                    <h4 class="font-bold text-xs text-[var(--text-main)]">Interaktiver Testlauf (Redis Master)</h4>
                  </div>
                  <span class="text-[10px] text-[var(--text-muted)] font-mono">Führt das Skript im Testmodus aus</span>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">KEYS (Komma-separiert)</label>
                    <input 
                      id="input-lua-test-keys" 
                      type="text" 
                      value="${escapeHtml(sampleKeys)}" 
                      placeholder="z. B. tdm:seq:counter" 
                      class="field w-full font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">ARGV (Komma-separiert)</label>
                    <input 
                      id="input-lua-test-argv" 
                      type="text" 
                      value="${escapeHtml(sampleArgv)}" 
                      placeholder="z. B. CUST-, 1" 
                      class="field w-full font-mono text-xs"
                    />
                  </div>
                </div>

                <div class="flex items-center justify-between pt-1">
                  <button id="btn-lua-run-test" class="btn px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center space-x-1.5 shadow-sm transition-colors">
                    <i data-lucide="play" class="w-3.5 h-3.5"></i>
                    <span>Skript in Redis ausführen</span>
                  </button>

                  <div id="lua-test-result-container" class="flex-1 ml-4">
                    ${renderLuaTestResultTemplate(testResult)}
                  </div>
                </div>
              </div>

              <!-- Footer Aktionen: Speichern & Löschen -->
              <div class="flex items-center justify-between pt-2 border-t border-[var(--border-color)]">
                <div>
                  ${currentScript && !currentScript.is_builtin && !isNew ? `
                    <button id="btn-lua-delete" class="btn px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-medium flex items-center space-x-1.5 transition-colors">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      <span>Skript löschen</span>
                    </button>
                  ` : ''}
                </div>

                <div class="flex items-center space-x-2">
                  <button id="btn-lua-cancel" class="btn px-4 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] text-xs font-medium transition-colors">
                    Abbrechen
                  </button>
                  <button id="btn-lua-save" class="btn px-5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-1.5 shadow-md transition-colors">
                    <i data-lucide="save" class="w-3.5 h-3.5"></i>
                    <span>${isNew ? 'Funktion anlegen' : 'Änderungen speichern'}</span>
                  </button>
                </div>
              </div>
            ` : `
              <div class="h-full flex flex-col items-center justify-center text-center p-8 select-none">
                <i data-lucide="file-code" class="w-12 h-12 text-[var(--text-muted)] mb-3"></i>
                <h3 class="text-sm font-bold text-[var(--text-main)] mb-1">Kein Lua-Skript ausgewählt</h3>
                <p class="text-xs text-[var(--text-muted)] max-w-sm mb-4">
                  Wählen Sie links ein Skript aus oder erstellen Sie eine neue Funktion mit Vorlage.
                </p>
                <button id="btn-lua-new-script-empty" class="btn px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs flex items-center space-x-1.5">
                  <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                  <span>Neue Funktion anlegen</span>
                </button>
              </div>
            `}
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 8. IN-PLACE LUA SCRIPT WORKBENCH VIEW (Ohne modale Box, mit Monaco Editor & Aktiven Funktionen)
 */
export function renderLuaLibraryViewTemplate({
  scripts = [],
  usedScripts = [],
  activeScript = null,
  isNew = false,
  testResult = null,
  activeCategory = 'Alle',
  categories = [],
  searchQuery = ''
}) {
  const currentScript = activeScript || (scripts.length > 0 ? scripts[0] : null);
  const sampleParams = currentScript?.sample_params || { keys: [], argv: [] };
  const sampleKeys = (sampleParams.keys || []).join(', ');
  const sampleArgv = (sampleParams.argv || []).join(', ');

  let filteredScripts = activeCategory === 'Alle'
    ? scripts
    : scripts.filter(s => s.category === activeCategory);

  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    filteredScripts = filteredScripts.filter(s =>
      (s.name && s.name.toLowerCase().includes(q)) ||
      (s.display_name && s.display_name.toLowerCase().includes(q)) ||
      (s.description && s.description.toLowerCase().includes(q))
    );
  }

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] text-[var(--text-main)] overflow-hidden select-none">
      
      <!-- 1. Header Toolbar (Workbench Header wie bei SQL Studio) -->
      <div id="datapools-lua-header" class="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between shrink-0 shadow-sm">
        <div class="flex items-center space-x-3">
          <button id="btn-lua-back-to-grid" class="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-sm">
            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            <span>Zurück zur Daten-Tabelle</span>
          </button>
          
          <div class="h-4 w-px bg-[var(--border-color)]"></div>

          <div class="flex items-center space-x-2">
            <div class="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <i data-lucide="file-code" class="w-4 h-4"></i>
            </div>
            <div>
              <div class="flex items-center space-x-2">
                <h2 class="text-xs font-bold uppercase tracking-wider text-[var(--text-main)]">Lua-Skript-Bibliothek & Virtuelle Spalten</h2>
                <span class="px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-[10px] font-mono font-semibold">Redis In-Memory</span>
              </div>
              <p class="text-[11px] text-[var(--text-muted)]">Verwalte serverseitige Redis-Lua-Generatoren, teste on-the-fly und weise sie virtuellen Spalten zu</p>
            </div>
          </div>
        </div>

        <!-- Schnellstatus -->
        <div class="flex items-center space-x-3 text-xs">
          <span class="px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[11px] font-mono text-[var(--text-muted)] flex items-center space-x-1.5">
            <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>Monaco Lua Editor aktiv</span>
          </span>
        </div>
      </div>

      <!-- 2. Hauptbereich: Split Layout (Links: Navigator & Aktive Funktionen | Rechts: Monaco Editor + Testlauf) -->
      <div class="flex-1 flex overflow-hidden">

        <!-- ================================================================= -->
        <!-- LINKER BEREICH: FUNKTIONSLISTE & AKTIVE SPALTEN                   -->
        <!-- ================================================================= -->
        <aside class="w-72 md:w-80 border-r border-[var(--border-color)] bg-[var(--bg-sidebar)] flex flex-col shrink-0 overflow-hidden select-none">
          
          <!-- Navigator Toolbar -->
          <div class="p-3 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] space-y-2 shrink-0">
            <button id="btn-lua-new-script" class="w-full px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center space-x-1.5 shadow-sm transition-colors">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Neue Funktion schreiben</span>
            </button>

            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-[9px] uppercase font-bold text-[var(--text-muted)] mb-1">Kategorie</label>
                <select id="select-lua-category-filter" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] cursor-pointer">
                  <option value="Alle" ${activeCategory === 'Alle' ? 'selected' : ''}>Alle (${scripts.length})</option>
                  ${categories.map(cat => `
                    <option value="${escapeHtml(cat)}" ${activeCategory === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>
                  `).join('')}
                </select>
              </div>
              <div>
                <label class="block text-[9px] uppercase font-bold text-[var(--text-muted)] mb-1">Suche</label>
                <input 
                  id="input-lua-search" 
                  type="text" 
                  value="${escapeHtml(searchQuery)}" 
                  placeholder="Filter..." 
                  class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          <!-- Scrollbare Liste -->
          <div class="flex-1 overflow-y-auto p-2 space-y-3">
            
            <!-- 1. BEREICH: AKTIV IN VERWENDUNG -->
            <div class="space-y-1">
              <div class="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <span class="flex items-center space-x-1.5">
                  <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>Aktiv in Verwendung</span>
                </span>
                <span class="text-[9px] font-mono bg-emerald-500/10 text-emerald-400 px-1.5 py-0.2 rounded border border-emerald-500/20">${usedScripts.length}</span>
              </div>

              ${usedScripts.length === 0 ? `
                <div class="px-2 py-1.5 text-[11px] text-[var(--text-muted)] italic bg-[var(--bg-surface)]/40 rounded border border-[var(--border-color)]/40">
                  Keine virtuellen Spalten aktiv in Verwendung
                </div>
              ` : usedScripts.map(u => {
    const isSelected = (!isNew && currentScript && (currentScript.id === u.id || currentScript.name === u.name));
    return `
                  <div 
                    class="lua-script-item p-2 rounded-lg cursor-pointer transition-all border ${isSelected
        ? 'bg-cyan-500/10 border-cyan-500/40 text-[var(--text-main)] shadow-sm'
        : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border-[var(--border-color)] text-[var(--text-main)]'
      }" 
                    data-script-id="${escapeHtml(u.id || '')}"
                    data-script-name="${escapeHtml(u.name || '')}"
                  >
                    <div class="flex items-center justify-between mb-1">
                      <span class="font-bold text-xs truncate mr-1">${escapeHtml(u.display_name || u.name)}</span>
                      <span class="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">In Pool</span>
                    </div>
                    <div class="text-[10px] font-mono text-[var(--text-muted)] truncate flex items-center space-x-1">
                      <i data-lucide="database" class="w-3 h-3 text-emerald-400"></i>
                      <span>${escapeHtml(u.pool_name || '')} &rarr; <strong>${escapeHtml(u.column_name || '')}</strong></span>
                    </div>
                  </div>
                `;
  }).join('')}
            </div>

            <!-- 2. BEREICH: BIBLIOTHEK & VORLAGEN -->
            <div class="space-y-1 pt-2 border-t border-[var(--border-color)]">
              <div class="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <span class="flex items-center space-x-1.5">
                  <i data-lucide="book-open" class="w-3 h-3 text-cyan-400"></i>
                  <span>Bibliothek & Vorlagen</span>
                </span>
                <span class="text-[9px] font-mono bg-[var(--bg-elevated)] text-[var(--text-muted)] px-1.5 py-0.2 rounded border border-[var(--border-color)]">${filteredScripts.length}</span>
              </div>

              ${filteredScripts.map(s => {
    const isSelected = (!isNew && currentScript && currentScript.id === s.id);
    return `
                  <div 
                    class="lua-script-item p-2.5 rounded-lg cursor-pointer transition-all border ${isSelected
        ? 'bg-cyan-500/10 border-cyan-500/40 text-[var(--text-main)] shadow-sm'
        : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border-[var(--border-color)] text-[var(--text-main)]'
      }" 
                    data-script-id="${escapeHtml(s.id)}"
                  >
                    <div class="flex items-center justify-between mb-1">
                      <span class="font-bold text-xs truncate mr-1">${escapeHtml(s.display_name)}</span>
                      ${s.is_builtin ? `
                        <span class="text-[9px] font-mono px-1 py-0.2 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shrink-0">Standard</span>
                      ` : `
                        <span class="text-[9px] font-mono px-1 py-0.2 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shrink-0">Eigene</span>
                      `}
                    </div>
                    <div class="text-[10px] font-mono text-[var(--text-muted)] truncate">${escapeHtml(s.name)}</div>
                    <div class="flex items-center justify-between mt-1 pt-1 border-t border-[var(--border-color)]/30 text-[9px] text-[var(--text-muted)]">
                      <span>${escapeHtml(s.category)}</span>
                    </div>
                  </div>
                `;
  }).join('')}
            </div>

          </div>
        </aside>

        <!-- ================================================================= -->
        <!-- RECHTER BEREICH: MONACO CODE EDITOR & TESTLAUF (KOMPAKT & KEIN SCROLLEN) -->
        <!-- ================================================================= -->
        <main class="flex-1 flex flex-col min-w-0 bg-[var(--bg-main)] overflow-hidden">
          
          <!-- 1. KOMPAKTE METADATEN- & BOILERPLATE-ZEILE (Einzeilig, kein vertikaler Platzverlust) -->
          <div class="px-3 py-2 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] shrink-0 flex items-center justify-between gap-2.5 flex-wrap">
            <div class="flex items-center space-x-2 flex-1 min-w-0">
              <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] shrink-0">Name:</span>
              <input 
                id="input-lua-name" 
                type="text" 
                value="${escapeHtml(isNew ? '' : currentScript?.name || '')}" 
                placeholder="Technischer Name..." 
                ${currentScript?.is_builtin && !isNew ? 'disabled' : ''}
                class="w-36 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 font-mono text-xs text-[var(--text-main)] focus:outline-none focus:border-cyan-500 ${currentScript?.is_builtin && !isNew ? 'opacity-60 cursor-not-allowed' : ''}"
                title="Technischer Bezeichner der Lua-Funktion"
              />

              <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] shrink-0">Titel:</span>
              <input 
                id="input-lua-display-name" 
                type="text" 
                value="${escapeHtml(isNew ? '' : currentScript?.display_name || '')}" 
                placeholder="Anzeigename..." 
                class="w-48 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus:border-cyan-500"
                title="Anzeigename in der Benutzeroberfläche"
              />

              <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] shrink-0">Kategorie:</span>
              <input 
                id="input-lua-category" 
                type="text" 
                list="lua-categories-datalist" 
                value="${escapeHtml(isNew ? 'Generatoren' : currentScript?.category || 'Generatoren')}" 
                placeholder="Kategorie" 
                class="w-32 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus:border-cyan-500"
              />
              <datalist id="lua-categories-datalist">
                <option value="Generatoren">
                <option value="Zähler & Sequenzen">
                <option value="Transformationen">
                <option value="Sicherheit & Hashing">
                <option value="Eigene Skripte">
              </datalist>

              <input 
                id="input-lua-description" 
                type="text" 
                value="${escapeHtml(isNew ? '' : currentScript?.description || '')}" 
                placeholder="Optionale Beschreibung / Dokumentation..." 
                class="flex-1 min-w-[140px] bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus:border-cyan-500"
                title="Beschreibung / Dokumentation"
              />
            </div>

            <!-- Boilerplate & Vorlagen -->
            <div class="flex items-center space-x-1.5 shrink-0">
              <span class="text-[10px] text-[var(--text-muted)]">Vorlage:</span>
              <select id="select-lua-boilerplate" class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] cursor-pointer">
                <option value="counter">Zähler (INCRBY)</option>
                <option value="token">Token &amp; Hash</option>
                <option value="picker">Zufallsauswahl</option>
                <option value="timestamp">Timestamp</option>
                <option value="blank">Leere Vorlage</option>
              </select>
              <button id="btn-lua-apply-boilerplate" class="px-2 py-1 text-xs bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 rounded font-medium flex items-center space-x-1 transition-colors cursor-pointer" title="Vorlage in Editor laden">
                <i data-lucide="copy" class="w-3 h-3"></i>
                <span>Einfügen</span>
              </button>
            </div>
          </div>

          <!-- 2. MONACO CODE EDITOR (Füllt dynamisch den gesamten mittleren Bereich ohne Scrollbalken) -->
          <div class="flex-1 min-h-0 relative bg-[var(--bg-surface)]">
            <div id="lua-monaco-host" class="w-full h-full"></div>
            <textarea id="input-lua-code" class="hidden">${escapeHtml(isNew ? LUA_BOILERPLATES.counter.code : currentScript?.script_code || '')}</textarea>
          </div>

          <!-- 3. KOMPAKTER TESTLAUF- & ERGEBNIS-BEREICH (Immer sichtbar am unteren Rand) -->
          <div class="border-t border-[var(--border-color)] bg-[var(--bg-elevated)] shrink-0 shadow-md">
            
            <!-- Toolbar des Testbereichs -->
            <div class="px-3 py-1.5 border-b border-[var(--border-color)]/60 bg-[var(--bg-surface)]/50 flex items-center justify-between">
              <div class="flex items-center space-x-2">
                <i data-lucide="play-circle" class="w-3.5 h-3.5 text-cyan-400"></i>
                <span class="font-bold text-[10px] uppercase tracking-wider text-[var(--text-main)]">Interaktiver Testlauf (Redis Master)</span>
              </div>
              <button id="btn-lua-run-test" class="px-3.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center space-x-1.5 shadow-sm transition-colors active:scale-95 cursor-pointer">
                <i data-lucide="play" class="w-3.5 h-3.5"></i>
                <span>Skript in Redis ausführen</span>
              </button>
            </div>

            <!-- Test-Parameter (KEYS & ARGV) und Testergebnis nebeneinander -->
            <div class="p-2.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              
              <!-- KEYS & ARGV Spalte -->
              <div class="md:col-span-6 space-y-1.5">
                <div class="flex items-center space-x-2">
                  <label class="w-12 text-[10px] font-mono font-bold text-[var(--text-muted)] uppercase shrink-0">KEYS:</label>
                  <input 
                    id="input-lua-test-keys" 
                    type="text" 
                    value="${escapeHtml(sampleKeys)}" 
                    placeholder="z. B. tdm:seq:counter, tdm:seq:lock" 
                    class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 font-mono text-xs text-[var(--text-main)] focus:outline-none focus:border-cyan-500"
                    title="Redis Keys (komma-separiert für mehrere Keys)"
                  />
                </div>
                <div class="flex items-center space-x-2">
                  <label class="w-12 text-[10px] font-mono font-bold text-[var(--text-muted)] uppercase shrink-0">ARGV:</label>
                  <input 
                    id="input-lua-test-argv" 
                    type="text" 
                    value="${escapeHtml(sampleArgv)}" 
                    placeholder="z. B. tok_, 100, true" 
                    class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 font-mono text-xs text-[var(--text-main)] focus:outline-none focus:border-cyan-500"
                    title="Parameter / Argumente (komma-separiert)"
                  />
                </div>
              </div>

              <!-- Test Result Spalte -->
              <div class="md:col-span-6">
                <div id="lua-test-result-container" class="w-full">
                  ${renderLuaTestResultTemplate(testResult)}
                </div>
              </div>

            </div>

            <!-- Footer-Leiste: Löschen, Abbrechen, Speichern -->
            <div class="px-3 py-1.5 border-t border-[var(--border-color)]/60 bg-[var(--bg-surface)]/80 flex items-center justify-between">
              <div>
                ${currentScript && !currentScript.is_builtin && !isNew ? `
                  <button id="btn-lua-delete" class="px-2.5 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-medium flex items-center space-x-1.5 transition-colors cursor-pointer">
                    <i data-lucide="trash-2" class="w-3 h-3"></i>
                    <span>Skript löschen</span>
                  </button>
                ` : ''}
              </div>

              <div class="flex items-center space-x-2">
                <button id="btn-lua-cancel" class="px-3 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] border border-[var(--border-color)] text-xs font-medium transition-colors cursor-pointer">
                  Abbrechen
                </button>
                <button id="btn-lua-save" class="px-4 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-1.5 shadow-sm transition-colors cursor-pointer active:scale-95">
                  <i data-lucide="save" class="w-3.5 h-3.5"></i>
                  <span>${isNew ? 'Funktion anlegen' : 'Änderungen speichern'}</span>
                </button>
              </div>
            </div>

          </div>

        </main>

      </div>

    </div>
  `;
}

/**
 * 8. MODAL: DETAILS EINES REZEPTSCHRITTS (INSPECTION & EINZELAUSFÜHRUNG)
 */
export function renderRecipeStepDetailModalTemplate({ pool, step }) {
  const params = step.params || {};
  const isSql = step.type === 'sql_query';
  const isLua = step.type === 'lua_generator';
  const isCsv = step.type === 'csv_import';
  const isManual = step.type === 'manual_data';

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 select-none animate-in fade-in duration-150">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg shadow-2xl w-full max-w-xl flex flex-col max-h-[85vh] overflow-hidden text-[var(--text-main)]">
        
        <!-- Header -->
        <div class="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-elevated)] shrink-0">
          <div class="flex items-center space-x-2 truncate">
            <i data-lucide="${isSql ? 'database' : (isLua ? 'zap' : (isCsv ? 'file-text' : 'edit-3'))}" class="w-4 h-4 ${isSql ? 'text-amber-400' : (isLua ? 'text-purple-400' : (isCsv ? 'text-blue-400' : 'text-emerald-400'))}"></i>
            <h3 class="font-bold text-sm truncate">${escapeHtml(step.title || 'Bauplan-Schritt')}</h3>
            <span class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)] uppercase">${escapeHtml(step.type)}</span>
          </div>
          <button id="btn-close-step-detail-modal" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Body -->
        <div class="p-4 overflow-y-auto space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-2 text-[11px] bg-[var(--bg-elevated)]/50 p-2.5 rounded border border-[var(--border-color)]">
            <div>
              <span class="text-[var(--text-muted)] block text-[10px] uppercase font-mono">Tabelle:</span>
              <span class="font-semibold text-emerald-400">${escapeHtml(pool ? pool.name : '-')}</span>
            </div>
            <div>
              <span class="text-[var(--text-muted)] block text-[10px] uppercase font-mono">Zeitstempel:</span>
              <span class="font-mono text-[var(--text-main)]">${escapeHtml(step.timestamp || '–')}</span>
            </div>
          </div>

          ${isSql ? `
            <div class="space-y-1">
              <div class="flex items-center justify-between">
                <label class="text-[10px] font-mono uppercase text-[var(--text-muted)]">SQL Abfrage</label>
                <span class="text-[10px] text-amber-400 font-mono">Verbindung: ${escapeHtml(params.connection_name || 'DB')}</span>
              </div>
              <pre class="bg-black/40 border border-[var(--border-color)] rounded p-2.5 font-mono text-[11px] text-amber-200 overflow-x-auto max-h-48 whitespace-pre-wrap">${escapeHtml(params.sql_query || '')}</pre>
            </div>
            <div class="text-[11px] text-[var(--text-muted)]">
              Import-Modus: <span class="font-mono text-[var(--text-main)]">${escapeHtml(params.mode || 'append')}</span> | Zeilen: <span class="font-mono text-[var(--text-main)]">${params.rows_count || '–'}</span>
            </div>
          ` : ''}

          ${isCsv ? `
            <div class="space-y-1">
              <label class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Datei & Spalten</label>
              <div class="bg-black/30 border border-[var(--border-color)] rounded p-2.5 space-y-1">
                <div>Quelldatei: <span class="font-mono text-blue-300">${escapeHtml(params.source_file || 'Manuell hochgeladen')}</span></div>
                <div>Trennzeichen: <span class="font-mono text-[var(--text-main)]">${escapeHtml(params.delimiter || ',')}</span></div>
                <div>Spalten (${(params.headers || []).length}): <span class="font-mono text-emerald-400">${escapeHtml((params.headers || []).join(', '))}</span></div>
              </div>
            </div>
          ` : ''}

          ${isLua ? `
            <div class="space-y-1">
              <label class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Generator-Konfiguration</label>
              <div class="bg-black/30 border border-[var(--border-color)] rounded p-2.5 space-y-1">
                <div>Ziel-Spalte: <span class="font-mono text-purple-300 font-bold">${escapeHtml(params.column_name || '')}</span></div>
                <div>Generator-Typ: <span class="font-mono text-emerald-400">${escapeHtml(params.generator_type || '')}</span></div>
                ${params.generator_config && params.generator_config.lua_script ? `
                  <div class="pt-1">
                    <span class="text-[10px] text-[var(--text-muted)] block mb-1">Lua Script:</span>
                    <pre class="bg-black/50 border border-[var(--border-color)] rounded p-2 font-mono text-[11px] text-cyan-200 max-h-36 overflow-x-auto whitespace-pre-wrap">${escapeHtml(params.generator_config.lua_script)}</pre>
                  </div>
                ` : ''}
              </div>
            </div>
          ` : ''}

          ${isManual ? `
            <div class="space-y-1">
              <label class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Manuelle Dateneingabe</label>
              <div class="bg-black/30 border border-[var(--border-color)] rounded p-2.5">
                <div>Spalte: <span class="font-mono text-emerald-400 font-bold">${escapeHtml(params.column_name || '')}</span></div>
                <div>Datentyp: <span class="font-mono text-[var(--text-main)]">${escapeHtml(params.data_type || 'reusable')}</span></div>
                <div>Werteanzahl: <span class="font-mono text-[var(--text-main)]">${params.count || 0}</span></div>
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Footer -->
        <div class="px-4 py-2.5 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between shrink-0">
          <div>
            ${isSql ? `
              <button id="btn-step-open-wizard" class="px-2.5 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-medium flex items-center space-x-1 transition-colors" data-pool-id="${escapeHtml(pool ? pool.id : '')}" data-step-id="${escapeHtml(step.id)}">
                <i data-lucide="external-link" class="w-3 h-3"></i>
                <span>Im SQL Wizard öffnen</span>
              </button>
            ` : ''}
          </div>
          <div class="flex items-center space-x-2">
            <button id="btn-close-step-detail" class="px-3 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] border border-[var(--border-color)] text-xs font-medium transition-colors">
              Schließen
            </button>
            <button id="btn-run-step-now" class="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-colors cursor-pointer" data-pool-id="${escapeHtml(pool ? pool.id : '')}" data-step-id="${escapeHtml(step.id)}">
              <i data-lucide="play" class="w-3 h-3"></i>
              <span>Schritt jetzt erneut ausführen</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  `;
}


