/**
 * Activity Bar Komponente (Ganz links im VS-Code-Style)
 * Ausschließlich kompakte Icons (OHNE Text).
 */

export class ActivityBar {
  constructor(onViewChange, onProfileClick) {
    this.onViewChange = onViewChange;
    this.onProfileClick = onProfileClick;
    this.activeView = 'explorer';
    this.currentUser = null;
    this.items = [
      { id: 'explorer', icon: 'folder', title: 'Projekt-Explorer (Skripte & Ordner)' },
      { id: 'search', icon: 'search', title: 'Projektweite Suche' },
      { id: 'git', icon: 'git-branch', title: 'Git Versionskontrolle (Commits, Diff)' },
      { id: 'controller', icon: 'crosshair', title: 'Lasttest-Controller (Ausführung)' },
      { id: 'datapools', icon: 'database', title: 'Testdaten-Pools (Redis)' },
      { id: 'backlog', icon: 'check-square', title: 'Backlog & Anforderungen' },
      { id: 'runs', icon: 'line-chart', title: 'Testläufe & Historie' },
      { id: 'agents', icon: 'server', title: 'Lasttest-Cluster & Agenten (50.000 VUs)' },
      { id: 'settings', icon: 'settings', title: 'Globale Einstellungen' }
    ];
  }

  render(container) {
    this.container = container;
    const userTitle = this.currentUser 
      ? `${this.currentUser.name} (${this.currentUser.email})` 
      : 'Nicht angemeldet - Klicken zum Anmelden / Registrieren';

    const userInitial = this.currentUser && this.currentUser.name 
      ? this.currentUser.name.charAt(0).toUpperCase() 
      : null;

    container.innerHTML = `
      <div class="w-12 bg-[#121216] border-r border-[#27272a] flex flex-col justify-between items-center py-2 h-full select-none shrink-0 z-20">
        <!-- Obere Icon-Gruppe -->
        <div class="flex flex-col items-center space-y-1 w-full" id="activity-top-icons">
          ${this.items.map(item => `
            <div class="activity-icon-btn ${this.activeView === item.id ? 'is-active' : ''}" 
                 data-view="${item.id}" 
                 title="${item.title}">
              <i data-lucide="${item.icon}" class="w-5 h-5"></i>
            </div>
          `).join('')}
        </div>

        <!-- Untere Icon-Gruppe (Benutzerprofil) -->
        <div class="flex flex-col items-center space-y-1 w-full border-t border-[#27272a]/60 pt-2">
          <div class="activity-icon-btn relative cursor-pointer" id="btn-profile" title="${userTitle}">
            ${userInitial ? `
              <div class="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-[11px] shadow-sm">
                ${userInitial}
              </div>
              <span class="absolute bottom-0 right-1 w-2 h-2 rounded-full bg-emerald-500 border border-[#121216]"></span>
            ` : `
              <i data-lucide="user" class="w-5 h-5 text-slate-400 hover:text-white"></i>
            `}
          </div>
        </div>
      </div>
    `;

    // Click Event Listener
    container.querySelectorAll('.activity-icon-btn[data-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        const viewId = btn.getAttribute('data-view');
        this.setActive(viewId, container);
      });
    });

    // Profile Click Listener
    const profileBtn = container.querySelector('#btn-profile');
    if (profileBtn) {
      profileBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.onProfileClick) this.onProfileClick(profileBtn);
      });
    }

    if (window.lucide) window.lucide.createIcons();
  }

  updateUser(user) {
    this.currentUser = user;
    if (this.container) {
      this.render(this.container);
    }
  }

  setActive(viewId, container) {
    const c = container || this.container;
    if (this.activeView === viewId) {
      // Toggle Sidebar ein-/ausklappen
      this.onViewChange(viewId, true);
      return;
    }
    this.activeView = viewId;
    if (c) {
      c.querySelectorAll('.activity-icon-btn[data-view]').forEach(b => {
        if (b.getAttribute('data-view') === viewId) {
          b.classList.add('active');
        } else {
          b.classList.remove('active');
        }
      });
    }
    this.onViewChange(viewId, false);
  }
}
