/**
 * Modal zum Anlegen einer neuen Datei oder eines neuen Ordners
 */

import { renderNewItemModalTemplate } from './new_item_modal.template.js';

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
    modal.innerHTML = renderNewItemModalTemplate({ isScript, title, defaultPlaceholder });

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
