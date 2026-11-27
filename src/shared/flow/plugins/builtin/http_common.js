/**
 * http_common.js
 * Gemeinsame Logik für alle HTTP-Request-Plugins (GET, POST, PUT, DELETE, PATCH, Custom).
 * Einheitliche k6-Transpilierung mit Unterstützung für:
 * - Query-Parameter (URLSearchParams / flow.buildUrl)
 * - Header (Content-Type, Authorization, Custom)
 * - Cookies (Session-IDs, Auth-Tokens)
 * - Payloads (JSON, Form-URL-Encoded, Raw)
 * - Extraktoren (Boundary, JSONPath, Regex, Header)
 * - Checks (Status, Duration, Body Contains, Header)
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';
import { templateToJs } from '../../expr/expr_k6.js';

export const httpConfigSchema = {
  type: 'object',
  properties: {
    method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'], title: 'Methode' },
    url: { type: 'string', title: 'URL' },
    query: { type: 'object', title: 'Query-Parameter' },
    headers: { type: 'object', title: 'Header' },
    cookies: { type: 'object', title: 'Cookies' },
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
          name: { type: 'string' },
          strip_prefix: { type: 'string' },
          default: { type: 'string' }
        }
      }
    },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['status', 'duration', 'body_contains', 'header'] },
          op: { type: 'string', enum: ['eq', 'lt', 'lte', 'contains'] },
          value: {},
          header: { type: 'string' },
          on_fail: { type: 'string', enum: ['continue', 'stop_iteration', 'stop_vu', 'abort_test'] }
        }
      }
    }
  },
  required: ['url']
};

export function compileHttpRequestK6(node, ctx) {
  const c = node.config || {};
  const method = (c.method || 'GET').toLowerCase();
  const urlJs = templateToJs(c.url || '');

  // 1. Query-Parameter
  const queryLines = [];
  if (c.query && typeof c.query === 'object') {
    for (const [k, v] of Object.entries(c.query)) {
      if (k && k.trim().length > 0) {
        queryLines.push(`${JSON.stringify(k.trim())}: ${templateToJs(v)}`);
      }
    }
  }

  let targetUrlJs = urlJs;
  if (queryLines.length > 0) {
    targetUrlJs = `flow.buildUrl(${urlJs}, { ${queryLines.join(', ')} })`;
  }

  // 2. Header
  const headerLines = [];
  if (c.headers && typeof c.headers === 'object') {
    for (const [k, v] of Object.entries(c.headers)) {
      if (k && k.trim().length > 0) {
        headerLines.push(`${JSON.stringify(k.trim())}: ${templateToJs(v)}`);
      }
    }
  }

  // 3. Cookies
  const cookieLines = [];
  if (c.cookies && typeof c.cookies === 'object') {
    for (const [k, v] of Object.entries(c.cookies)) {
      if (k && k.trim().length > 0) {
        cookieLines.push(`${JSON.stringify(k.trim())}: ${templateToJs(v)}`);
      }
    }
  }

  // 4. Params zusammenbauen
  const paramsParts = [];
  if (headerLines.length > 0) {
    paramsParts.push(`headers: { ${headerLines.join(', ')} }`);
  }
  if (cookieLines.length > 0) {
    paramsParts.push(`cookies: { ${cookieLines.join(', ')} }`);
  }
  if (c.sla_class) {
    paramsParts.push(`tags: { sla_class: ${JSON.stringify(c.sla_class)} }`);
  }

  const paramsCode = paramsParts.length > 0
    ? `flow.params(vars, { ${paramsParts.join(', ')} })`
    : `flow.params(vars)`;

  // 5. Body
  let bodyParam = 'null';
  if (c.body && c.body.type !== 'none' && c.body.content) {
    bodyParam = templateToJs(c.body.content);
  }

  // 6. Request aufrufen
  if (['post', 'put', 'patch', 'delete'].includes(method) && c.body && c.body.type !== 'none') {
    ctx.line(`res = http.${method}(${targetUrlJs}, ${bodyParam}, ${paramsCode});`);
  } else {
    ctx.line(`res = http.${method}(${targetUrlJs}, ${paramsCode});`);
  }

  // 7. Extraktoren
  if (Array.isArray(c.extract)) {
    for (const e of c.extract) {
      if (!e.var) continue;
      const def = JSON.stringify(e.default ?? 'NOT_FOUND');
      const ord = JSON.stringify(e.ordinal || 1);
      const src = JSON.stringify(e.source || 'body');

      if (e.type === 'boundary') {
        ctx.line(`extract.boundary(res, vars, ${JSON.stringify(e.var)}, ${JSON.stringify(e.left || '')}, ${JSON.stringify(e.right || '')}, ${def}, ${ord}, ${src});`);
      } else if (e.type === 'jsonpath') {
        ctx.line(`extract.jsonpath(res, vars, ${JSON.stringify(e.var)}, ${JSON.stringify(e.path || '')}, ${def});`);
      } else if (e.type === 'regex') {
        const grp = parseInt(e.group || 1, 10);
        ctx.line(`extract.regex(res, vars, ${JSON.stringify(e.var)}, ${JSON.stringify(e.expression || e.pattern || '')}, ${grp}, ${def}, ${ord}, ${src});`);
      } else if (e.type === 'header') {
        ctx.line(`extract.header(res, vars, ${JSON.stringify(e.var)}, ${JSON.stringify(e.name || e.header || 'Location')}, ${def}, ${JSON.stringify(e.strip_prefix || '')});`);
      } else if (e.type === 'cookie') {
        ctx.line(`extract.cookie(res, vars, ${JSON.stringify(e.var)}, ${JSON.stringify(e.name || e.cookieName || 'session_id')}, ${def});`);
      } else if (e.type === 'css') {
        ctx.line(`extract.css(res, vars, ${JSON.stringify(e.var)}, ${JSON.stringify(e.selector || '')}, ${JSON.stringify(e.attr || 'value')}, ${def});`);
      }
    }
  }

  // 8. Checks
  if (Array.isArray(c.checks)) {
    for (const ch of c.checks) {
      const onFail = JSON.stringify(ch.on_fail || 'continue');
      if (ch.type === 'status') {
        ctx.line(`checks.status(res, ${ch.value ?? 200}, ${onFail});`);
      } else if (ch.type === 'duration') {
        ctx.line(`checks.duration(res, ${ch.value ?? 2000}, ${onFail});`);
      } else if (ch.type === 'body_contains') {
        ctx.line(`checks.bodyContains(res, ${templateToJs(ch.value ?? '')}, ${onFail});`);
      } else if (ch.type === 'header') {
        ctx.line(`checks.header(res, ${JSON.stringify(ch.header || '')}, ${templateToJs(ch.value ?? '')}, ${onFail});`);
      }
    }
  }
}

export function httpSummary(c, defaultMethod = 'GET') {
  const badges = [];
  const queryCount = Object.keys(c.query || {}).length;
  const cookieCount = Object.keys(c.cookies || {}).length;
  const headerCount = Object.keys(c.headers || {}).length;

  if (queryCount > 0) {
    badges.push({ icon: 'help-circle', label: `?${queryCount}`, tone: 'tone-neutral' });
  }
  if (cookieCount > 0) {
    badges.push({ icon: 'cookie', label: `🍪${cookieCount}`, tone: 'tone-neutral' });
  }
  if (c.extract && c.extract.length > 0) {
    badges.push({ icon: 'corner-down-right', label: `⤴ ${c.extract.length}`, tone: 'tone-info-fg' });
  }
  if (c.checks && c.checks.length > 0) {
    badges.push({ icon: 'check', label: `✓ ${c.checks.length}`, tone: 'tone-success-fg' });
  }
  return {
    title: `${c.method || defaultMethod} ${c.url || ''}`,
    subtitle: c.name || '',
    badges
  };
}

export function httpProduces(c) {
  const vars = [];
  if (Array.isArray(c.extract)) {
    for (const e of c.extract) {
      if (e.var) vars.push(e.var);
    }
  }
  return vars;
}

export function createHttpPlugin({
  type,
  method = 'GET',
  title,
  description,
  icon = 'globe',
  defaultHeaders = {},
  defaultCookies = {},
  defaultQuery = {},
  defaultBody = { type: 'none', content: '' },
  defaultChecks = [{ type: 'status', op: 'eq', value: 200, on_fail: 'continue' }]
}) {
  return definePlugin({
    apiVersion: PLUGIN_API_VERSION,
    type,
    version: '1.0.0',
    category: 'request',
    kind: 'step',
    title,
    description,
    icon,
    configSchema: httpConfigSchema,
    defaults: () => ({
      method,
      url: '{{ base_url }}/',
      query: { ...defaultQuery },
      headers: { ...defaultHeaders },
      cookies: { ...defaultCookies },
      body: { ...defaultBody },
      extract: [],
      checks: [...defaultChecks]
    }),
    summary: (c) => httpSummary(c, method),
    produces: httpProduces,
    compileK6: compileHttpRequestK6
  });
}
