/**
 * stand_sidebar.template.js
 * Reines HTML-Template für die fachliche Stände- & Team-Übersicht
 * (Teststände, Referenzstände, Team-Stand, Arbeitskopie).
 *
 * Strikte Clean-Code-Trennung: Reine Renderfunktionen ohne DOM-Zugriffe,
 * keine Event-Listener und keine Business-Logik. Dynamische Werte werden
 * via escapeHtml abgesichert (AGENTS.md Regel 1).
 *
 * UI-Vokabular: Ausschließlich Lasttest-Begriffe, keine Git-Begriffe.
 */

import { escapeHtml } from '../../utils/html.js';

function renderStandKindBadge(kind) {
  if (kind === 'reference') {
    return `<span class="badge badge-slate" title="Fixierter Referenzstand (unveränderlich)">Referenzstand</span>`;
  }
  return `<span class="badge badge-indigo" title="Aktiver Arbeitsstand">Arbeitsstand</span>`;
}

function renderStandRow(stand, activeStandId) {
  const isActive = String(stand.id) === String(activeStandId);
  const name = escapeHtml(stand.display_name || stand.id);
  const version = stand.sut_version ? escapeHtml(stand.sut_version) : '—';
  const frozen = stand.kind === 'reference' ? '<span class="stand-row-meta">fixiert</span>' : '';

  return `
    <div class="stand-row ${isActive ? 'is-active' : ''}" data-stand-id="${escapeHtml(stand.id)}">
      <div class="stand-row-main">
        <i data-lucide="${isActive ? 'circle-dot' : 'circle'}" class="w-3.5 h-3.5 ${isActive ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
        <span class="stand-row-name" title="${name}">${name}</span>
        <span class="stand-row-meta">${version}</span>
        ${renderStandKindBadge(stand.kind)}
        ${frozen}
      </div>
      <div class="stand-row-actions">
        ${isActive ? '' : `
          <button class="btn btn-icon" data-stand-action="activate" data-stand-id="${escapeHtml(stand.id)}" title="Diesen Stand aktivieren">
            <i data-lucide="arrow-right-left" class="w-3.5 h-3.5"></i>
          </button>
        `}
        <button class="btn btn-icon" data-stand-action="compare" data-stand-id="${escapeHtml(stand.id)}" title="Mit anderem Stand vergleichen">
          <i data-lucide="git-compare" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    </div>
  `;
}

