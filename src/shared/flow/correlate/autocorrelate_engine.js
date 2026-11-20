/**
 * autocorrelate_engine.js
 * Intelligente Autokorrelations-Engine für Luprunner Flow IR.
 * 
 * Funktionen:
 * 1. Dual-Run Diff: Vergleicht zwei HAR-Läufe (Run 1 vs. Run 2) und isoliert dynamische Werte.
 * 2. Response-Scanner: Findet die Ursprungs-Antwort (Source Node) für dynamische Werte.
 * 3. LLM-Veredelung (Ollama): Optionaler Einsatz lokaler Modelle für saubere Boundary/JSONPath-Extraktoren.
 * 4. Flow-Patching: Schreibt Extraktoren in Quellknoten und ersetzt Werte in Zielknoten durch {{ vars.<name> }}.
 */

import { queryOllamaForExtractor } from './ollama_client.js';
import { getActiveCorrelationRules, extractValueWithCatalogRule } from './correlation_rules_catalog.js';
import { pushReplacement } from '../ir/ir_model.js';

const KNOWN_TOKEN_NAMES = /(token|auth|session|csrf|nonce|guid|uuid|bearer|jwt|ticket|access_token|refresh_token|id_token|xsrf|state)/i;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWT_REGEX = /^ey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$/;

/**
 * Normalisiert Variablennamen zu sauberem camelCase (z. B. 'X-CSRF-Token' -> 'csrfToken')
 */
export function toSafeVarName(rawName) {
  if (!rawName) return 'varToken';
  let cleaned = String(rawName).replace(/^x[-_]/i, '').replace(/[-_]+(.)?/g, (_, c) => c ? c.toUpperCase() : '');
  cleaned = cleaned.replace(/[^a-zA-Z0-9_]/g, '');
  if (!cleaned || /^[0-9]/.test(cleaned)) cleaned = 'v_' + cleaned;
  return cleaned.charAt(0).toLowerCase() + cleaned.slice(1);
}

/**
 * Vergleicht zwei HAR-Läufe und filtert Werte heraus, die sich zwischen Lauf 1 und Lauf 2 unterscheiden.
 * @param {object} har1 Erstes HAR (Original)
 * @param {object} har2 Zweites HAR (Wiederholungslauf)
 * @returns {Array<{ name: string, run1Value: string, run2Value: string, location: string, url: string }>}
 */
export function diffDualRunHar(har1, har2) {
  const entries1 = har1?.log?.entries || [];
  const entries2 = har2?.log?.entries || [];
  const diffs = [];

  const minLen = Math.min(entries1.length, entries2.length);
  for (let i = 0; i < minLen; i++) {
    const e1 = entries1[i];
    const e2 = entries2[i];

    const req1 = e1.request || {};
    const req2 = e2.request || {};

    // URL Query-Parameter vergleichen
    const u1 = parseUrlParts(req1.url);
    const u2 = parseUrlParts(req2.url);

    if (u1 && u2 && u1.pathname === u2.pathname) {
      for (const [key, val1] of Object.entries(u1.query)) {
        const val2 = u2.query[key];
        if (val1 && val2 && val1 !== val2 && String(val1).length >= 6) {
          diffs.push({
            name: key,
            run1Value: val1,
            run2Value: val2,
            location: `query:${key}`,
            url: req1.url
          });
        }
      }
    }

    // Header vergleichen (Authorization, CSRF, etc.)
    const hMap1 = mapHeaders(req1.headers);
    const hMap2 = mapHeaders(req2.headers);

    for (const [hName, val1] of Object.entries(hMap1)) {
      const val2 = hMap2[hName];
      if (val1 && val2 && val1 !== val2 && String(val1).length >= 8) {
        // Ignoriere typische volatile Standard-Header (z. B. User-Agent, Date)
        if (!['date', 'user-agent', 'sec-ch-ua', 'accept'].includes(hName.toLowerCase())) {
          diffs.push({
            name: hName,
            run1Value: val1,
            run2Value: val2,
            location: `header:${hName}`,
            url: req1.url
          });
        }
      }
    }

    // POST Body (JSON) vergleichen
    const body1 = req1.postData?.text;
    const body2 = req2.postData?.text;
    if (body1 && body2 && body1 !== body2) {
      extractJsonDiffs(body1, body2, req1.url, diffs);
    }
  }

  return diffs;
}

