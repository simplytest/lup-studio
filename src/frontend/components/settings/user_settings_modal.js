import { themeService } from '../../services/theme_service.js';

/**
 * Modal für Persönliche Einstellungen des Benutzers.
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
    const defaultEngine = themeService.getSetting('default_engine', 'k6');
    const defaultVus = themeService.getSetting('default_vus', 1);

    modal.innerHTML = `
      <div class="panel max-w-xl w-full shadow-2xl flex flex-col max-h-[85vh] overflow-hidden text-xs select-none">
        <!-- HEADER -->
        <div class="panel-header shrink-0">
          <div class="flex items-center space-x-2">
            <i data-lucide="settings" class="w-4 h-4 text-indigo-400"></i>
            <span class="modal-title font-bold text-slate-200">Persönliche Einstellungen</span>
          </div>
          <button id="btn-close-settings-modal" class="btn btn-icon" title="Schließen">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- TABS LEISTE -->
        <div class="h-9 px-3 bg-[#16161b] border-b border-[#27272a] flex items-center space-x-1 shrink-0 overflow-x-auto no-scrollbar">
          <button class="tab ${this.activeTab === 'general' ? 'is-active' : ''}" data-tab="general">
            <i data-lucide="user" class="w-3.5 h-3.5"></i>
            <span>Allgemein & Profil</span>
          </button>
          <button class="tab ${this.activeTab === 'appearance' ? 'is-active' : ''}" data-tab="appearance">
            <i data-lucide="palette" class="w-3.5 h-3.5"></i>
            <span>Design & Oberfläche</span>
          </button>
          <button class="tab ${this.activeTab === 'recording' ? 'is-active' : ''}" data-tab="recording">
            <i data-lucide="video" class="w-3.5 h-3.5"></i>
            <span>HAR & Aufzeichnung</span>
          </button>
          <button class="tab ${this.activeTab === 'engine' ? 'is-active' : ''}" data-tab="engine">
            <i data-lucide="cpu" class="w-3.5 h-3.5"></i>
            <span>Lasttest-Engine</span>
          </button>
        </div>

        <!-- BODY -->
        <div class="panel-body flex-1 overflow-y-auto p-4 space-y-4">
          <div id="settings-save-success" class="hidden p-2 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] flex items-center gap-2">
            <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
            <span>Einstellungen erfolgreich in Datenbank gespeichert.</span>
          </div>

          ${this.renderTabContent(showHarGuide, autoSave, defaultEngine, defaultVus)}
        </div>

        <!-- FOOTER -->
        <div class="panel-footer shrink-0">
          <button id="btn-cancel-settings" class="btn btn-secondary">
            Schließen
          </button>
          <button id="btn-save-settings" class="btn btn-primary">
            <i data-lucide="save" class="w-3.5 h-3.5"></i>
            <span>In Datenbank speichern</span>
          </button>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  renderTabContent(showHarGuide, autoSave, defaultEngine, defaultVus) {
    if (this.activeTab === 'general') {
      return `
        <div class="space-y-3.5">
          <div>
            <label class="text-slate-300 block mb-1 font-medium">Benutzername:</label>
            <input type="text" id="setting-user-name" value="${this.currentUser?.name || ''}" class="field" disabled title="Über Profil-Verwaltung änderbar">
          </div>

          <div>
            <label class="text-slate-300 block mb-1 font-medium">E-Mail-Adresse:</label>
            <input type="email" id="setting-user-email" value="${this.currentUser?.email || ''}" class="field" disabled>
          </div>

          <div>
            <label class="text-slate-300 block mb-1 font-medium">Lokaler Workspace-Basispfad:</label>
            <input type="text" id="setting-workspace-path" value="${this.currentUser?.local_workspace_path || '~/.luprunner/workspaces'}" class="field font-mono text-[11px]">
            <span class="text-[10px] text-slate-500 mt-0.5 block">Standardverzeichnis auf Ihrer Festplatte für neue Git-Repositories.</span>
          </div>
        </div>
      `;
    }

    if (this.activeTab === 'appearance') {
      const isDark = themeService.getTheme() === 'dark';
      return `
        <div class="space-y-4">
          <div>
            <label class="text-slate-300 block mb-1.5 font-medium">Farbschema & Benutzeroberfläche:</label>
            <div class="grid grid-cols-2 gap-3">
              <label class="panel p-3 cursor-pointer flex items-center space-x-3 border ${isDark ? 'border-indigo-500 bg-indigo-500/10' : 'border-[#27272a]'} hover:border-indigo-400/50 transition">
                <input type="radio" name="setting-theme-choice" value="dark" ${isDark ? 'checked' : ''} class="text-indigo-600 focus:ring-0">
                <div class="flex items-center space-x-2">
                  <i data-lucide="moon" class="w-4 h-4 text-indigo-400"></i>
                  <div>
                    <div class="font-medium">Dunkel (Dark Mode)</div>
                    <div class="text-[10px] text-slate-400">Optimiert für lichtarme Umgebungen</div>
                  </div>
                </div>
              </label>

              <label class="panel p-3 cursor-pointer flex items-center space-x-3 border ${!isDark ? 'border-indigo-500 bg-indigo-500/10' : 'border-[#27272a]'} hover:border-indigo-400/50 transition">
                <input type="radio" name="setting-theme-choice" value="light" ${!isDark ? 'checked' : ''} class="text-indigo-600 focus:ring-0">
                <div class="flex items-center space-x-2">
                  <i data-lucide="sun" class="w-4 h-4 text-amber-500"></i>
                  <div>
                    <div class="font-medium">Hell (Light Mode)</div>
                    <div class="text-[10px] text-slate-400">Hoher Kontrast & Helligkeit</div>
                  </div>
                </div>
              </label>
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeTab === 'recording') {
      return `
        <div class="space-y-3.5">
          <div class="panel p-3 space-y-2">
            <label class="flex items-start space-x-2.5 cursor-pointer">
              <input type="checkbox" id="setting-show-har-guide" ${showHarGuide ? 'checked' : ''} class="mt-0.5 rounded border-slate-700 text-indigo-600 focus:ring-0">
              <div>
                <span class="font-medium block">HAR-Leitfaden im Aufzeichnungs-Fenster anzeigen</span>
                <span class="text-[10px] text-slate-400 block mt-0.5">Zeigt im Dialogfenster "Browser-Aufzeichnung" die Schritt-für-Schritt-Anleitung zur Netzwerkaufzeichnung an.</span>
              </div>
            </label>
          </div>

          <div class="panel p-3 space-y-2">
            <label class="flex items-start space-x-2.5 cursor-pointer">
              <input type="checkbox" id="setting-auto-save" ${autoSave ? 'checked' : ''} class="mt-0.5 rounded border-slate-700 text-indigo-600 focus:ring-0">
              <div>
                <span class="font-medium block">Automatisch speichern vor 1-VU Probelauf</span>
                <span class="text-[10px] text-slate-400 block mt-0.5">Speichert offene Skriptänderungen automatisch auf der Festplatte, bevor ein k6-Testlauf startet.</span>
              </div>
            </label>
          </div>
        </div>
      `;
    }

    // Engine
    return `
      <div class="space-y-3.5">
        <div>
          <label class="text-slate-300 block mb-1 font-medium">Bevorzugte Lasttest-Engine für neue Projekte:</label>
          <select id="setting-default-engine" class="field cursor-pointer">
            <option value="k6" ${defaultEngine === 'k6' ? 'selected' : ''}>Grafana k6 (Modernes JavaScript, 50k VUs)</option>
            <option value="jmeter" ${defaultEngine === 'jmeter' ? 'selected' : ''}>Apache JMeter (Legacy XML / .jmx)</option>
          </select>
        </div>

        <div>
          <label class="text-slate-300 block mb-1 font-medium">Standard Virtual Users (VUs) für 1-VU Probeläufe:</label>
          <input type="number" id="setting-default-vus" value="${defaultVus}" min="1" max="100" class="field w-32">
        </div>
      </div>
    `;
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
