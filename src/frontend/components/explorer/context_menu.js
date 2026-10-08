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
    menu.className = 'fixed bg-[#18181b] border border-[#27272a] rounded-lg shadow-2xl py-1 z-50 min-w-[180px] text-xs select-none backdrop-blur-md animate-in fade-in duration-100';

    // Position anpassen, damit Menü nicht aus dem Viewport ragt
    const maxX = window.innerWidth - 200;
    const maxY = window.innerHeight - 250;
    const finalX = Math.min(x, maxX);
    const finalY = Math.min(y, maxY);

    menu.style.left = `${finalX}px`;
    menu.style.top = `${finalY}px`;

    menu.innerHTML = items.map((item, idx) => {
      if (item.separator) {
        return `<div class="border-t border-[#27272a] my-1"></div>`;
      }
      return `
        <button class="context-menu-item w-full text-left px-3 py-1.5 flex items-center justify-between text-slate-300 hover:text-white hover:bg-indigo-600 transition group" data-idx="${idx}">
          <div class="flex items-center space-x-2">
            <i data-lucide="${item.icon || 'circle'}" class="w-3.5 h-3.5 text-slate-400 group-hover:text-white"></i>
            <span>${item.label}</span>
          </div>
          ${item.shortcut ? `<span class="text-[10px] text-slate-500 group-hover:text-indigo-200 font-mono">${item.shortcut}</span>` : ''}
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
