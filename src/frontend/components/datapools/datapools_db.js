import {
  renderDbConnectionsModalTemplate,
  renderSqlQueryModalTemplate,
  renderDbConnTestButtonLabelTemplate,
  renderDbConnTestResultBoxTemplate,
  renderDbConnTestStatusPillTemplate
} from './datapools_view.template.js';

export const datapoolsDbMixin = {
  async loadDbConnections() {
    try {
      const res = await fetch('/api/v1/tdm/connections');
      if (res.ok) {
        this.dbConnections = await res.json();
      }
    } catch (err) {
      console.warn('DB-Verbindungen konnten nicht geladen werden:', err);
    }
  },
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
          btn.className = 'btn-test-conn-item px-2 py-1 rounded tone-success-bg-strong tone-success-fg border tone-success-bd text-[11px] flex items-center space-x-1';
          btn.innerHTML = renderDbConnTestButtonLabelTemplate({ connected: true, latencyMs: testRes.latency_ms });
        } else {
          btn.className = 'btn-test-conn-item px-2 py-1 rounded tone-danger-bg-strong tone-danger-fg border tone-danger-bd text-[11px] flex items-center space-x-1';
          btn.innerHTML = renderDbConnTestButtonLabelTemplate({ connected: false });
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
          resultBox.className = 'p-2.5 rounded tone-success-bg border tone-success-bd tone-success-fg font-mono text-xs flex items-center space-x-2';
          resultBox.innerHTML = renderDbConnTestResultBoxTemplate({ connected: true, message: testRes.message, latencyMs: testRes.latency_ms });
        } else {
          resultBox.className = 'p-2.5 rounded tone-danger-bg border tone-danger-bd tone-danger-fg font-mono text-xs flex items-start space-x-2';
          resultBox.innerHTML = renderDbConnTestResultBoxTemplate({ connected: false, message: testRes.message });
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
  },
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
  },
  async deleteDbConnection(connId) {
    try {
      await fetch(`/api/v1/tdm/connections/${connId}`, { method: 'DELETE' });
    } catch (err) {
      alert(`Fehler beim Löschen: ${err.message}`);
    }
  },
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
          statusPill.className = 'md:col-span-3 tone-success-fg font-mono text-[11px] flex items-center space-x-1.5';
          statusPill.innerHTML = renderDbConnTestStatusPillTemplate({ connected: true, message: testRes.message, latencyMs: testRes.latency_ms });
        } else {
          statusPill.className = 'md:col-span-3 tone-danger-fg font-mono text-[11px] flex items-start space-x-1.5';
          statusPill.innerHTML = renderDbConnTestStatusPillTemplate({ connected: false, message: testRes.message });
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
  },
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
};
