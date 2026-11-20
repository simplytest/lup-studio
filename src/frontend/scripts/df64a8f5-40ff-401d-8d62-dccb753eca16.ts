// Electron-Main-Prozess.
//
// Zuständigkeiten (architecture §2): UI-Host, native Desktop-Integration und der
// lokale Agent als Sidecar. Der Renderer nutzt KEIN natives gRPC – Kommunikation
// mit dem Backend läuft über REST (contracts/rest/openapi.yaml), mit dem lokalen
// Agenten über HTTP/WS auf localhost.
import { app, BrowserWindow, nativeImage } from 'electron';
import * as path from 'node:path';
import { registerAgentsIpc } from './backend/agents';
import { registerAuthIpc } from './backend/auth';
import { registerBacklogIpc } from './backend/backlog';
import { registerReservationsIpc } from './backend/reservations';
import { loadPersistedToken } from './backend/session';
import { registerSutsIpc } from './backend/suts';
import { registerTestdataIpc } from './backend/testdata';
import { registerUsersIpc } from './backend/users';
import {
  installLogging,
  logCause,
  logError,
  logLine,
  registerLogIpc,
  type LogLevel,
} from './logging';
import { registerWorkspaceIpc } from './workspace/ipc';
import { WorkspaceService } from './workspace/service';

/**
 * Im Dev-Betrieb liefert der Vite-Dev-Server die Oberfläche (URL gesetzt),
 * im Build wird der Vite-Build als Datei geladen. So bleibt die Integration
 * minimal – nur diese eine Weiche unterscheidet Dev und Build.
 */
const RENDERER_DEV_URL = process.env.LUPRUNNER_RENDERER_URL;

/** Branding liegt im Vite-Public-Verzeichnis und wird unverändert ausgeliefert. */
function brandingAsset(fileName: string): string {
  const relativePath = app.isPackaged
    ? path.join('..', 'renderer', 'brand', fileName)
    : path.join('..', '..', 'src', 'renderer', 'public', 'brand', fileName);
  return path.resolve(__dirname, relativePath);
}

/** Ordnet die Chromium-Konsolenstufe (0–3) den Log-Stufen zu. */
function consoleLevel(level: number): LogLevel {
  if (level >= 3) return 'error';
  return level === 2 ? 'warn' : 'info';
}

function createWindow(): void {
  const appIcon = brandingAsset('app-icon.png');
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'luprunner',
    icon: appIcon,
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Renderer-Ereignisse in die Logdatei spiegeln – so ist auch ein Fehler
  // sichtbar, der die Oberfläche leert und ohne DevTools unsichtbar bliebe.
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    logLine(consoleLevel(level), `renderer: ${message}${sourceId ? ` (${sourceId}:${line})` : ''}`);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    logError(`Renderer-Prozess beendet: ${details.reason} (exitCode ${details.exitCode})`);
  });
  win.webContents.on('preload-error', (_event, preloadPath, error) => {
    logCause('error', `Preload-Fehler (${preloadPath})`, error);
  });
  win.webContents.on('did-fail-load', (_event, code, description, url) => {
    logError(`Laden fehlgeschlagen: ${description} (${code}) – ${url}`);
  });

  if (RENDERER_DEV_URL) {
    void win.loadURL(RENDERER_DEV_URL);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  }
}

// Brücke für den Renderer: REST-Aufrufe laufen im Main-Prozess (kein CORS, kein Node im Renderer).
registerAgentsIpc();

// Auth & Session (§11): Token bleibt im Main-Prozess, Login/Bootstrap über IPC.
registerAuthIpc();

// Nutzer & Rollen (§11: RBAC-Verwaltung).
registerUsersIpc();

// SUTs (System Under Test) & Releases.
registerSutsIpc();

// Reservierungen & Kalender.
registerReservationsIpc();

// Backlog (Testkriterien & SLA-Verknüpfung).
registerBacklogIpc();

// Testdaten (Schemata, Verteilregeln & Master-Pools).
registerTestdataIpc();

// Logging (§Betrieb): Renderer-Meldungen und Main-Fehler in eine Logdatei.
registerLogIpc();

// Workspace ist Frontend-owned (§2): Dateizugriffe laufen im Main-Prozess.
registerWorkspaceIpc(new WorkspaceService());

void app.whenReady().then(() => {
  // Logdatei früh installieren, damit auch Startfehler festgehalten werden.
  installLogging();

  // Zuvor verschlüsselt gespeicherte Session laden (best-effort), erst danach
  // das Fenster öffnen – der Renderer prüft die Session direkt beim Start.
  loadPersistedToken();
  if (process.platform === 'darwin') {
    app.dock?.setIcon(nativeImage.createFromPath(brandingAsset('app-icon.png')));
  }
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
