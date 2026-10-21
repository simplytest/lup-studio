/**
 * Explorer Komponente (Dateibaum, Ordner & Skripte)
 * Mit Toolbar (Neues Projekt, Plus-Dropdown, Speichern, Editieren, Löschen, Alle Begleitdateien umschalten)
 * und VS Code Kontextmenü an allen Baum-Knoten.
 * 
 * Highlights:
 * - Fester Standardordner 'Skripte' (Root), der weder umbenannt noch gelöscht werden kann
 * - Klare Einmal-Hervorhebung: Entweder 'Skripte' oder der gewählte Ordner ist aktiv
 * - Klick-Switch: Klick auf anderen Ordner wechselt Fokus, Klick auf aktiven Ordner springt zurück zu 'Skripte' (Root)
 * - Höchste Kontraste in beiden Layouts (Dark & Light Theme)
 * - Synchronisation mit Git-Workspace auf der Festplatte
 * - Volles Kontextmenü an Ordnern und Skripten
 * - Drag & Drop und Menü für Skriptverschiebung (Begleitdateien als Schatten)
 * - Ein-/Ausklappen von Begleitdateien zur Platzersparnis
 */

import { ProjectModal } from './project_modal.js';
import { NewItemModal } from './new_item_modal.js';
import { SaveAsModal } from './save_as_modal.js';
import { MetadataModal } from './metadata_modal.js';
import { RecorderModal as RecordModal } from '../recorder/recorder_modal.js';
import { ContextMenu } from './context_menu.js';
import { HarCatalogModal } from './har_catalog_modal.js';
import { renderPropertiesPanelTemplate } from './properties_panel.template.js';

