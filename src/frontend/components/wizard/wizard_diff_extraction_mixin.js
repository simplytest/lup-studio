/**
 * wizard_diff_extraction_mixin.js
 * Primary-vs-replay diff pairing, Monaco diff editor lifecycle, and manual value
 * extraction (including Ollama assistance) for RecordingFlowWizard.
 */

import { suggestManualExtractionWithOllama } from '@shared/flow/correlate/dual_har_llm_assistant.js';

export const wizardDiffExtractionMixin = {
  /**
   * Aligns filtered primary and replay HAR entries by (method + pathname) and computes diffs.
   */
  getReplayDiffPairs() {
    if (!this.primaryAnalysis || !this.replayAnalysis) return [];

    const normalizePath = (rawUrl) => {
      if (!rawUrl) return '/';
      try { return new URL(rawUrl).pathname.replace(/\/+/g, '/') || '/'; }
      catch (_) { return String(rawUrl).split('?')[0]; }
    };

    const primaryEntries = (this.primaryAnalysis.entries || []).filter(e =>
      this.primarySelectedEntryIds.has(e.id)
    );
    const replayEntries = (this.replayAnalysis.entries || []).filter(e =>
      this.replaySelectedEntryIds.has(e.id)
    );

    // Group replay entries into ordered buckets by (method + normalized path)
    const replayBuckets = new Map();
    for (const re of replayEntries) {
      const key = `${(re.method || 'GET').toUpperCase()} ${normalizePath(re.url)}`;
      if (!replayBuckets.has(key)) replayBuckets.set(key, []);
      replayBuckets.get(key).push(re);
    }
    const cursor = new Map();

    const pairs = [];
    for (const pe of primaryEntries) {
      const key = `${(pe.method || 'GET').toUpperCase()} ${normalizePath(pe.url)}`;
      const bucket = replayBuckets.get(key) || [];
      const cur = cursor.get(key) || 0;
      const replay = cur < bucket.length ? bucket[cur] : null;
      cursor.set(key, cur + 1);

      // Detect status, query parameter, and MIME type differences
      const diffs = [];
      if (replay) {
        if ((pe.status || 0) !== (replay.status || 0)) {
          diffs.push({ kind: 'status', primary: pe.status, replay: replay.status });
        }
        const pq = new URL(pe.url).searchParams;
        const rq = new URL(replay.url).searchParams;
        for (const [k, v] of pq.entries()) {
          const rv = rq.get(k);
          if (rv !== undefined && rv !== v) diffs.push({ kind: 'query', name: k, primary: v, replay: rv });
        }
        const pMime = (pe.mime_type || '').toLowerCase();
        const rMime = (replay.mime_type || '').toLowerCase();
        if (pMime && rMime && pMime !== rMime) {
          diffs.push({ kind: 'mime', primary: pMime, replay: rMime });
        }
      }

      pairs.push({
        primary: pe,
        replay,
        method: pe.method,
        path: normalizePath(pe.url),
        matched: !!replay,
        diffs
      });
    }

    // Append unmatched replay-only requests
    const pairedReplayIds = new Set(pairs.filter(p => p.replay).map(p => p.replay.id));
    for (const re of replayEntries) {
      if (pairedReplayIds.has(re.id)) continue;
      pairs.push({
        primary: null,
        replay: re,
        method: re.method,
        path: normalizePath(re.url),
        matched: false,
        diffs: []
      });
    }

    return pairs;
  },

  /**
   * Builds side-by-side aligned JSON documents for the paired-requests diff view.
   */
  buildReplayPairingTexts() {
    const pairs = this.getReplayDiffPairs();
    const placeholder = (note) => ({ _status: 'fehlend', _note: note });
    const original = JSON.stringify({
      _comment: 'Gefilterte Pairings – Primäraufnahme',
      entries: pairs.map(pair => pair.primary || placeholder('Kein passender Replay-Request'))
    }, null, 2);
    const modified = JSON.stringify({
      _comment: 'Gefilterte Pairings – Replayaufnahme',
      entries: pairs.map(pair => pair.replay || placeholder('Kein passender Primär-Request'))
    }, null, 2);
    return { language: 'json', original, modified };
  },

  /**
   * Builds side-by-side raw HAR JSON documents for the raw diff view.
   */
  buildReplayRawTexts() {
    const original = this.primaryRawHarObj
      ? JSON.stringify(this.primaryRawHarObj, null, 2)
      : '';
    const modified = this.replayRawHarObj
      ? JSON.stringify(this.replayRawHarObj, null, 2)
      : (this.replayRawHarText || '');
    return { language: 'json', original, modified };
  },

  /**
   * Returns the Monaco diff document pair matching the active diff view mode.
   */
  buildReplayDiffContent() {
    return this.replayDiffViewMode === 'raw'
      ? this.buildReplayRawTexts()
      : this.buildReplayPairingTexts();
  },

  /**
   * Disposes the mounted Monaco diff editor and its text models.
   */
  disposeReplayDiffEditor() {
    if (this.replayDiffEditor) {
      this.replayDiffEditor.dispose();
      this.replayDiffEditor = null;
    }
    if (this.replayDiffOriginalModel) {
      this.replayDiffOriginalModel.dispose();
      this.replayDiffOriginalModel = null;
    }
    if (this.replayDiffModifiedModel) {
      this.replayDiffModifiedModel.dispose();
      this.replayDiffModifiedModel = null;
    }
  },

  /**
   * Mounts the Monaco diff editor on Step 3 once Monaco is available.
   */
  mountReplayDiffEditor() {
    if (this.currentStep !== 3 || !this.showReplayDiff) return;
    const host = this.container?.querySelector('#wizard-replay-diff-host');
    if (!host) return;

    // Monaco loads asynchronously via the AMD loader (index.html dispatches 'monaco-ready').
    if (!window.monaco?.editor) {
      window.addEventListener('monaco-ready', () => this.mountReplayDiffEditor(), { once: true });
      return;
    }

    this.disposeReplayDiffEditor();

    const isLight = document.documentElement.classList.contains('light');
    this.replayDiffEditor = window.monaco.editor.createDiffEditor(host, {
      theme: isLight ? 'vscode-light-plus' : 'vscode-dark-plus',
      automaticLayout: true,
      fontSize: 12,
      fontFamily: "Menlo, Monaco, 'Courier New', monospace",
      readOnly: true,
      renderSideBySide: true,
      scrollBeyondLastLine: false,
      minimap: { enabled: false },
      renderOverviewRuler: false
    });

    const { language, original, modified } = this.buildReplayDiffContent();
    this.replayDiffOriginalModel = window.monaco.editor.createModel(original, language);
    this.replayDiffModifiedModel = window.monaco.editor.createModel(modified, language);
    this.replayDiffEditor.setModel({
      original: this.replayDiffOriginalModel,
      modified: this.replayDiffModifiedModel
    });
  },

  /**
   * Locates the first primary HAR entry containing the given value in request or response data.
   */
  findEntryForValue(value) {
    const norm = String(value || '').trim();
    if (!norm) return null;
    const entries = this.primaryAnalysis?.entries || [];
    for (const entry of entries) {
      // Request parameters
      const params = this.collectRequestParams(entry);
      for (const [location, paramValue] of params.entries()) {
        if (String(paramValue) === norm) {
          return { entry, location, side: 'request' };
        }
      }
      // Response headers
      for (const header of (entry.response_headers || entry.response?.headers || [])) {
        if (String(header.value || '').trim() === norm) {
          return { entry, location: `response_header:${header.name}`, side: 'response' };
        }
      }
      // Response body
      const body = entry.response_body || entry.response?.content?.text || '';
      if (body.indexOf(norm) >= 0) {
        return { entry, location: 'response_body', side: 'response' };
      }
    }
    return null;
  },

  /**
   * Collects query, form, flattened JSON body, and header parameters for a HAR entry.
   */
  collectRequestParams(entry) {
    const map = new Map();
    try {
      const u = new URL(entry.url || '');
      for (const [k, v] of u.searchParams.entries()) map.set(`query:${k}`, v);
    } catch (_) {}
    const post = entry.post_data || '';
    if (post.includes('=') && !post.trim().startsWith('{') && !post.trim().startsWith('<')) {
      try {
        for (const [k, v] of new URLSearchParams(post).entries()) map.set(`form:${k}`, v);
      } catch (_) {}
    }
    try {
      if (post.trim().startsWith('{')) {
        const flat = (obj, prefix = '$') => {
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
            for (const [k, v] of Object.entries(obj)) {
              if (v && typeof v === 'object') flat(v, `${prefix}.${k}`);
              else map.set(`json:${prefix}.${k}`, v == null ? '' : String(v));
            }
          }
        };
        flat(JSON.parse(post));
      }
    } catch (_) {}
    for (const header of (entry.request_headers || [])) {
      const name = String(header.name || '').toLowerCase();
      if (name && !['host', 'connection', 'content-length'].includes(name)) {
        map.set(`header:${name}`, header.value || '');
      }
    }
    return map;
  },

  /**
   * Reads the currently selected text from the Monaco diff editor and prepares manual extraction.
   */
  extractSelectionFromDiff() {
    if (!this.replayDiffEditor) return;
    // Determine focused pane (original = primary, modified = replay)
    const originalEditor = this.replayDiffEditor.getOriginalEditor();
    const modifiedEditor = this.replayDiffEditor.getModifiedEditor();
    let value = '';
    let side = 'primary';
    const origSel = originalEditor.getSelection();
    const origVal = origSel ? originalEditor.getModel().getValueInRange(origSel) : '';
    const modSel = modifiedEditor.getSelection();
    const modVal = modSel ? modifiedEditor.getModel().getValueInRange(modSel) : '';
    if (origVal && origVal.length >= 2) { value = origVal; side = 'primary'; }
    else if (modVal && modVal.length >= 2) { value = modVal; side = 'replay'; }
    if (!value) {
      this.manualExtraction = { error: 'Bitte zuerst einen Wert im Diff markieren.', loading: false };
      this.render();
      return;
    }
    // Strip surrounding JSON quotes from the selected value
    value = value.replace(/^["']|["']$/g, '').trim();
    const found = this.findEntryForValue(value);
    if (!found) {
      this.manualExtraction = { value, error: 'Wert in keiner Aufnahme gefunden.', loading: false };
      this.render();
      return;
    }
    this.manualExtraction = {
      value,
      side,
      consumerEntryId: found.entry.id,
      consumerLocation: found.location,
      consumerSide: found.side,
      suggestion: null,
      loading: false,
      error: null
    };
    this.render();
  },

  /**
   * Requests an Ollama-assisted extractor or date-format suggestion for the manual selection.
   */
  async runManualExtractionAi() {
    if (!this.manualExtraction?.value || this.manualExtraction.loading) return;
    const entries = this.primaryAnalysis?.entries || [];
    const consumerIdx = entries.findIndex(entry => entry.id === this.manualExtraction.consumerEntryId);
    const priorEntries = consumerIdx >= 0 ? entries.slice(0, consumerIdx) : entries;
    const consumerEntry = entries.find(entry => entry.id === this.manualExtraction.consumerEntryId);
    this.manualExtraction.loading = true;
    this.manualExtraction.error = null;
    this.render();
    try {
      const result = await suggestManualExtractionWithOllama({
        value: this.manualExtraction.value,
        consumerRequest: {
          method: consumerEntry?.method,
          url: consumerEntry?.url,
          location: this.manualExtraction.consumerLocation
        },
        priorEntries,
        ...this.ollamaSettings
      });
      this.manualExtraction.suggestion = result;
    } catch (error) {
      this.manualExtraction.error = `Einstein-Fehler: ${error.message}`;
    } finally {
      this.manualExtraction.loading = false;
      this.render();
    }
  },

  /**
   * Commits the pending manual diff extraction into the detected correlations list.
   */
  commitManualExtraction() {
    const me = this.manualExtraction;
    if (!me?.value) return;
    const suggestion = me.suggestion;
    const consumerEntry = (this.primaryAnalysis?.entries || []).find(entry => entry.id === me.consumerEntryId);
    const id = `manual_${Date.now()}`;
    if (suggestion?.is_date_field) {
      this.detectedCorrelations.push({
        id,
        vendor: 'manual_diff',
        token_name: me.consumerLocation || 'Manuelles Datum',
        var_name: me.consumerLocation?.split(':').pop() || 'manual_date',
        is_date_field: true,
        date_format: suggestion.date_format || 'iso',
        date_preset: suggestion.is_default_format ? suggestion.date_format : null,
        date_pattern: !suggestion.is_default_format ? suggestion.date_format : null,
        is_default_format: !!suggestion.is_default_format,
        exact_value: me.value,
        replay_value: '',
        target_url: consumerEntry?.url || '',
        target_entry_ids: consumerEntry ? [consumerEntry.id] : [],
        replay_target_entry_ids: [],
        locations: [me.consumerLocation],
        is_dual_diff: false,
        verification_status: 'verified',
        verified_runs: ['primary'],
        manual: true
      });
    } else {
      const extractor = suggestion?.extractor || {};
      const producerEntry = (this.primaryAnalysis?.entries || []).find(entry =>
        entry.id === suggestion?.producer_entry_id || entry.id === suggestion?.producer?.entry?.id
      );
      this.detectedCorrelations.push({
        id,
        vendor: 'manual_diff',
        token_name: me.consumerLocation || 'Manuelle Korrelation',
        var_name: me.consumerLocation?.split(':').pop() || 'manual_value',
        exact_value: me.value,
        replay_value: '',
        source_url: producerEntry?.url || '',
        source_entry_id: producerEntry?.id || null,
        target_url: consumerEntry?.url || '',
        target_entry_ids: consumerEntry ? [consumerEntry.id] : [],
        replay_target_entry_ids: [],
        locations: [me.consumerLocation],
        extractor_type: extractor.type || 'boundary',
        extract_path: extractor.path || extractor.name || '',
        left_boundary: extractor.left || '',
        right_boundary: extractor.right || '',
        is_dual_diff: false,
        verification_status: 'verified',
        verified_runs: ['primary'],
        manual: true,
        ai_suggestion: suggestion
      });
    }
    this.manualExtraction = null;
    this.render();
  },

  /**
   * Cancels the active manual extraction panel and refreshes the view.
   */
  cancelManualExtraction() {
    this.manualExtraction = null;
    this.render();
  }
};
