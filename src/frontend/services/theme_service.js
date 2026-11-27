/**
 * ThemeService: Verwaltet Dark/Light Layout & Synchronisation mit PostgreSQL
 */

export class ThemeService {
  constructor() {
    this.currentTheme = localStorage.getItem('luprunner_theme') || 'dark';
    this.applyTheme(this.currentTheme, false);
  }

  /**
   * Definiert ein Monaco-Theme, das VS Code's Dark+ / Light+ nachahmt.
   * Wird einmalig registriert, danach für alle Editor-Instanzen verwendet.
   */
  _registerVscodeLikeThemes() {
    if (!window.monaco || !window.monaco.editor) return;
    if (window.__vscodeMonacoThemesRegistered) return;
    window.__vscodeMonacoThemesRegistered = true;

    // VS Code Dark+ (nahezu)
    window.monaco.editor.defineTheme('vscode-dark-plus', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: '', foreground: 'd4d4d4', background: '1e1e1e' },
        { token: 'comment', foreground: '6a9955', fontStyle: 'italic' },
        { token: 'keyword', foreground: '569cd6' },
        { token: 'string', foreground: 'ce9178' },
        { token: 'number', foreground: 'b5cea8' },
        { token: 'type', foreground: '4ec9b0' },
        { token: 'function', foreground: 'dcdcaa' },
        { token: 'variable', foreground: '9cdcfe' },
        { token: 'property', foreground: '9cdcfe' },
        { token: 'attribute.name', foreground: '9cdcfe' },
        { token: 'attribute.value', foreground: 'ce9178' },
        { token: 'delimiter', foreground: 'd4d4d4' },
        { token: 'delimiter.bracket', foreground: 'ffd700' },
        { token: 'tag', foreground: '569cd6' },
        { token: 'metatag', foreground: '569cd6' },
        { token: 'annotation', foreground: 'dcdcaa' },
        // YAML (VS Code: Keys grün, Werte blau)
        { token: 'type.key.yaml', foreground: '6A9955' },
        { token: 'string.value.yaml', foreground: '569CD6' },
        { token: 'number.yaml', foreground: 'B5CEA8' },
        { token: 'keyword.yaml', foreground: '569CD6' },
        // JSON (VS Code: Keys grün, Werte blau)
        { token: 'string.key.json', foreground: '6A9955' },
        { token: 'string.value.json', foreground: '569CD6' },
        { token: 'number.json', foreground: 'B5CEA8' },
        { token: 'keyword.json', foreground: '569CD6' },
      ],
      colors: {
        'editor.background': '#1e1e1e',
        'editor.foreground': '#d4d4d4',
        'editorLineNumber.foreground': '#858585',
        'editorLineNumber.activeForeground': '#c6c6c6',
        'editor.selectionBackground': '#264f78',
        'editor.lineHighlightBackground': '#2a2d2e',
        'editorCursor.foreground': '#aeafad',
        'editorIndentGuide.background1': '#404040',
        'editorIndentGuide.activeBackground1': '#707070',
        'editorOverviewRuler.border': '#1e1e1e',
      }
    });

    // VS Code Light+ (nahezu)
    window.monaco.editor.defineTheme('vscode-light-plus', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: '', foreground: '000000', background: 'ffffff' },
        { token: 'comment', foreground: '008000', fontStyle: 'italic' },
        { token: 'keyword', foreground: '0000ff' },
        { token: 'string', foreground: 'a31515' },
        { token: 'number', foreground: '098658' },
        { token: 'type', foreground: '267f99' },
        { token: 'function', foreground: '795e26' },
        { token: 'variable', foreground: '001080' },
        { token: 'property', foreground: '001080' },
        { token: 'attribute.name', foreground: '001080' },
        { token: 'attribute.value', foreground: 'a31515' },
        { token: 'delimiter', foreground: '000000' },
        { token: 'delimiter.bracket', foreground: '000000' },
        { token: 'tag', foreground: '800000' },
        { token: 'metatag', foreground: '800000' },
        // YAML (VS Code: Keys grün, Werte blau)
        { token: 'type.key.yaml', foreground: '098658' },
        { token: 'string.value.yaml', foreground: '0000FF' },
        { token: 'number.yaml', foreground: '098658' },
        { token: 'keyword.yaml', foreground: '0000FF' },
        // JSON (VS Code: Keys grün, Werte blau)
        { token: 'string.key.json', foreground: '098658' },
        { token: 'string.value.json', foreground: '0000FF' },
        { token: 'number.json', foreground: '098658' },
        { token: 'keyword.json', foreground: '0000FF' },
      ],
      colors: {
        'editor.background': '#ffffff',
        'editor.foreground': '#000000',
        'editorLineNumber.foreground': '#237893',
        'editorLineNumber.activeForeground': '#0b216f',
        'editor.selectionBackground': '#add6ff',
        'editor.lineHighlightBackground': '#f2f2f2',
        'editorCursor.foreground': '#000000',
        'editorIndentGuide.background1': '#d3d3d3',
        'editorIndentGuide.activeBackground1': '#909090',
        'editorOverviewRuler.border': '#ffffff',
      }
    });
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

    // Monaco Editor Theme synchronisieren (VS Code Dark+/Light+ nachahmen)
    if (window.monaco && window.monaco.editor) {
      this._registerVscodeLikeThemes();
      window.monaco.editor.setTheme(this.currentTheme === 'dark' ? 'vscode-dark-plus' : 'vscode-light-plus');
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
        this.settings = data.settings_json || {};
        if (data.theme && data.theme !== this.currentTheme) {
          this.applyTheme(data.theme, false);
        }
      }
    } catch (e) {
      console.warn('Konnte Benutzereinstellungen nicht laden:', e);
    }
  }

  getSetting(key, defaultVal = true) {
    if (this.settings && this.settings[key] !== undefined) {
      return this.settings[key];
    }
    return defaultVal;
  }

  async updateSetting(key, val) {
    if (!this.settings) this.settings = {};
    this.settings[key] = val;
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      await fetch('/api/v1/user/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ settings_json: { [key]: val } })
      });
    } catch (e) {
      console.warn('Konnte Einstellung nicht in DB speichern:', e);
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
