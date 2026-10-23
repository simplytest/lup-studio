/**
 * project_modal.template.js
 * Reines HTML-Template für das Projekt-Modal (anlegen / bearbeiten).
 * Strikte Clean-Code-Trennung: Reine Renderfunktion ohne DOM-Zugriffe oder Business-Logik.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Rendert das Projekt-Modal.
 * @param {object} options
 * @param {boolean} options.isEdit
 * @param {string} options.selectedIcon
 * @param {string[]} options.availableIcons
 * @param {object|null} options.editingProject
 * @param {string} options.defaultWorkspacePath
 * @returns {string} HTML-String
 */
export function renderProjectModalTemplate({
  isEdit = false,
  selectedIcon = '⚡',
  availableIcons = [],
  editingProject = null,
  defaultWorkspacePath = ''
}) {
  const project = editingProject || {};
  const localDiskPath = project.config_json?.local_disk_path || 'Nicht hinterlegt';
  const engineLabel = project.engine_type === 'k6'
    ? 'Grafana k6 (Modern JavaScript / 50k VUs)'
    : 'Apache JMeter (Legacy XML / .jmx)';

  const iconPalette = availableIcons.map((ic) => `
                    <button type="button" class="btn btn-ghost p-1.5 text-base" data-icon="${escapeHtml(ic)}">
                      ${escapeHtml(ic)}
                    </button>
                  `).join('');

  const engineSection = isEdit ? `
              <div class="disabled-engine-box w-full bg-[#1e1e26]/50 border border-[#27272a] rounded px-3 py-1.5 tone-neutral-fg flex items-center justify-between">
                <span>${escapeHtml(engineLabel)}</span>
                <span class="badge font-mono uppercase">${escapeHtml(project.engine_type || '')}</span>
              </div>
            ` : `
              <select id="proj-engine" class="field">
                <option value="k6">Grafana k6 (Modern JavaScript / 50k VUs)</option>
                <option value="jmeter">Apache JMeter (Legacy XML / .jmx)</option>
              </select>
            `;

  const workspaceSection = isEdit ? `
            <div>
              <label class="tone-neutral-fg block mb-1 font-medium">Lokaler Git-Pfad auf Festplatte:</label>
              <div class="font-mono git-path-display bg-[#141418] px-2 py-1.5 rounded tone-neutral-fg-strong border border-[#27272a] text-[11px] truncate" title="${escapeHtml(project.config_json?.local_disk_path || '')}">
                ${escapeHtml(localDiskPath)}
              </div>
            </div>
          ` : `
            <div>
              <label class="tone-neutral-fg-strong block mb-1 font-medium">Workspace-Verzeichnis (Festplatte):</label>
              <input type="text" id="proj-workspace" value="${escapeHtml(defaultWorkspacePath || '~/.luprunner/workspaces')}" placeholder="~/.luprunner/workspaces" class="field font-mono text-[11px]">
              <span class="text-[10px] tone-neutral-fg mt-0.5 block">Basispfad, in dem der Projektordner und das Git-Repo angelegt werden.</span>
            </div>

            <div class="info-box-git p-2.5 rounded text-[11px] space-y-1">
              <div class="flex items-center space-x-1.5 font-semibold info-box-git-title">
                <i data-lucide="git-branch" class="w-3.5 h-3.5"></i>
                <span>Automatische Git-Initialisierung</span>
              </div>
              <div class="info-box-git-desc">Erstellt einen physischen Ordner mit <code>git init -b main</code>, starter-Skript und initialem Commit auf Ihrer Festplatte.</div>
            </div>
          `;

  return `
      <div class="panel max-w-sm w-full shadow-2xl overflow-hidden text-xs select-none">
        <!-- HEADER -->
        <div class="panel-header">
          <div class="flex items-center space-x-2">
            <i data-lucide="${isEdit ? 'edit-3' : 'folder-plus'}" class="w-4 h-4 ${isEdit ? 'tone-primary-fg' : 'tone-success-fg'}"></i>
            <span class="modal-title font-bold tone-neutral-fg-strong">${isEdit ? 'Projekt bearbeiten / umbenennen' : 'Neues Lasttest-Projekt anlegen'}</span>
          </div>
          <button id="btn-close-project-modal" class="btn btn-icon">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- FORM CONTENT -->
        <div class="panel-body space-y-3.5">
          <div id="project-error-box" class="hidden p-2 rounded tone-danger-bg border tone-danger-bd tone-danger-fg text-[11px]"></div>

          <!-- PROJEKTNAME & ICON AUSWAHL -->
          <div>
            <label class="tone-neutral-fg-strong block mb-1 font-medium">Projekt-Icon & Name:</label>
            <div class="flex items-center space-x-2">
              <div class="relative">
                <button type="button" id="btn-project-icon-picker" class="btn btn-secondary w-9 h-8 text-base shadow-sm" title="Icon auswählen">
                  <span id="selected-icon-display">${escapeHtml(selectedIcon)}</span>
                </button>
                <!-- ICON PALETTE POPOVER -->
                <div id="icon-palette-popover" class="hidden absolute top-10 left-0 panel shadow-2xl p-2 z-50 grid grid-cols-4 gap-1.5 w-44">
                  ${iconPalette}
                </div>
              </div>
              <input type="text" id="proj-name" value="${isEdit ? escapeHtml(project.name) : ''}" placeholder="z. B. Checkout API" class="field flex-1">
            </div>
          </div>

          <!-- ENGINE AUSWAHL (im Edit-Modus fixiert) -->
          <div>
            <label class="tone-neutral-fg-strong block mb-1 font-medium">Lasttest-Engine:</label>
            ${engineSection}
          </div>

          <!-- BESCHREIBUNG -->
          <div>
            <label class="tone-neutral-fg-strong block mb-1 font-medium">Beschreibung (optional):</label>
            <textarea id="proj-desc" rows="2" placeholder="Kurze Beschreibung des Lastszenarios" class="field resize-none">${isEdit ? escapeHtml(project.description || '') : ''}</textarea>
          </div>

          <!-- WORKSPACE PFAD -->
          ${workspaceSection}
        </div>

        <!-- FOOTER -->
        <div class="panel-footer">
          <button id="btn-cancel-project" class="btn btn-secondary">
            Abbrechen
          </button>
          <button id="btn-submit-project" class="btn btn-primary">
            <span>${isEdit ? 'Änderungen speichern' : 'Projekt initialisieren'}</span>
          </button>
        </div>
      </div>
    `;
}
