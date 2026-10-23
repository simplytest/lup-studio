/**
 * Kontextmenü Komponente für VS-Code-Style Rechtsklick
 */

import { renderContextMenuItemsTemplate } from './context_menu.template.js';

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
    menu.className = 'panel fixed py-1.5 z-50 min-w-[190px] text-xs select-none shadow-2xl animate-in fade-in duration-100';

    // Position anpassen, damit Menü nicht aus dem Viewport ragt
    const maxX = window.innerWidth - 210;
    const maxY = window.innerHeight - 260;
    const finalX = Math.max(10, Math.min(x, maxX));
    const finalY = Math.max(10, Math.min(y, maxY));

    menu.style.left = `${finalX}px`;
    menu.style.top = `${finalY}px`;

    menu.innerHTML = renderContextMenuItemsTemplate(items);

    document.body.appendChild(menu);
    this.menuEl = menu;

    if (window.lucide) window.lucide.createIcons();

    // Event Handler für Klicks auf Einträge
    menu.querySelectorAll('.context-menu-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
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
