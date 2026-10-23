/**
 * loadtest_controller_view.js
 * Controller für das Lasttest-Szenario Studio & Ausführungs-Steuerung.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (User Rule 1).
 *
 * Beachtet strikt User Rule 4 (Styleguide):
 *   - 4-Bereiche-Architektur (Tree links, Editor Mitte, Inspector rechts, Log unten)
 *   - Dynamische Splitter (Sidebar-Splitter und Inspector-Splitter)
 *   - Neutrale Teilbereichs-Header, immer etwas dunkler als die Inhalte
 *   - Minimalismus & hoher barrierefreier Kontrast
 */

import {
  renderLoadtestControllerSidebarTemplate,
  renderLoadtestControllerMainTemplate
} from './loadtest_controller_view.template.js?v=20261022f';

import { loadtestScenarioActionsMixin } from './loadtest_scenario_actions.js?v=20261022f';
import { loadtestStageMetricsMixin } from './loadtest_stage_metrics.js?v=20261022f';
import { loadtestSaveRunMixin } from './loadtest_save_run.js?v=20261022f';
import { loadtestCurveSingleMixin } from './loadtest_curve_single.js?v=20261022f';
import { loadtestCurveMultiMixin } from './loadtest_curve_multi.js?v=20261022f';
import { loadtestEventsMixin } from './loadtest_events.js?v=20261022f';
import { loadtestReleaseMixin } from './loadtest_release.js?v=20261022f';

export class LoadtestControllerView {
  constructor() {
    this.mainContainer = null;
    this.sidebarContainer = null;

    // State
    this.activeProject = null;
    this.currentUser = null;
    this.scenarios = [];
    this.selectedScenarioId = null;
    this.activeScenario = null;
    this.activeTab = 'profile'; // 'profile', 'curve', 'scripts', 'agents', 'slas'
    this.capacityPreview = null;
    this.scripts = [];
    this.agents = [];
    this.slas = [];
    this.releases = [];
    this.selectedReleaseId = null;

    // UI & Splitter State
    this.searchQuery = '';
    this.curveScope = 'all';
    this.hiddenScriptCurveIds = new Set();
    this.selectedScriptCurveId = null;
    this.sidebarWidth = parseInt(localStorage.getItem('luprunner_controller_sidebar_width') || '280', 10);
    this.inspectorWidth = parseInt(localStorage.getItem('luprunner_controller_inspector_width') || '320', 10);
    this.isInspectorOpen = true;
    this.presetsExpanded = true;
    this.scenariosExpanded = true;
    this.isSaving = false;
    this.isRunning = false;
    this.isLoadingCapacity = false;
    this.isLoading = false;

    // Automatische Synchronisation mit Projekt & Explorer
    window.addEventListener('luprunner:script_created', () => this.loadData());
    window.addEventListener('luprunner:script_deleted', (e) => {
      const deletedId = e.detail?.scriptId;
      if (deletedId) {
        this.scenarios.forEach(scen => {
          if (scen.scripts_distribution && Array.isArray(scen.scripts_distribution)) {
            scen.scripts_distribution = scen.scripts_distribution.filter(d => d.script_id !== deletedId);
          }
        });
      }
      this.loadData();
    });
    window.addEventListener('luprunner:scripts_updated', () => this.loadData());
    window.addEventListener('luprunner:release_created', (e) => {
      if (e.detail?.release) {
        this.selectedReleaseId = e.detail.release.id;
      }
      this.loadData();
    });
    window.addEventListener('luprunner:project_changed', (e) => {
      if (e.detail?.project) {
        this.setProject(e.detail.project);
      }
    });
  }

  mount(mainContainer, sidebarContainer) {
    this.mainContainer = mainContainer;
    this.sidebarContainer = sidebarContainer;
    this.loadData();
  }

