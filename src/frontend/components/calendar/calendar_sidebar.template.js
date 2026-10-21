/**
 * calendar_sidebar.template.js
 * Reines HTML-Template für die linke Seitenleiste der Reservierungs- & Kalenderansicht.
 * Strikte Clean-Code-Trennung: Reine Renderfunktion ohne DOM-Zugriffe oder Business-Logik.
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

export function renderCalendarSidebarTemplate({
  suts = [],
  agents = [],
  persons = [],
  selectedFilter = 'all', // 'all' | 'sut' | 'agent' | 'person'
  selectedResourceId = null,
  collapsedSections = { suts: false, agents: false, persons: false },
  width = 260
}) {
  return `
    <div id="calendar-sidebar-wrap" class="bg-[var(--vscode-sidebar)] border-r border-[var(--border-color)] flex flex-col h-full select-none shrink-0 text-xs relative" style="width: ${width}px;">
      
      <!-- Splitter zum Breitenanpassen -->
      <div id="calendar-sidebar-splitter" class="absolute top-0 -right-1 w-2 h-full cursor-ew-resize z-30" title="Klicken und ziehen, um die Seitenleiste zu vergrößern / verkleinern"></div>

      <!-- 1. HEADER -->
      <div class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--explorer-header-bg)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2 min-w-0">
          <i data-lucide="calendar" class="w-4 h-4 text-sky-400 shrink-0"></i>
          <span class="text-xs font-semibold uppercase tracking-wider text-[var(--text-main)] truncate font-sans">
            RESSOURCEN
          </span>
        </div>
        <div class="flex items-center space-x-1 shrink-0">
          <button id="btn-sidebar-add-sut" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-sky-400 p-1 rounded" title="Neue Anwendung (SUT) anlegen">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          </button>
          <button id="btn-sidebar-refresh-calendar" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded" title="Aktualisieren">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- 2. FILTER-LEISTE (Alle / SUT / Agent / Person) -->
      <div class="p-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] shrink-0">
        <div class="grid grid-cols-4 gap-1 text-[10px] font-semibold text-center">
          <button class="py-1 rounded cursor-pointer transition ${selectedFilter === 'all' ? 'bg-sky-600 text-white font-bold shadow-xs' : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'}" data-filter-type="all">
            Alle
          </button>
          <button class="py-1 rounded cursor-pointer transition ${selectedFilter === 'sut' ? 'bg-sky-600 text-white font-bold shadow-xs' : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'}" data-filter-type="sut" title="Anwendungen unter Test (SUT)">
            SUTs
          </button>
          <button class="py-1 rounded cursor-pointer transition ${selectedFilter === 'agent' ? 'bg-sky-600 text-white font-bold shadow-xs' : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'}" data-filter-type="agent" title="Last-Agenten">
            Agenten
          </button>
          <button class="py-1 rounded cursor-pointer transition ${selectedFilter === 'person' ? 'bg-sky-600 text-white font-bold shadow-xs' : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'}" data-filter-type="person" title="Personen / Tester">
            Tester
          </button>
        </div>
      </div>

      <!-- 3. ACCORDION LISTEN -->
      <div class="flex-1 overflow-y-auto min-h-0 divide-y divide-[var(--border-color)]">
        
        <!-- ========================================== -->
        <!-- SEKTION 1: ANWENDUNGEN (SUTs) -->
        <!-- ========================================== -->
        <div class="py-1">
          <div class="h-6 px-2.5 flex items-center justify-between cursor-pointer hover:bg-[var(--bg-hover)] transition group" data-toggle-res-sec="suts">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${collapsedSections.suts ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)]"></i>
              <i data-lucide="app-window" class="w-3.5 h-3.5 text-cyan-400"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)]">
                Anwendungen (SUT) (${suts.length})
              </span>
            </div>
            <button class="btn btn-icon btn-xs p-0.5 text-sky-400 hover:text-sky-300" id="btn-quick-add-sut" title="SUT hinzufügen">
              <i data-lucide="plus" class="w-3 h-3"></i>
            </button>
          </div>

          ${!collapsedSections.suts ? `
            <div class="p-1 space-y-0.5">
              ${suts.length === 0 ? `
                <div class="px-3 py-2 text-[11px] text-[var(--text-muted)] italic text-center">
                  Keine SUTs definiert.<br>
                  <button class="text-sky-400 hover:underline mt-1 font-semibold" id="btn-create-first-sut">+ Erste SUT anlegen</button>
                </div>
              ` : suts.map(s => {
                const isSelected = selectedResourceId === s.id;
                const envColor = s.environment === 'PROD' ? 'text-rose-400 bg-rose-500/10 border-rose-500/30' : s.environment === 'STAGING' ? 'text-amber-400 bg-amber-500/10 border-amber-500/30' : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
                return `
                  <div class="px-2 py-1.5 rounded cursor-pointer flex items-center justify-between group transition ${isSelected ? 'bg-sky-500/15 border-l-2 border-sky-400' : 'hover:bg-[var(--bg-hover)]'}" data-res-type="sut" data-res-id="${s.id}">
                    <div class="min-w-0 flex-1 pr-1">
                      <div class="flex items-center space-x-1.5">
                        <span class="w-2 h-2 rounded-full shrink-0 shadow-xs" style="background-color: ${s.color || '#0284c7'};" title="SUT Farbe"></span>
                        <span class="w-1.5 h-1.5 rounded-full ${s.is_locked ? 'bg-rose-500 animate-pulse' : 'bg-emerald-400'} shrink-0" title="${s.is_locked ? 'SUT ist gesperrt (aktiver Lasttest!)' : 'SUT ist frei'}"></span>
                        <span class="font-semibold text-xs text-[var(--text-main)] truncate">${escapeHtml(s.name)}</span>
                      </div>
                      <div class="text-[10px] text-[var(--text-muted)] font-mono truncate pl-4">${escapeHtml(s.base_url)}</div>
                    </div>
                    <span class="badge text-[9px] font-mono px-1 py-0.5 uppercase border shrink-0 ${envColor}">
                      ${escapeHtml(s.environment)}
                    </span>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>

        <!-- ========================================== -->
        <!-- SEKTION 2: LAST-AGENTEN -->
        <!-- ========================================== -->
        <div class="py-1">
          <div class="h-6 px-2.5 flex items-center justify-between cursor-pointer hover:bg-[var(--bg-hover)] transition group" data-toggle-res-sec="agents">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${collapsedSections.agents ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)]"></i>
              <i data-lucide="server" class="w-3.5 h-3.5 text-purple-400"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)]">
                Agenten (${agents.length})
              </span>
            </div>
          </div>

          ${!collapsedSections.agents ? `
            <div class="p-1 space-y-0.5">
              ${agents.length === 0 ? `
                <div class="px-3 py-2 text-[11px] text-[var(--text-muted)] italic text-center">Keine Agenten registriert</div>
              ` : agents.map(a => {
                const isSelected = selectedResourceId === a.id;
                const statusDot = a.is_disabled ? 'bg-amber-500' : a.status === 'BUSY' ? 'bg-rose-500 animate-pulse' : a.status === 'READY' ? 'bg-emerald-400' : 'bg-slate-500';
                return `
                  <div class="px-2 py-1.5 rounded cursor-pointer flex items-center justify-between group transition ${isSelected ? 'bg-purple-500/15 border-l-2 border-purple-400' : 'hover:bg-[var(--bg-hover)]'}" data-res-type="agent" data-res-id="${escapeHtml(a.id)}">
                    <div class="min-w-0 flex-1 pr-1">
                      <div class="flex items-center space-x-1.5">
                        <span class="w-1.5 h-1.5 rounded-full ${statusDot} shrink-0"></span>
                        <span class="font-semibold text-xs text-[var(--text-main)] truncate">${escapeHtml(a.hostname || a.id)}</span>
                      </div>
                      <div class="text-[10px] text-[var(--text-muted)] font-mono truncate pl-3">${escapeHtml(a.ip || a.id)}</div>
                    </div>
                    <span class="badge badge-purple text-[9px] font-mono shrink-0">${a.max_vus || 0} VUs</span>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>

        <!-- ========================================== -->
        <!-- SEKTION 3: PERSONEN / TESTER -->
        <!-- ========================================== -->
        <div class="py-1">
          <div class="h-6 px-2.5 flex items-center justify-between cursor-pointer hover:bg-[var(--bg-hover)] transition group" data-toggle-res-sec="persons">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${collapsedSections.persons ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)]"></i>
              <i data-lucide="users" class="w-3.5 h-3.5 text-amber-400"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)]">
                Tester / Personen (${persons.length})
              </span>
            </div>
          </div>

          ${!collapsedSections.persons ? `
            <div class="p-1 space-y-0.5">
              ${persons.length === 0 ? `
                <div class="px-3 py-2 text-[11px] text-[var(--text-muted)] italic text-center">Keine Benutzer vorhanden</div>
              ` : persons.map(p => {
                const isSelected = selectedResourceId === p.id;
                return `
                  <div class="px-2 py-1.5 rounded cursor-pointer flex items-center justify-between group transition ${isSelected ? 'bg-amber-500/15 border-l-2 border-amber-400' : 'hover:bg-[var(--bg-hover)]'}" data-res-type="person" data-res-id="${escapeHtml(p.id)}">
                    <div class="flex items-center space-x-2 min-w-0 flex-1">
                      <div class="w-5 h-5 rounded-full bg-indigo-600/20 text-indigo-400 flex items-center justify-center font-bold text-[10px] shrink-0">
                        ${escapeHtml((p.name || 'P').charAt(0).toUpperCase())}
                      </div>
                      <div class="min-w-0 truncate">
                        <div class="font-semibold text-xs text-[var(--text-main)] truncate">${escapeHtml(p.name)}</div>
                        <div class="text-[10px] text-[var(--text-muted)] truncate">${escapeHtml(p.email)}</div>
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>

      </div>

      <!-- 4. HINWEIS-BOX GANZ UNTEN -->
      <div class="p-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-color)] text-[10px] text-[var(--text-muted)] leading-relaxed shrink-0">
        <div class="flex items-center gap-1.5 text-[var(--text-main)] font-semibold mb-0.5">
          <i data-lucide="shield-alert" class="w-3.5 h-3.5 text-amber-400"></i>
          <span>SUT-Sperre aktiv:</span>
        </div>
        Wird eine SUT für einen Lasttest reserviert, darf sie zeitgleich in keinem anderen Testlauf verwendet werden.
      </div>

    </div>
  `;
}
