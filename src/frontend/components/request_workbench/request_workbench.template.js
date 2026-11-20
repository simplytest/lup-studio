/**
 * request_workbench.template.js
 * Reines HTML-Template der Request-Werkbank (Postman-fachliche Request-Sammlung).
 * Strikte Clean-Code-Trennung: reine Renderfunktionen, kein DOM-Zugriff,
 * keine Event-Listener, keine Business-Logik. Dynamische Werte via escapeHtml.
 *
 * Aufbau (3-spaltig):
 *   Links  – Stapel-Liste (Requests der Sammlung)
 *   Mitte  – Request-Editor (Methode/URL/Header/Body, Testdaten-Verknüpfung)
 *   Rechts – Antwort & Vorschau (Status, Dauer, Header, Body)
 */

import { escapeHtml } from '../../utils/html.js';
import { renderRequestEditorColumn, draftFromCollectionRequest } from '../request_editor/request_editor.template.js';

const METHOD_BADGE = {
  GET: 'badge-indigo',
  POST: 'badge-emerald',
  PUT: 'badge-amber',
  PATCH: 'badge-amber',
  DELETE: 'badge-rose',
  HEAD: 'badge-slate',
  OPTIONS: 'badge-slate'
};

function methodBadge(method) {
  return METHOD_BADGE[(method || 'GET').toUpperCase()] || 'badge-slate';
}

function statusBadge(response) {
  if (!response) return 'badge-slate';
  if (response.error) return 'badge-rose';
  const code = Number(response.status_code || 0);
  if (code >= 200 && code < 300) return 'badge-emerald';
  if (code >= 300 && code < 400) return 'badge-amber';
  if (code >= 400) return 'badge-rose';
  return 'badge-slate';
}

function renderStackColumn({ collection, activeRequestId }) {
  const requests = collection?.requests || [];
  const rows = requests.map((r) => {
    const isActive = r.id === activeRequestId;
    const result = r.last_result;
    let dotClass = 'tone-neutral-bg-strong';
    let dotTitle = 'Noch nicht ausgeführt';
    if (result) {
      if (result.ok) {
        dotClass = 'tone-success-solid';
        dotTitle = `OK (${result.status_code}, ${result.duration_ms} ms)`;
      } else {
        dotClass = 'tone-danger-solid';
        dotTitle = `Fehler (${result.status_code || 'ERR'}, ${result.duration_ms ?? 0} ms)`;
      }
    }
    return `
      <div class="rw-list-item ${isActive ? 'is-active' : ''}" data-request-id="${escapeHtml(r.id)}">
        <button class="rw-check ${r.stacked ? 'is-on' : ''}" data-action="toggle-stack" data-request-id="${escapeHtml(r.id)}"
                title="${r.stacked ? 'Vom Stapel nehmen' : 'Auf den Stapel legen'}" aria-label="Stapel umschalten">
          <i data-lucide="${r.stacked ? 'check-square' : 'square'}" class="w-3.5 h-3.5"></i>
        </button>
        <span class="rw-dot ${dotClass}" title="${escapeHtml(dotTitle)}"></span>
        <span class="badge ${methodBadge(r.method)} text-[9px] px-1.5 py-0.5 font-mono">${escapeHtml(r.method || 'GET')}</span>
        <span class="rw-list-name truncate" title="${escapeHtml(r.name || r.url || '')}">${escapeHtml(r.name || r.url || 'Unbenannt')}</span>
        <button class="btn btn-icon rw-list-delete" data-action="delete-request" data-request-id="${escapeHtml(r.id)}"
                title="Request löschen" aria-label="Request löschen">
          <i data-lucide="trash-2" class="w-3 h-3"></i>
        </button>
      </div>
    `;
  }).join('');

  return `
    <div class="rw-col rw-col--stack">
      <div class="rw-col-header">
        <div class="flex items-center space-x-1.5">
          <i data-lucide="layers" class="w-3.5 h-3.5 tone-neutral-fg"></i>
          <span class="font-semibold text-xs">Sammlung</span>
          <span class="badge badge-slate font-mono">${requests.length}</span>
        </div>
        <button id="rw-add-request" class="btn btn-icon" title="Neuen Request anlegen" aria-label="Request hinzufügen">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i>
        </button>
      </div>
      <div class="rw-list">
        ${rows || `<div class="rw-empty">Noch keine Requests. (+ anklicken)</div>`}
      </div>
    </div>
  `;
}

