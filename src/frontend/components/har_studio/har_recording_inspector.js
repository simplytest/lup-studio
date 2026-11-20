/**
 * har_recording_inspector.js
 * Controller für den Recording-Inspector im Grafana k6 Cloud Stil.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderRecordingInspectorTemplate } from './har_recording_inspector.template.js?v=20261110a';
import { getHarDisplayName } from '../wizard/recording_flow_wizard.template.js?v=20261110a';

export class HarRecordingInspector {
  constructor(studioView) {
    this.studioView = studioView;
    this.activeSubTab = 'requests'; // 'requests' | 'browser_events'
    this.showStaticAssets = false;
    this.searchQuery = '';
    this.selectedEntryId = null;
    this.reqTab = 'headers';
    this.resTab = 'preview';
    this.resContentMode = 'content';
  }

  render(container) {
    if (!container) return;

    const allEntries = this.studioView.analysis?.entries || [];
    const events = this.studioView.analysis?.browser_events || this.studioView.events || [];

    // Filter berechnen
    const staticCategories = new Set(['images', 'fonts', 'styles', 'scripts', 'media']);
    let staticCount = 0;

    allEntries.forEach(e => {
      const cat = (e.category || '').toLowerCase();
      if (staticCategories.has(cat)) {
        staticCount++;
      }
    });

    const q = (this.searchQuery || '').trim().toLowerCase();
    const filteredEntries = allEntries.filter(e => {
      // 1. Static Assets Filter
      if (!this.showStaticAssets) {
        const cat = (e.category || '').toLowerCase();
        if (staticCategories.has(cat)) return false;
      }

      // 2. Suche
      if (q) {
        const urlMatch = (e.url || '').toLowerCase().includes(q);
        const pathMatch = (e.path || '').toLowerCase().includes(q);
        const methodMatch = (e.method || '').toLowerCase().includes(q);
        const statusMatch = String(e.status || '').includes(q);
        const postMatch = (e.post_data || '').toLowerCase().includes(q);
        const resMatch = (e.response_body || e.response_body_preview || e.res_preview || '').toLowerCase().includes(q);
        if (!urlMatch && !pathMatch && !methodMatch && !statusMatch && !postMatch && !resMatch) {
          return false;
        }
      }

      return true;
    });

    // Ausgewählten Request bestimmen
    let selectedEntry = null;
    if (this.selectedEntryId) {
      selectedEntry = allEntries.find(e => e.id === this.selectedEntryId);
    }
    if (!selectedEntry && filteredEntries.length > 0) {
      selectedEntry = filteredEntries[0];
      this.selectedEntryId = selectedEntry.id;
    }

    const recordingName = getHarDisplayName(this.studioView.script) || 'Recording';

    container.innerHTML = renderRecordingInspectorTemplate({
      recordingName,
      entries: filteredEntries,
      allEntries,
      events,
      selectedEntry,
      activeSubTab: this.activeSubTab,
      showStaticAssets: this.showStaticAssets,
      staticAssetsCount: staticCount,
      searchQuery: this.searchQuery,
      reqTab: this.reqTab,
      resTab: this.resTab,
      resContentMode: this.resContentMode,
      hasManualEdits: !!this.studioView.hasManualEdits
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents(container);
    this.bindSplitters(container);
  }

  bindEvents(container) {
    if (!container) return;

    container.querySelector('#btn-inspector-edit-recording')?.addEventListener('click', () => {
      if (this.studioView.script?.id && window.openRecordingWizard) {
        window.openRecordingWizard(this.studioView.project, this.studioView.script);
      }
    });

    // Nach dem Speichern im Dock die HAR-Ansicht aktualisieren
    this._inspectorContainer = container;
    if (!this._propsSavedListenerBound) {
      window.addEventListener('luprunner:script-properties-saved', (e) => {
        const ownId = String(this.studioView.script?.id || '');
        if (!ownId || String(e.detail?.scriptId) !== ownId) return;
        this.studioView.script.script_options_json = e.detail?.scriptOptions || this.studioView.script.script_options_json;
        if (this._inspectorContainer) this.render(this._inspectorContainer);
      });
      this._propsSavedListenerBound = true;
    }

    // 0. Manual Edits Warning Banner Buttons
    const btnViewScript = container.querySelector('#btn-inspector-view-script');
    if (btnViewScript) {
      btnViewScript.onclick = () => {
        if (this.studioView.activeEditingTargetScript && window.openScriptInCodeEditor) {
          window.openScriptInCodeEditor(this.studioView.project, this.studioView.activeEditingTargetScript);
        }
      };
    }

    const btnSaveAsBanner = container.querySelector('#btn-inspector-save-as');
    if (btnSaveAsBanner) {
      btnSaveAsBanner.onclick = () => {
        if (window.promptSaveAsScript && this.studioView.script && this.studioView.project) {
          window.promptSaveAsScript(
            this.studioView.project,
            this.studioView.activeEditingTargetScript || this.studioView.script
          );
        }
      };
    }

    // 2. Sub-Tab Umschaltung (Requests vs. Browser events)
    container.querySelectorAll('[data-inspector-subtab]').forEach(btn => {
      btn.onclick = () => {
        this.activeSubTab = btn.getAttribute('data-inspector-subtab');
        this.render(container);
      };
    });

    // 3. Static Assets Toggle
    const chkStatic = container.querySelector('#toggle-static-assets');
    if (chkStatic) {
      chkStatic.onchange = (e) => {
        this.showStaticAssets = e.target.checked;
        this.render(container);
      };
    }

    // 4. Suche
    const searchInput = container.querySelector('#inspector-search-input');
    if (searchInput) {
      searchInput.oninput = (e) => {
        this.searchQuery = e.target.value;
      };
      searchInput.onkeydown = (e) => {
        if (e.key === 'Enter') {
          this.render(container);
        }
      };
    }
    const btnClearSearch = container.querySelector('#btn-clear-inspector-search');
    if (btnClearSearch) {
      btnClearSearch.onclick = () => {
        this.searchQuery = '';
        this.render(container);
      };
    }

    // 5. Zeilenauswahl in der Requests-Tabelle
    container.querySelectorAll('.req-row-item').forEach(row => {
      row.onclick = () => {
        const id = row.getAttribute('data-entry-id');
        if (id) {
          this.selectedEntryId = isNaN(id) ? id : parseInt(id, 10);
          this.render(container);
        }
      };
    });

    // 6. Request Sub-Tabs (Headers, Payload, Cookies, Query parameters)
    container.querySelectorAll('[data-inspector-tab^="req-"]').forEach(btn => {
      btn.onclick = () => {
        const tab = btn.getAttribute('data-inspector-tab').replace('req-', '');
        this.reqTab = tab;
        this.render(container);
      };
    });

    // 7. Response Sub-Tabs (Headers, Content, Cookies)
    container.querySelectorAll('[data-inspector-tab^="res-"]').forEach(btn => {
      btn.onclick = () => {
        const tab = btn.getAttribute('data-inspector-tab').replace('res-', '');
        this.resTab = tab;
        this.render(container);
      };
    });

    // 8. Content vs. Preview Umschaltung
    container.querySelectorAll('[data-content-mode]').forEach(btn => {
      btn.onclick = () => {
        this.resContentMode = btn.getAttribute('data-content-mode');
        this.render(container);
      };
    });

    // 9. URL Kopieren
    const btnCopy = container.querySelector('#btn-copy-inspector-url');
    if (btnCopy) {
      btnCopy.onclick = () => {
        const url = btnCopy.getAttribute('data-url');
        if (url && navigator.clipboard) {
          navigator.clipboard.writeText(url);
          if (window.luprunnerNotify) {
            window.luprunnerNotify('URL in die Zwischenablage kopiert', 'info', 2000);
          }
        }
      };
    }
  }

  bindSplitters(container) {
    const layout = container.querySelector('.har-recording-layout');
    if (!layout) return;

    const listWidth = Number(localStorage.getItem('luprunner_har_recording_list_width'));
    const requestHeight = Number(localStorage.getItem('luprunner_har_recording_request_height'));
    layout.style.setProperty('--har-recording-list-width', `${Number.isFinite(listWidth) && listWidth >= 20 && listWidth <= 80 ? listWidth : 50}%`);
    layout.style.setProperty('--har-recording-request-height', `${Number.isFinite(requestHeight) && requestHeight >= 20 && requestHeight <= 80 ? requestHeight : 50}%`);

    this.bindSplitter(container, layout, '#har-recording-requests-splitter', 'x', '--har-recording-list-width', 'luprunner_har_recording_list_width');
    this.bindSplitter(container, layout, '#har-recording-detail-splitter', 'y', '--har-recording-request-height', 'luprunner_har_recording_request_height');
  }

  bindSplitter(container, layout, selector, axis, cssVariable, storageKey) {
    const splitter = container.querySelector(selector);
    const pane = axis === 'y' ? container.querySelector('.har-recording-details-pane') : layout;
    if (!splitter || !pane) return;

    splitter.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      const bounds = pane.getBoundingClientRect();
      splitter.setPointerCapture(event.pointerId);
      splitter.classList.add('is-dragging');

      const onMove = (moveEvent) => {
        const position = axis === 'x'
          ? (moveEvent.clientX - bounds.left) / bounds.width
          : (moveEvent.clientY - bounds.top) / bounds.height;
        const percent = Math.max(20, Math.min(80, Math.round(position * 100)));
        layout.style.setProperty(cssVariable, `${percent}%`);
      };

      const onEnd = () => {
        splitter.classList.remove('is-dragging');
        splitter.removeEventListener('pointermove', onMove);
        splitter.removeEventListener('pointerup', onEnd);
        splitter.removeEventListener('pointercancel', onEnd);
        const value = layout.style.getPropertyValue(cssVariable).replace('%', '');
        if (value) localStorage.setItem(storageKey, value);
      };

      splitter.addEventListener('pointermove', onMove);
      splitter.addEventListener('pointerup', onEnd);
      splitter.addEventListener('pointercancel', onEnd);
    });
  }
}
