'use strict';

/**
 * Persistenz der Frontend-/UI-Logs in der Desktop-App.
 *
 * Spiegelbild des Python-Helpers src/logging_setup.py: Der Renderer schreibt
 * seine Logzeilen über IPC hierher; sie landen rotierend in
 * ``<log_root>/frontend/ui.log``. Damit zeigen Desktop-App und CLI
 * (bin/luprun-logs) dieselben Dateien.
 *
 * Log-Root-Auflösung (Hybrid, identisch zu Python):
 *   1. Umgebungsvariable LUP_LOG_DIR (hat Vorrang)
 *   2. Dev-Checkout (Repo mit .git): <repo>/logs
 *   3. Sonst: ~/.luprunner/logs
 *
 * Rotation: täglich (Umbenennung in "<datei>.<YYYY-MM-DD>"), 10 Tage Aufbewahrung
 * (über LUP_LOG_RETENTION_DAYS überschreibbar).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_RETENTION_DAYS = 10;

/** Level-Kürzel für die Log-Zeilen (sprechend statt Rohwert). */
const LEVEL_LABELS = {
  debug: 'DEBUG',
  info: 'INFO',
  success: 'OK',
  warn: 'WARN',
  warning: 'WARN',
  error: 'ERROR',
};

/** Felder, die bereits im Präfix stehen und nicht erneut ausgegeben werden. */
const PREFIX_FIELDS = ['level', 'message', 'source', 'timestamp'];

function repoRoot() {
  return path.resolve(__dirname, '..');
}

