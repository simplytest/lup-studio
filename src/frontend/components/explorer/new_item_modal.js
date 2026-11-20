/**
 * Modal zum Anlegen einer neuen Datei oder eines neuen Ordners
 */

import { renderNewItemModalTemplate } from './new_item_modal.template.js';
import {
  createEmptyRequestCollection,
  serializeRequestCollection
} from '../../../shared/requests/request_collection_model.js';

export class NewItemModal {
  constructor(onCreated) {
    this.onCreated = onCreated;
  }

  open(type = 'script', projectId, folderId = null, engineType = 'k6') {
    this.close();
    this.type = type; // 'script', 'folder', 'flow' oder 'requests'
    this.projectId = projectId;
    this.folderId = folderId;

    const isFlow = type === 'flow';
    const isRequests = type === 'requests';
    const isScript = type === 'script' || isFlow || isRequests;
    const title = isRequests
      ? 'Neue Request-Sammlung (.requests.json) anlegen'
      : (isFlow
        ? 'Neuen Luprunner Flow (.flow.json) anlegen'
        : (isScript ? 'Neues Lasttest-Skript anlegen' : 'Neuen Ordner anlegen'));
    const defaultPlaceholder = isRequests
      ? 'api_smoke.requests.json'
      : (isFlow
        ? 'user_journey.flow.json'
        : (isScript
          ? (engineType === 'jmeter' ? 'user_login.jmx' : 'user_login.js')
          : 'z. B. api_scenarios'));

    const modal = document.createElement('div');
    modal.id = 'modal-new-item';
    modal.className = 'modal-overlay';
    modal.innerHTML = renderNewItemModalTemplate({ isScript, isFlow, isRequests, title, defaultPlaceholder });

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
      let finalName = name;
      let payload = { name: finalName, folder_id: this.folderId, content: '// luprunner script\n' };

      if (this.type === 'folder') {
        endpoint = `/api/v1/projects/${this.projectId}/folders`;
        payload = { name: finalName, parent_id: this.folderId };
      } else if (this.type === 'flow' || finalName.toLowerCase().endsWith('.flow.json') || finalName.toLowerCase().endsWith('.flow')) {
        if (!finalName.toLowerCase().endsWith('.flow.json') && !finalName.toLowerCase().endsWith('.flow')) {
          finalName += '.flow.json';
        }
        const defaultFlow = {
          version: '1.0',
          meta: {
            name: finalName.replace(/\.flow(\.json)?$/i, ''),
            description: 'Visueller Lasttest-Flow',
            created: new Date().toISOString()
          },
          config: {
            baseUrl: 'https://example.com',
            iterations: 1,
            vus: 1,
            duration: '10s'
          },
          sections: {
            init: [],
            action: [],
            finish: []
          }
        };
        payload = {
          name: finalName,
          folder_id: this.folderId,
          content: JSON.stringify(defaultFlow, null, 2)
        };
      } else if (this.type === 'requests' || finalName.toLowerCase().endsWith('.requests.json')) {
        if (!finalName.toLowerCase().endsWith('.requests.json')) {
          finalName = finalName.replace(/\.json$/i, '') + '.requests.json';
        }
        payload = {
          name: finalName,
          folder_id: this.folderId,
          content: serializeRequestCollection(createEmptyRequestCollection(finalName)),
          script_options_json: { file_type: 'request_collection' }
        };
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
