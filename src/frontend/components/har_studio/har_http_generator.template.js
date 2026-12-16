/**
 * har_http_generator.template.js
 * Reines HTML-Template für den HTTP Test Generator im einheitlichen luprunner Design System.
 * Entspricht strikt: .github/instructions/frontend-css.instructions.md und main.css.
 * Komponenten: .btn, .tab, .badge, .field, .panel
 * Zustände:    .is-active, .is-disabled, .is-success, .is-warning, .is-error
 */

import { escapeHtml } from '../../utils/html.js';
import {
  CORRELATION_VENDORS,
  getAllCorrelationRules
} from '@shared/flow/correlate/correlation_rules_catalog.js';

export function sortHierarchicalTransactions(transactions = []) {
  const result = [];
  const roots = transactions.filter(t => !t.parentId);
  const childrenMap = new Map();
  transactions.filter(t => t.parentId).forEach(t => {
    if (!childrenMap.has(t.parentId)) childrenMap.set(t.parentId, []);
    childrenMap.get(t.parentId).push(t);
  });

  function addTx(tx) {
    result.push(tx);
    const children = childrenMap.get(tx.id) || [];
    children.forEach(c => addTx(c));
  }

  roots.forEach(r => addTx(r));

  transactions.forEach(t => {
    if (!result.includes(t)) result.push(t);
  });

  return result;
}

