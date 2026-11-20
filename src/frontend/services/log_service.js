/**
 * log_service.js
 * Zentraler, persistenter Logging- und Event-Service für LuP Studio.
 * Speichert Systemmeldungen (Info, Warning, Error, Success) persistent im LocalStorage.
 * Unterstützt Echtzeit-Listener und Benachrichtigung im AppHeader.
 *
 * Zusätzlich werden alle Einträge in die persistente Datei <log_root>/frontend/ui.log
 * geschrieben – in der Desktop-App über den Electron-IPC-Kanal (window.luprunnerLog),
 * im Web-Fallback über den Backend-Endpunkt /api/v1/system/ui-log. Dort greift die
 * tägliche Rotation mit 10 Tagen Aufbewahrung (siehe src/logging_setup.py).
 */

const STORAGE_KEY = 'luprunner_system_logs';
const MAX_LOGS = 500;

// Ziel-Datei für persistierte UI-Logs (Teil des einheitlichen Log-Baums).
const PERSIST_COMPONENT = 'frontend';
const PERSIST_FILENAME = 'ui.log';

export class LogService {
  constructor() {
    this.logs = this.loadLogs();
    this.listeners = new Set();
    // Puffer für die gebündelte Datei-Persistenz (verhindert IPC-/HTTP-Flut).
    this._persistQueue = [];
    this._flushTimer = null;
  }

