/**
 * planning_review_mixin.js
 * Assessment execution/saving, LLM scenario/task generation, review item
 * decisions and inline editing, and applying accepted proposals.
 */

import { apiFetch } from '../../services/api_client.js';

/** Throws a normalized Error when an API response is not OK. */
async function assertResponseOk(res, view) {
  if (res.ok) return;
  const err = await res.json().catch(() => ({}));
  throw new Error(view._errorMessage(err, `Status ${res.status}`));
}

export const planningReviewMixin = {
  /** Persists user answers for open assessment questions. */
  async saveAssessment() {
    if (!this.projectId) return;
    this.isSavingAssessment = true;
    this.render();
    try {
      const res = await apiFetch('/api/v1/planning/assessment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: this.projectId,
          mode: this.assessResult?.mode || 'standard',
          questions: this.assessResult?.questions || [],
          answers: this.questionAnswers
        })
      });
      await assertResponseOk(res, this);
      const data = await res.json();
      if (data?.answers) this.questionAnswers = data.answers;
      this.assessmentSavedAt = new Date().toISOString();
      this._notify('Antworten gespeichert', 'success');
      this._log('success', `Antworten auf offene Fragen gespeichert (${Object.keys(this.questionAnswers || {}).length} Antworten).`);
      await this.loadActivity();
    } catch (err) {
      console.error('[PlanningView] Fehler beim Speichern der Antworten:', err);
      this.assessmentSavedAt = null;
      this._notify(`Speichern fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Antworten konnten nicht gespeichert werden: ${err.message}`);
    } finally {
      this.isSavingAssessment = false;
      this.render();
    }
  },

  /** Triggers requirements assessment via the planning API. */
  async runAssess() {
    if (!this.projectId) return;
    this.isAssessing = true;
    this.assessError = null;
    this.render();
    this._openLogsPanel();
    this._log('info', 'Anforderungsanalyse gestartet – Dokumente werden ausgewertet …');
    try {
      const res = await apiFetch('/api/v1/planning/assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: this.projectId })
      });
      await assertResponseOk(res, this);
      this.assessResult = await res.json();
      // Reset answers whenever a new set of questions is returned.
      this.questionAnswers = {};
      this.assessmentSavedAt = null;
      const qCount = (this.assessResult?.questions || []).length;
      this._notify(
        qCount ? `Analyse abgeschlossen – ${qCount} offene Frage(n)` : 'Analyse abgeschlossen',
        'success'
      );
      this._log('success', `Analyse abgeschlossen: Modus "${this.assessResult?.mode || 'standard'}", ${qCount} offene Frage(n).`, {
        mode: this.assessResult?.mode,
        detail_level: this.assessResult?.detail_level,
        document_count: this.assessResult?.document_count,
        anchor_count: this.assessResult?.anchor_count,
        questions: this.assessResult?.questions || []
      });
      await this.loadActivity();
    } catch (err) {
      console.error('[PlanningView] Fehler bei der Analyse:', err);
      this.assessResult = null;
      this.assessError = `Analyse fehlgeschlagen (LLM nicht erreichbar?): ${err.message}`;
      this._notify(`Analyse fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Analyse fehlgeschlagen: ${err.message}`);
      await this.loadActivity();
    } finally {
      this.isAssessing = false;
      this.render();
    }
  },

  /** Generates scenario and task proposals using the current mode and question answers. */
  async runGenerate() {
    if (!this.projectId) return;
    this.isGenerating = true;
    this.generateError = null;
    this.render();
    this._openLogsPanel();
    this._log('info', 'Generierung gestartet – Szenarien & Tasks werden per LLM erstellt …', {
      mode: this.assessResult?.mode || 'standard',
      answers: Object.keys(this.questionAnswers || {}).length
    });
    try {
      const res = await apiFetch('/api/v1/planning/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: this.projectId,
          mode: this.assessResult?.mode,
          answers: this.questionAnswers
        })
      });
      await assertResponseOk(res, this);
      const data = await res.json();
      this.reviewScenarios = (data.scenarios || []).map(s => ({ ...s, decision: null, editing: false }));
      this.reviewTasks = (data.tasks || []).map(t => ({ ...t, decision: null, editing: false }));
      this.notes = data.notes || [];
      this.applyResult = null;
      this.applyError = null;
      const total = this.reviewScenarios.length + this.reviewTasks.length;
      this._notify(
        total
          ? `${this.reviewScenarios.length} Szenarien, ${this.reviewTasks.length} Tasks generiert`
          : 'Generierung lieferte keine Vorschläge',
        total ? 'success' : 'warning'
      );
      if (total) {
        this._log('success', `Generierung abgeschlossen: ${this.reviewScenarios.length} Szenarien, ${this.reviewTasks.length} Tasks, ${this.notes.length} Hinweise.`);
      } else {
        this._log('warning', 'Generierung lieferte keine Vorschläge. Prüfe, ob Anforderungsdokumente vorhanden und der LLM-Provider erreichbar ist.');
      }
      await this.loadActivity();
    } catch (err) {
      console.error('[PlanningView] Fehler bei der Generierung:', err);
      this.generateError = `Generierung fehlgeschlagen (LLM nicht erreichbar?): ${err.message}`;
      this._notify(`Generierung fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Generierung fehlgeschlagen: ${err.message}`);
      await this.loadActivity();
    } finally {
      this.isGenerating = false;
      this.render();
    }
  },

  /** Looks up a review scenario or task by its ref identifier. */
  _findItem(kind, ref) {
    const list = kind === 'task' ? this.reviewTasks : this.reviewScenarios;
    return list.find(x => String(x.ref) === String(ref)) || null;
  },

  /** Toggles accept/reject state on a single review item. */
  toggleDecision(kind, ref, decision) {
    const item = this._findItem(kind, ref);
    if (!item) return;
    item.decision = (item.decision === decision) ? null : decision;
    item.editing = false;
    this.render();
  },

  /**
   * Applies a bulk decision across a review group (accept all / reject all).
   * Clears the decision when every item in the group already has that state.
   */
  setAllDecisions(kind, decision) {
    const list = kind === 'task' ? this.reviewTasks : this.reviewScenarios;
    if (!list.length) return;
    const allSet = list.every(x => x.decision === decision);
    list.forEach((x) => {
      x.decision = allSet ? null : decision;
      x.editing = false;
    });
    const noun = kind === 'task' ? 'Tasks' : 'Szenarien';
    if (allSet) {
      this._notify(`Auswahl für ${list.length} ${noun} aufgehoben`, 'info');
    } else {
      this._notify(`${list.length} ${noun} ${decision === 'accept' ? 'angenommen' : 'abgelehnt'}`, 'success');
    }
    this.render();
  },

  /** Enters inline edit mode for a single review item (closing any other editor). */
  startEdit(kind, ref) {
    const item = this._findItem(kind, ref);
    if (!item) return;
    [...this.reviewScenarios, ...this.reviewTasks].forEach((x) => { x.editing = false; });
    item.editing = true;
    this.render();
  },

  /** Exits inline edit mode for a review item without saving changes. */
  cancelEdit(kind, ref) {
    const item = this._findItem(kind, ref);
    if (!item) return;
    item.editing = false;
    this.render();
  },

  /** Saves inline edits from the DOM back onto the review item state. */
  saveEdit(kind, ref) {
    const item = this._findItem(kind, ref);
    if (!item || !this.container) return;

    const matches = (el) =>
      el.getAttribute('data-kind') === kind && String(el.getAttribute('data-ref')) === String(ref);
    const nameInput = Array.from(this.container.querySelectorAll('.js-planning-edit-name')).find(matches);
    const descInput = Array.from(this.container.querySelectorAll('.js-planning-edit-desc')).find(matches);

    const newName = nameInput ? nameInput.value.trim() : '';
    const newDesc = descInput ? descInput.value.trim() : '';
    if (kind === 'task') {
      if (newName) item.title = newName;
    } else {
      if (newName) item.name = newName;
    }
    item.description = newDesc;
    item.editing = false;
    this.render();
  },

  /** Applies all accepted scenarios and tasks, then refreshes applied lists, explorer, and backlog. */
  async applyAccepted() {
    if (!this.projectId) return;
    const scenarios = this.reviewScenarios
      .filter(s => s.decision === 'accept')
      .map(s => ({
        ref: s.ref,
        name: s.name,
        description: s.description,
        test_type: s.test_type,
        workload_type: s.workload_type,
        criteria: s.criteria || [],
        source_ref: s.source_ref
      }));
    const tasks = this.reviewTasks
      .filter(t => t.decision === 'accept')
      .map(t => ({
        ref: t.ref,
        title: t.title,
        description: t.description,
        type: t.type,
        priority: t.priority,
        status: t.status,
        source_ref: t.source_ref
      }));

    if (scenarios.length === 0 && tasks.length === 0) {
      this.applyError = 'Bitte mindestens einen Vorschlag annehmen.';
      this._notify('Bitte mindestens einen Vorschlag annehmen.', 'warning');
      this.render();
      return;
    }

    // Confirm before appending/overwriting when applied artifacts already exist.
    const existingCount = (this.appliedScenarios?.length || 0) + (this.appliedTasks?.length || 0);
    if (existingCount > 0) {
      const confirmed = window.confirm(
        `Es existieren bereits ${existingCount} übernommene${existingCount === 1 ? 'r Eintrag' : ' Einträge'}. ` +
        'Neue Vorschläge werden hinzugefügt (bestehende Flows werden ggf. überschrieben). ' +
        'Fortfahren?'
      );
      if (!confirmed) return;
    }

    this.isApplying = true;
    this.applyError = null;
    this.render();
    this._openLogsPanel();
    this._log('info', `Übernahme gestartet: ${scenarios.length} Szenarien, ${tasks.length} Tasks werden als Flows/Tasks angelegt …`);
    try {
      const res = await apiFetch('/api/v1/planning/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: this.projectId, scenarios, tasks })
      });
      await assertResponseOk(res, this);
      this.applyResult = await res.json();
      // Remove accepted proposals from review; they now live in the applied list.
      this.reviewScenarios = this.reviewScenarios.filter(s => s.decision !== 'accept');
      this.reviewTasks = this.reviewTasks.filter(t => t.decision !== 'accept');
      this.activeTabId = 'review';
      await this.loadApplied();
      await this.loadActivity();

      // Refresh project explorer so newly created flow/script skeletons appear immediately.
      const createdFiles = this.applyResult.created_files || 0;
      if (createdFiles > 0) {
        try {
          const explorer = window.app?.explorer;
          if (explorer?.reloadProjects) await explorer.reloadProjects();
          else if (explorer?.loadProjects) await explorer.loadProjects();
        } catch (expErr) {
          console.error('[PlanningView] Explorer-Aktualisierung fehlgeschlagen:', expErr);
        }
      }
      await this._syncBacklogTasks(this.applyResult.backlog_tasks);
      const filesHint = createdFiles > 0 ? `, ${createdFiles} Dateien` : '';
      this._notify(
        `Übernommen: ${createdFiles || 0} Flows, ${this.applyResult.created_tasks || 0} Tasks${filesHint}`,
        'success'
      );
      this._log('success', `Übernahme abgeschlossen: ${createdFiles} Flow-Datei(en), ${this.applyResult.created_tasks || 0} Task(s) angelegt.`);
    } catch (err) {
      console.error('[PlanningView] Fehler beim Übernehmen:', err);
      this.applyError = `Übernehmen fehlgeschlagen: ${err.message}`;
      this._notify(`Übernehmen fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Übernahme fehlgeschlagen: ${err.message}`);
      await this.loadActivity();
    } finally {
      this.isApplying = false;
      this.render();
    }
  }
};
