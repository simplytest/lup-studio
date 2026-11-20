/**
 * request_collection_model.js
 * Datenmodell für "Request-Sammlungen" (Postman-fachliche Request-Werkbank).
 *
 * Eine Request-Sammlung ist eine eigenständige Workspace-Entität (Datei
 * `<name>.requests.json`, Bucket `requests/`). Sie hält eine Liste sofort
 * ausführbarer HTTP-Requests (inkl. Testdaten-Verknüpfung). Requests können
 * "auf den Stapel gelegt" und anschließend zu einem Flow (.flow.json)
 * promoviert werden.
 *
 * Läuft DOM-frei im Browser und unter Node.js.
 */

export const REQUEST_COLLECTION_KIND = 'luprunner.request_collection';
export const REQUEST_COLLECTION_VERSION = 1;
export const REQUEST_COLLECTION_EXTENSION = '.requests.json';

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
export const BODY_TYPES = ['none', 'json', 'form', 'raw'];

export function generateRequestId() {
  return `req_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

/** Leerer Request (Methode, URL, Header, Cookies, Body, Testdaten-Verknüpfung, Erwartung). */
export function createEmptyRequest(index = 0) {
  return {
    id: generateRequestId(),
    name: `Request ${index + 1}`,
    method: 'GET',
    url: '',
    headers: [{ key: 'Accept', value: 'application/json', enabled: true }],
    query: [],
    cookies: [],
    body: '',
    body_type: 'none',
    testdata_ref: '',
    variables: [],
    extract: [],
    expect: { status: 200 },
    stacked: false,
    last_result: null
  };
}

/**
 * Gemeinsame (sammlungsweite) Werte: Header, Cookies, Query-Parameter und
 * Variablen, die alle Requests erben können (z. B. `Authorization: Bearer {{ token }}`).
 * Request-eigene Werte mit gleichem Key haben bei der Ausführung Vorrang.
 */
export function createEmptyShared() {
  return { headers: [], cookies: [], query: [], variables: [] };
}

export function createEmptyRequestCollection(name = 'Neue Sammlung') {
  return {
    kind: REQUEST_COLLECTION_KIND,
    version: REQUEST_COLLECTION_VERSION,
    meta: {
      name: (name || 'Neue Sammlung').replace(/\.requests(\.json)?$/i, ''),
      description: '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    },
    defaults: { base_url: '', timeout_ms: 15000 },
    shared: createEmptyShared(),
    requests: []
  };
}

/** Tolerantes Parsen: liefert immer eine gültige Sammlung. */
export function parseRequestCollection(content) {
  let raw = content;
  if (typeof content === 'string') {
    try {
      raw = JSON.parse(content);
    } catch (e) {
      return createEmptyRequestCollection();
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyRequestCollection();
  }

  const base = createEmptyRequestCollection(raw?.meta?.name || 'Neue Sammlung');
  if (raw.meta && typeof raw.meta === 'object') base.meta = { ...base.meta, ...raw.meta };
  if (raw.defaults && typeof raw.defaults === 'object') base.defaults = { ...base.defaults, ...raw.defaults };
  if (raw.shared && typeof raw.shared === 'object') {
    const s = raw.shared;
    base.shared = {
      headers: Array.isArray(s.headers) ? s.headers : [],
      cookies: Array.isArray(s.cookies) ? s.cookies : [],
      query: Array.isArray(s.query) ? s.query : [],
      variables: Array.isArray(s.variables) ? s.variables : []
    };
  }

  const list = Array.isArray(raw.requests) ? raw.requests : [];
  base.requests = list.map((r) => {
    const req = { ...createEmptyRequest(0), ...(r || {}) };
    req.headers = Array.isArray(r?.headers) ? r.headers : [];
    req.query = Array.isArray(r?.query) ? r.query : [];
    req.cookies = Array.isArray(r?.cookies) ? r.cookies : [];
    req.variables = Array.isArray(r?.variables) ? r.variables : [];
    req.extract = Array.isArray(r?.extract) ? r.extract : [];
    req.expect = { ...{ status: 200 }, ...(r?.expect || {}) };
    return req;
  });
  return base;
}

export function serializeRequestCollection(collection) {
  const out = {
    ...collection,
    meta: { ...(collection?.meta || {}), updated_at: new Date().toISOString() }
  };
  return JSON.stringify(out, null, 2);
}

/** Header-Array (Werkbank) → Objekt (Flow-IR). */
export function headersArrayToObject(headers) {
  const obj = {};
  (headers || []).forEach((h) => {
    if (h && h.enabled !== false && h.key) obj[h.key] = h.value ?? '';
  });
  return obj;
}

/** Objekt (Flow-IR) → Header-Array (Werkbank). */
export function headersObjectToArray(headers) {
  return Object.entries(headers || {}).map(([key, value]) => ({ key, value, enabled: true }));
}

/** Cookie-Array (Werkbank) → Objekt (Flow-IR). */
export function cookiesArrayToObject(cookies) {
  const obj = {};
  (cookies || []).forEach((c) => {
    if (c && c.enabled !== false && c.key) obj[c.key] = c.value ?? '';
  });
  return obj;
}

/** Query-Array (Werkbank) → Objekt (Flow-IR). */
export function queryArrayToObject(query) {
  const obj = {};
  (query || []).forEach((param) => {
    if (param && param.enabled !== false && param.key) obj[param.key] = param.value ?? '';
  });
  return obj;
}

/**
 * Promoviert den aktuellen Stapel (alle Requests mit `stacked === true`)
 * zu einem Flow im Flow-Studio-Format (.flow.json).
 */
export function requestCollectionToFlow(collection, options = {}) {
  const flowName = (options.name || collection?.meta?.name || 'Request Flow')
    .replace(/\.flow(\.json)?$/i, '');

  const stacked = (collection?.requests || []).filter(
    (r) => r && r.stacked === true && (r.url || '').trim().length > 0
  );

  const shared = collection?.shared || {};

  const nodes = stacked.map((r, idx) => ({
    id: `n_http_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    type: 'http.request',
    name: r.name || `${(r.method || 'GET').toUpperCase()} ${r.url}`,
    config: {
      method: (r.method || 'GET').toUpperCase(),
      url: r.url,
      headers: { ...headersArrayToObject(shared.headers), ...headersArrayToObject(r.headers) },
      query: { ...queryArrayToObject(shared.query), ...queryArrayToObject(r.query) },
      cookies: { ...cookiesArrayToObject(shared.cookies), ...cookiesArrayToObject(r.cookies) },
      body: { type: r.body_type && r.body_type !== 'none' ? r.body_type : 'none', content: r.body || '' },
      extract: Array.isArray(r.extract) ? r.extract : [],
      checks: [{ type: 'status', op: 'eq', value: Number(r?.expect?.status ?? 200), on_fail: 'continue' }]
    },
    position: { x: 80, y: 80 + idx * 150 },
    wires: [[]]
  }));

  return {
    version: '1.0',
    meta: {
      name: flowName,
      description: 'Aus Request-Sammlung generiert',
      created: new Date().toISOString()
    },
    config: {
      baseUrl: collection?.defaults?.base_url || 'https://example.com',
      iterations: 1,
      vus: 1,
      duration: '10s'
    },
    sections: { init: [], action: nodes, finish: [] }
  };
}