/**
 * Durchsucht einen Flow nach Korrelationskandidaten
 * @param {object} flow Flow IR Objekt
 * @param {object} options Konfigurations-Optionen
 * @returns {Promise<Array<object>>} Liste gefundener Korrelationsregeln
 */
export async function detectFlowCorrelations(flow, options = {}) {
  const nodes = flow?.sections?.action || [];
  const correlations = [];
  const dynamicValues = new Map(); // value -> { name, sourceLocations, ... }

  // 1. Bekannte dynamische Werte aus Dual-Run Diffs einspeisen falls vorhanden
  if (Array.isArray(options.dualRunDiffs)) {
    for (const diff of options.dualRunDiffs) {
      if (diff.run1Value && String(diff.run1Value).length >= 6) {
        dynamicValues.set(diff.run1Value, {
          name: diff.name,
          varName: toSafeVarName(diff.name),
          isGuaranteedDynamic: true,
          sample: diff.run1Value
        });
      }
    }
  }

  // 1b. Aktive LoadRunner-Katalog- & Benutzerregeln (Microsoft, Oracle, SAP, Eigene Regeln) auf Responses anwenden
  const catalogRules = getActiveCorrelationRules();
  for (const node of nodes) {
    const sourceResp = node.source?.response || {};
    const respText = sourceResp.content?.text || '';
    const respHeaders = sourceResp.headers || [];
    if (!respText && respHeaders.length === 0) continue;

    for (const rule of catalogRules) {
      const extractedVal = extractValueWithCatalogRule(rule, respText, respHeaders);
      if (extractedVal && extractedVal.length >= 4 && !dynamicValues.has(extractedVal)) {
        dynamicValues.set(extractedVal, {
          name: rule.name,
          varName: rule.varName || toSafeVarName(rule.name),
          isGuaranteedDynamic: true,
          sample: extractedVal,
          catalogRule: rule
        });
      }
    }
  }

  // 2. Heuristische Kandidaten aus Request-Knoten ermitteln (Bearer Tokens, UUIDs, Session-Params)
  for (const node of nodes) {
    if (!node.type?.startsWith('http.')) continue;
    const c = node.config || {};

    // Header prüfen
    for (const [hName, hVal] of Object.entries(c.headers || {})) {
      if (!hVal || typeof hVal !== 'string') continue;
      if (hVal.startsWith('{{') || hVal.startsWith('${')) continue;

      // Bearer Token
      if (/^bearer\s+/i.test(hVal)) {
        const rawToken = hVal.replace(/^bearer\s+/i, '').trim();
        if (rawToken.length >= 16 && !dynamicValues.has(rawToken)) {
          dynamicValues.set(rawToken, {
            name: 'bearerToken',
            varName: 'bearerToken',
            isGuaranteedDynamic: false,
            sample: rawToken
          });
        }
      } else if (KNOWN_TOKEN_NAMES.test(hName) && hVal.length >= 8) {
        if (!dynamicValues.has(hVal)) {
          dynamicValues.set(hVal, {
            name: hName,
            varName: toSafeVarName(hName),
            isGuaranteedDynamic: false,
            sample: hVal
          });
        }
      }
    }

    // Query Params prüfen
    for (const [qName, qVal] of Object.entries(c.query || {})) {
      if (!qVal || typeof qVal !== 'string') continue;
      if (qVal.startsWith('{{') || qVal.startsWith('${')) continue;

      if ((KNOWN_TOKEN_NAMES.test(qName) || UUID_REGEX.test(qVal)) && qVal.length >= 8) {
        if (!dynamicValues.has(qVal)) {
          dynamicValues.set(qVal, {
            name: qName,
            varName: toSafeVarName(qName),
            isGuaranteedDynamic: false,
            sample: qVal
          });
        }
      }
    }

    // POST Body prüfen
    if (c.body?.content && typeof c.body.content === 'string') {
      try {
        const parsed = JSON.parse(c.body.content);
        scanObjectForTokens(parsed, dynamicValues);
      } catch (_) {}
    }
  }

  // 3. Für jeden dynamischen Wert suchen, wo er VORHER in einer Response oder einem Knoten generiert wurde
  for (const [val, meta] of dynamicValues.entries()) {
    let sourceNode = null;
    let extractorConfig = null;
    let targetNodes = [];

    // Finde Quell-Node (wo taucht der Wert zum ersten Mal in der Response auf)
    for (let idx = 0; idx < nodes.length; idx++) {
      const node = nodes[idx];
      const sourceResp = node.source?.response || {};
      const respText = sourceResp.content?.text || '';
      const respHeaders = sourceResp.headers || [];

      // A) In Set-Cookie Header der Response
      for (const h of respHeaders) {
        if (h.name?.toLowerCase() === 'set-cookie' && h.value?.includes(val)) {
          const cookieName = h.value.split('=')[0].trim();
          sourceNode = node;
          extractorConfig = {
            type: 'header',
            name: 'Set-Cookie',
            path: cookieName
          };
          break;
        }
      }
      if (sourceNode) break;

      // B) Im Response Body (JSON oder Boundary)
      if (respText && respText.includes(val)) {
        sourceNode = node;

        // Falls aus einer expliziten Katalog-/Benutzerregel erkannt (z.B. Microsoft __VIEWSTATE, Oracle SWETS/ICSID, SAP):
        if (meta.catalogRule) {
          const r = meta.catalogRule;
          if (r.extractorType === 'boundary' && r.leftBoundary) {
            extractorConfig = {
              type: 'boundary',
              left: r.leftBoundary,
              right: r.rightBoundary || '"'
            };
          } else if (r.extractorType === 'regex' && r.extractPath) {
            extractorConfig = {
              type: 'regex',
              pattern: r.extractPath
            };
          }
        }

        // Versuche JSONPath Extraktion
        if (!extractorConfig && (respText.trim().startsWith('{') || respText.trim().startsWith('['))) {
          try {
            const bodyObj = JSON.parse(respText);
            const foundPath = findJsonPathForValue(bodyObj, val);
            if (foundPath) {
              extractorConfig = {
                type: 'jsonpath',
                path: foundPath
              };
            }
          } catch (_) {}
        }

        // Falls kein JSONPath gefunden wurde oder Text HTML ist: Boundary Extraktion
        if (!extractorConfig) {
          const b = extractBoundarySnippet(respText, val);
          if (b) {
            extractorConfig = {
              type: 'boundary',
              left: b.left,
              right: b.right
            };
          }
        }

        // C) Optional: Ollama LLM zur Veredelung hinzuziehen, falls konfiguriert
        if (options.useOllama && options.ollamaModel) {
          try {
            const llmExtractor = await queryOllamaForExtractor({
              responseBody: respText,
              targetValue: val,
              tokenName: meta.name,
              model: options.ollamaModel,
              host: options.ollamaHost
            });
            if (llmExtractor) {
              extractorConfig = llmExtractor;
            }
          } catch (_) {}
        }

        break;
      }
    }

    // Finde alle nachfolgenden Ziel-Nodes, die den Wert verwenden
    const startIdx = sourceNode ? nodes.indexOf(sourceNode) + 1 : 0;
    for (let idx = startIdx; idx < nodes.length; idx++) {
      const targetNode = nodes[idx];
      const locations = checkNodeValueUsage(targetNode, val);
      if (locations.length > 0) {
        targetNodes.push({
          nodeId: targetNode.id,
          name: targetNode.name || targetNode.config?.url || targetNode.id,
          locations
        });
      }
    }

    if (targetNodes.length > 0) {
      correlations.push({
        id: `corr_${correlations.length + 1}`,
        tokenName: meta.name,
        varName: meta.varName,
        value: val,
        valueSample: val.length > 28 ? (val.substring(0, 12) + '...' + val.substring(val.length - 10)) : val,
        sourceNodeId: sourceNode ? sourceNode.id : null,
        sourceNodeName: sourceNode ? (sourceNode.name || sourceNode.config?.url || sourceNode.id) : '(Initialwert / VU Init)',
        extractorType: extractorConfig?.type || 'jsonpath',
        extractorConfig: extractorConfig || { type: 'jsonpath', path: meta.name },
        targetNodes,
        autoApply: true
      });
    }
  }

  return correlations;
}

