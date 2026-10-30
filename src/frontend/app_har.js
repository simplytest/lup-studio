/** HAR-Studio- und Recorder-Mixin der App-Klasse. */
export const appHarMixin = {
  async openHarStudio(project, script, existingRecipe = null, targetScript = null) {
    const proj = project || this.activeProject;
    const scr = script || this.activeScript;
    if (!proj || !scr) {
      alert('Bitte wähle zuerst ein Projekt und Skript aus.');
      return;
    }
    this.activeProject = proj;

    if (targetScript && !targetScript.content && targetScript.id) {
      const token = localStorage.getItem('luprunner_token');
      try {
        const res = await fetch(`/api/v1/projects/${proj.id}/scripts/${targetScript.id}`, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        });
        if (res.ok) {
          const full = await res.json();
          targetScript.content = full.content || '';
        }
      } catch (e) {
        console.error('Failed to load targetScript content for HAR studio:', e);
      }
    }

    this.tabBar.openHarStudioTab(scr, existingRecipe, targetScript);
  },

  async handleHarScriptGenerated(updatedScript) {
    if (!updatedScript) return;

    if (this.activeProject) {
      try {
        const token = localStorage.getItem('luprunner_token');
        let res;

        if (updatedScript.id) {
          // Bereits persistiertes Skript aktualisieren
          res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${updatedScript.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              name: updatedScript.name,
              folder_id: updatedScript.folder_id || null,
              content: updatedScript.content,
              script_options_json: {
                target_engine: updatedScript.target_engine || 'k6_http',
                display_name: updatedScript.name,
                har_recipe: updatedScript.har_recipe
              }
            })
          });
        } else {
          // Prüfen ob bereits ein Skript gleichen Namens existiert
          const existing = this.activeProject.scripts?.find(s => 
            s.name === updatedScript.name && String(s.folder_id || '') === String(updatedScript.folder_id || '')
          );

          if (existing) {
            res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${existing.id}`, {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                name: updatedScript.name,
                folder_id: updatedScript.folder_id || null,
                content: updatedScript.content,
                script_options_json: {
                  target_engine: updatedScript.target_engine || 'k6_http',
                  display_name: updatedScript.name,
                  har_recipe: updatedScript.har_recipe
                }
              })
            });
          } else {
            res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                name: updatedScript.name,
                folder_id: updatedScript.folder_id || null,
                content: updatedScript.content,
                script_options_json: {
                  target_engine: updatedScript.target_engine || 'k6_http',
                  display_name: updatedScript.name,
                  har_recipe: updatedScript.har_recipe
                }
              })
            });
          }
        }

        if (res && !res.ok && res.status === 400) {
          // Falls die Datei bereits existiert: Hole das Projekt neu und aktualisiere per PUT
          const allRes = await fetch(`/api/v1/projects/${this.activeProject.id}`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (allRes.ok) {
            const projData = await allRes.json();
            const existingScript = projData.scripts?.find(s => s.name === updatedScript.name);
            if (existingScript) {
              res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts/${existingScript.id}`, {
                method: 'PUT',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                  name: updatedScript.name,
                  folder_id: updatedScript.folder_id || null,
                  content: updatedScript.content,
                  script_options_json: {
                    target_engine: updatedScript.target_engine || 'k6_http',
                    display_name: updatedScript.name,
                    har_recipe: updatedScript.har_recipe
                  }
                })
              });
            }
          }
        }

        if (res && res.ok) {
          const saved = await res.json();
          updatedScript = saved;
        }
      } catch (err) {
        console.error('Fehler beim Speichern des generierten Skripts:', err);
      }
    }

    this.activeScript = updatedScript;

    // 0. HAR Studio View über das gespeicherte Skript und Rezept informieren
    if (this.harStudioView) {
      this.harStudioView.activeEditingTargetScript = updatedScript;
      if (updatedScript.script_options_json?.har_recipe) {
        this.harStudioView.existingRecipe = updatedScript.script_options_json.har_recipe;
      }
    }

    // 1. Aktualisiere zugehöriges Skript im Tab falls vorhanden
    let codeTab = this.tabBar.tabs.find(t => String(t.id) === String(updatedScript.id));
    if (codeTab) {
      codeTab.script = updatedScript;
      codeTab.content = updatedScript.content;
      codeTab.isDirty = false;
    }

    // 2. Auch im HAR Studio Tab aktualisieren
    let harTab = this.tabBar.tabs.find(t => t.type === 'har_studio');
    if (harTab) {
      harTab.targetScript = updatedScript;
      if (updatedScript.script_options_json?.har_recipe) {
        harTab.existingRecipe = updatedScript.script_options_json.har_recipe;
      }
    }

    this.tabBar.render();

    // 3. Monaco Editor Inhalt aktualisieren
    if (this.editor) {
      this.editor.setContent(updatedScript.content || '', updatedScript.name);
    }

    // 4. Explorer-Baum synchronisieren damit das neue Skript im Ordner erscheint
    if (this.explorer) {
      await this.explorer.loadProjects();
      if (this.explorer.activeProject) {
        this.activeProject = this.explorer.activeProject;
      }
    }

    // 5. Code-Editor Tab für das generierte Skript aktivieren
    this.tabBar.openTab(updatedScript);

    const versionStr = updatedScript.version ? ` (v${updatedScript.version})` : '';
    const isJmx = (updatedScript.name || '').endsWith('.jmx');
    const label = isJmx ? 'Apache JMeter Testplan' : 'k6-Skript';
    if (this.outputPanel) {
      this.outputPanel.addSystemLog(`✨ ${label} '${updatedScript.name}' über HAR Studio neu generiert & gespeichert${versionStr}.`);
    }
    if (this.appHeader) {
      this.appHeader.showMessage(`${label} '${updatedScript.name}' generiert & gespeichert`, 'success');
    }
    console.log(`✨ ${label} '${updatedScript.name}' über HAR Studio erfolgreich generiert.`);
  },

  openRecorderTab(project = null, folderId = null) {
    const proj = project || this.activeProject;
    if (!proj) {
      alert('Bitte zuerst ein Projekt im Explorer auswählen.');
      return;
    }
    this.tabBar.openRecorderTab(proj, folderId);
  },

  openRecordingWizard(project = null, script = null) {
    const proj = project || this.activeProject;
    if (!proj) {
      alert('Bitte zuerst ein Projekt im Explorer auswählen.');
      return;
    }
    this.activeProject = proj;
    this.tabBar.openRecordingWizardTab(proj, script);
  },

  async handleRecorderScriptCreated(newScriptData) {
    if (!this.activeProject) return;
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      let scriptName = (newScriptData.name || 'user_flow_k6.js').trim();
      const folderId = newScriptData.folder_id || null;

      // Auto-Deduplizierung falls Skriptname im Ordner/Projekt bereits existiert
      const existingScripts = (this.activeProject.scripts || []).filter(s => (s.folder_id || null) === folderId);
      if (existingScripts.some(s => (s.name || '').toLowerCase() === scriptName.toLowerCase())) {
        const dotIdx = scriptName.lastIndexOf('.');
        const prefix = dotIdx !== -1 ? scriptName.substring(0, dotIdx) : scriptName;
        const ext = dotIdx !== -1 ? scriptName.substring(dotIdx) : '';
        let counter = 2;
        while (existingScripts.some(s => (s.name || '').toLowerCase() === `${prefix} (${counter})${ext}`.toLowerCase())) {
          counter++;
        }
        scriptName = `${prefix} (${counter})${ext}`;
      }

      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/scripts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: scriptName,
          folder_id: folderId,
          content: newScriptData.content,
          raw_har_content: newScriptData.raw_har_content || null,
          raw_events_json: newScriptData.raw_events_json || null,
          script_options_json: newScriptData.script_options_json || {}
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errMsg = errData.detail || 'Fehler beim Speichern des aufgezeichneten Skripts.';
        if (this.appHeader) {
          this.appHeader.showMessage(errMsg, 'error', 6000);
        } else {
          alert(errMsg);
        }
        return;
      }

      const createdScript = await res.json();
      // Projekt-Dateibaum neu laden
      await this.explorer.loadProjects();
      if (this.explorer.activeProject) {
        this.activeProject = this.explorer.activeProject;
      }

      // Direkt im HAR Studio öffnen zur Konfiguration & Filterung vor Skript-Generierung
      this.openHarStudio(this.activeProject, createdScript);

      // Recorder-Tab schließen (ohne fälschlicherweise einen alten Tab zwischenzeitlich zu aktivieren)
      this.tabBar.closeTab('recorder_tab', false);

      if (this.appHeader) {
        this.appHeader.showMessage(`Aufnahme abgeschlossen! Konfiguriere das Szenario im HAR Studio (${createdScript.name})`, 'success', 5000);
      }
    } catch (err) {
      console.error('Fehler beim Speichern des aufgezeichneten Skripts:', err);
      if (this.appHeader) {
        this.appHeader.showMessage(`Fehler beim Speichern: ${err.message}`, 'error', 5000);
      }
    }
  },
};
