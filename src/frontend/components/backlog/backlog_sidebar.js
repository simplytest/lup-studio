/**
 * backlog_sidebar.js
 * Controller für die Backlog & SLA Sidebar.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderBacklogSidebarTemplate } from './backlog_sidebar.template.js?v=20261030i';

export class BacklogSidebar {
  constructor(options = {}) {
    this.container = null;
    this.project = options.project || null;
    this.scope = 'backlog'; // 'backlog' = projektbezogen | 'goals' = globale SLAs & Testziele
    this.onSelectSla = options.onSelectSla || null;
    this.onSelectCriteria = options.onSelectCriteria || null;
    this.onSelectTask = options.onSelectTask || null;
    this.onOpenKanban = options.onOpenKanban || null;
    this.onCreateSla = options.onCreateSla || null;
    this.onCreateCriteria = options.onCreateCriteria || null;
    this.onCreateTask = options.onCreateTask || null;

    this.slaClasses = [];
    this.criteriaList = [];
    this.tasks = this.getDefaultTasks();

    this.selectedSlaId = null;
    this.selectedCriteriaId = null;
    this.selectedTaskId = null;

    this.collapsedSections = {
      slas: localStorage.getItem('luprunner_sla_sec_slas_collapsed') === 'true',
      criteria: localStorage.getItem('luprunner_sla_sec_criteria_collapsed') === 'true',
      tasks: localStorage.getItem('luprunner_sla_sec_tasks_collapsed') === 'true'
    };

    this.sectionHeights = {
      slas: parseInt(localStorage.getItem('luprunner_sla_sec_slas_height') || '160', 10)
    };

    this.width = parseInt(localStorage.getItem('luprunner_sidebar_width') || '260', 10);
    this.isLoading = false;
    this.error = '';
  }

  getDefaultTasks() {
    return [
      { id: 'task_1', title: 'Login & Token-Validierung Lasttest', status: 'done', priority: 'high', type: 'scenario', description: 'Automatisierte Authentifizierung mit 1.000 VUs testen.', comments: [], history: [] },
      { id: 'task_2', title: 'Warenkorb & Checkout Durchsatz', status: 'in_progress', priority: 'critical', type: 'scenario', description: 'Transaktions-Schwellwerte unter Spike-Bedingungen validieren.', comments: [], history: [] },
      { id: 'task_3', title: 'DB Connection Pool Tuning', status: 'todo', priority: 'high', type: 'tuning', description: 'Max Connections bei 5.000 VUs optimieren.', comments: [], history: [] },
      { id: 'task_4', title: 'Soak-Test über 4 Stunden planen', status: 'backlog', priority: 'medium', type: 'story', description: 'Speicherverbrauch und GC-Zyklen im Cluster beobachten.', comments: [], history: [] }
    ];
  }

  setScope(scope) {
    const next = scope === 'goals' ? 'goals' : 'backlog';
    if (this.scope === next) return;
    this.scope = next;
    // Auswahl zurücksetzen, damit keine entities aus dem anderen Bereich aktiv bleiben
    this.selectedSlaId = null;
    this.selectedCriteriaId = null;
    this.selectedTaskId = null;
  }

  setProject(project) {
    this.project = project;
    if (project?.config_json?.tasks) {
      this.tasks = project.config_json.tasks;
    }
    this.loadSlas();
    this.loadCriteria();
  }

  /** Wandelt eine API-Antwort der Tabelle test_criteria in das flache UI-Objekt um. */
  criterionFromApi(c) {
    return {
      id: c.id,
      name: c.name || '',
      description: c.description || '',
      is_global: c.is_global !== false,
      project_id: c.project_id || null,
      ...(c.payload || {})
    };
  }

  async loadCriteria() {
    const token = localStorage.getItem('luprunner_token');
    const url = this.project?.id
      ? `/api/v1/projects/${this.project.id}/test-criteria`
      : '/api/v1/test-criteria';

    try {
      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        this.criteriaList = data.map(c => this.criterionFromApi(c));
      }
    } catch (e) {
      console.warn('Fehler beim Laden der Testziele:', e);
    }
    this.render();
  }

  setSlas(slaClasses) {
    this.slaClasses = slaClasses || [];
    if (this.slaClasses.length > 0 && !this.selectedSlaId) {
      this.selectedSlaId = this.slaClasses[0].id;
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
      scope: this.scope,
      slaClasses: this.slaClasses,
      selectedSlaId: this.selectedSlaId,
      criteriaList: this.criteriaList,
      selectedCriteriaId: this.selectedCriteriaId,
      tasks: this.tasks,
      selectedTaskId: this.selectedTaskId,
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
          const deltaY = moveEvt.clientY - startY;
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
