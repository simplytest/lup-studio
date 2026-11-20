/**
 * Zentrale Laufzeit-Konfiguration des Frontends.
 *
 * Im Browser (Entwicklung) greifen die Defaults unten.
 * In der Desktop-App (Electron) injiziert der Main-Prozess vor dem Laden des
 * Renderers `window.__LUPRUNNER_CONFIG__` – so bleibt dieselbe SPA ohne Build
 * in beiden Umgebungen nutzbar.
 */
const injected = (typeof window !== 'undefined' && window.__LUPRUNNER_CONFIG__) || {};

export const APP_CONFIG = {
  // Aktives Profil (dev | prod) – rein informativ für die Oberfläche.
  env: injected.env || 'dev',

  // Basis-URL des Backends.
  // Leer = gleiche Origin: die bestehenden relativen '/api/v1/...'-Pfade bleiben gültig.
  apiBaseUrl: injected.apiBaseUrl || '',

  // Basis-URL des lokalen Agenten (für 1-VU-Validierungsläufe).
  // Der Agent läuft on-demand auf dem lokalen Rechner (Standard-Port 9115).
  agentUrl: injected.agentUrl || 'http://localhost:9115',

  // Laufende Frontend-Version. In der Desktop-App injiziert (Git-Hash/Bundle),
  // im Web-Fall leer und wird von der Statusleiste per Backend nachgeladen.
  version: injected.version || '',

  // Build-/Commit-Datum der laufenden Version (optional, z. B. "2026-11-18").
  buildDate: injected.buildDate || '',

  // Optionale Feature-Schalter, die der Main-Prozess setzen kann.
  features: injected.features || {},
};

export default APP_CONFIG;
