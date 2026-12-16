import { apiFetch } from '../../services/api_client.js';
import { renderIconLabelButtonTemplate } from './datapools_view.template.js';

export const datapoolsMainEventsMixin = {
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
        input.className = 'w-full bg-[var(--bg-elevated)] border tone-success-bd rounded px-1.5 py-0.5 text-xs text-[var(--text-main)] font-mono focus:outline-none';
        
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
          const res = await apiFetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/next`, {
            method: 'POST'
          });
          if (res.ok) {
            const data = await res.json();
            const valSpan = btn.closest('td')?.querySelector('.cell-virtual-value');
            if (valSpan) {
              valSpan.textContent = data.value;
              valSpan.classList.add('tone-success-fg');
              setTimeout(() => valSpan.classList.remove('tone-success-fg'), 1000);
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
            btn.innerHTML = renderIconLabelButtonTemplate({ icon: 'check', iconClass: 'w-2.5 h-2.5 tone-success-fg', label: 'Kopiert!' });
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
};
