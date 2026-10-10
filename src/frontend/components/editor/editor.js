/**
 * Monaco Editor Wrapper Komponente
 */

export class Editor {
  constructor(onContentChanged, onSaveShortcut, onSaveAsShortcut = null) {
    this.onContentChanged = onContentChanged;
    this.onSaveShortcut = onSaveShortcut;
    this.onSaveAsShortcut = onSaveAsShortcut;
    this.monacoInstance = null;
    this.currentCode = '';
    this.currentFilename = 'main.js';
    this.isSilentUpdate = false;
  }

  render(container) {
    this.container = container;
    container.innerHTML = `
      <div id="monaco-host" class="w-full h-full bg-[#18181b]"></div>
    `;

    if (window.monaco) {
      this.initMonaco();
    } else {
      window.addEventListener('monaco-ready', () => this.initMonaco());
    }
  }

  initMonaco() {
    const el = document.getElementById('monaco-host');
    if (!el || this.monacoInstance) return;

    const isLight = document.documentElement.classList.contains('light');
    this.monacoInstance = window.monaco.editor.create(el, {
      value: this.currentCode,
      language: this.detectLanguage(this.currentFilename),
      theme: isLight ? 'vs' : 'vs-dark',
      automaticLayout: true,
      fontSize: 13,
      fontFamily: "Menlo, Monaco, 'Courier New', monospace",
      minimap: { enabled: true },
      lineNumbers: 'on',
      scrollBeyondLastLine: false,
      renderWhitespace: 'selection',
      tabSize: 2
    });

    window.addEventListener('theme-changed', (e) => {
      if (this.monacoInstance && window.monaco) {
        window.monaco.editor.setTheme(e.detail.theme === 'light' ? 'vs' : 'vs-dark');
      }
    });

    // Content change event
    this.monacoInstance.onDidChangeModelContent(() => {
      if (this.isSilentUpdate) return;
      if (this.onContentChanged) {
        this.onContentChanged(this.getValue());
      }
    });

    // Cmd+S / Ctrl+S Keybinding
    this.monacoInstance.addCommand(window.monaco.KeyMod.CtrlCmd | window.monaco.KeyCode.KeyS, () => {
      if (this.onSaveShortcut) {
        this.onSaveShortcut();
      }
    });

    // Cmd+Shift+S / Ctrl+Shift+S Keybinding (Save As)
    this.monacoInstance.addCommand(window.monaco.KeyMod.CtrlCmd | window.monaco.KeyMod.Shift | window.monaco.KeyCode.KeyS, () => {
      if (this.onSaveAsShortcut) {
        this.onSaveAsShortcut();
      }
    });

    // HAR-Archiv Paste Erkennung & Auto-Konvertierung
    this.monacoInstance.onDidPaste(async () => {
      const currentVal = this.monacoInstance.getValue();
      if (currentVal.includes('"log"') && currentVal.includes('"entries"')) {
        try {
          const parsed = JSON.parse(currentVal);
          if (parsed && parsed.log && Array.isArray(parsed.log.entries) && parsed.log.entries.length > 0) {
            const doConvert = confirm(`✨ HAR-Aufzeichnung mit ${parsed.log.entries.length} Anfragen erkannt!\n\nMöchtest du diese Aufzeichnung automatisch in ein sauberes Grafana k6 Lasttestszenario konvertieren?`);
            if (doConvert) {
              const token = localStorage.getItem('luprunner_token');
              const res = await fetch('/api/v1/projects/convert-har', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                  name: this.currentFilename,
                  har_content: currentVal,
                  filter_assets: true
                })
              });
              if (res.ok) {
                const data = await res.json();
                if (data.k6_script) {
                  this.setContent(data.k6_script, this.currentFilename);
                  if (this.onContentChanged) {
                    this.onContentChanged(data.k6_script);
                  }
                }
              }
            }
          }
        } catch (err) {
          // Kein vollständiges JSON
        }
      }
    });
  }

  detectLanguage(filename = '') {
    if (filename.endsWith('.jmx') || filename.endsWith('.xml')) return 'xml';
    if (filename.endsWith('.json') || filename.endsWith('.har')) return 'json';
    if (filename.endsWith('.md')) return 'markdown';
    return 'javascript';
  }

  setContent(code = '', filename = 'script.js') {
    this.currentCode = code;
    this.currentFilename = filename;

    if (!this.monacoInstance) return;

    this.isSilentUpdate = true;
    const model = this.monacoInstance.getModel();
    if (model) {
      window.monaco.editor.setModelLanguage(model, this.detectLanguage(filename));
      this.monacoInstance.setValue(code);
    }
    this.isSilentUpdate = false;
  }

  getValue() {
    return this.monacoInstance ? this.monacoInstance.getValue() : this.currentCode;
  }

  setReadOnly(readOnly) {
    if (this.monacoInstance) {
      this.monacoInstance.updateOptions({ readOnly });
    }
  }

  layout() {
    if (this.monacoInstance) {
      this.monacoInstance.layout();
    }
  }
}
