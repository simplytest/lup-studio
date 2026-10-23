/**
 * search_view.template.js
 * Reine Template-Funktionen für die VS-Code-Style Projekt-Suche.
 * Strikte Clean-Code-Trennung: Reines HTML, keine DOM-Zugriffe, keine Event-Listener (User Rule 1).
 *
 * Beachtet strikt User Rule 4 (Styleguide):
 *   - VS Code Suchleiste mit Include/Exclude Filtern & Regex/Word/Case Umschaltern
 *   - Trefferliste unten mit aufklappbaren Dateien und Zeilennummern
 *   - Neutrale Teilbereichs-Header, immer etwas dunkler als die Inhalte
 *   - Minimalismus & hoher barrierefreier Kontrast
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Erzeugt einen HTML-Snippet-String mit hervorgehobener Treffer-Markierung
 */
export function formatHighlightedSnippet(lineContent, matchStart, matchEnd) {
  if (!lineContent) return '';
  const safeContent = lineContent;
  if (matchStart === undefined || matchEnd === undefined || matchStart >= matchEnd) {
    return escapeHtml(safeContent);
  }

  const before = safeContent.slice(0, matchStart);
  const matched = safeContent.slice(matchStart, matchEnd);
  const after = safeContent.slice(matchEnd);

  return `${escapeHtml(before)}<mark class="tone-warning-bg-strong tone-warning-fg font-bold px-0.5 rounded border tone-warning-bd">${escapeHtml(matched)}</mark>${escapeHtml(after)}`;
}

export function renderSearchSummaryTemplate({
  query = '',
  totalMatches = 0,
  fileCount = 0,
  durationMs = 0,
  isSearching = false
}) {
  return `
    <span>
      ${query ? (
        isSearching 
          ? '<span class="flex items-center gap-1.5 tone-info-fg"><i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i> Suche läuft...</span>'
          : `<strong>${totalMatches}</strong> ${totalMatches === 1 ? 'Ergebnis' : 'Ergebnisse'} in <strong>${fileCount}</strong> ${fileCount === 1 ? 'Eintrag' : 'Einträgen'}`
      ) : 'Suchbegriff eingeben'}
    </span>
    ${durationMs > 0 ? `
      <span class="font-mono text-[10px] opacity-70">${durationMs} ms</span>
    ` : ''}
  `;
}

