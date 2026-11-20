/**
 * output_panel_events_mixin.js
 * Mixin für OutputPanel (zentrale Event-Bindung). Reines Code-Refactoring.
 */

import { logService } from '../../services/log_service.js';

export const outputPanelEventsMixin = {
  bindEvents() {
    // 1. Splitter Drag Handling
    const splitter = this.container.querySelector('#panel-splitter');
    if (splitter) {
      let isDragging = false;
      let startY = 0;
      let startHeight = this.height;

      const onMouseMove = (e) => {
        if (!isDragging) return;
        this.isMaximized = false;
        const delta = startY - e.clientY;
        const newH = Math.max(90, Math.min(window.innerHeight - 150, startHeight + delta));
        this.height = newH;
        const wrap = this.container.querySelector('#bottom-panel-wrap');
        if (wrap && !this.isCollapsed) wrap.style.height = `${newH}px`;
      };

      const onMouseUp = () => {
        if (isDragging) {
          isDragging = false;
          splitter.classList.remove('tone-primary-solid');
          document.body.style.cursor = '';
          localStorage.setItem('luprunner_panel_height', this.height);
          window.dispatchEvent(new Event('resize'));
        }
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };

      splitter.addEventListener('mousedown', (e) => {
        isDragging = true;
        startY = e.clientY;
        startHeight = this.height;
        document.body.style.cursor = 'ns-resize';
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        e.preventDefault();
      });
    }

    // 2. Tab Navigation (1-VU, Git, Telemetry, Terminals)
    this.container.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        if (e.target.closest('.btn-close-term')) return;
        const tab = btn.getAttribute('data-tab');
        this.activeTab = tab;
        if (tab === 'git') {
          this.loadGitLog();
        } else if (tab === 'runs') {
          this.loadRunsFilterOptions();
          this.loadRuns();
        }
        this.render();
      });
    });

    // 3. Subtab Navigation im 1-VU Tab
    this.container.querySelectorAll('[data-subtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.vuSubTab = btn.getAttribute('data-subtab');
        this.render();
      });
    });

    // 4. Klick auf einzelnen HTTP-Call
    this.container.querySelectorAll('.call-row').forEach(row => {
      row.addEventListener('click', () => {
        const idx = parseInt(row.getAttribute('data-call-idx'), 10);
        this.selectedCallIndex = idx;
        this.render();
      });
    });

    // 4b. Horizontal Splitter für Protokoll-Spalten (Aufrufe vs. Inspector)
    const protoSplitter = this.container.querySelector('#proto-col-splitter');
    if (protoSplitter) {
      let isDraggingCol = false;
      let startX = 0;
      let startW = this.protoListWidth;

      const onColMouseMove = (e) => {
        if (!isDraggingCol) return;
        const delta = e.clientX - startX;
        const minW = 180;
        const maxW = Math.max(300, window.innerWidth - 300);
        const newW = Math.max(minW, Math.min(maxW, startW + delta));
        this.protoListWidth = newW;
        const colEl = this.container.querySelector('#proto-calls-col');
        if (colEl) colEl.style.width = `${newW}px`;
      };

      const onColMouseUp = () => {
        if (isDraggingCol) {
          isDraggingCol = false;
          protoSplitter.classList.remove('dragging');
          document.body.style.cursor = '';
          document.body.classList.remove('select-none');
          localStorage.setItem('luprunner_proto_list_width', this.protoListWidth);
        }
        document.removeEventListener('mousemove', onColMouseMove);
        document.removeEventListener('mouseup', onColMouseUp);
      };

      protoSplitter.addEventListener('mousedown', (e) => {
        isDraggingCol = true;
        startX = e.clientX;
        startW = this.protoListWidth;
        protoSplitter.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.classList.add('select-none');
        document.addEventListener('mousemove', onColMouseMove);
        document.addEventListener('mouseup', onColMouseUp);
        e.preventDefault();
      });
    }

    // 4c. Call Inspector Haupt-Tabs (Request vs. Response)
    this.container.querySelectorAll('[data-call-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.callDetailTab = btn.getAttribute('data-call-tab');
        this.render();
      });
    });

    // 4d. Request Sub-Tabs (Headers / Cookies / Body)
    this.container.querySelectorAll('[data-req-subtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.reqSubTab = btn.getAttribute('data-req-subtab');
        this.render();
      });
    });

    // 4e. Response Sub-Tabs (Preview / Headers / Cookies)
    this.container.querySelectorAll('[data-res-subtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.resSubTab = btn.getAttribute('data-res-subtab');
        this.render();
      });
    });

    // 4f. Suche in Response
    const respSearchInput = this.container.querySelector('#resp-search-input');
    if (respSearchInput) {
      respSearchInput.addEventListener('input', (e) => {
        this.responseSearchQuery = e.target.value.trim();
        this.render();
        const reInput = this.container.querySelector('#resp-search-input');
        if (reInput) {
          reInput.focus();
          const len = reInput.value.length;
          reInput.setSelectionRange(len, len);
        }
      });
    }

    const clearSearchBtn = this.container.querySelector('#btn-clear-resp-search');
    if (clearSearchBtn) {
      clearSearchBtn.addEventListener('click', () => {
        this.responseSearchQuery = '';
        this.render();
      });
    }

    // 4g. Kopieren-Buttons
    this.container.querySelectorAll('.btn-copy-content').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const text = btn.getAttribute('data-copy-text');
        if (text) {
          try {
            await navigator.clipboard.writeText(text);
            const origHtml = btn.innerHTML;
            btn.innerHTML = '<i data-lucide="check" class="w-3 h-3 tone-success-fg"></i><span class="tone-success-fg">Kopiert!</span>';
            if (window.lucide) window.lucide.createIcons();
            setTimeout(() => {
              btn.innerHTML = origHtml;
              if (window.lucide) window.lucide.createIcons();
            }, 1200);
          } catch (err) {
            console.warn('Kopieren fehlgeschlagen:', err);
          }
        }
      });
    });

    // 4h. Response Preview Modus (Code vs. Gerendertes HTML)
    const modeCodeBtn = this.container.querySelector('#btn-preview-mode-code');
    if (modeCodeBtn) {
      modeCodeBtn.onclick = () => {
        this.previewMode = 'code';
        this.render();
      };
    }

    const modeRenderedBtn = this.container.querySelector('#btn-preview-mode-rendered');
    if (modeRenderedBtn) {
      modeRenderedBtn.onclick = () => {
        this.previewMode = 'rendered';
        this.render();
      };
    }

    // Set srcdoc auf sicherem sandboxed iframe
    const renderedFrame = this.container.querySelector('#resp-rendered-frame');
    if (renderedFrame && (this.currentPreviewHtml || this.currentResponseRawBody)) {
      renderedFrame.srcdoc = this.currentPreviewHtml || this.currentResponseRawBody;
    }

    // 4i. Direkte Body-Kopierbuttons (ohne Attribut-Längenlimit)
    const copyRespBtn = this.container.querySelector('#btn-copy-resp-body');
    if (copyRespBtn) {
      copyRespBtn.onclick = async () => {
        if (this.currentResponseRawBody) {
          try {
            await navigator.clipboard.writeText(this.currentResponseRawBody);
            const orig = copyRespBtn.innerHTML;
            copyRespBtn.innerHTML = '<i data-lucide="check" class="w-3 h-3 tone-success-fg"></i><span class="tone-success-fg">Kopiert!</span>';
            if (window.lucide) window.lucide.createIcons();
            setTimeout(() => {
              copyRespBtn.innerHTML = orig;
              if (window.lucide) window.lucide.createIcons();
            }, 1200);
          } catch (e) {}
        }
      };
    }

    const copyReqBtn = this.container.querySelector('#btn-copy-req-body');
    if (copyReqBtn) {
      copyReqBtn.onclick = async () => {
        if (this.currentRequestRawBody) {
          try {
            await navigator.clipboard.writeText(this.currentRequestRawBody);
            const orig = copyReqBtn.innerHTML;
            copyReqBtn.innerHTML = '<i data-lucide="check" class="w-3 h-3 tone-success-fg"></i><span class="tone-success-fg">Kopiert!</span>';
            if (window.lucide) window.lucide.createIcons();
            setTimeout(() => {
              copyReqBtn.innerHTML = orig;
              if (window.lucide) window.lucide.createIcons();
            }, 1200);
          } catch (e) {}
        }
      };
    }

    // 4h. Gespeicherte Testrun-Dateien per Klick im Editor oben öffnen
    this.container.querySelectorAll('.btn-open-testrun-file').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        const filename = btn.getAttribute('data-file');
        if (!filename || !this.activeProject || !this.activeScript) return;
        if (window.openTestrunFileInEditor) {
          await window.openTestrunFileInEditor(this.activeProject, this.activeScript, filename);
        }
      });
    });

    // 5. Plus: Neues Terminal öffnen
    const addBtn = this.container.querySelector('#btn-add-terminal');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        this.terminalCounter++;
        const newId = `term-${this.terminalCounter}`;
        this.terminals.push({
          id: newId,
          name: `Terminal ${this.terminalCounter}`,
          cwd: this.activeProject?.config_json?.local_disk_path || '',
          logs: [],
          cmdHistory: [],
          historyIdx: -1
        });
        this.activeTab = newId;
        this.render();
      });
    }

    // 6. Terminal Tab schließen (x)
    this.container.querySelectorAll('.btn-close-term').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const termId = btn.getAttribute('data-term-id');
        this.terminals = this.terminals.filter(t => t.id !== termId);
        if (this.activeTab === termId) {
          this.activeTab = this.terminals.length > 0 ? this.terminals[this.terminals.length - 1].id : '1vu';
        }
        this.render();
      });
    });

    // 7. Panel Ein-/Ausklappen, Maximieren & Schließen
    const toggleBtn = this.container.querySelector('#btn-toggle-panel');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (this.isMaximized) {
          this.isMaximized = false;
          this.isCollapsed = true;
        } else {
          this.isCollapsed = !this.isCollapsed;
        }
        this.render();
        window.dispatchEvent(new Event('resize'));
      });
    }

    const maxBtn = this.container.querySelector('#btn-maximize-panel');
    if (maxBtn) {
      maxBtn.addEventListener('click', () => {
        if (this.isCollapsed) {
          this.isCollapsed = false;
          this.isMaximized = true;
        } else {
          this.isMaximized = !this.isMaximized;
        }
        this.render();
        window.dispatchEvent(new Event('resize'));
      });
    }

    const closeBtn = this.container.querySelector('#btn-close-panel');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.isCollapsed = true;
        this.isMaximized = false;
        this.render();
        window.dispatchEvent(new Event('resize'));
      });
    }

    // 8. Terminal Input Handler
    const scrollArea = this.container.querySelector('#terminal-scroll-area');
    const input = this.container.querySelector('#term-cmd-input');
    if (scrollArea && input) {
      scrollArea.addEventListener('click', () => {
        if (!window.getSelection().toString()) {
          input.focus();
        }
      });
      setTimeout(() => {
        input.focus();
        scrollArea.scrollTop = scrollArea.scrollHeight;
      }, 40);
    }

    if (input) {
      input.addEventListener('keydown', async (e) => {
        const term = this.terminals.find(t => t.id === this.activeTab);
        if (!term) return;

        if (e.key === 'Enter') {
          const cmd = input.value.trim();
          input.value = '';
          if (!cmd) return;

          term.cmdHistory.push(cmd);
          term.historyIdx = term.cmdHistory.length;
          term.logs.push({ type: 'cmd', text: `$ ${cmd}` });
          await this.executeCommand(cmd, term);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (term.cmdHistory.length > 0) {
            if (term.historyIdx > 0) term.historyIdx--;
            input.value = term.cmdHistory[term.historyIdx] || '';
          }
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (term.historyIdx < term.cmdHistory.length - 1) {
            term.historyIdx++;
            input.value = term.cmdHistory[term.historyIdx] || '';
          } else {
            term.historyIdx = term.cmdHistory.length;
            input.value = '';
          }
        }
      });
    }

    // Terminal Target Switcher (Lokal vs Agent)
    this.container.querySelectorAll('.btn-term-target-switch').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-target');
        if (target === 'agent' && !this.selectedAgent) {
          if (window.luprunnerNotify) {
            window.luprunnerNotify('Wähle zuerst im Cluster Monitor einen Agenten aus', 'warning', 2500);
          }
          return;
        }
        this.termTargetMode = target;
        this.render();
      });
    });

    // Quick Command Chips für Terminal
    this.container.querySelectorAll('.btn-quick-terminal-cmd').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cmd = btn.getAttribute('data-cmd');
        const term = this.terminals.find(t => t.id === this.activeTab);
        if (!cmd || !term) return;
        term.cmdHistory.push(cmd);
        term.historyIdx = term.cmdHistory.length;
        term.logs.push({ type: 'cmd', text: `$ ${cmd}` });
        await this.executeCommand(cmd, term);
      });
    });

    // 9. Clear Button
    const clearBtn = this.container.querySelector('#btn-clear-terminal');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (this.activeTab === '1vu') {
          this.vuLogs = [];
          this.vuCalls = [];
          this.vuSummary = null;
        } else if (this.activeTab === 'logs') {
          if (this.logTargetMode === 'agent') {
            this.agentLogs = [];
          } else {
            logService.clearLogs();
          }
        } else if (this.activeTab.startsWith('term-')) {
          const term = this.terminals.find(t => t.id === this.activeTab);
          if (term) term.logs = [];
        }
        this.render();
      });
    }

    // 10. Logs Tab Events
    if (this.activeTab === 'logs') {
      // Log Target Switcher (Lokal vs Agent)
      this.container.querySelectorAll('.btn-log-target-switch').forEach(btn => {
        btn.addEventListener('click', () => {
          const target = btn.getAttribute('data-target');
          if (target === 'agent' && !this.selectedAgent) {
            if (window.luprunnerNotify) {
              window.luprunnerNotify('Wähle zuerst im Cluster Monitor einen Agenten aus', 'warning', 2500);
            }
            return;
          }
          this.logTargetMode = target;
          if (this.logTargetMode === 'agent' && this.selectedAgent?.id) {
            this.fetchAgentLogs(this.selectedAgent.id);
          } else {
            this.stopAgentLogAutoRefresh();
          }
          this.render();
        });
      });

      // Agent Log Aktionen
      this.container.querySelector('#btn-refresh-agent-panel-logs')?.addEventListener('click', () => {
        if (this.selectedAgent?.id) {
          this.fetchAgentLogs(this.selectedAgent.id);
        }
      });

      const autoRefreshCb = this.container.querySelector('#checkbox-agent-panel-autorefresh');
      if (autoRefreshCb) {
        autoRefreshCb.addEventListener('change', (e) => {
          this.agentLogAutoRefresh = e.target.checked;
          if (this.agentLogAutoRefresh && this.selectedAgent?.id) {
            this.startAgentLogAutoRefresh(this.selectedAgent.id);
          } else {
            this.stopAgentLogAutoRefresh();
          }
        });
      }

      // Stop Button für aktiven Run auf Agent
      this.container.querySelector('#btn-stop-agent-run-panel')?.addEventListener('click', async (e) => {
        const agentId = e.currentTarget.getAttribute('data-agent-id');
        if (!agentId) return;
        try {
          const token = localStorage.getItem('luprunner_token');
          const res = await fetch(`/api/v1/cluster/agents/${agentId}/stop`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            if (window.luprunnerNotify) window.luprunnerNotify('Lastlauf auf Agent gestoppt', 'info', 2000);
            this.fetchAgentLogs(agentId);
          }
        } catch (err) {
          console.error('Failed to stop agent run:', err);
        }
      });

      // Persistierte Datei-Log-Quelle (Frontend/Agent/Backend/Executor)
      this.container.querySelector('#log-source-select')?.addEventListener('change', (e) => {
        this.setLogFileSource(e.target.value);
      });

      this.container.querySelector('#btn-refresh-file-logs')?.addEventListener('click', () => {
        this.loadLogFileContent();
      });

      this.container.querySelector('#executor-run-select')?.addEventListener('change', (e) => {
        this.setSelectedExecutorRun(e.target.value);
      });

      this.container.querySelectorAll('.btn-log-filter').forEach(btn => {
        btn.addEventListener('click', () => {
          this.logsFilterLevel = btn.getAttribute('data-level') || 'all';
          this.render();
        });
      });

      const searchInput = this.container.querySelector('#logs-search-input');
      if (searchInput) {
        searchInput.addEventListener('input', () => {
          this.logsSearchQuery = searchInput.value;
          this.render();
          const reInput = this.container.querySelector('#logs-search-input');
          if (reInput) {
            reInput.focus();
            reInput.setSelectionRange(reInput.value.length, reInput.value.length);
          }
        });
      }

      this.container.querySelector('#btn-clear-logs-search')?.addEventListener('click', () => {
        this.logsSearchQuery = '';
        this.render();
      });

      this.container.querySelector('#btn-clear-logs')?.addEventListener('click', () => {
        if (this.logTargetMode === 'agent') {
          this.agentLogs = [];
        } else {
          logService.clearLogs();
        }
        this.render();
      });

      this.container.querySelector('#btn-copy-logs')?.addEventListener('click', () => {
        if (this.logTargetMode === 'agent') {
          const cleanQuery = (this.logsSearchQuery || '').toLowerCase();
          const filtered = cleanQuery 
            ? this.agentLogs.filter(l => String(l).toLowerCase().includes(cleanQuery)) 
            : this.agentLogs;
          navigator.clipboard.writeText(filtered.join('\n'));
          if (window.luprunnerNotify) {
            window.luprunnerNotify(`${filtered.length} Agent-Log-Zeilen kopiert`, 'info', 2000);
          }
          return;
        }

        const filtered = logService.getFilteredLogs({
          level: this.logsFilterLevel,
          query: this.logsSearchQuery
        });
        const text = filtered.map(l => `[${l.timeFormatted}] [${l.level.toUpperCase()}] [${l.source}]: ${l.message}${l.details ? '\n  ' + l.details : ''}`).join('\n');
        navigator.clipboard.writeText(text);
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`${filtered.length} Log-Einträge in Zwischenablage kopiert`, 'info', 2000);
        }
      });
    }

    // 11. Inline Stop Button im 1-VU Header
    const stopInlineBtn = this.container.querySelector('#btn-stop-vu-inline');
    if (stopInlineBtn) {
      stopInlineBtn.addEventListener('click', () => {
        this.stop1VuRun();
      });
    }

    // 12. Git Log Tab Events
    if (this.activeTab === 'git') {
      const gitSearchInput = this.container.querySelector('#git-log-search-input');
      if (gitSearchInput) {
        gitSearchInput.addEventListener('input', () => {
          this.gitLogSearchQuery = gitSearchInput.value;
          clearTimeout(this.gitSearchDebounce);
          this.gitSearchDebounce = setTimeout(() => {
            this.loadGitLog(this.gitLogSearchQuery);
          }, 350);
        });
      }

      this.container.querySelector('#btn-clear-git-log-search')?.addEventListener('click', () => {
        this.gitLogSearchQuery = '';
        this.loadGitLog('');
      });

      this.container.querySelector('#btn-git-log-refresh')?.addEventListener('click', () => {
        this.loadGitLog();
      });

      // Commit-Auswahl
      this.container.querySelectorAll('.git-log-row').forEach(row => {
        row.addEventListener('click', (e) => {
          if (e.target.closest('.btn-copy-hash')) return;
          const hash = row.getAttribute('data-commit-hash');
          this.gitLogSelectedHash = this.gitLogSelectedHash === hash ? null : hash;
          this.render();
        });
      });

      // Hash kopieren
      this.container.querySelectorAll('.btn-copy-hash').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const hash = btn.getAttribute('data-hash');
          if (hash) {
            navigator.clipboard.writeText(hash);
            if (window.luprunnerNotify) {
              window.luprunnerNotify(`Commit-Hash ${hash.substring(0, 7)} kopiert`, 'info', 1500);
            }
          }
        });
      });
    }

    // 13. Läufe & Reports Tab Events
    if (this.activeTab === 'runs') {
      const projSel = this.container.querySelector('#runs-filter-project');
      if (projSel) projSel.addEventListener('change', () => this.setRunsFilter('projectId', projSel.value));

      const scriptSel = this.container.querySelector('#runs-filter-script');
      if (scriptSel) scriptSel.addEventListener('change', () => this.setRunsFilter('scriptId', scriptSel.value));

      const statusSel = this.container.querySelector('#runs-filter-status');
      if (statusSel) statusSel.addEventListener('change', () => this.setRunsFilter('status', statusSel.value));

      const dateFrom = this.container.querySelector('#runs-filter-date-from');
      if (dateFrom) dateFrom.addEventListener('change', () => this.setRunsFilter('dateFrom', dateFrom.value));

      const dateTo = this.container.querySelector('#runs-filter-date-to');
      if (dateTo) dateTo.addEventListener('change', () => this.setRunsFilter('dateTo', dateTo.value));

      const searchInput = this.container.querySelector('#runs-search-input');
      if (searchInput) {
        searchInput.addEventListener('input', () => this.setRunsSearch(searchInput.value));
      }

      this.container.querySelector('#btn-clear-runs-search')?.addEventListener('click', () => {
        this.setRunsSearch('');
      });

      this.container.querySelector('#btn-refresh-runs')?.addEventListener('click', () => {
        this.loadRuns();
      });

      this.container.querySelector('#btn-reset-runs-filters')?.addEventListener('click', () => {
        this.resetRunsFilters();
      });

      // Run-Zeile auswählen
      this.container.querySelectorAll('[data-run-id]').forEach(row => {
        row.addEventListener('click', () => {
          const runId = row.getAttribute('data-run-id');
          if (this.runsState) {
            this.runsState.selectedRunId = this.runsState.selectedRunId === runId ? null : runId;
            this.render();
          }
        });
      });
    }
  }
};
