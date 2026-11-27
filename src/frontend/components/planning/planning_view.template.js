/**
 * planning_view.template.js
 * Reines HTML-Template für die Planungs-/Testplan-Assistenten-Ansicht (Phase P1).
 * Strikte Clean-Code-Trennung: reine Renderfunktionen (HTML-Strings), keine
 * DOM-Zugriffe, keine Event-Listener, keine Business-Logik.
 * Dynamische Werte werden ausschließlich über escapeHtml abgesichert.
 */

import { escapeHtml } from '../../utils/html.js';

const KIND_LABELS = {
  text: 'Text',
  pdf: 'PDF',
  docx: 'Word',
  openapi: 'OpenAPI',
  har: 'HAR'
};

function formatKindLabel(kind) {
  if (!kind) return 'Unbekannt';
  return KIND_LABELS[kind] || String(kind);
}

function formatBytes(size) {
  const n = Number(size) || 0;
  if (n <= 0) return '–';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function renderDocumentItem(doc) {
  return `
    <li class="planning-doc-item" data-doc-id="${escapeHtml(doc.id)}"
        data-doc-filename="${escapeHtml(doc.filename)}" data-doc-kind="${escapeHtml(doc.kind || '')}">
      <div class="planning-doc-info">
        <span class="planning-doc-name" title="${escapeHtml(doc.filename)}">${escapeHtml(doc.filename)}</span>
        <span class="planning-doc-meta">
          <span class="badge badge-slate">${escapeHtml(formatKindLabel(doc.kind))}</span>
          <span class="planning-doc-size">${escapeHtml(formatBytes(doc.size))}</span>
          <span class="planning-doc-version">v${escapeHtml(doc.version == null ? 1 : doc.version)}</span>
        </span>
      </div>
      <button class="btn btn-danger btn-icon btn-sm js-planning-del-doc"
              data-doc-id="${escapeHtml(doc.id)}"
              aria-label="Dokument löschen" title="Dokument löschen">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    </li>
  `;
}

function renderDocumentsList({ documents, isLoadingDocs, docsError, projectId }) {
  if (!projectId) {
    return `
      <div class="planning-empty planning-empty-sm">
        <i data-lucide="folder-open" class="w-6 h-6"></i>
        <p>Kein Projekt ausgewählt</p>
      </div>`;
  }
  if (isLoadingDocs && documents.length === 0) {
    return `
      <div class="planning-empty planning-empty-sm">
        <i data-lucide="loader-2" class="w-5 h-5 animate-spin"></i>
        <p>Dokumente werden geladen…</p>
      </div>`;
  }
  if (docsError) {
    return renderBanner(docsError);
  }
  if (documents.length === 0) {
    return `
      <div class="planning-empty planning-empty-sm">
        <i data-lucide="file-plus" class="w-6 h-6"></i>
        <p>Noch keine Anforderungsdokumente</p>
        <span>Text einfügen oder Datei hochladen.</span>
      </div>`;
  }
  return `<ul class="planning-doc-list">${documents.map(renderDocumentItem).join('')}</ul>`;
}

function renderBanner(message, type = 'error') {
  if (!message) return '';
  const variant = type === 'success' ? 'is-success' : (type === 'info' ? 'is-info' : 'is-error');
  const icon = type === 'success' ? 'check-circle' : (type === 'info' ? 'info' : 'alert-triangle');
  return `
    <div class="planning-banner ${variant}" role="status">
      <i data-lucide="${icon}" class="w-4 h-4 shrink-0"></i>
      <span>${escapeHtml(message)}</span>
    </div>`;
}

function renderAssessBar(assessResult, questionAnswers = {}, opts = {}) {
  if (!assessResult) return '';
  const questions = Array.isArray(assessResult.questions) ? assessResult.questions : [];
  const isSaving = !!opts.isSavingAssessment;
  const savedAt = opts.assessmentSavedAt || null;
  return `
    <div class="planning-assess-bar">
      <div class="planning-assess-meta">
        <span class="badge badge-indigo">Modus: ${escapeHtml(assessResult.mode || '–')}</span>
        <span class="badge badge-slate">Dokumente: ${escapeHtml(assessResult.document_count == null ? 0 : assessResult.document_count)}</span>
        <span class="badge badge-slate">Detailtiefe: ${escapeHtml(assessResult.detail_level || '–')}</span>
        <span class="badge badge-slate">Anker: ${escapeHtml(assessResult.anchor_count == null ? 0 : assessResult.anchor_count)}</span>
      </div>
      ${questions.length ? `
        <div class="planning-questions">
          <div class="planning-questions-header">
            <span class="planning-questions-title">
              <i data-lucide="help-circle" class="w-3.5 h-3.5"></i> Offene Fragen
            </span>
            <div class="planning-questions-actions">
              ${savedAt ? `<span class="badge badge-emerald" title="Gespeichert am ${escapeHtml(savedAt)}">
                <i data-lucide="check" class="w-3 h-3"></i> gespeichert
              </span>` : ''}
              <button class="btn btn-primary btn-sm js-planning-save-assessment"
                      ${isSaving ? 'disabled' : ''}
                      aria-label="Antworten speichern"
                      title="Antworten speichern">
                <i data-lucide="${isSaving ? 'loader-2' : 'save'}" class="w-3.5 h-3.5 ${isSaving ? 'animate-spin' : ''}"></i>
                <span>${isSaving ? 'Speichern…' : 'Antworten speichern'}</span>
              </button>
            </div>
          </div>
          <ul class="planning-questions-list">
            ${questions.map(q => `
              <li class="planning-question-item">
                <div class="planning-question-text">${escapeHtml(q)}</div>
                <textarea class="field js-planning-question-answer"
                          data-question="${escapeHtml(q)}"
                          rows="2"
                          placeholder="Antwort eingeben (optional)…">${escapeHtml(questionAnswers[q] || '')}</textarea>
              </li>
            `).join('')}
          </ul>
        </div>` : ''}
    </div>`;
}

function renderDecisionBadge(decision) {
  if (decision === 'accept') return '<span class="badge badge-emerald">Angenommen</span>';
  if (decision === 'reject') return '<span class="badge badge-rose">Abgelehnt</span>';
  return '<span class="badge badge-slate">Vorschlag</span>';
}

function renderItemEditForm({ kind, ref, name, description, nameLabel, descLabel }) {
  return `
    <div class="planning-item-main">
      <label class="planning-edit-label" for="planning-edit-name-${escapeHtml(kind)}-${escapeHtml(ref)}">${escapeHtml(nameLabel)}</label>
      <input id="planning-edit-name-${escapeHtml(kind)}-${escapeHtml(ref)}"
             class="field js-planning-edit-name" data-ref="${escapeHtml(ref)}" data-kind="${escapeHtml(kind)}"
             value="${escapeHtml(name)}">
      <label class="planning-edit-label" for="planning-edit-desc-${escapeHtml(kind)}-${escapeHtml(ref)}">${escapeHtml(descLabel)}</label>
      <textarea id="planning-edit-desc-${escapeHtml(kind)}-${escapeHtml(ref)}"
                class="field js-planning-edit-desc" data-ref="${escapeHtml(ref)}" data-kind="${escapeHtml(kind)}"
                rows="2">${escapeHtml(description)}</textarea>
    </div>
    <div class="planning-item-actions">
      <button class="btn btn-primary btn-sm js-planning-edit-save" data-ref="${escapeHtml(ref)}" data-kind="${escapeHtml(kind)}"
              aria-label="Änderungen speichern" title="Übernehmen">
        <i data-lucide="check" class="w-3.5 h-3.5"></i>
      </button>
      <button class="btn btn-secondary btn-sm js-planning-edit-cancel" data-ref="${escapeHtml(ref)}" data-kind="${escapeHtml(kind)}"
              aria-label="Bearbeiten abbrechen" title="Abbrechen">
        <i data-lucide="x" class="w-3.5 h-3.5"></i>
      </button>
    </div>`;
}

function renderScenarioItem(item) {
  const decision = item.decision || null;
  const stateClass = decision === 'accept' ? ' is-accepted' : (decision === 'reject' ? ' is-rejected' : '');
  const ref = escapeHtml(item.ref);

  if (item.editing) {
    return `
      <li class="planning-item is-editing${stateClass}" data-kind="scenario" data-ref="${ref}">
        ${renderItemEditForm({
          kind: 'scenario', ref: item.ref,
          name: item.name, description: item.description,
          nameLabel: 'Szenario-Name', descLabel: 'Beschreibung'
        })}
      </li>`;
  }

  const criteria = Array.isArray(item.criteria) ? item.criteria : [];
  return `
    <li class="planning-item${stateClass}" data-kind="scenario" data-ref="${ref}">
      <div class="planning-item-main">
        <div class="planning-item-title">${escapeHtml(item.name || '(ohne Name)')}</div>
        ${item.description ? `<div class="planning-item-desc">${escapeHtml(item.description)}</div>` : ''}
        <div class="planning-item-badges">
          ${renderDecisionBadge(decision)}
          ${item.test_type ? `<span class="badge badge-indigo">${escapeHtml(item.test_type)}</span>` : ''}
          ${item.workload_type ? `<span class="badge badge-amber">${escapeHtml(item.workload_type)}</span>` : ''}
          ${criteria.map(c => `<span class="badge badge-slate">${escapeHtml(c)}</span>`).join('')}
        </div>
      </div>
      <div class="planning-item-actions">
        <button class="btn btn-icon btn-sm js-planning-accept${decision === 'accept' ? ' is-active' : ''}"
                data-kind="scenario" data-ref="${ref}" aria-label="Vorschlag annehmen" title="Annehmen">
          <i data-lucide="check" class="w-3.5 h-3.5"></i>
        </button>
        <button class="btn btn-icon btn-sm js-planning-reject${decision === 'reject' ? ' is-active' : ''}"
                data-kind="scenario" data-ref="${ref}" aria-label="Vorschlag ablehnen" title="Ablehnen">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
        <button class="btn btn-icon btn-sm js-planning-edit"
                data-kind="scenario" data-ref="${ref}" aria-label="Vorschlag bearbeiten" title="Bearbeiten">
          <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    </li>`;
}

function renderTaskItem(item) {
  const decision = item.decision || null;
  const stateClass = decision === 'accept' ? ' is-accepted' : (decision === 'reject' ? ' is-rejected' : '');
  const ref = escapeHtml(item.ref);

  if (item.editing) {
    return `
      <li class="planning-item is-editing${stateClass}" data-kind="task" data-ref="${ref}">
        ${renderItemEditForm({
          kind: 'task', ref: item.ref,
          name: item.title, description: item.description,
          nameLabel: 'Task-Titel', descLabel: 'Beschreibung'
        })}
      </li>`;
  }

  return `
    <li class="planning-item${stateClass}" data-kind="task" data-ref="${ref}">
      <div class="planning-item-main">
        <div class="planning-item-title">${escapeHtml(item.title || '(ohne Titel)')}</div>
        ${item.description ? `<div class="planning-item-desc">${escapeHtml(item.description)}</div>` : ''}
        <div class="planning-item-badges">
          ${renderDecisionBadge(decision)}
          ${item.type ? `<span class="badge badge-indigo">${escapeHtml(item.type)}</span>` : ''}
          ${item.priority ? `<span class="badge badge-amber">Priorität: ${escapeHtml(item.priority)}</span>` : ''}
          ${item.status ? `<span class="badge badge-slate">${escapeHtml(item.status)}</span>` : ''}
        </div>
      </div>
      <div class="planning-item-actions">
        <button class="btn btn-icon btn-sm js-planning-accept${decision === 'accept' ? ' is-active' : ''}"
                data-kind="task" data-ref="${ref}" aria-label="Vorschlag annehmen" title="Annehmen">
          <i data-lucide="check" class="w-3.5 h-3.5"></i>
        </button>
        <button class="btn btn-icon btn-sm js-planning-reject${decision === 'reject' ? ' is-active' : ''}"
                data-kind="task" data-ref="${ref}" aria-label="Vorschlag ablehnen" title="Ablehnen">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
        <button class="btn btn-icon btn-sm js-planning-edit"
                data-kind="task" data-ref="${ref}" aria-label="Vorschlag bearbeiten" title="Bearbeiten">
          <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    </li>`;
}

function renderNoteItem(note) {
  return `<li class="planning-note-item">${escapeHtml(note)}</li>`;
}

function renderGroup({ groupKey, title, icon, count, items, renderItem, collapsed = false, bulkKind = '' }) {
  if (!items.length) return '';
  const chevron = collapsed ? 'chevron-right' : 'chevron-down';
  const bulk = bulkKind ? `
          <button type="button" class="btn btn-secondary btn-sm js-planning-accept-all"
                  data-kind="${escapeHtml(bulkKind)}" title="Alle annehmen" aria-label="Alle annehmen">
            <i data-lucide="check-check" class="w-3.5 h-3.5"></i>
          </button>
          <button type="button" class="btn btn-secondary btn-sm js-planning-reject-all"
                  data-kind="${escapeHtml(bulkKind)}" title="Alle ablehnen" aria-label="Alle ablehnen">
            <i data-lucide="x-circle" class="w-3.5 h-3.5"></i>
          </button>` : '';
  return `
    <section class="planning-group${collapsed ? ' is-collapsed' : ''}">
      <header class="planning-group-header">
        <button type="button" class="planning-group-toggle js-planning-group-toggle"
                data-group="${escapeHtml(groupKey)}"
                aria-expanded="${collapsed ? 'false' : 'true'}"
                title="${collapsed ? 'Ausklappen' : 'Einklappen'}">
          <i data-lucide="${chevron}" class="w-3.5 h-3.5"></i>
          <i data-lucide="${escapeHtml(icon)}" class="w-3.5 h-3.5"></i>
          <span class="planning-group-title">${escapeHtml(title)}</span>
        </button>
        <div class="planning-group-meta">
          ${bulk}
          <span class="badge badge-indigo">${escapeHtml(count)}</span>
        </div>
      </header>
      ${collapsed ? '' : `<ul class="planning-item-list">${items.map(renderItem).join('')}</ul>`}
    </section>`;
}

function renderAppliedScenario(s) {
  return `
    <li class="planning-item is-applied" data-kind="applied-scenario" data-id="${escapeHtml(s.id)}">
      <div class="planning-item-main">
        <div class="planning-item-title">${escapeHtml(s.name || '(ohne Name)')}</div>
        ${s.description ? `<div class="planning-item-desc">${escapeHtml(s.description)}</div>` : ''}
        <div class="planning-item-badges">
          <span class="badge badge-emerald"><i data-lucide="check" class="w-3 h-3"></i> Übernommen</span>
          ${s.test_type ? `<span class="badge badge-indigo">${escapeHtml(s.test_type)}</span>` : ''}
          ${s.workload_type ? `<span class="badge badge-amber">${escapeHtml(s.workload_type)}</span>` : ''}
        </div>
      </div>
    </li>`;
}

function renderAppliedTask(t) {
  const isDraft = t.status === 'draft';
  const statusBadge = isDraft
    ? '<span class="badge badge-amber">draft</span>'
    : '<span class="badge badge-emerald"><i data-lucide="check" class="w-3 h-3"></i> Übernommen</span>';
  return `
    <li class="planning-item is-applied" data-kind="applied-task" data-id="${escapeHtml(t.id)}">
      <div class="planning-item-main">
        <div class="planning-item-title-row">
          <div class="planning-item-title" data-field="title">${escapeHtml(t.title || '(ohne Titel)')}</div>
          <div class="planning-item-actions">
            <button class="btn btn-icon btn-edit-applied" data-action="edit" data-id="${escapeHtml(t.id)}" title="Bearbeiten" aria-label="Bearbeiten">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            </button>
            <button class="btn btn-icon btn-revalidate-applied" data-action="revalidate" data-id="${escapeHtml(t.id)}" title="${isDraft ? 'Als übernommen markieren' : 'Zurück zu Draft'}" aria-label="Status wechseln">
              <i data-lucide="${isDraft ? 'check-check' : 'rotate-ccw'}" class="w-3.5 h-3.5"></i>
            </button>
            <button class="btn btn-icon btn-danger btn-discard-applied" data-action="discard" data-id="${escapeHtml(t.id)}" title="Verwerfen" aria-label="Verwerfen">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>
        <div class="planning-item-desc" data-field="description">${escapeHtml(t.description || '')}</div>
        <div class="planning-item-badges">
          ${statusBadge}
          ${t.type ? `<span class="badge badge-indigo">${escapeHtml(t.type)}</span>` : ''}
          ${t.priority ? `<span class="badge badge-amber">Priorität: ${escapeHtml(t.priority)}</span>` : ''}
        </div>
      </div>
    </li>`;
}

export function renderAppliedTaskEditorTemplate({ taskId, title, description }) {
  const safeId = escapeHtml(taskId);
  return {
    titleField: `<input class="field" type="text" value="${escapeHtml(title)}" data-edit-field="title" />`,
    descriptionField: `<textarea class="field" data-edit-field="description">${escapeHtml(description)}</textarea>`,
    actions: `
      <div class="planning-item-edit-actions">
        <button class="btn btn-primary btn-sm js-applied-save" data-id="${safeId}"
                aria-label="Änderungen speichern" title="Änderungen speichern">
          <i data-lucide="check" class="w-3 h-3"></i> Speichern
        </button>
        <button class="btn btn-secondary btn-sm js-applied-cancel" data-id="${safeId}"
                aria-label="Bearbeitung abbrechen" title="Bearbeitung abbrechen">
          <i data-lucide="x" class="w-3 h-3"></i> Abbrechen
        </button>
      </div>`
  };
}

function renderAppliedSection({ appliedScenarios = [], appliedTasks = [], isLoadingApplied = false }) {
  const total = appliedScenarios.length + appliedTasks.length;
  if (!total && !isLoadingApplied) return '';
  return `
    <section class="planning-group planning-group-applied">
      <header class="planning-group-header">
        <span class="planning-group-title">
          <i data-lucide="check-check" class="w-3.5 h-3.5"></i> Übernommen
        </span>
        <div class="planning-group-header-actions">
          <span class="badge badge-emerald">${escapeHtml(total)}</span>
          <button class="btn btn-danger btn-sm" id="btn-discard-all-applied" title="Alle verwerfen" aria-label="Alle verwerfen">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            <span>Alle verwerfen</span>
          </button>
        </div>
      </header>
      ${isLoadingApplied && !total ? '<div class="planning-empty-inline">Lade übernommene Artefakte…</div>' : ''}
      ${appliedScenarios.length ? `
        <div class="planning-applied-sub">Flows (${escapeHtml(appliedScenarios.length)})</div>
        <ul class="planning-item-list">${appliedScenarios.map(renderAppliedScenario).join('')}</ul>` : ''}
      ${appliedTasks.length ? `
        <div class="planning-applied-sub">Tasks (${escapeHtml(appliedTasks.length)})</div>
        <ul class="planning-item-list">${appliedTasks.map(renderAppliedTask).join('')}</ul>` : ''}
    </section>`;
}

function formatActivityValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (item && typeof item === 'object') {
        return item.name || item.title || item.filename || JSON.stringify(item);
      }
      return String(item);
    }).join(', ');
  }
  if (value && typeof value === 'object') return JSON.stringify(value);
  return String(value ?? '');
}

