/**
 * luprunner TDM Client Library (k6 / JavaScript)
 * Generische, extrem performante Testdaten-Zugriffs-API direkt über Redis (RESP).
 * 
 * Features:
 *   - Lifecycle: connect() in init, disconnect() in teardown
 *   - Spaltenbasiertes Buffering: getRecord() puffert zeilenweise pro Spalte (Batch-Prefetching).
 *   - Dynamischer Spaltenfilter: Jeder Call liefert EXAKT die angeforderten Spalten zurück.
 *   - Bedarfsgerechtes Nachholen: Nur Spalten, deren lokaler Buffer leer ist, werden im konfigurierten Batch aus Redis geholt.
 *   - Unbenutzte Spalten verfallen am Ende sauber ohne Speicherleck.
 *   - Schreibend: writeValue() und writeRecord() zum Rückspeichern von Testdaten (Chaining)
 *   - Virtuelle Spalten: Atomare Redis-Sequenzen (INCRBY) oder native Redis Lua-Skripte
 *   - Pool-Erschöpfung: Wirft bei leeren Unique-Spalten einen klaren Fehler zum Testabbruch
 */

import redis from 'k6/x/redis';

export class TdmClient {
  /**
   * @param {string} [redisUrl] - z. B. 'redis://localhost:6380' oder 'redis://luprunner-redis:6379'
   * @param {number} [defaultBatchSize=10] - Standard-Batchgröße für lokales Nachholen pro Spalte
   */
  constructor(redisUrl = null, defaultBatchSize = 10) {
    this.redisUrl = redisUrl || (__ENV && __ENV.LUP_REDIS_URL) || 'redis://localhost:6380';
    this.defaultBatchSize = Math.max(1, parseInt(defaultBatchSize || 10, 10));
    this.client = null;

    // Spalten-Buffer: { [poolName]: { [columnName]: string[] } }
    this.columnBuffers = {};
  }

  /**
   * Verbindung zu Redis herstellen (Aufruf in init-Phase)
   * @param {string} [url] - Optionale Überschreibung der Redis-URL
   */
  connect(url = null) {
    if (url) this.redisUrl = url;
    if (!this.client) {
      this.client = new redis.Client(this.redisUrl);
    }
    return this;
  }

  /**
   * Verbindung zu Redis sauber trennen (Aufruf in teardown-Phase).
   * Verwirft alle verbliebenen gepufferten Spaltenwerte.
   */
  disconnect() {
    this.columnBuffers = {};
    if (this.client && typeof this.client.close === 'function') {
      try {
        this.client.close();
      } catch (e) {
        // Ignorieren falls bereits geschlossen
      }
    }
    this.client = null;
  }

  /**
   * Setzt den lokalen Spalten-Buffer manuell zurück.
   * @param {string} [poolName] - Optional: Nur diesen Pool leeren
   * @param {string} [columnName] - Optional: Nur diese Spalte leeren
   */
  clearBuffer(poolName = null, columnName = null) {
    if (!poolName) {
      this.columnBuffers = {};
    } else if (!columnName) {
      delete this.columnBuffers[poolName];
    } else if (this.columnBuffers[poolName]) {
      delete this.columnBuffers[poolName][columnName];
    }
  }

