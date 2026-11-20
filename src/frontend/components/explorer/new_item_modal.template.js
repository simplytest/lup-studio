/**
 * new_item_modal.template.js
 * Reines HTML-Template für das Modal zum Anlegen einer Datei oder eines Ordners.
 * Strikte Clean-Code-Trennung: Reine Renderfunktion ohne DOM-Zugriffe oder Business-Logik.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Rendert das "Neues Element"-Modal.
 * @param {object} options
 * @param {boolean} options.isScript
 * @param {boolean} options.isFlow
 * @param {boolean} options.isRequests
 * @param {string} options.title
 * @param {string} options.defaultPlaceholder
 * @returns {string} HTML-String
 */
export function renderNewItemModalTemplate({ isScript = true, isFlow = false, isRequests = false, title = '', defaultPlaceholder = '' }) {
  const icon = isRequests ? 'send' : (isFlow ? 'workflow' : (isScript ? 'file-plus' : 'folder-plus'));
  const iconClass = isRequests ? 'tone-teal-fg' : (isFlow ? 'tone-teal-fg' : 'tone-primary-fg');
  const label = isRequests
    ? 'Sammlungsname (.requests.json):'
    : (isFlow ? 'Flow-Dateiname (.flow.json):' : (isScript ? 'Skriptname:' : 'Ordnername:'));
  return `
      <div class="panel max-w-xs w-full shadow-2xl overflow-hidden text-xs select-none">
        <div class="panel-header">
          <div class="flex items-center space-x-2">
            <i data-lucide="${icon}" class="w-4 h-4 ${iconClass}"></i>
            <span class="modal-title font-bold tone-neutral-fg-strong">${escapeHtml(title)}</span>
          </div>
          <button id="btn-close-new-item" class="btn btn-icon">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="panel-body space-y-3">
          <div id="new-item-error-box" class="hidden p-2 rounded tone-danger-bg border tone-danger-bd tone-danger-fg text-[11px]"></div>
          <div>
            <label class="tone-neutral-fg-strong block mb-1 font-medium">${label}</label>
            <input type="text" id="new-item-name" placeholder="${escapeHtml(defaultPlaceholder)}" class="field">
          </div>
        </div>

        <div class="panel-footer">
          <button id="btn-cancel-new-item" class="btn btn-secondary">
            Abbrechen
          </button>
          <button id="btn-submit-new-item" class="btn btn-primary">
            <span>Erstellen</span>
          </button>
        </div>
      </div>
    `;
}
