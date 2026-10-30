/**
 * check_duration.plugin.js
 * First-Class Flow Plugin für Latenz & SLA Validierungen (Tools / Satelliten).
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'check.duration',
  version: '1.0.0',
  category: 'tools',
  kind: 'attachment',
  title: 'Dauer / SLA Check',
  description: 'Prüft, ob die Antwortzeit unter einem Grenzwert (z. B. 1000ms) liegt.',
  icon: 'timer',
  configSchema: {
    type: 'object',
    properties: {
      maxMs: { type: 'integer', title: 'Maximale Antwortzeit (ms)', default: 1000 },
      onFail: { type: 'string', enum: ['continue', 'stop_iteration', 'abort_run'], default: 'continue', title: 'Bei Fehler' }
    },
    required: ['maxMs']
  },
  defaults: () => ({
    maxMs: 1000,
    onFail: 'continue'
  }),
  summary: (c) => ({
    title: 'Dauer Check',
    badges: [{ icon: 'timer', label: `< ${c.maxMs ?? 1000} ms` }]
  }),
  validate: (c) => {
    if (c.maxMs == null || c.maxMs <= 0) {
      return [{ severity: 'error', field: 'maxMs', message: 'Dauer muss größer als 0 ms sein.' }];
    }
    return [];
  },
  compileK6(node, ctx) {
    const maxMs = node.config?.maxMs ?? 1000;
    ctx.line(`check(res, { 'Dauer < ${maxMs}ms': (r) => r.timings.duration < ${maxMs} });`);
  }
});