export function renderHttpGeneratorTemplate({
  generatorName = 'Generator',
  activeTab = 'requests', // 'requests' | 'script' | 'allowed_hosts'
  entries = [],
  allEntries = [],
  selectedEntry = null,
  activeHostsCount = 0,
  totalHostsCount = 0,
  allHosts = [],
  allowedHosts = new Set(),
  testRules = [],
  generatedScript = '',
  reqTab = 'headers',
  resTab = 'headers',
  resContentMode = 'content',
  isRuleModalOpen = false,
  editingRule = null,
  excludedEntryIds = new Set(),
  deletedEntryIds = new Set(),
  hasManualEdits = false,
  targetScriptName = '',
  slaClasses = [],
  slaAssignments = {},
  transactions = [],
  entryTransactionMap = {},
  collapsedTransactions = new Set(),
  markedEntryIds = new Set(),
  markedStartEntryId = null,
  markedEndEntryId = null,
  filteredHosts = [],
  hostSearchQuery = '',
  hostFilterType = 'all',
  hostSortBy = 'count',
  hostStats = {},
  allowedDocumentTypes = new Set(),
  docTypeCounts = {},
  treeSelectedEntryIds = new Set(),
  treeSelectedTxIds = new Set(),
  newTxNameInput = '',
  treeNewTxParentId = '',
  scriptPreviewEngine = 'k6_http', // 'k6_http' | 'jmeter' | 'k6_browser'
  jmeterScript = '',
  browserScript = '',
  isFetchingJmeter = false,
  headerExportMode = 'relevant',
  exportCookies = false
}) {
  const safeName = escapeHtml(generatorName);
  const isJmeter = scriptPreviewEngine === 'jmeter';
  const isBrowser = scriptPreviewEngine === 'k6_browser';
  const engineLabel = isJmeter ? 'JMeter (.jmx)' : isBrowser ? 'Browser (.browser.js)' : 'k6 (.js)';
  const activeRequestsCount = entries.filter(e => !excludedEntryIds.has(e.id)).length;
  const totalRequestsCount = entries.length;

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      
      <!-- 1. TOP HEADER: GENERATOR TITEL & AKTIONEN -->
      <div class="h-12 px-5 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3 min-w-0">
          <button id="btn-generator-back-to-inspector" class="btn btn-icon btn-sm text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Zurück zum Recording-Inspector">
            <i data-lucide="arrow-left" class="w-4 h-4"></i>
          </button>
          <span class="text-xs font-semibold text-[var(--text-muted)]">Generator</span>
          <div class="h-3.5 w-px bg-[var(--border-color)]"></div>
          <div class="flex items-center space-x-2 min-w-0">
            <span class="text-sm font-bold text-[var(--text-main)] truncate" title="${safeName}">${safeName}</span>
          </div>
        </div>

        <div class="flex items-center space-x-2 shrink-0">
          <!-- SPEICHERN ALS DROPDOWN -->
          <div class="relative" id="gen-save-as-dropdown-wrap">
            <button type="button" id="btn-gen-save-as-dropdown" class="btn btn-secondary btn-sm flex items-center gap-1.5 font-semibold text-[var(--text-main)] shadow-sm" title="Skript in einem Zielformat speichern">
              <i data-lucide="save" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span>Speichern als...</span>
              <i data-lucide="chevron-down" class="w-3 h-3 text-[var(--text-muted)]"></i>
            </button>
            <div id="gen-save-as-menu" class="hidden absolute right-0 mt-1.5 w-60 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] shadow-xl z-50 py-1 backdrop-blur-md">
              <button type="button" class="w-full px-3 py-2 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition text-xs select-none btn-gen-save-as-item" data-save-engine="k6_http">
                <span class="p-1 rounded tone-primary-bg-strong tone-primary-fg shrink-0">
                  <i data-lucide="zap" class="w-3.5 h-3.5"></i>
                </span>
                <div class="min-w-0">
                  <div class="font-semibold text-[var(--text-main)]">k6 (HTTP)</div>
                  <div class="text-[10px] text-[var(--text-muted)] font-mono">.js Lasttest-Skript</div>
                </div>
              </button>
              <button type="button" class="w-full px-3 py-2 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition text-xs select-none border-t border-[var(--border-color)] btn-gen-save-as-item" data-save-engine="jmeter">
                <span class="p-1 rounded tone-warning-bg-strong tone-warning-fg shrink-0">
                  <i data-lucide="file-code" class="w-3.5 h-3.5"></i>
                </span>
                <div class="min-w-0">
                  <div class="font-semibold text-[var(--text-main)]">Apache JMeter</div>
                  <div class="text-[10px] text-[var(--text-muted)] font-mono">.jmx Testplan (XML)</div>
                </div>
              </button>
              <button type="button" class="w-full px-3 py-2 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition text-xs select-none border-t border-[var(--border-color)] btn-gen-save-as-item" data-save-engine="k6_browser">
                <span class="p-1 rounded tone-accent-bg-strong tone-accent-fg shrink-0">
                  <i data-lucide="globe" class="w-3.5 h-3.5"></i>
                </span>
                <div class="min-w-0">
                  <div class="font-semibold text-[var(--text-main)]">k6 Browser</div>
                  <div class="text-[10px] text-[var(--text-muted)] font-mono">.browser.js (Playwright)</div>
                </div>
              </button>
            </div>
          </div>

          <!-- RUN BUTTON -->
          <button id="btn-run-http-test" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow font-semibold" title="Test ausführen">
            <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
            <span>Run Test</span>
          </button>
        </div>
      </div>
      ${hasManualEdits ? `
      <!-- DRIFT / MANUELLE ÄNDERUNGEN BANNER -->
      <div class="tone-warning-bg-strong border-b tone-warning-bd px-5 py-2.5 flex items-center justify-between text-xs tone-warning-fg shrink-0">
        <div class="flex items-center gap-2.5 min-w-0 mr-4">
          <i data-lucide="alert-triangle" class="w-4 h-4 tone-warning-fg shrink-0"></i>
          <span class="truncate">
            <strong>Manuelle Code-Änderungen erkannt:</strong> Das Skript <code class="px-1.5 py-0.5 rounded tone-warning-bg-strong tone-warning-fg font-mono text-[11px]">${escapeHtml(targetScriptName)}</code> weicht von der letzten Generierung ab. Speichern überschreibt den manuellen Code.
          </span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button id="btn-gen-view-script" class="btn btn-secondary btn-xs tone-warning-fg tone-warning-bd hover-tone-warning-bg-strong flex items-center gap-1" title="Im Code-Editor öffnen">
            <i data-lucide="external-link" class="w-3 h-3"></i>
            <span>Im Editor öffnen</span>
          </button>
          <button id="btn-gen-save-as-warning" class="btn btn-primary btn-xs tone-warning-solid hover-tone-warning-solid text-white flex items-center gap-1" title="Als neues Skript speichern unter...">
            <i data-lucide="file-plus" class="w-3 h-3"></i>
            <span>Speichern unter...</span>
          </button>
        </div>
      </div>
      ` : ''}

      <!-- 2. SUB-NAVIGATION TABS -->
      <div class="h-10 px-5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2 h-full py-1">
          <button class="tab ${activeTab === 'requests' ? 'is-active' : ''}" data-gen-tab="requests">
            <span>Requests</span>
            <span class="badge ${activeTab === 'requests' ? 'badge-indigo' : 'badge-slate'} ml-1.5">${activeRequestsCount}/${totalRequestsCount}</span>
          </button>

          <button class="tab ${activeTab === 'transactions' ? 'is-active' : ''}" data-gen-tab="transactions">
            <i data-lucide="layers" class="w-3.5 h-3.5 tone-accent-fg"></i>
            <span>Transaktionen</span>
            <span class="badge ${activeTab === 'transactions' ? 'badge-indigo' : 'badge-slate'} ml-1.5">${transactions.length}</span>
          </button>

          <button class="tab ${activeTab === 'script' ? 'is-active' : ''}" data-gen-tab="script">
            <i data-lucide="code" class="w-3.5 h-3.5 tone-primary-fg"></i>
            <span>Script</span>
            <span class="badge badge-indigo ml-1 text-[9px] uppercase font-mono">Read-Only</span>
          </button>

          <button class="tab ${activeTab === 'allowed_hosts' ? 'is-active' : ''}" data-gen-tab="allowed_hosts">
            <i data-lucide="globe" class="w-3.5 h-3.5 tone-success-fg"></i>
            <span>Allowed hosts</span>
            <span class="badge ${activeTab === 'allowed_hosts' ? 'badge-indigo' : 'badge-slate'} ml-1.5">[${activeHostsCount}/${totalHostsCount}]</span>
          </button>
        </div>
      </div>

      <!-- 3. BODY CONTENT -->
      <div class="flex-1 overflow-hidden flex flex-col">
        ${activeTab === 'requests' ? renderGeneratorRequestsSplitView({
          entries,
          selectedEntry,
          testRules,
          reqTab,
          resTab,
          resContentMode,
          excludedEntryIds,
          deletedCount: deletedEntryIds.size,
          slaClasses,
          slaAssignments,
          transactions,
          entryTransactionMap,
          collapsedTransactions,
          markedEntryIds,
          markedStartEntryId,
          markedEndEntryId,
          allowedDocumentTypes,
          docTypeCounts
        }) : activeTab === 'transactions' ? renderTransactionsTreeView({
          allEntries,
          entries,
          transactions,
          entryTransactionMap,
          collapsedTransactions,
          treeSelectedEntryIds,
          treeSelectedTxIds,
          newTxNameInput,
          treeNewTxParentId
        }) : activeTab === 'script' ? renderGeneratorScriptView({
          generatedScript,
          activeEngine: scriptPreviewEngine,
          jmeterScript,
          browserScript,
          isFetchingJmeter,
          headerExportMode,
          exportCookies
        }) : renderAllowedHostsView({
          allHosts,
          filteredHosts,
          allowedHosts,
          hostSearchQuery,
          hostFilterType,
          hostSortBy,
          stats: hostStats
        })}
      </div>

      <!-- 4. MODAL FOR TEST RULES -->
      ${isRuleModalOpen ? renderRuleModal({ editingRule }) : ''}

    </div>
  `;
}

function renderSequentialEntriesWithTransactions({
  entries,
  transactions,
  entryTransactionMap,
  collapsedTransactions,
  markedEntryIds,
  excludedEntryIds,
  selectedEntry,
  slaClasses,
  slaAssignments
}) {
  const txMap = new Map(transactions.map(t => [t.id, t]));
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

  // Zähle Requests pro Transaktion
  const txEntryCounts = new Map();
  const txActiveCounts = new Map();
  entries.forEach(e => {
    const stack = getTxStack(entryTransactionMap[e.id]);
    stack.forEach(t => {
      txEntryCounts.set(t.id, (txEntryCounts.get(t.id) || 0) + 1);
      if (!excludedEntryIds.has(e.id)) {
        txActiveCounts.set(t.id, (txActiveCounts.get(t.id) || 0) + 1);
      }
    });
  });

  const output = [];
  let currentStack = [];

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    let targetStack = getTxStack(entryTransactionMap[e.id]);
    if (targetStack.length === 0 && transactions[0]) {
      targetStack = [transactions[0]];
    }

    // Ermittle gemeinsames Präfix
    let commonLen = 0;
    while (
      commonLen < currentStack.length &&
      commonLen < targetStack.length &&
      currentStack[commonLen].id === targetStack[commonLen].id
    ) {
      commonLen++;
    }

    // Beende Transaktionen, die nicht mehr aktiv sind
    currentStack.splice(commonLen);

    // Öffne neue Transaktionen in targetStack
    while (commonLen < targetStack.length) {
      const tx = targetStack[commonLen];
      const depth = targetStack.indexOf(tx);
      const isSub = depth > 0;
      const parentTx = isSub ? (txMap.get(tx.parentId) || targetStack[depth - 1]) : null;
      const isCollapsed = collapsedTransactions.has(tx.id);

      // Prüfe, ob eine übergeordnete Gruppe eingeklappt ist
      const isAncestorCollapsed = targetStack.slice(0, commonLen).some(anc => collapsedTransactions.has(anc.id));

      if (!isAncestorCollapsed) {
        const txCount = txEntryCounts.get(tx.id) || 0;
        const txActive = txActiveCounts.get(tx.id) || 0;
        const indentClass = depth === 0 
          ? 'border-[var(--border-color)] bg-[var(--bg-subtle)]' 
          : depth === 1 
            ? 'ml-6 border-l-4 border-l-purple-500 tone-accent-bg-strong tone-accent-bd shadow-sm' 
            : 'ml-12 border-l-4 border-l-pink-500 tone-accent-bg-strong tone-accent-bd shadow-sm';

        // Liste möglicher Parents für Dropdown (darf nicht sich selbst oder eigene Kinder sein)
        const possibleParents = transactions.filter(p => p.id !== tx.id && p.parentId !== tx.id);

        const safeTxId = escapeHtml(tx.id);
        output.push(`
          <div class="tx-header-bar px-3 py-1.5 my-1.5 rounded bg-[var(--bg-surface)] border ${indentClass} flex items-center justify-between select-none cursor-pointer transition shadow-xs hover-tone-accent-bd" data-tx-id="${safeTxId}">
            <div class="flex items-center space-x-2 min-w-0">
              <button class="btn btn-icon btn-xs btn-toggle-collapse-tx text-[var(--text-muted)] hover:text-[var(--text-main)] p-0.5 rounded shrink-0" data-tx-id="${safeTxId}" title="${isCollapsed ? 'Aufklappen' : 'Einklappen'}">
                <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-4 h-4 tone-neutral-fg"></i>
              </button>
              <i data-lucide="${isSub ? 'git-commit' : 'layers'}" class="w-3.5 h-3.5 ${isSub ? 'tone-accent-fg' : 'tone-primary-fg'} shrink-0"></i>
              <span class="text-xs font-bold text-[var(--text-main)] truncate font-sans" title="${escapeHtml(tx.name)}">${escapeHtml(tx.name)}</span>
              ${isSub ? `<span class="badge badge-purple text-[9px] uppercase font-mono" title="Untergeordnet in: ${escapeHtml(parentTx?.name || 'Parent')}">↳ Sub (${escapeHtml(parentTx?.name || 'Parent')})</span>` : ''}
              <span class="badge ${isCollapsed ? 'badge-slate' : 'badge-indigo'} text-[10px] shrink-0 font-mono">${txActive}/${txCount} Req.</span>
              ${isCollapsed ? `<span class="text-[10px] text-[var(--text-muted)] italic ml-1">(${txCount} Requests ausgeblendet)</span>` : ''}
            </div>
          </div>
        `);
      }

      currentStack.push(tx);
      commonLen++;
    }

    // Wenn IRGENDEINE Transaktion in targetStack eingeklappt ist, wird der Request versteckt!
    const isEntryHidden = targetStack.some(t => collapsedTransactions.has(t.id));
    if (!isEntryHidden) {
      const isSelected = selectedEntry && selectedEntry.id === e.id;
      const isExcluded = excludedEntryIds.has(e.id);
      const isMarked = markedEntryIds.has(e.id);
      const reqDepth = targetStack.length - 1;
      const reqIndentClass = reqDepth === 0 
        ? '' 
        : reqDepth === 1 
          ? 'ml-6 border-l-2 tone-accent-bd' 
          : 'ml-12 border-l-2 tone-accent-bd';

      const methodBadge = e.method === 'GET' ? 'badge-emerald' : 'badge-amber';
      const statusBadge = (e.status >= 200 && e.status < 300) ? 'badge-emerald' : 'badge-slate';
      const noteText = (e.note || e.comment || '').trim();
      const curTx = targetStack[targetStack.length - 1];

      const safeEntryId = escapeHtml(e.id);
      output.push(`
        <div class="gen-req-row px-2.5 py-1.5 flex items-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer transition select-text rounded border border-transparent ${reqIndentClass} ${isSelected ? 'bg-[var(--bg-hover)]' : ''} ${isMarked ? 'tone-primary-bg-strong border-l-2 tone-primary-bd font-semibold' : ''} ${isExcluded ? 'opacity-40 line-through bg-[var(--bg-subtle)]/40' : ''}" data-entry-id="${safeEntryId}">
          <div class="w-7 shrink-0 flex items-center justify-center" onclick="event.stopPropagation()">
            <input type="checkbox" class="gen-entry-chk rounded text-[var(--color-primary)] focus:ring-0 cursor-pointer" data-entry-id="${safeEntryId}" ${isExcluded ? '' : 'checked'} title="${isExcluded ? 'Request einschließen' : 'Request abwählen'}">
          </div>
          <!-- SEQUENZIELLES MARKIER-BADGE -->
          <div class="w-10 shrink-0 flex items-center justify-center" onclick="event.stopPropagation()">
            <button class="btn-mark-req badge ${isMarked ? 'badge-indigo ring-2 tone-primary-ring font-bold' : 'badge-slate hover-tone-primary-bd'} font-mono text-[10px] cursor-pointer px-1 py-0.5" data-entry-id="${safeEntryId}" title="Klicken für sequenzielle Bereichsauswahl (#${safeEntryId})">#${safeEntryId}</button>
          </div>
          <div class="w-12 shrink-0"><span class="badge ${methodBadge} w-11 justify-center text-[10px]">${escapeHtml(e.method)}</span></div>
          <div class="w-12 shrink-0"><span class="badge ${statusBadge} text-[10px]">${escapeHtml(e.status || '-')}</span></div>
          <div class="w-14 shrink-0 text-[var(--text-muted)] text-[10px] truncate">${escapeHtml(e.category || 'fetch')}</div>
          <div class="w-24 min-w-0 flex-1 text-[var(--text-main)] font-medium truncate" title="${escapeHtml(e.domain || '')}">${escapeHtml(e.domain || '')}</div>
          <div class="w-28 min-w-0 flex-1 text-[var(--text-muted)] truncate flex items-center gap-1" title="${escapeHtml(e.path || '/')}">
            <span class="truncate">${escapeHtml(e.path || '/')}</span>
            ${noteText ? `<span class="badge badge-amber text-[9px] shrink-0 px-1 py-0.5" title="${escapeHtml(noteText)}">💬</span>` : ''}
          </div>
          <!-- TRANSAKTION-DROPDOWN -->
          <div class="w-28 shrink-0 flex items-center justify-center" onclick="event.stopPropagation()">
            <select class="gen-entry-tx-select bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] text-[10px] rounded px-1.5 py-0.5 focus:outline-none focus-tone-accent-bd font-sans cursor-pointer max-w-[110px] truncate" data-entry-id="${safeEntryId}" title="Transaktionsgruppe für diesen Request ändern">
              ${transactions.map(t => {
                const isSelected = curTx && curTx.id === t.id;
                return `<option value="${escapeHtml(t.id)}" ${isSelected ? 'selected' : ''}>${t.parentId ? '↳ ' : ''}${escapeHtml(t.name)}</option>`;
              }).join('')}
            </select>
          </div>
          <!-- SLA-DROPDOWN -->
          <div class="w-24 shrink-0 flex items-center justify-center" onclick="event.stopPropagation()">
            <select class="gen-entry-sla-select bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] text-[10px] rounded px-1.5 py-0.5 focus:outline-none focus-tone-warning-bd font-sans cursor-pointer max-w-[95px] truncate" data-entry-id="${safeEntryId}" title="SLA-Klasse zuweisen">
              <option value="">– SLA –</option>
              ${slaClasses.map(s => {
                const isAssigned = (slaAssignments[e.id] || '') === s.name;
                const shortName = s.name.split(' ')[0];
                const p95Str = s.metrics?.p95_ms ? ` (${escapeHtml(s.metrics.p95_ms)}ms)` : '';
                return `<option value="${escapeHtml(s.name)}" ${isAssigned ? 'selected' : ''}>${escapeHtml(shortName)}${p95Str}</option>`;
              }).join('')}
            </select>
          </div>
          <!-- LÖSCHEN-BUTTON -->
          <div class="w-8 shrink-0 flex items-center justify-center" onclick="event.stopPropagation()">
            <button class="btn btn-icon btn-sm btn-delete-gen-entry text-[var(--text-muted)] hover-tone-danger-fg hover-tone-danger-bg p-1 rounded" data-entry-id="${safeEntryId}" title="Request löschen">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
      `);
    }
  }

  // Leere Transaktionen (ohne Requests) am Ende anzeigen
  const emptyTransactions = transactions.filter(t => (txEntryCounts.get(t.id) || 0) === 0);
  if (emptyTransactions.length > 0) {
    emptyTransactions.forEach(etx => {
      output.push(`
        <div class="tx-header-bar px-3 py-1.5 my-2 rounded bg-[var(--bg-subtle)] border border-dashed border-[var(--border-color)] flex items-center justify-between select-none opacity-80" data-tx-id="${escapeHtml(etx.id)}">
          <div class="flex items-center space-x-2">
            <i data-lucide="layers" class="w-3.5 h-3.5 tone-neutral-fg"></i>
            <span class="text-xs font-bold text-[var(--text-main)] font-sans">${escapeHtml(etx.name)}</span>
            <span class="badge badge-slate text-[10px] font-mono">0 Requests (leer)</span>
          </div>
        </div>
      `);
    });
  }

  return output.join('');
}

function renderGeneratorRequestsSplitView({
  entries,
  selectedEntry,
  testRules,
  reqTab,
  resTab,
  resContentMode,
  excludedEntryIds = new Set(),
  deletedCount = 0,
  slaClasses = [],
  slaAssignments = {},
  transactions = [],
  entryTransactionMap = {},
  collapsedTransactions = new Set(),
  markedEntryIds = new Set(),
  markedStartEntryId = null,
  markedEndEntryId = null,
  allowedDocumentTypes = new Set(),
  docTypeCounts = {}
}) {
  const allSelected = entries.length > 0 && entries.every(e => !excludedEntryIds.has(e.id));

  return `
    <div class="flex-1 flex w-full min-h-0 overflow-hidden">
      <!-- LINKE SPALTE: REQUESTS TABELLE + TEST RULES PANEL (58%) -->
      <div class="w-[58%] min-w-0 border-r border-[var(--border-color)] flex flex-col overflow-hidden bg-[var(--bg-app)]">
        
        <!-- OBERER TEIL: REQUESTS TABELLE NACH TRANSAKTIONEN -->
        <div class="flex-1 flex flex-col overflow-hidden border-b border-[var(--border-color)]">
          ${deletedCount > 0 ? `
            <div class="px-4 py-1.5 tone-warning-bg border-b tone-warning-bd tone-warning-fg text-[11px] flex items-center justify-between shrink-0">
              <span class="flex items-center gap-1.5">
                <i data-lucide="info" class="w-3.5 h-3.5 tone-warning-fg"></i>
                <strong>${deletedCount} Request${deletedCount > 1 ? 's' : ''} gelöscht</strong> (werden nicht im Skript generiert)
              </span>
              <button id="btn-restore-deleted-gen-entries" class="tone-warning-fg hover-tone-warning-fg hover:underline font-semibold cursor-pointer">Wiederherstellen</button>
            </div>
          ` : ''}

          <!-- TOOLBAR FÜR DOKUMENTTYPEN (STYLESHEET / IMAGE / FONT / API / DOCUMENT ...) -->
          <div class="px-3 py-2 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0 select-none gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mr-0.5">Typen:</span>
              ${[
                { id: 'document', label: 'HTML', icon: 'file-text' },
                { id: 'api', label: 'API / XHR', icon: 'zap' },
                { id: 'script', label: 'JS', icon: 'code' },
                { id: 'stylesheet', label: 'CSS', icon: 'palette' },
                { id: 'image', label: 'Bilder', icon: 'image' },
                { id: 'font', label: 'Fonts', icon: 'type' },
                { id: 'other', label: 'Sonstige', icon: 'box' }
              ].map(t => {
                const isAllowed = allowedDocumentTypes.has(t.id);
                const count = docTypeCounts[t.id] || 0;
                return `
                  <button class="btn-toggle-doc-type badge ${isAllowed ? 'badge-indigo font-bold' : 'badge-slate opacity-60 line-through'} text-[10px] cursor-pointer px-2 py-0.5 transition" data-doc-type="${t.id}" title="${isAllowed ? `${t.label} abwählen` : `${t.label} aktivieren`}">
                    ${isAllowed ? '✓ ' : ''}${t.label} (${count})
                  </button>
                `;
              }).join('')}
            </div>

            <div class="flex items-center gap-2 text-[10px] text-[var(--text-muted)] shrink-0">
              <button id="btn-doc-type-all" class="tone-primary-fg hover:underline cursor-pointer">Alle</button>
              <span>•</span>
              <button id="btn-doc-type-api-doc-only" class="tone-success-fg hover:underline cursor-pointer font-medium" title="Nur Dokumente & APIs aktivieren (Standard-Lasttest)">Nur HTML & API</button>
              <span>•</span>
              <button id="btn-doc-type-none" class="tone-danger-fg hover:underline cursor-pointer">Keine</button>
            </div>
          </div>

          <!-- TOOLBAR FÜR TRANSAKTIONEN -->
          <div class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0 select-none">
            <div class="flex items-center space-x-2 text-xs">
              <span class="font-bold text-[var(--text-main)]">Transaktionen (${transactions.length})</span>
              <span class="text-[var(--text-muted)] text-[11px]">• ${entries.length} Requests</span>
            </div>
            <div class="flex items-center space-x-1.5">
              <button id="btn-collapse-all-tx" class="btn btn-secondary btn-xs flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-main)] font-sans px-2 py-0.5" title="Alle Transaktionen einklappen">
                <i data-lucide="chevrons-up-down" class="w-3 h-3"></i>
                <span>Alle einklappen</span>
              </button>
              <button id="btn-expand-all-tx" class="btn btn-secondary btn-xs flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-main)] font-sans px-2 py-0.5" title="Alle Transaktionen ausklappen">
                <i data-lucide="maximize-2" class="w-3 h-3"></i>
                <span>Alle ausklappen</span>
              </button>
              <button id="btn-add-transaction" class="btn btn-secondary btn-xs flex items-center gap-1.5 tone-primary-fg hover-tone-primary-fg font-semibold cursor-pointer hover-tone-primary-bg px-2 py-0.5" title="Neue Transaktionsgruppe erstellen">
                <i data-lucide="plus" class="w-3 h-3"></i>
                <span>+ Transaktion</span>
              </button>
            </div>
          </div>

          <!-- MARKIERTE REQUESTS AKTIONENLEISTE (SEQUENZIELLER BEREICH / MULTI-AUSWAHL) -->
          ${markedEntryIds.size > 0 ? `
            <div class="px-3.5 py-1.5 tone-primary-bg-strong border-b tone-primary-bd flex items-center justify-between shrink-0 text-xs">
              <div class="flex items-center gap-2">
                <i data-lucide="check-square" class="w-3.5 h-3.5 tone-primary-fg"></i>
                <span class="font-bold tone-primary-fg">${markedEntryIds.size} Requests markiert</span>
              </div>
              <div class="flex items-center space-x-2">
                <button id="btn-create-tx-from-marked" class="btn btn-primary btn-xs flex items-center gap-1 shadow font-sans" title="Neue eigenständige Transaktion aus markierten Requests erstellen">
                  <i data-lucide="folder-plus" class="w-3 h-3"></i>
                  <span>+ Neue Transaktion</span>
                </button>
                <button id="btn-create-sub-tx-from-marked" class="btn btn-secondary btn-xs flex items-center gap-1 tone-primary-fg hover:text-white font-sans" title="Verschachtelte Sub-Transaktion (untergeordnete Gruppe) erstellen">
                  <i data-lucide="git-branch" class="w-3 h-3"></i>
                  <span>+ Sub-Transaktion</span>
                </button>
                <select id="select-move-marked-to-tx" class="bg-[var(--field-bg)] border tone-primary-bd text-[var(--field-fg)] text-[10px] rounded px-2 py-0.5 focus:outline-none focus-tone-primary-bd font-sans cursor-pointer max-w-[150px] truncate" title="Markierte Requests in bestehende Transaktion verschieben">
                  <option value="">– In Transaktion... –</option>
                  ${transactions.map(t => `<option value="${escapeHtml(t.id)}">${t.parentId ? '  ↳ ' : ''}${escapeHtml(t.name)}</option>`).join('')}
                </select>
                <button id="btn-clear-marked" class="btn btn-secondary btn-xs text-[var(--text-muted)] hover:text-white" title="Markierung aufheben">
                  Auswahl aufheben
                </button>
              </div>
            </div>
          ` : ''}

          <!-- SPALTEN-HEADER -->
          <div class="h-8 px-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center gap-2 text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase select-none shrink-0">
            <div class="w-7 shrink-0 flex items-center justify-center">
              <input type="checkbox" id="chk-toggle-all-gen-entries" class="rounded text-[var(--color-primary)] focus:ring-0 cursor-pointer" ${allSelected ? 'checked' : ''} title="Alle Requests an-/abwählen">
            </div>
            <div class="w-10 shrink-0 text-center" title="Sequenz-Nummer">#SEQ</div>
            <div class="w-12 shrink-0">METHOD</div>
            <div class="w-12 shrink-0">STATUS</div>
            <div class="w-14 shrink-0">TYPE</div>
            <div class="w-24 min-w-0 flex-1 truncate">HOST</div>
            <div class="w-28 min-w-0 flex-1 truncate">PATH</div>
            <div class="w-28 shrink-0 text-center">TRANSAKTION</div>
            <div class="w-24 shrink-0 text-center">SLA</div>
            <div class="w-8 shrink-0 text-center">AKTION</div>
          </div>

          <!-- TRANSAKTIONEN LISTE MIT REQUESTS (SEQUENZIELL IM ABLAUF) -->
          <div class="flex-1 overflow-y-auto p-2 space-y-1 font-mono text-[11px]" data-scroll-key="gen-requests-scroll">
            ${entries.length === 0 ? `
              <div class="h-32 flex items-center justify-center text-xs text-[var(--text-muted)]">
                Keine Requests vorhanden.
              </div>
            ` : renderSequentialEntriesWithTransactions({
              entries,
              transactions,
              entryTransactionMap,
              collapsedTransactions,
              markedEntryIds,
              excludedEntryIds,
              selectedEntry,
              slaClasses,
              slaAssignments
            })}
          </div>
        </div>

        <!-- UNTERER TEIL: TEST RULES PANEL -->
        <div class="h-64 flex flex-col overflow-hidden bg-[var(--bg-surface)]">
          <div class="px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
            <div class="flex items-center space-x-2">
              <span class="text-xs font-bold text-[var(--text-main)]">Test rules (${testRules.length})</span>
            </div>

            <div class="flex items-center space-x-2">
              <button id="btn-add-test-rule" class="btn btn-secondary btn-sm flex items-center gap-1">
                <i data-lucide="plus" class="w-3 h-3"></i>
                <span>Add rule</span>
              </button>

              <button id="btn-autocorrelate-rules" class="btn btn-secondary btn-sm flex items-center gap-1 font-semibold tone-primary-fg">
                <i data-lucide="wand-2" class="w-3 h-3"></i>
                <span>Autocorrelate</span>
              </button>
            </div>
          </div>

          <!-- REGELN LISTE -->
          <div class="flex-1 overflow-y-auto p-3 space-y-2 bg-[var(--bg-app)]" data-scroll-key="gen-rules-scroll">
            ${testRules.length === 0 ? `
              <div class="h-full flex flex-col items-center justify-center text-center p-4">
                <div class="w-12 h-12 rounded-xl tone-warning-bg border tone-warning-bd tone-warning-fg flex items-center justify-center mb-2">
                  <i data-lucide="sparkles" class="w-6 h-6"></i>
                </div>
                <div class="text-xs font-semibold text-[var(--text-main)]">Configure your test logic by adding a new rule</div>
                <div class="text-[11px] text-[var(--text-muted)] mt-1 max-w-xs">Automatische Tokens, Status-Validierungen oder SLA-Kriterien festlegen.</div>
                <div class="flex items-center gap-2 mt-3">
                  <button id="btn-autocorrelate-rules-empty" class="btn btn-primary btn-sm">Autocorrelate</button>
                  <button id="btn-add-test-rule-empty" class="btn btn-secondary btn-sm">Add rule manually</button>
                </div>
              </div>
            ` : testRules.map((rule, idx) => `
              <div class="panel p-2.5 flex items-center justify-between text-xs hover:border-[var(--color-primary)] transition group">
                <div class="flex items-center space-x-2.5 min-w-0">
                  <span class="text-[var(--text-muted)] cursor-grab">⋮⋮</span>
                  <span class="badge ${getRuleBadgeClass(rule.type)} text-[10px] font-bold uppercase">${escapeHtml(rule.type)}</span>
                  <span class="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] text-[10px] font-mono">${escapeHtml(rule.scope || 'All requests')}</span>
                  <span class="text-[var(--text-main)] font-medium truncate">${escapeHtml(rule.description || rule.name)}</span>
                </div>

                <div class="flex items-center space-x-2 shrink-0">
                  <!-- TOGGLE AKTIV -->
                  <input type="checkbox" class="rule-active-chk rounded text-[var(--color-primary)] focus:ring-0 cursor-pointer" data-rule-index="${idx}" ${rule.active !== false ? 'checked' : ''}>
                  <!-- DELETE -->
                  <button class="btn btn-icon btn-sm btn-delete-rule text-[var(--text-muted)] hover-tone-danger-fg" data-rule-index="${idx}" title="Regel löschen">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- RECHTE SPALTE: SPLIT INSPEKTOR (REQUEST & RESPONSE, 50%) -->
      <div class="w-1/2 min-w-0 flex flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-main)]">
        ${selectedEntry ? renderSplitInspectorDetailGen({
          entry: selectedEntry,
          reqTab,
          resTab,
          resContentMode
        }) : `
          <div class="h-full flex items-center justify-center p-8 text-center text-[var(--text-muted)] text-xs">
            Wähle einen Request links aus.
          </div>
        `}
      </div>
    </div>
  `;
}

function renderTransactionsTreeView({
  allEntries = [],
  entries = [],
  transactions = [],
  entryTransactionMap = {},
  collapsedTransactions = new Set(),
  treeSelectedEntryIds = new Set(),
  treeSelectedTxIds = new Set(),
  newTxNameInput = '',
  treeNewTxParentId = ''
}) {
  const selectedCount = treeSelectedEntryIds.size + treeSelectedTxIds.size;

  // 1. Map entries by transaction ID
  const txEntryMap = new Map();
  const unassignedEntries = [];
  const validTxIds = new Set(transactions.map(t => t.id));

  entries.forEach(e => {
    const txId = entryTransactionMap[e.id];
    if (txId && validTxIds.has(txId)) {
      if (!txEntryMap.has(txId)) txEntryMap.set(txId, []);
      txEntryMap.get(txId).push(e);
    } else {
      unassignedEntries.push(e);
    }
  });

  // 2. Build Hierarchy of transactions (Roots & Children)
  const rootTxs = transactions.filter(t => !t.parentId || !validTxIds.has(t.parentId));
  const childTxMap = new Map();
  transactions.forEach(t => {
    if (t.parentId && validTxIds.has(t.parentId)) {
      if (!childTxMap.has(t.parentId)) childTxMap.set(t.parentId, []);
      childTxMap.get(t.parentId).push(t);
    }
  });

  // 3. Helper: Descendants berechnen für zyklusfreie Parent-Optionen
  function getDescendantIds(targetTxId) {
    const desc = new Set([targetTxId]);
    let added = true;
    while (added) {
      added = false;
      transactions.forEach(t => {
        if (t.parentId && desc.has(t.parentId) && !desc.has(t.id)) {
          desc.add(t.id);
          added = true;
        }
      });
    }
    return desc;
  }

  // Auto-Select Parent für die Erstellungsleiste oben:
  // Wenn genau eine Transaktion selektiert ist, schlage sie als Parent vor
  let effectiveNewTxParentId = treeNewTxParentId;
  if (!effectiveNewTxParentId && treeSelectedTxIds.size === 1) {
    effectiveNewTxParentId = Array.from(treeSelectedTxIds)[0];
  }

  function renderTxBranch(tx, depth = 0, parentTx = null) {
    const isCollapsed = collapsedTransactions.has(tx.id);
    const isSelected = treeSelectedTxIds.has(tx.id);
    const childEntries = txEntryMap.get(tx.id) || [];
    const subTxs = childTxMap.get(tx.id) || [];
    const isSub = depth > 0;

    // Geschwister ermitteln für Einrücken / Ausrücken
    const siblings = transactions.filter(t => (t.parentId || null) === (tx.parentId || null));
    const myIdx = siblings.findIndex(t => t.id === tx.id);
    const canIndent = myIdx > 0;
    const canOutdent = isSub;

    // Gültige Parents für Dropdown (ohne sich selbst und ohne Nachkommen)
    const descendants = getDescendantIds(tx.id);
    const validParentOptions = transactions.filter(t => !descendants.has(t.id));
    const safeTxId = escapeHtml(tx.id);

    return `
      <div class="tree-node relative ${depth > 0 ? 'mt-2.5' : 'mb-3'}" data-tx-id="${safeTxId}">
        ${depth > 0 ? `
          <!-- Tree Branch Connector Linie -->
          <div class="absolute -left-3.5 top-4 w-3.5 h-2.5 border-b-2 tone-accent-bd rounded-bl-sm pointer-events-none"></div>
        ` : ''}

        <div class="tree-tx-block rounded-xl border ${depth === 0 ? 'border-[var(--border-color)] bg-[var(--bg-surface)]' : 'tone-accent-bd tone-accent-bg-strong'} overflow-hidden shadow-xs transition" data-tx-id="${safeTxId}">
          <!-- Header -->
          <div class="tree-tx-header px-3.5 py-2.5 ${depth === 0 ? 'bg-[var(--bg-subtle)]' : 'tone-accent-bg-strong'} border-b border-[var(--border-color)] flex items-center justify-between gap-2 select-none cursor-pointer" data-tx-id="${safeTxId}">
            <div class="flex items-center space-x-2.5 min-w-0 flex-1">
              <input type="checkbox" class="tree-tx-chk rounded tone-accent-fg focus:ring-0 cursor-pointer w-4 h-4 shrink-0" data-tx-id="${safeTxId}" ${isSelected ? 'checked' : ''} title="Transaktion für Aktionen auswählen">
              
              <button class="btn-toggle-tree-tx text-[var(--text-muted)] hover:text-[var(--text-main)] p-0.5 rounded cursor-pointer shrink-0" data-tx-id="${safeTxId}" title="${isCollapsed ? 'Aufklappen' : 'Einklappen'}">
                <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-4 h-4"></i>
              </button>

              <i data-lucide="${isSub ? 'git-branch' : 'layers'}" class="w-4 h-4 ${isSub ? 'tone-accent-fg' : 'tone-primary-fg'} shrink-0"></i>

              <span class="font-bold text-xs text-[var(--text-main)] truncate font-sans">${escapeHtml(tx.name)}</span>
              
              ${isSub ? `
                <span class="badge badge-purple text-[10px] font-mono flex items-center gap-1 shrink-0">
                  <span>↳ Sub-Gruppe</span>
                  <span class="tone-accent-fg font-sans font-normal truncate max-w-[130px]" title="Kind von '${escapeHtml(parentTx?.name || '')}'">in '${escapeHtml(parentTx?.name || '')}'</span>
                </span>
              ` : `
                <span class="badge badge-slate text-[10px] font-mono shrink-0">Hauptgruppe</span>
              `}

              <span class="badge ${childEntries.length > 0 ? 'badge-indigo' : 'badge-slate'} text-[10px] font-mono shrink-0">${childEntries.length} Requests</span>
              ${subTxs.length > 0 ? `<span class="badge badge-purple text-[10px] font-mono shrink-0">${subTxs.length} Sub-Gruppen</span>` : ''}
            </div>

            <!-- Actions / Hierarchy Controls -->
            <div class="flex items-center space-x-1 shrink-0" onclick="event.stopPropagation()">
              
              <!-- Einrücken (unter vorherige Gruppe schachteln) -->
              ${canIndent ? `
                <button class="btn btn-secondary btn-xs btn-tree-indent tone-primary-fg hover-tone-primary-fg flex items-center gap-1 text-[11px] px-2 py-1 font-sans" data-tx-id="${safeTxId}" title="Unter die darüber liegende Gruppe schachteln (Einrücken)">
                  <i data-lucide="corner-down-right" class="w-3.5 h-3.5"></i>
                  <span class="hidden sm:inline">Einrücken</span>
                </button>
              ` : ''}

              <!-- Ausrücken (eine Ebene nach oben) -->
              ${canOutdent ? `
                <button class="btn btn-secondary btn-xs btn-tree-outdent tone-warning-fg hover-tone-warning-fg flex items-center gap-1 text-[11px] px-2 py-1 font-sans" data-tx-id="${safeTxId}" title="Eine Hierarchie-Stufe nach oben rücken (Ausrücken)">
                  <i data-lucide="corner-up-left" class="w-3.5 h-3.5"></i>
                  <span class="hidden sm:inline">Ausrücken</span>
                </button>
              ` : ''}

              <!-- Parent-Dropdown -->
              <select class="select-tx-parent bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] text-[11px] rounded px-1.5 py-1 max-w-[120px] truncate focus:outline-none focus-tone-accent-bd cursor-pointer" data-tx-id="${safeTxId}" title="Übergeordnete Gruppe direkt ändern">
                <option value="">↳ Ebene: Root</option>
                ${validParentOptions.map(p => `
                  <option value="${escapeHtml(p.id)}" ${tx.parentId === p.id ? 'selected' : ''}>
                    ↳ in "${escapeHtml(p.name)}"
                  </option>
                `).join('')}
              </select>

              <!-- + Sub -->
              <button class="btn btn-secondary btn-xs btn-tree-add-sub-tx flex items-center gap-1 text-[11px] tone-accent-fg hover-tone-accent-fg font-semibold px-2 py-1" data-tx-id="${safeTxId}" title="Neue Sub-Transaktion in '${escapeHtml(tx.name)}' erstellen">
                <i data-lucide="folder-plus" class="w-3 h-3"></i>
                <span>+ Sub</span>
              </button>

              <!-- Rename -->
              <button class="btn btn-icon btn-xs btn-tree-rename-tx text-[var(--text-muted)] hover:text-white p-1 rounded" data-tx-id="${safeTxId}" data-tx-name="${escapeHtml(tx.name)}" title="Transaktion umbenennen">
                <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
              </button>

              <!-- Move Up / Down -->
              <button class="btn btn-icon btn-xs btn-tree-move-up text-[var(--text-muted)] hover:text-white p-1 rounded" data-tx-id="${safeTxId}" title="Nach oben verschieben">
                <i data-lucide="arrow-up" class="w-3.5 h-3.5"></i>
              </button>
              <button class="btn btn-icon btn-xs btn-tree-move-down text-[var(--text-muted)] hover:text-white p-1 rounded" data-tx-id="${safeTxId}" title="Nach unten verschieben">
                <i data-lucide="arrow-down" class="w-3.5 h-3.5"></i>
              </button>

              <!-- Delete -->
              <button class="btn btn-icon btn-xs btn-tree-delete-tx text-[var(--text-muted)] hover-tone-danger-fg p-1 rounded" data-tx-id="${safeTxId}" title="Transaktion löschen">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>

          <!-- Body / Children (Sub-Transaktionen & Requests) -->
          ${!isCollapsed ? `
            <div class="p-3 bg-[var(--bg-app)] space-y-2">
              
              <!-- Verschachtelte Sub-Transaktionen (mit eigener Führungslinie) -->
              ${subTxs.length > 0 ? `
                <div class="tree-subtx-container relative pl-4 border-l-2 tone-accent-bd ml-3.5 space-y-2">
                  <div class="text-[10px] font-bold tone-accent-fg uppercase font-mono tracking-wider pt-0.5">
                    Sub-Transaktionen (${subTxs.length})
                  </div>
                  ${subTxs.map(sub => renderTxBranch(sub, depth + 1, tx)).join('')}
                </div>
              ` : ''}

              <!-- Requests in dieser Transaktion (mit eigener Führungslinie) -->
              <div class="tree-req-container relative pl-4 border-l-2 tone-primary-bd ml-3.5 space-y-1">
                ${childEntries.length === 0 ? `
                  <div class="p-3 text-center text-[11px] text-[var(--text-muted)] italic border border-dashed border-[var(--border-color)] rounded">
                    Keine direkten Requests in dieser Gruppe. Markiere Requests per Checkbox, um sie hierher zu verschieben.
                  </div>
                ` : childEntries.map(e => {
                  const isReqSelected = treeSelectedEntryIds.has(e.id);
                  const methodBadge = e.method === 'GET' ? 'badge-emerald' : 'badge-amber';
                  const statusBadge = (e.status >= 200 && e.status < 300) ? 'badge-emerald' : 'badge-slate';

                  const safeEntryId = escapeHtml(e.id);
                  return `
                    <div class="tree-req-row relative px-3 py-1.5 rounded flex items-center justify-between gap-2.5 transition text-xs font-mono select-none cursor-pointer ${isReqSelected ? 'tone-accent-bg-strong border tone-accent-bd shadow-xs' : 'bg-[var(--bg-surface)] border border-[var(--border-color)]/50 hover:bg-[var(--bg-hover)]'}" data-entry-id="${safeEntryId}">
                      <!-- Elbow Connector -->
                      <div class="absolute -left-4 top-3.5 w-3.5 h-px tone-primary-bg-strong pointer-events-none"></div>

                      <div class="flex items-center space-x-2.5 min-w-0 flex-1">
                        <input type="checkbox" class="tree-req-chk rounded tone-accent-fg focus:ring-0 cursor-pointer w-4 h-4 shrink-0" data-entry-id="${safeEntryId}" ${isReqSelected ? 'checked' : ''} title="Diesen Request für Aktionen auswählen">
                        <span class="badge ${isReqSelected ? 'badge-indigo ring-1 tone-primary-ring font-bold' : 'badge-slate'} text-[10px] font-mono shrink-0">#${safeEntryId}</span>
                        <span class="badge ${methodBadge} text-[10px] w-11 justify-center shrink-0">${escapeHtml(e.method)}</span>
                        <span class="badge ${statusBadge} text-[10px] shrink-0">${escapeHtml(e.status || '-')}</span>
                        <span class="badge badge-slate text-[9px] uppercase font-mono shrink-0">${escapeHtml(e.category || 'fetch')}</span>
                        <span class="text-[var(--text-main)] font-semibold truncate max-w-[150px] font-sans shrink-0" title="${escapeHtml(e.domain || '')}">${escapeHtml(e.domain || '')}</span>
                        <span class="text-[var(--text-muted)] truncate flex-1 font-mono text-[11px]" title="${escapeHtml(e.path || '/')}">${escapeHtml(e.path || '/')}</span>
                      </div>

                      <div class="flex items-center space-x-1 shrink-0" onclick="event.stopPropagation()">
                        <button class="btn btn-icon btn-xs btn-tree-remove-req text-[var(--text-muted)] hover-tone-danger-fg p-1 rounded" data-entry-id="${safeEntryId}" title="Aus dieser Transaktion entfernen">
                          <i data-lucide="x" class="w-3.5 h-3.5"></i>
                        </button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>

            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  return `
    <div class="flex-1 overflow-y-auto p-5 font-sans bg-[var(--bg-app)]" data-scroll-key="gen-tx-tree-scroll">
      <div class="max-w-4xl mx-auto space-y-4">
        
        <!-- 1. HEADER -->
        <div class="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
          <div>
            <div class="flex items-center gap-2">
              <span class="text-sm font-bold text-[var(--text-main)]">Transaktions-Editor (Hierarchischer Tree)</span>
              <span class="badge badge-purple font-mono text-[11px] px-2 py-0.5">${transactions.length} Transaktions-Knoten</span>
            </div>
            <div class="text-xs text-[var(--text-muted)] mt-0.5">
              Hierarchische Gliederung der Requests in Transaktionen und Sub-Transaktionen. Nutze <strong>Einrücken</strong> oder das Dropdown, um Gruppen untereinander zu verschachteln.
            </div>
          </div>
          <div class="flex items-center space-x-2">
            <button id="btn-tree-collapse-all" class="btn btn-secondary btn-xs">Alle einklappen</button>
            <button id="btn-tree-expand-all" class="btn btn-secondary btn-xs">Alle ausklappen</button>
          </div>
        </div>

        <!-- 2. STICKY AKTIONEN-LEISTE FÜR AUSWAHL & NEUE TRANSAKTION -->
        <div class="p-3.5 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-sm sticky top-0 z-10">
          <div class="flex items-center gap-3 flex-1 flex-wrap">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold text-[var(--text-main)]">
                ${selectedCount > 0 
                  ? `<span class="badge badge-indigo font-mono text-[11px]">${treeSelectedEntryIds.size} Req. + ${treeSelectedTxIds.size} Gruppen gewählt</span>` 
                  : '<span class="text-[var(--text-muted)] text-xs">Keine Elemente gewählt</span>'}
              </span>
              ${selectedCount > 0 ? `
                <button id="btn-tree-clear-selection" class="text-[11px] tone-accent-fg hover:underline cursor-pointer">Auswahl aufheben</button>
              ` : ''}
            </div>

            <!-- Eingabe neuer Name & Ziel-Ebene (Parent) -->
            <div class="flex items-center gap-2 flex-1 min-w-[280px]">
              <input 
                type="text" 
                id="input-new-tree-tx-name" 
                value="${escapeHtml(newTxNameInput)}" 
                placeholder="Name für neue Transaktion (z. B. 02_Login)..." 
                class="flex-1 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] text-xs rounded-md px-3 py-1.5 focus:outline-none focus-tone-accent-bd font-sans"
              >
              
              <!-- Ziel-Parent Selector -->
              <select id="select-tree-new-tx-parent" class="bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] text-xs rounded-md px-2.5 py-1.5 focus:outline-none focus-tone-accent-bd cursor-pointer max-w-[200px] truncate" title="Wo soll die neue Gruppe angelegt werden?">
                <option value="">Ebene: Hauptgruppe (Root)</option>
                ${transactions.map(t => `
                  <option value="${escapeHtml(t.id)}" ${effectiveNewTxParentId === t.id ? 'selected' : ''}>
                    ${t.parentId ? '↳ ' : ''}Unter "${escapeHtml(t.name)}"
                  </option>
                `).join('')}
              </select>

              <button id="btn-create-tx-from-tree-selection" class="btn btn-primary btn-sm tone-accent-solid hover-tone-accent-solid text-white font-semibold flex items-center gap-1.5 shrink-0 shadow-sm" title="Erstellt eine neue Gruppe an der gewählten Position und schiebt markierte Requests/Gruppen ein">
                <i data-lucide="folder-plus" class="w-3.5 h-3.5"></i>
                <span>+ Als Gruppe einfügen</span>
              </button>
            </div>
          </div>

          <!-- Dropdown: In bestehende Gruppe verschieben -->
          ${treeSelectedEntryIds.size > 0 ? `
            <div class="flex items-center gap-2 shrink-0 border-l border-[var(--border-color)] pl-3">
              <span class="text-[11px] text-[var(--text-muted)]">In Gruppe verschieben:</span>
              <select id="select-tree-move-to-tx" class="bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] text-xs rounded-md px-2 py-1 focus:outline-none focus-tone-accent-bd cursor-pointer max-w-[160px] truncate">
                <option value="">– Ziel wählen –</option>
                ${transactions.map(t => `<option value="${escapeHtml(t.id)}">${t.parentId ? '  ↳ ' : ''}${escapeHtml(t.name)}</option>`).join('')}
              </select>
            </div>
          ` : ''}
        </div>

        <!-- 3. TREE VIEW DER TRANSAKTIONEN -->
        <div class="space-y-3">
          ${rootTxs.map(rtx => renderTxBranch(rtx, 0, null)).join('')}

          <!-- Unassigned Requests (falls vorhanden) -->
          ${unassignedEntries.length > 0 ? `
            <div class="tree-tx-block rounded-xl border border-dashed tone-warning-bd tone-warning-bg-strong overflow-hidden mb-3">
              <div class="px-3.5 py-2 tone-warning-bg border-b tone-warning-bd flex items-center justify-between text-xs">
                <div class="flex items-center space-x-2">
                  <i data-lucide="help-circle" class="w-4 h-4 tone-warning-fg"></i>
                  <span class="font-bold tone-warning-fg font-sans">Nicht zugewiesene Requests</span>
                  <span class="badge badge-amber text-[10px] font-mono">${unassignedEntries.length} Requests</span>
                  <span class="text-[11px] text-[var(--text-muted)] italic hidden sm:inline">– Markiere sie per Checkbox, um sie einer Transaktion zuzuweisen</span>
                </div>
              </div>

              <div class="p-2.5 space-y-1">
                ${unassignedEntries.map(e => {
                  const isReqSelected = treeSelectedEntryIds.has(e.id);
                  const methodBadge = e.method === 'GET' ? 'badge-emerald' : 'badge-amber';
                  const statusBadge = (e.status >= 200 && e.status < 300) ? 'badge-emerald' : 'badge-slate';

                  const safeEntryId = escapeHtml(e.id);
                  return `
                    <div class="tree-req-row px-3 py-1.5 rounded flex items-center justify-between gap-2.5 transition text-xs font-mono select-none cursor-pointer ${isReqSelected ? 'tone-accent-bg-strong border tone-accent-bd' : 'bg-[var(--bg-surface)] border border-[var(--border-color)]/50 hover:bg-[var(--bg-hover)]'}" data-entry-id="${safeEntryId}">
                      <div class="flex items-center space-x-2.5 min-w-0 flex-1">
                        <input type="checkbox" class="tree-req-chk rounded tone-accent-fg focus:ring-0 cursor-pointer w-4 h-4 shrink-0" data-entry-id="${safeEntryId}" ${isReqSelected ? 'checked' : ''}>
                        <span class="badge ${isReqSelected ? 'badge-indigo ring-1 tone-primary-ring font-bold' : 'badge-slate'} text-[10px] font-mono shrink-0">#${safeEntryId}</span>
                        <span class="badge ${methodBadge} text-[10px] w-11 justify-center shrink-0">${escapeHtml(e.method)}</span>
                        <span class="badge ${statusBadge} text-[10px] shrink-0">${escapeHtml(e.status || '-')}</span>
                        <span class="badge badge-slate text-[9px] uppercase font-mono shrink-0">${escapeHtml(e.category || 'fetch')}</span>
                        <span class="text-[var(--text-main)] font-semibold truncate max-w-[150px] font-sans shrink-0" title="${escapeHtml(e.domain || '')}">${escapeHtml(e.domain || '')}</span>
                        <span class="text-[var(--text-muted)] truncate flex-1 font-mono text-[11px]">${escapeHtml(e.path || '/')}</span>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}
        </div>

      </div>
    </div>
  `;
}

function renderGeneratorScriptView({
  generatedScript,
  activeEngine = 'k6_http',
  jmeterScript = '',
  browserScript = '',
  isFetchingJmeter = false,
  headerExportMode = 'relevant',
  exportCookies = false
}) {
  const isJmeter = activeEngine === 'jmeter';
  const isBrowser = activeEngine === 'k6_browser';

  let displayCode = generatedScript;
  if (isJmeter) {
    displayCode = isFetchingJmeter 
      ? '<!-- ⏳ Generiere standardkonformen Apache JMeter 5.6 Testplan aus HAR-Rezept... -->' 
      : (jmeterScript || '<!-- JMeter Testplan wird generiert... -->');
  } else if (isBrowser) {
    displayCode = browserScript || '// ⏳ Generiere k6 Browser Testskript (Playwright API)...';
  }

  return `
    <div class="flex-1 flex flex-col overflow-hidden bg-[var(--bg-app)] font-mono text-xs select-text">
      <!-- ENGINE TOGGLE & ACTION BANNER -->
      <div class="px-5 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between shrink-0 flex-wrap gap-2">
        <div class="flex items-center space-x-3 flex-wrap gap-2">
          <!-- FORMAT DROPDOWN -->
          <div class="flex items-center space-x-2">
            <label for="select-script-engine" class="text-[11px] font-semibold text-[var(--text-muted)] flex items-center gap-1.5 font-sans">
              <i data-lucide="cpu" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span>Format:</span>
            </label>
            <select id="select-script-engine" class="bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[var(--text-main)] font-semibold rounded px-2.5 py-1 text-xs font-sans cursor-pointer focus:outline-none focus-tone-primary-bd shadow-sm" title="Zielformat für die Skript-Generierung wählen">
              <option value="k6_http" ${activeEngine === 'k6_http' ? 'selected' : ''}>k6 (HTTP) [.js]</option>
              <option value="jmeter" ${activeEngine === 'jmeter' ? 'selected' : ''}>Apache JMeter [.jmx]</option>
              <option value="k6_browser" ${activeEngine === 'k6_browser' ? 'selected' : ''}>k6 Browser [.browser.js]</option>
            </select>
          </div>

          <!-- HEADER & COOKIES STEUERUNG (NUR BEI K6 HTTP) -->
          ${activeEngine === 'k6_http' ? `
            <div class="flex items-center space-x-2 pl-3 border-l border-[var(--border-color)]">
              <span class="text-[11px] text-[var(--text-muted)] font-medium flex items-center gap-1 font-sans">
                <i data-lucide="sliders" class="w-3.5 h-3.5 tone-primary-fg"></i>
                <span>Headers:</span>
              </span>
              <select id="sel-header-export-mode" class="bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[var(--text-main)] rounded px-2 py-0.5 text-xs font-sans cursor-pointer focus:outline-none focus-tone-primary-bd" title="Steuert, welche Request-Header aus dem HAR in das k6-Skript übernommen werden">
                <option value="relevant" ${headerExportMode === 'relevant' ? 'selected' : ''}>Wichtige (Referer, AJAX, Auth)</option>
                <option value="all" ${headerExportMode === 'all' ? 'selected' : ''}>Alle aus HAR</option>
                <option value="none" ${headerExportMode === 'none' ? 'selected' : ''}>Aus (Schlank / Minimal)</option>
              </select>

              <label class="flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer select-none pl-1" title="Cookies explizit als params.cookies exportieren (Hinweis: k6 CookieJar verwaltet Sessions bereits standardmäßig)">
                <input type="checkbox" id="chk-export-cookies" class="rounded tone-primary-fg focus:ring-0 cursor-pointer" ${exportCookies ? 'checked' : ''}>
                <span class="font-sans text-[11px]">Cookies</span>
              </label>
            </div>
          ` : ''}

          <span class="text-[11px] text-[var(--text-muted)] hidden xl:inline font-sans">
            ${isJmeter ? 'Standardkonformer Apache JMeter 5.6 Testplan (XML).' : isBrowser ? 'Event-Driven k6 Browser Skript (Playwright API).' : 'On-the-Fly generierter Grafana k6 JavaScript-Code.'}
          </span>
        </div>

        <div class="flex items-center space-x-2">
          <button id="btn-copy-gen-code" class="btn btn-secondary btn-xs flex items-center gap-1.5 font-sans" title="Code in Zwischenablage kopieren">
            <i data-lucide="copy" class="w-3 h-3"></i>
            <span>Kopieren</span>
          </button>
        </div>
      </div>

      <!-- CODE DISPLAY -->
      <div class="flex-1 overflow-y-auto p-5" data-scroll-key="gen-script-scroll">
        <pre class="text-[var(--text-main)] leading-relaxed whitespace-pre-wrap">${escapeHtml(displayCode)}</pre>
      </div>
    </div>
  `;
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function renderAllowedHostsView({
  allHosts = [],
  filteredHosts = [],
  allowedHosts = new Set(),
  hostSearchQuery = '',
  hostFilterType = 'all',
  hostSortBy = 'count',
  stats = {}
}) {
  const isSearchOrFilterActive = (hostSearchQuery || '').trim() !== '' || hostFilterType !== 'all';
  const totalCalls = stats.totalRequests || allHosts.reduce((s, h) => s + (h.count || 0), 0);

  return `
    <div class="flex-1 overflow-y-auto p-6 font-sans bg-[var(--bg-app)]" data-scroll-key="gen-hosts-scroll">
      <div class="max-w-4xl mx-auto space-y-4">
        
        <!-- 1. HEADER MIT STATS & TITEL -->
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-[var(--border-color)] gap-3">
          <div>
            <div class="flex items-center gap-2.5">
              <span class="text-sm font-bold text-[var(--text-main)]">Allowed Hosts (Domain Whitelist)</span>
              <span class="badge ${stats.activeHosts > 0 ? 'badge-indigo' : 'badge-rose'} font-mono text-[11px] px-2 py-0.5">
                ${stats.activeHosts || 0} von ${stats.totalHosts || allHosts.length} aktiv
              </span>
            </div>
            <div class="text-xs text-[var(--text-muted)] mt-1 flex items-center gap-2 flex-wrap">
              <span>Requests an nicht aktivierte Hosts werden bei der k6-Generierung automatisch herausgefiltert.</span>
              <span class="text-[var(--text-muted)]">•</span>
              <span><strong>${stats.activeRequests || 0}</strong> aktive Aufrufe (${formatBytes(stats.activeBytes || 0)})</span>
            </div>
          </div>

          <!-- SCHNELLAKTIONEN (BULK BUTTONS) -->
          <div class="flex items-center gap-1.5 flex-wrap shrink-0">
            <button id="btn-allow-all-hosts" class="btn btn-secondary btn-xs font-semibold" title="Alle ${allHosts.length} Hosts in das Testskript aufnehmen">
              Alle erlauben
            </button>
            <button id="btn-disallow-all-hosts" class="btn btn-secondary btn-xs tone-danger-fg hover-tone-danger-fg font-semibold" title="Alle Hosts abwählen (leere Whitelist)">
              Alle abwählen
            </button>
            <button id="btn-allow-app-only" class="btn btn-secondary btn-xs tone-success-fg hover-tone-success-fg font-semibold" title="Nur eigene App-Domains aktivieren, Tracker abwählen">
              Nur App-Domains
            </button>
            <button id="btn-disallow-trackers-only" class="btn btn-secondary btn-xs tone-warning-fg hover-tone-warning-fg font-semibold" title="Nur bekannte Tracker & CDNs abwählen">
              Tracker abwählen
            </button>
            <button id="btn-invert-hosts" class="btn btn-secondary btn-xs text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Auswahl aller Hosts umkehren">
              Umkehren
            </button>
          </div>
        </div>

        <!-- 2. FILTERLEISTE: SUCHE, FILTER-PILLS & SORTIERUNG -->
        <div class="p-3 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-sm">
          
          <!-- SUCHE MIT ICON & RESET -->
          <div class="relative flex-1 min-w-[200px]">
            <i data-lucide="search" class="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"></i>
            <input 
              type="text" 
              id="input-host-search" 
              value="${escapeHtml(hostSearchQuery)}" 
              placeholder="Host oder Domain suchen (z. B. api, simplytest, google)..." 
              class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] text-xs rounded-md pl-8.5 pr-7 py-1.5 focus:outline-none focus-tone-primary-bd font-mono"
            >
            ${hostSearchQuery ? `
              <button id="btn-clear-host-search" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-main)] text-xs font-bold cursor-pointer" title="Suche leeren">✕</button>
            ` : ''}
          </div>

          <!-- FILTER PILLS -->
          <div class="flex items-center gap-1 overflow-x-auto text-xs py-0.5">
            <button class="btn-host-filter-tab px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${hostFilterType === 'all' ? 'tone-primary-solid text-white shadow-sm' : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-filter="all">
              Alle (${stats.totalHosts || allHosts.length})
            </button>
            <button class="btn-host-filter-tab px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${hostFilterType === 'active' ? 'tone-primary-solid text-white shadow-sm' : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-filter="active">
              Aktiv (${stats.activeHosts || 0})
            </button>
            <button class="btn-host-filter-tab px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${hostFilterType === 'inactive' ? 'tone-primary-solid text-white shadow-sm' : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-filter="inactive">
              Inaktiv (${stats.inactiveHosts || 0})
            </button>
            <button class="btn-host-filter-tab px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${hostFilterType === 'app' ? 'tone-primary-solid text-white shadow-sm' : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-filter="app">
              App-Domains (${stats.appHosts || 0})
            </button>
            <button class="btn-host-filter-tab px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${hostFilterType === 'tracker' ? 'tone-primary-solid text-white shadow-sm' : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-filter="tracker">
              Tracker (${stats.trackerHosts || 0})
            </button>
          </div>

          <!-- SORTIERUNG -->
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="text-[11px] text-[var(--text-muted)]">Sortierung:</span>
            <select id="select-host-sort" class="bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] text-[11px] rounded-md px-2 py-1 focus:outline-none focus-tone-primary-bd cursor-pointer">
              <option value="count" ${hostSortBy === 'count' ? 'selected' : ''}>Meiste Aufrufe</option>
              <option value="bytes" ${hostSortBy === 'bytes' ? 'selected' : ''}>Datenvolumen</option>
              <option value="domain" ${hostSortBy === 'domain' ? 'selected' : ''}>Domain-Name (A-Z)</option>
            </select>
          </div>
        </div>

        <!-- 3. GEFILTERTE AKTIONEN (WENN SUCHE ODER FILTER AKTIV) -->
        ${isSearchOrFilterActive ? `
          <div class="px-3.5 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-color)] flex items-center justify-between text-xs">
            <div class="flex items-center gap-2">
              <span class="text-[var(--text-muted)] text-[11px]">Gefiltert: <strong>${filteredHosts.length}</strong> von <strong>${allHosts.length}</strong> Hosts</span>
            </div>
            <div class="flex items-center gap-2">
              <button id="btn-allow-filtered-hosts" class="btn btn-secondary btn-xs tone-primary-fg font-semibold" title="Nur die aktuell angezeigten Hosts aktivieren">
                Gefilterte erlauben (${filteredHosts.length})
              </button>
              <button id="btn-disallow-filtered-hosts" class="btn btn-secondary btn-xs tone-danger-fg font-semibold" title="Nur die aktuell angezeigten Hosts abwählen">
                Gefilterte abwählen
              </button>
            </div>
          </div>
        ` : ''}

        <!-- 4. HOSTS LISTE -->
        <div class="divide-y divide-[var(--border-subtle)] border border-[var(--border-color)] rounded-lg overflow-hidden bg-[var(--bg-surface)] shadow-sm">
          ${filteredHosts.length === 0 ? `
            <div class="p-8 text-center text-xs text-[var(--text-muted)] space-y-2">
              <div class="font-medium text-[var(--text-main)]">Keine Hosts gefunden</div>
              <div>Keine Domains entsprechen dem Suchbegriff oder den aktuellen Filtern.</div>
              <button id="btn-reset-host-filter" class="btn btn-secondary btn-xs mt-2">Filter zurücksetzen</button>
            </div>
          ` : filteredHosts.map(h => {
            const isAllowed = allowedHosts.has(h.domain);
            const callPct = totalCalls > 0 ? Math.round((h.count / totalCalls) * 100) : 0;

            return `
              <div class="group p-3 flex items-center justify-between hover:bg-[var(--bg-hover)] transition cursor-pointer host-row select-none ${isAllowed ? 'bg-[var(--bg-surface)]' : 'bg-[var(--bg-subtle)]/40 opacity-75'}" data-domain="${escapeHtml(h.domain)}">
                <div class="flex items-center space-x-3 min-w-0 flex-1 pr-3">
                  <input type="checkbox" class="host-chk rounded text-[var(--color-primary)] focus:ring-0 cursor-pointer w-4 h-4" data-domain="${escapeHtml(h.domain)}" ${isAllowed ? 'checked' : ''} title="${isAllowed ? 'Host abwählen' : 'Host erlauben'}">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <span class="font-mono text-xs font-semibold truncate ${isAllowed ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)] line-through'}">${escapeHtml(h.domain)}</span>
                      ${isAllowed ? `<span class="w-1.5 h-1.5 rounded-full tone-success-solid shrink-0" title="Aktiviert"></span>` : ''}
                    </div>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5 flex items-center gap-2 flex-wrap">
                      <span>Aufrufe: <strong class="text-[var(--text-main)] font-mono">${h.count}</strong> (${callPct}%)</span>
                      <span>•</span>
                      <span>Datenvolumen: <strong class="text-[var(--text-main)] font-mono">${formatBytes(h.bytes)}</strong></span>
                    </div>
                  </div>
                </div>

                <div class="flex items-center space-x-2 shrink-0">
                  <button class="btn-solo-host text-[10px] text-[var(--text-muted)] hover-tone-primary-fg hover-tone-primary-bg-strong px-2 py-0.5 rounded border border-transparent hover-tone-primary-bd transition opacity-0 group-hover:opacity-100 font-sans" data-domain="${escapeHtml(h.domain)}" title="Nur diesen Host aktivieren (alle anderen abwählen)">
                    Nur diesen
                  </button>
                  ${h.isTracker ? `<span class="badge badge-rose text-[10px] font-bold">Tracker / CDN</span>` : `<span class="badge badge-emerald text-[10px]">App-Domain</span>`}
                </div>
              </div>
            `;
          }).join('')}
        </div>

      </div>
    </div>
  `;
}


function renderSplitInspectorDetailGen({ entry, reqTab, resTab, resContentMode }) {
  const headers = entry.request_headers || [];
  const resHeaders = entry.response_headers || [];

  return `
    <div class="h-full flex flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-main)]">
      <!-- OBERER TEIL: REQUEST -->
      <div class="flex-1 flex flex-col border-b border-[var(--border-color)] overflow-hidden">
        <div class="px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-3">
            <span class="text-xs font-bold text-[var(--text-main)]">Request</span>
            <div class="flex items-center space-x-1">
              <button class="tab ${reqTab === 'headers' ? 'is-active' : ''}" data-gen-ins-tab="req-headers">Headers</button>
              <button class="tab ${reqTab === 'payload' ? 'is-active' : ''}" data-gen-ins-tab="req-payload">Payload</button>
              <button class="tab ${reqTab === 'cookies' ? 'is-active' : ''}" data-gen-ins-tab="req-cookies">Cookies</button>
              <button class="tab ${reqTab === 'params' ? 'is-active' : ''}" data-gen-ins-tab="req-params">Query parameters</button>
            </div>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-4 font-mono text-[11px] select-text bg-[var(--bg-app)]" data-scroll-key="gen-inspector-req-scroll">
          <div class="panel p-3 space-y-1.5 mb-3 text-xs">
            <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">General</div>
            <div class="flex items-baseline gap-2"><span class="text-[var(--text-muted)] w-28 shrink-0">Request URL:</span> <span class="text-[var(--text-main)] select-all break-all">${escapeHtml(entry.url)}</span></div>
            <div class="flex items-baseline gap-2"><span class="text-[var(--text-muted)] w-28 shrink-0">Request method:</span> <span class="text-[var(--text-main)] font-bold">${escapeHtml(entry.method)}</span></div>
          </div>
          <div class="space-y-1">
            <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Headers (${headers.length})</div>
            ${headers.map(h => `
              <div class="flex items-start gap-2 py-0.5 border-b border-[var(--border-subtle)]">
                <span class="text-[var(--text-muted)] font-medium shrink-0 min-w-[140px]">${escapeHtml(h.name)}:</span>
                <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(h.value)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- UNTERER TEIL: RESPONSE -->
      <div class="flex-1 flex flex-col overflow-hidden">
        <div class="px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-3">
            <span class="text-xs font-bold text-[var(--text-main)]">Response</span>
            <div class="flex items-center space-x-1">
              <button class="tab ${resTab === 'headers' ? 'is-active' : ''}" data-gen-ins-tab="res-headers">Headers</button>
              <button class="tab ${resTab === 'content' ? 'is-active' : ''}" data-gen-ins-tab="res-content">Content</button>
              <button class="tab ${resTab === 'cookies' ? 'is-active' : ''}" data-gen-ins-tab="res-cookies">Cookies</button>
            </div>
            ${resTab === 'content' ? `
              <div class="flex items-center space-x-1 ml-2">
                <button class="tab tab-xs ${resContentMode === 'content' ? 'is-active' : ''}" data-gen-content-mode="content">Raw/JSON</button>
                <button class="tab tab-xs ${resContentMode === 'preview' ? 'is-active' : ''}" data-gen-content-mode="preview">Preview</button>
              </div>
            ` : ''}
          </div>

          <!-- KORRELATIONS- & EXTRAKTIONS-WERKZEUG -->
          <div class="flex items-center space-x-1">
            <button id="btn-extract-from-selection" class="btn btn-secondary btn-xs flex items-center gap-1 tone-primary-fg hover-tone-primary-fg shadow-sm" title="Markierten Text als Token/Variable extrahieren">
              <i data-lucide="wand-2" class="w-3 h-3"></i>
              <span>Token extrahieren</span>
            </button>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-4 font-mono text-[11px] select-text bg-[var(--bg-app)]" data-scroll-key="gen-inspector-res-scroll">
          ${renderGenResTabContent(entry, resTab, resContentMode)}
        </div>
      </div>
    </div>
  `;
}

function renderGenResTabContent(entry, tab, mode) {
  if (tab === 'content') {
    const resText = entry.response_body || entry.response_body_preview || '';
    if (!resText) return `<div class="text-[var(--text-muted)] italic">Kein Response Body verfügbar.</div>`;

    if (mode === 'preview') {
      const mime = (entry.mime_type || '').toLowerCase();
      if (mime.includes('html')) {
        let previewHtml = resText;
        try {
          const parsed = new URL(entry.url);
          const baseTag = `<base href="${parsed.origin}/">`;
          previewHtml = previewHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
          if (previewHtml.includes('<head>')) {
            previewHtml = previewHtml.replace('<head>', `<head>${baseTag}`);
          } else if (previewHtml.includes('<html>')) {
            previewHtml = previewHtml.replace('<html>', `<html><head>${baseTag}</head>`);
          } else {
            previewHtml = `${baseTag}${previewHtml}`;
          }
        } catch (_) {}

        return `
          <div class="w-full h-96 border border-[var(--border-color)] rounded overflow-hidden bg-white">
            <iframe sandbox="" srcdoc="${escapeHtml(previewHtml)}" class="w-full h-full border-none"></iframe>
          </div>
        `;
      }
      if (mime.includes('image')) {
        return `
          <div class="flex items-center justify-center p-4 bg-[var(--bg-surface)] rounded border border-[var(--border-color)]">
            <img src="${escapeHtml(entry.url)}" alt="Preview" class="max-w-full max-h-80 object-contain rounded">
          </div>
        `;
      }
    }

    let formatted = resText;
    try {
      formatted = JSON.stringify(JSON.parse(resText), null, 2);
    } catch (_) {}
    return `
      <div class="space-y-2">
        <div class="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-sans">
          <span>Tipp: Markiere einen Wert (z.B. ID oder Token) und klicke oben auf <strong>„Token extrahieren“</strong>.</span>
        </div>
        <pre class="text-[var(--text-main)] bg-[var(--bg-surface)] p-3 rounded border border-[var(--border-color)] leading-relaxed font-mono whitespace-pre-wrap select-text">${escapeHtml(formatted)}</pre>
      </div>
    `;
  }

  if (tab === 'cookies') {
    const cookies = entry.response_cookies || [];
    if (cookies.length === 0) return `<div class="text-[var(--text-muted)] italic">Keine Response Cookies gesetzt.</div>`;
    return `
      <div class="space-y-1">
        ${cookies.map(c => `
          <div class="flex items-center justify-between py-1 border-b border-[var(--border-subtle)] group">
            <div class="flex items-start gap-2 min-w-0 flex-1">
              <span class="tone-success-fg font-bold shrink-0 font-mono">${escapeHtml(c.name)}:</span>
              <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(c.value)}</span>
            </div>
            <button class="btn btn-secondary btn-xs btn-extract-cookie ml-2 shrink-0 opacity-80 group-hover:opacity-100 flex items-center gap-1" data-cookie-name="${escapeHtml(c.name)}" data-cookie-value="${escapeHtml(c.value)}" title="Als Variable extrahieren">
              <i data-lucide="wand-2" class="w-3 h-3 tone-primary-fg"></i>
              <span>Extrahieren</span>
            </button>
          </div>
        `).join('')}
      </div>
    `;
  }

  // General & Response Headers (Default)
  const resHeaders = entry.response_headers || [];
  return `
    <div class="space-y-3">
      <div class="panel p-3 space-y-1.5 text-xs">
        <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">General</div>
        <div class="flex items-baseline gap-2"><span class="text-[var(--text-muted)] w-28 shrink-0">Status code:</span> <span class="text-[var(--text-main)] font-bold">${escapeHtml(entry.status || 0)}</span></div>
        <div class="flex items-baseline gap-2"><span class="text-[var(--text-muted)] w-28 shrink-0">Duration:</span> <span class="text-[var(--text-main)]">${escapeHtml(entry.time_ms || 0)} ms</span></div>
      </div>
      <div class="space-y-1">
        <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Headers (${resHeaders.length})</div>
        ${resHeaders.map(h => `
          <div class="flex items-center justify-between py-0.5 border-b border-[var(--border-subtle)] group">
            <div class="flex items-start gap-2 min-w-0 flex-1">
              <span class="text-[var(--text-muted)] font-medium shrink-0 min-w-[140px]">${escapeHtml(h.name)}:</span>
              <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(h.value)}</span>
            </div>
            <button class="btn btn-secondary btn-xs btn-extract-header ml-2 shrink-0 opacity-0 group-hover:opacity-100 flex items-center gap-1" data-header-name="${escapeHtml(h.name)}" data-header-value="${escapeHtml(h.value)}" title="Als Variable extrahieren">
              <i data-lucide="wand-2" class="w-3 h-3 tone-primary-fg"></i>
              <span>Extrahieren</span>
            </button>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderRuleModal({ editingRule = null }) {
  const r = editingRule || {};
  const defaultType = r.type || 'CORRELATION';
  const defaultScope = r.scope || 'All requests';
  const defaultDesc = r.description || (r.tokenName ? `Extract ${r.tokenName}` : 'Custom rule');
  const defaultToken = r.tokenName || '';
  const defaultValue = r.tokenValue || '';
  const defaultExtractor = r.extractorType || 'boundary';
  const defaultLb = r.leftBoundary || '';
  const defaultRb = r.rightBoundary || '';
  const catalogRules = getAllCorrelationRules();

  return `
    <div id="rule-modal-overlay" class="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div class="panel shadow-2xl max-w-xl w-full overflow-hidden text-[var(--text-main)] bg-[var(--bg-elevated)]">
        <div class="panel-header">
          <div class="flex items-center space-x-2">
            <i data-lucide="wand-2" class="w-4 h-4 tone-primary-fg"></i>
            <span class="font-bold text-sm">${editingRule ? 'Token- / Test-Regel anpassen' : 'Neue Test- / Korrelations-Regel hinzufügen'}</span>
          </div>
          <button id="btn-close-rule-modal" class="btn btn-icon btn-sm text-[var(--text-muted)] hover:text-[var(--text-main)]">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="panel-body space-y-3.5 text-xs">
          <!-- VORLAGE AUS LOADRUNNER / EIGENEM KATALOG -->
          <div class="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-1.5">
            <label class="block font-semibold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="library" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span>Vorlage aus Regel-Katalog laden (Microsoft, Oracle, SAP, Eigene Regeln):</span>
            </label>
            <select id="modal-rule-catalog-select" class="field cursor-pointer text-xs">
              <option value="">-- Manuelle Regel oder Katalog-Vorlage wählen --</option>
              ${CORRELATION_VENDORS.map(v => {
                const vendorRules = catalogRules.filter(cr => cr.vendor === v.id);
                if (vendorRules.length === 0) return '';
                return `
                  <optgroup label="${escapeHtml(v.label)}">
                    ${vendorRules.map(cr => `
                      <option value="${escapeHtml(cr.id)}">${escapeHtml(cr.name)} (\${${escapeHtml(cr.varName)}})</option>
                    `).join('')}
                  </optgroup>
                `;
              }).join('')}
            </select>
          </div>

          <!-- REGEL-TYP AUSWAHL -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold mb-1 text-[var(--text-muted)]">Regeltyp:</label>
              <select id="modal-rule-type" class="field">
                <option value="CORRELATION" ${defaultType === 'CORRELATION' ? 'selected' : ''}>1. CORRELATION – Auto-Extractor &amp; Replacer</option>
                <option value="EXTRACTION" ${defaultType === 'EXTRACTION' ? 'selected' : ''}>2. EXTRACTION – Wert in Variable speichern</option>
                <option value="VERIFICATION" ${defaultType === 'VERIFICATION' ? 'selected' : ''}>3. VERIFICATION – Status-Code Check</option>
                <option value="CRITERIA" ${defaultType === 'CRITERIA' ? 'selected' : ''}>4. CRITERIA – SLA / Antwortzeit-Schwelle</option>
              </select>
            </div>
            <div>
              <label class="block font-semibold mb-1 text-[var(--text-muted)]">Extraktions-Methode:</label>
              <select id="modal-rule-extractor-type" class="field">
                <option value="boundary" ${defaultExtractor === 'boundary' ? 'selected' : ''}>Left / Right Boundary (LoadRunner)</option>
                <option value="json_body" ${defaultExtractor === 'json_body' ? 'selected' : ''}>JSON Pfad (z.B. access_token)</option>
                <option value="html_input" ${defaultExtractor === 'html_input' ? 'selected' : ''}>HTML Hidden Input (name="...")</option>
                <option value="regex" ${defaultExtractor === 'regex' ? 'selected' : ''}>Regulärer Ausdruck (RegExp)</option>
                <option value="header" ${defaultExtractor === 'header' ? 'selected' : ''}>HTTP Response Header</option>
                <option value="cookie" ${defaultExtractor === 'cookie' ? 'selected' : ''}>Set-Cookie Name</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold mb-1 text-[var(--text-muted)]">Variablen- / Tokenname:</label>
              <input type="text" id="modal-rule-token-name" placeholder="z. B. viewstate oder adf_ctrl_state" value="${escapeHtml(defaultToken)}" class="field font-mono">
            </div>
            <div>
              <label class="block font-semibold mb-1 text-[var(--text-muted)]">Extrahierter Beispielwert / Pfad:</label>
              <input type="text" id="modal-rule-token-value" placeholder="z. B. eyJhbGciOi... oder access_token" value="${escapeHtml(defaultValue)}" class="field font-mono">
            </div>
          </div>

          <div id="modal-rule-boundary-row" class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold mb-1 text-[var(--text-muted)]">Left Boundary (LB):</label>
              <input type="text" id="modal-rule-left-boundary" placeholder='z. B. name="__VIEWSTATE" value="' value="${escapeHtml(defaultLb)}" class="field font-mono">
            </div>
            <div>
              <label class="block font-semibold mb-1 text-[var(--text-muted)]">Right Boundary (RB):</label>
              <input type="text" id="modal-rule-right-boundary" placeholder='z. B. "' value="${escapeHtml(defaultRb)}" class="field font-mono">
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-semibold mb-1 text-[var(--text-muted)]">Gültigkeitsbereich (Scope):</label>
              <input type="text" id="modal-rule-scope" placeholder="All requests oder Request #0" value="${escapeHtml(defaultScope)}" class="field font-mono">
            </div>
            <div>
              <label class="block font-semibold mb-1 text-[var(--text-muted)]">Beschreibung / Regelname:</label>
              <input type="text" id="modal-rule-desc" placeholder="z. B. Microsoft ASP.NET ViewState" value="${escapeHtml(defaultDesc)}" class="field font-mono">
            </div>
          </div>

          <label class="flex items-center space-x-2 pt-1 cursor-pointer">
            <input type="checkbox" id="modal-rule-save-to-library" class="rounded tone-primary-fg focus:ring-0">
            <span class="text-[11px] text-[var(--text-subtle)]">Dauerhaft in meinen <strong>„Eigenen Regeln“ (Einstellungen)</strong> ablegen</span>
          </label>
        </div>

        <div class="panel-footer">
          <button id="btn-cancel-rule-modal" class="btn btn-secondary btn-sm">Abbrechen</button>
          <button id="btn-confirm-rule-modal" class="btn btn-primary btn-sm">Regel hinzufügen</button>
        </div>
      </div>
    </div>
  `;
}

function getRuleBadgeClass(type) {
  switch ((type || '').toUpperCase()) {
    case 'VERIFICATION': return 'badge-emerald';
    case 'EXTRACTION': return 'badge-indigo';
    case 'CORRELATION': return 'badge-amber';
    case 'CRITERIA': return 'badge-rose';
    default: return 'badge-slate';
  }
}
