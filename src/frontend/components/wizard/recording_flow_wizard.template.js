/**
 * recording_flow_wizard.template.js
 * Reines HTML-Template für den 6-stufigen Recording-to-Flow Wizard:
 * 1. HAR Recording (Primär-Aufnahme oder Auswahl)
 * 2. HAR Studio Edit (Unnötige Requests & Domains aus Primär-HAR entfernen)
 * 3. Event-Driven Script mit automatischem Recording ausführen (Replay-Aufnahme)
 * 4. Recorded Replay-HAR Edit (Sekundär-HAR synchron bereinigen)
 * 5. Transpile to Flow (Flow-IR + Dual-HAR Diff & LoadRunner Katalog Korrelation)
 * 6. Optional Skript generieren (k6 HTTP / JMeter .jmx / Event-Driven Browser Skript)
 *
 * Strikte Clean-Code-Trennung gemäß AGENTS.md Rule 1 & Rule 7:
 * Reines Markup mit escapeHtml, keine DOM-Zugriffe, keine Inline-Styles.
 */

import { escapeHtml } from '../../utils/html.js';

const WIZARD_STEPS = [
  { num: 1, title: '1. HAR Recording', subtitle: 'Primär-Aufnahme', icon: 'video' },
  { num: 2, title: '2. HAR Bereinigen', subtitle: 'Requests filtern', icon: 'filter' },
  { num: 3, title: '3. Event-Driven Replay', subtitle: 'Auto-Recording #2', icon: 'play-circle' },
  { num: 4, title: '4. Replay-HAR Edit', subtitle: 'Synchron filtern', icon: 'git-compare' },
  { num: 5, title: '5. Transpile to Flow', subtitle: 'Flow & Korrelation', icon: 'workflow' },
  { num: 6, title: '6. Skript Generieren', subtitle: 'k6 / JMeter / Browser', icon: 'file-code' }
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
  return disp || script.name || 'Aufnahme.har';
}

