/**
 * properties_panel.template.js
 * Pure HTML Template für den rechten Eigenschaften- (Properties-) Inspector
 * einer ausgewählten Datei. Wird neben dem Editor im zentralen Arbeitsbereich angezeigt.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 * Verwendet strikt Design-System-Variablen für Light & Dark Mode.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Rendert den eingeklappten Eigenschaften-Tab (schmaler, vertikaler Streifen
 * am rechten Rand). Ein Klick auf den Streifen klappt das Panel wieder aus.
 * @param {object} options
 * @param {string} options.label Vertikale Beschriftung des Tabs
 * @returns {string} HTML-String
 */
export function renderPropertiesTabTemplate({ label = 'Eigenschaften' } = {}) {
  return `
    <div id="inspector-properties-tab" class="h-full w-8 shrink-0">
      <button id="btn-expand-explorer-properties"
              type="button"
              class="w-full h-full flex flex-col items-center py-2.5 px-0 gap-3 bg-[var(--vscode-sidebar)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] border-l border-[var(--border-color)] cursor-pointer transition select-none group focus:outline-none"
              title="${escapeHtml(label)} einblenden" aria-label="${escapeHtml(label)} einblenden">
        <div class="p-1 rounded text-[var(--text-muted)] group-hover:text-[var(--text-main)] group-hover:bg-[var(--bg-surface)] transition">
          <i data-lucide="chevron-left" class="w-4 h-4"></i>
        </div>
        <i data-lucide="info" class="w-4 h-4 tone-primary-fg shrink-0"></i>
        <span class="dock-vertical-label text-xs font-bold tracking-wide whitespace-nowrap">
          ${escapeHtml(label)}
        </span>
      </button>
    </div>
  `;
}

