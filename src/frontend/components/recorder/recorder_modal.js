import { renderRecorderModalTemplate, renderDomainChips } from './recorder_modal.template.js';
import { fetchRecordingBrowsers, BUNDLED_RECORDING_BROWSER_ID } from '../../services/recording_browser_client.js';

/**
 * Controller für den LuP Studio Recorder (User Flow Aufzeichnung).
 * Trennung nach Option A: Reiner Controller ohne Inline-HTML.
 */
export class RecorderModal {
  constructor(onCreated) {
    this.onCreated = onCreated;
    this.projectId = null;
    this.folderId = null;

    this.startUrl = '';
    this.domainFilters = [];
    this.captureBrowserEvents = true;
    this.scriptName = 'user_flow.har';
    this.browsers = [];
    this.selectedBrowserId = 'chrome';
    this.hostAgentToken = null;
    this.browserDiscoveryError = null;
    this.recordingEngine = 'cdp';
    this.isRecording = false;
  }

  async open(projectId, folderId = null) {
    this.close();
    this.projectId = projectId;
    this.folderId = folderId;

    // Browser-Liste abrufen
    try {
      const result = await fetchRecordingBrowsers();
      this.browsers = result.browsers;
      this.hostAgentToken = result.hostAgentToken;
      this.browserDiscoveryError = null;
    } catch (error) {
      this.browsers = [];
      this.browserDiscoveryError = error.message;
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
      this.selectedBrowserId = installed.find(b => b.id === BUNDLED_RECORDING_BROWSER_ID)?.id
        || installed.find(b => b.id === 'vivaldi')?.id
        || installed[0]?.id
        || (pref !== 'auto' ? pref : BUNDLED_RECORDING_BROWSER_ID);
    }

    const modal = document.createElement('div');
    modal.id = 'modal-lup-recorder';
    modal.className = 'fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4';
    
    document.body.appendChild(modal);
    this.render();
  }

  close() {
    const modal = document.getElementById('modal-lup-recorder');
    if (modal) modal.remove();
  }

