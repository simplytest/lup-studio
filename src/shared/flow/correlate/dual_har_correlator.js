/**
 * dual_har_correlator.js
 * Vergleicht eine bereinigte Primär-HAR (Aufnahme 1) mit einer bereinigten Replay-HAR (Aufnahme 2
 * aus dem automatischen Event-Driven Browser-Replay) nach dem LoadRunner Dual-Recording-Prinzip:
 *
 * 1. Paarung korrespondierender HTTP-Requests über (Method + normalisierter URL-Pfad).
 * 2. Erkennung dynamischer Request-Parameter (URL Query, Form-Data, JSON-Body, Request-Header),
 *    deren Wert sich zwischen Aufnahme 1 und Aufnahme 2 geändert hat.
 * 3. Rückverfolgung (Origin-Tracing) in die vorhergehenden Server-Responses von Aufnahme 1
 *    (inkl. Gegenprüfung in Aufnahme 2) und Synthese präziser Boundary- / JSONPath- / Header-Regeln.
 */

import { scanHarEntriesWithCatalogRules } from './correlation_rules_catalog.js';

function normalizeUrlPath(rawUrl) {
  if (!rawUrl) return '/';
  try {
    const u = new URL(rawUrl);
    return u.pathname.replace(/\/+/g, '/') || '/';
  } catch (_) {
    return String(rawUrl).split('?')[0];
  }
}

function parseQueryParams(rawUrl) {
  const map = new Map();
  if (!rawUrl) return map;
  try {
    const u = new URL(rawUrl);
    for (const [k, v] of u.searchParams.entries()) {
      if (k && v) map.set(k, v);
    }
  } catch (_) {}
  return map;
}

function parseFormEncoded(bodyStr) {
  const map = new Map();
  if (!bodyStr || typeof bodyStr !== 'string' || !bodyStr.includes('=')) return map;
  if (bodyStr.trim().startsWith('{') || bodyStr.trim().startsWith('<')) return map;
  try {
    const params = new URLSearchParams(bodyStr);
    for (const [k, v] of params.entries()) {
      if (k && v && v.length >= 4) map.set(k, v);
    }
  } catch (_) {}
  return map;
}

function flattenJson(obj, prefix = '', out = new Map()) {
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      flattenJson(v, path, out);
    } else if (typeof v === 'string' || typeof v === 'number') {
      const strVal = String(v);
      if (strVal.length >= 4) {
        out.set(path, strVal);
      }
    }
  }
  return out;
}

