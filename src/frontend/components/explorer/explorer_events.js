/** Explorer-Mixin: Event-Binding (Toolbar, Baum, Eigenschaften-Panel). */
export const explorerEventsMixin = {
  bindEvents() {
    // 0. Rechten Dock-Tab mit dem Editor synchron halten (Editor ist die Quelle)
    if (!this._dockTabListenerBound) {
      window.addEventListener('luprunner:right-dock-tab-changed', (e) => {
        this.applyRightDockTab(e.detail?.tab === 'properties' ? 'properties' : 'snippets');
      });
      this._dockTabListenerBound = true;
    }

    // 1. Sidebar Resizer Splitter Drag Handling
    const splitter = this.container.querySelector('#sidebar-splitter');
    if (splitter) {
      let isDragging = false;
      let startX = 0;
      let startWidth = this.width;

      const onMouseMove = (e) => {
        if (!isDragging) return;
        const delta = e.clientX - startX;
        const newW = Math.max(180, Math.min(window.innerWidth - 250, startWidth + delta));
        this.width = newW;
        const wrap = this.container.querySelector('#explorer-panel-wrap');
        if (wrap) wrap.style.width = `${newW}px`;
      };

      const onMouseUp = () => {
        if (isDragging) {
          isDragging = false;
          splitter.classList.remove('dragging');
          document.body.classList.remove('cursor-ew-resize', 'select-none');
          localStorage.setItem('luprunner_sidebar_width', this.width);
          window.dispatchEvent(new Event('resize'));
        }
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };

      splitter.onmousedown = (e) => {
        e.preventDefault();
        isDragging = true;
        startX = e.clientX;
        startWidth = this.width;
        splitter.classList.add('dragging');
        document.body.classList.add('cursor-ew-resize', 'select-none');
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      };
    }

    const defaultWs = this.currentUser?.local_workspace_path || '~/.luprunner/workspaces';
    const createBtn = this.container.querySelector('#btn-create-project');
    if (createBtn) createBtn.onclick = () => this.projectModal.open(defaultWs);

    const emptyCreateBtn = this.container.querySelector('#btn-empty-create-proj');
    if (emptyCreateBtn) emptyCreateBtn.onclick = () => this.projectModal.open(defaultWs);

    const select = this.container.querySelector('#select-active-project');
    if (select) {
      select.onchange = async (e) => {
        const projId = e.target.value;
        const keepTrash = this.showingTrash;
        this.activeProject = this.projects.find(p => p.id === projId);
        this.activeFolderId = null;
        this.selectedScriptIds.clear();
        this.selectionAnchorId = null;
        await this.loadTestrunStatuses();
        if (keepTrash) {
          this.trashEntries = [];
          await this.loadTrash();
          return;
        }
        this.showingTrash = false;
        this.trashEntries = [];
        this.render();
      };
    }

    // Papierkorb-Container ein-/ausklappen (Flows/Requests/Skripte/Assets)
    this.container.querySelectorAll('.btn-trash-toggle').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const key = btn.getAttribute('data-trash-section');
        if (this.collapsedFolders.has(key)) this.collapsedFolders.delete(key);
        else this.collapsedFolders.add(key);
        this.render();
      };
    });

    // Papierkorb-Einträge: Wiederherstellen & endgültig löschen
    this.container.querySelectorAll('.btn-restore-trash').forEach((button) => {
      button.onclick = (e) => {
        e.stopPropagation();
        this.restoreTrashEntry(button.getAttribute('data-trash-entry-id'));
      };
    });
    this.container.querySelectorAll('.btn-purge-trash').forEach((button) => {
      button.onclick = (e) => {
        e.stopPropagation();
        this.purgeTrashEntry(button.getAttribute('data-trash-entry-id'));
      };
    });

    // 1. Plus Dropdown Menü & Weitere Aktionen Dropdown Menü
    const addTrigger = this.container.querySelector('#btn-add-object-trigger');
    const addDropdown = this.container.querySelector('#dropdown-add-object');
    const moreTrigger = this.container.querySelector('#btn-project-more-trigger');
    const moreDropdown = this.container.querySelector('#dropdown-project-more');

    if (addTrigger && addDropdown) {
      addTrigger.onclick = (e) => {
        e.stopPropagation();
        if (moreDropdown) moreDropdown.classList.add('hidden');
        addDropdown.classList.toggle('hidden');
      };
    }

    if (moreTrigger && moreDropdown) {
      moreTrigger.onclick = (e) => {
        e.stopPropagation();
        if (addDropdown) addDropdown.classList.add('hidden');
        moreDropdown.classList.toggle('hidden');
      };
      moreDropdown.querySelectorAll('.dropdown-item, button').forEach(item => {
        item.addEventListener('click', () => {
          moreDropdown.classList.add('hidden');
        });
      });
    }

    document.addEventListener('click', (e) => {
      if (addTrigger && addDropdown && !addTrigger.contains(e.target) && !addDropdown.contains(e.target)) {
        addDropdown.classList.add('hidden');
      }
      if (moreTrigger && moreDropdown && !moreTrigger.contains(e.target) && !moreDropdown.contains(e.target)) {
        moreDropdown.classList.add('hidden');
      }
    });

    // Alle Begleitdateien umschalten Button in Toolbar
    const toggleAllCompanionsBtn = this.container.querySelector('#btn-toggle-all-companions');
    if (toggleAllCompanionsBtn) {
      toggleAllCompanionsBtn.onclick = () => this.toggleAllCompanions();
    }

    // Dropdown Aktionen (berücksichtigen automatisch this.activeFolderId)
    const optAddScript = this.container.querySelector('#opt-add-script');
    if (optAddScript && this.activeProject) {
      optAddScript.onclick = () => {
        addDropdown.classList.add('hidden');
        this.newItemModal.open('script', this.activeProject.id, this.activeFolderId, this.activeProject.engine_type);
      };
    }

    const optAddFolder = this.container.querySelector('#opt-add-folder');
    if (optAddFolder && this.activeProject) {
      optAddFolder.onclick = () => {
        addDropdown.classList.add('hidden');
        this.newItemModal.open('folder', this.activeProject.id, this.activeFolderId);
      };
    }

    const optImportScript = this.container.querySelector('#opt-import-script');
    const inputImportScript = this.container.querySelector('#input-import-script-file');
    if (optImportScript && inputImportScript && this.activeProject) {
      optImportScript.onclick = () => {
        addDropdown.classList.add('hidden');
        this.targetImportFolderId = this.activeFolderId;
        inputImportScript.accept = this.activeProject.engine_type === 'jmeter' ? '.jmx,.xml' : '.js';
        inputImportScript.value = '';
        inputImportScript.click();
      };
      inputImportScript.onchange = (e) => {
        const file = e.target.files[0];
        if (file) this.handleFileUpload(file, 'script', this.targetImportFolderId);
      };
    }

    const optImportHar = this.container.querySelector('#opt-import-har');
    const inputImportHar = this.container.querySelector('#input-import-har-file');
    if (optImportHar && inputImportHar && this.activeProject) {
      optImportHar.onclick = () => {
        addDropdown.classList.add('hidden');
        let targetId = this.activeFolderId;
        if (!targetId && this.activeProject.folders) {
          const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
          if (recFolder) targetId = recFolder.id;
        }
        this.targetImportFolderId = targetId;
        inputImportHar.value = '';
        inputImportHar.click();
      };
      inputImportHar.onchange = (e) => {
        const file = e.target.files[0];
        if (file) this.handleFileUpload(file, 'har', this.targetImportFolderId);
      };
    }

    const optRecord = this.container.querySelector('#opt-record');
    if (optRecord) {
      optRecord.onclick = () => {
        addDropdown.classList.add('hidden');
        let targetId = this.activeFolderId;
        if (!targetId && this.activeProject?.folders) {
          const recFolder = this.activeProject.folders.find(f => (f.name || '').toLowerCase() === 'recordings');
          if (recFolder) targetId = recFolder.id;
        }
        this.startBrowserRecording(targetId);
      };
    }

    const optRecordingWizard = this.container.querySelector('#opt-recording-wizard');
    if (optRecordingWizard) {
      optRecordingWizard.onclick = () => {
        addDropdown.classList.add('hidden');
        if (window.openRecordingWizard && this.activeProject) {
          window.openRecordingWizard(this.activeProject, null);
        }
      };
    }

    // Speichern Button in Toolbar
    const saveBtn = this.container.querySelector('#btn-save-project');
    if (saveBtn) {
      saveBtn.onclick = () => {
        if (this.onSaveRequest) this.onSaveRequest();
      };
    }

    // Speichern unter... Button in Toolbar
    const saveAsBtn = this.container.querySelector('#btn-save-as-project');
    if (saveAsBtn) {
      saveAsBtn.onclick = () => {
        if (this.onSaveAsRequest) {
          this.onSaveAsRequest();
        } else {
          this.promptSaveAsActiveScript();
        }
      };
    }

    // Mit Festplatte synchronisieren
    const syncBtn = this.container.querySelector('#btn-sync-project');
    if (syncBtn && this.activeProject) {
      syncBtn.onclick = () => this.syncActiveProject();
    }

    // Follow in Tree Schnellschalter in Toolbar
    const followTreeBtn = this.container.querySelector('#btn-toggle-follow-in-tree');
    if (followTreeBtn) {
      followTreeBtn.onclick = () => {
        if (typeof this.toggleFollowInTree === 'function') {
          this.toggleFollowInTree();
        }
      };
    }

    // Eigenschaften-Inspector (rechts) ein-/ausblenden
    const togglePropsBtn = this.container.querySelector('#btn-toggle-explorer-properties');
    if (togglePropsBtn) {
      togglePropsBtn.onclick = () => this.toggleInspector();
    }

    // Projekt editieren / umbenennen
    const editBtn = this.container.querySelector('#btn-edit-project');
    if (editBtn && this.activeProject) {
      editBtn.onclick = () => this.renameActiveProject();
    }

    // In DB freigeben (Release Snapshot)
    const releaseBtn = this.container.querySelector('#btn-release-project');
    if (releaseBtn && this.activeProject) {
      releaseBtn.onclick = () => this.releaseActiveProject();
    }

    // Projekt löschen
    const deleteBtn = this.container.querySelector('#btn-delete-project');
    if (deleteBtn && this.activeProject) {
      deleteBtn.onclick = () => this.deleteActiveProject();
    }

    // Ordner Einklappen/Ausklappen Chevron
    this.container.querySelectorAll('.btn-toggle-folder').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const fId = btn.getAttribute('data-folder-id');
        if (this.collapsedFolders.has(fId)) {
          this.collapsedFolders.delete(fId);
        } else {
          this.collapsedFolders.add(fId);
        }
        this.render();
      };
    });

    // Ordner Auswählen (Klick wechselt, erneuter Klick springt zurück zu 'Skripte' / Root)
    this.container.querySelectorAll('.folder-header').forEach(header => {
      header.onclick = (e) => {
        if (e.target.closest('.btn-toggle-folder') || e.target.closest('.btn-add-script-to-folder') || e.target.closest('.btn-add-flow-to-project') || e.target.closest('.btn-add-requests-to-project') || e.target.closest('.btn-record-in-folder') || e.target.closest('.btn-import-har-to-folder')) return;
        const fId = header.getAttribute('data-folder-id');
        if (fId === 'root' || fId === 'flows') {
          this.activeFolderId = (this.activeFolderId === fId) ? null : fId;
        } else {
          this.activeFolderId = (this.activeFolderId === fId) ? null : fId;
        }
        this.render();
      };
    });

    // Flow im Projekt erstellen (+) Icon im Flows-Header
    this.container.querySelectorAll('.btn-add-flow-to-project').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.newItemModal.open('flow', this.activeProject.id, null);
      };
    });

    // Request-Sammlung im Projekt erstellen (+) Icon im Requests-Header
    this.container.querySelectorAll('.btn-add-requests-to-project').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.newItemModal.open('requests', this.activeProject.id, null);
      };
    });

    // Skript in Ordner erstellen (+) Icon im Ordner-Header
    this.container.querySelectorAll('.btn-add-script-to-folder').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const fId = btn.getAttribute('data-folder-id');
        const targetFolder = (fId === 'root' || fId === 'flows') ? null : fId;
        this.newItemModal.open('script', this.activeProject.id, targetFolder, this.activeProject.engine_type);
      };
    });

    // Aufnahme in recordings Ordner starten
    this.container.querySelectorAll('.btn-record-in-folder').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const fId = btn.getAttribute('data-folder-id');
        this.startBrowserRecording(fId);
      };
    });

    // HAR in recordings Ordner importieren
    this.container.querySelectorAll('.btn-import-har-to-folder').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const fId = btn.getAttribute('data-folder-id');
        this.targetImportFolderId = fId;
        const input = this.container.querySelector('#input-import-har-file');
        if (input) {
          input.value = '';
          input.click();
        }
      };
    });

    // Server-Bibliothek (HAR-Katalog) öffnen
    this.container.querySelectorAll('.btn-open-har-catalog').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        this.openHarCatalog();
      };
    });

    // HAR Studio direkt öffnen (auf .har Script Items)
    this.container.querySelectorAll('.btn-open-har-studio').forEach(badge => {
      badge.onclick = (e) => {
        e.stopPropagation();
        const sId = badge.getAttribute('data-script-id');
        this.activeScriptId = sId;
        this.activeCompanionFile = null;
        const script = (this.activeProject?.scripts || []).find(s => s.id === sId);
        if (script && window.openHarStudio) {
          window.openHarStudio(this.activeProject, script);
          this.render();
        }
      };
    });

    // Flow Studio direkt öffnen (auf .flow.json Script Items)
    this.container.querySelectorAll('.btn-open-flow-studio').forEach(badge => {
      badge.onclick = (e) => {
        e.stopPropagation();
        const sId = badge.getAttribute('data-script-id');
        this.activeScriptId = sId;
        this.activeCompanionFile = null;
        const script = (this.activeProject?.scripts || []).find(s => s.id === sId);
        if (script && window.openFlowStudio) {
          window.openFlowStudio(this.activeProject, script);
          this.render();
        }
      };
    });

    // HAR direkt in Flow Studio konvertieren und öffnen
    this.container.querySelectorAll('.btn-convert-har-to-flow').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const sId = btn.getAttribute('data-script-id');
        const script = (this.activeProject?.scripts || []).find(s => s.id === sId);
        if (script) {
          if (window.openFlowFromHar) {
            window.openFlowFromHar(this.activeProject, script);
          } else if (window.app?.openFlowFromHar) {
            window.app.openFlowFromHar(this.activeProject, script);
          }
        }
      };
    });

    // Klick auf HAR-Badge öffnet HAR Studio / Rezept
    this.container.querySelectorAll('.badge-har').forEach(badge => {
      badge.onclick = async (e) => {
        e.stopPropagation();
        const sId = badge.getAttribute('data-script-id');
        this.activeScriptId = sId;
        this.activeCompanionFile = null;
        const script = (this.activeProject?.scripts || []).find(s => s.id === sId);
        if (script) {
          await this.openHarStudioForScript(script);
          this.render();
        }
      };
    });

    // Klick auf Status-Punkt öffnet direkt den Testlauf / HTTP-Protokoll
    this.container.querySelectorAll('.btn-script-run-dot').forEach(dot => {
      dot.onclick = (e) => {
        e.stopPropagation();
        const sId = dot.getAttribute('data-script-id');
        const script = (this.activeProject?.scripts || []).find(s => s.id === sId);
        if (script && this.onShowScriptTestrun) {
          this.onShowScriptTestrun(script, this.activeProject);
        }
      };
    });

    // Bulk Delete & Clear Selection
    const bulkDelBtn = this.container.querySelector('#btn-bulk-delete');
    if (bulkDelBtn) {
      bulkDelBtn.onclick = () => this.bulkDeleteSelected();
    }
    const clearSelBtn = this.container.querySelector('#btn-clear-selection');
    if (clearSelBtn) {
      clearSelBtn.onclick = () => {
        this.selectedScriptIds.clear();
        this.selectionAnchorId = null;
        this.render();
      };
    }

    const confirmCancel = this.container.querySelector('#explorer-confirm-cancel');
    const confirmAccept = this.container.querySelector('#explorer-confirm-accept');
    const settleConfirmation = (confirmed) => {
      const resolve = this.confirmationResolver;
      this.confirmationResolver = null;
      this.pendingConfirmation = null;
      this.render();
      if (resolve) resolve(confirmed);
    };
    if (confirmCancel) confirmCancel.onclick = () => settleConfirmation(false);
    if (confirmAccept) confirmAccept.onclick = () => settleConfirmation(true);

    const promptInput = this.container.querySelector('#explorer-prompt-input');
    const promptAccept = this.container.querySelector('#explorer-prompt-accept');
    const promptCancel = this.container.querySelector('#explorer-prompt-cancel');
    const settleInput = (value) => {
      const resolve = this.inputResolver;
      this.inputResolver = null;
      this.pendingInput = null;
      this.render();
      if (resolve) resolve(value);
    };
    if (promptCancel) promptCancel.onclick = () => settleInput(null);
    if (promptAccept) promptAccept.onclick = () => settleInput(promptInput ? promptInput.value : '');
    if (promptInput) {
      promptInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          settleInput(promptInput.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          settleInput(null);
        }
      });
    }

    const noticeDismiss = this.container.querySelector('#explorer-notice-dismiss');
    if (noticeDismiss) {
      noticeDismiss.onclick = () => {
        this.operationNotice = null;
        this.render();
      };
    }

    // Skript Checkbox Toggle
    this.container.querySelectorAll('.btn-check-script').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const sId = btn.getAttribute('data-script-id');
        this.applyScriptPointerSelection(sId, e);
      };
    });

    // Skripte: Einfachklick selektiert nur (öffnet KEINEN Editor). Doppelklick öffnet im Editorbereich.
    this.container.querySelectorAll('.script-item').forEach(item => {
      // 1. Einfachklick: Nur Selektion / Eigenschaften anzeigen
      item.onclick = (e) => {
        if (e.target.closest('.badge-har') || e.target.closest('.btn-convert-har-to-flow') || e.target.closest('.btn-open-har-studio') || e.target.closest('.btn-open-flow-studio') || e.target.closest('.btn-script-run-dot') || e.target.closest('.btn-check-script')) return;
        const sId = item.getAttribute('data-script-id');

        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          this.applyScriptPointerSelection(sId, e);
          return;
        }

        this.selectedScriptIds.clear();
        this.selectionAnchorId = sId;
        this.selectScript(sId);
      };

      // 2. Doppelklick: Datei im Editor / Flow Studio / HAR Studio öffnen
      item.ondblclick = (e) => {
        if (e.target.closest('.badge-har') || e.target.closest('.btn-convert-har-to-flow') || e.target.closest('.btn-open-har-studio') || e.target.closest('.btn-open-flow-studio') || e.target.closest('.btn-script-run-dot') || e.target.closest('.btn-check-script')) return;
        const sId = item.getAttribute('data-script-id');
        this.openScript(sId);
      };
    });

    // AUSKLAPPBARE EIGENSCHAFTEN (PROPERTIES) PANEL EVENTS
    this.bindPropertiesPanelEvents();

    // DRAG & DROP FÜR SKRIPTE (In Ordner verschieben)
    this.bindDragAndDrop();

    // KONTEXTMENÜS AN DEN BAUMKNOTEN
    this.bindContextMenus();
  },

  applyScriptPointerSelection(scriptId, event) {
    const additive = event.ctrlKey || event.metaKey;
    if (event.shiftKey && this.selectionAnchorId) {
      const visibleItems = Array.from(this.container.querySelectorAll('.script-item'))
        .filter(item => item.getClientRects().length > 0);
      const ids = visibleItems.map(item => item.getAttribute('data-script-id'));
      const anchorIndex = ids.indexOf(this.selectionAnchorId);
      const targetIndex = ids.indexOf(scriptId);

      if (anchorIndex !== -1 && targetIndex !== -1) {
        if (!additive) this.selectedScriptIds.clear();
        const start = Math.min(anchorIndex, targetIndex);
        const end = Math.max(anchorIndex, targetIndex);
        ids.slice(start, end + 1).forEach(id => this.selectedScriptIds.add(id));
        this.render();
        return;
      }
    }

    if (this.selectedScriptIds.has(scriptId)) {
      this.selectedScriptIds.delete(scriptId);
    } else {
      this.selectedScriptIds.add(scriptId);
    }
    this.selectionAnchorId = scriptId;
    this.render();
  },

  bindPropertiesPanelEvents() {
    // Der Eigenschaften-Inspector liegt außerhalb der Seitenleiste im zentralen Arbeitsbereich.
    const root = document.getElementById('inspector-mount');
    if (!root) return;

    // 0. Horizontaler Splitter (Breite anpassen)
    const propSplitter = root.querySelector('#explorer-properties-splitter');
    if (propSplitter) {
      propSplitter.onmousedown = (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = this.inspectorWidth;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          const delta = startX - moveEvt.clientX; // nach links ziehen vergrößert
          const newWidth = Math.max(200, Math.min(600, startWidth + delta));
          this.inspectorWidth = newWidth;
          const section = root.querySelector('#explorer-properties-section');
          if (section) section.style.width = `${newWidth}px`;
        };

        const onMouseUp = () => {
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          try {
            localStorage.setItem('luprunner_explorer_inspector_width', String(this.inspectorWidth));
          } catch (_) {}
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      };
    }

    // 0b. Eingeklappten Eigenschaften-Tab (rechter Rand) wieder ausklappen
    const btnExpand = root.querySelector('#btn-expand-explorer-properties');
    if (btnExpand) {
      btnExpand.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.toggleInspector();
      };
    }

    // 2. Eigenschaften speichern
    const btnSave = root.querySelector('#btn-save-properties');
    if (btnSave) {
      btnSave.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.activeProject || !this.activeScriptId) return;
        const script = (this.activeProject.scripts || []).find(s => s.id === this.activeScriptId);
        if (!script) return;

        const inpDisplay = root.querySelector('#prop-display-name');
        const txtDesc = root.querySelector('#prop-description');
        const inpTags = root.querySelector('#prop-tags');
        const inpTicket = root.querySelector('#prop-ticket-url');
        const selSourceHar = root.querySelector('#prop-source-har-id');

        const displayName = inpDisplay ? inpDisplay.value.trim() : script.name;
        const description = txtDesc ? txtDesc.value.trim() : '';
        const rawTags = inpTags ? inpTags.value : '';
        const tags = rawTags.split(',').map(t => t.trim()).filter(Boolean);
        const ticketUrl = inpTicket ? inpTicket.value.trim() : '';
        const selectedHarId = selSourceHar ? selSourceHar.value : null;

        let opts = {};
        try {
          opts = JSON.parse(JSON.stringify(script.script_options_json || {}));
        } catch (_) {
          opts = { ...(script.script_options_json || {}) };
        }

        opts.$schema_version = '1.0';
        opts.id = String(script.id);
        opts.display_name = displayName || script.name;
        opts.description = description;
        opts.tags = tags;
        opts.references = opts.references || {};
        if (ticketUrl) {
          opts.references.ticket_url = ticketUrl;
        } else {
          delete opts.references.ticket_url;
        }

        if (selSourceHar) {
          if (selectedHarId) {
            const targetHar = (this.activeProject.scripts || []).find(s => String(s.id) === String(selectedHarId));
            if (targetHar) {
              opts.source_har_id = String(targetHar.id);
              opts.source_har_file = targetHar.name;
              opts.source_reference = {
                source_har_id: String(targetHar.id),
                source_har_file: targetHar.name
              };
              if (opts.har_recipe && typeof opts.har_recipe === 'object') {
                opts.har_recipe.source_har_id = String(targetHar.id);
                opts.har_recipe.source_har_file = targetHar.name;
              } else {
                opts.har_recipe = {
                  source_har_id: String(targetHar.id),
                  source_har_file: targetHar.name,
                  target_script_name: script.name
                };
              }
            }
          } else {
            delete opts.source_har_id;
            delete opts.source_har_file;
            delete opts.source_reference;
            if (opts.har_recipe && typeof opts.har_recipe === 'object') {
              delete opts.har_recipe.source_har_id;
              delete opts.har_recipe.source_har_file;
            }
          }
        }

        const token = localStorage.getItem('luprunner_token');
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        try {
          btnSave.disabled = true;
          const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${script.id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              script_options_json: opts
            })
          });

          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            if (window.luprunnerNotify) {
              window.luprunnerNotify(`Fehler beim Speichern der Eigenschaften: ${err.detail || 'Serverfehler'}`, 'error', 4000);
            }
            btnSave.disabled = false;
            return;
          }

          const updated = await res.json();
          script.script_options_json = updated.script_options_json;

          window.dispatchEvent(new CustomEvent('luprunner:script-properties-saved', {
            detail: { scriptId: script.id, scriptOptions: script.script_options_json }
          }));

          if (window.luprunnerNotify) {
            window.luprunnerNotify(`Eigenschaften für '${opts.display_name}' gespeichert`, 'success', 3000);
          }

          this.render();
        } catch (e) {
          console.error('Fehler beim Speichern der Eigenschaften:', e);
          if (window.luprunnerNotify) {
            window.luprunnerNotify('Verbindungsfehler beim Speichern der Eigenschaften.', 'error', 4000);
          }
          if (btnSave) btnSave.disabled = false;
        }
      };
    }

    // 3. Enter-Taste in einzeiligen Eingabefeldern löst Speichern aus
    [
      root.querySelector('#prop-display-name'),
      root.querySelector('#prop-tags'),
      root.querySelector('#prop-ticket-url')
    ].forEach(input => {
      if (input) {
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            root.querySelector('#btn-save-properties')?.click();
          }
        });
      }
    });
  }
};
