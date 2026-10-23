import { MetadataModal } from './metadata_modal.js';

/** Explorer-Mixin: Projekt- und Ordner-Operationen (CRUD, Upload, Datei-Import). */
export const explorerProjectOpsMixin = {
  handleProjectCreated(newProject) {
    this.projects.unshift(newProject);
    this.activeProject = newProject;
    this.activeFolderId = null;
    this.render();
    if (newProject.scripts && newProject.scripts.length > 0) {
      this.selectScript(newProject.scripts[0].id);
    }
  },

  async reloadProjects() {
    await this.loadProjects();
  },

  async handleScriptCreated(createdScript) {
    await this.loadProjects();
    if (createdScript && createdScript.id) {
      this.selectScript(createdScript.id);
    }
  },

  async handleFileUpload(file, type = 'script', explicitFolderId = null) {
    const token = localStorage.getItem('luprunner_token');
    if (!token || !this.activeProject) return;

    let targetFolderId = explicitFolderId !== undefined && explicitFolderId !== null 
      ? explicitFolderId 
      : this.activeFolderId;

    if (type === 'har' && !targetFolderId && this.activeProject?.folders) {
      const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
      if (recFolder) targetFolderId = recFolder.id;
    }

    const isK6 = this.activeProject.engine_type === 'k6';

    // 1. Vorgeschlagener Default-Name ermitteln
    let defaultName = file.name;
    if (type === 'har' && !defaultName.toLowerCase().endsWith('.har')) {
      defaultName = `${defaultName}.har`;
    }

    // 2. Benutzer IMMER nach neuem Namen fragen (Default vorausgewählt)
    const promptTitle = type === 'har' 
      ? `Name für die importierte HAR-Datei (.har) eingeben:` 
      : `Name für das importierte Skript eingeben:`;
    const chosenName = prompt(promptTitle, defaultName);
    if (!chosenName || chosenName.trim() === '') {
      return;
    }
    let finalScriptName = chosenName.trim();
    if (type === 'har' && !finalScriptName.toLowerCase().endsWith('.har')) {
      finalScriptName = `${finalScriptName}.har`;
    }

    // 3. Duplikatsprüfung im Zielordner
    const existingInTarget = (this.activeProject.scripts || []).filter(s => (s.folder_id || null) === (targetFolderId || null));
    const duplicate = existingInTarget.some(s => s.name.toLowerCase() === finalScriptName.toLowerCase());
    if (duplicate) {
      const targetDesc = targetFolderId 
        ? `im Ordner '${(this.activeProject.folders || []).find(f => f.id === targetFolderId)?.name || 'Ordner'}'` 
        : "in 'Skripte'";
      if (!confirm(`Achtung: Eine Datei mit dem Namen "${finalScriptName}" existiert bereits ${targetDesc}.\n\nMöchtest du trotzdem fortfahren?`)) {
        return;
      }
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const rawContent = reader.result;

      if (type === 'har') {
        try {
          const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              name: finalScriptName,
              content: rawContent,
              raw_har_content: rawContent,
              folder_id: targetFolderId,
              script_options_json: {}
            })
          });

          if (res.ok) {
            const created = await res.json();
            await this.handleScriptCreated(created);
            if (window.openHarStudio) {
              window.openHarStudio(this.activeProject, created);
            }
          } else {
            const err = await res.json().catch(() => ({}));
            alert(`HAR-Import fehlgeschlagen: ${err.detail || 'Ungültige Datei'}`);
          }
        } catch (err) {
          console.error('HAR Import Fehler:', err);
          alert('Verbindungsfehler beim HAR-Import.');
        }
      } else {
        try {
          const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              name: finalScriptName,
              content: rawContent,
              folder_id: targetFolderId
            })
          });
          if (res.ok) {
            const created = await res.json();
            await this.handleScriptCreated(created);
          } else {
            const err = await res.json().catch(() => ({}));
            alert(`Import fehlgeschlagen: ${err.detail || 'Fehler beim Speichern'}`);
          }
        } catch (err) {
          console.error('Import Fehler:', err);
          alert('Verbindungsfehler beim Skript-Import.');
        }
      }
    };
    reader.readAsText(file);
  },

  startBrowserRecording(folderId = null) {
    if (!this.activeProject) {
      alert('Bitte zuerst ein Projekt auswählen.');
      return;
    }
    let targetFolder = folderId !== null ? folderId : this.activeFolderId;
    if (!targetFolder && this.activeProject?.folders) {
      const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
      if (recFolder) targetFolder = recFolder.id;
    }
    if (this.onOpenRecorder) {
      this.onOpenRecorder(this.activeProject, targetFolder);
    } else if (window.openRecorder) {
      window.openRecorder(this.activeProject, targetFolder);
    } else {
      this.recordModal.open(this.activeProject.id, targetFolder);
    }
  },

  renameActiveProject() {
    if (!this.activeProject) return;
    this.projectModal.open({ mode: 'edit', project: this.activeProject });
  },

  async releaseActiveProject() {
    if (!this.activeProject) return;
    const version = prompt(`Release-Version für '${this.activeProject.name}' eingeben (z. B. v1.0.0):`, 'v1.0.0');
    if (!version || version.trim() === '') return;
    const notes = prompt(`Optional: Release-Notizen für ${version.trim()}:`, 'Produktionsfreigabe Lasttest');

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/releases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          version: version.trim(),
          release_notes: notes ? notes.trim() : null
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }

      const release = await res.json();
      window.dispatchEvent(new CustomEvent('luprunner:release_created', {
        detail: { release, projectId: this.activeProject.id }
      }));
      alert(`✅ Release '${release.version}' erfolgreich in PostgreSQL freigegeben!\nCommit: ${release.git_commit_hash ? release.git_commit_hash.substring(0, 7) : 'n/a'}\nEnthaltene fertige Skripte: ${release.scripts_count}`);
    } catch (err) {
      console.error('Fehler beim Erstellen des Releases:', err);
      alert(`❌ Fehler bei der Freigabe: ${err.message}`);
    }
  },

  handleProjectUpdated(updatedProject) {
    const idx = this.projects.findIndex(p => p.id === updatedProject.id);
    if (idx !== -1) {
      this.projects[idx] = updatedProject;
    }
    this.activeProject = updatedProject;
    this.render();
  },

  async renameFolder(folder) {
    const newName = prompt('Neuer Ordnername:', folder.name);
    if (!newName || newName.trim() === '' || newName === folder.name) return;

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/folders/${folder.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ name: newName.trim() })
      });
      if (res.ok) {
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Ordner umbenennen fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Umbenennen des Ordners:', e);
    }
  },

  async deleteFolder(folder) {
    if (!confirm(`Ordner '${folder.name}' und alle enthaltenen Skripte/Dateien wirklich löschen?`)) return;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/folders/${folder.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        if (this.activeFolderId === folder.id) {
          this.activeFolderId = null;
        }
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Ordner löschen fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Ordners:', e);
    }
  },

  async renameScript(script) {
    const isHar = (script.name || '').toLowerCase().endsWith('.har');
    const currentDisplay = script.script_options_json?.display_name || script.name;
    const newName = prompt('Neuer Name:', currentDisplay);
    if (!newName || newName.trim() === '' || newName === currentDisplay) return;

    const token = localStorage.getItem('luprunner_token');
    try {
      let bodyData = {};
      if (isHar) {
        // Bei HAR-Aufnahmen bleibt die GUID der physische Dateiname, nur display_name wird aktualisiert
        const cleanDisplay = newName.trim();
        const updatedOpts = { ...(script.script_options_json || {}), display_name: cleanDisplay };
        bodyData = { script_options_json: updatedOpts };
      } else {
        const cleanName = newName.trim();
        const existingInFolder = (this.activeProject.scripts || []).filter(s => (s.folder_id || null) === (script.folder_id || null) && s.id !== script.id);
        if (existingInFolder.some(s => s.name.toLowerCase() === cleanName.toLowerCase())) {
          alert(`Ein Skript mit dem Namen "${cleanName}" existiert bereits in diesem Ordner.`);
          return;
        }
        bodyData = { name: cleanName };
      }

      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${script.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(bodyData)
      });
      if (res.ok) {
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Umbenennen fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Umbenennen des Skripts:', e);
    }
  },

  openMetadataModal(script) {
    if (!this.activeProject || !script) return;
    const modal = new MetadataModal(this.activeProject, script, async () => {
      await this.loadProjects();
    });
    modal.open();
  },

  async duplicateScript(script) {
    const token = localStorage.getItem('luprunner_token');
    const copyName = script.name.includes('.') 
      ? script.name.replace(/(\.[^.]+)$/, '_copy$1') 
      : script.name + '_copy';

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: copyName,
          folder_id: script.folder_id,
          content: script.content
        })
      });
      if (res.ok) {
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Duplizieren fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Duplizieren des Skripts:', e);
    }
  },

  async deleteScript(script) {
    if (!confirm(`Skript '${script.name}' wirklich löschen?`)) return;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${script.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.selectedScriptIds.delete(script.id);
        window.dispatchEvent(new CustomEvent('luprunner:script_deleted', { detail: { scriptId: script.id } }));
        await this.loadProjects();
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Skripts:', e);
    }
  },

  async syncActiveProject() {
    if (!this.activeProject) return;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/sync`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Synchronisation fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler bei Synchronisation:', e);
    }
  },

  async bulkDeleteSelected() {
    if (!this.activeProject || this.selectedScriptIds.size === 0) return;
    const count = this.selectedScriptIds.size;
    if (!confirm(`${count} ausgewählte Skripte und alle zugehörigen Begleitdateien (.har etc.) wirklich löschen?`)) return;

    const token = localStorage.getItem('luprunner_token');
    const toDeleteIds = Array.from(this.selectedScriptIds);
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          script_ids: toDeleteIds
        })
      });
      if (res.ok) {
        this.selectedScriptIds.clear();
        toDeleteIds.forEach(id => {
          window.dispatchEvent(new CustomEvent('luprunner:script_deleted', { detail: { scriptId: id } }));
        });
        await this.loadProjects();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Löschen fehlgeschlagen: ${err.detail || 'Fehler'}`);
      }
    } catch (e) {
      console.error('Fehler beim Löschen mehrerer Skripte:', e);
    }
  },

  async deleteActiveProject() {
    if (!this.activeProject) return;
    if (!confirm(`Projekt "${this.activeProject.name}" wirklich unwiderruflich löschen?`)) return;

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.activeProject = null;
        this.activeFolderId = null;
        await this.loadProjects();
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Projekts:', e);
    }
  },

  openHarCatalog() {
    if (!this.activeProject) return;
    this.harCatalogModal.open(this.activeProject.id);
  }
};
