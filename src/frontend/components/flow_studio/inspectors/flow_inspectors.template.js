/**
 * flow_inspectors.template.js
 * Spezifische, strukturierte Editoren für Ablaufsteuerungs-Nodes (AGENTS.md Regel 1 & 9).
 * HTTP-Request-Inspector ist modular ausgelagert in http_inspector.template.js.
 * Strikte Clean-Code-Trennung: Reines HTML, escapeHtml, keine Event-Listener.
 */

import { escapeHtml } from '../../../utils/html.js';
import { renderHttpRequestInspector } from './http_inspector.template.js?v=20261127c';

export function renderNodeInspectorForm({ node, testdataList = [], activePhaseTab = 'action', availableSlas = [] }) {
  if (!node) return '';

  if (node.type.startsWith('http.')) {
    return renderHttpRequestInspector(node);
  }

  switch (node.type) {
    case 'timing.think':
      return renderThinkTimeInspector(node);
    case 'data.fetch':
      return renderDataFetchInspector(node, testdataList);
    case 'flow.if':
      return renderFlowIfInspector(node);
    case 'flow.transaction':
      return renderTransactionInspector(node, testdataList, activePhaseTab, availableSlas);
    case 'flow.start':
      return renderFlowStartInspector(node, activePhaseTab);
    case 'flow.stop':
      return renderFlowStopInspector(node, activePhaseTab);
    default:
      return renderGenericInspector(node);
  }
}

function renderThinkTimeInspector(node) {
  const c = node.config || {};
  return `
    <div class="space-y-3 text-xs">
      <div>
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Wartezeit-Modus</label>
        <div class="space-y-1.5">
          ${[
            { id: 'random', title: 'Zufällig zwischen 0 und n ms', desc: 'Realistisches Benutzerverhalten' },
            { id: 'recorded', title: 'Aufgezeichneter Wert', desc: `Exakt ${c.recorded_ms ?? 0} ms aus Aufzeichnung` },
            { id: 'fixed', title: 'Fester Wert (ms)', desc: 'Konstante Pause' },
            { id: 'none', title: 'Keine Pause (0 ms)', desc: 'Für schnelle Smoke-Tests' }
          ].map(opt => `
            <label class="flex items-start space-x-2 p-2 rounded border border-[var(--border-color)] bg-[var(--vscode-editor-background)] cursor-pointer hover:border-teal-500/60">
              <input type="radio" name="think-mode" value="${opt.id}" ${c.mode === opt.id ? 'checked' : ''} class="mt-0.5 text-teal-500 focus:ring-0" />
              <div>
                <div class="font-semibold text-[var(--text-main)]">${escapeHtml(opt.title)}</div>
                <div class="text-[10px] text-[var(--text-muted)]">${escapeHtml(opt.desc)}</div>
              </div>
            </label>
          `).join('')}
        </div>
      </div>

      <div class="${c.mode === 'random' ? '' : 'hidden'}" id="wrap-think-random">
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Maximaldauer (n in ms)</label>
        <input type="number" id="inp-think-max" value="${c.max_ms ?? 3000}" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500 font-mono" />
      </div>

      <div class="${c.mode === 'fixed' ? '' : 'hidden'}" id="wrap-think-fixed">
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Feste Dauer (ms)</label>
        <input type="number" id="inp-think-fixed" value="${c.fixed_ms ?? 2000}" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500 font-mono" />
      </div>
    </div>
  `;
}

function renderDataFetchInspector(node, testdataList = []) {
  const c = node.config || {};
  return `
    <div class="space-y-3 text-xs">
      <div>
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Testdatenquelle auswählen</label>
        <select id="inp-fetch-pool" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold outline-none focus:border-teal-500">
          <option value="" disabled ${!c.testdata ? 'selected' : ''}>-- Bitte Testdaten wählen --</option>
          ${testdataList.map(td => `
            <option value="${escapeHtml(td.name)}" ${c.testdata === td.name ? 'selected' : ''}>${escapeHtml(td.name)} (${escapeHtml(td.source?.type || 'pool')})</option>
          `).join('')}
        </select>
      </div>

      <div class="p-2 rounded bg-teal-500/10 border border-teal-500/20 text-[11px] text-teal-400">
        Die Spalten dieser Testdaten stehen ab dieser Node über <span class="font-mono font-bold">{{ ${c.testdata || 'pool'}.spaltenname }}</span> in allen Folge-Requests zur Verfügung.
      </div>
    </div>
  `;
}

