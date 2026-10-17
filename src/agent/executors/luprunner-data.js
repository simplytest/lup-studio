import http from 'k6/http';
import { fail } from 'k6';

/**
 * Luprunner Test Data Client für k6 Lasttests
 * 
 * Features:
 *  - Spaltenweises Lesen zu einer logischen Row
 *  - Batch-Prefetching (Standard >= 10 Rows pro VU) zur Minimierung von Roundtrips
 *  - Hard-Fail bei Erschöpfung des Unique-Pools
 */
export class TestDataFeed {
  constructor(poolName, columns, options = {}) {
    this.poolName = poolName;
    this.columns = columns;
    this.batchSize = options.batchSize || 10;
    const baseController = (typeof __ENV !== 'undefined' && __ENV.LUP_CONTROLLER_URL) ? __ENV.LUP_CONTROLLER_URL : 'http://localhost:9100';
    this.feedUrl = options.feedUrl || `${baseController}/api/v1/tdm/feed`;
    this.buffer = [];
  }

  /**
   * Liefert die nächste logische Zeile aus dem VU-Memory-Puffer.
   * Lädt bei leerem Puffer atomar einen neuen Batch nach.
   */
  nextRow() {
    if (this.buffer.length === 0) {
      this._refillBuffer();
    }
    return this.buffer.shift();
  }

  _refillBuffer() {
    const payload = JSON.stringify({
      columns: this.columns,
      count: this.batchSize
    });

    const res = http.post(`${this.feedUrl}/${this.poolName}/batch`, payload, {
      headers: { 'Content-Type': 'application/json' },
      timeout: '5s'
    });

    if (res.status !== 200) {
      fail(`[TDM Hard-Fail] Testdaten-Abruf für Pool '${this.poolName}' fehlgeschlagen mit HTTP ${res.status}: ${res.body}`);
    }

    const data = res.json();
    if (!data.rows || data.rows.length === 0) {
      fail(`[TDM Hard-Fail] Testdaten-Pool '${this.poolName}' ist leer (Spalte: ${data.exhausted_column || 'unique'}). Test abgebrochen.`);
    }

    this.buffer = data.rows;

    if (data.exhausted) {
      console.warn(`[TDM Info] Letzter Batch für Pool '${this.poolName}' geladen (${this.buffer.length} Zeilen übrig, Spalte '${data.exhausted_column}' erschöpft).`);
    }
  }
}

export function createDataFeed(poolName, columns, options) {
  return new TestDataFeed(poolName, columns, options);
}
