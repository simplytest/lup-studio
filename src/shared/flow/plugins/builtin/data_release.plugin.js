/**
 * data_release.plugin.js
 * Gibt exklusiv gezogene Testdaten wieder an den Redis-Pool frei.
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'data.release',
  version: '1.0.0',
  category: 'data',
  kind: 'step',
  title: 'Testdaten freigeben',
  description: 'Gibt einen exklusiv vergebenen Testdatensatz wieder an den Pool zurück.',
  icon: 'corner-up-left',
  configSchema: {
    type: 'object',
    properties: {
      testdata: { type: 'string', title: 'Testdatenquelle' }
    },
    required: ['testdata']
  },
  defaults: () => ({ testdata: '' }),
  summary: (c) => ({
    title: c.testdata ? `Freigabe: ${c.testdata}` : 'Testdaten freigeben',
    badges: [{ icon: 'corner-up-left', label: c.testdata || 'nicht gewählt' }]
  }),
  compileK6(node, ctx) {
    const pool = node.config?.testdata;
    if (pool) {
      ctx.line(`td.release(${JSON.stringify(pool)}, vars);`);
    }
  }
});
