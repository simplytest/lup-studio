/**
 * cluster_sidebar.template.js
 * Sidebar-Template (Cluster-Baum & Agenten-Gruppen) des Lasttest-Clusters.
 */

import { escapeHtml } from '../../../utils/html.js';
import { renderAgentTreeNode, renderAgentPropertiesPanel } from './cluster_tree.template.js';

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
      <div id="cluster-sidebar-splitter" class="absolute top-0 -right-1 w-2 h-full cursor-ew-resize z-30 hover-tone-primary-bg-strong transition-colors" title="Klicken und ziehen, um die Seitenleiste zu vergrößern / verkleinern"></div>

      <!-- Tree Body -->
      <div class="flex-1 overflow-y-auto p-3 space-y-4 min-h-[140px]">
        <!-- Tree Header -->
        <div class="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)] flex items-center justify-between pb-1 border-b border-[var(--border-color)]">
          <div class="flex items-center space-x-1.5">
            <i data-lucide="network" class="w-3.5 h-3.5 tone-primary-fg"></i>
            <span>CLUSTER NAVIGATOR</span>
          </div>
          <span class="text-[10px] font-mono tone-primary-fg font-semibold tone-primary-bg px-1.5 py-0.5 rounded border tone-primary-bd">
            ${totalAgents} Nodes
          </span>
        </div>

        <!-- 1. Gesamtes Cluster (Klick selektiert das gesamte Cluster) -->
        <div class="space-y-0.5 text-xs">
          <div class="group px-2.5 py-1.5 rounded cursor-pointer flex items-center justify-between transition-colors ${selectedTreeNode === 'ALL' ? 'tone-primary-solid text-white font-medium shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'}" data-tree-node="ALL">
            <div class="flex items-center space-x-2 truncate flex-1">
              <i data-lucide="server" class="w-3.5 h-3.5 shrink-0 ${selectedTreeNode === 'ALL' ? 'text-white' : 'tone-primary-fg'}"></i>
              <span class="truncate font-semibold">Gesamtes Cluster</span>
            </div>
            <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full ${selectedTreeNode === 'ALL' ? 'tone-primary-solid text-white' : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]'}">
              ${totalAgents}
            </span>
          </div>
        </div>

        <!-- 2. AGENTEN-GRUPPEN (1:1 Modell mit aufklappbaren Gruppen-Ordnern) -->
        <div class="space-y-0.5 text-xs border-t border-[var(--border-color)] pt-3">
          <div class="flex items-center justify-between mb-1.5 px-1">
            <div class="text-[9px] uppercase tracking-wider text-[var(--text-subtle)] font-medium flex items-center space-x-1">
              <i data-lucide="folder-git-2" class="w-3 h-3 tone-accent-fg"></i>
              <span>Agenten-Gruppen (1:1)</span>
            </div>
            <button id="btn-tree-create-group" class="text-[10px] tone-accent-fg hover-tone-accent-fg flex items-center space-x-0.5 px-1.5 py-0.5 rounded hover:bg-[var(--bg-elevated)] font-medium" title="Neue Gruppe erstellen">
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
                <div class="tree-group-dropzone group px-2 py-1.5 rounded cursor-pointer flex items-center justify-between transition-all border border-transparent ${isSelected ? 'tone-accent-solid text-white font-medium shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'}" data-drop-group="${escapeHtml(g.name)}" title="Agenten hierher ziehen, um sie der Gruppe '${escapeHtml(g.name)}' zuzuweisen">
                  <div class="flex items-center space-x-1.5 truncate flex-1" data-tree-node="${escapeHtml(nodeId)}">
                    <button class="btn-toggle-tree-collapse p-0.5 hover:text-white" data-collapse-id="${escapeHtml(nodeId)}" title="${isGroupCollapsed ? 'Aufklappen' : 'Zuklappen'}">
                      <i data-lucide="${isGroupCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
                    </button>
                    <i data-lucide="${isGroupCollapsed ? 'folder' : 'folder-open'}" class="w-3.5 h-3.5 tone-accent-fg shrink-0"></i>
                    <span class="truncate font-semibold">${escapeHtml(g.name)}</span>
                  </div>
                  <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full ${isSelected ? 'tone-accent-solid text-white' : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]'}">
                    ${g.count}
                  </span>
                </div>

                <!-- Untergeordnete Agenten dieser Gruppe -->
                ${!isGroupCollapsed ? `
                  <div class="pl-3.5 border-l tone-accent-bd ml-2 space-y-0.5 pt-0.5">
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
      <div id="cluster-tree-prop-splitter" class="h-1.5 w-full bg-[var(--border-color)] hover-tone-accent-bg-strong cursor-ns-resize transition-colors shrink-0" title="Höhe der Agenten-Eigenschaften anpassen"></div>

      <!-- AGENT EIGENSCHAFTEN (Notizen, Backlog & Gruppe) -->
      ${renderAgentPropertiesPanel({ selectedAgent, groups, backlogTasks, propertyPanelHeight: propertiesHeight })}

      <!-- Sidebar Footer (Listener Port & Add Agent) -->
      <div class="shrink-0 p-3 border-t border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
        <div class="bg-[var(--bg-elevated)] p-2 rounded border border-[var(--border-color)] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <span class="relative flex h-2 w-2">
              <span class="animate-ping absolute inline-flex h-full w-full rounded-full tone-success-bg-strong opacity-75"></span>
              <span class="relative inline-flex rounded-full h-2 w-2 tone-success-solid"></span>
            </span>
            <span class="text-[10px] uppercase font-bold text-[var(--text-muted)]">Listener Port</span>
          </div>
          <span class="text-xs font-mono font-bold tone-success-fg">:${listenerPort}</span>
        </div>

        <button id="btn-tree-add-agent" class="w-full btn py-1.5 px-2 text-xs tone-primary-bg hover-tone-primary-bg-strong tone-primary-fg border tone-primary-bd rounded flex items-center justify-center space-x-1.5 transition-colors font-medium">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          <span>Agent anbinden</span>
        </button>
      </div>
    </div>
  `;
}

