'use strict';

/**
 * Preload: reicht die Runtime-Konfiguration an den Renderer weiter.
 *
 * Der Renderer liest sie in src/frontend/config.js als window.__LUPRUNNER_CONFIG__.
 * Die API-Basis-URL bleibt absichtlich leer: die SPA ruft relative "/api/..."-Pfade
 * auf, die der app://-Handler an das Backend durchreicht.
 */

const { contextBridge, ipcRenderer } = require('electron');

let injected = {};
const arg = process.argv.find((value) => value.startsWith('--lup-config='));
if (arg) {
  try {
    injected = JSON.parse(arg.slice('--lup-config='.length));
  } catch (_) {
    injected = {};
  }
}

contextBridge.exposeInMainWorld('__LUPRUNNER_CONFIG__', injected);

// On-Demand-Steuerung des lokalen Agenten (nur in der Desktop-App verfügbar).
contextBridge.exposeInMainWorld('luprunnerAgent', {
  ensureStarted: () => ipcRenderer.invoke('agent:ensure-started'),
  stop: () => ipcRenderer.invoke('agent:stop'),
});

// Anwendungsmenü: der Main-Prozess sendet Befehls-IDs, die der Renderer
// auf dieselben Handler wie die Command Palette routet.
contextBridge.exposeInMainWorld('luprunnerMenu', {
  onAction: (callback) => {
    const listener = (_event, actionId) => callback(actionId);
    ipcRenderer.on('menu:action', listener);
    return () => ipcRenderer.removeListener('menu:action', listener);
  },
});

// Dateioperationen nutzen native Dialoge; absolute Pfade verlassen den Main-Prozess nie.
contextBridge.exposeInMainWorld('luprunnerFiles', {
  openExternal: () => ipcRenderer.invoke('file:open-external'),
  saveExternal: (payload) => ipcRenderer.invoke('file:save-external', payload),
  saveAs: (payload) => ipcRenderer.invoke('file:save-as', payload),
  releaseExternal: (sourceId) => ipcRenderer.invoke('file:release-external', sourceId),
});

// Lokale Terminal-Ausführung (ersetzt den Backend-Endpunkt).
contextBridge.exposeInMainWorld('luprunnerTerminal', {
  execute: (payload) => ipcRenderer.invoke('terminal:execute', payload),
});

// Persistente Logs (Frontend/UI + Executor-Runs) in der Desktop-App.
contextBridge.exposeInMainWorld('luprunnerLog', {
  append: (payload) => ipcRenderer.invoke('log:append', payload),
  read: (payload) => ipcRenderer.invoke('log:read', payload),
  list: () => ipcRenderer.invoke('log:list'),
  listRuns: () => ipcRenderer.invoke('log:runs'),
  readRun: (payload) => ipcRenderer.invoke('log:read-run', payload),
});
