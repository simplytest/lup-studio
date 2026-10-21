/**
 * loadtest_controller_view.template.js
 * Reine Template-Funktionen für den Lasttest-Controller / Szenario Studio.
 * Strikte Clean-Code-Trennung: Reines HTML, keine DOM-Zugriffe, keine Event-Listener (User Rule 1).
 *
 * Beachtet strikt User Rule 4 (Styleguide):
 *   - 4-Bereiche-Architektur (Tree links, Editor Mitte, Inspector rechts, Log unten)
 *   - Dynamische Splitter (Sidebar-Splitter und Inspector-Splitter)
 *   - Neutrale Teilbereichs-Header, immer etwas dunkler als die Inhalte
 *   - Minimalismus & hoher barrierefreier Kontrast
 */

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PRESET_CONFIGS = [
  {
    type: 'smoke',
    title: 'Smoke Test',
    icon: 'zap',
    color: 'emerald',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    subtitle: '1-5 VUs • 2 Min',
    desc: 'Minimaler Rauchtest zur Verifizierung von Skriptlogik, Parametern & Backend-Health vor großen Testläufen.'
  },
  {
    type: 'baseline',
    title: 'Baseline Benchmark',
    icon: 'bar-chart-2',
    color: 'sky',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    subtitle: '50-100 VUs • 15 Min',
    desc: 'Referenzmessung unter normaler Nennlast. Ermittelt SLA-Grenzwerte und Antwortzeiten für spätere Vergleiche.'
  },
  {
    type: 'stress',
    title: 'Stress Test',
    icon: 'trending-up',
    color: 'amber',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    subtitle: '500-2000 VUs • 30 Min',
    desc: 'Progressiv ansteigende Last über die Soll-Kapazität hinaus, um Flaschenhälse und den Bruchpunkt zu finden.'
  },
  {
    type: 'spike',
    title: 'Spike Test',
    icon: 'activity',
    color: 'purple',
    badgeClass: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    subtitle: '1000+ VUs Burst • 10 Min',
    desc: 'Plötzlicher extremer Lastanstieg und sofortiger Abfall. Prüft elastisches Auto-Scaling und System-Erholung.'
  },
  {
    type: 'soak',
    title: 'Soak / Ausdauer',
    icon: 'clock',
    color: 'indigo',
    badgeClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
    subtitle: '200 VUs • 60-120 Min',
    desc: 'Laufzeitstabilität unter Dauerlast. Identifiziert Memory Leaks, DB Connection Exhaustion und Ressourcen-Lecks.'
  },
  {
    type: 'tps',
    title: 'TPS / Arrival Rate',
    icon: 'gauge',
    color: 'cyan',
    badgeClass: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
    subtitle: 'Ziel-TPS • Open Model',
    desc: 'Feste Transaktionsrate pro Sekunde unabhängig von Serverantwortzeiten. Simuliert reales Benutzeraufkommen.'
  },
  {
    type: 'custom',
    title: 'Benutzerdefiniert',
    icon: 'sliders',
    color: 'slate',
    badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    subtitle: 'Freie Stufen & Kurven',
    desc: 'Individuelle Ramp-up, Steady-State und Spikestufen für komplexe Lastprofile und spezifische Architekturen.'
  }
];

export function getPresetBadge(type) {
  const p = PRESET_CONFIGS.find(x => x.type === type) || PRESET_CONFIGS[6];
  return `<span class="px-2 py-0.5 text-[11px] font-semibold rounded border ${p.badgeClass}">${escapeHtml(p.title)}</span>`;
}

/**
 * Erzeugt einen interaktiven, pixelgenauen SVG-Lastkurven-Graphen
 */
export function renderSvgLoadCurve(stages = [], targetVus = 100, durationMinutes = 15, isTps = false, sumStages = null, activeCurveTitle = null) {
  const width = 760;
  const height = 220;
  const padLeft = 60;
  const padRight = 30;
  const padTop = 25;
  const padBottom = 35;
  const graphWidth = width - padLeft - padRight;
  const graphHeight = height - padTop - padBottom;

  const parseSec = (st) => {
    if (typeof st.duration_seconds === 'number' && !isNaN(st.duration_seconds) && st.duration_seconds > 0) {
      return st.duration_seconds;
    }
    const v = String(st.duration_str || st.duration || '2m').trim().toLowerCase();
    if (v.endsWith('s')) return parseInt(v, 10) || 60;
    if (v.endsWith('m')) return (parseInt(v, 10) || 1) * 60;
    if (v.endsWith('h')) return (parseInt(v, 10) || 1) * 3600;
    return parseInt(v, 10) || 60;
  };

  const parseVus = (st) => {
    if (st.target_vus !== undefined && st.target_vus !== null) return parseInt(st.target_vus, 10) || 0;
    if (st.target !== undefined && st.target !== null) return parseInt(st.target, 10) || 0;
    return 0;
  };

  // Gesamtdauer in Sekunden
  let totalSeconds = stages.reduce((acc, s) => acc + parseSec(s), 0);
  if (totalSeconds <= 0) totalSeconds = (durationMinutes || 15) * 60;

  // Höchste VU / TPS Zahl (auch Summe berücksichtigen)
  let maxVal = stages.reduce((acc, s) => Math.max(acc, parseVus(s)), 0);
  if (sumStages && sumStages.length > 0) {
    const sMax = sumStages.reduce((acc, s) => Math.max(acc, parseVus(s)), 0);
    if (sMax > maxVal) maxVal = sMax;
  }
  if (maxVal <= 0) maxVal = targetVus || 100;
  const yMax = Math.ceil(maxVal * 1.15) || 10;

  // Stufen in Punkte umrechnen
  let currentSec = 0;
  const points = [
    { x: padLeft, y: padTop + graphHeight, vus: 0, timeSec: 0, stage: 0 }
  ];

  stages.forEach((st, idx) => {
    const sec = parseSec(st);
    const vus = parseVus(st);
    currentSec += sec;
    const x = padLeft + (currentSec / totalSeconds) * graphWidth;
    const y = padTop + graphHeight - (vus / yMax) * graphHeight;
    points.push({
      x,
      y,
      vus,
      timeSec: currentSec,
      stage: idx + 1,
      name: st.description || st.ramp_type || `Stufe ${idx + 1}`
    });
  });

  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaD = `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + graphHeight).toFixed(1)} L ${padLeft} ${(padTop + graphHeight).toFixed(1)} Z`;

  // Berechne ggf. Readonly-Summenkurve
  let sumPathD = '';
  if (sumStages && sumStages.length > 0) {
    let sCurrentSec = 0;
    const sPoints = [{ x: padLeft, y: padTop + graphHeight }];
    sumStages.forEach(st => {
      const sec = parseSec(st);
      const vus = parseVus(st);
      sCurrentSec += sec;
      const x = padLeft + (sCurrentSec / totalSeconds) * graphWidth;
      const y = padTop + graphHeight - (vus / yMax) * graphHeight;
      sPoints.push({ x, y });
    });
    sumPathD = sPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  }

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
  const xTicksCount = 5;
  const xTicks = Array.from({ length: xTicksCount + 1 }).map((_, i) => {
    const ratio = i / xTicksCount;
    const sec = Math.round(ratio * totalSeconds);
    const min = Math.round(sec / 60);
    const xPos = padLeft + ratio * graphWidth;
    return `
      <line x1="${xPos}" y1="${padTop}" x2="${xPos}" y2="${padTop + graphHeight}" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="3,3" />
      <text x="${xPos}" y="${padTop + graphHeight + 18}" fill="currentColor" fill-opacity="0.45" font-size="10" text-anchor="middle">${min}m</text>
    `;
  }).join('');

  // Interaktive Punkte (ohne wegspringende CSS-Transformationen)
  const dots = points.slice(1).map((p, idx) => `
    <g class="curve-point-group cursor-grab active:cursor-grabbing select-none" data-stage-index="${idx}" transform="translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)})">
      <!-- Große transparente Hit-Area für komfortables Greifen -->
      <circle cx="0" cy="0" r="16" fill="transparent" class="cursor-grab active:cursor-grabbing" />
      <!-- Sichtbarer Punkt mit dezentem Leuchten -->
      <circle cx="0" cy="0" r="5.5" fill="#38bdf8" stroke="#0f172a" stroke-width="2" class="point-circle transition-colors hover:fill-amber-400 hover:stroke-white" />
      <!-- Textlabel über dem Punkt -->
      <text x="0" y="-10" fill="#38bdf8" font-size="10" font-weight="700" text-anchor="middle" class="point-label select-none pointer-events-none drop-shadow">${p.vus} ${isTps ? 'TPS' : 'VUs'}</text>
    </g>
  `).join('');

  return `
    <div class="relative w-full overflow-hidden bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] p-4 shadow-inner">
      <div class="flex items-center justify-between text-xs text-[var(--text-muted)] mb-2 px-1 flex-wrap gap-2">
        <div class="flex items-center gap-2">
          <span class="font-semibold flex items-center gap-1.5 text-[var(--text-main)]">
            <i data-lucide="activity" class="w-4 h-4 text-sky-400"></i>
            Szenario-Lastkurve (Interaktiver Timeline-Graph)
          </span>
          <span class="text-[10px] text-[var(--text-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 rounded border border-[var(--border-color)]">
            🖱️ Punkte ziehen (VUs &amp; Zeit) • Klick in Fläche fügt Stufe ein
          </span>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          ${sumPathD ? `
            <span class="flex items-center gap-1 text-[10px] text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 font-mono">
              <span class="w-3 h-0.5 border-t-2 border-dashed border-amber-400 inline-block"></span>
              <span>Summenkurve (Readonly)</span>
            </span>
          ` : ''}
          <span class="flex items-center gap-1 text-[10px] text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20 font-mono">
            <span class="w-3 h-0.5 bg-sky-400 inline-block"></span>
            <span>${escapeHtml(activeCurveTitle || 'Aktive Kurve')}</span>
          </span>
          <span class="text-[11px] font-mono bg-sky-500/10 text-sky-400 px-2 py-0.5 rounded border border-sky-500/20">
            Peak: ${maxVal} ${isTps ? 'TPS' : 'VUs'} • Gesamtdauer: ${Math.round(totalSeconds / 60)} min
          </span>
        </div>
      </div>
      <div class="w-full overflow-x-auto">
        <svg id="loadtest-curve-svg" viewBox="0 0 ${width} ${height}" class="w-full h-auto text-[var(--text-main)] select-none">
          <defs>
            <linearGradient id="loadCurveGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45" />
              <stop offset="60%" stop-color="#38bdf8" stop-opacity="0.12" />
              <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.0" />
            </linearGradient>
          </defs>
          <!-- Grid Lines -->
          ${yTicks}
          ${xTicks}
          <!-- Achsenbeschriftung Y -->
          <text x="14" y="${padTop + graphHeight / 2}" fill="currentColor" fill-opacity="0.5" font-size="10" text-anchor="middle" transform="rotate(-90 14 ${padTop + graphHeight / 2})" font-weight="500">
            ${isTps ? 'Transaktionen / Sek' : 'Virtuelle Benutzer (VUs)'}
          </text>
          <!-- Achsenbeschriftung X -->
          <text x="${padLeft + graphWidth / 2}" y="${height - 4}" fill="currentColor" fill-opacity="0.5" font-size="10" text-anchor="middle" font-weight="500">
            Testlauf-Zeit (Minuten)
          </text>

          <!-- Klick-Oberfläche zum Hinzufügen neuer Punkte in der Kurve -->
          <rect id="curve-add-point-surface" x="${padLeft}" y="${padTop}" width="${graphWidth}" height="${graphHeight}" fill="transparent" class="cursor-crosshair" />

          ${sumPathD ? `
            <!-- Readonly Summenkurve aller Skripte (gestrichelt) -->
            <path id="curve-sum-line-path" d="${sumPathD}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5,4" opacity="0.8" />
          ` : ''}

          <!-- Area Gradient -->
          <path id="curve-area-path" d="${areaD}" fill="url(#loadCurveGrad)" />
          <!-- Kurvenlinie -->
          <path id="curve-line-path" d="${pathD}" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />

          <!-- Interaktive Stage Dots -->
          <g id="curve-dots-container">
            ${dots}
          </g>

          <!-- Dynamischer Hover/Drag Indicator mit Fadenkreuz & Tooltip -->
          <g id="curve-hover-indicator" class="pointer-events-none opacity-0 transition-opacity">
            <line id="curve-guide-x" x1="0" y1="${padTop}" x2="0" y2="${padTop + graphHeight}" stroke="#fbbf24" stroke-dasharray="3,3" stroke-width="1.5" />
            <line id="curve-guide-y" x1="${padLeft}" y1="0" x2="${width - padRight}" y2="0" stroke="#fbbf24" stroke-dasharray="3,3" stroke-width="1.5" />
            <circle id="curve-guide-dot" cx="0" cy="0" r="5" fill="#fbbf24" stroke="#ffffff" stroke-width="1.5" />
            <rect id="curve-tooltip-box" x="0" y="0" width="125" height="24" rx="4" fill="#0f172a" fill-opacity="0.95" stroke="#fbbf24" stroke-width="1" />
            <text id="curve-tooltip-text" x="0" y="0" fill="#fbbf24" font-size="10" font-weight="bold" font-family="monospace" text-anchor="middle">0 VUs • 0s</text>
          </g>
        </svg>
      </div>
    </div>
  `;
}

