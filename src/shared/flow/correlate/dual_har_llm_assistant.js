import { queryLlm } from './llm_client.js';
import { listDateFormatPresets, matchesDateFormat, isDefaultPreset } from '../expr/date_formats.js';

const DYNAMIC_MARKER = '__DYNAMIC_VALUE__';
const SENSITIVE_FIELD_PATTERN = /(authorization|password|passwd|secret|cookie|session|token|csrf|api[_-]?key|credential|private[_-]?key)/i;

function entryById(entries, id) {
  return (entries || []).find(entry => String(entry.id) === String(id));
}

function responseBody(entry) {
  return entry?.response_body || entry?.response?.content?.text || '';
}

function responseHeaders(entry) {
  return entry?.response_headers || entry?.response?.headers || [];
}

function headerStripPrefix(entry, name) {
  const header = responseHeaders(entry).find(item =>
    (item.name || '').toLowerCase() === String(name || '').toLowerCase()
  );
  return /^Bearer\s+/i.test(header?.value || '') ? 'Bearer ' : '';
}

function shannonEntropy(value) {
  const counts = new Map();
  for (const character of value) counts.set(character, (counts.get(character) || 0) + 1);
  return [...counts.values()].reduce((entropy, count) => {
    const probability = count / value.length;
    return entropy - probability * Math.log2(probability);
  }, 0);
}

function redactSensitiveText(text) {
  return String(text || '')
    .replace(
      /(["']?)(authorization|password|passwd|secret|cookie|session|token|csrf|api[_-]?key|credential|private[_-]?key)(["']?\s*:\s*["'])(?!__DYNAMIC_VALUE__)[^"']*(["'])/gi,
      '$1$2$3[REDACTED]$4'
    )
    .replace(
      /\b(authorization|password|passwd|secret|cookie|session|token|csrf|api[_-]?key|credential)\b\s*([=:]\s*)["']?[^&;\s"'<>]+/gi,
      '$1$2[REDACTED]'
    )
    .replace(
      /<(authorization|password|passwd|secret|cookie|session|token|csrf|api[_-]?key|credential|private[_-]?key)[^>]*>[^<]*<\/\1>/gi,
      '<$1>[REDACTED]</$1>'
    )
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]{8,}/gi, `$1${DYNAMIC_MARKER}`)
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_TOKEN]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, '[REDACTED_ID]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/[A-Za-z0-9._~+/-]{20,}={0,2}/g, value =>
      shannonEntropy(value) >= 3.7
        ? '[REDACTED_OPAQUE_VALUE]'
        : value
    );
}

function redactStructuredBody(text) {
  const raw = String(text || '');
  try {
    const parsed = JSON.parse(raw);
    const redact = value => {
      if (Array.isArray(value)) return value.map(redact);
      if (!value || typeof value !== 'object') return value;
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [
        key,
        SENSITIVE_FIELD_PATTERN.test(key) ? '[REDACTED]' : redact(child)
      ]));
    };
    return JSON.stringify(redact(parsed));
  } catch (_) {
    return redactSensitiveText(raw);
  }
}

function responseSnippet(entry, values) {
  let body = redactStructuredBody(responseBody(entry));
  for (const value of [...values].filter(Boolean).sort((a, b) => b.length - a.length)) {
    body = body.split(value).join(DYNAMIC_MARKER);
  }
  body = redactSensitiveText(body);

  const markerIndex = body.indexOf(DYNAMIC_MARKER);
  if (markerIndex >= 0) {
    const start = Math.max(0, markerIndex - 350);
    return body.slice(start, Math.min(body.length, markerIndex + DYNAMIC_MARKER.length + 350));
  }
  return body.slice(0, 700);
}

function safePath(rawUrl) {
  try {
    return new URL(rawUrl).pathname;
  } catch (_) {
    return String(rawUrl || '').split('?')[0];
  }
}