  /**
   * Erzeugt ein dynamisches Proxy-Objekt ('vars') für den angegebenen Testdaten-Pool.
   * 
   * Verhalten:
   *   - vars.SPALTE: Bleibt während der gesamten VU-Iteration stabil (Iteration-Scope).
   *                  Wird beim ersten Zugriff in der Iteration geladen und zwischengespeichert.
   *   - vars.next.SPALTE: Holt bei JEDEM Zugriff sofort den nächsten Wert aus dem Spalten-Puffer (Occurrence-Scope).
   *   - Case-Insensitive: vars.passwort, vars.PASSWORT und vars.Passwort greifen auf dieselbe Spalte zu.
   * 
   * @param {string} poolName - Name des Testdaten-Pools (z. B. 'customer_pool')
   * @param {Object} [options]
   * @param {number} [options.batchSize] - Optionale Batch-Größe für Puffer-Nachladen (Standard: this.defaultBatchSize)
   * @returns {Object} Proxy-Objekt 'vars'
   */
  bind(poolName, options = {}) {
    const self = this;
    const batchSize = (options && options.batchSize) || this.defaultBatchSize;

    // Lokaler Cache für die aktuelle Iteration: { [colKey]: string }
    let iterationCache = {};
    let lastIter = -1;

    const getIterationId = () => {
      if (typeof __ITER !== 'undefined') return __ITER;
      try {
        if (typeof exec !== 'undefined' && exec.vu) return exec.vu.iterationInInstance;
      } catch (e) {}
      return 0;
    };

    const nextHandler = {
      get(target, prop) {
        if (typeof prop !== 'string' || prop === 'then' || prop === 'toJSON') {
          return undefined;
        }
        return self.getNextValue(poolName, prop, batchSize);
      }
    };

    const nextProxy = new Proxy({}, nextHandler);

    const mainHandler = {
      get(target, prop) {
        if (prop === 'next') {
          return nextProxy;
        }
        if (typeof prop !== 'string' || prop === 'then' || prop === 'toJSON') {
          return undefined;
        }

        // Iterations-Wechsel prüfen
        const currentIter = getIterationId();
        if (currentIter !== lastIter) {
          iterationCache = {};
          lastIter = currentIter;
        }

        const normalizedKey = prop.toLowerCase();
        if (!(normalizedKey in iterationCache)) {
          iterationCache[normalizedKey] = self.getNextValue(poolName, prop, batchSize);
        }
        return iterationCache[normalizedKey];
      }
    };

    return new Proxy({}, mainHandler);
  }

  /**
   * Holt den nächsten Wert für eine bestimmte Spalte aus dem lokalen Buffer.
   * Ist der Buffer leer, wird ein neuer Batch von batchSize Werten genau für diese
   * Spalte aus Redis nachgeladen.
   * 
   * @param {string} poolName
   * @param {string} colName
   * @param {number} [batchSize]
   * @returns {string} Nächster Spaltenwert
   */
  getNextValue(poolName, colName, batchSize = null) {
    if (!this.client) this.connect();

    if (!this.columnBuffers[poolName]) {
      this.columnBuffers[poolName] = {};
    }

    let colBuf = this.columnBuffers[poolName][colName];
    if (!colBuf || colBuf.length === 0) {
      const fetchCount = batchSize ? Math.max(1, parseInt(batchSize, 10)) : this.defaultBatchSize;
      colBuf = this._fetchColumnBatch(poolName, colName, fetchCount);
      this.columnBuffers[poolName][colName] = colBuf;
    }

    return colBuf.length > 0 ? colBuf.shift() : '';
  }

  /**
   * Liest einen einzelnen logischen Datensatz (Record).
   * Liefert eine Map { [col]: wert }, die EXAKT die im Aufruf geforderten Spalten enthält.
   * Nur Spalten, deren lokaler Puffer leer ist, holen einen neuen Batch aus Redis.
   * Andere Spalten-Puffer bleiben unberührt; nicht mehr abgerufene Spalten verfallen am Ende.
   * 
   * @param {string} poolName - Name des Testdaten-Pools (z. B. 'checkout_pool')
   * @param {string[]} columnNames - Beliebig viele Spalten (z. B. ['col1', 'col2', 'col5'])
   * @param {number} [batchSize] - Optionale Batch-Größe für Nachholen bei leerem Buffer (Standard: 10)
   * @returns {Object} Record-Objekt mit genau den angefragten Spalten: { col1: '...', col2: '...', col5: '...' }
   */
  getRecord(poolName, columnNames, batchSize = null) {
    if (!columnNames || columnNames.length === 0) return {};

    const record = {};
    for (const colName of columnNames) {
      record[colName] = this.getNextValue(poolName, colName, batchSize);
    }
    return record;
  }

  /**
   * Liest mehrere logische Records (z. B. für Bulk-Verarbeitung).
   * @param {string} poolName - Name des Testdaten-Pools
   * @param {string[]} columnNames - Array von Spaltennamen
   * @param {number} [count=1] - Anzahl der gewünschten Records
   * @param {number} [batchSize] - Batch-Größe für das Nachholen
   * @returns {Object[]} Liste von Record-Objekten
   */
  getRecords(poolName, columnNames, count = 1, batchSize = null) {
    if (!columnNames || columnNames.length === 0) return [];

    const num = Math.max(1, parseInt(count || 1, 10));
    const effectiveBatch = batchSize ? Math.max(num, parseInt(batchSize, 10)) : Math.max(num, this.defaultBatchSize);
    const records = [];

    for (let i = 0; i < num; i++) {
      records.push(this.getRecord(poolName, columnNames, effectiveBatch));
    }
    return records;
  }

