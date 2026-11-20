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
import { HarRecordingInspector } from './har_recording_inspector.js?v=20261110a';
import { HarHttpGenerator } from './har_http_generator.js';
import { HarBrowserStudio } from './har_browser_studio.js';
import {
  renderHarStudioTemplate,
  renderGenerateModalTemplate,
  renderConflictModalTemplate,
  renderLoadingTemplate,
  renderSessionExpiredTemplate,
  renderErrorTemplate
} from './har_studio_view.template.js';
import { logService } from '../../services/log_service.js';
import { harToFlowIR } from '@shared/flow/transpile/har_to_flow.js';
import { scanHarEntriesWithCatalogRules } from '@shared/flow/correlate/correlation_rules_catalog.js';

export class HarStudioView {
  constructor(onScriptGenerated, onOpenRecorder = null, onOpenFlowStudio = null) {
    this.onScriptGenerated = onScriptGenerated;
    this.onOpenRecorder = onOpenRecorder;
    this.onOpenFlowStudio = onOpenFlowStudio;
    this.studioMode = 'inspector'; // 'inspector' | 'http_generator' | 'browser_generator' | 'legacy_converter'
    this.recordingInspector = new HarRecordingInspector(this);
    this.httpGenerator = new HarHttpGenerator(this);
    this.browserStudio = new HarBrowserStudio(this);
    this.container = null;
    this.project = null;
    this.script = null;
    this.analysis = null;
    this.activeTab = 'domains'; // 'domains' | 'correlations' | 'groups' | 'requests'
    this.sessionExpired = false;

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

  setStudioMode(mode) {
    this.studioMode = mode;
    this.render();
  }

  async open(project, script, container, existingRecipe = null, targetScript = null) {
    if (container) this.container = container;
    this.project = project;
    this.script = script;
    this.existingRecipe = existingRecipe || targetScript?.script_options_json?.har_recipe || null;
    this.activeEditingTargetScript = targetScript;
    this.hasManualEdits = false;

    if (targetScript?.has_manual_edits) {
      this.hasManualEdits = true;
    } else if (this.existingRecipe?.generated_content_hash && targetScript?.content) {
      if (window.crypto && window.crypto.subtle) {
        try {
          const msgUint8 = new TextEncoder().encode(targetScript.content || '');
          const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
          const hashArray = Array.from(new Uint8Array(hashBuffer));
          const currentHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
          if (currentHash !== this.existingRecipe.generated_content_hash) {
            this.hasManualEdits = true;
          }
        } catch (_) {}
      }
    }

    if (this.existingRecipe || targetScript) {
      const engine = this.existingRecipe?.target_engine || 
                     targetScript?.script_options_json?.har_recipe?.target_engine ||
                     (targetScript?.name?.endsWith('.browser.js') ? 'k6_browser' : (targetScript?.name?.endsWith('.jmx') ? 'jmeter' : 'k6_http'));
      this.targetEngine = engine;
      this.targetScriptName = this.existingRecipe?.target_script_name || targetScript?.name || '';
      this.studioMode = engine === 'k6_browser' ? 'browser_generator' : 'http_generator';
    } else {
      this.studioMode = 'inspector';
    }

    this.isLoading = true;
    this.statusMessage = '';
    this.searchQuery = '';
    this.showGenerateModal = false;
    if (this.httpGenerator && typeof this.httpGenerator.reset === 'function') {
      this.httpGenerator.reset();
      if (this.targetEngine === 'jmeter') {
        this.httpGenerator.scriptPreviewEngine = 'jmeter';
      } else if (this.targetEngine === 'k6_browser') {
        this.httpGenerator.scriptPreviewEngine = 'k6_browser';
      } else {
        this.httpGenerator.scriptPreviewEngine = 'k6_http';
      }
    }

    // Prüfen ob Interaktions-Events vorhanden sind
    const rawEvents = (script.script_options_json?.raw_events_json) || script.raw_events_json;
    this.hasEvents = !!rawEvents;

    this.render();

    try {
      const token = localStorage.getItem('luprunner_token');
      let res = await fetch(`/api/v1/projects/${project.id}/har/scripts/${script.id}/analysis`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      // Kurzer Retry bei 404 (z.B. wenn Skript frisch aus Recorder gespeichert wurde)
      if (res.status === 404) {
        await new Promise(r => setTimeout(r, 350));
        res = await fetch(`/api/v1/projects/${project.id}/har/scripts/${script.id}/analysis`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }

      if (!res.ok) {
        if (res.status === 401) {
          logService.warn('Ihre Sitzung ist abgelaufen. Bitte erneut anmelden.', 'Session');
          if (window.authModal) {
            window.authModal.open('login');
          }
          this.sessionExpired = true;
          this.isLoading = false;
          this.render();
          return;
        }
        const err = await res.json().catch(() => ({ detail: 'HTTP ' + res.status }));
        throw new Error(err.detail || 'Fehler beim Laden der HAR-Analyse');
      }

      this.sessionExpired = false;
      this.analysis = await res.json();

      // Aktive Regeln aus dem Katalog (Microsoft, Oracle, SAP & Eigene Regeln) mit den HAR-Entries abgleichen
      if (this.analysis && Array.isArray(this.analysis.entries)) {
        const existingCorrs = this.analysis.correlations || [];
        const catalogMatches = scanHarEntriesWithCatalogRules(this.analysis.entries, existingCorrs);
        if (catalogMatches.length > 0) {
          this.analysis.correlations = [...existingCorrs, ...catalogMatches];
        }
      }

      // SLAs für das Projekt abrufen (aus DB)
      try {
        const slaRes = await fetch(`/api/v1/projects/${project.id}/slas`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (slaRes.ok) {
          this.availableSlas = await slaRes.json();
        }
      } catch (_) {}

      if (this.existingRecipe) {
        this.applyRecipe(this.existingRecipe);
        this.studioMode = this.targetEngine === 'k6_browser' ? 'browser_generator' : 'http_generator';
      } else if (this.activeEditingTargetScript) {
        const engine = this.activeEditingTargetScript.script_options_json?.har_recipe?.target_engine ||
                       (this.activeEditingTargetScript.name?.endsWith('.browser.js') ? 'k6_browser' : 'k6_http');
        this.targetEngine = engine;
        this.targetScriptName = this.activeEditingTargetScript.name;
        this.studioMode = engine === 'k6_browser' ? 'browser_generator' : 'http_generator';
      } else {
        this.studioMode = 'inspector';
        this.initDefaultSelections();
      }

      if (this.analysis && (!this.analysis.entries || this.analysis.entries.length === 0)) {
        logService.info(`HAR '${script.name}' enthält keine HTTP-Requests (Aufzeichnung war leer oder vorzeitig abgebrochen).`, 'HAR Studio');
      }
    } catch (e) {
      this.statusMessage = `Fehler: ${e.message}`;
      logService.error(this.statusMessage, 'HAR Studio');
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

    // Filterregeln aus Settings (HAR Auto-Filter & Cleaning) anwenden
    try {
      const raw = localStorage.getItem('luprunner_settings');
      if (raw) {
        const s = JSON.parse(raw);
        const filterSettings = s.harFilterSettings;
        if (filterSettings) {
          // 1. Domain Blacklist aus Settings
          if (filterSettings.filterTrackingDomains && filterSettings.blacklistedDomains) {
            const customBlacklist = filterSettings.blacklistedDomains.split(',').map(d => d.trim().toLowerCase()).filter(Boolean);
            (this.analysis.domains || []).forEach(d => {
              const domainLower = d.domain.toLowerCase();
              if (customBlacklist.some(bl => domainLower.includes(bl))) {
                this.excludedDomains.add(d.domain);
              }
            });
          }
          // 2. Statische Assets Schalter
          if (filterSettings.filterStaticAssets) {
            this.includeImages = false;
            this.includeFonts = false;
            this.includeStyles = false;
            this.includeMedia = false;
          }
        }
      }
    } catch (e) {
      console.warn('Fehler beim Anwenden der HAR Filter-Settings:', e);
    }

    this.recalculateSelectedEntries();

    // Korrelations-Regeln standardmäßig aktivieren
    this.approvedCorrelations = new Set(
      (this.getAllCorrelations() || []).map(c => c.id)
    );

    // Zielname vorbelegen
    this.targetEngine = 'k6_http';
    this.targetScriptName = this.getDefaultTargetName('k6_http');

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

    if (this.httpGenerator) {
      if (recipe.allowed_hosts && Array.isArray(recipe.allowed_hosts)) {
        this.httpGenerator.allowedHosts = new Set(recipe.allowed_hosts);
        this.httpGenerator.hostsInitialized = true;
      }
      if (recipe.allowed_document_types && Array.isArray(recipe.allowed_document_types)) {
        this.httpGenerator.allowedDocumentTypes = new Set(recipe.allowed_document_types);
      }
      if (recipe.excluded_entry_ids && Array.isArray(recipe.excluded_entry_ids)) {
        this.httpGenerator.excludedEntryIds = new Set(recipe.excluded_entry_ids);
      }
      if (recipe.deleted_entry_ids && Array.isArray(recipe.deleted_entry_ids)) {
        this.httpGenerator.deletedEntryIds = new Set(recipe.deleted_entry_ids);
      }
      if (recipe.test_rules && Array.isArray(recipe.test_rules)) {
        this.httpGenerator.testRules = recipe.test_rules;
      }
      if (recipe.sla_assignments && typeof recipe.sla_assignments === 'object') {
        this.httpGenerator.slaAssignments = { ...recipe.sla_assignments };
      }
      if (recipe.transactions && Array.isArray(recipe.transactions)) {
        this.httpGenerator.transactions = recipe.transactions;
        this.httpGenerator.transactionsInitialized = true;
      }
      if (recipe.entry_transaction_map && typeof recipe.entry_transaction_map === 'object') {
        // Gespeichert sind nur explizite Zuweisungen. Fehlende Requests gehören
        // implizit zur Standard-Transaktion – hier zur Laufzeit wieder ergänzen.
        const restoredMap = { ...recipe.entry_transaction_map };
        const defaultTxId = this.httpGenerator.transactions?.[0]?.id || null;
        if (defaultTxId) {
          (this.analysis?.entries || []).forEach(e => {
            if (!restoredMap[e.id]) {
              restoredMap[e.id] = defaultTxId;
            }
          });
        }
        this.httpGenerator.entryTransactionMap = restoredMap;
      }
      if (recipe.header_export_mode) {
        this.httpGenerator.headerExportMode = recipe.header_export_mode;
      }
      if (recipe.export_cookies !== undefined) {
        this.httpGenerator.exportCookies = !!recipe.export_cookies;
      }
      if (recipe.target_engine === 'jmeter' || this.targetEngine === 'jmeter') {
        this.httpGenerator.scriptPreviewEngine = 'jmeter';
      } else if (recipe.target_engine === 'k6_browser' || this.targetEngine === 'k6_browser') {
        this.httpGenerator.scriptPreviewEngine = 'k6_browser';
      } else {
        this.httpGenerator.scriptPreviewEngine = 'k6_http';
      }
    }
  }

  getAllCorrelations() {
    const autoCorrs = this.analysis?.correlations || [];
    return [...autoCorrs, ...this.customCorrelations];
  }

  recalculateSelectedEntries() {
    if (!this.analysis) return;
    this.selectedEntryIds = new Set();

    let customExts = [];
    let filter304 = false;
    try {
      const raw = localStorage.getItem('luprunner_settings');
      if (raw) {
        const s = JSON.parse(raw);
        if (s.harFilterSettings) {
          filter304 = !!s.harFilterSettings.filterStatus304;
          if (s.harFilterSettings.filterStaticAssets && s.harFilterSettings.ignoredExtensions) {
            customExts = s.harFilterSettings.ignoredExtensions.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
          }
        }
      }
    } catch (e) {}

    (this.analysis.entries || []).forEach(e => {
      // 1. Domain Check
      if (this.excludedDomains.has(e.domain)) return;

      // 2. HTTP 304 Cache-Hits Filter
      if (filter304 && e.status === 304) return;

      // 3. Dateiendungs-Filter
      if (customExts.length > 0 && e.url) {
        const urlPath = e.url.split('?')[0].toLowerCase();
        if (customExts.some(ext => urlPath.endsWith(ext))) return;
      }

      // 4. Kategorie Check (Checked = Bleibt drin)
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

  getDefaultTargetName(engine = this.targetEngine) {
    const raw = this.script?.script_options_json?.display_name || this.script?.name || 'test';
    const stem = raw.replace(/\.(har|js|jmx|browser\.js)$/i, '');
    if (engine === 'jmeter') return `${stem}.jmx`;
    if (engine === 'k6_browser') return `${stem}.browser.js`;
    return `${stem}.js`;
  }

  promptForScriptName(engine = this.targetEngine) {
    const defaultName = this.getDefaultTargetName(engine);
    const engineLabel = engine === 'jmeter' ? 'JMeter-Skript (.jmx)' : (engine === 'k6_browser' ? 'k6 Browser-Skript (.browser.js)' : 'k6 HTTP-Skript (.js)');
    const entered = window.prompt(
      `Name für das ${engineLabel} eingeben:\n(Wird im Hauptordner "Skripte" gespeichert)`,
      defaultName
    );
    if (!entered || !entered.trim()) return null;
    let clean = entered.trim();
    if (engine === 'jmeter' && !clean.endsWith('.jmx')) {
      clean = clean.replace(/\.[^.]+$/, '') + '.jmx';
    } else if (engine === 'k6_browser' && !clean.endsWith('.browser.js')) {
      clean = clean.replace(/\.[^.]+$/, '') + '.browser.js';
    } else if (engine === 'k6_http' && !clean.endsWith('.js')) {
      clean = clean.replace(/\.[^.]+$/, '') + '.js';
    }
    this.targetScriptName = clean;
    return clean;
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    if (this.isLoading) {
      this.container.innerHTML = renderLoadingTemplate();
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    if (this.sessionExpired && !this.analysis) {
      this.container.innerHTML = renderSessionExpiredTemplate();
      if (window.lucide) window.lucide.createIcons();
      this.container.querySelector('#btn-har-relogin')?.addEventListener('click', () => {
        if (window.authModal) window.authModal.open('login');
      });
      return;
    }

    if (this.statusMessage && !this.analysis) {
      this.container.innerHTML = renderErrorTemplate({ statusMessage: this.statusMessage });
      if (window.lucide) window.lucide.createIcons();
      this.container.querySelector('#btn-retry-har-analysis')?.addEventListener('click', () => {
        this.open(this.project, this.script, this.container, this.existingRecipe, this.activeEditingTargetScript);
      });
      return;
    }

    // Moderne Dual-Engine Studio Modi (Grafana k6 Cloud Style)
    if (this.studioMode === 'inspector') {
      this.recordingInspector.render(this.container);
      return;
    }

    if (this.studioMode === 'http_generator') {
      this.httpGenerator.render(this.container);
      return;
    }

    if (this.studioMode === 'browser_generator') {
      this.browserStudio.render(this.container);
      return;
    }

    const totalRequests = this.analysis?.total_requests || 0;
    const selectedCount = this.selectedEntryIds.size;
    const allCorrs = this.getAllCorrelations();
    const activeCorrsCount = allCorrs.filter(c => this.approvedCorrelations.has(c.id)).length;
    const domainsCount = (this.analysis?.domains || []).length;
    const groupsCount = (this.analysis?.groups || []).length;

    const tabContentHtml = this.renderTabContent();
    const generateModalHtml = this.showGenerateModal ? renderGenerateModalTemplate({
      targetScriptName: this.getDefaultTargetName(),
      targetEngine: this.targetEngine,
      hasEvents: this.hasEvents,
      activeEditingTargetScript: this.activeEditingTargetScript
    }) : '';
    const conflictModalHtml = this.conflictDialogData ? renderConflictModalTemplate({
      conflictDialogData: this.conflictDialogData
    }) : '';
    const ruleModalHtml = this.isRuleModalOpen ? renderRuleModal(this) : '';

    this.container.innerHTML = renderHarStudioTemplate({
      selectedCount,
      totalRequests,
      activeCorrsCount,
      allCorrsCount: allCorrs.length,
      domainsCount,
      groupsCount,
      activeTab: this.activeTab,
      searchQuery: this.searchQuery,
      statusMessage: this.statusMessage,
      isGenerating: this.isGenerating,
      activeEditingTargetScript: this.activeEditingTargetScript,
      tabContentHtml,
      generateModalHtml,
      conflictModalHtml,
      ruleModalHtml,
      totalBytes: this.analysis?.stats?.total_bytes || 0
    });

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

    // 3b. In Flow Studio öffnen
    this.container.querySelector('#btn-open-in-flow-studio')?.addEventListener('click', async () => {
      try {
        let rawHar = this.script?.content;
        if (!rawHar && this.script?.id && this.project?.id) {
          const token = localStorage.getItem('luprunner_token');
          const res = await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.script.id}`, {
            headers: token ? { 'Authorization': `Bearer ${token}` } : {}
          });
          if (res.ok) {
            const full = await res.json();
            rawHar = full.content;
            this.script.content = full.content;
          }
        }
        if (!rawHar && this.analysis?.entries) {
          rawHar = {
            log: {
              version: '1.2',
              creator: { name: 'Luprunner HarStudio' },
              pages: this.analysis.pages || [],
              entries: this.analysis.entries || []
            }
          };
        }
        if (!rawHar) {
          alert('Kein HAR-Inhalt vorhanden zum Übertragen ins Flow Studio.');
          return;
        }

        const options = {
          name: (this.script?.name || 'Flow').replace(/\.har$/i, ''),
          includeImages: this.includeImages,
          includeFonts: this.includeFonts,
          includeStyles: this.includeStyles,
          includeMedia: this.includeMedia,
          includeHtml: this.includeHtml,
          includeApi: this.includeApi,
          selectedEntryIds: this.selectedEntryIds && this.selectedEntryIds.size > 0 ? Array.from(this.selectedEntryIds) : null,
          excludedDomains: Array.from(this.excludedDomains || [])
        };

        const flow = harToFlowIR(rawHar, options);
        const flowName = `${(this.script?.name || 'flow').replace(/\.har$/i, '')}.flow.json`;
        const syntheticScript = {
          name: flowName,
          isNew: true
        };
        if (this.onOpenFlowStudio) {
          this.onOpenFlowStudio(flow, syntheticScript);
        } else if (window.app && typeof window.app.openFlowStudioView === 'function') {
          window.app.openFlowStudioView(flow, syntheticScript, this.project);
        }
      } catch (err) {
        alert(`Fehler beim Erzeugen des Flows aus dem HAR: ${err.message}`);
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
          const stem = (this.script.name || 'user_flow').replace(/\.(har|js|jmx|flow\.json)$/i, '');
          const ext = this.targetEngine === 'flow' ? '.flow.json' : (this.targetEngine === 'jmeter' ? '.jmx' : (this.targetEngine === 'k6_browser' ? '.browser.js' : '.js'));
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

      // Spezialfall: Flow Studio (.flow.json) wird direkt im Frontend als IR transpiliert und gesichert
      if (this.targetEngine === 'flow') {
        let rawHar = this.script.raw_har_content || this.script.content;
        if (!rawHar && this.script.id && this.project?.id) {
          const res = await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.script.id}`, {
            headers: token ? { 'Authorization': `Bearer ${token}` } : {}
          });
          if (res.ok) {
            const full = await res.json();
            rawHar = full.content;
            this.script.content = full.content;
          }
        }
        if (!rawHar && this.analysis?.entries) {
          rawHar = {
            log: {
              version: '1.2',
              creator: { name: 'Luprunner HarStudio' },
              pages: this.analysis.pages || [],
              entries: this.analysis.entries || []
            }
          };
        }

        const options = {
          name: (this.targetScriptName || this.script.name || 'Flow').replace(/\.(flow\.json|flow|har)$/i, ''),
          includeImages: this.includeImages,
          includeFonts: this.includeFonts,
          includeStyles: this.includeStyles,
          includeMedia: this.includeMedia,
          includeHtml: this.includeHtml,
          includeApi: this.includeApi,
          selectedEntryIds: this.selectedEntryIds && this.selectedEntryIds.size > 0 ? Array.from(this.selectedEntryIds) : null,
          excludedDomains: Array.from(this.excludedDomains || [])
        };

        const flow = harToFlowIR(rawHar, options);
        const flowContent = JSON.stringify(flow, null, 2);

        let finalName = this.targetScriptName || `${(this.script.name || 'flow').replace(/\.har$/i, '')}.flow.json`;
        if (!finalName.toLowerCase().endsWith('.flow.json')) finalName += '.flow.json';

        const existing = (this.project?.scripts || []).find(s => (s.name || '').toLowerCase() === finalName.toLowerCase());
        let savedScript = null;

        if (existing && !overwriteConfirmed) {
          this.conflictDialogData = { target_script_name: finalName };
          this.isGenerating = false;
          this.render();
          return;
        }

        if (existing && overwriteConfirmed) {
          const res = await fetch(`/api/v1/projects/${this.project.id}/scripts/${existing.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) },
            body: JSON.stringify({ content: flowContent })
          });
          if (res.ok) savedScript = await res.json();
        } else if (this.project?.id) {
          const res = await fetch(`/api/v1/projects/${this.project.id}/scripts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) },
            body: JSON.stringify({ name: finalName, content: flowContent, script_options_json: {} })
          });
          if (res.ok) savedScript = await res.json();
        }

        this.isGenerating = false;
        if (window.app?.explorer?.loadProjects) {
          await window.app.explorer.loadProjects();
        }

        if (window.app?.appHeader) {
          window.app.appHeader.showMessage(`Flow '${finalName}' erfolgreich aus HAR generiert!`, 'success');
        }

        if (this.onOpenFlowStudio) {
          this.onOpenFlowStudio(flow, savedScript || { name: finalName, isNew: true });
        }
        return;
      }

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
