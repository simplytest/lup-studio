/**
 * cluster_modals.template.js
 * Modal-Templates des Lasttest-Clusters.
 */

import { escapeHtml } from '../../../utils/html.js';

/**
 * 5. MODALS
 */
export function renderInstallExecutorModal(agent, installingEngine, error, success) {
  const agentId = agent.id || agent.agent_id || '';
  const caps = agent.capabilities_json || agent.capabilities || {};
  const physicalHost = agent.hostname || caps.physical_hostname || 'localhost';
  const physicalIp = agent.physical_ip || caps.physical_ip || agent.ip_address || '127.0.0.1';

  return `
    <div id="install-executor-modal" class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col">
        <div class="px-6 py-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-elevated)]">
          <div class="flex items-center space-x-3">
            <div class="w-8 h-8 rounded-lg tone-primary-bg-strong border tone-primary-bd flex items-center justify-center tone-primary-fg">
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
            <div class="p-3 rounded tone-danger-bg-strong border tone-danger-bd tone-danger-fg text-xs flex items-center space-x-2">
              <i data-lucide="alert-triangle" class="w-4 h-4 tone-danger-fg shrink-0"></i>
              <span>${escapeHtml(error)}</span>
            </div>
          ` : ''}

          ${success ? `
            <div class="p-3 rounded tone-success-bg-strong border tone-success-bd tone-success-fg text-xs flex items-center space-x-2">
              <i data-lucide="check-circle" class="w-4 h-4 tone-success-fg shrink-0"></i>
              <span>${escapeHtml(success)}</span>
            </div>
          ` : ''}

          <p class="text-[var(--text-muted)]">
            Wähle das Lasttest-Framework, das auf diesem Agenten automatisch installiert werden soll:
          </p>

          <div class="grid grid-cols-2 gap-3">
            <div class="p-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover-tone-primary-bd transition-colors flex flex-col justify-between">
              <div>
                <div class="flex items-center space-x-2">
                  <div class="w-6 h-6 rounded tone-accent-bg-strong tone-accent-fg flex items-center justify-center font-bold text-xs">k6</div>
                  <span class="font-semibold text-[var(--text-main)]">Grafana k6</span>
                </div>
                <p class="text-[11px] text-[var(--text-muted)] mt-2">Modernes JavaScript/TypeScript Lasttest-Tool für hohe VU-Dichten mit minimalem Speicherverbrauch.</p>
              </div>
              <button class="btn-confirm-install-executor mt-4 w-full py-1.5 px-3 tone-accent-solid hover-tone-accent-solid text-white rounded font-medium text-xs flex items-center justify-center space-x-1.5 ${installingEngine ? 'opacity-50 cursor-not-allowed' : ''}" data-agent-id="${escapeHtml(agentId)}" data-engine="k6">
                <i data-lucide="${installingEngine === 'k6' ? 'rotate-cw' : 'download'}" class="w-3.5 h-3.5 ${installingEngine === 'k6' ? 'animate-spin' : ''}"></i>
                <span>${installingEngine === 'k6' ? 'Installiere k6...' : 'k6 installieren'}</span>
              </button>
            </div>

            <div class="p-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover-tone-warning-bd transition-colors flex flex-col justify-between">
              <div>
                <div class="flex items-center space-x-2">
                  <div class="w-6 h-6 rounded tone-warning-bg-strong tone-warning-fg flex items-center justify-center font-bold text-xs">JM</div>
                  <span class="font-semibold text-[var(--text-main)]">Apache JMeter</span>
                </div>
                <p class="text-[11px] text-[var(--text-muted)] mt-2">Klassisches Enterprise-Lasttest-Tool für komplexe HTTP-, JDBC- und SOAP-Szenarien inklusive Java 17.</p>
              </div>
              <button class="btn-confirm-install-executor mt-4 w-full py-1.5 px-3 tone-warning-solid hover-tone-warning-solid text-white rounded font-medium text-xs flex items-center justify-center space-x-1.5 ${installingEngine ? 'opacity-50 cursor-not-allowed' : ''}" data-agent-id="${escapeHtml(agentId)}" data-engine="jmeter">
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

