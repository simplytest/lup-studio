import { escapeHtml } from '../../../utils/html.js';
import { maskConnectionUrl, renderSqlPreviewTable } from './datapools_conn_modals.template.js';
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
  const maskedActiveConnUrl = activeConn?.connection_url ? maskConnectionUrl(activeConn.connection_url) : '';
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
            <div class="p-1.5 rounded-lg tone-warning-bg tone-warning-fg border tone-warning-bd">
              <i data-lucide="${dialectIcon}" class="w-4 h-4"></i>
            </div>
            <div>
              <div class="flex items-center space-x-2">
                <h2 class="text-xs font-bold uppercase tracking-wider text-[var(--text-main)]">SQL Studio & Query Workbench</h2>
                <span class="px-1.5 py-0.2 rounded tone-warning-bg-strong tone-warning-fg border tone-warning-bd text-[10px] font-mono font-semibold">${escapeHtml(dialectBadge)}</span>
              </div>
              <p class="text-[11px] text-[var(--text-muted)]">Interaktive SQL-Workbench mit Objekthierarchie, Live-Abfrage & Übernahme in Redis-Testdatenpools</p>
            </div>
          </div>
        </div>

        <!-- Aktiver Verbindungs-Status -->
        <div class="flex items-center space-x-3 text-xs">
          ${activeConn ? `
            <div class="flex items-center space-x-2 px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-[11px]">
              <span class="w-2 h-2 rounded-full ${schemaError ? 'tone-danger-solid' : 'tone-success-solid animate-pulse'}"></span>
              <span class="text-[var(--text-main)] font-semibold truncate max-w-[200px]" title="${escapeHtml(activeConn.name)}">${escapeHtml(activeConn.name)}</span>
            </div>
          ` : `
            <span class="tone-danger-fg font-mono text-[11px]">Keine DB-Verbindung</span>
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
                <i data-lucide="database" class="w-3.5 h-3.5 tone-warning-fg"></i>
                <span>Datenbank-Verbindung</span>
              </span>
              <div class="flex items-center space-x-1">
                <button id="btn-wizard-add-connection" class="p-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-main)] hover-tone-warning-fg transition-colors" title="Neue Datenbank-Verbindung hinzufügen">
                  <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                </button>
                <button class="btn-wizard-refresh-schema p-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-main)] hover-tone-warning-fg transition-colors ${isSchemaLoading ? 'animate-spin tone-warning-fg' : ''}" data-id="${escapeHtml(activeConnId)}" title="Schema aktualisieren">
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>

            <!-- Verbindungsauswahl Dropdown -->
            <select id="wizard-select-connection" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-main)] font-medium focus:outline-none focus-tone-warning-bd truncate cursor-pointer shadow-sm">
              ${connections.length === 0 ? `
                <option value="">(Keine Verbindungen vorhanden)</option>
              ` : connections.map(c => `
                <option value="${escapeHtml(c.id)}" ${String(c.id) === String(activeConnId) ? 'selected' : ''}>
                  ${escapeHtml(c.name)} (${escapeHtml(c.db_type)})
                </option>
              `).join('')}
            </select>
            
            ${maskedActiveConnUrl ? `
              <div class="text-[10px] font-mono text-[var(--text-muted)] truncate px-1" title="${escapeHtml(maskedActiveConnUrl)}">
                ${escapeHtml(maskedActiveConnUrl)}
              </div>
            ` : ''}
          </div>

          <!-- Navigator Baumstruktur (Tabellen, Views & Vorlagen) -->
          <div class="flex-1 overflow-y-auto p-2 space-y-3">
            
            <!-- Lade-Status -->
            ${isSchemaLoading ? `
              <div class="p-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)] space-y-2">
                <i data-lucide="refresh-cw" class="w-5 h-5 mx-auto animate-spin tone-warning-fg"></i>
                <div>Lade Datenbank-Objekte...</div>
              </div>
            ` : schemaError ? `
              <div class="p-3 rounded-lg tone-danger-bg border tone-danger-bd tone-danger-fg text-xs space-y-2">
                <div class="font-bold flex items-center space-x-1">
                  <i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i>
                  <span>Verbindungsfehler</span>
                </div>
                <div class="font-mono text-[10px] break-words">${escapeHtml(schemaError)}</div>
                <button class="btn-wizard-refresh-schema px-2 py-1 rounded tone-danger-bg-strong hover-tone-danger-bg-strong tone-danger-fg font-semibold text-[10px] transition-colors" data-id="${escapeHtml(activeConnId)}">
                  Erneut versuchen
                </button>
              </div>
            ` : `
              <!-- 1. TABELLEN ORDNER -->
              <div class="space-y-1">
                <div class="btn-toggle-tables flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer text-xs font-semibold text-[var(--text-main)] transition-colors">
                  <div class="flex items-center space-x-1.5">
                    <i data-lucide="${expandedTables ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5 text-[var(--text-muted)]"></i>
                    <i data-lucide="folder" class="w-3.5 h-3.5 tone-warning-fg"></i>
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
                              <i data-lucide="table" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
                              <span class="font-mono text-xs font-medium text-[var(--text-main)] truncate btn-wizard-pick-object" data-name="${escapeHtml(t)}" title="Klicken: In Editor übernehmen">${escapeHtml(t)}</span>
                            </div>
                            
                            <div class="flex items-center space-x-1 shrink-0">
                              <span class="text-[10px] font-mono text-[var(--text-muted)] bg-[var(--bg-elevated)] px-1 rounded">${cols.length}</span>
                              <button class="btn-wizard-pick-object opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded tone-warning-bg-strong hover-tone-warning-bg-strong tone-warning-fg font-mono text-[9px] font-bold transition-all" data-name="${escapeHtml(t)}" title="SELECT * ausführen">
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
                                    <span class="${c.primary_key ? 'tone-warning-fg font-bold' : 'text-[var(--text-main)]'} truncate" title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</span>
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
                    <i data-lucide="eye" class="w-3.5 h-3.5 tone-info-fg"></i>
                    <span>Views</span>
                  </div>
                  <span class="text-[10px] font-mono text-[var(--text-muted)] bg-[var(--bg-elevated)] px-1.5 py-0.2 rounded border border-[var(--border-color)]">${views.length}</span>
                </div>

                ${expandedViews && views.length > 0 ? `
                  <div class="pl-4 space-y-0.5 border-l border-[var(--border-color)]/60 ml-3.5 mt-0.5">
                    ${views.map(v => `
                      <div class="group flex items-center justify-between px-2 py-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer transition-colors text-xs btn-wizard-pick-object" data-name="${escapeHtml(v)}">
                        <div class="flex items-center space-x-1.5 truncate">
                          <i data-lucide="eye" class="w-3 h-3 tone-info-fg"></i>
                          <span class="font-mono text-xs text-[var(--text-main)] truncate">${escapeHtml(v)}</span>
                        </div>
                        <button class="opacity-0 group-hover:opacity-100 px-1 py-0.5 rounded tone-info-bg-strong tone-info-fg font-mono text-[9px]">SELECT</button>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>

              <!-- 3. QUICK ABFRAGE-VORLAGEN -->
              <div class="pt-2 border-t border-[var(--border-color)] space-y-1.5">
                <span class="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center space-x-1">
                  <i data-lucide="sparkles" class="w-3 h-3 tone-warning-fg"></i>
                  <span>SQL-Vorlagen & Snippets</span>
                </span>

                <div class="space-y-1">
                  <button class="btn-sql-template w-full text-left px-2 py-1.5 rounded-lg border border-[var(--border-color)] hover-tone-warning-bd bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] transition-all flex flex-col space-y-0.5" data-template="join_customers_orders">
                    <span class="text-xs font-semibold tone-warning-fg">⚡ 1:n Join (Kunden & Bestellungen)</span>
                    <span class="text-[10px] text-[var(--text-muted)]">Kombiniert Kundenstammdaten mit 10.000 Orders</span>
                  </button>

                  <button class="btn-sql-template w-full text-left px-2 py-1.5 rounded-lg border border-[var(--border-color)] hover-tone-warning-bd bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] transition-all flex flex-col space-y-0.5" data-template="customers_limit">
                    <span class="text-xs font-semibold text-[var(--text-main)]">📋 Kunden-Stammdaten (Top 1000)</span>
                    <span class="text-[10px] text-[var(--text-muted)]">SELECT id, customer_number, email, country</span>
                  </button>

                  <button class="btn-sql-template w-full text-left px-2 py-1.5 rounded-lg border border-[var(--border-color)] hover-tone-warning-bd bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] transition-all flex flex-col space-y-0.5" data-template="orders_by_status">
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
                <button id="btn-wizard-run-preview" class="px-3.5 py-1.5 rounded-lg tone-warning-solid hover-tone-warning-bg-strong text-black font-bold text-xs flex items-center space-x-1.5 shadow-sm transition-all active:scale-95 ${isPreviewLoading ? 'opacity-50 pointer-events-none' : ''}">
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
                class="hidden w-full h-full bg-transparent tone-warning-fg font-mono text-xs p-2 focus:outline-none leading-relaxed resize-none border-0 select-text"
                placeholder="-- Schreibe hier deine SQL-Query oder wähle links eine Tabelle/Vorlage aus&#10;SELECT * FROM customers LIMIT 1000;"
                spellcheck="false"
              >${escapeHtml(defaultQuery)}</textarea>
            </div>
          </div>

          <!-- UNTERE HÄLFTE: ERGEBNIS-GRID & STATUS -->
          <div class="flex-1 flex flex-col min-h-0 bg-[var(--bg-surface)] overflow-hidden">
            ${isPreviewLoading ? `
              <div class="h-full flex flex-col items-center justify-center p-8 space-y-3">
                <i data-lucide="refresh-cw" class="w-8 h-8 animate-spin tone-warning-fg"></i>
                <div class="text-xs font-semibold text-[var(--text-main)]">Führe SQL-Abfrage aus...</div>
                <p class="text-[11px] text-[var(--text-muted)] font-mono">Lade Daten aus ${escapeHtml(activeConn?.name || 'Datenbank')}</p>
              </div>
            ` : previewData ? renderSqlPreviewTable(previewData) : `
              <div class="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
                <div class="w-12 h-12 rounded-xl tone-warning-bg tone-warning-fg flex items-center justify-center border tone-warning-bd shadow-inner">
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
                      <input type="radio" name="wizard_target_mode" value="current" ${targetMode === 'current' ? 'checked' : ''} class="tone-success-fg cursor-pointer" />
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
                    <input type="radio" name="wizard_target_mode" value="new" ${targetMode === 'new' || !pool ? 'checked' : ''} class="tone-success-fg cursor-pointer" />
                    <span class="font-semibold text-xs text-[var(--text-main)]">Als neue Tabelle:</span>
                  </label>

                  <input 
                    id="wizard-input-new-pool-name" 
                    type="text" 
                    value="${escapeHtml(newPoolName || (tables.length > 0 ? `${tables[0]}_pool` : 'sql_data_pool'))}" 
                    placeholder="Name der neuen Tabelle..." 
                    class="bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2.5 py-1 text-xs tone-success-fg font-mono font-bold focus:outline-none focus-tone-success-bd w-52 transition-opacity ${targetMode === 'current' && pool ? 'opacity-40 pointer-events-none' : ''}"
                    title="Geben Sie hier den Namen der neuen Tabelle ein"
                  />
                </div>

              </div>

            </div>

            <!-- Import Button -->
            <button id="btn-wizard-execute-import" class="px-5 py-2 rounded-lg tone-success-solid hover-tone-success-solid text-white font-bold text-xs flex items-center space-x-2 shadow-lg transition-all active:scale-95 ${isImporting ? 'opacity-50 pointer-events-none' : ''}">
              <i data-lucide="${isImporting ? 'refresh-cw' : 'download'}" class="w-4 h-4 ${isImporting ? 'animate-spin' : ''}"></i>
              <span>💾 In Testdaten-Pool übernehmen (Redis)</span>
            </button>
          </div>

        </main>

      </div>

    </div>
  `;
}


