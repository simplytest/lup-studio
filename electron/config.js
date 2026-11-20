'use strict';

/**
 * Konfigurationsauflösung für den Electron-Hauptprozess.
 *
 * Liest config/luprunner.json (Profil dev/prod) und die lokale Override-Datei,
 * genau wie das Backend (src/backend/config.py). Benötigt wird hier die
 * Backend-Basis-URL (frontend.api_base_url) sowie die Frontend-Verzeichnisse.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const CONFIG_FILE = path.join(REPO_ROOT, 'config', 'luprunner.json');
const LOCAL_OVERRIDE = path.join(REPO_ROOT, 'config', 'luprunner.local.json');

const PLACEHOLDER = /\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g;

/** Minimaler .env-Loader (bereits gesetzte ENV gewinnen), wie im Backend. */
function loadDotenv() {
  const file = path.join(REPO_ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const idx = line.indexOf('=');
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function interpolate(value) {
  if (typeof value !== 'string') return value;
  return value.replace(PLACEHOLDER, (_, name, def) => {
    if (process.env[name] !== undefined) return process.env[name];
    if (def !== undefined) return def;
    return '';
  });
}

function deepMerge(base, override) {
  const result = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value && typeof value === 'object' && !Array.isArray(value) && typeof result[key] === 'object') {
      result[key] = deepMerge(result[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

/** Kurze Git-Version des Repos (Fallback: Env bzw. "dev"). */
function repoVersion() {
  if (process.env.LUP_FRONTEND_VERSION) return process.env.LUP_FRONTEND_VERSION;
  try {
    const out = execSync('git rev-parse --short HEAD', { cwd: REPO_ROOT, timeout: 5000 });
    const sha = out.toString().trim();
    if (sha) return sha;
  } catch (_) {
    /* kein Git-Repo -> Default */
  }
  return 'dev';
}

/** Datum des letzten Commits (kurz, YYYY-MM-DD). Fallback: leer. */
function repoVersionDate() {
  try {
    const out = execSync('git log -1 --format=%cs', { cwd: REPO_ROOT, timeout: 5000 });
    const date = out.toString().trim();
    if (date) return date;
  } catch (_) {
    /* kein Git-Repo -> kein Datum */
  }
  return '';
}

function loadConfig() {
  loadDotenv();

  let raw = {};
  if (fs.existsSync(CONFIG_FILE)) {
    raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  }
  const profileName = process.env.LUP_ENV || raw.active_profile || 'dev';
  let profile = (raw.profiles && raw.profiles[profileName]) || {};
  if (fs.existsSync(LOCAL_OVERRIDE)) {
    profile = deepMerge(profile, JSON.parse(fs.readFileSync(LOCAL_OVERRIDE, 'utf8')));
  }

  const frontend = profile.frontend || {};
  const apiBaseUrl = String(interpolate(frontend.api_base_url || '')).replace(/\/+$/, '');

  return {
    profile: profileName,
    repoRoot: REPO_ROOT,
    apiBaseUrl,
    frontendDir: path.join(REPO_ROOT, 'src', 'frontend'),
    sharedDir: path.join(REPO_ROOT, 'src', 'shared'),
    version: repoVersion(),
    versionDate: repoVersionDate(),
  };
}

module.exports = { loadConfig, repoVersion, repoVersionDate };
