/** Reine Template-Funktionen: Multi-Skript-SVG-Lastkurve. */
import { escapeHtml } from '../../../utils/html.js';
import { SCRIPT_PALETTE, parseOffsetSeconds, formatSecondsToDuration } from './loadtest_curve_single.template.js?v=20261022f';

/**
 * Coerces numeric SVG coordinates, dimensions, and opacities to finite numbers.
 */
function toFiniteNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Erzeugt einen simultanen SVG-Multikurven-Graphen für alle zugewiesenen Skripte mit Start-Offsets
 */
export function renderSvgMultiScriptLoadCurve({
  scenario,
  scriptsDist = [],
  cleanScripts = [],
  isTps = false,
  hiddenScriptIds = new Set(),
  selectedScriptId = null,
  curveScope = 'all',
  activeStages = [],
  yMaxOverride = null,
  totalSecOverride = null
}) {
  if (!scriptsDist || scriptsDist.length === 0) {
    return `
      <div class="relative w-full bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] p-8 text-center space-y-3">
        <div class="w-12 h-12 rounded-xl tone-info-bg border tone-info-bd flex items-center justify-center mx-auto tone-info-fg">
          <i data-lucide="git-merge" class="w-6 h-6"></i>
        </div>
        <h4 class="text-sm font-bold text-[var(--text-main)]">Keine Skripte für den Gesamtgraphen aktiv</h4>
        <p class="text-xs text-[var(--text-muted)] max-w-md mx-auto">
          Weisen Sie im Tab "Workload &amp; Skript-Mix" mindestens ein Skript zu, um den kombinierten Lastverlauf mit Zeitversatz (Offsets) zu visualisieren.
        </p>
        <button class="controller-tab-btn px-3 py-1.5 tone-info-solid hover-tone-info-solid text-white rounded text-xs font-semibold shadow-sm inline-flex items-center gap-1.5 transition-colors" data-tab="scripts">
          <i data-lucide="file-code" class="w-3.5 h-3.5"></i>
          <span>Zum Workload &amp; Skript-Mix wechseln</span>
        </button>
      </div>
    `;
  }

  const width = 840;
  const height = 280;
  const padLeft = 60;
  const padRight = 35;
  const padTop = 30;
  const padBottom = 40;
  const graphWidth = width - padLeft - padRight;
  const graphHeight = height - padTop - padBottom;
  const profileMode = scenario?.load_profile_mode === 'scripts' ? 'scripts' : 'phases';
  const isScriptsMode = profileMode === 'scripts';
  const isPhasesMode = !isScriptsMode;

  const parseSec = (st) => {
    if (typeof st.duration_seconds === 'number' && !isNaN(st.duration_seconds) && st.duration_seconds > 0) {
      return st.duration_seconds;
    }
    // Zusammengesetzte Werte wie "25m 30s" korrekt parsen
    return parseOffsetSeconds(st.duration_str || st.duration || '2m') || 60;
  };

  const parseVus = (st) => {
    if (st.target_vus !== undefined && st.target_vus !== null) return parseInt(st.target_vus, 10) || 0;
    if (st.target !== undefined && st.target !== null) return parseInt(st.target, 10) || 0;
    return 0;
  };

  // Effektive VUs für prozentuale Skripte berechnen
  let totalAbsoluteVus = 0;
  scriptsDist.forEach(d => {
    if (d.allocation_mode === 'absolute') {
      totalAbsoluteVus += (parseInt(d.target_vus, 10) || 0);
    }
  });
  const targetTotal = scenario.target_vus || 100;
  const remainingVusForPercent = Math.max(0, targetTotal - totalAbsoluteVus);

  const globalStages = scenario.stages && scenario.stages.length > 0
    ? scenario.stages
    : [{ target_vus: targetTotal, duration_seconds: (scenario.duration_minutes || 15) * 60 }];

  const globalMaxStageVus = Math.max(1, ...globalStages.map(parseVus));

  // Datenmodell je Skript aufbauen
  const scriptCurves = scriptsDist.map((dist, idx) => {
    const palette = SCRIPT_PALETTE[idx % SCRIPT_PALETTE.length];
    const offsetSec = isScriptsMode ? parseOffsetSeconds(dist.start_offset || '0s') : 0;
    const isHidden = hiddenScriptIds.has(dist.script_id);

    let effectivePeakVus = 0;
    if (dist.allocation_mode === 'absolute') {
      effectivePeakVus = parseInt(dist.target_vus, 10) || 0;
    } else {
      const weight = parseFloat(dist.weight_percent) || 0;
      effectivePeakVus = Math.round(remainingVusForPercent * (weight / 100));
    }

    const globalTotalDurSec = globalStages.reduce((acc, st) => acc + parseSec(st), 0) || ((scenario.duration_minutes || 15) * 60);
    const followsGlobalTemplate = isPhasesMode || (!dist.has_custom_duration && !(dist.stages && dist.stages.length > 0));
    // Skripte ohne eigene Dauer/Stufen folgen exakt dem globalen Stufenprofil (deckungsgleich mit den globalen Punkten)
    const targetScriptDurationSec = followsGlobalTemplate
      ? globalTotalDurSec
      : (dist.duration_seconds
        || (dist.duration_str ? parseOffsetSeconds(dist.duration_str) : null)
        || ((scenario.duration_minutes || 15) * 60));

    let scriptStages = [];
    if (isScriptsMode && dist.stages && dist.stages.length > 0) {
      scriptStages = dist.stages.map(st => ({
        duration_seconds: parseSec(st),
        target_vus: parseVus(st)
      }));
    } else {
      const globalTotalDur = globalStages.reduce((acc, st) => acc + parseSec(st), 0) || ((scenario.duration_minutes || 15) * 60);
      const durRatio = targetScriptDurationSec / globalTotalDur;

      scriptStages = globalStages.map(st => {
        const dur = Math.max(5, Math.round(parseSec(st) * durRatio));
        const stageVus = parseVus(st);
        const scaledVus = Math.round((stageVus / globalMaxStageVus) * effectivePeakVus);
        return {
          duration_seconds: dur,
          target_vus: scaledVus
        };
      });
    }

    const scriptDurationSec = scriptStages.reduce((acc, st) => acc + st.duration_seconds, 0) || targetScriptDurationSec;

    const keyframes = [];
    keyframes.push({ timeSec: 0, vus: 0 });
    if (offsetSec > 0) {
      keyframes.push({ timeSec: offsetSec, vus: 0 });
    }

    let curSec = offsetSec;
    scriptStages.forEach(st => {
      curSec += st.duration_seconds;
      keyframes.push({ timeSec: curSec, vus: st.target_vus });
    });

    // Falls die letzte Stufe Last > 0 hat, sauber auf 0 herunterfahren beim Ende des Skripts
    if (keyframes.length > 0 && keyframes[keyframes.length - 1].vus > 0) {
      keyframes.push({ timeSec: curSec, vus: 0 });
    }

    const endSec = curSec;
    const maxVusInScript = Math.max(effectivePeakVus, ...keyframes.map(k => k.vus));

    return {
      script_id: dist.script_id,
      script_name: dist.script_name || 'Skript',
      palette,
      offsetSec,
      scriptDurationSec,
      endSec,
      effectivePeakVus: maxVusInScript,
      keyframes,
      isHidden,
      pacing: dist.pacing_seconds || '1s',
      allocation_mode: dist.allocation_mode || 'percent',
      hasCustomStages: !!(dist.stages && dist.stages.length > 0)
    };
  });

  // Maximale Gesamtzeit auf der X-Achse
  let totalTimelineSec = (scenario.duration_minutes || 15) * 60;
  scriptCurves.forEach(sc => {
    if (sc.endSec > totalTimelineSec) {
      totalTimelineSec = sc.endSec;
    }
  });
  if (totalTimelineSec <= 0) totalTimelineSec = 900;
  // Optionales Einfrieren der X-Achse während einer Drag-Interaktion
  if (totalSecOverride > 0) totalTimelineSec = totalSecOverride;

  // Interpolation für Skript-VUs zu beliebigem Zeitpunkt t
  const getScriptVusAt = (sc, t) => {
    if (t < sc.offsetSec) return 0;
    if (t >= sc.endSec) {
      return 0;
    }
    for (let i = 0; i < sc.keyframes.length - 1; i++) {
      const k1 = sc.keyframes[i];
      const k2 = sc.keyframes[i + 1];
      if (t >= k1.timeSec && t <= k2.timeSec) {
        if (k2.timeSec === k1.timeSec) return k2.vus;
        const ratio = (t - k1.timeSec) / (k2.timeSec - k1.timeSec);
        return k1.vus + ratio * (k2.vus - k1.vus);
      }
    }
    return 0;
  };

  // Stützpunkte für die algebraische Gesamtsummenkurve (unabhängig von visueller Ausblendung!)
  const timestampsSet = new Set([0, totalTimelineSec]);
  scriptCurves.forEach(sc => {
    sc.keyframes.forEach(k => timestampsSet.add(k.timeSec));
    timestampsSet.add(sc.endSec);
  });
  const sortedTimestamps = Array.from(timestampsSet).sort((a, b) => a - b);

  const sumPoints = sortedTimestamps.map(t => {
    let totalAtT = 0;
    scriptCurves.forEach(sc => {
      totalAtT += getScriptVusAt(sc, t);
    });
    return { timeSec: t, vus: Math.round(totalAtT * 10) / 10 };
  });

  const peakSumVus = Math.max(scenario.target_vus || 0, ...sumPoints.map(p => p.vus));
  // Optionales Einfrieren der Y-Achse während einer Drag-Interaktion
  const yMax = yMaxOverride > 0 ? yMaxOverride : Math.ceil(Math.max(peakSumVus, 10) * 1.15);

  const toX = (sec) => padLeft + (sec / totalTimelineSec) * graphWidth;
  const toY = (vus) => padTop + graphHeight - (vus / yMax) * graphHeight;

  // Summenkurven-Pfade
  const sumSvgPoints = sumPoints.map(p => ({ x: toX(p.timeSec), y: toY(p.vus), vus: p.vus, timeSec: p.timeSec }));
  const sumPathD = sumSvgPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const sumAreaD = `${sumPathD} L ${sumSvgPoints[sumSvgPoints.length - 1].x.toFixed(1)} ${(padTop + graphHeight).toFixed(1)} L ${padLeft} ${(padTop + graphHeight).toFixed(1)} Z`;

  // Berechne interaktive Stufen-Punkte für den aktuell im Stufen-Editor aktiven Scope (Global oder Skript)
  let activeOffsetSec = 0;
  let stagesToUse = [];
  let activeStrokeColor = '#38bdf8';

  // Globale Stufen sind nur dann deckungsgleich mit der Summenkurve, wenn alle Skripte dem globalen Profil folgen
  // (keine eigenen Stufen, keine eigene Dauer, kein Offset). Sonst ist die Summe ein Ergebnis der Skript-Kurven.
  const globalTemplateDrivesSum = scriptsDist.every(d =>
    isPhasesMode || (
      !d.has_custom_duration
      && !(d.stages && d.stages.length > 0)
      && parseOffsetSeconds(d.start_offset || '0s') === 0
    )
  );
  const showReadonlySumMarkers = curveScope === 'all' && (isScriptsMode || !globalTemplateDrivesSum);

  if (curveScope === 'all') {
    stagesToUse = isScriptsMode ? [] : (showReadonlySumMarkers
      ? []
      : (activeStages && activeStages.length > 0 ? activeStages : (scenario.stages || [])));
    activeOffsetSec = 0;
    activeStrokeColor = '#38bdf8';
  } else {
    const matchedDist = scriptsDist.find(d => d.script_id === curveScope);
    stagesToUse = isScriptsMode
      ? (activeStages && activeStages.length > 0 ? activeStages : (matchedDist?.stages || []))
      : [];
    activeOffsetSec = isScriptsMode && matchedDist ? parseOffsetSeconds(matchedDist.start_offset || '0s') : 0;
    const matchedCurve = scriptCurves.find(c => c.script_id === curveScope);
    activeStrokeColor = matchedCurve ? matchedCurve.palette.stroke : '#38bdf8';
  }

  let stageCumSec = activeOffsetSec;
  const activeStagePoints = (stagesToUse || []).map((st, idx) => {
    stageCumSec += parseSec(st);
    const vus = parseVus(st);
    return {
      idx,
      timeSec: stageCumSec,
      vus,
      x: toX(stageCumSec),
      y: toY(vus),
      stage: st
    };
  });

  // Labels entrümpeln: nur bei Laständerung (keine 0-VU- oder Wiederholungswerte) und ohne Überlappung.
  // Ausgeblendete Labels erscheinen beim Hover über den Punkt (CSS: .point-label-wrap.is-collapsed).
  const LABEL_W = 56;
  const LABEL_H = 16;
  const declutterLabels = (points) => {
    const shownBoxes = [];
    return points.map((p, i) => {
      const prevVus = i > 0 ? points[i - 1].vus : 0;
      let showLabel = p.vus > 0 && Math.round(p.vus) !== Math.round(prevVus);
      if (showLabel && shownBoxes.some(b => Math.abs(b.x - p.x) < LABEL_W && Math.abs(b.y - p.y) < LABEL_H)) {
        showLabel = false;
      }
      if (showLabel) shownBoxes.push({ x: p.x, y: p.y });
      return { ...p, showLabel };
    });
  };
  const activeStagePointsWithLabels = declutterLabels(activeStagePoints);

  // Readonly-Marker exakt auf den Knickpunkten der Summenkurve (kollineare Zwischenpunkte entfallen)
  const sumVertexPoints = !showReadonlySumMarkers ? [] : sumSvgPoints.filter((p, i, arr) => {
    if (i === 0 || i === arr.length - 1) return false;
    const a = arr[i - 1];
    const b = arr[i + 1];
    const cross = (p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x);
    return Math.abs(cross) > 30;
  });
  const sumMarkersWithLabels = declutterLabels(sumVertexPoints);

  // Pfade je Einzelskript
  // Sortiere Kurven so, dass das selektierte Skript zuletzt (im Vordergrund des SVG) gezeichnet wird
  const orderedCurves = [...scriptCurves].sort((a, b) => {
    if (a.script_id === selectedScriptId) return 1;
    if (b.script_id === selectedScriptId) return -1;
    return 0;
  });

  const scriptSvgRenderings = orderedCurves.map(sc => {
    if (sc.isHidden) return '';
    const safeScriptId = escapeHtml(sc.script_id);
    const safeStroke = escapeHtml(sc.palette.stroke);
    const safeFill = escapeHtml(sc.palette.fill);
    const isSelected = selectedScriptId === sc.script_id;
    const isAnySelected = Boolean(selectedScriptId);
    const groupOpacity = toFiniteNumber(isAnySelected ? (isSelected ? 1 : 0.35) : 1, 1);
    const strokeWidth = isSelected ? '3.8' : '2.8';

    const pts = sc.keyframes.map(k => ({
      x: toFiniteNumber(toX(k.timeSec), padLeft),
      y: toFiniteNumber(toY(k.vus), padTop + graphHeight),
      sec: toFiniteNumber(k.timeSec, 0),
      vus: toFiniteNumber(k.vus, 0)
    }));

    if (sc.endSec < totalTimelineSec) {
      pts.push({
        x: toFiniteNumber(toX(totalTimelineSec), padLeft + graphWidth),
        y: toFiniteNumber(toY(0), padTop + graphHeight),
        sec: toFiniteNumber(totalTimelineSec, 0),
        vus: 0
      });
    }

    const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaD = `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padTop + graphHeight).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padTop + graphHeight).toFixed(1)} Z`;

    const delayLine = sc.offsetSec > 0 ? `
      <line 
        x1="${toFiniteNumber(toX(0), padLeft).toFixed(1)}" 
        y1="${(padTop + graphHeight).toFixed(1)}" 
        x2="${toFiniteNumber(toX(sc.offsetSec), padLeft).toFixed(1)}" 
        y2="${(padTop + graphHeight).toFixed(1)}" 
        stroke="${safeStroke}" 
        stroke-width="${isSelected ? '3.5' : '2.5'}" 
        stroke-dasharray="4,4" 
        stroke-opacity="${isSelected ? '0.9' : '0.6'}" 
      />
      <text 
        x="${((toFiniteNumber(toX(0), padLeft) + toFiniteNumber(toX(sc.offsetSec), padLeft)) / 2).toFixed(1)}" 
        y="${(padTop + graphHeight - 6).toFixed(1)}" 
        fill="${safeStroke}" 
        font-size="9" 
        font-weight="bold" 
        text-anchor="middle" 
        opacity="0.85"
      >
        +${escapeHtml(formatSecondsToDuration(sc.offsetSec))}
      </text>
    ` : '';

    // Stützpunkte nur zeigen, wenn nichts fokussiert ist oder dies das fokussierte Skript ohne eigene Stufen-Punkte ist
    const isEditedInStageEditor = curveScope === sc.script_id;
    const showDots = isScriptsMode && isSelected && !isEditedInStageEditor;
    const dots = !showDots ? '' : pts.filter(p => p.sec >= sc.offsetSec).map((p) => `
      <g class="script-curve-point cursor-ns-resize select-none" data-script-id="${safeScriptId}" transform="translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)})" title="Last an diesem Stützpunkt anpassen (↕)">
        <circle cx="0" cy="0" r="${isSelected ? 12 : 10}" fill="transparent" class="cursor-ns-resize" />
        <circle cx="0" cy="0" r="${isSelected ? 5 : 4}" fill="${safeStroke}" stroke="${isSelected ? '#ffffff' : '#0f172a'}" stroke-width="${isSelected ? 2 : 1.5}" class="cursor-ns-resize pointer-events-none" />
      </g>
    `).join('');

    const offsetHandle = isScriptsMode ? `
      <g class="script-offset-handle-group cursor-ew-resize select-none" data-script-id="${safeScriptId}" transform="translate(${toFiniteNumber(toX(sc.offsetSec), padLeft).toFixed(1)}, ${(padTop + graphHeight).toFixed(1)})" title="Start-Offset per Drag &amp; Drop verschieben (↔)">
        <circle cx="0" cy="0" r="${isSelected ? 22 : 16}" fill="transparent" class="cursor-ew-resize" />
        <rect x="${isSelected ? -9 : -7.5}" y="${isSelected ? -9 : -7.5}" width="${isSelected ? 18 : 15}" height="${isSelected ? 18 : 15}" rx="3.5" transform="rotate(45)" fill="${safeStroke}" stroke="${isSelected ? '#ffffff' : '#0f172a'}" stroke-width="${isSelected ? 2.5 : 2}" class="cursor-ew-resize transition-transform hover:scale-125 shadow-lg ${isSelected ? 'animate-pulse' : ''}" />
        <text x="0" y="${isSelected ? 3.5 : 3}" fill="${isSelected ? '#ffffff' : '#0f172a'}" font-size="${isSelected ? 10 : 9}" font-weight="900" text-anchor="middle" class="pointer-events-none select-none">↔</text>
      </g>
    ` : '';

    const peakPts = pts.filter(p => p.sec >= sc.offsetSec && p.vus > 0);
    const maxV = Math.max(0, ...pts.map(p => p.vus));
    let primaryPeak = peakPts.find(p => p.vus === maxV) || peakPts[0];
    if (!primaryPeak) {
      const midSec = sc.offsetSec + Math.max(10, Math.round((sc.scriptDurationSec || 60) / 2));
      primaryPeak = {
        x: toFiniteNumber(toX(Math.min(midSec, totalTimelineSec)), padLeft),
        y: toFiniteNumber(toY(0), padTop + graphHeight),
        sec: midSec,
        vus: 0
      };
    }

    const rawAllocWeight = scriptsDist.find(d => d.script_id === sc.script_id)?.weight_percent;
    const allocPercent = sc.allocation_mode === 'percent'
      ? ` (${toFiniteNumber(rawAllocWeight, 0)}%)`
      : '';

    const peakHandle = isScriptsMode ? `
      <g class="script-peak-handle-group cursor-ns-resize select-none" data-script-id="${safeScriptId}" transform="translate(${toFiniteNumber(primaryPeak.x, padLeft).toFixed(1)}, ${toFiniteNumber(primaryPeak.y, padTop + graphHeight).toFixed(1)})" title="Ziel-Last / Anteil per Drag &amp; Drop anpassen (↕)">
        <circle cx="0" cy="0" r="${isSelected ? 20 : 16}" fill="transparent" class="cursor-ns-resize" />
        <circle cx="0" cy="0" r="${isSelected ? 7.5 : 6}" fill="${safeStroke}" stroke="#ffffff" stroke-width="2" class="cursor-ns-resize transition-transform hover:scale-125 shadow" />
        ${(isSelected && !isEditedInStageEditor) ? `
        <text x="0" y="-10" fill="${safeStroke}" font-size="${isSelected ? 11 : 10}" font-weight="bold" text-anchor="middle" class="pointer-events-none drop-shadow">
          ${toFiniteNumber(primaryPeak.vus, 0)} ${isTps ? 'TPS' : 'VUs'}${escapeHtml(allocPercent)}
        </text>` : ''}
      </g>
    ` : '';

    return `
      <g class="script-curve-group transition-all duration-200" data-script-id="${safeScriptId}" style="opacity: ${groupOpacity};">
        ${delayLine}
        <path d="${areaD}" fill="${safeFill}" />
        <path class="script-curve-line ${isScriptsMode ? 'cursor-ns-resize' : ''}" data-script-id="${safeScriptId}" d="${pathD}" fill="none" stroke="${safeStroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" title="${isScriptsMode ? 'Kurve nach oben/unten ziehen zur Lastanpassung (↕)' : 'Im Phasen-Modell ist die Skriptkurve aus dem globalen Profil abgeleitet.'}" />
        ${dots}
        ${offsetHandle}
        ${isEditedInStageEditor ? '' : peakHandle}
      </g>
    `;
  }).join('');

  // Grid Lines Y
  const yTicks = [0, 0.25, 0.5, 0.75, 1.0].map(ratio => {
    const yVal = Math.round(ratio * yMax);
    const yPos = padTop + graphHeight - ratio * graphHeight;
    return `
      <line x1="${padLeft}" y1="${yPos}" x2="${width - padRight}" y2="${yPos}" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="3,3" />
      <text x="${padLeft - 8}" y="${yPos + 4}" fill="currentColor" fill-opacity="0.45" font-size="10" text-anchor="end">${yVal}</text>
    `;
  }).join('');

  // Grid Lines X
  const xTicksCount = 6;
  const xTicks = Array.from({ length: xTicksCount + 1 }).map((_, i) => {
    const ratio = i / xTicksCount;
    const sec = Math.round(ratio * totalTimelineSec);
    const min = Math.round(sec / 60);
    const xPos = padLeft + ratio * graphWidth;
    return `
      <line x1="${xPos}" y1="${padTop}" x2="${xPos}" y2="${padTop + graphHeight}" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="3,3" />
      <text x="${xPos}" y="${padTop + graphHeight + 18}" fill="currentColor" fill-opacity="0.45" font-size="10" text-anchor="middle">${min}m</text>
    `;
  }).join('');

  return `
    <div class="relative w-full overflow-hidden bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] p-4 shadow-inner space-y-3">
      <!-- Kopfzeile mit Legende und Gesamt-Kennzahlen -->
      <div class="flex items-center justify-between text-xs text-[var(--text-muted)] px-1 flex-wrap gap-2">
        <div class="flex items-center gap-2">
          <span class="font-semibold flex items-center gap-1.5 text-[var(--text-main)]">
            <i data-lucide="git-merge" class="w-4 h-4 tone-info-fg"></i>
            Multi-Skript Lastkurven-Überlagerung (Gleichzeitiger Verlauf)
          </span>
          <span class="text-[10px] text-[var(--text-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 rounded border border-[var(--border-color)]">
            ${isScriptsMode
              ? '🖱️ Skript-Modell: ↔ Raute = Start-Offset • ↕ Punkte = Skript-Last'
              : '🖱️ Phasen-Modell: Nur die globale Summenkurve und der globale Stufen-Editor sind editierbar'}
          </span>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <span class="flex items-center gap-1 text-[11px] font-mono tone-info-fg tone-info-bg px-2.5 py-0.5 rounded border tone-info-bd">
            <span class="w-3 h-0.5 border-t-2 border-dashed tone-info-bd inline-block"></span>
            <strong id="multi-curve-sum-peak-badge">Summen-Peak: ${Math.round(peakSumVus)} ${isTps ? 'TPS' : 'VUs'}</strong>
          </span>
          <span class="text-[11px] font-mono bg-[var(--bg-main)] text-[var(--text-muted)] px-2.5 py-0.5 rounded border border-[var(--border-color)]">
            <strong id="multi-curve-timeline-badge">Timeline-Gesamtdauer: ${Math.round(totalTimelineSec / 60)} min (${totalTimelineSec}s)</strong>
          </span>
        </div>
      </div>

      <!-- Interaktive Legende über dem SVG mit Sichtbarkeits-Toggle & Selektion -->
      <div id="multi-curve-legend-container" class="flex flex-wrap items-center gap-2 px-1 py-1.5 bg-[var(--bg-main)]/60 rounded-md border border-[var(--border-color)]">
        <div class="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] pr-2 border-r border-[var(--border-color)]">
          <span class="w-3 h-0.5 border-t-2 border-dashed tone-info-bd inline-block"></span>
          <span>Gesamtsumme</span>
        </div>
        ${scriptCurves.map(sc => {
          const isSelected = selectedScriptId === sc.script_id;
          const safeScriptId = escapeHtml(sc.script_id);
          const safeStroke = escapeHtml(sc.palette.stroke);
          return `
          <div 
            class="multi-curve-legend-item flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition-all border cursor-pointer select-none ${
              sc.isHidden 
                ? 'opacity-40 bg-[var(--bg-card)] border-[var(--border-color)] text-[var(--text-muted)]' 
                : `${sc.palette.bg} ${sc.palette.text} ${sc.palette.border} ${isSelected ? 'ring-2 tone-info-ring font-bold shadow-sm' : 'hover:opacity-90'}`
            }"
            data-script-id="${safeScriptId}"
            title="Klicken zum Fokussieren dieses Skripts im Graphen"
          >
            <button 
              type="button" 
              class="btn-toggle-script-curve-visibility p-0.5 hover:bg-black/10 rounded transition-colors mr-0.5"
              data-script-id="${safeScriptId}"
              title="${sc.isHidden ? 'Kurve im Graphen einblenden' : 'Kurve im Graphen ausblenden'}"
            >
              <span class="w-2.5 h-2.5 rounded-full inline-block ${sc.isHidden ? 'border border-current bg-transparent' : ''}" style="${sc.isHidden ? '' : `background-color: ${safeStroke};`}"></span>
            </button>
            <span class="script-legend-name ${sc.isHidden ? 'line-through text-[var(--text-muted)]' : ''}">${escapeHtml(sc.script_name)}</span>
            <span class="text-[10px] opacity-80 font-mono">(${sc.offsetSec > 0 ? `+${escapeHtml(formatSecondsToDuration(sc.offsetSec))}, ` : ''}${toFiniteNumber(sc.effectivePeakVus, 0)} ${isTps ? 'TPS' : 'VUs'})</span>
          </div>
        `;
        }).join('')}
      </div>

      <!-- SVG Chart -->
      <div class="w-full overflow-x-auto">
        <svg id="loadtest-multi-curve-svg" viewBox="0 0 ${width} ${height}" data-y-max="${yMax}" data-total-sec="${totalTimelineSec}" class="w-full h-auto text-[var(--text-main)] select-none">
          <defs>
            <linearGradient id="multiCurveSumGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22" />
              <stop offset="70%" stop-color="#38bdf8" stop-opacity="0.05" />
              <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.0" />
            </linearGradient>
          </defs>

          <!-- Grid Lines (per In-Place-Update synchronisierbar) -->
          <g id="multi-curve-y-ticks">${yTicks}</g>
          <g id="multi-curve-x-ticks">${xTicks}</g>

          <!-- Achsenbeschriftung Y -->
          <text x="14" y="${padTop + graphHeight / 2}" fill="currentColor" fill-opacity="0.5" font-size="10" text-anchor="middle" transform="rotate(-90 14 ${padTop + graphHeight / 2})" font-weight="500">
            ${isTps ? 'Transaktionen / Sek' : 'Virtuelle Benutzer (VUs)'}
          </text>
          <!-- Achsenbeschriftung X -->
          <text x="${padLeft + graphWidth / 2}" y="${height - 6}" fill="currentColor" fill-opacity="0.5" font-size="10" text-anchor="middle" font-weight="500">
            Szenario-Timeline (Minuten)
          </text>

          <!-- Klick-Fläche zum dynamischen Hinzufügen von Stufen in die aktive Kurve -->
          <rect id="curve-add-point-surface" x="${padLeft}" y="${padTop}" width="${graphWidth}" height="${graphHeight}" fill="transparent" class="${(isScriptsMode && curveScope !== 'all') || (isPhasesMode && curveScope === 'all') ? 'cursor-crosshair' : 'cursor-default'}" />

          <!-- Summenkurve Gesamtlast (Readonly Aggregate) -->
          <path id="multi-curve-sum-area" d="${sumAreaD}" fill="url(#multiCurveSumGrad)" />
          <path id="multi-curve-sum-line" d="${sumPathD}" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="5,4" stroke-linecap="round" stroke-linejoin="round" />

          <!-- Einzelskript-Kurven -->
          <g id="multi-curve-scripts-container">
            ${scriptSvgRenderings}
          </g>

          <!-- Readonly-Marker auf der Summenkurve (wenn die Summe aus individuellen Skript-Kurven entsteht) -->
          ${showReadonlySumMarkers ? `
            <g id="multi-curve-sum-markers" class="pointer-events-auto">
              ${sumMarkersWithLabels.map(p => `
                <g class="sum-point-group" transform="translate(${toFiniteNumber(p.x, padLeft).toFixed(1)}, ${toFiniteNumber(p.y, padTop + graphHeight).toFixed(1)})">
                  <title>Summe bei ${escapeHtml(formatSecondsToDuration(Math.round(toFiniteNumber(p.timeSec, 0))))}: ${Math.round(toFiniteNumber(p.vus, 0))} ${isTps ? 'TPS' : 'VUs'}</title>
                  <circle cx="0" cy="0" r="10" fill="transparent" />
                  <circle cx="0" cy="0" r="3" fill="#38bdf8" stroke="#ffffff" stroke-width="1" />
                  <g class="point-label-wrap pointer-events-none ${p.showLabel ? '' : 'is-collapsed'}">
                    <rect x="-26" y="-22" width="52" height="13" rx="3" fill="#0f172a" fill-opacity="0.85" stroke="#38bdf8" stroke-width="0.6" />
                    <text x="0" y="-12.5" fill="#38bdf8" font-size="8.5" font-weight="bold" font-family="monospace" text-anchor="middle">${Math.round(toFiniteNumber(p.vus, 0))} ${isTps ? 'TPS' : 'VUs'}</text>
                  </g>
                </g>
              `).join('')}
            </g>
            <text x="${padLeft + 6}" y="${padTop - 10}" fill="currentColor" fill-opacity="0.5" font-size="9.5">
              Gesamtkurve = Summe der Skript-Kurven • Skript in Legende/Tabelle wählen, um dessen Stufen zu bearbeiten
            </text>
          ` : ''}

          <!-- Interaktive Stufen-Punkte der aktiven Kurve (modellabhängig editierbar) -->
          <g id="multi-curve-active-stage-dots">
            ${activeStagePointsWithLabels.map(p => {
              const safeStageIdx = toFiniteNumber(p.idx, 0);
              const safeStageVus = toFiniteNumber(p.vus, 0);
              const safeScope = escapeHtml(curveScope);
              const safeDurationLabel = escapeHtml(p.stage.duration_str || formatSecondsToDuration(parseSec(p.stage)));
              const safeActiveColor = escapeHtml(activeStrokeColor);
              return `
              <g class="curve-point-group cursor-grab active:cursor-grabbing select-none" 
                 data-stage-index="${safeStageIdx}" 
                 data-scope="${safeScope}" 
                 transform="translate(${toFiniteNumber(p.x, padLeft).toFixed(1)}, ${toFiniteNumber(p.y, padTop + graphHeight).toFixed(1)})" 
                 title="Stufe ${safeStageIdx + 1}: ${safeStageVus} ${isTps ? 'TPS' : 'VUs'} (${safeDurationLabel}) • Ziehen: ↕ Last / ↔ Dauer">
                <circle cx="0" cy="0" r="14" fill="transparent" class="cursor-grab active:cursor-grabbing" />
                <circle cx="0" cy="0" r="4.5" fill="${safeActiveColor}" stroke="#ffffff" stroke-width="1.5" class="point-circle" />
                <g class="point-label-wrap pointer-events-none ${p.showLabel ? '' : 'is-collapsed'}">
                  <rect x="-26" y="-22" width="52" height="13" rx="3" fill="#0f172a" fill-opacity="0.85" stroke="${safeActiveColor}" stroke-width="0.6" />
                  <text x="0" y="-12.5" fill="${safeActiveColor}" font-size="8.5" font-weight="bold" font-family="monospace" text-anchor="middle" class="point-label select-none">
                    ${safeStageVus} ${isTps ? 'TPS' : 'VUs'}
                  </text>
                </g>
              </g>
            `;
            }).join('')}
          </g>

          <!-- Dynamischer Hover/Drag Indicator mit Fadenkreuz & Tooltip -->
          <g id="multi-curve-hover-indicator" class="pointer-events-none opacity-0 transition-opacity">
            <line id="multi-curve-guide-x" x1="0" y1="${padTop}" x2="0" y2="${padTop + graphHeight}" stroke="#38bdf8" stroke-dasharray="3,3" stroke-width="1.5" />
            <line id="multi-curve-guide-y" x1="${padLeft}" y1="0" x2="${width - padRight}" y2="0" stroke="#38bdf8" stroke-dasharray="3,3" stroke-width="1.5" />
            <circle id="multi-curve-guide-dot" cx="0" cy="0" r="5" fill="#38bdf8" stroke="#ffffff" stroke-width="1.5" />
            <rect id="multi-curve-tooltip-box" x="0" y="0" width="165" height="26" rx="4" fill="#0f172a" fill-opacity="0.95" stroke="#38bdf8" stroke-width="1" />
            <text id="multi-curve-tooltip-text" x="0" y="0" fill="#38bdf8" font-size="10" font-weight="bold" font-family="monospace" text-anchor="middle">0 VUs • 0s</text>
          </g>
        </svg>
      </div>
    </div>
  `;
}
