/**
 * ThemeService: Verwaltet Dark/Light Layout & Synchronisation mit PostgreSQL
 */

export class ThemeService {
  constructor() {
    this.currentTheme = localStorage.getItem('luprunner_theme') || 'dark';
    this.applyTheme(this.currentTheme, false);
  }

  getTheme() {
    return this.currentTheme;
  }

  applyTheme(theme, saveToDb = true) {
    this.currentTheme = theme === 'light' ? 'light' : 'dark';
    localStorage.setItem('luprunner_theme', this.currentTheme);

    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(this.currentTheme);

    // Monaco Editor Theme synchronisieren
    if (window.monaco && window.monaco.editor) {
      window.monaco.editor.setTheme(this.currentTheme === 'dark' ? 'vs-dark' : 'vs');
    }

    if (saveToDb) {
      this.saveThemeToBackend(this.currentTheme);
    }

    window.dispatchEvent(new CustomEvent('theme-changed', { detail: { theme: this.currentTheme } }));
  }

  toggleTheme() {
    const newTheme = this.currentTheme === 'dark' ? 'light' : 'dark';
    this.applyTheme(newTheme, true);
    return newTheme;
  }

  async loadFromBackend() {
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      const res = await fetch('/api/v1/user/settings', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.theme && data.theme !== this.currentTheme) {
          this.applyTheme(data.theme, false);
        }
      }
    } catch (e) {
      console.warn('Konnte Benutzereinstellungen nicht laden:', e);
    }
  }

  async saveThemeToBackend(theme) {
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      await fetch('/api/v1/user/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ theme })
      });
    } catch (e) {
      console.warn('Konnte Theme nicht in DB speichern:', e);
    }
  }
}

export const themeService = new ThemeService();
