/**
 * request_workbench.js
 * Controller der Request-Werkbank (Postman-fachliche Request-Sammlung).
 *
 * Verantwortlich für State, DOM-Selektoren, Event-Listener und API-Calls.
 * Das HTML-Markup liegt vollständig in request_workbench.template.js.
 *
 * Funktionen:
 *  - Requests anlegen/bearbeiten und mit Testdaten (Variablen) verknüpfen
 *  - Sofortige Einzelausführung (1-VU) gegen die REST-API
 *  - Requests auf einen Stapel legen
 *  - Aus dem Stapel einen Flow (.flow.json) definieren
 */

import { renderRequestWorkbenchTemplate } from './request_workbench.template.js';
import { bindRequestEditorColumn } from '../request_editor/request_editor.js';
import { draftFromCollectionRequest, applyDraftToCollectionRequest } from '../request_editor/request_editor.template.js';
import {
  parseRequestCollection,
  serializeRequestCollection,
  createEmptyRequestCollection,
  createEmptyRequest,
  createEmptyShared,
  requestCollectionToFlow,
  buildExecutionPayload,
  detectJsonPath,
  REQUEST_COLLECTION_EXTENSION
} from '../../../shared/requests/request_collection_model.js';
import { logService } from '../../services/log_service.js';
import { ensureLocalAgent, executeHttpRequest } from '../../services/agent_client.js';

const SENSITIVE_FIELD = /authorization|cookie|token|secret|password|api[_-]?key|session/i;
const LOG_BODY_LIMIT = 5000;

function redactStructuredValue(value) {
  if (Array.isArray(value)) return value.map(redactStructuredValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
    key,
    SENSITIVE_FIELD.test(key) ? '[REDACTED]' : redactStructuredValue(entry)
  ]));
}

function sanitizeUrlForLog(value) {
  const raw = String(value || '');
  try {
    const url = new URL(raw);
    for (const key of url.searchParams.keys()) {
      if (SENSITIVE_FIELD.test(key)) url.searchParams.set(key, '[REDACTED]');
    }
    return url.toString();
  } catch (_) {
    const hashIndex = raw.indexOf('#');
    const hash = hashIndex >= 0 ? raw.slice(hashIndex) : '';
    const withoutHash = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
    const queryIndex = withoutHash.indexOf('?');
    if (queryIndex < 0) return raw;
    const base = withoutHash.slice(0, queryIndex);
    const params = new URLSearchParams(withoutHash.slice(queryIndex + 1));
    for (const key of params.keys()) {
      if (SENSITIVE_FIELD.test(key)) params.set(key, '[REDACTED]');
    }
    return `${base}?${params.toString()}${hash}`;
  }
}

