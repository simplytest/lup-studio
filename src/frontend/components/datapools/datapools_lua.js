import { apiFetch } from '../../services/api_client.js';
import {
  renderLuaLibraryViewTemplate,
  renderLuaTestResultTemplate,
  renderIconLabelButtonTemplate,
  LUA_BOILERPLATES
} from './datapools_view.template.js';

export const datapoolsLuaMixin = {
  async loadLuaScripts() {
    try {
      const res = await apiFetch('/api/v1/tdm/lua-scripts');
      if (res.ok) {
        this.luaScripts = await res.json();
      }
    } catch (e) {
      console.warn('[TDM] loadLuaScripts failed:', e);
    }
  },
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
  },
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
  },
  async openLuaLibraryModal(selectScriptId = null) {
    // Weiterleitung auf die In-Place Workbench (ohne modale Box)
    await this.openLuaLibraryView(selectScriptId);
  },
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
          theme: isDark ? 'vscode-dark-plus' : 'vscode-light-plus',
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
  },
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
        runTestBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'refresh-cw', iconClass: 'w-3.5 h-3.5 animate-spin', label: 'Wird ausgeführt...' });
        this.refreshIcons();

        try {
          const res = await apiFetch('/api/v1/tdm/lua-scripts/test', {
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
          runTestBtn.innerHTML = renderIconLabelButtonTemplate({ icon: 'play', iconClass: 'w-3.5 h-3.5', label: 'Skript in Redis ausführen' });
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
            res = await apiFetch('/api/v1/tdm/lua-scripts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
          } else {
            res = await apiFetch(`/api/v1/tdm/lua-scripts/${activeScript.id}`, {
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
              await apiFetch(`/api/v1/tdm/pools/${activeScript.pool_id}/columns/${activeScript.column_name}/generator`, {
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
          const res = await apiFetch(`/api/v1/tdm/lua-scripts/${activeScript.id}`, {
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
};
