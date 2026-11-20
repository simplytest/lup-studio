/**
 * git_sidebar.js
 * Controller für die VS-Code-Style Git-Quellcodeverwaltung.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (AGENTS.md Regel 1).
 *
 * Beachtet strikt AGENTS.md Regel 4 (Styleguide):
 *   - Strikte 4-Bereiche-Architektur
 *   - Dunklere neutrale Header
 *   - Dynamischer Sidebar-Splitter mit Drag & Drop
 *   - Vollständige Git-Funktionen: Staging, Unstaging, Discard, Commit, Branches (Create, Checkout, Merge, Delete),
 *     Stashes (Push, Pop, Apply, Drop, Clear, Diff-Details)
 */

import { renderGitSidebarTemplate } from './git_sidebar.template.js';

export class GitSidebar {
  constructor(options = {}) {
    this.onSelectDiff = options.onSelectDiff || null;
    this.onOpenGitLog = options.onOpenGitLog || null;
    this.onBranchChanged = options.onBranchChanged || null;
    this.onStatusChanged = options.onStatusChanged || null;
    this.onBackToStands = options.onBackToStands || null;

    this.container = null;
    this.activeProject = null;

    // State
    this.branch = 'main';
    this.tracking = null;
    this.isClean = true;
    this.staged = [];
    this.unstaged = [];
    this.stashes = [];
    this.branches = [];
    this.lastCommit = null;

    this.commitMessage = '';
    this.isAmend = false;
    this.isLoading = false;
    this.error = null;

    // Sektionen standardmäßig aufgeklappt, damit Branches & Stashes sofort sichtbar sind
    this.collapsedSections = {
      staged: false,
      unstaged: false,
      branches: false,
      stashes: false
    };

    this.showNewBranchInput = false;
    this.showNewStashInput = false;
    this.showMoreMenu = false;
    this.selectedStashDetails = null;

    // Breite aus localStorage laden
    const savedWidth = localStorage.getItem('luprunner_git_sidebar_width');
    this.sidebarWidth = savedWidth ? parseInt(savedWidth, 10) : 320;
    this.isDraggingSplitter = false;
  }

  mount(container) {
    this.container = container;
    this.render();
  }

  setProject(project) {
    this.activeProject = project;
    this.error = null;
    this.selectedStashDetails = null;
    if (this.activeProject) {
      this.refreshStatus();
    } else {
      this.render();
    }
  }

