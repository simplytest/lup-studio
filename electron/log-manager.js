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
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');

const DEFAULT_RETENTION_DAYS = 10;
const DEFAULT_LOKI_URL = 'http://127.0.0.1:3100';
const LOKI_MAX_BUFFER = 500;
const LOKI_BATCH_SIZE = 50;
const LOKI_FLUSH_INTERVAL_MS = 1000;
const LOKI_REQUEST_TIMEOUT_MS = 1500;
const LOKI_MAX_LABEL_LENGTH = 64;
const LOKI_MAX_MESSAGE_LENGTH = 16384;

const SAFE_IDENTIFIER_RE = /^[A-Za-z0-9_-]{1,128}$/;
const SAFE_LOG_FILENAME_RE = /^[A-Za-z0-9_.-]+\.log$/;

/** Low-cardinality Loki level mapping aligned with Python logging levels. */
const LOKI_LEVEL_MAP = {
  debug: 'debug',
  info: 'info',
  ok: 'info',
  success: 'info',
  warn: 'warning',
  warning: 'warning',
  error: 'error',
  err: 'error',
  critical: 'critical',
  fatal: 'critical',
};

/** Metadata fields excluded when collecting extra payload fields for Loki. */
const LOKI_INTERNAL_FIELDS = new Set([
  'component',
  'filename',
  'level',
  'message',
  'source',
  'timestamp',
  'timestampMs',
  'env',
  'extra',
]);

const lokiBuffer = [];
let lokiFlushTimer = null;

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

/** Validates that a log component name is a safe path segment. */
function validateSafeLogComponent(component) {
  const value = typeof component === 'string' ? component : '';
  if (!SAFE_IDENTIFIER_RE.test(value)) {
    throw new Error(`Invalid log component: ${String(component)}`);
  }
  return value;
}

/** Validates that a log filename is a safe single basename ending in .log without traversal. */
function validateSafeLogFilename(filename) {
  const value = typeof filename === 'string' ? filename : '';
  if (!SAFE_LOG_FILENAME_RE.test(value) || value.includes('..') || path.basename(value) !== value) {
    throw new Error(`Invalid log filename: ${String(filename)}`);
  }
  return value;
}

/** Validates that a run_id is a safe single path segment. */
function validateSafeRunId(runId) {
  const value = typeof runId === 'string' ? runId : '';
  if (!SAFE_IDENTIFIER_RE.test(value)) {
    throw new Error(`Invalid run_id: ${String(runId)}`);
  }
  return value;
}

