/**
 * settings_view.js
 * Controller für den Konfigurationsbereich & Benutzerverwaltung.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (AGENTS.md Rule 1).
 * Implementiert die einheitliche 4-Bereiche-Architektur (Tree links, Editor Mitte, Inspector rechts, Log unten).
 */

import {
  renderSettingsSidebarTemplate,
  renderSettingsMainTemplate,
  renderSettingsInspectorTemplate
} from './settings_view.template.js';

export class SettingsView {
  constructor(options = {}) {
    this.mainContainer = null;
    this.sidebarContainer = null;
    this.currentUser = options.currentUser || null;
    this.onUserUpdated = options.onUserUpdated || null;
    this.themeService = options.themeService || null;

    // View & Navigation State
    this.activeCategory = 'users'; // 'users' | 'profile' | 'sessions' | 'appearance' | 'engines' | 'recording' | 'infrastructure'
    this.collapsedCategories = {
      security: false,
      system: false,
      infra: false
    };

    // User Management State
    this.users = [];
    this.sessions = [];
    this.searchQuery = '';
    this.isCreatingUser = false;
    this.editingUser = null;
    this.userFormData = {
      name: '',
      email: '',
      password: '',
      local_workspace_path: ''
    };

    // Profile & Password State
    this.profileFormData = {
      name: '',
      email: '',
      local_workspace_path: ''
    };

    // Engine & Recording Settings
    this.engineSettings = {
      defaultEngine: 'k6',
      defaultVus: 10,
      resource_weighting: {
        k6_ram_per_vu_mb: 3.0,
        k6_base_ram_mb: 64.0,
        k6_cpu_per_vu: 0.001,
        k6_base_cpu: 0.1,
        jmeter_ram_per_vu_mb: 25.0,
        jmeter_base_ram_mb: 512.0,
        jmeter_cpu_per_vu: 0.005,
        jmeter_base_cpu: 0.5,
        tdm_pacing_seconds: 5.0,
        tdm_pacing_factor: 0.5,
        default_agent_capacity_vus: 5000
      }
    };
    this.recordingSettings = {
      showHarGuide: true,
      autoSave: true,
      cdpPort: 8888
    };

    // System Infrastructure Live Status
    this.infraStatus = null;

    // Inspector & Layout State
    this.isInspectorOpen = true;
    this.inspectorWidth = 280;
    this.notification = null; // { type: 'success' | 'error', text: '' }
    this.isLoading = false;
  }

  mount(mainContainer, sidebarContainer) {
    this.mainContainer = mainContainer;
    this.sidebarContainer = sidebarContainer;

    if (this.currentUser) {
      this.profileFormData = {
        name: this.currentUser.name || '',
        email: this.currentUser.email || '',
        local_workspace_path: this.currentUser.local_workspace_path || '~/.luprunner/workspaces'
      };
    }

    this.render();
    this.loadData();
  }

  setCurrentUser(user) {
    this.currentUser = user;
    if (user) {
      this.profileFormData = {
        name: user.name || '',
        email: user.email || '',
        local_workspace_path: user.local_workspace_path || '~/.luprunner/workspaces'
      };
    }
  }

  showNotification(text, type = 'success') {
    this.notification = { type, text };
    this.renderMain();
  }

  clearNotification() {
    this.notification = null;
    this.renderMain();
  }