function sourceContext(entry, values) {
  if (!entry) return null;
  const headers = responseHeaders(entry)
    .filter(header => !SENSITIVE_FIELD_PATTERN.test(header.name || ''))
    .slice(0, 12)
    .map(header => {
      let value = String(header.value || '');
      for (const candidate of values.filter(Boolean)) {
        value = value.split(candidate).join(DYNAMIC_MARKER);
      }
      return `${header.name}: ${redactSensitiveText(value).slice(0, 160)}`;
    });

  return {
    request: `${entry.method || 'GET'} ${safePath(entry.url || entry.path)}`,
    status: entry.status || entry.response?.status || null,
    headers,
    body: responseSnippet(entry, values)
  };
}

function normalizeValue(value) {
  return String(value || '').replace(/^Bearer\s+/i, '').trim();
}

function readJsonPath(body, path) {
  try {
    let value = JSON.parse(body);
    const cleanPath = String(path || '').replace(/^\$\.?/, '');
    const segments = cleanPath.split(/\.|\[(\d+)\]/).filter(Boolean);
    for (const segment of segments) value = value?.[segment];
    return value === undefined || value === null ? '' : String(value);
  } catch (_) {
    return '';
  }
}

function applyExtractor(entry, suggestion) {
  if (suggestion.type === 'header') {
    const header = responseHeaders(entry).find(item =>
      (item.name || '').toLowerCase() === String(suggestion.name || '').toLowerCase()
    );
    return normalizeValue(header?.value);
  }

  const body = responseBody(entry);
  if (suggestion.type === 'jsonpath') return readJsonPath(body, suggestion.path);
  if (suggestion.type === 'boundary') {
    const left = String(suggestion.left || '');
    const right = String(suggestion.right || '');
    const leftIndex = body.indexOf(left);
    if (!left || leftIndex < 0) return '';
    const valueStart = leftIndex + left.length;
    const rightIndex = right ? body.indexOf(right, valueStart) : body.length;
    return rightIndex < 0 ? '' : body.slice(valueStart, rightIndex);
  }
  return '';
}

function readRequestValue(entry, location) {
  const [kind, key] = String(location || '').split(/:(.+)/, 2);
  if (!key) return '';
  if (kind === 'query') {
    try {
      return normalizeValue(new URL(entry.url).searchParams.get(key));
    } catch (_) {
      return '';
    }
  }
  if (kind === 'form') {
    return normalizeValue(new URLSearchParams(entry.post_data || '').get(key));
  }
  if (kind === 'json') {
    return normalizeValue(readJsonPath(entry.post_data || '', key));
  }
  if (kind === 'header') {
    const header = (entry.request_headers || []).find(item =>
      (item.name || '').toLowerCase() === key.toLowerCase()
    );
    return normalizeValue(header?.value);
  }
  return '';
}

export function detectProducerForValue(value, priorEntries) {
  const normalized = normalizeValue(value);
  if (!normalized || priorEntries?.length === 0) return null;
  for (const entry of priorEntries) {
    // Response-Header
    const headerMatch = responseHeaders(entry).find(item =>
      normalizeValue(item.value) === normalized
    );
    if (headerMatch) {
      return { entry, type: 'header', name: headerMatch.name };
    }
    // Response-Body (JSON)
    const body = responseBody(entry);
    if (body && body.indexOf(normalized) >= 0) {
      // Versuche JSONPath-Ableitung, falls JSON
      try {
        const parsed = JSON.parse(body);
        const path = findJsonPath(parsed, normalized);
        if (path) return { entry, type: 'jsonpath', path };
      } catch (_) { /* non-JSON, boundary unten */ }
      // Boundary: linke/rechte Grenze um den Wert
      const idx = body.indexOf(normalized);
      const leftStart = Math.max(0, idx - 24);
      const rightEnd = Math.min(body.length, idx + normalized.length + 24);
      return {
        entry,
        type: 'boundary',
        left: body.slice(leftStart, idx),
        right: body.slice(idx + normalized.length, rightEnd)
      };
    }
  }
  return null;
}

function findJsonPath(obj, target, path = '$') {
  if (obj === null || obj === undefined) return '';
  if (typeof obj === 'string' || typeof obj === 'number' || typeof obj === 'boolean') {
    return String(obj) === String(target) ? path : '';
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const found = findJsonPath(obj[i], target, `${path}[${i}]`);
      if (found) return found;
    }
    return '';
  }
  if (typeof obj === 'object') {
    for (const [key, value] of Object.entries(obj)) {
      const found = findJsonPath(value, target, `${path}.${key}`);
      if (found) return found;
    }
  }
  return '';
}

