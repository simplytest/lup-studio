/**
 * Output / Terminal Panel (Unten, ausblendbar wie in VS Code)
 */

export class OutputPanel {
  constructor() {
    this.isCollapsed = false;
    this.activeTab = '1vu';
  }

  render(container) {
    container.innerHTML = `
      <div id="bottom-panel-wrap" class="bg-[#111115] border-t border-[#27272a] flex flex-col transition-all duration-200 select-none ${this.isCollapsed ? 'h-8' : 'h-48'}">
        <!-- Panel Header & Tabs -->
        <div class="h-8 px-3 bg-[#16161b] border-b border-[#27272a] flex items-center justify-between text-xs shrink-0">
          <!-- Terminal Tabs -->
          <div class="flex items-center space-x-4">
            <button class="flex items-center space-x-1.5 font-semibold text-slate-200 hover:text-white uppercase tracking-wider text-[11px] border-b-2 border-indigo-500 pb-0.5">
              <i data-lucide="terminal" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>1-VU Sandbox Output</span>
            </button>
            <button class="flex items-center space-x-1.5 font-medium text-slate-500 hover:text-slate-300 uppercase tracking-wider text-[11px]">
              <i data-lucide="git-commit" class="w-3.5 h-3.5"></i>
              <span>Git Protokoll</span>
            </button>
            <button class="flex items-center space-x-1.5 font-medium text-slate-500 hover:text-slate-300 uppercase tracking-wider text-[11px]">
              <i data-lucide="activity" class="w-3.5 h-3.5"></i>
              <span>Cluster Telemetrie</span>
            </button>
          </div>

          <!-- Panel Aktionen (Minimieren, Clear, Schließen) -->
          <div class="flex items-center space-x-2 text-slate-400">
            <button id="btn-clear-terminal" class="p-1 hover:text-slate-200 rounded hover:bg-slate-800" title="Konsole leeren">
              <i data-lucide="trash" class="w-3.5 h-3.5"></i>
            </button>
            <button id="btn-toggle-panel" class="p-1 hover:text-slate-200 rounded hover:bg-slate-800" title="${this.isCollapsed ? 'Panel aufklappen' : 'Panel ausblenden'}">
              <i data-lucide="${this.isCollapsed ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
            </button>
            <button id="btn-close-panel" class="p-1 hover:text-slate-200 rounded hover:bg-slate-800" title="Panel schließen">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <!-- Terminal Output Body -->
        <div id="terminal-body" class="flex-1 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed text-slate-300 space-y-0.5 bg-[#0e0e12] select-text ${this.isCollapsed ? 'hidden' : ''}">
          <div class="text-slate-500">// luprunner 1-VU Sandbox initialisiert...</div>
          <div class="text-indigo-400 font-bold">[SYSTEM] ⚡ Initialisiere isolierten k6 Smoke Runner...</div>
          <div class="text-slate-400">[RUNNER] Ausführung: checkout/payment_step.js (Target: https://httpbin.org)</div>
          <div class="text-emerald-400">✓ Step 01 OK - GET /get?session=test_checkout (Status: 200, 114ms)</div>
          <div class="text-slate-500">  [THINK-TIME] Künstliche Bedenkzeit: 1.200 ms</div>
          <div class="text-emerald-400">✓ Step 02 OK - POST /post [Zahlung autorisiert] (Status: 200, 182ms)</div>
          <div class="text-slate-400">[SUMMARY] Iterationen: 1 | VUs: 1 | Fehler: 0 (0.00%) | Latenz p95: 182ms</div>
          <div class="text-emerald-400 font-bold">[SYSTEM] ✅ 1-VU Sandbox Probelauf erfolgreich abgeschlossen. Skript ist bereit für DB-Release!</div>
        </div>
      </div>
    `;

    // Event Listener für Toggle
    const toggleBtn = container.querySelector('#btn-toggle-panel');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        this.isCollapsed = !this.isCollapsed;
        this.render(container);
      });
    }

    if (window.lucide) window.lucide.createIcons();
  }
}
