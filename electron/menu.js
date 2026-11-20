'use strict';

/**
 * Anwendungsmenü (Hybrid) für die Desktop-App.
 *
 * Schlanke native Menübar mit Standard-Rollen (Bearbeiten/Fenster/Zoom) plus
 * fachliche Einträge. Die fachlichen Einträge senden ausschließlich ein
 * IPC-Event `menu:action` mit einer Befehls-ID an den Renderer; dieser routet
 * die IDs exakt so wie die Command Palette (eine Quelle der Wahrheit).
 */

const { Menu, dialog } = require('electron');

const APP_NAME = 'luprunner';
const ACTION_CHANNEL = 'menu:action';

/** Baut das Menü anhand der Zielumgebung und hängt es an die App. */
function installApplicationMenu({ app, getWindow, cfg }) {
  const send = (actionId) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send(ACTION_CHANNEL, actionId);
  };

  const showAbout = () => {
    const win = getWindow();
    const version = cfg?.version || 'dev';
    const buildDate = cfg?.versionDate || '';
    const details = [`Version ${version}`, buildDate ? `Stand ${buildDate}` : ''].filter(Boolean).join(' · ');
    const options = {
      type: 'info',
      title: `Über ${APP_NAME}`,
      message: APP_NAME,
      detail: details,
      buttons: ['Schließen'],
      noLink: true,
    };
    if (win && !win.isDestroyed()) dialog.showMessageBox(win, options);
    else dialog.showMessageBox(options);
  };

  const template = [];

  // macOS: App-Menü ganz links.
  if (process.platform === 'darwin') {
    template.push({
      label: APP_NAME,
      submenu: [
        { label: `Über ${APP_NAME}`, click: showAbout },
        { type: 'separator' },
        { label: 'Einstellungen…', accelerator: 'CmdOrCtrl+,', click: () => send('settings') },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit', label: `${APP_NAME} beenden` },
      ],
    });
  }

  template.push(
    {
      label: 'Datei',
      submenu: [
        // Workspace (Projekt)
        { label: 'Neuer Workspace…', accelerator: 'CmdOrCtrl+Shift+N', click: () => send('new-workspace') },
        { label: 'Workspace umbenennen…', click: () => send('rename-workspace') },
        { label: 'Workspace klonen…', click: () => send('clone-workspace') },
        { label: 'Workspace synchronisieren', click: () => send('sync-workspace') },
        { label: 'Workspace freigeben', click: () => send('release-workspace') },
        { label: 'Workspace löschen…', click: () => send('delete-workspace') },
        { label: 'Papierkorb öffnen', click: () => send('open-trash') },
        { type: 'separator' },
        // Neu (Skripte / Flows / Request-Sammlungen)
        { label: 'Neues Skript', accelerator: 'CmdOrCtrl+N', click: () => send('new-script') },
        { label: 'Neuer Flow', click: () => send('new-flow') },
        { label: 'Neue Request-Sammlung (Stapel)', click: () => send('new-request-collection') },
        { label: 'Neuer Ordner', click: () => send('new-folder') },
        { type: 'separator' },
        // Import
        { label: 'Skript importieren…', click: () => send('import-script') },
        { label: 'HAR importieren…', click: () => send('import-har') },
        { label: 'Externe Datei öffnen…', click: () => send('open-external-file') },
        { type: 'separator' },
        // Speichern
        { label: 'Speichern', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
        { label: 'Speichern unter…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('save-as') },
        { type: 'separator' },
        // Schließen / Beenden
        { label: 'Editor schließen', accelerator: 'CmdOrCtrl+W', click: () => send('close') },
        ...(process.platform === 'darwin'
          ? []
          : [{ type: 'separator' }, { label: `${APP_NAME} beenden`, accelerator: 'CmdOrCtrl+Q', click: () => app.quit() }]),
      ],
    },
    { role: 'editMenu', label: 'Bearbeiten' },
    {
      label: 'Ansicht',
      submenu: [
        { label: 'Befehlspalette…', accelerator: 'CmdOrCtrl+P', click: () => send('open-command-palette') },
        { label: 'Befehle…', accelerator: 'CmdOrCtrl+Shift+P', click: () => send('open-commands') },
        { type: 'separator' },
        { label: 'Explorer', click: () => send('view-explorer') },
        { label: 'Projektweite Suche', click: () => send('view-search') },
        { label: 'Backlog', click: () => send('view-backlog') },
        { label: 'SLAs & Testziele', click: () => send('view-goals') },
        { label: 'Lasttest-Cluster & Agenten', click: () => send('view-agents') },
        { label: 'Testdaten-Pools', click: () => send('view-datapools') },
        { label: 'Lasttest-Controller', click: () => send('view-controller') },
        { label: 'Ressourcen-Kalender', click: () => send('view-calendar') },
        { label: 'Flow Studio', click: () => send('view-flow') },
        { type: 'separator' },
        { label: 'Ausgabe-Panel', accelerator: 'CmdOrCtrl+J', click: () => send('open-output') },
        { type: 'separator' },
        { label: 'Theme wechseln', click: () => send('toggle-theme') },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Zoom zurücksetzen' },
        { role: 'zoomIn', label: 'Vergrößern' },
        { role: 'zoomOut', label: 'Verkleinern' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Vollbild' },
      ],
    },
    {
      label: 'Ausführen',
      submenu: [
        { label: 'Recorder öffnen', click: () => send('open-recorder') },
        { label: 'Recording-Assistent…', click: () => send('open-recording-wizard') },
        { label: 'HAR Studio…', click: () => send('open-har-studio') },
        { type: 'separator' },
        { label: 'Aktives Skript ausführen', accelerator: 'CmdOrCtrl+Return', click: () => send('run-active-script') },
        { label: 'Lauf stoppen', accelerator: 'CmdOrCtrl+.', click: () => send('stop-run') },
        { type: 'separator' },
        { label: 'Agent starten', click: () => send('agent-start') },
        { label: 'Agent stoppen', click: () => send('agent-stop') },
        { label: 'Cluster aktualisieren', click: () => send('refresh-cluster') },
      ],
    },
    {
      label: 'Stände & Team',
      submenu: [
        { label: 'Stände & Team-Stand', click: () => send('view-stands') },
        { label: 'Expertenansicht (Git)', click: () => send('view-git') },
      ],
    },
    { role: 'windowMenu', label: 'Fenster' },
    {
      label: 'Hilfe',
      role: 'help',
      submenu: [
        { label: 'Hilfe & Tastaturkürzel', click: () => send('open-help') },
        // Auf macOS liegt "Über" im App-Menü; auf anderen Plattformen hier.
        ...(process.platform === 'darwin'
          ? []
          : [{ type: 'separator' }, { label: `Über ${APP_NAME}`, click: showAbout }]),
      ],
    }
  );

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
  return menu;
}

module.exports = { installApplicationMenu };
