/** har_render.js – Render-Mixin für HarHttpGenerator. */
import { renderHttpGeneratorTemplate } from './har_http_generator.template.js';

export const harRenderMixin = {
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
  },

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
  },

  generateBrowserPreview() {
    if (this.studioView?.browserStudio) {
      if (!this.studioView.browserStudio.isInitialized) {
        this.studioView.browserStudio.initFromEvents();
      }
      this.browserScript = this.studioView.browserStudio.generateK6BrowserScript();
    }
  },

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
};
