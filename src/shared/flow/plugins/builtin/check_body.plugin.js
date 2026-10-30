/**
 * check_body.plugin.js
 * First-Class Flow Plugin für Inhaltsprüfungen des Response-Bodys (Tools / Satelliten).
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'check.body',
  version: '1.0.0',
  category: 'tools',
  kind: 'attachment',
  title: 'Body Text Check',
  description: 'Prüft, ob der Response-Body einen bestimmten Text oder Schlüssel enthält.',
  icon: 'shield',
  configSchema: {
    type: 'object',
    properties: {
      containsText: { type: 'string', title: 'Enthält Text', default: 'success' },
      caseSensitive: { type: 'boolean', title: 'Groß-/Kleinschreibung beachten', default: false },
      onFail: { type: 'string', enum: ['continue', 'stop_iteration', 'abort_run'], default: 'continue', title: 'Bei Fehler' }
    },
    required: ['containsText']
  },
  defaults: () => ({
    containsText: 'success',
    caseSensitive: false,
    onFail: 'continue'
  }),
  summary: (c) => ({
    title: 'Body Check',
    badges: [{ icon: 'shield', label: `enthält "${c.containsText || ''}"` }]
  }),
  validate: (c) => {
    if (!c.containsText || !c.containsText.trim()) {
      return [{ severity: 'error', field: 'containsText', message: 'Suchbegriff ist erforderlich.' }];
    }
    return [];
  },
  compileK6(node, ctx) {
    const text = node.config?.containsText || '';
    ctx.line(`check(res, { 'Body enthält "${text}"': (r) => r.body && r.body.includes(${JSON.stringify(text)}) });`);
  }
});
