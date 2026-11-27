/**
 * date_formats.js
 * Standard-Datums-/Zeitformat-Routinen für luprunner.
 *
 * Zweck:
 * - Zentrale, app-weite Presets für dynamische Datums-/Zeitwerte (Default-Routinen).
 * - Erkennung (Detektor), welches Format ein aufgenommener Wert verwendet.
 * - Ableitung eines strftime-Musters für Formate, die keinem Preset entsprechen.
 * - Formatierung eines Zeitpunkts (auch strftime) für die Laufzeit (flow.now).
 *
 * Reines Modul ohne DOM-/k6-Abhängigkeiten (auch in Node/Shared-Umgebung nutzbar).
 */

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (value, len = 2) => String(value).padStart(len, '0');

/**
 * App-Default-Routinen (Presets) für dynamische Datums-/Zeitwerte.
 * Diese sind immer verfügbar und gelten als "Standard-Set".
 */
export const DATE_FORMAT_PRESETS = {
  iso: { label: 'ISO 8601 (UTC, Millisekunden)', example: '2026-11-23T10:15:30.000Z' },
  iso_no_ms: { label: 'ISO 8601 (UTC, Sekunden)', example: '2026-11-23T10:15:30Z' },
  iso_local: { label: 'ISO 8601 (lokal, ohne Zone)', example: '2026-11-23T10:15:30' },
  date: { label: 'Datum YYYY-MM-DD', example: '2026-11-23' },
  date_dmy: { label: 'Datum DD.MM.YYYY', example: '23.11.2026' },
  date_compact: { label: 'Datum YYYYMMDD', example: '20261123' },
  datetime: { label: 'Datum & Zeit YYYY-MM-DD HH:MM:SS', example: '2026-11-23 10:15:30' },
  time: { label: 'Uhrzeit HH:MM:SS', example: '10:15:30' },
  time_hm: { label: 'Uhrzeit HH:MM', example: '10:15' },
  epoch_s: { label: 'Unix-Epoche (Sekunden)', example: '1795419330' },
  epoch_ms: { label: 'Unix-Epoche (Millisekunden)', example: '1795419330000' },
  rfc1123: { label: 'HTTP-Datum RFC 1123 (GMT)', example: 'Mon, 23 Nov 2026 10:15:30 GMT' }
};

export function listDateFormatPresets() {
  return Object.entries(DATE_FORMAT_PRESETS).map(([id, meta]) => ({ id, ...meta }));
}

export function isDefaultPreset(id) {
  return Object.prototype.hasOwnProperty.call(DATE_FORMAT_PRESETS, String(id || ''));
}

export function describeDateFormat(id) {
  if (!id) return null;
  const preset = DATE_FORMAT_PRESETS[id];
  if (preset) return preset.label;
  if (String(id).startsWith('custom:')) return `Eigenes Format (${String(id).slice(7)})`;
  return id;
}

function localParts(date) {
  return {
    Y: date.getFullYear(),
    M: date.getMonth() + 1,
    D: date.getDate(),
    H: date.getHours(),
    Mi: date.getMinutes(),
    S: date.getSeconds(),
    ms: date.getMilliseconds()
  };
}

/**
 * Formatiert einen Zeitpunkt gemäß Preset-ID oder "custom:<strftime>".
 */
export function formatDate(date, ref = 'iso') {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const key = String(ref || 'iso');

  if (key.startsWith('custom:')) {
    return strftime(d, key.slice(7));
  }

  const p = localParts(d);
  switch (key) {
    case 'iso': return d.toISOString();
    case 'iso_no_ms': return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
    case 'iso_local':
      return `${p.Y}-${pad(p.M)}-${pad(p.D)}T${pad(p.H)}:${pad(p.Mi)}:${pad(p.S)}`;
    case 'date': return `${p.Y}-${pad(p.M)}-${pad(p.D)}`;
    case 'date_dmy': return `${pad(p.D)}.${pad(p.M)}.${p.Y}`;
    case 'date_compact': return `${p.Y}${pad(p.M)}${pad(p.D)}`;
    case 'datetime': return `${p.Y}-${pad(p.M)}-${pad(p.D)} ${pad(p.H)}:${pad(p.Mi)}:${pad(p.S)}`;
    case 'time': return `${pad(p.H)}:${pad(p.Mi)}:${pad(p.S)}`;
    case 'time_hm': return `${pad(p.H)}:${pad(p.Mi)}`;
    case 'epoch_s': return String(Math.floor(d.getTime() / 1000));
    case 'epoch_ms': return String(d.getTime());
    case 'rfc1123': return d.toUTCString();
    default: return d.toISOString();
  }
}

