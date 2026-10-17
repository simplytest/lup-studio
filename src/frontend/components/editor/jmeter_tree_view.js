/**
 * jmeter_tree_view.js
 * Controller für die visuelle Apache JMeter Baum- & Komponentenansicht.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (AGENTS.md Regel 1).
 */

import {
  renderJMeterToolbarTemplate,
  renderJMeterTreeViewTemplate,
  renderJMeterPropertiesPanelTemplate,
  renderJMeterFullLayoutTemplate
} from './jmeter_tree_view.template.js';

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

  _parseHashTree(htEl, depth = 0) {
    const result = [];
    const children = Array.from(htEl.children);

    for (let i = 0; i < children.length; i++) {
      const el = children[i];
      if (el.tagName.toLowerCase() === 'hashtree') continue;

      let nodeId = el.getAttribute('data-jmeter-id');
      if (!nodeId) {
        nodeId = `jmx_node_${++this.idCounter}`;
        el.setAttribute('data-jmeter-id', nodeId);
      }

      const nextEl = el.nextElementSibling;
      const hasSubTree = nextEl && nextEl.tagName.toLowerCase() === 'hashtree';

      const node = {
        id: nodeId,
        tag: el.tagName,
        name: el.getAttribute('testname') || el.tagName,
        enabled: el.getAttribute('enabled') !== 'false',
        domElement: el,
        hashTreeElement: hasSubTree ? nextEl : null,
        props: this._extractProperties(el),
        children: hasSubTree ? this._parseHashTree(nextEl, depth + 1) : []
      };

      this.nodesMap.set(nodeId, node);
      result.push(node);

      if (hasSubTree) {
        i++; // Überspringe das zugehörige sibling hashTree
      }
    }

    return result;
  }

  _extractProperties(el) {
    const props = {};

    // 1. Alle Kindelemente wie <stringProp>, <boolProp>, <intProp>, <longProp>
    el.querySelectorAll('stringProp, boolProp, intProp, longProp').forEach(propEl => {
      // Sicherstellen, dass das Property zu diesem TestElement gehört (nicht zu Sub-Elementen)
      let p = propEl.parentElement;
      while (p && p !== el && (p.tagName.toLowerCase() === 'elementprop' || p.tagName.toLowerCase() === 'collectionprop')) {
        p = p.parentElement;
      }
      if (p === el) {
        const name = propEl.getAttribute('name');
        if (name && !(name in props)) {
          props[name] = propEl.textContent || '';
        }
      }
    });

    // 2. Spezialbehandlung HTTPSamplerProxy Body
    if (el.tagName === 'HTTPSamplerProxy') {
      const argValue = el.querySelector('elementProp[name="HTTPsampler.Arguments"] stringProp[name="Argument.value"]');
      props['body_text'] = argValue ? (argValue.textContent || '') : '';
    }

    // 3. Spezialbehandlung HeaderManager
    if (el.tagName === 'HeaderManager') {
      const headers = [];
      el.querySelectorAll('collectionProp[name="HeaderManager.headers"] > elementProp').forEach(hElem => {
        const hName = hElem.querySelector('stringProp[name="Header.name"]')?.textContent || '';
        const hVal = hElem.querySelector('stringProp[name="Header.value"]')?.textContent || '';
        headers.push({ name: hName, value: hVal });
      });
      props['headers'] = headers;
    }

    // 4. Spezialbehandlung ResponseAssertion Suchmuster
    if (el.tagName === 'ResponseAssertion') {
      const pattern = el.querySelector('collectionProp stringProp')?.textContent || '';
      props['test_string'] = pattern;
    }

    return props;
  }

  serializeXml() {
    if (!this.xmlDoc) return this.xmlString;
    const serializer = new XMLSerializer();
    let raw = serializer.serializeToString(this.xmlDoc);

    // Bereinige temporäre Attribute data-jmeter-id vor dem Speichern
    raw = raw.replace(/\s+data-jmeter-id="[^"]*"/g, '');
    this.xmlString = raw;

    if (this.onXmlChanged) {
      this.onXmlChanged(this.xmlString);
    }
    return this.xmlString;
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    const oldNodesContainer = this.container.querySelector('#jmeter-tree-nodes-container');
    const oldScrollTop = oldNodesContainer ? oldNodesContainer.scrollTop : 0;

    const filteredTree = this._getFilteredTree();

    this.container.innerHTML = renderJMeterFullLayoutTemplate({
      toolbarParams: {
        activeViewMode: this.activeViewMode,
        isAddMenuOpen: this.isAddMenuOpen,
        isLaunching: this.isLaunching,
        filename: this.activeScript?.name || 'test.jmx',
        insertPosition: this.insertPosition,
        hasSelection: !!this.selectedNode,
        isHelperCollapsed: this.isHelperCollapsed
      },
      treeParams: {
        parsedTree: filteredTree,
        selectedNode: this.selectedNode,
        collapsedNodeIds: this.collapsedNodeIds,
        treeSearchQuery: this.treeSearchQuery,
        treeWidth: this.treeWidth
      }
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();

    const newNodesContainer = this.container.querySelector('#jmeter-tree-nodes-container');
    if (this._pendingScrollToNodeId) {
      const targetId = this._pendingScrollToNodeId;
      this._pendingScrollToNodeId = null;
      requestAnimationFrame(() => {
        const rowEl = this.container.querySelector(`[data-node-id="${targetId}"]`);
        if (rowEl) {
          rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
    } else if (newNodesContainer && oldScrollTop > 0) {
      newNodesContainer.scrollTop = oldScrollTop;
    }
  }

  _getFilteredTree() {
    if (!this.treeSearchQuery.trim()) return this.parsedTree;
    const q = this.treeSearchQuery.toLowerCase();

    function filterNodes(nodes) {
      const res = [];
      nodes.forEach(n => {
        const matches = (n.name || '').toLowerCase().includes(q) || (n.tag || '').toLowerCase().includes(q);
        const filteredChildren = filterNodes(n.children || []);
        if (matches || filteredChildren.length > 0) {
          res.push({
            ...n,
            children: filteredChildren
          });
        }
      });
      return res;
    }

    return filterNodes(this.parsedTree);
  }

  bindEvents() {
    this.bindToolbarEvents();
    this.bindTreeAndPropertyEvents();
  }

  bindToolbarEvents() {
    if (!this.container) return;

    // 1. Toolbar Modus-Toggle (JMeter Baum vs. Code)
    const btnToggleTree = this.container.querySelector('#btn-jmx-toggle-tree');
    if (btnToggleTree) {
      btnToggleTree.onclick = () => {
        if (this.activeViewMode !== 'tree') {
          this.activeViewMode = 'tree';
          if (this.onViewModeChanged) this.onViewModeChanged('tree');
          this.render();
        }
      };
    }

    const btnToggleCode = this.container.querySelector('#btn-jmx-toggle-code');
    if (btnToggleCode) {
      btnToggleCode.onclick = () => {
        if (this.activeViewMode !== 'code') {
          this.activeViewMode = 'code';
          if (this.onViewModeChanged) this.onViewModeChanged('code');
        }
      };
    }

    // 2. Rechts-ausgerichteter Ausklappen-Button für Komponenten-Palette (wenn minimiert)
    const btnExpand = this.container.querySelector('#btn-expand-editor-helper');
    if (btnExpand) {
      btnExpand.onclick = (e) => {
        e.stopPropagation();
        if (this.onTogglePalette) this.onTogglePalette();
      };
    }

    // 3. In externer JMeter GUI starten
    const btnLaunchGui = this.container.querySelector('#btn-jmx-launch-gui');
    if (btnLaunchGui) {
      btnLaunchGui.onclick = () => this.launchJMeterGui();
    }

    // 4. Von Festplatte neu laden
    const btnReloadDisk = this.container.querySelector('#btn-jmx-reload-from-disk');
    if (btnReloadDisk) {
      btnReloadDisk.onclick = () => this.reloadFromDisk();
    }

    // 5. Baum-Suche
    const searchInput = this.container.querySelector('#jmeter-tree-search-input');
    if (searchInput) {
      searchInput.oninput = (e) => {
        this.treeSearchQuery = e.target.value;
        const main = this.container.querySelector('#jmeter-tree-main-view');
        if (main) {
          main.innerHTML = renderJMeterTreeViewTemplate({
            parsedTree: this._getFilteredTree(),
            selectedNode: this.selectedNode,
            collapsedNodeIds: this.collapsedNodeIds,
            treeSearchQuery: this.treeSearchQuery,
            treeWidth: this.treeWidth
          });
          if (window.lucide) window.lucide.createIcons();
          this.bindTreeAndPropertyEvents();
        }
      };
    }

    // Expand / Collapse All
    const btnExpandAll = this.container.querySelector('#btn-jmx-tree-expand-all');
    if (btnExpandAll) {
      btnExpandAll.onclick = () => {
        this.collapsedNodeIds.clear();
        this.render();
      };
    }

    const btnCollapseAll = this.container.querySelector('#btn-jmx-tree-collapse-all');
    if (btnCollapseAll) {
      btnCollapseAll.onclick = () => {
        this.nodesMap.forEach(n => {
          if (n.children && n.children.length > 0) this.collapsedNodeIds.add(n.id);
        });
        this.render();
      };
    }

    this.bindTreeAndPropertyEvents();
  }

  bindTreeAndPropertyEvents() {
    if (!this.container) return;

    // 1. Knotenauswahl
    this.container.querySelectorAll('.jmeter-tree-row').forEach(row => {
      row.onclick = (e) => {
        if (
          e.target.closest('.btn-toggle-node-collapse') ||
          e.target.closest('.btn-tree-duplicate') ||
          e.target.closest('.btn-tree-delete') ||
          e.target.closest('.btn-tree-move-up') ||
          e.target.closest('.btn-tree-move-down')
        ) return;

        const nodeId = row.getAttribute('data-node-id');
        if (nodeId && this.nodesMap.has(nodeId)) {
          this.selectedNodeId = nodeId;
          this.selectedNode = this.nodesMap.get(nodeId);
          this.updatePropertiesPanel();
          this.highlightSelectedNode();
          this.updateHeaderActionButtons();
          this._notifySelectionChanged();
        }
      };
    });

    // 2. Auf-/Zuklappen von Unterknoten
    this.container.querySelectorAll('.btn-toggle-node-collapse').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const nodeId = btn.getAttribute('data-node-id');
        if (nodeId) {
          if (this.collapsedNodeIds.has(nodeId)) {
            this.collapsedNodeIds.delete(nodeId);
          } else {
            this.collapsedNodeIds.add(nodeId);
          }
          this.render();
        }
      };
    });

    // 3. Duplizieren (Row)
    this.container.querySelectorAll('.btn-tree-duplicate').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const nodeId = btn.getAttribute('data-node-id');
        if (nodeId) this.duplicateElement(nodeId);
      };
    });

    // 4. Löschen (Row)
    this.container.querySelectorAll('.btn-tree-delete').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const nodeId = btn.getAttribute('data-node-id');
        if (nodeId) this.deleteElement(nodeId);
      };
    });

    // 5. Nach oben verschieben (Row)
    this.container.querySelectorAll('.btn-tree-move-up').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const nodeId = btn.getAttribute('data-node-id');
        if (nodeId) this.moveElementUp(nodeId);
      };
    });

    // 6. Nach unten verschieben (Row)
    this.container.querySelectorAll('.btn-tree-move-down').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const nodeId = btn.getAttribute('data-node-id');
        if (nodeId) this.moveElementDown(nodeId);
      };
    });

    // 7. Header Actions: Move Up, Move Down, Delete
    const btnHeaderMoveUp = this.container.querySelector('#btn-jmx-tree-move-up');
    if (btnHeaderMoveUp) {
      btnHeaderMoveUp.onclick = () => {
        if (this.selectedNodeId) this.moveElementUp(this.selectedNodeId);
      };
    }

    const btnHeaderMoveDown = this.container.querySelector('#btn-jmx-tree-move-down');
    if (btnHeaderMoveDown) {
      btnHeaderMoveDown.onclick = () => {
        if (this.selectedNodeId) this.moveElementDown(this.selectedNodeId);
      };
    }

    const btnHeaderDelete = this.container.querySelector('#btn-jmx-tree-delete');
    if (btnHeaderDelete) {
      btnHeaderDelete.onclick = () => {
        if (this.selectedNodeId) this.deleteElement(this.selectedNodeId);
      };
    }

    // 8. Globale Tastatur-Shortcuts (Alt+↑, Alt+↓, Entf)
    if (!this._keyboardBound) {
      this._keyboardBound = true;
      window.addEventListener('keydown', (e) => {
        if (!this.container || this.activeViewMode !== 'tree') return;
        const isEditingText = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
        if (isEditingText) return;

        if (e.altKey && e.key === 'ArrowUp') {
          e.preventDefault();
          if (this.selectedNodeId) this.moveElementUp(this.selectedNodeId);
        } else if (e.altKey && e.key === 'ArrowDown') {
          e.preventDefault();
          if (this.selectedNodeId) this.moveElementDown(this.selectedNodeId);
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedNodeId) {
          e.preventDefault();
          this.deleteElement(this.selectedNodeId);
        }
      });
    }

    // 9. Baum-Splitter Resizing
    this.initSplitter();

    // 10. Formularfelder im Eigenschaften-Panel binden
    this.bindPropertyInputs();
  }

  updateHeaderActionButtons() {
    const isMoveable = !!(this.selectedNode && this.selectedNode.tag !== 'TestPlan');
    const btnUp = this.container?.querySelector('#btn-jmx-tree-move-up');
    const btnDown = this.container?.querySelector('#btn-jmx-tree-move-down');
    const btnDel = this.container?.querySelector('#btn-jmx-tree-delete');

    [btnUp, btnDown].forEach(btn => {
      if (!btn) return;
      btn.disabled = !isMoveable;
      btn.classList.toggle('opacity-35', !isMoveable);
      btn.classList.toggle('cursor-not-allowed', !isMoveable);
      btn.classList.toggle('hover:bg-[var(--bg-hover)]', isMoveable);
      btn.classList.toggle('hover:text-amber-400', isMoveable);
    });

    if (btnDel) {
      btnDel.disabled = !isMoveable;
      btnDel.classList.toggle('opacity-35', !isMoveable);
      btnDel.classList.toggle('cursor-not-allowed', !isMoveable);
      btnDel.classList.toggle('hover:bg-rose-500/15', isMoveable);
    }
  }

  highlightSelectedNode() {
    this.container.querySelectorAll('.jmeter-tree-row').forEach(row => {
      const id = row.getAttribute('data-node-id');
      if (id === this.selectedNodeId) {
        row.classList.add('bg-indigo-600/20', 'text-white', 'border-l-2', 'border-indigo-500');
        row.classList.remove('hover:bg-[var(--bg-hover)]', 'text-[var(--text-main)]');
      } else {
        row.classList.remove('bg-indigo-600/20', 'text-white', 'border-l-2', 'border-indigo-500');
        row.classList.add('hover:bg-[var(--bg-hover)]', 'text-[var(--text-main)]');
      }
    });
  }

  updatePropertiesPanel() {
    if (!this.selectedNode) return;
    if (this.selectedNode.domElement) {
      this.selectedNode.props = this._extractProperties(this.selectedNode.domElement);
      this.selectedNode.name = this.selectedNode.domElement.getAttribute('testname') || this.selectedNode.tag;
      this.selectedNode.enabled = this.selectedNode.domElement.getAttribute('enabled') !== 'false';
    }
    const propContainer = this.container.querySelector('#jmeter-properties-container');
    if (propContainer) {
      propContainer.innerHTML = renderJMeterPropertiesPanelTemplate(this.selectedNode);
      if (window.lucide) window.lucide.createIcons();
      this.bindPropertyInputs();
    }
  }

  bindPropertyInputs() {
    if (!this.selectedNode || !this.container) return;
    const nodeEl = this.selectedNode.domElement;
    if (!nodeEl) return;

    // A. Allgemeine Felder
    const inputTestname = this.container.querySelector('#prop-testname');
    if (inputTestname) {
      inputTestname.oninput = (e) => {
        const val = e.target.value;
        nodeEl.setAttribute('testname', val);
        this.selectedNode.name = val;
        this.serializeXml();
        // Baum-Label aktualisieren
        const label = this.container.querySelector(`.jmeter-tree-row[data-node-id="${this.selectedNode.id}"] span.truncate`);
        if (label) label.textContent = val;
      };
    }

    const chkEnabled = this.container.querySelector('#prop-enabled');
    if (chkEnabled) {
      chkEnabled.onchange = (e) => {
        const enabled = e.target.checked;
        nodeEl.setAttribute('enabled', enabled ? 'true' : 'false');
        this.selectedNode.enabled = enabled;
        this.serializeXml();
        const row = this.container.querySelector(`.jmeter-tree-row[data-node-id="${this.selectedNode.id}"] span.truncate`);
        if (row) {
          row.classList.toggle('line-through', !enabled);
          row.classList.toggle('opacity-50', !enabled);
        }
      };
    }

    const inputComments = this.container.querySelector('#prop-comments');
    if (inputComments) {
      inputComments.oninput = (e) => {
        const val = e.target.value;
        this._setStringProp(nodeEl, 'TestPlan.comments', val);
        if (!this.selectedNode.props) this.selectedNode.props = {};
        this.selectedNode.props['TestPlan.comments'] = val;
        this.serializeXml();
      };
    }

    // B. HTTPSamplerProxy Felder
    this._bindInputToProp('#prop-HTTPSampler-protocol', 'HTTPSampler.protocol');
    this._bindInputToProp('#prop-HTTPSampler-domain', 'HTTPSampler.domain');
    this._bindInputToProp('#prop-HTTPSampler-port', 'HTTPSampler.port');
    this._bindInputToProp('#prop-HTTPSampler-path', 'HTTPSampler.path');
    this._bindInputToProp('#prop-HTTPSampler-method', 'HTTPSampler.method');
    this._bindCheckboxToProp('#prop-HTTPSampler-follow_redirects', 'HTTPSampler.follow_redirects');
    this._bindCheckboxToProp('#prop-HTTPSampler-use_keepalive', 'HTTPSampler.use_keepalive');

    const txtBody = this.container.querySelector('#prop-body-data');
    if (txtBody) {
      txtBody.oninput = (e) => {
        this._setHttpSamplerBody(nodeEl, e.target.value);
        this.serializeXml();
      };
    }

    // C. ThreadGroup Felder
    this._bindInputToProp('#prop-ThreadGroup-num_threads', 'ThreadGroup.num_threads');
    this._bindInputToProp('#prop-ThreadGroup-ramp_time', 'ThreadGroup.ramp_time');
    this._bindInputToProp('#prop-LoopController-loops', 'LoopController.loops');
    this._bindInputToProp('#prop-ThreadGroup-on_sample_error', 'ThreadGroup.on_sample_error');

    // D. TransactionController Felder
    this._bindCheckboxToProp('#prop-TransactionController-parent', 'TransactionController.parent');
    this._bindCheckboxToProp('#prop-TransactionController-includeTimers', 'TransactionController.includeTimers');

    // E. ConstantTimer Felder
    this._bindInputToProp('#prop-ConstantTimer-delay', 'ConstantTimer.delay');

    // F. ResponseAssertion Felder
    this._bindInputToProp('#prop-Assertion-test_field', 'Assertion.test_field');
    const inputTestString = this.container.querySelector('#prop-Assertion-test_string');
    if (inputTestString) {
      inputTestString.oninput = (e) => {
        this._setAssertionTestString(nodeEl, e.target.value);
        this.serializeXml();
      };
    }

    // G. RegexExtractor Felder
    this._bindInputToProp('#prop-RegexExtractor-refname', 'RegexExtractor.refname');
    this._bindInputToProp('#prop-RegexExtractor-regex', 'RegexExtractor.regex');
    this._bindInputToProp('#prop-RegexExtractor-template', 'RegexExtractor.template');
    this._bindInputToProp('#prop-RegexExtractor-match_number', 'RegexExtractor.match_number');
    this._bindInputToProp('#prop-RegexExtractor-default', 'RegexExtractor.default');

    // H. CookieManager Felder
    this._bindCheckboxToProp('#prop-CookieManager-clearEachIteration', 'CookieManager.clearEachIteration');

    // I. HeaderManager Header Zeilen
    this._bindHeaderManagerInputs(nodeEl);
  }

  _bindInputToProp(selector, propName) {
    const el = this.container.querySelector(selector);
    if (!el || !this.selectedNode?.domElement) return;
    const updateHandler = (e) => {
      const val = e.target.value;
      this._setStringProp(this.selectedNode.domElement, propName, val);
      if (!this.selectedNode.props) this.selectedNode.props = {};
      this.selectedNode.props[propName] = val;
      this.serializeXml();
    };
    el.oninput = updateHandler;
    el.onchange = updateHandler;
  }

  _bindCheckboxToProp(selector, propName) {
    const el = this.container.querySelector(selector);
    if (!el || !this.selectedNode?.domElement) return;
    el.onchange = (e) => {
      const val = e.target.checked;
      this._setBoolProp(this.selectedNode.domElement, propName, val);
      if (!this.selectedNode.props) this.selectedNode.props = {};
      this.selectedNode.props[propName] = val ? 'true' : 'false';
      this.serializeXml();
    };
  }

  _setStringProp(parentEl, propName, val) {
    let prop = parentEl.querySelector(`stringProp[name="${propName}"]`);
    if (!prop) {
      if (propName.startsWith('LoopController.') && parentEl.tagName === 'ThreadGroup') {
        let lc = parentEl.querySelector('elementProp[name="ThreadGroup.main_controller"]');
        if (lc) {
          prop = lc.querySelector(`stringProp[name="${propName}"]`);
          if (!prop) {
            prop = this.xmlDoc.createElement('stringProp');
            prop.setAttribute('name', propName);
            lc.appendChild(prop);
          }
        }
      }
      if (!prop) {
        prop = this.xmlDoc.createElement('stringProp');
        prop.setAttribute('name', propName);
        parentEl.appendChild(prop);
      }
    }
    prop.textContent = val;
  }

  _setBoolProp(parentEl, propName, val) {
    let prop = parentEl.querySelector(`boolProp[name="${propName}"]`);
    if (!prop) {
      prop = this.xmlDoc.createElement('boolProp');
      prop.setAttribute('name', propName);
      parentEl.appendChild(prop);
    }
    prop.textContent = val ? 'true' : 'false';
  }

  _setHttpSamplerBody(samplerEl, bodyText) {
    let argsColl = samplerEl.querySelector('elementProp[name="HTTPsampler.Arguments"]');
    if (!argsColl) {
      argsColl = this.xmlDoc.createElement('elementProp');
      argsColl.setAttribute('name', 'HTTPsampler.Arguments');
      argsColl.setAttribute('elementType', 'Arguments');
      argsColl.setAttribute('guiclass', 'HTTPArgumentsPanel');
      argsColl.setAttribute('testclass', 'Arguments');
      samplerEl.appendChild(argsColl);
    }
    let collProp = argsColl.querySelector('collectionProp[name="Arguments.arguments"]');
    if (!collProp) {
      collProp = this.xmlDoc.createElement('collectionProp');
      collProp.setAttribute('name', 'Arguments.arguments');
      argsColl.appendChild(collProp);
    }
    let argElem = collProp.querySelector('elementProp');
    if (!argElem) {
      argElem = this.xmlDoc.createElement('elementProp');
      argElem.setAttribute('name', '');
      argElem.setAttribute('elementType', 'HTTPArgument');
      collProp.appendChild(argElem);
    }
    let argVal = argElem.querySelector('stringProp[name="Argument.value"]');
    if (!argVal) {
      argVal = this.xmlDoc.createElement('stringProp');
      argVal.setAttribute('name', 'Argument.value');
      argElem.appendChild(argVal);
    }
    argVal.textContent = bodyText;
    if (this.selectedNode) {
      if (!this.selectedNode.props) this.selectedNode.props = {};
      this.selectedNode.props['body_text'] = bodyText;
    }
  }

  _setAssertionTestString(assertionEl, testStr) {
    let coll = assertionEl.querySelector('collectionProp[name="Asserion.test_strings"]');
    if (!coll) {
      coll = this.xmlDoc.createElement('collectionProp');
      coll.setAttribute('name', 'Asserion.test_strings');
      assertionEl.appendChild(coll);
    }
    let strProp = coll.querySelector('stringProp');
    if (!strProp) {
      strProp = this.xmlDoc.createElement('stringProp');
      coll.appendChild(strProp);
    }
    strProp.textContent = testStr;
    if (this.selectedNode) {
      if (!this.selectedNode.props) this.selectedNode.props = {};
      this.selectedNode.props['test_string'] = testStr;
    }
  }

  _bindHeaderManagerInputs(headerMgrEl) {
    const btnAddRow = this.container.querySelector('#btn-add-header-row');
    if (btnAddRow) {
      btnAddRow.onclick = () => {
        let coll = headerMgrEl.querySelector('collectionProp[name="HeaderManager.headers"]');
        if (!coll) {
          coll = this.xmlDoc.createElement('collectionProp');
          coll.setAttribute('name', 'HeaderManager.headers');
          headerMgrEl.appendChild(coll);
        }
        const hElem = this.xmlDoc.createElement('elementProp');
        hElem.setAttribute('name', '');
        hElem.setAttribute('elementType', 'Header');

        const nameProp = this.xmlDoc.createElement('stringProp');
        nameProp.setAttribute('name', 'Header.name');
        nameProp.textContent = 'Custom-Header';
        hElem.appendChild(nameProp);

        const valProp = this.xmlDoc.createElement('stringProp');
        valProp.setAttribute('name', 'Header.value');
        valProp.textContent = 'value';
        hElem.appendChild(valProp);

        coll.appendChild(hElem);

        this.serializeXml();
        this.rebuildTreeModel(true);
        this.updatePropertiesPanel();
      };
    }

    const tbody = this.container.querySelector('#jmeter-headers-tbody');
    if (!tbody) return;

    tbody.querySelectorAll('tr').forEach(row => {
      const idx = parseInt(row.querySelector('.btn-remove-header-row')?.getAttribute('data-row-idx'), 10);
      const nameInput = row.querySelector('.header-name-input');
      const valInput = row.querySelector('.header-value-input');
      const btnRemove = row.querySelector('.btn-remove-header-row');

      const headersColl = headerMgrEl.querySelector('collectionProp[name="HeaderManager.headers"]');
      const headerElements = headersColl ? Array.from(headersColl.querySelectorAll('elementProp')) : [];
      const currentHeaderEl = headerElements[idx];

      if (nameInput && currentHeaderEl) {
        nameInput.oninput = (e) => {
          let np = currentHeaderEl.querySelector('stringProp[name="Header.name"]');
          if (!np) {
            np = this.xmlDoc.createElement('stringProp');
            np.setAttribute('name', 'Header.name');
            currentHeaderEl.appendChild(np);
          }
          np.textContent = e.target.value;
          this.serializeXml();
        };
      }

      if (valInput && currentHeaderEl) {
        valInput.oninput = (e) => {
          let vp = currentHeaderEl.querySelector('stringProp[name="Header.value"]');
          if (!vp) {
            vp = this.xmlDoc.createElement('stringProp');
            vp.setAttribute('name', 'Header.value');
            currentHeaderEl.appendChild(vp);
          }
          vp.textContent = e.target.value;
          this.serializeXml();
        };
      }

      if (btnRemove && currentHeaderEl) {
        btnRemove.onclick = () => {
          currentHeaderEl.remove();
          this.serializeXml();
          this.rebuildTreeModel(true);
          this.updatePropertiesPanel();
        };
      }
    });
  }

  addElement(elementType, position = this.insertPosition) {
    if (!this.xmlDoc) return;

    const { elementXml, subTreeXml } = this._getTemplateForElement(elementType);
    const parser = new DOMParser();
    const docFrag = parser.parseFromString(`<root>${elementXml}${subTreeXml}</root>`, 'text/xml');

    const newTrackId = `jmeter_new_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    const newComponentEl = docFrag.documentElement.firstElementChild;
    if (newComponentEl) {
      newComponentEl.setAttribute('data-luprunner-track-id', newTrackId);
    }

    const importedNodes = Array.from(docFrag.documentElement.children).map(child =>
      this.xmlDoc.importNode(child, true)
    );

    const sel = this.selectedNode;

    if (sel && sel.domElement && sel.domElement.parentElement) {
      const parent = sel.domElement.parentElement;
      if (position === 'before') {
        // Vor dem ausgewählten Element einfügen
        importedNodes.forEach(node => {
          parent.insertBefore(node, sel.domElement);
        });
      } else if (position === 'after') {
        // Nach dem ausgewählten Element (+ hashTree) einfügen
        const refNode = sel.hashTreeElement ? sel.hashTreeElement.nextSibling : sel.domElement.nextSibling;
        importedNodes.forEach(node => {
          parent.insertBefore(node, refNode);
        });
      } else {
        // 'child': In den hashTree des ausgewählten Elements einfügen
        let childHashTree = sel.hashTreeElement;
        if (!childHashTree) {
          childHashTree = this.xmlDoc.createElement('hashTree');
          parent.insertBefore(childHashTree, sel.domElement.nextSibling);
          sel.hashTreeElement = childHashTree;
        }
        importedNodes.forEach(node => {
          childHashTree.appendChild(node);
        });
        this.collapsedNodeIds.delete(sel.id);
      }
    } else {
      // Fallback: An den Wurzel-HashTree des TestPlans anfügen
      const targetHashTree = this.xmlDoc.querySelector('jmeterTestPlan > hashTree > hashTree') ||
                             this.xmlDoc.querySelector('jmeterTestPlan > hashTree');
      if (targetHashTree) {
        importedNodes.forEach(node => {
          targetHashTree.appendChild(node);
        });
      }
    }

    this.serializeXml();
    this.rebuildTreeModel(false);

    // Finde das neu hinzugefügte Element im Baum
    let foundNewNode = null;
    for (const [id, node] of this.nodesMap.entries()) {
      if (node.domElement?.getAttribute('data-luprunner-track-id') === newTrackId) {
        node.domElement.removeAttribute('data-luprunner-track-id');
        foundNewNode = node;
        break;
      }
    }

    if (foundNewNode) {
      this.selectedNodeId = foundNewNode.id;
      this.selectedNode = foundNewNode;
      this._pendingScrollToNodeId = foundNewNode.id;

      // Alle Eltern-Knoten aufklappen, damit das Element direkt sichtbar ist
      let curr = foundNewNode.parent;
      while (curr) {
        this.collapsedNodeIds.delete(curr.id);
        curr = curr.parent;
      }
      this._notifySelectionChanged();
    }

    this.isAddMenuOpen = false;
    this.render();

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`JMeter Element '${elementType}' hinzugefügt`, 'success', 2000);
    }
  }

  moveElementUp(nodeId) {
    const node = this.nodesMap.get(nodeId);
    if (!node || node.tag === 'TestPlan' || !node.domElement || !node.domElement.parentElement) {
      return;
    }

    const parent = node.domElement.parentElement;
    let prevComp = null;
    let curr = node.domElement.previousSibling;
    while (curr) {
      if (curr.nodeType === 1 && curr.tagName.toLowerCase() !== 'hashtree') {
        prevComp = curr;
        break;
      }
      curr = curr.previousSibling;
    }

    if (!prevComp) {
      if (window.luprunnerNotify) window.luprunnerNotify('Element ist bereits an oberster Position.', 'info', 1500);
      return;
    }

    parent.insertBefore(node.domElement, prevComp);
    if (node.hashTreeElement) {
      parent.insertBefore(node.hashTreeElement, prevComp);
    }

    this.selectedNodeId = node.id;
    this.selectedNode = node;
    this._pendingScrollToNodeId = node.id;
    this.serializeXml();
    this.rebuildTreeModel(true);
    this.render();
  }

  moveElementDown(nodeId) {
    const node = this.nodesMap.get(nodeId);
    if (!node || node.tag === 'TestPlan' || !node.domElement || !node.domElement.parentElement) {
      return;
    }

    const parent = node.domElement.parentElement;
    const afterNode = node.hashTreeElement || node.domElement;
    let nextComp = null;
    let curr = afterNode.nextSibling;
    while (curr) {
      if (curr.nodeType === 1 && curr.tagName.toLowerCase() !== 'hashtree') {
        nextComp = curr;
        break;
      }
      curr = curr.nextSibling;
    }

    if (!nextComp) {
      if (window.luprunnerNotify) window.luprunnerNotify('Element ist bereits an unterster Position.', 'info', 1500);
      return;
    }

    let nextCompHashTree = nextComp.nextSibling;
    while (nextCompHashTree && (nextCompHashTree.nodeType !== 1 || nextCompHashTree.tagName.toLowerCase() !== 'hashtree')) {
      nextCompHashTree = nextCompHashTree.nextSibling;
    }

    const targetRef = nextCompHashTree ? nextCompHashTree.nextSibling : nextComp.nextSibling;

    parent.insertBefore(node.domElement, targetRef);
    if (node.hashTreeElement) {
      parent.insertBefore(node.hashTreeElement, targetRef);
    }

    this.selectedNodeId = node.id;
    this.selectedNode = node;
    this._pendingScrollToNodeId = node.id;
    this.serializeXml();
    this.rebuildTreeModel(true);
    this.render();
  }

  deleteElement(nodeId) {
    const node = this.nodesMap.get(nodeId);
    if (!node || node.tag === 'TestPlan') {
      if (window.luprunnerNotify) window.luprunnerNotify('Der Wurzel-TestPlan kann nicht gelöscht werden.', 'info');
      return;
    }

    const confirmDelete = window.confirm(`Möchtest du das JMeter-Element '${node.name}' wirklich entfernen?`);
    if (!confirmDelete) return;

    // Nächstes Element für die Selektion bestimmen
    let siblingToSelect = null;
    if (node.parent && Array.isArray(node.parent.children)) {
      const idx = node.parent.children.findIndex(c => c.id === node.id);
      if (idx > 0) {
        siblingToSelect = node.parent.children[idx - 1];
      } else if (idx < node.parent.children.length - 1) {
        siblingToSelect = node.parent.children[idx + 1];
      } else {
        siblingToSelect = node.parent;
      }
    }

    if (node.hashTreeElement) {
      node.hashTreeElement.remove();
    }
    if (node.domElement) {
      node.domElement.remove();
    }

    this.selectedNodeId = siblingToSelect ? siblingToSelect.id : null;
    this.selectedNode = siblingToSelect || null;
    this._pendingScrollToNodeId = this.selectedNodeId;
    this._notifySelectionChanged();
    this.serializeXml();
    this.rebuildTreeModel(true);
    this.render();

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`Element '${node.name}' gelöscht`, 'success', 2000);
    }
  }

  duplicateElement(nodeId) {
    const node = this.nodesMap.get(nodeId);
    if (!node || !node.domElement) return;

    const parent = node.domElement.parentElement;
    if (!parent) return;

    const clonedEl = node.domElement.cloneNode(true);
    clonedEl.removeAttribute('data-jmeter-id');
    const newTrackId = `jmeter_dup_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    clonedEl.setAttribute('data-luprunner-track-id', newTrackId);

    const origName = clonedEl.getAttribute('testname') || clonedEl.tagName;
    clonedEl.setAttribute('testname', `${origName} (Kopie)`);

    const clonedHashTree = node.hashTreeElement ? node.hashTreeElement.cloneNode(true) : this.xmlDoc.createElement('hashTree');

    const nextSibling = node.hashTreeElement ? node.hashTreeElement.nextSibling : node.domElement.nextSibling;
    parent.insertBefore(clonedEl, nextSibling);
    parent.insertBefore(clonedHashTree, clonedEl.nextSibling);

    this.serializeXml();
    this.rebuildTreeModel(false);

    let foundDupNode = null;
    for (const [id, n] of this.nodesMap.entries()) {
      if (n.domElement?.getAttribute('data-luprunner-track-id') === newTrackId) {
        n.domElement.removeAttribute('data-luprunner-track-id');
        foundDupNode = n;
        break;
      }
    }

    if (foundDupNode) {
      this.selectedNodeId = foundDupNode.id;
      this.selectedNode = foundDupNode;
      this._pendingScrollToNodeId = foundDupNode.id;
    }

    this.render();

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`Element '${origName}' dupliziert`, 'success', 2000);
    }
  }

  _getTemplateForElement(type) {
    switch (type) {
      case 'ThreadGroup':
        return {
          elementXml: `
            <ThreadGroup guiclass="ThreadGroupGui" testclass="ThreadGroup" testname="Thread Gruppe (1 VU)" enabled="true">
              <stringProp name="ThreadGroup.num_threads">1</stringProp>
              <stringProp name="ThreadGroup.ramp_time">1</stringProp>
              <boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>
              <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
              <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller" enabled="true">
                <boolProp name="LoopController.continue_forever">false</boolProp>
                <stringProp name="LoopController.loops">1</stringProp>
              </elementProp>
            </ThreadGroup>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'TransactionController':
        return {
          elementXml: `
            <TransactionController guiclass="TransactionControllerGui" testclass="TransactionController" testname="Transaktion - Neuer Schritt" enabled="true">
              <boolProp name="TransactionController.includeTimers">false</boolProp>
              <boolProp name="TransactionController.parent">true</boolProp>
            </TransactionController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'HTTPSamplerProxy':
        return {
          elementXml: `
            <HTTPSamplerProxy guiclass="HttpTestSampleGui" testclass="HTTPSamplerProxy" testname="GET /api/example" enabled="true">
              <stringProp name="HTTPSampler.domain">example.com</stringProp>
              <stringProp name="HTTPSampler.port">443</stringProp>
              <stringProp name="HTTPSampler.protocol">https</stringProp>
              <stringProp name="HTTPSampler.path">/api/example</stringProp>
              <stringProp name="HTTPSampler.method">GET</stringProp>
              <boolProp name="HTTPSampler.follow_redirects">true</boolProp>
              <boolProp name="HTTPSampler.auto_redirects">false</boolProp>
              <boolProp name="HTTPSampler.use_keepalive">true</boolProp>
            </HTTPSamplerProxy>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ConstantTimer':
        return {
          elementXml: `
            <ConstantTimer guiclass="ConstantTimerGui" testclass="ConstantTimer" testname="Denkzeit (1000ms)" enabled="true">
              <stringProp name="ConstantTimer.delay">1000</stringProp>
            </ConstantTimer>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ResponseAssertion':
        return {
          elementXml: `
            <ResponseAssertion guiclass="AssertionGui" testclass="ResponseAssertion" testname="Status 200 Prüfen" enabled="true">
              <stringProp name="Assertion.test_field">Assertion.response_code</stringProp>
              <intProp name="Assertion.test_type">8</intProp>
              <collectionProp name="Asserion.test_strings">
                <stringProp name="status_code">200</stringProp>
              </collectionProp>
            </ResponseAssertion>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'RegexExtractor':
        return {
          elementXml: `
            <RegexExtractor guiclass="RegexExtractorGui" testclass="RegexExtractor" testname="Token extrahieren" enabled="true">
              <stringProp name="RegexExtractor.useHeaders">false</stringProp>
              <stringProp name="RegexExtractor.refname">token</stringProp>
              <stringProp name="RegexExtractor.regex">"token":"([^"]+)"</stringProp>
              <stringProp name="RegexExtractor.template">$1$</stringProp>
              <stringProp name="RegexExtractor.default">NOT_FOUND</stringProp>
              <stringProp name="RegexExtractor.match_number">1</stringProp>
            </RegexExtractor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'HeaderManager':
        return {
          elementXml: `
            <HeaderManager guiclass="HeaderPanel" testclass="HeaderManager" testname="HTTP Header Manager" enabled="true">
              <collectionProp name="HeaderManager.headers">
                <elementProp name="" elementType="Header">
                  <stringProp name="Header.name">Content-Type</stringProp>
                  <stringProp name="Header.value">application/json</stringProp>
                </elementProp>
              </collectionProp>
            </HeaderManager>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'CookieManager':
        return {
          elementXml: `
            <CookieManager guiclass="CookiePanel" testclass="CookieManager" testname="HTTP Cookie Manager" enabled="true">
              <collectionProp name="CookieManager.cookies"/>
              <boolProp name="CookieManager.clearEachIteration">true</boolProp>
              <boolProp name="CookieManager.controlledByThreadGroup">false</boolProp>
            </CookieManager>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'SetupThreadGroup':
        return {
          elementXml: `
            <SetupThreadGroup guiclass="SetupThreadGroupGui" testclass="SetupThreadGroup" testname="setUp Thread Gruppe" enabled="true">
              <stringProp name="ThreadGroup.num_threads">1</stringProp>
              <stringProp name="ThreadGroup.ramp_time">1</stringProp>
              <boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>
              <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
              <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller" enabled="true">
                <boolProp name="LoopController.continue_forever">false</boolProp>
                <stringProp name="LoopController.loops">1</stringProp>
              </elementProp>
            </SetupThreadGroup>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'PostThreadGroup':
        return {
          elementXml: `
            <PostThreadGroup guiclass="PostThreadGroupGui" testclass="PostThreadGroup" testname="tearDown Thread Gruppe" enabled="true">
              <stringProp name="ThreadGroup.num_threads">1</stringProp>
              <stringProp name="ThreadGroup.ramp_time">1</stringProp>
              <boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>
              <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
              <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller" enabled="true">
                <boolProp name="LoopController.continue_forever">false</boolProp>
                <stringProp name="LoopController.loops">1</stringProp>
              </elementProp>
            </PostThreadGroup>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'TestAction':
        return {
          elementXml: `
            <TestAction guiclass="TestActionGui" testclass="TestAction" testname="Flow Control Action (Pause 1000ms)" enabled="true">
              <intProp name="ActionProcessor.action">1</intProp>
              <intProp name="ActionProcessor.target">0</intProp>
              <stringProp name="ActionProcessor.duration">1000</stringProp>
            </TestAction>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSR223Sampler':
        return {
          elementXml: `
            <JSR223Sampler guiclass="TestBeanGUI" testclass="JSR223Sampler" testname="JSR223 Sampler (Groovy)" enabled="true">
              <stringProp name="scriptLanguage">groovy</stringProp>
              <stringProp name="parameters"></stringProp>
              <stringProp name="filename"></stringProp>
              <stringProp name="cacheKey">true</stringProp>
              <stringProp name="script">log.info("Ausführung JSR223 Sampler");
SampleResult.setResponseData("OK", "UTF-8");
</stringProp>
            </JSR223Sampler>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'DebugSampler':
        return {
          elementXml: `
            <DebugSampler guiclass="TestBeanGUI" testclass="DebugSampler" testname="Debug Sampler" enabled="true">
              <boolProp name="displayJMeterProperties">false</boolProp>
              <boolProp name="displayJMeterVariables">true</boolProp>
              <boolProp name="displaySystemProperties">false</boolProp>
            </DebugSampler>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'LoopController':
        return {
          elementXml: `
            <LoopController guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller (10x)" enabled="true">
              <boolProp name="LoopController.continue_forever">false</boolProp>
              <stringProp name="LoopController.loops">10</stringProp>
            </LoopController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'IfController':
        return {
          elementXml: `
            <IfController guiclass="IfControllerPanel" testclass="IfController" testname="If Controller" enabled="true">
              <stringProp name="IfController.condition">\${__groovy(vars.get(&quot;status&quot;) == &quot;OK&quot;)}</stringProp>
              <boolProp name="IfController.evaluateAll">false</boolProp>
              <boolProp name="IfController.useExpression">true</boolProp>
            </IfController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'WhileController':
        return {
          elementXml: `
            <WhileController guiclass="WhileControllerGui" testclass="WhileController" testname="While Controller" enabled="true">
              <stringProp name="WhileController.condition">\${__groovy(vars.get(&quot;counter&quot;) != null &amp;&amp; vars.get(&quot;counter&quot;).toInteger() &lt; 5)}</stringProp>
            </WhileController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ForeachController':
        return {
          elementXml: `
            <ForeachController guiclass="ForeachControlPanel" testclass="ForeachController" testname="ForEach Controller" enabled="true">
              <stringProp name="ForeachController.inputVal">items</stringProp>
              <stringProp name="ForeachController.returnVal">item</stringProp>
              <boolProp name="ForeachController.useSeparator">true</boolProp>
            </ForeachController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'OnceOnlyController':
        return {
          elementXml: `
            <OnceOnlyController guiclass="OnceOnlyControllerGui" testclass="OnceOnlyController" testname="Once Only Controller" enabled="true"/>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'GenericController':
        return {
          elementXml: `
            <GenericController guiclass="LogicControllerGui" testclass="GenericController" testname="Simple Controller" enabled="true"/>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSONPathAssertion':
        return {
          elementXml: `
            <JSONPathAssertion guiclass="JSONPathAssertionGui" testclass="JSONPathAssertion" testname="JSON Assertion ($.success)" enabled="true">
              <stringProp name="JSON_PATH">$.success</stringProp>
              <stringProp name="EXPECTED_VALUE">true</stringProp>
              <boolProp name="JSONVALIDATION">true</boolProp>
              <boolProp name="EXPECT_NULL">false</boolProp>
              <boolProp name="INVERT">false</boolProp>
              <boolProp name="ISREGEX">false</boolProp>
            </JSONPathAssertion>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'DurationAssertion':
        return {
          elementXml: `
            <DurationAssertion guiclass="DurationAssertionGui" testclass="DurationAssertion" testname="Duration Assertion (Max 2000ms)" enabled="true">
              <stringProp name="DurationAssertion.duration">2000</stringProp>
            </DurationAssertion>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'UniformRandomTimer':
        return {
          elementXml: `
            <UniformRandomTimer guiclass="UniformRandomTimerGui" testclass="UniformRandomTimer" testname="Uniform Random Timer" enabled="true">
              <stringProp name="ConstantTimer.delay">500</stringProp>
              <stringProp name="RandomTimer.range">1000.0</stringProp>
            </UniformRandomTimer>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'GaussianRandomTimer':
        return {
          elementXml: `
            <GaussianRandomTimer guiclass="GaussianRandomTimerGui" testclass="GaussianRandomTimer" testname="Gaussian Random Timer" enabled="true">
              <stringProp name="ConstantTimer.delay">500</stringProp>
              <stringProp name="RandomTimer.range">300.0</stringProp>
            </GaussianRandomTimer>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'UserParameters':
        return {
          elementXml: `
            <UserParameters guiclass="UserParametersGui" testclass="UserParameters" testname="User Parameters" enabled="true">
              <collectionProp name="UserParameters.names">
                <stringProp name="userId">userId</stringProp>
              </collectionProp>
              <collectionProp name="UserParameters.thread_values">
                <collectionProp name="row_1">
                  <stringProp name="val">1001</stringProp>
                </collectionProp>
              </collectionProp>
              <boolProp name="UserParameters.per_iteration">false</boolProp>
            </UserParameters>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSR223PreProcessor':
        return {
          elementXml: `
            <JSR223PreProcessor guiclass="TestBeanGUI" testclass="JSR223PreProcessor" testname="JSR223 PreProcessor" enabled="true">
              <stringProp name="scriptLanguage">groovy</stringProp>
              <stringProp name="script">vars.put("timestamp", String.valueOf(System.currentTimeMillis()));</stringProp>
              <stringProp name="cacheKey">true</stringProp>
            </JSR223PreProcessor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSONPostProcessor':
        return {
          elementXml: `
            <JSONPostProcessor guiclass="JSONPostProcessorGui" testclass="JSONPostProcessor" testname="JSON Extractor ($.token)" enabled="true">
              <stringProp name="JSONPostProcessor.referenceNames">token</stringProp>
              <stringProp name="JSONPostProcessor.jsonPathExprs">$.token</stringProp>
              <stringProp name="JSONPostProcessor.match_numbers">1</stringProp>
              <stringProp name="JSONPostProcessor.defaultValues">NOT_FOUND</stringProp>
            </JSONPostProcessor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'BoundaryExtractor':
        return {
          elementXml: `
            <BoundaryExtractor guiclass="BoundaryExtractorGui" testclass="BoundaryExtractor" testname="Boundary Extractor" enabled="true">
              <stringProp name="BoundaryExtractor.refname">extracted_token</stringProp>
              <stringProp name="BoundaryExtractor.lerror_value">NOT_FOUND</stringProp>
              <stringProp name="BoundaryExtractor.lboundary">&quot;token&quot;:&quot;</stringProp>
              <stringProp name="BoundaryExtractor.rboundary">&quot;</stringProp>
              <stringProp name="BoundaryExtractor.match_number">1</stringProp>
            </BoundaryExtractor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSR223PostProcessor':
        return {
          elementXml: `
            <JSR223PostProcessor guiclass="TestBeanGUI" testclass="JSR223PostProcessor" testname="JSR223 PostProcessor" enabled="true">
              <stringProp name="scriptLanguage">groovy</stringProp>
              <stringProp name="script">def response = prev.getResponseDataAsString();
log.info("Antwort (Preview): " + (response.length() > 80 ? response.take(80) + "..." : response));
</stringProp>
              <stringProp name="cacheKey">true</stringProp>
            </JSR223PostProcessor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'CacheManager':
        return {
          elementXml: `
            <CacheManager guiclass="CacheManagerGui" testclass="CacheManager" testname="HTTP Cache Manager" enabled="true">
              <boolProp name="clearEachIteration">true</boolProp>
              <boolProp name="useExpires">true</boolProp>
              <boolProp name="controlledByThread">false</boolProp>
            </CacheManager>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'CSVDataSet':
        return {
          elementXml: `
            <CSVDataSet guiclass="TestBeanGUI" testclass="CSVDataSet" testname="CSV Data Set Config" enabled="true">
              <stringProp name="filename">data.csv</stringProp>
              <stringProp name="fileEncoding">UTF-8</stringProp>
              <stringProp name="variableNames">username,password</stringProp>
              <boolProp name="ignoreFirstLine">false</boolProp>
              <stringProp name="delimiter">,</stringProp>
              <boolProp name="quotedData">false</boolProp>
              <boolProp name="recycle">true</boolProp>
              <boolProp name="stopThread">false</boolProp>
              <stringProp name="shareMode">shareMode.all</stringProp>
            </CSVDataSet>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'Arguments':
        return {
          elementXml: `
            <Arguments guiclass="ArgumentsPanel" testclass="Arguments" testname="User Defined Variables" enabled="true">
              <collectionProp name="Arguments.arguments">
                <elementProp name="BASE_URL" elementType="Argument">
                  <stringProp name="Argument.name">BASE_URL</stringProp>
                  <stringProp name="Argument.value">https://api.example.com</stringProp>
                  <stringProp name="Argument.metadata">=</stringProp>
                </elementProp>
              </collectionProp>
            </Arguments>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ConfigTestElement':
        return {
          elementXml: `
            <ConfigTestElement guiclass="HttpDefaultsGui" testclass="ConfigTestElement" testname="HTTP Request Defaults" enabled="true">
              <elementProp name="HTTPsampler.Arguments" elementType="Arguments" guiclass="HTTPArgumentsPanel" testclass="Arguments" testname="User Defined Variables" enabled="true">
                <collectionProp name="Arguments.arguments"/>
              </elementProp>
              <stringProp name="HTTPSampler.domain">api.example.com</stringProp>
              <stringProp name="HTTPSampler.port">443</stringProp>
              <stringProp name="HTTPSampler.protocol">https</stringProp>
            </ConfigTestElement>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ResultCollector':
        return {
          elementXml: `
            <ResultCollector guiclass="ViewResultsFullVisualizer" testclass="ResultCollector" testname="View Results Tree" enabled="true">
              <boolProp name="ResultCollector.error_logging">false</boolProp>
              <objProp>
                <name>saveConfig</name>
                <value class="SampleSaveConfiguration">
                  <time>true</time>
                  <latency>true</latency>
                  <timestamp>true</timestamp>
                  <success>true</success>
                  <label>true</label>
                  <code>true</code>
                  <message>true</message>
                  <threadName>true</threadName>
                  <dataType>true</dataType>
                  <encoding>false</encoding>
                  <assertions>true</assertions>
                  <subresults>true</subresults>
                  <responseData>false</responseData>
                  <samplerData>false</samplerData>
                  <xml>false</xml>
                  <fieldNames>true</fieldNames>
                  <responseHeaders>false</responseHeaders>
                  <requestHeaders>false</requestHeaders>
                  <responseDataOnError>false</responseDataOnError>
                  <saveAssertionResultsFailureMessage>true</saveAssertionResultsFailureMessage>
                  <assertionsResultsToSave>0</assertionsResultsToSave>
                  <bytes>true</bytes>
                  <sentBytes>true</sentBytes>
                  <url>true</url>
                  <threadCounts>true</threadCounts>
                  <idleTime>true</idleTime>
                  <connectTime>true</connectTime>
                </value>
              </objProp>
              <stringProp name="filename"></stringProp>
            </ResultCollector>
          `,
          subTreeXml: `<hashTree/>`
        };

      default:
        return {
          elementXml: `<GenericElement testname="${type}" enabled="true"/>`,
          subTreeXml: `<hashTree/>`
        };
    }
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

  initSplitter() {
    const splitter = this.container.querySelector('#jmeter-tree-splitter');
    const panel = this.container.querySelector('#jmeter-tree-panel');
    if (!splitter || !panel) return;

    splitter.onmousedown = (e) => {
      this.isDraggingSplitter = true;
      const startX = e.clientX;
      const startWidth = panel.offsetWidth;
      document.body.style.cursor = 'ew-resize';
      document.body.style.userSelect = 'none';

      const onMouseMove = (ev) => {
        if (!this.isDraggingSplitter) return;
        const diff = ev.clientX - startX;
        const newWidth = Math.max(220, Math.min(startWidth + diff, 600));
        panel.style.width = `${newWidth}px`;
        this.treeWidth = newWidth;
        localStorage.setItem('luprunner_jmeter_tree_width', String(newWidth));
      };

      const onMouseUp = () => {
        this.isDraggingSplitter = false;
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
