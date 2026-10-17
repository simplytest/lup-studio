function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function renderHarCatalogModalTemplate({
  catalogItems = [],
  searchQuery = '',
  loading = false,
  error = null
}) {
  const safeQuery = escapeHtml(searchQuery);

  return `
    <div id="har-catalog-modal-overlay" class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fadeIn">
      <div class="relative w-full max-w-4xl max-h-[85vh] flex flex-col rounded-2xl bg-[#1e222b] border border-gray-700/60 shadow-2xl overflow-hidden">
        
        <!-- HEADER -->
        <div class="flex items-center justify-between px-6 py-4 border-b border-gray-800 bg-[#181b22]">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 font-bold text-base shadow-inner">
              📋
            </div>
            <div>
              <h2 class="text-base font-semibold text-white tracking-wide">Server-Bibliothek (HAR-Aufnahmen)</h2>
              <p class="text-xs text-gray-400">Zentrale Aufnahmen auf diesem Server – sekundenschnell per Referenz in deinen Workspace verknüpfen.</p>
            </div>
          </div>
          <button id="btn-close-har-catalog" class="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-white hover:bg-gray-800/80 transition-colors">
            ✕
          </button>
        </div>

        <!-- SEARCH BAR & STATS -->
        <div class="px-6 py-3 bg-[#16181f] border-b border-gray-800/80 flex items-center justify-between gap-4">
          <div class="relative flex-1 max-w-md">
            <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-500 text-xs">
              🔍
            </span>
            <input 
              type="text" 
              id="har-catalog-search-input" 
              value="${safeQuery}"
              placeholder="Aufnahmen nach Name oder Domain filtern..."
              class="w-full pl-8 pr-4 py-1.5 bg-[#12141a] border border-gray-700/80 rounded-lg text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>
          <div class="text-xs text-gray-400">
            ${catalogItems ? `${catalogItems.length} Aufnahmen verfügbar` : ''}
          </div>
        </div>

        <!-- CONTENT LIST -->
        <div class="flex-1 overflow-y-auto p-6 space-y-3 bg-[#1a1d24]">
          ${loading ? `
            <div class="flex flex-col items-center justify-center py-16 text-gray-400">
              <div class="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mb-3"></div>
              <p class="text-sm">Scanne Server-Bibliothek nach Aufnahmen...</p>
            </div>
          ` : error ? `
            <div class="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
              Fehler beim Laden der Server-Bibliothek: ${escapeHtml(error)}
            </div>
          ` : catalogItems.length === 0 ? `
            <div class="flex flex-col items-center justify-center py-16 text-center text-gray-500">
              <div class="text-4xl mb-3">📭</div>
              <p class="text-sm font-medium text-gray-400 mb-1">Keine Aufnahmen gefunden</p>
              <p class="text-xs max-w-sm text-gray-500">Es wurden keine HAR-Dateien auf dem Server gefunden, die deinen Filterkriterien entsprechen.</p>
            </div>
          ` : `
            <div class="space-y-2">
              ${catalogItems.map(item => renderCatalogItem(item)).join('')}
            </div>
          `}
        </div>

        <!-- FOOTER -->
        <div class="px-6 py-3 border-t border-gray-800 bg-[#181b22] flex items-center justify-between text-xs text-gray-400">
          <div class="flex items-center gap-2">
            <span class="inline-block w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>Single Source of Truth: Dateiinhalte verbleiben auf dem Server und werden nicht redundant in DB-Blobs dupliziert.</span>
          </div>
          <button id="btn-close-har-catalog-footer" class="px-4 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium transition-colors">
            Schließen
          </button>
        </div>

      </div>
    </div>
  `;
}

function renderCatalogItem(item) {
  const safeName = escapeHtml(item.file_name);
  const safeDisplay = escapeHtml(item.display_name || item.file_name);
  const safeSize = escapeHtml(item.size_formatted || '0 B');
  const safeProject = escapeHtml(item.source_project || 'Server');
  const safeHash = escapeHtml(item.sha256_hash ? item.sha256_hash.substring(0, 10) + '...' : '');
  const refCount = item.ref_count || 1;
  const isLinked = !!item.is_linked_in_current_project;

  return `
    <div class="flex items-center justify-between p-3.5 rounded-xl bg-[#212530] border border-gray-700/50 hover:border-gray-600/80 transition-all">
      <div class="flex items-center gap-3.5 min-w-0 flex-1">
        <div class="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 text-lg flex-shrink-0">
          📦
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 flex-wrap mb-1">
            <span class="font-medium text-sm text-gray-100 truncate">${safeDisplay}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              ${safeSize}
            </span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-800 text-gray-400 border border-gray-700">
              ${refCount > 1 ? `In ${refCount} Skripten / Projekten` : '1 Referenz'}
            </span>
          </div>
          <div class="flex items-center gap-3 text-[11px] text-gray-400 flex-wrap">
            <span class="flex items-center gap-1">
              <span>📁 Projekt:</span>
              <span class="text-gray-300">${safeProject}</span>
            </span>
            ${safeHash ? `
              <span class="flex items-center gap-1 font-mono text-[10px] text-gray-500">
                <span>Hash:</span>
                <span>${safeHash}</span>
              </span>
            ` : ''}
          </div>
        </div>
      </div>

      <div class="flex-shrink-0 ml-4">
        ${isLinked ? `
          <button disabled class="px-3.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium cursor-default flex items-center gap-1.5">
            <span>✓</span>
            <span>Bereits im Workspace</span>
          </button>
        ` : `
          <button 
            data-link-har="${safeName}"
            data-disk-path="${escapeHtml(item.source_disk_path || '')}"
            data-hash="${escapeHtml(item.sha256_hash || '')}"
            class="btn-link-catalog-har px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium shadow-sm transition-all flex items-center gap-1.5 active:scale-95"
          >
            <span>＋</span>
            <span>Zu Workspace hinzufügen</span>
          </button>
        `}
      </div>
    </div>
  `;
}
