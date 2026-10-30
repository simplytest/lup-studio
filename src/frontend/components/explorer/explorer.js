/**
 * Explorer Komponente (Dateibaum, Ordner & Skripte)
 * Mit Toolbar (Neues Projekt, Plus-Dropdown, Speichern, Editieren, Löschen, Alle Begleitdateien umschalten)
 * und VS Code Kontextmenü an allen Baum-Knoten.
 * 
 * Highlights:
 * - Fester Standardordner 'Skripte' (Root), der weder umbenannt noch gelöscht werden kann
 * - Klare Einmal-Hervorhebung: Entweder 'Skripte' oder der gewählte Ordner ist aktiv
 * - Klick-Switch: Klick auf anderen Ordner wechselt Fokus, Klick auf aktiven Ordner springt zurück zu 'Skripte' (Root)
 * - Höchste Kontraste in beiden Layouts (Dark & Light Theme)
 * - Synchronisation mit Git-Workspace auf der Festplatte
 * - Volles Kontextmenü an Ordnern und Skripten
 * - Drag & Drop und Menü für Skriptverschiebung (Begleitdateien als Schatten)
 * - Ein-/Ausklappen von Begleitdateien zur Platzersparnis
 */

import { ProjectModal } from './project_modal.js';
import { NewItemModal } from './new_item_modal.js';
import { SaveAsModal } from './save_as_modal.js';
import { RecorderModal as RecordModal } from '../recorder/recorder_modal.js';
import { ContextMenu } from './context_menu.js';
import { HarCatalogModal } from './har_catalog_modal.js';
import { renderPropertiesPanelTemplate } from './properties_panel.template.js';
import { renderExplorerTemplate } from './explorer.template.js';

import { explorerTreeRenderMixin } from './explorer_tree_render.js';
import { explorerEventsMixin } from './explorer_events.js';
import { explorerDndMixin } from './explorer_dnd.js';
import { explorerContextMenuMixin } from './explorer_context_menu.js';
import { explorerScriptOpsMixin } from './explorer_script_ops.js';
import { explorerProjectOpsMixin } from './explorer_project_ops.js';

