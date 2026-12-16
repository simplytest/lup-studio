/**
 * settings_shell_mixin.js
 * Shell layout, navigation, splitter, and system-category event bindings for SettingsView.
 * Pure controller mixin without inline HTML (AGENTS.md §1).
 */

import {
  renderSettingsSidebarTemplate,
  renderSettingsMainTemplate,
  renderSettingsInspectorTemplate,
  renderSettingsLayoutTemplate
} from './settings_view.template.js';

const CATEGORY_EVENT_BINDERS = {
  users: 'attachUsersEvents',
  profile: 'attachProfileEvents',
  sessions: 'attachSessionsEvents',
  appearance: 'attachAppearanceEvents',
  engines: 'attachEnginesEvents',
  recording: 'attachRecordingEvents',
  infrastructure: 'attachInfraEvents',
  llm: 'attachLlmEvents',
  har_filters: 'attachHarFilterEvents',
  correlation_rules: 'attachCorrelationRulesEvents'
};

/**
 * Re-initializes Lucide icons when available on window.
 */
function refreshLucideIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

/**
 * Merges a shallow patch into the cached localStorage settings object.
 */
function patchLocalSettings(patch) {
  try {
    const raw = localStorage.getItem('luprunner_settings');
    const current = raw ? JSON.parse(raw) : {};
    localStorage.setItem('luprunner_settings', JSON.stringify({ ...current, ...patch }));
  } catch (e) {
    // Ignore malformed or unavailable localStorage entries.
  }
}

