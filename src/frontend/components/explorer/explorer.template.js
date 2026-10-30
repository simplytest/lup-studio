/**
 * explorer.template.js
 * Reines HTML-Template für die Explorer-Seitenleiste (Projekt-Header, Toolbar,
 * Auswahl-Leiste, Datei- & Ordnerbaum und Eigenschaften-Panel).
 * Strikte Clean-Code-Trennung: Reine Renderfunktion ohne DOM-Zugriffe,
 * Event-Listener oder Business-Logik.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Rendert das Grundgerüst der Explorer-Seitenleiste.
 * @param {object} options
 * @param {number} options.width Breite der Seitenleiste in Pixel
 * @param {boolean} options.hasProjects Ob Projekte vorhanden sind (steuert Toolbar & Selektor)
 * @param {boolean} options.isK6 Aktives Projekt nutzt die k6-Engine
 * @param {boolean} options.hasActiveFolder Ob ein Zielordner aktiv ist (steuert Dropdown-Text)
 * @param {Array} options.projects Liste der Projekte für den Projekt-Selektor
 * @param {string|null} options.activeProjectId ID des aktiven Projekts
 * @param {number} options.selectedCount Anzahl ausgewählter Skripte
 * @param {string} options.treeHtml Vorgerendertes HTML des Datei- & Ordnerbaums
 * @param {string} options.propertiesPanelHtml Vorgerendertes HTML des Eigenschaften-Panels
 * @returns {string} HTML-String
 */
