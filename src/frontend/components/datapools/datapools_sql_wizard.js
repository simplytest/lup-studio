import { apiFetch } from '../../services/api_client.js';
import {
  renderDatapoolsSqlWizardTemplate
} from './datapools_view.template.js';

export const datapoolsSqlWizardMixin = {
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
  },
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
          theme: isDark ? 'vscode-dark-plus' : 'vscode-light-plus',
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
  },
  async loadConnectionSchema(connectionId, currentPool = null) {
    if (!connectionId) return;
    this.wizardState.loadingSchemas[connectionId] = true;
    this.wizardState.schemaErrors[connectionId] = null;
    const pool = currentPool || this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;
    this.renderSqlWizard(pool);

    try {
      const res = await apiFetch('/api/v1/tdm/connections/schema', {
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
  },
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
          const res = await apiFetch('/api/v1/tdm/sql/preview', {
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

          const res = await apiFetch('/api/v1/tdm/sql/import', {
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
};
