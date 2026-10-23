/** loadtest_release.js – Mixin für Release-Synchronisation und Release-Erstellung. */

export const loadtestReleaseMixin = {
  _syncScriptsFromRelease() {
    const activeRelease = (this.releases || []).find(r => r.id === this.selectedReleaseId) || this.releases[0];
    if (!activeRelease) {
      this.scripts = [];
      return;
    }
    this.selectedReleaseId = activeRelease.id;
    const snapScripts = activeRelease.snapshot_json?.scripts || [];
    this.scripts = snapScripts.map(sc => ({
      id: sc.id,
      name: sc.name,
      folder_id: sc.folder_id,
      folder_name: sc.folder_name || 'Skripte',
      subfolder: sc.folder_name || 'Skripte',
      version: sc.version || 1,
      content: sc.content,
      script_options_json: sc.script_options_json || {}
    }));

    // Szenarien von verwaisten/gelöschten Skript-Referenzen bereinigen
    const validScriptIds = new Set(this.scripts.map(s => s.id));
    this.scenarios.forEach(scen => {
      if (scen.scripts_distribution && Array.isArray(scen.scripts_distribution)) {
        scen.scripts_distribution = scen.scripts_distribution.filter(d => validScriptIds.has(d.script_id));
      }
    });
  },

  async promptCreateRelease() {
    if (!this.activeProject) return;
    const nextVer = this.releases && this.releases.length > 0 ? `v1.${this.releases.length}.0` : 'v1.0.0';
    const version = prompt(`Release-Version für '${this.activeProject.name}' eingeben (z. B. ${nextVer}):`, nextVer);
    if (!version || version.trim() === '') return;
    const notes = prompt(`Optional: Release-Notizen für ${version.trim()}:`, 'Produktionsfreigabe Lasttest');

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
      this.selectedReleaseId = release.id;
      await this.loadData();
      alert(`✅ Release '${release.version}' erfolgreich in PostgreSQL freigegeben!\n${release.scripts_count} fertige Skripte stehen jetzt für Lasttests zur Verfügung.`);
    } catch (err) {
      console.error('Fehler beim Erstellen des Releases:', err);
      alert(`❌ Fehler bei der Freigabe: ${err.message}`);
    }
  }
};
