/**
 * expr_parser.js
 * Sichere, neutrale Ausdruckssprache für das Luprunner Flow Studio.
 * Erkennt und parst:
 * - {{ varName }}
 * - {{ testdata.column }}
 * - {{ env.ENV_VAR }}
 * - {{ vu.id }}, {{ vu.iter }}
 * - Filter wie {{ var | urlencode }}, {{ var | trim }}
 * - Helferfunktionen wie {{ uuid() }}, {{ randomInt(1, 100) }}, {{ now('iso') }}
 * - Antwort-Kontext {{ res.status }}, {{ res.time }}
 */

const EXPR_REGEX = /\{\{\s*([^}]+?)\s*\}\}/g;

/**
 * Durchsucht einen String oder ein verschachteltes Objekt nach allen verwendeten Variablen/Referenzen.
 * @returns {Set<string>} Menge der Namen (z.B. "users.user", "csrf", "env.BASE_URL")
 */
export function extractExpressions(text) {
  const references = new Set();
  if (typeof text !== 'string') return references;

  let match;
  EXPR_REGEX.lastIndex = 0;
  while ((match = EXPR_REGEX.exec(text)) !== null) {
    const rawExpr = match[1].trim();
    const parsed = parseExpression(rawExpr);
    if (parsed.type === 'variable' || parsed.type === 'testdata') {
      references.add(parsed.fullPath);
    } else if (parsed.type === 'env') {
      references.add(`env.${parsed.envVar}`);
    }
  }
  return references;
}

/**
 * Parst einen einzelnen Ausdruck ohne Klammern (z.B. "users.user | urlencode")
 */
export function parseExpression(rawExpr) {
  const parts = rawExpr.split('|').map(s => s.trim());
  const head = parts[0];
  const filters = parts.slice(1).map(f => {
    const fnMatch = f.match(/^([a-zA-Z0-9_]+)(?:\((.*)\))?$/);
    if (fnMatch) {
      return {
        name: fnMatch[1],
        args: fnMatch[2] ? fnMatch[2].split(',').map(a => a.trim().replace(/^['"]|['"]$/g, '')) : []
      };
    }
    return { name: f, args: [] };
  });

  // Funktionstest (z.B. uuid(), randomInt(1, 10))
  const funcMatch = head.match(/^([a-zA-Z0-9_]+)\((.*)\)$/);
  if (funcMatch) {
    return {
      type: 'function',
      name: funcMatch[1],
      args: funcMatch[2] ? funcMatch[2].split(',').map(a => a.trim().replace(/^['"]|['"]$/g, '')) : [],
      filters
    };
  }

  // env.VARIABLE
  if (head.startsWith('env.')) {
    return {
      type: 'env',
      envVar: head.substring(4),
      filters
    };
  }

  // vu.id / vu.iter
  if (head.startsWith('vu.')) {
    return {
      type: 'vu',
      field: head.substring(3),
      filters
    };
  }

  // res.status / res.time / res.header('...')
  if (head.startsWith('res.')) {
    return {
      type: 'res',
      field: head.substring(4),
      filters
    };
  }

  // last.status / last.time
  if (head.startsWith('last.')) {
    return {
      type: 'last',
      field: head.substring(5),
      filters
    };
  }

  // testdata.column (z.B. users.user)
  if (head.includes('.')) {
    const dotIndex = head.indexOf('.');
    const pool = head.substring(0, dotIndex);
    const col = head.substring(dotIndex + 1);
    return {
      type: 'testdata',
      pool,
      column: col,
      fullPath: head,
      filters
    };
  }

  // Normale Flow-Variable
  return {
    type: 'variable',
    name: head,
    fullPath: head,
    filters
  };
}

/**
 * Scannt ein beliebiges Objekt rekursiv nach Variablenreferenzen
 */
export function collectReferencesFromObject(obj, targetSet = new Set()) {
  if (!obj) return targetSet;
  if (typeof obj === 'string') {
    const refs = extractExpressions(obj);
    refs.forEach(r => targetSet.add(r));
  } else if (Array.isArray(obj)) {
    for (const item of obj) {
      collectReferencesFromObject(item, targetSet);
    }
  } else if (typeof obj === 'object') {
    for (const val of Object.values(obj)) {
      collectReferencesFromObject(val, targetSet);
    }
  }
  return targetSet;
}
