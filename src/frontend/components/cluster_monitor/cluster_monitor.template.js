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
  sidebarWidth = 260
}) {
  const totalAgents = agents.length;
  const onlineAgents = agents.filter(a => a.status !== 'OFFLINE' && a.is_online !== false && !a.is_disabled);
  const runningAgents = agents.filter(a => a.status === 'RUNNING');
  const bookedAgents = agents.filter(a => a.status === 'BOOKED');
  const idleAgents = agents.filter(a => a.status === 'IDLE' && !a.is_disabled);
  const disabledAgents = agents.filter(a => a.is_disabled || a.status === 'DISABLED');
  const offlineAgents = agents.filter(a => (a.status === 'OFFLINE' || a.is_online === false) && !a.is_disabled);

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
      <div class="flex-1 overflow-y-auto p-3 space-y-4">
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

        <!-- 1. Gesamtes Cluster (Aufklappbar mit allen Agenten wie Skripte im Projektview) -->
        <div class="space-y-0.5 text-xs">
          <div class="group px-2 py-1.5 rounded cursor-pointer flex items-center justify-between transition-colors ${selectedTreeNode === 'ALL' ? 'bg-indigo-600 text-white font-medium shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'}">
            <div class="flex items-center space-x-1.5 truncate flex-1" data-tree-node="ALL">
              <button class="btn-toggle-tree-collapse p-0.5 hover:text-white" data-collapse-id="ALL" title="${isAllCollapsed ? 'Aufklappen' : 'Zuklappen'}">
                <i data-lucide="${isAllCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
              </button>
              <i data-lucide="server" class="w-3.5 h-3.5 shrink-0"></i>
              <span class="truncate font-semibold">Gesamtes Cluster</span>
            </div>
            <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full ${selectedTreeNode === 'ALL' ? 'bg-indigo-800 text-white' : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]'}">
              ${totalAgents}
            </span>
          </div>

          <!-- Untergeordnete Agenten unter "Gesamtes Cluster" -->
          ${!isAllCollapsed ? `
            <div class="pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5 pt-0.5">
              ${agents.length === 0 ? `
                <div class="text-[10px] text-[var(--text-subtle)] italic px-2 py-1">Keine Agenten registriert</div>
              ` : agents.map(agent => renderAgentTreeNode(agent, selectedAgentId)).join('')}
            </div>
          ` : ''}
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
                <!-- Gruppen-Ordner Kopf -->
                <div class="group px-2 py-1.5 rounded cursor-pointer flex items-center justify-between transition-colors ${isSelected ? 'bg-purple-600 text-white font-medium shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'}">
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
                    ` : g.agents.map(agent => renderAgentTreeNode(agent, selectedAgentId)).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>

        <!-- 3. Status Filter -->
        <div class="space-y-0.5 text-xs border-t border-[var(--border-color)] pt-3">
          <div class="text-[9px] uppercase tracking-wider text-[var(--text-subtle)] font-medium mb-1">Status-Filter</div>
          ${renderTreeNode('IDLE', 'Bereit (IDLE)', idleAgents.length, 'circle', selectedTreeNode, 'text-emerald-400')}
          ${renderTreeNode('RUNNING', 'Unter Last', runningAgents.length, 'flame', selectedTreeNode, 'text-rose-400')}
          ${renderTreeNode('BOOKED', 'Gebucht', bookedAgents.length, 'calendar', selectedTreeNode, 'text-blue-400')}
          ${renderTreeNode('DISABLED', 'Deaktiviert (Wartung)', disabledAgents.length, 'ban', selectedTreeNode, 'text-amber-400')}
          ${renderTreeNode('OFFLINE', 'Offline', offlineAgents.length, 'circle-off', selectedTreeNode, 'text-zinc-500')}
        </div>

        <!-- 4. Plattform & Engines -->
        <div class="space-y-0.5 text-xs border-t border-[var(--border-color)] pt-3">
          <div class="text-[9px] uppercase tracking-wider text-[var(--text-subtle)] font-medium mb-1">Plattform & Engines</div>
          ${renderTreeNode('TYPE_DOCKER', 'Docker Container', dockerCount, 'box', selectedTreeNode)}
          ${renderTreeNode('TYPE_LINUX', 'Linux VMs / Host', linuxCount, 'terminal', selectedTreeNode)}
          ${renderTreeNode('TYPE_WINDOWS', 'Windows Server', winCount, 'monitor', selectedTreeNode)}
          ${renderTreeNode('ENGINE_K6', 'Grafana k6', k6Count, 'zap', selectedTreeNode, 'text-purple-400')}
          ${renderTreeNode('ENGINE_JMETER', 'Apache JMeter', jmeterCount, 'layers', selectedTreeNode, 'text-amber-400')}
        </div>
      </div>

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
 * Einzelner Agent-Blattknoten im Baum (analog zu Skripten im Projektbaum)
 */
function renderAgentTreeNode(agent, selectedAgentId) {
  const agentId = agent.id || agent.agent_id || '';
  const isSelected = selectedAgentId === agentId;
  const status = agent.is_disabled ? 'DISABLED' : (agent.status || (agent.is_online ? 'IDLE' : 'OFFLINE'));

  let statusColor = 'bg-zinc-500';
  if (status === 'IDLE') statusColor = 'bg-emerald-500';
  else if (status === 'RUNNING') statusColor = 'bg-rose-500 animate-pulse';
  else if (status === 'BOOKED') statusColor = 'bg-blue-500';
  else if (status === 'DISABLED') statusColor = 'bg-amber-500';

  let typeIcon = 'box';
  if ((agent.agent_type || '').includes('windows')) typeIcon = 'monitor';
  else if ((agent.agent_type || '').includes('linux') && !(agent.agent_type || '').includes('docker')) typeIcon = 'terminal';

  return `
    <div 
      class="tree-agent-item px-2 py-1 rounded cursor-pointer flex items-center justify-between text-xs transition-colors ${
        isSelected 
          ? 'bg-indigo-600 text-white font-medium shadow-sm' 
          : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'
      }"
      data-agent-id="${escapeHtml(agentId)}"
      title="${escapeHtml(agent.hostname)} (${escapeHtml(agent.physical_ip || agent.ip_address)})"
    >
      <div class="flex items-center space-x-2 truncate">
        <span class="w-1.5 h-1.5 rounded-full ${statusColor} shrink-0"></span>
        <i data-lucide="${typeIcon}" class="w-3 h-3 text-[var(--text-subtle)] shrink-0"></i>
        <span class="truncate font-mono text-[11px]">${escapeHtml(agent.hostname || agentId)}</span>
      </div>
      <span class="text-[9px] font-mono text-[var(--text-subtle)] truncate ml-1">${agent.cpu_cores || 1}C</span>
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

