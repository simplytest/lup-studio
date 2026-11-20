/** Explorer-Mixin: Kontextmenüs für Skripte, Ordner und Baum-Hintergrund. */
export const explorerContextMenuMixin = {
  bindContextMenus() {
    // 0. Kontextmenü auf Papierkorb-Einträgen (Wiederherstellen / Endgültig löschen)
    this.container.querySelectorAll('.trash-node').forEach(node => {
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
