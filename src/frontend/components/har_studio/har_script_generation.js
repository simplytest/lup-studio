/** har_script_generation.js – k6-Skript-Generierungs-Mixin für HarHttpGenerator. */
import { escapeCodeString } from './har_http_generator.js';

export const harScriptGenerationMixin = {
  getExportHeadersForEntry(e) {
    if (this.headerExportMode === 'none') {
      return {};
    }

    const rawHeaders = e.request_headers || [];
    const headersObj = {};

    const ignoreAlways = new Set([
      ':authority', ':method', ':path', ':scheme', ':status',
      'host', 'content-length', 'connection', 'keep-alive',
      'accept-encoding', 'cookie'
    ]);

    const ignoreInRelevantMode = new Set([
      'sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform',
      'sec-fetch-dest', 'sec-fetch-mode', 'sec-fetch-site', 'sec-fetch-user',
      'upgrade-insecure-requests', 'dnt', 'priority', 'user-agent'
    ]);

    rawHeaders.forEach(h => {
      if (!h || !h.name) return;
      const keyLower = h.name.trim().toLowerCase();
      if (ignoreAlways.has(keyLower)) return;

      if (this.headerExportMode === 'relevant') {
        if (ignoreInRelevantMode.has(keyLower)) return;
      }

      headersObj[h.name.trim()] = h.value || '';
    });

    return headersObj;
  },

  getExportCookiesForEntry(e) {
    if (!this.exportCookies) return null;
    const rawCookies = e.request_cookies || [];
    if (!rawCookies || rawCookies.length === 0) return null;
    const cookiesObj = {};
    rawCookies.forEach(c => {
      if (c && c.name) cookiesObj[c.name] = c.value || '';
    });
    return Object.keys(cookiesObj).length > 0 ? cookiesObj : null;
  },

  generateOnTheFlyScript() {
    this.initTransactions();

    const allEntries = this.studioView.analysis?.entries || [];
    const notesList = this.studioView.analysis?.notes || [];
    const browserEvents = this.studioView.analysis?.browser_events || this.studioView.events || [];

    const filtered = allEntries.filter(e => {
      if (this.deletedEntryIds.has(e.id)) return false;
      if (this.excludedEntryIds.has(e.id)) return false;

      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain && !this.allowedHosts.has(domain)) return false;
      const cat = (e.category || 'other').toLowerCase();
      if (!this.allowedDocumentTypes.has(cat)) return false;
      return true;
    });

    // 1. Eindeutige Domains für Variablen sammeln
    const domainMap = new Map();
    filtered.forEach(e => {
      try {
        const u = new URL(e.url);
        const origin = `${u.protocol}//${u.host}`;
        if (!domainMap.has(origin)) {
          const cleanHost = u.hostname.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
          const varName = `BASE_URL_${cleanHost}`;
          domainMap.set(origin, varName);
        }
      } catch (_) {}
    });

    // 2. Domain Variablen Header
    const domainVarsCode = Array.from(domainMap.entries()).map(([origin, varName]) => {
      return `const ${varName} = __ENV.${varName} || '${origin}';`;
    }).join('\n');

    // 3. Test Rules analysieren & vorbereiten
    const activeRules = this.testRules.filter(r => r.active !== false);
    const verificationActive = activeRules.some(r => r.type === 'VERIFICATION' && (!r.scope || r.scope === 'All requests'));
    const specificVerifications = activeRules.filter(r => r.type === 'VERIFICATION' && r.scope && r.scope !== 'All requests');
    const extractionRules = activeRules.filter(r => r.type === 'EXTRACTION' || r.type === 'CORRELATION');
    const checkRules = activeRules.filter(r => r.type === 'CHECK');

    // Tokens vorbereiten: Map von Token-Namen zu Regel und Quell-Request
    const tokenDefinitions = [];
    const tokenReplacements = []; // [{ tokenValue, tokenName, sourceEntryId }]

    extractionRules.forEach(r => {
      let varName = r.tokenName;
      if (!varName) {
        varName = (r.description || 'token').replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
      }
      if (!varName.match(/^[a-zA-Z_]/)) varName = `token_${varName}`;

      let sourceId = r.sourceEntryId;
      if (sourceId === undefined || sourceId === null) {
        const matchScope = (r.scope || '').match(/#(\d+)/);
        if (matchScope) {
          sourceId = parseInt(matchScope[1], 10);
        } else if (r.tokenValue) {
          const found = allEntries.find(e => {
            const body = e.response_body || e.content_text || '';
            const headers = JSON.stringify(e.response_headers || []);
            return body.includes(r.tokenValue) || headers.includes(r.tokenValue);
          });
          sourceId = found ? found.id : (filtered[0]?.id || 0);
        } else {
          sourceId = filtered[0]?.id || 0;
        }
      }

      tokenDefinitions.push({
        varName,
        rule: r,
        sourceEntryId: sourceId,
        tokenValue: r.tokenValue || ''
      });

      if (r.tokenValue && r.tokenValue.length >= 3) {
        tokenReplacements.push({
          tokenValue: r.tokenValue,
          tokenName: varName,
          sourceEntryId: sourceId
        });
      }
    });

    // 4. Dynamische Thresholds aus zugewiesenen SLA-Klassen aufbauen
    const usedSlaNames = new Set(Object.values(this.slaAssignments).filter(Boolean));
    const thresholdsCodeBlocks = [
      "    http_req_failed: ['rate<0.01'], // maximal 1% Fehlerrate"
    ];

    if (usedSlaNames.size === 0) {
      thresholdsCodeBlocks.push("    http_req_duration: ['p(95)<1500'], // Standard 95% unter 1.5s");
    } else {
      usedSlaNames.forEach(slaName => {
        const slaDef = (this.studioView.availableSlas || []).find(s => s.name === slaName);
        if (slaDef) {
          const m = slaDef.metrics || {};
          const t = slaDef.tolerance || {};
          const grace = t.warmup_grace_seconds ? `, delayAbortEval: '${t.warmup_grace_seconds}s'` : '';
          const abort = !!t.abort_on_breach;

          const rules = [];
          if (m.p90_ms) rules.push(`{ threshold: 'p(90)<${m.p90_ms}', abortOnFail: ${abort}${grace} }`);
          if (m.p95_ms) rules.push(`{ threshold: 'p(95)<${m.p95_ms}', abortOnFail: ${abort}${grace} }`);
          if (m.p99_ms) rules.push(`{ threshold: 'p(99)<${m.p99_ms}', abortOnFail: ${abort}${grace} }`);
          if (m.max_ms) rules.push(`{ threshold: 'max<${m.max_ms}', abortOnFail: ${abort}${grace} }`);

          if (rules.length > 0) {
            thresholdsCodeBlocks.push(`    'http_req_duration{sla_class:${slaName}}': [\n      ${rules.join(',\n      ')}\n    ]`);
          }
        } else {
          thresholdsCodeBlocks.push(`    'http_req_duration{sla_class:${slaName}}': ['p(95)<1500']`);
        }
      });
    }

    const thresholdsCode = thresholdsCodeBlocks.join(',\n');

    const scriptName = this.studioView.script?.name || 'http_test.js';
    let code = `// =====================================================================
// luprunner – k6 Lasttest-Szenario (${scriptName})
// Generiert: ${new Date().toISOString()}
// Protokoll-Test: Unterstützt bis zu 50.000 VUs auf einem Node
// =====================================================================
import http from 'k6/http';
import { check, group, sleep } from 'k6';

// ---------------------------------------------------------------------
// DOMAIN VARIABLEN (Dynamisch via CLI: -e BASE_URL_...=https://test...)
// ---------------------------------------------------------------------
${domainVarsCode || "// Keine externen Domains"}

export const options = {
  scenarios: {
    load_test: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 20 },
        { duration: '1m', target: 50 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
${thresholdsCode}
  },
};

// =====================================================================
// DENKZEIT-STRATEGIE (THINK TIME)
// Modi:
//   - 'fixed'     : Feste Schlafdauer (z. B. fixedDuration: 1.0s)
//   - 'recorded'  : Bei der Aufzeichnung gemessene Zeitspanne
//   - 'random'    : Zufällige Denkzeit zwischen randomMin und randomMax
// =====================================================================
export const SLEEP_CONFIG = {
  mode: 'fixed', // 'fixed' | 'recorded' | 'random'
  fixedDuration: 1.0,
  randomMin: 0.5,
  randomMax: 3.0,
  maxRecordedLimit: 15.0, // Schutz vor zu langen Pausen während der Aufzeichnung
};

export function getSleepTime(recordedSeconds = 1.0) {
  switch (SLEEP_CONFIG.mode) {
    case 'recorded':
      return Math.min(Math.max(recordedSeconds || SLEEP_CONFIG.fixedDuration, 0.1), SLEEP_CONFIG.maxRecordedLimit);
    case 'random':
      return Number((SLEEP_CONFIG.randomMin + Math.random() * (SLEEP_CONFIG.randomMax - SLEEP_CONFIG.randomMin)).toFixed(2));
    case 'fixed':
    default:
      return SLEEP_CONFIG.fixedDuration;
  }
}

export default function () {
  let response;
${tokenDefinitions.length > 0 ? '  // Dynamische Token-Variablen aus Extraktionsregeln:\n' + tokenDefinitions.map(t => `  let ${t.varName};`).join('\n') + '\n' : ''}
`;

    // 5. Nach Transaktionen iterieren (mit hierarchischer / verschachtelter Gruppenunterstützung)
    const txMap = new Map(this.transactions.map(t => [t.id, t]));
    function getTxStack(txId) {
      const stack = [];
      let curr = txMap.get(txId);
      const visited = new Set();
      while (curr && !visited.has(curr.id)) {
        visited.add(curr.id);
        stack.unshift(curr);
        curr = curr.parentId ? txMap.get(curr.parentId) : null;
      }
      return stack;
    }

    const currentStack = [];
    const printedNotes = new Set();

    for (let eIdx = 0; eIdx < filtered.length; eIdx++) {
      const e = filtered[eIdx];
      const prevE = eIdx > 0 ? filtered[eIdx - 1] : null;
      let targetStack = getTxStack(this.entryTransactionMap[e.id]);
      if (targetStack.length === 0 && this.transactions[0]) {
        targetStack = [this.transactions[0]];
      }

      // Gemeinsames Präfix ermitteln
      let commonLen = 0;
      while (
        commonLen < currentStack.length &&
        commonLen < targetStack.length &&
        currentStack[commonLen].id === targetStack[commonLen].id
      ) {
        commonLen++;
      }

      // Nicht mehr aktive Gruppen von innen nach außen schließen
      while (currentStack.length > commonLen) {
        const closedTx = currentStack.pop();
        const closeIndent = '  '.repeat(currentStack.length + 1);
        code += `${closeIndent}  // Denkzeit am Ende der Gruppe '${escapeCodeString(closedTx.name)}'\n`;
        code += `${closeIndent}  sleep(getSleepTime(1.0));\n`;
        code += `${closeIndent}});\n\n`;
      }

      // Neu hinzugekommene Gruppen von außen nach innen öffnen
      while (commonLen < targetStack.length) {
        const openTx = targetStack[commonLen];
        const openIndent = '  '.repeat(currentStack.length + 1);
        code += `${openIndent}group('${escapeCodeString(openTx.name)}', function () {\n`;
        currentStack.push(openTx);
        commonLen++;

        // Notizen für diesen Schritt
        const groupNotes = [];
        notesList.forEach(n => {
          if (n.transaction === openTx.name && n.note) groupNotes.push(n.note);
        });
        browserEvents.forEach(ev => {
          if (ev.type === 'note_add' && ev.payload?.note) {
            if (ev.payload.transaction === openTx.name) {
              if (!groupNotes.includes(ev.payload.note)) groupNotes.push(ev.payload.note);
            }
          }
        });
        groupNotes.forEach(gn => {
          const cleanGN = gn.trim();
          if (!printedNotes.has(cleanGN)) {
            code += `${openIndent}  // 💬 Notiz: ${cleanGN.replace(/\r?\n/g, ' ')}\n`;
            printedNotes.add(cleanGN);
          }
        });
      }

      const reqIndent = '  '.repeat(currentStack.length + 1);

      // Denkzeit zwischen aufeinanderfolgenden Requests wenn messbare Pause (> 1.2s):
      if (prevE && prevE.started_date_time && e.started_date_time) {
        try {
          const tPrev = new Date(prevE.started_date_time).getTime() + (prevE.time_ms || 0);
          const tCurr = new Date(e.started_date_time).getTime();
          if (tCurr - tPrev >= 1200) {
            const diffSec = Number(Math.min((tCurr - tPrev) / 1000, 30).toFixed(2));
            code += `${reqIndent}// Denkzeit des Nutzers vor nächster Aktion\n`;
            code += `${reqIndent}sleep(getSleepTime(${diffSec}));\n\n`;
          }
        } catch (_) {}
      }

      // Notiz vor dem Request
      const rawNote = (e.note || e.comment || '').trim();
      if (rawNote && !printedNotes.has(rawNote)) {
        code += `${reqIndent}// 💬 Notiz: ${rawNote.replace(/\r?\n/g, ' ')}\n`;
        printedNotes.add(rawNote);
      }

      // URL formatieren und dynamische Tokens einsetzen
      let matchedOrigin = null;
      let matchedVar = null;
      for (const [origin, varName] of domainMap.entries()) {
        if (e.url.startsWith(origin)) {
          matchedOrigin = origin;
          matchedVar = varName;
          break;
        }
      }

      let urlPath = matchedOrigin ? e.url.slice(matchedOrigin.length) : e.url;
      let hasDynamicTokensInUrl = false;
      tokenReplacements.forEach(tr => {
        if (e.id > tr.sourceEntryId && urlPath.includes(tr.tokenValue)) {
          urlPath = urlPath.split(tr.tokenValue).join(`\${${tr.tokenName}}`);
          hasDynamicTokensInUrl = true;
        }
      });

      let reqUrlCode;
      if (matchedVar) {
        reqUrlCode = `\`\${${matchedVar}}${urlPath}\``;
      } else if (hasDynamicTokensInUrl) {
        reqUrlCode = `\`${urlPath}\``;
      } else {
        reqUrlCode = `'${e.url}'`;
      }

      const assignedSla = this.slaAssignments[e.id];
      const method = (e.method || 'GET').toLowerCase();

      // Header- und Cookie-Export für diesen Request ermitteln
      const exportHeaders = this.getExportHeadersForEntry(e);
      const exportCookies = this.getExportCookiesForEntry(e);

      // Default Headers (z. B. Content-Type bei POST/PUT/PATCH)
      const defaultHeaders = {};
      if (method === 'post' || method === 'put' || method === 'patch') {
        const hasContentType = Object.keys(exportHeaders).some(k => k.toLowerCase() === 'content-type');
        if (!hasContentType) {
          defaultHeaders['Content-Type'] = e.post_mime || 'application/json';
        }
      }

      const mergedHeaders = Object.assign({}, defaultHeaders, exportHeaders);
      const finalHeaders = {};
      for (const [hKey, hVal] of Object.entries(mergedHeaders)) {
        let valStr = String(hVal);
        let hasDyn = false;
        tokenReplacements.forEach(tr => {
          if (e.id > tr.sourceEntryId && valStr.includes(tr.tokenValue)) {
            valStr = valStr.split(tr.tokenValue).join(`\${${tr.tokenName}}`);
            hasDyn = true;
          }
        });
        finalHeaders[hKey] = { val: valStr, isDynamic: hasDyn };
      }

      const headerKeys = Object.keys(finalHeaders);
      const hasHeaders = headerKeys.length > 0;
      const cookieKeys = exportCookies ? Object.keys(exportCookies) : [];
      const hasCookies = cookieKeys.length > 0;
      const hasTags = !!assignedSla;

      const formatParamsCode = () => {
        if (!hasHeaders && !hasCookies && !hasTags) return null;
        if (!hasHeaders && !hasCookies && hasTags) {
          return `{ tags: { sla_class: '${assignedSla}' } }`;
        }
        if (!hasCookies && !hasTags && headerKeys.length === 1 && headerKeys[0] === 'Content-Type' && finalHeaders['Content-Type'].val === 'application/json') {
          return `{ headers: { 'Content-Type': 'application/json' } }`;
        }

        const pLines = ['{'];
        if (hasHeaders) {
          pLines.push('  headers: {');
          headerKeys.forEach(k => {
            const hInfo = finalHeaders[k];
            const valExpr = hInfo.isDynamic ? `\`${hInfo.val}\`` : `'${escapeCodeString(hInfo.val)}'`;
            pLines.push(`    '${escapeCodeString(k)}': ${valExpr},`);
          });
          pLines.push('  },');
        }
        if (hasCookies) {
          pLines.push('  cookies: {');
          cookieKeys.forEach(k => {
            pLines.push(`    '${escapeCodeString(k)}': '${escapeCodeString(exportCookies[k])}',`);
          });
          pLines.push('  },');
        }
        if (hasTags) {
          pLines.push(`  tags: { sla_class: '${assignedSla}' },`);
        }
        pLines.push('}');
        return pLines.join(`\n${reqIndent}`);
      };

      const paramsCode = formatParamsCode();

      if (method === 'get') {
        if (paramsCode) {
          code += `${reqIndent}response = http.get(${reqUrlCode}, ${paramsCode});\n`;
        } else {
          code += `${reqIndent}response = http.get(${reqUrlCode});\n`;
        }
      } else if (method === 'post') {
        let postPayload = e.post_data ? JSON.stringify(e.post_data) : 'null';
        let hasDynamicTokensInBody = false;
        tokenReplacements.forEach(tr => {
          if (e.id > tr.sourceEntryId && postPayload.includes(tr.tokenValue)) {
            postPayload = postPayload.split(tr.tokenValue).join(`\${${tr.tokenName}}`);
            hasDynamicTokensInBody = true;
          }
        });

        const postBodyCode = hasDynamicTokensInBody ? `\`${postPayload}\`` : postPayload;
        if (paramsCode) {
          code += `${reqIndent}response = http.post(${reqUrlCode}, ${postBodyCode}, ${paramsCode});\n`;
        } else {
          code += `${reqIndent}response = http.post(${reqUrlCode}, ${postBodyCode});\n`;
        }
      } else {
        const bodyArg = (method === 'put' || method === 'patch') ? (e.post_data ? JSON.stringify(e.post_data) : 'null') : 'null';
        if (paramsCode) {
          code += `${reqIndent}response = http.request('${e.method}', ${reqUrlCode}, ${bodyArg}, ${paramsCode});\n`;
        } else {
          code += `${reqIndent}response = http.request('${e.method}', ${reqUrlCode});\n`;
        }
      }

      // Extraktionsregeln an diesem Quell-Request ausführen
      const extractionsForEntry = tokenDefinitions.filter(t => t.sourceEntryId === e.id);
      extractionsForEntry.forEach(t => {
        const r = t.rule;
        const vName = t.varName;
        const scope = (r.scope || '').toLowerCase();
        if (scope.includes('header') || r.extractorType === 'header') {
          const hName = r.extractPath || (r.scope || '').replace(/^Header:\s*/i, '').trim() || 'Authorization';
          code += `${reqIndent}// 🔑 Extrahiere Token aus Header: ${hName}\n`;
          code += `${reqIndent}${vName} = response.headers['${hName}'] || response.headers['${hName.toLowerCase()}'] || '';\n`;
        } else if (scope.includes('cookie') || r.extractorType === 'cookie') {
          const cName = r.extractPath || (r.scope || '').replace(/^Cookie:\s*/i, '').trim() || 'session';
          code += `${reqIndent}// 🔑 Extrahiere Token aus Cookie: ${cName}\n`;
          code += `${reqIndent}${vName} = (response.cookies['${cName}'] && response.cookies['${cName}'][0]) ? response.cookies['${cName}'][0].value : '';\n`;
        } else if (r.extractorType === 'boundary' && r.leftBoundary) {
          const safeLb = JSON.stringify(r.leftBoundary);
          const safeRb = JSON.stringify(r.rightBoundary || '"');
          code += `${reqIndent}// 🔑 Extrahiere Boundary-Token (LoadRunner LB/RB): ${vName}\n`;
          code += `${reqIndent}{\n`;
          code += `${reqIndent}  const _body = response.body || '';\n`;
          code += `${reqIndent}  const _lb = ${safeLb};\n`;
          code += `${reqIndent}  const _rb = ${safeRb};\n`;
          code += `${reqIndent}  const _s = _body.indexOf(_lb);\n`;
          code += `${reqIndent}  if (_s !== -1) {\n`;
          code += `${reqIndent}    const _from = _s + _lb.length;\n`;
          code += `${reqIndent}    const _e = _rb ? _body.indexOf(_rb, _from) : _body.length;\n`;
          code += `${reqIndent}    if (_e !== -1) ${vName} = _body.slice(_from, _e);\n`;
          code += `${reqIndent}  }\n`;
          code += `${reqIndent}}\n`;
        } else if (r.extractorType === 'html_input') {
          const fName = escapeCodeString(r.extractPath || vName);
          code += `${reqIndent}// 🔑 Extrahiere HTML Hidden Input: ${fName}\n`;
          code += `${reqIndent}{\n`;
          code += `${reqIndent}  const _m = (response.body || '').match(new RegExp('name=["\\']${fName}["\\'][^>]*value=["\\']([^"\\']+)["\\']', 'i'));\n`;
          code += `${reqIndent}  if (_m) ${vName} = _m[1];\n`;
          code += `${reqIndent}}\n`;
        } else if (r.extractorType === 'regex' && r.extractPath) {
          code += `${reqIndent}// 🔑 Extrahiere RegExp-Token: ${vName}\n`;
          code += `${reqIndent}{\n`;
          code += `${reqIndent}  const _m = (response.body || '').match(new RegExp(${JSON.stringify(r.extractPath)}));\n`;
          code += `${reqIndent}  if (_m) ${vName} = _m[1] || _m[0];\n`;
          code += `${reqIndent}}\n`;
        } else if (r.extractorType === 'json_body' || r.extractPath) {
          const path = r.extractPath || vName;
          code += `${reqIndent}// 🔑 Extrahiere JSON-Token: ${path}\n`;
          code += `${reqIndent}try { ${vName} = response.json('${path}') || response.json().${path}; } catch (_) { ${vName} = ''; }\n`;
        } else {
          code += `${reqIndent}// 🔑 Extrahiere dynamischen Wert: ${vName}\n`;
          if (t.tokenValue) {
            const safeVal = escapeCodeString(t.tokenValue);
            const escapedRegexVal = t.tokenValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            code += `${reqIndent}try {\n`;
            code += `${reqIndent}  const jsonBody = response.json();\n`;
            code += `${reqIndent}  ${vName} = jsonBody ? (jsonBody.${vName} || jsonBody.token || jsonBody.id || '${safeVal}') : '${safeVal}';\n`;
            code += `${reqIndent}} catch (_) {\n`;
            code += `${reqIndent}  const match = (response.body || '').match(/["']?(${escapedRegexVal})["']?/);\n`;
            code += `${reqIndent}  ${vName} = match ? match[1] : '${safeVal}';\n`;
            code += `${reqIndent}}\n`;
          } else {
            code += `${reqIndent}try { ${vName} = response.json().${vName}; } catch (_) { ${vName} = ''; }\n`;
          }
        }
      });

      // Verifikationen (Status-Checks)
      if (verificationActive && e.status) {
        code += `${reqIndent}check(response, { 'status is ${e.status}': (r) => r.status === ${e.status} });\n`;
      } else if (specificVerifications.some(sv => sv.scope === `Request #${e.id}`)) {
        code += `${reqIndent}check(response, { 'status is ${e.status}': (r) => r.status === ${e.status} });\n`;
      }

      // Benutzerdefinierte Checks
      checkRules.forEach(cr => {
        if (!cr.scope || cr.scope === 'All requests' || cr.scope === `Request #${e.id}`) {
          const checkDesc = escapeCodeString(cr.description || 'check assertion');
          const checkVal = escapeCodeString(cr.tokenValue || '');
          if (checkVal) {
            code += `${reqIndent}check(response, { '${checkDesc}': (r) => (r.body || '').includes('${checkVal}') });\n`;
          } else {
            code += `${reqIndent}check(response, { '${checkDesc}': (r) => r.status >= 200 && r.status < 400 });\n`;
          }
        }
      });
    }

    // Am Ende alle verbleibenden Gruppen schließen
    while (currentStack.length > 0) {
      const closedTx = currentStack.pop();
      const closeIndent = '  '.repeat(currentStack.length + 1);
      code += `${closeIndent}  // Denkzeit am Ende der Gruppe '${escapeCodeString(closedTx.name)}'\n`;
      code += `${closeIndent}  sleep(getSleepTime(1.0));\n`;
      code += `${closeIndent}});\n\n`;
    }

    code += `}\n`;
    this.generatedScript = code;
  }
};
