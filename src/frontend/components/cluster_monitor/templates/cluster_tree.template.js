/**
 * cluster_tree.template.js
 * Baum-Knoten- und Eigenschaften-Panel-Templates des Lasttest-Clusters.
 */

import { escapeHtml } from '../../../utils/html.js';
import { SPEED_PRESETS } from './cluster_sidebar.template.js';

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
          <i data-lucide="sliders" class="w-3.5 h-3.5 tone-accent-fg shrink-0"></i>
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
              <i data-lucide="file-text" class="w-3 h-3 tone-info-fg"></i>
              <span>Notiz</span>
            </label>
            <span class="text-[8px] text-[var(--text-subtle)]">Auto-Save</span>
          </div>
          <textarea id="tree-prop-agent-notes" data-agent-id="${escapeHtml(agentId)}" rows="2" class="w-full text-xs p-1.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[var(--text-main)] focus-tone-info-bd focus:outline-none resize-none" placeholder="Notiz für Agenten eingeben...">${escapeHtml(selectedAgent.notes || '')}</textarea>
        </div>

        <!-- Backlog Tasks (Checkbox-Dropdown & Direktlinks) -->
        <div class="space-y-1">
          <div class="flex items-center justify-between">
            <label class="text-[9px] uppercase font-bold text-[var(--text-muted)] flex items-center space-x-1">
              <i data-lucide="pin" class="w-3 h-3 tone-warning-fg"></i>
              <span>Backlog-Tasks</span>
            </label>
            <span class="text-[9px] font-mono px-1.5 py-0.2 rounded-full ${linkedTasks.length > 0 ? 'tone-warning-bg-strong tone-warning-fg border tone-warning-bd' : 'text-[var(--text-subtle)]'}">
              ${linkedTasks.length} verknüpft
            </span>
          </div>

          <!-- Dropdown Toggle Button -->
          <div class="relative">
            <button 
              type="button" 
              id="btn-toggle-backlog-dropdown" 
              class="w-full text-left text-xs py-1.5 px-2.5 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[var(--text-main)] hover-tone-warning-bd flex items-center justify-between cursor-pointer transition-colors shadow-xs"
              title="Klicken, um Backlog-Tasks per Checkbox zu verbinden oder zu trennen"
            >
              <span class="truncate text-[11px] ${linkedTasks.length > 0 ? 'tone-warning-fg font-medium' : 'text-[var(--text-muted)]'}">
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
                      class="cb-toggle-agent-task rounded tone-neutral-bd tone-warning-fg focus:ring-0 cursor-pointer shrink-0" 
                      data-agent-id="${escapeHtml(agentId)}" 
                      data-task-id="${escapeHtml(String(t.id))}" 
                      ${isLinked ? 'checked' : ''} 
                    />
                    <span class="font-mono tone-warning-fg font-semibold text-[10px] shrink-0">#${escapeHtml(String(t.id))}</span>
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
            <i data-lucide="folder-git-2" class="w-3 h-3 tone-accent-fg"></i>
            <span>Gruppe</span>
          </label>
          <select id="tree-prop-agent-group" data-agent-id="${escapeHtml(agentId)}" class="w-full text-xs font-medium py-1 px-2 rounded bg-[var(--vscode-editor)] border border-[var(--border-color)] text-[var(--text-main)] focus-tone-accent-bd focus:outline-none cursor-pointer leading-normal">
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
export function renderAgentTreeNode(agent, selectedAgentId, allGroups = []) {
  const agentId = agent.id || agent.agent_id || '';
  const isSelected = selectedAgentId === agentId;
  const isBooked = agent.status === 'BOOKED' || Boolean(agent.booking_info);
  const status = agent.is_disabled ? 'DISABLED' : (agent.status || (agent.is_online ? 'IDLE' : 'OFFLINE'));

  let statusColor = 'tone-neutral-solid';
  if (status === 'IDLE') statusColor = 'tone-success-solid';
  else if (status === 'RUNNING') statusColor = 'tone-danger-solid animate-pulse';
  else if (isBooked) statusColor = 'tone-info-solid';
  else if (status === 'DISABLED') statusColor = 'tone-warning-solid';

  let typeIcon = 'box';
  if ((agent.agent_type || '').includes('windows')) typeIcon = 'monitor';
  else if ((agent.agent_type || '').includes('linux') && !(agent.agent_type || '').includes('docker')) typeIcon = 'terminal';

  const bookingTooltip = agent.booking_info?.name ? ` [Gebucht für ${agent.booking_info.name}]` : (isBooked ? ' [Gebucht]' : '');
  const agentGroup = agent.group_name || 'Default Group';

  return `
    <div 
      class="tree-agent-item group px-2 py-1 rounded cursor-pointer flex items-center justify-between text-xs transition-colors select-none ${
        isSelected 
          ? 'tone-primary-solid text-white font-medium shadow-sm' 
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
          <span class="text-[8px] font-semibold tone-info-fg tone-info-bg-strong px-1 py-0.2 rounded border tone-info-bd shrink-0">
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
          ? 'tone-primary-solid text-white font-medium shadow-sm' 
          : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-elevated)]'
      }"
      data-tree-node="${escapeHtml(nodeId)}"
    >
      <div class="flex items-center space-x-2 truncate">
        <i data-lucide="${escapeHtml(icon)}" class="w-3.5 h-3.5 shrink-0 ${colorClass}"></i>
        <span class="truncate">${escapeHtml(label)}</span>
      </div>
      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full ${isActive ? 'tone-primary-solid text-white' : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]'}">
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
          ? 'tone-primary-solid text-white tone-primary-bd font-semibold shadow-sm ring-1 tone-primary-ring' 
          : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-main)] border-[var(--border-color)]'
      }"
      data-filter-tag="${escapeHtml(nodeId)}"
      data-tree-node="${escapeHtml(nodeId)}"
      title="${escapeHtml(label)} (${count})"
    >
      ${icon ? `<i data-lucide="${escapeHtml(icon)}" class="w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : colorClass}"></i>` : ''}
      <span>${escapeHtml(label)}</span>
      <span class="text-[10px] font-mono px-1.5 py-0.2 rounded-full ${isActive ? 'tone-primary-solid text-white' : 'bg-[var(--bg-elevated)] text-[var(--text-subtle)] border border-[var(--border-color)]/60'}">
        ${count}
      </span>
    </button>
  `;
}