  setProject(project) {
    const isDifferent = !this.activeProject || !project || this.activeProject.id !== project.id;
    this.activeProject = project;
    if (isDifferent) {
      this.scenarios = [];
      this.selectedScenarioId = null;
      this.activeScenario = null;
    }
    if (this.mainContainer && this.sidebarContainer) {
      this.loadData();
    }
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  _getHeaders() {
    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async loadData() {
    if (!this.activeProject) {
      // Versuche das erste Projekt aus der API zu laden
      try {
        const pRes = await fetch('/api/v1/projects', { headers: this._getHeaders() });
        if (pRes.ok) {
          const projs = await pRes.json();
          if (projs && projs.length > 0) {
            this.activeProject = projs[0];
          }
        }
      } catch (e) {
        console.error('[Controller] Fehler beim Laden der Projekte:', e);
      }
    }

    this.isLoading = true;
    try {
      const projId = this.activeProject?.id;
      const scenUrl = projId ? `/api/v1/loadtest/projects/${projId}/scenarios` : `/api/v1/loadtest/scenarios`;
      const projUrl = projId ? `/api/v1/projects/${projId}` : null;
      const slasUrl = projId ? `/api/v1/projects/${projId}/slas` : `/api/v1/slas`;
      const releasesUrl = projId ? `/api/v1/projects/${projId}/releases` : null;

      const fetches = [
        fetch(scenUrl, { headers: this._getHeaders() }),
        fetch('/api/v1/cluster/agents', { headers: this._getHeaders() }),
        fetch(slasUrl, { headers: this._getHeaders() })
      ];
      if (projUrl) {
        fetches.push(fetch(projUrl, { headers: this._getHeaders() }));
      }
      if (releasesUrl) {
        fetches.push(fetch(releasesUrl, { headers: this._getHeaders() }));
      }

      const results = await Promise.all(fetches);
      const scenRes = results[0];
      const agentsRes = results[1];
      const slasRes = results[2];
      const scriptsRes = projUrl ? results[3] : null;
      const releasesRes = releasesUrl ? results[results.length - 1] : null;

      if (scenRes.ok) {
        this.scenarios = await scenRes.json();
      }

      if (releasesRes && releasesRes.ok) {
        this.releases = await releasesRes.json();
      } else {
        this.releases = [];
      }

      // SPoT (Single Point of Truth):
      // Falls Release-Snapshots existieren: Ausschließlich freigegebene Skripte aus dem gewählten Release
      if (this.releases && this.releases.length > 0) {
        if (!this.selectedReleaseId || !this.releases.some(r => r.id === this.selectedReleaseId)) {
          this.selectedReleaseId = this.releases[0].id;
        }
        this._syncScriptsFromRelease();
      } else if (scriptsRes && scriptsRes.ok) {
        // Fallback: Entwurfsmodus aus dem Projekt (STRIKT gefiltert, dedupliziert, keine HARs)
        this.selectedReleaseId = null;
        const pData = await scriptsRes.json();
        const folderMap = new Map();
        const mapFolders = (folders) => {
          (folders || []).forEach(f => {
            folderMap.set(f.id, f);
            mapFolders(f.subfolders);
          });
        };
        mapFolders(pData.folders);

        const seenIds = new Set();
        const candidateScripts = [];

        // 1. Root & Projekt-Skripte
        (pData.scripts || []).forEach(sc => {
          if (!seenIds.has(sc.id)) {
            seenIds.add(sc.id);
            candidateScripts.push(sc);
          }
        });

        // 2. Skripte aus Ordnern (dedupliziert)
        const scanFolderScripts = (folders) => {
          (folders || []).forEach(f => {
            (f.scripts || []).forEach(sc => {
              if (!seenIds.has(sc.id)) {
                seenIds.add(sc.id);
                candidateScripts.push(sc);
              }
            });
            scanFolderScripts(f.subfolders);
          });
        };
        scanFolderScripts(pData.folders);

        // 3. Strikt filtern: Nur lauffähige Skripte (.js, .ts, .jmx), absolut keine HARs, keine recordings
        this.scripts = candidateScripts.filter(sc => {
          const name = (sc.name || '').toLowerCase();
          const isExecutable = name.endsWith('.js') || name.endsWith('.ts') || name.endsWith('.jmx');
          const isCompanion = name.endsWith('.har') || name.endsWith('.recipe.json') || name.endsWith('.events.json') || name.endsWith('.manifest.json');
          if (!isExecutable || isCompanion) return false;

          // Ordner prüfen: Liegt das Skript im recordings-Ordner?
          if (sc.folder_id && folderMap.has(sc.folder_id)) {
            const folder = folderMap.get(sc.folder_id);
            if ((folder.name || '').toLowerCase() === 'recordings') {
              return false;
            }
          }
          return true;
        }).map(sc => {
          let folderName = 'Skripte';
          if (sc.folder_id && folderMap.has(sc.folder_id)) {
            folderName = folderMap.get(sc.folder_id).name;
          }
          return {
            ...sc,
            folder_name: folderName,
            subfolder: sc.subfolder || (sc.folder_id ? folderName : 'Skripte')
          };
        });

        // Szenarien von verwaisten/gelöschten Skript-Referenzen bereinigen
        const validScriptIds = new Set(this.scripts.map(s => s.id));
        this.scenarios.forEach(scen => {
          if (scen.scripts_distribution && Array.isArray(scen.scripts_distribution)) {
            scen.scripts_distribution = scen.scripts_distribution.filter(d => validScriptIds.has(d.script_id));
          }
        });
      } else {
        this.selectedReleaseId = null;
        this.scripts = [];
      }

      if (agentsRes.ok) {
        this.agents = await agentsRes.json();
      }

      if (slasRes.ok) {
        this.slas = await slasRes.json();
      }

      // Wenn noch keine Szenarien existieren, erstelle automatisch ein Standard-Szenario
      if (this.scenarios.length === 0) {
        await this.createDefaultScenario();
      } else {
        if (!this.selectedScenarioId || !this.scenarios.some(s => s.id === this.selectedScenarioId)) {
          this.selectScenario(this.scenarios[0].id, false);
        } else {
          this.selectScenario(this.selectedScenarioId, false);
        }
      }

      // Kapazitätsrechner abrufen
      await this.fetchCapacityPreview();
    } catch (err) {
      console.error('[Controller] Fehler beim Laden der Szenario-Daten:', err);
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  updateInspectorDom() {
    this.render();
  }

  render() {
    // 1. Speichere Scroll-Positionen und fokussiertes Element vor dem Re-Render
    const mainScrollEl = this.mainContainer?.querySelector('#loadtest-main-scroll-container');
    const prevMainScrollTop = mainScrollEl ? mainScrollEl.scrollTop : 0;
    const prevMainScrollLeft = mainScrollEl ? mainScrollEl.scrollLeft : 0;

    const sidebarScrollEl = this.sidebarContainer?.querySelector('#loadtest-sidebar-scroll-container');
    const prevSidebarScrollTop = sidebarScrollEl ? sidebarScrollEl.scrollTop : 0;

    const inspectorScrollEl = this.mainContainer?.querySelector('#loadtest-inspector-scroll-container');
    const prevInspectorScrollTop = inspectorScrollEl ? inspectorScrollEl.scrollTop : 0;

    const activeEl = document.activeElement;
    let focusedInfo = null;
    if (activeEl && this.mainContainer?.contains(activeEl)) {
      focusedInfo = {
        id: activeEl.id || null,
        scriptId: activeEl.getAttribute('data-script-id') || null,
        className: activeEl.className || null,
        selectionStart: activeEl.selectionStart,
        selectionEnd: activeEl.selectionEnd
      };
    }

    if (this.sidebarContainer) {
      this.sidebarContainer.style.width = `${this.sidebarWidth}px`;
      this.sidebarContainer.style.position = 'relative';
      this.sidebarContainer.innerHTML = renderLoadtestControllerSidebarTemplate({
        scenarios: this.scenarios,
        selectedScenarioId: this.selectedScenarioId,
        searchQuery: this.searchQuery,
        activeProject: this.activeProject,
        presetsExpanded: this.presetsExpanded,
        scenariosExpanded: this.scenariosExpanded
      });
      this.attachSidebarEvents();
    }

    if (this.mainContainer) {
      this.mainContainer.innerHTML = renderLoadtestControllerMainTemplate({
        scenario: this.activeScenario,
        activeTab: this.activeTab,
        capacityPreview: this.capacityPreview,
        scripts: this.scripts,
        agents: this.agents,
        slas: this.slas,
        releases: this.releases,
        selectedReleaseId: this.selectedReleaseId,
        activeProject: this.activeProject,
        isSaving: this.isSaving,
        isRunning: this.isRunning,
        isInspectorOpen: this.isInspectorOpen,
        inspectorWidth: this.inspectorWidth,
        isLoadingCapacity: this.isLoadingCapacity,
        curveScope: this.curveScope,
        hiddenScriptIds: this.hiddenScriptCurveIds,
        selectedScriptCurveId: this.selectedScriptCurveId
      });
      this.attachMainEvents();
    }

    // 2. Stelle Scroll-Positionen sofort wieder her
    const newMainScrollEl = this.mainContainer?.querySelector('#loadtest-main-scroll-container');
    if (newMainScrollEl) {
      newMainScrollEl.scrollTop = prevMainScrollTop;
      newMainScrollEl.scrollLeft = prevMainScrollLeft;
    }

    const newSidebarScrollEl = this.sidebarContainer?.querySelector('#loadtest-sidebar-scroll-container');
    if (newSidebarScrollEl) {
      newSidebarScrollEl.scrollTop = prevSidebarScrollTop;
    }

    const newInspectorScrollEl = this.mainContainer?.querySelector('#loadtest-inspector-scroll-container');
    if (newInspectorScrollEl) {
      newInspectorScrollEl.scrollTop = prevInspectorScrollTop;
    }

    // 3. Stelle Fokus und Cursorposition wieder her
    if (focusedInfo) {
      let targetInput = null;
      if (focusedInfo.id) {
        targetInput = this.mainContainer?.querySelector(`#${focusedInfo.id}`);
      } else if (focusedInfo.scriptId && focusedInfo.className) {
        const firstClass = focusedInfo.className.trim().split(/\s+/)[0];
        targetInput = this.mainContainer?.querySelector(`.${firstClass}[data-script-id="${focusedInfo.scriptId}"]`);
      }
      if (targetInput && typeof targetInput.focus === 'function') {
        targetInput.focus();
        if (typeof focusedInfo.selectionStart === 'number' && typeof targetInput.setSelectionRange === 'function') {
          try {
            targetInput.setSelectionRange(focusedInfo.selectionStart, focusedInfo.selectionEnd);
          } catch (_) {}
        }
      }
    }

    if (window.lucide) {
      window.lucide.createIcons();
    }
  }
}

Object.assign(
  LoadtestControllerView.prototype,
  loadtestScenarioActionsMixin,
  loadtestStageMetricsMixin,
  loadtestSaveRunMixin,
  loadtestCurveSingleMixin,
  loadtestCurveMultiMixin,
  loadtestEventsMixin,
  loadtestReleaseMixin
);
