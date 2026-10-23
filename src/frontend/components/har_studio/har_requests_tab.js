/**
 * har_requests_tab.js
 * Alle Aufrufe & Split-View Komponente für das HAR Studio.
 */
import { renderRequestInspector, bindInspectorEvents } from './har_inspector.js';

export function renderRequestsTab(view) {
  const q = (view.searchQuery || '').trim().toLowerCase();
  const allEntries = view.analysis?.entries || [];
  const entries = q ? allEntries.filter(e => 
    (e.url || '').toLowerCase().includes(q) ||
    (e.path || '').toLowerCase().includes(q) ||
    (e.method || '').toLowerCase().includes(q) ||
    String(e.status).includes(q)
  ) : allEntries;

  const selectedEntry = allEntries.find(e => e.id === view.selectedRequestId) || entries[0] || null;

  return `
    <div class="h-full flex flex-col space-y-3">
      <!-- TOP TOOLBAR -->
      <div class="panel flex items-center justify-between text-xs text-[var(--text-muted)] px-4 py-2 shrink-0">
        <div class="flex items-center space-x-3">
          <span>Aufrufe: <strong class="text-[var(--text-main)]">${entries.length}</strong>${q ? ` (gefiltert von ${allEntries.length})` : ''}</span>
          <span>•</span>
          <span>Aktiviert: <strong class="tone-primary-fg">${view.selectedEntryIds.size}</strong></span>
        </div>
        <div class="flex items-center space-x-2">
          <button id="btn-select-all-requests" class="btn btn-secondary btn-sm">Alle anhaken</button>
          <button id="btn-deselect-all-requests" class="btn btn-secondary btn-sm">Alle abwählen</button>
          <button id="btn-har-open-editor" class="btn btn-secondary btn-sm flex items-center gap-1.5" title="HAR Roh-JSON im Monaco Code-Editor anzeigen">
            <i data-lucide="code" class="w-3.5 h-3.5 opacity-70"></i>
            <span>Roh-JSON im Editor</span>
          </button>
        </div>
      </div>

      <!-- SPLIT VIEW: LINKS LISTE, RECHTS DETAIL-INSPEKTOR -->
      <div class="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[480px] overflow-hidden">
        
        <!-- LINKE SPALTE: REQUESTS TABELLE -->
        <div class="lg:col-span-5 panel overflow-hidden flex flex-col">
          <div class="panel-header">
            <span class="text-xs font-bold text-[var(--text-main)]">HTTP Requests</span>
            <span class="text-[10px] text-[var(--text-muted)] font-normal">Klick auf Zeile öffnet Inspektor</span>
          </div>

          <div class="flex-1 overflow-y-auto divide-y divide-[var(--border-color)] font-mono text-[11px]">
            ${entries.length === 0 ? `
              <div class="p-8 text-center text-[var(--text-muted)] text-xs">
                Keine HTTP-Aufrufe passend zu "${view.escape(q)}" gefunden.
              </div>
            ` : entries.map(e => {
              const isSelected = view.selectedEntryIds.has(e.id);
              const isActiveRow = selectedEntry && selectedEntry.id === e.id;
              const statusBadge = e.status >= 200 && e.status < 400 ? 'badge-emerald' : 'badge-rose';
              const methodBadge = e.method === 'GET' ? 'badge-indigo' : e.method === 'POST' ? 'badge-emerald' : 'badge-amber';

              return `
                <div class="req-row px-3 py-2 flex items-center justify-between hover:bg-[var(--bg-hover)] transition cursor-pointer ${isActiveRow ? 'is-active tone-primary-bg-strong' : ''}" data-entry-id="${e.id}">
                  <div class="flex items-center space-x-2.5 min-w-0 mr-2 flex-1">
                    <input type="checkbox" class="entry-chk rounded tone-primary-fg focus:ring-0 cursor-pointer shrink-0" data-entry-id="${e.id}" ${isSelected ? 'checked' : ''}>
                    <span class="badge ${methodBadge} w-11 justify-center shrink-0 font-bold">${e.method}</span>
                    <span class="truncate text-xs ${isSelected ? 'text-[var(--text-main)]' : 'text-[var(--text-subtle)] line-through'}" title="${view.escape(e.url)}">
                      ${view.escape(e.path)}
                    </span>
                  </div>

                  <div class="flex items-center space-x-2 shrink-0 text-[10px]">
                    <span class="badge ${statusBadge}">${e.status}</span>
                    <span class="text-[var(--text-muted)] w-12 text-right">${e.time_ms}ms</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- RECHTE SPALTE: REQUEST DETAIL INSPEKTOR -->
        <div class="lg:col-span-7 panel overflow-hidden flex flex-col req-inspector-pane">
          ${selectedEntry ? renderRequestInspector(view, selectedEntry) : `
            <div class="h-full flex items-center justify-center p-8 text-center tone-neutral-fg text-xs">
              <div>
                <i data-lucide="mouse-pointer-click" class="w-8 h-8 mx-auto mb-2 tone-neutral-fg-subtle"></i>
                <span>Klicke auf einen Request in der Liste links, um Header, Payload, Cookies und Response-Daten einzusehen.</span>
              </div>
            </div>
          `}
        </div>

      </div>
    </div>
  `;
}

export function bindRequestsTabEvents(view) {
  if (!view.container) return;

  view.container.querySelectorAll('.entry-chk').forEach(chk => {
    chk.addEventListener('click', (e) => e.stopPropagation());
    chk.addEventListener('change', () => {
      const id = parseInt(chk.getAttribute('data-entry-id'), 10);
      if (chk.checked) {
        view.selectedEntryIds.add(id);
      } else {
        view.selectedEntryIds.delete(id);
      }
      const badge = view.container.querySelector('.har-studio-header span.tone-primary-fg');
      if (badge) badge.textContent = view.selectedEntryIds.size;
    });
  });

  view.container.querySelectorAll('.req-row[data-entry-id]').forEach(row => {
    row.addEventListener('click', () => {
      const id = parseInt(row.getAttribute('data-entry-id'), 10);
      view.selectedRequestId = id;
      view.render();
    });
  });

  view.container.querySelector('#btn-select-all-requests')?.addEventListener('click', () => {
    (view.analysis?.entries || []).forEach(e => view.selectedEntryIds.add(e.id));
    view.render();
  });

  view.container.querySelector('#btn-deselect-all-requests')?.addEventListener('click', () => {
    view.selectedEntryIds.clear();
    view.render();
  });

  view.container.querySelector('#btn-har-open-editor')?.addEventListener('click', () => {
    if (window.openScriptInCodeEditor) {
      window.openScriptInCodeEditor(view.project, view.script);
    }
  });

  // Delegiert Events an den Inspektor weiter
  bindInspectorEvents(view);
}
