/** har_transactions.js – Transaktions-Mixin für HarHttpGenerator. */
export const harTransactionsMixin = {
  sortTransactionsBySequence(allEntries = []) {
    const firstEntryIndex = new Map();
    allEntries.forEach((e, idx) => {
      const txId = this.entryTransactionMap[e.id];
      if (txId && !firstEntryIndex.has(txId)) {
        firstEntryIndex.set(txId, idx);
      }
    });

    this.transactions.sort((a, b) => {
      const idxA = firstEntryIndex.has(a.id) ? firstEntryIndex.get(a.id) : 999999;
      const idxB = firstEntryIndex.has(b.id) ? firstEntryIndex.get(b.id) : 999999;
      return idxA - idxB;
    });
  },

  addTransaction(name, parentId = null) {
    const cleanName = (name || '').trim();
    if (!cleanName) return;
    const id = `tx_${Date.now()}`;
    this.transactions.push({ id, name: cleanName, parentId });
    const allEntries = this.studioView.analysis?.entries || [];
    this.sortTransactionsBySequence(allEntries);
    this.generateOnTheFlyScript();
    this.render(this.container);
    if (window.luprunnerNotify) {
      window.luprunnerNotify(`Transaktion '${cleanName}' hinzugefügt`, 'success', 2000);
    }
  },

  renameTransaction(txId, newName) {
    const cleanName = (newName || '').trim();
    if (!cleanName) return;
    const tx = this.transactions.find(t => t.id === txId);
    if (tx) {
      tx.name = cleanName;
      this.generateOnTheFlyScript();
      this.render(this.container);
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Transaktion umbenannt in '${cleanName}'`, 'success', 2000);
      }
    }
  },

  deleteTransaction(txId) {
    if (this.transactions.length <= 1) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify('Die einzige verbleibende Transaktion kann nicht gelöscht werden.', 'warning', 3000);
      }
      return;
    }

    const txIdx = this.transactions.findIndex(t => t.id === txId);
    if (txIdx === -1) return;
    const tx = this.transactions[txIdx];

    const confirmDel = window.confirm(
      `Transaktion '${tx.name}' löschen?\n\n` +
      `Die darin enthaltenen Requests werden der vorherigen bzw. ersten Transaktion zugewiesen.`
    );
    if (!confirmDel) return;

    this.transactions.splice(txIdx, 1);
    const fallbackTxId = this.transactions[Math.max(0, txIdx - 1)].id;

    // Reassign entries
    Object.keys(this.entryTransactionMap).forEach(eid => {
      if (this.entryTransactionMap[eid] === txId) {
        this.entryTransactionMap[eid] = fallbackTxId;
      }
    });

    // Sub-Transaktionen auflösen oder an übergeordnete Transaktion übergeben
    this.transactions.forEach(t => {
      if (t.parentId === txId) {
        t.parentId = tx.parentId || null;
      }
    });

    this.collapsedTransactions.delete(txId);
    this.treeSelectedTxIds.delete(txId);
    const allEntries = this.studioView.analysis?.entries || [];
    this.sortTransactionsBySequence(allEntries);
    this.generateOnTheFlyScript();
    this.render(this.container);
    if (window.luprunnerNotify) {
      window.luprunnerNotify(`Transaktion '${tx.name}' gelöscht`, 'info', 2000);
    }
  },

  assignEntryToTransaction(entryId, txId) {
    this.entryTransactionMap[entryId] = txId;
    const allEntries = this.studioView.analysis?.entries || [];
    this.sortTransactionsBySequence(allEntries);
    this.generateOnTheFlyScript();
    this.render(this.container);
  },

  toggleCollapseTransaction(txId) {
    if (this.collapsedTransactions.has(txId)) {
      this.collapsedTransactions.delete(txId);
    } else {
      this.collapsedTransactions.add(txId);
    }
    this.render(this.container);
  },

  collapseAllTransactions() {
    this.transactions.forEach(t => this.collapsedTransactions.add(t.id));
    this.render(this.container);
  },

  expandAllTransactions() {
    this.collapsedTransactions.clear();
    this.render(this.container);
  },

  setTransactionParent(txId, newParentId) {
    this.ensureState();
    if (!txId) return;
    if (txId === newParentId) return;

    const tx = this.transactions.find(t => t.id === txId);
    if (!tx) return;

    // Cycle check: verify newParentId is not a descendant of txId
    if (newParentId) {
      let curr = this.transactions.find(t => t.id === newParentId);
      const visited = new Set();
      while (curr && !visited.has(curr.id)) {
        if (curr.id === txId) {
          if (window.luprunnerNotify) {
            window.luprunnerNotify('Zirkuläre Hierarchie nicht erlaubt.', 'warning', 2500);
          }
          return;
        }
        visited.add(curr.id);
        curr = curr.parentId ? this.transactions.find(t => t.id === curr.parentId) : null;
      }
    }

    tx.parentId = newParentId || null;
    this.generateOnTheFlyScript();
    this.render(this.container);

    if (window.luprunnerNotify) {
      const parentTx = newParentId ? this.transactions.find(t => t.id === newParentId) : null;
      window.luprunnerNotify(
        parentTx 
          ? `'${tx.name}' ist jetzt Sub-Gruppe unter '${parentTx.name}'` 
          : `'${tx.name}' ist jetzt auf der Root-Ebene`,
        'success',
        2000
      );
    }
  },

  indentTransaction(txId) {
    this.ensureState();
    const tx = this.transactions.find(t => t.id === txId);
    if (!tx) return;

    // Geschwister auf gleicher Ebene finden
    const siblings = this.transactions.filter(t => (t.parentId || null) === (tx.parentId || null));
    const myIdx = siblings.findIndex(t => t.id === txId);
    if (myIdx > 0) {
      const prevSibling = siblings[myIdx - 1];
      this.setTransactionParent(txId, prevSibling.id);
    } else {
      if (window.luprunnerNotify) {
        window.luprunnerNotify('Keine vorherige Gruppe auf dieser Ebene vorhanden.', 'info', 2000);
      }
    }
  },

  outdentTransaction(txId) {
    this.ensureState();
    const tx = this.transactions.find(t => t.id === txId);
    if (!tx || !tx.parentId) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify('Gruppe befindet sich bereits auf der obersten Ebene.', 'info', 2000);
      }
      return;
    }
    const parentTx = this.transactions.find(t => t.id === tx.parentId);
    this.setTransactionParent(txId, parentTx ? parentTx.parentId : null);
  },

  createTransactionFromTree() {
    this.ensureState();
    let name = (this.newTxNameInput || '').trim();
    if (!name) {
      name = window.prompt('Name der neuen Transaktion:', `Transaktion ${this.transactions.length + 1}`);
      if (!name || !name.trim()) return;
      name = name.trim();
    }

    const txId = `tx_${Date.now()}`;
    
    // Parent bestimmen: Ausgewähltes Ziel aus dem Dropdown oder bei genau einer selektierten Transaktion
    let parentId = this.treeNewTxParentId || null;
    if (!parentId && this.treeSelectedTxIds.size === 1) {
      parentId = Array.from(this.treeSelectedTxIds)[0];
    }

    // Neue Transaktion anlegen
    this.transactions.push({
      id: txId,
      name,
      parentId
    });

    // Falls mehrere Transaktionen selektiert wurden und kein Parent gewählt war:
    // diese als Kinder unter die neue Transaktion schachteln
    if (!parentId && this.treeSelectedTxIds.size > 1) {
      this.treeSelectedTxIds.forEach(id => {
        const t = this.transactions.find(x => x.id === id);
        if (t && t.id !== txId) t.parentId = txId;
      });
    }

    // Ausgewählte Requests dieser Transaktion zuordnen
    this.treeSelectedEntryIds.forEach(eid => {
      this.entryTransactionMap[eid] = txId;
    });

    const reqCount = this.treeSelectedEntryIds.size;
    this.treeSelectedEntryIds.clear();
    this.treeSelectedTxIds.clear();
    this.newTxNameInput = '';
    this.treeNewTxParentId = '';

    this.generateOnTheFlyScript();
    this.render(this.container);

    if (window.luprunnerNotify) {
      const parentTx = parentId ? this.transactions.find(t => t.id === parentId) : null;
      window.luprunnerNotify(
        parentTx 
          ? `Sub-Transaktion '${name}' unter '${parentTx.name}' angelegt (${reqCount} Requests)` 
          : `Transaktion '${name}' angelegt (${reqCount} Requests)`, 
        'success', 
        2500
      );
    }
  },

  moveTransaction(txId, dir) {
    this.ensureState();
    const idx = this.transactions.findIndex(t => t.id === txId);
    if (idx === -1) return;
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= this.transactions.length) return;
    const item = this.transactions.splice(idx, 1)[0];
    this.transactions.splice(newIdx, 0, item);
    this.generateOnTheFlyScript();
    this.render(this.container);
  },

  removeEntryFromTransaction(entryId) {
    this.ensureState();
    this.entryTransactionMap[entryId] = null;
    this.generateOnTheFlyScript();
    this.render(this.container);
    if (window.luprunnerNotify) {
      window.luprunnerNotify(`Request #${entryId} aus Transaktion entfernt (nicht zugewiesen)`, 'info', 2000);
    }
  },

  toggleDocType(docType) {
    this.ensureState();
    if (this.allowedDocumentTypes.has(docType)) {
      this.allowedDocumentTypes.delete(docType);
    } else {
      this.allowedDocumentTypes.add(docType);
    }
    this.generateOnTheFlyScript();
    this.render(this.container);
  },

  markEntry(entryId, visibleEntries = []) {
    const targetIdx = visibleEntries.findIndex(e => e.id === entryId);
    if (targetIdx === -1) return;

    if (this.markedStartEntryId === null) {
      this.markedStartEntryId = entryId;
      this.markedEndEntryId = entryId;
      this.markedEntryIds = new Set([entryId]);
    } else if (this.markedStartEntryId === entryId && this.markedEndEntryId === entryId) {
      this.clearMarked();
    } else {
      const startIdx = visibleEntries.findIndex(e => e.id === this.markedStartEntryId);
      if (startIdx === -1) {
        this.markedStartEntryId = entryId;
        this.markedEndEntryId = entryId;
        this.markedEntryIds = new Set([entryId]);
      } else {
        const minIdx = Math.min(startIdx, targetIdx);
        const maxIdx = Math.max(startIdx, targetIdx);
        this.markedEntryIds.clear();
        for (let i = minIdx; i <= maxIdx; i++) {
          this.markedEntryIds.add(visibleEntries[i].id);
        }
        this.markedStartEntryId = visibleEntries[minIdx].id;
        this.markedEndEntryId = visibleEntries[maxIdx].id;
      }
    }
  },

  clearMarked() {
    this.markedStartEntryId = null;
    this.markedEndEntryId = null;
    this.markedEntryIds.clear();
  },

  createTxFromMarked(isSub = false) {
    if (this.markedEntryIds.size === 0) return;
    const allEntries = this.studioView.analysis?.entries || [];
    const minId = this.markedStartEntryId;
    const maxId = this.markedEndEntryId;

    const currentTxIds = Array.from(this.markedEntryIds)
      .map(eid => this.entryTransactionMap[eid])
      .filter(Boolean);
    const parentTx = this.transactions.find(t => t.id === currentTxIds[0]) || this.transactions[0];

    let parentId = null;
    let parentName = parentTx ? parentTx.name : 'Hauptablauf';

    if (isSub) {
      parentId = parentTx ? parentTx.id : null;
    } else if (parentTx && this.transactions.length > 0) {
      const asSub = window.confirm(
        `Die markierten Requests (#${minId} bis #${maxId}) befinden sich in '${parentName}'.\n\n` +
        `Soll die neue Gruppe als Sub-Transaktion unter '${parentName}' angelegt werden?\n\n` +
        `[OK] = Ja, als Sub-Transaktion unterordnen (Empfohlen)\n` +
        `[Abbrechen] = Nein, als separate Hauptgruppe auf oberster Ebene`
      );
      if (asSub) {
        parentId = parentTx.id;
        isSub = true;
      }
    }

    const defaultName = isSub ? `${parentName || 'Tx'}_Sub` : `Transaktion ${this.transactions.length + 1}`;
    const promptMsg = isSub
      ? `Name der verschachtelten Sub-Transaktion (unter '${parentName}') für Requests #${minId} bis #${maxId}:`
      : `Name der neuen Hauptgruppe für Requests #${minId} bis #${maxId}:`;

    const name = window.prompt(promptMsg, defaultName);
    if (!name || !name.trim()) return;

    const txId = `tx_${Date.now()}`;
    this.transactions.push({
      id: txId,
      name: name.trim(),
      parentId
    });

    this.markedEntryIds.forEach(eid => {
      this.entryTransactionMap[eid] = txId;
    });

    this.sortTransactionsBySequence(allEntries);

    const count = this.markedEntryIds.size;
    this.clearMarked();
    this.generateOnTheFlyScript();
    this.render(this.container);

    if (window.luprunnerNotify) {
      window.luprunnerNotify(
        isSub ? `Sub-Transaktion '${name.trim()}' (${count} Requests) angelegt` : `Transaktion '${name.trim()}' (${count} Requests) angelegt`,
        'success',
        2500
      );
    }
  },

  setTransactionParent(txId, parentId) {
    const tx = this.transactions.find(t => t.id === txId);
    if (!tx) return;
    tx.parentId = parentId || null;
    const allEntries = this.studioView.analysis?.entries || [];
    this.sortTransactionsBySequence(allEntries);
    this.generateOnTheFlyScript();
    this.render(this.container);
    if (window.luprunnerNotify) {
      const parentTx = parentId ? this.transactions.find(t => t.id === parentId) : null;
      const msg = parentTx
        ? `'${tx.name}' ist jetzt Sub-Transaktion von '${parentTx.name}'`
        : `'${tx.name}' ist jetzt Hauptgruppe (Top-Level)`;
      window.luprunnerNotify(msg, 'info', 2000);
    }
  },

  moveMarkedToTx(targetTxId) {
    if (!targetTxId || this.markedEntryIds.size === 0) return;
    const allEntries = this.studioView.analysis?.entries || [];
    const targetTx = this.transactions.find(t => t.id === targetTxId);
    if (!targetTx) return;

    this.markedEntryIds.forEach(eid => {
      this.entryTransactionMap[eid] = targetTxId;
    });

    this.sortTransactionsBySequence(allEntries);

    const count = this.markedEntryIds.size;
    this.clearMarked();
    this.generateOnTheFlyScript();
    this.render(this.container);

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`${count} Requests zu '${targetTx.name}' verschoben`, 'success', 2500);
    }
  },

  nestTransaction(txId) {
    const tx = this.transactions.find(t => t.id === txId);
    if (!tx) return;
    const availableParents = this.transactions.filter(t => t.id !== txId && t.parentId !== txId);
    if (availableParents.length === 0) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify('Keine andere übergeordnete Transaktion vorhanden.', 'info', 2000);
      }
      return;
    }

    const options = [
      '0: Keine (Top-Level)',
      ...availableParents.map((p, idx) => `${idx + 1}: ${p.name}`)
    ].join('\n');

    const choice = window.prompt(
      `Übergeordnete Transaktion für '${tx.name}' festlegen:\n\n${options}\n\nGib die Nummer ein:`,
      tx.parentId ? '0' : '1'
    );
    if (choice === null) return;
    const num = parseInt(choice.trim(), 10);
    if (num === 0) {
      tx.parentId = null;
    } else if (num > 0 && num <= availableParents.length) {
      tx.parentId = availableParents[num - 1].id;
    } else {
      return;
    }
    const allEntries = this.studioView.analysis?.entries || [];
    this.sortTransactionsBySequence(allEntries);
    this.generateOnTheFlyScript();
    this.render(this.container);
  },

  assignRangeToTransaction(txId) {
    const tx = this.transactions.find(t => t.id === txId);
    if (!tx) return;
    const input = window.prompt(
      `Sequentiellen Bereich für Transaktion '${tx.name}' zuweisen:\n` +
      `Gib eine zusammenhängende Spanne ein (z. B. "3-9" oder Einzelfall "5"):`
    );
    if (!input || !input.trim()) return;

    const allEntries = this.studioView.analysis?.entries || [];
    const entryIds = new Set();
    const clean = input.trim();

    if (clean.includes('-')) {
      const [fromStr, toStr] = clean.split('-');
      const from = parseInt(fromStr, 10);
      const to = parseInt(toStr, 10);
      if (!isNaN(from) && !isNaN(to)) {
        for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
          entryIds.add(i);
        }
      }
    } else {
      const num = parseInt(clean, 10);
      if (!isNaN(num)) entryIds.add(num);
    }

    if (entryIds.size > 0) {
      entryIds.forEach(eid => {
        if (allEntries.some(e => e.id === eid)) {
          this.entryTransactionMap[eid] = txId;
        }
      });
      this.sortTransactionsBySequence(allEntries);
      this.generateOnTheFlyScript();
      this.render(this.container);
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`${entryIds.size} Requests sequenziell zu '${tx.name}' zugewiesen`, 'success', 2500);
      }
    } else {
      if (window.luprunnerNotify) {
        window.luprunnerNotify("Ungültiges Format. Bitte eine zusammenhängende Spanne wie '3-9' angeben.", 'warning', 3000);
      }
    }
  }
};
