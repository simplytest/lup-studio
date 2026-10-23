import { escapeHtml } from '../../../utils/html.js';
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
      ? 'tone-success-bg tone-success-bd tone-success-fg'
      : 'tone-danger-bg tone-danger-bd tone-danger-fg'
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
            <div class="w-8 h-8 rounded-lg tone-info-bg border tone-info-bd flex items-center justify-center tone-info-fg">
              <i data-lucide="file-code" class="w-4 h-4"></i>
            </div>
            <div>
              <h2 class="text-sm font-bold text-[var(--text-main)] flex items-center space-x-2">
                <span>Lua-Skript-Bibliothek</span>
                <span class="text-[10px] font-normal font-mono px-2 py-0.5 rounded tone-info-bg tone-info-fg border tone-info-bd">Virtuelle Spalten &bull; Redis In-Memory</span>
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
              <button id="btn-lua-new-script" class="w-full btn px-3 py-1.5 rounded-lg tone-success-solid hover-tone-success-solid text-white font-semibold text-xs flex items-center justify-center space-x-1.5 shadow-sm transition-colors">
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
        ? 'tone-info-bg tone-info-bd text-[var(--text-main)] shadow-sm'
        : 'bg-[var(--bg-surface)]/60 hover:bg-[var(--bg-hover)] border-[var(--border-color)] text-[var(--text-subtle)]'
      }" 
                    data-script-id="${escapeHtml(s.id)}"
                  >
                    <div class="flex items-center justify-between mb-1">
                      <span class="font-bold text-xs truncate ${isSelected ? 'tone-info-fg' : 'text-[var(--text-main)]'}">
                        ${escapeHtml(s.display_name)}
                      </span>
                      ${s.is_builtin ? `
                        <span class="text-[9px] font-mono px-1.5 py-0.2 rounded tone-accent-bg tone-accent-fg border tone-accent-bd">Standard</span>
                      ` : `
                        <span class="text-[9px] font-mono px-1.5 py-0.2 rounded tone-success-bg tone-success-fg border tone-success-bd">Custom</span>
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
                    <i data-lucide="edit-3" class="w-4 h-4 tone-info-fg"></i>
                    <h3 class="font-bold text-xs text-[var(--text-main)]">
                      ${isNew ? 'Neue Lua-Funktion erstellen' : `Funktion: ${escapeHtml(currentScript.display_name)}`}
                    </h3>
                  </div>
                  ${currentScript?.is_builtin && !isNew ? `
                    <span class="text-[10px] tone-warning-fg tone-warning-bg border tone-warning-bd px-2 py-0.5 rounded flex items-center space-x-1">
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
                    <i data-lucide="code" class="w-4 h-4 tone-success-fg"></i>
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
                    <button id="btn-lua-apply-boilerplate" class="btn px-2.5 py-1 text-xs tone-info-bg hover-tone-info-bg-strong tone-info-fg border tone-info-bd rounded font-medium flex items-center space-x-1 transition-colors" title="Fügt die gewählte Vorlage in den Editor ein">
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
                    class="w-full h-72 font-mono text-xs p-3.5 bg-[#18181b] tone-success-fg border border-[var(--border-color)] rounded-lg leading-relaxed focus:outline-none focus-tone-info-bd shadow-inner resize-y"
                    placeholder="-- Lua Skriptcode hier eingeben..."
                  >${escapeHtml(isNew ? LUA_BOILERPLATES.counter.code : currentScript?.script_code || '')}</textarea>
                </div>
              </div>

              <!-- Live-Testbereich auf Redis Master -->
              <div class="panel p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
                <div class="flex items-center justify-between">
                  <div class="flex items-center space-x-2">
                    <i data-lucide="play-circle" class="w-4 h-4 tone-info-fg"></i>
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
                  <button id="btn-lua-run-test" class="btn px-4 py-1.5 rounded-lg tone-info-solid hover-tone-info-solid text-white font-semibold text-xs flex items-center space-x-1.5 shadow-sm transition-colors">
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
                    <button id="btn-lua-delete" class="btn px-3 py-1.5 rounded-lg tone-danger-bg hover-tone-danger-bg-strong tone-danger-fg border tone-danger-bd text-xs font-medium flex items-center space-x-1.5 transition-colors">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      <span>Skript löschen</span>
                    </button>
                  ` : ''}
                </div>

                <div class="flex items-center space-x-2">
                  <button id="btn-lua-cancel" class="btn px-4 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] text-xs font-medium transition-colors">
                    Abbrechen
                  </button>
                  <button id="btn-lua-save" class="btn px-5 py-1.5 rounded-lg tone-success-solid hover-tone-success-solid text-white font-bold text-xs flex items-center space-x-1.5 shadow-md transition-colors">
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
                <button id="btn-lua-new-script-empty" class="btn px-3 py-1.5 rounded-lg tone-success-solid hover-tone-success-solid text-white font-medium text-xs flex items-center space-x-1.5">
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
            <div class="p-1.5 rounded-lg tone-info-bg tone-info-fg border tone-info-bd">
              <i data-lucide="file-code" class="w-4 h-4"></i>
            </div>
            <div>
              <div class="flex items-center space-x-2">
                <h2 class="text-xs font-bold uppercase tracking-wider text-[var(--text-main)]">Lua-Skript-Bibliothek & Virtuelle Spalten</h2>
                <span class="px-1.5 py-0.2 rounded tone-info-bg-strong tone-info-fg border tone-info-bd text-[10px] font-mono font-semibold">Redis In-Memory</span>
              </div>
              <p class="text-[11px] text-[var(--text-muted)]">Verwalte serverseitige Redis-Lua-Generatoren, teste on-the-fly und weise sie virtuellen Spalten zu</p>
            </div>
          </div>
        </div>

        <!-- Schnellstatus -->
        <div class="flex items-center space-x-3 text-xs">
          <span class="px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[11px] font-mono text-[var(--text-muted)] flex items-center space-x-1.5">
            <span class="w-2 h-2 rounded-full tone-success-solid"></span>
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
            <button id="btn-lua-new-script" class="w-full px-3 py-1.5 rounded-lg tone-success-solid hover-tone-success-solid text-white font-semibold text-xs flex items-center justify-center space-x-1.5 shadow-sm transition-colors">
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
                  class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-info-bd"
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
                  <span class="w-2 h-2 rounded-full tone-success-solid"></span>
                  <span>Aktiv in Verwendung</span>
                </span>
                <span class="text-[9px] font-mono tone-success-bg tone-success-fg px-1.5 py-0.2 rounded border tone-success-bd">${usedScripts.length}</span>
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
        ? 'tone-info-bg tone-info-bd text-[var(--text-main)] shadow-sm'
        : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border-[var(--border-color)] text-[var(--text-main)]'
      }" 
                    data-script-id="${escapeHtml(u.id || '')}"
                    data-script-name="${escapeHtml(u.name || '')}"
                  >
                    <div class="flex items-center justify-between mb-1">
                      <span class="font-bold text-xs truncate mr-1">${escapeHtml(u.display_name || u.name)}</span>
                      <span class="text-[9px] font-semibold px-1.5 py-0.2 rounded tone-success-bg-strong tone-success-fg border tone-success-bd shrink-0">In Pool</span>
                    </div>
                    <div class="text-[10px] font-mono text-[var(--text-muted)] truncate flex items-center space-x-1">
                      <i data-lucide="database" class="w-3 h-3 tone-success-fg"></i>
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
                  <i data-lucide="book-open" class="w-3 h-3 tone-info-fg"></i>
                  <span>Bibliothek & Vorlagen</span>
                </span>
                <span class="text-[9px] font-mono bg-[var(--bg-elevated)] text-[var(--text-muted)] px-1.5 py-0.2 rounded border border-[var(--border-color)]">${filteredScripts.length}</span>
              </div>

              ${filteredScripts.map(s => {
    const isSelected = (!isNew && currentScript && currentScript.id === s.id);
    return `
                  <div 
                    class="lua-script-item p-2.5 rounded-lg cursor-pointer transition-all border ${isSelected
        ? 'tone-info-bg tone-info-bd text-[var(--text-main)] shadow-sm'
        : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border-[var(--border-color)] text-[var(--text-main)]'
      }" 
                    data-script-id="${escapeHtml(s.id)}"
                  >
                    <div class="flex items-center justify-between mb-1">
                      <span class="font-bold text-xs truncate mr-1">${escapeHtml(s.display_name)}</span>
                      ${s.is_builtin ? `
                        <span class="text-[9px] font-mono px-1 py-0.2 rounded tone-info-bg tone-info-fg border tone-info-bd shrink-0">Standard</span>
                      ` : `
                        <span class="text-[9px] font-mono px-1 py-0.2 rounded tone-primary-bg tone-primary-fg border tone-primary-bd shrink-0">Eigene</span>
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
                class="w-36 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 font-mono text-xs text-[var(--text-main)] focus:outline-none focus-tone-info-bd ${currentScript?.is_builtin && !isNew ? 'opacity-60 cursor-not-allowed' : ''}"
                title="Technischer Bezeichner der Lua-Funktion"
              />

              <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] shrink-0">Titel:</span>
              <input 
                id="input-lua-display-name" 
                type="text" 
                value="${escapeHtml(isNew ? '' : currentScript?.display_name || '')}" 
                placeholder="Anzeigename..." 
                class="w-48 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus-tone-info-bd"
                title="Anzeigename in der Benutzeroberfläche"
              />

              <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] shrink-0">Kategorie:</span>
              <input 
                id="input-lua-category" 
                type="text" 
                list="lua-categories-datalist" 
                value="${escapeHtml(isNew ? 'Generatoren' : currentScript?.category || 'Generatoren')}" 
                placeholder="Kategorie" 
                class="w-32 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus-tone-info-bd"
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
                class="flex-1 min-w-[140px] bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-main)] focus:outline-none focus-tone-info-bd"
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
              <button id="btn-lua-apply-boilerplate" class="px-2 py-1 text-xs tone-info-bg hover-tone-info-bg-strong tone-info-fg border tone-info-bd rounded font-medium flex items-center space-x-1 transition-colors cursor-pointer" title="Vorlage in Editor laden">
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
                <i data-lucide="play-circle" class="w-3.5 h-3.5 tone-info-fg"></i>
                <span class="font-bold text-[10px] uppercase tracking-wider text-[var(--text-main)]">Interaktiver Testlauf (Redis Master)</span>
              </div>
              <button id="btn-lua-run-test" class="px-3.5 py-1 rounded tone-info-solid hover-tone-info-solid text-white font-semibold text-xs flex items-center space-x-1.5 shadow-sm transition-colors active:scale-95 cursor-pointer">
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
                    class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 font-mono text-xs text-[var(--text-main)] focus:outline-none focus-tone-info-bd"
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
                    class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 font-mono text-xs text-[var(--text-main)] focus:outline-none focus-tone-info-bd"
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
                  <button id="btn-lua-delete" class="px-2.5 py-1 rounded tone-danger-bg hover-tone-danger-bg-strong tone-danger-fg border tone-danger-bd text-xs font-medium flex items-center space-x-1.5 transition-colors cursor-pointer">
                    <i data-lucide="trash-2" class="w-3 h-3"></i>
                    <span>Skript löschen</span>
                  </button>
                ` : ''}
              </div>

              <div class="flex items-center space-x-2">
                <button id="btn-lua-cancel" class="px-3 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] border border-[var(--border-color)] text-xs font-medium transition-colors cursor-pointer">
                  Abbrechen
                </button>
                <button id="btn-lua-save" class="px-4 py-1 rounded tone-success-solid hover-tone-success-solid text-white font-bold text-xs flex items-center space-x-1.5 shadow-sm transition-colors cursor-pointer active:scale-95">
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

