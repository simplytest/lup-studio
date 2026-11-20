/**
 * backlog_view.template.js
 * Reines HTML-Template für die Backlog & Anforderungen View.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 */

import { renderSlaTabTemplate } from './sla_tab.template.js';
import { renderTestCriteriaTabTemplate } from './test_criteria.template.js';
import { renderKanbanTabTemplate } from './kanban.template.js';

import { escapeHtml } from '../../utils/html.js';

export function renderBacklogViewTemplate({
  projectName = '',
  scope = 'backlog', // 'backlog' = projektbezogen | 'goals' = globale SLAs & Testziele
  activeTab = 'sla', // 'sla' | 'criteria' | 'kanban'
  slaClasses = [],
  selectedSla = null,
  editingSlaId = null,
  isCreatingSla = false,
  isEditingSla = false,
  isLoadingSlas = false,
  slaError = '',
  criteriaList = [],
  selectedCriteria = null,
  editingCriteriaId = null,
  isCreatingCriteria = false,
  isEditingCriteria = false,
  tasks = [],
  selectedTask = null,
  isEditingTask = false,
  scripts = [],
  inspectorOpen = true,
  inspectorWidth = 320,
  inspectorEntity = null
}) {
  const safeProjectName = escapeHtml(projectName || 'Projekt');

  const isGoalsScope = scope === 'goals';
  const headerIcon = isGoalsScope ? 'shield' : 'check-square';
  const headerTitle = isGoalsScope ? 'SLAs &amp; Testziele' : 'Backlog &amp; Anforderungen';

  const allTabs = [
    { id: 'sla', icon: 'shield', label: 'SLA-Klassen &amp; Schwellwerte' },
    { id: 'criteria', icon: 'target', label: 'Testziele &amp; Lastprofile' },
    { id: 'kanban', icon: 'kanban', label: 'Kanban Board &amp; Tasks' }
  ];
  const scopeTabs = allTabs.filter(tab => isGoalsScope ? tab.id !== 'kanban' : tab.id === 'kanban');
  const effectiveTab = scopeTabs.some(tab => tab.id === activeTab) ? activeTab : scopeTabs[0].id;

  const renderTabButton = (tab) => `
    <button class="px-3 py-1 rounded text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${effectiveTab === tab.id ? 'tone-warning-solid text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" 
            data-backlog-tab="${tab.id}">
      <i data-lucide="${tab.icon}" class="w-3.5 h-3.5"></i>
      <span>${tab.label}</span>
    </button>
  `;

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      
      <!-- TOP HEADER -->
      <div class="h-12 px-6 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3 min-w-0">
          <div class="p-1.5 rounded-lg tone-warning-bg tone-warning-fg">
            <i data-lucide="${headerIcon}" class="w-4 h-4"></i>
          </div>
          <div class="flex items-center space-x-2 min-w-0">
            <span class="text-sm font-bold text-[var(--text-main)] truncate">${headerTitle}</span>
            <span class="text-[11px] text-[var(--text-muted)] font-mono truncate">(${safeProjectName})</span>
          </div>
        </div>

        <!-- TABS SWITCHER (je nach Bereich eingeschränkt) + Inspector-Toggle -->
        <div class="flex items-center space-x-2 shrink-0">
          <div class="flex items-center bg-[var(--bg-subtle)] p-1 rounded-lg border border-[var(--border-color)]">
            ${scopeTabs.map(renderTabButton).join('')}
          </div>
          <button id="btn-toggle-backlog-inspector" class="btn btn-icon btn-sm p-1.5 rounded transition ${inspectorOpen ? 'tone-warning-fg tone-warning-bg' : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'}" title="${inspectorOpen ? 'Details ausblenden' : 'Details einblenden'}" aria-label="Details ein-/ausblenden">
            <i data-lucide="panel-right" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- ARBEITSBEREICH: Inhalt (Mitte) + Inspector (Rechts) -->
      <div class="flex-1 flex overflow-hidden">
        <div class="flex-1 overflow-y-auto p-6 min-w-0">
          ${effectiveTab === 'sla' ? renderSlaTabTemplate({
            slaClasses,
            selectedSla,
            editingSlaId,
            isCreatingSla,
            isEditing: isEditingSla,
            isLoading: isLoadingSlas,
            errorMessage: slaError
          }) : effectiveTab === 'criteria' ? renderTestCriteriaTabTemplate({
            criteriaList,
            selectedCriteria,
            editingCriteriaId,
            isCreatingCriteria,
            isEditing: isEditingCriteria
          }) : renderKanbanTabTemplate({
            tasks,
            editingTask: selectedTask,
            isEditing: isEditingTask,
            scripts
          })}
        </div>

        ${inspectorOpen ? `
          <div id="backlog-inspector-splitter" class="w-1.5 h-full cursor-col-resize hover-tone-warning-bg-strong bg-[var(--border-color)] transition-colors shrink-0 z-20" title="Inspector-Breite anpassen"></div>
          <div id="backlog-inspector-panel" class="border-l border-[var(--border-color)] bg-[var(--vscode-sidebar)] flex flex-col h-full shrink-0 overflow-hidden" style="width: ${inspectorWidth}px;">
            ${renderInspectorPanel({ entity: inspectorEntity, scope })}
          </div>
        ` : ''}
      </div>

    </div>
  `;
}

/**
 * Rechtes Inspector-Panel: zeigt die Eigenschaften der in der Seitenleiste gewählten Entität.
 */
function renderInspectorPanel({ entity = null, scope = 'backlog' }) {
  const title = entity ? (entity.name || entity.title || '') : '';
  return `
    <div class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--explorer-header-bg)] flex items-center justify-between shrink-0">
      <div class="flex items-center space-x-1.5 min-w-0">
        <i data-lucide="info" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
        <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-main)] font-sans truncate">Details</span>
      </div>
      ${title ? `<span class="badge badge-indigo text-[9px] truncate max-w-[130px] font-mono">${escapeHtml(title)}</span>` : ''}
    </div>
    <div class="flex-1 overflow-y-auto p-2.5 text-xs space-y-1.5 font-sans">
      ${entity ? renderEntityProperties(entity) : `
        <div class="py-6 text-center text-xs text-[var(--text-muted)] italic">
          ${scope === 'goals'
            ? 'Wähle eine SLA oder ein Testziel aus, um Details anzuzeigen.'
            : 'Wähle einen Task aus, um Details anzuzeigen.'}
        </div>
      `}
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
