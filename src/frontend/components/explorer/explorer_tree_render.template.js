import { escapeHtml } from '../../utils/html.js';

export function renderOpenFilesSectionTemplate(tabs = [], isCollapsed = false) {
  if (!tabs.length) return '';

  return `
    <section class="open-editors-section">
      <button type="button"
              class="btn btn-secondary open-editors-header"
              data-action="toggle-open-editors"
              aria-expanded="${!isCollapsed}">
        <span class="open-editors-heading">
          <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
          <span>Offene Dateien</span>
        </span>
        <span class="badge badge-slate font-mono">${tabs.length}</span>
      </button>
      ${isCollapsed ? '' : `
        <div class="open-editors-list">
          ${tabs.map(tab => `
            <div class="open-editor-node ${tab.active ? 'is-active' : ''}"
                 data-open-editor-tab-id="${escapeHtml(tab.id)}"
                 data-dirty="${tab.isDirty ? 'true' : 'false'}"
                 role="button"
                 tabindex="0"
                 title="${escapeHtml(tab.name)} · ${tab.isExternalFile ? 'extern geöffnet' : 'im Workspace geöffnet'}">
              <i data-lucide="file-code-2" class="w-3.5 h-3.5 shrink-0"></i>
              <span class="open-editors-name">${escapeHtml(tab.name)}</span>
              ${tab.isDirty ? '<span class="open-editors-dirty" aria-label="Ungespeicherte Änderungen"></span>' : ''}
              ${tab.isExternalFile ? `
                <span class="badge badge-slate">extern</span>
                <button type="button"
                        class="btn btn-icon"
                        data-import-open-editor-tab-id="${escapeHtml(tab.id)}"
                        title="Datei in den Workspace importieren"
                        aria-label="${escapeHtml(tab.name)} in den Workspace importieren">
                  <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                </button>
              ` : ''}
            </div>
          `).join('')}
        </div>
      `}
    </section>
  `;
}

export function renderWorkspaceTrashSectionTemplate(entries = []) {
  return `
    <section class="space-y-0.5">
      <div class="trash-section-header px-2 py-1 rounded flex items-center justify-between" title="Gelöschte Workspaces">
        <div class="flex items-center space-x-1.5 truncate">
          <i data-lucide="archive" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
          <span class="font-bold text-xs folder-name text-[var(--text-main)]">Workspaces</span>
        </div>
        <span class="badge badge-slate font-mono">${entries.length}</span>
      </div>
      <div class="folder-children pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
        ${entries.length
          ? entries.map(entry => `
            <div class="trash-node workspace-trash-node group p-1.5 rounded flex items-center justify-between"
                 data-workspace-trash-id="${escapeHtml(entry.id)}" title="${escapeHtml(entry.name)}">
              <div class="flex items-center space-x-1.5 truncate">
                <i data-lucide="folder-archive" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
                <span class="truncate font-mono">${escapeHtml(entry.name)}</span>
                <span class="badge badge-slate">${escapeHtml(entry.engine_type)}</span>
              </div>
              <div class="flex items-center space-x-1 shrink-0 opacity-0 group-hover:opacity-100">
                <button class="btn btn-icon btn-restore-workspace-trash p-0.5 tone-success-fg"
                        data-workspace-trash-id="${escapeHtml(entry.id)}"
                        title="Workspace wiederherstellen" aria-label="'${escapeHtml(entry.name)}' wiederherstellen">
                  <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                </button>
                <button class="btn btn-icon btn-purge-workspace-trash p-0.5 tone-danger-fg"
                        data-workspace-trash-id="${escapeHtml(entry.id)}"
                        title="Workspace endgültig löschen" aria-label="'${escapeHtml(entry.name)}' endgültig löschen">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          `).join('')
          : '<div class="px-2 py-1 text-[11px] text-[var(--text-muted)] italic">Keine gelöschten Workspaces</div>'}
      </div>
    </section>
  `;
}
