/**
 * output_panel_runs_mixin.js
 * Mixin für OutputPanel (Testrun-Steuerung & 1-VU Stream-Handling). Reines Code-Refactoring.
 */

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

    // 1. Browser-Stream via AbortController sofort unterbrechen
    if (this.abortController) {
      try {
        this.abortController.abort();
      } catch (e) {}
      this.abortController = null;
    }

    // 2. k6 Prozess im Backend sofort beenden
    if (this.activeProject && this.activeScript) {
      const token = localStorage.getItem('luprunner_token');
      try {
        await fetch(`/api/v1/execution/stop/${this.activeProject.id}/${this.activeScript.id}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          }
        });
      } catch (e) {
        console.warn('Backend Stop Fehler:', e);
      }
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

    this.abortController = new AbortController();
    const token = localStorage.getItem('luprunner_token');
    try {
      const response = await fetch(`/api/v1/execution/run-stream/${project.id}/${script.id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ content: scriptContent }),
        signal: this.abortController.signal
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ detail: 'HTTP ' + response.status }));
        this.vuLogs.push(`[ERROR] Start fehlgeschlagen (${response.status}): ${err.detail || 'Unbekannter Fehler'}\n`);
        this.is1VuRunning = false;
        this.vuSubTab = 'console';
        this.render();
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';

        for (const block of blocks) {
          const trimmed = block.trim();
          if (trimmed.startsWith('data: ')) {
            try {
              const eventData = JSON.parse(trimmed.substring(6));
              this.handleStreamEvent(eventData);
            } catch (e) {
              console.error('SSE Parse Error:', e);
            }
          }
        }
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        // Gewollter Abbruch durch Benutzer
        return;
      }
      this.vuLogs.push(`[ERROR] Verbindungsfehler: ${err.message}\n`);
      this.vuSubTab = 'console';
    } finally {
      this.abortController = null;
      this.is1VuRunning = false;
      this.render();
    }
  },

  handleStreamEvent(event) {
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
      this.vuLogs.push(`\n[FERTIG] Testlauf abgeschlossen mit Exit-Code ${event.exit_code}.\n`);
      this.vuLogs.push(`[SAVED] Ergebnisse & Protokolldaten lokal gesichert: ${this.lastTestrunDir}\n`);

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
