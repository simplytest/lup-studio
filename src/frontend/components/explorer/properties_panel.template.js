/**
 * properties_panel.template.js
 * Pure HTML Template für das ausklappbare Eigenschaften- (Properties-) Panel im Explorer.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 * Verwendet strikt Design-System-Variablen für Light & Dark Mode.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderPropertiesPanelTemplate({
  isCollapsed = false,
  script = null,
  project = null,
  propertiesHeight = 220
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

  return `
    <div id="explorer-properties-section" class="border-t border-[var(--border-color)] bg-[var(--bg-subtle)]/60 flex flex-col shrink-0 select-none relative transition-all">
      <!-- VERTICAL RESIZE SPLITTER (ZUM VERGRÖSSERN / VERKLEINERN) -->
      <div id="properties-panel-splitter" class="absolute -top-1 left-0 w-full h-2 cursor-ns-resize z-20 hover-tone-primary-bg-strong transition-colors" title="Klicken und ziehen, um die Eigenschaften-Höhe anzupassen"></div>

      <!-- HEADER / ACCORDION TRIGGER -->
      <button id="btn-toggle-properties" 
              class="w-full px-2.5 py-1.5 flex items-center justify-between text-left hover:bg-[var(--bg-hover)] transition cursor-pointer group"
              title="${isCollapsed ? 'Eigenschaften aufklappen' : 'Eigenschaften einklappen'}">
        <div class="flex items-center space-x-1.5 min-w-0">
          <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-main)] shrink-0 transition-transform"></i>
          <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-main)] shrink-0">Eigenschaften</span>
          ${script ? `
            <span class="text-[11px] font-medium text-[var(--text-main)] truncate ml-1 font-sans">
              ${safeDisplayName}
            </span>
          ` : ''}
        </div>
        <div class="flex items-center space-x-1 shrink-0">
          ${script ? `
            <span class="badge ${isHar ? 'badge-amber' : 'badge-slate'} text-[9px] px-1 py-0 font-mono">
              ${isHar ? 'HAR' : (script.name.endsWith('.jmx') ? 'JMeter' : 'k6')}
            </span>
          ` : ''}
        </div>
      </button>

      <!-- COLLAPSIBLE CONTENT -->
      ${!isCollapsed ? `
        <div id="explorer-properties-body" class="p-2.5 space-y-2 border-t border-[var(--border-color)]/60 overflow-y-auto text-xs" style="height: ${propertiesHeight}px; min-height: 80px; max-height: 550px;">
          ${script ? `
            <!-- 1. ANZEIGENAME -->
            <div class="space-y-0.5">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Anzeigename</label>
              <input type="text" 
                     id="prop-display-name" 
                     value="${safeDisplayName}" 
                     placeholder="Formatierter Name..." 
                     class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-2 py-1 text-xs focus:outline-none focus-tone-primary-bd font-sans transition">
            </div>

            <!-- 2. NOTIZEN / BESCHREIBUNG -->
            <div class="space-y-0.5">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Notizen</label>
              <textarea id="prop-description" 
                        rows="2" 
                        placeholder="Hinweise zu Parametern, Testdaten..." 
                        class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-2 py-1 text-xs focus:outline-none focus-tone-primary-bd font-sans resize-y transition">${safeDescription}</textarea>
            </div>

            <!-- 3. TAGS -->
            <div class="space-y-0.5">
              <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Tags</label>
              <input type="text" 
                     id="prop-tags" 
                     value="${safeTags}" 
                     placeholder="z. B. smoke, checkout, api" 
                     class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-2 py-1 text-xs focus:outline-none focus-tone-primary-bd font-sans transition">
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
                       class="flex-1 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-2 py-1 text-xs focus:outline-none focus-tone-primary-bd font-mono transition">
              </div>
            </div>

            <!-- 5. BASIS-HAR VERKNÜPFUNG (FÜR SKRIPTE & FLOWS) -->
            ${!isHar ? `
              <div class="space-y-0.5">
                <label class="block text-[10px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">Verknüpfte Basis-HAR</label>
                <select id="prop-source-har-id" class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] rounded px-2 py-1 text-xs focus:outline-none focus-tone-primary-bd font-sans cursor-pointer transition">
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

            <!-- 6. ACTIONS -->
            <div class="pt-1 flex items-center justify-end space-x-1.5">
              <button id="btn-save-properties" 
                      class="btn btn-primary btn-xs flex items-center space-x-1 px-3 py-1 font-medium text-xs shadow-sm">
                <i data-lucide="check" class="w-3 h-3"></i>
                <span>Speichern</span>
              </button>
            </div>
          ` : `
            <div class="py-4 px-2 text-center tone-neutral-fg text-[11px] space-y-1">
              <i data-lucide="info" class="w-4 h-4 mx-auto tone-neutral-fg mb-1"></i>
              <p>Keine Datei ausgewählt.</p>
              <p class="text-[10px] tone-neutral-fg-subtle">Klicken Sie auf ein Skript oder eine HAR-Aufnahme, um Eigenschaften anzuzeigen.</p>
            </div>
          `}
        </div>
      ` : ''}
    </div>
  `;
}
