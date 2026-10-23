/** Git-, Such- und Cluster-Mixin der App-Klasse. */
export const appGitSearchMixin = {
  async handleGitDiffSelect({ path, staged }) {
    const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]);
    if (!project || !path) return;

    try {
      const token = localStorage.getItem('luprunner_token');
      const url = `/api/v1/projects/${project.id}/git/diff?path=${encodeURIComponent(path)}&staged=${staged ? 'true' : 'false'}`;
      const res = await fetch(url, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const data = await res.json();
        this.tabBar.openDiffTab(path, staged, data.old_content, data.new_content);
      }
    } catch (e) {
      console.error('Fehler beim Abrufen des Diffs:', e);
    }
  },

  handleOpenGitLog() {
    if (this.outputPanel) {
      const project = this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]) || null;
      if (project) this.outputPanel.setActiveProject(project);
      this.outputPanel.openGitTab();
    }
  },

  async handleSearchMatchSelect({ scriptId, entityId, entityType = 'script', fileName, relativePath, lineNumber, column, matchLength, project }) {
    const proj = project || this.activeProject || this.explorer?.activeProject || (this.explorer?.projects && this.explorer.projects[0]);

    // 1. Navigation zu Testdaten
    if (entityType === 'testdata') {
      if (this.activityBar) {
        this.activityBar.setActive('datapools', this.activityBarContainer);
      }
      return;
    }

    // 2. Navigation zu Lasttest-Szenarien
    if (entityType === 'scenario') {
      if (this.activityBar) {
        this.activityBar.setActive('controller', this.activityBarContainer);
      }
      return;
    }

    // 3. Navigation zu SLAs & Backlog
    if (entityType === 'sla' || entityType === 'backlog') {
      if (this.activityBar) {
        this.activityBar.setActive('backlog', this.activityBarContainer);
      }
      return;
    }

    // 4. Skript im Monaco Editor öffnen und zur Zeile navigieren
    let script = null;

    if (proj) {
      if (scriptId) {
        // Skript aus Projekt suchen oder laden
        const findInList = (list) => (list || []).find(s => s.id === scriptId);
        script = findInList(proj.scripts);
        if (!script && proj.folders) {
          const searchFolders = (folders) => {
            for (const f of (folders || [])) {
              const found = findInList(f.scripts);
              if (found) return found;
              const sub = searchFolders(f.subfolders);
              if (sub) return sub;
            }
            return null;
          };
          script = searchFolders(proj.folders);
        }

        if (!script) {
          try {
            const token = localStorage.getItem('luprunner_token');
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
            const res = await fetch(`/api/v1/projects/${proj.id}/scripts/${scriptId}`, { headers });
            if (res.ok) {
              script = await res.json();
            }
          } catch (e) {
            console.error('[Search] Fehler beim Nachladen des Skripts:', e);
          }
        }
      } else if (fileName) {
        script = (proj.scripts || []).find(s => s.name === fileName);
      }
    }

    if (script) {
      this.handleScriptSelect(script, proj);

      // Zentralen Editor anzeigen
      if (this.harStudioContainer) this.harStudioContainer.classList.add('hidden');
      if (this.recorderContainer) this.recorderContainer.classList.add('hidden');
      if (this.backlogContainer) this.backlogContainer.classList.add('hidden');
      if (this.clusterMonitorContainer) this.clusterMonitorContainer.classList.add('hidden');
      if (this.datapoolsContainer) this.datapoolsContainer.classList.add('hidden');
      if (this.controllerContainer) this.controllerContainer.classList.add('hidden');
      if (this.editorContainer) this.editorContainer.classList.remove('hidden');

      // Nach kurzer Render-Pause zu Zeile springen und Treffer markieren
      setTimeout(() => {
        if (this.editor) {
          this.editor.goToLine(lineNumber, column, matchLength);
        }
      }, 80);
    }
  },

  calculateAgentCounts(agents) {
    let ready = 0;
    let busy = 0;
    let offline = 0;
    let standby = 0;

    for (const a of agents || []) {
      if (a.is_disabled || a.status === 'DISABLED') {
        standby++;
      } else if (!a.is_online || a.status === 'OFFLINE') {
        offline++;
      } else if (a.active_run_id || a.status === 'RUNNING' || a.status === 'BUSY') {
        busy++;
      } else {
        ready++;
      }
    }
    return { ready, busy, offline, standby };
  },

  updateStatusBarAgents(agents) {
    if (this.statusBar) {
      const counts = this.calculateAgentCounts(agents);
      this.statusBar.setAgentStatus(counts);
    }
  },

  startClusterPolling() {
    const fetchStatus = async () => {
      try {
        const token = localStorage.getItem('luprunner_token');
        const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
        const res = await fetch('/api/v1/cluster/agents', { headers });
        if (res.ok) {
          const agents = await res.json();
          this.updateStatusBarAgents(agents);
        }
      } catch (e) {
        // Stiller Fehler bei temporären Netzwerkunterbrechungen
      }
    };

    fetchStatus();
    setInterval(fetchStatus, 5000);
  },
};
