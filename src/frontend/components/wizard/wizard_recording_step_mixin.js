/**
 * wizard_recording_step_mixin.js
 * Step 1 live browser recording controls, session status polling, HAR persistence,
 * and request-selection filter events for RecordingFlowWizard.
 */

import { getHarDisplayName } from './recording_flow_wizard.template.js?v=20261123a';

export const wizardRecordingStepMixin = {
  /**
   * Binds Step 1 controls for starting/stopping a primary recording or selecting an existing HAR.
   */
  bindStep1Events() {
    const startBtn = this.container.querySelector('#btn-wiz-start-primary-rec');
    if (startBtn) {
      startBtn.onclick = async () => {
        this.startUrl = this.container.querySelector('#wiz-input-start-url')?.value?.trim() || 'https://test.k6.io';
        this.recordingScriptName = this.container.querySelector('#wiz-input-script-name')?.value?.trim() || 'primary_recording.har';
        if (!this.recordingScriptName.toLowerCase().endsWith('.har')) {
          this.recordingScriptName += '.har';
        }
        this.recordingEngine = this.container.querySelector('#wiz-select-rec-engine')?.value || 'cdp';
        this.selectedBrowserId = this.container.querySelector('#wiz-select-rec-browser')?.value || this.selectedBrowserId || 'chrome';
        this.captureBrowserEvents = !!this.container.querySelector('#wiz-check-capture-events')?.checked;

        try {
          const token = localStorage.getItem('luprunner_token');
          const res = await fetch('/api/v1/recording/session/start', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
              url: this.startUrl,
              browser_id: this.selectedBrowserId,
              recording_engine: this.recordingEngine,
              capture_browser_events: this.captureBrowserEvents,
              script_name: this.recordingScriptName,
              project_id: this.project?.id || null,
              host_agent_token: this.hostAgentToken
            })
          });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Start der Aufnahme fehlgeschlagen');
          }
          this.isRecordingPrimary = true;
          this.recordingStartTime = Date.now();
          this.startRecordingPolling();
          this.render();
        } catch (e) {
          this.showNotice(e.message, 'error');
        }
      };
    }

    const stopBtn = this.container.querySelector('#btn-wiz-stop-primary-rec');
    if (stopBtn) {
      stopBtn.onclick = () => this.stopPrimaryRecording();
    }

    this.container.querySelectorAll('.wiz-select-existing-har').forEach(el => {
      el.onclick = async () => {
        const sid = el.getAttribute('data-script-id');
        const script = (this.project?.scripts || []).find(s => s.id === sid);
        if (script) {
          await this.loadHarScriptIntoWizard(script, 'primary');
          this.render();
        }
      };
    });

    this.container.querySelector('#btn-wiz-clear-primary-har')?.addEventListener('click', () => {
      this.primaryHarScript = null;
      this.primaryAnalysis = null;
      this.primaryRawHarObj = null;
      this.primarySelectedEntryIds.clear();
      this.showNotice('Primär-HAR Verknüpfung gelöst. Sie können nun eine andere Aufnahme wählen oder neu aufzeichnen.', 'info');
    });
  },

  /**
   * Polls active recording session counters until stopped or completed by the backend.
   */
  startRecordingPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(async () => {
      try {
        const res = await fetch('/api/v1/recording/session/status');
        if (!res.ok) return;
        const data = await res.json();
        if (!data.active) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
          this.isRecordingPrimary = false;
          if (data.result) {
            await this.handlePrimaryRecordingResult(data.result);
          }
          return;
        }
        this.liveRequestsCount = data.flows_count || 0;
        this.liveEventsCount = data.events_count || 0;
        const secs = data.elapsed_seconds || Math.floor((Date.now() - this.recordingStartTime) / 1000);
        const mm = String(Math.floor(secs / 60)).padStart(2, '0');
        const ss = String(secs % 60).padStart(2, '0');
        this.recordingElapsed = `${mm}:${ss}`;
        this.render();
      } catch (_) {}
    }, 1000);
  },

  /**
   * Stops the active primary recording session and forwards the captured HAR payload.
   */
  async stopPrimaryRecording() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.isRecordingPrimary = false;
    try {
      const token = localStorage.getItem('luprunner_token');
      const res = await fetch('/api/v1/recording/session/stop', {
        method: 'POST',
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const result = await res.json();
        await this.handlePrimaryRecordingResult(result);
      }
    } catch (e) {
      this.showNotice(e.message, 'error');
    }
  },

  /**
   * Persists a completed primary recording into the project and loads it into the wizard.
   */
  async handlePrimaryRecordingResult(result) {
    if (!result || !result.raw_har || !this.project) {
      this.showNotice('Aufnahme beendet, aber keine HAR-Daten empfangen.', 'error');
      return;
    }
    const saved = await this.saveHarToProject(
      this.recordingScriptName || 'primary_recording.har',
      result.raw_har,
      result.raw_events,
      result.url || this.startUrl
    );
    if (saved) {
      await this.loadHarScriptIntoWizard(saved, 'primary');
      this.currentStep = 1;
      this.showNotice(`Primär-Aufnahme '${getHarDisplayName(saved)}' gespeichert (${result.flows_count || 0} Requests).`);
    }
  },

  /**
   * Saves a HAR recording script and its captured browser events into the active project.
   */
  async saveHarToProject(filename, rawHarStr, rawEventsStr, targetUrl, displayName = null) {
    if (!this.project) return null;
    const token = localStorage.getItem('luprunner_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
    const recFolder = (this.project.folders || []).find(f => (f.name || '').toLowerCase() === 'recordings');
    let parsedEvents = [];
    try {
      parsedEvents = typeof rawEventsStr === 'string' ? JSON.parse(rawEventsStr) : (rawEventsStr || []);
    } catch (_) {}

    const res = await fetch(`/api/v1/projects/${this.project.id}/scripts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: filename,
        folder_id: recFolder ? recFolder.id : null,
        content: rawHarStr,
        script_options_json: {
          display_name: displayName || filename,
          target_url: targetUrl,
          raw_events_json: parsedEvents
        }
      })
    });
    if (res.ok) {
      const created = await res.json();
      if (this.onProjectUpdated) await this.onProjectUpdated();
      return created;
    }
    return null;
  },

  /**
   * Binds Step 1 request-table filter checkboxes, domain pills, search, preview, and bulk selection.
   */
  bindRequestSelectionEvents() {
    const analysis = this.primaryAnalysis;
    const selectedSet = this.primarySelectedEntryIds;
    const getVisibleEntries = () => {
      const query = (this.harFilterSearch || '').trim().toLowerCase();
      const category = this.harFilterCategory || 'all';
      return (analysis?.entries || []).filter(entry => !query ||
        (entry.url || '').toLowerCase().includes(query) ||
        (entry.method || '').toLowerCase().includes(query) ||
        (entry.domain || '').toLowerCase().includes(query) ||
        (entry.category || '').toLowerCase().includes(query) ||
        (entry.mime_type || '').toLowerCase().includes(query) ||
        String(entry.status || '').includes(query)
      ).filter(entry =>
        category === 'all' || (entry.category || 'other') === category
      );
    };

    const reapplyFilters = () => {
      this.applyFiltersToSet(this.primaryAnalysis, this.primarySelectedEntryIds);
      if (this.replayAnalysis) {
        this.applyFiltersToSet(this.replayAnalysis, this.replaySelectedEntryIds);
      }
      this.refreshAutocorrelations();
      this.correlationSelectionApplied = false;
      this.transpiledFlow = null;
      this.updateArtifactStack();
      this.render();
    };

    this.container.querySelector('#wiz-chk-hide-static')?.addEventListener('change', (e) => {
      this.filterHideStatic = !!e.target.checked;
      reapplyFilters();
    });

    this.container.querySelector('#wiz-chk-hide-scripts')?.addEventListener('change', (e) => {
      this.filterHideScripts = !!e.target.checked;
      reapplyFilters();
    });

    this.container.querySelector('#wiz-chk-hide-304')?.addEventListener('change', (e) => {
      this.filterHide304 = !!e.target.checked;
      reapplyFilters();
    });

    this.container.querySelectorAll('.wiz-domain-pill').forEach(btn => {
      btn.onclick = () => {
        const dom = btn.getAttribute('data-domain');
        if (!dom) return;
        if (this.excludedDomains.has(dom)) this.excludedDomains.delete(dom);
        else this.excludedDomains.add(dom);
        reapplyFilters();
      };
    });

    const searchInp = this.container.querySelector('#wiz-input-har-search');
    if (searchInp) {
      searchInp.oninput = (e) => {
        this.harFilterSearch = e.target.value;
        this.render();
        const nextInp = this.container.querySelector('#wiz-input-har-search');
        if (nextInp) {
          nextInp.focus();
          nextInp.selectionStart = nextInp.selectionEnd = nextInp.value.length;
        }
      };
    }

    this.container.querySelector('#wiz-filter-category')?.addEventListener('change', event => {
      this.harFilterCategory = event.target.value || 'all';
      this.render();
    });

    this.container.querySelectorAll('.wiz-chk-entry').forEach(chk => {
      chk.onchange = () => {
        const id = parseInt(chk.getAttribute('data-entry-id'), 10);
        this.previewEntryId = id;
        if (chk.checked) selectedSet.add(id);
        else selectedSet.delete(id);
        this.refreshAutocorrelations();
        this.correlationSelectionApplied = false;
        this.transpiledFlow = null;
        this.updateArtifactStack();
        this.render();
      };
    });

    this.container.querySelectorAll('.wiz-preview-entry').forEach(row => {
      row.onclick = event => {
        if (event.target.closest('.wiz-chk-entry')) return;
        this.previewEntryId = row.getAttribute('data-entry-id');
        this.render();
      };
    });

    this.container.querySelector('#btn-wiz-select-all-reqs')?.addEventListener('click', () => {
      getVisibleEntries().forEach(e => selectedSet.add(e.id));
      this.refreshAutocorrelations();
      this.correlationSelectionApplied = false;
      this.transpiledFlow = null;
      this.updateArtifactStack();
      this.render();
    });

    this.container.querySelector('#btn-wiz-deselect-all-reqs')?.addEventListener('click', () => {
      getVisibleEntries().forEach(e => selectedSet.delete(e.id));
      this.refreshAutocorrelations();
      this.correlationSelectionApplied = false;
      this.transpiledFlow = null;
      this.updateArtifactStack();
      this.render();
    });

    this.container.querySelector('#btn-wiz-open-full-har-studio')?.addEventListener('click', () => {
      if (this.primaryHarScript && this.onOpenHarStudio) {
        this.onOpenHarStudio(this.primaryHarScript);
      }
    });
  }
};
