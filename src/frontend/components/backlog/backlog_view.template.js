/**
 * backlog_view.template.js
 * Reines HTML-Template für die Backlog & Anforderungen View.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 */

import { renderSlaTabTemplate } from './sla_tab.template.js';
import { renderTestCriteriaTabTemplate } from './test_criteria.template.js';
import { renderKanbanTabTemplate } from './kanban.template.js';

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderBacklogViewTemplate({
  projectName = '',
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
  scripts = []
}) {
  const safeProjectName = escapeHtml(projectName || 'Projekt');

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      
      <!-- TOP HEADER -->
      <div class="h-12 px-6 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3 min-w-0">
          <div class="p-1.5 rounded-lg bg-orange-500/10 text-orange-500">
            <i data-lucide="check-square" class="w-4 h-4"></i>
          </div>
          <div class="flex items-center space-x-2 min-w-0">
            <span class="text-sm font-bold text-[var(--text-main)] truncate">Backlog &amp; Anforderungen</span>
            <span class="text-[11px] text-[var(--text-muted)] font-mono truncate">(${safeProjectName})</span>
          </div>
        </div>

        <!-- 3 TABS SWITCHER -->
        <div class="flex items-center bg-[var(--bg-subtle)] p-1 rounded-lg border border-[var(--border-color)]">
          <button class="px-3 py-1 rounded text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${activeTab === 'sla' ? 'bg-orange-500 text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" 
                  data-backlog-tab="sla">
            <i data-lucide="shield" class="w-3.5 h-3.5"></i>
            <span>SLA-Klassen &amp; Schwellwerte</span>
          </button>
          <button class="px-3 py-1 rounded text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${activeTab === 'criteria' ? 'bg-orange-500 text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" 
                  data-backlog-tab="criteria">
            <i data-lucide="target" class="w-3.5 h-3.5"></i>
            <span>Testziele &amp; Lastprofile</span>
          </button>
          <button class="px-3 py-1 rounded text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${activeTab === 'kanban' ? 'bg-orange-500 text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" 
                  data-backlog-tab="kanban">
            <i data-lucide="kanban" class="w-3.5 h-3.5"></i>
            <span>Kanban Board &amp; Tasks</span>
          </button>
        </div>
      </div>

      <!-- MAIN CONTENT AREA -->
      <div class="flex-1 overflow-y-auto p-6 w-full">
        ${activeTab === 'sla' ? renderSlaTabTemplate({
          slaClasses,
          selectedSla,
          editingSlaId,
          isCreatingSla,
          isEditing: isEditingSla,
          isLoading: isLoadingSlas,
          errorMessage: slaError
        }) : activeTab === 'criteria' ? renderTestCriteriaTabTemplate({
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

    </div>
  `;
}
