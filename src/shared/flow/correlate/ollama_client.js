/**
 * ollama_client.js
 * Optionaler lokaler LLM-Client für die Autokorrelation in Luprunner.
 * Verbindet sich mit dem lokalen Ollama-Daemon (http://localhost:11434).
 * Ist Ollama nicht gestartet, schlägt kein Vorgang fehl — es wird transparent
 * auf die deterministische Regex/JSONPath-Heuristik zurückgegriffen.
 */

const DEFAULT_OLLAMA_HOST = 'http://localhost:11434';

/**
 * Prüft die Verfügbarkeit des lokalen Ollama-Servers und ermittelt installierte Modelle.
 * @param {string} host Optionaler Host (Standard: http://localhost:11434)
 * @param {number} timeoutMs Timeout in Millisekunden (Standard: 6000ms)
 * @returns {Promise<{ available: boolean, online: boolean, models: string[], selectedModel: string|null, error: string|null }>}
 */
export async function checkOllamaStatus(host = DEFAULT_OLLAMA_HOST, timeoutMs = 6000) {
  const tryHost = async (targetUrl) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${targetUrl.replace(/\/+$/, '')}/api/tags`, {
        method: 'GET',
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (!res.ok) {
        return { ok: false, error: `HTTP ${res.status}` };
      }
      const data = await res.json();
      return { ok: true, data };
    } catch (err) {
      clearTimeout(timeoutId);
      return { ok: false, error: err.name === 'AbortError' ? 'Timeout beim Verbinden (>6s)' : err.message };
    }
  };

  let result = await tryHost(host);
  // Falls localhost auf macOS IPv6-Probleme hat, Fallback auf 127.0.0.1 versuchen
  if (!result.ok && host.includes('localhost')) {
    const fallbackHost = host.replace('localhost', '127.0.0.1');
    const fallbackResult = await tryHost(fallbackHost);
    if (fallbackResult.ok) {
      result = fallbackResult;
    }
  }

  if (!result.ok) {
    return {
      available: false,
      online: false,
      models: [],
      selectedModel: null,
      error: result.error
    };
  }

  const models = (result.data?.models || []).map(m => m.name || m.model);

  // Bevorzuge coding- oder reasoning-optimierte Modelle falls vorhanden
  const preferredOrder = ['qwen2.5-coder', 'llama3.2', 'mistral', 'codellama', 'llama3'];
  let selectedModel = models[0] || null;
  for (const pref of preferredOrder) {
    const match = models.find(m => m.toLowerCase().includes(pref));
    if (match) {
      selectedModel = match;
      break;
    }
  }

  return {
    available: true,
    online: true,
    models,
    selectedModel,
    error: null
  };
}

/**
 * Fragt das lokale Ollama-Modell nach einer Extraktions-Regel für einen dynamischen Token
 * @param {object} params
 * @param {string} params.responseBody Textinhalt der Server-Antwort
 * @param {string} params.targetValue Der extrahierte dynamische Wert (z. B. Session-ID oder Token)
 * @param {string} params.tokenName Optionaler Name des Tokens
 * @param {string} params.model Modellname (z. B. 'llama3.2')
 * @param {string} params.host Ollama Host
 * @returns {Promise<{ type: 'jsonpath'|'boundary'|'regex', path?: string, left?: string, right?: string }|null>}
 */
export async function queryOllamaForExtractor({
  responseBody,
  targetValue,
  tokenName = 'token',
  model = 'llama3.2',
  host = DEFAULT_OLLAMA_HOST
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
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(`${host}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt: `${systemPrompt}\n\n${userPrompt}`,
        stream: false,
        format: 'json',
        options: {
          temperature: 0.1,
          num_predict: 120
        }
      }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) return null;
    const data = await res.json();
    const rawOutput = (data.response || '').trim();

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

/**
 * Führt einen allgemeinen Text-Prompt gegen das lokale Ollama LLM aus.
 * @param {string} prompt Der Prompt für das Modell
 * @param {object} [options]
 * @param {string} [options.endpoint] URL des Ollama-Servers (Standard: http://localhost:11434)
 * @param {string} [options.host] Alternativer Alias für endpoint
 * @param {string} [options.model] Modellname (z. B. 'qwen2.5-coder:7b' oder 'llama3.2')
 * @param {number} [options.temperature] Sampling-Temperatur (Standard: 0.2)
 * @param {number} [options.timeoutSeconds] Timeout in Sekunden (Standard: 30)
 * @returns {Promise<{ success: boolean, text: string, model: string }>}
 */
export async function queryOllama(prompt, options = {}) {
  const host = options.endpoint || options.host || DEFAULT_OLLAMA_HOST;
  const model = options.model || 'qwen2.5-coder:7b';
  const temperature = options.temperature ?? 0.2;
  const timeoutMs = (options.timeoutSeconds || 30) * 1000;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${host}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        options: {
          temperature
        }
      }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`Ollama Server HTTP ${res.status}: ${res.statusText}`);
    }

    const data = await res.json();
    const text = (data.response || '').trim();

    return {
      success: true,
      text,
      model
    };
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error(`Ollama Timeout nach ${options.timeoutSeconds || 30}s`);
    }
    throw err;
  }
}

