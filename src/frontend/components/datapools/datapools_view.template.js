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
  selectedPoolId = null,
  selectedInstanceId = null,
  searchQuery = '',
  sidebarWidth = 280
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

  const sharedPools = filteredPools.filter(p => p.scope === 'shared');
  const scriptPools = filteredPools.filter(p => p.scope === 'script_scoped');

  return `
    <div id="datapools-sidebar-root" class="h-full flex flex-col bg-[var(--bg-surface)] border-r border-[var(--border-color)] select-none text-[var(--text-main)] relative" style="width: ${sidebarWidth}px; min-width: 220px; max-width: 500px;">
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

        <!-- Quick Actions -->
        <div class="flex items-center space-x-1 pt-1 flex-wrap gap-y-1">
          <button id="btn-open-create-pool-modal" class="flex-1 px-2 py-1 rounded bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 text-xs font-medium flex items-center justify-center space-x-1 transition-colors" title="Neue unabhängige Testdaten-Tabelle anlegen">
            <i data-lucide="plus" class="w-3 h-3"></i>
            <span>Tabelle</span>
          </button>
          <button id="btn-open-global-import-modal" class="px-2 py-1 rounded bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 text-xs font-medium flex items-center justify-center space-x-1 transition-colors" title="CSV/TSV Datei importieren">
            <i data-lucide="upload" class="w-3 h-3"></i>
            <span>CSV</span>
          </button>
          <button id="btn-open-sql-import-modal" class="px-2 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-medium flex items-center justify-center space-x-1 transition-colors" title="Daten aus SQL-Abfrage importieren">
            <i data-lucide="database" class="w-3 h-3"></i>
            <span>SQL</span>
          </button>
          <button id="btn-open-connections-modal" class="px-2 py-1 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-indigo-400 border border-[var(--border-color)] text-xs font-medium flex items-center justify-center space-x-1 transition-colors" title="DB-Verbindungen (Connect Strings) verwalten">
            <i data-lucide="plug" class="w-3 h-3"></i>
            <span>DBs</span>
          </button>
          <button id="btn-export-full-backup" class="p-1 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400 border border-[var(--border-color)] text-xs font-medium" title="Vollständiges TDM Backup herunterladen">
            <i data-lucide="download-cloud" class="w-3.5 h-3.5"></i>
          </button>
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

      <!-- Schlanke, einheitliche Tabellenliste (Unabhängige Testdaten) -->
      <div class="flex-1 overflow-y-auto p-2 space-y-1 text-xs" id="datapools-tree-container">
        <div class="px-2 py-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          <div class="flex items-center space-x-1">
            <i data-lucide="table" class="w-3 h-3 text-emerald-400"></i>
            <span>Tabellen</span>
          </div>
          <span class="px-1.5 py-0.2 rounded-full bg-[var(--bg-elevated)] font-mono text-[9px]">${filteredPools.length}</span>
        </div>

        ${filteredPools.length === 0 ? `
          <div class="px-3 py-6 text-center text-[11px] text-[var(--text-muted)] italic">
            Keine Tabellen vorhanden.<br/>
            <span class="text-[10px] text-[var(--text-subtle)]">Neue Tabelle anlegen oder per CSV/SQL importieren.</span>
          </div>
        ` : filteredPools.map(pool => renderPoolTreeCard(pool, selectedPoolId)).join('')}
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

function renderPoolTreeCard(pool, selectedPoolId) {
  const isSelected = String(pool.id) === String(selectedPoolId);
  const totalCount = pool.total_records || (pool.columns || []).reduce((acc, c) => acc + (c.total_items || 0), 0);
  const cols = pool.columns || [];
  const isSql = pool.metadata_json && pool.metadata_json.source_type === 'sql';

  return `
    <div 
      class="tree-pool-item px-2.5 py-2 rounded-md border cursor-pointer group transition-all flex items-center justify-between ${
        isSelected 
          ? 'border-emerald-500/50 bg-emerald-500/10 shadow-sm' 
          : 'border-transparent hover:bg-[var(--bg-hover)]'
      }"
      data-pool-id="${escapeHtml(pool.id)}"
      title="${escapeHtml(pool.name)}${isSql ? ` (SQL: ${escapeHtml(pool.metadata_json.connection_name || 'DB')})` : ''}"
    >
      <div class="flex items-center space-x-2 truncate">
        <i data-lucide="${isSql ? 'database' : 'table'}" class="w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-emerald-400' : (isSql ? 'text-amber-400' : 'text-[var(--text-muted)] group-hover:text-emerald-400')}"></i>
        <div class="truncate">
          <div class="font-medium text-xs truncate ${isSelected ? 'text-emerald-400 font-semibold' : 'text-[var(--text-main)]'}">
            ${escapeHtml(pool.name)}
          </div>
          ${isSql ? `
            <div class="text-[9px] text-amber-400/80 truncate font-mono">SQL: ${escapeHtml(pool.metadata_json.connection_name || 'DB')}</div>
          ` : ''}
        </div>
      </div>
      <div class="flex items-center space-x-1 shrink-0 ml-2">
        <span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-color)]">${cols.length} Sp.</span>
        <span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">${totalCount}</span>
        <button class="btn-tree-rename-pool p-1 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity ml-0.5" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle umbenennen">
          <i data-lucide="edit-2" class="w-3 h-3"></i>
        </button>
      </div>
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
  isEditingName = false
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

  const cols = (gridData && gridData.columns) ? gridData.columns : (pool.columns || []);
  const rows = (gridData && gridData.rows) ? gridData.rows : [];
  const totalRows = (gridData && gridData.total_rows !== undefined) ? gridData.total_rows : (pool.total_records || 0);
  const page = (gridData && gridData.page) ? gridData.page : 1;
  const pageSize = (gridData && gridData.page_size) ? gridData.page_size : 50;
  const totalPages = (gridData && gridData.total_pages) ? gridData.total_pages : Math.max(1, Math.ceil(totalRows / pageSize));
  const prodItems = pool.prod_items_count || 0;

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] text-[var(--text-main)] overflow-hidden">
      <!-- Oberer Aktions- und Status-Header -->
      <div id="datapools-main-header" class="px-4 py-2.5 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <!-- Metadaten & Status -->
        <div class="flex items-center space-x-3">
          <span class="text-[10px] font-mono uppercase px-2 py-0.5 rounded ${
            pool.scope === 'shared' 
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
            ${pool.metadata_json && pool.metadata_json.source_type === 'sql' ? `
              <span class="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center space-x-1.5" title="SQL-Quelle: ${escapeHtml(pool.metadata_json.sql_query || '')}">
                <i data-lucide="database" class="w-3 h-3"></i>
                <span>SQL: ${escapeHtml(pool.metadata_json.connection_name || 'DB')}</span>
                <button id="btn-sql-refresh" class="hover:text-white ml-1" data-pool-id="${escapeHtml(pool.id)}" title="Daten aus SQL-Quelle neu abfragen und synchronisieren">
                  <i data-lucide="refresh-cw" class="w-3 h-3 ${isLoading ? 'animate-spin' : ''}"></i>
                </button>
              </span>
            ` : ''}
          </div>
        </div>

        <!-- Aktions-Toolbar -->
        <div class="flex items-center space-x-1.5 flex-wrap">
          <!-- SQL Abfrage / Assistent -->
          <button id="btn-open-sql-wizard" class="btn px-2.5 py-1 text-xs bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded font-medium flex items-center space-x-1.5 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="SQL Import-Assistent mit Connect-String-Helfer öffnen">
            <i data-lucide="database" class="w-3.5 h-3.5"></i>
            <span>SQL Import-Assistent</span>
          </button>

          <!-- Replikation nach Prod -->
          <button id="btn-replicate-to-prod" class="btn px-2.5 py-1 text-xs bg-indigo-600 hover:bg-indigo-500 text-white rounded font-medium flex items-center space-x-1 shadow-sm transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Kopiert Testdaten vom Master auf die Prod-Instanz als Testvorbereitung">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}"></i>
            <span>Replicate Prod</span>
          </button>

          <!-- Zeile testen -->
          <button id="btn-test-logical-row" class="btn px-2.5 py-1 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded font-medium flex items-center space-x-1 shadow-sm transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Simuliert Datenabruf (k6 VU Feed)">
            <i data-lucide="play" class="w-3.5 h-3.5"></i>
            <span>Zeile testen</span>
          </button>

          <!-- Import -->
          <button id="btn-open-import-modal" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] rounded font-medium flex items-center space-x-1 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="CSV/TSV importieren (Append oder Drop)">
            <i data-lucide="upload" class="w-3.5 h-3.5"></i>
            <span>CSV Import</span>
          </button>

          <!-- CSV Export -->
          <button id="btn-export-csv" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] rounded font-medium flex items-center space-x-1 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle als CSV herunterladen">
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Export CSV</span>
          </button>

          <!-- Code Snippets (k6 & JMeter) -->
          <button id="btn-open-k6-snippet-modal" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-emerald-400 border border-emerald-500/30 rounded font-medium flex items-center space-x-1.5 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Generischen k6- & JMeter-Code für diesen Testdaten-Pool anzeigen">
            <i data-lucide="code" class="w-3.5 h-3.5"></i>
            <span>Skript-Code (k6 / JMeter)</span>
          </button>

          <!-- Inspector Toggle -->
          <button id="btn-toggle-inspector" class="p-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-400 border border-[var(--border-color)] ${isInspectorOpen ? 'text-emerald-400 border-emerald-500/40' : ''}" title="Rechtes Inspector-Panel ein-/ausblenden">
            <i data-lucide="sidebar" class="w-3.5 h-3.5"></i>
          </button>

          <!-- Pool löschen -->
          <button id="btn-delete-pool" class="p-1.5 text-xs text-[var(--text-muted)] hover:text-rose-400 rounded hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle unwiderruflich löschen">
            <i data-lucide="trash" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- Zentraler Bereich: Grid + Splitter + Inspector -->
      <div class="flex-1 flex overflow-hidden relative">
        <!-- Grid-Container -->
        <div class="flex-1 flex flex-col overflow-hidden bg-[var(--bg-main)]">
          ${cols.length === 0 ? renderEmptyGridState(pool) : renderTableGrid(pool, cols, rows, page, pageSize, totalRows, totalPages, isLoading)}
        </div>

        <!-- Dynamischer Inspector Splitter (User Rule 4) -->
        ${isInspectorOpen ? `
          <div id="datapools-inspector-splitter" class="w-1.5 h-full cursor-col-resize hover:bg-emerald-500/50 bg-[var(--border-color)] transition-colors shrink-0 z-10" title="Inspector-Breite anpassen"></div>
          <div id="datapools-inspector-container" class="h-full bg-[var(--bg-surface)] border-l border-[var(--border-color)] flex flex-col overflow-hidden shrink-0" style="width: ${inspectorWidth}px; min-width: 250px; max-width: 600px;">
            ${renderDatapoolsInspectorTemplate({ pool, cols, activeColumnName })}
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
function renderTableGrid(pool, cols, rows, page, pageSize, totalRows, totalPages, isLoading) {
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

              return `
                <th class="px-3 py-2 text-left border-r border-[var(--border-color)] group min-w-[160px] max-w-[320px]">
                  <div class="space-y-1.5">
                    <!-- Spaltentitel & Badges -->
                    <div class="flex items-center justify-between space-x-1.5">
                      <div class="flex items-center space-x-1.5 truncate">
                        <span class="w-4 h-4 flex items-center justify-center rounded font-mono font-bold text-[9px] border ${badgeColor}" title="${escapeHtml(badgeTitle)}">
                          ${badgeText}
                        </span>
                        <span class="font-bold text-xs text-[var(--text-main)] truncate" title="${escapeHtml(col.column_name)}">
                          ${escapeHtml(col.column_name)}
                        </span>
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
                          <span>+ Oben</span>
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
              <td colspan="${cols.length + 1}" class="p-8 text-center text-xs text-[var(--text-muted)] italic">
                Noch keine Daten in den Spalten vorhanden. Klicken Sie oben in einer Spalte auf "+ Oben" oder "+ Wert anhängen".
              </td>
            </tr>
          ` : rows.map((row, rowIdx) => {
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
                      <td class="px-2 py-1 border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20">
                        <button 
                          class="btn-cell-append w-full py-1 px-2 rounded border border-dashed border-emerald-500/40 hover:border-emerald-500 hover:bg-emerald-500/10 text-emerald-400 text-[10px] font-medium flex items-center justify-center space-x-1 transition-colors"
                          data-pool-id="${escapeHtml(pool.id)}"
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Wert an '${escapeHtml(col.column_name)}' anhängen (RPUSH)"
                        >
                          <i data-lucide="plus" class="w-3 h-3"></i>
                          <span>+ Wert anhängen</span>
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
        </tbody>

        <!-- Spalten-Footer: Schnelles Anhängen an jede Spalte (RPUSH) -->
        <tfoot class="sticky bottom-0 bg-[var(--bg-elevated)] border-t border-[var(--border-color)] text-[11px] shadow-md z-10">
          <tr>
            <td class="px-2 py-2 text-center text-[10px] uppercase font-bold text-[var(--text-muted)] border-r border-[var(--border-color)]">
              +
            </td>
            ${cols.map(col => {
              const isVirtual = col.data_type === 'virtual';
              return `
                <td class="px-3 py-1.5 border-r border-[var(--border-color)]">
                  ${!isVirtual ? `
                    <button 
                      class="btn-col-add-bottom w-full py-1 px-2 rounded bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 text-[10px] font-medium flex items-center justify-center space-x-1 transition-colors"
                      data-pool-id="${escapeHtml(pool.id)}" 
                      data-column-name="${escapeHtml(col.column_name)}"
                      title="Wert unten an Spalte '${escapeHtml(col.column_name)}' anhängen (RPUSH)"
                    >
                      <i data-lucide="plus" class="w-3 h-3"></i>
                      <span>+ '${escapeHtml(col.column_name)}' anhängen</span>
                    </button>
                  ` : `
                    <div class="text-[10px] text-center text-[var(--text-muted)] font-mono">Virtuell</div>
                  `}
                </td>
              `;
            }).join('')}
          </tr>
        </tfoot>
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
export function renderDatapoolsInspectorTemplate({ pool, cols = [], activeColumnName = null }) {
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
        <!-- 1. Neue Spalte hinzufügen (User-Vorgabe: Default unbounded String) -->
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
            </div>

            <button type="submit" class="w-full btn px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium shadow-sm flex items-center justify-center space-x-1.5 transition-colors">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Spalte hinzufügen</span>
            </button>
          </form>
        </div>

        <!-- 2. Details zur aktiven Spalte -->
        ${activeCol ? `
          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="font-bold text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Aktive Spalte</span>
              <span class="text-[9px] font-mono px-1.5 py-0.2 rounded border font-bold ${
                activeCol.data_type === 'unique' ? 'bg-rose-500/10 text-rose-400 border-rose-500/30' :
                activeCol.data_type === 'virtual' ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30' :
                'bg-purple-500/10 text-purple-400 border-purple-500/30'
              }">
                ${escapeHtml(activeCol.data_type.toUpperCase())}
              </span>
            </div>

            <div class="font-mono text-sm font-bold text-[var(--text-main)] truncate">${escapeHtml(activeCol.column_name)}</div>
            
            <div class="space-y-1 text-[11px] text-[var(--text-muted)] font-mono">
              <div class="flex justify-between">
                <span>Einträge Master:</span>
                <strong class="text-[var(--text-main)]">${activeCol.data_type === 'virtual' ? 'Dynamisch' : activeCol.total_items}</strong>
              </div>
              <div class="flex justify-between">
                <span>Datentyp:</span>
                <strong class="text-[var(--text-main)]">${activeCol.data_type === 'virtual' ? `Virtuell (${activeCol.generator_type})` : 'String (Unbounded)'}</strong>
              </div>
            </div>

            <div class="pt-2 border-t border-[var(--border-color)] flex items-center space-x-2">
              <button 
                class="btn-col-rename flex-1 px-2 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-xs font-medium flex items-center justify-center space-x-1" 
                data-pool-id="${escapeHtml(pool.id)}" 
                data-column-name="${escapeHtml(activeCol.column_name)}"
              >
                <i data-lucide="edit-2" class="w-3 h-3"></i>
                <span>Umbenennen</span>
              </button>
              <button 
                class="btn-col-delete px-2 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-medium flex items-center justify-center space-x-1" 
                data-pool-id="${escapeHtml(pool.id)}" 
                data-column-name="${escapeHtml(activeCol.column_name)}"
              >
                <i data-lucide="trash" class="w-3 h-3"></i>
                <span>Löschen</span>
              </button>
            </div>
          </div>
        ` : ''}

        <!-- 3. Spaltenübersicht im Pool -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2">
          <span class="font-bold text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Alle Spalten (${cols.length})</span>
          <div class="space-y-1">
            ${cols.map(c => `
              <div class="px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]/60 flex items-center justify-between font-mono text-[11px]">
                <span class="truncate ${c.column_name === activeColumnName ? 'text-emerald-400 font-bold' : 'text-[var(--text-main)]'}">${escapeHtml(c.column_name)}</span>
                <span class="text-[9px] text-[var(--text-muted)] shrink-0">${c.data_type === 'virtual' ? c.generator_type : `${c.total_items} W.`}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 4. MODAL: CSV / TSV IMPORT (Append vs. Drop, Neue Tabelle Option, Header-Erkennung)
 */
