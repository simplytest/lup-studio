import { escapeHtml } from '../../../utils/html.js';

/**
 * Masks plaintext credentials inside a database connection URL for safe UI rendering.
 */
export function maskConnectionUrl(url) {
  return String(url ?? '')
    .replace(/:\/\/([^:@/\s]*):([^\s/]+)@/, '://$1:****@')
    .replace(/\b(password|pwd)=([^&\s;'"`]+)/gi, '$1=****');
}

/**
 * 11. Database connections modal (connect strings).
 */
export function renderDbConnectionsModalTemplate({ connections = [], testResult = null }) {
  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2.5">
            <div class="p-1.5 rounded-lg tone-primary-bg tone-primary-fg border tone-primary-bd">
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
                  <div class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between group hover-tone-primary-bd transition-colors">
                    <div class="space-y-0.5 truncate pr-2">
                      <div class="flex items-center space-x-2">
                        <span class="font-bold text-[var(--text-main)]">${escapeHtml(c.name)}</span>
                        <span class="px-1.5 py-0.2 rounded tone-primary-bg tone-primary-fg border tone-primary-bd text-[9px] font-mono uppercase">${escapeHtml(c.db_type)}</span>
                      </div>
                      <div class="font-mono text-[10px] text-[var(--text-muted)] truncate">${escapeHtml(maskConnectionUrl(c.connection_url))}</div>
                    </div>
                    <div class="flex items-center space-x-1.5 shrink-0">
                      <button class="btn-test-conn-item px-2 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] tone-success-fg border tone-success-bd text-[11px] flex items-center space-x-1 transition-colors" data-conn-id="${escapeHtml(c.id)}" title="Verbindung testen">
                        <i data-lucide="zap" class="w-3 h-3"></i>
                        <span>Testen</span>
                      </button>
                      <button class="btn-delete-conn-item p-1 rounded hover-tone-danger-bg-strong text-[var(--text-muted)] hover-tone-danger-fg transition-colors" data-conn-id="${escapeHtml(c.id)}" title="Verbindung löschen">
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
              <i data-lucide="plus-circle" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span>Neue Verbindung anlegen</span>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-2">
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--text-muted)]">Profilname</label>
                <input id="input-new-conn-name" type="text" placeholder="z. B. Shop PostgreSQL" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-primary-bd" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--text-muted)]">Datenbanktyp</label>
                <select id="select-new-conn-type" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-primary-bd font-mono">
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
                <input id="input-new-conn-desc" type="text" placeholder="z. B. Staging Umgebung" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-primary-bd" />
              </div>
            </div>

            <div class="space-y-1">
              <label class="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                <span>Connection String / URL</span>
                <span class="text-[10px] text-[var(--text-subtle)] font-mono">postgresql://user:pass@host:5432/db</span>
              </label>
              <input id="input-new-conn-url" type="password" autocomplete="new-password" placeholder="postgresql://user:secret@localhost:5432/shopdb" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-primary-bd font-mono" />
            </div>

            <div class="flex items-center justify-between pt-1">
              <button id="btn-test-new-conn" class="px-3 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] tone-success-fg border tone-success-bd text-xs font-medium flex items-center space-x-1 transition-colors">
                <i data-lucide="zap" class="w-3.5 h-3.5"></i>
                <span>Verbindung testen</span>
              </button>
              <button id="btn-save-new-conn" class="px-4 py-1.5 rounded tone-primary-solid hover-tone-primary-solid text-white text-xs font-medium flex items-center space-x-1 shadow-sm transition-colors">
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

  const resolvedConnectionId = selectedConnectionId === 'custom'
    ? 'custom'
    : (selectedConnectionId ?? (connections[0] ? connections[0].id : 'custom'));
  const selectedConnection = resolvedConnectionId !== 'custom'
    ? (connections.find(c => String(c.id) === String(resolvedConnectionId)) || null)
    : null;
  const isSavedProfile = Boolean(selectedConnection);
  const displayUrl = isSavedProfile
    ? maskConnectionUrl(selectedConnection.connection_url)
    : '';
  const inputType = isSavedProfile ? 'text' : 'password';
  const inputStateAttrs = isSavedProfile
    ? 'readonly aria-readonly="true"'
    : 'autocomplete="new-password"';
  const inputStateClasses = isSavedProfile ? ' opacity-75 cursor-not-allowed' : '';

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-4xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[90vh]">
        <!-- Modal Header -->
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2.5">
            <div class="p-1.5 rounded-lg tone-warning-bg tone-warning-fg border tone-warning-bd">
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
          <!-- 1. Connection selection and connect string -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)]">
            <div class="space-y-1">
              <label class="text-[11px] font-bold text-[var(--text-muted)]">DB-Verbindungsprofil</label>
              <select id="select-sql-connection" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-warning-bd font-mono">
                ${connections.map(c => `
                  <option value="${escapeHtml(c.id)}" ${String(c.id) === String(resolvedConnectionId) ? 'selected' : ''}>
                    ${escapeHtml(c.name)} (${escapeHtml(c.db_type)})
                  </option>
                `).join('')}
                <option value="custom" ${!isSavedProfile ? 'selected' : ''}>-- Eigener Connection-String --</option>
              </select>
            </div>

            <div class="space-y-1 md:col-span-2">
              <label class="text-[11px] font-bold text-[var(--text-muted)] flex items-center justify-between">
                <span>Connect String (SQLAlchemy URL)</span>
                <button id="btn-sql-test-conn" class="tone-warning-fg hover:underline flex items-center space-x-1 text-[10px]">
                  <i data-lucide="zap" class="w-3 h-3"></i>
                  <span>Verbindung testen</span>
                </button>
              </label>
              <input 
                id="input-sql-connection-url" 
                type="${inputType}" 
                value="${escapeHtml(displayUrl)}" 
                ${inputStateAttrs}
                placeholder="postgresql://user:pass@host:5432/dbname" 
                class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-warning-bd font-mono${inputStateClasses}"
              />
            </div>
            <div id="sql-conn-status-pill" class="hidden md:col-span-3 text-[11px]"></div>
          </div>

          <!-- 2. Ziel-Tabelle -->
          <div class="p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] space-y-2">
            <label class="text-[11px] font-bold text-[var(--text-muted)]">Ziel-Tabelle in luprunner TDM</label>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label class="flex items-start space-x-2 p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] cursor-pointer hover-tone-warning-bd">
                <input type="radio" name="sql_target_mode" value="current" class="mt-0.5 tone-warning-fg" ${pool ? 'checked' : 'disabled'} />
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

              <label class="flex items-start space-x-2 p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] cursor-pointer hover-tone-warning-bd">
                <input type="radio" name="sql_target_mode" value="new" class="mt-0.5 tone-warning-fg" ${!pool ? 'checked' : ''} />
                <div class="space-y-1 w-full">
                  <span class="font-medium text-[var(--text-main)]">Als neue Tabelle anlegen:</span>
                  <input 
                    id="input-sql-new-pool-name" 
                    type="text" 
                    placeholder="z. B. customer_sql_feed" 
                    class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus-tone-warning-bd font-mono"
                  />
                </div>
              </label>
            </div>
          </div>

          <!-- 3. SQL Query Editor -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-[11px] font-bold text-[var(--text-muted)] flex items-center space-x-1">
                <i data-lucide="terminal" class="w-3.5 h-3.5 tone-warning-fg"></i>
                <span>SQL-Abfrage (SELECT Statement)</span>
              </label>
              <button id="btn-sql-preview" class="px-3 py-1 rounded tone-warning-solid hover-tone-warning-bg-strong text-black font-semibold text-xs flex items-center space-x-1 shadow-sm transition-colors ${isLoading ? 'opacity-50 pointer-events-none' : ''}">
                <i data-lucide="play" class="w-3.5 h-3.5"></i>
                <span>▶ Vorschau ausführen (20 Zeilen)</span>
              </button>
            </div>
            <textarea 
              id="textarea-sql-query" 
              rows="5" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg p-3 text-xs tone-warning-fg font-mono focus:outline-none focus-tone-warning-bd leading-relaxed resize-y"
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
            <button id="btn-sql-import-execute" class="px-4 py-1.5 rounded tone-success-solid hover-tone-success-solid text-white font-medium flex items-center space-x-1.5 shadow-sm transition-colors ${isLoading ? 'opacity-50 pointer-events-none' : ''}">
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
          <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold tone-success-bg tone-success-fg border tone-success-bd">
            <i data-lucide="check" class="w-3 h-3 mr-1"></i> ${total.toLocaleString()} Zeilen geladen
          </span>
          ${duration !== null ? `
            <span class="text-[var(--text-muted)] text-[11px] flex items-center">
              <i data-lucide="clock" class="w-3 h-3 mr-1 tone-warning-fg"></i> ${duration} ms
            </span>
          ` : ''}
          <span class="text-[var(--text-muted)] text-[11px]">| ${columns.length} Spalten</span>
        </div>
        <div class="text-[11px] text-[var(--text-muted)] flex items-center space-x-2">
          <span class="w-2 h-2 rounded-full tone-success-solid"></span>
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
                    <span class="tone-warning-fg font-bold">${escapeHtml(c)}</span>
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
                    <td class="px-3 py-1 border-r border-[var(--border-color)] whitespace-nowrap max-w-xs truncate ${isNull ? 'tone-neutral-fg italic' : 'text-[var(--text-main)]'}" title="${escapeHtml(String(val ?? 'NULL'))}">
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
 * Label des Verbindungs-Test-Buttons (DB-Verbindungsliste).
 */
