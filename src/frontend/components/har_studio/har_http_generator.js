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
    this.activeTab = 'requests'; // 'requests' | 'script' | 'allowed_hosts'
    this.selectedEntryId = null;
    this.allowedHosts = new Set();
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
  }

  initHosts() {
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
  }

  initTransactions() {
    const allEntries = this.studioView.analysis?.entries || [];

    if (!this.transactions || this.transactions.length === 0) {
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
    }

    if (!this.entryTransactionMap) {
      this.entryTransactionMap = {};
    }

    // Sicherstellen, dass jeder Entry eine valide Transaktion hat
    const defaultTxId = this.transactions[0]?.id || 'tx_1';
    allEntries.forEach(e => {
      if (!this.entryTransactionMap[e.id] || !this.transactions.some(t => t.id === this.entryTransactionMap[e.id])) {
        this.entryTransactionMap[e.id] = defaultTxId;
      }
    });

    this.sortTransactionsBySequence(allEntries);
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

      if (method === 'get') {
        if (assignedSla) {
          code += `${reqIndent}response = http.get(${reqUrlCode}, { tags: { sla_class: '${assignedSla}' } });\n`;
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
        if (assignedSla) {
          code += `${reqIndent}response = http.post(${reqUrlCode}, ${postBodyCode}, { headers: { 'Content-Type': 'application/json' }, tags: { sla_class: '${assignedSla}' } });\n`;
        } else {
          code += `${reqIndent}response = http.post(${reqUrlCode}, ${postBodyCode}, { headers: { 'Content-Type': 'application/json' } });\n`;
        }
      } else {
        if (assignedSla) {
          code += `${reqIndent}response = http.request('${e.method}', ${reqUrlCode}, null, { tags: { sla_class: '${assignedSla}' } });\n`;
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

    if (this.allowedHosts.size === 0) {
      this.initHosts();
    }

    this.initTransactions();
    this.generateOnTheFlyScript();

    const allEntries = this.studioView.analysis?.entries || [];
    const visibleEntries = allEntries.filter(e => !this.deletedEntryIds.has(e.id));
    const filteredEntries = visibleEntries.filter(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain && !this.allowedHosts.has(domain)) return false;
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

    // Hosts Liste zusammenstellen
    const hostsMap = new Map();
    allEntries.forEach(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain) {
        if (!hostsMap.has(domain)) {
          hostsMap.set(domain, { domain, count: 0, bytes: 0, isTracker: !!e.is_tracker });
        }
        const h = hostsMap.get(domain);
        h.count++;
        h.bytes += (e.size_bytes || 0);
      }
    });

    const allHosts = Array.from(hostsMap.values());
    const generatorName = `Generator - ${(this.studioView.script?.name || 'test.har').replace(/\.har$/i, '')}`;

    container.innerHTML = renderHttpGeneratorTemplate({
      generatorName,
      activeTab: this.activeTab,
      entries: filteredEntries,
      allEntries,
      selectedEntry,
      activeHostsCount: this.allowedHosts.size,
      totalHostsCount: allHosts.length,
      allHosts,
      allowedHosts: this.allowedHosts,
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
      markedEndEntryId: this.markedEndEntryId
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
        const btnSaveAs = container.querySelector('#btn-save-as-http-script');
        if (btnSaveAs) btnSaveAs.click();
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

    // 2. Sub-Tabs (Requests, Script, Allowed hosts)
    container.querySelectorAll('[data-gen-tab]').forEach(btn => {
      btn.onclick = () => {
        this.activeTab = btn.getAttribute('data-gen-tab');
        this.render(container);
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

    // 3d. Transaktions-Aktionen
    const btnAddTx = container.querySelector('#btn-add-transaction');
    if (btnAddTx) {
      btnAddTx.onclick = () => {
        const name = window.prompt('Name der neuen Transaktion:', `Transaktion ${this.transactions.length + 1}`);
        if (name && name.trim()) {
          this.addTransaction(name.trim());
        }
      };
    }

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

    // 5. Allowed Hosts Checkboxen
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
        if (e.target.closest('.host-chk')) return;
        const d = row.getAttribute('data-domain');
        if (this.allowedHosts.has(d)) {
          this.allowedHosts.delete(d);
        } else {
          this.allowedHosts.add(d);
        }
        this.render(container);
      };
    });

    const btnAllowAll = container.querySelector('#btn-allow-all-hosts');
    if (btnAllowAll) {
      btnAllowAll.onclick = () => {
        container.querySelectorAll('.host-chk').forEach(c => {
          this.allowedHosts.add(c.getAttribute('data-domain'));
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
          navigator.clipboard.writeText(this.generatedScript);
          if (window.luprunnerNotify) {
            window.luprunnerNotify('k6-Skript in die Zwischenablage kopiert', 'success', 2000);
          }
        }
      };
    }

    // 9. Skript Sichern & Kochrezept persistieren (AGENTS.MD Regel 2)
    const btnSaveScript = container.querySelector('#btn-save-http-script');
    if (btnSaveScript) {
      btnSaveScript.onclick = () => this.saveScriptWithRecipe();
    }

    // 9a. Skriptname bearbeiten (Header Stift-Icon)
    const btnRenameScript = container.querySelector('#btn-generator-rename-script');
    if (btnRenameScript) {
      btnRenameScript.onclick = () => {
        const chosen = this.studioView.promptForScriptName ? this.studioView.promptForScriptName('k6_http') : null;
        if (chosen) {
          this.studioView.targetScriptName = chosen;
          this.render(container);
        }
      };
    }

    // 9b. Speichern unter... (Save As)
    const btnSaveAs = container.querySelector('#btn-save-as-http-script');
    if (btnSaveAs) {
      btnSaveAs.onclick = async () => {
        if (window.promptSaveAsScript && this.studioView.script && this.studioView.project) {
          const targetScriptName = this.studioView.targetScriptName || (this.studioView.getDefaultTargetName ? this.studioView.getDefaultTargetName('k6_http') : 'test.js');
          let contentHash = '';
          if (window.crypto && window.crypto.subtle) {
            try {
              const msgUint8 = new TextEncoder().encode(this.generatedScript || '');
              const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
              const hashArray = Array.from(new Uint8Array(hashBuffer));
              contentHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
            } catch (_) {}
          }
          window.promptSaveAsScript(
            this.studioView.project,
            {
              name: targetScriptName,
              folder_id: null, // Immer Standardordner "Skripte"
              target_engine: 'k6_http',
              content: this.generatedScript,
              har_recipe: {
                version: '2.0',
                source_har_file: this.studioView.script.name,
                source_har_id: this.studioView.script.id,
                target_script_name: targetScriptName,
                generated_content_hash: contentHash,
                allowed_hosts: Array.from(this.allowedHosts),
                excluded_entry_ids: Array.from(this.excludedEntryIds),
                deleted_entry_ids: Array.from(this.deletedEntryIds),
                transactions: this.transactions,
                entry_transaction_map: this.entryTransactionMap,
                test_rules: this.testRules,
                sla_assignments: this.slaAssignments,
                generated_at: new Date().toISOString()
              }
            },
            this.generatedScript
          );
        }
      };
    }

    // 10. Run Test / Validate (1-VU Probelauf direkt im Generator)
    const btnValidate = container.querySelector('#btn-validate-script');
    if (btnValidate) {
      btnValidate.onclick = () => {
        if (window.outputTerminalAddLog) {
          window.outputTerminalAddLog('▶ 1-VU Probelauf (Validation) für generiertes Szenario gestartet...');
        }
        if (this.studioView.script && this.studioView.project) {
          const dummyScript = {
            ...this.studioView.script,
            name: (this.studioView.script.name || 'test.har').replace(/\.har$/i, '_preview.js'),
            content: this.generatedScript
          };
          if (this.studioView.onValidateScript) {
            this.studioView.onValidateScript(this.generatedScript, dummyScript);
          } else {
            this.saveScriptWithRecipe(true);
          }
        }
      };
    }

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

  async saveScriptWithRecipe(andRun = false) {
    if (!this.studioView.script || !this.studioView.project) return;

    // 1. Skriptname prüfen bzw. abfragen
    let targetScriptName = this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName;
    if (!targetScriptName || (!this.studioView.activeEditingTargetScript && (targetScriptName.includes('-4') || targetScriptName.length > 30 || targetScriptName === 'test.js'))) {
      targetScriptName = this.studioView.promptForScriptName ? this.studioView.promptForScriptName('k6_http') : null;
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
        const msgUint8 = new TextEncoder().encode(this.generatedScript || '');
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
        content: this.generatedScript,
        target_engine: 'k6_http',
        har_recipe: {
          version: '2.0',
          source_har_file: this.studioView.script.name,
          source_har_id: this.studioView.script.id,
          target_script_name: targetScriptName,
          generated_content_hash: contentHash,
          allowed_hosts: Array.from(this.allowedHosts),
          excluded_entry_ids: Array.from(this.excludedEntryIds),
          deleted_entry_ids: Array.from(this.deletedEntryIds),
          transactions: this.transactions,
          entry_transaction_map: this.entryTransactionMap,
          test_rules: this.testRules,
          sla_assignments: this.slaAssignments,
          generated_at: new Date().toISOString()
        }
      };

      await this.studioView.onScriptGenerated(savedScript);

      this.studioView.hasManualEdits = false;
      this.render(this.container);

      if (window.luprunnerNotify) {
        window.luprunnerNotify(`✅ Skript '${targetScriptName}' erfolgreich im Ordner Skripte gesichert!`, 'success', 3500);
      }

      if (andRun && this.studioView.onValidateScript) {
        this.studioView.onValidateScript(this.generatedScript, savedScript);
      }
    }
  }
}