export function renderStandSidebarTemplate({
  overview = null,
  isLoading = false,
  error = null,
  expertMode = false
} = {}) {
  const teamStand = overview?.team_stand || {};
  const portable = overview?.portable || {};
  const stands = overview?.test_stands || [];
  const activeStandId = overview?.active_test_stand_id;
  const activeStand = stands.find((s) => String(s.id) === String(activeStandId));
  const hasChanges = Boolean(overview?.has_unsaved_changes);

  const teamModeLabel = teamStand.mode === 'server' ? 'Zentraler Server' : 'Lokale Arbeitskopie';
  const teamSource = teamStand.source_label || teamStand.source_location || 'Standard';

  return `
    <div id="stand-sidebar-wrap" class="stand-sidebar-wrap">
      <div class="stand-sidebar-main">

        <div class="stand-sidebar-header">
          <div class="stand-sidebar-header-titles">
            <i data-lucide="layers" class="w-3.5 h-3.5 tone-primary-fg"></i>
            <span class="stand-sidebar-title">Stände & Team</span>
          </div>
          <div class="stand-sidebar-header-actions">
            <button id="btn-stand-refresh" class="btn btn-icon" title="Übersicht aktualisieren">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5 ${isLoading ? 'animate-spin tone-primary-fg' : ''}"></i>
            </button>
            <button id="btn-stand-expert" class="btn btn-icon ${expertMode ? 'is-active' : ''}" title="Expertenmodus (technische Details / Versionshistorie)">
              <i data-lucide="sliders-horizontal" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </div>

        <div class="stand-sidebar-body">

          ${error ? `
            <div class="stand-error">
              <i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i>
              <span>${escapeHtml(error)}</span>
            </div>
          ` : ''}

          <section class="stand-card">
            <div class="stand-card-header">
              <span class="stand-card-title"><i data-lucide="target" class="w-3.5 h-3.5 tone-primary-fg"></i> Aktiver SUT-Stand</span>
              <span class="badge ${hasChanges ? 'badge-amber' : 'badge-emerald'}">${hasChanges ? 'ungenau gesichert' : 'abgeglichen'}</span>
            </div>
            <div class="stand-card-body">
              <div class="stand-status-line">
                <span class="stand-status-label">Arbeitskopie</span>
                <span title="${escapeHtml(overview?.workspace_path || '')}">${escapeHtml(overview?.workspace_name || '—')}</span>
              </div>
              <div class="stand-status-line">
                <span class="stand-status-label">Aktiver Stand</span>
                <span class="badge badge-indigo">${escapeHtml(activeStand?.display_name || 'Nicht gesetzt')}</span>
              </div>
              <div class="stand-status-line">
                <span class="stand-status-label">SUT-Version</span>
                <span class="stand-row-meta">${escapeHtml(activeStand?.sut_version || '—')}</span>
              </div>
              <div class="stand-status-line">
                <span class="stand-status-label">Engine</span>
                <span class="badge badge-slate">${escapeHtml(overview?.default_engine || 'k6')}</span>
              </div>
            </div>
          </section>

          <section class="stand-card">
            <div class="stand-card-header">
              <span class="stand-card-title"><i data-lucide="users" class="w-3.5 h-3.5 tone-info-fg"></i> Team-Stand</span>
              <span class="badge badge-slate">${escapeHtml(teamModeLabel)}</span>
            </div>
            <div class="stand-card-body">
              <div class="stand-status-line">
                <span class="stand-status-label">Quelle</span>
                <span>${escapeHtml(teamSource)}</span>
              </div>
              ${teamStand.cloned_from_workspace_id ? `
                <div class="stand-status-line">
                  <span class="stand-status-label">Herkunft</span>
                  <span class="stand-row-meta">${escapeHtml(teamStand.cloned_from_workspace_id)}</span>
                </div>
              ` : ''}
            </div>
          </section>

          <section class="stand-card">
            <div class="stand-card-header">
              <span class="stand-card-title"><i data-lucide="laptop" class="w-3.5 h-3.5 tone-info-fg"></i> Mehrrechner (Portable)</span>
              <span class="badge ${portable.portable ? 'badge-emerald' : 'badge-slate'}">${portable.portable ? 'aktiv' : 'inaktiv'}</span>
            </div>
            <div class="stand-card-body">
              <div class="stand-status-line">
                <span class="stand-status-label">Branch</span>
                <span class="stand-row-meta" title="${escapeHtml(portable.branch || '')}">${escapeHtml(portable.branch || '—')}</span>
              </div>
              <div class="stand-status-line">
                <span class="stand-status-label">Remote</span>
                <span>${escapeHtml(portable.remote_url || 'nicht konfiguriert')}</span>
              </div>
              ${!portable.portable ? `
                <input id="portable-remote-input" class="field" type="text"
                  placeholder="Remote-URL (z. B. ssh://git@host/team/repo.git)"
                  value="${escapeHtml(teamStand.source_location || '')}" />
              ` : ''}
            </div>
          </section>

          <section class="stand-card">
            <div class="stand-card-header">
              <span class="stand-card-title"><i data-lucide="git-branch" class="w-3.5 h-3.5 tone-primary-fg"></i> Teststände</span>
              <span class="badge badge-slate">${stands.length}</span>
            </div>
            <div class="stand-card-body">
              ${stands.length === 0
                ? '<div class="stand-empty">Noch keine Teststände angelegt.</div>'
                : stands.map((s) => renderStandRow(s, activeStandId)).join('')}
            </div>
          </section>

          <section class="stand-card">
            <div class="stand-card-header">
              <span class="stand-card-title"><i data-lucide="zap" class="w-3.5 h-3.5 tone-warning-fg"></i> Aktionen</span>
            </div>
            <div class="stand-actions">
              <button id="btn-stand-new" class="btn btn-primary btn-sm">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>Neuen SUT-Stand anlegen</span>
              </button>
              <button id="btn-stand-freeze" class="btn btn-warning btn-sm">
                <i data-lucide="flag" class="w-3.5 h-3.5"></i>
                <span>Regression fixieren</span>
              </button>
              <button id="btn-stand-compare" class="btn btn-secondary btn-sm">
                <i data-lucide="git-compare" class="w-3.5 h-3.5"></i>
                <span>Änderungen vergleichen</span>
              </button>
              <button id="btn-stand-publish" class="btn btn-primary btn-sm">
                <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                <span>Änderungen veröffentlichen</span>
              </button>
              <button id="btn-stand-sync" class="btn btn-secondary btn-sm">
                <i data-lucide="download" class="w-3.5 h-3.5"></i>
                <span>Team-Stand aktualisieren</span>
              </button>
              <button id="btn-stand-clone" class="btn btn-secondary btn-sm">
                <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                <span>Arbeitskopie anlegen</span>
              </button>
              <button id="btn-portable-toggle" class="btn btn-secondary btn-sm">
                <i data-lucide="${portable.portable ? 'toggle-right' : 'toggle-left'}" class="w-3.5 h-3.5"></i>
                <span>Portabilität ${portable.portable ? 'deaktivieren' : 'aktivieren'}</span>
              </button>
              <button id="btn-portable-sync" class="btn btn-secondary btn-sm" ${portable.portable ? '' : 'disabled'}>
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span>Mehrrechner-Sync</span>
              </button>
            </div>
          </section>

        </div>
      </div>
      <div id="stand-sidebar-splitter" class="stand-sidebar-splitter"></div>
    </div>
  `;
}
