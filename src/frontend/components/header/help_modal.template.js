/**
 * Pure HTML Template für das Hilfe- & Shortcut-Modal.
 */
export function renderHelpModalTemplate() {
  return `
    <div class="panel max-w-md w-full shadow-2xl overflow-hidden text-xs">
      <div class="panel-header flex items-center justify-between">
        <div class="flex items-center space-x-2">
          <i data-lucide="help-circle" class="w-4 h-4 tone-primary-fg"></i>
          <span class="modal-title font-bold tone-neutral-fg-strong">LuP Studio – Hilfe & Shortcuts</span>
        </div>
        <button id="btn-close-help" class="btn btn-icon" title="Schließen">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <div class="panel-body space-y-4 p-4">
        <!-- VERSION & STATUS -->
        <div class="flex items-center justify-between p-2.5 rounded tone-primary-bg border tone-primary-bd tone-neutral-fg-strong">
          <div class="flex items-center space-x-2">
            <img src="./assets/app_icon_32.png" class="w-6 h-6 rounded" alt="LuP Studio">
            <span class="font-bold">LuP Studio</span>
          </div>
          <span class="badge text-[10px] font-mono tone-warning-bg-strong tone-warning-fg tone-warning-bd">v0.1 DEV</span>
        </div>

        <!-- TASTENKOMBINATIONEN -->
        <div>
          <span class="tone-neutral-fg block font-semibold mb-2 uppercase text-[10px] tracking-wider">Tastenkombinationen</span>
          <div class="space-y-1.5 font-mono text-[11px]">
            <div class="flex items-center justify-between p-1.5 rounded tone-neutral-bg-strong border border-[#27272a]">
              <span class="tone-neutral-fg-strong font-sans">1-VU Probelauf starten</span>
              <kbd class="px-1.5 py-0.5 rounded bg-[#27272a] tone-success-fg font-bold text-[10px]">F5</kbd>
            </div>
            <div class="flex items-center justify-between p-1.5 rounded tone-neutral-bg-strong border border-[#27272a]">
              <span class="tone-neutral-fg-strong font-sans">Laufenden Testlauf abbrechen</span>
              <kbd class="px-1.5 py-0.5 rounded bg-[#27272a] tone-danger-fg font-bold text-[10px]">Shift + F5</kbd>
            </div>
            <div class="flex items-center justify-between p-1.5 rounded tone-neutral-bg-strong border border-[#27272a]">
              <span class="tone-neutral-fg-strong font-sans">Skript speichern</span>
              <kbd class="px-1.5 py-0.5 rounded bg-[#27272a] tone-neutral-fg-strong text-[10px]">Cmd / Ctrl + S</kbd>
            </div>
            <div class="flex items-center justify-between p-1.5 rounded tone-neutral-bg-strong border border-[#27272a]">
              <span class="tone-neutral-fg-strong font-sans">Browser DevTools öffnen</span>
              <kbd class="px-1.5 py-0.5 rounded bg-[#27272a] tone-neutral-fg-strong text-[10px]">F12 / Cmd+Opt+I</kbd>
            </div>
          </div>
        </div>

        <!-- SCHNELLSTART INFOS -->
        <div class="text-[11px] tone-neutral-fg space-y-1">
          <span class="tone-neutral-fg block font-semibold uppercase text-[10px] tracking-wider">Schnellstart &amp; Workflows</span>
          <p>• <strong>Recording-to-Flow Wizard (6 Stufen):</strong> Über das <code>+</code> Menü im Projekt-Explorer starten Sie den geführten Dual-HAR &amp; Event-Driven Korrelations-Wizard.</p>
          <p>• <strong>HAR &amp; Flow Studio:</strong> Klicken Sie auf eine HAR- oder Flow-Datei zur visuellen Filterung, Korrelation und k6/JMeter-Generierung.</p>
          <p>• <strong>Chromium Browser:</strong> Unterstützt automatisch Google Chrome, Vivaldi, Brave, Microsoft Edge und Chromium.</p>
        </div>

        <!-- OLLAMA KI HILFE -->
        <div class="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] text-[11px] space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="font-bold text-purple-400 flex items-center gap-1.5">
              <i data-lucide="bot" class="w-3.5 h-3.5"></i>
              <span>Lokale KI (Ollama) Einrichtung &amp; Hilfe</span>
            </span>
            <span class="badge badge-slate text-[9px] font-mono">Port 11434</span>
          </div>
          <p class="text-[var(--text-muted)]">
            Für lokale KI-Autokorrelation im Flow Studio &amp; 1-VU Fehlerdiagnose (100% offline):
          </p>
          <pre class="p-1.5 rounded bg-[var(--bg-darkest)] font-mono text-[10px] text-purple-300 select-all">ollama pull qwen2.5-coder:7b &amp;&amp; ollama serve</pre>
          <p class="text-[10px] text-[var(--text-muted)]">
            Ausführliche Dokumentation &amp; Verbindungstest unter: <strong>Einstellungen (⚙️) → KI &amp; Automation → KI &amp; LLM (Ollama)</strong>.
          </p>
        </div>
      </div>

      <div class="panel-footer flex justify-end p-3">
        <button id="btn-dismiss-help" class="btn btn-secondary">
          Verstanden
        </button>
      </div>
    </div>
  `;
}
