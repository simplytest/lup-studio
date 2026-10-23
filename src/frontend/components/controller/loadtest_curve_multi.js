/** loadtest_curve_multi.js – Mixin für die interaktive Multi-Skript-Lastkurve (SVG-Rendering & Drag-Interaktion). */

import {
  renderSvgMultiScriptLoadCurve,
  parseOffsetSeconds
} from './loadtest_controller_view.template.js?v=20261022f';

export const loadtestCurveMultiMixin = {
  updateMultiSvgInPlace(svg, axisFreeze = null) {
    if (!svg || !this.activeScenario) return;
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = renderSvgMultiScriptLoadCurve({
      scenario: this.activeScenario,
      scriptsDist: this.activeScenario.scripts_distribution || [],
      cleanScripts: this.scripts,
      isTps: this.activeScenario.workload_type === 'tps',
      hiddenScriptIds: this.hiddenScriptCurveIds,
      selectedScriptId: this.selectedScriptCurveId,
      curveScope: this.curveScope,
      activeStages: this._getActiveStages(),
      yMaxOverride: axisFreeze?.yMax || null,
      totalSecOverride: axisFreeze?.totalSec || null
    });
    const newSvg = tempDiv.querySelector('#loadtest-multi-curve-svg');
    if (!newSvg) return;

    if (newSvg.getAttribute('data-y-max')) {
      svg.setAttribute('data-y-max', newSvg.getAttribute('data-y-max'));
    }
    if (newSvg.getAttribute('data-total-sec')) {
      svg.setAttribute('data-total-sec', newSvg.getAttribute('data-total-sec'));
    }

    const oldScriptsContainer = svg.querySelector('#multi-curve-scripts-container');
    const newScriptsContainer = newSvg.querySelector('#multi-curve-scripts-container');
    if (oldScriptsContainer && newScriptsContainer) {
      oldScriptsContainer.innerHTML = newScriptsContainer.innerHTML;
    }
    const oldSumLine = svg.querySelector('#multi-curve-sum-line');
    const newSumLine = newSvg.querySelector('#multi-curve-sum-line');
    if (oldSumLine && newSumLine) {
      oldSumLine.setAttribute('d', newSumLine.getAttribute('d') || '');
    }
    const oldSumArea = svg.querySelector('#multi-curve-sum-area');
    const newSumArea = newSvg.querySelector('#multi-curve-sum-area');
    if (oldSumArea && newSumArea) {
      oldSumArea.setAttribute('d', newSumArea.getAttribute('d') || '');
    }
    const oldDotsContainer = svg.querySelector('#multi-curve-active-stage-dots');
    const newDotsContainer = newSvg.querySelector('#multi-curve-active-stage-dots');
    if (oldDotsContainer && newDotsContainer) {
      oldDotsContainer.innerHTML = newDotsContainer.innerHTML;
    }
    const oldSumMarkers = svg.querySelector('#multi-curve-sum-markers');
    const newSumMarkers = newSvg.querySelector('#multi-curve-sum-markers');
    if (oldSumMarkers && newSumMarkers) {
      oldSumMarkers.innerHTML = newSumMarkers.innerHTML;
    }

    // Achsen-Raster & Tick-Beschriftungen synchron halten (sonst zeigen die
    // Achsenwerte nach einer Skalierung falsche Zahlen an).
    const oldYTicks = svg.querySelector('#multi-curve-y-ticks');
    const newYTicks = newSvg.querySelector('#multi-curve-y-ticks');
    if (oldYTicks && newYTicks) {
      oldYTicks.innerHTML = newYTicks.innerHTML;
    }
    const oldXTicks = svg.querySelector('#multi-curve-x-ticks');
    const newXTicks = newSvg.querySelector('#multi-curve-x-ticks');
    if (oldXTicks && newXTicks) {
      oldXTicks.innerHTML = newXTicks.innerHTML;
    }

    // Kopf-Kennzahlen (Summen-Peak & Timeline-Gesamtdauer) exakt aus dem Neu-Rendering übernehmen
    const oldPeakBadge = this.mainContainer?.querySelector('#multi-curve-sum-peak-badge');
    const newPeakBadge = tempDiv.querySelector('#multi-curve-sum-peak-badge');
    if (oldPeakBadge && newPeakBadge) {
      oldPeakBadge.textContent = newPeakBadge.textContent;
    }
    const oldDurationBadge = this.mainContainer?.querySelector('#multi-curve-timeline-badge');
    const newDurationBadge = tempDiv.querySelector('#multi-curve-timeline-badge');
    if (oldDurationBadge && newDurationBadge) {
      oldDurationBadge.textContent = newDurationBadge.textContent;
    }
  },

  updateMultiScriptElementsInPlace(scriptId = null, axisFreeze = null) {
    const svg = this.mainContainer?.querySelector('#loadtest-multi-curve-svg');
    if (svg) {
      this.updateMultiSvgInPlace(svg, axisFreeze);
    }

    if (!this.activeScenario) return;
    const isScriptsMode = this._getLoadProfileMode() === 'scripts';
    const isTps = this.activeScenario.workload_type === 'tps';
    const dist = this.activeScenario.scripts_distribution || [];

    let totalAbsoluteVus = 0;
    dist.forEach(d => {
      if (d.allocation_mode === 'absolute') {
        totalAbsoluteVus += (parseInt(d.target_vus, 10) || 0);
      }
    });
    const targetTotal = this.activeScenario.target_vus || 100;
    const remainingVusForPercent = Math.max(0, targetTotal - totalAbsoluteVus);

    // Berechne maximale Timeline-Dauer
    let maxSec = (this.activeScenario.duration_minutes || 15) * 60;
    dist.forEach(d => {
      const off = isScriptsMode ? parseOffsetSeconds(d.start_offset || '0s') : 0;
      const dur = isScriptsMode && d.stages && d.stages.length > 0
        ? d.stages.reduce((acc, st) => acc + (this.parseDurationSec(st.duration_str || st.duration || '2m')), 0)
        : ((this.activeScenario.duration_minutes || 15) * 60);
      if (off + dur > maxSec) maxSec = off + dur;
    });
    if (maxSec <= 0) maxSec = 900;

    dist.forEach(d => {
      if (scriptId && d.script_id !== scriptId) return;

      let effVus = 0;
      if (d.allocation_mode === 'absolute') {
        effVus = parseInt(d.target_vus, 10) || 0;
      } else {
        const weight = parseFloat(d.weight_percent) || 0;
        effVus = Math.round(remainingVusForPercent * (weight / 100));
      }

      // 1. Peak-Last Zelle in Tab 3 Tabelle aktualisieren
      const cell = this.mainContainer?.querySelector(`.script-eff-vus-cell[data-script-id="${d.script_id}"]`);
      if (cell) {
        cell.textContent = `${effVus} ${isTps ? 'TPS' : 'VUs'}`;
      }

      // 2. Mini-Gantt Spur aktualisieren
      const gantt = this.mainContainer?.querySelector(`.mini-gantt-track[data-script-id="${d.script_id}"]`);
      if (gantt) {
        const offSec = isScriptsMode ? parseOffsetSeconds(d.start_offset || '0s') : 0;
        const offPct = Math.min(100, Math.max(0, (offSec / maxSec) * 100));
        let spacer = gantt.querySelector('.mini-gantt-offset-spacer');
        if (offPct > 0) {
          if (!spacer) {
            spacer = document.createElement('div');
            spacer.className = 'mini-gantt-offset-spacer h-full border-r border-dashed tone-warning-bd tone-warning-bg flex items-center justify-center text-[9px] tone-warning-fg font-mono overflow-hidden pointer-events-none';
            gantt.insertBefore(spacer, gantt.firstChild);
          }
          spacer.style.width = `${offPct.toFixed(1)}%`;
          spacer.textContent = `+${this.formatDuration(offSec)}`;
        } else if (spacer) {
          spacer.remove();
        }
      }
    });

    // Hybrid-Sync: Gesamtdauer (max. Endzeit) sowie Einstellungsfelder nachziehen,
    // damit Änderungen an Skriptkurven bidirektional in den Lasttest-Einstellungen landen.
    if (this._getLoadProfileMode() === 'scripts') {
      this._syncGlobalTotalsFromScripts();
    }
    const durField = this.mainContainer?.querySelector('#input-scenario-duration');
    if (durField && durField !== document.activeElement) {
      durField.value = this.activeScenario.duration_minutes;
    }
    const vusField = this.mainContainer?.querySelector('#input-scenario-target-vus');
    if (vusField && vusField !== document.activeElement) {
      vusField.value = this.activeScenario.target_vus;
    }
  },

  initInteractiveMultiCurve() {
    const svg = this.mainContainer?.querySelector('#loadtest-multi-curve-svg');
    if (!svg || !this.activeScenario) return;
    const profileMode = this._getLoadProfileMode();
    const isScriptsMode = profileMode === 'scripts';
    const isPhasesMode = !isScriptsMode;

    const scriptsDist = this.activeScenario.scripts_distribution;
    if (!scriptsDist || scriptsDist.length === 0) return;

    const width = 840;
    const height = 280;
    const padLeft = 60;
    const padRight = 35;
    const padTop = 30;
    const padBottom = 40;
    const graphWidth = width - padLeft - padRight;
    const graphHeight = height - padTop - padBottom;
    const isTps = this.activeScenario.workload_type === 'tps';

    const getSvgCoords = (e) => {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const screenCTM = svg.getScreenCTM();
      if (!screenCTM) return { x: 0, y: 0 };
      return pt.matrixTransform(screenCTM.inverse());
    };

    const indicator = svg.querySelector('#multi-curve-hover-indicator');
    const guideX = svg.querySelector('#multi-curve-guide-x');
    const guideY = svg.querySelector('#multi-curve-guide-y');
    const guideDot = svg.querySelector('#multi-curve-guide-dot');
    const tipBox = svg.querySelector('#multi-curve-tooltip-box');
    const tipText = svg.querySelector('#multi-curve-tooltip-text');

    // Single Source of Truth: die vom Template gerenderte Achsenlänge (data-total-sec)
    const getTotalTimelineSec = () => {
      const attrSec = parseFloat(svg.getAttribute('data-total-sec'));
      if (!isNaN(attrSec) && attrSec > 0) return attrSec;
      return Math.max(60, (this.activeScenario.duration_minutes || 15) * 60);
    };

    const getYMax = () => {
      const attrY = parseFloat(svg.getAttribute('data-y-max'));
      if (!isNaN(attrY) && attrY > 0) return attrY;
      return Math.ceil(Math.max(this.activeScenario.target_vus || 100, 10) * 1.15);
    };

    // Achsen-Einfrierung: Während eines Drags bleiben beide Achsen auf den Werten
    // beim Drag-Start fixiert. Dadurch bleibt die Maus→Wert-Zuordnung stabil und
    // der gegriffene Punkt folgt exakt dem Cursor, statt wegzudriften.
    const freezeAxis = () => ({ yMax: getYMax(), totalSec: getTotalTimelineSec() });

    const updateIndicator = (svgX, svgY, customText = null) => {
      if (!indicator) return;
      const clampedX = Math.max(padLeft, Math.min(padLeft + graphWidth, svgX));
      const clampedY = Math.max(padTop, Math.min(padTop + graphHeight, svgY));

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
        const timeSec = Math.round(((clampedX - padLeft) / graphWidth) * getTotalTimelineSec());
        tipText.textContent = customText || `Timeline: ${this.formatDuration(timeSec)}`;
        const boxX = Math.min(width - padRight - 165, Math.max(padLeft, clampedX - 82));
        const boxY = Math.max(padTop + 2, clampedY - 32);
        tipBox.setAttribute('x', boxX);
        tipBox.setAttribute('y', boxY);
        tipText.setAttribute('x', boxX + 82);
        tipText.setAttribute('y', boxY + 17);
      }
    };

    // Hover über dem SVG
    svg.addEventListener('mousemove', (e) => {
      const coords = getSvgCoords(e);
      if (coords.x >= padLeft && coords.x <= padLeft + graphWidth && coords.y >= padTop && coords.y <= padTop + graphHeight) {
        updateIndicator(coords.x, coords.y);
      }
    });

    svg.addEventListener('mouseleave', () => {
      if (indicator) indicator.style.opacity = '0';
    });

    // 1. Drag & Drop für Start-Offset Handles (↔)
    const startOffsetDrag = (e, scriptId) => {
      if (!isScriptsMode) return;
      e.preventDefault();
      e.stopPropagation();

      const distItem = scriptsDist.find(d => d.script_id === scriptId);
      if (!distItem) return;

      let isDragging = true;
      const frozenAxis = freezeAxis();
      document.body.style.cursor = 'ew-resize';
      document.body.classList.add('select-none');

      const onMouseMove = (ev) => {
        if (!isDragging) return;
        const coords = getSvgCoords(ev);
        const clampedX = Math.max(padLeft, Math.min(padLeft + graphWidth, coords.x));
        const newSec = Math.max(0, Math.round((((clampedX - padLeft) / graphWidth) * frozenAxis.totalSec) / 5) * 5);

        distItem.start_offset = this.formatDuration(newSec);

        // Synchronisiere Tabelleneingaben
        const tabInp = this.mainContainer.querySelector(`.script-offset-input-curve-tab[data-script-id="${scriptId}"]`);
        if (tabInp) tabInp.value = distItem.start_offset;
        const mixInp = this.mainContainer.querySelector(`.script-offset-input[data-script-id="${scriptId}"]`);
        if (mixInp) mixInp.value = distItem.start_offset;

        // Synchronisiere Mini-Gantt
        const gantt = this.mainContainer.querySelector(`.mini-gantt-track[data-script-id="${scriptId}"]`);
        if (gantt) {
          const spacer = gantt.querySelector('.mini-gantt-offset-spacer');
          const offPct = Math.min(100, Math.max(0, (newSec / frozenAxis.totalSec) * 100));
          if (spacer) {
            spacer.style.width = `${offPct.toFixed(1)}%`;
            spacer.textContent = newSec > 0 ? `+${this.formatDuration(newSec)}` : '';
          }
        }

        updateIndicator(clampedX, padTop + graphHeight, `${distItem.script_name || 'Skript'}: Offset ${distItem.start_offset}`);
        this.updateMultiSvgInPlace(svg, frozenAxis);
      };

      const onMouseUp = () => {
        if (!isDragging) return;
        isDragging = false;
        document.body.style.cursor = '';
        document.body.classList.remove('select-none');
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        this.updateMultiScriptElementsInPlace(scriptId);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    };

    // 2. Drag & Drop für Peak Load Handles, Kurven und Stützpunkte (↕)
    const startPeakDrag = (e, scriptId) => {
      if (!isScriptsMode) return;
      e.preventDefault();
      e.stopPropagation();

      const distItem = scriptsDist.find(d => d.script_id === scriptId);
      if (!distItem) return;

      let isDragging = true;
      const frozenAxis = freezeAxis();
      document.body.style.cursor = 'ns-resize';
      document.body.classList.add('select-none');

      const currentYMax = frozenAxis.yMax;

      const onMouseMove = (ev) => {
        if (!isDragging) return;
        const coords = getSvgCoords(ev);
        const clampedY = Math.max(padTop, Math.min(padTop + graphHeight, coords.y));
        const newVus = Math.max(0, Math.round(((padTop + graphHeight - clampedY) / graphHeight) * currentYMax));

        if (distItem.allocation_mode === 'absolute') {
          distItem.target_vus = newVus;
          const absInp = this.mainContainer.querySelector(`.script-absolute-vus-input[data-script-id="${scriptId}"]`);
          if (absInp) absInp.value = newVus;
          const allAbsInp = this.mainContainer.querySelector(`.script-all-tab-vus-input[data-script-id="${scriptId}"]`);
          if (allAbsInp) allAbsInp.value = newVus;
          this.updateMultiScriptElementsInPlace(scriptId, frozenAxis);
        } else {
          const rem = Math.max(1, this._getRemainingVusForPercent());
          const pct = Math.min(100, Math.max(0, Math.round((newVus / rem) * 100)));
          this.adjustScriptWeightsIntelligently(scriptId, pct, frozenAxis);
        }

        // Falls das Skript individuelle Stages hat, skaliere diese proportional
        if (distItem.stages && distItem.stages.length > 0) {
          const oldPeak = Math.max(1, ...distItem.stages.map(st => parseInt(st.target_vus || st.target || 0, 10)));
          if (oldPeak > 0) {
            distItem.stages.forEach(st => {
              const cur = parseInt(st.target_vus || st.target || 0, 10);
              st.target_vus = Math.round((cur / oldPeak) * newVus);
              st.target = st.target_vus;
            });
          }
        }

        const pctLabel = distItem.allocation_mode === 'percent' ? ` (${distItem.weight_percent}%)` : '';
        updateIndicator(coords.x, clampedY, `${distItem.script_name || 'Skript'}: ${newVus} ${isTps ? 'TPS' : 'VUs'}${pctLabel}`);
        this.updateMultiSvgInPlace(svg, frozenAxis);
      };

      const onMouseUp = () => {
        if (!isDragging) return;
        isDragging = false;
        document.body.style.cursor = '';
        document.body.classList.remove('select-none');
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        // Summenkurve & globale Stufen aus den Skripten nachziehen (Skript → Global)
        this._recomputeGlobalSumStages();
        this.updateMultiScriptElementsInPlace(scriptId);
        this.fetchCapacityPreview();
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    };

    // 2b. Drag & Drop für Stufen-Punkte (Bidirektional mit Stufen-Editor: ↕ VUs, ↔ Dauer)
    const startStagePointDrag = (e, group) => {
      if ((isPhasesMode && this.curveScope !== 'all') || (isScriptsMode && this.curveScope === 'all')) return;
      e.preventDefault();
      e.stopPropagation();

      const stageIdx = parseInt(group.getAttribute('data-stage-index'), 10);
      const stages = this._getActiveStages();
      if (isNaN(stageIdx) || stageIdx < 0 || stageIdx >= stages.length) return;

      let isDragging = true;
      const frozenAxis = freezeAxis();
      document.body.style.cursor = 'grabbing';
      document.body.classList.add('select-none');

      let offsetSec = 0;
      if (this.curveScope !== 'all') {
        const dist = (this.activeScenario.scripts_distribution || []).find(d => d.script_id === this.curveScope);
        offsetSec = parseOffsetSeconds(dist?.start_offset || '0s');
      }

      // Berechne kumulative Sekunden vor dieser Stufe
      let prevSec = offsetSec;
      for (let i = 0; i < stageIdx; i++) {
        prevSec += (parseInt(stages[i].duration_seconds, 10) || this.parseDurationSec(stages[i].duration_str || '2m') || 60);
      }

      const currentYMax = frozenAxis.yMax;
      const currentTotalSec = frozenAxis.totalSec;

      const onMouseMove = (ev) => {
        if (!isDragging) return;
        const coords = getSvgCoords(ev);

        // VERTICAL: VUs anpassen (Snapping bei 0)
        let newVus = Math.round(((padTop + graphHeight - coords.y) / graphHeight) * currentYMax);
        if (newVus < 4) newVus = 0;
        if (newVus > Math.round(currentYMax * 1.5)) newVus = Math.round(currentYMax * 1.5);
        newVus = Math.max(0, newVus);

        // HORIZONTAL: Dauer anpassen (mindestens 15s)
        const targetSec = Math.round(((coords.x - padLeft) / graphWidth) * currentTotalSec);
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

        // Live Update der Tabellenfelder im Stufen-Editor
        const row = this.mainContainer?.querySelector(`.stage-row[data-stage-index="${stageIdx}"]`);
        if (row) {
          const targetInp = row.querySelector('.stage-field-target');
          if (targetInp) targetInp.value = newVus;
          const durInp = row.querySelector('.stage-field-duration');
          if (durInp) durInp.value = stages[stageIdx].duration_str;
          const typeSel = row.querySelector('.stage-field-type');
          if (typeSel) typeSel.value = stages[stageIdx].ramp_type;
        }

        const pointX = padLeft + ((prevSec + newDurationSec) / currentTotalSec) * graphWidth;
        const pointY = padTop + graphHeight - (newVus / currentYMax) * graphHeight;
        group.setAttribute('transform', `translate(${pointX.toFixed(1)}, ${pointY.toFixed(1)})`);
        const label = group.querySelector('.point-label');
        if (label) label.textContent = `${newVus} ${isTps ? 'TPS' : 'VUs'}`;

        updateIndicator(pointX, pointY, `Stufe ${stageIdx + 1}: ${newVus} ${isTps ? 'TPS' : 'VUs'} • ${stages[stageIdx].duration_str}`);
        this.updateMultiSvgInPlace(svg, frozenAxis);
      };

      const onMouseUp = () => {
        if (!isDragging) return;
        isDragging = false;
        document.body.style.cursor = '';
        document.body.classList.remove('select-none');
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);

        if (this.curveScope !== 'all') {
          if (isScriptsMode) this._recomputeGlobalSumStages();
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
    };

    // Event Delegation auf dem SVG für Drag & Drop (Stufen-Punkte, Offset & Peak/Last)
    svg.addEventListener('mousedown', (e) => {
      const stagePointGroup = e.target.closest('.curve-point-group');
      if (stagePointGroup) {
        startStagePointDrag(e, stagePointGroup);
        return;
      }

      const offsetHandle = e.target.closest('.script-offset-handle-group');
      if (offsetHandle) {
        const scriptId = offsetHandle.getAttribute('data-script-id');
        if (scriptId) {
          this.selectScriptCurve(scriptId, true);
          startOffsetDrag(e, scriptId);
        }
        return;
      }

      const peakTarget = e.target.closest('.script-peak-handle-group, .script-curve-line, .script-curve-point');
      if (peakTarget) {
        const scriptId = peakTarget.getAttribute('data-script-id');
        if (scriptId) {
          this.selectScriptCurve(scriptId, true);
          startPeakDrag(e, scriptId);
        }
        return;
      }
    });

    // Klick auf Graphen-Oberfläche zum dynamischen Einfügen einer Stufe
    const clickSurface = svg.querySelector('#curve-add-point-surface');
    if (clickSurface) {
      clickSurface.addEventListener('click', (e) => {
        if ((isPhasesMode && this.curveScope !== 'all') || (isScriptsMode && this.curveScope === 'all')) return;
        if (e.target.closest('.curve-point-group, .script-offset-handle-group, .script-peak-handle-group')) return;
        // Global-Ansicht als reine Summe (Skripte haben eigene Kurven): keine unsichtbaren Global-Stufen einfügen
        if (this.curveScope === 'all' && svg.querySelector('#multi-curve-sum-markers')) return;
        const coords = getSvgCoords(e);
        const currentTotalSec = getTotalTimelineSec();
        const currentYMax = parseFloat(svg.getAttribute('data-y-max')) || Math.ceil((this.activeScenario.target_vus || 100) * 1.15);

        let offsetSec = 0;
        if (this.curveScope !== 'all') {
          const dist = (this.activeScenario.scripts_distribution || []).find(d => d.script_id === this.curveScope);
          offsetSec = parseOffsetSeconds(dist?.start_offset || '0s');
        }

        const clickSec = Math.round(((coords.x - padLeft) / graphWidth) * currentTotalSec) - offsetSec;
        if (clickSec < 0) return;

        let clickVus = Math.round(((padTop + graphHeight - coords.y) / graphHeight) * currentYMax);
        if (clickVus < 4) clickVus = 0;
        clickVus = Math.max(0, clickVus);

        const stages = this._getActiveStages();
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
          stages.push({
            target_vus: clickVus,
            duration_seconds: 60,
            duration_str: '1m',
            ramp_type: clickVus === 0 ? 'ramp-down' : 'steady-state',
            description: `Stufe ${stages.length + 1}`
          });
        }

        if (this.curveScope !== 'all') {
          if (isScriptsMode) this._recomputeGlobalSumStages();
        } else {
          this._syncScenarioMetricsFromStages();
        }

        this.render();
        this.fetchCapacityPreview();
      });
    }

    // 3. Drag & Drop auf Mini-Gantt Balken in der Tabelle
    this.mainContainer.querySelectorAll('.mini-gantt-track').forEach(track => {
      track.addEventListener('mousedown', (e) => {
        if (!isScriptsMode) return;
        const scriptId = track.getAttribute('data-script-id');
        if (scriptId) this.selectScriptCurve(scriptId, true);
        const distItem = scriptsDist.find(d => d.script_id === scriptId);
        if (!distItem) return;

        let isDragging = true;
        const frozenAxis = freezeAxis();
        document.body.style.cursor = 'ew-resize';
        document.body.classList.add('select-none');

        const updateFromTrack = (ev) => {
          const rect = track.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
          const newSec = Math.max(0, Math.round((ratio * frozenAxis.totalSec) / 5) * 5);
          distItem.start_offset = this.formatDuration(newSec);

          const tabInp = this.mainContainer.querySelector(`.script-offset-input-curve-tab[data-script-id="${scriptId}"]`);
          if (tabInp) tabInp.value = distItem.start_offset;
          const mixInp = this.mainContainer.querySelector(`.script-offset-input[data-script-id="${scriptId}"]`);
          if (mixInp) mixInp.value = distItem.start_offset;

          this.updateMultiSvgInPlace(svg, frozenAxis);
        };

        updateFromTrack(e);

        const onMouseMove = (ev) => {
          if (!isDragging) return;
          updateFromTrack(ev);
        };

        const onMouseUp = () => {
          if (!isDragging) return;
          isDragging = false;
          document.body.style.cursor = '';
          document.body.classList.remove('select-none');
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
          this.updateMultiScriptElementsInPlace(scriptId);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      });
    });
  }
};
