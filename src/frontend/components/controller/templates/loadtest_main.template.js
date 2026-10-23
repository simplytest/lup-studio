/** Reine Template-Funktion: Lasttest-Controller Haupt-Arbeitsbereich. */
import { escapeHtml } from '../../../utils/html.js';
import { PRESET_CONFIGS, getPresetBadge } from './loadtest_presets.template.js?v=20261022f';
import { SCRIPT_PALETTE, parseOffsetSeconds, parseSec, formatSecondsToDuration } from './loadtest_curve_single.template.js?v=20261022f';
import { renderSvgMultiScriptLoadCurve } from './loadtest_curve_multi.template.js?v=20261022f';
import { renderLoadtestControllerInspectorTemplate } from './loadtest_inspector.template.js?v=20261022f';

/**
 * 2. MAIN WORKSPACE (Mitte): Szenario Studio / Editor & Lastkurve
 */
export function renderLoadtestControllerMainTemplate({
  scenario = null,
  activeTab = 'profile', // 'profile', 'curve', 'all_scripts_curve', 'scripts', 'agents', 'slas'
  capacityPreview = null,
  scripts = [],
  agents = [],
  slas = [],
  releases = [],
  selectedReleaseId = null,
  activeProject = null,
  isSaving = false,
  isRunning = false,
  isInspectorOpen = true,
  inspectorWidth = 320,
  isLoadingCapacity = false,
  curveScope = 'all',
  hiddenScriptIds = new Set(),
  selectedScriptCurveId = null
}) {
  if (!scenario) {
    return `
      <div class="h-full flex flex-col items-center justify-center p-8 text-center bg-[var(--bg-main)] text-[var(--text-muted)] select-none">
        <div class="w-16 h-16 rounded-2xl tone-info-bg border tone-info-bd flex items-center justify-center mb-4 tone-info-fg">
          <i data-lucide="crosshair" class="w-8 h-8"></i>
        </div>
        <h2 class="text-base font-bold text-[var(--text-main)] mb-1">Kein Lasttest-Szenario ausgewählt</h2>
        <p class="text-xs max-w-md text-[var(--text-muted)] mb-5">
          Wählen Sie ein bestehendes Szenario in der linken Leiste aus oder erstellen Sie ein neues Profil für Ihre Lasttests.
        </p>
        <button id="btn-create-scenario-center" class="px-4 py-2 tone-info-solid hover-tone-info-solid text-white rounded-md text-xs font-semibold shadow-md flex items-center gap-2 transition-all">
          <i data-lucide="plus" class="w-4 h-4"></i>
          Neues Lasttest-Szenario anlegen
        </button>
      </div>
    `;
  }

  const isTps = scenario.workload_type === 'tps';
  const profileMode = scenario.load_profile_mode === 'scripts' ? 'scripts' : 'phases';
  const isScriptsMode = profileMode === 'scripts';
  const isPhasesMode = !isScriptsMode;
  const globalStages = scenario.stages || [];
  const scriptsDist = scenario.scripts_distribution || [];
  const selectedSlas = scenario.sla_class_ids || [];
  const circuit = scenario.circuit_breaker || {
    max_error_rate_pct: 10,
    max_p95_ms: 5000,
    time_window_seconds: 30,
    abort_on_agent_failure: true
  };

  // Strikt auf ausführbare Lasttestskripte filtern (.js, .ts, .jmx), niemals HARs
  const cleanScripts = (scripts || []).filter(sc => {
    const name = (sc.name || '').toLowerCase();
    const isExecutable = name.endsWith('.js') || name.endsWith('.ts') || name.endsWith('.jmx');
    const isCompanion = name.endsWith('.har') || name.endsWith('.recipe.json') || name.endsWith('.events.json') || name.endsWith('.manifest.json');
    return isExecutable && !isCompanion;
  });

  // Kurven-Fokus & Stufen (Punkt 9)
  let activeStages = globalStages;
  let sumStages = null;
  let activeCurveTitle = null;
  const activeScriptDist = curveScope !== 'all' ? scriptsDist.find(d => d.script_id === curveScope) : null;
  if (isScriptsMode && curveScope !== 'all' && activeScriptDist) {
    activeStages = activeScriptDist.stages && activeScriptDist.stages.length > 0 ? activeScriptDist.stages : globalStages;
    sumStages = globalStages;
    activeCurveTitle = activeScriptDist.script_name || 'Skript-Kurve';
  } else if (isScriptsMode) {
    activeStages = [];
  }

  // Workload Berechnungen: Mix aus absolut (VUs) und prozentual (%) (Punkt 8)
  let totalAbsoluteVus = 0;
  let totalPercent = 0;
  scriptsDist.forEach(d => {
    const mode = d.allocation_mode || 'percent';
    if (mode === 'absolute') {
      totalAbsoluteVus += (parseInt(d.target_vus, 10) || 0);
    } else {
      totalPercent += (parseFloat(d.weight_percent) || 0);
    }
  });

  const targetTotal = scenario.target_vus || 100;
  const remainingVusForPercent = Math.max(0, targetTotal - totalAbsoluteVus);
  const hasPercentScripts = scriptsDist.some(d => (d.allocation_mode || 'percent') === 'percent');
  const isPercentValid = !hasPercentScripts || Math.abs(totalPercent - 100) < 0.1;
  const isWeightValid = isPercentValid && (totalAbsoluteVus <= targetTotal);

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] overflow-hidden">
      <!-- 1. Header Toolbar (Dunkler, neutral User Rule 4 via main.css) -->
      <div id="loadtest-main-header" class="h-12 px-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="flex items-center gap-2">
            <i data-lucide="target" class="w-4 h-4 tone-danger-fg shrink-0"></i>
            <input 
              type="text" 
              id="input-scenario-name" 
              value="${escapeHtml(scenario.name)}" 
              class="bg-transparent font-bold text-sm text-[var(--text-main)] border-b border-transparent hover:border-[var(--border-color)] focus-tone-info-bd focus:outline-none px-1 py-0.5 rounded transition-all max-w-xs truncate"
              placeholder="Szenario Name"
              title="Klicken zum Umbenennen"
            />
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${getPresetBadge(scenario.test_type)}
            <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)]">
              ${isTps ? 'TPS-Modell' : 'VU-Modell'}
            </span>
          </div>
        </div>

        <!-- Rechte Aktions-Buttons -->
        <div class="flex items-center gap-2 shrink-0">
          <button 
            id="btn-save-scenario" 
            class="px-3 py-1.5 bg-[var(--bg-card)] hover:bg-[var(--bg-card)]/80 text-[var(--text-main)] border border-[var(--border-color)] rounded text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm ${isSaving ? 'opacity-50 cursor-wait' : ''}"
            ${isSaving ? 'disabled' : ''}
          >
            <i data-lucide="${isSaving ? 'loader-2' : 'save'}" class="w-3.5 h-3.5 ${isSaving ? 'animate-spin tone-info-fg' : 'tone-success-fg'}"></i>
            <span>${isSaving ? 'Speichert...' : 'Speichern'}</span>
          </button>

          <button 
            id="btn-capacity-preview" 
            class="px-3 py-1.5 tone-primary-bg-strong hover-tone-primary-bg-strong tone-primary-fg border tone-primary-bd rounded text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
            title="Berechnet CPU, RAM & Testdaten-Bedarf"
          >
            <i data-lucide="cpu" class="w-3.5 h-3.5 tone-primary-fg"></i>
            <span>Kapazität prüfen</span>
          </button>

          <button 
            id="btn-start-run" 
            class="px-3.5 py-1.5 tone-success-solid hover-tone-success-solid text-white rounded text-xs font-bold flex items-center gap-1.5 transition-all shadow-md ${isRunning ? 'opacity-50 cursor-wait' : ''}"
            ${isRunning ? 'disabled' : ''}
          >
            <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
            <span>Testlauf starten</span>
          </button>

          <div class="w-px h-5 bg-[var(--border-color)] mx-1"></div>

          <button 
            id="btn-toggle-inspector" 
            class="p-1.5 rounded hover:bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors ${isInspectorOpen ? 'tone-info-fg' : ''}" 
            title="${isInspectorOpen ? 'Inspector ausblenden' : 'Inspector einblenden'}"
          >
            <i data-lucide="sidebar-open" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- 2. Sub-Tabs Bar -->
      <div class="h-9 px-4 bg-[var(--bg-card)]/50 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 select-none">
        <div class="flex items-center gap-1">
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'profile' ? 'tone-info-bg-strong tone-info-fg font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="profile">
            <i data-lucide="sliders" class="w-3.5 h-3.5"></i>
            <span>1. Test-Typ &amp; Lastprofil</span>
          </button>
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'curve' ? 'tone-info-bg-strong tone-info-fg font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="curve">
            <i data-lucide="activity" class="w-3.5 h-3.5"></i>
            <span>2. Lastkurven &amp; Timeline</span>
          </button>
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'scripts' ? 'tone-info-bg-strong tone-info-fg font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="scripts">
            <i data-lucide="file-code" class="w-3.5 h-3.5"></i>
            <span>3. Workload &amp; Skript-Mix</span>
            ${!isWeightValid ? '<span class="w-1.5 h-1.5 rounded-full tone-warning-bg-strong" title="Workload-Summe unvollständig"></span>' : ''}
          </button>
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'agents' ? 'tone-info-bg-strong tone-info-fg font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="agents">
            <i data-lucide="server" class="w-3.5 h-3.5"></i>
            <span>4. Cluster &amp; Agenten</span>
          </button>
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'slas' ? 'tone-info-bg-strong tone-info-fg font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="slas">
            <i data-lucide="shield-alert" class="w-3.5 h-3.5"></i>
            <span>5. SLAs &amp; Circuit Breaker</span>
          </button>
        </div>

        <div class="text-[11px] font-mono text-[var(--text-muted)] flex items-center gap-3">
          <span>Ziel: <strong class="text-[var(--text-main)]">${scenario.target_vus} ${isTps ? 'TPS' : 'VUs'}</strong></span>
          <span>Dauer: <strong class="text-[var(--text-main)]">${scenario.duration_minutes} min</strong></span>
        </div>
      </div>

      <!-- 3. Zentraler Bereich: Editor-Content + Splitter + Inspector -->
      <div class="flex-1 flex overflow-hidden relative">
        <div id="loadtest-main-scroll-container" class="flex-1 overflow-y-auto p-4 space-y-6">

        <!-- ============================================================== -->
        <!-- TAB 1: TEST-TYP & LASTPROFIL (PRESET WIZARD) -->
        <!-- ============================================================== -->
        <div id="tab-content-profile" class="${activeTab === 'profile' ? 'block' : 'hidden'} space-y-6">
          <div>
            <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-3 flex items-center gap-1.5">
              <i data-lucide="sparkles" class="w-4 h-4 tone-info-fg"></i>
              Vorkonfigurierte Lasttest-Muster (Wizard)
            </h3>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              ${PRESET_CONFIGS.map(preset => {
                const isCurrent = scenario.test_type === preset.type;
                return `
                  <div 
                    class="preset-card p-3 rounded-lg border cursor-pointer transition-all flex flex-col justify-between select-none ${
                      isCurrent 
                        ? 'tone-info-bg tone-info-bd text-[var(--text-main)] shadow-md ring-1 tone-info-ring' 
                        : 'bg-[var(--bg-card)] border-[var(--border-color)] hover-tone-info-bd hover:bg-[var(--bg-card)]/80 text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }"
                    data-preset-type="${preset.type}"
                  >
                    <div>
                      <div class="flex items-center justify-between mb-1.5">
                        <span class="font-bold text-xs flex items-center gap-1.5 text-[var(--text-main)]">
                          <i data-lucide="${preset.icon}" class="w-4 h-4 text-${preset.color}-400"></i>
                          ${escapeHtml(preset.title)}
                        </span>
                        ${isCurrent ? '<i data-lucide="check-circle-2" class="w-4 h-4 tone-info-fg"></i>' : ''}
                      </div>
                      <span class="text-[10px] font-mono tone-info-fg mb-2 block">${escapeHtml(preset.subtitle)}</span>
                      <p class="text-[11px] leading-relaxed text-[var(--text-muted)]">${escapeHtml(preset.desc)}</p>
                    </div>
                    <button class="mt-3 text-[11px] font-semibold tone-info-fg hover-tone-info-fg flex items-center gap-1">
                      <span>${isCurrent ? 'Aktiv' : 'Profil anwenden'}</span>
                      <i data-lucide="arrow-right" class="w-3 h-3"></i>
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Basis-Parameter Formular -->
          <div class="bg-[var(--bg-card)] p-4 rounded-lg border border-[var(--border-color)] space-y-4">
            <h4 class="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="settings-2" class="w-4 h-4 tone-info-fg"></i>
              Szenario Basisdaten & Laststeuerung
            </h4>
            
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Beschreibung / Zielsetzung</label>
                <textarea 
                  id="input-scenario-desc" 
                  rows="2" 
                  class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-info-bd text-[var(--text-main)]"
                  placeholder="Zweck des Lasttests, z.B. Release 2.4 Lasttest vor Black-Friday..."
                >${escapeHtml(scenario.description || '')}</textarea>
              </div>

              <div class="space-y-3">
                <div>
                  <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Lastmodell (Workload-Typ)</label>
                  <div class="flex items-center gap-2">
                    <button 
                      class="btn-set-workload-type flex-1 py-1.5 px-3 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${!isTps ? 'tone-info-bg-strong tone-info-fg tone-info-bd font-bold' : 'bg-[var(--bg-main)] text-[var(--text-muted)] border-[var(--border-color)]'}" 
                      data-type="vus"
                    >
                      <i data-lucide="users" class="w-3.5 h-3.5"></i>
                      <span>Virtuelle Benutzer (VUs)</span>
                    </button>
                    <button 
                      class="btn-set-workload-type flex-1 py-1.5 px-3 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${isTps ? 'tone-info-bg-strong tone-info-fg tone-info-bd font-bold' : 'bg-[var(--bg-main)] text-[var(--text-muted)] border-[var(--border-color)]'}" 
                      data-type="tps"
                    >
                      <i data-lucide="gauge" class="w-3.5 h-3.5"></i>
                      <span>Arrival Rate / TPS</span>
                    </button>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      ${isTps ? 'Ziel-TPS (Transaktionen/s)' : 'Ziel-VUs (Peak Load)'} ${isScriptsMode ? '(abgeleitet)' : ''}
                    </label>
                    <input 
                      type="number" 
                      id="input-scenario-target-vus" 
                      min="1" 
                      max="100000" 
                      value="${scenario.target_vus || 100}" 
                      class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-info-bd text-[var(--text-main)] font-mono font-bold ${isScriptsMode ? 'opacity-70 cursor-not-allowed' : ''}"
                      ${isScriptsMode ? 'disabled title="Im Skript-Modell wird der Peak aus den Skriptkurven abgeleitet."' : ''}
                    />
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Geplante Dauer (Minuten) ${isScriptsMode ? '(abgeleitet)' : ''}</label>
                    <input 
                      type="number" 
                      id="input-scenario-duration" 
                      min="1" 
                      max="2880" 
                      value="${scenario.duration_minutes || 15}" 
                      class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-info-bd text-[var(--text-main)] font-mono font-bold ${isScriptsMode ? 'opacity-70 cursor-not-allowed' : ''}"
                      ${isScriptsMode ? 'disabled title="Im Skript-Modell wird die Dauer aus den Skriptkurven abgeleitet."' : ''}
                    />
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Synchronisations-Modell</label>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      class="btn-set-load-profile-mode flex-1 py-1.5 px-3 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${isPhasesMode ? 'tone-info-bg-strong tone-info-fg tone-info-bd font-bold' : 'bg-[var(--bg-main)] text-[var(--text-muted)] border-[var(--border-color)]'}"
                      data-mode="phases"
                      title="Globales Phasenprofil ist die Wahrheit. Skriptkurven sind daraus abgeleitet."
                    >
                      <i data-lucide="layers" class="w-3.5 h-3.5"></i>
                      <span>Phasen-Modell</span>
                    </button>
                    <button
                      type="button"
                      class="btn-set-load-profile-mode flex-1 py-1.5 px-3 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${isScriptsMode ? 'tone-info-bg-strong tone-info-fg tone-info-bd font-bold' : 'bg-[var(--bg-main)] text-[var(--text-muted)] border-[var(--border-color)]'}"
                      data-mode="scripts"
                      title="Skriptkurven sind die Wahrheit. Die Summenkurve ist nur abgeleitet."
                    >
                      <i data-lucide="git-merge" class="w-3.5 h-3.5"></i>
                      <span>Skript-Modell</span>
                    </button>
                  </div>
                  <span class="text-[10px] text-[var(--text-muted)] mt-1 block">
                    ${isPhasesMode
                      ? 'Phasen-Modell aktiv: Dauer und Stufen kommen aus dem Lasttest; Skriptkurven zeigen nur die Verteilung.'
                      : 'Skript-Modell aktiv: Jede Skriptkurve definiert ihre eigene Last; die globale Kurve ist nur die Summe.'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ============================================================== -->
        <!-- TAB 2: LASTKURVEN, TIMELINE & STAGES (KONSOLIDIERT) -->
        <!-- ============================================================== -->
        <div id="tab-content-curve" class="${activeTab === 'curve' ? 'block' : 'hidden'} space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] shadow-sm">
            <div class="flex items-center gap-3">
              <div class="w-9 h-9 rounded-lg tone-info-bg border tone-info-bd flex items-center justify-center tone-info-fg shrink-0">
                <i data-lucide="git-merge" class="w-4 h-4"></i>
              </div>
              <div>
                <div class="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                  <span>Gesamtszenario Lastverlauf (Multi-Skript, Zeitversatz &amp; Stufen)</span>
                  <span class="text-[10px] px-2 py-0.5 rounded tone-info-bg-strong tone-info-fg border tone-info-bd font-mono font-semibold">
                    ${scriptsDist.length} Skripte im Mix
                  </span>
                </div>
                <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                  ${isPhasesMode
                    ? 'Globales Phasenprofil ist führend. Skriptkurven visualisieren die Verteilung je Skript.'
                    : 'Skriptkurven sind führend. Die Summenkurve zeigt nur die daraus abgeleitete Gesamtsumme.'}
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <button class="controller-tab-btn px-3 py-1.5 tone-info-bg-strong tone-info-fg hover-tone-info-bg-strong border tone-info-bd rounded text-xs font-semibold flex items-center gap-1.5 transition-colors" data-tab="scripts">
                <i data-lucide="file-code" class="w-3.5 h-3.5"></i>
                <span>Workload &amp; Skript-Mix anpassen</span>
              </button>
            </div>
          </div>

          <!-- Multi-Skript SVG Chart mit allen Skripten, Offsets und Summenkurve -->
          ${isPhasesMode ? renderSvgMultiScriptLoadCurve({
            scenario,
            scriptsDist,
            cleanScripts,
            isTps,
            hiddenScriptIds,
            selectedScriptId: selectedScriptCurveId,
            curveScope,
            activeStages
          }) : `
            <div class="p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] text-xs text-[var(--text-muted)] flex items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <i data-lucide="info" class="w-4 h-4 tone-info-fg shrink-0"></i>
                <span>Im Skript-Modell liegt der interaktive Workload-Graph direkt im Tab "Workload &amp; Skript-Mix", damit Graph, Allokation, Start und Dauer an einem Ort zusammenbleiben.</span>
              </div>
              <button class="controller-tab-btn px-3 py-1.5 tone-info-bg-strong tone-info-fg hover-tone-info-bg-strong border tone-info-bd rounded text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0" data-tab="scripts">
                <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                <span>Zur Advanced-Ansicht</span>
              </button>
            </div>
          `}

          <!-- Detaillierte Skript-Timeline & Start-Offset Tabelle -->
          ${scriptsDist.length > 0 ? `
            <div class="bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] overflow-hidden shadow-sm">
              <div class="h-10 px-4 bg-[var(--bg-elevated)] border-b border-[var(--border-color)] flex items-center justify-between">
                <span class="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                  <i data-lucide="clock" class="w-4 h-4 tone-info-fg"></i>
                  Skript-Offsets &amp; Zeitverlauf-Übersicht
                </span>
                <span class="text-[11px] text-[var(--text-muted)] font-mono">
                  Zeile anklicken fokussiert das Skript im Graphen und öffnet unten seine Stufen
                </span>
              </div>

              <table class="w-full text-left text-xs">
                <thead class="bg-[var(--bg-main)] text-[var(--text-muted)] border-b border-[var(--border-color)] text-[11px] uppercase tracking-wider font-semibold">
                  <tr>
                    <th class="py-2.5 px-3 w-14 text-center">Kurve</th>
                    <th class="py-2.5 px-3 w-10 text-center">Farbe</th>
                    <th class="py-2.5 px-3">Skript-Name &amp; Pfad</th>
                    <th class="py-2.5 px-3 w-56">Allokation (% / VUs)</th>
                    <th class="py-2.5 px-3 w-32 text-center">Start-Offset</th>
                    <th class="py-2.5 px-3 w-24">Dauer</th>
                    <th class="py-2.5 px-3 w-24 font-mono">Peak-Last</th>
                    <th class="py-2.5 px-3 w-48">Zeitfenster (Gantt)</th>
                    <th class="py-2.5 px-3 w-28 text-right">Aktion</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[var(--border-color)]">
                  ${(() => {
                    let maxTimelineSec = (scenario.duration_minutes || 15) * 60;
                    scriptsDist.forEach(d => {
                      const off = isScriptsMode ? parseOffsetSeconds(d.start_offset || '0s') : 0;
                      const dDur = isScriptsMode
                        ? (d.duration_seconds
                          || (d.duration_str ? parseOffsetSeconds(d.duration_str) : null)
                          || (d.stages && d.stages.length > 0 ? d.stages.reduce((acc, st) => acc + parseSec(st), 0) : null)
                          || ((scenario.duration_minutes || 15) * 60))
                        : ((scenario.duration_minutes || 15) * 60);
                      if (off + dDur > maxTimelineSec) maxTimelineSec = off + dDur;
                    });
                    if (maxTimelineSec <= 0) maxTimelineSec = 900;

                    return scriptsDist.map((dist, idx) => {
                      const palette = SCRIPT_PALETTE[idx % SCRIPT_PALETTE.length];
                      const isHidden = hiddenScriptIds.has(dist.script_id);
                      const isSelected = selectedScriptCurveId === dist.script_id;
                      const offsetSec = isScriptsMode ? parseOffsetSeconds(dist.start_offset || '0s') : 0;
                      
                      let effVus = 0;
                      if (dist.allocation_mode === 'absolute') {
                        effVus = parseInt(dist.target_vus, 10) || 0;
                      } else {
                        const weight = parseFloat(dist.weight_percent) || 0;
                        effVus = Math.round(remainingVusForPercent * (weight / 100));
                      }

                      const durSec = isScriptsMode
                        ? (dist.duration_seconds
                          || (dist.duration_str ? parseOffsetSeconds(dist.duration_str) : null)
                          || (dist.stages && dist.stages.length > 0 ? dist.stages.reduce((acc, st) => acc + parseSec(st), 0) : null)
                          || ((scenario.duration_minutes || 15) * 60))
                        : ((scenario.duration_minutes || 15) * 60);

                      const offPct = Math.min(100, Math.max(0, (offsetSec / maxTimelineSec) * 100));
                      const durPct = Math.min(100 - offPct, Math.max(2, (durSec / maxTimelineSec) * 100));

                    return `
                      <tr 
                        class="multi-curve-table-row cursor-pointer transition-all ${isSelected ? 'tone-info-bg-strong border-l-4 border-l-sky-400 font-semibold shadow-xs' : 'hover:bg-[var(--bg-main)]/60'} ${isHidden ? 'opacity-40 bg-[var(--bg-main)]/30' : ''}"
                        data-script-id="${dist.script_id}"
                        title="Klicken zum Fokussieren dieses Skripts im Graphen &amp; Stufen-Editor"
                      >
                        <td class="py-2 px-3 text-center">
                          <button 
                            type="button" 
                            class="btn-toggle-script-curve-visibility p-1 rounded hover:bg-[var(--bg-card)] transition-colors ${isHidden ? 'text-[var(--text-muted)]' : palette.text}"
                            data-script-id="${dist.script_id}"
                            title="${isHidden ? 'Kurve im Graphen einblenden' : 'Kurve ausblenden'}"
                          >
                            <i data-lucide="${isHidden ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>
                          </button>
                        </td>
                        <td class="py-2 px-3 text-center">
                          <span class="inline-block w-3.5 h-3.5 rounded-full shadow-sm" style="background-color: ${palette.stroke};" title="Farbe im Graphen: ${palette.name}"></span>
                        </td>
                        <td class="py-2 px-3">
                          <span class="font-semibold text-[var(--text-main)] block">${escapeHtml(dist.script_name || 'Skript')}</span>
                          <span class="text-[10px] text-[var(--text-muted)] font-mono">ID: ${dist.script_id.substring(0, 8)}...</span>
                        </td>
                        <td class="py-2 px-3">
                          ${dist.allocation_mode === 'absolute' ? `
                            <div class="inline-flex items-center gap-1.5">
                              <input 
                                type="number" 
                                min="0" 
                                value="${dist.target_vus || 0}" 
                                class="script-all-tab-vus-input text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] focus-tone-accent-bd rounded tone-accent-fg font-mono w-16 text-center font-bold" 
                                data-script-id="${dist.script_id}"
                                title="Feste Ziel-Last (VUs) für dieses Skript"
                              />
                              <span class="text-[10px] tone-accent-fg font-mono font-semibold">VUs</span>
                            </div>
                          ` : `
                            <div class="flex items-center gap-2 w-48">
                              <input 
                                type="range" 
                                min="0" 
                                max="100" 
                                step="1" 
                                value="${dist.weight_percent || 0}" 
                                class="script-all-tab-weight-slider flex-1 tone-info-accent cursor-pointer" 
                                data-script-id="${dist.script_id}"
                                title="Prozentualer Lastanteil (${dist.weight_percent || 0}%)"
                              />
                              <div class="inline-flex items-center gap-1 shrink-0">
                                <input 
                                  type="number" 
                                  min="0" 
                                  max="100" 
                                  step="1" 
                                  value="${dist.weight_percent || 0}" 
                                  class="script-all-tab-weight-input text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] focus-tone-info-bd rounded tone-info-fg font-mono w-14 text-center font-bold" 
                                  data-script-id="${dist.script_id}"
                                  title="Prozentualer Anteil an der Gesamtlast (0-100%)"
                                />
                                <span class="text-[10px] tone-info-fg font-mono font-semibold">%</span>
                              </div>
                            </div>
                          `}
                        </td>
                        <td class="py-2 px-3 text-center">
                          <div class="inline-flex items-center gap-1">
                            <i data-lucide="clock" class="w-3.5 h-3.5 tone-warning-fg"></i>
                            <input 
                              type="text"
                              value="${escapeHtml(isScriptsMode ? (dist.start_offset || '0s') : 'geerbt')}"
                              class="script-offset-input-curve-tab text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] focus-tone-info-bd rounded text-[var(--text-main)] font-mono w-24 text-center font-bold ${isPhasesMode ? 'opacity-60 cursor-not-allowed' : ''}"
                              data-script-id="${dist.script_id}"
                              placeholder="0s, 30s, 2m"
                              title="${isScriptsMode ? 'Start-Versatz (Offset) vor Testbeginn' : 'Im Phasen-Modell ist der Start-Offset nicht separat editierbar.'}"
                              ${isPhasesMode ? 'disabled' : ''}
                            />
                          </div>
                        </td>
                        <td class="py-2 px-3 text-center">
                          <input 
                            type="text" 
                            value="${escapeHtml(isScriptsMode ? (dist.duration_str || formatSecondsToDuration(durSec)) : `geerbt (${scenario.duration_minutes || 15}m)`)}"
                            class="script-duration-input-curve-tab text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] focus-tone-info-bd rounded text-[var(--text-main)] font-mono w-20 text-center font-bold ${isPhasesMode ? 'opacity-60 cursor-not-allowed' : ''}"
                            data-script-id="${dist.script_id}"
                            placeholder="10m, 1h, 2h"
                            title="${isScriptsMode ? 'Ausführungsdauer dieses Skripts anpassen (z.B. 10m, 30m, 2h)' : 'Im Phasen-Modell wird die Dauer vom Lasttest geerbt.'}"
                            ${isPhasesMode ? 'disabled' : ''}
                          />
                        </td>
                        <td class="script-eff-vus-cell py-2 px-3 font-mono font-bold tone-info-fg" data-script-id="${dist.script_id}">
                          ${effVus} ${isTps ? 'TPS' : 'VUs'}
                        </td>
                        <td class="py-2 px-3">
                          <div class="mini-gantt-track w-full bg-[var(--bg-main)] h-5 rounded overflow-hidden relative border border-[var(--border-color)] flex items-center p-0.5 cursor-ew-resize select-none" data-script-id="${dist.script_id}" title="Ziehen zum Einstellen des Start-Offsets (Start: ${formatSecondsToDuration(offsetSec)} • Dauer: ${formatSecondsToDuration(durSec)})">
                            ${offPct > 0 ? `
                              <div style="width: ${offPct.toFixed(1)}%;" class="mini-gantt-offset-spacer h-full border-r border-dashed tone-warning-bd tone-warning-bg flex items-center justify-center text-[9px] tone-warning-fg font-mono overflow-hidden pointer-events-none">
                                +${formatSecondsToDuration(offsetSec)}
                              </div>
                            ` : ''}
                            <div style="width: ${durPct.toFixed(1)}%; background-color: ${palette.stroke};" class="h-full rounded-sm opacity-85 hover:opacity-100 flex items-center justify-center text-[9px] tone-neutral-fg-subtle font-bold font-mono shadow-sm overflow-hidden pointer-events-none">
                              ${formatSecondsToDuration(durSec)}
                            </div>
                          </div>
                        </td>
                        <td class="py-2 px-3 text-right">
                          <button 
                            type="button" 
                            class="btn-goto-script-stages-from-all px-2 py-1 bg-[var(--bg-main)] hover-tone-info-bg-strong tone-info-fg border border-[var(--border-color)] hover-tone-info-bd rounded text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                            data-script-id="${dist.script_id}"
                            title="Stufen-Editor für dieses Skript unten öffnen"
                          >
                            <i data-lucide="layers" class="w-3.5 h-3.5"></i>
                            <span>Stufen</span>
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join('');
                })()}
                </tbody>
              </table>
            </div>
          ` : ''}

          <!-- Stufen-Tabelle & Phasen-Editor (Konsolidiert) -->
          <div id="stages-editor-card" class="bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] overflow-hidden shadow-sm">
            <div class="p-3 bg-[var(--bg-elevated)] border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <span class="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5 mr-2">
                  <i data-lucide="layers" class="w-4 h-4 tone-info-fg"></i>
                  Stufen-Editor:
                </span>
                <div class="flex flex-wrap items-center gap-1 bg-[var(--bg-main)] p-1 rounded-md border border-[var(--border-color)]">
                  <button
                    type="button"
                    class="btn-curve-scope px-2.5 py-1 rounded text-xs font-medium transition-colors ${curveScope === 'all' || isPhasesMode ? 'tone-info-bg-strong tone-info-fg font-bold border tone-info-bd' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}"
                    data-scope="all"
                  >
                    🌐 Global (Gesamtszenario)
                  </button>
                  ${scriptsDist.map(dist => {
                    const isFocused = curveScope === dist.script_id;
                    const hasCustom = dist.stages && dist.stages.length > 0;
                    return `
                      <button 
                        type="button"
                        class="btn-curve-scope px-2.5 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${isFocused && isScriptsMode ? 'tone-info-bg-strong tone-info-fg font-bold border tone-info-bd' : 'text-[var(--text-muted)]'} ${isPhasesMode ? 'opacity-50 cursor-not-allowed' : 'hover:text-[var(--text-main)]'}"
                        data-scope="${dist.script_id}"
                        title="${escapeHtml(dist.script_name || 'Skript')}"
                        ${isPhasesMode ? 'disabled' : ''}
                      >
                        <span>📄 ${escapeHtml(dist.script_name || 'Skript')}</span>
                        ${hasCustom ? '<span class="w-1.5 h-1.5 rounded-full tone-info-bg-strong" title="Individuelle Kurve aktiv"></span>' : ''}
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>

              <div class="flex items-center gap-2 flex-wrap">
                <button type="button" id="btn-reload-stages-preset" class="text-xs text-[var(--text-muted)] hover-tone-info-fg flex items-center gap-1 font-medium transition-colors px-2 py-1 ${isScriptsMode ? 'opacity-50 cursor-not-allowed' : ''}" ${isScriptsMode ? 'disabled title="Im Skript-Modell ist das globale Preset read-only."' : ''}>
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                  <span>Aus Preset</span>
                </button>
                <div class="w-px h-4 bg-[var(--border-color)]"></div>
                <button type="button" id="btn-add-teardown-stage" class="px-2.5 py-1 border tone-danger-bd hover-tone-danger-bg-strong tone-danger-fg rounded text-xs font-semibold flex items-center gap-1 transition-colors ${isScriptsMode && curveScope === 'all' ? 'opacity-50 cursor-not-allowed' : ''}" title="${isScriptsMode && curveScope === 'all' ? 'Im Skript-Modell können globale Summenstufen nicht bearbeitet werden.' : 'Teardown-Phase anfügen (Last sauber auf 0 VUs senken)'}" ${isScriptsMode && curveScope === 'all' ? 'disabled' : ''}>
                  <i data-lucide="arrow-down-right" class="w-3.5 h-3.5 tone-danger-fg"></i>
                  <span>+ Teardown (0 VUs)</span>
                </button>
                <button type="button" id="btn-add-stage" class="px-2.5 py-1 tone-info-solid hover-tone-info-solid text-white rounded text-xs font-semibold flex items-center gap-1 transition-colors ${isScriptsMode && curveScope === 'all' ? 'opacity-50 cursor-not-allowed' : ''}" ${isScriptsMode && curveScope === 'all' ? 'disabled title="Im Skript-Modell fügen Sie Stufen direkt in der gewählten Skriptkurve hinzu."' : ''}>
                  <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                  <span>+ Stufe hinzufügen</span>
                </button>
              </div>
            </div>

            <table class="w-full text-left text-xs">
              <thead class="bg-[var(--bg-main)] text-[var(--text-muted)] border-b border-[var(--border-color)] text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th class="py-2.5 px-3 w-12 text-center">#</th>
                  <th class="py-2.5 px-3 w-40">Phase / Typ</th>
                  <th class="py-2.5 px-3 w-36">${isTps ? 'Ziel-TPS' : 'Ziel-VUs'}</th>
                  <th class="py-2.5 px-3 w-36">Dauer (z.B. 2m, 30s)</th>
                  <th class="py-2.5 px-3">Beschreibung</th>
                  <th class="py-2.5 px-3 w-16 text-right">Aktion</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border-color)]" id="stages-table-body">
                ${activeStages.length === 0 ? `
                  <tr>
                    <td colspan="6" class="py-6 text-center text-xs text-[var(--text-muted)]">
                      ${isScriptsMode && curveScope === 'all'
                        ? 'Im Skript-Modell ist die globale Summenkurve nur eine Anzeige. Wählen Sie oben ein Skript, um dessen Stufen zu bearbeiten.'
                        : 'Keine Stufen definiert. Klicken Sie auf "+ Stufe hinzufügen" oder wenden Sie ein Preset an.'}
                    </td>
                  </tr>
                ` : activeStages.map((st, i) => `
                  <tr class="hover:bg-[var(--bg-main)]/60 transition-colors stage-row" data-stage-index="${i}">
                    <td class="py-2 px-3 text-center font-mono text-[var(--text-muted)] font-bold">${i + 1}</td>
                    <td class="py-2 px-3">
                      <select class="stage-field-type text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] w-full ${isScriptsMode && curveScope === 'all' ? 'opacity-60 cursor-not-allowed' : ''}" ${isScriptsMode && curveScope === 'all' ? 'disabled' : ''}>
                        <option value="ramp-up" ${st.ramp_type === 'ramp-up' ? 'selected' : ''}>📈 Ramp-up</option>
                        <option value="steady-state" ${st.ramp_type === 'steady-state' ? 'selected' : ''}>⚖️ Steady State (Halten)</option>
                        <option value="spike" ${st.ramp_type === 'spike' ? 'selected' : ''}>⚡ Spike Peak</option>
                        <option value="ramp-down" ${st.ramp_type === 'ramp-down' ? 'selected' : ''}>📉 Ramp-down</option>
                      </select>
                    </td>
                    <td class="py-2 px-3">
                      <input 
                        type="number" 
                        min="0" 
                        value="${st.target_vus || 0}" 
                        class="stage-field-target text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-mono font-bold w-full ${isScriptsMode && curveScope === 'all' ? 'opacity-60 cursor-not-allowed' : ''}"
                        ${isScriptsMode && curveScope === 'all' ? 'disabled' : ''}
                      />
                    </td>
                    <td class="py-2 px-3">
                      <input 
                        type="text" 
                        value="${escapeHtml(st.duration_str || `${Math.round((st.duration_seconds || 60) / 60)}m`)}" 
                        class="stage-field-duration text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-mono w-full ${isScriptsMode && curveScope === 'all' ? 'opacity-60 cursor-not-allowed' : ''}"
                        placeholder="z.B. 5m oder 30s"
                        ${isScriptsMode && curveScope === 'all' ? 'disabled' : ''}
                      />
                    </td>
                    <td class="py-2 px-3">
                      <input 
                        type="text" 
                        value="${escapeHtml(st.description || '')}" 
                        class="stage-field-desc text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] w-full ${isScriptsMode && curveScope === 'all' ? 'opacity-60 cursor-not-allowed' : ''}"
                        placeholder="Optionale Phasennotiz"
                        ${isScriptsMode && curveScope === 'all' ? 'disabled' : ''}
                      />
                    </td>
                    <td class="py-2 px-3 text-right">
                      <button type="button" class="btn-remove-stage p-1 hover-tone-danger-fg text-[var(--text-muted)] transition-colors ${isScriptsMode && curveScope === 'all' ? 'opacity-40 cursor-not-allowed' : ''}" data-stage-index="${i}" title="${isScriptsMode && curveScope === 'all' ? 'Im Skript-Modell ist die globale Summenkurve read-only.' : 'Stufe entfernen'}" ${isScriptsMode && curveScope === 'all' ? 'disabled' : ''}>
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      </button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- ============================================================== -->
        <!-- TAB 4: WORKLOAD & SKRIPT-MIX (PUNKT 8 & 9) -->
        <!-- ============================================================== -->
        <div id="tab-content-scripts" class="${activeTab === 'scripts' ? 'block' : 'hidden'} space-y-6">
          <!-- Release Snapshot Header / Selector -->
          <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] shadow-sm">
            <div class="flex items-center gap-3">
              <div class="w-9 h-9 rounded-lg tone-primary-bg border tone-primary-bd flex items-center justify-center tone-primary-fg shrink-0">
                <i data-lucide="tag" class="w-4 h-4"></i>
              </div>
              <div>
                <div class="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                  <span>Freigegebener Release-Stand (SPoT)</span>
                  ${releases && releases.length > 0 ? `
                    <span class="text-[10px] px-2 py-0.5 rounded tone-success-bg-strong tone-success-fg border tone-success-bd font-mono font-semibold">
                      VERIFIZIERT
                    </span>
                  ` : `
                    <span class="text-[10px] px-2 py-0.5 rounded tone-warning-bg-strong tone-warning-fg border tone-warning-bd font-mono font-semibold">
                      KEIN RELEASE
                    </span>
                  `}
                </div>
                <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Für Lasttests werden ausschließlich fertige, über "In DB freigeben" gesicherte Skripte aus PostgreSQL verwendet.
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2.5">
              ${releases && releases.length > 0 ? `
                <div class="flex items-center gap-1.5">
                  <span class="text-[11px] text-[var(--text-muted)] font-medium">Version:</span>
                  <select id="select-controller-release" class="bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)] rounded px-2.5 py-1.5 font-mono focus:outline-none focus-tone-info-bd">
                    ${releases.map(r => `
                      <option value="${r.id}" ${r.id === selectedReleaseId ? 'selected' : ''}>
                        ${escapeHtml(r.version)} (${r.git_commit_hash ? r.git_commit_hash.substring(0, 7) : 'n/a'}) • ${r.scripts_count} Skripte
                      </option>
                    `).join('')}
                  </select>
                </div>
              ` : ''}
              <button id="btn-release-new-version" class="px-3 py-1.5 tone-primary-solid hover-tone-primary-solid text-white rounded text-xs font-semibold shadow-sm flex items-center gap-1.5 transition-colors" title="Neuen Stand in PostgreSQL freigeben">
                <i data-lucide="upload-cloud" class="w-3.5 h-3.5"></i>
                <span>Stand freigeben (Release)</span>
              </button>
            </div>
          </div>

          <div class="p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] shadow-sm space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg tone-info-bg border tone-info-bd flex items-center justify-center tone-info-fg shrink-0">
                  <i data-lucide="git-merge" class="w-4 h-4"></i>
                </div>
                <div>
                  <div class="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                    <span>Lastdefinitions-Modell</span>
                    <span class="text-[10px] px-2 py-0.5 rounded ${isScriptsMode ? 'tone-info-bg-strong tone-info-fg border tone-info-bd' : 'tone-success-bg-strong tone-success-fg border tone-success-bd'} font-mono font-semibold">
                      ${isScriptsMode ? 'SKRIPT-MODELL' : 'PHASEN-MODELL'}
                    </span>
                  </div>
                  <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                    ${isScriptsMode
                      ? 'Advanced-Ansicht aktiv: Graph, Prozent/Fix-VUs, Start-Offset und Dauer werden direkt über die Skripte gesteuert.'
                      : 'Aktuell ist das Phasen-Modell aktiv. Für die fortgeschrittene Skriptsteuerung mit Graph in diesem Tab bitte auf Skript-Modell umschalten.'}
                  </p>
                </div>
              </div>
              <div class="flex items-center gap-2 min-w-[320px]">
                <button
                  type="button"
                  class="btn-set-load-profile-mode flex-1 py-1.5 px-3 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${isPhasesMode ? 'tone-info-bg-strong tone-info-fg tone-info-bd font-bold' : 'bg-[var(--bg-main)] text-[var(--text-muted)] border-[var(--border-color)]'}"
                  data-mode="phases"
                  title="Globales Phasenprofil ist die Wahrheit. Skriptkurven sind daraus abgeleitet."
                >
                  <i data-lucide="layers" class="w-3.5 h-3.5"></i>
                  <span>Phasen-Modell</span>
                </button>
                <button
                  type="button"
                  class="btn-set-load-profile-mode flex-1 py-1.5 px-3 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${isScriptsMode ? 'tone-info-bg-strong tone-info-fg tone-info-bd font-bold' : 'bg-[var(--bg-main)] text-[var(--text-muted)] border-[var(--border-color)]'}"
                  data-mode="scripts"
                  title="Skriptkurven sind die Wahrheit. Die Summenkurve ist nur abgeleitet."
                >
                  <i data-lucide="line-chart" class="w-3.5 h-3.5"></i>
                  <span>Skript-Modell</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Phasen-Dauer: Startup & Teardown (Punkt 8) -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 p-3.5 bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)]">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1 flex items-center gap-1.5">
                <i data-lucide="play-circle" class="w-3.5 h-3.5 tone-success-fg"></i>
                Startup / Warmup-Phase (Dauer)
              </label>
              <input 
                type="text" 
                id="input-startup-duration" 
                value="${escapeHtml(scenario.startup_duration || '2m')}" 
                class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-info-bd text-[var(--text-main)] font-mono"
                placeholder="z.B. 2m oder 60s"
              />
              <span class="text-[10px] text-[var(--text-muted)] mt-0.5 block">Initiale Phase zum Hochfahren von Verbindungen & Caches</span>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1 flex items-center gap-1.5">
                <i data-lucide="stop-circle" class="w-3.5 h-3.5 tone-danger-fg"></i>
                Teardown / Cooldown-Phase (Dauer)
              </label>
              <input 
                type="text" 
                id="input-teardown-duration" 
                value="${escapeHtml(scenario.teardown_duration || '2m')}" 
                class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-info-bd text-[var(--text-main)] font-mono"
                placeholder="z.B. 2m oder 60s"
              />
              <span class="text-[10px] text-[var(--text-muted)] mt-0.5 block">Auslaufende Phase zum geordneten Herunterfahren aller VUs</span>
            </div>
          </div>

          ${isScriptsMode ? `
            <div class="space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] shadow-sm">
                <div class="flex items-center gap-3">
                  <div class="w-9 h-9 rounded-lg tone-info-bg border tone-info-bd flex items-center justify-center tone-info-fg shrink-0">
                    <i data-lucide="line-chart" class="w-4 h-4"></i>
                  </div>
                  <div>
                    <div class="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                      <span>Advanced Workload-Graph für den Skript-Mix</span>
                      <span class="text-[10px] px-2 py-0.5 rounded tone-info-bg-strong tone-info-fg border tone-info-bd font-mono font-semibold">
                        Skript-Modell aktiv
                      </span>
                    </div>
                    <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Hier bearbeiten Sie den Lastverlauf direkt über die Skripte: Prozent oder feste VUs, Start-Offset, Dauer und individuelle Stufen.
                    </p>
                  </div>
                </div>
                <button class="controller-tab-btn px-3 py-1.5 bg-[var(--bg-main)] hover-tone-info-bg-strong tone-info-fg border border-[var(--border-color)] hover-tone-info-bd rounded text-xs font-semibold flex items-center gap-1.5 transition-colors" data-tab="curve">
                  <i data-lucide="layers" class="w-3.5 h-3.5"></i>
                  <span>Stufen-Editor öffnen</span>
                </button>
              </div>

              ${renderSvgMultiScriptLoadCurve({
                scenario,
                scriptsDist,
                cleanScripts,
                isTps,
                hiddenScriptIds,
                selectedScriptId: selectedScriptCurveId,
                curveScope,
                activeStages
              })}
            </div>
          ` : ''}

          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <i data-lucide="git-pull-request" class="w-4 h-4 tone-info-fg"></i>
                Multi-Skript Workload-Mix & Allokation (Mix aus % und Absolut)
              </h3>
              <p class="text-xs text-[var(--text-muted)] mt-0.5">
                Weisen Sie Skripte dem Lasttest zu und definieren Sie deren Anteile entweder prozentual (%) oder als fixe absolute VUs.
              </p>
            </div>
            <div class="flex items-center gap-2">
              <button id="btn-balance-scripts" class="px-3 py-1.5 tone-info-bg-strong tone-info-fg hover-tone-info-bg-strong rounded border tone-info-bd text-xs font-semibold flex items-center gap-1.5 transition-colors">
                <i data-lucide="equal" class="w-3.5 h-3.5"></i>
                <span>Prozente gleichmäßig verteilen (100% Summe)</span>
              </button>
            </div>
          </div>

          <!-- Workload Summen-Banner mit Mix-Berechnung -->
          <div class="p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
            isWeightValid 
              ? 'tone-success-bg tone-success-bd tone-success-fg' 
              : 'tone-warning-bg tone-warning-bd tone-warning-fg'
          }">
            <div class="flex items-center gap-2">
              <i data-lucide="${isWeightValid ? 'check-circle' : 'alert-triangle'}" class="w-4 h-4 shrink-0"></i>
              <span>
                Workload-Mix: 
                <strong class="font-mono font-bold">${totalAbsoluteVus} VUs</strong> absolut + 
                <strong class="font-mono font-bold">${totalPercent.toFixed(1)}%</strong> von verbleibenden 
                <strong class="font-mono font-bold">${remainingVusForPercent} VUs</strong> 
                ${isWeightValid ? '(Perfekt austariert)' : '(Achtung: Prozentuale Anteile müssen 100% der Rest-VUs ergeben)'}
              </span>
            </div>
            <span class="text-[11px] font-mono opacity-80">${scriptsDist.length} Skripte im Mix</span>
          </div>

          <!-- Skripte Tabelle mit Modus-Umschalter (% vs VUs) und Kurven-Sprung -->
          <div class="bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] overflow-hidden shadow-sm">
            <table class="w-full text-left text-xs">
              <thead class="bg-[var(--bg-main)] text-[var(--text-muted)] border-b border-[var(--border-color)] text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th class="py-2.5 px-3 w-12 text-center">Aktiv</th>
                  <th class="py-2.5 px-3">Skript-Name & Pfad</th>
                  <th class="py-2.5 px-3 w-28">Executor</th>
                  <th class="py-2.5 px-3 w-32 text-center">Allokations-Modus</th>
                  <th class="py-2.5 px-3 w-60">Anteil / Absolut</th>
                  <th class="py-2.5 px-3 w-24 font-mono">Effektive VUs</th>
                  <th class="py-2.5 px-3 w-28 text-center">Start-Offset</th>
                  <th class="py-2.5 px-3 w-28 text-center">Dauer</th>
                  <th class="py-2.5 px-3 w-20">Pacing</th>
                  <th class="py-2.5 px-3 w-20 text-center">Kurve</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border-color)]">
                ${cleanScripts.length === 0 ? `
                  <tr>
                    <td colspan="8" class="py-10 text-center text-xs text-[var(--text-muted)]">
                      <div class="max-w-md mx-auto space-y-2">
                        <i data-lucide="shield-alert" class="w-8 h-8 tone-warning-fg mx-auto opacity-70"></i>
                        <p class="font-semibold text-[var(--text-main)] text-sm">
                          Keine lauffähigen Skripte verfügbar
                        </p>
                        <p class="text-xs text-[var(--text-muted)]">
                          HAR-Dateien und Aufnahmen sind keine ausführbaren Lasttests. Erstellen Sie zuerst im Explorer oder HAR Studio ein fertiges Skript (.js, .jmx).
                        </p>
                      </div>
                    </td>
                  </tr>
                ` : cleanScripts.map(sc => {
                  const distItem = scriptsDist.find(d => d.script_id === sc.id);
                  const isChecked = !!distItem;
                  const isJmeter = (sc.name || '').endsWith('.jmx');
                  const mode = distItem ? (distItem.allocation_mode || 'percent') : 'percent';
                  const weight = distItem ? (parseFloat(distItem.weight_percent) || 0) : 0;
                  const absVus = distItem ? (parseInt(distItem.target_vus, 10) || 0) : 0;
                  
                  let scriptEffectiveVus = 0;
                  if (isChecked) {
                    if (mode === 'absolute') {
                      scriptEffectiveVus = absVus;
                    } else {
                      scriptEffectiveVus = Math.round(remainingVusForPercent * (weight / 100));
                    }
                  }

                  const hasCustomCurve = distItem && distItem.stages && distItem.stages.length > 0;

                  return `
                    <tr class="hover:bg-[var(--bg-main)]/60 transition-colors ${isChecked ? 'tone-info-bg' : 'opacity-60'}">
                      <td class="py-2 px-3 text-center">
                        <input 
                          type="checkbox" 
                          class="script-checkbox rounded border-[var(--border-color)] bg-[var(--bg-main)] tone-info-fg focus:ring-0 cursor-pointer" 
                          data-script-id="${sc.id}" 
                          ${isChecked ? 'checked' : ''}
                        />
                      </td>
                      <td class="py-2 px-3">
                        <div class="flex items-center gap-2">
                          <i data-lucide="${isJmeter ? 'coffee' : 'code'}" class="w-4 h-4 ${isJmeter ? 'tone-warning-fg' : 'tone-info-fg'}"></i>
                          <div>
                            <span class="font-semibold text-[var(--text-main)]">${escapeHtml(sc.name)}</span>
                            <span class="text-[10px] text-[var(--text-muted)] block font-mono">${escapeHtml(sc.subfolder || '/')}</span>
                          </div>
                        </div>
                      </td>
                      <td class="py-2 px-3">
                        ${isJmeter ? `
                          <span class="px-2 py-0.5 rounded text-[10px] font-bold tone-warning-bg-strong tone-warning-fg border tone-warning-bd font-mono">
                            JMeter (.jmx)
                          </span>
                        ` : `
                          <span class="px-2 py-0.5 rounded text-[10px] font-bold tone-success-bg-strong tone-success-fg border tone-success-bd font-mono">
                            k6 (JS)
                          </span>
                        `}
                      </td>
                      <td class="py-2 px-3 text-center">
                        <button 
                          class="btn-toggle-alloc-mode px-2 py-1 rounded text-[10px] font-mono font-bold border transition-colors ${
                            mode === 'percent' 
                              ? 'tone-info-bg-strong tone-info-fg tone-info-bd hover-tone-info-bg-strong' 
                              : 'tone-accent-bg-strong tone-accent-fg tone-accent-bd hover-tone-accent-bg-strong'
                          }" 
                          data-script-id="${sc.id}" 
                          title="Klicken zum Umschalten zwischen Prozentual (%) und Absolut (VUs)"
                          ${!isChecked ? 'disabled opacity-40' : ''}
                        >
                          ${mode === 'percent' ? '% Prozentual' : 'VUs Absolut'}
                        </button>
                      </td>
                      <td class="py-2 px-3">
                        ${mode === 'percent' ? `
                          <div class="flex items-center gap-3">
                            <input 
                              type="range" 
                              min="0" 
                              max="100" 
                              step="1" 
                              value="${weight}" 
                              class="script-weight-slider flex-1 tone-info-accent ${!isChecked ? 'pointer-events-none opacity-40' : ''}" 
                              data-script-id="${sc.id}"
                              ${!isChecked ? 'disabled' : ''}
                            />
                            <div class="flex items-center font-mono">
                              <input 
                                type="number" 
                                min="0" 
                                max="100" 
                                step="0.5" 
                                value="${weight}" 
                                class="script-weight-input w-14 text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-right font-bold text-[var(--text-main)] ${!isChecked ? 'opacity-40' : ''}" 
                                data-script-id="${sc.id}"
                                ${!isChecked ? 'disabled' : ''}
                              />
                              <span class="ml-1 text-[var(--text-muted)] font-semibold">%</span>
                            </div>
                          </div>
                        ` : `
                          <div class="flex items-center gap-2">
                            <input 
                              type="number" 
                              min="0" 
                              max="100000" 
                              value="${absVus}" 
                              class="script-absolute-vus-input w-28 text-xs p-1 bg-[var(--bg-main)] border tone-accent-bd rounded text-right font-bold tone-accent-fg font-mono ${!isChecked ? 'opacity-40' : ''}" 
                              data-script-id="${sc.id}"
                              placeholder="z.B. 50"
                              ${!isChecked ? 'disabled' : ''}
                            />
                            <span class="text-[var(--text-muted)] font-semibold font-mono">VUs fix</span>
                          </div>
                        `}
                      </td>
                      <td class="py-2 px-3 font-mono font-bold tone-info-fg">
                        ${isChecked ? `${scriptEffectiveVus} ${isTps ? 'TPS' : 'VUs'}` : '-'}
                      </td>
                      <td class="py-2 px-3 text-center">
                        <input 
                          type="text"
                          value="${escapeHtml(isScriptsMode ? (distItem?.start_offset || '0s') : (isChecked ? 'geerbt' : ''))}"
                          class="script-offset-input text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-mono w-24 text-center ${!isChecked || isPhasesMode ? 'opacity-40' : ''}"
                          data-script-id="${sc.id}"
                          placeholder="z.B. 0s, 30s, 2m"
                          ${!isChecked || isPhasesMode ? 'disabled' : ''}
                          title="${isScriptsMode ? 'Start-Versatz (Offset) vor Testbeginn' : 'Im Phasen-Modell wird der Start aus dem globalen Profil geerbt.'}"
                        />
                      </td>
                      <td class="py-2 px-3 text-center">
                        ${isChecked ? `
                          <input 
                            type="text" 
                            value="${escapeHtml(isScriptsMode ? (distItem?.duration_str || (distItem?.duration_seconds ? formatSecondsToDuration(distItem.duration_seconds) : `${scenario.duration_minutes || 15}m`)) : `geerbt (${scenario.duration_minutes || 15}m)`)}"
                            class="script-duration-input text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] focus-tone-info-bd rounded text-[var(--text-main)] font-mono w-20 text-center font-bold ${isPhasesMode ? 'opacity-40' : ''}"
                            data-script-id="${sc.id}"
                            placeholder="z.B. 10m, 1h, 2h"
                            title="${isScriptsMode ? 'Ausführungsdauer dieses Skripts anpassen' : 'Im Phasen-Modell wird die Dauer vom Lasttest geerbt.'}"
                            ${isPhasesMode ? 'disabled' : ''}
                          />
                        ` : '<span class="text-[var(--text-muted)]">-</span>'}
                      </td>
                      <td class="py-2 px-3">
                        <input 
                          type="text" 
                          value="${escapeHtml(distItem?.pacing_seconds || '1s')}" 
                          class="script-pacing-input text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-mono w-20 text-center" 
                          data-script-id="${sc.id}"
                          placeholder="z.B. 1s"
                          ${!isChecked ? 'disabled' : ''}
                        />
                      </td>
                      <td class="py-2 px-3 text-center">
                        <button 
                          class="btn-goto-script-curve px-2 py-1 rounded text-[11px] font-medium bg-[var(--bg-card)] hover-tone-info-bg-strong tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition-colors flex items-center justify-center gap-1 mx-auto ${!isChecked ? 'opacity-30 pointer-events-none' : ''}"
                          data-script-id="${sc.id}"
                          title="Zur individuellen Lastkurve für dieses Skript wechseln"
                        >
                          <i data-lucide="line-chart" class="w-3.5 h-3.5"></i>
                          <span>${hasCustomCurve ? 'Kurve *' : 'Kurve'}</span>
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- ============================================================== -->
        <!-- TAB 4: CLUSTER & AGENTEN (RESSOURCEN-ALLOKATION) -->
        <!-- ============================================================== -->
        <div id="tab-content-agents" class="${activeTab === 'agents' ? 'block' : 'hidden'} space-y-6">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <i data-lucide="server" class="w-4 h-4 tone-info-fg"></i>
                Cluster-Agenten & Lastverteilung
              </h3>
              <p class="text-xs text-[var(--text-muted)] mt-0.5">
                Kombinierte Lastverteilung über verteilte Lastgeneratoren (Load Agents).
              </p>
            </div>
            <div class="flex items-center gap-2">
              <label class="text-xs font-medium text-[var(--text-muted)]">Allokations-Modus:</label>
              <select id="select-agent-mode" class="text-xs p-1.5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-semibold">
                <option value="auto" ${scenario.agent_allocation_mode === 'auto' ? 'selected' : ''}>Auto-Cluster-Balance (Empfohlen)</option>
                <option value="manual" ${scenario.agent_allocation_mode === 'manual' ? 'selected' : ''}>Manuelle Zuweisung je Node</option>
              </select>
            </div>
          </div>

          <!-- Agenten Tabelle -->
          <div class="bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] overflow-hidden shadow-sm">
            <table class="w-full text-left text-xs">
              <thead class="bg-[var(--bg-main)] text-[var(--text-muted)] border-b border-[var(--border-color)] text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th class="py-2.5 px-3">Agent / Node</th>
                  <th class="py-2.5 px-3">Status</th>
                  <th class="py-2.5 px-3">CPU Kerne</th>
                  <th class="py-2.5 px-3">Freier RAM</th>
                  <th class="py-2.5 px-3">Kapazitäts-Gewichtung</th>
                  <th class="py-2.5 px-3 w-32 font-mono">Zugewiesene VUs</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border-color)]">
                ${agents.length === 0 ? `
                  <tr>
                    <td colspan="6" class="py-6 text-center text-xs text-[var(--text-muted)]">
                      Keine Agenten im Cluster registriert. (Standardmäßig führt die Master-Instanz den Test aus).
                    </td>
                  </tr>
                ` : agents.map(ag => {
                  const isOnline = ag.status === 'online' || ag.status === 'ready';
                  return `
                    <tr class="hover:bg-[var(--bg-main)]/60 transition-colors">
                      <td class="py-2.5 px-3">
                        <div class="flex items-center gap-2">
                          <i data-lucide="server" class="w-4 h-4 tone-info-fg"></i>
                          <div>
                            <span class="font-bold text-[var(--text-main)]">${escapeHtml(ag.name || ag.hostname)}</span>
                            <span class="text-[10px] text-[var(--text-muted)] block font-mono">${escapeHtml(ag.ip_address)}</span>
                          </div>
                        </div>
                      </td>
                      <td class="py-2.5 px-3">
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 w-max ${
                          isOnline ? 'tone-success-bg-strong tone-success-fg border tone-success-bd' : 'tone-danger-bg-strong tone-danger-fg border tone-danger-bd'
                        }">
                          <span class="w-1.5 h-1.5 rounded-full ${isOnline ? 'tone-success-bg-strong animate-pulse' : 'tone-danger-bg-strong'}"></span>
                          ${escapeHtml(ag.status)}
                        </span>
                      </td>
                      <td class="py-2.5 px-3 font-mono text-[var(--text-main)]">
                        ${ag.cpu_cores || 4} Kerne
                      </td>
                      <td class="py-2.5 px-3 font-mono text-[var(--text-main)]">
                        ${Math.round((ag.free_memory_mb || 4096) / 1024 * 10) / 10} GB
                      </td>
                      <td class="py-2.5 px-3">
                        <span class="text-[11px] text-[var(--text-muted)]">
                          Bis zu <strong>10.000 k6 VUs</strong> / <strong>1.000 JMeter</strong>
                        </span>
                      </td>
                      <td class="py-2.5 px-3 font-mono font-bold tone-info-fg">
                        Auto-Balanciert
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- ============================================================== -->
        <!-- TAB 5: SLAS & CIRCUIT BREAKER (SICHERHEITSNETZ) -->
        <!-- ============================================================== -->
        <div id="tab-content-slas" class="${activeTab === 'slas' ? 'block' : 'hidden'} space-y-6">
          <div>
            <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5 mb-1">
              <i data-lucide="shield-check" class="w-4 h-4 tone-success-fg"></i>
              SLA-Klassen (Service Level Agreements)
            </h3>
            <p class="text-xs text-[var(--text-muted)] mb-3">
              Wählen Sie SLAs aus dem Backlog aus. Verstoßen Messwerte im Testlauf gegen diese SLAs, wird dies markiert.
            </p>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              ${slas.length === 0 ? `
                <div class="p-4 bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)] col-span-full">
                  Keine SLA-Klassen vorhanden. Erstellen Sie SLAs im Backlog-Modul.
                </div>
              ` : slas.map(sla => {
                const isChecked = selectedSlas.includes(sla.id);
                return `
                  <label class="p-3 bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] hover-tone-info-bd cursor-pointer flex items-start gap-2.5 transition-colors ${isChecked ? 'ring-1 tone-info-ring tone-info-bg' : ''}">
                    <input 
                      type="checkbox" 
                      class="sla-checkbox mt-0.5 rounded border-[var(--border-color)] bg-[var(--bg-main)] tone-info-fg focus:ring-0 cursor-pointer" 
                      data-sla-id="${sla.id}" 
                      ${isChecked ? 'checked' : ''}
                    />
                    <div class="flex-1 min-w-0">
                      <span class="font-bold text-xs text-[var(--text-main)] block truncate">${escapeHtml(sla.name)}</span>
                      <span class="text-[10px] text-[var(--text-muted)] block mt-0.5">
                        Max P95: <strong>${sla.max_response_time_ms || 2000}ms</strong> • Fehler: <strong>&lt; ${sla.max_error_rate_pct || 1}%</strong>
                      </span>
                    </div>
                  </label>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Circuit Breaker Not-Aus -->
          <div class="bg-[var(--bg-card)] p-4 rounded-lg border tone-danger-bd space-y-4">
            <div class="flex items-center gap-2">
              <i data-lucide="alert-octagon" class="w-4 h-4 tone-danger-fg"></i>
              <h4 class="text-xs font-bold tone-danger-fg uppercase tracking-wider">
                Circuit Breaker (Automatischer Not-Abbruch)
              </h4>
            </div>
            <p class="text-xs text-[var(--text-muted)]">
              Schützt Ihre Zielsysteme vor Überlastungsschäden. Überschreitet der Testlauf diese Schwellwerte, wird er automatisch abgebrochen.
            </p>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Max. Fehlerrate (%)</label>
                <input 
                  type="number" 
                  id="circuit-max-error-rate" 
                  min="1" 
                  max="100" 
                  value="${circuit.max_error_rate_pct || 10}" 
                  class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-danger-bd text-[var(--text-main)] font-mono font-bold"
                />
              </div>

              <div>
                <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Max. P95 Antwortzeit (ms)</label>
                <input 
                  type="number" 
                  id="circuit-max-p95" 
                  min="100" 
                  step="100" 
                  value="${circuit.max_p95_ms || 5000}" 
                  class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-danger-bd text-[var(--text-main)] font-mono font-bold"
                />
              </div>

              <div>
                <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Prüf-Zeitfenster (Sekunden)</label>
                <input 
                  type="number" 
                  id="circuit-window-sec" 
                  min="5" 
                  max="300" 
                  value="${circuit.time_window_seconds || 30}" 
                  class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-danger-bd text-[var(--text-main)] font-mono font-bold"
                />
              </div>
            </div>

            <div class="pt-2">
              <label class="flex items-center gap-2 text-xs text-[var(--text-main)] cursor-pointer">
                <input 
                  type="checkbox" 
                  id="circuit-abort-agent" 
                  class="rounded border-[var(--border-color)] bg-[var(--bg-main)] tone-danger-fg focus:ring-0 cursor-pointer" 
                  ${circuit.abort_on_agent_failure !== false ? 'checked' : ''}
                />
                <span>Test sofort abbrechen, falls ein Cluster-Agent ausfällt oder nicht mehr erreichbar ist</span>
              </label>
            </div>
          </div>
        </div>

        </div>

        <!-- Dynamischer Inspector Splitter (User Rule 4) -->
        ${isInspectorOpen ? `
          <div id="loadtest-inspector-splitter" class="w-1.5 h-full cursor-col-resize hover-tone-info-bg-strong bg-[var(--border-color)] transition-colors shrink-0 z-10" title="Inspector-Breite anpassen"></div>
          <div id="loadtest-inspector-container" class="h-full bg-[var(--bg-main)] border-l border-[var(--border-color)] flex flex-col overflow-hidden shrink-0" style="width: ${inspectorWidth}px; min-width: 260px; max-width: 600px;">
            ${renderLoadtestControllerInspectorTemplate({ scenario, capacityPreview, isLoading: isLoadingCapacity })}
          </div>
        ` : ''}
      </div>
    </div>
  `;
}