function renderActivityDetails(details = {}) {
  const labels = {
    mode: 'Modus',
    document_count: 'Dokumente',
    documents: 'Ausgewertete Dateien',
    detail_level: 'Detailtiefe',
    anchor_count: 'Anker',
    questions: 'Offene Fragen',
    question_count: 'Fragen',
    answered_questions: 'Beantwortete Fragen',
    answer_count: 'Antworten',
    flow_count: 'Flow-Vorschläge',
    flow_names: 'Vorgeschlagene Flows',
    flow_files: 'Angelegte Flow-Dateien',
    accepted_flow_names: 'Übernommene Flows',
    task_count: 'Tasks',
    task_titles: 'Task-Titel',
    notes: 'Hinweise',
    filename: 'Datei',
    kind: 'Dateityp',
    size: 'Größe',
    error: 'Fehler'
  };
  const entries = Object.entries(details || {}).filter(([key, value]) => (
    labels[key] && value !== null && value !== undefined && value !== ''
  ));
  if (!entries.length) return '';
  return `
    <dl class="planning-activity-details">
      ${entries.map(([key, value]) => `
        <div>
          <dt>${escapeHtml(labels[key])}</dt>
          <dd>${escapeHtml(formatActivityValue(value))}</dd>
        </div>`).join('')}
    </dl>`;
}

