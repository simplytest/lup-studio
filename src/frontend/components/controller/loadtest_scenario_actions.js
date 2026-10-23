/** loadtest_scenario_actions.js – Mixin für Szenario-Aktionen (Anlegen, Auswählen, Duplizieren, Löschen, Presets). */

export const loadtestScenarioActionsMixin = {
  async createDefaultScenario() {
    try {
      const payload = {
        name: 'Baseline Benchmark (Standard)',
        description: 'Vorkonfigurierter Lasttest mit 100 VUs über 15 Minuten zur Benchmark-Messung.',
        test_type: 'baseline',
        load_profile_mode: 'phases',
        workload_type: 'vus',
        target_vus: 100,
        target_tps: 50,
        duration_minutes: 15,
        scripts_distribution: this.scripts.slice(0, 3).map((sc, i, arr) => ({
          script_id: sc.id,
          script_name: sc.name,
          weight_percent: Math.round(100 / arr.length),
          pacing_seconds: '1s',
          duration_seconds: 15 * 60,
          duration_str: '15m'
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
  },

  selectScenario(scenarioId, doRender = true) {
    this.selectedScenarioId = scenarioId;
    this.selectedScriptCurveId = null;
    this.activeScenario = this.scenarios.find(s => s.id === scenarioId) || null;
    if (this.activeScenario && this.activeScenario.load_profile_mode !== 'scripts') {
      this.activeScenario.load_profile_mode = 'phases';
    }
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

    if (this.activeScenario && this.activeScenario.scripts_distribution) {
      const defaultDurationSec = (this.activeScenario.duration_minutes || 15) * 60;
      this.activeScenario.scripts_distribution.forEach(dist => {
        if (!dist.duration_seconds && !dist.duration_str) {
          dist.duration_seconds = defaultDurationSec;
          dist.duration_str = this.formatDuration(defaultDurationSec);
        }
      });
    }

    if (this.activeScenario) {
      if (this.activeScenario.load_profile_mode === 'scripts') {
        const firstScriptId = this.activeScenario.scripts_distribution?.[0]?.script_id || null;
        this.curveScope = firstScriptId || 'all';
        this.selectedScriptCurveId = firstScriptId;
      } else {
        this.curveScope = 'all';
        this.selectedScriptCurveId = null;
      }
    }

    if (doRender) {
      this.render();
    }
  },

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
        load_profile_mode: 'phases',
        workload_type: workloadType,
        target_vus: targetVus,
        target_tps: workloadType === 'tps' ? targetVus : 50,
        duration_minutes: durationMin,
        stages: defaultStages,
        scripts_distribution: this.scripts.length > 0 ? [{
          script_id: this.scripts[0].id,
          script_name: this.scripts[0].name,
          weight_percent: 100,
          pacing_seconds: '1s',
          duration_seconds: durationMin * 60,
          duration_str: this.formatDuration(durationMin * 60)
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
  },

  async duplicateScenario(scenarioId) {
    if (!scenarioId) return;
    const scen = this.scenarios.find(s => s.id === scenarioId);
    if (!scen) return;

    try {
      const payload = {
        name: `${scen.name} (Kopie)`,
        description: scen.description || '',
        test_type: scen.test_type,
        load_profile_mode: scen.load_profile_mode || 'phases',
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
  },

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
  },

  async applyPreset(presetType) {
    if (!this.activeScenario) return;
    try {
      this.activeScenario.load_profile_mode = 'phases';
      this.curveScope = 'all';
      this.selectedScriptCurveId = null;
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

        // Nicht-manuell überschriebene Skript-Dauern an die neue Preset-Gesamtdauer anpassen
        if (this.activeScenario.scripts_distribution) {
          const newTestDurSec = Math.max(60, (this.activeScenario.duration_minutes || 15) * 60);
          this.activeScenario.scripts_distribution.forEach(dist => {
            if (!dist.has_custom_duration) {
              dist.duration_seconds = newTestDurSec;
              dist.duration_str = this.formatDuration(newTestDurSec);
              if (dist.stages && dist.stages.length > 0) {
                const curTotalSec = dist.stages.reduce((acc, s) => acc + (s.duration_seconds || this.parseDurationSec(s.duration_str || '2m')), 0);
                if (curTotalSec > 0) {
                  const steadyStage = dist.stages.find(s => s.ramp_type === 'steady-state');
                  const rampUp = dist.stages.find(s => s.ramp_type === 'ramp-up');
                  const rampDown = dist.stages.find(s => s.ramp_type === 'ramp-down');
                  const rampSec = (rampUp ? (rampUp.duration_seconds || 60) : 0) + (rampDown ? (rampDown.duration_seconds || 60) : 0);
                  if (steadyStage && newTestDurSec > rampSec) {
                    steadyStage.duration_seconds = newTestDurSec - rampSec;
                    steadyStage.duration_str = this.formatDuration(steadyStage.duration_seconds);
                  } else {
                    const ratio = newTestDurSec / curTotalSec;
                    dist.stages.forEach(s => {
                      s.duration_seconds = Math.max(5, Math.round((s.duration_seconds || 60) * ratio));
                      s.duration_str = this.formatDuration(s.duration_seconds);
                    });
                  }
                }
              }
            }
          });
        }

        this.render();
        await this.fetchCapacityPreview();
      }
    } catch (e) {
      console.error('[Controller] Fehler beim Anwenden des Presets:', e);
    }
  }
};
