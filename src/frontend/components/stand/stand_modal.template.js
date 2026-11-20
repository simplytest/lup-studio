/**
 * stand_modal.template.js
 * Reine HTML-Templates für die fachlichen Dialoge der Stände- & Team-Übersicht
 * (Neuer Stand, Stand wechseln, Regression fixieren, Vergleich, Arbeitskopie).
 *
 * Strikte Clean-Code-Trennung: Reine Renderfunktionen ohne DOM-Zugriffe und
 * ohne Business-Logik. Dynamische Werte werden via escapeHtml abgesichert.
 */

import { escapeHtml } from '../../utils/html.js';

function renderModalShell({ id, icon, title, iconClass = 'tone-primary-fg', body, footer }) {
  return `
    <div class="stand-modal-overlay" id="${id}" data-stand-modal="true">
      <div class="stand-modal">
        <div class="stand-modal-header">
          <span class="stand-modal-title">
            <i data-lucide="${icon}" class="w-4 h-4 ${iconClass}"></i>
            <span>${escapeHtml(title)}</span>
          </span>
          <button class="btn btn-icon" data-stand-close="true" title="Dialog schließen">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
          </button>
        </div>
        <div class="stand-modal-body">
          ${body}
        </div>
        <div class="stand-modal-footer">
          ${footer}
        </div>
      </div>
    </div>
  `;
}

export function renderNewStandModalTemplate({ error = null } = {}) {
  const body = `
    ${error ? `<div class="stand-error"><i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i><span>${escapeHtml(error)}</span></div>` : ''}
    <div>
      <label class="stand-field-label" for="stand-new-name">Bezeichnung des SUT-Stands</label>
      <input id="stand-new-name" type="text" class="field" placeholder="z. B. Release 2026.1" autocomplete="off" />
      <p class="stand-hint">Der Stand wird vom aktuell aktiven Stand abgeleitet.</p>
    </div>
    <div>
      <label class="stand-field-label" for="stand-new-version">SUT-Version (optional)</label>
      <input id="stand-new-version" type="text" class="field" placeholder="z. B. 2026.1.0" autocomplete="off" />
      <p class="stand-hint">Dient der Zuordnung des zu testenden Systems.</p>
    </div>
  `;
  const footer = `
    <button class="btn btn-secondary btn-sm" data-stand-close="true">Abbrechen</button>
    <button class="btn btn-primary btn-sm" id="btn-stand-create-confirm">Stand anlegen</button>
  `;
  return renderModalShell({ id: 'stand-new-modal', icon: 'plus', title: 'Neuen SUT-Stand anlegen', body, footer });
}

export function renderActivateStandModalTemplate({ stand = null, hasChanges = false, error = null } = {}) {
  const name = escapeHtml(stand?.display_name || stand?.id || '');
  const body = `
    ${error ? `<div class="stand-error"><i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i><span>${escapeHtml(error)}</span></div>` : ''}
    <p>Stand <strong>${name}</strong> wird als aktiver Stand gesetzt.</p>
    ${hasChanges ? `
      <label class="stand-option is-selected" for="stand-activate-save">
        <input id="stand-activate-save" type="checkbox" checked />
        <span class="stand-option-text">
          <span class="stand-option-title">Ungesicherte Änderungen vorher sichern</span>
          <span class="stand-option-desc">Offene Änderungen werden als Zwischenstand im aktuellen Teststand gesichert.</span>
        </span>
      </label>
    ` : ''}
  `;
  const footer = `
    <button class="btn btn-secondary btn-sm" data-stand-close="true">Abbrechen</button>
    <button class="btn btn-primary btn-sm" id="btn-stand-activate-confirm">Stand wechseln</button>
  `;
  return renderModalShell({ id: 'stand-activate-modal', icon: 'arrow-right-left', title: 'Stand wechseln', body, footer });
}

export function renderFreezeModalTemplate({ stand = null, error = null } = {}) {
  const name = escapeHtml(stand?.display_name || stand?.id || '');
  const body = `
    ${error ? `<div class="stand-error"><i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i><span>${escapeHtml(error)}</span></div>` : ''}
    <p>Der Stand <strong>${name}</strong> wird als fixierter Referenzstand für Regressionen festgeschrieben.</p>
    <p class="stand-hint">Ein Referenzstand bleibt unverändert und dient als Vergleichsbasis für spätere Teststände.</p>
  `;
  const footer = `
    <button class="btn btn-secondary btn-sm" data-stand-close="true">Abbrechen</button>
    <button class="btn btn-warning btn-sm" id="btn-stand-freeze-confirm">Regression fixieren</button>
  `;
  return renderModalShell({ id: 'stand-freeze-modal', icon: 'flag', iconClass: 'tone-warning-fg', title: 'Regression fixieren', body, footer });
}

function renderStandOptions(stands, selectedId) {
  if (!stands.length) {
    return '<div class="stand-empty">Keine Teststände vorhanden.</div>';
  }
  return stands.map((s) => `
    <label class="stand-stand-picker-row" for="stand-opt-${escapeHtml(s.id)}">
      <input type="radio" name="stand-pick" id="stand-opt-${escapeHtml(s.id)}" value="${escapeHtml(s.id)}" ${String(s.id) === String(selectedId) ? 'checked' : ''} />
      <span>${escapeHtml(s.display_name || s.id)}</span>
      <span class="stand-row-meta">${escapeHtml(s.sut_version || '')}</span>
    </label>
  `).join('');
}

