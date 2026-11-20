/**
 * git_sidebar.template.js
 * Reines HTML-Template für die Git-Quellcodeverwaltung im VS-Code Look & Feel.
 * Strikte Clean-Code-Trennung: Reine Renderfunktionen, keine DOM-Zugriffe, keine Event-Listener.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderGitSidebarTemplate({
  branch = 'main',
  tracking = null,
  isClean = false,
  staged = [],
  unstaged = [],
  stashes = [],
  branches = [],
  lastCommit = null,
  commitMessage = '',
  isAmend = false,
  isLoading = false,
  error = null,
  collapsedSections = {
    staged: false,
    unstaged: false,
    branches: false,
    stashes: false
  },
  showNewBranchInput = false,
  showNewStashInput = false,
  showMoreMenu = false,
  selectedStashDetails = null,
  sidebarWidth = 320,
  showBackToStands = false
}) {
  const stagedCount = staged.length;
  const unstagedCount = unstaged.length;
  const branchesCount = branches.length;
  const stashesCount = stashes.length;

  return `
    <div id="git-sidebar-wrap" class="h-full flex flex-row select-none bg-[var(--bg-app)] relative" style="width: ${sidebarWidth}px; min-width: 250px; max-width: 650px;">
      
      <!-- HAUPTINHALT DER GIT SIDEBAR -->
      <div class="flex-1 flex flex-col h-full overflow-hidden border-r border-[var(--border-color)]">
        
        <!-- 1. HEADER (Neutral dunkler gehalten, Styleguide-konform) -->
        <div class="h-9 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 bg-[var(--panel-header-bg)] relative">
          <div class="flex items-center space-x-2 overflow-hidden">
            ${showBackToStands ? `
              <button id="btn-git-back-to-stands" class="btn btn-icon p-1 hover-tone-primary-fg shrink-0" title="Zurück zur Stände-Übersicht">
                <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
              </button>
            ` : ''}
            <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] truncate">QUELLENKONTROLLE</span>
            <span class="text-[10px] text-[var(--text-subtle)] font-mono">GIT</span>
          </div>

          <!-- RECHTE AKTIONEN: REFRESH, STASH, BRANCH, LOG, MEHR -->
          <div class="flex items-center space-x-0.5 shrink-0">
            <!-- REFRESH -->
            <button id="btn-git-refresh" class="btn btn-icon p-1 hover:text-[var(--text-main)]" title="Git Status aktualisieren (Fetch/Refresh)">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin tone-primary-fg' : ''}"></i>
            </button>

            <!-- NEUER BRANCH SCHNELL-BUTTON -->
            <button id="btn-git-top-new-branch" class="btn btn-icon p-1 hover-tone-primary-fg" title="Neuen Branch erstellen...">
              <i data-lucide="git-branch-plus" class="w-3.5 h-3.5 tone-primary-fg"></i>
            </button>

            <!-- STASH POP SCHNELL-BUTTON (WENN STASHES VORHANDEN) -->
            ${stashesCount > 0 ? `
              <button id="btn-git-top-stash-pop" class="btn btn-icon p-1 tone-warning-fg hover-tone-warning-fg relative" title="Neuesten Stash anwenden & löschen (Pop)">
                <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                <span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full tone-warning-solid text-[8px] flex items-center justify-center font-bold tone-neutral-fg-subtle">${stashesCount}</span>
              </button>
            ` : ''}

            <!-- STASH ERSTELLEN -->
            <button id="btn-git-stash-quick" class="btn btn-icon p-1 hover-tone-warning-fg" title="Stash erstellen (Put Stash)">
              <i data-lucide="archive" class="w-3.5 h-3.5"></i>
            </button>

            <!-- GIT LOG UNTEN ÖFFNEN -->
            <button id="btn-git-open-log" class="btn btn-icon p-1 hover-tone-primary-fg" title="Git Log Fenster unten öffnen">
              <i data-lucide="history" class="w-3.5 h-3.5"></i>
            </button>

            <!-- MEHR AKTIONEN DROPDOWN TRIGGER -->
            <button id="btn-git-more-menu" class="btn btn-icon p-1 hover:text-[var(--text-main)]" title="Weitere Aktionen...">
              <i data-lucide="more-vertical" class="w-3.5 h-3.5"></i>
            </button>
          </div>

          <!-- MEHR AKTIONEN DROPDOWN MENÜ -->
          ${showMoreMenu ? `
            <div id="git-more-dropdown" class="absolute right-2 top-8 w-56 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-md shadow-xl py-1 z-50 text-xs font-sans">
              <div class="px-3 py-1 font-semibold text-[10px] uppercase text-[var(--text-subtle)] tracking-wider">Stash Aktionen</div>
              <button class="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-hover)] flex items-center space-x-2 text-[var(--text-main)]" data-menu-action="stash-create">
                <i data-lucide="archive" class="w-3.5 h-3.5 tone-warning-fg"></i>
                <span>Stash erstellen (Put)...</span>
              </button>
              <button class="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-hover)] flex items-center space-x-2 text-[var(--text-main)] ${stashesCount === 0 ? 'opacity-50 cursor-not-allowed' : ''}" data-menu-action="stash-pop">
                <i data-lucide="upload" class="w-3.5 h-3.5 tone-success-fg"></i>
                <span>Neuesten Stash anwenden (Pop)</span>
              </button>
              <button class="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-hover)] flex items-center space-x-2 text-[var(--text-main)] ${stashesCount === 0 ? 'opacity-50 cursor-not-allowed' : ''}" data-menu-action="stash-clear">
                <i data-lucide="trash-2" class="w-3.5 h-3.5 tone-danger-fg"></i>
                <span>Alle Stashes löschen...</span>
              </button>
              <div class="h-[1px] bg-[var(--border-color)] my-1"></div>
              <div class="px-3 py-1 font-semibold text-[10px] uppercase text-[var(--text-subtle)] tracking-wider">Branch Aktionen</div>
              <button class="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-hover)] flex items-center space-x-2 text-[var(--text-main)]" data-menu-action="new-branch">
                <i data-lucide="git-branch-plus" class="w-3.5 h-3.5 tone-primary-fg"></i>
                <span>Neuen Branch erstellen...</span>
              </button>
              <button class="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-hover)] flex items-center space-x-2 text-[var(--text-main)]" data-menu-action="show-branches">
                <i data-lucide="git-branch" class="w-3.5 h-3.5 tone-primary-fg"></i>
                <span>Branch wechseln...</span>
              </button>
              <div class="h-[1px] bg-[var(--border-color)] my-1"></div>
              <button class="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-hover)] flex items-center space-x-2 text-[var(--text-main)]" data-menu-action="open-log">
                <i data-lucide="history" class="w-3.5 h-3.5 tone-primary-fg"></i>
                <span>Git Log Historie anzeigen</span>
              </button>
            </div>
          ` : ''}
        </div>

        <!-- 2. BRANCH & AKTIONEN STATUSLEISTE -->
        <div class="px-3 py-1.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between text-xs flex-wrap gap-1">
          <!-- Aktiver Branch Chip -->
          <div class="flex items-center space-x-1.5 min-w-0 max-w-[70%]">
            <button id="btn-git-branch-selector" class="flex items-center space-x-1 text-xs font-mono text-[var(--text-main)] hover-tone-primary-fg truncate" title="Branch: ${escapeHtml(branch)} (Klick zum Wechseln)">
              <i data-lucide="git-branch" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
              <span class="font-bold truncate">${escapeHtml(branch)}</span>
              ${tracking ? `<span class="text-[10px] text-[var(--text-subtle)] truncate font-normal">(${escapeHtml(tracking)})</span>` : ''}
            </button>
          </div>

          <!-- Schnelltasten: Neuer Branch & Clean/Dirty Badge -->
          <div class="flex items-center space-x-1 shrink-0">
            <button id="btn-git-bar-new-branch" class="btn btn-xs btn-secondary py-0.5 px-1.5 flex items-center space-x-1 text-[10px]" title="Neuen Branch von hier erstellen">
              <i data-lucide="plus" class="w-2.5 h-2.5 tone-primary-fg"></i>
              <span>Branch</span>
            </button>
            <span class="badge ${isClean ? 'badge-emerald' : 'badge-amber'} text-[10px] font-mono px-1.5 py-0.5">
              ${isClean ? 'Clean' : `${stagedCount + unstagedCount} geändert`}
            </span>
          </div>
        </div>

        <!-- 2b. SCHNELL-LEISTE FÜR STASHES (WENN VORHANDEN ODER ÄNDERUNGEN DA SIND) -->
        <div class="px-3 py-1 border-b border-[var(--border-color)]/60 bg-[var(--bg-app)] flex items-center justify-between text-[11px] text-[var(--text-subtle)]">
          <div class="flex items-center space-x-1.5">
            <span class="font-medium text-[var(--text-muted)] text-[10px] uppercase">Schnellaktionen:</span>
            <button id="btn-bar-stash-push" class="hover-tone-warning-fg hover:underline flex items-center space-x-1 cursor-pointer" title="Änderungen in Stash speichern">
              <i data-lucide="archive" class="w-3 h-3 tone-warning-fg"></i>
              <span>Stash sichern</span>
            </button>
            ${stashesCount > 0 ? `
              <span>•</span>
              <button id="btn-bar-stash-pop" class="hover-tone-success-fg hover:underline flex items-center space-x-1 cursor-pointer font-bold tone-success-fg" title="Neuesten Stash anwenden und löschen">
                <i data-lucide="upload" class="w-3 h-3"></i>
                <span>Stash Pop (${stashesCount})</span>
              </button>
            ` : ''}
          </div>
        </div>

        <!-- FEHLERMELDUNG BEI BEDARF -->
        ${error ? `
          <div class="mx-3 my-2 p-2 rounded tone-danger-bg border tone-danger-bd tone-danger-fg text-xs flex items-start space-x-1.5">
            <i data-lucide="alert-triangle" class="w-4 h-4 shrink-0 mt-0.5"></i>
            <div class="flex-1 break-words">${escapeHtml(error)}</div>
          </div>
        ` : ''}

        <!-- 3. SCROLLBARE SEKTIONEN -->
        <div class="flex-1 overflow-y-auto overflow-x-hidden flex flex-col p-2 space-y-3">
          
          <!-- A. COMMIT BOX -->
          <div class="flex flex-col space-y-2 bg-[var(--bg-subtle)] p-2.5 rounded-md border border-[var(--border-color)]">
            <div class="relative">
              <textarea id="git-commit-msg" 
                class="field w-full text-xs font-mono p-2 resize-none h-18 focus:ring-1 focus-tone-primary-ring focus:outline-none" 
                placeholder="Nachricht (Strg+Eingabe / Cmd+Enter zum Festschreiben)...">${escapeHtml(commitMessage)}</textarea>
            </div>

            <!-- Amend Checkbox & Helper -->
            <div class="flex items-center justify-between text-[11px] text-[var(--text-subtle)] px-0.5">
              <label class="flex items-center space-x-1.5 cursor-pointer hover:text-[var(--text-main)] select-none">
                <input type="checkbox" id="git-commit-amend-chk" class="checkbox rounded" ${isAmend ? 'checked' : ''}>
                <span>Erweitern (--amend)</span>
              </label>
              ${lastCommit ? `
                <span class="truncate max-w-[140px] text-[10px] font-mono text-[var(--text-muted)]" title="Letzter Commit: ${escapeHtml(lastCommit.hash)} - ${escapeHtml(lastCommit.message)}">
                  ${escapeHtml(lastCommit.short_hash)}: ${escapeHtml(lastCommit.message)}
                </span>
              ` : ''}
            </div>

            <!-- Commit Button -->
            <button id="btn-git-commit" class="btn btn-primary w-full py-1 text-xs font-medium flex items-center justify-center space-x-1.5 shadow-sm">
              <i data-lucide="check" class="w-3.5 h-3.5"></i>
              <span>${stagedCount > 0 ? `Festschreiben (${stagedCount} bereitgestellt)` : `Alle festschreiben (${unstagedCount})`}</span>
            </button>
          </div>

          <!-- B. STAGED CHANGES SEKTION -->
          <div class="flex flex-col border border-[var(--border-color)] rounded overflow-hidden bg-[var(--bg-subtle)]">
            <div class="h-7 px-2.5 bg-[var(--panel-header-bg)] flex items-center justify-between cursor-pointer hover:bg-[var(--bg-hover)] transition-colors select-none" data-section-toggle="staged">
              <div class="flex items-center space-x-1.5 overflow-hidden">
                <i data-lucide="${collapsedSections.staged ? 'chevron-right' : 'chevron-down'}" class="w-3 h-3 text-[var(--text-muted)]"></i>
                <span class="text-[11px] font-semibold text-[var(--text-main)] uppercase tracking-wider">Bereitgestellte Änderungen</span>
                <span class="badge badge-indigo text-[10px] font-mono px-1.5 py-0">${stagedCount}</span>
              </div>
              
              <div class="flex items-center space-x-0.5" onclick="event.stopPropagation()">
                ${stagedCount > 0 ? `
                  <button id="btn-git-unstage-all" class="btn btn-icon p-1 hover-tone-danger-fg" title="Alle Bereitstellungen aufheben (-)">
                    <i data-lucide="minus" class="w-3.5 h-3.5"></i>
                  </button>
                ` : ''}
              </div>
            </div>

            ${!collapsedSections.staged ? `
              <div class="flex flex-col divide-y divide-[var(--border-color)]/40">
                ${stagedCount === 0 ? `
                  <div class="px-3 py-2 text-[11px] text-[var(--text-muted)] italic">Keine bereitgestellten Änderungen.</div>
                ` : staged.map(file => renderGitFileItem(file, true)).join('')}
              </div>
            ` : ''}
          </div>

          <!-- C. CHANGES (WORKING TREE) SEKTION -->
          <div class="flex flex-col border border-[var(--border-color)] rounded overflow-hidden bg-[var(--bg-subtle)]">
            <div class="h-7 px-2.5 bg-[var(--panel-header-bg)] flex items-center justify-between cursor-pointer hover:bg-[var(--bg-hover)] transition-colors select-none" data-section-toggle="unstaged">
              <div class="flex items-center space-x-1.5 overflow-hidden">
                <i data-lucide="${collapsedSections.unstaged ? 'chevron-right' : 'chevron-down'}" class="w-3 h-3 text-[var(--text-muted)]"></i>
                <span class="text-[11px] font-semibold text-[var(--text-main)] uppercase tracking-wider">Änderungen</span>
                <span class="badge ${unstagedCount > 0 ? 'badge-amber' : 'badge-slate'} text-[10px] font-mono px-1.5 py-0">${unstagedCount}</span>
              </div>

              <div class="flex items-center space-x-0.5" onclick="event.stopPropagation()">
                ${unstagedCount > 0 ? `
                  <button id="btn-git-discard-all" class="btn btn-icon p-1 hover-tone-danger-fg" title="Alle Änderungen verwerfen">
                    <i data-lucide="undo-2" class="w-3.5 h-3.5"></i>
                  </button>
                  <button id="btn-git-stage-all" class="btn btn-icon p-1 hover-tone-success-fg" title="Alle Änderungen bereitstellen (+)">
                    <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                  </button>
                ` : ''}
              </div>
            </div>

            ${!collapsedSections.unstaged ? `
              <div class="flex flex-col divide-y divide-[var(--border-color)]/40">
                ${unstagedCount === 0 ? `
                  <div class="px-3 py-2 text-[11px] text-[var(--text-muted)] italic">Keine ungespeicherten Arbeitsbereichsänderungen.</div>
                ` : unstaged.map(file => renderGitFileItem(file, false)).join('')}
              </div>
            ` : ''}
          </div>

          <!-- D. BRANCHES SEKTION -->
          <div class="flex flex-col border border-[var(--border-color)] rounded overflow-hidden bg-[var(--bg-subtle)]">
            <div class="h-7 px-2.5 bg-[var(--panel-header-bg)] flex items-center justify-between cursor-pointer hover:bg-[var(--bg-hover)] transition-colors select-none" data-section-toggle="branches">
              <div class="flex items-center space-x-1.5 overflow-hidden">
                <i data-lucide="${collapsedSections.branches ? 'chevron-right' : 'chevron-down'}" class="w-3 h-3 text-[var(--text-muted)]"></i>
                <span class="text-[11px] font-semibold text-[var(--text-main)] uppercase tracking-wider">Branches</span>
                <span class="badge badge-slate text-[10px] font-mono px-1.5 py-0">${branchesCount}</span>
              </div>

              <div class="flex items-center space-x-1" onclick="event.stopPropagation()">
                <button id="btn-git-show-new-branch" class="btn btn-icon p-1 hover-tone-primary-fg" title="Neuen Branch erstellen (+)">
                  <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>

            ${!collapsedSections.branches ? `
              <div class="flex flex-col divide-y divide-[var(--border-color)]/40">
                ${showNewBranchInput ? `
                  <div class="p-2.5 bg-[var(--bg-app)] flex flex-col space-y-2 border-b border-[var(--border-color)]">
                    <div class="text-[11px] font-bold text-[var(--text-main)] flex items-center space-x-1">
                      <i data-lucide="git-branch-plus" class="w-3.5 h-3.5 tone-primary-fg"></i>
                      <span>Neuen Branch anlegen</span>
                    </div>
                    <input type="text" id="git-new-branch-name" class="field text-xs py-1 px-2 font-mono" placeholder="z. B. feature/login-step" autofocus>
                    <label class="flex items-center space-x-1.5 text-[11px] text-[var(--text-subtle)] cursor-pointer select-none">
                      <input type="checkbox" id="git-new-branch-checkout" class="checkbox rounded" checked>
                      <span>Direkt zu diesem Branch wechseln</span>
                    </label>
                    <div class="flex items-center justify-end space-x-1.5 pt-1">
                      <button id="btn-cancel-new-branch" class="btn btn-xs btn-secondary">Abbrechen</button>
                      <button id="btn-create-new-branch" class="btn btn-xs btn-primary">Branch erstellen</button>
                    </div>
                  </div>
                ` : ''}
                ${branches.length === 0 ? `
                  <div class="px-3 py-2 text-[11px] text-[var(--text-muted)] italic">Keine Branches gefunden.</div>
                ` : branches.map(br => `
                  <div class="git-branch-item group flex items-center justify-between px-3 py-1.5 hover:bg-[var(--bg-hover)] cursor-pointer text-xs ${br.is_current ? 'tone-primary-bg font-semibold tone-primary-fg' : 'text-[var(--text-main)]'}" data-branch-name="${escapeHtml(br.name)}">
                    <!-- Branch Name & Icon -->
                    <div class="flex items-center space-x-2 truncate min-w-0 flex-1 pr-1">
                      <i data-lucide="${br.is_current ? 'check' : (br.is_remote ? 'cloud' : 'git-branch')}" class="w-3.5 h-3.5 shrink-0 ${br.is_current ? 'tone-primary-fg' : 'text-[var(--text-muted)]'}"></i>
                      <span class="truncate font-mono text-[11px]">${escapeHtml(br.name)}</span>
                      ${br.is_current ? `<span class="badge badge-indigo text-[9px] py-0 px-1 font-sans">Aktuell</span>` : ''}
                    </div>

                    <!-- Branch Aktionen auf Hover -->
                    <div class="flex items-center space-x-1 shrink-0" onclick="event.stopPropagation()">
                      <span class="text-[10px] font-mono text-[var(--text-subtle)] group-hover:hidden" title="${escapeHtml(br.commit_msg)}">${escapeHtml(br.commit_hash)}</span>
                      
                      <!-- Hover Buttons -->
                      <div class="hidden group-hover:flex items-center space-x-0.5">
                        ${!br.is_current ? `
                          <!-- Checkout -->
                          <button class="btn btn-icon p-1 hover-tone-primary-fg btn-branch-checkout" data-branch="${escapeHtml(br.name)}" title="Zu '${escapeHtml(br.name)}' wechseln">
                            <i data-lucide="check" class="w-3 h-3"></i>
                          </button>
                          <!-- Merge -->
                          <button class="btn btn-icon p-1 hover-tone-warning-fg btn-branch-merge" data-branch="${escapeHtml(br.name)}" title="'${escapeHtml(br.name)}' in '${escapeHtml(branch)}' mergen">
                            <i data-lucide="git-merge" class="w-3 h-3"></i>
                          </button>
                          <!-- Delete -->
                          <button class="btn btn-icon p-1 hover-tone-danger-fg btn-branch-delete" data-branch="${escapeHtml(br.name)}" title="Branch '${escapeHtml(br.name)}' löschen">
                            <i data-lucide="trash-2" class="w-3 h-3"></i>
                          </button>
                        ` : `
                          <span class="text-[10px] tone-primary-fg font-mono">checkout</span>
                        `}
                      </div>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <!-- E. STASHES SEKTION -->
          <div class="flex flex-col border border-[var(--border-color)] rounded overflow-hidden bg-[var(--bg-subtle)]">
            <div class="h-7 px-2.5 bg-[var(--panel-header-bg)] flex items-center justify-between cursor-pointer hover:bg-[var(--bg-hover)] transition-colors select-none" data-section-toggle="stashes">
              <div class="flex items-center space-x-1.5 overflow-hidden">
                <i data-lucide="${collapsedSections.stashes ? 'chevron-right' : 'chevron-down'}" class="w-3 h-3 text-[var(--text-muted)]"></i>
                <span class="text-[11px] font-semibold text-[var(--text-main)] uppercase tracking-wider">Stashes (Stapel)</span>
                <span class="badge ${stashesCount > 0 ? 'badge-amber' : 'badge-slate'} text-[10px] font-mono px-1.5 py-0">${stashesCount}</span>
              </div>

              <!-- Header Aktionen für Stash: Pop, New, Clear -->
              <div class="flex items-center space-x-1" onclick="event.stopPropagation()">
                ${stashesCount > 0 ? `
                  <button id="btn-git-header-stash-pop" class="btn btn-icon p-1 hover-tone-success-fg" title="Neuesten Stash anwenden und löschen (Pop)">
                    <i data-lucide="upload" class="w-3.5 h-3.5 tone-success-fg"></i>
                  </button>
                  <button id="btn-git-header-stash-clear" class="btn btn-icon p-1 hover-tone-danger-fg" title="Alle Stashes löschen">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                  </button>
                ` : ''}
                <button id="btn-git-show-new-stash" class="btn btn-icon p-1 hover-tone-warning-fg" title="Neuen Stash anlegen (Push)">
                  <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>

            ${!collapsedSections.stashes ? `
              <div class="flex flex-col divide-y divide-[var(--border-color)]/40">
                ${showNewStashInput ? `
                  <div class="p-2.5 bg-[var(--bg-app)] flex flex-col space-y-2 border-b border-[var(--border-color)]">
                    <div class="text-[11px] font-bold text-[var(--text-main)] flex items-center space-x-1">
                      <i data-lucide="archive" class="w-3.5 h-3.5 tone-warning-fg"></i>
                      <span>Stash anlegen (Änderungen zwischenspeichern)</span>
                    </div>
                    <input type="text" id="git-new-stash-msg" class="field text-xs py-1 px-2 font-mono" placeholder="Optionale Nachricht (z. B. WIP vor Branch-Wechsel)..." autofocus>
                    <div class="flex items-center justify-end space-x-1.5 pt-1">
                      <button id="btn-cancel-new-stash" class="btn btn-xs btn-secondary">Abbrechen</button>
                      <button id="btn-create-new-stash" class="btn btn-xs btn-primary">Stash sichern</button>
                    </div>
                  </div>
                ` : ''}

                ${stashes.length === 0 ? `
                  <div class="px-3 py-2 text-[11px] text-[var(--text-muted)] italic">Keine Stashes vorhanden.</div>
                ` : stashes.map(st => `
                  <div class="group flex items-center justify-between px-3 py-2 hover:bg-[var(--bg-hover)] text-xs text-[var(--text-main)]">
                    <div class="flex flex-col truncate pr-2 min-w-0 flex-1">
                      <div class="flex items-center space-x-1.5 truncate">
                        <span class="badge badge-amber text-[9px] font-mono py-0 px-1 shrink-0">${escapeHtml(st.name)}</span>
                        <span class="font-mono text-[11px] font-semibold text-[var(--text-main)] truncate" title="${escapeHtml(st.message || st.name)}">
                          ${escapeHtml(st.message || st.name)}
                        </span>
                      </div>
                      <span class="text-[10px] text-[var(--text-subtle)] font-mono mt-0.5">${escapeHtml(st.date)}</span>
                    </div>

                    <!-- Explizite Stash Aktionen -->
                    <div class="flex items-center space-x-1 shrink-0">
                      <!-- POP: Anwenden & Löschen -->
                      <button class="btn btn-icon p-1 hover-tone-success-fg btn-stash-action" data-stash-index="${st.index}" data-action="pop" title="Pop: Anwenden & aus Stash löschen">
                        <i data-lucide="upload" class="w-3.5 h-3.5 tone-success-fg"></i>
                      </button>
                      <!-- APPLY: Nur Anwenden -->
                      <button class="btn btn-icon p-1 hover-tone-primary-fg btn-stash-action" data-stash-index="${st.index}" data-action="apply" title="Apply: Anwenden, aber im Stash behalten">
                        <i data-lucide="check" class="w-3.5 h-3.5"></i>
                      </button>
                      <!-- DIFF: Details anzeigen -->
                      <button class="btn btn-icon p-1 hover-tone-warning-fg btn-stash-action" data-stash-index="${st.index}" data-action="diff" title="Diff / Geänderte Dateien anzeigen">
                        <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
                      </button>
                      <!-- DROP: Löschen -->
                      <button class="btn btn-icon p-1 hover-tone-danger-fg btn-stash-action" data-stash-index="${st.index}" data-action="drop" title="Drop: Diesen Stash unwiderruflich löschen">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5 tone-danger-fg"></i>
                      </button>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <!-- F. STASH DETAILS MODAL / DRAWER (FALLS EIN STASH AUSGEWÄHLT WURDE) -->
          ${selectedStashDetails ? `
            <div class="p-2.5 bg-[var(--bg-subtle)] border tone-warning-bd rounded-md text-xs font-mono space-y-2">
              <div class="flex items-center justify-between">
                <span class="font-bold tone-warning-fg flex items-center gap-1">
                  <i data-lucide="archive" class="w-3.5 h-3.5"></i>
                  Inhalt von ${escapeHtml(selectedStashDetails.target)}
                </span>
                <button id="btn-close-stash-details" class="btn btn-icon p-0.5 hover-tone-danger-fg">
                  <i data-lucide="x" class="w-3 h-3"></i>
                </button>
              </div>
              <div class="space-y-1">
                ${(selectedStashDetails.files || []).map(f => `
                  <div class="flex items-center space-x-1.5 text-[11px]">
                    <span class="font-bold tone-warning-fg">[${escapeHtml(f.status)}]</span>
                    <span class="truncate text-[var(--text-main)]">${escapeHtml(f.path)}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}

        </div>
      </div>

      <!-- DYNAMISCHER SIDEBAR-SPLITTER (DRAG & DROP WIE IN VS CODE) -->
      <div id="git-sidebar-splitter" class="w-1.5 h-full bg-transparent hover-tone-primary-bg-strong cursor-col-resize shrink-0 transition-colors" title="Ziehen zum Ändern der Breite"></div>
    </div>
  `;
}

/**
 * Rendert eine einzelne Datei in Staged oder Changes
 */
