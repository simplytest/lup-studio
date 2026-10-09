/**
 * Pure HTML Templates für das AuthModal & Profil-Menü.
 * Trennung nach Option A: Reines HTML ohne Logik.
 */

export function renderProfileMenuTemplate({ user, isDark }) {
  const initial = (user?.name || 'U').charAt(0).toUpperCase();
  const userName = escapeHtml(user?.name || '');
  const userEmail = escapeHtml(user?.email || '');
  const workspacePath = escapeHtml(user?.local_workspace_path || '~/.luprunner/workspaces');

  return `
    <div class="flex items-center space-x-3 pb-3 border-b border-[var(--border-color)]">
      <div class="w-9 h-9 rounded-full bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
        ${initial}
      </div>
      <div class="overflow-hidden">
        <div class="font-bold text-slate-200 truncate">${userName}</div>
        <div class="text-[11px] text-slate-400 truncate">${userEmail}</div>
      </div>
    </div>

    <div class="py-2.5 space-y-1 text-[11px]">
      <span class="text-slate-500 block uppercase tracking-wider text-[10px] font-semibold">Lokaler Workspace:</span>
      <div class="field font-mono text-[11px] py-1 truncate cursor-default select-all" title="${workspacePath}">
        ${workspacePath}
      </div>
    </div>

    <!-- DESIGN & LAYOUT THEME UMSCHALTER -->
    <div class="py-2 border-t border-[var(--border-color)] flex items-center justify-between">
      <div class="flex items-center space-x-2">
        <i data-lucide="${isDark ? 'moon' : 'sun'}" class="w-4 h-4 text-indigo-400"></i>
        <div>
          <div class="font-medium text-slate-200 text-[11px]">Layout / Design</div>
          <div class="text-[10px] text-slate-400">${isDark ? 'Dunkel (Dark)' : 'Hell (Light)'}</div>
        </div>
      </div>
      <button id="btn-toggle-theme" class="btn btn-secondary btn-sm" title="Zwischen hellem und dunklem Design umschalten">
        <i data-lucide="${isDark ? 'sun' : 'moon'}" class="w-3.5 h-3.5 ${isDark ? 'text-amber-400' : 'text-indigo-500'}"></i>
        <span>${isDark ? 'Hell' : 'Dunkel'}</span>
      </button>
    </div>

    <div class="pt-2 border-t border-[var(--border-color)] flex flex-col space-y-1">
      <!-- PERSÖNLICHE EINSTELLUNGEN -->
      <button id="btn-open-settings" class="btn btn-ghost btn-sm w-full justify-start text-xs">
        <i data-lucide="settings" class="w-3.5 h-3.5 text-slate-400"></i>
        <span>Persönliche Einstellungen</span>
      </button>

      <!-- KONTO WECHSELN -->
      <button id="btn-switch-account" class="btn btn-ghost btn-sm w-full justify-start text-xs">
        <i data-lucide="refresh-cw" class="w-3.5 h-3.5 text-slate-400"></i>
        <span>Konto wechseln</span>
      </button>

      <!-- ABMELDEN -->
      <button id="btn-logout" class="btn btn-ghost btn-sm is-error w-full justify-start text-xs">
        <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
        <span>Abmelden</span>
      </button>
    </div>
  `;
}

export function renderAuthModalTemplate({ mode }) {
  const isLogin = mode === 'login';

  return `
    <!-- SPLASH SCREEN HINTERGRUND -->
    <div class="absolute inset-0 bg-cover bg-center bg-no-repeat" style="background-image: url('./assets/splash.png');"></div>
    <!-- KONTRAST-OVERLAY MIT SUBTILEM BLUR -->
    <div class="absolute inset-0 bg-black/65 backdrop-blur-[2px]"></div>

    <div class="relative z-10 panel max-w-sm w-full shadow-2xl overflow-hidden text-xs border border-white/10">
      <!-- MODAL HEADER -->
      <div class="panel-header">
        <div class="flex items-center space-x-2.5">
          <img src="./assets/app_icon_32.png" 
               alt="LuP Studio" 
               class="w-8 h-8 rounded object-cover shadow-sm ring-1 ring-white/20 shrink-0" 
               width="32" 
               height="32">
          <div>
            <span class="modal-title font-bold text-slate-100 text-sm">LuP Studio</span>
            <span class="text-[10px] text-slate-400 block">${isLogin ? 'Willkommen zurück – Anmelden' : 'Neues Benutzerkonto erstellen'}</span>
          </div>
        </div>
        <button id="btn-close-auth" class="btn btn-icon">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <!-- TABS: ANMELDEN / REGISTRIEREN -->
      <div class="flex border-b border-[#27272a] bg-[#121216] p-1 gap-1">
        <button id="tab-auth-login" class="tab flex-1 justify-center ${isLogin ? 'is-active' : ''}">
          Anmelden
        </button>
        <button id="tab-auth-register" class="tab flex-1 justify-center ${!isLogin ? 'is-active' : ''}">
          Registrieren
        </button>
      </div>

      <!-- FORMULAR CONTENT -->
      <div class="panel-body space-y-3.5">
        <div id="auth-error-box" class="hidden p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px]"></div>

        <!-- Nur bei Registrierung: Name -->
        ${!isLogin ? `
          <div>
            <label class="text-slate-300 block mb-1 font-medium">Vollständiger Name:</label>
            <input type="text" id="auth-name" placeholder="z. B. Alexey Ziganow" class="field">
          </div>
        ` : ''}

        <!-- E-Mail -->
        <div>
          <label class="text-slate-300 block mb-1 font-medium">E-Mail-Adresse:</label>
          <input type="email" id="auth-email" placeholder="name@company.de" class="field">
        </div>

        <!-- Passwort -->
        <div>
          <label class="text-slate-300 block mb-1 font-medium">Passwort:</label>
          <input type="password" id="auth-password" placeholder="••••••••" class="field">
        </div>

        <!-- Nur bei Registrierung: Lokaler Workspace Pfad -->
        ${!isLogin ? `
          <div>
            <label class="text-slate-300 block mb-1 font-medium">Lokaler Workspace-Pfad (Festplatte):</label>
            <input type="text" id="auth-workspace" value="~/.luprunner/workspaces" placeholder="~/.luprunner/workspaces" class="field font-mono text-[11px]">
            <span class="text-[10px] text-slate-500 mt-0.5 block">Hier initialisiert luprunner automatisch Ihre lokalen Git-Repositories.</span>
          </div>
        ` : ''}
      </div>

      <!-- MODAL FOOTER -->
      <div class="panel-footer">
        <button id="btn-cancel-auth" class="btn btn-secondary">
          Abbrechen
        </button>
        <button id="btn-submit-auth" class="btn btn-primary">
          <span>${isLogin ? 'Anmelden' : 'Konto erstellen'}</span>
        </button>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