export function renderCompareModalTemplate({ stands = [], baseId = null, targetId = null, error = null } = {}) {
  const body = `
    ${error ? `<div class="stand-error"><i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i><span>${escapeHtml(error)}</span></div>` : ''}
    <div>
      <label class="stand-field-label">Vergleichsbasis (Ausgangsstand)</label>
      <div class="stand-stand-picker" id="stand-compare-base">${renderStandOptions(stands, baseId)}</div>
    </div>
    <div>
      <label class="stand-field-label">Ziel-Stand</label>
      <div class="stand-stand-picker" id="stand-compare-target">${renderStandOptions(stands, targetId)}</div>
    </div>
  `;
  const footer = `
    <button class="btn btn-secondary btn-sm" data-stand-close="true">Abbrechen</button>
    <button class="btn btn-primary btn-sm" id="btn-stand-compare-confirm">Vergleichen</button>
  `;
  return renderModalShell({ id: 'stand-compare-modal', icon: 'git-compare', title: 'Änderungen vergleichen', body, footer });
}

function renderDiffLines(diff) {
  if (!diff) {
    return '<div class="stand-diff-line is-meta">Keine Unterschiede zwischen den gewählten Ständen.</div>';
  }
  return diff.split('\n').map((line) => {
    let cls = 'stand-diff-line';
    if (line.startsWith('+') && !line.startsWith('+++')) cls += ' is-add';
    else if (line.startsWith('-') && !line.startsWith('---')) cls += ' is-del';
    else if (line.startsWith('@@') || line.startsWith('diff ') || line.startsWith('index ')) cls += ' is-meta';
    return `<div class="${cls}">${escapeHtml(line) || '&nbsp;'}</div>`;
  }).join('');
}

export function renderCompareResultModalTemplate({ result = null } = {}) {
  const body = `
    <div class="stand-status-line">
      <span class="stand-status-label">Zusammenfassung</span>
      <span class="stand-row-meta">${escapeHtml((result?.stat || '').trim() || 'keine Änderungen')}</span>
    </div>
    <div class="stand-diff">${renderDiffLines(result?.diff || '')}</div>
  `;
  const footer = `
    <button class="btn btn-secondary btn-sm" data-stand-close="true">Schließen</button>
  `;
  return renderModalShell({ id: 'stand-compare-result-modal', icon: 'git-compare', title: 'Vergleichsergebnis', body, footer });
}

export function renderCloneModalTemplate({ stands = [], activeStandId = null, mode = 'current', error = null } = {}) {
  const body = `
    ${error ? `<div class="stand-error"><i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i><span>${escapeHtml(error)}</span></div>` : ''}
    <div>
      <label class="stand-field-label" for="stand-clone-path">Zielordner der neuen Arbeitskopie</label>
      <input id="stand-clone-path" type="text" class="field" placeholder="/Users/name/lup-runner_workspaces/meine-kopie" autocomplete="off" />
      <p class="stand-hint">Der Ordner wird neu angelegt und muss leer sein.</p>
    </div>
    <div>
      <label class="stand-field-label">Umfang der Arbeitskopie</label>
      <label class="stand-option ${mode === 'current' ? 'is-selected' : ''}" for="stand-clone-mode-current">
        <input type="radio" name="stand-clone-mode" id="stand-clone-mode-current" value="current" ${mode === 'current' ? 'checked' : ''} />
        <span class="stand-option-text">
          <span class="stand-option-title">Nur aktiver Teststand</span>
          <span class="stand-option-desc">Kompakte Arbeitskopie mit dem aktuell aktiven Stand.</span>
        </span>
      </label>
      <label class="stand-option ${mode === 'selected' ? 'is-selected' : ''}" for="stand-clone-mode-selected">
        <input type="radio" name="stand-clone-mode" id="stand-clone-mode-selected" value="selected" ${mode === 'selected' ? 'checked' : ''} />
        <span class="stand-option-text">
          <span class="stand-option-title">Aktiver Stand plus ausgewählte Stände</span>
          <span class="stand-option-desc">Wähle zusätzliche Teststände für die Kopie aus.</span>
        </span>
      </label>
      <label class="stand-option ${mode === 'all' ? 'is-selected' : ''}" for="stand-clone-mode-all">
        <input type="radio" name="stand-clone-mode" id="stand-clone-mode-all" value="all" ${mode === 'all' ? 'checked' : ''} />
        <span class="stand-option-text">
          <span class="stand-option-title">Alle Teststände inkl. Historie</span>
          <span class="stand-option-desc">Vollständige Kopie aller Stände für die Teamarbeit.</span>
        </span>
      </label>
    </div>
    <div id="stand-clone-stand-picker-wrap">
      <label class="stand-field-label">Ausgewählte Stände</label>
      <div class="stand-stand-picker" id="stand-clone-stand-picker">
        ${stands.map((s) => `
          <label class="stand-stand-picker-row" for="stand-clone-stand-${escapeHtml(s.id)}">
            <input type="checkbox" data-stand-clone-stand="true" id="stand-clone-stand-${escapeHtml(s.id)}" value="${escapeHtml(s.id)}" ${String(s.id) === String(activeStandId) ? 'checked disabled' : ''} />
            <span>${escapeHtml(s.display_name || s.id)}</span>
          </label>
        `).join('') || '<div class="stand-empty">Keine weiteren Stände vorhanden.</div>'}
      </div>
    </div>
  `;
  const footer = `
    <button class="btn btn-secondary btn-sm" data-stand-close="true">Abbrechen</button>
    <button class="btn btn-primary btn-sm" id="btn-stand-clone-confirm">Arbeitskopie anlegen</button>
  `;
  return renderModalShell({ id: 'stand-clone-modal', icon: 'copy', title: 'Arbeitskopie anlegen', body, footer });
}
