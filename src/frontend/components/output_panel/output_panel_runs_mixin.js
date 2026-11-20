/**
 * output_panel_runs_mixin.js
 * Mixin für OutputPanel (Testrun-Steuerung & 1-VU Stream-Handling).
 *
 * Lokale 1-VU-Validierungsläufe gehen direkt über den lokalen Agenten
 * (agent_client.js), nicht über das Backend. Die SSE-Events haben das
 * gleiche Format wie früher (start, log, call, done, error).
 */
import { runLocalScript, ensureLocalAgent } from '../../services/agent_client.js';
import { computeContentHash, updateScriptValidation } from '../../services/script_validation.js';

export const outputPanelRunsMixin = {
  setActiveProject(project) {
    this.activeProject = project;
    const initialCwd = project?.config_json?.local_disk_path || '';
    this.terminals.forEach(t => {
      if (!t.cwd && initialCwd) t.cwd = initialCwd;
    });
  },

  setActiveScript(script) {
    if (this.activeScript?.id !== script?.id) {
      this.activeScript = script;
      if (this.activeProject && script) {
        this.loadLatestTestrun(this.activeProject, script);
      }
    }
  },

  async loadLatestTestrun(project, script) {
    if (!project || !script) return;
    const token = localStorage.getItem('luprunner_token');
    if (!token) return;

    try {
      const res = await fetch(`/api/v1/execution/latest-testrun/${project.id}/${script.id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.testrun && !this.is1VuRunning) {
          this.vuCalls = data.testrun.traffic || [];
          this.vuSummary = data.testrun.summary || null;
          this.lastTestrunDir = data.testrun.testrun_dir || '';
          if (this.vuCalls.length > 0 && !this.selectedCallIndex) {
            this.selectedCallIndex = 1;
          }
          if (this.activeTab === '1vu') {
            this.render();
          }
        }
      }
    } catch (e) {
      console.warn('Konnte letzten Testrun nicht laden:', e);
    }
  },

  async stop1VuRun() {
    if (!this.is1VuRunning) {
      this.vuLogs.push(`[STOP] Kein laufender Testlauf aktiv.\n`);
      this.render();
      return;
    }

    // Stream abbrechen
    if (this.localRunHandle) {
      try {
        await this.localRunHandle.stop();
      } catch (e) {}
      this.localRunHandle = null;
    }

    this.is1VuRunning = false;
    this.vuLogs.push(`\n⏹ [ABBRUCH] Testlauf manuell durch Benutzer abgebrochen.\n`);
    this.render();
  },

  async start1VuRun(project, script, scriptContent) {
    if (!project || !script) return;
    this.activeProject = project;
    this.activeScript = script;
    this.is1VuRunning = true;
    this.activeTab = '1vu';
    this.isCollapsed = false;
    this.vuLogs = [];
    this.vuCalls = [];
    this.vuSummary = null;
    this.selectedCallIndex = 1;
    this.lastTestrunDir = '';
    this.render();

    // Lokalen Agenten sicherstellen (On-Demand-Start in der Desktop-App).
    const agentReady = await ensureLocalAgent();
    if (!agentReady.ok) {
      this.vuLogs.push(`[FEHLER] Lokaler Agent nicht verfügbar (${agentReady.error || 'unbekannt'}).\n`);
      if (agentReady.needsManualStart) {
        this.vuLogs.push(`Bitte den lokalen Agenten starten: \`python -m src.agent.main\`\n`);
      }
      this.is1VuRunning = false;
      this.vuSubTab = 'console';
      this.render();
      return;
    }
    if (agentReady.started) {
      this.vuLogs.push(`[AGENT] Lokaler Agent wurde automatisch gestartet.\n`);
      this.render();
    }

    const scriptName = script.name || `script_${Date.now()}`;
    const isJmx = scriptName.toLowerCase().endsWith('.jmx');
    const engine = isJmx ? 'jmeter' : 'k6';

    // Skript-Inhalt fuer die spaetere Hash-Berechnung im done-Event speichern
    this.lastRunScriptContent = scriptContent;

    this.localRunHandle = runLocalScript({
      scriptName,
      scriptContent,
      engine,
      vus: 1,
      iterations: 1,
      onEvent: (event) => this.handleStreamEvent(event),
      onError: (err) => {
        this.vuLogs.push(`[FEHLER] ${err.message || err}\n`);
      },
      onDone: () => {
        this.is1VuRunning = false;
        this.localRunHandle = null;
        this.render();
      },
    });
  },

  async handleStreamEvent(event) {
    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    const engineLabel = isJmx ? 'Apache JMeter' : 'k6';

    if (event.type === 'start') {
      this.lastTestrunDir = event.testrun_dir || '';
      this.vuLogs.push(`[START] ${engineLabel} Standalone-Lauf für '${event.script}' gestartet...\n`);
      this.vuLogs.push(`[WORKSPACE] Protokolldaten werden gespeichert in: ${event.testrun_dir}\n`);
      this.render();
    } else if (event.type === 'log') {
      this.vuLogs.push(event.text);
      const scrollEl = this.container?.querySelector('#k6-console-scroll');
      if (scrollEl) {
        const placeholder = scrollEl.querySelector('.tone-neutral-fg-subtle');
        if (placeholder) placeholder.remove();
        const lineDiv = document.createElement('div');
        lineDiv.className = event.is_stderr ? 'tone-warning-fg' : 'tone-neutral-fg-strong';
        lineDiv.textContent = event.text;
        scrollEl.appendChild(lineDiv);
        scrollEl.scrollTop = scrollEl.scrollHeight;
      }
      const logTabBtn = this.container?.querySelector('[data-subtab="console"]');
      if (logTabBtn) {
        logTabBtn.textContent = `${isJmx ? 'JMeter' : 'k6'} Konsole (${this.vuLogs.length} Zeilen)`;
      }
    } else if (event.type === 'call') {
      this.vuCalls.push(event.call);
      if (this.vuCalls.length === 1) {
        this.selectedCallIndex = 1;
      }
      const protoTabBtn = this.container?.querySelector('[data-subtab="protocol"]');
      if (protoTabBtn) {
        protoTabBtn.textContent = `HTTP Protokoll (${this.vuCalls.length})`;
      }
      const mainBadge = this.container?.querySelector('[data-tab="1vu"] span.badge');
      if (mainBadge) {
        mainBadge.textContent = this.vuCalls.length;
      }
      if (this.activeTab === '1vu' && this.vuSubTab === 'protocol') {
        this.updateCallsView();
      }
    } else if (event.type === 'done') {
      this.vuSummary = event.summary;
      this.lastTestrunDir = event.testrun_dir || this.lastTestrunDir;
      const exitOk = event.exit_code === 0;
      this.vuLogs.push(`\n[FERTIG] Testlauf abgeschlossen mit Exit-Code ${event.exit_code}.\n`);
      this.vuLogs.push(`[SAVED] Ergebnisse & Protokolldaten lokal gesichert: ${this.lastTestrunDir}\n`);

      // Validierungs-Metadaten im Skript speichern (lokal, kein Report)
      if (this.activeProject && this.activeScript) {
        try {
          const contentHash = await computeContentHash(this.lastRunScriptContent || '');
          await updateScriptValidation(this.activeProject.id, this.activeScript.id, {
            status: exitOk ? 'success' : 'failed',
            contentHash: exitOk ? contentHash : undefined,
          });
          this.vuLogs.push(`[VALIDIERUNG] Skript-Metadaten aktualisiert (${exitOk ? 'erfolgreich' : 'fehlgeschlagen'}).\n`);
        } catch (e) {
          console.warn('Validierungs-Metadaten konnten nicht gespeichert werden:', e);
        }
      }

      window.dispatchEvent(new CustomEvent('luprunner:testrun_completed', {
        detail: {
          project_id: this.activeProject?.id,
          script_id: this.activeScript?.id,
          script_name: event.summary?.script_name || this.activeScript?.name,
          exit_code: event.exit_code,
          summary: event.summary
        }
      }));

      this.render();
    } else if (event.type === 'error') {
      this.vuLogs.push(`[FEHLER] ${event.message}\n`);
      this.render();
    }
  }
};
