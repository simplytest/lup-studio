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
} from './loadtest_controller_view.template.js?v=20261018g';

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

  async createDefaultScenario() {
    try {
      const payload = {
        name: 'Baseline Benchmark (Standard)',
        description: 'Vorkonfigurierter Lasttest mit 100 VUs über 15 Minuten zur Benchmark-Messung.',
        test_type: 'baseline',
        workload_type: 'vus',
        target_vus: 100,
        target_tps: 50,
        duration_minutes: 15,
        scripts_distribution: this.scripts.slice(0, 3).map((sc, i, arr) => ({
          script_id: sc.id,
          script_name: sc.name,
          weight_percent: Math.round(100 / arr.length),
          pacing_seconds: '1s'
        })),
        sla_class_ids: this.slas.map(s => s.id),
        agent_allocation_mode: 'auto',
        circuit_breaker: {
          max_error_rate_pct: 10,
          max_p95_ms: 5000,
          time_window_seconds: 30,
          abort_on_agent_failure: true
        }
      };

      const projId = this.activeProject?.id;
      const url = projId 
        ? `/api/v1/loadtest/projects/${projId}/scenarios` 
        : `/api/v1/loadtest/scenarios`;

      const res = await fetch(url, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const created = await res.json();
        this.scenarios.push(created);
        this.selectScenario(created.id, false);
      }
    } catch (e) {
      console.error('[Controller] Fehler beim Anlegen des Standard-Szenarios:', e);
    }
  }

  selectScenario(scenarioId, doRender = true) {
    this.selectedScenarioId = scenarioId;
    this.activeScenario = this.scenarios.find(s => s.id === scenarioId) || null;
    if (this.activeScenario && this.activeScenario.stages) {
      const arr = this.activeScenario.stages;
      arr.forEach((st, i) => {
        if (st.target_vus === undefined) {
          st.target_vus = st.target !== undefined ? (parseInt(st.target, 10) || 0) : 0;
        }
        if (st.duration_seconds === undefined) {
          st.duration_seconds = this.parseDurationSec(st.duration_str || st.duration || '2m');
        }
        if (!st.duration_str) {
          st.duration_str = this.formatDuration(st.duration_seconds);
        }
        if (!st.ramp_type) {
          const isTeardown = (st.target_vus === 0 && i === arr.length - 1);
          st.ramp_type = isTeardown ? 'ramp-down' : (i === 0 ? 'ramp-up' : 'steady-state');
        }
      });
    }
    if (doRender) {
      this.render();
    }
  }

  async createNewScenario(presetType = 'baseline') {
    try {
      const count = this.scenarios.length + 1;
      let targetVus = 100;
      let durationMin = 15;
      let workloadType = 'vus';
      let title = `Neues Szenario ${count}`;

      if (presetType === 'smoke') {
        targetVus = 5;
        durationMin = 2;
        title = `Smoke Test ${count}`;
      } else if (presetType === 'stress') {
        targetVus = 500;
        durationMin = 30;
        title = `Stress Test ${count}`;
      } else if (presetType === 'spike') {
        targetVus = 1000;
        durationMin = 10;
        title = `Spike Test ${count}`;
      } else if (presetType === 'soak') {
        targetVus = 200;
        durationMin = 60;
        title = `Soak Test ${count}`;
      } else if (presetType === 'tps') {
        targetVus = 500;
        durationMin = 15;
        workloadType = 'tps';
        title = `Arrival Rate TPS ${count}`;
      } else if (presetType === 'custom') {
        targetVus = 50;
        durationMin = 10;
        title = `Custom Szenario ${count}`;
      } else {
        title = `Baseline Benchmark ${count}`;
      }

      // Vorkonfigurierte Stufen vom Backend abrufen
      let defaultStages = [];
      try {
        const presRes = await fetch(`/api/v1/loadtest/presets/${presetType}?target_vus=${targetVus}&duration_minutes=${durationMin}`);
        if (presRes.ok) {
          const presData = await presRes.json();
          defaultStages = presData.stages || [];
        }
      } catch (err) {
        console.warn('[Controller] Preset API nicht erreichbar, nutze Fallback', err);
      }

      const payload = {
        name: title,
        description: `Vorkonfiguriertes Profil: ${presetType.toUpperCase()}`,
        test_type: presetType,
        workload_type: workloadType,
        target_vus: targetVus,
        target_tps: workloadType === 'tps' ? targetVus : 50,
        duration_minutes: durationMin,
        stages: defaultStages,
        scripts_distribution: this.scripts.length > 0 ? [{
          script_id: this.scripts[0].id,
          script_name: this.scripts[0].name,
          weight_percent: 100,
          pacing_seconds: '1s'
        }] : [],
        sla_class_ids: this.slas.map(s => s.id),
        agent_allocation_mode: 'auto',
        circuit_breaker: {
          max_error_rate_pct: 10,
          max_p95_ms: 5000,
          time_window_seconds: 30,
          abort_on_agent_failure: true
        }
      };

      const projId = this.activeProject?.id;
      const url = projId 
        ? `/api/v1/loadtest/projects/${projId}/scenarios` 
        : `/api/v1/loadtest/scenarios`;

      let res = await fetch(url, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify(payload)
      });

      // Fallback falls URL mit projId fehlgeschlagen ist
      if (!res.ok && projId) {
        res = await fetch('/api/v1/loadtest/scenarios', {
          method: 'POST',
          headers: this._getHeaders(),
          body: JSON.stringify(payload)
        });
      }

      if (res.ok) {
        const created = await res.json();
        this.scenarios.unshift(created);
        this.selectScenario(created.id, true);
        await this.fetchCapacityPreview();
      } else {
        const err = await res.text();
        console.error('[Controller] Fehler beim Erstellen des Szenarios:', res.status, err);
      }
    } catch (e) {
      console.error('[Controller] Fehler beim Erstellen des Szenarios:', e);
    }
  }

  async duplicateScenario(scenarioId) {
    if (!scenarioId) return;
    const scen = this.scenarios.find(s => s.id === scenarioId);
    if (!scen) return;

    try {
      const payload = {
        name: `${scen.name} (Kopie)`,
        description: scen.description || '',
        test_type: scen.test_type,
        workload_type: scen.workload_type,
        target_vus: scen.target_vus,
        target_tps: scen.target_tps,
        duration_minutes: scen.duration_minutes,
        stages: scen.stages || [],
        scripts_distribution: scen.scripts_distribution || [],
        sla_class_ids: scen.sla_class_ids || [],
        agent_allocation_mode: scen.agent_allocation_mode || 'auto',
        circuit_breaker: scen.circuit_breaker || {}
      };

      const projId = this.activeProject?.id;
      const url = projId 
        ? `/api/v1/loadtest/projects/${projId}/scenarios` 
        : `/api/v1/loadtest/scenarios`;

      let res = await fetch(url, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify(payload)
      });

      if (!res.ok && projId) {
        res = await fetch('/api/v1/loadtest/scenarios', {
          method: 'POST',
          headers: this._getHeaders(),
          body: JSON.stringify(payload)
        });
      }

      if (res.ok) {
        const created = await res.json();
        this.scenarios.unshift(created);
        this.selectScenario(created.id, true);
        await this.fetchCapacityPreview();
      } else {
        const err = await res.text();
        console.error('[Controller] Fehler beim Duplizieren des Szenarios:', res.status, err);
      }
    } catch (e) {
      console.error('[Controller] Fehler beim Duplizieren des Szenarios:', e);
    }
  }

  async deleteScenario(scenarioId) {
    if (!scenarioId) return;
    const scen = this.scenarios.find(s => s.id === scenarioId);
    const name = scen ? scen.name : 'dieses Szenario';

    if (!confirm(`Möchten Sie das Lasttest-Szenario "${name}" wirklich unwiderruflich löschen?`)) {
      return;
    }

    try {
      const projId = this.activeProject?.id;
      const url = projId 
        ? `/api/v1/loadtest/projects/${projId}/scenarios/${scenarioId}` 
        : `/api/v1/loadtest/scenarios/${scenarioId}`;

      const res = await fetch(url, {
        method: 'DELETE',
        headers: this._getHeaders()
      });

      if (res.ok) {
        this.scenarios = this.scenarios.filter(s => s.id !== scenarioId);
        if (this.selectedScenarioId === scenarioId) {
          this.selectedScenarioId = this.scenarios.length > 0 ? this.scenarios[0].id : null;
          this.activeScenario = this.selectedScenarioId ? this.scenarios[0] : null;
        }
        this.render();
      }
    } catch (e) {
      console.error('[Controller] Fehler beim Löschen des Szenarios:', e);
    }
  }

  async applyPreset(presetType) {
    if (!this.activeScenario) return;
    try {
      const targetVus = this.activeScenario.target_vus || 100;
      const durationMin = this.activeScenario.duration_minutes || 15;

      const res = await fetch(`/api/v1/loadtest/presets/${presetType}?target_vus=${targetVus}&duration_minutes=${durationMin}`);
      if (res.ok) {
        const data = await res.json();
        this.activeScenario.stages = (data.stages || []).map((st, i, arr) => {
          const vus = st.target_vus !== undefined ? st.target_vus : (st.target !== undefined ? st.target : 0);
          const numVus = parseInt(vus, 10) || 0;
          const sec = st.duration_seconds || this.parseDurationSec(st.duration || '2m');
          const isTeardown = (numVus === 0 && i === arr.length - 1);
          return {
            target_vus: numVus,
            duration_seconds: sec,
            duration_str: st.duration || this.formatDuration(sec),
            ramp_type: st.ramp_type || (isTeardown ? 'ramp-down' : (i === 0 ? 'ramp-up' : 'steady-state')),
            description: st.description || (isTeardown ? 'Teardown (Abkühlphase)' : `Stufe ${i + 1}`)
          };
        });
        
        // Typische Parameter für das Muster anpassen
        if (presetType === 'smoke') {
          this.activeScenario.target_vus = 5;
          this.activeScenario.duration_minutes = 2;
        } else if (presetType === 'spike') {
          this.activeScenario.target_vus = Math.max(targetVus, 500);
          this.activeScenario.duration_minutes = 10;
        } else if (presetType === 'soak') {
          this.activeScenario.duration_minutes = 60;
        } else if (presetType === 'tps') {
          this.activeScenario.workload_type = 'tps';
          this.activeScenario.target_tps = 100;
        }

        this.render();
        await this.fetchCapacityPreview();
      }
    } catch (e) {
      console.error('[Controller] Fehler beim Anwenden des Presets:', e);
    }
  }

  parseDurationSec(val) {
    if (typeof val === 'number' && !isNaN(val) && val > 0) return val;
    if (!val) return 60;
    const s = String(val).trim().toLowerCase();
    if (s.endsWith('s')) return parseInt(s, 10) || 60;
    if (s.endsWith('m')) return (parseInt(s, 10) || 1) * 60;
    if (s.endsWith('h')) return (parseInt(s, 10) || 1) * 3600;
    return parseInt(s, 10) || 60;
  }

  formatDuration(sec) {
    if (!sec || sec <= 0) return '0s';
    if (sec < 60) return `${sec}s`;
    if (sec % 60 === 0) return `${sec / 60}m`;
    const m = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${m}m ${rem}s`;
  }

  _getActiveStages() {
    if (!this.activeScenario) return [];
    if (this.curveScope === 'all') {
      if (!this.activeScenario.stages) this.activeScenario.stages = [];
      return this.activeScenario.stages;
    }
    const dist = (this.activeScenario.scripts_distribution || []).find(d => d.script_id === this.curveScope);
    if (!dist) {
      if (!this.activeScenario.stages) this.activeScenario.stages = [];
      return this.activeScenario.stages;
    }
    if (!dist.stages || dist.stages.length === 0) {
      const totalVus = this.activeScenario.target_vus || 100;
      const scriptEffectiveVus = this._getScriptEffectiveVus(dist);
      const ratio = totalVus > 0 ? (scriptEffectiveVus / totalVus) : 1;
      dist.stages = (this.activeScenario.stages || []).map(s => ({
        ...s,
        target_vus: Math.round((s.target_vus || 0) * ratio)
      }));
    }
    return dist.stages;
  }

  _getScriptEffectiveVus(distItem) {
    if (!distItem) return 0;
    const mode = distItem.allocation_mode || 'percent';
    if (mode === 'absolute') {
      return parseInt(distItem.target_vus, 10) || 0;
    }
    const distList = this.activeScenario?.scripts_distribution || [];
    let absTotal = 0;
    distList.forEach(d => {
      if ((d.allocation_mode || 'percent') === 'absolute') {
        absTotal += (parseInt(d.target_vus, 10) || 0);
      }
    });
    const target = this.activeScenario?.target_vus || 100;
    const remaining = Math.max(0, target - absTotal);
    const weight = parseFloat(distItem.weight_percent) || 0;
    return Math.round(remaining * (weight / 100));
  }

  _recomputeGlobalSumStages() {
    if (!this.activeScenario) return;
    const distList = this.activeScenario.scripts_distribution || [];
    if (distList.length === 0) return;

    const baseStages = this.activeScenario.stages || [];
    if (baseStages.length === 0) return;

    baseStages.forEach((st, idx) => {
      let sumAtStage = 0;
      distList.forEach(d => {
        if (d.stages && d.stages[idx]) {
          sumAtStage += (parseInt(d.stages[idx].target_vus, 10) || 0);
        } else {
          const scriptVus = this._getScriptEffectiveVus(d);
          const ratio = (this.activeScenario.target_vus || 100) > 0 
            ? (scriptVus / (this.activeScenario.target_vus || 100)) 
            : 0;
          sumAtStage += Math.round((st.target_vus || 0) * ratio);
        }
      });
      st.target_vus = sumAtStage;
    });

    const peak = baseStages.reduce((m, s) => Math.max(m, s.target_vus || 0), 0);
    if (peak > 0) this.activeScenario.target_vus = peak;
  }

  addStage() {
    if (!this.activeScenario) return;
    const stages = this._getActiveStages();

    const num = stages.length + 1;
    const lastTarget = num > 1 ? (stages[num - 2].target_vus || 50) : 50;

    stages.push({
      stage_number: num,
      target_vus: lastTarget,
      duration_seconds: 300,
      duration_str: '5m',
      ramp_type: 'steady-state',
      description: `Haltephase Stufe ${num}`
    });

    if (this.curveScope !== 'all') {
      this._recomputeGlobalSumStages();
    }

    this.render();
    this.fetchCapacityPreview();
  }

  addTeardownStage() {
    if (!this.activeScenario) return;
    const stages = this._getActiveStages();

    const num = stages.length + 1;
    stages.push({
      stage_number: num,
      target_vus: 0,
      duration_seconds: 120,
      duration_str: '2m',
      ramp_type: 'ramp-down',
      description: 'Teardown (Abkühlphase)'
    });

    if (this.curveScope !== 'all') {
      this._recomputeGlobalSumStages();
    }

    this.render();
    this.fetchCapacityPreview();
  }

  removeStage(index) {
    if (!this.activeScenario) return;
    const stages = this._getActiveStages();
    stages.splice(index, 1);

    if (this.curveScope !== 'all') {
      this._recomputeGlobalSumStages();
    }

    this.render();
    this.fetchCapacityPreview();
  }

  updateStage(index, field, value) {
    if (!this.activeScenario) return;
    const stages = this._getActiveStages();
    if (!stages[index]) return;
    const stage = stages[index];

    if (field === 'target_vus') {
      stage.target_vus = parseInt(value, 10) || 0;
    } else if (field === 'duration_str') {
      stage.duration_str = value;
      stage.duration_seconds = this.parseDurationSec(value);
    } else if (field === 'ramp_type') {
      stage.ramp_type = value;
      if (value === 'ramp-down') {
        stage.target_vus = 0;
      }
    } else if (field === 'description') {
      stage.description = value;
    }

    if (this.curveScope !== 'all') {
      this._recomputeGlobalSumStages();
    }

    // Graph & Kapazitätsvorschau aktualisieren
    this.render();
    this.fetchCapacityPreview();
  }

  toggleScript(scriptId, checked) {
    if (!this.activeScenario) return;
    if (!this.activeScenario.scripts_distribution) {
      this.activeScenario.scripts_distribution = [];
    }

    if (checked) {
      const script = this.scripts.find(s => s.id === scriptId);
      if (script && !this.activeScenario.scripts_distribution.some(d => d.script_id === scriptId)) {
        this.activeScenario.scripts_distribution.push({
          script_id: script.id,
          script_name: script.name,
          allocation_mode: 'percent',
          weight_percent: 0,
          target_vus: 20,
          pacing_seconds: '1s'
        });
      }
    } else {
      this.activeScenario.scripts_distribution = this.activeScenario.scripts_distribution.filter(
        d => d.script_id !== scriptId
      );
      if (this.curveScope === scriptId) {
        this.curveScope = 'all';
      }
    }

    this.balanceScriptWeights();
  }

  updateScriptWeight(scriptId, weight) {
    if (!this.activeScenario || !this.activeScenario.scripts_distribution) return;
    const item = this.activeScenario.scripts_distribution.find(d => d.script_id === scriptId);
    if (item) {
      item.weight_percent = Math.min(100, Math.max(0, parseFloat(weight) || 0));
    }
    this.render();
  }

  balanceScriptWeights() {
    if (!this.activeScenario || !this.activeScenario.scripts_distribution) return;
    const dist = this.activeScenario.scripts_distribution;
    const percentScripts = dist.filter(d => (d.allocation_mode || 'percent') === 'percent');
    if (percentScripts.length === 0) {
      this.render();
      return;
    }

    const share = Math.floor((100 / percentScripts.length) * 10) / 10;
    let remainder = Math.round((100 - (share * percentScripts.length)) * 10) / 10;

    percentScripts.forEach((d, idx) => {
      d.weight_percent = idx === 0 ? share + remainder : share;
    });

    this.render();
    this.fetchCapacityPreview();
  }

  toggleSla(slaId, checked) {
    if (!this.activeScenario) return;
    if (!this.activeScenario.sla_class_ids) this.activeScenario.sla_class_ids = [];

    if (checked) {
      if (!this.activeScenario.sla_class_ids.includes(slaId)) {
        this.activeScenario.sla_class_ids.push(slaId);
      }
    } else {
      this.activeScenario.sla_class_ids = this.activeScenario.sla_class_ids.filter(id => id !== slaId);
    }
  }

  async saveScenario() {
    if (!this.activeScenario) return;
    this.isSaving = true;
    this.render();

    try {
      const payload = {
        name: this.activeScenario.name,
        description: this.activeScenario.description,
        test_type: this.activeScenario.test_type,
        workload_type: this.activeScenario.workload_type,
        target_vus: parseInt(this.activeScenario.target_vus, 10) || 100,
        target_tps: parseInt(this.activeScenario.target_tps, 10) || 50,
        duration_minutes: parseInt(this.activeScenario.duration_minutes, 10) || 15,
        startup_duration: this.activeScenario.startup_duration || '2m',
        teardown_duration: this.activeScenario.teardown_duration || '2m',
        stages: this.activeScenario.stages || [],
        scripts_distribution: this.activeScenario.scripts_distribution || [],
        sla_class_ids: this.activeScenario.sla_class_ids || [],
        agent_allocation_mode: this.activeScenario.agent_allocation_mode || 'auto',
        circuit_breaker: this.activeScenario.circuit_breaker
      };

      const projId = this.activeProject?.id;
      const url = projId 
        ? `/api/v1/loadtest/projects/${projId}/scenarios/${this.activeScenario.id}` 
        : `/api/v1/loadtest/scenarios/${this.activeScenario.id}`;

      const res = await fetch(url, {
        method: 'PUT',
        headers: this._getHeaders(),
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const updated = await res.json();
        const idx = this.scenarios.findIndex(s => s.id === updated.id);
        if (idx !== -1) {
          this.scenarios[idx] = updated;
        }
        this.activeScenario = updated;
        await this.fetchCapacityPreview();
      }
    } catch (e) {
      console.error('[Controller] Fehler beim Speichern des Szenarios:', e);
    } finally {
      this.isSaving = false;
      this.render();
    }
  }

  async fetchCapacityPreview() {
    if (!this.activeScenario) return;
    this.isLoadingCapacity = true;

    try {
      const payload = {
        target_vus: parseInt(this.activeScenario.target_vus, 10) || 100,
        duration_minutes: parseInt(this.activeScenario.duration_minutes, 10) || 15,
        workload_type: this.activeScenario.workload_type || 'vus',
        scripts_distribution: this.activeScenario.scripts_distribution || [],
        agent_allocation_mode: this.activeScenario.agent_allocation_mode || 'auto'
      };

      const projId = this.activeProject?.id || (this.scenarios[0] && this.scenarios[0].project_id);
      if (!projId) {
        this.isLoadingCapacity = false;
        return;
      }

      const res = await fetch(`/api/v1/loadtest/projects/${projId}/capacity-preview`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        this.capacityPreview = await res.json();
      }
    } catch (e) {
      console.error('[Controller] Fehler bei Kapazitätsberechnung:', e);
    } finally {
      this.isLoadingCapacity = false;
      this.render();
    }
  }

  async startTestRun() {
    if (!this.activeScenario) return;
    const scen = this.activeScenario;
    const scriptsCount = (scen.scripts_distribution || []).length;

    if (scriptsCount === 0) {
      alert('Bitte wählen Sie im Tab "3. Workload & Skript-Mix" mindestens ein Skript für diesen Lasttest aus.');
      this.activeTab = 'scripts';
      this.render();
      return;
    }

    const confirmMsg = `Lasttest-Lauf vorbereiten und ausführen:\n\n` +
      `• Szenario: ${scen.name}\n` +
      `• Test-Muster: ${scen.test_type.toUpperCase()}\n` +
      `• Lastziel: ${scen.target_vus} ${scen.workload_type === 'tps' ? 'TPS' : 'VUs'}\n` +
      `• Geplante Dauer: ${scen.duration_minutes} Minuten\n` +
      `• Skripte im Mix: ${scriptsCount}\n\n` +
      `Möchten Sie den Lasttest jetzt auf dem Cluster starten? (Produktiv-DB :6380 wird vorab aufbereitet)`;

    if (!confirm(confirmMsg)) {
      return;
    }

    this.isRunning = true;
    this.render();

    // Event für Output Panel & App triggern
    window.dispatchEvent(new CustomEvent('loadtest:start-execution', {
      detail: {
        scenario: this.activeScenario,
        capacityPreview: this.capacityPreview,
        project: this.activeProject
      }
    }));

    setTimeout(() => {
      this.isRunning = false;
      this.render();
    }, 1500);
  }

  updateInspectorDom() {
    this.render();
  }

  render() {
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
        curveScope: this.curveScope
      });
      this.attachMainEvents();
    }

    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  updateSvgPathsInPlace(svg, stages, yMax, padLeft, padRight, padTop, graphWidth, graphHeight, isTps = false) {
    if (!svg || !stages || stages.length === 0) return;

    let totalSeconds = stages.reduce((acc, s) => acc + (parseInt(s.duration_seconds, 10) || 0), 0);
    if (totalSeconds <= 0) totalSeconds = 60;

    let currentSec = 0;
    const points = [
      { x: padLeft, y: padTop + graphHeight, vus: 0 }
    ];

    stages.forEach((st, idx) => {
      const sec = parseInt(st.duration_seconds, 10) || 0;
      const vus = parseInt(st.target_vus, 10) || 0;
      currentSec += sec;
      const x = padLeft + (currentSec / totalSeconds) * graphWidth;
      const y = padTop + graphHeight - (vus / yMax) * graphHeight;
      points.push({ x, y, vus, stage: idx });
    });

    const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaD = `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + graphHeight).toFixed(1)} L ${padLeft} ${(padTop + graphHeight).toFixed(1)} Z`;

    const linePath = svg.querySelector('#curve-line-path');
    if (linePath) linePath.setAttribute('d', pathD);

    const areaPath = svg.querySelector('#curve-area-path');
    if (areaPath) areaPath.setAttribute('d', areaD);

    const groups = svg.querySelectorAll('.curve-point-group');
    points.slice(1).forEach((p, idx) => {
      const g = groups[idx];
      if (g) {
        g.setAttribute('transform', `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
        const label = g.querySelector('.point-label');
        if (label) label.textContent = `${p.vus} ${isTps ? 'TPS' : 'VUs'}`;
      }
    });
  }

  initInteractiveCurve() {
    const svg = this.mainContainer?.querySelector('#loadtest-curve-svg');
    if (!svg || !this.activeScenario) return;

    const stages = this._getActiveStages();
    if (!stages || stages.length === 0) return;

    const padLeft = 60;
    const padRight = 30;
    const padTop = 25;
    const padBottom = 35;
    const width = 760;
    const height = 220;
    const graphWidth = width - padLeft - padRight;
    const graphHeight = height - padTop - padBottom;
    const isTps = this.activeScenario.workload_type === 'tps';

    stages.forEach((st, i) => {
      if (st.target_vus === undefined && st.target !== undefined) {
        st.target_vus = parseInt(st.target, 10) || 0;
      }
      if (st.duration_seconds === undefined) {
        st.duration_seconds = this.parseDurationSec(st.duration_str || st.duration || '2m');
      }
      if (!st.duration_str) {
        st.duration_str = this.formatDuration(st.duration_seconds);
      }
      if (!st.ramp_type) {
        const isTeardown = (st.target_vus === 0 && i === stages.length - 1);
        st.ramp_type = isTeardown ? 'ramp-down' : (i === 0 ? 'ramp-up' : 'steady-state');
      }
    });

    let totalSeconds = stages.reduce((acc, s) => acc + (parseInt(s.duration_seconds, 10) || 0), 0);
    if (totalSeconds <= 0) totalSeconds = (this.activeScenario.duration_minutes || 15) * 60;

    let maxVal = stages.reduce((acc, s) => Math.max(acc, parseInt(s.target_vus, 10) || 0), 0);
    if (this.curveScope !== 'all' && this.activeScenario.stages) {
      const sMax = this.activeScenario.stages.reduce((acc, s) => Math.max(acc, parseInt(s.target_vus, 10) || 0), 0);
      if (sMax > maxVal) maxVal = sMax;
    }
    if (maxVal <= 0) maxVal = this.activeScenario.target_vus || 100;
    const yMax = Math.ceil(maxVal * 1.15) || 10;

    const getSvgCoords = (e) => {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const screenCTM = svg.getScreenCTM();
      if (!screenCTM) return { x: 0, y: 0 };
      const inverted = screenCTM.inverse();
      return pt.matrixTransform(inverted);
    };

    const indicator = svg.querySelector('#curve-hover-indicator');
    const guideX = svg.querySelector('#curve-guide-x');
    const guideY = svg.querySelector('#curve-guide-y');
    const guideDot = svg.querySelector('#curve-guide-dot');
    const tipBox = svg.querySelector('#curve-tooltip-box');
    const tipText = svg.querySelector('#curve-tooltip-text');

    const updateIndicator = (svgX, svgY) => {
      if (!indicator) return;
      const clampedX = Math.max(padLeft, Math.min(padLeft + graphWidth, svgX));
      const clampedY = Math.max(padTop, Math.min(padTop + graphHeight, svgY));

      const timeSec = Math.round(((clampedX - padLeft) / graphWidth) * totalSeconds);
      const vus = Math.round(((padTop + graphHeight - clampedY) / graphHeight) * yMax);

      indicator.style.opacity = '1';
      if (guideX) {
        guideX.setAttribute('x1', clampedX);
        guideX.setAttribute('x2', clampedX);
      }
      if (guideY) {
        guideY.setAttribute('y1', clampedY);
        guideY.setAttribute('y2', clampedY);
      }
      if (guideDot) {
        guideDot.setAttribute('cx', clampedX);
        guideDot.setAttribute('cy', clampedY);
      }
      if (tipBox && tipText) {
        const timeFormatted = this.formatDuration(timeSec);
        tipText.textContent = `${vus} ${isTps ? 'TPS' : 'VUs'} • ${timeFormatted}`;
        const boxX = Math.min(width - padRight - 125, Math.max(padLeft, clampedX - 62));
        const boxY = Math.max(padTop + 2, clampedY - 28);
        tipBox.setAttribute('x', boxX);
        tipBox.setAttribute('y', boxY);
        tipText.setAttribute('x', boxX + 62);
        tipText.setAttribute('y', boxY + 16);
      }
    };

    // 1. DRAG & DROP FOR EXISTING STAGE POINTS
    svg.querySelectorAll('.curve-point-group').forEach(group => {
      group.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const stageIdx = parseInt(group.getAttribute('data-stage-index'), 10);
        if (isNaN(stageIdx) || stageIdx < 0 || stageIdx >= stages.length) return;

        let isDragging = true;
        document.body.style.cursor = 'grabbing';
        document.body.classList.add('select-none');

        // Berechne kumulative Sekunden vor dieser Stufe
        let prevSec = 0;
        for (let i = 0; i < stageIdx; i++) {
          prevSec += (parseInt(stages[i].duration_seconds, 10) || 0);
        }

        const onMouseMove = (moveEvt) => {
          if (!isDragging) return;
          const coords = getSvgCoords(moveEvt);
          updateIndicator(coords.x, coords.y);

          // VERTICAL: VUs anpassen (Snapping bei 0)
          let newVus = Math.round(((padTop + graphHeight - coords.y) / graphHeight) * yMax);
          if (newVus < 4) newVus = 0;
          if (newVus > Math.round(yMax * 1.5)) newVus = Math.round(yMax * 1.5);
          newVus = Math.max(0, newVus);

          // HORIZONTAL: Dauer anpassen (Mindestens 15s)
          const targetSec = Math.round(((coords.x - padLeft) / graphWidth) * totalSeconds);
          let newDurationSec = targetSec - prevSec;
          if (newDurationSec < 15) newDurationSec = 15;

          stages[stageIdx].target_vus = newVus;
          stages[stageIdx].duration_seconds = newDurationSec;
          stages[stageIdx].duration_str = this.formatDuration(newDurationSec);

          if (newVus === 0) {
            stages[stageIdx].ramp_type = 'ramp-down';
          } else if (stages[stageIdx].ramp_type === 'ramp-down' && newVus > 0) {
            stages[stageIdx].ramp_type = 'steady-state';
          }

          // Live Update der Tabellenfelder
          const row = this.mainContainer.querySelector(`.stage-row[data-stage-index="${stageIdx}"]`);
          if (row) {
            const targetInp = row.querySelector('.stage-field-target');
            if (targetInp) targetInp.value = newVus;
            const durInp = row.querySelector('.stage-field-duration');
            if (durInp) durInp.value = stages[stageIdx].duration_str;
            const typeSel = row.querySelector('.stage-field-type');
            if (typeSel) typeSel.value = stages[stageIdx].ramp_type;
          }

          this.updateSvgPathsInPlace(svg, stages, yMax, padLeft, padRight, padTop, graphWidth, graphHeight, isTps);
        };

        const onMouseUp = () => {
          if (!isDragging) return;
          isDragging = false;
          document.body.style.cursor = '';
          document.body.classList.remove('select-none');
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);

          if (this.curveScope !== 'all') {
            this._recomputeGlobalSumStages();
          } else {
            const finalTotalSec = stages.reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
            this.activeScenario.duration_minutes = Math.max(1, Math.round(finalTotalSec / 60));
            const finalPeak = stages.reduce((acc, s) => Math.max(acc, s.target_vus || 0), 0);
            if (finalPeak > 0) this.activeScenario.target_vus = finalPeak;
          }

          this.render();
          this.fetchCapacityPreview();
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      });
    });

    // 2. CLICK SURFACE TO ADD A NEW POINT DYNAMICALLY
    const clickSurface = svg.querySelector('#curve-add-point-surface');
    if (clickSurface) {
      clickSurface.addEventListener('mousemove', (e) => {
        const coords = getSvgCoords(e);
        updateIndicator(coords.x, coords.y);
      });

      clickSurface.addEventListener('mouseleave', () => {
        if (indicator) indicator.style.opacity = '0';
      });

      clickSurface.addEventListener('click', (e) => {
        const coords = getSvgCoords(e);
        const clickSec = Math.round(((coords.x - padLeft) / graphWidth) * totalSeconds);
        let clickVus = Math.round(((padTop + graphHeight - coords.y) / graphHeight) * yMax);
        if (clickVus < 4) clickVus = 0;
        clickVus = Math.max(0, clickVus);

        let accumulatedSec = 0;
        let insertIndex = stages.length;

        for (let i = 0; i < stages.length; i++) {
          const stSec = stages[i].duration_seconds || 60;
          if (clickSec < accumulatedSec + stSec) {
            insertIndex = i;
            break;
          }
          accumulatedSec += stSec;
        }

        if (insertIndex < stages.length) {
          const origStage = stages[insertIndex];
          const origSec = origStage.duration_seconds || 60;
          const part1Duration = Math.max(15, clickSec - accumulatedSec);
          const part2Duration = Math.max(15, origSec - part1Duration);

          origStage.duration_seconds = part2Duration;
          origStage.duration_str = this.formatDuration(part2Duration);

          const newStage = {
            target_vus: clickVus,
            duration_seconds: part1Duration,
            duration_str: this.formatDuration(part1Duration),
            ramp_type: clickVus === 0 ? 'ramp-down' : (clickVus > (stages[insertIndex - 1]?.target_vus || 0) ? 'ramp-up' : 'steady-state'),
            description: clickVus === 0 ? 'Teardown Phase' : `Zwischenstufe ${insertIndex + 1}`
          };

          stages.splice(insertIndex, 0, newStage);
        } else {
          const addedDuration = Math.max(30, clickSec - accumulatedSec);
          stages.push({
            target_vus: clickVus,
            duration_seconds: addedDuration,
            duration_str: this.formatDuration(addedDuration),
            ramp_type: clickVus === 0 ? 'ramp-down' : 'steady-state',
            description: clickVus === 0 ? 'Teardown Phase' : `Stufe ${stages.length + 1}`
          });
        }

        if (this.curveScope !== 'all') {
          this._recomputeGlobalSumStages();
        }

        this.render();
        this.fetchCapacityPreview();
      });
    }
  }

  attachSidebarEvents() {
    if (!this.sidebarContainer) return;

    // Tree Node Toggle: Presets
    const togglePresets = this.sidebarContainer.querySelector('#btn-toggle-presets-tree');
    if (togglePresets) {
      togglePresets.addEventListener('click', () => {
        this.presetsExpanded = !this.presetsExpanded;
        this.render();
      });
    }

    // Tree Node Toggle: Scenarios
    const toggleScenarios = this.sidebarContainer.querySelector('#btn-toggle-scenarios-tree');
    if (toggleScenarios) {
      toggleScenarios.addEventListener('click', () => {
        this.scenariosExpanded = !this.scenariosExpanded;
        this.render();
      });
    }

    // Preset Klick & Quick-Create
    this.sidebarContainer.querySelectorAll('.preset-tree-item, .btn-create-from-preset').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const type = el.getAttribute('data-preset-type');
        if (type) {
          this.createNewScenario(type);
        }
      });
    });

    // Szenario Klick
    this.sidebarContainer.querySelectorAll('.scenario-tree-item').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.btn-delete-scenario') || e.target.closest('.btn-clone-scenario')) return;
        const id = el.getAttribute('data-scenario-id');
        this.selectScenario(id);
        this.fetchCapacityPreview();
      });
    });

    // Szenario Klonen / Duplizieren
    this.sidebarContainer.querySelectorAll('.btn-clone-scenario').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-scenario-id');
        this.duplicateScenario(id);
      });
    });

    // Szenario Löschen
    this.sidebarContainer.querySelectorAll('.btn-delete-scenario').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-scenario-id');
        this.deleteScenario(id);
      });
    });

    // Neu Buttons
    const newBtn = this.sidebarContainer.querySelector('#btn-new-scenario');
    if (newBtn) newBtn.addEventListener('click', () => this.createNewScenario());

    const emptyNewBtn = this.sidebarContainer.querySelector('#btn-new-scenario-empty');
    if (emptyNewBtn) emptyNewBtn.addEventListener('click', () => this.createNewScenario());

    // Suche mit Beibehaltung des Focus und Cursors
    const searchInput = this.sidebarContainer.querySelector('#input-scenario-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        const cursor = e.target.selectionStart;
        this.render();
        const newInp = this.sidebarContainer.querySelector('#input-scenario-search');
        if (newInp) {
          newInp.focus();
          newInp.setSelectionRange(cursor, cursor);
        }
      });
    }

    const clearSearch = this.sidebarContainer.querySelector('#btn-clear-scenario-search');
    if (clearSearch) {
      clearSearch.addEventListener('click', () => {
        this.searchQuery = '';
        this.render();
      });
    }

    // Sidebar Splitter Resize (User Rule 4)
    const splitter = this.sidebarContainer.querySelector('#loadtest-sidebar-splitter');
    if (splitter) {
      splitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = this.sidebarWidth;
        splitter.classList.add('dragging');

        const onMouseMove = (moveEv) => {
          const newWidth = Math.max(220, Math.min(600, startWidth + (moveEv.clientX - startX)));
          this.sidebarWidth = newWidth;
          this.sidebarContainer.style.width = `${newWidth}px`;
        };

        const onMouseUp = () => {
          splitter.classList.remove('dragging');
          localStorage.setItem('luprunner_controller_sidebar_width', this.sidebarWidth);
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      });
    }
  }

  attachMainEvents() {
    if (!this.mainContainer) return;

    // Wenn kein Szenario ausgewählt ist
    const centerNewBtn = this.mainContainer.querySelector('#btn-create-scenario-center');
    if (centerNewBtn) {
      centerNewBtn.addEventListener('click', () => this.createNewScenario());
      return;
    }

    // Header Toolbar Buttons
    const saveBtn = this.mainContainer.querySelector('#btn-save-scenario');
    if (saveBtn) saveBtn.addEventListener('click', () => this.saveScenario());

    const capBtn = this.mainContainer.querySelector('#btn-capacity-preview');
    if (capBtn) capBtn.addEventListener('click', () => this.fetchCapacityPreview());

    const runBtn = this.mainContainer.querySelector('#btn-start-run');
    if (runBtn) runBtn.addEventListener('click', () => this.startTestRun());

    const toggleInspBtn = this.mainContainer.querySelector('#btn-toggle-inspector');
    if (toggleInspBtn) {
      toggleInspBtn.addEventListener('click', () => {
        this.isInspectorOpen = !this.isInspectorOpen;
        this.render();
      });
    }

    // Szenario Name Input
    const nameInput = this.mainContainer.querySelector('#input-scenario-name');
    if (nameInput) {
      nameInput.addEventListener('change', (e) => {
        if (this.activeScenario) this.activeScenario.name = e.target.value;
      });
    }

    // Sub-Tabs Switching
    this.mainContainer.querySelectorAll('.controller-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab');
        this.activeTab = tab;
        this.render();
      });
    });

    // Preset Cards Klick (Wizard)
    this.mainContainer.querySelectorAll('.preset-card').forEach(card => {
      card.addEventListener('click', () => {
        const type = card.getAttribute('data-preset-type');
        this.applyPreset(type);
      });
    });

    // Workload-Type Toggle
    this.mainContainer.querySelectorAll('.btn-set-workload-type').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-type');
        if (this.activeScenario) {
          this.activeScenario.workload_type = type;
          this.render();
          this.fetchCapacityPreview();
        }
      });
    });

    // Basisdaten Inputs
    const descInput = this.mainContainer.querySelector('#input-scenario-desc');
    if (descInput) {
      descInput.addEventListener('change', (e) => {
        if (this.activeScenario) this.activeScenario.description = e.target.value;
      });
    }

    const targetVusInput = this.mainContainer.querySelector('#input-scenario-target-vus');
    if (targetVusInput) {
      targetVusInput.addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10) || 100;
        if (this.activeScenario) {
          this.activeScenario.target_vus = val;
          this.render();
          this.fetchCapacityPreview();
        }
      });
    }

    const durationInput = this.mainContainer.querySelector('#input-scenario-duration');
    if (durationInput) {
      durationInput.addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10) || 15;
        if (this.activeScenario) {
          this.activeScenario.duration_minutes = val;
          this.render();
          this.fetchCapacityPreview();
        }
      });
    }

    // Phasen-Dauer: Startup & Teardown (Punkt 8)
    const startupInput = this.mainContainer.querySelector('#input-startup-duration');
    if (startupInput) {
      startupInput.addEventListener('change', (e) => {
        if (this.activeScenario) this.activeScenario.startup_duration = e.target.value;
      });
    }

    const teardownInput = this.mainContainer.querySelector('#input-teardown-duration');
    if (teardownInput) {
      teardownInput.addEventListener('change', (e) => {
        if (this.activeScenario) this.activeScenario.teardown_duration = e.target.value;
      });
    }

    // Kurven-Fokus Scope (Punkt 9)
    this.mainContainer.querySelectorAll('.btn-curve-scope').forEach(btn => {
      btn.addEventListener('click', () => {
        this.curveScope = btn.getAttribute('data-scope') || 'all';
        this.render();
      });
    });

    // Sprung von Skript-Tabelle direkt zur individuellen Kurve (Punkt 9)
    this.mainContainer.querySelectorAll('.btn-goto-script-curve').forEach(btn => {
      btn.addEventListener('click', () => {
        const scId = btn.getAttribute('data-script-id');
        if (scId) {
          this.curveScope = scId;
          this.activeTab = 'curve';
          this.render();
        }
      });
    });

    // STAGES EVENTS
    const addStageBtn = this.mainContainer.querySelector('#btn-add-stage');
    if (addStageBtn) addStageBtn.addEventListener('click', () => this.addStage());

    const addTeardownBtn = this.mainContainer.querySelector('#btn-add-teardown-stage');
    if (addTeardownBtn) addTeardownBtn.addEventListener('click', () => this.addTeardownStage());

    const reloadPresetBtn = this.mainContainer.querySelector('#btn-reload-stages-preset');
    if (reloadPresetBtn) {
      reloadPresetBtn.addEventListener('click', () => {
        if (this.activeScenario) this.applyPreset(this.activeScenario.test_type);
      });
    }

    // Interaktive Lastkurve initialisieren
    this.initInteractiveCurve();

    this.mainContainer.querySelectorAll('.stage-row').forEach(row => {
      const idx = parseInt(row.getAttribute('data-stage-index'), 10);

      const typeSelect = row.querySelector('.stage-field-type');
      if (typeSelect) {
        typeSelect.addEventListener('change', (e) => {
          this.updateStage(idx, 'ramp_type', e.target.value);
          if (e.target.value === 'ramp-down') {
            this.updateStage(idx, 'target_vus', 0);
          }
        });
      }

      const targetInput = row.querySelector('.stage-field-target');
      if (targetInput) {
        targetInput.addEventListener('change', (e) => this.updateStage(idx, 'target_vus', e.target.value));
      }

      const durInput = row.querySelector('.stage-field-duration');
      if (durInput) {
        durInput.addEventListener('change', (e) => this.updateStage(idx, 'duration_str', e.target.value));
      }

      const descInp = row.querySelector('.stage-field-desc');
      if (descInp) {
        descInp.addEventListener('change', (e) => this.updateStage(idx, 'description', e.target.value));
      }

      const removeBtn = row.querySelector('.btn-remove-stage');
      if (removeBtn) {
        removeBtn.addEventListener('click', () => this.removeStage(idx));
      }
    });

    // SKRIPTE EVENTS & WEIGHTS
    this.mainContainer.querySelectorAll('.script-checkbox').forEach(cb => {
      cb.addEventListener('change', (e) => {
        const scriptId = cb.getAttribute('data-script-id');
        this.toggleScript(scriptId, cb.checked);
      });
    });

    // Allokations-Modus Toggle (% vs VUs) (Punkt 8)
    this.mainContainer.querySelectorAll('.btn-toggle-alloc-mode').forEach(btn => {
      btn.addEventListener('click', () => {
        const scriptId = btn.getAttribute('data-script-id');
        const item = this.activeScenario?.scripts_distribution?.find(d => d.script_id === scriptId);
        if (item) {
          const curMode = item.allocation_mode || 'percent';
          if (curMode === 'percent') {
            item.allocation_mode = 'absolute';
            item.target_vus = item.target_vus || this._getScriptEffectiveVus(item) || 20;
          } else {
            item.allocation_mode = 'percent';
            item.weight_percent = item.weight_percent || 20;
          }
          this.render();
          this.fetchCapacityPreview();
        }
      });
    });

    // Absolute VUs Input (Punkt 8)
    this.mainContainer.querySelectorAll('.script-absolute-vus-input').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        const item = this.activeScenario?.scripts_distribution?.find(d => d.script_id === scriptId);
        if (item) {
          item.target_vus = Math.max(0, parseInt(e.target.value, 10) || 0);
          this.render();
          this.fetchCapacityPreview();
        }
      });
    });

    this.mainContainer.querySelectorAll('.script-weight-slider').forEach(slider => {
      slider.addEventListener('input', (e) => {
        const scriptId = slider.getAttribute('data-script-id');
        const numInp = this.mainContainer.querySelector(`.script-weight-input[data-script-id="${scriptId}"]`);
        if (numInp) numInp.value = e.target.value;
        this.updateScriptWeight(scriptId, e.target.value);
      });
    });

    this.mainContainer.querySelectorAll('.script-weight-input').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        const slider = this.mainContainer.querySelector(`.script-weight-slider[data-script-id="${scriptId}"]`);
        if (slider) slider.value = e.target.value;
        this.updateScriptWeight(scriptId, e.target.value);
      });
    });

    this.mainContainer.querySelectorAll('.script-pacing-input').forEach(inp => {
      inp.addEventListener('change', (e) => {
        const scriptId = inp.getAttribute('data-script-id');
        if (this.activeScenario?.scripts_distribution) {
          const item = this.activeScenario.scripts_distribution.find(d => d.script_id === scriptId);
          if (item) item.pacing_seconds = e.target.value;
        }
      });
    });

    const balanceBtn = this.mainContainer.querySelector('#btn-balance-scripts');
    if (balanceBtn) balanceBtn.addEventListener('click', () => this.balanceScriptWeights());

    // AGENT ALLOCATION MODE
    const agentModeSelect = this.mainContainer.querySelector('#select-agent-mode');
    if (agentModeSelect) {
      agentModeSelect.addEventListener('change', (e) => {
        if (this.activeScenario) {
          this.activeScenario.agent_allocation_mode = e.target.value;
          this.fetchCapacityPreview();
        }
      });
    }

    // SLA CHECKBOXES
    this.mainContainer.querySelectorAll('.sla-checkbox').forEach(cb => {
      cb.addEventListener('change', (e) => {
        const slaId = cb.getAttribute('data-sla-id');
        this.toggleSla(slaId, cb.checked);
      });
    });

    // CIRCUIT BREAKER INPUTS
    const circuitErr = this.mainContainer.querySelector('#circuit-max-error-rate');
    if (circuitErr) {
      circuitErr.addEventListener('change', (e) => {
        if (!this.activeScenario.circuit_breaker) this.activeScenario.circuit_breaker = {};
        this.activeScenario.circuit_breaker.max_error_rate_pct = parseFloat(e.target.value) || 10;
      });
    }

    const circuitP95 = this.mainContainer.querySelector('#circuit-max-p95');
    if (circuitP95) {
      circuitP95.addEventListener('change', (e) => {
        if (!this.activeScenario.circuit_breaker) this.activeScenario.circuit_breaker = {};
        this.activeScenario.circuit_breaker.max_p95_ms = parseInt(e.target.value, 10) || 5000;
      });
    }

    const circuitWin = this.mainContainer.querySelector('#circuit-window-sec');
    if (circuitWin) {
      circuitWin.addEventListener('change', (e) => {
        if (!this.activeScenario.circuit_breaker) this.activeScenario.circuit_breaker = {};
        this.activeScenario.circuit_breaker.time_window_seconds = parseInt(e.target.value, 10) || 30;
      });
    }

    const circuitAbortAgent = this.mainContainer.querySelector('#circuit-abort-agent');
    if (circuitAbortAgent) {
      circuitAbortAgent.addEventListener('change', (e) => {
        if (!this.activeScenario.circuit_breaker) this.activeScenario.circuit_breaker = {};
        this.activeScenario.circuit_breaker.abort_on_agent_failure = e.target.checked;
      });
    }

    // RELEASE SELECTOR
    const releaseSelect = this.mainContainer.querySelector('#select-controller-release');
    if (releaseSelect) {
      releaseSelect.addEventListener('change', (e) => {
        this.selectedReleaseId = e.target.value;
        this._syncScriptsFromRelease();
        this.render();
      });
    }

    // RELEASE BUTTON (IN TAB 3)
    const releaseNewBtn = this.mainContainer.querySelector('#btn-release-new-version');
    if (releaseNewBtn) {
      releaseNewBtn.addEventListener('click', () => this.promptCreateRelease());
    }

    // INSPECTOR RECALCULATE & CLOSE
    const recalcBtn = this.mainContainer.querySelector('#btn-recalculate-capacity');
    if (recalcBtn) recalcBtn.addEventListener('click', () => this.fetchCapacityPreview());

    const closeInspBtn = this.mainContainer.querySelector('#btn-close-inspector');
    if (closeInspBtn) {
      closeInspBtn.addEventListener('click', () => {
        this.isInspectorOpen = false;
        this.render();
      });
    }

    // INSPECTOR SPLITTER DRAG (User Rule 4)
    const inspSplitter = this.mainContainer.querySelector('#loadtest-inspector-splitter');
    const inspContainer = this.mainContainer.querySelector('#loadtest-inspector-container');
    if (inspSplitter && inspContainer) {
      inspSplitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = this.inspectorWidth;
        inspSplitter.classList.add('dragging');

        const onMouseMove = (moveEv) => {
          // Drag nach links vergrößert Inspector
          const diff = startX - moveEv.clientX;
          const newWidth = Math.max(260, Math.min(600, startWidth + diff));
          this.inspectorWidth = newWidth;
          inspContainer.style.width = `${newWidth}px`;
        };

        const onMouseUp = () => {
          inspSplitter.classList.remove('dragging');
          localStorage.setItem('luprunner_controller_inspector_width', this.inspectorWidth);
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      });
    }
  }

  _syncScriptsFromRelease() {
    const activeRelease = (this.releases || []).find(r => r.id === this.selectedReleaseId) || this.releases[0];
    if (!activeRelease) {
      this.scripts = [];
      return;
    }
    this.selectedReleaseId = activeRelease.id;
    const snapScripts = activeRelease.snapshot_json?.scripts || [];
    this.scripts = snapScripts.map(sc => ({
      id: sc.id,
      name: sc.name,
      folder_id: sc.folder_id,
      folder_name: sc.folder_name || 'Skripte',
      subfolder: sc.folder_name || 'Skripte',
      version: sc.version || 1,
      content: sc.content,
      script_options_json: sc.script_options_json || {}
    }));

    // Szenarien von verwaisten/gelöschten Skript-Referenzen bereinigen
    const validScriptIds = new Set(this.scripts.map(s => s.id));
    this.scenarios.forEach(scen => {
      if (scen.scripts_distribution && Array.isArray(scen.scripts_distribution)) {
        scen.scripts_distribution = scen.scripts_distribution.filter(d => validScriptIds.has(d.script_id));
      }
    });
  }

  async promptCreateRelease() {
    if (!this.activeProject) return;
    const nextVer = this.releases && this.releases.length > 0 ? `v1.${this.releases.length}.0` : 'v1.0.0';
    const version = prompt(`Release-Version für '${this.activeProject.name}' eingeben (z. B. ${nextVer}):`, nextVer);
    if (!version || version.trim() === '') return;
    const notes = prompt(`Optional: Release-Notizen für ${version.trim()}:`, 'Produktionsfreigabe Lasttest');

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/releases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          version: version.trim(),
          release_notes: notes ? notes.trim() : null
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }

      const release = await res.json();
      window.dispatchEvent(new CustomEvent('luprunner:release_created', {
        detail: { release, projectId: this.activeProject.id }
      }));
      this.selectedReleaseId = release.id;
      await this.loadData();
      alert(`✅ Release '${release.version}' erfolgreich in PostgreSQL freigegeben!\n${release.scripts_count} fertige Skripte stehen jetzt für Lasttests zur Verfügung.`);
    } catch (err) {
      console.error('Fehler beim Erstellen des Releases:', err);
      alert(`❌ Fehler bei der Freigabe: ${err.message}`);
    }
  }
}

