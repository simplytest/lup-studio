/**
 * har_correlations_tab.template.js
 * Reines HTML-Template für den Korrelations- & Token-Regelsystem Tab im HAR Studio.
 * Strikte Clean-Code-Trennung gemäß AGENTS.md Rule 1: Reines Markup mit escapeHtml,
 * keinerlei DOM-Zugriffe, Event-Listener oder Business-Logik.
 */

import { escapeHtml } from '../../utils/html.js';

export function getExtractorBadge(type, escapeFn) {
  const esc = escapeFn || escapeHtml;
  switch (type) {
    case 'json_body':
    case 'json':
      return '<span class="badge badge-indigo">JSON Body</span>';
    case 'cookie':
      return '<span class="badge badge-amber">Cookie</span>';
    case 'header':
      return '<span class="badge badge-indigo">Response Header</span>';
    case 'regex':
    case 'regular_expression':
      return '<span class="badge badge-emerald">Regex</span>';
    case 'html_input':
      return '<span class="badge badge-rose">HTML CSRF</span>';
    case 'boundary':
      return '<span class="badge badge-amber">Boundary (LB/RB)</span>';
    default:
      return `<span class="badge badge-slate">${esc(type || 'Auto')}</span>`;
  }
}

export function getVendorBadgeHtml(vendor) {
  if (!vendor) return '';
  const vendorLabels = {
    microsoft: { label: 'Microsoft / .NET', cls: 'badge-indigo' },
    oracle: { label: 'Oracle (ADF/Siebel/PS)', cls: 'badge-rose' },
    sap: { label: 'SAP (Fiori/NetWeaver)', cls: 'badge-amber' },
    java_ibm: { label: 'Java / IBM', cls: 'badge-emerald' },
    oauth_saml: { label: 'OAuth / SAML', cls: 'badge-indigo' },
    web_frameworks: { label: 'Web Framework', cls: 'badge-slate' },
    custom: { label: 'Eigene Regel', cls: 'badge-amber' }
  };
  const info = vendorLabels[vendor] || { label: vendor, cls: 'badge-slate' };
  return `<span class="badge ${info.cls}">${escapeHtml(info.label)}</span>`;
}

