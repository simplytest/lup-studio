/** Reine Template-Hilfsfunktionen für Lastkurven (Palette, Dauer-/Offset-Parsing). */

/**
 * Kanonische Dauer-Ermittlung einer einzelnen Laststufe in Sekunden.
 * Wird von den Kurven-Templates UND dem Haupt-Template (Timeline/Gantt) genutzt.
 */
export function parseSec(st) {
  if (!st) return 60;
  if (typeof st === 'number') return st > 0 ? st : 60;
  if (typeof st.duration_seconds === 'number' && !isNaN(st.duration_seconds) && st.duration_seconds > 0) {
    return st.duration_seconds;
  }
  const v = String(st.duration_str || st.duration || '2m').trim().toLowerCase();
  if (v.endsWith('s')) return parseInt(v, 10) || 60;
  if (v.endsWith('m')) return (parseInt(v, 10) || 1) * 60;
  if (v.endsWith('h')) return (parseInt(v, 10) || 1) * 3600;
  return parseInt(v, 10) || 60;
}

export const SCRIPT_PALETTE = [
  { stroke: '#38bdf8', fill: 'rgba(56, 189, 248, 0.12)', name: 'Sky', text: 'tone-info-fg', bg: 'tone-info-bg-strong', border: 'tone-info-bd' },
  { stroke: '#34d399', fill: 'rgba(52, 211, 153, 0.12)', name: 'Emerald', text: 'tone-success-fg', bg: 'tone-success-bg-strong', border: 'tone-success-bd' },
  { stroke: '#fbbf24', fill: 'rgba(251, 191, 36, 0.12)', name: 'Amber', text: 'tone-warning-fg', bg: 'tone-warning-bg-strong', border: 'tone-warning-bd' },
  { stroke: '#a78bfa', fill: 'rgba(167, 139, 250, 0.12)', name: 'Purple', text: 'tone-accent-fg', bg: 'tone-accent-bg-strong', border: 'tone-accent-bd' },
  { stroke: '#fb7185', fill: 'rgba(251, 113, 133, 0.12)', name: 'Rose', text: 'tone-danger-fg', bg: 'tone-danger-bg-strong', border: 'tone-danger-bd' },
  { stroke: '#22d3ee', fill: 'rgba(34, 211, 238, 0.12)', name: 'Cyan', text: 'tone-info-fg', bg: 'tone-info-bg-strong', border: 'tone-info-bd' },
  { stroke: '#f472b6', fill: 'rgba(244, 114, 182, 0.12)', name: 'Pink', text: 'tone-accent-fg', bg: 'tone-accent-bg-strong', border: 'tone-accent-bd' },
  { stroke: '#818cf8', fill: 'rgba(129, 140, 248, 0.12)', name: 'Indigo', text: 'tone-primary-fg', bg: 'tone-primary-bg-strong', border: 'tone-primary-bd' }
];

export function parseOffsetSeconds(val) {
  if (typeof val === 'number') return Math.max(0, val);
  if (!val) return 0;
  const str = String(val).trim().toLowerCase();
  if (!str) return 0;
  let total = 0;
  let matched = false;
  const hourMatch = str.match(/(\d+(?:\.\d+)?)\s*h/);
  if (hourMatch) { total += parseFloat(hourMatch[1]) * 3600; matched = true; }
  const minMatch = str.match(/(\d+(?:\.\d+)?)\s*m(?!s)/);
  if (minMatch) { total += parseFloat(minMatch[1]) * 60; matched = true; }
  const secMatch = str.match(/(\d+(?:\.\d+)?)\s*s/);
  if (secMatch) { total += parseFloat(secMatch[1]); matched = true; }
  if (!matched) {
    const rawNum = parseFloat(str);
    if (!isNaN(rawNum)) total = rawNum;
  }
  return Math.max(0, Math.round(total));
}

export function formatSecondsToDuration(sec) {
  if (!sec || sec <= 0) return '0s';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m > 0 && s > 0) return `${m}m ${s}s`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}
