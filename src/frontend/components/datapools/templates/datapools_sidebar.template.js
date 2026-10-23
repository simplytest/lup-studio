import { escapeHtml } from '../../../utils/html.js';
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
            <i data-lucide="database" class="w-4 h-4 tone-success-fg"></i>
            <span class="text-xs font-bold uppercase tracking-wider text-[var(--text-main)]">Testdaten-Pools</span>
          </div>
          <button id="btn-open-create-instance-modal" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-success-fg" title="Neue Redis-Instanz konfigurieren">
            <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i>
          </button>
        </div>

        <!-- Instanz-Dropdown -->
        <div class="flex items-center space-x-1.5">
          <select id="select-active-redis-instance" class="flex-1 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus-tone-success-bd font-mono">
            ${instances.map(inst => `
              <option value="${escapeHtml(inst.id)}" ${activeInstance && String(activeInstance.id) === String(inst.id) ? 'selected' : ''}>
                ${escapeHtml(inst.name)}${inst.is_default ? ' (Standard)' : ''}
              </option>
            `).join('')}
          </select>
          <span class="w-2.5 h-2.5 rounded-full ${activeInstance && activeInstance.status === 'ONLINE' ? 'tone-success-solid' : 'tone-danger-solid'}" title="${activeInstance ? activeInstance.status : 'OFFLINE'}"></span>
        </div>

        <!-- Suchfeld -->
        <div class="relative pt-1">
          <i data-lucide="search" class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2 top-2.5 pointer-events-none"></i>
          <input 
            id="input-search-datapools" 
            type="text" 
            value="${escapeHtml(searchQuery)}" 
            placeholder="Tabelle oder Spalte suchen..." 
            class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded pl-7 pr-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus-tone-success-bd"
          />
        </div>
      </div>

      <!-- Schlanke, einheitliche Tabellenliste (Unabhängige Testdaten mit Subnodes) -->
      <div class="flex-1 overflow-y-auto p-2 space-y-1 text-xs" id="datapools-tree-container">
        <div class="px-2 py-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          <div class="flex items-center space-x-1">
            <i data-lucide="table" class="w-3 h-3 tone-success-fg"></i>
            <span>Aktive Tabellen</span>
          </div>
          <div class="flex items-center space-x-1.5">
            <span class="px-1.5 py-0.2 rounded-full bg-[var(--bg-elevated)] font-mono text-[9px]">${filteredPools.length}</span>
            <button id="btn-open-create-pool-modal" class="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-success-fg transition-colors" title="Neue Tabelle anlegen">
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
            <i data-lucide="history" class="w-3 h-3 tone-warning-fg"></i>
            <span>Baupläne & Historie</span>
          </div>
          <div class="flex items-center space-x-1">
            <span class="px-1.5 py-0.2 rounded-full bg-[var(--bg-elevated)] font-mono text-[9px] tone-warning-fg font-bold">${recipes.length}</span>
            ${recipes.length > 0 ? `
              <button id="btn-clear-recipe-history" class="p-0.5 rounded hover-tone-danger-bg-strong text-[var(--text-muted)] hover-tone-danger-fg transition-colors" title="Gesamte Historie endgültig leeren">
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
            <span class="w-1.5 h-1.5 rounded-full tone-success-solid"></span>
            <span>Master (:6382 AOF)</span>
          </span>
          <span class="tone-success-fg font-semibold">PERSISTENT</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="flex items-center space-x-1">
            <span class="w-1.5 h-1.5 rounded-full tone-info-solid"></span>
            <span>Prod (:6380 Runtime)</span>
          </span>
          <span class="tone-info-fg font-semibold">FEED AKTIV</span>
        </div>
      </div>

      <!-- Vertikaler Resize-Splitter -->
      <div id="datapools-sidebar-splitter" class="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover-tone-success-bg-strong transition-colors z-10" title="Sidebar-Breite anpassen"></div>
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
    <div class="pool-tree-node rounded-md transition-all ${isSelected ? 'tone-success-bg border tone-success-bd' : 'hover:bg-[var(--bg-hover)] border border-transparent'}">
      <!-- Haupt-Knoten der Tabelle -->
      <div 
        class="tree-pool-item px-2 py-1.5 flex items-center justify-between cursor-pointer group"
        data-pool-id="${escapeHtml(pool.id)}"
        title="${escapeHtml(pool.name)}${isSql ? ` (SQL: ${escapeHtml(meta.connection_name || 'DB')})` : ''}"
      >
        <div class="flex items-center space-x-1.5 truncate">
          <button class="btn-toggle-pool-steps p-0.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover-tone-success-fg shrink-0 transition-transform" data-pool-id="${escapeHtml(pool.id)}" title="Schritte ein-/ausklappen">
            <i data-lucide="${isExpanded ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5"></i>
          </button>
          <i data-lucide="${isSql ? 'database' : 'table'}" class="w-3.5 h-3.5 shrink-0 ${isSelected ? 'tone-success-fg' : (isSql ? 'tone-warning-fg' : 'text-[var(--text-muted)] group-hover-tone-success-fg')}"></i>
          <div class="truncate">
            <div class="font-medium text-xs truncate ${isSelected ? 'tone-success-fg font-semibold' : 'text-[var(--text-main)]'}">
              ${escapeHtml(pool.name)}
            </div>
            ${isSql ? `
              <div class="text-[9px] tone-warning-fg truncate font-mono">SQL: ${escapeHtml(meta.connection_name || 'DB')}</div>
            ` : ''}
          </div>
        </div>
        <div class="flex items-center space-x-1 shrink-0 ml-1">
          <span class="text-[9px] font-mono px-1 py-0.2 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-color)]">${cols.length} Sp.</span>
          <span class="text-[9px] font-mono px-1 py-0.2 rounded tone-success-bg-strong tone-success-fg border tone-success-bd font-bold">${totalCount}</span>
          ${steps.length > 0 ? `
            <span class="text-[9px] font-mono px-1 py-0.2 rounded tone-warning-bg tone-warning-fg border tone-warning-bd" title="${steps.length} Bauplan-Schritte">${steps.length} S.</span>
          ` : ''}
          <button class="btn-tree-rename-pool p-1 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover-tone-success-fg opacity-0 group-hover:opacity-100 transition-opacity" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle umbenennen">
            <i data-lucide="edit-2" class="w-3 h-3"></i>
          </button>
          <button class="btn-tree-delete-pool p-1 rounded hover-tone-danger-bg-strong text-[var(--text-muted)] hover-tone-danger-fg opacity-0 group-hover:opacity-100 transition-opacity" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle löschen (Bauplan bleibt in Historie erhalten)">
            <i data-lucide="trash" class="w-3 h-3"></i>
          </button>
        </div>
      </div>

      <!-- Subnodes: Chronologische Rezeptschritte / Bauplan-Leaves -->
      ${isExpanded ? `
        <div class="tree-subnodes-container pl-5 pr-1.5 pb-1 space-y-0.5 border-l-2 tone-success-bd ml-4 my-0.5">
          ${steps.length === 0 ? `
            <div class="text-[10px] text-[var(--text-subtle)] italic py-0.5">Keine Schritte erfasst</div>
          ` : steps.map((step, idx) => {
            const isStepSelected = String(selectedStepId) === String(step.id);
            const stepIcon = step.type === 'sql_query' ? 'database' : (step.type === 'lua_generator' ? 'zap' : (step.type === 'csv_import' ? 'file-text' : 'edit-3'));
            const stepColor = step.type === 'sql_query' ? 'tone-warning-fg' : (step.type === 'lua_generator' ? 'tone-accent-fg' : (step.type === 'csv_import' ? 'tone-info-fg' : 'tone-success-fg'));
            return `
              <div 
                class="tree-step-item px-1.5 py-1 rounded flex items-center justify-between group/step cursor-pointer transition-colors ${isStepSelected ? 'tone-success-bg-strong tone-success-fg font-semibold' : 'hover:bg-[var(--bg-hover)] text-[var(--text-muted)]'}"
                data-pool-id="${escapeHtml(pool.id)}"
                data-step-id="${escapeHtml(step.id)}"
                data-step-type="${escapeHtml(step.type)}"
                title="Klicken zum Bearbeiten / Inspizieren: ${escapeHtml(step.title || step.type)}"
              >
                <div class="flex items-center space-x-1.5 truncate">
                  <span class="text-[9px] font-mono text-[var(--text-subtle)] shrink-0">${idx + 1}.</span>
                  <i data-lucide="${stepIcon}" class="w-3 h-3 shrink-0 ${stepColor}"></i>
                  <span class="text-[11px] truncate ${isStepSelected ? 'tone-success-fg' : 'text-[var(--text-main)] group-hover-step-tone-success-fg'}">
                    ${escapeHtml(step.title || step.type)}
                  </span>
                </div>
                <div class="flex items-center space-x-0.5 opacity-0 group-hover/step:opacity-100 transition-opacity shrink-0">
                  <button class="btn-run-single-step p-0.5 rounded hover-tone-success-bg-strong tone-success-fg" data-pool-id="${escapeHtml(pool.id)}" data-step-id="${escapeHtml(step.id)}" title="Diesen Schritt einzeln ausführen">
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
    <div class="tree-recipe-card rounded border tone-warning-bd tone-warning-bg p-1.5 mb-1.5 text-xs transition-colors hover-tone-warning-bd">
      <div class="flex items-center justify-between">
        <div class="flex items-center space-x-1.5 truncate">
          <button class="btn-toggle-recipe-steps p-0.5 rounded hover:bg-[var(--bg-elevated)] tone-warning-fg shrink-0" data-pool-id="${escapeHtml(recipe.id)}" title="Schritte ein-/ausklappen">
            <i data-lucide="${isExpanded ? 'chevron-down' : 'chevron-right'}" class="w-3 h-3"></i>
          </button>
          <i data-lucide="archive" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
          <span class="font-medium text-[11px] text-[var(--text-main)] truncate" title="${escapeHtml(recipe.name)}">${escapeHtml(recipe.name)}</span>
          <span class="text-[9px] font-mono px-1 py-0.2 rounded tone-warning-bg-strong tone-warning-fg shrink-0 font-bold">${steps.length} Schr.</span>
        </div>
        <div class="flex items-center space-x-1 shrink-0 ml-1">
          <button class="btn-rebuild-pool px-1.5 py-0.5 rounded tone-success-bg-strong hover-tone-success-bg-strong tone-success-fg border tone-success-bd text-[10px] font-medium flex items-center space-x-1 transition-colors" data-pool-id="${escapeHtml(recipe.id)}" title="Tabelle anhand dieses Bauplans in Redis wieder aufbauen">
            <i data-lucide="refresh-cw" class="w-2.5 h-2.5"></i>
            <span>Rebuild</span>
          </button>
          <button class="btn-delete-recipe-permanent p-1 rounded hover-tone-danger-bg-strong text-[var(--text-muted)] hover-tone-danger-fg transition-colors" data-pool-id="${escapeHtml(recipe.id)}" title="Diesen Bauplan endgültig aus der Datenbank löschen">
            <i data-lucide="trash" class="w-3 h-3"></i>
          </button>
        </div>
      </div>

      <!-- Subnodes: Steps der archivierten Tabelle -->
      ${isExpanded && steps.length > 0 ? `
        <div class="pl-4 pr-1 pt-1 pb-0.5 space-y-0.5 border-l tone-warning-bd ml-2 mt-1">
          ${steps.map((step, idx) => {
            const stepIcon = step.type === 'sql_query' ? 'database' : (step.type === 'lua_generator' ? 'zap' : (step.type === 'csv_import' ? 'file-text' : 'edit-3'));
            const stepColor = step.type === 'sql_query' ? 'tone-warning-fg' : (step.type === 'lua_generator' ? 'tone-accent-fg' : (step.type === 'csv_import' ? 'tone-info-fg' : 'tone-success-fg'));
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

