/**
 * planning_preview_mixin.js
 * Document preview tabs (VS Code preview/pin semantics), Markdown and Monaco
 * preview mounting, Monaco lifecycle disposal, and sidebar splitter handling.
 */

import { apiFetch } from '../../services/api_client.js';
import { renderMarkdown } from './markdown_renderer.js?v=20261126a';

export const planningPreviewMixin = {
  /** Opens a document tab in preview (transient) or pinned mode. */
  openDocument(docId, filename, kind, { isPreview = true } = {}) {
    const tabId = `doc:${docId}`;
    const existing = this.openTabs.find(t => t.id === tabId);

    if (existing) {
      // Upgrade an existing preview tab to pinned on double-click.
      if (!isPreview) existing.isPreview = false;
      this.activeTabId = tabId;
      this.render();
      return;
    }

    // Replace existing transient preview tabs (VS Code preview tab semantics).
    if (isPreview) {
      this.openTabs.forEach((t) => {
        if (t.isPreview) this._disposeMonaco(t.id);
      });
      this.openTabs = this.openTabs.filter(t => !t.isPreview);
    }

    const tab = {
      id: tabId,
      name: filename || 'Dokument',
      type: 'preview',
      kind: kind || '',
      language: this._languageForKind(kind, filename),
      icon: this._iconForKind(kind),
      title: filename,
      isPreview,
      content: null,
      loading: true,
      error: null
    };
    this.openTabs.push(tab);
    this.activeTabId = tabId;
    this.render();
    this.loadTabContent(tabId, docId);
  },

  /** Loads raw document content from the planning API for a preview tab. */
  async loadTabContent(tabId, docId) {
    const tab = this.openTabs.find(t => t.id === tabId);
    if (!tab) return;
    try {
      const res = await apiFetch(`/api/v1/planning/documents/${encodeURIComponent(docId)}/content`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      tab.content = data.content || '';
      tab.kind = data.kind || tab.kind;
      tab.language = this._languageForKind(tab.kind, tab.name);
    } catch (err) {
      tab.error = `Inhalt konnte nicht geladen werden: ${err.message}`;
    } finally {
      tab.loading = false;
    }
    // Re-render only while this tab remains active.
    if (this.activeTabId === tabId) this.render();
  },

  /** Switches the active center-pane tab if it exists. */
  activateTab(tabId) {
    if (!this.openTabs.find(t => t.id === tabId)) return;
    this.activeTabId = tabId;
    this.render();
  },

  /** Closes a tab, disposes its Monaco editor, and ensures a fallback tab stays active. */
  closeTab(tabId) {
    const idx = this.openTabs.findIndex(t => t.id === tabId);
    if (idx === -1) return;
    this._disposeMonaco(tabId);
    this.openTabs.splice(idx, 1);
    if (this.activeTabId === tabId) {
      const next = this.openTabs[idx] || this.openTabs[idx - 1] || this.openTabs[0];
      this.activeTabId = next ? next.id : 'review';
      if (!this.openTabs.find(t => t.id === 'review')) {
        this.openTabs.unshift({
          id: 'review',
          name: 'Review',
          type: 'review',
          icon: 'sparkles',
          title: 'Generierte Szenarien & Tasks',
          isPreview: false
        });
        this.activeTabId = 'review';
      }
    }
    this.render();
  },

  /** Maps a document kind to its Lucide icon name. */
  _iconForKind(kind) {
    const k = String(kind || '').toLowerCase();
    if (k === 'pdf') return 'file-text';
    if (k === 'docx' || k === 'doc') return 'file-text';
    if (k === 'openapi' || k === 'swagger') return 'file-json';
    if (k === 'har') return 'file-code';
    if (k === 'markdown' || k === 'md') return 'file-text';
    return 'file-text';
  },

  /** Resolves the Monaco syntax language from document kind and filename extension. */
  _languageForKind(kind, filename) {
    const k = String(kind || '').toLowerCase();
    const fn = String(filename || '').toLowerCase();
    if (k === 'openapi' || k === 'swagger' || fn.endsWith('.json') || k === 'har') return 'json';
    if (fn.endsWith('.yaml') || fn.endsWith('.yml')) return 'yaml';
    if (k === 'markdown' || fn.endsWith('.md')) return 'markdown';
    if (k === 'pdf' || k === 'docx' || k === 'doc') return 'plaintext';
    if (fn.endsWith('.txt') || k === 'text') return 'plaintext';
    return 'plaintext';
  },

  /** Mounts the active preview tab using either Markdown rendering or read-only Monaco. */
  _mountPreviewContent() {
    const activeTab = this.openTabs.find(t => t.id === this.activeTabId);
    if (!activeTab || activeTab.type !== 'preview' || !activeTab.content) return;

    if (activeTab.language === 'markdown') {
      this._mountMarkdownPreview(activeTab);
    } else {
      this._mountPreviewMonaco(activeTab);
    }
  },

  /** Renders sanitized Markdown HTML into the active preview container. */
  _mountMarkdownPreview(tab) {
    const container = this.container.querySelector(`[data-planning-preview="${tab.id}"]`);
    if (!container || !document.body.contains(container)) return;
    this._disposeMonaco(tab.id);
    try {
      container.innerHTML = renderMarkdown(tab.content);
    } catch (_) {
      container.textContent = String(tab.content);
    }
  },

  /** Mounts or re-layouts a read-only Monaco editor for the active preview tab. */
  _mountPreviewMonaco(activeTab) {
    const container = this.container.querySelector(`[data-planning-preview="${activeTab.id}"]`);
    if (!container) return;

    // Reuse an existing instance when its DOM node is still attached.
    let editor = this._monacoInstances.get(activeTab.id);
    if (editor) {
      const domNode = editor.getDomNode && editor.getDomNode();
      if (domNode && document.body.contains(domNode)) {
        try {
          editor.layout();
          return;
        } catch (_) {}
      }
      this._disposeMonaco(activeTab.id);
    }

    const mount = () => {
      if (!window.monaco) return;
      const language = activeTab.language || 'plaintext';
      const isLight = document.documentElement.classList.contains('light');
      const theme = isLight ? 'vscode-light-plus' : 'vscode-dark-plus';
      editor = window.monaco.editor.create(container, {
        value: String(activeTab.content),
        language,
        theme,
        readOnly: true,
        minimap: { enabled: false },
        lineNumbers: 'on',
        renderIndentGuides: true,
        renderLineHighlight: 'line',
        scrollBeyondLastLine: false,
        automaticLayout: true,
        fontSize: 13,
        fontLigatures: false,
        wordWrap: 'on',
        renderWhitespace: 'none',
        smoothScrolling: true,
        cursorBlinking: 'smooth',
        overviewRulerLanes: 0
      });
      this._monacoInstances.set(activeTab.id, editor);
    };

    if (window.monaco) {
      mount();
    } else {
      window.addEventListener('monaco-ready', mount, { once: true });
    }
  },

  /** Safely disposes and removes the Monaco editor associated with a tab ID. */
  _disposeMonaco(tabId) {
    const editor = this._monacoInstances.get(tabId);
    if (editor) {
      try { editor.dispose(); } catch (_) {}
      this._monacoInstances.delete(tabId);
    }
  },

  /** Binds horizontal drag-resizing for the documents sidebar splitter. */
  _bindSplitter() {
    const splitter = this.container.querySelector('#planning-splitter');
    const panel = this.container.querySelector('#planning-docs-panel');
    if (!splitter || !panel) return;

    splitter.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = this.docsWidth;

      const onMouseMove = (moveEv) => {
        const newWidth = Math.max(240, Math.min(640, startWidth + (moveEv.clientX - startX)));
        this.docsWidth = newWidth;
        panel.style.width = `${newWidth}px`;
      };
      const onMouseUp = () => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    });
  }
};
