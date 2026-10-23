/**
 * cluster_inspector.template.js
 * Detail-Inspector-Template (Tabs) des Lasttest-Clusters.
 */

import { escapeHtml } from '../../../utils/html.js';
import { renderConsoleHistoryEntry, renderLogLines } from './cluster_console.template.js';

/**
 * 4. DETAIL-INSPECTOR / BROWSER (Tabs: Übersicht, Notizen & Backlog, Ausführung & Config, Executoren, Logs)
 */
function renderAgentInspector(agent, activeTab, installingEngine, error, success, projects = [], allGroups = [], backlogTasks = [], consoleState = {}, logsState = {}) {
  const agentId = agent.id || agent.agent_id || '';
  const caps = agent.capabilities_json || agent.capabilities || {};
  const metrics = agent.current_metrics || agent.metrics || {};
  const cpuPercent = metrics.cpu_pct !== undefined ? metrics.cpu_pct : 0;
  const memPercent = metrics.mem_pct !== undefined ? metrics.mem_pct : 0;
  const memoryMb = agent.memory_total_mb || agent.memory_mb || 0;

  const physicalIp = agent.physical_ip || caps.physical_ip || agent.ip_address || '127.0.0.1';
  const physicalHost = agent.hostname || caps.physical_hostname || 'localhost';
  const agentVersion = agent.agent_version || caps.agent_version || 'v1.0.0';
  const currentGroup = agent.group_name || (agent.groups && agent.groups[0]) || 'Default Group';
  const groupName = currentGroup;
  const isDisabled = Boolean(agent.is_disabled || agent.status === 'DISABLED');

  const cfg = agent.config || agent.config_json || {};
  const rootFolder = cfg.root_folder || '/app/workspace';
  const retentionRuns = cfg.history_retention_runs !== undefined ? cfg.history_retention_runs : 10;
  const retentionDays = cfg.history_retention_days !== undefined ? cfg.history_retention_days : 7;
  const autoTransfer = cfg.auto_transfer_test_data !== undefined ? cfg.auto_transfer_test_data : true;
  const cleanupWorkspace = cfg.cleanup_workspace_after_run !== undefined ? cfg.cleanup_workspace_after_run : true;
  const linkedTaskIds = (cfg.backlog_task_ids || []).map(id => String(id));

  const linkedTasks = backlogTasks.filter(t => linkedTaskIds.includes(String(t.id)));

  const engines = caps.engines || [];
  const versions = caps.versions || {};
  const hasK6 = Boolean(caps.k6) || engines.includes('k6');
  const hasJMeter = Boolean(caps.jmeter) || engines.includes('jmeter');
  const k6Version = caps.k6_version || versions.k6 || 'k6 nicht installiert';
  const jmeterVersion = caps.jmeter_version || versions.jmeter || 'JMeter nicht installiert';
  const javaVersion = versions.java || (caps.java ? 'OpenJDK 17' : 'Nicht installiert');

  // Alle verfügbaren Gruppennamen
  const groupNames = Array.from(new Set([
    'Default Group',
    ...allGroups.map(g => typeof g === 'string' ? g : g.name)
  ])).filter(Boolean);

  return `
    <!-- Header mit Direkt-Aktionen im Dropdown neben dem Namen -->
    <div class="px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between gap-3 shrink-0">
      <div class="overflow-hidden flex-1 min-w-0">
        <div class="flex items-center space-x-2">
          <span class="w-2 h-2 rounded-full ${isDisabled ? 'tone-warning-bg-strong' : 'tone-success-bg-strong'} shrink-0" title="${isDisabled ? 'Status: Deaktiviert' : 'Status: Aktiv'}"></span>
          <h2 class="font-bold text-sm text-[var(--text-main)] truncate">${escapeHtml(physicalHost)}</h2>
          <span class="text-[10px] font-mono px-1.5 py-0.5 rounded tone-primary-bg tone-primary-fg border tone-primary-bd shrink-0">${escapeHtml(agentVersion)}</span>
          
          <!-- Dropdown direkt im Header neben dem Agenten-Namen inkl. CLI & Logs -->
          <div class="relative inline-block ml-1 shrink-0">
            <select class="header-agent-action-dropdown bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold rounded px-2.5 py-1 focus:outline-none focus-tone-primary-bd cursor-pointer shadow-xs transition" data-agent-id="${escapeHtml(agentId)}" title="Aktionen & Tools für diesen Agenten">
              <option value="" disabled selected>⚡ Aktionen & Tools...</option>
              <option value="open_cli">💻 CLI unten öffnen</option>
              <option value="open_logs">📜 Logs unten öffnen</option>
              <option value="restart">🔄 Agent neustarten</option>
              <option value="toggle">${isDisabled ? '▶️ Agent aktivieren' : '⏸️ Agent deaktivieren'}</option>
              <option value="ping">📶 Ping / Erreichbarkeit prüfen</option>
            </select>
          </div>
        </div>
        <p class="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">${escapeHtml(physicalIp)} | ID: ${escapeHtml(agentId)}</p>
      </div>
      <button id="btn-close-inspector" class="text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded hover:bg-[var(--bg-hover)] transition-colors shrink-0" title="Inspector schließen">
        <i data-lucide="x" class="w-4 h-4"></i>
      </button>
    </div>

    <!-- Inspector Tabs -->
    <div class="shrink-0 px-3 flex border-b border-[var(--border-color)] bg-[var(--bg-surface)] text-xs overflow-x-auto">
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'OVERVIEW' ? 'tone-primary-bd tone-primary-fg' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-tab="OVERVIEW">
        Übersicht
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'NOTES_BACKLOG' ? 'tone-warning-bd tone-warning-fg' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-tab="NOTES_BACKLOG">
        Notizen & Backlog (${linkedTasks.length})
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'CONFIG' ? 'tone-info-bd tone-info-fg' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-tab="CONFIG">
        Ausführung & Workspace
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'EXECUTORS' ? 'tone-success-bd tone-success-fg' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-tab="EXECUTORS">
        Executoren
      </button>
    </div>

    <!-- Tab Content -->
    <div class="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
      ${activeTab === 'OVERVIEW' ? `

        <!-- 1:1 Gruppen-Zuordnung & Verschieben -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
              <i data-lucide="layers" class="w-3 h-3 tone-accent-fg"></i>
              <span>Gruppen-Zugehörigkeit (1:1 Modell)</span>
            </span>
            <span class="text-[10px] tone-accent-fg font-medium">Genau 1 Gruppe</span>
          </div>

          <div class="flex items-center space-x-2">
            <select id="select-move-agent-group" class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-accent-bd" data-agent-id="${escapeHtml(agentId)}">
              ${groupNames.map(g => `<option value="${escapeHtml(g)}" ${g === currentGroup ? 'selected' : ''}>${escapeHtml(g)}${g === 'Default Group' ? ' (Standard)' : ''}</option>`).join('')}
            </select>
            <button id="btn-save-group-move" class="btn px-3 py-1.5 text-xs tone-accent-solid hover-tone-accent-solid text-white rounded font-medium flex items-center space-x-1" data-agent-id="${escapeHtml(agentId)}">
              <i data-lucide="folder-input" class="w-3.5 h-3.5"></i>
              <span>Verschieben</span>
            </button>
          </div>
          <p class="text-[11px] text-[var(--text-subtle)]">Jeder Agent ist genau einer Gruppe zugeordnet. Standard ist die "Default Group".</p>
        </div>

        <!-- Hardware Specs Grid -->
        <div class="grid grid-cols-2 gap-3">
          <div class="p-3 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)]">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)]">Physische IP</span>
            <div class="text-sm font-mono font-semibold tone-primary-fg mt-1">${escapeHtml(physicalIp)}</div>
            <span class="text-[10px] text-[var(--text-subtle)]">Container-IP: ${escapeHtml(agent.ip_address || '127.0.0.1')}</span>
          </div>

          <div class="p-3 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)]">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)]">Plattform / Typ</span>
            <div class="text-sm font-semibold text-[var(--text-main)] mt-1">${escapeHtml(agent.agent_type || 'docker_linux')}</div>
            <span class="text-[10px] text-[var(--text-subtle)]">Host: ${escapeHtml(physicalHost)}</span>
          </div>

          <div class="p-3 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)]">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)]">CPU-Kerne</span>
            <div class="text-sm font-semibold text-[var(--text-main)] mt-1">${agent.cpu_cores || 1} Cores</div>
            <span class="text-[10px] text-[var(--text-muted)]">Auslastung: ${cpuPercent.toFixed(1)}%</span>
          </div>

          <div class="p-3 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)]">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)]">Total RAM</span>
            <div class="text-sm font-semibold text-[var(--text-main)] mt-1">${(memoryMb / 1024).toFixed(1)} GB</div>
            <span class="text-[10px] text-[var(--text-muted)]">Belegt: ${memPercent.toFixed(1)}%</span>
          </div>
        </div>

        <!-- Live Telemetry Bars -->
        <div class="p-3 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3">
          <div class="text-[10px] uppercase font-bold text-[var(--text-muted)]">Echtzeit-Telemetrie</div>
          <div>
            <div class="flex justify-between text-[11px] mb-1">
              <span class="text-[var(--text-muted)]">CPU</span>
              <span class="font-mono tone-primary-fg font-semibold">${cpuPercent.toFixed(1)}%</span>
            </div>
            <div class="w-full bg-[var(--bg-surface)] h-2 rounded-full overflow-hidden">
              <div class="h-full tone-primary-solid rounded-full transition-all duration-500" style="width: ${Math.min(100, Math.max(0, cpuPercent))}%"></div>
            </div>
          </div>

          <div>
            <div class="flex justify-between text-[11px] mb-1">
              <span class="text-[var(--text-muted)]">Arbeitsspeicher (RAM)</span>
              <span class="font-mono tone-success-fg font-semibold">${memPercent.toFixed(1)}%</span>
            </div>
            <div class="w-full bg-[var(--bg-surface)] h-2 rounded-full overflow-hidden">
              <div class="h-full tone-success-solid rounded-full transition-all duration-500" style="width: ${Math.min(100, Math.max(0, memPercent))}%"></div>
            </div>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'NOTES_BACKLOG' ? `
        <!-- Notizen & Dokumentation zum Agenten -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
              <i data-lucide="file-text" class="w-3 h-3 tone-warning-fg"></i>
              <span>Agenten-Notizen & Dokumentation</span>
            </span>
            <button id="btn-save-agent-notes" class="btn px-2.5 py-1 text-xs tone-warning-solid hover-tone-warning-solid text-white rounded font-medium flex items-center space-x-1" data-agent-id="${escapeHtml(agentId)}">
              <i data-lucide="save" class="w-3 h-3"></i>
              <span>Notiz speichern</span>
            </button>
          </div>
          <textarea 
            id="textarea-agent-notes" 
            rows="5" 
            placeholder="Wichtige Hinweise zum Agenten eintragen (z. B. Netzwerk-Zonenzugehörigkeit, Wartungsfenster, Rack-Position, Hardware-Eigenheiten)..." 
            class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded p-2.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus-tone-warning-bd font-sans resize-y"
          >${escapeHtml(agent.notes || '')}</textarea>
        </div>

        <!-- Verknüpfte Backlog-Tasks & Anforderungen -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
              <i data-lucide="check-square" class="w-3 h-3 tone-primary-fg"></i>
              <span>Verknüpfte Backlog-Tasks & Anforderungen</span>
            </span>
            <span class="text-[10px] font-mono tone-primary-fg font-semibold">${linkedTasks.length} Tasks</span>
          </div>

          <!-- Liste der aktuell verknüpften Tasks -->
          <div class="space-y-1.5" id="agent-linked-tasks-list">
            ${linkedTasks.length === 0 ? `
              <div class="p-3 rounded bg-[var(--bg-surface)] border border-dashed border-[var(--border-color)] text-center text-[11px] text-[var(--text-muted)] italic">
                Keine Backlog-Tasks mit diesem Agenten verknüpft.
              </div>
            ` : linkedTasks.map(task => `
              <div class="p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center justify-between gap-2">
                <div class="flex items-center space-x-2 truncate">
                  <i data-lucide="clipboard-list" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
                  <span class="font-medium text-xs text-[var(--text-main)] truncate">${escapeHtml(task.title || `Task #${task.id}`)}</span>
                  <span class="text-[10px] font-mono px-1.5 py-0.2 rounded tone-primary-bg tone-primary-fg border tone-primary-bd">${escapeHtml(task.status || 'todo')}</span>
                </div>
                <button class="btn-unlink-agent-task text-[var(--text-muted)] hover-tone-danger-fg p-1 rounded" data-agent-id="${escapeHtml(agentId)}" data-task-id="${escapeHtml(String(task.id))}" title="Verknüpfung aufheben">
                  <i data-lucide="x" class="w-3 h-3"></i>
                </button>
              </div>
            `).join('')}
          </div>

          <!-- Task hinzufügen Dropdown -->
          <div class="pt-2 border-t border-[var(--border-color)] flex items-center space-x-2">
            <select id="select-add-backlog-task" class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-primary-bd">
              <option value="">-- Backlog-Task auswählen zum Verknüpfen --</option>
              ${backlogTasks
                .filter(t => !linkedTaskIds.includes(String(t.id)))
                .map(t => `<option value="${escapeHtml(String(t.id))}">${escapeHtml(t.title || `Task #${t.id}`)} (${escapeHtml(t.status || 'backlog')})</option>`).join('')}
            </select>
            <button id="btn-link-backlog-task" class="btn px-2.5 py-1.5 text-xs tone-primary-solid hover-tone-primary-solid text-white rounded font-medium flex items-center space-x-1" data-agent-id="${escapeHtml(agentId)}">
              <i data-lucide="link" class="w-3.5 h-3.5"></i>
              <span>Verknüpfen</span>
            </button>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'CONFIG' ? `
        <!-- Workspace & Ausführungskonfiguration -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
              <i data-lucide="settings" class="w-3 h-3 tone-info-fg"></i>
              <span>Ausführungs- & Workspace-Konfiguration</span>
            </span>
            <button id="btn-save-agent-config" class="btn px-2.5 py-1 text-xs tone-info-solid hover-tone-info-solid text-white rounded font-medium flex items-center space-x-1" data-agent-id="${escapeHtml(agentId)}">
              <i data-lucide="save" class="w-3 h-3"></i>
              <span>Konfiguration speichern</span>
            </button>
          </div>

          <!-- Root Folder -->
          <div>
            <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Ausführungs Root-Folder (Workspace)</label>
            <input 
              id="input-cfg-root-folder" 
              type="text" 
              value="${escapeHtml(rootFolder)}" 
              placeholder="/app/workspace oder C:\\luprunner\\workspace" 
              class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-info-bd"
            />
            <p class="text-[10px] text-[var(--text-subtle)] mt-0.5">Basispfad auf dem Agenten, in den Git-Branches oder Testskripte bereitgestellt werden.</p>
          </div>

          <!-- History Retention -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Max. Historie (Läufe)</label>
              <input 
                id="input-cfg-history-runs" 
                type="number" 
                min="1" 
                max="100" 
                value="${retentionRuns}" 
                class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-info-bd"
              />
            </div>
            <div>
              <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Max. Aufbewahrung (Tage)</label>
              <input 
                id="input-cfg-history-days" 
                type="number" 
                min="1" 
                max="90" 
                value="${retentionDays}" 
                class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus-tone-info-bd"
              />
            </div>
          </div>

          <!-- Testdaten-Transfer & Clearinghouse Switches -->
          <div class="space-y-2 pt-2 border-t border-[var(--border-color)]">
            <label class="flex items-start space-x-2.5 cursor-pointer">
              <input 
                id="checkbox-cfg-auto-transfer" 
                type="checkbox" 
                ${autoTransfer ? 'checked' : ''} 
                class="mt-0.5 rounded tone-primary-fg focus:ring-0 bg-[var(--bg-surface)] border-[var(--border-color)]"
              />
              <div>
                <span class="text-xs font-medium text-[var(--text-main)]">Testdaten-Transfer auf Controller</span>
                <p class="text-[10px] text-[var(--text-muted)]">Überträgt Ergebnis-Logs, HTML-Reports und Metriken nach dem Testlauf automatisch zum Server.</p>
              </div>
            </label>

            <label class="flex items-start space-x-2.5 cursor-pointer">
              <input 
                id="checkbox-cfg-cleanup-workspace" 
                type="checkbox" 
                ${cleanupWorkspace ? 'checked' : ''} 
                class="mt-0.5 rounded tone-primary-fg focus:ring-0 bg-[var(--bg-surface)] border-[var(--border-color)]"
              />
              <div>
                <span class="text-xs font-medium text-[var(--text-main)]">Clearinghouse (Workspace-Cleanup nach Lauf)</span>
                <p class="text-[10px] text-[var(--text-muted)]">Bereinigt temporäre Testdateien, Logs und Cache-Verzeichnisse auf dem Agenten nach jedem Durchlauf.</p>
              </div>
            </label>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'EXECUTORS' ? `
        <!-- Executoren & Engines -->
        <div class="space-y-3">
          <div class="p-3 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] flex items-start justify-between gap-3">
            <div>
              <div class="flex items-center space-x-2">
                <span class="font-semibold text-sm text-[var(--text-main)]">Grafana k6</span>
                ${hasK6 ? `<span class="px-1.5 py-0.5 rounded text-[10px] tone-success-bg tone-success-fg font-medium">Installiert</span>` : `<span class="px-1.5 py-0.5 rounded text-[10px] tone-neutral-solid tone-neutral-fg">Fehlt</span>`}
              </div>
              <p class="text-[11px] font-mono text-[var(--text-muted)] mt-1 truncate max-w-[280px]" title="${escapeHtml(k6Version)}">${escapeHtml(k6Version)}</p>
            </div>
            <button class="btn-quick-install-executor px-2.5 py-1 text-xs tone-primary-solid hover-tone-primary-solid text-white rounded font-medium shrink-0" data-agent-id="${escapeHtml(agentId)}" data-engine="k6">
              ${hasK6 ? 'Aktualisieren' : 'Installieren'}
            </button>
          </div>

          <div class="p-3 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] flex items-start justify-between gap-3">
            <div>
              <div class="flex items-center space-x-2">
                <span class="font-semibold text-sm text-[var(--text-main)]">Apache JMeter</span>
                ${hasJMeter ? `<span class="px-1.5 py-0.5 rounded text-[10px] tone-success-bg tone-success-fg font-medium">Installiert</span>` : `<span class="px-1.5 py-0.5 rounded text-[10px] tone-neutral-solid tone-neutral-fg">Fehlt</span>`}
              </div>
              <p class="text-[11px] font-mono text-[var(--text-muted)] mt-1 truncate max-w-[280px]" title="${escapeHtml(jmeterVersion)}">${escapeHtml(jmeterVersion)}</p>
              <p class="text-[10px] text-[var(--text-subtle)] mt-0.5">Runtime: ${escapeHtml(javaVersion)}</p>
            </div>
            <button class="btn-quick-install-executor px-2.5 py-1 text-xs tone-warning-solid hover-tone-warning-solid text-white rounded font-medium shrink-0" data-agent-id="${escapeHtml(agentId)}" data-engine="jmeter">
              ${hasJMeter ? 'Aktualisieren' : 'Installieren'}
            </button>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'CONSOLE' ? `
        <!-- INTERAKTIVE KONSOLE & CLI -->
        <div class="space-y-3">
          <!-- Console Status & Pfad-Header -->
          <div class="p-2.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] flex items-center justify-between gap-2 text-xs">
            <div class="flex items-center space-x-2 truncate">
              <span class="w-2 h-2 rounded-full ${isDisabled ? 'tone-warning-bg-strong' : 'tone-success-bg-strong animate-pulse'}"></span>
              <span class="font-mono font-medium text-[var(--text-main)] truncate">${escapeHtml(physicalHost)}</span>
              <span class="text-[10px] text-[var(--text-muted)] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] truncate" title="Aktives Arbeitsverzeichnis">
                <i data-lucide="folder" class="w-3 h-3 inline mr-1 tone-info-fg"></i>${escapeHtml(consoleState.cwd || rootFolder)}
              </span>
            </div>
            <div class="flex items-center space-x-1.5 shrink-0">
              <button id="btn-clear-agent-console" class="px-2 py-1 text-[11px] rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-white border border-[var(--border-color)] flex items-center space-x-1 transition-colors" title="Terminal-Historie leeren" data-agent-id="${escapeHtml(agentId)}">
                <i data-lucide="trash-2" class="w-3 h-3"></i>
                <span>Leeren</span>
              </button>
            </div>
          </div>

          <!-- Quick Commands (Schnellbefehle) -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-[10px] uppercase font-bold text-[var(--text-muted)]">
              <span>Schnellbefehle</span>
              <span class="tone-info-fg font-mono">1-Klick Ausführung</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover-tone-info-bg-strong tone-info-fg hover-tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="ls -la">
                ls -la
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover-tone-info-bg-strong tone-info-fg hover-tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="pwd">
                pwd
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover-tone-info-bg-strong tone-info-fg hover-tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="mkdir -p test_dir">
                mkdir -p test_dir
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover-tone-info-bg-strong tone-info-fg hover-tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="df -h">
                df -h
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover-tone-info-bg-strong tone-info-fg hover-tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="free -m 2>/dev/null || vm_stat">
                free -m
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover-tone-info-bg-strong tone-info-fg hover-tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="k6 version">
                k6 version
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover-tone-info-bg-strong tone-info-fg hover-tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="which jmeter 2>/dev/null || jmeter -v">
                jmeter -v
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover-tone-info-bg-strong tone-info-fg hover-tone-info-fg border border-[var(--border-color)] hover-tone-info-bd transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="uname -a">
                uname -a
              </button>
            </div>
          </div>

          <!-- Terminal Fenster -->
          <div class="flex flex-col tone-neutral-solid border tone-neutral-bd rounded-lg overflow-hidden shadow-inner min-h-[320px]">
            <!-- Terminal Header -->
            <div class="px-3 py-1.5 tone-neutral-solid border-b tone-neutral-bd flex items-center justify-between text-[11px] tone-neutral-fg select-none">
              <div class="flex items-center space-x-1.5">
                <span class="w-2.5 h-2.5 rounded-full tone-danger-bg-strong inline-block"></span>
                <span class="w-2.5 h-2.5 rounded-full tone-warning-bg-strong inline-block"></span>
                <span class="w-2.5 h-2.5 rounded-full tone-success-bg-strong inline-block"></span>
                <span class="ml-2 font-mono text-[10px] tone-neutral-fg">agent-shell@${escapeHtml(physicalHost)}</span>
              </div>
              <span class="text-[10px] font-mono tone-neutral-fg">interactive bash / sh</span>
            </div>

            <!-- Terminal Output History -->
            <div id="agent-terminal-output" class="flex-1 p-3 font-mono text-[11px] leading-relaxed overflow-y-auto space-y-2 select-text tone-neutral-fg-strong max-h-[380px]">
              <div class="tone-neutral-fg text-[10px] pb-1.5 border-b tone-neutral-bd">
                Remote-Konsole aktiv für Agent <strong>${escapeHtml(physicalHost)}</strong> (${escapeHtml(physicalIp)}).<br/>
                Arbeitsverzeichnis: <code>${escapeHtml(consoleState.cwd || rootFolder)}</code>. Befehle werden auf dem Agenten ausgeführt.
              </div>
              ${(consoleState.history || []).map(entry => renderConsoleHistoryEntry(entry, physicalHost)).join('')}
              ${consoleState.isExecuting ? `
                <div class="flex items-center space-x-2 tone-info-fg animate-pulse text-[11px] pt-1">
                  <i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i>
                  <span>Befehl wird auf dem Agenten ausgeführt...</span>
                </div>
              ` : ''}
            </div>

            <!-- Terminal Eingabezeile -->
            <div class="p-2 tone-neutral-bg-strong border-t tone-neutral-bd flex items-center space-x-2">
              <span class="tone-success-fg font-mono font-bold text-xs shrink-0 select-none">&gt;</span>
              <input 
                id="agent-terminal-input" 
                type="text" 
                class="flex-1 bg-transparent tone-neutral-fg-strong font-mono text-xs focus:outline-none tone-neutral-placeholder" 
                placeholder="Befehl eingeben (z.B. mkdir scripts, ls -la, pwd)... [Enter]" 
                autocomplete="off" 
                spellcheck="false"
                ${consoleState.isExecuting ? 'disabled' : ''}
              />
              <button 
                id="btn-exec-agent-terminal" 
                class="px-2.5 py-1 text-xs rounded tone-info-solid hover-tone-info-solid disabled:opacity-50 text-white font-medium flex items-center space-x-1 shrink-0 transition-colors" 
                ${consoleState.isExecuting ? 'disabled' : ''}
                data-agent-id="${escapeHtml(agentId)}"
              >
                <i data-lucide="play" class="w-3 h-3"></i>
                <span>Senden</span>
              </button>
            </div>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'LOGS' ? `
        <!-- AGENTEN- & RUN-LOGS -->
        <div class="space-y-3">
          ${agent.active_run_id ? `
            <div class="p-2.5 rounded tone-danger-bg-strong border tone-danger-bd flex items-center justify-between gap-2">
              <div class="overflow-hidden">
                <div class="flex items-center space-x-1.5">
                  <span class="w-2 h-2 rounded-full tone-danger-solid animate-ping"></span>
                  <span class="text-xs font-semibold tone-danger-fg">Aktiver Lastlauf</span>
                </div>
                <p class="text-[11px] font-mono tone-primary-fg truncate">${escapeHtml(agent.active_run_id)}</p>
              </div>
              <button class="btn-stop-agent-run px-2.5 py-1 text-xs tone-danger-solid hover-tone-danger-solid text-white rounded font-medium shrink-0" data-agent-id="${escapeHtml(agentId)}" data-run-id="${escapeHtml(agent.active_run_id)}">
                Stoppen
              </button>
            </div>
          ` : ''}

          <!-- Log Toolbar -->
          <div class="p-2 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex items-center space-x-1.5">
              <button id="btn-refresh-agent-logs" class="px-2.5 py-1 text-[11px] rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] flex items-center space-x-1 transition-colors" data-agent-id="${escapeHtml(agentId)}">
                <i data-lucide="refresh-cw" class="w-3 h-3 ${logsState.isLoading ? 'animate-spin tone-accent-fg' : ''}"></i>
                <span>Aktualisieren</span>
              </button>
              <label class="flex items-center space-x-1 text-[11px] text-[var(--text-muted)] cursor-pointer select-none ml-1">
                <input type="checkbox" id="checkbox-agent-logs-autorefresh" class="rounded tone-accent-fg focus:ring-0 bg-[var(--bg-surface)] border-[var(--border-color)]" ${logsState.autoRefresh ? 'checked' : ''} />
                <span>Auto (3s)</span>
              </label>
            </div>

            <div class="flex items-center space-x-1.5">
              <input 
                id="input-filter-agent-logs" 
                type="text" 
                value="${escapeHtml(logsState.filter || '')}" 
                placeholder="Logs filtern..." 
                class="w-32 sm:w-44 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-0.5 text-[11px] font-mono text-[var(--text-main)] focus:outline-none focus-tone-accent-bd" 
              />
              <button id="btn-copy-agent-logs" class="px-2 py-1 text-[11px] rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-white border border-[var(--border-color)] flex items-center space-x-1 transition-colors" title="Logs in Zwischenablage kopieren">
                <i data-lucide="copy" class="w-3 h-3"></i>
                <span>Kopieren</span>
              </button>
            </div>
          </div>

          <!-- Monospace Log Screen -->
          <div class="tone-neutral-solid border tone-neutral-bd rounded-lg p-3 font-mono text-[11px] leading-relaxed overflow-y-auto space-y-0.5 select-text tone-neutral-fg-strong max-h-[460px] min-h-[260px]" id="agent-log-viewer-screen">
            ${renderLogLines(logsState.lines || [], logsState.filter || '')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

