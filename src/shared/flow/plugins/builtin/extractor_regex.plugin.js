/**
 * extractor_regex.plugin.js
 * First-Class Flow Plugin für Regex-Extraktionen (Tools / Satelliten).
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'extractor.regex',
  version: '1.0.0',
  category: 'tools',
  kind: 'attachment',
  title: 'Regex Extractor',
  description: 'Extrahiert Werte per regulärem Ausdruck (z. B. CSRF-Tokens).',
  icon: 'binary',
  configSchema: {
    type: 'object',
    properties: {
      variable: { type: 'string', title: 'Ziel-Variable', default: 'csrf_token' },
      pattern: { type: 'string', title: 'Regulärer Ausdruck (mit Gruppe)', default: 'name="csrf" value="([^"]+)"' },
      matchIndex: { type: 'integer', title: 'Match Gruppe', default: 1 }
    },
    required: ['variable', 'pattern']
  },
  defaults: () => ({
    variable: 'csrf_token',
    pattern: 'name="csrf" value="([^"]+)"',
    matchIndex: 1
  }),
  summary: (c) => ({
    title: 'Regex Extractor',
    badges: [{ icon: 'binary', label: `{{ ${c.variable || 'var'} }} (Regex)` }]
  }),
  validate: (c) => {
    const errors = [];
    if (!c.variable || !c.variable.trim()) {
      errors.push({ severity: 'error', field: 'variable', message: 'Variablenname ist erforderlich.' });
    }
    if (!c.pattern || !c.pattern.trim()) {
      errors.push({ severity: 'error', field: 'pattern', message: 'Regex-Muster ist erforderlich.' });
    }
    return errors;
  },
  compileK6(node, ctx) {
    const varName = node.config?.variable || 'csrf_token';
    const pattern = node.config?.pattern || '';
    const matchIdx = node.config?.matchIndex ?? 1;
    ctx.line(`// Regex Extractor: ${varName}`);
    ctx.line(`const _m_${varName} = res.body ? String(res.body).match(new RegExp(${JSON.stringify(pattern)})) : null;`);
    ctx.line(`if (_m_${varName}) vars['${varName}'] = _m_${varName}[${matchIdx}];`);
  }
});