function retentionDays() {
  const raw = parseInt(process.env.LUP_LOG_RETENTION_DAYS || '', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_RETENTION_DAYS;
}

/** Ermittelt das Wurzelverzeichnis für alle Logs (siehe Modul-Docstring). */
function resolveLogRoot() {
  const explicit = process.env.LUP_LOG_DIR;
  if (explicit) return path.resolve(explicit.replace(/^~(?=\/|$)/, os.homedir()));
  const root = repoRoot();
  if (fs.existsSync(path.join(root, '.git'))) return path.join(root, 'logs');
  return path.join(os.homedir(), '.luprunner', 'logs');
}

/** Basisverzeichnis des lokalen Agenten (analog electron/agent-manager.js). */
function agentBaseDir() {
  const raw = process.env.LUP_AGENT_BASE_DIR || '~/.luprunner/agent';
  return path.resolve(raw.replace(/^~(?=\/|$)/, os.homedir()));
}

function toDayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Lokaler Zeitstempel im lesbaren Format "YYYY-MM-DD HH:MM:SS.mmm". */
function formatTimestamp(date) {
  const pad = (value, length = 2) => String(value).padStart(length, '0');
  return (
    `${toDayKey(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `.${pad(date.getMilliseconds(), 3)}`
  );
}

/** Löscht rotierte Dateien, die älter als die Aufbewahrungsfrist sind. */
function pruneOldLogs(dir, baseName) {
  const cutoff = Date.now() - retentionDays() * 24 * 60 * 60 * 1000;
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (_) {
    return;
  }
  for (const name of names) {
    if (!name.startsWith(baseName + '.')) continue;
    const full = path.join(dir, name);
    try {
      if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full);
    } catch (_) {
      /* Datei zwischenzeitlich entfernt */
    }
  }
}

/** Rotiert die aktive Log-Datei, wenn der Tag gewechselt hat. */
function rotateIfNeeded(filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (_) {
    return; // noch nicht vorhanden
  }
  const fileDay = toDayKey(stat.mtime);
  const today = toDayKey(new Date());
  if (fileDay === today) return;

  const rotated = `${filePath}.${fileDay}`;
  let target = rotated;
  let i = 1;
  while (fs.existsSync(target)) target = `${rotated}.${i++}`;
  try {
    fs.renameSync(filePath, target);
  } catch (_) {
    return;
  }
  pruneOldLogs(path.dirname(filePath), path.basename(filePath));
}

/**
 * Hängt UI-Logzeilen an <log_root>/frontend/ui.log an.
 *
 * Zeilenformat (sprechend, identisch zum Python-Fallback):
 *   2026-11-17 16:39:35.135 [INFO] Desktop: App gestartet (v2.0.0, Profil dev).
 *
 * @param {string} component
 * @param {string} filename
 * @param {Array<{level?: string, message?: string, source?: string}>|{level?: string, message?: string, source?: string}} entries
 * @returns {{written: number, file: string}}
 */
function append(component = 'frontend', filename = 'ui.log', entries) {
  const list = Array.isArray(entries) ? entries : [entries];
  const dir = path.join(resolveLogRoot(), component);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, filename);

  rotateIfNeeded(filePath);

  const lines = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const message = String(entry.message || '').trim();
    if (!message) continue;

    const source = String(entry.source || component).trim() || component;
    const level = LEVEL_LABELS[String(entry.level || 'info').toLowerCase()] || 'INFO';
    // Nur tatsächlich befüllte Zusatzfelder als JSON-Suffix (verhindert leere "{}").
    const rest = {};
    for (const [key, value] of Object.entries(entry)) {
      if (PREFIX_FIELDS.includes(key)) continue;
      if (value === undefined || value === null || value === '') continue;
      rest[key] = value;
    }
    const suffix = Object.keys(rest).length ? ' ' + JSON.stringify(rest) : '';
    lines.push(`${formatTimestamp(new Date())} [${level}] ${source}: ${message}${suffix}`);
  }

  if (lines.length) {
    fs.appendFileSync(filePath, lines.join('\n') + '\n', 'utf8');
  }
  return { written: lines.length, file: filePath };
}

/** Liest die letzten `lines` Zeilen inkl. rotierter Dateien. */
function readTail(component = 'frontend', filename = 'ui.log', lines = 200) {
  const dir = path.join(resolveLogRoot(), component);
  if (!fs.existsSync(dir)) return '';

  const rotated = fs
    .readdirSync(dir)
    .filter((n) => n.startsWith(filename + '.') && !n.endsWith('.gz'))
    .sort()
    .map((n) => path.join(dir, n));
  const active = path.join(dir, filename);
  const files = active && fs.existsSync(active) ? [...rotated, active] : rotated;

  const collected = [];
  for (const file of files) {
    try {
      collected.push(...fs.readFileSync(file, 'utf8').split(/\r?\n/));
    } catch (_) {
      /* Datei nicht lesbar */
    }
  }
  return (lines > 0 ? collected.slice(-lines) : collected).join('\n');
}

/** Listet alle Log-Dateien unter der Log-Wurzel (spiegelt bin/luprun-logs list). */
function list() {
  const root = resolveLogRoot();
  const out = [];
  const walk = (dir) => {
    let names;
    try {
      names = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const entry of names) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.log')) {
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch (_) {
          /* nicht lesbar */
        }
        out.push({ path: path.relative(root, full), size_bytes: size });
      }
    }
  };
  walk(root);
  return { root, files: out.sort((a, b) => a.path.localeCompare(b.path)) };
}

/** Listet alle Executor-Runs des lokalen Agenten inkl. vorhandener Logs. */
function listRuns() {
  const runsDir = path.join(agentBaseDir(), 'runs');
  const runs = [];
  let names;
  try {
    names = fs.readdirSync(runsDir, { withFileTypes: true });
  } catch (_) {
    return { runs };
  }
  for (const entry of names) {
    if (!entry.isDirectory()) continue;
    const logFile = path.join(runsDir, entry.name, 'logs', 'executor.log');
    let hasLog = false;
    let size = 0;
    let modified = null;
    try {
      const stat = fs.statSync(logFile);
      hasLog = true;
      size = stat.size;
      modified = stat.mtimeMs;
    } catch (_) {
      /* kein Log vorhanden */
    }
    runs.push({ run_id: entry.name, has_log: hasLog, size_bytes: size, modified_at: modified });
  }
  return { runs: runs.sort((a, b) => (b.modified_at || 0) - (a.modified_at || 0)) };
}

/** Liest die Logs eines Executor-Runs (inkl. Rotationen). */
function readRun(runId, lines = 200) {
  const logDir = path.join(agentBaseDir(), 'runs', String(runId || ''), 'logs');
  if (!logDir || !fs.existsSync(logDir)) return '';

  const rotated = fs
    .readdirSync(logDir)
    .filter((n) => n.startsWith('executor.log.') && !n.endsWith('.gz'))
    .sort()
    .map((n) => path.join(logDir, n));
  const active = path.join(logDir, 'executor.log');
  const files = fs.existsSync(active) ? [...rotated, active] : rotated;

  const collected = [];
  for (const file of files) {
    try {
      collected.push(...fs.readFileSync(file, 'utf8').split(/\r?\n/));
    } catch (_) {
      /* Datei nicht lesbar */
    }
  }
  return (lines > 0 ? collected.slice(-lines) : collected).join('\n');
}

module.exports = {
  resolveLogRoot,
  append,
  readTail,
  list,
  listRuns,
  readRun,
};
