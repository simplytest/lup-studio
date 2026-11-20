'use strict';

/**
 * luprunner Desktop-Hülle (Electron).
 *
 * Lädt die bestehende SPA unverändert von der Platte (siehe app-protocol.js),
 * damit die Ansicht exakt der Web-App entspricht. Das Backend bleibt der
 * Team-Server; lokale Aktionen folgen später über IPC.
 *
 * Start: npm run dev:desktop   (Web-Variante unverändert: npm run dev)
 */

const path = require('path');
const fs = require('fs/promises');
const { randomUUID } = require('crypto');
const { app, BrowserWindow, shell, ipcMain, dialog } = require('electron');

const { loadConfig } = require('./config');
const { SCHEME, registerScheme, registerHandler } = require('./app-protocol');
const { resolveSource } = require('./frontend-source');
const { checkAndPrompt } = require('./update');
const { installApplicationMenu } = require('./menu');
const agentManager = require('./agent-manager');
const terminalManager = require('./terminal-manager');
const logManager = require('./log-manager');

const AGENT_PORT = 9115;

const cfg = loadConfig();
let source = { frontendDir: cfg.frontendDir, sharedDir: cfg.sharedDir, version: cfg.version };
let mainWindow = null;
let quitLogged = false;
const externalFiles = new Map();
// Referenz für die Laufzeit-Angabe in der Abschlusszeile.
const startedAt = Date.now();

// Muss vor app.whenReady() geschehen.
registerScheme();

function createWindow() {
  // Für den Renderer: API-Basis leer lassen -> relative /api-Aufrufe laufen über app://.
  const rendererConfig = {
    env: cfg.profile,
    apiBaseUrl: '',
    features: {},
    version: source.version,
    buildDate: cfg.versionDate,
  };

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: '#1e1e1e',
    title: 'luprunner Studio',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      zoomFactor: 1.0,
      additionalArguments: [`--lup-config=${JSON.stringify(rendererConfig)}`],
    },
  });

  mainWindow.loadURL(`${SCHEME}://luprunner/index.html`);

  // Externe Links im Systembrowser öffnen, nicht in der App.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  return mainWindow;
}

/**
 * Spiegelt Renderer-Meldungen (Konsole, Ladefehler, Prozessende) auf stderr,
 * damit die SPA-Ausgabe im Terminal sichtbar ist. Aktiv via LUP_RENDERER_CONSOLE=1.
 */
function registerRendererConsoleRelay(win) {
  const relay = (msg) => process.stderr.write(`${msg}\n`);
  win.webContents.on('console-message', (_evt, level, message, line, sourceId) => {
    relay(`[renderer] ${message} (${sourceId}:${line})`);
  });
  win.webContents.on('did-fail-load', (_evt, errorCode, errorDescription, validatedURL) => {
    relay(`[renderer] Laden fehlgeschlagen: ${errorDescription} (${errorCode}) ${validatedURL}`);
  });
  win.webContents.on('did-finish-load', () => {
    relay('[renderer] SPA geladen.');
  });
  win.webContents.on('render-process-gone', (_evt, details) => {
    relay(`[renderer] Prozess beendet: ${details.reason} (Exit ${details.exitCode})`);
  });
}

/**
 * IPC-Schnittstelle für den lokalen Agenten (On-Demand-Start/Stop).
 * Der Renderer ruft diese Kanäle über window.luprunnerAgent auf.
 */
