/**
 * flow_studio_cards_mixin.js
 * Inline-Formular- und Interaktions-Logik für Postman-Flow-Karten (AGENTS.md Regel 1 & 9).
 * Kapselt Tab-Wechsel, HTTP-Parameter, Header-Auswahl, Extraktoren, Checks und Verzweigungen.
 */

export const flowStudioCardsMixin = {
  /**
   * Bindet Formular-Events im aufgeklappten Postman-Flow-Kartenkörper
   */
  _attachInlineCardEvents(card, node) {
    // 1. Titel / Name
    const nameInput = card.querySelector('[data-field="node-name"]');
    if (nameInput) {
      nameInput.addEventListener('input', (e) => {
        node.name = e.target.value;
      });
      nameInput.addEventListener('change', () => {
        this.render(this.container);
      });
    }

    // 2. Tabs im Formular (Request / Body / Query / Headers / Cookies / Extract / Checks)
    // Direkte DOM-Umschaltung ohne komplettes Re-Render, damit Scrollbar nicht zurückspringt!
    card.querySelectorAll('[data-insp-tab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetTab = tabBtn.getAttribute('data-insp-tab');
        node._activeInspectorTab = targetTab;

        // Active State auf Tab-Buttons umschalten
        card.querySelectorAll('[data-insp-tab]').forEach(btn => {
          const isActive = btn.getAttribute('data-insp-tab') === targetTab;
          btn.classList.toggle('border-teal-400', isActive);
          btn.classList.toggle('text-teal-400', isActive);
          btn.classList.toggle('font-semibold', isActive);
          btn.classList.toggle('border-transparent', !isActive);
          btn.classList.toggle('text-[var(--text-muted)]', !isActive);
        });

        // Tab-Panes umschalten
        card.querySelectorAll('[id^="insp-tab-pane-"]').forEach(pane => {
          if (pane.id === `insp-tab-pane-${targetTab}`) {
            pane.classList.remove('hidden');
          } else {
            pane.classList.add('hidden');
          }
        });

        // Tab-Button im Sichtfeld halten (sanft scrollen ohne Sprung an Anfang)
        tabBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
      });
    });

    // 2b. Resize Grip Handle für Popup-Editor (unten rechts ziehen & persistieren)
    const resizer = card.querySelector('.flow-card-popup-resizer');
    const popupEditor = card.querySelector('.flow-card-popup-editor');
    if (resizer && popupEditor) {
      resizer.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const startX = e.clientX;
        const startY = e.clientY;
        const startW = popupEditor.offsetWidth;
        const startH = popupEditor.offsetHeight;

        const onMouseMove = (moveEvent) => {
          moveEvent.preventDefault();
          const newW = Math.max(320, Math.min(850, startW + (moveEvent.clientX - startX)));
          const newH = Math.max(200, Math.min(900, startH + (moveEvent.clientY - startY)));
          popupEditor.style.width = `${newW}px`;
          popupEditor.style.height = `${newH}px`;
          this.editorWidth = newW;
          this.editorHeight = newH;
          node._editorWidth = newW;
          node._editorHeight = newH;
        };

        const onMouseUp = () => {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
          this._saveLayoutSettings();
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      });
    }

    // 2c. Live / Diff Actions (Ausführen bis hierhin, Baseline setzen, KI Analyse)
    const runLiveBtn = card.querySelector('[data-action="run-node-live"]');
    if (runLiveBtn) {
      runLiveBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (typeof this.runFlowUpTo === 'function') {
          await this.runFlowUpTo(node.id);
        }
      });
    }

    const setBaselineBtn = card.querySelector('[data-action="set-as-baseline"]');
    if (setBaselineBtn) {
      setBaselineBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (node._lastExecution) {
          node._baseExecution = JSON.parse(JSON.stringify(node._lastExecution));
          if (this.statusBar) {
            this.statusBar.showSuccess(`Schritt "${node.name || node.type}" als Baseline gespeichert.`);
          }
          this.render(this.container);
        } else if (this.statusBar) {
          this.statusBar.showWarning('Bitte zuerst den Schritt ausführen, um eine Baseline zu setzen.');
        }
      });
    }

    const analyzeAiBtn = card.querySelector('[data-action="analyze-diff-ai"]');
    if (analyzeAiBtn) {
      analyzeAiBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (typeof this.analyzeNodeWithAI === 'function') {
          await this.analyzeNodeWithAI(node.id);
        }
      });
    }

    // Response Tab Umschalter (Aufzeichnung vs Live)
    card.querySelectorAll('[data-action="switch-response-view"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        node._responseViewMode = btn.getAttribute('data-view');
        this.render(this.container);
      });
    });

    // Response Body kopieren
    const copyBodyBtn = card.querySelector('[data-action="copy-response-body"]');
    if (copyBodyBtn) {
      copyBodyBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const pre = card.querySelector('#flow-insp-response-pre');
        if (pre) {
          try {
            await navigator.clipboard.writeText(pre.innerText || pre.textContent);
            if (window.app?.appHeader) {
              window.app.appHeader.showMessage('Response Body in die Zwischenablage kopiert.', 'success', 2000);
            }
          } catch (_) {
            const textarea = document.createElement('textarea');
            textarea.value = pre.innerText || pre.textContent;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
            if (window.app?.appHeader) {
              window.app.appHeader.showMessage('Response Body kopiert.', 'success', 2000);
            }
          }
        }
      });
    }

    // 3. HTTP Request (All-in-One: Methode, URL, Query, Body, Headers, Cookies, Extraktoren, Checks)
    if (node.type.startsWith('http.')) {
      // Methoden-Auswahl im Editor
      const methodSel = card.querySelector('#inp-req-method');
      if (methodSel) {
        methodSel.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          node.config.method = e.target.value;
          this.render(this.container);
        });
      }

      const urlInp = card.querySelector('#inp-req-url');
      if (urlInp) {
        urlInp.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          node.config.url = e.target.value;
          this.render(this.container);
        });
      }

      // Payload / Body
      const bodyTypeSel = card.querySelector('#inp-req-body-type');
      const bodyWrap = card.querySelector('#inp-req-body-content-wrap');
      const bodyContent = card.querySelector('#inp-req-body-content');
      if (bodyTypeSel) {
        bodyTypeSel.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          if (!node.config.body) node.config.body = {};
          node.config.body.type = e.target.value;
          if (bodyWrap) bodyWrap.classList.toggle('hidden', e.target.value === 'none');
          this.render(this.container);
        });
      }
      if (bodyContent) {
        bodyContent.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          if (!node.config.body) node.config.body = {};
          node.config.body.content = bodyContent.value;
        });
      }

      // Format JSON
      const btnFormatJson = card.querySelector('#btn-req-format-json');
      if (btnFormatJson && bodyContent) {
        btnFormatJson.addEventListener('click', (e) => {
          e.stopPropagation();
          try {
            const raw = bodyContent.value;
            const parsed = JSON.parse(raw);
            bodyContent.value = JSON.stringify(parsed, null, 2);
            if (!node.config.body) node.config.body = {};
            node.config.body.content = bodyContent.value;
          } catch (err) {
            console.info('JSON formatieren nicht möglich (enthält evtl. Variablen):', err);
          }
        });
      }

      // Sample JSON
      const btnSampleJson = card.querySelector('#btn-req-sample-json');
      if (btnSampleJson && bodyContent) {
        btnSampleJson.addEventListener('click', (e) => {
          e.stopPropagation();
          bodyContent.value = '{\n  "title": "Neuer Eintrag",\n  "active": true,\n  "userId": "{{ users.id }}"\n}';
          if (!node.config.body) node.config.body = {};
          node.config.body.content = bodyContent.value;
          this.render(this.container);
        });
      }

      // Query-Parameter
      const btnAddQuery = card.querySelector('#btn-add-query');
      if (btnAddQuery) {
        btnAddQuery.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config.query) node.config.query = {};
          node.config.query['param'] = 'val';
          this.render(this.container);
        });
      }

      card.querySelectorAll('.btn-remove-query').forEach((btn, idx) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const keys = Object.keys(node.config.query || {});
          if (keys[idx]) {
            delete node.config.query[keys[idx]];
            this.render(this.container);
          }
        });
      });

      card.querySelectorAll('.query-row').forEach(row => {
        const kInp = row.querySelector('.query-key');
        const vInp = row.querySelector('.query-val');
        const saveQueries = () => {
          const newQ = {};
          card.querySelectorAll('.query-row').forEach(r => {
            const k = r.querySelector('.query-key')?.value?.trim();
            const v = r.querySelector('.query-val')?.value || '';
            if (k) newQ[k] = v;
          });
          node.config.query = newQ;
        };
        kInp?.addEventListener('change', saveQueries);
        vInp?.addEventListener('change', saveQueries);
      });

      // Headers: Schnellauswahl bekannter Header
      const selKnownHeader = card.querySelector('#sel-add-known-header');
      if (selKnownHeader) {
        selKnownHeader.addEventListener('change', (e) => {
          e.stopPropagation();
          const val = e.target.value;
          if (!val) return;
          if (!node.config.headers) node.config.headers = {};
          if (val === 'custom') {
            node.config.headers['X-Custom-Header'] = 'value';
          } else {
            const parts = val.split('|');
            const k = parts[0];
            const v = parts[1] || '';
            node.config.headers[k] = v;
          }
          this.render(this.container);
        });
      }

      // Headers: Leere Zeile hinzufügen
      const btnAddHeader = card.querySelector('#btn-add-header');
      if (btnAddHeader) {
        btnAddHeader.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config.headers) node.config.headers = {};
          node.config.headers['Header-Name'] = 'Value';
          this.render(this.container);
        });
      }

      card.querySelectorAll('.btn-remove-header').forEach((btn, idx) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const keys = Object.keys(node.config.headers || {});
          if (keys[idx]) {
            delete node.config.headers[keys[idx]];
            this.render(this.container);
          }
        });
      });

      card.querySelectorAll('.header-row').forEach(row => {
        const kInp = row.querySelector('.header-key');
        const vInp = row.querySelector('.header-val');
        const saveHeaders = () => {
          const newHeaders = {};
          card.querySelectorAll('.header-row').forEach(r => {
            const k = r.querySelector('.header-key')?.value?.trim();
            const v = r.querySelector('.header-val')?.value || '';
            if (k) newHeaders[k] = v;
          });
          node.config.headers = newHeaders;
        };
        kInp?.addEventListener('change', saveHeaders);
        vInp?.addEventListener('change', saveHeaders);
      });

      // Cookies
      const btnAddCookie = card.querySelector('#btn-add-cookie');
      if (btnAddCookie) {
        btnAddCookie.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config.cookies) node.config.cookies = {};
          node.config.cookies['cookie_name'] = 'cookie_value';
          this.render(this.container);
        });
      }

      card.querySelectorAll('.btn-remove-cookie').forEach((btn, idx) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const keys = Object.keys(node.config.cookies || {});
          if (keys[idx]) {
            delete node.config.cookies[keys[idx]];
            this.render(this.container);
          }
        });
      });

      card.querySelectorAll('.cookie-row').forEach(row => {
        const kInp = row.querySelector('.cookie-key');
        const vInp = row.querySelector('.cookie-val');
        const saveCookies = () => {
          const newCookies = {};
          card.querySelectorAll('.cookie-row').forEach(r => {
            const k = r.querySelector('.cookie-key')?.value?.trim();
            const v = r.querySelector('.cookie-val')?.value || '';
            if (k) newCookies[k] = v;
          });
          node.config.cookies = newCookies;
        };
        kInp?.addEventListener('change', saveCookies);
        vInp?.addEventListener('change', saveCookies);
      });

      // Extraktoren Presets & Aktionen
      const addExtract = (preset) => {
        if (!node.config.extract) node.config.extract = [];
        node.config.extract.push(preset);
        this.render(this.container);
      };

      card.querySelector('#btn-add-extract-boundary')?.addEventListener('click', (e) => {
        e.stopPropagation();
        addExtract({ type: 'boundary', var: 'authToken', left: 'token":"', right: '"', ordinal: '1', source: 'body', default: 'NOT_FOUND' });
      });

      card.querySelector('#btn-add-extract-jsonpath')?.addEventListener('click', (e) => {
        e.stopPropagation();
        addExtract({ type: 'jsonpath', var: 'userId', path: '$.data.id', default: 'NOT_FOUND' });
      });

      card.querySelector('#btn-add-extract-regex')?.addEventListener('click', (e) => {
        e.stopPropagation();
        addExtract({ type: 'regex', var: 'matchVal', expression: 'id=([0-9]+)', group: 1, ordinal: '1', source: 'body', default: 'NOT_FOUND' });
      });

      card.querySelector('#btn-add-extract-header')?.addEventListener('click', (e) => {
        e.stopPropagation();
        addExtract({ type: 'header', var: 'redirectUrl', name: 'Location', default: 'NOT_FOUND' });
      });

      card.querySelector('#btn-add-extract-cookie')?.addEventListener('click', (e) => {
        e.stopPropagation();
        addExtract({ type: 'cookie', var: 'sessionId', name: 'session_id', default: 'NOT_FOUND' });
      });

      card.querySelectorAll('.btn-remove-extract').forEach((btn, idx) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          node.config.extract.splice(idx, 1);
          this.render(this.container);
        });
      });

      card.querySelectorAll('.extract-row').forEach((extCard, idx) => {
        const ext = (node.config.extract || [])[idx];
        if (!ext) return;

        const saveFields = () => {
          if (!node.config.extract || !node.config.extract[idx]) return;
          const current = node.config.extract[idx];
          const vInp = extCard.querySelector('.ext-field-var');
          const srcSel = extCard.querySelector('.ext-field-source');
          const leftInp = extCard.querySelector('.ext-field-left');
          const rightInp = extCard.querySelector('.ext-field-right');
          const pathInp = extCard.querySelector('.ext-field-path');
          const exprInp = extCard.querySelector('.ext-field-expr');
          const nameInp = extCard.querySelector('.ext-field-name');

          if (vInp) current.var = vInp.value.trim();
          if (srcSel) current.source = srcSel.value;
          if (leftInp) current.left = leftInp.value;
          if (rightInp) current.right = rightInp.value;
          if (pathInp) current.path = pathInp.value.trim();
          if (exprInp) current.expression = exprInp.value.trim();
          if (nameInp) current.name = nameInp.value.trim();
        };

        extCard.querySelectorAll('input, select').forEach(el => {
          el.addEventListener('change', saveFields);
        });
      });

      // Checks Presets
      const addCheck = (chk) => {
        if (!node.config.checks) node.config.checks = [];
        node.config.checks.push(chk);
        this.render(this.container);
      };

      card.querySelector('#btn-add-check-status')?.addEventListener('click', (e) => {
        e.stopPropagation();
        addCheck({ type: 'status', op: 'eq', value: 200, on_fail: 'continue' });
      });

      card.querySelector('#btn-add-check-duration')?.addEventListener('click', (e) => {
        e.stopPropagation();
        addCheck({ type: 'duration', op: 'lte', value: 2000, on_fail: 'continue' });
      });

      card.querySelector('#btn-add-check-body')?.addEventListener('click', (e) => {
        e.stopPropagation();
        addCheck({ type: 'body_contains', op: 'contains', value: 'OK', on_fail: 'continue' });
      });

      card.querySelectorAll('.btn-remove-check').forEach((btn, idx) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          node.config.checks.splice(idx, 1);
          this.render(this.container);
        });
      });

      card.querySelectorAll('.check-row').forEach((chkCard, idx) => {
        const chk = (node.config.checks || [])[idx];
        if (!chk) return;

        const saveFields = () => {
          if (!node.config.checks || !node.config.checks[idx]) return;
          const current = node.config.checks[idx];
          const opSel = chkCard.querySelector('.chk-field-op');
          const valInp = chkCard.querySelector('.chk-field-val');
          const onFailSel = chkCard.querySelector('.chk-field-onfail');

          if (opSel) current.op = opSel.value;
          if (valInp) {
            current.value = current.type === 'status' || current.type === 'duration' 
              ? parseInt(valInp.value, 10) || 200 
              : valInp.value;
          }
          if (onFailSel) current.on_fail = onFailSel.value;
        };

        chkCard.querySelectorAll('input, select').forEach(el => {
          el.addEventListener('change', saveFields);
        });
      });
    }

    // 4. Timing Think
    else if (node.type === 'timing.think') {
      card.querySelectorAll('input[name="think-mode"]').forEach(radio => {
        radio.addEventListener('change', () => {
          if (!node.config) node.config = {};
          node.config.mode = radio.value;
          const wrapR = card.querySelector('#wrap-think-random');
          const wrapF = card.querySelector('#wrap-think-fixed');
          if (wrapR) wrapR.classList.toggle('hidden', radio.value !== 'random');
          if (wrapF) wrapF.classList.toggle('hidden', radio.value !== 'fixed');
        });
      });
      const maxInp = card.querySelector('#inp-think-max');
      if (maxInp) {
        maxInp.addEventListener('change', (e) => {
          node.config.max_ms = parseInt(e.target.value, 10) || 3000;
        });
      }
      const fixInp = card.querySelector('#inp-think-fixed');
      if (fixInp) {
        fixInp.addEventListener('change', (e) => {
          node.config.fixed_ms = parseInt(e.target.value, 10) || 2000;
        });
      }
    }

    // 5. Data Fetch
    else if (node.type === 'data.fetch') {
      const poolSel = card.querySelector('#inp-fetch-pool');
      if (poolSel) {
        poolSel.addEventListener('change', (e) => {
          node.config.testdata = e.target.value;
          this.render(this.container);
        });
      }
    }

    // 6. Flow If
    else if (node.type === 'flow.if') {
      const leftInp = card.querySelector('#inp-if-left');
      const opSel = card.querySelector('#inp-if-op');
      const rightInp = card.querySelector('#inp-if-right');
      const saveIf = () => {
        node.config.condition = {
          all: [{
            left: leftInp?.value || '',
            op: opSel?.value || 'eq',
            right: rightInp?.value || ''
          }]
        };
      };
      leftInp?.addEventListener('change', saveIf);
      opSel?.addEventListener('change', () => { saveIf(); this.render(this.container); });
      rightInp?.addEventListener('change', saveIf);
    }

    // 7. Flow Start / Stop
    else if (node.type === 'flow.start') {
      const labelInp = card.querySelector('#inp-start-label');
      if (labelInp) {
        labelInp.addEventListener('change', (e) => {
          node.config.label = e.target.value;
          node.name = e.target.value;
          this.render(this.container);
        });
      }
    }
    else if (node.type === 'flow.stop') {
      const scopeSel = card.querySelector('#inp-stop-scope');
      if (scopeSel) {
        scopeSel.addEventListener('change', (e) => {
          node.config.scope = e.target.value;
        });
      }
    }

    // 8. Flow Transaction
    else if (node.type === 'flow.transaction') {
      const txNameInp = card.querySelector('#inp-tx-name');
      if (txNameInp) {
        txNameInp.addEventListener('input', (e) => {
          if (!node.config) node.config = {};
          node.config.name = e.target.value;
          node.name = e.target.value;
        });
        txNameInp.addEventListener('change', () => {
          this.render(this.container);
        });
      }

      card.querySelectorAll('input[name="tx-think-mode"]').forEach(r => {
        r.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          node.config.ignore_think_time = e.target.value === 'net';
          this.render(this.container);
        });
      });

      const txSlaInp = card.querySelector('#inp-tx-sla');
      if (txSlaInp) {
        txSlaInp.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          node.config.sla_ms = e.target.value ? parseInt(e.target.value, 10) : null;
          this.render(this.container);
        });
      }

      const txSlaClassSel = card.querySelector('#inp-tx-sla-class');
      if (txSlaClassSel) {
        txSlaClassSel.addEventListener('change', (e) => {
          if (!node.config) node.config = {};
          node.config.sla_class = e.target.value.trim() || null;
          this.render(this.container);
        });
      }

      card.querySelectorAll('.tx-sla-preset').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.config) node.config = {};
          node.config.sla_ms = parseInt(btn.getAttribute('data-ms'), 10);
          this.render(this.container);
        });
      });

      // Sub-Schritte hinzufügen
      const addHttpBtn = card.querySelector('[data-action="tx-add-http"]');
      if (addHttpBtn) {
        addHttpBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.slots) node.slots = {};
          if (!Array.isArray(node.slots.body)) node.slots.body = [];
          node.slots.body.push({
            id: `n_req_${Math.random().toString(36).substring(2, 6)}`,
            type: 'http.request',
            name: 'HTTP Request',
            config: { method: 'GET', url: '{{ base_url }}/api', headers: {} },
            wires: [[]],
            _expanded: true
          });
          this.render(this.container);
        });
      }

      const addThinkBtn = card.querySelector('[data-action="tx-add-think"]');
      if (addThinkBtn) {
        addThinkBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (!node.slots) node.slots = {};
          if (!Array.isArray(node.slots.body)) node.slots.body = [];
          node.slots.body.push({
            id: `n_think_${Math.random().toString(36).substring(2, 6)}`,
            type: 'timing.think',
            name: 'Denkzeit',
            config: { mode: 'random', max_ms: 3000, recorded_ms: 2500 },
            wires: [[]],
            _expanded: true
          });
          this.render(this.container);
        });
      }

      // Sub-Schritte auf-/zuklappen
      card.querySelectorAll('[data-action="substep-toggle-expand"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const subId = btn.getAttribute('data-substep-id');
          const step = (node.slots?.body || []).find(s => s.id === subId);
          if (step) {
            step._expanded = step._expanded === false;
            this.render(this.container);
          }
        });
      });

      // Sub-Schritte löschen
      card.querySelectorAll('[data-action="substep-delete"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const subId = btn.getAttribute('data-substep-id');
          if (node.slots?.body) {
            node.slots.body = node.slots.body.filter(s => s.id !== subId);
            this.render(this.container);
          }
        });
      });

      // Sub-Schritte verschieben
      card.querySelectorAll('[data-action="substep-move-up"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const subId = btn.getAttribute('data-substep-id');
          const list = node.slots?.body || [];
          const idx = list.findIndex(s => s.id === subId);
          if (idx > 0) {
            const temp = list[idx - 1];
            list[idx - 1] = list[idx];
            list[idx] = temp;
            this.render(this.container);
          }
        });
      });

      card.querySelectorAll('[data-action="substep-move-down"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const subId = btn.getAttribute('data-substep-id');
          const list = node.slots?.body || [];
          const idx = list.findIndex(s => s.id === subId);
          if (idx !== -1 && idx < list.length - 1) {
            const temp = list[idx + 1];
            list[idx + 1] = list[idx];
            list[idx] = temp;
            this.render(this.container);
          }
        });
      });

      // 1:1 Rekursive Bindung aller Formular-Events für jeden Sub-Schritt!
      for (const step of (node.slots?.body || [])) {
        const substepForm = card.querySelector(`.flow-tx-substep-form[data-node-id="${step.id}"]`);
        if (substepForm) {
          this._attachInlineCardEvents(substepForm, step);
        }
      }
    }
  }
};
