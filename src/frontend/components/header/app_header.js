import { themeService } from '../../services/theme_service.js';
import { renderAppHeaderTemplate } from './app_header.template.js';
import { HelpModal } from './help_modal.js';

/**
 * AppHeader Controller (Ganz oben im VS Code / Desktop-Studio Style)
 * Trennung nach Option A: Reiner Controller ohne inline HTML-Markup.
 */
export class AppHeader {
  constructor(onThemeToggle, onNavBack, onNavForward, onOpenCommandPalette) {
    this.onThemeToggle = onThemeToggle;
    this.onNavBack = onNavBack;
    this.onNavForward = onNavForward;
    this.onOpenCommandPalette = onOpenCommandPalette;
    this.canGoBack = false;
    this.canGoForward = false;
    this.activeProject = null;
    this.currentUser = null;
    this.toastTimer = null;
    this.helpModal = new HelpModal();

    // Globale Helper-Funktion für Benachrichtigungen im Header
    window.luprunnerNotify = (text, type = 'info', duration = 3500, recordInLog = true) => {
      this.showMessage(text, type, duration);
      if (recordInLog && typeof window.logService !== 'undefined') {
        window.logService.log(type, text, 'System', null, false);
      }
    };
  }

  render(container) {
    this.container = container;
    if (!this.container) return;

    const isDark = themeService.getTheme() === 'dark';
    const projectName = this.activeProject?.name || 'Kein Projekt geöffnet';
    const engineType = this.activeProject?.engine_type || '';

    // Reines Template aufrufen
    this.container.innerHTML = renderAppHeaderTemplate({
      projectName,
      engineType,
      isDark,
      canGoBack: this.canGoBack,
      canGoForward: this.canGoForward
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  setNavState(canGoBack, canGoForward) {
    this.canGoBack = Boolean(canGoBack);
    this.canGoForward = Boolean(canGoForward);
    const backBtn = this.container?.querySelector('#header-btn-nav-back');
    const fwdBtn = this.container?.querySelector('#header-btn-nav-forward');
    if (backBtn) backBtn.disabled = !this.canGoBack;
    if (fwdBtn) fwdBtn.disabled = !this.canGoForward;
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

    // Basisklassen für den Toast-Pill
    pill.className = 'flex items-center space-x-2 px-3.5 py-1 rounded-full text-xs font-medium shadow-xl border pointer-events-auto backdrop-blur-md transition-all cursor-pointer';

    let iconName = 'check-circle-2';
    if (type === 'success') {
      pill.classList.add('tone-success-bg-strong', 'tone-success-bd', 'tone-success-fg', 'dark-tone-success-bg-strong', 'dark-tone-success-bd', 'dark-tone-success-fg');
      iconName = 'check-circle-2';
    } else if (type === 'warning') {
      pill.classList.add('tone-warning-bg-strong', 'tone-warning-bd', 'tone-warning-fg', 'dark-tone-warning-bg-strong', 'dark-tone-warning-bd', 'dark-tone-warning-fg');
      iconName = 'alert-triangle';
    } else if (type === 'error') {
      pill.classList.add('tone-danger-bg-strong', 'tone-danger-bd', 'tone-danger-fg', 'dark-tone-danger-bg-strong', 'dark-tone-danger-bd', 'dark-tone-danger-fg');
      iconName = 'alert-circle';
    } else {
      pill.classList.add('tone-primary-bg-strong', 'tone-primary-bd', 'tone-primary-fg', 'dark-tone-primary-bg-strong', 'dark-tone-primary-bd', 'dark-tone-primary-fg');
      iconName = 'info';
    }

    icon.setAttribute('data-lucide', iconName);
    if (window.lucide) window.lucide.createIcons();

    // Einblenden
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

  bindEvents() {
    if (!this.container) return;

    // Navigation Buttons (Zurück / Vorwärts)
    const btnNavBack = this.container.querySelector('#header-btn-nav-back');
    if (btnNavBack) {
      btnNavBack.onclick = () => {
        if (this.onNavBack) this.onNavBack();
      };
    }

    const btnNavForward = this.container.querySelector('#header-btn-nav-forward');
    if (btnNavForward) {
      btnNavForward.onclick = () => {
        if (this.onNavForward) this.onNavForward();
      };
    }

    // Command Palette Klick
    const btnCmdPalette = this.container.querySelector('#header-btn-command-palette');
    if (btnCmdPalette) {
      btnCmdPalette.onclick = () => {
        if (this.onOpenCommandPalette) this.onOpenCommandPalette();
      };
    }

    // Theme Switcher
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

    // Hilfe & Shortcuts
    const btnHelp = this.container.querySelector('#header-btn-help');
    if (btnHelp) {
      btnHelp.onclick = () => this.helpModal.open();
    }

    // Toast Klick -> öffnet unteres Logs-Panel
    const pill = this.container.querySelector('#header-toast-pill');
    if (pill) {
      pill.onclick = (e) => {
        if (e.target.closest('#header-toast-close')) return;
        if (typeof window.openLogsPanel === 'function') {
          window.openLogsPanel();
        }
      };
    }

    // Toast Schließen-Button
    const toastClose = this.container.querySelector('#header-toast-close');
    if (toastClose) {
      toastClose.onclick = () => this.hideMessage();
    }
  }
}