/**
 * Einstein-Vorschlag für eine manuell aus dem Diff ausgewählte Extraktion.
 * Scannt vorherige Responses nach dem Wert und schlägt Extraktor/Producer vor.
 * Erkennt zudem client-generierte Datumsfelder ohne Producer.
 */
export async function suggestManualExtractionWithOllama({
  value,
  consumerRequest,   // { method, url, location }
  priorEntries = [],
  endpoint,
  model,
  temperature,
  timeoutSeconds
}) {
  const normalized = normalizeValue(value);
  if (!normalized) {
    return { valid: false, reason: 'Kein Wert ausgewählt.' };
  }

  // Vorab-Detektion des Producers (ohne LLM), damit der Nutzer sofort etwas sieht.
  const producer = detectProducerForValue(normalized, priorEntries);
  const isDateLike = /^\d{4}-\d{2}-\d{2}|^\d{10,13}$/.test(normalized);
  const availableFormats = listDateFormatPresets();

  const context = {
    value: redactSensitiveText(normalized).slice(0, 200),
    consumer: {
      request: `${consumerRequest?.method || 'GET'} ${safePath(consumerRequest?.url || '')}`,
      location: consumerRequest?.location || ''
    },
    producer: producer ? {
      request: `${producer.entry.method || 'GET'} ${safePath(producer.entry.url || producer.entry.path || '')}`,
      type: producer.type,
      path: producer.path || '',
      name: producer.name || '',
      left: (producer.left || '').slice(0, 80),
      right: (producer.right || '').slice(0, 80)
    } : null,
    is_date_like: isDateLike
  };

  const prompt = [
    'You are an HTTP load-test correlation expert. The user selected a value from a request/response diff and wants to correlate it manually.',
    'Decide: (a) is this a client-generated date/time value with NO server producer? If yes, return type "date" and the best matching date_format from availableFormats. (b) Otherwise propose the most robust extractor (jsonpath > header > boundary) from the detected producer.',
    'Known correlation values are replaced with __DYNAMIC_VALUE__. Do not invent literal values.',
    'Return only JSON: {"type":"jsonpath|header|boundary|date|unsupported","path":"$.token","name":"X-Token","left":"prefix","right":"suffix","date_format":"iso","is_default":true,"producer_entry_index":-1,"confidence":0.0,"explanation":"short reason"}.',
    `availableFormats=${JSON.stringify(availableFormats)}`,
    JSON.stringify(context)
  ].join('\n\n');

  const response = await queryLlm(prompt, {
    temperature: temperature ?? 0.1,
    timeoutSeconds: timeoutSeconds || 60
  });

  let suggestion;
  try {
    const clean = String(response.text || '')
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/i, '')
      .trim();
    suggestion = JSON.parse(clean);
  } catch (_) {
    return {
      valid: false,
      reason: 'Das LLM lieferte kein interpretierbares JSON.',
      producer
    };
  }

  const type = suggestion?.type;
  if (type === 'date') {
    const proposed = String(suggestion.date_format || '');
    const valueMatches = proposed && (isDefaultPreset(proposed) || proposed.startsWith('custom:'))
      ? matchesDateFormat(normalized, proposed)
      : false;
    return {
      valid: valueMatches,
      is_date_field: true,
      date_format: valueMatches ? proposed : null,
      is_default_format: valueMatches ? isDefaultPreset(proposed) : false,
      reason: suggestion.explanation || (valueMatches ? '' : 'Vorgeschlagenes Format passt nicht zum Wert.'),
      confidence: Math.max(0, Math.min(1, Number(suggestion.confidence) || 0)),
      model: response.model,
      producer: null
    };
  }

  if (['jsonpath', 'header', 'boundary'].includes(type)) {
    const extractor = {
      type,
      path: suggestion.path || producer?.path || '',
      name: suggestion.name || producer?.name || '',
      left: suggestion.left || producer?.left || '',
      right: suggestion.right || producer?.right || ''
    };
    // Validieren: Extraktor muss den Wert aus dem Producer ziehen.
    let valid = false;
    let reason = suggestion.explanation || '';
    if (producer) {
      const extracted = applyExtractor(producer.entry, extractor);
      valid = normalizeValue(extracted) === normalized;
      if (!valid) reason = 'Der vorgeschlagene Extraktor liefert nicht den ausgewählten Wert.';
    } else {
      reason = reason || 'Kein Producer-Response mit diesem Wert gefunden – Wert könnte client-generiert sein.';
    }
    return {
      valid,
      producer_entry_id: producer?.entry?.id || null,
      extractor,
      reason,
      confidence: Math.max(0, Math.min(1, Number(suggestion.confidence) || 0)),
      model: response.model,
      producer
    };
  }

  return {
    valid: false,
    reason: suggestion?.explanation || 'Das LLM konnte keinen unterstützten Extraktor vorschlagen.',
    producer
  };
}

