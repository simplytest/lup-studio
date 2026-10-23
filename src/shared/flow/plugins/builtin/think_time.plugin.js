/**
 * think_time.plugin.js
 * Plugin für Denkzeiten mit 4 Modi:
 * - recorded (aufgezeichneter Wert)
 * - none (0 ms)
 * - random (0 bis n ms)
 * - fixed (fester ms Wert)
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

const fmt = (ms) => `${(ms / 1000).toFixed(1).replace('.0', '')} s`;

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'timing.think',
  version: '1.0.0',
  category: 'timing',
  kind: 'step',
  title: 'Denkzeit',
  description: 'Menschliche Pause – aufgezeichnet, keine, zufällig oder fest.',
  icon: 'clock',
  configSchema: {
    type: 'object',
    properties: {
      mode:        { type: 'string', enum: ['recorded', 'none', 'random', 'fixed'], title: 'Modus' },
      recorded_ms: { type: 'integer', minimum: 0, title: 'Aufgezeichnet (ms)', readOnly: true },
      max_ms:      { type: 'integer', minimum: 0, title: 'Zufällig 0 bis (ms)' },
      fixed_ms:    { type: 'integer', minimum: 0, title: 'Fest (ms)' }
    },
    required: ['mode']
  },
  defaults: () => ({ mode: 'random', max_ms: 3000, fixed_ms: 2000 }),
  summary: (c) => {
    let label = 'keine';
    if (c.mode === 'recorded') label = `aufgezeichnet ${fmt(c.recorded_ms ?? 0)}`;
    else if (c.mode === 'random') label = `0–${fmt(c.max_ms ?? 0)}`;
    else if (c.mode === 'fixed') label = fmt(c.fixed_ms ?? 0);

    return {
      title: 'Denkzeit',
      badges: [{ icon: 'clock', label }]
    };
  },
  validate: (c) => {
    if (c.mode === 'recorded' && c.recorded_ms == null) {
      return [{ severity: 'error', field: 'mode', message: 'Kein aufgezeichneter Wert vorhanden.' }];
    }
    return [];
  },
  compileK6(node, ctx) {
    ctx.line(`${ctx.runtime('think')}(${JSON.stringify(node.config)});`);
  }
});
