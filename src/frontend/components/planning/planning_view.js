/**
 * planning_view.js
 * Controller für den Test-Planungs-Assistenten (Phase P1).
 * Strikte Clean-Code-Trennung: nur State, Events, DOM-Selektoren und API-Calls.
 * Das gesamte Markup liegt in planning_view.template.js.
 *
 * 4-Bereiche-Architektur (integriert):
 *   - links: Anforderungsdokumente des aktiven Projekts (Liste + Hinzufügen)
 *   - Mitte: Review der generierten Szenarien & Tasks (Annehmen/Ablehnen/Bearbeiten)
 *   - oben: Toolbar (Analysieren / Generieren)
 *   - unten: Übernehmen-Leiste
 */

import { apiFetch } from '../../services/api_client.js';
import { logService } from '../../services/log_service.js';
import {
  renderPlanningViewTemplate,
  renderAppliedTaskEditorTemplate
} from './planning_view.template.js?v=20261127d';
import { renderMarkdown } from './markdown_renderer.js?v=20261126a';

export class PlanningView {
  constructor(options = {}) {
    this.container = null;
    this.notifications = options.notifications || null;
    this.currentUser = options.currentUser || null;

    // Projekt
    this.activeProject = null;
    this.projectId = null;

    // Dokumente
    this.documents = [];
    this.isLoadingDocs = false;
    this.docsError = null;
    this.docFilename = '';
    this.docText = '';
    this.isAddingDoc = false;

    // Analyse (assess)
    this.isAssessing = false;
    this.assessResult = null;
    this.assessError = null;
    this.questionAnswers = {}; // question text -> answer string
    this.isSavingAssessment = false;
    this.assessmentSavedAt = null; // ISO timestamp or null

    // Generierung (generate)
    this.isGenerating = false;
    this.generateError = null;
    this.reviewScenarios = [];
    this.reviewTasks = [];
    this.notes = [];

    // Übernahme (apply)
    this.isApplying = false;
    this.applyError = null;
    this.applyResult = null;

    // Übernommene Artefakte (aus der DB geladen, dauerhaft sichtbar)
    this.appliedScenarios = [];
    this.appliedTasks = [];
    this.isLoadingApplied = false;

    // Persistenter Monitoring-Bericht fuer Aktionen in diesem Projekt.
    this.activityEvents = [];
    this.isLoadingActivity = false;
    this.activityError = null;
    this.activityCollapsed = false;

    // Layout
    this.docsWidth = 320;
    this.docsCollapsed = false;
    this.collapsedGroups = { scenarios: false, tasks: false, notes: false };

    // Tabs im mittleren Bereich
    this.openTabs = [{
      id: 'review', name: 'Review', type: 'review', icon: 'sparkles',
      title: 'Generierte Szenarien & Tasks', isPreview: false
    }];
    this.activeTabId = 'review';
    this._monacoInstances = new Map(); // tabId -> monaco editor
  }

  mount(container) {
    this.container = container;
    this.render();
    if (this.projectId) {
      this.loadDocuments();
      this.loadAssessment();
      this.loadApplied();
      this.loadActivity();
    }
  }

  destroy() {
    this._monacoInstances.forEach((_, id) => this._disposeMonaco(id));
    if (this.container) this.container.innerHTML = '';
  }

