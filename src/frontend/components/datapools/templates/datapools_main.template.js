import { escapeHtml } from '../../../utils/html.js';
import { renderDatapoolsInspectorTemplate } from './datapools_inspector.template.js';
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
        <div class="w-16 h-16 rounded-2xl tone-success-bg border tone-success-bd flex items-center justify-center mb-4 tone-success-fg">
          <i data-lucide="database" class="w-8 h-8"></i>
        </div>
        <h2 class="text-base font-bold text-[var(--text-main)] mb-1">Kein Testdaten-Pool ausgewählt</h2>
        <p class="text-xs max-w-md text-[var(--text-subtle)] mb-6">
          Wählen Sie links eine Redis-Tabelle aus oder legen Sie einen neuen Testdaten-Pool an. 
          Testdaten werden zeilen- und spaltenbasiert editiert und für Lasttests automatisiert auf die Prod-Instanz repliziert.
        </p>
        <button id="btn-main-create-pool" class="btn px-4 py-2 tone-success-solid hover-tone-success-solid text-white rounded text-xs font-medium flex items-center space-x-2">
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
      ? 'tone-success-bg tone-success-fg border tone-success-bd'
      : 'tone-primary-bg tone-primary-fg border tone-primary-bd'
    } font-bold">
            ${escapeHtml(pool.scope)}
          </span>
          <div class="flex items-center space-x-2">
            ${isEditingName ? `
              <div class="flex items-center space-x-1.5">
                <input id="input-inline-pool-name" type="text" value="${escapeHtml(pool.name)}" class="bg-[var(--bg-elevated)] border tone-success-bd rounded px-2 py-0.5 text-xs font-bold text-[var(--text-main)] font-mono focus:outline-none" />
                <button id="btn-save-inline-pool-name" class="p-1 rounded tone-success-solid hover-tone-success-solid text-white" title="Speichern"><i data-lucide="check" class="w-3.5 h-3.5"></i></button>
                <button id="btn-cancel-inline-pool-name" class="p-1 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-danger-fg" title="Abbrechen"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
              </div>
            ` : `
              <h1 class="text-sm font-bold text-[var(--text-main)] font-mono">${escapeHtml(pool.name)}</h1>
              <button id="btn-rename-pool-header" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-success-fg transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle umbenennen">
                <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
              </button>
            `}
            <span class="text-[11px] text-[var(--text-muted)] font-mono">(${cols.length} Spalten, ${totalRows} Zeilen)</span>
          </div>
          <div class="hidden md:flex items-center space-x-2 text-[11px] text-[var(--text-muted)] font-mono pl-2 border-l border-[var(--border-color)]">
            <span>Master: <strong class="tone-success-fg">${pool.total_records || 0}</strong></span>
            <span>Prod-Laufzeit: <strong class="tone-info-fg">${prodItems}</strong></span>
          </div>
        </div>

        <!-- Aktions-Toolbar -->
        <div class="flex items-center space-x-1.5 flex-wrap">
          <!-- 1. Dropdown: Data import -->
          <div class="relative inline-block" id="dropdown-data-import-wrap">
            <button id="btn-data-import-dropdown" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] rounded font-medium flex items-center space-x-1.5 transition-colors shadow-sm" title="Daten in diese Tabelle oder eine neue Tabelle importieren">
              <i data-lucide="download-cloud" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span>Data import</span>
              <i data-lucide="chevron-down" class="w-3 h-3 text-[var(--text-muted)] ml-0.5"></i>
            </button>
            <div id="menu-data-import" class="hidden absolute left-0 top-full mt-1.5 w-56 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg shadow-2xl py-1.5 z-50 text-xs font-sans">
              <button type="button" class="dropdown-item" id="opt-import-csv" data-pool-id="${escapeHtml(pool.id)}">
                <i data-lucide="file-spreadsheet" class="w-4 h-4 tone-success-fg shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">CSV</span>
                  <span class="text-[10px] text-[var(--text-muted)]">Komma- / Semikolon-getrennt</span>
                </div>
              </button>
              <button type="button" class="dropdown-item" id="opt-import-tsv" data-pool-id="${escapeHtml(pool.id)}">
                <i data-lucide="table" class="w-4 h-4 tone-info-fg shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">TSV</span>
                  <span class="text-[10px] text-[var(--text-muted)]">Tabulator-getrennte Spalten</span>
                </div>
              </button>
              <button type="button" class="dropdown-item" id="opt-import-fixed-width" data-pool-id="${escapeHtml(pool.id)}">
                <i data-lucide="align-justify" class="w-4 h-4 tone-accent-fg shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">Feste Breite</span>
                  <span class="text-[10px] text-[var(--text-muted)]">Feste Spaltenzeichenbreiten</span>
                </div>
              </button>
              <div class="border-t border-[var(--border-color)] my-1"></div>
              <button type="button" class="dropdown-item" id="opt-import-sql" data-pool-id="${escapeHtml(pool.id)}">
                <i data-lucide="database" class="w-4 h-4 tone-warning-fg shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">SQL Query</span>
                  <span class="text-[10px] text-[var(--text-muted)]">SQL Studio & DB Import-Assistent</span>
                </div>
              </button>
              <button type="button" class="dropdown-item" id="opt-import-lua">
                <i data-lucide="file-code" class="w-4 h-4 tone-info-fg shrink-0"></i>
                <div class="flex flex-col text-left">
                  <span class="font-semibold text-[var(--text-main)]">Lua</span>
                  <span class="text-[10px] text-[var(--text-muted)]">Skript-Bibliothek & Generatoren</span>
                </div>
              </button>
            </div>
          </div>

          <!-- 2. Zeile testen -->
          <button id="btn-test-logical-row" class="btn px-2.5 py-1 text-xs tone-success-solid hover-tone-success-solid text-white rounded font-medium flex items-center space-x-1 shadow-sm transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Simuliert Datenabruf (k6 VU Feed)">
            <i data-lucide="play" class="w-3.5 h-3.5"></i>
            <span>Zeile testen</span>
          </button>

          <!-- 3. Replicate -->
          <button id="btn-replicate-to-prod" class="btn px-2.5 py-1 text-xs tone-primary-solid hover-tone-primary-solid text-white rounded font-medium flex items-center space-x-1 shadow-sm transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Kopiert Testdaten vom Master auf die Prod-Instanz als Testvorbereitung">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}"></i>
            <span>Replicate</span>
          </button>

          <!-- 4. CSV Export & Backup -->
          <button id="btn-export-csv" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] rounded font-medium flex items-center space-x-1 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle als CSV herunterladen">
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Export CSV</span>
          </button>

          <button id="btn-export-full-backup" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-success-fg border border-[var(--border-color)] rounded font-medium flex items-center space-x-1 transition-colors" title="Vollständiges TDM Backup aller Tabellen und Instanzen herunterladen">
            <i data-lucide="download-cloud" class="w-3.5 h-3.5 tone-success-fg"></i>
            <span>Backup</span>
          </button>

          <!-- 5. Code Snippets (k6 & JMeter) -->
          <button id="btn-open-k6-snippet-modal" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] tone-success-fg border tone-success-bd rounded font-medium flex items-center space-x-1.5 transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Generischen k6- & JMeter-Code für diesen Testdaten-Pool anzeigen">
            <i data-lucide="code" class="w-3.5 h-3.5"></i>
            <span>Skript-Code (k6 / JMeter)</span>
          </button>

          <!-- 6. Inspector Toggle -->
          <button id="btn-toggle-inspector" class="p-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-success-fg border border-[var(--border-color)] ${isInspectorOpen ? 'tone-success-fg tone-success-bd' : ''}" title="Rechtes Inspector-Panel ein-/ausblenden">
            <i data-lucide="sidebar" class="w-3.5 h-3.5"></i>
          </button>

          <!-- 7. Pool löschen -->
          <button id="btn-delete-pool" class="p-1.5 text-xs text-[var(--text-muted)] hover-tone-danger-fg rounded hover-tone-danger-bg border border-transparent hover-tone-danger-bd transition-colors" data-pool-id="${escapeHtml(pool.id)}" title="Tabelle unwiderruflich löschen">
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
          <div id="datapools-inspector-splitter" class="w-1.5 h-full cursor-col-resize hover-tone-success-bg-strong bg-[var(--border-color)] transition-colors shrink-0 z-10" title="Inspector-Breite anpassen"></div>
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
      <div class="w-12 h-12 rounded-xl tone-success-bg border tone-success-bd flex items-center justify-center mb-3 tone-success-fg">
        <i data-lucide="columns" class="w-6 h-6"></i>
      </div>
      <h3 class="text-sm font-bold text-[var(--text-main)] mb-1">Noch keine Spalten in dieser Tabelle</h3>
      <p class="text-xs text-[var(--text-subtle)] max-w-sm mb-5">
        Fügen Sie manuell Spalten hinzu oder importieren Sie eine CSV- bzw. TSV-Datei. Spalten werden beim Import automatisch erstellt.
      </p>
      <div class="flex items-center space-x-2">
        <button id="btn-empty-add-column" class="btn px-3 py-1.5 tone-success-solid hover-tone-success-solid text-white rounded text-xs font-medium flex items-center space-x-1.5" data-pool-id="${escapeHtml(pool.id)}">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          <span>Spalte hinzufügen</span>
        </button>
        <button id="btn-empty-import-csv" class="btn px-3 py-1.5 tone-primary-solid hover-tone-primary-solid text-white rounded text-xs font-medium flex items-center space-x-1.5" data-pool-id="${escapeHtml(pool.id)}">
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
    let badgeColor = 'tone-danger-bg tone-danger-fg tone-danger-bd';
    let badgeText = 'U';
    let badgeTitle = 'Unique: Atomar verbrannt per LPOP';

    if (col.data_type === 'reusable') {
      badgeColor = 'tone-accent-bg tone-accent-fg tone-accent-bd';
      badgeText = 'R';
      badgeTitle = 'Reusable: Mehrfach verwendbar';
    } else if (col.data_type === 'virtual') {
      badgeColor = 'tone-info-bg tone-info-fg tone-info-bd';
      badgeText = 'V';
      badgeTitle = `Virtuell (${col.generator_type || 'seq'}): Dynamisch generiert`;
    }

    const isVirtual = col.data_type === 'virtual';
    const isSelected = col.column_name === activeColumnName;

    return `
                <th 
                  class="col-header-cell px-3 py-2 text-left border-r border-[var(--border-color)] group min-w-[160px] max-w-[320px] cursor-pointer transition-colors ${isSelected ? 'tone-success-bg border-b-2 border-b-emerald-400' : 'hover:bg-[var(--bg-hover)]/40'}"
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
                        <span class="font-bold text-xs ${isSelected ? 'tone-success-fg underline tone-success-deco underline-offset-2' : 'text-[var(--text-main)]'} truncate" title="${escapeHtml(col.column_name)}">
                          ${escapeHtml(col.column_name)}
                        </span>
                        ${isSelected ? '<span class="w-1.5 h-1.5 rounded-full tone-success-bg-strong shrink-0" title="Aktive Spalte im Inspector"></span>' : ''}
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
                          class="btn-col-add-top text-[10px] tone-success-fg hover-tone-success-fg font-medium flex items-center space-x-0.5 px-1 py-0.5 rounded hover-tone-success-bg transition-colors"
                          data-pool-id="${escapeHtml(pool.id)}" 
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Neuen Wert ganz oben in dieser Spalte einfügen (LPUSH - verschiebt nach unten)"
                        >
                          <i data-lucide="plus" class="w-3 h-3"></i>
                          <span>Oben</span>
                        </button>
                      ` : `
                        <span class="text-[9px] tone-info-fg font-mono">⚡ Generator</span>
                      `}

                      <!-- Spalten-Struktur Aktionen -->
                      <div class="opacity-0 group-hover:opacity-100 flex items-center space-x-0.5 shrink-0 transition-opacity">
                        <button 
                          class="btn-col-insert-left p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-success-fg" 
                          data-pool-id="${escapeHtml(pool.id)}" 
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Spalte links einfügen"
                        >
                          <i data-lucide="arrow-left-to-line" class="w-3 h-3"></i>
                        </button>
                        <button 
                          class="btn-col-insert-right p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-success-fg" 
                          data-pool-id="${escapeHtml(pool.id)}" 
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Spalte rechts einfügen"
                        >
                          <i data-lucide="arrow-right-to-line" class="w-3 h-3"></i>
                        </button>
                        <button 
                          class="btn-col-rename p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-info-fg" 
                          data-pool-id="${escapeHtml(pool.id)}" 
                          data-column-name="${escapeHtml(col.column_name)}"
                          title="Spalte umbenennen"
                        >
                          <i data-lucide="edit-2" class="w-3 h-3"></i>
                        </button>
                        <button 
                          class="btn-col-delete p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-danger-fg" 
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
                    <td class="px-3 py-1.5 border-r border-[var(--border-color)] text-[var(--text-subtle)] text-[10px] select-none tone-info-bg max-w-[320px] italic">
                      <span class="opacity-60">⚡ Virtuell (Redis Lua)</span>
                    </td>
                  `;
                }
                return `
                  <td class="px-2 py-1.5 border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20">
                    <button 
                      class="btn-cell-append w-full py-1 px-2 rounded border border-dashed tone-success-bd hover-tone-success-bd hover-tone-success-bg tone-success-fg text-[10px] font-medium flex items-center justify-center space-x-1 transition-colors cursor-pointer"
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
                          <td class="px-3 py-1.5 border-r border-[var(--border-color)] tone-info-fg tone-info-bg max-w-[320px]">
                            <div class="flex items-center justify-between space-x-1">
                              <span class="truncate font-mono font-bold text-xs cell-virtual-value" data-column-name="${escapeHtml(col.column_name)}" title="Aktueller Wert (On-the-fly berechnet)">${escapeHtml(col.latest_virtual_value || val || '—')}</span>
                              <button 
                                class="btn-get-next-virtual-value text-[9px] font-mono px-1.5 py-0.5 rounded tone-info-bg-strong hover-tone-info-bg-strong tone-info-fg border tone-info-bd shrink-0 font-bold flex items-center space-x-1 transition-colors"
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
                          <td class="px-3 py-1.5 border-r border-[var(--border-color)] text-[var(--text-subtle)] text-[10px] select-none tone-info-bg max-w-[320px] italic">
                            <span class="opacity-60">⚡ Virtuell (Redis Lua)</span>
                          </td>
                        `;
                      }
                    }

                    if (hasValue) {
                      return `
                        <td 
                          class="px-3 py-1.5 border-r border-[var(--border-color)] group tdm-cell cursor-pointer text-[var(--text-main)] max-w-[320px] hover-tone-success-bg transition-colors"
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
                                class="btn-cell-insert-above p-0.5 text-[var(--text-muted)] hover-tone-success-fg" 
                                data-pool-id="${escapeHtml(pool.id)}" 
                                data-column-name="${escapeHtml(col.column_name)}"
                                data-row-index="${actualIndex}"
                                title="Neuen Wert in DIESER Spalte darüber einfügen (Verschiebt nachfolgende Werte dieser Spalte nach unten)"
                              >
                                <i data-lucide="arrow-up-to-line" class="w-3 h-3"></i>
                              </button>

                              <!-- Darunter in dieser Spalte einfügen -->
                              <button 
                                class="btn-cell-insert-below p-0.5 text-[var(--text-muted)] hover-tone-success-fg" 
                                data-pool-id="${escapeHtml(pool.id)}" 
                                data-column-name="${escapeHtml(col.column_name)}"
                                data-row-index="${actualIndex + 1}"
                                title="Neuen Wert in DIESER Spalte darunter einfügen"
                              >
                                <i data-lucide="arrow-down-to-line" class="w-3 h-3"></i>
                              </button>

                              <!-- Editieren -->
                              <button 
                                class="btn-cell-edit p-0.5 text-[var(--text-muted)] hover-tone-info-fg" 
                                title="Wert in dieser Spalte bearbeiten"
                              >
                                <i data-lucide="edit-3" class="w-3 h-3"></i>
                              </button>

                              <!-- Löschen in dieser Spalte -->
                              <button 
                                class="btn-cell-delete p-0.5 text-[var(--text-muted)] hover-tone-danger-fg" 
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
                            class="btn-cell-append w-full py-1 px-2 rounded border border-dashed tone-success-bd hover-tone-success-bd hover-tone-success-bg tone-success-fg text-[10px] font-medium flex items-center justify-center space-x-1 transition-colors cursor-pointer"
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
                <td class="px-2 py-1.5 text-center text-[10px] font-mono tone-success-fg border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20 select-none">
                  +
                </td>
                ${cols.map(col => {
                  const isVirtual = col.data_type === 'virtual';
                  const needsAppend = !isVirtual && (col.total_items || 0) === (startRowIdx + rows.length);
                  if (needsAppend) {
                    return `
                      <td class="px-2 py-1.5 border-r border-[var(--border-color)] bg-[var(--bg-surface)]/20">
                        <button 
                          class="btn-cell-append w-full py-1 px-2 rounded border border-dashed tone-success-bd hover-tone-success-bd hover-tone-success-bg tone-success-fg text-[10px] font-medium flex items-center justify-center space-x-1 transition-colors cursor-pointer"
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
        <span>Zeige <strong class="text-[var(--text-main)]">${totalRows === 0 ? 0 : startRowIdx + 1}-${Math.min(startRowIdx + pageSize, totalRows)}</strong> von <strong class="tone-success-fg">${totalRows}</strong> Zeilen</span>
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