function renderFlowIfInspector(node) {
  const c = node.config || {};
  const cond = c.condition?.all?.[0] || { left: '{{ last.status }}', op: 'eq', right: '200' };

  return `
    <div class="space-y-3 text-xs">
      <div class="p-2 rounded bg-blue-500/10 border border-blue-500/20 text-blue-300 text-[11px] leading-tight">
        Verzweigung: Wenn die Bedingung erfüllt ist, wird der <strong>obere Ausgang (Dann)</strong> ausgeführt, andernfalls der <strong>untere Ausgang (Sonst)</strong>.
      </div>

      <div class="space-y-2">
        <div>
          <label class="block text-[10px] text-[var(--text-muted)] uppercase mb-1">Linker Wert (Ausdruck)</label>
          <input type="text" id="inp-if-left" value="${escapeHtml(cond.left || '')}" placeholder="{{ last.status }}" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] font-mono text-xs text-[var(--text-main)] outline-none focus:border-teal-500" />
        </div>

        <div>
          <label class="block text-[10px] text-[var(--text-muted)] uppercase mb-1">Operator</label>
          <select id="inp-if-op" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500">
            <option value="eq" ${cond.op === 'eq' ? 'selected' : ''}>Gleich (==)</option>
            <option value="ne" ${cond.op === 'ne' ? 'selected' : ''}>Ungleich (!=)</option>
            <option value="lt" ${cond.op === 'lt' ? 'selected' : ''}>Kleiner (&lt;)</option>
            <option value="lte" ${cond.op === 'lte' ? 'selected' : ''}>Kleiner gleich (&le;)</option>
            <option value="gt" ${cond.op === 'gt' ? 'selected' : ''}>Größer (&gt;)</option>
            <option value="gte" ${cond.op === 'gte' ? 'selected' : ''}>Größer gleich (&ge;)</option>
            <option value="contains" ${cond.op === 'contains' ? 'selected' : ''}>Enthält (contains)</option>
            <option value="exists" ${cond.op === 'exists' ? 'selected' : ''}>Existiert (is defined)</option>
          </select>
        </div>

        <div>
          <label class="block text-[10px] text-[var(--text-muted)] uppercase mb-1">Erwarteter Wert (Rechts)</label>
          <input type="text" id="inp-if-right" value="${escapeHtml(cond.right || '')}" placeholder="200" class="w-full px-2 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] font-mono text-xs text-[var(--text-main)] outline-none focus:border-teal-500" />
        </div>
      </div>
    </div>
  `;
}

