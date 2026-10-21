/**
 * NavigationHistoryService
 * Verwaltet den Navigationsverlauf (History Stack) für nahtloses Vor- und Zurückspringen
 * zwischen allen Ansichten, Skripten, Backlog-Tasks, Agenten und Kalender wie in VS Code.
 */
class NavigationHistoryService {
  constructor(maxHistory = 50) {
    this.maxHistory = maxHistory;
    this.history = [];
    this.currentIndex = -1;
    this.isNavigating = false;
    this.subscribers = new Set();
  }

  /**
   * Fügt einen neuen Zustand zum Verlauf hinzu.
   */
  push(viewId, detail = {}, title = '') {
    if (this.isNavigating) return;
    if (!viewId) return;

    const current = this.getCurrent();
    if (current && this.isEqual(current, { viewId, detail })) {
      return;
    }

    // Falls wir uns mitten in der History befinden und neu navigieren: Vorwärts-Verlauf abschneiden
    if (this.currentIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.currentIndex + 1);
    }

    this.history.push({
      viewId,
      detail: { ...detail },
      title: title || viewId,
      timestamp: Date.now()
    });

    if (this.history.length > this.maxHistory) {
      this.history.shift();
    } else {
      this.currentIndex = this.history.length - 1;
    }

    // Optional Browser History State synchronisieren
    try {
      if (window.history && window.history.pushState) {
        window.history.pushState({ luprunnerNavIndex: this.currentIndex }, '');
      }
    } catch (_) {}

    this.notify();
  }

  canGoBack() {
    return this.currentIndex > 0;
  }

  canGoForward() {
    return this.currentIndex < this.history.length - 1;
  }

  getCurrent() {
    if (this.currentIndex >= 0 && this.currentIndex < this.history.length) {
      return this.history[this.currentIndex];
    }
    return null;
  }

  back() {
    if (!this.canGoBack()) return null;
    this.currentIndex--;
    const state = this.history[this.currentIndex];
    this.notify();
    return state;
  }

  forward() {
    if (!this.canGoForward()) return null;
    this.currentIndex++;
    const state = this.history[this.currentIndex];
    this.notify();
    return state;
  }

  jumpToIndex(index) {
    if (index >= 0 && index < this.history.length) {
      this.currentIndex = index;
      const state = this.history[this.currentIndex];
      this.notify();
      return state;
    }
    return null;
  }

  isEqual(a, b) {
    if (!a || !b) return false;
    if (a.viewId !== b.viewId) return false;
    const aDetail = a.detail || {};
    const bDetail = b.detail || {};
    const aKeys = Object.keys(aDetail);
    const bKeys = Object.keys(bDetail);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every(k => String(aDetail[k]) === String(bDetail[k]));
  }

  subscribe(callback) {
    this.subscribers.add(callback);
    callback({
      canGoBack: this.canGoBack(),
      canGoForward: this.canGoForward(),
      current: this.getCurrent()
    });
    return () => this.subscribers.delete(callback);
  }

  notify() {
    const data = {
      canGoBack: this.canGoBack(),
      canGoForward: this.canGoForward(),
      current: this.getCurrent()
    };
    this.subscribers.forEach(cb => {
      try {
        cb(data);
      } catch (err) {
        console.error('Fehler in NavigationHistory subscriber:', err);
      }
    });
  }
}

export const navigationHistoryService = new NavigationHistoryService();
