/**
 * editor_tdm_mixin.js
 * Mixin für Editor (TDM/Testdaten). Reines Code-Refactoring.
 */
import { renderReplaceWithTestdataModalTemplate } from './editor.template.js';

export const editorTdmMixin = {
  /**
   * Öffnet das Kontext-Modal zum Ersetzen des markierten Werts mit TDM-Testdaten
   */
  async openReplaceWithTestdataModal(selectedText, selection) {
    let pools = [];
    try {
      const res = await fetch('/api/v1/tdm/pools');
      if (res.ok) {
        pools = await res.json();
      }
    } catch (err) {
      console.warn('Konnte TDM-Pools nicht laden:', err);
    }

    const modalContainer = document.getElementById('modal-container') || document.body;
    let modalWrapper = document.getElementById('editor-tdm-modal-wrapper');
    if (!modalWrapper) {
      modalWrapper = document.createElement('div');
      modalWrapper.id = 'editor-tdm-modal-wrapper';
      modalContainer.appendChild(modalWrapper);
    }

    modalWrapper.innerHTML = renderReplaceWithTestdataModalTemplate({
      pools: pools,
      selectedText: selectedText
    });
    if (window.lucide) window.lucide.createIcons({ root: modalWrapper });

    const poolSelect = modalWrapper.querySelector('#select-tdm-pool');
    const colSelect = modalWrapper.querySelector('#select-tdm-col');
    const prevIter = modalWrapper.querySelector('#preview-iteration-syntax');
    const prevNext = modalWrapper.querySelector('#preview-next-syntax');
    const chkTemplate = modalWrapper.querySelector('#chk-use-template-interpolation');

    const updateColumns = () => {
      if (!poolSelect || !colSelect) return;
      const selectedPoolName = poolSelect.value;
      const pool = pools.find(p => p.name === selectedPoolName);
      colSelect.innerHTML = '';
      if (pool && pool.columns && pool.columns.length > 0) {
        pool.columns.forEach(c => {
          const opt = document.createElement('option');
          opt.value = c.column_name;
          opt.textContent = `${c.column_name} (${c.data_type || 'unique'})`;
          colSelect.appendChild(opt);
        });
      } else {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Keine Spalten vorhanden';
        colSelect.appendChild(opt);
      }
      updatePreviews();
    };

    const updatePreviews = () => {
      const col = colSelect?.value || 'SPALTE';
      const useTmpl = chkTemplate?.checked ?? true;
      if (prevIter) {
        prevIter.textContent = useTmpl ? `\${vars.${col}}` : `vars.${col}`;
      }
      if (prevNext) {
        prevNext.textContent = useTmpl ? `\${vars.next.${col}}` : `vars.next.${col}`;
      }
    };

    if (poolSelect) {
      poolSelect.addEventListener('change', updateColumns);
      updateColumns();
    }
    if (colSelect) {
      colSelect.addEventListener('change', updatePreviews);
    }
    if (chkTemplate) {
      chkTemplate.addEventListener('change', updatePreviews);
    }

    const closeModal = () => {
      modalWrapper.innerHTML = '';
    };
    modalWrapper.querySelectorAll('.btn-close-modal').forEach(btn => {
      btn.addEventListener('click', closeModal);
    });

    const confirmBtn = modalWrapper.querySelector('#btn-confirm-replace-testdata');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', async () => {
        const poolName = poolSelect?.value;
        const colName = colSelect?.value;
        if (!poolName || !colName) {
          alert('Bitte wähle einen Testdaten-Pool und eine Spalte aus.');
          return;
        }

        const modeInput = modalWrapper.querySelector('input[name="tdm-mode"]:checked');
        const mode = modeInput ? modeInput.value : 'iteration';
        const useTmpl = chkTemplate?.checked ?? true;
        const autoBoilerplate = modalWrapper.querySelector('#chk-auto-inject-boilerplate')?.checked ?? true;

        const expr = (mode === 'next') ? `vars.next.${colName}` : `vars.${colName}`;
        const replacement = useTmpl ? `\${${expr}}` : expr;

        // 1. Monaco Edit ausführen
        this.monacoInstance.executeEdits('replace-with-testdata', [{
          range: selection,
          text: replacement,
          forceMoveMarkers: true
        }]);

        // 2. TDM-Boilerplate im Code sicherstellen
        if (autoBoilerplate) {
          this._ensureTdmBoilerplateInCode(poolName);
        }

        // 3. Metadaten (tdm_pools) im Skript / Manifest hinterlegen
        await this._registerTdmPoolInScriptMetadata(poolName);

        closeModal();

        // 4. Benachrichtigung / Feedback
        const msg = `Ersetzt durch '${replacement}' & Pool '${poolName}' im Skript-Manifest verknüpft.`;
        if (window.outputTerminalAddLog) {
          window.outputTerminalAddLog(`[TDM] ${msg}`);
        }
        if (this.onContentChanged) {
          this.onContentChanged(this.getValue());
        }
      });
    }
  },

  /**
   * Stellt sicher, dass das TDM-Grundgerüst (Import, vars.bind, teardown) im k6-Code vorhanden ist
   */
  _ensureTdmBoilerplateInCode(poolName) {
    let code = this.monacoInstance.getValue();
    let modified = false;

    // 1. Import & Init sicherstellen
    if (!code.includes("from './lib/tdm.js'") && !code.includes("from './tdm.js'")) {
      const importBlock = "import { TdmClient } from './lib/tdm.js';\n\nconst tdm = new TdmClient();\ntdm.connect();\n\n";
      code = importBlock + code;
      modified = true;
    } else if (!code.includes("new TdmClient(")) {
      code = code + "\n\nconst tdm = new TdmClient();\ntdm.connect();\n";
      modified = true;
    }

    // 2. vars.bind(poolName) in default function sicherstellen
    const bindRegex = new RegExp(`tdm\\.bind\\s*\\(\\s*['"]${poolName}['"]\\s*\\)`);
    if (!bindRegex.test(code)) {
      const defaultFuncRegex = /export\s+default\s+function\s*\([^\)]*\)\s*\{/;
      const match = code.match(defaultFuncRegex);
      if (match) {
        const insertPos = match.index + match[0].length;
        const bindStatement = `\n  const vars = tdm.bind('${poolName}');`;
        code = code.slice(0, insertPos) + bindStatement + code.slice(insertPos);
        modified = true;
      }
    }

    // 3. Teardown sicherstellen
    if (!code.includes("tdm.disconnect()") && !code.includes("export function teardown")) {
      code += "\n\nexport function teardown() {\n  tdm.disconnect();\n}\n";
      modified = true;
    }

    if (modified) {
      this.isSilentUpdate = true;
      this.monacoInstance.setValue(code);
      this.isSilentUpdate = false;
    }
  },

  /**
   * Speichert die verknüpften Pools (tdm_pools) in den Skript-Metadaten
   */
  async _registerTdmPoolInScriptMetadata(poolName) {
    if (!this.activeScript || !this.project) return;
    try {
      const currentOpts = Object.assign({}, this.activeScript.script_options_json || {});
      const pools = Array.isArray(currentOpts.tdm_pools) ? [...currentOpts.tdm_pools] : [];
      if (!pools.includes(poolName)) {
        pools.push(poolName);
        currentOpts.tdm_pools = pools;
        this.activeScript.script_options_json = currentOpts;

        const token = localStorage.getItem('luprunner_token');
        await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.activeScript.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            content: this.getValue(),
            script_options_json: currentOpts
          })
        });
      }
    } catch (e) {
      console.warn('Fehler beim Aktualisieren der Skript-Metadaten:', e);
    }
  }
};