export class Explorer {
  constructor(onScriptSelect, onSaveRequest, onProjectChange, onSaveAsRequest = null) {
    this.onScriptSelect = onScriptSelect;
    this.onSaveRequest = onSaveRequest;
    this.onSaveAsRequest = onSaveAsRequest;
    this.onProjectChange = onProjectChange;
    this.projects = [];
    this.activeProject = null;
    this.activeScriptId = null;
    this.activeCompanionFile = null;
    this.currentUser = null;
    this.selectedScriptIds = new Set();

    // Ordner- und Ansichtsstatus
    this.activeFolderId = null; // null = Standard-Root 'Skripte'
    this.targetImportFolderId = null;
    this.collapsedFolders = new Set(); // Eingeklappte Ordner ('root' oder folder.id)
    this.isPropertiesCollapsed = localStorage.getItem('luprunner_explorer_props_collapsed') === 'true';
    this.propertiesHeight = parseInt(localStorage.getItem('luprunner_explorer_props_height') || '220', 10);
    this.width = parseInt(localStorage.getItem('luprunner_sidebar_width') || '260', 10);

    this.projectModal = new ProjectModal(
      (newProj) => this.handleProjectCreated(newProj),
      (updatedProj) => this.handleProjectUpdated(updatedProj)
    );
    this.newItemModal = new NewItemModal(async (createdItem, type) => {
      await this.loadProjects();
      if (createdItem) {
        const isFlow = type === 'flow' || (createdItem.name || '').toLowerCase().endsWith('.flow.json') || (createdItem.name || '').toLowerCase().endsWith('.flow');
        if (isFlow && window.openFlowStudio) {
          window.openFlowStudio(this.activeProject, createdItem);
        } else if (type === 'script') {
          this.selectScript(createdItem.id);
        }
      }
    });
    this.saveAsModal = new SaveAsModal((newScript) => this.handleSaveAsCompleted(newScript));
    this.recordModal = new RecordModal((newScript) => this.handleScriptCreated(newScript));
    this.harCatalogModal = new HarCatalogModal(async () => {
      await this.loadProjects();
    });
    this.contextMenu = new ContextMenu();

    // Testrun Statuses pro Skript (grau / grün / rot)
    this.testrunStatuses = {};
    this.onShowScriptTestrun = null;

    window.addEventListener('luprunner:testrun_completed', (e) => {
      const detail = e.detail;
      if (detail && detail.script_name) {
        const failedReqs = detail.summary?.metrics?.failed_requests || 0;
        const checksFailed = detail.summary?.metrics?.checks?.failed || 0;
        const isFailed = (detail.exit_code !== 0) || (failedReqs > 0) || (checksFailed > 0);
        this.testrunStatuses[detail.script_name] = {
          status: isFailed ? 'failed' : 'ok',
          exit_code: detail.exit_code,
          failed_requests: failedReqs,
          checks_failed: checksFailed,
          total_calls: detail.summary?.total_calls || 0,
          timestamp: detail.summary?.timestamp || new Date().toISOString()
        };
        this.render();
      }
    });
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  async loadTestrunStatuses() {
    if (!this.activeProject) return;
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      const res = await fetch(`/api/v1/execution/statuses/${this.activeProject.id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        this.testrunStatuses = data.statuses || {};
      }
    } catch (e) {
      console.warn('Fehler beim Laden der Testrun-Status:', e);
    }
  }

  async loadProjects() {
    const token = localStorage.getItem('luprunner_token');
    if (!token) {
      this.projects = [];
      this.activeProject = null;
      this.testrunStatuses = {};
      this.render();
      return;
    }

    try {
      const res = await fetch('/api/v1/projects', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.projects = await res.json();
        if (this.projects.length > 0) {
          if (!this.activeProject || !this.projects.some(p => p.id === this.activeProject.id)) {
            this.activeProject = this.projects[0];
          } else {
            this.activeProject = this.projects.find(p => p.id === this.activeProject.id);
          }
          await this.loadTestrunStatuses();
          if (this.activeProject && this.activeProject.scripts) {
            const validIds = new Set(this.activeProject.scripts.map(s => s.id));
            for (const sid of this.selectedScriptIds) {
              if (!validIds.has(sid)) this.selectedScriptIds.delete(sid);
            }
          } else {
            this.selectedScriptIds.clear();
          }
        } else {
          this.activeProject = null;
          this.selectedScriptIds.clear();
          this.testrunStatuses = {};
        }
      }
    } catch (e) {
      console.error('Fehler beim Laden der Projekte:', e);
    }

    this.render();
    window.dispatchEvent(new CustomEvent('luprunner:scripts_updated', {
      detail: { project: this.activeProject }
    }));
  }

  escape(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    const hasProjects = this.projects && this.projects.length > 0;
    const isK6 = this.activeProject ? this.activeProject.engine_type === 'k6' : true;

    // Vorgerenderte Teilbereiche (Datei-/Ordnerbaum & Eigenschaften-Panel)
    const activeScript = (this.activeProject?.scripts || []).find(s => s.id === this.activeScriptId) || null;
    const treeHtml = this.renderTreeHtml();
    const propertiesPanelHtml = renderPropertiesPanelTemplate({
      isCollapsed: this.isPropertiesCollapsed,
      script: activeScript,
      project: this.activeProject,
      propertiesHeight: this.propertiesHeight
    });

    this.container.innerHTML = renderExplorerTemplate({
      width: this.width,
      hasProjects,
      isK6,
      hasActiveFolder: !!this.activeFolderId,
      followInTree: this.isFollowInTreeEnabled ? this.isFollowInTreeEnabled() : true,
      projects: this.projects,
      activeProjectId: this.activeProject ? this.activeProject.id : null,
      selectedCount: this.selectedScriptIds.size,
      treeHtml,
      propertiesPanelHtml
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();

    if (this.onProjectChange) {
      this.onProjectChange(this.activeProject);
    }
  }
}

Object.assign(Explorer.prototype, explorerTreeRenderMixin, explorerEventsMixin, explorerDndMixin, explorerContextMenuMixin, explorerScriptOpsMixin, explorerProjectOpsMixin);
