/**
 * Explorer Komponente (Dateibaum, Ordner & Skripte)
 * Anbindung an die PostgreSQL REST-API & Git-Workspace
 */

import { ProjectModal } from './project_modal.js';
import { NewItemModal } from './new_item_modal.js';

export class Explorer {
  constructor(onScriptSelect) {
    this.onScriptSelect = onScriptSelect;
    this.projects = [];
    this.activeProject = null;
    this.activeScriptId = null;

    this.projectModal = new ProjectModal((newProj) => this.handleProjectCreated(newProj));
    this.newItemModal = new NewItemModal(() => this.reloadProjects());
  }

  async loadProjects() {
    const token = localStorage.getItem('luprunner_token');
    if (!token) {
      this.projects = [];
      this.activeProject = null;
      this.renderTree();
      return;
    }

    try {
      const res = await fetch('/api/v1/projects', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.projects = await res.json();
        if (this.projects.length > 0) {
          // Behalte aktives Projekt oder nimm das erste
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

    this.container.innerHTML = `
      <div class="w-64 bg-[#1a1a20] border-r border-[#27272a] flex flex-col h-full select-none shrink-0 text-xs">
        <!-- PROJEKT HEADER & TOOLBAR -->
        <div class="p-2.5 border-b border-[#27272a] space-y-2 bg-[#141418]">
          <div class="flex items-center justify-between text-slate-400">
            <span class="font-bold uppercase tracking-wider text-[10px] text-slate-500">Projekt</span>
            <!-- Kompakte Icon Toolbar -->
            <div class="flex items-center space-x-1">
              <button id="btn-create-project" class="p-1 hover:text-white rounded hover:bg-slate-800 transition" title="Neues Projekt anlegen (k6 oder JMeter)">
                <i data-lucide="folder-plus" class="w-3.5 h-3.5 text-emerald-400"></i>
              </button>
              ${hasProjects ? `
                <button id="btn-add-script" class="p-1 hover:text-white rounded hover:bg-slate-800 transition" title="Neues Skript hinzufügen">
                  <i data-lucide="file-plus" class="w-3.5 h-3.5 text-indigo-400"></i>
                </button>
                <button id="btn-add-folder" class="p-1 hover:text-white rounded hover:bg-slate-800 transition" title="Neuen Ordner hinzufügen">
                  <i data-lucide="folder" class="w-3.5 h-3.5 text-amber-400"></i>
                </button>
                <button id="btn-delete-project" class="p-1 hover:text-rose-400 rounded hover:bg-slate-800 transition" title="Projekt löschen">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5 text-slate-500 hover:text-rose-400"></i>
                </button>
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

    const headerTitle = document.getElementById('header-project-title');
    if (headerTitle) {
      if (this.activeProject) {
        const icon = this.activeProject.config_json?.icon || (this.activeProject.engine_type === 'k6' ? '⚡' : '☕');
        headerTitle.textContent = `${icon} ${this.activeProject.name} (${this.activeProject.engine_type})`;
      } else {
        headerTitle.textContent = 'Kein Projekt geöffnet';
      }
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

    // 1. Ordner rendern
    folders.forEach(folder => {
      const folderScripts = scripts.filter(s => s.folder_id === folder.id);
      html += `
        <div class="space-y-0.5" data-folder-id="${folder.id}">
          <div class="group px-2 py-1 rounded text-slate-300 hover:bg-slate-800/60 cursor-pointer flex items-center justify-between">
            <div class="flex items-center space-x-1.5 truncate">
              <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
              <i data-lucide="folder" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
              <span class="font-mono font-semibold">${folder.name}</span>
            </div>
            <div class="flex items-center space-x-1">
              <button class="btn-add-script-to-folder opacity-0 group-hover:opacity-100 hover:text-indigo-400 p-0.5" data-folder-id="${folder.id}" title="Skript in '${folder.name}' erstellen">
                <i data-lucide="plus" class="w-3 h-3"></i>
              </button>
              <span class="text-[10px] bg-slate-900 border border-slate-800 px-1 rounded text-slate-400">${folderScripts.length}</span>
            </div>
          </div>
          <div class="pl-4 border-l border-slate-800 ml-2 space-y-0.5">
            ${folderScripts.map(script => this.renderScriptItem(script)).join('')}
          </div>
        </div>
      `;
    });

    // 2. Root Skripte rendern
    rootScripts.forEach(script => {
      html += this.renderScriptItem(script);
    });

    if (folders.length === 0 && rootScripts.length === 0) {
      html += `
        <div class="p-3 text-center text-slate-500 text-[11px]">
          Ordner ist leer. Klicke oben auf <i data-lucide="file-plus" class="w-3 h-3 inline text-indigo-400"></i> um ein Skript zu erstellen.
        </div>
      `;
    }

    return html;
  }

  renderScriptItem(script) {
    const isActive = this.activeScriptId === script.id;
    return `
      <div class="script-item p-1.5 rounded ${isActive ? 'bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 font-semibold' : 'text-slate-300 hover:bg-slate-800/80'} cursor-pointer flex items-center justify-between"
           data-script-id="${script.id}">
        <div class="flex items-center space-x-1.5 truncate">
          <i data-lucide="file-code" class="w-3.5 h-3.5 ${isActive ? 'text-indigo-400' : 'text-slate-400'}"></i>
          <span class="truncate">${script.name}</span>
        </div>
        <span class="text-[10px] text-slate-500 font-mono">v${script.version}</span>
      </div>
    `;
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  bindEvents() {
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
        this.render();
      };
    }

    const addScriptBtn = this.container.querySelector('#btn-add-script');
    if (addScriptBtn && this.activeProject) {
      addScriptBtn.onclick = () => this.newItemModal.open('script', this.activeProject.id, null, this.activeProject.engine_type);
    }

    const addFolderBtn = this.container.querySelector('#btn-add-folder');
    if (addFolderBtn && this.activeProject) {
      addFolderBtn.onclick = () => this.newItemModal.open('folder', this.activeProject.id);
    }

    const deleteBtn = this.container.querySelector('#btn-delete-project');
    if (deleteBtn && this.activeProject) {
      deleteBtn.onclick = () => this.deleteActiveProject();
    }

    // Skript in Ordner erstellen
    this.container.querySelectorAll('.btn-add-script-to-folder').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const fId = btn.getAttribute('data-folder-id');
        this.newItemModal.open('script', this.activeProject.id, fId, this.activeProject.engine_type);
      };
    });

    // Skripte anklicken
    this.container.querySelectorAll('.script-item').forEach(item => {
      item.onclick = () => {
        const sId = item.getAttribute('data-script-id');
        this.selectScript(sId);
      };
    });
  }

  selectScript(scriptId) {
    this.activeScriptId = scriptId;
    if (this.activeProject && this.activeProject.scripts) {
      const script = this.activeProject.scripts.find(s => s.id === scriptId);
      if (script && this.onScriptSelect) {
        this.onScriptSelect(script, this.activeProject);
      }
    }
    this.render();
  }

  handleProjectCreated(newProject) {
    this.projects.unshift(newProject);
    this.activeProject = newProject;
    this.render();
    if (newProject.scripts && newProject.scripts.length > 0) {
      this.selectScript(newProject.scripts[0].id);
    }
  }

  async reloadProjects() {
    await this.loadProjects();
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
        await this.loadProjects();
      }
    } catch (e) {
      console.error('Fehler beim Löschen:', e);
    }
  }
}
