import { renderRecorderViewTemplate, renderViewDomainChips } from './recorder_view.template.js';
import { logService } from '../../services/log_service.js';

/**
 * Controller für die Recorder-View (Editor Tab).
 * Trennung nach Option A: Reiner Controller ohne Inline-HTML.
 */
export class RecorderView {
  constructor(onScriptCreated, onRecordingStateChange) {
    this.onScriptCreated = onScriptCreated;
    this.onRecordingStateChange = onRecordingStateChange;
    this.container = null;
    this.activeProject = null;
    this.folderId = null;

    this.startUrl = 'https://test.k6.io';
    this.domainFilters = [];
    this.captureBrowserEvents = true;
    this.scriptName = 'user_flow.har';
    this.browsers = [];
    this.selectedBrowserId = 'chrome';

    this.isRecording = false;
    this.startTime = null;
    this.pollTimer = null;
    this.transactions = [this.getDefaultTransactionName(this.startUrl)];
    this.events = [];
    this.requestsCount = 0;
  }

  getDefaultTransactionName(url = this.startUrl) {
    if (!url) return 'start';
    try {
      let fullUrl = url.trim();
      if (!fullUrl.startsWith('http://') && !fullUrl.startsWith('https://')) {
        fullUrl = 'https://' + fullUrl;
      }
      const host = new URL(fullUrl).hostname.replace(/^www\./, '');
      if (host) return `${host} - start`;
    } catch (_) {}
    return 'start';
  }

  getUniqueScriptName(baseName = 'user_flow.har') {
    if (!this.activeProject || !this.activeProject.scripts) return baseName;
    const existing = new Set(this.activeProject.scripts.map(s => (s.name || '').toLowerCase()));
    if (!existing.has(baseName.toLowerCase())) return baseName;

    const dotIdx = baseName.lastIndexOf('.');
    const prefix = dotIdx !== -1 ? baseName.substring(0, dotIdx) : baseName;
    const ext = dotIdx !== -1 ? baseName.substring(dotIdx) : '';
    let counter = 1;
    while (existing.has(`${prefix}_${counter}${ext}`.toLowerCase())) {
      counter++;
    }
    return `${prefix}_${counter}${ext}`;
  }

  async open(project, folderId = null, container = null) {
    this.activeProject = project;
    this.folderId = folderId;
    if (container) this.container = container;
    this.scriptName = this.getUniqueScriptName('user_flow_k6.js');

    // Browser-Liste abrufen
    try {
      const res = await fetch('/api/v1/recording/browsers');
      if (res.ok) {
        this.browsers = await res.json();
      }
    } catch (_) {
      this.browsers = [
        { id: 'chrome', name: 'Google Chrome', installed: true }
      ];
    }

    const installed = this.browsers.filter(b => b.installed);
    this.selectedBrowserId = installed.length > 0 ? installed[0].id : 'chrome';

    this.render();
  }

