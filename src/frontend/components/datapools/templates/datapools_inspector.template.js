import { escapeHtml } from '../../../utils/html.js';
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
          <i data-lucide="sliders" class="w-4 h-4 tone-success-fg"></i>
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
                <i data-lucide="info" class="w-3 h-3 tone-success-fg"></i>
                <span>Spalten-Metadaten</span>
              </span>
              <span class="text-[9px] font-mono px-1.5 py-0.5 rounded border font-bold ${activeCol.data_type === 'unique' ? 'tone-danger-bg tone-danger-fg tone-danger-bd' :
        activeCol.data_type === 'virtual' ? 'tone-info-bg tone-info-fg tone-info-bd' :
          'tone-accent-bg tone-accent-fg tone-accent-bd'
      }">
                ${escapeHtml(activeCol.data_type.toUpperCase())}
              </span>
            </div>

            <!-- Name & Indikator mit Schnell-Aktionen (Inline-Edit / Umbenennen / Löschen) -->
            <div class="flex items-center justify-between gap-1.5">
              <div class="flex items-center space-x-2 min-w-0">
                <span class="w-2 h-2 rounded-full tone-success-bg-strong shrink-0"></span>
                <div class="font-mono text-sm font-bold text-[var(--text-main)] truncate" title="${escapeHtml(activeCol.column_name)}">
                  ${escapeHtml(activeCol.column_name)}
                </div>
              </div>
              <div class="flex items-center space-x-1 shrink-0">
                <button 
                  class="btn-col-rename p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover-tone-success-fg transition-colors cursor-pointer" 
                  data-pool-id="${escapeHtml(pool.id)}" 
                  data-column-name="${escapeHtml(activeCol.column_name)}"
                  title="Spalte umbenennen"
                >
                  <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                </button>
                <button 
                  class="btn-col-delete p-1 rounded hover-tone-danger-bg text-[var(--text-muted)] hover-tone-danger-fg transition-colors cursor-pointer" 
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
                <strong class="tone-success-fg text-xs font-mono">
                  ${activeCol.data_type === 'virtual' ? 'Dynamisch (on-the-fly)' : `${activeCol.total_items} Werte`}
                </strong>
              </div>

              <!-- Redis Keys -->
              <div class="p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]/60 space-y-2">
                <div>
                  <div class="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                    <span>REDIS MASTER KEY</span>
                    <button type="button" class="btn-copy-text text-[9px] tone-success-fg hover-tone-success-fg flex items-center space-x-0.5 cursor-pointer" data-copy="pool:${pool.name}:col:${activeCol.column_name}:${activeCol.data_type}" title="Key in Zwischenablage kopieren">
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
                    <button type="button" class="btn-copy-text text-[9px] tone-success-fg hover-tone-success-fg flex items-center space-x-0.5 cursor-pointer" data-copy="prod:pool:${pool.name}:col:${activeCol.column_name}:${activeCol.data_type}" title="Key in Zwischenablage kopieren">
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
                <div class="p-2.5 rounded tone-info-bg border tone-info-bd space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold tone-info-fg uppercase tracking-wider flex items-center space-x-1">
                      <i data-lucide="code" class="w-3 h-3"></i>
                      <span>Virtuelle Konfiguration</span>
                    </span>
                    <span class="text-[9px] font-mono tone-info-fg tone-info-bg-strong px-1.5 py-0.5 rounded">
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
                    class="w-full mt-1.5 px-2.5 py-1.5 rounded tone-info-bg-strong hover-tone-info-bg-strong tone-info-fg border tone-info-bd font-medium text-xs flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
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
            let bCls = 'tone-accent-bg tone-accent-fg tone-accent-bd';
            if (c.data_type === 'unique') {
              bTxt = 'U';
              bCls = 'tone-danger-bg tone-danger-fg tone-danger-bd';
            } else if (c.data_type === 'virtual') {
              bTxt = 'V';
              bCls = 'tone-info-bg tone-info-fg tone-info-bd';
            }
            return `
                <div 
                  class="btn-inspector-select-col px-2.5 py-1.5 rounded border flex items-center justify-between font-mono text-[11px] cursor-pointer transition-all ${isSel ? 'tone-success-bg-strong tone-success-bd tone-success-fg font-bold shadow-sm' : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border-[var(--border-color)]/60 text-[var(--text-main)]'}"
                  data-column-name="${escapeHtml(c.column_name)}"
                  title="Spalte '${escapeHtml(c.column_name)}' auswählen"
                >
                  <div class="flex items-center space-x-1.5 truncate">
                    <span class="w-3.5 h-3.5 flex items-center justify-center rounded text-[8px] font-bold border ${bCls}">
                      ${bTxt}
                    </span>
                    <span class="truncate">${escapeHtml(c.column_name)}</span>
                  </div>
                  <span class="text-[9px] ${isSel ? 'tone-success-fg' : 'text-[var(--text-muted)]'} shrink-0 ml-1.5">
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
            <i data-lucide="plus-circle" class="w-3.5 h-3.5 tone-success-fg"></i>
          </div>

          <form id="form-inspector-add-column" class="space-y-2.5">
            <div>
              <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Spaltenname</label>
              <input 
                name="column_name" 
                type="text" 
                required 
                placeholder="z. B. account_id, token, zipcode" 
                class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-success-bd"
              />
            </div>

            <div>
              <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Typ & Verwendung</label>
              <select id="inspector-select-col-type" name="data_type" class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-success-bd">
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
                    <button type="button" id="btn-inspector-open-lua-library" class="text-[9px] tone-info-fg hover:underline flex items-center space-x-0.5 cursor-pointer">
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

            <button type="submit" class="w-full btn px-3 py-1.5 rounded tone-success-solid hover-tone-success-solid text-white font-medium shadow-sm flex items-center justify-center space-x-1.5 transition-colors cursor-pointer">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Spalte hinzufügen</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  `;
}