function deriveBoundariesAroundValue(text, value) {
  if (!text || !value) return null;
  const idx = text.indexOf(value);
  if (idx === -1) return null;

  const leftStart = Math.max(0, idx - 36);
  let lb = text.slice(leftStart, idx);
  // Auf sinnvolle Token-Grenze kürzen (z.B. ab name="...", value="...", "key":")
  const attrMatch = lb.match(/(name=["'][^"']+["'][^>]*value=["']|value=["']|["'][a-zA-Z0-9_.-]+["']\s*:\s*["']|[a-zA-Z0-9_.-]+=)$/i);
  if (attrMatch) {
    lb = attrMatch[0];
  } else if (lb.length > 18) {
    lb = lb.slice(-18);
  }

  const afterIdx = idx + value.length;
  let rb = text.slice(afterIdx, Math.min(text.length, afterIdx + 12));
  const rbQuote = rb.match(/^([&"'<>\s,;}\]])/);
  if (rbQuote) {
    rb = rbQuote[1];
  } else if (rb.length > 6) {
    rb = rb.slice(0, 6);
  }

  if (!lb) return null;
  return { leftBoundary: lb, rightBoundary: rb || '"' };
}

/**
 * Analysiert Primär-HAR-Entries und optionale Replay-HAR-Entries und liefert eine kombinierte
 * Liste erkannter Korrelationsregeln (Dual-HAR Diff + LoadRunner Enterprise Katalog + Eigene Regeln).
 */
export function analyzeDualHarCorrelations(primaryEntries = [], replayEntries = [], existingCorrelations = []) {
  const results = [...(existingCorrelations || [])];
  const seenVars = new Set(results.map(r => (r.var_name || '').toLowerCase()));

  // 1. LoadRunner Enterprise Katalog & Eigene Regeln auf Primär-HAR anwenden
  const catalogCorrs = scanHarEntriesWithCatalogRules(primaryEntries, results);
  for (const cc of catalogCorrs) {
    const vKey = (cc.var_name || '').toLowerCase();
    if (!seenVars.has(vKey)) {
      seenVars.add(vKey);
      results.push(cc);
    }
  }

  if (!Array.isArray(replayEntries) || replayEntries.length === 0) {
    return results;
  }

  // 2. Dual-HAR Differential-Analyse (Primary vs. Replay)
  // Gruppiere Replay-Entries nach (method + path) in Reihenfolge
  const replayBuckets = new Map();
  for (const re of replayEntries) {
    const key = `${(re.method || 'GET').toUpperCase()} ${normalizeUrlPath(re.url)}`;
    if (!replayBuckets.has(key)) replayBuckets.set(key, []);
    replayBuckets.get(key).push(re);
  }

  const bucketCursor = new Map();
  const pairedEntries = [];

  for (let i = 0; i < primaryEntries.length; i++) {
    const pe = primaryEntries[i];
    const key = `${(pe.method || 'GET').toUpperCase()} ${normalizeUrlPath(pe.url)}`;
    const bucket = replayBuckets.get(key) || [];
    const cur = bucketCursor.get(key) || 0;
    if (cur < bucket.length) {
      pairedEntries.push({ primary: pe, replay: bucket[cur], primaryIndex: i });
      bucketCursor.set(key, cur + 1);
    }
  }

  // Suche in gepaarten Requests nach geänderten Werten (Query, Form, JSON, Header)
  for (const pair of pairedEntries) {
    const { primary, replay, primaryIndex } = pair;
    if (primaryIndex === 0) continue; // Erster Request kann keine vorhergehende Response als Quelle haben

    const candidates = [];

    // a) Query-Parameter vergleichen
    const q1 = parseQueryParams(primary.url);
    const q2 = parseQueryParams(replay.url);
    for (const [k, v1] of q1.entries()) {
      const v2 = q2.get(k);
      if (v2 && v1 !== v2 && v1.length >= 4) {
        candidates.push({ key: k, val1: v1, val2: v2, location: `query:${k}` });
      }
    }

    // b) Form-Body vergleichen
    const f1 = parseFormEncoded(primary.post_data || '');
    const f2 = parseFormEncoded(replay.post_data || '');
    for (const [k, v1] of f1.entries()) {
      const v2 = f2.get(k);
      if (v2 && v1 !== v2 && v1.length >= 4) {
        candidates.push({ key: k, val1: v1, val2: v2, location: `form:${k}` });
      }
    }

    // c) JSON-Body vergleichen
    try {
      if ((primary.post_data || '').trim().startsWith('{') && (replay.post_data || '').trim().startsWith('{')) {
        const j1 = flattenJson(JSON.parse(primary.post_data));
        const j2 = flattenJson(JSON.parse(replay.post_data));
        for (const [pathKey, v1] of j1.entries()) {
          const v2 = j2.get(pathKey);
          if (v2 && v1 !== v2 && v1.length >= 4) {
            candidates.push({ key: pathKey, val1: v1, val2: v2, location: `json:${pathKey}` });
          }
        }
      }
    } catch (_) {}

    // d) Request-Header vergleichen (z.B. Authorization, X-CSRF-Token)
    const hMap1 = new Map((primary.request_headers || []).map(h => [(h.name || '').toLowerCase(), h.value || '']));
    const hMap2 = new Map((replay.request_headers || []).map(h => [(h.name || '').toLowerCase(), h.value || '']));
    const ignoreHeaders = new Set(['cookie', 'user-agent', 'accept', 'accept-encoding', 'accept-language', 'content-length', 'date', 'if-none-match', 'if-modified-since']);
    for (const [hKey, v1] of hMap1.entries()) {
      if (ignoreHeaders.has(hKey)) continue;
      const v2 = hMap2.get(hKey);
      if (v2 && v1 !== v2 && v1.length >= 6) {
        const cleanV1 = v1.replace(/^Bearer\s+/i, '').trim();
        const cleanV2 = v2.replace(/^Bearer\s+/i, '').trim();
        if (cleanV1.length >= 6 && cleanV1 !== cleanV2) {
          candidates.push({ key: hKey, val1: cleanV1, val2: cleanV2, location: `header:${hKey}` });
        }
      }
    }

    // Für jeden geänderten Parameter: Suche in früheren Responses (0 .. primaryIndex - 1), wo val1 geliefert wurde
    for (const cand of candidates) {
      const cleanVar = cand.key.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+/, '').toLowerCase() || 'dyn_param';
      if (seenVars.has(cleanVar)) continue;

      for (let srcIdx = 0; srcIdx < primaryIndex; srcIdx++) {
        const srcEntry = primaryEntries[srcIdx];
        const resBody = srcEntry.response_body || srcEntry.response?.content?.text || '';
        const resHeaders = srcEntry.response_headers || srcEntry.response?.headers || [];

        let extractorType = null;
        let extractPath = '';
        let leftBoundary = '';
        let rightBoundary = '';

        // 1. Prüfe Response Header
        const matchedHeader = resHeaders.find(h => (h.value || '').includes(cand.val1));
        if (matchedHeader && (matchedHeader.name || '').toLowerCase() !== 'set-cookie') {
          extractorType = 'header';
          extractPath = matchedHeader.name;
        } else if (resBody && resBody.includes(cand.val1)) {
          // 2. Prüfe JSON-Response
          let foundJson = false;
          if (resBody.trim().startsWith('{')) {
            try {
              const flatRes = flattenJson(JSON.parse(resBody));
              for (const [jPath, jVal] of flatRes.entries()) {
                if (jVal === cand.val1) {
                  extractorType = 'json_body';
                  extractPath = jPath;
                  foundJson = true;
                  break;
                }
              }
            } catch (_) {}
          }
          // 3. Fallback: Boundary-Extraktor (LB/RB) aus dem Response-Text ableiten
          if (!foundJson) {
            const bounds = deriveBoundariesAroundValue(resBody, cand.val1);
            if (bounds) {
              extractorType = 'boundary';
              leftBoundary = bounds.leftBoundary;
              rightBoundary = bounds.rightBoundary;
              extractPath = `${leftBoundary}...${rightBoundary}`;
            }
          }
        }

        if (extractorType) {
          seenVars.add(cleanVar);
          results.push({
            id: `dual_diff_${cleanVar}_${srcEntry.id}`,
            vendor: 'dual_har_diff',
            token_name: `${cand.key} (Dual-HAR Diff)`,
            var_name: cleanVar,
            extractor_type: extractorType,
            extract_path: extractPath,
            left_boundary: leftBoundary,
            right_boundary: rightBoundary,
            source_entry_id: srcEntry.id,
            source_url: srcEntry.path || srcEntry.url,
            target_entry_ids: [primary.id],
            target_url: primary.path || primary.url,
            exact_value: cand.val1,
            replay_value: cand.val2,
            value_sample: cand.val1.length > 36 ? `${cand.val1.slice(0, 33)}...` : cand.val1,
            locations: [cand.location],
            auto_apply: true,
            is_dual_diff: true
          });
          break;
        }
      }
    }
  }

  return results;
}