  render() {
    if (!this.container) return;

    const elapsedTime = this.getElapsedFormatted();

    this.container.innerHTML = renderRecorderViewTemplate({
      startUrl: this.startUrl,
      domainFilters: this.domainFilters,
      captureBrowserEvents: this.captureBrowserEvents,
      scriptName: this.scriptName,
      browsers: this.browsers,
      selectedBrowserId: this.selectedBrowserId,
      isRecording: this.isRecording,
      elapsedTime,
      transactions: this.transactions,
      events: this.events,
      requestsCount: this.requestsCount
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  bindEvents() {
    if (!this.container) return;

    // URL Input & Clear
    const urlInput = this.container.querySelector('#view-start-url');
    const clearBtn = this.container.querySelector('#view-btn-clear-url');

    if (urlInput) {
      urlInput.addEventListener('input', (e) => {
        this.startUrl = e.target.value.trim();
        if (clearBtn) clearBtn.classList.toggle('hidden', !this.startUrl);
      });

      urlInput.addEventListener('change', () => {
        this.extractDomainAndAddFilter(this.startUrl);
        if (!this.isRecording) {
          this.transactions = [this.getDefaultTransactionName(this.startUrl)];
        }
        this.renderChips();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        this.startUrl = '';
        if (urlInput) {
          urlInput.value = '';
          urlInput.focus();
        }
        clearBtn.classList.add('hidden');
      });
    }

    // Capture Browser Events Checkbox
    const chkEvents = this.container.querySelector('#view-capture-events');
    if (chkEvents) {
      chkEvents.addEventListener('change', (e) => {
        this.captureBrowserEvents = e.target.checked;
      });
    }

    // Browser & Script Name
    const selBrowser = this.container.querySelector('#view-browser-select');
    if (selBrowser) {
      selBrowser.addEventListener('change', (e) => {
        this.selectedBrowserId = e.target.value;
      });
    }

    const inpScript = this.container.querySelector('#view-script-name');
    if (inpScript) {
      inpScript.addEventListener('input', (e) => {
        this.scriptName = e.target.value.trim();
      });
    }

    // Domain hinzufügen via Enter
    const addDomainInput = this.container.querySelector('#view-add-domain-input');
    if (addDomainInput) {
      addDomainInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.addDomainFilter(addDomainInput.value.trim());
          addDomainInput.value = '';
        }
      });
    }

    // Aufnahme starten (Einheitlicher Button)
    this.container.querySelector('#btn-recorder-start-main')?.addEventListener('click', () => this.startRecording());
    this.container.querySelector('#btn-recorder-start-top')?.addEventListener('click', () => this.startRecording());

    // Aufnahme beenden
    this.container.querySelector('#btn-recorder-stop-view')?.addEventListener('click', () => this.stopRecording());

    // Logs-Button in der Fehlerbox
    this.container.querySelector('#btn-recorder-view-logs')?.addEventListener('click', () => {
      if (window.openLogsPanel) {
        window.openLogsPanel();
      }
    });

    // Domain entfernen
    this.bindChipEvents();
  }

