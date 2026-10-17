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
} from './loadtest_controller_view.template.js';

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

    // UI & Splitter State
    this.searchQuery = '';
    this.sidebarWidth = 280;
    this.inspectorWidth = 320;
    this.isInspectorOpen = true;
    this.isSaving = false;
    this.isRunning = false;
    this.isLoadingCapacity = false;
    this.isLoading = false;
  }

  mount(mainContainer, sidebarContainer) {
    this.mainContainer = mainContainer;
    this.sidebarContainer = sidebarContainer;
    this.loadData();
  }

  setProject(project) {
    this.activeProject = project;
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

      const fetches = [
        fetch(scenUrl, { headers: this._getHeaders() }),
        fetch('/api/v1/cluster/agents', { headers: this._getHeaders() }),
        fetch(slasUrl, { headers: this._getHeaders() })
      ];
      if (projUrl) {
        fetches.push(fetch(projUrl, { headers: this._getHeaders() }));
      }

      const results = await Promise.all(fetches);
      const scenRes = results[0];
      const agentsRes = results[1];
      const slasRes = results[2];
      const scriptsRes = projUrl ? results[3] : null;

      if (scenRes.ok) {
        this.scenarios = await scenRes.json();
      }

      if (scriptsRes && scriptsRes.ok) {
        const pData = await scriptsRes.json();
        // Alle Skripte flach sammeln (Root + Subfolders)
        const flatScripts = [...(pData.scripts || [])];
        const collectFromFolders = (folders) => {
          (folders || []).forEach(f => {
            flatScripts.push(...(f.scripts || []));
            collectFromFolders(f.subfolders);
          });
        };
        collectFromFolders(pData.folders);
        this.scripts = flatScripts;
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
    if (doRender) {
      this.render();
    }
  }

  async createNewScenario() {
    try {
      const count = this.scenarios.length + 1;
      const payload = {
        name: `Neues Szenario ${count}`,
        description: 'Benutzerdefiniertes Lasttest-Szenario',
        test_type: 'baseline',
        workload_type: 'vus',
        target_vus: 100,
        target_tps: 50,
        duration_minutes: 15,
        scripts_distribution: [],
        sla_class_ids: [],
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
        this.activeScenario.test_type = presetType;
        this.activeScenario.stages = data.stages || [];
        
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

  addStage() {
    if (!this.activeScenario) return;
    if (!this.activeScenario.stages) this.activeScenario.stages = [];

    const num = this.activeScenario.stages.length + 1;
    const lastTarget = num > 1 ? this.activeScenario.stages[num - 2].target_vus : 50;

    this.activeScenario.stages.push({
      stage_number: num,
      target_vus: lastTarget,
      duration_seconds: 300,
      duration_str: '5m',
      ramp_type: 'steady-state',
      description: `Haltephase Stufe ${num}`
    });

    this.render();
    this.fetchCapacityPreview();
  }

  removeStage(index) {
    if (!this.activeScenario || !this.activeScenario.stages) return;
    this.activeScenario.stages.splice(index, 1);
    this.render();
    this.fetchCapacityPreview();
  }

  updateStage(index, field, value) {
    if (!this.activeScenario || !this.activeScenario.stages || !this.activeScenario.stages[index]) return;
    const stage = this.activeScenario.stages[index];

    if (field === 'target_vus') {
      stage.target_vus = parseInt(value, 10) || 0;
    } else if (field === 'duration_str') {
      stage.duration_str = value;
      // Sekunden parsen
      const v = String(value).trim().toLowerCase();
      if (v.endsWith('s')) {
        stage.duration_seconds = parseInt(v, 10) || 60;
      } else if (v.endsWith('m')) {
        stage.duration_seconds = (parseInt(v, 10) || 1) * 60;
      } else if (v.endsWith('h')) {
        stage.duration_seconds = (parseInt(v, 10) || 1) * 3600;
      } else {
        stage.duration_seconds = (parseInt(v, 10) || 1) * 60;
      }
    } else if (field === 'ramp_type') {
      stage.ramp_type = value;
    } else if (field === 'description') {
      stage.description = value;
    }

    // Graph neu rendern
    this.render();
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
          weight_percent: 0,
          pacing_seconds: '1s'
        });
      }
    } else {
      this.activeScenario.scripts_distribution = this.activeScenario.scripts_distribution.filter(
        d => d.script_id !== scriptId
      );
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
    if (dist.length === 0) {
      this.render();
      return;
    }

    const share = Math.floor((100 / dist.length) * 10) / 10;
    let remainder = Math.round((100 - (share * dist.length)) * 10) / 10;

    dist.forEach((d, idx) => {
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
    const insp = this.mainContainer?.querySelector('#loadtest-inspector-container');
    if (insp) {
      const { renderLoadtestControllerInspectorTemplate } = require('./loadtest_controller_view.template.js') || {};
      // Da wir in ES6 Modulen sind, render() aufrufen oder DOM belassen
      this.render();
    }
  }

  render() {
    if (this.sidebarContainer) {
      this.sidebarContainer.style.width = `${this.sidebarWidth}px`;
      this.sidebarContainer.style.position = 'relative';
      this.sidebarContainer.innerHTML = renderLoadtestControllerSidebarTemplate({
        scenarios: this.scenarios,
        selectedScenarioId: this.selectedScenarioId,
        searchQuery: this.searchQuery,
        activeProject: this.activeProject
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
        activeProject: this.activeProject,
        isSaving: this.isSaving,
        isRunning: this.isRunning,
        isInspectorOpen: this.isInspectorOpen,
        inspectorWidth: this.inspectorWidth,
        isLoadingCapacity: this.isLoadingCapacity
      });
      this.attachMainEvents();
    }

    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  attachSidebarEvents() {
    if (!this.sidebarContainer) return;

    // Szenario Klick
    this.sidebarContainer.querySelectorAll('.scenario-tree-item').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.btn-delete-scenario')) return;
        const id = el.getAttribute('data-scenario-id');
        this.selectScenario(id);
        this.fetchCapacityPreview();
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

    // Suche
    const searchInput = this.sidebarContainer.querySelector('#input-scenario-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.render();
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

        const onMouseMove = (moveEv) => {
          const newWidth = Math.max(220, Math.min(600, startWidth + (moveEv.clientX - startX)));
          this.sidebarWidth = newWidth;
          this.sidebarContainer.style.width = `${newWidth}px`;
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

    // STAGES EVENTS
    const addStageBtn = this.mainContainer.querySelector('#btn-add-stage');
    if (addStageBtn) addStageBtn.addEventListener('click', () => this.addStage());

    const reloadPresetBtn = this.mainContainer.querySelector('#btn-reload-stages-preset');
    if (reloadPresetBtn) {
      reloadPresetBtn.addEventListener('click', () => {
        if (this.activeScenario) this.applyPreset(this.activeScenario.test_type);
      });
    }

    this.mainContainer.querySelectorAll('.stage-row').forEach(row => {
      const idx = parseInt(row.getAttribute('data-stage-index'), 10);

      const typeSelect = row.querySelector('.stage-field-type');
      if (typeSelect) {
        typeSelect.addEventListener('change', (e) => this.updateStage(idx, 'ramp_type', e.target.value));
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

    // INSPECTOR RECALCULATE
    const recalcBtn = this.mainContainer.querySelector('#btn-recalculate-capacity');
    if (recalcBtn) recalcBtn.addEventListener('click', () => this.fetchCapacityPreview());

    // INSPECTOR SPLITTER DRAG (User Rule 4)
    const inspSplitter = this.mainContainer.querySelector('#loadtest-inspector-splitter');
    const inspContainer = this.mainContainer.querySelector('#loadtest-inspector-container');
    if (inspSplitter && inspContainer) {
      inspSplitter.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = this.inspectorWidth;

        const onMouseMove = (moveEv) => {
          // Drag nach links vergrößert Inspector
          const diff = startX - moveEv.clientX;
          const newWidth = Math.max(260, Math.min(600, startWidth + diff));
          this.inspectorWidth = newWidth;
          inspContainer.style.width = `${newWidth}px`;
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