function renderTransactionInspector(node, testdataList = [], activePhaseTab = 'action', availableSlas = []) {
  const c = node.config || {};
  const isNet = c.ignore_think_time !== false;
  const childSteps = node.slots?.body || [];

  return `
    <div class="space-y-4 text-xs">
      
      <!-- 1. Allgemeine Transaktions-Einstellungen -->
      <div class="p-2.5 rounded-lg bg-[var(--vscode-sidebar)] border border-[var(--border-color)] space-y-3">
        <div>
          <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Transaktions-Name</label>
          <input type="text" id="inp-tx-name" value="${escapeHtml(c.name || node.name || '')}" placeholder="01_Login" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-purple-500 font-semibold" />
        </div>

        <!-- Denkzeiten-Option (Netto vs Brutto) -->
        <div>
          <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Wartezeiten (Think Times)</label>
          <div class="grid grid-cols-2 gap-2">
            <label class="flex items-start space-x-2 p-2 rounded border border-[var(--border-color)] bg-[var(--vscode-editor-background)] cursor-pointer hover:border-purple-500/60 ${isNet ? 'border-purple-500/50 bg-purple-500/5' : ''}">
              <input type="radio" name="tx-think-mode" value="net" ${isNet ? 'checked' : ''} class="mt-0.5 text-purple-500 focus:ring-0" />
              <div>
                <div class="font-semibold text-emerald-400">⚡ Netto</div>
                <div class="text-[10px] text-[var(--text-muted)] leading-tight">Denkzeiten abziehen (reine Serverzeit)</div>
              </div>
            </label>

            <label class="flex items-start space-x-2 p-2 rounded border border-[var(--border-color)] bg-[var(--vscode-editor-background)] cursor-pointer hover:border-purple-500/60 ${!isNet ? 'border-purple-500/50 bg-purple-500/5' : ''}">
              <input type="radio" name="tx-think-mode" value="gross" ${!isNet ? 'checked' : ''} class="mt-0.5 text-purple-500 focus:ring-0" />
              <div>
                <div class="font-semibold text-amber-300">⏱ Brutto</div>
                <div class="text-[10px] text-[var(--text-muted)] leading-tight">Inklusive aller Denkzeiten</div>
              </div>
            </label>
          </div>
        </div>

        <!-- SLA-Klasse Dropdown -->
        <div>
          <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">SLA-Klasse (Projekt)</label>
          <select id="inp-tx-sla-class" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-purple-500 font-semibold">
            <option value="">– Keine SLA-Klasse zugewiesen –</option>
            ${(availableSlas || []).map(s => `
              <option value="${escapeHtml(s.name)}" ${(c.sla_class === s.name) ? 'selected' : ''}>
                ${escapeHtml(s.name)} (P95: &lt; ${s.max_response_time_ms || 1500}ms)
              </option>
            `).join('')}
          </select>
        </div>

        <!-- SLA Schwellenwert -->
        <div>
          <div class="flex items-center justify-between mb-1">
            <label class="text-[11px] font-semibold text-[var(--text-muted)] uppercase">SLA-Ziel (ms)</label>
            <span class="text-[10px] text-[var(--text-muted)]">Maximal erlaubte Reaktionszeit</span>
          </div>
          <div class="relative">
            <input type="number" id="inp-tx-sla" value="${c.sla_ms != null ? escapeHtml(c.sla_ms) : ''}" placeholder="z. B. 1500" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] font-mono text-xs text-[var(--text-main)] outline-none focus:border-purple-500" />
            <span class="absolute right-2 top-1.5 text-[10px] text-[var(--text-muted)] font-mono">ms</span>
          </div>
          <div class="flex items-center space-x-1.5 mt-1.5">
            <button type="button" class="px-1.5 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-purple-500/50 text-[10px] font-mono text-purple-300 cursor-pointer tx-sla-preset" data-ms="500">500ms</button>
            <button type="button" class="px-1.5 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-purple-500/50 text-[10px] font-mono text-purple-300 cursor-pointer tx-sla-preset" data-ms="1000">1.0s</button>
            <button type="button" class="px-1.5 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-purple-500/50 text-[10px] font-mono text-purple-300 cursor-pointer tx-sla-preset" data-ms="1500">1.5s</button>
            <button type="button" class="px-1.5 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-purple-500/50 text-[10px] font-mono text-purple-300 cursor-pointer tx-sla-preset" data-ms="2500">2.5s</button>
          </div>
        </div>
      </div>

      <!-- 2. Inkludierte Requests & Schritte (1:1 wie außerhalb bedienbar) -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <label class="text-[11px] font-semibold text-[var(--text-muted)] uppercase flex items-center space-x-1.5">
            <i data-lucide="layers" class="w-3.5 h-3.5 text-purple-400"></i>
            <span>Enthaltene Aktionen (${childSteps.length})</span>
          </label>
          <div class="flex items-center space-x-1.5">
            <button type="button" class="px-2 py-1 rounded text-[10px] font-semibold bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 border border-teal-500/30 transition-all cursor-pointer flex items-center space-x-1" data-action="tx-add-http">
              <i data-lucide="plus" class="w-3 h-3"></i>
              <span>HTTP-Request</span>
            </button>
            <button type="button" class="px-2 py-1 rounded text-[10px] font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 transition-all cursor-pointer flex items-center space-x-1" data-action="tx-add-think">
              <i data-lucide="clock" class="w-3 h-3"></i>
              <span>Denkzeit</span>
            </button>
          </div>
        </div>

        ${childSteps.length === 0 ? `
          <div class="p-6 rounded-lg border border-dashed border-[var(--border-color)] text-center text-[var(--text-muted)] space-y-1">
            <div class="font-semibold text-xs">Noch keine Aktionen in dieser Transaktion.</div>
            <div class="text-[11px]">Klicke oben auf <strong>+ HTTP-Request</strong>, um den ersten Request hinzuzufügen.</div>
          </div>
        ` : `
          <div class="space-y-2" id="tx-substeps-list">
            ${childSteps.map((step, idx) => {
              const isHttp = step.type.startsWith('http.');
              const stepMethod = isHttp ? (step.config?.method || 'GET') : '';
              const stepTitle = step.name || (isHttp && step.config?.url ? step.config.url : step.type);
              const isSubExpanded = step._expanded !== false;

              return `
                <div class="flow-tx-substep-card rounded-lg border border-[var(--border-color)] bg-[var(--vscode-sidebar)] overflow-hidden" data-substep-id="${escapeHtml(step.id)}">
                  
                  <!-- Substep Header -->
                  <div class="flex items-center justify-between px-2.5 py-1.5 bg-[var(--bg-hover)] cursor-pointer select-none border-b border-[var(--border-color)]" data-action="substep-toggle-expand" data-substep-id="${escapeHtml(step.id)}">
                    <div class="flex items-center space-x-2 min-w-0 flex-1">
                      <span class="font-mono text-[10px] font-bold text-[var(--text-muted)]">${idx + 1}.</span>
                      ${isHttp ? `
                        <span class="flow-card-method flow-card-method--${escapeHtml(stepMethod.toLowerCase())}">${escapeHtml(stepMethod)}</span>
                      ` : `
                        <span class="flow-card-badge text-sky-300 font-mono">WAIT</span>
                      `}
                      <span class="text-xs font-semibold text-[var(--text-main)] truncate" title="${escapeHtml(stepTitle)}">${escapeHtml(stepTitle)}</span>
                    </div>

                    <div class="flex items-center space-x-1 shrink-0 ml-2">
                      ${idx > 0 ? `
                        <button type="button" class="p-1 rounded hover:bg-[var(--vscode-editor-background)] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer" data-action="substep-move-up" data-substep-id="${escapeHtml(step.id)}" title="Nach oben verschieben">
                          <i data-lucide="arrow-up" class="w-3 h-3"></i>
                        </button>
                      ` : ''}
                      ${idx < childSteps.length - 1 ? `
                        <button type="button" class="p-1 rounded hover:bg-[var(--vscode-editor-background)] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer" data-action="substep-move-down" data-substep-id="${escapeHtml(step.id)}" title="Nach unten verschieben">
                          <i data-lucide="arrow-down" class="w-3 h-3"></i>
                        </button>
                      ` : ''}
                      
                      <!-- Auf-/Zuklappen -->
                      <button type="button" class="p-1 rounded hover:bg-[var(--vscode-editor-background)] text-teal-400 cursor-pointer" data-action="substep-toggle-expand" data-substep-id="${escapeHtml(step.id)}" title="${isSubExpanded ? 'Einklappen' : 'Bearbeiten'}">
                        <i data-lucide="${isSubExpanded ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
                      </button>

                      <!-- Löschen -->
                      <button type="button" class="p-1 rounded hover:bg-[var(--vscode-editor-background)] text-red-400 hover:text-red-300 cursor-pointer" data-action="substep-delete" data-substep-id="${escapeHtml(step.id)}" title="Aus Transaktion entfernen">
                        <i data-lucide="trash-2" class="w-3 h-3"></i>
                      </button>
                    </div>
                  </div>

                  <!-- Substep Body: Exakt das gleiche Formular wie außerhalb! -->
                  ${isSubExpanded ? `
                    <div class="p-2.5 bg-[var(--vscode-editor-background)] flow-tx-substep-form" data-node-id="${escapeHtml(step.id)}">
                      <div class="mb-2.5">
                        <label class="block text-[10px] text-[var(--text-muted)] uppercase font-semibold mb-0.5">Titel / Name</label>
                        <input type="text" class="w-full px-2 py-1 rounded bg-[var(--field-bg)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold outline-none focus:border-teal-500" data-field="node-name" data-node-id="${escapeHtml(step.id)}" value="${escapeHtml(step.name || '')}" placeholder="${escapeHtml(stepTitle)}" />
                      </div>
                      ${renderNodeInspectorForm({ node: step, testdataList, activePhaseTab })}
                    </div>
                  ` : ''}

                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>

    </div>
  `;
}

function renderFlowStartInspector(node, activePhaseTab = 'action') {
  const c = node.config || {};
  const isActionPhase = activePhaseTab === 'action';
  const targetPhase = isActionPhase ? 'init' : 'action';
  const targetTitle = isActionPhase ? 'VU Init' : 'VU Run';
  const targetDesc = isActionPhase 
    ? 'Vor der Iterationsschleife: Testdaten bereitstellen, Login & Authentifizierung 1x pro VU ausführen.' 
    : 'Zurück zur iterativen Hauptschleife des Lasttests wechseln.';
  const btnIcon = isActionPhase ? 'log-in' : 'repeat';

  return `
    <div class="space-y-3 text-xs">
      <div class="p-2.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[11px] leading-relaxed flex items-center space-x-2.5">
        <svg viewBox="0 0 24 24" width="18" height="18" class="shrink-0" aria-label="Ampel Grün">
          <rect x="6" y="2" width="12" height="20" rx="3.5" fill="#18181b" stroke="#3f3f46" stroke-width="1.2"/>
          <circle cx="12" cy="6" r="2.2" fill="#450a0a"/>
          <circle cx="12" cy="12" r="2.2" fill="#422006"/>
          <circle cx="12" cy="18" r="2.5" fill="#22c55e"/>
          <circle cx="12" cy="18" r="1.2" fill="#86efac"/>
        </svg>
        <div>
          <span class="font-bold">Einstiegspunkt (Go / Run):</span> Hier beginnt der Ablauf. Jede VU-Iteration startet an diesem Baustein.
        </div>
      </div>

      <!-- Direktlink zu VU Init -->
      <div class="p-2.5 rounded-lg bg-[var(--vscode-sidebar)] border border-[var(--border-color)] space-y-2">
        <div class="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
          <span>${isActionPhase ? 'Initialisierung (VU Setup)' : 'Ablauf-Navigation'}</span>
          <span class="text-[10px] text-teal-400 font-normal">${isActionPhase ? '1x vor Start' : 'Schleife'}</span>
        </div>
        <p class="text-[11px] text-[var(--text-muted)] leading-tight">
          ${targetDesc}
        </p>
        <button type="button"
                data-action="select-phase"
                data-phase-id="${targetPhase}"
                class="w-full flex items-center justify-between px-3 py-2 rounded-md bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-300 hover:text-teal-200 text-xs font-semibold transition-all cursor-pointer group shadow-sm">
          <span class="flex items-center space-x-2">
            <i data-lucide="${btnIcon}" class="w-3.5 h-3.5 text-teal-400"></i>
            <span>Zu &bdquo;${targetTitle}&ldquo; Tab wechseln</span>
          </span>
          <i data-lucide="arrow-right" class="w-3.5 h-3.5 text-teal-400 transition-transform group-hover:translate-x-1"></i>
        </button>
      </div>

      <div>
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Ablauf-Bezeichnung / Start-Label</label>
        <input type="text" id="inp-start-label" value="${escapeHtml(c.label || node.name || 'Start (Go)')}" placeholder="z. B. VU Run Start" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500" />
      </div>
    </div>
  `;
}

function renderFlowStopInspector(node, activePhaseTab = 'action') {
  const c = node.config || {};
  const isActionPhase = activePhaseTab === 'action';
  const targetPhase = isActionPhase ? 'finish' : 'action';
  const targetTitle = isActionPhase ? 'VU Finish' : 'VU Run';
  const targetDesc = isActionPhase 
    ? 'Nach allen Iterationen: Logout, Sitzungsabbau und Ressourcen-Cleanup am Testende durchführen.' 
    : 'Zurück zur iterativen Hauptschleife des Lasttests wechseln.';
  const btnIcon = isActionPhase ? 'log-out' : 'repeat';

  return `
    <div class="space-y-3 text-xs">
      <div class="p-2.5 rounded bg-red-500/10 border border-red-500/20 text-red-300 text-[11px] leading-relaxed flex items-center space-x-2.5">
        <svg viewBox="0 0 24 24" width="18" height="18" class="shrink-0" aria-label="Stoppschild">
          <polygon points="7.86,2 16.14,2 22,7.86 22,16.14 16.14,22 7.86,22 2,16.14 2,7.86" fill="#dc2626" stroke="#ffffff" stroke-width="1.2"/>
          <text x="12" y="14" text-anchor="middle" font-size="5.8" font-weight="900" font-family="system-ui, -apple-system, sans-serif" fill="#ffffff" letter-spacing="0.4">STOP</text>
        </svg>
        <div>
          <span class="font-bold">Ablauf-Ende (STOP):</span> Beendet den Ablauf oder die Iteration an dieser Stelle.
        </div>
      </div>

      <!-- Direktlink zu VU Finish -->
      <div class="p-2.5 rounded-lg bg-[var(--vscode-sidebar)] border border-[var(--border-color)] space-y-2">
        <div class="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
          <span>${isActionPhase ? 'Nachbereitung (Cleanup)' : 'Ablauf-Navigation'}</span>
          <span class="text-[10px] text-amber-400 font-normal">${isActionPhase ? 'Nach Testende' : 'Schleife'}</span>
        </div>
        <p class="text-[11px] text-[var(--text-muted)] leading-tight">
          ${targetDesc}
        </p>
        <button type="button"
                data-action="select-phase"
                data-phase-id="${targetPhase}"
                class="w-full flex items-center justify-between px-3 py-2 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 hover:text-amber-200 text-xs font-semibold transition-all cursor-pointer group shadow-sm">
          <span class="flex items-center space-x-2">
            <i data-lucide="${btnIcon}" class="w-3.5 h-3.5 text-amber-400"></i>
            <span>Zu &bdquo;${targetTitle}&ldquo; Tab wechseln</span>
          </span>
          <i data-lucide="arrow-right" class="w-3.5 h-3.5 text-amber-400 transition-transform group-hover:translate-x-1"></i>
        </button>
      </div>

      <div>
        <label class="block text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-1">Abbruch-Reichweite</label>
        <select id="inp-stop-scope" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-semibold outline-none focus:border-teal-500">
          <option value="iteration" ${c.scope === 'iteration' ? 'selected' : ''}>Aktuelle Iteration abbrechen (nächste Schleife)</option>
          <option value="vu" ${c.scope === 'vu' ? 'selected' : ''}>Virtuellen Benutzer beenden</option>
          <option value="test" ${c.scope === 'test' ? 'selected' : ''}>Gesamten Lasttest sofort abbrechen</option>
        </select>
      </div>
    </div>
  `;
}

function renderGenericInspector(node) {
  return `
    <div class="space-y-3 text-xs">
      <div>
        <label class="block text-[11px] text-[var(--text-muted)] uppercase font-semibold mb-1">Titel / Name</label>
        <input type="text" id="inp-generic-name" value="${escapeHtml(node.name || '')}" class="w-full px-2 py-1.5 rounded bg-[var(--vscode-editor-background)] border border-[var(--border-color)] text-xs text-[var(--text-main)] outline-none focus:border-teal-500" />
      </div>
    </div>
  `;
}
