/**
 * planning_events_mixin.js
 * Rendering, DOM event binding, and drag-and-drop handling for PlanningView.
 */

import { renderPlanningViewTemplate } from './planning_view.template.js?v=20261127d';

export const planningEventsMixin = {
  /**
   * Renders the full planning workspace while preserving review scroll position
   * and re-mounting any active document preview.
   */
  render() {
    if (!this.container) return;

    // Preserve review scroll position so actions like accept/reject do not jump to top.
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
    window.lucide?.createIcons?.();
    this._mountPreviewContent();

    const nextScrollEl = this.container.querySelector('.planning-review-scroll');
    if (nextScrollEl && prevScrollTop > 0) nextScrollEl.scrollTop = prevScrollTop;
  },

  /** Binds all interactive controls across toolbar, documents, tabs, review, and layout. */
  bindEvents() {
    if (!this.container) return;

    this._bindToolbarAndAssessmentEvents();
    this._bindDocumentEvents();
    this._bindTabEvents();
    this._bindReviewEvents();
    this._bindAppliedAndLayoutEvents();
    this._bindSplitter();
    this._bindDropzone();
  },

  /** Binds toolbar actions, activity log controls, and assessment question inputs. */
  _bindToolbarAndAssessmentEvents() {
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

    // Open-question answers sent along during generation.
    this.container.querySelectorAll('.js-planning-question-answer').forEach((ta) => {
      ta.addEventListener('input', (e) => {
        const q = ta.getAttribute('data-question');
        if (q != null) this.questionAnswers[q] = e.target.value;
        // Mark saved state as stale as soon as any answer changes.
        this.assessmentSavedAt = null;
      });
    });

    const btnSaveAssessment = this.container.querySelector('.js-planning-save-assessment');
    if (btnSaveAssessment) {
      btnSaveAssessment.addEventListener('click', () => this.saveAssessment());
    }
  },

  /** Binds document upload/text inputs, deletion, and preview/pinned opening. */
  _bindDocumentEvents() {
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

    this.container.querySelectorAll('.js-planning-del-doc').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-doc-id');
        if (id) this.deleteDocument(id);
      });
    });

    // Single-click opens a preview tab; double-click pins the tab permanently.
    this.container.querySelectorAll('.planning-doc-item').forEach((item) => {
      const docId = item.getAttribute('data-doc-id');
      const filename = item.getAttribute('data-doc-filename');
      const kind = item.getAttribute('data-doc-kind');
      if (!docId) return;
      item.addEventListener('click', (e) => {
        if (e.target.closest('.js-planning-del-doc')) return;
        this.openDocument(docId, filename, kind, { isPreview: true });
      });
      item.addEventListener('dblclick', (e) => {
        if (e.target.closest('.js-planning-del-doc')) return;
        this.openDocument(docId, filename, kind, { isPreview: false });
      });
    });
  },

  /** Binds center-pane tab activation and close buttons. */
  _bindTabEvents() {
    this.container.querySelectorAll('[data-planning-tab]').forEach((tabEl) => {
      const tabId = tabEl.getAttribute('data-planning-tab');
      tabEl.addEventListener('click', (e) => {
        if (e.target.closest('.js-planning-tab-close')) return;
        this.activateTab(tabId);
      });
    });

    this.container.querySelectorAll('.js-planning-tab-close').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.closeTab(btn.getAttribute('data-planning-tab'));
      });
    });
  },

  /** Binds per-item and bulk review decisions plus inline edit actions. */
  _bindReviewEvents() {
    this.container.querySelectorAll('.js-planning-accept').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.toggleDecision(btn.getAttribute('data-kind'), btn.getAttribute('data-ref'), 'accept');
      });
    });
    this.container.querySelectorAll('.js-planning-reject').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.toggleDecision(btn.getAttribute('data-kind'), btn.getAttribute('data-ref'), 'reject');
      });
    });
    this.container.querySelectorAll('.js-planning-edit').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.startEdit(btn.getAttribute('data-kind'), btn.getAttribute('data-ref'));
      });
    });
    this.container.querySelectorAll('.js-planning-edit-save').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.saveEdit(btn.getAttribute('data-kind'), btn.getAttribute('data-ref'));
      });
    });
    this.container.querySelectorAll('.js-planning-edit-cancel').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cancelEdit(btn.getAttribute('data-kind'), btn.getAttribute('data-ref'));
      });
    });
    this.container.querySelectorAll('.js-planning-accept-all').forEach((btn) => {
      btn.addEventListener('click', () => this.setAllDecisions(btn.getAttribute('data-kind'), 'accept'));
    });
    this.container.querySelectorAll('.js-planning-reject-all').forEach((btn) => {
      btn.addEventListener('click', () => this.setAllDecisions(btn.getAttribute('data-kind'), 'reject'));
    });
  },

  /** Binds apply action, applied-task management, group toggles, and docs panel toggle. */
  _bindAppliedAndLayoutEvents() {
    const btnApply = this.container.querySelector('#btn-planning-apply');
    if (btnApply) btnApply.addEventListener('click', () => this.applyAccepted());

    this.container.querySelectorAll('.btn-edit-applied').forEach((btn) => {
      btn.addEventListener('click', () => this.startEditAppliedTask(btn.getAttribute('data-id')));
    });
    this.container.querySelectorAll('.btn-revalidate-applied').forEach((btn) => {
      btn.addEventListener('click', () => this.toggleAppliedTaskStatus(btn.getAttribute('data-id')));
    });
    this.container.querySelectorAll('.btn-discard-applied').forEach((btn) => {
      btn.addEventListener('click', () => this.discardAppliedTask(btn.getAttribute('data-id')));
    });

    const btnDiscardAll = this.container.querySelector('#btn-discard-all-applied');
    if (btnDiscardAll) btnDiscardAll.addEventListener('click', () => this.discardAllApplied());

    this.container.querySelectorAll('.js-planning-group-toggle').forEach((btn) => {
      btn.addEventListener('click', () => this.toggleGroup(btn.getAttribute('data-group')));
    });

    const btnDocsToggle = this.container.querySelector('.js-planning-docs-toggle');
    if (btnDocsToggle) btnDocsToggle.addEventListener('click', () => this.toggleDocsPanel());
  },

  /** Binds file drag-and-drop upload handling on the documents panel. */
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
        // Process sequentially to avoid overloading the UI and API.
        await this.addDocumentFromFile(file);
      }
    });
  },

  /** Returns true when a drag event carries file items. */
  _hasFiles(e) {
    return !!(e && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
  }
};
