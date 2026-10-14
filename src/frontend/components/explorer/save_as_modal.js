/**
 * Save As Modal Komponente für luprunner Studio
 * Ermöglicht das Speichern von Skripten und HAR-Dateien unter einem neuen Namen
 * und optional in einem anderen Zielordner.
 */

import { renderSaveAsModalTemplate } from './save_as_modal.template.js';

export class SaveAsModal {
  constructor(onSaved) {
    this.onSaved = onSaved;
    this.project = null;
    this.script = null;
    this.currentContent = null;
  }

  open({ project, script, currentContent = null }) {
    this.close();
    if (!project || !script) return;

    this.project = project;
    this.script = script;
    this.currentContent = currentContent;

    const isHar = (script.name || '').toLowerCase().endsWith('.har');
    const dotIdx = script.name.lastIndexOf('.');
    const prefix = dotIdx !== -1 ? script.name.substring(0, dotIdx) : script.name;
    const ext = dotIdx !== -1 ? script.name.substring(dotIdx) : '';
    const suggestedName = `${prefix}_copy${ext}`;

    const folders = this.project.folders || [];
    let defaultFolderId = script.folder_id || '';
    if (isHar && !defaultFolderId) {
      const recFolder = folders.find(f => (f.name || '').toLowerCase() === 'recordings');
      if (recFolder) defaultFolderId = recFolder.id;
    }

    const modal = document.createElement('div');
    modal.id = 'modal-save-as';
    modal.className = 'fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    modal.innerHTML = renderSaveAsModalTemplate({
      isHar,
      suggestedName,
      defaultFolderId,
      folders
    });

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();

    const nameInput = modal.querySelector('#save-as-name-input');
    if (nameInput) {
      nameInput.focus();
      const dot = nameInput.value.lastIndexOf('.');
      if (dot > 0) {
        nameInput.setSelectionRange(0, dot);
      } else {
        nameInput.select();
      }
    }

    modal.querySelector('#btn-close-save-as')?.addEventListener('click', () => this.close());
    modal.querySelector('#btn-cancel-save-as')?.addEventListener('click', () => this.close());
    modal.querySelector('#btn-submit-save-as')?.addEventListener('click', () => this.submit());

    nameInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.submit();
      } else if (e.key === 'Escape') {
        this.close();
      }
    });
  }

  close() {
    const existing = document.getElementById('modal-save-as');
    if (existing) existing.remove();
  }

  showError(msg) {
    const errorBox = document.getElementById('save-as-error-box');
    const errorText = document.getElementById('save-as-error-text');
    if (errorBox && errorText) {
      let cleanMsg = msg;
      if (typeof msg === 'object' && msg !== null) {
        if (Array.isArray(msg.detail)) {
          cleanMsg = msg.detail.map(d => d.msg || (typeof d === 'string' ? d : JSON.stringify(d))).join(', ');
        } else if (msg.detail) {
          cleanMsg = typeof msg.detail === 'string' ? msg.detail : JSON.stringify(msg.detail);
        } else if (msg.message) {
          cleanMsg = msg.message;
        }
      }
      errorText.textContent = cleanMsg || 'Unbekannter Fehler beim Speichern.';
      errorBox.classList.remove('hidden');
    }
  }

  async submit() {
    const nameInput = document.getElementById('save-as-name-input');
    const folderSelect = document.getElementById('save-as-folder-select');
    if (!nameInput) return;

    let newName = nameInput.value.trim();
    if (!newName) {
      this.showError('Bitte einen Dateinamen eingeben.');
      return;
    }

    const isHar = (this.script?.name || '').toLowerCase().endsWith('.har');
    if (isHar && !newName.toLowerCase().endsWith('.har')) {
      newName = `${newName}.har`;
    }

    const targetFolderId = folderSelect?.value ? folderSelect.value : null;

    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    const submitBtn = document.getElementById('btn-submit-save-as');
    if (submitBtn) submitBtn.disabled = true;

    try {
      let res;
      const recipe = this.script?.har_recipe ? {
        ...this.script.har_recipe,
        target_script_name: newName
      } : undefined;

      // Wenn das Skript bereits eine Backend-ID hat: normales Save-As
      if (this.script?.id) {
        res = await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.script.id}/save-as`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            name: newName,
            folder_id: targetFolderId,
            content: this.currentContent !== null ? this.currentContent : (this.script.content || ''),
            script_options_json: recipe ? {
              target_engine: this.script.target_engine || 'k6_http',
              display_name: newName,
              har_recipe: recipe
            } : undefined
          })
        });
      } else {
        // Falls das Skript noch ungesichert ist (z. B. frisch generiertes Skript aus HAR Studio):
        // Direkt als neues Skript anlegen
        res = await fetch(`/api/v1/projects/${this.project.id}/scripts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            name: newName,
            folder_id: targetFolderId,
            content: this.currentContent !== null ? this.currentContent : (this.script?.content || ''),
            script_options_json: {
              target_engine: this.script?.target_engine || 'k6_http',
              display_name: newName,
              har_recipe: recipe
            }
          })
        });
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        let errMsg = 'Fehler beim Speichern unter neuem Namen.';
        if (typeof err.detail === 'string') {
          errMsg = err.detail;
        } else if (Array.isArray(err.detail) && err.detail.length > 0) {
          errMsg = err.detail.map(d => d.msg || (typeof d === 'string' ? d : JSON.stringify(d))).join(', ');
        } else if (err.message) {
          errMsg = err.message;
        }
        throw new Error(errMsg);
      }

      const createdScript = await res.json();
      this.close();

      if (this.onSaved) {
        this.onSaved(createdScript);
      }
    } catch (e) {
      this.showError(e.message);
      if (submitBtn) submitBtn.disabled = false;
    }
  }
}
