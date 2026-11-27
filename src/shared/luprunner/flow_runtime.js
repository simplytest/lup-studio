/**
 * flow_runtime.js
 * Laufzeitbibliothek für generierte k6-Skripte im Luprunner Flow Studio.
 * Wird an Agenten verteilt und kapselt:
 * - Variablen & Scope
 * - Denkzeit-Übersteuerung (recorded / none / random / fixed)
 * - Pacing (Iterationsdauern)
 * - Extraktoren (Boundary, JSONPath, Regex)
 * - Checks & Fehlerbehandlung
 * - Testdaten-Handling (unterstützt tdm.js)
 * - VU-Lifecycle Hooks (onVuFinish)
 */

import { sleep, group } from 'k6';
import { Trend } from 'k6/metrics';
import exec from 'k6/execution';
import { TdmClient } from '../tdm.js';
import { formatDate } from '../flow/expr/date_formats.js';

let txTrend = null;
try {
  txTrend = new Trend('flow_transaction_duration', true);
} catch (e) {
  // Fallback in Testumgebungen ohne k6/metrics
}

// Testdaten-Zugriff über den TDM-Client (Redis). Verbindung erfolgt lazy beim ersten Zugriff.
const tdm = new TdmClient();

export class StopIteration extends Error {
  constructor(message = 'Iteration abgebrochen') {
    super(message);
    this.name = 'StopIteration';
  }
}

class FlowRuntime {
  constructor() {
    this.last = { status: 0, time: 0 };
    this._vuFinished = false;
    this._activeTransactions = [];
  }

  trackThink(ms) {
    if (this._activeTransactions.length > 0 && ms > 0) {
      for (const tx of this._activeTransactions) {
        tx.thinkTimeMs += ms;
      }
    }
  }

  transaction(name, options, fn) {
    if (typeof options === 'function') {
      fn = options;
      options = {};
    }
    const ignoreThink = options?.ignore_think_time !== false;
    const txState = { name, thinkTimeMs: 0 };
    this._activeTransactions.push(txState);
    const t0 = Date.now();

    const runBody = () => {
      try {
        fn();
      } finally {
        const idx = this._activeTransactions.indexOf(txState);
        if (idx !== -1) {
          this._activeTransactions.splice(idx, 1);
        }
        const elapsed = Date.now() - t0;
        const netDuration = ignoreThink ? Math.max(0, elapsed - txState.thinkTimeMs) : elapsed;
        if (txTrend && typeof txTrend.add === 'function') {
          txTrend.add(netDuration, { transaction: name, mode: ignoreThink ? 'net' : 'gross' });
        }
        if (options?.sla_ms && netDuration > options.sla_ms) {
          console.warn(`[SLA BREACH] Transaktion "${name}": ${netDuration}ms > SLA ${options.sla_ms}ms`);
        }
      }
    };

    if (typeof group === 'function') {
      group(name, runBody);
    } else {
      runBody();
    }
  }

  vars(initial = {}) {
    return { ...initial };
  }

  params(vars, options = null) {
    const params = { headers: {} };
    if (options && typeof options === 'object') {
      if (options.headers && typeof options.headers === 'object') {
        Object.assign(params.headers, options.headers);
      } else if (!options.cookies && !options.headers) {
        Object.assign(params.headers, options);
      }
      if (options.cookies && typeof options.cookies === 'object') {
        params.cookies = options.cookies;
      }
      if (options.tags) params.tags = options.tags;
    }
    return params;
  }

