/**
 * har_http_generator.js
 * Controller für den HTTP Test Generator im Grafana k6 Cloud Stil.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderHttpGeneratorTemplate } from './har_http_generator.template.js';

function escapeCodeString(str) {
  if (!str) return '';
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

export class HarHttpGenerator {
  constructor(studioView) {
    this.studioView = studioView;
    this.activeTab = 'requests'; // 'requests' | 'script' | 'allowed_hosts' | 'transactions'
    this.selectedEntryId = null;
    this.allowedHosts = new Set();
    this.allowedDocumentTypes = new Set(['document', 'api', 'script', 'stylesheet', 'image', 'font', 'other']);
    this.treeSelectedEntryIds = new Set();
    this.treeSelectedTxIds = new Set();
    this.newTxNameInput = '';
    this.excludedEntryIds = new Set();
    this.deletedEntryIds = new Set();
    this.testRules = [
      {
        id: 'rule_default_verification',
        type: 'VERIFICATION',
        scope: 'All requests',
        description: 'Verify status equals recorded value',
        active: true
      }
    ];
    this.generatedScript = '';
    this.scriptPreviewEngine = 'k6_http'; // 'k6_http' | 'jmeter' | 'k6_browser'
    this.jmeterScript = '';
    this.browserScript = '';
    this.isFetchingJmeter = false;
    this.reqTab = 'headers';
    this.resTab = 'headers';
    this.resContentMode = 'content';
    this.isRuleModalOpen = false;
    this.editingRule = null;
    this.slaAssignments = {}; // { [entryId]: slaName }
    this.transactions = []; // [{ id: 'tx_1', name: '01_Hauptablauf', parentId: null }]
    this.entryTransactionMap = {}; // { [entryId]: txId }
    this.collapsedTransactions = new Set();
    this.markedStartEntryId = null;
    this.markedEndEntryId = null;
    this.markedEntryIds = new Set();
    this.hostsInitialized = false;
    this.transactionsInitialized = false;
    this.hostSearchQuery = '';
    this.hostFilterType = 'all'; // 'all' | 'active' | 'inactive' | 'app' | 'tracker'
    this.hostSortBy = 'count'; // 'count' | 'bytes' | 'domain'
    this.allHostsList = [];
    this.currentFilteredHosts = [];
    this.headerExportMode = 'relevant'; // 'relevant' | 'all' | 'none'
    this.exportCookies = false;
  }

  ensureTransactionsValid() {
    if (!Array.isArray(this.transactions)) {
      this.transactions = [];
      return;
    }
    this.transactions = this.transactions.map((t, idx) => {
      if (typeof t === 'string') {
        return { id: `tx_${idx + 1}`, name: t.trim() || `Transaktion ${idx + 1}`, parentId: null };
      }
      if (t && typeof t === 'object') {
        const id = t.id ? String(t.id) : `tx_${idx + 1}`;
        const name = (t.name || t.transaction_name || t.title || `Transaktion ${idx + 1}`).trim();
        const parentId = t.parentId ? String(t.parentId) : null;
        return { id, name, parentId };
      }
      return { id: `tx_${idx + 1}`, name: `Transaktion ${idx + 1}`, parentId: null };
    });
  }

  ensureState() {
    this.ensureTransactionsValid();
    if (!this.allowedDocumentTypes || !(this.allowedDocumentTypes instanceof Set)) {
      this.allowedDocumentTypes = new Set(['document', 'api', 'script', 'stylesheet', 'image', 'font', 'other']);
    }
    if (!this.treeSelectedEntryIds || !(this.treeSelectedEntryIds instanceof Set)) {
      this.treeSelectedEntryIds = new Set();
    }
    if (!this.treeSelectedTxIds || !(this.treeSelectedTxIds instanceof Set)) {
      this.treeSelectedTxIds = new Set();
    }
    if (typeof this.newTxNameInput !== 'string') {
      this.newTxNameInput = '';
    }
    if (typeof this.treeNewTxParentId !== 'string') {
      this.treeNewTxParentId = '';
    }
    if (!this.allowedHosts || !(this.allowedHosts instanceof Set)) {
      this.allowedHosts = new Set();
    }
    if (!this.excludedEntryIds || !(this.excludedEntryIds instanceof Set)) {
      this.excludedEntryIds = new Set();
    }
    if (!this.deletedEntryIds || !(this.deletedEntryIds instanceof Set)) {
      this.deletedEntryIds = new Set();
    }
    if (!this.collapsedTransactions || !(this.collapsedTransactions instanceof Set)) {
      this.collapsedTransactions = new Set();
    }
    if (!this.transactions || !Array.isArray(this.transactions)) {
      this.transactions = [];
    }
    if (!this.entryTransactionMap || typeof this.entryTransactionMap !== 'object') {
      this.entryTransactionMap = {};
    }
    if (typeof this.scriptPreviewEngine !== 'string' || (this.studioView?.targetEngine === 'jmeter' && this.scriptPreviewEngine === 'k6_http')) {
      this.scriptPreviewEngine = this.studioView?.targetEngine === 'jmeter' ? 'jmeter' : 'k6_http';
    }
    if (typeof this.jmeterScript !== 'string') {
      this.jmeterScript = '';
    }
    if (typeof this.browserScript !== 'string') {
      this.browserScript = '';
    }
    if (!this.headerExportMode) {
      this.headerExportMode = 'relevant';
    }
    if (this.exportCookies === undefined) {
      this.exportCookies = false;
    }
    if (!this.container && this.studioView?.container) {
      this.container = this.studioView.container;
    }
  }

  reset() {
    this.activeTab = 'requests';
    this.selectedEntryId = null;
    this.allowedHosts = new Set();
    this.allowedDocumentTypes = new Set(['document', 'api', 'script', 'stylesheet', 'image', 'font', 'other']);
    this.treeSelectedEntryIds = new Set();
    this.treeSelectedTxIds = new Set();
    this.newTxNameInput = '';
    this.treeNewTxParentId = '';
    this.hostsInitialized = false;
    this.transactionsInitialized = false;
    this.hostSearchQuery = '';
    this.hostFilterType = 'all';
    this.hostSortBy = 'count';
    this.allHostsList = [];
    this.currentFilteredHosts = [];
    this.excludedEntryIds = new Set();
    this.deletedEntryIds = new Set();
    this.slaAssignments = {};
    this.transactions = [];
    this.scriptPreviewEngine = this.studioView?.targetEngine === 'jmeter' ? 'jmeter' : 'k6_http';
    this.jmeterScript = '';
    this.isFetchingJmeter = false;
    this.entryTransactionMap = {};
    this.collapsedTransactions = new Set();
    this.markedStartEntryId = null;
    this.markedEndEntryId = null;
    this.markedEntryIds = new Set();
  }

  initHosts() {
    this.ensureState();
    const allEntries = this.studioView.analysis?.entries || [];
    this.allowedHosts.clear();

    allEntries.forEach(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try {
          domain = new URL(e.url).hostname;
        } catch (_) {}
      }
      if (domain) {
        // Tracker standardmäßig nicht erlauben, normale Hosts erlauben
        if (!e.is_tracker) {
          this.allowedHosts.add(domain);
        }
      }
    });
    this.hostsInitialized = true;
  }

  initTransactions() {
    this.ensureState();
    if (this.transactionsInitialized && this.transactions.length > 0) {
      return;
    }

    const allEntries = this.studioView.analysis?.entries || [];

    if (this.transactions.length === 0) {
      this.transactions = [];
      this.entryTransactionMap = {};

      const groups = this.studioView.analysis?.groups || [];
      if (groups.length > 0) {
        groups.forEach((g, idx) => {
          const txId = `tx_${idx + 1}`;
          const txName = (g.name || `Schritt ${idx + 1}`).trim();
          this.transactions.push({ id: txId, name: txName, parentId: null });
          (g.entry_ids || []).forEach(eid => {
            this.entryTransactionMap[eid] = txId;
          });
        });
      } else {
        const seenGroupNames = new Map();
        let txCounter = 1;
        allEntries.forEach(e => {
          const gName = (e.group_name || e.transaction || '01_Hauptablauf').trim();
          if (!seenGroupNames.has(gName)) {
            const txId = `tx_${txCounter++}`;
            seenGroupNames.set(gName, txId);
            this.transactions.push({ id: txId, name: gName, parentId: null });
          }
          this.entryTransactionMap[e.id] = seenGroupNames.get(gName);
        });
      }

      if (this.transactions.length === 0) {
        this.transactions.push({ id: 'tx_1', name: '01_Hauptablauf', parentId: null });
      }

      // Initiales Zuweisen nicht zugewiesener Einträge zur ersten Transaktion
      const defaultTxId = this.transactions[0].id;
      allEntries.forEach(e => {
        if (!this.entryTransactionMap[e.id]) {
          this.entryTransactionMap[e.id] = defaultTxId;
        }
      });

      this.sortTransactionsBySequence(allEntries);
    }

    this.transactionsInitialized = true;
  }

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
  }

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
  }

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
  }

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
  }

  assignEntryToTransaction(entryId, txId) {
    this.entryTransactionMap[entryId] = txId;
    const allEntries = this.studioView.analysis?.entries || [];
    this.sortTransactionsBySequence(allEntries);
    this.generateOnTheFlyScript();
    this.render(this.container);
  }

  toggleCollapseTransaction(txId) {
    if (this.collapsedTransactions.has(txId)) {
      this.collapsedTransactions.delete(txId);
    } else {
      this.collapsedTransactions.add(txId);
    }
    this.render(this.container);
  }

  collapseAllTransactions() {
    this.transactions.forEach(t => this.collapsedTransactions.add(t.id));
    this.render(this.container);
  }

  expandAllTransactions() {
    this.collapsedTransactions.clear();
    this.render(this.container);
  }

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
  }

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
  }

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
  }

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
  }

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
  }

  removeEntryFromTransaction(entryId) {
    this.ensureState();
    this.entryTransactionMap[entryId] = null;
    this.generateOnTheFlyScript();
    this.render(this.container);
    if (window.luprunnerNotify) {
      window.luprunnerNotify(`Request #${entryId} aus Transaktion entfernt (nicht zugewiesen)`, 'info', 2000);
    }
  }

  toggleDocType(docType) {
    this.ensureState();
    if (this.allowedDocumentTypes.has(docType)) {
      this.allowedDocumentTypes.delete(docType);
    } else {
      this.allowedDocumentTypes.add(docType);
    }
    this.generateOnTheFlyScript();
    this.render(this.container);
  }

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
  }

  clearMarked() {
    this.markedStartEntryId = null;
    this.markedEndEntryId = null;
    this.markedEntryIds.clear();
  }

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
  }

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
  }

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
  }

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
  }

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

  getExportHeadersForEntry(e) {
    if (this.headerExportMode === 'none') {
      return {};
    }

    const rawHeaders = e.request_headers || [];
    const headersObj = {};

    const ignoreAlways = new Set([
      ':authority', ':method', ':path', ':scheme', ':status',
      'host', 'content-length', 'connection', 'keep-alive',
      'accept-encoding', 'cookie'
    ]);

    const ignoreInRelevantMode = new Set([
      'sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform',
      'sec-fetch-dest', 'sec-fetch-mode', 'sec-fetch-site', 'sec-fetch-user',
      'upgrade-insecure-requests', 'dnt', 'priority', 'user-agent'
    ]);

    rawHeaders.forEach(h => {
      if (!h || !h.name) return;
      const keyLower = h.name.trim().toLowerCase();
      if (ignoreAlways.has(keyLower)) return;

      if (this.headerExportMode === 'relevant') {
        if (ignoreInRelevantMode.has(keyLower)) return;
      }

      headersObj[h.name.trim()] = h.value || '';
    });

    return headersObj;
  }

  getExportCookiesForEntry(e) {
    if (!this.exportCookies) return null;
    const rawCookies = e.request_cookies || [];
    if (!rawCookies || rawCookies.length === 0) return null;
    const cookiesObj = {};
    rawCookies.forEach(c => {
      if (c && c.name) cookiesObj[c.name] = c.value || '';
    });
    return Object.keys(cookiesObj).length > 0 ? cookiesObj : null;
  }

  generateOnTheFlyScript() {
    this.initTransactions();

    const allEntries = this.studioView.analysis?.entries || [];
    const notesList = this.studioView.analysis?.notes || [];
    const browserEvents = this.studioView.analysis?.browser_events || this.studioView.events || [];

    const filtered = allEntries.filter(e => {
      if (this.deletedEntryIds.has(e.id)) return false;
      if (this.excludedEntryIds.has(e.id)) return false;

      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain && !this.allowedHosts.has(domain)) return false;
      const cat = (e.category || 'other').toLowerCase();
      if (!this.allowedDocumentTypes.has(cat)) return false;
      return true;
    });

    // 1. Eindeutige Domains für Variablen sammeln
    const domainMap = new Map();
    filtered.forEach(e => {
      try {
        const u = new URL(e.url);
        const origin = `${u.protocol}//${u.host}`;
        if (!domainMap.has(origin)) {
          const cleanHost = u.hostname.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
          const varName = `BASE_URL_${cleanHost}`;
          domainMap.set(origin, varName);
        }
      } catch (_) {}
    });

    // 2. Domain Variablen Header
    const domainVarsCode = Array.from(domainMap.entries()).map(([origin, varName]) => {
      return `const ${varName} = __ENV.${varName} || '${origin}';`;
    }).join('\n');

    // 3. Test Rules analysieren & vorbereiten
    const activeRules = this.testRules.filter(r => r.active !== false);
    const verificationActive = activeRules.some(r => r.type === 'VERIFICATION' && (!r.scope || r.scope === 'All requests'));
    const specificVerifications = activeRules.filter(r => r.type === 'VERIFICATION' && r.scope && r.scope !== 'All requests');
    const extractionRules = activeRules.filter(r => r.type === 'EXTRACTION' || r.type === 'CORRELATION');
    const checkRules = activeRules.filter(r => r.type === 'CHECK');

    // Tokens vorbereiten: Map von Token-Namen zu Regel und Quell-Request
    const tokenDefinitions = [];
    const tokenReplacements = []; // [{ tokenValue, tokenName, sourceEntryId }]

    extractionRules.forEach(r => {
      let varName = r.tokenName;
      if (!varName) {
        varName = (r.description || 'token').replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
      }
      if (!varName.match(/^[a-zA-Z_]/)) varName = `token_${varName}`;

      let sourceId = r.sourceEntryId;
      if (sourceId === undefined || sourceId === null) {
        const matchScope = (r.scope || '').match(/#(\d+)/);
        if (matchScope) {
          sourceId = parseInt(matchScope[1], 10);
        } else if (r.tokenValue) {
          const found = allEntries.find(e => {
            const body = e.response_body || e.content_text || '';
            const headers = JSON.stringify(e.response_headers || []);
            return body.includes(r.tokenValue) || headers.includes(r.tokenValue);
          });
          sourceId = found ? found.id : (filtered[0]?.id || 0);
        } else {
          sourceId = filtered[0]?.id || 0;
        }
      }

      tokenDefinitions.push({
        varName,
        rule: r,
        sourceEntryId: sourceId,
        tokenValue: r.tokenValue || ''
      });

      if (r.tokenValue && r.tokenValue.length >= 3) {
        tokenReplacements.push({
          tokenValue: r.tokenValue,
          tokenName: varName,
          sourceEntryId: sourceId
        });
      }
    });

    // 4. Dynamische Thresholds aus zugewiesenen SLA-Klassen aufbauen
    const usedSlaNames = new Set(Object.values(this.slaAssignments).filter(Boolean));
    const thresholdsCodeBlocks = [
      "    http_req_failed: ['rate<0.01'], // maximal 1% Fehlerrate"
    ];

    if (usedSlaNames.size === 0) {
      thresholdsCodeBlocks.push("    http_req_duration: ['p(95)<1500'], // Standard 95% unter 1.5s");
    } else {
      usedSlaNames.forEach(slaName => {
        const slaDef = (this.studioView.availableSlas || []).find(s => s.name === slaName);
        if (slaDef) {
          const m = slaDef.metrics || {};
          const t = slaDef.tolerance || {};
          const grace = t.warmup_grace_seconds ? `, delayAbortEval: '${t.warmup_grace_seconds}s'` : '';
          const abort = !!t.abort_on_breach;

          const rules = [];
          if (m.p90_ms) rules.push(`{ threshold: 'p(90)<${m.p90_ms}', abortOnFail: ${abort}${grace} }`);
          if (m.p95_ms) rules.push(`{ threshold: 'p(95)<${m.p95_ms}', abortOnFail: ${abort}${grace} }`);
          if (m.p99_ms) rules.push(`{ threshold: 'p(99)<${m.p99_ms}', abortOnFail: ${abort}${grace} }`);
          if (m.max_ms) rules.push(`{ threshold: 'max<${m.max_ms}', abortOnFail: ${abort}${grace} }`);

          if (rules.length > 0) {
            thresholdsCodeBlocks.push(`    'http_req_duration{sla_class:${slaName}}': [\n      ${rules.join(',\n      ')}\n    ]`);
          }
        } else {
          thresholdsCodeBlocks.push(`    'http_req_duration{sla_class:${slaName}}': ['p(95)<1500']`);
        }
      });
    }

    const thresholdsCode = thresholdsCodeBlocks.join(',\n');

    const scriptName = this.studioView.script?.name || 'http_test.js';
    let code = `// =====================================================================
// luprunner – k6 Lasttest-Szenario (${scriptName})
// Generiert: ${new Date().toISOString()}
// Protokoll-Test: Unterstützt bis zu 50.000 VUs auf einem Node
// =====================================================================
import http from 'k6/http';
import { check, group, sleep } from 'k6';

// ---------------------------------------------------------------------
// DOMAIN VARIABLEN (Dynamisch via CLI: -e BASE_URL_...=https://test...)
// ---------------------------------------------------------------------
${domainVarsCode || "// Keine externen Domains"}

export const options = {
  scenarios: {
    load_test: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 20 },
        { duration: '1m', target: 50 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
${thresholdsCode}
  },
};

// =====================================================================
// DENKZEIT-STRATEGIE (THINK TIME)
// Modi:
//   - 'fixed'     : Feste Schlafdauer (z. B. fixedDuration: 1.0s)
//   - 'recorded'  : Bei der Aufzeichnung gemessene Zeitspanne
//   - 'random'    : Zufällige Denkzeit zwischen randomMin und randomMax
// =====================================================================
export const SLEEP_CONFIG = {
  mode: 'fixed', // 'fixed' | 'recorded' | 'random'
  fixedDuration: 1.0,
  randomMin: 0.5,
  randomMax: 3.0,
  maxRecordedLimit: 15.0, // Schutz vor zu langen Pausen während der Aufzeichnung
};

export function getSleepTime(recordedSeconds = 1.0) {
  switch (SLEEP_CONFIG.mode) {
    case 'recorded':
      return Math.min(Math.max(recordedSeconds || SLEEP_CONFIG.fixedDuration, 0.1), SLEEP_CONFIG.maxRecordedLimit);
    case 'random':
      return Number((SLEEP_CONFIG.randomMin + Math.random() * (SLEEP_CONFIG.randomMax - SLEEP_CONFIG.randomMin)).toFixed(2));
    case 'fixed':
    default:
      return SLEEP_CONFIG.fixedDuration;
  }
}

export default function () {
  let response;
${tokenDefinitions.length > 0 ? '  // Dynamische Token-Variablen aus Extraktionsregeln:\n' + tokenDefinitions.map(t => `  let ${t.varName};`).join('\n') + '\n' : ''}
`;

    // 5. Nach Transaktionen iterieren (mit hierarchischer / verschachtelter Gruppenunterstützung)
    const txMap = new Map(this.transactions.map(t => [t.id, t]));
    function getTxStack(txId) {
      const stack = [];
      let curr = txMap.get(txId);
      const visited = new Set();
      while (curr && !visited.has(curr.id)) {
        visited.add(curr.id);
        stack.unshift(curr);
        curr = curr.parentId ? txMap.get(curr.parentId) : null;
      }
      return stack;
    }

    const currentStack = [];
    const printedNotes = new Set();

    for (let eIdx = 0; eIdx < filtered.length; eIdx++) {
      const e = filtered[eIdx];
      const prevE = eIdx > 0 ? filtered[eIdx - 1] : null;
      let targetStack = getTxStack(this.entryTransactionMap[e.id]);
      if (targetStack.length === 0 && this.transactions[0]) {
        targetStack = [this.transactions[0]];
      }

      // Gemeinsames Präfix ermitteln
      let commonLen = 0;
      while (
        commonLen < currentStack.length &&
        commonLen < targetStack.length &&
        currentStack[commonLen].id === targetStack[commonLen].id
      ) {
        commonLen++;
      }

      // Nicht mehr aktive Gruppen von innen nach außen schließen
      while (currentStack.length > commonLen) {
        const closedTx = currentStack.pop();
        const closeIndent = '  '.repeat(currentStack.length + 1);
        code += `${closeIndent}  // Denkzeit am Ende der Gruppe '${escapeCodeString(closedTx.name)}'\n`;
        code += `${closeIndent}  sleep(getSleepTime(1.0));\n`;
        code += `${closeIndent}});\n\n`;
      }

      // Neu hinzugekommene Gruppen von außen nach innen öffnen
      while (commonLen < targetStack.length) {
        const openTx = targetStack[commonLen];
        const openIndent = '  '.repeat(currentStack.length + 1);
        code += `${openIndent}group('${escapeCodeString(openTx.name)}', function () {\n`;
        currentStack.push(openTx);
        commonLen++;

        // Notizen für diesen Schritt
        const groupNotes = [];
        notesList.forEach(n => {
          if (n.transaction === openTx.name && n.note) groupNotes.push(n.note);
        });
        browserEvents.forEach(ev => {
          if (ev.type === 'note_add' && ev.payload?.note) {
            if (ev.payload.transaction === openTx.name) {
              if (!groupNotes.includes(ev.payload.note)) groupNotes.push(ev.payload.note);
            }
          }
        });
        groupNotes.forEach(gn => {
          const cleanGN = gn.trim();
          if (!printedNotes.has(cleanGN)) {
            code += `${openIndent}  // 💬 Notiz: ${cleanGN.replace(/\r?\n/g, ' ')}\n`;
            printedNotes.add(cleanGN);
          }
        });
      }

      const reqIndent = '  '.repeat(currentStack.length + 1);

      // Denkzeit zwischen aufeinanderfolgenden Requests wenn messbare Pause (> 1.2s):
      if (prevE && prevE.started_date_time && e.started_date_time) {
        try {
          const tPrev = new Date(prevE.started_date_time).getTime() + (prevE.time_ms || 0);
          const tCurr = new Date(e.started_date_time).getTime();
          if (tCurr - tPrev >= 1200) {
            const diffSec = Number(Math.min((tCurr - tPrev) / 1000, 30).toFixed(2));
            code += `${reqIndent}// Denkzeit des Nutzers vor nächster Aktion\n`;
            code += `${reqIndent}sleep(getSleepTime(${diffSec}));\n\n`;
          }
        } catch (_) {}
      }

      // Notiz vor dem Request
      const rawNote = (e.note || e.comment || '').trim();
      if (rawNote && !printedNotes.has(rawNote)) {
        code += `${reqIndent}// 💬 Notiz: ${rawNote.replace(/\r?\n/g, ' ')}\n`;
        printedNotes.add(rawNote);
      }

      // URL formatieren und dynamische Tokens einsetzen
      let matchedOrigin = null;
      let matchedVar = null;
      for (const [origin, varName] of domainMap.entries()) {
        if (e.url.startsWith(origin)) {
          matchedOrigin = origin;
          matchedVar = varName;
          break;
        }
      }

      let urlPath = matchedOrigin ? e.url.slice(matchedOrigin.length) : e.url;
      let hasDynamicTokensInUrl = false;
      tokenReplacements.forEach(tr => {
        if (e.id > tr.sourceEntryId && urlPath.includes(tr.tokenValue)) {
          urlPath = urlPath.split(tr.tokenValue).join(`\${${tr.tokenName}}`);
          hasDynamicTokensInUrl = true;
        }
      });

      let reqUrlCode;
      if (matchedVar) {
        reqUrlCode = `\`\${${matchedVar}}${urlPath}\``;
      } else if (hasDynamicTokensInUrl) {
        reqUrlCode = `\`${urlPath}\``;
      } else {
        reqUrlCode = `'${e.url}'`;
      }

      const assignedSla = this.slaAssignments[e.id];
      const method = (e.method || 'GET').toLowerCase();

      // Header- und Cookie-Export für diesen Request ermitteln
      const exportHeaders = this.getExportHeadersForEntry(e);
      const exportCookies = this.getExportCookiesForEntry(e);

      // Default Headers (z. B. Content-Type bei POST/PUT/PATCH)
      const defaultHeaders = {};
      if (method === 'post' || method === 'put' || method === 'patch') {
        const hasContentType = Object.keys(exportHeaders).some(k => k.toLowerCase() === 'content-type');
        if (!hasContentType) {
          defaultHeaders['Content-Type'] = e.post_mime || 'application/json';
        }
      }

      const mergedHeaders = Object.assign({}, defaultHeaders, exportHeaders);
      const finalHeaders = {};
      for (const [hKey, hVal] of Object.entries(mergedHeaders)) {
        let valStr = String(hVal);
        let hasDyn = false;
        tokenReplacements.forEach(tr => {
          if (e.id > tr.sourceEntryId && valStr.includes(tr.tokenValue)) {
            valStr = valStr.split(tr.tokenValue).join(`\${${tr.tokenName}}`);
            hasDyn = true;
          }
        });
        finalHeaders[hKey] = { val: valStr, isDynamic: hasDyn };
      }

      const headerKeys = Object.keys(finalHeaders);
      const hasHeaders = headerKeys.length > 0;
      const cookieKeys = exportCookies ? Object.keys(exportCookies) : [];
      const hasCookies = cookieKeys.length > 0;
      const hasTags = !!assignedSla;

      const formatParamsCode = () => {
        if (!hasHeaders && !hasCookies && !hasTags) return null;
        if (!hasHeaders && !hasCookies && hasTags) {
          return `{ tags: { sla_class: '${assignedSla}' } }`;
        }
        if (!hasCookies && !hasTags && headerKeys.length === 1 && headerKeys[0] === 'Content-Type' && finalHeaders['Content-Type'].val === 'application/json') {
          return `{ headers: { 'Content-Type': 'application/json' } }`;
        }

        const pLines = ['{'];
        if (hasHeaders) {
          pLines.push('  headers: {');
          headerKeys.forEach(k => {
            const hInfo = finalHeaders[k];
            const valExpr = hInfo.isDynamic ? `\`${hInfo.val}\`` : `'${escapeCodeString(hInfo.val)}'`;
            pLines.push(`    '${escapeCodeString(k)}': ${valExpr},`);
          });
          pLines.push('  },');
        }
        if (hasCookies) {
          pLines.push('  cookies: {');
          cookieKeys.forEach(k => {
            pLines.push(`    '${escapeCodeString(k)}': '${escapeCodeString(exportCookies[k])}',`);
          });
          pLines.push('  },');
        }
        if (hasTags) {
          pLines.push(`  tags: { sla_class: '${assignedSla}' },`);
        }
        pLines.push('}');
        return pLines.join(`\n${reqIndent}`);
      };

      const paramsCode = formatParamsCode();

      if (method === 'get') {
        if (paramsCode) {
          code += `${reqIndent}response = http.get(${reqUrlCode}, ${paramsCode});\n`;
        } else {
          code += `${reqIndent}response = http.get(${reqUrlCode});\n`;
        }
      } else if (method === 'post') {
        let postPayload = e.post_data ? JSON.stringify(e.post_data) : 'null';
        let hasDynamicTokensInBody = false;
        tokenReplacements.forEach(tr => {
          if (e.id > tr.sourceEntryId && postPayload.includes(tr.tokenValue)) {
            postPayload = postPayload.split(tr.tokenValue).join(`\${${tr.tokenName}}`);
            hasDynamicTokensInBody = true;
          }
        });

        const postBodyCode = hasDynamicTokensInBody ? `\`${postPayload}\`` : postPayload;
        if (paramsCode) {
          code += `${reqIndent}response = http.post(${reqUrlCode}, ${postBodyCode}, ${paramsCode});\n`;
        } else {
          code += `${reqIndent}response = http.post(${reqUrlCode}, ${postBodyCode});\n`;
        }
      } else {
        const bodyArg = (method === 'put' || method === 'patch') ? (e.post_data ? JSON.stringify(e.post_data) : 'null') : 'null';
        if (paramsCode) {
          code += `${reqIndent}response = http.request('${e.method}', ${reqUrlCode}, ${bodyArg}, ${paramsCode});\n`;
        } else {
          code += `${reqIndent}response = http.request('${e.method}', ${reqUrlCode});\n`;
        }
      }

      // Extraktionsregeln an diesem Quell-Request ausführen
      const extractionsForEntry = tokenDefinitions.filter(t => t.sourceEntryId === e.id);
      extractionsForEntry.forEach(t => {
        const r = t.rule;
        const vName = t.varName;
        const scope = (r.scope || '').toLowerCase();
        if (scope.includes('header') || r.extractorType === 'header') {
          const hName = (r.scope || '').replace(/^Header:\s*/i, '').trim() || 'Authorization';
          code += `${reqIndent}// 🔑 Extrahiere Token aus Header: ${hName}\n`;
          code += `${reqIndent}${vName} = response.headers['${hName}'] || response.headers['${hName.toLowerCase()}'] || '';\n`;
        } else if (scope.includes('cookie') || r.extractorType === 'cookie') {
          const cName = (r.scope || '').replace(/^Cookie:\s*/i, '').trim() || 'session';
          code += `${reqIndent}// 🔑 Extrahiere Token aus Cookie: ${cName}\n`;
          code += `${reqIndent}${vName} = (response.cookies['${cName}'] && response.cookies['${cName}'][0]) ? response.cookies['${cName}'][0].value : '';\n`;
        } else if (r.extractorType === 'json_body' || r.extractPath) {
          const path = r.extractPath || vName;
          code += `${reqIndent}// 🔑 Extrahiere JSON-Token: ${path}\n`;
          code += `${reqIndent}try { ${vName} = response.json('${path}') || response.json().${path}; } catch (_) { ${vName} = ''; }\n`;
        } else {
          code += `${reqIndent}// 🔑 Extrahiere dynamischen Wert: ${vName}\n`;
          if (t.tokenValue) {
            const safeVal = escapeCodeString(t.tokenValue);
            const escapedRegexVal = t.tokenValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            code += `${reqIndent}try {\n`;
            code += `${reqIndent}  const jsonBody = response.json();\n`;
            code += `${reqIndent}  ${vName} = jsonBody ? (jsonBody.${vName} || jsonBody.token || jsonBody.id || '${safeVal}') : '${safeVal}';\n`;
            code += `${reqIndent}} catch (_) {\n`;
            code += `${reqIndent}  const match = (response.body || '').match(/["']?(${escapedRegexVal})["']?/);\n`;
            code += `${reqIndent}  ${vName} = match ? match[1] : '${safeVal}';\n`;
            code += `${reqIndent}}\n`;
          } else {
            code += `${reqIndent}try { ${vName} = response.json().${vName}; } catch (_) { ${vName} = ''; }\n`;
          }
        }
      });

      // Verifikationen (Status-Checks)
      if (verificationActive && e.status) {
        code += `${reqIndent}check(response, { 'status is ${e.status}': (r) => r.status === ${e.status} });\n`;
      } else if (specificVerifications.some(sv => sv.scope === `Request #${e.id}`)) {
        code += `${reqIndent}check(response, { 'status is ${e.status}': (r) => r.status === ${e.status} });\n`;
      }

      // Benutzerdefinierte Checks
      checkRules.forEach(cr => {
        if (!cr.scope || cr.scope === 'All requests' || cr.scope === `Request #${e.id}`) {
          const checkDesc = escapeCodeString(cr.description || 'check assertion');
          const checkVal = escapeCodeString(cr.tokenValue || '');
          if (checkVal) {
            code += `${reqIndent}check(response, { '${checkDesc}': (r) => (r.body || '').includes('${checkVal}') });\n`;
          } else {
            code += `${reqIndent}check(response, { '${checkDesc}': (r) => r.status >= 200 && r.status < 400 });\n`;
          }
        }
      });
    }

    // Am Ende alle verbleibenden Gruppen schließen
    while (currentStack.length > 0) {
      const closedTx = currentStack.pop();
      const closeIndent = '  '.repeat(currentStack.length + 1);
      code += `${closeIndent}  // Denkzeit am Ende der Gruppe '${escapeCodeString(closedTx.name)}'\n`;
      code += `${closeIndent}  sleep(getSleepTime(1.0));\n`;
      code += `${closeIndent}});\n\n`;
    }

    code += `}\n`;
    this.generatedScript = code;
  }

  switchTab(tab) {
    this.activeTab = tab;
    if (this.activeTab === 'script') {
      if (this.scriptPreviewEngine === 'jmeter' && !this.jmeterScript && !this.isFetchingJmeter) {
        this.fetchJMeterPreview();
        return;
      }
      if (this.scriptPreviewEngine === 'k6_browser') {
        this.generateBrowserPreview();
      }
    }
    this.render(this.container);
  }

  setScriptPreviewEngine(newEngine) {
    this.scriptPreviewEngine = newEngine;
    this.studioView.targetEngine = newEngine;

    let curName = this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName;
    if (!curName) {
      curName = this.studioView.getDefaultTargetName ? this.studioView.getDefaultTargetName(newEngine) : 'test.js';
    }
    const stem = curName.replace(/\.(browser\.js|jmx|js)$/i, '');
    if (newEngine === 'jmeter') {
      this.studioView.targetScriptName = `${stem}.jmx`;
    } else if (newEngine === 'k6_browser') {
      this.studioView.targetScriptName = `${stem}.browser.js`;
    } else {
      this.studioView.targetScriptName = `${stem}.js`;
    }

    if (newEngine === 'jmeter' && !this.jmeterScript && !this.isFetchingJmeter) {
      this.fetchJMeterPreview();
      return;
    }
    if (newEngine === 'k6_browser') {
      this.generateBrowserPreview();
    }
    this.render(this.container);
  }

  generateBrowserPreview() {
    if (this.studioView?.browserStudio) {
      if (!this.studioView.browserStudio.isInitialized) {
        this.studioView.browserStudio.initFromEvents();
      }
      this.browserScript = this.studioView.browserStudio.generateK6BrowserScript();
    }
  }

  render(container) {
    if (!container) return;
    this.container = container;

    // 1. Scroll-Positionen aller scrollbaren Bereiche sichern (behebt das Hochspringen nach jedem Klick)
    const scrollMap = new Map();
    container.querySelectorAll('[data-scroll-key]').forEach(el => {
      const key = el.getAttribute('data-scroll-key');
      if (key) {
        scrollMap.set(key, { top: el.scrollTop, left: el.scrollLeft });
      }
    });

    if (!this.hostsInitialized) {
      this.initHosts();
    }

    this.initTransactions();
    this.generateOnTheFlyScript();

    const allEntries = this.studioView.analysis?.entries || [];
    const visibleEntries = allEntries.filter(e => !this.deletedEntryIds.has(e.id));

    // Zähle Requests pro Dokumenttyp (über alle für erlaubte Hosts sichtbaren Requests)
    const docTypeCounts = {
      document: 0,
      api: 0,
      script: 0,
      stylesheet: 0,
      image: 0,
      font: 0,
      other: 0
    };
    visibleEntries.forEach(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain && !this.allowedHosts.has(domain)) return;
      const cat = (e.category || 'other').toLowerCase();
      if (docTypeCounts[cat] !== undefined) {
        docTypeCounts[cat]++;
      } else {
        docTypeCounts.other++;
      }
    });

    const filteredEntries = visibleEntries.filter(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain && !this.allowedHosts.has(domain)) return false;
      const cat = (e.category || 'other').toLowerCase();
      if (!this.allowedDocumentTypes.has(cat)) return false;
      return true;
    });

    let selectedEntry = null;
    if (this.selectedEntryId) {
      selectedEntry = visibleEntries.find(e => e.id === this.selectedEntryId);
    }
    if (!selectedEntry && filteredEntries.length > 0) {
      selectedEntry = filteredEntries[0];
      this.selectedEntryId = selectedEntry.id;
    }

    // 1. Hosts Liste & Statistiken zusammenstellen
    const hostsMap = new Map();
    let totalRequestsCount = 0;
    allEntries.forEach(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain) {
        totalRequestsCount++;
        if (!hostsMap.has(domain)) {
          hostsMap.set(domain, { domain, count: 0, bytes: 0, isTracker: !!e.is_tracker });
        }
        const h = hostsMap.get(domain);
        h.count++;
        h.bytes += (e.size_bytes || 0);
        if (e.is_tracker) h.isTracker = true;
      }
    });

    const allHosts = Array.from(hostsMap.values());
    this.allHostsList = allHosts;

    // Sortierung anwenden
    const sortBy = this.hostSortBy || 'count';
    allHosts.sort((a, b) => {
      if (sortBy === 'bytes') return (b.bytes || 0) - (a.bytes || 0);
      if (sortBy === 'domain') return a.domain.localeCompare(b.domain);
      return (b.count || 0) - (a.count || 0);
    });

    // Statistiken ermitteln
    let activeHostsCount = 0;
    let inactiveHostsCount = 0;
    let appHostsCount = 0;
    let trackerHostsCount = 0;
    let activeRequestsCount = 0;
    let activeBytesCount = 0;

    allHosts.forEach(h => {
      const isAllowed = this.allowedHosts.has(h.domain);
      if (isAllowed) {
        activeHostsCount++;
        activeRequestsCount += h.count;
        activeBytesCount += (h.bytes || 0);
      } else {
        inactiveHostsCount++;
      }
      if (h.isTracker) {
        trackerHostsCount++;
      } else {
        appHostsCount++;
      }
    });

    const hostStats = {
      totalHosts: allHosts.length,
      activeHosts: activeHostsCount,
      inactiveHosts: inactiveHostsCount,
      appHosts: appHostsCount,
      trackerHosts: trackerHostsCount,
      totalRequests: totalRequestsCount,
      activeRequests: activeRequestsCount,
      activeBytes: activeBytesCount
    };

    // Filterung anwenden
    const q = (this.hostSearchQuery || '').trim().toLowerCase();
    const filterType = this.hostFilterType || 'all';

    const filteredHosts = allHosts.filter(h => {
      if (q && !h.domain.toLowerCase().includes(q)) return false;
      if (filterType === 'active') return this.allowedHosts.has(h.domain);
      if (filterType === 'inactive') return !this.allowedHosts.has(h.domain);
      if (filterType === 'app') return !h.isTracker;
      if (filterType === 'tracker') return h.isTracker;
      return true;
    });
    this.currentFilteredHosts = filteredHosts;

    const generatorName = this.studioView.script?.display_name || (this.studioView.script?.name || 'HAR Recording').replace(/\.har$/i, '');

    container.innerHTML = renderHttpGeneratorTemplate({
      generatorName,
      activeTab: this.activeTab,
      entries: filteredEntries,
      allEntries,
      selectedEntry,
      activeHostsCount: this.allowedHosts.size,
      totalHostsCount: allHosts.length,
      allHosts,
      filteredHosts,
      allowedHosts: this.allowedHosts,
      hostSearchQuery: this.hostSearchQuery,
      hostFilterType: this.hostFilterType,
      hostSortBy: this.hostSortBy,
      hostStats,
      allowedDocumentTypes: this.allowedDocumentTypes,
      docTypeCounts,
      treeSelectedEntryIds: this.treeSelectedEntryIds,
      treeSelectedTxIds: this.treeSelectedTxIds,
      newTxNameInput: this.newTxNameInput,
      treeNewTxParentId: this.treeNewTxParentId,
      testRules: this.testRules,
      generatedScript: this.generatedScript,
      reqTab: this.reqTab,
      resTab: this.resTab,
      resContentMode: this.resContentMode,
      isRuleModalOpen: this.isRuleModalOpen,
      editingRule: this.editingRule,
      excludedEntryIds: this.excludedEntryIds,
      deletedEntryIds: this.deletedEntryIds,
      hasManualEdits: !!this.studioView.hasManualEdits,
      targetScriptName: this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName || '',
      slaClasses: this.studioView.availableSlas || [],
      slaAssignments: this.slaAssignments,
      transactions: this.transactions,
      entryTransactionMap: this.entryTransactionMap,
      collapsedTransactions: this.collapsedTransactions,
      markedEntryIds: this.markedEntryIds,
      markedStartEntryId: this.markedStartEntryId,
      markedEndEntryId: this.markedEndEntryId,
      scriptPreviewEngine: this.scriptPreviewEngine,
      jmeterScript: this.jmeterScript,
      browserScript: this.browserScript,
      isFetchingJmeter: this.isFetchingJmeter,
      headerExportMode: this.headerExportMode,
      exportCookies: this.exportCookies
    });

    // 2. Scroll-Positionen pixelgenau wiederherstellen
    scrollMap.forEach((pos, key) => {
      const el = container.querySelector(`[data-scroll-key="${key}"]`);
      if (el) {
        el.scrollTop = pos.top;
        el.scrollLeft = pos.left;
      }
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents(container, filteredEntries);
  }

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

    const btnConfirmModal = container.querySelector('#btn-confirm-rule-modal');
    if (btnConfirmModal) {
      btnConfirmModal.onclick = () => {
        const typeEl = container.querySelector('#modal-rule-type');
        const scopeEl = container.querySelector('#modal-rule-scope');
        const descEl = container.querySelector('#modal-rule-desc');
        const tokenNameEl = container.querySelector('#modal-rule-token-name');
        const tokenValEl = container.querySelector('#modal-rule-token-value');
        this.testRules.push({
          id: `rule_${Date.now()}`,
          type: typeEl?.value || 'EXTRACTION',
          scope: scopeEl?.value || (this.selectedEntryId ? `Request #${this.selectedEntryId}` : 'All requests'),
          tokenName: tokenNameEl?.value || '',
          tokenValue: tokenValEl?.value || '',
          sourceEntryId: this.selectedEntryId || 0,
          description: descEl?.value || 'Custom rule',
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

  runAutocorrelation() {
    const corrs = this.studioView.analysis?.correlations || [];
    if (corrs.length === 0) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify('Keine dynamischen Tokens zur Autokorrelation in den Responses gefunden.', 'info', 3000);
      }
      return;
    }

    let addedCount = 0;
    corrs.forEach(c => {
      const exists = this.testRules.some(r => r.type === 'CORRELATION' && (r.tokenName === (c.var_name || c.token_name) || r.description.includes(c.token_name || '')));
      if (!exists) {
        this.testRules.push({
          id: `rule_corr_${Date.now()}_${addedCount}`,
          type: 'CORRELATION',
          scope: c.source_url ? `Request #${c.source_entry_id}` : 'Body',
          description: `Auto-correlate: ${c.token_name || 'token'} (${c.extractor_type || 'JSON'})`,
          tokenName: c.var_name || c.token_name || 'token',
          tokenValue: c.value_sample || c.exact_value || '',
          sourceEntryId: c.source_entry_id,
          targetEntryIds: c.target_entry_ids,
          extractorType: c.extractor_type,
          extractPath: c.extract_path,
          active: true
        });
        addedCount++;
      }
    });

    this.generateOnTheFlyScript();

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`🪄 Autokorrelation erfolgreich: ${addedCount} Token-Regeln hinzugefügt.`, 'success', 3000);
    }
  }

  async promptSaveAsWithEngine(engine = 'k6_http') {
    if (!this.studioView?.script || !this.studioView?.project) return;

    let contentToSave = '';
    let ext = '.js';

    if (engine === 'jmeter') {
      ext = '.jmx';
      if (!this.jmeterScript) {
        await this.fetchJMeterPreview();
      }
      contentToSave = this.jmeterScript;
    } else if (engine === 'k6_browser') {
      ext = '.browser.js';
      if (!this.browserScript) {
        this.generateBrowserPreview();
      }
      contentToSave = this.browserScript;
    } else {
      engine = 'k6_http';
      ext = '.js';
      if (!this.generatedScript) {
        this.generateOnTheFlyScript();
      }
      contentToSave = this.generatedScript;
    }

    const isGuid = (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || '').trim());
    const scriptOpts = this.studioView.script?.script_options_json || {};
    const manifest = scriptOpts.har_studio_manifest || {};
    const targetUrl = manifest.target_url || scriptOpts.target_url || scriptOpts.recording_context?.target_url || '';

    let defaultStem = '';
    if (targetUrl) {
      try {
        const u = new URL(targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`);
        if (u.hostname && !isGuid(u.hostname)) defaultStem = u.hostname.replace(/^www\./i, '');
      } catch (_) {}
    }

    if (!defaultStem) {
      const candidate = this.studioView.script?.display_name || scriptOpts.display_name || '';
      if (candidate && !isGuid(candidate)) {
        let clean = candidate.trim();
        defaultStem = clean.includes(' - ') ? clean.split(' - ')[0].trim().replace(/^www\./i, '') : clean.replace(/^www\./i, '');
      }
    }

    if (!defaultStem && this.allowedHosts && this.allowedHosts.size > 0) {
      const firstHost = Array.from(this.allowedHosts).find(h => !h.includes('cdn') && !h.includes('analytics')) || Array.from(this.allowedHosts)[0];
      if (firstHost) defaultStem = firstHost.replace(/^www\./i, '');
    }

    if (!defaultStem) {
      const raw = (this.studioView.script?.name || '').replace(/\.har$/i, '').replace(/\.browser\.js$/i, '').replace(/\.jmx$/i, '').replace(/\.js$/i, '').trim();
      defaultStem = isGuid(raw) ? 'loadtest' : raw;
    }

    const targetScriptName = `${defaultStem}${ext}`;

    let contentHash = '';
    if (window.crypto && window.crypto.subtle) {
      try {
        const msgUint8 = new TextEncoder().encode(contentToSave || '');
        const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        contentHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      } catch (_) {}
    }

    const scriptObj = {
      id: null,
      name: targetScriptName,
      folder_id: null,
      target_engine: engine,
      content: contentToSave,
      har_recipe: {
        version: '2.0',
        source_har_file: this.studioView.script.name,
        source_har_id: this.studioView.script.id,
        target_script_name: targetScriptName,
        target_engine: engine,
        generated_content_hash: contentHash,
        allowed_hosts: Array.from(this.allowedHosts),
        allowed_document_types: Array.from(this.allowedDocumentTypes),
        excluded_entry_ids: Array.from(this.excludedEntryIds),
        deleted_entry_ids: Array.from(this.deletedEntryIds),
        transactions: this.transactions,
        entry_transaction_map: this.entryTransactionMap,
        test_rules: this.testRules,
        sla_assignments: this.slaAssignments,
        header_export_mode: this.headerExportMode,
        export_cookies: this.exportCookies,
        generated_at: new Date().toISOString()
      }
    };

    if (window.promptSaveAsScript) {
      window.promptSaveAsScript(this.studioView.project, scriptObj, contentToSave, engine);
    }
  }

  async saveScriptWithRecipe(andRun = false) {
    if (!this.studioView.script || !this.studioView.project) return;

    if (this.scriptPreviewEngine === 'jmeter') {
      return this.generateAndSaveJMeterScript(andRun);
    }

    const isBrowser = this.scriptPreviewEngine === 'k6_browser';
    const currentEngine = isBrowser ? 'k6_browser' : 'k6_http';
    if (isBrowser && !this.browserScript) {
      this.generateBrowserPreview();
    }
    const contentToSave = isBrowser ? this.browserScript : this.generatedScript;

    // 1. Skriptname prüfen bzw. abfragen
    let targetScriptName = this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName;
    if (!targetScriptName || (!this.studioView.activeEditingTargetScript && (targetScriptName.includes('-4') || targetScriptName.length > 30 || targetScriptName === 'test.js'))) {
      targetScriptName = this.studioView.promptForScriptName ? this.studioView.promptForScriptName(currentEngine) : null;
      if (!targetScriptName) return; // Benutzer hat abgebrochen
    }

    if (this.studioView.hasManualEdits) {
      const confirmOverwrite = window.confirm(
        `Achtung: Das Zielskript '${targetScriptName}' wurde manuell im Code-Editor bearbeitet!\n\n` +
        `Wenn du jetzt speicherst, werden deine manuellen Änderungen durch das generierte Skript überschrieben.\n\n` +
        `Möchtest du das Skript wirklich überschreiben?`
      );
      if (!confirmOverwrite) return;
    }

    let contentHash = '';
    if (window.crypto && window.crypto.subtle) {
      try {
        const msgUint8 = new TextEncoder().encode(contentToSave || '');
        const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        contentHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      } catch (_) {}
    }

    // Skripte gehören immer in den Standardordner "Skripte" (folder_id: null bzw. bestehendes Skript)
    const targetFolderId = this.studioView.activeEditingTargetScript ? this.studioView.activeEditingTargetScript.folder_id : null;

    if (this.studioView.onScriptGenerated) {
      const savedScript = {
        id: this.studioView.activeEditingTargetScript?.id,
        name: targetScriptName,
        folder_id: targetFolderId,
        content: contentToSave,
        target_engine: currentEngine,
        har_recipe: {
          version: '2.0',
          source_har_file: this.studioView.script.name,
          source_har_id: this.studioView.script.id,
          target_script_name: targetScriptName,
          target_engine: currentEngine,
          generated_content_hash: contentHash,
          allowed_hosts: Array.from(this.allowedHosts),
          allowed_document_types: Array.from(this.allowedDocumentTypes),
          excluded_entry_ids: Array.from(this.excludedEntryIds),
          deleted_entry_ids: Array.from(this.deletedEntryIds),
          transactions: this.transactions,
          entry_transaction_map: this.entryTransactionMap,
          test_rules: this.testRules,
          sla_assignments: this.slaAssignments,
          header_export_mode: this.headerExportMode,
          export_cookies: this.exportCookies,
          generated_at: new Date().toISOString()
        }
      };

      await this.studioView.onScriptGenerated(savedScript);

      this.studioView.hasManualEdits = false;
      this.render(this.container);

      if (window.luprunnerNotify) {
        window.luprunnerNotify(`✅ Skript '${targetScriptName}' (${currentEngine === 'k6_browser' ? 'k6-Browser' : 'k6-HTTP'}) erfolgreich im Ordner Skripte gesichert!`, 'success', 3500);
      }

      if (andRun && this.studioView.onValidateScript) {
        this.studioView.onValidateScript(contentToSave, savedScript);
      }
    }
  }

  _buildJMeterPayload(targetScriptName) {
    const allEntries = this.studioView.analysis?.entries || this.studioView.entries || [];
    const selectedEntryIds = allEntries
      .filter(e => !this.deletedEntryIds.has(e.id))
      .filter(e => {
        let domain = e.domain;
        if (!domain && e.url) {
          try { domain = new URL(e.url).hostname; } catch (_) {}
        }
        if (domain && !this.allowedHosts.has(domain)) return false;
        const cat = (e.category || 'other').toLowerCase();
        if (!this.allowedDocumentTypes.has(cat)) return false;
        return !this.excludedEntryIds.has(e.id);
      })
      .map(e => e.id);

    const excludedDomains = (this.allHostsList || [])
      .filter(h => !this.allowedHosts.has(h.domain))
      .map(h => h.domain);

    const groups = (this.transactions || []).map(t => ({
      id: t.id,
      name: t.name,
      parent_id: t.parentId || null,
      entry_ids: Object.entries(this.entryTransactionMap || {})
        .filter(([_, txId]) => txId === t.id)
        .map(([eid, _]) => parseInt(eid, 10))
        .filter(eid => selectedEntryIds.includes(eid))
    }));

    const correlations = (this.testRules || [])
      .filter(r => r.type === 'CORRELATION' && r.active)
      .map(r => ({
        id: r.id,
        token_name: r.tokenName,
        source_entry_id: r.sourceEntryId,
        target_entry_ids: r.targetEntryIds || [],
        extractor_type: r.extractorType || 'JSON',
        extract_path: r.extractPath || '',
        auto_apply: true
      }));

    return {
      script_id: this.studioView.script.id,
      target_engine: 'jmeter',
      output_script_name: targetScriptName,
      output_folder_id: null,
      overwrite_confirmed: true,
      selected_entry_ids: selectedEntryIds,
      excluded_domains: excludedDomains,
      filter_assets: false,
      groups,
      correlations
    };
  }

  async fetchJMeterPreview() {
    if (!this.studioView?.script || !this.studioView?.project) return;
    this.isFetchingJmeter = true;
    this.render(this.container);

    try {
      const token = localStorage.getItem('luprunner_token') || localStorage.getItem('access_token') || '';
      const projectId = this.studioView.project.id;
      const targetStem = (this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName || this.studioView.script.name || 'test.har')
        .replace(/\.har$/i, '').replace(/\.js$/i, '').replace(/\.jmx$/i, '');
      const payload = this._buildJMeterPayload(`${targetStem}.jmx`);

      const res = await fetch(`/api/v1/projects/${projectId}/har/preview-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'HTTP ' + res.status }));
        throw new Error(err.detail || 'Fehler beim Abrufen der JMeter-Vorschau');
      }

      const data = await res.json();
      this.jmeterScript = data.code || '';
    } catch (err) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Fehler bei JMeter-Vorschau: ${err.message}`, 'error', 4000);
      }
    } finally {
      this.isFetchingJmeter = false;
      this.render(this.container);
    }
  }

  async generateAndSaveJMeterScript() {
    if (!this.studioView.script || !this.studioView.project) return;

    let defaultStem = (this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName || this.studioView.script.name || 'test.har')
      .replace(/\.har$/i, '').replace(/\.js$/i, '').replace(/\.jmx$/i, '');
    let targetScriptName = `${defaultStem}.jmx`;

    const chosen = window.prompt('Apache JMeter Testplan Dateiname (.jmx):', targetScriptName);
    if (!chosen) return;
    targetScriptName = chosen.trim();
    if (!targetScriptName.endsWith('.jmx')) {
      targetScriptName += '.jmx';
    }

    try {
      const token = localStorage.getItem('luprunner_token') || localStorage.getItem('access_token') || '';
      const projectId = this.studioView.project.id;
      const payload = this._buildJMeterPayload(targetScriptName);

      if (window.outputTerminalAddLog) {
        window.outputTerminalAddLog(`⚙️ Generiere Apache JMeter Testplan '${targetScriptName}'...`);
      }

      const res = await fetch(`/api/v1/projects/${projectId}/har/generate-from-studio`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'HTTP ' + res.status }));
        throw new Error(err.detail || 'Fehler beim Generieren des JMeter Testplans');
      }

      const result = await res.json();
      if (result.script) {
        if (this.studioView.onScriptGenerated) {
          await this.studioView.onScriptGenerated(result.script);
        }
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`✅ JMeter Testplan '${result.script.name}' erfolgreich im Ordner Skripte gesichert!`, 'success', 3500);
        }
      }
    } catch (err) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Fehler: ${err.message}`, 'error', 4000);
      }
    }
  }
}