function renderEditorColumn({ activeRequest, running = false }) {
  if (!activeRequest) {
    return `
      <div class="rw-col rw-col--editor">
        ${renderEditorColumnEmpty()}
      </div>
    `;
  }
  const draft = draftFromCollectionRequest(activeRequest);
  return `
    <div class="rw-col rw-col--editor">
      <div class="rw-col-header">
        <div class="flex items-center space-x-1.5">
          <i data-lucide="send" class="w-3.5 h-3.5 tone-primary-fg"></i>
          <span class="font-semibold text-xs">Request</span>
        </div>
        <span class="badge ${activeRequest.stacked ? 'badge-emerald' : 'badge-slate'} font-mono">${activeRequest.stacked ? 'auf Stapel' : 'nicht gestapelt'}</span>
      </div>
      <div class="rw-request-top">
        <div class="rw-name-actions">
          <input type="text" id="rw-name" class="field rw-request-name" aria-label="Request-Name" value="${escapeHtml(activeRequest.name || '')}" placeholder="Request-Name" />
          <button id="rw-execute" class="btn btn-primary btn-sm" ${running ? 'disabled' : ''}
                  title="Request einmal ausführen">
            <i data-lucide="play" class="w-3.5 h-3.5"></i><span>Ausführen</span>
          </button>
        </div>
      </div>
      ${renderRequestEditorColumn({ draft, mode: 'collection' })}
    </div>
  `;
}

function renderEditorColumnEmpty() {
  return `
    <div class="rw-col-header">
      <div class="flex items-center space-x-1.5">
        <i data-lucide="send" class="w-3.5 h-3.5 tone-primary-fg"></i>
        <span class="font-semibold text-xs">Request</span>
      </div>
    </div>
    <div class="rw-scroll rw-center">
      <div class="rw-empty">Wähle links einen Request aus oder lege einen neuen an.</div>
    </div>
  `;
}

function renderResponseColumn({ activeRequest, response, running }) {
  if (running) {
    return `
      <div class="rw-col rw-col--response">
        <div class="rw-col-header">
          <span class="font-semibold text-xs">Antwort &amp; Vorschau</span>
        </div>
        <div class="rw-scroll rw-center"><div class="rw-empty">Anfrage läuft…</div></div>
      </div>
    `;
  }
  const result = response || activeRequest?.last_result;
  if (!result) {
    return `
      <div class="rw-col rw-col--response">
        <div class="rw-col-header">
          <span class="font-semibold text-xs">Antwort &amp; Vorschau</span>
        </div>
        <div class="rw-scroll rw-center"><div class="rw-empty">Noch keine Antwort. Request ausführen.</div></div>
      </div>
    `;
  }

  const headerRows = Object.entries(result.headers || {}).map(([k, v]) => `
    <div class="rw-resp-header" data-header-name="${escapeHtml(k)}">
      <span class="rw-resp-key">${escapeHtml(k)}</span>
      <span class="rw-resp-val">${escapeHtml(v)}</span>
    </div>
  `).join('');

  return `
    <div class="rw-col rw-col--response">
      <div class="rw-col-header">
        <span class="font-semibold text-xs">Antwort &amp; Vorschau</span>
        <div class="flex items-center space-x-1.5">
          <span class="badge ${statusBadge(result)} font-mono">${escapeHtml(result.status_code || 'ERR')} ${escapeHtml(result.status_text || '')}</span>
          <span class="badge badge-slate font-mono">${escapeHtml(result.duration_ms ?? 0)} ms</span>
        </div>
      </div>
      <div class="rw-scroll">
        ${result.error ? `<div class="rw-error-box">${escapeHtml(result.error)}</div>` : ''}
        <h4 class="rw-section-title">Header</h4>
        <div class="rw-resp-headers">${headerRows || '<div class="rw-empty-sub">Keine Header.</div>'}</div>
        <h4 class="rw-section-title">Body</h4>
        <pre class="rw-response-body">${escapeHtml(result.body || '')}</pre>
      </div>
    </div>
  `;
}

