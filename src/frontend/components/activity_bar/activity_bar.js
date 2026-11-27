/**
 * Activity Bar Komponente (Ganz links im VS-Code-Style)
 * Ausschließlich kompakte Icons (OHNE Text).
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderActivityBarTemplate } from './activity_bar.template.js';

export class ActivityBar {
  constructor(onViewChange, onProfileClick) {
    this.onViewChange = onViewChange;
    this.onProfileClick = onProfileClick;
    this.activeView = 'explorer';
    this.currentUser = null;
    // Gruppierung nach Verantwortungsebene:
    //   work  = Arbeiten am Projekt (täglich, versioniert)
    //   test  = Test-Betrieb (planen → ausführen → auswerten)
    //   admin = Verwaltung globaler Entitäten (geteilt, selten geändert)
    //   system = Systemeinstellungen (unten, beim Benutzerprofil)
    this.items = [
      { id: 'explorer', icon: 'folder', group: 'work', title: 'Projekt-Explorer (Flows, Skripte, Rezepte, Recordings)' },
      { id: 'search', icon: 'search', group: 'work', title: 'Projektweite Suche' },
      { id: 'stands', icon: 'layers', group: 'work', title: 'Stände & Team-Stand (Teststände, Arbeitskopie)' },
      { id: 'backlog', icon: 'check-square', group: 'work', title: 'Backlog & Anforderungen (Projekt)' },
      { id: 'planung', icon: 'clipboard-list', group: 'work', title: 'Planung & Anforderungen (Testplan-Assistent)' },
      { id: 'calendar', icon: 'calendar', group: 'test', title: 'Ressourcen- & Reservierungskalender (SUT, Agenten, Tester)' },
      { id: 'controller', icon: 'crosshair', group: 'test', title: 'Lasttest-Controller (Ausführung)' },
      { id: 'goals', icon: 'shield', group: 'admin', title: 'SLAs & Testziele (global)' },
      { id: 'datapools', icon: 'database', group: 'admin', title: 'Testdaten-Pools (Redis)' },
      { id: 'agents', icon: 'server', group: 'admin', title: 'Lasttest-Cluster & Agenten (50.000 VUs)' },
      { id: 'trash', icon: 'trash-2', group: 'system', title: 'Papierkorb (gelöschte Workspace-Elemente wiederherstellen oder endgültig löschen)' },
      { id: 'settings', icon: 'settings', group: 'system', title: 'Globale Einstellungen' }
    ];
  }

  render(container) {
    this.container = container;
    container.innerHTML = renderActivityBarTemplate({
      items: this.items,
      activeView: this.activeView,
      currentUser: this.currentUser
    });

    // Click Event Listener
    container.querySelectorAll('.activity-icon-btn[data-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        const viewId = btn.getAttribute('data-view');
        this.handleItemClick(viewId, container);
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

  handleItemClick(viewId, container) {
    const c = container || this.container;
    if (this.activeView === viewId) {
      // Zweiter Klick auf die bereits aktive Schnelltaste klappt die linke Sidebar ein/aus
      if (this.onViewChange) this.onViewChange(viewId, true);
      return;
    }
    this.setActive(viewId, c);
    if (this.onViewChange) this.onViewChange(viewId, false);
  }

  setActive(viewId, container) {
    const c = container || this.container;
    this.activeView = viewId;
    if (c) {
      c.querySelectorAll('.activity-icon-btn[data-view]').forEach(b => {
        const isCurrent = b.getAttribute('data-view') === viewId;
        b.classList.toggle('is-active', isCurrent);
        b.classList.toggle('active', isCurrent);
      });
    }
  }

  setBadge(viewId, count) {
    const item = this.items.find(i => i.id === viewId);
    if (!item) return;
    const num = typeof count === 'number' ? count : (parseInt(count, 10) || 0);
    item.badge = num > 0 ? num : 0;
    if (this.container) {
      const btn = this.container.querySelector(`.activity-icon-btn[data-view="${viewId}"]`);
      if (btn) {
        let badgeEl = btn.querySelector('.activity-badge');
        if (item.badge > 0) {
          if (!badgeEl) {
            badgeEl = document.createElement('span');
            badgeEl.className = 'activity-badge';
            btn.appendChild(badgeEl);
          }
          badgeEl.textContent = item.badge > 99 ? '99+' : String(item.badge);
        } else if (badgeEl) {
          badgeEl.remove();
        }
      }
    }
  }
}
