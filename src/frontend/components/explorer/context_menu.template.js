/**
 * context_menu.template.js
 * Reines HTML-Template für das Kontextmenü (VS-Code-Style Rechtsklick).
 * Strikte Clean-Code-Trennung: Reine Renderfunktion ohne DOM-Zugriffe oder Business-Logik.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Rendert die Einträge eines Kontextmenüs.
 * @param {Array<{separator?: boolean, danger?: boolean, label?: string, icon?: string, shortcut?: string}>} items
 * @returns {string} HTML-String der Menüeinträge
 */
export function renderContextMenuItemsTemplate(items = []) {
  return items.map((item, idx) => {
    if (item.section) {
      return `<div class="context-menu-section">${escapeHtml(item.section)}</div>`;
    }

    if (item.separator) {
      return `<div class="context-menu-separator"></div>`;
    }

    const isDanger = item.danger || (item.label && item.label.toLowerCase().includes('löschen'));
    const shortcut = item.shortcut
      ? `<kbd class="context-menu-shortcut">${escapeHtml(item.shortcut)}</kbd>`
      : '';

    return `
        <button class="context-menu-item ${isDanger ? 'is-error' : ''} ${item.disabled ? 'is-disabled' : ''}"
                data-idx="${idx}"
                ${item.disabled ? 'disabled aria-disabled="true"' : ''}>
          <div class="flex items-center space-x-2.5">
            <i data-lucide="${escapeHtml(item.icon || 'circle')}" class="w-3.5 h-3.5 shrink-0"></i>
            <span class="font-medium">${escapeHtml(item.label || '')}</span>
          </div>
          ${shortcut}
        </button>
      `;
  }).join('');
}
