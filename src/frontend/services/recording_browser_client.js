import { apiFetch } from './api_client.js';
import { ensureLocalAgent, getLocalAgentControlToken } from './agent_client.js';

// Mitgeliefertes Chromium des Host-Agenten: wird für Aufzeichnungen bevorzugt,
// damit die Aufnahme nicht von zufällig installierten System-Browsern abhängt.
export const BUNDLED_RECORDING_BROWSER_ID = 'luprunner-chromium';

export async function fetchRecordingBrowsers() {
  const agent = await ensureLocalAgent();
  if (!agent.ok && !agent.needsManualStart) {
    throw new Error(agent.error || 'Lokaler Browser-Agent konnte nicht gestartet werden.');
  }

  const hostAgentToken = getLocalAgentControlToken();
  const response = await apiFetch('/api/v1/recording/browsers', {
    headers: hostAgentToken
      ? { 'X-Lup-Agent-Control-Token': hostAgentToken }
      : {},
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      error.detail || 'Browser-Erkennung fehlgeschlagen. Starte luprunner in der Desktop-App erneut.'
    );
  }
  return {
    browsers: await response.json(),
    hostAgentToken,
  };
}
