/** Explorer-Mixin: Skript-Operationen (Verschieben, Auswahl, Save As, HAR Studio). */
export const explorerScriptOpsMixin = {
  requestExplorerConfirmation({ title, message, confirmLabel = 'Löschen' }) {
    if (this.confirmationResolver) this.confirmationResolver(false);
    return new Promise(resolve => {
      this.confirmationResolver = resolve;
      this.pendingConfirmation = { title, message, confirmLabel };
      this.render();
    });
  },

  showExplorerNotice(message, type = 'success') {
    this.operationNotice = { message, type };
    this.render();
  },

  /**
   * Inline-Eingabe (ersetzt window.prompt). Zeigt ein Eingabefeld direkt in der
   * Explorer-Seitenleiste und liefert den eingegebenen Wert als Promise zurück.
   * Bei Abbruch wird null aufgelöst.
   */
  requestExplorerInput({ title, hint = '', defaultValue = '', placeholder = '', submitLabel = 'OK' } = {}) {
    if (this.inputResolver) this.inputResolver(null);
    return new Promise(resolve => {
      this.inputResolver = resolve;
      this.pendingInput = { title, hint, defaultValue, placeholder, submitLabel };
      this.render();
      requestAnimationFrame(() => {
        const inp = this.container?.querySelector('#explorer-prompt-input');
        if (inp) {
          inp.focus();
          inp.select();
        }
      });
    });
  },

  async getOperationError(response, fallback) {
    const body = await response.text().catch(() => '');
    if (body) {
      try {
        const payload = JSON.parse(body);
        const detail = payload.detail || payload.message;
        if (detail) return typeof detail === 'string' ? detail : JSON.stringify(detail);
      } catch (_) {
        const readable = body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        if (readable && readable.length < 300) return readable;
      }
    }
    return `${fallback} (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}).`;
  },

  async promptMoveScript(script) {
    if (!this.activeProject) return;
    const folders = this.activeProject.folders || [];

    let hint = `0: Skripte (Hauptverzeichnis)`;
    folders.forEach((f, idx) => {
      hint += `\n${idx + 1}: ${f.name}`;
    });

    const choice = await this.requestExplorerInput({
      title: `'${script.name}' verschieben – Zielordner-Nummer:`,
      hint,
      placeholder: 'z. B. 1',
      submitLabel: 'Verschieben'
    });
    if (choice === null) return;
    const num = parseInt(choice.trim(), 10);
    if (isNaN(num)) return;

    let targetFolderId = null;
    if (num === 0) {
      targetFolderId = null;
    } else if (num > 0 && num <= folders.length) {
      targetFolderId = folders[num - 1].id;
    } else {
      this.showExplorerNotice('Ungültige Ordnerauswahl.', 'error');
      return;
    }

    if (script.folder_id === targetFolderId) {
      return;
    }

    await this.moveScriptToFolder(script.id, targetFolderId);
  },

  async moveScriptToFolder(scriptId, targetFolderId, { skipReload = false, silent = false } = {}) {
    const token = localStorage.getItem('luprunner_token');
    if (!token || !this.activeProject) return false;

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${scriptId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          folder_id: targetFolderId
        })
      });

      if (res.ok) {
        if (!skipReload) await this.loadProjects();
        return true;
      } else {
        const detail = await this.getOperationError(res, 'Verschieben fehlgeschlagen');
        this.lastScriptMoveError = detail;
        if (!silent) this.showExplorerNotice(detail, 'error');
        return false;
      }
    } catch (e) {
      console.error('Fehler beim Verschieben des Skripts:', e);
      this.lastScriptMoveError = 'Verbindungsfehler beim Verschieben.';
      if (!silent) this.showExplorerNotice('Verbindungsfehler beim Verschieben.', 'error');
      return false;
    }
  },

  async moveScriptsToFolder(scriptIds, targetFolderId) {
    const uniqueIds = [...new Set(scriptIds)];
    const scripts = (this.activeProject?.scripts || []).filter(script => uniqueIds.includes(script.id));
    const moving = scripts.filter(script => (script.folder_id || null) !== (targetFolderId || null));
    if (!moving.length) return;

    this.lastScriptMoveError = null;
    const movedIds = [];
    for (const script of moving) {
      if (await this.moveScriptToFolder(script.id, targetFolderId, { skipReload: true, silent: true })) {
        movedIds.push(script.id);
      }
    }

    await this.loadProjects();
    if (movedIds.length === moving.length) {
      this.showExplorerNotice(`${movedIds.length} Datei(en) in den Zielordner verschoben.`);
    } else {
      this.showExplorerNotice(
        `${movedIds.length} von ${moving.length} Datei(en) verschoben. ${this.lastScriptMoveError || 'Ein Teil der Dateien konnte nicht verschoben werden.'}`,
        'error'
      );
    }
  },

  async openHarStudioForScript(script) {
    if (!this.activeProject || !script) return;
    const token = localStorage.getItem('luprunner_token');

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/har/scripts/${script.id}/recipe-info`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.ok) {
        const info = await res.json();
        if (info.has_recipe && (info.source_har_id || info.source_har_name)) {
          let sourceHar = (this.activeProject.scripts || []).find(s => s.id === info.source_har_id);
          if (!sourceHar && info.source_har_name) {
            sourceHar = (this.activeProject.scripts || []).find(s => s.name === info.source_har_name);
          }

          if (sourceHar && window.openHarStudio) {
            script.has_manual_edits = !!info.has_manual_edits;
            window.openHarStudio(this.activeProject, sourceHar, info.recipe, script);
            return;
          }
        }
      }
    } catch (e) {
      console.warn('Fehler beim Laden von Rezept-Info:', e);
    }

    if (window.openHarStudio) {
      window.openHarStudio(this.activeProject, script);
    }
  },

  promptSaveAs(script, currentContent = null, initialEngine = null) {
    if (!this.activeProject || !script) return;
    this.saveAsModal.open({
      project: this.activeProject,
      script,
      currentContent,
      initialEngine
    });
  },

  promptSaveAsActiveScript(currentContent = null) {
    if (!this.activeProject) return;
    const activeScript = (this.activeProject.scripts || []).find(s => s.id === this.activeScriptId);
    if (activeScript) {
      this.promptSaveAs(activeScript, currentContent);
    } else if (this.activeProject.scripts && this.activeProject.scripts.length > 0) {
      this.promptSaveAs(this.activeProject.scripts[0], currentContent);
    }
  },

  async handleSaveAsCompleted(newScript) {
    await this.loadProjects();
    if (newScript) {
      const isHar = (newScript.name || '').toLowerCase().endsWith('.har');
      if (isHar && window.openHarStudio) {
        window.openHarStudio(this.activeProject, newScript);
      } else {
        this.selectScript(newScript.id);
      }
      if (window.luprunnerNotify) {
        window.luprunnerNotify(`Datei erfolgreich unter '${newScript.name}' gespeichert.`, 'success', 4000);
      }
    }
  },

  isFollowInTreeEnabled() {
    try {
      const raw = localStorage.getItem('luprunner_settings');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.followInTree !== undefined) return !!parsed.followInTree;
        if (parsed.follow_in_tree !== undefined) return !!parsed.follow_in_tree;
      }
    } catch (e) {}
    return true;
  },

  async toggleFollowInTree() {
    const nextVal = !this.isFollowInTreeEnabled();
    try {
      const raw = localStorage.getItem('luprunner_settings');
      const cur = raw ? JSON.parse(raw) : {};
      cur.followInTree = nextVal;
      cur.follow_in_tree = nextVal;
      localStorage.setItem('luprunner_settings', JSON.stringify(cur));
    } catch (e) {}

    try {
      const token = localStorage.getItem('luprunner_token');
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      };
      await fetch('/api/v1/user/settings', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ settings_json: { followInTree: nextVal, follow_in_tree: nextVal } })
      });
    } catch (e) {}

    if (nextVal && window.app?.activeScript) {
      this.revealScriptInTree(window.app.activeScript);
    } else {
      this.render();
    }

    if (window.luprunnerNotify) {
      window.luprunnerNotify(
        nextVal
          ? 'Follow in Tree aktiviert – Aktive Datei wird im Baum automatisch markiert.'
          : 'Follow in Tree deaktiviert.',
        'info',
        2500
      );
    }
  },

  revealScriptInTree(scriptOrId, companionFile = null) {
    if (!this.isFollowInTreeEnabled() || !this.activeProject || !scriptOrId) return;

    const scripts = this.activeProject.scripts || [];
    const folders = this.activeProject.folders || [];

    let rawId = typeof scriptOrId === 'object' ? (scriptOrId.parentScriptId || scriptOrId.id) : scriptOrId;
    let resolvedCompanion = companionFile || (typeof scriptOrId === 'object' && scriptOrId.isCompanion ? scriptOrId.name : null);

    if (typeof rawId === 'string' && rawId.includes('_companion_')) {
      const parts = rawId.split('_companion_');
      rawId = parts[0];
      if (!resolvedCompanion) resolvedCompanion = parts[1];
    }

    let script = scripts.find(s => s.id === rawId);
    if (!script && typeof scriptOrId === 'object' && scriptOrId.name) {
      script = scripts.find(s => s.name === scriptOrId.name);
    }
    if (!script) return;

    this.activeScriptId = script.id;
    this.activeCompanionFile = resolvedCompanion || null;

    if (resolvedCompanion) {
      script.collapsedCompanions = false;
    }

    // Übergeordnete Ordner automatisch aufklappen, falls eingeklappt
    const lowerName = (script.name || '').toLowerCase();
    const isFlow = lowerName.endsWith('.flow.json') || lowerName.endsWith('.flow');
    const isHar = lowerName.endsWith('.har');
    const recFolder = folders.find(f => (f.name || '').toLowerCase() === 'recordings');

    if (isFlow) {
      this.collapsedFolders.delete('flows');
    } else if (isHar || (recFolder && script.folder_id === recFolder.id)) {
      this.collapsedFolders.delete('recordings');
      if (recFolder) this.collapsedFolders.delete(recFolder.id);
    } else {
      this.collapsedFolders.delete('root');
    }

    // Ordner-Kette nach oben aufklappen
    let curFolderId = script.folder_id;
    const visited = new Set();
    while (curFolderId && !visited.has(curFolderId)) {
      visited.add(curFolderId);
      this.collapsedFolders.delete(curFolderId);
      const folderObj = folders.find(f => f.id === curFolderId);
      curFolderId = folderObj ? folderObj.parent_id : null;
    }

    this.render();

    requestAnimationFrame(() => {
      if (!this.container) return;
      const selector = resolvedCompanion
        ? `.companion-item[data-script-id="${script.id}"][data-filename="${resolvedCompanion}"]`
        : `.script-item[data-script-id="${script.id}"]`;
      const el = this.container.querySelector(selector) || this.container.querySelector('.script-item.is-active');
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
  },

  // 1. Im Baum selektieren (Einfachklick): wechselt bei aktivem Follow-in-Tree auch zu einem bereits offenen Tab
  selectScript(scriptId) {
    this.activeScriptId = scriptId;
    this.activeCompanionFile = null;
    this.selectedScriptIds.clear();
    this.selectionAnchorId = scriptId;
    this.render();

    if (this.isFollowInTreeEnabled() && window.app?.tabBar) {
      const openTabs = window.app.tabBar.tabs || [];
      const matchingTab = openTabs.find(t =>
        t.id === scriptId ||
        t.id === `har_studio_${scriptId}` ||
        t.id === `flow_studio_${scriptId}` ||
        t.targetScript?.id === scriptId ||
        t.script?.id === scriptId
      );
      if (matchingTab && window.app.tabBar.activeTabId !== matchingTab.id) {
        window.app.tabBar.setActiveTab(matchingTab.id);
      }
    }
  },

  // 2. Im Editorbereich öffnen (nur bei Doppelklick oder Menü "Öffnen")
  openScript(scriptId, forceCodeEditor = false) {
    this.activeScriptId = scriptId;
    this.activeCompanionFile = null;
    this.selectedScriptIds.clear();
    this.selectionAnchorId = scriptId;
    if (this.activeProject && this.activeProject.scripts) {
      const script = this.activeProject.scripts.find(s => s.id === scriptId);
      if (!script) return;

      const name = (script.name || '').toLowerCase();
      const fileType = (script.script_options_json?.file_type || '').toLowerCase();
      const isHar = name.endsWith('.har') || fileType === 'har';
      const isFlow = name.endsWith('.flow.json') || name.endsWith('.flow') || fileType === 'flow';
      const isRequests = name.endsWith('.requests.json') || fileType === 'request_collection';

      if (!forceCodeEditor) {
        if (isFlow && window.openFlowStudio) {
          window.openFlowStudio(this.activeProject, script);
          this.render();
          return;
        }

        if (isRequests && window.openRequestWorkbench) {
          window.openRequestWorkbench(this.activeProject, script);
          this.render();
          return;
        }

        if (isHar && window.openHarStudio) {
          window.openHarStudio(this.activeProject, script);
          this.render();
          return;
        }
      }

      if (this.onScriptSelect) {
        this.onScriptSelect(script, this.activeProject);
      }
    }
    this.render();
  },

  async selectCompanionFile(scriptId, filename) {
    this.activeScriptId = scriptId;
    this.activeCompanionFile = filename;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${scriptId}/companion/${filename}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        let formatted = data.content;
        try {
          formatted = JSON.stringify(JSON.parse(data.content), null, 2);
        } catch(e) {}
        if (this.onScriptSelect) {
          this.onScriptSelect({
            id: `${scriptId}_companion_${filename}`,
            name: filename,
            content: formatted,
            version: 1,
            isCompanion: true,
            parentScriptId: scriptId
          }, this.activeProject);
        }
      }
    } catch (e) {
      console.error('Fehler beim Laden der Begleitdatei:', e);
    }
    this.render();
  }
};
