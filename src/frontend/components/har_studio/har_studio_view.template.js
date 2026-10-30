/**
 * har_studio_view.template.js
 * Reines HTML-Template für das HAR Studio & Smart Converter.
 * Strikte Clean-Code-Trennung: Reines Markup ohne Geschäftslogik oder DOM-Zugriffe.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderHarStudioTemplate({
  selectedCount = 0,
  totalRequests = 0,
  activeCorrsCount = 0,
  allCorrsCount = 0,
  domainsCount = 0,
  groupsCount = 0,
  activeTab = 'domains',
  searchQuery = '',
  statusMessage = '',
  isGenerating = false,
  activeEditingTargetScript = null,
  tabContentHtml = '',
  generateModalHtml = '',
  conflictModalHtml = '',
  ruleModalHtml = '',
  totalBytes = 0
}) {
  const safeSearch = escapeHtml(searchQuery);
  const safeStatus = escapeHtml(statusMessage);
  const safeTargetName = activeEditingTargetScript ? escapeHtml(activeEditingTargetScript.name) : '';
  const totalKb = Math.round((totalBytes || 0) / 1024);

  return `
    <div id="har-studio-view-wrap" class="h-full w-full flex flex-col bg-[var(--bg-app)] overflow-hidden select-none font-sans relative">
      
      <!-- 1. STUDIO HEADER (Entrümpelt: Kompakt, Name im Tab, Aktionen fokussiert) -->
      <div class="px-5 py-2.5 panel-header flex items-center justify-between shrink-0 gap-4 har-studio-header">
        <div class="flex items-center space-x-2.5 min-w-0">
          <div class="w-7 h-7 rounded-lg tone-primary-bg border tone-primary-bd flex items-center justify-center tone-primary-fg shadow-sm shrink-0">
            <i data-lucide="sliders" class="w-3.5 h-3.5"></i>
          </div>
          <div class="flex items-center space-x-2 min-w-0">
            <span class="text-sm font-bold text-[var(--text-main)] truncate">HAR Studio & Smart Converter</span>
            ${activeEditingTargetScript ? `
              <span class="badge badge-amber ring-1 tone-warning-ring shrink-0 text-xs">
                <i data-lucide="edit-3" class="w-3 h-3"></i>
                <span>Re-Generierung für: ${safeTargetName}</span>
              </span>
            ` : ''}
          </div>
        </div>

        <!-- RECHTE AKTIONEN (AKTIV-ZÄHLER & GENERIEREN) -->
        <div class="flex items-center space-x-3 shrink-0">
          <span class="badge badge-indigo text-xs py-1 px-2.5 font-bold">
            <span class="font-bold text-sm tone-primary-fg mr-1">${selectedCount}</span> / ${totalRequests} aktiv
          </span>

          <button id="btn-open-in-flow-studio" class="btn btn-secondary btn-sm shrink-0 flex items-center gap-1.5 tone-primary-fg" title="Gefilterte Requests direkt als interaktiven Flow in Flow Studio öffnen">
            <i data-lucide="workflow" class="w-3.5 h-3.5 text-teal-400"></i>
            <span>In Flow Studio öffnen</span>
          </button>

          <button id="btn-open-generate-dialog" class="btn btn-primary btn-sm shrink-0 shadow flex items-center gap-1.5 ${isGenerating ? 'opacity-50 pointer-events-none' : ''}">
            <i data-lucide="${isGenerating ? 'loader-2' : 'sparkles'}" class="w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}"></i>
            <span>${activeEditingTargetScript ? 'Skript aktualisieren...' : 'Skript generieren...'}</span>
          </button>
        </div>
      </div>

      <!-- 2. STUDIO TABS & SUCHE -->
      <div class="px-5 flex items-center justify-between text-xs shrink-0 py-1.5 gap-3 flex-wrap border-b border-[var(--border-color)] bg-[var(--bg-subtle)]">
        <div class="flex items-center space-x-1 py-0.5">
          <button class="tab ${activeTab === 'domains' ? 'is-active' : ''}" data-tab="domains">
            <i data-lucide="globe" class="w-3.5 h-3.5 inline mr-1"></i> Domains & Filter (${domainsCount})
          </button>
          <button class="tab ${activeTab === 'correlations' ? 'is-active' : ''}" data-tab="correlations">
            <i data-lucide="key" class="w-3.5 h-3.5 inline mr-1"></i> Korrelation & Tokens ${allCorrsCount > 0 ? `<span class="badge badge-amber ml-1.5">${activeCorrsCount}/${allCorrsCount}</span>` : ''}
          </button>
          <button class="tab ${activeTab === 'groups' ? 'is-active' : ''}" data-tab="groups">
            <i data-lucide="folder" class="w-3.5 h-3.5 inline mr-1"></i> Schritte & Gruppen (${groupsCount})
          </button>
          <button class="tab ${activeTab === 'requests' ? 'is-active' : ''}" data-tab="requests">
            <i data-lucide="list" class="w-3.5 h-3.5 inline mr-1"></i> Alle Aufrufe (${totalRequests})
          </button>
        </div>

        <!-- SUCHE & STATUS MELDUNG -->
        <div class="flex items-center space-x-2 shrink-0">
          ${safeStatus ? `<div class="text-xs tone-success-fg font-mono mr-2">${safeStatus}</div>` : ''}
          <div class="relative flex items-center">
            <i data-lucide="search" class="w-3.5 h-3.5 absolute left-2.5 opacity-60 pointer-events-none"></i>
            <input type="text" id="har-search-input"
                   value="${safeSearch}"
                   placeholder="Filter & Suchen (Domain, URL, Token)..."
                   class="field pl-8 pr-7 py-1 text-xs font-mono w-64 focus:w-80">
            ${safeSearch ? `
              <button id="btn-clear-har-search" class="btn btn-icon absolute right-1 p-0.5" title="Suche zurücksetzen">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            ` : ''}
          </div>
        </div>
      </div>

      <!-- 3. STUDIO CONTENT BODY -->
      <div id="har-studio-content-body" class="flex-1 overflow-y-auto p-4 select-text">
        ${tabContentHtml}
      </div>

      <!-- 4. BOTTOM STATUS BAR -->
      <div class="px-5 py-2 text-[11px] flex items-center justify-between shrink-0 font-mono border-t border-[var(--border-color)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
        <div>💡 Alle Filter-Anweisungen werden als Rezept mit dem Skript gesichert und bleiben jederzeit editierbar.</div>
        <div>Gesamtvolumen: ${totalKb} KB</div>
      </div>

      <!-- 5. GENERATOR DIALOG MODAL -->
      ${generateModalHtml}

      <!-- 6. KONFLIKT- / WARN-MODAL -->
      ${conflictModalHtml}

      <!-- 7. KORRELATIONS-REGEL MODAL -->
      ${ruleModalHtml}

    </div>
  `;
}

export function renderGenerateModalTemplate({
  targetScriptName = '',
  targetEngine = 'k6_http',
  hasEvents = false,
  activeEditingTargetScript = null
}) {
  const safeCurrentName = escapeHtml(targetScriptName);

  return `
    <div id="har-generate-modal-overlay" class="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div class="panel border border-[var(--border-color)] rounded-xl shadow-2xl max-w-md w-full overflow-hidden text-[var(--text-main)]">
        
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between panel-header">
          <div class="flex items-center space-x-2.5">
            <div class="w-7 h-7 rounded tone-primary-bg-strong border tone-primary-bd flex items-center justify-center tone-primary-fg">
              <i data-lucide="sparkles" class="w-4 h-4"></i>
            </div>
            <span class="text-sm font-bold text-[var(--text-main)]">
              ${activeEditingTargetScript ? 'Skript re-generieren & sichern' : 'Neues Skript generieren'}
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
              <label class="flex items-center space-x-3 p-2.5 rounded-lg border ${targetEngine === 'k6_http' ? 'tone-primary-bg tone-primary-bd' : 'bg-[var(--bg-subtle)] border-[var(--border-color)]'} cursor-pointer hover-tone-primary-bd transition">
                <input type="radio" name="target_engine" value="k6_http" ${targetEngine === 'k6_http' ? 'checked' : ''} class="tone-primary-fg focus:ring-0">
                <div class="flex-1">
                  <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                    <span>⚡ Grafana k6 (HTTP Protokoll)</span>
                    <span class="badge badge-indigo text-[9px]">Standard</span>
                  </div>
                  <div class="text-[10px] text-[var(--text-muted)] mt-0.5">Erzeugt JavaScript (.js) für 50.000 VUs Lasttests mit HTTP-Metriken.</div>
                </div>
              </label>

              <label class="flex items-center space-x-3 p-2.5 rounded-lg border ${targetEngine === 'jmeter' ? 'tone-primary-bg tone-primary-bd' : 'bg-[var(--bg-subtle)] border-[var(--border-color)]'} cursor-pointer hover-tone-primary-bd transition">
                <input type="radio" name="target_engine" value="jmeter" ${targetEngine === 'jmeter' ? 'checked' : ''} class="tone-primary-fg focus:ring-0">
                <div class="flex-1">
                  <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                    <span>☕ Apache JMeter (XML Testplan)</span>
                    <span class="badge border tone-warning-bd tone-warning-fg text-[9px]">JMX</span>
                  </div>
                  <div class="text-[10px] text-[var(--text-muted)] mt-0.5">Erzeugt standardkonformes JMeter 5.6 XML (.jmx) mit HTTPSamplern.</div>
                </div>
              </label>

              <label class="flex items-center space-x-3 p-2.5 rounded-lg border ${targetEngine === 'k6_browser' ? 'tone-primary-bg tone-primary-bd' : 'bg-[var(--bg-subtle)] border-[var(--border-color)]'} ${hasEvents ? 'cursor-pointer hover-tone-primary-bd' : 'opacity-50 cursor-not-allowed'} transition">
                <input type="radio" name="target_engine" value="k6_browser" ${targetEngine === 'k6_browser' ? 'checked' : ''} ${hasEvents ? '' : 'disabled'} class="tone-primary-fg focus:ring-0">
                <div class="flex-1">
                  <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                    <span>🌐 Grafana k6 Browser (End-to-End)</span>
                    ${hasEvents ? '<span class="badge badge-emerald text-[9px]">Events bereit</span>' : '<span class="badge badge-slate text-[9px]">Keine Events erfasst</span>'}
                  </div>
                  <div class="text-[10px] text-[var(--text-muted)] mt-0.5">Erzeugt Playwright-basiertes k6 Browser-Skript (.browser.js) aus DOM-Events.</div>
                </div>
              </label>

              <label class="flex items-center space-x-3 p-2.5 rounded-lg border ${targetEngine === 'flow' ? 'tone-primary-bg tone-primary-bd' : 'bg-[var(--bg-subtle)] border-[var(--border-color)]'} cursor-pointer hover-tone-primary-bd transition">
                <input type="radio" name="target_engine" value="flow" ${targetEngine === 'flow' ? 'checked' : ''} class="tone-primary-fg focus:ring-0">
                <div class="flex-1">
                  <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
                    <span>🔀 Visual Postman Flow (.flow.json)</span>
                    <span class="badge badge-teal text-[9px]">Flow Studio</span>
                  </div>
                  <div class="text-[10px] text-[var(--text-muted)] mt-0.5">Erzeugt einen modularen, interaktiven Canvas-Flow mit Transaktionen, Wires und Checks.</div>
                </div>
              </label>
            </div>
          </div>

          <!-- 2. DATEINAME -->
          <div class="space-y-1">
            <label class="font-semibold text-[var(--text-main)] block">Zieldateiname:</label>
            <input type="text" id="modal-target-script-name" value="${safeCurrentName}" class="field w-full font-mono text-xs">
          </div>

          <div class="p-2.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] flex items-center gap-2">
            <i data-lucide="info" class="w-4 h-4 tone-primary-fg shrink-0"></i>
            <span>Alle Filter- & Korrelationseinstellungen werden im Rezept <code class="tone-primary-fg">.har.recipe.json</code> mitgesichert.</span>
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

export function renderConflictModalTemplate({ conflictDialogData }) {
  if (!conflictDialogData) return '';
  const c = conflictDialogData;
  const isManual = c.conflict_type === 'manual_edits';
  const safeTargetName = escapeHtml(c.target_script_name || '');
  const safeMessage = escapeHtml(c.message || '');

  return `
    <div id="har-conflict-modal-overlay" class="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div class="panel border ${isManual ? 'tone-warning-bd' : 'tone-primary-bd'} rounded-xl shadow-2xl max-w-lg w-full overflow-hidden text-[var(--text-main)]">
        
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center space-x-3 ${isManual ? 'tone-warning-bg' : 'tone-primary-bg'}">
          <div class="w-8 h-8 rounded-full ${isManual ? 'tone-warning-bg-strong tone-warning-fg' : 'tone-primary-bg-strong tone-primary-fg'} flex items-center justify-center shrink-0">
            <i data-lucide="${isManual ? 'alert-triangle' : 'help-circle'}" class="w-4 h-4"></i>
          </div>
          <div>
            <div class="text-sm font-bold text-[var(--text-main)]">
              ${isManual ? '⚠️ Manuelle Skript-Änderungen erkannt' : 'Datei existiert bereits'}
            </div>
            <div class="text-[11px] text-[var(--text-muted)]">${safeTargetName}</div>
          </div>
        </div>

        <div class="p-5 space-y-3 text-xs leading-relaxed">
          <p class="text-[var(--text-main)]">
            ${safeMessage}
          </p>
          ${isManual ? `
            <div class="p-3 rounded tone-warning-bg border tone-warning-bd tone-warning-fg text-[11px]">
              <strong>Hinweis:</strong> Wenn du überschreibst, wird das Skript vollständig durch den neuen Stand aus dem HAR ersetzt.
            </div>
          ` : ''}
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] flex items-center justify-end space-x-2 panel-footer flex-wrap gap-y-2">
          <button id="btn-conflict-cancel" class="btn btn-secondary btn-sm">Abbrechen</button>
          <button id="btn-conflict-new-name" class="btn btn-secondary btn-sm tone-primary-fg hover-tone-primary-bd">
            Als neues Skript speichern
          </button>
          <button id="btn-conflict-overwrite" class="btn btn-sm ${isManual ? 'tone-warning-solid hover-tone-warning-solid text-white' : 'btn-primary'} shadow">
            Trotzdem überschreiben
          </button>
        </div>

      </div>
    </div>
  `;
}

export function renderLoadingTemplate() {
  return `
    <div id="har-studio-loading-wrap" class="h-full w-full flex items-center justify-center bg-[var(--bg-app)] text-[var(--text-main)] select-none font-sans">
      <div class="text-center space-y-4 max-w-sm p-6">
        <div class="w-10 h-10 border-4 tone-primary-bd border-t-transparent rounded-full animate-spin mx-auto"></div>
        <div class="text-sm font-semibold text-[var(--text-main)]">HAR Studio lädt & analysiert Aufzeichnung...</div>
        <div class="text-xs text-[var(--text-muted)]">Scannt nach Domains, Third-Party Trackern, Transaktionsgruppen und dynamischen Tokens...</div>
      </div>
    </div>
  `;
}

export function renderSessionExpiredTemplate() {
  return `
    <div id="har-studio-session-wrap" class="h-full w-full flex items-center justify-center bg-[var(--bg-app)] p-6 text-center select-none font-sans">
      <div class="space-y-3 max-w-sm">
        <div class="w-10 h-10 rounded-full tone-primary-bg border tone-primary-bd flex items-center justify-center tone-primary-fg mx-auto">
          <i data-lucide="lock" class="w-5 h-5"></i>
        </div>
        <div class="text-sm font-bold text-[var(--text-main)]">Anmeldung erforderlich</div>
        <div class="text-xs text-[var(--text-muted)]">Die Sitzung ist abgelaufen. Bitte melden Sie sich an, um die Aufzeichnung zu laden.</div>
        <button id="btn-har-relogin" class="btn btn-primary btn-sm mt-1">
          <i data-lucide="log-in" class="w-3.5 h-3.5"></i>
          <span>Jetzt anmelden</span>
        </button>
      </div>
    </div>
  `;
}

export function renderErrorTemplate({ statusMessage = '' }) {
  const safeMessage = escapeHtml(statusMessage);
  return `
    <div id="har-studio-error-wrap" class="h-full w-full flex items-center justify-center bg-[var(--bg-app)] p-6 text-center select-none font-sans">
      <div class="space-y-3 max-w-md">
        <i data-lucide="alert-triangle" class="w-10 h-10 tone-danger-fg mx-auto"></i>
        <div class="text-sm font-bold text-[var(--text-main)]">HAR Studio konnte nicht geladen werden</div>
        <div class="text-xs tone-danger-fg">${safeMessage}</div>
        <button id="btn-retry-har-analysis" class="btn btn-primary btn-sm mt-2">
          <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
          <span>Erneut versuchen</span>
        </button>
      </div>
    </div>
  `;
}
