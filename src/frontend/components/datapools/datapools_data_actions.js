import { apiFetch } from '../../services/api_client.js';
import {
  renderRecipeStepDetailModalTemplate
} from './datapools_view.template.js';

/**
 * Sanitizes a candidate download filename to a single safe basename without path traversal or control chars.
 */
function sanitizeDownloadFilename(candidate, fallbackFilename) {
  const cleaned = String(candidate || '')
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001F\u007F<>:"/\\|?*]/g, '')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallbackFilename;
  }
  return cleaned;
}

/**
 * Extracts a safe download filename from a Content-Disposition header if present.
 */
function extractDownloadFilename(contentDisposition, fallbackFilename) {
  if (!contentDisposition) return fallbackFilename;
  const utf8Match = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;\n]+)/i);
  if (utf8Match && utf8Match[1]) {
    try {
      return sanitizeDownloadFilename(decodeURIComponent(utf8Match[1].trim()), fallbackFilename);
    } catch (_) {
      return sanitizeDownloadFilename(utf8Match[1].trim(), fallbackFilename);
    }
  }
  const standardMatch = contentDisposition.match(/filename\s*=\s*(?:"([^"]+)"|([^;\n]+))/i);
  if (standardMatch) {
    const candidate = (standardMatch[1] || standardMatch[2] || '').trim();
    if (candidate) return sanitizeDownloadFilename(candidate, fallbackFilename);
  }
  return fallbackFilename;
}

/**
 * Downloads a file from an authenticated API endpoint via Blob URL so the
 * Authorization Bearer token is included in both Web and Electron modes.
 */
async function downloadAuthenticatedFile(path, fallbackFilename) {
  try {
    const res = await apiFetch(path);
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      const bodyText = await res.text().catch(() => '');
      if (bodyText) {
        try {
          const err = JSON.parse(bodyText);
          detail = err.detail || bodyText;
        } catch (_) {
          detail = bodyText;
        }
      }
      throw new Error(detail);
    }

    const filename = extractDownloadFilename(
      res.headers.get('Content-Disposition'),
      fallbackFilename
    );
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch (err) {
    alert(`Download fehlgeschlagen: ${err.message}`);
  }
}

export const datapoolsDataActionsMixin = {
  async insertColumnValue(poolId, colName, index, val) {
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/insert`, {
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
  },
  async appendColumnValue(poolId, colName, val) {
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/value`, {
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
  },
  async deleteColumnValue(poolId, colName, index) {
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/value/${index}`, {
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
  },
  async updateCellValue(poolId, colName, index, val) {
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}/columns/${encodeURIComponent(colName)}/value/${index}`, {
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
  },
  async createColumn(poolId, payload) {
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}/columns`, {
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
  },
  async deleteColumn(colName) {
    if (!confirm(`Spalte "${colName}" und alle darin enthaltenen Daten unwiderruflich löschen?`)) {
      return;
    }
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${this.selectedPoolId}/columns/${encodeURIComponent(colName)}`, {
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
  },
  async replicatePool(poolId) {
    this.isLoading = true;
    this.renderMain();
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}/replicate-prod`, {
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
  },
  async deletePool(poolId) {
    const pool = this.pools.find(p => String(p.id) === String(poolId));
    const name = pool ? pool.name : 'Tabelle';
    if (!confirm(`Tabelle "${name}" aus Redis entfernen?\n\nDer Bauplan bleibt in der Historie gespeichert und kann jederzeit mit 1 Klick ("Rebuild") wiederhergestellt werden.`)) {
      return;
    }
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}`, { method: 'DELETE' });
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
  },
  async rebuildPool(poolId) {
    const recipe = this.recipes.find(r => String(r.id) === String(poolId));
    const name = recipe ? recipe.name : 'Tabelle';
    if (!confirm(`Tabelle "${name}" anhand ihres gespeicherten Bauplans in Redis wieder aufbauen?`)) {
      return;
    }
    this.isLoading = true;
    this.renderMain();
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}/rebuild`, { method: 'POST' });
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
  },
  async runRecipeStep(poolId, stepId) {
    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}/steps/${stepId}/run`, { method: 'POST' });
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
  },
  async deleteRecipePermanent(poolId) {
    const recipe = this.recipes.find(r => String(r.id) === String(poolId));
    const name = recipe ? recipe.name : 'Bauplan';
    if (!confirm(`Bauplan "${name}" wirklich unwiderruflich aus der Historie löschen?`)) {
      return;
    }
    try {
      const res = await apiFetch(`/api/v1/tdm/recipes/${poolId}`, { method: 'DELETE' });
      if (res.ok) {
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler beim Löschen des Bauplans: ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Fehler beim Löschen des Bauplans: ${err.message}`);
    }
  },
  async clearRecipeHistory() {
    if (!confirm('Gesamte Historie aller archivierten Baupläne unwiderruflich leeren?')) {
      return;
    }
    try {
      const res = await apiFetch('/api/v1/tdm/recipes', { method: 'DELETE' });
      if (res.ok) {
        await this.loadData();
      } else {
        const err = await res.json();
        alert(`Fehler beim Leeren der Historie: ${err.detail || 'Unbekannt'}`);
      }
    } catch (err) {
      alert(`Fehler beim Leeren der Historie: ${err.message}`);
    }
  },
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
  },
  async downloadPoolCsv(poolId) {
    const pool = (this.pools || []).find(p => String(p.id) === String(poolId));
    const safeName = (pool?.name || `pool_${poolId}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    await downloadAuthenticatedFile(`/api/v1/tdm/pools/${poolId}/export/csv`, `${safeName}.csv`);
  },
  async downloadFullBackup() {
    await downloadAuthenticatedFile('/api/v1/tdm/backup/full', 'tdm_full_backup.json');
  }
};