/**
 * 2. MAIN-TEMPLATE (Zentraler Arbeitsbereich)
 */
export function renderClusterMonitorTemplate({
  agents = [],
  groups = [],
  listenerInfo = null,
  selectedAgentId = null,
  selectedTreeNode = 'ALL',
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
  inspectorWidth = 460
}) {
  const totalAgents = agents.length;
  const onlineAgents = agents.filter(a => a.status !== 'OFFLINE' && a.is_online !== false && !a.is_disabled);
  const runningAgents = agents.filter(a => a.status === 'RUNNING');
  const bookedAgents = agents.filter(a => a.status === 'BOOKED');
  const idleAgents = agents.filter(a => a.status === 'IDLE' && !a.is_disabled);
  const disabledAgents = agents.filter(a => a.is_disabled || a.status === 'DISABLED');
  const offlineAgents = agents.filter(a => (a.status === 'OFFLINE' || a.is_online === false) && !a.is_disabled);

  const totalCores = agents.reduce((acc, a) => acc + (a.cpu_cores || 0), 0);
  const totalMemoryMb = agents.reduce((acc, a) => acc + (a.memory_total_mb || a.memory_mb || 0), 0);
  const totalMaxVus = agents.reduce((acc, a) => {
    const caps = a.capabilities_json || a.capabilities || {};
    return acc + (caps.max_vus || 0);
  }, 0);

  const listenerPort = listenerInfo 
    ? (listenerInfo.cluster_listener_port || listenerInfo.listener_port || 9110) 
    : 9110;

  // Filter agents by tree selection
  let treeFiltered = agents;
  let activeFilterLabel = 'Alle Knoten';

  if (selectedTreeNode === 'IDLE') {
    treeFiltered = idleAgents;
    activeFilterLabel = 'Bereit (IDLE)';
  } else if (selectedTreeNode === 'RUNNING') {
    treeFiltered = runningAgents;
    activeFilterLabel = 'Unter Last';
  } else if (selectedTreeNode === 'BOOKED') {
    treeFiltered = bookedAgents;
    activeFilterLabel = 'Gebucht';
  } else if (selectedTreeNode === 'DISABLED') {
    treeFiltered = disabledAgents;
    activeFilterLabel = 'Deaktiviert';
  } else if (selectedTreeNode === 'OFFLINE') {
    treeFiltered = offlineAgents;
    activeFilterLabel = 'Offline';
  } else if (selectedTreeNode.startsWith('GROUP:')) {
    const targetGroup = selectedTreeNode.substring(6);
    activeFilterLabel = `Gruppe: ${targetGroup}`;
    treeFiltered = agents.filter(a => {
      const grp = a.group_name || (a.groups && a.groups[0]) || 'Default Group';
      return grp === targetGroup;
    });
  } else if (selectedTreeNode === 'TYPE_DOCKER') {
    treeFiltered = agents.filter(a => (a.agent_type || '').includes('docker'));
    activeFilterLabel = 'Docker Container';
  } else if (selectedTreeNode === 'TYPE_LINUX') {
    treeFiltered = agents.filter(a => (a.agent_type || '').includes('linux') && !(a.agent_type || '').includes('docker'));
    activeFilterLabel = 'Linux Host / VMs';
  } else if (selectedTreeNode === 'TYPE_WINDOWS') {
    treeFiltered = agents.filter(a => (a.agent_type || '').includes('windows'));
    activeFilterLabel = 'Windows Server';
  } else if (selectedTreeNode === 'ENGINE_K6') {
    treeFiltered = agents.filter(a => {
      const caps = a.capabilities_json || a.capabilities || {};
      return Boolean(caps.k6) || (caps.engines && caps.engines.includes('k6'));
    });
    activeFilterLabel = 'Grafana k6';
  } else if (selectedTreeNode === 'ENGINE_JMETER') {
    treeFiltered = agents.filter(a => {
      const caps = a.capabilities_json || a.capabilities || {};
      return Boolean(caps.jmeter) || (caps.engines && caps.engines.includes('jmeter'));
    });
    activeFilterLabel = 'Apache JMeter';
  }

  // Filter by search query
  const filteredAgents = treeFiltered.filter(agent => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const aId = (agent.id || agent.agent_id || '').toLowerCase();
    const host = (agent.hostname || '').toLowerCase();
    const ip = (agent.ip_address || '').toLowerCase();
    const physIp = (agent.physical_ip || '').toLowerCase();
    const grp = (agent.group_name || 'Default Group').toLowerCase();
    const notes = (agent.notes || '').toLowerCase();
    return aId.includes(q) || host.includes(q) || ip.includes(q) || physIp.includes(q) || grp.includes(q) || notes.includes(q);
  });

  const selectedAgent = selectedAgentId ? agents.find(a => (a.id || a.agent_id) === selectedAgentId) : null;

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
        <!-- Search & Filter Bar -->
        <div class="shrink-0 px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between gap-3">
          <div class="flex items-center space-x-3 flex-1 max-w-xl">
            <div class="relative flex-1">
              <i data-lucide="search" class="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"></i>
              <input 
                id="cluster-search-input" 
                type="text" 
                value="${escapeHtml(searchQuery)}" 
                placeholder="Agent Name, ID, IP, Hostname, Gruppe oder Notiz suchen..." 
                class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded pl-9 pr-3 py-1.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-indigo-500"
              />
            </div>

            ${selectedTreeNode !== 'ALL' ? `
              <div class="flex items-center space-x-1 px-2 py-1 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 text-xs shrink-0">
                <span>Filter: <strong>${escapeHtml(activeFilterLabel)}</strong></span>
                <button id="btn-reset-tree-filter" class="hover:text-white p-0.5" title="Filter zurücksetzen">
                  <i data-lucide="x" class="w-3 h-3"></i>
                </button>
              </div>
            ` : ''}
          </div>

          <div class="flex items-center space-x-3 text-xs text-[var(--text-muted)]">
            <span>Gefunden: <strong class="text-[var(--text-main)]">${filteredAgents.length}</strong> Agenten</span>
            ${selectedAgent ? `
              <button id="btn-deselect-agent" class="text-xs text-indigo-400 hover:underline">
                Auswahl aufheben
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Split Content: Tabelle links & Detail-Inspector rechts -->
        <div class="flex-1 flex overflow-hidden relative" id="cluster-split-container">
          <!-- High-Density Tabelle -->
          <div class="flex-1 overflow-y-auto" id="cluster-table-panel">
            ${renderClusterTableList(filteredAgents, selectedAgentId)}
          </div>

          <!-- Vertikaler Splitter & Detail-Inspector -->
          ${selectedAgent ? `
            <div id="cluster-inspector-splitter" class="w-1.5 bg-[var(--border-color)] hover:bg-indigo-500 cursor-ew-resize shrink-0 transition-colors z-20" title="Ziehen zum Anpassen der Inspector-Breite"></div>

            <div id="cluster-inspector-panel" class="shrink-0 flex flex-col bg-[var(--bg-surface)] overflow-hidden border-l border-[var(--border-color)]" style="width: ${inspectorWidth}px;">
              ${renderAgentInspector(selectedAgent, activeInspectorTab, installingEngine, installError, installSuccess, projects, groups, backlogTasks)}
            </div>
          ` : ''}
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
 * 3. HIGH-DENSITY TABELLEN-ANSICHT
 */
function renderClusterTableList(agents, selectedAgentId) {
  if (agents.length === 0) {
    return `
      <div class="h-64 flex flex-col items-center justify-center text-center p-8 text-xs text-[var(--text-muted)]">
        <i data-lucide="search-x" class="w-8 h-8 text-zinc-600 mb-2"></i>
        <p class="font-medium text-[var(--text-main)]">Keine Agenten für diese Filterkombination gefunden.</p>
        <p class="text-[11px] mt-1">Wähle einen anderen Knoten im linken Navigationsbaum oder passe den Suchbegriff an.</p>
      </div>
    `;
  }

  return `
    <table class="w-full text-left text-xs border-collapse">
      <thead class="bg-[var(--bg-surface)] text-[var(--text-muted)] uppercase text-[10px] font-semibold sticky top-0 z-10 border-b border-[var(--border-color)]">
        <tr>
          <th class="py-2.5 px-3">Status</th>
          <th class="py-2.5 px-3">Agent Name & ID</th>
          <th class="py-2.5 px-3">Physische IP & Host</th>
          <th class="py-2.5 px-3">Gruppe</th>
          <th class="py-2.5 px-3">Ver. & Typ</th>
          <th class="py-2.5 px-3">Executoren</th>
          <th class="py-2.5 px-3">CPU</th>
          <th class="py-2.5 px-3">RAM</th>
          <th class="py-2.5 px-3">Max VUs</th>
          <th class="py-2.5 px-3 text-right">Aktionen</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-[var(--border-color)]">
        ${agents.map(agent => renderTableRow(agent, selectedAgentId)).join('')}
      </tbody>
    </table>
  `;
}

function renderTableRow(agent, selectedAgentId) {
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
  const groupName = agent.group_name || (agent.groups && agent.groups[0]) || 'Default Group';

  const engines = caps.engines || [];
  const versions = caps.versions || {};
  const hasK6 = Boolean(caps.k6) || engines.includes('k6');
  const hasJMeter = Boolean(caps.jmeter) || engines.includes('jmeter');
  const k6Version = caps.k6_version || versions.k6 || 'k6';
  const jmeterVersion = caps.jmeter_version || versions.jmeter || 'JMeter';
  const hasJava = Boolean(caps.java) || Boolean(versions.java);
  const hasGit = Boolean(caps.git) || Boolean(versions.git);
  const maxVus = caps.max_vus ? caps.max_vus.toLocaleString() : '5.000';

  let statusBadge = '';
  if (status === 'IDLE') {
    statusBadge = `<span class="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center space-x-1 w-max"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span><span>BEREIT</span></span>`;
  } else if (status === 'RUNNING') {
    statusBadge = `<span class="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/30 flex items-center space-x-1 w-max"><span class="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping"></span><span>LÄUFT</span></span>`;
  } else if (status === 'BOOKED') {
    statusBadge = `<span class="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/30 flex items-center space-x-1 w-max"><span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span><span>GEBUCHT</span></span>`;
  } else if (status === 'DISABLED') {
    statusBadge = `<span class="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center space-x-1 w-max"><i data-lucide="ban" class="w-2.5 h-2.5"></i><span>DEAKTIVIERT</span></span>`;
  } else {
    statusBadge = `<span class="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-zinc-500/10 text-zinc-400 border border-zinc-500/30 w-max"><span>OFFLINE</span></span>`;
  }

  return `
    <tr 
      class="table-agent-row cursor-pointer transition-colors ${
        isSelected 
          ? 'bg-indigo-950/40 text-white font-medium ring-1 ring-inset ring-indigo-500' 
          : 'hover:bg-[var(--bg-elevated)] text-[var(--text-main)]'
      }" 
      data-agent-id="${escapeHtml(agentId)}"
    >
      <td class="py-2 px-3 whitespace-nowrap">
        ${statusBadge}
      </td>

      <td class="py-2 px-3 whitespace-nowrap">
        <div class="font-semibold text-xs text-[var(--text-main)] truncate max-w-[140px]" title="${escapeHtml(agent.hostname)}">${escapeHtml(agent.hostname)}</div>
        <div class="text-[10px] font-mono text-[var(--text-muted)] truncate max-w-[140px]" title="${escapeHtml(agentId)}">${escapeHtml(agentId)}</div>
      </td>

      <td class="py-2 px-3 whitespace-nowrap">
        <div class="flex items-center space-x-1.5 text-xs font-mono font-medium text-indigo-300">
          <i data-lucide="network" class="w-3 h-3 text-indigo-400"></i>
          <span>${escapeHtml(physicalIp)}</span>
        </div>
        <div class="text-[10px] text-[var(--text-muted)] truncate max-w-[150px]" title="${escapeHtml(physicalHost)}">${escapeHtml(physicalHost)}</div>
      </td>

      <!-- 1:1 Gruppe -->
      <td class="py-2 px-3 whitespace-nowrap">
        <span class="px-2 py-0.5 rounded text-[10px] font-medium ${groupName === 'Default Group' ? 'bg-zinc-800 text-zinc-300 border border-zinc-700' : 'bg-purple-500/15 text-purple-300 border border-purple-500/30'}">
          ${escapeHtml(groupName)}
        </span>
      </td>

      <td class="py-2 px-3 whitespace-nowrap">
        <span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[var(--text-muted)]">
          ${escapeHtml(agentVersion)}
        </span>
        <div class="text-[9px] text-[var(--text-subtle)] mt-0.5">${escapeHtml(agent.agent_type || 'docker')}</div>
      </td>

      <td class="py-2 px-3 whitespace-nowrap">
        <div class="flex items-center space-x-1.5">
          ${hasK6 ? `
            <span class="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono" title="${escapeHtml(k6Version)}">
              k6:${escapeHtml(k6Version.split(' ')[0] || 'v0.50')}
            </span>
          ` : `
            <button class="btn-quick-install-executor px-1.5 py-0.5 rounded text-[10px] bg-zinc-800 text-zinc-400 hover:text-white border border-dashed border-zinc-700" data-agent-id="${escapeHtml(agentId)}" data-engine="k6">
              +k6
            </button>
          `}

          ${hasJMeter ? `
            <span class="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/20 font-mono" title="${escapeHtml(jmeterVersion)}">
              JM:5.6.3
            </span>
          ` : `
            <button class="btn-quick-install-executor px-1.5 py-0.5 rounded text-[10px] bg-zinc-800 text-zinc-400 hover:text-white border border-dashed border-zinc-700" data-agent-id="${escapeHtml(agentId)}" data-engine="jmeter">
              +JMeter
            </button>
          `}

          ${hasJava ? `<span class="px-1 py-0.5 rounded text-[9px] bg-zinc-800 text-zinc-400" title="Java Runtime">J17</span>` : ''}
          ${hasGit ? `<span class="px-1 py-0.5 rounded text-[9px] bg-zinc-800 text-zinc-400" title="Git vorhanden">Git</span>` : ''}
        </div>
      </td>

      <td class="py-2 px-3 whitespace-nowrap">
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

      <td class="py-2 px-3 whitespace-nowrap">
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

      <td class="py-2 px-3 whitespace-nowrap font-mono font-semibold text-purple-400 text-xs">
        ${maxVus}
      </td>

      <td class="py-2 px-3 whitespace-nowrap text-right">
        <div class="flex items-center justify-end space-x-1" onclick="event.stopPropagation()">
          <button class="btn-action-restart-agent p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-indigo-400" data-agent-id="${escapeHtml(agentId)}" title="Agent neustarten">
            <i data-lucide="rotate-cw" class="w-3.5 h-3.5"></i>
          </button>
          <button class="btn-action-toggle-disabled p-1 rounded hover:bg-[var(--bg-hover)] ${agent.is_disabled ? 'text-amber-400' : 'text-[var(--text-muted)] hover:text-amber-400'}" data-agent-id="${escapeHtml(agentId)}" title="${agent.is_disabled ? 'Agent aktivieren' : 'Agent deaktivieren'}">
            <i data-lucide="${agent.is_disabled ? 'play' : 'pause'}" class="w-3.5 h-3.5"></i>
          </button>
          <button class="btn-open-booking-modal p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-blue-400" data-agent-id="${escapeHtml(agentId)}" title="Agent buchen">
            <i data-lucide="calendar" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </td>
    </tr>
  `;
}

/**
 * 4. DETAIL-INSPECTOR / BROWSER (Tabs: Übersicht, Notizen & Backlog, Ausführung & Config, Executoren, Logs)
 */
function renderAgentInspector(agent, activeTab, installingEngine, error, success, projects = [], allGroups = [], backlogTasks = []) {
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
    <!-- Header -->
    <div class="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between">
      <div class="overflow-hidden">
        <div class="flex items-center space-x-2">
          <h2 class="font-bold text-sm text-[var(--text-main)] truncate">${escapeHtml(physicalHost)}</h2>
          <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">${escapeHtml(agentVersion)}</span>
        </div>
        <p class="text-[11px] font-mono text-[var(--text-muted)] truncate">${escapeHtml(physicalIp)} | ID: ${escapeHtml(agentId)}</p>
      </div>
      <button id="btn-close-inspector" class="text-[var(--text-muted)] hover:text-white p-1 rounded hover:bg-[var(--bg-hover)]">
        <i data-lucide="x" class="w-4 h-4"></i>
      </button>
    </div>

    <!-- Inspector Tabs -->
    <div class="shrink-0 px-3 flex border-b border-[var(--border-color)] bg-[var(--bg-surface)] text-xs overflow-x-auto">
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'OVERVIEW' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-[var(--text-muted)] hover:text-white'}" data-tab="OVERVIEW">
        Übersicht & Aktionen
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'NOTES_BACKLOG' ? 'border-amber-500 text-amber-400' : 'border-transparent text-[var(--text-muted)] hover:text-white'}" data-tab="NOTES_BACKLOG">
        Notizen & Backlog (${linkedTasks.length})
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'CONFIG' ? 'border-blue-500 text-blue-400' : 'border-transparent text-[var(--text-muted)] hover:text-white'}" data-tab="CONFIG">
        Ausführung & Workspace
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'EXECUTORS' ? 'border-emerald-500 text-emerald-400' : 'border-transparent text-[var(--text-muted)] hover:text-white'}" data-tab="EXECUTORS">
        Executoren
      </button>
      <button class="inspector-tab-btn px-2.5 py-2 border-b-2 font-medium whitespace-nowrap transition-colors ${activeTab === 'LOGS' ? 'border-purple-500 text-purple-400' : 'border-transparent text-[var(--text-muted)] hover:text-white'}" data-tab="LOGS">
        Logs
      </button>
    </div>

    <!-- Tab Content -->
    <div class="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
      ${activeTab === 'OVERVIEW' ? `
        <!-- Agent-Aktivitäten Toolbar (Restart, Deaktivieren, Buchen) -->
        <div class="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] space-y-2.5">
          <div class="text-[10px] uppercase font-bold text-[var(--text-muted)] flex items-center justify-between">
            <span>Agent-Aktivitäten & Steuerung</span>
            <span class="text-[10px] font-medium ${isDisabled ? 'text-amber-400' : 'text-emerald-400'}">
              ${isDisabled ? 'Status: DEAKTIVIERT' : 'Status: AKTIV'}
            </span>
          </div>

          <div class="grid grid-cols-3 gap-2">
            <!-- Restart Button -->
            <button class="btn-action-restart-agent px-2.5 py-1.5 rounded bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center space-x-1.5 transition-colors font-medium" data-agent-id="${escapeHtml(agentId)}">
              <i data-lucide="rotate-cw" class="w-3.5 h-3.5"></i>
              <span>Neustarten</span>
            </button>

            <!-- Deaktivieren / Aktivieren Toggle -->
            <button class="btn-action-toggle-disabled px-2.5 py-1.5 rounded ${isDisabled ? 'bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-400 border border-emerald-500/30' : 'bg-amber-600/10 hover:bg-amber-600/20 text-amber-400 border border-amber-500/30'} flex items-center justify-center space-x-1.5 transition-colors font-medium" data-agent-id="${escapeHtml(agentId)}">
              <i data-lucide="${isDisabled ? 'play' : 'pause'}" class="w-3.5 h-3.5"></i>
              <span>${isDisabled ? 'Aktivieren' : 'Deaktivieren'}</span>
            </button>

            <!-- Buchen -->
            <button class="btn-open-booking-modal px-2.5 py-1.5 rounded bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center space-x-1.5 transition-colors font-medium" data-agent-id="${escapeHtml(agentId)}">
              <i data-lucide="calendar" class="w-3.5 h-3.5"></i>
              <span>Reservieren</span>
            </button>
          </div>
        </div>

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

      ${activeTab === 'LOGS' ? `
        ${agent.active_run_id ? `
          <div class="p-3 rounded bg-rose-950/20 border border-rose-500/30 flex items-center justify-between">
            <div>
              <span class="text-xs font-semibold text-rose-300">Aktiver Lastlauf</span>
              <p class="text-[11px] font-mono text-indigo-300">${escapeHtml(agent.active_run_id)}</p>
            </div>
            <button class="btn-stop-agent-run px-2.5 py-1 text-xs bg-rose-600 hover:bg-rose-500 text-white rounded font-medium" data-agent-id="${escapeHtml(agentId)}" data-run-id="${escapeHtml(agent.active_run_id)}">
              Stoppen
            </button>
          </div>
        ` : `
          <div class="p-4 rounded bg-[var(--bg-elevated)] border border-[var(--border-color)] text-center text-xs text-[var(--text-muted)]">
            <i data-lucide="check-circle" class="w-6 h-6 text-emerald-400 mx-auto mb-1"></i>
            <span>Kein aktiver Lastlauf auf diesem Agenten. Status: ${escapeHtml(agent.status)}</span>
          </div>
        `}
      ` : ''}
    </div>
  `;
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