  async loadData() {
    this.isLoading = true;
    try {
      await Promise.all([
        this.loadUsers(),
        this.loadSessions(),
        this.loadInfraStatus(),
        this.loadUserSettings()
      ]);
    } catch (err) {
      console.warn('[SettingsView] Fehler beim Laden der Einstellungen:', err);
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  async loadUsers() {
    try {
      const token = localStorage.getItem('luprunner_token');
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      const res = await fetch('/api/v1/users', { headers });
      if (res.ok) {
        this.users = await res.json();
      }
    } catch (e) {
      console.warn('[SettingsView] loadUsers failed:', e);
    }
  }

  async loadSessions() {
    try {
      const token = localStorage.getItem('luprunner_token');
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      const res = await fetch('/api/v1/users/all-sessions', { headers });
      if (res.ok) {
        this.sessions = await res.json();
      }
    } catch (e) {
      console.warn('[SettingsView] loadSessions failed:', e);
    }
  }

  async loadInfraStatus() {
    try {
      const res = await fetch('/api/v1/system/infrastructure-status');
      if (res.ok) {
        this.infraStatus = await res.json();
      }
    } catch (e) {
      console.warn('[SettingsView] loadInfraStatus failed:', e);
    }
  }

  async loadUserSettings() {
    try {
      const token = localStorage.getItem('luprunner_token');
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      const res = await fetch('/api/v1/user/settings', { headers });
      if (res.ok) {
        const data = await res.json();
        const s = data.settings_json || {};
        if (s.defaultEngine) this.engineSettings.defaultEngine = s.defaultEngine;
        if (s.defaultVus) this.engineSettings.defaultVus = s.defaultVus;
        if (s.resource_weighting) {
          this.engineSettings.resource_weighting = {
            ...this.engineSettings.resource_weighting,
            ...s.resource_weighting
          };
        }
        if (s.showHarGuide !== undefined) this.recordingSettings.showHarGuide = s.showHarGuide;
        if (s.autoSave !== undefined) this.recordingSettings.autoSave = s.autoSave;
        if (s.cdpPort) this.recordingSettings.cdpPort = s.cdpPort;
      }
    } catch (e) {
      console.warn('[SettingsView] loadUserSettings failed:', e);
    }
  }

  render() {
    this.renderSidebar();
    this.renderMain();
  }

  renderSidebar() {
    if (!this.sidebarContainer) return;

    this.sidebarContainer.innerHTML = renderSettingsSidebarTemplate({
      activeCategory: this.activeCategory,
      userCount: this.users.length,
      sessionCount: this.sessions.length,
      collapsedCategories: this.collapsedCategories
    });

    this.attachSidebarEvents();

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  attachSidebarEvents() {
    if (!this.sidebarContainer) return;

    // Kategoriengruppen ein-/ausklappen
    this.sidebarContainer.querySelectorAll('.tree-group-toggle').forEach(el => {
      el.onclick = (e) => {
        const grp = el.getAttribute('data-group');
        this.collapsedCategories[grp] = !this.collapsedCategories[grp];
        this.renderSidebar();
      };
    });

    // Kategorie-Klicks
    this.sidebarContainer.querySelectorAll('.settings-nav-item').forEach(btn => {
      btn.onclick = () => {
        const cat = btn.getAttribute('data-category');
        if (cat) {
          this.activeCategory = cat;
          this.isCreatingUser = false;
          this.editingUser = null;
          this.notification = null;
          this.render();
        }
      };
    });

    // Refresh Sidebar Button
    const refBtn = this.sidebarContainer.querySelector('#btn-settings-refresh-sidebar');
    if (refBtn) {
      refBtn.onclick = () => this.loadData();
    }
  }

  renderMain() {
    if (!this.mainContainer) return;

    const mainMarkup = renderSettingsMainTemplate({
      activeCategory: this.activeCategory,
      state: this,
      currentUser: this.currentUser
    });

    const inspectorMarkup = this.isInspectorOpen
      ? renderSettingsInspectorTemplate({
          activeCategory: this.activeCategory,
          state: this
        })
      : '';

    this.mainContainer.innerHTML = `
      <div class="h-full flex overflow-hidden">
        <div class="flex-1 flex flex-col min-w-0 overflow-hidden">
          ${mainMarkup}
        </div>
        ${this.isInspectorOpen ? `
          <div id="settings-inspector-splitter" class="w-1 cursor-col-resize hover:bg-indigo-500/50 transition-colors shrink-0 bg-[var(--border-color)]"></div>
          <div id="settings-inspector-panel" class="shrink-0 overflow-hidden" style="width: ${this.inspectorWidth}px;">
            ${inspectorMarkup}
          </div>
        ` : ''}
      </div>
    `;

    this.attachMainEvents();
    this.setupInspectorSplitter();

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  setupInspectorSplitter() {
    const splitter = this.mainContainer.querySelector('#settings-inspector-splitter');
    const panel = this.mainContainer.querySelector('#settings-inspector-panel');
    if (!splitter || !panel) return;

    let isDragging = false;
    let startX = 0;
    let startWidth = 0;

    const onMouseDown = (e) => {
      isDragging = true;
      startX = e.clientX;
      startWidth = panel.getBoundingClientRect().width;
      document.body.classList.add('select-none');
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    };

    const onMouseMove = (e) => {
      if (!isDragging) return;
      const dx = startX - e.clientX;
      let newWidth = startWidth + dx;
      if (newWidth < 180) newWidth = 180;
      if (newWidth > 600) newWidth = 600;
      this.inspectorWidth = newWidth;
      panel.style.width = `${newWidth}px`;
    };

    const onMouseUp = () => {
      isDragging = false;
      document.body.classList.remove('select-none');
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    splitter.addEventListener('mousedown', onMouseDown);
  }

  attachMainEvents() {
    if (!this.mainContainer) return;

    // Inspector Toggle Button
    const togInsp = this.mainContainer.querySelector('#btn-toggle-settings-inspector');
    if (togInsp) {
      togInsp.onclick = () => {
        this.isInspectorOpen = !this.isInspectorOpen;
        this.renderMain();
      };
    }

    // Dismiss Notification
    const disNotice = this.mainContainer.querySelector('#btn-dismiss-settings-notice');
    if (disNotice) {
      disNotice.onclick = () => this.clearNotification();
    }

    // Inspector Refresh Action
    const inspRef = this.mainContainer.querySelector('#btn-inspector-action-refresh');
    if (inspRef) {
      inspRef.onclick = () => this.loadData();
    }

    // Category-spezifische Events binden
    if (this.activeCategory === 'users') {
      this.attachUsersEvents();
    } else if (this.activeCategory === 'profile') {
      this.attachProfileEvents();
    } else if (this.activeCategory === 'sessions') {
      this.attachSessionsEvents();
    } else if (this.activeCategory === 'appearance') {
      this.attachAppearanceEvents();
    } else if (this.activeCategory === 'engines') {
      this.attachEnginesEvents();
    } else if (this.activeCategory === 'recording') {
      this.attachRecordingEvents();
    } else if (this.activeCategory === 'infrastructure') {
      this.attachInfraEvents();
    }
  }

  /**
   * Events für Benutzerverwaltung
   */
  attachUsersEvents() {
    // Suchfeld Filter
    const searchInput = this.mainContainer.querySelector('#input-user-search');
    if (searchInput) {
      searchInput.oninput = (e) => {
        this.searchQuery = e.target.value;
        this.renderMain();
        // Fokus und Cursorposition erhalten
        const nextInput = this.mainContainer.querySelector('#input-user-search');
        if (nextInput) {
          nextInput.focus();
          nextInput.selectionStart = nextInput.selectionEnd = nextInput.value.length;
        }
      };
    }

    // Button: Benutzer anlegen öffnen
    const openCreateBtn = this.mainContainer.querySelector('#btn-create-user-open');
    if (openCreateBtn) {
      openCreateBtn.onclick = () => {
        this.isCreatingUser = true;
        this.editingUser = null;
        this.userFormData = {
          name: '',
          email: '',
          password: '',
          local_workspace_path: ''
        };
        this.renderMain();
      };
    }

    // Abbrechen Formular
    const cancelBtn1 = this.mainContainer.querySelector('#btn-cancel-user-form');
    const cancelBtn2 = this.mainContainer.querySelector('#btn-cancel-user-form-bottom');
    const cancelHandler = () => {
      this.isCreatingUser = false;
      this.editingUser = null;
      this.renderMain();
    };
    if (cancelBtn1) cancelBtn1.onclick = cancelHandler;
    if (cancelBtn2) cancelBtn2.onclick = cancelHandler;

    // Speichern Formular
    const saveFormBtn = this.mainContainer.querySelector('#btn-save-user-form');
    if (saveFormBtn) {
      saveFormBtn.onclick = () => this.handleSaveUserForm();
    }

    // Bearbeiten Buttons
    this.mainContainer.querySelectorAll('.btn-edit-user').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.getAttribute('data-user-id');
        const user = this.users.find(u => u.id === uid);
        if (user) {
          this.editingUser = user;
          this.isCreatingUser = false;
          this.userFormData = {
            name: user.name || '',
            email: user.email || '',
            password: '',
            local_workspace_path: user.local_workspace_path || ''
          };
          this.renderMain();
        }
      };
    });

    // Passwort zurücksetzen Buttons
    this.mainContainer.querySelectorAll('.btn-reset-password').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.getAttribute('data-user-id');
        const user = this.users.find(u => u.id === uid);
        if (user) {
          const newPw = prompt(`Neues Passwort für '${user.name}' vergeben (mindestens 6 Zeichen):`);
          if (newPw && newPw.trim().length >= 6) {
            this.handleResetUserPassword(uid, newPw.trim());
          } else if (newPw !== null) {
            alert('Das Passwort muss mindestens 6 Zeichen lang sein.');
          }
        }
      };
    });