export function renderPropertiesPanelTemplate({
  script = null,
  project = null,
  width = 300,
  embedded = false
}) {
  const isHar = (script?.name || '').toLowerCase().endsWith('.har');
  const opts = script?.script_options_json || {};
  const displayName = opts.display_name || script?.name || '';
  const description = opts.description || '';
  const tags = Array.isArray(opts.tags) ? opts.tags.join(', ') : '';
  const references = opts.references || {};
  const ticketUrl = references.ticket_url || references.url || '';
  const sourceRef = opts.source_reference || (opts.har_recipe?.source_har_file ? {
    source_har_file: opts.har_recipe.source_har_file,
    source_har_id: opts.har_recipe.source_har_id
  } : (opts.source_har_id || opts.source_har_file ? {
    source_har_file: opts.source_har_file,
    source_har_id: opts.source_har_id
  } : null));

  const harScripts = (project?.scripts || []).filter(s =>
    (s.name || '').toLowerCase().endsWith('.har') && !(s.name || '').toLowerCase().endsWith('.original.har')
  );
  const currentLinkedHar = harScripts.find(h =>
    (sourceRef?.source_har_id && String(h.id) === String(sourceRef.source_har_id)) ||
    (sourceRef?.source_har_file && h.name === sourceRef.source_har_file)
  );
  const currentLinkedHarId = currentLinkedHar ? String(currentLinkedHar.id) : '';

  const safeDisplayName = escapeHtml(displayName);
  const safeScriptName = escapeHtml(script?.name || '');
  const safeDescription = escapeHtml(description);
  const safeTags = escapeHtml(tags);
  const safeTicket = escapeHtml(ticketUrl);
  const typeLabel = isHar ? 'HAR' : (script?.name?.endsWith('.jmx') ? 'JMeter' : 'k6');
  const typeTone = isHar ? 'badge-amber' : 'badge-slate';

  return `
    <div class="flex h-full select-none ${embedded ? 'w-full' : 'shrink-0'}">
      ${embedded ? '' : `
        <!-- HORIZONTALER RESIZE-SPLITTER (INSPECTOR-BREITE ANPASSEN) -->
        <div id="explorer-properties-splitter" class="w-1.5 h-full cursor-col-resize bg-[var(--border-color)] shrink-0 z-20" title="Klicken und ziehen, um die Breite der Eigenschaften anzupassen"></div>
      `}

      <div id="explorer-properties-section" class="bg-[var(--vscode-sidebar)] ${embedded ? 'flex-1 min-w-0' : 'border-l'} border-[var(--border-color)] flex flex-col h-full overflow-hidden text-xs" ${embedded ? '' : `style="width: ${width}px;"`}>

        <!-- HEADER (nur im eigenständigen Modus; im Dock liefert der Tab-Kopf die Überschrift) -->
        ${embedded ? '' : `
          <div class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--explorer-header-bg)] flex items-center justify-between shrink-0">
            <div class="flex items-center space-x-1.5 min-w-0">
              <i data-lucide="info" class="w-3.5 h-3.5 tone-primary-fg shrink-0"></i>
              <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-main)] shrink-0">Eigenschaften</span>
              ${script ? `<span class="badge ${typeTone} text-[9px] font-mono shrink-0">${typeLabel}</span>` : ''}
            </div>
            <button id="btn-close-explorer-properties"
                    class="btn btn-icon btn-xs tone-neutral-fg hover-tone-neutral-fg-strong"
                    title="Eigenschaften ausblenden" aria-label="Eigenschaften ausblenden">
              <i data-lucide="x" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        `}

        <!-- BODY -->
        <div id="explorer-properties-body" class="flex-1 overflow-y-auto p-2.5 space-y-2 min-h-0">
          ${script ? `
            <!-- 1. ANZEIGENAME -->
            <div class="space-y-0.5">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Anzeigename</label>
              <input type="text"
                     id="prop-display-name"
                     value="${safeDisplayName}"
                     placeholder="Formatierter Name..."
                     class="field">
            </div>

            <!-- 2. NOTIZEN / BESCHREIBUNG -->
            <div class="space-y-0.5">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Notizen</label>
              <textarea id="prop-description"
                        rows="3"
                        placeholder="Hinweise zu Parametern, Testdaten..."
                        class="field resize-y">${safeDescription}</textarea>
            </div>

            <!-- 3. TAGS -->
            <div class="space-y-0.5">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Tags</label>
              <input type="text"
                     id="prop-tags"
                     value="${safeTags}"
                     placeholder="z. B. smoke, checkout, api"
                     class="field">
            </div>

            <!-- 4. REFERENZ-LINK / TICKET -->
            <div class="space-y-0.5">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Referenz-Link</label>
              <div class="flex items-center space-x-1">
                <i data-lucide="link" class="w-3 h-3 text-[var(--text-muted)] shrink-0"></i>
                <input type="url"
                       id="prop-ticket-url"
                       value="${safeTicket}"
                       placeholder="https://jira.company.com/..."
                       class="field flex-1 font-mono">
              </div>
            </div>

            <!-- 5. BASIS-HAR VERKNÜPFUNG (FÜR SKRIPTE & FLOWS) -->
            ${!isHar ? `
              <div class="space-y-0.5">
                <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Verknüpfte Basis-HAR</label>
                <select id="prop-source-har-id" class="field cursor-pointer">
                  <option value="">– Keine HAR-Verknüpfung –</option>
                  ${harScripts.map(h => {
                    const hDisp = h.script_options_json?.display_name || h.name;
                    const isSel = String(h.id) === currentLinkedHarId;
                    return `<option value="${escapeHtml(h.id)}" ${isSel ? 'selected' : ''}>${escapeHtml(hDisp)}</option>`;
                  }).join('')}
                </select>
              </div>
            ` : ''}

            <!-- 6. DATEI-DETAILS (PHYSIKALISCH & READ-ONLY) -->
            <div class="pt-1.5 border-t border-[var(--border-color)]/50 space-y-1 text-[10px] text-[var(--text-muted)] font-mono">
              <div class="flex items-center justify-between" title="Physischer Dateiname auf der Festplatte">
                <span>Datei:</span>
                <span class="text-[var(--text-main)] truncate max-w-[150px] font-mono select-all">${safeScriptName}</span>
              </div>
              <div class="flex items-center justify-between">
                <span>Version:</span>
                <span>v${script.version || 1}</span>
              </div>
            </div>

            <!-- 7. ACTIONS -->
            <div class="pt-1 flex items-center justify-end space-x-1.5">
              <button id="btn-save-properties"
                      class="btn btn-primary btn-xs flex items-center space-x-1 px-3 py-1 font-medium text-xs shadow-sm">
                <i data-lucide="check" class="w-3 h-3"></i>
                <span>Speichern</span>
              </button>
            </div>
          ` : `
            <div class="py-6 px-2 text-center tone-neutral-fg text-[11px] space-y-1">
              <i data-lucide="info" class="w-4 h-4 mx-auto tone-neutral-fg mb-1"></i>
              <p>Keine Datei ausgewählt.</p>
              <p class="text-[10px] tone-neutral-fg-subtle">Klicken Sie auf ein Skript oder eine HAR-Aufnahme, um Eigenschaften anzuzeigen.</p>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}
