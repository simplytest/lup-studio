/**
 * har_http_generator.template.js
 * Reines HTML-Template für den HTTP Test Generator im einheitlichen luprunner Design System.
 * Entspricht strikt: .github/instructions/frontend-css.instructions.md und main.css.
 * Komponenten: .btn, .tab, .badge, .field, .panel
 * Zustände:    .is-active, .is-disabled, .is-success, .is-warning, .is-error
 */

export function renderHttpGeneratorTemplate({
  generatorName = 'Generator',
  activeTab = 'requests', // 'requests' | 'script' | 'allowed_hosts'
  entries = [],
  allEntries = [],
  selectedEntry = null,
  activeHostsCount = 0,
  totalHostsCount = 0,
  allHosts = [],
  allowedHosts = new Set(),
  testRules = [],
  generatedScript = '',
  reqTab = 'headers',
  resTab = 'headers',
  resContentMode = 'content',
  isRuleModalOpen = false,
  editingRule = null
}) {
  const safeName = escapeHtml(generatorName);

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      
      <!-- 1. TOP HEADER: GENERATOR TITEL & AKTIONEN -->
      <div class="h-12 px-5 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3 min-w-0">
          <button id="btn-generator-back-to-inspector" class="btn btn-icon btn-sm text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Zurück zum Recording-Inspector">
            <i data-lucide="arrow-left" class="w-4 h-4"></i>
          </button>
          <span class="text-xs font-semibold text-[var(--text-muted)]">Generator</span>
          <div class="h-3.5 w-px bg-[var(--border-color)]"></div>
          <div class="flex items-center space-x-2 min-w-0">
            <span class="text-sm font-bold text-[var(--text-main)] truncate">${safeName}</span>
            <button class="btn btn-icon btn-sm text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Name bearbeiten">
              <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <div class="flex items-center space-x-2 shrink-0">
          <!-- SPEICHERN MIT REZEPT (AGENTS.MD REGEL 2) -->
          <button id="btn-save-http-script" class="btn btn-secondary btn-sm flex items-center gap-1.5" title="Skript & Kochrezept dauerhaft sichern">
            <i data-lucide="save" class="w-3.5 h-3.5 text-indigo-400"></i>
            <span>Skript sichern</span>
          </button>

          <!-- VALIDATE (1-VU PROBELAUF) -->
          <button id="btn-validate-script" class="btn btn-secondary btn-sm flex items-center gap-1.5 text-emerald-500" title="1-VU Syntax- & Korrelations-Check">
            <i data-lucide="check-circle" class="w-3.5 h-3.5"></i>
            <span>Validate</span>
          </button>

          <!-- RUN BUTTON -->
          <button id="btn-run-http-test" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow" title="Test ausführen">
            <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
            <span>Run Test</span>
          </button>
        </div>
      </div>

      <!-- 2. SUB-NAVIGATION TABS -->
      <div class="h-10 px-5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2 h-full py-1">
          <button class="tab ${activeTab === 'requests' ? 'is-active' : ''}" data-gen-tab="requests">
            <span>Requests</span>
            <span class="badge ${activeTab === 'requests' ? 'badge-indigo' : 'badge-slate'} ml-1.5">${entries.length}</span>
          </button>

          <button class="tab ${activeTab === 'script' ? 'is-active' : ''}" data-gen-tab="script">
            <i data-lucide="code" class="w-3.5 h-3.5 text-indigo-400"></i>
            <span>Script</span>
            <span class="badge badge-indigo ml-1 text-[9px] uppercase font-mono">Read-Only</span>
          </button>

          <button class="tab ${activeTab === 'allowed_hosts' ? 'is-active' : ''}" data-gen-tab="allowed_hosts">
            <i data-lucide="globe" class="w-3.5 h-3.5 text-emerald-500"></i>
            <span>Allowed hosts</span>
            <span class="badge ${activeTab === 'allowed_hosts' ? 'badge-indigo' : 'badge-slate'} ml-1.5">[${activeHostsCount}/${totalHostsCount}]</span>
          </button>
        </div>
      </div>

      <!-- 3. BODY CONTENT -->
      <div class="flex-1 overflow-hidden flex flex-col">
        ${activeTab === 'requests' ? renderGeneratorRequestsSplitView({
          entries,
          selectedEntry,
          testRules,
          reqTab,
          resTab,
          resContentMode
        }) : activeTab === 'script' ? renderGeneratorScriptView({
          generatedScript
        }) : renderAllowedHostsView({
          allHosts,
          allowedHosts
        })}
      </div>

      <!-- 4. MODAL FOR TEST RULES -->
      ${isRuleModalOpen ? renderRuleModal({ editingRule }) : ''}

    </div>
  `;
}

function renderGeneratorRequestsSplitView({
  entries,
  selectedEntry,
  testRules,
  reqTab,
  resTab,
  resContentMode
}) {
  return `
    <div class="flex-1 flex w-full overflow-hidden" style="min-height: 0;">
      <!-- LINKE SPALTE: REQUESTS TABELLE + TEST RULES PANEL (50%) -->
      <div class="w-1/2 min-w-0 border-r border-[var(--border-color)] flex flex-col overflow-hidden bg-[var(--bg-app)]">
        
        <!-- OBERER TEIL: REQUESTS TABELLE -->
        <div class="flex-1 flex flex-col overflow-hidden border-b border-[var(--border-color)]">
          <div class="h-8 px-4 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center gap-2 text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase select-none shrink-0">
            <div class="w-14 shrink-0">METHOD</div>
            <div class="w-14 shrink-0">STATUS</div>
            <div class="w-16 shrink-0">TYPE</div>
            <div class="w-36 min-w-0 flex-1 truncate">HOST</div>
            <div class="w-36 min-w-0 flex-1 truncate">PATH</div>
          </div>

          <div class="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
            ${entries.map(e => {
              const isSelected = selectedEntry && selectedEntry.id === e.id;
              const methodBadge = e.method === 'GET' ? 'badge-emerald' : 'badge-amber';
              const statusBadge = (e.status >= 200 && e.status < 300) ? 'badge-emerald' : 'badge-slate';
              return `
                <div class="gen-req-row px-4 py-2 flex items-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer transition select-text border-b border-[var(--border-subtle)] ${isSelected ? 'bg-[var(--bg-hover)] border-l-2 border-[var(--color-primary)] font-semibold' : ''}" data-entry-id="${e.id}">
                  <div class="w-14 shrink-0"><span class="badge ${methodBadge} w-12 justify-center">${e.method}</span></div>
                  <div class="w-14 shrink-0"><span class="badge ${statusBadge}">${e.status || '-'}</span></div>
                  <div class="w-16 shrink-0 text-[var(--text-muted)] text-[10px] truncate">${e.category || 'fetch'}</div>
                  <div class="w-36 min-w-0 flex-1 text-[var(--text-main)] font-medium truncate" title="${escapeHtml(e.domain || '')}">${escapeHtml(e.domain || '')}</div>
                  <div class="w-36 min-w-0 flex-1 text-[var(--text-muted)] truncate" title="${escapeHtml(e.path || '/')}">${escapeHtml(e.path || '/')}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- UNTERER TEIL: TEST RULES PANEL -->
        <div class="h-64 flex flex-col overflow-hidden bg-[var(--bg-surface)]">
          <div class="px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
            <div class="flex items-center space-x-2">
              <span class="text-xs font-bold text-[var(--text-main)]">Test rules (${testRules.length})</span>
            </div>

            <div class="flex items-center space-x-2">
              <button id="btn-add-test-rule" class="btn btn-secondary btn-sm flex items-center gap-1">
                <i data-lucide="plus" class="w-3 h-3"></i>
                <span>Add rule</span>
              </button>

              <button id="btn-autocorrelate-rules" class="btn btn-secondary btn-sm flex items-center gap-1 font-semibold text-indigo-400">
                <i data-lucide="wand-2" class="w-3 h-3"></i>
                <span>Autocorrelate</span>
              </button>
            </div>
          </div>

          <!-- REGELN LISTE -->
          <div class="flex-1 overflow-y-auto p-3 space-y-2 bg-[var(--bg-app)]">
            ${testRules.length === 0 ? `
              <div class="h-full flex flex-col items-center justify-center text-center p-4">
                <div class="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center mb-2">
                  <i data-lucide="sparkles" class="w-6 h-6"></i>
                </div>
                <div class="text-xs font-semibold text-[var(--text-main)]">Configure your test logic by adding a new rule</div>
                <div class="text-[11px] text-[var(--text-muted)] mt-1 max-w-xs">Automatische Tokens, Status-Validierungen oder SLA-Kriterien festlegen.</div>
                <div class="flex items-center gap-2 mt-3">
                  <button id="btn-autocorrelate-rules-empty" class="btn btn-primary btn-sm">Autocorrelate</button>
                  <button id="btn-add-test-rule-empty" class="btn btn-secondary btn-sm">Add rule manually</button>
                </div>
              </div>
            ` : testRules.map((rule, idx) => `
              <div class="panel p-2.5 flex items-center justify-between text-xs hover:border-[var(--color-primary)] transition group">
                <div class="flex items-center space-x-2.5 min-w-0">
                  <span class="text-[var(--text-muted)] cursor-grab">⋮⋮</span>
                  <span class="badge ${getRuleBadgeClass(rule.type)} text-[10px] font-bold uppercase">${escapeHtml(rule.type)}</span>
                  <span class="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] text-[10px] font-mono">${escapeHtml(rule.scope || 'All requests')}</span>
                  <span class="text-[var(--text-main)] font-medium truncate">${escapeHtml(rule.description || rule.name)}</span>
                </div>

                <div class="flex items-center space-x-2 shrink-0">
                  <!-- TOGGLE AKTIV -->
                  <input type="checkbox" class="rule-active-chk rounded text-[var(--color-primary)] focus:ring-0 cursor-pointer" data-rule-index="${idx}" ${rule.active !== false ? 'checked' : ''}>
                  <!-- DELETE -->
                  <button class="btn btn-icon btn-sm btn-delete-rule text-[var(--text-muted)] hover:text-rose-500" data-rule-index="${idx}" title="Regel löschen">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- RECHTE SPALTE: SPLIT INSPEKTOR (REQUEST & RESPONSE, 50%) -->
      <div class="w-1/2 min-w-0 flex flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-main)]">
        ${selectedEntry ? renderSplitInspectorDetailGen({
          entry: selectedEntry,
          reqTab,
          resTab,
          resContentMode
        }) : `
          <div class="h-full flex items-center justify-center p-8 text-center text-[var(--text-muted)] text-xs">
            Wähle einen Request links aus.
          </div>
        `}
      </div>
    </div>
  `;
}

function renderGeneratorScriptView({ generatedScript }) {
  return `
    <div class="flex-1 flex flex-col overflow-hidden bg-[var(--bg-app)] font-mono text-xs select-text">
      <!-- READ-ONLY BANNER -->
      <div class="px-5 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2.5 text-xs text-[var(--text-muted)]">
          <i data-lucide="lock" class="w-3.5 h-3.5 text-indigo-400"></i>
          <span><strong>On-the-Fly generierter k6-Code (Read-Only).</strong> Domains wurden automatisch durch Variablen ersetzt. Klicke oben auf <strong>„Skript sichern“</strong>, um den Code mit Kochrezept zu persistieren.</span>
        </div>

        <button id="btn-copy-gen-code" class="btn btn-secondary btn-sm flex items-center gap-1.5" title="Code kopieren">
          <i data-lucide="copy" class="w-3 h-3"></i>
          <span>Kopieren</span>
        </button>
      </div>

      <!-- CODE DISPLAY -->
      <div class="flex-1 overflow-y-auto p-5">
        <pre class="text-[var(--text-main)] leading-relaxed whitespace-pre-wrap">${escapeHtml(generatedScript)}</pre>
      </div>
    </div>
  `;
}

function renderAllowedHostsView({ allHosts, allowedHosts }) {
  return `
    <div class="flex-1 overflow-y-auto p-6 font-sans bg-[var(--bg-app)]">
      <div class="max-w-3xl mx-auto space-y-4">
        <div class="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
          <div>
            <div class="text-sm font-bold text-[var(--text-main)]">Allowed Hosts (Domain Whitelist)</div>
            <div class="text-xs text-[var(--text-muted)] mt-0.5">Requests an nicht aktivierte Hosts werden bei der k6-Generierung automatisch herausgefiltert.</div>
          </div>

          <div class="flex items-center space-x-2 text-xs">
            <button id="btn-allow-all-hosts" class="btn btn-secondary btn-sm">Alle erlauben</button>
            <button id="btn-disallow-all-hosts" class="btn btn-secondary btn-sm">Alle abwählen</button>
          </div>
        </div>

        <div class="divide-y divide-[var(--border-subtle)] border border-[var(--border-color)] rounded-lg overflow-hidden bg-[var(--bg-surface)]">
          ${allHosts.map(h => {
            const isAllowed = allowedHosts.has(h.domain);
            return `
              <div class="p-3.5 flex items-center justify-between hover:bg-[var(--bg-hover)] transition cursor-pointer host-row" data-domain="${escapeHtml(h.domain)}">
                <div class="flex items-center space-x-3">
                  <input type="checkbox" class="host-chk rounded text-[var(--color-primary)] focus:ring-0 cursor-pointer" data-domain="${escapeHtml(h.domain)}" ${isAllowed ? 'checked' : ''}>
                  <div>
                    <div class="font-mono text-xs font-semibold ${isAllowed ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)] line-through'}">${escapeHtml(h.domain)}</div>
                    <div class="text-[11px] text-[var(--text-muted)] mt-0.5">Aufrufe: <strong>${h.count}</strong> • Datenvolumen: <strong>${Math.round((h.bytes || 0) / 1024)} KB</strong></div>
                  </div>
                </div>

                <div>
                  ${h.isTracker ? `<span class="badge badge-rose text-[10px] font-bold">Tracker / CDN</span>` : `<span class="badge badge-emerald text-[10px]">App-Domain</span>`}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderSplitInspectorDetailGen({ entry, reqTab, resTab, resContentMode }) {
  const headers = entry.request_headers || [];
  const resHeaders = entry.response_headers || [];

  return `
    <div class="h-full flex flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-main)]">
      <!-- OBERER TEIL: REQUEST -->
      <div class="flex-1 flex flex-col border-b border-[var(--border-color)] overflow-hidden">
        <div class="px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-3">
            <span class="text-xs font-bold text-[var(--text-main)]">Request</span>
            <div class="flex items-center space-x-1">
              <button class="tab ${reqTab === 'headers' ? 'is-active' : ''}" data-gen-ins-tab="req-headers">Headers</button>
              <button class="tab ${reqTab === 'payload' ? 'is-active' : ''}" data-gen-ins-tab="req-payload">Payload</button>
              <button class="tab ${reqTab === 'cookies' ? 'is-active' : ''}" data-gen-ins-tab="req-cookies">Cookies</button>
              <button class="tab ${reqTab === 'params' ? 'is-active' : ''}" data-gen-ins-tab="req-params">Query parameters</button>
            </div>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-4 font-mono text-[11px] select-text bg-[var(--bg-app)]">
          <div class="panel p-3 space-y-1.5 mb-3 text-xs">
            <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">General</div>
            <div class="flex items-baseline gap-2"><span class="text-[var(--text-muted)] w-28 shrink-0">Request URL:</span> <span class="text-[var(--text-main)] select-all break-all">${escapeHtml(entry.url)}</span></div>
            <div class="flex items-baseline gap-2"><span class="text-[var(--text-muted)] w-28 shrink-0">Request method:</span> <span class="text-[var(--text-main)] font-bold">${escapeHtml(entry.method)}</span></div>
          </div>
          <div class="space-y-1">
            <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Headers (${headers.length})</div>
            ${headers.map(h => `
              <div class="flex items-start gap-2 py-0.5 border-b border-[var(--border-subtle)]">
                <span class="text-[var(--text-muted)] font-medium shrink-0 min-w-[140px]">${escapeHtml(h.name)}:</span>
                <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(h.value)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <!-- UNTERER TEIL: RESPONSE -->
      <div class="flex-1 flex flex-col overflow-hidden">
        <div class="px-4 py-2 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
          <div class="flex items-center space-x-3">
            <span class="text-xs font-bold text-[var(--text-main)]">Response</span>
            <div class="flex items-center space-x-1">
              <button class="tab ${resTab === 'headers' ? 'is-active' : ''}" data-gen-ins-tab="res-headers">Headers</button>
              <button class="tab ${resTab === 'content' ? 'is-active' : ''}" data-gen-ins-tab="res-content">Content</button>
              <button class="tab ${resTab === 'cookies' ? 'is-active' : ''}" data-gen-ins-tab="res-cookies">Cookies</button>
            </div>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-4 font-mono text-[11px] select-text bg-[var(--bg-app)]">
          <div class="panel p-3 space-y-1.5 mb-3 text-xs">
            <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">General</div>
            <div class="flex items-baseline gap-2"><span class="text-[var(--text-muted)] w-28 shrink-0">Status code:</span> <span class="text-[var(--text-main)] font-bold">${entry.status || 0}</span></div>
          </div>
          <div class="space-y-1">
            <div class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Headers (${resHeaders.length})</div>
            ${resHeaders.map(h => `
              <div class="flex items-start gap-2 py-0.5 border-b border-[var(--border-subtle)]">
                <span class="text-[var(--text-muted)] font-medium shrink-0 min-w-[140px]">${escapeHtml(h.name)}:</span>
                <span class="text-[var(--text-main)] break-all select-all font-mono">${escapeHtml(h.value)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderRuleModal({ editingRule }) {
  return `
    <div id="rule-modal-overlay" class="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div class="panel shadow-2xl max-w-lg w-full overflow-hidden text-[var(--text-main)] bg-[var(--bg-elevated)]">
        <div class="panel-header">
          <div class="flex items-center space-x-2">
            <i data-lucide="plus-circle" class="w-4 h-4 text-indigo-400"></i>
            <span class="font-bold text-sm">Neue Test-Regel hinzufügen</span>
          </div>
          <button id="btn-close-rule-modal" class="btn btn-icon btn-sm text-[var(--text-muted)] hover:text-[var(--text-main)]">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <div class="panel-body space-y-4 text-xs">
          <!-- REGEL-TYP AUSWAHL -->
          <div>
            <label class="block font-semibold mb-1 text-[var(--text-muted)]">Regeltyp:</label>
            <select id="modal-rule-type" class="field">
              <option value="VERIFICATION">1. VERIFICATION – Status-Code Check (z. B. status == 200)</option>
              <option value="EXTRACTION">2. EXTRACTION – Token / Wert aus Body/Header in Variable speichern</option>
              <option value="CORRELATION">3. CORRELATION – Automatische Korrelation (Extractor & Replacer)</option>
              <option value="CRITERIA">4. CRITERIA – SLA / Antwortzeit-Schwellenwert (z. B. &lt; 500ms)</option>
            </select>
          </div>

          <div>
            <label class="block font-semibold mb-1 text-[var(--text-muted)]">Gültigkeitsbereich (Scope):</label>
            <input type="text" id="modal-rule-scope" placeholder="All requests oder URL-Pattern (z.B. */api/*)" value="All requests" class="field font-mono">
          </div>

          <div>
            <label class="block font-semibold mb-1 text-[var(--text-muted)]">Beschreibung / Regelname:</label>
            <input type="text" id="modal-rule-desc" placeholder="z. B. Verify status equals 200 oder Extract CSRF Token" value="Verify status equals recorded value" class="field font-mono">
          </div>
        </div>

        <div class="panel-footer">
          <button id="btn-cancel-rule-modal" class="btn btn-secondary btn-sm">Abbrechen</button>
          <button id="btn-confirm-rule-modal" class="btn btn-primary btn-sm">Hinzufügen</button>
        </div>
      </div>
    </div>
  `;
}

function getRuleBadgeClass(type) {
  switch ((type || '').toUpperCase()) {
    case 'VERIFICATION': return 'badge-emerald';
    case 'EXTRACTION': return 'badge-indigo';
    case 'CORRELATION': return 'badge-amber';
    case 'CRITERIA': return 'badge-rose';
    default: return 'badge-slate';
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