function parseSuggestions(text) {
  const clean = String(text || '')
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  const parsed = JSON.parse(clean);
  return Array.isArray(parsed) ? parsed : parsed.suggestions;
}

function validateSuggestion(correlation, suggestion, primaryEntries, replayEntries) {
  const source = entryById(primaryEntries, correlation.source_entry_id);
  const replaySource = entryById(replayEntries, correlation.replay_source_entry_id);
  const target = entryById(primaryEntries, correlation.target_entry_ids?.[0]);
  const replayTarget = entryById(replayEntries, correlation.replay_target_entry_ids?.[0]);
  if (!source || !replaySource || !target || !replayTarget) {
    return { valid: false, reason: 'Producer- oder Consumer-Request fehlt in einem der beiden Läufe.' };
  }

  const primaryValue = normalizeValue(correlation.exact_value);
  const replayValue = normalizeValue(correlation.replay_value);
  const extractedPrimary = applyExtractor(source, suggestion);
  const extractedReplay = applyExtractor(replaySource, suggestion);
  const location = correlation.locations?.[0];
  const targetPrimary = readRequestValue(target, location);
  const targetReplay = readRequestValue(replayTarget, location);

  if (extractedPrimary !== primaryValue || extractedReplay !== replayValue) {
    return { valid: false, reason: 'Der Extraktor liefert nicht exakt beide Laufwerte.' };
  }
  if (targetPrimary !== primaryValue || targetReplay !== replayValue) {
    return { valid: false, reason: 'Die dynamischen Werte stimmen nicht mit beiden Consumer-Requests überein.' };
  }
  return { valid: true };
}

export function validateDualHarExtractor(correlation, extractor, primaryEntries, replayEntries) {
  return validateSuggestion(correlation, extractor, primaryEntries, replayEntries);
}

