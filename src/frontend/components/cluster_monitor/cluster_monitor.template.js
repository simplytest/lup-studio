/**
 * cluster_monitor.template.js
 * Reine Template-Funktionen für das Lasttest-Cluster & Agenten-Management.
 * Strikte Clean-Code-Trennung: Reines HTML, keine DOM-Zugriffe, keine Event-Listener.
 * 
 * Features:
 *   - Sidebar: Baum mit "Gesamtes Cluster" und "Agenten-Gruppen" (1:1 Modell) inklusive aufgeklappter Agenten-Nodes
 *   - Detail-Inspector: Tabs für Specs & Schnellaktivitäten (Restart, Deaktivieren, Gruppe wechseln),
 *     Notizen & Backlog-Task Verknüpfung, Ausführungs- & Workspace-Konfiguration (Root Folder, Retention, Transfer, Clearinghouse)
 */

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const SPEED_PRESETS = [
  '1 Gbit/s LAN',
  '100 Mbit/s LAN',
  '10 Gbit/s Rechenzentrum',
  'DSL 50 Mbit/s',
  'ISDN (128 kbit/s)',
  'ISDN (64 kbit/s)',
  'Modem V.90 (56 kbit/s)'
];

/**
 * 1. SIDEBAR-TEMPLATE (Links anstelle des Projektbaums im VS Code-Style)
 */
