/**
 * check_status.plugin.js
 * First-Class Flow Plugin für HTTP-Statuscode Validierungen (Tools / Satelliten).
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'check.status',
  version: '1.0.0',
  category: 'tools',
  kind: 'attachment',
  title: 'Status Check',
  description: 'Validiert den HTTP-Statuscode (z. B. Status == 200).',
  icon: 'shield-check',
  configSchema: {
    type: 'object',
    properties: {
      expectedStatus: { type: 'integer', title: 'Erwarteter HTTP Status', default: 200 },
      op: { type: 'string', enum: ['eq', 'neq', 'lt', 'lte', 'gt', 'gte'], default: 'eq', title: 'Operator' },
      onFail: { type: 'string', enum: ['continue', 'stop_iteration', 'abort_run'], default: 'continue', title: 'Bei Fehler' }
    },
    required: ['expectedStatus']
  },
  defaults: () => ({
    expectedStatus: 200,
    op: 'eq',
    onFail: 'continue'
  }),
  summary: (c) => ({
    title: 'Status Check',
    badges: [{ icon: 'shield-check', label: `Status == ${c.expectedStatus ?? 200}` }]
  }),
  validate: (c) => {
    if (c.expectedStatus == null || isNaN(c.expectedStatus)) {
      return [{ severity: 'error', field: 'expectedStatus', message: 'Statuscode muss eine Zahl sein (z.B. 200).' }];
    }
    return [];
  },
  compileK6(node, ctx) {
    const status = node.config?.expectedStatus ?? 200;
    ctx.line(`check(res, { 'Status == ${status}': (r) => r.status === ${status} });`);
  }
});