export function renderRecordingFlowWizardTemplate(state) {
  const currentStep = state.currentStep || 1;
  const primaryScriptName = state.primaryHarScript
    ? getHarDisplayName(state.primaryHarScript)
    : 'Noch keine Primär-HAR gewählt';
  const replayScriptName = state.replayHarScript
    ? getHarDisplayName(state.replayHarScript)
    : (state.replayAnalysis ? 'Replay-HAR (In-Memory)' : 'Optional / Noch nicht aufgezeichnet');

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      <!-- WIZARD HEADER & 6-SCHRITTE STEPPER -->
      <div class="px-5 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-darkest)] shrink-0 space-y-2.5">
        <div class="flex items-center justify-between gap-4 flex-wrap">
          <div class="flex items-center space-x-2.5">
            <div class="w-7 h-7 rounded-lg tone-primary-bg border tone-primary-bd flex items-center justify-center tone-primary-fg">
              <i data-lucide="wand-2" class="w-4 h-4"></i>
            </div>
            <div>
              <div class="flex items-center space-x-2">
                <span class="text-xs font-bold text-[var(--text-main)]">Recording-to-Flow Wizard (Dual-HAR &amp; Event-Driven Pipeline)</span>
                <span class="badge badge-indigo text-[10px] font-mono">Schritt ${escapeHtml(currentStep)} / 6</span>
              </div>
              <div class="text-[11px] text-[var(--text-muted)] flex items-center gap-3 font-mono">
                <span>Primär: <strong class="text-[var(--text-main)]">${escapeHtml(primaryScriptName)}</strong></span>
                <span>•</span>
                <span>Replay: <strong class="text-[var(--text-main)]">${escapeHtml(replayScriptName)}</strong></span>
              </div>
            </div>
          </div>

          <div class="flex items-center space-x-2">
            ${currentStep > 1 ? `
              <button id="btn-wizard-prev" class="btn btn-secondary btn-sm flex items-center gap-1.5 py-1 px-2.5">
                <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
                <span>Zurück</span>
              </button>
            ` : ''}
            ${currentStep < 6 ? `
              <button id="btn-wizard-next" class="btn btn-primary btn-sm flex items-center gap-1.5 py-1 px-3" ${!state.primaryHarScript && !state.primaryAnalysis ? 'disabled' : ''}>
                <span>Weiter zu Schritt ${escapeHtml(currentStep + 1)}</span>
                <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
              </button>
            ` : ''}
          </div>
        </div>

        <!-- 6-STEPS NAVIGATION BAR -->
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
          ${WIZARD_STEPS.map(s => {
            const isActive = s.num === currentStep;
            const isDone = s.num < currentStep;
            const cls = isActive
              ? 'tone-primary-bg-strong tone-primary-fg border tone-primary-bd font-semibold'
              : isDone
                ? 'bg-[var(--bg-card)] text-[var(--text-main)] border border-[var(--border-color)] hover:bg-[var(--bg-hover)]'
                : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-color)] hover:text-[var(--text-main)]';
            return `
              <button class="wizard-step-btn px-2.5 py-1.5 rounded text-left transition flex items-center space-x-2 ${cls}" data-step="${escapeHtml(s.num)}">
                <i data-lucide="${isDone ? 'check-circle-2' : escapeHtml(s.icon)}" class="w-3.5 h-3.5 shrink-0 ${isDone ? 'tone-success-fg' : isActive ? 'tone-primary-fg' : ''}"></i>
                <div class="min-w-0">
                  <div class="text-[11px] truncate">${escapeHtml(s.title)}</div>
                  <div class="text-[9px] opacity-75 truncate">${escapeHtml(s.subtitle)}</div>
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
      return renderStep2HarEdit(state, 'primary');
    case 3:
      return renderStep3ReplayEvents(state);
    case 4:
      return renderStep2HarEdit(state, 'replay');
    case 5:
      return renderStep5TranspileFlow(state);
    case 6:
      return renderStep6GenerateScripts(state);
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
    <div class="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5">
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
                <span>Aufnahme beenden &amp; zu Schritt 2 wechseln (${escapeHtml(state.liveRequestsCount || 0)} Requests, ${escapeHtml(state.liveEventsCount || 0)} Events)</span>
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
            const showPhysicalSub = dispName !== s.name;
            return `
              <div class="wiz-select-existing-har p-2.5 rounded border cursor-pointer transition flex items-center justify-between ${isSelected ? 'tone-primary-bd tone-primary-bg' : 'border-[var(--border-color)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'}" data-script-id="${escapeHtml(s.id)}">
                <div class="flex items-center space-x-2 min-w-0">
                  <i data-lucide="file-json" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
                  <div class="min-w-0">
                    <div class="text-xs truncate font-semibold text-[var(--text-main)]">${escapeHtml(dispName)}</div>
                    ${showPhysicalSub ? `<div class="text-[10px] font-mono text-[var(--text-muted)] truncate">${escapeHtml(s.name)}</div>` : ''}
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
              <button id="btn-wiz-goto-step2" class="btn btn-primary btn-sm py-1 px-2.5">
                Weiter zu Schritt 2 →
              </button>
            </div>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

/**
 * SCHRITT 2 (Primär-HAR) & SCHRITT 4 (Replay-HAR): HAR BEREINIGEN & UNNÖTIGE REQUESTS ENTFERNEN
 */
function renderStep2HarEdit(state, mode = 'primary') {
  const isReplay = mode === 'replay';
  const analysis = isReplay ? state.replayAnalysis : state.primaryAnalysis;
  const selectedIds = isReplay ? state.replaySelectedEntryIds : state.primarySelectedEntryIds;

  if (!analysis || !Array.isArray(analysis.entries)) {
    return `
      <div class="max-w-xl mx-auto panel p-8 text-center space-y-3">
        <i data-lucide="alert-circle" class="w-8 h-8 mx-auto tone-warning-fg"></i>
        <div class="text-sm font-bold">${isReplay ? 'Noch keine Replay-HAR vorhanden' : 'Noch keine Primär-HAR geladen'}</div>
        <p class="text-xs text-[var(--text-muted)]">
          ${isReplay
            ? 'Führen Sie in Schritt 3 das Event-Driven Skript mit Auto-Recording aus (oder überspringen Sie Schritt 4 direkt zu Schritt 5, falls Sie ohne Replay-HAR arbeiten möchten).'
            : 'Bitte nehmen Sie zuerst in Schritt 1 eine HAR-Datei auf oder wählen Sie eine vorhandene Aufnahme aus.'}
        </p>
        <div class="flex justify-center gap-2 pt-2">
          <button class="btn btn-secondary btn-sm wizard-step-btn" data-step="${isReplay ? 3 : 1}">
            ← Zurück zu Schritt ${isReplay ? 3 : 1}
          </button>
          ${isReplay ? `
            <button class="btn btn-primary btn-sm wizard-step-btn" data-step="5">
              Ohne Replay-HAR weiter zu Schritt 5 →
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }

  const allEntries = analysis.entries || [];
  const domains = analysis.domains || [];
  const search = (state.harFilterSearch || '').toLowerCase().trim();
  const visibleEntries = allEntries.filter(e => {
    if (!search) return true;
    return (
      (e.url || '').toLowerCase().includes(search) ||
      (e.method || '').toLowerCase().includes(search) ||
      (e.domain || '').toLowerCase().includes(search) ||
      String(e.status || '').includes(search)
    );
  });

  const activeCount = allEntries.filter(e => selectedIds.has(e.id)).length;

  return `
    <div class="max-w-6xl mx-auto space-y-4">
      <!-- FILTER TOOLBAR -->
      <div class="panel p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="text-xs font-bold flex items-center gap-2">
              <i data-lucide="filter" class="w-4 h-4 tone-primary-fg"></i>
              <span>${isReplay ? 'Schritt 4: Aufgezeichnete Replay-HAR genauso bereinigen wie Primär-HAR' : 'Schritt 2: Primär-HAR im HAR Studio bereinigen (Unnötige Requests entfernen)'}</span>
              <span class="badge badge-emerald font-mono text-[10px]">${activeCount} / ${allEntries.length} Requests aktiv</span>
            </div>
            <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
              ${isReplay
                ? 'Die Domain- und Asset-Filter aus Schritt 2 wurden automatisch synchron auf die Replay-HAR angewendet. Sie können einzelne Requests hier bei Bedarf nachjustieren.'
                : 'Deaktivieren Sie statische Assets (Bilder, Fonts, CSS, JS), Tracking-Domains oder einzelne irrelevante Requests. Diese Filter werden in Schritt 4 automatisch auch auf die Replay-HAR übertragen.'}
            </p>
          </div>

          <div class="flex items-center gap-2">
            ${isReplay ? `
              <button id="btn-wiz-sync-filters-from-primary" class="btn btn-secondary btn-sm py-1 px-2.5 flex items-center gap-1.5">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5 tone-primary-fg"></i>
                <span>Filter aus Primär-HAR erneut synchron anwenden</span>
              </button>
            ` : `
              <button id="btn-wiz-open-full-har-studio" class="btn btn-secondary btn-sm py-1 px-2.5 flex items-center gap-1.5" title="Im vollständigen HAR Studio öffnen">
                <i data-lucide="sliders" class="w-3.5 h-3.5 tone-primary-fg"></i>
                <span>Im Vollbild-HAR-Studio bearbeiten</span>
              </button>
            `}
          </div>
        </div>

        <!-- KATEGORIE-SCHALTER & DOMAIN-PILLS -->
        <div class="flex flex-wrap items-center gap-4 pt-2 border-t border-[var(--border-color)] text-xs">
          <label class="flex items-center space-x-1.5 cursor-pointer">
            <input type="checkbox" id="wiz-chk-hide-static" ${state.filterHideStatic !== false ? 'checked' : ''} class="rounded tone-primary-fg" data-mode="${escapeHtml(mode)}" />
            <span>Statische Assets ausfiltern (Bilder, Fonts, CSS, Media)</span>
          </label>
          <label class="flex items-center space-x-1.5 cursor-pointer">
            <input type="checkbox" id="wiz-chk-hide-scripts" ${state.filterHideScripts !== false ? 'checked' : ''} class="rounded tone-primary-fg" data-mode="${escapeHtml(mode)}" />
            <span>Frontend .js Bundles ausfiltern</span>
          </label>
          <label class="flex items-center space-x-1.5 cursor-pointer">
            <input type="checkbox" id="wiz-chk-hide-304" ${state.filterHide304 !== false ? 'checked' : ''} class="rounded tone-primary-fg" data-mode="${escapeHtml(mode)}" />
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
                }" data-domain="${escapeHtml(d.domain)}" data-mode="${escapeHtml(mode)}">
                  <span>${escapeHtml(d.domain)}</span>
                  <span class="text-[9px] opacity-75">(${escapeHtml(d.count)})</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}

        <!-- SUCHE & BULK SELECT -->
        <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div class="relative flex-1 min-w-[220px]">
            <i data-lucide="search" class="w-3.5 h-3.5 absolute left-2.5 top-2 text-[var(--text-muted)]"></i>
            <input type="text" id="wiz-input-har-search" value="${escapeHtml(state.harFilterSearch || '')}" placeholder="Requests nach URL, Methode oder Status filtern..." class="field pl-8 py-1 text-xs font-mono w-full" />
          </div>
          <div class="flex items-center gap-1.5">
            <button id="btn-wiz-select-all-reqs" class="btn btn-secondary btn-sm py-1 px-2 text-[11px]" data-mode="${escapeHtml(mode)}">Alle sichtbaren wählen</button>
            <button id="btn-wiz-deselect-all-reqs" class="btn btn-secondary btn-sm py-1 px-2 text-[11px]" data-mode="${escapeHtml(mode)}">Alle sichtbaren abwählen</button>
          </div>
        </div>
      </div>

      <!-- REQUEST TABELLE -->
      <div class="panel overflow-hidden">
        <div class="max-h-[420px] overflow-y-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="border-b border-[var(--border-color)] bg-[var(--bg-darkest)] text-[10px] font-bold text-[var(--text-muted)] uppercase">
                <th class="py-2 px-3 w-10 text-center">Aktiv</th>
                <th class="py-2 px-2 w-12">#</th>
                <th class="py-2 px-2 w-16">Method</th>
                <th class="py-2 px-2 w-14">Status</th>
                <th class="py-2 px-3">URL / Pfad</th>
                <th class="py-2 px-2 w-28">Kategorie</th>
                <th class="py-2 px-3 w-36">Transaktion</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border-color)] font-mono text-[11px]">
              ${visibleEntries.map(e => {
                const isSelected = selectedIds.has(e.id);
                const mCls = e.method === 'POST' ? 'badge-amber' : e.method === 'DELETE' ? 'badge-rose' : 'badge-indigo';
                return `
                  <tr class="hover:bg-[var(--bg-hover)] transition ${isSelected ? '' : 'opacity-45'}">
                    <td class="py-1.5 px-3 text-center">
                      <input type="checkbox" class="wiz-chk-entry rounded tone-primary-fg cursor-pointer" data-entry-id="${escapeHtml(e.id)}" data-mode="${escapeHtml(mode)}" ${isSelected ? 'checked' : ''} />
                    </td>
                    <td class="py-1.5 px-2 text-[var(--text-muted)]">${escapeHtml(e.id)}</td>
                    <td class="py-1.5 px-2"><span class="badge ${mCls} text-[10px] px-1.5 py-0">${escapeHtml(e.method)}</span></td>
                    <td class="py-1.5 px-2 ${e.status >= 400 ? 'tone-danger-fg font-bold' : 'tone-success-fg'}">${escapeHtml(e.status)}</td>
                    <td class="py-1.5 px-3 truncate max-w-md" title="${escapeHtml(e.url)}">${escapeHtml(e.path || e.url)}</td>
                    <td class="py-1.5 px-2"><span class="badge badge-slate text-[9px]">${escapeHtml(e.category || 'other')}</span></td>
                    <td class="py-1.5 px-3 truncate text-[var(--text-subtle)]">${escapeHtml(e.transaction || '-')}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

/**
 * SCHRITT 3: EXECUTE EVENT-DRIVEN SCRIPT WITH AUTOMATIC RECORDING
 */
function renderStep3ReplayEvents(state) {
  const actions = state.eventActions || [];
  const harScripts = (state.project?.scripts || []).filter(s =>
    (s.name || '').toLowerCase().endsWith('.har') &&
    (!state.primaryHarScript || s.id !== state.primaryHarScript.id)
  );

  return `
    <div class="max-w-5xl mx-auto space-y-4">
      <div class="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="text-xs font-bold flex items-center gap-2">
            <i data-lucide="play-circle" class="w-4 h-4 tone-primary-fg"></i>
            <span>Schritt 3: Event-Driven Browser-Skript mit automatischer HAR-Aufzeichnung ausführen</span>
            <span class="badge badge-indigo font-mono text-[10px]">${actions.length} Browser-Schritte</span>
          </div>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Spielt die aufgezeichneten Browser-Events (Navigation, Klicks, Formular-Eingaben) automatisch in einer frischen Chrome-CDP-Sitzung ab und schneidet dabei ein zweites HAR (Replay-HAR) für den automatischen Token-/Korrelations-Vergleich mit.
          </p>
        </div>

        <div class="flex items-center gap-2">
          <button id="btn-wiz-add-event-step" class="btn btn-secondary btn-sm py-1.5 px-2.5 flex items-center gap-1">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Schritt hinzufügen</span>
          </button>
          <button id="btn-wiz-run-event-replay" class="btn btn-primary btn-sm py-1.5 px-3 flex items-center gap-1.5" ${state.isRunningReplay ? 'disabled' : ''}>
            <i data-lucide="${state.isRunningReplay ? 'loader-2' : 'play'}" class="w-3.5 h-3.5 ${state.isRunningReplay ? 'animate-spin' : ''}"></i>
            <span>${state.isRunningReplay ? 'Führe Event-Driven Skript & Auto-Recording aus...' : 'Event-Driven Skript mit Auto-Recording jetzt starten'}</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <!-- EVENT-DRIVEN SCHRITTE LISTE (2/3) -->
        <div class="lg:col-span-2 panel p-4 space-y-2.5">
          <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
            <span class="text-xs font-bold">Aufgezeichnete Event-Driven Browser-Aktionen</span>
            <div class="flex items-center gap-2 text-xs">
              <label class="text-[11px] text-[var(--text-muted)]">Verzögerung/Schritt (Sek.):</label>
              <input type="number" id="wiz-input-replay-delay" step="0.2" min="0.2" max="5" value="${escapeHtml(state.replayStepDelay || 0.8)}" class="field w-16 font-mono text-xs py-0.5 px-1.5" />
            </div>
          </div>

          <div class="space-y-1.5 max-h-80 overflow-y-auto pr-1">
            ${actions.length === 0 ? `
              <div class="p-6 text-center text-xs text-[var(--text-muted)]">
                Keine DOM-Events vorhanden. Sie können über „+ Schritt hinzufügen“ eigene Browser-Schritte (Navigate, Click, Fill) anlegen.
              </div>
            ` : actions.map((act, idx) => `
              <div class="p-2 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2 text-xs">
                <div class="flex items-center gap-2 min-w-0 flex-1">
                  <span class="badge badge-slate font-mono text-[10px]">#${idx + 1}</span>
                  <select class="wiz-event-type-select field py-0.5 px-1.5 text-[11px] w-28 font-mono" data-idx="${idx}">
                    <option value="navigate" ${act.type === 'navigate' ? 'selected' : ''}>navigate</option>
                    <option value="click" ${act.type === 'click' ? 'selected' : ''}>click</option>
                    <option value="fill" ${act.type === 'fill' ? 'selected' : ''}>fill</option>
                    <option value="wait_timeout" ${act.type === 'wait_timeout' ? 'selected' : ''}>wait</option>
                  </select>
                  <input type="text" class="wiz-event-target-input field py-0.5 px-2 text-[11px] font-mono flex-1" data-idx="${idx}" value="${escapeHtml(act.type === 'navigate' ? (act.url || '') : act.type === 'wait_timeout' ? String(act.duration_ms || 1000) : (act.selector || ''))}" placeholder="${act.type === 'navigate' ? 'https://...' : act.type === 'wait_timeout' ? 'Dauer in ms' : 'CSS Selektor (z.B. #login-btn)'}" />
                  ${act.type === 'fill' ? `
                    <input type="text" class="wiz-event-value-input field py-0.5 px-2 text-[11px] font-mono w-36" data-idx="${idx}" value="${escapeHtml(act.value || '')}" placeholder="Eingabewert..." />
                  ` : ''}
                </div>
                <button class="btn btn-icon p-1 hover-tone-danger-fg btn-wiz-del-event" data-idx="${idx}" title="Schritt entfernen">
                  <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- RECHTE SPALTE: REPLAY STATUS ODER VORHANDENES ZWEIT-HAR WÄHLEN -->
        <div class="panel p-4 space-y-3">
          <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
            <span class="text-xs font-bold">Replay-Aufnahme Status</span>
            ${state.replayAnalysis ? `
              <button id="btn-wiz-clear-replay-har" class="btn btn-secondary btn-xs py-0.5 px-2 text-[10px] flex items-center gap-1" title="Verknüpftes Replay-HAR entfernen oder anderes wählen">
                <i data-lucide="unlink" class="w-3 h-3"></i>
                <span>Verknüpfung lösen</span>
              </button>
            ` : ''}
          </div>

          ${state.replayAnalysis ? `
            <div class="p-3 rounded border tone-success-bd tone-success-bg space-y-2 text-xs">
              <div class="font-bold tone-success-fg flex items-center gap-1.5">
                <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                <span>Replay-HAR aktiv verknüpft!</span>
              </div>
              <div class="text-[11px] text-[var(--text-subtle)] space-y-0.5">
                <div>Aufnahme: <strong class="text-[var(--text-main)]">${escapeHtml(getHarDisplayName(state.replayHarScript) || 'Replay-Aufnahme')}</strong></div>
                <div class="font-mono text-[10px] text-[var(--text-muted)]">Datei: ${escapeHtml(state.replayHarScript?.name || 'replay.har')} • ${escapeHtml(state.replayAnalysis.entries?.length || 0)} Requests</div>
              </div>
              <button id="btn-wiz-goto-step4" class="btn btn-primary btn-sm w-full py-1.5">
                Weiter zu Schritt 4 (Replay-HAR bereinigen) →
              </button>
            </div>
          ` : ''}

          <div class="text-xs text-[var(--text-muted)] space-y-2">
            <p>${state.replayAnalysis ? 'Andere vorhandene HAR-Aufnahme als Replay-HAR wählen / wechseln:' : 'Klicken Sie oben auf <strong>„Event-Driven Skript mit Auto-Recording jetzt starten“</strong>, oder wählen Sie alternativ eine vorhandene zweite HAR-Aufnahme aus dem Projekt:'}</p>
            <div class="space-y-1 max-h-48 overflow-y-auto pr-1">
              ${harScripts.length === 0 ? `
                <div class="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] text-[11px] text-center">
                  Keine weiteren .har Aufnahmen im Projekt.
                </div>
              ` : harScripts.map(s => {
                const isSelectedReplay = state.replayHarScript && state.replayHarScript.id === s.id;
                const dispName = getHarDisplayName(s);
                return `
                  <button class="wiz-select-replay-har w-full text-left px-2.5 py-1.5 rounded border transition flex items-center justify-between gap-2 ${isSelectedReplay ? 'tone-primary-bd tone-primary-bg font-semibold' : 'border-[var(--border-color)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'}" data-script-id="${escapeHtml(s.id)}">
                    <div class="min-w-0">
                      <div class="text-[11px] text-[var(--text-main)] truncate">${escapeHtml(dispName)}</div>
                      ${dispName !== s.name ? `<div class="font-mono text-[9px] text-[var(--text-muted)] truncate">${escapeHtml(s.name)}</div>` : ''}
                    </div>
                    <span class="badge ${isSelectedReplay ? 'badge-indigo' : 'badge-slate'} text-[9px] font-mono shrink-0">
                      ${isSelectedReplay ? 'Aktiv' : 'Verknüpfen'}
                    </span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * SCHRITT 5: TRANSPILE TO FLOW (FLOW-IR & DUAL-HAR / LOADRUNNER KORRELATION)
 */
function renderStep5TranspileFlow(state) {
  const corrs = state.detectedCorrelations || [];
  const flow = state.transpiledFlow;
  const actionNodes = flow?.sections?.action || [];

  return `
    <div class="max-w-6xl mx-auto space-y-4">
      <div class="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="text-xs font-bold flex items-center gap-2">
            <i data-lucide="workflow" class="w-4 h-4 text-teal-400"></i>
            <span>Schritt 5: Transpile to Flow &amp; Automatische Korrelation (Dual-HAR Diff + LoadRunner Katalog)</span>
            <span class="badge badge-teal font-mono text-[10px]">${actionNodes.length} Flow-Knoten</span>
            <span class="badge badge-amber font-mono text-[10px]">${corrs.filter(c => state.approvedCorrelationIds.has(c.id)).length} / ${corrs.length} Korrelationen aktiv</span>
          </div>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Die bereinigten Requests wurden in das Luprunner Flow-IR übertragen und mit den erkannten Korrelationsregeln (aus dem Vergleich Primär-HAR vs. Replay-HAR sowie dem Microsoft/Oracle/SAP/Custom-Katalog) verknüpft.
          </p>
        </div>

        <div class="flex items-center gap-2">
          <input type="text" id="wiz-input-flow-name" value="${escapeHtml(state.flowFileName || 'user_journey.flow.json')}" class="field font-mono text-xs py-1 px-2.5 w-56" />
          <button id="btn-wiz-save-and-open-flow" class="btn btn-secondary btn-sm py-1.5 px-3 flex items-center gap-1.5">
            <i data-lucide="external-link" class="w-3.5 h-3.5 text-teal-400"></i>
            <span>Flow speichern &amp; im Flow Studio öffnen</span>
          </button>
          <button id="btn-wiz-goto-step6" class="btn btn-primary btn-sm py-1.5 px-3 flex items-center gap-1.5">
            <span>Weiter zu Schritt 6 (Skript-Export) →</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <!-- LINKE SPALTE: ERKANNTE KORRELATIONEN -->
        <div class="panel p-4 space-y-3">
          <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
            <span class="text-xs font-bold flex items-center gap-1.5">
              <i data-lucide="key" class="w-3.5 h-3.5 tone-warning-fg"></i>
              <span>Erkannte Dynamische Tokens &amp; Korrelationen (${corrs.length})</span>
            </span>
          </div>

          <div class="space-y-2 max-h-96 overflow-y-auto pr-1">
            ${corrs.length === 0 ? `
              <div class="p-6 text-center text-xs text-[var(--text-muted)]">
                Keine dynamischen Session-/CSRF-Tokens in den ausgewählten Requests erkannt.
              </div>
            ` : corrs.map(c => {
              const isApproved = state.approvedCorrelationIds.has(c.id);
              const badgeCls = c.is_dual_diff ? 'badge-emerald' : c.vendor ? 'badge-indigo' : 'badge-amber';
              const badgeLabel = c.is_dual_diff ? 'Dual-HAR Diff' : (c.vendor || c.extractor_type || 'Auto');
              return `
                <label class="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-start justify-between gap-2 cursor-pointer text-xs ${isApproved ? '' : 'opacity-50'}">
                  <div class="flex items-start gap-2 min-w-0">
                    <input type="checkbox" class="wiz-chk-corr mt-0.5 rounded tone-primary-fg" data-corr-id="${escapeHtml(c.id)}" ${isApproved ? 'checked' : ''} />
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="font-bold font-mono tone-warning-fg">${escapeHtml(c.token_name || c.var_name)}</span>
                        <span>→</span>
                        <code class="px-1 py-0 rounded bg-[var(--bg-card)] tone-success-fg font-mono">\${${escapeHtml(c.var_name)}}</code>
                        <span class="badge ${badgeCls} text-[9px] font-mono">${escapeHtml(badgeLabel)}</span>
                      </div>
                      <div class="text-[10px] text-[var(--text-muted)] font-mono truncate mt-1">
                        Quelle: ${escapeHtml(c.source_url || 'Response')} ${c.replay_value ? `• Primär: "${escapeHtml(c.value_sample)}" ≠ Replay: "${escapeHtml(String(c.replay_value).slice(0, 24))}"` : ''}
                      </div>
                    </div>
                  </div>
                </label>
              `;
            }).join('')}
          </div>
        </div>

        <!-- RECHTE SPALTE: TRANSPILIERTE FLOW-KNOTEN VORSCHAU -->
        <div class="panel p-4 space-y-3">
          <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
            <span class="text-xs font-bold flex items-center gap-1.5">
              <i data-lucide="git-branch" class="w-3.5 h-3.5 text-teal-400"></i>
              <span>Transpilierte Flow-Pipeline (${actionNodes.length} Schritte)</span>
            </span>
          </div>

          <div class="space-y-1.5 max-h-96 overflow-y-auto pr-1 font-mono text-[11px]">
            ${actionNodes.map((n, idx) => {
              const exts = n.config?.extractors || [];
              return `
                <div class="p-2 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="text-[10px] text-[var(--text-muted)]">#${idx + 1}</span>
                    <span class="badge badge-indigo text-[9px] px-1.5 py-0">${escapeHtml(n.config?.method || n.type)}</span>
                    <span class="truncate text-[var(--text-main)]">${escapeHtml(n.name || n.config?.url || '')}</span>
                  </div>
                  ${exts.length > 0 ? `<span class="badge badge-amber text-[9px] shrink-0">${exts.length} Extractor(s)</span>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * SCHRITT 6: OPTIONAL GENERATE SCRIPT (k6 HTTP / JMeter .jmx / Event-Driven Browser Skript)
 */
function renderStep6GenerateScripts(state) {
  const targetType = state.exportTargetType || 'k6_http';

  return `
    <div class="max-w-6xl mx-auto space-y-4">
      <div class="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="text-xs font-bold flex items-center gap-2">
            <i data-lucide="file-code" class="w-4 h-4 tone-primary-fg"></i>
            <span>Schritt 6 (Optional): Ausführbares Lasttest-Skript aus dem Flow generieren</span>
          </div>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Wählen Sie das gewünschte Zielformat (Grafana k6 HTTP-Skript, Apache JMeter .jmx Testplan oder Event-Driven k6 Browser-Skript) und speichern Sie es direkt im Projekt.
          </p>
        </div>

        <div class="flex items-center gap-2">
          <input type="text" id="wiz-input-export-filename" value="${escapeHtml(state.exportScriptName || 'generated_test.js')}" class="field font-mono text-xs py-1 px-2.5 w-60" />
          <button id="btn-wiz-save-generated-script" class="btn btn-primary btn-sm py-1.5 px-3 flex items-center gap-1.5">
            <i data-lucide="save" class="w-3.5 h-3.5"></i>
            <span>Skript speichern &amp; im Editor öffnen</span>
          </button>
        </div>
      </div>

      <!-- AUSWAHL DER 3 ZIEL-ENGINES -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button class="wiz-target-engine-card p-3.5 rounded-lg border text-left transition flex items-start space-x-3 ${targetType === 'k6_http' ? 'tone-primary-bd tone-primary-bg' : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-hover)]'}" data-engine="k6_http">
          <i data-lucide="zap" class="w-5 h-5 tone-accent-fg shrink-0 mt-0.5"></i>
          <div>
            <div class="text-xs font-bold text-[var(--text-main)]">1. Grafana k6 HTTP-Skript (.js)</div>
            <div class="text-[11px] text-[var(--text-muted)] mt-0.5">Protokoll-basiertes High-Performance Skript inkl. aller Korrelationen &amp; Gruppen.</div>
          </div>
        </button>

        <button class="wiz-target-engine-card p-3.5 rounded-lg border text-left transition flex items-start space-x-3 ${targetType === 'jmeter' ? 'tone-primary-bd tone-primary-bg' : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-hover)]'}" data-engine="jmeter">
          <i data-lucide="cpu" class="w-5 h-5 tone-danger-fg shrink-0 mt-0.5"></i>
          <div>
            <div class="text-xs font-bold text-[var(--text-main)]">2. Apache JMeter Testplan (.jmx)</div>
            <div class="text-[11px] text-[var(--text-muted)] mt-0.5">Standardkonformer JMeter 5.6+ XML-Testplan mit Regex-/JSON-PostProcessors.</div>
          </div>
        </button>

        <button class="wiz-target-engine-card p-3.5 rounded-lg border text-left transition flex items-start space-x-3 ${targetType === 'k6_browser' ? 'tone-primary-bd tone-primary-bg' : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-hover)]'}" data-engine="k6_browser">
          <i data-lucide="monitor-play" class="w-5 h-5 tone-success-fg shrink-0 mt-0.5"></i>
          <div>
            <div class="text-xs font-bold text-[var(--text-main)]">3. Event-Driven Browser Skript (.browser.js)</div>
            <div class="text-[11px] text-[var(--text-muted)] mt-0.5">Echtes Chromium / Playwright-kompatibles k6-Browser-Skript aus Ihren DOM-Events.</div>
          </div>
        </button>
      </div>

      <!-- CODE VORSCHAU -->
      <div class="panel p-4 space-y-2">
        <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
          <span class="text-xs font-bold font-mono">${escapeHtml(state.exportScriptName || 'generated_test.js')}</span>
          <span class="badge badge-slate font-mono text-[10px]">${escapeHtml(targetType)}</span>
        </div>
        <pre class="p-3 rounded bg-[var(--bg-darkest)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--text-main)] overflow-x-auto max-h-96 select-text whitespace-pre">${escapeHtml(state.generatedCodePreview || '// Code wird generiert...')}</pre>
      </div>
    </div>
  `;
}