/** Freigaben (sammlungsweite Werte): Bereiche und deren Rollen. */
const SHARED_SECTIONS = [
  { id: 'headers', label: 'Header', add: 'Header', role: 'sh-header', keyPh: 'Header', valPh: 'Wert', enabled: true },
  { id: 'cookies', label: 'Cookies', add: 'Cookie', role: 'sh-cookie', keyPh: 'Cookie', valPh: 'Wert', enabled: true },
  { id: 'query', label: 'Query', add: 'Parameter', role: 'sh-query', keyPh: 'Parameter', valPh: 'Wert', enabled: true },
  { id: 'variables', label: 'Variablen', add: 'Variable', role: 'sh-var', keyPh: 'Variable', valPh: 'Wert', enabled: false }
];

function renderSharedRows(list, section) {
  const rows = (list || []).map((item, idx) => `
    <div class="rw-kv-row" data-index="${idx}">
      ${section.enabled ? `<input type="checkbox" class="rw-kv-enabled" data-role="${section.role}-enabled" data-index="${idx}" ${item.enabled === false ? '' : 'checked'}
             title="Aktiv" aria-label="Aktiv" />` : ''}
      <input type="text" class="field rw-kv-key" data-role="${section.role}-key" data-index="${idx}" placeholder="${section.keyPh}" value="${escapeHtml(item.key || '')}" />
      <input type="text" class="field rw-kv-val" data-role="${section.role}-value" data-index="${idx}" placeholder="${section.valPh}" value="${escapeHtml(item.value || '')}" />
      <button class="btn btn-icon btn-danger rw-kv-del" data-role="${section.role}-del" data-index="${idx}" title="Entfernen" aria-label="Entfernen">
        <i data-lucide="x" class="w-3 h-3"></i>
      </button>
    </div>
  `).join('');
  return rows || `<div class="rw-empty-sub">Keine Einträge.</div>`;
}

