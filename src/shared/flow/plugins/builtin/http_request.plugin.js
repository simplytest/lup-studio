/**
 * http_request.plugin.js
 * Die zentrale Request-Karte im Anti-JMeter-Design:
 * Enthält Header, Extraktoren, Prüfungen und Optionen in einer einzigen Node.
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';
import { templateToJs } from '../../expr/expr_k6.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'http.request',
  version: '1.0.0',
  category: 'request',
  kind: 'step',
  title: 'HTTP Request',
  description: 'Führt eine HTTP-Anfrage aus inkl. Header, Extraktoren und Checks in einer Karte.',
  icon: 'globe',
  configSchema: {
    type: 'object',
    properties: {
      method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'], title: 'Methode' },
      url: { type: 'string', title: 'URL' },
      query: { type: 'object', title: 'Query-Parameter' },
      headers: { type: 'object', title: 'Zusätzliche Header' },
      body: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['none', 'json', 'form', 'raw'] },
          content: { type: 'string' }
        }
      },
      extract: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['boundary', 'jsonpath', 'regex', 'header'] },
            var: { type: 'string', title: 'Zielvariable' },
            left: { type: 'string' },
            right: { type: 'string' },
            path: { type: 'string' },
            expression: { type: 'string' },
            default: { type: 'string' }
          }
        }
      },
      checks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['status', 'duration', 'body_contains'] },
            op: { type: 'string', enum: ['eq', 'lt', 'lte', 'contains'] },
            value: {},
            on_fail: { type: 'string', enum: ['continue', 'stop_iteration', 'stop_vu', 'abort_test'] }
          }
        }
      }
    },
    required: ['method', 'url']
  },
  defaults: () => ({
    method: 'GET',
    url: '{{ base_url }}/',
    headers: {},
    extract: [],
    checks: [{ type: 'status', op: 'eq', value: 200, on_fail: 'continue' }]
  }),
  summary: (c) => {
    const badges = [];
    if (c.extract && c.extract.length > 0) {
      badges.push({ icon: 'corner-down-right', label: `⤴ ${c.extract.length}`, tone: 'tone-info-fg' });
    }
    if (c.checks && c.checks.length > 0) {
      badges.push({ icon: 'check', label: `✓ ${c.checks.length}`, tone: 'tone-success-fg' });
    }
    return {
      title: `${c.method || 'GET'} ${c.url || ''}`,
      subtitle: c.name || '',
      badges
    };
  },
  produces: (c) => {
    const vars = [];
    if (Array.isArray(c.extract)) {
      for (const e of c.extract) {
        if (e.var) vars.push(e.var);
      }
    }
    return vars;
  },
  compileK6(node, ctx) {
    const c = node.config || {};
    const method = (c.method || 'GET').toLowerCase();
    const urlJs = templateToJs(c.url || '');

    // Zusätzliche Header zusammenbauen
    const headerLines = [];
    if (c.headers && typeof c.headers === 'object') {
      for (const [k, v] of Object.entries(c.headers)) {
        headerLines.push(`${JSON.stringify(k)}: ${templateToJs(v)}`);
      }
    }
    const headersParam = headerLines.length > 0 ? `{ ${headerLines.join(', ')} }` : 'null';

    // Body zusammenbauen
    let bodyParam = 'null';
    if (c.body && c.body.type !== 'none' && c.body.content) {
      if (c.body.type === 'json') {
        bodyParam = templateToJs(c.body.content);
      } else {
        bodyParam = templateToJs(c.body.content);
      }
    }

    if (['post', 'put', 'patch'].includes(method)) {
      ctx.line(`res = http.${method}(${urlJs}, ${bodyParam}, flow.params(vars, ${headersParam}));`);
    } else {
      ctx.line(`res = http.${method}(${urlJs}, flow.params(vars, ${headersParam}));`);
    }

    // Extraktoren ausgeben
    if (Array.isArray(c.extract)) {
      for (const e of c.extract) {
        if (!e.var) continue;
        if (e.type === 'boundary') {
          ctx.line(`extract.boundary(res, vars, ${JSON.stringify(e.var)}, ${JSON.stringify(e.left || '')}, ${JSON.stringify(e.right || '')}, ${JSON.stringify(e.default ?? 'NOT_FOUND')});`);
        } else if (e.type === 'jsonpath') {
          ctx.line(`extract.jsonpath(res, vars, ${JSON.stringify(e.var)}, ${JSON.stringify(e.path || '')});`);
        } else if (e.type === 'regex') {
          ctx.line(`extract.regex(res, vars, ${JSON.stringify(e.var)}, ${JSON.stringify(e.expression || '')}, ${JSON.stringify(e.default ?? 'NOT_FOUND')});`);
        }
      }
    }

    // Checks ausgeben
    if (Array.isArray(c.checks)) {
      for (const ch of c.checks) {
        const onFail = JSON.stringify(ch.on_fail || 'continue');
        if (ch.type === 'status') {
          ctx.line(`checks.status(res, ${ch.value ?? 200}, ${onFail});`);
        } else if (ch.type === 'duration') {
          ctx.line(`checks.duration(res, ${ch.value ?? 2000}, ${onFail});`);
        } else if (ch.type === 'body_contains') {
          ctx.line(`checks.bodyContains(res, ${templateToJs(ch.value ?? '')}, ${onFail});`);
        }
      }
    }
  }
});
