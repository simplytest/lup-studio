/** Explorer-Mixin: Projekt- und Ordner-Operationen (CRUD, Upload, Datei-Import). */
import { apiFetch } from '../../services/api_client.js';

export const explorerProjectOpsMixin = {
  handleProjectCreated(newProject) {
    this.projects.unshift(newProject);
    this.activeProject = newProject;
    this.activeFolderId = null;
    this.activeScriptId = null;
    this.activeCompanionFile = null;
    this.selectedScriptIds.clear();
    this.selectionAnchorId = null;
    this.render();
    if (newProject.scripts && newProject.scripts.length > 0) {
      this.selectScript(newProject.scripts[0].id);
    }
  },

  async reloadProjects() {
    await this.loadProjects();
  },

  buildWorkspaceActionMenu() {
    const project = this.activeProject;
    const hasProject = Boolean(project) && !this.showingTrash;
    const defaultWorkspace = this.currentUser?.local_workspace_path || '~/.luprunner/workspaces';
    const selectedFolder = (project?.folders || []).find(folder => folder.id === this.activeFolderId);
    const isAssetFolder = ['recordings', 'recipes', 'testdata', 'testdata_local', 'runs', 'runs_local']
      .includes((selectedFolder?.name || '').toLowerCase());
    const targetFolderId = selectedFolder && !isAssetFolder ? selectedFolder.id : null;
    const recordingsFolderId = (project?.folders || [])
      .find(folder => (folder.name || '').toLowerCase() === 'recordings')?.id || null;
    const isFollowing = Boolean(this.isFollowInTreeEnabled?.());

    return [
      { section: 'Workspace' },
      {
        label: 'Neuer Workspace…',
        icon: 'folder-plus',
        action: () => this.projectModal.open(defaultWorkspace)
      },
      {
        label: 'Speichern',
        icon: 'save',
        shortcut: 'Cmd+S',
        disabled: !hasProject,
        action: () => this.onSaveRequest?.()
      },
      {
        label: 'Speichern unter… (Workspace klonen)',
        icon: 'copy',
        shortcut: 'Cmd+Shift+S',
        disabled: !hasProject,
        action: () => window.app?.handlePaletteCommand?.('clone-workspace')
      },
      {
        label: 'Follow in Tree',
        icon: isFollowing ? 'check' : 'locate-fixed',
        disabled: !hasProject,
        action: () => this.toggleFollowInTree?.()
      },
      {
        label: `Portabilität ${project?.config_json?.portable ? 'deaktivieren' : 'aktivieren'}`,
        icon: 'laptop',
        disabled: !hasProject,
        action: () => this.toggleActiveWorkspacePortable()
      },
      {
        label: 'Workspace umbenennen…',
        icon: 'edit-3',
        disabled: !hasProject,
        action: () => this.renameActiveProject()
      },
      {
        label: 'Release-Snapshot erstellen…',
        icon: 'folder-up',
        disabled: !hasProject,
        action: () => this.releaseActiveProject()
      },
      { separator: true },
      { section: 'Dateien' },
      {
        label: 'Externe Datei öffnen…',
        icon: 'folder-open',
        action: () => {
          if (window.luprunnerFiles?.openExternal) window.app?.openExternalFile?.();
          else this.openExternalFilePicker();
        }
      },
      {
        label: 'Neues Skript…',
        icon: 'file-plus',
        disabled: !hasProject || isAssetFolder,
        action: () => this.newItemModal.open('script', project.id, targetFolderId, project.engine_type)
      },
      {
        label: 'Neuer Flow…',
        icon: 'workflow',
        disabled: !hasProject,
        action: () => this.newItemModal.open('flow', project.id, null)
      },
      {
        label: 'Neue Request-Sammlung…',
        icon: 'send',
        disabled: !hasProject,
        action: () => this.newItemModal.open('requests', project.id, null)
      },
      {
        label: 'Neuer Ordner…',
        icon: 'folder-plus',
        disabled: !hasProject,
        action: () => this.newItemModal.open('folder', project.id, targetFolderId)
      },
      {
        label: 'Skript importieren…',
        icon: 'upload',
        disabled: !hasProject || isAssetFolder,
        action: () => this.triggerWorkspaceImport('script', targetFolderId)
      },
      {
        label: 'HAR importieren…',
        icon: 'file-up',
        disabled: !hasProject,
        action: () => this.triggerWorkspaceImport('har', recordingsFolderId)
      },
      {
        label: 'Browser-Aufzeichnung starten…',
        icon: 'video',
        disabled: !hasProject,
        action: () => this.startBrowserRecording(recordingsFolderId)
      },
      {
        label: 'Recording → Flow Wizard…',
        icon: 'wand-2',
        disabled: !hasProject,
        action: () => window.openRecordingWizard?.(project, null)
      },
      ...(this.showingTrash ? [
        { separator: true },
        { section: 'Papierkorb' },
        {
          label: 'Workspace-Papierkorb leeren…',
          icon: 'trash-2',
          danger: true,
          disabled: !this.workspaceTrashEntries?.length,
          action: () => this.emptyWorkspaceTrash()
        }
      ] : [
        { separator: true },
        {
          label: 'Workspace in den Papierkorb verschieben',
          icon: 'trash-2',
          danger: true,
          disabled: !hasProject,
          action: () => this.deleteActiveProject()
        }
      ])
    ];
  },

  triggerWorkspaceImport(type, folderId) {
    if (!this.activeProject) return;
    const inputId = type === 'har' ? '#input-import-har-file' : '#input-import-script-file';
    const input = this.container?.querySelector(inputId);
    if (!input) return;
    this.targetImportFolderId = folderId;
    input.accept = type === 'har'
      ? '.har'
      : (this.activeProject.engine_type === 'jmeter' ? '.jmx,.xml' : '.js');
    input.value = '';
    input.onchange = event => {
      const file = event.target.files?.[0];
      if (file) this.handleFileUpload(file, type, this.targetImportFolderId);
    };
    input.click();
  },

  openExternalFilePicker() {
    const input = this.container?.querySelector('#input-open-external-file');
    if (!input) return;
    input.value = '';
    input.onchange = async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const content = await file.text();
        window.app?.openExternalEditorFile?.({ name: file.name, content });
      } catch (error) {
        this.showExplorerNotice(error.message || 'Datei konnte nicht geöffnet werden.', 'error');
      }
    };
    input.click();
  },

  async importExternalEditorTab(tab) {
    if (!this.activeProject) {
      this.showExplorerNotice('Bitte zuerst einen Workspace auswählen.', 'error');
      return;
    }
    if (!tab?.isExternalFile) return;
    const file = new File([tab.content || ''], tab.name, { type: 'text/plain' });
    const type = tab.name.toLowerCase().endsWith('.har') ? 'har' : 'script';
    const virtualFolders = new Set(['root', 'flows', 'requests', 'assets']);
    const targetFolderId = virtualFolders.has(this.activeFolderId) ? null : this.activeFolderId;
    await this.handleFileUpload(file, type, targetFolderId);
  },

  async exportWorkspaceFile(script) {
    if (!this.activeProject || !script?.id) return;
    try {
      const isHar = (script.name || '').toLowerCase().endsWith('.har')
        || (script.script_options_json?.file_type || '').toLowerCase() === 'har';
      let content = isHar ? (script.raw_har_content || null) : script.content;

      if (isHar && !content) {
        const companion = (script.companion_files || []).find(file =>
          file.type === 'har' || (file.name || '').toLowerCase().endsWith('.har')
        );
        const stem = (script.name || 'recording.har').replace(/\.[^.]+$/, '');
        const filename = companion?.name || `${stem}.har`;
        const companionResponse = await apiFetch(
          `/api/v1/projects/${this.activeProject.id}/scripts/${script.id}/companion/${encodeURIComponent(filename)}`
        );
        const companionData = await companionResponse.json().catch(() => ({}));
        if (companionResponse.ok) content = companionData.content;
      }

      if (content === undefined || content === null || (!isHar && content === '')) {
        const response = await apiFetch(`/api/v1/projects/${this.activeProject.id}/scripts/${script.id}`);
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.detail || 'Dateiinhalt konnte nicht geladen werden.');
        content = isHar ? (result.raw_har_content || result.content || '') : (result.content || '');
      }

      const name = script.name || 'workspace-file.txt';
      const fileBridge = window.luprunnerFiles;
      if (fileBridge?.saveAs) {
        const result = await fileBridge.saveAs({ name, content });
        if (result?.canceled) return;
        if (result?.error || result?.ok === false) {
          throw new Error(result.error || 'Datei konnte nicht exportiert werden.');
        }
        if (result?.sourceId) fileBridge.releaseExternal?.(result.sourceId);
        this.showExplorerNotice(`'${name}' wurde exportiert.`);
        return;
      }

      const blob = new Blob([content], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.showExplorerNotice(`'${name}' wurde exportiert.`);
    } catch (error) {
      this.showExplorerNotice(error.message || 'Datei konnte nicht exportiert werden.', 'error');
    }
  },

  async toggleActiveWorkspacePortable() {
    if (!this.activeProject) return;
    const projectId = this.activeProject.id;
    try {
      const statusResponse = await apiFetch(`/api/v1/projects/${projectId}/workspace/portable`);
      const status = await statusResponse.json().catch(() => ({}));
      if (!statusResponse.ok) throw new Error(status.detail || 'Portabilitätsstatus konnte nicht geladen werden.');

      const response = await apiFetch(`/api/v1/projects/${projectId}/workspace/portable`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: !status.portable,
          source_location: status.remote_url || null
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || 'Portabilität konnte nicht geändert werden.');

      await this.loadProjects();
      this.showExplorerNotice(status.portable ? 'Portabilität deaktiviert.' : 'Portabilität aktiviert.');
    } catch (error) {
      this.showExplorerNotice(error.message || 'Portabilität konnte nicht geändert werden.', 'error');
    }
  },

  async openTrash() {
    this.showingTrash = true;
    this.trashLoading = true;
    this.trashError = '';
    this.render();
    await this.loadTrash();
  },

  closeTrash() {
    this.showingTrash = false;
    this.trashLoading = false;
    this.trashError = '';
    this.render();
  },

  async loadTrash() {
    const projectId = this.activeProject?.id || null;
    this.trashLoading = true;
    this.trashError = '';
    try {
      if (projectId) {
        const res = await apiFetch(`/api/v1/projects/${projectId}/workspace/trash`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.detail || 'Datei-Papierkorb konnte nicht geladen werden.');
        }
        const data = await res.json();
        if (this.activeProject?.id === projectId) this.trashEntries = data.entries || [];
      } else {
        this.trashEntries = [];
      }

      const workspaceResponse = await apiFetch('/api/v1/projects/workspace-trash');
      const workspaceData = await workspaceResponse.json().catch(() => []);
      if (!workspaceResponse.ok) {
        throw new Error(workspaceData.detail || 'Workspace-Papierkorb konnte nicht geladen werden.');
      }
      this.workspaceTrashEntries = Array.isArray(workspaceData) ? workspaceData : [];
    } catch (error) {
      if (!projectId) this.trashEntries = [];
      this.workspaceTrashEntries = [];
      this.trashError = error.message || 'Papierkorb konnte nicht geladen werden.';
    } finally {
      this.trashLoading = false;
      this.render();
    }
  },

  async restoreTrashEntry(entryId) {
    if (!this.activeProject || !entryId) return;
    const projectId = this.activeProject.id;
    try {
      const res = await apiFetch(`/api/v1/projects/${projectId}/workspace/trash/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entry_id: entryId })
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.detail || 'Wiederherstellen fehlgeschlagen.');

      this.showingTrash = true;
      await this.loadProjects();
      await this.loadTrash();
      this.showExplorerNotice(result.message || 'Datei wurde wiederhergestellt.');
    } catch (error) {
      this.showExplorerNotice(error.message || 'Wiederherstellen fehlgeschlagen.', 'error');
    }
  },

  async purgeTrashEntry(entryId) {
    if (!this.activeProject || !entryId) return;
    const entry = (this.trashEntries || []).find(item => item.id === entryId);
    const displayName = entry ? entry.name : 'Element';
    const confirmed = await this.requestExplorerConfirmation({
      title: 'Endgültig löschen?',
      message: `"${displayName}" wird unwiderruflich gelöscht. Dies kann nicht rückgängig gemacht werden.`,
      confirmLabel: 'Endgültig löschen'
    });
    if (!confirmed) return;

    const projectId = this.activeProject.id;
    try {
      const res = await apiFetch(`/api/v1/projects/${projectId}/workspace/trash/purge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entry_id: entryId })
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.detail || 'Endgültiges Löschen fehlgeschlagen.');

      this.showingTrash = true;
      await this.loadTrash();
      this.showExplorerNotice(result.message || 'Element wurde endgültig gelöscht.');
    } catch (error) {
      this.showExplorerNotice(error.message || 'Endgültiges Löschen fehlgeschlagen.', 'error');
    }
  },

  async restoreDeletedWorkspace(projectId) {
    try {
      const response = await apiFetch(`/api/v1/projects/${projectId}/restore`, { method: 'POST' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || 'Workspace konnte nicht wiederhergestellt werden.');
      this.showingTrash = true;
      await this.loadProjects();
      await this.loadTrash();
      this.showExplorerNotice(`Workspace "${result.name || 'Workspace'}" wurde wiederhergestellt.`);
    } catch (error) {
      this.showExplorerNotice(error.message || 'Workspace konnte nicht wiederhergestellt werden.', 'error');
    }
  },

  async purgeDeletedWorkspace(projectId) {
    const entry = (this.workspaceTrashEntries || []).find(item => item.id === projectId);
    const confirmed = await this.requestExplorerConfirmation({
      title: 'Workspace endgültig löschen?',
      message: `Workspace "${entry?.name || 'Workspace'}" und sein ZIP-Archiv werden unwiderruflich gelöscht.`,
      confirmLabel: 'Endgültig löschen'
    });
    if (!confirmed) return;
    try {
      const response = await apiFetch(`/api/v1/projects/workspace-trash/${projectId}`, { method: 'DELETE' });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.detail || 'Workspace konnte nicht endgültig gelöscht werden.');
      }
      await this.loadTrash();
      this.showExplorerNotice('Workspace wurde endgültig gelöscht.');
    } catch (error) {
      this.showExplorerNotice(error.message || 'Workspace konnte nicht endgültig gelöscht werden.', 'error');
    }
  },

  async emptyWorkspaceTrash() {
    const count = this.workspaceTrashEntries?.length || 0;
    if (!count) return;
    const confirmed = await this.requestExplorerConfirmation({
      title: 'Workspace-Papierkorb leeren?',
      message: `${count} Workspace(s) und die zugehörigen ZIP-Archive werden unwiderruflich gelöscht.`,
      confirmLabel: 'Papierkorb leeren'
    });
    if (!confirmed) return;
    try {
      const response = await apiFetch('/api/v1/projects/workspace-trash', { method: 'DELETE' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || 'Workspace-Papierkorb konnte nicht geleert werden.');
      await this.loadProjects();
      await this.loadTrash();
      this.showExplorerNotice(`${result.deleted_count || count} Workspace(s) endgültig gelöscht.`);
    } catch (error) {
      this.showExplorerNotice(error.message || 'Workspace-Papierkorb konnte nicht geleert werden.', 'error');
    }
  },

  async handleScriptCreated(createdScript) {
    await this.loadProjects();
    if (createdScript && createdScript.id) {
      this.selectScript(createdScript.id);
    }
  },

  async handleFileUpload(file, type = 'script', explicitFolderId = undefined) {
    const token = localStorage.getItem('luprunner_token');
    if (!token || !this.activeProject) return;

    let targetFolderId = explicitFolderId === undefined
      ? this.activeFolderId
      : explicitFolderId;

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
    const chosenName = await this.requestExplorerInput({
      title: promptTitle,
      defaultValue: defaultName,
      submitLabel: 'Importieren'
    });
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
      const proceed = await this.requestExplorerConfirmation({
        title: 'Datei existiert bereits',
        message: `Eine Datei mit dem Namen "${finalScriptName}" existiert bereits ${targetDesc}. Möchtest du trotzdem fortfahren?`,
        confirmLabel: 'Trotzdem importieren'
      });
      if (!proceed) {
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
            this.showExplorerNotice(`HAR-Import fehlgeschlagen: ${err.detail || 'Ungültige Datei'}`, 'error');
          }
        } catch (err) {
          console.error('HAR Import Fehler:', err);
          this.showExplorerNotice('Verbindungsfehler beim HAR-Import.', 'error');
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
            this.showExplorerNotice(`Import fehlgeschlagen: ${err.detail || 'Fehler beim Speichern'}`, 'error');
          }
        } catch (err) {
          console.error('Import Fehler:', err);
          this.showExplorerNotice('Verbindungsfehler beim Skript-Import.', 'error');
        }
      }
    };
    reader.readAsText(file);
  },

  startBrowserRecording(folderId = null) {
    if (!this.activeProject) {
      this.showExplorerNotice('Bitte zuerst ein Projekt auswählen.', 'error');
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
    const version = await this.requestExplorerInput({
      title: `Release-Version für '${this.activeProject.name}' eingeben (z. B. v1.0.0):`,
      defaultValue: 'v1.0.0',
      submitLabel: 'Weiter'
    });
    if (!version || version.trim() === '') return;
    const notes = await this.requestExplorerInput({
      title: `Optional: Release-Notizen für ${version.trim()}:`,
      defaultValue: 'Produktionsfreigabe Lasttest',
      submitLabel: 'Freigeben'
    });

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
      const commit = release.git_commit_hash ? release.git_commit_hash.substring(0, 7) : 'n/a';
      this.showExplorerNotice(`Release '${release.version}' in PostgreSQL freigegeben (Commit ${commit}, ${release.scripts_count} Skripte).`);
    } catch (err) {
      console.error('Fehler beim Erstellen des Releases:', err);
      this.showExplorerNotice(`Fehler bei der Freigabe: ${err.message}`, 'error');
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
    const newName = await this.requestExplorerInput({
      title: 'Neuer Ordnername:',
      defaultValue: folder.name,
      submitLabel: 'Umbenennen'
    });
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
        this.showExplorerNotice(`Ordner umbenennen fehlgeschlagen: ${err.detail || 'Fehler'}`, 'error');
      }
    } catch (e) {
      console.error('Fehler beim Umbenennen des Ordners:', e);
      this.showExplorerNotice('Verbindungsfehler beim Umbenennen des Ordners.', 'error');
    }
  },

  async deleteFolder(folder) {
    const confirmed = await this.requestExplorerConfirmation({
      title: 'Ordner löschen?',
      message: `Ordner "${folder.name}" und alle enthaltenen Skripte/Dateien wirklich löschen?`,
      confirmLabel: 'Ordner löschen'
    });
    if (!confirmed) return;

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/folders/${folder.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const folderIds = new Set([folder.id]);
        let addedFolder = true;
        while (addedFolder) {
          addedFolder = false;
          (this.activeProject.folders || []).forEach(item => {
            if (item.parent_id && folderIds.has(item.parent_id) && !folderIds.has(item.id)) {
              folderIds.add(item.id);
              addedFolder = true;
            }
          });
        }
        (this.activeProject.scripts || [])
          .filter(script => folderIds.has(script.folder_id))
          .forEach(script => window.dispatchEvent(new CustomEvent('luprunner:script_deleted', {
            detail: { scriptId: script.id }
          })));
        if (this.activeFolderId === folder.id) {
          this.activeFolderId = null;
        }
        await this.loadProjects();
        this.showExplorerNotice(`Ordner "${folder.name}" wurde gelöscht.`);
      } else {
        this.showExplorerNotice(await this.getOperationError(res, 'Ordner löschen fehlgeschlagen'), 'error');
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Ordners:', e);
      this.showExplorerNotice('Verbindungsfehler beim Löschen des Ordners.', 'error');
    }
  },

  async renameScript(script) {
    const isHar = (script.name || '').toLowerCase().endsWith('.har');
    const currentDisplay = script.script_options_json?.display_name || script.name;
    const newName = await this.requestExplorerInput({
      title: 'Neuer Name:',
      defaultValue: currentDisplay,
      submitLabel: 'Umbenennen'
    });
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
          this.showExplorerNotice(`Ein Skript mit dem Namen "${cleanName}" existiert bereits in diesem Ordner.`, 'error');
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
        this.showExplorerNotice(`Umbenennen fehlgeschlagen: ${err.detail || 'Fehler'}`, 'error');
      }
    } catch (e) {
      console.error('Fehler beim Umbenennen des Skripts:', e);
      this.showExplorerNotice('Verbindungsfehler beim Umbenennen des Skripts.', 'error');
    }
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
        this.showExplorerNotice(`Duplizieren fehlgeschlagen: ${err.detail || 'Fehler'}`, 'error');
      }
    } catch (e) {
      console.error('Fehler beim Duplizieren des Skripts:', e);
      this.showExplorerNotice('Verbindungsfehler beim Duplizieren des Skripts.', 'error');
    }
  },

  async deleteScript(script) {
    const confirmed = await this.requestExplorerConfirmation({
      title: 'Datei löschen?',
      message: `Skript "${script.name}" und alle zugehörigen Begleitdateien wirklich löschen?`,
      confirmLabel: 'Datei löschen'
    });
    if (!confirmed) return;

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
        this.showExplorerNotice(`"${script.name}" wurde gelöscht.`);
      } else {
        this.showExplorerNotice(await this.getOperationError(res, 'Datei löschen fehlgeschlagen'), 'error');
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Skripts:', e);
      this.showExplorerNotice('Verbindungsfehler beim Löschen der Datei.', 'error');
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
        this.showExplorerNotice('Projekt mit der Festplatte synchronisiert.');
      } else {
        const err = await res.json().catch(() => ({}));
        this.showExplorerNotice(`Synchronisation fehlgeschlagen: ${err.detail || 'Fehler'}`, 'error');
      }
    } catch (e) {
      console.error('Fehler bei Synchronisation:', e);
      this.showExplorerNotice('Verbindungsfehler bei der Synchronisation.', 'error');
    }
  },

  async bulkDeleteSelected() {
    if (!this.activeProject || this.selectedScriptIds.size === 0) return;
    const count = this.selectedScriptIds.size;
    const confirmed = await this.requestExplorerConfirmation({
      title: 'Ausgewählte Dateien löschen?',
      message: `${count} ausgewählte Datei(en) und alle zugehörigen Begleitdateien (.har usw.) wirklich löschen?`,
      confirmLabel: `${count} Datei(en) löschen`
    });
    if (!confirmed) return;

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
        const result = await res.json().catch(() => ({}));
        this.selectedScriptIds.clear();
        toDeleteIds.forEach(id => {
          window.dispatchEvent(new CustomEvent('luprunner:script_deleted', { detail: { scriptId: id } }));
        });
        await this.loadProjects();
        this.showExplorerNotice(`${result.deleted_count ?? count} Datei(en) wurden gelöscht.`);
      } else {
        this.showExplorerNotice(await this.getOperationError(res, 'Dateien löschen fehlgeschlagen'), 'error');
      }
    } catch (e) {
      console.error('Fehler beim Löschen mehrerer Skripte:', e);
      this.showExplorerNotice('Verbindungsfehler beim Löschen der Dateien.', 'error');
    }
  },

  async deleteActiveProject() {
    if (!this.activeProject) return;
    const projectName = this.activeProject.name;
    const confirmed = await this.requestExplorerConfirmation({
      title: 'Workspace in den Papierkorb verschieben?',
      message: `Workspace "${projectName}" wird als ZIP archiviert und kann aus dem Papierkorb wiederhergestellt werden.`,
      confirmLabel: 'In Papierkorb verschieben'
    });
    if (!confirmed) return;

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.showingTrash = true;
        this.activeFolderId = null;
        await this.loadProjects();
        await this.loadTrash();
        this.showExplorerNotice(`Workspace "${projectName}" wurde in den Papierkorb verschoben.`);
      } else {
        this.showExplorerNotice(await this.getOperationError(res, 'Projekt löschen fehlgeschlagen'), 'error');
      }
    } catch (e) {
      console.error('Fehler beim Löschen des Projekts:', e);
      this.showExplorerNotice('Verbindungsfehler beim Löschen des Projekts.', 'error');
    }
  },

  openHarCatalog() {
    if (!this.activeProject) return;
    this.harCatalogModal.open(this.activeProject.id);
  }
};