export class Explorer {
  constructor(onScriptSelect, onSaveRequest, onProjectChange, onSaveAsRequest = null) {
    this.onScriptSelect = onScriptSelect;
    this.onSaveRequest = onSaveRequest;
    this.onSaveAsRequest = onSaveAsRequest;
    this.onProjectChange = onProjectChange;
    this.projects = [];
    this.activeProject = null;
    this.activeScriptId = null;
    this.activeCompanionFile = null;
    this.currentUser = null;
    this.selectedScriptIds = new Set();

    // Ordner- und Ansichtsstatus
    this.activeFolderId = null; // null = Standard-Root 'Skripte'
    this.targetImportFolderId = null;
    this.collapsedFolders = new Set(); // Eingeklappte Ordner ('root' oder folder.id)
    this.isPropertiesCollapsed = localStorage.getItem('luprunner_explorer_props_collapsed') === 'true';
    this.propertiesHeight = parseInt(localStorage.getItem('luprunner_explorer_props_height') || '220', 10);
    this.width = parseInt(localStorage.getItem('luprunner_sidebar_width') || '260', 10);

    this.projectModal = new ProjectModal(
      (newProj) => this.handleProjectCreated(newProj),
      (updatedProj) => this.handleProjectUpdated(updatedProj)
    );
    this.newItemModal = new NewItemModal(() => this.reloadProjects());
    this.saveAsModal = new SaveAsModal((newScript) => this.handleSaveAsCompleted(newScript));
    this.recordModal = new RecordModal((newScript) => this.handleScriptCreated(newScript));
    this.harCatalogModal = new HarCatalogModal(async () => {
      await this.loadProjects();
    });
    this.contextMenu = new ContextMenu();

    // Testrun Statuses pro Skript (grau / grün / rot)
    this.testrunStatuses = {};
    this.onShowScriptTestrun = null;

    window.addEventListener('luprunner:testrun_completed', (e) => {
      const detail = e.detail;
      if (detail && detail.script_name) {
        const failedReqs = detail.summary?.metrics?.failed_requests || 0;
        const checksFailed = detail.summary?.metrics?.checks?.failed || 0;
        const isFailed = (detail.exit_code !== 0) || (failedReqs > 0) || (checksFailed > 0);
        this.testrunStatuses[detail.script_name] = {
          status: isFailed ? 'failed' : 'ok',
          exit_code: detail.exit_code,
          failed_requests: failedReqs,
          checks_failed: checksFailed,
          total_calls: detail.summary?.total_calls || 0,
          timestamp: detail.summary?.timestamp || new Date().toISOString()
        };
        this.render();
      }
    });
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  async loadTestrunStatuses() {
    if (!this.activeProject) return;
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      const res = await fetch(`/api/v1/execution/statuses/${this.activeProject.id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        this.testrunStatuses = data.statuses || {};
      }
    } catch (e) {
      console.warn('Fehler beim Laden der Testrun-Status:', e);
    }
  }

  async loadProjects() {
    const token = localStorage.getItem('luprunner_token');
    if (!token) {
      this.projects = [];
      this.activeProject = null;
      this.testrunStatuses = {};
      this.render();
      return;
    }

    try {
      const res = await fetch('/api/v1/projects', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.projects = await res.json();
        if (this.projects.length > 0) {
          if (!this.activeProject || !this.projects.some(p => p.id === this.activeProject.id)) {
            this.activeProject = this.projects[0];
          } else {
            this.activeProject = this.projects.find(p => p.id === this.activeProject.id);
          }
          await this.loadTestrunStatuses();
          if (this.activeProject && this.activeProject.scripts) {
            const validIds = new Set(this.activeProject.scripts.map(s => s.id));
            for (const sid of this.selectedScriptIds) {
              if (!validIds.has(sid)) this.selectedScriptIds.delete(sid);
            }
          } else {
            this.selectedScriptIds.clear();
          }
        } else {
          this.activeProject = null;
          this.selectedScriptIds.clear();
          this.testrunStatuses = {};
        }
      }
    } catch (e) {
      console.error('Fehler beim Laden der Projekte:', e);
    }

    this.render();
    window.dispatchEvent(new CustomEvent('luprunner:scripts_updated', {
      detail: { project: this.activeProject }
    }));
  }

  escape(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    const hasProjects = this.projects && this.projects.length > 0;
    const isK6 = this.activeProject ? this.activeProject.engine_type === 'k6' : true;

    this.container.innerHTML = `
      <div id="explorer-panel-wrap" class="bg-[#1a1a20] border-r border-[#27272a] flex flex-col h-full select-none shrink-0 text-xs relative" style="width: ${this.width}px;">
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
              <button id="btn-create-project" class="btn btn-icon text-emerald-400" title="Neues Projekt anlegen (k6 oder JMeter)">
                <i data-lucide="folder-plus" class="w-3.5 h-3.5"></i>
              </button>

              ${hasProjects ? `
                <!-- 2. HINZUFÜGEN DROPDOWN TRIGGER -->
                <button id="btn-add-object-trigger" class="btn btn-icon text-indigo-400 hover:text-indigo-300" title="Objekt hinzufügen (Skript, Ordner, Record, HAR, Import)">
                  <i data-lucide="file-plus" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 3. SPEICHERN -->
                <button id="btn-save-project" class="btn btn-icon hover:text-indigo-400" title="Aktives Skript speichern (Cmd+S)">
                  <i data-lucide="save" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 4. MIT FESTPLATTE SYNCHRONISIEREN -->
                <button id="btn-sync-project" class="btn btn-icon hover:text-emerald-400" title="Dateien & Ordner mit Festplatte synchronisieren">
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 5. WEITERE PROJEKT-AKTIONEN DROPDOWN TRIGGER -->
                <button id="btn-project-more-trigger" class="btn btn-icon text-slate-400 hover:text-white" title="Weitere Projekt-Aktionen...">
                  <i data-lucide="more-vertical" class="w-3.5 h-3.5"></i>
                </button>

                <!-- DROPDOWN MENÜ FÜR HINZUFÜGEN -->
                <div id="dropdown-add-object" class="hidden absolute right-6 top-7 w-60 panel py-1.5 z-40 text-xs shadow-2xl animate-in fade-in duration-100">
                  <button id="opt-add-script" class="dropdown-item">
                    <i data-lucide="file-plus" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>Neues Skript</span>
                  </button>
                  <button id="opt-import-script" class="dropdown-item">
                    <i data-lucide="upload" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>${isK6 ? 'k6 .js Datei importieren' : 'JMeter .jmx Datei importieren'}</span>
                  </button>
                  <button id="opt-import-har" class="dropdown-item">
                    <i data-lucide="file-up" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>Aus HAR-Datei importieren (${isK6 ? 'k6' : 'JMeter'})</span>
                  </button>
                  <button id="opt-record" class="dropdown-item">
                    <i data-lucide="video" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>Browser-Aufzeichnung (Record)</span>
                  </button>
                  <div class="dropdown-separator border-t border-slate-700/30 my-1 mx-1"></div>
                  <button id="opt-add-folder" class="dropdown-item">
                    <i data-lucide="folder-plus" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
                    <span>${this.activeFolderId ? 'Neuer Unterordner...' : 'Neuer Ordner...'}</span>
                  </button>
                </div>

                <!-- DROPDOWN MENÜ FÜR WEITERE PROJEKT-AKTIONEN -->
                <div id="dropdown-project-more" class="hidden absolute right-0 top-7 w-64 panel py-1.5 z-40 text-xs shadow-2xl animate-in fade-in duration-100">
                  <button id="btn-save-as-project" class="dropdown-item">
                    <i data-lucide="copy" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>Speichern unter... (Cmd+Shift+S)</span>
                  </button>
                  <button id="btn-edit-project" class="dropdown-item">
                    <i data-lucide="edit-3" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
                    <span>Projekt konfigurieren / umbenennen</span>
                  </button>
                  <button id="btn-release-project" class="dropdown-item">
                    <i data-lucide="folder-up" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>In DB freigeben (Release-Snapshot)</span>
                  </button>
                  <div class="dropdown-separator border-t border-[var(--border-color)] my-1 mx-1"></div>
                  <button id="btn-delete-project" class="dropdown-item text-rose-400 hover:text-rose-300">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5 text-rose-400 shrink-0"></i>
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
                ${this.projects.map(p => `
                  <option value="${p.id}" ${this.activeProject && this.activeProject.id === p.id ? 'selected' : ''}>
                    ${p.config_json?.icon || (p.engine_type === 'k6' ? '⚡' : '☕')} ${p.name} (${p.engine_type})
                  </option>
                `).join('')}
              </select>
            ` : `
              <div class="text-[11px] text-slate-500 text-center py-1">Keine Projekte vorhanden</div>
            `}
          </div>
        </div>

        ${this.selectedScriptIds.size > 0 ? `
          <div class="px-2.5 py-1.5 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between text-xs">
            <span class="font-mono text-[var(--text-main)] font-medium">${this.selectedScriptIds.size} gewählt</span>
            <div class="flex items-center space-x-1.5">
              <button id="btn-bulk-delete" class="btn btn-xs btn-danger flex items-center space-x-1 py-0.5 px-2 text-[11px]" title="Ausgewählte Skripte löschen">
                <i data-lucide="trash-2" class="w-3 h-3"></i>
                <span>Löschen</span>
              </button>
              <button id="btn-clear-selection" class="btn btn-icon btn-xs text-slate-400 hover:text-slate-200" title="Auswahl aufheben">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            </div>
          </div>
        ` : ''}

        <!-- DATEI- & ORDNERBAUM -->
        <div id="explorer-tree-content" class="flex-1 overflow-y-auto p-1.5 space-y-0.5 min-h-0">
          ${this.renderTreeHtml()}
        </div>

        <!-- AUSKLAPPBARE EIGENSCHAFTEN (PROPERTIES) -->
        ${renderPropertiesPanelTemplate({
          isCollapsed: this.isPropertiesCollapsed,
          script: (this.activeProject?.scripts || []).find(s => s.id === this.activeScriptId) || null,
          project: this.activeProject,
          propertiesHeight: this.propertiesHeight
        })}
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();

    if (this.onProjectChange) {
      this.onProjectChange(this.activeProject);
    }
  }

  renderTreeHtml() {
    if (!this.activeProject) {
      return `
        <div class="h-48 flex flex-col items-center justify-center text-center p-4 text-slate-500">
          <i data-lucide="folder-open" class="w-8 h-8 text-slate-600 mb-2"></i>
          <span class="text-xs">Kein Projekt geöffnet</span>
          <button id="btn-empty-create-proj" class="btn btn-primary btn-sm mt-3">
            Neues Projekt anlegen
          </button>
        </div>
      `;
    }

    const { folders = [], scripts = [] } = this.activeProject;
    const rootScripts = scripts.filter(s => !s.folder_id);

    let html = '';

    // 1. REKURSIVER RENDERER FÜR BENUTZER-ORDNER & UNTERORDNER
    const renderFolderNode = (folder, depth = 0) => {
      const isSelected = this.activeFolderId === folder.id;
      const isCollapsed = this.collapsedFolders.has(folder.id);
      const childFolders = folders.filter(f => f.parent_id === folder.id);
      const folderScripts = scripts.filter(s => s.folder_id === folder.id);
      const isRecordings = (folder.name || '').toLowerCase() === 'recordings';

      let folderIcon = isSelected ? 'folder-open' : (isCollapsed ? 'folder' : 'folder-open');
      let folderIconClass = 'w-3.5 h-3.5 shrink-0';
      if (isRecordings) {
        folderIcon = isSelected ? 'disc-3' : (isCollapsed ? 'video' : 'disc');
        folderIconClass += ' text-rose-500 dark:text-rose-400';
      }

      return `
        <div class="space-y-0.5 folder-node" data-folder-id="${folder.id}">
          <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isSelected ? 'is-active' : ''}" 
               data-folder-id="${folder.id}" title="${isRecordings ? 'Aufnahmen-Verzeichnis (HAR-Dateien & DOM-Events)' : (isSelected ? 'Aktiver Zielordner (Klick wechselt zurück zu Skripte)' : 'Klicken, um Ordner auszuwählen')}">
            <div class="flex items-center space-x-1.5 truncate">
              <button class="btn btn-icon btn-toggle-folder p-0.5" data-folder-id="${folder.id}" title="${isCollapsed ? 'Aufklappen' : 'Zuklappen'}">
                <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
              </button>
              <i data-lucide="${folderIcon}" class="${folderIconClass}"></i>
              <span class="font-mono folder-name font-semibold">${folder.name}</span>
            </div>
            <div class="flex items-center space-x-1">
              ${isRecordings ? `
                <button class="btn btn-icon btn-record-in-folder opacity-0 group-hover:opacity-100 hover:text-rose-400 p-0.5" data-folder-id="${folder.id}" title="Aufnahme in '${folder.name}' starten">
                  <i data-lucide="video" class="w-3 h-3 text-rose-400"></i>
                </button>
                <button class="btn btn-icon btn-import-har-to-folder opacity-0 group-hover:opacity-100 hover:text-amber-400 p-0.5" data-folder-id="${folder.id}" title="HAR-Datei in '${folder.name}' importieren">
                  <i data-lucide="file-up" class="w-3 h-3 text-amber-400"></i>
                </button>
                <button class="btn btn-icon btn-open-har-catalog opacity-0 group-hover:opacity-100 hover:text-indigo-400 p-0.5" title="Server-Bibliothek: Vorhandene HAR-Aufnahmen durchsuchen & verknüpfen">
                  <i data-lucide="library" class="w-3 h-3 text-indigo-400"></i>
                </button>
              ` : `
                <button class="btn btn-icon btn-add-script-to-folder opacity-0 group-hover:opacity-100 hover:text-indigo-400 p-0.5" data-folder-id="${folder.id}" title="Neues Skript in '${folder.name}' erstellen">
                  <i data-lucide="plus" class="w-3 h-3"></i>
                </button>
              `}
              <span class="badge font-mono">${folderScripts.length}</span>
            </div>
          </div>
          ${!isCollapsed ? `
            <div class="pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
              ${childFolders.map(child => renderFolderNode(child, depth + 1)).join('')}
              ${folderScripts.map(script => this.renderScriptItem(script)).join('')}
            </div>
          ` : ''}
        </div>
      `;
    };

    // 2. ROOT-CONTAINER "Skripte" & "recordings" AUF GLEICHER TOP-LEVEL EBENE
    const folderIds = new Set(folders.map(f => f.id));
    const rootFolders = folders.filter(f => !f.parent_id || !folderIds.has(f.parent_id));

    // Recordings-Ordner herausfiltern, um ihn als eigenständigen Top-Level Ordner neben "Skripte" zu platzieren
    const recFolder = rootFolders.find(f => (f.name || '').toLowerCase() === 'recordings');
    const scriptRootFolders = rootFolders.filter(f => (f.name || '').toLowerCase() !== 'recordings');

    const isRootActive = (this.activeFolderId === null);
    const isRootCollapsed = this.collapsedFolders.has('root');

    const recFolderId = recFolder ? recFolder.id : null;
    const recScriptsCount = scripts.filter(s => s.folder_id === recFolderId).length;
    const skripteScriptsCount = scripts.length - recScriptsCount;

    // 1. "Skripte" Container (enthält normale Skripte und benutzerdefinierte Unterordner)
    html += `
      <div class="space-y-0.5 folder-node root-folder-node" data-folder-id="root">
        <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isRootActive ? 'is-active' : ''}"
             data-folder-id="root" title="${isRootActive ? 'Hauptverzeichnis (Skripte) aktiv' : 'Klicken, um Hauptverzeichnis auszuwählen'}">
          <div class="flex items-center space-x-1.5 truncate">
            <button class="btn btn-icon btn-toggle-folder p-0.5" data-folder-id="root" title="${isRootCollapsed ? 'Aufklappen' : 'Zuklappen'}">
              <i data-lucide="${isRootCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
            </button>
            <i data-lucide="${isRootActive ? 'folder-open' : (isRootCollapsed ? 'folder' : 'folder-open')}" class="w-3.5 h-3.5 shrink-0"></i>
            <span class="font-mono folder-name">Skripte</span>
          </div>
          <div class="flex items-center space-x-1">
            <button class="btn btn-icon btn-add-script-to-folder opacity-0 group-hover:opacity-100 hover:text-indigo-400 p-0.5" data-folder-id="root" title="Neues Skript in 'Skripte' erstellen">
              <i data-lucide="plus" class="w-3 h-3"></i>
            </button>
            <span class="badge font-mono" title="Skripte im Projekt: ${skripteScriptsCount}">${skripteScriptsCount}</span>
          </div>
        </div>
        ${!isRootCollapsed ? `
          <div class="pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
            ${scriptRootFolders.map(folder => renderFolderNode(folder)).join('')}
            ${rootScripts.map(script => this.renderScriptItem(script)).join('')}
          </div>
        ` : ''}
      </div>
    `;

    // 2. "recordings" Container (auf gleicher oberster Ebene neben "Skripte")
    if (recFolder) {
      html += renderFolderNode(recFolder);
    }

    return html;
  }

  renderScriptItem(script) {
    const isHar = (script.name || '').toLowerCase().endsWith('.har');
    const hasRecipe = !!(script.script_options_json?.har_recipe);
    const hasEvents = !!(script.raw_events_json || script.script_options_json?.raw_events_json);

    const rawCompanions = Array.isArray(script.companion_files) ? [...script.companion_files] : [];

    // Fallback: Wenn raw_har_content vorhanden ist, aber noch nicht in companion_files
    if (script.raw_har_content && !rawCompanions.some(c => c.name.endsWith('.har'))) {
      const baseName = script.name.includes('.') ? script.name.substring(0, script.name.lastIndexOf('.')) : script.name;
      rawCompanions.push({ name: `${baseName}.har`, type: 'har', source: 'db' });
    }

    // Deduplizieren nach name
    const uniqueMap = new Map();
    for (const c of rawCompanions) {
      if (!uniqueMap.has(c.name)) uniqueMap.set(c.name, c);
    }
    const allComps = Array.from(uniqueMap.values());

    // Präferenz: Begleitdatei mit passendem Dateinamen-Stamm bevorzugen
    const scriptStem = (script.name.includes('.') ? script.name.substring(0, script.name.lastIndexOf('.')) : script.name).toLowerCase();
    const stemMatches = allComps.filter(c => {
      const compStem = (c.name.includes('.') ? c.name.substring(0, c.name.lastIndexOf('.')) : c.name).toLowerCase();
      return compStem === scriptStem;
    });
    const companion = stemMatches.length > 0 ? stemMatches[0] : (allComps.length > 0 ? allComps[0] : null);
    const hasCompanion = !!companion || hasRecipe;

    const isScriptActive = this.activeScriptId === script.id && !this.activeCompanionFile;
    const isCompanionActive = (hasCompanion && companion) && this.activeScriptId === script.id && this.activeCompanionFile === companion.name;

    const runInfo = this.testrunStatuses ? this.testrunStatuses[script.name] : null;
    let dotClass = 'bg-slate-500/50 hover:bg-slate-400';
    let dotTitle = 'Noch kein Testlauf ausgeführt';

    if (runInfo) {
      if (runInfo.status === 'ok') {
        dotClass = 'bg-emerald-500 hover:scale-125 shadow-sm shadow-emerald-500/50';
        dotTitle = `Letzter Testlauf: Erfolgreich (Exit 0, ${runInfo.total_calls} Calls) - Klick öffnet HTTP-Protokoll`;
      } else {
        dotClass = 'bg-rose-500 hover:scale-125 shadow-sm shadow-rose-500/50';
        dotTitle = `Letzter Testlauf: Fehlerhaft (Exit ${runInfo.exit_code}, ${runInfo.failed_requests} Fehler) - Klick öffnet HTTP-Protokoll`;
      }
    }

    const isMultiSelected = this.selectedScriptIds.has(script.id);

    // Icon & Typ bestimmen
    const isJmx = (script.name || '').endsWith('.jmx');
    const isEventDriven = !isHar && !isJmx && (hasEvents || (script.name || '').endsWith('.events.js') || (script.name || '').includes('.events.') || script.script_options_json?.generation_mode === 'event_driven' || script.script_options_json?.har_recipe?.generation_mode === 'event_driven');
    const isBrowser = (script.name || '').endsWith('.browser.js');

    let scriptIcon = 'zap';
    let scriptIconClass = isScriptActive ? 'text-emerald-400 font-bold' : 'text-emerald-500/80';
    let scriptTypeTitle = 'k6 JavaScript Lasttest-Skript';

    if (isHar) {
      scriptIcon = 'radio';
      scriptIconClass = isScriptActive ? 'text-amber-500 dark:text-amber-300' : 'text-amber-600 dark:text-amber-400';
      scriptTypeTitle = 'HAR-Netzwerkaufzeichnung';
    } else if (isJmx) {
      scriptIcon = 'feather';
      scriptIconClass = isScriptActive ? 'text-amber-400 font-bold' : 'text-amber-500';
      scriptTypeTitle = 'Apache JMeter Testplan (.jmx)';
    } else if (isEventDriven) {
      scriptIcon = 'activity';
      scriptIconClass = isScriptActive ? 'text-purple-400 font-bold' : 'text-purple-400/80';
      scriptTypeTitle = 'Event-Driven Lasttest-Skript (Browser & User-Events)';
    } else if (isBrowser) {
      scriptIcon = 'globe';
      scriptIconClass = isScriptActive ? 'text-cyan-400 font-bold' : 'text-cyan-500/80';
      scriptTypeTitle = 'k6 Browser / Playwright Test';
    }

    const displayName = script.script_options_json?.display_name || script.name;
    const isCustomDisplay = !!(script.script_options_json?.display_name && script.script_options_json.display_name !== script.name);

    return `
      <div class="script-wrapper" data-script-id="${script.id}">
        <div class="script-node script-item group p-1.5 rounded ${isScriptActive ? 'is-active' : ''} ${isMultiSelected ? 'ring-1 ring-[var(--border-color)] bg-[var(--bg-hover)] font-semibold' : ''} cursor-pointer flex items-center justify-between"
             data-script-id="${script.id}" data-is-har="${isHar ? 'true' : 'false'}" draggable="true" title="${isHar ? `HAR-Aufnahme '${this.escape(displayName)}' öffnen` : `Skript '${this.escape(displayName)}' öffnen`}">
          <div class="flex items-center space-x-1.5 truncate">
            <button class="btn-check-script p-0.5 rounded ${isMultiSelected ? 'text-indigo-400 opacity-100' : 'text-slate-500 opacity-0 group-hover:opacity-100 hover:text-indigo-300'} transition-opacity shrink-0 cursor-pointer" 
                    data-script-id="${script.id}" 
                    title="${isMultiSelected ? 'Auswahl abwählen' : 'Skript auswählen'}">
              <i data-lucide="${isMultiSelected ? 'check-square' : 'square'}" class="w-3.5 h-3.5"></i>
            </button>
            ${!isHar ? `
              <button class="btn-script-run-dot w-2 h-2 rounded-full shrink-0 transition-transform cursor-pointer ${dotClass}" 
                      data-script-id="${script.id}" 
                      title="${this.escape(dotTitle)}"></button>
            ` : `
              <span class="w-2 h-2 rounded-full bg-amber-500 dark:bg-amber-400 shrink-0" title="Aufgezeichnetes HAR"></span>
            `}
            <i data-lucide="${scriptIcon}" class="w-3.5 h-3.5 ${scriptIconClass} shrink-0"></i>
            <span class="truncate ${isCustomDisplay ? 'font-sans font-medium text-slate-100' : 'font-mono'}" 
                  title="${this.escape(displayName)}">
              ${this.escape(displayName)}
            </span>
          </div>
          <div class="flex items-center space-x-1 shrink-0">
            ${isHar ? `
              ${hasEvents ? `
                <span class="badge badge-indigo text-[9px] px-1 py-0.2 rounded font-mono" title="Enthält Browser-DOM Events für k6 Browser">Events</span>
              ` : ''}
              <span class="badge badge-amber text-[9px] px-1.5 py-0.5 rounded font-mono font-semibold cursor-pointer btn-open-har-studio hover:brightness-110" 
                    data-script-id="${script.id}" 
                    title="Im HAR Studio öffnen">
                HAR
              </span>
            ` : (hasCompanion ? `
              <span class="badge ${isCompanionActive ? 'badge-amber is-active ring-1 ring-amber-400' : 'badge-slate'} badge-har cursor-pointer hover:border-amber-400/50" 
                    data-script-id="${script.id}" 
                    data-companion-name="${companion ? companion.name : ''}"
                    title="Klicken, um HAR Studio / Rezept zu öffnen">
                HAR
              </span>
            ` : '')}
          </div>
        </div>
      </div>
    `;
  }

  bindEvents() {
    // 0. Sidebar Resizer Splitter Drag Handling
    const splitter = this.container.querySelector('#sidebar-splitter');
    if (splitter) {
      let isDragging = false;
      let startX = 0;
      let startWidth = this.width;

      const onMouseMove = (e) => {
        if (!isDragging) return;
        const delta = e.clientX - startX;
        const newW = Math.max(180, Math.min(window.innerWidth - 250, startWidth + delta));
        this.width = newW;
        const wrap = this.container.querySelector('#explorer-panel-wrap');
        if (wrap) wrap.style.width = `${newW}px`;
      };

      const onMouseUp = () => {
        if (isDragging) {
          isDragging = false;
          splitter.classList.remove('dragging');
          document.body.classList.remove('cursor-ew-resize', 'select-none');
          localStorage.setItem('luprunner_sidebar_width', this.width);
          window.dispatchEvent(new Event('resize'));
        }
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };

      splitter.onmousedown = (e) => {
        e.preventDefault();
        isDragging = true;
        startX = e.clientX;
        startWidth = this.width;
        splitter.classList.add('dragging');
        document.body.classList.add('cursor-ew-resize', 'select-none');
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      };
    }

    const defaultWs = this.currentUser?.local_workspace_path || '~/.luprunner/workspaces';
    const createBtn = this.container.querySelector('#btn-create-project');
    if (createBtn) createBtn.onclick = () => this.projectModal.open(defaultWs);

    const emptyCreateBtn = this.container.querySelector('#btn-empty-create-proj');
    if (emptyCreateBtn) emptyCreateBtn.onclick = () => this.projectModal.open(defaultWs);

    const select = this.container.querySelector('#select-active-project');
    if (select) {
      select.onchange = async (e) => {
        const projId = e.target.value;
        this.activeProject = this.projects.find(p => p.id === projId);
        this.activeFolderId = null;
        await this.loadTestrunStatuses();
        this.render();
      };
    }

    // 1. Plus Dropdown Menü & Weitere Aktionen Dropdown Menü
    const addTrigger = this.container.querySelector('#btn-add-object-trigger');
    const addDropdown = this.container.querySelector('#dropdown-add-object');
    const moreTrigger = this.container.querySelector('#btn-project-more-trigger');
    const moreDropdown = this.container.querySelector('#dropdown-project-more');

    if (addTrigger && addDropdown) {
      addTrigger.onclick = (e) => {
        e.stopPropagation();
        if (moreDropdown) moreDropdown.classList.add('hidden');
        addDropdown.classList.toggle('hidden');
      };
    }

    if (moreTrigger && moreDropdown) {
      moreTrigger.onclick = (e) => {
        e.stopPropagation();
        if (addDropdown) addDropdown.classList.add('hidden');
        moreDropdown.classList.toggle('hidden');
      };
      moreDropdown.querySelectorAll('.dropdown-item, button').forEach(item => {
        item.addEventListener('click', () => {
          moreDropdown.classList.add('hidden');
        });
      });
    }

    document.addEventListener('click', (e) => {
      if (addTrigger && addDropdown && !addTrigger.contains(e.target) && !addDropdown.contains(e.target)) {
        addDropdown.classList.add('hidden');
      }
      if (moreTrigger && moreDropdown && !moreTrigger.contains(e.target) && !moreDropdown.contains(e.target)) {
        moreDropdown.classList.add('hidden');
      }
    });

    // Alle Begleitdateien umschalten Button in Toolbar
    const toggleAllCompanionsBtn = this.container.querySelector('#btn-toggle-all-companions');
    if (toggleAllCompanionsBtn) {
      toggleAllCompanionsBtn.onclick = () => this.toggleAllCompanions();
    }

    // Dropdown Aktionen (berücksichtigen automatisch this.activeFolderId)
    const optAddScript = this.container.querySelector('#opt-add-script');
    if (optAddScript && this.activeProject) {
      optAddScript.onclick = () => {
        addDropdown.classList.add('hidden');
        this.newItemModal.open('script', this.activeProject.id, this.activeFolderId, this.activeProject.engine_type);
      };
    }

    const optAddFolder = this.container.querySelector('#opt-add-folder');
    if (optAddFolder && this.activeProject) {
      optAddFolder.onclick = () => {
        addDropdown.classList.add('hidden');
        this.newItemModal.open('folder', this.activeProject.id, this.activeFolderId);
      };
    }

    const optImportScript = this.container.querySelector('#opt-import-script');
    const inputImportScript = this.container.querySelector('#input-import-script-file');
    if (optImportScript && inputImportScript && this.activeProject) {
      optImportScript.onclick = () => {
        addDropdown.classList.add('hidden');
        this.targetImportFolderId = this.activeFolderId;
        inputImportScript.accept = this.activeProject.engine_type === 'jmeter' ? '.jmx,.xml' : '.js';
        inputImportScript.value = '';
        inputImportScript.click();
      };
      inputImportScript.onchange = (e) => {
        const file = e.target.files[0];
        if (file) this.handleFileUpload(file, 'script', this.targetImportFolderId);
      };
    }

    const optImportHar = this.container.querySelector('#opt-import-har');
    const inputImportHar = this.container.querySelector('#input-import-har-file');
    if (optImportHar && inputImportHar && this.activeProject) {
      optImportHar.onclick = () => {
        addDropdown.classList.add('hidden');
        let targetId = this.activeFolderId;
        if (!targetId && this.activeProject.folders) {
          const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
          if (recFolder) targetId = recFolder.id;
        }
        this.targetImportFolderId = targetId;
        inputImportHar.value = '';
        inputImportHar.click();
      };
      inputImportHar.onchange = (e) => {
        const file = e.target.files[0];
        if (file) this.handleFileUpload(file, 'har', this.targetImportFolderId);
      };
    }

    const optRecord = this.container.querySelector('#opt-record');
    if (optRecord) {
      optRecord.onclick = () => {
        addDropdown.classList.add('hidden');
        let targetId = this.activeFolderId;
        if (!targetId && this.activeProject?.folders) {
          const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
          if (recFolder) targetId = recFolder.id;
        }
        this.startBrowserRecording(targetId);
      };
    }

    // Speichern Button in Toolbar
    const saveBtn = this.container.querySelector('#btn-save-project');
    if (saveBtn) {
      saveBtn.onclick = () => {
        if (this.onSaveRequest) this.onSaveRequest();
      };
    }

    // Speichern unter... Button in Toolbar
    const saveAsBtn = this.container.querySelector('#btn-save-as-project');
    if (saveAsBtn) {
      saveAsBtn.onclick = () => {
        if (this.onSaveAsRequest) {
          this.onSaveAsRequest();
        } else {
          this.promptSaveAsActiveScript();
        }
      };
    }

    // Mit Festplatte synchronisieren
    const syncBtn = this.container.querySelector('#btn-sync-project');
    if (syncBtn && this.activeProject) {
      syncBtn.onclick = () => this.syncActiveProject();
    }

    // Projekt editieren / umbenennen
    const editBtn = this.container.querySelector('#btn-edit-project');
    if (editBtn && this.activeProject) {
      editBtn.onclick = () => this.renameActiveProject();
    }

    // In DB freigeben (Release Snapshot)
    const releaseBtn = this.container.querySelector('#btn-release-project');
    if (releaseBtn && this.activeProject) {
      releaseBtn.onclick = () => this.releaseActiveProject();
    }

    // Projekt löschen
    const deleteBtn = this.container.querySelector('#btn-delete-project');
    if (deleteBtn && this.activeProject) {
      deleteBtn.onclick = () => this.deleteActiveProject();
    }

    // Ordner Einklappen/Ausklappen Chevron
    this.container.querySelectorAll('.btn-toggle-folder').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const fId = btn.getAttribute('data-folder-id');
        if (this.collapsedFolders.has(fId)) {
          this.collapsedFolders.delete(fId);
        } else {
          this.collapsedFolders.add(fId);
        }
        this.render();
      };
    });

