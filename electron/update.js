'use strict';

/**
 * Update-Mechanik für das Frontend (Desktop-App).
 *
 * Das Frontend ist lokal gebündelt. Beim Start wird am Backend die vorliegende
 * Version geprüft. Weicht sie ab, entscheidet der Benutzer über die Installation.
 * Lokale Einstellungen (userData/localStorage) bleiben dabei unverändert.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { dialog, net } = require('electron');

const { overrideRoot } = require('./frontend-source');

/**
 * @param {import('electron').App} app
 * @param {{apiBaseUrl: string, version: string}} cfg
 * @param {() => import('electron').BrowserWindow|null} getWindow
 */
async function checkAndPrompt(app, cfg, getWindow) {
  if (!cfg.apiBaseUrl) return;

  let remoteVersion;
  try {
    const res = await net.fetch(`${cfg.apiBaseUrl}/api/v1/system/frontend-version`);
    if (!res.ok) return;
    remoteVersion = (await res.json()).version;
  } catch (_) {
    return; // Backend nicht erreichbar -> kein Update-Hinweis
  }
  if (!remoteVersion || remoteVersion === cfg.version) return;
  // 'dev' ist der Fallback, wenn git nicht verfügbar ist (z. B. im Docker-Container).
  // Ein Versionsvergleich gegen 'dev' ist nicht aussagekräftig -> keinen Dialog zeigen.
  if (remoteVersion === 'dev' || cfg.version === 'dev') return;

  const { response } = await dialog.showMessageBox(getWindow(), {
    type: 'question',
    buttons: ['Installieren', 'Später'],
    defaultId: 0,
    cancelId: 1,
    title: 'Frontend-Aktualisierung',
    message: `Eine andere Frontend-Version ist verfügbar (${remoteVersion}).`,
    detail: `Installiert: ${cfg.version}\nVerfügbar:  ${remoteVersion}\n\nLokale Einstellungen bleiben unverändert.`,
  });
  if (response !== 0) return;

  try {
    await installBundle(app, cfg, remoteVersion);
    const { response } = await dialog.showMessageBox(getWindow(), {
      type: 'info',
      buttons: ['Jetzt neu starten', 'Später'],
      defaultId: 0,
      cancelId: 1,
      message: `Frontend ${remoteVersion} wurde installiert.`,
      detail: 'Die neue Version ist nach einem Neustart der App aktiv.',
    });
    if (response === 0) {
      app.relaunch();
      app.quit();
    }
  } catch (err) {
    dialog.showErrorBox('Installation fehlgeschlagen', String((err && err.message) || err));
  }
}

/** Lädt das Frontend-Bundle, prüft die Integrität und entpackt es nach userData. */
async function installBundle(app, cfg, version) {
  const res = await net.fetch(`${cfg.apiBaseUrl}/api/v1/system/frontend-bundle`);
  if (!res.ok) throw new Error(`Download fehlgeschlagen (HTTP ${res.status}).`);

  const buffer = Buffer.from(await res.arrayBuffer());
  const expected = res.headers.get('x-content-sha256');
  const actual = crypto.createHash('sha256').update(buffer).digest('hex');
  if (expected && expected !== actual) {
    throw new Error('Integritätsprüfung fehlgeschlagen (SHA-256).');
  }

  const root = overrideRoot(app);
  const targetDir = path.join(root, version);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  const tmpFile = path.join(root, `.download-${version}.tar.gz`);
  fs.writeFileSync(tmpFile, buffer);
  try {
    execFileSync('tar', ['-xzf', tmpFile, '-C', targetDir], { stdio: 'ignore' });
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }

  if (!fs.existsSync(path.join(targetDir, 'frontend', 'index.html'))) {
    throw new Error('Bundle enthält keine gültige Frontend-Struktur.');
  }
  fs.writeFileSync(path.join(root, 'current.json'), JSON.stringify({ version }, null, 2));
}

module.exports = { checkAndPrompt };
