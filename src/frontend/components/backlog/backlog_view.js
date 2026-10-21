/**
 * backlog_view.js
 * Controller für die Backlog, SLA & Lasttest-Anforderungen View.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 * Verwaltet SLA-Klassen, Testziele/Lastprofile und Kanban-Board vollständig
 * inline im zentralen View-Bereich (keine modalen Popups gemäß Style Guide!).
 */

import { renderBacklogViewTemplate } from './backlog_view.template.js';

export class BacklogView {
  constructor(onSlasUpdated = null, onCriteriaUpdated = null, onTasksUpdated = null) {
    this.onSlasUpdated = onSlasUpdated;
    this.onCriteriaUpdated = onCriteriaUpdated;
    this.onTasksUpdated = onTasksUpdated;

    this.container = null;
    this.project = null;
    this.activeTab = 'sla'; // 'sla' | 'criteria' | 'kanban'

    // SLA State
    this.slaClasses = [];
    this.selectedSla = null;
    this.editingSlaId = null;
    this.isCreatingSla = false;
    this.isEditingSla = false;
    this.isLoadingSlas = false;
    this.slaError = '';

    // Testziele & Lastprofile State
    this.criteriaList = [];
    this.selectedCriteria = null;
    this.editingCriteriaId = null;
    this.isCreatingCriteria = false;
    this.isEditingCriteria = false;

    // Kanban Board & Tasks State
    this.tasks = [];
    this.selectedTask = null;
    this.isEditingTask = false;
  }

  setProject(project) {
    this.project = project;
    if (project?.config_json?.test_criteria) {
      this.criteriaList = project.config_json.test_criteria;
    } else if (this.criteriaList.length === 0) {
      this.criteriaList = this.getDefaultCriteria();
    }

    if (project?.config_json?.tasks) {
      this.tasks = project.config_json.tasks;
    } else if (this.tasks.length === 0) {
      this.tasks = this.getDefaultTasks();
    }

    this.loadSlas();
  }

  getDefaultCriteria() {
    return [
      { id: 'crit_load', name: 'Standard Lasttest', type: 'load', target_vus: 500, ramp_up: '2m', duration: '15m', target_rps: 1200, max_error_pct: 0.5, p95_limit_ms: 800, description: 'Repräsentative Maximallast unter Normalbetrieb.' },
      { id: 'crit_stress', name: 'Stresstest (Peak)', type: 'stress', target_vus: 2500, ramp_up: '5m', duration: '30m', target_rps: 3500, max_error_pct: 2.0, p95_limit_ms: null, description: 'Ermittlung des Brechpunkts und Systemverhaltens bei Überlast.' },
      { id: 'crit_spike', name: 'Spike Test (Burst)', type: 'spike', target_vus: 5000, ramp_up: '15s', duration: '3m', target_rps: 6000, max_error_pct: 5.0, p95_limit_ms: null, description: 'Plötzlicher extremer Lastanstieg (z. B. Push-Notification).' },
      { id: 'crit_soak', name: 'Dauertest (Soak)', type: 'soak', target_vus: 200, ramp_up: '1m', duration: '4h', target_rps: 400, max_error_pct: 0.1, p95_limit_ms: null, description: 'Langzeit-Stabilität, Memory-Leaks und Connection-Pools.' },
      { id: 'crit_scalability', name: 'Skalierbarkeit (Step)', type: 'scalability', target_vus: 3000, ramp_up: 'Stufen', duration: '45m', target_rps: 4000, max_error_pct: 1.0, p95_limit_ms: null, description: 'Stufenweiser Lastaufbau zur Validierung von Auto-Scaling.' }
    ];
  }

  getDefaultTasks() {
    return [
      { id: 'task_1', title: 'Login & Token-Validierung Lasttest', status: 'done', priority: 'high', type: 'scenario', description: 'Automatisierte Authentifizierung mit 1.000 VUs testen.', comments: [{ author: 'Admin', text: 'SLAs für Login wurden erfolgreich auf 350ms validiert.', timestamp: new Date().toISOString() }], history: [{ action: 'Status auf Done gesetzt', timestamp: new Date().toISOString() }] },
      { id: 'task_2', title: 'Warenkorb & Checkout Durchsatz', status: 'in_progress', priority: 'critical', type: 'scenario', description: 'Transaktions-Schwellwerte unter Spike-Bedingungen validieren.', comments: [], history: [{ action: 'In Bearbeitung genommen', timestamp: new Date().toISOString() }] },
      { id: 'task_3', title: 'DB Connection Pool Tuning', status: 'todo', priority: 'high', type: 'tuning', description: 'Max Connections bei 5.000 VUs optimieren.', comments: [], history: [] },
      { id: 'task_4', title: 'Soak-Test über 4 Stunden planen', status: 'backlog', priority: 'medium', type: 'story', description: 'Speicherverbrauch und GC-Zyklen im Cluster beobachten.', comments: [], history: [] }
    ];
  }

