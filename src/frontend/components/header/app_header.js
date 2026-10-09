import { themeService } from '../../services/theme_service.js';

/**
 * AppHeader Komponente (Ganz oben im VS Code / Desktop-Studio Style)
 * - 32x32 Icon & Name "LuP Studio" mit DEV-Badge
 * - Hintergrund farblich identisch zum linken Buttonbereich (Activity Bar)
 * - Pop-up Benachrichtigungen / Messages im Header mit Auto-Fadeout
 * - Schnelle Aktionen rechts: Theme-Toggle & Hilfe-Button (?)
 */
export class AppHeader {
  constructor(onThemeToggle) {
    this.onThemeToggle = onThemeToggle;
    this.activeProject = null;
    this.toastTimer = null;

    // Globale Helper-Funktion für Benachrichtigungen im Header
    window.luprunnerNotify = (text, type, duration) => this.showMessage(text, type, duration);
  }

  render(container) {
    this.container = container;
    if (!this.container) return;

    const isDark = themeService.getTheme() === 'dark';
    const projectName = this.activeProject?.name || 'Kein Projekt geöffnet';
    const engineType = this.activeProject?.engine_type || '';

    this.container.innerHTML = `
      <header class="app-header h-10 flex items-center justify-between px-3 shrink-0 z-40 select-none relative transition-colors">
        <!-- LINKS: 32x32 Icon + App-Name "LuP Studio" mit DEV-Badge -->
        <div class="flex items-center space-x-2.5 shrink-0 z-10">
          <img src="./assets/app_icon_32.png" 
               alt="LuP Studio" 
               class="w-8 h-8 rounded object-cover shadow-sm ring-1 ring-white/10 shrink-0" 
               width="32" 
               height="32">
          <div class="flex items-center space-x-2">
            <span class="font-bold text-[13px] tracking-tight text-slate-100 font-sans flex items-center gap-1.5">
              <span>LuP Studio</span>
              <span class="badge text-[9px] py-0 px-1 font-mono uppercase tracking-normal bg-amber-500/15 text-amber-400 border-amber-500/30">DEV</span>
            </span>
          </div>
        </div>

        <!-- MITTE: Aktives Projekt oder Dynamische Popup-Nachricht -->
        <div class="flex-1 flex items-center justify-center px-4 overflow-hidden relative h-full">
          <!-- STANDARD-ANZEIGE: Aktives Projekt (Command Center Style) -->
          <div id="header-project-badge" class="flex items-center space-x-2 text-xs bg-[#18181f] border border-[#27272a] rounded px-3 py-1 shadow-inner truncate transition-all duration-200">
            <i data-lucide="${this.activeProject ? 'folder-check' : 'folder'}" class="w-3.5 h-3.5 ${this.activeProject ? 'text-indigo-400' : 'text-slate-500'} shrink-0"></i>
            <span class="font-medium text-slate-300 truncate" id="header-project-name">${this.escape(projectName)}</span>
            ${engineType ? `
              <span class="badge text-[9px] py-0 px-1 font-mono uppercase shrink-0">${engineType}</span>
            ` : ''}
          </div>

          <!-- POPUP MESSAGE TOAST IM HEADER (Verschwindet automatisch) -->
          <div id="header-toast" class="absolute inset-0 flex items-center justify-center pointer-events-none transition-all duration-300 transform -translate-y-full opacity-0">
            <div id="header-toast-pill" class="flex items-center space-x-2 px-3.5 py-1 rounded-full text-xs font-medium shadow-xl border pointer-events-auto backdrop-blur-md transition-all">
              <i id="header-toast-icon" data-lucide="check-circle" class="w-3.5 h-3.5 shrink-0"></i>
              <span id="header-toast-text" class="truncate max-w-sm"></span>
              <button id="header-toast-close" class="hover:opacity-75 p-0.5 ml-1.5 opacity-70 cursor-pointer" title="Schließen">
                <i data-lucide="x" class="w-2.5 h-2.5"></i>
              </button>
            </div>
          </div>
        </div>

        <!-- RECHTS: Schnellaktionen (Theme & Hilfe) -->
        <div class="flex items-center space-x-1.5 text-xs shrink-0 z-10">
          <!-- THEME SWITCHER -->
          <button id="header-btn-theme" class="btn btn-icon p-1.5" title="Design wechseln (${isDark ? 'Zu Hell wechseln' : 'Zu Dunkel wechseln'})">
            <i data-lucide="${isDark ? 'sun' : 'moon'}" class="w-4 h-4 ${isDark ? 'text-amber-400' : 'text-indigo-400'}"></i>
          </button>

          <!-- HILFE & TASTENKÜRZEL (?) -->
          <button id="header-btn-help" class="btn btn-icon p-1.5" title="Hilfe & Dokumentation (?)">
            <i data-lucide="help-circle" class="w-4 h-4 text-slate-400 hover:text-indigo-400"></i>
          </button>
        </div>
      </header>
    `;

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  setProject(project) {
    this.activeProject = project;
    const badge = this.container?.querySelector('#header-project-name');
    if (badge) {
      badge.textContent = project?.name || 'Kein Projekt geöffnet';
    } else {
      this.render(this.container);
    }
  }

  setUser(user) {
    this.currentUser = user;
  }

  /**
   * Zeigt eine Pop-up-Nachricht im Header an, die nach durationMs automatisch verschwindet.
   * @param {string} text - Anzeigetext
   * @param {'success'|'info'|'warning'|'error'} type - Typ der Meldung
   * @param {number} durationMs - Anzeigedauer in Millisekunden (Standard: 3500ms)
   */
  showMessage(text, type = 'success', durationMs = 3500) {
    if (!this.container) return;

    const toast = this.container.querySelector('#header-toast');
    const pill = this.container.querySelector('#header-toast-pill');
    const icon = this.container.querySelector('#header-toast-icon');
    const label = this.container.querySelector('#header-toast-text');
    const projectBadge = this.container.querySelector('#header-project-badge');

    if (!toast || !pill || !icon || !label) return;

    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }

    label.textContent = text;

    // Reset Typ-Klassen
    pill.className = 'flex items-center space-x-2 px-3.5 py-1 rounded-full text-xs font-medium shadow-xl border pointer-events-auto backdrop-blur-md transition-all';

    let iconName = 'check-circle-2';
    if (type === 'success') {
      pill.classList.add('bg-emerald-950/90', 'border-emerald-500/40', 'text-emerald-300');
      iconName = 'check-circle-2';
    } else if (type === 'warning') {
      pill.classList.add('bg-amber-950/90', 'border-amber-500/40', 'text-amber-300');
      iconName = 'alert-triangle';
    } else if (type === 'error') {
      pill.classList.add('bg-rose-950/90', 'border-rose-500/40', 'text-rose-300');
      iconName = 'alert-circle';
    } else {
      pill.classList.add('bg-indigo-950/90', 'border-indigo-500/40', 'text-indigo-300');
      iconName = 'info';
    }

    icon.setAttribute('data-lucide', iconName);
    if (window.lucide) window.lucide.createIcons();

    // Einblenden: Projektbadge dezent dimmen und Toast hineingleiten lassen
    if (projectBadge) projectBadge.classList.add('opacity-0', 'scale-95');
    toast.classList.remove('-translate-y-full', 'opacity-0');
    toast.classList.add('translate-y-0', 'opacity-100');

    // Automatisches Ausblenden
    this.toastTimer = setTimeout(() => {
      this.hideMessage();
    }, durationMs);
  }