export function renderGitFileItem(file, isStaged) {
  const code = file.status_code || (file.status === 'untracked' ? 'U' : 'M');
  const codeColor = {
    'M': 'tone-warning-fg tone-warning-bg tone-warning-bd',
    'A': 'tone-success-fg tone-success-bg tone-success-bd',
    'D': 'tone-danger-fg tone-danger-bg tone-danger-bd',
    'R': 'tone-info-fg tone-info-bg tone-info-bd',
    'U': 'tone-success-fg tone-success-bg tone-success-bd',
    '?': 'tone-success-fg tone-success-bg tone-success-bd'
  }[code] || 'tone-neutral-fg tone-neutral-bg tone-neutral-bd';

  const displayCode = code === '?' ? 'U' : code;

  return `
    <div class="git-file-row group flex items-center justify-between px-2.5 py-1 hover:bg-[var(--bg-hover)] cursor-pointer text-xs" 
         data-file-path="${escapeHtml(file.path)}" 
         data-is-staged="${isStaged ? 'true' : 'false'}">
      
      <!-- Dateiname & Pfad -->
      <div class="flex items-center space-x-2 min-w-0 flex-1 pr-2">
        <span class="w-4 h-4 rounded flex items-center justify-center font-mono text-[10px] font-bold border shrink-0 ${codeColor}">
          ${escapeHtml(displayCode)}
        </span>
        <span class="truncate font-medium text-[11px] text-[var(--text-main)]" title="${escapeHtml(file.path)}">
          ${escapeHtml(file.file_name)}
        </span>
        ${file.folder_path && file.folder_path !== '/' ? `
          <span class="text-[10px] text-[var(--text-subtle)] truncate font-mono">
            ${escapeHtml(file.folder_path)}
          </span>
        ` : ''}
      </div>

      <!-- Hover Aktionen -->
      <div class="flex items-center space-x-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" onclick="event.stopPropagation()">
        <!-- Diff Ansehen -->
        <button class="btn btn-icon p-1 hover-tone-primary-fg btn-view-diff" 
                data-file-path="${escapeHtml(file.path)}" 
                data-is-staged="${isStaged ? 'true' : 'false'}" 
                title="Änderungen vergleichen (Diff ansehen)">
          <i data-lucide="git-compare" class="w-3.5 h-3.5"></i>
        </button>

        ${isStaged ? `
          <!-- Unstage File -->
          <button class="btn btn-icon p-1 hover-tone-warning-fg btn-unstage-file" 
                  data-file-path="${escapeHtml(file.path)}" 
                  title="Bereitstellung aufheben (-)">
            <i data-lucide="minus" class="w-3.5 h-3.5"></i>
          </button>
        ` : `
          <!-- Discard Changes -->
          <button class="btn btn-icon p-1 hover-tone-danger-fg btn-discard-file" 
                  data-file-path="${escapeHtml(file.path)}" 
                  title="Änderungen verwerfen">
            <i data-lucide="undo-2" class="w-3.5 h-3.5"></i>
          </button>
          <!-- Stage File -->
          <button class="btn btn-icon p-1 hover-tone-success-fg btn-stage-file" 
                  data-file-path="${escapeHtml(file.path)}" 
                  title="Änderungen bereitstellen (+)">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
          </button>
        `}
      </div>
    </div>
  `;
}
