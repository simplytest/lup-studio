/**
 * recording_flow_wizard.template.js
 * Reines HTML-Template für den vierstufigen Recording-to-Flow Wizard.
 *
 * Strikte Clean-Code-Trennung gemäß AGENTS.md Rule 1 & Rule 7:
 * Reines Markup mit escapeHtml, keine DOM-Zugriffe, keine Inline-Styles.
 */

import { escapeHtml } from '../../utils/html.js';
import { listDateFormatPresets, describeDateFormat } from '@shared/flow/expr/date_formats.js';

/**
 * Baut die <option>-Liste für die dynamische Datums-Formatwahl.
 * Enthält alle App-Default-Presets sowie – falls der Aufnahmewert einem eigenen
 * Format entspricht – zusätzlich dieses Format.
 */
function renderDateFormatOptions(selectedRef, detectedRef) {
  const presets = listDateFormatPresets();
  const known = new Set(presets.map(preset => preset.id));
  const rows = presets.map(preset => {
    const selected = preset.id === selectedRef ? ' selected' : '';
    return `<option value="${escapeHtml(preset.id)}"${selected}>${escapeHtml(preset.label)}</option>`;
  });
  if (detectedRef && !known.has(detectedRef)) {
    const selected = detectedRef === selectedRef ? ' selected' : '';
    rows.push(`<option value="${escapeHtml(detectedRef)}"${selected}>${escapeHtml(describeDateFormat(detectedRef))}</option>`);
  }
  return rows.join('');
}

const WIZARD_STEPS = [
  { num: 1, title: 'Requests', subtitle: 'Auswahl & Vorschau', icon: 'list-filter' },
  { num: 2, title: 'Regeln', subtitle: 'Validierung & Extraktion', icon: 'key-round' },
  { num: 3, title: 'Replay', subtitle: 'Event-Ablauf & Abgleich', icon: 'play-circle' },
  { num: 4, title: 'Ergebnisse', subtitle: 'Ausgaben auswählen', icon: 'file-code' }
];

export function getHarDisplayName(script) {
  if (!script) return '';
  const opts = script.script_options_json || {};
  const disp = opts.display_name || script.display_name || '';
  const isUuidLike = (val) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.har)?$/i.test(String(val || '').trim());
  if (disp && !isUuidLike(disp)) return disp;
  if (opts.target_url) {
    try {
      const u = new URL(opts.target_url);
      return `${u.hostname}${u.pathname && u.pathname !== '/' ? u.pathname : ''}`;
    } catch (_) {}
  }
  const physicalName = String(script.name || '').replace(/\.har$/i, '');
  if (physicalName && !isUuidLike(physicalName)) return physicalName;
  return 'Recording';
}

