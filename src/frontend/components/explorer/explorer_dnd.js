/** Explorer-Mixin: Drag & Drop von Skripten sowie Reveal im Datei-Manager. */
export const explorerDndMixin = {
  bindDragAndDrop() {
    let draggedScriptId = null;

    // Draggable Skripte
    this.container.querySelectorAll('.script-item').forEach(item => {
      item.addEventListener('dragstart', (e) => {
        draggedScriptId = item.getAttribute('data-script-id');
        e.dataTransfer.setData('text/plain', draggedScriptId);
        item.classList.add('opacity-50');
      });

      item.addEventListener('dragend', () => {
        item.classList.remove('opacity-50');
      });
    });

    // Drop-Zonen: Ordner (inkl. 'Skripte' Root-Ordner)
    this.container.querySelectorAll('.folder-header').forEach(header => {
      header.addEventListener('dragover', (e) => {
        e.preventDefault();
        header.classList.add('bg-[var(--bg-hover)]', 'border-[var(--border-color)]');
      });

      header.addEventListener('dragleave', () => {
        header.classList.remove('bg-[var(--bg-hover)]', 'border-[var(--border-color)]');
      });

      header.addEventListener('drop', async (e) => {
        e.preventDefault();
        header.classList.remove('bg-[var(--bg-hover)]', 'border-[var(--border-color)]');
        const sId = e.dataTransfer.getData('text/plain') || draggedScriptId;
        const targetFolderId = header.getAttribute('data-folder-id');
        const finalTarget = (targetFolderId === 'root') ? null : targetFolderId;
        if (sId) {
          await this.moveScriptToFolder(sId, finalTarget);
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
          const sId = e.dataTransfer.getData('text/plain') || draggedScriptId;
          if (sId) {
            await this.moveScriptToFolder(sId, null);
          }
        }
      });
    }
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
