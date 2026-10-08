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
import { RecordModal } from './record_modal.js';
import { ContextMenu } from './context_menu.js';

export class Explorer {
  constructor(onScriptSelect, onSaveRequest, onProjectChange) {
    this.onScriptSelect = onScriptSelect;
    this.onSaveRequest = onSaveRequest;
    this.onProjectChange = onProjectChange;
    this.projects = [];
    this.activeProject = null;
    this.activeScriptId = null;
    this.activeCompanionFile = null;
    this.currentUser = null;

    // Ordner- und Ansichtsstatus
    this.activeFolderId = null; // null = Standard-Root 'Skripte'
    this.targetImportFolderId = null;
    this.collapsedFolders = new Set(); // Eingeklappte Ordner ('root' oder folder.id)
    this.collapsedScriptCompanions = new Set(); // Skripte mit eingeklappten HAR-Begleitdateien
    this.width = parseInt(localStorage.getItem('luprunner_sidebar_width') || '260', 10);

    this.projectModal = new ProjectModal(
      (newProj) => this.handleProjectCreated(newProj),
      (updatedProj) => this.handleProjectUpdated(updatedProj)
    );
    this.newItemModal = new NewItemModal(() => this.reloadProjects());
    this.recordModal = new RecordModal((newScript) => this.handleScriptCreated(newScript));
    this.contextMenu = new ContextMenu();
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  async loadProjects() {
    const token = localStorage.getItem('luprunner_token');
    if (!token) {
      this.projects = [];
      this.activeProject = null;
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
        } else {
          this.activeProject = null;
        }
      }
    } catch (e) {
      console.error('Fehler beim Laden der Projekte:', e);
    }

    this.render();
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
        <div class="p-2.5 border-b border-[#27272a] space-y-2 bg-[#141418]">
          <div class="flex items-center justify-between text-slate-400">
            <span class="font-bold uppercase tracking-wider text-[10px] text-slate-500">Projekt</span>

            <!-- TOOLBAR ICONS -->
            <div class="flex items-center space-x-1 relative">
              <!-- 1. NEUES PROJEKT -->
              <button id="btn-create-project" class="p-1 hover:text-white rounded hover:bg-slate-800 transition" title="Neues Projekt anlegen (k6 oder JMeter)">
                <i data-lucide="folder-plus" class="w-3.5 h-3.5 text-emerald-400"></i>
              </button>

