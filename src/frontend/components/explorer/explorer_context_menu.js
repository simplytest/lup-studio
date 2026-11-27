/** Explorer-Mixin: Kontextmenüs für Skripte, Ordner und Baum-Hintergrund. */
export const explorerContextMenuMixin = {
  openSharedObjectMenu(event, target) {
    const project = this.activeProject;
    const isProjectActive = Boolean(project) && !this.showingTrash;
    const name = (target.script?.name || target.folder?.name || '').toLowerCase();
    const fileType = (target.script?.script_options_json?.file_type || '').toLowerCase();
    const isFlow = name.endsWith('.flow.json') || name.endsWith('.flow')
      || fileType === 'flow' || target.area === 'flows';
    const isRequest = name.endsWith('.requests.json')
      || fileType === 'request_collection' || target.area === 'requests';
    const isHar = name.endsWith('.har') || fileType === 'har';
    const isFile = target.kind === 'script';
    const isPhysicalFolder = target.kind === 'folder';
    const isVirtualFolder = target.kind === 'section';
    const virtualAreas = ['flows', 'requests', 'assets'];
    const targetArea = virtualAreas.includes(target.folderId) ? target.folderId : null;
    const folderId = isPhysicalFolder
      ? target.folder.id
      : (isFile ? target.script.folder_id : (targetArea ? null : target.folderId ?? null));
    const area = target.area || targetArea || 'scripts';
    const canCreateScript = isProjectActive && area === 'scripts' && !isHar;
    const canCreateFlow = isProjectActive && area === 'flows';
    const canCreateRequest = isProjectActive && area === 'requests';
    const canCreateFolder = isProjectActive && !isHar;
    const recordingsFolderId = (project?.folders || [])
      .find(folder => (folder.name || '').toLowerCase() === 'recordings')?.id || null;
    const disabledUnless = (condition) => !condition;

    this.contextMenu.open(event.clientX, event.clientY, [
      { section: 'Datei' },
      {
        label: 'Öffnen',
        icon: 'file-text',
        disabled: disabledUnless(isFile),
        action: () => this.openScript(target.script.id)
      },
      {
        label: 'Im Flow Studio öffnen',
        icon: 'workflow',
        disabled: disabledUnless(isFile && isFlow),
        action: () => window.openFlowStudio?.(project, target.script)
      },
      {
        label: 'Im HAR Studio öffnen',
        icon: 'sliders',
        disabled: disabledUnless(isFile && (isHar || target.script.script_options_json?.har_recipe)),
        action: () => this.openHarStudioForScript(target.script)
      },
      {
        label: 'Im Editor öffnen',
        icon: 'code',
        shortcut: 'Alt+Enter',
        disabled: disabledUnless(isFile),
        action: () => this.openScript(target.script.id, true)
      },
      {
        label: 'Speichern',
        icon: 'save',
        shortcut: 'Cmd+S',
        disabled: disabledUnless(isFile && isProjectActive),
        action: () => {
          this.openScript(target.script.id);
          this.onSaveRequest?.();
        }
      },
      {
        label: 'Speichern unter…',
        icon: 'copy',
        shortcut: 'Cmd+Shift+S',
        disabled: disabledUnless(isFile && isProjectActive),
        action: () => this.onSaveAsRequest
          ? this.onSaveAsRequest(target.script)
          : this.promptSaveAs(target.script)
      },
      {
        label: 'Datei exportieren…',
        icon: 'download',
        disabled: disabledUnless(isFile && isProjectActive),
        action: () => this.exportWorkspaceFile(target.script)
      },
      { separator: true },
      { section: 'Workspace' },
      {
        label: 'Neues Skript…',
        icon: 'file-plus',
        disabled: disabledUnless(canCreateScript),
        action: () => this.newItemModal.open('script', project.id, folderId, project.engine_type)
      },
      {
        label: 'Neuer Flow…',
        icon: 'workflow',
        disabled: disabledUnless(canCreateFlow),
        action: () => this.newItemModal.open('flow', project.id, folderId)
      },
      {
        label: 'Neue Request-Sammlung…',
        icon: 'send',
        disabled: disabledUnless(canCreateRequest),
        action: () => this.newItemModal.open('requests', project.id, folderId)
      },
      {
        label: 'Neuer Ordner…',
        icon: 'folder-plus',
        disabled: disabledUnless(canCreateFolder && !isFile),
        action: () => this.newItemModal.open('folder', project.id, folderId)
      },
      {
        label: 'Skript importieren…',
        icon: 'upload',
        disabled: disabledUnless(canCreateScript && !isFile),
        action: () => this.triggerWorkspaceImport('script', folderId)
      },
      {
        label: 'HAR importieren…',
        icon: 'file-up',
        disabled: disabledUnless(isProjectActive && area === 'assets' && !isFile),
        action: () => this.triggerWorkspaceImport('har', recordingsFolderId || folderId)
      },
      {
        label: 'Browser-Aufzeichnung starten…',
        icon: 'video',
        disabled: disabledUnless(isProjectActive && area === 'assets' && !isFile),
        action: () => this.startBrowserRecording(recordingsFolderId || folderId)
      },
      ...(isVirtualFolder || target.kind === 'workspace' ? [{
        label: 'Workspace aktualisieren',
        icon: 'refresh-cw',
        disabled: !isProjectActive,
        action: () => this.reloadProjects()
      }] : []),
      { separator: true },
      { section: 'Dateiaktionen' },
      {
        label: 'In Ordner verschieben…',
        icon: 'folder-symlink',
        disabled: disabledUnless(isFile && isProjectActive),
        action: () => this.promptMoveScript(target.script)
      },
      {
        label: 'Umbenennen…',
        icon: 'edit-2',
        disabled: disabledUnless((isFile || isPhysicalFolder) && isProjectActive),
        action: () => isFile ? this.renameScript(target.script) : this.renameFolder(target.folder)
      },
      {
        label: 'Duplizieren',
        icon: 'copy',
        disabled: disabledUnless(isFile && isProjectActive),
        action: () => this.duplicateScript(target.script)
      },
      {
        label: 'Eigenschaften anzeigen / bearbeiten',
        icon: 'sliders-horizontal',
        disabled: disabledUnless(isFile && isProjectActive),
        action: () => this.showScriptProperties(target.script.id)
      },
      {
        label: 'Im Datei-Manager anzeigen',
        icon: 'folder-open',
        disabled: disabledUnless(isFile || isPhysicalFolder),
        action: () => isFile
          ? this.revealInExplorer({ scriptId: target.script.id })
          : this.revealInExplorer({ folderId: target.folder.id })
      },
      { separator: true },
      {
        label: isPhysicalFolder ? 'Ordner löschen' : 'Datei löschen',
        icon: 'trash-2',
        danger: true,
        disabled: disabledUnless((isFile || isPhysicalFolder) && isProjectActive),
        action: () => isFile ? this.deleteScript(target.script) : this.deleteFolder(target.folder)
      }
    ]);
  },

  bindContextMenus() {
    this.container.querySelectorAll('.workspace-trash-node').forEach(node => {
      node.addEventListener('contextmenu', event => {
        event.preventDefault();
        event.stopPropagation();
        const projectId = node.getAttribute('data-workspace-trash-id');
        this.contextMenu.open(event.clientX, event.clientY, [
          {
            label: 'Workspace wiederherstellen',
            icon: 'rotate-ccw',
            action: () => this.restoreDeletedWorkspace(projectId)
          },
          {
            label: 'Workspace endgültig löschen…',
            icon: 'trash-2',
            danger: true,
            action: () => this.purgeDeletedWorkspace(projectId)
          }
        ]);
      });
    });

    // 0. Kontextmenü auf Papierkorb-Einträgen (Wiederherstellen / Endgültig löschen)
    this.container.querySelectorAll('.trash-node:not(.workspace-trash-node)').forEach(node => {
      node.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const entryId = node.getAttribute('data-trash-entry-id');
        const entry = (this.trashEntries || []).find(t => t.id === entryId);
        if (!entry) return;
        this.contextMenu.open(e.clientX, e.clientY, [
          {
            label: 'Wiederherstellen',
            icon: 'rotate-ccw',
            action: () => this.restoreTrashEntry(entry.id)
          },
          { separator: true },
          {
            label: 'Endgültig löschen',
            icon: 'trash-2',
            danger: true,
            action: () => this.purgeTrashEntry(entry.id)
          }
        ]);
      });
    });

    // 1. Kontextmenü auf Skripten
    this.container.querySelectorAll('.script-node').forEach(node => {
      node.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const scriptId = node.getAttribute('data-script-id');
        const script = this.activeProject?.scripts?.find(s => s.id === scriptId);
        if (!script) return;
        const name = (script.name || '').toLowerCase();
        const fileType = (script.script_options_json?.file_type || '').toLowerCase();
        const area = name.endsWith('.flow.json') || name.endsWith('.flow') || fileType === 'flow'
          ? 'flows'
          : (name.endsWith('.requests.json') || fileType === 'request_collection' ? 'requests' : (
            name.endsWith('.har') || fileType === 'har' || (this.activeProject?.folders || [])
              .some(folder => folder.id === script.folder_id && ['recordings', 'recipes', 'testdata', 'testdata_local', 'runs', 'runs_local'].includes((folder.name || '').toLowerCase()))
              ? 'assets'
              : 'scripts'
          ));
        this.openSharedObjectMenu(e, { kind: 'script', script, area });
        return;

        const isHar = (script.name || '').toLowerCase().endsWith('.har');
        const isFlow = (script.name || '').toLowerCase().endsWith('.flow.json') || (script.name || '').toLowerCase().endsWith('.flow');

        // Flow Datei Kontextmenü
        if (isFlow) {
          const flowMenuItems = [
            {
              label: 'Im Flow Studio öffnen...',
              icon: 'workflow',
              action: () => {
                if (window.openFlowStudio) {
                  window.openFlowStudio(this.activeProject, script);
                }
              }
            },
            {
              label: 'Im Code-Editor öffnen (Roh-JSON)...',
              icon: 'file-json',
              action: () => this.openScript(script.id, true)
            },
            {
              label: 'Flow speichern unter...',
              icon: 'copy',
              shortcut: 'Cmd+Shift+S',
              action: () => this.promptSaveAs(script)
            },
            { separator: true },
            {
              label: 'In Ordner verschieben...',
              icon: 'folder-symlink',
              action: () => this.promptMoveScript(script)
            },
            {
              label: 'Umbenennen...',
              icon: 'edit-2',
              action: () => this.renameScript(script)
            },
            {
              label: 'Duplizieren',
              icon: 'copy',
              action: () => this.duplicateScript(script)
            },
            {
              label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
              icon: 'folder-open',
              action: () => this.revealInExplorer({ scriptId: script.id })
            },
            { separator: true },
            {
              label: 'Löschen',
              icon: 'trash-2',
              danger: true,
              action: () => this.deleteScript(script)
            }
          ];
          this.contextMenu.open(e.clientX, e.clientY, flowMenuItems);
          return;
        }

        // HAR Datei Kontextmenü
        if (isHar) {
          const harMenuItems = [
            {
              label: 'Im HAR Studio öffnen...',
              icon: 'sliders',
              action: () => {
                if (window.openHarStudio) {
                  window.openHarStudio(this.activeProject, script);
                }
              }
            },
            {
              label: 'In Flow transpilieren (Flow Studio)...',
              icon: 'workflow',
              action: () => {
                if (window.app?.openFlowFromHar) {
                  window.app.openFlowFromHar(this.activeProject, script);
                }
              }
            },
            {
              label: 'Im Code-Editor öffnen (Roh-JSON)...',
              icon: 'file-json',
              action: () => this.openScript(script.id, true)
            },
            {
              label: 'HAR speichern unter...',
              icon: 'copy',
              shortcut: 'Cmd+Shift+S',
              action: () => this.promptSaveAs(script)
            },
            { separator: true },
            {
              label: 'k6 HTTP Skript generieren...',
              icon: 'zap',
              action: () => {
                if (window.openHarStudio) {
                  window.openHarStudio(this.activeProject, script);
                }
              }
            },
            {
              label: 'JMeter JMX generieren...',
              icon: 'coffee',
              action: () => {
                if (window.openHarStudio) {
                  window.openHarStudio(this.activeProject, script);
                }
              }
            },
            {
              label: 'k6 Browser Skript generieren...',
              icon: 'globe',
              action: () => {
                if (window.openHarStudio) {
                  window.openHarStudio(this.activeProject, script);
                }
              }
            },
            { separator: true },
            {
              label: 'In Ordner verschieben...',
              icon: 'folder-symlink',
              action: () => this.promptMoveScript(script)
            },
            {
              label: 'Umbenennen...',
              icon: 'edit-2',
              action: () => this.renameScript(script)
            },
            {
              label: 'Duplizieren',
              icon: 'copy',
              action: () => this.duplicateScript(script)
            },
            {
              label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
              icon: 'folder-open',
              action: () => this.revealInExplorer({ scriptId: script.id })
            },
            {
              label: 'Eigenschaften anzeigen / bearbeiten',
              icon: 'sliders-horizontal',
              action: () => this.showScriptProperties(script.id)
            },
            { separator: true }
          ];

          if (this.selectedScriptIds.has(script.id) && this.selectedScriptIds.size > 1) {
            harMenuItems.push({
              label: `${this.selectedScriptIds.size} ausgewählte Dateien löschen`,
              icon: 'trash-2',
              action: () => this.bulkDeleteSelected()
            });
          }

          harMenuItems.push({
            label: 'Löschen',
            icon: 'trash-2',
            action: () => this.deleteScript(script)
          });

          this.contextMenu.open(e.clientX, e.clientY, harMenuItems);
          return;
        }

        const compName = (script.companion_files && script.companion_files.length > 0)
          ? script.companion_files[0].name
          : (script.raw_har_content ? (script.name.replace(/\.[^.]+$/, '') + '.har') : null);
        const hasRecipe = !!(script.script_options_json?.har_recipe);

        const menuItems = [
          {
            label: 'Öffnen',
            icon: 'file-text',
            action: () => this.openScript(script.id)
          },
          {
            label: 'Speichern',
            icon: 'save',
            shortcut: 'Cmd+S',
            action: () => {
              this.openScript(script.id);
              if (this.onSaveRequest) this.onSaveRequest();
            }
          },
          {
            label: 'Speichern unter...',
            icon: 'copy',
            shortcut: 'Cmd+Shift+S',
            action: () => {
              if (this.onSaveAsRequest) {
                this.onSaveAsRequest(script);
              } else {
                this.promptSaveAs(script);
              }
            }
          },
          {
            label: 'In Ordner verschieben...',
            icon: 'folder-symlink',
            action: () => this.promptMoveScript(script)
          },
          {
            label: 'Eigenschaften anzeigen / bearbeiten',
            icon: 'sliders-horizontal',
            action: () => this.showScriptProperties(script.id)
          },
          {
            label: 'Umbenennen (Dateiname)...',
            icon: 'edit-2',
            action: () => this.renameScript(script)
          },
          {
            label: 'Duplizieren',
            icon: 'copy',
            action: () => this.duplicateScript(script)
          },
          {
            label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
            icon: 'folder-open',
            action: () => this.revealInExplorer({ scriptId: script.id })
          }
        ];

        if (compName || hasRecipe) {
          menuItems.push({
            label: 'HAR Studio (Rezept bearbeiten & regenerieren)...',
            icon: 'sliders',
            action: () => this.openHarStudioForScript(script)
          });
          if (compName) {
            menuItems.push({
              label: `HAR-Datei im Editor öffnen (${compName})`,
              icon: 'file-json',
              action: () => this.selectCompanionFile(script.id, compName)
            });
          }
        }

        menuItems.push({ separator: true });
        if (this.selectedScriptIds.has(script.id) && this.selectedScriptIds.size > 1) {
          menuItems.push({
            label: `${this.selectedScriptIds.size} ausgewählte Skripte löschen`,
            icon: 'trash-2',
            action: () => this.bulkDeleteSelected()
          });
        }
        menuItems.push({
          label: 'Löschen',
          icon: 'trash-2',
          action: () => this.deleteScript(script)
        });

        this.contextMenu.open(e.clientX, e.clientY, menuItems);
      });
    });

    // 2. Kontextmenü auf Ordnern (Unterscheidung zwischen 'Skripte' (Root), 'recordings' und Benutzerordnern)
    this.container.querySelectorAll('.folder-header').forEach(header => {
      header.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const folderId = header.getAttribute('data-folder-id');
        const isK6 = this.activeProject?.engine_type === 'k6';
        const virtualAreas = ['flows', 'requests', 'assets'];
        if (virtualAreas.includes(folderId)) {
          this.openSharedObjectMenu(e, { kind: 'section', area: folderId, folderId: null });
          return;
        }
        if (folderId === 'root') {
          this.openSharedObjectMenu(e, { kind: 'section', area: 'scripts', folderId: null });
          return;
        }
        const sharedFolder = this.activeProject?.folders?.find(folder => folder.id === folderId);
        if (sharedFolder) {
          const folderName = (sharedFolder.name || '').toLowerCase();
          const area = ['recordings', 'recipes', 'testdata', 'testdata_local', 'runs', 'runs_local']
            .includes(folderName) ? 'assets' : 'scripts';
          this.openSharedObjectMenu(e, { kind: 'folder', area, folder: sharedFolder });
          return;
        }

        if (['flows', 'requests', 'assets'].includes(folderId)) {
          const recordingsFolderId = (this.activeProject?.folders || [])
            .find(folder => (folder.name || '').toLowerCase() === 'recordings')?.id || null;
          const isFlows = folderId === 'flows';
          const isRequests = folderId === 'requests';
          const isAssets = folderId === 'assets';
          this.contextMenu.open(e.clientX, e.clientY, [
            {
              label: 'Neues Skript',
              icon: 'file-plus',
              disabled: !isAssets && (isFlows || isRequests),
              action: () => this.newItemModal.open('script', this.activeProject.id, null, this.activeProject.engine_type)
            },
            {
              label: 'Neuer Flow',
              icon: 'workflow',
              disabled: !isFlows,
              action: () => this.newItemModal.open('flow', this.activeProject.id, null)
            },
            {
              label: 'Neue Request-Sammlung',
              icon: 'send',
              disabled: !isRequests,
              action: () => this.newItemModal.open('requests', this.activeProject.id, null)
            },
            {
              label: 'Neuer Ordner',
              icon: 'folder-plus',
              action: () => this.newItemModal.open('folder', this.activeProject.id, null)
            },
            {
              label: isK6 ? 'Skript importieren' : 'JMeter-Skript importieren',
              icon: 'upload',
              disabled: !isAssets && (isFlows || isRequests),
              action: () => this.triggerWorkspaceImport('script', null)
            },
            {
              label: 'HAR importieren',
              icon: 'file-up',
              disabled: !isAssets,
              action: () => this.triggerWorkspaceImport('har', recordingsFolderId)
            },
            {
              label: 'Browser-Aufzeichnung starten',
              icon: 'video',
              disabled: !isAssets,
              action: () => this.startBrowserRecording(recordingsFolderId)
            }
          ]);
          return;
        }

        // 2a. Root-Ordner 'Skripte' (kann nicht umbenannt oder gelöscht werden)
        if (folderId === 'root') {
          const recFolder = (this.activeProject?.folders || []).find(f => (f.name || '').toLowerCase() === 'recordings');
          this.contextMenu.open(e.clientX, e.clientY, [
            {
              label: "Neues Skript in 'Skripte'...",
              icon: 'file-plus',
              action: () => this.newItemModal.open('script', this.activeProject.id, null, this.activeProject.engine_type)
            },
            {
              label: 'Neuer Flow (.flow.json)...',
              icon: 'workflow',
              action: () => this.newItemModal.open('flow', this.activeProject.id, null)
            },
            {
              label: 'Neue Request-Sammlung (.requests.json)...',
              icon: 'send',
              action: () => this.newItemModal.open('requests', this.activeProject.id, null)
            },
            {
              label: 'Neuer Ordner...',
              icon: 'folder-plus',
              action: () => this.newItemModal.open('folder', this.activeProject.id, null)
            },
            {
              label: isK6 ? 'k6 .js Datei importieren...' : 'JMeter .jmx importieren...',
              icon: 'upload',
              action: () => {
                this.targetImportFolderId = null;
                const input = this.container.querySelector('#input-import-script-file');
                if (input) {
                  input.accept = isK6 ? '.js' : '.jmx,.xml';
                  input.value = '';
                  input.click();
                }
              }
            },
            {
              label: 'Aus HAR-Datei importieren...',
              icon: 'file-up',
              action: () => {
                this.targetImportFolderId = recFolder ? recFolder.id : null;
                const input = this.container.querySelector('#input-import-har-file');
                if (input) {
                  input.value = '';
                  input.click();
                }
              }
            },
            {
              label: 'Browser-Aufzeichnung...',
              icon: 'video',
              action: () => this.startBrowserRecording(recFolder ? recFolder.id : null)
            },
            { separator: true },
            {
              label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
              icon: 'folder-open',
              action: () => this.revealInExplorer({ folderId: null })
            }
          ]);
          return;
        }

        // 2b. Benutzerdefinierter Ordner
        const folder = this.activeProject?.folders?.find(f => f.id === folderId);
        if (!folder) return;

        // Spezielles Menü für 'recordings' Ordner
        if ((folder.name || '').toLowerCase() === 'recordings') {
          this.contextMenu.open(e.clientX, e.clientY, [
            {
              label: 'Browser-Aufzeichnung starten...',
              icon: 'video',
              action: () => this.startBrowserRecording(folder.id)
            },
            {
              label: 'HAR-Datei importieren...',
              icon: 'file-up',
              action: () => {
                this.targetImportFolderId = folder.id;
                const input = this.container.querySelector('#input-import-har-file');
                if (input) {
                  input.value = '';
                  input.click();
                }
              }
            },
            {
              label: 'Aus Server-Bibliothek hinzufügen...',
              icon: 'library',
              action: () => this.openHarCatalog()
            },
            { separator: true },
            {
              label: "Neues Skript in 'recordings'...",
              icon: 'file-plus',
              action: () => this.newItemModal.open('script', this.activeProject.id, folder.id, this.activeProject.engine_type)
            },
            {
              label: 'Neuer Unterordner...',
              icon: 'folder-plus',
              action: () => this.newItemModal.open('folder', this.activeProject.id, folder.id)
            },
            { separator: true },
            {
              label: 'Ordner umbenennen...',
              icon: 'edit-2',
              action: () => this.renameFolder(folder)
            },
            {
              label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
              icon: 'folder-open',
              action: () => this.revealInExplorer({ folderId: folder.id })
            },
            { separator: true },
            {
              label: 'Ordner löschen',
              icon: 'trash-2',
              action: () => this.deleteFolder(folder)
            }
          ]);
          return;
        }

        this.contextMenu.open(e.clientX, e.clientY, [
          {
            label: 'Neues Skript in Ordner...',
            icon: 'file-plus',
            action: () => this.newItemModal.open('script', this.activeProject.id, folder.id, this.activeProject.engine_type)
          },
          {
            label: 'Neuer Flow (.flow.json)...',
            icon: 'workflow',
            action: () => this.newItemModal.open('flow', this.activeProject.id, folder.id)
          },
          {
            label: 'Neue Request-Sammlung (.requests.json)...',
            icon: 'send',
            action: () => this.newItemModal.open('requests', this.activeProject.id, folder.id)
          },
          {
            label: 'Neuer Unterordner...',
            icon: 'folder-plus',
            action: () => this.newItemModal.open('folder', this.activeProject.id, folder.id)
          },
          {
            label: isK6 ? 'k6 .js Datei importieren...' : 'JMeter .jmx importieren...',
            icon: 'upload',
            action: () => {
              this.targetImportFolderId = folder.id;
              const input = this.container.querySelector('#input-import-script-file');
              if (input) {
                input.accept = isK6 ? '.js' : '.jmx,.xml';
                input.value = '';
                input.click();
              }
            }
          },
          {
            label: 'Aus HAR-Datei importieren...',
            icon: 'file-up',
            action: () => {
              this.targetImportFolderId = folder.id;
              const input = this.container.querySelector('#input-import-har-file');
              if (input) {
                input.value = '';
                input.click();
              }
            }
          },
          {
            label: 'Browser-Aufzeichnung...',
            icon: 'video',
            action: () => this.startBrowserRecording(folder.id)
          },
          { separator: true },
          {
            label: 'Ordner umbenennen...',
            icon: 'edit-2',
            action: () => this.renameFolder(folder)
          },
          {
            label: 'Im Datei-Manager anzeigen (Reveal in Finder)',
            icon: 'folder-open',
            action: () => this.revealInExplorer({ folderId: folder.id })
          },
          { separator: true },
          {
            label: 'Ordner löschen',
            icon: 'trash-2',
            action: () => this.deleteFolder(folder)
          }
        ]);
      });
    });

    // 3. Kontextmenü auf leerem Explorer-Hintergrund
    const treeContent = this.container.querySelector('#explorer-tree-content');
    if (treeContent && this.activeProject) {
      treeContent.addEventListener('contextmenu', (e) => {
        if (e.target.closest('.script-node') || e.target.closest('.folder-header') || e.target.closest('.trash-node') || e.target.closest('.trash-section-header')) return;
        e.preventDefault();

        // Im Papierkorb keinen Anlage-Kontext anbieten
        if (this.showingTrash) return;

        const selectedFolder = (this.activeProject?.folders || [])
          .find(folder => folder.id === this.activeFolderId);
        const folderName = (selectedFolder?.name || '').toLowerCase();
        const area = this.activeFolderId === 'flows' || this.activeFolderId === 'requests' || this.activeFolderId === 'assets'
          ? this.activeFolderId
          : (['recordings', 'recipes', 'testdata', 'testdata_local', 'runs', 'runs_local'].includes(folderName)
            ? 'assets'
            : 'scripts');
        this.openSharedObjectMenu(e, {
          kind: 'workspace',
          area,
          folderId: selectedFolder?.id || null
        });
        return;

        this.contextMenu.open(e.clientX, e.clientY, [
          {
            label: "Neues Skript in 'Skripte'...",
            icon: 'file-plus',
            action: () => this.newItemModal.open('script', this.activeProject.id, null, this.activeProject.engine_type)
          },
          {
            label: 'Neuer Ordner...',
            icon: 'folder-plus',
            action: () => this.newItemModal.open('folder', this.activeProject.id, null)
          },
          {
            label: 'Projekt öffnen (workspace.json)',
            icon: 'file-json',
            action: () => window.openWorkspaceManifestInEditor?.(this.activeProject)
          },
          {
            label: 'Projekt im Datei-Manager anzeigen (Reveal in Finder)',
            icon: 'folder-open',
            action: () => this.revealInExplorer()
          },
          { separator: true },
          {
            label: 'Projekt aktualisieren',
            icon: 'refresh-cw',
            action: () => this.reloadProjects()
          }
        ]);
      });
    }
  }
};
