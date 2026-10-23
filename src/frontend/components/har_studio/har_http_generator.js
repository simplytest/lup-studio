/**
 * har_http_generator.js
 * Controller für den HTTP Test Generator im Grafana k6 Cloud Stil.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { harTransactionsMixin } from './har_transactions.js';
import { harScriptGenerationMixin } from './har_script_generation.js';
import { harRenderMixin } from './har_render.js';
import { harEventsMixin } from './har_events.js';
import { harSaveMixin } from './har_save.js';

export function escapeCodeString(str) {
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
}

Object.assign(HarHttpGenerator.prototype, harTransactionsMixin, harScriptGenerationMixin, harRenderMixin, harEventsMixin, harSaveMixin);
