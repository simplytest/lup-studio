/**
 * cluster_main.template.js
 * Haupt-Template (Arbeitsbereich) des Cluster-Monitors.
 */

import { escapeHtml } from '../../../utils/html.js';
import { SPEED_PRESETS } from './cluster_sidebar.template.js';
import { renderClusterTableList } from './cluster_table.template.js';
import { renderInstallExecutorModal, renderBookingModal, renderGuideModal, renderCreateGroupModal } from './cluster_modals.template.js';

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
          <div class="w-8 h-8 rounded-lg tone-primary-bg-strong border tone-primary-bd flex items-center justify-center tone-primary-fg">
            <i data-lucide="server" class="w-4 h-4"></i>
          </div>
          <div>
            <div class="flex items-center space-x-2">
              <h1 class="text-sm font-semibold text-[var(--text-main)] tracking-tight">Lasttest-Cluster & Verteilte Agenten</h1>
              <span class="px-2 py-0.5 text-[10px] font-medium rounded-full tone-primary-bg tone-primary-fg border tone-primary-bd">
                ${onlineAgents.length}/${totalAgents} Aktiv
              </span>
            </div>
            <p class="text-[11px] text-[var(--text-muted)]">Verteilte Lastgeneratoren, 1:1 Gruppen-Clustering, Lifecycle-Aktivitäten & SPoT-Ressourcenbooking</p>
          </div>
        </div>

        <div class="flex items-center space-x-2">
          <button id="btn-cluster-guide" class="btn px-2.5 py-1 text-xs bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-main)] rounded flex items-center space-x-1.5 transition-colors">
            <i data-lucide="help-circle" class="w-3.5 h-3.5 tone-primary-fg"></i>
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
          <i data-lucide="radio" class="w-3.5 h-3.5 tone-success-fg shrink-0"></i>
          <div class="overflow-hidden">
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Listener Port</div>
            <div class="text-xs font-bold tone-success-fg font-mono truncate">:${listenerPort}</div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="cpu" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Agenten Bereit</div>
            <div class="text-xs font-bold text-[var(--text-main)]">${onlineAgents.length} <span class="text-[10px] text-[var(--text-muted)] font-normal">/ ${totalAgents}</span></div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="activity" class="w-3.5 h-3.5 tone-info-fg shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Rechenleistung</div>
            <div class="text-xs font-bold text-[var(--text-main)]">${totalCores} <span class="text-[10px] text-[var(--text-muted)] font-normal">Cores</span></div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="hard-drive" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Arbeitsspeicher</div>
            <div class="text-xs font-bold text-[var(--text-main)]">${(totalMemoryMb / 1024).toFixed(1)} <span class="text-[10px] text-[var(--text-muted)] font-normal">GB</span></div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="users" class="w-3.5 h-3.5 tone-accent-fg shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Kapazität</div>
            <div class="text-xs font-bold tone-accent-fg">${totalMaxVus.toLocaleString()} <span class="text-[10px] text-[var(--text-muted)] font-normal">VUs</span></div>
          </div>
        </div>

        <div class="bg-[var(--bg-surface)] px-2.5 py-1.5 rounded border border-[var(--border-color)] flex items-center space-x-2">
          <i data-lucide="flame" class="w-3.5 h-3.5 ${runningAgents.length > 0 ? 'tone-danger-fg' : 'tone-neutral-fg'} shrink-0"></i>
          <div>
            <div class="text-[9px] text-[var(--text-muted)] uppercase tracking-wider">Aktive Läufe</div>
            <div class="text-xs font-bold ${runningAgents.length > 0 ? 'tone-danger-fg' : 'text-[var(--text-main)]'}">${runningAgents.length} <span class="text-[10px] text-[var(--text-muted)] font-normal">Läufe</span></div>
          </div>
        </div>
      </div>

      <!-- 3. Hauptbereich: Search-Toolbar & High-Density Liste + Inspector -->
      <div class="flex-1 flex flex-col overflow-hidden bg-[var(--bg-app)]">
        <!-- Search & Filter Toolbar in der Mitte (inklusive Gruppen-Eigenschaften bei Gruppenselektion) -->
        <div class="shrink-0 border-b border-[var(--border-color)] bg-[var(--bg-surface)]">
          ${isGroupActive && activeGroupObj ? `
            <!-- GRUPPEN-EIGENSCHAFTEN IM FILTERBEREICH (automatische Vererbung) -->
            <div class="px-4 py-2 bg-[var(--bg-elevated)] border-b tone-accent-bd flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center space-x-2.5">
                <div class="p-1.5 rounded-lg tone-accent-bg-strong tone-accent-fg border tone-accent-bd">
                  <i data-lucide="folder-git-2" class="w-4 h-4"></i>
                </div>
                <div>
                  <div class="text-[9px] uppercase tracking-wider tone-accent-fg font-bold flex items-center space-x-1">
                    <span>Gruppe Eigenschaften</span>
                    <span class="text-[8px] tone-success-fg font-medium">• ⚡ Automatische Vererbung</span>
                  </div>
                  <div class="text-xs font-bold text-[var(--text-main)] flex items-center space-x-2">
                    <span class="text-sm">${escapeHtml(activeGroupName)}</span>
                    <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full tone-accent-bg-strong tone-accent-fg border tone-accent-bd font-normal">
                      ${agents.filter(a => (a.group_name || (a.groups && a.groups[0]) || 'Default Group') === activeGroupName).length} Nodes
                    </span>
                    ${selectedAgent ? `
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full tone-info-bg-strong tone-info-fg border tone-info-bd font-normal flex items-center space-x-1">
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
                  <i data-lucide="gauge" class="w-3.5 h-3.5 tone-info-fg shrink-0"></i>
                  <span class="text-[10px] text-[var(--text-muted)] font-medium shrink-0">Netz:</span>
                  <select id="group-prop-network" data-group-name="${escapeHtml(activeGroupName)}" class="text-xs font-mono bg-transparent tone-info-fg focus:outline-none cursor-pointer py-0.5 pl-1 pr-5 leading-normal">
                    ${speedPresets.map(sp => `<option value="${escapeHtml(sp)}" ${sp === (activeGroupObj.network_speed || '1 Gbit/s LAN') ? 'selected' : ''} class="bg-[var(--bg-elevated)] text-[var(--text-main)]">${escapeHtml(sp)}</option>`).join('')}
                    ${!speedPresets.includes(activeGroupObj.network_speed || '') && activeGroupObj.network_speed ? `<option value="${escapeHtml(activeGroupObj.network_speed)}" selected class="bg-[var(--bg-elevated)] text-[var(--text-main)]">${escapeHtml(activeGroupObj.network_speed)}</option>` : ''}
                  </select>
                </div>

                <!-- Deaktivieren / Wartung Toggle -->
                <label class="flex items-center space-x-1.5 bg-[var(--bg-surface)] px-2.5 py-1 rounded border border-[var(--border-color)] cursor-pointer hover-tone-warning-bd transition-colors" title="Gruppe deaktivieren / in Wartungsmodus versetzen – vererbt sich sofort an alle Agenten">
                  <input type="checkbox" id="group-prop-disabled" data-group-name="${escapeHtml(activeGroupName)}" ${activeGroupObj.is_disabled ? 'checked' : ''} class="rounded tone-neutral-bd tone-warning-fg focus:ring-0 cursor-pointer" />
                  <span class="text-xs font-medium ${activeGroupObj.is_disabled ? 'tone-warning-fg font-bold' : 'text-[var(--text-muted)]'} flex items-center space-x-1">
                    <i data-lucide="ban" class="w-3 h-3 ${activeGroupObj.is_disabled ? 'tone-warning-fg' : 'text-[var(--text-subtle)]'}"></i>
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
                <button id="btn-save-group-properties" data-group-name="${escapeHtml(activeGroupName)}" class="btn px-2.5 py-1 text-xs tone-accent-solid hover-tone-accent-solid text-white font-medium rounded flex items-center space-x-1 transition-colors shadow-sm cursor-pointer" title="Metadaten speichern und an alle Agenten dieser Gruppe vererben">
                  <i data-lucide="git-merge" class="w-3.5 h-3.5"></i>
                  <span>Vererben</span>
                </button>

                <!-- Gruppe löschen (nur falls nicht Default Group) -->
                ${activeGroupName !== 'Default Group' ? `
                  <button id="btn-delete-group" data-group-name="${escapeHtml(activeGroupName)}" class="p-1 tone-neutral-fg hover-tone-danger-fg hover-tone-danger-bg rounded border border-transparent hover-tone-danger-bd transition-colors cursor-pointer" title="Gruppe löschen (vorhandene Agenten wechseln zu 'Default Group')">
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
                  class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded pl-8 pr-2.5 py-1 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus-tone-primary-bd"
                />
              </div>

              <div class="w-px h-4 bg-[var(--border-color)] shrink-0"></div>

              <!-- Status Combobox Dropdown (OR-Filter) -->
              <div class="relative shrink-0" id="combobox-status-container">
                <button id="btn-toggle-status-combobox" class="px-2.5 py-1 rounded text-xs border flex items-center space-x-1.5 transition-colors cursor-pointer ${statusFilterList.length > 0 ? 'tone-primary-bg-strong tone-primary-bd tone-primary-fg font-semibold' : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border-[var(--border-color)]'}" title="Status filtern (Mehrfachauswahl mit OR)">
                  <i data-lucide="filter" class="w-3.5 h-3.5 ${statusFilterList.length > 0 ? 'tone-primary-fg' : 'text-[var(--text-muted)]'}"></i>
                  <span>Status: <strong>${escapeHtml(statusButtonLabel)}</strong></span>
                  <i data-lucide="chevron-down" class="w-3 h-3 text-[var(--text-muted)]"></i>
                </button>

                <div id="dropdown-status-menu" class="${statusComboboxOpen ? '' : 'hidden'} absolute left-0 top-full mt-1.5 w-56 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg shadow-xl py-1 z-50 text-xs select-none">
                  <div class="flex items-center justify-between px-3 py-1 border-b border-[var(--border-color)] text-[10px] text-[var(--text-muted)] font-semibold uppercase">
                    <span>Status (OR-Filter)</span>
                    ${statusFilterList.length > 0 ? `
                      <button id="btn-clear-status-filters" class="tone-primary-fg hover:underline cursor-pointer lowercase">abwählen</button>
                    ` : ''}
                  </div>
                  <div class="py-1">
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] tone-primary-fg focus:ring-0 cursor-pointer" data-tag="IDLE" ${statusFilterList.includes('IDLE') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full tone-success-solid shrink-0"></span>
                        <span class="text-[var(--text-main)]">Bereit (IDLE)</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillIdle}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] tone-primary-fg focus:ring-0 cursor-pointer" data-tag="RUNNING" ${statusFilterList.includes('RUNNING') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full tone-danger-solid shrink-0"></span>
                        <span class="text-[var(--text-main)]">Unter Last</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillRunning}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] tone-primary-fg focus:ring-0 cursor-pointer" data-tag="BOOKED" ${statusFilterList.includes('BOOKED') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full tone-info-solid shrink-0"></span>
                        <span class="text-[var(--text-main)]">Gebucht</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillBooked}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] tone-primary-fg focus:ring-0 cursor-pointer" data-tag="DISABLED" ${statusFilterList.includes('DISABLED') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full tone-warning-solid shrink-0"></span>
                        <span class="text-[var(--text-main)]">Deaktiviert</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillDisabled}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-status rounded border-[var(--border-color)] tone-primary-fg focus:ring-0 cursor-pointer" data-tag="OFFLINE" ${statusFilterList.includes('OFFLINE') ? 'checked' : ''} />
                        <span class="w-2 h-2 rounded-full tone-neutral-solid shrink-0"></span>
                        <span class="text-[var(--text-main)]">Offline</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillOffline}</span>
                    </label>
                  </div>
                </div>
              </div>

              <!-- Technologie Combobox Dropdown (OR-Filter) -->
              <div class="relative shrink-0" id="combobox-tech-container">
                <button id="btn-toggle-tech-combobox" class="px-2.5 py-1 rounded text-xs border flex items-center space-x-1.5 transition-colors cursor-pointer ${techFilterList.length > 0 ? 'tone-accent-bg-strong tone-accent-bd tone-accent-fg font-semibold' : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border-[var(--border-color)]'}" title="Technologie & Plattform filtern (Mehrfachauswahl mit OR)">
                  <i data-lucide="cpu" class="w-3.5 h-3.5 ${techFilterList.length > 0 ? 'tone-accent-fg' : 'text-[var(--text-muted)]'}"></i>
                  <span>Technologie: <strong>${escapeHtml(techButtonLabel)}</strong></span>
                  <i data-lucide="chevron-down" class="w-3 h-3 text-[var(--text-muted)]"></i>
                </button>

                <div id="dropdown-tech-menu" class="${techComboboxOpen ? '' : 'hidden'} absolute left-0 top-full mt-1.5 w-60 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg shadow-xl py-1 z-50 text-xs select-none">
                  <div class="flex items-center justify-between px-3 py-1 border-b border-[var(--border-color)] text-[10px] text-[var(--text-muted)] font-semibold uppercase">
                    <span>Plattform / Engine (OR)</span>
                    ${techFilterList.length > 0 ? `
                      <button id="btn-clear-tech-filters" class="tone-accent-fg hover:underline cursor-pointer lowercase">abwählen</button>
                    ` : ''}
                  </div>
                  <div class="py-1">
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] tone-accent-fg focus:ring-0 cursor-pointer" data-tag="TYPE_DOCKER" ${techFilterList.includes('TYPE_DOCKER') ? 'checked' : ''} />
                        <i data-lucide="box" class="w-3.5 h-3.5 tone-info-fg shrink-0"></i>
                        <span class="text-[var(--text-main)]">Docker Container</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillDocker}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] tone-accent-fg focus:ring-0 cursor-pointer" data-tag="TYPE_LINUX" ${techFilterList.includes('TYPE_LINUX') ? 'checked' : ''} />
                        <i data-lucide="terminal" class="w-3.5 h-3.5 tone-success-fg shrink-0"></i>
                        <span class="text-[var(--text-main)]">Linux Host/VMs</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillLinux}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] tone-accent-fg focus:ring-0 cursor-pointer" data-tag="TYPE_WINDOWS" ${techFilterList.includes('TYPE_WINDOWS') ? 'checked' : ''} />
                        <i data-lucide="monitor" class="w-3.5 h-3.5 tone-info-fg shrink-0"></i>
                        <span class="text-[var(--text-main)]">Windows Server</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillWin}</span>
                    </label>
                    <div class="my-1 border-t border-[var(--border-color)]"></div>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] tone-accent-fg focus:ring-0 cursor-pointer" data-tag="ENGINE_K6" ${techFilterList.includes('ENGINE_K6') ? 'checked' : ''} />
                        <i data-lucide="zap" class="w-3.5 h-3.5 tone-accent-fg shrink-0"></i>
                        <span class="text-[var(--text-main)]">Grafana k6</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillK6}</span>
                    </label>
                    <label class="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors">
                      <div class="flex items-center space-x-2">
                        <input type="checkbox" class="cb-filter-tech rounded border-[var(--border-color)] tone-accent-fg focus:ring-0 cursor-pointer" data-tag="ENGINE_JMETER" ${techFilterList.includes('ENGINE_JMETER') ? 'checked' : ''} />
                        <i data-lucide="layers" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
                        <span class="text-[var(--text-main)]">Apache JMeter</span>
                      </div>
                      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">${pillJMeter}</span>
                    </label>
                  </div>
                </div>
              </div>

              ${hasActiveFilters ? `
                <button id="btn-reset-cluster-filters" class="px-2 py-1 rounded text-[11px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] tone-primary-fg hover-tone-primary-fg border border-[var(--border-color)] flex items-center space-x-1 transition-colors cursor-pointer shrink-0" title="Alle Filter zurücksetzen">
                  <i data-lucide="rotate-ccw" class="w-3 h-3"></i>
                  <span>Filter zurücksetzen</span>
                </button>
              ` : ''}
            </div>

            <!-- RECHTS: Gefunden X Agenten & Auswahl aufheben -->
            <div class="flex items-center space-x-3 text-xs text-[var(--text-muted)] shrink-0">
              <span>Gefunden: <strong class="text-[var(--text-main)]">${filteredAgents.length}</strong> Agenten</span>
              ${selectedAgent ? `
                <button id="btn-deselect-agent" class="text-xs tone-primary-fg hover:underline cursor-pointer">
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

