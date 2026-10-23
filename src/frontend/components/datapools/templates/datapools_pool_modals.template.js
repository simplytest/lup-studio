import { escapeHtml } from '../../../utils/html.js';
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
            <i data-lucide="${isFixed ? 'align-justify' : (isTsv ? 'table' : 'file-spreadsheet')}" class="w-4 h-4 ${isFixed ? 'tone-accent-fg' : (isTsv ? 'tone-info-fg' : 'tone-success-fg')}"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]" id="import-modal-title">${escapeHtml(titleText)}</h3>
          </div>
          <button class="btn-close-modal text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form id="form-import-csv" class="p-5 space-y-4 text-xs">
          <!-- Format-Umschalter: CSV / TSV / Feste Breite -->
          <div class="p-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] flex items-center space-x-1" id="import-format-selector">
            <button type="button" class="btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all ${isCsv ? 'tone-success-solid text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-format="csv">CSV</button>
            <button type="button" class="btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all ${isTsv ? 'tone-info-solid text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-format="tsv">TSV</button>
            <button type="button" class="btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all ${isFixed ? 'tone-accent-solid text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-format="fixed_width">Feste Breite</button>
            <input type="hidden" name="active_format" id="input-active-format" value="${escapeHtml(initialFormat)}" />
          </div>

          <!-- Ziel-Auswahl: In bestehende Tabelle oder Neue Tabelle -->
          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2">
            <div class="font-bold text-[10px] uppercase text-[var(--text-muted)]">Import-Ziel</div>
            <div class="grid grid-cols-2 gap-3">
              <label class="flex items-center space-x-2 cursor-pointer p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <input type="radio" name="target_choice" value="existing" ${pool ? 'checked' : 'disabled'} class="tone-primary-fg focus:ring-0" />
                <div>
                  <span class="font-semibold text-xs text-[var(--text-main)]">Bestehende Tabelle</span>
                  <p class="text-[10px] text-[var(--text-muted)] truncate">${currentPoolName || 'Keine ausgewählt'}</p>
                </div>
              </label>

              <label class="flex items-center space-x-2 cursor-pointer p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <input type="radio" name="target_choice" value="new" ${!pool ? 'checked' : ''} class="tone-primary-fg focus:ring-0" />
                <div>
                  <span class="font-semibold text-xs tone-success-fg">Neue Tabelle anlegen</span>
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
                  class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-success-bd"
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
              class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-accent-bd"
            />
            <p class="text-[10px] text-[var(--text-muted)]">
              Geben Sie die Breiten der Spalten kommagetrennt ein oder lassen Sie das Feld leer für automatische Erkennung anhand von Mehrfach-Leerzeichen.
            </p>
          </div>

          <!-- Modus: Append vs. Drop & Header Checkbox -->
          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3">
            <div class="grid grid-cols-2 gap-3">
              <label class="flex items-center space-x-2 cursor-pointer p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <input type="radio" name="import_mode" value="append" checked class="tone-primary-fg focus:ring-0" />
                <div>
                  <span class="font-semibold text-xs text-[var(--text-main)]">Anhängen (Append)</span>
                  <p class="text-[10px] text-[var(--text-muted)]">Bestehendes bleibt erhalten.</p>
                </div>
              </label>

              <label class="flex items-center space-x-2 cursor-pointer p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <input type="radio" name="import_mode" value="drop" class="tone-primary-fg focus:ring-0" />
                <div>
                  <span class="font-semibold text-xs tone-danger-fg">Vorher leeren (Drop)</span>
                  <p class="text-[10px] text-[var(--text-muted)]">Ersetzt alle Werte.</p>
                </div>
              </label>
            </div>

            <!-- User-Vorgabe: Checkbox Spaltennamen in Zeile 1 -->
            <label class="flex items-center space-x-2 cursor-pointer pt-1 text-xs">
              <input type="checkbox" id="checkbox-has-header" name="has_header" checked class="rounded border-[var(--border-color)] tone-primary-fg focus:ring-0" />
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
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded p-2 text-xs font-mono text-[var(--text-main)] focus:outline-none focus-tone-primary-bd"
            ></textarea>
            <div class="flex items-center space-x-1.5 text-[10px] tone-success-fg">
              <i data-lucide="check-circle" class="w-3 h-3"></i>
              <span>Automatische Filterung: Leere Werte ("" oder Whitespace) werden strikt herausgefiltert.</span>
            </div>
          </div>

          <div class="pt-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2">
            <button type="button" class="btn-close-modal px-3 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium">Abbrechen</button>
            <button type="submit" class="btn px-4 py-1.5 rounded tone-primary-solid hover-tone-primary-solid text-white font-medium shadow-sm">Import starten</button>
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
            <i data-lucide="table" class="w-4 h-4 tone-success-fg"></i>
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
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-success-bd"
            />
          </div>

          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Sichtbarkeit / Scope</label>
            <select name="scope" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus-tone-success-bd">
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
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-success-bd"
            />
          </div>

          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Redis-Instanz</label>
            <select name="instance_id" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-success-bd">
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
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-success-bd"
            ></textarea>
          </div>

          <div class="pt-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2">
            <button type="button" class="btn-close-modal px-3 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium">Abbrechen</button>
            <button type="submit" class="btn px-4 py-1.5 rounded tone-success-solid hover-tone-success-solid text-white font-medium shadow-sm">Tabelle anlegen</button>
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
            <i data-lucide="columns" class="w-4 h-4 tone-success-fg"></i>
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
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-success-bd"
            />
          </div>

          <div>
            <label class="block font-bold text-[var(--text-muted)] uppercase text-[10px] mb-1">Typ & Verwendung</label>
            <select name="data_type" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus-tone-success-bd">
              <option value="reusable" selected>Reusable (Standard String / Wiederverwendbar)</option>
              <option value="unique">Unique (Standard String / Einweg atomar verbrannt)</option>
              <option value="virtual">Virtuell (On-the-fly Generator)</option>
            </select>
          </div>

          <div class="pt-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2">
            <button type="button" class="btn-close-modal px-3 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium">Abbrechen</button>
            <button type="submit" class="btn px-4 py-1.5 rounded tone-success-solid hover-tone-success-solid text-white font-medium shadow-sm">Spalte einfügen</button>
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
            <i data-lucide="edit-2" class="w-4 h-4 tone-info-fg"></i>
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
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-info-bd"
            />
          </div>

          <div class="pt-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2">
            <button type="button" class="btn-close-modal px-3 py-1.5 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] font-medium">Abbrechen</button>
            <button type="submit" class="btn px-4 py-1.5 rounded tone-info-solid hover-tone-info-solid text-white font-medium shadow-sm">Speichern</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * 10. MODAL: TABELLE UMBENENNEN
 */
export function renderRenamePoolModalTemplate({ pool }) {
  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2.5">
            <div class="p-1.5 rounded-lg tone-success-bg tone-success-fg border tone-success-bd">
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
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus-tone-success-bd font-mono"
              placeholder="z. B. customer_orders"
            />
          </div>

          <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] space-y-1">
            <span class="font-semibold tone-success-fg flex items-center space-x-1">
              <i data-lucide="info" class="w-3.5 h-3.5"></i>
              <span>Automatische Redis-Migration</span>
            </span>
            <p>Alle Spalten-Schlüssel (Master & Prod) werden in Redis automatisch auf den neuen Tabellennamen migriert.</p>
          </div>
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end space-x-2">
          <button class="btn-close-modal px-4 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] font-medium">Abbrechen</button>
          <button id="btn-submit-rename-pool" class="px-4 py-1.5 rounded tone-success-solid hover-tone-success-solid text-white font-medium flex items-center space-x-1.5" data-pool-id="${escapeHtml(pool ? pool.id : '')}">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Umbenennen</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

