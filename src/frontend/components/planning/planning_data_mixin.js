/**
 * planning_data_mixin.js
 * Document API operations, persisted planning state loading (assessment, applied
 * artifacts, activity log), and inline CRUD for applied tasks.
 */

import { apiFetch } from '../../services/api_client.js';
import { renderAppliedTaskEditorTemplate } from './planning_view.template.js?v=20261127d';

/** Throws a normalized Error when an API response is not OK. */
async function assertResponseOk(res, view) {
  if (res.ok) return;
  const err = await res.json().catch(() => ({}));
  throw new Error(view._errorMessage(err, `Status ${res.status}`));
}

export const planningDataMixin = {
  /** Infers the planning document kind from its filename extension. */
  _kindFromFilename(filename) {
    const ext = String(filename || '').split('.').pop().toLowerCase();
    if (ext === 'pdf') return 'pdf';
    if (ext === 'docx') return 'docx';
    if (ext === 'har') return 'har';
    if (ext === 'json' || ext === 'yaml' || ext === 'yml') return 'openapi';
    return 'text';
  },

  /** Reads a binary File into a base64 string without its data-URL prefix. */
  _fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(reader.error || new Error('Datei konnte nicht gelesen werden'));
      reader.readAsDataURL(file);
    });
  },

  /** Loads all requirement documents for the active project. */
  async loadDocuments() {
    if (!this.projectId) return;
    this.isLoadingDocs = true;
    this.docsError = null;
    this.render();
    try {
      const res = await apiFetch(`/api/v1/planning/documents?project_id=${encodeURIComponent(this.projectId)}`);
      await assertResponseOk(res, this);
      const data = await res.json();
      this.documents = Array.isArray(data) ? data : [];
    } catch (err) {
      console.error('[PlanningView] Fehler beim Laden der Dokumente:', err);
      this.documents = [];
      this.docsError = `Dokumente konnten nicht geladen werden: ${err.message}`;
    } finally {
      this.isLoadingDocs = false;
      this.render();
    }
  },

  /** Creates a requirement document from the inline text form. */
  async addDocumentFromText() {
    if (!this.projectId) return;
    const text = (this.docText || '').trim();
    const filename = (this.docFilename || '').trim() || 'anforderung.txt';
    if (!text) {
      this.docsError = 'Bitte einen Anforderungstext eingeben.';
      this.render();
      return;
    }
    await this._createDocument({ filename, kind: this._kindFromFilename(filename), text });
  },

  /** Reads a dropped or selected file and uploads it as a requirement document. */
  async addDocumentFromFile(file) {
    if (!this.projectId) return;
    const filename = file.name;
    const kind = this._kindFromFilename(filename);
    try {
      let payload;
      if (kind === 'pdf' || kind === 'docx') {
        const content_base64 = await this._fileToBase64(file);
        payload = { filename, kind, content_base64 };
      } else {
        const text = await file.text();
        payload = { filename, kind, text };
      }
      await this._createDocument(payload);
    } catch (err) {
      this.docsError = `Datei konnte nicht verarbeitet werden: ${err.message}`;
      this.render();
    }
  },

  /** Persists a new document payload via the planning API and refreshes lists. */
  async _createDocument(payload) {
    this.isAddingDoc = true;
    this.docsError = null;
    this.render();
    this._log('info', `Dokument "${payload.filename}" wird hinzugefügt …`);
    try {
      const res = await apiFetch('/api/v1/planning/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: this.projectId, ...payload })
      });
      await assertResponseOk(res, this);
      this.docText = '';
      this.docFilename = '';
      this.isAddingDoc = false;
      this._notify(`Dokument "${payload.filename}" hinzugefügt`, 'success');
      this._log('success', `Dokument "${payload.filename}" hinzugefügt (Typ: ${payload.kind}).`);
      await this.loadDocuments();
      await this.loadActivity();
    } catch (err) {
      console.error('[PlanningView] Fehler beim Hinzufügen:', err);
      this.isAddingDoc = false;
      this.docsError = `Hinzufügen fehlgeschlagen: ${err.message}`;
      this._log('error', `Dokument "${payload.filename}" konnte nicht hinzugefügt werden: ${err.message}`);
      await this.loadActivity();
      this.render();
    }
  },

  /** Deletes a requirement document and closes its preview tab if open. */
  async deleteDocument(id) {
    this.docsError = null;
    try {
      const res = await apiFetch(`/api/v1/planning/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 404) {
        await assertResponseOk(res, this);
      }
      this._notify('Dokument gelöscht', 'info');
      this._log('info', 'Anforderungsdokument gelöscht.');
      const tabId = `doc:${id}`;
      if (this.openTabs.some(t => t.id === tabId)) {
        this.closeTab(tabId);
      }
      await this.loadDocuments();
      await this.loadActivity();
    } catch (err) {
      console.error('[PlanningView] Fehler beim Löschen:', err);
      this.docsError = `Löschen fehlgeschlagen: ${err.message}`;
      this._log('error', `Dokument konnte nicht gelöscht werden: ${err.message}`);
      this.render();
    }
  },

  /** Restores persisted assessment questions and answers when no fresh result is loaded. */
  async loadAssessment() {
    if (!this.projectId) return;
    try {
      const res = await apiFetch(
        `/api/v1/planning/assessment?project_id=${encodeURIComponent(this.projectId)}`
      );
      if (res.status === 404) {
        this.assessResult = null;
        this.questionAnswers = {};
        this.assessmentSavedAt = null;
        this.render();
        return;
      }
      await assertResponseOk(res, this);
      const data = await res.json();
      // Only restore if there is no fresh in-memory assessment result yet.
      if (!this.assessResult && data && data.questions && data.questions.length) {
        this.assessResult = {
          mode: data.mode || this.assessResult?.mode || 'standard',
          document_count: this.assessResult?.document_count ?? 0,
          detail_level: this.assessResult?.detail_level ?? '',
          anchor_count: this.assessResult?.anchor_count ?? 0,
          questions: data.questions
        };
        this.questionAnswers = data.answers || {};
        this.assessmentSavedAt = new Date().toISOString();
        this.render();
      }
    } catch (err) {
      console.error('[PlanningView] Einschätzung konnte nicht geladen werden:', err);
    }
  },

  /** Loads applied scenarios and tasks from the backend and syncs backlog cards. */
  async loadApplied() {
    if (!this.projectId) return;
    this.isLoadingApplied = true;
    this.render();
    try {
      const res = await apiFetch(
        `/api/v1/planning/applied?project_id=${encodeURIComponent(this.projectId)}`
      );
      await assertResponseOk(res, this);
      const data = await res.json();
      this.appliedScenarios = data.scenarios || [];
      this.appliedTasks = data.tasks || [];
      await this._syncBacklogTasks(this.appliedTasks);
    } catch (err) {
      console.error('[PlanningView] Übernommene Artefakte konnten nicht geladen werden:', err);
    } finally {
      this.isLoadingApplied = false;
      this.render();
    }
  },

  /** Loads persistent project activity events while guarding against stale project switches. */
  async loadActivity() {
    const requestedProjectId = this.projectId;
    if (!requestedProjectId) {
      this.activityEvents = [];
      this.activityError = null;
      this.render();
      return;
    }
    this.isLoadingActivity = true;
    this.activityError = null;
    this.render();
    try {
      const res = await apiFetch(
        `/api/v1/planning/activity?project_id=${encodeURIComponent(requestedProjectId)}`
      );
      await assertResponseOk(res, this);
      const events = await res.json();
      if (String(this.projectId) === String(requestedProjectId)) {
        this.activityEvents = Array.isArray(events) ? events : [];
      }
    } catch (err) {
      console.error('[PlanningView] Monitoring-Bericht konnte nicht geladen werden:', err);
      if (String(this.projectId) === String(requestedProjectId)) {
        this.activityError = `Monitoring-Bericht konnte nicht geladen werden: ${err.message}`;
      }
    } finally {
      if (String(this.projectId) === String(requestedProjectId)) {
        this.isLoadingActivity = false;
        this.render();
      }
    }
  },

  /** Activates inline editing for an applied task row using its template renderer. */
  startEditAppliedTask(taskId) {
    const item = this.container.querySelector(`li[data-kind="applied-task"][data-id="${taskId}"]`);
    if (!item || item.querySelector('.planning-item-edit-actions')) return;

    const titleEl = item.querySelector('.planning-item-title');
    const descEl = item.querySelector('.planning-item-desc');
    if (!titleEl) return;

    const currentTitle = titleEl.textContent.trim();
    const currentDesc = descEl ? descEl.textContent.trim() : '';
    const editorMarkup = renderAppliedTaskEditorTemplate({
      taskId,
      title: currentTitle,
      description: currentDesc
    });

    titleEl.classList.add('is-editing');
    titleEl.innerHTML = editorMarkup.titleField;

    if (descEl) {
      descEl.classList.add('is-editing');
      descEl.innerHTML = editorMarkup.descriptionField;
    }

    const badgesEl = item.querySelector('.planning-item-badges');
    if (badgesEl) badgesEl.insertAdjacentHTML('afterend', editorMarkup.actions);

    const actionBtns = item.querySelector('.planning-item-actions');
    if (actionBtns) actionBtns.remove();

    window.lucide?.createIcons?.();

    item.querySelector('.js-applied-save').addEventListener('click', () => this.saveAppliedTaskEdit(taskId));
    item.querySelector('.js-applied-cancel').addEventListener('click', () => this.cancelAppliedTaskEdit(taskId));

    const input = titleEl.querySelector('input');
    if (input) {
      input.focus();
      input.select();
    }
  },

  /** Persists title and description changes for an inline-edited applied task. */
  async saveAppliedTaskEdit(taskId) {
    const item = this.container.querySelector(`li[data-kind="applied-task"][data-id="${taskId}"]`);
    if (!item) return;

    const titleInput = item.querySelector('[data-edit-field="title"]');
    const descInput = item.querySelector('[data-edit-field="description"]');
    const payload = {};
    if (titleInput) payload.title = titleInput.value.trim();
    if (descInput) payload.description = descInput.value;

    if (!payload.title) {
      this._notify('Titel darf nicht leer sein.', 'warning');
      return;
    }

    try {
      const res = await apiFetch(`/api/v1/planning/tasks/${taskId}?project_id=${encodeURIComponent(this.projectId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      await assertResponseOk(res, this);
      this._notify('Änderungen gespeichert.', 'success');
      this._log('success', `Übernommener Eintrag "${payload.title}" aktualisiert.`);
      await this.loadApplied();
    } catch (err) {
      console.error('[PlanningView] Task-Speicherung fehlgeschlagen:', err);
      this._notify(`Speichern fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Eintrag konnte nicht gespeichert werden: ${err.message}`);
    }
  },

  /** Cancels inline editing for an applied task by re-rendering the view. */
  cancelAppliedTaskEdit(taskId) {
    void taskId;
    this.render();
  },

  /** Toggles an applied task status between 'draft' and 'validated'. */
  async toggleAppliedTaskStatus(taskId) {
    const task = (this.appliedTasks || []).find(t => String(t.id) === String(taskId));
    const newStatus = task?.status === 'draft' ? 'validated' : 'draft';
    try {
      const res = await apiFetch(`/api/v1/planning/tasks/${taskId}?project_id=${encodeURIComponent(this.projectId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      await assertResponseOk(res, this);
      this._notify(`Status auf „${newStatus}" gesetzt.`, 'success');
      this._log('success', `Status des Eintrags "${task?.title || taskId}" auf „${newStatus}" gesetzt.`);
      await this.loadApplied();
    } catch (err) {
      console.error('[PlanningView] Status-Änderung fehlgeschlagen:', err);
      this._notify(`Status-Änderung fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Status-Änderung fehlgeschlagen: ${err.message}`);
    }
  },

  /** Discards a single applied task after user confirmation. */
  async discardAppliedTask(taskId) {
    const task = (this.appliedTasks || []).find(t => String(t.id) === String(taskId));
    const label = task?.title || 'diesen Eintrag';
    const confirmed = window.confirm(`Eintrag „${label}" wirklich verwerfen? Die zugehörige Flow-Datei bleibt erhalten.`);
    if (!confirmed) return;

    try {
      const res = await apiFetch(`/api/v1/planning/tasks/${taskId}?project_id=${encodeURIComponent(this.projectId)}`, {
        method: 'DELETE'
      });
      await assertResponseOk(res, this);
      this._notify('Eintrag verworfen.', 'info');
      this._log('info', `Übernommener Eintrag "${label}" verworfen.`);
      await this.loadApplied();
    } catch (err) {
      console.error('[PlanningView] Verwerfen fehlgeschlagen:', err);
      this._notify(`Verwerfen fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Eintrag konnte nicht verworfen werden: ${err.message}`);
    }
  },

  /** Discards all applied planning tasks for the active project after confirmation. */
  async discardAllApplied() {
    const count = (this.appliedScenarios?.length || 0) + (this.appliedTasks?.length || 0);
    if (count === 0) return;
    const confirmed = window.confirm(
      `Alle ${count} übernommene${count === 1 ? 'n Eintrag' : ' Einträge'} wirklich verwerfen? ` +
      'Die zugehörigen Flow-Dateien bleiben erhalten.'
    );
    if (!confirmed) return;

    try {
      const res = await apiFetch(`/api/v1/planning/tasks?project_id=${encodeURIComponent(this.projectId)}`, {
        method: 'DELETE'
      });
      await assertResponseOk(res, this);
      const data = await res.json().catch(() => ({}));
      this._notify(`${data.deleted || count} Eintrag${data.deleted === 1 ? '' : 'e'} verworfen.`, 'info');
      this._log('info', `${data.deleted || count} übernommene Einträge verworfen.`);
      await this.loadApplied();
    } catch (err) {
      console.error('[PlanningView] Alle verwerfen fehlgeschlagen:', err);
      this._notify(`Verwerfen fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Einträge konnten nicht verworfen werden: ${err.message}`);
    }
  }
};
