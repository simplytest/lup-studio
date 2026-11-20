/**
 * editor.js
 * Monaco Editor Wrapper Komponente mit vertikalem Splitter, Tree-Kategorien und Mouse-Over Vorschau.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (AGENTS.md Regel 1).
 */

import { JMeterTreeView } from './jmeter_tree_view.js';
import { editorSnippetsMixin } from './editor_snippets_mixin.js?v=20261030i';
import { editorViewMixin } from './editor_view_mixin.js?v=20261030r';
import { editorEventsMixin } from './editor_events_mixin.js?v=20261030r';
import { editorTdmMixin } from './editor_tdm_mixin.js';

export class Editor {
  constructor(onContentChanged, onSaveShortcut, onSaveAsShortcut = null) {
    this.onContentChanged = onContentChanged;
    this.onSaveShortcut = onSaveShortcut;
    this.onSaveAsShortcut = onSaveAsShortcut;
    this.monacoInstance = null;
    this.diffEditorInstance = null;
    this.currentCode = '';
    this.currentFilename = 'main.js';
    this.isSilentUpdate = false;

    // Helper Panel State
    this.isHelperCollapsed = localStorage.getItem('luprunner_editor_helper_collapsed') === 'true';
    this.helperWidth = parseInt(localStorage.getItem('luprunner_editor_helper_width') || '300', 10);
    this.helperSearchQuery = '';
    // Rechtes Dock: aktiver Tab ist hier die einzige Quelle der Wahrheit.
    this.activeRightDockTab = localStorage.getItem('luprunner_right_dock_tab') === 'properties'
      ? 'properties'
      : 'snippets';
    this._dockEventListenerBound = false;
    
    // Geklappte Kategorien im Tree
    let savedCats = [];
    try {
      savedCats = JSON.parse(localStorage.getItem('luprunner_editor_collapsed_cats') || '[]');
    } catch (_) {}
    this.collapsedCategoryIds = new Set(Array.isArray(savedCats) ? savedCats : []);

    this.isDraggingSplitter = false;
    this.tooltipEl = null;
    this.projectSlas = [];
    this.projectTasks = [];
    this.activeScript = null;
    this.project = null;

    // Apache JMeter Visuelle Baumansicht & Komponenten-Palette
    this.jmeterViewMode = 'tree'; // 'tree' | 'code'
    this.jmeterPaletteSearchQuery = '';
    this.jmeterPaletteCollapsedCats = new Set();
    this.jmeterInsertPosition = 'after'; // 'after' | 'before' | 'child'
    this.noScriptHelperMode = localStorage.getItem('luprunner_no_script_helper_mode') || 'k6';

    this.jmeterTreeView = new JMeterTreeView({
      onXmlChanged: (newXml) => {
        this.currentCode = newXml;
        if (this.monacoInstance) {
          this.isSilentUpdate = true;
          this.monacoInstance.setValue(newXml);
          this.isSilentUpdate = false;
        }
        if (this.onContentChanged) {
          this.onContentChanged(newXml);
        }
      },
      onViewModeChanged: (mode) => {
        this.jmeterViewMode = mode;
        this.jmeterTreeView.setViewMode(mode);
        if (mode === 'code') {
          const xml = this.jmeterTreeView.serializeXml();
          this.currentCode = xml;
          if (this.monacoInstance) {
            this.isSilentUpdate = true;
            const model = this.monacoInstance.getModel();
            if (model) {
              window.monaco.editor.setModelLanguage(model, 'xml');
            }
            this.monacoInstance.setValue(xml);
            this.isSilentUpdate = false;
          }
        } else if (mode === 'tree') {
          const code = this.monacoInstance ? this.monacoInstance.getValue() : this.currentCode;
          this.jmeterTreeView.loadXml(code, true);
        }
        this.updateViewModes();
        this.layout();
      },
      onSelectionChanged: () => {
        this.updateHelperPanel();
      },
      onTogglePalette: () => {
        this.setHelperCollapsed(!this.isHelperCollapsed);
      },
      onSaveShortcut: () => {
        if (this.onSaveShortcut) {
          this.onSaveShortcut(this.getValue());
        }
      }
    });
  }

  setActiveScript(script, project = undefined) {
    this.activeScript = script;
    if (project !== undefined) {
      this.project = project;
      this.projectTasks = project?.config_json?.tasks || [];
    }
    this.jmeterTreeView.setContext(this.project, script);
    this.updateHelperPanel();
    this.updateViewModes();
  }

  detectLanguage(filename = '') {
    if (filename.endsWith('.jmx') || filename.endsWith('.xml')) return 'xml';
    if (filename.endsWith('.json') || filename.endsWith('.har')) return 'json';
    if (filename.endsWith('.md')) return 'markdown';
    return 'javascript';
  }

  setContent(code = '', filename = 'script.js') {
    this.hideDiff();
    this.currentCode = code;
    this.currentFilename = filename;

    const isJmx = filename.endsWith('.jmx');
    if (isJmx) {
      this.jmeterTreeView.setContext(this.project, this.activeScript || { name: filename });
      this.jmeterTreeView.loadXml(code, true);
    }

    if (this.monacoInstance) {
      this.isSilentUpdate = true;
      const model = this.monacoInstance.getModel();
      if (model) {
        window.monaco.editor.setModelLanguage(model, this.detectLanguage(filename));
        this.monacoInstance.setValue(code);
      }
      this.isSilentUpdate = false;
    }

    this.updateHelperPanel();
    this.updateViewModes();
    this.layout();
  }

  getValue() {
    const isJmx = (this.currentFilename || '').endsWith('.jmx');
    if (isJmx && this.jmeterViewMode === 'tree') {
      return this.jmeterTreeView.serializeXml();
    }
    return this.monacoInstance ? this.monacoInstance.getValue() : this.currentCode;
  }

  setReadOnly(readOnly) {
    if (this.monacoInstance) {
      this.monacoInstance.updateOptions({ readOnly });
    }
  }

  layout() {
    if (this.monacoInstance) {
      this.monacoInstance.layout();
      requestAnimationFrame(() => {
        if (this.monacoInstance) this.monacoInstance.layout();
      });
    }
    if (this.diffEditorInstance) {
      this.diffEditorInstance.layout();
    }
  }
}

Object.assign(
  Editor.prototype,
  editorSnippetsMixin,
  editorViewMixin,
  editorEventsMixin,
  editorTdmMixin
);
