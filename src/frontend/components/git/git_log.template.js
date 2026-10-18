/**
 * git_log.template.js
 * Reines HTML-Template für das Git Log Fenster unten im Output-Panel.
 * Strikte Clean-Code-Trennung: Reine Renderfunktionen, keine DOM-Zugriffe, keine Event-Listener.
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

export function renderGitLogTemplate({
  commits = [],
  searchQuery = '',
  currentBranch = 'main',
  isLoading = false,
  selectedCommitHash = null,
  error = null
}) {
  const safeQuery = escapeHtml(searchQuery);

  return `
    <div class="h-full flex flex-col font-sans text-xs select-none bg-[var(--bg-app)]">
      
      <!-- 1. TOOLBAR: SUCHE, BRANCH-FILTER & AKTIONEN -->
      <div class="px-3 py-1.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between flex-wrap gap-2 shrink-0">
        
        <div class="flex items-center space-x-2">
          <div class="flex items-center space-x-1.5">
            <i data-lucide="git-commit" class="w-4 h-4 text-indigo-400"></i>
            <span class="font-bold text-[var(--text-main)] uppercase tracking-wider text-[11px]">Git Verlauf & Commits</span>
          </div>
          <span class="badge badge-indigo font-mono text-[10px]">${commits.length} Commits</span>
          <span class="badge badge-slate font-mono text-[10px] flex items-center gap-1">
            <i data-lucide="git-branch" class="w-3 h-3 text-indigo-400"></i>
            ${escapeHtml(currentBranch)}
          </span>
        </div>

        <!-- RECHTE TOOLBAR-ELEMENTE -->
        <div class="flex items-center space-x-2">
          <!-- SUCHE -->
          <div class="relative flex items-center">
            <i data-lucide="search" class="w-3 h-3 absolute left-2 opacity-60 pointer-events-none"></i>
            <input type="text" id="git-log-search-input" 
                   value="${safeQuery}" 
                   placeholder="Commits filtern (Message, Autor, Hash)..." 
                   class="field pl-7 pr-6 py-0.5 text-xs font-mono w-56 focus:w-72 transition-all">
            ${searchQuery ? `
              <button id="btn-clear-git-log-search" class="absolute right-1.5 text-[var(--text-muted)] hover:text-[var(--text-main)] p-0.5" title="Suche leeren">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            ` : ''}
          </div>

          <!-- REFRESH BUTTON -->
          <button id="btn-git-log-refresh" class="btn btn-secondary btn-xs flex items-center space-x-1" title="Git Log aktualisieren">
            <i data-lucide="refresh-cw" class="w-3 h-3 ${isLoading ? 'animate-spin' : ''}"></i>
            <span>Aktualisieren</span>
          </button>
        </div>
      </div>

      <!-- FEHLERMELDUNG -->
      ${error ? `
        <div class="m-2 p-2 rounded bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center space-x-2">
          <i data-lucide="alert-circle" class="w-4 h-4 shrink-0"></i>
          <span>${escapeHtml(error)}</span>
        </div>
      ` : ''}

      <!-- 2. COMMIT LISTE & DETAILS -->
      <div class="flex-1 overflow-y-auto overflow-x-hidden flex flex-col divide-y divide-[var(--border-color)]/50">
        ${isLoading && commits.length === 0 ? `
          <div class="flex items-center justify-center py-12 text-[var(--text-muted)] space-x-2">
            <i data-lucide="loader-2" class="w-4 h-4 animate-spin text-indigo-400"></i>
            <span>Lade Commit-Historie...</span>
          </div>
        ` : commits.length === 0 ? `
          <div class="flex flex-col items-center justify-center py-12 text-[var(--text-muted)] space-y-1">
            <i data-lucide="git-commit" class="w-8 h-8 opacity-40"></i>
            <span class="font-medium">Keine Commits gefunden.</span>
            <span class="text-[11px] text-[var(--text-subtle)]">${searchQuery ? 'Versuche einen anderen Suchbegriff.' : 'Es wurden noch keine Commits getätigt.'}</span>
          </div>
        ` : commits.map(c => renderCommitRow(c, c.hash === selectedCommitHash)).join('')}
      </div>

    </div>
  `;
}

/**
 * Rendert eine einzelne Commit-Zeile im Git Log
 */