function renderActivityReport({
  activityEvents = [],
  isLoadingActivity = false,
  activityError = null,
  activityCollapsed = false
}) {
  const total = activityEvents.length;
  return `
    <section class="planning-group planning-activity-report">
      <header class="planning-group-header">
        <button type="button" class="planning-group-toggle js-planning-activity-toggle"
                aria-expanded="${activityCollapsed ? 'false' : 'true'}"
                title="${activityCollapsed ? 'Bericht ausklappen' : 'Bericht einklappen'}">
          <i data-lucide="${activityCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
          <i data-lucide="clipboard-clock" class="w-3.5 h-3.5"></i>
          <span class="planning-group-title">Monitoring-Bericht</span>
        </button>
        <div class="planning-group-meta">
          <span class="badge badge-slate">${escapeHtml(total)}</span>
          <button type="button" class="btn btn-icon btn-sm js-planning-activity-refresh"
                  ${isLoadingActivity ? 'disabled' : ''}
                  aria-label="Monitoring-Bericht aktualisieren" title="Bericht aktualisieren">
            <i data-lucide="${isLoadingActivity ? 'loader-2' : 'refresh-cw'}"
               class="w-3.5 h-3.5 ${isLoadingActivity ? 'animate-spin' : ''}"></i>
          </button>
        </div>
      </header>
      ${activityCollapsed ? '' : `
        ${activityError
          ? `<div class="planning-banner is-error" role="alert">${escapeHtml(activityError)}</div>`
          : ''}
        ${total
          ? `<ol class="planning-item-list">
              ${activityEvents.map((event) => {
                const timestamp = event.at
                  ? new Date(event.at).toLocaleString('de-DE')
                  : 'Zeitpunkt unbekannt';
                const actor = event.actor_name || 'System';
                return `
                  <li class="planning-item">
                    <div class="planning-item-main">
                      <div class="planning-item-title">${escapeHtml(event.summary)}</div>
                      <div class="planning-item-desc">${escapeHtml(timestamp)} · ${escapeHtml(actor)}</div>
                      ${renderActivityDetails(event.details)}
                    </div>
                  </li>`;
              }).join('')}
            </ol>`
          : `<div class="planning-empty-inline">
              ${isLoadingActivity ? 'Monitoring-Verlauf wird geladen…' : 'Noch keine Planungsaktivitäten erfasst.'}
            </div>`}`}
    </section>`;
}

