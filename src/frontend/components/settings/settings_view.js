/**
 * settings_view.js
 * Core controller and data loader for the Settings & User Management view.
 * Strict clean-code separation: pure controller without inline HTML (AGENTS.md §1).
 * Implements the unified 4-region architecture (Tree left, Editor center, Inspector right, Output bottom).
 */

import {
  getAllCorrelationRules,
  loadCorrelationRulesConfig,
  saveCorrelationRulesConfig
} from '@shared/flow/correlate/correlation_rules_catalog.js';
import { fetchRecordingBrowsers } from '../../services/recording_browser_client.js';
import { settingsShellMixin } from './settings_shell_mixin.js';
import { settingsAccountMixin } from './settings_account_mixin.js';
import {
  settingsLlmHarMixin,
  createDefaultHarFilterSettings
} from './settings_llm_har_mixin.js';
import {
  settingsCorrelationRulesMixin,
  buildRuleFormState
} from './settings_correlation_rules_mixin.js';

/** Builds request headers with optional JSON content type and bearer auth token. */
function buildAuthHeaders(includeJson = false) {
  const token = localStorage.getItem('luprunner_token');
  return {
    ...(includeJson ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { 'Authorization': `Bearer ${token}` } : {})
  };
}

/** Checks whether a correlation rules config carries any custom or override entries. */
function hasCorrelationOverrides(cfg) {
  return (
    (cfg?.customRules?.length > 0) ||
    (cfg?.deletedRuleIds?.length > 0) ||
    (cfg?.disabledRuleIds?.length > 0)
  );
}

export class SettingsView {
  constructor(options = {}) {
    this.mainContainer = null;
    this.sidebarContainer = null;
    this.currentUser = options.currentUser || null;
    this.onUserUpdated = options.onUserUpdated || null;
    this.themeService = options.themeService || null;

    // View & navigation state
    this.activeCategory = 'users'; // 'users' | 'profile' | 'sessions' | 'appearance' | 'engines' | 'recording' | 'infrastructure' | 'llm' | 'har_filters' | 'correlation_rules'
    this.collapsedCategories = { security: false, system: false, infra: false, ai: false };

    // User management state
    this.users = [];
    this.sessions = [];
    this.searchQuery = '';
    this.isCreatingUser = false;
    this.editingUser = null;
    this.userFormData = { name: '', email: '', password: '', local_workspace_path: '' };

    // Profile & password state
    this.profileFormData = { name: '', email: '', local_workspace_path: '' };

    // Engine & recording settings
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

    // Multi-provider AI & LLM settings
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
    this.llmModels = {}; // provider -> string[] (cached model list per provider)

    // HAR auto-filter & cleaning settings
    this.harFilterSettings = createDefaultHarFilterSettings();

    // System infrastructure live status
    this.infraStatus = null;

    // Explorer navigation preference (Follow in Tree)
    this.followInTree = true;

    // Correlation rules catalog (LoadRunner Enterprise & custom rules)
    this.correlationRulesList = getAllCorrelationRules();
    this.correlationVendorFilter = 'all';
    this.correlationSearchQuery = '';
    this.isCreatingCustomRule = false;
    this.editingCustomRuleId = null;
    this.customRuleForm = buildRuleFormState();
    this.customRuleTestResult = null;

    // Inspector & layout state
    this.isInspectorOpen = true;
    this.inspectorWidth = 280;
    this.notification = null; // { type: 'success' | 'error', text: '' }
    this.isLoading = false;
  }

  /** Mounts the settings view into the workspace main and sidebar containers. */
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

  /** Updates the active user context and synchronizes the profile form defaults. */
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

  /** Displays an inline status notification banner in the main workspace. */
  showNotification(text, type = 'success') {
    this.notification = { type, text };
    this.renderMain();
  }

  /** Clears the active status notification banner and re-renders the main workspace. */
  clearNotification() {
    this.notification = null;
    this.renderMain();
  }

  /** Loads all remote settings resources in parallel and refreshes the view. */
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
      console.warn('[SettingsView] Failed to load settings:', err);
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  /** Fetches the list of managed user accounts. */
  async loadUsers() {
    try {
      const res = await fetch('/api/v1/users', { headers: buildAuthHeaders(false) });
      if (res.ok) this.users = await res.json();
    } catch (e) {
      console.warn('[SettingsView] loadUsers failed:', e);
    }
  }

  /** Fetches all active user sessions. */
  async loadSessions() {
    try {
      const res = await fetch('/api/v1/users/all-sessions', { headers: buildAuthHeaders(false) });
      if (res.ok) this.sessions = await res.json();
    } catch (e) {
      console.warn('[SettingsView] loadSessions failed:', e);
    }
  }

  /** Fetches live backend infrastructure status metrics. */
  async loadInfraStatus() {
    try {
      const res = await fetch('/api/v1/system/infrastructure-status');
      if (res.ok) this.infraStatus = await res.json();
    } catch (e) {
      console.warn('[SettingsView] loadInfraStatus failed:', e);
    }
  }

  /** Discovers locally installed Chromium browsers available for CDP recording. */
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

  /** Loads persisted user settings from the API with a client localStorage fallback. */
  async loadUserSettings() {
    try {
      const res = await fetch('/api/v1/user/settings', { headers: buildAuthHeaders(false) });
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
          // Legacy fallback: migrate standalone Ollama settings into multi-provider config.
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
          if (hasCorrelationOverrides(serverCorrCfg) || !hasCorrelationOverrides(localCfg)) {
            saveCorrelationRulesConfig(serverCorrCfg);
          }
        }
      }

      // LocalStorage fallback for client-cached preferences.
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
      } catch (e) {
        // Ignore invalid localStorage payloads.
      }

      this.correlationRulesList = getAllCorrelationRules();
    } catch (e) {
      console.warn('[SettingsView] loadUserSettings failed:', e);
    }
  }

  /** Deep-merges incoming LLM provider settings into the current defaults. */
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

  /** Persists a partial settings payload to the backend user settings endpoint. */
  async persistSettings(newSettings) {
    try {
      await fetch('/api/v1/user/settings', {
        method: 'PUT',
        headers: buildAuthHeaders(true),
        body: JSON.stringify({ settings_json: newSettings })
      });
    } catch (e) {
      console.warn('[SettingsView] persistSettings failed:', e);
    }
  }
}

Object.assign(
  SettingsView.prototype,
  settingsShellMixin,
  settingsAccountMixin,
  settingsLlmHarMixin,
  settingsCorrelationRulesMixin
);
