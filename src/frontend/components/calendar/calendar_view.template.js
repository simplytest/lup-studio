/**
 * calendar_view.template.js
 * HTML-Templates für die Hauptansicht des Ressourcen- & Reservierungskalenders.
 * Strikte Clean-Code-Trennung: Reine Renderfunktionen ohne DOM-Zugriffe oder Business-Logik.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Formatieren von Minuten in lesbare Dauer (z.B. "90 Min" -> "1h 30m" oder "45 Min")
 */
export function formatDuration(minutes) {
  const m = parseInt(minutes, 10) || 0;
  if (m < 60) return `${m} Min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}

/**
 * Zeit- und Datumsformatierung in Browser-Lokalzeit (verhindert UTC-Versatz)
 */
export function formatTimeLocal(isoStr) {
  if (!isoStr) return '--:--';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '--:--';
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function formatDateTimeLocal(isoStr) {
  if (!isoStr) return '--';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '--';
  return d.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function toLocalDateTimeInputValue(val) {
  if (!val) return '';
  const d = (val instanceof Date) ? val : new Date(val);
  if (isNaN(d.getTime())) return '';
  const Y = d.getFullYear();
  const M = String(d.getMonth() + 1).padStart(2, '0');
  const D = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${Y}-${M}-${D}T${h}:${m}`;
}

export function formatDateLocalYMD(dOrIso) {
  if (!dOrIso) return '';
  const d = (dOrIso instanceof Date) ? dOrIso : new Date(dOrIso);
  if (isNaN(d.getTime())) return '';
  const Y = d.getFullYear();
  const M = String(d.getMonth() + 1).padStart(2, '0');
  const D = String(d.getDate()).padStart(2, '0');
  return `${Y}-${M}-${D}`;
}

export function formatDateGerman(d) {
  const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  return d.toLocaleDateString('de-DE', options);
}

/**
 * Haupt-Layout des Kalenders
 */
export function renderCalendarViewTemplate({
  currentView = 'month', // 'day' | 'workweek' | 'month' | 'year'
  currentDate = new Date(),
  currentRangeLabel = '',
  reservations = [],
  selectedReservation = null,
  inspectorOpen = true,
  inspectorWidth = 340,
  suts = [],
  agents = [],
  persons = []
}) {
  return `
    <div id="calendar-workspace-wrap" class="flex-1 flex flex-col h-full overflow-hidden bg-[var(--vscode-editor)] select-none">
      
      <!-- 1. OBERE STEUERUNGSLEISTE (Header) -->
      <div class="h-11 px-4 border-b border-[var(--border-color)] bg-[var(--explorer-header-bg)] flex items-center justify-between shrink-0">
        
        <!-- Links: Navigations-Buttons & Aktueller Datumsbereich -->
        <div class="flex items-center space-x-2">
          <button id="btn-cal-prev" class="btn btn-icon btn-xs p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)]" title="Zurück">
            <i data-lucide="chevron-left" class="w-4 h-4"></i>
          </button>
          <button id="btn-cal-today" class="px-2.5 py-1 text-xs font-semibold rounded bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] transition">
            Heute
          </button>
          <button id="btn-cal-next" class="btn btn-icon btn-xs p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)]" title="Weiter">
            <i data-lucide="chevron-right" class="w-4 h-4"></i>
          </button>
          
          <div class="h-4 w-px bg-[var(--border-color)] mx-1"></div>
          
          <h2 class="text-sm font-bold text-[var(--text-main)] tracking-wide font-sans pl-1" id="cal-current-range-label">
            ${escapeHtml(currentRangeLabel)}
          </h2>
        </div>

        <!-- Mitte: Ansicht-Umschalter (Tag, Arbeitswoche, Monat, Jahr) -->
        <div class="flex items-center bg-[var(--bg-subtle)] p-0.5 rounded-lg border border-[var(--border-color)] text-xs font-medium">
          <button class="px-3 py-1 rounded-md transition ${currentView === 'day' ? 'tone-info-solid text-white font-bold shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-view-mode="day">
            Tag
          </button>
          <button class="px-3 py-1 rounded-md transition ${currentView === 'workweek' ? 'tone-info-solid text-white font-bold shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-view-mode="workweek">
            Arbeitswoche
          </button>
          <button class="px-3 py-1 rounded-md transition ${currentView === 'month' ? 'tone-info-solid text-white font-bold shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-view-mode="month">
            Monat
          </button>
          <button class="px-3 py-1 rounded-md transition ${currentView === 'year' ? 'tone-info-solid text-white font-bold shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'}" data-view-mode="year">
            Jahr
          </button>
        </div>

        <!-- Rechts: Aktionen (Neue Reservierung, SUT definieren, Inspector Toggle) -->
        <div class="flex items-center space-x-2">
          <button id="btn-open-sut-manager" class="px-2.5 py-1 text-xs font-semibold rounded bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] flex items-center space-x-1.5 transition" title="Anwendungen (SUT) verwalten">
            <i data-lucide="app-window" class="w-3.5 h-3.5 tone-info-fg"></i>
            <span>SUTs</span>
          </button>
          
          <button id="btn-create-reservation" class="px-3 py-1 text-xs font-bold rounded tone-info-solid hover-tone-info-solid text-white shadow-xs flex items-center space-x-1.5 transition" title="Neue Reservierung anlegen">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Reservieren</span>
          </button>

          <div class="h-4 w-px bg-[var(--border-color)] mx-1"></div>

          <button id="btn-toggle-cal-inspector" class="btn btn-icon btn-xs p-1.5 rounded hover:bg-[var(--bg-hover)] ${inspectorOpen ? 'tone-info-fg tone-info-bg' : 'text-[var(--text-muted)]'}" title="${inspectorOpen ? 'Details ausblenden' : 'Details einblenden'}">
            <i data-lucide="sidebar-open" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- 2. ARBEITSBEREICH: Kalender (Mitte) + Splitter + Inspector (Rechts) -->
      <div class="flex-1 flex overflow-hidden relative">
        
        <!-- Kalender-Canvas -->
        <div id="calendar-canvas-container" class="flex-1 overflow-auto bg-[var(--vscode-editor)] flex flex-col min-w-0">
          ${renderCalendarContent({ currentView, currentDate, reservations, selectedReservation })}
        </div>

        <!-- Inspector Splitter & Panel (Rechts) -->
        ${inspectorOpen ? `
          <div id="calendar-inspector-splitter" class="w-1.5 h-full cursor-col-resize hover-tone-info-bg-strong bg-[var(--border-color)] transition-colors shrink-0 z-20" title="Inspector-Breite anpassen"></div>
          
          <div id="calendar-inspector-panel" class="border-l border-[var(--border-color)] bg-[var(--vscode-sidebar)] flex flex-col h-full shrink-0 overflow-y-auto" style="width: ${inspectorWidth}px;">
            ${renderReservationInspector({ reservation: selectedReservation, suts, agents, persons })}
          </div>
        ` : ''}

      </div>
    </div>
  `;
}

/**
 * Dispatcher für Kalenderinhalt je nach Ansicht
 */
function renderCalendarContent({ currentView, currentDate, reservations, selectedReservation }) {
  if (currentView === 'day') {
    return renderDayView({ currentDate, reservations, selectedReservation });
  } else if (currentView === 'workweek') {
    return renderWorkWeekView({ currentDate, reservations, selectedReservation });
  } else if (currentView === 'year') {
    return renderYearView({ currentDate, reservations, selectedReservation });
  }
  return renderMonthView({ currentDate, reservations, selectedReservation });
}

/**
 * =========================================================================
 * 1. MONATSANSICHT (7 Spalten Mo-So, Tage als Zellen mit Reservierungs-Chips)
 * =========================================================================
 */
export function renderMonthView({ currentDate, reservations = [], selectedReservation = null }) {
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Erster Tag des Monats & Tage im Monat
  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);
  const totalDays = lastDayOfMonth.getDate();

  // Wochentag des 1. (0 = So, 1 = Mo ... -> anpassen auf Mo=0, So=6)
  let startDayOfWeek = firstDayOfMonth.getDay() - 1;
  if (startDayOfWeek === -1) startDayOfWeek = 6;

  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
  const todayDateNum = today.getDate();

  // Wochentags-Header
  const weekDays = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  // Raster-Zellen vorbereiten (Previous Month Padding + Current Month + Next Month Padding)
  const prevMonthLastDate = new Date(year, month, 0).getDate();
  const cells = [];

  // Vormonat-Tage
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const dayNum = prevMonthLastDate - i;
    const cellDate = new Date(year, month - 1, dayNum);
    cells.push({ dayNum, cellDate, isCurrentMonth: false });
  }

  // Aktuelle Monatstage
  for (let d = 1; d <= totalDays; d++) {
    const cellDate = new Date(year, month, d);
    cells.push({ dayNum: d, cellDate, isCurrentMonth: true, isToday: isCurrentMonth && d === todayDateNum });
  }

  // Folgemonat auffüllen bis Vielfaches von 7
  const remaining = (7 - (cells.length % 7)) % 7;
  for (let n = 1; n <= remaining; n++) {
    const cellDate = new Date(year, month + 1, n);
    cells.push({ dayNum: n, cellDate, isCurrentMonth: false });
  }

  return `
    <div class="flex flex-col h-full">
      <!-- Wochentage Leiste -->
      <div class="grid grid-cols-7 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] text-center text-xs font-semibold py-2 text-[var(--text-muted)] shrink-0">
        ${weekDays.map(d => `<div class="uppercase tracking-wider text-[11px]">${d}</div>`).join('')}
      </div>

      <!-- Kalenderraster (Flex-1) -->
      <div class="grid grid-cols-7 flex-1 min-h-0 divide-x divide-y divide-[var(--border-color)] bg-[var(--vscode-editor)]">
        ${cells.map(c => {
          const dateStr = formatDateLocalYMD(c.cellDate);
          const dayReservations = reservations.filter(r => formatDateLocalYMD(r.start_time) === dateStr);

          return `
            <div class="min-h-[105px] p-1.5 flex flex-col overflow-hidden transition relative group ${c.isCurrentMonth ? 'bg-[var(--vscode-editor)]' : 'bg-[var(--bg-subtle)]/40 opacity-60'} ${c.isToday ? 'tone-info-bg' : ''}" data-cal-date="${dateStr}">
              <div class="flex items-center justify-between mb-1">
                <span class="text-xs font-bold ${c.isToday ? 'w-5 h-5 rounded-full tone-info-solid text-white flex items-center justify-center font-sans' : c.isCurrentMonth ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'}">
                  ${c.dayNum}
                </span>
                ${dayReservations.length > 0 ? `
                  <span class="text-[9px] font-mono text-[var(--text-muted)] font-bold">${dayReservations.length} Res.</span>
                ` : ''}
              </div>

              <!-- Reservierungs-Chips -->
              <div class="space-y-1 overflow-y-auto max-h-[120px] flex-1 pr-0.5">
                ${dayReservations.map(r => renderReservationPill(r, selectedReservation)).join('')}
              </div>

              <!-- Quick-Add Button on Hover -->
              <button class="absolute bottom-1 right-1 p-1 rounded bg-[var(--bg-subtle)] tone-info-fg hover-tone-info-solid hover:text-white opacity-0 group-hover:opacity-100 transition shadow-xs" data-quick-add-date="${dateStr}" title="Reservierung anlegen am ${dateStr}">
                <i data-lucide="plus" class="w-3 h-3"></i>
              </button>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

