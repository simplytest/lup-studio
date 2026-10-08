/**
 * Auth Modal Komponente (Anmelden & Registrieren)
 */
import { themeService } from '../../services/theme_service.js';

export class AuthModal {
  constructor(onAuthSuccess) {
    this.onAuthSuccess = onAuthSuccess;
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

    const menu = document.createElement('div');
    menu.id = 'popover-profile-menu';
    menu.className = 'fixed bottom-12 left-14 bg-[#18181b] border border-[#27272a] rounded-lg shadow-2xl p-3 z-50 w-72 text-xs select-none';
    menu.innerHTML = `
      <div class="flex items-center space-x-3 pb-3 border-b border-[#27272a]">
        <div class="w-9 h-9 rounded-full bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
          ${(this.currentUser.name || 'U').charAt(0).toUpperCase()}
        </div>
        <div class="overflow-hidden">
          <div class="font-bold text-slate-200 truncate">${this.currentUser.name}</div>
          <div class="text-[11px] text-slate-400 truncate">${this.currentUser.email}</div>
        </div>
      </div>

      <div class="py-2.5 space-y-1 text-[11px]">
        <span class="text-slate-500 block uppercase tracking-wider text-[10px] font-semibold">Lokaler Workspace:</span>
        <div class="font-mono bg-[#141418] px-2 py-1 rounded text-slate-300 border border-[#27272a]/60 truncate" title="${this.currentUser.local_workspace_path || '~/.luprunner/workspaces'}">
          ${this.currentUser.local_workspace_path || '~/.luprunner/workspaces'}
        </div>
      </div>

      <!-- DESIGN & LAYOUT THEME UMSCHALTER -->
      <div class="py-2 border-t border-[#27272a] flex items-center justify-between">
        <div class="flex items-center space-x-2">
          <i data-lucide="${themeService.getTheme() === 'dark' ? 'moon' : 'sun'}" class="w-4 h-4 text-indigo-400"></i>
          <div>
            <div class="font-medium text-slate-200 text-[11px]">Layout / Design</div>
            <div class="text-[10px] text-slate-400">${themeService.getTheme() === 'dark' ? 'Dunkel (Dark)' : 'Hell (Light)'}</div>
          </div>
        </div>
        <button id="btn-toggle-theme" class="px-2.5 py-1 rounded bg-[#27272a] hover:bg-[#3f3f46] text-slate-200 text-[11px] font-medium flex items-center space-x-1.5 transition cursor-pointer" title="Zwischen hellem und dunklem Design umschalten">
          <i data-lucide="${themeService.getTheme() === 'dark' ? 'sun' : 'moon'}" class="w-3.5 h-3.5"></i>
          <span>${themeService.getTheme() === 'dark' ? 'Hell' : 'Dunkel'}</span>
        </button>
      </div>

      <!-- HAR RECORDING LEITFADEN EINSTELLUNG -->
      <div class="py-2 border-t border-[#27272a] flex items-center justify-between">
        <div class="flex items-center space-x-2">
          <i data-lucide="help-circle" class="w-4 h-4 text-amber-400"></i>
          <div>
            <div class="font-medium text-slate-200 text-[11px]">HAR-Leitfaden</div>
            <div class="text-[10px] text-slate-400">${themeService.getSetting('show_har_guide', true) ? 'Aktiv (wird angezeigt)' : 'Ausgeblendet'}</div>
          </div>
        </div>
        <button id="btn-toggle-har-guide" class="px-2.5 py-1 rounded bg-[#27272a] hover:bg-[#3f3f46] text-slate-200 text-[11px] font-medium flex items-center space-x-1.5 transition cursor-pointer" title="Leitfaden vor der Aufzeichnung zurücksetzen oder umschalten">
          <i data-lucide="${themeService.getSetting('show_har_guide', true) ? 'eye-off' : 'rotate-ccw'}" class="w-3.5 h-3.5"></i>
          <span>${themeService.getSetting('show_har_guide', true) ? 'Ausblenden' : 'Zurücksetzen'}</span>
        </button>
      </div>

      <div class="pt-2 border-t border-[#27272a] flex flex-col space-y-1">
        <button id="btn-switch-account" class="w-full text-left px-2.5 py-1.5 rounded hover:bg-slate-800 text-slate-300 flex items-center space-x-2">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-slate-400"></i>
          <span>Konto wechseln</span>
        </button>
        <button id="btn-logout" class="w-full text-left px-2.5 py-1.5 rounded hover:bg-rose-950/40 text-rose-400 hover:text-rose-300 flex items-center space-x-2">
          <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
          <span>Abmelden</span>
        </button>
      </div>
    `;

    document.body.appendChild(menu);
    if (window.lucide) window.lucide.createIcons();

    // Event listeners
    menu.querySelector('#btn-toggle-theme').onclick = (e) => {
      e.stopPropagation();
      themeService.toggleTheme();
      this.showProfileMenu(anchorEl, onLogout);
    };

    const btnToggleHar = menu.querySelector('#btn-toggle-har-guide');
    if (btnToggleHar) {
      btnToggleHar.onclick = async (e) => {
        e.stopPropagation();
        const current = themeService.getSetting('show_har_guide', true);
        await themeService.updateSetting('show_har_guide', !current);
        this.showProfileMenu(anchorEl, onLogout);
      };
    }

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

  render() {
    this.close(); // Vorherige Instanz entfernen

    const modal = document.createElement('div');
    modal.id = 'modal-auth-container';
    modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    modal.innerHTML = `
      <div class="bg-[#18181b] border border-[#27272a] rounded-xl max-w-sm w-full shadow-2xl overflow-hidden text-xs select-none">
        <!-- MODAL HEADER -->
        <div class="modal-header p-4 border-b border-[#27272a] flex items-center justify-between bg-[#141418]">
          <div class="flex items-center space-x-2">
            <div class="w-5 h-5 rounded-full bg-indigo-600 flex items-center justify-center text-[10px] font-bold text-white">L</div>
            <span class="modal-title font-bold text-slate-200">luprunner Authentifizierung</span>
          </div>
          <button id="btn-close-auth" class="text-slate-400 hover:text-white modal-close-btn">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- TABS: ANMELDEN / REGISTRIEREN -->
        <div class="flex border-b border-[#27272a] bg-[#121216]">
          <button id="tab-auth-login" class="flex-1 py-2.5 font-semibold text-center transition ${this.mode === 'login' ? 'text-indigo-400 border-b-2 border-indigo-500 bg-[#18181b]' : 'text-slate-400 hover:text-slate-200'}">
            Anmelden
          </button>
          <button id="tab-auth-register" class="flex-1 py-2.5 font-semibold text-center transition ${this.mode === 'register' ? 'text-indigo-400 border-b-2 border-indigo-500 bg-[#18181b]' : 'text-slate-400 hover:text-slate-200'}">
            Registrieren
          </button>
        </div>

        <!-- FORMULAR CONTENT -->
        <div class="p-5 space-y-3.5">
          <div id="auth-error-box" class="hidden p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px]"></div>

          <!-- Nur bei Registrierung: Name -->
          ${this.mode === 'register' ? `
            <div>
              <label class="text-slate-300 block mb-1 font-medium">Vollständiger Name:</label>
              <input type="text" id="auth-name" placeholder="z. B. Alexey Ziganow" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
            </div>
          ` : ''}

          <!-- E-Mail -->
          <div>
            <label class="text-slate-300 block mb-1 font-medium">E-Mail-Adresse:</label>
            <input type="email" id="auth-email" placeholder="name@company.de" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
          </div>

          <!-- Passwort -->
          <div>
            <label class="text-slate-300 block mb-1 font-medium">Passwort:</label>
            <input type="password" id="auth-password" placeholder="••••••••" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
          </div>

          <!-- Nur bei Registrierung: Lokaler Workspace Pfad -->
          ${this.mode === 'register' ? `
            <div>
              <label class="text-slate-300 block mb-1 font-medium">Lokaler Workspace-Pfad (Festplatte):</label>
              <input type="text" id="auth-workspace" value="~/.luprunner/workspaces" placeholder="~/.luprunner/workspaces" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-300 font-mono text-[11px] focus:outline-none focus:border-indigo-500">
              <span class="text-[10px] text-slate-500 mt-0.5 block">Hier initialisiert luprunner automatisch Ihre lokalen Git-Repositories.</span>
            </div>
          ` : ''}
        </div>

        <!-- MODAL FOOTER -->
        <div class="modal-footer p-3 bg-[#141418] border-t border-[#27272a] flex justify-end space-x-2">
          <button id="btn-cancel-auth" class="btn-modal-cancel px-3 py-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800">
            Abbrechen
          </button>
          <button id="btn-submit-auth" class="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded shadow transition flex items-center space-x-1.5 cursor-pointer">
            <span>${this.mode === 'login' ? 'Anmelden' : 'Konto erstellen'}</span>
          </button>
        </div>
      </div>
    `;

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
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = this.mode === 'login' ? 'Anmelden' : 'Konto erstellen';
    }
  }
}
