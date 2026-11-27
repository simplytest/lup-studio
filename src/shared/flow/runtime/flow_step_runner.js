/**
 * flow_step_runner.js
 * Ausführung von Einzelschritten & Abläufen bis zu einem selektierten Knoten.
 * Ermöglicht Live-Inspektion von Request/Response direkt am Knoten,
 * Baseline-Vergleiche und KI-gestützte Abweichungsanalysen via Ollama.
 */

import { queryLlm } from '../correlate/llm_client.js';

// Lokaler Agent (Standard-Port 9115) – führt Einzelschritte direkt auf dem
// Rechner aus, ohne Umweg über das Backend.
const DEFAULT_AGENT_URL = 'http://localhost:9115';

/**
 * Ersetzt {{ vars.<name> }} oder {{ <name> }} in einem String anhand des aktuellen Variablenkontexts.
 */
export function interpolateVariables(templateStr, vars = {}) {
  if (typeof templateStr !== 'string') return templateStr;
  return templateStr.replace(/\{\{\s*(?:vars\.)?([a-zA-Z0-9_]+)\s*\}\}/g, (match, varName) => {
    if (Object.prototype.hasOwnProperty.call(vars, varName)) {
      const val = vars[varName];
      return val !== null && val !== undefined ? String(val) : '';
    }
    return match;
  });
}

function interpolatePathParameters(templateStr, vars = {}) {
  return interpolateVariables(templateStr, vars).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, varName) => (
    Object.prototype.hasOwnProperty.call(vars, varName)
      ? encodeURIComponent(String(vars[varName] ?? ''))
      : match
  ));
}

/**
 * Führt den Flow in einer Phase sequentiell vom ersten Knoten bis zum Zielknoten aus.
 * @param {object} flow Flow-IR Modell
 * @param {string} targetNodeId ID des Knotens, bis zu dem ausgeführt werden soll (null = alle)
 * @param {string} phase Phase ('action' | 'init' | 'finish')
 * @param {object} initialVars Initiale Variablen
 * @param {function} onStepCallback Optionaler Callback beim Start und Ende jedes Schritts
 */
