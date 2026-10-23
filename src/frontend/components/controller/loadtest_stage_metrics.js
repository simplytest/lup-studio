/** loadtest_stage_metrics.js – Mixin für Stufen-Editor, Zeit-/VU-Metriken und Skript-Gewichtung. */

import { parseOffsetSeconds } from './loadtest_controller_view.template.js?v=20261022f';

export const loadtestStageMetricsMixin = {
  parseDurationSec(val) {
    if (typeof val === 'number' && !isNaN(val) && val > 0) return val;
    if (!val) return 60;
    // Unterstützt auch zusammengesetzte Werte wie "25m 30s" oder "1h 15m"
    return parseOffsetSeconds(val) || 60;
  },

  formatDuration(sec) {
    if (!sec || sec <= 0) return '0s';
    if (sec < 60) return `${sec}s`;
    if (sec % 60 === 0) return `${sec / 60}m`;
    const m = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${m}m ${rem}s`;
  },

  _getLoadProfileMode() {
    if (!this.activeScenario) return 'phases';
    const mode = this.activeScenario.load_profile_mode;
    return mode === 'scripts' ? 'scripts' : 'phases';
  },

  _ensureLoadProfileMode() {
    if (!this.activeScenario) return 'phases';
    if (this.activeScenario.load_profile_mode !== 'scripts') {
      this.activeScenario.load_profile_mode = 'phases';
    }
    return this.activeScenario.load_profile_mode;
  },

  _createDerivedScriptStages(distItem) {
    const globalStages = this.activeScenario?.stages || [];
    const fallbackSec = (this.activeScenario?.duration_minutes || 15) * 60;
    const effectivePeak = this._getScriptEffectiveVus(distItem);
    const globalMaxStageVus = Math.max(1, ...globalStages.map(st => parseInt(st.target_vus || st.target || 0, 10) || 0), 1);

    if (globalStages.length === 0) {
      return [{
        ramp_type: 'steady-state',
        target_vus: effectivePeak,
        duration_seconds: fallbackSec,
        duration_str: this.formatDuration(fallbackSec),
        description: 'Volllast'
      }];
    }

    return globalStages.map((st, idx, arr) => {
      const durationSec = st.duration_seconds || this.parseDurationSec(st.duration_str || st.duration || '2m');
      const stageVus = parseInt(st.target_vus || st.target || 0, 10) || 0;
      const scaledVus = Math.round((stageVus / globalMaxStageVus) * effectivePeak);
      const isLastZero = scaledVus === 0 && idx === arr.length - 1;
      return {
        ...st,
        target_vus: scaledVus,
        target: scaledVus,
        duration_seconds: durationSec,
        duration_str: st.duration_str || this.formatDuration(durationSec),
        ramp_type: st.ramp_type || (isLastZero ? 'ramp-down' : (idx === 0 ? 'ramp-up' : 'steady-state'))
      };
    });
  },

  _materializeScriptDefinitionsFromGlobal() {
    if (!this.activeScenario) return;
    const distList = this.activeScenario.scripts_distribution || [];
    const fallbackSec = (this.activeScenario.duration_minutes || 15) * 60;
    distList.forEach(dist => {
      if (!dist.stages || dist.stages.length === 0) {
        dist.stages = this._createDerivedScriptStages(dist);
      }
      if (!dist.duration_seconds) {
        const totalSec = dist.stages.reduce((acc, st) => acc + (st.duration_seconds || this.parseDurationSec(st.duration_str || st.duration || '2m')), 0) || fallbackSec;
        dist.duration_seconds = totalSec;
      }
      if (!dist.duration_str) {
        dist.duration_str = this.formatDuration(dist.duration_seconds || fallbackSec);
      }
      if (!dist.start_offset) {
        dist.start_offset = '0s';
      }
    });
  },

  _buildGlobalStagesFromScripts() {
    if (!this.activeScenario) return;
    const distList = this.activeScenario.scripts_distribution || [];
    if (distList.length === 0) return;

    const curves = distList.map(dist => {
      const offsetSec = parseOffsetSeconds(dist.start_offset || '0s');
      const stages = (dist.stages && dist.stages.length > 0)
        ? dist.stages
        : this._createDerivedScriptStages(dist);
      const keyframes = [{ timeSec: 0, vus: 0 }];
      if (offsetSec > 0) {
        keyframes.push({ timeSec: offsetSec, vus: 0 });
      }
      let curSec = offsetSec;
      stages.forEach(st => {
        const durationSec = st.duration_seconds || this.parseDurationSec(st.duration_str || st.duration || '2m');
        curSec += durationSec;
        keyframes.push({
          timeSec: curSec,
          vus: parseInt(st.target_vus || st.target || 0, 10) || 0
        });
      });
      if (keyframes[keyframes.length - 1]?.vus > 0) {
        keyframes.push({ timeSec: curSec, vus: 0 });
      }
      return { offsetSec, endSec: curSec, keyframes };
    });

    const getCurveVusAt = (curve, sec) => {
      if (sec < curve.offsetSec || sec >= curve.endSec) return 0;
      for (let i = 0; i < curve.keyframes.length - 1; i++) {
        const k1 = curve.keyframes[i];
        const k2 = curve.keyframes[i + 1];
        if (sec >= k1.timeSec && sec <= k2.timeSec) {
          if (k2.timeSec === k1.timeSec) return k2.vus;
          const ratio = (sec - k1.timeSec) / (k2.timeSec - k1.timeSec);
          return k1.vus + ratio * (k2.vus - k1.vus);
        }
      }
      return 0;
    };

    const timestamps = new Set([0]);
    let maxEndSec = 0;
    curves.forEach(curve => {
      curve.keyframes.forEach(k => timestamps.add(k.timeSec));
      timestamps.add(curve.endSec);
      if (curve.endSec > maxEndSec) maxEndSec = curve.endSec;
    });
    timestamps.add(maxEndSec);
    const sorted = Array.from(timestamps).filter(sec => sec >= 0).sort((a, b) => a - b);

    const stages = [];
    for (let i = 1; i < sorted.length; i++) {
      const fromSec = sorted[i - 1];
      const toSec = sorted[i];
      const durationSec = Math.max(0, Math.round(toSec - fromSec));
      if (durationSec <= 0) continue;
      const targetVus = Math.max(0, Math.round(curves.reduce((sum, curve) => sum + getCurveVusAt(curve, toSec), 0)));
      stages.push({
        target_vus: targetVus,
        target: targetVus,
        duration_seconds: durationSec,
        duration_str: this.formatDuration(durationSec),
        ramp_type: 'steady-state',
        description: `Stufe ${stages.length + 1}`
      });
    }

    stages.forEach((stage, idx, arr) => {
      const prevVus = idx === 0 ? 0 : (arr[idx - 1].target_vus || 0);
      if (stage.target_vus === 0 && idx === arr.length - 1) {
        stage.ramp_type = 'ramp-down';
        stage.description = 'Teardown (abgeleitet)';
      } else if (stage.target_vus > prevVus) {
        stage.ramp_type = idx === 0 ? 'ramp-up' : 'ramp-up';
      } else if (stage.target_vus < prevVus) {
        stage.ramp_type = 'ramp-down';
      } else {
        stage.ramp_type = 'steady-state';
      }
    });

    this.activeScenario.stages = stages;
    const peak = stages.reduce((max, st) => Math.max(max, st.target_vus || 0), 0);
    if (peak > 0) {
      this.activeScenario.target_vus = peak;
    }
    if (maxEndSec > 0) {
      this.activeScenario.duration_minutes = Math.max(1, Math.ceil(maxEndSec / 60));
    }
  },

  setLoadProfileMode(mode) {
    if (!this.activeScenario) return;
    const nextMode = mode === 'scripts' ? 'scripts' : 'phases';
    const prevMode = this._ensureLoadProfileMode();
    if (prevMode === nextMode) return;

    if (nextMode === 'scripts') {
      this._materializeScriptDefinitionsFromGlobal();
      this.activeScenario.load_profile_mode = 'scripts';
      const firstScriptId = this.activeScenario.scripts_distribution?.[0]?.script_id || null;
      this.curveScope = firstScriptId || 'all';
      this.selectedScriptCurveId = firstScriptId;
      if (!firstScriptId) {
        this.curveScope = 'all';
      }
    } else {
      this.activeScenario.load_profile_mode = 'phases';
      this._buildGlobalStagesFromScripts();
      this.curveScope = 'all';
      this.selectedScriptCurveId = null;
    }

    this.render();
    this.fetchCapacityPreview();
  },

  _getActiveStages() {
    if (!this.activeScenario) return [];
    const mode = this._ensureLoadProfileMode();
    if (mode === 'phases') {
      if (!this.activeScenario.stages) this.activeScenario.stages = [];
      return this.activeScenario.stages;
    }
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
  },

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
  },

  _recomputeGlobalSumStages() {
    if (!this.activeScenario) return;
    if (this._getLoadProfileMode() !== 'scripts') return;
    this._buildGlobalStagesFromScripts();
  },

  /**
   * Hybrid-Synchronisation: Die Gesamtlaufzeit des Lasttests ist die maximale
   * Endzeit über alle Skripte (Start-Offset + Summe der Stufendauern).
   * Wird ein Skript gestreckt oder nach rechts verschoben, wächst die Testdauer
   * automatisch mit; das Einstellungsfeld, die Zeitachse und der Timeline-Badge
   * folgen dadurch ohne Sonderlogik.
   */
  _syncGlobalTotalsFromScripts() {
    if (!this.activeScenario) return;
    if (this._getLoadProfileMode() !== 'scripts') return;
    const distList = this.activeScenario.scripts_distribution || [];
    if (distList.length === 0) return;

    const fallbackSec = (this.activeScenario.duration_minutes || 15) * 60;
    const globalStages = this.activeScenario.stages || [];
    const globalStagesSec = globalStages.length > 0
      ? globalStages.reduce((acc, st) => acc + (st.duration_seconds || this.parseDurationSec(st.duration_str || st.duration || '2m')), 0)
      : fallbackSec;

    let maxEndSec = 0;
    distList.forEach(d => {
      const offSec = parseOffsetSeconds(d.start_offset || '0s');
      const hasOwnStages = d.stages && d.stages.length > 0;
      let durSec;
      if (hasOwnStages) {
        durSec = d.stages.reduce((acc, st) => acc + (st.duration_seconds || this.parseDurationSec(st.duration_str || st.duration || '2m')), 0);
      } else if (!d.has_custom_duration && offSec === 0) {
        // Folgt exakt dem globalen Stufenprofil (deckungsgleich mit dem Grid im Graph)
        durSec = globalStagesSec;
      } else {
        durSec = d.duration_seconds || fallbackSec;
      }
      if (offSec + durSec > maxEndSec) maxEndSec = offSec + durSec;
    });
    if (maxEndSec <= 0) return;

    const minutes = Math.max(1, Math.ceil(maxEndSec / 60));
    if (minutes !== this.activeScenario.duration_minutes) {
      this.activeScenario.duration_minutes = minutes;
    }
  },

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
    } else {
      this._syncScenarioMetricsFromStages();
    }

    this.render();
    this.fetchCapacityPreview();
  },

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
    } else {
      this._syncScenarioMetricsFromStages();
    }

    this.render();
    this.fetchCapacityPreview();
  },

  removeStage(index) {
    if (!this.activeScenario) return;
    const stages = this._getActiveStages();
    stages.splice(index, 1);

    if (this.curveScope !== 'all') {
      this._recomputeGlobalSumStages();
    } else {
      this._syncScenarioMetricsFromStages();
    }

    this.render();
    this.fetchCapacityPreview();
  },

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
    } else {
      this._syncScenarioMetricsFromStages();
    }

    // Graph & Kapazitätsvorschau aktualisieren
    this.render();
    this.fetchCapacityPreview();
  },

  _syncScenarioMetricsFromStages() {
    if (!this.activeScenario) return;
    if (this._getLoadProfileMode() === 'scripts') {
      this._buildGlobalStagesFromScripts();
      return;
    }
    const stages = this.activeScenario.stages;
    if (!stages || stages.length === 0) return;
    const maxVus = Math.max(0, ...stages.map(s => parseInt(s.target_vus || s.target || 0, 10)));
    if (maxVus > 0) {
      this.activeScenario.target_vus = maxVus;
    }
    const totalSec = stages.reduce((acc, s) => acc + (s.duration_seconds || this.parseDurationSec(s.duration_str || s.duration || '2m')), 0);
    if (totalSec > 0) {
      this.activeScenario.duration_minutes = Math.max(1, Math.round(totalSec / 60));
    }

    // Nicht entkoppelte Skripte folgen der neuen Gesamtdauer (Hybrid: global steuert Zeit)
    (this.activeScenario.scripts_distribution || []).forEach(d => {
      if (d.has_custom_duration) return;
      if (d.stages && d.stages.length > 0) return;
      d.duration_seconds = totalSec;
      d.duration_str = this.formatDuration(totalSec);
    });

    // Maximale Skript-Endzeit kann über die globalen Stufen hinausragen
    this._syncGlobalTotalsFromScripts();
  },

  setTargetVus(newVus) {
    if (!this.activeScenario) return;
    if (this._getLoadProfileMode() === 'scripts') return;
    const clampedVus = Math.max(1, parseInt(newVus, 10) || 100);
    this.activeScenario.target_vus = clampedVus;

    // Skaliere die globalen Stages proportional auf den neuen Ziel-Peak
    const stages = this.activeScenario.stages;
    if (stages && stages.length > 0) {
      const maxStageVus = Math.max(1, ...stages.map(s => parseInt(s.target_vus || s.target || 0, 10)));
      stages.forEach(s => {
        const cur = parseInt(s.target_vus || s.target || 0, 10);
        if (cur > 0) {
          s.target_vus = Math.round((cur / maxStageVus) * clampedVus);
          s.target = s.target_vus;
        }
      });
    }

    // Individuelle Skript-Stufen proportional mitziehen, damit Graph & Einstellungen
    // nicht auseinanderlaufen (bidirektionale VU-Synchronisation).
    (this.activeScenario.scripts_distribution || []).forEach(dist => {
      if ((dist.allocation_mode || 'percent') === 'absolute') return;
      if (!dist.stages || dist.stages.length === 0) return;
      const targetPeak = this._getScriptEffectiveVus(dist);
      const scriptMaxVus = Math.max(1, ...dist.stages.map(s => parseInt(s.target_vus || s.target || 0, 10)));
      dist.stages.forEach(s => {
        const cur = parseInt(s.target_vus || s.target || 0, 10);
        if (cur > 0) {
          s.target_vus = Math.round((cur / scriptMaxVus) * targetPeak);
          s.target = s.target_vus;
        }
      });
    });
  },

  setScenarioDuration(newMinutes) {
    if (!this.activeScenario) return;
    if (this._getLoadProfileMode() === 'scripts') return;
    const clampedMin = Math.max(1, parseInt(newMinutes, 10) || 15);
    this.activeScenario.duration_minutes = clampedMin;
    const newTotalSec = clampedMin * 60;

    const stages = this.activeScenario.stages;
    if (stages && stages.length > 0) {
      const currentTotalSec = stages.reduce((acc, s) => acc + (s.duration_seconds || this.parseDurationSec(s.duration_str || s.duration || '2m')), 0);
      if (currentTotalSec > 0) {
        const steadyStage = stages.find(s => s.ramp_type === 'steady-state');
        const rampUp = stages.find(s => s.ramp_type === 'ramp-up');
        const rampDown = stages.find(s => s.ramp_type === 'ramp-down');
        const rampSec = (rampUp ? (rampUp.duration_seconds || 60) : 0) + (rampDown ? (rampDown.duration_seconds || 60) : 0);

        if (steadyStage && newTotalSec > rampSec) {
          steadyStage.duration_seconds = newTotalSec - rampSec;
          steadyStage.duration_str = this.formatDuration(steadyStage.duration_seconds);
          steadyStage.duration = steadyStage.duration_str;
        } else {
          const ratio = newTotalSec / currentTotalSec;
          stages.forEach(s => {
            const curSec = s.duration_seconds || this.parseDurationSec(s.duration_str || s.duration || '2m');
            s.duration_seconds = Math.max(5, Math.round(curSec * ratio));
            s.duration_str = this.formatDuration(s.duration_seconds);
            s.duration = s.duration_str;
          });
        }
      }
    }

    // Synchronisiere alle Skripte, die noch an die Gesamtdauer gekoppelt sind
    if (this.activeScenario.scripts_distribution) {
      this.activeScenario.scripts_distribution.forEach(dist => {
        if (!dist.has_custom_duration) {
          dist.duration_seconds = newTotalSec;
          dist.duration_str = this.formatDuration(newTotalSec);
          if (dist.stages && dist.stages.length > 0) {
            const curTotalSec = dist.stages.reduce((acc, s) => acc + (s.duration_seconds || this.parseDurationSec(s.duration_str || '2m')), 0);
            if (curTotalSec > 0) {
              const steadyStage = dist.stages.find(s => s.ramp_type === 'steady-state');
              const rampUp = dist.stages.find(s => s.ramp_type === 'ramp-up');
              const rampDown = dist.stages.find(s => s.ramp_type === 'ramp-down');
              const rampSec = (rampUp ? (rampUp.duration_seconds || 60) : 0) + (rampDown ? (rampDown.duration_seconds || 60) : 0);
              if (steadyStage && newTotalSec > rampSec) {
                steadyStage.duration_seconds = newTotalSec - rampSec;
                steadyStage.duration_str = this.formatDuration(steadyStage.duration_seconds);
              } else {
                const ratio = newTotalSec / curTotalSec;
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
  },

  setScriptDuration(scriptId, durationVal) {
    if (!this.activeScenario || !this.activeScenario.scripts_distribution) return;
    if (this._getLoadProfileMode() !== 'scripts') return;
    const dist = this.activeScenario.scripts_distribution.find(d => d.script_id === scriptId);
    if (!dist) return;

    const newSec = Math.max(15, this.parseDurationSec(durationVal));
    dist.duration_seconds = newSec;
    dist.duration_str = this.formatDuration(newSec);
    dist.has_custom_duration = true;

    // Skaliere die Stufen dieses Skripts auf die neue Dauer
    const globalStages = this.activeScenario.stages || [];
    const baseStages = (dist.stages && dist.stages.length > 0) ? dist.stages : globalStages;

    if (baseStages.length > 0) {
      const curTotalSec = baseStages.reduce((acc, s) => acc + (s.duration_seconds || this.parseDurationSec(s.duration_str || '2m')), 0);
      const steadyStage = baseStages.find(s => s.ramp_type === 'steady-state');
      const rampUp = baseStages.find(s => s.ramp_type === 'ramp-up');
      const rampDown = baseStages.find(s => s.ramp_type === 'ramp-down');
      const rampSec = (rampUp ? (rampUp.duration_seconds || 60) : 0) + (rampDown ? (rampDown.duration_seconds || 60) : 0);

      dist.stages = baseStages.map(s => ({
        ...s,
        duration_seconds: s.duration_seconds || this.parseDurationSec(s.duration_str || '2m'),
        target_vus: s.target_vus !== undefined ? s.target_vus : (s.target || 0)
      }));

      if (steadyStage && newSec > rampSec) {
        dist.stages.forEach(s => {
          if (s.ramp_type === 'steady-state') {
            s.duration_seconds = newSec - rampSec;
            s.duration_str = this.formatDuration(s.duration_seconds);
          } else {
            s.duration_str = this.formatDuration(s.duration_seconds);
          }
        });
      } else if (curTotalSec > 0) {
        const ratio = newSec / curTotalSec;
        dist.stages.forEach(s => {
          s.duration_seconds = Math.max(5, Math.round(s.duration_seconds * ratio));
          s.duration_str = this.formatDuration(s.duration_seconds);
        });
      }
    } else {
      dist.stages = [
        {
          ramp_type: 'steady-state',
          target_vus: this._getScriptEffectiveVus(dist),
          duration_seconds: newSec,
          duration_str: this.formatDuration(newSec),
          description: 'Volllast'
        }
      ];
    }

    this._recomputeGlobalSumStages();
    this._syncGlobalTotalsFromScripts();
    this.render();
    this.fetchCapacityPreview();
  },

  adjustScriptWeightsIntelligently(changedScriptId, newWeight, axisFreeze = null) {
    if (!this.activeScenario || !this.activeScenario.scripts_distribution) return;
    const dist = this.activeScenario.scripts_distribution;
    const percentScripts = dist.filter(d => (d.allocation_mode || 'percent') === 'percent');
    if (percentScripts.length === 0) return;

    const targetScript = percentScripts.find(d => d.script_id === changedScriptId);
    if (!targetScript) return;

    const clampedWeight = Math.min(100, Math.max(0, Math.round(parseFloat(newWeight) || 0)));
    targetScript.weight_percent = clampedWeight;

    const otherScripts = percentScripts.filter(d => d.script_id !== changedScriptId);
    if (otherScripts.length === 0) {
      targetScript.weight_percent = 100;
    } else {
      const remaining = 100 - clampedWeight;
      const sumOthers = otherScripts.reduce((acc, d) => acc + (parseFloat(d.weight_percent) || 0), 0);

      let assignedOthers = 0;
      if (sumOthers > 0) {
        otherScripts.forEach(d => {
          const prev = parseFloat(d.weight_percent) || 0;
          const share = Math.round((prev / sumOthers) * remaining);
          d.weight_percent = Math.max(0, share);
          assignedOthers += d.weight_percent;
        });
      } else {
        const equalShare = Math.floor(remaining / otherScripts.length);
        otherScripts.forEach(d => {
          d.weight_percent = equalShare;
          assignedOthers += equalShare;
        });
      }

      // 100% Exaktheit garantieren bei Rundungsdifferenzen
      const diff = remaining - assignedOthers;
      if (diff !== 0 && otherScripts.length > 0) {
        let maxScript = otherScripts[0];
        otherScripts.forEach(d => {
          if (d.weight_percent > maxScript.weight_percent) maxScript = d;
        });
        maxScript.weight_percent = Math.max(0, maxScript.weight_percent + diff);
      }
    }

    // Synchronisiere alle DOM-Inputs und Slider in Tab 3 und Tab 4
    percentScripts.forEach(d => {
      const val = d.weight_percent;
      // Tab 3
      const allTabSlider = this.mainContainer?.querySelector(`.script-all-tab-weight-slider[data-script-id="${d.script_id}"]`);
      if (allTabSlider && allTabSlider !== document.activeElement) allTabSlider.value = val;
      const allTabInput = this.mainContainer?.querySelector(`.script-all-tab-weight-input[data-script-id="${d.script_id}"]`);
      if (allTabInput && allTabInput !== document.activeElement) allTabInput.value = val;

      // Tab 4
      const tab4Slider = this.mainContainer?.querySelector(`.script-weight-slider[data-script-id="${d.script_id}"]`);
      if (tab4Slider && tab4Slider !== document.activeElement) tab4Slider.value = val;
      const tab4Input = this.mainContainer?.querySelector(`.script-weight-input[data-script-id="${d.script_id}"]`);
      if (tab4Input && tab4Input !== document.activeElement) tab4Input.value = val;
    });

    // In-Place Update für SVG, Eff-VUs-Zellen und Badges
    this.updateMultiScriptElementsInPlace(null, axisFreeze);
  },

  updateScriptWeight(scriptId, weight) {
    this.adjustScriptWeightsIntelligently(scriptId, weight);
  },

  toggleScript(scriptId, checked) {
    if (!this.activeScenario) return;
    if (!this.activeScenario.scripts_distribution) {
      this.activeScenario.scripts_distribution = [];
    }

    if (checked) {
      const script = this.scripts.find(s => s.id === scriptId);
      if (script && !this.activeScenario.scripts_distribution.some(d => d.script_id === scriptId)) {
        const testDurationSec = Math.max(60, ((this.activeScenario.duration_minutes || 15) * 60));
        this.activeScenario.scripts_distribution.push({
          script_id: script.id,
          script_name: script.name,
          allocation_mode: 'percent',
          weight_percent: 0,
          target_vus: 20,
          pacing_seconds: '1s',
          start_offset: '0s',
          duration_seconds: testDurationSec,
          duration_str: this.formatDuration(testDurationSec)
        });
      }
    } else {
      this.activeScenario.scripts_distribution = this.activeScenario.scripts_distribution.filter(
        d => d.script_id !== scriptId
      );
      this.hiddenScriptCurveIds.delete(scriptId);
      if (this.curveScope === scriptId) {
        this.curveScope = 'all';
      }
    }

    this.balanceScriptWeights();
    this._syncGlobalTotalsFromScripts();
  },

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
  },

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
};