function renderCommitRow(commit, isSelected) {
  const authorInitial = (commit.author_name || 'U').charAt(0).toUpperCase();
  const refsList = (commit.refs || '').split(',').map(r => r.trim()).filter(Boolean);

  return `
    <div class="git-log-row flex flex-col px-3 py-2 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors ${isSelected ? 'bg-indigo-500/10 border-l-2 border-indigo-500' : ''}" 
         data-commit-hash="${escapeHtml(commit.hash)}">
      
      <!-- OBERE ZEILE: COMMIT MESSAGE & HASH -->
      <div class="flex items-start justify-between gap-3">
        
        <!-- LINKS: ICON + MESSAGE + REFS -->
        <div class="flex items-start space-x-2 min-w-0 flex-1">
          <!-- Graph Dot / Icon -->
          <div class="w-5 h-5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
            <i data-lucide="git-commit" class="w-3 h-3"></i>
          </div>

          <div class="flex flex-col min-w-0 flex-1">
            <div class="flex items-center space-x-2 flex-wrap gap-y-0.5">
              <span class="font-semibold text-xs text-[var(--text-main)] truncate max-w-[600px] hover:text-indigo-400" title="${escapeHtml(commit.message)}">
                ${escapeHtml(commit.message)}
              </span>

              <!-- REFS / TAGS (z.B. HEAD -> main, origin/main) -->
              ${refsList.map(ref => {
                const isHead = ref.includes('HEAD');
                const isOrigin = ref.includes('origin');
                const badgeColor = isHead ? 'badge-indigo' : (isOrigin ? 'badge-slate' : 'badge-emerald');
                return `<span class="badge ${badgeColor} text-[10px] font-mono py-0 px-1.5 flex items-center gap-1">
                  <i data-lucide="${isHead ? 'compass' : 'tag'}" class="w-2.5 h-2.5"></i>
                  ${escapeHtml(ref)}
                </span>`;
              }).join('')}
            </div>

            <!-- UNTERE ZEILE: AUTOR, ZEIT & STATISTIK -->
            <div class="flex items-center space-x-2.5 text-[11px] text-[var(--text-subtle)] mt-1 flex-wrap">
              <!-- Autor Avatar + Name -->
              <span class="flex items-center space-x-1.5 text-[var(--text-muted)] font-medium">
                <span class="w-4 h-4 rounded-full bg-slate-700 text-slate-200 text-[9px] font-bold flex items-center justify-center">
                  ${escapeHtml(authorInitial)}
                </span>
                <span>${escapeHtml(commit.author_name)}</span>
              </span>

              <span>•</span>

              <!-- Relative Zeit -->
              <span title="${escapeHtml(commit.date)}">${escapeHtml(commit.relative_date)}</span>

              <!-- Änderungen Statistik falls vorhanden -->
              ${(commit.files_changed > 0 || commit.insertions > 0 || commit.deletions > 0) ? `
                <span>•</span>
                <span class="font-mono text-[10px] flex items-center space-x-1">
                  <span class="text-emerald-400 font-semibold">+${commit.insertions || 0}</span>
                  <span class="text-rose-400 font-semibold">-${commit.deletions || 0}</span>
                  <span class="text-[var(--text-muted)]">in ${commit.files_changed || 0} Datei(en)</span>
                </span>
              ` : ''}
            </div>
          </div>
        </div>

        <!-- RECHTS: COMMIT HASH + KOPIEREN -->
        <div class="flex items-center space-x-1 shrink-0 pt-0.5">
          <span class="font-mono text-[11px] text-indigo-400 bg-indigo-500/10 px-1.5 py-0.5 rounded border border-indigo-500/20" title="Vollständiger Hash: ${escapeHtml(commit.hash)}">
            ${escapeHtml(commit.short_hash)}
          </span>
          <button class="btn btn-icon p-1 hover:text-[var(--text-main)] btn-copy-hash" data-hash="${escapeHtml(commit.hash)}" title="Commit-Hash kopieren">
            <i data-lucide="copy" class="w-3 h-3"></i>
          </button>
        </div>

      </div>

      <!-- DETAILS FALLS AUSGEWÄHLT -->
      ${isSelected ? `
        <div class="mt-2.5 pt-2 border-t border-[var(--border-color)]/60 bg-[var(--bg-subtle)] p-2 rounded text-xs font-mono space-y-1 text-[var(--text-main)]">
          <div class="flex items-center space-x-2 text-[11px] text-[var(--text-subtle)]">
            <span>Commit:</span>
            <span class="select-all text-indigo-400 font-bold">${escapeHtml(commit.hash)}</span>
          </div>
          <div class="text-[11px] text-[var(--text-subtle)]">
            <span>Autor:</span> ${escapeHtml(commit.author_name)} &lt;${escapeHtml(commit.author_email)}&gt; am ${escapeHtml(commit.date)}
          </div>
        </div>
      ` : ''}

    </div>
  `;
}