function renderSharedPanel({ shared, sharedSection }) {
  const active = SHARED_SECTIONS.find((s) => s.id === sharedSection) || SHARED_SECTIONS[0];
  return `
    <div class="rw-shared">
      <div class="rw-col-header">
        <div class="flex items-center space-x-1.5">
          <i data-lucide="share-2" class="w-3.5 h-3.5 tone-primary-fg"></i>
          <span class="font-semibold text-xs">Freigaben (Sammlung)</span>
        </div>
        <button id="rw-shared-close" class="btn btn-icon" title="Freigaben schließen" aria-label="Freigaben schließen">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      </div>
      <div class="rw-section-tabs" role="tablist" aria-label="Freigaben">
        ${SHARED_SECTIONS.map((s) => `
          <button type="button" class="tab rw-section-tab ${active.id === s.id ? 'active' : ''}"
                  role="tab" aria-selected="${active.id === s.id}" data-shared-section="${s.id}">${s.label}</button>
        `).join('')}
      </div>
      <div class="rw-scroll">
        <div class="rw-kv-list">${renderSharedRows(shared?.[active.id], active)}</div>
        <button class="btn btn-secondary btn-sm mt-1" id="rw-shared-add">
          <i data-lucide="plus" class="w-3 h-3"></i><span>${active.add}</span>
        </button>
      </div>
      <div class="rw-shared-footer">
        <span class="rw-shared-hint">Aktive Werte werden vererbt und können übernommen werden.</span>
        <div class="flex items-center space-x-1">
          <button id="rw-shared-apply-current" class="btn btn-secondary btn-sm" title="Aktive Werte in den aktuell ausgewählten Request übernehmen">
            <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i><span>An Request</span>
          </button>
          <button id="rw-shared-apply" class="btn btn-primary btn-sm" title="Aktive Werte in alle Requests übernehmen">
            <i data-lucide="arrow-down-to-line" class="w-3.5 h-3.5"></i><span>An alle</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderResponseContextMenu() {
  return `
    <div class="rw-ctx-menu" id="rw-ctx-menu" hidden>
      <div class="rw-ctx-items" id="rw-ctx-items">
        <button class="rw-ctx-item" data-ctx-action="auth" type="button">
          <i data-lucide="key" class="w-3.5 h-3.5"></i><span>Als Authorization-Header speichern</span>
        </button>
        <button class="rw-ctx-item" data-ctx-action="variable" type="button">
          <i data-lucide="braces" class="w-3.5 h-3.5"></i><span>Als Variable sichern…</span>
        </button>
      </div>
      <div class="rw-ctx-form" id="rw-ctx-form" hidden>
        <label class="rw-ctx-label" for="rw-ctx-varname">Variablenname</label>
        <div class="rw-ctx-row">
          <input type="text" id="rw-ctx-varname" class="field" placeholder="z. B. access_token" />
          <button class="btn btn-primary btn-sm" id="rw-ctx-confirm" type="button">Speichern</button>
        </div>
        <div class="rw-ctx-preview"><span class="rw-ctx-preview-label">Wert:</span> <span id="rw-ctx-value" class="rw-ctx-value"></span></div>
      </div>
    </div>
  `;
}

export function renderRequestWorkbenchTemplate({
  collection = null,
  activeRequestId = null,
  response = null,
  running = false,
  dirty = false,
  saveState = '',
  sharedOpen = false,
  sharedSection = 'headers'
} = {}) {
  const requests = collection?.requests || [];
  const activeRequest = requests.find(r => r.id === activeRequestId) || null;
  const stackCount = requests.filter(r => r.stacked).length;
  const name = collection?.meta?.name || 'Neue Sammlung';

  return `
    <div class="rw-root">
      <div class="rw-toolbar">
        <div class="flex items-center space-x-2">
          <i data-lucide="send" class="w-4 h-4 tone-primary-fg"></i>
          <input type="text" id="rw-collection-name" class="field rw-name-input" value="${escapeHtml(name)}" title="Name der Sammlung" />
          <span class="badge badge-indigo font-mono" title="Requests auf dem Stapel">Stapel: ${stackCount}</span>
          ${dirty ? '<span class="badge badge-amber">ungespeichert</span>' : ''}
          ${saveState ? `<span class="tone-neutral-fg-subtle text-[11px]">${escapeHtml(saveState)}</span>` : ''}
        </div>
        <div class="flex items-center space-x-1.5">
          <button id="rw-shared-toggle" class="btn btn-secondary btn-sm" aria-pressed="${sharedOpen}"
                  title="Gemeinsame Werte (Header/Cookies/Query/Variablen) für alle Requests">
            <i data-lucide="share-2" class="w-3.5 h-3.5"></i><span>Freigaben</span>
          </button>
          <button id="rw-save" class="btn btn-secondary btn-sm">
            <i data-lucide="save" class="w-3.5 h-3.5"></i><span>Speichern</span>
          </button>
          <button id="rw-promote-flow" class="btn btn-primary btn-sm" ${stackCount === 0 ? 'disabled' : ''}
                  title="Aus dem Stapel einen Flow (.flow.json) definieren">
            <i data-lucide="workflow" class="w-3.5 h-3.5"></i><span>Flow aus Stapel</span>
          </button>
        </div>
      </div>
      <div class="rw-body">
        ${renderStackColumn({ collection, activeRequestId })}
        ${renderEditorColumn({ activeRequest, running })}
        ${renderResponseColumn({ activeRequest, response, running })}
        ${sharedOpen ? renderSharedPanel({ shared: collection?.shared, sharedSection }) : ''}
      </div>
      ${renderResponseContextMenu()}
    </div>
  `;
}
