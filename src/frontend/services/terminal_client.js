/**
 * terminal_client.js
 * Lokale Shell-Ausführung über die Electron-IPC-Brücke.
 *
 * Das Backend (Orchestrator) führt keine Befehle mehr aus. In der Desktop-App
 * läuft die Ausführung im Electron-Hauptprozess; im reinen Browser steht keine
 * lokale Terminal-Ausführung zur Verfügung.
 */

/**
 * Führt einen Befehl lokal aus.
 *
 * @param {{command: string, cwd?: string|null}} params
 * @returns {Promise<{ok: boolean, stdout?: string, stderr?: string, exit_code?: number, cwd?: string, error?: string}>}
 */
export async function executeLocalCommand({ command, cwd = null }) {
  const bridge = typeof window !== 'undefined' ? window.luprunnerTerminal : null;
  if (!bridge?.execute) {
    return {
      ok: false,
      error: 'Lokales Terminal ist nur in der Desktop-App verfügbar.',
    };
  }
  return bridge.execute({ command, cwd });
}

export default { executeLocalCommand };