    // Löschen Buttons
    this.mainContainer.querySelectorAll('.btn-delete-user').forEach(btn => {
      btn.onclick = () => {
        const uid = btn.getAttribute('data-user-id');
        const uname = btn.getAttribute('data-user-name');
        if (confirm(`Sind Sie sicher, dass Sie das Benutzerkonto '${uname}' endgültig löschen möchten?`)) {
          this.handleDeleteUser(uid);
        }
      };
    });

    // Refresh Users List Button
    const refreshBtn = this.mainContainer.querySelector('#btn-refresh-users-list');
    if (refreshBtn) {
      refreshBtn.onclick = async () => {
        await this.loadUsers();
        this.render();
      };
    }
  }

  async handleSaveUserForm() {
    const nameInput = this.mainContainer.querySelector('#input-form-name');
    const emailInput = this.mainContainer.querySelector('#input-form-email');
    const pwInput = this.mainContainer.querySelector('#input-form-password');
    const wsInput = this.mainContainer.querySelector('#input-form-workspace');

    const name = nameInput ? nameInput.value.trim() : '';
    const email = emailInput ? emailInput.value.trim() : '';
    const password = pwInput ? pwInput.value.trim() : '';
    const local_workspace_path = wsInput ? wsInput.value.trim() : '';

    if (!name || !email) {
      this.showNotification('Bitte Name und E-Mail-Adresse angeben.', 'error');
      return;
    }

    const token = localStorage.getItem('luprunner_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };

    try {
      if (this.editingUser) {
        // UPDATE
        const body = { name, email, local_workspace_path };
        if (password) {
          if (password.length < 6) {
            this.showNotification('Das Passwort muss mindestens 6 Zeichen lang sein.', 'error');
            return;
          }
          body.password = password;
        }

        const res = await fetch(`/api/v1/users/${this.editingUser.id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(body)
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.detail || 'Fehler beim Aktualisieren des Benutzers.');
        }

        this.showNotification(`Benutzer '${name}' wurde erfolgreich aktualisiert.`);
      } else {
        // CREATE
        if (!password || password.length < 6) {
          this.showNotification('Bitte ein Passwort mit mindestens 6 Zeichen vergeben.', 'error');
          return;
        }

        const res = await fetch('/api/v1/users', {
          method: 'POST',
          headers,
          body: JSON.stringify({ name, email, password, local_workspace_path })
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.detail || 'Fehler beim Erstellen des Benutzers.');
        }

        this.showNotification(`Benutzer '${name}' wurde erfolgreich angelegt.`);
      }

      this.isCreatingUser = false;
      this.editingUser = null;
      await this.loadUsers();
      this.render();
    } catch (err) {
      this.showNotification(err.message, 'error');
    }
  }

  async handleResetUserPassword(userId, newPassword) {
    const token = localStorage.getItem('luprunner_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };

    try {
      const res = await fetch(`/api/v1/users/${userId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ password: newPassword })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Fehler beim Zurücksetzen des Passworts.');
      }

      this.showNotification('Passwort wurde erfolgreich neu vergeben.');
      await this.loadUsers();
      this.render();
    } catch (err) {
      this.showNotification(err.message, 'error');
    }
  }

  async handleDeleteUser(userId) {
    const token = localStorage.getItem('luprunner_token');
    const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

    try {
      const res = await fetch(`/api/v1/users/${userId}`, {
        method: 'DELETE',
        headers
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Fehler beim Löschen des Benutzers.');
      }

      this.showNotification('Benutzer wurde erfolgreich gelöscht.');
      await this.loadUsers();
      this.render();
    } catch (err) {
      this.showNotification(err.message, 'error');
    }
  }

  /**
   * Events für Profil & Passwort
   */
  attachProfileEvents() {
    const saveProfileBtn = this.mainContainer.querySelector('#btn-save-profile-data');
    if (saveProfileBtn) {
      saveProfileBtn.onclick = async () => {
        const name = this.mainContainer.querySelector('#input-profile-name')?.value.trim();
        const ws = this.mainContainer.querySelector('#input-profile-workspace')?.value.trim();

        if (!name) {
          this.showNotification('Benutzername darf nicht leer sein.', 'error');
          return;
        }

        const token = localStorage.getItem('luprunner_token');
        const headers = {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        };

        try {
          if (!this.currentUser) return;
          const res = await fetch(`/api/v1/users/${this.currentUser.id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({ name, local_workspace_path: ws })
          });

          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Speichern des Profils.');
          }

          const updated = await res.json();
          this.currentUser = updated;
          if (this.onUserUpdated) this.onUserUpdated(updated);
          this.showNotification('Profil erfolgreich in Datenbank gespeichert.');
        } catch (err) {
          this.showNotification(err.message, 'error');
        }
      };
    }

    const savePwBtn = this.mainContainer.querySelector('#btn-save-profile-password');
    if (savePwBtn) {
      savePwBtn.onclick = async () => {
        const newPw = this.mainContainer.querySelector('#input-profile-new-password')?.value;
        const confPw = this.mainContainer.querySelector('#input-profile-confirm-password')?.value;

        if (!newPw || newPw.length < 6) {
          this.showNotification('Das neue Passwort muss mindestens 6 Zeichen lang sein.', 'error');
          return;
        }

        if (newPw !== confPw) {
          this.showNotification('Die Passwörter stimmen nicht überein.', 'error');
          return;
        }

        const token = localStorage.getItem('luprunner_token');
        const headers = {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        };

        try {
          if (!this.currentUser) return;
          const res = await fetch(`/api/v1/users/${this.currentUser.id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({ password: newPw })
          });

          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Ändern des Passworts.');
          }

          this.showNotification('Passwort erfolgreich geändert.');
          const p1 = this.mainContainer.querySelector('#input-profile-new-password');
          const p2 = this.mainContainer.querySelector('#input-profile-confirm-password');
          if (p1) p1.value = '';
          if (p2) p2.value = '';
        } catch (err) {
          this.showNotification(err.message, 'error');
        }
      };
    }
  }

  /**
   * Events für Sitzungsverwaltung
   */
  attachSessionsEvents() {
    const refSessions = this.mainContainer.querySelector('#btn-refresh-sessions');
    if (refSessions) {
      refSessions.onclick = async () => {
        await this.loadSessions();
        this.renderMain();
      };
    }

    this.mainContainer.querySelectorAll('.btn-terminate-session').forEach(btn => {
      btn.onclick = async () => {
        const sid = btn.getAttribute('data-session-id');
        if (!sid) return;

        if (confirm('Möchten Sie diese Sitzung wirklich beenden?')) {
          const token = localStorage.getItem('luprunner_token');
          const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

          try {
            const res = await fetch(`/api/v1/users/sessions/${sid}`, {
              method: 'DELETE',
              headers
            });

            if (!res.ok) {
              const err = await res.json();
              throw new Error(err.detail || 'Fehler beim Beenden der Sitzung.');
            }

            this.showNotification('Sitzung wurde erfolgreich beendet.');
            await this.loadSessions();
            this.render();
          } catch (err) {
            this.showNotification(err.message, 'error');
          }
        }
      };
    });
  }

  /**
   * Events für Theme & Appearance
   */
  attachAppearanceEvents() {
    const darkBtn = this.mainContainer.querySelector('#btn-select-theme-dark');
    const darkCard = this.mainContainer.querySelector('#card-theme-dark');
    const lightBtn = this.mainContainer.querySelector('#btn-select-theme-light');
    const lightCard = this.mainContainer.querySelector('#card-theme-light');

    const setTheme = (theme) => {
      if (this.themeService) {
        this.themeService.setTheme(theme);
      } else {
        if (theme === 'dark') {
          document.documentElement.classList.add('dark');
          document.documentElement.classList.remove('light');
        } else {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
        }
        localStorage.setItem('luprunner_theme', theme);
      }
      this.showNotification(`Theme erfolgreich auf '${theme === 'dark' ? 'Dunkel' : 'Hell'}' gewechselt.`);
      this.render();
    };

    if (darkBtn) darkBtn.onclick = () => setTheme('dark');
    if (darkCard) darkCard.onclick = () => setTheme('dark');
    if (lightBtn) lightBtn.onclick = () => setTheme('light');
    if (lightCard) lightCard.onclick = () => setTheme('light');
  }

  /**
   * Events für Lasttest-Engines
   */
  attachEnginesEvents() {
    const saveBtn = this.mainContainer.querySelector('#btn-save-engine-settings');
    if (saveBtn) {
      saveBtn.onclick = async () => {
        const selEngine = this.mainContainer.querySelector('#select-engine-type')?.value;
        const vus = parseInt(this.mainContainer.querySelector('#input-engine-default-vus')?.value || '10', 10);

        const rw = {
          k6_ram_per_vu_mb: parseFloat(this.mainContainer.querySelector('#input-rw-k6-ram')?.value || '3.0'),
          k6_base_ram_mb: parseFloat(this.mainContainer.querySelector('#input-rw-k6-base-ram')?.value || '64.0'),
          k6_cpu_per_vu: parseFloat(this.mainContainer.querySelector('#input-rw-k6-cpu')?.value || '0.001'),
          k6_base_cpu: parseFloat(this.mainContainer.querySelector('#input-rw-k6-base-cpu')?.value || '0.1'),
          jmeter_ram_per_vu_mb: parseFloat(this.mainContainer.querySelector('#input-rw-jmeter-ram')?.value || '25.0'),
          jmeter_base_ram_mb: parseFloat(this.mainContainer.querySelector('#input-rw-jmeter-base-ram')?.value || '512.0'),
          jmeter_cpu_per_vu: parseFloat(this.mainContainer.querySelector('#input-rw-jmeter-cpu')?.value || '0.005'),
          jmeter_base_cpu: parseFloat(this.mainContainer.querySelector('#input-rw-jmeter-base-cpu')?.value || '0.5'),
          tdm_pacing_seconds: parseFloat(this.mainContainer.querySelector('#input-rw-tdm-pacing')?.value || '5.0'),
          tdm_pacing_factor: parseFloat(this.mainContainer.querySelector('#input-rw-tdm-factor')?.value || '0.5'),
          default_agent_capacity_vus: parseInt(this.mainContainer.querySelector('#input-rw-default-capacity')?.value || '5000', 10)
        };

        this.engineSettings.defaultEngine = selEngine || 'k6';
        this.engineSettings.defaultVus = vus;
        this.engineSettings.resource_weighting = rw;

        await this.persistSettings({
          defaultEngine: this.engineSettings.defaultEngine,
          defaultVus: this.engineSettings.defaultVus,
          resource_weighting: rw
        });

        this.showNotification('Engine-Einstellungen & Ressourcen-Gewichtung erfolgreich gespeichert.');
      };
    }
  }

  /**
   * Events für Recording & HAR Studio
   */
  attachRecordingEvents() {
    const saveBtn = this.mainContainer.querySelector('#btn-save-recording-settings');
    if (saveBtn) {
      saveBtn.onclick = async () => {
        const showGuide = this.mainContainer.querySelector('#check-show-har-guide')?.checked ?? true;
        const autoSave = this.mainContainer.querySelector('#check-auto-save')?.checked ?? true;
        const port = parseInt(this.mainContainer.querySelector('#input-cdp-port')?.value || '8888', 10);

        this.recordingSettings.showHarGuide = showGuide;
        this.recordingSettings.autoSave = autoSave;
        this.recordingSettings.cdpPort = port;

        await this.persistSettings({
          showHarGuide: showGuide,
          autoSave: autoSave,
          cdpPort: port
        });

        this.showNotification('Aufzeichnungs-Einstellungen erfolgreich gespeichert.');
      };
    }
  }

  /**
   * Events für Infrastruktur Status
   */
  attachInfraEvents() {
    const refBtn = this.mainContainer.querySelector('#btn-refresh-infra-status');
    if (refBtn) {
      refBtn.onclick = async () => {
        await this.loadInfraStatus();
        this.showNotification('Infrastruktur-Status wurde aktualisiert.');
        this.renderMain();
      };
    }
  }

  async persistSettings(newSettings) {
    try {
      const token = localStorage.getItem('luprunner_token');
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      };
      await fetch('/api/v1/user/settings', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ settings_json: newSettings })
      });
    } catch (e) {
      console.warn('[SettingsView] persistSettings failed:', e);
    }
  }
}
