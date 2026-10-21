/**
 * datapools_view.js
 * Controller für das Testdaten-Management (TDM) mit Redis.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (User Rule 1).
 * 
 * Beachtet strikt User Rule 4 (Styleguide):
 *   - 4-Bereiche-Architektur (Tree links, Data Grid Mitte, Inspector rechts, Log unten)
 *   - Dynamische Splitter (Sidebar-Splitter und Inspector-Splitter)
 *   - Minimalismus & hoher barrierefreier Kontrast
 */

import {
  renderDatapoolsSidebarTemplate,
  renderDatapoolsMainTemplate,
  renderCreatePoolModalTemplate,
  renderInsertAdjacentColumnModalTemplate,
  renderRenameColumnModalTemplate,
  renderImportCsvModalTemplate,
  renderTestLogicalRowModalTemplate,
  renderCodeSnippetModalTemplate,
  renderK6SnippetModalTemplate,
  renderRenamePoolModalTemplate,
  renderDbConnectionsModalTemplate,
  renderSqlQueryModalTemplate,
  renderDatapoolsSqlWizardTemplate,
  renderLuaLibraryModalTemplate,
  renderLuaLibraryViewTemplate,
  renderLuaTestResultTemplate,
  renderRecipeStepDetailModalTemplate,
  LUA_BOILERPLATES
} from './datapools_view.template.js';

export class DatapoolsView {
  constructor() {
    this.sidebarContainer = null;
    this.mainContainer = null;
    this.modalContainer = null;
    this.sqlMonacoInstance = null;
    this.luaMonacoInstance = null;
    this.luaSearchQuery = '';

    this.instances = [];
    this.pools = [];
    this.recipes = [];
    this.expandedPoolIds = new Set();
    this.selectedStepId = null;
    this.selectedPoolId = null;
    this.selectedInstanceId = null;

    // Grid State
    this.gridData = null; // { columns: [], rows: [], total_rows, page, page_size, total_pages }
    this.page = 1;
    this.pageSize = 50;

    // UI & Splitter State
    this.searchQuery = '';
    this.sidebarWidth = 280;
    this.inspectorWidth = 320;
    this.isInspectorOpen = true;
    this.activeColumnName = null;

    this.isLoading = false;
    this.currentUser = null;

    // In-Place View State (Modalfrei)
    this.activeMainView = 'grid'; // 'grid' oder 'sql_wizard'
    this.isEditingName = false;

    // DB Verbindungen & SQL Studio State
    this.dbConnections = [];
    this.wizardState = {
      selectedConnectionId: null,
      schemas: {},
      loadingSchemas: {},
      schemaErrors: {},
      expandedTables: true,
      expandedViews: true,
      sqlQuery: '',
      previewData: null,
      isPreviewLoading: false,
      targetMode: 'current',
      writeMode: 'append',
      newPoolName: '',
      isImporting: false
    };

    // Lua Script Bibliothek State
    this.luaScripts = [];
    this.activeLuaScriptId = null;
    this.isNewLuaScript = false;
    this.luaTestResult = null;
    this.activeLuaCategory = 'Alle';
  }

