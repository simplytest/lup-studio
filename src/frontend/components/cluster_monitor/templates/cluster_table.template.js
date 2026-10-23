/**
 * cluster_table.template.js
 * High-Density Tabellen-Templates des Lasttest-Clusters.
 */

import { escapeHtml } from '../../../utils/html.js';
import { SPEED_PRESETS } from './cluster_sidebar.template.js';

/**
 * 3. HIGH-DENSITY TABELLEN-ANSICHT (Mit auf-/zuklappbaren Gruppen-Abschnitten)
 */
export function renderClusterTableList(agents, selectedAgentId, groups = [], backlogTasks = [], collapsedTableGroups = new Set(), isTreeGroupSelected = false) {
  if (agents.length === 0) {
    return `
      <div class="h-64 flex flex-col items-center justify-center text-center p-8 text-xs text-[var(--text-muted)]">
        <i data-lucide="search-x" class="w-8 h-8 tone-neutral-fg-subtle mb-2"></i>
        <p class="font-medium text-[var(--text-main)]">Keine Agenten für diese Filterkombination gefunden.</p>
        <p class="text-[11px] mt-1">Wähle einen anderen Knoten im linken Navigationsbaum oder passe den Suchbegriff an.</p>
      </div>
    `;
  }

  const groupNames = Array.from(new Set([
    'Default Group',
    ...groups.map(g => (typeof g === 'string' ? g : g.name)).filter(Boolean),
    ...agents.map(a => a.group_name || (a.groups && a.groups[0])).filter(Boolean)
  ]));

  let tableContent = '';

  if (isTreeGroupSelected) {
    // Wenn links im Baum eine spezifische Gruppe ausgewählt ist: Flache Liste dieser Gruppe
    tableContent = agents.map(agent => renderTableRow(agent, selectedAgentId, groupNames, backlogTasks)).join('');
  } else {
    // "Gesamtes Cluster": Auf-/Zuklappbare Gruppen-Abschnitte (Akkordeon)
    tableContent = groupNames.map(grpName => {
      const groupAgents = agents.filter(a => (a.group_name || (a.groups && a.groups[0]) || 'Default Group') === grpName);
      if (groupAgents.length === 0) return ''; // Leere Gruppen bei gefilterter Ansicht überspringen

      const grpObj = groups.find(g => (typeof g === 'object' ? g.name : g) === grpName) || {};
      const grpSpeed = grpObj.network_speed || groupAgents[0]?.network_speed || '1 Gbit/s LAN';
      const isGrpDisabled = Boolean(grpObj.is_disabled);
      const isCollapsed = collapsedTableGroups.has(grpName);

      return `
        <!-- Gruppen-Headerzeile -->
        <tr class="table-group-header-row bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors border-t-2 border-b tone-accent-bd" data-group-name="${escapeHtml(grpName)}">
          <td colspan="11" class="py-2 px-3">
            <div class="flex items-center justify-between">
              <div class="flex items-center space-x-2">
                <button type="button" class="btn-toggle-table-group p-0.5 rounded tone-accent-fg hover-tone-accent-fg cursor-pointer" data-group-name="${escapeHtml(grpName)}" title="${isCollapsed ? 'Gruppe aufklappen' : 'Gruppe zuklappen'}">
                  <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
                </button>
                <div class="p-1 rounded tone-accent-bg-strong tone-accent-fg border tone-accent-bd flex items-center justify-center">
                  <i data-lucide="folder-git-2" class="w-3.5 h-3.5"></i>
                </div>
                <span class="font-bold text-xs text-[var(--text-main)]">${escapeHtml(grpName)}</span>
                <span class="text-[10px] font-mono px-2 py-0.2 rounded-full tone-accent-bg-strong tone-accent-fg border tone-accent-bd">
                  ${groupAgents.length} ${groupAgents.length === 1 ? 'Node' : 'Nodes'}
                </span>
                <span class="text-[10px] font-mono px-2 py-0.2 rounded bg-[var(--bg-surface)] tone-info-fg border border-[var(--border-color)] flex items-center space-x-1" title="Netzanbindung dieser Gruppe">
                  <i data-lucide="gauge" class="w-3 h-3 tone-info-fg"></i>
                  <span>${escapeHtml(grpSpeed)}</span>
                </span>
                ${isGrpDisabled ? `
                  <span class="text-[10px] font-bold tone-warning-fg tone-warning-bg-strong border tone-warning-bd px-2 py-0.2 rounded flex items-center space-x-1">
                    <i data-lucide="ban" class="w-3 h-3"></i>
                    <span>Wartung</span>
                  </span>
                ` : ''}
              </div>
              <div class="text-[10px] text-[var(--text-subtle)] font-medium">
                ${isCollapsed ? '<span class="tone-accent-fg">Aufklappen (▾)</span>' : 'Zuklappen (▴)'}
              </div>
            </div>
          </td>
        </tr>

        <!-- Zeilen dieser Gruppe (falls nicht eingeklappt) -->
        ${!isCollapsed ? groupAgents.map(agent => renderTableRow(agent, selectedAgentId, groupNames, backlogTasks)).join('') : ''}
      `;
    }).join('');
  }

  return `
    <table class="w-full text-left text-xs border-collapse">
      <thead class="bg-[var(--bg-surface)] text-[var(--text-muted)] uppercase text-[10px] font-semibold sticky top-0 z-10 border-b border-[var(--border-color)]">
        <tr>
          <th class="py-2.5 px-2 text-center w-8" title="Status (Ampel)">●</th>
          <th class="py-2.5 px-3">Agent Name & ID</th>
          <th class="py-2.5 px-3">IP & Host</th>
          <th class="py-2.5 px-1.5 text-center w-7" title="Notiz"><i data-lucide="file-text" class="w-3.5 h-3.5 mx-auto"></i></th>
          <th class="py-2.5 px-1.5 text-center w-7" title="Backlog-Task"><i data-lucide="pin" class="w-3.5 h-3.5 mx-auto"></i></th>
          <th class="py-2.5 px-2">Typ</th>
          <th class="py-2.5 px-2">Executoren</th>
          <th class="py-2.5 px-2">CPU</th>
          <th class="py-2.5 px-2">RAM</th>
          <th class="py-2.5 px-2">Max VUs</th>
          <th class="py-2.5 px-3 text-right">Aktionen</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-[var(--border-color)]">
        ${tableContent}
      </tbody>
    </table>
  `;
}