  renderChips() {
    const container = this.container?.querySelector('#view-domain-chips');
    if (!container) return;

    const inputWrapper = container.querySelector('div:has(#view-add-domain-input)') || container.lastElementChild;
    const chipsHtml = renderViewDomainChips(this.domainFilters);

    container.innerHTML = chipsHtml;
    if (inputWrapper) container.appendChild(inputWrapper);

    if (window.lucide) window.lucide.createIcons();
    this.bindChipEvents();

    const addDomainInput = container.querySelector('#view-add-domain-input');
    if (addDomainInput) {
      addDomainInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.addDomainFilter(addDomainInput.value.trim());
          addDomainInput.value = '';
        }
      });
    }
  }

  bindChipEvents() {
    if (!this.container) return;
    this.container.querySelectorAll('.view-btn-remove-domain').forEach(btn => {
      btn.onclick = () => {
        const domain = btn.getAttribute('data-domain');
        this.removeDomainFilter(domain);
      };
    });
  }

  extractDomainAndAddFilter(url) {
    if (!url) return;
    try {
      let fullUrl = url;
      if (!fullUrl.startsWith('http://') && !fullUrl.startsWith('https://')) {
        fullUrl = 'https://' + fullUrl;
      }
      const parsed = new URL(fullUrl);
      const origin = `${parsed.protocol}//${parsed.hostname}`;
      if (!this.domainFilters.includes(origin)) {
        this.domainFilters.push(origin);
      }
    } catch (_) {}
  }

  addDomainFilter(domain) {
    if (!domain) return;
    let clean = domain.trim();
    if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
      clean = 'https://' + clean;
    }
    try {
      const parsed = new URL(clean);
      const origin = `${parsed.protocol}//${parsed.hostname}`;
      if (!this.domainFilters.includes(origin)) {
        this.domainFilters.push(origin);
        this.renderChips();
      }
    } catch (_) {
      if (!this.domainFilters.includes(clean)) {
        this.domainFilters.push(clean);
        this.renderChips();
      }
    }
  }

  removeDomainFilter(domain) {
    this.domainFilters = this.domainFilters.filter(d => d !== domain);
    this.renderChips();
  }

  showError(msg) {
    const box = this.container?.querySelector('#recorder-view-error');
    const text = this.container?.querySelector('#recorder-view-error-text');
    if (box && text) {
      text.textContent = msg;
      box.classList.remove('hidden');
    }
  }

  hideError() {
    const box = this.container?.querySelector('#recorder-view-error');
    if (box) box.classList.add('hidden');
  }

  async startRecording() {
    if (this.isRecording) return;
    this.hideError();

    if (!this.startUrl) {
      this.showError('Bitte eine Start-URL angeben.');
      return;
    }

    let url = this.startUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      logService.info(`Starte Recording-Session für: ${url} (Browser: ${this.selectedBrowserId})...`, 'Recorder');

      const payload = {
        browser_id: this.selectedBrowserId,
        url: url,
        domain_filters: this.domainFilters,
        capture_browser_events: this.captureBrowserEvents,
        script_name: this.scriptName || 'user_flow.js',
        project_id: this.activeProject?.id || null,
        folder_id: this.folderId
      };

      const res = await fetch('/api/v1/recording/session/start', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errMsg = errData.detail || `HTTP ${res.status}: Fehler beim Starten der Recording Session.`;
        logService.error(`Recording Session Start fehlgeschlagen: ${errMsg}`, 'Recorder', errData);
        throw new Error(errMsg);
      }

      this.isRecording = true;
      this.startTime = Date.now();
      this.transactions = [this.getDefaultTransactionName(url)];
      this.events = [];
      this.requestsCount = 0;

      logService.success(`Recording Session aktiv. Chromium & LuP Dock gestartet für ${url}`, 'Recorder');

      // Status an App & TabBar melden (damit Run-Toolbar auf REC umschaltet)
      if (this.onRecordingStateChange) {
        this.onRecordingStateChange(true, this.getElapsedFormatted());
      }

      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Aufnahme aktiv: Chromium mit LuP HUD gestartet für ${url}`, 'success', 4000);
      }

      this.startPollingStatus();
      this.render();

    } catch (err) {
      logService.error(`Recorder Fehler beim Starten: ${err.message}`, 'Recorder');
      this.showError(err.message || 'Verbindungsfehler beim Recorder-Start.');
      if (window.openLogsPanel) {
        window.openLogsPanel();
      }
    }
  }

  async stopRecording(preloadedResult = null) {
    if (!this.isRecording) return;
    this.stopPollingStatus();
    this.isRecording = false;

    let stopData = preloadedResult;
    if (!stopData || !stopData.raw_har) {
      const token = localStorage.getItem('luprunner_token');
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      try {
        logService.info('Beende Recording Session...', 'Recorder');
        const res = await fetch('/api/v1/recording/session/stop', {
          method: 'POST',
          headers
        });

        stopData = await res.json().catch(() => ({}));
      } catch (err) {
        logService.error(`Recorder Fehler beim Beenden: ${err.message}`, 'Recorder');
        this.showError(err.message || 'Fehler beim Beenden der Aufnahme.');
      }
    }

    if (!stopData || (stopData.status === 'no_active_session' && !stopData.raw_har)) {
      logService.warn('Recorder: Keine aktiven Aufzeichnungsdaten gefunden.', 'Recorder');
      if (window.luprunnerNotify) {
        window.luprunnerNotify('Aufnahme beendet, aber keine Daten empfangen.', 'warning', 4000);
      }
      this.render();
      return;
    }

    if (stopData.warning) {
      logService.warn(`Recorder: ${stopData.warning}`, 'Recorder');
    }
    if (stopData.error) {
      logService.error(`Recorder Fehler: ${stopData.error}`, 'Recorder');
      if (window.openLogsPanel) {
        window.openLogsPanel();
      }
    }

    if (stopData.transactions && stopData.transactions.length > 0) {
      this.transactions = stopData.transactions;
    }
    if (typeof stopData.flows_count === 'number') {
      this.requestsCount = stopData.flows_count;
    }

    if (this.requestsCount === 0 && (!stopData.flows_count || stopData.flows_count === 0)) {
      logService.warn('Aufnahme beendet: Es wurden 0 HTTP-Requests erfasst. Wurde die Seite im gestarteten Browser aufgerufen?', 'Recorder');
    }

    logService.success(`Aufnahme beendet: ${this.transactions.length} Transaktion(en), ${this.requestsCount} Requests erfasst.`, 'Recorder');

    if (this.onRecordingStateChange) {
      this.onRecordingStateChange(false, '00:00');
    }

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`Aufnahme beendet: ${this.requestsCount} Requests erfasst. Öffne HAR Studio...`, 'info', 3500);
    }

    // Als echte .har Datei im 'recordings' Ordner anlegen
    let targetFolderId = this.folderId;
    if (!targetFolderId && this.activeProject?.folders) {
      const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
      if (recFolder) targetFolderId = recFolder.id;
    }

    if (this.onScriptCreated && this.activeProject) {
      const baseName = (this.scriptName || 'user_flow').replace(/\.(js|har|jmx)$/i, '') || 'user_flow';
      const harName = `${baseName}.har`;
      const harContent = stopData.raw_har || JSON.stringify({ log: { version: "1.2", entries: [] } }, null, 2);

      await this.onScriptCreated({
        name: harName,
        folder_id: targetFolderId,
        content: harContent,
        raw_har_content: harContent,
        raw_events_json: stopData.raw_events || null,
        script_options_json: {
          har_studio_manifest: stopData.manifest || null,
          raw_events_json: stopData.raw_events || null
        }
      });
    }

    this.render();
  }

  generateK6ScriptContent() {
    const transactions = this.transactions || [this.getDefaultTransactionName()];
    return `// =====================================================================
// luprunner Studio – Aufgezeichnetes Lastszenario (${this.scriptName})
// Ziel-URL: ${this.startUrl}
// Transaktionen: ${transactions.join(', ')}
// ---------------------------------------------------------------------
// HAR-Aufzeichnung abgeschlossen. Konfiguriere Domains, Assets und 
// Korrelationen im HAR Studio und klicke auf 'k6-Skript generieren'.
// =====================================================================
`;
  }

  startPollingStatus() {
    this.stopPollingStatus();
    this.pollTimer = setInterval(async () => {
      try {
        const res = await fetch('/api/v1/recording/session/status');
        if (res.ok) {
          const data = await res.json();
          if (data.error) {
            logService.error(`Recorder Fehler: ${data.error}`, 'Recorder');
            this.showError(data.error);
            if (window.openLogsPanel) {
              window.openLogsPanel();
            }
            this.stopRecording();
            return;
          }
          if (data.active) {
            this.transactions = data.transactions || this.transactions;
            this.requestsCount = data.flows_count ?? 0;
            this.eventsCount = data.events_count ?? 0;
            if (this.onRecordingStateChange) {
              this.onRecordingStateChange(true, this.getElapsedFormatted());
            }
          } else if (this.isRecording) {
            // Aufnahme wurde extern beendet (z.B. im In-Browser HUD)
            this.stopRecording(data.result);
          }
        }
      } catch (_) {}
    }, 2000);
  }

  stopPollingStatus() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  getElapsedFormatted() {
    if (!this.startTime) return '00:00';
    const elapsedSec = Math.floor((Date.now() - this.startTime) / 1000);
    const m = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
    const s = String(elapsedSec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }
}