const STRFTIME_REPLACERS = {
  '%Y': d => String(d.getFullYear()),
  '%y': d => pad(d.getFullYear() % 100),
  '%m': d => pad(d.getMonth() + 1),
  '%d': d => pad(d.getDate()),
  '%H': d => pad(d.getHours()),
  '%M': d => pad(d.getMinutes()),
  '%S': d => pad(d.getSeconds()),
  '%b': d => MONTHS_SHORT[d.getMonth()],
  '%a': d => DAYS_SHORT[d.getDay()],
  '%%': () => '%'
};

/**
 * Minimale strftime-Implementierung (Untermenge) für dynamische Eigenformate.
 */
export function strftime(date, pattern) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return String(pattern || '').replace(/%[YymdHMSba%]/g, token => {
    const fn = STRFTIME_REPLACERS[token];
    return fn ? fn(d) : token;
  });
}

// --- Erkennung -------------------------------------------------------------

const DETECT_PATTERNS = [
  { preset: 'iso', re: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/ },
  { preset: 'iso_no_ms', re: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/ },
  { preset: 'iso_local', re: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/ },
  { preset: 'rfc1123', re: /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/ },
  { preset: 'datetime', re: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/ },
  { preset: 'date', re: /^\d{4}-\d{2}-\d{2}$/ },
  { preset: 'date_dmy', re: /^\d{2}\.\d{2}\.\d{4}$/ },
  { preset: 'date_compact', re: /^\d{8}$/ },
  { preset: 'time', re: /^\d{2}:\d{2}:\d{2}$/ },
  { preset: 'time_hm', re: /^\d{2}:\d{2}$/ }
];

// Eigenformate (nicht im Standard-Set) – werden als custom:<strftime> abgeleitet.
const CUSTOM_PATTERNS = [
  { re: /^(\d{2})\/(\d{2})\/(\d{4})$/, pattern: '%d/%m/%Y' },
  { re: /^(\d{4})\/(\d{2})\/(\d{2})$/, pattern: '%Y/%m/%d' },
  { re: /^(\d{2})-(\d{2})-(\d{4})$/, pattern: '%d-%m-%Y' },
  { re: /^(\d{4})\.(\d{2})\.(\d{2})$/, pattern: '%Y.%m.%d' },
  { re: /^(\d{2})\.(\d{2})\.(\d{2})$/, pattern: '%d.%m.%y' },
  { re: /^(\d{2})-([A-Za-z]{3})-(\d{4})$/, pattern: '%d-%b-%Y' },
  { re: /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/, pattern: '%Y%m%d%H%M%S' },
  { re: /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2})$/, pattern: '%d-%m-%Y %H:%M:%S' }
];

function isValidDateParts(year, month, day, hour = 0, minute = 0, second = 0) {
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  const d = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function isValidEpochSeconds(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return false;
  const ms = n * 1000;
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  return year >= 2000 && year <= 2100;
}

/**
 * Erkennt, welches Datums-/Zeitformat ein Wert verwendet.
 * @returns {{id:string, isDefault:boolean, preset:string|null, pattern:string|null}|null}
 */
export function detectDateFormat(value) {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length < 4) return null;

  // Epoche (nur plausible Zeiträume 2000-2100)
  if (/^\d{13}$/.test(raw)) {
    const d = new Date(Number(raw));
    if (d.getUTCFullYear() >= 2000 && d.getUTCFullYear() <= 2100) {
      return { id: 'epoch_ms', isDefault: true, preset: 'epoch_ms', pattern: null };
    }
  }
  if (/^\d{10}$/.test(raw) && isValidEpochSeconds(raw)) {
    return { id: 'epoch_s', isDefault: true, preset: 'epoch_s', pattern: null };
  }

  for (const entry of DETECT_PATTERNS) {
    if (!entry.re.test(raw)) continue;
    if (entry.preset === 'date_compact') {
      const year = Number(raw.slice(0, 4));
      const month = Number(raw.slice(4, 6));
      const day = Number(raw.slice(6, 8));
      if (!isValidDateParts(year, month, day)) continue;
    }
    return { id: entry.preset, isDefault: true, preset: entry.preset, pattern: null };
  }

  for (const entry of CUSTOM_PATTERNS) {
    const match = raw.match(entry.re);
    if (!match) continue;
    if (entry.pattern === '%d.%m.%y' || entry.pattern === '%d.%m.%Y') {
      const day = Number(match[1]);
      const month = Number(match[2]);
      const year = Number(match[3].length === 2 ? `20${match[3]}` : match[3]);
      if (!isValidDateParts(year, month, day)) continue;
    }
    return { id: `custom:${entry.pattern}`, isDefault: false, preset: null, pattern: entry.pattern };
  }

  return null;
}

export function isDateLike(value) {
  return detectDateFormat(value) !== null;
}

/**
 * Prüft, ob ein Wert exakt dem angegebenen Format-Referenz (Preset oder custom) entspricht.
 */
export function matchesDateFormat(value, ref) {
  const detected = detectDateFormat(value);
  if (!detected) return false;
  return detected.id === ref;
}