export function renderExplorerTemplate({
  width = 260,
  hasProjects = false,
  isK6 = true,
  hasActiveFolder = false,
  followInTree = true,
  projects = [],
  activeProjectId = null,
  selectedCount = 0,
  treeHtml = '',
  propertiesPanelHtml = ''
} = {}) {
  return `
      <div id="explorer-panel-wrap" class="bg-[#1a1a20] border-r border-[#27272a] flex flex-col h-full select-none shrink-0 text-xs relative" style="width: ${width}px;">
        <!-- VERTICAL SPLITTER (DRAG HANDLE ZUM VERGRÖSSERN / VERKLEINERN) -->
        <div id="sidebar-splitter" class="absolute top-0 -right-1 w-2 h-full cursor-ew-resize z-30" title="Klicken und ziehen, um die Seitenleiste zu vergrößern / verkleinern"></div>

        <!-- Hidden File Inputs für Import -->
        <input type="file" id="input-import-script-file" class="hidden">
        <input type="file" id="input-import-har-file" accept=".har" class="hidden">

        <!-- PROJEKT HEADER & TOOLBAR -->
        <div id="explorer-header" class="p-2.5 border-b border-[var(--border-color)] space-y-2 bg-[var(--explorer-header-bg)] min-w-0">
          <div class="flex items-center justify-between text-[var(--text-main)] min-w-0">
            <span class="font-bold uppercase tracking-wider text-[10px] text-[var(--text-muted)] truncate shrink min-w-0">Projekt</span>

            <!-- TOOLBAR ICONS (Kompakt & Responsiv) -->
            <div class="flex items-center space-x-1 relative shrink-0">
              <!-- 1. NEUES PROJEKT -->
              <button id="btn-create-project" class="btn btn-icon tone-success-fg" title="Neues Projekt anlegen (k6 oder JMeter)">
                <i data-lucide="folder-plus" class="w-3.5 h-3.5"></i>
              </button>

              ${hasProjects ? `
                <!-- 2. HINZUFÜGEN DROPDOWN TRIGGER -->
                <button id="btn-add-object-trigger" class="btn btn-icon tone-primary-fg hover-tone-primary-fg" title="Objekt hinzufügen (Skript, Ordner, Record, HAR, Import)">
                  <i data-lucide="file-plus" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 3. SPEICHERN -->
                <button id="btn-save-project" class="btn btn-icon hover-tone-primary-fg" title="Aktives Skript speichern (Cmd+S)">
                  <i data-lucide="save" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 4. MIT FESTPLATTE SYNCHRONISIEREN -->
                <button id="btn-sync-project" class="btn btn-icon hover-tone-success-fg" title="Dateien & Ordner mit Festplatte synchronisieren">
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 4b. FOLLOW IN TREE SCHNELLSCHALTER -->
                <button id="btn-toggle-follow-in-tree" class="btn btn-icon ${followInTree ? 'tone-primary-fg tone-primary-bg' : 'tone-neutral-fg hover:text-white'}" title="Follow in Tree (${followInTree ? 'Aktiv – Klick zum Deaktivieren' : 'Inaktiv – Klick zum Aktivieren'}): Aktive Datei automatisch im Projektbaum markieren">
                  <i data-lucide="locate-fixed" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 5. WEITERE PROJEKT-AKTIONEN DROPDOWN TRIGGER -->
                <button id="btn-project-more-trigger" class="btn btn-icon tone-neutral-fg hover:text-white" title="Weitere Projekt-Aktionen...">
                  <i data-lucide="more-vertical" class="w-3.5 h-3.5"></i>
                </button>

                <!-- DROPDOWN MENÜ FÜR HINZUFÜGEN -->
                <div id="dropdown-add-object" class="hidden absolute right-6 top-7 w-60 panel py-1.5 z-40 text-xs shadow-2xl animate-in fade-in duration-100">
                  <button id="opt-add-script" class="dropdown-item">
                    <i data-lucide="file-plus" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
                    <span>Neues Skript</span>
                  </button>
                  <button id="opt-import-script" class="dropdown-item">
                    <i data-lucide="upload" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
                    <span>${isK6 ? 'k6 .js Datei importieren' : 'JMeter .jmx Datei importieren'}</span>
                  </button>
                  <button id="opt-import-har" class="dropdown-item">
                    <i data-lucide="file-up" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
                    <span>Aus HAR-Datei importieren (${isK6 ? 'k6' : 'JMeter'})</span>
                  </button>
                  <button id="opt-record" class="dropdown-item">
                    <i data-lucide="video" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
                    <span>Browser-Aufzeichnung (Record)</span>
                  </button>
                  <button id="opt-recording-wizard" class="dropdown-item">
                    <i data-lucide="wand-2" class="w-3.5 h-3.5 tone-accent-fg shrink-0"></i>
                    <span>Recording → Flow Wizard (6 Stufen)</span>
                  </button>
                  <div class="dropdown-separator border-t tone-neutral-bd my-1 mx-1"></div>
                  <button id="opt-add-folder" class="dropdown-item">
                    <i data-lucide="folder-plus" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
                    <span>${hasActiveFolder ? 'Neuer Unterordner...' : 'Neuer Ordner...'}</span>
                  </button>
                </div>

                <!-- DROPDOWN MENÜ FÜR WEITERE PROJEKT-AKTIONEN -->
                <div id="dropdown-project-more" class="hidden absolute right-0 top-7 w-64 panel py-1.5 z-40 text-xs shadow-2xl animate-in fade-in duration-100">
                  <button id="btn-save-as-project" class="dropdown-item">
                    <i data-lucide="copy" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
                    <span>Speichern unter... (Cmd+Shift+S)</span>
                  </button>
                  <button id="btn-edit-project" class="dropdown-item">
                    <i data-lucide="edit-3" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
                    <span>Projekt konfigurieren / umbenennen</span>
                  </button>
                  <button id="btn-release-project" class="dropdown-item">
                    <i data-lucide="folder-up" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
                    <span>In DB freigeben (Release-Snapshot)</span>
                  </button>
                  <div class="dropdown-separator border-t border-[var(--border-color)] my-1 mx-1"></div>
                  <button id="btn-delete-project" class="dropdown-item tone-danger-fg hover-tone-danger-fg">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5 tone-danger-fg shrink-0"></i>
                    <span>Projekt löschen</span>
                  </button>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- PROJEKT SELECTOR DROPDOWN -->
          <div class="relative">
            ${hasProjects ? `
              <select id="select-active-project" class="field cursor-pointer">
                ${projects.map(p => `
                  <option value="${escapeHtml(p.id)}" ${activeProjectId && activeProjectId === p.id ? 'selected' : ''}>
                    ${escapeHtml(p.config_json?.icon || (p.engine_type === 'k6' ? '⚡' : '☕'))} ${escapeHtml(p.name)} (${escapeHtml(p.engine_type)})
                  </option>
                `).join('')}
              </select>
            ` : `
              <div class="text-[11px] tone-neutral-fg text-center py-1">Keine Projekte vorhanden</div>
            `}
          </div>
        </div>

        ${selectedCount > 0 ? `
          <div class="px-2.5 py-1.5 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between text-xs">
            <span class="font-mono text-[var(--text-main)] font-medium">${selectedCount} gewählt</span>
            <div class="flex items-center space-x-1.5">
              <button id="btn-bulk-delete" class="btn btn-xs btn-danger flex items-center space-x-1 py-0.5 px-2 text-[11px]" title="Ausgewählte Skripte löschen">
                <i data-lucide="trash-2" class="w-3 h-3"></i>
                <span>Löschen</span>
              </button>
              <button id="btn-clear-selection" class="btn btn-icon btn-xs tone-neutral-fg hover-tone-neutral-fg-strong" title="Auswahl aufheben">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            </div>
          </div>
        ` : ''}

        <!-- DATEI- & ORDNERBAUM -->
        <div id="explorer-tree-content" class="flex-1 overflow-y-auto p-1.5 space-y-0.5 min-h-0">
          ${treeHtml}
        </div>

        <!-- AUSKLAPPBARE EIGENSCHAFTEN (PROPERTIES) -->
        ${propertiesPanelHtml}
      </div>
    `;
}
