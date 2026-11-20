/**
 * record_modal.template.js
 * HTML-Template für das Modal zur Browser-Aufzeichnung & HAR-Import (Grafana k6).
 * Strikte Clean-Code-Trennung: Reine Renderfunktion ohne DOM-Zugriffe oder Business-Logik.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Rendert das Markup des Browser-Aufzeichnungs-Modals.
 * @param {Object} options
 * @param {Array<{id: string, name: string, installed: boolean}>} options.browsers - Verfügbare Browser
 * @param {string} options.defaultBrowserId - Vorausgewählter Browser
 * @param {boolean} options.showGuide - Sichtbarkeit des interaktiven Leitfadens
 * @returns {string} HTML-String
 */
export function renderRecordModalTemplate({ browsers = [], defaultBrowserId = 'chrome', showGuide = true } = {}) {
  return `
      <div class="panel max-w-lg w-full shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-xs select-none">
        <!-- HEADER -->
        <div class="panel-header shrink-0">
          <div class="flex items-center space-x-2">
            <i data-lucide="video" class="w-4 h-4 tone-primary-fg"></i>
            <span class="modal-title font-bold tone-neutral-fg-strong">Browser-Aufzeichnung & HAR-Import (k6)</span>
          </div>
          <button id="btn-close-record" class="btn btn-icon">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- SCROLLABLE BODY -->
        <div class="panel-body space-y-3.5 overflow-y-auto flex-1">
          <div id="record-error-box" class="hidden p-2.5 rounded tone-danger-bg border tone-danger-bd tone-danger-fg text-[11px]"></div>
          <div id="record-success-box" class="hidden p-2.5 rounded tone-success-bg border tone-success-bd tone-success-fg text-[11px] flex items-center space-x-2">
            <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0"></i>
            <span id="record-success-text">Browser gestartet! Führe jetzt deine Aktionen im Browser aus.</span>
          </div>

          <!-- BROWSER AUSWAHL & SKRIPTNAME -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="tone-neutral-fg-strong block mb-1 font-semibold flex items-center justify-between">
                <span>Browser:</span>
                <span class="text-[10px] tone-neutral-fg font-normal">System-Erkennung</span>
              </label>
              <select id="record-browser-select" class="field cursor-pointer">
                ${browsers.map(b => `
                  <option value="${escapeHtml(b.id)}" ${b.id === defaultBrowserId ? 'selected' : ''}>
                    ${escapeHtml(b.name)} ${b.installed ? '🟢 (Installiert)' : '⚪ (Nicht installiert)'}
                  </option>
                `).join('')}
              </select>
            </div>

            <div>
              <label class="tone-neutral-fg-strong block mb-1 font-semibold">Skriptname:</label>
              <input type="text" id="record-script-name" placeholder="scenario_k6.js" value="scenario_k6.js" class="field">
            </div>
          </div>

          <div>
            <label class="tone-neutral-fg-strong block mb-1 font-semibold">Start-URL / Ziel-Anwendung:</label>
            <input type="url" id="record-target-url" placeholder="https://test.k6.io" value="https://test.k6.io" class="field">
          </div>

          <!-- OPTION: STATISCHE ASSETS FILTERN -->
          <div class="panel p-2.5 space-y-1">
            <label class="flex items-center space-x-2 cursor-pointer font-medium">
              <input type="checkbox" id="record-opt-all-assets" class="rounded tone-neutral-bd tone-primary-fg focus:ring-0">
              <span>Statische Assets mitspeichern (Bilder, CSS, Web-Fonts)</span>
            </label>
            <p class="text-[10px] pl-5 opacity-80 tone-neutral-fg">
              Empfehlung für Lasttests: Deaktiviert lassen, um Skripte auf relevante HTTP-APIs & Navigationen zu fokussieren.
            </p>
          </div>

          <!-- INTERAKTIVER LEITFADEN MIT BEIDEN HAR-METHODEN -->
          <div id="guide-container" class="${showGuide ? '' : 'hidden'} panel p-3 space-y-2.5">
            <div class="font-bold text-[11px] flex items-center justify-between">
              <span class="flex items-center space-x-1.5">
                <i data-lucide="compass" class="w-3.5 h-3.5 tone-primary-fg"></i>
                <span>Wo befindet sich die HAR-Aufzeichnung in den Entwicklertools?</span>
              </span>
            </div>

            <ol class="space-y-2 text-[11px] list-decimal list-inside tone-neutral-fg-strong">
              <li>
                <strong>Browser & DevTools öffnen:</strong>
                Klicke auf <em>"1. Browser öffnen"</em> und drücke <kbd class="kbd">Cmd+Option+I</kbd> (bzw. <kbd class="kbd">F12</kbd>).
              </li>
              <li>
                <strong>Interagieren:</strong>
                Im Tab <strong>Netzwerk (Network)</strong> bleiben und die Aktionen (Klicks, Login, Formulare) ausführen.
              </li>
              <li>
                <strong>HAR übernehmen (2 Möglichkeiten):</strong>
                <div class="pl-4 mt-1 space-y-1">
                  <div class="flex items-start space-x-1.5">
                    <span class="tone-success-fg font-bold shrink-0">👉 Methode A (Am schnellsten):</span>
                    <span>Rechtsklick auf einen Aufruf &rarr; <strong>Copy &rarr; Copy all as HAR</strong>. Danach hier einfach auf <em>"Aus Zwischenablage einfügen"</em> klicken oder <kbd class="kbd">Cmd+V</kbd> drücken.</span>
                  </div>
                  <div class="flex items-start space-x-1.5">
                    <span class="tone-primary-fg font-bold shrink-0">📁 Methode B (Datei):</span>
                    <span>Oben in der Menüleiste des Netzwerk-Tabs auf das Download-Symbol <strong>⤓ Export HAR...</strong> klicken, als Datei speichern und unten auswählen.</span>
                  </div>
                </div>
              </li>
            </ol>

            <div class="pt-2 border-t border-[var(--border-color)] flex items-center justify-between">
              <label class="flex items-center space-x-2 text-[10px] opacity-80 cursor-pointer">
                <input type="checkbox" id="chk-hide-guide-future" class="rounded tone-neutral-bd tone-primary-fg focus:ring-0">
                <span>Diesen Leitfaden beim nächsten Mal nicht mehr anzeigen</span>
              </label>
            </div>
          </div>

          <!-- HINWEIS FALLS LEITFADEN AUSGEBLENDET IST -->
          <div id="guide-collapsed-hint" class="${showGuide ? 'hidden' : ''} flex items-center justify-between rounded px-3 py-2 text-[11px] panel">
            <span>💡 Leitfaden ausgeblendet (im Benutzerprofil unten links jederzeit wieder aktivierbar).</span>
            <button id="btn-show-guide-temp" class="tone-primary-fg hover-tone-primary-fg underline font-semibold">Anleitung einblenden</button>
          </div>

          <!-- INLINE-FALLBACK FÜR HAR-JSON (ersetzt window.prompt) -->
          <div id="record-paste-fallback" class="hidden panel p-2.5 space-y-2">
            <label class="tone-neutral-fg-strong block font-semibold">HAR-JSON manuell einfügen:</label>
            <textarea id="record-paste-fallback-text" rows="6" class="field font-mono text-[11px] resize-y" placeholder='{"log":{"entries":[...]}}'></textarea>
            <div class="flex items-center justify-end space-x-2">
              <button id="btn-cancel-paste-fallback" class="btn btn-secondary btn-sm">Abbrechen</button>
              <button id="btn-submit-paste-fallback" class="btn btn-primary btn-sm">Übernehmen</button>
            </div>
          </div>

          <!-- HIDDEN FILE INPUT FÜR HAR IMPORT -->
          <input type="file" id="input-record-har-file" accept=".har" class="hidden">
        </div>

        <!-- FOOTER / AKTIONEN -->
        <div class="panel-footer shrink-0 flex items-center justify-between">
          <button id="btn-cancel-record" class="btn btn-secondary">
            Abbrechen
          </button>

          <div class="flex items-center space-x-2">
            <!-- 1. BROWSER ÖFFNEN -->
            <button id="btn-launch-browser" class="btn btn-secondary" title="Browser mit Ziel-URL öffnen">
              <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
              <span>1. Browser öffnen</span>
            </button>

            <!-- 2. AUS ZWISCHENABLAGE EINFÜGEN (COPY ALL AS HAR) -->
            <button id="btn-paste-har" class="btn btn-secondary" title="HAR direkt aus Zwischenablage einfügen (Copy all as HAR)">
              <i data-lucide="clipboard" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span>Aus Zwischenablage</span>
            </button>

            <!-- 3. HAR DATEI AUSWÄHLEN & K6 ERZEUGEN -->
            <button id="btn-select-har" class="btn btn-primary">
              <i data-lucide="file-up" class="w-3.5 h-3.5"></i>
              <span id="btn-select-har-text">2. HAR-Datei laden</span>
            </button>
          </div>
        </div>
      </div>
    `;
}
