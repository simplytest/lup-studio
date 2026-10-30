import {
  renderRecorderViewTemplate,
  renderRecordingsList,
  renderRecentUrlsList,
  renderRecentChips
} from './recorder_view.template.js';
import { logService } from '../../services/log_service.js';

/**
 * Controller für die Recorder-View im Grafana k6 Studio Stil.
 * Reiner Controller ohne Inline-HTML (gemäß AGENTS.md Clean-Code-Standard).
 */
export class RecorderView {
  constructor(onScriptCreated, onRecordingStateChange) {
    this.onScriptCreated = onScriptCreated;
    this.onRecordingStateChange = onRecordingStateChange;
    this.container = null;
    this.activeProject = null;
    this.folderId = null;

    this.startUrl = '';
    this.captureBrowserEvents = true;
    this.scriptName = '';
    this.browsers = [];
    this.selectedBrowserId = 'chrome';
    this.recordingEngine = 'cdp';

    this.isRecording = false;
    this.startTime = null;
    this.pollTimer = null;
    this.transactions = [];
    this.events = [];
    this.requestsCount = 0;

    this.recentUrls = [];
    this.searchQuery = '';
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

  /**
   * Generiert automatisch den Aufnahmenamen nach dem Schema: <domain> - <YYYY-MM-DD_HH-mm>.har
   * (bzw. mit Zähler ' (2)', falls am selben Tag/Minute doppelt).
   */
  generateRecordingScriptName(url = this.startUrl) {
    let domain = 'user_flow';
    if (url) {
      try {
        let fullUrl = url.trim();
        if (!fullUrl.startsWith('http://') && !fullUrl.startsWith('https://')) {
          fullUrl = 'https://' + fullUrl;
        }
        domain = new URL(fullUrl).hostname.replace(/^www\./, '') || 'user_flow';
      } catch (_) {
        domain = 'user_flow';
      }
    }

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const timeStr = `${pad(now.getHours())}-${pad(now.getMinutes())}`;

    const baseName = `${domain} - ${dateStr}_${timeStr}.har`;
    const existing = new Set((this.activeProject?.scripts || []).map(s => (s.name || '').toLowerCase()));
    if (!existing.has(baseName.toLowerCase())) {
      return baseName;
    }

    let counter = 2;
    while (existing.has(`${domain} - ${dateStr}_${timeStr} (${counter}).har`.toLowerCase())) {
      counter++;
    }
    return `${domain} - ${dateStr}_${timeStr} (${counter}).har`;
  }

  getRecordings() {
    if (!this.activeProject || !this.activeProject.scripts) return [];
    return this.activeProject.scripts.filter(s => {
      const n = (s.name || '').toLowerCase();
      return n.endsWith('.har') && !n.endsWith('.original.har');
    });
  }

  async open(project, folderId = null, container = null) {
    this.activeProject = project;
    this.folderId = folderId;
    if (container) this.container = container;

    // 1. Browser-Liste abrufen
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
    let pref = 'auto';
    try {
      const raw = localStorage.getItem('luprunner_settings');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.preferredBrowserId) pref = parsed.preferredBrowserId;
      }
    } catch (_) {}

    if (pref && pref !== 'auto' && installed.some(b => b.id === pref)) {
      this.selectedBrowserId = pref;
    } else {
      this.selectedBrowserId = installed.length > 0 ? installed[0].id : 'chrome';
    }

    // 2. Zuletzt genutzte URLs (LRU aus DB) laden
    await this.loadRecentUrls();

    // Default URL setzen falls leer
    if (!this.startUrl) {
      if (this.recentUrls.length > 0) {
        this.startUrl = this.recentUrls[0];
      } else {
        this.startUrl = 'https://test.k6.io';
      }
    }

