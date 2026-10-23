/** Mixin: Sidebar-Event-Bindings des Cluster-Monitors. */
export const clusterEventsSidebarMixin = {
  attachSidebarEvents() {
    if (!this.sidebarContainer) return;

    // Baum-Aufklapp/Zuklapp Chevron Klick
    this.sidebarContainer.querySelectorAll('.btn-toggle-tree-collapse[data-collapse-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const collapseId = btn.getAttribute('data-collapse-id');
        if (this.collapsedNodes.has(collapseId)) {
          this.collapsedNodes.delete(collapseId);
        } else {
          this.collapsedNodes.add(collapseId);
        }
        this.render();
      });
    });

    // Baum-Knoten Klick (Gesamt, Gruppen)
    this.sidebarContainer.querySelectorAll('[data-tree-node]').forEach(node => {
      node.addEventListener('click', (e) => {
        if (e.target.closest('.btn-toggle-tree-collapse')) return;
        const targetNode = node.getAttribute('data-tree-node') || 'ALL';
        this.selectedTreeNode = targetNode;
        this.activeFilterTag = 'ALL';
        if (targetNode === 'ALL') {
          this.selectAgent(null);
        } else {
          this.render();
        }
      });
    });

    // Direkter Klick auf einen Agenten-Knoten im Baum (analog zu Skript im Projektbaum)
    this.sidebarContainer.querySelectorAll('.tree-agent-item[data-agent-id]').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const agentId = item.getAttribute('data-agent-id');
        this.selectAgent(agentId);
      });
    });

    // Neue Gruppe anlegen Button
    const createGroupBtn = this.sidebarContainer.querySelector('#btn-tree-create-group');
    if (createGroupBtn) {
      createGroupBtn.addEventListener('click', () => {
        this.groupModalOpen = true;
        this.render();
      });
    }

    // Agent anbinden Button im Sidebar Footer
    const addAgentBtn = this.sidebarContainer.querySelector('#btn-tree-add-agent');
    if (addAgentBtn) {
      addAgentBtn.addEventListener('click', () => {
        this.guideModalOpen = true;
        this.render();
      });
    }

    // Vertikaler Sidebar Splitter Drag & Resize
    const sidebarSplitter = this.sidebarContainer.querySelector('#cluster-sidebar-splitter');
    if (sidebarSplitter) {
      let isDragging = false;
      let startX = 0;
      let startWidth = this.sidebarWidth;

      sidebarSplitter.onmousedown = (e) => {
        isDragging = true;
        startX = e.clientX;
        startWidth = this.sidebarWidth;
        document.body.style.cursor = 'ew-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          if (!isDragging) return;
          const delta = moveEvt.clientX - startX;
          const newWidth = Math.max(180, Math.min(650, startWidth + delta));
          this.sidebarWidth = newWidth;
          try {
            localStorage.setItem('luprunner_sidebar_width', String(newWidth));
          } catch (_) {}
          const wrap = this.sidebarContainer.querySelector('#cluster-sidebar-wrap');
          if (wrap) wrap.style.width = `${newWidth}px`;
          const expWrap = document.getElementById('explorer-panel-wrap');
          if (expWrap) expWrap.style.width = `${newWidth}px`;
          const bklWrap = document.getElementById('backlog-sidebar-wrap');
          if (bklWrap) bklWrap.style.width = `${newWidth}px`;
          window.dispatchEvent(new Event('resize'));
        };

        const onMouseUp = () => {
          isDragging = false;
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      };
    }

    // Horizontaler Splitter für Agenten-Eigenschaften im Baum
    const propSplitter = this.sidebarContainer.querySelector('#cluster-tree-prop-splitter');
    if (propSplitter) {
      let isDragging = false;
      let startY = 0;
      let startHeight = this.treePropertiesHeight;

      propSplitter.onmousedown = (e) => {
        isDragging = true;
        startY = e.clientY;
        startHeight = this.treePropertiesHeight;
        document.body.style.cursor = 'ns-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          if (!isDragging) return;
          const delta = startY - moveEvt.clientY;
          const newHeight = Math.max(100, Math.min(480, startHeight + delta));
          this.treePropertiesHeight = newHeight;
          try {
            localStorage.setItem('luprunner_cluster_tree_prop_height', String(newHeight));
          } catch (_) {}
          const propPanel = this.sidebarContainer.querySelector('#cluster-tree-agent-properties');
          if (propPanel) propPanel.style.height = `${newHeight}px`;
        };

        const onMouseUp = () => {
          isDragging = false;
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      };
    }

    // Button Auswahl aufheben im Eigenschafts-Panel
    const closePropBtn = this.sidebarContainer.querySelector('#btn-tree-prop-close');
    if (closePropBtn) {
      closePropBtn.addEventListener('click', () => {
        this.selectAgent(null);
      });
    }

    // 1. Eigenschaft Notiz (Debounced Auto-Save & Lokaler Draft gegen Polling-Verlust)
    const propNotes = this.sidebarContainer.querySelector('#tree-prop-agent-notes');
    if (propNotes) {
      const agentId = propNotes.getAttribute('data-agent-id');
      const saveNote = (immediate = false) => {
        const notes = propNotes.value;
        const agent = this.agents.find(a => String(a.id || a.agent_id) === String(agentId));
        if (agent) {
          agent.notes = notes;
        }
        delete this.draftNotes[agentId];
        if (this.noteDebounceTimers[agentId]) {
          clearTimeout(this.noteDebounceTimers[agentId]);
          delete this.noteDebounceTimers[agentId];
        }
        this.updateAgentDetails(agentId, { notes: notes.trim() }, immediate ? 'Agenten-Notiz gespeichert.' : null);
      };

      propNotes.addEventListener('input', (e) => {
        const val = e.target.value;
        if (!this.draftNotes) this.draftNotes = {};
        this.draftNotes[agentId] = val;
        const agent = this.agents.find(a => String(a.id || a.agent_id) === String(agentId));
        if (agent) {
          agent.notes = val;
        }
        if (!this.noteDebounceTimers) this.noteDebounceTimers = {};
        clearTimeout(this.noteDebounceTimers[agentId]);
        this.noteDebounceTimers[agentId] = setTimeout(() => {
          saveNote(false);
        }, 800);
      });

      propNotes.addEventListener('change', () => saveNote(true));
      propNotes.addEventListener('blur', () => saveNote(true));
      propNotes.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          saveNote(true);
          propNotes.blur();
        }
      });
    }

    // 2. Eigenschaft Backlog (Checkbox-Dropdown & Direktlinks)
    const toggleBacklogBtn = this.sidebarContainer.querySelector('#btn-toggle-backlog-dropdown');
    const backlogMenu = this.sidebarContainer.querySelector('#dropdown-backlog-tasks-menu');
    if (toggleBacklogBtn && backlogMenu) {
      toggleBacklogBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        backlogMenu.classList.toggle('hidden');
      });
      document.addEventListener('click', (e) => {
        if (!toggleBacklogBtn.contains(e.target) && !backlogMenu.contains(e.target)) {
          backlogMenu.classList.add('hidden');
        }
      });
    }

    // Checkboxen zum Verbinden/Trennen von Tasks
    this.sidebarContainer.querySelectorAll('.cb-toggle-agent-task').forEach(cb => {
      cb.addEventListener('change', () => {
        const agentId = cb.getAttribute('data-agent-id');
        const taskId = cb.getAttribute('data-task-id');
        const isChecked = cb.checked;
        const agent = this.agents.find(a => String(a.id || a.agent_id) === String(agentId));
        const currentConfig = agent?.config || agent?.config_json || {};
        const currentTaskIds = (currentConfig.backlog_task_ids || []).map(String);
        
        let updated;
        if (isChecked) {
          updated = Array.from(new Set([...currentTaskIds, String(taskId)]));
        } else {
          updated = currentTaskIds.filter(id => id !== String(taskId));
        }

        this.updateAgentDetails(
          agentId, 
          { backlog_task_ids: updated }, 
          isChecked ? `Task #${taskId} mit Agent verknüpft.` : `Verknüpfung zu Task #${taskId} entfernt.`
        );
      });
    });

    // Direktlinks zum Backlog (Öffnet den Backlog-Bereich und die Anforderung direkt)
    this.sidebarContainer.querySelectorAll('.btn-jump-to-backlog').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const taskId = btn.getAttribute('data-task-id');
        if (window.openTaskInBacklog) {
          window.openTaskInBacklog(null, taskId);
        } else {
          window.dispatchEvent(new CustomEvent('open-backlog-task', { detail: { taskId } }));
        }
      });
    });

    // 3. Baum: Drag & Drop zum Verschieben von Agenten in Gruppen (Anforderung 3)
    this.sidebarContainer.querySelectorAll('.tree-agent-item[draggable="true"]').forEach(item => {
      item.addEventListener('dragstart', (e) => {
        const agentId = item.getAttribute('data-agent-id');
        e.dataTransfer.setData('text/plain', agentId);
        e.dataTransfer.effectAllowed = 'move';
        item.classList.add('opacity-50');
      });
      item.addEventListener('dragend', () => {
        item.classList.remove('opacity-50');
      });
    });

    this.sidebarContainer.querySelectorAll('.tree-group-dropzone[data-drop-group]').forEach(dropzone => {
      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        dropzone.classList.add('ring-2', 'tone-accent-ring', 'tone-accent-bg-strong');
      });
      dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('ring-2', 'tone-accent-ring', 'tone-accent-bg-strong');
      });
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('ring-2', 'tone-accent-ring', 'tone-accent-bg-strong');
        const agentId = e.dataTransfer.getData('text/plain');
        const targetGroup = dropzone.getAttribute('data-drop-group');
        if (agentId && targetGroup) {
          this.moveAgentToGroupLocally(agentId, targetGroup);
        }
      });
    });

    // 4. Baum: Inline Schnellverschiebe-Select
    this.sidebarContainer.querySelectorAll('.tree-quick-move-select').forEach(select => {
      select.addEventListener('change', (e) => {
        e.stopPropagation();
        const agentId = select.getAttribute('data-agent-id');
        const targetGroup = select.value;
        if (agentId && targetGroup) {
          this.moveAgentToGroupLocally(agentId, targetGroup);
        }
      });
    });

    // 5. Gruppe wechseln (Sofortiges lokales Verschieben in Baum & Tabelle + Netzanbindung geerbt)
    const propGroup = this.sidebarContainer.querySelector('#tree-prop-agent-group');
    if (propGroup) {
      propGroup.addEventListener('change', () => {
        const agentId = propGroup.getAttribute('data-agent-id');
        const newGroup = propGroup.value;
        this.moveAgentToGroupLocally(agentId, newGroup);
      });
    }
  }
};
