/**
 * Modal für Browser-Aufzeichnung & HAR-Import (Grafana k6)
 * Unterstützt Browser-Auswahl (Chrome, Safari, Firefox, Edge),
 * schnellen nativen Browser-Start, Direkt-Einfügen aus der Zwischenablage,
 * und anpassbaren Leitfaden mit persistenten Benutzereinstellungen.
 */

import { themeService } from '../../services/theme_service.js';
import { renderRecordModalTemplate } from './record_modal.template.js';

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
    modal.className = 'modal-overlay';
    modal.innerHTML = renderRecordModalTemplate({
      browsers: this.browsers,
      defaultBrowserId,
      showGuide
    });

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
    const fallbackBox = modal.querySelector('#record-paste-fallback');
    const fallbackText = modal.querySelector('#record-paste-fallback-text');
    const btnCancelFallback = modal.querySelector('#btn-cancel-paste-fallback');
    const btnSubmitFallback = modal.querySelector('#btn-submit-paste-fallback');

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
        // Fallback: Inline-Eingabe im Modal statt Browser-Popup
        if (fallbackBox && fallbackText) {
          fallbackBox.classList.remove('hidden');
          fallbackText.focus();
        }
      }
    };

    // Inline-Fallback: HAR-JSON manuell übernehmen / abbrechen
    if (btnCancelFallback) {
      btnCancelFallback.onclick = () => fallbackBox.classList.add('hidden');
    }
    if (btnSubmitFallback) {
      btnSubmitFallback.onclick = async () => {
        const pasted = fallbackText.value;
        if (pasted && (pasted.includes('"log"') || pasted.includes('"entries"'))) {
          fallbackBox.classList.add('hidden');
          errBox.classList.add('hidden');
          await processHarContent(pasted);
        } else {
          errBox.textContent = 'Eingefügter Text ist kein gültiges HAR-Format.';
          errBox.classList.remove('hidden');
        }
      };
    }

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
