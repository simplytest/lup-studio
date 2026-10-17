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

  open({ project, script, currentContent = null, initialEngine = null }) {
    this.close();
    if (!project || !script) return;

    this.project = project;
    this.script = script;
    this.currentContent = currentContent;

    const isHar = (script.name || '').toLowerCase().endsWith('.har');
    this.selectedEngine = initialEngine || script.target_engine || (
      (script.name || '').toLowerCase().endsWith('.jmx') 
        ? 'jmeter' 
        : ((script.name || '').toLowerCase().endsWith('.browser.js') ? 'k6_browser' : 'k6_http')
    );

    const isGuid = (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || '').trim());
    const opts = script.script_options_json || {};
    const manifest = opts.har_studio_manifest || {};
    const targetUrl = manifest.target_url || opts.target_url || opts.recording_context?.target_url || '';

    let prefix = '';
    if (targetUrl) {
      try {
        const u = new URL(targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`);
        if (u.hostname && !isGuid(u.hostname)) prefix = u.hostname.replace(/^www\./i, '');
      } catch (_) {}
    }

    if (!prefix) {
      const candidate = script.display_name || opts.display_name || '';
      if (candidate && !isGuid(candidate)) {
        let clean = candidate.trim();
        prefix = clean.includes(' - ') ? clean.split(' - ')[0].trim().replace(/^www\./i, '') : clean.replace(/^www\./i, '');
      }
    }

    if (!prefix) {
      const raw = (script.name || '').replace(/\.har$/i, '').replace(/\.browser\.js$/i, '').replace(/\.jmx$/i, '').replace(/\.js$/i, '').trim();
      prefix = isGuid(raw) ? 'test' : raw;
    }

    let ext = '';
    if (isHar) {
      ext = '.har';
    } else if (this.selectedEngine === 'jmeter') {
      ext = '.jmx';
    } else if (this.selectedEngine === 'k6_browser') {
      ext = '.browser.js';
    } else {
      ext = '.js';
    }
    const suggestedName = script.id && !isHar && script.name && !isGuid(script.name) ? `${prefix}_copy${ext}` : `${prefix}${ext}`;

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
      folders,
      selectedEngine: this.selectedEngine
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
    const lower = newName.toLowerCase();

    if (isHar) {
      const dot = newName.lastIndexOf('.');
      if (dot > 0 && !lower.endsWith('.har')) {
        this.showError(`Ungültige Dateiendung: Für HAR-Dateien muss die Dateiendung '.har' lauten (oder weggelassen werden).`);
        return;
      }
      if (!lower.endsWith('.har')) newName += '.har';
    } else {
      if (this.selectedEngine === 'jmeter') {
        const dot = newName.lastIndexOf('.');
        if (dot > 0 && !lower.endsWith('.jmx')) {
          this.showError(`Ungültige Dateiendung: Für Apache JMeter muss die Dateiendung '.jmx' lauten (oder weggelassen werden).`);
          return;
        }
        if (!lower.endsWith('.jmx')) newName += '.jmx';
      } else if (this.selectedEngine === 'k6_browser') {
        const dot = newName.lastIndexOf('.');
        if (dot > 0 && !lower.endsWith('.browser.js')) {
          this.showError(`Ungültige Dateiendung: Für k6 Browser muss die Dateiendung '.browser.js' lauten (oder weggelassen werden).`);
          return;
        }
        if (!lower.endsWith('.browser.js')) newName += '.browser.js';
      } else {
        // k6_http
        const dot = newName.lastIndexOf('.');
        if (dot > 0 && (!lower.endsWith('.js') || lower.endsWith('.browser.js'))) {
          this.showError(`Ungültige Dateiendung: Für k6 HTTP muss die Dateiendung '.js' lauten (oder weggelassen werden).`);
          return;
        }
        if (!lower.endsWith('.js')) newName += '.js';
      }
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
        target_engine: this.selectedEngine || 'k6_http',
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
            script_options_json: {
              target_engine: this.selectedEngine || this.script.target_engine || 'k6_http',
              display_name: newName,
              har_recipe: recipe
            }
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
              target_engine: this.selectedEngine || this.script?.target_engine || 'k6_http',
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
