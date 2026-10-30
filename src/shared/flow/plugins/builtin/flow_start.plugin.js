/**
 * flow_start.plugin.js
 * Start / Einstiegspunkt (Go / Run) für die Testausführung.
 * Zeigt visuell an, wo die VU-Iteration beginnt.
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'flow.start',
  version: '1.0.0',
  category: 'flow',
  kind: 'step',
  title: 'Start (Go / Run)',
  description: 'Beginn des Ablaufs (Einstiegspunkt für VU-Iteration mit grüner Ampel).',
  icon: 'traffic-light',
  configSchema: {
    type: 'object',
    properties: {
      label: { type: 'string', title: 'Bezeichnung' }
    }
  },
  defaults: () => ({ label: 'VU Start' }),
  summary: (c) => ({
    title: c.label || 'Start (Go)',
    badges: [{ label: 'Go', tone: 'tone-success-fg' }]
  }),
  compileK6(node, ctx) {
    ctx.line(`// === Flow Start (${node.name || 'VU Iteration'}) ===`);
  }
});
