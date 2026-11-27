/**
 * llm_client.js
 * Provider-agnostischer LLM-Client für die Autokorrelation in Luprunner.
 *
 * Alle Anfragen laufen über das Backend (`/api/v1/llm/...`), das den in den
 * Einstellungen gewählten Provider nutzt (Ollama, Google Gemini, OpenAI,
 * Anthropic). Ist kein Provider erreichbar, schlägt kein Vorgang hart fehl –
 * die Aufrufer fallen transparent auf die deterministische Heuristik zurück.
 */

function resolveApiBase() {
  if (typeof window !== 'undefined' && window.__LUPRUNNER_CONFIG__?.apiBaseUrl) {
    return String(window.__LUPRUNNER_CONFIG__.apiBaseUrl).replace(/\/+$/, '');
  }
  return '';
}

function authHeaders(extra = {}) {
  const headers = { ...extra };
  try {
    const token = localStorage.getItem('luprunner_token');
    if (token) headers['Authorization'] = `Bearer ${token}`;
  } catch (_) {
    /* localStorage nicht verfügbar – dann ohne Token */
  }
  return headers;
}

/**
 * Prüft, ob der konfigurierte Provider erreichbar ist, und liefert dessen Modelle.
 * @param {number} timeoutMs Timeout in Millisekunden (Standard: 8000ms)
 * @returns {Promise<{ available: boolean, online: boolean, models: string[], selectedModel: string|null, provider: string|null, error: string|null }>}
 */
export async function checkLlmStatus(timeoutMs = 8000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${resolveApiBase()}/api/v1/llm/test`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (!res.ok) {
      return { available: false, online: false, models: [], selectedModel: null, provider: null, error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    return {
      available: !!data.ok,
      online: !!data.ok,
      models: data.models || [],
      selectedModel: data.model || null,
      provider: data.provider || null,
      label: data.label || null,
      message: data.message || '',
      error: data.ok ? null : (data.message || 'Nicht erreichbar')
    };
  } catch (err) {
    clearTimeout(timeoutId);
    return {
      available: false,
      online: false,
      models: [],
      selectedModel: null,
      provider: null,
      error: err.name === 'AbortError' ? 'Timeout beim Verbinden' : err.message
    };
  }
}

/**
 * Testet einen konkreten Provider mit den übergebenen Zugangsdaten.
 * @param {string} provider Provider-Name (z. B. 'gemini')
 * @param {object} config Provider-Konfiguration (endpoint/apiKey/model/baseUrl)
 * @param {number} timeoutMs Timeout in Millisekunden
 * @returns {Promise<{ ok: boolean, provider: string, label: string, model: string, models: string[], message: string }>}
 */
export async function testLlmProvider(provider, config = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${resolveApiBase()}/api/v1/llm/test`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ provider, config }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errBody = await res.json();
        if (errBody?.detail) detail = errBody.detail;
      } catch (_) {}
      return { ok: false, provider, label: provider, model: '', models: [], message: detail };
    }
    return await res.json();
  } catch (err) {
    clearTimeout(timeoutId);
    return {
      ok: false,
      provider,
      label: provider,
      model: '',
      models: [],
      message: err.name === 'AbortError' ? 'Timeout beim Verbinden' : err.message
    };
  }
}

/**
 * Führt einen allgemeinen Text-Prompt gegen das konfigurierte LLM aus.
 * @param {string} prompt Der Prompt für das Modell
 * @param {object} [options]
 * @param {number} [options.timeoutSeconds] Timeout in Sekunden (Standard: 180)
 * @returns {Promise<{ success: boolean, text: string, model: string, provider: string, providerLabel: string }>}
 */
export async function queryLlm(prompt, options = {}) {
  const timeoutMs = (options.timeoutSeconds || 180) * 1000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${resolveApiBase()}/api/v1/llm/complete`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prompt, jsonSchema: options.jsonSchema || null }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      let detail = `LLM Server HTTP ${res.status}`;
      try {
        const errBody = await res.json();
        if (errBody?.detail) detail = errBody.detail;
      } catch (_) {}
      throw new Error(detail);
    }

    const data = await res.json();
    return {
      success: true,
      text: (data.text || '').trim(),
      model: data.model || '',
      provider: data.provider || '',
      providerLabel: data.provider || 'LLM'
    };
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error(`LLM Timeout nach ${options.timeoutSeconds || 180}s`);
    }
    throw err;
  }
}

/**
 * Fragt das LLM nach einer Extraktions-Regel für einen dynamischen Token.
 * @param {object} params
 * @param {string} params.responseBody Textinhalt der Server-Antwort
 * @param {string} params.targetValue Der extrahierte dynamische Wert (z. B. Session-ID oder Token)
 * @param {string} params.tokenName Optionaler Name des Tokens
 * @returns {Promise<{ type: 'jsonpath'|'boundary', path?: string, left?: string, right?: string }|null>}
 */
export async function queryLlmForExtractor({
  responseBody,
  targetValue,
  tokenName = 'token'
}) {
  if (!responseBody || !targetValue) return null;

  // Kürze sehr lange Response-Bodies auf den relevanten Kontext rund um den Wert (max 2000 Zeichen)
  const valIndex = responseBody.indexOf(targetValue);
  let snippet = responseBody;
  if (valIndex !== -1 && responseBody.length > 2500) {
    const start = Math.max(0, valIndex - 400);
    const end = Math.min(responseBody.length, valIndex + targetValue.length + 400);
    snippet = responseBody.substring(start, end);
  } else if (responseBody.length > 2500) {
    snippet = responseBody.substring(0, 2500);
  }

  const systemPrompt = `You are an expert performance engineer specializing in HTTP traffic correlation and dynamic token extraction.
Analyze the provided HTTP response snippet and the target value to extract.
Return ONLY a valid JSON object without markdown fences, explanation, or comments.
Format:
{
  "type": "jsonpath" | "boundary",
  "path": "$.user.token",
  "left": "prefix string immediately preceding the value",
  "right": "suffix string immediately following the value"
}`;

  const userPrompt = `Target Token Name: "${tokenName}"
Target Token Value: "${targetValue}"

Response Snippet:
${snippet}`;

  try {
    const res = await queryLlm(`${systemPrompt}\n\n${userPrompt}`, { timeoutSeconds: 120 });
    const rawOutput = (res.text || '').trim();

    // JSON bereinigen & parsen
    const jsonStr = rawOutput.replace(/^```json/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(jsonStr);

    if (parsed.type === 'jsonpath' && parsed.path) {
      return { type: 'jsonpath', path: parsed.path };
    }
    if (parsed.type === 'boundary' && parsed.left !== undefined) {
      return { type: 'boundary', left: parsed.left, right: parsed.right || '' };
    }
    return null;
  } catch (_) {
    return null;
  }
}