    // Ordner Auswählen (Klick wechselt, erneuter Klick springt zurück zu 'Skripte' / Root)
    this.container.querySelectorAll('.folder-header').forEach(header => {
      header.onclick = (e) => {
        if (e.target.closest('.btn-toggle-folder') || e.target.closest('.btn-add-script-to-folder') || e.target.closest('.btn-record-in-folder') || e.target.closest('.btn-import-har-to-folder')) return;
        const fId = header.getAttribute('data-folder-id');
        if (fId === 'root') {
          this.activeFolderId = null;
        } else {
          this.activeFolderId = (this.activeFolderId === fId) ? null : fId;
        }
        this.render();
      };
    });

    // Skript in Ordner erstellen (+) Icon im Ordner-Header
    this.container.querySelectorAll('.btn-add-script-to-folder').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const fId = btn.getAttribute('data-folder-id');
        const targetFolder = (fId === 'root') ? null : fId;
        this.newItemModal.open('script', this.activeProject.id, targetFolder, this.activeProject.engine_type);
      };
    });

    // Aufnahme in recordings Ordner starten
    this.container.querySelectorAll('.btn-record-in-folder').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const fId = btn.getAttribute('data-folder-id');
        this.startBrowserRecording(fId);
      };
    });

    // HAR in recordings Ordner importieren
    this.container.querySelectorAll('.btn-import-har-to-folder').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const fId = btn.getAttribute('data-folder-id');
        this.targetImportFolderId = fId;
        const input = this.container.querySelector('#input-import-har-file');
        if (input) {
          input.value = '';
          input.click();
        }
      };
    });

    // Server-Bibliothek (HAR-Katalog) öffnen
    this.container.querySelectorAll('.btn-open-har-catalog').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.openHarCatalog();
      };
    });

    // HAR Studio direkt öffnen (auf .har Script Items)
    this.container.querySelectorAll('.btn-open-har-studio').forEach(badge => {
      badge.onclick = (e) => {
        e.stopPropagation();
        const sId = badge.getAttribute('data-script-id');
        this.activeScriptId = sId;
        this.activeCompanionFile = null;
        const script = (this.activeProject?.scripts || []).find(s => s.id === sId);
        if (script && window.openHarStudio) {
          window.openHarStudio(this.activeProject, script);
          this.render();
        }
      };
    });

    // Klick auf HAR-Badge öffnet HAR Studio / Rezept
    this.container.querySelectorAll('.badge-har').forEach(badge => {
      badge.onclick = async (e) => {
        e.stopPropagation();
        const sId = badge.getAttribute('data-script-id');
        this.activeScriptId = sId;
        this.activeCompanionFile = null;
        const script = (this.activeProject?.scripts || []).find(s => s.id === sId);
        if (script) {
          await this.openHarStudioForScript(script);
          this.render();
        }
      };
    });

    // Klick auf Status-Punkt öffnet direkt den Testlauf / HTTP-Protokoll
    this.container.querySelectorAll('.btn-script-run-dot').forEach(dot => {
      dot.onclick = (e) => {
        e.stopPropagation();
        const sId = dot.getAttribute('data-script-id');
        const script = (this.activeProject?.scripts || []).find(s => s.id === sId);
        if (script && this.onShowScriptTestrun) {
          this.onShowScriptTestrun(script, this.activeProject);
        }
      };
    });

    // Bulk Delete & Clear Selection
    const bulkDelBtn = this.container.querySelector('#btn-bulk-delete');
    if (bulkDelBtn) {
      bulkDelBtn.onclick = () => this.bulkDeleteSelected();
    }
    const clearSelBtn = this.container.querySelector('#btn-clear-selection');
    if (clearSelBtn) {
      clearSelBtn.onclick = () => {
        this.selectedScriptIds.clear();
        this.render();
      };
    }

    // Skript Checkbox Toggle
    this.container.querySelectorAll('.btn-check-script').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const sId = btn.getAttribute('data-script-id');
        if (this.selectedScriptIds.has(sId)) {
          this.selectedScriptIds.delete(sId);
        } else {
          this.selectedScriptIds.add(sId);
        }
        this.render();
      };
    });

    // Skripte anklicken öffnet das Skript (oder HAR Studio bei .har, oder toggelt Mehrfachauswahl bei Cmd/Ctrl/Shift)
    this.container.querySelectorAll('.script-item').forEach(item => {
      item.onclick = (e) => {
        if (e.target.closest('.badge-har') || e.target.closest('.btn-open-har-studio') || e.target.closest('.btn-script-run-dot') || e.target.closest('.btn-check-script')) return;
        const sId = item.getAttribute('data-script-id');
        const isHar = item.getAttribute('data-is-har') === 'true';

        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          if (this.selectedScriptIds.has(sId)) {
            this.selectedScriptIds.delete(sId);
          } else {
            this.selectedScriptIds.add(sId);
          }
          this.render();
          return;
        }

        if (isHar) {
          const script = (this.activeProject?.scripts || []).find(s => s.id === sId);
          if (script && window.openHarStudio) {
            this.activeScriptId = sId;
            this.activeCompanionFile = null;
            window.openHarStudio(this.activeProject, script);
            this.render();
            return;
          }
        }

        this.selectScript(sId);
      };
    });

    // AUSKLAPPBARE EIGENSCHAFTEN (PROPERTIES) PANEL EVENTS
    this.bindPropertiesPanelEvents();

    // DRAG & DROP FÜR SKRIPTE (In Ordner verschieben)
    this.bindDragAndDrop();

    // KONTEXTMENÜS AN DEN BAUMKNOTEN
    this.bindContextMenus();
  }

  bindPropertiesPanelEvents() {
    // 0. Vertikaler Splitter (Höhe anpassen)
    const propSplitter = this.container.querySelector('#properties-panel-splitter');
    if (propSplitter) {
      let isDragging = false;
      let startY = 0;
      let startHeight = this.propertiesHeight;

      propSplitter.onmousedown = (e) => {
        isDragging = true;
        startY = e.clientY;
        startHeight = this.propertiesHeight;
        document.body.style.cursor = 'ns-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          if (!isDragging) return;
          const deltaY = startY - moveEvt.clientY; // nach oben ziehen vergrößert
          const newHeight = Math.max(80, Math.min(550, startHeight + deltaY));
          this.propertiesHeight = newHeight;
          try {
            localStorage.setItem('luprunner_explorer_props_height', String(newHeight));
          } catch (_) {}
          const body = this.container.querySelector('#explorer-properties-body');
          if (body) body.style.height = `${newHeight}px`;
        };

        const onMouseUp = () => {
          isDragging = false;
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      };
    }

    // 1. Accordion Toggle (Auf-/Zuklappen)
    const btnToggle = this.container.querySelector('#btn-toggle-properties');
    if (btnToggle) {
      btnToggle.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.isPropertiesCollapsed = !this.isPropertiesCollapsed;
        try {
          localStorage.setItem('luprunner_explorer_props_collapsed', String(this.isPropertiesCollapsed));
        } catch (_) {}
        this.render();
      };
    }

    // 2. Eigenschaften speichern
    const btnSave = this.container.querySelector('#btn-save-properties');
    if (btnSave) {
      btnSave.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.activeProject || !this.activeScriptId) return;
        const script = (this.activeProject.scripts || []).find(s => s.id === this.activeScriptId);
        if (!script) return;

        const inpDisplay = this.container.querySelector('#prop-display-name');
        const txtDesc = this.container.querySelector('#prop-description');
        const inpTags = this.container.querySelector('#prop-tags');
        const inpTicket = this.container.querySelector('#prop-ticket-url');

        const displayName = inpDisplay ? inpDisplay.value.trim() : script.name;
        const description = txtDesc ? txtDesc.value.trim() : '';
        const rawTags = inpTags ? inpTags.value : '';
        const tags = rawTags.split(',').map(t => t.trim()).filter(Boolean);
        const ticketUrl = inpTicket ? inpTicket.value.trim() : '';

        let opts = {};
        try {
          opts = JSON.parse(JSON.stringify(script.script_options_json || {}));
        } catch (_) {
          opts = { ...(script.script_options_json || {}) };
        }

        opts.$schema_version = '1.0';
        opts.id = String(script.id);
        opts.display_name = displayName || script.name;
        opts.description = description;
        opts.tags = tags;
        opts.references = opts.references || {};
        if (ticketUrl) {
          opts.references.ticket_url = ticketUrl;
        } else {
          delete opts.references.ticket_url;
        }

        const token = localStorage.getItem('luprunner_token');
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        try {
          btnSave.disabled = true;
          const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${script.id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              script_options_json: opts
            })
          });

          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            alert(`Fehler beim Speichern der Eigenschaften: ${err.detail || 'Serverfehler'}`);
            btnSave.disabled = false;
            return;
          }

          const updated = await res.json();
          script.script_options_json = updated.script_options_json;

          if (window.luprunnerNotify) {
            window.luprunnerNotify(`Eigenschaften für '${opts.display_name}' gespeichert`, 'success', 3000);
          }

          this.render();
        } catch (e) {
          console.error('Fehler beim Speichern der Eigenschaften:', e);
          alert('Verbindungsfehler beim Speichern der Eigenschaften.');
          if (btnSave) btnSave.disabled = false;
        }
      };
    }

    // 3. Enter-Taste in einzeiligen Eingabefeldern löst Speichern aus
    [
      this.container.querySelector('#prop-display-name'),
      this.container.querySelector('#prop-tags'),
      this.container.querySelector('#prop-ticket-url')
    ].forEach(input => {
      if (input) {
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            this.container.querySelector('#btn-save-properties')?.click();
          }
        });
      }
    });
  }

  bindDragAndDrop() {
    let draggedScriptId = null;

    // Draggable Skripte
    this.container.querySelectorAll('.script-item').forEach(item => {
      item.addEventListener('dragstart', (e) => {
        draggedScriptId = item.getAttribute('data-script-id');
        e.dataTransfer.setData('text/plain', draggedScriptId);
        item.classList.add('opacity-50');
      });

      item.addEventListener('dragend', () => {
        item.classList.remove('opacity-50');
      });
    });

    // Drop-Zonen: Ordner (inkl. 'Skripte' Root-Ordner)
    this.container.querySelectorAll('.folder-header').forEach(header => {
      header.addEventListener('dragover', (e) => {
        e.preventDefault();
        header.classList.add('bg-[var(--bg-hover)]', 'border-[var(--border-color)]');
      });

      header.addEventListener('dragleave', () => {
        header.classList.remove('bg-[var(--bg-hover)]', 'border-[var(--border-color)]');
      });

      header.addEventListener('drop', async (e) => {
        e.preventDefault();
        header.classList.remove('bg-[var(--bg-hover)]', 'border-[var(--border-color)]');
        const sId = e.dataTransfer.getData('text/plain') || draggedScriptId;
        const targetFolderId = header.getAttribute('data-folder-id');
        const finalTarget = (targetFolderId === 'root') ? null : targetFolderId;
        if (sId) {
          await this.moveScriptToFolder(sId, finalTarget);
        }
      });
    });

    // Drop-Zone: Root Baum-Hintergrund
    const treeContent = this.container.querySelector('#explorer-tree-content');
    if (treeContent) {
      treeContent.addEventListener('dragover', (e) => {
        if (!e.target.closest('.folder-header') && !e.target.closest('.script-item')) {
          e.preventDefault();
        }
      });

      treeContent.addEventListener('drop', async (e) => {
        if (!e.target.closest('.folder-header') && !e.target.closest('.script-item')) {
          e.preventDefault();
          const sId = e.dataTransfer.getData('text/plain') || draggedScriptId;
          if (sId) {
            await this.moveScriptToFolder(sId, null);
          }
        }
      });
    }
  }

  async revealInExplorer({ scriptId = null, folderId = null, filename = null } = {}) {
    if (!this.activeProject) return;
    const token = localStorage.getItem('luprunner_token');
    try {
      const resp = await fetch(`/api/v1/projects/${this.activeProject.id}/reveal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          script_id: scriptId,
          folder_id: (folderId && folderId !== 'root') ? folderId : null,
          filename: filename
        })
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        console.warn('Reveal in Explorer fehlgeschlagen:', err);
      }
    } catch (e) {
      console.warn('Reveal in Explorer Fehler:', e);
    }
  }

  bindContextMenus() {
    // 1. Kontextmenü auf Skripten
    this.container.querySelectorAll('.script-node').forEach(node => {
      node.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const scriptId = node.getAttribute('data-script-id');
        const script = this.activeProject?.scripts?.find(s => s.id === scriptId);
        if (!script) return;

        const isHar = (script.name || '').toLowerCase().endsWith('.har');

        // HAR Datei Kontextmenü
        if (isHar) {
          const harMenuItems = [
            {
              label: 'Im HAR Studio öffnen...',
              icon: 'sliders',
              action: () => {
                if (window.openHarStudio) {
                  window.openHarStudio(this.activeProject, script);
                }
              }
            },
            {
              label: 'Im Code-Editor öffnen (Roh-JSON)...',
              icon: 'file-json',
              action: () => this.selectScript(script.id)
            },
            {
              label: 'HAR speichern unter...',
              icon: 'copy',
              shortcut: 'Cmd+Shift+S',
              action: () => this.promptSaveAs(script)
            },
            { separator: true },
            {
              label: 'k6 HTTP Skript generieren...',
              icon: 'zap',
              action: () => {
                if (window.openHarStudio) {
                  window.openHarStudio(this.activeProject, script);
                }
              }
            },
            {
              label: 'JMeter JMX generieren...',
              icon: 'coffee',
              action: () => {
                if (window.openHarStudio) {
                  window.openHarStudio(this.activeProject, script);
                }
              }
            },
            {
              label: 'k6 Browser Skript generieren...',
              icon: 'globe',
              action: () => {
                if (window.openHarStudio) {
                  window.openHarStudio(this.activeProject, script);
                }
              }
            },
            { separator: true },
            {
              label: 'In Ordner verschieben...',
              icon: 'folder-symlink',
              action: () => this.promptMoveScript(script)
            },
            {
              label: 'Umbenennen...',
              icon: 'edit-2',
              action: () => this.renameScript(script)
            },
            {
              label: 'Duplizieren',
              icon: 'copy',
              action: () => this.duplicateScript(script)
            },
            {
              label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
              icon: 'folder-open',
              action: () => this.revealInExplorer({ scriptId: script.id })
            },
            {
              label: 'Eigenschaften anzeigen / bearbeiten',
              icon: 'sliders-horizontal',
              action: () => {
                this.activeScriptId = script.id;
                this.isPropertiesCollapsed = false;
                this.render();
              }
            },
            { separator: true }
          ];

          if (this.selectedScriptIds.has(script.id) && this.selectedScriptIds.size > 1) {
            harMenuItems.push({
              label: `${this.selectedScriptIds.size} ausgewählte Dateien löschen`,
              icon: 'trash-2',
              action: () => this.bulkDeleteSelected()
            });
          }

          harMenuItems.push({
            label: 'Löschen',
            icon: 'trash-2',
            action: () => this.deleteScript(script)
          });

          this.contextMenu.open(e.clientX, e.clientY, harMenuItems);
          return;
        }

        const compName = (script.companion_files && script.companion_files.length > 0)
          ? script.companion_files[0].name
          : (script.raw_har_content ? (script.name.replace(/\.[^.]+$/, '') + '.har') : null);
        const hasRecipe = !!(script.script_options_json?.har_recipe);

        const menuItems = [
          {
            label: 'Öffnen',
            icon: 'file-text',
            action: () => this.selectScript(script.id)
          },
          {
            label: 'Speichern',
            icon: 'save',
            shortcut: 'Cmd+S',
            action: () => {
              this.selectScript(script.id);
              if (this.onSaveRequest) this.onSaveRequest();
            }
          },
          {
            label: 'Speichern unter...',
            icon: 'copy',
            shortcut: 'Cmd+Shift+S',
            action: () => {
              if (this.onSaveAsRequest) {
                this.onSaveAsRequest(script);
              } else {
                this.promptSaveAs(script);
              }
            }
          },
          {
            label: 'In Ordner verschieben...',
            icon: 'folder-symlink',
            action: () => this.promptMoveScript(script)
          },
          {
            label: 'Metadaten & Notizen bearbeiten...',
            icon: 'file-text',
            action: () => this.openMetadataModal(script)
          },
          {
            label: 'Umbenennen (Dateiname)...',
            icon: 'edit-2',
            action: () => this.renameScript(script)
          },
          {
            label: 'Duplizieren',
            icon: 'copy',
            action: () => this.duplicateScript(script)
          },
          {
            label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
            icon: 'folder-open',
            action: () => this.revealInExplorer({ scriptId: script.id })
          }
        ];

        if (compName || hasRecipe) {
          menuItems.push({
            label: 'HAR Studio (Rezept bearbeiten & regenerieren)...',
            icon: 'sliders',
            action: () => this.openHarStudioForScript(script)
          });
          if (compName) {
            menuItems.push({
              label: `HAR-Datei im Editor öffnen (${compName})`,
              icon: 'file-json',
              action: () => this.selectCompanionFile(script.id, compName)
            });
          }
        }

        menuItems.push({ separator: true });
        if (this.selectedScriptIds.has(script.id) && this.selectedScriptIds.size > 1) {
          menuItems.push({
            label: `${this.selectedScriptIds.size} ausgewählte Skripte löschen`,
            icon: 'trash-2',
            action: () => this.bulkDeleteSelected()
          });
        }
        menuItems.push({
          label: 'Löschen',
          icon: 'trash-2',
          action: () => this.deleteScript(script)
        });

        this.contextMenu.open(e.clientX, e.clientY, menuItems);
      });
    });

    // 2. Kontextmenü auf Ordnern (Unterscheidung zwischen 'Skripte' (Root), 'recordings' und Benutzerordnern)
    this.container.querySelectorAll('.folder-header').forEach(header => {
      header.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const folderId = header.getAttribute('data-folder-id');
        const isK6 = this.activeProject?.engine_type === 'k6';

        // 2a. Root-Ordner 'Skripte' (kann nicht umbenannt oder gelöscht werden)
        if (folderId === 'root') {
          const recFolder = (this.activeProject?.folders || []).find(f => (f.name || '').toLowerCase() === 'recordings');
          this.contextMenu.open(e.clientX, e.clientY, [
            {
              label: "Neues Skript in 'Skripte'...",
              icon: 'file-plus',
              action: () => this.newItemModal.open('script', this.activeProject.id, null, this.activeProject.engine_type)
            },
            {
              label: 'Neuer Ordner...',
              icon: 'folder-plus',
              action: () => this.newItemModal.open('folder', this.activeProject.id, null)
            },
            {
              label: isK6 ? 'k6 .js Datei importieren...' : 'JMeter .jmx importieren...',
              icon: 'upload',
              action: () => {
                this.targetImportFolderId = null;
                const input = this.container.querySelector('#input-import-script-file');
                if (input) {
                  input.accept = isK6 ? '.js' : '.jmx,.xml';
                  input.value = '';
                  input.click();
                }
              }
            },
            {
              label: 'Aus HAR-Datei importieren...',
              icon: 'file-up',
              action: () => {
                this.targetImportFolderId = recFolder ? recFolder.id : null;
                const input = this.container.querySelector('#input-import-har-file');
                if (input) {
                  input.value = '';
                  input.click();
                }
              }
            },
            {
              label: 'Browser-Aufzeichnung...',
              icon: 'video',
              action: () => this.startBrowserRecording(recFolder ? recFolder.id : null)
            },
            { separator: true },
            {
              label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
              icon: 'folder-open',
              action: () => this.revealInExplorer({ folderId: null })
            }
          ]);
          return;
        }

        // 2b. Benutzerdefinierter Ordner
        const folder = this.activeProject?.folders?.find(f => f.id === folderId);
        if (!folder) return;

        // Spezielles Menü für 'recordings' Ordner
        if ((folder.name || '').toLowerCase() === 'recordings') {
          this.contextMenu.open(e.clientX, e.clientY, [
            {
              label: 'Browser-Aufzeichnung starten...',
              icon: 'video',
              action: () => this.startBrowserRecording(folder.id)
            },
            {
              label: 'HAR-Datei importieren...',
              icon: 'file-up',
              action: () => {
                this.targetImportFolderId = folder.id;
                const input = this.container.querySelector('#input-import-har-file');
                if (input) {
                  input.value = '';
                  input.click();
                }
              }
            },
            {
              label: 'Aus Server-Bibliothek hinzufügen...',
              icon: 'library',
              action: () => this.openHarCatalog()
            },
            { separator: true },
            {
              label: "Neues Skript in 'recordings'...",
              icon: 'file-plus',
              action: () => this.newItemModal.open('script', this.activeProject.id, folder.id, this.activeProject.engine_type)
            },
            {
              label: 'Neuer Unterordner...',
              icon: 'folder-plus',
              action: () => this.newItemModal.open('folder', this.activeProject.id, folder.id)
            },
            { separator: true },
            {
              label: 'Ordner umbenennen...',
              icon: 'edit-2',
              action: () => this.renameFolder(folder)
            },
            {
              label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
              icon: 'folder-open',
              action: () => this.revealInExplorer({ folderId: folder.id })
            },
            { separator: true },
            {
              label: 'Ordner löschen',
              icon: 'trash-2',
              action: () => this.deleteFolder(folder)
            }
          ]);
          return;
        }

        this.contextMenu.open(e.clientX, e.clientY, [
          {
            label: 'Neues Skript in Ordner...',
            icon: 'file-plus',
            action: () => this.newItemModal.open('script', this.activeProject.id, folder.id, this.activeProject.engine_type)
          },
          {
            label: 'Neuer Unterordner...',
            icon: 'folder-plus',
            action: () => this.newItemModal.open('folder', this.activeProject.id, folder.id)
          },
          {
            label: isK6 ? 'k6 .js Datei importieren...' : 'JMeter .jmx importieren...',
            icon: 'upload',
            action: () => {
              this.targetImportFolderId = folder.id;
              const input = this.container.querySelector('#input-import-script-file');
              if (input) {
                input.accept = isK6 ? '.js' : '.jmx,.xml';
                input.value = '';
                input.click();
              }
            }
          },
          {
            label: 'Aus HAR-Datei importieren...',
            icon: 'file-up',
            action: () => {
              this.targetImportFolderId = folder.id;
              const input = this.container.querySelector('#input-import-har-file');
              if (input) {
                input.value = '';
                input.click();
              }
            }
          },
          {
            label: 'Browser-Aufzeichnung...',
            icon: 'video',
            action: () => this.startBrowserRecording(folder.id)
          },
          { separator: true },
          {
            label: 'Ordner umbenennen...',
            icon: 'edit-2',
            action: () => this.renameFolder(folder)
          },
          {
            label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
            icon: 'folder-open',
            action: () => this.revealInExplorer({ folderId: folder.id })
          },
          { separator: true },
          {
            label: 'Ordner löschen',
            icon: 'trash-2',
            action: () => this.deleteFolder(folder)
          }
        ]);
      });
    });

    // 3. Kontextmenü auf leerem Explorer-Hintergrund
    const treeContent = this.container.querySelector('#explorer-tree-content');
    if (treeContent && this.activeProject) {
      treeContent.addEventListener('contextmenu', (e) => {
        if (e.target.closest('.script-node') || e.target.closest('.folder-header')) return;
        e.preventDefault();

        this.contextMenu.open(e.clientX, e.clientY, [
          {
            label: "Neues Skript in 'Skripte'...",
            icon: 'file-plus',
            action: () => this.newItemModal.open('script', this.activeProject.id, null, this.activeProject.engine_type)
          },
          {
            label: 'Neuer Ordner...',
            icon: 'folder-plus',
            action: () => this.newItemModal.open('folder', this.activeProject.id, null)
          },
          {
            label: 'Projekt im Datei-Manager anzeigen (Reveal in Finder)',
            icon: 'folder-open',
            action: () => this.revealInExplorer()
          },
          { separator: true },
          {
            label: 'Projekt aktualisieren',
            icon: 'refresh-cw',
            action: () => this.reloadProjects()
          }
        ]);
      });
    }
  }

  async promptMoveScript(script) {
    if (!this.activeProject) return;
    const folders = this.activeProject.folders || [];

    let msg = `Skript '${script.name}' verschieben:\n\n0: Skripte (Hauptverzeichnis)\n`;
    folders.forEach((f, idx) => {
      msg += `${idx + 1}: ${f.name}\n`;
    });
    msg += `\nBitte Nummer eingeben:`;

    const choice = prompt(msg);
    if (choice === null) return;
    const num = parseInt(choice.trim(), 10);
    if (isNaN(num)) return;

    let targetFolderId = null;
    if (num === 0) {
      targetFolderId = null;
    } else if (num > 0 && num <= folders.length) {
      targetFolderId = folders[num - 1].id;
    } else {
      alert('Ungültige Auswahl.');
      return;
    }

    if (script.folder_id === targetFolderId) {
      return;
    }

    await this.moveScriptToFolder(script.id, targetFolderId);
  }

  async moveScriptToFolder(scriptId, targetFolderId) {
    const token = localStorage.getItem('luprunner_token');
    if (!token || !this.activeProject) return;

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${scriptId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          folder_id: targetFolderId
        })
      });

      if (res.ok) {
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Verschieben fehlgeschlagen: ${err.detail || 'Fehler beim Verschieben'}`);
      }
    } catch (e) {
      console.error('Fehler beim Verschieben des Skripts:', e);
      alert('Verbindungsfehler beim Verschieben.');
    }
  }

  async openHarStudioForScript(script) {
    if (!this.activeProject || !script) return;
    const token = localStorage.getItem('luprunner_token');

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/har/scripts/${script.id}/recipe-info`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.ok) {
        const info = await res.json();
        if (info.has_recipe && (info.source_har_id || info.source_har_name)) {
          let sourceHar = (this.activeProject.scripts || []).find(s => s.id === info.source_har_id);
          if (!sourceHar && info.source_har_name) {
            sourceHar = (this.activeProject.scripts || []).find(s => s.name === info.source_har_name);
          }

          if (sourceHar && window.openHarStudio) {
            script.has_manual_edits = !!info.has_manual_edits;
            window.openHarStudio(this.activeProject, sourceHar, info.recipe, script);
            return;
          }
        }
      }
    } catch (e) {
      console.warn('Fehler beim Laden von Rezept-Info:', e);
    }

    if (window.openHarStudio) {
      window.openHarStudio(this.activeProject, script);
    }
  }

  promptSaveAs(script, currentContent = null, initialEngine = null) {
    if (!this.activeProject || !script) return;
    this.saveAsModal.open({
      project: this.activeProject,
      script,
      currentContent,
      initialEngine
    });
  }

  promptSaveAsActiveScript(currentContent = null) {
    if (!this.activeProject) return;
    const activeScript = (this.activeProject.scripts || []).find(s => s.id === this.activeScriptId);
    if (activeScript) {
      this.promptSaveAs(activeScript, currentContent);
    } else if (this.activeProject.scripts && this.activeProject.scripts.length > 0) {
      this.promptSaveAs(this.activeProject.scripts[0], currentContent);
    }
  }

  async handleSaveAsCompleted(newScript) {
    await this.loadProjects();
    if (newScript) {
      const isHar = (newScript.name || '').toLowerCase().endsWith('.har');
      if (isHar && window.openHarStudio) {
        window.openHarStudio(this.activeProject, newScript);
      } else {
        this.selectScript(newScript.id);
      }
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Datei erfolgreich unter '${newScript.name}' gespeichert.`, 'success', 4000);
      }
    }
  }

  selectScript(scriptId) {
    this.activeScriptId = scriptId;
    this.activeCompanionFile = null;
    if (this.activeProject && this.activeProject.scripts) {
      const script = this.activeProject.scripts.find(s => s.id === scriptId);
      if (script && this.onScriptSelect) {
        this.onScriptSelect(script, this.activeProject);
      }
    }
    this.render();
  }

  async selectCompanionFile(scriptId, filename) {
    this.activeScriptId = scriptId;
    this.activeCompanionFile = filename;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${scriptId}/companion/${filename}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        let formatted = data.content;
        try {
          formatted = JSON.stringify(JSON.parse(data.content), null, 2);
        } catch(e) {}
        if (this.onScriptSelect) {
          this.onScriptSelect({
            id: `${scriptId}_companion_${filename}`,
            name: filename,
            content: formatted,
            version: 1,
            isCompanion: true,
            parentScriptId: scriptId
          }, this.activeProject);
        }
      }
    } catch (e) {
      console.error('Fehler beim Laden der Begleitdatei:', e);
    }
    this.render();
  }

  handleProjectCreated(newProject) {
    this.projects.unshift(newProject);
    this.activeProject = newProject;
    this.activeFolderId = null;
    this.render();
    if (newProject.scripts && newProject.scripts.length > 0) {
      this.selectScript(newProject.scripts[0].id);
    }
  }

  async reloadProjects() {
    await this.loadProjects();
  }

  async handleScriptCreated(createdScript) {
    await this.loadProjects();
    if (createdScript && createdScript.id) {
      this.selectScript(createdScript.id);
    }
  }

  async handleFileUpload(file, type = 'script', explicitFolderId = null) {
    const token = localStorage.getItem('luprunner_token');
    if (!token || !this.activeProject) return;

    let targetFolderId = explicitFolderId !== undefined && explicitFolderId !== null 
      ? explicitFolderId 
      : this.activeFolderId;

    if (type === 'har' && !targetFolderId && this.activeProject?.folders) {
      const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
      if (recFolder) targetFolderId = recFolder.id;
    }

    const isK6 = this.activeProject.engine_type === 'k6';

    // 1. Vorgeschlagener Default-Name ermitteln
    let defaultName = file.name;
    if (type === 'har' && !defaultName.toLowerCase().endsWith('.har')) {
      defaultName = `${defaultName}.har`;
    }

    // 2. Benutzer IMMER nach neuem Namen fragen (Default vorausgewählt)
    const promptTitle = type === 'har' 
      ? `Name für die importierte HAR-Datei (.har) eingeben:` 
      : `Name für das importierte Skript eingeben:`;
    const chosenName = prompt(promptTitle, defaultName);
    if (!chosenName || chosenName.trim() === '') {
      return;
    }
    let finalScriptName = chosenName.trim();
    if (type === 'har' && !finalScriptName.toLowerCase().endsWith('.har')) {
      finalScriptName = `${finalScriptName}.har`;
    }

    // 3. Duplikatsprüfung im Zielordner
    const existingInTarget = (this.activeProject.scripts || []).filter(s => (s.folder_id || null) === (targetFolderId || null));
    const duplicate = existingInTarget.some(s => s.name.toLowerCase() === finalScriptName.toLowerCase());
    if (duplicate) {
      const targetDesc = targetFolderId 
        ? `im Ordner '${(this.activeProject.folders || []).find(f => f.id === targetFolderId)?.name || 'Ordner'}'` 
        : "in 'Skripte'";
      if (!confirm(`Achtung: Eine Datei mit dem Namen "${finalScriptName}" existiert bereits ${targetDesc}.\n\nMöchtest du trotzdem fortfahren?`)) {
        return;
      }
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const rawContent = reader.result;

      if (type === 'har') {
        try {
          const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              name: finalScriptName,
              content: rawContent,
              raw_har_content: rawContent,
              folder_id: targetFolderId,
              script_options_json: {}
            })
          });

          if (res.ok) {
            const created = await res.json();
            await this.handleScriptCreated(created);
            if (window.openHarStudio) {
              window.openHarStudio(this.activeProject, created);
            }
          } else {
            const err = await res.json().catch(() => ({}));
            alert(`HAR-Import fehlgeschlagen: ${err.detail || 'Ungültige Datei'}`);
          }
        } catch (err) {
          console.error('HAR Import Fehler:', err);
          alert('Verbindungsfehler beim HAR-Import.');
        }
      } else {
        try {
          const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              name: finalScriptName,
              content: rawContent,
              folder_id: targetFolderId
            })
          });
          if (res.ok) {
            const created = await res.json();
            await this.handleScriptCreated(created);
          } else {
            const err = await res.json().catch(() => ({}));
            alert(`Import fehlgeschlagen: ${err.detail || 'Fehler beim Speichern'}`);
          }
        } catch (err) {
          console.error('Import Fehler:', err);
          alert('Verbindungsfehler beim Skript-Import.');
        }
      }
    };
    reader.readAsText(file);
  }

  startBrowserRecording(folderId = null) {
    if (!this.activeProject) {
      alert('Bitte zuerst ein Projekt auswählen.');
      return;
    }
    let targetFolder = folderId !== null ? folderId : this.activeFolderId;
    if (!targetFolder && this.activeProject?.folders) {
      const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
      if (recFolder) targetFolder = recFolder.id;
    }
    if (this.onOpenRecorder) {
      this.onOpenRecorder(this.activeProject, targetFolder);
    } else if (window.openRecorder) {
      window.openRecorder(this.activeProject, targetFolder);
    } else {
      this.recordModal.open(this.activeProject.id, targetFolder);
    }
  }

  renameActiveProject() {
    if (!this.activeProject) return;
    this.projectModal.open({ mode: 'edit', project: this.activeProject });
  }

  async releaseActiveProject() {
    if (!this.activeProject) return;
    const version = prompt(`Release-Version für '${this.activeProject.name}' eingeben (z. B. v1.0.0):`, 'v1.0.0');
    if (!version || version.trim() === '') return;
    const notes = prompt(`Optional: Release-Notizen für ${version.trim()}:`, 'Produktionsfreigabe Lasttest');

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/releases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          version: version.trim(),
          release_notes: notes ? notes.trim() : null
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }

      const release = await res.json();
      window.dispatchEvent(new CustomEvent('luprunner:release_created', {
        detail: { release, projectId: this.activeProject.id }
      }));
      alert(`✅ Release '${release.version}' erfolgreich in PostgreSQL freigegeben!\nCommit: ${release.git_commit_hash ? release.git_commit_hash.substring(0, 7) : 'n/a'}\nEnthaltene fertige Skripte: ${release.scripts_count}`);
    } catch (err) {
      console.error('Fehler beim Erstellen des Releases:', err);
      alert(`❌ Fehler bei der Freigabe: ${err.message}`);
    }
  }

  handleProjectUpdated(updatedProject) {
    const idx = this.projects.findIndex(p => p.id === updatedProject.id);
    if (idx !== -1) {
      this.projects[idx] = updatedProject;
    }
    this.activeProject = updatedProject;
    this.render();
  }

  async renameFolder(folder) {
    const newName = prompt('Neuer Ordnername:', folder.name);
    if (!newName || newName.trim() === '' || newName === folder.name) return;

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/folders/${folder.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ name: newName.trim() })
      });
      if (res.ok) {
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Ordner umbenennen fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Umbenennen des Ordners:', e);
    }
  }

  async deleteFolder(folder) {
    if (!confirm(`Ordner '${folder.name}' und alle enthaltenen Skripte/Dateien wirklich löschen?`)) return;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/folders/${folder.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        if (this.activeFolderId === folder.id) {
          this.activeFolderId = null;
        }
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Ordner löschen fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Ordners:', e);
    }
  }

  async renameScript(script) {
    const isHar = (script.name || '').toLowerCase().endsWith('.har');
    const currentDisplay = script.script_options_json?.display_name || script.name;
    const newName = prompt('Neuer Name:', currentDisplay);
    if (!newName || newName.trim() === '' || newName === currentDisplay) return;

    const token = localStorage.getItem('luprunner_token');
    try {
      let bodyData = {};
      if (isHar) {
        // Bei HAR-Aufnahmen bleibt die GUID der physische Dateiname, nur display_name wird aktualisiert
        const cleanDisplay = newName.trim();
        const updatedOpts = { ...(script.script_options_json || {}), display_name: cleanDisplay };
        bodyData = { script_options_json: updatedOpts };
      } else {
        const cleanName = newName.trim();
        const existingInFolder = (this.activeProject.scripts || []).filter(s => (s.folder_id || null) === (script.folder_id || null) && s.id !== script.id);
        if (existingInFolder.some(s => s.name.toLowerCase() === cleanName.toLowerCase())) {
          alert(`Ein Skript mit dem Namen "${cleanName}" existiert bereits in diesem Ordner.`);
          return;
        }
        bodyData = { name: cleanName };
      }

      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${script.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(bodyData)
      });
      if (res.ok) {
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Umbenennen fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Umbenennen des Skripts:', e);
    }
  }

  openMetadataModal(script) {
    if (!this.activeProject || !script) return;
    const modal = new MetadataModal(this.activeProject, script, async () => {
      await this.loadProjects();
    });
    modal.open();
  }

  async duplicateScript(script) {
    const token = localStorage.getItem('luprunner_token');
    const copyName = script.name.includes('.') 
      ? script.name.replace(/(\.[^.]+)$/, '_copy$1') 
      : script.name + '_copy';

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: copyName,
          folder_id: script.folder_id,
          content: script.content
        })
      });
      if (res.ok) {
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Duplizieren fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Duplizieren des Skripts:', e);
    }
  }

  async deleteScript(script) {
    if (!confirm(`Skript '${script.name}' wirklich löschen?`)) return;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${script.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.selectedScriptIds.delete(script.id);
        window.dispatchEvent(new CustomEvent('luprunner:script_deleted', { detail: { scriptId: script.id } }));
        await this.loadProjects();
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Skripts:', e);
    }
  }

  async syncActiveProject() {
    if (!this.activeProject) return;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/sync`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Synchronisation fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler bei Synchronisation:', e);
    }
  }

  async bulkDeleteSelected() {
    if (!this.activeProject || this.selectedScriptIds.size === 0) return;
    const count = this.selectedScriptIds.size;
    if (!confirm(`${count} ausgewählte Skripte und alle zugehörigen Begleitdateien (.har etc.) wirklich löschen?`)) return;

    const token = localStorage.getItem('luprunner_token');
    const toDeleteIds = Array.from(this.selectedScriptIds);
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          script_ids: toDeleteIds
        })
      });
      if (res.ok) {
        this.selectedScriptIds.clear();
        toDeleteIds.forEach(id => {
          window.dispatchEvent(new CustomEvent('luprunner:script_deleted', { detail: { scriptId: id } }));
        });
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Löschen fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Löschen mehrerer Skripte:', e);
    }
  }

  async deleteActiveProject() {
    if (!this.activeProject) return;
    if (!confirm(`Projekt "${this.activeProject.name}" wirklich unwiderruflich löschen?`)) return;

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.activeProject = null;
        this.activeFolderId = null;
        await this.loadProjects();
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Projekts:', e);
    }
  }

  openHarCatalog() {
    if (!this.activeProject) return;
    this.harCatalogModal.open(this.activeProject.id);
  }
}
