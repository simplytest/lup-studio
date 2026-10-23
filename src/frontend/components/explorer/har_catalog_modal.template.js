import { escapeHtml } from '../../utils/html.js';

export function renderHarCatalogModalTemplate({
  catalogItems = [],
  searchQuery = '',
  loading = false,
  error = null
}) {
  const safeQuery = escapeHtml(searchQuery);

  return `
    <div id="har-catalog-modal-overlay" class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fadeIn">
      <div class="relative w-full max-w-4xl max-h-[85vh] flex flex-col rounded-2xl bg-[#1e222b] border tone-neutral-bd shadow-2xl overflow-hidden">
        
        <!-- HEADER -->
        <div class="flex items-center justify-between px-6 py-4 border-b tone-neutral-bd bg-[#181b22]">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-xl tone-primary-bg-strong border tone-primary-bd flex items-center justify-center tone-primary-fg font-bold text-base shadow-inner">
              📋
            </div>
            <div>
              <h2 class="text-base font-semibold text-white tracking-wide">Server-Bibliothek (HAR-Aufnahmen)</h2>
              <p class="text-xs tone-neutral-fg">Zentrale Aufnahmen auf diesem Server – sekundenschnell per Referenz in deinen Workspace verknüpfen.</p>
            </div>
          </div>
          <button id="btn-close-har-catalog" class="w-8 h-8 flex items-center justify-center rounded-lg tone-neutral-fg hover:text-white hover-tone-neutral-bg-strong transition-colors">
            ✕
          </button>
        </div>

        <!-- SEARCH BAR & STATS -->
        <div class="px-6 py-3 bg-[#16181f] border-b tone-neutral-bd flex items-center justify-between gap-4">
          <div class="relative flex-1 max-w-md">
            <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none tone-neutral-fg text-xs">
              🔍
            </span>
            <input 
              type="text" 
              id="har-catalog-search-input" 
              value="${safeQuery}"
              placeholder="Aufnahmen nach Name oder Domain filtern..."
              class="w-full pl-8 pr-4 py-1.5 bg-[#12141a] border tone-neutral-bd rounded-lg text-xs tone-neutral-fg-strong tone-neutral-placeholder focus:outline-none focus-tone-primary-bd transition-colors"
            />
          </div>
          <div class="text-xs tone-neutral-fg">
            ${catalogItems ? `${catalogItems.length} Aufnahmen verfügbar` : ''}
          </div>
        </div>

        <!-- CONTENT LIST -->
        <div class="flex-1 overflow-y-auto p-6 space-y-3 bg-[#1a1d24]">
          ${loading ? `
            <div class="flex flex-col items-center justify-center py-16 tone-neutral-fg">
              <div class="w-8 h-8 border-2 tone-primary-bd border-t-transparent rounded-full animate-spin mb-3"></div>
              <p class="text-sm">Scanne Server-Bibliothek nach Aufnahmen...</p>
            </div>
          ` : error ? `
            <div class="p-4 rounded-xl tone-danger-bg border tone-danger-bd tone-danger-fg text-xs">
              Fehler beim Laden der Server-Bibliothek: ${escapeHtml(error)}
            </div>
          ` : catalogItems.length === 0 ? `
            <div class="flex flex-col items-center justify-center py-16 text-center tone-neutral-fg">
              <div class="text-4xl mb-3">📭</div>
              <p class="text-sm font-medium tone-neutral-fg mb-1">Keine Aufnahmen gefunden</p>
              <p class="text-xs max-w-sm tone-neutral-fg">Es wurden keine HAR-Dateien auf dem Server gefunden, die deinen Filterkriterien entsprechen.</p>
            </div>
          ` : `
            <div class="space-y-2">
              ${catalogItems.map(item => renderCatalogItem(item)).join('')}
            </div>
          `}
        </div>

        <!-- FOOTER -->
        <div class="px-6 py-3 border-t tone-neutral-bd bg-[#181b22] flex items-center justify-between text-xs tone-neutral-fg">
          <div class="flex items-center gap-2">
            <span class="inline-block w-2 h-2 rounded-full tone-success-bg-strong"></span>
            <span>Single Source of Truth: Dateiinhalte verbleiben auf dem Server und werden nicht redundant in DB-Blobs dupliziert.</span>
          </div>
          <button id="btn-close-har-catalog-footer" class="px-4 py-1.5 rounded-lg tone-neutral-solid hover-tone-neutral-solid tone-neutral-fg-strong font-medium transition-colors">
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
    <div class="flex items-center justify-between p-3.5 rounded-xl bg-[#212530] border tone-neutral-bd hover-tone-neutral-bd transition-all">
      <div class="flex items-center gap-3.5 min-w-0 flex-1">
        <div class="w-10 h-10 rounded-xl tone-primary-bg border tone-primary-bd flex items-center justify-center tone-primary-fg text-lg flex-shrink-0">
          📦
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 flex-wrap mb-1">
            <span class="font-medium text-sm tone-neutral-fg-strong truncate">${safeDisplay}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-medium tone-primary-bg-strong tone-primary-fg border tone-primary-bd">
              ${safeSize}
            </span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-medium tone-neutral-solid tone-neutral-fg border tone-neutral-bd">
              ${refCount > 1 ? `In ${refCount} Skripten / Projekten` : '1 Referenz'}
            </span>
          </div>
          <div class="flex items-center gap-3 text-[11px] tone-neutral-fg flex-wrap">
            <span class="flex items-center gap-1">
              <span>📁 Projekt:</span>
              <span class="tone-neutral-fg-strong">${safeProject}</span>
            </span>
            ${safeHash ? `
              <span class="flex items-center gap-1 font-mono text-[10px] tone-neutral-fg">
                <span>Hash:</span>
                <span>${safeHash}</span>
              </span>
            ` : ''}
          </div>
        </div>
      </div>

      <div class="flex-shrink-0 ml-4">
        ${isLinked ? `
          <button disabled class="px-3.5 py-1.5 rounded-lg tone-success-bg-strong border tone-success-bd tone-success-fg text-xs font-medium cursor-default flex items-center gap-1.5">
            <span>✓</span>
            <span>Bereits im Workspace</span>
          </button>
        ` : `
          <button 
            data-link-har="${safeName}"
            data-disk-path="${escapeHtml(item.source_disk_path || '')}"
            data-hash="${escapeHtml(item.sha256_hash || '')}"
            class="btn-link-catalog-har px-3.5 py-1.5 rounded-lg tone-primary-solid hover-tone-primary-solid text-white text-xs font-medium shadow-sm transition-all flex items-center gap-1.5 active:scale-95"
          >
            <span>＋</span>
            <span>Zu Workspace hinzufügen</span>
          </button>
        `}
      </div>
    </div>
  `;
}
