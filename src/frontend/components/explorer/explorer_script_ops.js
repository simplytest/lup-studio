/** Explorer-Mixin: Skript-Operationen (Verschieben, Auswahl, Save As, HAR Studio). */
export const explorerScriptOpsMixin = {
  async promptMoveScript(script) {
    if (!this.activeProject) return;
    const folders = this.activeProject.folders || [];

    let msg = `Skript '${script.name}' verschieben:\n\n0: Skripte (Hauptverzeichnis)\n`;
    folders.forEach((f, idx) => {
      msg += `${idx + 1}: ${f.name}\n`;
    });
    msg += `\nBitte Nummer eingeben:`;

    const choice = prompt(msg);
    if (choice === null) return;
    const num = parseInt(choice.trim(), 10);
    if (isNaN(num)) return;

    let targetFolderId = null;
    if (num === 0) {
      targetFolderId = null;
    } else if (num > 0 && num <= folders.length) {
      targetFolderId = folders[num - 1].id;
    } else {
      alert('Ungültige Auswahl.');
      return;
    }

    if (script.folder_id === targetFolderId) {
      return;
    }

    await this.moveScriptToFolder(script.id, targetFolderId);
  },

  async moveScriptToFolder(scriptId, targetFolderId) {
    const token = localStorage.getItem('luprunner_token');
    if (!token || !this.activeProject) return;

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
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Verschieben fehlgeschlagen: ${err.detail || 'Fehler beim Verschieben'}`);
      }
    } catch (e) {
      console.error('Fehler beim Verschieben des Skripts:', e);
      alert('Verbindungsfehler beim Verschieben.');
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

  selectScript(scriptId) {
    this.activeScriptId = scriptId;
    this.activeCompanionFile = null;
    if (this.activeProject && this.activeProject.scripts) {
      const script = this.activeProject.scripts.find(s => s.id === scriptId);
      if (script && this.onScriptSelect) {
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