  setProject(project) {
    const newId = project?.id || null;
    const switched = newId !== this.projectId;

    this.activeProject = project || null;
    this.projectId = newId;

    // Nur bei einem echten Projektwechsel den flüchtigen Review-Zustand
    // zurücksetzen. So bleiben generierte Vorschläge erhalten, wenn die Ansicht
    // (z. B. über die Activity Bar) erneut geöffnet wird.
    if (switched) {
      this.assessResult = null;
      this.assessError = null;
      this.questionAnswers = {};
      this.isSavingAssessment = false;
      this.assessmentSavedAt = null;
      this.generateError = null;
      this.applyResult = null;
      this.applyError = null;
      this.reviewScenarios = [];
      this.reviewTasks = [];
      this.notes = [];
      this.appliedScenarios = [];
      this.appliedTasks = [];
      this.activityEvents = [];
      this.activityError = null;
      this.activityCollapsed = false;
      this.openTabs = [{
        id: 'review', name: 'Review', type: 'review', icon: 'sparkles',
        title: 'Generierte Szenarien & Tasks', isPreview: false
      }];
      this.activeTabId = 'review';
      this._monacoInstances.forEach((_, id) => this._disposeMonaco(id));
    }

    if (this.container) {
      this.render();
      if (this.projectId) {
        this.loadDocuments();
        this.loadAssessment();
        this.loadApplied();
        this.loadActivity();
      }
    }
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  /**
   * Einheitliches Nutzer-Feedback. Bevorzugt den App-Header-Toast; die
   * Ausgabe-Instanz ist nur ein Fallback (sie besitzt keine `show()`-Methode).
   */
  _notify(message, type = 'info') {
    const appHeader = typeof window !== 'undefined' ? window.app?.appHeader : null;
    if (appHeader && typeof appHeader.showMessage === 'function') {
      appHeader.showMessage(message, type, 4500);
      return;
    }
    if (this.notifications && typeof this.notifications.show === 'function') {
      this.notifications.show(message, type);
    }
  }

  /**
   * Schreibt eine Meldung in das Output-Panel (Tab „Logs"). So bleiben Schritte
   * wie Analyse, Generierung oder Übernahme auch nach dem vergänglichen Toast
   * nachvollziehbar. `details` darf ein Objekt mit Zusatzdaten sein.
   */
  _log(level, message, details = null) {
    try {
      if (typeof window !== 'undefined' && window.logService) {
        window.logService.log(level, message, 'Planung', details, false);
      } else {
        console.log(`[Planung] ${message}`, details || '');
      }
    } catch (_) {}
  }

  /** Öffnet das Log-Panel, damit der Fortschritt eines laufenden Schritts sichtbar ist. */
  _openLogsPanel() {
    try {
      if (typeof window !== 'undefined' && typeof window.openLogsPanel === 'function') {
        window.openLogsPanel();
      }
    } catch (_) {}
  }

  async _syncBacklogTasks(createdTasks) {
    if (!Array.isArray(createdTasks) || createdTasks.length === 0) return;

    const app = typeof window !== 'undefined' ? window.app : null;
    const projectId = String(this.projectId || '');
    const projectCandidates = [
      app?.explorer?.activeProject,
      app?.activeProject,
      this.activeProject
    ];
    const project = projectCandidates.find(candidate =>
      candidate && String(candidate.id) === projectId
    );
    if (!project) return;

    const config = project.config_json || {};
    const displayedBacklogTasks = [
      String(app?.backlogView?.project?.id || '') === projectId ? app.backlogView.tasks : null,
      String(app?.backlogSidebar?.project?.id || '') === projectId ? app.backlogSidebar.tasks : null,
    ].find(Array.isArray);
    const existingTasks = Array.isArray(config.tasks)
      ? config.tasks
      : (displayedBacklogTasks || []);
    const existingIds = new Set(existingTasks.map(task => String(task.id)));
    const newTasks = createdTasks
      .filter(task => !existingIds.has(String(task.id)))
      .map(task => ({
        id: String(task.id),
        title: task.title || 'Task',
        description: task.description || '',
        type: task.type || 'task',
        priority: task.priority || 'medium',
        status: ['backlog', 'todo', 'in_progress', 'done'].includes(task.status)
          ? task.status
          : 'backlog',
        source_ref: task.source_ref || null,
        script_ids: Array.isArray(task.script_ids) ? task.script_ids : [],
        script_names: Array.isArray(task.script_names) ? task.script_names : [],
        script_id: task.script_id || null,
        script_name: task.script_name || null,
        comments: Array.isArray(task.comments) ? task.comments : [],
        history: Array.isArray(task.history) && task.history.length
          ? task.history
          : [{
            action: 'Aus dem Planungs-Assistenten übernommen',
            timestamp: task.created_at || new Date().toISOString(),
          }],
      }));

    const tasks = [...existingTasks, ...newTasks];
    project.config_json = { ...config, tasks };
    this.activeProject = project;
    if (app && String(app.activeProject?.id || '') === projectId) {
      app.activeProject = project;
    }
    if (app?.explorer && String(app.explorer.activeProject?.id || '') === projectId) {
      app.explorer.activeProject = project;
      if (Array.isArray(app.explorer.projects)) {
        app.explorer.projects = app.explorer.projects.map(item =>
          String(item.id) === projectId ? project : item
        );
      }
    }

    if (app?.backlogView) {
      app.backlogView.project = project;
      app.backlogView.tasks = tasks;
      if (typeof app.backlogView.onTasksUpdated === 'function') {
        app.backlogView.onTasksUpdated(tasks);
      }
    } else if (app?.backlogSidebar?.setTasks) {
      app.backlogSidebar.setTasks(tasks);
    }

    if (newTasks.length > 0) {
      try {
        const res = await apiFetch(`/api/v1/projects/${encodeURIComponent(projectId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config_json: { tasks } }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(this._errorMessage(err, `Status ${res.status}`));
        }
      } catch (err) {
        this._log('warning', `Backlog-Karten konnten nicht dauerhaft synchronisiert werden: ${err.message}`);
      }
    }
  }

  /**
   * Extrahiert eine lesbare Fehlermeldung aus einer Fehlerantwort.
   * `detail` kann ein String, ein Objekt oder ein Array (FastAPI-422) sein.
   */
  _errorMessage(err, fallback = 'Unbekannter Fehler') {
    if (!err) return fallback;
    const detail = err.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length) {
      return detail.map(d => d.msg || d.message || JSON.stringify(d)).join('; ');
    }
    if (detail && typeof detail === 'object') return JSON.stringify(detail);
    return err.message || fallback;
  }

  toggleGroup(key) {
    if (!key) return;
    this.collapsedGroups[key] = !this.collapsedGroups[key];
    this.render();
  }

  toggleDocsPanel() {
    this.docsCollapsed = !this.docsCollapsed;
    this.render();
  }

  render() {
    if (!this.container) return;

    // Scroll-Position des Review-Bereichs merken, damit ein Re-Render
    // (z. B. nach Annehmen/Ablehnen) die Ansicht nicht nach oben springen lässt.
    const prevScrollEl = this.container.querySelector('.planning-review-scroll');
    const prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;

    this.container.innerHTML = renderPlanningViewTemplate({
      projectId: this.projectId,
      documents: this.documents,
      isLoadingDocs: this.isLoadingDocs,
      docsError: this.docsError,
      docFilename: this.docFilename,
      docText: this.docText,
      isAddingDoc: this.isAddingDoc,
      isAssessing: this.isAssessing,
      assessResult: this.assessResult,
      assessError: this.assessError,
      questionAnswers: this.questionAnswers,
      isSavingAssessment: this.isSavingAssessment,
      assessmentSavedAt: this.assessmentSavedAt,
      isGenerating: this.isGenerating,
      generateError: this.generateError,
      reviewScenarios: this.reviewScenarios,
      reviewTasks: this.reviewTasks,
      notes: this.notes,
      isApplying: this.isApplying,
      applyError: this.applyError,
      applyResult: this.applyResult,
      appliedScenarios: this.appliedScenarios,
      appliedTasks: this.appliedTasks,
      isLoadingApplied: this.isLoadingApplied,
      activityEvents: this.activityEvents,
      isLoadingActivity: this.isLoadingActivity,
      activityError: this.activityError,
      activityCollapsed: this.activityCollapsed,
      docsCollapsed: this.docsCollapsed,
      collapsedGroups: this.collapsedGroups,
      openTabs: this.openTabs,
      activeTabId: this.activeTabId
    });
    this.bindEvents();
    if (window.lucide) window.lucide.createIcons();
    this._mountPreviewContent();

    const nextScrollEl = this.container.querySelector('.planning-review-scroll');
    if (nextScrollEl && prevScrollTop > 0) nextScrollEl.scrollTop = prevScrollTop;
  }

  bindEvents() {
    if (!this.container) return;

    // 1. Toolbar
    const btnAssess = this.container.querySelector('#btn-planning-assess');
    if (btnAssess) btnAssess.addEventListener('click', () => this.runAssess());

    const btnGenerate = this.container.querySelector('#btn-planning-generate');
    if (btnGenerate) btnGenerate.addEventListener('click', () => this.runGenerate());

    const activityToggle = this.container.querySelector('.js-planning-activity-toggle');
    if (activityToggle) {
      activityToggle.addEventListener('click', () => {
        this.activityCollapsed = !this.activityCollapsed;
        this.render();
      });
    }
    const activityRefresh = this.container.querySelector('.js-planning-activity-refresh');
    if (activityRefresh) activityRefresh.addEventListener('click', () => this.loadActivity());

    // 1b. Antworten auf offene Fragen (werden bei der Generierung mitgeschickt)
    this.container.querySelectorAll('.js-planning-question-answer').forEach(ta => {
      ta.addEventListener('input', (e) => {
        const q = ta.getAttribute('data-question');
        if (q != null) this.questionAnswers[q] = e.target.value;
        // Sobald sich eine Antwort aendert, ist der gespeicherte Stand veraltet.
        this.assessmentSavedAt = null;
      });
    });

    // 1c. Antworten uebernehmen und speichern
    const btnSaveAssessment = this.container.querySelector('.js-planning-save-assessment');
    if (btnSaveAssessment) {
      btnSaveAssessment.addEventListener('click', () => this.saveAssessment());
    }

    // 2. Dokumente hinzufügen
    const filenameInput = this.container.querySelector('#planning-doc-filename');
    if (filenameInput) {
      filenameInput.addEventListener('input', (e) => { this.docFilename = e.target.value; });
    }

    const textArea = this.container.querySelector('#planning-doc-text');
    if (textArea) {
      textArea.addEventListener('input', (e) => { this.docText = e.target.value; });
    }

    const fileInput = this.container.querySelector('#planning-doc-file');
    const btnUpload = this.container.querySelector('#btn-planning-upload');
    if (btnUpload && fileInput) {
      btnUpload.addEventListener('click', () => {
        fileInput.value = '';
        fileInput.click();
      });
      fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (file) this.addDocumentFromFile(file);
      });
    }

    const btnAddText = this.container.querySelector('#btn-planning-add-text');
    if (btnAddText) btnAddText.addEventListener('click', () => this.addDocumentFromText());

    // 3. Dokument löschen
    this.container.querySelectorAll('.js-planning-del-doc').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-doc-id');
        if (id) this.deleteDocument(id);
      });
    });

    // 3b. Dokument öffnen: Single-Click = Vorschau (kursiv), Double-Click = dauerhaft öffnen
    this.container.querySelectorAll('.planning-doc-item').forEach(item => {
      const docId = item.getAttribute('data-doc-id');
      const filename = item.getAttribute('data-doc-filename');
      const kind = item.getAttribute('data-doc-kind');
      if (!docId) return;
      item.addEventListener('click', (e) => {
        // Nur, wenn nicht der Löschen-Button geklickt wurde
        if (e.target.closest('.js-planning-del-doc')) return;
        this.openDocument(docId, filename, kind, { isPreview: true });
      });
      item.addEventListener('dblclick', (e) => {
        if (e.target.closest('.js-planning-del-doc')) return;
        this.openDocument(docId, filename, kind, { isPreview: false });
      });
    });

    // 3c. Tab-Wechsel & Schließen
    this.container.querySelectorAll('[data-planning-tab]').forEach(tabEl => {
      const tabId = tabEl.getAttribute('data-planning-tab');
      tabEl.addEventListener('click', (e) => {
        if (e.target.closest('.js-planning-tab-close')) return;
        this.activateTab(tabId);
      });
    });
    this.container.querySelectorAll('.js-planning-tab-close').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.closeTab(btn.getAttribute('data-planning-tab'));
      });
    });

    // 4. Review-Aktionen (Annehmen/Ablehnen/Bearbeiten)
    this.container.querySelectorAll('.js-planning-accept').forEach(btn => {
      btn.addEventListener('click', () => this.toggleDecision(btn.getAttribute('data-kind'), btn.getAttribute('data-ref'), 'accept'));
    });
    this.container.querySelectorAll('.js-planning-reject').forEach(btn => {
      btn.addEventListener('click', () => this.toggleDecision(btn.getAttribute('data-kind'), btn.getAttribute('data-ref'), 'reject'));
    });
    this.container.querySelectorAll('.js-planning-edit').forEach(btn => {
      btn.addEventListener('click', () => this.startEdit(btn.getAttribute('data-kind'), btn.getAttribute('data-ref')));
    });
    this.container.querySelectorAll('.js-planning-edit-save').forEach(btn => {
      btn.addEventListener('click', () => this.saveEdit(btn.getAttribute('data-kind'), btn.getAttribute('data-ref')));
    });
    this.container.querySelectorAll('.js-planning-edit-cancel').forEach(btn => {
      btn.addEventListener('click', () => this.cancelEdit(btn.getAttribute('data-kind'), btn.getAttribute('data-ref')));
    });

    // 4b. Sammel-Aktionen (alle annehmen / alle ablehnen)
    this.container.querySelectorAll('.js-planning-accept-all').forEach(btn => {
      btn.addEventListener('click', () => this.setAllDecisions(btn.getAttribute('data-kind'), 'accept'));
    });
    this.container.querySelectorAll('.js-planning-reject-all').forEach(btn => {
      btn.addEventListener('click', () => this.setAllDecisions(btn.getAttribute('data-kind'), 'reject'));
    });

    // 5. Übernehmen
    const btnApply = this.container.querySelector('#btn-planning-apply');
    if (btnApply) btnApply.addEventListener('click', () => this.applyAccepted());

    // 5b. Übernommene Tasks verwalten (Bearbeiten, Revalidieren, Verwerfen)
    this.container.querySelectorAll('.btn-edit-applied').forEach(btn => {
      btn.addEventListener('click', () => this.startEditAppliedTask(btn.getAttribute('data-id')));
    });
    this.container.querySelectorAll('.btn-revalidate-applied').forEach(btn => {
      btn.addEventListener('click', () => this.toggleAppliedTaskStatus(btn.getAttribute('data-id')));
    });
    this.container.querySelectorAll('.btn-discard-applied').forEach(btn => {
      btn.addEventListener('click', () => this.discardAppliedTask(btn.getAttribute('data-id')));
    });
    const btnDiscardAll = this.container.querySelector('#btn-discard-all-applied');
    if (btnDiscardAll) btnDiscardAll.addEventListener('click', () => this.discardAllApplied());

    // 5c. Review-Gruppen ein-/ausklappen (weniger Scrollen)
    this.container.querySelectorAll('.js-planning-group-toggle').forEach(btn => {
      btn.addEventListener('click', () => this.toggleGroup(btn.getAttribute('data-group')));
    });

    // 5c. Dokumentenspalte ein-/ausklappen
    const btnDocsToggle = this.container.querySelector('.js-planning-docs-toggle');
    if (btnDocsToggle) btnDocsToggle.addEventListener('click', () => this.toggleDocsPanel());

    // 6. Splitter (Breite der Dokumentenspalte)
    this._bindSplitter();

    // 7. Drag & Drop im Dokumenten-Panel
    this._bindDropzone();
  }

  _bindDropzone() {
    const panel = this.container.querySelector('[data-planning-dropzone]');
    if (!panel) return;
    let enterCount = 0;

    panel.addEventListener('dragenter', (e) => {
      if (!this._hasFiles(e)) return;
      e.preventDefault();
      enterCount++;
      panel.classList.add('is-drag-over');
    });
    panel.addEventListener('dragover', (e) => {
      if (!this._hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    panel.addEventListener('dragleave', (e) => {
      if (!this._hasFiles(e)) return;
      e.preventDefault();
      enterCount = Math.max(0, enterCount - 1);
      if (enterCount === 0) panel.classList.remove('is-drag-over');
    });
    panel.addEventListener('drop', async (e) => {
      if (!this._hasFiles(e)) return;
      e.preventDefault();
      enterCount = 0;
      panel.classList.remove('is-drag-over');
      const files = Array.from(e.dataTransfer.files || []);
      for (const file of files) {
        // nacheinander verarbeiten, damit die UI nicht überlädt
        await this.addDocumentFromFile(file);
      }
    });
  }

  _hasFiles(e) {
    return !!(e && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
  }

  // --- Tab-Logik (VS-Code-Preview-Verhalten) -----------------------------

  openDocument(docId, filename, kind, { isPreview = true } = {}) {
    const tabId = `doc:${docId}`;
    const existing = this.openTabs.find(t => t.id === tabId);

    if (existing) {
      // Bereits geöffnet: bei Double-Click von Vorschau auf dauerhaft upgraden
      if (!isPreview) existing.isPreview = false;
      this.activeTabId = tabId;
      this.render();
      return;
    }

    // Bei Vorschau: bestehende Vorschau-Tabs ersetzen (VS-Code-Preview-Verhalten)
    if (isPreview) {
      this.openTabs = this.openTabs.filter(t => !t.isPreview);
    }

    const tab = {
      id: tabId,
      name: filename || 'Dokument',
      type: 'preview',
      kind: kind || '',
      language: this._languageForKind(kind, filename),
      icon: this._iconForKind(kind),
      title: filename,
      isPreview,
      content: null,
      loading: true,
      error: null
    };
    this.openTabs.push(tab);
    this.activeTabId = tabId;
    this.render();
    this.loadTabContent(tabId, docId);
  }

  async loadTabContent(tabId, docId) {
    const tab = this.openTabs.find(t => t.id === tabId);
    if (!tab) return;
    try {
      const res = await apiFetch(`/api/v1/planning/documents/${encodeURIComponent(docId)}/content`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      tab.content = data.content || '';
      tab.kind = data.kind || tab.kind;
      tab.language = this._languageForKind(tab.kind, tab.name);
    } catch (err) {
      tab.error = `Inhalt konnte nicht geladen werden: ${err.message}`;
    } finally {
      tab.loading = false;
    }
    // Nur neu rendern, wenn der Tab noch aktiv ist (sonst nicht stoeren)
    if (this.activeTabId === tabId) this.render();
  }

  activateTab(tabId) {
    if (!this.openTabs.find(t => t.id === tabId)) return;
    this.activeTabId = tabId;
    this.render();
  }

  closeTab(tabId) {
    const idx = this.openTabs.findIndex(t => t.id === tabId);
    if (idx === -1) return;
    this._disposeMonaco(tabId);
    this.openTabs.splice(idx, 1);
    if (this.activeTabId === tabId) {
      // Auf Nachbar-Tab oder Review fallen
      const next = this.openTabs[idx] || this.openTabs[idx - 1] || this.openTabs[0];
      this.activeTabId = next ? next.id : 'review';
      if (!this.openTabs.find(t => t.id === 'review')) {
        this.openTabs.unshift({
          id: 'review', name: 'Review', type: 'review', icon: 'sparkles',
          title: 'Generierte Szenarien & Tasks', isPreview: false
        });
        this.activeTabId = 'review';
      }
    }
    this.render();
  }

  _iconForKind(kind) {
    const k = String(kind || '').toLowerCase();
    if (k === 'pdf') return 'file-text';
    if (k === 'docx' || k === 'doc') return 'file-text';
    if (k === 'openapi' || k === 'swagger') return 'file-json';
    if (k === 'har') return 'file-code';
    if (k === 'markdown' || k === 'md') return 'file-text';
    return 'file-text';
  }

  _languageForKind(kind, filename) {
    const k = String(kind || '').toLowerCase();
    const fn = String(filename || '').toLowerCase();
    if (k === 'openapi' || k === 'swagger' || fn.endsWith('.json') || k === 'har') return 'json';
    if (fn.endsWith('.yaml') || fn.endsWith('.yml')) return 'yaml';
    if (k === 'markdown' || fn.endsWith('.md')) return 'markdown';
    if (k === 'pdf' || k === 'docx' || k === 'doc') return 'plaintext';
    if (fn.endsWith('.txt') || k === 'text') return 'plaintext';
    return 'plaintext';
  }

  _mountPreviewContent() {
    const activeTab = this.openTabs.find(t => t.id === this.activeTabId);
    if (!activeTab || activeTab.type !== 'preview' || !activeTab.content) return;

    if (activeTab.language === 'markdown') {
      this._mountMarkdownPreview(activeTab);
    } else {
      this._mountPreviewMonaco(activeTab);
    }
  }

  _mountMarkdownPreview(tab) {
    const container = this.container.querySelector(`[data-planning-preview="${tab.id}"]`);
    if (!container) return;
    if (!document.body.contains(container)) return;
    try {
      container.innerHTML = renderMarkdown(tab.content);
    } catch (_) {
      container.textContent = String(tab.content);
    }
  }

  _mountPreviewMonaco(activeTab) {
    const container = this.container.querySelector(`[data-planning-preview="${activeTab.id}"]`);
    if (!container) return;

    // Bestehende Instanz wiederverwenden, falls der Container noch im DOM haengt
    let editor = this._monacoInstances.get(activeTab.id);
    if (editor) {
      const domNode = editor.getDomNode && editor.getDomNode();
      if (domNode && document.body.contains(domNode)) {
        try {
          editor.layout();
          return;
        } catch (_) {}
      }
      this._disposeMonaco(activeTab.id);
    }

    const mount = () => {
      if (!window.monaco) return;
      const language = activeTab.language || 'plaintext';
      const isLight = document.documentElement.classList.contains('light');
      const theme = isLight ? 'vscode-light-plus' : 'vscode-dark-plus';
      editor = window.monaco.editor.create(container, {
        value: String(activeTab.content),
        language,
        theme,
        readOnly: true,
        minimap: { enabled: false },
        lineNumbers: 'on',
        renderIndentGuides: true,
        renderLineHighlight: 'line',
        scrollBeyondLastLine: false,
        automaticLayout: true,
        fontSize: 13,
        fontLigatures: false,
        wordWrap: 'on',
        renderWhitespace: 'none',
        smoothScrolling: true,
        cursorBlinking: 'smooth',
        overviewRulerLanes: 0
      });
      this._monacoInstances.set(activeTab.id, editor);
    };

    if (window.monaco) {
      mount();
    } else {
      window.addEventListener('monaco-ready', mount, { once: true });
    }
  }

  _disposeMonaco(tabId) {
    const editor = this._monacoInstances.get(tabId);
    if (editor) {
      try { editor.dispose(); } catch (_) {}
      this._monacoInstances.delete(tabId);
    }
  }

  _bindSplitter() {
    const splitter = this.container.querySelector('#planning-splitter');
    const panel = this.container.querySelector('#planning-docs-panel');
    if (!splitter || !panel) return;

    splitter.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = this.docsWidth;

      const onMouseMove = (moveEv) => {
        const newWidth = Math.max(240, Math.min(640, startWidth + (moveEv.clientX - startX)));
        this.docsWidth = newWidth;
        panel.style.width = `${newWidth}px`;
      };
      const onMouseUp = () => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    });
  }

  // =========================================================================
  // API: Anforderungsdokumente
  // =========================================================================
  _kindFromFilename(filename) {
    const ext = String(filename || '').split('.').pop().toLowerCase();
    if (ext === 'pdf') return 'pdf';
    if (ext === 'docx') return 'docx';
    if (ext === 'har') return 'har';
    if (ext === 'json' || ext === 'yaml' || ext === 'yml') return 'openapi';
    return 'text';
  }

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
  }

  async loadDocuments() {
    if (!this.projectId) return;
    this.isLoadingDocs = true;
    this.docsError = null;
    this.render();
    try {
      const res = await apiFetch(`/api/v1/planning/documents?project_id=${encodeURIComponent(this.projectId)}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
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
  }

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
  }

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
  }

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
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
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
  }

  async deleteDocument(id) {
    this.docsError = null;
    try {
      const res = await apiFetch(`/api/v1/planning/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 404) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
      this._notify('Dokument gelöscht', 'info');
      this._log('info', 'Anforderungsdokument gelöscht.');
      // Zugehörigen Tab schließen, falls geöffnet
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
  }

  // =========================================================================
  // API: Analyse & Generierung
  // =========================================================================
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
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
      const data = await res.json();
      // Nur wiederherstellen, wenn noch keine aktuelle Analyse im State ist
      // (eine frische „Analysieren"-Ausführung darf nicht überschrieben werden).
      if (!this.assessResult && data && data.questions && data.questions.length) {
        this.assessResult = {
          mode: data.mode || this.assessResult?.mode || 'standard',
          document_count: this.assessResult?.document_count ?? 0,
          detail_level: this.assessResult?.detail_level ?? '',
          anchor_count: this.assessResult?.anchor_count ?? 0,
          questions: data.questions,
        };
        this.questionAnswers = data.answers || {};
        this.assessmentSavedAt = new Date().toISOString();
        this.render();
      }
    } catch (err) {
      console.error('[PlanningView] Einschätzung konnte nicht geladen werden:', err);
    }
  }

  async loadApplied() {
    if (!this.projectId) return;
    this.isLoadingApplied = true;
    this.render();
    try {
      const res = await apiFetch(
        `/api/v1/planning/applied?project_id=${encodeURIComponent(this.projectId)}`
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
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
  }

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
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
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
  }

  // =========================================================================
  // Übernommene Tasks verwalten (Bearbeiten / Revalidieren / Verwerfen)
  // =========================================================================

  /**
   * Aktiviert den Inline-Edit-Modus für einen übernommenen Task.
   * Titel und Beschreibung werden zu Eingabefeldern.
   */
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

    // Aktionen während des Editierens ausblenden
    const actionBtns = item.querySelector('.planning-item-actions');
    if (actionBtns) actionBtns.remove();

    if (window.lucide) window.lucide.createIcons();

    item.querySelector('.js-applied-save').addEventListener('click', () => this.saveAppliedTaskEdit(taskId));
    item.querySelector('.js-applied-cancel').addEventListener('click', () => this.cancelAppliedTaskEdit(taskId));

    const input = titleEl.querySelector('input');
    if (input) { input.focus(); input.select(); }
  }

  /**
   * Speichert die Änderungen eines editierten Tasks.
   */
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
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
      this._notify('Änderungen gespeichert.', 'success');
      this._log('success', `Übernommener Eintrag "${payload.title}" aktualisiert.`);
      await this.loadApplied();
    } catch (err) {
      console.error('[PlanningView] Task-Speicherung fehlgeschlagen:', err);
      this._notify(`Speichern fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Eintrag konnte nicht gespeichert werden: ${err.message}`);
    }
  }

  /**
   * Bricht die Bearbeitung ab und stellt den Originalzustand wieder her (per Re-Render).
   */
  cancelAppliedTaskEdit(taskId) {
    this.render();
  }

  /**
   * Wechselt den Status eines Tasks zwischen 'validated' und 'draft'.
   */
  async toggleAppliedTaskStatus(taskId) {
    const task = (this.appliedTasks || []).find(t => String(t.id) === String(taskId));
    const newStatus = task?.status === 'draft' ? 'validated' : 'draft';
    try {
      const res = await apiFetch(`/api/v1/planning/tasks/${taskId}?project_id=${encodeURIComponent(this.projectId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
      this._notify(`Status auf „${newStatus}" gesetzt.`, 'success');
      this._log('success', `Status des Eintrags "${task?.title || taskId}" auf „${newStatus}" gesetzt.`);
      await this.loadApplied();
    } catch (err) {
      console.error('[PlanningView] Status-Änderung fehlgeschlagen:', err);
      this._notify(`Status-Änderung fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Status-Änderung fehlgeschlagen: ${err.message}`);
    }
  }

  /**
   * Verwirft (löscht) einen übernommenen Task nach Bestätigung.
   */
  async discardAppliedTask(taskId) {
    const task = (this.appliedTasks || []).find(t => String(t.id) === String(taskId));
    const label = task?.title || 'diesen Eintrag';
    const confirmed = window.confirm(`Eintrag „${label}" wirklich verwerfen? Die zugehörige Flow-Datei bleibt erhalten.`);
    if (!confirmed) return;

    try {
      const res = await apiFetch(`/api/v1/planning/tasks/${taskId}?project_id=${encodeURIComponent(this.projectId)}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
      this._notify('Eintrag verworfen.', 'info');
      this._log('info', `Übernommener Eintrag "${label}" verworfen.`);
      await this.loadApplied();
    } catch (err) {
      console.error('[PlanningView] Verwerfen fehlgeschlagen:', err);
      this._notify(`Verwerfen fehlgeschlagen: ${err.message}`, 'error');
      this._log('error', `Eintrag konnte nicht verworfen werden: ${err.message}`);
    }
  }

  /**
   * Verwirft alle übernommenen Tasks eines Projekts nach Bestätigung.
   */
  async discardAllApplied() {
    const count = (this.appliedScenarios?.length || 0) + (this.appliedTasks?.length || 0);
    if (count === 0) return;
    const confirmed = window.confirm(
      `Alle ${count} übernommene${count === 1 ? 'n Eintrag' : ' Einträge'} wirklich verwerfen? ` +
      `Die zugehörigen Flow-Dateien bleiben erhalten.`
    );
    if (!confirmed) return;

    try {
      const res = await apiFetch(`/api/v1/planning/tasks?project_id=${encodeURIComponent(this.projectId)}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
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
          answers: this.questionAnswers,
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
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
  }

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
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
      this.assessResult = await res.json();
      // Antworten verwerfen, sobald sich die Frageliste ändert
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
  }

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
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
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
  }

  // =========================================================================
  // Review-Aktionen
  // =========================================================================
  _findItem(kind, ref) {
    const list = kind === 'task' ? this.reviewTasks : this.reviewScenarios;
    return list.find(x => String(x.ref) === String(ref)) || null;
  }

  toggleDecision(kind, ref, decision) {
    const item = this._findItem(kind, ref);
    if (!item) return;
    item.decision = (item.decision === decision) ? null : decision;
    item.editing = false;
    this.render();
  }

  /**
   * Wendet eine Entscheidung auf alle Vorschläge einer Gruppe an (alle annehmen
   * bzw. alle ablehnen). Sind bereits alle gleich entschieden, wird die Auswahl
   * wieder aufgehoben.
   */
  setAllDecisions(kind, decision) {
    const list = kind === 'task' ? this.reviewTasks : this.reviewScenarios;
    if (!list.length) return;
    const allSet = list.every(x => x.decision === decision);
    list.forEach(x => {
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
  }

  startEdit(kind, ref) {
    const item = this._findItem(kind, ref);
    if (!item) return;
    // Nur ein Element gleichzeitig bearbeiten
    [...this.reviewScenarios, ...this.reviewTasks].forEach(x => { x.editing = false; });
    item.editing = true;
    this.render();
  }

  cancelEdit(kind, ref) {
    const item = this._findItem(kind, ref);
    if (!item) return;
    item.editing = false;
    this.render();
  }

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
  }

  // =========================================================================
  // Übernehmen (apply)
  // =========================================================================
  async applyAccepted() {
    if (!this.projectId) return;
    const scenarios = this.reviewScenarios
      .filter(s => s.decision === 'accept')
      .map(s => ({
        ref: s.ref, name: s.name, description: s.description,
        test_type: s.test_type, workload_type: s.workload_type,
        criteria: s.criteria || [], source_ref: s.source_ref
      }));
    const tasks = this.reviewTasks
      .filter(t => t.decision === 'accept')
      .map(t => ({
        ref: t.ref, title: t.title, description: t.description,
        type: t.type, priority: t.priority, status: t.status, source_ref: t.source_ref
      }));

    if (scenarios.length === 0 && tasks.length === 0) {
      this.applyError = 'Bitte mindestens einen Vorschlag annehmen.';
      this._notify('Bitte mindestens einen Vorschlag annehmen.', 'warning');
      this.render();
      return;
    }

    // Wenn bereits übernommene Einträge existieren, nachfragen bevor etwas
    // überschrieben/ergänzt wird (kein stilles Überschreiben).
    const existingCount = (this.appliedScenarios?.length || 0) + (this.appliedTasks?.length || 0);
    if (existingCount > 0) {
      const confirmed = window.confirm(
        `Es existieren bereits ${existingCount} übernommene${existingCount === 1 ? 'r Eintrag' : ' Einträge'}. ` +
        `Neue Vorschläge werden hinzugefügt (bestehende Flows werden ggf. überschrieben). ` +
        `Fortfahren?`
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
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(this._errorMessage(err, `Status ${res.status}`));
      }
      this.applyResult = await res.json();
      // Übernommene Vorschläge aus der Review-Liste entfernen – sie sind jetzt
      // persistiert und erscheinen im Bereich „Übernommen". Es „verschwindet"
      // also nichts, sondern wandert sichtbar an seinen neuen Platz.
      this.reviewScenarios = this.reviewScenarios.filter(s => s.decision !== 'accept');
      this.reviewTasks = this.reviewTasks.filter(t => t.decision !== 'accept');
      this.activeTabId = 'review';
      await this.loadApplied();
      await this.loadActivity();
      // Explorer neu laden, damit die angelegten Datei-Skelette (Skripte/Flows)
      // sofort im Baum sichtbar sind.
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
}