  render(container = null) {
    if (container) this.container = container;
    if (!this.container) return;

    this.container.innerHTML = renderBacklogViewTemplate({
      projectName: this.project?.name || 'Projekt',
      activeTab: this.activeTab,
      slaClasses: this.slaClasses,
      selectedSla: this.selectedSla,
      editingSlaId: this.editingSlaId,
      isCreatingSla: this.isCreatingSla,
      isEditingSla: this.isEditingSla,
      isLoadingSlas: this.isLoadingSlas,
      slaError: this.slaError,
      criteriaList: this.criteriaList,
      selectedCriteria: this.selectedCriteria,
      editingCriteriaId: this.editingCriteriaId,
      isCreatingCriteria: this.isCreatingCriteria,
      isEditingCriteria: this.isEditingCriteria,
      tasks: this.tasks,
      selectedTask: this.selectedTask,
      isEditingTask: this.isEditingTask,
      scripts: this.project?.scripts || []
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  async loadSlas() {
    this.isLoadingSlas = true;
    this.slaError = '';
    this.render();

    const token = localStorage.getItem('luprunner_token');
    const url = this.project?.id 
      ? `/api/v1/projects/${this.project.id}/slas`
      : '/api/v1/slas';

    try {
      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.ok) {
        this.slaClasses = await res.json();
        if (this.onSlasUpdated) {
          this.onSlasUpdated(this.slaClasses);
        }
      } else {
        const err = await res.json().catch(() => ({}));
        this.slaError = err.detail || 'Fehler beim Laden der SLA-Klassen.';
      }
    } catch (e) {
      console.error('Fehler beim Laden der SLAs:', e);
      this.slaError = 'Verbindungsfehler beim Abrufen der SLA-Klassen.';
    } finally {
      this.isLoadingSlas = false;
      this.render();
    }
  }

  // --- SLA ACTIONS (INLINE TABLE EDITING) ---
  startInlineSlaCreate() {
    this.activeTab = 'sla';
    this.isCreatingSla = true;
    this.editingSlaId = null;
    this.isEditingSla = false;
    this.render();
  }

  startInlineSlaEdit(slaId) {
    this.activeTab = 'sla';
    this.editingSlaId = slaId;
    this.isCreatingSla = false;
    this.isEditingSla = false;
    this.render();
  }

  cancelInlineSla() {
    this.editingSlaId = null;
    this.isCreatingSla = false;
    this.isEditingSla = false;
    this.render();
  }

  async saveInlineSla(slaId, rowElement) {
    if (!rowElement) return;
    const nameInp = rowElement.querySelector('.field-inline-sla-name');
    const descInp = rowElement.querySelector('.field-inline-sla-desc');
    const colorInp = rowElement.querySelector('.field-inline-sla-color');
    const globalInp = rowElement.querySelector('.field-inline-sla-is-global');
    const p90Inp = rowElement.querySelector('.field-inline-sla-p90');
    const p95Inp = rowElement.querySelector('.field-inline-sla-p95');
    const p99Inp = rowElement.querySelector('.field-inline-sla-p99');
    const maxInp = rowElement.querySelector('.field-inline-sla-max');
    const avgInp = rowElement.querySelector('.field-inline-sla-avg');
    const breachesInp = rowElement.querySelector('.field-inline-sla-breaches');
    const warmupInp = rowElement.querySelector('.field-inline-sla-warmup');

    const name = nameInp ? nameInp.value.trim() : '';
    if (!name) {
      alert('Bitte geben Sie einen Namen für die SLA-Klasse ein.');
      if (nameInp) nameInp.focus();
      return;
    }

    const existingSla = slaId ? this.slaClasses.find(s => String(s.id) === String(slaId)) : null;
    const isGlobal = globalInp ? (globalInp.value === 'true') : true;

    const payload = {
      name,
      description: descInp ? descInp.value.trim() : '',
      color: colorInp ? colorInp.value : (existingSla?.color || '#10b981'),
      is_global: isGlobal,
      project_id: isGlobal ? null : (this.project?.id || null),
      metrics: {
        scope: existingSla?.metrics?.scope || 'both',
        p90_ms: p90Inp?.value ? parseInt(p90Inp.value, 10) : null,
        p95_ms: p95Inp?.value ? parseInt(p95Inp.value, 10) : 500,
        p99_ms: p99Inp?.value ? parseInt(p99Inp.value, 10) : null,
        max_ms: maxInp?.value ? parseInt(maxInp.value, 10) : null,
        avg_ms: avgInp?.value ? parseInt(avgInp.value, 10) : null,
        ttfb_p95_ms: existingSla?.metrics?.ttfb_p95_ms || null,
        error_rate_pct: existingSla?.metrics?.error_rate_pct !== undefined ? existingSla.metrics.error_rate_pct : 1.0,
        min_request_count: existingSla?.metrics?.min_request_count || null
      },
      tolerance: {
        consecutive_breaches: breachesInp?.value ? parseInt(breachesInp.value, 10) : 3,
        warmup_grace_seconds: warmupInp?.value ? parseInt(warmupInp.value, 10) : 15,
        error_rate_percent: existingSla?.tolerance?.error_rate_percent || 1.0,
        abort_on_breach: existingSla?.tolerance?.abort_on_breach || false
      }
    };

    const token = localStorage.getItem('luprunner_token');
    const isEdit = !!(slaId && slaId !== 'new');
    const url = isEdit ? `/api/v1/slas/${slaId}` : '/api/v1/slas';
    const method = isEdit ? 'PUT' : 'POST';

    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`SLA-Klasse '${name}' gespeichert`, 'success', 2500);
        }
        this.editingSlaId = null;
        this.isCreatingSla = false;
        await this.loadSlas();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Speichern fehlgeschlagen: ${err.detail || 'Unbekannter Fehler'}`);
      }
    } catch (e) {
      alert('Verbindungsfehler beim Speichern der SLA-Klasse.');
    }
  }

  openSlaEditor(sla = null) {
    if (sla) {
      this.startInlineSlaEdit(sla.id);
    } else {
      this.startInlineSlaCreate();
    }
  }

  async saveSla() {
    const nameInp = this.container.querySelector('#sla-name');
    const descInp = this.container.querySelector('#sla-description');
    const colorInp = this.container.querySelector('#sla-color');
    const globalInp = this.container.querySelector('#sla-is-global');
    const scopeInp = this.container.querySelector('#sla-scope');

    const p90Inp = this.container.querySelector('#sla-p90');
    const p95Inp = this.container.querySelector('#sla-p95');
    const p99Inp = this.container.querySelector('#sla-p99');
    const maxInp = this.container.querySelector('#sla-max');
    const avgInp = this.container.querySelector('#sla-avg');
    const ttfbInp = this.container.querySelector('#sla-ttfb');
    const errorInp = this.container.querySelector('#sla-error-rate');
    const minReqInp = this.container.querySelector('#sla-min-requests');

    const consecInp = this.container.querySelector('#sla-consecutive-breaches');
    const warmupInp = this.container.querySelector('#sla-warmup-grace');
    const abortInp = this.container.querySelector('#sla-abort-on-breach');

    const name = nameInp ? nameInp.value.trim() : '';
    if (!name) {
      alert('Bitte geben Sie einen Namen für die SLA-Klasse ein.');
      return;
    }

    const payload = {
      name,
      description: descInp ? descInp.value.trim() : '',
      color: colorInp ? colorInp.value : '#10b981',
      is_global: globalInp ? globalInp.checked : true,
      project_id: (globalInp && globalInp.checked) ? null : (this.project?.id || null),
      metrics: {
        scope: scopeInp ? scopeInp.value : 'both',
        p90_ms: p90Inp?.value ? parseInt(p90Inp.value, 10) : null,
        p95_ms: p95Inp?.value ? parseInt(p95Inp.value, 10) : 500,
        p99_ms: p99Inp?.value ? parseInt(p99Inp.value, 10) : null,
        max_ms: maxInp?.value ? parseInt(maxInp.value, 10) : null,
        avg_ms: avgInp?.value ? parseInt(avgInp.value, 10) : null,
        ttfb_p95_ms: ttfbInp?.value ? parseInt(ttfbInp.value, 10) : null,
        error_rate_pct: errorInp?.value ? parseFloat(errorInp.value) : 1.0,
        min_request_count: minReqInp?.value ? parseInt(minReqInp.value, 10) : null
      },
      tolerance: {
        consecutive_breaches: consecInp?.value ? parseInt(consecInp.value, 10) : 3,
        warmup_grace_seconds: warmupInp?.value ? parseInt(warmupInp.value, 10) : 15,
        error_rate_percent: errorInp?.value ? parseFloat(errorInp.value) : 1.0,
        abort_on_breach: abortInp ? abortInp.checked : false
      }
    };

    const token = localStorage.getItem('luprunner_token');
    const isEdit = !!(this.selectedSla?.id);
    const url = isEdit ? `/api/v1/slas/${this.selectedSla.id}` : '/api/v1/slas';
    const method = isEdit ? 'PUT' : 'POST';

    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`SLA-Klasse '${name}' gespeichert`, 'success', 2500);
        }
        this.isEditingSla = false;
        this.selectedSla = null;
        await this.loadSlas();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Speichern fehlgeschlagen: ${err.detail || 'Unbekannter Fehler'}`);
      }
    } catch (e) {
      alert('Verbindungsfehler beim Speichern der SLA-Klasse.');
    }
  }

  async deleteSla(slaId, slaName = '') {
    if (!confirm(`SLA-Klasse '${slaName || 'Ausgewählte SLA'}' wirklich löschen?`)) return;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/slas/${slaId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`SLA-Klasse gelöscht`, 'info', 2000);
        }
        this.isEditingSla = false;
        this.selectedSla = null;
        await this.loadSlas();
      }
    } catch (e) {
      alert('Fehler beim Löschen der SLA-Klasse.');
    }
  }

  // --- TESTZIELE & LASTPROFILE ACTIONS (INLINE TABLE EDITING) ---
  startInlineCriteriaCreate() {
    this.activeTab = 'criteria';
    this.isCreatingCriteria = true;
    this.editingCriteriaId = null;
    this.isEditingCriteria = false;
    this.render();
  }

  startInlineCriteriaEdit(critId) {
    this.activeTab = 'criteria';
    this.editingCriteriaId = critId;
    this.isCreatingCriteria = false;
    this.isEditingCriteria = false;
    this.render();
  }

  cancelInlineCriteria() {
    this.editingCriteriaId = null;
    this.isCreatingCriteria = false;
    this.isEditingCriteria = false;
    this.render();
  }

  async saveInlineCriteria(critId, rowElement) {
    if (!rowElement) return;
    const nameInp = rowElement.querySelector('.field-inline-crit-name');
    const descInp = rowElement.querySelector('.field-inline-crit-desc');
    const typeInp = rowElement.querySelector('.field-inline-crit-type');
    const vusInp = rowElement.querySelector('.field-inline-crit-vus');
    const rampInp = rowElement.querySelector('.field-inline-crit-ramp');
    const durInp = rowElement.querySelector('.field-inline-crit-duration');
    const rpsInp = rowElement.querySelector('.field-inline-crit-rps');
    const p95Inp = rowElement.querySelector('.field-inline-crit-p95');
    const errorInp = rowElement.querySelector('.field-inline-crit-error');

    const name = nameInp ? nameInp.value.trim() : '';
    if (!name) {
      alert('Bitte geben Sie einen Namen für das Lastprofil ein.');
      if (nameInp) nameInp.focus();
      return;
    }

    const id = (critId && critId !== 'new') ? critId : `crit_${Date.now()}`;
    const p95Val = p95Inp?.value ? parseInt(p95Inp.value, 10) : null;
    const item = {
      id,
      name,
      type: typeInp ? typeInp.value : 'load',
      target_vus: vusInp?.value ? parseInt(vusInp.value, 10) : 500,
      ramp_up: rampInp ? rampInp.value.trim() : '2m',
      duration: durInp ? durInp.value.trim() : '15m',
      target_rps: rpsInp?.value ? parseInt(rpsInp.value, 10) : 1000,
      p95_limit_ms: (!isNaN(p95Val) && p95Val > 0) ? p95Val : null,
      max_error_pct: errorInp?.value ? parseFloat(errorInp.value) : 0.5,
      description: descInp ? descInp.value.trim() : ''
    };

    const idx = this.criteriaList.findIndex(c => String(c.id) === String(id));
    if (idx !== -1) {
      this.criteriaList[idx] = item;
    } else {
      this.criteriaList.unshift(item);
    }

    await this.persistProjectConfig();
    this.editingCriteriaId = null;
    this.isCreatingCriteria = false;
    this.render();
    if (this.onCriteriaUpdated) this.onCriteriaUpdated(this.criteriaList);
    if (window.luprunnerNotify) window.luprunnerNotify(`Lastprofil '${name}' gespeichert`, 'success', 2500);
  }

  openCriteriaEditor(criteria = null) {
    if (criteria) {
      this.startInlineCriteriaEdit(criteria.id);
    } else {
      this.startInlineCriteriaCreate();
    }
  }

  async saveCriteria() {
    const nameInp = this.container.querySelector('#criteria-name');
    const typeInp = this.container.querySelector('#criteria-type');
    const vusInp = this.container.querySelector('#criteria-vus');
    const rampInp = this.container.querySelector('#criteria-rampup');
    const durInp = this.container.querySelector('#criteria-duration');
    const rpsInp = this.container.querySelector('#criteria-rps');
    const errorInp = this.container.querySelector('#criteria-error-pct');
    const p95Inp = this.container.querySelector('#criteria-p95');
    const descInp = this.container.querySelector('#criteria-description');

    const name = nameInp ? nameInp.value.trim() : '';
    if (!name) {
      alert('Bitte geben Sie einen Namen für das Lastprofil ein.');
      return;
    }

    const p95Val = p95Inp?.value ? parseInt(p95Inp.value, 10) : null;
    const item = {
      id: this.selectedCriteria?.id || `crit_${Date.now()}`,
      name,
      type: typeInp ? typeInp.value : 'load',
      target_vus: vusInp?.value ? parseInt(vusInp.value, 10) : 500,
      ramp_up: rampInp ? rampInp.value.trim() : '1m',
      duration: durInp ? durInp.value.trim() : '15m',
      target_rps: rpsInp?.value ? parseInt(rpsInp.value, 10) : 1000,
      max_error_pct: errorInp?.value ? parseFloat(errorInp.value) : 1.0,
      p95_limit_ms: (!isNaN(p95Val) && p95Val > 0) ? p95Val : null,
      description: descInp ? descInp.value.trim() : ''
    };

    const idx = this.criteriaList.findIndex(c => String(c.id) === String(item.id));
    if (idx !== -1) {
      this.criteriaList[idx] = item;
    } else {
      this.criteriaList.push(item);
    }

    await this.persistProjectConfig();
    this.isEditingCriteria = false;
    this.selectedCriteria = null;
    this.editingCriteriaId = null;
    this.isCreatingCriteria = false;
    this.render();
    if (this.onCriteriaUpdated) this.onCriteriaUpdated(this.criteriaList);
    if (window.luprunnerNotify) window.luprunnerNotify(`Lastprofil '${name}' gespeichert`, 'success', 2500);
  }

  async deleteCriteria(criteriaId) {
    if (!confirm('Dieses Lastprofil wirklich entfernen?')) return;
    this.criteriaList = this.criteriaList.filter(c => String(c.id) !== String(criteriaId));
    await this.persistProjectConfig();
    this.isEditingCriteria = false;
    this.selectedCriteria = null;
    this.editingCriteriaId = null;
    this.isCreatingCriteria = false;
    this.render();
    if (this.onCriteriaUpdated) this.onCriteriaUpdated(this.criteriaList);
    if (window.luprunnerNotify) window.luprunnerNotify('Lastprofil gelöscht', 'info', 2000);
  }

  // --- KANBAN BOARD & TASKS ACTIONS ---
  syncTaskDraftFromInputs() {
    if (!this.selectedTask) return;
    const titleInp = this.container.querySelector('#task-title');
    const statusInp = this.container.querySelector('#task-status');
    const prioInp = this.container.querySelector('#task-priority');
    const typeInp = this.container.querySelector('#task-type');
    const descInp = this.container.querySelector('#task-description');

    if (titleInp) this.selectedTask.title = titleInp.value;
    if (statusInp) this.selectedTask.status = statusInp.value;
    if (prioInp) this.selectedTask.priority = prioInp.value;
    if (typeInp) this.selectedTask.type = typeInp.value;
    if (descInp) this.selectedTask.description = descInp.value;
  }

  addScriptToCurrentTask(scriptId) {
    if (!this.selectedTask || !scriptId) return;
    this.syncTaskDraftFromInputs();
    const ids = new Set(this.selectedTask.script_ids || []);
    ids.add(String(scriptId));
    this.selectedTask.script_ids = Array.from(ids);
    this.render();
  }

  removeScriptFromCurrentTask(scriptId) {
    if (!this.selectedTask || !scriptId) return;
    this.syncTaskDraftFromInputs();
    const ids = (this.selectedTask.script_ids || []).filter(id => String(id) !== String(scriptId));
    this.selectedTask.script_ids = ids;
    if (String(this.selectedTask.script_id) === String(scriptId)) {
      this.selectedTask.script_id = ids[0] || null;
    }
    this.render();
  }

  openTaskEditor(task = null, initialValues = null) {
    this.activeTab = 'kanban';
    let scriptIds = [];
    if (task) {
      if (Array.isArray(task.script_ids)) scriptIds = [...task.script_ids];
      else if (task.script_id) scriptIds = [task.script_id];
    } else if (initialValues) {
      if (Array.isArray(initialValues.script_ids)) scriptIds = [...initialValues.script_ids];
      else if (initialValues.script_id) scriptIds = [initialValues.script_id];
    }

    this.selectedTask = task ? { ...task, script_ids: scriptIds } : {
      id: null,
      title: initialValues?.title || '',
      description: initialValues?.description || '',
      status: initialValues?.status || 'backlog',
      priority: initialValues?.priority || 'medium',
      type: initialValues?.type || 'story',
      script_ids: scriptIds,
      comments: [],
      history: [{ action: 'Task erstellt', timestamp: new Date().toISOString() }]
    };
    this.isEditingTask = true;
    this.render();
  }

  async saveTask() {
    this.syncTaskDraftFromInputs();

    const title = this.selectedTask?.title ? this.selectedTask.title.trim() : '';
    if (!title) {
      alert('Bitte geben Sie einen Titel für die Anforderung ein.');
      return;
    }

    const scriptIds = this.selectedTask?.script_ids || [];
    const allScripts = this.project?.scripts || [];
    const scriptNames = scriptIds.map(id => allScripts.find(s => String(s.id) === String(id))?.name).filter(Boolean);

    const isNew = !this.selectedTask?.id;
    const task = {
      ...(this.selectedTask || {}),
      id: this.selectedTask?.id || `task_${Date.now()}`,
      title,
      status: this.selectedTask?.status || 'backlog',
      priority: this.selectedTask?.priority || 'medium',
      type: this.selectedTask?.type || 'story',
      script_ids: scriptIds,
      script_names: scriptNames,
      script_id: scriptIds[0] || null,
      script_name: scriptNames[0] || null,
      description: this.selectedTask?.description ? this.selectedTask.description.trim() : '',
      comments: this.selectedTask?.comments || [],
      history: this.selectedTask?.history || []
    };

    if (isNew) {
      task.history.push({ action: `Task in Spalte '${task.status}' erstellt`, timestamp: new Date().toISOString() });
    }

    const idx = this.tasks.findIndex(t => String(t.id) === String(task.id));
    if (idx !== -1) {
      this.tasks[idx] = task;
    } else {
      this.tasks.push(task);
    }

    await this.persistProjectConfig();
    this.isEditingTask = false;
    this.selectedTask = null;
    this.render();
    if (this.onTasksUpdated) this.onTasksUpdated(this.tasks);
    if (window.luprunnerNotify) window.luprunnerNotify(`Task '${title}' gespeichert`, 'success', 2500);
  }

  async deleteTask(taskId) {
    if (!confirm('Diesen Task wirklich löschen?')) return;
    this.tasks = this.tasks.filter(t => String(t.id) !== String(taskId));
    await this.persistProjectConfig();
    this.isEditingTask = false;
    this.selectedTask = null;
    this.render();
    if (this.onTasksUpdated) this.onTasksUpdated(this.tasks);
  }

  async moveTask(taskId, direction) {
    const columns = ['backlog', 'todo', 'in_progress', 'done'];
    const task = this.tasks.find(t => String(t.id) === String(taskId));
    if (!task) return;

    const currIdx = columns.indexOf(task.status || 'backlog');
    const targetIdx = direction === 'right' ? Math.min(columns.length - 1, currIdx + 1) : Math.max(0, currIdx - 1);
    if (currIdx === targetIdx) return;

    task.status = columns[targetIdx];
    if (!task.history) task.history = [];
    task.history.unshift({ action: `Verschoben nach '${task.status}'`, timestamp: new Date().toISOString() });

    await this.persistProjectConfig();
    this.render();
    if (this.onTasksUpdated) this.onTasksUpdated(this.tasks);
  }

  async setTaskStatus(taskId, targetStatus) {
    const task = this.tasks.find(t => String(t.id) === String(taskId));
    if (!task || task.status === targetStatus) return;
    const oldStatus = task.status || 'backlog';
    task.status = targetStatus;
    if (!Array.isArray(task.history)) task.history = [];
    task.history.unshift({
      action: `Status per Drag & Drop von '${oldStatus}' nach '${targetStatus}' geändert`,
      timestamp: new Date().toISOString()
    });

    await this.persistProjectConfig();
    this.render();
    if (this.onTasksUpdated) this.onTasksUpdated(this.tasks);
    if (window.luprunnerNotify) {
      window.luprunnerNotify(`Task '${task.title}' verschoben nach ${targetStatus}`, 'success', 2000);
    }
  }

  async addComment(taskId, commentText) {
    const text = (commentText || '').trim();
    if (!text) return;
    const task = this.tasks.find(t => String(t.id) === String(taskId));
    if (!task) return;

    if (!task.comments) task.comments = [];
    task.comments.push({
      id: `comm_${Date.now()}`,
      author: 'You',
      text,
      timestamp: new Date().toISOString()
    });

    if (this.selectedTask && String(this.selectedTask.id) === String(taskId)) {
      this.selectedTask.comments = task.comments;
    }

    await this.persistProjectConfig();
    this.render();
  }

  async persistProjectConfig() {
    if (!this.project?.id) return;
    const token = localStorage.getItem('luprunner_token');
    const cfg = { ...(this.project.config_json || {}) };
    cfg.test_criteria = this.criteriaList;
    cfg.tasks = this.tasks;
    this.project.config_json = cfg;

    try {
      await fetch(`/api/v1/projects/${this.project.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          config_json: cfg
        })
      });
    } catch (e) {
      console.warn('Projektkonfiguration konnte nicht gespeichert werden:', e);
    }
  }

  bindEvents() {
    if (!this.container) return;

    // 1. Tab Switcher
    this.container.querySelectorAll('[data-backlog-tab]').forEach(btn => {
      btn.onclick = () => {
        this.activeTab = btn.getAttribute('data-backlog-tab');
        this.isEditingSla = false;
        this.editingSlaId = null;
        this.isCreatingSla = false;
        this.isEditingCriteria = false;
        this.editingCriteriaId = null;
        this.isCreatingCriteria = false;
        this.isEditingTask = false;
        this.render();
      };
    });

    // 2. SLA Events
    const btnRetry = this.container.querySelector('#btn-retry-slas');
    if (btnRetry) btnRetry.onclick = () => this.loadSlas();

    const btnCreateSla = this.container.querySelector('#btn-create-sla');
    if (btnCreateSla) btnCreateSla.onclick = () => this.startInlineSlaCreate();

    const btnBackSla = this.container.querySelector('#btn-back-to-sla-list');
    if (btnBackSla) btnBackSla.onclick = () => this.cancelInlineSla();

    const btnSaveSla = this.container.querySelector('#btn-save-sla');
    if (btnSaveSla) btnSaveSla.onclick = () => this.saveSla();

    const btnDeleteActiveSla = this.container.querySelector('#btn-delete-active-sla');
    if (btnDeleteActiveSla) {
      btnDeleteActiveSla.onclick = () => {
        const id = btnDeleteActiveSla.getAttribute('data-sla-id');
        this.deleteSla(id, this.selectedSla?.name);
      };
    }

    // SLA Row Click (Inline Edit Starten)
    this.container.querySelectorAll('[data-sla-row-id]').forEach(row => {
      row.onclick = (e) => {
        if (e.target.closest('button') || e.target.closest('input') || e.target.closest('select')) return;
        const id = row.getAttribute('data-sla-row-id');
        this.startInlineSlaEdit(id);
      };
    });

    this.container.querySelectorAll('.btn-edit-sla').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-sla-id');
        this.startInlineSlaEdit(id);
      };
    });

    this.container.querySelectorAll('.btn-inline-save-sla').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-sla-id');
        const row = btn.closest('tr');
        this.saveInlineSla(id, row);
      };
    });

    this.container.querySelectorAll('.btn-inline-cancel-sla').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.cancelInlineSla();
      };
    });

    this.container.querySelectorAll('.sla-inline-edit-row input').forEach(input => {
      input.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const row = input.closest('tr');
          const saveBtn = row?.querySelector('.btn-inline-save-sla');
          const id = saveBtn?.getAttribute('data-sla-id');
          this.saveInlineSla(id, row);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.cancelInlineSla();
        }
      };
    });

    this.container.querySelectorAll('.btn-delete-sla').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-sla-id');
        const name = btn.getAttribute('data-sla-name') || '';
        this.deleteSla(id, name);
      };
    });

    // 3. Testkriterien Events
    const btnCreateCrit = this.container.querySelector('#btn-create-criteria');
    if (btnCreateCrit) btnCreateCrit.onclick = () => this.startInlineCriteriaCreate();

    const btnBackCrit = this.container.querySelector('#btn-back-to-criteria');
    if (btnBackCrit) btnBackCrit.onclick = () => this.cancelInlineCriteria();

    const btnSaveCrit = this.container.querySelector('#btn-save-criteria');
    if (btnSaveCrit) btnSaveCrit.onclick = () => this.saveCriteria();

    const btnDeleteActiveCrit = this.container.querySelector('#btn-delete-active-criteria');
    if (btnDeleteActiveCrit) btnDeleteActiveCrit.onclick = () => this.deleteCriteria(this.selectedCriteria?.id);

    // Criteria Row Click (Inline Edit Starten)
    this.container.querySelectorAll('.criteria-table-row').forEach(row => {
      row.onclick = (e) => {
        if (e.target.closest('button') || e.target.closest('input') || e.target.closest('select')) return;
        const id = row.getAttribute('data-criteria-id');
        this.startInlineCriteriaEdit(id);
      };
    });

    this.container.querySelectorAll('.btn-edit-criteria').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-criteria-id');
        this.startInlineCriteriaEdit(id);
      };
    });

    this.container.querySelectorAll('.btn-inline-save-crit').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-crit-id');
        const row = btn.closest('tr');
        this.saveInlineCriteria(id, row);
      };
    });

    this.container.querySelectorAll('.btn-inline-cancel-crit').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.cancelInlineCriteria();
      };
    });

    this.container.querySelectorAll('.criteria-inline-edit-row input').forEach(input => {
      input.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const row = input.closest('tr');
          const saveBtn = row?.querySelector('.btn-inline-save-crit');
          const id = saveBtn?.getAttribute('data-crit-id');
          this.saveInlineCriteria(id, row);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.cancelInlineCriteria();
        }
      };
    });

    this.container.querySelectorAll('.btn-delete-criteria').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-criteria-id');
        this.deleteCriteria(id);
      };
    });

    // 4. Kanban & Task Events
    const btnCreateTask = this.container.querySelector('#btn-create-task');
    if (btnCreateTask) btnCreateTask.onclick = () => this.openTaskEditor(null);

    const btnBackKanban = this.container.querySelector('#btn-back-to-kanban');
    if (btnBackKanban) btnBackKanban.onclick = () => { this.isEditingTask = false; this.render(); };

    const btnSaveTask = this.container.querySelector('#btn-save-task');
    if (btnSaveTask) btnSaveTask.onclick = () => this.saveTask();

    const btnDeleteActiveTask = this.container.querySelector('#btn-delete-active-task');
    if (btnDeleteActiveTask) btnDeleteActiveTask.onclick = () => this.deleteTask(this.selectedTask?.id);

    // Skript hinzufügen & entfernen im Task Editor
    const btnAddScript = this.container.querySelector('#btn-add-script-link');
    const selectAddScript = this.container.querySelector('#task-add-script-select');
    if (btnAddScript && selectAddScript) {
      btnAddScript.onclick = () => {
        const val = selectAddScript.value;
        if (!val) {
          alert('Bitte wählen Sie ein Lasttest-Skript aus der Liste aus.');
          return;
        }
        this.addScriptToCurrentTask(val);
      };
    }

    this.container.querySelectorAll('[data-action="unlink-script"]').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const scriptId = btn.getAttribute('data-script-id');
        if (scriptId) {
          this.removeScriptFromCurrentTask(scriptId);
        }
      };
    });

    // Backlinks zu Skripten (aus Task Editor & Kanban Karten)
    this.container.querySelectorAll('[data-action="open-script"]').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const scriptId = btn.getAttribute('data-script-id');
        if (scriptId && window.openScriptInCodeEditor) {
          window.openScriptInCodeEditor(this.project, scriptId);
        }
      };
    });

    // Kanban Drag & Drop & Klick-Handler
    let draggedTaskId = null;

    this.container.querySelectorAll('.kanban-card').forEach(card => {
      card.addEventListener('dragstart', (e) => {
        draggedTaskId = card.getAttribute('data-task-id');
        e.dataTransfer.setData('text/plain', draggedTaskId);
        e.dataTransfer.effectAllowed = 'move';
        card.classList.add('opacity-40', 'scale-95');
      });

      card.addEventListener('dragend', () => {
        card.classList.remove('opacity-40', 'scale-95');
        this.container.querySelectorAll('.kanban-dropzone').forEach(dz => {
          dz.classList.remove('bg-indigo-500/10', 'border', 'border-dashed', 'border-indigo-500/50');
        });
      });

      card.onclick = (e) => {
        if (e.target.closest('button') || e.target.closest('[data-action]')) return;
        const id = card.getAttribute('data-task-id');
        const task = this.tasks.find(t => String(t.id) === String(id));
        if (task) this.openTaskEditor(task);
      };
    });

    this.container.querySelectorAll('.kanban-dropzone').forEach(dropzone => {
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        dropzone.classList.add('bg-indigo-500/10', 'border', 'border-dashed', 'border-indigo-500/50');
      });

      dropzone.addEventListener('dragleave', (e) => {
        if (!dropzone.contains(e.relatedTarget)) {
          dropzone.classList.remove('bg-indigo-500/10', 'border', 'border-dashed', 'border-indigo-500/50');
        }
      });

      dropzone.addEventListener('drop', async (e) => {
        e.preventDefault();
        dropzone.classList.remove('bg-indigo-500/10', 'border', 'border-dashed', 'border-indigo-500/50');
        const taskId = e.dataTransfer.getData('text/plain') || draggedTaskId;
        const targetStatus = dropzone.getAttribute('data-status');
        if (taskId && targetStatus) {
          await this.setTaskStatus(taskId, targetStatus);
        }
      });
    });

    this.container.querySelectorAll('.btn-move-task').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-task-id');
        const dir = btn.getAttribute('data-dir');
        this.moveTask(id, dir);
      };
    });

    const btnAddComment = this.container.querySelector('#btn-add-task-comment');
    const inpComment = this.container.querySelector('#input-task-comment');
    if (btnAddComment && inpComment) {
      btnAddComment.onclick = () => {
        if (this.selectedTask) {
          this.addComment(this.selectedTask.id, inpComment.value);
        }
      };
      inpComment.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (this.selectedTask) {
            this.addComment(this.selectedTask.id, inpComment.value);
          }
        }
      };
    }
  }
}
