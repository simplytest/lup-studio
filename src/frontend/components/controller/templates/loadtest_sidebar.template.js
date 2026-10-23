/** Reine Template-Funktion: Lasttest-Controller Sidebar. */
import { escapeHtml } from '../../../utils/html.js';
import { PRESET_CONFIGS } from './loadtest_presets.template.js';

/**
 * 1. SIDEBAR (Links): Szenarien-Baum & Liste
 */
export function renderLoadtestControllerSidebarTemplate({
  scenarios = [],
  selectedScenarioId = null,
  searchQuery = '',
  activeProject = null,
  presetsExpanded = true,
  scenariosExpanded = true
}) {
  const filtered = scenarios.filter(s => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (s.name || '').toLowerCase().includes(q) || (s.test_type || '').toLowerCase().includes(q);
  });

  return `
    <div id="loadtest-sidebar-root" class="h-full flex flex-col bg-[var(--bg-main)] select-none relative" style="width: 100%;">
      <!-- 1. Header (Dunkler, neutral User Rule 4 via main.css) -->
      <div id="loadtest-sidebar-header" class="h-10 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2">
          <i data-lucide="crosshair" class="w-4 h-4 tone-info-fg"></i>
          <span class="text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">Szenarien</span>
          <span class="text-[10px] bg-[var(--bg-card)] px-1.5 py-0.2 rounded border border-[var(--border-color)] text-[var(--text-muted)] font-mono">
            ${scenarios.length}
          </span>
        </div>
        <div class="flex items-center gap-1">
          <button id="btn-new-scenario" class="px-2 py-0.5 tone-info-bg-strong hover-tone-info-bg-strong tone-info-fg border tone-info-bd rounded text-xs font-medium flex items-center gap-1 transition-colors" title="Neues Lasttest-Szenario anlegen">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Neu</span>
          </button>
        </div>
      </div>

      <!-- 2. Suche / Filter -->
      <div class="p-2 border-b border-[var(--border-color)] bg-[var(--bg-card)]/40">
        <div class="relative flex items-center">
          <i data-lucide="search" class="w-3.5 h-3.5 absolute left-2 text-[var(--text-muted)]"></i>
          <input 
            type="text" 
            id="input-scenario-search" 
            placeholder="Szenario suchen..." 
            value="${escapeHtml(searchQuery)}" 
            class="w-full text-xs pl-7 pr-6 py-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-info-bd text-[var(--text-main)] placeholder-[var(--text-muted)]"
          />
          ${searchQuery ? `
            <button id="btn-clear-scenario-search" class="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-main)]">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          ` : ''}
        </div>
      </div>

      <!-- 3. Tree View Navigation (User Rule 4) -->
      <div id="loadtest-sidebar-scroll-container" class="flex-1 overflow-y-auto p-2 space-y-2.5 font-sans text-xs">
        
        <!-- Ast 1: Lasttest-Profile / Vorlagen -->
        <div class="tree-section space-y-1">
          <div 
            class="tree-node-group flex items-center justify-between px-1.5 py-1 rounded hover:bg-[var(--bg-card)] cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-main)] select-none transition-colors" 
            id="btn-toggle-presets-tree"
            title="Klicken zum Ein-/Ausklappen der Profile"
          >
            <div class="flex items-center gap-1.5 font-semibold text-[11px] uppercase tracking-wider">
              <i data-lucide="${presetsExpanded ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5 text-[var(--text-subtle)]"></i>
              <i data-lucide="layers" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span>Profile & Vorlagen</span>
            </div>
            <span class="text-[10px] bg-[var(--bg-card)] px-1.5 rounded border border-[var(--border-color)] text-[var(--text-muted)] font-mono">
              ${PRESET_CONFIGS.length}
            </span>
          </div>

          ${presetsExpanded ? `
            <div class="pl-3.5 space-y-0.5 border-l border-[var(--border-color)]/60 ml-2">
              ${PRESET_CONFIGS.map(p => `
                <div 
                  class="preset-tree-item flex items-center justify-between px-2 py-1.5 rounded hover:bg-[var(--bg-card)] cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors group"
                  data-preset-type="${p.type}"
                  title="${escapeHtml(p.desc)}"
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <i data-lucide="${p.icon}" class="w-3.5 h-3.5 text-${p.color}-400 shrink-0"></i>
                    <div class="truncate flex flex-col">
                      <span class="text-xs text-[var(--text-main)] group-hover-tone-info-fg">${escapeHtml(p.title)}</span>
                      <span class="text-[10px] text-[var(--text-subtle)] font-mono">${escapeHtml(p.subtitle)}</span>
                    </div>
                  </div>
                  <button 
                    class="btn-create-from-preset opacity-0 group-hover:opacity-100 p-1 hover-tone-info-bg-strong tone-info-fg rounded transition-opacity" 
                    data-preset-type="${p.type}" 
                    title="Neues Szenario mit Profil '${escapeHtml(p.title)}' erstellen"
                  >
                    <i data-lucide="plus" class="w-3 h-3"></i>
                  </button>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <!-- Ast 2: Projekt-Szenarien -->
        <div class="tree-section space-y-1">
          <div 
            class="tree-node-group flex items-center justify-between px-1.5 py-1 rounded hover:bg-[var(--bg-card)] cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-main)] select-none transition-colors" 
            id="btn-toggle-scenarios-tree"
            title="Klicken zum Ein-/Ausklappen der Projekt-Szenarien"
          >
            <div class="flex items-center gap-1.5 font-semibold text-[11px] uppercase tracking-wider">
              <i data-lucide="${scenariosExpanded ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5 text-[var(--text-subtle)]"></i>
              <i data-lucide="folder" class="w-3.5 h-3.5 tone-warning-fg"></i>
              <span>${escapeHtml(activeProject?.name || 'Szenarien')}</span>
            </div>
            <span class="text-[10px] bg-[var(--bg-card)] px-1.5 rounded border border-[var(--border-color)] text-[var(--text-muted)] font-mono">
              ${filtered.length}
            </span>
          </div>

          ${scenariosExpanded ? `
            <div class="pl-2 space-y-1 border-l border-[var(--border-color)]/60 ml-2">
              ${filtered.length === 0 ? `
                <div class="text-center py-4 text-[var(--text-muted)] text-[11px]">
                  <p>${searchQuery ? 'Keine Szenarien gefunden' : 'Noch keine Szenarien angelegt'}</p>
                  <button id="btn-new-scenario-empty" class="mt-2 px-2.5 py-1 tone-info-bg-strong tone-info-fg hover-tone-info-bg-strong rounded border tone-info-bd text-[11px] transition-colors">
                    + Erstes Szenario anlegen
                  </button>
                </div>
              ` : filtered.map(s => {
                const isSelected = s.id === selectedScenarioId;
                const scriptsCount = (s.scripts_distribution || []).length;
                const pConfig = PRESET_CONFIGS.find(x => x.type === s.test_type) || PRESET_CONFIGS[6];
                return `
                  <div 
                    class="scenario-tree-item p-2 rounded border cursor-pointer transition-all flex flex-col gap-1 group ${
                      isSelected 
                        ? 'tone-info-bg-strong tone-info-bd text-[var(--text-main)] shadow-sm' 
                        : 'bg-[var(--bg-card)]/50 border-[var(--border-color)] hover:border-[var(--border-color)]/80 hover:bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }"
                    data-scenario-id="${s.id}"
                  >
                    <div class="flex items-center justify-between gap-1">
                      <div class="flex items-center gap-1.5 truncate">
                        <i data-lucide="${pConfig.icon}" class="w-3.5 h-3.5 text-${pConfig.color}-400 shrink-0"></i>
                        <span class="font-medium text-xs truncate ${isSelected ? 'text-[var(--text-main)] font-semibold' : ''}" title="${escapeHtml(s.name)}">
                          ${escapeHtml(s.name)}
                        </span>
                      </div>
                      <div class="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button 
                          class="btn-clone-scenario p-0.5 hover-tone-info-fg transition-colors" 
                          data-scenario-id="${s.id}" 
                          title="Szenario duplizieren"
                        >
                          <i data-lucide="copy" class="w-3 h-3"></i>
                        </button>
                        <button 
                          class="btn-delete-scenario p-0.5 hover-tone-danger-fg transition-colors" 
                          data-scenario-id="${s.id}" 
                          title="Szenario löschen"
                        >
                          <i data-lucide="trash-2" class="w-3 h-3"></i>
                        </button>
                      </div>
                    </div>

                    <div class="flex items-center gap-1.5 text-[10px] text-[var(--text-muted)] font-mono pl-5">
                      <span class="tone-info-fg font-semibold">${s.target_vus || 0} ${s.workload_type === 'tps' ? 'TPS' : 'VUs'}</span>
                      <span>•</span>
                      <span>${s.duration_minutes || 0}m</span>
                      <span>•</span>
                      <span>${scriptsCount} Skripte</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>

      </div>

      <!-- 4. Footer Info -->
      <div class="p-2 border-t border-[var(--border-color)] bg-[var(--bg-card)]/30 text-[11px] text-[var(--text-muted)] flex items-center justify-between">
        <span class="truncate">Projekt: <strong>${escapeHtml(activeProject?.name || 'Standard')}</strong></span>
        <i data-lucide="sliders" class="w-3.5 h-3.5 opacity-60"></i>
      </div>

      <!-- Vertikaler Resize-Splitter (User Rule 4) -->
      <div id="loadtest-sidebar-splitter" class="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover-tone-info-bg-strong transition-colors z-10" title="Sidebar-Breite anpassen"></div>
    </div>
  `;
}