/** Ensures a resolved filesystem target stays strictly inside the expected base directory. */
function assertPathWithinBase(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Path escapes base directory: ${resolvedTarget}`);
  }
  return resolvedTarget;
}

/** Returns true when Loki log shipping is explicitly disabled via environment. */
function isLokiDisabled() {
  const flag = String(process.env.LUP_LOKI_DISABLED || '').trim().toLowerCase();
  return flag === '1' || flag === 'true' || flag === 'yes';
}

/** Sanitizes a Loki label value to keep stream cardinality bounded and valid. */
function sanitizeLabelValue(value, fallback) {
  const cleaned = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, LOKI_MAX_LABEL_LENGTH);
  return cleaned || fallback;
}

/** Normalizes arbitrary UI/desktop log levels into low-cardinality Loki levels. */
function normalizeLokiLevel(level) {
  const key = String(level || 'info').trim().toLowerCase();
  return LOKI_LEVEL_MAP[key] || 'info';
}

/** Resolves a numeric epoch millisecond timestamp from raw entry input. */
function resolveTimestampMs(rawTimestamp) {
  if (typeof rawTimestamp === 'number' && Number.isFinite(rawTimestamp) && rawTimestamp > 0) {
    return Math.trunc(rawTimestamp);
  }
  if (typeof rawTimestamp === 'string' && rawTimestamp.trim()) {
    const parsed = Date.parse(rawTimestamp);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

/** Converts epoch milliseconds to a Loki nanosecond timestamp string. */
function toNanoseconds(ms) {
  const safeMs = Number.isFinite(ms) ? Math.trunc(ms) : Date.now();
  return String(BigInt(safeMs) * 1000000n);
}

/** Builds the target Loki push endpoint URL from LUP_LOKI_URL. */
function resolveLokiPushUrl() {
  const base = (String(process.env.LUP_LOKI_URL || '').trim() || DEFAULT_LOKI_URL).replace(/\/+$/, '');
  const endpoint = base.endsWith('/loki/api/v1/push') ? base : `${base}/loki/api/v1/push`;
  return new URL(endpoint);
}

/** Collects non-empty extra fields from a normalized record or flat log entry. */
function extractLokiExtraFields(record) {
  const extra = {};
  if (record.extra && typeof record.extra === 'object') {
    for (const [key, value] of Object.entries(record.extra)) {
      if (value === undefined || value === null || value === '') continue;
      if (key === 'message' || key === 'source' || key === 'filename') continue;
      extra[key] = value;
    }
  }
  for (const [key, value] of Object.entries(record)) {
    if (LOKI_INTERNAL_FIELDS.has(key)) continue;
    if (value === undefined || value === null || value === '') continue;
    extra[key] = value;
  }
  return extra;
}

/**
 * Pure helper building a Loki `/loki/api/v1/push` payload grouped by low-cardinality labels.
 *
 * @param {Array<object>} records
 * @param {string|{env?: string, component?: string, filename?: string}} [options]
 * @returns {{streams: Array<{stream: object, values: Array<[string, string]>}>}}
 */
function buildLokiPushPayload(records, options = {}) {
  const opts = typeof options === 'string' ? { env: options } : (options || {});
  const list = Array.isArray(records) ? records : [];
  const defaultEnv = sanitizeLabelValue(opts.env || process.env.LUP_ENV, 'dev');
  const streamsByKey = new Map();

  for (const record of list) {
    if (!record || typeof record !== 'object') continue;
    let message = String(record.message || '').trim();
    if (!message) continue;
    if (message.length > LOKI_MAX_MESSAGE_LENGTH) {
      message = message.slice(0, LOKI_MAX_MESSAGE_LENGTH);
    }

    const component = sanitizeLabelValue(record.component || opts.component, 'frontend');
    const level = normalizeLokiLevel(record.level);
    const env = sanitizeLabelValue(record.env, defaultEnv);
    const source = String(record.source || component).trim() || component;
    const filename = String(record.filename || opts.filename || 'ui.log').trim() || 'ui.log';
    const rawTs = record.timestampMs !== undefined ? record.timestampMs : record.timestamp;
    const tsNs = toNanoseconds(resolveTimestampMs(rawTs));
    const linePayload = {
      message,
      source,
      filename,
      ...extractLokiExtraFields(record),
    };

    const key = `${component}|${level}|${env}`;
    let streamEntry = streamsByKey.get(key);
    if (!streamEntry) {
      streamEntry = {
        stream: { app: 'luprunner', component, level, env },
        values: [],
      };
      streamsByKey.set(key, streamEntry);
    }
    streamEntry.values.push([tsNs, JSON.stringify(linePayload)]);
  }

  for (const streamEntry of streamsByKey.values()) {
    streamEntry.values.sort((a, b) => {
      const ta = BigInt(a[0]);
      const tb = BigInt(b[0]);
      return ta < tb ? -1 : ta > tb ? 1 : 0;
    });
  }

  return { streams: Array.from(streamsByKey.values()) };
}

/** Sends a Loki push payload asynchronously; fails silently on network or timeout errors. */
function postLokiPayload(payload) {
  try {
    const url = resolveLokiPushUrl();
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

    const transport = url.protocol === 'https:' ? https : http;
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    const req = transport.request(
      url,
      {
        method: 'POST',
        timeout: LOKI_REQUEST_TIMEOUT_MS,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': body.length,
        },
      },
      (res) => {
        res.resume();
      }
    );

    req.on('socket', (socket) => {
      if (socket && typeof socket.unref === 'function') socket.unref();
    });
    req.on('timeout', () => {
      req.destroy();
    });
    req.on('error', () => {
      /* fail-silent: Loki may be unreachable in offline desktop sessions */
    });
    req.end(body);
  } catch (_) {
    /* fail-silent */
  }
}

/** Schedules an unreffed flush timer so Electron exit is never delayed. */
function scheduleLokiFlush(delayMs = LOKI_FLUSH_INTERVAL_MS) {
  if (lokiFlushTimer) return;
  lokiFlushTimer = setTimeout(() => {
    lokiFlushTimer = null;
    flushLokiBuffer();
  }, delayMs);
  if (typeof lokiFlushTimer.unref === 'function') lokiFlushTimer.unref();
}

/** Drains up to one batch from the in-memory buffer and ships it to Loki. */
function flushLokiBuffer() {
  if (lokiFlushTimer) {
    clearTimeout(lokiFlushTimer);
    lokiFlushTimer = null;
  }
  if (!lokiBuffer.length) return;
  if (isLokiDisabled()) {
    lokiBuffer.length = 0;
    return;
  }

  const batch = lokiBuffer.splice(0, LOKI_BATCH_SIZE);
  const payload = buildLokiPushPayload(batch);
  if (payload.streams.length) {
    postLokiPayload(payload);
  }

  if (lokiBuffer.length >= LOKI_BATCH_SIZE) {
    scheduleLokiFlush(0);
  } else if (lokiBuffer.length > 0) {
    scheduleLokiFlush(LOKI_FLUSH_INTERVAL_MS);
  }
}

/** Enqueues normalized log records for non-blocking batched delivery to Loki. */
function enqueueLokiRecords(records) {
  if (!Array.isArray(records) || !records.length || isLokiDisabled()) return;
  try {
    for (const record of records) {
      lokiBuffer.push(record);
    }
    if (lokiBuffer.length > LOKI_MAX_BUFFER) {
      lokiBuffer.splice(0, lokiBuffer.length - LOKI_MAX_BUFFER);
    }
    if (lokiBuffer.length >= LOKI_BATCH_SIZE) {
      flushLokiBuffer();
    } else {
      scheduleLokiFlush(LOKI_FLUSH_INTERVAL_MS);
    }
  } catch (_) {
    /* fail-silent */
  }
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
  const safeComponent = validateSafeLogComponent(component);
  const safeFilename = validateSafeLogFilename(filename);
  const list = Array.isArray(entries) ? entries : [entries];
  const logRoot = resolveLogRoot();
  const dir = assertPathWithinBase(logRoot, path.join(logRoot, safeComponent));
  fs.mkdirSync(dir, { recursive: true });
  const filePath = assertPathWithinBase(dir, path.join(dir, safeFilename));

  rotateIfNeeded(filePath);

  const lines = [];
  const lokiRecords = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const message = String(entry.message || '').trim();
    if (!message) continue;

    const timestampMs = resolveTimestampMs(entry.timestamp);
    const source = String(entry.source || safeComponent).trim() || safeComponent;
    const level = LEVEL_LABELS[String(entry.level || 'info').toLowerCase()] || 'INFO';
    // Only include populated extra fields as JSON suffix (avoid empty "{}").
    const rest = {};
    for (const [key, value] of Object.entries(entry)) {
      if (PREFIX_FIELDS.includes(key)) continue;
      if (value === undefined || value === null || value === '') continue;
      rest[key] = value;
    }
    const suffix = Object.keys(rest).length ? ' ' + JSON.stringify(rest) : '';
    lines.push(`${formatTimestamp(new Date(timestampMs))} [${level}] ${source}: ${message}${suffix}`);
    lokiRecords.push({
      component: safeComponent,
      filename: safeFilename,
      level: entry.level,
      message,
      source,
      timestampMs,
      extra: rest,
    });
  }

  if (lines.length) {
    fs.appendFileSync(filePath, lines.join('\n') + '\n', 'utf8');
    enqueueLokiRecords(lokiRecords);
  }
  return { written: lines.length, file: filePath };
}

/** Liest die letzten `lines` Zeilen inkl. rotierter Dateien. */
function readTail(component = 'frontend', filename = 'ui.log', lines = 200) {
  const safeComponent = validateSafeLogComponent(component);
  const safeFilename = validateSafeLogFilename(filename);
  const logRoot = resolveLogRoot();
  const dir = assertPathWithinBase(logRoot, path.join(logRoot, safeComponent));
  if (!fs.existsSync(dir)) return '';

  const rotated = fs
    .readdirSync(dir)
    .filter((n) => n.startsWith(safeFilename + '.') && !n.endsWith('.gz'))
    .sort()
    .map((n) => assertPathWithinBase(dir, path.join(dir, n)));
  const active = assertPathWithinBase(dir, path.join(dir, safeFilename));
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
  const safeRunId = validateSafeRunId(runId);
  const runsDir = path.join(agentBaseDir(), 'runs');
  const logDir = assertPathWithinBase(runsDir, path.join(runsDir, safeRunId, 'logs'));
  if (!fs.existsSync(logDir)) return '';

  const rotated = fs
    .readdirSync(logDir)
    .filter((n) => n.startsWith('executor.log.') && !n.endsWith('.gz'))
    .sort()
    .map((n) => assertPathWithinBase(logDir, path.join(logDir, n)));
  const active = assertPathWithinBase(logDir, path.join(logDir, 'executor.log'));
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
  buildLokiPushPayload,
  validateSafeLogComponent,
  validateSafeLogFilename,
  validateSafeRunId,
};
