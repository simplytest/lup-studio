/**
 * Auth Modal Komponente (Anmelden & Registrieren)
 */
import { themeService } from '../../services/theme_service.js';
import { UserSettingsModal } from '../settings/user_settings_modal.js';
import { renderProfileMenuTemplate, renderAuthModalTemplate } from './auth_modal.template.js';

export class AuthModal {
  constructor(onAuthSuccess, onOpenSettings) {
    this.onAuthSuccess = onAuthSuccess;
    this.onOpenSettings = onOpenSettings;
    this.mode = 'login'; // 'login' oder 'register'
    this.currentUser = null;
  }

  init() {
    this.checkSession();
  }

  async checkSession() {
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      const res = await fetch('/api/v1/auth/me', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.currentUser = await res.json();
        await themeService.loadFromBackend();
        if (this.onAuthSuccess) this.onAuthSuccess(this.currentUser);
        this.triggerPortableSync();
      } else if (res.status === 401) {
        localStorage.removeItem('luprunner_token');
      }
    } catch (e) {
      console.error('Session check failed', e);
    }
  }

  open(mode = 'login') {
    this.mode = mode;
    this.render();
  }

  close() {
    const modal = document.getElementById('modal-auth-container');
    if (modal) modal.remove();
  }

  async logout() {
    const token = localStorage.getItem('luprunner_token');
    if (token) {
      try {
        await fetch('/api/v1/auth/logout', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      } catch (e) {
        console.error('Logout request failed', e);
      }
    }
    localStorage.removeItem('luprunner_token');
    this.currentUser = null;
    this.closeProfileMenu();
    if (this.onAuthSuccess) this.onAuthSuccess(null);
    this.open('login');
  }

  showProfileMenu(anchorEl, onLogout) {
    this.closeProfileMenu();
    if (!this.currentUser) return;

    const isDark = themeService.getTheme() === 'dark';
    const menu = document.createElement('div');
    menu.id = 'popover-profile-menu';
    menu.className = 'fixed bottom-12 left-14 panel shadow-2xl p-3 z-50 w-72 text-xs select-none';
    menu.innerHTML = renderProfileMenuTemplate({ user: this.currentUser, isDark });

    document.body.appendChild(menu);
    if (window.lucide) window.lucide.createIcons();

    // Event listeners
    menu.querySelector('#btn-toggle-theme').onclick = (e) => {
      e.stopPropagation();
      themeService.toggleTheme();
      this.showProfileMenu(anchorEl, onLogout);
    };

    menu.querySelector('#btn-open-settings').onclick = () => {
      this.closeProfileMenu();
      if (this.onOpenSettings) {
        this.onOpenSettings();
      } else {
        this.openUserSettings();
      }
    };

    menu.querySelector('#btn-switch-account').onclick = () => {
      this.closeProfileMenu();
      this.open('login');
    };

    menu.querySelector('#btn-logout').onclick = async () => {
      this.closeProfileMenu();
      if (onLogout) await onLogout();
      else await this.logout();
    };

    const closeOnClickOutside = (e) => {
      if (!menu.contains(e.target) && (!anchorEl || !anchorEl.contains(e.target))) {
        this.closeProfileMenu();
        document.removeEventListener('click', closeOnClickOutside);
      }
    };
    setTimeout(() => {
      document.addEventListener('click', closeOnClickOutside);
    }, 10);
  }

  closeProfileMenu() {
    const existing = document.getElementById('popover-profile-menu');
    if (existing) existing.remove();
  }

  openUserSettings() {
    if (!this.settingsModal) {
      this.settingsModal = new UserSettingsModal(this.currentUser);
    }
    this.settingsModal.open(this.currentUser);
  }

  render() {
    this.close(); // Vorherige Instanz entfernen

    const modal = document.createElement('div');
    modal.id = 'modal-auth-container';
    modal.className = 'fixed inset-0 flex items-center justify-center z-50 p-4 select-none';
    modal.innerHTML = renderAuthModalTemplate({ mode: this.mode });

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();

    // Event Handler
    modal.querySelector('#btn-close-auth').onclick = () => this.close();
    modal.querySelector('#btn-cancel-auth').onclick = () => this.close();
    modal.querySelector('#tab-auth-login').onclick = () => this.open('login');
    modal.querySelector('#tab-auth-register').onclick = () => this.open('register');
    modal.querySelector('#btn-submit-auth').onclick = () => this.handleSubmit();
  }

  async handleSubmit() {
    const errorBox = document.getElementById('auth-error-box');
    errorBox.classList.add('hidden');
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value.trim();

    if (!email || !password) {
      errorBox.textContent = 'Bitte E-Mail und Passwort ausfüllen.';
      errorBox.classList.remove('hidden');
      return;
    }

    const submitBtn = document.getElementById('btn-submit-auth');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Verarbeite...';

    try {
      let endpoint = '/api/v1/auth/login';
      let payload = { email, password };

      if (this.mode === 'register') {
        endpoint = '/api/v1/auth/register';
        const name = document.getElementById('auth-name').value.trim();
        const workspace = document.getElementById('auth-workspace').value.trim();
        if (!name) throw new Error('Bitte Namen eingeben.');
        payload = { email, password, name, local_workspace_path: workspace || null };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Fehler bei der Anmeldung (${res.status}). Bitte Zugangsdaten prüfen.`);
      }

      // Token & User speichern
      localStorage.setItem('luprunner_token', data.access_token);
      this.currentUser = data.user;
      await themeService.loadFromBackend();
      this.close();

      if (this.onAuthSuccess) {
        this.onAuthSuccess(this.currentUser);
      }
      this.triggerPortableSync();
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = this.mode === 'login' ? 'Anmelden' : 'Konto erstellen';
    }
  }

  /**
   * Stößt nach dem Login den Mehrrechner-Abgleich aller portable-Workspaces an.
   * Best-Effort und offline-tolerant: Fehler blockieren den Login nie.
   */
  async triggerPortableSync() {
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;
    try {
      const res = await fetch('/api/v1/portable/sync-all', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (!data || !data.count) return;
      if (data.offline > 0) {
        window.luprunnerNotify?.(
          `${data.offline} portable Workspace(s) offline – Abgleich folgt nach Wiederverbindung.`,
          'warning',
          4000
        );
      } else {
        window.luprunnerNotify?.(`${data.count} portable Workspace(s) abgeglichen.`, 'success', 3000);
      }
    } catch (e) {
      console.warn('Portable sync failed', e);
    }
  }
}
