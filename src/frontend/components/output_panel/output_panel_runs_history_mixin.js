/**
 * output_panel_runs_history_mixin.js
 * Mixin für OutputPanel: Läufe & Reports-Tab mit Filterung.
 * Lädt Testläufe vom Backend (GET /api/v1/runs) und rendert die Tabelle.
 */

import { apiFetch } from '../../services/api_client.js';
import { renderRunsTabTemplate } from './runs_tab.template.js';

export const outputPanelRunsHistoryMixin = {
  /** Öffnet den Läufe-Tab und lädt die Daten. */
  openRunsTab() {
    this.isCollapsed = false;
    this.activeTab = 'runs';
    if (!this.runsState) this._initRunsState();
    this.loadRuns();
    this.render();
  },

  _initRunsState() {
    this.runsState = {
      runs: [],
      projects: [],
      scripts: [],
      filters: {
        projectId: '',
        scriptId: '',
        status: '',
        dateFrom: '',
        dateTo: '',
        search: ''
      },
      isLoading: false,
      error: null,
      selectedRunId: null,
      totalCount: 0
    };
  },

  /** Lädt die Projekt- und Skript-Listen für die Filter-Dropdowns. */
  async loadRunsFilterOptions() {
    if (!this.runsState) this._initRunsState();
    try {
      const projRes = await apiFetch('/api/v1/projects');
      if (projRes.ok) {
        this.runsState.projects = await projRes.json();
      }
    } catch (e) {
      // Projekte nicht kritisch für die Runs-Anzeige
    }
    // Skripte des ausgewaehlten Projekts laden (Ueber Project-Detail-Endpoint)
    if (this.runsState.filters.projectId) {
      try {
        const projRes = await apiFetch(`/api/v1/projects/${this.runsState.filters.projectId}`);
        if (projRes.ok) {
          const data = await projRes.json();
          this.runsState.scripts = data.scripts || [];
        }
      } catch (e) { /* ignorieren */ }
    } else {
      this.runsState.scripts = [];
    }
  },

  /** Lädt die Runs-Liste mit den aktuellen Filtern. */
  async loadRuns() {
    if (!this.runsState) this._initRunsState();
    this.runsState.isLoading = true;
    this.runsState.error = null;
    this.render();

    const f = this.runsState.filters;
    const params = new URLSearchParams();
    if (f.projectId) params.set('project_id', f.projectId);
    if (f.scriptId) params.set('script_id', f.scriptId);
    if (f.status) params.set('status', f.status);
    if (f.dateFrom) params.set('date_from', new Date(f.dateFrom).toISOString());
    if (f.dateTo) params.set('date_to', new Date(f.dateTo).toISOString());
    params.set('limit', '200');

    try {
      const url = `/api/v1/runs${params.toString() ? '?' + params.toString() : ''}`;
      const res = await apiFetch(url);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }
      let runs = await res.json();
      this.runsState.totalCount = runs.length;

      // Client-seitige Suche nach Szenario/Projekt-Name
      if (f.search) {
        const q = f.search.toLowerCase();
        runs = runs.filter(r =>
          (r.scenario_name || '').toLowerCase().includes(q) ||
          (r.project_name || '').toLowerCase().includes(q) ||
          (r.script_name || '').toLowerCase().includes(q)
        );
      }
      this.runsState.runs = runs;
    } catch (e) {
      this.runsState.error = e.message;
      this.runsState.runs = [];
    } finally {
      this.runsState.isLoading = false;
      this.render();
    }
  },

  /** Setzt einen Filter-Wert und lädt neu. */
  setRunsFilter(key, value) {
    if (!this.runsState) this._initRunsState();
    this.runsState.filters[key] = value;

    // Bei Projekt-Wechsel Skripte neu laden und Skript-Filter zurücksetzen
    if (key === 'projectId') {
      this.runsState.filters.scriptId = '';
      this.loadRunsFilterOptions().then(() => this.loadRuns());
      return;
    }
    this.loadRuns();
  },

  /** Setzt die Suche (mit Debounce). */
  setRunsSearch(value) {
    if (!this.runsState) this._initRunsState();
    this.runsState.filters.search = value;
    if (this._runsSearchTimer) clearTimeout(this._runsSearchTimer);
    this._runsSearchTimer = setTimeout(() => this.loadRuns(), 300);
  },

  /** Setzt alle Filter zurück. */
  resetRunsFilters() {
    if (!this.runsState) this._initRunsState();
    this.runsState.filters = {
      projectId: '', scriptId: '', status: '', dateFrom: '', dateTo: '', search: ''
    };
    this.runsState.scripts = [];
    this.loadRuns();
  },

  /** Rendert den Läufe-Tab-Inhalt. */
  renderRunsTab() {
    if (!this.runsState) this._initRunsState();
    return renderRunsTabTemplate({
      runs: this.runsState.runs,
      projects: this.runsState.projects,
      scripts: this.runsState.scripts,
      filters: this.runsState.filters,
      isLoading: this.runsState.isLoading,
      error: this.runsState.error,
      selectedRunId: this.runsState.selectedRunId,
      totalCount: this.runsState.totalCount
    });
  }
};
