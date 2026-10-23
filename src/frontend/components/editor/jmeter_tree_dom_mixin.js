/**
 * jmeter_tree_dom_mixin.js
 * Mixin für JMeterTreeView (DOM/Parse/Render). Reines Code-Refactoring.
 */

import { renderJMeterPropertiesPanelTemplate, renderJMeterFullLayoutTemplate } from './jmeter_tree_view.template.js';

export const jmeterTreeDomMixin = {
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
  },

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
  },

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
  },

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
  },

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
  },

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
      btn.classList.toggle('hover-tone-warning-fg', isMoveable);
    });

    if (btnDel) {
      btnDel.disabled = !isMoveable;
      btnDel.classList.toggle('opacity-35', !isMoveable);
      btnDel.classList.toggle('cursor-not-allowed', !isMoveable);
      btnDel.classList.toggle('hover-tone-danger-bg-strong', isMoveable);
    }
  },

  highlightSelectedNode() {
    this.container.querySelectorAll('.jmeter-tree-row').forEach(row => {
      const id = row.getAttribute('data-node-id');
      if (id === this.selectedNodeId) {
        row.classList.add('tone-primary-bg-strong', 'text-white', 'border-l-2', 'tone-primary-bd');
        row.classList.remove('hover:bg-[var(--bg-hover)]', 'text-[var(--text-main)]');
      } else {
        row.classList.remove('tone-primary-bg-strong', 'text-white', 'border-l-2', 'tone-primary-bd');
        row.classList.add('hover:bg-[var(--bg-hover)]', 'text-[var(--text-main)]');
      }
    });
  },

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
  },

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
};
