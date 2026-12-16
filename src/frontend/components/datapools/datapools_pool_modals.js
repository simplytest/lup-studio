import { apiFetch } from '../../services/api_client.js';
import {
  renderCreatePoolModalTemplate,
  renderInsertAdjacentColumnModalTemplate,
  renderRenameColumnModalTemplate,
  renderImportCsvModalTemplate,
  renderTestLogicalRowModalTemplate,
  renderCodeSnippetModalTemplate,
  renderRenamePoolModalTemplate,
  renderIconLabelButtonTemplate
} from './datapools_view.template.js';

export const datapoolsPoolModalsMixin = {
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
        const res = await apiFetch('/api/v1/tdm/pools', {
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
  },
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
        const res = await apiFetch(`/api/v1/tdm/pools/${this.selectedPoolId}/columns/adjacent`, {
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
  },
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
        const res = await apiFetch(`/api/v1/tdm/pools/${this.selectedPoolId}/columns/${encodeURIComponent(currentName)}/rename`, {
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
  },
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
          tab.className = 'btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all tone-info-solid text-white shadow-sm';
          if (modalTitle) modalTitle.textContent = 'TSV Import (Tab-getrennt)';
          if (filePicker) filePicker.setAttribute('accept', '.tsv,.txt');
          if (textArea && (!textArea.value || textArea.value.includes(','))) {
            textArea.placeholder = 'username\tpassword\ttoken\nuser_1\tsecret123\tTOK-9001\nuser_2\tsecret123\tTOK-9002';
          }
          if (fixedWidthWrapper) fixedWidthWrapper.classList.add('hidden');
        } else if (fmt === 'fixed_width') {
          tab.className = 'btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all tone-accent-solid text-white shadow-sm';
          if (modalTitle) modalTitle.textContent = 'Feste Breite Import';
          if (filePicker) filePicker.setAttribute('accept', '.txt,.dat');
          if (textArea) {
            textArea.placeholder = 'ID        NAME                ROLE\n1001      Max Mustermann      Admin\n1002      Erika Musterfrau    User\n1003      Thomas Schmidt      User';
          }
          if (fixedWidthWrapper) fixedWidthWrapper.classList.remove('hidden');
        } else {
          tab.className = 'btn-import-format-tab flex-1 py-1.5 px-2 rounded text-center text-xs font-semibold transition-all tone-success-solid text-white shadow-sm';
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
          const res = await apiFetch(`/api/v1/tdm/pools/${pool.id}/import/csv`, {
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

          const res = await apiFetch('/api/v1/tdm/import/csv', {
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
  },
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
          const res = await apiFetch(`/api/v1/tdm/pools/${pool.id}/feed`, {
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
  },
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
          copyBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'check', iconClass: 'w-3 h-3', label: 'Kopiert!' });
          this.refreshIcons();
          setTimeout(() => {
            copyBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'copy', iconClass: 'w-3 h-3', label: 'Code kopieren' });
            this.refreshIcons();
          }, 2000);
        } catch (e) {
          alert('Konnte nicht automatisch in die Zwischenablage kopieren. Bitte Text markieren und kopieren.');
        }
      });
    }

    this._bindModalCloseEvents();
  },
  openK6SnippetModal(pool, cols = []) {
    this.openCodeSnippetModal(pool, cols, 'k6');
  },
  _bindModalCloseEvents() {
    this.modalContainer.querySelectorAll('.btn-close-modal').forEach(btn => {
      btn.addEventListener('click', () => this.closeModal());
    });
  },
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
  },
  async submitRenamePool(poolId, newName) {
    const cleanName = (newName || '').trim();
    if (!cleanName) {
      alert('Bitte geben Sie einen gültigen Tabellennamen an.');
      return;
    }

    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}`, {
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
  },
  async submitInlineRenamePool(poolId, newName) {
    const cleanName = (newName || '').trim();
    if (!cleanName) {
      alert('Bitte geben Sie einen gültigen Tabellennamen an.');
      return;
    }

    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${poolId}`, {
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
};
