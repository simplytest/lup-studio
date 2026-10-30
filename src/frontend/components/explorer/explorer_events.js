/** Explorer-Mixin: Event-Binding (Toolbar, Baum, Eigenschaften-Panel). */
export const explorerEventsMixin = {
  bindEvents() {
    // 0. Sidebar Resizer Splitter Drag Handling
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
        this.activeProject = this.projects.find(p => p.id === projId);
        this.activeFolderId = null;
        await this.loadTestrunStatuses();
        this.render();
      };
    }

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
        if (e.target.closest('.btn-toggle-folder') || e.target.closest('.btn-add-script-to-folder') || e.target.closest('.btn-add-flow-to-project') || e.target.closest('.btn-record-in-folder') || e.target.closest('.btn-import-har-to-folder')) return;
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
        this.render();
      };
    }

    // Skript Checkbox Toggle
    this.container.querySelectorAll('.btn-check-script').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const sId = btn.getAttribute('data-script-id');
        if (this.selectedScriptIds.has(sId)) {
          this.selectedScriptIds.delete(sId);
        } else {
          this.selectedScriptIds.add(sId);
        }
        this.render();
      };
    });

    // Skripte: Einfachklick selektiert nur (öffnet KEINEN Editor). Doppelklick öffnet im Editorbereich.
    this.container.querySelectorAll('.script-item').forEach(item => {
      // 1. Einfachklick: Nur Selektion / Eigenschaften anzeigen
      item.onclick = (e) => {
        if (e.target.closest('.badge-har') || e.target.closest('.btn-convert-har-to-flow') || e.target.closest('.btn-open-har-studio') || e.target.closest('.btn-open-flow-studio') || e.target.closest('.btn-script-run-dot') || e.target.closest('.btn-check-script')) return;
        const sId = item.getAttribute('data-script-id');

        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          if (this.selectedScriptIds.has(sId)) {
            this.selectedScriptIds.delete(sId);
          } else {
            this.selectedScriptIds.add(sId);
          }
          this.render();
          return;
        }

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

  bindPropertiesPanelEvents() {
    // 0. Vertikaler Splitter (Höhe anpassen)
    const propSplitter = this.container.querySelector('#properties-panel-splitter');
    if (propSplitter) {
      let isDragging = false;
      let startY = 0;
      let startHeight = this.propertiesHeight;

      propSplitter.onmousedown = (e) => {
        isDragging = true;
        startY = e.clientY;
        startHeight = this.propertiesHeight;
        document.body.style.cursor = 'ns-resize';
        document.body.style.userSelect = 'none';

        const onMouseMove = (moveEvt) => {
          if (!isDragging) return;
          const deltaY = startY - moveEvt.clientY; // nach oben ziehen vergrößert
          const newHeight = Math.max(80, Math.min(550, startHeight + deltaY));
          this.propertiesHeight = newHeight;
          try {
            localStorage.setItem('luprunner_explorer_props_height', String(newHeight));
          } catch (_) {}
          const body = this.container.querySelector('#explorer-properties-body');
          if (body) body.style.height = `${newHeight}px`;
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

    // 1. Accordion Toggle (Auf-/Zuklappen)
    const btnToggle = this.container.querySelector('#btn-toggle-properties');
    if (btnToggle) {
      btnToggle.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.isPropertiesCollapsed = !this.isPropertiesCollapsed;
        try {
          localStorage.setItem('luprunner_explorer_props_collapsed', String(this.isPropertiesCollapsed));
        } catch (_) {}
        this.render();
      };
    }

    // 2. Eigenschaften speichern
    const btnSave = this.container.querySelector('#btn-save-properties');
    if (btnSave) {
      btnSave.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.activeProject || !this.activeScriptId) return;
        const script = (this.activeProject.scripts || []).find(s => s.id === this.activeScriptId);
        if (!script) return;

        const inpDisplay = this.container.querySelector('#prop-display-name');
        const txtDesc = this.container.querySelector('#prop-description');
        const inpTags = this.container.querySelector('#prop-tags');
        const inpTicket = this.container.querySelector('#prop-ticket-url');
        const selSourceHar = this.container.querySelector('#prop-source-har-id');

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
            alert(`Fehler beim Speichern der Eigenschaften: ${err.detail || 'Serverfehler'}`);
            btnSave.disabled = false;
            return;
          }

          const updated = await res.json();
          script.script_options_json = updated.script_options_json;

          if (window.luprunnerNotify) {
            window.luprunnerNotify(`Eigenschaften für '${opts.display_name}' gespeichert`, 'success', 3000);
          }

          this.render();
        } catch (e) {
          console.error('Fehler beim Speichern der Eigenschaften:', e);
          alert('Verbindungsfehler beim Speichern der Eigenschaften.');
          if (btnSave) btnSave.disabled = false;
        }
      };
    }

    // 3. Enter-Taste in einzeiligen Eingabefeldern löst Speichern aus
    [
      this.container.querySelector('#prop-display-name'),
      this.container.querySelector('#prop-tags'),
      this.container.querySelector('#prop-ticket-url')
    ].forEach(input => {
      if (input) {
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            this.container.querySelector('#btn-save-properties')?.click();
          }
        });
      }
    });
  }
};
