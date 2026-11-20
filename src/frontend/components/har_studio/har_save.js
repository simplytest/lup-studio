/** har_save.js – Speicher-/Export-Mixin für HarHttpGenerator. */
import { scanHarEntriesWithCatalogRules } from '@shared/flow/correlate/correlation_rules_catalog.js';

export const harSaveMixin = {
  runAutocorrelation() {
    const entries = this.studioView.analysis?.entries || [];
    const baseCorrs = this.studioView.analysis?.correlations || [];
    const catalogCorrs = scanHarEntriesWithCatalogRules(entries, baseCorrs);
    const corrs = [...baseCorrs, ...catalogCorrs];

    if (corrs.length === 0) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify('Keine dynamischen Tokens zur Autokorrelation in den Responses gefunden.', 'info', 3000);
      }
      return;
    }

    let addedCount = 0;
    corrs.forEach(c => {
      const exists = this.testRules.some(r => r.type === 'CORRELATION' && (r.tokenName === (c.var_name || c.token_name) || r.description.includes(c.token_name || '')));
      if (!exists) {
        this.testRules.push({
          id: `rule_corr_${Date.now()}_${addedCount}`,
          type: 'CORRELATION',
          scope: c.source_url ? `Request #${c.source_entry_id}` : 'Body',
          description: `Auto-correlate: ${c.token_name || 'token'} (${c.extractor_type || 'JSON'})`,
          tokenName: c.var_name || c.token_name || 'token',
          tokenValue: c.exact_value || c.value_sample || '',
          sourceEntryId: c.source_entry_id,
          targetEntryIds: c.target_entry_ids,
          extractorType: c.extractor_type,
          extractPath: c.extract_path,
          leftBoundary: c.left_boundary || '',
          rightBoundary: c.right_boundary || '',
          active: true
        });
        addedCount++;
      }
    });

    this.generateOnTheFlyScript();

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`🪄 Autokorrelation erfolgreich: ${addedCount} Token-Regeln hinzugefügt.`, 'success', 3000);
    }
  },

  // Persistiert nur explizite Transaktions-Zuweisungen. Requests ohne eigene
  // Transaktion gehören implizit zur Standard-Transaktion (transactions[0]) und
  // werden deshalb nicht in die Map geschrieben – so bleibt workspace.json schlank.
  buildPersistedTransactionMap() {
    const defaultTxId = this.transactions?.[0]?.id || null;
    const compacted = {};
    Object.entries(this.entryTransactionMap || {}).forEach(([entryId, txId]) => {
      if (txId && txId !== defaultTxId) {
        compacted[entryId] = txId;
      }
    });
    return compacted;
  },

  async promptSaveAsWithEngine(engine = 'k6_http') {
    if (!this.studioView?.script || !this.studioView?.project) return;

    let contentToSave = '';
    let ext = '.js';

    if (engine === 'jmeter') {
      ext = '.jmx';
      if (!this.jmeterScript) {
        await this.fetchJMeterPreview();
      }
      contentToSave = this.jmeterScript;
    } else if (engine === 'k6_browser') {
      ext = '.browser.js';
      if (!this.browserScript) {
        this.generateBrowserPreview();
      }
      contentToSave = this.browserScript;
    } else {
      engine = 'k6_http';
      ext = '.js';
      if (!this.generatedScript) {
        this.generateOnTheFlyScript();
      }
      contentToSave = this.generatedScript;
    }

    const isGuid = (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || '').trim());
    const scriptOpts = this.studioView.script?.script_options_json || {};
    const manifest = scriptOpts.har_studio_manifest || {};
    const targetUrl = manifest.target_url || scriptOpts.target_url || scriptOpts.recording_context?.target_url || '';

    let defaultStem = '';
    if (targetUrl) {
      try {
        const u = new URL(targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`);
        if (u.hostname && !isGuid(u.hostname)) defaultStem = u.hostname.replace(/^www\./i, '');
      } catch (_) {}
    }

    if (!defaultStem) {
      const candidate = this.studioView.script?.display_name || scriptOpts.display_name || '';
      if (candidate && !isGuid(candidate)) {
        let clean = candidate.trim();
        defaultStem = clean.includes(' - ') ? clean.split(' - ')[0].trim().replace(/^www\./i, '') : clean.replace(/^www\./i, '');
      }
    }

    if (!defaultStem && this.allowedHosts && this.allowedHosts.size > 0) {
      const firstHost = Array.from(this.allowedHosts).find(h => !h.includes('cdn') && !h.includes('analytics')) || Array.from(this.allowedHosts)[0];
      if (firstHost) defaultStem = firstHost.replace(/^www\./i, '');
    }

    if (!defaultStem) {
      const raw = (this.studioView.script?.name || '').replace(/\.har$/i, '').replace(/\.browser\.js$/i, '').replace(/\.jmx$/i, '').replace(/\.js$/i, '').trim();
      defaultStem = isGuid(raw) ? 'loadtest' : raw;
    }

    const targetScriptName = `${defaultStem}${ext}`;

    let contentHash = '';
    if (window.crypto && window.crypto.subtle) {
      try {
        const msgUint8 = new TextEncoder().encode(contentToSave || '');
        const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        contentHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      } catch (_) {}
    }

    const scriptObj = {
      id: null,
      name: targetScriptName,
      folder_id: null,
      target_engine: engine,
      content: contentToSave,
      har_recipe: {
        version: '2.0',
        source_har_file: this.studioView.script.name,
        source_har_id: this.studioView.script.id,
        target_script_name: targetScriptName,
        target_engine: engine,
        generated_content_hash: contentHash,
        allowed_hosts: Array.from(this.allowedHosts),
        allowed_document_types: Array.from(this.allowedDocumentTypes),
        excluded_entry_ids: Array.from(this.excludedEntryIds),
        deleted_entry_ids: Array.from(this.deletedEntryIds),
        transactions: this.transactions,
        entry_transaction_map: this.buildPersistedTransactionMap(),
        test_rules: this.testRules,
        sla_assignments: this.slaAssignments,
        header_export_mode: this.headerExportMode,
        export_cookies: this.exportCookies,
        generated_at: new Date().toISOString()
      }
    };

    if (window.promptSaveAsScript) {
      window.promptSaveAsScript(this.studioView.project, scriptObj, contentToSave, engine);
    }
  },

  async saveScriptWithRecipe(andRun = false) {
    if (!this.studioView.script || !this.studioView.project) return;

    if (this.scriptPreviewEngine === 'jmeter') {
      return this.generateAndSaveJMeterScript(andRun);
    }

    const isBrowser = this.scriptPreviewEngine === 'k6_browser';
    const currentEngine = isBrowser ? 'k6_browser' : 'k6_http';
    if (isBrowser && !this.browserScript) {
      this.generateBrowserPreview();
    }
    const contentToSave = isBrowser ? this.browserScript : this.generatedScript;

    // 1. Skriptname prüfen bzw. abfragen
    let targetScriptName = this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName;
    if (!targetScriptName || (!this.studioView.activeEditingTargetScript && (targetScriptName.includes('-4') || targetScriptName.length > 30 || targetScriptName === 'test.js'))) {
      targetScriptName = this.studioView.promptForScriptName ? this.studioView.promptForScriptName(currentEngine) : null;
      if (!targetScriptName) return; // Benutzer hat abgebrochen
    }

    if (this.studioView.hasManualEdits) {
      const confirmOverwrite = window.confirm(
        `Achtung: Das Zielskript '${targetScriptName}' wurde manuell im Code-Editor bearbeitet!\n\n` +
        `Wenn du jetzt speicherst, werden deine manuellen Änderungen durch das generierte Skript überschrieben.\n\n` +
        `Möchtest du das Skript wirklich überschreiben?`
      );
      if (!confirmOverwrite) return;
    }

    let contentHash = '';
    if (window.crypto && window.crypto.subtle) {
      try {
        const msgUint8 = new TextEncoder().encode(contentToSave || '');
        const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        contentHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      } catch (_) {}
    }

    // Skripte gehören immer in den Standardordner "Skripte" (folder_id: null bzw. bestehendes Skript)
    const targetFolderId = this.studioView.activeEditingTargetScript ? this.studioView.activeEditingTargetScript.folder_id : null;

    if (this.studioView.onScriptGenerated) {
      const savedScript = {
        id: this.studioView.activeEditingTargetScript?.id,
        name: targetScriptName,
        folder_id: targetFolderId,
        content: contentToSave,
        target_engine: currentEngine,
        har_recipe: {
          version: '2.0',
          source_har_file: this.studioView.script.name,
          source_har_id: this.studioView.script.id,
          target_script_name: targetScriptName,
          target_engine: currentEngine,
          generated_content_hash: contentHash,
          allowed_hosts: Array.from(this.allowedHosts),
          allowed_document_types: Array.from(this.allowedDocumentTypes),
          excluded_entry_ids: Array.from(this.excludedEntryIds),
          deleted_entry_ids: Array.from(this.deletedEntryIds),
          transactions: this.transactions,
          entry_transaction_map: this.buildPersistedTransactionMap(),
          test_rules: this.testRules,
          sla_assignments: this.slaAssignments,
          header_export_mode: this.headerExportMode,
          export_cookies: this.exportCookies,
          generated_at: new Date().toISOString()
        }
      };

      await this.studioView.onScriptGenerated(savedScript);

      this.studioView.hasManualEdits = false;
      this.render(this.container);

      if (window.luprunnerNotify) {
        window.luprunnerNotify(`✅ Skript '${targetScriptName}' (${currentEngine === 'k6_browser' ? 'k6-Browser' : 'k6-HTTP'}) erfolgreich im Ordner Skripte gesichert!`, 'success', 3500);
      }

      if (andRun && this.studioView.onValidateScript) {
        this.studioView.onValidateScript(contentToSave, savedScript);
      }
    }
  },

  _buildJMeterPayload(targetScriptName) {
    const allEntries = this.studioView.analysis?.entries || this.studioView.entries || [];
    const selectedEntryIds = allEntries
      .filter(e => !this.deletedEntryIds.has(e.id))
      .filter(e => {
        let domain = e.domain;
        if (!domain && e.url) {
          try { domain = new URL(e.url).hostname; } catch (_) {}
        }
        if (domain && !this.allowedHosts.has(domain)) return false;
        const cat = (e.category || 'other').toLowerCase();
        if (!this.allowedDocumentTypes.has(cat)) return false;
        return !this.excludedEntryIds.has(e.id);
      })
      .map(e => e.id);

    const excludedDomains = (this.allHostsList || [])
      .filter(h => !this.allowedHosts.has(h.domain))
      .map(h => h.domain);

    const groups = (this.transactions || []).map(t => ({
      id: t.id,
      name: t.name,
      parent_id: t.parentId || null,
      entry_ids: Object.entries(this.entryTransactionMap || {})
        .filter(([_, txId]) => txId === t.id)
        .map(([eid, _]) => parseInt(eid, 10))
        .filter(eid => selectedEntryIds.includes(eid))
    }));

    const correlations = (this.testRules || [])
      .filter(r => r.type === 'CORRELATION' && r.active)
      .map(r => ({
        id: r.id,
        token_name: r.tokenName,
        source_entry_id: r.sourceEntryId,
        target_entry_ids: r.targetEntryIds || [],
        extractor_type: r.extractorType || 'JSON',
        extract_path: r.extractPath || '',
        auto_apply: true
      }));

    return {
      script_id: this.studioView.script.id,
      target_engine: 'jmeter',
      output_script_name: targetScriptName,
      output_folder_id: null,
      overwrite_confirmed: true,
      selected_entry_ids: selectedEntryIds,
      excluded_domains: excludedDomains,
      filter_assets: false,
      groups,
      correlations
    };
  },

  async fetchJMeterPreview() {
    if (!this.studioView?.script || !this.studioView?.project) return;
    this.isFetchingJmeter = true;
    this.render(this.container);

    try {
      const token = localStorage.getItem('luprunner_token') || localStorage.getItem('access_token') || '';
      const projectId = this.studioView.project.id;
      const targetStem = (this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName || this.studioView.script.name || 'test.har')
        .replace(/\.har$/i, '').replace(/\.js$/i, '').replace(/\.jmx$/i, '');
      const payload = this._buildJMeterPayload(`${targetStem}.jmx`);

      const res = await fetch(`/api/v1/projects/${projectId}/har/preview-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'HTTP ' + res.status }));
        throw new Error(err.detail || 'Fehler beim Abrufen der JMeter-Vorschau');
      }

      const data = await res.json();
      this.jmeterScript = data.code || '';
    } catch (err) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Fehler bei JMeter-Vorschau: ${err.message}`, 'error', 4000);
      }
    } finally {
      this.isFetchingJmeter = false;
      this.render(this.container);
    }
  },

  async generateAndSaveJMeterScript() {
    if (!this.studioView.script || !this.studioView.project) return;

    let defaultStem = (this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName || this.studioView.script.name || 'test.har')
      .replace(/\.har$/i, '').replace(/\.js$/i, '').replace(/\.jmx$/i, '');
    let targetScriptName = `${defaultStem}.jmx`;

    const chosen = window.prompt('Apache JMeter Testplan Dateiname (.jmx):', targetScriptName);
    if (!chosen) return;
    targetScriptName = chosen.trim();
    if (!targetScriptName.endsWith('.jmx')) {
      targetScriptName += '.jmx';
    }

    try {
      const token = localStorage.getItem('luprunner_token') || localStorage.getItem('access_token') || '';
      const projectId = this.studioView.project.id;
      const payload = this._buildJMeterPayload(targetScriptName);

      if (window.outputTerminalAddLog) {
        window.outputTerminalAddLog(`⚙️ Generiere Apache JMeter Testplan '${targetScriptName}'...`);
      }

      const res = await fetch(`/api/v1/projects/${projectId}/har/generate-from-studio`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'HTTP ' + res.status }));
        throw new Error(err.detail || 'Fehler beim Generieren des JMeter Testplans');
      }

      const result = await res.json();
      if (result.script) {
        if (this.studioView.onScriptGenerated) {
          await this.studioView.onScriptGenerated(result.script);
        }
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`✅ JMeter Testplan '${result.script.name}' erfolgreich im Ordner Skripte gesichert!`, 'success', 3500);
        }
      }
    } catch (err) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Fehler: ${err.message}`, 'error', 4000);
      }
    }
  }
};