  _getHeaders() {
    const token = localStorage.getItem('luprunner_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async refreshStatus() {
    if (!this.activeProject) return;

    this.isLoading = true;
    this.error = null;
    this.render();

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/status`, {
        method: 'GET',
        headers: this._getHeaders()
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || 'Fehler beim Laden des Git-Status.';
      } else {
        const data = await res.json();
        this.branch = data.branch || 'main';
        this.tracking = data.tracking || null;
        this.isClean = data.is_clean;
        this.staged = data.staged || [];
        this.unstaged = data.unstaged || [];
        this.stashes = data.stashes || [];
        this.branches = data.branches || [];
        this.lastCommit = data.last_commit || null;

        if (typeof this.onBranchChanged === 'function') {
          try {
            this.onBranchChanged(this.branch);
          } catch (callbackErr) {
            console.warn('GitSidebar onBranchChanged callback error:', callbackErr);
          }
        }

        if (typeof this.onStatusChanged === 'function') {
          try {
            this.onStatusChanged({
              branch: this.branch,
              tracking: this.tracking,
              staged: this.staged,
              unstaged: this.unstaged,
              isClean: this.isClean,
              totalCount: (this.staged.length + this.unstaged.length)
            });
          } catch (statusErr) {
            console.warn('GitSidebar onStatusChanged callback error:', statusErr);
          }
        }
      }
    } catch (e) {
      this.error = `Verbindungsfehler: ${e.message}`;
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  async stageFile(path) {
    if (!this.activeProject || !path) return;
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/stage`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ paths: [path] })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || 'Fehler beim Stagen.';
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async stageAll() {
    if (!this.activeProject) return;
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/stage`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ paths: ['*'] })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || 'Fehler beim Stagen aller Dateien.';
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async unstageFile(path) {
    if (!this.activeProject || !path) return;
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/unstage`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ paths: [path] })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || 'Fehler beim Aufheben der Bereitstellung.';
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async unstageAll() {
    if (!this.activeProject) return;
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/unstage`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ paths: ['*'] })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || 'Fehler beim Zurücksetzen.';
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async discardFile(path) {
    if (!this.activeProject || !path) return;
    const ok = window.confirm(`Möchtest du alle Änderungen an "${path}" wirklich unwiderruflich verwerfen?`);
    if (!ok) return;

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/discard`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ paths: [path] })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || 'Fehler beim Verwerfen.';
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async discardAll() {
    if (!this.activeProject || this.unstaged.length === 0) return;
    const ok = window.confirm(`Möchtest du wirklich alle ${this.unstaged.length} ungespeicherten Änderungen unwiderruflich verwerfen?`);
    if (!ok) return;

    try {
      const paths = this.unstaged.map(f => f.path);
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/discard`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ paths })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || 'Fehler beim Verwerfen.';
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async commit() {
    if (!this.activeProject) return;
    const msg = (this.commitMessage || '').trim();
    if (!msg) {
      this.error = 'Bitte gib eine Commit-Nachricht ein.';
      this.render();
      const input = this.container?.querySelector('#git-commit-msg');
      if (input) input.focus();
      return;
    }

    const hasStaged = this.staged.length > 0;
    const hasUnstaged = this.unstaged.length > 0;

    if (!hasStaged && !hasUnstaged && !this.isAmend) {
      this.error = 'Keine Änderungen zum Festschreiben vorhanden.';
      this.render();
      return;
    }

    this.isLoading = true;
    this.error = null;
    this.render();

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/commit`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({
          message: msg,
          amend: this.isAmend,
          stage_all: !hasStaged && hasUnstaged
        })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || 'Fehler beim Festschreiben des Commits.';
      } else {
        this.commitMessage = '';
        this.isAmend = false;
        if (window.luprunnerNotify) {
          window.luprunnerNotify('Commit erfolgreich festgeschrieben!', 'success', 2000);
        }
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.isLoading = false;
      this.render();
    }
  }

  async createBranch(name, checkout = true) {
    if (!this.activeProject || !name) return;
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/branches`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ name, checkout })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || 'Fehler beim Erstellen des Branches.';
      } else {
        this.showNewBranchInput = false;
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`Branch '${name}' erfolgreich erstellt${checkout ? ' und gewechselt' : ''}!`, 'success', 2000);
        }
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async checkoutBranch(name) {
    if (!this.activeProject || !name) return;
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/branches/checkout`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ name })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || `Fehler beim Wechseln zu Branch '${name}'.`;
      } else {
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`Zu Branch '${name}' gewechselt`, 'info', 2000);
        }
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async deleteBranch(name) {
    if (!this.activeProject || !name) return;
    const ok = window.confirm(`Möchtest du den Branch '${name}' wirklich löschen?`);
    if (!ok) return;

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/branches/${encodeURIComponent(name)}?force=true`, {
        method: 'DELETE',
        headers: this._getHeaders()
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || `Fehler beim Löschen von '${name}'.`;
      } else {
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`Branch '${name}' gelöscht`, 'info', 2000);
        }
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async mergeBranch(name) {
    if (!this.activeProject || !name) return;
    const ok = window.confirm(`Möchtest du Branch '${name}' wirklich in den aktuellen Branch '${this.branch}' mergen?`);
    if (!ok) return;

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/branches/merge`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ branch: name })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || `Fehler beim Zusammenführen von '${name}'.`;
      } else {
        if (window.luprunnerNotify) {
          window.luprunnerNotify(`Branch '${name}' erfolgreich in '${this.branch}' zusammengeführt!`, 'success', 2500);
        }
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  async viewStashDetails(index) {
    if (!this.activeProject) return;
    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/stash/${index}`, {
        method: 'GET',
        headers: this._getHeaders()
      });
      if (res.ok) {
        this.selectedStashDetails = await res.json();
        this.render();
      }
    } catch (e) {
      console.warn('Fehler beim Laden der Stash-Details:', e);
    }
  }

  async handleStashAction(action, index = 0, message = '') {
    if (!this.activeProject) return;

    if (action === 'diff') {
      await this.viewStashDetails(index);
      return;
    }

    if (action === 'clear') {
      const ok = window.confirm('Möchtest du wirklich alle gespeicherten Stashes unwiderruflich löschen?');
      if (!ok) return;
    } else if (action === 'drop') {
      const ok = window.confirm(`Stash@{${index}} wirklich löschen?`);
      if (!ok) return;
    }

    try {
      const res = await fetch(`/api/v1/projects/${this.activeProject.id}/git/stash`, {
        method: 'POST',
        headers: this._getHeaders(),
        body: JSON.stringify({ action, index, message })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
        this.error = err.detail || `Fehler bei Stash-Aktion '${action}'.`;
      } else {
        this.showNewStashInput = false;
        this.selectedStashDetails = null;
        const actionLabels = {
          create: 'Stash erfolgreich gesichert',
          push: 'Stash erfolgreich gesichert',
          pop: 'Stash angewendet & entfernt (Pop)',
          apply: 'Stash angewendet (Apply)',
          drop: 'Stash gelöscht',
          clear: 'Alle Stashes gelöscht'
        };
        if (window.luprunnerNotify) {
          window.luprunnerNotify(actionLabels[action] || `Stash-Aktion '${action}' ausgeführt`, 'success', 2000);
        }
      }
      await this.refreshStatus();
    } catch (e) {
      this.error = e.message;
      this.render();
    }
  }

  render() {
    if (!this.container) return;

    // Aktuellen Text aus Textarea sichern falls vorhanden
    const textareaEl = this.container.querySelector('#git-commit-msg');
    if (textareaEl) {
      this.commitMessage = textareaEl.value;
    }

    this.container.innerHTML = renderGitSidebarTemplate({
      branch: this.branch,
      tracking: this.tracking,
      isClean: this.isClean,
      staged: this.staged,
      unstaged: this.unstaged,
      stashes: this.stashes,
      branches: this.branches,
      lastCommit: this.lastCommit,
      commitMessage: this.commitMessage,
      isAmend: this.isAmend,
      isLoading: this.isLoading,
      error: this.error,
      collapsedSections: this.collapsedSections,
      showNewBranchInput: this.showNewBranchInput,
      showNewStashInput: this.showNewStashInput,
      showMoreMenu: this.showMoreMenu,
      selectedStashDetails: this.selectedStashDetails,
      sidebarWidth: this.sidebarWidth,
      showBackToStands: typeof this.onBackToStands === 'function'
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
    this.initSplitter();
  }

  bindEvents() {
    if (!this.container) return;

    // 1. Refresh
    const btnRefresh = this.container.querySelector('#btn-git-refresh');
    if (btnRefresh) {
      btnRefresh.onclick = () => this.refreshStatus();
    }

    // 1b. Zurück zur Stände-Übersicht (Expertenmodus verlassen)
    const btnBack = this.container.querySelector('#btn-git-back-to-stands');
    if (btnBack && typeof this.onBackToStands === 'function') {
      btnBack.onclick = () => this.onBackToStands();
    }

    // 2. Git Log unten öffnen
    const btnOpenLog = this.container.querySelector('#btn-git-open-log');
    if (btnOpenLog) {
      btnOpenLog.onclick = () => {
        if (this.onOpenGitLog) {
          this.onOpenGitLog();
        }
      };
    }

    // 3. Top Header: Neuer Branch Schnell-Button
    const btnTopNewBranch = this.container.querySelector('#btn-git-top-new-branch');
    if (btnTopNewBranch) {
      btnTopNewBranch.onclick = () => {
        this.collapsedSections.branches = false;
        this.showNewBranchInput = true;
        this.render();
        const input = this.container.querySelector('#git-new-branch-name');
        if (input) input.focus();
      };
    }

    // 4. Top Header: Stash Pop Schnell-Button
    const btnTopStashPop = this.container.querySelector('#btn-git-top-stash-pop');
    if (btnTopStashPop) {
      btnTopStashPop.onclick = () => this.handleStashAction('pop', 0);
    }

    // 5. Top Header: Schnell-Stash (Put)
    const btnStashQuick = this.container.querySelector('#btn-git-stash-quick');
    if (btnStashQuick) {
      btnStashQuick.onclick = () => {
        this.collapsedSections.stashes = false;
        this.showNewStashInput = true;
        this.render();
        const input = this.container.querySelector('#git-new-stash-msg');
        if (input) input.focus();
      };
    }

    // 6. Top Header: Mehr Aktionen Menü
    const btnMoreMenu = this.container.querySelector('#btn-git-more-menu');
    if (btnMoreMenu) {
      btnMoreMenu.onclick = (e) => {
        e.stopPropagation();
        this.showMoreMenu = !this.showMoreMenu;
        this.render();
      };
    }

    // Dropdown Aktionen
    this.container.querySelectorAll('[data-menu-action]').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = item.getAttribute('data-menu-action');
        this.showMoreMenu = false;

        if (action === 'stash-create') {
          this.collapsedSections.stashes = false;
          this.showNewStashInput = true;
          this.render();
        } else if (action === 'stash-pop') {
          this.handleStashAction('pop', 0);
        } else if (action === 'stash-clear') {
          this.handleStashAction('clear');
        } else if (action === 'new-branch') {
          this.collapsedSections.branches = false;
          this.showNewBranchInput = true;
          this.render();
        } else if (action === 'show-branches') {
          this.collapsedSections.branches = false;
          this.render();
        } else if (action === 'open-log') {
          if (this.onOpenGitLog) this.onOpenGitLog();
        }
      });
    });

    // Klick außerhalb schließt Mehr-Menü
    if (this.showMoreMenu) {
      const closeMenuHandler = (e) => {
        if (!e.target.closest('#git-more-dropdown') && !e.target.closest('#btn-git-more-menu')) {
          this.showMoreMenu = false;
          this.render();
          document.removeEventListener('click', closeMenuHandler);
        }
      };
      setTimeout(() => document.addEventListener('click', closeMenuHandler), 10);
    }

    // 7. Branch Leiste Buttons
    const btnBarNewBranch = this.container.querySelector('#btn-git-bar-new-branch');
    if (btnBarNewBranch) {
      btnBarNewBranch.onclick = () => {
        this.collapsedSections.branches = false;
        this.showNewBranchInput = true;
        this.render();
        const input = this.container.querySelector('#git-new-branch-name');
        if (input) input.focus();
      };
    }

    const btnBarStashPush = this.container.querySelector('#btn-bar-stash-push');
    if (btnBarStashPush) {
      btnBarStashPush.onclick = () => {
        this.collapsedSections.stashes = false;
        this.showNewStashInput = true;
        this.render();
        const input = this.container.querySelector('#git-new-stash-msg');
        if (input) input.focus();
      };
    }

    const btnBarStashPop = this.container.querySelector('#btn-bar-stash-pop');
    if (btnBarStashPop) {
      btnBarStashPop.onclick = () => this.handleStashAction('pop', 0);
    }

    // 8. Branch Selector Click
    const btnBranchSelector = this.container.querySelector('#btn-git-branch-selector');
    if (btnBranchSelector) {
      btnBranchSelector.onclick = () => {
        this.collapsedSections.branches = false;
        this.render();
      };
    }

    // 9. Commit Message & Amend
    const commitMsgEl = this.container.querySelector('#git-commit-msg');
    if (commitMsgEl) {
      commitMsgEl.addEventListener('input', (e) => {
        this.commitMessage = e.target.value;
      });
      commitMsgEl.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          this.commit();
        }
      });
    }

    const amendChk = this.container.querySelector('#git-commit-amend-chk');
    if (amendChk) {
      amendChk.addEventListener('change', (e) => {
        this.isAmend = e.target.checked;
      });
    }

    const btnCommit = this.container.querySelector('#btn-git-commit');
    if (btnCommit) {
      btnCommit.onclick = () => this.commit();
    }

    // 10. Accordion Sektionen Toggle
    this.container.querySelectorAll('[data-section-toggle]').forEach(header => {
      header.addEventListener('click', () => {
        const sec = header.getAttribute('data-section-toggle');
        if (sec && this.collapsedSections.hasOwnProperty(sec)) {
          this.collapsedSections[sec] = !this.collapsedSections[sec];
          this.render();
        }
      });
    });

    // 11. Staged / Unstaged Batch Aktionen
    const btnUnstageAll = this.container.querySelector('#btn-git-unstage-all');
    if (btnUnstageAll) {
      btnUnstageAll.onclick = (e) => {
        e.stopPropagation();
        this.unstageAll();
      };
    }

    const btnStageAll = this.container.querySelector('#btn-git-stage-all');
    if (btnStageAll) {
      btnStageAll.onclick = (e) => {
        e.stopPropagation();
        this.stageAll();
      };
    }

    const btnDiscardAll = this.container.querySelector('#btn-git-discard-all');
    if (btnDiscardAll) {
      btnDiscardAll.onclick = (e) => {
        e.stopPropagation();
        this.discardAll();
      };
    }

    // 12. File Rows & Hover Buttons
    this.container.querySelectorAll('.git-file-row').forEach(row => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const filePath = row.getAttribute('data-file-path');
        const isStaged = row.getAttribute('data-is-staged') === 'true';
        if (filePath && this.onSelectDiff) {
          this.onSelectDiff({ path: filePath, staged: isStaged });
        }
      });
    });

    this.container.querySelectorAll('.btn-view-diff').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const filePath = btn.getAttribute('data-file-path');
        const isStaged = btn.getAttribute('data-is-staged') === 'true';
        if (filePath && this.onSelectDiff) {
          this.onSelectDiff({ path: filePath, staged: isStaged });
        }
      });
    });

    this.container.querySelectorAll('.btn-stage-file').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const filePath = btn.getAttribute('data-file-path');
        if (filePath) this.stageFile(filePath);
      });
    });

    this.container.querySelectorAll('.btn-unstage-file').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const filePath = btn.getAttribute('data-file-path');
        if (filePath) this.unstageFile(filePath);
      });
    });

    this.container.querySelectorAll('.btn-discard-file').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const filePath = btn.getAttribute('data-file-path');
        if (filePath) this.discardFile(filePath);
      });
    });

    // 13. Neuer Branch Formular
    const btnShowNewBranch = this.container.querySelector('#btn-git-show-new-branch');
    if (btnShowNewBranch) {
      btnShowNewBranch.onclick = (e) => {
        e.stopPropagation();
        this.collapsedSections.branches = false;
        this.showNewBranchInput = true;
        this.render();
      };
    }

    const btnCancelNewBranch = this.container.querySelector('#btn-cancel-new-branch');
    if (btnCancelNewBranch) {
      btnCancelNewBranch.onclick = () => {
        this.showNewBranchInput = false;
        this.render();
      };
    }

    const btnCreateNewBranch = this.container.querySelector('#btn-create-new-branch');
    const newBranchInput = this.container.querySelector('#git-new-branch-name');
    const newBranchCheckoutChk = this.container.querySelector('#git-new-branch-checkout');
    if (btnCreateNewBranch && newBranchInput) {
      const handleCreate = () => {
        const val = (newBranchInput.value || '').trim();
        const checkout = newBranchCheckoutChk ? newBranchCheckoutChk.checked : true;
        if (val) this.createBranch(val, checkout);
      };
      btnCreateNewBranch.onclick = handleCreate;
      newBranchInput.onkeydown = (e) => {
        if (e.key === 'Enter') handleCreate();
        if (e.key === 'Escape') {
          this.showNewBranchInput = false;
          this.render();
        }
      };
    }

    // Branch Items (Checkout / Merge / Delete)
    this.container.querySelectorAll('.git-branch-item').forEach(item => {
      item.addEventListener('click', () => {
        const bName = item.getAttribute('data-branch-name');
        if (bName && bName !== this.branch) {
          this.checkoutBranch(bName);
        }
      });
    });

    this.container.querySelectorAll('.btn-branch-checkout').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const bName = btn.getAttribute('data-branch');
        if (bName) this.checkoutBranch(bName);
      });
    });

    this.container.querySelectorAll('.btn-branch-merge').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const bName = btn.getAttribute('data-branch');
        if (bName) this.mergeBranch(bName);
      });
    });

    this.container.querySelectorAll('.btn-branch-delete').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const bName = btn.getAttribute('data-branch');
        if (bName) this.deleteBranch(bName);
      });
    });

    // 14. Stash Sektion Header Aktionen (Pop & Clear)
    const btnHeaderStashPop = this.container.querySelector('#btn-git-header-stash-pop');
    if (btnHeaderStashPop) {
      btnHeaderStashPop.onclick = (e) => {
        e.stopPropagation();
        this.handleStashAction('pop', 0);
      };
    }

    const btnHeaderStashClear = this.container.querySelector('#btn-git-header-stash-clear');
    if (btnHeaderStashClear) {
      btnHeaderStashClear.onclick = (e) => {
        e.stopPropagation();
        this.handleStashAction('clear');
      };
    }

    // Neuer Stash Formular
    const btnShowNewStash = this.container.querySelector('#btn-git-show-new-stash');
    if (btnShowNewStash) {
      btnShowNewStash.onclick = (e) => {
        e.stopPropagation();
        this.collapsedSections.stashes = false;
        this.showNewStashInput = true;
        this.render();
      };
    }

    const btnCancelNewStash = this.container.querySelector('#btn-cancel-new-stash');
    if (btnCancelNewStash) {
      btnCancelNewStash.onclick = () => {
        this.showNewStashInput = false;
        this.render();
      };
    }

    const btnCreateNewStash = this.container.querySelector('#btn-create-new-stash');
    const newStashInput = this.container.querySelector('#git-new-stash-msg');
    if (btnCreateNewStash && newStashInput) {
      const handleStashCreate = () => {
        const val = (newStashInput.value || '').trim();
        this.handleStashAction('create', 0, val || 'WIP Stash');
      };
      btnCreateNewStash.onclick = handleStashCreate;
      newStashInput.onkeydown = (e) => {
        if (e.key === 'Enter') handleStashCreate();
        if (e.key === 'Escape') {
          this.showNewStashInput = false;
          this.render();
        }
      };
    }

    // Stash Action Buttons (Pop, Apply, Diff, Drop)
    this.container.querySelectorAll('.btn-stash-action').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = btn.getAttribute('data-action');
        const idx = parseInt(btn.getAttribute('data-stash-index') || '0', 10);
        if (action) {
          this.handleStashAction(action, idx);
        }
      });
    });

    // Stash Details Drawer schließen
    const btnCloseStashDetails = this.container.querySelector('#btn-close-stash-details');
    if (btnCloseStashDetails) {
      btnCloseStashDetails.onclick = () => {
        this.selectedStashDetails = null;
        this.render();
      };
    }
  }

  initSplitter() {
    const splitter = this.container?.querySelector('#git-sidebar-splitter');
    const wrap = this.container?.querySelector('#git-sidebar-wrap');
    if (!splitter || !wrap) return;

    let startX = 0;
    let startWidth = 0;

    const onMouseMove = (e) => {
      if (!this.isDraggingSplitter) return;
      const dx = e.clientX - startX;
      let newWidth = startWidth + dx;
      if (newWidth < 250) newWidth = 250;
      if (newWidth > 650) newWidth = 650;
      this.sidebarWidth = newWidth;
      wrap.style.width = `${newWidth}px`;
    };

    const onMouseUp = () => {
      if (!this.isDraggingSplitter) return;
      this.isDraggingSplitter = false;
      document.body.classList.remove('select-none');
      document.body.style.cursor = '';
      localStorage.setItem('luprunner_git_sidebar_width', String(this.sidebarWidth));
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    splitter.onmousedown = (e) => {
      e.preventDefault();
      this.isDraggingSplitter = true;
      startX = e.clientX;
      startWidth = wrap.getBoundingClientRect().width;
      document.body.classList.add('select-none');
      document.body.style.cursor = 'col-resize';
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    };
  }
}