function renderTableRow(agent, selectedAgentId, groupNames = [], backlogTasks = []) {
  const agentId = agent.id || agent.agent_id || '';
  const isSelected = selectedAgentId === agentId;
  const status = agent.is_disabled ? 'DISABLED' : (agent.status || (agent.is_online ? 'IDLE' : 'OFFLINE'));
  const caps = agent.capabilities_json || agent.capabilities || {};
  const metrics = agent.current_metrics || agent.metrics || {};
  const cpuPercent = metrics.cpu_pct !== undefined ? metrics.cpu_pct : 0;
  const memPercent = metrics.mem_pct !== undefined ? metrics.mem_pct : 0;
  const memoryMb = agent.memory_total_mb || agent.memory_mb || 0;

  const physicalIp = agent.physical_ip || caps.physical_ip || agent.ip_address || '127.0.0.1';
  const physicalHost = agent.hostname || caps.physical_hostname || 'localhost';
  const agentVersion = agent.agent_version || caps.agent_version || 'v1.0.0';

  const groupName = agent.group_name || (agent.groups && agent.groups[0]) || (caps.group) || 'Default Group';
  const cfg = agent.config || agent.config_json || {};
  const linkedTaskIds = (cfg.backlog_task_ids || []).map(String);

  const engines = caps.engines || [];
  const versions = caps.versions || {};
  const hasK6 = Boolean(caps.k6) || engines.includes('k6');
  const hasJMeter = Boolean(caps.jmeter) || engines.includes('jmeter');
  const k6Version = caps.k6_version || versions.k6 || 'k6';
  const jmeterVersion = caps.jmeter_version || versions.jmeter || 'JMeter';
  const hasJava = Boolean(caps.java) || Boolean(versions.java);
  const hasGit = Boolean(caps.git) || Boolean(versions.git);
  const maxVus = caps.max_vus ? caps.max_vus.toLocaleString() : '5.000';

  // Status nur als Ampel (farbiger Punkt) ohne Text
  const isBooked = status === 'BOOKED' || Boolean(agent.booking_info);
  let statusDot = '';
  if (status === 'IDLE' && !isBooked) {
    statusDot = `<span class="w-2.5 h-2.5 rounded-full tone-success-solid inline-block shadow-xs" title="Status: Bereit (IDLE)"></span>`;
  } else if (status === 'RUNNING') {
    statusDot = `<span class="relative flex h-2.5 w-2.5 mx-auto" title="Status: Läuft unter Last (RUNNING)"><span class="animate-ping absolute inline-flex h-full w-full rounded-full tone-danger-bg-strong opacity-75"></span><span class="relative inline-flex rounded-full h-2.5 w-2.5 tone-danger-solid"></span></span>`;
  } else if (isBooked) {
    const bookingTitle = agent.booking_info?.name ? `Status: Gebucht für "${escapeHtml(agent.booking_info.name)}"` : 'Status: Gebucht';
    statusDot = `<span class="w-2.5 h-2.5 rounded-full tone-info-solid inline-block shadow-xs" title="${bookingTitle}"></span>`;
  } else if (status === 'DISABLED') {
    statusDot = `<span class="w-2.5 h-2.5 rounded-full tone-warning-solid inline-block shadow-xs" title="Status: Deaktiviert"></span>`;
  } else {
    statusDot = `<span class="w-2.5 h-2.5 rounded-full tone-neutral-solid inline-block shadow-xs" title="Status: Offline"></span>`;
  }

  const speedPresets = SPEED_PRESETS;

  return `
    <tr 
      class="table-agent-row cursor-pointer transition-colors ${
        isSelected 
          ? 'tone-primary-bg-strong text-white font-medium ring-1 ring-inset tone-primary-ring' 
          : 'hover:bg-[var(--bg-elevated)] text-[var(--text-main)]'
      }" 
      data-agent-id="${escapeHtml(agentId)}"
    >
      <!-- Status Ampel -->
      <td class="py-1.5 px-2 text-center whitespace-nowrap">
        ${statusDot}
      </td>

      <!-- Agent Name & ID -->
      <td class="py-1.5 px-3 whitespace-nowrap">
        <div class="flex items-center space-x-1.5">
          <div class="font-semibold text-xs text-[var(--text-main)] truncate max-w-[130px]" title="${escapeHtml(agent.hostname)}">${escapeHtml(agent.hostname)}</div>
          ${isBooked ? `
            <span class="text-[8px] font-semibold tone-info-fg tone-info-bg-strong px-1 py-0.2 rounded border tone-info-bd truncate max-w-[90px]" title="${escapeHtml(agent.booking_info?.name ? 'Gebucht für: ' + agent.booking_info.name : 'Im Kalender gebucht')}">
              ${escapeHtml(agent.booking_info?.name || 'gebucht')}
            </span>
          ` : ''}
        </div>
        <div class="text-[10px] font-mono text-[var(--text-muted)] truncate max-w-[130px]" title="${escapeHtml(agentId)}">${escapeHtml(agentId)}</div>
      </td>

      <!-- Physische IP & Host -->
      <td class="py-1.5 px-3 whitespace-nowrap">
        <div class="flex items-center space-x-1.5 text-xs font-mono font-medium tone-primary-fg">
          <i data-lucide="network" class="w-3 h-3 tone-primary-fg"></i>
          <span>${escapeHtml(physicalIp)}</span>
        </div>
        <div class="text-[10px] text-[var(--text-muted)] truncate max-w-[130px]" title="${escapeHtml(physicalHost)}">${escapeHtml(physicalHost)}</div>
      </td>

      <!-- Notiz Symbol (falls vorhanden) -->
      <td class="py-1.5 px-1.5 text-center whitespace-nowrap">
        ${agent.notes ? `
          <span class="btn-cell-select-agent tone-info-fg hover-tone-info-fg cursor-pointer inline-flex items-center justify-center p-0.5 rounded hover-tone-info-bg transition" data-agent-id="${escapeHtml(agentId)}" title="Notiz: ${escapeHtml(agent.notes)} (klicken zum Bearbeiten im Baum)">
            <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
          </span>
        ` : `
          <span class="text-[var(--text-subtle)] opacity-15 inline-flex items-center justify-center p-0.5" title="Keine Notiz (Agent im Baum auswählen)">
            <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
          </span>
        `}
      </td>

      <!-- Backlog Symbol (falls verknüpft) -->
      <td class="py-1.5 px-1.5 text-center whitespace-nowrap">
        ${linkedTaskIds.length > 0 ? `
          <span class="btn-cell-select-agent tone-warning-fg hover-tone-warning-fg cursor-pointer inline-flex items-center space-x-0.5 p-0.5 rounded hover-tone-warning-bg transition" data-agent-id="${escapeHtml(agentId)}" title="${linkedTaskIds.length} verknüpfte(r) Task(s): #${linkedTaskIds.join(', #')}">
            <i data-lucide="pin" class="w-3.5 h-3.5"></i>
            <span class="text-[9px] font-bold font-mono">${linkedTaskIds.length}</span>
          </span>
        ` : `
          <span class="text-[var(--text-subtle)] opacity-15 inline-flex items-center justify-center p-0.5" title="Kein Backlog-Task (Agent im Baum auswählen)">
            <i data-lucide="pin" class="w-3.5 h-3.5"></i>
          </span>
        `}
      </td>

      <!-- Typ -->
      <td class="py-1.5 px-2 whitespace-nowrap">
        <span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[var(--text-muted)]">
          ${escapeHtml(agentVersion)}
        </span>
        <div class="text-[9px] text-[var(--text-subtle)] mt-0.5">${escapeHtml(agent.agent_type || 'docker')}</div>
      </td>

      <!-- Executoren (kompakte Tags, Versionen bei Hover / Klick) -->
      <td class="py-1.5 px-2 whitespace-nowrap">
        <div class="flex items-center space-x-1">
          ${hasK6 ? `
            <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold tone-success-bg tone-success-fg border tone-success-bd cursor-pointer hover-tone-success-bg-strong transition" title="Grafana k6 (${escapeHtml(k6Version)})">
              k6
            </span>
          ` : `
            <button class="btn-quick-install-executor px-1.5 py-0.5 rounded text-[10px] tone-neutral-solid hover-tone-neutral-solid border border-dashed tone-neutral-bd" data-agent-id="${escapeHtml(agentId)}" data-engine="k6" title="k6 installieren">
              +k6
            </button>
          `}

          ${hasJMeter ? `
            <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold tone-warning-bg tone-warning-fg border tone-warning-bd cursor-pointer hover-tone-warning-bg-strong transition" title="Apache JMeter (${escapeHtml(jmeterVersion)})">
              JM
            </span>
          ` : `
            <button class="btn-quick-install-executor px-1.5 py-0.5 rounded text-[10px] tone-neutral-solid hover-tone-neutral-solid border border-dashed tone-neutral-bd" data-agent-id="${escapeHtml(agentId)}" data-engine="jmeter" title="JMeter installieren">
              +JM
            </button>
          `}

          ${hasJava ? `<span class="px-1 py-0.5 rounded text-[9px] font-medium tone-neutral-solid tone-neutral-fg-strong cursor-pointer hover-tone-neutral-solid transition" title="Java Runtime: ${escapeHtml(versions.java || 'OpenJDK 17')}">Java</span>` : ''}
          ${hasGit ? `<span class="px-1 py-0.5 rounded text-[9px] font-medium tone-neutral-solid tone-neutral-fg-strong cursor-pointer hover-tone-neutral-solid transition" title="Git Version: ${escapeHtml(versions.git || 'vorhanden')}">Git</span>` : ''}
        </div>
      </td>

      <td class="py-1.5 px-3 whitespace-nowrap">
        <div class="w-14">
          <div class="text-[10px] font-mono text-[var(--text-muted)] flex justify-between">
            <span>${agent.cpu_cores || 1}C</span>
            <span>${cpuPercent.toFixed(0)}%</span>
          </div>
          <div class="w-full bg-[var(--bg-elevated)] h-1 rounded-full overflow-hidden mt-0.5">
            <div class="h-full ${cpuPercent > 80 ? 'tone-danger-solid' : 'tone-primary-solid'}" style="width: ${Math.min(100, Math.max(0, cpuPercent))}%"></div>
          </div>
        </div>
      </td>

      <td class="py-1.5 px-3 whitespace-nowrap">
        <div class="w-14">
          <div class="text-[10px] font-mono text-[var(--text-muted)] flex justify-between">
            <span>${memoryMb ? (memoryMb / 1024).toFixed(0) : 1}G</span>
            <span>${memPercent.toFixed(0)}%</span>
          </div>
          <div class="w-full bg-[var(--bg-elevated)] h-1 rounded-full overflow-hidden mt-0.5">
            <div class="h-full ${memPercent > 80 ? 'tone-danger-solid' : 'tone-success-solid'}" style="width: ${Math.min(100, Math.max(0, memPercent))}%"></div>
          </div>
        </div>
      </td>

      <td class="py-1.5 px-3 whitespace-nowrap font-mono font-semibold tone-accent-fg text-xs">
        ${maxVus}
      </td>

      <!-- Inline Aktionen Dropdown -->
      <td class="py-1.5 px-3 whitespace-nowrap text-right" onclick="event.stopPropagation()">
        <div class="flex items-center justify-end space-x-1">
          <select class="select-inline-agent-action text-[10px] font-medium rounded px-2 py-0.5 bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] hover-tone-primary-bd cursor-pointer focus:outline-none shadow-xs" data-agent-id="${escapeHtml(agentId)}">
            <option value="" disabled selected>⚡ Aktionen...</option>
            <option value="restart">🔄 Neustart</option>
            <option value="toggle">${agent.is_disabled ? '▶️ Aktivieren' : '⏸️ Deaktivieren'}</option>
            <option value="open_logs">📜 Logs unten</option>
            <option value="open_cli">💻 CLI unten</option>
            <option value="inspector">${isSelected ? '✖️ Inspector schließen' : '🔍 Details im Inspector'}</option>
          </select>
        </div>
      </td>
    </tr>
  `;
}

