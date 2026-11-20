'use strict';

/**
 * Führt lokale Shell-Befehle im Electron-Hauptprozess aus.
 *
 * Ersetzt den früheren Backend-Endpunkt /api/v1/terminal/execute: Das Backend
 * ist ein reiner Orchestrator und darf keinen Shell-Zugriff auf dem Host haben.
 * Die Ausführung erfolgt daher lokal in der Desktop-App.
 */

const os = require('os');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const TIMEOUT_MS = 25000;
const MAX_BUFFER = 10 * 1024 * 1024;

/** Ermittelt ein gültiges Arbeitsverzeichnis (Fallback: Home). */
function resolveCwd(requestedCwd) {
  try {
    if (requestedCwd && fs.existsSync(requestedCwd) && fs.statSync(requestedCwd).isDirectory()) {
      return requestedCwd;
    }
  } catch (_) {
    /* ungültiger Pfad -> Fallback */
  }
  return os.homedir();
}

/** Expandiert ein führendes "~" zu einem absoluten Pfad. */
function expandHome(dest) {
  if (dest === '~') return os.homedir();
  if (dest.startsWith('~/')) return path.join(os.homedir(), dest.slice(2));
  return dest;
}

/**
 * Führt einen Befehl aus.
 *
 * @param {string} command
 * @param {string|null} cwd
 * @returns {Promise<{stdout: string, stderr: string, exit_code: number, cwd: string}>}
 */
function execute(command, cwd) {
  return new Promise((resolve) => {
    const targetCwd = resolveCwd(cwd);
    const cmd = (command || '').trim();

    if (!cmd) {
      return resolve({ stdout: '', stderr: '', exit_code: 0, cwd: targetCwd });
    }

    // Spezialfall: 'cd' (Verzeichniswechsel ohne Shell-Zustand).
    if (cmd === 'cd' || cmd.startsWith('cd ')) {
      const dest = cmd.length > 2 ? cmd.slice(2).trim() : os.homedir();
      try {
        const resolved = path.resolve(targetCwd, expandHome(dest));
        if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
          return resolve({ stdout: '', stderr: '', exit_code: 0, cwd: resolved });
        }
        return resolve({
          stdout: '',
          stderr: `cd: Verzeichnis nicht gefunden: ${dest}`,
          exit_code: 1,
          cwd: targetCwd,
        });
      } catch (e) {
        return resolve({ stdout: '', stderr: `cd: Fehler: ${e.message}`, exit_code: 1, cwd: targetCwd });
      }
    }

    const shellBin = fs.existsSync('/bin/zsh') ? '/bin/zsh' : '/bin/bash';
    exec(
      cmd,
      {
        cwd: targetCwd,
        timeout: TIMEOUT_MS,
        shell: shellBin,
        maxBuffer: MAX_BUFFER,
        env: {
          ...process.env,
          TERM: 'xterm-256color',
          PATH: `${process.env.PATH || ''}:/usr/local/bin:/opt/homebrew/bin`,
        },
      },
      (error, stdout, stderr) => {
        if (error && error.killed) {
          return resolve({
            stdout: stdout || '',
            stderr: `${stderr || ''}Befehl hat das Zeitlimit überschritten (Timeout > 25s).`,
            exit_code: 124,
            cwd: targetCwd,
          });
        }
        const exitCode = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
        return resolve({ stdout: stdout || '', stderr: stderr || '', exit_code: exitCode, cwd: targetCwd });
      }
    );
  });
}

module.exports = { execute };
