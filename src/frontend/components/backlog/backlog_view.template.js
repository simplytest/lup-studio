/**
 * backlog_view.template.js
 * Reines HTML-Template für die Backlog & Anforderungen View.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 */

import { renderSlaTabTemplate } from './sla_tab.template.js';

export function renderBacklogViewTemplate({
  projectName = '',
  activeTab = 'sla', // 'sla' | 'backlog'
  slaClasses = [],
  isLoadingSlas = false,
  slaError = ''
}) {
  const safeProjectName = escapeHtml(projectName || 'Projekt');

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      
      <!-- TOP HEADER -->
      <div class="h-12 px-6 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3 min-w-0">
          <div class="p-1.5 rounded-lg bg-orange-500/10 text-orange-500">
            <i data-lucide="check-square" class="w-4 h-4"></i>
          </div>
          <div class="flex items-center space-x-2 min-w-0">
            <span class="text-sm font-bold text-[var(--text-main)] truncate">Backlog & Anforderungen</span>
            <span class="text-[11px] text-[var(--text-muted)] font-mono truncate">(${safeProjectName})</span>
          </div>
        </div>

        <!-- TABS SWITCHER -->
        <div class="flex items-center bg-[var(--bg-subtle)] p-1 rounded-lg border border-[var(--border-color)]">
          <button class="px-3 py-1 rounded text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${activeTab === 'sla' ? 'bg-orange-500 text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" 
                  data-backlog-tab="sla">
            <i data-lucide="shield" class="w-3.5 h-3.5"></i>
            <span>SLA-Klassen & Schwellwerte</span>
          </button>
          <button class="px-3 py-1 rounded text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${activeTab === 'backlog' ? 'bg-orange-500 text-white shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" 
                  data-backlog-tab="backlog">
            <i data-lucide="list-checks" class="w-3.5 h-3.5"></i>
            <span>Lasttest-Ziele / NFRs</span>
          </button>
        </div>
      </div>

      <!-- MAIN CONTENT AREA -->
      <div class="flex-1 overflow-y-auto p-6 max-w-6xl w-full mx-auto">
        ${activeTab === 'sla' ? renderSlaTabTemplate({
          slaClasses,
          isLoading: isLoadingSlas,
          errorMessage: slaError
        }) : renderRequirementsTabTemplate()}
      </div>

    </div>
  `;
}

function renderRequirementsTabTemplate() {
  return `
    <div class="space-y-6">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-sm font-bold text-[var(--text-main)]">Lasttest-Ziele & Nichtfunktionale Anforderungen (NFRs)</h3>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Definieren Sie hier Ihre fachlichen Lastziele (z. B. Gleichzeitige Benutzer, Durchsatz in Req/s) zur Abstimmung mit Product Ownern.
          </p>
        </div>
      </div>

      <div class="grid grid-cols-3 gap-4">
        <div class="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2">
          <div class="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">Ziel 1: Spitzenlast</div>
          <div class="text-xl font-bold text-[var(--text-main)] font-mono">5.000 VUs</div>
          <p class="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Stresstest für den Black Friday / Peak Events mit 5.000 parallelen virtuellen Benutzern.
          </p>
        </div>

        <div class="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2">
          <div class="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">Ziel 2: Durchsatz</div>
          <div class="text-xl font-bold text-emerald-400 font-mono">1.200 Req/s</div>
          <p class="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Minimaler Durchsatz für den Checkout-Cluster ohne HTTP 5xx Fehler oder Ratenbegrenzung.
          </p>
        </div>

        <div class="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-2">
          <div class="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">Ziel 3: Stabilität</div>
          <div class="text-xl font-bold text-indigo-400 font-mono">2h Dauerlast</div>
          <p class="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Soak-Test über 2 Stunden zur Erkennung von Memory-Leaks oder Datenbank-Verbindungsengpässen.
          </p>
        </div>
      </div>
    </div>
  `;
}

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
