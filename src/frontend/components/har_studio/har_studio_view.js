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

    // Konsistente Filter: Checked [✓] = Im Test enthalten (Bleibt drin)
    this.includeHtml = true;
    this.includeApi = true;
    this.includeImages = false;
    this.includeFonts = false;
    this.includeStyles = false;
    this.includeMedia = false;
    this.excludedDomains = new Set();
    this.selectedEntryIds = new Set();

    // Generierungs-Optionen
    this.targetEngine = 'k6_http'; // 'k6_http' | 'jmeter' | 'k6_browser'
    this.targetScriptName = '';
    this.hasEvents = false;
    this.existingRecipe = null;
    this.activeEditingTargetScript = null;

    // Korrelations-Regelsystem
    this.approvedCorrelations = new Set();
    this.customCorrelations = [];
    this.isRuleModalOpen = false;
    this.editingRuleId = null;

    // Request-Inspektor Zustand
    this.selectedRequestId = null;
    this.inspectorTab = 'headers';

    // UI Zustand
    this.isLoading = false;
    this.isGenerating = false;
    this.statusMessage = '';
    this.searchQuery = '';
    this.conflictDialogData = null;
    this.showGenerateModal = false;
  }

  async open(project, script, container, existingRecipe = null, targetScript = null) {
    if (container) this.container = container;
    this.project = project;
    this.script = script;
    this.existingRecipe = existingRecipe;
    this.activeEditingTargetScript = targetScript;
    this.isLoading = true;
    this.statusMessage = '';
    this.searchQuery = '';
    this.conflictDialogData = null;
    this.showGenerateModal = false;

    // Prüfen ob Interaktions-Events vorhanden sind
    const rawEvents = (script.script_options_json?.raw_events_json) || script.raw_events_json;
    this.hasEvents = !!rawEvents;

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

      if (this.existingRecipe) {
        this.applyRecipe(this.existingRecipe);
      } else {
        this.initDefaultSelections();
      }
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
    // Tracker-Domains standardmäßig abwählen
    (this.analysis.domains || []).forEach(d => {
      if (d.is_tracker) {
        this.excludedDomains.add(d.domain);
      }
    });

    // Default Filter: HTML & API an, Assets aus
    this.includeHtml = true;
    this.includeApi = true;
    this.includeImages = false;
    this.includeFonts = false;
    this.includeStyles = false;
    this.includeMedia = false;

    this.recalculateSelectedEntries();

    // Korrelations-Regeln standardmäßig aktivieren
    this.approvedCorrelations = new Set(
      (this.getAllCorrelations() || []).map(c => c.id)
    );

    // Zielname vorbelegen
    const stem = (this.script.name || 'user_flow').replace(/\.(har|js|jmx)$/i, '');
    this.targetEngine = 'k6_http';
    this.targetScriptName = `${stem}.js`;

    if (this.analysis.entries && this.analysis.entries.length > 0) {
      this.selectedRequestId = this.analysis.entries[0].id;
    }
  }

  applyRecipe(recipe) {
    if (!recipe) return;

    this.targetEngine = recipe.target_engine || 'k6_http';
    this.targetScriptName = recipe.target_script_name || `${(this.script.name || 'flow').replace(/\.(har|js|jmx)$/i, '')}.js`;

    if (recipe.resource_filters) {
      this.includeHtml = recipe.resource_filters.documents_html ?? true;
      this.includeApi = recipe.resource_filters.api_xhr ?? true;
      this.includeImages = recipe.resource_filters.images ?? false;
      this.includeFonts = recipe.resource_filters.fonts ?? false;
      this.includeStyles = recipe.resource_filters.stylesheets ?? false;
      this.includeMedia = recipe.resource_filters.media ?? false;
    }

    this.excludedDomains = new Set(recipe.excluded_domains || []);

    if (recipe.selected_entry_ids && Array.isArray(recipe.selected_entry_ids)) {
      this.selectedEntryIds = new Set(recipe.selected_entry_ids);
    } else {
      this.recalculateSelectedEntries();
    }

    if (recipe.correlations && Array.isArray(recipe.correlations)) {
      const activeIds = recipe.correlations.filter(c => c.auto_apply).map(c => c.id);
      this.approvedCorrelations = new Set(activeIds);
    }

    if (this.analysis?.entries && this.analysis.entries.length > 0) {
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
      // 1. Domain Check
      if (this.excludedDomains.has(e.domain)) return;

      // 2. Kategorie Check (Checked = Bleibt drin)
      const cat = e.category || 'other';
      if (cat === 'document' && !this.includeHtml) return;
      if (cat === 'api' && !this.includeApi) return;
      if (cat === 'image' && !this.includeImages) return;
      if (cat === 'font' && !this.includeFonts) return;
      if (cat === 'stylesheet' && !this.includeStyles) return;
      if ((cat === 'media' || cat === 'other' || cat === 'script') && !this.includeMedia && !this.includeApi && !this.includeHtml) return;

      this.selectedEntryIds.add(e.id);
    });
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    if (this.isLoading) {
      this.container.innerHTML = `
        <div id="har-studio-loading-wrap" class="h-full w-full flex items-center justify-center bg-[var(--bg-app)] text-[var(--text-main)] select-none font-sans">
          <div class="text-center space-y-4 max-w-sm p-6">
            <div class="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <div class="text-sm font-semibold text-[var(--text-main)]">HAR Studio lädt & analysiert Aufzeichnung...</div>
            <div class="text-xs text-[var(--text-muted)]">Scannt nach Domains, Third-Party Trackern, Transaktionsgruppen und dynamischen Tokens...</div>
          </div>
        </div>
      `;
      return;
    }

    if (this.statusMessage && !this.analysis) {
      this.container.innerHTML = `
        <div id="har-studio-error-wrap" class="h-full w-full flex items-center justify-center bg-[var(--bg-app)] p-6 text-center select-none font-sans">
          <div class="space-y-3 max-w-md">
            <i data-lucide="alert-triangle" class="w-10 h-10 text-rose-500 mx-auto"></i>
            <div class="text-sm font-bold text-[var(--text-main)]">HAR Studio konnte nicht geladen werden</div>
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
        this.open(this.project, this.script, this.container, this.existingRecipe, this.activeEditingTargetScript);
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
      <div id="har-studio-view-wrap" class="h-full w-full flex flex-col bg-[var(--bg-app)] overflow-hidden select-none font-sans relative">
        
        <!-- 1. STUDIO HEADER & TOOLBAR -->
        <div class="px-5 py-3 panel-header flex items-center justify-between shrink-0 gap-4 har-studio-header">
          <div class="flex items-center space-x-3 min-w-0 flex-1">
            <div class="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shadow-sm shrink-0">
              <i data-lucide="sliders" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="flex items-center space-x-2 flex-wrap gap-y-1">
                <span class="text-sm font-bold text-[var(--text-main)]">HAR Studio & Smart Converter</span>
                <span class="badge badge-indigo truncate max-w-[200px]">${this.escape(this.script?.name || '')}</span>
                ${this.activeEditingTargetScript ? `
                  <span class="badge badge-amber ring-1 ring-amber-400 shrink-0">
                    <i data-lucide="edit-3" class="w-3 h-3"></i>
                    <span>Re-Generierung für: ${this.escape(this.activeEditingTargetScript.name)}</span>
                  </span>
                ` : `
                  <span class="badge badge-emerald shrink-0">
                    <i data-lucide="shield-check" class="w-3 h-3"></i>
                    <span>Original HAR</span>
                  </span>
                `}
              </div>
              <div class="text-[11px] text-[var(--text-muted)] truncate mt-0.5">Filtere Traffic, wähle Ziel-Engine (k6 / JMeter / Browser) und generiere sauberen Testcode.</div>
            </div>
          </div>

          <!-- RECHTE AKTIONEN (ROH-JSON SWITCH & GENERATE BUTTON) -->
          <div class="flex items-center space-x-2.5 shrink-0">
            <!-- Umschalter zum Code-Editor (Roh JSON) -->
            <button id="btn-har-open-editor" class="btn btn-secondary btn-sm flex items-center gap-1.5" title="HAR Roh-JSON im Monaco Code-Editor anzeigen">
              <i data-lucide="code" class="w-3.5 h-3.5 opacity-70"></i>
              <span>Roh-JSON</span>
            </button>

            <!-- HAR Speichern unter -->
            <button id="btn-har-save-as" class="btn btn-secondary btn-sm flex items-center gap-1.5" title="Diese HAR-Aufzeichnung unter neuem Namen speichern (Cmd+Shift+S)">
              <i data-lucide="copy" class="w-3.5 h-3.5 opacity-70"></i>
              <span>HAR speichern unter...</span>
            </button>

            <span class="badge badge-indigo text-xs py-1 px-2.5 font-bold">
              <span class="font-bold text-sm text-indigo-400 mr-1">${selectedCount}</span> / ${totalRequests} aktiv
            </span>

            <button id="btn-open-generate-dialog" class="btn btn-primary btn-md shrink-0 shadow flex items-center gap-1.5 ${this.isGenerating ? 'opacity-50 pointer-events-none' : ''}">
              <i data-lucide="${this.isGenerating ? 'loader-2' : 'sparkles'}" class="w-4 h-4 ${this.isGenerating ? 'animate-spin' : ''}"></i>
              <span>${this.activeEditingTargetScript ? 'Skript aktualisieren...' : 'Skript generieren...'}</span>
            </button>
          </div>
        </div>

        <!-- 2. STUDIO TABS & SUCHE -->
        <div class="px-5 flex items-center justify-between text-xs shrink-0 py-1.5 gap-3 flex-wrap border-b border-[var(--border-color)] bg-[var(--bg-subtle)]">
          <div class="flex items-center space-x-1 py-0.5">
            <button class="tab ${this.activeTab === 'domains' ? 'is-active' : ''}" data-tab="domains">
              <i data-lucide="globe" class="w-3.5 h-3.5 inline mr-1"></i> Domains & Filter (${domainsCount})
            </button>
            <button class="tab ${this.activeTab === 'correlations' ? 'is-active' : ''}" data-tab="correlations">
              <i data-lucide="key" class="w-3.5 h-3.5 inline mr-1"></i> Korrelation & Tokens ${allCorrs.length > 0 ? `<span class="badge badge-amber ml-1.5">${activeCorrsCount}/${allCorrs.length}</span>` : ''}
            </button>
            <button class="tab ${this.activeTab === 'groups' ? 'is-active' : ''}" data-tab="groups">
              <i data-lucide="folder" class="w-3.5 h-3.5 inline mr-1"></i> Schritte & Gruppen (${groupsCount})
            </button>
            <button class="tab ${this.activeTab === 'requests' ? 'is-active' : ''}" data-tab="requests">
              <i data-lucide="list" class="w-3.5 h-3.5 inline mr-1"></i> Alle Aufrufe (${totalRequests})
            </button>
          </div>

          <!-- SUCHE & STATUS MELDUNG -->
          <div class="flex items-center space-x-2 shrink-0">
            ${this.statusMessage ? `<div class="text-xs text-emerald-400 font-mono mr-2">${this.escape(this.statusMessage)}</div>` : ''}
            <div class="relative flex items-center">
              <i data-lucide="search" class="w-3.5 h-3.5 absolute left-2.5 opacity-60 pointer-events-none"></i>
              <input type="text" id="har-search-input"
                     value="${this.escape(this.searchQuery || '')}"
                     placeholder="Filter & Suchen (Domain, URL, Token)..."
                     class="field pl-8 pr-7 py-1 text-xs font-mono w-64 focus:w-80">
              ${this.searchQuery ? `
                <button id="btn-clear-har-search" class="btn btn-icon absolute right-1 p-0.5" title="Suche zurücksetzen">
                  <i data-lucide="x" class="w-3 h-3"></i>
                </button>
              ` : ''}
            </div>
          </div>
        </div>

        <!-- 3. STUDIO CONTENT BODY -->
        <div id="har-studio-content-body" class="flex-1 overflow-y-auto p-4 select-text">
          ${this.renderTabContent()}
        </div>

        <!-- 4. BOTTOM STATUS BAR -->
        <div class="px-5 py-2 text-[11px] flex items-center justify-between shrink-0 font-mono border-t border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
          <div>💡 Alle Filter-Anweisungen werden als Rezept mit dem Skript gesichert und bleiben jederzeit editierbar.</div>
          <div>Gesamtvolumen: ${Math.round((this.analysis?.stats?.total_bytes || 0) / 1024)} KB</div>
        </div>

        <!-- 5. GENERATOR DIALOG MODAL -->
        ${this.showGenerateModal ? this.renderGenerateModal() : ''}

        <!-- 6. KONFLIKT- / WARN-MODAL BEI MANUELLEN ÄNDERUNGEN ODER EXISTIERENDER DATEI -->
        ${this.conflictDialogData ? this.renderConflictModal() : ''}

        <!-- 7. KORRELATIONS-REGEL MODAL -->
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

  renderGenerateModal() {
    const stem = (this.script.name || 'user_flow').replace(/\.(har|js|jmx)$/i, '');
    const currentName = this.targetScriptName || (this.targetEngine === 'jmeter' ? `${stem}.jmx` : (this.targetEngine === 'k6_browser' ? `${stem}.browser.js` : `${stem}.js`));

    return `
      <div id="har-generate-modal-overlay" class="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="panel border border-[var(--border-color)] rounded-xl shadow-2xl max-w-md w-full overflow-hidden text-[var(--text-main)]">
          
          <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between panel-header">
            <div class="flex items-center space-x-2.5">
              <div class="w-7 h-7 rounded bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
                <i data-lucide="sparkles" class="w-4 h-4"></i>
              </div>
              <span class="text-sm font-bold text-[var(--text-main)]">
                ${this.activeEditingTargetScript ? 'Skript re-generieren & sichern' : 'Neues Skript generieren'}
              </span>
            </div>
            <button id="btn-close-generate-modal" class="btn btn-icon">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>

          <div class="p-5 space-y-4 text-xs">
            
            <!-- 1. ENGINE AUSWAHL -->
            <div class="space-y-1.5">
              <label class="font-semibold text-[var(--text-main)] block">Ziel-Engine & Format:</label>
              <div class="grid grid-cols-1 gap-2">
                <label class="flex items-center space-x-3 p-2.5 rounded-lg border ${this.targetEngine === 'k6_http' ? 'bg-indigo-500/10 border-indigo-500' : 'bg-[var(--bg-subtle)] border-[var(--border-color)]'} cursor-pointer hover:border-indigo-500/60 transition">
                  <input type="radio" name="target_engine" value="k6_http" ${this.targetEngine === 'k6_http' ? 'checked' : ''} class="text-indigo-600 focus:ring-0">
                  <div class="flex-1">
                    <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                      <span>⚡ Grafana k6 (HTTP Protokoll)</span>
                      <span class="badge badge-indigo text-[9px]">Standard</span>
                    </div>
                    <div class="text-[10px] text-[var(--text-muted)] mt-0.5">Erzeugt JavaScript (.js) für 50.000 VUs Lasttests mit HTTP-Metriken.</div>
                  </div>
                </label>

                <label class="flex items-center space-x-3 p-2.5 rounded-lg border ${this.targetEngine === 'jmeter' ? 'bg-indigo-500/10 border-indigo-500' : 'bg-[var(--bg-subtle)] border-[var(--border-color)]'} cursor-pointer hover:border-indigo-500/60 transition">
                  <input type="radio" name="target_engine" value="jmeter" ${this.targetEngine === 'jmeter' ? 'checked' : ''} class="text-indigo-600 focus:ring-0">
                  <div class="flex-1">
                    <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                      <span>☕ Apache JMeter (XML Testplan)</span>
                      <span class="badge border border-amber-500/40 text-amber-300 text-[9px]">JMX</span>
                    </div>
                    <div class="text-[10px] text-[var(--text-muted)] mt-0.5">Erzeugt standardkonformes JMeter 5.6 XML (.jmx) mit HTTPSamplern.</div>
                  </div>
                </label>

                <label class="flex items-center space-x-3 p-2.5 rounded-lg border ${this.targetEngine === 'k6_browser' ? 'bg-indigo-500/10 border-indigo-500' : 'bg-[var(--bg-subtle)] border-[var(--border-color)]'} ${this.hasEvents ? 'cursor-pointer hover:border-indigo-500/60' : 'opacity-50 cursor-not-allowed'} transition">
                  <input type="radio" name="target_engine" value="k6_browser" ${this.targetEngine === 'k6_browser' ? 'checked' : ''} ${this.hasEvents ? '' : 'disabled'} class="text-indigo-600 focus:ring-0">
                  <div class="flex-1">
                    <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                      <span>🌐 Grafana k6 Browser (End-to-End)</span>
                      ${this.hasEvents ? '<span class="badge badge-emerald text-[9px]">Events bereit</span>' : '<span class="badge badge-slate text-[9px]">Keine Events erfasst</span>'}
                    </div>
                    <div class="text-[10px] text-[var(--text-muted)] mt-0.5">Erzeugt Playwright-basiertes k6 Browser-Skript (.browser.js) aus DOM-Events.</div>
                  </div>
                </label>
              </div>
            </div>

            <!-- 2. DATEINAME -->
            <div class="space-y-1">
              <label class="font-semibold text-[var(--text-main)] block">Zieldateiname:</label>
              <input type="text" id="modal-target-script-name" value="${this.escape(currentName)}" class="field w-full font-mono text-xs">
            </div>

            <div class="p-2.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] flex items-center gap-2">
              <i data-lucide="info" class="w-4 h-4 text-indigo-400 shrink-0"></i>
              <span>Alle Filter- & Korrelationseinstellungen werden im Rezept <code class="text-indigo-400">.har.recipe.json</code> mitgesichert.</span>
            </div>

          </div>

          <div class="px-5 py-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2 panel-footer">
            <button id="btn-cancel-generate-modal" class="btn btn-secondary btn-sm">Abbrechen</button>
            <button id="btn-confirm-generate" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow">
              <i data-lucide="check" class="w-3.5 h-3.5"></i>
              <span>Generieren & Speichern</span>
            </button>
          </div>

        </div>
      </div>
    `;
  }

  renderConflictModal() {
    const c = this.conflictDialogData;
    const isManual = c.conflict_type === 'manual_edits';

    return `
      <div id="har-conflict-modal-overlay" class="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div class="panel border ${isManual ? 'border-amber-500/60' : 'border-indigo-500/60'} rounded-xl shadow-2xl max-w-lg w-full overflow-hidden text-[var(--text-main)]">
          
          <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center space-x-3 ${isManual ? 'bg-amber-500/10' : 'bg-indigo-500/10'}">
            <div class="w-8 h-8 rounded-full ${isManual ? 'bg-amber-500/20 text-amber-400' : 'bg-indigo-500/20 text-indigo-400'} flex items-center justify-center shrink-0">
              <i data-lucide="${isManual ? 'alert-triangle' : 'help-circle'}" class="w-4 h-4"></i>
            </div>
            <div>
              <div class="text-sm font-bold text-[var(--text-main)]">
                ${isManual ? '⚠️ Manuelle Skript-Änderungen erkannt' : 'Datei existiert bereits'}
              </div>
              <div class="text-[11px] text-[var(--text-muted)]">${this.escape(c.target_script_name)}</div>
            </div>
          </div>

          <div class="p-5 space-y-3 text-xs leading-relaxed">
            <p class="text-[var(--text-main)]">
              ${this.escape(c.message)}
            </p>
            ${isManual ? `
              <div class="p-3 rounded bg-amber-500/10 border border-amber-500/30 text-amber-500 text-[11px]">
                <strong>Hinweis:</strong> Wenn du überschreibst, wird das Skript vollständig durch den neuen Stand aus dem HAR ersetzt.
              </div>
            ` : ''}
          </div>

          <div class="px-5 py-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2 panel-footer flex-wrap gap-y-2">
            <button id="btn-conflict-cancel" class="btn btn-secondary btn-sm">Abbrechen</button>
            <button id="btn-conflict-new-name" class="btn btn-secondary btn-sm text-indigo-400 hover:border-indigo-500">
              Als neues Skript speichern
            </button>
            <button id="btn-conflict-overwrite" class="btn btn-sm ${isManual ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'btn-primary'} shadow">
              Trotzdem überschreiben
            </button>
          </div>

        </div>
      </div>
    `;
  }

  bindEvents() {
    if (!this.container) return;

    // 1. Tab Navigation
    this.container.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.getAttribute('data-tab');
        this.render();
      });
    });

    // 2. Roh-JSON im Monaco Editor öffnen
    this.container.querySelector('#btn-har-open-editor')?.addEventListener('click', () => {
      if (window.openScriptInCodeEditor) {
        window.openScriptInCodeEditor(this.project, this.script);
      }
    });

    // 2b. HAR speichern unter...
    this.container.querySelector('#btn-har-save-as')?.addEventListener('click', () => {
      if (window.promptSaveAsScript) {
        window.promptSaveAsScript(this.project, this.script);
      }
    });

    // 3. Live Suchfeld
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
        if (clearBtn) clearBtn.style.display = this.searchQuery ? 'block' : 'none';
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
    });

    // 4. Generator Dialog öffnen
    this.container.querySelector('#btn-open-generate-dialog')?.addEventListener('click', () => {
      this.showGenerateModal = true;
      this.render();
    });

    // 5. Generator Modal Events
    if (this.showGenerateModal) {
      this.container.querySelector('#btn-close-generate-modal')?.addEventListener('click', () => {
        this.showGenerateModal = false;
        this.render();
      });

      this.container.querySelector('#btn-cancel-generate-modal')?.addEventListener('click', () => {
        this.showGenerateModal = false;
        this.render();
      });

      this.container.querySelectorAll('input[name="target_engine"]').forEach(radio => {
        radio.addEventListener('change', () => {
          this.targetEngine = radio.value;
          const stem = (this.script.name || 'user_flow').replace(/\.(har|js|jmx)$/i, '');
          const ext = this.targetEngine === 'jmeter' ? '.jmx' : (this.targetEngine === 'k6_browser' ? '.browser.js' : '.js');
          this.targetScriptName = `${stem}${ext}`;
          const inputEl = this.container.querySelector('#modal-target-script-name');
          if (inputEl) inputEl.value = this.targetScriptName;
        });
      });

      this.container.querySelector('#btn-confirm-generate')?.addEventListener('click', async () => {
        const inputEl = this.container.querySelector('#modal-target-script-name');
        if (inputEl && inputEl.value.trim()) {
          this.targetScriptName = inputEl.value.trim();
        }
        this.showGenerateModal = false;
        await this.generateScript(false);
      });
    }

    // 6. Konflikt-Modal Events
    if (this.conflictDialogData) {
      this.container.querySelector('#btn-conflict-cancel')?.addEventListener('click', () => {
        this.conflictDialogData = null;
        this.render();
      });

      this.container.querySelector('#btn-conflict-overwrite')?.addEventListener('click', async () => {
        this.conflictDialogData = null;
        await this.generateScript(true);
      });

      this.container.querySelector('#btn-conflict-new-name')?.addEventListener('click', () => {
        const oldName = this.conflictDialogData.target_script_name || this.targetScriptName;
        const dotIdx = oldName.lastIndexOf('.');
        const prefix = dotIdx !== -1 ? oldName.substring(0, dotIdx) : oldName;
        const ext = dotIdx !== -1 ? oldName.substring(dotIdx) : '';
        const suggested = `${prefix}_v2${ext}`;

        const newName = prompt('Bitte neuen Skriptnamen eingeben:', suggested);
        if (newName && newName.trim()) {
          this.targetScriptName = newName.trim();
          this.conflictDialogData = null;
          this.generateScript(false);
        }
      });
    }

    // 7. Regel-Modal
    bindRuleModalEvents(this);

    // 8. Tab-spezifische Events
    this.bindTabEvents();
  }

  bindTabEvents() {
    if (!this.container) return;
    if (this.activeTab === 'domains') bindDomainsTabEvents(this);
    else if (this.activeTab === 'correlations') bindCorrelationsTabEvents(this);
    else if (this.activeTab === 'groups') bindGroupsTabEvents(this);
    else if (this.activeTab === 'requests') bindRequestsTabEvents(this);
  }

  async generateScript(overwriteConfirmed = false) {
    this.isGenerating = true;
    this.render();

    try {
      const token = localStorage.getItem('luprunner_token');

      const allRules = this.getAllCorrelations();
      const finalCorrelations = allRules.map(c => ({
        ...c,
        auto_apply: this.approvedCorrelations.has(c.id)
      }));

      const payload = {
        script_id: this.script.id,
        target_engine: this.targetEngine,
        output_script_name: this.targetScriptName || null,
        output_folder_id: null,
        overwrite_confirmed: overwriteConfirmed,
        selected_entry_ids: Array.from(this.selectedEntryIds),
        excluded_domains: Array.from(this.excludedDomains),
        resource_filters: {
          documents_html: this.includeHtml,
          api_xhr: this.includeApi,
          images: this.includeImages,
          fonts: this.includeFonts,
          stylesheets: this.includeStyles,
          media: this.includeMedia
        },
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

      const result = await res.json();

      // Konfliktfall behandeln
      if (result.conflict) {
        this.conflictDialogData = result;
        this.isGenerating = false;
        this.render();
        return;
      }

      this.statusMessage = '✨ Skript erfolgreich generiert & mit Rezept gespeichert!';

      if (this.onScriptGenerated && result.script) {
        this.onScriptGenerated(result.script);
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