  mount(mainContainer, sidebarContainer) {
    this.mainContainer = mainContainer;
    this.sidebarContainer = sidebarContainer;
    this._ensureModalContainer();
    this.loadData();
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  _ensureModalContainer() {
    let el = document.getElementById('datapools-modal-container');
    if (!el) {
      el = document.createElement('div');
      el.id = 'datapools-modal-container';
      document.body.appendChild(el);
    }
    this.modalContainer = el;
  }

  async loadData() {
    this.isLoading = true;
    try {
      // 1. Instanzen, Pools, Rezepte (Historie) & Lua-Skripte laden
      const [instRes, poolsRes, luaRes, recipesRes] = await Promise.all([
        fetch('/api/v1/tdm/instances'),
        fetch('/api/v1/tdm/pools'),
        fetch('/api/v1/tdm/lua-scripts'),
        fetch('/api/v1/tdm/recipes')
      ]);

      if (instRes.ok) this.instances = await instRes.json();
      if (poolsRes.ok) this.pools = await poolsRes.json();
      if (luaRes.ok) this.luaScripts = await luaRes.json();
      if (recipesRes && recipesRes.ok) this.recipes = await recipesRes.json();

      if (!this.selectedInstanceId && this.instances.length > 0) {
        const def = this.instances.find(i => i.is_default) || this.instances[0];
        this.selectedInstanceId = def.id;
      }

      if (!this.selectedPoolId && this.pools.length > 0) {
        this.selectedPoolId = this.pools[0].id;
      }

      if (this.selectedPoolId) {
        this.expandedPoolIds.add(String(this.selectedPoolId));
        await this.loadGridData();
      }
    } catch (err) {
      console.error('[TDM] Fehler beim Laden:', err);
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  async loadGridData() {
    if (!this.selectedPoolId) {
      this.gridData = null;
      return;
    }

    try {
      const res = await fetch(`/api/v1/tdm/pools/${this.selectedPoolId}/grid?page=${this.page}&page_size=${this.pageSize}`);
      if (res.ok) {
        this.gridData = await res.json();
        const cols = this.gridData.columns || [];
        if (!this.activeColumnName && cols.length > 0) {
          this.activeColumnName = cols[0].column_name;
        }
      } else {
        this.gridData = null;
      }
    } catch (err) {
      console.error('[TDM] Fehler beim Laden des Grids:', err);
      this.gridData = null;
    }
  }

  render() {
    this.renderSidebar();
    this.renderMain();
    this.refreshIcons();
  }

  renderSidebar() {
    if (!this.sidebarContainer) return;
    this.sidebarContainer.innerHTML = renderDatapoolsSidebarTemplate({
      instances: this.instances,
      pools: this.pools,
      recipes: this.recipes,
      selectedPoolId: this.selectedPoolId,
      selectedInstanceId: this.selectedInstanceId,
      selectedStepId: this.selectedStepId,
      searchQuery: this.searchQuery,
      sidebarWidth: this.sidebarWidth,
      expandedPoolIds: this.expandedPoolIds
    });

    this._bindSidebarEvents();
  }

  renderMain() {
    if (!this.mainContainer) return;
    const currentPool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;

    if (this.activeMainView === 'sql_wizard') {
      this.renderSqlWizard(currentPool);
      return;
    }

    if (this.activeMainView === 'lua_library') {
      this.renderLuaLibraryView(currentPool);
      return;
    }

    this.mainContainer.innerHTML = renderDatapoolsMainTemplate({
      pool: currentPool,
      gridData: this.gridData,
      isLoading: this.isLoading,
      isInspectorOpen: this.isInspectorOpen,
      inspectorWidth: this.inspectorWidth,
      activeColumnName: this.activeColumnName,
      isEditingName: this.isEditingName,
      luaScripts: this.luaScripts || []
    });

    this._bindMainEvents(currentPool);
  }

  refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  // ==========================================
  // EVENT BINDINGS
  // ==========================================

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

  _bindMainEvents(currentPool = null) {
    if (!this.mainContainer) return;

    // Header: Tabelle inline umbenennen
    const renameHeaderBtn = this.mainContainer.querySelector('#btn-rename-pool-header');
    if (renameHeaderBtn) {
      renameHeaderBtn.addEventListener('click', () => {
        this.isEditingName = true;
        this.renderMain();
      });
    }

    const saveInlineRenameBtn = this.mainContainer.querySelector('#btn-save-inline-pool-name');
    const inputInlineRename = this.mainContainer.querySelector('#input-inline-pool-name');
    const cancelInlineRenameBtn = this.mainContainer.querySelector('#btn-cancel-inline-pool-name');

    if (inputInlineRename) {
      inputInlineRename.focus();
      inputInlineRename.select();
      inputInlineRename.addEventListener('keydown', async (e) => {
        if (e.key === 'Enter') {
          await this.submitInlineRenamePool(currentPool?.id, inputInlineRename.value);
        } else if (e.key === 'Escape') {
          this.isEditingName = false;
          this.renderMain();
        }
      });
    }

    if (saveInlineRenameBtn && inputInlineRename) {
      saveInlineRenameBtn.addEventListener('click', async () => {
        await this.submitInlineRenamePool(currentPool?.id, inputInlineRename.value);
      });
    }

    if (cancelInlineRenameBtn) {
      cancelInlineRenameBtn.addEventListener('click', () => {
        this.isEditingName = false;
        this.renderMain();
      });
    }

    // ==========================================
    // TOOLBAR: DATA IMPORT DROPDOWN & AKTIONEN
    // ==========================================

    // 1. Data import Dropdown Toggle
    const dataImportBtn = this.mainContainer.querySelector('#btn-data-import-dropdown');
    const dataImportMenu = this.mainContainer.querySelector('#menu-data-import');
    if (dataImportBtn && dataImportMenu) {
      dataImportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dataImportMenu.classList.toggle('hidden');
      });

      // Schließen bei Klick außerhalb
      const closeDropdown = (e) => {
        if (!dataImportBtn.contains(e.target) && !dataImportMenu.contains(e.target)) {
          dataImportMenu.classList.add('hidden');
        }
      };
      document.addEventListener('click', closeDropdown);
    }

    // Dropdown Items
    const optCsv = this.mainContainer.querySelector('#opt-import-csv');
    if (optCsv) {
      optCsv.addEventListener('click', () => {
        dataImportMenu?.classList.add('hidden');
        const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
        this.openImportModal(pool, 'csv');
      });
    }

    const optTsv = this.mainContainer.querySelector('#opt-import-tsv');
    if (optTsv) {
      optTsv.addEventListener('click', () => {
        dataImportMenu?.classList.add('hidden');
        const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
        this.openImportModal(pool, 'tsv');
      });
    }

    const optFixedWidth = this.mainContainer.querySelector('#opt-import-fixed-width');
    if (optFixedWidth) {
      optFixedWidth.addEventListener('click', () => {
        dataImportMenu?.classList.add('hidden');
        const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
        this.openImportModal(pool, 'fixed_width');
      });
    }

    const optSql = this.mainContainer.querySelector('#opt-import-sql');
    if (optSql) {
      optSql.addEventListener('click', () => {
        dataImportMenu?.classList.add('hidden');
        const poolId = optSql.getAttribute('data-pool-id') || this.selectedPoolId;
        this.openSqlWizard(poolId);
      });
    }

    const optLua = this.mainContainer.querySelector('#opt-import-lua');
    if (optLua) {
      optLua.addEventListener('click', () => {
        dataImportMenu?.classList.add('hidden');
        this.openLuaLibraryView();
      });
    }

    // 2. Zeile testen
    const testRowBtn = this.mainContainer.querySelector('#btn-test-logical-row');
    if (testRowBtn) {
      testRowBtn.addEventListener('click', () => {
        const poolId = testRowBtn.getAttribute('data-pool-id');
        this.openTestFeedModal(poolId);
      });
    }

    // 3. Replicate Prod
    const replBtn = this.mainContainer.querySelector('#btn-replicate-to-prod');
    if (replBtn) {
      replBtn.addEventListener('click', () => {
        const poolId = replBtn.getAttribute('data-pool-id');
        this.replicatePool(poolId);
      });
    }

    // 4. CSV Export
    const exportCsvBtn = this.mainContainer.querySelector('#btn-export-csv');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', () => {
        const poolId = exportCsvBtn.getAttribute('data-pool-id');
        this.downloadPoolCsv(poolId);
      });
    }

    // 5. Full Backup
    const backupBtn = this.mainContainer.querySelector('#btn-export-full-backup');
    if (backupBtn) {
      backupBtn.addEventListener('click', () => {
        this.downloadFullBackup();
      });
    }

    // 6. k6 / JMeter Code Snippet Modal
    const k6SnippetBtn = this.mainContainer.querySelector('#btn-open-k6-snippet-modal');
    if (k6SnippetBtn) {
      k6SnippetBtn.addEventListener('click', () => {
        const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
        if (pool) {
          this.openK6SnippetModal(pool, pool.columns || []);
        }
      });
    }

    // Kompatibilitäts-Buttons & Zusätzliche Aktionen
    const sqlWizardBtn = this.mainContainer.querySelector('#btn-open-sql-wizard');
    if (sqlWizardBtn) {
      sqlWizardBtn.addEventListener('click', () => {
        const poolId = sqlWizardBtn.getAttribute('data-pool-id');
        this.openSqlWizard(poolId);
      });
    }

    const sqlRefreshBtn = this.mainContainer.querySelector('#btn-sql-refresh');
    if (sqlRefreshBtn) {
      sqlRefreshBtn.addEventListener('click', () => {
        const poolId = sqlRefreshBtn.getAttribute('data-pool-id');
        this.refreshPoolFromSql(poolId);
      });
    }

    const importBtn = this.mainContainer.querySelector('#btn-open-import-modal');
    if (importBtn) {
      importBtn.addEventListener('click', () => {
        const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
        this.openImportModal(pool, 'csv');
      });
    }

    const luaLibBtn = this.mainContainer.querySelector('#btn-open-lua-library-modal');
    if (luaLibBtn) {
      luaLibBtn.addEventListener('click', () => {
        this.openLuaLibraryView();
      });
    }

    // Inspector Toggle
    const toggleInspectorBtn = this.mainContainer.querySelector('#btn-toggle-inspector');
    if (toggleInspectorBtn) {
      toggleInspectorBtn.addEventListener('click', () => {
        this.isInspectorOpen = !this.isInspectorOpen;
        this.renderMain();
        this.refreshIcons();
      });
    }

    const closeInspectorBtn = this.mainContainer.querySelector('#btn-close-inspector');
    if (closeInspectorBtn) {
      closeInspectorBtn.addEventListener('click', () => {
        this.isInspectorOpen = false;
        this.renderMain();
        this.refreshIcons();
      });
    }

    const inspectorSqlStudioBtn = this.mainContainer.querySelector('#btn-inspector-open-sql-studio');
    if (inspectorSqlStudioBtn) {
      inspectorSqlStudioBtn.addEventListener('click', () => {
        this.openSqlWizard(this.selectedPoolId);
      });
    }

    // Pool löschen
    const deletePoolBtn = this.mainContainer.querySelector('#btn-delete-pool');
    if (deletePoolBtn) {
      deletePoolBtn.addEventListener('click', () => {
        const poolId = deletePoolBtn.getAttribute('data-pool-id');
        this.deletePool(poolId);
      });
    }

    // Empty state buttons
    const emptyAddColBtn = this.mainContainer.querySelector('#btn-empty-add-column');
    if (emptyAddColBtn) {
      emptyAddColBtn.addEventListener('click', () => {
        this.isInspectorOpen = true;
        this.renderMain();
        this.refreshIcons();
      });
    }

    const emptyImportBtn = this.mainContainer.querySelector('#btn-empty-import-csv');
    if (emptyImportBtn) {
      emptyImportBtn.addEventListener('click', () => {
        const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
        this.openImportModal(pool);
      });
    }

    // ==========================================
    // GRID INTERAKTIONEN (Rein auf Spaltenebene)
    // ==========================================

    // Wert ganz oben in Spalte einfügen (LPUSH - rückt darunterliegende Werte dieser Spalte nach unten)
    this.mainContainer.querySelectorAll('.btn-col-add-top').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const colName = btn.getAttribute('data-column-name');
        const val = prompt(`Neuen Wert ganz oben in Spalte "${colName}" einfügen:\n(Verschiebt bestehende Einträge dieser Spalte nach unten)`);
        if (val !== null && val.trim() !== '') {
          this.insertColumnValue(this.selectedPoolId, colName, 0, val.trim());
        }
      });
    });

    // Wert unten an Spalte anhängen (RPUSH)
    this.mainContainer.querySelectorAll('.btn-col-add-bottom, .btn-cell-append').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const colName = btn.getAttribute('data-column-name');
        const val = prompt(`Neuen Wert an Spalte "${colName}" anhängen:`);
        if (val !== null && val.trim() !== '') {
          this.appendColumnValue(this.selectedPoolId, colName, val.trim());
        }
      });
    });

    // Wert in dieser Spalte darüber einfügen
    this.mainContainer.querySelectorAll('.btn-cell-insert-above').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const colName = btn.getAttribute('data-column-name');
        const rowIdx = parseInt(btn.getAttribute('data-row-index'), 10);
        const val = prompt(`Wert in Spalte "${colName}" an Position ${rowIdx + 1} darüber einfügen:\n(Verschiebt nachfolgende Einträge dieser Spalte nach unten)`);
        if (val !== null && val.trim() !== '') {
          this.insertColumnValue(this.selectedPoolId, colName, rowIdx, val.trim());
        }
      });
    });

    // Wert in dieser Spalte darunter einfügen
    this.mainContainer.querySelectorAll('.btn-cell-insert-below').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const colName = btn.getAttribute('data-column-name');
        const rowIdx = parseInt(btn.getAttribute('data-row-index'), 10);
        const val = prompt(`Wert in Spalte "${colName}" an Position ${rowIdx + 1} darunter einfügen:\n(Verschiebt nachfolgende Einträge dieser Spalte nach unten)`);
        if (val !== null && val.trim() !== '') {
          this.insertColumnValue(this.selectedPoolId, colName, rowIdx, val.trim());
        }
      });
    });

    // Wert aus dieser Spalte löschen
    this.mainContainer.querySelectorAll('.btn-cell-delete').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const colName = btn.getAttribute('data-column-name');
        const rowIdx = parseInt(btn.getAttribute('data-row-index'), 10);
        if (confirm(`Wert an Position ${rowIdx + 1} aus Spalte "${colName}" wirklich löschen?\n(Unterliegende Werte dieser Spalte rücken automatisch nach oben)`)) {
          this.deleteColumnValue(this.selectedPoolId, colName, rowIdx);
        }
      });
    });

    // Inline Cell Editing (Doppelklick oder Klick auf Edit-Icon)
    this.mainContainer.querySelectorAll('.tdm-cell').forEach(cell => {
      const isVirtual = cell.getAttribute('data-is-virtual') === 'true';
      if (isVirtual) return;

      const startEdit = () => {
        if (cell.classList.contains('is-editing')) return;
        cell.classList.add('is-editing');

        const colName = cell.getAttribute('data-column-name');
        const rowIdx = parseInt(cell.getAttribute('data-row-index'), 10);
        const textSpan = cell.querySelector('.cell-value-text');
        const currentVal = textSpan ? textSpan.textContent.trim() : '';

        const input = document.createElement('input');
        input.type = 'text';
        input.value = currentVal === '—' ? '' : currentVal;
        input.className = 'w-full bg-[var(--bg-elevated)] border border-emerald-500 rounded px-1.5 py-0.5 text-xs text-[var(--text-main)] font-mono focus:outline-none';
        
        cell.innerHTML = '';
        cell.appendChild(input);
        input.focus();
        input.select();

        let finished = false;
        const commit = async () => {
          if (finished) return;
          finished = true;
          const newVal = input.value.trim();
          if (newVal === '') {
            alert('Leere Werte sind in der Testdatenbank nicht erlaubt.\nBitte löschen Sie die Zeile über das Mülleimer-Symbol.');
            this.renderMain();
            this.refreshIcons();
            return;
          }
          if (newVal !== currentVal) {
            await this.updateCellValue(this.selectedPoolId, colName, rowIdx, newVal);
          } else {
            this.renderMain();
            this.refreshIcons();
          }
        };

        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            finished = true;
            this.renderMain();
            this.refreshIcons();
          }
        });

        input.addEventListener('blur', commit);
      };

      cell.addEventListener('dblclick', startEdit);
      const editBtn = cell.querySelector('.btn-cell-edit');
      if (editBtn) {
        editBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          startEdit();
        });
      }
    });

    // Virtueller Generator: Get Next Value (führt Lua-Skript in Redis live aus)
    this.mainContainer.querySelectorAll('.btn-get-next-virtual-value').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const poolId = btn.getAttribute('data-pool-id');
        const colName = btn.getAttribute('data-column-name');
        btn.disabled = true;
        try {
          const res = await fetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/next`, {
            method: 'POST'
          });
          if (res.ok) {
            const data = await res.json();
            const valSpan = btn.closest('td')?.querySelector('.cell-virtual-value');
            if (valSpan) {
              valSpan.textContent = data.value;
              valSpan.classList.add('text-emerald-400');
              setTimeout(() => valSpan.classList.remove('text-emerald-400'), 1000);
            }
          } else {
            const err = await res.json();
            alert(`Fehler: ${err.detail || 'Konnte nächsten Wert nicht generieren'}`);
          }
        } catch (err) {
          alert(`Netzwerkfehler: ${err.message}`);
        } finally {
          btn.disabled = false;
        }
      });
    });

    // Spalten-Aktionen: Einfügen links
    this.mainContainer.querySelectorAll('.btn-col-insert-left').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const colName = btn.getAttribute('data-column-name');
        this.openInsertAdjacentColumnModal(colName, 'left');
      });
    });

    // Spalten-Aktionen: Einfügen rechts
    this.mainContainer.querySelectorAll('.btn-col-insert-right').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const colName = btn.getAttribute('data-column-name');
        this.openInsertAdjacentColumnModal(colName, 'right');
      });
    });

    // Spalten-Aktionen: Umbenennen
    this.mainContainer.querySelectorAll('.btn-col-rename').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const colName = btn.getAttribute('data-column-name');
        this.openRenameColumnModal(colName);
      });
    });

    // Spalten-Aktionen: Löschen
    this.mainContainer.querySelectorAll('.btn-col-delete').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const colName = btn.getAttribute('data-column-name');
        this.deleteColumn(colName);
      });
    });

    // Spaltenauswahl über Tabellen-Header (öffnet Inspector & selektiert Spalte)
    this.mainContainer.querySelectorAll('.col-header-cell').forEach(th => {
      th.addEventListener('click', (e) => {
        if (e.target.closest('button, input, select, a')) return;
        const colName = th.getAttribute('data-column-name');
        if (colName) {
          this.activeColumnName = colName;
          this.isInspectorOpen = true;
          this.renderMain();
          this.refreshIcons();
        }
      });
    });

    // Spaltenauswahl über Inspector-Liste "Spalten im Pool"
    this.mainContainer.querySelectorAll('.btn-inspector-select-col').forEach(item => {
      item.addEventListener('click', () => {
        const colName = item.getAttribute('data-column-name');
        if (colName) {
          this.activeColumnName = colName;
          this.renderMain();
          this.refreshIcons();
        }
      });
    });

    // Virtuelle Spalte direkt im Lua Studio bearbeiten & testen
    const editLuaBtn = this.mainContainer.querySelector('#btn-inspector-edit-lua');
    if (editLuaBtn) {
      editLuaBtn.addEventListener('click', () => {
        const colName = editLuaBtn.getAttribute('data-column-name');
        const used = this.getUsedVirtualFunctions();
        const found = used.find(u => u.column_name === colName && (!currentPool || String(u.pool_id) === String(currentPool.id)));
        this.openLuaLibraryView(found?.id || null);
      });
    }

    // Redis Key in Zwischenablage kopieren
    this.mainContainer.querySelectorAll('.btn-copy-text').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const text = btn.getAttribute('data-copy');
        if (text && navigator.clipboard) {
          navigator.clipboard.writeText(text).then(() => {
            const orig = btn.innerHTML;
            btn.innerHTML = '<i data-lucide="check" class="w-2.5 h-2.5 text-emerald-400"></i><span>Kopiert!</span>';
            this.refreshIcons();
            setTimeout(() => {
              btn.innerHTML = orig;
              this.refreshIcons();
            }, 1500);
          }).catch(err => {
            console.error('Kopieren fehlgeschlagen:', err);
          });
        }
      });
    });

    // ==========================================
    // INSPECTOR EVENTS & SPLITTER
    // ==========================================

    // Formular: Neue Spalte anlegen
    const formInspectorAddCol = this.mainContainer.querySelector('#form-inspector-add-column');
    if (formInspectorAddCol) {
      const typeSelect = formInspectorAddCol.querySelector('#inspector-select-col-type');
      const virtualBox = formInspectorAddCol.querySelector('#inspector-virtual-box');
      const genSelect = formInspectorAddCol.querySelector('#inspector-select-generator');

      if (typeSelect && virtualBox) {
        typeSelect.addEventListener('change', () => {
          if (typeSelect.value === 'virtual') {
            virtualBox.classList.remove('hidden');
          } else {
            virtualBox.classList.add('hidden');
          }
        });
      }

      if (genSelect) {
        genSelect.addEventListener('change', () => {
          const val = genSelect.value;
          ['seq', 'rnd_int', 'rnd_string', 'date_time', 'lua_lib'].forEach(g => {
            const el = formInspectorAddCol.querySelector(`#inspector-gen-${g}`);
            if (el) {
              if (g === val) el.classList.remove('hidden');
              else el.classList.add('hidden');
            }
          });
        });
      }

      const btnOpenLuaLib = formInspectorAddCol.querySelector('#btn-inspector-open-lua-library');
      if (btnOpenLuaLib) {
        btnOpenLuaLib.addEventListener('click', () => {
          this.openLuaLibraryModal();
        });
      }

      formInspectorAddCol.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(formInspectorAddCol);
        const colName = fd.get('column_name');
        const dataType = fd.get('data_type');
        const genType = dataType === 'virtual' ? fd.get('generator_type') : null;

        let genConfig = null;
        if (dataType === 'virtual') {
          if (genType === 'seq') {
            genConfig = {
              start: parseInt(fd.get('gen_seq_start') || '1', 10),
              step: parseInt(fd.get('gen_seq_step') || '1', 10),
              prefix: fd.get('gen_seq_prefix') || ''
            };
          } else if (genType === 'rnd_int') {
            genConfig = {
              min: parseInt(fd.get('gen_rnd_min') || '1', 10),
              max: parseInt(fd.get('gen_rnd_max') || '1000', 10)
            };
          } else if (genType === 'rnd_string') {
            genConfig = {
              charset: fd.get('gen_str_charset') || 'alphanumeric',
              length: parseInt(fd.get('gen_str_length') || '8', 10)
            };
          } else if (genType === 'date_time') {
            genConfig = {
              format: fd.get('gen_date_format') || '%Y-%m-%d %H:%M:%S',
              offset_days: parseInt(fd.get('gen_date_offset') || '0', 10)
            };
          } else if (genType === 'lua_lib') {
            genConfig = {
              script_name: fd.get('gen_lua_script_name') || 'atomic_counter',
              keys: (fd.get('gen_lua_keys') || '').split(',').map(s => s.trim()).filter(Boolean),
              argv: (fd.get('gen_lua_argv') || '').split(',').map(s => s.trim()).filter(Boolean)
            };
          }
        }

        await this.createColumn(this.selectedPoolId, {
          column_name: colName,
          data_type: dataType,
          generator_type: genType,
          generator_config: genConfig
        });
      });
    }

    // Inspector Splitter Drag (User Rule 4)
    const inspSplitter = this.mainContainer.querySelector('#datapools-inspector-splitter');
    if (inspSplitter) {
      let isDragging = false;
      inspSplitter.addEventListener('mousedown', () => {
        isDragging = true;
        document.body.style.cursor = 'col-resize';
      });

      window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const mainRect = this.mainContainer.getBoundingClientRect();
        const newWidth = Math.max(250, Math.min(600, mainRect.right - e.clientX));
        this.inspectorWidth = newWidth;
        const inspContainer = this.mainContainer.querySelector('#datapools-inspector-container');
        if (inspContainer) inspContainer.style.width = `${newWidth}px`;
      });

      window.addEventListener('mouseup', () => {
        if (isDragging) {
          isDragging = false;
          document.body.style.cursor = '';
        }
      });
    }

    // ==========================================
    // PAGINIERUNG
    // ==========================================

    const pageSizeSelect = this.mainContainer.querySelector('#select-grid-page-size');
    if (pageSizeSelect) {
      pageSizeSelect.addEventListener('change', async (e) => {
        this.pageSize = parseInt(e.target.value, 10);
        this.page = 1;
        await this.loadGridData();
        this.renderMain();
        this.refreshIcons();
      });
    }

    const firstPageBtn = this.mainContainer.querySelector('#btn-grid-first-page');
    if (firstPageBtn) {
      firstPageBtn.addEventListener('click', async () => {
        this.page = 1;
        await this.loadGridData();
        this.renderMain();
        this.refreshIcons();
      });
    }

    const prevPageBtn = this.mainContainer.querySelector('#btn-grid-prev-page');
    if (prevPageBtn) {
      prevPageBtn.addEventListener('click', async () => {
        if (this.page > 1) {
          this.page -= 1;
          await this.loadGridData();
          this.renderMain();
          this.refreshIcons();
        }
      });
    }

    const nextPageBtn = this.mainContainer.querySelector('#btn-grid-next-page');
    if (nextPageBtn) {
      nextPageBtn.addEventListener('click', async () => {
        const totalPages = (this.gridData && this.gridData.total_pages) ? this.gridData.total_pages : 1;
        if (this.page < totalPages) {
          this.page += 1;
          await this.loadGridData();
          this.renderMain();
          this.refreshIcons();
        }
      });
    }

    const lastPageBtn = this.mainContainer.querySelector('#btn-grid-last-page');
    if (lastPageBtn) {
      lastPageBtn.addEventListener('click', async () => {
        const totalPages = (this.gridData && this.gridData.total_pages) ? this.gridData.total_pages : 1;
        this.page = totalPages;
        await this.loadGridData();
        this.renderMain();
        this.refreshIcons();
      });
    }

    const jumpBtn = this.mainContainer.querySelector('#btn-grid-jump');
    const jumpInput = this.mainContainer.querySelector('#input-grid-jump-page');
    if (jumpBtn && jumpInput) {
      const doJump = async () => {
        const p = parseInt(jumpInput.value, 10);
        const totalPages = (this.gridData && this.gridData.total_pages) ? this.gridData.total_pages : 1;
        if (!isNaN(p) && p >= 1 && p <= totalPages) {
          this.page = p;
          await this.loadGridData();
          this.renderMain();
          this.refreshIcons();
        }
      };
      jumpBtn.addEventListener('click', doJump);
      jumpInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') doJump();
      });
    }
  }

  // ==========================================
  // AKTIONEN & API-CALLS
  // ==========================================

  async insertColumnValue(poolId, colName, index, val) {
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/insert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ index: index, value: val })
      });
      if (res.ok) {
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler beim Einfügen in Spalte "${colName}": ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Netzwerkfehler: ${err.message}`);
    }
  }

  async appendColumnValue(poolId, colName, val) {
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/value`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: val })
      });
      if (res.ok) {
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler beim Anhängen an Spalte "${colName}": ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Netzwerkfehler: ${err.message}`);
    }
  }

  async deleteColumnValue(poolId, colName, index) {
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/value/${index}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler beim Löschen aus Spalte "${colName}": ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Netzwerkfehler: ${err.message}`);
    }
  }

  async updateCellValue(poolId, colName, index, val) {
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/value/${index}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: val })
      });
      if (res.ok) {
        await this.loadGridData();
        this.renderMain();
        this.refreshIcons();
      } else {
        const err = await res.json();
        alert(`Fehler beim Speichern: ${err.detail || 'Unbekannt'}`);
        this.renderMain();
        this.refreshIcons();
      }
    } catch (err) {
      alert(`Netzwerkfehler: ${err.message}`);
      this.renderMain();
      this.refreshIcons();
    }
  }

  async createColumn(poolId, payload) {
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}/columns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler beim Anlegen der Spalte: ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Netzwerkfehler: ${err.message}`);
    }
  }

  async deleteColumn(colName) {
    if (!confirm(`Spalte "${colName}" und alle darin enthaltenen Daten unwiderruflich löschen?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/v1/tdm/pools/${this.selectedPoolId}/columns/${encodeURIComponent(colName)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        this.activeColumnName = null;
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler: ${err.detail || 'Konnte Spalte nicht löschen'}`);
      }
    } catch (err) {
      alert(`Netzwerkfehler: ${err.message}`);
    }
  }

  async replicatePool(poolId) {
    this.isLoading = true;
    this.renderMain();
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}/replicate-prod`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purge_prod_first: true })
      });
      if (res.ok) {
        const data = await res.json();
        alert(`Erfolg: ${data.message}`);
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler bei Replikation: ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Netzwerkfehler: ${err.message}`);
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  async deletePool(poolId) {
    const pool = this.pools.find(p => String(p.id) === String(poolId));
    const name = pool ? pool.name : 'Tabelle';
    if (!confirm(`Tabelle "${name}" aus Redis entfernen?\n\nDer Bauplan bleibt in der Historie gespeichert und kann jederzeit mit 1 Klick ("Rebuild") wiederhergestellt werden.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}`, { method: 'DELETE' });
      if (res.ok) {
        if (String(this.selectedPoolId) === String(poolId)) {
          this.selectedPoolId = null;
        }
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler beim Löschen: ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Fehler beim Löschen: ${err.message}`);
    }
  }

  async rebuildPool(poolId) {
    const recipe = this.recipes.find(r => String(r.id) === String(poolId));
    const name = recipe ? recipe.name : 'Tabelle';
    if (!confirm(`Tabelle "${name}" anhand ihres gespeicherten Bauplans in Redis wieder aufbauen?`)) {
      return;
    }
    this.isLoading = true;
    this.renderMain();
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}/rebuild`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Rebuild fehlgeschlagen');
      }
      this.selectedPoolId = poolId;
      await this.loadData();
    } catch (err) {
      alert(`Fehler beim Rebuild: ${err.message}`);
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  async runRecipeStep(poolId, stepId) {
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}/steps/${stepId}/run`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Ausführung fehlgeschlagen');
      }
      await this.loadGridData();
      this.render();
      alert('Rezept-Schritt erfolgreich ausgeführt.');
    } catch (err) {
      alert(`Fehler beim Ausführen des Schritts: ${err.message}`);
    }
  }

  async deleteRecipePermanent(poolId) {
    const recipe = this.recipes.find(r => String(r.id) === String(poolId));
    const name = recipe ? recipe.name : 'Bauplan';
    if (!confirm(`Bauplan "${name}" wirklich unwiderruflich aus der Historie löschen?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/v1/tdm/recipes/${poolId}`, { method: 'DELETE' });
      if (res.ok) {
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler beim Löschen des Bauplans: ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Fehler beim Löschen des Bauplans: ${err.message}`);
    }
  }

  async clearRecipeHistory() {
    if (!confirm('Gesamte Historie aller archivierten Baupläne unwiderruflich leeren?')) {
      return;
    }
    try {
      const res = await fetch('/api/v1/tdm/recipes', { method: 'DELETE' });
      if (res.ok) {
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler beim Leeren der Historie: ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Fehler beim Leeren der Historie: ${err.message}`);
    }
  }

  openStepDetail(poolId, stepId, isArchived = false) {
    const sourceList = isArchived ? this.recipes : this.pools;
    const pool = sourceList.find(p => String(p.id) === String(poolId));
    if (!pool) return;
    const steps = (pool.metadata_json || {}).recipe_steps || [];
    const step = steps.find(s => String(s.id) === String(stepId));
    if (!step) return;

    this.modalContainer.innerHTML = renderRecipeStepDetailModalTemplate({ pool, step });
    this.refreshIcons();

    const closeBtn = this.modalContainer.querySelector('#btn-close-step-detail');
    const closeXBtn = this.modalContainer.querySelector('#btn-close-step-detail-modal');
    const closeModal = () => {
      this.modalContainer.innerHTML = '';
    };
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (closeXBtn) closeXBtn.addEventListener('click', closeModal);

    const runBtn = this.modalContainer.querySelector('#btn-run-step-now');
    if (runBtn) {
      runBtn.addEventListener('click', async () => {
        closeModal();
        if (isArchived) {
          await this.rebuildPool(poolId);
        } else {
          await this.runRecipeStep(poolId, stepId);
        }
      });
    }

    const wizardBtn = this.modalContainer.querySelector('#btn-step-open-wizard');
    if (wizardBtn) {
      wizardBtn.addEventListener('click', async () => {
        closeModal();
        await this.openSqlWizard();
        if (step.params) {
          if (step.params.connection_id) {
            this.wizardState.selectedConnectionId = step.params.connection_id;
          }
          if (step.params.sql_query) {
            this.wizardState.sqlQuery = step.params.sql_query;
            if (this.sqlMonacoInstance) {
              this.sqlMonacoInstance.setValue(step.params.sql_query);
            }
          }
        }
        this.renderSqlWizard(pool);
      });
    }
  }

  downloadPoolCsv(poolId) {
    window.open(`/api/v1/tdm/pools/${poolId}/export/csv`, '_blank');
  }

  downloadFullBackup() {
    window.open('/api/v1/tdm/backup/full', '_blank');
  }

  // ==========================================
  // MODALE
  // ==========================================

  openCreatePoolModal() {
    this.modalContainer.innerHTML = renderCreatePoolModalTemplate({
      instances: this.instances
    });
    this.refreshIcons();

    const form = this.modalContainer.querySelector('#form-create-datapool');
    const scopeSelect = form.querySelector('select[name="scope"]');
    const targetScriptWrapper = form.querySelector('#wrapper-target-script');

    if (scopeSelect && targetScriptWrapper) {
      scopeSelect.addEventListener('change', (e) => {
        if (e.target.value === 'script_scoped') {
          targetScriptWrapper.classList.remove('hidden');
        } else {
          targetScriptWrapper.classList.add('hidden');
        }
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const payload = {
        name: fd.get('name'),
        scope: fd.get('scope'),
        target_script_name: fd.get('scope') === 'script_scoped' ? fd.get('target_script_name') : null,
        instance_id: fd.get('instance_id'),
        description: fd.get('description') || null
      };

      try {
        const res = await fetch('/api/v1/tdm/pools', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          const newPool = await res.json();
          this.closeModal();
          this.selectedPoolId = newPool.id;
          await this.loadData();
        } else {
          const err = await res.json();
          alert(`Fehler beim Erstellen: ${err.detail || 'Unbekannt'}`);
        }
      } catch (err) {
        alert(`Netzwerkfehler: ${err.message}`);
      }
    });

    this._bindModalCloseEvents();
  }

  openInsertAdjacentColumnModal(adjacentCol, direction) {
    const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId));
    this.modalContainer.innerHTML = renderInsertAdjacentColumnModalTemplate({
      poolName: pool ? pool.name : '',
      adjacentColumn: adjacentCol,
      direction: direction
    });
    this.refreshIcons();

    const form = this.modalContainer.querySelector('#form-insert-adjacent-column');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const payload = {
        adjacent_column: fd.get('adjacent_column'),
        direction: fd.get('direction'),
        new_column_name: fd.get('new_column_name'),
        data_type: fd.get('data_type')
      };

      try {
        const res = await fetch(`/api/v1/tdm/pools/${this.selectedPoolId}/columns/adjacent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          this.closeModal();
          await this.loadData();
        } else {
          const err = await res.json();
          alert(`Fehler: ${err.detail || 'Konnte Spalte nicht einfügen'}`);
        }
      } catch (err) {
        alert(`Fehler: ${err.message}`);
      }
    });

    this._bindModalCloseEvents();
  }

  openRenameColumnModal(currentName) {
    const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId));
    this.modalContainer.innerHTML = renderRenameColumnModalTemplate({
      poolName: pool ? pool.name : '',
      currentName: currentName
    });
    this.refreshIcons();

    const form = this.modalContainer.querySelector('#form-rename-column');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const newName = fd.get('new_column_name');

      try {
        const res = await fetch(`/api/v1/tdm/pools/${this.selectedPoolId}/columns/${encodeURIComponent(currentName)}/rename`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ new_column_name: newName })
        });
        if (res.ok) {
          this.closeModal();
          this.activeColumnName = newName;
          await this.loadData();
        } else {
          const err = await res.json();
          alert(`Fehler: ${err.detail || 'Konnte Spalte nicht umbenennen'}`);
        }
      } catch (err) {
        alert(`Fehler: ${err.message}`);
      }
    });

    this._bindModalCloseEvents();
  }

  openImportModal(pool = null, initialFormat = 'csv') {
    this.modalContainer.innerHTML = renderImportCsvModalTemplate({
      pool: pool,
      pools: this.pools,
      initialFormat: initialFormat
    });
    this.refreshIcons();

    const form = this.modalContainer.querySelector('#form-import-csv');
    const filePicker = this.modalContainer.querySelector('#input-csv-file-picker');
    const textArea = this.modalContainer.querySelector('#textarea-csv-content');
    const newPoolWrapper = this.modalContainer.querySelector('#wrapper-new-pool-name');
    const newPoolInput = this.modalContainer.querySelector('#input-new-pool-name');
    const radioChoices = form.querySelectorAll('input[name="target_choice"]');
    const formatTabs = this.modalContainer.querySelectorAll('.btn-import-format-tab');
    const activeFormatInput = this.modalContainer.querySelector('#input-active-format');
    const fixedWidthWrapper = this.modalContainer.querySelector('#wrapper-fixed-width');
    const modalTitle = this.modalContainer.querySelector('#import-modal-title');

    // Format-Umschalter Tabs (CSV / TSV / Feste Breite)
    formatTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const fmt = tab.getAttribute('data-format');
        if (activeFormatInput) activeFormatInput.value = fmt;

        formatTabs.forEach(t => {
          t.className = 'btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all text-[var(--text-muted)] hover:text-[var(--text-main)]';
        });

        if (fmt === 'tsv') {
          tab.className = 'btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all bg-cyan-600 text-white shadow-sm';
          if (modalTitle) modalTitle.textContent = 'TSV Import (Tab-getrennt)';
          if (filePicker) filePicker.setAttribute('accept', '.tsv,.txt');
          if (textArea && (!textArea.value || textArea.value.includes(','))) {
            textArea.placeholder = 'username\tpassword\ttoken\nuser_1\tsecret123\tTOK-9001\nuser_2\tsecret123\tTOK-9002';
          }
          if (fixedWidthWrapper) fixedWidthWrapper.classList.add('hidden');
        } else if (fmt === 'fixed_width') {
          tab.className = 'btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all bg-purple-600 text-white shadow-sm';
          if (modalTitle) modalTitle.textContent = 'Feste Breite Import';
          if (filePicker) filePicker.setAttribute('accept', '.txt,.dat');
          if (textArea) {
            textArea.placeholder = 'ID        NAME                ROLE\n1001      Max Mustermann      Admin\n1002      Erika Musterfrau    User\n1003      Thomas Schmidt      User';
          }
          if (fixedWidthWrapper) fixedWidthWrapper.classList.remove('hidden');
        } else {
          tab.className = 'btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all bg-emerald-600 text-white shadow-sm';
          if (modalTitle) modalTitle.textContent = 'CSV Import';
          if (filePicker) filePicker.setAttribute('accept', '.csv,.txt');
          if (textArea) {
            textArea.placeholder = 'username,password,token\nuser_1,secret123,TOK-9001\nuser_2,secret123,TOK-9002\nuser_3,secret123,TOK-9003';
          }
          if (fixedWidthWrapper) fixedWidthWrapper.classList.add('hidden');
        }
      });
    });

    // Radio Umschalter: Bestehend vs. Neu
    radioChoices.forEach(radio => {
      radio.addEventListener('change', () => {
        if (radio.value === 'new') {
          newPoolWrapper.classList.remove('hidden');
        } else {
          newPoolWrapper.classList.add('hidden');
        }
      });
    });

    // Dateiauswahl: Liest Datei & befüllt Tabellennamen automatisch!
    let selectedFileName = null;
    if (filePicker) {
      filePicker.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        selectedFileName = file.name;
        // Dateiname ohne Endung als Tabellenvorschlag
        const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
        if (newPoolInput) {
          newPoolInput.value = baseName;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
          if (textArea) textArea.value = event.target.result;
        };
        reader.readAsText(file);
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const targetChoice = fd.get('target_choice');
      const csvContent = fd.get('csv_content');
      const importMode = fd.get('import_mode');
      const hasHeader = form.querySelector('#checkbox-has-header').checked;
      const currentFormat = activeFormatInput ? activeFormatInput.value : 'csv';

      if (!csvContent || csvContent.trim() === '') {
        alert('Bitte geben Sie Daten an oder wählen Sie eine Datei.');
        return;
      }

      // Bei fester Breite: Automatische Konvertierung in tabellarisches CSV
      let effectiveContent = csvContent;
      if (currentFormat === 'fixed_width') {
        const widthsStr = form.querySelector('#input-fixed-widths')?.value || '';
        const rawLines = csvContent.split(/\r?\n/).filter(l => l.trim().length > 0);
        if (widthsStr.trim()) {
          const widths = widthsStr.split(',').map(w => parseInt(w.trim(), 10)).filter(n => !isNaN(n) && n > 0);
          if (widths.length > 0) {
            const parsedRows = rawLines.map(line => {
              let cursor = 0;
              const cols = [];
              for (const w of widths) {
                cols.push(line.slice(cursor, cursor + w).trim());
                cursor += w;
              }
              if (cursor < line.length) {
                const rest = line.slice(cursor).trim();
                if (rest) cols.push(rest);
              }
              return cols.map(c => `"${c.replace(/"/g, '""')}"`).join(',');
            });
            effectiveContent = parsedRows.join('\n');
          }
        } else {
          // Automatische Erkennung bei 2+ Leerzeichen oder Tabulatoren
          const parsedRows = rawLines.map(line => {
            const cols = line.split(/\s{2,}|\t/).map(c => c.trim()).filter(c => c.length > 0);
            return cols.map(c => `"${c.replace(/"/g, '""')}"`).join(',');
          });
          effectiveContent = parsedRows.join('\n');
        }
      }

      try {
        if (targetChoice === 'existing' && pool) {
          // In bestehenden Pool importieren
          const res = await fetch(`/api/v1/tdm/pools/${pool.id}/import/csv`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              csv_content: effectiveContent,
              import_mode: importMode,
              has_header: hasHeader,
              source_file: selectedFileName || (pool.metadata_json?.source_file || null)
            })
          });
          if (res.ok) {
            const data = await res.json();
            alert(`Import erfolgreich: ${data.items_imported || (data.stats ? Object.keys(data.stats).length + ' Spalten' : 'Daten')} importiert.`);
            this.closeModal();
            await this.loadData();
          } else {
            const err = await res.json();
            alert(`Fehler beim Import: ${err.detail || 'Unbekannt'}`);
          }
        } else {
          // Neue Tabelle erstellen und importieren
          const newName = fd.get('new_pool_name');
          const scope = fd.get('scope') || 'shared';
          const targetScript = fd.get('target_script_name') || null;

          if (!newName || newName.trim() === '') {
            alert('Bitte geben Sie einen Namen für die neue Tabelle an.');
            return;
          }

          const res = await fetch('/api/v1/tdm/import/csv', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              new_pool_name: newName.trim(),
              scope: scope,
              target_script_name: targetScript,
              csv_content: effectiveContent,
              import_mode: importMode,
              has_header: hasHeader,
              source_file: selectedFileName || `${newName.trim()}.${currentFormat === 'tsv' ? 'tsv' : 'csv'}`
            })
          });
          if (res.ok) {
            const data = await res.json();
            alert(`Import erfolgreich: Neue Tabelle '${data.pool_name}' angelegt.`);
            this.closeModal();
            this.selectedPoolId = data.pool_id;
            await this.loadData();
          } else {
            const err = await res.json();
            alert(`Fehler beim Erstellen & Importieren: ${err.detail || 'Unbekannt'}`);
          }
        }
      } catch (err) {
        alert(`Netzwerkfehler: ${err.message}`);
      }
    });

    this._bindModalCloseEvents();
  }

  openTestFeedModal(poolId, resultRows = [], exhausted = false, exhaustedColumn = null) {
    const pool = this.pools.find(p => String(p.id) === String(poolId));
    if (!pool) return;

    this.modalContainer.innerHTML = renderTestLogicalRowModalTemplate({
      pool: pool,
      resultRows: resultRows,
      exhausted: exhausted,
      exhaustedColumn: exhaustedColumn,
      isLoading: false
    });
    this.refreshIcons();

    const executeBtn = this.modalContainer.querySelector('#btn-execute-test-feed');
    if (executeBtn) {
      executeBtn.addEventListener('click', async () => {
        const checkedCols = Array.from(this.modalContainer.querySelectorAll('input[name="test_col"]:checked')).map(cb => cb.value);
        const batchCount = parseInt(this.modalContainer.querySelector('#select-test-batch-count').value, 10);

        if (checkedCols.length === 0) {
          alert('Bitte mindestens eine Spalte auswählen.');
          return;
        }

        executeBtn.disabled = true;
        try {
          const res = await fetch(`/api/v1/tdm/pools/${pool.id}/feed`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              requested_columns: checkedCols,
              count: batchCount
            })
          });

          if (res.ok) {
            const data = await res.json();
            this.openTestFeedModal(poolId, data.rows || [], data.exhausted, data.exhausted_column);
          } else {
            let detail = `Status ${res.status}`;
            try {
              const err = await res.json();
              detail = err.detail || detail;
            } catch (_) {
              const txt = await res.text();
              if (txt) detail = txt;
            }
            alert(`Feed Fehler: ${detail}`);
          }
        } catch (err) {
          alert(`Fehler: ${err.message}`);
        }
      });
    }

    this._bindModalCloseEvents();
  }

  openCodeSnippetModal(pool, cols = [], activeTab = 'k6') {
    this.modalContainer.innerHTML = renderCodeSnippetModalTemplate({
      pool: pool,
      cols: cols,
      activeTab: activeTab
    });
    this.refreshIcons();

    // Tab-Umschaltung (k6 vs JMeter)
    this.modalContainer.querySelectorAll('.tab-snippet-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab');
        this.openCodeSnippetModal(pool, cols, tab);
      });
    });

    const copyBtn = this.modalContainer.querySelector('#btn-copy-code-snippet');
    const preCode = this.modalContainer.querySelector('#pre-snippet-code');
    if (copyBtn && preCode) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(preCode.textContent);
          copyBtn.innerHTML = '<i data-lucide="check" class="w-3 h-3"></i><span>Kopiert!</span>';
          this.refreshIcons();
          setTimeout(() => {
            copyBtn.innerHTML = '<i data-lucide="copy" class="w-3 h-3"></i><span>Code kopieren</span>';
            this.refreshIcons();
          }, 2000);
        } catch (e) {
          alert('Konnte nicht automatisch in die Zwischenablage kopieren. Bitte Text markieren und kopieren.');
        }
      });
    }

    this._bindModalCloseEvents();
  }

  openK6SnippetModal(pool, cols = []) {
    this.openCodeSnippetModal(pool, cols, 'k6');
  }

  _bindModalCloseEvents() {
    this.modalContainer.querySelectorAll('.btn-close-modal').forEach(btn => {
      btn.addEventListener('click', () => this.closeModal());
    });
  }

  // ==========================================
  // TABELLE UMBENENNEN (RENAME POOL)
  // ==========================================

  openRenamePoolModal(poolId) {
    const pool = this.pools.find(p => String(p.id) === String(poolId));
    if (!pool) return;

    this.modalContainer.innerHTML = renderRenamePoolModalTemplate({ pool });
    this.refreshIcons();

    const inputName = this.modalContainer.querySelector('#input-rename-pool-name');
    const submitBtn = this.modalContainer.querySelector('#btn-submit-rename-pool');

    if (inputName) {
      inputName.focus();
      inputName.select();
      inputName.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          this.submitRenamePool(pool.id, inputName.value);
        }
      });
    }

    if (submitBtn) {
      submitBtn.addEventListener('click', () => {
        this.submitRenamePool(pool.id, inputName ? inputName.value : '');
      });
    }

    this._bindModalCloseEvents();
  }

  async submitRenamePool(poolId, newName) {
    const cleanName = (newName || '').trim();
    if (!cleanName) {
      alert('Bitte geben Sie einen gültigen Tabellennamen an.');
      return;
    }

    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Fehler beim Umbenennen');
      }

      this.closeModal();
      await this.loadData();
    } catch (err) {
      alert(`Fehler: ${err.message}`);
    }
  }

  async submitInlineRenamePool(poolId, newName) {
    const cleanName = (newName || '').trim();
    if (!cleanName) {
      alert('Bitte geben Sie einen gültigen Tabellennamen an.');
      return;
    }

    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Fehler beim Umbenennen');
      }

      this.isEditingName = false;
      await this.loadData();
    } catch (err) {
      alert(`Fehler: ${err.message}`);
    }
  }

  // ==========================================
  // DATENBANK-VERBINDUNGEN (CONNECT STRINGS)
  // ==========================================

  async loadDbConnections() {
    try {
      const res = await fetch('/api/v1/tdm/connections');
      if (res.ok) {
        this.dbConnections = await res.json();
      }
    } catch (err) {
      console.warn('DB-Verbindungen konnten nicht geladen werden:', err);
    }
  }

  async openDbConnectionsModal() {
    await this.loadDbConnections();
    this.modalContainer.innerHTML = renderDbConnectionsModalTemplate({
      connections: this.dbConnections
    });
    this.refreshIcons();

    // Verbindung testen (aus Liste)
    this.modalContainer.querySelectorAll('.btn-test-conn-item').forEach(btn => {
      btn.addEventListener('click', async () => {
        const url = btn.getAttribute('data-url');
        btn.disabled = true;
        btn.innerHTML = '<i data-lucide="refresh-cw" class="w-3 h-3 animate-spin"></i><span>Prüfe...</span>';
        this.refreshIcons();

        const testRes = await this.testDbConnection(url);
        btn.disabled = false;
        if (testRes.status === 'CONNECTED') {
          btn.className = 'btn-test-conn-item px-2 py-1 rounded bg-emerald-600/20 text-emerald-400 border border-emerald-500/40 text-[11px] flex items-center space-x-1';
          btn.innerHTML = `<i data-lucide="check" class="w-3 h-3"></i><span>OK (${testRes.latency_ms}ms)</span>`;
        } else {
          btn.className = 'btn-test-conn-item px-2 py-1 rounded bg-rose-600/20 text-rose-400 border border-rose-500/40 text-[11px] flex items-center space-x-1';
          btn.innerHTML = '<i data-lucide="alert-circle" class="w-3 h-3"></i><span>Fehler</span>';
          alert(`Verbindung fehlgeschlagen:\n${testRes.message}`);
        }
        this.refreshIcons();
      });
    });

    // Verbindung löschen
    this.modalContainer.querySelectorAll('.btn-delete-conn-item').forEach(btn => {
      btn.addEventListener('click', async () => {
        const connId = btn.getAttribute('data-conn-id');
        if (confirm('Soll dieses Datenbank-Verbindungsprofil wirklich gelöscht werden?')) {
          await this.deleteDbConnection(connId);
          await this.openDbConnectionsModal();
        }
      });
    });

    // Neue Verbindung testen
    const testNewBtn = this.modalContainer.querySelector('#btn-test-new-conn');
    const inputUrl = this.modalContainer.querySelector('#input-new-conn-url');
    const resultBox = this.modalContainer.querySelector('#conn-test-result-box');

    if (testNewBtn && inputUrl && resultBox) {
      testNewBtn.addEventListener('click', async () => {
        const url = inputUrl.value.trim();
        if (!url) {
          alert('Bitte geben Sie einen Connection-String an.');
          return;
        }
        testNewBtn.disabled = true;
        testNewBtn.innerHTML = '<i data-lucide="refresh-cw" class="w-3.5 h-3.5 animate-spin"></i><span>Prüfe...</span>';
        this.refreshIcons();

        const testRes = await this.testDbConnection(url);
        testNewBtn.disabled = false;
        testNewBtn.innerHTML = '<i data-lucide="zap" class="w-3.5 h-3.5"></i><span>Verbindung testen</span>';
        resultBox.classList.remove('hidden');

        if (testRes.status === 'CONNECTED') {
          resultBox.className = 'p-2.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-mono text-xs flex items-center space-x-2';
          resultBox.innerHTML = `<i data-lucide="check-circle" class="w-4 h-4 shrink-0"></i><span>${testRes.message} (Latenz: ${testRes.latency_ms}ms)</span>`;
        } else {
          resultBox.className = 'p-2.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-400 font-mono text-xs flex items-start space-x-2';
          resultBox.innerHTML = `<i data-lucide="alert-circle" class="w-4 h-4 shrink-0 mt-0.5"></i><span class="break-all">${testRes.message}</span>`;
        }
        this.refreshIcons();
      });
    }

    // Neue Verbindung speichern
    const saveNewBtn = this.modalContainer.querySelector('#btn-save-new-conn');
    const inputName = this.modalContainer.querySelector('#input-new-conn-name');
    const selectType = this.modalContainer.querySelector('#select-new-conn-type');
    const inputDesc = this.modalContainer.querySelector('#input-new-conn-desc');

    if (saveNewBtn && inputName && inputUrl) {
      saveNewBtn.addEventListener('click', async () => {
        const name = inputName.value.trim();
        const url = inputUrl.value.trim();
        const dbType = selectType ? selectType.value : 'postgres';
        const desc = inputDesc ? inputDesc.value.trim() : '';

        if (!name || !url) {
          alert('Bitte Name und Connection-String angeben.');
          return;
        }

        try {
          const res = await fetch('/api/v1/tdm/connections', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, connection_url: url, db_type: dbType, description: desc })
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Speichern');
          }
          await this.openDbConnectionsModal();
        } catch (err) {
          alert(`Fehler: ${err.message}`);
        }
      });
    }

    this._bindModalCloseEvents();
  }

  async testDbConnection(url) {
    try {
      const res = await fetch('/api/v1/tdm/connections/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connection_url: url })
      });
      return await res.json();
    } catch (err) {
      return { status: 'ERROR', message: err.message };
    }
  }

  async deleteDbConnection(connId) {
    try {
      await fetch(`/api/v1/tdm/connections/${connId}`, { method: 'DELETE' });
    } catch (err) {
      alert(`Fehler beim Löschen: ${err.message}`);
    }
  }

  // ==========================================
  // SQL QUERY & DATEN-IMPORT MODAL
  // ==========================================

  async openSqlQueryModal(poolId = null) {
    await this.loadDbConnections();
    const targetPool = poolId 
      ? this.pools.find(p => String(p.id) === String(poolId)) 
      : (this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null);

    this.sqlPreviewData = null;

    this.modalContainer.innerHTML = renderSqlQueryModalTemplate({
      pool: targetPool,
      pools: this.pools,
      connections: this.dbConnections,
      previewData: this.sqlPreviewData,
      selectedConnectionId: this.dbConnections[0] ? this.dbConnections[0].id : null,
      connectionUrl: this.dbConnections[0] ? this.dbConnections[0].connection_url : '',
      sqlQuery: targetPool?.metadata_json?.sql_query || ''
    });
    this.refreshIcons();

    const connSelect = this.modalContainer.querySelector('#select-sql-connection');
    const inputUrl = this.modalContainer.querySelector('#input-sql-connection-url');
    const testBtn = this.modalContainer.querySelector('#btn-sql-test-conn');
    const statusPill = this.modalContainer.querySelector('#sql-conn-status-pill');
    const previewBtn = this.modalContainer.querySelector('#btn-sql-preview');
    const queryTextarea = this.modalContainer.querySelector('#textarea-sql-query');
    const previewContainer = this.modalContainer.querySelector('#sql-preview-container');
    const executeBtn = this.modalContainer.querySelector('#btn-sql-import-execute');

    // Connection Dropdown Änderung
    if (connSelect && inputUrl) {
      connSelect.addEventListener('change', () => {
        const opt = connSelect.options[connSelect.selectedIndex];
        const url = opt.getAttribute('data-url');
        if (url) {
          inputUrl.value = url;
        } else if (connSelect.value === 'custom') {
          inputUrl.value = '';
          inputUrl.focus();
        }
      });
    }

    // Verbindung testen
    if (testBtn && inputUrl && statusPill) {
      testBtn.addEventListener('click', async () => {
        const url = inputUrl.value.trim();
        if (!url) {
          alert('Bitte geben Sie einen Connect String an.');
          return;
        }
        testBtn.innerHTML = '<i data-lucide="refresh-cw" class="w-3 h-3 animate-spin"></i><span>Prüfe...</span>';
        this.refreshIcons();

        const testRes = await this.testDbConnection(url);
        testBtn.innerHTML = '<i data-lucide="zap" class="w-3 h-3"></i><span>Verbindung testen</span>';
        statusPill.classList.remove('hidden');

        if (testRes.status === 'CONNECTED') {
          statusPill.className = 'md:col-span-3 text-emerald-400 font-mono text-[11px] flex items-center space-x-1.5';
          statusPill.innerHTML = `<i data-lucide="check-circle" class="w-3.5 h-3.5"></i><span>${testRes.message} (${testRes.latency_ms}ms)</span>`;
        } else {
          statusPill.className = 'md:col-span-3 text-rose-400 font-mono text-[11px] flex items-start space-x-1.5';
          statusPill.innerHTML = `<i data-lucide="alert-circle" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i><span class="break-all">${testRes.message}</span>`;
        }
        this.refreshIcons();
      });
    }

    // Vorschau ausführen
    if (previewBtn && queryTextarea && inputUrl) {
      previewBtn.addEventListener('click', async () => {
        const query = queryTextarea.value.trim();
        const url = inputUrl.value.trim();
        if (!url || !query) {
          alert('Bitte Connect String und SQL-Abfrage angeben.');
          return;
        }

        previewBtn.disabled = true;
        previewBtn.innerHTML = '<i data-lucide="refresh-cw" class="w-3.5 h-3.5 animate-spin"></i><span>Lade Vorschau...</span>';
        this.refreshIcons();

        try {
          const res = await fetch('/api/v1/tdm/sql/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ connection_url: url, sql_query: query, limit: 20 })
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler bei der SQL-Vorschau');
          }
          this.sqlPreviewData = await res.json();

          // Vorschau neu rendern
          const tempDiv = document.createElement('div');
          tempDiv.innerHTML = renderSqlQueryModalTemplate({
            pool: targetPool,
            pools: this.pools,
            connections: this.dbConnections,
            previewData: this.sqlPreviewData,
            selectedConnectionId: connSelect ? connSelect.value : null,
            connectionUrl: url,
            sqlQuery: query
          });
          const newPreview = tempDiv.querySelector('#sql-preview-container');
          if (newPreview && previewContainer) {
            previewContainer.innerHTML = newPreview.innerHTML;
          }
        } catch (err) {
          alert(`SQL-Fehler: ${err.message}`);
        } finally {
          previewBtn.disabled = false;
          previewBtn.innerHTML = '<i data-lucide="play" class="w-3.5 h-3.5"></i><span>▶ Vorschau ausführen (20 Zeilen)</span>';
          this.refreshIcons();
        }
      });
    }

    // Importieren & Query in Metadaten sichern
    if (executeBtn && queryTextarea && inputUrl) {
      executeBtn.addEventListener('click', async () => {
        const query = queryTextarea.value.trim();
        const url = inputUrl.value.trim();
        if (!url || !query) {
          alert('Bitte Connect String und SQL-Abfrage angeben.');
          return;
        }

        const targetMode = this.modalContainer.querySelector('input[name="sql_target_mode"]:checked')?.value || 'current';
        const writeMode = this.modalContainer.querySelector('input[name="sql_write_mode"]:checked')?.value || 'append';
        const newPoolInput = this.modalContainer.querySelector('#input-sql-new-pool-name');
        const newPoolName = newPoolInput ? newPoolInput.value.trim() : '';

        if (targetMode === 'new' && !newPoolName) {
          alert('Bitte einen Tabellennamen für die neue Tabelle angeben.');
          return;
        }

        const connOpt = connSelect ? connSelect.options[connSelect.selectedIndex] : null;
        const connName = connOpt && connSelect.value !== 'custom' ? connOpt.text : 'Direkter Connect-String';

        executeBtn.disabled = true;
        executeBtn.innerHTML = '<i data-lucide="refresh-cw" class="w-3.5 h-3.5 animate-spin"></i><span>Importiere & sichere in Redis...</span>';
        this.refreshIcons();

        try {
          const payload = {
            db_connection_url: url,
            connection_name: connName,
            sql_query: query,
            mode: writeMode,
            max_rows: 50000
          };

          if (targetMode === 'new') {
            payload.new_pool_name = newPoolName;
          } else if (targetPool) {
            payload.pool_id = targetPool.id;
          }

          const res = await fetch('/api/v1/tdm/sql/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim SQL-Import');
          }

          const data = await res.json();
          alert(`Erfolg: ${data.total_rows || 0} Zeilen für Tabelle "${data.pool_name}" importiert und Query gesichert.`);

          this.closeModal();
          this.selectedPoolId = data.pool_id;
          await this.loadData();
        } catch (err) {
          alert(`Import fehlgeschlagen: ${err.message}`);
          executeBtn.disabled = false;
          executeBtn.innerHTML = '<i data-lucide="check-circle" class="w-3.5 h-3.5"></i><span>💾 Query sichern & in Redis übernehmen</span>';
          this.refreshIcons();
        }
      });
    }

    this._bindModalCloseEvents();
  }

  // ==========================================
  // SQL REFRESH (Daten neu ziehen)
  // ==========================================

  async refreshPoolFromSql(poolId) {
    const pool = this.pools.find(p => String(p.id) === String(poolId));
    if (!pool || !pool.metadata_json || !pool.metadata_json.sql_query) {
      alert('Diese Tabelle besitzt keine hinterlegte SQL-Abfrage.');
      return;
    }

    const meta = pool.metadata_json;
    if (!confirm(`Möchten Sie die Daten für Tabelle "${pool.name}" jetzt erneut aus der SQL-Quelle abfragen?\n\nQuery: ${meta.sql_query}`)) {
      return;
    }

    this.isLoading = true;
    this.renderMain();

    try {
      const res = await fetch('/api/v1/tdm/sql/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: pool.id,
          db_connection_url: meta.connection_url,
          connection_id: meta.connection_id,
          connection_name: meta.connection_name,
          sql_query: meta.sql_query,
          mode: 'drop', // Frische Daten übernehmen
          max_rows: 50000
        })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'SQL-Sync fehlgeschlagen');
      }

      await this.loadData();
    } catch (err) {
      alert(`Fehler beim Aktualisieren: ${err.message}`);
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  // ==========================================
  // IN-PLACE SQL IMPORT ASSISTENT (WIZARD)
  // ==========================================

  async openSqlWizard(poolId = null) {
    if (poolId) {
      this.selectedPoolId = poolId;
    }
    await this.loadDbConnections();
    const currentPool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;

    if (currentPool && currentPool.metadata_json) {
      if (currentPool.metadata_json.sql_query) {
        this.wizardState.sqlQuery = currentPool.metadata_json.sql_query;
      }
      if (currentPool.metadata_json.connection_url) {
        this.wizardState.customUrl = currentPool.metadata_json.connection_url;
      }
    }

    this.activeMainView = 'sql_wizard';
    this.renderMain();
  }

  renderSqlWizard(currentPool) {
    if (!this.mainContainer) return;

    const activeConnId = this.wizardState.selectedConnectionId || (this.dbConnections[0]?.id || null);
    const schema = activeConnId ? this.wizardState.schemas[activeConnId] : null;
    const isSchemaLoading = activeConnId ? !!this.wizardState.loadingSchemas[activeConnId] : false;
    const schemaError = activeConnId ? this.wizardState.schemaErrors[activeConnId] : null;

    this.mainContainer.innerHTML = renderDatapoolsSqlWizardTemplate({
      pool: currentPool,
      pools: this.pools,
      connections: this.dbConnections,
      selectedConnectionId: activeConnId,
      schema: schema,
      isSchemaLoading: isSchemaLoading,
      schemaError: schemaError,
      expandedTables: this.wizardState.expandedTables !== false,
      expandedViews: this.wizardState.expandedViews !== false,
      expandedTableColumns: this.wizardState.expandedTableColumns || {},
      sqlQuery: this.wizardState.sqlQuery || (currentPool?.metadata_json?.sql_query || ''),
      previewData: this.wizardState.previewData,
      isPreviewLoading: this.wizardState.isPreviewLoading,
      targetMode: this.wizardState.targetMode,
      writeMode: this.wizardState.writeMode,
      newPoolName: this.wizardState.newPoolName,
      isImporting: this.wizardState.isImporting
    });

    this.refreshIcons();
    this._bindSqlWizardEvents(currentPool);

    // Monaco SQL Editor initialisieren
    if (window.monaco && window.monaco.editor) {
      const sqlHost = this.mainContainer.querySelector('#sql-monaco-host');
      const sqlTextarea = this.mainContainer.querySelector('#wizard-textarea-sql-query');
      if (sqlHost) {
        if (this.sqlMonacoInstance) {
          this.sqlMonacoInstance.dispose();
          this.sqlMonacoInstance = null;
        }
        const isDark = document.documentElement.classList.contains('dark') || !document.documentElement.classList.contains('light');
        const qVal = this.wizardState.sqlQuery || (currentPool?.metadata_json?.sql_query || (sqlTextarea ? sqlTextarea.value : ''));
        this.sqlMonacoInstance = window.monaco.editor.create(sqlHost, {
          value: qVal,
          language: 'sql',
          theme: isDark ? 'vs-dark' : 'vs',
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize: 13,
          lineNumbers: 'on',
          scrollBeyondLastLine: false,
          renderWhitespace: 'selection',
          tabSize: 2
        });

        this.sqlMonacoInstance.onDidChangeModelContent(() => {
          this.wizardState.sqlQuery = this.sqlMonacoInstance.getValue();
          if (sqlTextarea) sqlTextarea.value = this.wizardState.sqlQuery;
        });

        this.sqlMonacoInstance.addCommand(window.monaco.KeyCode.F9, () => {
          const runBtn = this.mainContainer.querySelector('#btn-wizard-run-preview');
          if (runBtn) runBtn.click();
        });

        this.sqlMonacoInstance.addCommand(window.monaco.KeyMod.CtrlCmd | window.monaco.KeyCode.Enter, () => {
          const runBtn = this.mainContainer.querySelector('#btn-wizard-run-preview');
          if (runBtn) runBtn.click();
        });
      }
    }

    if (activeConnId && !schema && !isSchemaLoading && !schemaError) {
      this.loadConnectionSchema(activeConnId, currentPool);
    }
  }

  async loadConnectionSchema(connectionId, currentPool = null) {
    if (!connectionId) return;
    this.wizardState.loadingSchemas[connectionId] = true;
    this.wizardState.schemaErrors[connectionId] = null;
    const pool = currentPool || this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
    this.renderSqlWizard(pool);

    try {
      const res = await fetch('/api/v1/tdm/connections/schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connection_id: connectionId })
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Fehler beim Laden des DB-Schemas');
      }
      const data = await res.json();
      this.wizardState.schemas[connectionId] = data;
    } catch (err) {
      this.wizardState.schemaErrors[connectionId] = err.message;
    } finally {
      this.wizardState.loadingSchemas[connectionId] = false;
      this.renderSqlWizard(pool);
    }
  }

  _bindSqlWizardEvents(currentPool) {
    if (!this.mainContainer) return;

    // Zurück zur Grid-Ansicht
    const backBtn = this.mainContainer.querySelector('#btn-wizard-back-to-grid');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        if (this.sqlMonacoInstance) {
          this.sqlMonacoInstance.dispose();
          this.sqlMonacoInstance = null;
        }
        this.activeMainView = 'grid';
        this.renderMain();
      });
    }

    // Neue Verbindung anlegen
    const addConnBtn = this.mainContainer.querySelector('#btn-wizard-add-connection');
    if (addConnBtn) {
      addConnBtn.addEventListener('click', () => {
        this.openDbConnectionsModal();
      });
    }

    // Verbindungsauswahl über Dropdown
    const connSelect = this.mainContainer.querySelector('#wizard-select-connection');
    if (connSelect) {
      connSelect.addEventListener('change', (e) => {
        const id = e.target.value;
        if (!id) return;
        this.wizardState.selectedConnectionId = id;
        if (!this.wizardState.schemas[id]) {
          this.loadConnectionSchema(id, currentPool);
        } else {
          this.renderSqlWizard(currentPool);
        }
      });
    }

    // Verbindung im Tree auswählen
    this.mainContainer.querySelectorAll('.btn-wizard-select-conn').forEach(card => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-wizard-refresh-schema')) return;
        const id = card.getAttribute('data-id');
        this.wizardState.selectedConnectionId = id;
        if (!this.wizardState.schemas[id]) {
          this.loadConnectionSchema(id, currentPool);
        } else {
          this.renderSqlWizard(currentPool);
        }
      });
    });

    // Schema neu laden Button
    this.mainContainer.querySelectorAll('.btn-wizard-refresh-schema').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-id') || this.wizardState.selectedConnectionId || (this.dbConnections[0]?.id || null);
        this.loadConnectionSchema(id, currentPool);
      });
    });

    // Ordner ein-/ausklappen
    const toggleTables = this.mainContainer.querySelector('.btn-toggle-tables');
    if (toggleTables) {
      toggleTables.addEventListener('click', () => {
        this.wizardState.expandedTables = !this.wizardState.expandedTables;
        this.renderSqlWizard(currentPool);
      });
    }

    const toggleViews = this.mainContainer.querySelector('.btn-toggle-views');
    if (toggleViews) {
      toggleViews.addEventListener('click', () => {
        this.wizardState.expandedViews = !this.wizardState.expandedViews;
        this.renderSqlWizard(currentPool);
      });
    }

    // Spalten einer Tabelle ein-/ausklappen
    this.mainContainer.querySelectorAll('.btn-toggle-table-cols').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const table = btn.getAttribute('data-table');
        if (!table) return;
        this.wizardState.expandedTableColumns = this.wizardState.expandedTableColumns || {};
        this.wizardState.expandedTableColumns[table] = !this.wizardState.expandedTableColumns[table];
        this.renderSqlWizard(currentPool);
      });
    });

    // Tabelle oder View auswählen -> SELECT * FROM ... LIMIT 1000;
    this.mainContainer.querySelectorAll('.btn-wizard-pick-object').forEach(item => {
      item.addEventListener('click', () => {
        const objName = item.getAttribute('data-name');
        this.wizardState.sqlQuery = `SELECT * FROM ${objName} LIMIT 1000;`;
        if (this.sqlMonacoInstance) {
          this.sqlMonacoInstance.setValue(this.wizardState.sqlQuery);
        }
        const txt = this.mainContainer.querySelector('#wizard-textarea-sql-query');
        if (txt) txt.value = this.wizardState.sqlQuery;

        // Direkt Vorschau ausführen
        const previewBtn = this.mainContainer.querySelector('#btn-wizard-run-preview');
        if (previewBtn) previewBtn.click();
      });
    });

    // SQL-Vorlagen / Templates
    this.mainContainer.querySelectorAll('.btn-sql-template').forEach(btn => {
      btn.addEventListener('click', () => {
        const tpl = btn.getAttribute('data-template');
        if (tpl === 'join_customers_orders') {
          this.wizardState.sqlQuery = `SELECT 
    c.customer_number,
    c.first_name,
    c.last_name,
    c.email,
    c.country,
    o.order_number,
    o.amount,
    o.currency,
    o.status,
    o.order_date
FROM customers c
JOIN orders o ON o.customer_id = c.id
ORDER BY o.id DESC
LIMIT 1000;`;
        } else if (tpl === 'customers_limit') {
          this.wizardState.sqlQuery = `SELECT id, customer_number, first_name, last_name, email, country, created_at\nFROM customers\nORDER BY id ASC\nLIMIT 1000;`;
        } else if (tpl === 'orders_by_status') {
          this.wizardState.sqlQuery = `SELECT status, currency, COUNT(*) AS total_orders, ROUND(SUM(amount), 2) AS total_revenue, ROUND(AVG(amount), 2) AS avg_amount\nFROM orders\nGROUP BY status, currency\nORDER BY total_orders DESC;`;
        }
        if (this.sqlMonacoInstance) {
          this.sqlMonacoInstance.setValue(this.wizardState.sqlQuery);
        }
        const txt = this.mainContainer.querySelector('#wizard-textarea-sql-query');
        if (txt) txt.value = this.wizardState.sqlQuery;
        const runBtn = this.mainContainer.querySelector('#btn-wizard-run-preview');
        if (runBtn) runBtn.click();
      });
    });

    // Editor leeren
    const clearBtn = this.mainContainer.querySelector('#btn-wizard-clear-sql');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        this.wizardState.sqlQuery = '';
        if (this.sqlMonacoInstance) {
          this.sqlMonacoInstance.setValue('');
        }
        const txt = this.mainContainer.querySelector('#wizard-textarea-sql-query');
        if (txt) {
          txt.value = '';
          txt.focus();
        }
      });
    }

    // Schnell-Filter Buttons (LIMIT 100, LIMIT 1000, LIMIT 10000, COUNT(*))
    this.mainContainer.querySelectorAll('.btn-sql-snippet').forEach(btn => {
      btn.addEventListener('click', () => {
        const snip = btn.getAttribute('data-snippet');
        let currentQ = this.sqlMonacoInstance ? this.sqlMonacoInstance.getValue() : this.wizardState.sqlQuery;
        let q = (currentQ || 'SELECT * FROM customers').trim();
        q = q.replace(/;+\s*$/, '').trim();
        if (snip === 'count') {
          q = `SELECT COUNT(*) AS total_count FROM (${q}) AS sub_query;`;
        } else {
          q = q.replace(/LIMIT\s+\d+/i, '').trim();
          if (snip === 'limit100') q += ' LIMIT 100;';
          else if (snip === 'limit1000') q += ' LIMIT 1000;';
          else if (snip === 'limit10000') q += ' LIMIT 10000;';
        }
        this.wizardState.sqlQuery = q;
        if (this.sqlMonacoInstance) {
          this.sqlMonacoInstance.setValue(q);
        }
        const txt = this.mainContainer.querySelector('#wizard-textarea-sql-query');
        if (txt) txt.value = q;
      });
    });

    // Query Textarea & Tastatur-Shortcuts (F9 / Ctrl+Enter)
    const queryTextarea = this.mainContainer.querySelector('#wizard-textarea-sql-query');
    if (queryTextarea) {
      queryTextarea.addEventListener('input', (e) => {
        this.wizardState.sqlQuery = e.target.value;
      });
      queryTextarea.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          const previewBtn = this.mainContainer.querySelector('#btn-wizard-run-preview');
          if (previewBtn) previewBtn.click();
        } else if (e.key === 'F9') {
          e.preventDefault();
          const previewBtn = this.mainContainer.querySelector('#btn-wizard-run-preview');
          if (previewBtn) previewBtn.click();
        }
      });
    }

    // Radio: Target Mode & Write Mode
    this.mainContainer.querySelectorAll('input[name="wizard_target_mode"]').forEach(r => {
      r.addEventListener('change', (e) => {
        this.wizardState.targetMode = e.target.value;
        const newPoolInput = this.mainContainer.querySelector('#wizard-input-new-pool-name');
        const writeModeBox = this.mainContainer.querySelector('#wizard-write-mode-box');
        if (e.target.value === 'new') {
          if (newPoolInput) {
            newPoolInput.classList.remove('opacity-40', 'pointer-events-none');
            newPoolInput.focus();
            newPoolInput.select();
            if (!this.wizardState.newPoolName) {
              this.wizardState.newPoolName = newPoolInput.value.trim();
            }
          }
          if (writeModeBox) writeModeBox.classList.add('hidden');
        } else {
          if (newPoolInput) newPoolInput.classList.add('opacity-40', 'pointer-events-none');
          if (writeModeBox) writeModeBox.classList.remove('hidden');
        }
      });
    });

    this.mainContainer.querySelectorAll('input[name="wizard_write_mode"]').forEach(r => {
      r.addEventListener('change', (e) => {
        this.wizardState.writeMode = e.target.value;
      });
    });

    const newPoolInput = this.mainContainer.querySelector('#wizard-input-new-pool-name');
    if (newPoolInput) {
      if (!this.wizardState.newPoolName && newPoolInput.value) {
        this.wizardState.newPoolName = newPoolInput.value.trim();
      }
      newPoolInput.addEventListener('input', (e) => {
        this.wizardState.newPoolName = e.target.value.trim();
      });
    }

    // Vorschau ausführen
    const previewBtn = this.mainContainer.querySelector('#btn-wizard-run-preview');
    if (previewBtn) {
      previewBtn.addEventListener('click', async () => {
        const activeConnId = this.wizardState.selectedConnectionId || (this.dbConnections[0]?.id || null);
        const query = (this.sqlMonacoInstance ? this.sqlMonacoInstance.getValue() : this.wizardState.sqlQuery) || (currentPool?.metadata_json?.sql_query || '');

        if (!activeConnId || !query.trim()) {
          alert('Bitte wählen Sie eine Verbindung und geben Sie eine SQL-Abfrage an.');
          return;
        }

        this.wizardState.sqlQuery = query;
        this.wizardState.isPreviewLoading = true;
        this.renderSqlWizard(currentPool);

        try {
          const res = await fetch('/api/v1/tdm/sql/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ connection_id: activeConnId, sql_query: query.trim(), limit: 50 })
          });

          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler bei der SQL-Vorschau');
          }

          this.wizardState.previewData = await res.json();
        } catch (err) {
          alert(`SQL-Fehler: ${err.message}`);
        } finally {
          this.wizardState.isPreviewLoading = false;
          this.renderSqlWizard(currentPool);
        }
      });
    }

    // Import in Redis übernehmen & Query sichern
    const executeBtn = this.mainContainer.querySelector('#btn-wizard-execute-import');
    if (executeBtn) {
      executeBtn.addEventListener('click', async () => {
        const activeConnId = this.wizardState.selectedConnectionId || (this.dbConnections[0]?.id || null);
        const query = (this.sqlMonacoInstance ? this.sqlMonacoInstance.getValue() : this.wizardState.sqlQuery) || (currentPool?.metadata_json?.sql_query || '');

        const targetRadio = this.mainContainer.querySelector('input[name="wizard_target_mode"]:checked');
        const targetMode = targetRadio ? targetRadio.value : this.wizardState.targetMode;
        const newPoolInputEl = this.mainContainer.querySelector('#wizard-input-new-pool-name');
        const newPoolName = (newPoolInputEl ? newPoolInputEl.value.trim() : '') || (this.wizardState.newPoolName ? this.wizardState.newPoolName.trim() : '');

        if (!activeConnId || !query.trim()) {
          alert('Bitte wählen Sie eine Verbindung und geben Sie eine SQL-Abfrage an.');
          return;
        }

        if (targetMode === 'new' && !newPoolName) {
          alert('Bitte geben Sie einen Tabellennamen für die neu anzulegende Tabelle ein.');
          if (newPoolInputEl) {
            newPoolInputEl.classList.remove('opacity-40', 'pointer-events-none');
            newPoolInputEl.focus();
          }
          return;
        }

        this.wizardState.isImporting = true;
        this.renderSqlWizard(currentPool);

        try {
          const payload = {
            connection_id: activeConnId,
            sql_query: query.trim(),
            mode: this.wizardState.writeMode,
            max_rows: 50000
          };

          if (targetMode === 'new') {
            payload.new_pool_name = newPoolName;
          } else if (currentPool) {
            payload.pool_id = currentPool.id;
          }

          const res = await fetch('/api/v1/tdm/sql/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim SQL-Import');
          }

          const data = await res.json();
          alert(`Erfolg: ${data.total_rows || 0} Zeilen für Tabelle "${data.pool_name}" importiert und SQL-Query gesichert.`);

          this.selectedPoolId = data.pool_id;
          this.activeMainView = 'grid';
          this.wizardState.previewData = null;
          this.wizardState.isImporting = false;
          await this.loadData();
        } catch (err) {
          alert(`Import fehlgeschlagen: ${err.message}`);
          this.wizardState.isImporting = false;
          this.renderSqlWizard(currentPool);
        }
      });
    }
  }

  async loadLuaScripts() {
    try {
      const res = await fetch('/api/v1/tdm/lua-scripts');
      if (res.ok) {
        this.luaScripts = await res.json();
      }
    } catch (e) {
      console.warn('[TDM] loadLuaScripts failed:', e);
    }
  }

  getUsedVirtualFunctions() {
    const used = [];
    const seen = new Set();
    if (!this.pools) return used;

    for (const pool of this.pools) {
      const cols = pool.columns || [];
      for (const col of cols) {
        if (col.data_type === 'virtual') {
          const cfg = col.generator_config_json || {};
          let matched = null;
          if (cfg.script_id) {
            matched = (this.luaScripts || []).find(s => String(s.id) === String(cfg.script_id));
          }
          if (!matched && cfg.script_name) {
            matched = (this.luaScripts || []).find(s => s.name === cfg.script_name);
          }

          if (matched) {
            const key = `${matched.id}_${pool.name}_${col.column_name}`;
            if (!seen.has(key)) {
              seen.add(key);
              used.push({
                ...matched,
                pool_id: pool.id,
                pool_name: pool.name,
                column_name: col.column_name,
                gen_type: col.generator_type
              });
            }
          } else if (cfg.lua_script) {
            const customId = `custom_${pool.id}_${col.column_name}`;
            if (!seen.has(customId)) {
              seen.add(customId);
              used.push({
                id: customId,
                name: `${pool.name}_${col.column_name}`,
                display_name: `${col.column_name} (${pool.name})`,
                category: 'Aktiv in Verwendung',
                description: `Benutzerdefiniertes Inline-Skript für ${pool.name}.${col.column_name}`,
                script_code: cfg.lua_script,
                sample_params: { keys: cfg.keys || [], argv: cfg.argv || [] },
                is_builtin: false,
                pool_id: pool.id,
                pool_name: pool.name,
                column_name: col.column_name,
                gen_type: 'custom_lua'
              });
            }
          } else {
            const genId = `gen_${pool.id}_${col.column_name}`;
            if (!seen.has(genId)) {
              seen.add(genId);

              // Standard-Generatoren erhalten echten, lauffähigen und editierbaren Lua-Code
              let code = '';
              let keys = [];
              let argv = [];

              if (col.generator_type === 'seq') {
                const redisKey = `tdm:${pool.name}:${col.column_name}`;
                keys = [redisKey];
                argv = ['1', '1'];
                code = `-- Sequenz-Generator für ${pool.name}.${col.column_name}
-- KEYS[1]: Redis Key für den Zähler (z. B. ${redisKey})
-- ARGV[1]: Startwert (Standard: 1)
-- ARGV[2]: Schrittweite (Standard: 1)

local key = KEYS[1] or "${redisKey}"
local start_val = tonumber(ARGV[1]) or 1
local step = tonumber(ARGV[2]) or 1

local current = redis.call('GET', key)
if not current then
    redis.call('SET', key, start_val)
    return tostring(start_val)
else
    local next_val = redis.call('INCRBY', key, step)
    return tostring(next_val)
end`;
              } else if (col.generator_type === 'rnd_string') {
                const prefix = cfg.prefix || 'tok_';
                const length = String(cfg.length || 8);
                argv = [prefix, length];
                code = `-- Zufalls-String Generator für ${pool.name}.${col.column_name}
-- ARGV[1]: Präfix (z. B. "${prefix}")
-- ARGV[2]: Länge des Zufallsteils (z. B. ${length})

local prefix = ARGV[1] or "${prefix}"
local length = tonumber(ARGV[2]) or ${length}

local chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
local str = ""
for i = 1, length do
    local rand_idx = math.random(1, #chars)
    str = str .. string.sub(chars, rand_idx, rand_idx)
end
return prefix .. str`;
              } else if (col.generator_type === 'rnd_int') {
                const minVal = String(cfg.min !== undefined ? cfg.min : 1000);
                const maxVal = String(cfg.max !== undefined ? cfg.max : 9999);
                argv = [minVal, maxVal];
                code = `-- Zufallszahlen Generator für ${pool.name}.${col.column_name}
-- ARGV[1]: Minimalwert (z. B. ${minVal})
-- ARGV[2]: Maximalwert (z. B. ${maxVal})

local min_val = tonumber(ARGV[1]) or ${minVal}
local max_val = tonumber(ARGV[2]) or ${maxVal}
return tostring(math.random(min_val, max_val))`;
              } else if (col.generator_type === 'date_time') {
                code = `-- Zeitstempel Generator für ${pool.name}.${col.column_name}
-- Liefert aktuelle Unix-Sekunden von Redis
local t = redis.call('TIME')
return tostring(t[1])`;
              } else {
                code = `-- Generator für ${pool.name}.${col.column_name} (${col.generator_type})
local prefix = ARGV[1] or "val_"
local t = redis.call('TIME')
return prefix .. tostring(t[1])`;
              }

              used.push({
                id: genId,
                name: `${pool.name}_${col.column_name}`,
                display_name: `${col.column_name} (${pool.name})`,
                category: 'Aktiv in Verwendung',
                description: `Generator (${col.generator_type}) für Tabelle ${pool.name}, Spalte ${col.column_name}`,
                script_code: code,
                sample_params: { keys, argv },
                is_builtin: false,
                pool_id: pool.id,
                pool_name: pool.name,
                column_name: col.column_name,
                gen_type: col.generator_type
              });
            }
          }
        }
      }
    }
    return used;
  }

  async openLuaLibraryView(selectScriptId = null) {
    if (!this.luaScripts || this.luaScripts.length === 0) {
      await this.loadLuaScripts();
    }

    if (selectScriptId) {
      this.activeLuaScriptId = selectScriptId;
      this.isNewLuaScript = false;
    }

    this.activeMainView = 'lua_library';
    this.renderMain();
  }

  async openLuaLibraryModal(selectScriptId = null) {
    // Weiterleitung auf die In-Place Workbench (ohne modale Box)
    await this.openLuaLibraryView(selectScriptId);
  }

  async renderLuaLibraryView(currentPool) {
    if (!this.mainContainer) return;

    if (!this.luaScripts || this.luaScripts.length === 0) {
      await this.loadLuaScripts();
    }

    const usedScripts = this.getUsedVirtualFunctions();
    let activeScript = null;

    if (this.activeLuaScriptId) {
      activeScript = usedScripts.find(s => String(s.id) === String(this.activeLuaScriptId)) ||
                     this.luaScripts.find(s => String(s.id) === String(this.activeLuaScriptId)) || null;
    }
    if (!activeScript && !this.isNewLuaScript) {
      activeScript = usedScripts[0] || this.luaScripts[0] || null;
      if (activeScript) this.activeLuaScriptId = activeScript.id;
    }

    const categories = Array.from(new Set(this.luaScripts.map(s => s.category).filter(Boolean)));

    this.mainContainer.innerHTML = renderLuaLibraryViewTemplate({
      scripts: this.luaScripts,
      usedScripts,
      activeScript,
      isNew: this.isNewLuaScript,
      testResult: this.luaTestResult,
      activeCategory: this.activeLuaCategory || 'Alle',
      categories,
      searchQuery: this.luaSearchQuery || ''
    });

    this.refreshIcons();

    // Monaco Editor für Lua mit hoher Kontrast-Darstellung initialisieren
    if (window.monaco && window.monaco.editor) {
      const host = this.mainContainer.querySelector('#lua-monaco-host');
      const textarea = this.mainContainer.querySelector('#input-lua-code');
      if (host) {
        if (this.luaMonacoInstance) {
          this.luaMonacoInstance.dispose();
          this.luaMonacoInstance = null;
        }
        const isDark = document.documentElement.classList.contains('dark') || !document.documentElement.classList.contains('light');
        const codeVal = this.isNewLuaScript ? LUA_BOILERPLATES.counter.code : (activeScript?.script_code || (textarea ? textarea.value : ''));
        this.luaMonacoInstance = window.monaco.editor.create(host, {
          value: codeVal,
          language: 'lua',
          theme: isDark ? 'vs-dark' : 'vs',
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize: 13,
          lineNumbers: 'on',
          scrollBeyondLastLine: false,
          renderWhitespace: 'selection',
          tabSize: 4
        });

        this.luaMonacoInstance.onDidChangeModelContent(() => {
          if (textarea) textarea.value = this.luaMonacoInstance.getValue();
        });
      }
    }

    this._bindLuaLibraryViewEvents(activeScript, currentPool);
  }

  _bindLuaLibraryViewEvents(activeScript, currentPool) {
    if (!this.mainContainer) return;

    // 1. Zurück zur Daten-Tabelle
    const backBtn = this.mainContainer.querySelector('#btn-lua-back-to-grid');
    const cancelBtn = this.mainContainer.querySelector('#btn-lua-cancel');
    const handleBack = () => {
      if (this.luaMonacoInstance) {
        this.luaMonacoInstance.dispose();
        this.luaMonacoInstance = null;
      }
      this.activeMainView = 'grid';
      this.renderMain();
    };
    if (backBtn) backBtn.addEventListener('click', handleBack);
    if (cancelBtn) cancelBtn.addEventListener('click', handleBack);

    // 2. Kategorie-Filter & Suche
    const catFilter = this.mainContainer.querySelector('#select-lua-category-filter');
    if (catFilter) {
      catFilter.addEventListener('change', (e) => {
        this.activeLuaCategory = e.target.value;
        this.renderLuaLibraryView(currentPool);
      });
    }

    const searchInput = this.mainContainer.querySelector('#input-lua-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.luaSearchQuery = e.target.value;
        this.renderLuaLibraryView(currentPool);
      });
    }

    // 3. Klick auf Funktion (sowohl aktiv verwendete als auch Bibliotheks-Funktionen)
    this.mainContainer.querySelectorAll('.lua-script-item').forEach(item => {
      item.addEventListener('click', () => {
        this.activeLuaScriptId = item.getAttribute('data-script-id');
        this.isNewLuaScript = false;
        this.luaTestResult = null;
        this.renderLuaLibraryView(currentPool);
      });
    });

    // 4. "Neue Funktion schreiben"
    const newBtn = this.mainContainer.querySelector('#btn-lua-new-script');
    const newEmptyBtn = this.mainContainer.querySelector('#btn-lua-new-script-empty');
    const handleNew = () => {
      this.isNewLuaScript = true;
      this.activeLuaScriptId = null;
      this.luaTestResult = null;
      this.renderLuaLibraryView(currentPool);
    };
    if (newBtn) newBtn.addEventListener('click', handleNew);
    if (newEmptyBtn) newEmptyBtn.addEventListener('click', handleNew);

    // 5. Code-Editor & Boilerplate einfügen
    const applyBpBtn = this.mainContainer.querySelector('#btn-lua-apply-boilerplate');
    const bpSelect = this.mainContainer.querySelector('#select-lua-boilerplate');

    if (applyBpBtn && bpSelect) {
      applyBpBtn.addEventListener('click', () => {
        const bpKey = bpSelect.value;
        const bp = LUA_BOILERPLATES[bpKey] || LUA_BOILERPLATES.counter;
        if (this.luaMonacoInstance) {
          this.luaMonacoInstance.setValue(bp.code);
        } else {
          const codeArea = this.mainContainer.querySelector('#input-lua-code');
          if (codeArea) codeArea.value = bp.code;
        }

        if (this.isNewLuaScript) {
          const nameInput = this.mainContainer.querySelector('#input-lua-name');
          const dispInput = this.mainContainer.querySelector('#input-lua-display-name');
          const catInput = this.mainContainer.querySelector('#input-lua-category');
          if (nameInput && !nameInput.value) nameInput.value = `${bp.name}_gen`;
          if (dispInput && !dispInput.value) dispInput.value = bp.label;
          if (catInput && (!catInput.value || catInput.value === 'Generatoren')) catInput.value = bp.category;
        }
      });
    }

    // 6. Testlauf ausführen (Redis Master)
    const runTestBtn = this.mainContainer.querySelector('#btn-lua-run-test');
    if (runTestBtn) {
      runTestBtn.addEventListener('click', async () => {
        const code = this.luaMonacoInstance 
          ? this.luaMonacoInstance.getValue() 
          : (this.mainContainer.querySelector('#input-lua-code')?.value || '');
        const keysRaw = this.mainContainer.querySelector('#input-lua-test-keys')?.value || '';
        const argvRaw = this.mainContainer.querySelector('#input-lua-test-argv')?.value || '';

        const keys = keysRaw.split(',').map(s => s.trim()).filter(Boolean);
        const argv = argvRaw.split(',').map(s => s.trim()).filter(Boolean);

        const pool = currentPool || this.pools.find(p => String(p.id) === String(this.selectedPoolId));

        runTestBtn.disabled = true;
        runTestBtn.innerHTML = '<i data-lucide="refresh-cw" class="w-3.5 h-3.5 animate-spin"></i><span>Wird ausgeführt...</span>';
        this.refreshIcons();

        try {
          const res = await fetch('/api/v1/tdm/lua-scripts/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              script_code: code,
              keys,
              argv,
              instance_id: pool?.instance_id || this.selectedInstanceId
            })
          });
          if (res.ok) {
            this.luaTestResult = await res.json();
          } else {
            const err = await res.json();
            this.luaTestResult = { success: false, error: err.detail || 'Fehler beim Testlauf', execution_time_ms: 0 };
          }
        } catch (e) {
          this.luaTestResult = { success: false, error: e.message, execution_time_ms: 0 };
        } finally {
          const resBox = this.mainContainer.querySelector('#lua-test-result-container');
          if (resBox) {
            resBox.innerHTML = renderLuaTestResultTemplate(this.luaTestResult);
          }
          runTestBtn.disabled = false;
          runTestBtn.innerHTML = '<i data-lucide="play" class="w-3.5 h-3.5"></i><span>Skript in Redis ausführen</span>';
          this.refreshIcons();
        }
      });
    }

    // 7. Speichern
    const saveBtn = this.mainContainer.querySelector('#btn-lua-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        const name = this.mainContainer.querySelector('#input-lua-name')?.value.trim();
        const displayName = this.mainContainer.querySelector('#input-lua-display-name')?.value.trim();
        const category = this.mainContainer.querySelector('#input-lua-category')?.value.trim();
        const description = this.mainContainer.querySelector('#input-lua-description')?.value.trim();
        const scriptCode = this.luaMonacoInstance 
          ? this.luaMonacoInstance.getValue() 
          : (this.mainContainer.querySelector('#input-lua-code')?.value || '');

        const keysRaw = this.mainContainer.querySelector('#input-lua-test-keys')?.value || '';
        const argvRaw = this.mainContainer.querySelector('#input-lua-test-argv')?.value || '';
        const keys = keysRaw.split(',').map(s => s.trim()).filter(Boolean);
        const argv = argvRaw.split(',').map(s => s.trim()).filter(Boolean);

        if (!name || !displayName || !scriptCode) {
          alert('Bitte füllen Sie Name, Anzeigename und Skriptcode aus.');
          return;
        }

        const payload = {
          name,
          display_name: displayName,
          category: category || 'Generatoren',
          description,
          script_code: scriptCode,
          sample_params: { keys, argv }
        };

        saveBtn.disabled = true;
        try {
          let res;
          const isRealCustom = activeScript && !String(activeScript.id).startsWith('custom_') && !String(activeScript.id).startsWith('gen_');
          if (this.isNewLuaScript || !isRealCustom) {
            res = await fetch('/api/v1/tdm/lua-scripts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
          } else {
            res = await fetch(`/api/v1/tdm/lua-scripts/${activeScript.id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
          }

          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Speichern');
          }

          const saved = await res.json();

          // Wenn das Skript zu einer Spalte eines Datenpools gehört, auch direkt den Spaltengenerator aktualisieren
          if (activeScript && activeScript.pool_id && activeScript.column_name) {
            try {
              await fetch(`/api/v1/tdm/pools/${activeScript.pool_id}/columns/${activeScript.column_name}/generator`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  generator_type: 'custom_lua',
                  generator_config: {
                    script_id: saved.id,
                    script_name: saved.name,
                    lua_script: scriptCode,
                    script_code: scriptCode,
                    keys,
                    argv
                  }
                })
              });
              const p = this.pools?.find(item => String(item.id) === String(activeScript.pool_id));
              if (p) {
                const c = p.columns?.find(col => col.column_name === activeScript.column_name);
                if (c) {
                  c.generator_type = 'custom_lua';
                  c.generator_config_json = {
                    script_id: saved.id,
                    script_name: saved.name,
                    lua_script: scriptCode,
                    script_code: scriptCode,
                    keys,
                    argv
                  };
                }
              }
            } catch (colErr) {
              console.error('Fehler beim Aktualisieren des Spaltengenerators:', colErr);
            }
          }

          await this.loadLuaScripts();
          this.activeLuaScriptId = saved.id;
          this.isNewLuaScript = false;
          alert(`Erfolg: Lua-Funktion "${saved.display_name}" gespeichert.`);
          this.renderLuaLibraryView(currentPool);
        } catch (err) {
          alert(`Fehler beim Speichern des Lua-Skripts: ${err.message}`);
          saveBtn.disabled = false;
        }
      });
    }

    // 8. Löschen
    const delBtn = this.mainContainer.querySelector('#btn-lua-delete');
    if (delBtn && activeScript) {
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Möchten Sie die Lua-Funktion "${activeScript.display_name}" wirklich löschen?`)) {
          return;
        }
        try {
          const res = await fetch(`/api/v1/tdm/lua-scripts/${activeScript.id}`, {
            method: 'DELETE'
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler beim Löschen');
          }
          await this.loadLuaScripts();
          this.activeLuaScriptId = this.luaScripts.length > 0 ? this.luaScripts[0].id : null;
          this.isNewLuaScript = false;
          this.renderLuaLibraryView(currentPool);
        } catch (err) {
          alert(`Löschen fehlgeschlagen: ${err.message}`);
        }
      });
    }
  }

  closeModal() {
    if (this.modalContainer) {
      this.modalContainer.innerHTML = '';
    }
  }
}
