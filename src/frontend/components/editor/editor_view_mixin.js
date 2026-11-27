/**
 * editor_view_mixin.js
 * Mixin für Editor (Monaco/View/Helper-Panel). Reines Code-Refactoring.
 */
import { renderEditorTemplate, renderSnippetTooltipHtml } from './editor.template.js?v=20261030l';
import { SNIPPET_CATEGORIES } from './editor_snippets.js';
import { renderJMeterToolbarTemplate } from './jmeter_tree_view.template.js';

export const editorViewMixin = {
  getTreeData() {
    const q = (this.helperSearchQuery || '').trim().toLowerCase();
    const taskData = this.buildTaskSnippets();
    const categories = [];

    // Nur anzeigen, wenn mindestens ein Task verknüpft ist!
    if (taskData.linkedTasks.length > 0) {
      categories.push({
        id: 'linked_tasks',
        name: `Verknüpfte Tasks (${taskData.linkedTasks.length})`,
        icon: 'check-square'
      });
    }

    const slaCategory = { id: 'project_slas', name: 'Projekt-SLAs & Thresholds', icon: 'award' };
    categories.push(slaCategory, ...SNIPPET_CATEGORIES.filter(c => c.id !== 'all'));
    const categorySnippetsMap = new Map();
    let totalCount = 0;

    const allSnippets = this.getAllSnippets();

    categories.forEach(cat => {
      let snippets = allSnippets.filter(s => s.category === cat.id);

      if (q) {
        snippets = snippets.filter(s => {
          return (
            s.title.toLowerCase().includes(q) ||
            (s.role && s.role.toLowerCase().includes(q)) ||
            (s.description && s.description.toLowerCase().includes(q)) ||
            (s.signature && s.signature.toLowerCase().includes(q)) ||
            (s.code && s.code.toLowerCase().includes(q)) ||
            (s.params && s.params.some(p => p.name.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q)))
          );
        });
      }

      if (snippets.length > 0) {
        categorySnippetsMap.set(cat.id, snippets);
        totalCount += snippets.length;
      }
    });

    return { categories, categorySnippetsMap, totalCount, linkedTasks: taskData.linkedTasks };
  },

  _getEditorTemplateParams(customOverrides = {}) {
    const hasScript = !!this.activeScript && this.currentFilename !== 'readme.txt';
    const isJmx = hasScript 
      ? (this.currentFilename || '').endsWith('.jmx')
      : (this.noScriptHelperMode === 'jmeter');
    const { categories, categorySnippetsMap, totalCount, linkedTasks } = this.getTreeData();

    return {
      isHelperCollapsed: this.isHelperCollapsed,
      helperWidth: this.helperWidth,
      activeRightDockTab: this.activeRightDockTab,
      searchQuery: this.helperSearchQuery,
      categories,
      categorySnippetsMap,
      collapsedCategoryIds: this.collapsedCategoryIds,
      totalSnippetsCount: totalCount,
      linkedTasks,
      isJmx,
      hasActiveScript: hasScript,
      noScriptHelperMode: this.noScriptHelperMode,
      jmeterViewMode: this.jmeterViewMode,
      jmeterPaletteSearchQuery: this.jmeterPaletteSearchQuery,
      jmeterPaletteCollapsedCats: this.jmeterPaletteCollapsedCats,
      jmeterInsertPosition: this.jmeterInsertPosition,
      jmeterHasSelection: !!this.jmeterTreeView?.selectedNode,
      ...customOverrides
    };
  },

  render(container) {
    if (!container) return;
    this.container = container;

    // Falls der Editor-Host bereits existiert, nur Helper-Panel & JMeter View aktualisieren
    if (container.querySelector('#monaco-host')) {
      this.updateHelperPanel();
      this.updateViewModes();
      this.layout();
      return;
    }

    container.innerHTML = renderEditorTemplate(this._getEditorTemplateParams());

    if (window.lucide) window.lucide.createIcons();

    // Event Bindings
    this.bindEvents();

    // Monaco Editor initialisieren
    if (window.monaco) {
      this.initMonaco();
    } else {
      window.addEventListener('monaco-ready', () => this.initMonaco(), { once: true });
    }

    this.updateViewModes();

    // Andere Komponenten (z. B. Explorer) über den initialen Dock-Tab informieren
    this.emitRightDockTabChanged();
  },

  saveCollapsedCategories() {
    localStorage.setItem('luprunner_editor_collapsed_cats', JSON.stringify([...this.collapsedCategoryIds]));
  },

  getOrCreateTooltip() {
    let tooltip = document.getElementById('editor-snippet-tooltip');
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.id = 'editor-snippet-tooltip';
      tooltip.className = 'fixed z-50 pointer-events-none hidden bg-[#18181b] tone-neutral-fg-strong border border-[#3f3f46] rounded-lg shadow-2xl p-3.5 text-xs w-[380px] max-w-sm transition-opacity duration-100';
      document.body.appendChild(tooltip);
    }
    this.tooltipEl = tooltip;
    return tooltip;
  },

  hideTooltip() {
    if (this.tooltipEl) {
      this.tooltipEl.classList.add('hidden');
    }
  },

  showSnippetTooltip(e, snippet) {
    const tooltip = this.getOrCreateTooltip();
    tooltip.innerHTML = renderSnippetTooltipHtml(snippet);

    const targetEl = e.currentTarget || e.target.closest('[data-snippet-tree-item]');
    if (!targetEl) return;

    const rect = targetEl.getBoundingClientRect();
    const tooltipWidth = 390;

    // Bevorzuge Positionierung links neben dem Tree-Panel (ragt in den Editor)
    let left = rect.left - tooltipWidth - 10;
    if (left < 10) {
      // Falls links nicht genug Platz ist, rechts platzieren
      left = Math.min(window.innerWidth - tooltipWidth - 10, rect.right + 10);
    }

    // Vertikal zentrieren bzw. im Viewport halten
    let top = rect.top - 20;
    if (top + 420 > window.innerHeight) {
      top = Math.max(10, window.innerHeight - 430);
    }

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.max(10, top)}px`;
    tooltip.classList.remove('hidden');
  },

  setHelperCollapsed(collapsed) {
    this.hideTooltip();
    this.isHelperCollapsed = !!collapsed;
    localStorage.setItem('luprunner_editor_helper_collapsed', String(this.isHelperCollapsed));
    if (this.jmeterTreeView) {
      this.jmeterTreeView.setHelperCollapsed(this.isHelperCollapsed);
    }

    if (!this.container) return;

    const helperSplitter = this.container.querySelector('#editor-helper-splitter');
    if (helperSplitter) {
      helperSplitter.classList.toggle('hidden', this.isHelperCollapsed);
    }

    this.updateHelperPanel();
    this.layout();
  },

  /**
   * Wechselt den aktiven Tab des rechten Docks (Snippets | Eigenschaften).
   * Der Editor ist die einzige Quelle für diesen Zustand und meldet Änderungen
   * über 'luprunner:right-dock-tab-changed' an den Explorer zurück.
   */
  setActiveRightDockTab(tab, { expand = false } = {}) {
    const nextTab = tab === 'properties' ? 'properties' : 'snippets';
    this.activeRightDockTab = nextTab;
    localStorage.setItem('luprunner_right_dock_tab', nextTab);

    if (expand) {
      this.isHelperCollapsed = false;
      localStorage.setItem('luprunner_editor_helper_collapsed', 'false');
      if (this.jmeterTreeView) {
        this.jmeterTreeView.setHelperCollapsed(false);
      }
    }

    if (!this.container) return;

    const helperSplitter = this.container.querySelector('#editor-helper-splitter');
    if (helperSplitter) {
      helperSplitter.classList.toggle('hidden', this.isHelperCollapsed);
    }

    this.updateHelperPanel();
    this.layout();
    this.emitRightDockTabChanged();
  },

  /** Meldet den aktuellen Dock-Tab an andere Komponenten (z. B. Explorer). */
  emitRightDockTabChanged() {
    window.dispatchEvent(new CustomEvent('luprunner:right-dock-tab-changed', {
      detail: {
        tab: this.activeRightDockTab,
        collapsed: this.isHelperCollapsed
      }
    }));
  },

  updateHelperPanel() {
    if (!this.container) return;
    const panel = this.container.querySelector('#editor-helper-panel');
    if (!panel) return;

    // Scroll Position sichern (nur wenn nicht eingeklappt)
    const scrollEl = panel.querySelector('[data-scroll-key="editor-snippets-scroll"]');
    const scrollTop = scrollEl ? scrollEl.scrollTop : 0;
    const jmxScrollEl = panel.querySelector('#jmeter-palette-scroll');
    const jmxScrollTop = jmxScrollEl ? jmxScrollEl.scrollTop : 0;

    const tempContainer = document.createElement('div');
    tempContainer.innerHTML = renderEditorTemplate(this._getEditorTemplateParams({
      isHelperCollapsed: this.isHelperCollapsed
    }));

    const newPanel = tempContainer.querySelector('#editor-helper-panel');
    if (newPanel) {
      panel.style.width = newPanel.style.width;
      panel.className = newPanel.className;
      panel.innerHTML = newPanel.innerHTML;
      if (window.lucide) window.lucide.createIcons();
      this.bindEvents();

      if (window.app?.explorer?.renderInspector) {
        window.app.explorer.renderInspector();
      }

      if (!this.isHelperCollapsed) {
        const newScrollEl = panel.querySelector('[data-scroll-key="editor-snippets-scroll"]');
        if (newScrollEl) newScrollEl.scrollTop = scrollTop;
        const newJmxScrollEl = panel.querySelector('#jmeter-palette-scroll');
        if (newJmxScrollEl) newJmxScrollEl.scrollTop = jmxScrollTop;
      }
    }
  },

  rebindMonacoHost() {
    const el = document.getElementById('monaco-host');
    if (!el || !this.monacoInstance) return;
    
    // Monaco DOM-Knoten in den neuen Host einhängen
    const domNode = this.monacoInstance.getDomNode();
    if (domNode && domNode.parentNode !== el) {
      el.appendChild(domNode);
    }
  },

  initMonaco() {
    const el = document.getElementById('monaco-host');
    if (!el) return;

    if (this.monacoInstance) {
      this.rebindMonacoHost();
      this.layout();
      return;
    }

    const isLight = document.documentElement.classList.contains('light');
    this.monacoInstance = window.monaco.editor.create(el, {
      value: this.currentCode,
      language: this.detectLanguage(this.currentFilename),
      theme: isLight ? 'vscode-light-plus' : 'vscode-dark-plus',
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
        window.monaco.editor.setTheme(e.detail.theme === 'light' ? 'vscode-light-plus' : 'vscode-dark-plus');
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

    // Kontextmenü-Aktion: "🔄 Durch Testdaten ersetzen..."
    this.monacoInstance.addAction({
      id: 'luprunner-replace-with-testdata',
      label: '🔄 Durch Testdaten ersetzen...',
      contextMenuGroupId: 'modification',
      contextMenuOrder: 1.5,
      precondition: 'editorHasSelection',
      run: (ed) => {
        const selection = ed.getSelection();
        const selectedText = ed.getModel().getValueInRange(selection);
        if (selectedText && selectedText.trim().length > 0) {
          this.openReplaceWithTestdataModal(selectedText, selection);
        }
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
  },

  updateViewModes() {
    if (!this.container) return;
    const isJmx = (this.currentFilename || '').endsWith('.jmx');
    if (this.jmeterTreeView) {
      this.jmeterTreeView.isHelperCollapsed = this.isHelperCollapsed;
    }
    const visualHost = this.container.querySelector('#jmeter-visual-host');
    const codeToolbarHost = this.container.querySelector('#jmeter-code-toolbar-host');
    const monacoHost = this.container.querySelector('#monaco-host');
    const helperPanel = this.container.querySelector('#editor-helper-panel');
    const helperSplitter = this.container.querySelector('#editor-helper-splitter');

    // Helper Panel Splitter nach isHelperCollapsed steuern
    if (helperSplitter) {
      helperSplitter.classList.toggle('hidden', this.isHelperCollapsed);
    }
    this.updateHelperPanel();

    if (isJmx) {
      if (this.jmeterViewMode === 'tree') {
        this.jmeterTreeView.setViewMode('tree');
        if (visualHost) {
          visualHost.classList.remove('hidden');
          visualHost.classList.add('flex', 'flex-col');
          this.jmeterTreeView.render(visualHost);
        }
        if (codeToolbarHost) codeToolbarHost.classList.add('hidden');
        if (monacoHost) monacoHost.classList.add('hidden');
      } else {
        this.jmeterTreeView.setViewMode('code');
        if (visualHost) {
          visualHost.classList.add('hidden');
          visualHost.classList.remove('flex', 'flex-col');
        }
        if (codeToolbarHost) {
          codeToolbarHost.classList.remove('hidden');
          codeToolbarHost.innerHTML = renderJMeterToolbarTemplate({
            activeViewMode: 'code',
            filename: this.currentFilename,
            isLaunching: this.jmeterTreeView.isLaunching,
            isHelperCollapsed: this.isHelperCollapsed
          });
          if (window.lucide) window.lucide.createIcons();
          this.bindJMeterCodeToolbarEvents(codeToolbarHost);
        }
        if (monacoHost) {
          monacoHost.classList.remove('hidden');
          this.layout();
        }
      }
    } else {
      if (visualHost) {
        visualHost.classList.add('hidden');
        visualHost.classList.remove('flex', 'flex-col');
      }
      if (codeToolbarHost) codeToolbarHost.classList.add('hidden');
      if (monacoHost) monacoHost.classList.remove('hidden');
      this.layout();
    }
  },

  showDiff(filePath, oldContent = '', newContent = '', isStaged = false) {
    if (!this.container) return;
    const monacoHost = this.container.querySelector('#monaco-host');
    const diffHost = this.container.querySelector('#monaco-diff-host');
    const visualHost = this.container.querySelector('#jmeter-visual-host');
    const codeToolbarHost = this.container.querySelector('#jmeter-code-toolbar-host');

    if (monacoHost) monacoHost.classList.add('hidden');
    if (visualHost) visualHost.classList.add('hidden');
    if (codeToolbarHost) codeToolbarHost.classList.add('hidden');
    if (diffHost) diffHost.classList.remove('hidden');

    if (!this.diffEditorInstance && window.monaco) {
      const isLight = document.documentElement.classList.contains('light');
      this.diffEditorInstance = window.monaco.editor.createDiffEditor(diffHost, {
        theme: isLight ? 'vscode-light-plus' : 'vscode-dark-plus',
        automaticLayout: true,
        fontSize: 13,
        fontFamily: "Menlo, Monaco, 'Courier New', monospace",
        readOnly: true,
        renderSideBySide: true,
        scrollBeyondLastLine: false
      });

      window.addEventListener('theme-changed', (e) => {
        if (this.diffEditorInstance && window.monaco) {
          window.monaco.editor.setTheme(e.detail.theme === 'light' ? 'vscode-light-plus' : 'vscode-dark-plus');
        }
      });
    }

    if (this.diffEditorInstance && window.monaco) {
      const lang = this.detectLanguage(filePath);
      const originalModel = window.monaco.editor.createModel(oldContent, lang);
      const modifiedModel = window.monaco.editor.createModel(newContent, lang);
      this.diffEditorInstance.setModel({
        original: originalModel,
        modified: modifiedModel
      });
      this.diffEditorInstance.layout();
    }
  },

  hideDiff() {
    if (!this.container) return;
    const diffHost = this.container.querySelector('#monaco-diff-host');
    if (diffHost) diffHost.classList.add('hidden');
    this.updateViewModes();
    if (this.monacoInstance) this.monacoInstance.layout();
  },

  /**
   * Navigiert den Monaco Editor zu einer bestimmten Zeile und Spalte und markiert den Treffer
   */
  goToLine(lineNumber, column = 1, length = 0) {
    if (!lineNumber) return;
    const isJmx = (this.currentFilename || '').endsWith('.jmx');
    if (isJmx && this.jmeterViewMode === 'tree') {
      this.jmeterViewMode = 'code';
      this.updateViewModes();
    }
    if (this.monacoInstance) {
      this.monacoInstance.revealLineInCenter(lineNumber);
      if (length > 0) {
        this.monacoInstance.setSelection({
          startLineNumber: lineNumber,
          startColumn: column,
          endLineNumber: lineNumber,
          endColumn: column + length
        });
      } else {
        this.monacoInstance.setPosition({ lineNumber, column });
      }
      this.monacoInstance.focus();
    }
  }
};
