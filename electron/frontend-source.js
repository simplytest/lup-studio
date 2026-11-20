'use strict';

/**
 * Ermittelt die zu ladende Frontend-Quelle.
 *
 * Standard ist das mit der App gebündelte Frontend (src/frontend). Eine vom
 * Benutzer bestätigte Aktualisierung wird über das Backend geladen und unter
 * userData abgelegt; sie hat dann Vorrang, bis die gebündelte Version aufholt.
 */

const fs = require('fs');
const path = require('path');

const OVERRIDE_DIRNAME = 'luprunner-frontend';

/** Verzeichnis für installierte Frontend-Versionen (userData). */
function overrideRoot(app) {
  return path.join(app.getPath('userData'), OVERRIDE_DIRNAME);
}

/**
 * @param {import('electron').App} app
 * @param {{frontendDir: string, sharedDir: string, version: string}} base Gebündeltes Frontend
 * @returns {{frontendDir: string, sharedDir: string, version: string, bundled: boolean}}
 */
function resolveSource(app, base) {
  const root = overrideRoot(app);
  const pointer = path.join(root, 'current.json');
  try {
    const current = JSON.parse(fs.readFileSync(pointer, 'utf8'));
    // Entspricht die installierte Version dem Bundle, greift wieder das Bundle.
    if (current.version && current.version !== base.version) {
      const dir = path.join(root, current.version);
      const frontendDir = path.join(dir, 'frontend');
      const sharedDir = path.join(dir, 'shared');
      if (fs.existsSync(path.join(frontendDir, 'index.html'))) {
        return { frontendDir, sharedDir, version: current.version, bundled: false };
      }
    }
  } catch (_) {
    /* keine installierte Version vorhanden */
  }
  return { frontendDir: base.frontendDir, sharedDir: base.sharedDir, version: base.version, bundled: true };
}

module.exports = { overrideRoot, resolveSource };