  buildUrl(baseUrl, query = null) {
    if (!query || typeof query !== 'object' || Object.keys(query).length === 0) return baseUrl;
    const parts = [];
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
      }
    }
    if (parts.length === 0) return baseUrl;
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}${parts.join('&')}`;
  }

  uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  randomString(length = 8) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let res = '';
    for (let i = 0; i < length; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return res;
  }

  now(format = 'epoch_ms') {
    const key = String(format || 'epoch_ms');
    // Epoch-Formate bleiben numerisch (Abwärtskompatibilität zu Date.now()).
    if (key === 'epoch_ms') return Date.now();
    if (key === 'epoch_s') return Math.floor(Date.now() / 1000);
    // Alle übrigen Presets sowie "custom:<strftime>" über den Standard-Katalog.
    return formatDate(new Date(), key);
  }

  stopVu() {
    this._vuFinished = true;
    throw new StopIteration('VU beendet');
  }

  checkVuFinish(vars, finishCallback) {
    // Führt VU Finish aus, wenn VU fertig ist oder die Testdauer zu Ende geht
    if (finishCallback && typeof finishCallback === 'function') {
      try {
        finishCallback();
      } catch (e) {
        console.error('Fehler bei VU Finish:', e);
      }
    }
  }
}

export const flow = new FlowRuntime();

/**
 * Denkzeit-Helfer mit Laufzeit-Übersteuerung
 */
class ThinkManager {
  constructor() {
    this.config = {
      override: __ENV.LUP_THINK_MODE || 'as_configured',
      factor: parseFloat(__ENV.LUP_THINK_FACTOR || '1.0')
    };
  }

  configure(cfg) {
    if (cfg) Object.assign(this.config, cfg);
  }

  think(nodeConfig) {
    const override = __ENV.LUP_THINK_MODE || this.config.override || 'as_configured';
    const factor = parseFloat(__ENV.LUP_THINK_FACTOR || this.config.factor || '1.0');

    if (override === 'all_none') return;

    let durationMs = 0;
    const mode = override === 'all_recorded' ? 'recorded' : (override === 'all_random' ? 'random' : (nodeConfig?.mode || 'none'));

    if (mode === 'none') {
      return;
    } else if (mode === 'recorded') {
      durationMs = nodeConfig?.recorded_ms || 0;
    } else if (mode === 'fixed') {
      durationMs = nodeConfig?.fixed_ms || 0;
    } else if (mode === 'random') {
      const max = nodeConfig?.max_ms || nodeConfig?.recorded_ms || 3000;
      durationMs = Math.random() * max;
    }

    const finalMs = durationMs * factor;
    if (finalMs > 0) {
      flow.trackThink(finalMs);
      sleep(finalMs / 1000);
    }
  }
}

const thinkManager = new ThinkManager();
export const think = (cfg) => thinkManager.think(cfg);
think.configure = (cfg) => thinkManager.configure(cfg);

/**
 * Pacing-Helfer
 */
export const pacing = {
  start() {
    return Date.now();
  },
  end(startTimeMs, options = { mode: 'fixed', seconds: 15 }) {
    if (!options || options.mode === 'none') return;
    const elapsedSec = (Date.now() - startTimeMs) / 1000;
    const targetSec = options.seconds || 0;
    const waitSec = targetSec - elapsedSec;
    if (waitSec > 0) {
      sleep(waitSec);
    }
  }
};

/**
 * Extraktionshelfer
 */
export const extract = {
  boundary(res, vars, targetVar, left, right, defaultValue = 'NOT_FOUND', ordinal = 1, source = 'body') {
    try {
      const content = source === 'header' 
        ? Object.entries(res?.headers || {}).map(([k, v]) => `${k}: ${v}`).join('\n')
        : String(res?.body || '');

      if (!content || !left) {
        vars[targetVar] = defaultValue;
        return;
      }

      const matches = [];
      let startPos = 0;
      while (true) {
        const leftIdx = content.indexOf(left, startPos);
        if (leftIdx === -1) break;
        const valStart = leftIdx + left.length;
        const rightIdx = right ? content.indexOf(right, valStart) : content.length;
        if (rightIdx === -1) break;
        matches.push(content.substring(valStart, rightIdx));
        startPos = right ? rightIdx + right.length : content.length;
      }

      if (matches.length === 0) {
        vars[targetVar] = defaultValue;
        return;
      }

      if (ordinal === 'all') {
        vars[targetVar] = matches;
      } else if (ordinal === 'random') {
        vars[targetVar] = matches[Math.floor(Math.random() * matches.length)];
      } else if (ordinal === -1 || ordinal === 'last') {
        vars[targetVar] = matches[matches.length - 1];
      } else {
        const idx = Math.max(0, parseInt(ordinal, 10) - 1);
        vars[targetVar] = matches[idx] !== undefined ? matches[idx] : defaultValue;
      }
    } catch (e) {
      vars[targetVar] = defaultValue;
    }
  },

  jsonpath(res, vars, targetVar, path, defaultValue = 'NOT_FOUND') {
    try {
      const json = res.json();
      if (!json) {
        vars[targetVar] = defaultValue;
        return;
      }
      const cleanPath = path.replace(/^\$\.?/, '');
      const segments = cleanPath.split(/\.|\[(\d+)\]/).filter(Boolean);
      let cur = json;
      for (const seg of segments) {
        if (cur == null) break;
        cur = cur[seg];
      }
      vars[targetVar] = cur !== undefined ? cur : defaultValue;
    } catch (e) {
      vars[targetVar] = defaultValue;
    }
  },

  regex(res, vars, targetVar, pattern, group = 1, defaultValue = 'NOT_FOUND', ordinal = 1, source = 'body') {
    try {
      let content = '';
      if (source === 'header') {
        content = Object.entries(res?.headers || {}).map(([k, v]) => `${k}: ${v}`).join('\n');
      } else if (source === 'url') {
        content = String(res?.url || '');
      } else {
        content = String(res?.body || '');
      }

      const flags = pattern.startsWith('/') && pattern.lastIndexOf('/') > 0 ? '' : 'g';
      const re = new RegExp(pattern, flags);
      const matches = [];
      let match;

      while ((match = re.exec(content)) !== null) {
        const val = match[group] !== undefined ? match[group] : match[0];
        matches.push(val);
        if (!flags.includes('g')) break;
      }

      if (matches.length === 0) {
        vars[targetVar] = defaultValue;
        return;
      }

      if (ordinal === 'all') {
        vars[targetVar] = matches;
      } else if (ordinal === 'random') {
        vars[targetVar] = matches[Math.floor(Math.random() * matches.length)];
      } else if (ordinal === -1 || ordinal === 'last') {
        vars[targetVar] = matches[matches.length - 1];
      } else {
        const idx = Math.max(0, parseInt(ordinal, 10) - 1);
        vars[targetVar] = matches[idx] !== undefined ? matches[idx] : defaultValue;
      }
    } catch (e) {
      vars[targetVar] = defaultValue;
    }
  },

  header(res, vars, targetVar, headerName, defaultValue = 'NOT_FOUND', stripPrefix = '') {
    try {
      const headers = res?.headers || {};
      const val = headers[headerName] || headers[headerName.toLowerCase()];
      vars[targetVar] = val !== undefined
        ? (stripPrefix && String(val).startsWith(stripPrefix) ? String(val).slice(stripPrefix.length) : val)
        : defaultValue;
    } catch (e) {
      vars[targetVar] = defaultValue;
    }
  },

  cookie(res, vars, targetVar, cookieName, defaultValue = 'NOT_FOUND') {
    try {
      if (res?.cookies && res.cookies[cookieName] && res.cookies[cookieName].length > 0) {
        vars[targetVar] = res.cookies[cookieName][0].value;
        return;
      }
      const sc = res?.headers?.['Set-Cookie'] || res?.headers?.['set-cookie'];
      if (sc) {
        const re = new RegExp(`${cookieName}=([^;]+)`);
        const m = String(sc).match(re);
        if (m) {
          vars[targetVar] = m[1];
          return;
        }
      }
      vars[targetVar] = defaultValue;
    } catch (e) {
      vars[targetVar] = defaultValue;
    }
  },

  css(res, vars, targetVar, selector, attr = 'value', defaultValue = 'NOT_FOUND') {
    try {
      if (typeof res?.html === 'function') {
        const doc = res.html();
        const sel = doc.find(selector);
        if (sel && sel.size() > 0) {
          vars[targetVar] = attr === 'text' ? sel.text() : (sel.attr(attr) || defaultValue);
          return;
        }
      }
      vars[targetVar] = defaultValue;
    } catch (e) {
      vars[targetVar] = defaultValue;
    }
  }
};

/**
 * Checks & Assertionen
 */
export const checks = {
  status(res, expectedStatus, onFail = 'continue') {
    flow.last.status = res?.status || 0;
    const passed = res?.status === expectedStatus;
    if (!passed) checks._handleFail(`Status erwartet: ${expectedStatus}, erhalten: ${res?.status}`, onFail);
    return passed;
  },

  duration(res, maxDurationMs, onFail = 'continue') {
    const d = res?.timings?.duration || 0;
    flow.last.time = d;
    const passed = d <= maxDurationMs;
    if (!passed) checks._handleFail(`Dauer überschritten: ${d} ms > ${maxDurationMs} ms`, onFail);
    return passed;
  },

  bodyContains(res, text, onFail = 'continue') {
    const passed = String(res?.body || '').includes(text);
    if (!passed) checks._handleFail(`Text nicht in Antwort gefunden: "${text}"`, onFail);
    return passed;
  },

  header(res, headerName, expectedValue, onFail = 'continue') {
    const headers = res?.headers || {};
    const val = headers[headerName] || headers[headerName.toLowerCase()];
    const passed = String(val) === String(expectedValue);
    if (!passed) checks._handleFail(`Header '${headerName}' erwartet: "${expectedValue}", erhalten: "${val}"`, onFail);
    return passed;
  },

  _handleFail(msg, onFail) {
    if (onFail === 'stop_iteration') throw new StopIteration(msg);
    if (onFail === 'stop_vu') flow.stopVu();
    if (onFail === 'abort_test') exec.test.abort(msg);
  }
};

/**
 * Testdaten-Manager
 */
export const testdata = {
  _defs: {},
  define(definitions) {
    testdata._defs = definitions;
    return testdata;
  },
  fetch(poolName, vars) {
    const def = testdata._defs[poolName];
    if (!def) return;
    if (def.source?.type === 'redis') {
      const columns = Array.isArray(def.columns) ? def.columns : [];
      vars[poolName] = tdm.getRecord(def.source.pool, columns);
    } else {
      // CSV Mock / Fallback
      vars[poolName] = vars[poolName] || {};
    }
  },
  release(poolName, vars) {
    // Gibt exklusive Redis Locks oder Datensätze frei
  }
};
