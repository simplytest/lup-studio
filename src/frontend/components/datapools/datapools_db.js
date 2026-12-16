import { apiFetch } from '../../services/api_client.js';
import {
  renderDbConnectionsModalTemplate,
  renderSqlQueryModalTemplate,
  renderSqlPreviewTable,
  renderDbConnTestButtonLabelTemplate,
  renderDbConnTestResultBoxTemplate,
  renderDbConnTestStatusPillTemplate,
  renderIconLabelButtonTemplate
} from './datapools_view.template.js';
import { maskConnectionUrl } from './templates/datapools_conn_modals.template.js';

export const datapoolsDbMixin = {
  async loadDbConnections() {
    try {
      const res = await apiFetch('/api/v1/tdm/connections');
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

    // Test saved connection from list via connection ID
    this.modalContainer.querySelectorAll('.btn-test-conn-item').forEach(btn => {
      btn.addEventListener('click', async () => {
        const connId = btn.getAttribute('data-conn-id');
        if (!connId) return;
        btn.disabled = true;
        btn.innerHTML = renderIconLabelButtonTemplate({ icon: 'refresh-cw', iconClass: 'w-3 h-3 animate-spin', label: 'Prüfe...' });
        this.refreshIcons();

        const testRes = await this.testDbConnection(null, connId);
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
        testNewBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'refresh-cw', iconClass: 'w-3.5 h-3.5 animate-spin', label: 'Prüfe...' });
        this.refreshIcons();

        const testRes = await this.testDbConnection(url);
        testNewBtn.disabled = false;
        testNewBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'zap', iconClass: 'w-3.5 h-3.5', label: 'Verbindung testen' });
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
          const res = await apiFetch('/api/v1/tdm/connections', {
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
  async testDbConnection(url, connectionId = null) {
    try {
      const payload = connectionId
        ? { connection_id: connectionId }
        : { connection_url: url };
      const res = await apiFetch('/api/v1/tdm/connections/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return await res.json();
    } catch (err) {
      return { status: 'ERROR', message: err.message };
    }
  },
  async deleteDbConnection(connId) {
    try {
      await apiFetch(`/api/v1/tdm/connections/${connId}`, { method: 'DELETE' });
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

    const initialConnectionId = this.dbConnections[0] ? this.dbConnections[0].id : 'custom';

    this.modalContainer.innerHTML = renderSqlQueryModalTemplate({
      pool: targetPool,
      pools: this.pools,
      connections: this.dbConnections,
      previewData: this.sqlPreviewData,
      selectedConnectionId: initialConnectionId,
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

    const getSelectedSavedConnectionId = () => {
      if (!connSelect || !connSelect.value || connSelect.value === 'custom') {
        return null;
      }
      return connSelect.value;
    };

    // Update URL field mode when switching between saved profile and custom input
    if (connSelect && inputUrl) {
      connSelect.addEventListener('change', () => {
        const selectedConnId = getSelectedSavedConnectionId();
        if (selectedConnId) {
          const conn = this.dbConnections.find(c => String(c.id) === String(selectedConnId));
          inputUrl.value = conn ? maskConnectionUrl(conn.connection_url) : '';
          inputUrl.type = 'text';
          inputUrl.readOnly = true;
          inputUrl.setAttribute('aria-readonly', 'true');
          inputUrl.removeAttribute('autocomplete');
          inputUrl.classList.add('opacity-75', 'cursor-not-allowed');
        } else {
          inputUrl.type = 'password';
          inputUrl.value = '';
          inputUrl.readOnly = false;
          inputUrl.removeAttribute('aria-readonly');
          inputUrl.setAttribute('autocomplete', 'new-password');
          inputUrl.classList.remove('opacity-75', 'cursor-not-allowed');
          inputUrl.focus();
        }
      });
    }

    // Test selected connection profile or custom connect string
    if (testBtn && inputUrl && statusPill) {
      testBtn.addEventListener('click', async () => {
        const selectedConnId = getSelectedSavedConnectionId();
        const url = selectedConnId ? null : inputUrl.value.trim();
        if (!selectedConnId && !url) {
          alert('Bitte geben Sie einen Connect String an.');
          return;
        }
        testBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'refresh-cw', iconClass: 'w-3 h-3 animate-spin', label: 'Prüfe...' });
        this.refreshIcons();

        const testRes = await this.testDbConnection(url, selectedConnId);
        testBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'zap', iconClass: 'w-3 h-3', label: 'Verbindung testen' });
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

    // Execute SQL preview query
    if (previewBtn && queryTextarea && inputUrl) {
      previewBtn.addEventListener('click', async () => {
        const query = queryTextarea.value.trim();
        const selectedConnId = getSelectedSavedConnectionId();
        const url = selectedConnId ? null : inputUrl.value.trim();
        if ((!selectedConnId && !url) || !query) {
          alert('Bitte Connect String und SQL-Abfrage angeben.');
          return;
        }

        previewBtn.disabled = true;
        previewBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'refresh-cw', iconClass: 'w-3.5 h-3.5 animate-spin', label: 'Lade Vorschau...' });
        this.refreshIcons();

        try {
          const previewPayload = selectedConnId
            ? { connection_id: selectedConnId, sql_query: query, limit: 20 }
            : { connection_url: url, sql_query: query, limit: 20 };
          const res = await apiFetch('/api/v1/tdm/sql/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(previewPayload)
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.detail || 'Fehler bei der SQL-Vorschau');
          }
          this.sqlPreviewData = await res.json();

          if (previewContainer) {
            previewContainer.innerHTML = renderSqlPreviewTable(this.sqlPreviewData);
          }
        } catch (err) {
          alert(`SQL-Fehler: ${err.message}`);
        } finally {
          previewBtn.disabled = false;
          previewBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'play', iconClass: 'w-3.5 h-3.5', label: '▶ Vorschau ausführen (20 Zeilen)' });
          this.refreshIcons();
        }
      });
    }

    // Import SQL result rows and persist query metadata
    if (executeBtn && queryTextarea && inputUrl) {
      executeBtn.addEventListener('click', async () => {
        const query = queryTextarea.value.trim();
        const selectedConnId = getSelectedSavedConnectionId();
        const url = selectedConnId ? null : inputUrl.value.trim();
        if ((!selectedConnId && !url) || !query) {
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
        const connName = connOpt && selectedConnId ? connOpt.text : 'Direkter Connect-String';

        executeBtn.disabled = true;
        executeBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'refresh-cw', iconClass: 'w-3.5 h-3.5 animate-spin', label: 'Importiere & sichere in Redis...' });
        this.refreshIcons();

        try {
          const payload = {
            connection_name: connName,
            sql_query: query,
            mode: writeMode,
            max_rows: 50000
          };

          if (selectedConnId) {
            payload.connection_id = selectedConnId;
          } else {
            payload.db_connection_url = url;
          }

          if (targetMode === 'new') {
            payload.new_pool_name = newPoolName;
          } else if (targetPool) {
            payload.pool_id = targetPool.id;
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
          alert(`Erfolg: ${data.total_rows || 0} Zeilen für Tabelle "${data.pool_name}" importiert und Query gesichert.`);

          this.closeModal();
          this.selectedPoolId = data.pool_id;
          await this.loadData();
        } catch (err) {
          alert(`Import fehlgeschlagen: ${err.message}`);
          executeBtn.disabled = false;
          executeBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'check-circle', iconClass: 'w-3.5 h-3.5', label: '💾 Query sichern & in Redis übernehmen' });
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
      const payload = {
        pool_id: pool.id,
        connection_name: meta.connection_name,
        sql_query: meta.sql_query,
        mode: 'drop',
        max_rows: 50000
      };
      if (meta.connection_id) {
        payload.connection_id = meta.connection_id;
      } else if (meta.connection_url) {
        payload.db_connection_url = meta.connection_url;
      }

      const res = await apiFetch('/api/v1/tdm/sql/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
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
