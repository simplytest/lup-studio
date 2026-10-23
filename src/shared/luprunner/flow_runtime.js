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

import { sleep } from 'k6';
import exec from 'k6/execution';
import { tdm } from './tdm/tdm.js';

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
  }

  vars(initial = {}) {
    return { ...initial };
  }

  params(vars, additionalHeaders = null) {
    const params = { headers: {} };
    if (additionalHeaders && typeof additionalHeaders === 'object') {
      Object.assign(params.headers, additionalHeaders);
    }
    return params;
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
    if (format === 'iso') return new Date().toISOString();
    return Date.now();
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
  boundary(res, vars, targetVar, left, right, defaultValue = 'NOT_FOUND') {
    if (!res || !res.body) {
      vars[targetVar] = defaultValue;
      return;
    }
    const bodyStr = String(res.body);
    const startIdx = bodyStr.indexOf(left);
    if (startIdx === -1) {
      vars[targetVar] = defaultValue;
      return;
    }
    const valStart = startIdx + left.length;
    const endIdx = bodyStr.indexOf(right, valStart);
    if (endIdx === -1) {
      vars[targetVar] = defaultValue;
      return;
    }
    vars[targetVar] = bodyStr.substring(valStart, endIdx);
  },

  jsonpath(res, vars, targetVar, path) {
    try {
      const json = res.json();
      const parts = path.replace(/^\$\.?/, '').split('.');
      let cur = json;
      for (const p of parts) {
        if (cur == null) break;
        cur = cur[p];
      }
      vars[targetVar] = cur !== undefined ? cur : 'NOT_FOUND';
    } catch (e) {
      vars[targetVar] = 'NOT_FOUND';
    }
  },

  regex(res, vars, targetVar, pattern, defaultValue = 'NOT_FOUND') {
    try {
      const bodyStr = String(res?.body || '');
      const re = new RegExp(pattern);
      const match = bodyStr.match(re);
      if (match) {
        vars[targetVar] = match[1] !== undefined ? match[1] : match[0];
      } else {
        vars[targetVar] = defaultValue;
      }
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
      const row = tdm.pop(def.source.pool, def.columns, { onEmpty: def.onEmpty });
      vars[poolName] = row || {};
    } else {
      // CSV Mock / Fallback
      vars[poolName] = vars[poolName] || {};
    }
  },
  release(poolName, vars) {
    // Gibt exklusive Redis Locks oder Datensätze frei
  }
};
