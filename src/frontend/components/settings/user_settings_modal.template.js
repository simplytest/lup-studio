/**
 * Pure HTML Template für das UserSettingsModal.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderUserSettingsTemplate({ activeTab, currentUser, showHarGuide, autoSave, followInTree = true, defaultEngine, defaultVus, isDark }) {
  return `
    <div class="panel max-w-xl w-full shadow-2xl flex flex-col max-h-[85vh] overflow-hidden text-xs select-none">
      <!-- HEADER -->
      <div class="panel-header shrink-0">
        <div class="flex items-center space-x-2">
          <i data-lucide="settings" class="w-4 h-4 tone-primary-fg"></i>
          <span class="modal-title font-bold tone-neutral-fg-strong">Persönliche Einstellungen</span>
        </div>
        <button id="btn-close-settings-modal" class="btn btn-icon" title="Schließen">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <!-- TABS LEISTE -->
      <div class="h-9 px-3 bg-[#16161b] border-b border-[#27272a] flex items-center space-x-1 shrink-0 overflow-x-auto no-scrollbar">
        <button class="tab ${activeTab === 'general' ? 'is-active' : ''}" data-tab="general">
          <i data-lucide="user" class="w-3.5 h-3.5"></i>
          <span>Allgemein & Profil</span>
        </button>
        <button class="tab ${activeTab === 'appearance' ? 'is-active' : ''}" data-tab="appearance">
          <i data-lucide="palette" class="w-3.5 h-3.5"></i>
          <span>Design & Oberfläche</span>
        </button>
        <button class="tab ${activeTab === 'recording' ? 'is-active' : ''}" data-tab="recording">
          <i data-lucide="video" class="w-3.5 h-3.5"></i>
          <span>HAR & Aufzeichnung</span>
        </button>
        <button class="tab ${activeTab === 'engine' ? 'is-active' : ''}" data-tab="engine">
          <i data-lucide="cpu" class="w-3.5 h-3.5"></i>
          <span>Lasttest-Engine</span>
        </button>
      </div>

      <!-- BODY -->
      <div class="panel-body flex-1 overflow-y-auto p-4 space-y-4">
        <div id="settings-save-success" class="hidden p-2 rounded tone-success-bg border tone-success-bd tone-success-fg text-[11px] flex items-center gap-2">
          <i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i>
          <span>Einstellungen erfolgreich in Datenbank gespeichert.</span>
        </div>

        ${renderSettingsTabBody(activeTab, { currentUser, showHarGuide, autoSave, followInTree, defaultEngine, defaultVus, isDark })}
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
}

function renderSettingsTabBody(tab, { currentUser, showHarGuide, autoSave, followInTree = true, defaultEngine, defaultVus, isDark }) {
  if (tab === 'general') {
    return `
      <div class="space-y-3.5">
        <div>
          <label class="tone-neutral-fg-strong block mb-1 font-medium">Benutzername:</label>
          <input type="text" id="setting-user-name" value="${escapeHtml(currentUser?.name || '')}" class="field" disabled title="Über Profil-Verwaltung änderbar">
        </div>

        <div>
          <label class="tone-neutral-fg-strong block mb-1 font-medium">E-Mail-Adresse:</label>
          <input type="email" id="setting-user-email" value="${escapeHtml(currentUser?.email || '')}" class="field" disabled>
        </div>

        <div>
          <label class="tone-neutral-fg-strong block mb-1 font-medium">Lokaler Workspace-Basispfad:</label>
          <input type="text" id="setting-workspace-path" value="${escapeHtml(currentUser?.local_workspace_path || '~/.luprunner/workspaces')}" class="field font-mono text-[11px]">
          <span class="text-[10px] tone-neutral-fg mt-0.5 block">Standardverzeichnis auf Ihrer Festplatte für neue Git-Repositories.</span>
        </div>

        <div class="panel p-3 space-y-2">
          <label class="flex items-start space-x-2.5 cursor-pointer">
            <input type="checkbox" id="setting-follow-in-tree" ${followInTree !== false ? 'checked' : ''} class="mt-0.5 rounded tone-neutral-bd tone-primary-fg focus:ring-0">
            <div>
              <span class="font-medium block">Follow in Tree – Aktive Datei im Projektbaum automatisch markieren</span>
              <span class="text-[10px] tone-neutral-fg block mt-0.5">Klappt Ordner automatisch auf und hebt die aktive Datei im Explorer hervor, sobald Sie einen Tab oder ein Skript auswählen.</span>
            </div>
          </label>
        </div>
      </div>
    `;
  }

  if (tab === 'appearance') {
    return `
      <div class="space-y-4">
        <div>
          <label class="tone-neutral-fg-strong block mb-1.5 font-medium">Farbschema & Benutzeroberfläche:</label>
          <div class="grid grid-cols-2 gap-3">
            <label class="panel p-3 cursor-pointer flex items-center space-x-3 border ${isDark ? 'tone-primary-bd tone-primary-bg' : 'border-[#27272a]'} hover-tone-primary-bd transition">
              <input type="radio" name="setting-theme-choice" value="dark" ${isDark ? 'checked' : ''} class="tone-primary-fg focus:ring-0">
              <div class="flex items-center space-x-2">
                <i data-lucide="moon" class="w-4 h-4 tone-primary-fg"></i>
                <div>
                  <div class="font-medium">Dunkel (Dark Mode)</div>
                  <div class="text-[10px] tone-neutral-fg">Optimiert für lichtarme Umgebungen</div>
                </div>
              </div>
            </label>

            <label class="panel p-3 cursor-pointer flex items-center space-x-3 border ${!isDark ? 'tone-primary-bd tone-primary-bg' : 'border-[#27272a]'} hover-tone-primary-bd transition">
              <input type="radio" name="setting-theme-choice" value="light" ${!isDark ? 'checked' : ''} class="tone-primary-fg focus:ring-0">
              <div class="flex items-center space-x-2">
                <i data-lucide="sun" class="w-4 h-4 tone-warning-fg"></i>
                <div>
                  <div class="font-medium">Hell (Light Mode)</div>
                  <div class="text-[10px] tone-neutral-fg">Hoher Kontrast & Helligkeit</div>
                </div>
              </div>
            </label>
          </div>
        </div>

        <div class="panel p-3 space-y-2">
          <label class="flex items-start space-x-2.5 cursor-pointer">
            <input type="checkbox" id="setting-follow-in-tree" ${followInTree !== false ? 'checked' : ''} class="mt-0.5 rounded tone-neutral-bd tone-primary-fg focus:ring-0">
            <div>
              <span class="font-medium block">Follow in Tree – Aktive Datei im Projektbaum automatisch markieren</span>
              <span class="text-[10px] tone-neutral-fg block mt-0.5">Hebt beim Wechsel eines Editor-Tabs die zugehörige Datei im linken Baum hervor.</span>
            </div>
          </label>
        </div>
      </div>
    `;
  }

  if (tab === 'recording') {
    return `
      <div class="space-y-3.5">
        <div class="panel p-3 space-y-2">
          <label class="flex items-start space-x-2.5 cursor-pointer">
            <input type="checkbox" id="setting-show-har-guide" ${showHarGuide ? 'checked' : ''} class="mt-0.5 rounded tone-neutral-bd tone-primary-fg focus:ring-0">
            <div>
              <span class="font-medium block">HAR-Leitfaden im Aufzeichnungs-Fenster anzeigen</span>
              <span class="text-[10px] tone-neutral-fg block mt-0.5">Zeigt im Dialogfenster "Browser-Aufzeichnung" die Schritt-für-Schritt-Anleitung zur Netzwerkaufzeichnung an.</span>
            </div>
          </label>
        </div>

        <div class="panel p-3 space-y-2">
          <label class="flex items-start space-x-2.5 cursor-pointer">
            <input type="checkbox" id="setting-auto-save" ${autoSave ? 'checked' : ''} class="mt-0.5 rounded tone-neutral-bd tone-primary-fg focus:ring-0">
            <div>
              <span class="font-medium block">Automatisch speichern vor 1-VU Probelauf</span>
              <span class="text-[10px] tone-neutral-fg block mt-0.5">Speichert offene Skriptänderungen automatisch auf der Festplatte, bevor ein k6-Testlauf startet.</span>
            </div>
          </label>
        </div>
      </div>
    `;
  }

  // Engine Tab
  return `
    <div class="space-y-3.5">
      <div>
        <label class="tone-neutral-fg-strong block mb-1 font-medium">Bevorzugte Lasttest-Engine für neue Projekte:</label>
        <select id="setting-default-engine" class="field cursor-pointer">
          <option value="k6" ${defaultEngine === 'k6' ? 'selected' : ''}>Grafana k6 (Modernes JavaScript, 50k VUs)</option>
          <option value="jmeter" ${defaultEngine === 'jmeter' ? 'selected' : ''}>Apache JMeter (Legacy XML / .jmx)</option>
        </select>
      </div>

      <div>
        <label class="tone-neutral-fg-strong block mb-1 font-medium">Standard Virtual Users (VUs) für 1-VU Probeläufe:</label>
        <input type="number" id="setting-default-vus" value="${defaultVus}" min="1" max="100" class="field w-32">
      </div>
    </div>
  `;
}
