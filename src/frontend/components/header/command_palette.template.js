/**
 * command_palette.template.js
 * Reine Template-Funktionen für die VS-Code-Style Befehls- & Schnellsuche-Palette.
 * Strikte Clean-Code-Trennung: Reines HTML, keine DOM-Zugriffe, keine Event-Listener.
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

export function renderCommandPaletteTemplate({
  isOpen = false,
  query = '',
  activeCategory = null,
  results = [],
  selectedIndex = 0,
  categories = []
}) {
  if (!isOpen) return '';

  return `
    <!-- MODAL OVERLAY BACKDROP (Direkt unter dem Header platziert) -->
    <div id="command-palette-backdrop" class="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex justify-center items-start pt-11 px-4 select-none animate-in fade-in duration-150">
      
      <!-- PALETTE CONTAINER (VS Code Style) -->
      <div id="command-palette-modal" class="w-full max-w-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg shadow-2xl overflow-hidden flex flex-col text-[var(--text-main)] text-xs font-sans">
        
        <!-- INPUT HEADER -->
        <div class="px-3.5 py-2.5 border-b border-[var(--border-color)] flex items-center space-x-2.5 bg-[var(--bg-elevated)]">
          <i data-lucide="search" class="w-4 h-4 text-indigo-500 shrink-0"></i>
          
          ${activeCategory ? `
            <span class="badge text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 shrink-0 flex items-center gap-1 font-semibold">
              <span>${escapeHtml(activeCategory.prefix)}</span>
              <button id="btn-palette-clear-category" class="hover:text-indigo-200 cursor-pointer ml-0.5 font-bold" title="Kategorie aufheben">×</button>
            </span>
          ` : ''}

          <input 
            id="command-palette-input"
            type="text"
            class="flex-1 bg-transparent border-none text-[var(--text-main)] text-xs sm:text-sm placeholder-[var(--text-muted)] focus:outline-none"
            placeholder="${activeCategory ? escapeHtml(activeCategory.name) + ' durchsuchen...' : 'Skripte, Agenten, Tasks suchen oder : für Kategorien...'}"
            value="${escapeHtml(query)}"
            autocomplete="off"
            spellcheck="false"
          />

          <kbd class="font-mono text-[10px] text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-color)] px-1.5 py-0.5 rounded shrink-0">ESC</kbd>
        </div>

        <!-- QUICK CATEGORY CHIPS (HINT BAR) -->
        <div class="px-3 py-1.5 bg-[var(--bg-surface)] border-b border-[var(--border-color)] flex items-center space-x-1.5 overflow-x-auto text-[11px] text-[var(--text-muted)]">
          <span class="text-[10px] uppercase font-semibold text-[var(--text-muted)] mr-1 shrink-0">Filter:</span>
          ${categories.map(cat => {
            const isActive = activeCategory && activeCategory.id === cat.id;
            return `
              <button 
                class="btn-palette-category-chip px-2 py-0.5 rounded border transition-colors cursor-pointer shrink-0 flex items-center space-x-1 ${
                  isActive 
                    ? 'bg-indigo-600 text-white border-indigo-500 font-semibold shadow-xs' 
                    : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border-[var(--border-color)]'
                }"
                data-category-id="${escapeHtml(cat.id)}"
                data-category-prefix="${escapeHtml(cat.prefix)}"
                title="${escapeHtml(cat.description)}"
              >
                <i data-lucide="${escapeHtml(cat.icon)}" class="w-3 h-3 ${isActive ? 'text-white' : 'text-indigo-400'}"></i>
                <span class="font-mono text-[10px] ${isActive ? 'text-white' : 'text-indigo-400 font-bold'}">${escapeHtml(cat.prefix)}</span>
                <span>${escapeHtml(cat.name)}</span>
              </button>
            `;
          }).join('')}
        </div>

        <!-- RESULTS LIST -->
        <div id="command-palette-results" class="max-h-[380px] overflow-y-auto divide-y divide-[var(--border-color)] py-1 bg-[var(--bg-surface)]">
          ${results.length === 0 ? `
            <div class="px-6 py-10 text-center text-[var(--text-muted)]">
              <i data-lucide="search-x" class="w-8 h-8 mx-auto mb-2 opacity-50"></i>
              <div class="text-sm font-medium text-[var(--text-main)]">Keine passenden Treffer gefunden</div>
              <div class="text-xs text-[var(--text-muted)] mt-1">Tippe <kbd class="px-1 py-0.2 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] font-mono text-[10px]">:</kbd> für eine Liste aller Kategorien</div>
            </div>
          ` : results.map((item, idx) => {
            const isSelected = idx === selectedIndex;
            return `
              <div 
                class="palette-result-item px-3.5 py-2 cursor-pointer flex items-center justify-between transition-colors ${
                  isSelected 
                    ? 'bg-indigo-600 text-white' 
                    : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)]'
                }"
                data-result-index="${idx}"
              >
                <!-- LINKS: Icon + Titel + Subtitle -->
                <div class="flex items-center space-x-2.5 min-w-0 flex-1">
                  <div class="w-6 h-6 rounded flex items-center justify-center shrink-0 ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-[var(--bg-elevated)] border border-[var(--border-color)] ' + (item.iconColor || 'text-indigo-400')
                  }">
                    <i data-lucide="${escapeHtml(item.icon || 'file')}" class="w-3.5 h-3.5"></i>
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="font-medium truncate ${isSelected ? 'text-white font-semibold' : 'text-[var(--text-main)]'}">
                      ${escapeHtml(item.title)}
                    </div>
                    ${item.subtitle ? `
                      <div class="text-[11px] truncate ${isSelected ? 'text-indigo-100' : 'text-[var(--text-muted)]'}">
                        ${escapeHtml(item.subtitle)}
                      </div>
                    ` : ''}
                  </div>
                </div>

                <!-- RECHTS: Kategorie-Badge & Shortcut/Info -->
                <div class="flex items-center space-x-2 shrink-0 ml-3">
                  ${item.badge ? `
                    <span class="badge text-[10px] font-mono px-1.5 py-0.2 rounded ${
                      isSelected 
                        ? 'bg-indigo-800 text-white border-white/20' 
                        : (item.badgeClass || 'bg-[var(--bg-elevated)] text-[var(--text-main)] border-[var(--border-color)]')
                    }">
                      ${escapeHtml(item.badge)}
                    </span>
                  ` : ''}
                  <span class="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded ${
                    isSelected 
                      ? 'bg-white/20 text-white' 
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-color)]'
                  }">
                    ${escapeHtml(item.categoryLabel)}
                  </span>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <!-- FOOTER: KEYBOARD HINTS -->
        <div class="px-3.5 py-1.5 bg-[var(--bg-elevated)] border-t border-[var(--border-color)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <div class="flex items-center space-x-3">
            <span><kbd class="font-mono text-[9px] bg-[var(--bg-surface)] border border-[var(--border-color)] px-1 rounded text-[var(--text-main)]">↑</kbd><kbd class="font-mono text-[9px] bg-[var(--bg-surface)] border border-[var(--border-color)] px-1 rounded ml-0.5 text-[var(--text-main)]">↓</kbd> Navigieren</span>
            <span><kbd class="font-mono text-[9px] bg-[var(--bg-surface)] border border-[var(--border-color)] px-1 rounded text-[var(--text-main)]">↵</kbd> Öffnen</span>
            <span><kbd class="font-mono text-[9px] bg-[var(--bg-surface)] border border-[var(--border-color)] px-1 rounded text-[var(--text-main)]">ESC</kbd> Schließen</span>
          </div>
          <div class="hidden sm:block">
            <span>Tippe <span class="font-mono font-bold text-indigo-500">:</span> für Schnellkategorien</span>
          </div>
        </div>

      </div>
    </div>
  `;
}