function renderTabs(openTabs, activeTabId) {
  const tabs = Array.isArray(openTabs) ? openTabs : [];
  if (tabs.length === 0) return '';
  return `
    <div class="planning-tab-bar" role="tablist">
      ${tabs.map(tab => {
        const isActive = tab.id === activeTabId;
        const isPreview = tab.isPreview;
        return `
          <div class="tab editor-tab ${isActive ? 'is-active' : ''} ${isPreview ? 'planning-tab-preview' : ''}"
               role="tab" data-planning-tab="${escapeHtml(tab.id)}"
               title="${escapeHtml(tab.title || tab.name)}">
            <i data-lucide="${escapeHtml(tab.icon || 'file-text')}" class="w-3.5 h-3.5 mr-1.5"></i>
            <span class="font-mono text-xs truncate max-w-[160px]">${escapeHtml(tab.name)}</span>
            <button class="btn btn-icon btn-close-tab ml-1.5 p-0.5 opacity-60 hover:opacity-100 js-planning-tab-close"
                    data-planning-tab="${escapeHtml(tab.id)}"
                    aria-label="Tab schließen" title="Tab schließen">
              <i data-lucide="x" class="w-3 h-3"></i>
            </button>
          </div>`;
      }).join('')}
    </div>`;
}

function renderPreviewContent(tab) {
  if (!tab) return '';
  if (tab.loading) {
    return `<div class="planning-empty"><i data-lucide="loader-2" class="w-6 h-6 animate-spin"></i><p>Inhalt wird geladen…</p></div>`;
  }
  if (tab.error) {
    return `<div class="planning-banner is-error" role="alert"><i data-lucide="alert-triangle" class="w-4 h-4 shrink-0"></i><span>${escapeHtml(tab.error)}</span></div>`;
  }
  if (tab.content == null) return '';
  const isPreview = !!tab.isPreview;
  const isMarkdown = tab.language === 'markdown';
  return `
    <div class="planning-doc-preview ${isPreview ? 'is-preview' : ''}">
      <div class="planning-doc-preview-header">
        <span class="badge badge-slate">${escapeHtml(formatKindLabel(tab.kind))}</span>
        <span class="planning-doc-preview-name">${escapeHtml(tab.name)}</span>
        ${isPreview ? '<span class="badge badge-amber">Vorschau</span>' : ''}
      </div>
      ${isMarkdown
        ? `<div class="planning-doc-md-body" data-planning-preview="${escapeHtml(tab.id)}"></div>`
        : `<div class="planning-doc-preview-body" data-planning-preview="${escapeHtml(tab.id)}"></div>`}
    </div>`;
}

