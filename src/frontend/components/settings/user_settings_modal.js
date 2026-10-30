import { themeService } from '../../services/theme_service.js';
import { renderUserSettingsTemplate } from './user_settings_modal.template.js';

/**
 * Modal für Persönliche Einstellungen des Benutzers.
 * Trennung nach Option A: Reiner Controller ohne Inline-HTML.
 * Speichert Einstellungen in PostgreSQL via /api/v1/user/settings.
 */
export class UserSettingsModal {
  constructor(currentUser, onSettingsSaved) {
    this.currentUser = currentUser;
    this.onSettingsSaved = onSettingsSaved;
    this.activeTab = 'general'; // 'general', 'appearance', 'recording', 'engine'
  }

  open(currentUser) {
    if (currentUser) this.currentUser = currentUser;
    this.close();

    const modal = document.createElement('div');
    modal.id = 'modal-user-settings';
    modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    
    document.body.appendChild(modal);
    this.render();
  }

  close() {
    const modal = document.getElementById('modal-user-settings');
    if (modal) modal.remove();
  }

  render() {
    const modal = document.getElementById('modal-user-settings');
    if (!modal) return;

    const showHarGuide = themeService.getSetting('show_har_guide', true);
    const autoSave = themeService.getSetting('auto_save_scripts', true);
    const followInTree = themeService.getSetting('followInTree', themeService.getSetting('follow_in_tree', true));
    const defaultEngine = themeService.getSetting('default_engine', 'k6');
    const defaultVus = themeService.getSetting('default_vus', 1);
    const isDark = themeService.getTheme() === 'dark';

    modal.innerHTML = renderUserSettingsTemplate({
      activeTab: this.activeTab,
      currentUser: this.currentUser,
      showHarGuide,
      autoSave,
      followInTree,
      defaultEngine,
      defaultVus,
      isDark
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  bindEvents() {
    const modal = document.getElementById('modal-user-settings');
    if (!modal) return;

    modal.querySelector('#btn-close-settings-modal').onclick = () => this.close();
    modal.querySelector('#btn-cancel-settings').onclick = () => this.close();

    // Tab Wechsel
    modal.querySelectorAll('.tab[data-tab]').forEach(tabBtn => {
      tabBtn.onclick = () => {
        this.activeTab = tabBtn.getAttribute('data-tab');
        this.render();
      };
    });

    // Theme Radio Change
    modal.querySelectorAll('input[name="setting-theme-choice"]').forEach(radio => {
      radio.onchange = () => {
        themeService.applyTheme(radio.value, true);
        this.render();
      };
    });

    // Speichern
    modal.querySelector('#btn-save-settings').onclick = async () => {
      await this.save();
    };
  }

  async save() {
    const modal = document.getElementById('modal-user-settings');
    if (!modal) return;

    // Werte auslesen sofern im aktuellen Tab vorhanden
    const chkGuide = modal.querySelector('#setting-show-har-guide');
    if (chkGuide) {
      await themeService.updateSetting('show_har_guide', chkGuide.checked);
    }

    const chkFollowTree = modal.querySelector('#setting-follow-in-tree');
    if (chkFollowTree) {
      const enabled = !!chkFollowTree.checked;
      await themeService.saveSettings({ followInTree: enabled, follow_in_tree: enabled });
      try {
        const raw = localStorage.getItem('luprunner_settings');
        const cur = raw ? JSON.parse(raw) : {};
        cur.followInTree = enabled;
        cur.follow_in_tree = enabled;
        localStorage.setItem('luprunner_settings', JSON.stringify(cur));
      } catch (e) {}
      if (enabled && window.app?.explorer && window.app?.activeScript) {
        window.app.explorer.revealScriptInTree(window.app.activeScript);
      }
    }

    const chkAutoSave = modal.querySelector('#setting-auto-save');
    if (chkAutoSave) {
      await themeService.updateSetting('auto_save_scripts', chkAutoSave.checked);
    }

    const selEngine = modal.querySelector('#setting-default-engine');
    if (selEngine) {
      await themeService.updateSetting('default_engine', selEngine.value);
    }

    const inpVus = modal.querySelector('#setting-default-vus');
    if (inpVus) {
      await themeService.updateSetting('default_vus', parseInt(inpVus.value, 10) || 1);
    }

    const successBox = modal.querySelector('#settings-save-success');
    if (successBox) {
      successBox.classList.remove('hidden');
      setTimeout(() => {
        if (successBox) successBox.classList.add('hidden');
      }, 3000);
    }

    if (this.onSettingsSaved) {
      this.onSettingsSaved();
    }
  }
}

