/**
 * editor_events_mixin.js
 * Mixin für Editor (Event-Bindings). Reines Code-Refactoring.
 */
import { SNIPPET_CATEGORIES } from './editor_snippets.js';
import { JMETER_PALETTE_CATEGORIES } from './jmeter_palette.template.js';

export const editorEventsMixin = {
  bindEvents() {
    if (!this.container) return;

    if (!this._dockEventListenerBound) {
      window.addEventListener('luprunner:right-dock-tab-request', (e) => {
        const tab = e.detail?.tab === 'properties' ? 'properties' : 'snippets';
        const expand = Boolean(e.detail?.expand);
        this.setActiveRightDockTab(tab, { expand });
      });
      this._dockEventListenerBound = true;
    }

    // 0. Smart Threshold Generator Button
    const btnGenerateThresholds = this.container.querySelector('#btn-generate-thresholds');
    if (btnGenerateThresholds) {
      btnGenerateThresholds.onclick = () => this.generateThresholdsFromCurrentScript();
    }

    // 0b. Backlinks zu Tasks
    const btnJumpTasks = this.container.querySelector('#btn-editor-jump-tasks');
    if (btnJumpTasks) {
      btnJumpTasks.onclick = () => {
        const linked = this.getLinkedTasks();
        if (linked.length > 0 && window.openTaskInBacklog) {
          window.openTaskInBacklog(this.project, linked[0].id);
        }
      };
    }

    // Globaler Cmd+S / Ctrl+S Listener für JMeter Baumansicht
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's' && !e.shiftKey) {
        const isJmx = (this.currentFilename || '').endsWith('.jmx');
        if (isJmx && this.jmeterViewMode === 'tree') {
          e.preventDefault();
          if (this.onSaveShortcut) this.onSaveShortcut(this.getValue());
        }
      }
    });

    const btnCreateTask = this.container.querySelector('#btn-editor-create-task');
    if (btnCreateTask) {
      btnCreateTask.onclick = () => {
        if (window.createTaskForScript) {
          window.createTaskForScript(this.project, this.activeScript || { name: this.currentFilename });
        }
      };
    }

    // 1. Expand Button (wenn Panel minimiert ist)
    this.container.querySelectorAll('#btn-expand-editor-helper').forEach(btn => {
      btn.onclick = () => this.setHelperCollapsed(false);
    });

    // 2. Collapse Button (im Panel Header - für k6 & JMeter Palette)
    this.container.querySelectorAll('#btn-collapse-editor-helper').forEach(btn => {
      btn.onclick = () => this.setHelperCollapsed(true);
    });

    this.container.querySelectorAll('[data-right-dock-tab]').forEach(btn => {
      btn.onclick = () => {
        const tab = btn.getAttribute('data-right-dock-tab') === 'properties' ? 'properties' : 'snippets';
        this.setActiveRightDockTab(tab);
      };
    });

    // 2b. Expand All / Collapse All Tree Buttons
    const btnExpandAll = this.container.querySelector('#btn-tree-expand-all');
    if (btnExpandAll) {
      btnExpandAll.onclick = () => {
        this.collapsedCategoryIds.clear();
        this.saveCollapsedCategories();
        this.updateHelperPanel();
      };
    }

    const btnCollapseAll = this.container.querySelector('#btn-tree-collapse-all');
    if (btnCollapseAll) {
      btnCollapseAll.onclick = () => {
        SNIPPET_CATEGORIES.forEach(c => {
          if (c.id !== 'all') this.collapsedCategoryIds.add(c.id);
        });
        this.saveCollapsedCategories();
        this.updateHelperPanel();
      };
    }

    // 3. Splitter Drag & Resize
    this.bindSplitterEvents();

    // 4. Suche Input
    const searchInput = this.container.querySelector('#editor-helper-search-input');
    if (searchInput) {
      searchInput.oninput = (e) => {
        this.helperSearchQuery = e.target.value;
        // Bei aktiver Suche gefundene Kategorien automatisch aufklappen
        if (this.helperSearchQuery.trim()) {
          this.collapsedCategoryIds.clear();
        }
        this.updateHelperPanel();
      };
    }

    // 4b. Clear Search Button
    const btnClearSearch = this.container.querySelector('#btn-clear-helper-search');
    if (btnClearSearch) {
      btnClearSearch.onclick = () => {
        this.helperSearchQuery = '';
        this.updateHelperPanel();
      };
    }

    // 5. Kategorie Auf-/Zuklappen (Tree Knoten)
    this.container.querySelectorAll('[data-toggle-category]').forEach(header => {
      header.onclick = (e) => {
        const catId = header.getAttribute('data-toggle-category');
        if (this.collapsedCategoryIds.has(catId)) {
          this.collapsedCategoryIds.delete(catId);
        } else {
          this.collapsedCategoryIds.add(catId);
        }
        this.saveCollapsedCategories();
        this.updateHelperPanel();
      };
    });

    // 6. Snippet Aktionen, Doppelklick & Mouse-Over Tooltip
    this.bindSnippetInteractions();

    // 7. JMeter Komponenten-Palette Events
    this.bindJMeterPaletteEvents();

    // 8. Modus-Combobox wenn kein Skript geöffnet ist
    const selectNoScript = this.container.querySelector('#select-no-script-helper-mode');
    if (selectNoScript) {
      selectNoScript.onchange = (e) => {
        this.noScriptHelperMode = e.target.value;
        localStorage.setItem('luprunner_no_script_helper_mode', this.noScriptHelperMode);
        this.updateHelperPanel();
      };
    }
  },

  bindJMeterPaletteEvents() {
    if (!this.container) return;

    // Position-Buttons (Danach / Davor / Hinein)
    this.container.querySelectorAll('.btn-palette-pos').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const pos = btn.getAttribute('data-pos');
        if (pos) {
          this.jmeterInsertPosition = pos;
          this.jmeterTreeView.insertPosition = pos;
          this.updateHelperPanel();
        }
      };
    });

    // Palette Suche
    const jmxSearchInput = this.container.querySelector('#jmeter-palette-search-input');
    if (jmxSearchInput) {
      jmxSearchInput.oninput = (e) => {
        this.jmeterPaletteSearchQuery = e.target.value;
        if (this.jmeterPaletteSearchQuery.trim()) {
          this.jmeterPaletteCollapsedCats.clear();
        }
        this.updateHelperPanel();
      };
    }

    const btnClearJmxSearch = this.container.querySelector('#btn-clear-jmeter-search');
    if (btnClearJmxSearch) {
      btnClearJmxSearch.onclick = () => {
        this.jmeterPaletteSearchQuery = '';
        this.updateHelperPanel();
      };
    }

    // Kategorie Auf-/Zuklappen
    this.container.querySelectorAll('[data-toggle-palette-cat]').forEach(header => {
      header.onclick = (e) => {
        e.stopPropagation();
        const catId = header.getAttribute('data-toggle-palette-cat');
        if (this.jmeterPaletteCollapsedCats.has(catId)) {
          this.jmeterPaletteCollapsedCats.delete(catId);
        } else {
          this.jmeterPaletteCollapsedCats.add(catId);
        }
        this.updateHelperPanel();
      };
    });

    const btnJmxExpandAll = this.container.querySelector('#btn-jmx-palette-expand-all');
    if (btnJmxExpandAll) {
      btnJmxExpandAll.onclick = () => {
        this.jmeterPaletteCollapsedCats.clear();
        this.updateHelperPanel();
      };
    }

    const btnJmxCollapseAll = this.container.querySelector('#btn-jmx-palette-collapse-all');
    if (btnJmxCollapseAll) {
      btnJmxCollapseAll.onclick = () => {
        JMETER_PALETTE_CATEGORIES.forEach(c => this.jmeterPaletteCollapsedCats.add(c.id));
        this.updateHelperPanel();
      };
    }

    // Element Hinzufügen (Klick auf ein aktives / implementiertes Element)
    this.container.querySelectorAll('[data-jmeter-add-tag]').forEach(item => {
      item.onclick = (e) => {
        e.stopPropagation();
        const tag = item.getAttribute('data-jmeter-add-tag');
        if (!tag) return;

        if (this.jmeterViewMode === 'code') {
          if (this.monacoInstance) {
            this.jmeterTreeView.loadXml(this.monacoInstance.getValue(), true);
          }
          this.jmeterViewMode = 'tree';
          this.updateViewModes();
        }

        this.jmeterTreeView.addElement(tag, this.jmeterInsertPosition);
      };
    });
  },

  bindSplitterEvents() {
    const splitter = this.container.querySelector('#editor-helper-splitter');
    const panel = this.container.querySelector('#editor-helper-panel');
    if (!splitter || !panel) return;

    let startX = 0;
    let startWidth = 0;

    const onMouseMove = (e) => {
      if (!this.isDraggingSplitter) return;
      const delta = startX - e.clientX;
      const newWidth = Math.max(240, Math.min(startWidth + delta, 650));
      this.helperWidth = newWidth;
      panel.style.width = `${newWidth}px`;
      this.layout();
    };

    const onMouseUp = () => {
      if (!this.isDraggingSplitter) return;
      this.isDraggingSplitter = false;
      splitter.classList.remove('tone-primary-solid');
      document.body.classList.remove('select-none');
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);

      localStorage.setItem('luprunner_editor_helper_width', String(this.helperWidth));
      this.layout();
    };

    splitter.onmousedown = (e) => {
      e.preventDefault();
      this.isDraggingSplitter = true;
      startX = e.clientX;
      startWidth = panel.getBoundingClientRect().width;
      splitter.classList.add('tone-primary-solid');
      document.body.classList.add('select-none');

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    };
  },

  bindSnippetInteractions() {
    const listContainer = this.container.querySelector('[data-scroll-key="editor-snippets-scroll"]');
    if (!listContainer) return;

    // Scroll blendet Tooltip aus
    listContainer.onscroll = () => this.hideTooltip();

    const allSnippets = this.getAllSnippets();

    // Doppelklick auf Item fügt den Code an Cursor-Position ein
    this.container.querySelectorAll('[data-snippet-tree-item]').forEach(item => {
      const snippetId = item.getAttribute('data-snippet-tree-item');
      const snippet = allSnippets.find(s => s.id === snippetId);

      item.ondblclick = (e) => {
        e.stopPropagation();
        this.hideTooltip();
        if (snippet && snippet.code) {
          this.insertSnippetAtCursor(snippet.code, snippet.title);
        }
      };
    });

    // Mouse-Over Hover NUR auf das ? Icon
    this.container.querySelectorAll('[data-action="help"]').forEach(btn => {
      const snippetId = btn.getAttribute('data-snippet-id');
      const snippet = allSnippets.find(s => s.id === snippetId);

      btn.onmouseenter = (e) => {
        if (snippet) this.showSnippetTooltip(e, snippet);
      };

      btn.onmouseleave = () => {
        this.hideTooltip();
      };
    });

    // Klick auf Einfügen / Kopieren Buttons
    listContainer.onclick = (e) => {
      // 0. Jump to Task Button
      const jumpTaskBtn = e.target.closest('[data-action="jump-task"]');
      if (jumpTaskBtn) {
        e.stopPropagation();
        const taskId = jumpTaskBtn.getAttribute('data-task-id');
        if (taskId && window.openTaskInBacklog) {
          window.openTaskInBacklog(this.project, taskId);
        }
        return;
      }

      // 0b. Create Task Button
      const createTaskBtn = e.target.closest('[data-action="create-task"]');
      if (createTaskBtn) {
        e.stopPropagation();
        if (window.createTaskForScript) {
          window.createTaskForScript(this.project, this.activeScript || { name: this.currentFilename });
        }
        return;
      }

      // 1. Einfügen Button
      const insertBtn = e.target.closest('[data-action="insert"]');
      if (insertBtn) {
        e.stopPropagation();
        this.hideTooltip();
        const snippetId = insertBtn.getAttribute('data-snippet-id');
        const snippet = allSnippets.find(s => s.id === snippetId);
        if (snippet && snippet.code) {
          this.insertSnippetAtCursor(snippet.code, snippet.title);
        }
        return;
      }

      // 2. Kopieren Button
      const copyBtn = e.target.closest('[data-action="copy"]');
      if (copyBtn) {
        e.stopPropagation();
        const snippetId = copyBtn.getAttribute('data-snippet-id');
        const snippet = allSnippets.find(s => s.id === snippetId);
        if (snippet && snippet.code && navigator.clipboard) {
          navigator.clipboard.writeText(snippet.code);
          if (window.luprunnerNotify) {
            window.luprunnerNotify(`'${snippet.title}' in Zwischenablage kopiert`, 'success', 2000);
          }
        }
        return;
      }
    };
  },

  insertSnippetAtCursor(snippetCode = '', snippetTitle = 'Funktion') {
    if (!this.monacoInstance) return;

    const selection = this.monacoInstance.getSelection();
    if (!selection) return;

    // Text an Cursor-Position einfügen
    const op = {
      range: selection,
      text: snippetCode,
      forceMoveMarkers: true
    };

    this.monacoInstance.executeEdits('helper-snippet-insert', [op]);
    this.monacoInstance.focus();

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`✨ '${snippetTitle}' an Cursor-Position eingefügt`, 'success', 2500);
    }
  },

  bindJMeterCodeToolbarEvents(toolbarEl) {
    if (!toolbarEl) return;
    const btnTree = toolbarEl.querySelector('#btn-jmx-toggle-tree');
    if (btnTree) {
      btnTree.onclick = () => {
        const latestXml = this.monacoInstance ? this.monacoInstance.getValue() : this.currentCode;
        this.jmeterViewMode = 'tree';
        this.jmeterTreeView.setViewMode('tree');
        this.jmeterTreeView.loadXml(latestXml, true);
        this.updateViewModes();
      };
    }
    const btnLaunch = toolbarEl.querySelector('#btn-jmx-launch-gui');
    if (btnLaunch) {
      btnLaunch.onclick = () => this.jmeterTreeView.launchJMeterGui();
    }
    const btnReload = toolbarEl.querySelector('#btn-jmx-reload-from-disk');
    if (btnReload) {
      btnReload.onclick = () => this.jmeterTreeView.reloadFromDisk();
    }
    const btnExpand = toolbarEl.querySelector('#btn-expand-editor-helper');
    if (btnExpand) {
      btnExpand.onclick = () => this.setHelperCollapsed(false);
    }
  }
};
