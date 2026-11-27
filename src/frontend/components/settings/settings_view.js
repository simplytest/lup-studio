/**
 * settings_view.js
 * Controller für den Konfigurationsbereich & Benutzerverwaltung.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (AGENTS.md Rule 1).
 * Implementiert die einheitliche 4-Bereiche-Architektur (Tree links, Editor Mitte, Inspector rechts, Log unten).
 */

import {
  renderSettingsSidebarTemplate,
  renderSettingsMainTemplate,
  renderSettingsInspectorTemplate,
  renderSettingsLayoutTemplate
} from './settings_view.template.js';
import { testLlmProvider } from '@shared/flow/correlate/llm_client.js';
import {
  getAllCorrelationRules,
  loadCorrelationRulesConfig,
  saveCorrelationRulesConfig,
  testCorrelationRuleOnSample
} from '@shared/flow/correlate/correlation_rules_catalog.js';
import { fetchRecordingBrowsers } from '../../services/recording_browser_client.js';

export class SettingsView {
  constructor(options = {}) {
    this.mainContainer = null;
    this.sidebarContainer = null;
    this.currentUser = options.currentUser || null;
    this.onUserUpdated = options.onUserUpdated || null;
    this.themeService = options.themeService || null;

    // View & Navigation State
    this.activeCategory = 'users'; // 'users' | 'profile' | 'sessions' | 'appearance' | 'engines' | 'recording' | 'infrastructure' | 'llm' | 'har_filters'
    this.collapsedCategories = {
      security: false,
      system: false,
      infra: false,
      ai: false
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
      cdpPort: 8888,
      preferredBrowserId: 'auto'
    };
    this.availableBrowsers = [];
    this.browserDiscoveryError = null;

    // KI & LLM (Multi-Provider) Einstellungen
    this.llmSettings = {
      provider: 'ollama',
      temperature: 0.2,
      timeoutSeconds: 180,
      providers: {
        ollama: { endpoint: 'http://localhost:11434', model: 'qwen2.5-coder:7b' },
        gemini: { apiKey: '', model: 'gemini-2.0-flash' },
        openai: { apiKey: '', model: 'gpt-4o-mini', baseUrl: '' },
        anthropic: { apiKey: '', model: 'claude-3-5-sonnet-latest' }
      }
    };
    this.llmStatus = null;
    this.llmModels = {}; // provider -> string[] (gecachte Modellliste je Anbieter)

    // HAR Auto-Filter & Cleaning Einstellungen
    this.harFilterSettings = {
      filterStaticAssets: true,
      ignoredExtensions: '.png, .jpg, .jpeg, .gif, .svg, .webp, .ico, .woff, .woff2, .ttf, .eot, .otf, .css, .map, .mp4, .webm',
      filterTrackingDomains: true,
      blacklistedDomains: 'google-analytics.com, googletagmanager.com, doubleclick.net, facebook.net, connect.facebook.net, hotjar.com, sentry.io, newrelic.com, segment.io, clarita.com, scorecardresearch.com, matomo, piwik',
      stripQueryParams: true,
      ignoredQueryParams: 'utm_source, utm_medium, utm_campaign, utm_term, utm_content, fbclid, gclid, _ga, _gl, mc_cid, mc_eid',
      filterStatus304: true,
      autoCleanOnRecord: true
    };

    // System Infrastructure Live Status
    this.infraStatus = null;

    // Navigation & Projektbaum (Follow in Tree)
    this.followInTree = true;

    // Korrelations-Regeln Katalog (LoadRunner Enterprise & Eigene Regeln)
    this.correlationRulesList = getAllCorrelationRules();
    this.correlationVendorFilter = 'all';
    this.correlationSearchQuery = '';
    this.isCreatingCustomRule = false;
    this.editingCustomRuleId = null;
    this.customRuleForm = {
      name: '',
      vendor: 'custom',
      varName: '',
      extractorType: 'boundary',
      leftBoundary: '',
      rightBoundary: '',
      extractPath: '',
      description: '',
      sampleResponse: ''
    };
    this.customRuleTestResult = null;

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
        this.loadUserSettings(),
        this.loadAvailableBrowsers()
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

  async loadAvailableBrowsers() {
    try {
      const result = await fetchRecordingBrowsers();
      this.availableBrowsers = result.browsers;
      this.browserDiscoveryError = null;
      return true;
    } catch (e) {
      this.availableBrowsers = [];
      this.browserDiscoveryError = e.message || 'Browser-Erkennung fehlgeschlagen.';
      console.warn('[SettingsView] loadAvailableBrowsers failed:', e);
      return false;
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
        if (s.preferredBrowserId) this.recordingSettings.preferredBrowserId = s.preferredBrowserId;

        if (s.llmSettings) {
          this.llmSettings = this.mergeLlmSettings(s.llmSettings);
        } else if (s.ollamaSettings) {
          // Legacy-Fallback: alte Ollama-Einstellungen übernehmen
          this.llmSettings.temperature = s.ollamaSettings.temperature ?? this.llmSettings.temperature;
          this.llmSettings.timeoutSeconds = s.ollamaSettings.timeoutSeconds ?? this.llmSettings.timeoutSeconds;
          this.llmSettings.providers.ollama = {
            ...this.llmSettings.providers.ollama,
            endpoint: s.ollamaSettings.endpoint || this.llmSettings.providers.ollama.endpoint,
            model: s.ollamaSettings.model || this.llmSettings.providers.ollama.model
          };
        }
        if (s.harFilterSettings) this.harFilterSettings = { ...this.harFilterSettings, ...s.harFilterSettings };
        if (s.followInTree !== undefined) this.followInTree = !!s.followInTree;
        else if (s.follow_in_tree !== undefined) this.followInTree = !!s.follow_in_tree;

        const serverCorrCfg = s.correlationRulesSettings || s.correlationRulesConfig;
        if (serverCorrCfg) {
          const localCfg = loadCorrelationRulesConfig();
          const hasLocalData = (localCfg.customRules?.length > 0) || (localCfg.deletedRuleIds?.length > 0) || (localCfg.disabledRuleIds?.length > 0);
          const hasServerData = (serverCorrCfg.customRules?.length > 0) || (serverCorrCfg.deletedRuleIds?.length > 0) || (serverCorrCfg.disabledRuleIds?.length > 0);
          if (hasServerData || !hasLocalData) {
            saveCorrelationRulesConfig(serverCorrCfg);
          }
        }
      }

      // LocalStorage Fallback für Client-seitige Einstellungen
      try {
        const rawLocal = localStorage.getItem('luprunner_settings');
        if (rawLocal) {
          const parsedLocal = JSON.parse(rawLocal);
          if (parsedLocal.ollama_endpoint) this.llmSettings.providers.ollama.endpoint = parsedLocal.ollama_endpoint;
          if (parsedLocal.ollama_model) this.llmSettings.providers.ollama.model = parsedLocal.ollama_model;
          if (parsedLocal.harFilterSettings) this.harFilterSettings = { ...this.harFilterSettings, ...parsedLocal.harFilterSettings };
          if (parsedLocal.preferredBrowserId) this.recordingSettings.preferredBrowserId = parsedLocal.preferredBrowserId;
          if (parsedLocal.followInTree !== undefined) this.followInTree = !!parsedLocal.followInTree;
          else if (parsedLocal.follow_in_tree !== undefined) this.followInTree = !!parsedLocal.follow_in_tree;
        }
      } catch (e) {}

      this.correlationRulesList = getAllCorrelationRules();
    } catch (e) {
      console.warn('[SettingsView] loadUserSettings failed:', e);
    }
  }