/**
 * Wendet genehmigte Korrelationen auf den Flow an (aktualisiert Extractors und Template-Expressions).
 * Jede Fundstelle wird als einzelne reversible Ersetzung gespeichert.
 * @param {object} flow Flow IR Objekt
 * @param {Array<object>} correlations Liste von Korrelationsregeln
 * @returns {object} Neuer, korrelierter Flow
 */
export function applyCorrelationsToFlow(flow, correlations = []) {
  const updatedFlow = JSON.parse(JSON.stringify(flow));
  const activeCorrs = correlations.filter(c => c.autoApply !== false);
  const nodes = updatedFlow.sections?.action || [];
  const nodeMap = new Map(nodes.map(n => [n.id, n]));

  /**
   * Ersetzt alle Vorkommen von val durch replacementExpr im Wert und sichert
   * jede Fundstelle als reversible Ersetzung auf dem Stack.
   */
  function replaceWithTracking(node, fieldKey, value, val, replacementExpr, varName) {
    if (typeof value !== 'string' || !value.includes(val)) return value;
    const occurrences = (value.match(new RegExp(val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    const newValue = value.split(val).join(replacementExpr);
    for (let i = 0; i < occurrences; i++) {
      pushReplacement(node, fieldKey, varName, val);
    }
    return newValue;
  }

  for (const corr of activeCorrs) {
    const val = corr.value;
    const replacementExpr = `{{ vars.${corr.varName} }}`;

    // 1. Quell-Node mit Extractor ausstatten
    if (corr.sourceNodeId && nodeMap.has(corr.sourceNodeId)) {
      const srcNode = nodeMap.get(corr.sourceNodeId);
      if (!srcNode.config) srcNode.config = {};
      if (!Array.isArray(srcNode.config.extract)) srcNode.config.extract = [];

      const exists = srcNode.config.extract.some(e => e.var === corr.varName);
      if (!exists) {
        const extRule = {
          type: corr.extractorType || 'jsonpath',
          var: corr.varName,
          ...corr.extractorConfig
        };
        srcNode.config.extract.push(extRule);
      }
    } else {
      // Falls keine Quell-Response existiert (z. B. vordefinierter Token), als Flow-Variable anlegen
      if (!Array.isArray(updatedFlow.variables)) updatedFlow.variables = [];
      const varExists = updatedFlow.variables.some(v => v.name === corr.varName);
      if (!varExists) {
        updatedFlow.variables.push({
          name: corr.varName,
          value: corr.value,
          description: `Auto-korrelierter Wert für ${corr.tokenName}`
        });
      }
    }

    // 2. In allen Ziel-Nodes den statischen Wert durch Template-Expression ersetzen
    for (const targetRef of corr.targetNodes) {
      const tgtNode = nodeMap.get(targetRef.nodeId);
      if (!tgtNode || !tgtNode.config) continue;

      const c = tgtNode.config;

      // URL
      if (c.url && typeof c.url === 'string' && c.url.includes(val)) {
        c.url = replaceWithTracking(tgtNode, 'url', c.url, val, replacementExpr, corr.varName);
      }

      // Query
      if (c.query && typeof c.query === 'object') {
        for (const [qk, qv] of Object.entries(c.query)) {
          if (typeof qv === 'string' && qv.includes(val)) {
            c.query[qk] = replaceWithTracking(tgtNode, `query.${qk}`, qv, val, replacementExpr, corr.varName);
          }
        }
      }

      // Headers
      if (c.headers && typeof c.headers === 'object') {
        for (const [hk, hv] of Object.entries(c.headers)) {
          if (typeof hv === 'string' && hv.includes(val)) {
            c.headers[hk] = replaceWithTracking(tgtNode, `header.${hk}`, hv, val, replacementExpr, corr.varName);
          }
        }
      }

      // Cookies
      if (c.cookies && typeof c.cookies === 'object') {
        for (const [ck, cv] of Object.entries(c.cookies)) {
          if (typeof cv === 'string' && cv.includes(val)) {
            c.cookies[ck] = replaceWithTracking(tgtNode, `cookie.${ck}`, cv, val, replacementExpr, corr.varName);
          }
        }
      }

      // POST Body
      if (c.body?.content && typeof c.body.content === 'string' && c.body.content.includes(val)) {
        c.body.content = replaceWithTracking(tgtNode, 'body', c.body.content, val, replacementExpr, corr.varName);
      }
    }
  }

  return updatedFlow;
}

// ----------------- Hilfsfunktionen -----------------

function parseUrlParts(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const query = {};
    u.searchParams.forEach((v, k) => { query[k] = v; });
    return { pathname: u.pathname, query };
  } catch (_) {
    return null;
  }
}

function mapHeaders(headersList = []) {
  const map = {};
  for (const h of headersList) {
    if (h.name && h.value) {
      map[h.name.toLowerCase()] = h.value;
    }
  }
  return map;
}

function extractJsonDiffs(jsonStr1, jsonStr2, url, diffs) {
  try {
    const o1 = JSON.parse(jsonStr1);
    const o2 = JSON.parse(jsonStr2);

    function compareObjects(a, b, prefix = '') {
      if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return;
      for (const k of Object.keys(a)) {
        const v1 = a[k];
        const v2 = b[k];
        const path = prefix ? `${prefix}.${k}` : k;
        if (typeof v1 === 'string' && typeof v2 === 'string' && v1 !== v2 && v1.length >= 6) {
          diffs.push({
            name: path,
            run1Value: v1,
            run2Value: v2,
            location: `body:${path}`,
            url
          });
        } else if (typeof v1 === 'object' && typeof v2 === 'object') {
          compareObjects(v1, v2, path);
        }
      }
    }
    compareObjects(o1, o2);
  } catch (_) {}
}

function scanObjectForTokens(obj, tokenMap, prefix = '') {
  if (!obj || typeof obj !== 'object') return;
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') {
      if ((KNOWN_TOKEN_NAMES.test(k) || JWT_REGEX.test(v) || UUID_REGEX.test(v)) && v.length >= 8) {
        if (!tokenMap.has(v)) {
          tokenMap.set(v, {
            name: fullKey,
            varName: toSafeVarName(fullKey),
            isGuaranteedDynamic: false,
            sample: v
          });
        }
      }
    } else if (typeof v === 'object') {
      scanObjectForTokens(v, tokenMap, fullKey);
    }
  }
}

