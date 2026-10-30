/**
 * extractor_json.plugin.js
 * First-Class Flow Plugin für JSONPath-Extraktionen (Tools / Satelliten).
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'extractor.json',
  version: '1.0.0',
  category: 'tools',
  kind: 'attachment',
  title: 'JSON Extractor',
  description: 'Extrahiert Werte und Session-Tokens per JSONPath aus der Response.',
  icon: 'search',
  configSchema: {
    type: 'object',
    properties: {
      variable: { type: 'string', title: 'Ziel-Variable', default: 'token' },
      path: { type: 'string', title: 'JSONPath', default: '$.token' },
      defaultValue: { type: 'string', title: 'Fallback-Wert' }
    },
    required: ['variable', 'path']
  },
  defaults: () => ({
    variable: 'token',
    path: '$.token',
    defaultValue: ''
  }),
  summary: (c) => ({
    title: 'JSON Extractor',
    badges: [{ icon: 'search', label: `{{ ${c.variable || 'var'} }} <- ${c.path || '$.'}` }]
  }),
  validate: (c) => {
    const errors = [];
    if (!c.variable || !c.variable.trim()) {
      errors.push({ severity: 'error', field: 'variable', message: 'Variablenname ist erforderlich.' });
    }
    if (!c.path || !c.path.trim()) {
      errors.push({ severity: 'error', field: 'path', message: 'JSONPath ist erforderlich.' });
    }
    return errors;
  },
  compileK6(node, ctx) {
    const varName = node.config?.variable || 'token';
    const path = node.config?.path || '$.token';
    ctx.line(`// JSON Extractor: ${varName} <- ${path}`);
    ctx.line(`try {`);
    ctx.line(`  const _jsonData = res.json();`);
    ctx.line(`  vars['${varName}'] = _jsonData ? _jsonData.${path.replace(/^\$\.?/, '')} : null;`);
    ctx.line(`} catch (_) {}`);
  }
});
