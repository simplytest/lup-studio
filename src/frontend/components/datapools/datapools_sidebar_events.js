export const datapoolsSidebarEventsMixin = {
  _bindSidebarEvents() {
    if (!this.sidebarContainer) return;

    // Instanz-Umschalter
    const instSelect = this.sidebarContainer.querySelector('#select-active-redis-instance');
    if (instSelect) {
      instSelect.addEventListener('change', (e) => {
        this.selectedInstanceId = e.target.value;
        this.renderSidebar();
      });
    }

    // Suchfeld
    const searchInput = this.sidebarContainer.querySelector('#input-search-datapools');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value;
        this.renderSidebar();
      });
    }

    // Pool Schritte ein-/ausklappen
    this.sidebarContainer.querySelectorAll('.btn-toggle-pool-steps').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const poolId = String(btn.getAttribute('data-pool-id'));
        if (this.expandedPoolIds.has(poolId)) {
          this.expandedPoolIds.delete(poolId);
        } else {
          this.expandedPoolIds.add(poolId);
        }
        this.renderSidebar();
        this.refreshIcons();
      });
    });

    // Recipe Schritte ein-/ausklappen
    this.sidebarContainer.querySelectorAll('.btn-toggle-recipe-steps').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const poolId = String(btn.getAttribute('data-pool-id'));
        if (this.expandedPoolIds.has(poolId)) {
          this.expandedPoolIds.delete(poolId);
        } else {
          this.expandedPoolIds.add(poolId);
        }
        this.renderSidebar();
        this.refreshIcons();
      });
    });

    // Pool-Auswahl im Baum
    this.sidebarContainer.querySelectorAll('.tree-pool-item').forEach(el => {
      el.addEventListener('click', async (e) => {
        if (e.target.closest('button')) return;
        const poolId = el.getAttribute('data-pool-id');
        this.selectedPoolId = poolId;
        this.expandedPoolIds.add(String(poolId));
        this.page = 1;
        this.activeColumnName = null;
        this.isLoading = true;
        this.renderMain();
        await this.loadGridData();
        this.isLoading = false;
        this.render();
      });
    });

    // Subnodes / Rezeptschritte Klick
    this.sidebarContainer.querySelectorAll('.tree-step-item').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const poolId = el.getAttribute('data-pool-id');
        const stepId = el.getAttribute('data-step-id');
        this.selectedStepId = stepId;
        this.openStepDetail(poolId, stepId, false);
      });
    });

    // Einzelschritt sofort ausführen
    this.sidebarContainer.querySelectorAll('.btn-run-single-step').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const poolId = btn.getAttribute('data-pool-id');
        const stepId = btn.getAttribute('data-step-id');
        await this.runRecipeStep(poolId, stepId);
      });
    });

    // Archivierten Rezept-Schritt inspizieren
    this.sidebarContainer.querySelectorAll('.tree-recipe-step').forEach(el => {
      el.addEventListener('click', (e) => {
        const poolId = el.getAttribute('data-pool-id');
        const stepId = el.getAttribute('data-step-id');
        this.openStepDetail(poolId, stepId, true);
      });
    });

    // Rebuild Button
    this.sidebarContainer.querySelectorAll('.btn-rebuild-pool').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const poolId = btn.getAttribute('data-pool-id');
        await this.rebuildPool(poolId);
      });
    });

    // Archivierten Bauplan endgültig löschen
    this.sidebarContainer.querySelectorAll('.btn-delete-recipe-permanent').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const poolId = btn.getAttribute('data-pool-id');
        await this.deleteRecipePermanent(poolId);
      });
    });

    // Gesamte Historie leeren
    const clearHistoryBtn = this.sidebarContainer.querySelector('#btn-clear-recipe-history');
    if (clearHistoryBtn) {
      clearHistoryBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await this.clearRecipeHistory();
      });
    }

    // Tabelle löschen (aus dem Baum heraus)
    this.sidebarContainer.querySelectorAll('.btn-tree-delete-pool').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const poolId = btn.getAttribute('data-pool-id');
        await this.deletePool(poolId);
      });
    });

    // Button: Neuer Pool
    const createPoolBtn = this.sidebarContainer.querySelector('#btn-open-create-pool-modal');
    if (createPoolBtn) {
      createPoolBtn.addEventListener('click', () => this.openCreatePoolModal());
    }

    // Button: Global Import
    const globalImportBtn = this.sidebarContainer.querySelector('#btn-open-global-import-modal');
    if (globalImportBtn) {
      globalImportBtn.addEventListener('click', () => {
        const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
        this.openImportModal(pool);
      });
    }

    // Tree Pool Umbenennen Button
    this.sidebarContainer.querySelectorAll('.btn-tree-rename-pool').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const poolId = btn.getAttribute('data-pool-id');
        this.openRenamePoolModal(poolId);
      });
    });

    // Button: SQL Import (In-Place Wizard)
    const sqlImportBtn = this.sidebarContainer.querySelector('#btn-open-sql-import-modal');
    if (sqlImportBtn) {
      sqlImportBtn.addEventListener('click', () => this.openSqlWizard());
    }

    // Button: DB-Verbindungen (Connect Strings im Wizard)
    const connBtn = this.sidebarContainer.querySelector('#btn-open-connections-modal');
    if (connBtn) {
      connBtn.addEventListener('click', async () => {
        await this.openSqlWizard();
        this.wizardState.connMode = 'saved';
        const currentPool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
        this.renderSqlWizard(currentPool);
      });
    }

    // Button: Full Backup
    const backupBtn = this.sidebarContainer.querySelector('#btn-export-full-backup');
    if (backupBtn) {
      backupBtn.addEventListener('click', () => this.downloadFullBackup());
    }

    // Sidebar Splitter Resize (User Rule 4)
    const splitter = this.sidebarContainer.querySelector('#datapools-sidebar-splitter');
    if (splitter) {
      let isDragging = false;
      splitter.addEventListener('mousedown', () => {
        isDragging = true;
        document.body.style.cursor = 'col-resize';
      });

      window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const newWidth = Math.max(220, Math.min(500, e.clientX - 48)); // 48px Activity Bar
        this.sidebarWidth = newWidth;
        const root = this.sidebarContainer.querySelector('#datapools-sidebar-root');
        if (root) root.style.width = `${newWidth}px`;
      });

      window.addEventListener('mouseup', () => {
        if (isDragging) {
          isDragging = false;
          document.body.style.cursor = '';
        }
      });
    }
  }
};
