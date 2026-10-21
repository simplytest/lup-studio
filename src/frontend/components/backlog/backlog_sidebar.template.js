/**
 * backlog_sidebar.template.js
 * Reine Template-Funktionen für die Backlog & SLA Sidebar.
 * Strikte Clean-Code-Trennung: Nur HTML-Strings und escapeHtml, keine DOM-Zugriffe, keine Event-Listener.
 * Alle Bereiche sind einklappbar und mit horizontalen Splittern stufenlos in der Höhe verstellbar.
 * Verwendet identische Pastellfarben für ausgewählte Elemente wie im Projekt-Explorer.
 */

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderBacklogSidebarTemplate({
  projectName = 'Projekt',
  slaClasses = [],
  selectedSlaId = null,
  criteriaList = [],
  selectedCriteriaId = null,
  tasks = [],
  selectedTaskId = null,
  activeEntity = null, // { type: 'sla'|'criteria'|'task', data }
  collapsedSections = { slas: false, criteria: false, tasks: false, props: false },
  sectionHeights = { slas: 160, criteria: 160, tasks: 160, props: 180 },
  isLoading = false,
  error = '',
  width = 260
}) {
  const isSlasCollapsed = !!collapsedSections.slas;
  const isCritCollapsed = !!collapsedSections.criteria;
  const isTasksCollapsed = !!collapsedSections.tasks;
  const isPropsCollapsed = !!collapsedSections.props;

  return `
    <div id="backlog-sidebar-wrap" class="bg-[var(--vscode-sidebar)] border-r border-[var(--border-color)] flex flex-col h-full select-none shrink-0 text-xs relative" style="width: ${width}px;">
      <!-- VERTICAL SPLITTER (DRAG HANDLE ZUM VERGRÖSSERN / VERKLEINERN DER SEITENLEISTE) -->
      <div id="backlog-sidebar-splitter" class="absolute top-0 -right-1 w-2 h-full cursor-ew-resize z-30" title="Klicken und ziehen, um die Seitenleiste zu vergrößern / verkleinern"></div>

      <!-- 1. HAUPT-HEADER GANZ OBEN -->
      <div class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--explorer-header-bg)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2 min-w-0">
          <i data-lucide="check-square" class="w-4 h-4 text-orange-500 shrink-0"></i>
          <span class="text-xs font-semibold uppercase tracking-wider text-[var(--text-main)] truncate font-sans">
            BACKLOG &amp; SLA
          </span>
        </div>
        <div class="flex items-center space-x-1 shrink-0">
          <button id="btn-sidebar-refresh-slas" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded" title="Aktualisieren">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}"></i>
          </button>
        </div>
      </div>

      <!-- 2. PROJEKT-STATUS BANNER -->
      <div class="px-3 py-1.5 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between text-[11px] text-[var(--text-muted)] shrink-0">
        <span class="truncate font-sans">Projekt: <strong class="text-[var(--text-main)] font-semibold">${escapeHtml(projectName)}</strong></span>
        <span class="badge badge-slate text-[9px] font-mono">${slaClasses.length} SLAs</span>
      </div>

      ${error ? `
        <div class="p-2 text-xs text-rose-400 bg-rose-950/20 border-b border-rose-800/40 shrink-0">
          ${escapeHtml(error)}
        </div>
      ` : ''}

      <!-- 3. ACCORDION-CONTAINER FÜR ALLE EINKLAPPBAREN & RESIZABLE BEREICHE -->
      <div class="flex-1 flex flex-col overflow-hidden min-h-0">

        <!-- ============================================================== -->
        <!-- BEREICH 1: SLA-KLASSEN (Einklappbar & Resizable) -->
        <!-- ============================================================== -->
        <div class="flex flex-col shrink-0">
          <!-- Accordion Header -->
          <div class="h-7 px-2.5 flex items-center justify-between bg-[var(--panel-header-bg)] border-b border-[var(--border-color)] cursor-pointer select-none group sec-header" data-toggle-sec="slas" title="${isSlasCollapsed ? 'SLA-Klassen aufklappen' : 'SLA-Klassen einklappen'}">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${isSlasCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)] transition-transform"></i>
              <i data-lucide="activity" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)] font-sans">
                SLA-Klassen (${slaClasses.length})
              </span>
            </div>
            <div class="flex items-center space-x-1 shrink-0">
              <button id="btn-sidebar-add-sla" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded" title="Neue SLA-Klasse anlegen">
                <i data-lucide="plus" class="w-3 h-3 text-orange-500"></i>
              </button>
            </div>
          </div>

          <!-- Section Content -->
          ${!isSlasCollapsed ? `
            <div class="overflow-y-auto p-1.5 space-y-0.5 sec-content" id="sec-content-slas" style="height: ${sectionHeights.slas}px;">
              ${slaClasses.length === 0 && !isLoading ? `
                <div class="px-3 py-2.5 text-xs text-[var(--text-muted)] italic text-center border border-dashed border-[var(--border-color)] rounded">
                  Keine SLAs vorhanden.<br>
                  <button id="btn-sidebar-create-first-sla" class="text-orange-500 hover:underline mt-1 font-semibold text-[11px]">+ Erste SLA anlegen</button>
                </div>
              ` : ''}

              ${slaClasses.map(sla => {
                const isSelected = String(sla.id) === String(selectedSlaId);
                const p95Ms = sla.metrics?.p95_ms;
                const isGlobal = !sla.project_id;
                const color = escapeHtml(sla.color || '#10b981');

                return `
                  <div class="sidebar-sla-item group px-2 py-1.5 rounded cursor-pointer transition flex items-center justify-between text-xs ${isSelected ? 'is-active' : 'hover:bg-[var(--bg-hover)]'}" data-sla-id="${sla.id}">
                    <div class="flex items-center space-x-2 min-w-0 flex-1">
                      <span class="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm" style="background-color: ${color};" title="${isGlobal ? 'Global' : 'Projektspezifisch'}"></span>
                      <span class="truncate font-sans text-xs ${isSelected ? 'font-semibold' : ''}" title="${escapeHtml(sla.name)}">${escapeHtml(sla.name)}</span>
                    </div>
                    <div class="flex items-center space-x-1 shrink-0">
                      ${p95Ms ? `<span class="badge badge-slate text-[9px] font-mono">≤${p95Ms}ms</span>` : ''}
                      <button class="btn-sidebar-edit-sla opacity-0 group-hover:opacity-100 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-main)] rounded" data-sla-id="${sla.id}" title="Im Editor öffnen">
                        <i data-lucide="edit-2" class="w-3 h-3"></i>
                      </button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
            <!-- Horizontaler Resize-Splitter am unteren Rand der SLA-Sektion -->
            <div class="sec-splitter" data-split-sec="slas" title="Klicken und ziehen, um die Bereichs-Höhe anzupassen"></div>
          ` : ''}
        </div>

        <!-- ============================================================== -->
        <!-- BEREICH 2: TESTZIELE & PROFILE (Einklappbar & Resizable) -->
        <!-- ============================================================== -->
        <div class="flex flex-col shrink-0">
          <!-- Accordion Header -->
          <div class="h-7 px-2.5 flex items-center justify-between bg-[var(--panel-header-bg)] border-b border-[var(--border-color)] cursor-pointer select-none group sec-header" data-toggle-sec="criteria" title="${isCritCollapsed ? 'Testziele aufklappen' : 'Testziele einklappen'}">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${isCritCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)] transition-transform"></i>
              <i data-lucide="target" class="w-3.5 h-3.5 text-amber-500"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)] font-sans">
                Testziele &amp; Profile (${criteriaList.length})
              </span>
            </div>
            <div class="flex items-center space-x-1 shrink-0">
              <button id="btn-sidebar-add-criteria" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded" title="Neues Profil erstellen">
                <i data-lucide="plus" class="w-3 h-3 text-amber-500"></i>
              </button>
            </div>
          </div>

          <!-- Section Content -->
          ${!isCritCollapsed ? `
            <div class="overflow-y-auto p-1.5 space-y-0.5 sec-content" id="sec-content-criteria" style="height: ${sectionHeights.criteria}px;">
              ${criteriaList.map(item => {
                const isSelected = String(item.id) === String(selectedCriteriaId);
                const badgeClass = item.type === 'spike' ? 'badge-amber' : item.type === 'stress' ? 'badge-rose' : item.type === 'soak' ? 'badge-indigo' : 'badge-emerald';
                return `
                  <div class="sidebar-criteria-item group px-2 py-1.5 rounded cursor-pointer flex items-center justify-between transition ${isSelected ? 'is-active' : 'hover:bg-[var(--bg-hover)]'}" data-criteria-id="${item.id}">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="badge ${badgeClass} text-[9px] uppercase font-mono font-bold">${escapeHtml(item.type || 'load')}</span>
                      <span class="truncate font-sans text-xs ${isSelected ? 'font-semibold' : ''}" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
                    </div>
                    <span class="badge badge-slate text-[9px] font-mono font-bold shrink-0">${item.target_vus || 0} VUs</span>
                  </div>
                `;
              }).join('')}
            </div>
            <!-- Horizontaler Resize-Splitter am unteren Rand der Kriterien-Sektion -->
            <div class="sec-splitter" data-split-sec="criteria" title="Klicken und ziehen, um die Bereichs-Höhe anzupassen"></div>
          ` : ''}
        </div>

        <!-- ============================================================== -->
        <!-- BEREICH 3: KANBAN TASKS (Einklappbar & Resizable) -->
        <!-- ============================================================== -->
        <div class="flex flex-col flex-1 min-h-0">
          <!-- Accordion Header -->
          <div class="h-7 px-2.5 flex items-center justify-between bg-[var(--panel-header-bg)] border-b border-[var(--border-color)] cursor-pointer select-none group sec-header" data-toggle-sec="tasks" title="${isTasksCollapsed ? 'Kanban Tasks aufklappen' : 'Kanban Tasks einklappen'}">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${isTasksCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)] transition-transform"></i>
              <i data-lucide="kanban" class="w-3.5 h-3.5 text-orange-500"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)] font-sans">
                Kanban Tasks (${tasks.length})
              </span>
            </div>
            <div class="flex items-center space-x-1 shrink-0">
              <button id="btn-sidebar-add-task" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded" title="Neuen Task anlegen">
                <i data-lucide="plus" class="w-3 h-3 text-orange-500"></i>
              </button>
            </div>
          </div>

          <!-- Section Content -->
          ${!isTasksCollapsed ? `
            <div class="overflow-y-auto p-1.5 space-y-0.5 flex-1 min-h-0 sec-content" id="sec-content-tasks">
              ${tasks.slice(0, 8).map(task => {
                const isSelected = String(task.id) === String(selectedTaskId);
                const badgeClass = task.status === 'done' ? 'badge-emerald' : task.status === 'in_progress' ? 'badge-amber' : 'badge-slate';
                return `
                  <div class="sidebar-task-item group px-2 py-1.5 rounded cursor-pointer transition flex items-center justify-between text-xs ${isSelected ? 'is-active' : 'hover:bg-[var(--bg-hover)]'}" data-task-id="${task.id}">
                    <span class="truncate font-sans text-xs ${isSelected ? 'font-semibold' : ''}" title="${escapeHtml(task.title)}">${escapeHtml(task.title)}</span>
                    <span class="badge ${badgeClass} text-[9px] uppercase font-mono font-semibold">${escapeHtml(task.status || 'todo')}</span>
                  </div>
                `;
              }).join('')}
              <button id="btn-sidebar-open-kanban" class="w-full text-center text-[10px] text-[var(--color-primary)] hover:underline pt-1.5 font-semibold">
                Kanban-Board im Editor öffnen →
              </button>
            </div>
          ` : ''}
        </div>

        <!-- ============================================================== -->
        <!-- BEREICH 4: PROPERTIES PANEL (Einklappbar & Resizable) -->
        <!-- ============================================================== -->
        <div class="border-t border-[var(--border-color)] bg-[var(--bg-subtle)] shrink-0 flex flex-col relative" id="backlog-properties-section">
          ${!isPropsCollapsed ? `
            <!-- Horizontaler Resize-Splitter am oberen Rand der Properties-Sektion -->
            <div class="sec-splitter" data-split-sec="props" title="Klicken und ziehen, um die Eigenschaften-Höhe anzupassen"></div>
          ` : ''}

          <!-- Accordion Header -->
          <div class="h-7 px-2.5 flex items-center justify-between bg-[var(--panel-header-bg)] border-b border-[var(--border-color)] cursor-pointer select-none group sec-header" data-toggle-sec="props" title="${isPropsCollapsed ? 'Properties aufklappen' : 'Properties einklappen'}">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${isPropsCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)] transition-transform"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)] font-sans">
                Properties
              </span>
            </div>
            ${activeEntity ? `<span class="badge badge-indigo text-[9px] truncate max-w-[120px] font-mono">${escapeHtml(activeEntity.name || activeEntity.title || '')}</span>` : ''}
          </div>

          ${!isPropsCollapsed ? `
            <div class="p-2.5 text-xs overflow-y-auto space-y-1.5 font-sans bg-[var(--bg-subtle)] sec-content" id="sec-content-props" style="height: ${sectionHeights.props}px;">
              ${activeEntity ? renderEntityProperties(activeEntity) : `
                <div class="py-4 text-center text-xs text-[var(--text-muted)] italic">
                  Wähle eine SLA, ein Testziel oder einen Task im Baum aus, um Details anzuzeigen.
                </div>
              `}
            </div>
          ` : ''}
        </div>

      </div>
    </div>
  `;
}

function renderEntityProperties(entity) {
  if (entity.type === 'sla' || entity.metrics) {
    const s = entity;
    return `
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">SLA Name:</span>
        <span class="font-semibold text-[var(--text-main)] text-[11px] truncate max-w-[140px]">${escapeHtml(s.name)}</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">Geltungsbereich:</span>
        <span class="badge ${s.project_id ? 'badge-emerald' : 'badge-indigo'} text-[9px]">${s.project_id ? 'Projektspezifisch' : 'Global'}</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">p95 Latenz:</span>
        <span class="badge badge-emerald font-mono text-[11px] font-semibold">${s.metrics?.p95_ms ? `≤ ${s.metrics.p95_ms} ms` : '–'}</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">Max Latenz:</span>
        <span class="badge badge-amber font-mono text-[11px] font-semibold">${s.metrics?.max_ms ? `≤ ${s.metrics.max_ms} ms` : '–'}</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">Fehlerrate:</span>
        <span class="badge badge-rose font-mono text-[11px] font-semibold">${s.metrics?.error_rate_pct !== undefined ? `≤ ${s.metrics.error_rate_pct} %` : '–'}</span>
      </div>
    `;
  }

  if (entity.type === 'criteria' || entity.target_vus) {
    const c = entity;
    return `
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">Profil:</span>
        <span class="font-semibold text-[var(--text-main)] text-[11px] truncate max-w-[140px]">${escapeHtml(c.name)}</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">Test-Typ:</span>
        <span class="badge badge-amber text-[9px] font-mono font-bold uppercase">${escapeHtml(c.type || 'load')}</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">Ziel-VUs:</span>
        <span class="badge badge-indigo font-mono font-bold text-[11px]">${c.target_vus || 0} VUs</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">Dauer:</span>
        <span class="font-mono text-[var(--text-main)] text-[11px] font-medium">${c.duration || '10m'}</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">Durchsatz:</span>
        <span class="badge badge-emerald font-mono text-[11px] font-semibold">${c.target_rps ? `${c.target_rps} rps` : '–'}</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">LuP-SLA:</span>
        <span class="badge ${c.p95_limit_ms ? 'badge-amber font-mono' : 'badge-slate font-sans italic'} text-[10px] font-semibold">${c.p95_limit_ms ? `≤ ${c.p95_limit_ms} ms` : 'Keins (optional)'}</span>
      </div>
      <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
        <span class="text-[var(--text-muted)] text-[11px]">Max. Fehler:</span>
        <span class="badge badge-rose font-mono text-[11px] font-semibold">${c.max_error_pct !== undefined ? `≤ ${c.max_error_pct} %` : '–'}</span>
      </div>
    `;
  }

  const t = entity;
  return `
    <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
      <span class="text-[var(--text-muted)] text-[11px]">Task:</span>
      <span class="font-semibold text-[var(--text-main)] text-[11px] truncate max-w-[140px]">${escapeHtml(t.title)}</span>
    </div>
    <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
      <span class="text-[var(--text-muted)] text-[11px]">Status:</span>
      <span class="badge badge-indigo text-[9px] font-mono font-semibold uppercase">${escapeHtml(t.status || 'todo')}</span>
    </div>
    <div class="flex justify-between py-0.5 border-b border-[var(--border-color)]/50">
      <span class="text-[var(--text-muted)] text-[11px]">Priorität:</span>
      <span class="badge badge-rose text-[9px] font-mono font-semibold uppercase">${escapeHtml(t.priority || 'medium')}</span>
    </div>
  `;
}
