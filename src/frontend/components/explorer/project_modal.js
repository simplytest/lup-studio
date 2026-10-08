/**
 * Modal zum Anlegen und Bearbeiten eines Projekts (k6 oder JMeter)
 * Unterstützt 'create'- und 'edit'-Modus inklusive Icon-Auswahl
 */

export class ProjectModal {
  constructor(onProjectCreated, onProjectUpdated) {
    this.onProjectCreated = onProjectCreated;
    this.onProjectUpdated = onProjectUpdated;
    this.availableIcons = ['⚡', '🛒', '🏦', '🚀', '📦', '🌐', '🔒', '📊', '☕', '⚙️', '🎯', '🔥'];
    this.selectedIcon = '⚡';
    this.isCustomIconSelected = false;
    this.mode = 'create'; // 'create' oder 'edit'
    this.editingProject = null;
  }

  open(options = {}) {
    this.close();

    // Ermittle Modus und Daten
    if (typeof options === 'string') {
      // Rückwärtskompatibilität: falls nur ein String übergeben wurde
      this.mode = 'create';
      this.editingProject = null;
      this.defaultWorkspacePath = options;
    } else {
      this.mode = options.mode || 'create';
      this.editingProject = options.project || null;
      this.defaultWorkspacePath = options.defaultWorkspacePath || '';
    }

    const isEdit = this.mode === 'edit' && this.editingProject;

    if (isEdit) {
      this.selectedIcon = this.editingProject.config_json?.icon || (this.editingProject.engine_type === 'k6' ? '⚡' : '☕');
      this.isCustomIconSelected = true;
    } else {
      this.selectedIcon = '⚡';
      this.isCustomIconSelected = false;
    }

    const modal = document.createElement('div');
    modal.id = 'modal-project-create';
    modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    modal.innerHTML = `
      <div class="bg-[#18181b] border border-[#27272a] rounded-xl max-w-sm w-full shadow-2xl overflow-hidden text-xs select-none">
        <!-- HEADER -->
        <div class="modal-header p-4 border-b border-[#27272a] flex items-center justify-between bg-[#141418]">
          <div class="flex items-center space-x-2">
            <i data-lucide="${isEdit ? 'edit-3' : 'folder-plus'}" class="w-4 h-4 ${isEdit ? 'text-indigo-400' : 'text-emerald-400'}"></i>
            <span class="modal-title font-bold text-slate-200">${isEdit ? 'Projekt bearbeiten / umbenennen' : 'Neues Lasttest-Projekt anlegen'}</span>
          </div>
          <button id="btn-close-project-modal" class="text-slate-400 hover:text-white modal-close-btn">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- FORM CONTENT -->
        <div class="p-5 space-y-3.5">
          <div id="project-error-box" class="hidden p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px]"></div>

          <!-- PROJEKTNAME & ICON AUSWAHL -->
          <div>
            <label class="text-slate-300 block mb-1 font-medium">Projekt-Icon & Name:</label>
            <div class="flex items-center space-x-2">
              <div class="relative">
                <button type="button" id="btn-project-icon-picker" class="w-9 h-8 bg-[#1e1e26] hover:bg-[#27272a] border border-[#27272a] rounded flex items-center justify-center text-base focus:outline-none focus:border-indigo-500 shadow-sm transition" title="Icon auswählen">
                  <span id="selected-icon-display">${this.selectedIcon}</span>
                </button>
                <!-- ICON PALETTE POPOVER -->
                <div id="icon-palette-popover" class="hidden absolute top-10 left-0 bg-[#18181b] border border-[#27272a] rounded-lg shadow-2xl p-2 z-50 grid grid-cols-4 gap-1.5 w-44">
                  ${this.availableIcons.map(ic => `
                    <button type="button" class="btn-palette-icon p-1.5 rounded hover:bg-indigo-600/30 hover:border-indigo-500/50 border border-transparent text-base flex items-center justify-center transition" data-icon="${ic}">
                      ${ic}
                    </button>
                  `).join('')}
                </div>
              </div>
              <input type="text" id="proj-name" value="${isEdit ? this.escapeHtml(this.editingProject.name) : ''}" placeholder="z. B. Checkout API" class="flex-1 bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
            </div>
          </div>

          <!-- ENGINE AUSWAHL (im Edit-Modus fixiert) -->
          <div>
            <label class="text-slate-300 block mb-1 font-medium">Lasttest-Engine:</label>
            ${isEdit ? `
              <div class="disabled-engine-box w-full bg-[#1e1e26]/50 border border-[#27272a] rounded px-3 py-1.5 text-slate-400 flex items-center justify-between">
                <span>${this.editingProject.engine_type === 'k6' ? 'Grafana k6 (Modern JavaScript / 50k VUs)' : 'Apache JMeter (Legacy XML / .jmx)'}</span>
                <span class="engine-badge text-[10px] bg-slate-800 px-1.5 py-0.5 rounded uppercase font-mono">${this.editingProject.engine_type}</span>
              </div>
            ` : `
              <select id="proj-engine" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500">
                <option value="k6">Grafana k6 (Modern JavaScript / 50k VUs)</option>
                <option value="jmeter">Apache JMeter (Legacy XML / .jmx)</option>
              </select>
            `}
          </div>

          <!-- BESCHREIBUNG -->
          <div>
            <label class="text-slate-300 block mb-1 font-medium">Beschreibung (optional):</label>
            <textarea id="proj-desc" rows="2" placeholder="Kurze Beschreibung des Lastszenarios" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500 resize-none">${isEdit ? this.escapeHtml(this.editingProject.description || '') : ''}</textarea>
          </div>

          <!-- WORKSPACE PFAD -->
          ${isEdit ? `
            <div>
              <label class="text-slate-400 block mb-1 font-medium">Lokaler Git-Pfad auf Festplatte:</label>
              <div class="font-mono git-path-display bg-[#141418] px-2 py-1.5 rounded text-slate-300 border border-[#27272a] text-[11px] truncate" title="${this.editingProject.config_json?.local_disk_path || ''}">
                ${this.editingProject.config_json?.local_disk_path || 'Nicht hinterlegt'}
              </div>
            </div>
          ` : `
            <div>
              <label class="text-slate-300 block mb-1 font-medium">Workspace-Verzeichnis (Festplatte):</label>
              <input type="text" id="proj-workspace" value="${this.defaultWorkspacePath || '~/.luprunner/workspaces'}" placeholder="~/.luprunner/workspaces" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-300 font-mono text-[11px] focus:outline-none focus:border-indigo-500">
              <span class="text-[10px] text-slate-500 mt-0.5 block">Basispfad, in dem der Projektordner und das Git-Repo angelegt werden.</span>
            </div>

            <div class="info-box-git p-2.5 rounded bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400 space-y-1">
              <div class="flex items-center space-x-1.5 text-indigo-400 font-semibold">
                <i data-lucide="git-branch" class="w-3.5 h-3.5"></i>
                <span>Automatische Git-Initialisierung</span>
              </div>
              <div class="info-box-git-desc">Erstellt einen physischen Ordner mit <code class="text-slate-300">git init -b main</code>, starter-Skript und initialem Commit auf Ihrer Festplatte.</div>
            </div>
          `}
        </div>

        <!-- FOOTER -->
        <div class="modal-footer p-3 bg-[#141418] border-t border-[#27272a] flex justify-end space-x-2">
          <button id="btn-cancel-project" class="btn-modal-cancel px-3 py-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800">
            Abbrechen
          </button>
          <button id="btn-submit-project" class="px-4 py-1.5 ${isEdit ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-emerald-600 hover:bg-emerald-500'} text-white font-semibold rounded shadow transition flex items-center space-x-1.5 cursor-pointer">
            <span>${isEdit ? 'Änderungen speichern' : 'Projekt initialisieren'}</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();

    // Event Handler
    modal.querySelector('#btn-close-project-modal').onclick = () => this.close();
    modal.querySelector('#btn-cancel-project').onclick = () => this.close();
    modal.querySelector('#btn-submit-project').onclick = () => this.submit();

    // Icon Picker Events
    const iconBtn = modal.querySelector('#btn-project-icon-picker');
    const iconPopover = modal.querySelector('#icon-palette-popover');
    const iconDisplay = modal.querySelector('#selected-icon-display');

    iconBtn.onclick = (e) => {
      e.stopPropagation();
      iconPopover.classList.toggle('hidden');
    };

    modal.querySelectorAll('.btn-palette-icon').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.selectedIcon = btn.getAttribute('data-icon');
        this.isCustomIconSelected = true;
        iconDisplay.textContent = this.selectedIcon;
        iconPopover.classList.add('hidden');
      };
    });

    const engineSelect = modal.querySelector('#proj-engine');
    if (engineSelect) {
      engineSelect.onchange = () => {
        if (!this.isCustomIconSelected) {
          this.selectedIcon = engineSelect.value === 'jmeter' ? '☕' : '⚡';
          iconDisplay.textContent = this.selectedIcon;
        }
      };
    }

    // Schließen bei Klick außerhalb des Icon-Popovers
    modal.addEventListener('click', (e) => {
      if (!iconPopover.contains(e.target) && e.target !== iconBtn) {
        iconPopover.classList.add('hidden');
      }
    });
  }

  escapeHtml(str) {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  close() {
    const existing = document.getElementById('modal-project-create');
    if (existing) existing.remove();
  }

  async submit() {
    const errorBox = document.getElementById('project-error-box');
    errorBox.classList.add('hidden');
    const name = document.getElementById('proj-name').value.trim();
    const description = document.getElementById('proj-desc').value.trim();

    if (!name) {
      errorBox.textContent = 'Bitte einen Projektnamen eingeben.';
      errorBox.classList.remove('hidden');
      return;
    }

    const token = localStorage.getItem('luprunner_token');
    if (!token) {
      errorBox.textContent = 'Bitte zuerst anmelden.';
      errorBox.classList.remove('hidden');
      return;
    }

    const submitBtn = document.getElementById('btn-submit-project');
    submitBtn.disabled = true;

    // 1. EDIT-MODUS
    if (this.mode === 'edit' && this.editingProject) {
      submitBtn.textContent = 'Speichere Projekt...';
      try {
        const res = await fetch(`/api/v1/projects/${this.editingProject.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            name,
            description,
            icon: this.selectedIcon
          })
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || 'Fehler beim Aktualisieren des Projekts.');
        }

        this.close();
        if (this.onProjectUpdated) {
          this.onProjectUpdated(data);
        }
      } catch (e) {
        errorBox.textContent = e.message;
        errorBox.classList.remove('hidden');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Änderungen speichern';
      }
      return;
    }

    // 2. CREATE-MODUS
    submitBtn.textContent = 'Erstelle Git-Repo & DB-Eintrag...';
    const engine_type = document.getElementById('proj-engine').value;
    const workspace_path = document.getElementById('proj-workspace').value.trim();

    try {
      const res = await fetch('/api/v1/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name,
          engine_type,
          description,
          icon: this.selectedIcon,
          workspace_path: workspace_path || null
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Erstellen des Projekts fehlgeschlagen.');
      }

      this.close();
      if (this.onProjectCreated) {
        this.onProjectCreated(data);
      }
    } catch (e) {
      errorBox.textContent = e.message;
      errorBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Projekt initialisieren';
    }
  }
}