/** Zählt die Requests, die aktuell auf dem Stapel liegen. */
export function countStackedRequests(collection) {
  return (collection?.requests || []).filter((r) => r && r.stacked === true).length;
}

/** Ersetzt `{{ key }}`-Platzhalter durch die verknüpften Testdaten-Variablen. */
export function applyVariables(text, variables) {
  if (text === null || text === undefined) return text;
  return String(text).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key) => {
    const found = (variables || []).find((v) => v && v.key === key);
    return found ? String(found.value ?? '') : match;
  });
}

/** Baut den Payload für den Live-Einzellauf (Feld-Struktur für den lokalen Agenten). */
export function buildExecutionPayload(request, shared = null) {
  // Variablen: Request-eigene Variablen haben Vorrang vor den Sammlungs-Variablen.
  const vars = [...(request?.variables || []), ...(shared?.variables || [])];

  const headers = {};
  const applyHeaders = (list) => {
    (list || []).forEach((h) => {
      if (h && h.enabled !== false && h.key) {
        headers[applyVariables(h.key, vars)] = applyVariables(h.value, vars);
      }
    });
  };
  // Sammlungs-Header zuerst, Request-Header danach (überschreiben gleiche Keys).
  applyHeaders(shared?.headers);
  applyHeaders(request?.headers);

  const hasBody = request?.body_type && request.body_type !== 'none';
  // Content-Type automatisch aus dem Body-Typ ableiten (Postman-Verhalten),
  // sofern kein eigener Content-Type-Header gesetzt ist.
  if (hasBody && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
    if (request.body_type === 'json') headers['Content-Type'] = 'application/json';
    else if (request.body_type === 'form') headers['Content-Type'] = 'application/x-www-form-urlencoded';
    else headers['Content-Type'] = 'text/plain';
  }

  // Cookies als Cookie-Header mitsenden (Postman-Verhalten), sofern kein
  // eigener Cookie-Header gesetzt ist. Sammlung + Request (Request überschreibt Keys).
  const cookieMap = new Map();
  const applyCookies = (list) => {
    (list || []).forEach((c) => { if (c && c.enabled !== false && c.key) cookieMap.set(c.key, c.value ?? ''); });
  };
  applyCookies(shared?.cookies);
  applyCookies(request?.cookies);
  if (cookieMap.size > 0 && !Object.keys(headers).some((k) => k.toLowerCase() === 'cookie')) {
    headers['Cookie'] = [...cookieMap.entries()]
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('; ');
  }

  let url = applyVariables(request?.url || '', vars).trim();
  // Query: Sammlung + Request (Request überschreibt gleiche Keys).
  const queryMap = new Map();
  const applyQuery = (list) => {
    (list || []).forEach((p) => { if (p && p.enabled !== false && p.key) queryMap.set(p.key, p.value ?? ''); });
  };
  applyQuery(shared?.query);
  applyQuery(request?.query);
  const query = [...queryMap.entries()]
    .map(([k, v]) => `${encodeURIComponent(applyVariables(k, vars))}=${encodeURIComponent(applyVariables(v, vars))}`);
  if (query.length) {
    const hashIndex = url.indexOf('#');
    const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
    const baseUrl = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
    url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}${query.join('&')}${hash}`;
  }

  return {
    method: (request?.method || 'GET').toUpperCase(),
    url,
    headers,
    body: hasBody ? applyVariables(request?.body || '', vars) : null
  };
}

/**
 * Ermittelt den JSON-Pfad (Punkt-Notation) des ersten Wertes im JSON-Body,
 * der den markierten Text enthält. Liefert `null`, wenn der Body kein JSON
 * ist oder der Text nicht gefunden wurde.
 * Beispiel: `{"access_token":"abc"}` + Auswahl `abc` → `"access_token"`.
 */
export function detectJsonPath(jsonBody, selectedText) {
  if (!selectedText) return null;
  let parsed;
  try { parsed = JSON.parse(jsonBody); } catch (_) { return null; }
  let found = null;
  const walk = (node, path) => {
    if (found !== null) return;
    if (typeof node === 'string') {
      if (node.includes(selectedText)) found = path.join('.');
    } else if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, [...path, i]));
    } else if (node && typeof node === 'object') {
      Object.entries(node).forEach(([k, v]) => walk(v, [...path, k]));
    }
  };
  walk(parsed, []);
  return found;
}
