/**
 * request_editor.js
 * Gemeinsamer Event-Binder für die Request-Editor-Spalte
 * (siehe request_editor.template.js). Wird von Flow-Studio und
 * Request-Werkbank genutzt, damit beide denselben Editor teilen.
 *
 * Der Aufrufer stellt bereit:
 *   getDraft()    – liefert den aktuellen (veränderbaren) Entwurf.
 *   onCommit()    – übernimmt den Entwurf ins Modell (ohne Re-Render).
 *   onRerender()  – strukturelle Änderung → Neuaufbau der Ansicht.
 *   onSlaChange() – optional: SLA geändert (Flow: Canvas-Lanes neu zeichnen).
 *   onSlaSyncCheck() – optional: SLA-Wert als Latenz-Check übernehmen.
 */

const LIST_FIELD = { header: 'headers', query: 'query', cookie: 'cookies', var: 'variables' };

export function bindRequestEditorColumn(root, {
  mode = 'flow',
  getDraft,
  onCommit = () => {},
  onRerender = () => {},
  onSlaChange = null,
  onSlaSyncCheck = null,
  availableSlas = []
} = {}) {
  if (!root) return;
  const draft = getDraft();
  if (!draft) return;

  const q = (sel) => root.querySelector(sel);
  const qa = (sel) => Array.from(root.querySelectorAll(sel));

  // Methode
  const methodSel = q('[data-role="method"]');
  if (methodSel) {
    methodSel.addEventListener('change', (e) => {
      draft.method = e.target.value;
      onCommit();
      onRerender();
    });
  }

  // URL
  const urlInput = q('[data-role="url"]');
  if (urlInput) {
    urlInput.addEventListener('change', (e) => {
      draft.url = e.target.value.trim();
      onCommit();
    });
  }

  // Body-Typ + Inhalt
  const bodyTypeSel = q('[data-role="body-type"]');
  const bodyWrap = q('[data-role="body-wrap"]');
  if (bodyTypeSel) {
    bodyTypeSel.addEventListener('change', (e) => {
      draft.bodyType = e.target.value;
      if (bodyWrap) bodyWrap.classList.toggle('hidden', e.target.value === 'none');
      onCommit();
    });
  }
  const bodyContent = q('[data-role="body-content"]');
  if (bodyContent) {
    bodyContent.addEventListener('input', (e) => {
      draft.bodyContent = e.target.value;
      onCommit();
    });
  }

  // Schlüssel-Wert-Listen (Header, Query, Cookies, Variablen)
  Object.entries(LIST_FIELD).forEach(([role, field]) => {
    if (!Array.isArray(draft[field])) draft[field] = [];

    const addBtn = q(`[data-role="${role}-add"]`);
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        draft[field].push({ key: '', value: '', enabled: true });
        onCommit();
        onRerender();
      });
    }

    qa(`[data-role="${role}-row"]`).forEach((row) => {
      const idx = parseInt(row.getAttribute('data-index'), 10);
      const keyInp = row.querySelector(`[data-role="${role}-key"]`);
      const valInp = row.querySelector(`[data-role="${role}-value"]`);
      const enInp = row.querySelector(`[data-role="${role}-enabled"]`);
      const delBtn = row.querySelector(`[data-role="${role}-del"]`);

      if (keyInp) {
        keyInp.addEventListener('change', (e) => {
          if (draft[field][idx]) draft[field][idx].key = e.target.value.trim();
          onCommit();
          onRerender();
        });
      }
      if (valInp) {
        valInp.addEventListener('change', (e) => {
          if (draft[field][idx]) draft[field][idx].value = e.target.value;
          onCommit();
        });
      }
      if (enInp) {
        enInp.addEventListener('change', (e) => {
          if (draft[field][idx]) draft[field][idx].enabled = e.target.checked;
          onCommit();
        });
      }
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          draft[field].splice(idx, 1);
          onCommit();
          onRerender();
        });
      }
    });
  });

  // Tests: erwarteter Statuscode
  const expectInp = q('[data-role="expect-status"]');
  if (expectInp) {
    expectInp.addEventListener('change', (e) => {
      draft.expectStatus = parseInt(e.target.value, 10) || 200;
      onCommit();
    });
  }

  // Testdaten-Verknüpfung (Sammlung)
  const testdataInp = q('[data-role="testdata-ref"]');
  if (testdataInp) {
    testdataInp.addEventListener('input', (e) => {
      draft.testdataRef = e.target.value;
      onCommit();
    });
  }

  if (mode !== 'flow') return;

  // SLA-Klasse
  const slaClassSel = q('[data-role="sla-class"]');
  if (slaClassSel) {
    slaClassSel.addEventListener('change', (e) => {
      const val = e.target.value.trim();
      draft.slaClass = val || null;
      if (val) {
        const slas = availableSlas || [];
        const match = slas.find((s) => s.name === val);
        if (match && match.max_response_time_ms && !draft.slaMs) {
          draft.slaMs = match.max_response_time_ms;
          const msInp = q('[data-role="sla-ms"]');
          if (msInp) msInp.value = match.max_response_time_ms;
        }
      }
      onCommit();
      if (onSlaChange) onSlaChange();
    });
  }

  const slaMsInp = q('[data-role="sla-ms"]');
  if (slaMsInp) {
    slaMsInp.addEventListener('change', (e) => {
      draft.slaMs = e.target.value ? parseInt(e.target.value, 10) : null;
      onCommit();
      if (onSlaChange) onSlaChange();
    });
  }

  qa('[data-role="sla-preset"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const ms = parseInt(btn.getAttribute('data-ms'), 10);
      draft.slaMs = ms;
      const msInp = q('[data-role="sla-ms"]');
      if (msInp) msInp.value = ms;
      onCommit();
      if (onSlaChange) onSlaChange();
    });
  });

  const btnSync = q('[data-role="sla-sync-check"]');
  if (btnSync) {
    btnSync.addEventListener('click', () => {
      if (onSlaSyncCheck) onSlaSyncCheck(draft);
    });
  }
}
