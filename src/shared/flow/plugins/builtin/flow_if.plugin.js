/**
 * flow_if.plugin.js
 * Verzweigung (Wenn / Sonst) mit then- und else-Slots.
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';
import { conditionToJs } from '../../expr/expr_k6.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'flow.if',
  version: '1.0.0',
  category: 'flow',
  kind: 'container',
  title: 'Wenn / Sonst',
  description: 'Verzweigt den Flow basierend auf Bedingungen (If / Else).',
  icon: 'git-branch',
  slots: [
    { id: 'then', label: 'Dann (Wahr)' },
    { id: 'else', label: 'Sonst (Falsch)' }
  ],
  configSchema: {
    type: 'object',
    properties: {
      condition: { type: 'object', title: 'Bedingung' }
    }
  },
  defaults: () => ({
    condition: { all: [{ left: '{{ last.status }}', op: 'eq', right: '200' }] }
  }),
  summary: (c) => ({
    title: 'Wenn / Sonst',
    badges: [{ icon: 'git-branch', label: 'Verzweigung' }]
  }),
  compileK6(node, ctx) {
    const condJs = conditionToJs(node.config?.condition);
    ctx.block(`if (${condJs}) {`, () => {
      ctx.slot('then');
    }, '} else {');
    ctx.block('', () => {
      ctx.slot('else');
    }, '}');
  }
});
