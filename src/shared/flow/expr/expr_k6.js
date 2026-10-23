/**
 * expr_k6.js
 * Transpiliert Flow-Template-Strings und Ausdrücke in sauberes k6 JavaScript (ES6).
 */

import { parseExpression } from './expr_parser.js';

const EXPR_REGEX = /\{\{\s*([^}]+?)\s*\}\}/g;

/**
 * Wandelt einen Template-String wie "https://{{ env.BASE_URL }}/api/item/{{ id }}?user={{ users.user | urlencode }}"
 * in ein JavaScript Template-Literal um: `https://${__ENV.BASE_URL}/api/item/${vars.id}?user=${encodeURIComponent(vars.users.user)}`
 */
export function templateToJs(rawString) {
  if (typeof rawString !== 'string') return JSON.stringify(rawString);
  if (!rawString.includes('{{')) return JSON.stringify(rawString);

  // Zerlege in Literale und JS-Substitutions
  let lastIndex = 0;
  let match;
  const parts = [];

  EXPR_REGEX.lastIndex = 0;
  while ((match = EXPR_REGEX.exec(rawString)) !== null) {
    const textBefore = rawString.substring(lastIndex, match.index);
    if (textBefore.length > 0) {
      parts.push(JSON.stringify(textBefore));
    }
    const jsExpr = exprToJs(match[1].trim());
    parts.push(`String(${jsExpr})`);
    lastIndex = match.index + match[0].length;
  }

  const remainder = rawString.substring(lastIndex);
  if (remainder.length > 0) {
    parts.push(JSON.stringify(remainder));
  }

  return parts.join(' + ');
}

/**
 * Übersetzt einen einzelnen Ausdruck in ein JS-Code-Fragment
 */
export function exprToJs(rawExpr) {
  const parsed = parseExpression(rawExpr);
  let baseCode = '';

  switch (parsed.type) {
    case 'env':
      baseCode = `__ENV.${parsed.envVar}`;
      break;
    case 'vu':
      if (parsed.field === 'id') baseCode = `exec.vu.idInTest`;
      else if (parsed.field === 'iter') baseCode = `exec.vu.iterationInScenario`;
      else baseCode = `exec.vu.${parsed.field}`;
      break;
    case 'res':
      baseCode = `res.${parsed.field}`;
      break;
    case 'last':
      baseCode = `flow.last.${parsed.field}`;
      break;
    case 'testdata':
      baseCode = `vars.${parsed.pool}.${parsed.column}`;
      break;
    case 'function':
      baseCode = functionCallToJs(parsed.name, parsed.args);
      break;
    case 'variable':
    default:
      baseCode = `vars.${parsed.name}`;
      break;
  }

  // Filter anwenden
  if (parsed.filters && parsed.filters.length > 0) {
    for (const f of parsed.filters) {
      baseCode = applyFilterToJs(baseCode, f.name, f.args);
    }
  }

  return baseCode;
}

function functionCallToJs(fnName, args) {
  switch (fnName) {
    case 'uuid':
      return `flow.uuid()`;
    case 'randomInt': {
      const min = args[0] || '1';
      const max = args[1] || '100';
      return `flow.randomInt(${min}, ${max})`;
    }
    case 'randomString': {
      const len = args[0] || '8';
      return `flow.randomString(${len})`;
    }
    case 'now': {
      const fmt = args[0] || 'epoch_ms';
      return `flow.now(${JSON.stringify(fmt)})`;
    }
    default:
      return `flow.customFn(${JSON.stringify(fnName)}, [${args.join(', ')}])`;
  }
}

function applyFilterToJs(expr, filterName, args) {
  switch (filterName) {
    case 'urlencode':
      return `encodeURIComponent(${expr})`;
    case 'base64':
      return `flow.base64Encode(${expr})`;
    case 'json':
      return `JSON.stringify(${expr})`;
    case 'lower':
      return `String(${expr}).toLowerCase()`;
    case 'upper':
      return `String(${expr}).toUpperCase()`;
    case 'trim':
      return `String(${expr}).trim()`;
    default:
      return expr;
  }
}

/**
 * Transpiliert strukturierte Bedingungen (If / While) in ein JavaScript Boolean Expression
 * z. B. { all: [ { left: "{{ last.status }}", op: "eq", right: "200" } ] }
 */
export function conditionToJs(condObj) {
  if (!condObj) return 'true';

  if (condObj.all && Array.isArray(condObj.all)) {
    if (condObj.all.length === 0) return 'true';
    return condObj.all.map(singleConditionToJs).join(' && ');
  }

  if (condObj.any && Array.isArray(condObj.any)) {
    if (condObj.any.length === 0) return 'true';
    return condObj.any.map(singleConditionToJs).join(' || ');
  }

  return singleConditionToJs(condObj);
}

function singleConditionToJs(rule) {
  if (!rule || !rule.op) return 'true';

  const leftCode = rule.left ? exprToJs(rule.left.replace(/^\{\{\s*|\s*\}\}$/g, '')) : '""';
  const rightCode = rule.right ? (rule.right.includes('{{') ? exprToJs(rule.right.replace(/^\{\{\s*|\s*\}\}$/g, '')) : JSON.stringify(rule.right)) : '""';

  switch (rule.op) {
    case 'eq': return `${leftCode} == ${rightCode}`;
    case 'ne': return `${leftCode} != ${rightCode}`;
    case 'gt': return `Number(${leftCode}) > Number(${rightCode})`;
    case 'gte': return `Number(${leftCode}) >= Number(${rightCode})`;
    case 'lt': return `Number(${leftCode}) < Number(${rightCode})`;
    case 'lte': return `Number(${leftCode}) <= Number(${rightCode})`;
    case 'contains': return `String(${leftCode}).includes(${rightCode})`;
    case 'not_contains': return `!String(${leftCode}).includes(${rightCode})`;
    case 'is_empty': return `(!${leftCode} || ${leftCode}.length === 0)`;
    case 'not_empty': return `(Boolean(${leftCode}) && ${leftCode}.length > 0)`;
    default: return `${leftCode} == ${rightCode}`;
  }
}