export async function analyzeDualHarCorrelationsWithOllama({
  correlations = [],
  primaryEntries = [],
  replayEntries = [],
  endpoint,
  model,
  temperature,
  timeoutSeconds
}) {
  const dualCandidates = correlations
    .filter(item => item.is_dual_diff && item.verification_status === 'verified')
    .slice(0, 8);
  const dateCandidates = correlations
    .filter(item => item.is_date_field)
    .slice(0, 8);
  if (!dualCandidates.length && !dateCandidates.length) return [];

  const context = dualCandidates.map(item => {
    const primarySource = entryById(primaryEntries, item.source_entry_id);
    const replaySource = entryById(replayEntries, item.replay_source_entry_id);
    const primaryTarget = entryById(primaryEntries, item.target_entry_ids?.[0]);
    const replayTarget = entryById(replayEntries, item.replay_target_entry_ids?.[0]);
    const values = [normalizeValue(item.exact_value), normalizeValue(item.replay_value)];
    return {
      id: item.id,
      kind: 'correlation',
      variable: item.var_name,
      consumer: {
        location: item.locations?.[0] || '',
        primary: primaryTarget ? `${primaryTarget.method} ${safePath(primaryTarget.url)}` : '',
        replay: replayTarget ? `${replayTarget.method} ${safePath(replayTarget.url)}` : ''
      },
      producerPrimary: sourceContext(primarySource, [values[0]]),
      producerReplay: sourceContext(replaySource, [values[1]])
    };
  });

  const dateContext = dateCandidates.map(item => ({
    id: item.id,
    kind: 'date',
    variable: item.var_name,
    location: item.locations?.[0] || '',
    valuePrimary: item.exact_value,
    valueReplay: item.replay_value || '',
    detectedFormat: item.date_format,
    detectedIsDefault: !!item.is_default_format,
    consumer: item.target_url || ''
  }));

  const prompt = [
    'You are an HTTP load-test correlation expert. Analyze the provided candidates.',
    'For candidates with kind "correlation": choose a robust extractor using the same rule for both runs. Prefer JSONPath for JSON, a named response header, then stable boundaries.',
    'For candidates with kind "date": these are client-generated date/time values that were NOT produced by any preceding response. Decide whether the value is really a date/time (not an identifier) and pick the best matching format id from availableFormats. If it is not a date, return type "unsupported".',
    'Known correlation values are replaced with __DYNAMIC_VALUE__. Do not infer or invent literal values.',
    'Return only JSON: {"suggestions":[{"id":"candidate id","type":"jsonpath|header|boundary|date|unsupported","path":"$.token","name":"X-Token","left":"prefix","right":"suffix","date_format":"iso","is_default":true,"confidence":0.0,"explanation":"short reason"}]}.',
    'Return one suggestion per candidate.',
    `availableFormats=${JSON.stringify(listDateFormatPresets())}`,
    JSON.stringify([...context, ...dateContext])
  ].join('\n\n');

  const response = await queryLlm(prompt, {
    temperature: temperature ?? 0.1,
    timeoutSeconds: timeoutSeconds || 60
  });
  const suggestions = parseSuggestions(response.text);
  if (!Array.isArray(suggestions)) throw new Error('Das LLM lieferte keine Vorschlagsliste.');

  const dualResults = dualCandidates.map(correlation => {
    const suggestion = suggestions.find(item => String(item.id) === String(correlation.id));
    if (!suggestion || !['jsonpath', 'header', 'boundary'].includes(suggestion.type)) {
      return {
        id: correlation.id,
        valid: false,
        reason: suggestion?.explanation || 'Das LLM konnte keinen unterstützten Extraktor vorschlagen.'
      };
    }
    const validation = validateSuggestion(
      correlation,
      suggestion,
      primaryEntries,
      replayEntries
    );
    return {
      id: correlation.id,
      valid: validation.valid,
      reason: validation.reason || suggestion.explanation || '',
      confidence: Math.max(0, Math.min(1, Number(suggestion.confidence) || 0)),
      model: response.model,
      extractor: validation.valid ? {
        type: suggestion.type,
        path: suggestion.path || '',
        name: suggestion.name || '',
        strip_prefix: suggestion.type === 'header' ? headerStripPrefix(
          entryById(primaryEntries, correlation.source_entry_id),
          suggestion.name
        ) : '',
        left: suggestion.left || '',
        right: suggestion.right || ''
      } : null
    };
  });

  const dateResults = dateCandidates.map(correlation => {
    const suggestion = suggestions.find(item => String(item.id) === String(correlation.id));
    if (!suggestion || suggestion.type !== 'date') {
      return {
        id: correlation.id,
        is_date_field: true,
        valid: false,
        reason: suggestion?.explanation || 'Das LLM konnte den Wert nicht als Datum bestätigen.'
      };
    }
    // Vorgeschlagenes Format nur übernehmen, wenn der Aufnahmewert tatsächlich dazu passt.
    const proposed = String(suggestion.date_format || '');
    const valueMatchesProposed = proposed && (isDefaultPreset(proposed) || proposed.startsWith('custom:'))
      ? matchesDateFormat(correlation.exact_value, proposed)
      : false;
    const dateFormat = valueMatchesProposed ? proposed : correlation.date_format;
    return {
      id: correlation.id,
      is_date_field: true,
      valid: true,
      reason: suggestion.explanation || '',
      confidence: Math.max(0, Math.min(1, Number(suggestion.confidence) || 0)),
      model: response.model,
      date_format: dateFormat,
      is_default_format: isDefaultPreset(dateFormat),
      detected_format: correlation.date_format
    };
  });

  return [...dualResults, ...dateResults];
}
