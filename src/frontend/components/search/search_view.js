/**
 * search_view.js
 * Controller für die VS-Code-Style projektweite Suche.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (User Rule 1).
 *
 * Beachtet strikt User Rule 4 (Styleguide):
 *   - VS Code Suchbereich mit Include/Exclude Filtern & Regex/Word/Case Toggles
 *   - Trefferliste unten mit aufklappbaren Dateien und Zeilennummern
 *   - Beim Anklicken eines Treffers wird der Editor geöffnet und zur Zeile navigiert
 *   - Dynamischer Sidebar-Splitter mit Drag & Drop
 */

import { 
  renderSearchViewTemplate, 
  renderSearchSummaryTemplate, 
  renderSearchResultsTemplate 
} from './search_view.template.js';

export class SearchView {
  constructor(options = {}) {
    this.onSelectMatch = options.onSelectMatch || null;
    this.container = null;

    // State
    this.activeProject = null;
    this.query = '';
    this.replaceQuery = '';
    this.isReplaceOpen = false;
    this.isDetailsOpen = true;
    this.caseSensitive = false;
    this.wholeWord = false;
    this.isRegex = false;
    this.includePattern = '';
    this.excludePattern = '';
    this.scopeScripts = true;
    this.scopeTestdata = true;
    this.scopeScenarios = true;
    this.scopeSla = true;
    this.results = [];
    this.totalMatches = 0;
    this.fileCount = 0;
    this.durationMs = 0;
    this.isSearching = false;
    this.collapsedFiles = new Set();
    this.sidebarWidth = 330;

    this.debounceTimer = null;
  }

  mount(container) {
    this.container = container;
    this.render();
  }

  setProject(project) {
    this.activeProject = project;
    if (this.query.trim()) {
      this.executeSearch();
    } else {
      this.render();
    }
  }