    this.render();
  }

  async loadRecentUrls() {
    try {
      const token = localStorage.getItem('luprunner_token');
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/v1/recording/recent-urls', { headers });
      if (res.ok) {
        const data = await res.json();
        this.recentUrls = data.recent_urls || [];
      }
    } catch (e) {
      console.warn('[RecorderView] Fehler beim Laden der Recent URLs:', e);
      this.recentUrls = [];
    }
  }

  async removeRecentUrl(url) {
    if (!url) return;
    try {
      const token = localStorage.getItem('luprunner_token');
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/v1/recording/recent-urls?url=${encodeURIComponent(url)}`, {
        method: 'DELETE',
        headers
      });
      if (res.ok) {
        const data = await res.json();
        this.recentUrls = data.recent_urls || this.recentUrls.filter(u => u !== url);
      } else {
        this.recentUrls = this.recentUrls.filter(u => u !== url);
      }
    } catch (e) {
      this.recentUrls = this.recentUrls.filter(u => u !== url);
    }
    this.renderRecentSections();
  }

  render() {
    if (!this.container) return;

    const elapsedTime = this.getElapsedFormatted();
    const recordings = this.getRecordings();

    this.container.innerHTML = renderRecorderViewTemplate({
      startUrl: this.startUrl,
      captureBrowserEvents: this.captureBrowserEvents,
      recordingEngine: this.recordingEngine,
      browsers: this.browsers,
      selectedBrowserId: this.selectedBrowserId,
      isRecording: this.isRecording,
      elapsedTime,
      transactions: this.transactions,
      events: this.events,
      requestsCount: this.requestsCount,
      recordings,
      recentUrls: this.recentUrls,
      searchQuery: this.searchQuery
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  renderRecentSections() {
    if (!this.container) return;

    // Chips im Hero aktualisieren
    const chipsContainer = this.container.querySelector('#view-recent-chips');
    if (chipsContainer) {
      chipsContainer.innerHTML = renderRecentChips(this.recentUrls);
    }

    // Sidebar RECENT URLS aktualisieren
    const recentSidebar = this.container.querySelector('#rec-recent-urls-list');
    if (recentSidebar) {
      recentSidebar.innerHTML = renderRecentUrlsList(this.recentUrls);
    }

    if (window.lucide) window.lucide.createIcons();
    this.bindRecentUrlEvents();
  }

  renderRecordingsOnly() {
    const listEl = this.container?.querySelector('#rec-recordings-list');
    if (!listEl) return;
    listEl.innerHTML = renderRecordingsList(this.getRecordings(), this.searchQuery);
    if (window.lucide) window.lucide.createIcons();
    this.bindRecordingListEvents();
  }

  bindEvents() {
    if (!this.container) return;

    // 1. Starting URL Input
    const urlInput = this.container.querySelector('#view-start-url');
    if (urlInput) {
      urlInput.addEventListener('input', (e) => {
        this.startUrl = e.target.value.trim();
      });
      urlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.startRecording();
        }
      });
    }

    // 2. Checkbox: Browser Events
    const chkEvents = this.container.querySelector('#view-capture-events');
    if (chkEvents) {
      chkEvents.addEventListener('change', (e) => {
        this.captureBrowserEvents = e.target.checked;
      });
    }

    // 2b. Radio: Recording Engine (CDP vs. Proxy)
    const engineRadios = this.container.querySelectorAll('input[name="view-recording-engine"]');
    engineRadios.forEach(radio => {
      radio.addEventListener('change', (e) => {
        if (e.target.checked) {
          this.recordingEngine = e.target.value;
          this.container.querySelectorAll('.view-engine-card').forEach(card => {
            const isSelected = card.contains(e.target);
            card.classList.toggle('tone-warning-bd', isSelected);
            card.classList.toggle('tone-warning-bg', isSelected);
            card.classList.toggle('shadow-sm', isSelected);
            card.classList.toggle('border-[var(--border-color)]', !isSelected);
            card.classList.toggle('bg-[var(--bg-surface)]', !isSelected);
          });
        }
      });
    });

    // 3. Browser Select
    const selBrowser = this.container.querySelector('#view-browser-select');
    if (selBrowser) {
      selBrowser.addEventListener('change', (e) => {
        this.selectedBrowserId = e.target.value;
      });
    }

    // 4. Start & Stop Buttons & Recording-to-Flow Wizard
    this.container.querySelector('#btn-recorder-start-main')?.addEventListener('click', () => this.startRecording());
    this.container.querySelector('#btn-recorder-stop-view')?.addEventListener('click', () => this.stopRecording());
    this.container.querySelector('#btn-open-recording-wizard')?.addEventListener('click', () => {
      if (window.openRecordingWizard) {
        window.openRecordingWizard(this.activeProject, null);
      }
    });

    // 5. Neuer Aufnahme-Button (Reset)
    this.container.querySelector('#btn-rec-new-recording')?.addEventListener('click', () => {
      this.startUrl = '';
      this.hideError();
      const inp = this.container.querySelector('#view-start-url');
      if (inp) {
        inp.value = '';
        inp.focus();
      }
    });

    // 6. HAR Import Button & Input
    const importBtn = this.container.querySelector('#btn-rec-import-har');
    const fileInput = this.container.querySelector('#rec-file-import-har');
    if (importBtn && fileInput) {
      importBtn.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (file) this.importHarFile(file);
      });
    }

    // 7. Search Input in Sidebar
    const searchInput = this.container.querySelector('#rec-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.renderRecordingsOnly();
      });
    }

    // 8. Logs-Button in der Fehlerbox
    this.container.querySelector('#btn-recorder-view-logs')?.addEventListener('click', () => {
      if (window.openLogsPanel) {
        window.openLogsPanel();
      }
    });

    // 9. Events für Recordings & Recent URLs
    this.bindRecordingListEvents();
    this.bindRecentUrlEvents();
  }

  bindRecordingListEvents() {
    if (!this.container) return;

    // Klick auf eine Aufnahme in der Liste -> Öffnen in HAR Studio
    this.container.querySelectorAll('.rec-item').forEach(item => {
      item.onclick = (e) => {
        // Falls Rename-Button geklickt wurde, nicht öffnen
        if (e.target.closest('.rec-btn-rename')) return;
        const scriptId = item.getAttribute('data-script-id');
        this.openRecordingById(scriptId);
      };
    });

    // Klick auf Umbenennen-Icon
    this.container.querySelectorAll('.rec-btn-rename').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const scriptId = btn.getAttribute('data-script-id');
        const scriptName = btn.getAttribute('data-script-name');
        this.renameRecording(scriptId, scriptName);
      };
    });
  }

  bindRecentUrlEvents() {
    if (!this.container) return;

    // Klick auf Chip-URL -> Übernehmen in Input
    this.container.querySelectorAll('.rec-chip-url').forEach(chip => {
      chip.onclick = () => {
        const url = chip.getAttribute('data-url');
        this.setUrl(url);
      };
    });

    // Klick auf Chip-Entfernen (x)
    this.container.querySelectorAll('.rec-chip-remove').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const url = btn.getAttribute('data-url');
        this.removeRecentUrl(url);
      };
    });

    // Klick auf Recent URL in Sidebar -> Übernehmen in Input
    this.container.querySelectorAll('.rec-recent-url-item').forEach(item => {
      item.onclick = () => {
        const url = item.getAttribute('data-url');
        this.setUrl(url);
      };
    });
  }

  setUrl(url) {
    if (!url) return;
    this.startUrl = url;
    const inp = this.container?.querySelector('#view-start-url');
    if (inp) {
      inp.value = url;
      inp.focus();
    }
  }

  openRecordingById(scriptId) {
    if (!this.activeProject || !this.activeProject.scripts) return;
    const script = this.activeProject.scripts.find(s => String(s.id) === String(scriptId));
    if (script && window.openHarStudio) {
      window.openHarStudio(this.activeProject, script);
    }
  }

  async renameRecording(scriptId, currentName) {
    if (!this.activeProject) return;
    const newName = prompt('Neuer Name für die Aufnahme (.har):', currentName);
    if (!newName || newName.trim() === '' || newName === currentName) return;

    let cleanName = newName.trim();
    if (!cleanName.endsWith('.har')) {
      cleanName += '.har';
    }

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${scriptId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ name: cleanName })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(`Umbenennen fehlgeschlagen: ${err.detail || 'Fehler'}`);
        return;
      }

      const updated = await res.json();
      // Lokales Skript aktualisieren
      const existing = (this.activeProject.scripts || []).find(s => String(s.id) === String(scriptId));
      if (existing) {
        existing.name = updated.name;
      }

      this.renderRecordingsOnly();

      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Aufnahme umbenannt in '${updated.name}'`, 'success', 3000);
      }
    } catch (e) {
      console.error('Fehler beim Umbenennen der Aufnahme:', e);
    }
  }

  async importHarFile(file) {
    if (!file || !this.activeProject) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      const content = e.target.result;
      let targetFolderId = this.folderId;
      if (!targetFolderId && this.activeProject.folders) {
        const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
        if (recFolder) targetFolderId = recFolder.id;
      }

      const harName = file.name.endsWith('.har') ? file.name : `${file.name}.har`;
      if (this.onScriptCreated) {
        await this.onScriptCreated({
          name: harName,
          folder_id: targetFolderId,
          content: content,
          raw_har_content: content,
          script_options_json: {}
        });
      }
    };
    reader.readAsText(file);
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

    // Automatische Namensgenerierung: <domain> - <YYYY-MM-DD_HH-mm>.har
    this.scriptName = this.generateRecordingScriptName(url);

    // Filter auf Ursprungs-Domain (nur bei Proxy-Recorder notwendig, da dieser systemweit lauscht; CDP ist bereits tab-isoliert)
    let domainFilters = [];
    if (this.recordingEngine === 'proxy') {
      try {
        const parsed = new URL(url);
        domainFilters.push(`${parsed.protocol}//${parsed.hostname}`);
      } catch (_) {}
    }

    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    try {
      logService.info(`Starte Recording-Session für: ${url} (Skript: ${this.scriptName})...`, 'Recorder');

      const payload = {
        browser_id: this.selectedBrowserId,
        recording_engine: this.recordingEngine,
        url: url,
        domain_filters: domainFilters,
        capture_browser_events: this.captureBrowserEvents,
        script_name: this.scriptName,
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

      // LRU-Liste nach dem Start neu laden (Backend hat URL gespeichert)
      await this.loadRecentUrls();

      logService.success(`Recording Session aktiv. Chromium & LuP Dock gestartet für ${url}`, 'Recorder');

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
      logService.warn('Aufnahme beendet: Es wurden 0 HTTP-Requests erfasst.', 'Recorder');
    }

    logService.success(`Aufnahme beendet: ${this.transactions.length} Transaktion(en), ${this.requestsCount} Requests erfasst.`, 'Recorder');

    if (this.onRecordingStateChange) {
      this.onRecordingStateChange(false, '00:00');
    }

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`Aufnahme beendet: ${this.requestsCount} Requests erfasst. Öffne HAR Studio...`, 'info', 3500);
    }

    // Als .har Datei im 'recordings' Ordner anlegen
    let targetFolderId = this.folderId;
    if (!targetFolderId && this.activeProject?.folders) {
      const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
      if (recFolder) targetFolderId = recFolder.id;
    }

    if (this.onScriptCreated && this.activeProject) {
      const harName = this.scriptName || this.generateRecordingScriptName(this.startUrl);
      const harContent = stopData.raw_har || JSON.stringify({ log: { version: "1.2", entries: [] } }, null, 2);

      await this.onScriptCreated({
        name: harName,
        folder_id: targetFolderId,
        content: harContent,
        raw_har_content: harContent,
        raw_events_json: stopData.raw_events || null,
        script_options_json: {
          display_name: harName.replace(/\.har$/i, ''),
          har_studio_manifest: stopData.manifest || null,
          raw_events_json: stopData.raw_events || null
        }
      });
    }

    this.render();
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
