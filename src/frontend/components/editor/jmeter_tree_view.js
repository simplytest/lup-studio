/**
 * jmeter_tree_view.js
 * Controller für die visuelle Apache JMeter Baum- & Komponentenansicht.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (AGENTS.md Regel 1).
 */

import { renderJMeterToolbarTemplate } from './jmeter_tree_view.template.js';
import { jmeterTreeDomMixin } from './jmeter_tree_dom_mixin.js';
import { jmeterTreeEventsMixin } from './jmeter_tree_events_mixin.js';
import { jmeterTreeElementOpsMixin } from './jmeter_tree_element_ops_mixin.js';
import { jmeterTreeTemplatesMixin } from './jmeter_tree_templates_mixin.js';

export class JMeterTreeView {
  constructor({ onXmlChanged, onViewModeChanged, onSaveShortcut, onSelectionChanged, onTogglePalette }) {
    this.onXmlChanged = onXmlChanged;
    this.onViewModeChanged = onViewModeChanged;
    this.onSaveShortcut = onSaveShortcut;
    this.onSelectionChanged = onSelectionChanged;
    this.onTogglePalette = onTogglePalette;

    this.container = null;
    this.xmlString = '';
    this.xmlDoc = null;
    this.parsedTree = [];
    this.nodesMap = new Map();
    this.selectedNodeId = null;
    this.selectedNode = null;
    this.collapsedNodeIds = new Set();
    this.treeSearchQuery = '';
    this.treeWidth = parseInt(localStorage.getItem('luprunner_jmeter_tree_width') || '340', 10);
    this.isAddMenuOpen = false;
    this.insertPosition = 'after'; // 'after' | 'before' | 'child'
    this.activeViewMode = 'tree'; // 'tree' | 'code'
    this.isHelperCollapsed = false;
    this.isLaunching = false;
    this.isDraggingSplitter = false;
    this.idCounter = 0;
    this._pendingScrollToNodeId = null;
    this._keyboardBound = false;

    this.project = null;
    this.activeScript = null;
  }

  _notifySelectionChanged() {
    if (this.onSelectionChanged) {
      try {
        this.onSelectionChanged(this.selectedNode);
      } catch (err) {
        console.warn('Error in onSelectionChanged callback:', err);
      }
    }
  }

  setHelperCollapsed(collapsed) {
    this.isHelperCollapsed = !!collapsed;
    const toolbarHost = this.container?.querySelector('.relative.z-30.shrink-0');
    if (toolbarHost) {
      toolbarHost.innerHTML = renderJMeterToolbarTemplate({
        activeViewMode: this.activeViewMode,
        isAddMenuOpen: this.isAddMenuOpen,
        isLaunching: this.isLaunching,
        filename: this.activeScript?.name || 'test.jmx',
        insertPosition: this.insertPosition,
        hasSelection: !!this.selectedNode,
        isHelperCollapsed: this.isHelperCollapsed
      });
      if (window.lucide) window.lucide.createIcons();
      this.bindToolbarEvents();
    }
  }

  setContext(project, script) {
    this.project = project;
    this.activeScript = script;
  }

  setViewMode(mode) {
    this.activeViewMode = mode;
  }

  loadXml(xmlString, keepSelection = true) {
    if (typeof xmlString !== 'string') xmlString = '';
    this.xmlString = xmlString;

    try {
      const parser = new DOMParser();
      this.xmlDoc = parser.parseFromString(xmlString, 'text/xml');
      const parseError = this.xmlDoc.querySelector('parsererror');
      if (parseError) {
        console.warn('[JMeterTreeView] XML Parse Error:', parseError.textContent);
      }
    } catch (err) {
      console.error('[JMeterTreeView] Fehler beim Parsen des XMLs:', err);
    }

    this.rebuildTreeModel(keepSelection);
    if (this.container) {
      this.render();
    }
  }

  rebuildTreeModel(keepSelection = true) {
    this.parsedTree = [];
    this.nodesMap.clear();

    if (!this.xmlDoc) return;

    const rootHashTree = this.xmlDoc.querySelector('jmeterTestPlan > hashTree');
    if (rootHashTree) {
      this.parsedTree = this._parseHashTree(rootHashTree);
    }

    if (keepSelection && this.selectedNodeId && this.nodesMap.has(this.selectedNodeId)) {
      this.selectedNode = this.nodesMap.get(this.selectedNodeId);
    } else if (this.parsedTree.length > 0) {
      // Standardmäßig TestPlan oder erste ThreadGruppe auswählen
      const first = this.parsedTree[0];
      const target = (first.children && first.children.length > 0) ? first.children[0] : first;
      this.selectedNodeId = target.id;
      this.selectedNode = target;
    } else {
      this.selectedNodeId = null;
      this.selectedNode = null;
    }
    this._notifySelectionChanged();
  }

  async launchJMeterGui() {
    if (!this.project || !this.activeScript) {
      if (window.luprunnerNotify) window.luprunnerNotify('Kein aktives Projekt oder Skript gefunden.', 'error');
      return;
    }

    this.isLaunching = true;
    this.render();

    try {
      const token = localStorage.getItem('luprunner_token') || localStorage.getItem('access_token') || '';
      const res = await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.activeScript.id}/launch-jmeter`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        const hint = data.hint ? `\n\n${data.hint}` : '';
        alert(`${data.message || 'Fehler beim Starten von JMeter'}${hint}`);
      } else {
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`🚀 ${data.message}`, 'success', 4000);
        }
        if (window.outputTerminalAddLog) {
          window.outputTerminalAddLog(`🚀 Apache JMeter gestartet mit '${this.activeScript.name}' (${data.file_path || ''})`);
        }
      }
    } catch (err) {
      alert(`Fehler beim Starten von Apache JMeter: ${err.message}`);
    } finally {
      this.isLaunching = false;
      this.render();
    }
  }

  async reloadFromDisk() {
    if (!this.project || !this.activeScript) return;

    try {
      const token = localStorage.getItem('luprunner_token') || localStorage.getItem('access_token') || '';
      const res = await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.activeScript.id}/reload-from-disk`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'HTTP ' + res.status }));
        throw new Error(err.detail || 'Fehler beim Neuladen von Festplatte');
      }

      const data = await res.json();
      if (data.script && data.script.content) {
        this.loadXml(data.script.content, true);
        if (this.onXmlChanged) {
          this.onXmlChanged(data.script.content);
        }
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`✅ '${this.activeScript.name}' von der Festplatte neu geladen!`, 'success', 3000);
        }
      }
    } catch (err) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Fehler: ${err.message}`, 'error', 4000);
      }
    }
  }
}

Object.assign(
  JMeterTreeView.prototype,
  jmeterTreeDomMixin,
  jmeterTreeEventsMixin,
  jmeterTreeElementOpsMixin,
  jmeterTreeTemplatesMixin
);
