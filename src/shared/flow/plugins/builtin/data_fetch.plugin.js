/**
 * data_fetch.plugin.js
 * Ruft Testdaten aus einem deklarierten Pool (CSV oder Redis TDM) ab
 * und stellt sie unter dem Poolnamen bereit (z. B. vars.users.user).
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'data.fetch',
  version: '1.0.0',
  category: 'data',
  kind: 'step',
  title: 'Testdaten abrufen',
  description: 'Zieht den nächsten Datensatz aus einem Testdatenpool (CSV oder Redis).',
  icon: 'database',
  configSchema: {
    type: 'object',
    properties: {
      testdata: { type: 'string', title: 'Testdatenquelle' }
    },
    required: ['testdata']
  },
  defaults: () => ({ testdata: '' }),
  summary: (c) => ({
    title: c.testdata ? `Testdaten: ${c.testdata}` : 'Testdaten abrufen',
    badges: [{ icon: 'database', label: c.testdata || 'nicht gewählt' }]
  }),
  validate: (c) => {
    if (!c.testdata) {
      return [{ severity: 'error', field: 'testdata', message: 'Bitte eine Testdatenquelle auswählen.' }];
    }
    return [];
  },
  compileK6(node, ctx) {
    const pool = node.config?.testdata;
    if (pool) {
      ctx.line(`td.fetch(${JSON.stringify(pool)}, vars);`);
    }
  }
});