export function renderRecordingFlowWizardTemplate(state) {
  const currentStep = state.currentStep || 1;
  const primaryScriptName = state.primaryHarScript
    ? getHarDisplayName(state.primaryHarScript)
    : 'Noch keine Primär-HAR gewählt';
  const replayScriptName = state.replayHarScript
    ? getHarDisplayName(state.replayHarScript)
    : state.isRunningReplay
      ? 'Event-Replay läuft'
      : state.replayAnalysis
        ? 'Replay-HAR (In-Memory)'
        : 'Wird automatisch aufgezeichnet';

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      <!-- WIZARD HEADER & 4-SCHRITTE STEPPER -->
      <div class="px-5 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-darkest)] shrink-0 space-y-2.5">
        <div class="flex items-center justify-between gap-4 flex-wrap">
          <div class="flex items-center space-x-2.5">
            <div class="w-7 h-7 rounded-lg tone-primary-bg border tone-primary-bd flex items-center justify-center tone-primary-fg">
              <i data-lucide="wand-2" class="w-4 h-4"></i>
            </div>
            <div>
              <div class="flex items-center space-x-2">
                <span class="text-xs font-bold text-[var(--text-main)]">HAR bearbeiten &amp; Ausgaben erstellen</span>
                <span class="badge badge-indigo text-[10px] font-mono">Schritt ${escapeHtml(currentStep)} / 4</span>
              </div>
              <div class="text-[11px] text-[var(--text-muted)] flex items-center gap-3 font-mono">
                <span>Primär: <strong class="text-[var(--text-main)]">${escapeHtml(primaryScriptName)}</strong></span>
                <span>·</span>
                <span>Replay: <strong class="text-[var(--text-main)]">${escapeHtml(replayScriptName)}</strong></span>
              </div>
            </div>
          </div>

          <div class="flex items-center space-x-2">
            <button id="btn-wizard-discard" class="btn btn-secondary btn-sm" title="Nicht gespeicherte Verarbeitung verwerfen und Wizard schließen">Verwerfen</button>
            ${currentStep > 1 ? `
              <button id="btn-wizard-prev" class="btn btn-secondary btn-sm flex items-center gap-1.5 py-1 px-2.5">
                <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
                <span>Zurück</span>
              </button>
            ` : ''}
            ${currentStep < 4 ? `
              <button id="btn-wizard-next" class="btn btn-primary btn-sm flex items-center gap-1.5 py-1 px-3" ${!state.primaryHarScript && !state.primaryAnalysis ? 'disabled' : ''}>
                <span>Weiter</span>
                <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
              </button>
            ` : ''}
            ${currentStep === 2 ? `
              <button id="btn-wizard-skip-step" class="btn btn-secondary btn-sm" title="Regeln ohne Änderungen überspringen">Überspringen</button>
            ` : ''}
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
          ${WIZARD_STEPS.map(s => {
            const isActive = s.num === currentStep;
            const isDone = s.num < currentStep;
            const variant = isActive ? 'btn-primary' : 'btn-secondary';
            const disabledCls = (!isActive && !isDone) ? 'opacity-50' : '';
            return `
              <button class="btn ${variant} wizard-step-btn px-3 py-2 rounded text-left flex items-center justify-start space-x-2 w-full ${disabledCls}" data-step="${escapeHtml(s.num)}">
                <i data-lucide="${isDone ? 'check-circle-2' : escapeHtml(s.icon)}" class="w-4 h-4 shrink-0"></i>
                <div class="min-w-0 text-left">
                  <div class="text-xs font-medium truncate">${escapeHtml(s.title)}</div>
                  <div class="text-[10px] opacity-75 truncate">${escapeHtml(s.subtitle)}</div>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <!-- STATUS / NOTIFICATION BANNER -->
      ${state.notice ? `
        <div class="mx-5 mt-3 px-3 py-2 rounded border text-xs flex items-center justify-between shrink-0 ${
          state.notice.type === 'error'
            ? 'tone-danger-bg tone-danger-bd tone-danger-fg'
            : state.notice.type === 'info'
              ? 'tone-primary-bg tone-primary-bd tone-primary-fg'
              : 'tone-success-bg tone-success-bd tone-success-fg'
        }">
          <div class="flex items-center space-x-2">
            <i data-lucide="${state.notice.type === 'error' ? 'alert-triangle' : 'check-circle'}" class="w-4 h-4 shrink-0"></i>
            <span>${escapeHtml(state.notice.text)}</span>
          </div>
          <button id="btn-wizard-dismiss-notice" class="btn btn-icon p-0.5">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      ` : ''}

      <!-- STEP BODY -->
      <div class="flex-1 overflow-y-auto p-5">
        ${renderStepBody(currentStep, state)}
      </div>
    </div>
  `;
}

function renderStepBody(step, state) {
  switch (step) {
    case 1:
      return renderStep1Recording(state);
    case 2:
      return renderRulesAndValidation(state);
    case 3:
      return renderStep3ReplayEvents(state);
    case 4:
      return renderOutputSelection(state);
    default:
      return renderStep1Recording(state);
  }
}

/**
 * SCHRITT 1: HAR RECORDING (Neue Browser-Aufnahme starten ODER bestehende HAR wählen)
 */
function renderStep1Recording(state) {
  const harScripts = (state.project?.scripts || []).filter(s =>
    (s.name || '').toLowerCase().endsWith('.har') && !(s.name || '').toLowerCase().endsWith('.original.har')
  );
  const primaryEntriesCount = state.primaryAnalysis?.entries?.length || 0;
  const primaryEventsCount = (state.primaryAnalysis?.browser_events || state.primaryEvents || []).length;

  return `
    <div class="content-full compact-section-stack wizard-recording-options">
      <!-- OPTION A: NEUE LIVE BROWSER-AUFZEICHNUNG STARTEN -->
      <div class="panel p-4 space-y-4">
        <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
          <div class="flex items-center space-x-2">
            <i data-lucide="video" class="w-4 h-4 tone-danger-fg"></i>
            <h3 class="text-xs font-bold text-[var(--text-main)]">Option A: Neue Primär-Aufnahme (HAR + Browser-Events) starten</h3>
          </div>
          ${state.isRecordingPrimary ? `<span class="badge badge-rose animate-pulse font-mono text-[10px]">REC ${escapeHtml(state.recordingElapsed || '00:00')}</span>` : ''}
        </div>

        <div class="space-y-3 text-xs">
          <div>
            <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Ziel-URL für die Aufnahme</label>
            <input type="text" id="wiz-input-start-url" value="${escapeHtml(state.startUrl || 'https://test.k6.io')}" placeholder="https://..." class="field font-mono text-xs w-full" ${state.isRecordingPrimary ? 'disabled' : ''} />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Dateiname der Primär-HAR</label>
              <input type="text" id="wiz-input-script-name" value="${escapeHtml(state.recordingScriptName || 'primary_recording.har')}" class="field font-mono text-xs w-full" ${state.isRecordingPrimary ? 'disabled' : ''} />
            </div>
            <div>
              <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Chromium-Browser</label>
              <select id="wiz-select-rec-browser" class="field text-xs cursor-pointer w-full" ${state.isRecordingPrimary ? 'disabled' : ''}>
                ${(Array.isArray(state.availableBrowsers) && state.availableBrowsers.length > 0
                  ? state.availableBrowsers
                  : [
                      { id: 'luprunner-chromium', name: 'LuP Chromium (mitgeliefert)' },
                      { id: 'chrome', name: 'Google Chrome' },
                      { id: 'vivaldi', name: 'Vivaldi' },
                      { id: 'brave', name: 'Brave Browser' },
                      { id: 'edge', name: 'Microsoft Edge' },
                      { id: 'chromium', name: 'Chromium' }
                    ]
                ).map(b => `
                  <option value="${escapeHtml(b.id)}" ${(state.selectedBrowserId || 'chrome') === b.id ? 'selected' : ''}>${escapeHtml(b.name)}</option>
                `).join('')}
              </select>
              ${state.browserDiscoveryError ? `<p class="compact-muted is-error">${escapeHtml(state.browserDiscoveryError)}</p>` : ''}
            </div>
            <div>
              <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Aufnahme-Engine</label>
              <select id="wiz-select-rec-engine" class="field text-xs cursor-pointer w-full" ${state.isRecordingPrimary ? 'disabled' : ''}>
                <option value="cdp" ${state.recordingEngine !== 'proxy' ? 'selected' : ''}>Chrome CDP (inkl. DOM-Events)</option>
                <option value="proxy" ${state.recordingEngine === 'proxy' ? 'selected' : ''}>mitmproxy (HTTPS Proxy)</option>
              </select>
            </div>
          </div>

          <label class="flex items-center space-x-2 pt-1 cursor-pointer">
            <input type="checkbox" id="wiz-check-capture-events" ${state.captureBrowserEvents !== false ? 'checked' : ''} class="rounded tone-primary-fg" ${state.isRecordingPrimary ? 'disabled' : ''} />
            <span class="text-[11px] text-[var(--text-subtle)]">DOM-Klicks &amp; Formular-Eingaben für das Event-Driven Skript (Schritt 3) mitschneiden</span>
          </label>

          <div class="pt-2 flex items-center gap-2">
            ${!state.isRecordingPrimary ? `
              <button id="btn-wiz-start-primary-rec" class="btn btn-primary btn-sm py-1.5 px-3 flex items-center gap-1.5">
                <i data-lucide="circle-dot" class="w-3.5 h-3.5 tone-danger-fg"></i>
                <span>Browser-Aufnahme jetzt starten</span>
              </button>
            ` : `
              <button id="btn-wiz-stop-primary-rec" class="btn btn-danger btn-sm py-1.5 px-3 flex items-center gap-1.5">
                <i data-lucide="square" class="w-3.5 h-3.5"></i>
                <span>Aufnahme beenden (${escapeHtml(state.liveRequestsCount || 0)} Requests, ${escapeHtml(state.liveEventsCount || 0)} Events)</span>
              </button>
            `}
          </div>
        </div>
      </div>

      <!-- OPTION B: BESTEHENDE HAR-DATEI AUS PROJEKT WÄHLEN -->
      <div class="panel p-4 space-y-4">
        <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
          <div class="flex items-center space-x-2">
            <i data-lucide="folder-open" class="w-4 h-4 tone-primary-fg"></i>
            <h3 class="text-xs font-bold text-[var(--text-main)]">Option B: Vorhandene HAR-Aufnahme aus Projekt verwenden</h3>
          </div>
          <span class="badge badge-slate font-mono text-[10px]">${harScripts.length} verfügbar</span>
        </div>

        <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
          ${harScripts.length === 0 ? `
            <div class="p-6 text-center text-xs text-[var(--text-muted)]">
              Noch keine .har Aufnahme im Projekt vorhanden. Starten Sie links eine neue Browser-Aufnahme.
            </div>
          ` : harScripts.map(s => {
            const isSelected = state.primaryHarScript && state.primaryHarScript.id === s.id;
            const dispName = getHarDisplayName(s);
            return `
              <div class="wiz-select-existing-har p-2.5 rounded border cursor-pointer transition flex items-center justify-between ${isSelected ? 'tone-primary-bd tone-primary-bg' : 'border-[var(--border-color)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'}" data-script-id="${escapeHtml(s.id)}">
                <div class="flex items-center space-x-2 min-w-0">
                  <i data-lucide="file-json" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
                  <div class="min-w-0">
                    <div class="text-xs truncate font-semibold text-[var(--text-main)]">${escapeHtml(dispName)}</div>
                  </div>
                </div>
                <span class="badge ${isSelected ? 'badge-indigo' : 'badge-slate'} text-[10px] font-mono">
                  ${isSelected ? 'Ausgewählt' : 'Wählen'}
                </span>
              </div>
            `;
          }).join('')}
        </div>

        ${state.primaryAnalysis ? `
          <div class="p-3 rounded border tone-success-bd tone-success-bg text-xs flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="font-bold tone-success-fg truncate">Primär-HAR geladen: ${escapeHtml(getHarDisplayName(state.primaryHarScript))}</div>
              <div class="text-[11px] text-[var(--text-subtle)] font-mono mt-0.5">
                ${primaryEntriesCount} HTTP-Requests • ${primaryEventsCount} Browser-Events (Klicks/Inputs)
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button id="btn-wiz-clear-primary-har" class="btn btn-secondary btn-sm py-1 px-2 text-[11px]" title="Primär-HAR Verknüpfung lösen / Andere wählen">
                Ändern
              </button>
            </div>
          </div>
        ` : ''}
      </div>
    </div>
    ${state.primaryAnalysis ? renderRequestPreselection(state) : ''}
  `;
}

/**
 * SCHRITT 1: Requests vorselektieren und Response-Inhalte prüfen.
 */
function renderRequestPreselection(state) {
  const analysis = state.primaryAnalysis;
  const selectedIds = state.primarySelectedEntryIds;

  if (!analysis || !Array.isArray(analysis.entries)) {
    return `
      <div class="max-w-xl mx-auto panel p-8 text-center space-y-3">
        <i data-lucide="alert-circle" class="w-8 h-8 mx-auto tone-warning-fg"></i>
        <div class="text-sm font-bold">Noch keine Primär-HAR geladen</div>
        <p class="text-xs text-[var(--text-muted)]">Bitte nehmen Sie zuerst eine HAR-Datei auf oder wählen Sie eine vorhandene Aufnahme aus.</p>
        <div class="flex justify-center gap-2 pt-2">
          <button class="btn btn-secondary btn-sm wizard-step-btn" data-step="1">Zur Recording-Auswahl</button>
        </div>
      </div>
    `;
  }

  const allEntries = analysis.entries || [];
  const domains = analysis.domains || [];
  const search = (state.harFilterSearch || '').toLowerCase().trim();
  const category = state.harFilterCategory || 'all';
  const categories = [...new Set(allEntries.map(entry => entry.category || 'other'))].sort();
  const visibleEntries = allEntries.filter(e => {
    const matchesSearch = !search || (
      (e.url || '').toLowerCase().includes(search) ||
      (e.method || '').toLowerCase().includes(search) ||
      (e.domain || '').toLowerCase().includes(search) ||
      (e.category || '').toLowerCase().includes(search) ||
      (e.mime_type || '').toLowerCase().includes(search) ||
      String(e.status || '').includes(search)
    );
    const matchesCategory = category === 'all' || (e.category || 'other') === category;
    return matchesSearch && matchesCategory;
  });

  const activeCount = allEntries.filter(e => selectedIds.has(e.id)).length;

  return `
    <div class="content-full compact-section-stack">
      <!-- FILTER TOOLBAR -->
      <div class="panel p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="text-xs font-bold flex items-center gap-2">
              <i data-lucide="filter" class="w-4 h-4 tone-primary-fg"></i>
              <span>Schritt 1: Unnötige Requests, Domains und Inhaltstypen ausfiltern</span>
              <span class="badge badge-emerald font-mono text-[10px]">${activeCount} / ${allEntries.length} Requests aktiv</span>
            </div>
            <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
              Requests lassen sich einzeln, nach Domain oder nach Dokumenttyp abwählen. Wähle eine Zeile aus, um den Response-Inhalt in der Vorschau zu prüfen.
            </p>
          </div>

          <div class="flex items-center gap-2">
            <button id="btn-wiz-open-full-har-studio" class="btn btn-secondary btn-sm py-1 px-2.5 flex items-center gap-1.5" title="Im vollständigen HAR Studio öffnen">
              <i data-lucide="sliders" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span>Im Vollbild-HAR-Studio bearbeiten</span>
            </button>
          </div>
        </div>

        <!-- KATEGORIE-SCHALTER & DOMAIN-PILLS -->
        <div class="flex flex-wrap items-center gap-4 pt-2 border-t border-[var(--border-color)] text-xs">
          <label class="flex items-center space-x-1.5 cursor-pointer">
            <input type="checkbox" id="wiz-chk-hide-static" ${state.filterHideStatic !== false ? 'checked' : ''} class="rounded tone-primary-fg" />
            <span>Statische Assets ausfiltern (Bilder, Fonts, CSS, Media)</span>
          </label>
          <label class="flex items-center space-x-1.5 cursor-pointer">
            <input type="checkbox" id="wiz-chk-hide-scripts" ${state.filterHideScripts !== false ? 'checked' : ''} class="rounded tone-primary-fg" />
            <span>Frontend .js Bundles ausfiltern</span>
          </label>
          <label class="flex items-center space-x-1.5 cursor-pointer">
            <input type="checkbox" id="wiz-chk-hide-304" ${state.filterHide304 !== false ? 'checked' : ''} class="rounded tone-primary-fg" />
            <span>HTTP 304 / Cache-Hits ausfiltern</span>
          </label>
        </div>

        <!-- DOMAIN PILLS -->
        ${domains.length > 0 ? `
          <div class="flex flex-wrap items-center gap-1.5 pt-1">
            <span class="text-[10px] font-bold uppercase text-[var(--text-muted)] mr-1">Domains:</span>
            ${domains.map(d => {
              const isExcluded = state.excludedDomains.has(d.domain);
              return `
                <button class="wiz-domain-pill px-2 py-0.5 rounded text-[11px] font-mono border transition flex items-center gap-1 ${
                  !isExcluded
                    ? 'tone-primary-bg tone-primary-fg tone-primary-bd'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border-color)] line-through opacity-60'
                }" data-domain="${escapeHtml(d.domain)}">
                  <span>${escapeHtml(d.domain)}</span>
                  <span class="text-[9px] opacity-75">(${escapeHtml(d.count)})</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}

        <!-- SUCHE & BULK SELECT -->
        <div class="compact-filter-row">
          <div class="relative flex-1 min-w-[220px]">
            <i data-lucide="search" class="w-3.5 h-3.5 absolute left-2.5 top-2 text-[var(--text-muted)]"></i>
            <input type="text" id="wiz-input-har-search" value="${escapeHtml(state.harFilterSearch || '')}" placeholder="Requests nach URL, Methode, Status oder Inhaltstyp filtern..." class="field pl-8 py-1 text-xs font-mono w-full" />
          </div>
          <select id="wiz-filter-category" class="field compact-category-filter" aria-label="Requests nach Kategorie filtern">
            <option value="all" ${category === 'all' ? 'selected' : ''}>Alle Kategorien (${allEntries.length})</option>
            ${categories.map(item => `
              <option value="${escapeHtml(item)}" ${category === item ? 'selected' : ''}>
                ${escapeHtml(item)} (${allEntries.filter(entry => (entry.category || 'other') === item).length})
              </option>
            `).join('')}
          </select>
          <div class="flex items-center gap-1.5">
            <button id="btn-wiz-select-all-reqs" class="btn btn-secondary btn-sm">Sichtbare wählen</button>
            <button id="btn-wiz-deselect-all-reqs" class="btn btn-secondary btn-sm">Sichtbare abwählen</button>
          </div>
        </div>
      </div>

      <div class="wizard-request-workbench">
        <div class="panel overflow-hidden">
          <div class="request-list-scroll">
            <table class="request-selection-table">
              <thead>
                <tr class="border-b border-[var(--border-color)] bg-[var(--bg-darkest)] text-[10px] font-bold text-[var(--text-muted)] uppercase">
                  <th class="py-2 px-3 w-10 text-center">Aktiv</th>
                  <th class="py-2 px-2 w-16">Method</th>
                  <th class="py-2 px-2 w-14">Status</th>
                  <th class="py-2 px-3">URL / Pfad</th>
                  <th class="py-2 px-2 w-24">Kategorie</th>
                  <th class="py-2 px-3 w-52">Inhaltstyp</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border-color)] font-mono text-[11px]">
                ${visibleEntries.map(e => {
                  const isSelected = selectedIds.has(e.id);
                  const mCls = e.method === 'POST' ? 'badge-amber' : e.method === 'DELETE' ? 'badge-rose' : 'badge-indigo';
                  return `
                    <tr class="wiz-preview-entry hover:bg-[var(--bg-hover)] transition cursor-pointer ${isSelected ? '' : 'opacity-45'} ${String(state.previewEntryId) === String(e.id) ? 'is-active' : ''}" data-entry-id="${escapeHtml(e.id)}">
                      <td class="py-1.5 px-3 text-center">
                        <input type="checkbox" class="wiz-chk-entry rounded tone-primary-fg cursor-pointer" data-entry-id="${escapeHtml(e.id)}" ${isSelected ? 'checked' : ''} />
                      </td>
                      <td class="py-1.5 px-2"><span class="badge ${mCls} text-[10px] px-1.5 py-0">${escapeHtml(e.method)}</span></td>
                      <td class="py-1.5 px-2 ${e.status >= 400 ? 'tone-danger-fg font-bold' : 'tone-success-fg'}">${escapeHtml(e.status)}</td>
                      <td class="request-url-cell" title="${escapeHtml(e.url)}">${escapeHtml(e.url || e.path)}</td>
                      <td class="py-1.5 px-2"><span class="badge badge-slate text-[9px]">${escapeHtml(e.category || 'other')}</span></td>
                      <td class="request-mime-cell" title="${escapeHtml(e.mime_type || '')}">${escapeHtml(e.mime_type || '—')}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
        ${renderRequestPreview(state, allEntries)}
      </div>
    </div>
  `;
}

function renderRequestPreview(state, entries) {
  const entry = entries.find(item => String(item.id) === String(state.previewEntryId)) || entries[0];
  if (!entry) return '<div class="panel compact-muted">Keine Requests für die Vorschau vorhanden.</div>';

  const body = String(entry.response_body || entry.response_body_preview || entry.res_preview || '');
  const mime = (entry.mime_type || '').toLowerCase();
  if (!body) {
    return `<section class="panel compact-panel-section"><div class="compact-panel-heading"><span class="text-xs font-semibold">Response-Vorschau</span><span class="badge badge-slate">${escapeHtml(entry.status || '—')}</span></div><div class="compact-muted">Für diesen Request ist kein Response-Inhalt verfügbar.</div></section>`;
  }

  if (mime.includes('html')) {
    const safePreview = body.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    return `
      <section class="panel compact-panel-section">
        <div class="compact-panel-heading">
          <span class="text-xs font-semibold">Response-Vorschau</span>
          <span class="flex items-center gap-1.5"><span class="badge ${entry.status >= 400 ? 'badge-rose' : 'badge-emerald'}">${escapeHtml(entry.status)}</span><span class="badge badge-slate">${escapeHtml(entry.mime_type || 'text/html')}</span></span>
        </div>
        <div class="wizard-response-preview"><iframe sandbox="" title="Sichere Response-Vorschau" srcdoc="${escapeHtml(safePreview)}"></iframe></div>
      </section>
    `;
  }

  let formatted = body;
  try {
    formatted = JSON.stringify(JSON.parse(body), null, 2);
  } catch (_) {}
  return `
    <section class="panel compact-panel-section">
      <div class="compact-panel-heading">
        <span class="text-xs font-semibold">Response-Vorschau</span>
        <span class="flex items-center gap-1.5"><span class="badge ${entry.status >= 400 ? 'badge-rose' : 'badge-emerald'}">${escapeHtml(entry.status)}</span><span class="badge badge-slate">${escapeHtml(entry.mime_type || 'text/plain')}</span></span>
      </div>
      <pre class="wizard-response-text">${escapeHtml(formatted)}</pre>
    </section>
  `;
}

function renderRulesAndValidation(state) {
  const correlations = state.detectedCorrelations || [];
  const selectedIds = state.selectedCorrelationIds || new Set();
  const selectedCount = correlations.filter(c => selectedIds.has(c.id)).length;
  const activeEntries = (state.primaryAnalysis?.entries || []).filter(entry =>
    state.primarySelectedEntryIds?.has(entry.id)
  );
  const errorStatusCount = activeEntries.filter(entry => Number(entry.status) >= 400).length;
  const groups = new Map();
  correlations.forEach(correlation => {
    const key = correlation.vendor || (correlation.manual ? 'custom' : 'other');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(correlation);
  });
  const groupNames = {
    microsoft: 'Microsoft',
    oracle: 'Oracle',
    sap: 'SAP',
    java_ibm: 'Java & IBM',
    oauth_saml: 'OAuth & SAML',
    web_frameworks: 'Web-Frameworks',
    custom: 'Eigene Regeln',
    other: 'Weitere erkannte Regeln'
  };
  return `
    <div class="content-wide compact-section-stack">
    <section class="panel compact-panel-section" aria-label="Regeln und Validierung">
      <div class="compact-panel-heading">
        <div class="compact-panel-title">
          <i data-lucide="key-round" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
          <span class="text-xs font-semibold">Korrelations-, Extraktions- und Validierungsregeln</span>
          <span class="badge badge-amber">${selectedCount}/${correlations.length} ausgewählt</span>
        </div>
        <span class="text-[10px] text-[var(--text-muted)]">Auswahl erst übernehmen, danach gemeinsam auf das Replay anwenden</span>
      </div>
      ${correlations.length === 0 ? `
        <div class="compact-muted">Noch keine Regeln erkannt. Ergänze eine eigene Extraktionsregel oder fahre ohne Korrelation fort.</div>
      ` : `
        <div class="compact-section-stack">
          ${Array.from(groups.entries()).map(([group, items]) => {
            const groupChecked = items.every(item => selectedIds.has(item.id));
            return `
              <details class="panel compact-panel-section" open>
                <summary class="compact-panel-heading">
                  <span class="compact-panel-title">
                    <input type="checkbox" class="wiz-corr-group rounded tone-primary-fg" data-corr-group="${escapeHtml(group)}" aria-label="Gruppe ${escapeHtml(groupNames[group] || group)} auswählen" ${groupChecked ? 'checked' : ''}>
                    <span class="text-xs font-semibold">${escapeHtml(groupNames[group] || group)}</span>
                    <span class="badge badge-slate">${items.length}</span>
                  </span>
                </summary>
                <div class="compact-list">
                  ${items.map(c => `
                    <div class="compact-list-row">
                      <input type="checkbox" class="wiz-chk-corr rounded tone-primary-fg" data-corr-id="${escapeHtml(c.id)}" data-corr-group="${escapeHtml(group)}" aria-label="${escapeHtml(c.token_name || c.var_name || 'Regel')} auswählen" ${selectedIds.has(c.id) ? 'checked' : ''}>
                      <span class="font-mono font-semibold truncate">${escapeHtml(c.token_name || c.var_name || 'Token')}</span>
                      <span class="compact-correlation-source truncate">${escapeHtml(c.extractor_type || 'Extraktion')} · ${escapeHtml(c.source_url || 'Quell-Request')}</span>
                      ${c.manual ? `<button type="button" class="btn btn-icon btn-sm wiz-delete-manual-correlation" data-corr-id="${escapeHtml(c.id)}" title="Manuelle Regel entfernen" aria-label="Manuelle Regel entfernen"><i data-lucide="x" class="w-3 h-3"></i></button>` : ''}
                    </div>
                  `).join('')}
                </div>
              </details>
            `;
          }).join('')}
        </div>
      `}
      <details class="compact-inline-editor">
        <summary>Manuelle Extraktionsregel hinzufügen</summary>
        <form id="wiz-form-manual-correlation" class="compact-form-list">
          <label class="compact-field">
            <span>Regel aus Bibliothek übernehmen</span>
            <select id="wiz-rule-catalog" class="field">
              <option value="">Eigene Regel erstellen</option>
              ${(state.correlationRuleCatalog || []).map(rule => `
                <option value="${escapeHtml(rule.id)}">${escapeHtml(rule.name || rule.varName)}</option>
              `).join('')}
            </select>
          </label>
          <div class="compact-form-grid">
            <label class="compact-field">
              <span>Token / Beschreibung</span>
              <input id="wiz-rule-token-name" class="field" required placeholder="z. B. csrf_token">
            </label>
            <label class="compact-field">
              <span>Variablenname</span>
              <input id="wiz-rule-var-name" class="field" placeholder="csrf_token">
            </label>
            <label class="compact-field">
              <span>Quell-Request</span>
              <select id="wiz-rule-source-entry" class="field" required>
                ${activeEntries.map(entry => `
                  <option value="${escapeHtml(entry.id)}">${escapeHtml(entry.method)} ${escapeHtml(entry.path || entry.url)}</option>
                `).join('')}
              </select>
            </label>
            <label class="compact-field">
              <span>Extraktion</span>
              <select id="wiz-rule-extractor-type" class="field">
                <option value="json_body">JSON-Pfad</option>
                <option value="header">Response-Header</option>
                <option value="cookie">Cookie</option>
                <option value="boundary">Text zwischen Grenzen</option>
              </select>
            </label>
            <label class="compact-field">
              <span>JSON-Pfad / Headername</span>
              <input id="wiz-rule-extract-path" class="field" placeholder="data.token oder X-CSRF-Token">
            </label>
            <label class="compact-field">
              <span>Bekannter Beispielwert (optional)</span>
              <input id="wiz-rule-exact-value" class="field" placeholder="wird in Folge-Requests ersetzt">
            </label>
            <label class="compact-field">
              <span>Linke Grenze</span>
              <input id="wiz-rule-left-boundary" class="field" placeholder='name="csrf" value="'>
            </label>
            <label class="compact-field">
              <span>Rechte Grenze</span>
              <input id="wiz-rule-right-boundary" class="field" placeholder='"'>
            </label>
          </div>
          <div class="compact-actions">
            <button type="submit" class="btn btn-secondary btn-sm" ${activeEntries.length ? '' : 'disabled'}>Zur Regelauswahl hinzufügen</button>
          </div>
        </form>
      </details>
      <div class="compact-actions">
        <span class="compact-muted">${state.correlationSelectionApplied ? 'Regelauswahl übernommen' : 'Änderungen sind noch nicht übernommen.'}</span>
        <button id="btn-wiz-apply-correlations" class="btn btn-primary btn-sm">Auswahl übernehmen</button>
      </div>
    </section>
    <section class="panel compact-panel-section" aria-label="Regelprüfung">
      <div class="compact-panel-heading"><span class="text-xs font-semibold">Prüfumfang</span><span class="badge badge-slate">${activeEntries.length} Requests</span></div>
      <div class="compact-list">
        <div class="compact-list-row"><span>Status-Validierungen im Ergebnis</span><strong>${activeEntries.length}</strong></div>
        <div class="compact-list-row"><span>Requests mit aufgezeichnetem Fehlerstatus</span><strong class="${errorStatusCount ? 'tone-danger-fg' : 'tone-success-fg'}">${errorStatusCount}</strong></div>
        <div class="compact-list-row"><span>Extraktionsregeln zur Auswahl</span><strong>${correlations.length}</strong></div>
      </div>
      <div class="compact-muted">Die aufgezeichneten Statuscodes werden als Prüfungen in den Flow übernommen. Erkannte Token-Extraktionen werden gruppiert ausgewählt und im Event-Replay mit dem zweiten Ablauf abgeglichen.</div>
    </section>
    </div>
  `;
}

/**
 * SCHRITT 3: automatisch ausgeführtes Event-Replay mit Regelabgleich.
 */
function renderStep3ReplayEvents(state) {
  const replayApproved = !!state.replayApproval &&
    state.replayApproval.targetOrigin === state.replayTargetOrigin &&
    state.replayApproval.allowedOrigins?.includes(state.replayTargetOrigin);
  const status = state.isRunningReplay
    ? 'Event-Replay läuft …'
    : state.replayAnalysis
      ? state.replayActionFailures?.length
        ? `Replay mit ${state.replayActionFailures.length} Aktionsfehler(n)`
        : 'Replay abgeschlossen'
      : state.replayError || (replayApproved
        ? 'Replay wird automatisch gestartet.'
        : 'Wartet auf Testziel-Freigabe');
  const tone = state.isRunningReplay
    ? 'badge-indigo'
    : state.replayAnalysis
      ? state.replayActionFailures?.length ? 'badge-amber' : 'badge-emerald'
      : state.replayError ? 'badge-rose' : 'badge-slate';
  const activeCorrelations = (state.detectedCorrelations || []).filter(correlation =>
    state.approvedCorrelationIds?.has(correlation.id)
  ).length;
  const replayHttpFailures = (state.replayAnalysis?.entries || []).filter(entry =>
    Number(entry.status) >= 400
  ).length;
  const flowIntegrationFailures = (state.flowCorrelationValidation || []).filter(item => !item.valid).length;
  const aiCandidates = (state.detectedCorrelations || []).filter(correlation =>
    (correlation.is_dual_diff && correlation.verification_status === 'verified') ||
    correlation.is_date_field
  );
  const allCorrelations = (state.detectedCorrelations || []).filter(correlation =>
    !state.rejectedCorrelationIds?.has(correlation.id)
  );
  const replayCompleted = !!state.replayAnalysis && !state.isRunningReplay;
  const assistantActive = aiCandidates.length > 0 || !!state.aiCorrelationMessage;

  return `
    <div class="content-wide compact-section-stack">
      <section class="wizard-ai-companion ${assistantActive ? 'is-active' : ''}" aria-live="polite">
        <div class="wizard-ai-avatar" aria-hidden="true">
          <span class="wizard-ai-hair"></span>
          <span class="wizard-ai-face">
            <span class="wizard-ai-eyes"></span>
            <span class="wizard-ai-moustache"></span>
          </span>
        </div>
        <div class="wizard-ai-copy">
          <div class="wizard-ai-title">Einstein beobachtet den Recording-Kontext</div>
          <div class="wizard-ai-description">
            Kein Mikrofonzugriff. ${aiCandidates.length
              ? `${aiCandidates.length} dynamische Kandidaten aus Primär- und Schattenrecording sind prüfbar.`
              : replayCompleted
                ? 'Keine dynamischen Unterschiede zwischen Primär- und Replay-Lauf gefunden – keine Autokorrelation nötig.'
                : 'Nach dem Replay prüfe ich Request-/Response-Unterschiede.'}
          </div>
          ${state.aiCorrelationMessage ? `<div class="wizard-ai-message">${escapeHtml(state.aiCorrelationMessage)}</div>` : ''}
        </div>
        ${aiCandidates.length ? `
          <button id="btn-wiz-ai-correlate" class="btn btn-secondary btn-sm" ${state.isAiCorrelationAnalysisRunning ? 'disabled' : ''}>
            ${state.isAiCorrelationAnalysisRunning ? 'Analysiere …' : 'KI-Vorschläge prüfen'}
          </button>
        ` : ''}
      </section>
      <section class="panel compact-panel-section" aria-label="Replay-Freigabe">
        <div class="compact-panel-heading">
          <span class="text-xs font-semibold">Testziel-Freigabe</span>
          <span class="badge ${replayApproved ? 'badge-emerald' : 'badge-amber'}">${replayApproved ? 'Freigegeben' : 'Erforderlich'}</span>
        </div>
        <div class="compact-list-row"><span>Exakte Ziel-Origin</span><strong class="font-mono">${escapeHtml(state.replayTargetOrigin || 'Ungültige HTTP(S)-URL')}</strong></div>
        ${replayApproved ? `
          <div class="compact-muted">Zusätzlich erlaubt: ${escapeHtml((state.replayAllowedOrigins || []).filter(origin => origin !== state.replayTargetOrigin).join(', ') || 'keine')}</div>
          <button id="btn-wiz-revoke-replay" class="btn btn-warning btn-sm" ${state.isRevokingReplay ? 'disabled' : ''}>
            ${state.isRevokingReplay ? 'Replay wird abgebrochen …' : state.isRunningReplay ? 'Replay abbrechen und Freigabe widerrufen' : 'Freigabe widerrufen'}
          </button>
        ` : `
          <label class="compact-field">
            <span>Zusätzliche Origins (optional, komma-getrennt)</span>
            <input id="wiz-replay-extra-origins" class="field" type="text" placeholder="https://auth.example.test, https://api.example.test" autocomplete="off">
          </label>
          <p class="compact-muted">Das Replay startet nach deiner Freigabe automatisch. Jede weitere Origin muss exakt mit Schema und optionalem Port eingetragen sein. Die Freigabe bleibt lokal gespeichert und kann hier widerrufen werden.</p>
          <button id="btn-wiz-approve-replay" class="btn btn-primary btn-sm" ${!state.replayTargetOrigin || state.isRunningReplay ? 'disabled' : ''}>Testziel freigeben und Replay starten</button>
        `}
      </section>
      <section class="panel compact-panel-section">
        <div class="compact-panel-heading">
          <span class="compact-panel-title">
            <i data-lucide="${state.isRunningReplay ? 'loader-2' : 'play-circle'}" class="w-4 h-4 tone-primary-fg ${state.isRunningReplay ? 'animate-spin' : ''}"></i>
            <span class="text-xs font-semibold">Event-gesteuertes Replay mit automatischer HAR-Aufzeichnung</span>
          </span>
          <span class="badge ${tone}">${escapeHtml(status)}</span>
        </div>
        <p class="compact-muted">Das Replay läuft über die aufgezeichneten Browser-Events. Requests werden mit den Filtern aus Schritt 1 bereinigt und mit den ausgewählten Extraktionsregeln abgeglichen.</p>
        ${state.replayAnalysis ? `
          <div class="compact-list">
            <div class="compact-list-row"><span>Replay-Requests</span><strong>${escapeHtml(state.replayAnalysis.entries?.length || 0)}</strong></div>
            <div class="compact-list-row"><span>Nach Filtern aktiv</span><strong>${escapeHtml(state.replaySelectedEntryIds.size)}</strong></div>
            <div class="compact-list-row"><span>Übernommene Extraktionsregeln</span><strong>${escapeHtml(activeCorrelations)}</strong></div>
            <div class="compact-list-row"><span>HTTP-Fehlerantworten (4xx/5xx)</span><strong class="${replayHttpFailures ? 'is-error' : 'is-success'}">${replayHttpFailures}</strong></div>
            <div class="compact-list-row"><span>Flow-Extraktion/Substitution nicht integriert</span><strong class="${flowIntegrationFailures ? 'is-error' : 'is-success'}">${flowIntegrationFailures}</strong></div>
          </div>
          ${state.replayError ? '<button id="btn-wiz-run-event-replay" class="btn btn-secondary btn-sm">Replay erneut ausführen</button>' : ''}
        ` : state.replayError && replayApproved ? `
          <button id="btn-wiz-run-event-replay" class="btn btn-primary btn-sm">Replay erneut ausführen</button>
        ` : `
          <div class="compact-muted">${escapeHtml((state.eventActions || []).length)} Browser-Aktionen warten auf die Ziel-Freigabe.</div>
        `}
        ${state.replayActionFailures?.length ? `
          <div class="compact-list" aria-label="Fehlgeschlagene Replay-Aktionen">
            ${state.replayActionFailures.map(item => `
              <div class="compact-list-row is-error">
                <span>Schritt ${escapeHtml(item.step)} · ${escapeHtml(item.type)}</span>
                <strong>${escapeHtml(item.detail || item.status)}</strong>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </section>
      ${state.replayAnalysis ? `
        <section class="panel compact-panel-section" aria-label="Replay-Vergleich">
          <div class="compact-panel-heading">
            <span class="compact-panel-title">
              <i data-lucide="git-compare" class="w-4 h-4 tone-primary-fg"></i>
              <span class="text-xs font-semibold">Vergleich Primär- vs. Replay-Aufzeichnung</span>
            </span>
            <button id="btn-wiz-toggle-replay-diff" class="btn btn-secondary btn-sm">
              <i data-lucide="${state.showReplayDiff ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
              <span>${state.showReplayDiff ? 'Ausblenden' : 'Anzeigen'}</span>
            </button>
          </div>
          ${state.showReplayDiff ? (() => {
            const pairs = state.getReplayDiffPairs();
            const matchedCount = pairs.filter(p => p.matched).length;
            const unmatchedPrimary = pairs.filter(p => p.primary && !p.replay).length;
            const unmatchedReplay = pairs.filter(p => !p.primary && p.replay).length;
            const diffCount = pairs.filter(p => p.diffs.length > 0).length;
            const mode = state.replayDiffViewMode === 'raw' ? 'raw' : 'pairings';
            return `
              <div class="compact-list">
                <div class="compact-list-row"><span>Gepaarte Requests</span><strong>${matchedCount}</strong></div>
                <div class="compact-list-row"><span>Nur in Primäraufnahme</span><strong class="${unmatchedPrimary ? 'is-warning' : ''}">${unmatchedPrimary}</strong></div>
                <div class="compact-list-row"><span>Nur in Replayaufnahme</span><strong class="${unmatchedReplay ? 'is-warning' : ''}">${unmatchedReplay}</strong></div>
                <div class="compact-list-row"><span>Requests mit Unterschieden</span><strong class="${diffCount ? 'is-error' : 'is-success'}">${diffCount}</strong></div>
              </div>
              <div class="wizard-diff-toolbar">
                <div class="wizard-diff-modes" role="tablist" aria-label="Vergleichsmodus">
                  <button type="button" class="wiz-replay-diff-mode ${mode === 'pairings' ? 'active' : ''}" data-mode="pairings" role="tab" aria-selected="${mode === 'pairings'}">
                    <i data-lucide="list-filter" class="w-3.5 h-3.5"></i>
                    <span>Gefilterte Pairings</span>
                  </button>
                  <button type="button" class="wiz-replay-diff-mode ${mode === 'raw' ? 'active' : ''}" data-mode="raw" role="tab" aria-selected="${mode === 'raw'}">
                    <i data-lucide="braces" class="w-3.5 h-3.5"></i>
                    <span>Ungefiltert (Raw HAR)</span>
                  </button>
                </div>
                <span class="compact-muted">${mode === 'raw'
                  ? 'Vollständige HAR-Dateien nebeneinander – ungefiltert.'
                  : 'Nur gefilterte Requests werden verglichen (Assets, Skripte, 304 und ausgeschlossene Domänen sind ausgeblendet).'}</span>
                <button id="btn-wiz-extract-selection" type="button" class="btn btn-secondary btn-sm" title="Markierten Wert als Korrelation extrahieren">
                  <i data-lucide="pipette" class="w-3.5 h-3.5"></i>
                  <span>Auswahl extrahieren</span>
                </button>
              </div>
              <div id="wizard-replay-diff-host" class="wizard-replay-diff-host"></div>
              ${state.manualExtraction ? (() => {
                const me = state.manualExtraction;
                const sug = me.suggestion;
                const ext = sug?.extractor || {};
                return `
                  <section class="panel compact-panel-section" aria-label="Manuelle Extraktion">
                    <div class="compact-panel-heading">
                      <span class="compact-panel-title">
                        <i data-lucide="wand-2" class="w-4 h-4 tone-primary-fg"></i>
                        <span class="text-xs font-semibold">Manuelle Extraktion</span>
                      </span>
                      <span class="text-[10px] text-[var(--text-muted)]">${me.side === 'replay' ? 'aus Replay' : 'aus Primär'}</span>
                    </div>
                    ${me.error ? `<p class="compact-muted is-error">${escapeHtml(me.error)}</p>` : ''}
                    <div class="compact-list">
                      <div class="compact-list-row"><span>Ausgewählter Wert</span><strong class="font-mono">${escapeHtml(me.value?.slice(0, 80) || '')}</strong></div>
                      <div class="compact-list-row"><span>Fundort</span><strong>${escapeHtml(me.consumerLocation || '-')}</strong></div>
                      ${sug ? `
                        <div class="compact-list-row"><span>Einstein-Vorschlag</span>
                          <strong>${sug.is_date_field ? 'Dynamisches Datum' : ext.type || '-'}
                            ${sug.valid ? '<span class="badge badge-emerald">gültig</span>' : '<span class="badge badge-amber">nicht bestätigt</span>'}
                            ${sug.confidence ? `<span class="badge badge-indigo">${Math.round(sug.confidence * 100)}%</span>` : ''}
                          </strong>
                        </div>
                        ${sug.producer_entry_id || sug.producer ? `<div class="compact-list-row"><span>Producer-Response</span><strong>${escapeHtml(sug.producer?.entry?.url?.split('?')[0] || sug.producer_entry_id || '-')}</strong></div>` : ''}
                        ${sug.is_date_field ? `
                          <div class="compact-list-row"><span>Format</span><strong class="font-mono">${escapeHtml(sug.date_format || '-')}</strong></div>
                        ` : `
                          ${ext.type === 'jsonpath' ? `<div class="compact-list-row"><span>JSONPath</span><strong class="font-mono">${escapeHtml(ext.path || '-')}</strong></div>` : ''}
                          ${ext.type === 'header' ? `<div class="compact-list-row"><span>Response-Header</span><strong class="font-mono">${escapeHtml(ext.name || '-')}</strong></div>` : ''}
                          ${ext.type === 'boundary' ? `<div class="compact-list-row"><span>Linke Grenze</span><strong class="font-mono">${escapeHtml(ext.left || '-')}</strong></div>` : ''}
                          ${ext.type === 'boundary' ? `<div class="compact-list-row"><span>Rechte Grenze</span><strong class="font-mono">${escapeHtml(ext.right || '-')}</strong></div>` : ''}
                        `}
                        ${sug.reason ? `<div class="compact-list-row"><span>Begründung</span><span class="compact-muted">${escapeHtml(sug.reason)}</span></div>` : ''}
                      ` : ''}
                    </div>
                    <div class="wizard-ai-correlation-actions">
                      ${me.loading
                        ? '<span class="badge badge-indigo">Einstein analysiert …</span>'
                        : `<button id="btn-wiz-manual-ai" type="button" class="btn btn-secondary btn-sm">
                             <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                             <span>${sug ? 'Mit Einstein prüfen' : 'Einstein fragen'}</span>
                           </button>`}
                      <button id="btn-wiz-manual-commit" type="button" class="btn btn-primary btn-sm" ${me.loading ? 'disabled' : ''}>
                        <i data-lucide="check" class="w-3.5 h-3.5"></i>
                        <span>Als Korrelation übernehmen</span>
                      </button>
                      <button id="btn-wiz-manual-cancel" type="button" class="btn btn-secondary btn-sm" ${me.loading ? 'disabled' : ''}>Abbrechen</button>
                    </div>
                  </section>
                `;
              })() : ''}
            `;
          })() : ''}
        </section>
      ` : ''}
      ${allCorrelations.length ? `
        <section class="panel compact-panel-section" aria-label="Korrelations-Editor">
          <div class="compact-panel-heading">
            <span class="compact-panel-title">
              <i data-lucide="git-branch-plus" class="w-4 h-4 tone-primary-fg"></i>
              <span class="text-xs font-semibold">Korrelations-Editor</span>
              <span class="badge badge-indigo">${allCorrelations.length} Kandidaten</span>
            </span>
            <span class="text-[10px] text-[var(--text-muted)]">Annehmen / Ablehnen / Bearbeiten – nichts wird automatisch angewendet</span>
          </div>
          <p class="compact-muted">Alle erkannten Korrelationen an einer Stelle: Katalog-Regeln, manuelle Regeln, Dual-HAR-Diff und client-generierte Datumsfelder. Jede Entscheidung wird erst beim Speichern in den Flow übernommen. Bei deiner ausdrücklichen KI-Anfrage werden kurze Ausschnitte an den konfigurierten Ollama-Endpunkt (standardmäßig lokal) gesendet, nicht das HAR als Ganzes. Bekannte Korrelationswerte werden ersetzt und typische Geheimnisformate best-effort redigiert; unbekannte Geheimnisse oder personenbezogene Angaben können unerkannt bleiben.</p>
          <div class="compact-list">
            ${allCorrelations.map(correlation => {
              const accepted = state.approvedCorrelationIds?.has(correlation.id);
              const rejected = state.rejectedCorrelationIds?.has(correlation.id);
              const decision = accepted ? 'Angenommen' : rejected ? 'Abgelehnt' : '';
              const aiResult = state.aiCorrelationResults?.[correlation.id] || correlation.ai_suggestion;

              // --- DATUM ---
              if (correlation.is_date_field) {
                const selectedFormat = state.dateFormatSelections?.[correlation.id]
                  || aiResult?.date_format
                  || correlation.date_format
                  || 'iso';
                return `
                  <article class="wizard-ai-correlation">
                    <div class="wizard-ai-correlation-heading">
                      <strong class="font-mono">${escapeHtml(correlation.var_name || 'Dynamisches Datum')}</strong>
                      <span class="badge badge-amber">Dynamisches Datum</span>
                      ${correlation.is_default_format ? '' : '<span class="badge badge-slate">Eigenes Format</span>'}
                      ${aiResult ? `<span class="badge ${aiResult.valid ? 'badge-indigo' : 'badge-amber'}">${aiResult.valid ? `KI ${Math.round((aiResult.confidence || 0) * 100)}%` : 'KI nicht bestätigt'}</span>` : ''}
                      ${decision ? `<span class="badge ${accepted ? 'badge-emerald' : 'badge-slate'}">${decision}</span>` : ''}
                    </div>
                    <div class="wizard-ai-correlation-evidence">
                      <span>Ziel: ${escapeHtml(correlation.target_url || 'Consumer-Request')}</span>
                      <span>Feld: ${escapeHtml(correlation.locations?.[0] || 'dynamischer Wert')}</span>
                      <span>Aufnahmewert: ${escapeHtml(correlation.exact_value || '')}</span>
                    </div>
                    <p class="compact-muted">Client-generierter Wert ohne Server-Quelle – wird im Flow durch einen dynamischen Ausdruck ersetzt. Einstein prüft, ob das Format geändert werden soll.</p>
                    ${aiResult?.reason ? `<p class="compact-muted">${escapeHtml(aiResult.reason)}</p>` : ''}
                    <div class="wizard-ai-edit-form">
                      <label class="compact-field">
                        <span>Dynamisches Format &ndash; {{ now(...) }}</span>
                        <select class="field wiz-date-format" data-corr-id="${escapeHtml(correlation.id)}" ${decision ? 'disabled' : ''}>
                          ${renderDateFormatOptions(selectedFormat, correlation.date_format)}
                        </select>
                      </label>
                    </div>
                    <div class="wizard-ai-correlation-actions">
                      ${decision
                        ? `<span class="badge ${accepted ? 'badge-emerald' : 'badge-slate'}">${decision}</span>`
                        : `
                          <button type="button" class="btn btn-primary btn-sm wiz-ai-correlation-feedback" data-corr-id="${escapeHtml(correlation.id)}" data-decision="accepted">Annehmen</button>
                          <button type="button" class="btn btn-secondary btn-sm wiz-ai-correlation-feedback" data-corr-id="${escapeHtml(correlation.id)}" data-decision="rejected">Ablehnen</button>
                        `}
                    </div>
                  </article>
                `;
              }

              const flowValidation = state.flowCorrelationValidation?.find(item => item.id === correlation.id);
              const editType = aiResult?.extractor?.type || correlation.extractor_type;
              const editPath = aiResult?.extractor?.path || aiResult?.extractor?.name || correlation.extract_path || '';
              const editLeft = aiResult?.extractor?.left || correlation.left_boundary || '';
              const editRight = aiResult?.extractor?.right || correlation.right_boundary || '';
              const isDual = correlation.is_dual_diff && correlation.verification_status === 'verified';
              const typeBadge = isDual
                ? '<span class="badge badge-emerald">Dual-HAR verifiziert</span>'
                : correlation.manual
                  ? '<span class="badge badge-slate">Manuell</span>'
                  : `<span class="badge badge-slate">${escapeHtml(correlation.vendor || 'Katalog')}</span>`;
              const canEdit = isDual; // Edit nur für Dual-HAR, Katalog/Manuell über Schritt 2 änderbar
              return `
                <article class="wizard-ai-correlation">
                  <div class="wizard-ai-correlation-heading">
                    <strong class="font-mono">${escapeHtml(correlation.var_name || correlation.token_name || 'Dynamischer Wert')}</strong>
                    ${typeBadge}
                    ${aiResult ? `<span class="badge ${aiResult.valid ? 'badge-indigo' : 'badge-amber'}">${aiResult.valid ? `KI ${Math.round((aiResult.confidence || 0) * 100)}%` : 'KI nicht bestätigt'}</span>` : ''}
                    ${flowValidation ? `<span class="badge ${flowValidation.valid ? 'badge-emerald' : 'badge-rose'}">${flowValidation.valid ? 'Flow geprüft' : 'Flow nicht übernommen'}</span>` : ''}
                    ${decision ? `<span class="badge ${accepted ? 'badge-emerald' : 'badge-slate'}">${decision}</span>` : ''}
                  </div>
                  <div class="wizard-ai-correlation-evidence">
                    <span>Quelle: ${escapeHtml(correlation.source_url || 'Producer-Response')}</span>
                    <span>Ziel: ${escapeHtml(correlation.target_url || 'Consumer-Request')}</span>
                    <span>Feld: ${escapeHtml(correlation.locations?.[0] || 'dynamischer Wert')}</span>
                    <span>Extraktion: ${escapeHtml(aiResult?.valid ? (aiResult.extractor?.type || correlation.extractor_type) : correlation.extractor_type)}</span>
                  </div>
                  ${flowValidation && !flowValidation.valid ? `<p class="compact-muted">${escapeHtml(flowValidation.reason)}</p>` : ''}
                  ${aiResult?.reason ? `<p class="compact-muted">${escapeHtml(aiResult.reason)}</p>` : ''}
                  ${canEdit && state.editingCorrelationId === correlation.id ? `
                    <div class="wizard-ai-edit-form" data-corr-edit="${escapeHtml(correlation.id)}">
                      <label class="compact-field">
                        <span>Extraktor-Typ</span>
                        <select class="field" name="extractor-type">
                          <option value="jsonpath" ${['jsonpath', 'json_body'].includes(editType) ? 'selected' : ''}>JSONPath</option>
                          <option value="header" ${editType === 'header' ? 'selected' : ''}>Response-Header</option>
                          <option value="boundary" ${editType === 'boundary' ? 'selected' : ''}>Boundary</option>
                        </select>
                      </label>
                      <label class="compact-field"><span>JSON-Pfad oder Headername</span><input class="field" name="extractor-path" value="${escapeHtml(editPath)}"></label>
                      <label class="compact-field"><span>Linke Grenze</span><input class="field" name="extractor-left" value="${escapeHtml(editLeft)}"></label>
                      <label class="compact-field"><span>Rechte Grenze</span><input class="field" name="extractor-right" value="${escapeHtml(editRight)}"></label>
                      <div class="wizard-ai-correlation-actions">
                        <button type="button" class="btn btn-primary btn-sm wiz-ai-correlation-save-edit" data-corr-id="${escapeHtml(correlation.id)}">Prüfen und übernehmen</button>
                        <button type="button" class="btn btn-secondary btn-sm wiz-ai-correlation-cancel-edit">Abbrechen</button>
                      </div>
                    </div>
                  ` : ''}
                  <div class="wizard-ai-correlation-actions">
                    ${decision
                      ? `<span class="badge ${accepted ? 'badge-emerald' : 'badge-slate'}">${decision}</span>`
                      : `
                        <button type="button" class="btn btn-primary btn-sm wiz-ai-correlation-feedback" data-corr-id="${escapeHtml(correlation.id)}" data-decision="accepted">Annehmen</button>
                        <button type="button" class="btn btn-secondary btn-sm wiz-ai-correlation-feedback" data-corr-id="${escapeHtml(correlation.id)}" data-decision="rejected">Ablehnen</button>
                        ${canEdit ? `<button type="button" class="btn btn-secondary btn-sm wiz-ai-correlation-edit" data-corr-id="${escapeHtml(correlation.id)}">Bearbeiten</button>` : ''}
                      `}
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </section>
      ` : ''}
      <section class="panel compact-panel-section">
        <div class="compact-panel-heading"><span class="text-xs font-semibold">Angewandte Auswahl</span></div>
        <div class="compact-list-row"><span>Primär-Requests</span><strong>${escapeHtml(state.primarySelectedEntryIds?.size || 0)} aktiv</strong></div>
        <div class="compact-list-row"><span>Domains ausgeschlossen</span><strong>${escapeHtml(state.excludedDomains?.size || 0)}</strong></div>
        <div class="compact-list-row"><span>Statische Assets / Skripte / HTTP 304</span><strong>${state.filterHideStatic ? 'Assets' : ''}${state.filterHideScripts ? ' · Skripte' : ''}${state.filterHide304 ? ' · 304' : ''}</strong></div>
      </section>
    </div>
  `;
}

/**
 * SCHRITT 4: Ausgaben auswählen.
 */
function renderOutputSelection(state) {
  const outputs = [
    { id: 'flow', label: 'Flow', description: 'Bearbeitbarer Ablauf im Flow Studio' },
    { id: 'k6_http', label: 'k6', description: 'HTTP-Lasttest für k6' },
    { id: 'jmeter', label: 'JMeter', description: 'JMeter-Testplan' }
  ];
  const selected = state.selectedOutputTypes || new Set(['k6_http']);
  const names = state.outputNames || {};
  const stem = String(getHarDisplayName(state.primaryHarScript) || 'recording').replace(/\.(har|flow\.json|js|jmx)$/i, '');
  return `
    <div class="content-wide compact-section-stack">
      <div class="panel compact-panel-section">
        <div>
          <div class="text-xs font-bold">Welche Ergebnisse sollen gespeichert werden?</div>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">Mehrere Formate können gemeinsam erzeugt werden. Die Namen werden erst beim Speichern als neue Artefakte angelegt.</p>
        </div>

        <div class="compact-form-list">
          ${outputs.map(output => `
            <div class="compact-form-row">
              <input type="checkbox" class="wiz-output-toggle rounded tone-primary-fg" data-output="${output.id}" aria-label="${output.label} speichern" ${selected.has(output.id) ? 'checked' : ''}>
              <span class="compact-form-label">${output.label}</span>
              <span class="compact-form-description">${output.description}</span>
              <input type="text" class="field compact-form-name wiz-output-name" data-output="${output.id}" value="${escapeHtml(names[output.id] || `${stem}${output.id === 'flow' ? '.flow.json' : output.id === 'jmeter' ? '.jmeter.jmx' : '.k6.js'}`)}" aria-label="${output.label} Dateiname" ${selected.has(output.id) ? '' : 'disabled'}>
            </div>
          `).join('')}
        </div>

        <div class="compact-form-options">
          ${state.replayAnalysis && !state.replayHarScript?.id ? `
          <label class="compact-form-option">
            <input id="wiz-save-replay" type="checkbox" class="rounded tone-primary-fg" ${state.saveReplayRecording ? 'checked' : ''}>
            <span>Replay als eigenständiges Recording speichern</span>
          </label>
          ` : ''}
          <label class="compact-form-option">
          <input id="wiz-save-recipe" type="checkbox" class="rounded tone-primary-fg" ${state.saveRecipe ? 'checked' : ''}>
          <span>Filter und Regeln als optionales Rezept speichern</span>
          </label>
        </div>
        <div class="compact-actions">
          <button id="btn-wiz-generate-outputs" class="btn btn-primary btn-sm" ${state.isSavingOutputs ? 'disabled' : ''}>
            ${state.isSavingOutputs ? 'Erzeuge Artefakte …' : 'Auswahl speichern'}
          </button>
        </div>
      </div>

      <section class="panel compact-panel-section" aria-label="Arbeitsstand">
        <div class="compact-panel-heading">
          <span class="text-xs font-semibold">Arbeitsstand</span>
          <span class="badge badge-slate">${(state.artifactStack || []).length} Entitäten</span>
        </div>
        ${(state.artifactStack || []).length ? `
          <div class="compact-list is-scrollable">
            ${state.artifactStack.map(item => `
              <div class="compact-list-row">
                <span class="badge ${item.saved ? 'badge-emerald' : 'badge-indigo'}">${escapeHtml(item.type)}</span>
                <span class="min-w-0 flex-1 truncate">${escapeHtml(item.name)}</span>
                ${item.count !== null && item.count !== undefined ? `<span class="text-[var(--text-muted)]">${escapeHtml(item.count)}</span>` : ''}
                <span class="text-[var(--text-muted)]">${item.saved ? 'gespeichert' : 'temporär'}</span>
              </div>
            `).join('')}
          </div>
        ` : '<div class="compact-muted">Noch keine Entitäten im Arbeitsstand.</div>'}
      </section>
    </div>
  `;
}
