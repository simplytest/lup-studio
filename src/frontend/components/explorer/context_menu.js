/**
 * Kontextmenü Komponente für VS-Code-Style Rechtsklick
 */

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
    menu.className = 'fixed rounded-lg py-1.5 z-50 min-w-[190px] text-xs select-none backdrop-blur-md animate-in fade-in duration-100';

    // Position anpassen, damit Menü nicht aus dem Viewport ragt
    const maxX = window.innerWidth - 210;
    const maxY = window.innerHeight - 260;
    const finalX = Math.max(10, Math.min(x, maxX));
    const finalY = Math.max(10, Math.min(y, maxY));

    menu.style.left = `${finalX}px`;
    menu.style.top = `${finalY}px`;

    menu.innerHTML = items.map((item, idx) => {
      if (item.separator) {
        return `<div class="context-menu-separator my-1 border-t mx-1"></div>`;
      }
      const isDanger = item.danger || (item.label && item.label.toLowerCase().includes('löschen'));
      return `
        <button class="context-menu-item ${isDanger ? 'item-danger' : ''} w-[calc(100%-8px)] mx-1 text-left px-2.5 py-1.5 rounded-md flex items-center justify-between text-xs transition duration-150 cursor-pointer group" data-idx="${idx}">
          <div class="flex items-center space-x-2.5">
            <i data-lucide="${item.icon || 'circle'}" class="w-3.5 h-3.5 shrink-0"></i>
            <span class="font-medium">${item.label}</span>
          </div>
          ${item.shortcut ? `<kbd class="context-menu-shortcut text-[10px] px-1.5 py-0.5 rounded font-mono">${item.shortcut}</kbd>` : ''}
        </button>
      `;
    }).join('');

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
