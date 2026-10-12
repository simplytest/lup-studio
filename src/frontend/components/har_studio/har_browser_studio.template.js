/**
 * har_browser_studio.template.js
 * Reines HTML-Template für das Browser Test Studio (Event-Driven / k6-browser) im einheitlichen luprunner Design System.
 * Entspricht strikt: .github/instructions/frontend-css.instructions.md und main.css.
 * Komponenten: .btn, .tab, .badge, .field, .panel
 * Zustände:    .is-active, .is-disabled, .is-success, .is-warning, .is-error
 */

export function renderBrowserStudioTemplate({
  testName = 'Browser test',
  activeTab = 'preview', // 'preview' | 'script'
  actions = [],
  generatedScript = '',
  isAddActionOpen = false,
  activeDevToolsTab = 'console' // 'console' | 'network' | 'elements'
}) {
  const safeName = escapeHtml(testName);

  return `
    <div class="h-full w-full flex flex-col bg-[var(--bg-app)] text-[var(--text-main)] select-none overflow-hidden font-sans">
      
      <!-- 1. TOP HEADER: BROWSER TEST TITEL & AKTIONEN -->
      <div class="h-12 px-5 border-b border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-3 min-w-0">
          <button id="btn-browser-back-to-inspector" class="btn btn-icon btn-sm text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Zurück zum Recording-Inspector">
            <i data-lucide="arrow-left" class="w-4 h-4"></i>
          </button>
          <span class="text-xs font-semibold text-[var(--text-muted)]">Browser test</span>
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
          <button id="btn-save-browser-script" class="btn btn-secondary btn-sm flex items-center gap-1.5" title="Browser-Skript & Kochrezept dauerhaft sichern">
            <i data-lucide="save" class="w-3.5 h-3.5 text-amber-500"></i>
            <span>Skript sichern</span>
          </button>

          <!-- VALIDATE -->
          <button id="btn-validate-browser-script" class="btn btn-secondary btn-sm flex items-center gap-1.5 text-emerald-500" title="k6-Browser 1-VU Probelauf">
            <i data-lucide="check-circle" class="w-3.5 h-3.5"></i>
            <span>Validate</span>
          </button>

          <!-- RUN BUTTON -->
          <button id="btn-run-browser-test" class="btn btn-primary btn-sm flex items-center gap-1.5 shadow" title="Im Browser ausführen">
            <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
            <span>Run in Browser</span>
          </button>
        </div>
      </div>

      <!-- 2. SPLIT LAYOUT: LINKS PREVIEW/SCRIPT (60%), RECHTS ACTIONS (40%) -->
      <div class="flex-1 flex w-full overflow-hidden" style="min-height: 0;">
        
        <!-- LINKS: PREVIEW & SCRIPT TABS + CANVAS + DEVTOOLS (60% BREITE, MIN-W-0) -->
        <div class="w-[60%] min-w-0 border-r border-[var(--border-color)] flex flex-col overflow-hidden bg-[var(--bg-app)]">
          <!-- SUB-TABS: PREVIEW | SCRIPT -->
          <div class="h-10 px-5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center space-x-2 shrink-0 py-1">
            <button class="tab ${activeTab === 'preview' ? 'is-active' : ''}" data-browser-tab="preview">
              <i data-lucide="layout" class="w-3.5 h-3.5"></i>
              <span>Preview</span>
            </button>
            <button class="tab ${activeTab === 'script' ? 'is-active' : ''}" data-browser-tab="script">
              <i data-lucide="code" class="w-3.5 h-3.5 text-amber-500"></i>
              <span>Script</span>
              <span class="badge badge-amber ml-1 text-[9px] uppercase font-mono">k6-browser</span>
            </button>
          </div>

          <!-- TAB INHALT -->
          <div class="flex-1 overflow-hidden flex flex-col">
            ${activeTab === 'preview' ? renderBrowserPreviewCanvas({ activeDevToolsTab }) : renderBrowserScriptView({ generatedScript })}
          </div>
        </div>

        <!-- RECHTS: AKTIONSKARTEN & ACTIONS HEADER (40% BREITE, MIN-W-0) -->
        <div class="w-[40%] min-w-0 flex flex-col overflow-hidden bg-[var(--bg-surface)] text-[var(--text-main)]">
          <!-- ACTIONS HEADER -->
          <div class="h-10 px-4 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between shrink-0">
            <div class="flex items-center space-x-3">
              <span class="text-xs font-bold text-[var(--text-main)]">Actions (${actions.length})</span>
              
              <!-- ADD ACTION BUTTON MIT DROPDOWN -->
              <div class="relative inline-block text-left" id="add-action-dropdown-wrap">
                <button id="btn-toggle-add-action" class="btn btn-secondary btn-sm flex items-center gap-1">
                  <i data-lucide="plus-circle" class="w-3.5 h-3.5 text-indigo-400"></i>
                  <span>Add action</span>
                  <i data-lucide="chevron-down" class="w-3 h-3 text-[var(--text-muted)]"></i>
                </button>

                <!-- ADD ACTION DROPDOWN MENÜ -->
                ${isAddActionOpen ? `
                  <div id="add-action-menu" class="origin-top-left absolute left-0 mt-1 w-52 rounded-md shadow-2xl panel bg-[var(--bg-elevated)] border border-[var(--border-color)] divide-y divide-[var(--border-subtle)] z-50 animate-in fade-in duration-100 font-sans text-xs">
                    <div class="p-1">
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="click">Click element</button>
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="fill">Fill input</button>
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="clear">Clear input</button>
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="select">Select option</button>
                    </div>
                    <div class="p-1">
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="check">Check input</button>
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="uncheck">Uncheck input</button>
                    </div>
                    <div class="p-1">
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="expect_checked">Expect to be checked</button>
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="expect_value">Expect to have value</button>
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="expect_visible">Expect to be visible</button>
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="expect_text">Expect to contain text</button>
                    </div>
                    <div class="p-1">
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="wait_element">Wait for element</button>
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="wait_timeout">Wait for timeout</button>
                    </div>
                    <div class="p-1">
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="navigate">Navigate to URL</button>
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-main)] transition" data-action-type="reload">Reload page</button>
                    </div>
                    <div class="p-1">
                      <button class="menu-action-item w-full text-left px-3 py-1.5 rounded hover:bg-[var(--bg-hover)] text-amber-400 transition" data-action-type="comment">💬 Add note / comment</button>
                    </div>
                  </div>
                ` : ''}
              </div>
            </div>

            <button class="btn btn-icon btn-sm text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center gap-1 text-[11px]" title="Test-Optionen">
              <i data-lucide="settings" class="w-3.5 h-3.5"></i>
              <span>Test options</span>
            </button>
          </div>

          <!-- AKTIONSKARTEN LISTE -->
          <div class="flex-1 overflow-y-auto p-3 space-y-2 select-text bg-[var(--bg-app)]" id="browser-actions-container">
            ${renderActionCards(actions)}
          </div>
        </div>

      </div>

    </div>
  `;
}

