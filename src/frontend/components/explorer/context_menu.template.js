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
    if (item.separator) {
      return `<div class="context-menu-separator my-1 border-t mx-1 opacity-20"></div>`;
    }

    const isDanger = item.danger || (item.label && item.label.toLowerCase().includes('löschen'));
    const shortcut = item.shortcut
      ? `<kbd class="context-menu-shortcut text-[10px] px-1.5 py-0.5 rounded font-mono">${escapeHtml(item.shortcut)}</kbd>`
      : '';

    return `
        <button class="context-menu-item ${isDanger ? 'is-error' : ''} w-[calc(100%-8px)] mx-1 text-left px-2.5 py-1.5 rounded-md flex items-center justify-between text-xs transition duration-150 cursor-pointer group" data-idx="${idx}">
          <div class="flex items-center space-x-2.5">
            <i data-lucide="${escapeHtml(item.icon || 'circle')}" class="w-3.5 h-3.5 shrink-0"></i>
            <span class="font-medium">${escapeHtml(item.label || '')}</span>
          </div>
          ${shortcut}
        </button>
      `;
  }).join('');
}