export const settingsShellMixin = {
  /**
   * Renders both the settings navigation sidebar and main workspace.
   */
  render() {
    this.renderSidebar();
    this.renderMain();
  },

  /**
   * Renders the left category navigation tree and wires its interactions.
   */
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
    refreshLucideIcons();
  },

  /**
   * Attaches category group collapse, navigation selection, and refresh handlers.
   */
  attachSidebarEvents() {
    if (!this.sidebarContainer) return;

    this.sidebarContainer.querySelectorAll('.tree-group-toggle').forEach(el => {
      el.onclick = () => {
        const grp = el.getAttribute('data-group');
        this.collapsedCategories[grp] = !this.collapsedCategories[grp];
        this.renderSidebar();
      };
    });

    this.sidebarContainer.querySelectorAll('.settings-nav-item').forEach(btn => {
      btn.onclick = () => {
        const cat = btn.getAttribute('data-category');
        if (!cat) return;
        this.activeCategory = cat;
        this.isCreatingUser = false;
        this.editingUser = null;
        this.notification = null;
        this.render();
      };
    });

    const refBtn = this.sidebarContainer.querySelector('#btn-settings-refresh-sidebar');
    if (refBtn) {
      refBtn.onclick = () => this.loadData();
    }
  },

  /**
   * Renders the central settings editor and optional right inspector panel.
   */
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
    refreshLucideIcons();
  },

  /**
   * Wires interactive drag resizing for the right-hand settings inspector panel.
   */
  setupInspectorSplitter() {
    const splitter = this.mainContainer.querySelector('#settings-inspector-splitter');
    const panel = this.mainContainer.querySelector('#settings-inspector-panel');
    if (!splitter || !panel) return;

    let isDragging = false;
    let startX = 0;
    let startWidth = 0;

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

    const onMouseDown = (e) => {
      isDragging = true;
      startX = e.clientX;
      startWidth = panel.getBoundingClientRect().width;
      document.body.classList.add('select-none');
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    };

    splitter.addEventListener('mousedown', onMouseDown);
  },

  /**
   * Attaches shared workspace chrome events and delegates to the active category binder.
   */
  attachMainEvents() {
    if (!this.mainContainer) return;

    const togInsp = this.mainContainer.querySelector('#btn-toggle-settings-inspector');
    if (togInsp) {
      togInsp.onclick = () => {
        this.isInspectorOpen = !this.isInspectorOpen;
        this.renderMain();
      };
    }

    const disNotice = this.mainContainer.querySelector('#btn-dismiss-settings-notice');
    if (disNotice) {
      disNotice.onclick = () => this.clearNotification();
    }

    const inspRef = this.mainContainer.querySelector('#btn-inspector-action-refresh');
    if (inspRef) {
      inspRef.onclick = () => this.loadData();
    }

    const binderName = CATEGORY_EVENT_BINDERS[this.activeCategory];
    if (binderName && typeof this[binderName] === 'function') {
      this[binderName]();
    }
  },

  /**
   * Binds theme switching and explorer follow-in-tree preference controls.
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
        document.documentElement.classList.toggle('dark', theme === 'dark');
        document.documentElement.classList.toggle('light', theme !== 'dark');
        localStorage.setItem('luprunner_theme', theme);
      }
      this.showNotification(`Theme erfolgreich auf '${theme === 'dark' ? 'Dunkel' : 'Hell'}' gewechselt.`);
      this.render();
    };

    if (darkBtn) darkBtn.onclick = () => setTheme('dark');
    if (darkCard) darkCard.onclick = () => setTheme('dark');
    if (lightBtn) lightBtn.onclick = () => setTheme('light');
    if (lightCard) lightCard.onclick = () => setTheme('light');

    const followCheck = this.mainContainer.querySelector('#check-follow-in-tree');
    if (!followCheck) return;

    followCheck.onchange = async () => {
      const enabled = !!followCheck.checked;
      this.followInTree = enabled;

      patchLocalSettings({ followInTree: enabled, follow_in_tree: enabled });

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
  },

  /**
   * Binds load-test engine defaults and resource-weighting save actions.
   */
  attachEnginesEvents() {
    const saveBtn = this.mainContainer.querySelector('#btn-save-engine-settings');
    if (!saveBtn) return;

    saveBtn.onclick = async () => {
      const readFloat = (sel, fallback) => parseFloat(this.mainContainer.querySelector(sel)?.value || fallback);
      const readInt = (sel, fallback) => parseInt(this.mainContainer.querySelector(sel)?.value || fallback, 10);

      const selEngine = this.mainContainer.querySelector('#select-engine-type')?.value;
      const vus = readInt('#input-engine-default-vus', '10');

      const rw = {
        k6_ram_per_vu_mb: readFloat('#input-rw-k6-ram', '3.0'),
        k6_base_ram_mb: readFloat('#input-rw-k6-base-ram', '64.0'),
        k6_cpu_per_vu: readFloat('#input-rw-k6-cpu', '0.001'),
        k6_base_cpu: readFloat('#input-rw-k6-base-cpu', '0.1'),
        jmeter_ram_per_vu_mb: readFloat('#input-rw-jmeter-ram', '25.0'),
        jmeter_base_ram_mb: readFloat('#input-rw-jmeter-base-ram', '512.0'),
        jmeter_cpu_per_vu: readFloat('#input-rw-jmeter-cpu', '0.005'),
        jmeter_base_cpu: readFloat('#input-rw-jmeter-base-cpu', '0.5'),
        tdm_pacing_seconds: readFloat('#input-rw-tdm-pacing', '5.0'),
        tdm_pacing_factor: readFloat('#input-rw-tdm-factor', '0.5'),
        default_agent_capacity_vus: readInt('#input-rw-default-capacity', '5000')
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
  },

  /**
   * Binds recording and Chromium browser selection/persistence events.
   */
  attachRecordingEvents() {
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

    const selBrowser = this.mainContainer.querySelector('#select-preferred-chromium-browser');
    if (selBrowser) {
      selBrowser.onchange = () => {
        this.recordingSettings.preferredBrowserId = selBrowser.value || 'auto';
        this.renderMain();
      };
    }

    const saveBtn = this.mainContainer.querySelector('#btn-save-recording-settings');
    if (!saveBtn) return;

    saveBtn.onclick = async () => {
      const showGuide = this.mainContainer.querySelector('#check-show-har-guide')?.checked ?? true;
      const autoSave = this.mainContainer.querySelector('#check-auto-save')?.checked ?? true;
      const port = parseInt(this.mainContainer.querySelector('#input-cdp-port')?.value || '8888', 10);
      const preferredBrowserId =
        this.mainContainer.querySelector('#select-preferred-chromium-browser')?.value ||
        this.recordingSettings.preferredBrowserId ||
        'auto';

      this.recordingSettings.showHarGuide = showGuide;
      this.recordingSettings.autoSave = autoSave;
      this.recordingSettings.cdpPort = port;
      this.recordingSettings.preferredBrowserId = preferredBrowserId;

      patchLocalSettings({ preferredBrowserId });

      await this.persistSettings({
        showHarGuide: showGuide,
        autoSave: autoSave,
        cdpPort: port,
        preferredBrowserId: preferredBrowserId
      });

      this.showNotification('Aufzeichnungs- & Chromium-Browser-Einstellungen erfolgreich gespeichert.');
    };
  },

  /**
   * Binds manual refresh for the live infrastructure status view.
   */
  attachInfraEvents() {
    const refBtn = this.mainContainer.querySelector('#btn-refresh-infra-status');
    if (!refBtn) return;

    refBtn.onclick = async () => {
      await this.loadInfraStatus();
      this.showNotification('Infrastruktur-Status wurde aktualisiert.');
      this.renderMain();
    };
  }
};