  hideMessage() {
    if (!this.container) return;
    const toast = this.container.querySelector('#header-toast');
    const projectBadge = this.container.querySelector('#header-project-badge');

    if (toast) {
      toast.classList.remove('translate-y-0', 'opacity-100');
      toast.classList.add('-translate-y-full', 'opacity-0');
    }
    if (projectBadge) {
      projectBadge.classList.remove('opacity-0', 'scale-95');
    }

    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  openHelpModal() {
    const existing = document.getElementById('modal-help-shortcuts');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'modal-help-shortcuts';
    modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 select-none';
    modal.innerHTML = `
      <div class="panel max-w-md w-full shadow-2xl overflow-hidden text-xs">
        <div class="panel-header flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="help-circle" class="w-4 h-4 text-indigo-400"></i>
            <span class="modal-title font-bold text-slate-200">LuP Studio – Hilfe & Shortcuts</span>
          </div>
          <button id="btn-close-help" class="btn btn-icon">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="panel-body space-y-4 p-4">
          <!-- VERSION & STATUS -->
          <div class="flex items-center justify-between p-2.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-slate-300">
            <div class="flex items-center space-x-2">
              <img src="./assets/app_icon_32.png" class="w-6 h-6 rounded" alt="LuP Studio">
              <span class="font-bold">LuP Studio</span>
            </div>
            <span class="badge text-[10px] font-mono bg-amber-500/20 text-amber-400 border-amber-500/30">v0.1 DEV</span>
          </div>

          <!-- TASTENKOMBINATIONEN -->
          <div>
            <span class="text-slate-400 block font-semibold mb-2 uppercase text-[10px] tracking-wider">Tastenkombinationen</span>
            <div class="space-y-1.5 font-mono text-[11px]">
              <div class="flex items-center justify-between p-1.5 rounded bg-slate-900/60 border border-[#27272a]">
                <span class="text-slate-300 font-sans">1-VU Probelauf starten</span>
                <kbd class="px-1.5 py-0.5 rounded bg-[#27272a] text-emerald-400 font-bold text-[10px]">F5</kbd>
              </div>
              <div class="flex items-center justify-between p-1.5 rounded bg-slate-900/60 border border-[#27272a]">
                <span class="text-slate-300 font-sans">Laufenden Testlauf abbrechen</span>
                <kbd class="px-1.5 py-0.5 rounded bg-[#27272a] text-rose-400 font-bold text-[10px]">Shift + F5</kbd>
              </div>
              <div class="flex items-center justify-between p-1.5 rounded bg-slate-900/60 border border-[#27272a]">
                <span class="text-slate-300 font-sans">Skript speichern</span>
                <kbd class="px-1.5 py-0.5 rounded bg-[#27272a] text-slate-300 text-[10px]">Cmd / Ctrl + S</kbd>
              </div>
              <div class="flex items-center justify-between p-1.5 rounded bg-slate-900/60 border border-[#27272a]">
                <span class="text-slate-300 font-sans">Browser DevTools öffnen</span>
                <kbd class="px-1.5 py-0.5 rounded bg-[#27272a] text-slate-300 text-[10px]">F12 / Cmd+Opt+I</kbd>
              </div>
            </div>
          </div>

          <!-- SCHNELLSTART INFOS -->
          <div class="text-[11px] text-slate-400 space-y-1">
            <span class="text-slate-400 block font-semibold uppercase text-[10px] tracking-wider">Schnellstart</span>
            <p>• <strong>HAR Studio:</strong> Klicke auf ein Skript oder erstelle eine Browser-Aufzeichnung zur automatischen k6-Generierung.</p>
            <p>• <strong>1-VU Output:</strong> Das Terminal-Panel unten streamt Live-HTTP-Aufrufe und Antwortzeiten direkt auf deiner Festplatte.</p>
          </div>
        </div>

        <div class="panel-footer flex justify-end p-3">
          <button id="btn-dismiss-help" class="btn btn-secondary">
            Verstanden
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();

    modal.querySelector('#btn-close-help').onclick = () => modal.remove();
    modal.querySelector('#btn-dismiss-help').onclick = () => modal.remove();
  }

  bindEvents() {
    if (!this.container) return;

    const btnTheme = this.container.querySelector('#header-btn-theme');
    if (btnTheme) {
      btnTheme.onclick = () => {
        if (this.onThemeToggle) this.onThemeToggle();
        else {
          themeService.toggleTheme();
          this.render(this.container);
        }
      };
    }

    const btnHelp = this.container.querySelector('#header-btn-help');
    if (btnHelp) {
      btnHelp.onclick = () => this.openHelpModal();
    }

    const toastClose = this.container.querySelector('#header-toast-close');
    if (toastClose) {
      toastClose.onclick = () => this.hideMessage();
    }
  }

  escape(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
