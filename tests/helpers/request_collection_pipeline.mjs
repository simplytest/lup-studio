/**
 * request_collection_pipeline.mjs
 * Node-Helfer für die BDD-Tests der Request-Sammlung (request_collection_model.js).
 *
 * Liest eine Spezifikation als JSON von stdin und wendet die angeforderte
 * Operation auf das echte Shared-Modul an. Das Ergebnis wird als JSON nach
 * stdout geschrieben; das Skript beendet sich bewusst immer mit Exit-Code 0.
 *
 * Eingabe:  { op, collection?, request?, text?, variables? }
 * Ausgabe:  { ok: true, ... }  oder  { ok: false, error }
 */

import {
  parseRequestCollection,
  serializeRequestCollection,
  requestCollectionToFlow,
  countStackedRequests,
  buildExecutionPayload,
  applyVariables,
} from '../../src/shared/requests/request_collection_model.js';

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf-8');
}

function main(spec) {
  const op = spec.op;
  const collection = spec.raw_content !== undefined
    ? parseRequestCollection(spec.raw_content)
    : parseRequestCollection(spec.collection || {});

  if (op === 'tolerate') {
    return {
      ok: true,
      is_collection: collection?.kind === 'luprunner.request_collection',
      request_count: Array.isArray(collection.requests) ? collection.requests.length : -1,
    };
  }

  if (op === 'roundtrip') {
    const serialized = serializeRequestCollection(collection);
    const reparsed = parseRequestCollection(serialized);
    return {
      ok: true,
      requests: reparsed.requests.map((r) => ({
        id: r.id,
        name: r.name,
        method: r.method,
        url: r.url,
        stacked: r.stacked,
      })),
      has_updated_at: typeof reparsed.meta?.updated_at === 'string' && reparsed.meta.updated_at.length > 0,
    };
  }

  if (op === 'stack') {
    const flow = requestCollectionToFlow(collection);
    return {
      ok: true,
      stacked_count: countStackedRequests(collection),
      flow,
      node_count: (flow.sections?.action || []).length,
      node_types: (flow.sections?.action || []).map((n) => n.type),
      node_urls: (flow.sections?.action || []).map((n) => n.config?.url),
    };
  }

  if (op === 'payload') {
    return { ok: true, payload: buildExecutionPayload(spec.request || {}) };
  }

  if (op === 'variables') {
    return { ok: true, result: applyVariables(spec.text || '', spec.variables || []) };
  }

  return { ok: false, error: `Unbekannte Operation: ${op}` };
}

readStdin()
  .then((raw) => {
    const spec = raw.trim() ? JSON.parse(raw) : {};
    process.stdout.write(JSON.stringify(main(spec)));
  })
  .catch((err) => {
    const message = err && err.message ? err.message : String(err);
    process.stdout.write(JSON.stringify({ ok: false, error: message }));
  });