  loadLogs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.warn('Fehler beim Laden der System-Logs aus localStorage:', e);
      return [];
    }
  }

  saveLogs() {
    try {
      // Begrenzung auf die letzten MAX_LOGS Einträge
      if (this.logs.length > MAX_LOGS) {
        this.logs = this.logs.slice(-MAX_LOGS);
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.logs));
    } catch (e) {
      console.warn('Fehler beim Speichern der System-Logs:', e);
    }
  }

  /**
   * Fügt einen Log-Eintrag hinzu.
   * @param {'info'|'warning'|'error'|'success'} level - Schweregrad
   * @param {string} message - Meldungstext
   * @param {string} source - Herkunft / Modul (z. B. 'HAR Studio', 'Session', 'Recorder')
   * @param {any} details - Optionale Zusatzdaten (Objekt oder Text)
   * @param {boolean} notifyHeader - Ob die Meldung auch sofort im AppHeader als Toast angezeigt werden soll
   */
  log(level = 'info', message = '', source = 'System', details = null, notifyHeader = true) {
    const now = new Date();
    const timeFormatted = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const dateFormatted = now.toLocaleDateString('de-DE');

    const entry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: now.getTime(),
      timeFormatted,
      dateFormatted,
      level,
      source,
      message: String(message),
      details: details ? (typeof details === 'object' ? JSON.stringify(details, null, 2) : String(details)) : null
    };

    this.logs.push(entry);
    this.saveLogs();
    this._enqueuePersist(entry);

    // Listener benachrichtigen (z. B. UI Aktualisierung)
    this.notifyListeners(entry);

    // Optional im App-Header als Toast anzeigen
    if (notifyHeader && window.luprunnerNotify) {
      window.luprunnerNotify(message, level);
    }

    return entry;
  }

  info(message, source = 'System', details = null, notifyHeader = true) {
    return this.log('info', message, source, details, notifyHeader);
  }

  success(message, source = 'System', details = null, notifyHeader = true) {
    return this.log('success', message, source, details, notifyHeader);
  }

  warn(message, source = 'System', details = null, notifyHeader = true) {
    return this.log('warning', message, source, details, notifyHeader);
  }

  error(message, source = 'System', details = null, notifyHeader = true) {
    return this.log('error', message, source, details, notifyHeader);
  }

  getLogs() {
    return [...this.logs];
  }

  getFilteredLogs({ level = 'all', query = '' } = {}) {
    const q = (query || '').trim().toLowerCase();
    return this.logs.filter(entry => {
      if (level !== 'all' && entry.level !== level) {
        return false;
      }
      if (q) {
        const inMsg = (entry.message || '').toLowerCase().includes(q);
        const inSrc = (entry.source || '').toLowerCase().includes(q);
        const inDet = (entry.details || '').toLowerCase().includes(q);
        return inMsg || inSrc || inDet;
      }
      return true;
    });
  }

  clearLogs() {
    this.logs = [];
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    this.notifyListeners(null);
  }

  /**
   * Reiht einen Log-Eintrag für die gebündelte Datei-Persistenz ein.
   * Der eigentliche Schreibvorgang erfolgt gesammelt (siehe _flushPersist).
   */
  _enqueuePersist(entry) {
    this._persistQueue.push({
      level: entry.level,
      message: entry.message,
      source: entry.source,
      timestamp: entry.timestamp,
      details: entry.details || undefined
    });
    if (this._persistQueue.length >= 20) {
      this._flushPersist();
      return;
    }
    if (!this._flushTimer) {
      this._flushTimer = setTimeout(() => this._flushPersist(), 300);
    }
  }

  /** Schreibt die gepufferten Einträge in die persistente Log-Datei. */
  async _flushPersist() {
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }
    if (this._persistQueue.length === 0) return;

    const entries = this._persistQueue;
    this._persistQueue = [];
    try {
      if (window.luprunnerLog?.append) {
        await window.luprunnerLog.append({ component: PERSIST_COMPONENT, filename: PERSIST_FILENAME, entries });
        return;
      }
      const token = localStorage.getItem('luprunner_token');
      await fetch('/api/v1/system/ui-log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ entries })
      });
    } catch (e) {
      console.warn('Persistieren der UI-Logs fehlgeschlagen:', e);
    }
  }

  /** Liest die persistierte UI-Log-Datei (Desktop-IPC oder Backend-Fallback). */
  async readUiLogFile({ lines = 200 } = {}) {
    try {
      if (window.luprunnerLog?.read) {
        const res = await window.luprunnerLog.read({ component: PERSIST_COMPONENT, filename: PERSIST_FILENAME, lines });
        return res?.ok ? (res.content || '') : '';
      }
      const token = localStorage.getItem('luprunner_token');
      const res = await fetch(`/api/v1/system/ui-log?tail=${lines}`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (!res.ok) return '';
      const data = await res.json();
      return data.content || '';
    } catch (e) {
      console.warn('Lesen der persistierten UI-Logs fehlgeschlagen:', e);
      return '';
    }
  }

  /** Liest eine beliebige persistierte Datei-Log-Quelle (nur Desktop-App). */
  async readLogFile(component, lines = 200) {
    if (!window.luprunnerLog?.read) return '';
    try {
      const res = await window.luprunnerLog.read({ component, filename: 'app.log', lines });
      return res?.ok ? (res.content || '') : '';
    } catch (e) {
      console.warn(`Lesen der Log-Datei '${component}' fehlgeschlagen:`, e);
      return '';
    }
  }

  /** Listet die verfügbaren Executor-Runs des lokalen Agenten (nur Desktop-App). */
  async listExecutorRuns() {
    if (!window.luprunnerLog?.listRuns) return [];
    try {
      const res = await window.luprunnerLog.listRuns();
      return res?.ok ? (res.runs || []) : [];
    } catch (e) {
      console.warn('Auflisten der Executor-Runs fehlgeschlagen:', e);
      return [];
    }
  }

  /** Liest die Logs eines Executor-Runs (nur Desktop-App). */
  async readExecutorRun(runId, lines = 200) {
    if (!window.luprunnerLog?.readRun) return '';
    try {
      const res = await window.luprunnerLog.readRun({ runId, lines });
      return res?.ok ? (res.content || '') : '';
    } catch (e) {
      console.warn(`Lesen des Executor-Runs '${runId}' fehlgeschlagen:`, e);
      return '';
    }
  }

  addListener(fn) {
    this.listeners.add(fn);
  }

  removeListener(fn) {
    this.listeners.delete(fn);
  }

  notifyListeners(entry) {
    this.listeners.forEach(fn => {
      try {
        fn(entry);
      } catch (e) {
        console.error('Fehler in LogService Listener:', e);
      }
    });
  }
}

export const logService = new LogService();
window.logService = logService;