export function renderDbConnTestButtonLabelTemplate({ connected = false, latencyMs = null } = {}) {
  if (connected) {
    return `<i data-lucide="check" class="w-3 h-3"></i><span>OK (${Number(latencyMs)}ms)</span>`;
  }
  return '<i data-lucide="alert-circle" class="w-3 h-3"></i><span>Fehler</span>';
}

/**
 * Ergebnis-Box des "Neue Verbindung testen"-Formulars.
 */
export function renderDbConnTestResultBoxTemplate({ connected = false, message = '', latencyMs = null } = {}) {
  const msg = escapeHtml(message);
  if (connected) {
    return `<i data-lucide="check-circle" class="w-4 h-4 shrink-0"></i><span>${msg} (Latenz: ${Number(latencyMs)}ms)</span>`;
  }
  return `<i data-lucide="alert-circle" class="w-4 h-4 shrink-0 mt-0.5"></i><span class="break-all">${msg}</span>`;
}

/**
 * Status-Pill des SQL-Query-Modals.
 */
export function renderDbConnTestStatusPillTemplate({ connected = false, message = '', latencyMs = null } = {}) {
  const msg = escapeHtml(message);
  if (connected) {
    return `<i data-lucide="check-circle" class="w-3.5 h-3.5"></i><span>${msg} (${Number(latencyMs)}ms)</span>`;
  }
  return `<i data-lucide="alert-circle" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i><span class="break-all">${msg}</span>`;
}

/**
 * Renders a reusable Lucide icon and escaped label fragment for datapool action buttons.
 */
export function renderIconLabelButtonTemplate({
  icon = 'info',
  label = '',
  iconClass = 'w-3.5 h-3.5',
  labelClass = ''
} = {}) {
  const safeIcon = escapeHtml(icon);
  const safeIconClass = escapeHtml(iconClass);
  const safeLabel = escapeHtml(label);
  const labelClassAttr = labelClass ? ` class="${escapeHtml(labelClass)}"` : '';
  return `<i data-lucide="${safeIcon}" class="${safeIconClass}"></i><span${labelClassAttr}>${safeLabel}</span>`;
}