function renderReviewBody({
  reviewScenarios, reviewTasks, notes, isGenerating,
  collapsedGroups = {}, appliedScenarios = [], appliedTasks = [], isLoadingApplied = false,
  activityEvents = [], isLoadingActivity = false, activityError = null, activityCollapsed = false
}) {
  const activityReport = renderActivityReport({
    activityEvents, isLoadingActivity, activityError, activityCollapsed
  });
  if (isGenerating) {
    return `
      <div class="planning-empty">
        <i data-lucide="loader-2" class="w-8 h-8 animate-spin"></i>
        <p>Szenarien & Tasks werden generiert…</p>
      </div>
      ${activityReport}`;
  }

  const hasDrafts = reviewScenarios.length > 0 || reviewTasks.length > 0 || notes.length > 0;
  const hasApplied = appliedScenarios.length > 0 || appliedTasks.length > 0;
  if (!hasDrafts && !hasApplied) {
    return `
      <div class="planning-empty">
        <i data-lucide="sparkles" class="w-8 h-8"></i>
        <p>Noch keine Vorschläge generiert</p>
        <span>Dokumente hinzufügen, „Analysieren“ ausführen und anschließend Szenarien & Tasks generieren.</span>
      </div>
      ${activityReport}`;
  }

  return `
    ${renderGroup({
      groupKey: 'scenarios', title: 'Flows', icon: 'git-branch', count: reviewScenarios.length,
      items: reviewScenarios, renderItem: renderScenarioItem, bulkKind: 'scenario',
      collapsed: !!collapsedGroups.scenarios
    })}
    ${renderGroup({
      groupKey: 'tasks', title: 'Tasks', icon: 'list-checks', count: reviewTasks.length,
      items: reviewTasks, renderItem: renderTaskItem, bulkKind: 'task',
      collapsed: !!collapsedGroups.tasks
    })}
    ${renderGroup({
      groupKey: 'notes', title: 'Hinweise', icon: 'sticky-note', count: notes.length,
      items: notes, renderItem: renderNoteItem,
      collapsed: !!collapsedGroups.notes
    })}
    ${renderAppliedSection({ appliedScenarios, appliedTasks, isLoadingApplied })}
    ${activityReport}
  `;
}