function registerAgentIpc() {
  ipcMain.handle('agent:ensure-started', async () => {
    try {
      const result = await agentManager.ensureStarted({ port: AGENT_PORT });
      return { ok: true, ...result };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('agent:stop', () => agentManager.stop());
}

/**
 * IPC-Schnittstelle für die lokale Terminal-Ausführung.
 * Ersetzt den früheren Backend-Endpunkt /api/v1/terminal/execute.
 */
function registerTerminalIpc() {
  ipcMain.handle('terminal:execute', async (_evt, payload) => {
    const { command, cwd } = payload || {};
    try {
      const result = await terminalManager.execute(command, cwd);
      return { ok: true, ...result };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
}

/**
 * IPC-Schnittstelle für persistente Logs (Frontend/UI + Executor-Runs).
 * Der Renderer ruft diese Kanäle über window.luprunnerLog auf.
 */
function registerLogIpc() {
  ipcMain.handle('log:append', (_evt, payload) => {
    const { component, filename, entries } = payload || {};
    try {
      return { ok: true, ...logManager.append(component || 'frontend', filename || 'ui.log', entries) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('log:read', (_evt, payload) => {
    const { component, filename, lines } = payload || {};
    try {
      return { ok: true, content: logManager.readTail(component || 'frontend', filename || 'ui.log', lines || 200) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('log:list', () => {
    try {
      return { ok: true, ...logManager.list() };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('log:runs', () => {
    try {
      return { ok: true, ...logManager.listRuns() };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('log:read-run', (_evt, payload) => {
    const { runId, lines } = payload || {};
    try {
      return { ok: true, content: logManager.readRun(runId, lines || 200) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
}

/**
 * Datei-IPC: Pfade bleiben ausschließlich im Main-Prozess.
 * Renderer-Tabs erhalten nur eine zufällige Referenz zum erneuten Speichern.
 */
function registerExternalFileIpc() {
  const showDialog = (options) => {
    const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    return win ? dialog[options.type](win, options.config) : dialog[options.type](options.config);
  };

  ipcMain.handle('file:open-external', async () => {
    try {
      const result = await showDialog({
        type: 'showOpenDialog',
        config: {
          properties: ['openFile']
        }
      });
      if (result.canceled || !result.filePaths?.[0]) return { canceled: true };

      const filePath = result.filePaths[0];
      const content = await fs.readFile(filePath, 'utf8');
      const sourceId = randomUUID();
      externalFiles.set(sourceId, filePath);
      return { ok: true, name: path.basename(filePath), content, sourceId };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('file:save-external', async (_event, payload = {}) => {
    const filePath = externalFiles.get(payload.sourceId);
    if (!filePath) return { ok: false, error: 'Die externe Datei-Referenz ist nicht mehr verfügbar.' };
    if (typeof payload.content !== 'string') return { ok: false, error: 'Ungültiger Dateiinhalt.' };
    try {
      await fs.writeFile(filePath, payload.content, 'utf8');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('file:save-as', async (_event, payload = {}) => {
    if (typeof payload.content !== 'string') return { ok: false, error: 'Ungültiger Dateiinhalt.' };
    try {
      const result = await showDialog({
        type: 'showSaveDialog',
        config: {
          defaultPath: path.basename(String(payload.name || 'export.txt')),
          buttonLabel: 'Speichern'
        }
      });
      if (result.canceled || !result.filePath) return { canceled: true };

      await fs.writeFile(result.filePath, payload.content, 'utf8');
      const sourceId = randomUUID();
      externalFiles.set(sourceId, result.filePath);
      return { ok: true, sourceId, name: path.basename(result.filePath) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('file:release-external', (_event, sourceId) => {
    if (typeof sourceId === 'string') externalFiles.delete(sourceId);
    return { ok: true };
  });
}

/**
 * Schreibt eine Lebenszyklus-Zeile (App-Start/-Stop) nach <log_root>/frontend/ui.log,
 * damit Desktop-Sitzungen in derselben Datei wie die UI-Logs erscheinen.
 */
function logLifecycle(message) {
  try {
    logManager.append('frontend', 'ui.log', [{ level: 'info', message, source: 'Desktop' }]);
  } catch (_) {
    /* Logging darf den App-Start/-Stop niemals blockieren. */
  }
}

app.whenReady().then(() => {
  app.setName('luprunner');
  source = resolveSource(app, cfg);
  registerHandler(() => source, () => cfg.apiBaseUrl);
  registerAgentIpc();
  registerTerminalIpc();
  registerLogIpc();
  registerExternalFileIpc();

  createWindow();
  installApplicationMenu({ app, getWindow: () => mainWindow, cfg });
  logLifecycle(`App gestartet (v${app.getVersion()}, Profil ${cfg.profile}, PID ${process.pid}, Electron ${process.versions.electron}).`);

  // DevTools nur auf Wunsch öffnen (LUP_OPEN_DEVTOOLS=1). Standardmäßig bleibt das
  // Terminal sauber; DevTools lassen sich jederzeit per Cmd+Alt+I öffnen.
  if (process.env.LUP_OPEN_DEVTOOLS === '1') {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // Renderer-Konsole & Ladefehler in den Hauptprozess spiegeln (via LUP_RENDERER_CONSOLE=1),
  // damit Fehler der SPA auch im Terminal sichtbar sind.
  if (process.env.LUP_RENDERER_CONSOLE === '1') {
    registerRendererConsoleRelay(mainWindow);
  }

  // Update-Check nach dem Start (blockiert das Laden nicht).
  checkAndPrompt(app, { ...cfg, version: source.version }, () => mainWindow);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Beim Beenden der App den von uns gestarteten Agenten aufräumen.
app.on('before-quit', () => {
  if (!quitLogged) {
    quitLogged = true;
    const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000));
    logLifecycle(`App beendet (Laufzeit ${minutes} min).`);
  }
  agentManager.stop();
});
