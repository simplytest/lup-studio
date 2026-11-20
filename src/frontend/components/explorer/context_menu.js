/**
 * Kontextmenü Komponente für VS-Code-Style Rechtsklick
 */

import { renderContextMenuItemsTemplate } from './context_menu.template.js?v=20261120c';

export class ContextMenu {
  constructor() {
    this.menuEl = null;
    this.closeHandler = (e) => this.handleOutsideClick(e);
    this.keyHandler = (e) => {
      if (e.key === 'Escape') this.close();
    };
  }

  open(x, y, items = []) {
    this.close();

    const menu = document.createElement('div');
    menu.id = 'explorer-context-menu';
    menu.className = 'context-menu';

    menu.innerHTML = renderContextMenuItemsTemplate(items);

    document.body.appendChild(menu);
    this.menuEl = menu;

    // Measure after attaching to the viewport portal so narrow sidebars cannot clip it.
    const bounds = menu.getBoundingClientRect();
    const padding = 8;
    const finalX = Math.max(padding, Math.min(x, window.innerWidth - bounds.width - padding));
    const finalY = Math.max(padding, Math.min(y, window.innerHeight - bounds.height - padding));
    menu.style.left = `${finalX}px`;
    menu.style.top = `${finalY}px`;

    if (window.lucide) window.lucide.createIcons();

    // Event Handler für Klicks auf Einträge
    menu.querySelectorAll('.context-menu-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.disabled) return;
        const idx = parseInt(btn.getAttribute('data-idx'), 10);
        const item = items[idx];
        this.close();
        if (item && item.action) item.action();
      });
    });

    setTimeout(() => {
      document.addEventListener('click', this.closeHandler);
      document.addEventListener('keydown', this.keyHandler);
    }, 10);
  }

  close() {
    if (this.menuEl) {
      this.menuEl.remove();
      this.menuEl = null;
    }
    document.removeEventListener('click', this.closeHandler);
    document.removeEventListener('keydown', this.keyHandler);
  }

  handleOutsideClick(e) {
    if (this.menuEl && !this.menuEl.contains(e.target)) {
      this.close();
    }
  }
}