export function renderBookingModal(agent, projects = []) {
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
            <div class="w-8 h-8 rounded-lg tone-info-bg-strong border tone-info-bd flex items-center justify-center tone-info-fg">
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
          <div id="booking-error-box" class="hidden p-3 rounded tone-danger-bg-strong border tone-danger-bd tone-danger-fg text-xs flex items-center space-x-2">
            <i data-lucide="alert-triangle" class="w-4 h-4 tone-danger-fg shrink-0"></i>
            <span id="booking-error-text"></span>
          </div>

          <div>
            <label class="block text-[var(--text-muted)] mb-1 font-medium">Projekt (optional)</label>
            <select id="booking-project-select" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-primary-bd">
              <option value="">-- Kein Projekt (Global) --</option>
              ${projects.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')}
            </select>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[var(--text-muted)] mb-1 font-medium">Startzeit</label>
              <input id="booking-start-time" type="datetime-local" value="${defaultStart}" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-primary-bd" />
            </div>
            <div>
              <label class="block text-[var(--text-muted)] mb-1 font-medium">Endzeit</label>
              <input id="booking-end-time" type="datetime-local" value="${defaultEnd}" class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-primary-bd" />
            </div>
          </div>
        </div>

        <div class="px-6 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end space-x-2">
          <button id="btn-close-booking-modal-cancel" class="px-3 py-1.5 text-xs bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] rounded transition-colors text-[var(--text-main)] font-medium">
            Abbrechen
          </button>
          <button id="btn-submit-booking" class="px-3 py-1.5 text-xs tone-info-solid hover-tone-info-solid text-white rounded transition-colors font-medium" data-agent-id="${escapeHtml(agentId)}">
            Reservierung speichern
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderGuideModal(port) {
  return `
    <div id="cluster-guide-modal" class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col">
        <div class="px-6 py-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-elevated)]">
          <div class="flex items-center space-x-3">
            <div class="w-8 h-8 rounded-lg tone-primary-bg-strong border tone-primary-bd flex items-center justify-center tone-primary-fg">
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
            <div class="p-3 rounded tone-neutral-solid border tone-neutral-bd font-mono text-[11px] tone-neutral-fg-strong overflow-x-auto select-text">
              docker run -d --name luprunner-agent-node-1 \\<br>
              &nbsp;&nbsp;-e LUP_CONTROLLER_URL=http://&lt;controller-ip&gt;:${port} \\<br>
              &nbsp;&nbsp;-p 9115:9115 \\<br>
              &nbsp;&nbsp;luprunner-agent:latest
            </div>
          </div>

          <div class="space-y-1">
            <div class="font-bold text-[var(--text-main)]">Option B: Windows Server oder Bare-Metal Linux</div>
            <div class="p-3 rounded tone-neutral-solid border tone-neutral-bd font-mono text-[11px] tone-neutral-fg-strong overflow-x-auto select-text">
              set LUP_CONTROLLER_URL=http://&lt;controller-ip&gt;:${port}<br>
              python -m src.agent.main
            </div>
          </div>
        </div>

        <div class="px-6 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end">
          <button id="btn-close-guide-modal-action" class="px-3 py-1.5 text-xs tone-primary-solid hover-tone-primary-solid text-white rounded transition-colors font-medium">
            Verstanden
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderCreateGroupModal() {
  return `
    <div id="create-group-modal" class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl w-full max-w-sm shadow-2xl overflow-hidden flex flex-col">
        <div class="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-elevated)]">
          <div class="flex items-center space-x-2.5">
            <div class="w-7 h-7 rounded-lg tone-accent-bg-strong border tone-accent-bd flex items-center justify-center tone-accent-fg">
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
              class="w-full bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-main)] focus:outline-none focus-tone-accent-bd"
              autofocus
            />
          </div>
        </div>

        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex justify-end space-x-2">
          <button id="btn-close-group-modal-cancel" class="px-3 py-1.5 text-xs bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] rounded text-[var(--text-main)] font-medium">
            Abbrechen
          </button>
          <button id="btn-submit-create-group" class="px-3 py-1.5 text-xs tone-accent-solid hover-tone-accent-solid text-white rounded font-medium">
            Gruppe anlegen
          </button>
        </div>
      </div>
    </div>
  `;
}
