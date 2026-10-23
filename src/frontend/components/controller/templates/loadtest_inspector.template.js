/** Reine Template-Funktion: Lasttest-Controller Inspector (Kapazität & TDM). */
import { escapeHtml } from '../../../utils/html.js';

/**
 * 3. INSPECTOR (Rechts): Kapazitätsrechner & Testdaten-Budget (TDM)
 */
export function renderLoadtestControllerInspectorTemplate({
  scenario = null,
  capacityPreview = null,
  isLoading = false
}) {
  if (!scenario) {
    return `
      <div class="h-full flex items-center justify-center p-6 text-center text-xs text-[var(--text-muted)] select-none">
        Kein Szenario aktiv
      </div>
    `;
  }

  const prev = capacityPreview || {
    total_vus: scenario.target_vus || 100,
    estimated_ram_mb: 512,
    estimated_cpu_cores: 0.5,
    jmeter_scripts_count: 0,
    k6_scripts_count: 0,
    available_agents_count: 1,
    allocation_plan: [],
    data_pools_budget: [],
    warnings: []
  };

  const ramGb = Math.round((prev.estimated_ram_mb / 1024) * 10) / 10;

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] select-none overflow-hidden">
      <!-- 1. Header (Dunkler, neutral User Rule 4 via main.css) -->
      <div id="loadtest-inspector-header" class="h-10 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2">
          <i data-lucide="cpu" class="w-4 h-4 tone-primary-fg"></i>
          <span class="text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">Kapazitäts-Rechner</span>
        </div>
        <div class="flex items-center gap-1">
          <button id="btn-recalculate-capacity" class="p-1 hover:bg-[var(--bg-card)] rounded text-[var(--text-muted)] hover-tone-info-fg transition-colors" title="Neu berechnen">
            <i data-lucide="${isLoading ? 'loader-2' : 'refresh-cw'}" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}"></i>
          </button>
          <button id="btn-close-inspector" class="p-1 hover:bg-[var(--bg-card)] rounded text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors" title="Inspector schließen">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- 2. Inhalt -->
      <div id="loadtest-inspector-scroll-container" class="flex-1 overflow-y-auto p-3 space-y-4 text-xs">

        <!-- Engine Ressourcenschätzung -->
        <div class="bg-[var(--bg-card)] p-3 rounded-lg border border-[var(--border-color)] space-y-3">
          <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Ressourcen-Bedarf (Geschätzt)
          </span>

          <div class="grid grid-cols-2 gap-2">
            <div class="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
              <span class="text-[10px] text-[var(--text-muted)] block">Benötigter RAM</span>
              <span class="text-base font-bold tone-info-fg font-mono">
                ${ramGb >= 1 ? `${ramGb} GB` : `${prev.estimated_ram_mb} MB`}
              </span>
            </div>
            <div class="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
              <span class="text-[10px] text-[var(--text-muted)] block">Benötigte CPU</span>
              <span class="text-base font-bold tone-success-fg font-mono">
                ${prev.estimated_cpu_cores} Kerne
              </span>
            </div>
          </div>

          <!-- Aufschlüsselung nach Executoren -->
          <div class="space-y-1.5 pt-1 text-[11px]">
            <div class="flex items-center justify-between text-[var(--text-muted)]">
              <span class="flex items-center gap-1.5">
                <i data-lucide="zap" class="w-3 h-3 tone-success-fg"></i>
                k6 Executoren (~3 MB/VU)
              </span>
              <span class="font-mono font-bold text-[var(--text-main)]">${prev.k6_scripts_count}</span>
            </div>
            <div class="flex items-center justify-between text-[var(--text-muted)]">
              <span class="flex items-center gap-1.5">
                <i data-lucide="coffee" class="w-3 h-3 tone-warning-fg"></i>
                JMeter JVM (~25 MB/Thread)
              </span>
              <span class="font-mono font-bold text-[var(--text-main)]">${prev.jmeter_scripts_count}</span>
            </div>
          </div>
        </div>

        <!-- Warnungen & Hinweise -->
        ${prev.warnings && prev.warnings.length > 0 ? `
          <div class="p-3 rounded-lg tone-warning-bg border tone-warning-bd tone-warning-fg space-y-1.5">
            <div class="flex items-center gap-1.5 font-bold text-xs">
              <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0"></i>
              <span>Kapazitäts-Warnung</span>
            </div>
            <ul class="list-disc list-inside text-[11px] space-y-1 leading-relaxed">
              ${prev.warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}
            </ul>
          </div>
        ` : `
          <div class="p-2.5 rounded-lg tone-success-bg border tone-success-bd tone-success-fg text-[11px] flex items-center gap-2">
            <i data-lucide="check-circle" class="w-4 h-4 shrink-0"></i>
            <span>Cluster verfügt über ausreichende Ressourcen für diesen Testlauf.</span>
          </div>
        `}

        <!-- Testdaten-Budget (TDM Check) -->
        <div class="bg-[var(--bg-card)] p-3 rounded-lg border border-[var(--border-color)] space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <i data-lucide="database" class="w-3.5 h-3.5 tone-success-fg"></i>
              Testdaten-Budget (Redis)
            </span>
            <span class="text-[10px] tone-success-fg font-mono tone-success-bg px-1.5 py-0.2 rounded border tone-success-bd">
              Auto-Seed :6380
            </span>
          </div>
          <p class="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Vor dem Teststart wird die isolierte Produktiv-DB (<code class="tone-info-fg font-mono">:6380</code>) automatisch mit den für diesen Lasttest erforderlichen Datensätzen bestückt.
          </p>

          ${prev.data_pools_budget && prev.data_pools_budget.length > 0 ? `
            <div class="space-y-1.5 pt-1">
              ${prev.data_pools_budget.map(dp => `
                <div class="p-2 bg-[var(--bg-main)] rounded border border-[var(--border-color)] flex items-center justify-between text-[11px]">
                  <span class="font-semibold text-[var(--text-main)] truncate max-w-[130px]" title="${escapeHtml(dp.pool_name)}">
                    ${escapeHtml(dp.pool_name)}
                  </span>
                  <div class="text-right font-mono">
                    <span class="${dp.is_sufficient !== false ? 'tone-success-fg' : 'tone-warning-fg font-bold'}">
                      ${dp.available_rows || 0} / ${dp.estimated_consumption || 0}
                    </span>
                    <span class="text-[9px] text-[var(--text-muted)] block">Verfügbar / Bedarf</span>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="text-[11px] text-[var(--text-muted)] italic py-1">
              Keine datenpoolgebundenen Parameter in den Skripten erkannt.
            </div>
          `}
        </div>

        <!-- LoadRunner Controller Parallele Box -->
        <div class="p-2.5 rounded bg-[var(--bg-card)]/50 border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] space-y-1">
          <span class="font-bold text-[var(--text-main)] block">LoadRunner Controller Logik:</span>
          <p>
            VUs, Pacing und Transaktionsraten werden exakt nach dem LoadRunner Workload-Modell gesteuert.
          </p>
        </div>

      </div>
    </div>
  `;
}