  _getHeaders() {
    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async executeSearch() {
    const q = (this.query || '').trim();
    if (!q) {
      this.results = [];
      this.totalMatches = 0;
      this.fileCount = 0;
      this.durationMs = 0;
      this.isSearching = false;
      this.renderResults();
      return;
    }

    if (!this.activeProject) {
      // Versuche das erste Projekt zu laden falls nicht gesetzt
      try {
        const pRes = await fetch('/api/v1/projects', { headers: this._getHeaders() });
        if (pRes.ok) {
          const projs = await pRes.json();
          if (projs && projs.length > 0) {
            this.activeProject = projs[0];
          }
        }
      } catch (e) {
        console.error('[Search] Fehler beim Laden des Projekts:', e);
      }
    }

    if (!this.activeProject) {
      this.renderResults();
      return;
    }

    this.isSearching = true;
    this.renderResults();

    try {
      const payload = {
        query: q,
        is_regex: this.isRegex,
        case_sensitive: this.caseSensitive,
        whole_word: this.wholeWord,
        include_pattern: this.includePattern || null,
        exclude_pattern: this.excludePattern || null,
        scope_scripts: this.scopeScripts,
        scope_testdata: this.scopeTestdata,
        scope_scenarios: this.scopeScenarios,
        scope_sla: this.scopeSla,
        max_results: 1000
      };

      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/search`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const data = await res.json();
        this.results = data.results || [];
        this.totalMatches = data.total_matches || 0;
        this.fileCount = data.file_count || 0;
        this.durationMs = data.duration_ms || 0;
      } else {
        console.error('[Search] Fehler bei Suchabfrage:', res.status);
        this.results = [];
        this.totalMatches = 0;
        this.fileCount = 0;
      }
    } catch (err) {
      console.error('[Search] Netzwerkfehler bei Suche:', err);
      this.results = [];
      this.totalMatches = 0;
      this.fileCount = 0;
    } finally {
      this.isSearching = false;
      this.renderResults();
    }
  }

  async executeReplaceAll() {
    if (!this.query || !this.replaceQuery || this.results.length === 0) return;
    if (!this.activeProject) return;

    const count = this.totalMatches;
    if (!confirm(`Möchten Sie wirklich alle ${count} Vorkommen von "${this.query}" durch "${this.replaceQuery}" ersetzen?`)) {
      return;
    }

    try {
      // Alle betroffenen Skripte aktualisieren
      for (const fileRes of this.results) {
        if (!fileRes.script_id) continue;
        
        // Skriptinhalt laden
        const sRes = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${fileRes.script_id}`, {
          headers: this._getHeaders()
        });
        if (!sRes.ok) continue;
        const scriptData = await sRes.json();
        let content = scriptData.content || '';

        // Ersetzung durchführen
        let flags = this.caseSensitive ? 'g' : 'gi';
        let regex;
        if (this.isRegex) {
          regex = new RegExp(this.query, flags);
        } else {
          const escaped = this.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const pat = this.wholeWord ? `\\b${escaped}\\b` : escaped;
          regex = new RegExp(pat, flags);
        }

        const newContent = content.replace(regex, this.replaceQuery);
        if (newContent !== content) {
          await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${fileRes.script_id}`, {
            method: 'PUT',
            headers: this._getHeaders(),
            body: JSON.stringify({ content: newContent })
          });
        }
      }

      // Suche nach dem Ersetzen aktualisieren
      await this.executeSearch();
    } catch (err) {
      console.error('[Search] Fehler beim Ersetzen:', err);
    }
  }

  toggleFileCollapse(fileKey) {
    if (this.collapsedFiles.has(fileKey)) {
      this.collapsedFiles.delete(fileKey);
    } else {
      this.collapsedFiles.add(fileKey);
    }
    this.renderResults();
  }

  toggleAllCollapse() {
    if (this.collapsedFiles.size === 0 && this.results.length > 0) {
      // Alle einklappen
      this.results.forEach(f => {
        const key = f.script_id || f.entity_id || f.relative_path;
        this.collapsedFiles.add(key);
      });
    } else {
      // Alle ausklappen
      this.collapsedFiles.clear();
    }
    this.renderResults();
  }

  clearSearch() {
    this.query = '';
    this.replaceQuery = '';
    this.results = [];
    this.totalMatches = 0;
    this.fileCount = 0;
    this.durationMs = 0;
    
    // Eingabefeld leeren ohne es neu zu erstellen
    const input = this.container?.querySelector('#input-search-query');
    if (input) input.value = '';

    this.renderResults();
  }

  render() {
    if (!this.container) return;

    // Aktiven Fokus und Cursor-Position sichern
    const activeEl = document.activeElement;
    const activeId = activeEl && activeEl.id ? activeEl.id : null;
    const isInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
    const selStart = isInput ? activeEl.selectionStart : null;
    const selEnd = isInput ? activeEl.selectionEnd : null;

    this.container.style.width = `${this.sidebarWidth}px`;
    this.container.style.position = 'relative';

    this.container.innerHTML = renderSearchViewTemplate({
      query: this.query,
      replaceQuery: this.replaceQuery,
      isReplaceOpen: this.isReplaceOpen,
      isDetailsOpen: this.isDetailsOpen,
      caseSensitive: this.caseSensitive,
      wholeWord: this.wholeWord,
      isRegex: this.isRegex,
      includePattern: this.includePattern,
      excludePattern: this.excludePattern,
      scopeScripts: this.scopeScripts,
      scopeTestdata: this.scopeTestdata,
      scopeScenarios: this.scopeScenarios,
      scopeSla: this.scopeSla,
      results: this.results,
      totalMatches: this.totalMatches,
      fileCount: this.fileCount,
      durationMs: this.durationMs,
      isSearching: this.isSearching,
      collapsedFiles: this.collapsedFiles,
      activeProject: this.activeProject
    });

    this.attachEvents();

    if (window.lucide) {
      window.lucide.createIcons();
    }

    // Fokus und Cursor wiederherstellen
    if (activeId) {
      const el = this.container.querySelector(`#${activeId}`);
      if (el) {
        el.focus();
        if (selStart !== null && selEnd !== null && el.setSelectionRange) {
          el.setSelectionRange(selStart, selEnd);
        }
      }
    }
  }

  renderResults() {
    if (!this.container) return;

    // 1. Status / Zusammenfassung aktualisieren
    const summaryBar = this.container.querySelector('#search-summary-bar');
    if (summaryBar) {
      summaryBar.innerHTML = renderSearchSummaryTemplate({
        query: this.query,
        totalMatches: this.totalMatches,
        fileCount: this.fileCount,
        durationMs: this.durationMs,
        isSearching: this.isSearching
      });
    }

    // 2. Refresh Button Spinner aktualisieren
    const refreshBtn = this.container.querySelector('#btn-search-refresh');
    if (refreshBtn) {
      refreshBtn.innerHTML = `<i data-lucide="${this.isSearching ? 'loader-2' : 'refresh-cw'}" class="w-3.5 h-3.5 ${this.isSearching ? 'animate-spin text-sky-400' : ''}"></i>`;
    }

    // 3. Header Badge aktualisieren
    const totalBadge = this.container.querySelector('#search-total-badge');
    if (totalBadge) {
      if (this.totalMatches > 0) {
        totalBadge.textContent = this.totalMatches;
        totalBadge.classList.remove('hidden');
      } else {
        totalBadge.textContent = '';
        totalBadge.classList.add('hidden');
      }
    }

    // 4. Trefferliste unten aktualisieren
    const resultsContainer = this.container.querySelector('#search-results-list');
    if (resultsContainer) {
      resultsContainer.innerHTML = renderSearchResultsTemplate({
        query: this.query,
        results: this.results,
        totalMatches: this.totalMatches,
        fileCount: this.fileCount,
        isSearching: this.isSearching,
        collapsedFiles: this.collapsedFiles
      });
      this.attachResultEvents();
    }

    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  attachResultEvents() {
    if (!this.container) return;

    // Datei/Entitäts-Header Klick (Auf-/Zuklappen)
    this.container.querySelectorAll('.search-file-header').forEach(header => {
      header.addEventListener('click', () => {
        const key = header.getAttribute('data-file-key');
        if (key) this.toggleFileCollapse(key);
      });
    });

    // Treffer-Klick: Öffnet den Editor bzw. die jeweilige View
    this.container.querySelectorAll('.search-match-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const scriptId = item.getAttribute('data-script-id');
        const entityId = item.getAttribute('data-entity-id');
        const entityType = item.getAttribute('data-entity-type') || 'script';
        const fileName = item.getAttribute('data-file-name');
        const relativePath = item.getAttribute('data-relative-path');
        const line = parseInt(item.getAttribute('data-line'), 10) || 1;
        const col = parseInt(item.getAttribute('data-col'), 10) || 1;
        const length = parseInt(item.getAttribute('data-length'), 10) || 0;

        if (this.onSelectMatch) {
          this.onSelectMatch({
            scriptId,
            entityId,
            entityType,
            fileName,
            relativePath,
            lineNumber: line,
            column: col,
            matchLength: length,
            project: this.activeProject
          });
        }
      });
    });
  }

  attachEvents() {
    if (!this.container) return;

    // 1. Suchfeld Input mit Debounce
    const searchInput = this.container.querySelector('#input-search-query');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.query = e.target.value;
        clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => {
          this.executeSearch();
        }, 300);
      });

      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          clearTimeout(this.debounceTimer);
          this.executeSearch();
        }
      });
    }

    // 2. Ersetzen Input
    const replaceInput = this.container.querySelector('#input-replace-query');
    if (replaceInput) {
      replaceInput.addEventListener('input', (e) => {
        this.replaceQuery = e.target.value;
      });
      replaceInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          this.executeReplaceAll();
        }
      });
    }

    const replaceAllBtn = this.container.querySelector('#btn-replace-all');
    if (replaceAllBtn) {
      replaceAllBtn.addEventListener('click', () => this.executeReplaceAll());
    }

    // 3. Toggles: Replace, Details, Aa, \b, .*
    const toggleReplaceBtn = this.container.querySelector('#btn-toggle-replace');
    if (toggleReplaceBtn) {
      toggleReplaceBtn.addEventListener('click', () => {
        this.isReplaceOpen = !this.isReplaceOpen;
        this.render();
      });
    }

    const toggleDetailsBtn = this.container.querySelector('#btn-toggle-search-details');
    if (toggleDetailsBtn) {
      toggleDetailsBtn.addEventListener('click', () => {
        this.isDetailsOpen = !this.isDetailsOpen;
        this.render();
      });
    }

    const caseBtn = this.container.querySelector('#toggle-case-sensitive');
    if (caseBtn) {
      caseBtn.addEventListener('click', () => {
        this.caseSensitive = !this.caseSensitive;
        this.render();
        if (this.query.trim()) this.executeSearch();
      });
    }

    const wordBtn = this.container.querySelector('#toggle-whole-word');
    if (wordBtn) {
      wordBtn.addEventListener('click', () => {
        this.wholeWord = !this.wholeWord;
        this.render();
        if (this.query.trim()) this.executeSearch();
      });
    }

    const regexBtn = this.container.querySelector('#toggle-is-regex');
    if (regexBtn) {
      regexBtn.addEventListener('click', () => {
        this.isRegex = !this.isRegex;
        this.render();
        if (this.query.trim()) this.executeSearch();
      });
    }

    // 4. Bereichs-Scopes Checkboxen (Skripte, Testdaten, Lasttest, SLA)
    const bindScope = (selector, prop) => {
      const el = this.container.querySelector(selector);
      if (el) {
        el.addEventListener('change', (e) => {
          this[prop] = e.target.checked;
          if (this.query.trim()) this.executeSearch();
        });
      }
    };
    bindScope('#scope-scripts', 'scopeScripts');
    bindScope('#scope-testdata', 'scopeTestdata');
    bindScope('#scope-scenarios', 'scopeScenarios');
    bindScope('#scope-sla', 'scopeSla');

    // 5. Include / Exclude Inputs
    const incInput = this.container.querySelector('#input-include-pattern');
    if (incInput) {
      incInput.addEventListener('change', (e) => {
        this.includePattern = e.target.value;
        if (this.query.trim()) this.executeSearch();
      });
      incInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          this.includePattern = e.target.value;
          this.executeSearch();
        }
      });
    }

    const excInput = this.container.querySelector('#input-exclude-pattern');
    if (excInput) {
      excInput.addEventListener('change', (e) => {
        this.excludePattern = e.target.value;
        if (this.query.trim()) this.executeSearch();
      });
      excInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          this.excludePattern = e.target.value;
          this.executeSearch();
        }
      });
    }

    // 6. Header Buttons
    const refreshBtn = this.container.querySelector('#btn-search-refresh');
    if (refreshBtn) refreshBtn.addEventListener('click', () => this.executeSearch());

    const clearBtn = this.container.querySelector('#btn-search-clear');
    if (clearBtn) clearBtn.addEventListener('click', () => this.clearSearch());

    const collapseAllBtn = this.container.querySelector('#btn-search-toggle-collapse');
    if (collapseAllBtn) collapseAllBtn.addEventListener('click', () => this.toggleAllCollapse());

    // 7. Result Events (Header + Matches)
    this.attachResultEvents();

    // 8. Sidebar Splitter Drag & Drop (User Rule 4)
    const splitter = this.container.querySelector('#search-sidebar-splitter');
    if (splitter) {
      splitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = this.sidebarWidth;

        const onMouseMove = (moveEv) => {
          const newWidth = Math.max(240, Math.min(700, startWidth + (moveEv.clientX - startX)));
          this.sidebarWidth = newWidth;
          this.container.style.width = `${newWidth}px`;
        };

        const onMouseUp = () => {
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      });
    }
  }
}
