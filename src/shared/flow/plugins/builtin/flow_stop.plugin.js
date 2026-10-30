/**
 * flow_stop.plugin.js
 * Beendet gezielt die aktuelle Iteration, den virtuellen Benutzer oder bricht den Test ab.
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'flow.stop',
  version: '1.0.0',
  category: 'flow',
  kind: 'step',
  title: 'Stop (Beenden)',
  description: 'Beendet die aktuelle Iteration oder den gesamten virtuellen Benutzer (Stopp-Signal).',
  icon: 'stop-sign',
  configSchema: {
    type: 'object',
    properties: {
      scope: { type: 'string', enum: ['iteration', 'vu', 'test'], title: 'Reichweite' }
    },
    required: ['scope']
  },
  defaults: () => ({ scope: 'iteration' }),
  summary: (c) => ({
    title: c.scope === 'vu' ? 'VU beenden' : (c.scope === 'test' ? 'Test abbrechen' : 'Iteration beenden'),
    badges: [{ icon: 'stop-sign', label: c.scope || 'iteration', tone: 'tone-danger-fg' }]
  }),
  compileK6(node, ctx) {
    const scope = node.config?.scope || 'iteration';
    if (scope === 'iteration') {
      ctx.line(`throw new StopIteration();`);
    } else if (scope === 'vu') {
      ctx.line(`flow.stopVu();`);
    } else {
      ctx.line(`exec.test.abort("Abbruch durch Flow-Node.");`);
    }
  }
});