export function renderSearchResultsTemplate({
  query = '',
  results = [],
  totalMatches = 0,
  fileCount = 0,
  isSearching = false,
  collapsedFiles = new Set()
}) {
  if (!query) {
    return `
      <div class="text-center py-12 text-[var(--text-muted)] text-xs select-none">
        <i data-lucide="search" class="w-8 h-8 mx-auto mb-2 opacity-25"></i>
        <p>Geben Sie oben einen Suchbegriff ein</p>
        <span class="text-[10px] opacity-60 block mt-1">Durchsucht Skripte, Testdaten, Szenarien & SLAs</span>
      </div>
    `;
  }

  if (results.length === 0 && !isSearching) {
    return `
      <div class="text-center py-12 text-[var(--text-muted)] text-xs select-none">
        <i data-lucide="inbox" class="w-8 h-8 mx-auto mb-2 opacity-25"></i>
        <p>Keine Ergebnisse für "<strong>${escapeHtml(query)}</strong>"</p>
        <span class="text-[10px] opacity-60 block mt-1">Prüfen Sie Filter oder Suchkriterien</span>
      </div>
    `;
  }

  return results.map(fileRes => {
    const entityType = fileRes.entity_type || 'script';
    const fileKey = fileRes.script_id || fileRes.entity_id || fileRes.relative_path;
    const isCollapsed = collapsedFiles.has(fileKey);
    const isJmx = fileRes.file_name.endsWith('.jmx');
    const isJs = fileRes.file_name.endsWith('.js');

    // Icon je nach Domain-Typ
    let iconName = 'file-code';
    let iconColor = 'tone-info-fg';
    let typeBadge = '';

    if (entityType === 'script') {
      iconName = isJmx ? 'coffee' : (isJs ? 'code' : 'file-text');
      iconColor = isJmx ? 'tone-warning-fg' : (isJs ? 'tone-info-fg' : 'tone-neutral-fg');
      typeBadge = '<span class="text-[9px] font-bold px-1 py-0.2 rounded tone-info-bg-strong tone-info-fg border tone-info-bd">SKRIPT</span>';
    } else if (entityType === 'testdata') {
      iconName = 'database';
      iconColor = 'tone-success-fg';
      typeBadge = '<span class="text-[9px] font-bold px-1 py-0.2 rounded tone-success-bg-strong tone-success-fg border tone-success-bd">TESTDATEN</span>';
    } else if (entityType === 'scenario') {
      iconName = 'crosshair';
      iconColor = 'tone-danger-fg';
      typeBadge = '<span class="text-[9px] font-bold px-1 py-0.2 rounded tone-danger-bg-strong tone-danger-fg border tone-danger-bd">SZENARIO</span>';
    } else if (entityType === 'sla') {
      iconName = 'shield-check';
      iconColor = 'tone-warning-fg';
      typeBadge = '<span class="text-[9px] font-bold px-1 py-0.2 rounded tone-warning-bg-strong tone-warning-fg border tone-warning-bd">SLA</span>';
    } else if (entityType === 'backlog') {
      iconName = 'check-square';
      iconColor = 'tone-accent-fg';
      typeBadge = '<span class="text-[9px] font-bold px-1 py-0.2 rounded tone-accent-bg-strong tone-accent-fg border tone-accent-bd">BACKLOG</span>';
    }

    return `
      <div class="search-file-group rounded border border-transparent hover:border-[var(--border-color)]/60 bg-[var(--bg-card)]/40 overflow-hidden" data-file-key="${escapeHtml(fileKey)}">
        <!-- Datei/Entitäts-Header (Klick klappt Treffer auf/zu) -->
        <div 
          class="search-file-header px-2 py-1.5 flex items-center justify-between cursor-pointer hover:bg-[var(--bg-card)] transition-colors select-none group"
          data-file-key="${escapeHtml(fileKey)}"
          title="${escapeHtml(fileRes.relative_path)}"
        >
          <div class="flex items-center gap-1.5 min-w-0">
            <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"></i>
            <i data-lucide="${iconName}" class="w-3.5 h-3.5 ${iconColor} shrink-0"></i>
            ${typeBadge}
            <span class="font-bold text-xs text-[var(--text-main)] truncate">${escapeHtml(fileRes.file_name)}</span>
            <span class="text-[10px] text-[var(--text-muted)] font-mono truncate opacity-60">${escapeHtml(fileRes.folder_path)}</span>
          </div>
          
          <span class="text-[10px] font-mono font-bold tone-info-bg-strong tone-info-fg px-1.5 py-0.2 rounded shrink-0">
            ${fileRes.match_count}
          </span>
        </div>

        <!-- Treffer-Zeilen (Klick öffnet Editor bzw. Entity-View) -->
        ${!isCollapsed ? `
          <div class="search-matches-list pl-4 pr-1 py-1 space-y-0.5 divide-y divide-[var(--border-color)]/30 border-t border-[var(--border-color)]/40">
            ${fileRes.matches.map(m => `
              <div 
                class="search-match-item px-2 py-1 rounded cursor-pointer hover-tone-info-bg-strong flex items-start gap-2 text-xs transition-colors group/match"
                data-script-id="${escapeHtml(fileRes.script_id || '')}"
                data-entity-id="${escapeHtml(fileRes.entity_id || '')}"
                data-entity-type="${escapeHtml(entityType)}"
                data-file-name="${escapeHtml(fileRes.file_name)}"
                data-relative-path="${escapeHtml(fileRes.relative_path)}"
                data-line="${m.line_number}"
                data-col="${m.column}"
                data-length="${m.match_length}"
                title="${entityType === 'script' ? `Zeile ${m.line_number}, Spalte ${m.column} im Editor öffnen` : `Zu ${entityType.toUpperCase()} navigieren`}"
              >
                <span class="text-[10px] font-mono text-[var(--text-muted)] group-hover-match-tone-info-fg shrink-0 font-bold w-7 text-right select-none pt-0.5">
                  ${m.line_number}:
                </span>
                <span class="font-mono text-[11px] text-[var(--text-main)] truncate flex-1 leading-snug">
                  ${formatHighlightedSnippet(m.line_content, m.match_start, m.match_end)}
                </span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

export function renderSearchViewTemplate({
  query = '',
  replaceQuery = '',
  isReplaceOpen = false,
  isDetailsOpen = true,
  caseSensitive = false,
  wholeWord = false,
  isRegex = false,
  includePattern = '',
  excludePattern = '',
  scopeScripts = true,
  scopeTestdata = true,
  scopeScenarios = true,
  scopeSla = true,
  results = [],
  totalMatches = 0,
  fileCount = 0,
  durationMs = 0,
  isSearching = false,
  collapsedFiles = new Set(),
  activeProject = null
}) {
  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] select-none relative overflow-hidden">
      <!-- 1. Header (Dunkler, neutral User Rule 4) -->
      <div class="h-10 px-3 bg-[#121216] dark:bg-[#121216] light:bg-[#e5e7eb] border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2">
          <i data-lucide="search" class="w-4 h-4 tone-info-fg"></i>
          <span class="text-xs font-bold tracking-wider text-[var(--text-main)] uppercase">Suche</span>
          <span id="search-total-badge" class="text-[10px] tone-info-bg-strong tone-info-fg px-1.5 py-0.2 rounded border tone-info-bd font-mono font-bold ${totalMatches > 0 ? '' : 'hidden'}">
            ${totalMatches > 0 ? totalMatches : ''}
          </span>
        </div>

        <div class="flex items-center gap-1">
          <button id="btn-search-refresh" class="p-1 hover:bg-[var(--bg-card)] rounded text-[var(--text-muted)] hover-tone-info-fg transition-colors" title="Suche erneut ausführen">
            <i data-lucide="${isSearching ? 'loader-2' : 'refresh-cw'}" class="w-3.5 h-3.5 ${isSearching ? 'animate-spin tone-info-fg' : ''}"></i>
          </button>
          <button id="btn-search-clear" class="p-1 hover:bg-[var(--bg-card)] rounded text-[var(--text-muted)] hover-tone-danger-fg transition-colors" title="Suche leeren">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
          <button id="btn-search-toggle-collapse" class="p-1 hover:bg-[var(--bg-card)] rounded text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors" title="Alle Dateien auf-/zuklappen">
            <i data-lucide="chevrons-up-down" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>

      <!-- 2. VS Code Such-Eingabebereich -->
      <div class="p-3 border-b border-[var(--border-color)] bg-[var(--bg-card)]/40 space-y-2 shrink-0">
        
        <!-- Suchfeld mit VS-Code Toggles (Aa, \b, .*) -->
        <div class="relative flex items-center">
          <button id="btn-toggle-replace" class="p-1 text-[var(--text-muted)] hover:text-[var(--text-main)] transition-transform mr-1 ${isReplaceOpen ? 'rotate-90 tone-info-fg' : ''}" title="Ersetzen ein-/ausblenden">
            <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
          </button>

          <div class="relative flex-1 flex items-center">
            <input 
              type="text" 
              id="input-search-query" 
              value="${escapeHtml(query)}" 
              placeholder="Suchen in Projekt (Skripte, Testdaten, Szenarien, SLAs)..." 
              class="w-full text-xs pl-2.5 pr-20 py-1.5 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-info-bd text-[var(--text-main)] placeholder-[var(--text-muted)] font-mono"
              autocomplete="off"
              spellcheck="false"
            />
            
            <!-- VS Code Toggle Buttons rechts im Input-Feld -->
            <div class="absolute right-1 flex items-center gap-0.5">
              <button 
                id="toggle-case-sensitive" 
                class="px-1 py-0.5 rounded text-[10px] font-bold font-mono transition-colors ${caseSensitive ? 'tone-info-bg-strong tone-info-fg border tone-info-bd' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card)]'}" 
                title="Groß-/Kleinschreibung beachten (Alt+C)"
              >
                Aa
              </button>
              <button 
                id="toggle-whole-word" 
                class="px-1 py-0.5 rounded text-[10px] font-bold font-mono transition-colors ${wholeWord ? 'tone-info-bg-strong tone-info-fg border tone-info-bd' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card)]'}" 
                title="Nur ganzes Wort suchen (Alt+W)"
              >
                \\b
              </button>
              <button 
                id="toggle-is-regex" 
                class="px-1 py-0.5 rounded text-[10px] font-bold font-mono transition-colors ${isRegex ? 'tone-info-bg-strong tone-info-fg border tone-info-bd' : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-card)]'}" 
                title="Regulären Ausdruck verwenden (Alt+R)"
              >
                .*
              </button>
            </div>
          </div>
        </div>

        <!-- Optional: Ersetzen Feld (VS Code Style) -->
        ${isReplaceOpen ? `
          <div class="flex items-center pl-5 gap-1.5">
            <input 
              type="text" 
              id="input-replace-query" 
              value="${escapeHtml(replaceQuery)}" 
              placeholder="Ersetzen durch..." 
              class="flex-1 text-xs px-2.5 py-1.5 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-warning-bd text-[var(--text-main)] placeholder-[var(--text-muted)] font-mono"
              autocomplete="off"
              spellcheck="false"
            />
            <button 
              id="btn-replace-all" 
              class="px-2 py-1.5 bg-[var(--bg-main)] hover-tone-warning-bg-strong text-xs text-[var(--text-muted)] hover-tone-warning-fg border border-[var(--border-color)] rounded font-semibold transition-colors"
              title="Alle Vorkommen in Skripten ersetzen"
            >
              <i data-lucide="replace" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        ` : ''}

        <!-- Toggle Button für Include / Exclude & Bereichs-Filter (...) -->
        <div class="flex items-center justify-between pt-1">
          <button id="btn-toggle-search-details" class="text-[11px] text-[var(--text-muted)] hover-tone-info-fg flex items-center gap-1 font-medium transition-colors">
            <i data-lucide="${isDetailsOpen ? 'chevron-down' : 'chevron-right'}" class="w-3 h-3"></i>
            <span>Bereiche & Filter (Include / Exclude)</span>
          </button>
          ${(!scopeScripts || !scopeTestdata || !scopeScenarios || !scopeSla || includePattern || excludePattern) ? `
            <span class="text-[10px] tone-info-fg font-mono tone-info-bg px-1.5 py-0.2 rounded border tone-info-bd">
              Filter aktiv
            </span>
          ` : ''}
        </div>

        <!-- Ausklappbarer Filter-Bereich (Scopes + Include / Exclude) -->
        ${isDetailsOpen ? `
          <div class="space-y-2 pt-1 border-t border-[var(--border-color)]/60">
            <!-- 1. BEREICHS-SCOPES (Skripte, Testdaten, Lasttest, SLA) -->
            <div>
              <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">
                Suchbereiche (Scopes)
              </label>
              <div class="grid grid-cols-2 gap-1.5 text-xs">
                <label class="flex items-center gap-1.5 cursor-pointer hover-tone-info-fg transition-colors p-1 rounded bg-[var(--bg-main)]/50 border border-[var(--border-color)]/50">
                  <input type="checkbox" id="scope-scripts" class="rounded tone-info-fg tone-info-accent" ${scopeScripts ? 'checked' : ''} />
                  <span class="text-[11px] font-medium text-[var(--text-main)]">Skripte / Code</span>
                </label>
                <label class="flex items-center gap-1.5 cursor-pointer hover-tone-success-fg transition-colors p-1 rounded bg-[var(--bg-main)]/50 border border-[var(--border-color)]/50">
                  <input type="checkbox" id="scope-testdata" class="rounded tone-success-fg tone-success-accent" ${scopeTestdata ? 'checked' : ''} />
                  <span class="text-[11px] font-medium text-[var(--text-main)]">Testdaten / SQL</span>
                </label>
                <label class="flex items-center gap-1.5 cursor-pointer hover-tone-danger-fg transition-colors p-1 rounded bg-[var(--bg-main)]/50 border border-[var(--border-color)]/50">
                  <input type="checkbox" id="scope-scenarios" class="rounded tone-danger-fg tone-danger-accent" ${scopeScenarios ? 'checked' : ''} />
                  <span class="text-[11px] font-medium text-[var(--text-main)]">Lasttest-Szenarien</span>
                </label>
                <label class="flex items-center gap-1.5 cursor-pointer hover-tone-warning-fg transition-colors p-1 rounded bg-[var(--bg-main)]/50 border border-[var(--border-color)]/50">
                  <input type="checkbox" id="scope-sla" class="rounded tone-warning-fg tone-warning-accent" ${scopeSla ? 'checked' : ''} />
                  <span class="text-[11px] font-medium text-[var(--text-main)]">SLAs & Backlog</span>
                </label>
              </div>
            </div>

            <div>
              <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">
                Einschließen (files / scopes to include)
              </label>
              <input 
                type="text" 
                id="input-include-pattern" 
                value="${escapeHtml(includePattern)}" 
                placeholder="z.B. *.js, *.jmx, skripte, testdaten..." 
                class="w-full text-xs px-2 py-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-info-bd text-[var(--text-main)] placeholder-[var(--text-muted)] font-mono"
              />
            </div>

            <div>
              <label class="block text-[10px] uppercase font-bold text-[var(--text-muted)] mb-1">
                Ausschließen (files / scopes to exclude)
              </label>
              <input 
                type="text" 
                id="input-exclude-pattern" 
                value="${escapeHtml(excludePattern)}" 
                placeholder="z.B. node_modules, *.min.js, lasttest, sla..." 
                class="w-full text-xs px-2 py-1 bg-[var(--bg-main)] border border-[var(--border-color)] rounded focus:outline-none focus-tone-info-bd text-[var(--text-main)] placeholder-[var(--text-muted)] font-mono"
              />
            </div>
          </div>
        ` : ''}
      </div>

      <!-- 3. Status / Ergebnis-Zusammenfassung -->
      <div id="search-summary-bar" class="px-3 py-1.5 border-b border-[var(--border-color)] bg-[var(--bg-card)]/20 text-[11px] text-[var(--text-muted)] flex items-center justify-between shrink-0">
        ${renderSearchSummaryTemplate({ query, totalMatches, fileCount, durationMs, isSearching })}
      </div>

      <!-- 4. Trefferliste UNTEN (VS Code Style File Tree mit Domain-Badges) -->
      <div class="flex-1 overflow-y-auto p-1 space-y-1" id="search-results-list">
        ${renderSearchResultsTemplate({ query, results, totalMatches, fileCount, isSearching, collapsedFiles })}
      </div>

      <!-- 5. Footer Info -->
      <div class="p-2 border-t border-[var(--border-color)] bg-[var(--bg-card)]/30 text-[11px] text-[var(--text-muted)] flex items-center justify-between shrink-0">
        <span class="truncate">Projekt: <strong>${escapeHtml(activeProject?.name || 'Standard')}</strong></span>
        <span class="text-[10px] font-mono tone-info-fg">VS Code Search</span>
      </div>

      <!-- 6. Vertikaler Resize-Splitter (User Rule 4) -->
      <div id="search-sidebar-splitter" class="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover-tone-info-bg-strong transition-colors z-10" title="Sidebar-Breite anpassen"></div>
    </div>
  `;
}

/**
 * Icon des Refresh-Buttons (Spinner während der Suche).
 */
export function renderSearchRefreshIconTemplate({ isSearching = false } = {}) {
  const icon = isSearching ? 'loader-2' : 'refresh-cw';
  const spinnerClass = isSearching ? 'animate-spin tone-info-fg' : '';
  return `<i data-lucide="${icon}" class="w-3.5 h-3.5 ${spinnerClass}"></i>`;
}