export function renderImportCsvModalTemplate({ pool = null, pools = [], prefillTableName = '' }) {
  const currentPoolName = pool ? pool.name : '';

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="file-spreadsheet" class="w-4 h-4 text-indigo-400"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]">CSV / TSV Import</h3>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form id="form-import-csv" class="p-5 space-y-4 text-xs">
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
              <label class="font-bold text-[var(--text-muted)] uppercase text-[10px]">CSV/TSV Datei wählen oder Text einfügen</label>
              <input type="file" id="input-csv-file-picker" accept=".csv,.tsv,.txt" class="text-[11px] text-[var(--text-muted)]" />
            </div>
            <textarea 
              id="textarea-csv-content" 
              name="csv_content" 
              rows="6" 
              required 
              placeholder="username,password,token&#10;user_1,secret123,TOK-9001&#10;user_2,secret123,TOK-9002&#10;user_3,secret123,TOK-9003" 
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

            <pre class="w-full h-56 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg p-3 text-xs font-mono text-emerald-400 overflow-y-auto">${
              resultRows.length > 0 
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
 * 13. IN-PLACE WIZARD: SQL QUERY & CONNECT-STRING ASSISTENT (Mitte der View statt Modal)
 */
export function renderDatapoolsSqlWizardTemplate({
  pool = null,
  pools = [],
  connections = [],
  selectedConnectionId = null,
  connMode = 'wizard', // 'wizard', 'saved', 'custom'
  dbType = 'postgres', // 'postgres', 'mysql', 'sqlite', 'oracle', 'mssql', 'generic'
  host = 'localhost',
  port = '5432',
  database = '',
  user = 'postgres',
  password = '',
  oracleSid = 'XE',
  filePath = './data.sqlite',
  customUrl = '',
  saveProfile = false,
  profileName = '',
  testResult = null,
  isTesting = false,
  sqlQuery = '',
  previewData = null,
  isPreviewLoading = false,
  targetMode = 'current', // 'current' oder 'new'
  writeMode = 'append',   // 'append' oder 'drop'
  newPoolName = '',
  isImporting = false
}) {
  // Live zusammengesetzter Connect-String
  let liveUrl = '';
  if (connMode === 'saved') {
    const saved = connections.find(c => String(c.id) === String(selectedConnectionId));
    liveUrl = saved ? saved.connection_url : (connections[0]?.connection_url || '');
  } else if (connMode === 'custom') {
    liveUrl = customUrl;
  } else {
    // Wizard Auto-Assembly
    const cleanHost = host || 'localhost';
    const cleanUser = user || '';
    const cleanPass = password ? encodeURIComponent(password) : '';
    const authPart = cleanUser ? (cleanPass ? `${cleanUser}:${cleanPass}@` : `${cleanUser}@`) : '';

    if (dbType === 'postgres') {
      liveUrl = `postgresql://${authPart}${cleanHost}:${port || '5432'}/${database || 'mydb'}`;
    } else if (dbType === 'mysql') {
      liveUrl = `mysql+pymysql://${authPart}${cleanHost}:${port || '3306'}/${database || 'mydb'}`;
    } else if (dbType === 'sqlite') {
      liveUrl = `sqlite:///${filePath || './data.sqlite'}`;
    } else if (dbType === 'oracle') {
      liveUrl = `oracle+cx_oracle://${authPart}${cleanHost}:${port || '1521'}/?service_name=${oracleSid || 'XE'}`;
    } else if (dbType === 'mssql') {
      liveUrl = `mssql+pyodbc://${authPart}${cleanHost}:${port || '1433'}/${database || 'mydb'}?driver=ODBC+Driver+17+for+SQL+Server`;
    } else {
      liveUrl = customUrl || 'postgresql://user:pass@localhost:5432/mydb';
    }
  }

  const defaultQuery = sqlQuery || (pool && pool.metadata_json && pool.metadata_json.sql_query 
    ? pool.metadata_json.sql_query 
    : 'SELECT id, username, email, created_at FROM users LIMIT 1000;');

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] text-[var(--text-main)] overflow-hidden select-none">
      <!-- 1. Header Toolbar (Navigation zurück zur Tabelle) -->
      <div id="datapools-wizard-header" class="px-5 py-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3">
          <button id="btn-wizard-back-to-grid" class="px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] text-xs font-semibold flex items-center space-x-1.5 transition-colors shadow-sm">
            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            <span>Zurück zur Daten-Tabelle</span>
          </button>
          <div class="h-4 w-px bg-[var(--border-color)]"></div>
          <div class="flex items-center space-x-2">
            <div class="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <i data-lucide="database" class="w-4 h-4"></i>
            </div>
            <div>
              <h2 class="text-xs font-bold uppercase tracking-wider text-[var(--text-main)]">SQL Testdaten-Import Assistent</h2>
              <p class="text-[11px] text-[var(--text-muted)]">Geführter Assistent für Connect-Strings, Live-Vorschau & Übernahme in Redis</p>
            </div>
          </div>
        </div>

        <!-- Schnellstatus -->
        <div class="flex items-center space-x-2 text-[11px] font-mono text-[var(--text-muted)]">
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] flex items-center space-x-1.5">
            <span class="w-2 h-2 rounded-full ${testResult && testResult.status === 'CONNECTED' ? 'bg-emerald-500' : 'bg-amber-500'}"></span>
            <span>${testResult && testResult.status === 'CONNECTED' ? `Verbunden (${testResult.latency_ms}ms)` : 'Keine Verbindung aktiv'}</span>
          </span>
        </div>
      </div>

      <!-- 2. Scrollbarer Hauptbereich (3 geführte Schritte direkt in der View) -->
      <div class="flex-1 overflow-y-auto p-6 space-y-6 max-w-5xl mx-auto w-full">

        <!-- ========================================================= -->
        <!-- SCHRITT 1: DATENBANK-VERBINDUNG MIT CONNECTSTRING-ASSISTENT -->
        <!-- ========================================================= -->
        <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-4">
          <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <div class="flex items-center space-x-2">
              <span class="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 font-bold text-xs flex items-center justify-center border border-amber-500/30 font-mono">1</span>
              <h3 class="text-sm font-bold text-[var(--text-main)]">Datenbank-Verbindung auswählen oder zusammenstellen</h3>
            </div>

            <!-- Modus-Umschalter -->
            <div class="flex items-center space-x-1 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] text-xs">
              <button class="btn-conn-mode px-3 py-1 rounded-md font-medium transition-colors ${connMode === 'wizard' ? 'bg-amber-500 text-black font-semibold shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-mode="wizard">
                ✨ Assistent (Geführt)
              </button>
              <button class="btn-conn-mode px-3 py-1 rounded-md font-medium transition-colors ${connMode === 'saved' ? 'bg-amber-500 text-black font-semibold shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-mode="saved">
                📂 Gespeichert (${connections.length})
              </button>
              <button class="btn-conn-mode px-3 py-1 rounded-md font-medium transition-colors ${connMode === 'custom' ? 'bg-amber-500 text-black font-semibold shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-mode="custom">
                ⚙️ Freier String
              </button>
            </div>
          </div>

          <!-- Modus A: Geführter Assistent -->
          ${connMode === 'wizard' ? `
            <div class="space-y-4">
              <!-- Datenbank-Typ Auswahlliste (Cards) -->
              <div>
                <label class="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2">Wähle deinen Datenbank-Typ:</label>
                <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                  <button class="btn-select-db-type p-2.5 rounded-lg border text-left flex flex-col items-center justify-center space-y-1 transition-all ${dbType === 'postgres' ? 'border-amber-500 bg-amber-500/10 text-amber-400 font-bold shadow-sm' : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] text-[var(--text-main)]'}" data-db="postgres">
                    <span class="text-xl">🐘</span>
                    <span class="text-xs">PostgreSQL</span>
                    <span class="text-[9px] font-mono text-[var(--text-subtle)]">:5432</span>
                  </button>

                  <button class="btn-select-db-type p-2.5 rounded-lg border text-left flex flex-col items-center justify-center space-y-1 transition-all ${dbType === 'mysql' ? 'border-amber-500 bg-amber-500/10 text-amber-400 font-bold shadow-sm' : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] text-[var(--text-main)]'}" data-db="mysql">
                    <span class="text-xl">🐬</span>
                    <span class="text-xs">MySQL</span>
                    <span class="text-[9px] font-mono text-[var(--text-subtle)]">:3306</span>
                  </button>

                  <button class="btn-select-db-type p-2.5 rounded-lg border text-left flex flex-col items-center justify-center space-y-1 transition-all ${dbType === 'sqlite' ? 'border-amber-500 bg-amber-500/10 text-amber-400 font-bold shadow-sm' : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] text-[var(--text-main)]'}" data-db="sqlite">
                    <span class="text-xl">📁</span>
                    <span class="text-xs">SQLite</span>
                    <span class="text-[9px] font-mono text-[var(--text-subtle)]">Datei</span>
                  </button>

                  <button class="btn-select-db-type p-2.5 rounded-lg border text-left flex flex-col items-center justify-center space-y-1 transition-all ${dbType === 'oracle' ? 'border-amber-500 bg-amber-500/10 text-amber-400 font-bold shadow-sm' : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] text-[var(--text-main)]'}" data-db="oracle">
                    <span class="text-xl">🏛️</span>
                    <span class="text-xs">Oracle</span>
                    <span class="text-[9px] font-mono text-[var(--text-subtle)]">:1521 / SID</span>
                  </button>

                  <button class="btn-select-db-type p-2.5 rounded-lg border text-left flex flex-col items-center justify-center space-y-1 transition-all ${dbType === 'mssql' ? 'border-amber-500 bg-amber-500/10 text-amber-400 font-bold shadow-sm' : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] text-[var(--text-main)]'}" data-db="mssql">
                    <span class="text-xl">🏢</span>
                    <span class="text-xs">MS SQL</span>
                    <span class="text-[9px] font-mono text-[var(--text-subtle)]">:1433</span>
                  </button>

                  <button class="btn-select-db-type p-2.5 rounded-lg border text-left flex flex-col items-center justify-center space-y-1 transition-all ${dbType === 'generic' ? 'border-amber-500 bg-amber-500/10 text-amber-400 font-bold shadow-sm' : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] text-[var(--text-main)]'}" data-db="generic">
                    <span class="text-xl">⚙️</span>
                    <span class="text-xs">Andere</span>
                    <span class="text-[9px] font-mono text-[var(--text-subtle)]">Custom URL</span>
                  </button>
                </div>
              </div>

              <!-- Eingabefelder passend zum Typ -->
              ${dbType === 'sqlite' ? `
                <div class="space-y-1">
                  <label class="text-[11px] font-bold text-[var(--text-muted)]">Lokaler SQLite Dateipfad</label>
                  <input id="wizard-input-file" type="text" value="${escapeHtml(filePath)}" placeholder="/absolute/pfad/zu/deiner.db oder ./data.sqlite" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono" />
                </div>
              ` : `
                <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-[var(--text-muted)]">Server Host / IP</label>
                    <input id="wizard-input-host" type="text" value="${escapeHtml(host)}" placeholder="localhost oder 192.168.1.10" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono" />
                  </div>

                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-[var(--text-muted)]">Port</label>
                    <input id="wizard-input-port" type="text" value="${escapeHtml(port)}" placeholder="5432" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono" />
                  </div>

                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-[var(--text-muted)]">${dbType === 'oracle' ? 'SID / Service Name' : 'Datenbankname / Schema'}</label>
                    <input id="${dbType === 'oracle' ? 'wizard-input-sid' : 'wizard-input-db'}" type="text" value="${escapeHtml(dbType === 'oracle' ? oracleSid : database)}" placeholder="${dbType === 'oracle' ? 'XE oder ORCL' : 'shop_db oder testdaten'}" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono" />
                  </div>

                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-[var(--text-muted)]">Benutzername</label>
                    <input id="wizard-input-user" type="text" value="${escapeHtml(user)}" placeholder="postgres" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono" />
                  </div>

                  <div class="space-y-1 sm:col-span-2 md:col-span-4">
                    <label class="text-[11px] font-bold text-[var(--text-muted)]">Passwort</label>
                    <div class="relative">
                      <input id="wizard-input-pass" type="password" value="${escapeHtml(password)}" placeholder="Passwort der Quell-Datenbank" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono pr-10" />
                      <button id="btn-wizard-toggle-pass" type="button" class="absolute right-2.5 top-2 text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Passwort einblenden">
                        <i data-lucide="eye" class="w-4 h-4"></i>
                      </button>
                    </div>
                  </div>
                </div>
              `}

              <!-- Live-Zusammengesetzter Connect-String -->
              <div class="p-3.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="font-bold text-[var(--text-muted)] flex items-center space-x-1.5">
                    <i data-lucide="sparkles" class="w-3.5 h-3.5 text-amber-400"></i>
                    <span>Automatisch generierter SQLAlchemy Connect-String:</span>
                  </span>
                  <button id="btn-wizard-test-conn" class="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs flex items-center space-x-1.5 transition-colors shadow-sm ${isTesting ? 'opacity-50 pointer-events-none' : ''}">
                    <i data-lucide="${isTesting ? 'refresh-cw' : 'zap'}" class="w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}"></i>
                    <span>Verbindung jetzt testen</span>
                  </button>
                </div>

                <div class="p-2.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-xs text-amber-300 break-all select-all flex items-center justify-between">
                  <span>${escapeHtml(liveUrl)}</span>
                  <button id="btn-wizard-copy-url" class="p-1 text-[var(--text-muted)] hover:text-white shrink-0 ml-2" title="URL kopieren">
                    <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                  </button>
                </div>

                <!-- Test-Rückmeldung -->
                ${testResult ? `
                  <div class="p-2.5 rounded text-xs font-mono flex items-center space-x-2 ${testResult.status === 'CONNECTED' ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400' : 'bg-rose-500/10 border border-rose-500/30 text-rose-400'}">
                    <i data-lucide="${testResult.status === 'CONNECTED' ? 'check-circle' : 'alert-circle'}" class="w-4 h-4 shrink-0"></i>
                    <span>${escapeHtml(testResult.message)} ${testResult.latency_ms ? `(Latenz: ${testResult.latency_ms}ms)` : ''}</span>
                  </div>
                ` : ''}

                <!-- Profil-Speichern Option -->
                <div class="flex items-center space-x-2 pt-1 border-t border-[var(--border-color)]/60 text-xs text-[var(--text-muted)]">
                  <label class="flex items-center space-x-1.5 cursor-pointer">
                    <input id="wizard-checkbox-save-profile" type="checkbox" ${saveProfile ? 'checked' : ''} class="rounded text-amber-500" />
                    <span>Als Profil für zukünftige Abfragen sichern</span>
                  </label>
                  ${saveProfile ? `
                    <input id="wizard-input-profile-name" type="text" value="${escapeHtml(profileName)}" placeholder="Name des Profils (z. B. Staging Shop)" class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-0.5 text-xs text-[var(--text-main)] font-mono ml-2 focus:outline-none focus:border-amber-500" />
                  ` : ''}
                </div>
              </div>
            </div>
          ` : connMode === 'saved' ? `
            <!-- Modus B: Gespeichertes Profil wählen -->
            <div class="space-y-3">
              <div class="space-y-1">
                <label class="text-[11px] font-bold text-[var(--text-muted)]">Wähle eine gespeicherte Verbindung:</label>
                <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  ${connections.length === 0 ? `
                    <div class="col-span-full p-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] text-center text-[var(--text-muted)] italic text-xs">
                      Noch keine Profile gespeichert. Nutze den <strong>Connect-Assistenten</strong>, um Verbindungen zu testen und zu sichern.
                    </div>
                  ` : connections.map(c => `
                    <div class="btn-pick-saved-conn p-3 rounded-lg border cursor-pointer transition-all flex flex-col justify-between ${String(c.id) === String(selectedConnectionId) ? 'border-amber-500 bg-amber-500/10' : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-amber-500/40'}" data-id="${escapeHtml(c.id)}">
                      <div class="flex items-center justify-between">
                        <span class="font-bold text-xs text-[var(--text-main)]">${escapeHtml(c.name)}</span>
                        <span class="px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/30 text-[9px] font-mono uppercase">${escapeHtml(c.db_type)}</span>
                      </div>
                      <div class="font-mono text-[10px] text-[var(--text-muted)] truncate mt-2">${escapeHtml(c.connection_url)}</div>
                    </div>
                  `).join('')}
                </div>
              </div>

              <!-- Ausgewählte URL & Test -->
              <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] flex items-center justify-between text-xs font-mono">
                <span class="text-amber-300 truncate pr-2">${escapeHtml(liveUrl || 'Kein Profil ausgewählt')}</span>
                <button id="btn-wizard-test-conn" class="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs flex items-center space-x-1 shrink-0 ${isTesting ? 'opacity-50 pointer-events-none' : ''}">
                  <i data-lucide="${isTesting ? 'refresh-cw' : 'zap'}" class="w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}"></i>
                  <span>Testen</span>
                </button>
              </div>

              ${testResult ? `
                <div class="p-2.5 rounded text-xs font-mono flex items-center space-x-2 ${testResult.status === 'CONNECTED' ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400' : 'bg-rose-500/10 border border-rose-500/30 text-rose-400'}">
                  <i data-lucide="${testResult.status === 'CONNECTED' ? 'check-circle' : 'alert-circle'}" class="w-4 h-4 shrink-0"></i>
                  <span>${escapeHtml(testResult.message)} ${testResult.latency_ms ? `(${testResult.latency_ms}ms)` : ''}</span>
                </div>
              ` : ''}
            </div>
          ` : `
            <!-- Modus C: Freier String -->
            <div class="space-y-3">
              <div class="space-y-1">
                <label class="text-[11px] font-bold text-[var(--text-muted)]">Freier SQLAlchemy Connect-String</label>
                <div class="flex items-center space-x-2">
                  <input id="wizard-input-custom-url" type="text" value="${escapeHtml(customUrl)}" placeholder="postgresql://user:pass@host:5432/dbname" class="flex-1 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-amber-500 font-mono" />
                  <button id="btn-wizard-test-conn" class="px-3 py-2 rounded bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs flex items-center space-x-1 shrink-0 ${isTesting ? 'opacity-50 pointer-events-none' : ''}">
                    <i data-lucide="${isTesting ? 'refresh-cw' : 'zap'}" class="w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}"></i>
                    <span>Testen</span>
                  </button>
                </div>
              </div>

              ${testResult ? `
                <div class="p-2.5 rounded text-xs font-mono flex items-center space-x-2 ${testResult.status === 'CONNECTED' ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400' : 'bg-rose-500/10 border border-rose-500/30 text-rose-400'}">
                  <i data-lucide="${testResult.status === 'CONNECTED' ? 'check-circle' : 'alert-circle'}" class="w-4 h-4 shrink-0"></i>
                  <span>${escapeHtml(testResult.message)} ${testResult.latency_ms ? `(${testResult.latency_ms}ms)` : ''}</span>
                </div>
              ` : ''}
            </div>
          `}
        </div>

        <!-- ========================================================= -->
        <!-- SCHRITT 2: SQL-ABFRAGE & LIVE-VORSCHAU                     -->
        <!-- ========================================================= -->
        <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-4">
          <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <div class="flex items-center space-x-2">
              <span class="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 font-bold text-xs flex items-center justify-center border border-amber-500/30 font-mono">2</span>
              <h3 class="text-sm font-bold text-[var(--text-main)]">SQL-Abfrage formulieren & Live-Vorschau prüfen</h3>
            </div>

            <!-- Vorschau Button -->
            <button id="btn-wizard-run-preview" class="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs flex items-center space-x-1.5 shadow transition-colors ${isPreviewLoading ? 'opacity-50 pointer-events-none' : ''}">
              <i data-lucide="${isPreviewLoading ? 'refresh-cw' : 'play'}" class="w-3.5 h-3.5 ${isPreviewLoading ? 'animate-spin' : ''}"></i>
              <span>▶ Vorschau ausführen (20 Zeilen)</span>
            </button>
          </div>

          <!-- Query Editor -->
          <div class="space-y-2">
            <textarea 
              id="wizard-textarea-sql-query" 
              rows="6" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg p-3.5 text-xs text-amber-300 font-mono focus:outline-none focus:border-amber-500 leading-relaxed resize-y shadow-inner"
              placeholder="SELECT customer_id, email, status, balance FROM customers WHERE active = true LIMIT 5000;"
            >${escapeHtml(defaultQuery)}</textarea>

            <div class="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono">
              <span>Hinweis: Verwenden Sie <code>LIMIT</code> oder <code>WHERE</code> für kontrollierte Lasttest-Datenmengen.</span>
              <span class="text-[var(--text-subtle)]">Max. 50.000 Zeilen pro Import</span>
            </div>
          </div>

          <!-- Vorschau Tabelle -->
          <div id="wizard-preview-container" class="pt-2">
            ${previewData ? renderSqlPreviewTable(previewData) : `
              <div class="p-8 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] text-center text-[var(--text-muted)] space-y-2">
                <i data-lucide="table" class="w-8 h-8 mx-auto text-[var(--text-subtle)]"></i>
                <div class="font-medium text-xs text-[var(--text-main)]">Noch keine Datenvorschau geladen</div>
                <p class="text-[11px] text-[var(--text-muted)] max-w-sm mx-auto">
                  Klicken Sie auf <strong>"▶ Vorschau ausführen"</strong>, um die Spaltenstruktur und die ersten 20 Datensätze aus der Datenbank zu überprüfen.
                </p>
              </div>
            `}
          </div>
        </div>

        <!-- ========================================================= -->
        <!-- SCHRITT 3: ZIEL-TABELLE & IMPORT IN REDIS                 -->
        <!-- ========================================================= -->
        <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-5 shadow-sm space-y-4">
          <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <div class="flex items-center space-x-2">
              <span class="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-xs flex items-center justify-center border border-emerald-500/30 font-mono">3</span>
              <h3 class="text-sm font-bold text-[var(--text-main)]">Ziel-Tabelle wählen & Daten in Redis übernehmen</h3>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <!-- Option 1: Bestehende Tabelle -->
            <label class="p-3.5 rounded-lg border cursor-pointer transition-all space-y-2 ${targetMode === 'current' ? 'border-emerald-500 bg-emerald-500/10' : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-emerald-500/40'} ${!pool ? 'opacity-50 pointer-events-none' : ''}">
              <div class="flex items-center space-x-2">
                <input type="radio" name="wizard_target_mode" value="current" ${targetMode === 'current' && pool ? 'checked' : ''} class="text-emerald-500" />
                <span class="font-bold text-xs text-[var(--text-main)]">In aktuelle Tabelle importieren</span>
              </div>
              <div class="pl-5 text-xs text-[var(--text-muted)] font-mono">
                Tabelle: <strong>${escapeHtml(pool ? pool.name : 'Keine ausgewählt')}</strong>
              </div>
              <div class="pl-5 flex items-center space-x-4 pt-1 text-[11px] text-[var(--text-muted)]">
                <label class="flex items-center space-x-1 cursor-pointer">
                  <input type="radio" name="wizard_write_mode" value="append" ${writeMode === 'append' ? 'checked' : ''} />
                  <span>Anfügen (Append)</span>
                </label>
                <label class="flex items-center space-x-1 cursor-pointer">
                  <input type="radio" name="wizard_write_mode" value="drop" ${writeMode === 'drop' ? 'checked' : ''} />
                  <span>Bestehende Daten ersetzen (Drop)</span>
                </label>
              </div>
            </label>

            <!-- Option 2: Neue Tabelle -->
            <label class="p-3.5 rounded-lg border cursor-pointer transition-all space-y-2 ${targetMode === 'new' ? 'border-emerald-500 bg-emerald-500/10' : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-emerald-500/40'}">
              <div class="flex items-center space-x-2">
                <input type="radio" name="wizard_target_mode" value="new" ${targetMode === 'new' || !pool ? 'checked' : ''} class="text-emerald-500" />
                <span class="font-bold text-xs text-[var(--text-main)]">Als neue Tabelle anlegen</span>
              </div>
              <div class="pl-5 space-y-1">
                <input 
                  id="wizard-input-new-pool-name" 
                  type="text" 
                  value="${escapeHtml(newPoolName)}" 
                  placeholder="z. B. customer_orders_sql" 
                  class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>
            </label>
          </div>

          <!-- Abschluss-Aktion -->
          <div class="pt-3 border-t border-[var(--border-color)] flex items-center justify-between">
            <div class="text-[11px] text-[var(--text-muted)] font-mono">
              Sichert SQL-Query & Verbindung synchron in <code>metadata_json</code>
            </div>

            <button id="btn-wizard-execute-import" class="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center space-x-2 shadow-lg transition-colors ${isImporting ? 'opacity-50 pointer-events-none' : ''}">
              <i data-lucide="${isImporting ? 'refresh-cw' : 'check-circle'}" class="w-4 h-4 ${isImporting ? 'animate-spin' : ''}"></i>
              <span>💾 Query in Metadaten sichern & nach Redis übernehmen</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  `;
}