export function renderCorrelationsTabTemplate({
  allCorrs = [],
  correlations = [],
  activeCount = 0,
  searchQuery = '',
  approvedIds = new Set()
} = {}) {
  return `
    <div class="space-y-4 max-w-5xl mx-auto">
      <!-- HEADER REGEL-TOOLBAR -->
      <div class="panel p-4 flex items-center justify-between flex-wrap gap-3">
        <div>
          <div class="text-xs font-bold text-[var(--text-main)] mb-0.5 flex items-center space-x-2">
            <span>Korrelations- &amp; Token-Regelsystem (LoadRunner Enterprise &amp; Eigene Regeln)</span>
            <span class="badge badge-indigo font-bold">
              ${escapeHtml(activeCount)} von ${escapeHtml(allCorrs.length)} Regeln aktiv
            </span>
          </div>
          <div class="text-[11px] text-[var(--text-muted)]">
            Dynamische Tokens (Microsoft ViewState/Entra, Oracle ADF/Siebel, SAP CSRF, JWT, Session IDs), die der Server in Response A liefert, werden automatisch extrahiert und in nachfolgenden Requests eingesetzt.
          </div>
        </div>

        <div class="flex items-center space-x-2 shrink-0 flex-wrap gap-y-1">
          <button id="btn-open-corr-rules-catalog" class="btn btn-secondary btn-sm flex items-center space-x-1.5" title="Regel-Katalog (Microsoft, Oracle, SAP &amp; Eigene Regeln) in Einstellungen öffnen">
            <i data-lucide="library" class="w-3.5 h-3.5 tone-primary-fg"></i>
            <span>Regel-Katalog &amp; Eigene Regeln</span>
          </button>
          <button id="btn-activate-all-rules" class="btn btn-secondary btn-sm">
            Alle aktivieren
          </button>
          <button id="btn-deactivate-all-rules" class="btn btn-secondary btn-sm">
            Alle deaktivieren
          </button>
          <button id="btn-add-correlation-rule" class="btn btn-primary btn-sm">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Eigene Regel hinzufügen</span>
          </button>
        </div>
      </div>

      <!-- REGEL LISTE -->
      <div class="space-y-3">
        ${allCorrs.length === 0 ? `
          <div class="panel p-12 text-center text-[var(--text-muted)] space-y-3 max-w-lg mx-auto">
            <i data-lucide="key" class="w-10 h-10 mx-auto text-[var(--text-muted)] opacity-60"></i>
            <div class="text-sm font-semibold text-[var(--text-main)]">Keine Korrelationsregeln vorhanden</div>
            <div class="text-xs text-[var(--text-muted)]">Es wurden keine automatischen Tokens erkannt. Klicke auf <strong>"Eigene Regel hinzufügen"</strong>, um benutzerdefinierte oder LoadRunner-Vorlagen (Microsoft, Oracle, SAP) anzuwenden.</div>
            <button id="btn-add-first-rule" class="btn btn-primary btn-sm mt-2">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Erste Regel definieren</span>
            </button>
          </div>
        ` : correlations.length === 0 ? `
          <div class="panel p-8 text-center text-[var(--text-muted)] text-xs">
            Keine Regeln passend zu "${escapeHtml(searchQuery)}" gefunden.
          </div>
        ` : correlations.map(c => {
          const isApproved = approvedIds.has(c.id);
          const isCustom = c.is_custom === true;
          const extractorBadge = getExtractorBadge(c.extractor_type, escapeHtml);
          const vendorBadge = getVendorBadgeHtml(c.vendor);

          return `
            <div class="panel p-4 flex items-start justify-between space-x-4 transition shadow-sm ${!isApproved ? 'opacity-60' : ''}">
              <div class="flex items-start space-x-3.5 min-w-0 flex-1">
                <input type="checkbox" class="corr-chk mt-1 rounded tone-primary-fg focus:ring-0 cursor-pointer" data-corr-id="${escapeHtml(c.id)}" ${isApproved ? 'checked' : ''}>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center space-x-2 flex-wrap gap-y-1">
                    <span class="text-xs font-bold tone-warning-fg font-mono">${escapeHtml(c.token_name || c.var_name)}</span>
                    <span class="text-[var(--text-muted)]">→</span>
                    <span class="text-xs font-bold tone-success-fg font-mono">let ${escapeHtml(c.var_name)}</span>
                    ${extractorBadge}
                    ${vendorBadge}
                    ${isCustom ? '<span class="badge badge-indigo">Benutzerdefiniert</span>' : ''}
                    ${(c.locations || []).length > 0 ? `<span class="badge badge-slate">${escapeHtml(c.locations.join(', '))}</span>` : ''}
                  </div>

                  <div class="text-[11px] text-[var(--text-muted)] mt-2 space-y-1 font-mono">
                    <div class="truncate">
                      <span class="text-[var(--text-muted)] font-sans font-semibold">1. Extrahiert aus:</span>
                      <span class="text-[var(--text-main)] ml-1 font-mono">${escapeHtml(c.source_url || 'Beliebiger Request')}</span>
                      ${c.extractor_type === 'boundary' && c.left_boundary
                        ? `<span class="text-[var(--text-muted)] ml-1 font-mono">(LB: ${escapeHtml(c.left_boundary)} | RB: ${escapeHtml(c.right_boundary || '')})</span>`
                        : c.extract_path
                          ? `<span class="text-[var(--text-muted)] ml-1 font-mono">(Pfad: ${escapeHtml(c.extract_path)})</span>`
                          : ''}
                    </div>
                    <div class="truncate">
                      <span class="text-[var(--text-muted)] font-sans font-semibold">2. Eingesetzt in:</span>
                      <span class="text-[var(--text-main)] ml-1 font-mono">${escapeHtml(c.target_url || 'Nachfolgende Requests')}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="text-right shrink-0 flex flex-col items-end space-y-2">
                <div>
                  <div class="text-[10px] text-[var(--text-muted)] font-mono">Beispielwert:</div>
                  <div class="text-[10px] text-[var(--text-main)] font-mono bg-[var(--bg-subtle)] px-2 py-0.5 rounded border border-[var(--border-color)] max-w-[200px] truncate" title="${escapeHtml(c.exact_value || c.value_sample || '')}">
                    ${escapeHtml(c.value_sample || c.exact_value || 'n/a')}
                  </div>
                </div>

                <div class="flex items-center space-x-1 pt-1">
                  <button class="btn btn-icon btn-edit-corr-rule" data-corr-id="${escapeHtml(c.id)}" title="Regel bearbeiten">
                    <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                  </button>
                  ${isCustom ? `
                    <button class="btn btn-icon btn-delete-corr-rule tone-danger-fg hover-tone-danger-fg" data-corr-id="${escapeHtml(c.id)}" title="Regel löschen">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    </button>
                  ` : ''}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

