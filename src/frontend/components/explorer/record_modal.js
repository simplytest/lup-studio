/**
 * Modal für Browser-Aufzeichnung & HAR-Import (Grafana k6)
 * Unterstützt Browser-Auswahl (Chrome, Safari, Firefox, Edge),
 * schnellen nativen Browser-Start, Direkt-Einfügen aus der Zwischenablage,
 * und anpassbaren Leitfaden mit persistenten Benutzereinstellungen.
 */

import { themeService } from '../../services/theme_service.js';

export class RecordModal {
  constructor(onCreated) {
    this.onCreated = onCreated;
    this.browsers = [];
  }

  async open(projectId, folderId = null) {
    this.close();
    this.projectId = projectId;
    this.folderId = folderId;

    // Verfügbare Browser vom Backend abfragen
    try {
      const res = await fetch('/api/v1/recording/browsers');
      if (res.ok) {
        this.browsers = await res.json();
      }
    } catch (e) {
      this.browsers = [
        { id: 'chrome', name: 'Google Chrome', installed: true, supports_devtools_auto_open: true },
        { id: 'safari', name: 'Apple Safari', installed: true, supports_devtools_auto_open: false }
      ];
    }

    const showGuide = themeService.getSetting('show_har_guide', true);
    const installedBrowsers = this.browsers.filter(b => b.installed);
    const defaultBrowserId = installedBrowsers.length > 0 ? installedBrowsers[0].id : 'chrome';

    const modal = document.createElement('div');
    modal.id = 'modal-record-url';
    modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    modal.innerHTML = `
      <div class="bg-[#18181b] border border-[#27272a] rounded-xl max-w-lg w-full shadow-2xl overflow-hidden text-xs select-none flex flex-col max-h-[92vh]">
        <!-- HEADER -->
        <div class="modal-header p-3.5 border-b border-[#27272a] flex items-center justify-between bg-[#141418] shrink-0">
          <div class="flex items-center space-x-2">
            <i data-lucide="video" class="w-4 h-4 text-indigo-400"></i>
            <span class="modal-title font-bold text-slate-200">Browser-Aufzeichnung & HAR-Import (k6)</span>
          </div>
          <button id="btn-close-record" class="text-slate-400 hover:text-white modal-close-btn p-1 rounded hover:bg-slate-800 transition">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- SCROLLABLE BODY -->
        <div class="p-4 space-y-3.5 overflow-y-auto flex-1">
          <div id="record-error-box" class="hidden p-2.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px]"></div>
          <div id="record-success-box" class="hidden p-2.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] flex items-center space-x-2">
            <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0"></i>
            <span id="record-success-text">Browser gestartet! Führe jetzt deine Aktionen im Browser aus.</span>
          </div>

          <!-- BROWSER AUSWAHL & SKRIPTNAME -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-slate-300 block mb-1 font-semibold flex items-center justify-between">
                <span>Browser:</span>
                <span class="text-[10px] text-slate-500 font-normal">System-Erkennung</span>
              </label>
              <select id="record-browser-select" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer">
                ${this.browsers.map(b => `
                  <option value="${b.id}" ${b.id === defaultBrowserId ? 'selected' : ''}>
                    ${b.name} ${b.installed ? '🟢 (Installiert)' : '⚪ (Nicht installiert)'}
                  </option>
                `).join('')}
              </select>
            </div>

            <div>
              <label class="text-slate-300 block mb-1 font-semibold">Skriptname:</label>
              <input type="text" id="record-script-name" placeholder="scenario_k6.js" value="scenario_k6.js" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
            </div>
          </div>

          <div>
            <label class="text-slate-300 block mb-1 font-semibold">Start-URL / Ziel-Anwendung:</label>
            <input type="url" id="record-target-url" placeholder="https://test.k6.io" value="https://test.k6.io" class="w-full bg-[#1e1e26] border border-[#27272a] rounded px-3 py-1.5 text-slate-100 focus:outline-none focus:border-indigo-500">
          </div>

          <!-- OPTION: STATISCHE ASSETS FILTERN -->
          <div class="record-panel-box rounded-lg p-2.5 space-y-1">
            <label class="flex items-center space-x-2 cursor-pointer font-medium">
              <input type="checkbox" id="record-opt-all-assets" class="rounded border-slate-700 text-indigo-600 focus:ring-0">
              <span>Statische Assets mitspeichern (Bilder, CSS, Web-Fonts)</span>
            </label>
            <p class="text-[10px] pl-5 opacity-80">
              Empfehlung für Lasttests: Deaktiviert lassen, um Skripte auf relevante HTTP-APIs & Navigationen zu fokussieren.
            </p>
          </div>

          <!-- INTERAKTIVER LEITFADEN MIT BEIDEN HAR-METHODEN -->
          <div id="guide-container" class="${showGuide ? '' : 'hidden'} record-guide-card rounded-lg p-3 space-y-2.5">
            <div class="record-guide-title font-bold text-[11px] flex items-center justify-between">
              <span class="flex items-center space-x-1.5">
                <i data-lucide="compass" class="w-3.5 h-3.5"></i>
                <span>Wo befindet sich die HAR-Aufzeichnung in den Entwicklertools?</span>
              </span>
            </div>

            <ol class="space-y-2 text-[11px] list-decimal list-inside">
              <li>
                <strong class="record-guide-step-title">Browser & DevTools öffnen:</strong>
                Klicke auf <em>"1. Browser öffnen"</em> und drücke <kbd class="px-1 py-0.5 rounded bg-black/20 font-mono text-[10px]">Cmd+Option+I</kbd> (bzw. <kbd class="px-1 py-0.5 rounded bg-black/20 font-mono text-[10px]">F12</kbd>).
              </li>
              <li>
                <strong class="record-guide-step-title">Interagieren:</strong>
                Im Tab <strong>Netzwerk (Network)</strong> bleiben und die Aktionen (Klicks, Login, Formulare) ausführen.
              </li>
              <li>
                <strong class="record-guide-step-title">HAR übernehmen (2 Möglichkeiten):</strong>
                <div class="pl-4 mt-1 space-y-1">
                  <div class="flex items-start space-x-1.5">
                    <span class="text-emerald-400 font-bold shrink-0">👉 Methode A (Am schnellsten):</span>
                    <span>Rechtsklick auf einen Aufruf &rarr; <strong>Copy &rarr; Copy all as HAR</strong>. Danach hier einfach auf <em>"Aus Zwischenablage einfügen"</em> klicken oder <kbd class="px-1 py-0.5 rounded bg-black/20 font-mono text-[10px]">Cmd+V</kbd> drücken.</span>
                  </div>
                  <div class="flex items-start space-x-1.5">
                    <span class="text-indigo-400 font-bold shrink-0">📁 Methode B (Datei):</span>
                    <span>Oben in der Menüleiste des Netzwerk-Tabs auf das Download-Symbol <strong>⤓ Export HAR...</strong> klicken, als Datei speichern und unten auswählen.</span>
                  </div>
                </div>
              </li>
            </ol>

            <div class="pt-2 border-t border-indigo-500/20 flex items-center justify-between">
              <label class="flex items-center space-x-2 text-[10px] opacity-80 cursor-pointer">
                <input type="checkbox" id="chk-hide-guide-future" class="rounded border-slate-700 text-indigo-600 focus:ring-0">
                <span>Diesen Leitfaden beim nächsten Mal nicht mehr anzeigen</span>
              </label>
            </div>
          </div>

          <!-- HINWEIS FALLS LEITFADEN AUSGEBLENDET IST -->
          <div id="guide-collapsed-hint" class="${showGuide ? 'hidden' : ''} flex items-center justify-between rounded px-3 py-2 text-[11px] border">
            <span>💡 Leitfaden ausgeblendet (im Benutzerprofil unten links jederzeit wieder aktivierbar).</span>
            <button id="btn-show-guide-temp" class="text-indigo-500 hover:text-indigo-400 underline font-semibold">Anleitung einblenden</button>
          </div>

          <!-- HIDDEN FILE INPUT FÜR HAR IMPORT -->
          <input type="file" id="input-record-har-file" accept=".har" class="hidden">
        </div>

        <!-- FOOTER / AKTIONEN -->
        <div class="modal-footer p-3 bg-[#141418] border-t border-[#27272a] flex items-center justify-between shrink-0">
          <button id="btn-cancel-record" class="px-3 py-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition">
            Abbrechen
          </button>

          <div class="flex items-center space-x-2">
            <!-- 1. BROWSER ÖFFNEN -->
            <button id="btn-launch-browser" class="record-btn-outline px-3 py-1.5 font-medium rounded transition flex items-center space-x-1.5 cursor-pointer" title="Browser mit Ziel-URL öffnen">
              <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
              <span>1. Browser öffnen</span>
            </button>

            <!-- 2. AUS ZWISCHENABLAGE EINFÜGEN (COPY ALL AS HAR) -->
            <button id="btn-paste-har" class="record-btn-outline px-3 py-1.5 font-medium rounded transition flex items-center space-x-1.5 cursor-pointer" title="HAR direkt aus Zwischenablage einfügen (Copy all as HAR)">
              <i data-lucide="clipboard" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Aus Zwischenablage</span>
            </button>

            <!-- 3. HAR DATEI AUSWÄHLEN & K6 ERZEUGEN -->
            <button id="btn-select-har" class="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded shadow transition flex items-center space-x-1.5 cursor-pointer">
              <i data-lucide="file-up" class="w-3.5 h-3.5"></i>
              <span id="btn-select-har-text">2. HAR-Datei laden</span>
            </button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    if (window.lucide) window.lucide.createIcons();

    // Elements
    const btnClose = modal.querySelector('#btn-close-record');
    const btnCancel = modal.querySelector('#btn-cancel-record');
    const btnLaunch = modal.querySelector('#btn-launch-browser');
    const btnPasteHar = modal.querySelector('#btn-paste-har');
    const btnSelectHar = modal.querySelector('#btn-select-har');
    const inputHar = modal.querySelector('#input-record-har-file');
    const errBox = modal.querySelector('#record-error-box');
    const successBox = modal.querySelector('#record-success-box');
    const successText = modal.querySelector('#record-success-text');
    const guideContainer = modal.querySelector('#guide-container');
    const guideHint = modal.querySelector('#guide-collapsed-hint');
    const btnShowGuide = modal.querySelector('#btn-show-guide-temp');
    const chkHideFuture = modal.querySelector('#chk-hide-guide-future');

    const handleClose = async () => {
      if (chkHideFuture && chkHideFuture.checked) {
        await themeService.updateSetting('show_har_guide', false);
      }
      this.close();
    };

    btnClose.onclick = handleClose;
    btnCancel.onclick = handleClose;

    if (btnShowGuide) {
      btnShowGuide.onclick = () => {
        guideContainer.classList.remove('hidden');
        guideHint.classList.add('hidden');
      };
    }

    // 1. BROWSER STARTEN (Nativ, extrem schnell und flüssig)
    btnLaunch.onclick = async () => {
      errBox.classList.add('hidden');
      const browserId = modal.querySelector('#record-browser-select').value;
      const targetUrl = modal.querySelector('#record-target-url').value.trim() || 'https://test.k6.io';

      const token = localStorage.getItem('luprunner_token');
      try {
        btnLaunch.disabled = true;
        btnLaunch.classList.add('opacity-70');
        const res = await fetch('/api/v1/recording/launch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            browser_id: browserId,
            url: targetUrl
          })
        });

        if (res.ok) {
          const data = await res.json();
          successText.textContent = data.message || 'Browser geöffnet! Führe Interaktionen durch und exportiere die HAR.';
          successBox.classList.remove('hidden');
        } else {
          const err = await res.json().catch(() => ({}));
          errBox.textContent = err.detail || 'Browser konnte nicht gestartet werden. Bitte manuell öffnen.';
          errBox.classList.remove('hidden');
        }
      } catch (e) {
        errBox.textContent = 'Verbindungsfehler beim Starten des Browsers.';
        errBox.classList.remove('hidden');
      } finally {
        btnLaunch.disabled = false;
        btnLaunch.classList.remove('opacity-70');
      }
    };

    // Shared Converter Handler
    const processHarContent = async (rawHar) => {
      let scriptName = modal.querySelector('#record-script-name').value.trim() || 'scenario_k6.js';
      if (!scriptName.endsWith('.js')) scriptName += '.js';
      const keepAllAssets = modal.querySelector('#record-opt-all-assets').checked;

      if (chkHideFuture && chkHideFuture.checked) {
        await themeService.updateSetting('show_har_guide', false);
      }

      const submitText = modal.querySelector('#btn-select-har-text');
      btnSelectHar.disabled = true;
      btnSelectHar.classList.add('opacity-70');
      submitText.textContent = 'Konvertiere nach k6...';

      const token = localStorage.getItem('luprunner_token');
      try {
        const res = await fetch(`/api/v1/projects/${this.projectId}/scripts/import-har`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            name: scriptName,
            har_content: rawHar,
            filter_assets: !keepAllAssets,
            folder_id: this.folderId
          })
        });

        if (res.ok) {
          const created = await res.json();
          this.close();
          if (this.onCreated) this.onCreated(created);
        } else {
          const err = await res.json().catch(() => ({}));
          errBox.textContent = err.detail || 'HAR-Konvertierung fehlgeschlagen. Bitte gültige HAR-Daten prüfen.';
          errBox.classList.remove('hidden');
          btnSelectHar.disabled = false;
          btnSelectHar.classList.remove('opacity-70');
          submitText.textContent = '2. HAR-Datei laden';
        }
      } catch (err) {
        errBox.textContent = 'Verbindungsfehler beim HAR-Import.';
        errBox.classList.remove('hidden');
        btnSelectHar.disabled = false;
        btnSelectHar.classList.remove('opacity-70');
        submitText.textContent = '2. HAR-Datei laden';
      }
    };

    // 2. AUS ZWISCHENABLAGE EINFÜGEN (Paste HAR)
    btnPasteHar.onclick = async () => {
      errBox.classList.add('hidden');
      try {
        const clipboardText = await navigator.clipboard.readText();
        if (!clipboardText || (!clipboardText.includes('"log"') && !clipboardText.includes('"entries"'))) {
          errBox.textContent = 'Die Zwischenablage enthält kein valides HAR-JSON. Bitte in den DevTools "Copy > Copy all as HAR" auswählen.';
          errBox.classList.remove('hidden');
          return;
        }
        await processHarContent(clipboardText);
      } catch (e) {
        // Fallback: Aufforderung zur Texteingabe
        const pasted = prompt('HAR-JSON aus der Zwischenablage hier einfügen:');
        if (pasted && (pasted.includes('"log"') || pasted.includes('"entries"'))) {
          await processHarContent(pasted);
        } else if (pasted) {
          errBox.textContent = 'Eingefügter Text ist kein gültiges HAR-Format.';
          errBox.classList.remove('hidden');
        }
      }
    };

    // Globaler Paste Event Handler im Modal (Cmd+V / Ctrl+V)
    modal.addEventListener('paste', async (e) => {
      // Wenn der Fokus nicht auf einem normalen Eingabefeld liegt
      if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
        return;
      }
      const text = e.clipboardData?.getData('text');
      if (text && (text.includes('"log"') || text.includes('"entries"'))) {
        e.preventDefault();
        await processHarContent(text);
      }
    });

    // 3. HAR DATEI AUSWÄHLEN (File Input)
    btnSelectHar.onclick = () => {
      inputHar.click();
    };

    inputHar.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = async () => {
        await processHarContent(reader.result);
      };
      reader.readAsText(file);
    };
  }

  close() {
    const existing = document.getElementById('modal-record-url');
    if (existing) existing.remove();
  }
}