function sanitizeBodyForLog(value) {
  if (value === null || value === undefined || value === '') return value;
  const raw = String(value);
  let safe = raw;
  try {
    safe = JSON.stringify(redactStructuredValue(JSON.parse(raw)));
  } catch (_) {
    if (raw.includes('=')) {
      const params = new URLSearchParams(raw);
      for (const key of params.keys()) {
        if (SENSITIVE_FIELD.test(key)) params.set(key, '[REDACTED]');
      }
      safe = params.toString();
    } else {
      safe = raw.replace(
        /((?:password|token|secret|api[_-]?key|authorization|cookie|session)\s*["']?\s*[:=]\s*["']?)[^&\s,}"']+/gi,
        '$1[REDACTED]'
      );
    }
  }
  return safe.length > LOG_BODY_LIMIT ? `${safe.slice(0, LOG_BODY_LIMIT)}… [gekürzt]` : safe;
}

function sanitizeRequestForLog(payload) {
  const headers = Object.fromEntries(Object.entries(payload.headers || {}).map(([key, value]) => [
    key,
    SENSITIVE_FIELD.test(key) ? '[REDACTED]' : value
  ]));
  return {
    ...payload,
    url: sanitizeUrlForLog(payload.url),
    headers,
    body: sanitizeBodyForLog(payload.body)
  };
}

function sanitizeResponseForLog(response) {
  const headers = Object.fromEntries(Object.entries(response.headers || {}).map(([key, value]) => [
    key,
    SENSITIVE_FIELD.test(key) ? '[REDACTED]' : value
  ]));
  return { ...response, headers, body: sanitizeBodyForLog(response.body) };
}

export class RequestWorkbench {
  constructor() {
    this.project = null;
    this.script = null;
    this.container = null;
    this.collection = createEmptyRequestCollection();
    this.activeRequestId = null;
    this.response = null;
    this.running = false;
    this.dirty = false;
    this.saveState = '';
    this.sharedOpen = false;
    this.sharedSection = 'headers';
    this._bound = false;
  }

  async open(project, script, container) {
    this.project = project || window.app?.activeProject;
    this.script = script || null;
    this.container = container || this.container;
    this.response = null;
    this.running = false;
    this.dirty = false;
    this.saveState = '';
    this.sharedOpen = false;
    this.sharedSection = 'headers';

    const raw = await this._loadContent();
    this.collection = parseRequestCollection(raw);
    if (!this.collection.meta?.name && script?.name) {
      this.collection.meta.name = script.name.replace(/\.requests(\.json)?$/i, '');
    }
    this.activeRequestId = this.collection.requests[0]?.id || null;
    this.render();
  }

  async _loadContent() {
    if (this.script?.content) return this.script.content;
    const projectId = this.project?.id;
    const scriptId = this.script?.id;
    if (!projectId || !scriptId) return null;
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/scripts/${scriptId}`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (!res.ok) return null;
      const full = await res.json();
      this.script.content = full.content || '';
      return this.script.content;
    } catch (e) {
      console.error('Request-Sammlung konnte nicht geladen werden:', e);
      return null;
    }
  }

  render() {
    if (!this.container) return;
    this.container.innerHTML = renderRequestWorkbenchTemplate({
      collection: this.collection,
      activeRequestId: this.activeRequestId,
      response: this.response,
      running: this.running,
      dirty: this.dirty,
      saveState: this.saveState,
      sharedOpen: this.sharedOpen,
      sharedSection: this.sharedSection
    });
    if (window.lucide) window.lucide.createIcons();
    this._bind();
  }

  _activeRequest() {
    return (this.collection.requests || []).find(r => r.id === this.activeRequestId) || null;
  }

  _markDirty() {
    this.dirty = true;
    this.saveState = '';
  }

  _bind() {
    const root = this.container;
    if (!root) return;

    // Sammlungsname
    const nameInput = root.querySelector('#rw-collection-name');
    if (nameInput) {
      nameInput.addEventListener('input', () => {
        this.collection.meta.name = nameInput.value;
        this._markDirty();
      });
    }

    // Stapel-Liste: Auswahl & Stapel-Toggle
    root.querySelectorAll('.rw-list-item').forEach(item => {
      item.addEventListener('click', (e) => {
        const toggle = e.target.closest('[data-action="toggle-stack"]');
        const deleteButton = e.target.closest('[data-action="delete-request"]');
        const reqId = item.getAttribute('data-request-id');
        if (toggle) {
          e.stopPropagation();
          this._toggleStack(reqId);
          return;
        }
        if (deleteButton) {
          e.stopPropagation();
          this._deleteRequest(reqId);
          return;
        }
        this.activeRequestId = reqId;
        this.response = null;
        this.render();
      });
    });

    const addBtn = root.querySelector('#rw-add-request');
    if (addBtn) addBtn.addEventListener('click', () => this._addRequest());

    // Gemeinsame Request-Editor-Spalte (geteilt mit dem Flow-Studio)
    const req = this._activeRequest();
    if (req) {
      this._draft = draftFromCollectionRequest(req);
      bindRequestEditorColumn(root, {
        mode: 'collection',
        getDraft: () => this._draft,
        onCommit: () => {
          applyDraftToCollectionRequest(this._draft, req);
          this._markDirty();
          this._refreshStackTitle();
        },
        onRerender: () => this.render()
      });
    }

    // Request-Name (in der Editor-Kopfzeile)
    const requestNameInput = root.querySelector('#rw-name');
    if (requestNameInput) {
      requestNameInput.addEventListener('input', () => {
        if (req) { req.name = requestNameInput.value; this._markDirty(); this._refreshStackTitle(); }
      });
    }

    // Aktionen
    const execBtn = root.querySelector('#rw-execute');
    if (execBtn) execBtn.addEventListener('click', () => this._execute());

    const saveBtn = root.querySelector('#rw-save');
    if (saveBtn) saveBtn.addEventListener('click', () => this.save());

    const promoteBtn = root.querySelector('#rw-promote-flow');
    if (promoteBtn) promoteBtn.addEventListener('click', () => this._promoteToFlow());

    // Freigaben (gemeinsame Werte der Sammlung)
    const sharedToggle = root.querySelector('#rw-shared-toggle');
    if (sharedToggle) sharedToggle.addEventListener('click', () => {
      this.sharedOpen = !this.sharedOpen;
      this.render();
    });

    const sharedClose = root.querySelector('#rw-shared-close');
    if (sharedClose) sharedClose.addEventListener('click', () => {
      this.sharedOpen = false;
      this.render();
    });

    root.querySelectorAll('[data-shared-section]').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.sharedSection = tab.getAttribute('data-shared-section') || 'headers';
        this.render();
      });
    });

    const sharedAdd = root.querySelector('#rw-shared-add');
    if (sharedAdd) sharedAdd.addEventListener('click', () => this._addSharedEntry());

    const sharedApply = root.querySelector('#rw-shared-apply');
    if (sharedApply) sharedApply.addEventListener('click', () => this._applySharedToAll());

    const sharedApplyCurrent = root.querySelector('#rw-shared-apply-current');
    if (sharedApplyCurrent) sharedApplyCurrent.addEventListener('click', () => this._applySharedToCurrent());

    this._bindSharedFields();

    // Kontextmenü auf Antwort-Body und -Headern (markierten Text als Variable/Auth speichern)
    const respBody = root.querySelector('.rw-response-body');
    if (respBody) respBody.addEventListener('contextmenu', (e) => this._openResponseContextMenu(e, 'body'));
    root.querySelectorAll('.rw-resp-header').forEach((row) => {
      row.addEventListener('contextmenu', (e) => this._openResponseContextMenu(e, 'header'));
    });

    // Klick außerhalb schließt das Kontextmenü
    root.addEventListener('click', (e) => {
      const menu = root.querySelector('#rw-ctx-menu');
      if (menu && !menu.contains(e.target)) this._closeResponseContextMenu();
    });
  }

  /** Öffnet das Kontextmenü für markierten Antwort-Text. */
  _openResponseContextMenu(event, source) {
    const selection = (window.getSelection() || '').toString().trim();
    let text = selection;
    let headerName = null;
    if (source === 'header') {
      const row = event.target.closest('.rw-resp-header');
      headerName = row?.getAttribute('data-header-name') || null;
      if (!text) text = row?.querySelector('.rw-resp-val')?.textContent?.trim() || '';
    }
    if (!text) return;
    event.preventDefault();
    const menu = this.container.querySelector('#rw-ctx-menu');
    if (!menu) return;
    const itemsEl = menu.querySelector('#rw-ctx-items');
    const formEl = menu.querySelector('#rw-ctx-form');
    const valueEl = menu.querySelector('#rw-ctx-value');
    const varInput = menu.querySelector('#rw-ctx-varname');
    itemsEl.hidden = false;
    formEl.hidden = true;
    if (varInput) varInput.value = '';
    if (valueEl) valueEl.textContent = text.length > 60 ? `${text.slice(0, 60)}…` : text;

    this._ctxSelection = { text, source, headerName };
    menu.style.left = `${event.clientX}px`;
    menu.style.top = `${event.clientY}px`;
    menu.hidden = false;

    itemsEl.querySelectorAll('[data-ctx-action]').forEach((btn) => {
      btn.onclick = () => {
        const action = btn.getAttribute('data-ctx-action');
        if (action === 'auth') this._saveSelectionAsAuth();
        else if (action === 'variable') this._showVariablePrompt();
      };
    });

    const confirmBtn = menu.querySelector('#rw-ctx-confirm');
    if (confirmBtn) confirmBtn.onclick = () => this._confirmSaveAsVariable();
    if (varInput) varInput.onkeydown = (e) => { if (e.key === 'Enter') this._confirmSaveAsVariable(); };
  }

  _closeResponseContextMenu() {
    const menu = this.container?.querySelector('#rw-ctx-menu');
    if (menu) menu.hidden = true;
    this._ctxSelection = null;
  }

  _showVariablePrompt() {
    const menu = this.container.querySelector('#rw-ctx-menu');
    if (!menu) return;
    menu.querySelector('#rw-ctx-items').hidden = true;
    const formEl = menu.querySelector('#rw-ctx-form');
    formEl.hidden = false;
    const input = formEl.querySelector('#rw-ctx-varname');
    if (input) {
      const sel = this._ctxSelection || {};
      let suggestion = 'variable';
      if (sel.source === 'body') {
        const path = detectJsonPath(this._activeRequest()?.last_result?.body || this.response?.body || '', sel.text);
        if (path) suggestion = path.split('.').pop();
      } else if (sel.headerName) {
        suggestion = sel.headerName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      }
      input.value = suggestion;
      setTimeout(() => { input.focus(); input.select(); }, 0);
    }
  }

  /** Speichert den markierten Text als Variable (Extraktor + Freigabe-Variable). */
  _confirmSaveAsVariable() {
    const menu = this.container.querySelector('#rw-ctx-menu');
    const input = menu?.querySelector('#rw-ctx-varname');
    const name = (input?.value || '').trim();
    if (!name) return;
    this._saveSelectionAsVariable(name);
    this._closeResponseContextMenu();
  }

  _saveSelectionAsVariable(varName) {
    const sel = this._ctxSelection;
    const req = this._activeRequest();
    if (!sel || !req) return;
    req.extract = req.extract || [];
    req.extract = req.extract.filter((e) => (e.name || e.variable) !== varName);
    if (sel.source === 'header' && sel.headerName) {
      req.extract.push({ name: varName, type: 'header', header: sel.headerName });
    } else {
      const path = detectJsonPath(req.last_result?.body || this.response?.body || '', sel.text);
      req.extract.push({ name: varName, type: 'json', expression: path || varName });
    }
    const shared = this.collection.shared || (this.collection.shared = createEmptyShared());
    shared.variables = shared.variables || [];
    const existing = shared.variables.find((v) => v.key === varName);
    if (existing) existing.value = sel.text;
    else shared.variables.push({ key: varName, value: sel.text });

    this._markDirty();
    this.saveState = `Variable '${varName}' gespeichert (Extraktor + Freigabe).`;
    this.render();
  }

  /** Speichert den markierten Text als Authorization-Header (Extraktor + Freigabe-Header). */
  _saveSelectionAsAuth() {
    const sel = this._ctxSelection;
    const req = this._activeRequest();
    if (!sel || !req) return;
    let varName = 'access_token';
    if (sel.source === 'body') {
      const path = detectJsonPath(req.last_result?.body || this.response?.body || '', sel.text);
      if (path) varName = path.split('.').pop();
    } else if (sel.headerName) {
      varName = sel.headerName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'access_token';
    }
    req.extract = req.extract || [];
    req.extract = req.extract.filter((e) => (e.name || e.variable) !== varName);
    if (sel.source === 'header' && sel.headerName) {
      req.extract.push({ name: varName, type: 'header', header: sel.headerName });
    } else {
      const path = detectJsonPath(req.last_result?.body || this.response?.body || '', sel.text);
      req.extract.push({ name: varName, type: 'json', expression: path || varName });
    }
    const shared = this.collection.shared || (this.collection.shared = createEmptyShared());
    shared.variables = shared.variables || [];
    const existingVar = shared.variables.find((v) => v.key === varName);
    if (existingVar) existingVar.value = sel.text;
    else shared.variables.push({ key: varName, value: sel.text });

    shared.headers = shared.headers || [];
    const existingHeader = shared.headers.find((h) => (h.key || '').toLowerCase() === 'authorization');
    if (existingHeader) {
      existingHeader.value = `Bearer {{ ${varName} }}`;
      existingHeader.enabled = true;
    } else {
      shared.headers.push({ key: 'Authorization', value: `Bearer {{ ${varName} }}`, enabled: true });
    }

    this._markDirty();
    this.saveState = `Authorization-Header aus '${varName}' gespeichert.`;
    this.render();
  }

  /** Merge-Helfer: übernimmt die aktiven (enabled) Sammlungs-Werte in eine Ziel-Liste. */
  _mergeSharedInto(targetList, sharedList) {
    (sharedList || []).forEach((item) => {
      if (!item || !item.key) return;
      // Bei Feldern mit aktiv-Flag (Header/Cookies/Query) nur übernehmen, wenn aktiviert.
      // Variablen haben kein enabled → immer übernehmen.
      if ('enabled' in item && item.enabled === false) return;
      const key = item.key.toLowerCase();
      const existing = targetList.find((t) => t && (t.key || '').toLowerCase() === key);
      if (existing) {
        existing.value = item.value ?? '';
        if ('enabled' in item) existing.enabled = item.enabled !== false;
      } else {
        const copy = { key: item.key, value: item.value ?? '' };
        if ('enabled' in item) copy.enabled = item.enabled !== false;
        targetList.push(copy);
      }
    });
  }

  /** Übernimmt die aktiven Freigaben in den aktuell ausgewählten Request. */
  _applySharedToCurrent() {
    const shared = this.collection?.shared;
    const req = this._activeRequest();
    if (!shared || !req) return;
    req.headers = req.headers || [];
    req.cookies = req.cookies || [];
    req.query = req.query || [];
    req.variables = req.variables || [];
    this._mergeSharedInto(req.headers, shared.headers);
    this._mergeSharedInto(req.cookies, shared.cookies);
    this._mergeSharedInto(req.query, shared.query);
    this._mergeSharedInto(req.variables, shared.variables);
    this._markDirty();
    this.saveState = `Freigaben in Request '${req.name || 'ausgewählt'}' übernommen.`;
    this.render();
  }

  /** Übernimmt die aktiven Freigaben in alle Requests (Request-Werte gewinnen). */
  _applySharedToAll() {
    const shared = this.collection?.shared;
    if (!shared) return;
    const requests = this.collection.requests || [];
    requests.forEach((req) => {
      req.headers = req.headers || [];
      req.cookies = req.cookies || [];
      req.query = req.query || [];
      req.variables = req.variables || [];
      this._mergeSharedInto(req.headers, shared.headers);
      this._mergeSharedInto(req.cookies, shared.cookies);
      this._mergeSharedInto(req.query, shared.query);
      this._mergeSharedInto(req.variables, shared.variables);
    });
    this._markDirty();
    this.saveState = `Freigaben an ${requests.length} Request(s) übernommen.`;
    this.render();
  }

  /** Bindet die Eingabefelder des Freigaben-Bereichs (State-Update ohne Re-Render). */
  _bindSharedFields() {
    if (!this.sharedOpen) return;
    const root = this.container;
    const shared = this.collection?.shared;
    if (!root || !shared) return;

    const section = this.sharedSection;
    const list = shared[section] || (shared[section] = []);
    const role = `sh-${section === 'headers' ? 'header' : section === 'cookies' ? 'cookie' : section === 'query' ? 'query' : 'var'}`;

    root.querySelectorAll(`[data-role="${role}-key"]`).forEach((el) => {
      const idx = Number(el.getAttribute('data-index'));
      el.addEventListener('input', () => { if (list[idx]) { list[idx].key = el.value; this._markDirty(); } });
    });
    root.querySelectorAll(`[data-role="${role}-value"]`).forEach((el) => {
      const idx = Number(el.getAttribute('data-index'));
      el.addEventListener('input', () => { if (list[idx]) { list[idx].value = el.value; this._markDirty(); } });
    });
    root.querySelectorAll(`[data-role="${role}-enabled"]`).forEach((el) => {
      const idx = Number(el.getAttribute('data-index'));
      el.addEventListener('change', () => { if (list[idx]) { list[idx].enabled = el.checked; this._markDirty(); } });
    });
    root.querySelectorAll(`[data-role="${role}-del"]`).forEach((el) => {
      const idx = Number(el.getAttribute('data-index'));
      el.addEventListener('click', () => { list.splice(idx, 1); this._markDirty(); this.render(); });
    });
  }

  _addSharedEntry() {
    const shared = this.collection.shared || (this.collection.shared = createEmptyShared());
    const section = this.sharedSection;
    shared[section] = shared[section] || [];
    shared[section].push(section === 'variables' ? { key: '', value: '' } : { key: '', value: '', enabled: true });
    this._markDirty();
    this.render();
  }

  /** Übernimmt die Freigaben (Sammlungs-Werte) in alle Requests (Request-Werte gewinnen). */
  _applySharedToAll() {
    const shared = this.collection?.shared;
    if (!shared) return;
    const mergeInto = (targetList, sharedList) => {
      (sharedList || []).forEach((item) => {
        if (!item || !item.key) return;
        const key = item.key.toLowerCase();
        const existing = targetList.find((t) => t && (t.key || '').toLowerCase() === key);
        if (existing) {
          existing.value = item.value ?? '';
          if ('enabled' in item) existing.enabled = item.enabled !== false;
        } else {
          const copy = { key: item.key, value: item.value ?? '' };
          if ('enabled' in item) copy.enabled = item.enabled !== false;
          targetList.push(copy);
        }
      });
    };

    const requests = this.collection.requests || [];
    requests.forEach((req) => {
      req.headers = req.headers || [];
      req.cookies = req.cookies || [];
      req.query = req.query || [];
      req.variables = req.variables || [];
      mergeInto(req.headers, shared.headers);
      mergeInto(req.cookies, shared.cookies);
      mergeInto(req.query, shared.query);
      mergeInto(req.variables, shared.variables);
    });
    this._markDirty();
    this.saveState = `Freigaben an ${requests.length} Request(s) übernommen.`;
    this.render();
  }

  /** Aktualisiert nur den Namen im Stapel-Eintrag (vermeidet Fokusverlust beim Tippen). */
  _refreshStackTitle() {
    const req = this._activeRequest();
    if (!req) return;
    const item = this.container.querySelector(`.rw-list-item[data-request-id="${req.id}"] .rw-list-name`);
    if (item) item.textContent = req.name || req.url || 'Unbenannt';
  }

  _addRequest() {
    const req = createEmptyRequest(this.collection.requests.length);
    this.collection.requests.push(req);
    this.activeRequestId = req.id;
    this.response = null;
    this._markDirty();
    this.render();
  }

  _deleteRequest(requestId = this.activeRequestId) {
    const idx = this.collection.requests.findIndex(r => r.id === requestId);
    if (idx < 0) return;
    const deletingActiveRequest = this.collection.requests[idx].id === this.activeRequestId;
    this.collection.requests.splice(idx, 1);
    if (deletingActiveRequest) {
      this.activeRequestId = this.collection.requests[0]?.id || null;
      this.response = null;
    }
    this._markDirty();
    this.render();
  }

  _toggleStack(reqId) {
    const req = this.collection.requests.find(r => r.id === reqId);
    if (!req) return;
    req.stacked = !req.stacked;
    this._markDirty();
    this.render();
  }

  async _execute() {
    const req = this._activeRequest();
    if (!req) return;
    const payload = buildExecutionPayload(req, this.collection.shared);
    if (!payload.url) {
      this.saveState = 'Keine URL angegeben.';
      logService.error('Request kann nicht ausgeführt werden: URL fehlt.', 'Request-Werkbank', {
        method: payload.method,
        request_name: req.name
      }, false);
      this.render();
      return;
    }
    const requestForLog = sanitizeRequestForLog(payload);
    logService.info(`HTTP ${payload.method} ${requestForLog.url} wird gesendet.`, 'Request-Werkbank', {
      event: 'request_sent',
      request: requestForLog
    }, false);
    this.running = true;
    this.response = null;
    this.render();

    let result;
    try {
      const agent = await ensureLocalAgent();
      if (!agent.ok) {
        throw new Error(agent.needsManualStart
          ? 'Lokaler Agent ist nicht erreichbar. Bitte den Agenten starten.'
          : (agent.error || 'Lokaler Agent ist nicht erreichbar.'));
      }
      result = await executeHttpRequest({
        method: payload.method,
        url: payload.url,
        headers: payload.headers || {},
        body: payload.body ?? null
      });
    } catch (e) {
      result = { status_code: 0, status_text: 'Request Error', headers: {}, body: String(e), duration_ms: 0, error: String(e) };
    }

    const expectedStatus = Number(req.expect?.status ?? result.status_code);
    const actualStatus = Number(result.status_code);
    if (!result.error && actualStatus !== expectedStatus) {
      result.error = `Erwartet wurde HTTP ${expectedStatus}, erhalten wurde HTTP ${actualStatus}${result.status_text ? ` ${result.status_text}` : ''}.`;
    }
    const requestSucceeded = !result.error && actualStatus === expectedStatus;
    const logDetails = {
      event: 'request_response',
      request: requestForLog,
      expected_status: expectedStatus,
      response: sanitizeResponseForLog(result)
    };
    if (requestSucceeded) {
      logService.success(
        `HTTP ${payload.method} ${requestForLog.url} abgeschlossen: ${actualStatus} ${result.status_text || ''} (${result.duration_ms} ms).`,
        'Request-Werkbank',
        logDetails,
        false
      );
    } else {
      logService.error(
        `HTTP ${payload.method} ${requestForLog.url} fehlgeschlagen: ${result.error || `HTTP ${actualStatus} ${result.status_text || ''}`}.`,
        'Request-Werkbank',
        logDetails,
        false
      );
    }

    this.running = false;
    this.response = result;
    const ok = requestSucceeded;
    req.last_result = {
      status_code: result.status_code,
      status_text: result.status_text,
      duration_ms: result.duration_ms,
      ok,
      at: new Date().toISOString()
    };
    this.render();
  }

  async save() {
    const projectId = this.project?.id;
    const scriptId = this.script?.id;
    if (!projectId || !scriptId) {
      this.saveState = 'Kein Ziel zum Speichern.';
      this.render();
      return;
    }
    const content = serializeRequestCollection(this.collection);
    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/scripts/${scriptId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ content, script_options_json: { file_type: 'request_collection' } })
      });
      if (!res.ok) throw new Error(`Speichern fehlgeschlagen (HTTP ${res.status}).`);
      const updated = await res.json();
      // In-place aktualisieren: tab.script zeigt auf dasselbe Objekt – nur so
      // bleibt der zuletzt gespeicherte Inhalt beim erneuten Öffnen erhalten.
      Object.assign(this.script, updated, { content });
      this.dirty = false;
      this.saveState = 'Gespeichert.';
      if (window.app?.appHeader) {
        window.app.appHeader.showMessage(`Sammlung '${this.script.name}' gespeichert`, 'success');
      }
    } catch (e) {
      this.saveState = `Fehler: ${e.message}`;
      if (window.app?.appHeader) {
        window.app.appHeader.showMessage(this.saveState, 'error');
      }
    }
    this.render();
  }

  async _promoteToFlow() {
    const projectId = this.project?.id;
    if (!projectId) return;
    const stacked = (this.collection.requests || []).filter(r => r.stacked && (r.url || '').trim());
    if (stacked.length === 0) {
      this.saveState = 'Stapel ist leer.';
      this.render();
      return;
    }

    const flow = requestCollectionToFlow(this.collection);
    const baseName = (this.collection.meta?.name || this.script?.name || 'request_flow')
      .replace(/\.requests(\.json)?$/i, '');
    const flowName = `${baseName}.flow.json`;
    const flowsFolder = (this.project?.folders || []).find(f => (f.name || '').toLowerCase() === 'flows');

    const token = localStorage.getItem('luprunner_token');
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/scripts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          name: flowName,
          folder_id: flowsFolder?.id || null,
          content: JSON.stringify(flow, null, 2),
          script_options_json: { file_type: 'flow' }
        })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || 'Flow konnte nicht erstellt werden.');
      }
      const createdScript = await res.json();
      this.saveState = `Flow '${flowName}' erstellt.`;
      this.render();
      if (window.openFlowStudio) {
        window.openFlowStudio(this.project, createdScript);
      }
    } catch (e) {
      this.saveState = `Fehler: ${e.message}`;
      this.render();
    }
  }

  close() {
    this.container = null;
    this.response = null;
    this.running = false;
  }
}

export { REQUEST_COLLECTION_EXTENSION };
