/**
 * HarStudioView: Koordinierender View-Controller für das HAR Studio & Smart Converter.
 * Modular aufgebaut nach Clean-Code-Prinzipien:
 * - Domains & Filter: ./har_domains_tab.js
 * - Korrelations-Regelsystem: ./har_correlations_tab.js
 * - Transaktions-Gruppierung: ./har_groups_tab.js
 * - Requests & Detail-Inspektor: ./har_requests_tab.js & ./har_inspector.js
 * - Regel-Editor Modal: ./har_rule_modal.js
 */

import { renderDomainsTab, bindDomainsTabEvents } from './har_domains_tab.js';
import { renderCorrelationsTab, bindCorrelationsTabEvents } from './har_correlations_tab.js';
import { renderGroupsTab, bindGroupsTabEvents } from './har_groups_tab.js';
import { renderRequestsTab, bindRequestsTabEvents } from './har_requests_tab.js';
import { renderRuleModal, bindRuleModalEvents } from './har_rule_modal.js';

export class HarStudioView {
  constructor(onScriptGenerated) {
    this.onScriptGenerated = onScriptGenerated;
    this.container = null;
    this.project = null;
    this.script = null;
    this.analysis = null;
    this.activeTab = 'domains'; // 'domains' | 'correlations' | 'groups' | 'requests'

    // Filter- und Selektionszustand
    this.excludedDomains = new Set();
    this.filterImages = true;
    this.filterFonts = true;
    this.filterStyles = false;
    this.selectedEntryIds = new Set();

    // Korrelations-Regelsystem
    this.approvedCorrelations = new Set();
    this.customCorrelations = [];
    this.isRuleModalOpen = false;
    this.editingRuleId = null;

    // Request-Inspektor Zustand
    this.selectedRequestId = null;
    this.inspectorTab = 'headers'; // 'headers' | 'payload' | 'response' | 'cookies' | 'params' | 'timings'

    // UI Zustand
    this.isLoading = false;
    this.isGenerating = false;
    this.statusMessage = '';
    this.searchQuery = '';
  }