  /**
   * Holt einen Batch von Werten für eine einzelne Spalte direkt aus Redis.
   * @private
   */
  _fetchColumnBatch(poolName, colName, batchSize = 10) {
    const count = Math.max(1, parseInt(batchSize || 10, 10));
    const values = [];

    const uniqueKey = `prod:pool:${poolName}:col:${colName}:unique`;
    const reusableKey = `prod:pool:${poolName}:col:${colName}:reusable`;
    const seqKey = `prod:pool:${poolName}:col:${colName}:seq`;
    const luaKey = `prod:pool:${poolName}:col:${colName}:lua`;

    // 1. UNIQUE-SPALTE (LPOP atomar verbrauchen)
    const uniqueLen = this.client.llen(uniqueKey);
    if (uniqueLen !== null && uniqueLen > 0) {
      for (let i = 0; i < count; i++) {
        const val = this.client.lpop(uniqueKey);
        if (val === null || val === undefined || val === '') {
          if (values.length === 0) {
            throw new Error(`[TDM] Pool '${poolName}' erschöpft: Spalte '${colName}' hat keine weiteren Einträge.`);
          }
          break; // Weniger als batchSize übrig, aber vorhandene Werte werden geliefert
        }
        values.push(String(val));
      }
      return values;
    }

    // 2. REUSABLE-SPALTE (Zufällige Wiederverwendung per LINDEX)
    const reusableLen = this.client.llen(reusableKey);
    if (reusableLen !== null && reusableLen > 0) {
      for (let i = 0; i < count; i++) {
        const randIdx = Math.floor(Math.random() * reusableLen);
        const val = this.client.lindex(reusableKey, randIdx);
        values.push(val !== null && val !== undefined ? String(val) : '');
      }
      return values;
    }

    // 3. VIRTUELLE SEQUENZ (Atomare Reservierung in Redis)
    const seqExists = this.client.exists(seqKey);
    if (seqExists) {
      // Mit einem einzigen INCRBY atomar count IDs reservieren
      const endVal = Number(this.client.incrby(seqKey, count));
      const startVal = endVal - count + 1;
      for (let v = startVal; v <= endVal; v++) {
        values.push(String(v));
      }
      return values;
    }

    // 4. VIRTUELLES LUA-SKRIPT (EVAL in Redis)
    const luaScript = this.client.get(luaKey);
    if (luaScript) {
      for (let i = 0; i < count; i++) {
        try {
          const val = this.client.eval(luaScript, [], []);
          values.push(val !== null && val !== undefined ? String(val) : '');
        } catch (err) {
          values.push(`ERR_LUA: ${err.message}`);
        }
      }
      return values;
    }

    // 5. Fallback für noch nicht befüllte Spalten
    for (let i = 0; i < count; i++) {
      values.push('');
    }
    return values;
  }

  /**
   * Schreibender Zugriff: Schreibt einen Wert in eine Spalte zurück.
   * @param {string} poolName - Ziel-Tabelle
   * @param {string} columnName - Ziel-Spalte
   * @param {string|number} value - Zu schreibender Wert
   * @param {'append'|'prepend'} [mode='append'] - 'append' (RPUSH) oder 'prepend' (LPUSH)
   * @returns {number} Neue Länge der Spalte in Redis
   */
  writeValue(poolName, columnName, value, mode = 'append') {
    if (!this.client) this.connect();
    const strVal = String(value);

    // Zielkey ermitteln (Standard: unique)
    let targetKey = `prod:pool:${poolName}:col:${columnName}:unique`;
    if (this.client.exists(`prod:pool:${poolName}:col:${columnName}:reusable`)) {
      targetKey = `prod:pool:${poolName}:col:${columnName}:reusable`;
    }

    if (mode === 'prepend') {
      return this.client.lpush(targetKey, strVal);
    } else {
      return this.client.rpush(targetKey, strVal);
    }
  }

  /**
   * Schreibender Zugriff: Schreibt ein ganzes Record-Objekt in mehrere Spalten zurück.
   * @param {string} poolName - Ziel-Tabelle
   * @param {Object} recordObj - z. B. { order_id: 'ORD-9912', token: 'TOK-X' }
   * @param {'append'|'prepend'} [mode='append']
   */
  writeRecord(poolName, recordObj, mode = 'append') {
    if (!recordObj || typeof recordObj !== 'object') return;
    for (const [colName, val] of Object.entries(recordObj)) {
      this.writeValue(poolName, colName, val, mode);
    }
  }
}