  /**
   * Führt eingehende LLM-Einstellungen mit den Standardwerten zusammen (Deep-Merge je Provider).
   */
  mergeLlmSettings(incoming) {
    const base = this.llmSettings;
    const inc = incoming || {};
    const mergeProvider = (key) => ({ ...base.providers[key], ...((inc.providers || {})[key] || {}) });
    return {
      provider: inc.provider || base.provider,
      temperature: inc.temperature ?? base.temperature,
      timeoutSeconds: inc.timeoutSeconds ?? base.timeoutSeconds,
      providers: {
        ollama: mergeProvider('ollama'),
        gemini: mergeProvider('gemini'),
        openai: mergeProvider('openai'),
        anthropic: mergeProvider('anthropic')
      }
    };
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
      correlationRuleCount: (this.correlationRulesList || []).length,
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

    this.mainContainer.innerHTML = renderSettingsLayoutTemplate({
      mainMarkup,
      inspectorMarkup,
      isInspectorOpen: this.isInspectorOpen,
      inspectorWidth: this.inspectorWidth
    });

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
    } else if (this.activeCategory === 'llm') {
      this.attachLlmEvents();
    } else if (this.activeCategory === 'har_filters') {
      this.attachHarFilterEvents();
    } else if (this.activeCategory === 'correlation_rules') {
      this.attachCorrelationRulesEvents();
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

    // Follow in Tree Checkbox
    const followCheck = this.mainContainer.querySelector('#check-follow-in-tree');
    if (followCheck) {
      followCheck.onchange = async () => {
        const enabled = !!followCheck.checked;
        this.followInTree = enabled;

        try {
          let cur = {};
          const raw = localStorage.getItem('luprunner_settings');
          if (raw) cur = JSON.parse(raw);
          cur.followInTree = enabled;
          cur.follow_in_tree = enabled;
          localStorage.setItem('luprunner_settings', JSON.stringify(cur));
        } catch (e) {}

        if (this.themeService && typeof this.themeService.saveSettings === 'function') {
          await this.themeService.saveSettings({ followInTree: enabled, follow_in_tree: enabled });
        } else {
          await this.persistSettings({ followInTree: enabled, follow_in_tree: enabled });
        }

        if (window.app?.explorer) {
          if (enabled && window.app.activeScript) {
            window.app.explorer.revealScriptInTree(window.app.activeScript);
          } else {
            window.app.explorer.render();
          }
        }

        this.showNotification(
          enabled
            ? 'Follow in Tree aktiviert – Aktive Dateien werden im Projektbaum automatisch markiert.'
            : 'Follow in Tree deaktiviert.'
        );
      };
    }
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
    // 1. Browser neu scannen
    const refBrowsersBtn = this.mainContainer.querySelector('#btn-refresh-recording-browsers');
    if (refBrowsersBtn) {
      refBrowsersBtn.onclick = async () => {
        const loaded = await this.loadAvailableBrowsers();
        if (loaded) {
          this.showNotification('Installierte Chromium-Browser wurden neu erkannt.');
        } else {
          this.notification = null;
          this.renderMain();
        }
      };
    }

    // 2. Klick auf eine installierte Browser-Karte wählt diesen Browser direkt aus
    this.mainContainer.querySelectorAll('.chromium-browser-card').forEach(card => {
      card.onclick = () => {
        const installed = card.getAttribute('data-installed') === '1';
        const bid = card.getAttribute('data-browser-id');
        if (installed && bid) {
          this.recordingSettings.preferredBrowserId = bid;
          this.renderMain();
        }
      };
    });

    // 3. Dropdown-Auswahl
    const selBrowser = this.mainContainer.querySelector('#select-preferred-chromium-browser');
    if (selBrowser) {
      selBrowser.onchange = () => {
        this.recordingSettings.preferredBrowserId = selBrowser.value || 'auto';
        this.renderMain();
      };
    }

    // 4. Speichern Button
    const saveBtn = this.mainContainer.querySelector('#btn-save-recording-settings');
    if (saveBtn) {
      saveBtn.onclick = async () => {
        const showGuide = this.mainContainer.querySelector('#check-show-har-guide')?.checked ?? true;
        const autoSave = this.mainContainer.querySelector('#check-auto-save')?.checked ?? true;
        const port = parseInt(this.mainContainer.querySelector('#input-cdp-port')?.value || '8888', 10);
        const preferredBrowserId = this.mainContainer.querySelector('#select-preferred-chromium-browser')?.value || this.recordingSettings.preferredBrowserId || 'auto';

        this.recordingSettings.showHarGuide = showGuide;
        this.recordingSettings.autoSave = autoSave;
        this.recordingSettings.cdpPort = port;
        this.recordingSettings.preferredBrowserId = preferredBrowserId;

        try {
          let cur = {};
          const raw = localStorage.getItem('luprunner_settings');
          if (raw) cur = JSON.parse(raw);
          cur.preferredBrowserId = preferredBrowserId;
          localStorage.setItem('luprunner_settings', JSON.stringify(cur));
        } catch (e) {}

        await this.persistSettings({
          showHarGuide: showGuide,
          autoSave: autoSave,
          cdpPort: port,
          preferredBrowserId: preferredBrowserId
        });

        this.showNotification('Aufzeichnungs- & Chromium-Browser-Einstellungen erfolgreich gespeichert.');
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

  /**
   * Events für KI & LLM (Multi-Provider)
   */
  attachLlmEvents() {
    // 1. Provider-Wechsel: zugehöriges Konfigurationsfeld einblenden + Modelle abfragen
    const providerSelect = this.mainContainer.querySelector('#input-llm-provider');
    if (providerSelect) {
      providerSelect.onchange = () => {
        const active = providerSelect.value;
        this.mainContainer.querySelectorAll('[data-llm-panel]').forEach(panel => {
          panel.classList.toggle('hidden', panel.getAttribute('data-llm-panel') !== active);
        });
        // Modelle automatisch laden, wenn ein Key/Endpoint hinterlegt ist.
        if (this.hasProviderKey(active)) {
          this.fetchLlmModels(active, { silent: true });
        }
      };
    }

    // 2. Verbindung testen
    const testBtn = this.mainContainer.querySelector('#btn-test-llm-conn');
    if (testBtn) {
      testBtn.onclick = async () => {
        const provider = this.mainContainer.querySelector('#input-llm-provider')?.value || 'ollama';
        const config = this.collectLlmProviderConfig(provider);
        testBtn.disabled = true;
        testBtn.innerHTML = '<i data-lucide="loader" class="w-3.5 h-3.5 animate-spin"></i><span>Prüfe Verbindung...</span>';
        if (window.lucide) window.lucide.createIcons();

        try {
          const status = await testLlmProvider(provider, config);
          this.llmStatus = { ...status, online: !!status.ok, available: !!status.ok };
          if (status.ok) {
            const count = status.models?.length || 0;
            const modelNames = status.models?.slice(0, 3).join(', ') || 'keine';
            this.showNotification(`${status.label || provider} verbunden! ${count} Modell${count === 1 ? '' : 'e'} gefunden (${modelNames}).`, 'success');
          } else {
            this.showNotification(`${status.label || provider} nicht erreichbar: ${status.message || 'Verbindung abgelehnt'}`, 'error');
          }
        } catch (e) {
          this.llmStatus = { ok: false, online: false, available: false, error: e.message };
          this.showNotification(`Fehler beim Verbindungstest: ${e.message}`, 'error');
        } finally {
          this.renderMain();
        }
      };
    }

    // 3. Einstellungen speichern
    const saveBtn = this.mainContainer.querySelector('#btn-save-llm-settings');
    if (saveBtn) {
      saveBtn.onclick = async () => {
        const provider = this.mainContainer.querySelector('#input-llm-provider')?.value || 'ollama';
        const temperature = parseFloat(this.mainContainer.querySelector('#input-llm-temp')?.value || '0.2');
        const timeoutSeconds = parseInt(this.mainContainer.querySelector('#input-llm-timeout')?.value || '180', 10);

        const providers = { ...this.llmSettings.providers };
        for (const key of ['ollama', 'gemini', 'openai', 'anthropic']) {
          providers[key] = { ...providers[key], ...this.collectLlmProviderConfig(key) };
        }

        this.llmSettings = { provider, temperature, timeoutSeconds, providers };

        // Legacy-Schlüssel im LocalStorage für ältere Flow-Studio-Instanzen pflegen
        try {
          let cur = {};
          const raw = localStorage.getItem('luprunner_settings');
          if (raw) cur = JSON.parse(raw);
          cur.ollama_endpoint = providers.ollama.endpoint;
          cur.ollama_model = providers.ollama.model;
          cur.ollama_temperature = temperature;
          cur.ollama_timeout = timeoutSeconds;
          localStorage.setItem('luprunner_settings', JSON.stringify(cur));
        } catch (e) {}

        await this.persistSettings({ llmSettings: this.llmSettings });
        this.showNotification('KI- & LLM-Einstellungen erfolgreich gespeichert.');
      };
    }

    // 4. Beim Öffnen der LLM-Settings Modelle für den aktiven Provider automatisch laden
    const activeProvider = this.mainContainer.querySelector('#input-llm-provider')?.value || 'ollama';
    if (this.hasProviderKey(activeProvider) && !this.llmModels[activeProvider]) {
      this.fetchLlmModels(activeProvider, { silent: true });
    }
  }

  /**
   * Prüft, ob für einen Provider die nötigen Zugangsdaten vorhanden sind.
   * Ollama benötigt keinen Key (nur Endpoint); Cloud-Provider einen API-Key.
   */
  hasProviderKey(provider) {
    const config = this.collectLlmProviderConfig(provider);
    if (provider === 'ollama') return !!config.endpoint;
    return !!config.apiKey;
  }

  /**
   * Aktualisiert die <datalist> eines Providers direkt im DOM (ohne Re-Render,
   * damit Eingabefelder nicht ihren Fokus/Inhalt verlieren).
   */
  updateModelDatalist(provider, models) {
    const datalist = this.mainContainer.querySelector(`#llm-${provider}-models`);
    if (!datalist) return;
    datalist.innerHTML = (models || []).map(m => `<option value="${m}"></option>`).join('');
  }

  /**
   * Fragt die verfügbaren Modelle eines Providers ab und aktualisiert die Datalist.
   * Bei silent=true keine Benachrichtigung (nur Status-Badge).
   */
  async fetchLlmModels(provider, options = {}) {
    const silent = !!options.silent;
    try {
      const config = this.collectLlmProviderConfig(provider);
      const status = await testLlmProvider(provider, config, 12000);
      if (status.ok) {
        this.llmModels[provider] = status.models || [];
        this.updateModelDatalist(provider, status.models);
        this.llmStatus = { ...status, online: true, available: true };
        if (!silent) {
          const count = status.models?.length || 0;
          this.showNotification(`${status.label || provider}: ${count} Modell${count === 1 ? '' : 'e'} verfügbar.`, 'success');
        }
      } else if (!silent) {
        this.llmStatus = { ...status, online: false, available: false };
        this.showNotification(`${status.label || provider} nicht erreichbar: ${status.message || 'Verbindung abgelehnt'}`, 'error');
      }
    } catch (e) {
      if (!silent) {
        this.showNotification(`Fehler beim Abruf der Modelle: ${e.message}`, 'error');
      }
    }
  }

  /**
   * Liest die Formularwerte eines Providers aus dem aktuellen DOM.
   */
  collectLlmProviderConfig(provider) {
    const val = (selector) => this.mainContainer.querySelector(selector)?.value?.trim() || '';
    if (provider === 'ollama') {
      return { endpoint: val('#input-llm-ollama-endpoint'), model: val('#input-llm-ollama-model') };
    }
    if (provider === 'gemini') {
      return { apiKey: val('#input-llm-gemini-apikey'), model: val('#input-llm-gemini-model') };
    }
    if (provider === 'openai') {
      return { apiKey: val('#input-llm-openai-apikey'), model: val('#input-llm-openai-model'), baseUrl: val('#input-llm-openai-baseurl') };
    }
    if (provider === 'anthropic') {
      return { apiKey: val('#input-llm-anthropic-apikey'), model: val('#input-llm-anthropic-model') };
    }
    return {};
  }

  /**
   * Events für HAR Auto-Filter & Cleaning
   */
  attachHarFilterEvents() {
    // 1. Standardwerte zurücksetzen
    const resetBtn = this.mainContainer.querySelector('#btn-reset-har-filters');
    if (resetBtn) {
      resetBtn.onclick = () => {
        this.harFilterSettings = {
          filterStaticAssets: true,
          ignoredExtensions: '.png, .jpg, .jpeg, .gif, .svg, .webp, .ico, .woff, .woff2, .ttf, .eot, .otf, .css, .map, .mp4, .webm',
          filterTrackingDomains: true,
          blacklistedDomains: 'google-analytics.com, googletagmanager.com, doubleclick.net, facebook.net, connect.facebook.net, hotjar.com, sentry.io, newrelic.com, segment.io, clarita.com, scorecardresearch.com, matomo, piwik',
          stripQueryParams: true,
          ignoredQueryParams: 'utm_source, utm_medium, utm_campaign, utm_term, utm_content, fbclid, gclid, _ga, _gl, mc_cid, mc_eid',
          filterStatus304: true,
          autoCleanOnRecord: true
        };
        this.renderMain();
        this.showNotification('Standard-Filterregeln wurden geladen.');
      };
    }

    // 2. Filter speichern
    const saveBtn = this.mainContainer.querySelector('#btn-save-har-filters');
    if (saveBtn) {
      saveBtn.onclick = async () => {
        const filterStaticAssets = this.mainContainer.querySelector('#cb-filter-static-assets')?.checked ?? true;
        const ignoredExtensions = this.mainContainer.querySelector('#input-ignored-extensions')?.value?.trim() || '';
        const filterTrackingDomains = this.mainContainer.querySelector('#cb-filter-tracking-domains')?.checked ?? true;
        const blacklistedDomains = this.mainContainer.querySelector('#input-blacklisted-domains')?.value?.trim() || '';
        const stripQueryParams = this.mainContainer.querySelector('#cb-strip-query-params')?.checked ?? true;
        const ignoredQueryParams = this.mainContainer.querySelector('#input-ignored-params')?.value?.trim() || '';
        const filterStatus304 = this.mainContainer.querySelector('#cb-filter-304')?.checked ?? true;
        const autoCleanOnRecord = this.mainContainer.querySelector('#cb-auto-clean-on-record')?.checked ?? true;

        this.harFilterSettings = {
          filterStaticAssets,
          ignoredExtensions,
          filterTrackingDomains,
          blacklistedDomains,
          stripQueryParams,
          ignoredQueryParams,
          filterStatus304,
          autoCleanOnRecord
        };

        // In LocalStorage für HAR Studio hinterlegen
        try {
          let cur = {};
          const raw = localStorage.getItem('luprunner_settings');
          if (raw) cur = JSON.parse(raw);
          cur.harFilterSettings = this.harFilterSettings;
          localStorage.setItem('luprunner_settings', JSON.stringify(cur));
        } catch (e) {}

        await this.persistSettings({
          harFilterSettings: this.harFilterSettings
        });

        this.showNotification('HAR Auto-Filterregeln erfolgreich gespeichert.');
      };
    }
  }

  /**
   * Events für Korrelations-Regeln Katalog (Microsoft, Oracle, SAP & Eigene Regeln)
   */
  attachCorrelationRulesEvents() {
    this.correlationRulesList = getAllCorrelationRules();

    // 1. Hersteller-Filter-Pills
    this.mainContainer.querySelectorAll('.corr-vendor-pill').forEach(btn => {
      btn.onclick = () => {
        this.correlationVendorFilter = btn.getAttribute('data-vendor') || 'all';
        this.renderMain();
      };
    });

    // 2. Suchfeld
    const searchInp = this.mainContainer.querySelector('#input-corr-rule-search');
    if (searchInp) {
      searchInp.oninput = (e) => {
        this.correlationSearchQuery = e.target.value;
        this.renderMain();
        const nextInp = this.mainContainer.querySelector('#input-corr-rule-search');
        if (nextInp) {
          nextInp.focus();
          nextInp.selectionStart = nextInp.selectionEnd = nextInp.value.length;
        }
      };
    }

    // 3. Neue eigene Regel anlegen öffnen
    const createBtn = this.mainContainer.querySelector('#btn-create-custom-rule');
    if (createBtn) {
      createBtn.onclick = () => {
        this.isCreatingCustomRule = true;
        this.editingCustomRuleId = null;
        this.customRuleTestResult = null;
        this.customRuleForm = {
          name: '',
          vendor: this.correlationVendorFilter !== 'all' ? this.correlationVendorFilter : 'custom',
          varName: '',
          extractorType: 'boundary',
          leftBoundary: '',
          rightBoundary: '',
          extractPath: '',
          description: '',
          sampleResponse: ''
        };
        this.renderMain();
      };
    }

    // 4. Formular-Steuerung (falls geöffnet)
    const syncFormDraftFromDom = () => {
      const name = this.mainContainer.querySelector('#input-rule-name')?.value ?? this.customRuleForm.name;
      const vendor = this.mainContainer.querySelector('#select-rule-vendor')?.value ?? this.customRuleForm.vendor;
      const varName = this.mainContainer.querySelector('#input-rule-var-name')?.value ?? this.customRuleForm.varName;
      const extractorType = this.mainContainer.querySelector('#select-rule-type')?.value ?? this.customRuleForm.extractorType;
      const leftBoundary = this.mainContainer.querySelector('#input-rule-lb')?.value ?? this.customRuleForm.leftBoundary;
      const rightBoundary = this.mainContainer.querySelector('#input-rule-rb')?.value ?? this.customRuleForm.rightBoundary;
      const extractPath = this.mainContainer.querySelector('#input-rule-path')?.value ?? this.customRuleForm.extractPath;
      const description = this.mainContainer.querySelector('#input-rule-desc')?.value ?? this.customRuleForm.description;
      const sampleResponse = this.mainContainer.querySelector('#textarea-rule-sample')?.value ?? this.customRuleForm.sampleResponse;
      this.customRuleForm = {
        name,
        vendor,
        varName,
        extractorType,
        leftBoundary,
        rightBoundary,
        extractPath,
        description,
        sampleResponse
      };
    };

    const typeSelect = this.mainContainer.querySelector('#select-rule-type');
    if (typeSelect) {
      typeSelect.onchange = () => {
        syncFormDraftFromDom();
        this.customRuleTestResult = null;
        this.renderMain();
      };
    }

    const cancelHandler = () => {
      this.isCreatingCustomRule = false;
      this.editingCustomRuleId = null;
      this.customRuleTestResult = null;
      this.renderMain();
    };
    const cancelBtn1 = this.mainContainer.querySelector('#btn-cancel-custom-rule');
    const cancelBtn2 = this.mainContainer.querySelector('#btn-cancel-custom-rule-bottom');
    if (cancelBtn1) cancelBtn1.onclick = cancelHandler;
    if (cancelBtn2) cancelBtn2.onclick = cancelHandler;

    // Live-Test gegen Beispiel-Response
    const testBtn = this.mainContainer.querySelector('#btn-test-custom-rule');
    if (testBtn) {
      testBtn.onclick = () => {
        syncFormDraftFromDom();
        this.customRuleTestResult = testCorrelationRuleOnSample(
          this.customRuleForm,
          this.customRuleForm.sampleResponse
        );
        this.renderMain();
      };
    }

    // Eigene Regel speichern
    const saveRuleBtn = this.mainContainer.querySelector('#btn-save-custom-rule');
    if (saveRuleBtn) {
      saveRuleBtn.onclick = async () => {
        syncFormDraftFromDom();
        const f = this.customRuleForm;
        if (!f.name.trim() || !f.varName.trim()) {
          this.showNotification('Bitte Regel-Name und Ziel-Variablenname angeben.', 'error');
          return;
        }
        if (f.extractorType === 'boundary' && !f.leftBoundary) {
          this.showNotification('Bitte mindestens eine Left Boundary (LB) angeben.', 'error');
          return;
        }
        if (f.extractorType !== 'boundary' && !f.extractPath.trim()) {
          this.showNotification('Bitte das Suchmuster / den Extraktionspfad angeben.', 'error');
          return;
        }

        const cfg = loadCorrelationRulesConfig();
        const sanitizedVar = f.varName.trim().replace(/[^a-zA-Z0-9_]/g, '_');
        const ruleObj = {
          id: this.editingCustomRuleId || `custom_${Date.now()}`,
          vendor: f.vendor || 'custom',
          name: f.name.trim(),
          varName: sanitizedVar,
          extractorType: f.extractorType,
          leftBoundary: f.extractorType === 'boundary' ? f.leftBoundary : '',
          rightBoundary: f.extractorType === 'boundary' ? f.rightBoundary : '',
          extractPath: f.extractorType === 'boundary' ? '' : f.extractPath.trim(),
          locations: f.extractorType === 'header' ? ['header'] : f.extractorType === 'cookie' ? ['cookie'] : ['body', 'url', 'header'],
          description: f.description.trim() || 'Benutzerdefinierte Korrelations-Regel',
          enabled: true,
          isCustom: true
        };

        if (this.editingCustomRuleId) {
          const idx = cfg.customRules.findIndex(r => r.id === this.editingCustomRuleId);
          if (idx >= 0) cfg.customRules[idx] = ruleObj;
          else cfg.customRules.unshift(ruleObj);
        } else {
          cfg.customRules.unshift(ruleObj);
        }

        await this.syncCorrelationRulesConfig(cfg);
        this.isCreatingCustomRule = false;
        this.editingCustomRuleId = null;
        this.customRuleTestResult = null;
        this.showNotification(`Korrelations-Regel '${ruleObj.name}' erfolgreich in Ihrer Bibliothek gespeichert.`);
        this.render();
      };
    }

    // 5. Einzelne Regel aktivieren / deaktivieren
    this.mainContainer.querySelectorAll('.cb-toggle-corr-rule').forEach(cb => {
      cb.onchange = async () => {
        const ruleId = cb.getAttribute('data-rule-id');
        if (!ruleId) return;
        const enabled = !!cb.checked;
        const cfg = loadCorrelationRulesConfig();
        const customIdx = cfg.customRules.findIndex(r => r.id === ruleId);
        if (customIdx >= 0) {
          cfg.customRules[customIdx].enabled = enabled;
        } else {
          cfg.disabledRuleIds = (cfg.disabledRuleIds || []).filter(id => id !== ruleId);
          if (!enabled) cfg.disabledRuleIds.push(ruleId);
        }
        await this.syncCorrelationRulesConfig(cfg);
        this.renderMain();
      };
    });

    // 6. Alle sichtbaren aktivieren / deaktivieren
    const getFilteredRuleIds = () => {
      const q = (this.correlationSearchQuery || '').toLowerCase().trim();
      return this.correlationRulesList.filter(r => {
        if (this.correlationVendorFilter !== 'all' && r.vendor !== this.correlationVendorFilter) return false;
        if (q) {
          const hay = `${r.name || ''} ${r.varName || ''} ${r.description || ''} ${r.leftBoundary || ''} ${r.rightBoundary || ''} ${r.extractPath || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }).map(r => r.id);
    };

    const enableAllBtn = this.mainContainer.querySelector('#btn-enable-all-filtered-rules');
    if (enableAllBtn) {
      enableAllBtn.onclick = async () => {
        const ids = new Set(getFilteredRuleIds());
        const cfg = loadCorrelationRulesConfig();
        cfg.disabledRuleIds = (cfg.disabledRuleIds || []).filter(id => !ids.has(id));
        cfg.customRules = (cfg.customRules || []).map(r => ids.has(r.id) ? { ...r, enabled: true } : r);
        await this.syncCorrelationRulesConfig(cfg);
        this.showNotification(`${ids.size} Regel(n) aktiviert.`);
      };
    }

    const disableAllBtn = this.mainContainer.querySelector('#btn-disable-all-filtered-rules');
    if (disableAllBtn) {
      disableAllBtn.onclick = async () => {
        const ids = new Set(getFilteredRuleIds());
        const cfg = loadCorrelationRulesConfig();
        const disabledSet = new Set(cfg.disabledRuleIds || []);
        for (const id of ids) disabledSet.add(id);
        cfg.disabledRuleIds = Array.from(disabledSet);
        cfg.customRules = (cfg.customRules || []).map(r => ids.has(r.id) ? { ...r, enabled: false } : r);
        await this.syncCorrelationRulesConfig(cfg);
        this.showNotification(`${ids.size} Regel(n) deaktiviert.`);
      };
    }

    // 7. Regel kopieren / duplizieren (erstellt sofort eine bearbeitbare Kopie und öffnet den Editor)
    const scrollEditorIntoView = () => {
      requestAnimationFrame(() => {
        const editorEl = this.mainContainer?.querySelector('#corr-rule-inline-editor');
        if (editorEl) {
          editorEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        const nameInp = this.mainContainer?.querySelector('#input-rule-name');
        if (nameInp) {
          nameInp.focus();
          nameInp.select();
        }
      });
    };

    this.mainContainer.querySelectorAll('.btn-clone-corr-rule').forEach(btn => {
      btn.onclick = async () => {
        const ruleId = btn.getAttribute('data-rule-id');
        const rule = this.correlationRulesList.find(r => r.id === ruleId);
        if (!rule) return;

        const cfg = loadCorrelationRulesConfig();
        const clonedRule = {
          id: `custom_${Date.now()}`,
          vendor: 'custom',
          name: `${rule.name} (Kopie)`,
          varName: `${rule.varName}_copy`,
          extractorType: rule.extractorType || 'boundary',
          leftBoundary: rule.leftBoundary || '',
          rightBoundary: rule.rightBoundary || '',
          extractPath: rule.extractPath || '',
          locations: Array.isArray(rule.locations) ? [...rule.locations] : ['body', 'url', 'header'],
          description: rule.description || 'Kopierte Korrelations-Regel',
          enabled: true,
          isCustom: true
        };
        cfg.customRules = [clonedRule, ...(cfg.customRules || [])];
        await this.syncCorrelationRulesConfig(cfg);

        this.isCreatingCustomRule = false;
        this.editingCustomRuleId = clonedRule.id;
        this.customRuleTestResult = null;
        this.customRuleForm = {
          name: clonedRule.name,
          vendor: clonedRule.vendor,
          varName: clonedRule.varName,
          extractorType: clonedRule.extractorType,
          leftBoundary: clonedRule.leftBoundary,
          rightBoundary: clonedRule.rightBoundary,
          extractPath: clonedRule.extractPath,
          description: clonedRule.description,
          sampleResponse: ''
        };
        this.showNotification(`Regel '${rule.name}' wurde als eigene Regel kopiert und zum Bearbeiten geöffnet.`);
        this.render();
        scrollEditorIntoView();
      };
    });

    // 8. Regel bearbeiten (funktioniert sowohl für eigene Regeln als auch für alle Katalog-Regeln)
    this.mainContainer.querySelectorAll('.btn-edit-corr-rule').forEach(btn => {
      btn.onclick = () => {
        const ruleId = btn.getAttribute('data-rule-id');
        const rule = this.correlationRulesList.find(r => r.id === ruleId);
        if (!rule) return;
        this.isCreatingCustomRule = false;
        this.editingCustomRuleId = rule.id;
        this.customRuleTestResult = null;
        this.customRuleForm = {
          name: rule.name || '',
          vendor: rule.vendor || 'custom',
          varName: rule.varName || '',
          extractorType: rule.extractorType || 'boundary',
          leftBoundary: rule.leftBoundary || '',
          rightBoundary: rule.rightBoundary || '',
          extractPath: rule.extractPath || '',
          description: rule.description || '',
          sampleResponse: ''
        };
        this.renderMain();
        scrollEditorIntoView();
      };
    });

    // 9. Regel löschen (funktioniert für eigene Regeln sowie für Katalog-Regeln)
    this.mainContainer.querySelectorAll('.btn-delete-corr-rule').forEach(btn => {
      btn.onclick = async () => {
        const ruleId = btn.getAttribute('data-rule-id');
        const rule = this.correlationRulesList.find(r => r.id === ruleId);
        if (!rule) return;
        const cfg = loadCorrelationRulesConfig();
        cfg.customRules = (cfg.customRules || []).filter(r => r.id !== ruleId);
        if (!rule.isCustom) {
          const delSet = new Set(cfg.deletedRuleIds || []);
          delSet.add(ruleId);
          cfg.deletedRuleIds = Array.from(delSet);
        }
        if (this.editingCustomRuleId === ruleId) {
          this.editingCustomRuleId = null;
          this.isCreatingCustomRule = false;
        }
        await this.syncCorrelationRulesConfig(cfg);
        this.showNotification(`Regel '${rule.name}' wurde gelöscht.`);
        this.render();
      };
    });

    // 9b. Standard-Katalog wiederherstellen
    const restoreBtn = this.mainContainer.querySelector('#btn-restore-builtin-corr-rules');
    if (restoreBtn) {
      restoreBtn.onclick = async () => {
        const cfg = loadCorrelationRulesConfig();
        cfg.deletedRuleIds = [];
        cfg.disabledRuleIds = [];
        // Nur echte eigene Regeln (custom_*) behalten, Überschreibungen von Standard-Regeln zurücksetzen
        cfg.customRules = (cfg.customRules || []).filter(r => String(r.id || '').startsWith('custom_'));
        await this.syncCorrelationRulesConfig(cfg);
        this.showNotification('Alle Standard-Korrelationsregeln wurden auf den Auslieferungszustand zurückgesetzt.');
        this.render();
      };
    }

    // 10. Export / Import eigener Regeln als JSON
    const exportBtn = this.mainContainer.querySelector('#btn-export-custom-rules');
    if (exportBtn) {
      exportBtn.onclick = () => {
        const cfg = loadCorrelationRulesConfig();
        const payload = {
          exportedAt: new Date().toISOString(),
          version: '2.0',
          customRules: cfg.customRules || [],
          disabledRuleIds: cfg.disabledRuleIds || []
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'luprunner-correlation-rules.json';
        a.click();
        URL.revokeObjectURL(url);
        this.showNotification('Korrelations-Regeln erfolgreich als JSON exportiert.');
      };
    }

    const importBtn = this.mainContainer.querySelector('#btn-import-custom-rules');
    const importFileInp = this.mainContainer.querySelector('#input-import-custom-rules-file');
    if (importBtn && importFileInp) {
      importBtn.onclick = () => importFileInp.click();
      importFileInp.onchange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const importedRules = Array.isArray(parsed) ? parsed : (parsed.customRules || []);
          const cfg = loadCorrelationRulesConfig();
          const existingById = new Map((cfg.customRules || []).map(r => [r.id, r]));
          for (const r of importedRules) {
            if (r && r.name && r.varName) {
              const id = r.id || `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              existingById.set(id, { ...r, id, isCustom: true, enabled: r.enabled !== false });
            }
          }
          cfg.customRules = Array.from(existingById.values());
          await this.syncCorrelationRulesConfig(cfg);
          this.showNotification(`${importedRules.length} eigene Regel(n) erfolgreich importiert.`);
          this.render();
        } catch (err) {
          this.showNotification(`Import fehlgeschlagen: ${err.message}`, 'error');
        }
      };
    }
  }

  async syncCorrelationRulesConfig(cfg) {
    saveCorrelationRulesConfig(cfg);
    this.correlationRulesList = getAllCorrelationRules();
    await this.persistSettings({
      correlationRulesConfig: cfg,
      correlationRulesSettings: cfg
    });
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
