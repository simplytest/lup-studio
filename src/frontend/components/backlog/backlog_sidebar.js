/**
 * backlog_sidebar.js
 * Controller für die Backlog & SLA Sidebar.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderBacklogSidebarTemplate } from './backlog_sidebar.template.js';

export class BacklogSidebar {
  constructor(options = {}) {
    this.container = null;
    this.project = options.project || null;
    this.onSelectSla = options.onSelectSla || null;
    this.onSelectCriteria = options.onSelectCriteria || null;
    this.onSelectTask = options.onSelectTask || null;
    this.onOpenKanban = options.onOpenKanban || null;
    this.onCreateSla = options.onCreateSla || null;
    this.onCreateCriteria = options.onCreateCriteria || null;
    this.onCreateTask = options.onCreateTask || null;

    this.slaClasses = [];
    this.criteriaList = this.getDefaultCriteria();
    this.tasks = this.getDefaultTasks();

    this.selectedSlaId = null;
    this.selectedCriteriaId = null;
    this.selectedTaskId = null;
    this.activeEntity = null;

    this.collapsedSections = {
      slas: localStorage.getItem('luprunner_sla_sec_slas_collapsed') === 'true',
      criteria: localStorage.getItem('luprunner_sla_sec_criteria_collapsed') === 'true',
      tasks: localStorage.getItem('luprunner_sla_sec_tasks_collapsed') === 'true',
      props: localStorage.getItem('luprunner_sla_sec_props_collapsed') === 'true'
    };

    this.sectionHeights = {
      slas: parseInt(localStorage.getItem('luprunner_sla_sec_slas_height') || '160', 10),
      criteria: parseInt(localStorage.getItem('luprunner_sla_sec_criteria_height') || '160', 10),
      tasks: parseInt(localStorage.getItem('luprunner_sla_sec_tasks_height') || '160', 10),
      props: parseInt(localStorage.getItem('luprunner_sla_sec_props_height') || '180', 10)
    };

    this.width = parseInt(localStorage.getItem('luprunner_sidebar_width') || '260', 10);
    this.isLoading = false;
    this.error = '';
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
      { id: 'task_1', title: 'Login & Token-Validierung Lasttest', status: 'done', priority: 'high', type: 'scenario', description: 'Automatisierte Authentifizierung mit 1.000 VUs testen.', comments: [], history: [] },
      { id: 'task_2', title: 'Warenkorb & Checkout Durchsatz', status: 'in_progress', priority: 'critical', type: 'scenario', description: 'Transaktions-Schwellwerte unter Spike-Bedingungen validieren.', comments: [], history: [] },
      { id: 'task_3', title: 'DB Connection Pool Tuning', status: 'todo', priority: 'high', type: 'tuning', description: 'Max Connections bei 5.000 VUs optimieren.', comments: [], history: [] },
      { id: 'task_4', title: 'Soak-Test über 4 Stunden planen', status: 'backlog', priority: 'medium', type: 'story', description: 'Speicherverbrauch und GC-Zyklen im Cluster beobachten.', comments: [], history: [] }
    ];
  }

  setProject(project) {
    this.project = project;
    if (project?.config_json?.test_criteria) {
      this.criteriaList = project.config_json.test_criteria;
    }
    if (project?.config_json?.tasks) {
      this.tasks = project.config_json.tasks;
    }
    this.loadSlas();
  }

  setSlas(slaClasses) {
    this.slaClasses = slaClasses || [];
    if (this.slaClasses.length > 0 && !this.selectedSlaId) {
      this.selectedSlaId = this.slaClasses[0].id;
      this.activeEntity = { ...this.slaClasses[0], type: 'sla' };
    }
    this.render();
  }

  setCriteria(criteriaList) {
    this.criteriaList = criteriaList || [];
    this.render();
  }

  setTasks(tasks) {
    this.tasks = tasks || [];
    this.render();
  }

  selectSla(slaId) {
    this.selectedSlaId = slaId;
    this.selectedCriteriaId = null;
    this.selectedTaskId = null;
    const sla = this.slaClasses.find(s => String(s.id) === String(slaId));
    this.activeEntity = sla ? { ...sla, type: 'sla' } : null;
    this.render();
    if (this.onSelectSla && sla) {
      this.onSelectSla(sla);
    }
  }

  selectCriteria(criteriaId) {
    this.selectedCriteriaId = criteriaId;
    this.selectedSlaId = null;
    this.selectedTaskId = null;
    const crit = this.criteriaList.find(c => String(c.id) === String(criteriaId));
    this.activeEntity = crit ? { ...crit, type: 'criteria' } : null;
    this.render();
    if (this.onSelectCriteria && crit) {
      this.onSelectCriteria(crit);
    }
  }

  selectTask(taskId) {
    this.selectedTaskId = taskId;
    this.selectedSlaId = null;
    this.selectedCriteriaId = null;
    const task = this.tasks.find(t => String(t.id) === String(taskId));
    this.activeEntity = task ? { ...task, type: 'task' } : null;
    this.render();
    if (this.onSelectTask && task) {
      this.onSelectTask(task);
    }
  }

  render(container = null) {
    if (container) this.container = container;
    if (!this.container) return;

    this.width = parseInt(localStorage.getItem('luprunner_sidebar_width') || '260', 10);

    this.container.innerHTML = renderBacklogSidebarTemplate({
      projectName: this.project?.name || 'Projekt',
      slaClasses: this.slaClasses,
      selectedSlaId: this.selectedSlaId,
      criteriaList: this.criteriaList,
      selectedCriteriaId: this.selectedCriteriaId,
      tasks: this.tasks,
      selectedTaskId: this.selectedTaskId,
      activeEntity: this.activeEntity,
      collapsedSections: this.collapsedSections,
      sectionHeights: this.sectionHeights,
      isLoading: this.isLoading,
      error: this.error,
      width: this.width
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  async loadSlas() {
    this.isLoading = true;
    this.error = '';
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
        if (this.slaClasses.length > 0 && !this.selectedSlaId) {
          this.selectedSlaId = this.slaClasses[0].id;
          this.activeEntity = { ...this.slaClasses[0], type: 'sla' };
        }
      } else {
        const err = await res.json().catch(() => ({}));
        this.error = err.detail || 'Fehler beim Laden der SLAs.';
      }
    } catch (e) {
      this.error = 'Verbindungsfehler beim Laden der SLAs.';
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  bindEvents() {
    if (!this.container) return;

    // 1. SLA Auswahl
    this.container.querySelectorAll('.sidebar-sla-item').forEach(item => {
      item.onclick = () => {
        const id = item.getAttribute('data-sla-id');
        this.selectSla(id);
      };
    });

    // 2. SLA Bearbeiten Button
    this.container.querySelectorAll('.btn-sidebar-edit-sla').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-sla-id');
        this.selectSla(id);
      };
    });

    // 3. Testkriterien Auswahl
    this.container.querySelectorAll('.sidebar-criteria-item').forEach(item => {
      item.onclick = () => {
        const id = item.getAttribute('data-criteria-id');
        this.selectCriteria(id);
      };
    });

    // 4. Task Auswahl
    this.container.querySelectorAll('.sidebar-task-item').forEach(item => {
      item.onclick = () => {
        const id = item.getAttribute('data-task-id');
        this.selectTask(id);
      };
    });

    // 5. Buttons für neue Entitäten
    const btnAddSla = this.container.querySelector('#btn-sidebar-add-sla');
    if (btnAddSla) btnAddSla.onclick = () => this.onCreateSla && this.onCreateSla();

    const btnCreateFirstSla = this.container.querySelector('#btn-sidebar-create-first-sla');
    if (btnCreateFirstSla) btnCreateFirstSla.onclick = () => this.onCreateSla && this.onCreateSla();

    const btnAddCriteria = this.container.querySelector('#btn-sidebar-add-criteria');
    if (btnAddCriteria) btnAddCriteria.onclick = () => this.onCreateCriteria && this.onCreateCriteria();

    const btnAddTask = this.container.querySelector('#btn-sidebar-add-task');
    if (btnAddTask) btnAddTask.onclick = () => this.onCreateTask && this.onCreateTask();

    const btnOpenKanban = this.container.querySelector('#btn-sidebar-open-kanban');
    if (btnOpenKanban) btnOpenKanban.onclick = () => this.onOpenKanban && this.onOpenKanban();

    // 6. Refresh Button
    const btnRefresh = this.container.querySelector('#btn-sidebar-refresh-slas');
    if (btnRefresh) btnRefresh.onclick = () => this.loadSlas();

    // 7. Einklappbare Sektionen (Accordions)
    this.container.querySelectorAll('.sec-header[data-toggle-sec]').forEach(header => {
      header.onclick = (e) => {
        if (e.target.closest('button')) return;
        const secKey = header.getAttribute('data-toggle-sec');
        if (secKey && this.collapsedSections.hasOwnProperty(secKey)) {
          this.collapsedSections[secKey] = !this.collapsedSections[secKey];
          try {
            localStorage.setItem(`luprunner_sla_sec_${secKey}_collapsed`, String(this.collapsedSections[secKey]));
          } catch (_) {}
          this.render();
        }
      };
    });

    // 8. Resizable Sektionen (Horizontal Splitter zwischen Bereichen)
    this.container.querySelectorAll('.sec-splitter[data-split-sec]').forEach(splitter => {
      const secKey = splitter.getAttribute('data-split-sec');
      if (!secKey) return;

      splitter.onmousedown = (e) => {
        e.preventDefault();
        splitter.classList.add('is-dragging');
        const startY = e.clientY;
        const startHeight = this.sectionHeights[secKey] || 160;
        const contentEl = this.container.querySelector(`#sec-content-${secKey}`);

        document.body.style.cursor = 'ns-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          let deltaY = moveEvt.clientY - startY;
          if (secKey === 'props') {
            deltaY = startY - moveEvt.clientY; // Props zieht nach oben größer
          }
          const newHeight = Math.max(50, Math.min(600, startHeight + deltaY));
          this.sectionHeights[secKey] = newHeight;
          if (contentEl) contentEl.style.height = `${newHeight}px`;
        };

        const onMouseUp = () => {
          splitter.classList.remove('is-dragging');
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          try {
            localStorage.setItem(`luprunner_sla_sec_${secKey}_height`, String(this.sectionHeights[secKey]));
          } catch (_) {}
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      };
    });

    // 9. Vertikaler Sidebar Splitter Resize (Breite der Seitenleiste)
    const sidebarSplitter = this.container.querySelector('#backlog-sidebar-splitter');
    if (sidebarSplitter) {
      let isDragging = false;
      let startX = 0;
      let startWidth = this.width;

      sidebarSplitter.onmousedown = (e) => {
        isDragging = true;
        startX = e.clientX;
        startWidth = this.width;
        document.body.style.cursor = 'ew-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          if (!isDragging) return;
          const delta = moveEvt.clientX - startX;
          const newWidth = Math.max(180, Math.min(600, startWidth + delta));
          this.width = newWidth;
          try {
            localStorage.setItem('luprunner_sidebar_width', String(newWidth));
          } catch (_) {}
          const wrap = this.container.querySelector('#backlog-sidebar-wrap');
          if (wrap) wrap.style.width = `${newWidth}px`;
          const expWrap = document.getElementById('explorer-panel-wrap');
          if (expWrap) expWrap.style.width = `${newWidth}px`;
        };

        const onMouseUp = () => {
          isDragging = false;
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      };
    }
  }
}