/**
 * 1. SIDEBAR (Links): Szenarien-Baum & Liste
 */
export function renderLoadtestControllerSidebarTemplate({
  scenarios = [],
  selectedScenarioId = null,
  searchQuery = '',
  activeProject = null,
  presetsExpanded = true,
  scenariosExpanded = true
}) {
  const filtered = scenarios.filter(s => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (s.name || '').toLowerCase().includes(q) || (s.test_type || '').toLowerCase().includes(q);
  });

  return `
    <div id="loadtest-sidebar-root" class="h-full flex flex-col bg-[var(--bg-main)] select-none relative" style="width: 100%;">
      <!-- 1. Header (Dunkler, neutral User Rule 4 via main.css) -->
      <div id="loadtest-sidebar-header" class="h-10 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2">
          <i data-lucide="crosshair" class="w-4 h-4 text-sky-400"></i>
          <span class="text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">Szenarien</span>
          <span class="text-[10px] bg-[var(--bg-card)] px-1.5 py-0.2 rounded border border-[var(--border-color)] text-[var(--text-muted)] font-mono">
            ${scenarios.length}
          </span>
        </div>
        <div class="flex items-center gap-1">
          <button id="btn-new-scenario" class="px-2 py-0.5 bg-sky-600/20 hover:bg-sky-600/30 text-sky-400 border border-sky-500/30 rounded text-xs font-medium flex items-center gap-1 transition-colors" title="Neues Lasttest-Szenario anlegen">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Neu</span>
          </button>
        </div>
      </div>

      <!-- 2. Suche / Filter -->
      <div class="p-2 border-b border-[var(--border-color)] bg-[var(--bg-card)]/40">
        <div class="relative flex items-center">
          <i data-lucide="search" class="w-3.5 h-3.5 absolute left-2 text-[var(--text-muted)]"></i>
          <input 
            type="text" 
            id="input-scenario-search" 
            placeholder="Szenario suchen..." 
            value="${escapeHtml(searchQuery)}" 
            class="w-full text-xs pl-7 pr-6 py-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus:border-sky-500 text-[var(--text-main)] placeholder-[var(--text-muted)]"
          />
          ${searchQuery ? `
            <button id="btn-clear-scenario-search" class="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-main)]">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          ` : ''}
        </div>
      </div>

      <!-- 3. Tree View Navigation (User Rule 4) -->
      <div class="flex-1 overflow-y-auto p-2 space-y-2.5 font-sans text-xs">
        
        <!-- Ast 1: Lasttest-Profile / Vorlagen -->
        <div class="tree-section space-y-1">
          <div 
            class="tree-node-group flex items-center justify-between px-1.5 py-1 rounded hover:bg-[var(--bg-card)] cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-main)] select-none transition-colors" 
            id="btn-toggle-presets-tree"
            title="Klicken zum Ein-/Ausklappen der Profile"
          >
            <div class="flex items-center gap-1.5 font-semibold text-[11px] uppercase tracking-wider">
              <i data-lucide="${presetsExpanded ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5 text-[var(--text-subtle)]"></i>
              <i data-lucide="layers" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Profile & Vorlagen</span>
            </div>
            <span class="text-[10px] bg-[var(--bg-card)] px-1.5 rounded border border-[var(--border-color)] text-[var(--text-muted)] font-mono">
              ${PRESET_CONFIGS.length}
            </span>
          </div>

          ${presetsExpanded ? `
            <div class="pl-3.5 space-y-0.5 border-l border-[var(--border-color)]/60 ml-2">
              ${PRESET_CONFIGS.map(p => `
                <div 
                  class="preset-tree-item flex items-center justify-between px-2 py-1.5 rounded hover:bg-[var(--bg-card)] cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors group"
                  data-preset-type="${p.type}"
                  title="${escapeHtml(p.desc)}"
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <i data-lucide="${p.icon}" class="w-3.5 h-3.5 text-${p.color}-400 shrink-0"></i>
                    <div class="truncate flex flex-col">
                      <span class="text-xs text-[var(--text-main)] group-hover:text-sky-300">${escapeHtml(p.title)}</span>
                      <span class="text-[10px] text-[var(--text-subtle)] font-mono">${escapeHtml(p.subtitle)}</span>
                    </div>
                  </div>
                  <button 
                    class="btn-create-from-preset opacity-0 group-hover:opacity-100 p-1 hover:bg-sky-500/20 text-sky-400 rounded transition-opacity" 
                    data-preset-type="${p.type}" 
                    title="Neues Szenario mit Profil '${escapeHtml(p.title)}' erstellen"
                  >
                    <i data-lucide="plus" class="w-3 h-3"></i>
                  </button>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <!-- Ast 2: Projekt-Szenarien -->
        <div class="tree-section space-y-1">
          <div 
            class="tree-node-group flex items-center justify-between px-1.5 py-1 rounded hover:bg-[var(--bg-card)] cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-main)] select-none transition-colors" 
            id="btn-toggle-scenarios-tree"
            title="Klicken zum Ein-/Ausklappen der Projekt-Szenarien"
          >
            <div class="flex items-center gap-1.5 font-semibold text-[11px] uppercase tracking-wider">
              <i data-lucide="${scenariosExpanded ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5 text-[var(--text-subtle)]"></i>
              <i data-lucide="folder" class="w-3.5 h-3.5 text-amber-400"></i>
              <span>${escapeHtml(activeProject?.name || 'Szenarien')}</span>
            </div>
            <span class="text-[10px] bg-[var(--bg-card)] px-1.5 rounded border border-[var(--border-color)] text-[var(--text-muted)] font-mono">
              ${filtered.length}
            </span>
          </div>

          ${scenariosExpanded ? `
            <div class="pl-2 space-y-1 border-l border-[var(--border-color)]/60 ml-2">
              ${filtered.length === 0 ? `
                <div class="text-center py-4 text-[var(--text-muted)] text-[11px]">
                  <p>${searchQuery ? 'Keine Szenarien gefunden' : 'Noch keine Szenarien angelegt'}</p>
                  <button id="btn-new-scenario-empty" class="mt-2 px-2.5 py-1 bg-sky-600/20 text-sky-400 hover:bg-sky-600/30 rounded border border-sky-500/30 text-[11px] transition-colors">
                    + Erstes Szenario anlegen
                  </button>
                </div>
              ` : filtered.map(s => {
                const isSelected = s.id === selectedScenarioId;
                const scriptsCount = (s.scripts_distribution || []).length;
                const pConfig = PRESET_CONFIGS.find(x => x.type === s.test_type) || PRESET_CONFIGS[6];
                return `
                  <div 
                    class="scenario-tree-item p-2 rounded border cursor-pointer transition-all flex flex-col gap-1 group ${
                      isSelected 
                        ? 'bg-sky-500/15 border-sky-500/50 text-[var(--text-main)] shadow-sm' 
                        : 'bg-[var(--bg-card)]/50 border-[var(--border-color)] hover:border-[var(--border-color)]/80 hover:bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }"
                    data-scenario-id="${s.id}"
                  >
                    <div class="flex items-center justify-between gap-1">
                      <div class="flex items-center gap-1.5 truncate">
                        <i data-lucide="${pConfig.icon}" class="w-3.5 h-3.5 text-${pConfig.color}-400 shrink-0"></i>
                        <span class="font-medium text-xs truncate ${isSelected ? 'text-[var(--text-main)] font-semibold' : ''}" title="${escapeHtml(s.name)}">
                          ${escapeHtml(s.name)}
                        </span>
                      </div>
                      <div class="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button 
                          class="btn-clone-scenario p-0.5 hover:text-sky-400 transition-colors" 
                          data-scenario-id="${s.id}" 
                          title="Szenario duplizieren"
                        >
                          <i data-lucide="copy" class="w-3 h-3"></i>
                        </button>
                        <button 
                          class="btn-delete-scenario p-0.5 hover:text-rose-400 transition-colors" 
                          data-scenario-id="${s.id}" 
                          title="Szenario löschen"
                        >
                          <i data-lucide="trash-2" class="w-3 h-3"></i>
                        </button>
                      </div>
                    </div>

                    <div class="flex items-center gap-1.5 text-[10px] text-[var(--text-muted)] font-mono pl-5">
                      <span class="text-sky-400 font-semibold">${s.target_vus || 0} ${s.workload_type === 'tps' ? 'TPS' : 'VUs'}</span>
                      <span>•</span>
                      <span>${s.duration_minutes || 0}m</span>
                      <span>•</span>
                      <span>${scriptsCount} Skripte</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>

      </div>

      <!-- 4. Footer Info -->
      <div class="p-2 border-t border-[var(--border-color)] bg-[var(--bg-card)]/30 text-[11px] text-[var(--text-muted)] flex items-center justify-between">
        <span class="truncate">Projekt: <strong>${escapeHtml(activeProject?.name || 'Standard')}</strong></span>
        <i data-lucide="sliders" class="w-3.5 h-3.5 opacity-60"></i>
      </div>

      <!-- Vertikaler Resize-Splitter (User Rule 4) -->
      <div id="loadtest-sidebar-splitter" class="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-sky-500/50 transition-colors z-10" title="Sidebar-Breite anpassen"></div>
    </div>
  `;
}

/**
 * 2. MAIN WORKSPACE (Mitte): Szenario Studio / Editor & Lastkurve
 */
export function renderLoadtestControllerMainTemplate({
  scenario = null,
  activeTab = 'profile', // 'profile', 'curve', 'scripts', 'agents', 'slas'
  capacityPreview = null,
  scripts = [],
  agents = [],
  slas = [],
  releases = [],
  selectedReleaseId = null,
  activeProject = null,
  isSaving = false,
  isRunning = false,
  isInspectorOpen = true,
  inspectorWidth = 320,
  isLoadingCapacity = false,
  curveScope = 'all'
}) {
  if (!scenario) {
    return `
      <div class="h-full flex flex-col items-center justify-center p-8 text-center bg-[var(--bg-main)] text-[var(--text-muted)] select-none">
        <div class="w-16 h-16 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mb-4 text-sky-400">
          <i data-lucide="crosshair" class="w-8 h-8"></i>
        </div>
        <h2 class="text-base font-bold text-[var(--text-main)] mb-1">Kein Lasttest-Szenario ausgewählt</h2>
        <p class="text-xs max-w-md text-[var(--text-muted)] mb-5">
          Wählen Sie ein bestehendes Szenario in der linken Leiste aus oder erstellen Sie ein neues Profil für Ihre Lasttests.
        </p>
        <button id="btn-create-scenario-center" class="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-md text-xs font-semibold shadow-md flex items-center gap-2 transition-all">
          <i data-lucide="plus" class="w-4 h-4"></i>
          Neues Lasttest-Szenario anlegen
        </button>
      </div>
    `;
  }

  const isTps = scenario.workload_type === 'tps';
  const globalStages = scenario.stages || [];
  const scriptsDist = scenario.scripts_distribution || [];
  const selectedSlas = scenario.sla_class_ids || [];
  const circuit = scenario.circuit_breaker || {
    max_error_rate_pct: 10,
    max_p95_ms: 5000,
    time_window_seconds: 30,
    abort_on_agent_failure: true
  };

  // Strikt auf ausführbare Lasttestskripte filtern (.js, .ts, .jmx), niemals HARs
  const cleanScripts = (scripts || []).filter(sc => {
    const name = (sc.name || '').toLowerCase();
    const isExecutable = name.endsWith('.js') || name.endsWith('.ts') || name.endsWith('.jmx');
    const isCompanion = name.endsWith('.har') || name.endsWith('.recipe.json') || name.endsWith('.events.json') || name.endsWith('.manifest.json');
    return isExecutable && !isCompanion;
  });

  // Kurven-Fokus & Stufen (Punkt 9)
  let activeStages = globalStages;
  let sumStages = null;
  let activeCurveTitle = null;
  const activeScriptDist = curveScope !== 'all' ? scriptsDist.find(d => d.script_id === curveScope) : null;
  if (curveScope !== 'all' && activeScriptDist) {
    activeStages = activeScriptDist.stages && activeScriptDist.stages.length > 0 ? activeScriptDist.stages : globalStages;
    sumStages = globalStages;
    activeCurveTitle = activeScriptDist.script_name || 'Skript-Kurve';
  }

  // Workload Berechnungen: Mix aus absolut (VUs) und prozentual (%) (Punkt 8)
  let totalAbsoluteVus = 0;
  let totalPercent = 0;
  scriptsDist.forEach(d => {
    const mode = d.allocation_mode || 'percent';
    if (mode === 'absolute') {
      totalAbsoluteVus += (parseInt(d.target_vus, 10) || 0);
    } else {
      totalPercent += (parseFloat(d.weight_percent) || 0);
    }
  });

  const targetTotal = scenario.target_vus || 100;
  const remainingVusForPercent = Math.max(0, targetTotal - totalAbsoluteVus);
  const hasPercentScripts = scriptsDist.some(d => (d.allocation_mode || 'percent') === 'percent');
  const isPercentValid = !hasPercentScripts || Math.abs(totalPercent - 100) < 0.1;
  const isWeightValid = isPercentValid && (totalAbsoluteVus <= targetTotal);

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] overflow-hidden">
      <!-- 1. Header Toolbar (Dunkler, neutral User Rule 4 via main.css) -->
      <div id="loadtest-main-header" class="h-12 px-4 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="flex items-center gap-2">
            <i data-lucide="target" class="w-4 h-4 text-red-400 shrink-0"></i>
            <input 
              type="text" 
              id="input-scenario-name" 
              value="${escapeHtml(scenario.name)}" 
              class="bg-transparent font-bold text-sm text-[var(--text-main)] border-b border-transparent hover:border-[var(--border-color)] focus:border-sky-500 focus:outline-none px-1 py-0.5 rounded transition-all max-w-xs truncate"
              placeholder="Szenario Name"
              title="Klicken zum Umbenennen"
            />
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${getPresetBadge(scenario.test_type)}
            <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)]">
              ${isTps ? 'TPS-Modell' : 'VU-Modell'}
            </span>
          </div>
        </div>

        <!-- Rechte Aktions-Buttons -->
        <div class="flex items-center gap-2 shrink-0">
          <button 
            id="btn-save-scenario" 
            class="px-3 py-1.5 bg-[var(--bg-card)] hover:bg-[var(--bg-card)]/80 text-[var(--text-main)] border border-[var(--border-color)] rounded text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm ${isSaving ? 'opacity-50 cursor-wait' : ''}"
            ${isSaving ? 'disabled' : ''}
          >
            <i data-lucide="${isSaving ? 'loader-2' : 'save'}" class="w-3.5 h-3.5 ${isSaving ? 'animate-spin text-sky-400' : 'text-emerald-400'}"></i>
            <span>${isSaving ? 'Speichert...' : 'Speichern'}</span>
          </button>

          <button 
            id="btn-capacity-preview" 
            class="px-3 py-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
            title="Berechnet CPU, RAM & Testdaten-Bedarf"
          >
            <i data-lucide="cpu" class="w-3.5 h-3.5 text-indigo-400"></i>
            <span>Kapazität prüfen</span>
          </button>

          <button 
            id="btn-start-run" 
            class="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold flex items-center gap-1.5 transition-all shadow-md ${isRunning ? 'opacity-50 cursor-wait' : ''}"
            ${isRunning ? 'disabled' : ''}
          >
            <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
            <span>Testlauf starten</span>
          </button>

          <div class="w-px h-5 bg-[var(--border-color)] mx-1"></div>

          <button 
            id="btn-toggle-inspector" 
            class="p-1.5 rounded hover:bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors ${isInspectorOpen ? 'text-sky-400' : ''}" 
            title="${isInspectorOpen ? 'Inspector ausblenden' : 'Inspector einblenden'}"
          >
            <i data-lucide="sidebar-open" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- 2. Sub-Tabs Bar -->
      <div class="h-9 px-4 bg-[var(--bg-card)]/50 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 select-none">
        <div class="flex items-center gap-1">
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'profile' ? 'bg-sky-500/20 text-sky-400 font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="profile">
            <i data-lucide="sliders" class="w-3.5 h-3.5"></i>
            <span>1. Test-Typ & Lastprofil</span>
          </button>
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'curve' ? 'bg-sky-500/20 text-sky-400 font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="curve">
            <i data-lucide="activity" class="w-3.5 h-3.5"></i>
            <span>2. Interaktive Lastkurve</span>
          </button>
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'scripts' ? 'bg-sky-500/20 text-sky-400 font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="scripts">
            <i data-lucide="file-code" class="w-3.5 h-3.5"></i>
            <span>3. Workload & Skript-Mix</span>
            ${!isWeightValid ? '<span class="w-1.5 h-1.5 rounded-full bg-amber-400" title="Workload-Summe unvollständig"></span>' : ''}
          </button>
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'agents' ? 'bg-sky-500/20 text-sky-400 font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="agents">
            <i data-lucide="server" class="w-3.5 h-3.5"></i>
            <span>4. Cluster & Agenten</span>
          </button>
          <button class="controller-tab-btn px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'slas' ? 'bg-sky-500/20 text-sky-400 font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-tab="slas">
            <i data-lucide="shield-alert" class="w-3.5 h-3.5"></i>
            <span>5. SLAs & Circuit Breaker</span>
          </button>
        </div>

        <div class="text-[11px] font-mono text-[var(--text-muted)] flex items-center gap-3">
          <span>Ziel: <strong class="text-[var(--text-main)]">${scenario.target_vus} ${isTps ? 'TPS' : 'VUs'}</strong></span>
          <span>Dauer: <strong class="text-[var(--text-main)]">${scenario.duration_minutes} min</strong></span>
        </div>
      </div>

      <!-- 3. Zentraler Bereich: Editor-Content + Splitter + Inspector -->
      <div class="flex-1 flex overflow-hidden relative">
        <div class="flex-1 overflow-y-auto p-4 space-y-6">

        <!-- ============================================================== -->
        <!-- TAB 1: TEST-TYP & LASTPROFIL (PRESET WIZARD) -->
        <!-- ============================================================== -->
        <div id="tab-content-profile" class="${activeTab === 'profile' ? 'block' : 'hidden'} space-y-6">
          <div>
            <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mb-3 flex items-center gap-1.5">
              <i data-lucide="sparkles" class="w-4 h-4 text-sky-400"></i>
              Vorkonfigurierte Lasttest-Muster (Wizard)
            </h3>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              ${PRESET_CONFIGS.map(preset => {
                const isCurrent = scenario.test_type === preset.type;
                return `
                  <div 
                    class="preset-card p-3 rounded-lg border cursor-pointer transition-all flex flex-col justify-between select-none ${
                      isCurrent 
                        ? 'bg-sky-500/10 border-sky-500 text-[var(--text-main)] shadow-md ring-1 ring-sky-500/50' 
                        : 'bg-[var(--bg-card)] border-[var(--border-color)] hover:border-sky-500/50 hover:bg-[var(--bg-card)]/80 text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }"
                    data-preset-type="${preset.type}"
                  >
                    <div>
                      <div class="flex items-center justify-between mb-1.5">
                        <span class="font-bold text-xs flex items-center gap-1.5 text-[var(--text-main)]">
                          <i data-lucide="${preset.icon}" class="w-4 h-4 text-${preset.color}-400"></i>
                          ${escapeHtml(preset.title)}
                        </span>
                        ${isCurrent ? '<i data-lucide="check-circle-2" class="w-4 h-4 text-sky-400"></i>' : ''}
                      </div>
                      <span class="text-[10px] font-mono text-sky-400/80 mb-2 block">${escapeHtml(preset.subtitle)}</span>
                      <p class="text-[11px] leading-relaxed text-[var(--text-muted)]">${escapeHtml(preset.desc)}</p>
                    </div>
                    <button class="mt-3 text-[11px] font-semibold text-sky-400 hover:text-sky-300 flex items-center gap-1">
                      <span>${isCurrent ? 'Aktiv' : 'Profil anwenden'}</span>
                      <i data-lucide="arrow-right" class="w-3 h-3"></i>
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Basis-Parameter Formular -->
          <div class="bg-[var(--bg-card)] p-4 rounded-lg border border-[var(--border-color)] space-y-4">
            <h4 class="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="settings-2" class="w-4 h-4 text-sky-400"></i>
              Szenario Basisdaten & Laststeuerung
            </h4>
            
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Beschreibung / Zielsetzung</label>
                <textarea 
                  id="input-scenario-desc" 
                  rows="2" 
                  class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus:border-sky-500 text-[var(--text-main)]"
                  placeholder="Zweck des Lasttests, z.B. Release 2.4 Lasttest vor Black-Friday..."
                >${escapeHtml(scenario.description || '')}</textarea>
              </div>

              <div class="space-y-3">
                <div>
                  <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Lastmodell (Workload-Typ)</label>
                  <div class="flex items-center gap-2">
                    <button 
                      class="btn-set-workload-type flex-1 py-1.5 px-3 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${!isTps ? 'bg-sky-500/20 text-sky-300 border-sky-500/40 font-bold' : 'bg-[var(--bg-main)] text-[var(--text-muted)] border-[var(--border-color)]'}" 
                      data-type="vus"
                    >
                      <i data-lucide="users" class="w-3.5 h-3.5"></i>
                      <span>Virtuelle Benutzer (VUs)</span>
                    </button>
                    <button 
                      class="btn-set-workload-type flex-1 py-1.5 px-3 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${isTps ? 'bg-sky-500/20 text-sky-300 border-sky-500/40 font-bold' : 'bg-[var(--bg-main)] text-[var(--text-muted)] border-[var(--border-color)]'}" 
                      data-type="tps"
                    >
                      <i data-lucide="gauge" class="w-3.5 h-3.5"></i>
                      <span>Arrival Rate / TPS</span>
                    </button>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      ${isTps ? 'Ziel-TPS (Transaktionen/s)' : 'Ziel-VUs (Peak Load)'}
                    </label>
                    <input 
                      type="number" 
                      id="input-scenario-target-vus" 
                      min="1" 
                      max="100000" 
                      value="${scenario.target_vus || 100}" 
                      class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus:border-sky-500 text-[var(--text-main)] font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Geplante Dauer (Minuten)</label>
                    <input 
                      type="number" 
                      id="input-scenario-duration" 
                      min="1" 
                      max="2880" 
                      value="${scenario.duration_minutes || 15}" 
                      class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus:border-sky-500 text-[var(--text-main)] font-mono font-bold"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ============================================================== -->
        <!-- TAB 2: INTERAKTIVE LASTKURVE & STAGES (PUNKT 9) -->
        <!-- ============================================================== -->
        <div id="tab-content-curve" class="${activeTab === 'curve' ? 'block' : 'hidden'} space-y-6">
          
          <!-- Kurven-Fokus Leiste: Global vs. einzelne Skripte -->
          <div class="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)]">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                <i data-lucide="layers" class="w-4 h-4 text-sky-400"></i>
                Kurven-Fokus:
              </span>
              <div class="flex flex-wrap items-center gap-1 bg-[var(--bg-main)] p-1 rounded-md border border-[var(--border-color)]">
                <button 
                  class="btn-curve-scope px-2.5 py-1 rounded text-xs font-medium transition-colors ${curveScope === 'all' ? 'bg-sky-500/20 text-sky-400 font-bold border border-sky-500/30' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" 
                  data-scope="all"
                >
                  🌐 Global (Alle Skripte)
                </button>
                ${scriptsDist.map(dist => {
                  const isFocused = curveScope === dist.script_id;
                  const hasCustom = dist.stages && dist.stages.length > 0;
                  return `
                    <button 
                      class="btn-curve-scope px-2.5 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${isFocused ? 'bg-sky-500/20 text-sky-400 font-bold border border-sky-500/30' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" 
                      data-scope="${dist.script_id}"
                      title="${escapeHtml(dist.script_name || 'Skript')}"
                    >
                      <span>📄 ${escapeHtml(dist.script_name || 'Skript')}</span>
                      ${hasCustom ? '<span class="w-1.5 h-1.5 rounded-full bg-sky-400" title="Individuelle Kurve aktiv"></span>' : ''}
                    </button>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="text-[11px] font-mono text-[var(--text-muted)] flex items-center gap-2">
              ${curveScope === 'all' 
                ? '<span>Gesamte Lastkurve über alle Skripte</span>' 
                : `<span class="flex items-center gap-1.5"><span class="w-3 h-0.5 border-b-2 border-dashed border-amber-400 inline-block"></span> Gestrichelte gelbe Linie = Summenkurve (Readonly)</span>`}
            </div>
          </div>

          <!-- Dynamischer SVG-Chart mit Summenkurve -->
          ${renderSvgLoadCurve(activeStages, scenario.target_vus, scenario.duration_minutes, isTps, sumStages, activeCurveTitle)}

          <!-- Stufen-Tabelle & Phasen-Editor -->
          <div class="bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] overflow-hidden shadow-sm">
            <div class="h-10 px-4 bg-[var(--bg-elevated)] border-b border-[var(--border-color)] flex items-center justify-between">
              <span class="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                <i data-lucide="layers" class="w-4 h-4 text-sky-400"></i>
                Stufen-Definition (${curveScope === 'all' ? 'Gesamtszenario' : escapeHtml(activeCurveTitle)})
              </span>
              <div class="flex items-center gap-2">
                <button id="btn-reload-stages-preset" class="text-xs text-[var(--text-muted)] hover:text-sky-400 flex items-center gap-1 font-medium transition-colors">
                  <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                  <span>Aus Preset zurücksetzen</span>
                </button>
                <div class="w-px h-4 bg-[var(--border-color)]"></div>
                <button id="btn-add-teardown-stage" class="px-2.5 py-1 border border-rose-500/40 hover:bg-rose-500/15 text-rose-300 rounded text-xs font-semibold flex items-center gap-1 transition-colors" title="Teardown-Phase anfügen (Last sauber auf 0 VUs senken)">
                  <i data-lucide="arrow-down-right" class="w-3.5 h-3.5 text-rose-400"></i>
                  <span>+ Teardown (0 VUs)</span>
                </button>
                <button id="btn-add-stage" class="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded text-xs font-semibold flex items-center gap-1 transition-colors">
                  <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                  <span>+ Stufe hinzufügen</span>
                </button>
              </div>
            </div>

            <table class="w-full text-left text-xs">
              <thead class="bg-[var(--bg-main)] text-[var(--text-muted)] border-b border-[var(--border-color)] text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th class="py-2.5 px-3 w-12 text-center">#</th>
                  <th class="py-2.5 px-3 w-40">Phase / Typ</th>
                  <th class="py-2.5 px-3 w-36">${isTps ? 'Ziel-TPS' : 'Ziel-VUs'}</th>
                  <th class="py-2.5 px-3 w-36">Dauer (z.B. 2m, 30s)</th>
                  <th class="py-2.5 px-3">Beschreibung</th>
                  <th class="py-2.5 px-3 w-16 text-right">Aktion</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border-color)]" id="stages-table-body">
                ${activeStages.length === 0 ? `
                  <tr>
                    <td colspan="6" class="py-6 text-center text-xs text-[var(--text-muted)]">
                      Keine Stufen definiert. Klicken Sie auf "+ Stufe hinzufügen" oder wenden Sie ein Preset an.
                    </td>
                  </tr>
                ` : activeStages.map((st, i) => `
                  <tr class="hover:bg-[var(--bg-main)]/60 transition-colors stage-row" data-stage-index="${i}">
                    <td class="py-2 px-3 text-center font-mono text-[var(--text-muted)] font-bold">${i + 1}</td>
                    <td class="py-2 px-3">
                      <select class="stage-field-type text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] w-full">
                        <option value="ramp-up" ${st.ramp_type === 'ramp-up' ? 'selected' : ''}>📈 Ramp-up</option>
                        <option value="steady-state" ${st.ramp_type === 'steady-state' ? 'selected' : ''}>⚖️ Steady State (Halten)</option>
                        <option value="spike" ${st.ramp_type === 'spike' ? 'selected' : ''}>⚡ Spike Peak</option>
                        <option value="ramp-down" ${st.ramp_type === 'ramp-down' ? 'selected' : ''}>📉 Ramp-down</option>
                      </select>
                    </td>
                    <td class="py-2 px-3">
                      <input 
                        type="number" 
                        min="0" 
                        value="${st.target_vus || 0}" 
                        class="stage-field-target text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-mono font-bold w-full"
                      />
                    </td>
                    <td class="py-2 px-3">
                      <input 
                        type="text" 
                        value="${escapeHtml(st.duration_str || `${Math.round((st.duration_seconds || 60) / 60)}m`)}" 
                        class="stage-field-duration text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-mono w-full"
                        placeholder="z.B. 5m oder 30s"
                      />
                    </td>
                    <td class="py-2 px-3">
                      <input 
                        type="text" 
                        value="${escapeHtml(st.description || '')}" 
                        class="stage-field-desc text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] w-full"
                        placeholder="Optionale Phasennotiz"
                      />
                    </td>
                    <td class="py-2 px-3 text-right">
                      <button class="btn-remove-stage p-1 hover:text-red-400 text-[var(--text-muted)] transition-colors" data-stage-index="${i}" title="Stufe entfernen">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      </button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- ============================================================== -->
        <!-- TAB 3: WORKLOAD & SKRIPT-MIX (PUNKT 8 & 9) -->
        <!-- ============================================================== -->
        <div id="tab-content-scripts" class="${activeTab === 'scripts' ? 'block' : 'hidden'} space-y-6">
          <!-- Release Snapshot Header / Selector -->
          <div class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] shadow-sm">
            <div class="flex items-center gap-3">
              <div class="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">
                <i data-lucide="tag" class="w-4 h-4"></i>
              </div>
              <div>
                <div class="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                  <span>Freigegebener Release-Stand (SPoT)</span>
                  ${releases && releases.length > 0 ? `
                    <span class="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono font-semibold">
                      VERIFIZIERT
                    </span>
                  ` : `
                    <span class="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 font-mono font-semibold">
                      KEIN RELEASE
                    </span>
                  `}
                </div>
                <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Für Lasttests werden ausschließlich fertige, über "In DB freigeben" gesicherte Skripte aus PostgreSQL verwendet.
                </p>
              </div>
            </div>

            <div class="flex items-center gap-2.5">
              ${releases && releases.length > 0 ? `
                <div class="flex items-center gap-1.5">
                  <span class="text-[11px] text-[var(--text-muted)] font-medium">Version:</span>
                  <select id="select-controller-release" class="bg-[var(--bg-main)] border border-[var(--border-color)] text-xs text-[var(--text-main)] rounded px-2.5 py-1.5 font-mono focus:outline-none focus:border-sky-500">
                    ${releases.map(r => `
                      <option value="${r.id}" ${r.id === selectedReleaseId ? 'selected' : ''}>
                        ${escapeHtml(r.version)} (${r.git_commit_hash ? r.git_commit_hash.substring(0, 7) : 'n/a'}) • ${r.scripts_count} Skripte
                      </option>
                    `).join('')}
                  </select>
                </div>
              ` : ''}
              <button id="btn-release-new-version" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-semibold shadow-sm flex items-center gap-1.5 transition-colors" title="Neuen Stand in PostgreSQL freigeben">
                <i data-lucide="upload-cloud" class="w-3.5 h-3.5"></i>
                <span>Stand freigeben (Release)</span>
              </button>
            </div>
          </div>

          <!-- Phasen-Dauer: Startup & Teardown (Punkt 8) -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 p-3.5 bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)]">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1 flex items-center gap-1.5">
                <i data-lucide="play-circle" class="w-3.5 h-3.5 text-emerald-400"></i>
                Startup / Warmup-Phase (Dauer)
              </label>
              <input 
                type="text" 
                id="input-startup-duration" 
                value="${escapeHtml(scenario.startup_duration || '2m')}" 
                class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus:border-sky-500 text-[var(--text-main)] font-mono"
                placeholder="z.B. 2m oder 60s"
              />
              <span class="text-[10px] text-[var(--text-muted)] mt-0.5 block">Initiale Phase zum Hochfahren von Verbindungen & Caches</span>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1 flex items-center gap-1.5">
                <i data-lucide="stop-circle" class="w-3.5 h-3.5 text-rose-400"></i>
                Teardown / Cooldown-Phase (Dauer)
              </label>
              <input 
                type="text" 
                id="input-teardown-duration" 
                value="${escapeHtml(scenario.teardown_duration || '2m')}" 
                class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus:border-sky-500 text-[var(--text-main)] font-mono"
                placeholder="z.B. 2m oder 60s"
              />
              <span class="text-[10px] text-[var(--text-muted)] mt-0.5 block">Auslaufende Phase zum geordneten Herunterfahren aller VUs</span>
            </div>
          </div>

          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <i data-lucide="git-pull-request" class="w-4 h-4 text-sky-400"></i>
                Multi-Skript Workload-Mix & Allokation (Mix aus % und Absolut)
              </h3>
              <p class="text-xs text-[var(--text-muted)] mt-0.5">
                Weisen Sie Skripte dem Lasttest zu und definieren Sie deren Anteile entweder prozentual (%) oder als fixe absolute VUs.
              </p>
            </div>
            <div class="flex items-center gap-2">
              <button id="btn-balance-scripts" class="px-3 py-1.5 bg-sky-600/20 text-sky-400 hover:bg-sky-600/30 rounded border border-sky-500/30 text-xs font-semibold flex items-center gap-1.5 transition-colors">
                <i data-lucide="equal" class="w-3.5 h-3.5"></i>
                <span>Prozente gleichmäßig verteilen (100% Summe)</span>
              </button>
            </div>
          </div>

          <!-- Workload Summen-Banner mit Mix-Berechnung -->
          <div class="p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
            isWeightValid 
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' 
              : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
          }">
            <div class="flex items-center gap-2">
              <i data-lucide="${isWeightValid ? 'check-circle' : 'alert-triangle'}" class="w-4 h-4 shrink-0"></i>
              <span>
                Workload-Mix: 
                <strong class="font-mono font-bold">${totalAbsoluteVus} VUs</strong> absolut + 
                <strong class="font-mono font-bold">${totalPercent.toFixed(1)}%</strong> von verbleibenden 
                <strong class="font-mono font-bold">${remainingVusForPercent} VUs</strong> 
                ${isWeightValid ? '(Perfekt austariert)' : '(Achtung: Prozentuale Anteile müssen 100% der Rest-VUs ergeben)'}
              </span>
            </div>
            <span class="text-[11px] font-mono opacity-80">${scriptsDist.length} Skripte im Mix</span>
          </div>

          <!-- Skripte Tabelle mit Modus-Umschalter (% vs VUs) und Kurven-Sprung -->
          <div class="bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] overflow-hidden shadow-sm">
            <table class="w-full text-left text-xs">
              <thead class="bg-[var(--bg-main)] text-[var(--text-muted)] border-b border-[var(--border-color)] text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th class="py-2.5 px-3 w-12 text-center">Aktiv</th>
                  <th class="py-2.5 px-3">Skript-Name & Pfad</th>
                  <th class="py-2.5 px-3 w-28">Executor</th>
                  <th class="py-2.5 px-3 w-32 text-center">Allokations-Modus</th>
                  <th class="py-2.5 px-3 w-64">Anteil / Absolut</th>
                  <th class="py-2.5 px-3 w-28 font-mono">Effektive VUs</th>
                  <th class="py-2.5 px-3 w-24">Pacing</th>
                  <th class="py-2.5 px-3 w-24 text-center">Kurve</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border-color)]">
                ${cleanScripts.length === 0 ? `
                  <tr>
                    <td colspan="8" class="py-10 text-center text-xs text-[var(--text-muted)]">
                      <div class="max-w-md mx-auto space-y-2">
                        <i data-lucide="shield-alert" class="w-8 h-8 text-amber-400 mx-auto opacity-70"></i>
                        <p class="font-semibold text-[var(--text-main)] text-sm">
                          Keine lauffähigen Skripte verfügbar
                        </p>
                        <p class="text-xs text-[var(--text-muted)]">
                          HAR-Dateien und Aufnahmen sind keine ausführbaren Lasttests. Erstellen Sie zuerst im Explorer oder HAR Studio ein fertiges Skript (.js, .jmx).
                        </p>
                      </div>
                    </td>
                  </tr>
                ` : cleanScripts.map(sc => {
                  const distItem = scriptsDist.find(d => d.script_id === sc.id);
                  const isChecked = !!distItem;
                  const isJmeter = (sc.name || '').endsWith('.jmx');
                  const mode = distItem ? (distItem.allocation_mode || 'percent') : 'percent';
                  const weight = distItem ? (parseFloat(distItem.weight_percent) || 0) : 0;
                  const absVus = distItem ? (parseInt(distItem.target_vus, 10) || 0) : 0;
                  
                  let scriptEffectiveVus = 0;
                  if (isChecked) {
                    if (mode === 'absolute') {
                      scriptEffectiveVus = absVus;
                    } else {
                      scriptEffectiveVus = Math.round(remainingVusForPercent * (weight / 100));
                    }
                  }

                  const hasCustomCurve = distItem && distItem.stages && distItem.stages.length > 0;

                  return `
                    <tr class="hover:bg-[var(--bg-main)]/60 transition-colors ${isChecked ? 'bg-sky-500/5' : 'opacity-60'}">
                      <td class="py-2 px-3 text-center">
                        <input 
                          type="checkbox" 
                          class="script-checkbox rounded border-[var(--border-color)] bg-[var(--bg-main)] text-sky-600 focus:ring-0 cursor-pointer" 
                          data-script-id="${sc.id}" 
                          ${isChecked ? 'checked' : ''}
                        />
                      </td>
                      <td class="py-2 px-3">
                        <div class="flex items-center gap-2">
                          <i data-lucide="${isJmeter ? 'coffee' : 'code'}" class="w-4 h-4 ${isJmeter ? 'text-amber-400' : 'text-sky-400'}"></i>
                          <div>
                            <span class="font-semibold text-[var(--text-main)]">${escapeHtml(sc.name)}</span>
                            <span class="text-[10px] text-[var(--text-muted)] block font-mono">${escapeHtml(sc.subfolder || '/')}</span>
                          </div>
                        </div>
                      </td>
                      <td class="py-2 px-3">
                        ${isJmeter ? `
                          <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30 font-mono">
                            JMeter (.jmx)
                          </span>
                        ` : `
                          <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono">
                            k6 (JS)
                          </span>
                        `}
                      </td>
                      <td class="py-2 px-3 text-center">
                        <button 
                          class="btn-toggle-alloc-mode px-2 py-1 rounded text-[10px] font-mono font-bold border transition-colors ${
                            mode === 'percent' 
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/40 hover:bg-sky-500/25' 
                              : 'bg-purple-500/15 text-purple-300 border-purple-500/40 hover:bg-purple-500/25'
                          }" 
                          data-script-id="${sc.id}" 
                          title="Klicken zum Umschalten zwischen Prozentual (%) und Absolut (VUs)"
                          ${!isChecked ? 'disabled opacity-40' : ''}
                        >
                          ${mode === 'percent' ? '% Prozentual' : 'VUs Absolut'}
                        </button>
                      </td>
                      <td class="py-2 px-3">
                        ${mode === 'percent' ? `
                          <div class="flex items-center gap-3">
                            <input 
                              type="range" 
                              min="0" 
                              max="100" 
                              step="1" 
                              value="${weight}" 
                              class="script-weight-slider flex-1 accent-sky-500 ${!isChecked ? 'pointer-events-none opacity-40' : ''}" 
                              data-script-id="${sc.id}"
                              ${!isChecked ? 'disabled' : ''}
                            />
                            <div class="flex items-center font-mono">
                              <input 
                                type="number" 
                                min="0" 
                                max="100" 
                                step="0.5" 
                                value="${weight}" 
                                class="script-weight-input w-14 text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-right font-bold text-[var(--text-main)] ${!isChecked ? 'opacity-40' : ''}" 
                                data-script-id="${sc.id}"
                                ${!isChecked ? 'disabled' : ''}
                              />
                              <span class="ml-1 text-[var(--text-muted)] font-semibold">%</span>
                            </div>
                          </div>
                        ` : `
                          <div class="flex items-center gap-2">
                            <input 
                              type="number" 
                              min="0" 
                              max="100000" 
                              value="${absVus}" 
                              class="script-absolute-vus-input w-28 text-xs p-1 bg-[var(--bg-main)] border border-purple-500/40 rounded text-right font-bold text-purple-300 font-mono ${!isChecked ? 'opacity-40' : ''}" 
                              data-script-id="${sc.id}"
                              placeholder="z.B. 50"
                              ${!isChecked ? 'disabled' : ''}
                            />
                            <span class="text-[var(--text-muted)] font-semibold font-mono">VUs fix</span>
                          </div>
                        `}
                      </td>
                      <td class="py-2 px-3 font-mono font-bold text-sky-400">
                        ${isChecked ? `${scriptEffectiveVus} ${isTps ? 'TPS' : 'VUs'}` : '-'}
                      </td>
                      <td class="py-2 px-3">
                        <input 
                          type="text" 
                          value="${escapeHtml(distItem?.pacing_seconds || '1s')}" 
                          class="script-pacing-input text-xs p-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-mono w-20 text-center" 
                          data-script-id="${sc.id}"
                          placeholder="z.B. 1s"
                          ${!isChecked ? 'disabled' : ''}
                        />
                      </td>
                      <td class="py-2 px-3 text-center">
                        <button 
                          class="btn-goto-script-curve px-2 py-1 rounded text-[11px] font-medium bg-[var(--bg-card)] hover:bg-sky-500/20 text-sky-400 border border-[var(--border-color)] hover:border-sky-500/40 transition-colors flex items-center justify-center gap-1 mx-auto ${!isChecked ? 'opacity-30 pointer-events-none' : ''}"
                          data-script-id="${sc.id}"
                          title="Zur individuellen Lastkurve für dieses Skript wechseln"
                        >
                          <i data-lucide="line-chart" class="w-3.5 h-3.5"></i>
                          <span>${hasCustomCurve ? 'Kurve *' : 'Kurve'}</span>
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- ============================================================== -->
        <!-- TAB 4: CLUSTER & AGENTEN (RESSOURCEN-ALLOKATION) -->
        <!-- ============================================================== -->
        <div id="tab-content-agents" class="${activeTab === 'agents' ? 'block' : 'hidden'} space-y-6">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <i data-lucide="server" class="w-4 h-4 text-sky-400"></i>
                Cluster-Agenten & Lastverteilung
              </h3>
              <p class="text-xs text-[var(--text-muted)] mt-0.5">
                Kombinierte Lastverteilung über verteilte Lastgeneratoren (Load Agents).
              </p>
            </div>
            <div class="flex items-center gap-2">
              <label class="text-xs font-medium text-[var(--text-muted)]">Allokations-Modus:</label>
              <select id="select-agent-mode" class="text-xs p-1.5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-semibold">
                <option value="auto" ${scenario.agent_allocation_mode === 'auto' ? 'selected' : ''}>Auto-Cluster-Balance (Empfohlen)</option>
                <option value="manual" ${scenario.agent_allocation_mode === 'manual' ? 'selected' : ''}>Manuelle Zuweisung je Node</option>
              </select>
            </div>
          </div>

          <!-- Agenten Tabelle -->
          <div class="bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] overflow-hidden shadow-sm">
            <table class="w-full text-left text-xs">
              <thead class="bg-[var(--bg-main)] text-[var(--text-muted)] border-b border-[var(--border-color)] text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th class="py-2.5 px-3">Agent / Node</th>
                  <th class="py-2.5 px-3">Status</th>
                  <th class="py-2.5 px-3">CPU Kerne</th>
                  <th class="py-2.5 px-3">Freier RAM</th>
                  <th class="py-2.5 px-3">Kapazitäts-Gewichtung</th>
                  <th class="py-2.5 px-3 w-32 font-mono">Zugewiesene VUs</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border-color)]">
                ${agents.length === 0 ? `
                  <tr>
                    <td colspan="6" class="py-6 text-center text-xs text-[var(--text-muted)]">
                      Keine Agenten im Cluster registriert. (Standardmäßig führt die Master-Instanz den Test aus).
                    </td>
                  </tr>
                ` : agents.map(ag => {
                  const isOnline = ag.status === 'online' || ag.status === 'ready';
                  return `
                    <tr class="hover:bg-[var(--bg-main)]/60 transition-colors">
                      <td class="py-2.5 px-3">
                        <div class="flex items-center gap-2">
                          <i data-lucide="server" class="w-4 h-4 text-sky-400"></i>
                          <div>
                            <span class="font-bold text-[var(--text-main)]">${escapeHtml(ag.name || ag.hostname)}</span>
                            <span class="text-[10px] text-[var(--text-muted)] block font-mono">${escapeHtml(ag.ip_address)}</span>
                          </div>
                        </div>
                      </td>
                      <td class="py-2.5 px-3">
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 w-max ${
                          isOnline ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/15 text-red-400 border border-red-500/30'
                        }">
                          <span class="w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}"></span>
                          ${escapeHtml(ag.status)}
                        </span>
                      </td>
                      <td class="py-2.5 px-3 font-mono text-[var(--text-main)]">
                        ${ag.cpu_cores || 4} Kerne
                      </td>
                      <td class="py-2.5 px-3 font-mono text-[var(--text-main)]">
                        ${Math.round((ag.free_memory_mb || 4096) / 1024 * 10) / 10} GB
                      </td>
                      <td class="py-2.5 px-3">
                        <span class="text-[11px] text-[var(--text-muted)]">
                          Bis zu <strong>10.000 k6 VUs</strong> / <strong>1.000 JMeter</strong>
                        </span>
                      </td>
                      <td class="py-2.5 px-3 font-mono font-bold text-sky-400">
                        Auto-Balanciert
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- ============================================================== -->
        <!-- TAB 5: SLAS & CIRCUIT BREAKER (SICHERHEITSNETZ) -->
        <!-- ============================================================== -->
        <div id="tab-content-slas" class="${activeTab === 'slas' ? 'block' : 'hidden'} space-y-6">
          <div>
            <h3 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5 mb-1">
              <i data-lucide="shield-check" class="w-4 h-4 text-emerald-400"></i>
              SLA-Klassen (Service Level Agreements)
            </h3>
            <p class="text-xs text-[var(--text-muted)] mb-3">
              Wählen Sie SLAs aus dem Backlog aus. Verstoßen Messwerte im Testlauf gegen diese SLAs, wird dies markiert.
            </p>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              ${slas.length === 0 ? `
                <div class="p-4 bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)] col-span-full">
                  Keine SLA-Klassen vorhanden. Erstellen Sie SLAs im Backlog-Modul.
                </div>
              ` : slas.map(sla => {
                const isChecked = selectedSlas.includes(sla.id);
                return `
                  <label class="p-3 bg-[var(--bg-card)] rounded-lg border border-[var(--border-color)] hover:border-sky-500/50 cursor-pointer flex items-start gap-2.5 transition-colors ${isChecked ? 'ring-1 ring-sky-500/40 bg-sky-500/5' : ''}">
                    <input 
                      type="checkbox" 
                      class="sla-checkbox mt-0.5 rounded border-[var(--border-color)] bg-[var(--bg-main)] text-sky-600 focus:ring-0 cursor-pointer" 
                      data-sla-id="${sla.id}" 
                      ${isChecked ? 'checked' : ''}
                    />
                    <div class="flex-1 min-w-0">
                      <span class="font-bold text-xs text-[var(--text-main)] block truncate">${escapeHtml(sla.name)}</span>
                      <span class="text-[10px] text-[var(--text-muted)] block mt-0.5">
                        Max P95: <strong>${sla.max_response_time_ms || 2000}ms</strong> • Fehler: <strong>&lt; ${sla.max_error_rate_pct || 1}%</strong>
                      </span>
                    </div>
                  </label>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Circuit Breaker Not-Aus -->
          <div class="bg-[var(--bg-card)] p-4 rounded-lg border border-red-500/30 space-y-4">
            <div class="flex items-center gap-2">
              <i data-lucide="alert-octagon" class="w-4 h-4 text-red-400"></i>
              <h4 class="text-xs font-bold text-red-400 uppercase tracking-wider">
                Circuit Breaker (Automatischer Not-Abbruch)
              </h4>
            </div>
            <p class="text-xs text-[var(--text-muted)]">
              Schützt Ihre Zielsysteme vor Überlastungsschäden. Überschreitet der Testlauf diese Schwellwerte, wird er automatisch abgebrochen.
            </p>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Max. Fehlerrate (%)</label>
                <input 
                  type="number" 
                  id="circuit-max-error-rate" 
                  min="1" 
                  max="100" 
                  value="${circuit.max_error_rate_pct || 10}" 
                  class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus:border-red-500 text-[var(--text-main)] font-mono font-bold"
                />
              </div>

              <div>
                <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Max. P95 Antwortzeit (ms)</label>
                <input 
                  type="number" 
                  id="circuit-max-p95" 
                  min="100" 
                  step="100" 
                  value="${circuit.max_p95_ms || 5000}" 
                  class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus:border-red-500 text-[var(--text-main)] font-mono font-bold"
                />
              </div>

              <div>
                <label class="block text-xs font-medium text-[var(--text-muted)] mb-1">Prüf-Zeitfenster (Sekunden)</label>
                <input 
                  type="number" 
                  id="circuit-window-sec" 
                  min="5" 
                  max="300" 
                  value="${circuit.time_window_seconds || 30}" 
                  class="w-full text-xs p-2 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus:border-red-500 text-[var(--text-main)] font-mono font-bold"
                />
              </div>
            </div>

            <div class="pt-2">
              <label class="flex items-center gap-2 text-xs text-[var(--text-main)] cursor-pointer">
                <input 
                  type="checkbox" 
                  id="circuit-abort-agent" 
                  class="rounded border-[var(--border-color)] bg-[var(--bg-main)] text-red-600 focus:ring-0 cursor-pointer" 
                  ${circuit.abort_on_agent_failure !== false ? 'checked' : ''}
                />
                <span>Test sofort abbrechen, falls ein Cluster-Agent ausfällt oder nicht mehr erreichbar ist</span>
              </label>
            </div>
          </div>
        </div>

        </div>

        <!-- Dynamischer Inspector Splitter (User Rule 4) -->
        ${isInspectorOpen ? `
          <div id="loadtest-inspector-splitter" class="w-1.5 h-full cursor-col-resize hover:bg-sky-500/50 bg-[var(--border-color)] transition-colors shrink-0 z-10" title="Inspector-Breite anpassen"></div>
          <div id="loadtest-inspector-container" class="h-full bg-[var(--bg-main)] border-l border-[var(--border-color)] flex flex-col overflow-hidden shrink-0" style="width: ${inspectorWidth}px; min-width: 260px; max-width: 600px;">
            ${renderLoadtestControllerInspectorTemplate({ scenario, capacityPreview, isLoading: isLoadingCapacity })}
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

/**
 * 3. INSPECTOR (Rechts): Kapazitätsrechner & Testdaten-Budget (TDM)
 */
export function renderLoadtestControllerInspectorTemplate({
  scenario = null,
  capacityPreview = null,
  isLoading = false
}) {
  if (!scenario) {
    return `
      <div class="h-full flex items-center justify-center p-6 text-center text-xs text-[var(--text-muted)] select-none">
        Kein Szenario aktiv
      </div>
    `;
  }

  const prev = capacityPreview || {
    total_vus: scenario.target_vus || 100,
    estimated_ram_mb: 512,
    estimated_cpu_cores: 0.5,
    jmeter_scripts_count: 0,
    k6_scripts_count: 0,
    available_agents_count: 1,
    allocation_plan: [],
    data_pools_budget: [],
    warnings: []
  };

  const ramGb = Math.round((prev.estimated_ram_mb / 1024) * 10) / 10;

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] select-none overflow-hidden">
      <!-- 1. Header (Dunkler, neutral User Rule 4 via main.css) -->
      <div id="loadtest-inspector-header" class="h-10 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2">
          <i data-lucide="cpu" class="w-4 h-4 text-indigo-400"></i>
          <span class="text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">Kapazitäts-Rechner</span>
        </div>
        <div class="flex items-center gap-1">
          <button id="btn-recalculate-capacity" class="p-1 hover:bg-[var(--bg-card)] rounded text-[var(--text-muted)] hover:text-sky-400 transition-colors" title="Neu berechnen">
            <i data-lucide="${isLoading ? 'loader-2' : 'refresh-cw'}" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}"></i>
          </button>
          <button id="btn-close-inspector" class="p-1 hover:bg-[var(--bg-card)] rounded text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors" title="Inspector schließen">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- 2. Inhalt -->
      <div class="flex-1 overflow-y-auto p-3 space-y-4 text-xs">

        <!-- Engine Ressourcenschätzung -->
        <div class="bg-[var(--bg-card)] p-3 rounded-lg border border-[var(--border-color)] space-y-3">
          <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Ressourcen-Bedarf (Geschätzt)
          </span>

          <div class="grid grid-cols-2 gap-2">
            <div class="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
              <span class="text-[10px] text-[var(--text-muted)] block">Benötigter RAM</span>
              <span class="text-base font-bold text-sky-400 font-mono">
                ${ramGb >= 1 ? `${ramGb} GB` : `${prev.estimated_ram_mb} MB`}
              </span>
            </div>
            <div class="p-2.5 rounded bg-[var(--bg-main)] border border-[var(--border-color)]">
              <span class="text-[10px] text-[var(--text-muted)] block">Benötigte CPU</span>
              <span class="text-base font-bold text-emerald-400 font-mono">
                ${prev.estimated_cpu_cores} Kerne
              </span>
            </div>
          </div>

          <!-- Aufschlüsselung nach Executoren -->
          <div class="space-y-1.5 pt-1 text-[11px]">
            <div class="flex items-center justify-between text-[var(--text-muted)]">
              <span class="flex items-center gap-1.5">
                <i data-lucide="zap" class="w-3 h-3 text-emerald-400"></i>
                k6 Executoren (~3 MB/VU)
              </span>
              <span class="font-mono font-bold text-[var(--text-main)]">${prev.k6_scripts_count}</span>
            </div>
            <div class="flex items-center justify-between text-[var(--text-muted)]">
              <span class="flex items-center gap-1.5">
                <i data-lucide="coffee" class="w-3 h-3 text-amber-400"></i>
                JMeter JVM (~25 MB/Thread)
              </span>
              <span class="font-mono font-bold text-[var(--text-main)]">${prev.jmeter_scripts_count}</span>
            </div>
          </div>
        </div>

        <!-- Warnungen & Hinweise -->
        ${prev.warnings && prev.warnings.length > 0 ? `
          <div class="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 space-y-1.5">
            <div class="flex items-center gap-1.5 font-bold text-xs">
              <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0"></i>
              <span>Kapazitäts-Warnung</span>
            </div>
            <ul class="list-disc list-inside text-[11px] space-y-1 leading-relaxed">
              ${prev.warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}
            </ul>
          </div>
        ` : `
          <div class="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] flex items-center gap-2">
            <i data-lucide="check-circle" class="w-4 h-4 shrink-0"></i>
            <span>Cluster verfügt über ausreichende Ressourcen für diesen Testlauf.</span>
          </div>
        `}

        <!-- Testdaten-Budget (TDM Check) -->
        <div class="bg-[var(--bg-card)] p-3 rounded-lg border border-[var(--border-color)] space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <i data-lucide="database" class="w-3.5 h-3.5 text-emerald-400"></i>
              Testdaten-Budget (Redis)
            </span>
            <span class="text-[10px] text-emerald-400 font-mono bg-emerald-500/10 px-1.5 py-0.2 rounded border border-emerald-500/20">
              Auto-Seed :6380
            </span>
          </div>
          <p class="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Vor dem Teststart wird die isolierte Produktiv-DB (<code class="text-sky-300 font-mono">:6380</code>) automatisch mit den für diesen Lasttest erforderlichen Datensätzen bestückt.
          </p>

          ${prev.data_pools_budget && prev.data_pools_budget.length > 0 ? `
            <div class="space-y-1.5 pt-1">
              ${prev.data_pools_budget.map(dp => `
                <div class="p-2 bg-[var(--bg-main)] rounded border border-[var(--border-color)] flex items-center justify-between text-[11px]">
                  <span class="font-semibold text-[var(--text-main)] truncate max-w-[130px]" title="${escapeHtml(dp.pool_name)}">
                    ${escapeHtml(dp.pool_name)}
                  </span>
                  <div class="text-right font-mono">
                    <span class="${dp.is_sufficient !== false ? 'text-emerald-400' : 'text-amber-400 font-bold'}">
                      ${dp.available_rows || 0} / ${dp.estimated_consumption || 0}
                    </span>
                    <span class="text-[9px] text-[var(--text-muted)] block">Verfügbar / Bedarf</span>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="text-[11px] text-[var(--text-muted)] italic py-1">
              Keine datenpoolgebundenen Parameter in den Skripten erkannt.
            </div>
          `}
        </div>

        <!-- LoadRunner Controller Parallele Box -->
        <div class="p-2.5 rounded bg-[var(--bg-card)]/50 border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] space-y-1">
          <span class="font-bold text-[var(--text-main)] block">LoadRunner Controller Logik:</span>
          <p>
            VUs, Pacing und Transaktionsraten werden exakt nach dem LoadRunner Workload-Modell gesteuert.
          </p>
        </div>

      </div>
    </div>
  `;
}
