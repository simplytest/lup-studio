/**
 * transaction.plugin.js
 * Gruppiert Aktionen logisch (k6 group) für Reaktionszeitmessungen.
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'flow.transaction',
  version: '1.0.0',
  category: 'flow',
  kind: 'container',
  title: 'Transaktion',
  description: 'Fasst Requests und Aktionen zu einem gemessenen Block zusammen.',
  icon: 'folder',
  slots: [
    { id: 'body', label: 'Inhalt' }
  ],
  configSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', title: 'Name der Transaktion' }
    }
  },
  defaults: () => ({ name: '01_Transaction' }),
  summary: (c) => ({
    title: c.name || 'Transaktion',
    badges: [{ icon: 'folder', label: 'Block' }]
  }),
  compileK6(node, ctx) {
    const txName = node.name || node.config?.name || 'Transaction';
    ctx.block(`group(${JSON.stringify(txName)}, () => {`, () => {
      ctx.slot('body');
    }, '});');
  }
});
