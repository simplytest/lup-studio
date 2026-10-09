/**
 * Modal zum Anlegen einer neuen Datei oder eines neuen Ordners
 */

export class NewItemModal {
  constructor(onCreated) {
    this.onCreated = onCreated;
  }

  open(type = 'script', projectId, folderId = null, engineType = 'k6') {
    this.close();
    this.type = type; // 'script' oder 'folder'
    this.projectId = projectId;
    this.folderId = folderId;

    const isScript = type === 'script';
    const title = isScript ? 'Neues Lasttest-Skript anlegen' : 'Neuen Ordner anlegen';
    const defaultPlaceholder = isScript 
      ? (engineType === 'jmeter' ? 'user_login.jmx' : 'user_login.js')
      : 'z. B. api_scenarios';

    const modal = document.createElement('div');
    modal.id = 'modal-new-item';
    modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    modal.innerHTML = `
      <div class="panel max-w-xs w-full shadow-2xl overflow-hidden text-xs select-none">
        <div class="panel-header">
          <div class="flex items-center space-x-2">
            <i data-lucide="${isScript ? 'file-plus' : 'folder-plus'}" class="w-4 h-4 text-indigo-400"></i>
            <span class="modal-title font-bold text-slate-200">${title}</span>
          </div>
          <button id="btn-close-new-item" class="btn btn-icon">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="panel-body space-y-3">
          <div id="new-item-error-box" class="hidden p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px]"></div>
          <div>
            <label class="text-slate-300 block mb-1 font-medium">${isScript ? 'Skriptname:' : 'Ordnername:'}</label>
            <input type="text" id="new-item-name" placeholder="${defaultPlaceholder}" class="field">
          </div>
        </div>

        <div class="panel-footer">
          <button id="btn-cancel-new-item" class="btn btn-secondary">
            Abbrechen
          </button>
          <button id="btn-submit-new-item" class="btn btn-primary">
            <span>Erstellen</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();

    modal.querySelector('#btn-close-new-item').onclick = () => this.close();
    modal.querySelector('#btn-cancel-new-item').onclick = () => this.close();
    modal.querySelector('#btn-submit-new-item').onclick = () => this.submit();
  }

  close() {
    const existing = document.getElementById('modal-new-item');
    if (existing) existing.remove();
  }

  async submit() {
    const errorBox = document.getElementById('new-item-error-box');
    errorBox.classList.add('hidden');
    const name = document.getElementById('new-item-name').value.trim();

    if (!name) {
      errorBox.textContent = 'Bitte einen Namen eingeben.';
      errorBox.classList.remove('hidden');
      return;
    }

    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      let endpoint = `/api/v1/projects/${this.projectId}/scripts`;
      let payload = { name, folder_id: this.folderId, content: '// luprunner script\n' };

      if (this.type === 'folder') {
        endpoint = `/api/v1/projects/${this.projectId}/folders`;
        payload = { name, parent_id: this.folderId };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Fehler beim Erstellen.');
      }

      this.close();
      if (this.onCreated) {
        this.onCreated(data, this.type);
      }
    } catch (e) {
      errorBox.textContent = e.message;
      errorBox.classList.remove('hidden');
    }
  }
}