export async function executeFlowUpToNode(flow, targetNodeId = null, phase = 'action', initialVars = {}, onStepCallback = null) {
  const nodes = flow?.sections?.[phase] || [];
  if (nodes.length === 0) {
    return { success: true, vars: initialVars, executedCount: 0 };
  }

  let targetIndex = nodes.length - 1;
  if (targetNodeId) {
    const idx = nodes.findIndex(n => n.id === targetNodeId);
    if (idx !== -1) targetIndex = idx;
  }

  const nodesToRun = nodes.slice(0, targetIndex + 1);
  const configuredVars = Array.isArray(flow.variables)
    ? flow.variables.reduce((result, variable) => {
      const name = variable?.name || variable?.key;
      if (name) result[name] = variable.value ?? variable.default ?? '';
      return result;
    }, {})
    : (flow.variables && typeof flow.variables === 'object' ? flow.variables : {});
  const vars = { ...configuredVars, ...initialVars };
  const baseUrl = flow.settings?.base_url || flow.config?.baseUrl || configuredVars.base_url || '';
  if (!vars.base_url && baseUrl) {
    vars.base_url = baseUrl;
  }

  let allSuccess = true;

  for (let i = 0; i < nodesToRun.length; i++) {
    const node = nodesToRun[i];
    if (onStepCallback) {
      onStepCallback(node, i, nodesToRun.length, { status: 'running' });
    }

    // Nur HTTP-Nodes tatsächlich per Netzwerk ausführen, andere logisch verarbeiten
    if (node.type.startsWith('http.')) {
      const c = node.config || {};
      const method = c.method || node.type.replace('http.', '').toUpperCase();
      let rawUrl = c.url || '';
      // Erst Variablen im URL-Template auflösen (z. B. {{ base_url }})
      let url = interpolatePathParameters(rawUrl, vars);

      // Falls die aufgelöste URL kein Protokoll enthält, Base-URL davorhängen
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        const prefix = baseUrl ? baseUrl.replace(/\/$/, '') : 'http://localhost';
        url = prefix + '/' + url.replace(/^\//, '');
      }

      // Query Params interpolieren
      let urlObj;
      try {
        urlObj = new URL(url);
      } catch (_) {
        urlObj = new URL(url, baseUrl || 'http://localhost');
      }
      if (c.query && typeof c.query === 'object') {
        for (const [k, v] of Object.entries(c.query)) {
          urlObj.searchParams.set(k, interpolateVariables(String(v), vars));
        }
      }

      // Headers interpolieren
      const headers = {};
      if (c.headers && typeof c.headers === 'object') {
        for (const [hk, hv] of Object.entries(c.headers)) {
          headers[hk] = interpolateVariables(String(hv), vars);
        }
      }

      // Body interpolieren.
      // Kanonisches Feld ist c.body.content (siehe Flow-Editor, Plugin-Defaults & k6-/JMeter-Compiler).
      // Legacy-Felder (json/raw) werden weiterhin als Fallback unterstützt.
      const isBodyMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
      const hasBodyType = isBodyMethod && c.body && c.body.type && c.body.type !== 'none';
      let bodyText = null;
      if (hasBodyType) {
        const rawBody = c.body.content != null && c.body.content !== ''
          ? c.body.content
          : (c.body.type === 'json' ? c.body.json : c.body.raw);
        if (rawBody != null && rawBody !== '') {
          bodyText = interpolateVariables(
            typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody),
            vars
          );
        }
      }

      // Content-Type automatisch aus dem Body-Typ ableiten (Postman-Verhalten),
      // sofern der Nutzer keinen eigenen Content-Type-Header gesetzt hat.
      if (hasBodyType && !Object.keys(headers).some(hk => hk.toLowerCase() === 'content-type')) {
        if (c.body.type === 'json') headers['Content-Type'] = 'application/json';
        else if (c.body.type === 'form') headers['Content-Type'] = 'application/x-www-form-urlencoded';
        else headers['Content-Type'] = 'text/plain';
      }

      const requestPayload = {
        method,
        url: urlObj.toString(),
        headers,
        body: bodyText
      };

      // Ausführung über den lokalen Agenten (kein Backend-Umweg)
      let responseData = null;
      try {
        const res = await fetch(`${DEFAULT_AGENT_URL}/api/v1/agent/http-request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...requestPayload, timeout_ms: 15000 })
        });

        if (res.ok) {
          responseData = await res.json();
        } else {
          responseData = {
            status_code: res.status,
            status_text: res.statusText,
            headers: {},
            body: await res.text(),
            duration_ms: 0,
            error: `HTTP Error ${res.status}`
          };
        }
      } catch (err) {
        responseData = {
          status_code: 0,
          status_text: 'Netzwerkfehler',
          headers: {},
          body: err.message,
          duration_ms: 0,
          error: err.message
        };
      }

      const isNodeSuccess = responseData.status_code >= 200 && responseData.status_code < 400;
      if (!isNodeSuccess) allSuccess = false;

      // Extraktionen ausführen und in vars speichern.
      // Einheitliches Extraktor-Format wie im k6-Compiler (http_common.js):
      //   type: 'boundary' | 'jsonpath' | 'regex' | 'header' | 'cookie' | 'css'
      //   var: Variablenname (in vars gespeichert)
      // Damit werden Variablen aus Extraktoren genau wie Lua-/Redis-Variablen
      // einheitlich über {{ vars.<name> }} substituiert.
      const extractedVals = {};
      if (Array.isArray(c.extract)) {
        for (const rule of c.extract) {
          const varName = rule.var || rule.name || rule.variable;
          if (!varName) continue;

          let extracted = null;
          const rType = rule.type || rule.source;
          if (rType === 'header') {
            const hKey = (rule.name || rule.header || rule.expression || '').toLowerCase();
            const matchingKey = Object.keys(responseData.headers || {}).find(k => k.toLowerCase() === hKey);
            if (matchingKey) extracted = responseData.headers[matchingKey];
          } else if (rType === 'json' || rType === 'jsonpath') {
            try {
              const parsedJson = JSON.parse(responseData.body);
              const path = (rule.expression || rule.path || '').replace(/^\$\.?/, '');
              extracted = path ? getNestedProperty(parsedJson, path) : parsedJson;
            } catch (e) {
              // Nicht-JSON Body
            }
          } else if (rType === 'regex') {
            try {
              const regex = new RegExp(rule.expression || rule.regex || rule.pattern);
              const match = responseData.body.match(regex);
              if (match) extracted = match[1] !== undefined ? match[1] : match[0];
            } catch (e) {
              // Regex Fehler
            }
          } else if (rType === 'boundary') {
            const left = String(rule.left || '');
            const right = String(rule.right || '');
            const leftIndex = responseData.body.indexOf(left);
            if (left && leftIndex >= 0) {
              const valueStart = leftIndex + left.length;
              const rightIndex = right ? responseData.body.indexOf(right, valueStart) : responseData.body.length;
              if (rightIndex >= 0) extracted = responseData.body.slice(valueStart, rightIndex);
            }
          }

          if (extracted !== null && extracted !== undefined) {
            let value = String(extracted);
            if (rType === 'header' && rule.strip_prefix) {
              value = value.replace(new RegExp('^' + rule.strip_prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim();
            }
            vars[varName] = value;
            extractedVals[varName] = value;
          }
        }
      }

      // Execution Snapshot an Knoten heften
      node._lastExecution = {
        timestamp: new Date().toISOString(),
        request: requestPayload,
        response: responseData,
        durationMs: responseData.duration_ms,
        success: isNodeSuccess,
        extracted: extractedVals,
        vars: { ...vars }
      };

      if (onStepCallback) {
        onStepCallback(node, i, nodesToRun.length, {
          status: 'completed',
          success: isNodeSuccess,
          execution: node._lastExecution
        });
      }

      // Bei Fehler Weiterlauf stoppen, wenn es der letzte Schritt war
      if (!isNodeSuccess && i === nodesToRun.length - 1) {
        break;
      }
    } else if (node.type === 'timing.think') {
      // Denkzeit simulieren (kurze Pause bis max 500ms im UI)
      const waitMs = Math.min(node.config?.recorded_ms || 200, 500);
      await new Promise(r => setTimeout(r, waitMs));
      node._lastExecution = {
        timestamp: new Date().toISOString(),
        durationMs: waitMs,
        success: true,
        type: 'think'
      };
      if (onStepCallback) {
        onStepCallback(node, i, nodesToRun.length, {
          status: 'completed',
          success: true,
          execution: node._lastExecution
        });
      }
    } else if (onStepCallback) {
      onStepCallback(node, i, nodesToRun.length, { status: 'skipped' });
    }
  }

  return { 
    success: allSuccess, 
    vars, 
    executedCount: nodesToRun.length,
    lastNode: nodesToRun[nodesToRun.length - 1],
    results: nodesToRun.map(n => n._lastExecution).filter(Boolean)
  };
}

/**
 * Hilfsfunktion zum Auslesen verschachtelter Eigenschaften
 */
function getNestedProperty(obj, path) {
  return path.split('.').reduce((prev, curr) => (prev && prev[curr] !== undefined) ? prev[curr] : null, obj);
}

/**
 * Vergleicht einen aktuellen Lauf eines Knotens mit der Baseline.
 */
export function compareWithBaseline(baseExecution, currentExecution) {
  if (!baseExecution || !currentExecution) {
    return { hasBaseline: false };
  }

  const baseStatus = baseExecution.response?.status_code;
  const currStatus = currentExecution.response?.status_code;
  const statusMatch = baseStatus === currStatus;

  const baseDur = baseExecution.durationMs || 0;
  const currDur = currentExecution.durationMs || 0;
  const durationDiff = currDur - baseDur;

  // Header Abweichungen prüfen
  const missingHeaders = [];
  const baseHeaders = baseExecution.response?.headers || {};
  const currHeaders = currentExecution.response?.headers || {};
  for (const k of Object.keys(baseHeaders)) {
    if (!currHeaders[k]) missingHeaders.push(k);
  }

  // JSON Body Diff prüfen
  let bodyDiffSummary = '';
  try {
    const baseJson = JSON.parse(baseExecution.response?.body);
    const currJson = JSON.parse(currentExecution.response?.body);
    const baseKeys = Object.keys(baseJson);
    const currKeys = Object.keys(currJson);
    const missingKeys = baseKeys.filter(k => !currKeys.includes(k));
    const addedKeys = currKeys.filter(k => !baseKeys.includes(k));

    if (missingKeys.length > 0 || addedKeys.length > 0) {
      bodyDiffSummary = `Attribute geändert: ${missingKeys.length > 0 ? `Fehlt: [${missingKeys.join(', ')}] ` : ''}${addedKeys.length > 0 ? `Neu: [${addedKeys.join(', ')}]` : ''}`;
    } else {
      bodyDiffSummary = 'JSON-Struktur identisch';
    }
  } catch (e) {
    if (baseExecution.response?.body !== currentExecution.response?.body) {
      bodyDiffSummary = 'Antwort-Text unterscheidet sich von Baseline';
    } else {
      bodyDiffSummary = 'Antwort identisch';
    }
  }

  return {
    hasBaseline: true,
    statusMatch,
    baseStatus,
    currStatus,
    baseDur,
    currDur,
    durationDiff,
    missingHeaders,
    bodyDiffSummary,
    isEqual: statusMatch && missingHeaders.length === 0 && !bodyDiffSummary.includes('geändert')
  };
}

/**
 * Beauftragt das lokale Ollama LLM mit der Untersuchung einer Abweichung zwischen Base-Run und aktuellem Run.
 */
export async function analyzeDiffWithLLM(baseExecution, currentExecution, nodeName = 'HTTP Request', ollamaConfig = {}) {
  const diff = compareWithBaseline(baseExecution, currentExecution);

  const prompt = `Du bist ein erfahrener Experte für HTTP-Protokolle, Lasttests und Fehleranalyse.
Ein HTTP-Request in einem Lasttest-Flow weicht von der erfolgreichen Referenz-Baseline ab oder ist fehlgeschlagen.

KNOTENNAME: ${nodeName}

--- BASE-REQUEST (Referenz / erfolgreich) ---
Methode & URL: ${baseExecution?.request?.method} ${baseExecution?.request?.url}
Status: ${baseExecution?.response?.status_code} (${baseExecution?.response?.status_text})
Headers: ${JSON.stringify(baseExecution?.request?.headers || {})}
Body: ${baseExecution?.request?.body || '(kein Body)'}
Response Preview: ${(baseExecution?.response?.body || '').substring(0, 300)}

--- AKTUELLER REQUEST (Abweichung / Fehler) ---
Methode & URL: ${currentExecution?.request?.method} ${currentExecution?.request?.url}
Status: ${currentExecution?.response?.status_code} (${currentExecution?.response?.status_text})
Headers: ${JSON.stringify(currentExecution?.request?.headers || {})}
Body: ${currentExecution?.request?.body || '(kein Body)'}
Response Preview: ${(currentExecution?.response?.body || '').substring(0, 300)}

--- PROGRAMMATISCHE VORANALYSE ---
Status-Vergleich: Base=${diff.baseStatus} vs Aktuell=${diff.currStatus}
Laufzeit-Vergleich: Base=${diff.baseDur}ms vs Aktuell=${diff.currDur}ms
Details: ${diff.bodyDiffSummary}

BITTE ANALYSIERE KURZ UND PRÄZISE:
1. Was genau ist die Ursache für den Fehler oder die Abweichung? (z. B. Session abgelaufen, CSRF-Token fehlt/ungültig, Authentifizierung abgewiesen, veränderte JSON-Struktur)
2. Welche konkrete Anpassung muss im Flow vorgenommen werden (z. B. Extraktor im vorherigen Request hinzufügen, Variable korrelieren, Header setzen)?

Antworte strukturiert in maximal 4 kurzen Sätzen auf Deutsch.`;

  try {
    const res = await queryLlm(prompt, ollamaConfig);
    return {
      success: true,
      explanation: res.text,
      analysis: res.text,
      source: `${res.providerLabel || 'LLM'} (${res.model || 'Standard'})`,
      model: res.model || '',
      diff
    };
  } catch (err) {
    // Graceful Fallback auf programmatischen Diff
    const fallbackText = `Automatischer Diff (Ollama nicht erreichbar: ${err.message}):\n` +
      `• Status: Base ${diff.baseStatus} ➔ Aktuell ${diff.currStatus}\n` +
      `• Dauer: ${diff.currDur}ms (${diff.durationDiff >= 0 ? '+' : ''}${diff.durationDiff}ms ggü. Base)\n` +
      `• Analyse: ${diff.bodyDiffSummary}\n` +
      (diff.currStatus === 401 || diff.currStatus === 403 
        ? '⚠️ Vermutliche Ursache: Fehlender oder abgelaufener Authentifizierungs-Token (Autokorrelation prüfen).' 
        : (diff.currStatus === 404 
          ? '⚠️ Vermutliche Ursache: Dynamische ID in der URL existiert nicht mehr.' 
          : '⚠️ Überprüfe die Request-Header und Parameter.'));

    return {
      success: false,
      explanation: fallbackText,
      analysis: fallbackText,
      source: 'Heuristische Differenzanalyse',
      model: 'Heuristik',
      diff
    };
  }
}
