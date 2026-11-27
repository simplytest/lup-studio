/**
 * flow_step_runner_body.mjs
 * Node-Helfer für BDD-/Unit-Tests des Live-Step-Runners (flow_step_runner.js).
 *
 * Stubbt fetch & localStorage und führt einen Flow bis zum Zielknoten aus.
 * Der tatsächlich gesendete Request-Payload wird zurückgegeben, sodass Tests
 * prüfen können, ob der Body korrekt aus dem kanonischen Feld `body.content`
 * (bzw. Legacy `body.json`/`body.raw`) aufgebaut wird.
 *
 * Eingabe:  { flow, vars?, targetNodeId? }
 * Ausgabe:  { ok: true, captured, executed_count }
 */

import { executeFlowUpToNode } from '../../src/shared/flow/runtime/flow_step_runner.js';

globalThis.localStorage = {
  getItem: () => 'test-token',
  setItem: () => {},
  removeItem: () => {},
};

let runtimeSpec = {};
const capturedRequests = [];
const callbackEvents = [];

globalThis.fetch = async (url, opts) => {
  const requestIndex = capturedRequests.length;
  capturedRequests.push({ url, payload: JSON.parse(opts.body) });
  const response = runtimeSpec.responses?.[requestIndex] || {};
  return {
    ok: true,
    status: 200,
    json: async () => ({
      status_code: response.status_code ?? 200,
      status_text: response.status_text ?? 'OK',
      headers: { 'content-type': 'application/json' },
      body: response.body ?? '{"ok":true}',
      duration_ms: 12,
      url,
      error: null,
    }),
  };
};

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf-8');
}

readStdin()
  .then(async (raw) => {
    const spec = raw.trim() ? JSON.parse(raw) : {};
    runtimeSpec = spec;
    const result = await executeFlowUpToNode(
      spec.flow,
      spec.targetNodeId ?? null,
      'action',
      spec.vars || {},
      (node, index, total, event = {}) => {
        callbackEvents.push({
          nodeId: node.id,
          index,
          total,
          status: event.status,
          success: event.success ?? null,
          executionStatusCode: event.execution?.response?.status_code ?? null,
        });
      }
    );
    process.stdout.write(JSON.stringify({
      ok: true,
      captured: capturedRequests.at(-1) ?? null,
      captured_requests: capturedRequests,
      executed_count: result.executedCount,
      callback_events: callbackEvents,
    }));
  })
  .catch((err) => {
    const message = err && err.message ? err.message : String(err);
    process.stdout.write(JSON.stringify({
      ok: false,
      error: message,
      captured: capturedRequests.at(-1) ?? null,
      captured_requests: capturedRequests,
    }));
  });
