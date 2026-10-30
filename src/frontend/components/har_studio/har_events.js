/** har_events.js – Event-Binding-Mixin für HarHttpGenerator. */
import {
  getAllCorrelationRules,
  extractValueWithCatalogRule,
  saveCustomRuleToLibrary
} from '../../../shared/flow/correlate/correlation_rules_catalog.js';

export const harEventsMixin = {
  bindEvents(container, filteredEntries = []) {
    if (!container) return;

    // 0. Manual Edits Warning Banner Buttons
    const btnGenViewScript = container.querySelector('#btn-gen-view-script');
    if (btnGenViewScript) {
      btnGenViewScript.onclick = () => {
        if (this.studioView.activeEditingTargetScript && window.openScriptInCodeEditor) {
          window.openScriptInCodeEditor(this.studioView.project, this.studioView.activeEditingTargetScript);
        }
      };
    }

    const btnGenSaveAsWarning = container.querySelector('#btn-gen-save-as-warning');
    if (btnGenSaveAsWarning) {
      btnGenSaveAsWarning.onclick = () => {
        this.promptSaveAsWithEngine(this.scriptPreviewEngine || 'k6_http');
      };
    }

    // 1. Zurück zum Inspector
    const btnBack = container.querySelector('#btn-generator-back-to-inspector');
    if (btnBack) {
      btnBack.onclick = () => {
        if (this.studioView.setStudioMode) {
          this.studioView.setStudioMode('inspector');
        }
      };
    }

    // 2. Sub-Tabs (Requests, Transaktionen, Script, Allowed hosts)
    container.querySelectorAll('[data-gen-tab]').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const tab = btn.getAttribute('data-gen-tab');
        this.switchTab(tab);
      };
    });

    // 3. Zeilenauswahl in Requests (inkl. Shift-Click für sequenzielle Bereichsauswahl)
    container.querySelectorAll('.gen-req-row').forEach(row => {
      row.onclick = (e) => {
        if (e.target.closest('input') || e.target.closest('button') || e.target.closest('select')) return;
        const id = row.getAttribute('data-entry-id');
        if (!id) return;
        const eid = isNaN(id) ? id : parseInt(id, 10);
        if (e.shiftKey) {
          this.markEntry(eid, filteredEntries);
          this.render(container);
          return;
        }
        this.selectedEntryId = eid;
        this.render(container);
      };
    });

    // 3a. Sequenzieller Marker Button (#SEQ)
    container.querySelectorAll('.btn-mark-req').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const eid = parseInt(btn.getAttribute('data-entry-id'), 10);
        this.markEntry(eid, filteredEntries);
        this.render(container);
      };
    });

    // 3b. Markierte Requests Aktionsleiste
    const btnCreateTxFromMarked = container.querySelector('#btn-create-tx-from-marked');
    if (btnCreateTxFromMarked) {
      btnCreateTxFromMarked.onclick = () => this.createTxFromMarked(false);
    }

    const btnCreateSubTxFromMarked = container.querySelector('#btn-create-sub-tx-from-marked');
    if (btnCreateSubTxFromMarked) {
      btnCreateSubTxFromMarked.onclick = () => this.createTxFromMarked(true);
    }

    const selMoveMarked = container.querySelector('#select-move-marked-to-tx');
    if (selMoveMarked) {
      selMoveMarked.onchange = () => {
        if (selMoveMarked.value) {
          this.moveMarkedToTx(selMoveMarked.value);
        }
      };
    }

    const btnClearMarked = container.querySelector('#btn-clear-marked');
    if (btnClearMarked) {
      btnClearMarked.onclick = () => {
        this.clearMarked();
        this.render(container);
      };
    }

    // 3b-2. Neue Transaktion im Requests-Tab anlegen
    const btnAddTx = container.querySelector('#btn-add-transaction');
    if (btnAddTx) {
      btnAddTx.onclick = () => {
        const name = window.prompt('Name der neuen Transaktion:', `Transaktion ${this.transactions.length + 1}`);
        if (name && name.trim()) {
          this.addTransaction(name.trim());
        }
      };
    }

    // 3b-3. Request direkt einer Transaktion zuweisen
    container.querySelectorAll('.gen-entry-tx-select').forEach(sel => {
      sel.onchange = (e) => {
        e.stopPropagation();
        const eid = parseInt(sel.getAttribute('data-entry-id'), 10);
        const txId = sel.value;
        if (txId) {
          this.entryTransactionMap[eid] = txId;
        } else {
          delete this.entryTransactionMap[eid];
        }
        this.generateOnTheFlyScript();
        this.render(this.container);
      };
    });

    // 3c. Einklappen / Ausklappen
    container.querySelectorAll('.btn-toggle-collapse-tx').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.toggleCollapseTransaction(txId);
      };
    });

    container.querySelectorAll('.tx-header-bar').forEach(header => {
      header.onclick = (e) => {
        if (e.target.closest('button') || e.target.closest('input') || e.target.closest('select')) return;
        const txId = header.getAttribute('data-tx-id');
        this.toggleCollapseTransaction(txId);
      };
    });

    const btnCollapseAll = container.querySelector('#btn-collapse-all-tx');
    if (btnCollapseAll) {
      btnCollapseAll.onclick = () => this.collapseAllTransactions();
    }

    const btnExpandAll = container.querySelector('#btn-expand-all-tx');
    if (btnExpandAll) {
      btnExpandAll.onclick = () => this.expandAllTransactions();
    }

    // 3d. Tree-Editor Events (Dedizierter Transaktionen Tab)
    container.querySelectorAll('.tree-req-chk').forEach(chk => {
      chk.onchange = (e) => {
        const eid = parseInt(chk.getAttribute('data-entry-id'), 10);
        if (e.target.checked) {
          this.treeSelectedEntryIds.add(eid);
        } else {
          this.treeSelectedEntryIds.delete(eid);
        }
        this.render(this.container);
      };
    });

    // Klick auf Request-Zeile im Tree toggelt Auswahl
    container.querySelectorAll('.tree-req-row').forEach(row => {
      row.onclick = (e) => {
        if (e.target.closest('input') || e.target.closest('button')) return;
        const eid = parseInt(row.getAttribute('data-entry-id'), 10);
        if (this.treeSelectedEntryIds.has(eid)) {
          this.treeSelectedEntryIds.delete(eid);
        } else {
          this.treeSelectedEntryIds.add(eid);
        }
        this.render(this.container);
      };
    });

    container.querySelectorAll('.tree-tx-chk').forEach(chk => {
      chk.onchange = (e) => {
        const txId = chk.getAttribute('data-tx-id');
        if (e.target.checked) {
          this.treeSelectedTxIds.add(txId);
          if (this.treeSelectedTxIds.size === 1) {
            this.treeNewTxParentId = txId;
          }
        } else {
          this.treeSelectedTxIds.delete(txId);
          if (this.treeSelectedTxIds.size === 0) {
            this.treeNewTxParentId = '';
          }
        }
        this.render(this.container);
      };
    });

    // Klick auf Transaktions-Header im Tree toggelt Auswahl
    container.querySelectorAll('.tree-tx-header').forEach(header => {
      header.onclick = (e) => {
        if (e.target.closest('input') || e.target.closest('button') || e.target.closest('select')) return;
        const txId = header.getAttribute('data-tx-id');
        if (this.treeSelectedTxIds.has(txId)) {
          this.treeSelectedTxIds.delete(txId);
          if (this.treeSelectedTxIds.size === 0) {
            this.treeNewTxParentId = '';
          }
        } else {
          this.treeSelectedTxIds.add(txId);
          if (this.treeSelectedTxIds.size === 1) {
            this.treeNewTxParentId = txId;
          }
        }
        this.render(this.container);
      };
    });

    const inputNewTreeTxName = container.querySelector('#input-new-tree-tx-name');
    if (inputNewTreeTxName) {
      inputNewTreeTxName.oninput = (e) => {
        this.newTxNameInput = e.target.value;
      };
      inputNewTreeTxName.onkeydown = (e) => {
        if (e.key === 'Enter') {
          this.createTransactionFromTree();
        }
      };
    }

    const selNewTxParent = container.querySelector('#select-tree-new-tx-parent');
    if (selNewTxParent) {
      selNewTxParent.onchange = (e) => {
        this.treeNewTxParentId = e.target.value;
      };
    }

    const btnCreateTxFromTree = container.querySelector('#btn-create-tx-from-tree-selection');
    if (btnCreateTxFromTree) {
      btnCreateTxFromTree.onclick = () => {
        this.createTransactionFromTree();
      };
    }

    const btnTreeClearSel = container.querySelector('#btn-tree-clear-selection');
    if (btnTreeClearSel) {
      btnTreeClearSel.onclick = () => {
        this.treeSelectedEntryIds.clear();
        this.treeSelectedTxIds.clear();
        this.treeNewTxParentId = '';
        this.render(this.container);
      };
    }

    const selTreeMoveToTx = container.querySelector('#select-tree-move-to-tx');
    if (selTreeMoveToTx) {
      selTreeMoveToTx.onchange = () => {
        const targetTxId = selTreeMoveToTx.value;
        if (!targetTxId) return;
        this.treeSelectedEntryIds.forEach(eid => {
          this.entryTransactionMap[eid] = targetTxId;
        });
        const count = this.treeSelectedEntryIds.size;
        this.treeSelectedEntryIds.clear();
        this.generateOnTheFlyScript();
        this.render(this.container);
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`${count} Requests verschoben`, 'success', 2000);
        }
      };
    }

    // Einrücken (unter vorherige Gruppe schachteln)
    container.querySelectorAll('.btn-tree-indent').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.indentTransaction(txId);
      };
    });

    // Ausrücken (eine Hierarchie-Ebene nach oben)
    container.querySelectorAll('.btn-tree-outdent').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.outdentTransaction(txId);
      };
    });

    // Parent direkt per Dropdown ändern
    container.querySelectorAll('.select-tx-parent').forEach(sel => {
      sel.onchange = (e) => {
        e.stopPropagation();
        const txId = sel.getAttribute('data-tx-id');
        const newParentId = sel.value || null;
        this.setTransactionParent(txId, newParentId);
      };
    });

    container.querySelectorAll('.btn-tree-add-sub-tx').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const parentTxId = btn.getAttribute('data-tx-id');
        const parentTx = this.transactions.find(t => t.id === parentTxId);
        const name = window.prompt(`Name der Sub-Transaktion unter '${parentTx?.name || 'Gruppe'}':`, `${parentTx?.name || 'Tx'}_Sub`);
        if (name && name.trim()) {
          const cleanName = name.trim();
          const newId = `tx_${Date.now()}`;
          this.transactions.push({ id: newId, name: cleanName, parentId: parentTxId });
          if (this.treeSelectedEntryIds.size > 0) {
            this.treeSelectedEntryIds.forEach(eid => {
              this.entryTransactionMap[eid] = newId;
            });
            this.treeSelectedEntryIds.clear();
          }
          this.generateOnTheFlyScript();
          this.render(this.container);
          if (window.luprunnerNotify) {
            window.luprunnerNotify(`Sub-Transaktion '${cleanName}' unter '${parentTx?.name || 'Gruppe'}' angelegt`, 'success', 2500);
          }
        }
      };
    });

    container.querySelectorAll('.btn-tree-rename-tx').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        const curName = btn.getAttribute('data-tx-name') || '';
        const newName = window.prompt('Transaktionsnamen bearbeiten:', curName);
        if (newName && newName.trim()) {
          this.renameTransaction(txId, newName.trim());
        }
      };
    });

    container.querySelectorAll('.btn-tree-move-up').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.moveTransaction(txId, -1);
      };
    });

    container.querySelectorAll('.btn-tree-move-down').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.moveTransaction(txId, 1);
      };
    });

    container.querySelectorAll('.btn-tree-delete-tx').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.deleteTransaction(txId);
      };
    });

    container.querySelectorAll('.btn-tree-remove-req').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const eid = parseInt(btn.getAttribute('data-entry-id'), 10);
        this.removeEntryFromTransaction(eid);
      };
    });

    container.querySelectorAll('.btn-toggle-tree-tx').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.toggleCollapseTransaction(txId);
      };
    });

    const btnTreeCollapseAll = container.querySelector('#btn-tree-collapse-all');
    if (btnTreeCollapseAll) {
      btnTreeCollapseAll.onclick = () => this.collapseAllTransactions();
    }

    const btnTreeExpandAll = container.querySelector('#btn-tree-expand-all');
    if (btnTreeExpandAll) {
      btnTreeExpandAll.onclick = () => this.expandAllTransactions();
    }

    // 3e. Dokumenttypen Filter Toolbar & Presets (mit Delegierung)
    container.querySelectorAll('.btn-toggle-doc-type').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const docType = btn.getAttribute('data-doc-type');
        this.toggleDocType(docType);
      };
    });

    const btnDocTypeAll = container.querySelector('#btn-doc-type-all');
    if (btnDocTypeAll) {
      btnDocTypeAll.onclick = (e) => {
        e.preventDefault();
        this.ensureState();
        ['document', 'api', 'script', 'stylesheet', 'image', 'font', 'other'].forEach(t => this.allowedDocumentTypes.add(t));
        this.generateOnTheFlyScript();
        this.render(this.container);
      };
    }

    const btnDocTypeApiDoc = container.querySelector('#btn-doc-type-api-doc-only');
    if (btnDocTypeApiDoc) {
      btnDocTypeApiDoc.onclick = (e) => {
        e.preventDefault();
        this.ensureState();
        this.allowedDocumentTypes.clear();
        this.allowedDocumentTypes.add('document');
        this.allowedDocumentTypes.add('api');
        this.generateOnTheFlyScript();
        this.render(this.container);
      };
    }

    const btnDocTypeNone = container.querySelector('#btn-doc-type-none');
    if (btnDocTypeNone) {
      btnDocTypeNone.onclick = (e) => {
        e.preventDefault();
        this.ensureState();
        this.allowedDocumentTypes.clear();
        this.generateOnTheFlyScript();
        this.render(this.container);
      };
    }

    // Zusätzlicher Delegierter Handler auf Container für absolute Klicksicherheit
    container.onclick = (e) => {
      // 1. Tab Navigation
      const tabBtn = e.target.closest('[data-gen-tab]');
      if (tabBtn) {
        e.preventDefault();
        e.stopPropagation();
        const tab = tabBtn.getAttribute('data-gen-tab');
        if (tab && tab !== this.activeTab) {
          this.switchTab(tab);
        }
        return;
      }

      // 2. Doc Type Filter
      const toggleDocBtn = e.target.closest('.btn-toggle-doc-type');
      if (toggleDocBtn) {
        e.preventDefault();
        e.stopPropagation();
        const docType = toggleDocBtn.getAttribute('data-doc-type');
        this.toggleDocType(docType);
        return;
      }

      // 3. Tree: Request entfernen
      const removeReqBtn = e.target.closest('.btn-tree-remove-req');
      if (removeReqBtn) {
        e.preventDefault();
        e.stopPropagation();
        const eid = parseInt(removeReqBtn.getAttribute('data-entry-id'), 10);
        this.removeEntryFromTransaction(eid);
        return;
      }

      // 4. Tree: Transaktion einklappen / ausklappen
      const toggleTreeTxBtn = e.target.closest('.btn-toggle-tree-tx');
      if (toggleTreeTxBtn) {
        e.preventDefault();
        e.stopPropagation();
        const txId = toggleTreeTxBtn.getAttribute('data-tx-id');
        this.toggleCollapseTransaction(txId);
        return;
      }

      // 5. Tree: Sub-Transaktion hinzufügen
      const addSubTxBtn = e.target.closest('.btn-tree-add-sub-tx');
      if (addSubTxBtn) {
        e.preventDefault();
        e.stopPropagation();
        const parentTxId = addSubTxBtn.getAttribute('data-tx-id');
        const parentTx = this.transactions.find(t => t.id === parentTxId);
        const name = window.prompt(`Name der Sub-Transaktion unter '${parentTx?.name || 'Gruppe'}':`, `${parentTx?.name || 'Tx'}_Sub`);
        if (name && name.trim()) {
          this.addSubTransaction(parentTxId, name.trim());
        }
        return;
      }

      // 6. Tree: Transaktion umbenennen
      const renameTxBtn = e.target.closest('.btn-tree-rename-tx');
      if (renameTxBtn) {
        e.preventDefault();
        e.stopPropagation();
        const txId = renameTxBtn.getAttribute('data-tx-id');
        const curName = renameTxBtn.getAttribute('data-tx-name') || '';
        const newName = window.prompt('Transaktionsnamen bearbeiten:', curName);
        if (newName && newName.trim()) {
          this.renameTransaction(txId, newName.trim());
        }
        return;
      }

      // 7. Tree: Transaktion löschen
      const deleteTxBtn = e.target.closest('.btn-tree-delete-tx');
      if (deleteTxBtn) {
        e.preventDefault();
        e.stopPropagation();
        const txId = deleteTxBtn.getAttribute('data-tx-id');
        this.deleteTransaction(txId);
        return;
      }

      // 8. Tree: Einrücken / Ausrücken
      const indentBtn = e.target.closest('.btn-tree-indent');
      if (indentBtn) {
        e.preventDefault();
        e.stopPropagation();
        this.indentTransaction(indentBtn.getAttribute('data-tx-id'));
        return;
      }

      const outdentBtn = e.target.closest('.btn-tree-outdent');
      if (outdentBtn) {
        e.preventDefault();
        e.stopPropagation();
        this.outdentTransaction(outdentBtn.getAttribute('data-tx-id'));
        return;
      }

      // 9. Tree: Move Up / Down
      const moveUpBtn = e.target.closest('.btn-tree-move-up');
      if (moveUpBtn) {
        e.preventDefault();
        e.stopPropagation();
        this.moveTransactionUp(moveUpBtn.getAttribute('data-tx-id'));
        return;
      }

      const moveDownBtn = e.target.closest('.btn-tree-move-down');
      if (moveDownBtn) {
        e.preventDefault();
        e.stopPropagation();
        this.moveTransactionDown(moveDownBtn.getAttribute('data-tx-id'));
        return;
      }
    };

    // 3g. Legacy / Fallback Transaktions-Aktionen

    container.querySelectorAll('.btn-rename-tx').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        const curName = btn.getAttribute('data-tx-name') || '';
        const newName = window.prompt('Transaktionsnamen bearbeiten:', curName);
        if (newName && newName.trim()) {
          this.renameTransaction(txId, newName.trim());
        }
      };
    });

    container.querySelectorAll('.btn-delete-tx').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.deleteTransaction(txId);
      };
    });

    container.querySelectorAll('.btn-assign-range-tx').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.assignRangeToTransaction(txId);
      };
    });

    container.querySelectorAll('.btn-nest-tx').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const txId = btn.getAttribute('data-tx-id');
        this.nestTransaction(txId);
      };
    });

    container.querySelectorAll('.gen-tx-parent-select').forEach(sel => {
      sel.onchange = (e) => {
        const txId = sel.getAttribute('data-tx-id');
        const parentId = sel.value || null;
        this.setTransactionParent(txId, parentId);
      };
    });

    container.querySelectorAll('.gen-entry-tx-select').forEach(sel => {
      sel.onchange = (e) => {
        const entryIdStr = sel.getAttribute('data-entry-id');
        const entryId = isNaN(entryIdStr) ? entryIdStr : parseInt(entryIdStr, 10);
        const txId = sel.value;
        this.assignEntryToTransaction(entryId, txId);
      };
    });

    // 3b. Request Checkbox (Einschließen / Abwählen)
    container.querySelectorAll('.gen-entry-chk').forEach(chk => {
      chk.onchange = (e) => {
        const idStr = chk.getAttribute('data-entry-id');
        const id = isNaN(idStr) ? idStr : parseInt(idStr, 10);
        if (e.target.checked) {
          this.excludedEntryIds.delete(id);
        } else {
          this.excludedEntryIds.add(id);
        }
        this.generateOnTheFlyScript();
        this.render(container);
      };
    });

    // 3c. Master Checkbox (Alle An-/Abwählen)
    const chkToggleAll = container.querySelector('#chk-toggle-all-gen-entries');
    if (chkToggleAll) {
      chkToggleAll.onchange = (e) => {
        if (e.target.checked) {
          filteredEntries.forEach(ent => this.excludedEntryIds.delete(ent.id));
        } else {
          filteredEntries.forEach(ent => this.excludedEntryIds.add(ent.id));
        }
        this.generateOnTheFlyScript();
        this.render(container);
      };
    }

    // 3d. Request Löschen Button
    container.querySelectorAll('.btn-delete-gen-entry').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const idStr = btn.getAttribute('data-entry-id');
        const id = isNaN(idStr) ? idStr : parseInt(idStr, 10);
        this.deletedEntryIds.add(id);
        if (this.selectedEntryId === id) {
          this.selectedEntryId = null;
        }
        if (window.luprunnerNotify) {
          window.luprunnerNotify('Request aus Generator entfernt', 'info', 2000);
        }
        this.generateOnTheFlyScript();
        this.render(container);
      };
    });

    // 3e. Gelöschte Requests wiederherstellen
    const btnRestore = container.querySelector('#btn-restore-deleted-gen-entries');
    if (btnRestore) {
      btnRestore.onclick = () => {
        this.deletedEntryIds.clear();
        if (window.luprunnerNotify) {
          window.luprunnerNotify('Gelöschte Requests wiederhergestellt', 'success', 2000);
        }
        this.generateOnTheFlyScript();
        this.render(container);
        this.emitChange(true);
      };
    }

    // 4. Request / Response Sub-Tabs & Preview Mode
    container.querySelectorAll('[data-gen-ins-tab^="req-"]').forEach(btn => {
      btn.onclick = () => {
        this.reqTab = btn.getAttribute('data-gen-ins-tab').replace('req-', '');
        this.render(container);
      };
    });
    container.querySelectorAll('[data-gen-ins-tab^="res-"]').forEach(btn => {
      btn.onclick = () => {
        this.resTab = btn.getAttribute('data-gen-ins-tab').replace('res-', '');
        this.render(container);
      };
    });
    container.querySelectorAll('[data-gen-content-mode]').forEach(btn => {
      btn.onclick = () => {
        this.resContentMode = btn.getAttribute('data-gen-content-mode');
        this.render(container);
      };
    });

    // 4b. Korrelations- & Extraktions-Tools
    const btnExtractSel = container.querySelector('#btn-extract-from-selection');
    if (btnExtractSel) {
      btnExtractSel.onclick = () => {
        const selectedText = (window.getSelection()?.toString() || '').trim();
        const tokenName = selectedText ? `token_${selectedText.substring(0, 10).replace(/[^a-zA-Z0-9]/g, '_')}` : 'extracted_token';
        this.editingRule = {
          type: 'EXTRACTION',
          scope: this.selectedEntryId ? `Request #${this.selectedEntryId}` : 'All requests',
          tokenName: tokenName,
          tokenValue: selectedText,
          description: `Extract ${tokenName} from Response`
        };
        this.isRuleModalOpen = true;
        this.render(container);
      };
    }

    container.querySelectorAll('.btn-extract-header').forEach(btn => {
      btn.onclick = () => {
        const hName = btn.getAttribute('data-header-name');
        const hVal = btn.getAttribute('data-header-value');
        const tokenName = hName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
        this.editingRule = {
          type: 'EXTRACTION',
          scope: `Header: ${hName}`,
          tokenName: tokenName,
          tokenValue: hVal,
          description: `Extract Header ${hName}`
        };
        this.isRuleModalOpen = true;
        this.render(container);
      };
    });

    container.querySelectorAll('.btn-extract-cookie').forEach(btn => {
      btn.onclick = () => {
        const cName = btn.getAttribute('data-cookie-name');
        const cVal = btn.getAttribute('data-cookie-value');
        const tokenName = cName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
        this.editingRule = {
          type: 'EXTRACTION',
          scope: `Cookie: ${cName}`,
          tokenName: tokenName,
          tokenValue: cVal,
          description: `Extract Cookie ${cName}`
        };
        this.isRuleModalOpen = true;
        this.render(container);
      };
    });

    // 5. Allowed Hosts Checkboxen & Filter-Aktionen
    container.querySelectorAll('.host-chk').forEach(chk => {
      chk.onchange = (e) => {
        const d = chk.getAttribute('data-domain');
        if (e.target.checked) {
          this.allowedHosts.add(d);
        } else {
          this.allowedHosts.delete(d);
        }
        this.render(container);
      };
    });
    container.querySelectorAll('.host-row').forEach(row => {
      row.onclick = (e) => {
        if (e.target.closest('.host-chk') || e.target.closest('.btn-solo-host')) return;
        const d = row.getAttribute('data-domain');
        if (this.allowedHosts.has(d)) {
          this.allowedHosts.delete(d);
        } else {
          this.allowedHosts.add(d);
        }
        this.render(container);
      };
    });

    // Solo-Host aktivieren
    container.querySelectorAll('.btn-solo-host').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const d = btn.getAttribute('data-domain');
        this.allowedHosts.clear();
        this.allowedHosts.add(d);
        this.render(container);
      };
    });

    const btnAllowAll = container.querySelector('#btn-allow-all-hosts');
    if (btnAllowAll) {
      btnAllowAll.onclick = () => {
        (this.allHostsList || []).forEach(h => {
          this.allowedHosts.add(h.domain);
        });
        this.render(container);
      };
    }
    const btnDisallowAll = container.querySelector('#btn-disallow-all-hosts');
    if (btnDisallowAll) {
      btnDisallowAll.onclick = () => {
        this.allowedHosts.clear();
        this.render(container);
      };
    }

    const btnAllowAppOnly = container.querySelector('#btn-allow-app-only');
    if (btnAllowAppOnly) {
      btnAllowAppOnly.onclick = () => {
        this.allowedHosts.clear();
        (this.allHostsList || []).forEach(h => {
          if (!h.isTracker) {
            this.allowedHosts.add(h.domain);
          }
        });
        this.render(container);
      };
    }

    const btnDisallowTrackersOnly = container.querySelector('#btn-disallow-trackers-only');
    if (btnDisallowTrackersOnly) {
      btnDisallowTrackersOnly.onclick = () => {
        (this.allHostsList || []).forEach(h => {
          if (h.isTracker) {
            this.allowedHosts.delete(h.domain);
          }
        });
        this.render(container);
      };
    }

    const btnInvertHosts = container.querySelector('#btn-invert-hosts');
    if (btnInvertHosts) {
      btnInvertHosts.onclick = () => {
        (this.allHostsList || []).forEach(h => {
          if (this.allowedHosts.has(h.domain)) {
            this.allowedHosts.delete(h.domain);
          } else {
            this.allowedHosts.add(h.domain);
          }
        });
        this.render(container);
      };
    }

    const btnAllowFiltered = container.querySelector('#btn-allow-filtered-hosts');
    if (btnAllowFiltered) {
      btnAllowFiltered.onclick = () => {
        (this.currentFilteredHosts || []).forEach(h => {
          this.allowedHosts.add(h.domain);
        });
        this.render(container);
      };
    }

    const btnDisallowFiltered = container.querySelector('#btn-disallow-filtered-hosts');
    if (btnDisallowFiltered) {
      btnDisallowFiltered.onclick = () => {
        (this.currentFilteredHosts || []).forEach(h => {
          this.allowedHosts.delete(h.domain);
        });
        this.render(container);
      };
    }

    // Suchfeld für Hosts
    const inputHostSearch = container.querySelector('#input-host-search');
    if (inputHostSearch) {
      inputHostSearch.oninput = (e) => {
        this.hostSearchQuery = e.target.value;
        const cursorStart = e.target.selectionStart;
        const cursorEnd = e.target.selectionEnd;
        this.render(container);
        const updatedInput = container.querySelector('#input-host-search');
        if (updatedInput) {
          updatedInput.focus();
          try {
            updatedInput.setSelectionRange(cursorStart, cursorEnd);
          } catch (_) {}
        }
      };
    }

    const btnClearHostSearch = container.querySelector('#btn-clear-host-search');
    if (btnClearHostSearch) {
      btnClearHostSearch.onclick = () => {
        this.hostSearchQuery = '';
        this.render(container);
      };
    }

    // Filter-Pills Tabs (Alle, Aktiv, Inaktiv, App-Domains, Tracker)
    container.querySelectorAll('.btn-host-filter-tab').forEach(btn => {
      btn.onclick = () => {
        this.hostFilterType = btn.getAttribute('data-filter') || 'all';
        this.render(container);
      };
    });

    // Sortierung
    const selectHostSort = container.querySelector('#select-host-sort');
    if (selectHostSort) {
      selectHostSort.onchange = (e) => {
        this.hostSortBy = e.target.value;
        this.render(container);
      };
    }

    const btnResetHostFilter = container.querySelector('#btn-reset-host-filter');
    if (btnResetHostFilter) {
      btnResetHostFilter.onclick = () => {
        this.hostSearchQuery = '';
        this.hostFilterType = 'all';
        this.render(container);
      };
    }

    // 6. Test Rules Events
    container.querySelectorAll('.rule-active-chk').forEach(chk => {
      chk.onchange = (e) => {
        const idx = parseInt(chk.getAttribute('data-rule-index'), 10);
        if (this.testRules[idx]) {
          this.testRules[idx].active = e.target.checked;
          this.generateOnTheFlyScript();
          this.render(container);
        }
      };
    });
    container.querySelectorAll('.btn-delete-rule').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-rule-index'), 10);
        this.testRules.splice(idx, 1);
        this.generateOnTheFlyScript();
        this.render(container);
      };
    });

    const btnAddRule = container.querySelector('#btn-add-test-rule') || container.querySelector('#btn-add-test-rule-empty');
    if (btnAddRule) {
      btnAddRule.onclick = () => {
        this.editingRule = null;
        this.isRuleModalOpen = true;
        this.render(container);
      };
    }

    const btnAutocorrelate = container.querySelector('#btn-autocorrelate-rules') || container.querySelector('#btn-autocorrelate-rules-empty');
    if (btnAutocorrelate) {
      btnAutocorrelate.onclick = () => {
        this.runAutocorrelation();
        this.render(container);
      };
    }

    // 7. Modal Events
    const btnCloseModal = container.querySelector('#btn-close-rule-modal');
    const btnCancelModal = container.querySelector('#btn-cancel-rule-modal');
    if (btnCloseModal) btnCloseModal.onclick = () => { this.isRuleModalOpen = false; this.editingRule = null; this.render(container); };
    if (btnCancelModal) btnCancelModal.onclick = () => { this.isRuleModalOpen = false; this.editingRule = null; this.render(container); };

    const catalogSelect = container.querySelector('#modal-rule-catalog-select');
    if (catalogSelect) {
      catalogSelect.onchange = () => {
        const ruleId = catalogSelect.value;
        if (!ruleId) return;
        const tpl = getAllCorrelationRules().find(r => r.id === ruleId);
        if (!tpl) return;
        const typeEl = container.querySelector('#modal-rule-type');
        const extTypeEl = container.querySelector('#modal-rule-extractor-type');
        const tokenNameEl = container.querySelector('#modal-rule-token-name');
        const tokenValEl = container.querySelector('#modal-rule-token-value');
        const lbEl = container.querySelector('#modal-rule-left-boundary');
        const rbEl = container.querySelector('#modal-rule-right-boundary');
        const scopeEl = container.querySelector('#modal-rule-scope');
        const descEl = container.querySelector('#modal-rule-desc');

        if (typeEl) typeEl.value = 'CORRELATION';
        if (extTypeEl) extTypeEl.value = tpl.extractorType || 'boundary';
        if (tokenNameEl) tokenNameEl.value = tpl.varName || '';
        if (lbEl) lbEl.value = tpl.leftBoundary || '';
        if (rbEl) rbEl.value = tpl.rightBoundary || '';
        if (descEl) descEl.value = `${tpl.name} (${tpl.vendor || 'Catalog'})`;
        if (tokenValEl && tpl.extractPath && tpl.extractorType !== 'boundary') {
          tokenValEl.value = tpl.extractPath;
        }

        const entries = this.studioView?.analysis?.entries || [];
        for (const entry of entries) {
          const resBody = entry.response_body || entry.response?.content?.text || '';
          const resHeaders = entry.response_headers || entry.response?.headers || [];
          const matchedVal = extractValueWithCatalogRule(tpl, resBody, resHeaders);
          if (matchedVal) {
            if (tokenValEl) tokenValEl.value = matchedVal;
            if (scopeEl) scopeEl.value = `Request #${entry.id}`;
            break;
          }
        }
      };
    }

    const btnConfirmModal = container.querySelector('#btn-confirm-rule-modal');
    if (btnConfirmModal) {
      btnConfirmModal.onclick = () => {
        const typeEl = container.querySelector('#modal-rule-type');
        const extTypeEl = container.querySelector('#modal-rule-extractor-type');
        const scopeEl = container.querySelector('#modal-rule-scope');
        const descEl = container.querySelector('#modal-rule-desc');
        const tokenNameEl = container.querySelector('#modal-rule-token-name');
        const tokenValEl = container.querySelector('#modal-rule-token-value');
        const lbEl = container.querySelector('#modal-rule-left-boundary');
        const rbEl = container.querySelector('#modal-rule-right-boundary');
        const saveLibEl = container.querySelector('#modal-rule-save-to-library');

        const extractorType = extTypeEl?.value || 'boundary';
        const leftBoundary = lbEl?.value || '';
        const rightBoundary = rbEl?.value || '';
        const tokenName = (tokenNameEl?.value || '').trim();
        const tokenValue = (tokenValEl?.value || '').trim();
        const description = (descEl?.value || 'Custom rule').trim();

        if (saveLibEl?.checked && tokenName) {
          saveCustomRuleToLibrary({
            name: description || tokenName,
            vendor: 'custom',
            varName: tokenName,
            extractorType,
            leftBoundary: extractorType === 'boundary' ? leftBoundary : '',
            rightBoundary: extractorType === 'boundary' ? rightBoundary : '',
            extractPath: extractorType === 'boundary' ? '' : tokenValue,
            description
          });
        }

        this.testRules.push({
          id: `rule_${Date.now()}`,
          type: typeEl?.value || 'CORRELATION',
          extractorType,
          leftBoundary,
          rightBoundary,
          extractPath: extractorType !== 'boundary' ? tokenValue : '',
          scope: scopeEl?.value || (this.selectedEntryId ? `Request #${this.selectedEntryId}` : 'All requests'),
          tokenName,
          tokenValue,
          sourceEntryId: this.selectedEntryId || 0,
          description,
          active: true
        });
        this.isRuleModalOpen = false;
        this.editingRule = null;
        this.generateOnTheFlyScript();
        this.render(container);
      };
    }

    // 7b. SLA-Klassen Auswahl pro Request
    container.querySelectorAll('.gen-entry-sla-select').forEach(sel => {
      sel.onchange = (e) => {
        const entryId = sel.getAttribute('data-entry-id');
        const val = sel.value;
        if (val) {
          this.slaAssignments[entryId] = val;
        } else {
          delete this.slaAssignments[entryId];
        }
        this.generateOnTheFlyScript();
        this.render(container);
      };
    });

    // 8. Copy Code Button
    const btnCopyCode = container.querySelector('#btn-copy-gen-code');
    if (btnCopyCode) {
      btnCopyCode.onclick = () => {
        if (navigator.clipboard) {
          const isJm = this.scriptPreviewEngine === 'jmeter';
          const isBr = this.scriptPreviewEngine === 'k6_browser';
          const codeToCopy = isJm ? (this.jmeterScript || '') : isBr ? (this.browserScript || '') : (this.generatedScript || '');
          navigator.clipboard.writeText(codeToCopy);
          if (window.luprunnerNotify) {
            window.luprunnerNotify(`${isJm ? 'JMeter-Testplan' : isBr ? 'k6-Browser-Skript' : 'k6-Skript'} in die Zwischenablage kopiert`, 'success', 2000);
          }
        }
      };
    }

    // 8b. Engine-Dropdown (k6 HTTP, JMeter, k6 Browser)
    const selEngine = container.querySelector('#select-script-engine');
    if (selEngine) {
      selEngine.onchange = (e) => {
        this.setScriptPreviewEngine(e.target.value);
      };
    }

    // 8d. Header & Cookie Export Controls
    const selHeaderMode = container.querySelector('#sel-header-export-mode');
    if (selHeaderMode) {
      selHeaderMode.onchange = (e) => {
        this.headerExportMode = e.target.value;
        this.generateOnTheFlyScript();
        this.render(this.container);
      };
    }

    const chkCookies = container.querySelector('#chk-export-cookies');
    if (chkCookies) {
      chkCookies.onchange = (e) => {
        this.exportCookies = e.target.checked;
        this.generateOnTheFlyScript();
        this.render(this.container);
      };
    }

    // 9. Speichern als... Dropdown (k6_http, jmeter, k6_browser)
    const btnSaveAsDropdown = container.querySelector('#btn-gen-save-as-dropdown');
    const saveAsMenu = container.querySelector('#gen-save-as-menu');
    if (btnSaveAsDropdown && saveAsMenu) {
      btnSaveAsDropdown.onclick = (e) => {
        e.stopPropagation();
        saveAsMenu.classList.toggle('hidden');
      };

      const closeMenu = (e) => {
        if (!e.target.closest('#gen-save-as-dropdown-wrap')) {
          saveAsMenu.classList.add('hidden');
        }
      };
      document.addEventListener('click', closeMenu);
    }

    container.querySelectorAll('.btn-gen-save-as-item').forEach(item => {
      item.onclick = async (e) => {
        e.stopPropagation();
        if (saveAsMenu) saveAsMenu.classList.add('hidden');
        const engine = item.getAttribute('data-save-engine') || 'k6_http';
        await this.promptSaveAsWithEngine(engine);
      };
    });

    // 10. Run Test (1-VU Probelauf direkt im Generator)
    const btnRun = container.querySelector('#btn-run-http-test');
    if (btnRun) {
      btnRun.onclick = () => {
        this.saveScriptWithRecipe(true);
      };
    }
  }
};