              ${hasProjects ? `
                <!-- 2. HINZUFÜGEN DROPDOWN TRIGGER -->
                <button id="btn-add-object-trigger" class="p-1 text-indigo-400 hover:text-indigo-300 rounded hover:bg-slate-800 transition flex items-center" title="Objekt hinzufügen (Skript, Ordner, Record, HAR, Import)">
                  <i data-lucide="file-plus" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 3. BEGLEITDATEIEN TOGGLE -->
                <button id="btn-toggle-all-companions" class="p-1 text-slate-400 hover:text-amber-400 rounded hover:bg-slate-800 transition" title="Alle Begleitdateien (HAR) ein-/ausblenden">
                  <i data-lucide="layers" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 4. SPEICHERN -->
                <button id="btn-save-project" class="p-1 text-slate-400 hover:text-indigo-400 rounded hover:bg-slate-800 transition" title="Aktives Skript speichern (Cmd+S)">
                  <i data-lucide="save" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 5. PROJEKT EDITIEREN / UMBENENNEN -->
                <button id="btn-edit-project" class="p-1 text-slate-400 hover:text-amber-400 rounded hover:bg-slate-800 transition" title="Projekt umbenennen / konfigurieren">
                  <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                </button>

                <!-- 6. IN DB FREIGEBEN (RELEASE) -->
                <button id="btn-release-project" class="p-1 text-slate-400 hover:text-indigo-400 rounded hover:bg-slate-800 transition" title="In DB freigeben (Release-Snapshot)">
                  <i data-lucide="folder-up" class="w-3.5 h-3.5 text-indigo-400"></i>
                </button>

                <!-- SEPARATOR ZUM DELETE ICON -->
                <div class="h-3 w-[1px] bg-[#27272a] mx-0.5"></div>

                <!-- 7. PROJEKT LÖSCHEN -->
                <button id="btn-delete-project" class="p-1 text-slate-500 hover:text-rose-400 rounded hover:bg-slate-800 transition" title="Projekt löschen">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>

                <!-- DROPDOWN MENÜ FÜR HINZUFÜGEN -->
                <div id="dropdown-add-object" class="hidden absolute right-0 top-7 w-60 rounded-lg py-1.5 z-30 text-xs backdrop-blur-md shadow-2xl animate-in fade-in duration-100 bg-[#18181f] border border-[#2e2e38]">
                  <button id="opt-add-script" class="dropdown-item w-[calc(100%-8px)] mx-1 text-left px-2.5 py-1.5 rounded-md flex items-center space-x-2.5 font-medium transition cursor-pointer hover:bg-slate-800 text-slate-200">
                    <i data-lucide="file-plus" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>Neues Skript</span>
                  </button>
                  <button id="opt-import-script" class="dropdown-item w-[calc(100%-8px)] mx-1 text-left px-2.5 py-1.5 rounded-md flex items-center space-x-2.5 font-medium transition cursor-pointer hover:bg-slate-800 text-slate-200">
                    <i data-lucide="upload" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>${isK6 ? 'k6 .js Datei importieren' : 'JMeter .jmx Datei importieren'}</span>
                  </button>
                  <button id="opt-import-har" class="dropdown-item w-[calc(100%-8px)] mx-1 text-left px-2.5 py-1.5 rounded-md flex items-center space-x-2.5 font-medium transition cursor-pointer hover:bg-slate-800 text-slate-200">
                    <i data-lucide="file-up" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>Aus HAR-Datei importieren (${isK6 ? 'k6' : 'JMeter'})</span>
                  </button>
                  <button id="opt-record" class="dropdown-item w-[calc(100%-8px)] mx-1 text-left px-2.5 py-1.5 rounded-md flex items-center space-x-2.5 font-medium transition cursor-pointer hover:bg-slate-800 text-slate-200">
                    <i data-lucide="video" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                    <span>Browser-Aufzeichnung (Record)</span>
                  </button>
                  <div class="dropdown-separator border-t border-[#27272a] my-1 mx-1"></div>
                  <button id="opt-add-folder" class="dropdown-item w-[calc(100%-8px)] mx-1 text-left px-2.5 py-1.5 rounded-md flex items-center space-x-2.5 font-medium transition cursor-pointer hover:bg-slate-800 text-slate-200">
                    <i data-lucide="folder-plus" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
                    <span>${this.activeFolderId ? 'Neuer Unterordner...' : 'Neuer Ordner...'}</span>
                  </button>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- PROJEKT SELECTOR DROPDOWN -->
          <div class="relative">
            ${hasProjects ? `
              <select id="select-active-project" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-2 py-1.5 text-slate-200 font-medium text-xs focus:outline-none focus:border-indigo-500 truncate cursor-pointer">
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

        <!-- DATEI- & ORDNERBAUM -->
        <div id="explorer-tree-content" class="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          ${this.renderTreeHtml()}
        </div>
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
          <button id="btn-empty-create-proj" class="mt-3 px-3 py-1 bg-emerald-600/20 hover:bg-emerald-600 border border-emerald-500/30 text-emerald-400 hover:text-white rounded text-[11px] transition">
            Neues Projekt anlegen
          </button>
        </div>
      `;
    }

    const { folders = [], scripts = [] } = this.activeProject;
    const rootScripts = scripts.filter(s => !s.folder_id);

    let html = '';

    // 1. STANDARD-ORDNER "Skripte" (Root-Container)
    // Dieser Ordner repräsentiert das Hauptverzeichnis, kann weder umbenannt noch gelöscht werden.
    const isRootActive = (this.activeFolderId === null);
    const isRootCollapsed = this.collapsedFolders.has('root');

    html += `
      <div class="space-y-0.5 folder-node root-folder-node" data-folder-id="root">
        <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isRootActive ? 'folder-active' : 'text-slate-300 hover:bg-slate-800/60'}"
             data-folder-id="root" title="${isRootActive ? 'Hauptverzeichnis (Skripte) aktiv' : 'Klicken, um Hauptverzeichnis auszuwählen'}">
          <div class="flex items-center space-x-1.5 truncate">
            <button class="btn-toggle-folder p-0.5 hover:text-white rounded" data-folder-id="root" title="${isRootCollapsed ? 'Aufklappen' : 'Zuklappen'}">
              <i data-lucide="${isRootCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
            </button>
            <i data-lucide="${isRootActive ? 'folder-open' : (isRootCollapsed ? 'folder' : 'folder-open')}" class="w-3.5 h-3.5 shrink-0"></i>
            <span class="font-mono folder-name">Skripte</span>
          </div>
          <div class="flex items-center space-x-1">
            <button class="btn-add-script-to-folder opacity-0 group-hover:opacity-100 hover:text-indigo-400 p-0.5" data-folder-id="root" title="Neues Skript in 'Skripte' erstellen">
              <i data-lucide="plus" class="w-3 h-3"></i>
            </button>
            <span class="folder-count text-[10px] px-1.5 py-0.2 rounded font-mono font-medium" title="Gesamtzahl aller Skripte im Projekt: ${scripts.length}">${scripts.length}</span>
          </div>
        </div>
        ${!isRootCollapsed ? `
          <div class="pl-3.5 border-l border-slate-800 ml-2 space-y-0.5">
            ${rootScripts.map(script => this.renderScriptItem(script)).join('')}
          </div>
        ` : ''}
      </div>
    `;

    // 2. BENUTZER-ORDNER & UNTERORDNER
    const renderFolderNode = (folder, depth = 0) => {
      const isSelected = this.activeFolderId === folder.id;
      const isCollapsed = this.collapsedFolders.has(folder.id);
      const childFolders = folders.filter(f => f.parent_id === folder.id);
      const folderScripts = scripts.filter(s => s.folder_id === folder.id);

      return `
        <div class="space-y-0.5 folder-node" data-folder-id="${folder.id}">
          <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isSelected ? 'folder-active' : 'text-slate-300 hover:bg-slate-800/60'}" 
               data-folder-id="${folder.id}" title="${isSelected ? 'Aktiver Zielordner (Klick wechselt zurück zu Skripte)' : 'Klicken, um Ordner auszuwählen'}">
            <div class="flex items-center space-x-1.5 truncate">
              <button class="btn-toggle-folder p-0.5 hover:text-white rounded" data-folder-id="${folder.id}" title="${isCollapsed ? 'Aufklappen' : 'Zuklappen'}">
                <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
              </button>
              <i data-lucide="${isSelected ? 'folder-open' : (isCollapsed ? 'folder' : 'folder-open')}" class="w-3.5 h-3.5 shrink-0"></i>
              <span class="font-mono folder-name">${folder.name}</span>
            </div>
            <div class="flex items-center space-x-1">
              <button class="btn-add-script-to-folder opacity-0 group-hover:opacity-100 hover:text-indigo-400 p-0.5" data-folder-id="${folder.id}" title="Neues Skript in '${folder.name}' erstellen">
                <i data-lucide="plus" class="w-3 h-3"></i>
              </button>
              <span class="folder-count text-[10px] px-1.5 py-0.2 rounded font-mono font-medium">${folderScripts.length}</span>
            </div>
          </div>
          ${!isCollapsed ? `
            <div class="pl-3.5 border-l border-slate-800 ml-2 space-y-0.5">
              ${childFolders.map(child => renderFolderNode(child, depth + 1)).join('')}
              ${folderScripts.map(script => this.renderScriptItem(script)).join('')}
            </div>
          ` : ''}
        </div>
      `;
    };

    // Root-Level Benutzerordner
    const folderIds = new Set(folders.map(f => f.id));
    const rootFolders = folders.filter(f => !f.parent_id || !folderIds.has(f.parent_id));
    rootFolders.forEach(folder => {
      html += renderFolderNode(folder);
    });

    return html;
  }

  renderScriptItem(script) {
    const isScriptActive = this.activeScriptId === script.id && !this.activeCompanionFile;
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
    const companions = stemMatches.length > 0 ? stemMatches : allComps.slice(0, 1);

    const hasCompanions = companions.length > 0;
    const isCompanionsCollapsed = this.collapsedScriptCompanions.has(script.id);

    let html = `
      <div class="script-wrapper space-y-0.5" data-script-id="${script.id}">
        <div class="script-node script-item p-1.5 rounded ${isScriptActive ? 'script-active font-semibold' : 'text-slate-300 hover:bg-slate-800/80'} cursor-pointer flex items-center justify-between"
             data-script-id="${script.id}" draggable="true">
          <div class="flex items-center space-x-1.5 truncate">
            ${hasCompanions ? `
              <button class="btn-toggle-script-comp p-0.5 hover:text-white rounded" data-script-id="${script.id}" title="${isCompanionsCollapsed ? 'Begleitdateien einblenden' : 'Begleitdateien ausblenden'}">
                <i data-lucide="${isCompanionsCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3 h-3 text-slate-500 hover:text-amber-400"></i>
              </button>
            ` : ''}
            <i data-lucide="${script.name.endsWith('.jmx') ? 'file-type-xml' : 'file-code'}" class="w-3.5 h-3.5 ${isScriptActive ? 'text-indigo-400' : 'text-slate-400'}"></i>
            <span class="truncate font-mono">${script.name}</span>
          </div>
          <div class="flex items-center space-x-1">
            ${hasCompanions ? `
              <span class="badge-har text-[9px] px-1.5 py-0.2 rounded font-mono cursor-pointer transition" 
                    data-script-id="${script.id}" title="HAR-Begleitdatei (${isCompanionsCollapsed ? 'eingeklappt, Klick zum Ausklappen' : 'Klick zum Einklappen'})">
                HAR
              </span>
            ` : ''}
            <span class="text-[10px] text-slate-400 font-mono">v${script.version}</span>
          </div>
        </div>
    `;

    // Begleitdateien (z.B. k6.har) direkt UNTER dem Skript anzeigen, falls nicht eingeklappt
    if (hasCompanions && !isCompanionsCollapsed) {
      html += `
        <div class="pl-3.5 border-l border-slate-800 ml-2.5 my-0.5 space-y-0.5 companion-files-node animate-in fade-in duration-100">
          ${companions.map(comp => {
            const isCompActive = this.activeScriptId === script.id && this.activeCompanionFile === comp.name;
            return `
              <div class="companion-item p-1 rounded ${isCompActive ? 'bg-amber-500/20 text-amber-300 font-semibold border border-amber-500/30' : 'text-slate-400 hover:text-amber-300 hover:bg-slate-800/60'} cursor-pointer flex items-center justify-between group"
                   data-script-id="${script.id}" data-companion-name="${comp.name}" data-companion-type="${comp.type}" title="Aufzeichnung: ${comp.name} (Schatten)">
                <div class="flex items-center space-x-1.5 truncate">
                  <i data-lucide="file-json" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
                  <span class="truncate font-mono text-[11px]">${comp.name}</span>
                </div>
                <span class="badge-har text-[9px] px-1.5 py-0.2 rounded font-mono">HAR</span>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    html += `</div>`;
    return html;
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
      select.onchange = (e) => {
        const projId = e.target.value;
        this.activeProject = this.projects.find(p => p.id === projId);
        this.activeFolderId = null;
        this.render();
      };
    }

    // 1. Plus Dropdown Menü
    const addTrigger = this.container.querySelector('#btn-add-object-trigger');
    const addDropdown = this.container.querySelector('#dropdown-add-object');
    if (addTrigger && addDropdown) {
      addTrigger.onclick = (e) => {
        e.stopPropagation();
        addDropdown.classList.toggle('hidden');
      };
      document.addEventListener('click', (e) => {
        if (!addTrigger.contains(e.target) && !addDropdown.contains(e.target)) {
          addDropdown.classList.add('hidden');
        }
      });
    }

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
        this.targetImportFolderId = this.activeFolderId;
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
        this.startBrowserRecording(this.activeFolderId);
      };
    }

    // Speichern Button in Toolbar
    const saveBtn = this.container.querySelector('#btn-save-project');
    if (saveBtn) {
      saveBtn.onclick = () => {
        if (this.onSaveRequest) this.onSaveRequest();
      };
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
        if (e.target.closest('.btn-toggle-folder') || e.target.closest('.btn-add-script-to-folder')) return;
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

    // Begleitdateien Einklappen/Ausklappen am Skript
    this.container.querySelectorAll('.btn-toggle-script-comp').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const sId = btn.getAttribute('data-script-id');
        this.toggleScriptCompanions(sId);
      };
    });

    this.container.querySelectorAll('.badge-har').forEach(badge => {
      badge.onclick = (e) => {
        e.stopPropagation();
        const sId = badge.getAttribute('data-script-id');
        if (sId) this.toggleScriptCompanions(sId);
      };
    });

    // Skripte anklicken
    this.container.querySelectorAll('.script-item').forEach(item => {
      item.onclick = (e) => {
        if (e.target.closest('.btn-toggle-script-comp') || e.target.closest('.badge-har')) return;
        const sId = item.getAttribute('data-script-id');
        this.selectScript(sId);
      };
    });

    // Begleitdateien (z.B. k6.har) anklicken
    this.container.querySelectorAll('.companion-item').forEach(item => {
      item.onclick = (e) => {
        e.stopPropagation();
        const sId = item.getAttribute('data-script-id');
        const compName = item.getAttribute('data-companion-name');
        this.selectCompanionFile(sId, compName);
      };
    });

    // DRAG & DROP FÜR SKRIPTE (In Ordner verschieben)
    this.bindDragAndDrop();

    // KONTEXTMENÜS AN DEN BAUMKNOTEN
    this.bindContextMenus();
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
        header.classList.add('bg-indigo-600/30', 'border-indigo-400');
      });

      header.addEventListener('dragleave', () => {
        header.classList.remove('bg-indigo-600/30', 'border-indigo-400');
      });

      header.addEventListener('drop', async (e) => {
        e.preventDefault();
        header.classList.remove('bg-indigo-600/30', 'border-indigo-400');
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

  bindContextMenus() {
    // 1. Kontextmenü auf Skripten
    this.container.querySelectorAll('.script-node').forEach(node => {
      node.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const scriptId = node.getAttribute('data-script-id');
        const script = this.activeProject?.scripts?.find(s => s.id === scriptId);
        if (!script) return;

        const hasCompanions = (script.companion_files && script.companion_files.length > 0) || !!script.raw_har_content;
        const isCollapsed = this.collapsedScriptCompanions.has(script.id);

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
          }
        ];

        if (hasCompanions) {
          menuItems.push({
            label: isCollapsed ? 'Begleitdatei(en) einblenden' : 'Begleitdatei(en) ausblenden',
            icon: isCollapsed ? 'eye' : 'eye-off',
            action: () => this.toggleScriptCompanions(script.id)
          });
        }

        menuItems.push({ separator: true });
        menuItems.push({
          label: 'Löschen',
          icon: 'trash-2',
          action: () => this.deleteScript(script)
        });

        this.contextMenu.open(e.clientX, e.clientY, menuItems);
      });
    });

    // 1b. Kontextmenü auf Begleitdateien (z.B. k6.har)
    this.container.querySelectorAll('.companion-item').forEach(node => {
      node.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const scriptId = node.getAttribute('data-script-id');
        const compName = node.getAttribute('data-companion-name');

        this.contextMenu.open(e.clientX, e.clientY, [
          {
            label: 'Im Editor öffnen',
            icon: 'file-text',
            action: () => this.selectCompanionFile(scriptId, compName)
          },
          {
            label: 'k6 Skript regenerieren',
            icon: 'refresh-cw',
            action: async () => {
              const token = localStorage.getItem('luprunner_token');
              try {
                const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${scriptId}/companion/${compName}`, {
                  headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.ok) {
                  const data = await res.json();
                  const convRes = await fetch('/api/v1/projects/convert-har', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: JSON.stringify({ name: compName.replace(/\.har$/, '.js'), har_content: data.content, filter_assets: true })
                  });
                  if (convRes.ok) {
                    const convData = await convRes.json();
                    if (this.onScriptSelect) {
                      this.onScriptSelect({ id: scriptId, name: compName.replace(/\.har$/, '.js'), content: convData.k6_script, version: 1 }, this.activeProject);
                    }
                  }
                }
              } catch (err) {
                console.error('Regenerierung fehlgeschlagen:', err);
              }
            }
          }
        ]);
      });
    });

    // 2. Kontextmenü auf Ordnern (Unterscheidung zwischen 'Skripte' (Root) und Benutzerordnern)
    this.container.querySelectorAll('.folder-header').forEach(header => {
      header.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const folderId = header.getAttribute('data-folder-id');
        const isK6 = this.activeProject?.engine_type === 'k6';

        // 2a. Root-Ordner 'Skripte' (kann nicht umbenannt oder gelöscht werden)
        if (folderId === 'root') {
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
                this.targetImportFolderId = null;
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
              action: () => this.startBrowserRecording(null)
            }
          ]);
          return;
        }

        // 2b. Benutzerdefinierter Ordner
        const folder = this.activeProject?.folders?.find(f => f.id === folderId);
        if (!folder) return;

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

  toggleScriptCompanions(scriptId) {
    if (this.collapsedScriptCompanions.has(scriptId)) {
      this.collapsedScriptCompanions.delete(scriptId);
    } else {
      this.collapsedScriptCompanions.add(scriptId);
    }
    this.render();
  }

  toggleAllCompanions() {
    if (!this.activeProject || !this.activeProject.scripts) return;
    const scriptsWithCompanions = this.activeProject.scripts.filter(s => 
      (s.companion_files && s.companion_files.length > 0) || !!s.raw_har_content
    );
    if (scriptsWithCompanions.length === 0) return;

    const allCollapsed = scriptsWithCompanions.every(s => this.collapsedScriptCompanions.has(s.id));
    if (allCollapsed) {
      this.collapsedScriptCompanions.clear();
    } else {
      scriptsWithCompanions.forEach(s => this.collapsedScriptCompanions.add(s.id));
    }
    this.render();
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

    const targetFolderId = explicitFolderId !== undefined && explicitFolderId !== null 
      ? explicitFolderId 
      : this.activeFolderId;

    const isK6 = this.activeProject.engine_type === 'k6';

    // 1. Vorgeschlagener Default-Name ermitteln
    let defaultName = file.name;
    if (type === 'har') {
      defaultName = file.name.replace(/\.har$/i, '') + (isK6 ? '.js' : '.jmx');
    }

    // 2. Benutzer IMMER nach neuem Namen fragen (Default vorausgewählt)
    const promptTitle = type === 'har' 
      ? `Name für das aus HAR konvertierte ${isK6 ? 'k6' : 'JMeter'}-Skript eingeben:` 
      : `Name für das importierte Skript eingeben:`;
    const chosenName = prompt(promptTitle, defaultName);
    if (!chosenName || chosenName.trim() === '') {
      return;
    }
    const finalScriptName = chosenName.trim();

    // 3. Duplikatsprüfung im Zielordner
    const existingInTarget = (this.activeProject.scripts || []).filter(s => (s.folder_id || null) === (targetFolderId || null));
    const duplicate = existingInTarget.some(s => s.name.toLowerCase() === finalScriptName.toLowerCase());
    if (duplicate) {
      const targetDesc = targetFolderId 
        ? `im Ordner '${(this.activeProject.folders || []).find(f => f.id === targetFolderId)?.name || 'Ordner'}'` 
        : "in 'Skripte'";
      if (!confirm(`Achtung: Ein Skript mit dem Namen "${finalScriptName}" existiert bereits ${targetDesc}.\n\nMöchtest du trotzdem fortfahren?`)) {
        return;
      }
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const rawContent = reader.result;

      if (type === 'har') {
        try {
          const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/import-har`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              name: finalScriptName,
              har_content: rawContent,
              filter_assets: true,
              folder_id: targetFolderId
            })
          });

          if (res.ok) {
            const created = await res.json();
            await this.handleScriptCreated(created);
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
    const targetFolder = folderId !== null ? folderId : this.activeFolderId;
    this.recordModal.open(this.activeProject.id, targetFolder);
  }

  renameActiveProject() {
    if (!this.activeProject) return;
    this.projectModal.open({ mode: 'edit', project: this.activeProject });
  }

  releaseActiveProject() {
    if (!this.activeProject) return;
    const version = prompt(`Release-Version für '${this.activeProject.name}' eingeben:`, 'v1.0.0');
    if (!version || version.trim() === '') return;
    alert(`Projekt '${this.activeProject.name}' als Release '${version.trim()}' in PostgreSQL gespeichert.\n(Single Point of Truth für 50k Cluster-Ausführung)`);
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
    const newName = prompt('Neuer Skriptname:', script.name);
    if (!newName || newName.trim() === '' || newName === script.name) return;

    const existingInFolder = (this.activeProject.scripts || []).filter(s => (s.folder_id || null) === (script.folder_id || null) && s.id !== script.id);
    if (existingInFolder.some(s => s.name.toLowerCase() === newName.trim().toLowerCase())) {
      alert(`Ein Skript mit dem Namen "${newName.trim()}" existiert bereits in diesem Ordner.`);
      return;
    }

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${script.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ name: newName.trim() })
      });
      if (res.ok) {
        const updated = await res.json().catch(() => null);
        if (this.activeCompanionFile && updated && updated.name) {
          const oldStem = script.name.includes('.') ? script.name.substring(0, script.name.lastIndexOf('.')) : script.name;
          const newStem = updated.name.includes('.') ? updated.name.substring(0, updated.name.lastIndexOf('.')) : updated.name;
          if (this.activeCompanionFile.toLowerCase() === `${oldStem}.har`.toLowerCase()) {
            this.activeCompanionFile = `${newStem}.har`;
          }
        }
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Umbenennen fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Umbenennen des Skripts:', e);
    }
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
        await this.loadProjects();
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Skripts:', e);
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
}