/**
 * =========================================================================
 * 2. ARBEITSWOCHE (5 Spalten Mo-Fr, Stundenzeilen 08:00 - 20:00)
 * Echte Zeitleistenplatzierung nach lokaler Startzeit und Dauer.
 * Parallele Reservierungen liegen sauber nebeneinander (überlappend)!
 * =========================================================================
 */
export function renderWorkWeekView({ currentDate, reservations = [], selectedReservation = null }) {
  // Start der Woche (Montag) ermitteln
  const d = new Date(currentDate);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Anpassen falls Sonntag
  const monday = new Date(d.setDate(diff));

  const days = [];
  const weekDayNames = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
  const todayStr = formatDateLocalYMD(new Date());

  for (let i = 0; i < 5; i++) {
    const dayDate = new Date(monday);
    dayDate.setDate(monday.getDate() + i);
    days.push({
      name: weekDayNames[i],
      date: dayDate,
      dateStr: formatDateLocalYMD(dayDate),
      dayNum: dayDate.getDate(),
      isToday: formatDateLocalYMD(dayDate) === todayStr
    });
  }

  const hours = [];
  for (let h = 8; h <= 20; h++) {
    hours.push(`${h < 10 ? '0' + h : h}:00`);
  }

  return `
    <div class="flex flex-col h-full overflow-x-auto">
      <div class="min-w-[1000px] flex flex-col flex-1">
        <!-- Header Mo-Fr -->
        <div class="grid grid-cols-[60px_repeat(5,1fr)] border-b border-[var(--border-color)] bg-[var(--bg-subtle)] text-center text-xs font-semibold shrink-0">
          <div class="py-2.5 text-[var(--text-muted)] border-r border-[var(--border-color)] font-mono text-[10px] flex items-center justify-center">Zeit</div>
          ${days.map(dy => `
            <div class="py-2.5 border-r border-[var(--border-color)] last:border-r-0 min-w-[180px] ${dy.isToday ? 'tone-info-bg tone-info-fg font-bold' : 'text-[var(--text-main)]'}">
              <span class="uppercase tracking-wider text-[11px]">${dy.name}</span>
              <span class="ml-1.5 px-1.5 py-0.5 rounded text-[11px] ${dy.isToday ? 'tone-info-solid text-white' : 'text-[var(--text-muted)]'}">${dy.dayNum}</span>
            </div>
          `).join('')}
        </div>

        <!-- Stundenzeilen mit Zeitleiste -->
        <div class="flex-1 overflow-y-auto">
          <div class="grid grid-cols-[60px_repeat(5,1fr)] divide-x divide-[var(--border-color)] min-h-[728px]">
            
            <!-- Zeitleiste links (08:00 - 20:00, 13 Stunden à 56px) -->
            <div class="w-[60px] bg-[var(--bg-subtle)]/40 divide-y divide-[var(--border-color)] text-right pr-2 text-[10px] font-mono text-[var(--text-muted)] shrink-0">
              ${hours.map(h => `<div class="h-14 pt-1">${h}</div>`).join('')}
            </div>

            <!-- Spalten Mo-Fr -->
            ${days.map(dy => {
              const dayRes = reservations.filter(r => formatDateLocalYMD(r.start_time) === dy.dateStr);

              // Dynamische Zeit-Positionierung und Überlappungs-Aufteilung berechnen
              const positionedRes = dayRes.map((r, rIdx) => {
                const sDate = new Date(r.start_time);
                const sHour = isNaN(sDate.getTime()) ? 8 : (sDate.getHours() + sDate.getMinutes() / 60);
                const durM = parseInt(r.duration_minutes, 10) || 60;
                const durH = durM / 60;

                // Begrenzen auf 08:00 bis 21:00
                const clampedStart = Math.max(8, Math.min(20.5, sHour));
                const topPx = Math.max(0, (clampedStart - 8) * 56);
                const heightPx = Math.max(52, Math.min(728 - topPx, durH * 56));

                // Überlappungsprüfung mit anderen Buchungen desselben Tages
                const overlaps = dayRes.filter(other => {
                  if (other.id === r.id) return false;
                  const oS = new Date(other.start_time).getTime();
                  const oDur = (parseInt(other.duration_minutes, 10) || 60) * 60000;
                  const oE = new Date(other.end_time).getTime() || (oS + oDur);
                  const rS = sDate.getTime();
                  const rE = new Date(r.end_time).getTime() || (rS + durM * 60000);
                  return rS < oE && rE > oS;
                });

                const isCompact = overlaps.length > 0;
                let layoutStyle = 'left: 4px; right: 4px;';
                if (overlaps.length > 0) {
                  // Parallele / überlappende Darstellung nebeneinander
                  const isSecondCol = rIdx % 2 === 1;
                  layoutStyle = isSecondCol
                    ? 'left: calc(50% + 2px); right: 4px;'
                    : 'left: 4px; right: calc(50% + 2px);';
                }

                return { r, topPx, heightPx, layoutStyle, isCompact };
              });

              return `
                <div class="divide-y divide-[var(--border-color)] bg-[var(--vscode-editor)] relative min-h-[728px]" data-workweek-date="${dy.dateStr}">
                  ${hours.map(h => `
                    <div class="h-14 hover-tone-info-bg transition border-b border-[var(--border-color)]/50 relative group">
                      <button class="absolute top-1 right-1 opacity-0 group-hover:opacity-100 p-0.5 rounded bg-[var(--bg-subtle)] tone-info-fg hover-tone-info-solid hover:text-white transition shadow-xs text-[10px]" data-quick-add-slot="${dy.dateStr}T${h}:00" title="Slot buchen">+ Slot</button>
                    </div>
                  `).join('')}
                  
                  <!-- Platzierte Reservierungsblöcke auf der echten Zeitleiste -->
                  ${positionedRes.map(({ r, topPx, heightPx, layoutStyle, isCompact }) => `
                    <div
                      class="absolute z-10 transition-all pointer-events-auto overflow-hidden box-border"
                      style="top: ${topPx}px; height: ${heightPx}px; ${layoutStyle}"
                    >
                      ${renderReservationDetailedCard(r, selectedReservation, true, isCompact)}
                    </div>
                  `).join('')}
                </div>
              `;
            }).join('')}

          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * =========================================================================
 * 3. TAGESANSICHT (24h detaillierte Aufteilung mit ausführlichen Karten)
 * =========================================================================
 */
export function renderDayView({ currentDate, reservations = [], selectedReservation = null }) {
  const dateStr = formatDateLocalYMD(currentDate);
  const dayRes = reservations.filter(r => formatDateLocalYMD(r.start_time) === dateStr);
  const isToday = dateStr === formatDateLocalYMD(new Date());

  const hours = [];
  for (let h = 7; h <= 22; h++) {
    hours.push(`${h < 10 ? '0' + h : h}:00`);
  }

  return `
    <div class="flex flex-col h-full">
      <!-- Tages-Banner -->
      <div class="p-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3">
          <span class="text-lg font-bold text-[var(--text-main)]">
            ${escapeHtml(formatDateGerman(currentDate))}
          </span>
          ${isToday ? `
            <span class="badge tone-info-bg-strong tone-info-fg border tone-info-bd font-semibold text-xs px-2 py-0.5">HEUTE</span>
          ` : ''}
          <span class="text-xs text-[var(--text-muted)] font-medium">(${dayRes.length} Reservierung${dayRes.length === 1 ? '' : 'en'})</span>
        </div>
        <button class="btn btn-xs btn-outline tone-info-fg tone-info-bd hover-tone-info-bg" data-quick-add-date="${dateStr}">
          <i data-lucide="plus" class="w-3.5 h-3.5 mr-1"></i>
          Reservierung für diesen Tag anlegen
        </button>
      </div>

      <!-- Stunden-Raster -->
      <div class="flex-1 overflow-y-auto p-4">
        <div class="max-w-4xl mx-auto space-y-2">
          ${hours.map(hour => {
            const hourInt = parseInt(hour.substring(0, 2), 10);
            const hourRes = dayRes.filter(r => {
              if (!r.start_time) return false;
              const d = new Date(r.start_time);
              return d.getHours() === hourInt;
            });

            return `
              <div class="flex items-start border-b border-[var(--border-color)] pb-3 pt-1 group">
                <div class="w-20 shrink-0 font-mono text-xs font-semibold text-[var(--text-muted)] group-hover-tone-info-fg pt-1">
                  ${hour}
                </div>
                <div class="flex-1 min-w-0 space-y-2">
                  ${hourRes.length === 0 ? `
                    <div class="h-7 border border-dashed border-transparent group-hover:border-[var(--border-color)] rounded px-3 flex items-center justify-between text-[11px] text-[var(--text-muted)] transition opacity-0 group-hover:opacity-100">
                      <span>Freier Zeitslot</span>
                      <button class="tone-info-fg hover:underline font-semibold" data-quick-add-slot="${dateStr}T${hour}:00">+ Reservieren</button>
                    </div>
                  ` : hourRes.map(r => renderReservationDetailedCard(r, selectedReservation, true)).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

/**
 * =========================================================================
 * 4. JAHRESANSICHT: Echte 12-Monate-Kalendermatrix (wie man es so kennt)
 * Buchungen sind farblich mit der SUT-Farbe hinterlegt.
 * Klick auf eine Buchung oder einen Tag springt direkt in die Wochenansicht!
 * =========================================================================
 */
export function renderYearView({ currentDate, reservations = [], selectedReservation = null }) {
  const year = currentDate.getFullYear();
  const months = [
    'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
    'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
  ];
  const weekDayHeaders = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const todayStr = formatDateLocalYMD(new Date());

  return `
    <div class="flex-1 overflow-y-auto p-4 bg-[var(--vscode-editor)]">
      <div class="max-w-7xl mx-auto space-y-6">
        
        <!-- Header Jahresübersicht -->
        <div class="flex flex-wrap items-center justify-between border-b border-[var(--border-color)] pb-3 gap-2">
          <div>
            <h2 class="text-xl font-bold text-[var(--text-main)] font-sans tracking-wide">Jahresübersicht ${year}</h2>
            <p class="text-xs text-[var(--text-muted)] mt-0.5">
              Klassische 12-Monatsübersicht mit farblich hinterlegten Buchungen. Klick auf eine Buchung wechselt direkt in die Wochenansicht.
            </p>
          </div>
          <div class="flex items-center space-x-3 text-xs text-[var(--text-muted)]">
            <span class="inline-flex items-center space-x-1.5 bg-[var(--bg-subtle)] px-2.5 py-1 rounded border border-[var(--border-color)]">
              <span class="w-3 h-3 rounded-sm tone-info-solid inline-block"></span>
              <span>SUT-Farbe = Buchungsbelegung</span>
            </span>
            <span class="inline-flex items-center space-x-1.5 bg-[var(--bg-subtle)] px-2.5 py-1 rounded border border-[var(--border-color)]">
              <span class="w-3 h-3 rounded-full border tone-info-bd inline-block"></span>
              <span>Heute</span>
            </span>
          </div>
        </div>

        <!-- 12-Monate-Gitter (4x3 auf großen Bildschirmen) -->
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          ${months.map((mName, mIdx) => {
            const firstDay = new Date(year, mIdx, 1);
            const totalDays = new Date(year, mIdx + 1, 0).getDate();

            // Mo=0 ... So=6
            let startOffset = firstDay.getDay() - 1;
            if (startOffset === -1) startOffset = 6;

            // Buchungen in diesem Monat
            const mMonthStr = `${year}-${String(mIdx + 1).padStart(2, '0')}`;
            const monthRes = reservations.filter(r => formatDateLocalYMD(r.start_time).startsWith(mMonthStr));

            // Map: dateStr -> Liste der Buchungen
            const dateToRes = {};
            monthRes.forEach(r => {
              const dStr = formatDateLocalYMD(r.start_time);
              if (!dateToRes[dStr]) dateToRes[dStr] = [];
              dateToRes[dStr].push(r);
            });

            return `
              <div class="border border-[var(--border-color)] rounded-xl p-3 bg-[var(--bg-subtle)] hover-tone-info-bd transition flex flex-col justify-between shadow-xs">
                
                <!-- Monats-Kopf -->
                <div class="flex items-center justify-between mb-2">
                  <span class="font-bold text-xs uppercase tracking-wider text-[var(--text-main)] font-sans">
                    ${mName}
                  </span>
                  <span class="badge ${monthRes.length > 0 ? 'tone-info-bg-strong tone-info-fg font-bold' : 'bg-transparent text-[var(--text-muted)]'} text-[10px] px-1.5 py-0.5">
                    ${monthRes.length} Buchung${monthRes.length === 1 ? '' : 'en'}
                  </span>
                </div>

                <!-- Wochentage Mo-So -->
                <div class="grid grid-cols-7 text-center text-[10px] font-semibold text-[var(--text-muted)] pb-1 border-b border-[var(--border-color)]/50 mb-1">
                  ${weekDayHeaders.map(w => `<div>${w}</div>`).join('')}
                </div>

                <!-- 7-Spalten Kalendermatrix -->
                <div class="grid grid-cols-7 gap-1 text-center text-xs">
                  <!-- Vorlauf-Leerfelder -->
                  ${Array.from({ length: startOffset }).map(() => `
                    <div class="h-6 w-full"></div>
                  `).join('')}

                  <!-- Monatstage 1..totalDays -->
                  ${Array.from({ length: totalDays }).map((_, i) => {
                    const dayNum = i + 1;
                    const dateStr = `${year}-${String(mIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                    const resList = dateToRes[dateStr] || [];
                    const isBooked = resList.length > 0;
                    const isToday = dateStr === todayStr;

                    // Primäre Buchungsfarbe (SUT-Farbe)
                    const firstRes = resList[0];
                    const resColor = isBooked ? (firstRes.color || '#0284c7') : '';
                    const titleText = isBooked
                      ? `${dateStr}: ${resList.map(r => r.name).join(', ')} (Klick -> Wochenansicht)`
                      : dateStr;

                    return `
                      <div
                        class="h-6 w-full flex items-center justify-center rounded text-[11px] font-medium transition cursor-pointer select-none
                          ${isBooked ? 'shadow-xs font-bold text-white hover:brightness-110 active:scale-95' : 'text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}
                          ${isToday && !isBooked ? 'ring-1 tone-info-ring font-bold tone-info-fg' : ''}"
                        ${isBooked ? `style="background-color: ${resColor};" data-jump-res-week="${firstRes.id}" data-jump-date="${dateStr}"` : `data-jump-date-week="${dateStr}"`}
                        title="${escapeHtml(titleText)}"
                      >
                        ${dayNum}
                      </div>
                    `;
                  }).join('')}
                </div>

                <!-- Liste der Monatsbuchungen als Schnellspring-Pills -->
                <div class="mt-3 pt-2 border-t border-[var(--border-color)] space-y-1 min-h-[48px]">
                  ${monthRes.length === 0 ? `
                    <div class="text-[10px] text-[var(--text-muted)] italic text-center py-1">Keine Buchungen</div>
                  ` : monthRes.slice(0, 2).map(r => {
                    const sColor = r.color || '#0284c7';
                    const sDate = new Date(r.start_time);
                    const dayPart = isNaN(sDate.getTime()) ? '--' : String(sDate.getDate()).padStart(2, '0');
                    return `
                      <div
                        class="px-2 py-1 rounded text-[10px] flex items-center justify-between cursor-pointer hover:brightness-110 transition bg-[var(--vscode-editor)] border border-[var(--border-color)] truncate group"
                        data-jump-res-week="${r.id}"
                        data-jump-date="${formatDateLocalYMD(r.start_time)}"
                        title="Klick wechselt in die Wochenansicht für ${escapeHtml(r.name)}"
                      >
                        <div class="flex items-center space-x-1.5 truncate">
                          <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${sColor};"></span>
                          <span class="font-semibold text-[var(--text-main)] group-hover-tone-info-fg truncate">${escapeHtml(r.name)}</span>
                        </div>
                        <span class="text-[9px] font-mono text-[var(--text-muted)] shrink-0 ml-1 font-bold">${dayPart}.</span>
                      </div>
                    `;
                  }).join('')}
                  ${monthRes.length > 2 ? `
                    <div class="text-[9px] tone-info-fg font-semibold text-center cursor-pointer hover:underline" data-jump-to-month="${year}-${mIdx}">
                      + ${monthRes.length - 2} weitere im Monat anzeigen
                    </div>
                  ` : ''}
                </div>

              </div>
            `;
          }).join('')}
        </div>

      </div>
    </div>
  `;
}

/**
 * =========================================================================
 * RESERVIERUNGS-PILL (Kompakt für Monatsansicht)
 * Zeigt Name + SUT-Farbe + Dauer + Startzeit + Ressourcen-Badges
 * =========================================================================
 */
export function renderReservationPill(r, selectedReservation) {
  const isSelected = selectedReservation && selectedReservation.id === r.id;
  const startTimeStr = formatTimeLocal(r.start_time);
  const durationStr = formatDuration(r.duration_minutes);
  const resColor = r.color || '#0284c7';

  // SUTs, Agenten, Personen ermitteln
  const sutDisplay = (r.sut_names && r.sut_names.length > 0)
    ? r.sut_names.join(', ')
    : (r.sut_name || r.resource_name || 'SUT');

  const agentDisplay = (r.agent_names && r.agent_names.length > 0)
    ? r.agent_names.join(', ')
    : (r.agent_id || '');

  const personDisplay = (r.person_names && r.person_names.length > 0)
    ? r.person_names.join(', ')
    : (r.person_name || '');

  return `
    <div
      class="p-1.5 rounded border text-[10px] cursor-pointer transition flex flex-col justify-between bg-[var(--vscode-editor)] ${isSelected ? 'ring-2 tone-info-ring shadow-md font-bold' : 'hover:scale-[1.01]'}"
      style="border-left: 3.5px solid ${resColor}; border-top-color: var(--border-color); border-right-color: var(--border-color); border-bottom-color: var(--border-color);"
      data-res-id="${r.id}"
      title="${escapeHtml(r.name)}&#10;SUT: ${escapeHtml(sutDisplay)}&#10;Agenten: ${escapeHtml(agentDisplay)}&#10;Tester: ${escapeHtml(personDisplay)}&#10;Start: ${startTimeStr} Uhr (${durationStr})&#10;Startart: ${r.start_type || 'manuell'}"
    >
      <div class="flex items-center justify-between space-x-1 min-w-0">
        <span class="font-bold truncate text-[var(--text-main)]">${escapeHtml(r.name)}</span>
        <span class="text-[9px] font-mono px-1 rounded bg-[var(--bg-subtle)] text-[var(--text-muted)] shrink-0">${durationStr}</span>
      </div>
      <div class="flex items-center justify-between text-[9px] text-[var(--text-muted)] mt-1">
        <span class="truncate flex items-center space-x-1">
          <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color: ${resColor};"></span>
          <span class="truncate font-semibold">${escapeHtml(sutDisplay)}</span>
        </span>
        <span class="font-mono ml-1 font-semibold text-[var(--text-main)]">${startTimeStr}</span>
      </div>
    </div>
  `;
}

/**
 * =========================================================================
 * DETAILLIERTE KARTE (für Arbeitswoche und Tagesansicht)
 * =========================================================================
 */
export function renderReservationDetailedCard(r, selectedReservation, isFullWidth = false, isCompact = false) {
  const isSelected = selectedReservation && selectedReservation.id === r.id;
  const startStr = formatTimeLocal(r.start_time);
  const endStr = formatTimeLocal(r.end_time);
  const durationStr = formatDuration(r.duration_minutes);
  const resColor = r.color || '#0284c7';
  const isAuto = r.start_type === 'automatisch';

  // SUTs, Agenten, Personen
  const sutList = (r.sut_names && r.sut_names.length > 0)
    ? r.sut_names
    : (r.sut_name ? [r.sut_name] : (r.resource_type === 'sut' ? [r.resource_name] : []));

  const agentList = (r.agent_names && r.agent_names.length > 0)
    ? r.agent_names
    : (r.agent_id ? [r.agent_id] : (r.resource_type === 'agent' ? [r.resource_name] : []));

  const personList = (r.person_names && r.person_names.length > 0)
    ? r.person_names
    : (r.person_name ? [r.person_name] : (r.resource_type === 'person' ? [r.resource_name] : []));

  const tooltipText = `${r.name || 'Reservierung'} (${startStr} – ${endStr})&#10;Dauer: ${durationStr}&#10;Startart: ${r.start_type || 'manuell'}&#10;SUT: ${sutList.join(', ')}&#10;Agenten: ${agentList.join(', ')}&#10;Tester: ${personList.join(', ')}`;

  if (isCompact) {
    return `
      <div
        class="p-1.5 rounded-lg border cursor-pointer transition shadow-xs bg-[var(--bg-subtle)] box-border overflow-hidden h-full flex flex-col justify-between ${isSelected ? 'ring-2 tone-info-ring font-bold' : 'hover-tone-info-bd'} ${isFullWidth ? 'w-full' : ''}"
        style="border-left: 3.5px solid ${resColor};"
        data-res-id="${r.id}"
        title="${tooltipText}"
      >
        <!-- Kopf: Farbpunkt + Name + Dauer -->
        <div>
          <div class="flex items-center justify-between gap-1 min-w-0">
            <div class="flex items-center space-x-1 min-w-0 truncate">
              <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${resColor};"></span>
              <span class="font-bold text-[11px] text-[var(--text-main)] truncate">${escapeHtml(r.name)}</span>
            </div>
            <span class="badge text-[8.5px] font-mono tone-info-bg-strong tone-info-fg border tone-info-bd px-1 py-0.2 shrink-0">${durationStr}</span>
          </div>

          <!-- Uhrzeit: kompakt ohne 'Uhr' Ballast -->
          <div class="flex items-center space-x-1 mt-0.5 text-[9.5px] text-[var(--text-main)] font-mono font-medium truncate">
            <i data-lucide="clock" class="w-2.5 h-2.5 text-[var(--text-muted)] shrink-0"></i>
            <span class="truncate">${startStr} – ${endStr}</span>
          </div>
        </div>

        <!-- Kompakte Ressourcen-Badges (vertikal gestapelt mit Icons & Truncate) -->
        <div class="mt-1 pt-1 border-t border-[var(--border-color)]/50 space-y-0.5 overflow-hidden">
          ${sutList.slice(0, 1).map(s => `
            <div class="flex items-center space-x-1 px-1 py-0.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[9px] text-[var(--text-main)] max-w-full truncate" title="SUT: ${escapeHtml(s)}">
              <i data-lucide="app-window" class="w-2.5 h-2.5 tone-info-fg shrink-0"></i>
              <span class="font-semibold truncate">${escapeHtml(s)}</span>
            </div>
          `).join('')}

          ${agentList.slice(0, 1).map(a => `
            <div class="flex items-center space-x-1 px-1 py-0.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[8.5px] font-mono text-[var(--text-muted)] max-w-full truncate" title="Agent: ${escapeHtml(a)}">
              <i data-lucide="server" class="w-2.5 h-2.5 tone-accent-fg shrink-0"></i>
              <span class="truncate">${escapeHtml(a)}</span>
            </div>
          `).join('')}

          ${personList.slice(0, 1).map(p => `
            <div class="flex items-center space-x-1 px-1 py-0.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[8.5px] text-[var(--text-muted)] max-w-full truncate" title="Tester: ${escapeHtml(p)}">
              <i data-lucide="user" class="w-2.5 h-2.5 tone-warning-fg shrink-0"></i>
              <span class="truncate">${escapeHtml(p)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Standard (nicht kompakt / ganzer Tag):
  return `
    <div
      class="p-2.5 rounded-lg border cursor-pointer transition shadow-xs bg-[var(--bg-subtle)] box-border overflow-hidden ${isSelected ? 'ring-2 tone-info-ring font-bold' : 'hover-tone-info-bd'} ${isFullWidth ? 'w-full' : ''}"
      style="border-left: 4px solid ${resColor};"
      data-res-id="${r.id}"
      title="${tooltipText}"
    >
      <div class="flex items-center justify-between gap-1.5 min-w-0">
        <div class="flex items-center space-x-1.5 min-w-0 truncate">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${resColor};"></span>
          <span class="font-bold text-xs text-[var(--text-main)] truncate">${escapeHtml(r.name)}</span>
        </div>
        <div class="flex items-center space-x-1.5 shrink-0">
          <span class="text-[9px] font-mono px-1.5 py-0.5 rounded uppercase border font-semibold ${isAuto ? 'tone-primary-bd tone-primary-fg tone-primary-bg' : 'tone-neutral-bd tone-neutral-fg tone-neutral-bg'}">
            ${isAuto ? 'Auto' : 'Manuell'}
          </span>
          <span class="badge text-[9px] font-mono tone-info-bg-strong tone-info-fg border tone-info-bd">${durationStr}</span>
        </div>
      </div>

      <div class="flex items-center justify-between mt-1 text-[11px] text-[var(--text-muted)] font-mono">
        <span class="truncate text-[var(--text-main)] font-sans font-medium flex items-center space-x-1">
          <i data-lucide="clock" class="w-3 h-3 text-[var(--text-muted)] shrink-0"></i>
          <span>${startStr} – ${endStr} Uhr</span>
        </span>
      </div>

      <!-- Multi-Ressourcen Badges -->
      <div class="mt-2 pt-1.5 border-t border-[var(--border-color)]/60 flex flex-wrap gap-1 text-[10px] overflow-hidden">
        ${sutList.map(s => `
          <span class="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[var(--text-main)] max-w-full truncate">
            <i data-lucide="app-window" class="w-3 h-3 tone-info-fg shrink-0"></i>
            <span class="font-semibold truncate">${escapeHtml(s)}</span>
          </span>
        `).join('')}

        ${agentList.map(a => `
          <span class="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[var(--text-main)] max-w-full truncate">
            <i data-lucide="server" class="w-3 h-3 tone-accent-fg shrink-0"></i>
            <span class="truncate">${escapeHtml(a)}</span>
          </span>
        `).join('')}

        ${personList.map(p => `
          <span class="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[var(--text-main)] max-w-full truncate">
            <i data-lucide="user" class="w-3 h-3 tone-warning-fg shrink-0"></i>
            <span class="truncate">${escapeHtml(p)}</span>
          </span>
        `).join('')}
      </div>
    </div>
  `;
}

/**
 * =========================================================================
 * RECHTE INSPECTOR-LEISTE (Details, Bearbeiten, Löschen)
 * Zeigt alle reservierten SUTs, Agenten und Tester übersichtlich an
 * =========================================================================
 */
export function renderReservationInspector({ reservation, suts = [], agents = [], persons = [] }) {
  if (!reservation) {
    return `
      <div class="p-4 flex flex-col items-center justify-center h-full text-center text-[var(--text-muted)]">
        <div class="w-12 h-12 rounded-xl bg-[var(--bg-subtle)] flex items-center justify-center mb-3">
          <i data-lucide="calendar" class="w-6 h-6 tone-info-fg"></i>
        </div>
        <h4 class="text-xs font-bold text-[var(--text-main)] uppercase tracking-wider mb-1 font-sans">Keine Reservierung gewählt</h4>
        <p class="text-[11px] max-w-xs leading-relaxed mb-4">
          Wähle einen Eintrag im Kalender aus oder klicke auf "Reservieren", um einen neuen Zeitslot mit SUTs, Agenten und Personen zu buchen.
        </p>
        <button id="btn-inspector-new-res" class="btn btn-sm tone-info-solid hover-tone-info-solid text-white font-bold px-3 py-1.5 rounded-lg shadow-xs flex items-center space-x-1.5">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          <span>Neue Reservierung</span>
        </button>
      </div>
    `;
  }

  const r = reservation;
  const durationStr = formatDuration(r.duration_minutes);
  const isAuto = r.start_type === 'automatisch';
  const resColor = r.color || '#0284c7';

  // Listen auflösen
  const sutList = (r.sut_names && r.sut_names.length > 0)
    ? r.sut_names
    : (r.sut_name ? [r.sut_name] : (r.resource_type === 'sut' ? [r.resource_name] : []));

  const agentList = (r.agent_names && r.agent_names.length > 0)
    ? r.agent_names
    : (r.agent_id ? [r.agent_id] : (r.resource_type === 'agent' ? [r.resource_name] : []));

  const personList = (r.person_names && r.person_names.length > 0)
    ? r.person_names
    : (r.person_name ? [r.person_name] : (r.resource_type === 'person' ? [r.resource_name] : []));

  return `
    <div class="flex flex-col h-full divide-y divide-[var(--border-color)] text-xs">
      
      <!-- Header -->
      <div class="p-3 bg-[var(--explorer-header-bg)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2 min-w-0">
          <span class="w-3 h-3 rounded-full shrink-0" style="background-color: ${resColor};"></span>
          <span class="font-bold text-xs uppercase tracking-wider text-[var(--text-main)] font-sans truncate">
            RESERVIERUNGS-DETAILS
          </span>
        </div>
        <button id="btn-close-inspector" class="btn btn-icon btn-xs p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]" title="Schließen">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <!-- Inhalt -->
      <div class="p-3 space-y-4 flex-1 overflow-y-auto">
        
        <!-- Titel & Status -->
        <div>
          <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-1">Titel / Name</label>
          <div class="text-sm font-bold text-[var(--text-main)]">${escapeHtml(r.name)}</div>
          <div class="flex items-center space-x-2 mt-1.5">
            <span class="badge ${r.status === 'ACTIVE' ? 'badge-rose animate-pulse' : r.status === 'COMPLETED' ? 'badge-emerald' : 'badge-sky'} text-[10px] uppercase font-bold">
              ${escapeHtml(r.status)}
            </span>
            <span class="badge ${isAuto ? 'tone-primary-bd tone-primary-fg tone-primary-bg' : 'tone-neutral-bd tone-neutral-fg tone-neutral-bg'} text-[10px] font-semibold">
              Startart: ${isAuto ? 'Automatisch' : 'Manuell'}
            </span>
          </div>
        </div>

        <!-- 1. Reservierte SUTs -->
        <div class="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2">
          <div class="flex items-center justify-between">
            <label class="text-[10px] font-bold uppercase tracking-wider tone-info-fg flex items-center space-x-1.5">
              <i data-lucide="app-window" class="w-3.5 h-3.5"></i>
              <span>Gesperrte SUTs (${sutList.length})</span>
            </label>
          </div>
          <div class="space-y-1">
            ${sutList.length === 0 ? `
              <div class="text-[11px] text-[var(--text-muted)] italic">Keine SUT hinterlegt</div>
            ` : sutList.map(s => `
              <div class="flex items-center space-x-2 p-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)]">
                <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${resColor};"></span>
                <span class="font-bold text-xs text-[var(--text-main)] truncate">${escapeHtml(s)}</span>
                <span class="text-[9px] px-1 rounded tone-danger-bg-strong tone-danger-fg border tone-danger-bd ml-auto font-mono">LOCKED</span>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- 2. Reservierte Agenten -->
        <div class="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2">
          <div class="flex items-center justify-between">
            <label class="text-[10px] font-bold uppercase tracking-wider tone-accent-fg flex items-center space-x-1.5">
              <i data-lucide="server" class="w-3.5 h-3.5"></i>
              <span>Gebuchte Agenten (${agentList.length})</span>
            </label>
          </div>
          <div class="space-y-1">
            ${agentList.length === 0 ? `
              <div class="text-[11px] text-[var(--text-muted)] italic">Keine Agenten hinterlegt</div>
            ` : agentList.map(a => {
              const agentObj = agents.find(ag => String(ag.id) === String(a) || ag.hostname === a);
              const netSpeed = agentObj?.network_speed;
              return `
              <div class="flex items-center space-x-2 p-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)]">
                <i data-lucide="cpu" class="w-3 h-3 tone-accent-fg shrink-0"></i>
                <span class="font-medium text-xs text-[var(--text-main)] truncate">${escapeHtml(a)}</span>
                ${netSpeed ? `
                  <span class="text-[9px] px-1.5 py-0.2 rounded tone-info-bg tone-info-fg border tone-info-bd ml-auto font-mono shrink-0">
                    ${escapeHtml(netSpeed)}
                  </span>
                ` : ''}
              </div>
            `;}).join('')}
          </div>
        </div>

        <!-- 3. Ausführende Personen / Tester -->
        <div class="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2">
          <div class="flex items-center justify-between">
            <label class="text-[10px] font-bold uppercase tracking-wider tone-warning-fg flex items-center space-x-1.5">
              <i data-lucide="users" class="w-3.5 h-3.5"></i>
              <span>Ausführende Tester (${personList.length})</span>
            </label>
          </div>
          <div class="space-y-1">
            ${personList.length === 0 ? `
              <div class="text-[11px] text-[var(--text-muted)] italic">Keine Tester hinterlegt</div>
            ` : personList.map(p => `
              <div class="flex items-center space-x-2 p-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)]">
                <i data-lucide="user-check" class="w-3 h-3 tone-warning-fg shrink-0"></i>
                <span class="font-medium text-xs text-[var(--text-main)] truncate">${escapeHtml(p)}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Zeitfenster & Dauer -->
        <div class="space-y-2">
          <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">Zeitraum & Dauer</label>
          
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="p-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)]">
              <span class="text-[10px] text-[var(--text-muted)] block">Start</span>
              <span class="font-mono font-bold text-[var(--text-main)]">${formatDateTimeLocal(r.start_time)}</span>
            </div>
            <div class="p-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)]">
              <span class="text-[10px] text-[var(--text-muted)] block">Ende</span>
              <span class="font-mono font-bold text-[var(--text-main)]">${formatDateTimeLocal(r.end_time)}</span>
            </div>
          </div>

          <div class="flex items-center justify-between text-xs p-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)]">
            <span class="text-[var(--text-muted)]">Geplante Dauer:</span>
            <span class="font-mono font-bold tone-info-fg">${durationStr} (${r.duration_minutes} Minuten)</span>
          </div>
        </div>

        <!-- Notizen / Beschreibung -->
        ${r.notes ? `
          <div>
            <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-1">Notizen / Zweck</label>
            <div class="p-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[11px] text-[var(--text-main)] whitespace-pre-wrap leading-relaxed">
              ${escapeHtml(r.notes)}
            </div>
          </div>
        ` : ''}

      </div>

      <!-- Footer Aktionen -->
      <div class="p-3 bg-[var(--bg-subtle)] flex items-center justify-between shrink-0 space-x-2">
        <button id="btn-delete-reservation" class="btn btn-xs btn-outline tone-danger-fg tone-danger-bd hover-tone-danger-bg flex items-center space-x-1" data-res-id="${r.id}">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          <span>Löschen</span>
        </button>

        <div class="flex items-center space-x-1.5">
          ${r.status === 'PLANNED' ? `
            <button id="btn-activate-reservation" class="btn btn-xs tone-success-solid hover-tone-success-solid text-white font-semibold px-2.5 py-1 rounded" data-res-id="${r.id}">
              Aktivieren
            </button>
          ` : r.status === 'ACTIVE' ? `
            <button id="btn-complete-reservation" class="btn btn-xs tone-info-solid hover-tone-info-solid text-white font-semibold px-2.5 py-1 rounded" data-res-id="${r.id}">
              Abschließen
            </button>
          ` : ''}
          <button id="btn-edit-reservation" class="btn btn-xs btn-primary px-3 py-1 font-bold" data-res-id="${r.id}">
            Bearbeiten
          </button>
        </div>
      </div>

    </div>
  `;
}

/**
 * =========================================================================
 * MODAL: RESERVIERUNG ERSTELLEN / BEARBEITEN (MULTI-RESSOURCEN)
 * Jede Buchung bindet SUT(s), Agent(en) und Person(en) gleichzeitig!
 * =========================================================================
 */
export function renderReservationModalTemplate({
  isEdit = false,
  reservation = null,
  suts = [],
  agents = [],
  persons = [],
  defaultDate = '',
  defaultSlot = '',
  nameLru = []
}) {
  const r = reservation || {};
  let currentStart = '';
  if (r.start_time) {
    currentStart = toLocalDateTimeInputValue(r.start_time);
  } else if (defaultSlot) {
    currentStart = toLocalDateTimeInputValue(defaultSlot);
  } else if (defaultDate) {
    currentStart = `${defaultDate}T09:00`;
  } else {
    currentStart = toLocalDateTimeInputValue(new Date());
  }
  const currentDuration = r.duration_minutes || 60;
  const currentStartType = r.start_type || 'manuell';

  const selectedSutIds = new Set((r.sut_ids || []).map(String));
  if (r.sut_id) selectedSutIds.add(String(r.sut_id));
  if (r.resource_type === 'sut' && r.resource_id) selectedSutIds.add(String(r.resource_id));

  const selectedAgentIds = new Set((r.agent_ids || []).map(String));
  if (r.agent_id) selectedAgentIds.add(String(r.agent_id));
  if (r.resource_type === 'agent' && r.resource_id) selectedAgentIds.add(String(r.resource_id));

  const selectedPersonIds = new Set((r.person_ids || []).map(String));
  if (r.person_name) selectedPersonIds.add(String(r.person_name));
  if (r.resource_type === 'person' && r.resource_id) selectedPersonIds.add(String(r.resource_id));

  const selectedSutCount = suts.filter(s => selectedSutIds.has(String(s.id)) || (suts.length === 1 && !isEdit)).length;
  const selectedAgentCount = agents.filter(a => selectedAgentIds.has(String(a.id)) || (agents.length === 1 && !isEdit)).length;
  const selectedPersonCount = persons.filter(p => selectedPersonIds.has(String(p.id)) || selectedPersonIds.has(p.name) || (persons.length === 1 && !isEdit)).length;

  return `
    <div id="reservation-modal-backdrop" class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--vscode-sidebar)] border border-[var(--border-color)] rounded-xl shadow-2xl max-w-xl w-full overflow-hidden text-xs flex flex-col max-h-[92vh]">
        
        <!-- Modal Header -->
        <div class="px-4 py-3 bg-[var(--explorer-header-bg)] border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2">
            <i data-lucide="calendar-plus" class="w-4 h-4 tone-info-fg"></i>
            <span class="font-bold uppercase tracking-wider text-[var(--text-main)] font-sans">
              ${isEdit ? 'Reservierung bearbeiten' : 'Neue Multi-Ressourcen-Reservierung'}
            </span>
          </div>
          <button id="btn-close-res-modal" class="btn btn-icon btn-xs p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Modal Body Form -->
        <form id="reservation-form" class="p-4 space-y-4 flex-1 overflow-y-auto">
          <input type="hidden" id="res-form-id" value="${escapeHtml(r.id || '')}">

          <!-- Name / Zweck mit LRU-Historie -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Bezeichnung / Lasttest-Zweck *
              </label>
              ${nameLru.length > 0 ? `
                <span class="text-[10px] text-[var(--text-subtle)] flex items-center space-x-1">
                  <i data-lucide="history" class="w-3 h-3 tone-info-fg"></i>
                  <span>LRU-Verlauf aktiv</span>
                </span>
              ` : ''}
            </div>
            
            <div class="relative">
              <input type="text" id="res-form-name" list="res-form-name-lru" autocomplete="off" required placeholder="z. B. Release-Abnahme Sprint 24, Stresstest Checkout" class="w-full px-3 py-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus-tone-info-bd focus:outline-none" value="${escapeHtml(r.name || '')}">
              <datalist id="res-form-name-lru">
                ${nameLru.map(name => `<option value="${escapeHtml(name)}">`).join('')}
              </datalist>
            </div>

            <!-- LRU Schnellauswahl-Chips -->
            ${nameLru.length > 0 ? `
              <div class="mt-1.5 flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-thin">
                <span class="text-[10px] text-[var(--text-subtle)] shrink-0 font-medium">Häufig/Zuletzt:</span>
                ${nameLru.slice(0, 8).map(name => `
                  <button type="button" class="btn-lru-name-chip px-2 py-0.5 rounded text-[10px] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] truncate max-w-[220px] transition shrink-0 cursor-pointer" data-name="${escapeHtml(name)}" title="${escapeHtml(name)}">
                    ${escapeHtml(name)}
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <!-- Startzeit & Dauer (oben unter dem Namen) -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-1">
                Startdatum & Uhrzeit *
              </label>
              <input type="datetime-local" id="res-form-start" required class="w-full px-2.5 py-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus-tone-info-bd focus:outline-none font-mono" value="${currentStart}">
            </div>

            <div>
              <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-1">
                Dauer (Minuten) *
              </label>
              <div class="flex items-center space-x-1">
                <input type="number" id="res-form-duration" required min="5" max="10080" step="5" class="w-full px-2.5 py-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus-tone-info-bd focus:outline-none font-mono" value="${currentDuration}">
                <select id="res-form-duration-preset" class="px-2 py-1.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[10px] text-[var(--text-muted)]">
                  <option value="">Presets</option>
                  <option value="30">30 Min</option>
                  <option value="60">1 Std</option>
                  <option value="120">2 Std</option>
                  <option value="240">4 Std</option>
                  <option value="480">8 Std</option>
                </select>
              </div>
            </div>
          </div>

          <!-- Startart (Manuell vs. Automatisch) -->
          <div>
            <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-1">
              Startart
            </label>
            <div class="grid grid-cols-2 gap-2">
              <label class="flex items-center space-x-2 p-2 rounded border border-[var(--border-color)] bg-[var(--vscode-editor)] cursor-pointer hover-tone-info-bd">
                <input type="radio" name="start_type" value="manuell" ${currentStartType === 'manuell' ? 'checked' : ''} class="tone-info-fg">
                <div>
                  <div class="font-bold text-xs text-[var(--text-main)]">Manuell</div>
                  <div class="text-[10px] text-[var(--text-muted)]">Tester startet den Lasttest selbst</div>
                </div>
              </label>

              <label class="flex items-center space-x-2 p-2 rounded border border-[var(--border-color)] bg-[var(--vscode-editor)] cursor-pointer hover-tone-info-bd">
                <input type="radio" name="start_type" value="automatisch" ${currentStartType === 'automatisch' ? 'checked' : ''} class="tone-info-fg">
                <div>
                  <div class="font-bold text-xs text-[var(--text-main)]">Automatisch</div>
                  <div class="text-[10px] text-[var(--text-muted)]">Autopilot / Scheduler startet automatisch</div>
                </div>
              </label>
            </div>
          </div>

          <!-- Hinweis Multi-Ressourcen -->
          <div class="p-2.5 rounded-lg border tone-info-bd tone-info-bg text-[11px] text-[var(--text-main)] leading-relaxed">
            <strong>Ressourcen-Zuweisung:</strong> Wähle nur die Komponenten aus, die für diesen Testlauf tatsächlich gesperrt werden sollen. Nicht ausgewählte SUTs und Lasttest-Agenten bleiben frei und können <strong>zeitgleich überlappend</strong> für andere Lasttests genutzt werden.
          </div>

          <!-- Kollisions-Warnbanner (wird dynamisch eingeblendet falls Ressourcen kollidieren) -->
          <div id="res-tree-collision-banner" class="hidden p-2.5 rounded-lg tone-danger-bg-strong border tone-danger-bd tone-danger-fg text-xs flex items-center space-x-2">
            <i data-lucide="alert-triangle" class="w-4 h-4 tone-danger-fg shrink-0"></i>
            <span id="res-tree-collision-banner-text" class="font-medium">Kollision erkannt: Eine oder mehrere Ressourcen sind im gewählten Zeitraum bereits belegt!</span>
          </div>

          <!-- RESSOURCEN-TREE VIEW (SUTs, Agenten, Personen) -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center space-x-1.5">
                <i data-lucide="folder-tree" class="w-3.5 h-3.5 tone-info-fg"></i>
                <span>Ressourcen-Baum (SUTs, Agenten, Tester) *</span>
              </label>
              <div class="flex items-center space-x-2 text-[10px]">
                <button type="button" id="btn-tree-expand-all" class="tone-info-fg hover-tone-info-fg">Alle aufklappen</button>
                <span class="text-[var(--text-subtle)]">•</span>
                <button type="button" id="btn-tree-collapse-all" class="tone-info-fg hover-tone-info-fg">Alle einklappen</button>
              </div>
            </div>

            <!-- Schnellsuch- / Filterfeld für den gesamten Baum -->
            <div class="relative">
              <i data-lucide="search" class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2.5 pointer-events-none"></i>
              <input type="text" id="res-tree-filter" placeholder="Ressourcen suchen / filtern (z. B. Agent-1, SUT, IP, 1G, Tester)..." class="w-full pl-8 pr-7 py-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus-tone-info-bd focus:outline-none">
              <button type="button" id="btn-clear-tree-filter" class="hidden absolute right-2 top-2 text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer" title="Filter leeren">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>

            <!-- Baum-Container -->
            <div class="border border-[var(--border-color)] rounded-lg max-h-72 overflow-y-auto divide-y divide-[var(--border-color)] bg-[var(--vscode-editor)] select-none">
              
              <!-- KATEGORIE 1: SUT (Anwendungen) -->
              <div class="tree-category" data-cat="sut">
                <div class="tree-cat-header sticky top-0 z-10 flex items-center justify-between px-3 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer transition border-b border-[var(--border-color)]">
                  <div class="flex items-center space-x-2 min-w-0">
                    <i data-lucide="chevron-down" class="tree-cat-chevron w-3.5 h-3.5 tone-info-fg transition-transform"></i>
                    <i data-lucide="app-window" class="w-3.5 h-3.5 tone-info-fg shrink-0"></i>
                    <span class="font-bold text-xs text-[var(--text-main)] truncate">1. Anwendungen unter Test (SUT)</span>
                    <span class="px-1.5 py-0.2 rounded text-[10px] font-mono tone-info-bg tone-info-fg border tone-info-bd tree-cat-badge-sut shrink-0">
                      ${selectedSutCount}/${suts.length}
                    </span>
                  </div>
                  <div class="flex items-center space-x-1.5 shrink-0 ml-2" onclick="event.stopPropagation()">
                    <button type="button" class="btn-cat-select-all text-[10px] tone-info-fg hover:underline cursor-pointer" data-target="res-sut">Alle</button>
                    <span class="text-[var(--text-subtle)] text-[10px]">•</span>
                    <button type="button" class="btn-cat-select-none text-[10px] tone-info-fg hover:underline cursor-pointer" data-target="res-sut">Keine</button>
                  </div>
                </div>

                <div class="tree-cat-body divide-y divide-[var(--border-color)] pl-5 bg-[var(--vscode-editor)]">
                  ${suts.length === 0 ? `
                    <div class="p-2.5 text-center text-[var(--text-muted)] italic text-[11px]">
                      Keine SUTs definiert.
                    </div>
                  ` : suts.map(s => {
                    const sColor = s.color || '#0284c7';
                    const isChecked = selectedSutIds.has(String(s.id)) || (suts.length === 1 && !isEdit);
                    const searchable = `${s.name} ${s.base_url || ''} ${s.environment || ''}`.toLowerCase();
                    return `
                      <label class="tree-item flex items-center justify-between p-2 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition" data-cat="sut" data-id="${escapeHtml(String(s.id))}" data-search="${escapeHtml(searchable)}">
                        <div class="flex items-center space-x-2 min-w-0">
                          <input type="checkbox" name="res-sut" value="${s.id}" ${isChecked ? 'checked' : ''} class="rounded tone-info-fg focus:ring-0">
                          <span class="w-3 h-3 rounded-full shrink-0" style="background-color: ${sColor};"></span>
                          <span class="font-semibold text-xs text-[var(--text-main)] truncate">${escapeHtml(s.name)}</span>
                          <span class="text-[10px] text-[var(--text-muted)] truncate font-mono">${escapeHtml(s.base_url)}</span>
                        </div>
                        <div class="flex items-center space-x-1.5 shrink-0 ml-2">
                          <span class="res-collision-tag hidden"></span>
                          <span class="badge uppercase text-[9px] font-mono border ${s.environment === 'PROD' ? 'tone-danger-fg tone-danger-bd' : 'tone-info-fg tone-info-bd'}">
                            ${escapeHtml(s.environment)}
                          </span>
                        </div>
                      </label>
                    `;
                  }).join('')}
                </div>
              </div>

              <!-- KATEGORIE 2: Agenten (gruppiert nach Agenten-Gruppen) -->
              <div class="tree-category" data-cat="agent">
                <div class="tree-cat-header sticky top-0 z-10 flex items-center justify-between px-3 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer transition border-b border-[var(--border-color)]">
                  <div class="flex items-center space-x-2 min-w-0">
                    <i data-lucide="chevron-down" class="tree-cat-chevron w-3.5 h-3.5 tone-accent-fg transition-transform"></i>
                    <i data-lucide="server" class="w-3.5 h-3.5 tone-accent-fg shrink-0"></i>
                    <span class="font-bold text-xs text-[var(--text-main)] truncate">2. Lasttest-Agenten & Gruppen</span>
                    <span class="px-1.5 py-0.2 rounded text-[10px] font-mono tone-accent-bg tone-accent-fg border tone-accent-bd tree-cat-badge-agent shrink-0">
                      ${selectedAgentCount}/${agents.length}
                    </span>
                  </div>
                  <div class="flex items-center space-x-1.5 shrink-0 ml-2" onclick="event.stopPropagation()">
                    <button type="button" class="btn-cat-select-all text-[10px] tone-info-fg hover:underline cursor-pointer" data-target="res-agent">Alle</button>
                    <span class="text-[var(--text-subtle)] text-[10px]">•</span>
                    <button type="button" class="btn-cat-select-none text-[10px] tone-info-fg hover:underline cursor-pointer" data-target="res-agent">Keine</button>
                  </div>
                </div>

                <div class="tree-cat-body pl-2 bg-[var(--vscode-editor)]">
                  ${agents.length === 0 ? `
                    <div class="p-2.5 text-center text-[var(--text-muted)] italic text-[11px]">
                      Keine Agenten registriert.
                    </div>
                  ` : (() => {
                    // Agenten nach ihren Gruppen strukturieren
                    const agentGroupsMap = new Map();
                    agents.forEach(a => {
                      const grp = a.group_name || (a.groups && a.groups[0]) || 'Default Group';
                      if (!agentGroupsMap.has(grp)) {
                        agentGroupsMap.set(grp, []);
                      }
                      agentGroupsMap.get(grp).push(a);
                    });

                    return Array.from(agentGroupsMap.entries()).map(([grpName, grpAgents]) => {
                      const grpSelectedCount = grpAgents.filter(a => selectedAgentIds.has(String(a.id)) || (agents.length === 1 && !isEdit)).length;
                      const isAllChecked = grpSelectedCount === grpAgents.length && grpAgents.length > 0;
                      const isPartiallyChecked = grpSelectedCount > 0 && grpSelectedCount < grpAgents.length;
                      const grpSpeed = grpAgents[0]?.network_speed || '1 Gbit/s LAN';
                      const grpTotalVus = grpAgents.reduce((sum, a) => sum + (a.max_vus || 0), 0);

                      return `
                        <div class="agent-group-block border-b border-[var(--border-color)]/60 last:border-b-0" data-group-name="${escapeHtml(grpName)}">
                          <!-- Gruppen-Header mit Checkbox zur gemeinsamen Auswahl aller Agenten der Gruppe -->
                          <div class="agent-group-header flex items-center justify-between px-2.5 py-1.5 bg-[var(--bg-elevated)]/50 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition border-b border-[var(--border-color)]/30">
                            <div class="flex items-center space-x-2 min-w-0 flex-1">
                              <button type="button" class="btn-toggle-group-collapse p-0.5 tone-accent-fg hover:text-white" data-group="${escapeHtml(grpName)}" title="Gruppe auf-/zuklappen">
                                <i data-lucide="chevron-down" class="group-chevron w-3 h-3 transition-transform"></i>
                              </button>
                              <input 
                                type="checkbox" 
                                class="cb-res-agent-group rounded tone-accent-fg focus:ring-0 cursor-pointer" 
                                data-group="${escapeHtml(grpName)}" 
                                title="Gruppe '${escapeHtml(grpName)}' mit allen ${grpAgents.length} Agenten auswählen / abwählen"
                                ${isAllChecked ? 'checked' : ''}
                                ${isPartiallyChecked ? 'data-indeterminate="true"' : ''}
                              />
                              <i data-lucide="folder-git-2" class="w-3.5 h-3.5 tone-accent-fg shrink-0"></i>
                              <span class="font-bold text-xs text-[var(--text-main)] truncate">${escapeHtml(grpName)}</span>
                              <span class="px-1.5 py-0.2 rounded text-[9px] font-mono tone-accent-bg tone-accent-fg border tone-accent-bd tree-group-badge" data-group="${escapeHtml(grpName)}">
                                ${grpSelectedCount}/${grpAgents.length}
                              </span>
                            </div>
                            <div class="flex items-center space-x-2 shrink-0 ml-2 text-[10px] text-[var(--text-muted)] font-mono">
                              <span class="px-1.5 py-0.5 rounded text-[9px] font-medium tone-accent-bg tone-accent-fg border tone-accent-bd">
                                ⚡ ${escapeHtml(grpSpeed)}
                              </span>
                              <span>${grpTotalVus} VUs</span>
                            </div>
                          </div>

                          <!-- Untergeordnete Agenten dieser Gruppe -->
                          <div class="agent-group-items divide-y divide-[var(--border-color)]/40 pl-5 bg-[var(--vscode-editor)]">
                            ${grpAgents.map(a => {
                              const aId = String(a.id);
                              const isChecked = selectedAgentIds.has(aId) || (agents.length === 1 && !isEdit);
                              const netSpeed = a.network_speed || grpSpeed;
                              const searchable = `${a.hostname || ''} ${a.id || ''} ${a.ip || ''} ${grpName} ${netSpeed} ${a.max_vus || ''}`.toLowerCase();
                              return `
                                <label class="tree-item flex items-center justify-between p-2 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition" data-cat="agent" data-id="${escapeHtml(aId)}" data-group="${escapeHtml(grpName)}" data-search="${escapeHtml(searchable)}" data-vus="${a.max_vus || 0}">
                                  <div class="flex items-center space-x-2 min-w-0">
                                    <input type="checkbox" name="res-agent" value="${escapeHtml(aId)}" data-group="${escapeHtml(grpName)}" ${isChecked ? 'checked' : ''} class="rounded tone-accent-fg focus:ring-0 cursor-pointer">
                                    <span class="font-semibold text-xs text-[var(--text-main)] truncate">${escapeHtml(a.hostname || a.id)}</span>
                                    <span class="text-[10px] text-[var(--text-muted)] font-mono truncate">${escapeHtml(a.ip || '')}</span>
                                  </div>
                                  <div class="flex items-center space-x-1.5 shrink-0 ml-2">
                                    <span class="res-collision-tag hidden"></span>
                                    <span class="px-1.5 py-0.5 rounded text-[9px] font-medium tone-info-bg tone-info-fg border tone-info-bd font-mono">
                                      ${escapeHtml(netSpeed)}
                                    </span>
                                    <span class="text-[10px] font-mono text-[var(--text-muted)]">
                                      ${a.max_vus || 0} VUs
                                    </span>
                                  </div>
                                </label>
                              `;
                            }).join('')}
                          </div>
                        </div>
                      `;
                    }).join('');
                  })()}
                </div>
              </div>

              <!-- KATEGORIE 3: Tester / Personen -->
              <div class="tree-category" data-cat="person">
                <div class="tree-cat-header sticky top-0 z-10 flex items-center justify-between px-3 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer transition border-b border-[var(--border-color)]">
                  <div class="flex items-center space-x-2 min-w-0">
                    <i data-lucide="chevron-down" class="tree-cat-chevron w-3.5 h-3.5 tone-warning-fg transition-transform"></i>
                    <i data-lucide="users" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
                    <span class="font-bold text-xs text-[var(--text-main)] truncate">3. Ausführende Person(en) / Tester</span>
                    <span class="px-1.5 py-0.2 rounded text-[10px] font-mono tone-warning-bg tone-warning-fg border tone-warning-bd tree-cat-badge-person shrink-0">
                      ${selectedPersonCount}/${persons.length}
                    </span>
                  </div>
                  <div class="flex items-center space-x-1.5 shrink-0 ml-2" onclick="event.stopPropagation()">
                    <button type="button" class="btn-cat-select-all text-[10px] tone-info-fg hover:underline cursor-pointer" data-target="res-person">Alle</button>
                    <span class="text-[var(--text-subtle)] text-[10px]">•</span>
                    <button type="button" class="btn-cat-select-none text-[10px] tone-info-fg hover:underline cursor-pointer" data-target="res-person">Keine</button>
                  </div>
                </div>

                <div class="tree-cat-body divide-y divide-[var(--border-color)] pl-5 bg-[var(--vscode-editor)]">
                  ${persons.length === 0 ? `
                    <div class="p-2.5 text-center text-[var(--text-muted)] italic text-[11px]">
                      Keine Benutzer vorhanden.
                    </div>
                  ` : persons.map(p => {
                    const pId = String(p.id);
                    const isChecked = selectedPersonIds.has(pId) || selectedPersonIds.has(p.name) || (persons.length === 1 && !isEdit);
                    const searchable = `${p.name || ''} ${p.email || ''} ${p.role || ''}`.toLowerCase();
                    return `
                      <label class="tree-item flex items-center justify-between p-2 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition" data-cat="person" data-id="${escapeHtml(pId)}" data-name="${escapeHtml(p.name)}" data-search="${escapeHtml(searchable)}">
                        <div class="flex items-center space-x-2 min-w-0">
                          <input type="checkbox" name="res-person" value="${escapeHtml(pId)}" ${isChecked ? 'checked' : ''} class="rounded tone-warning-fg focus:ring-0">
                          <span class="font-semibold text-xs text-[var(--text-main)] truncate">${escapeHtml(p.name)}</span>
                          <span class="text-[10px] text-[var(--text-muted)] truncate">${escapeHtml(p.email || p.role)}</span>
                        </div>
                        <div class="flex items-center space-x-1.5 shrink-0 ml-2">
                          <span class="res-collision-tag hidden"></span>
                          <span class="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-color)]">
                            ${escapeHtml(p.role || 'TESTER')}
                          </span>
                        </div>
                      </label>
                    `;
                  }).join('')}
                </div>
              </div>

            </div>
          </div>

          <!-- Notizen -->
          <div>
            <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-1">
              Bemerkungen / Abstimmung
            </label>
            <textarea id="res-form-notes" rows="2" placeholder="Zusätzliche Infos, Ansprechpartner, Ticket-ID..." class="w-full px-3 py-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus-tone-info-bd focus:outline-none resize-none">${escapeHtml(r.notes || '')}</textarea>
          </div>

          <div id="res-form-error" class="hidden p-2 rounded tone-danger-bg border tone-danger-bd tone-danger-fg text-xs"></div>
        </form>

        <!-- Modal Footer -->
        <div class="px-4 py-3 bg-[var(--bg-subtle)] border-t border-[var(--border-color)] flex items-center justify-between shrink-0">
          <button id="btn-cancel-res-modal" class="btn btn-xs btn-outline px-3 py-1.5">
            Abbrechen
          </button>
          <button id="btn-submit-res-modal" class="btn btn-xs tone-info-solid hover-tone-info-solid text-white font-bold px-4 py-1.5 rounded shadow-xs">
            ${isEdit ? 'Änderungen speichern' : 'Reservierung buchen'}
          </button>
        </div>

      </div>
    </div>
  `;
}

/**
 * =========================================================================
 * MODAL: SUTs (SYSTEM UNDER TEST) VERWALTEN & DEFINIEREN MIT FARBAUSWAHL
 * =========================================================================
 */
export function renderSutManagerModalTemplate({ suts = [] }) {
  // Vordefinierte Farbpalette für harmonische Zuordnung
  const colorPalette = [
    '#0284c7', // Sky
    '#0d9488', // Teal
    '#16a34a', // Green
    '#059669', // Emerald
    '#ca8a04', // Amber
    '#ea580c', // Orange
    '#e11d48', // Rose
    '#db2777', // Pink
    '#9333ea', // Purple
    '#4f46e5', // Indigo
    '#06b6d4'  // Cyan
  ];

  return `
    <div id="sut-manager-backdrop" class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div class="bg-[var(--vscode-sidebar)] border border-[var(--border-color)] rounded-xl shadow-2xl max-w-2xl w-full overflow-hidden text-xs flex flex-col max-h-[85vh]">
        
        <!-- Header -->
        <div class="px-4 py-3 bg-[var(--explorer-header-bg)] border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-2">
            <i data-lucide="app-window" class="w-4 h-4 tone-info-fg"></i>
            <span class="font-bold uppercase tracking-wider text-[var(--text-main)] font-sans">
              Anwendungen unter Test (SUT) verwalten
            </span>
          </div>
          <button id="btn-close-sut-modal" class="btn btn-icon btn-xs p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Body -->
        <div class="p-4 space-y-4 flex-1 overflow-y-auto">
          
          <!-- Erklärung SUT Sperre -->
          <div class="p-2.5 rounded-lg border tone-info-bd tone-info-bg text-[11px] text-[var(--text-main)] flex items-start space-x-2">
            <i data-lucide="shield-alert" class="w-4 h-4 tone-info-fg shrink-0 mt-0.5"></i>
            <div class="leading-relaxed">
              <strong>Zentrale SUT-Verwaltung & Farbkennzeichnung:</strong> Jede hier definierte SUT erhält eine eigene Farbe. Alle zugehörigen Lasttest-Reservierungen im Kalender werden automatisch mit dieser Farbe dargestellt.
            </div>
          </div>

          <!-- SUT anlegen / bearbeiten Formular -->
          <div class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-3">
            <h4 class="font-bold text-xs uppercase tracking-wider text-[var(--text-main)] font-sans flex items-center space-x-1.5" id="sut-form-heading">
              <i data-lucide="plus-circle" class="w-3.5 h-3.5 tone-info-fg"></i>
              <span>Neue SUT anlegen</span>
            </h4>

            <input type="hidden" id="sut-form-id" value="">

            <div class="grid grid-cols-3 gap-2">
              <div class="col-span-2">
                <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-0.5">Name *</label>
                <input type="text" id="sut-form-name" required placeholder="z. B. CRM Backend API, Webshop Frontend" class="w-full px-2.5 py-1 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus-tone-info-bd focus:outline-none">
              </div>
              <div>
                <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-0.5">Umgebung *</label>
                <select id="sut-form-env" class="w-full px-2 py-1 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-xs text-[var(--text-main)] focus-tone-info-bd focus:outline-none">
                  <option value="TEST">TEST</option>
                  <option value="STAGING">STAGING</option>
                  <option value="DEV">DEV</option>
                  <option value="PROD">PROD</option>
                </select>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2">
              <div class="col-span-2">
                <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-0.5">Base URL / Endpoint *</label>
                <input type="text" id="sut-form-url" required placeholder="https://api-staging.example.com" class="w-full px-2.5 py-1 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono focus-tone-info-bd focus:outline-none">
              </div>
              <div>
                <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-0.5">System-Key</label>
                <input type="text" id="sut-form-key" placeholder="crm-api" class="w-full px-2.5 py-1 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono focus-tone-info-bd focus:outline-none">
              </div>
            </div>

            <!-- Farbauswahl für SUT -->
            <div>
              <label class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-1">
                Kalender-Farbe der SUT *
              </label>
              <div class="flex items-center space-x-2">
                <input type="color" id="sut-form-color" value="#0284c7" class="w-8 h-8 rounded border border-[var(--border-color)] cursor-pointer bg-transparent p-0">
                <div class="flex items-center space-x-1.5 flex-wrap">
                  ${colorPalette.map(hex => `
                    <button type="button" class="w-5 h-5 rounded-full border border-black/20 hover:scale-110 active:scale-95 transition" style="background-color: ${hex};" data-palette-color="${hex}" title="${hex}"></button>
                  `).join('')}
                </div>
              </div>
            </div>

            <div class="flex items-center justify-between pt-1">
              <button id="btn-reset-sut-form" class="btn btn-xs btn-outline text-[var(--text-muted)] hidden">
                Bearbeiten abbrechen
              </button>
              <button id="btn-save-sut" class="btn btn-xs tone-info-solid hover-tone-info-solid text-white font-bold px-3 py-1 rounded ml-auto">
                SUT speichern
              </button>
            </div>
          </div>

          <!-- Bestehende SUT-Tabelle -->
          <div>
            <h4 class="font-bold text-xs uppercase tracking-wider text-[var(--text-muted)] mb-2 font-sans">
              Definierte Systeme (${suts.length})
            </h4>

            <div class="border border-[var(--border-color)] rounded-lg overflow-hidden">
              <table class="w-full text-left text-xs">
                <thead class="bg-[var(--bg-subtle)] border-b border-[var(--border-color)] text-[10px] uppercase font-bold text-[var(--text-muted)]">
                  <tr>
                    <th class="py-2 px-3">Farbe</th>
                    <th class="py-2 px-3">Status</th>
                    <th class="py-2 px-3">Name</th>
                    <th class="py-2 px-3">Base URL</th>
                    <th class="py-2 px-3">Umgebung</th>
                    <th class="py-2 px-3 text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[var(--border-color)]">
                  ${suts.length === 0 ? `
                    <tr><td colspan="6" class="py-4 text-center text-[var(--text-muted)] italic">Noch keine Anwendungen definiert.</td></tr>
                  ` : suts.map(s => `
                    <tr class="hover:bg-[var(--bg-hover)] transition">
                      <td class="py-2 px-3">
                        <span class="w-3.5 h-3.5 rounded-full inline-block shadow-xs" style="background-color: ${s.color || '#0284c7'};" title="SUT Farbe"></span>
                      </td>
                      <td class="py-2 px-3">
                        <span class="inline-flex items-center space-x-1.5">
                          <span class="w-2 h-2 rounded-full ${s.is_locked ? 'tone-danger-solid animate-pulse' : 'tone-success-bg-strong'}"></span>
                          <span class="text-[10px] font-bold ${s.is_locked ? 'tone-danger-fg' : 'tone-success-fg'}">
                            ${s.is_locked ? 'GESPERRT' : 'FREI'}
                          </span>
                        </span>
                      </td>
                      <td class="py-2 px-3 font-semibold text-[var(--text-main)]">${escapeHtml(s.name)}</td>
                      <td class="py-2 px-3 font-mono text-[11px] text-[var(--text-muted)]">${escapeHtml(s.base_url)}</td>
                      <td class="py-2 px-3">
                        <span class="badge uppercase text-[9px] font-mono border ${s.environment === 'PROD' ? 'tone-danger-fg tone-danger-bd' : 'tone-info-fg tone-info-bd'}">
                          ${escapeHtml(s.environment)}
                        </span>
                      </td>
                      <td class="py-2 px-3 text-right space-x-1">
                        <button class="btn btn-icon btn-xs p-1 tone-info-fg hover-tone-info-fg" data-edit-sut="${s.id}" title="Bearbeiten">
                          <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                        </button>
                        <button class="btn btn-icon btn-xs p-1 tone-danger-fg hover-tone-danger-fg" data-delete-sut="${s.id}" title="Löschen">
                          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                        </button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>

        </div>

        <!-- Footer -->
        <div class="px-4 py-2.5 bg-[var(--bg-subtle)] border-t border-[var(--border-color)] flex justify-end shrink-0">
          <button id="btn-done-sut-modal" class="btn btn-xs tone-neutral-solid hover-tone-neutral-solid font-semibold px-4 py-1.5 rounded">
            Fertig
          </button>
        </div>

      </div>
    </div>
  `;
}

/**
 * Kollisions-Badge im Ressourcen-Tree (Reservierungsansicht).
 * Zeigt an, dass eine Ressource im gewählten Zeitraum mit einer Buchung kollidiert.
 */
export function renderReservationCollisionTagTemplate({ name, time } = {}) {
  return `
    <span class="px-1.5 py-0.5 rounded text-[10px] font-bold tone-danger-bg-strong tone-danger-fg border tone-danger-bd flex items-center space-x-1" title="Kollision mit: ${escapeHtml(name)} (${escapeHtml(time)})">
      <i data-lucide="alert-triangle" class="w-3 h-3 tone-danger-fg shrink-0"></i>
      <span class="truncate max-w-[140px]">Kollision: ${escapeHtml(name)}</span>
    </span>
  `;
}

