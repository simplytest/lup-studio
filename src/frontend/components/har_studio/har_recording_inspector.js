/**
 * har_recording_inspector.js
 * Controller für den Recording-Inspector im Grafana k6 Cloud Stil.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderRecordingInspectorTemplate } from './har_recording_inspector.template.js';
import { MetadataModal } from '../explorer/metadata_modal.js';

export class HarRecordingInspector {
  constructor(studioView) {
    this.studioView = studioView;
    this.activeSubTab = 'requests'; // 'requests' | 'browser_events'
    this.showStaticAssets = false;
    this.searchQuery = '';
    this.selectedEntryId = null;
    this.reqTab = 'headers';
    this.resTab = 'headers';
    this.resContentMode = 'content';
    this.isCreateDropdownOpen = false;
  }

  render(container) {
    if (!container) return;

    const allEntries = this.studioView.analysis?.entries || [];
    const events = this.studioView.analysis?.browser_events || this.studioView.events || [];
    const groups = this.studioView.analysis?.groups || [];

    // Filter berechnen
    const staticCategories = new Set(['images', 'fonts', 'styles', 'scripts', 'media']);
    let staticCount = 0;
    let mainCount = 0;

    allEntries.forEach(e => {
      const cat = (e.category || '').toLowerCase();
      if (staticCategories.has(cat)) {
        staticCount++;
      } else {
        mainCount++;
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

    const recordingName = this.studioView.script?.name || 'recording.har';
    const scriptOpts = this.studioView.script?.script_options_json || {};
    const displayName = scriptOpts.display_name || '';
    const tags = Array.isArray(scriptOpts.tags) ? scriptOpts.tags : [];
    const notes = scriptOpts.description || '';

    container.innerHTML = renderRecordingInspectorTemplate({
      recordingName,
      displayName,
      tags,
      notes,
      entries: filteredEntries,
      allEntries,
      events,
      groups,
      selectedEntry,
      activeSubTab: this.activeSubTab,
      showStaticAssets: this.showStaticAssets,
      staticAssetsCount: staticCount,
      mainRequestsCount: mainCount,
      searchQuery: this.searchQuery,
      reqTab: this.reqTab,
      resTab: this.resTab,
      resContentMode: this.resContentMode,
      isCreateDropdownOpen: this.isCreateDropdownOpen,
      hasManualEdits: !!this.studioView.hasManualEdits,
      targetScriptName: this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName || ''
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents(container);
  }

  bindEvents(container) {
    if (!container) return;

    // Metadaten & Notizen bearbeiten
    const openMetadata = () => {
      if (this.studioView.project && this.studioView.script) {
        const modal = new MetadataModal(this.studioView.project, this.studioView.script, () => {
          this.render(container);
        });
        modal.open();
      }
    };
    container.querySelector('#btn-inspector-edit-metadata')?.addEventListener('click', openMetadata);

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

    // 1. Dropdown Toggle "Create test"
    const btnToggleCreate = container.querySelector('#btn-toggle-create-test');
    if (btnToggleCreate) {
      btnToggleCreate.onclick = (e) => {
        e.stopPropagation();
        this.isCreateDropdownOpen = !this.isCreateDropdownOpen;
        this.render(container);
      };
    }

    // Klick außerhalb schließt das Dropdown
    const closeDropdown = (e) => {
      if (this.isCreateDropdownOpen && !e.target.closest('#create-test-dropdown-wrap')) {
        this.isCreateDropdownOpen = false;
        this.render(container);
      }
    };
    document.removeEventListener('click', this._closeDropdownHandler);
    this._closeDropdownHandler = closeDropdown;
    document.addEventListener('click', closeDropdown);

    // Create Actions
    const btnCreateHttp = container.querySelector('#btn-create-http-test');
    if (btnCreateHttp) {
      btnCreateHttp.onclick = () => {
        this.isCreateDropdownOpen = false;
        const chosenName = this.studioView.promptForScriptName ? this.studioView.promptForScriptName('k6_http') : null;
        if (!chosenName) return; // Benutzer hat abgebrochen
        this.studioView.targetEngine = 'k6_http';
        this.studioView.targetScriptName = chosenName;
        if (this.studioView.setStudioMode) {
          this.studioView.setStudioMode('http_generator');
        }
      };
    }

    const btnCreateJMeter = container.querySelector('#btn-create-jmeter-test');
    if (btnCreateJMeter) {
      btnCreateJMeter.onclick = () => {
        this.isCreateDropdownOpen = false;
        const chosenName = this.studioView.promptForScriptName ? this.studioView.promptForScriptName('jmeter') : null;
        if (!chosenName) return; // Benutzer hat abgebrochen
        this.studioView.targetEngine = 'jmeter';
        this.studioView.targetScriptName = chosenName;
        if (this.studioView.generateScript) {
          this.studioView.generateScript();
        }
      };
    }

    const btnCreateBrowser = container.querySelector('#btn-create-browser-test');
    if (btnCreateBrowser) {
      btnCreateBrowser.onclick = () => {
        this.isCreateDropdownOpen = false;
        const chosenName = this.studioView.promptForScriptName ? this.studioView.promptForScriptName('k6_browser') : null;
        if (!chosenName) return; // Benutzer hat abgebrochen
        this.studioView.targetEngine = 'k6_browser';
        this.studioView.targetScriptName = chosenName;
        if (this.studioView.setStudioMode) {
          this.studioView.setStudioMode('browser_generator');
        }
      };
    }

    // New Recording Button
    const btnNewRec = container.querySelector('#btn-inspector-new-recording');
    if (btnNewRec) {
      btnNewRec.onclick = () => {
        if (this.studioView.onOpenRecorder) {
          this.studioView.onOpenRecorder();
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
}
