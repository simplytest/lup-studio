/**
 * backlog_sidebar.template.js
 * Reine Template-Funktionen für die Backlog & SLA Sidebar.
 * Strikte Clean-Code-Trennung: Nur HTML-Strings und escapeHtml, keine DOM-Zugriffe, keine Event-Listener.
 * Alle Bereiche sind einklappbar und mit horizontalen Splittern stufenlos in der Höhe verstellbar.
 * Verwendet identische Pastellfarben für ausgewählte Elemente wie im Projekt-Explorer.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderBacklogSidebarTemplate({
  projectName = 'Projekt',
  scope = 'backlog', // 'backlog' = projektbezogen | 'goals' = globale SLAs & Testziele
  slaClasses = [],
  selectedSlaId = null,
  criteriaList = [],
  selectedCriteriaId = null,
  tasks = [],
  selectedTaskId = null,
  collapsedSections = { slas: false, criteria: false, tasks: false },
  sectionHeights = { slas: 160 },
  isLoading = false,
  error = '',
  width = 260
}) {
  const isSlasCollapsed = !!collapsedSections.slas;
  const isCritCollapsed = !!collapsedSections.criteria;
  const isTasksCollapsed = !!collapsedSections.tasks;

  const isGoalsScope = scope === 'goals';
  const headerIcon = isGoalsScope ? 'shield' : 'check-square';
  const headerTitle = isGoalsScope ? 'SLAS &amp; TESTZIELE' : 'BACKLOG';
  const headerBadge = isGoalsScope
    ? `${slaClasses.length} SLAs`
    : `${tasks.length} Tasks`;

  return `
    <div id="backlog-sidebar-wrap" class="bg-[var(--vscode-sidebar)] border-r border-[var(--border-color)] flex flex-col h-full select-none shrink-0 text-xs relative" style="width: ${width}px;">
      <!-- VERTICAL SPLITTER (DRAG HANDLE ZUM VERGRÖSSERN / VERKLEINERN DER SEITENLEISTE) -->
      <div id="backlog-sidebar-splitter" class="absolute top-0 -right-1 w-2 h-full cursor-ew-resize z-30" title="Klicken und ziehen, um die Seitenleiste zu vergrößern / verkleinern"></div>

      <!-- 1. HAUPT-HEADER GANZ OBEN -->
      <div class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--explorer-header-bg)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2 min-w-0">
          <i data-lucide="${headerIcon}" class="w-4 h-4 tone-warning-fg shrink-0"></i>
          <span class="text-xs font-semibold uppercase tracking-wider text-[var(--text-main)] truncate font-sans">
            ${headerTitle}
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
        <span class="badge badge-slate text-[9px] font-mono">${headerBadge}</span>
      </div>

      ${error ? `
        <div class="p-2 text-xs tone-danger-fg tone-danger-bg-strong border-b tone-danger-bd shrink-0">
          ${escapeHtml(error)}
        </div>
      ` : ''}

      <!-- 3. ACCORDION-CONTAINER FÜR ALLE EINKLAPPBAREN & RESIZABLE BEREICHE -->
      <div class="flex-1 flex flex-col overflow-hidden min-h-0">

        <!-- ============================================================== -->
        <!-- BEREICH 1: SLA-KLASSEN (nur im globalen Bereich) -->
        <!-- ============================================================== -->
        ${isGoalsScope ? `
        <div class="flex flex-col shrink-0">
          <!-- Accordion Header -->
          <div class="h-7 px-2.5 flex items-center justify-between bg-[var(--panel-header-bg)] border-b border-[var(--border-color)] cursor-pointer select-none group sec-header" data-toggle-sec="slas" title="${isSlasCollapsed ? 'SLA-Klassen aufklappen' : 'SLA-Klassen einklappen'}">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${isSlasCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)] transition-transform"></i>
              <i data-lucide="activity" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)] font-sans">
                SLA-Klassen (${slaClasses.length})
              </span>
            </div>
            <div class="flex items-center space-x-1 shrink-0">
              <button id="btn-sidebar-add-sla" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded" title="Neue SLA-Klasse anlegen">
                <i data-lucide="plus" class="w-3 h-3 tone-warning-fg"></i>
              </button>
            </div>
          </div>

          <!-- Section Content -->
          ${!isSlasCollapsed ? `
            <div class="overflow-y-auto p-1.5 space-y-0.5 sec-content" id="sec-content-slas" style="height: ${sectionHeights.slas}px;">
              ${slaClasses.length === 0 && !isLoading ? `
                <div class="px-3 py-2.5 text-xs text-[var(--text-muted)] italic text-center border border-dashed border-[var(--border-color)] rounded">
                  Keine SLAs vorhanden.<br>
                  <button id="btn-sidebar-create-first-sla" class="tone-warning-fg hover:underline mt-1 font-semibold text-[11px]">+ Erste SLA anlegen</button>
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
        ` : ''}
        <!-- BEREICH 2: TESTZIELE & PROFILE (nur im globalen Bereich) -->
        <!-- ============================================================== -->
        ${isGoalsScope ? `
        <div class="flex flex-col flex-1 min-h-0">
          <!-- Accordion Header -->
          <div class="h-7 px-2.5 flex items-center justify-between bg-[var(--panel-header-bg)] border-b border-[var(--border-color)] cursor-pointer select-none group sec-header" data-toggle-sec="criteria" title="${isCritCollapsed ? 'Testziele aufklappen' : 'Testziele einklappen'}">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${isCritCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)] transition-transform"></i>
              <i data-lucide="target" class="w-3.5 h-3.5 tone-warning-fg"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)] font-sans">
                Testziele &amp; Profile (${criteriaList.length})
              </span>
            </div>
            <div class="flex items-center space-x-1 shrink-0">
              <button id="btn-sidebar-add-criteria" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded" title="Neues Profil erstellen">
                <i data-lucide="plus" class="w-3 h-3 tone-warning-fg"></i>
              </button>
            </div>
          </div>

          <!-- Section Content -->
          ${!isCritCollapsed ? `
            <div class="overflow-y-auto p-1.5 space-y-0.5 flex-1 min-h-0 sec-content" id="sec-content-criteria">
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
          ` : ''}
        </div>

        <!-- ============================================================== -->
        ` : ''}
        <!-- BEREICH 3: KANBAN TASKS (nur im Projekt-Bereich) -->
        <!-- ============================================================== -->
        ${!isGoalsScope ? `
        <div class="flex flex-col flex-1 min-h-0">
          <!-- Accordion Header -->
          <div class="h-7 px-2.5 flex items-center justify-between bg-[var(--panel-header-bg)] border-b border-[var(--border-color)] cursor-pointer select-none group sec-header" data-toggle-sec="tasks" title="${isTasksCollapsed ? 'Kanban Tasks aufklappen' : 'Kanban Tasks einklappen'}">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="${isTasksCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)] transition-transform"></i>
              <i data-lucide="kanban" class="w-3.5 h-3.5 tone-warning-fg"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)] font-sans">
                Kanban Tasks (${tasks.length})
              </span>
            </div>
            <div class="flex items-center space-x-1 shrink-0">
              <button id="btn-sidebar-add-task" class="btn btn-icon btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded" title="Neuen Task anlegen">
                <i data-lucide="plus" class="w-3 h-3 tone-warning-fg"></i>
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
        ` : ''}

      </div>
    </div>
  `;
}
