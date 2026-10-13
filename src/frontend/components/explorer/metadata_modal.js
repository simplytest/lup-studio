/**
 * metadata_modal.js
 * Controller für das Metadaten- & Notizen-Modal.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderMetadataModalTemplate } from './metadata_modal.template.js';

export class MetadataModal {
  constructor(project, script, onSaved) {
    this.project = project;
    this.script = script;
    this.onSaved = onSaved;
    this.modalEl = null;
  }

  open() {
    this.close();

    const opts = this.script.script_options_json || {};
    const displayName = opts.display_name || this.script.name;
    const description = opts.description || '';
    const tags = Array.isArray(opts.tags) ? opts.tags : [];
    const references = opts.references || {};
    const ticketUrl = references.ticket_url || references.url || '';
    const isHar = (this.script.name || '').toLowerCase().endsWith('.har');
    const sourceRef = opts.source_reference || (opts.har_recipe?.source_har_file ? {
      source_har_file: opts.har_recipe.source_har_file,
      source_har_id: opts.har_recipe.source_har_id
    } : null);

    const div = document.createElement('div');
    div.id = 'metadata-modal-wrapper';
    div.innerHTML = renderMetadataModalTemplate({
      scriptName: this.script.name,
      displayName,
      description,
      tags,
      ticketUrl,
      isHar,
      sourceReference: sourceRef
    });

    document.body.appendChild(div);
    this.modalEl = div;

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  close() {
    if (this.modalEl) {
      this.modalEl.remove();
      this.modalEl = null;
    }
  }

  bindEvents() {
    if (!this.modalEl) return;

    this.modalEl.querySelector('#btn-close-meta-modal')?.addEventListener('click', () => this.close());
    this.modalEl.querySelector('#btn-cancel-meta-modal')?.addEventListener('click', () => this.close());

    // ESC schließt Modal
    const handleKeydown = (e) => {
      if (e.key === 'Escape') {
        this.close();
        document.removeEventListener('keydown', handleKeydown);
      }
    };
    document.addEventListener('keydown', handleKeydown);

    this.modalEl.querySelector('#btn-save-meta-modal')?.addEventListener('click', () => this.save());
  }

  async save() {
    if (!this.modalEl || !this.project || !this.script) return;

    const inpDisplay = this.modalEl.querySelector('#meta-display-name');
    const txtDesc = this.modalEl.querySelector('#meta-description');
    const inpTags = this.modalEl.querySelector('#meta-tags');
    const inpTicket = this.modalEl.querySelector('#meta-ticket-url');

    const displayName = inpDisplay ? inpDisplay.value.trim() : this.script.name;
    const description = txtDesc ? txtDesc.value.trim() : '';
    const rawTags = inpTags ? inpTags.value : '';
    const tags = rawTags.split(',').map(t => t.trim()).filter(Boolean);
    const ticketUrl = inpTicket ? inpTicket.value.trim() : '';

    const opts = dictCopy(this.script.script_options_json || {});
    opts.$schema_version = '1.0';
    opts.id = String(this.script.id);
    opts.display_name = displayName || this.script.name;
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
      const res = await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.script.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          script_options_json: opts
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(`Fehler beim Speichern der Metadaten: ${err.detail || 'Serverfehler'}`);
        return;
      }

      const updated = await res.json();
      this.script.script_options_json = updated.script_options_json;

      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Metadaten für '${displayName}' gespeichert`, 'success', 3000);
      }

      if (this.onSaved) {
        this.onSaved(this.script);
      }

      this.close();
    } catch (e) {
      console.error('Fehler beim Speichern der Metadaten:', e);
      alert('Verbindungsfehler beim Speichern der Metadaten.');
    }
  }
}

function dictCopy(obj) {
  try {
    return JSON.parse(JSON.stringify(obj));
  } catch (_) {
    return { ...obj };
  }
}