  async open(project, script, container) {
    if (container) this.container = container;
    this.project = project;
    this.script = script;
    this.isLoading = true;
    this.statusMessage = '';
    this.searchQuery = '';
    this.render();

    try {
      const token = localStorage.getItem('luprunner_token');
      const res = await fetch(`/api/v1/projects/${project.id}/har/scripts/${script.id}/analysis`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'HTTP ' + res.status }));
        throw new Error(err.detail || 'Fehler beim Laden der HAR-Analyse');
      }

      this.analysis = await res.json();
      this.initDefaultSelections();
    } catch (e) {
      this.statusMessage = `Fehler: ${e.message}`;
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  initDefaultSelections() {
    if (!this.analysis) return;

    this.excludedDomains = new Set();
    // 1. Tracker-Domains standardmäßig abwählen
    (this.analysis.domains || []).forEach(d => {
      if (d.is_tracker) {
        this.excludedDomains.add(d.domain);
      }
    });

    // 2. Entries anhand von Domain- und Asset-Filtern vorselektieren
    this.recalculateSelectedEntries();

    // 3. Korrelations-Regeln standardmäßig aktivieren
    this.approvedCorrelations = new Set(
      (this.getAllCorrelations() || []).map(c => c.id)
    );

    // 4. Ersten Request für Detail-Inspektor vorselektieren
    if (this.analysis.entries && this.analysis.entries.length > 0) {
      this.selectedRequestId = this.analysis.entries[0].id;
    }
  }

  getAllCorrelations() {
    const autoCorrs = this.analysis?.correlations || [];
    return [...autoCorrs, ...this.customCorrelations];
  }

  recalculateSelectedEntries() {
    if (!this.analysis) return;
    this.selectedEntryIds = new Set();

    (this.analysis.entries || []).forEach(e => {
      if (this.excludedDomains.has(e.domain)) return;
      if (this.filterImages && e.category === 'image') return;
      if (this.filterFonts && e.category === 'font') return;
      if (this.filterStyles && e.category === 'stylesheet') return;
      this.selectedEntryIds.add(e.id);
    });
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    // Loading State
    if (this.isLoading) {
      this.container.innerHTML = `
        <div id="har-studio-loading-wrap" class="h-full w-full flex items-center justify-center bg-[var(--vscode-bg)] text-slate-800 dark:text-slate-200 select-none">
          <div class="text-center space-y-4 max-w-sm p-6">
            <div class="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <div class="text-sm font-semibold text-slate-800 dark:text-slate-200">HAR Studio lädt & analysiert Aufzeichnung...</div>
            <div class="text-xs text-slate-500 dark:text-slate-400">Scannt nach Domains, Third-Party Trackern, Transaktionsgruppen und dynamischen Tokens...</div>
          </div>
        </div>
      `;
      return;
    }

    // Error State
    if (this.statusMessage && !this.analysis) {
      this.container.innerHTML = `
        <div id="har-studio-error-wrap" class="h-full w-full flex items-center justify-center bg-[var(--vscode-bg)] p-6 text-center select-none">
          <div class="space-y-3 max-w-md">
            <i data-lucide="alert-triangle" class="w-10 h-10 text-rose-500 mx-auto"></i>
            <div class="text-sm font-bold text-slate-800 dark:text-slate-200">HAR Studio konnte nicht geladen werden</div>
            <div class="text-xs text-rose-400">${this.escape(this.statusMessage)}</div>
            <button id="btn-retry-har-analysis" class="btn btn-primary btn-sm mt-2">
              <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
              <span>Erneut versuchen</span>
            </button>
          </div>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      this.container.querySelector('#btn-retry-har-analysis')?.addEventListener('click', () => {
        this.open(this.project, this.script, this.container);
      });
      return;
    }

    const totalRequests = this.analysis?.total_requests || 0;
    const selectedCount = this.selectedEntryIds.size;
    const allCorrs = this.getAllCorrelations();
    const activeCorrsCount = allCorrs.filter(c => this.approvedCorrelations.has(c.id)).length;
    const domainsCount = (this.analysis?.domains || []).length;
    const groupsCount = (this.analysis?.groups || []).length;

    this.container.innerHTML = `
      <div id="har-studio-view-wrap" class="h-full w-full flex flex-col bg-[#111115] overflow-hidden select-none font-sans relative">
        
        <!-- 1. STUDIO HEADER & TOOLBAR -->
        <div class="px-5 py-3 bg-[#16161c] border-b border-[#27272a] flex items-center justify-between shrink-0 gap-4 har-studio-header">
          <div class="flex items-center space-x-3 min-w-0 flex-1">
            <div class="w-8 h-8 rounded-lg bg-indigo-950 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shadow-sm shrink-0">
              <i data-lucide="sliders" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="flex items-center space-x-2 flex-wrap gap-y-1">
                <span class="text-sm font-bold text-slate-100">HAR Studio & Smart Converter</span>
                <span class="badge badge-indigo truncate max-w-[200px]">${this.escape(this.script?.name || '')}</span>
                <span class="badge badge-emerald shrink-0">
                  <i data-lucide="shield-check" class="w-3 h-3"></i>
                  <span>Original archiviert (.original.har)</span>
                </span>
              </div>
              <div class="text-[11px] text-slate-400 truncate mt-0.5">Arbeitskopie für Lasttest-Optimierung: Tracker eliminieren, Assets filtern, Tokens korrelieren.</div>
            </div>
          </div>

          <!-- RECHTE AKTIONEN (PRIMARY GENERATE BUTTON) -->
          <div class="flex items-center space-x-3 shrink-0">
            <span class="badge badge-indigo text-xs py-1 px-2.5 font-bold">
              <span class="font-bold text-sm text-indigo-400 dark:text-indigo-300 mr-1">${selectedCount}</span> / ${totalRequests} Requests aktiv
            </span>
            <button id="btn-generate-k6-studio" class="btn btn-primary btn-md shrink-0 shadow ${this.isGenerating ? 'opacity-50 pointer-events-none' : ''}">
              <i data-lucide="${this.isGenerating ? 'loader-2' : 'sparkles'}" class="w-4 h-4 ${this.isGenerating ? 'animate-spin' : ''}"></i>
              <span>${this.isGenerating ? 'Generiere k6-Skript...' : 'k6-Skript generieren & speichern'}</span>
            </button>
          </div>
        </div>

        <!-- 2. STUDIO TABS & SUCHE -->
        <div class="har-studio-tabs-nav px-5 flex items-center justify-between text-xs shrink-0 py-1.5 gap-3 flex-wrap">
          <div class="flex items-center space-x-1 py-0.5">
            <button class="har-view-tab-btn px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${this.activeTab === 'domains' ? 'bg-[#1f1f26] text-indigo-400 font-semibold shadow-sm border-b-2 border-indigo-500' : 'text-slate-400 hover:text-slate-200'}" data-tab="domains">
              <i data-lucide="globe" class="w-3.5 h-3.5 inline mr-1"></i> Domains & Filter (${domainsCount})
            </button>
            <button class="har-view-tab-btn px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${this.activeTab === 'correlations' ? 'bg-[#1f1f26] text-indigo-400 font-semibold shadow-sm border-b-2 border-indigo-500' : 'text-slate-400 hover:text-slate-200'}" data-tab="correlations">
              <i data-lucide="key" class="w-3.5 h-3.5 inline mr-1"></i> Korrelation & Tokens ${allCorrs.length > 0 ? `<span class="badge badge-amber ml-1.5">${activeCorrsCount}/${allCorrs.length}</span>` : ''}
            </button>
            <button class="har-view-tab-btn px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${this.activeTab === 'groups' ? 'bg-[#1f1f26] text-indigo-400 font-semibold shadow-sm border-b-2 border-indigo-500' : 'text-slate-400 hover:text-slate-200'}" data-tab="groups">
              <i data-lucide="folder" class="w-3.5 h-3.5 inline mr-1"></i> Schritte & Gruppen (${groupsCount})
            </button>
            <button class="har-view-tab-btn px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${this.activeTab === 'requests' ? 'bg-[#1f1f26] text-indigo-400 font-semibold shadow-sm border-b-2 border-indigo-500' : 'text-slate-400 hover:text-slate-200'}" data-tab="requests">
              <i data-lucide="list" class="w-3.5 h-3.5 inline mr-1"></i> Alle Aufrufe (${totalRequests})
            </button>
          </div>

          <!-- SUCHE & STATUS MELDUNG -->
          <div class="flex items-center space-x-2 shrink-0">
            ${this.statusMessage ? `<div class="text-xs text-emerald-400 font-mono mr-2">${this.escape(this.statusMessage)}</div>` : ''}
            <div class="relative flex items-center">
              <i data-lucide="search" class="w-3.5 h-3.5 absolute left-2.5 text-slate-400 pointer-events-none"></i>
              <input type="text" id="har-search-input"
                     value="${this.escape(this.searchQuery || '')}"
                     placeholder="Filter & Suchen (Domain, URL, Token)..."
                     class="pl-8 pr-7 py-1 text-xs bg-[#0c0c10] border border-[#27272a] rounded-lg text-slate-200 font-mono w-64 focus:w-80 transition-all focus:outline-none focus:border-indigo-500 placeholder:text-slate-500">
              ${this.searchQuery ? `
                <button id="btn-clear-har-search" class="btn btn-icon absolute right-1 p-0.5" title="Suche zurücksetzen">
                  <i data-lucide="x" class="w-3 h-3"></i>
                </button>
              ` : ''}
            </div>
          </div>
        </div>

        <!-- 3. STUDIO CONTENT BODY -->
        <div id="har-studio-content-body" class="flex-1 overflow-y-auto p-4 bg-[#0e0e12] select-text">
          ${this.renderTabContent()}
        </div>

        <!-- 4. BOTTOM STATUS BAR -->
        <div class="har-studio-statusbar px-5 py-2 text-[11px] flex items-center justify-between shrink-0 font-mono">
          <div>💡 Tipp: Du kannst das Skript jederzeit erneut anpassen, ohne die Website neu aufzuzeichnen.</div>
          <div>Gesamtvolumen: ${Math.round((this.analysis?.stats?.total_bytes || 0) / 1024)} KB</div>
        </div>

        <!-- 5. KORRELATIONS-REGEL MODAL (FALLS GEÖFFNET) -->
        ${this.isRuleModalOpen ? renderRuleModal(this) : ''}

      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  renderTabContent() {
    if (this.activeTab === 'domains') return renderDomainsTab(this);
    if (this.activeTab === 'correlations') return renderCorrelationsTab(this);
    if (this.activeTab === 'groups') return renderGroupsTab(this);
    if (this.activeTab === 'requests') return renderRequestsTab(this);
    return '';
  }

  bindEvents() {
    if (!this.container) return;

    // 1. Tab Navigation
    this.container.querySelectorAll('.har-view-tab-btn[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.getAttribute('data-tab');
        this.render();
      });
    });

    // 2. Live Suchfeld
    const searchInput = this.container.querySelector('#har-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        const body = this.container.querySelector('#har-studio-content-body');
        if (body) {
          body.innerHTML = this.renderTabContent();
          if (window.lucide) window.lucide.createIcons();
          this.bindTabEvents();
        }
        const clearBtn = this.container.querySelector('#btn-clear-har-search');
        if (clearBtn) {
          clearBtn.style.display = this.searchQuery ? 'block' : 'none';
        }
      });

      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          this.searchQuery = '';
          searchInput.value = '';
          const body = this.container.querySelector('#har-studio-content-body');
          if (body) {
            body.innerHTML = this.renderTabContent();
            if (window.lucide) window.lucide.createIcons();
            this.bindTabEvents();
          }
          const clearBtn = this.container.querySelector('#btn-clear-har-search');
          if (clearBtn) clearBtn.style.display = 'none';
        }
      });
    }

    // 3. Suche Zurücksetzen Button
    this.container.querySelector('#btn-clear-har-search')?.addEventListener('click', () => {
      this.searchQuery = '';
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      const body = this.container.querySelector('#har-studio-content-body');
      if (body) {
        body.innerHTML = this.renderTabContent();
        if (window.lucide) window.lucide.createIcons();
        this.bindTabEvents();
      }
      const clearBtn = this.container.querySelector('#btn-clear-har-search');
      if (clearBtn) clearBtn.style.display = 'none';
    });

    // 4. Skript generieren & speichern Button
    const genBtn = this.container.querySelector('#btn-generate-k6-studio');
    if (genBtn) {
      genBtn.addEventListener('click', async () => {
        await this.generateScript();
      });
    }

    // 5. Modal Events binden
    bindRuleModalEvents(this);

    // 6. Tab-spezifische Events binden
    this.bindTabEvents();
  }

  bindTabEvents() {
    if (!this.container) return;
    if (this.activeTab === 'domains') bindDomainsTabEvents(this);
    else if (this.activeTab === 'correlations') bindCorrelationsTabEvents(this);
    else if (this.activeTab === 'groups') bindGroupsTabEvents(this);
    else if (this.activeTab === 'requests') bindRequestsTabEvents(this);
  }

  async generateScript() {
    this.isGenerating = true;
    this.render();

    try {
      const token = localStorage.getItem('luprunner_token');

      // Alle aktiven Regeln (auto + custom) zusammenstellen
      const allRules = this.getAllCorrelations();
      const finalCorrelations = allRules.map(c => ({
        ...c,
        auto_apply: this.approvedCorrelations.has(c.id)
      }));

      const payload = {
        script_id: this.script.id,
        selected_entry_ids: Array.from(this.selectedEntryIds),
        excluded_domains: Array.from(this.excludedDomains),
        filter_assets: false,
        groups: this.analysis?.groups || [],
        correlations: finalCorrelations
      };

      const res = await fetch(`/api/v1/projects/${this.project.id}/har/generate-from-studio`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'HTTP ' + res.status }));
        throw new Error(err.detail || 'Fehler beim Generieren des Skripts');
      }

      const updatedScript = await res.json();
      this.statusMessage = '✨ k6-Skript erfolgreich generiert & gespeichert!';

      if (this.onScriptGenerated) {
        this.onScriptGenerated(updatedScript);
      }
    } catch (e) {
      alert(`Fehler bei der Skript-Generierung: ${e.message}`);
    } finally {
      this.isGenerating = false;
      this.render();
    }
  }

  escape(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
