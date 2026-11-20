/** loadtest_save_run.js – Mixin für Speichern, Kapazitätsvorschau und Start des Testlaufs. */
import { getValidationStatusSync } from '../../services/script_validation.js';

export const loadtestSaveRunMixin = {
  async saveScenario() {
    if (!this.activeScenario) return;
    this.isSaving = true;
    this.render();

    try {
      const payload = {
        name: this.activeScenario.name,
        description: this.activeScenario.description,
        test_type: this.activeScenario.test_type,
        workload_type: this.activeScenario.workload_type,
        target_vus: parseInt(this.activeScenario.target_vus, 10) || 100,
        target_tps: parseInt(this.activeScenario.target_tps, 10) || 50,
        duration_minutes: parseInt(this.activeScenario.duration_minutes, 10) || 15,
        startup_duration: this.activeScenario.startup_duration || '2m',
        teardown_duration: this.activeScenario.teardown_duration || '2m',
        stages: this.activeScenario.stages || [],
        scripts_distribution: this.activeScenario.scripts_distribution || [],
        sla_class_ids: this.activeScenario.sla_class_ids || [],
        agent_allocation_mode: this.activeScenario.agent_allocation_mode || 'auto',
        circuit_breaker: this.activeScenario.circuit_breaker
      };

      const projId = this.activeProject?.id;
      const url = projId 
        ? `/api/v1/loadtest/projects/${projId}/scenarios/${this.activeScenario.id}` 
        : `/api/v1/loadtest/scenarios/${this.activeScenario.id}`;

      const res = await fetch(url, {
        method: 'PUT',
        headers: this._getHeaders(),
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const updated = await res.json();
        const idx = this.scenarios.findIndex(s => s.id === updated.id);
        if (idx !== -1) {
          this.scenarios[idx] = updated;
        }
        this.activeScenario = updated;
        await this.fetchCapacityPreview();
      }
    } catch (e) {
      console.error('[Controller] Fehler beim Speichern des Szenarios:', e);
    } finally {
      this.isSaving = false;
      this.render();
    }
  },

  async fetchCapacityPreview() {
    if (!this.activeScenario) return;
    this.isLoadingCapacity = true;

    try {
      const payload = {
        target_vus: parseInt(this.activeScenario.target_vus, 10) || 100,
        duration_minutes: parseInt(this.activeScenario.duration_minutes, 10) || 15,
        workload_type: this.activeScenario.workload_type || 'vus',
        scripts_distribution: this.activeScenario.scripts_distribution || [],
        agent_allocation_mode: this.activeScenario.agent_allocation_mode || 'auto'
      };

      const projId = this.activeProject?.id || (this.scenarios[0] && this.scenarios[0].project_id);
      if (!projId) {
        this.isLoadingCapacity = false;
        return;
      }

      const res = await fetch(`/api/v1/loadtest/projects/${projId}/capacity-preview`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        this.capacityPreview = await res.json();
      }
    } catch (e) {
      console.error('[Controller] Fehler bei Kapazitätsberechnung:', e);
    } finally {
      this.isLoadingCapacity = false;
      this.render();
    }
  },

  async startTestRun() {
    if (!this.activeScenario) return;
    const scen = this.activeScenario;
    const scriptsCount = (scen.scripts_distribution || []).length;

    if (scriptsCount === 0) {
      alert('Bitte wählen Sie im Tab "3. Workload & Skript-Mix" mindestens ein Skript für diesen Lasttest aus.');
      this.activeTab = 'scripts';
      this.render();
      return;
    }

    // Validierungs-Check: Unvalidierte Skripte warnen
    const unvalidated = [];
    for (const dist of (scen.scripts_distribution || [])) {
      const script = (this.scripts || []).find(s => s.id === dist.script_id);
      if (!script) continue;
      const v = getValidationStatusSync(script);
      if (!v.validated) {
        unvalidated.push({ name: script.name, status: v.status });
      }
    }

    if (unvalidated.length > 0) {
      const names = unvalidated.map(u => `• ${u.name} (${u.status === 'failed' ? 'letzter Lauf fehlgeschlagen' : u.status === 'stale' ? 'Inhalt seit dem Lauf geändert' : 'noch nicht lokal validiert'})`).join('\n');
      const proceed = confirm(
        `⚠️ Nicht validierte Skripte im Mix:\n\n${names}\n\n` +
        `Diese Skripte sollten vor einem Cluster-Lauf lokal mit 1 VU validiert werden.\n\n` +
        `Trotzdem fortfahren?`
      );
      if (!proceed) return;
    }

    const confirmMsg = `Lasttest-Lauf vorbereiten und ausführen:\n\n` +
      `• Szenario: ${scen.name}\n` +
      `• Test-Muster: ${scen.test_type.toUpperCase()}\n` +
      `• Lastziel: ${scen.target_vus} ${scen.workload_type === 'tps' ? 'TPS' : 'VUs'}\n` +
      `• Geplante Dauer: ${scen.duration_minutes} Minuten\n` +
      `• Skripte im Mix: ${scriptsCount}\n\n` +
      `Möchten Sie den Lasttest jetzt auf dem Cluster starten? (Produktiv-DB :6380 wird vorab aufbereitet)`;

    if (!confirm(confirmMsg)) {
      return;
    }

    this.isRunning = true;
    this.render();

    // Event für Output Panel & App triggern
    window.dispatchEvent(new CustomEvent('loadtest:start-execution', {
      detail: {
        scenario: this.activeScenario,
        capacityPreview: this.capacityPreview,
        project: this.activeProject
      }
    }));

    setTimeout(() => {
      this.isRunning = false;
      this.render();
    }, 1500);
  }
};