function findJsonPathForValue(obj, targetValue, currentPath = '$') {
  if (obj === null || obj === undefined) return null;
  if (typeof obj === 'string' && obj === targetValue) {
    return currentPath;
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const res = findJsonPathForValue(obj[i], targetValue, `${currentPath}[${i}]`);
      if (res) return res;
    }
  } else if (typeof obj === 'object') {
    for (const [key, val] of Object.entries(obj)) {
      const safeKey = /^[a-zA-Z0-9_]+$/.test(key) ? `.${key}` : `['${key}']`;
      const res = findJsonPathForValue(val, targetValue, `${currentPath}${safeKey}`);
      if (res) return res;
    }
  }
  return null;
}

function extractBoundarySnippet(text, targetValue) {
  const idx = text.indexOf(targetValue);
  if (idx === -1) return null;
  const leftStart = Math.max(0, idx - 15);
  const left = text.substring(leftStart, idx);
  const rightEnd = Math.min(text.length, idx + targetValue.length + 15);
  const right = text.substring(idx + targetValue.length, rightEnd);
  return { left, right };
}

function checkNodeValueUsage(node, val) {
  const locations = [];
  const c = node.config || {};

  if (c.url && typeof c.url === 'string' && c.url.includes(val)) {
    locations.push('url');
  }
  for (const [qk, qv] of Object.entries(c.query || {})) {
    if (typeof qv === 'string' && qv.includes(val)) {
      locations.push(`query:${qk}`);
    }
  }
  for (const [hk, hv] of Object.entries(c.headers || {})) {
    if (typeof hv === 'string' && hv.includes(val)) {
      locations.push(`header:${hk}`);
    }
  }
  if (c.body?.content && typeof c.body.content === 'string' && c.body.content.includes(val)) {
    locations.push('body');
  }
  return locations;
}
