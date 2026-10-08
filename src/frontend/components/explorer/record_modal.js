/**
 * Modal für Browser-Aufzeichnung & HAR-Import (Grafana k6)
 * Unterstützt Browser-Auswahl (Chrome, Safari, Firefox, Edge),
 * automatischen DevTools-Start, interaktive Leitfaden-Steuerung
 * und persistente Benutzereinstellungen zur Anzeige des Leitfadens.
 */

import { themeService } from '../../services/theme_service.js';

export class RecordModal {
  constructor(onCreated) {
    this.onCreated = onCreated;
    this.browsers = [];
  }

  async open(projectId) {
    this.close();
    this.projectId = projectId;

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
      <div class="bg-[#18181b] border border-[#27272a] rounded-xl max-w-lg w-full shadow-2xl overflow-hidden text-xs select-none flex flex-col max-h-[90vh]">
        <!-- HEADER -->
        <div class="modal-header p-3.5 border-b border-[#27272a] flex items-center justify-between bg-[#141418] shrink-0">
          <div class="flex items-center space-x-2">
            <i data-lucide="video" class="w-4 h-4 text-indigo-400"></i>
            <span class="modal-title font-bold text-slate-200">Browser-Aufzeichnung & HAR-Import (k6)</span>
          </div>
          <button id="btn-close-record" class="text-slate-400 hover:text-white modal-close-btn">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- SCROLLABLE BODY -->
        <div class="p-4 space-y-3.5 overflow-y-auto flex-1">
          <div id="record-error-box" class="hidden p-2 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px]"></div>
          <div id="record-success-box" class="hidden p-2.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] flex items-center space-x-2">
            <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0"></i>
            <span id="record-success-text">Browser gestartet! Führe jetzt deine Aktionen im Browser aus.</span>
          </div>

          <!-- BROWSER AUSWAHL & ZIEL-URL -->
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

          <!-- OPTION: ALLES SPEICHERN VS ASSETS FILTERN -->
          <div class="bg-[#141418] border border-[#27272a] rounded-lg p-2.5 space-y-1.5">
            <label class="flex items-center space-x-2 text-slate-300 cursor-pointer">
              <input type="checkbox" id="record-opt-all-assets" class="rounded border-slate-700 text-indigo-600 focus:ring-0">
              <span class="font-medium">Statische Assets mitspeichern (Bilder, CSS, Web-Fonts, Icons)</span>
            </label>
            <p class="text-[10px] text-slate-400 pl-5">
              Empfehlung für Lasttests: Deaktiviert lassen, um Skripte auf relevante HTTP-APIs & Navigationen zu fokussieren.
            </p>
          </div>

          <!-- INTERAKTIVER LEITFADEN (SCHRITT-FÜR-SCHRITT) -->
          <div id="guide-container" class="${showGuide ? '' : 'hidden'} bg-indigo-950/20 border border-indigo-500/30 rounded-lg p-3 space-y-2.5 text-slate-300">
            <div class="flex items-center justify-between text-indigo-300 font-semibold text-[11px]">
              <span class="flex items-center space-x-1.5">
                <i data-lucide="help-circle" class="w-3.5 h-3.5"></i>
                <span>Ablauf: Interaktive Browser-Aufzeichnung & HAR-Sicherung</span>
              </span>
            </div>

            <ol class="space-y-1.5 text-[11px] list-decimal list-inside text-slate-300">
              <li><strong class="text-slate-100">Browser starten:</strong> Klicke auf <em>"1. Browser öffnen"</em>. Der gewählte Browser startet isoliert mit der Ziel-URL.</li>
              <li><strong class="text-slate-100">Interaktionen durchführen:</strong> Führe alle gewünschten Aktionen im Browserfenster durch (Klicks, Login, Navigation).</li>
              <li><strong class="text-slate-100">HAR sichern:</strong> In den Entwicklertools (Tab <em>Netzwerk / Network</em>) Rechtsklick in die Aufzeichnung &rarr; <em>"Alle als HAR mit Inhalt speichern"</em>.</li>
              <li><strong class="text-slate-100">In luprunner übernehmen:</strong> Klicke unten auf <em>"2. HAR-Datei auswählen"</em> oder lege die Datei per Drag &amp; Drop ab.</li>
            </ol>

            <div class="pt-2 border-t border-indigo-500/20 flex items-center justify-between">
              <label class="flex items-center space-x-2 text-[10px] text-slate-400 cursor-pointer">
                <input type="checkbox" id="chk-hide-guide-future" class="rounded border-slate-700 text-indigo-600 focus:ring-0">
                <span>Diesen Leitfaden beim nächsten Mal nicht mehr anzeigen</span>
              </label>
            </div>
          </div>

          <!-- HINWEIS FALLS LEITFADEN AUSGEBLENDET IST -->
          <div id="guide-collapsed-hint" class="${showGuide ? 'hidden' : ''} flex items-center justify-between bg-[#141418] border border-[#27272a] rounded px-2.5 py-1.5 text-[10px] text-slate-400">
            <span>💡 Leitfaden ausgeblendet (kann im Benutzerprofil jederzeit zurückgesetzt werden).</span>
            <button id="btn-show-guide-temp" class="text-indigo-400 hover:text-indigo-300 underline font-medium">Anleitung anzeigen</button>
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
            <!-- 1. BROWSER STARTEN -->
            <button id="btn-launch-browser" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-indigo-300 hover:text-white font-medium rounded border border-indigo-500/30 transition flex items-center space-x-1.5 cursor-pointer">
              <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
              <span>1. Browser öffnen</span>
            </button>

            <!-- 2. HAR DATEI IMPORTIEREN & K6 ERZEUGEN -->
            <button id="btn-select-har" class="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded shadow transition flex items-center space-x-1.5 cursor-pointer">
              <i data-lucide="file-up" class="w-3.5 h-3.5"></i>
              <span id="btn-select-har-text">2. HAR auswählen & k6 generieren</span>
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
      // Falls Checkbox aktiviert wurde, Einstellung in DB sichern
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

    // 1. BROWSER STARTEN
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
          successText.textContent = data.message || 'Browser gestartet! Führe deine Interaktionen durch und speichere die HAR-Datei.';
          successBox.classList.remove('hidden');
          btnLaunch.classList.remove('bg-slate-800');
          btnLaunch.classList.add('bg-emerald-900/40', 'border-emerald-500/40', 'text-emerald-300');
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

    // 2. HAR DATEI AUSWÄHLEN & K6 GENERIEREN
    btnSelectHar.onclick = () => {
      inputHar.click();
    };

    inputHar.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      let scriptName = modal.querySelector('#record-script-name').value.trim() || 'scenario_k6.js';
      if (!scriptName.endsWith('.js')) scriptName += '.js';
      const keepAllAssets = modal.querySelector('#record-opt-all-assets').checked;

      // Eventuelle Guide-Checkbox vor dem Sichern prüfen
      if (chkHideFuture && chkHideFuture.checked) {
        await themeService.updateSetting('show_har_guide', false);
      }

      const reader = new FileReader();
      reader.onload = async () => {
        const rawHar = reader.result;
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
              filter_assets: !keepAllAssets
            })
          });

          if (res.ok) {
            const created = await res.json();
            this.close();
            if (this.onCreated) this.onCreated(created);
          } else {
            const err = await res.json().catch(() => ({}));
            errBox.textContent = err.detail || 'HAR-Konvertierung fehlgeschlagen.';
            errBox.classList.remove('hidden');
            btnSelectHar.disabled = false;
            btnSelectHar.classList.remove('opacity-70');
            submitText.textContent = '2. HAR auswählen & k6 generieren';
          }
        } catch (err) {
          errBox.textContent = 'Verbindungsfehler beim HAR-Import.';
          errBox.classList.remove('hidden');
          btnSelectHar.disabled = false;
          btnSelectHar.classList.remove('opacity-70');
          submitText.textContent = '2. HAR auswählen & k6 generieren';
        }
      };
      reader.readAsText(file);
    };
  }

  close() {
    const existing = document.getElementById('modal-record-url');
    if (existing) existing.remove();
  }
}