export function renderClusterSidebarTemplate({
  agents = [],
  selectedTreeNode = 'ALL',
  selectedAgentId = null,
  groups = [],
  collapsedNodes = new Set(),
  listenerInfo = null,
  sidebarWidth = 260,
  backlogTasks = [],
  propertiesHeight = 220
}) {
  const totalAgents = agents.length;
  const onlineAgents = agents.filter(a => a.status !== 'OFFLINE' && a.is_online !== false && !a.is_disabled);
  const runningAgents = agents.filter(a => a.status === 'RUNNING');
  const bookedAgents = agents.filter(a => a.status === 'BOOKED');
  const idleAgents = agents.filter(a => a.status === 'IDLE' && !a.is_disabled);
  const disabledAgents = agents.filter(a => a.is_disabled || a.status === 'DISABLED');
  const offlineAgents = agents.filter(a => (a.status === 'OFFLINE' || a.is_online === false) && !a.is_disabled);

  const selectedAgent = selectedAgentId ? agents.find(a => String(a.id || a.agent_id) === String(selectedAgentId)) : null;

  const dockerCount = agents.filter(a => (a.agent_type || '').includes('docker')).length;
  const linuxCount = agents.filter(a => (a.agent_type || '').includes('linux') && !(a.agent_type || '').includes('docker')).length;
  const winCount = agents.filter(a => (a.agent_type || '').includes('windows')).length;

  const k6Count = agents.filter(a => {
    const caps = a.capabilities_json || a.capabilities || {};
    return Boolean(caps.k6) || (caps.engines && caps.engines.includes('k6'));
  }).length;

  const jmeterCount = agents.filter(a => {
    const caps = a.capabilities_json || a.capabilities || {};
    return Boolean(caps.jmeter) || (caps.engines && caps.engines.includes('jmeter'));
  }).length;

  const listenerPort = listenerInfo 
    ? (listenerInfo.cluster_listener_port || listenerInfo.listener_port || 9110) 
    : 9110;

  // 1:1 Gruppen-Modell: Jeder Agent gehört genau einer Gruppe an (Default Group als Standard)
  const groupMap = new Map();
  groupMap.set('Default Group', []);

  // Übernommene Gruppen initialisieren
  groups.forEach(g => {
    const gName = typeof g === 'string' ? g : g.name;
    if (gName && !groupMap.has(gName)) {
      groupMap.set(gName, []);
    }
  });

  // Agenten exakt ihrer einen Gruppe zuordnen
  agents.forEach(a => {
    const grp = a.group_name || (a.groups && a.groups[0]) || 'Default Group';
    if (!groupMap.has(grp)) {
      groupMap.set(grp, []);
    }
    groupMap.get(grp).push(a);
  });

  const allGroups = Array.from(groupMap.entries()).map(([name, nodeAgents]) => ({
    name,
    count: nodeAgents.length,
    agents: nodeAgents
  }));

  const isAllCollapsed = collapsedNodes.has('ALL');

  return `
    <div id="cluster-sidebar-wrap" class="h-full flex flex-col justify-between bg-[var(--bg-subtle)] text-[var(--text-main)] select-none shrink-0 text-xs relative border-r border-[var(--border-color)]" style="width: ${sidebarWidth}px;">
      <!-- VERTICAL SPLITTER (DRAG HANDLE ZUM VERGRÖSSERN / VERKLEINERN DER SEITENLEISTE) -->
      <div id="cluster-sidebar-splitter" class="absolute top-0 -right-1 w-2 h-full cursor-ew-resize z-30 hover:bg-indigo-500/60 transition-colors" title="Klicken und ziehen, um die Seitenleiste zu vergrößern / verkleinern"></div>

      <!-- Tree Body -->
      <div class="flex-1 overflow-y-auto p-3 space-y-4 min-h-[140px]">
        <!-- Tree Header -->
        <div class="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)] flex items-center justify-between pb-1 border-b border-[var(--border-color)]">
          <div class="flex items-center space-x-1.5">
            <i data-lucide="network" class="w-3.5 h-3.5 text-indigo-400"></i>
            <span>CLUSTER NAVIGATOR</span>
          </div>
          <span class="text-[10px] font-mono text-indigo-400 font-semibold bg-indigo-500/10 px-1.5 py-0.5 rounded border border-indigo-500/20">
            ${totalAgents} Nodes
          </span>
        </div>

        <!-- 1. Gesamtes Cluster (Klick selektiert das gesamte Cluster) -->
        <div class="space-y-0.5 text-xs">
          <div class="group px-2.5 py-1.5 rounded cursor-pointer flex items-center justify-between transition-colors ${selectedTreeNode === 'ALL' ? 'bg-indigo-600 text-white font-medium shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'}" data-tree-node="ALL">
            <div class="flex items-center space-x-2 truncate flex-1">
              <i data-lucide="server" class="w-3.5 h-3.5 shrink-0 ${selectedTreeNode === 'ALL' ? 'text-white' : 'text-indigo-400'}"></i>
              <span class="truncate font-semibold">Gesamtes Cluster</span>
            </div>
            <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full ${selectedTreeNode === 'ALL' ? 'bg-indigo-800 text-white' : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]'}">
              ${totalAgents}
            </span>
          </div>
        </div>

        <!-- 2. AGENTEN-GRUPPEN (1:1 Modell mit aufklappbaren Gruppen-Ordnern) -->
        <div class="space-y-0.5 text-xs border-t border-[var(--border-color)] pt-3">
          <div class="flex items-center justify-between mb-1.5 px-1">
            <div class="text-[9px] uppercase tracking-wider text-[var(--text-subtle)] font-medium flex items-center space-x-1">
              <i data-lucide="folder-git-2" class="w-3 h-3 text-purple-400"></i>
              <span>Agenten-Gruppen (1:1)</span>
            </div>
            <button id="btn-tree-create-group" class="text-[10px] text-purple-400 hover:text-purple-300 flex items-center space-x-0.5 px-1.5 py-0.5 rounded hover:bg-[var(--bg-elevated)] font-medium" title="Neue Gruppe erstellen">
              <i data-lucide="plus" class="w-3 h-3"></i>
              <span>Neu</span>
            </button>
          </div>

          ${allGroups.map(g => {
            const nodeId = 'GROUP:' + g.name;
            const isSelected = selectedTreeNode === nodeId;
            const isGroupCollapsed = collapsedNodes.has(nodeId);
            return `
              <div class="space-y-0.5">
                <!-- Gruppen-Ordner Kopf (Dropzone für Agenten) -->
                <div class="tree-group-dropzone group px-2 py-1.5 rounded cursor-pointer flex items-center justify-between transition-all border border-transparent ${isSelected ? 'bg-purple-600 text-white font-medium shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'}" data-drop-group="${escapeHtml(g.name)}" title="Agenten hierher ziehen, um sie der Gruppe '${escapeHtml(g.name)}' zuzuweisen">
                  <div class="flex items-center space-x-1.5 truncate flex-1" data-tree-node="${escapeHtml(nodeId)}">
                    <button class="btn-toggle-tree-collapse p-0.5 hover:text-white" data-collapse-id="${escapeHtml(nodeId)}" title="${isGroupCollapsed ? 'Aufklappen' : 'Zuklappen'}">
                      <i data-lucide="${isGroupCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
                    </button>
                    <i data-lucide="${isGroupCollapsed ? 'folder' : 'folder-open'}" class="w-3.5 h-3.5 text-purple-400 shrink-0"></i>
                    <span class="truncate font-semibold">${escapeHtml(g.name)}</span>
                  </div>
                  <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full ${isSelected ? 'bg-purple-800 text-white' : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]'}">
                    ${g.count}
                  </span>
                </div>

                <!-- Untergeordnete Agenten dieser Gruppe -->
                ${!isGroupCollapsed ? `
                  <div class="pl-3.5 border-l border-purple-500/30 ml-2 space-y-0.5 pt-0.5">
                    ${g.agents.length === 0 ? `
                      <div class="text-[10px] text-[var(--text-subtle)] italic px-2 py-0.5">Keine Agenten in dieser Gruppe</div>
                    ` : g.agents.map(agent => renderAgentTreeNode(agent, selectedAgentId, allGroups)).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- HORIZONTALER SPLITTER FÜR EIGENSCHAFTEN -->
      <div id="cluster-tree-prop-splitter" class="h-1.5 w-full bg-[var(--border-color)] hover:bg-purple-500/60 cursor-ns-resize transition-colors shrink-0" title="Höhe der Agenten-Eigenschaften anpassen"></div>

      <!-- AGENT EIGENSCHAFTEN (Notizen, Backlog & Gruppe) -->
      ${renderAgentPropertiesPanel({ selectedAgent, groups, backlogTasks, propertyPanelHeight: propertiesHeight })}

      <!-- Sidebar Footer (Listener Port & Add Agent) -->
      <div class="shrink-0 p-3 border-t border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
        <div class="bg-[var(--bg-elevated)] p-2 rounded border border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <span class="relative flex h-2 w-2">
              <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)]">Listener Port</span>
          </div>
          <span class="text-xs font-mono font-bold text-emerald-400">:${listenerPort}</span>
        </div>

        <button id="btn-tree-add-agent" class="w-full btn py-1.5 px-2 text-xs bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 rounded flex items-center justify-center space-x-1.5 transition-colors font-medium">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          <span>Agent anbinden</span>
        </button>
      </div>
    </div>
  `;
}

/**
 * Eigenschaftsleiste für den selektierten Agenten im Baum unten
 */
export function renderAgentPropertiesPanel({ selectedAgent, groups = [], backlogTasks = [], propertyPanelHeight = 220 }) {
  if (!selectedAgent) {
    return `
      <div id="cluster-tree-agent-properties" class="shrink-0 bg-[var(--bg-surface)] border-t border-[var(--border-color)] p-3 text-center text-[10px] text-[var(--text-subtle)] italic flex flex-col items-center justify-center" style="height: ${propertyPanelHeight}px;">
        <i data-lucide="sliders" class="w-4 h-4 mb-1 text-[var(--text-muted)]"></i>
        <span>Wähle einen Agenten im Baum oder in der Tabelle, um Notiz, Backlog & Gruppe zu bearbeiten.</span>
      </div>
    `;
  }

  const agentId = selectedAgent.id || selectedAgent.agent_id || '';
  const currentGroup = selectedAgent.group_name || (selectedAgent.groups && selectedAgent.groups[0]) || 'Default Group';
  const cfg = selectedAgent.config || selectedAgent.config_json || {};
  const linkedTaskIds = (cfg.backlog_task_ids || []).map(String);
  const linkedTasks = backlogTasks.filter(t => linkedTaskIds.includes(String(t.id)));

  const groupNames = Array.from(new Set([
    'Default Group',
    ...groups.map(g => (typeof g === 'string' ? g : g.name)).filter(Boolean)
  ]));

  const speedPresets = SPEED_PRESETS;

  return `
    <div id="cluster-tree-agent-properties" class="shrink-0 bg-[var(--bg-surface)] border-t border-[var(--border-color)] flex flex-col overflow-hidden text-xs select-none" style="height: ${propertyPanelHeight}px;">
      <!-- Header -->
      <div class="px-3 py-1.5 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-1.5 truncate">
          <i data-lucide="sliders" class="w-3.5 h-3.5 text-purple-400 shrink-0"></i>
          <span class="font-bold text-[10px] uppercase text-[var(--text-main)] truncate" title="${escapeHtml(selectedAgent.hostname || agentId)}">${escapeHtml(selectedAgent.hostname || agentId)}</span>
        </div>
        <button id="btn-tree-prop-close" class="text-[var(--text-muted)] hover:text-[var(--text-main)] p-0.5 rounded cursor-pointer" title="Auswahl aufheben">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <!-- Properties Scroll Form -->
      <div class="p-2.5 space-y-2 overflow-y-auto flex-1">
        
        <!-- Notiz -->
        <div class="space-y-0.5">
          <div class="flex items-center justify-between">
            <label class="text-[9px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
              <i data-lucide="file-text" class="w-3 h-3 text-sky-400"></i>
              <span>Notiz</span>
            </label>
            <span class="text-[8px] text-[var(--text-subtle)]">Auto-Save</span>
          </div>
          <textarea id="tree-prop-agent-notes" data-agent-id="${escapeHtml(agentId)}" rows="2" class="w-full text-xs p-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[var(--text-main)] focus:border-sky-500 focus:outline-none resize-none" placeholder="Notiz für Agenten eingeben...">${escapeHtml(selectedAgent.notes || '')}</textarea>
        </div>

        <!-- Backlog Tasks (Checkbox-Dropdown & Direktlinks) -->
        <div class="space-y-1">
          <div class="flex items-center justify-between">
            <label class="text-[9px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
              <i data-lucide="pin" class="w-3 h-3 text-amber-400"></i>
              <span>Backlog-Tasks</span>
            </label>
            <span class="text-[9px] font-mono px-1.5 py-0.2 rounded-full ${linkedTasks.length > 0 ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'text-[var(--text-subtle)]'}">
              ${linkedTasks.length} verknüpft
            </span>
          </div>

          <!-- Dropdown Toggle Button -->
          <div class="relative">
            <button 
              type="button" 
              id="btn-toggle-backlog-dropdown" 
              class="w-full text-left text-xs py-1.5 px-2.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[var(--text-main)] hover:border-amber-500/50 flex items-center justify-between cursor-pointer transition-colors shadow-xs"
              title="Klicken, um Backlog-Tasks per Checkbox zu verbinden oder zu trennen"
            >
              <span class="truncate text-[11px] ${linkedTasks.length > 0 ? 'text-amber-300 font-medium' : 'text-[var(--text-muted)]'}">
                ${linkedTasks.length > 0 ? `📌 ${linkedTasks.length} Task(s) ausgewählt` : 'Tasks verknüpfen / trennen...'}
              </span>
              <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 ml-1"></i>
            </button>

            <!-- Dropdown Liste mit Checkboxen -->
            <div 
              id="dropdown-backlog-tasks-menu" 
              class="hidden absolute left-0 right-0 top-full mt-1 z-50 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-md shadow-2xl max-h-52 overflow-y-auto p-1 space-y-0.5 text-xs select-none"
            >
              ${backlogTasks.length === 0 ? `
                <div class="text-[11px] text-[var(--text-muted)] italic p-2.5 text-center">Keine Backlog-Tasks vorhanden</div>
              ` : backlogTasks.map(t => {
                const isLinked = linkedTaskIds.includes(String(t.id));
                return `
                  <label class="flex items-center space-x-2 px-2 py-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer text-xs transition-colors">
                    <input 
                      type="checkbox" 
                      class="cb-toggle-agent-task rounded border-zinc-600 text-amber-500 focus:ring-0 cursor-pointer shrink-0" 
                      data-agent-id="${escapeHtml(agentId)}" 
                      data-task-id="${escapeHtml(String(t.id))}" 
                      ${isLinked ? 'checked' : ''} 
                    />
                    <span class="font-mono text-amber-400 font-semibold text-[10px] shrink-0">#${escapeHtml(String(t.id))}</span>
                    <span class="truncate text-[11px] text-[var(--text-main)] flex-1" title="${escapeHtml(t.title || t.name || '')}">${escapeHtml(t.title || t.name || '')}</span>
                    <span class="text-[9px] font-mono px-1 py-0.2 rounded bg-[var(--bg-surface)] text-[var(--text-subtle)] shrink-0">${escapeHtml(t.status || 'todo')}</span>
                  </label>
                `;
              }).join('')}
            </div>
          </div>
        </div>

        <!-- Gruppe Dropdown -->
        <div class="space-y-0.5">
          <label class="text-[9px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
            <i data-lucide="folder-git-2" class="w-3 h-3 text-purple-400"></i>
            <span>Gruppe</span>
          </label>
          <select id="tree-prop-agent-group" data-agent-id="${escapeHtml(agentId)}" class="w-full text-xs font-medium py-1 px-2 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[var(--text-main)] focus:border-purple-500 focus:outline-none cursor-pointer leading-normal">
            ${groupNames.map(gn => `<option value="${escapeHtml(gn)}" ${gn === currentGroup ? 'selected' : ''}>${escapeHtml(gn)}</option>`).join('')}
          </select>
        </div>

      </div>
    </div>
  `;
}

/**
 * Einzelner Agent-Blattknoten im Baum (analog zu Skripten im Projektbaum)
 * Unterstützt Drag & Drop in Gruppen sowie ein kompaktes Schnell-Verschiebe-Menü
 */
function renderAgentTreeNode(agent, selectedAgentId, allGroups = []) {
  const agentId = agent.id || agent.agent_id || '';
  const isSelected = selectedAgentId === agentId;
  const isBooked = agent.status === 'BOOKED' || Boolean(agent.booking_info);
  const status = agent.is_disabled ? 'DISABLED' : (agent.status || (agent.is_online ? 'IDLE' : 'OFFLINE'));

  let statusColor = 'bg-zinc-500';
  if (status === 'IDLE') statusColor = 'bg-emerald-500';
  else if (status === 'RUNNING') statusColor = 'bg-rose-500 animate-pulse';
  else if (isBooked) statusColor = 'bg-blue-500';
  else if (status === 'DISABLED') statusColor = 'bg-amber-500';

  let typeIcon = 'box';
  if ((agent.agent_type || '').includes('windows')) typeIcon = 'monitor';
  else if ((agent.agent_type || '').includes('linux') && !(agent.agent_type || '').includes('docker')) typeIcon = 'terminal';

  const bookingTooltip = agent.booking_info?.name ? ` [Gebucht für ${agent.booking_info.name}]` : (isBooked ? ' [Gebucht]' : '');
  const agentGroup = agent.group_name || 'Default Group';

  return `
    <div 
      class="tree-agent-item group px-2 py-1 rounded cursor-pointer flex items-center justify-between text-xs transition-colors select-none ${
        isSelected 
          ? 'bg-indigo-600 text-white font-medium shadow-sm' 
          : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'
      }"
      data-agent-id="${escapeHtml(agentId)}"
      data-agent-group="${escapeHtml(agentGroup)}"
      draggable="true"
      title="${escapeHtml(agent.hostname)} (${escapeHtml(agent.physical_ip || agent.ip_address)})${escapeHtml(bookingTooltip)} – Ziehen, um Gruppe zu wechseln"
    >
      <div class="flex items-center space-x-1.5 truncate flex-1 min-w-0">
        <span class="w-1.5 h-1.5 rounded-full ${statusColor} shrink-0"></span>
        <i data-lucide="${typeIcon}" class="w-3 h-3 text-[var(--text-subtle)] shrink-0"></i>
        <span class="truncate font-mono text-[11px]">${escapeHtml(agent.hostname || agentId)}</span>
        ${isBooked ? `
          <span class="text-[8px] font-semibold text-blue-300 bg-blue-500/20 px-1 py-0.2 rounded border border-blue-400/30 shrink-0">
            gebucht
          </span>
        ` : ''}
      </div>

      <!-- Quick Move Dropdown & CPU Cores -->
      <div class="flex items-center space-x-1 shrink-0 ml-1">
        <select 
          class="tree-quick-move-select text-[9px] bg-transparent text-[var(--text-subtle)] hover:text-[var(--text-main)] opacity-40 group-hover:opacity-100 border border-transparent hover:border-[var(--border-color)] rounded px-0.5 py-0.2 cursor-pointer transition-opacity" 
          data-agent-id="${escapeHtml(agentId)}" 
          title="Agent in andere Gruppe verschieben"
          onclick="event.stopPropagation()"
        >
          <option value="" disabled selected>📂</option>
          ${allGroups.map(g => {
            const gn = g.name || g;
            return `<option value="${escapeHtml(gn)}" ${gn === agentGroup ? 'disabled' : ''} class="bg-[var(--bg-elevated)] text-[var(--text-main)]">→ ${escapeHtml(gn)}</option>`;
          }).join('')}
        </select>
        <span class="text-[9px] font-mono text-[var(--text-subtle)] truncate">${agent.cpu_cores || 1}C</span>
      </div>
    </div>
  `;
}

function renderTreeNode(nodeId, label, count, icon, activeNode, colorClass = '') {
  const isActive = activeNode === nodeId;
  return `
    <div 
      class="tree-node-item px-2 py-1.5 rounded cursor-pointer flex items-center justify-between text-xs transition-colors ${
        isActive 
          ? 'bg-indigo-600 text-white font-medium shadow-sm' 
          : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'
      }"
      data-tree-node="${escapeHtml(nodeId)}"
    >
      <div class="flex items-center space-x-2 truncate">
        <i data-lucide="${escapeHtml(icon)}" class="w-3.5 h-3.5 shrink-0 ${colorClass}"></i>
        <span class="truncate">${escapeHtml(label)}</span>
      </div>
      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full ${isActive ? 'bg-indigo-800 text-white' : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]'}">
        ${count}
      </span>
    </div>
  `;
}

function renderFilterPill(nodeId, label, count, icon, activeNode, colorClass = '') {
  const isActive = activeNode === nodeId;
  return `
    <button 
      class="cluster-filter-pill px-2.5 py-1 rounded-md text-xs font-medium border flex items-center space-x-1.5 transition-all select-none ${
        isActive 
          ? 'bg-indigo-600 text-white border-indigo-500 font-semibold shadow-sm ring-1 ring-indigo-400/30' 
          : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-main)] border-[var(--border-color)]'
      }"
      data-filter-tag="${escapeHtml(nodeId)}"
      data-tree-node="${escapeHtml(nodeId)}"
      title="${escapeHtml(label)} (${count})"
    >
      ${icon ? `<i data-lucide="${escapeHtml(icon)}" class="w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : colorClass}"></i>` : ''}
      <span>${escapeHtml(label)}</span>
      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full ${isActive ? 'bg-indigo-800 text-white' : 'bg-[var(--bg-elevated)] text-[var(--text-subtle)] border border-[var(--border-color)]/60'}">
        ${count}
      </span>
    </button>
  `;
}

/**
 * 2. MAIN-TEMPLATE (Zentraler Arbeitsbereich)
 */
export function renderClusterMonitorTemplate({
  agents = [],
  groups = [],
  listenerInfo = null,
  selectedAgentId = null,
  selectedTreeNode = 'ALL',
  selectedStatusFilters = new Set(),
  selectedTechFilters = new Set(),
  statusComboboxOpen = false,
  techComboboxOpen = false,
  activeFilterTag = 'ALL',
  activeInspectorTab = 'OVERVIEW',
  isRefreshing = false,
  searchQuery = '',
  installModalAgent = null,
  bookingModalAgent = null,
  guideModalOpen = false,
  groupModalOpen = false,
  installingEngine = null,
  installError = null,
  installSuccess = null,
  projects = [],
  backlogTasks = [],
  inspectorWidth = 460,
  consoleState = {},
  logsState = {},
  collapsedTableGroups = new Set()
}) {
  const totalAgents = agents.length;
  const onlineAgents = agents.filter(a => a.status !== 'OFFLINE' && a.is_online !== false && !a.is_disabled);
  const runningAgents = agents.filter(a => a.status === 'RUNNING');
  const bookedAgents = agents.filter(a => a.status === 'BOOKED' || Boolean(a.booking_info));
  const idleAgents = agents.filter(a => a.status === 'IDLE' && !a.is_disabled && !a.booking_info);
  const disabledAgents = agents.filter(a => a.is_disabled || a.status === 'DISABLED');
  const offlineAgents = agents.filter(a => (a.status === 'OFFLINE' || a.is_online === false) && !a.is_disabled && !a.booking_info);

  const dockerCount = agents.filter(a => (a.agent_type || '').includes('docker')).length;
  const linuxCount = agents.filter(a => (a.agent_type || '').includes('linux') && !(a.agent_type || '').includes('docker')).length;
  const winCount = agents.filter(a => (a.agent_type || '').includes('windows')).length;

  const k6Count = agents.filter(a => {
    const caps = a.capabilities_json || a.capabilities || {};
    return Boolean(caps.k6) || (caps.engines && caps.engines.includes('k6'));
  }).length;

  const jmeterCount = agents.filter(a => {
    const caps = a.capabilities_json || a.capabilities || {};
    return Boolean(caps.jmeter) || (caps.engines && caps.engines.includes('jmeter'));
  }).length;

  const totalCores = agents.reduce((acc, a) => acc + (a.cpu_cores || 0), 0);
  const totalMemoryMb = agents.reduce((acc, a) => acc + (a.memory_total_mb || a.memory_mb || 0), 0);
  const totalMaxVus = agents.reduce((acc, a) => {
    const caps = a.capabilities_json || a.capabilities || {};
    return acc + (caps.max_vus || 0);
  }, 0);

  const listenerPort = listenerInfo 
    ? (listenerInfo.cluster_listener_port || listenerInfo.listener_port || 9110) 
    : 9110;

  const selectedAgent = selectedAgentId ? agents.find(a => (a.id || a.agent_id) === selectedAgentId) : null;
  const agentGroupName = selectedAgent ? (selectedAgent.group_name || (selectedAgent.groups && selectedAgent.groups[0]) || 'Default Group') : '';

  // Filter agents by tree selection (Linker Navigationsbaum)
  const isTreeGroupSelected = typeof selectedTreeNode === 'string' && selectedTreeNode.startsWith('GROUP:');
  const treeGroupName = isTreeGroupSelected ? selectedTreeNode.substring(6) : '';

  // Aktive Gruppe: Nur wenn explizit eine Gruppe im Navigationsbaum angeklickt wurde!
  const isGroupActive = isTreeGroupSelected;
  const activeGroupName = isTreeGroupSelected ? treeGroupName : '';
  const activeGroupObj = isGroupActive 
    ? (groups.find(g => (typeof g === 'object' ? g.name : g) === activeGroupName) || { 
        name: activeGroupName, 
        network_speed: selectedAgent?.network_speed || '1 Gbit/s LAN',
        is_disabled: false,
        disabled_reason: ''
      })
    : null;
  const speedPresets = SPEED_PRESETS;

  // Basis-Agenten für den aktuellen Baum-Knoten (Gruppe oder Gesamtes Cluster)
  const groupAgents = isTreeGroupSelected
    ? agents.filter(a => {
        const grp = a.group_name || (a.groups && a.groups[0]) || 'Default Group';
        return grp === treeGroupName;
      })
    : agents;

  // Filter-Tag Zähler (kontextsensitiv: innerhalb der Gruppe bzw. des gesamten Clusters)
  const pillTotal = groupAgents.length;
  const pillIdle = groupAgents.filter(a => a.status === 'IDLE' && !a.is_disabled && !a.booking_info).length;
  const pillRunning = groupAgents.filter(a => a.status === 'RUNNING').length;
  const pillBooked = groupAgents.filter(a => a.status === 'BOOKED' || Boolean(a.booking_info)).length;
  const pillDisabled = groupAgents.filter(a => a.is_disabled || a.status === 'DISABLED').length;
  const pillOffline = groupAgents.filter(a => (a.status === 'OFFLINE' || a.is_online === false) && !a.is_disabled && !a.booking_info).length;

  const pillDocker = groupAgents.filter(a => (a.agent_type || '').includes('docker')).length;
  const pillLinux = groupAgents.filter(a => (a.agent_type || '').includes('linux') && !(a.agent_type || '').includes('docker')).length;
  const pillWin = groupAgents.filter(a => (a.agent_type || '').includes('windows')).length;

  const pillK6 = groupAgents.filter(a => {
    const caps = a.capabilities_json || a.capabilities || {};
    return Boolean(caps.k6) || (caps.engines && caps.engines.includes('k6'));
  }).length;

  const pillJMeter = groupAgents.filter(a => {
    const caps = a.capabilities_json || a.capabilities || {};
    return Boolean(caps.jmeter) || (caps.engines && caps.engines.includes('jmeter'));
  }).length;

  // Multi-Select OR-Filter für Status und Technologie
  const statusFilterList = Array.from(selectedStatusFilters || []);
  const techFilterList = Array.from(selectedTechFilters || []);

  const matchesStatus = (a, tag) => {
    if (tag === 'IDLE') return a.status === 'IDLE' && !a.is_disabled && !a.booking_info;
    if (tag === 'RUNNING') return a.status === 'RUNNING';
    if (tag === 'BOOKED') return a.status === 'BOOKED' || Boolean(a.booking_info);
    if (tag === 'DISABLED') return a.is_disabled || a.status === 'DISABLED';
    if (tag === 'OFFLINE') return (a.status === 'OFFLINE' || a.is_online === false) && !a.is_disabled && !a.booking_info;
    return false;
  };

  const matchesTech = (a, tag) => {
    if (tag === 'TYPE_DOCKER') return (a.agent_type || '').includes('docker');
    if (tag === 'TYPE_LINUX') return (a.agent_type || '').includes('linux') && !(a.agent_type || '').includes('docker');
    if (tag === 'TYPE_WINDOWS') return (a.agent_type || '').includes('windows');
    const caps = a.capabilities_json || a.capabilities || {};
    if (tag === 'ENGINE_K6') return Boolean(caps.k6) || (caps.engines && caps.engines.includes('k6'));
    if (tag === 'ENGINE_JMETER') return Boolean(caps.jmeter) || (caps.engines && caps.engines.includes('jmeter'));
    return false;
  };

  const statusLabelsMap = {
    'IDLE': 'Bereit (IDLE)',
    'RUNNING': 'Unter Last',
    'BOOKED': 'Gebucht',
    'DISABLED': 'Deaktiviert',
    'OFFLINE': 'Offline'
  };
  let statusButtonLabel = 'Alle';
  if (statusFilterList.length === 1) {
    statusButtonLabel = statusLabelsMap[statusFilterList[0]] || statusFilterList[0];
  } else if (statusFilterList.length > 1) {
    statusButtonLabel = `${statusFilterList.length} aktiv`;
  }

  const techLabelsMap = {
    'TYPE_DOCKER': 'Docker',
    'TYPE_LINUX': 'Linux Host/VMs',
    'TYPE_WINDOWS': 'Windows Server',
    'ENGINE_K6': 'Grafana k6',
    'ENGINE_JMETER': 'Apache JMeter'
  };
  let techButtonLabel = 'Alle';
  if (techFilterList.length === 1) {
    techButtonLabel = techLabelsMap[techFilterList[0]] || techFilterList[0];
  } else if (techFilterList.length > 1) {
    techButtonLabel = `${techFilterList.length} aktiv`;
  }

  const hasActiveFilters = statusFilterList.length > 0 || techFilterList.length > 0;

  // Filtere Agenten: Status (OR), Technologie (OR) und Volltextsuche
  const filteredAgents = groupAgents.filter(agent => {
    if (statusFilterList.length > 0) {
      if (!statusFilterList.some(st => matchesStatus(agent, st))) return false;
    }
    if (techFilterList.length > 0) {
      if (!techFilterList.some(tc => matchesTech(agent, tc))) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const aId = (agent.id || agent.agent_id || '').toLowerCase();
      const host = (agent.hostname || '').toLowerCase();
      const ip = (agent.ip_address || '').toLowerCase();
      const physIp = (agent.physical_ip || '').toLowerCase();
      const grp = (agent.group_name || 'Default Group').toLowerCase();
      const notes = (agent.notes || '').toLowerCase();
      return aId.includes(q) || host.includes(q) || ip.includes(q) || physIp.includes(q) || grp.includes(q) || notes.includes(q);
    }
    return true;
  });

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] overflow-hidden select-none">
      <!-- 1. Header Toolbar -->
      <div id="cluster-monitor-header" class="shrink-0 px-5 py-3 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center space-x-3">
          <div class="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
            <i data-lucide="server" class="w-4 h-4"></i>
          </div>
          <div>
            <div class="flex items-center space-x-2">
              <h1 class="text-sm font-semibold text-[var(--text-main)] tracking-tight">Lasttest-Cluster & Verteilte Agenten</h1>
              <span class="px-2 py-0.5 text-[10px] font-medium rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                ${onlineAgents.length}/${totalAgents} Aktiv
              </span>
            </div>
            <p class="text-[11px] text-[var(--text-muted)]">Verteilte Lastgeneratoren, 1:1 Gruppen-Clustering, Lifecycle-Aktivitäten & SPoT-Ressourcenbooking</p>
          </div>
        </div>

        <div class="flex items-center space-x-2">
          <button id="btn-cluster-guide" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-main)] rounded flex items-center space-x-1.5 transition-colors">
            <i data-lucide="help-circle" class="w-3.5 h-3.5 text-indigo-400"></i>
            <span>Agent anbinden</span>
          </button>
          <button id="btn-cluster-refresh" class="btn px-2.5 py-1 text-xs bg-[var(--btn-bg)] hover:bg-[var(--btn-hover-bg)] border border-[var(--btn-border)] text-[var(--btn-fg)] rounded flex items-center space-x-1.5 transition-colors ${isRefreshing ? 'opacity-50 cursor-not-allowed' : ''}">
            <i data-lucide="rotate-cw" class="w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}"></i>
            <span>Aktualisieren</span>
          </button>
        </div>
      </div>

      <!-- 2. Cluster KPI Ribbon -->
      <div class="shrink-0 px-5 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="radio" class="w-3.5 h-3.5 text-emerald-400 shrink-0"></i>
          <div class="overflow-hidden">
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Listener Port</div>
            <div class="text-xs font-bold text-emerald-400 font-mono truncate">:${listenerPort}</div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="cpu" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Agenten Bereit</div>
            <div class="text-xs font-bold text-[var(--text-main)]">${onlineAgents.length} <span class="text-[10px] text-[var(--text-muted)] font-normal">/ ${totalAgents}</span></div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="activity" class="w-3.5 h-3.5 text-blue-400 shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Rechenleistung</div>
            <div class="text-xs font-bold text-[var(--text-main)]">${totalCores} <span class="text-[10px] text-[var(--text-muted)] font-normal">Cores</span></div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="hard-drive" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Arbeitsspeicher</div>
            <div class="text-xs font-bold text-[var(--text-main)]">${(totalMemoryMb / 1024).toFixed(1)} <span class="text-[10px] text-[var(--text-muted)] font-normal">GB</span></div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="users" class="w-3.5 h-3.5 text-purple-400 shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Kapazität</div>
            <div class="text-xs font-bold text-purple-400">${totalMaxVus.toLocaleString()} <span class="text-[10px] text-[var(--text-muted)] font-normal">VUs</span></div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="flame" class="w-3.5 h-3.5 ${runningAgents.length > 0 ? 'text-rose-400' : 'text-zinc-500'} shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Aktive Läufe</div>
            <div class="text-xs font-bold ${runningAgents.length > 0 ? 'text-rose-400' : 'text-[var(--text-main)]'}">${runningAgents.length} <span class="text-[10px] text-[var(--text-muted)] font-normal">Läufe</span></div>
          </div>
        </div>
      </div>

      <!-- 3. Hauptbereich: Search-Toolbar & High-Density Liste + Inspector -->
      <div class="flex-1 flex flex-col overflow-hidden bg-[var(--bg-app)]">
        <!-- Search & Filter Toolbar in der Mitte (inklusive Gruppen-Eigenschaften bei Gruppenselektion) -->
        <div class="shrink-0 border-b border-[var(--border-color)] bg-[var(--bg-surface)]">
          ${isGroupActive && activeGroupObj ? `
            <!-- GRUPPEN-EIGENSCHAFTEN IM FILTERBEREICH (automatische Vererbung) -->
            <div class="px-4 py-2 bg-[var(--bg-elevated)] border-b border-purple-500/30 flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center space-x-2.5">
                <div class="p-1.5 rounded-lg bg-purple-500/20 text-purple-400 border border-purple-500/30">
                  <i data-lucide="folder-git-2" class="w-4 h-4"></i>
                </div>
                <div>
                  <div class="text-[9px] uppercase tracking-wider text-purple-400 font-bold flex items-center space-x-1">
                    <span>Gruppe Eigenschaften</span>
                    <span class="text-[8px] text-emerald-400 font-medium">• ⚡ Automatische Vererbung</span>
                  </div>
                  <div class="text-xs font-bold text-[var(--text-main)] flex items-center space-x-2">
                    <span class="text-sm">${escapeHtml(activeGroupName)}</span>
                    <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 font-normal">
                      ${agents.filter(a => (a.group_name || (a.groups && a.groups[0]) || 'Default Group') === activeGroupName).length} Nodes
                    </span>
                    ${selectedAgent ? `
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30 font-normal flex items-center space-x-1">
                        <i data-lucide="server" class="w-2.5 h-2.5"></i>
                        <span>Fokus: ${escapeHtml(selectedAgent.hostname || selectedAgentId)}</span>
                      </span>
                    ` : ''}
                  </div>
                </div>
              </div>

              <!-- Gruppen-Metadaten Inline-Steuerung -->
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <!-- Netzanbindung Dropdown -->
                <div class="flex items-center space-x-1.5 bg-[var(--bg-surface)] px-2.5 py-1 rounded border border-[var(--border-color)]" title="Netzanbindung der Gruppe – wird automatisch an alle Agenten der Gruppe vererbt">
                  <i data-lucide="gauge" class="w-3.5 h-3.5 text-cyan-400 shrink-0"></i>
                  <span class="text-[10px] text-[var(--text-muted)] font-medium shrink-0">Netz:</span>
                  <select id="group-prop-network" data-group-name="${escapeHtml(activeGroupName)}" class="text-xs font-mono bg-transparent text-sky-300 focus:outline-none cursor-pointer py-0.5 pl-1 pr-5 leading-normal">
                    ${speedPresets.map(sp => `<option value="${escapeHtml(sp)}" ${sp === (activeGroupObj.network_speed || '1 Gbit/s LAN') ? 'selected' : ''} class="bg-[var(--bg-elevated)] text-[var(--text-main)]">${escapeHtml(sp)}</option>`).join('')}
                    ${!speedPresets.includes(activeGroupObj.network_speed || '') && activeGroupObj.network_speed ? `<option value="${escapeHtml(activeGroupObj.network_speed)}" selected class="bg-[var(--bg-elevated)] text-[var(--text-main)]">${escapeHtml(activeGroupObj.network_speed)}</option>` : ''}
                  </select>
                </div>

                <!-- Deaktivieren / Wartung Toggle -->
                <label class="flex items-center space-x-1.5 bg-[var(--bg-surface)] px-2.5 py-1 rounded border border-[var(--border-color)] cursor-pointer hover:border-amber-500/50 transition-colors" title="Gruppe deaktivieren / in Wartungsmodus versetzen – vererbt sich sofort an alle Agenten">
                  <input type="checkbox" id="group-prop-disabled" data-group-name="${escapeHtml(activeGroupName)}" ${activeGroupObj.is_disabled ? 'checked' : ''} class="rounded border-zinc-600 text-amber-500 focus:ring-0 cursor-pointer" />
                  <span class="text-xs font-medium ${activeGroupObj.is_disabled ? 'text-amber-400 font-bold' : 'text-[var(--text-muted)]'} flex items-center space-x-1">
                    <i data-lucide="ban" class="w-3 h-3 ${activeGroupObj.is_disabled ? 'text-amber-400' : 'text-[var(--text-subtle)]'}"></i>
                    <span>Deaktiviert / Wartung</span>
                  </span>
                </label>

                <!-- Wartungsgrund / Nachricht -->
                <div class="flex items-center space-x-1.5 bg-[var(--bg-surface)] px-2.5 py-1 rounded border border-[var(--border-color)] min-w-[200px] flex-1 max-w-xs">
                  <i data-lucide="message-square" class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"></i>
                  <input 
                    type="text" 
                    id="group-prop-reason" 
                    data-group-name="${escapeHtml(activeGroupName)}" 
                    value="${escapeHtml(activeGroupObj.disabled_reason || '')}" 
                    placeholder="Wartungsgrund / Nachricht..." 
                    class="text-xs bg-transparent text-[var(--text-main)] placeholder-[var(--text-subtle)] focus:outline-none w-full" 
                  />
                </div>

                <!-- Vererben & Speichern Button -->
                <button id="btn-save-group-properties" data-group-name="${escapeHtml(activeGroupName)}" class="btn px-2.5 py-1 text-xs bg-purple-600 hover:bg-purple-500 text-white font-medium rounded flex items-center space-x-1 transition-colors shadow-sm cursor-pointer" title="Metadaten speichern und an alle Agenten dieser Gruppe vererben">
                  <i data-lucide="git-merge" class="w-3.5 h-3.5"></i>
                  <span>Vererben</span>
                </button>

                <!-- Gruppe löschen (nur falls nicht Default Group) -->
                ${activeGroupName !== 'Default Group' ? `
                  <button id="btn-delete-group" data-group-name="${escapeHtml(activeGroupName)}" class="p-1 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 rounded border border-transparent hover:border-rose-500/30 transition-colors cursor-pointer" title="Gruppe löschen (vorhandene Agenten wechseln zu 'Default Group')">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                ` : ''}

                <div class="w-px h-4 bg-[var(--border-color)]"></div>

                <button id="btn-close-group-properties" class="px-2 py-1 rounded text-xs bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] border border-[var(--border-color)] flex items-center space-x-1 transition-colors cursor-pointer" title="Gruppenleiste schließen">
                  <i data-lucide="x" class="w-3 h-3"></i>
                  <span>Schließen</span>
                </button>
              </div>
            </div>
          ` : ''}

          <!-- Einzeilige Toolbar: Suche + Status-Combobox (OR) + Technologie-Combobox (OR) + Zähler -->
          <div class="px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs border-b border-[var(--border-color)]/60 bg-[var(--bg-surface)] select-none">
            <!-- LINKS: Suche + Comboboxen -->
            <div class="flex items-center space-x-2 flex-1 min-w-0">
              <div class="relative w-56 lg:w-64 shrink-0">
                <i data-lucide="search" class="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"></i>
                <input 
                  id="cluster-search-input" 
                  type="text" 
                  value="${escapeHtml(searchQuery)}" 
                  placeholder="Agent, IP, Hostname suchen..." 
                  class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded pl-8 pr-2.5 py-1 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div class="w-px h-4 bg-[var(--border-color)] shrink-0"></div>

              <!-- Status Combobox Dropdown (OR-Filter) -->
              <div class="relative shrink-0" id="combobox-status-container">
                <button id="btn-toggle-status-combobox" class="px-2.5 py-1 rounded text-xs border flex items-center space-x-1.5 transition-colors cursor-pointer ${statusFilterList.length > 0 ? 'bg-indigo-600/15 border-indigo-500/40 text-indigo-300 font-semibold' : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border-[var(--border-color)]'}" title="Status filtern (Mehrfachauswahl mit OR)">
                  <i data-lucide="filter" class="w-3.5 h-3.5 ${statusFilterList.length > 0 ? 'text-indigo-400' : 'text-[var(--text-muted)]'}"></i>
                  <span>Status: <strong>${escapeHtml(statusButtonLabel)}</strong></span>
                  <i data-lucide="chevron-down" class="w-3 h-3 text-[var(--text-muted)]"></i>
                </button>

                <div id="dropdown-status-menu" class="${statusComboboxOpen ? '' : 'hidden'} absolute left-0 top-full mt-1.5 w-56 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg shadow-xl py-1 z-50 text-xs select-none">
                  <div class="flex items-center justify-between px-3 py-1 border-b border-[var(--border-color)] text-[10px] text-[var(--text-muted)] font-semibold uppercase">
                    <span>Status (OR-Filter)</span>
                    ${statusFilterList.length > 0 ? `
                      <button id="btn-clear-status-filters" class="text-indigo-400 hover:underline cursor-pointer lowercase">abwählen</button>
                    ` : ''}
                  </div>
                  <div class="py-1">
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] text-indigo-600 focus:ring-0 cursor-pointer" data-tag="IDLE" ${statusFilterList.includes('IDLE') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                        <span class="text-[var(--text-main)]">Bereit (IDLE)</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillIdle}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] text-indigo-600 focus:ring-0 cursor-pointer" data-tag="RUNNING" ${statusFilterList.includes('RUNNING') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
                        <span class="text-[var(--text-main)]">Unter Last</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillRunning}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] text-indigo-600 focus:ring-0 cursor-pointer" data-tag="BOOKED" ${statusFilterList.includes('BOOKED') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full bg-blue-500 shrink-0"></span>
                        <span class="text-[var(--text-main)]">Gebucht</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillBooked}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] text-indigo-600 focus:ring-0 cursor-pointer" data-tag="DISABLED" ${statusFilterList.includes('DISABLED') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>
                        <span class="text-[var(--text-main)]">Deaktiviert</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillDisabled}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] text-indigo-600 focus:ring-0 cursor-pointer" data-tag="OFFLINE" ${statusFilterList.includes('OFFLINE') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full bg-zinc-500 shrink-0"></span>
                        <span class="text-[var(--text-main)]">Offline</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillOffline}</span>
                    </label>
                  </div>
                </div>
              </div>

              <!-- Technologie Combobox Dropdown (OR-Filter) -->
              <div class="relative shrink-0" id="combobox-tech-container">
                <button id="btn-toggle-tech-combobox" class="px-2.5 py-1 rounded text-xs border flex items-center space-x-1.5 transition-colors cursor-pointer ${techFilterList.length > 0 ? 'bg-purple-600/15 border-purple-500/40 text-purple-300 font-semibold' : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border-[var(--border-color)]'}" title="Technologie & Plattform filtern (Mehrfachauswahl mit OR)">
                  <i data-lucide="cpu" class="w-3.5 h-3.5 ${techFilterList.length > 0 ? 'text-purple-400' : 'text-[var(--text-muted)]'}"></i>
                  <span>Technologie: <strong>${escapeHtml(techButtonLabel)}</strong></span>
                  <i data-lucide="chevron-down" class="w-3 h-3 text-[var(--text-muted)]"></i>
                </button>

                <div id="dropdown-tech-menu" class="${techComboboxOpen ? '' : 'hidden'} absolute left-0 top-full mt-1.5 w-60 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg shadow-xl py-1 z-50 text-xs select-none">
                  <div class="flex items-center justify-between px-3 py-1 border-b border-[var(--border-color)] text-[10px] text-[var(--text-muted)] font-semibold uppercase">
                    <span>Plattform / Engine (OR)</span>
                    ${techFilterList.length > 0 ? `
                      <button id="btn-clear-tech-filters" class="text-purple-400 hover:underline cursor-pointer lowercase">abwählen</button>
                    ` : ''}
                  </div>
                  <div class="py-1">
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] text-purple-600 focus:ring-0 cursor-pointer" data-tag="TYPE_DOCKER" ${techFilterList.includes('TYPE_DOCKER') ? 'checked' : ''} />
                        <i data-lucide="box" class="w-3.5 h-3.5 text-sky-400 shrink-0"></i>
                        <span class="text-[var(--text-main)]">Docker Container</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillDocker}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] text-purple-600 focus:ring-0 cursor-pointer" data-tag="TYPE_LINUX" ${techFilterList.includes('TYPE_LINUX') ? 'checked' : ''} />
                        <i data-lucide="terminal" class="w-3.5 h-3.5 text-emerald-400 shrink-0"></i>
                        <span class="text-[var(--text-main)]">Linux Host/VMs</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillLinux}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] text-purple-600 focus:ring-0 cursor-pointer" data-tag="TYPE_WINDOWS" ${techFilterList.includes('TYPE_WINDOWS') ? 'checked' : ''} />
                        <i data-lucide="monitor" class="w-3.5 h-3.5 text-blue-400 shrink-0"></i>
                        <span class="text-[var(--text-main)]">Windows Server</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillWin}</span>
                    </label>
                    <div class="my-1 border-t border-[var(--border-color)]"></div>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] text-purple-600 focus:ring-0 cursor-pointer" data-tag="ENGINE_K6" ${techFilterList.includes('ENGINE_K6') ? 'checked' : ''} />
                        <i data-lucide="zap" class="w-3.5 h-3.5 text-purple-400 shrink-0"></i>
                        <span class="text-[var(--text-main)]">Grafana k6</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillK6}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] text-purple-600 focus:ring-0 cursor-pointer" data-tag="ENGINE_JMETER" ${techFilterList.includes('ENGINE_JMETER') ? 'checked' : ''} />
                        <i data-lucide="layers" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
                        <span class="text-[var(--text-main)]">Apache JMeter</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillJMeter}</span>
                    </label>
                  </div>
                </div>
              </div>

              ${hasActiveFilters ? `
                <button id="btn-reset-cluster-filters" class="px-2 py-1 rounded text-[11px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-indigo-400 hover:text-indigo-300 border border-[var(--border-color)] flex items-center space-x-1 transition-colors cursor-pointer shrink-0" title="Alle Filter zurücksetzen">
                  <i data-lucide="rotate-ccw" class="w-3 h-3"></i>
                  <span>Filter zurücksetzen</span>
                </button>
              ` : ''}
            </div>

            <!-- RECHTS: Gefunden X Agenten & Auswahl aufheben -->
            <div class="flex items-center space-x-3 text-xs text-[var(--text-muted)] shrink-0">
              <span>Gefunden: <strong class="text-[var(--text-main)]">${filteredAgents.length}</strong> Agenten</span>
              ${selectedAgent ? `
                <button id="btn-deselect-agent" class="text-xs text-indigo-400 hover:underline cursor-pointer">
                  Auswahl aufheben
                </button>
              ` : ''}
            </div>
          </div>
        </div>

        <!-- High-Density Tabelle mit voller 100% Breite & Inline-Editing (Anforderung 4) -->
        <div class="flex-1 overflow-y-auto" id="cluster-table-panel">
          ${renderClusterTableList(filteredAgents, selectedAgentId, groups, backlogTasks, collapsedTableGroups, isTreeGroupSelected)}
        </div>
      </div>

      <!-- 4. Modals -->
      ${installModalAgent ? renderInstallExecutorModal(installModalAgent, installingEngine, installError, installSuccess) : ''}
      ${bookingModalAgent ? renderBookingModal(bookingModalAgent, projects) : ''}
      ${guideModalOpen ? renderGuideModal(listenerPort) : ''}
      ${groupModalOpen ? renderCreateGroupModal() : ''}
    </div>
  `;
}

/**
 * 3. HIGH-DENSITY TABELLEN-ANSICHT (Mit auf-/zuklappbaren Gruppen-Abschnitten)
 */
function renderClusterTableList(agents, selectedAgentId, groups = [], backlogTasks = [], collapsedTableGroups = new Set(), isTreeGroupSelected = false) {
  if (agents.length === 0) {
    return `
      <div class="h-64 flex flex-col items-center justify-center text-center p-8 text-xs text-[var(--text-muted)]">
        <i data-lucide="search-x" class="w-8 h-8 text-zinc-600 mb-2"></i>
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
        <tr class="table-group-header-row bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors border-t-2 border-b border-purple-500/25" data-group-name="${escapeHtml(grpName)}">
          <td colspan="11" class="py-2 px-3">
            <div class="flex items-center justify-between">
              <div class="flex items-center space-x-2">
                <button type="button" class="btn-toggle-table-group p-0.5 rounded text-purple-400 hover:text-purple-300 cursor-pointer" data-group-name="${escapeHtml(grpName)}" title="${isCollapsed ? 'Gruppe aufklappen' : 'Gruppe zuklappen'}">
                  <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
                </button>
                <div class="p-1 rounded bg-purple-500/15 text-purple-400 border border-purple-500/25 flex items-center justify-center">
                  <i data-lucide="folder-git-2" class="w-3.5 h-3.5"></i>
                </div>
                <span class="font-bold text-xs text-[var(--text-main)]">${escapeHtml(grpName)}</span>
                <span class="text-[10px] font-mono px-2 py-0.2 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/25">
                  ${groupAgents.length} ${groupAgents.length === 1 ? 'Node' : 'Nodes'}
                </span>
                <span class="text-[10px] font-mono px-2 py-0.2 rounded bg-[var(--bg-surface)] text-sky-300 border border-[var(--border-color)] flex items-center space-x-1" title="Netzanbindung dieser Gruppe">
                  <i data-lucide="gauge" class="w-3 h-3 text-cyan-400"></i>
                  <span>${escapeHtml(grpSpeed)}</span>
                </span>
                ${isGrpDisabled ? `
                  <span class="text-[10px] font-bold text-amber-400 bg-amber-500/15 border border-amber-500/30 px-2 py-0.2 rounded flex items-center space-x-1">
                    <i data-lucide="ban" class="w-3 h-3"></i>
                    <span>Wartung</span>
                  </span>
                ` : ''}
              </div>
              <div class="text-[10px] text-[var(--text-subtle)] font-medium">
                ${isCollapsed ? '<span class="text-purple-400">Aufklappen (▾)</span>' : 'Zuklappen (▴)'}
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
    statusDot = `<span class="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shadow-xs" title="Status: Bereit (IDLE)"></span>`;
  } else if (status === 'RUNNING') {
    statusDot = `<span class="relative flex h-2.5 w-2.5 mx-auto" title="Status: Läuft unter Last (RUNNING)"><span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span><span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span></span>`;
  } else if (isBooked) {
    const bookingTitle = agent.booking_info?.name ? `Status: Gebucht für "${escapeHtml(agent.booking_info.name)}"` : 'Status: Gebucht';
    statusDot = `<span class="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block shadow-xs" title="${bookingTitle}"></span>`;
  } else if (status === 'DISABLED') {
    statusDot = `<span class="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block shadow-xs" title="Status: Deaktiviert"></span>`;
  } else {
    statusDot = `<span class="w-2.5 h-2.5 rounded-full bg-zinc-500 inline-block shadow-xs" title="Status: Offline"></span>`;
  }

  const speedPresets = SPEED_PRESETS;

  return `
    <tr 
      class="table-agent-row cursor-pointer transition-colors ${
        isSelected 
          ? 'bg-indigo-950/40 text-white font-medium ring-1 ring-inset ring-indigo-500' 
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
            <span class="text-[8px] font-semibold text-blue-300 bg-blue-500/20 px-1 py-0.2 rounded border border-blue-400/30 truncate max-w-[90px]" title="${escapeHtml(agent.booking_info?.name ? 'Gebucht für: ' + agent.booking_info.name : 'Im Kalender gebucht')}">
              ${escapeHtml(agent.booking_info?.name || 'gebucht')}
            </span>
          ` : ''}
        </div>
        <div class="text-[10px] font-mono text-[var(--text-muted)] truncate max-w-[130px]" title="${escapeHtml(agentId)}">${escapeHtml(agentId)}</div>
      </td>

      <!-- Physische IP & Host -->
      <td class="py-1.5 px-3 whitespace-nowrap">
        <div class="flex items-center space-x-1.5 text-xs font-mono font-medium text-indigo-300">
          <i data-lucide="network" class="w-3 h-3 text-indigo-400"></i>
          <span>${escapeHtml(physicalIp)}</span>
        </div>
        <div class="text-[10px] text-[var(--text-muted)] truncate max-w-[130px]" title="${escapeHtml(physicalHost)}">${escapeHtml(physicalHost)}</div>
      </td>

      <!-- Notiz Symbol (falls vorhanden) -->
      <td class="py-1.5 px-1.5 text-center whitespace-nowrap">
        ${agent.notes ? `
          <span class="btn-cell-select-agent text-sky-400 hover:text-sky-300 cursor-pointer inline-flex items-center justify-center p-0.5 rounded hover:bg-sky-500/10 transition" data-agent-id="${escapeHtml(agentId)}" title="Notiz: ${escapeHtml(agent.notes)} (klicken zum Bearbeiten im Baum)">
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
          <span class="btn-cell-select-agent text-amber-400 hover:text-amber-300 cursor-pointer inline-flex items-center space-x-0.5 p-0.5 rounded hover:bg-amber-500/10 transition" data-agent-id="${escapeHtml(agentId)}" title="${linkedTaskIds.length} verknüpfte(r) Task(s): #${linkedTaskIds.join(', #')}">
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
            <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 cursor-pointer hover:bg-emerald-500/20 transition" title="Grafana k6 (${escapeHtml(k6Version)})">
              k6
            </span>
          ` : `
            <button class="btn-quick-install-executor px-1.5 py-0.5 rounded text-[10px] bg-zinc-800 text-zinc-400 hover:text-white border border-dashed border-zinc-700" data-agent-id="${escapeHtml(agentId)}" data-engine="k6" title="k6 installieren">
              +k6
            </button>
          `}

          ${hasJMeter ? `
            <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 cursor-pointer hover:bg-amber-500/20 transition" title="Apache JMeter (${escapeHtml(jmeterVersion)})">
              JM
            </span>
          ` : `
            <button class="btn-quick-install-executor px-1.5 py-0.5 rounded text-[10px] bg-zinc-800 text-zinc-400 hover:text-white border border-dashed border-zinc-700" data-agent-id="${escapeHtml(agentId)}" data-engine="jmeter" title="JMeter installieren">
              +JM
            </button>
          `}

          ${hasJava ? `<span class="px-1 py-0.5 rounded text-[9px] font-medium bg-zinc-800 text-zinc-300 cursor-pointer hover:bg-zinc-700 transition" title="Java Runtime: ${escapeHtml(versions.java || 'OpenJDK 17')}">Java</span>` : ''}
          ${hasGit ? `<span class="px-1 py-0.5 rounded text-[9px] font-medium bg-zinc-800 text-zinc-300 cursor-pointer hover:bg-zinc-700 transition" title="Git Version: ${escapeHtml(versions.git || 'vorhanden')}">Git</span>` : ''}
        </div>
      </td>

      <td class="py-1.5 px-3 whitespace-nowrap">
        <div class="w-14">
          <div class="text-[10px] font-mono text-[var(--text-muted)] flex justify-between">
            <span>${agent.cpu_cores || 1}C</span>
            <span>${cpuPercent.toFixed(0)}%</span>
          </div>
          <div class="w-full bg-[var(--bg-elevated)] h-1 rounded-full overflow-hidden mt-0.5">
            <div class="h-full ${cpuPercent > 80 ? 'bg-rose-500' : 'bg-indigo-500'}" style="width: ${Math.min(100, Math.max(0, cpuPercent))}%"></div>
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
            <div class="h-full ${memPercent > 80 ? 'bg-rose-500' : 'bg-emerald-500'}" style="width: ${Math.min(100, Math.max(0, memPercent))}%"></div>
          </div>
        </div>
      </td>

      <td class="py-1.5 px-3 whitespace-nowrap font-mono font-semibold text-purple-400 text-xs">
        ${maxVus}
      </td>

      <!-- Inline Aktionen Dropdown -->
      <td class="py-1.5 px-3 whitespace-nowrap text-right" onclick="event.stopPropagation()">
        <div class="flex items-center justify-end space-x-1">
          <select class="select-inline-agent-action text-[10px] font-medium rounded px-2 py-0.5 bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-main)] hover:border-indigo-500 cursor-pointer focus:outline-none shadow-xs" data-agent-id="${escapeHtml(agentId)}">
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
          <span class="w-2 h-2 rounded-full ${isDisabled ? 'bg-amber-400' : 'bg-emerald-400'} shrink-0" title="${isDisabled ? 'Status: Deaktiviert' : 'Status: Aktiv'}"></span>
          <h2 class="font-bold text-sm text-[var(--text-main)] truncate">${escapeHtml(physicalHost)}</h2>
          <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shrink-0">${escapeHtml(agentVersion)}</span>
          
          <!-- Dropdown direkt im Header neben dem Agenten-Namen inkl. CLI & Logs -->
          <div class="relative inline-block ml-1 shrink-0">
            <select class="header-agent-action-dropdown bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold rounded px-2.5 py-1 focus:outline-none focus:border-indigo-500 cursor-pointer shadow-xs transition" data-agent-id="${escapeHtml(agentId)}" title="Aktionen & Tools für diesen Agenten">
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
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'OVERVIEW' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-tab="OVERVIEW">
        Übersicht
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'NOTES_BACKLOG' ? 'border-amber-500 text-amber-400' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-tab="NOTES_BACKLOG">
        Notizen & Backlog (${linkedTasks.length})
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'CONFIG' ? 'border-blue-500 text-blue-400' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-tab="CONFIG">
        Ausführung & Workspace
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'EXECUTORS' ? 'border-emerald-500 text-emerald-400' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-hover)]'}" data-tab="EXECUTORS">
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
              <i data-lucide="layers" class="w-3 h-3 text-purple-400"></i>
              <span>Gruppen-Zugehörigkeit (1:1 Modell)</span>
            </span>
            <span class="text-[10px] text-purple-400 font-medium">Genau 1 Gruppe</span>
          </div>

          <div class="flex items-center space-x-2">
            <select id="select-move-agent-group" class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-purple-500" data-agent-id="${escapeHtml(agentId)}">
              ${groupNames.map(g => `<option value="${escapeHtml(g)}" ${g === currentGroup ? 'selected' : ''}>${escapeHtml(g)}${g === 'Default Group' ? ' (Standard)' : ''}</option>`).join('')}
            </select>
            <button id="btn-save-group-move" class="btn px-3 py-1.5 text-xs bg-purple-600 hover:bg-purple-500 text-white rounded font-medium flex items-center space-x-1" data-agent-id="${escapeHtml(agentId)}">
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
            <div class="text-sm font-mono font-semibold text-indigo-300 mt-1">${escapeHtml(physicalIp)}</div>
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
              <span class="font-mono text-indigo-300 font-semibold">${cpuPercent.toFixed(1)}%</span>
            </div>
            <div class="w-full bg-[var(--bg-surface)] h-2 rounded-full overflow-hidden">
              <div class="h-full bg-indigo-500 rounded-full transition-all duration-500" style="width: ${Math.min(100, Math.max(0, cpuPercent))}%"></div>
            </div>
          </div>

          <div>
            <div class="flex justify-between text-[11px] mb-1">
              <span class="text-[var(--text-muted)]">Arbeitsspeicher (RAM)</span>
              <span class="font-mono text-emerald-300 font-semibold">${memPercent.toFixed(1)}%</span>
            </div>
            <div class="w-full bg-[var(--bg-surface)] h-2 rounded-full overflow-hidden">
              <div class="h-full bg-emerald-500 rounded-full transition-all duration-500" style="width: ${Math.min(100, Math.max(0, memPercent))}%"></div>
            </div>
          </div>
        </div>
      ` : ''}

      ${activeTab === 'NOTES_BACKLOG' ? `
        <!-- Notizen & Dokumentation zum Agenten -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
              <i data-lucide="file-text" class="w-3 h-3 text-amber-400"></i>
              <span>Agenten-Notizen & Dokumentation</span>
            </span>
            <button id="btn-save-agent-notes" class="btn px-2.5 py-1 text-xs bg-amber-600 hover:bg-amber-500 text-white rounded font-medium flex items-center space-x-1" data-agent-id="${escapeHtml(agentId)}">
              <i data-lucide="save" class="w-3 h-3"></i>
              <span>Notiz speichern</span>
            </button>
          </div>
          <textarea 
            id="textarea-agent-notes" 
            rows="5" 
            placeholder="Wichtige Hinweise zum Agenten eintragen (z. B. Netzwerk-Zonenzugehörigkeit, Wartungsfenster, Rack-Position, Hardware-Eigenheiten)..." 
            class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded p-2.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-amber-500 font-sans resize-y"
          >${escapeHtml(agent.notes || '')}</textarea>
        </div>

        <!-- Verknüpfte Backlog-Tasks & Anforderungen -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
              <i data-lucide="check-square" class="w-3 h-3 text-indigo-400"></i>
              <span>Verknüpfte Backlog-Tasks & Anforderungen</span>
            </span>
            <span class="text-[10px] font-mono text-indigo-400 font-semibold">${linkedTasks.length} Tasks</span>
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
                  <i data-lucide="clipboard-list" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
                  <span class="font-medium text-xs text-[var(--text-main)] truncate">${escapeHtml(task.title || `Task #${task.id}`)}</span>
                  <span class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">${escapeHtml(task.status || 'todo')}</span>
                </div>
                <button class="btn-unlink-agent-task text-[var(--text-muted)] hover:text-rose-400 p-1 rounded" data-agent-id="${escapeHtml(agentId)}" data-task-id="${escapeHtml(String(task.id))}" title="Verknüpfung aufheben">
                  <i data-lucide="x" class="w-3 h-3"></i>
                </button>
              </div>
            `).join('')}
          </div>

          <!-- Task hinzufügen Dropdown -->
          <div class="pt-2 border-t border-[var(--border-color)] flex items-center space-x-2">
            <select id="select-add-backlog-task" class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-indigo-500">
              <option value="">-- Backlog-Task auswählen zum Verknüpfen --</option>
              ${backlogTasks
                .filter(t => !linkedTaskIds.includes(String(t.id)))
                .map(t => `<option value="${escapeHtml(String(t.id))}">${escapeHtml(t.title || `Task #${t.id}`)} (${escapeHtml(t.status || 'backlog')})</option>`).join('')}
            </select>
            <button id="btn-link-backlog-task" class="btn px-2.5 py-1.5 text-xs bg-indigo-600 hover:bg-indigo-500 text-white rounded font-medium flex items-center space-x-1" data-agent-id="${escapeHtml(agentId)}">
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
              <i data-lucide="settings" class="w-3 h-3 text-blue-400"></i>
              <span>Ausführungs- & Workspace-Konfiguration</span>
            </span>
            <button id="btn-save-agent-config" class="btn px-2.5 py-1 text-xs bg-blue-600 hover:bg-blue-500 text-white rounded font-medium flex items-center space-x-1" data-agent-id="${escapeHtml(agentId)}">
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
              class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-blue-500"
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
                class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-blue-500"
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
                class="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] font-mono focus:outline-none focus:border-blue-500"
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
                class="mt-0.5 rounded text-indigo-600 focus:ring-0 bg-[var(--bg-surface)] border-[var(--border-color)]"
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
                class="mt-0.5 rounded text-indigo-600 focus:ring-0 bg-[var(--bg-surface)] border-[var(--border-color)]"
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
                ${hasK6 ? `<span class="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-400 font-medium">Installiert</span>` : `<span class="px-1.5 py-0.5 rounded text-[10px] bg-zinc-700 text-zinc-400">Fehlt</span>`}
              </div>
              <p class="text-[11px] font-mono text-[var(--text-muted)] mt-1 truncate max-w-[280px]" title="${escapeHtml(k6Version)}">${escapeHtml(k6Version)}</p>
            </div>
            <button class="btn-quick-install-executor px-2.5 py-1 text-xs bg-indigo-600 hover:bg-indigo-500 text-white rounded font-medium shrink-0" data-agent-id="${escapeHtml(agentId)}" data-engine="k6">
              ${hasK6 ? 'Aktualisieren' : 'Installieren'}
            </button>
          </div>

          <div class="p-3 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] flex items-start justify-between gap-3">
            <div>
              <div class="flex items-center space-x-2">
                <span class="font-semibold text-sm text-[var(--text-main)]">Apache JMeter</span>
                ${hasJMeter ? `<span class="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-400 font-medium">Installiert</span>` : `<span class="px-1.5 py-0.5 rounded text-[10px] bg-zinc-700 text-zinc-400">Fehlt</span>`}
              </div>
              <p class="text-[11px] font-mono text-[var(--text-muted)] mt-1 truncate max-w-[280px]" title="${escapeHtml(jmeterVersion)}">${escapeHtml(jmeterVersion)}</p>
              <p class="text-[10px] text-[var(--text-subtle)] mt-0.5">Runtime: ${escapeHtml(javaVersion)}</p>
            </div>
            <button class="btn-quick-install-executor px-2.5 py-1 text-xs bg-amber-600 hover:bg-amber-500 text-white rounded font-medium shrink-0" data-agent-id="${escapeHtml(agentId)}" data-engine="jmeter">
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
              <span class="w-2 h-2 rounded-full ${isDisabled ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'}"></span>
              <span class="font-mono font-medium text-[var(--text-main)] truncate">${escapeHtml(physicalHost)}</span>
              <span class="text-[10px] text-[var(--text-muted)] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] truncate" title="Aktives Arbeitsverzeichnis">
                <i data-lucide="folder" class="w-3 h-3 inline mr-1 text-cyan-400"></i>${escapeHtml(consoleState.cwd || rootFolder)}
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
              <span class="text-cyan-400 font-mono">1-Klick Ausführung</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 border border-[var(--border-color)] hover:border-cyan-500/40 transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="ls -la">
                ls -la
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 border border-[var(--border-color)] hover:border-cyan-500/40 transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="pwd">
                pwd
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 border border-[var(--border-color)] hover:border-cyan-500/40 transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="mkdir -p test_dir">
                mkdir -p test_dir
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 border border-[var(--border-color)] hover:border-cyan-500/40 transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="df -h">
                df -h
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 border border-[var(--border-color)] hover:border-cyan-500/40 transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="free -m 2>/dev/null || vm_stat">
                free -m
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 border border-[var(--border-color)] hover:border-cyan-500/40 transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="k6 version">
                k6 version
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 border border-[var(--border-color)] hover:border-cyan-500/40 transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="which jmeter 2>/dev/null || jmeter -v">
                jmeter -v
              </button>
              <button class="btn-quick-console-cmd px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover:bg-cyan-950/60 text-cyan-300 hover:text-cyan-200 border border-[var(--border-color)] hover:border-cyan-500/40 transition-colors" data-agent-id="${escapeHtml(agentId)}" data-cmd="uname -a">
                uname -a
              </button>
            </div>
          </div>

          <!-- Terminal Fenster -->
          <div class="flex flex-col bg-zinc-950 border border-zinc-800 rounded-lg overflow-hidden shadow-inner min-h-[320px]">
            <!-- Terminal Header -->
            <div class="px-3 py-1.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-[11px] text-zinc-400 select-none">
              <div class="flex items-center space-x-1.5">
                <span class="w-2.5 h-2.5 rounded-full bg-rose-500/80 inline-block"></span>
                <span class="w-2.5 h-2.5 rounded-full bg-amber-500/80 inline-block"></span>
                <span class="w-2.5 h-2.5 rounded-full bg-emerald-500/80 inline-block"></span>
                <span class="ml-2 font-mono text-[10px] text-zinc-400">agent-shell@${escapeHtml(physicalHost)}</span>
              </div>
              <span class="text-[10px] font-mono text-zinc-500">interactive bash / sh</span>
            </div>

            <!-- Terminal Output History -->
            <div id="agent-terminal-output" class="flex-1 p-3 font-mono text-[11px] leading-relaxed overflow-y-auto space-y-2 select-text text-zinc-200 max-h-[380px]">
              <div class="text-zinc-500 text-[10px] pb-1.5 border-b border-zinc-900">
                Remote-Konsole aktiv für Agent <strong>${escapeHtml(physicalHost)}</strong> (${escapeHtml(physicalIp)}).<br/>
                Arbeitsverzeichnis: <code>${escapeHtml(consoleState.cwd || rootFolder)}</code>. Befehle werden auf dem Agenten ausgeführt.
              </div>
              ${(consoleState.history || []).map(entry => renderConsoleHistoryEntry(entry, physicalHost)).join('')}
              ${consoleState.isExecuting ? `
                <div class="flex items-center space-x-2 text-cyan-400 animate-pulse text-[11px] pt-1">
                  <i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i>
                  <span>Befehl wird auf dem Agenten ausgeführt...</span>
                </div>
              ` : ''}
            </div>

            <!-- Terminal Eingabezeile -->
            <div class="p-2 bg-zinc-900/90 border-t border-zinc-800 flex items-center space-x-2">
              <span class="text-emerald-400 font-mono font-bold text-xs shrink-0 select-none">&gt;</span>
              <input 
                id="agent-terminal-input" 
                type="text" 
                class="flex-1 bg-transparent text-zinc-100 font-mono text-xs focus:outline-none placeholder-zinc-600" 
                placeholder="Befehl eingeben (z.B. mkdir scripts, ls -la, pwd)... [Enter]" 
                autocomplete="off" 
                spellcheck="false"
                ${consoleState.isExecuting ? 'disabled' : ''}
              />
              <button 
                id="btn-exec-agent-terminal" 
                class="px-2.5 py-1 text-xs rounded bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-medium flex items-center space-x-1 shrink-0 transition-colors" 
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
            <div class="p-2.5 rounded bg-rose-950/20 border border-rose-500/30 flex items-center justify-between gap-2">
              <div class="overflow-hidden">
                <div class="flex items-center space-x-1.5">
                  <span class="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                  <span class="text-xs font-semibold text-rose-300">Aktiver Lastlauf</span>
                </div>
                <p class="text-[11px] font-mono text-indigo-300 truncate">${escapeHtml(agent.active_run_id)}</p>
              </div>
              <button class="btn-stop-agent-run px-2.5 py-1 text-xs bg-rose-600 hover:bg-rose-500 text-white rounded font-medium shrink-0" data-agent-id="${escapeHtml(agentId)}" data-run-id="${escapeHtml(agent.active_run_id)}">
                Stoppen
              </button>
            </div>
          ` : ''}

          <!-- Log Toolbar -->
          <div class="p-2 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="flex items-center space-x-1.5">
              <button id="btn-refresh-agent-logs" class="px-2.5 py-1 text-[11px] rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] flex items-center space-x-1 transition-colors" data-agent-id="${escapeHtml(agentId)}">
                <i data-lucide="refresh-cw" class="w-3 h-3 ${logsState.isLoading ? 'animate-spin text-purple-400' : ''}"></i>
                <span>Aktualisieren</span>
              </button>
              <label class="flex items-center space-x-1 text-[11px] text-[var(--text-muted)] cursor-pointer select-none ml-1">
                <input type="checkbox" id="checkbox-agent-logs-autorefresh" class="rounded text-purple-600 focus:ring-0 bg-[var(--bg-surface)] border-[var(--border-color)]" ${logsState.autoRefresh ? 'checked' : ''} />
                <span>Auto (3s)</span>
              </label>
            </div>

            <div class="flex items-center space-x-1.5">
              <input 
                id="input-filter-agent-logs" 
                type="text" 
                value="${escapeHtml(logsState.filter || '')}" 
                placeholder="Logs filtern..." 
                class="w-32 sm:w-44 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-0.5 text-[11px] font-mono text-[var(--text-main)] focus:outline-none focus:border-purple-500" 
              />
              <button id="btn-copy-agent-logs" class="px-2 py-1 text-[11px] rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-white border border-[var(--border-color)] flex items-center space-x-1 transition-colors" title="Logs in Zwischenablage kopieren">
                <i data-lucide="copy" class="w-3 h-3"></i>
                <span>Kopieren</span>
              </button>
            </div>
          </div>

          <!-- Monospace Log Screen -->
          <div class="bg-zinc-950 border border-zinc-800 rounded-lg p-3 font-mono text-[11px] leading-relaxed overflow-y-auto space-y-0.5 select-text text-zinc-300 max-h-[460px] min-h-[260px]" id="agent-log-viewer-screen">
            ${renderLogLines(logsState.lines || [], logsState.filter || '')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

/**
 * Hilfsfunktion zum Rendern eines Eintrags in der interaktiven Agenten-Konsole.
 */
export function renderConsoleHistoryEntry(entry, hostname) {
  const isSuccess = entry.exit_code === 0;
  const exitClass = isSuccess ? 'text-emerald-400' : 'text-rose-400';
  const timeStr = entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString() : '';

  return `
    <div class="space-y-1 pb-2 border-b border-zinc-900 last:border-b-0">
      <div class="flex items-center justify-between text-[10px] text-zinc-500 select-none">
        <div class="flex items-center space-x-1.5 truncate">
          <span class="text-emerald-400 font-bold">agent@${escapeHtml(hostname)}</span>
          <span class="text-zinc-600">:</span>
          <span class="text-cyan-400 truncate">${escapeHtml(entry.cwd || '~')}</span>
          <span class="text-zinc-400 font-bold">$</span>
          <span class="text-zinc-100 font-semibold font-mono">${escapeHtml(entry.command)}</span>
        </div>
        <div class="flex items-center space-x-2 shrink-0">
          <span class="${exitClass} text-[10px] font-mono font-medium">[Code ${entry.exit_code !== undefined ? entry.exit_code : 0}]</span>
          ${entry.duration_ms !== undefined ? `<span class="text-zinc-500 font-mono text-[10px]">${entry.duration_ms}ms</span>` : ''}
          ${timeStr ? `<span class="text-zinc-600 text-[9px]">${escapeHtml(timeStr)}</span>` : ''}
        </div>
      </div>
      ${entry.stdout ? `
        <pre class="text-zinc-300 whitespace-pre-wrap font-mono text-[11px] select-text pl-2 border-l border-zinc-800">${escapeHtml(entry.stdout)}</pre>
      ` : ''}
      ${entry.stderr ? `
        <pre class="text-rose-400 whitespace-pre-wrap font-mono text-[11px] select-text pl-2 border-l border-rose-800/50">${escapeHtml(entry.stderr)}</pre>
      ` : ''}
      ${!entry.stdout && !entry.stderr && isSuccess ? `
        <div class="text-zinc-600 italic text-[10px] pl-2 font-mono">(Keine Ausgabe - Befehl mit Code 0 beendet)</div>
      ` : ''}
    </div>
  `;
}

/**
 * Hilfsfunktion zum Rendern formatierter Zeilen im Log-Viewer.
 */
export function renderLogLines(lines, filter) {
  if (!lines || lines.length === 0) {
    return `<div class="text-zinc-600 italic py-6 text-center select-none font-mono text-xs">Noch keine Log-Einträge geladen. Klicke oben auf 'Aktualisieren'.</div>`;
  }

  const cleanFilter = (filter || '').toLowerCase();
  const filtered = cleanFilter 
    ? lines.filter(l => String(l).toLowerCase().includes(cleanFilter))
    : lines;

  if (filtered.length === 0) {
    return `<div class="text-zinc-600 italic py-6 text-center select-none font-mono text-xs">Keine Logs entsprechen dem Filter "${escapeHtml(filter)}".</div>`;
  }

  return filtered.map((line, idx) => {
    const strLine = String(line);
    let colorClass = 'text-zinc-300';
    if (strLine.includes('[ERROR]') || strLine.includes('ERR') || strLine.includes('Failed')) {
      colorClass = 'text-rose-400 font-medium';
    } else if (strLine.includes('[WARN]') || strLine.includes('WARNING')) {
      colorClass = 'text-amber-300';
    } else if (strLine.includes('[INFO]')) {
      colorClass = 'text-zinc-200';
    } else if (strLine.includes('[DEBUG]')) {
      colorClass = 'text-zinc-500';
    }

    return `
      <div class="flex items-start space-x-2 py-0.5 hover:bg-zinc-900/60 rounded px-1 transition-colors">
        <span class="text-zinc-600 select-none text-[10px] w-7 text-right shrink-0">${idx + 1}</span>
        <span class="${colorClass} whitespace-pre-wrap break-all flex-1 font-mono">${escapeHtml(strLine)}</span>
      </div>
    `;
  }).join('');
}

/**
 * 5. MODALS
 */
function renderInstallExecutorModal(agent, installingEngine, error, success) {
  const agentId = agent.id || agent.agent_id || '';
  const caps = agent.capabilities_json || agent.capabilities || {};
  const physicalHost = agent.hostname || caps.physical_hostname || 'localhost';
  const physicalIp = agent.physical_ip || caps.physical_ip || agent.ip_address || '127.0.0.1';

  return `
    <div id="install-executor-modal" class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col">
        <div class="px-6 py-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-elevated)]">
          <div class="flex items-center space-x-3">
            <div class="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <i data-lucide="package-plus" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="font-semibold text-sm text-[var(--text-main)]">Executor auf Agent installieren</h3>
              <p class="text-xs text-[var(--text-muted)] font-mono">${escapeHtml(physicalHost)} (${escapeHtml(physicalIp)})</p>
            </div>
          </div>
          <button id="btn-close-install-modal" class="text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded hover:bg-[var(--bg-hover)] transition-colors">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-6 space-y-4 text-xs">
          ${error ? `
            <div class="p-3 rounded bg-rose-950/40 border border-rose-500/50 text-rose-300 text-xs flex items-center space-x-2">
              <i data-lucide="alert-triangle" class="w-4 h-4 text-rose-400 shrink-0"></i>
              <span>${escapeHtml(error)}</span>
            </div>
          ` : ''}

          ${success ? `
            <div class="p-3 rounded bg-emerald-950/40 border border-emerald-500/50 text-emerald-300 text-xs flex items-center space-x-2">
              <i data-lucide="check-circle" class="w-4 h-4 text-emerald-400 shrink-0"></i>
              <span>${escapeHtml(success)}</span>
            </div>
          ` : ''}

          <p class="text-[var(--text-muted)]">
            Wähle das Lasttest-Framework, das auf diesem Agenten automatisch installiert werden soll:
          </p>

          <div class="grid grid-cols-2 gap-3">
            <div class="p-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-indigo-500/50 transition-colors flex flex-col justify-between">
              <div>
                <div class="flex items-center space-x-2">
                  <div class="w-6 h-6 rounded bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold text-xs">k6</div>
                  <span class="font-semibold text-[var(--text-main)]">Grafana k6</span>
                </div>
                <p class="text-[11px] text-[var(--text-muted)] mt-2">Modernes JavaScript/TypeScript Lasttest-Tool für hohe VU-Dichten mit minimalem Speicherverbrauch.</p>
              </div>
              <button class="btn-confirm-install-executor mt-4 w-full py-1.5 px-3 bg-purple-600 hover:bg-purple-500 text-white rounded font-medium text-xs flex items-center justify-center space-x-1.5 ${installingEngine ? 'opacity-50 cursor-not-allowed' : ''}" data-agent-id="${escapeHtml(agentId)}" data-engine="k6">
                <i data-lucide="${installingEngine === 'k6' ? 'rotate-cw' : 'download'}" class="w-3.5 h-3.5 ${installingEngine === 'k6' ? 'animate-spin' : ''}"></i>
                <span>${installingEngine === 'k6' ? 'Installiere k6...' : 'k6 installieren'}</span>
              </button>
            </div>

            <div class="p-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-amber-500/50 transition-colors flex flex-col justify-between">
              <div>
                <div class="flex items-center space-x-2">
                  <div class="w-6 h-6 rounded bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-xs">JM</div>
                  <span class="font-semibold text-[var(--text-main)]">Apache JMeter</span>
                </div>
                <p class="text-[11px] text-[var(--text-muted)] mt-2">Klassisches Enterprise-Lasttest-Tool für komplexe HTTP-, JDBC- und SOAP-Szenarien inklusive Java 17.</p>
              </div>
              <button class="btn-confirm-install-executor mt-4 w-full py-1.5 px-3 bg-amber-600 hover:bg-amber-500 text-white rounded font-medium text-xs flex items-center justify-center space-x-1.5 ${installingEngine ? 'opacity-50 cursor-not-allowed' : ''}" data-agent-id="${escapeHtml(agentId)}" data-engine="jmeter">
                <i data-lucide="${installingEngine === 'jmeter' ? 'rotate-cw' : 'download'}" class="w-3.5 h-3.5 ${installingEngine === 'jmeter' ? 'animate-spin' : ''}"></i>
                <span>${installingEngine === 'jmeter' ? 'Installiere JMeter...' : 'JMeter installieren'}</span>
              </button>
            </div>
          </div>
        </div>

        <div class="px-6 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end">
          <button id="btn-close-install-modal-footer" class="px-3 py-1.5 text-xs bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] rounded transition-colors text-[var(--text-main)] font-medium">
            Schließen
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderBookingModal(agent, projects = []) {
  const agentId = agent.id || agent.agent_id || '';
  const caps = agent.capabilities_json || agent.capabilities || {};
  const physicalHost = agent.hostname || caps.physical_hostname || 'localhost';

  const now = new Date();
  const defaultStart = new Date(now.getTime() + 5 * 60000).toISOString().slice(0, 16);
  const defaultEnd = new Date(now.getTime() + 65 * 60000).toISOString().slice(0, 16);

  return `
    <div id="booking-modal" class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col">
        <div class="px-6 py-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-elevated)]">
          <div class="flex items-center space-x-3">
            <div class="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <i data-lucide="calendar" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="font-semibold text-sm text-[var(--text-main)]">Agent exklusiv reservieren</h3>
              <p class="text-xs text-[var(--text-muted)] font-mono">${escapeHtml(physicalHost)} (${escapeHtml(agentId)})</p>
            </div>
          </div>
          <button id="btn-close-booking-modal" class="text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded hover:bg-[var(--bg-hover)] transition-colors">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-6 space-y-4 text-xs">
          <div id="booking-error-box" class="hidden p-3 rounded bg-rose-950/40 border border-rose-500/50 text-rose-300 text-xs flex items-center space-x-2">
            <i data-lucide="alert-triangle" class="w-4 h-4 text-rose-400 shrink-0"></i>
            <span id="booking-error-text"></span>
          </div>

          <div>
            <label class="block text-[var(--text-muted)] mb-1 font-medium">Projekt (optional)</label>
            <select id="booking-project-select" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-indigo-500">
              <option value="">-- Kein Projekt (Global) --</option>
              ${projects.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')}
            </select>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[var(--text-muted)] mb-1 font-medium">Startzeit</label>
              <input id="booking-start-time" type="datetime-local" value="${defaultStart}" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-indigo-500" />
            </div>
            <div>
              <label class="block text-[var(--text-muted)] mb-1 font-medium">Endzeit</label>
              <input id="booking-end-time" type="datetime-local" value="${defaultEnd}" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-indigo-500" />
            </div>
          </div>
        </div>

        <div class="px-6 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end space-x-2">
          <button id="btn-close-booking-modal-cancel" class="px-3 py-1.5 text-xs bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] rounded transition-colors text-[var(--text-main)] font-medium">
            Abbrechen
          </button>
          <button id="btn-submit-booking" class="px-3 py-1.5 text-xs bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors font-medium" data-agent-id="${escapeHtml(agentId)}">
            Reservierung speichern
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderGuideModal(port) {
  return `
    <div id="cluster-guide-modal" class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col">
        <div class="px-6 py-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-elevated)]">
          <div class="flex items-center space-x-3">
            <div class="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <i data-lucide="terminal" class="w-4 h-4"></i>
            </div>
            <div>
              <h3 class="font-semibold text-sm text-[var(--text-main)]">Neuen Lasttest-Agenten anbinden</h3>
              <p class="text-xs text-[var(--text-muted)]">Verbindung mit Controller Listener Port :${port}</p>
            </div>
          </div>
          <button id="btn-close-guide-modal" class="text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded hover:bg-[var(--bg-hover)] transition-colors">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-6 space-y-4 text-xs text-[var(--text-muted)] leading-relaxed">
          <p>
            Jeder Agent meldet sich per HTTP-Handshake automatisch am Controller an. Er inspiziert CPU-Kerne, Arbeitsspeicher, physische IP sowie installierte Last-Engines (k6, JMeter) und sendet alle 5 Sekunden einen Heartbeat.
          </p>

          <div class="space-y-1">
            <div class="font-bold text-[var(--text-main)]">Option A: Docker-Container (Linux / Mac / Windows)</div>
            <div class="p-3 rounded bg-zinc-950 border border-zinc-800 font-mono text-[11px] text-zinc-300 overflow-x-auto select-text">
              docker run -d --name luprunner-agent-node-1 \\<br>
              &nbsp;&nbsp;-e LUP_CONTROLLER_URL=http://&lt;controller-ip&gt;:${port} \\<br>
              &nbsp;&nbsp;-p 9115:9115 \\<br>
              &nbsp;&nbsp;luprunner-agent:latest
            </div>
          </div>

          <div class="space-y-1">
            <div class="font-bold text-[var(--text-main)]">Option B: Windows Server oder Bare-Metal Linux</div>
            <div class="p-3 rounded bg-zinc-950 border border-zinc-800 font-mono text-[11px] text-zinc-300 overflow-x-auto select-text">
              set LUP_CONTROLLER_URL=http://&lt;controller-ip&gt;:${port}<br>
              python -m src.agent.main
            </div>
          </div>
        </div>

        <div class="px-6 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end">
          <button id="btn-close-guide-modal-action" class="px-3 py-1.5 text-xs bg-indigo-600 hover:bg-indigo-500 text-white rounded transition-colors font-medium">
            Verstanden
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderCreateGroupModal() {
  return `
    <div id="create-group-modal" class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl w-full max-w-sm shadow-2xl overflow-hidden flex flex-col">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-elevated)]">
          <div class="flex items-center space-x-2.5">
            <div class="w-7 h-7 rounded-lg bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-400">
              <i data-lucide="layers" class="w-4 h-4"></i>
            </div>
            <h3 class="font-semibold text-sm text-[var(--text-main)]">Neue Gruppe erstellen</h3>
          </div>
          <button id="btn-close-group-modal" class="text-[var(--text-muted)] hover:text-white p-1 rounded hover:bg-[var(--bg-hover)]">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="p-5 space-y-3 text-xs">
          <p class="text-[var(--text-muted)]">
            Erstelle eine neue Zielgruppe für Lasttests (z. B. <code>High-Performance</code>, <code>DB-Agents</code>, <code>Edge-Cluster</code>). Agenten können anschließend in diese Gruppe verschoben werden.
          </p>
          <div>
            <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">Gruppenname</label>
            <input 
              id="input-create-group-name" 
              type="text" 
              placeholder="z. B. DB-Agents" 
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus:border-purple-500"
              autofocus
            />
          </div>
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end space-x-2">
          <button id="btn-close-group-modal-cancel" class="px-3 py-1.5 text-xs bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-medium">
            Abbrechen
          </button>
          <button id="btn-submit-create-group" class="px-3 py-1.5 text-xs bg-purple-600 hover:bg-purple-500 text-white rounded font-medium">
            Gruppe anlegen
          </button>
        </div>
      </div>
    </div>
  `;
}