  render() {
    const modal = document.getElementById('modal-lup-recorder');
    if (!modal) return;

    modal.innerHTML = renderRecorderModalTemplate({
      startUrl: this.startUrl,
      domainFilters: this.domainFilters,
      recordingEngine: this.recordingEngine,
      captureBrowserEvents: this.captureBrowserEvents,
      scriptName: this.scriptName,
      browsers: this.browsers,
      selectedBrowserId: this.selectedBrowserId,
      browserDiscoveryError: this.browserDiscoveryError,
      isRecording: this.isRecording,
      capturedStats: { requests: 0, transactions: 0 }
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
  }

  bindEvents() {
    const modal = document.getElementById('modal-lup-recorder');
    if (!modal) return;

    // Schließen
    modal.querySelector('#btn-close-recorder-modal')?.addEventListener('click', () => this.close());
    modal.querySelector('#btn-cancel-recorder')?.addEventListener('click', () => this.close());

    // URL Input & Auto-Domain Tagging
    const urlInput = modal.querySelector('#recorder-start-url');
    const clearBtn = modal.querySelector('#btn-clear-url');

    if (urlInput) {
      urlInput.addEventListener('input', (e) => {
        this.startUrl = e.target.value.trim();
        if (clearBtn) clearBtn.classList.toggle('hidden', !this.startUrl);
      });

      urlInput.addEventListener('change', () => {
        this.extractDomainAndAddFilter(this.startUrl);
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

    // Recording Engine Toggle (CDP vs. Proxy)
    const engineRadios = modal.querySelectorAll('input[name="recorder-engine"]');
    engineRadios.forEach(radio => {
      radio.addEventListener('change', (e) => {
        if (e.target.checked) {
          this.recordingEngine = e.target.value;
          // Visual card highlights aktualisieren
          modal.querySelectorAll('.recorder-engine-card').forEach(card => {
            const isSelected = card.contains(e.target);
            card.classList.toggle('tone-primary-bd', isSelected);
            card.classList.toggle('tone-primary-bg', isSelected);
            card.classList.toggle('shadow-sm', isSelected);
            card.classList.toggle('tone-primary-shadow', isSelected);
            card.classList.toggle('border-[#3f3f46]/60', !isSelected);
            card.classList.toggle('bg-[#141418]', !isSelected);
          });
        }
      });
    });

    // Capture Browser Events Toggle
    const chkEvents = modal.querySelector('#recorder-capture-events');
    if (chkEvents) {
      chkEvents.addEventListener('change', (e) => {
        this.captureBrowserEvents = e.target.checked;
      });
    }

    // Browser Select & Script Name
    const selBrowser = modal.querySelector('#recorder-browser-select');
    if (selBrowser) {
      selBrowser.addEventListener('change', (e) => {
        this.selectedBrowserId = e.target.value;
      });
    }

    const inpScript = modal.querySelector('#recorder-script-name');
    if (inpScript) {
      inpScript.addEventListener('input', (e) => {
        this.scriptName = e.target.value.trim();
      });
    }

    // Neue Domain hinzufügen via Input
    const addDomainInput = modal.querySelector('#recorder-add-domain-input');
    if (addDomainInput) {
      addDomainInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.addDomainFilter(addDomainInput.value.trim());
          addDomainInput.value = '';
        }
      });
    }

    // Start Buttons
    modal.querySelector('#btn-start-recording-primary')?.addEventListener('click', () => this.startRecording());
    modal.querySelector('#btn-start-recording-footer')?.addEventListener('click', () => this.startRecording());

    // Domain entfernen Buttons
    this.bindChipEvents();
  }

  renderChips() {
    const container = document.getElementById('recorder-domain-chips');
    if (!container) return;

    // Nur Chips neu rendern, Input behalten
    const inputWrapper = container.querySelector('div:has(#recorder-add-domain-input)') || container.lastElementChild;
    const chipsHtml = renderDomainChips(this.domainFilters);

    // Ersetzen vor dem Input
    container.innerHTML = chipsHtml;
    if (inputWrapper) container.appendChild(inputWrapper);

    if (window.lucide) window.lucide.createIcons();
    this.bindChipEvents();

    // Re-bind input
    const addDomainInput = container.querySelector('#recorder-add-domain-input');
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
    const modal = document.getElementById('modal-lup-recorder');
    if (!modal) return;

    modal.querySelectorAll('.btn-remove-domain').forEach(btn => {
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
    } catch (_) {
      // Ungültige URL ignorieren
    }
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
    const box = document.getElementById('recorder-error-box');
    const text = document.getElementById('recorder-error-text');
    if (box && text) {
      text.textContent = msg;
      box.classList.remove('hidden');
    }
  }

  async startRecording() {
    if (!this.startUrl) {
      this.showError('Bitte eine Start-URL angeben.');
      return;
    }

    let url = this.startUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    try {
      const token = localStorage.getItem('luprunner_token');
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      let targetFolderId = this.folderId;
      if (!targetFolderId && window.app?.activeProject?.folders) {
        const recFolder = window.app.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
        if (recFolder) targetFolderId = recFolder.id;
      }

      const payload = {
        browser_id: this.selectedBrowserId,
        recording_engine: this.recordingEngine,
        url: url,
        domain_filters: this.domainFilters,
        capture_browser_events: this.captureBrowserEvents,
        script_name: this.scriptName || 'user_flow.har',
        project_id: this.projectId,
        folder_id: targetFolderId,
        host_agent_token: this.hostAgentToken
      };

      const res = await fetch('/api/v1/recording/session/start', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        // Fallback falls session/start noch auf alt verlinkt ist
        const altRes = await fetch('/api/v1/recording/launch', {
          method: 'POST',
          headers,
          body: JSON.stringify({ browser_id: this.selectedBrowserId, url })
        });
        if (!altRes.ok) {
          const errData = await altRes.json().catch(() => ({}));
          throw new Error(errData.detail || 'Browser konnte nicht gestartet werden.');
        }
      }

      // Erfolgsmeldung im Studio Header anzeigen
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Aufzeichnung gestartet! Browser geöffnet für ${url}`, 'success', 5000);
      }

      this.close();

    } catch (err) {
      this.showError(err.message || 'Fehler beim Starten der Aufnahme.');
    }
  }
}
