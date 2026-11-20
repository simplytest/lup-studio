/**
 * compile_flow.mjs
 * Node-Helfer für die BDD-Tests des Flow-Compilers.
 *
 * Liest eine Flow-Spezifikation als JSON von stdin, durchläuft die echte
 * Flow-Studio-Pipeline (Plugin-Registry -> IR-Modell -> k6-Compiler) und
 * schreibt das Ergebnis als JSON nach stdout.
 *
 * Eingabe:  { name, variables, testdata, nodes: [{ node: {...}, target: {...} }] }
 * Ausgabe:  { ok: true, code }  oder  { ok: false, error }
 *
 * Das Skript beendet sich bewusst immer mit Exit-Code 0, damit Python das
 * strukturierte Ergebnis (inkl. erwarteter Kompilierfehler) auslesen kann.
 */

import { createEmptyFlow, insertNode } from '../../src/shared/flow/ir/ir_model.js';
import { registerBuiltinPlugins } from '../../src/shared/flow/plugins/index.js';
import { compileFlowToK6 } from '../../src/shared/flow/compile/k6_compiler.js';

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf-8');
}

async function main() {
  const raw = (await readStdin()).trim();
  const spec = raw ? JSON.parse(raw) : {};

  registerBuiltinPlugins();

  let flow = createEmptyFlow(spec.name || 'BDD_Flow');
  if (Array.isArray(spec.variables)) flow.variables = spec.variables;
  if (Array.isArray(spec.testdata)) flow.testdata = spec.testdata;

  for (const entry of spec.nodes || []) {
    flow = insertNode(flow, entry.node, entry.target || { section: 'action' });
  }

  const code = compileFlowToK6(flow);
  process.stdout.write(JSON.stringify({ ok: true, code }));
}

main().catch((err) => {
  const message = err && err.message ? err.message : String(err);
  process.stdout.write(JSON.stringify({ ok: false, error: message }));
});
