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
      name: { type: 'string', title: 'Name der Transaktion' },
      ignore_think_time: { type: 'boolean', title: 'Denkzeiten ignorieren (Netto)', default: true },
      sla_ms: { type: 'number', title: 'SLA Schwellenwert (ms)' },
      collapsed: { type: 'boolean', title: 'Eingeklappt', default: false }
    }
  },
  defaults: () => ({
    name: '01_Transaction',
    ignore_think_time: true,
    sla_ms: null,
    collapsed: false
  }),
  summary: (c) => ({
    title: c.name || 'Transaktion',
    badges: [
      { icon: 'folder', label: 'Transaktion' },
      { icon: 'zap', label: c.ignore_think_time === false ? 'Brutto' : 'Netto' }
    ]
  }),
  compileK6(node, ctx) {
    const txName = node.name || node.config?.name || 'Transaction';
    const ignoreThink = node.config?.ignore_think_time !== false;
    const slaMs = node.config?.sla_ms ? Number(node.config.sla_ms) : null;
    const opts = JSON.stringify({ ignore_think_time: ignoreThink, sla_ms: slaMs });
    ctx.block(`flow.transaction(${JSON.stringify(txName)}, ${opts}, () => {`, () => {
      ctx.slot('body');
    }, '});');
  }
});
