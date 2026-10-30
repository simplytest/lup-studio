/**
 * node_workbench.template.js
 * Ganzheitliche 3-Spalten Node-Workbench für Luprunner Flow Studio (AGENTS.md Regel 1 & 8).
 * Strikte Clean-Code-Trennung: Reines HTML-Template mit escapeHtml, keinerlei DOM-Zugriffe oder Business-Logik.
 *
 * Spalte 1: 1. INPUT (EINGANG) – Verfügbare Variablen aus Vorstufen, Testdaten, Globals
 * Spalte 2: 2. REQUEST (PROPERTIES) – Methode, URL, Body, Headers, Query-Parameter
 * Spalte 3: 3. RESPONSE & AUSGANG – Run 1 vs. Run 2 vs. Live, Select-to-Extract, Extraktoren, Checks, Outputs
 */

import { escapeHtml } from '../../utils/html.js';
import { pluginRegistry } from '../../../shared/flow/plugins/plugin_registry.js';
import { renderNodeInspectorForm } from './inspectors/flow_inspectors.template.js';
import { getAvailableVariablesForNode } from '../../../shared/flow/ir/ir_model.js';

/**
 * Rendert die ganzheitliche Node-Workbench als Full-Height Overlay über dem Canvas
 */
export function renderNodeWorkbenchTemplate({
  node,
  flow,
  activePhaseTab = 'action',
  workbenchTab = 'all',
  responseViewMode = null,
  availableSlas = [],
  availableGoals = []
}) {
  if (!node) return '';

  // Wenn es kein HTTP-Request ist (z. B. Pause, Transaktion, Bedingung, Testdaten),
  // spezifischen fokussierten Inspector anzeigen statt erzwungenem HTTP-Request-Layout!
  if (!node.type.startsWith('http.')) {
    return renderNonHttpWorkbenchTemplate({ node, flow, activePhaseTab, availableSlas, availableGoals });
  }

  const c = node.config || {};
  const method = c.method || (node.type.startsWith('http.') ? node.type.replace('http.', '').toUpperCase() : 'GET');
  const mainTitle = node.name || (node.type.startsWith('http.') ? `${method} ${c.url || 'Request'}` : node.type);
  const extractList = c.extract || [];
  const checkList = c.checks || [];

  // Verfügbare Variablen aus dem Flow für diesen Schritt sammeln (Input Scope)
  const availableVars = getAvailableVariablesForNode(flow, node.id, activePhaseTab);

  // Response-Daten (Aufzeichnung Run 1 vs. Replay Run 2 vs. Live 1-VU)
  const recorded = node.recordedResponse || node._baseExecution;
  const secondary = node.secondaryResponse || node._secondaryExecution;
  const live = node._lastExecution?.response || (node._lastExecution?.statusCode ? node._lastExecution : null);
  
  const viewMode = responseViewMode || node._responseViewMode || (recorded ? 'recorded' : (secondary ? 'secondary' : (live ? 'live' : 'recorded')));
  const currentResponse = viewMode === 'live' && live 
    ? live 
    : (viewMode === 'secondary' && secondary ? secondary : (recorded || secondary || live));

  // Status & Timing
  const statusCode = currentResponse ? (currentResponse.statusCode || currentResponse.status_code || 200) : null;
  const statusText = currentResponse ? (currentResponse.statusText || currentResponse.status_text || 'OK') : '';
  const isOk = statusCode ? (statusCode >= 200 && statusCode < 400) : true;
  const durationMs = currentResponse ? (currentResponse.durationMs || currentResponse.duration_ms || 0) : 0;
  const mimeType = currentResponse ? (currentResponse.mimeType || currentResponse.headers?.['content-type'] || currentResponse.headers?.['Content-Type'] || '') : '';
  const bodyText = currentResponse ? (typeof currentResponse.body === 'object' ? JSON.stringify(currentResponse.body, null, 2) : String(currentResponse.body || '')) : '';

  // JSON Pretty-Print
  let formattedBody = bodyText;
  let isJson = false;
  if (bodyText && (mimeType.includes('json') || bodyText.trim().startsWith('{') || bodyText.trim().startsWith('['))) {
    try {
      const parsed = JSON.parse(bodyText);
      formattedBody = JSON.stringify(parsed, null, 2);
      isJson = true;
    } catch (_) {}
  }

  // Header-Farben passend zur HTTP-Methode
  const methodColors = {
    GET: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
    POST: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    PUT: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    PATCH: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    DELETE: 'bg-rose-500/20 text-rose-300 border-rose-500/40'
  };
  const methodClass = methodColors[method] || 'bg-slate-500/20 text-slate-300 border-slate-500/40';

  return `
    <div class="flow-workbench-overlay" id="flow-node-workbench" data-node-id="${escapeHtml(node.id)}">
      
      <!-- 1. Top Bar: Navigation, Titel, Test-Aktionen & Schließen -->
      <header class="flow-workbench-header">
        <div class="flex items-center space-x-3 min-w-0">
          <button class="flow-workbench-btn-back cursor-pointer" data-action="close-workbench" title="Zurück zum Canvas (Esc)">
            <i data-lucide="arrow-left" class="w-4 h-4"></i>
            <span>Canvas</span>
          </button>

          <div class="h-4 w-px bg-[var(--border-color)]"></div>

          <!-- Method & Title -->
          <div class="flex items-center space-x-2 min-w-0">
            <span class="px-2 py-0.5 rounded text-[11px] font-mono font-bold border ${methodClass}">
              ${escapeHtml(method)}
            </span>
            <input type="text" 
                   class="flow-workbench-title-input" 
                   data-field="node-name" 
                   value="${escapeHtml(node.name || '')}" 
                   placeholder="Schritt-Name eingeben..." 
                   title="Klicken zum Umbenennen des Schritts" />
          </div>

          <span class="text-[10px] text-[var(--text-muted)] font-mono uppercase px-2 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)]">
            Phase: ${escapeHtml(activePhaseTab.toUpperCase())}
          </span>
        </div>

        <!-- Schnell-Aktionen rechts -->
        <div class="flex items-center space-x-2 shrink-0">
          <!-- 1-VU Protokoll-Debug-Lauf für diesen Einzelschritt -->
          <button class="flow-workbench-btn-action tone-success-solid font-medium text-white shadow-xs cursor-pointer" data-action="workbench-run-node" data-node-id="${escapeHtml(node.id)}" title="Diesen Schritt isoliert im 1-VU Protokoll-Test ausführen">
            <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
            <span>Schritt testen (1-VU)</span>
          </button>

          <button class="flow-workbench-btn-action bg-[var(--vscode-sidebar)] hover:bg-[var(--bg-hover)] text-[var(--text-main)] border border-[var(--border-color)] cursor-pointer" data-action="workbench-set-baseline" data-node-id="${escapeHtml(node.id)}" title="Aktuelle Ausführung als Baseline-Sollzustand sichern">
            <i data-lucide="bookmark" class="w-3.5 h-3.5 text-amber-400"></i>
            <span>Als Baseline</span>
          </button>

          <button class="flow-workbench-btn-action bg-purple-500/20 text-purple-300 border border-purple-500/30 hover:bg-purple-500/30 cursor-pointer" data-action="workbench-analyze-ai" data-node-id="${escapeHtml(node.id)}" title="Untersucht Abweichungen & Fehler per lokalem Ollama LLM">
            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
            <span>KI-Analyse</span>
          </button>

          <div class="h-4 w-px bg-[var(--border-color)] mx-1"></div>

          <button class="flow-workbench-btn-close cursor-pointer" data-action="close-workbench" title="Workbench schließen (Esc)">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </header>

      <!-- 2. Hauptinhalt: 3 strukturierte Spalten (Eingang ➔ Properties ➔ Ausgang) -->
      <div class="flow-workbench-body">
        
        <!-- ================= SPALTE 1: 1. INPUT (EINGANG) ================= -->
        <section class="flow-workbench-col flow-workbench-col--input">
          <div class="flow-workbench-col-header">
            <div class="flex items-center space-x-1.5">
              <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
              <span class="font-bold text-xs uppercase tracking-wider text-[var(--text-main)]">1. Input (Eingang)</span>
            </div>
            <span class="text-[10px] text-emerald-400 font-mono">${availableVars.length} verfügbar</span>
          </div>

          <div class="flow-workbench-col-content space-y-3">
            <div class="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Verfügbare Variablen aus vorherigen Schritten, Testdaten & Globals. Klicke auf ein Feld, um <code class="text-teal-400 font-mono text-[10px]">{{ var }}</code> direkt in den Request einzusetzen.
            </div>

            <!-- Variablen-Liste gruppiert -->
            <div class="space-y-3" id="wb-available-vars-list">
              <!-- A: Aus vorherigen Schritten (Extrahierte Session-Tokens etc.) -->
              <div class="space-y-1.5">
                <span class="text-[10px] font-bold uppercase tracking-wider text-teal-400 flex items-center gap-1">
                  <i data-lucide="link" class="w-3 h-3"></i>
                  <span>Aus Vorstufen (${availableVars.filter(v => v.category === 'extracted').length})</span>
                </span>
                <div class="space-y-1">
                  ${availableVars.filter(v => v.category === 'extracted').map(v => `
                    <div class="p-1.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-teal-500/50 flex items-center justify-between cursor-pointer group transition"
                         data-action="wb-insert-variable" 
                         data-var-name="${escapeHtml(v.name)}" 
                         title="Klicken zum Einfügen von {{ ${escapeHtml(v.name)} }}">
                      <div class="min-w-0 pr-2">
                        <span class="font-mono text-xs font-bold text-teal-300">{{ ${escapeHtml(v.name)} }}</span>
                        <div class="text-[9px] text-[var(--text-muted)] truncate">aus ${escapeHtml(v.source)}</div>
                      </div>
                      <span class="text-[10px] text-teal-400 opacity-0 group-hover:opacity-100 font-mono shrink-0">+ Einfügen</span>
                    </div>
                  `).join('')}
                  ${availableVars.filter(v => v.category === 'extracted').length === 0 ? `
                    <div class="text-[10px] text-[var(--text-muted)] italic p-2 rounded bg-[var(--vscode-sidebar)]/50 border border-[var(--border-color)]/50">
                      Noch keine Variablen aus vorherigen Schritten extrahiert.
                    </div>
                  ` : ''}
                </div>
              </div>

              <!-- B: Aus Testdaten (CSV / Datapools) -->
              <div class="space-y-1.5 pt-2 border-t border-[var(--border-color)]">
                <span class="text-[10px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1">
                  <i data-lucide="database" class="w-3 h-3"></i>
                  <span>Testdaten (${availableVars.filter(v => v.category === 'testdata').length})</span>
                </span>
                <div class="space-y-1">
                  ${availableVars.filter(v => v.category === 'testdata').map(v => `
                    <div class="p-1.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-sky-500/50 flex items-center justify-between cursor-pointer group transition"
                         data-action="wb-insert-variable" 
                         data-var-name="${escapeHtml(v.name)}" 
                         title="Klicken zum Einfügen von {{ ${escapeHtml(v.name)} }}">
                      <div class="min-w-0 pr-2">
                        <span class="font-mono text-xs font-bold text-sky-300">{{ ${escapeHtml(v.name)} }}</span>
                        <div class="text-[9px] text-[var(--text-muted)] truncate">${escapeHtml(v.source)}</div>
                      </div>
                      <span class="text-[10px] text-sky-400 opacity-0 group-hover:opacity-100 font-mono shrink-0">+ Einfügen</span>
                    </div>
                  `).join('')}
                  ${availableVars.filter(v => v.category === 'testdata').length === 0 ? `
                    <div class="text-[10px] text-[var(--text-muted)] italic p-2 rounded bg-[var(--vscode-sidebar)]/50 border border-[var(--border-color)]/50">
                      Keine Testdaten-Dateien geladen.
                    </div>
                  ` : ''}
                </div>
              </div>

              <!-- C: Global & Settings (z. B. base_url) -->
              <div class="space-y-1.5 pt-2 border-t border-[var(--border-color)]">
                <span class="text-[10px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1">
                  <i data-lucide="settings" class="w-3 h-3"></i>
                  <span>Global & Settings</span>
                </span>
                <div class="space-y-1">
                  ${availableVars.filter(v => v.category === 'global').map(v => `
                    <div class="p-1.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-amber-500/50 flex items-center justify-between cursor-pointer group transition"
                         data-action="wb-insert-variable" 
                         data-var-name="${escapeHtml(v.name)}" 
                         title="Klicken zum Einfügen von {{ ${escapeHtml(v.name)} }}">
                      <div class="min-w-0 pr-2">
                        <span class="font-mono text-xs font-bold text-amber-300">{{ ${escapeHtml(v.name)} }}</span>
                        <div class="text-[9px] text-[var(--text-muted)] truncate">${escapeHtml(v.value || v.source)}</div>
                      </div>
                      <span class="text-[10px] text-amber-400 opacity-0 group-hover:opacity-100 font-mono shrink-0">+ Einfügen</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>

            <!-- Notiz & Dokumentation für diesen Schritt -->
            <div class="pt-3 border-t border-[var(--border-color)]">
              <div class="border border-[var(--border-color)] rounded bg-[var(--vscode-sidebar)] overflow-hidden">
                <details class="group" ${node.note ? 'open' : ''}>
                  <summary class="p-2 text-xs font-semibold text-[var(--text-main)] cursor-pointer flex items-center justify-between hover:bg-[var(--bg-hover)] select-none">
                    <div class="flex items-center space-x-1.5">
                      <i data-lucide="sticky-note" class="w-3.5 h-3.5 text-amber-400"></i>
                      <span>Notiz & Dokumentation</span>
                    </div>
                    <span class="text-[10px] text-amber-400 font-mono">${node.note ? 'Notiz vorhanden' : '+ Notiz'}</span>
                  </summary>
                  <div class="p-2 space-y-1.5 border-t border-[var(--border-color)]">
                    <textarea id="wb-node-note" class="flow-workbench-input w-full font-sans text-xs resize-y" rows="3" placeholder="Notiz oder Erklärung zu diesem Schritt...">${escapeHtml(node.note || '')}</textarea>
                  </div>
                </details>
              </div>
            </div>
          </div>
        </section>


        <!-- ================= SPALTE 2: 2. REQUEST (PROPERTIES) ================= -->
        <section class="flow-workbench-col flow-workbench-col--request">
          <div class="flow-workbench-col-header">
            <div class="flex items-center space-x-1.5">
              <span class="w-2 h-2 rounded-full bg-sky-400"></span>
              <span class="font-bold text-xs uppercase tracking-wider text-[var(--text-main)]">2. Request (Properties)</span>
            </div>
            <span class="text-[10px] text-[var(--text-muted)] font-mono">Was wird gesendet?</span>
          </div>

          <div class="flow-workbench-col-content space-y-3">
            <!-- Methode & URL Zeile -->
            <div class="space-y-1">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase">Methode & URL</label>
              <div class="flex space-x-1.5">
                <select class="flow-workbench-select w-28 shrink-0 font-mono font-bold" id="wb-req-method">
                  ${['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map(m => `
                    <option value="${m}" ${method === m ? 'selected' : ''}>${m}</option>
                  `).join('')}
                </select>
                <input type="text" 
                       id="wb-req-url" 
                       class="flow-workbench-input flex-1 font-mono text-xs selection:bg-teal-900" 
                       value="${escapeHtml(c.url || '')}" 
                       placeholder="{{ base_url }}/api/v1/resource" 
                       title="Ziel-URL (unterstützt {{ variablen }})" />
              </div>
            </div>

            <!-- Payload / Body -->
            <div class="space-y-1">
              <div class="flex items-center justify-between">
                <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase">Payload / Body</label>
                <select class="flow-workbench-select text-[11px] py-0.5 px-1.5" id="wb-req-body-type">
                  <option value="none" ${!c.body || c.body.type === 'none' ? 'selected' : ''}>Kein Body</option>
                  <option value="json" ${c.body?.type === 'json' ? 'selected' : ''}>JSON (application/json)</option>
                  <option value="form" ${c.body?.type === 'form' ? 'selected' : ''}>Form-Data (URL-encoded)</option>
                  <option value="raw" ${c.body?.type === 'raw' ? 'selected' : ''}>Raw Text</option>
                </select>
              </div>
              <div class="relative ${(!c.body || c.body.type === 'none') ? 'hidden' : ''}" id="wb-body-editor-wrap">
                <textarea id="wb-req-body-content" 
                          class="flow-workbench-textarea font-mono text-xs leading-relaxed" 
                          rows="7" 
                          placeholder="{\n  \"key\": \"value\"\n}">${escapeHtml(c.body?.content || c.body?.json || c.body?.raw || '')}</textarea>
              </div>
            </div>

            <!-- Akkordeons für Headers & Query-Parameter -->
            <div class="space-y-2 pt-1">
              <details class="flow-workbench-details" open>
                <summary class="flow-workbench-summary">
                  <span>Request Headers (${Object.keys(c.headers || {}).length})</span>
                  <span class="text-[10px] text-teal-400 font-mono">+ Header</span>
                </summary>
                <div class="p-2 space-y-1.5" id="wb-headers-list">
                  ${Object.entries(c.headers || {}).map(([k, v], idx) => `
                    <div class="flex items-center space-x-1.5 text-xs header-row" data-idx="${idx}">
                      <input type="text" class="flow-workbench-input flex-1 font-mono text-[11px] hdr-key" value="${escapeHtml(k)}" placeholder="Header Name" list="flow-common-headers" />
                      <input type="text" class="flow-workbench-input flex-1 font-mono text-[11px] hdr-val" value="${escapeHtml(String(v))}" placeholder="Wert" />
                      <button class="p-1 text-red-400 hover:bg-[var(--bg-hover)] rounded btn-del-hdr" title="Löschen">×</button>
                    </div>
                  `).join('')}
                  ${Object.keys(c.headers || {}).length === 0 ? `
                    <div class="text-[11px] text-[var(--text-muted)] italic py-1">Keine benutzerdefinierten Header.</div>
                  ` : ''}
                  <button type="button" class="text-[11px] text-teal-400 hover:underline pt-1 block cursor-pointer" id="wb-btn-add-header">+ Headerzeile hinzufügen</button>
                </div>
              </details>

              <details class="flow-workbench-details">
                <summary class="flow-workbench-summary">
                  <span>Query Parameter (${Object.keys(c.query || {}).length})</span>
                  <span class="text-[10px] text-teal-400 font-mono">+ Param</span>
                </summary>
                <div class="p-2 space-y-1.5" id="wb-query-list">
                  ${Object.entries(c.query || {}).map(([k, v], idx) => `
                    <div class="flex items-center space-x-1.5 text-xs query-row" data-idx="${idx}">
                      <input type="text" class="flow-workbench-input flex-1 font-mono text-[11px] qry-key" value="${escapeHtml(k)}" placeholder="Parameter Name" />
                      <input type="text" class="flow-workbench-input flex-1 font-mono text-[11px] qry-val" value="${escapeHtml(String(v))}" placeholder="Wert" />
                      <button class="p-1 text-red-400 hover:bg-[var(--bg-hover)] rounded btn-del-qry" title="Löschen">×</button>
                    </div>
                  `).join('')}
                  ${Object.keys(c.query || {}).length === 0 ? `
                    <div class="text-[11px] text-[var(--text-muted)] italic py-1">Keine Query-Parameter vorhanden.</div>
                  ` : ''}
                  <button type="button" class="text-[11px] text-teal-400 hover:underline pt-1 block cursor-pointer" id="wb-btn-add-query">+ Parameter hinzufügen</button>
                </div>
              </details>
            </div>

            <!-- SLA & Performance-Ziele (Goals) -->
            <div class="p-2.5 rounded-lg border border-purple-500/30 bg-purple-950/10 space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-[10px] font-bold uppercase tracking-wider text-purple-300 flex items-center space-x-1.5">
                  <i data-lucide="shield" class="w-3.5 h-3.5 text-purple-400"></i>
                  <span>SLA &amp; Performance-Ziele (Goals)</span>
                </span>
                <button type="button" 
                        class="text-[10px] text-purple-300 hover:text-purple-200 hover:underline flex items-center space-x-1 cursor-pointer"
                        data-action="wb-open-backlog-slas"
                        title="Öffnet die globale SLA- und Testziele-Verwaltung im Backlog">
                  <span>Backlog öffnen</span>
                  <i data-lucide="external-link" class="w-3 h-3"></i>
                </button>
              </div>

              <!-- SLA-Klasse Dropdown -->
              <div class="space-y-1">
                <div class="flex items-center justify-between">
                  <label class="text-[10px] font-semibold text-[var(--text-muted)] uppercase">SLA-Klasse (Projekt)</label>
                  <span class="text-[9px] text-purple-300/80 font-mono">${(availableSlas || []).length} verfügbar</span>
                </div>
                <select id="wb-node-sla-class" class="flow-workbench-select w-full text-xs font-semibold">
                  <option value="">– Keine SLA-Klasse zugewiesen –</option>
                  ${(availableSlas || []).map(s => `
                    <option value="${escapeHtml(s.name)}" ${(c.sla_class === s.name) ? 'selected' : ''}>
                      ${escapeHtml(s.name)} (P95: &lt; ${s.max_response_time_ms || 1500}ms)
                    </option>
                  `).join('')}
                </select>
              </div>

              <!-- SLA Schwellenwert (ms) & Quick Presets -->
              <div class="space-y-1">
                <div class="flex items-center justify-between">
                  <label class="text-[10px] font-semibold text-[var(--text-muted)] uppercase">Max. Reaktionszeit (ms)</label>
                  <span class="text-[9px] text-[var(--text-muted)]">SLA-Ziel Schwellenwert</span>
                </div>
                <div class="flex items-center space-x-1.5">
                  <div class="relative flex-1">
                    <input type="number" 
                           id="wb-node-sla-ms" 
                           class="flow-workbench-input w-full font-mono text-xs pr-8 text-purple-200" 
                           value="${c.sla_ms != null ? escapeHtml(c.sla_ms) : ''}" 
                           placeholder="z. B. 1500" />
                    <span class="absolute right-2 top-1.5 text-[10px] text-[var(--text-muted)] font-mono">ms</span>
                  </div>
                  <div class="flex items-center space-x-1 shrink-0">
                    <button type="button" class="px-1.5 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-purple-500/50 text-[10px] font-mono text-purple-300 cursor-pointer wb-sla-preset" data-ms="500">500ms</button>
                    <button type="button" class="px-1.5 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-purple-500/50 text-[10px] font-mono text-purple-300 cursor-pointer wb-sla-preset" data-ms="1000">1.0s</button>
                    <button type="button" class="px-1.5 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-purple-500/50 text-[10px] font-mono text-purple-300 cursor-pointer wb-sla-preset" data-ms="1500">1.5s</button>
                    <button type="button" class="px-1.5 py-1 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] hover:border-purple-500/50 text-[10px] font-mono text-purple-300 cursor-pointer wb-sla-preset" data-ms="2500">2.5s</button>
                  </div>
                </div>
              </div>

              <!-- Ziel-Auswirkung / k6 Threshold -->
              <div class="pt-1 text-[10px] text-[var(--text-muted)] flex items-center justify-between border-t border-purple-500/20">
                <span class="font-mono text-purple-300/90 truncate">
                  ${c.sla_class ? `k6 Tag: { sla_class: '${escapeHtml(c.sla_class)}' }` : (c.sla_ms ? `Ziel: max. ${c.sla_ms}ms` : 'Kein Schwellenwert')}
                </span>
                <button type="button" 
                        id="wb-btn-sync-sla-check" 
                        class="text-teal-400 hover:text-teal-300 hover:underline font-semibold cursor-pointer shrink-0" 
                        title="Überträgt diesen Schwellenwert als Latenz-Check in Spalte 3">
                  + Als Check übernehmen
                </button>
              </div>
            </div>
          </div>
        </section>


        <!-- ================= SPALTE 3: 3. RESPONSE & AUSGANG ================= -->
        <section class="flow-workbench-col flow-workbench-col--response">
          <div class="flow-workbench-col-header">
            <div class="flex items-center space-x-1.5">
              <span class="w-2 h-2 rounded-full ${isOk ? 'bg-purple-400' : 'bg-rose-400'}"></span>
              <span class="font-bold text-xs uppercase tracking-wider text-[var(--text-main)]">3. Response & Ausgang</span>
            </div>
            
            <!-- Run-Umschalter (Run 1 Original vs. Run 2 Replay vs. Live 1-VU) -->
            <div class="inline-flex rounded-md p-0.5 bg-[var(--vscode-sidebar)] border border-[var(--border-color)]">
              <button type="button" 
                      class="px-2 py-0.5 text-[10px] rounded font-medium transition cursor-pointer ${viewMode === 'recorded' ? 'bg-teal-500/20 text-teal-300 font-semibold shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'} ${!recorded ? 'opacity-40 pointer-events-none' : ''}" 
                      data-action="wb-switch-response-view" 
                      data-view="recorded"
                      title="Original-Aufzeichnung (Run 1)">
                Run 1 (Aufzeichnung)
              </button>
              <button type="button" 
                      class="px-2 py-0.5 text-[10px] rounded font-medium transition cursor-pointer ${viewMode === 'secondary' ? 'bg-purple-500/20 text-purple-300 font-semibold shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'} ${!secondary ? 'opacity-40 pointer-events-none' : ''}" 
                      data-action="wb-switch-response-view" 
                      data-view="secondary"
                      title="Sekundärer Replay-Lauf über Events (Run 2)">
                Run 2 (Replay)
              </button>
              <button type="button" 
                      class="px-2 py-0.5 text-[10px] rounded font-medium transition cursor-pointer ${viewMode === 'live' ? 'bg-sky-500/20 text-sky-300 font-semibold shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'} ${!live ? 'opacity-40 pointer-events-none' : ''}" 
                      data-action="wb-switch-response-view" 
                      data-view="live"
                      title="1-VU Protokoll-Testlauf">
                Live (1-VU)
              </button>
            </div>
          </div>

          <div class="flow-workbench-col-content space-y-3">
            <!-- KI-Analyse Banner (falls vorhanden) -->
            ${node._aiAnalysis ? `
              <div class="p-3 rounded-lg border border-purple-500/40 bg-purple-950/30 space-y-1.5 shadow-sm">
                <div class="flex items-center justify-between text-xs font-semibold text-purple-300">
                  <span class="flex items-center gap-1.5">
                    <i data-lucide="sparkles" class="w-3.5 h-3.5 text-purple-400"></i>
                    <span>KI-Analyse (${escapeHtml(node._aiAnalysis.source || 'Ollama')})</span>
                  </span>
                  <span class="text-[10px] text-purple-400 font-mono">${escapeHtml(node._aiAnalysis.model || '')}</span>
                </div>
                <div class="text-[11px] text-purple-100 leading-relaxed whitespace-pre-wrap select-text">
                  ${escapeHtml(node._aiAnalysis.explanation || node._aiAnalysis.analysis || '')}
                </div>
              </div>
            ` : ''}

            ${currentResponse ? `
              <!-- Status & Performance Pill-Bar -->
              <div class="flex flex-wrap items-center gap-2 p-2 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] text-xs">
                <span class="inline-flex items-center px-2 py-0.5 rounded font-mono font-bold ${isOk ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'}">
                  ${escapeHtml(String(statusCode))} ${escapeHtml(statusText)}
                </span>
                <span class="font-mono text-[var(--text-main)] bg-[var(--vscode-editor-background)] px-2 py-0.5 rounded border border-[var(--border-color)]">
                  ⏱️ ${durationMs} ms
                </span>
                ${mimeType ? `
                  <span class="font-mono text-[10px] text-[var(--text-muted)] truncate max-w-[140px]" title="${escapeHtml(mimeType)}">
                    ${escapeHtml(mimeType)}
                  </span>
                ` : ''}
                <button type="button" 
                        class="ml-auto px-2 py-0.5 text-[10px] rounded bg-[var(--vscode-editor-background)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)] text-[var(--text-main)] cursor-pointer" 
                        id="wb-btn-copy-response" 
                        title="Body kopieren">
                  Kopieren
                </button>
              </div>

              <!-- Formatierter Body mit Select-to-Extract -->
              <div class="space-y-1 relative" id="wb-response-body-wrap">
                <div class="flex items-center justify-between text-[10px] text-[var(--text-muted)] uppercase font-semibold">
                  <span class="flex items-center gap-1.5">
                    <span>Response Body ${isJson ? '<span class="text-teal-400 font-mono normal-case">(JSON)</span>' : ''}</span>
                    <span class="text-[9px] text-teal-400/80 lowercase italic font-normal">• Text markieren zum Extrahieren</span>
                  </span>
                  <span class="font-mono">${formattedBody.length.toLocaleString('de-DE')} Zeichen</span>
                </div>
                <div class="flow-workbench-response-body-pre select-text" id="wb-response-pre-wrap">
                  <pre class="m-0 whitespace-pre-wrap break-all font-mono text-[11px]" id="wb-response-pre">${escapeHtml(formattedBody || '(Leerer Response Body)')}</pre>
                </div>

                <!-- Schwebendes Select-to-Extract / Select-to-Check Mini-Menü -->
                <div id="wb-selection-popover" class="flow-selection-popover hidden">
                  <div class="flex items-center space-x-1.5 p-1 rounded-lg bg-[var(--vscode-sidebar)] border border-teal-500/50 shadow-xl">
                    <button type="button" class="px-2 py-1 text-[11px] rounded bg-teal-500/20 text-teal-300 hover:bg-teal-500/30 font-medium cursor-pointer flex items-center gap-1" id="wb-btn-extract-selection">
                      <i data-lucide="search" class="w-3 h-3"></i>
                      <span>+ Als Extraktor</span>
                    </button>
                    <button type="button" class="px-2 py-1 text-[11px] rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-medium cursor-pointer flex items-center gap-1" id="wb-btn-check-selection">
                      <i data-lucide="shield-check" class="w-3 h-3"></i>
                      <span>+ Als Check</span>
                    </button>
                  </div>
                </div>
              </div>

              <!-- Sektion Extraktoren & Validatoren direkt an der Response -->
              <div class="space-y-3 pt-2 border-t border-[var(--border-color)]">
                
                <!-- Extraktoren -->
                <div class="space-y-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold uppercase tracking-wider text-teal-400 flex items-center space-x-1">
                      <span>🔍 Extraktoren (${extractList.length})</span>
                    </span>
                    <button type="button" class="px-2 py-0.5 text-[10px] font-bold rounded bg-teal-500/20 text-teal-300 border border-teal-500/30 hover:bg-teal-500/30 cursor-pointer" id="wb-btn-add-extractor">
                      + Extraktor hinzufügen
                    </button>
                  </div>

                  <div class="space-y-2" id="wb-extractors-container">
                    ${extractList.map((ext, idx) => `
                      <div class="p-2 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] space-y-1.5 extractor-card" data-idx="${idx}">
                        <div class="flex items-center justify-between">
                          <div class="flex items-center space-x-1.5 min-w-0">
                            <span class="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase bg-teal-500/20 text-teal-300 border border-teal-500/30">
                              ${escapeHtml(ext.type || 'boundary')}
                            </span>
                            <span class="text-xs font-mono font-bold text-teal-300 truncate">
                              {{ ${escapeHtml(ext.var || ext.name || 'var')} }}
                            </span>
                          </div>
                          <button type="button" class="text-red-400 hover:text-red-300 text-xs px-1 btn-del-extractor cursor-pointer" title="Extraktor entfernen">×</button>
                        </div>

                        <div class="grid grid-cols-2 gap-1.5 text-xs">
                          <div>
                            <label class="block text-[9px] text-[var(--text-muted)] uppercase mb-0.5">Variable Name</label>
                            <input type="text" class="flow-workbench-input font-mono text-[11px] ext-name" value="${escapeHtml(ext.var || ext.name || '')}" placeholder="session_token" />
                          </div>
                          <div>
                            <label class="block text-[9px] text-[var(--text-muted)] uppercase mb-0.5">${ext.type === 'jsonpath' ? 'JSONPath' : (ext.type === 'regex' ? 'Regex' : 'Begrenzung')}</label>
                            <input type="text" class="flow-workbench-input font-mono text-[11px] ext-expr" value="${escapeHtml(ext.path || ext.left || ext.pattern || '')}" placeholder="${ext.type === 'jsonpath' ? '$.token' : 'Left Boundary'}" />
                          </div>
                        </div>
                      </div>
                    `).join('')}

                    ${extractList.length === 0 ? `
                      <div class="p-2.5 text-center rounded border border-dashed border-[var(--border-color)] text-[11px] text-[var(--text-muted)]">
                        Noch keine Extraktoren. Markiere Text oben im Response-Body oder klicke auf "+ Extraktor hinzufügen".
                      </div>
                    ` : ''}
                  </div>
                </div>

                <!-- Validatoren & Checks -->
                <div class="space-y-2 pt-2 border-t border-[var(--border-color)]">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center space-x-1">
                      <span>🛡️ Validatoren & Checks (${checkList.length})</span>
                    </span>
                    <div class="flex items-center space-x-1">
                      <button type="button" class="px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 cursor-pointer" id="wb-btn-add-check-status" title="+ Status-Code Check">
                        + Status
                      </button>
                      <button type="button" class="px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 cursor-pointer" id="wb-btn-add-check-duration" title="+ Latenz Check">
                        + Dauer
                      </button>
                    </div>
                  </div>

                  <div class="space-y-2" id="wb-checks-container">
                    ${checkList.map((chk, idx) => `
                      <div class="p-2 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)] space-y-1.5 check-card" data-idx="${idx}">
                        <div class="flex items-center justify-between">
                          <div class="flex items-center space-x-1.5">
                            <i data-lucide="${chk.type === 'status' ? 'shield-check' : 'timer'}" class="w-3.5 h-3.5 text-emerald-400"></i>
                            <span class="text-xs font-bold text-[var(--text-main)]">
                              ${chk.type === 'status' ? 'HTTP Status-Check' : (chk.type === 'duration' ? 'Antwortzeit-Check' : 'Inhalts-Check')}
                            </span>
                          </div>
                          <button type="button" class="text-red-400 hover:text-red-300 text-xs px-1 btn-del-check cursor-pointer" title="Check entfernen">×</button>
                        </div>

                        <div class="flex items-center space-x-2 text-xs">
                          <span class="text-[11px] text-[var(--text-muted)] shrink-0">${chk.type === 'status' ? 'Erwarteter Status:' : 'Maximal (ms):'}</span>
                          <input type="text" class="flow-workbench-input font-mono text-[11px] w-24 chk-val" value="${escapeHtml(String(chk.value ?? (chk.type === 'status' ? 200 : 1000)))}" />
                          <select class="flow-workbench-select text-[10px] flex-1 chk-onfail">
                            <option value="continue" ${chk.on_fail === 'continue' ? 'selected' : ''}>Warnen & weiter</option>
                            <option value="stop_iteration" ${chk.on_fail === 'stop_iteration' ? 'selected' : ''}>Iteration abbrechen</option>
                          </select>
                        </div>
                      </div>
                    `).join('')}

                    ${checkList.length === 0 ? `
                      <div class="p-2 text-center rounded border border-dashed border-[var(--border-color)] text-[11px] text-[var(--text-muted)]">
                        Keine Checks definiert.
                      </div>
                    ` : ''}
                  </div>
                </div>

                <!-- Erzeugte Output-Variablen für Folgeschritte -->
                <div class="p-2.5 rounded bg-teal-950/20 border border-teal-500/30 space-y-1.5">
                  <div class="text-[10px] font-bold text-teal-400 uppercase tracking-wider flex items-center justify-between">
                    <span>✨ Erzeugte Outputs (Export für Folge-Knoten)</span>
                    <span class="font-mono text-[9px]">${extractList.length} Variable(n)</span>
                  </div>
                  ${extractList.length > 0 ? `
                    <div class="flex flex-wrap gap-1.5 pt-1">
                      ${extractList.map(ext => `
                        <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono bg-teal-500/20 text-teal-300 border border-teal-500/40">
                          ➔ vars.${escapeHtml(ext.var || ext.name || 'var')}
                        </span>
                      `).join('')}
                    </div>
                  ` : `
                    <div class="text-[10px] text-[var(--text-muted)] italic">
                      Dieser Schritt exportiert noch keine Variablen.
                    </div>
                  `}
                </div>
              </div>

              <!-- Response Headers Akkordeon -->
              <details class="flow-workbench-details">
                <summary class="flow-workbench-summary">
                  <span>Response Headers (${Object.keys(currentResponse.headers || {}).length})</span>
                  <span class="text-[10px] text-[var(--text-muted)] font-mono">Server-Header</span>
                </summary>
                <div class="p-2 text-xs font-mono max-h-48 overflow-y-auto space-y-1">
                  ${Object.entries(currentResponse.headers || {}).map(([hk, hv]) => `
                    <div class="flex py-0.5 border-b border-[var(--border-color)]/30">
                      <span class="font-bold text-[var(--text-main)] w-36 shrink-0 truncate ${hk.toLowerCase() === 'set-cookie' ? 'text-amber-400 font-bold' : ''}">${escapeHtml(hk)}:</span>
                      <span class="break-all ml-2 text-[var(--text-muted)] select-text">${escapeHtml(String(hv))}</span>
                    </div>
                  `).join('')}
                </div>
              </details>
            ` : `
              <div class="p-8 text-center rounded border border-dashed border-[var(--border-color)] text-xs text-[var(--text-muted)] space-y-2">
                <i data-lucide="inbox" class="w-8 h-8 opacity-40"></i>
                <div class="font-bold text-[var(--text-main)]">Keine Antwort-Daten vorhanden</div>
                <p class="text-[11px] max-w-xs mx-auto leading-relaxed">
                  Führe oben rechts <strong>"Schritt testen"</strong> aus, um eine Live-Antwort abzurufen, oder importiere eine HAR-Datei.
                </p>
              </div>
            `}
          </div>
        </section>

      </div>
    </div>
  `;
}

/**
 * Rendert einen fokussierten Editor für Nicht-HTTP-Nodes (Pause, Transaktion, Bedingung, Testdaten)
 */
function renderNonHttpWorkbenchTemplate({ node, flow, activePhaseTab = 'action', availableSlas = [], availableGoals = [] }) {
  const plugin = pluginRegistry.get(node.type);
  const typeTitle = plugin?.title || node.type;
  const icon = plugin?.icon || 'box';

  return `
    <div class="flow-workbench-overlay" id="flow-node-workbench" data-node-id="${escapeHtml(node.id)}">
      <header class="flow-workbench-header">
        <div class="flex items-center space-x-3 min-w-0">
          <button class="flow-workbench-btn-back cursor-pointer" data-action="close-workbench" title="Zurück zum Canvas (Esc)">
            <i data-lucide="arrow-left" class="w-4 h-4"></i>
            <span>Canvas</span>
          </button>

          <div class="h-4 w-px bg-[var(--border-color)]"></div>

          <!-- Type & Title -->
          <div class="flex items-center space-x-2 min-w-0">
            <span class="px-2 py-0.5 rounded text-[11px] font-mono font-bold border bg-teal-500/20 text-teal-300 border-teal-500/40 flex items-center gap-1.5">
              <i data-lucide="${escapeHtml(icon)}" class="w-3.5 h-3.5"></i>
              <span>${escapeHtml(typeTitle)}</span>
            </span>
            <input type="text" 
                   class="flow-workbench-title-input" 
                   data-field="node-name" 
                   value="${escapeHtml(node.name || '')}" 
                   placeholder="Schritt-Name eingeben..." 
                   title="Klicken zum Umbenennen des Schritts" />
          </div>

          <span class="text-[10px] text-[var(--text-muted)] font-mono uppercase px-2 py-0.5 rounded bg-[var(--vscode-sidebar)] border border-[var(--border-color)]">
            Phase: ${escapeHtml(activePhaseTab.toUpperCase())}
          </span>
        </div>

        <div class="flex items-center space-x-2 shrink-0">
          <button class="flow-workbench-btn-close cursor-pointer" data-action="close-workbench" title="Workbench schließen (Esc)">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>
      </header>

      <div class="flow-workbench-body flex justify-center p-6 overflow-auto">
        <div class="w-full max-w-2xl bg-[var(--vscode-editor-background)] border border-[var(--border-color)] rounded-xl p-5 shadow-lg space-y-5">
          <div class="border-b border-[var(--border-color)] pb-3">
            <h3 class="text-sm font-bold text-[var(--text-main)] flex items-center gap-2">
              <i data-lucide="${escapeHtml(icon)}" class="w-4 h-4 text-teal-400"></i>
              <span>Einstellungen für ${escapeHtml(typeTitle)}</span>
            </h3>
            <p class="text-xs text-[var(--text-muted)] mt-0.5">${escapeHtml(plugin?.description || 'Parameter für diesen Schritt anpassen')}</p>
          </div>

          <div class="space-y-4">
            ${renderNodeInspectorForm({ node, testdataList: flow?.testdata || [], activePhaseTab, availableSlas })}
          </div>

          <!-- Direkter Link zur SLA & Testziele Verwaltung -->
          <div class="p-3 rounded-lg border border-purple-500/30 bg-purple-950/10 flex items-center justify-between">
            <div class="flex items-center space-x-2">
              <i data-lucide="shield" class="w-4 h-4 text-purple-400"></i>
              <span class="text-xs font-semibold text-purple-200">SLA-Klassen &amp; Performance-Ziele (Goals) im Backlog verwalten</span>
            </div>
            <button type="button" 
                    class="px-2.5 py-1 rounded bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-500/40 text-xs font-medium flex items-center space-x-1 cursor-pointer transition shadow-xs"
                    data-action="wb-open-backlog-slas">
              <span>Backlog öffnen</span>
              <i data-lucide="external-link" class="w-3 h-3"></i>
            </button>
          </div>

          <!-- Notiz / Dokumentation für diesen Schritt -->
          <div class="pt-4 border-t border-[var(--border-color)] space-y-1.5">
            <label class="block text-xs font-semibold text-amber-400 flex items-center gap-1.5">
              <i data-lucide="sticky-note" class="w-3.5 h-3.5"></i>
              <span>Notiz / Dokumentation zu diesem Schritt</span>
            </label>
            <textarea id="wb-node-note" 
                      class="w-full p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--vscode-sidebar)] text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-amber-500/60" 
                      rows="3" 
                      placeholder="Hier Notizen, fachliche Beschreibung oder Hinweise für Kollegen eintragen...">${escapeHtml(node.note || '')}</textarea>
          </div>
        </div>
      </div>
    </div>
  `;
}
