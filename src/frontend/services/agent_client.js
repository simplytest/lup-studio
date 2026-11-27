/**
 * agent_client.js – API-Client für den lokalen Agenten.
 *
 * Der lokale Agent führt 1-VU-Validierungsläufe direkt auf dem Rechner aus
 * (ohne Umweg über das Backend). Schnittstelle: deploy → start → stream → stop.
 */
import { APP_CONFIG } from '../config.js';

const AGENT_BASE = APP_CONFIG.agentUrl;
let localAgentControlToken = null;

export function getLocalAgentControlToken() {
  return localAgentControlToken;
}

/**
 * Prüft, ob der lokale Agent erreichbar ist.
 */
export async function agentHealth() {
  try {
    const res = await fetch(`${AGENT_BASE}/health`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * Stellt sicher, dass der lokale Agent läuft (On-Demand).
 *
 * Ist der Agent bereits erreichbar, wird nichts gestartet. Andernfalls wird er
 * in der Desktop-App (Electron) über die IPC-Brücke gestartet. Im reinen
 * Browser (ohne Brücke) muss der Agent manuell gestartet werden.
 *
 * @returns {Promise<{ok: boolean, started?: boolean, error?: string, needsManualStart?: boolean}>}
 */
export async function ensureLocalAgent() {
  const bridge = typeof window !== 'undefined' ? window.luprunnerAgent : null;
  if (bridge?.ensureStarted) {
    const res = await bridge.ensureStarted();
    if (res?.ok) {
      localAgentControlToken = res.controlToken || null;
      return { ok: true, started: !!res.started, controlToken: localAgentControlToken };
    }
    return { ok: false, error: res?.error || 'Lokaler Agent konnte nicht gestartet werden.' };
  }

  const health = await agentHealth();
  if (health.ok) return { ok: true, started: false, controlToken: null };
  return { ok: false, error: health.error, needsManualStart: true };
}

/**
 * Stellt das Skript auf dem Agenten bereit (isoliertes Run-Verzeichnis).
 */
export async function deployRun(runId, { scriptName, scriptContent, engine = 'k6', dataFiles = {} }) {
  const res = await fetch(`${AGENT_BASE}/api/v1/agent/runs/${runId}/deploy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      engine,
      script_name: scriptName,
      script_content: scriptContent,
      data_files: dataFiles,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Deploy fehlgeschlagen (${res.status})`);
  }
  return res.json();
}

/**
 * Startet die Ausführung auf dem Agenten.
 */
export async function startRun(runId, { engine = 'k6', scriptName, vus = 1, iterations = 1, duration = '30s', rampup = 5, envVars = {} }) {
  const body = {
    engine,
    script_name: scriptName,
    vus,
    rampup,
    env_vars: envVars,
  };
  if (iterations) {
    body.iterations = iterations;
  } else {
    body.duration = duration;
  }
  const res = await fetch(`${AGENT_BASE}/api/v1/agent/runs/${runId}/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Start fehlgeschlagen (${res.status})`);
  }
  return res.json();
}

/**
 * Stoppt einen laufenden Run.
 */
export async function stopRun(runId) {
  try {
    const res = await fetch(`${AGENT_BASE}/api/v1/agent/runs/${runId}/stop`, { method: 'POST' });
    return res.ok ? await res.json() : { status: 'error' };
  } catch (e) {
    return { status: 'error', message: e.message };
  }
}

/**
 * Öffnet einen SSE-Stream zum Agenten und ruft für jedes Event den Callback auf.
 * Gibt eine Funktion zurück, die den Stream abbricht.
 */
export function streamRun(runId, onEvent, onError, onDone) {
  const url = `${AGENT_BASE}/api/v1/agent/runs/${runId}/stream`;
  const es = new EventSource(url);

  es.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      onEvent(data);
      if (data.type === 'done' || data.type === 'error') {
        es.close();
        onDone?.(data);
      }
    } catch (e) {
      console.warn('SSE Parse Error:', e, event.data);
    }
  };

  es.onerror = (e) => {
    // EventSource schließt sich bei Netzwerkfehlern automatisch
    onError?.(e);
    es.close();
  };

  return () => es.close();
}

/**
 * Führt einen einzelnen HTTP-Request direkt auf dem lokalen Agenten aus.
 *
 * Liefert dasselbe Antwortformat wie der frühere Backend-Endpunkt:
 * `{status_code, status_text, headers, body, duration_ms, url, error}`.
 */
export async function executeHttpRequest({ method = 'GET', url, headers = {}, body = null, timeoutMs = 15000 }) {
  const res = await fetch(`${AGENT_BASE}/api/v1/agent/http-request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, url, headers, body, timeout_ms: timeoutMs }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Request fehlgeschlagen (${res.status})`);
  }
  return res.json();
}

/**
 * Convenience: Führt einen kompletten lokalen 1-VU-Lauf durch.
 * Gibt ein Objekt mit `stop()` zurück.
 */
export function runLocalScript({ scriptName, scriptContent, engine = 'k6', vus = 1, iterations = 1, onEvent, onError, onDone }) {
  const runId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let streamCloser = null;
  let stopped = false;

  (async () => {
    try {
      await deployRun(runId, { scriptName, scriptContent, engine });
      await startRun(runId, { engine, scriptName, vus, iterations });
      streamCloser = streamRun(runId, onEvent, onError, onDone);
    } catch (e) {
      onError?.(e);
      onDone?.({ type: 'error', message: e.message });
    }
  })();

  return {
    runId,
    stop: async () => {
      stopped = true;
      streamCloser?.();
      await stopRun(runId);
    },
  };
}

export default { agentHealth, ensureLocalAgent, deployRun, startRun, stopRun, streamRun, runLocalScript, executeHttpRequest };
