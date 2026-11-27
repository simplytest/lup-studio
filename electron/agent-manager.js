'use strict';

/**
 * Verwaltet den lokalen luprunner-Agenten (On-Demand, kein Dienst).
 *
 * Der Agent wird nur bei Bedarf gestartet (erster lokaler 1-VU-Validierungslauf)
 * und vom Electron-Hauptprozess als Kindprozess geführt. Beim Beenden der App
 * wird er automatisch wieder gestoppt.
 *
 * Läuft der Agent bereits (z. B. manuell gestartet), wird kein zweiter Prozess
 * erzeugt – es wird nur dessen Erreichbarkeit geprüft.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { randomBytes } = require('crypto');

const HEALTH_TIMEOUT_MS = 1500;
const START_TIMEOUT_MS = 30000;
const POLL_INTERVAL_MS = 500;

/** @type {import('child_process').ChildProcess|null} */
let child = null;
/** @type {Promise<object>|null} */
let starting = null;
let controlToken = null;

function repoRoot() {
  return path.resolve(__dirname, '..');
}

/** Bevorzugt den Projekt-venv-Interpreter, sonst "python3". */
function resolvePythonBin() {
  const venv = path.join(repoRoot(), '.venv', 'bin', 'python3');
  return fs.existsSync(venv) ? venv : 'python3';
}

/** Standard-Ablageverzeichnis des lokalen Agenten. */
function defaultBaseDir() {
  return path.join(os.homedir(), '.luprunner', 'agent');
}

/** Prüft per Health-Endpoint, ob der Agent bereits erreichbar ist. */
async function checkHealth(port) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    return res.ok;
  } catch (_) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Stellt sicher, dass der lokale Agent läuft.
 *
 * @param {{port?: number, baseDir?: string}} [options]
 * @returns {Promise<{started: boolean, alreadyRunning: boolean, port: number}>}
 */
async function ensureStarted(options = {}) {
  const port = options.port || 9115;
  const baseDir = options.baseDir || defaultBaseDir();

  // Läuft bereits etwas auf dem Port? Nichts weiter tun.
  if (await checkHealth(port)) {
    if (!controlToken) {
      throw new Error(
        'Der lokale Agent läuft bereits ohne Sitzungstoken. Beende den manuell gestarteten Agenten und starte luprunner erneut.'
      );
    }
    return { started: false, alreadyRunning: true, port, controlToken };
  }

  // Parallele Startaufrufe zusammenfassen.
  if (starting) return starting;

  starting = (async () => {
    const pythonBin = resolvePythonBin();
    const root = repoRoot();
    controlToken = randomBytes(32).toString('hex');
    // Projekt-lokale Engines (bin/k6, bin/jmeter) zuerst in den PATH legen,
    // damit der Agent sie per shutil.which() findet.
    const binDir = path.join(root, 'bin');

    child = spawn(pythonBin, ['-m', 'src.agent.main'], {
      cwd: root,
      env: {
        ...process.env,
        PYTHONPATH: root,
        PATH: `${binDir}${path.delimiter}${process.env.PATH || ''}`,
        LUP_AGENT_PORT: String(port),
        LUP_AGENT_BASE_DIR: baseDir,
        LUP_AGENT_CONTROL_TOKEN: controlToken,
        LUP_LOG_DIR: path.join(os.homedir(), '.luprunner', 'logs'),
        LUP_CONTROLLER_URL: process.env.LUP_CONTROLLER_URL || 'http://127.0.0.1:9100',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    child.stdout.on('data', (d) => process.stdout.write(`[agent] ${d}`));
    child.stderr.on('data', (d) => process.stderr.write(`[agent] ${d}`));
    const startedChild = child;
    startedChild.on('exit', (code) => {
      if (child === startedChild) {
        console.log(`[agent] Prozess beendet (Exit ${code}).`);
        child = null;
        controlToken = null;
      }
    });

    // Auf Bereitschaft warten.
    const deadline = Date.now() + START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (await checkHealth(port)) {
        return { started: true, alreadyRunning: false, port, controlToken };
      }
      if (!child) break; // Prozess ist vorzeitig beendet worden
      await sleep(POLL_INTERVAL_MS);
    }
    throw new Error(`Lokaler Agent nicht rechtzeitig bereit (Port ${port}).`);
  })();

  try {
    return await starting;
  } finally {
    starting = null;
  }
}

/** Stoppt den von uns gestarteten Agenten (falls vorhanden). */
function stop() {
  if (!child) return { stopped: false };
  try {
    child.kill('SIGTERM');
  } catch (_) {
    /* bereits beendet */
  }
  child = null;
  controlToken = null;
  return { stopped: true };
}

module.exports = { ensureStarted, stop };
