/** Explorer-Mixin: Drag & Drop von Skripten sowie Reveal im Datei-Manager. */
export const explorerDndMixin = {
  bindDragAndDrop() {
    let draggedScriptIds = [];

    // Draggable Skripte
    this.container.querySelectorAll('.script-item').forEach(item => {
      item.addEventListener('dragstart', (e) => {
        const scriptId = item.getAttribute('data-script-id');
        draggedScriptIds = this.selectedScriptIds.has(scriptId)
          ? Array.from(this.selectedScriptIds)
          : [scriptId];
        e.dataTransfer.setData('text/plain', JSON.stringify(draggedScriptIds));
        item.classList.add('is-dragging');
      });

      item.addEventListener('dragend', () => {
        item.classList.remove('is-dragging');
        draggedScriptIds = [];
      });
    });

    // Drop-Zonen: Ordner (inkl. 'Skripte' Root-Ordner)
    this.container.querySelectorAll('.folder-header').forEach(header => {
      header.addEventListener('dragover', (e) => {
        e.preventDefault();
        header.classList.add('is-drop-target');
      });

      header.addEventListener('dragleave', () => {
        header.classList.remove('is-drop-target');
      });

      header.addEventListener('drop', async (e) => {
        e.preventDefault();
        header.classList.remove('is-drop-target');
        const ids = this.readDraggedScriptIds(e, draggedScriptIds);
        const targetFolderId = this.resolveDropFolderId(header.getAttribute('data-folder-id'));
        if (ids.length && targetFolderId !== undefined) {
          await this.moveScriptsToFolder(ids, targetFolderId);
        }
      });
    });

    // Drop-Zone: Root Baum-Hintergrund
    const treeContent = this.container.querySelector('#explorer-tree-content');
    if (treeContent) {
      treeContent.addEventListener('dragover', (e) => {
        if (!e.target.closest('.folder-header') && !e.target.closest('.script-item')) {
          e.preventDefault();
        }
      });

      treeContent.addEventListener('drop', async (e) => {
        if (!e.target.closest('.folder-header') && !e.target.closest('.script-item')) {
          e.preventDefault();
          const ids = this.readDraggedScriptIds(e, draggedScriptIds);
          if (ids.length) await this.moveScriptsToFolder(ids, null);
        }
      });
    }
  },

  readDraggedScriptIds(event, fallbackIds) {
    try {
      const payload = JSON.parse(event.dataTransfer.getData('text/plain') || '[]');
      if (Array.isArray(payload)) return payload;
      if (typeof payload === 'string') return [payload];
    } catch (_) {
      const id = event.dataTransfer.getData('text/plain');
      if (id) return [id];
    }
    return fallbackIds || [];
  },

  resolveDropFolderId(targetId) {
    if (targetId === 'root') return null;
    if (targetId === 'assets') {
      this.showExplorerNotice('Bitte eine konkrete Asset-Unterordner-Zeile als Ziel verwenden.', 'error');
      return undefined;
    }
    if (targetId === 'flows') {
      const flowsFolder = (this.activeProject?.folders || []).find(
        folder => (folder.name || '').toLowerCase() === 'flows' && !folder.parent_id
      );
      if (flowsFolder) return flowsFolder.id;
      this.showExplorerNotice('Für Flows gibt es keinen verschiebbaren Workspace-Ordner.', 'error');
      return undefined;
    }
    const folder = (this.activeProject?.folders || []).find(item => item.id === targetId);
    return folder ? folder.id : undefined;
  },

  async revealInExplorer({ scriptId = null, folderId = null, filename = null } = {}) {
    if (!this.activeProject) return;
    const token = localStorage.getItem('luprunner_token');
    try {
      const resp = await fetch(`/api/v1/projects/${this.activeProject.id}/reveal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          script_id: scriptId,
          folder_id: (folderId && folderId !== 'root') ? folderId : null,
          filename: filename
        })
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        console.warn('Reveal in Explorer fehlgeschlagen:', err);
      }
    } catch (e) {
      console.warn('Reveal in Explorer Fehler:', e);
    }
  }
};