/**
 * Haupt-Layout des Test-Planungs-Assistenten.
 * 4-Bereiche-Prinzip: links Anforderungsdokumente, Mitte Review der Vorschläge,
 * Toolbar oben, klare Leer-/Fehlerzustände.
 */
export function renderPlanningViewTemplate(state = {}) {
  const {
    projectId = null,
    documents = [],
    isLoadingDocs = false,
    docsError = null,
    docFilename = '',
    docText = '',
    isAddingDoc = false,
    isAssessing = false,
    assessResult = null,
    assessError = null,
    questionAnswers = {},
    isSavingAssessment = false,
    assessmentSavedAt = null,
    isGenerating = false,
    generateError = null,
    reviewScenarios = [],
    reviewTasks = [],
    notes = [],
    isApplying = false,
    applyError = null,
    applyResult = null,
    appliedScenarios = [],
    appliedTasks = [],
    isLoadingApplied = false,
    activityEvents = [],
    isLoadingActivity = false,
    activityError = null,
    activityCollapsed = false,
    docsCollapsed = false,
    collapsedGroups = {},
    openTabs = [],
    activeTabId = 'review'
  } = state;

  const acceptedCount =
    reviewScenarios.filter(s => s.decision === 'accept').length +
    reviewTasks.filter(t => t.decision === 'accept').length;

  const activeTab = openTabs.find(t => t.id === activeTabId) || null;
  const isPreviewActive = activeTab && activeTab.type === 'preview';

  return `
    <div id="planning-workspace" class="planning-workspace">
      <div class="planning-toolbar">
        <div class="planning-toolbar-title">
          <i data-lucide="clipboard-list" class="w-4 h-4"></i>
          <span>Planung &amp; Anforderungen</span>
          <i data-lucide="help-circle" class="w-3.5 h-3.5 planning-help-icon"
             title="Testplan-Assistent: Anforderungsdokumente auswerten und daraus Szenarien & Tasks als Vorschläge erzeugen."
             aria-label="Hilfe"></i>
        </div>
        <div class="planning-toolbar-actions">
          <button id="btn-planning-assess" class="btn btn-secondary"
                  ${isAssessing || !projectId ? 'disabled' : ''}
                  aria-label="Anforderungen analysieren" title="Anforderungen analysieren">
            <i data-lucide="scan-search" class="w-3.5 h-3.5"></i>
            <span>Analysieren</span>
          </button>
          <button id="btn-planning-generate" class="btn btn-primary"
                  ${isGenerating || !projectId ? 'disabled' : ''}
                  aria-label="Szenarien und Tasks generieren" title="Szenarien & Tasks generieren">
            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
            <span>Szenarien &amp; Tasks generieren</span>
          </button>
        </div>
      </div>

      <div class="planning-body">
        <aside id="planning-docs-panel" class="planning-docs-panel${docsCollapsed ? ' is-collapsed' : ''}" data-planning-dropzone>
          <div class="planning-pane-header">
            <span class="planning-pane-title">
              <i data-lucide="files" class="w-3.5 h-3.5"></i> Anforderungsdokumente
            </span>
            <div class="planning-pane-header-actions">
              <span class="badge badge-slate">${escapeHtml(documents.length)}</span>
              <button type="button" class="btn btn-icon btn-sm js-planning-docs-toggle"
                      aria-label="${docsCollapsed ? 'Dokumentenliste ausklappen' : 'Dokumentenliste einklappen'}"
                      title="${docsCollapsed ? 'Ausklappen' : 'Einklappen'}">
                <i data-lucide="${docsCollapsed ? 'chevrons-right' : 'chevrons-left'}" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>
          <div class="planning-docs-list">
            ${renderDocumentsList({ documents, isLoadingDocs, docsError, projectId })}
          </div>
          <div class="planning-drop-overlay" aria-hidden="true">
            <i data-lucide="upload-cloud" class="w-8 h-8"></i>
            <span>Dateien hier ablegen</span>
            <small>PDF, DOCX, OpenAPI, HAR, TXT, MD</small>
          </div>
          <div class="planning-docs-add">
            <label class="planning-edit-label" for="planning-doc-filename">Dateiname</label>
            <input id="planning-doc-filename" class="field" type="text"
                   placeholder="anforderung.txt" value="${escapeHtml(docFilename)}">
            <label class="planning-edit-label" for="planning-doc-text">Text einfügen</label>
            <textarea id="planning-doc-text" class="field" rows="4"
                      placeholder="Anforderungstext hier einfügen…">${escapeHtml(docText)}</textarea>
            <div class="planning-docs-add-actions">
              <input type="file" id="planning-doc-file" class="hidden"
                     accept=".pdf,.docx,.json,.yaml,.yml,.har,.txt,.md">
              <button id="btn-planning-upload" class="btn btn-secondary"
                      ${isAddingDoc ? 'disabled' : ''}
                      aria-label="Datei hochladen" title="Datei hochladen (PDF, DOCX, OpenAPI, HAR)">
                <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                <span>Datei</span>
              </button>
              <button id="btn-planning-add-text" class="btn btn-primary"
                      ${isAddingDoc || !projectId ? 'disabled' : ''}
                      aria-label="Dokument hinzufügen" title="Dokument hinzufügen">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>Hinzufügen</span>
              </button>
            </div>
          </div>
        </aside>

        <div id="planning-splitter" class="planning-splitter"
             role="separator" aria-orientation="vertical" aria-label="Bereichsgröße anpassen"></div>

        <section class="planning-review-panel">
          ${renderTabs(openTabs, activeTabId)}
          ${isPreviewActive ? renderPreviewContent(activeTab) : `
            ${renderAssessBar(assessResult, questionAnswers, { isSavingAssessment, assessmentSavedAt })}
            ${renderBanner(assessError)}
            ${renderBanner(generateError)}
            ${renderBanner(applyError)}
            ${applyResult
              ? renderBanner(
                  `Übernommen: ${applyResult.created_files == null ? 0 : applyResult.created_files} Flows, ${applyResult.created_tasks == null ? 0 : applyResult.created_tasks} Tasks — übernommene Vorschläge sind mit „Übernommen“ markiert.`,
                  'success'
                )
              : ''}
            <div class="planning-review-scroll">
              ${renderReviewBody({
                reviewScenarios, reviewTasks, notes, isGenerating, collapsedGroups,
                appliedScenarios, appliedTasks, isLoadingApplied,
                activityEvents, isLoadingActivity, activityError, activityCollapsed
              })}
            </div>
            <div class="planning-review-footer">
              <span class="planning-footer-info">
                ${applyResult
                  ? `Übernommen: ${escapeHtml(applyResult.created_files == null ? 0 : applyResult.created_files)} Flows, ${escapeHtml(applyResult.created_tasks == null ? 0 : applyResult.created_tasks)} Tasks`
                  : `${escapeHtml(acceptedCount)} Vorschläge zum Übernehmen markiert`}
              </span>
              <button id="btn-planning-apply" class="btn btn-primary"
                      ${isApplying || acceptedCount === 0 ? 'disabled' : ''}
                      aria-label="Ausgewählte Vorschläge übernehmen" title="Ausgewählte Vorschläge übernehmen">
                <i data-lucide="check-check" class="w-3.5 h-3.5"></i>
                <span>Übernehmen</span>
              </button>
            </div>`}
        </section>
      </div>
    </div>
  `;
}
