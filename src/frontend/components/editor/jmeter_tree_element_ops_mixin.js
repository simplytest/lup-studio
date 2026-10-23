/**
 * jmeter_tree_element_ops_mixin.js
 * Mixin für JMeterTreeView (Element-Operationen: Hinzufügen, Verschieben, Löschen, Duplizieren). Reines Code-Refactoring.
 */

export const jmeterTreeElementOpsMixin = {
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
  },

  _setBoolProp(parentEl, propName, val) {
    let prop = parentEl.querySelector(`boolProp[name="${propName}"]`);
    if (!prop) {
      prop = this.xmlDoc.createElement('boolProp');
      prop.setAttribute('name', propName);
      parentEl.appendChild(prop);
    }
    prop.textContent = val ? 'true' : 'false';
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
  },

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
};
