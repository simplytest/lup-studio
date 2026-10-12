/**
 * log_service.js
 * Zentraler, persistenter Logging- und Event-Service für LuP Studio.
 * Speichert Systemmeldungen (Info, Warning, Error, Success) persistent im LocalStorage.
 * Unterstützt Echtzeit-Listener und Benachrichtigung im AppHeader.
 */

const STORAGE_KEY = 'luprunner_system_logs';
const MAX_LOGS = 500;

export class LogService {
  constructor() {
    this.logs = this.loadLogs();
    this.listeners = new Set();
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