function renderBrowserPreviewCanvas({ activeDevToolsTab }) {
  return `
    <div class="flex-1 flex flex-col overflow-hidden bg-[var(--bg-app)]">
      <!-- CANVAS / VORSCHAU-VIEWPORT -->
      <div class="flex-1 flex flex-col items-center justify-center p-8 relative overflow-hidden">
        <div class="text-center space-y-3 opacity-60">
          <div class="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center mx-auto shadow-2xl">
            <i data-lucide="play" class="w-8 h-8 fill-current ml-1"></i>
          </div>
          <div class="text-xs font-semibold text-[var(--text-main)]">Run the test to see a preview...</div>
          <div class="text-[11px] text-[var(--text-muted)] max-w-sm">
            Klicke oben auf <strong>„Run in Browser“</strong>, um die User Journey live im isolierten Chromium-Fenster auszuführen und visuell zu prüfen.
          </div>
        </div>

        <!-- VIDEO / TIMELINE SCRUBBER UNTEN -->
        <div class="absolute bottom-3 left-4 right-4 h-9 panel px-3 flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)]">
          <div class="flex items-center space-x-2">
            <button class="btn btn-icon btn-sm hover:text-[var(--text-main)]"><i data-lucide="play" class="w-3.5 h-3.5"></i></button>
            <div class="w-64 h-1.5 bg-[var(--bg-elevated)] rounded-full overflow-hidden">
              <div class="w-0 h-full bg-[var(--color-primary)]"></div>
            </div>
          </div>
          <div>00:00 / 00:00</div>
        </div>
      </div>

      <!-- DEVTOOLS PANEL (CONSOLE, NETWORK, ELEMENTS) -->
      <div class="h-44 border-t border-[var(--border-color)] bg-[var(--bg-surface)] flex flex-col overflow-hidden shrink-0">
        <div class="h-8 px-4 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between text-xs shrink-0">
          <div class="flex items-center space-x-2 h-full py-0.5">
            <button class="tab ${activeDevToolsTab === 'console' ? 'is-active' : ''}" data-devtools-tab="console">Console (0)</button>
            <button class="tab ${activeDevToolsTab === 'network' ? 'is-active' : ''}" data-devtools-tab="network">Network (0)</button>
            <button class="tab ${activeDevToolsTab === 'elements' ? 'is-active' : ''}" data-devtools-tab="elements">Elements</button>
          </div>

          <div class="flex items-center space-x-2 text-[10px] text-[var(--text-muted)]">
            <span>Filters:</span>
            <span class="badge badge-slate">Debug</span>
            <span class="badge badge-indigo">Info</span>
            <span class="badge badge-amber">Warning</span>
            <span class="badge badge-rose">Error</span>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-3 font-mono text-[11px] text-[var(--text-muted)] bg-[var(--bg-app)]">
          <div class="italic">Console is empty. Ready for browser test execution.</div>
        </div>
      </div>
    </div>
  `;
}

