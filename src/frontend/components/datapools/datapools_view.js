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
  renderK6SnippetModalTemplate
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

    this.mainContainer.innerHTML = renderDatapoolsMainTemplate({
      pool: currentPool,
      gridData: this.gridData,
      isLoading: this.isLoading,
      isInspectorOpen: this.isInspectorOpen,
      inspectorWidth: this.inspectorWidth,
      activeColumnName: this.activeColumnName
    });

    this._bindMainEvents();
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

  _bindMainEvents() {
    if (!this.mainContainer) return;

    // Auf Prod replizieren
    const replBtn = this.mainContainer.querySelector('#btn-replicate-to-prod');
    if (replBtn) {
      replBtn.addEventListener('click', () => {
        const poolId = replBtn.getAttribute('data-pool-id');
        this.replicatePool(poolId);
      });
    }

    // Prod leeren
    const purgeBtn = this.mainContainer.querySelector('#btn-purge-prod');
    if (purgeBtn) {
      purgeBtn.addEventListener('click', () => {
        const poolId = purgeBtn.getAttribute('data-pool-id');
        this.purgeProdPool(poolId);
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

  async purgeProdPool(poolId) {
    if (!confirm('Soll die Prod-Testdatenbank für diesen Pool wirklich geleert werden?\n(Der Master-Urbestand bleibt unberührt!)')) {
      return;
    }
    try {
      const res = await fetch(`/api/v1/tdm/pools/${poolId}/purge-prod`, { method: 'POST' });
      if (res.ok) {
        alert('Prod-Testdatenbank erfolgreich bereinigt.');
        await this.loadData();
      }
    } catch (err) {
      alert(`Fehler: ${err.message}`);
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

  openTestFeedModal(poolId) {
    const pool = this.pools.find(p => String(p.id) === String(poolId));
    if (!pool) return;

    this.modalContainer.innerHTML = renderTestLogicalRowModalTemplate({
      pool: pool,
      resultRows: [],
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
            this.modalContainer.innerHTML = renderTestLogicalRowModalTemplate({
              pool: pool,
              resultRows: data.rows,
              exhausted: data.exhausted,
              exhaustedColumn: data.exhausted_column,
              isLoading: false
            });
            this.refreshIcons();
            this.openTestFeedModal(poolId); // Re-bind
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

  closeModal() {
    if (this.modalContainer) {
      this.modalContainer.innerHTML = '';
    }
  }
}
