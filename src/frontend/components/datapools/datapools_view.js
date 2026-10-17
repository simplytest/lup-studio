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
  renderDatapoolsSqlWizardTemplate
} from './datapools_view.template.js';

export class DatapoolsView {
  constructor() {
    this.sidebarContainer = null;
    this.mainContainer = null;
    this.modalContainer = null;

    this.instances = [];
    this.pools = [];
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

    // DB Verbindungen & SQL Wizard State
    this.dbConnections = [];
    this.wizardState = {
      connMode: 'wizard', // 'wizard', 'saved', 'custom'
      dbType: 'postgres', // 'postgres', 'mysql', 'sqlite', 'oracle', 'mssql', 'generic'
      host: 'localhost',
      port: '5432',
      database: '',
      user: 'postgres',
      password: '',
      oracleSid: 'XE',
      filePath: './data.sqlite',
      customUrl: '',
      saveProfile: false,
      profileName: '',
      testResult: null,
      isTesting: false,
      sqlQuery: '',
      previewData: null,
      isPreviewLoading: false,
      targetMode: 'current',
      writeMode: 'append',
      newPoolName: '',
      isImporting: false
    };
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
      // 1. Instanzen & Pools laden
      const [instRes, poolsRes] = await Promise.all([
        fetch('/api/v1/tdm/instances'),
        fetch('/api/v1/tdm/pools')
      ]);

      if (instRes.ok) this.instances = await instRes.json();
      if (poolsRes.ok) this.pools = await poolsRes.json();

      if (!this.selectedInstanceId && this.instances.length > 0) {
        const def = this.instances.find(i => i.is_default) || this.instances[0];
        this.selectedInstanceId = def.id;
      }

      if (!this.selectedPoolId && this.pools.length > 0) {
        this.selectedPoolId = this.pools[0].id;
      }

      if (this.selectedPoolId) {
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
      selectedPoolId: this.selectedPoolId,
      selectedInstanceId: this.selectedInstanceId,
      searchQuery: this.searchQuery,
      sidebarWidth: this.sidebarWidth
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

    this.mainContainer.innerHTML = renderDatapoolsMainTemplate({
      pool: currentPool,
      gridData: this.gridData,
      isLoading: this.isLoading,
      isInspectorOpen: this.isInspectorOpen,
      inspectorWidth: this.inspectorWidth,
      activeColumnName: this.activeColumnName,
      isEditingName: this.isEditingName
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

    // Pool-Auswahl im Baum
    this.sidebarContainer.querySelectorAll('.tree-pool-item').forEach(el => {
      el.addEventListener('click', async () => {
        const poolId = el.getAttribute('data-pool-id');
        this.selectedPoolId = poolId;
        this.page = 1;
        this.activeColumnName = null;
        this.isLoading = true;
        this.renderMain();
        await this.loadGridData();
        this.isLoading = false;
        this.render();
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

    // Header: SQL Import-Assistent öffnen (In-Place)
    const sqlWizardBtn = this.mainContainer.querySelector('#btn-open-sql-wizard');
    if (sqlWizardBtn) {
      sqlWizardBtn.addEventListener('click', () => {
        const poolId = sqlWizardBtn.getAttribute('data-pool-id');
        this.openSqlWizard(poolId);
      });
    }

    // Header: SQL Query / Import Modal öffnen (Kompatibilität)
    const sqlQueryBtn = this.mainContainer.querySelector('#btn-open-sql-query-modal');
    if (sqlQueryBtn) {
      sqlQueryBtn.addEventListener('click', () => {
        const poolId = sqlQueryBtn.getAttribute('data-pool-id');
        this.openSqlWizard(poolId);
      });
    }

    // Header: SQL Refresh (Query erneut ausführen)
    const sqlRefreshBtn = this.mainContainer.querySelector('#btn-sql-refresh');
    if (sqlRefreshBtn) {
      sqlRefreshBtn.addEventListener('click', () => {
        const poolId = sqlRefreshBtn.getAttribute('data-pool-id');
        this.refreshPoolFromSql(poolId);
      });
    }

    // Auf Prod replizieren
    const replBtn = this.mainContainer.querySelector('#btn-replicate-to-prod');
    if (replBtn) {
      replBtn.addEventListener('click', () => {
        const poolId = replBtn.getAttribute('data-pool-id');
        this.replicatePool(poolId);
      });
    }

    // Logische Zeile testen
    const testRowBtn = this.mainContainer.querySelector('#btn-test-logical-row');
    if (testRowBtn) {
      testRowBtn.addEventListener('click', () => {
        const poolId = testRowBtn.getAttribute('data-pool-id');
        this.openTestFeedModal(poolId);
      });
    }

    // Importieren
    const importBtn = this.mainContainer.querySelector('#btn-open-import-modal');
    if (importBtn) {
      importBtn.addEventListener('click', () => {
        const pool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
        this.openImportModal(pool);
      });
    }

    // CSV Export
    const exportCsvBtn = this.mainContainer.querySelector('#btn-export-csv');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', () => {
        const poolId = exportCsvBtn.getAttribute('data-pool-id');
        this.downloadPoolCsv(poolId);
      });
    }

    // k6 Snippet Modal
    const k6SnippetBtn = this.mainContainer.querySelector('#btn-open-k6-snippet-modal');
    if (k6SnippetBtn) {
      k6SnippetBtn.addEventListener('click', () => {
        const currentPool = this.pools.find(p => String(p.id) === String(this.selectedPoolId));
        const cols = (this.gridData && this.gridData.columns) ? this.gridData.columns : (currentPool?.columns || []);
        if (currentPool) {
          this.openK6SnippetModal(currentPool, cols);
        }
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
          ['seq', 'rnd_int', 'rnd_string', 'date_time'].forEach(g => {
            const el = formInspectorAddCol.querySelector(`#inspector-gen-${g}`);
            if (el) {
              if (g === val) el.classList.remove('hidden');
              else el.classList.add('hidden');
            }
          });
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
    if (!confirm(`Tabelle "${pool ? pool.name : ''}" und alle zugehörigen Daten wirklich unwiderruflich löschen?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}`, { method: 'DELETE' });
      if (res.ok) {
        this.selectedPoolId = null;
        await this.loadData();
      }
    } catch (err) {
      alert(`Fehler beim Löschen: ${err.message}`);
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

  openImportModal(pool = null) {
    this.modalContainer.innerHTML = renderImportCsvModalTemplate({
      pool: pool,
      pools: this.pools
    });
    this.refreshIcons();

    const form = this.modalContainer.querySelector('#form-import-csv');
    const filePicker = this.modalContainer.querySelector('#input-csv-file-picker');
    const textArea = this.modalContainer.querySelector('#textarea-csv-content');
    const newPoolWrapper = this.modalContainer.querySelector('#wrapper-new-pool-name');
    const newPoolInput = this.modalContainer.querySelector('#input-new-pool-name');
    const radioChoices = form.querySelectorAll('input[name="target_choice"]');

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
    if (filePicker) {
      filePicker.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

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

      if (!csvContent || csvContent.trim() === '') {
        alert('Bitte geben Sie CSV-Inhalt an oder wählen Sie eine Datei.');
        return;
      }

      try {
        if (targetChoice === 'existing' && pool) {
          // In bestehenden Pool importieren
          const res = await fetch(`/api/v1/tdm/pools/${pool.id}/import/csv`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              csv_content: csvContent,
              import_mode: importMode,
              has_header: hasHeader
            })
          });
          if (res.ok) {
            const data = await res.json();
            alert(`Import erfolgreich: ${data.items_imported} Datensätze importiert.`);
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
              csv_content: csvContent,
              import_mode: importMode,
              has_header: hasHeader
            })
          });
          if (res.ok) {
            const data = await res.json();
            alert(`Import erfolgreich: Neue Tabelle '${data.pool_name}' mit ${data.items_imported} Datensätzen erstellt.`);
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
            const err = await res.json();
            alert(`Feed Fehler: ${err.detail || 'Unbekannt'}`);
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

  getLiveWizardUrl() {
    const s = this.wizardState;
    if (s.connMode === 'saved') {
      const saved = this.dbConnections.find(c => String(c.id) === String(s.selectedConnectionId));
      return saved ? saved.connection_url : (this.dbConnections[0]?.connection_url || '');
    } else if (s.connMode === 'custom') {
      return s.customUrl;
    } else {
      const cleanHost = s.host || 'localhost';
      const cleanUser = s.user || '';
      const cleanPass = s.password ? encodeURIComponent(s.password) : '';
      const authPart = cleanUser ? (cleanPass ? `${cleanUser}:${cleanPass}@` : `${cleanUser}@`) : '';

      if (s.dbType === 'postgres') {
        return `postgresql://${authPart}${cleanHost}:${s.port || '5432'}/${s.database || 'mydb'}`;
      } else if (s.dbType === 'mysql') {
        return `mysql+pymysql://${authPart}${cleanHost}:${s.port || '3306'}/${s.database || 'mydb'}`;
      } else if (s.dbType === 'sqlite') {
        return `sqlite:///${s.filePath || './data.sqlite'}`;
      } else if (s.dbType === 'oracle') {
        return `oracle+cx_oracle://${authPart}${cleanHost}:${s.port || '1521'}/?service_name=${s.oracleSid || 'XE'}`;
      } else if (s.dbType === 'mssql') {
        return `mssql+pyodbc://${authPart}${cleanHost}:${s.port || '1433'}/${s.database || 'mydb'}?driver=ODBC+Driver+17+for+SQL+Server`;
      } else {
        return s.customUrl || 'postgresql://user:pass@localhost:5432/mydb';
      }
    }
  }

  renderSqlWizard(currentPool) {
    if (!this.mainContainer) return;

    this.mainContainer.innerHTML = renderDatapoolsSqlWizardTemplate({
      pool: currentPool,
      pools: this.pools,
      connections: this.dbConnections,
      selectedConnectionId: this.wizardState.selectedConnectionId || (this.dbConnections[0]?.id || null),
      connMode: this.wizardState.connMode,
      dbType: this.wizardState.dbType,
      host: this.wizardState.host,
      port: this.wizardState.port,
      database: this.wizardState.database,
      user: this.wizardState.user,
      password: this.wizardState.password,
      oracleSid: this.wizardState.oracleSid,
      filePath: this.wizardState.filePath,
      customUrl: this.wizardState.customUrl,
      saveProfile: this.wizardState.saveProfile,
      profileName: this.wizardState.profileName,
      testResult: this.wizardState.testResult,
      isTesting: this.wizardState.isTesting,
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
  }

  _bindSqlWizardEvents(currentPool) {
    if (!this.mainContainer) return;

    // Zurück zur Grid-Ansicht
    const backBtn = this.mainContainer.querySelector('#btn-wizard-back-to-grid');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        this.activeMainView = 'grid';
        this.renderMain();
      });
    }

    // Verbindungsmodus wechseln (Wizard, Saved, Custom)
    this.mainContainer.querySelectorAll('.btn-conn-mode').forEach(btn => {
      btn.addEventListener('click', () => {
        this.wizardState.connMode = btn.getAttribute('data-mode');
        this.wizardState.testResult = null;
        this.renderSqlWizard(currentPool);
      });
    });

    // DB-Typ wählen (PostgreSQL, MySQL, SQLite, Oracle, MSSQL, Andere)
    this.mainContainer.querySelectorAll('.btn-select-db-type').forEach(btn => {
      btn.addEventListener('click', () => {
        const db = btn.getAttribute('data-db');
        this.wizardState.dbType = db;
        if (db === 'postgres') {
          this.wizardState.port = '5432';
          if (!this.wizardState.user) this.wizardState.user = 'postgres';
        } else if (db === 'mysql') {
          this.wizardState.port = '3306';
          if (!this.wizardState.user) this.wizardState.user = 'root';
        } else if (db === 'oracle') {
          this.wizardState.port = '1521';
          if (!this.wizardState.oracleSid) this.wizardState.oracleSid = 'XE';
        } else if (db === 'mssql') {
          this.wizardState.port = '1433';
          if (!this.wizardState.user) this.wizardState.user = 'sa';
        }
        this.wizardState.testResult = null;
        this.renderSqlWizard(currentPool);
      });
    });

    // Input-Felder binden & Live Connect-String sofort aktualisieren
    const updateLiveDisplay = () => {
      const liveEl = this.mainContainer.querySelector('.select-all');
      if (liveEl && liveEl.firstElementChild) {
        liveEl.firstElementChild.textContent = this.getLiveWizardUrl();
      }
    };

    const hostInput = this.mainContainer.querySelector('#wizard-input-host');
    if (hostInput) {
      hostInput.addEventListener('input', (e) => {
        this.wizardState.host = e.target.value;
        updateLiveDisplay();
      });
    }

    const portInput = this.mainContainer.querySelector('#wizard-input-port');
    if (portInput) {
      portInput.addEventListener('input', (e) => {
        this.wizardState.port = e.target.value;
        updateLiveDisplay();
      });
    }

    const dbInput = this.mainContainer.querySelector('#wizard-input-db');
    if (dbInput) {
      dbInput.addEventListener('input', (e) => {
        this.wizardState.database = e.target.value;
        updateLiveDisplay();
      });
    }

    const sidInput = this.mainContainer.querySelector('#wizard-input-sid');
    if (sidInput) {
      sidInput.addEventListener('input', (e) => {
        this.wizardState.oracleSid = e.target.value;
        updateLiveDisplay();
      });
    }

    const userInput = this.mainContainer.querySelector('#wizard-input-user');
    if (userInput) {
      userInput.addEventListener('input', (e) => {
        this.wizardState.user = e.target.value;
        updateLiveDisplay();
      });
    }

    const passInput = this.mainContainer.querySelector('#wizard-input-pass');
    if (passInput) {
      passInput.addEventListener('input', (e) => {
        this.wizardState.password = e.target.value;
        updateLiveDisplay();
      });
    }

    const fileInput = this.mainContainer.querySelector('#wizard-input-file');
    if (fileInput) {
      fileInput.addEventListener('input', (e) => {
        this.wizardState.filePath = e.target.value;
        updateLiveDisplay();
      });
    }

    const customUrlInput = this.mainContainer.querySelector('#wizard-input-custom-url');
    if (customUrlInput) {
      customUrlInput.addEventListener('input', (e) => {
        this.wizardState.customUrl = e.target.value;
      });
    }

    // Passwort Ein-/Ausblenden
    const togglePassBtn = this.mainContainer.querySelector('#btn-wizard-toggle-pass');
    if (togglePassBtn && passInput) {
      togglePassBtn.addEventListener('click', () => {
        passInput.type = passInput.type === 'password' ? 'text' : 'password';
      });
    }

    // URL Kopieren
    const copyUrlBtn = this.mainContainer.querySelector('#btn-wizard-copy-url');
    if (copyUrlBtn) {
      copyUrlBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(this.getLiveWizardUrl());
          copyUrlBtn.innerHTML = '<i data-lucide="check" class="w-3.5 h-3.5 text-emerald-400"></i>';
          this.refreshIcons();
          setTimeout(() => {
            copyUrlBtn.innerHTML = '<i data-lucide="copy" class="w-3.5 h-3.5"></i>';
            this.refreshIcons();
          }, 1500);
        } catch (e) {
          alert('Kopieren fehlgeschlagen.');
        }
      });
    }

    // Gespeichertes Profil auswählen
    this.mainContainer.querySelectorAll('.btn-pick-saved-conn').forEach(card => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-id');
        this.wizardState.selectedConnectionId = id;
        this.wizardState.testResult = null;
        this.renderSqlWizard(currentPool);
      });
    });

    // Profil Speichern Checkbox & Name
    const saveProfileCheckbox = this.mainContainer.querySelector('#wizard-checkbox-save-profile');
    if (saveProfileCheckbox) {
      saveProfileCheckbox.addEventListener('change', (e) => {
        this.wizardState.saveProfile = e.target.checked;
        this.renderSqlWizard(currentPool);
      });
    }

    const profileNameInput = this.mainContainer.querySelector('#wizard-input-profile-name');
    if (profileNameInput) {
      profileNameInput.addEventListener('input', (e) => {
        this.wizardState.profileName = e.target.value;
      });
    }

    // Query Textarea
    const queryTextarea = this.mainContainer.querySelector('#wizard-textarea-sql-query');
    if (queryTextarea) {
      queryTextarea.addEventListener('input', (e) => {
        this.wizardState.sqlQuery = e.target.value;
      });
    }

    // Radio: Target Mode & Write Mode
    this.mainContainer.querySelectorAll('input[name="wizard_target_mode"]').forEach(r => {
      r.addEventListener('change', (e) => {
        this.wizardState.targetMode = e.target.value;
      });
    });

    this.mainContainer.querySelectorAll('input[name="wizard_write_mode"]').forEach(r => {
      r.addEventListener('change', (e) => {
        this.wizardState.writeMode = e.target.value;
      });
    });

    const newPoolInput = this.mainContainer.querySelector('#wizard-input-new-pool-name');
    if (newPoolInput) {
      newPoolInput.addEventListener('input', (e) => {
        this.wizardState.newPoolName = e.target.value;
      });
    }

    // Verbindung testen
    const testBtn = this.mainContainer.querySelector('#btn-wizard-test-conn');
    if (testBtn) {
      testBtn.addEventListener('click', async () => {
        const url = this.getLiveWizardUrl();
        if (!url) {
          alert('Bitte geben Sie die Verbindungsdaten an.');
          return;
        }

        this.wizardState.isTesting = true;
        this.renderSqlWizard(currentPool);

        const res = await this.testDbConnection(url);
        this.wizardState.isTesting = false;
        this.wizardState.testResult = res;
        this.renderSqlWizard(currentPool);
      });
    }

    // Vorschau ausführen
    const previewBtn = this.mainContainer.querySelector('#btn-wizard-run-preview');
    if (previewBtn) {
      previewBtn.addEventListener('click', async () => {
        const url = this.getLiveWizardUrl();
        const query = this.wizardState.sqlQuery || (currentPool?.metadata_json?.sql_query || '');

        if (!url || !query.trim()) {
          alert('Bitte Connect-String und SQL-Abfrage angeben.');
          return;
        }

        this.wizardState.isPreviewLoading = true;
        this.renderSqlWizard(currentPool);

        try {
          const res = await fetch('/api/v1/tdm/sql/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ connection_url: url, sql_query: query.trim(), limit: 20 })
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

    // Import ausführen & in Redis / Metadaten sichern
    const executeBtn = this.mainContainer.querySelector('#btn-wizard-execute-import');
    if (executeBtn) {
      executeBtn.addEventListener('click', async () => {
        const url = this.getLiveWizardUrl();
        const query = this.wizardState.sqlQuery || (currentPool?.metadata_json?.sql_query || '');

        if (!url || !query.trim()) {
          alert('Bitte Connect-String und SQL-Abfrage angeben.');
          return;
        }

        if (this.wizardState.targetMode === 'new' && !this.wizardState.newPoolName.trim()) {
          alert('Bitte einen Tabellennamen für die neu anzulegende Tabelle eingeben.');
          return;
        }

        this.wizardState.isImporting = true;
        this.renderSqlWizard(currentPool);

        try {
          // Profil speichern falls gewünscht
          if (this.wizardState.connMode === 'wizard' && this.wizardState.saveProfile && this.wizardState.profileName.trim()) {
            try {
              await fetch('/api/v1/tdm/connections', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  name: this.wizardState.profileName.trim(),
                  connection_url: url,
                  db_type: this.wizardState.dbType,
                  description: 'Vom SQL-Assistenten angelegt'
                })
              });
              await this.loadDbConnections();
            } catch (e) {
              console.warn('Profil konnte nicht automatisch gesichert werden:', e);
            }
          }

          const connName = this.wizardState.connMode === 'saved'
            ? (this.dbConnections.find(c => String(c.id) === String(this.wizardState.selectedConnectionId))?.name || 'Gespeichertes Profil')
            : (this.wizardState.profileName.trim() || `${this.wizardState.dbType.toUpperCase()} Verbindung`);

          const payload = {
            db_connection_url: url,
            connection_name: connName,
            sql_query: query.trim(),
            mode: this.wizardState.writeMode,
            max_rows: 50000
          };

          if (this.wizardState.targetMode === 'new') {
            payload.new_pool_name = this.wizardState.newPoolName.trim();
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

  closeModal() {
    if (this.modalContainer) {
      this.modalContainer.innerHTML = '';
    }
  }
}
