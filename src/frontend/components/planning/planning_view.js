/**
 * planning_view.js
 * Controller for the Test Planning Assistant workspace.
 * Strict separation of concerns: state, lifecycle, and coordination live here
 * and in dedicated ES-module mixins; all markup lives in planning_view.template.js.
 *
 * Integrated 4-region layout:
 *   - Left: project requirement documents (list + upload/text input)
 *   - Center: review of generated scenarios & tasks (accept/reject/edit) + preview tabs
 *   - Top: toolbar (assess / generate)
 *   - Bottom: apply bar & activity log
 */

import { apiFetch } from '../../services/api_client.js';
import { planningEventsMixin } from './planning_events_mixin.js';
import { planningPreviewMixin } from './planning_preview_mixin.js';
import { planningDataMixin } from './planning_data_mixin.js';
import { planningReviewMixin } from './planning_review_mixin.js';

function createDefaultReviewTab() {
  return {
    id: 'review',
    name: 'Review',
    type: 'review',
    icon: 'sparkles',
    title: 'Generierte Szenarien & Tasks',
    isPreview: false
  };
}

export class PlanningView {
  constructor(options = {}) {
    this.container = null;
    this.notifications = options.notifications || null;
    this.currentUser = options.currentUser || null;

    // Active project
    this.activeProject = null;
    this.projectId = null;

    // Requirement documents
    this.documents = [];
    this.isLoadingDocs = false;
    this.docsError = null;
    this.docFilename = '';
    this.docText = '';
    this.isAddingDoc = false;

    // Requirements assessment
    this.isAssessing = false;
    this.assessResult = null;
    this.assessError = null;
    this.questionAnswers = {}; // question text -> answer string
    this.isSavingAssessment = false;
    this.assessmentSavedAt = null; // ISO timestamp or null

    // Proposal generation
    this.isGenerating = false;
    this.generateError = null;
    this.reviewScenarios = [];
    this.reviewTasks = [];
    this.notes = [];

    // Proposal application
    this.isApplying = false;
    this.applyError = null;
    this.applyResult = null;

    // Persisted applied artifacts loaded from DB
    this.appliedScenarios = [];
    this.appliedTasks = [];
    this.isLoadingApplied = false;

    // Persistent monitoring activity events for this project
    this.activityEvents = [];
    this.isLoadingActivity = false;
    this.activityError = null;
    this.activityCollapsed = false;

    // Layout state
    this.docsWidth = 320;
    this.docsCollapsed = false;
    this.collapsedGroups = { scenarios: false, tasks: false, notes: false };

    // Center-pane tabs & preview Monaco instances
    this.openTabs = [createDefaultReviewTab()];
    this.activeTabId = 'review';
    this._monacoInstances = new Map(); // tabId -> monaco editor
  }

  /** Mounts the view into a DOM container and loads project planning data. */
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

  /** Disposes all preview Monaco instances and clears the mounted container. */
  destroy() {
    this._monacoInstances.forEach((_, id) => this._disposeMonaco(id));
    if (this.container) this.container.innerHTML = '';
  }

  /**
   * Updates the active project. Resets transient review state and disposes
   * preview editors only when switching to a different project ID.
   */
  setProject(project) {
    const newId = project?.id || null;
    const switched = newId !== this.projectId;

    this.activeProject = project || null;
    this.projectId = newId;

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
      this.openTabs = [createDefaultReviewTab()];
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

  /** Updates the current authenticated user context. */
  setCurrentUser(user) {
    this.currentUser = user;
  }

  /**
   * Displays unified user feedback, preferring the app header toast with
   * fallback to the injected notifications helper.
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

  /** Writes a structured entry to the Output Panel Logs tab. */
  _log(level, message, details = null) {
    try {
      if (typeof window !== 'undefined' && window.logService) {
        window.logService.log(level, message, 'Planung', details, false);
      } else {
        console.log(`[Planung] ${message}`, details || '');
      }
    } catch (_) {}
  }

  /** Opens the bottom Logs panel so progress of long-running operations stays visible. */
  _openLogsPanel() {
    try {
      if (typeof window !== 'undefined' && typeof window.openLogsPanel === 'function') {
        window.openLogsPanel();
      }
    } catch (_) {}
  }

  /** Synchronizes newly applied planning tasks into project config and backlog UI views. */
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
      String(app?.backlogSidebar?.project?.id || '') === projectId ? app.backlogSidebar.tasks : null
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
            timestamp: task.created_at || new Date().toISOString()
          }]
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
          body: JSON.stringify({ config_json: { tasks } })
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
   * Extracts a readable message from an API error payload.
   * Handles string, object, and FastAPI 422 array formats in `err.detail`.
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

  /** Toggles collapsed state for a review group (scenarios, tasks, notes). */
  toggleGroup(key) {
    if (!key) return;
    this.collapsedGroups[key] = !this.collapsedGroups[key];
    this.render();
  }

  /** Toggles visibility of the left documents sidebar. */
  toggleDocsPanel() {
    this.docsCollapsed = !this.docsCollapsed;
    this.render();
  }
}

Object.assign(
  PlanningView.prototype,
  planningEventsMixin,
  planningPreviewMixin,
  planningDataMixin,
  planningReviewMixin
);