function renderBrowserScriptView({ generatedScript }) {
  return `
    <div class="flex-1 flex flex-col overflow-hidden bg-[var(--bg-app)] font-mono text-xs select-text">
      <div class="px-5 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <div class="flex items-center space-x-2 text-xs text-[var(--text-muted)]">
          <i data-lucide="lock" class="w-3.5 h-3.5 text-amber-500"></i>
          <span><strong>Event-Driven k6-Browser Skript (Read-Only).</strong> Jede Änderung an den Aktionskarten rechts spiegelt sich sofort hier wider.</span>
        </div>

        <button id="btn-copy-browser-code" class="btn btn-secondary btn-sm flex items-center gap-1.5">
          <i data-lucide="copy" class="w-3 h-3"></i>
          <span>Kopieren</span>
        </button>
      </div>

      <div class="flex-1 overflow-y-auto p-5">
        <pre class="text-[var(--text-main)] leading-relaxed whitespace-pre-wrap">${escapeHtml(generatedScript)}</pre>
      </div>
    </div>
  `;
}

function renderActionCards(actions) {
  if (actions.length === 0) {
    return `
      <div class="p-8 text-center text-[var(--text-muted)] text-xs">
        Keine Aktionen vorhanden. Klicke oben auf <strong>„Add action“</strong>, um einen Schritt hinzuzufügen.
      </div>
    `;
  }

  return actions.map((act, idx) => {
    return `
      <div class="panel p-2.5 flex items-center justify-between text-xs hover:border-[var(--color-primary)] transition group" data-action-index="${idx}">
        <div class="flex items-center space-x-2.5 min-w-0 flex-1">
          <span class="text-[var(--text-muted)] cursor-grab">⋮⋮</span>
          ${renderActionContent(act, idx)}
        </div>

        <div class="flex items-center space-x-1 shrink-0 ml-2">
          <button class="btn btn-icon btn-sm btn-delete-action text-[var(--text-muted)] hover:text-rose-500 transition p-1" data-action-index="${idx}" title="Aktion löschen">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function renderActionContent(act, idx) {
  switch (act.type) {
    case 'navigate':
      return `
        <div class="flex items-center space-x-2 truncate">
          <i data-lucide="globe" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
          <span class="text-[var(--text-muted)]">Navigate to</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-indigo-400 font-mono text-[11px] truncate">${escapeHtml(act.url || 'https://...')}</span>
        </div>
      `;

    case 'wait_timeout':
      return `
        <div class="flex items-center space-x-2">
          <i data-lucide="clock" class="w-3.5 h-3.5 text-amber-500 shrink-0"></i>
          <span class="text-[var(--text-muted)]">Wait for</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-amber-500 font-mono text-[11px]">${act.duration_ms || 2000} ms</span>
        </div>
      `;

    case 'click':
      return `
        <div class="flex items-center space-x-2 truncate">
          <i data-lucide="mouse-pointer" class="w-3.5 h-3.5 text-amber-500 shrink-0"></i>
          <span class="badge badge-amber text-[10px]">Left click</span>
          <span class="text-[var(--text-muted)]">on</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] font-mono text-[11px] truncate">&lt;${escapeHtml(act.tag || 'button')}&gt; "${escapeHtml(act.text || act.selector || '')}"</span>
          ${act.waitForNav ? `<span class="text-[10px] text-[var(--text-muted)] italic">(wait for nav)</span>` : ''}
        </div>
      `;

    case 'fill':
      return `
        <div class="flex items-center space-x-2 truncate">
          <i data-lucide="edit-3" class="w-3.5 h-3.5 text-cyan-500 shrink-0"></i>
          <span class="text-[var(--text-muted)]">Fill</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] font-mono text-[11px] truncate">${escapeHtml(act.selector || 'input')}</span>
          <span class="text-[var(--text-muted)]">with</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-cyan-500 font-mono text-[11px] font-bold">"${escapeHtml(act.value || '')}"</span>
        </div>
      `;

    case 'clear':
      return `
        <div class="flex items-center space-x-2 truncate">
          <i data-lucide="eraser" class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"></i>
          <span class="text-[var(--text-muted)]">Clear</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] font-mono text-[11px] truncate">${escapeHtml(act.selector || 'input')}</span>
        </div>
      `;

    case 'select':
      return `
        <div class="flex items-center space-x-2 truncate">
          <i data-lucide="list" class="w-3.5 h-3.5 text-indigo-400 shrink-0"></i>
          <span class="text-[var(--text-muted)]">Select</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-indigo-400 font-mono text-[11px]">label: "${escapeHtml(act.value || '')}"</span>
          <span class="text-[var(--text-muted)]">in</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] font-mono text-[11px]">${escapeHtml(act.selector || 'select')}</span>
        </div>
      `;

    case 'check':
      return `
        <div class="flex items-center space-x-2 truncate">
          <i data-lucide="check-square" class="w-3.5 h-3.5 text-emerald-500 shrink-0"></i>
          <span class="badge badge-emerald text-[10px]">Check input</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] font-mono text-[11px] truncate">${escapeHtml(act.selector || 'checkbox')}</span>
        </div>
      `;

    case 'uncheck':
      return `
        <div class="flex items-center space-x-2 truncate">
          <i data-lucide="square" class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"></i>
          <span class="badge badge-slate text-[10px]">Uncheck input</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] font-mono text-[11px] truncate">${escapeHtml(act.selector || 'checkbox')}</span>
        </div>
      `;

    case 'expect_text':
      return `
        <div class="flex items-center space-x-2 truncate">
          <i data-lucide="check-circle-2" class="w-3.5 h-3.5 text-emerald-500 shrink-0"></i>
          <span class="text-[var(--text-muted)]">Expect</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-main)] font-mono text-[11px] truncate">${escapeHtml(act.selector || 'element')}</span>
          <span class="text-[var(--text-muted)]">to contain</span>
          <span class="badge badge-emerald font-mono text-[11px]">"${escapeHtml(act.text || '')}"</span>
        </div>
      `;

    case 'comment':
      return `
        <div class="flex items-center space-x-2 truncate">
          <i data-lucide="message-square" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
          <span class="badge badge-amber text-[10px]">Notiz / Kommentar</span>
          <span class="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-amber-300 font-mono text-[11px] truncate">// 💬 ${escapeHtml(act.text || '')}</span>
        </div>
      `;

    default:
      return `
        <div class="text-[var(--text-muted)] font-mono text-[11px]">
          Action: ${escapeHtml(act.type)} (${escapeHtml(act.selector || '')})
        </div>
      `;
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
