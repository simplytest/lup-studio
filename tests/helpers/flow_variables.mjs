import {
  replaceValueInSubsequentNodes,
  resolveFlowVariableMappings,
  undoNthReplacement
} from '../../src/shared/flow/ir/ir_model.js';

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf-8');
}

async function main() {
  const spec = JSON.parse((await readStdin()) || '{}');
  let result;

  if (spec.op === 'resolve-mappings') {
    result = { values: resolveFlowVariableMappings(spec.flow) };
  } else if (spec.op === 'undo') {
    const didUndo = undoNthReplacement(
      spec.node,
      spec.field_key,
      spec.var_name,
      spec.nth_index
    );
    result = { did_undo: didUndo, node: spec.node };
  } else if (spec.op === 'replace-subsequent') {
    const sourceNode = Object.values(spec.flow.sections || {})
      .flat()
      .find((node) => node.id === spec.source_id);
    const count = replaceValueInSubsequentNodes(
      spec.flow,
      sourceNode,
      spec.value,
      spec.var_name
    );
    result = { count, flow: spec.flow };
  } else {
    throw new Error(`Unsupported operation: ${spec.op}`);
  }

  process.stdout.write(JSON.stringify(result));
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
