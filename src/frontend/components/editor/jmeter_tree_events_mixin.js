/**
 * jmeter_tree_events_mixin.js
 * Mixin für JMeterTreeView (Event-Binding). Reines Code-Refactoring.
 */

import { renderJMeterTreeViewTemplate } from './jmeter_tree_view.template.js';

export const jmeterTreeEventsMixin = {
  bindEvents() {
    this.bindToolbarEvents();
    this.bindTreeAndPropertyEvents();
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
};
