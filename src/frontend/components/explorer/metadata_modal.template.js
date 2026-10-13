/**
 * metadata_modal.template.js
 * Pure HTML Template für das Metadaten- & Notizen-Modal.
 * Strikte Clean-Code-Trennung: Reines HTML ohne Event-Listener oder Business-Logik.
 * Verwendet strikt Design-System-Variablen für konsistente Darstellung in Light & Dark Mode.
 */

export function renderMetadataModalTemplate({
  scriptName = '',
  displayName = '',
  description = '',
  tags = [],
  ticketUrl = '',
  isHar = false,
  sourceReference = null
}) {
  const safeScriptName = escapeHtml(scriptName);
  const safeDisplayName = escapeHtml(displayName || scriptName);
  const safeDescription = escapeHtml(description || '');
  const safeTags = escapeHtml(tags.join(', '));
  const safeTicket = escapeHtml(ticketUrl || '');

  return `
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans select-none animate-fadeIn">
      <div class="w-full max-w-lg bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl overflow-hidden flex flex-col text-[var(--text-main)]">
        
        <!-- HEADER -->
        <div class="px-5 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-7 h-7 rounded-lg bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-500">
              <i data-lucide="${isHar ? 'video' : 'file-text'}" class="w-4 h-4"></i>
            </div>
            <div>
              <h2 class="text-xs font-bold text-[var(--text-main)] tracking-wide uppercase">Metadaten & Notizen</h2>
              <div class="text-[10px] text-[var(--text-muted)] font-medium truncate max-w-xs">${safeDisplayName}</div>
            </div>
          </div>
          <button id="btn-close-meta-modal" class="p-1 hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] rounded transition" title="Schließen">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- FORM BODY -->
        <div class="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          
          <!-- 1. DISPLAY NAME -->
          <div class="space-y-1">
            <label class="block text-xs font-semibold text-[var(--text-main)]">Anzeigename (Display Name)</label>
            <p class="text-[11px] text-[var(--text-muted)]">Formatierter Name für Studio & Explorer (ohne Dateisystem-Einschränkungen):</p>
            <input type="text" 
                   id="meta-display-name" 
                   value="${safeDisplayName}" 
                   placeholder="z. B. Checkout Funnel 2026-10-13" 
                   class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-3 py-2 text-xs focus:outline-none focus:border-orange-500 transition font-sans">
          </div>

          <!-- 2. NOTIZEN / BESCHREIBUNG -->
          <div class="space-y-1">
            <label class="block text-xs font-semibold text-[var(--text-main)]">Notizen & Dokumentation</label>
            <p class="text-[11px] text-[var(--text-muted)]">Wichtige Hinweise zum Testablauf, Testdaten, erwartetes Verhalten:</p>
            <textarea id="meta-description" 
                      rows="4" 
                      placeholder="z. B. Getestet mit Gast-Account. Schritt 3 benötigt Coupon 'AUTUMN26'..." 
                      class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-3 py-2 text-xs focus:outline-none focus:border-orange-500 transition font-sans resize-y">${safeDescription}</textarea>
          </div>

          <!-- 3. TAGS -->
          <div class="space-y-1">
            <label class="block text-xs font-semibold text-[var(--text-main)]">Tags / Labels</label>
            <p class="text-[11px] text-[var(--text-muted)]">Kommagetrennte Schlagwörter (z. B. checkout, staging, critical):</p>
            <input type="text" 
                   id="meta-tags" 
                   value="${safeTags}" 
                   placeholder="checkout, staging, critical-path" 
                   class="w-full bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-3 py-2 text-xs focus:outline-none focus:border-orange-500 transition font-sans">
          </div>

          <!-- 4. TICKET / REFERENZ-URL -->
          <div class="space-y-1">
            <label class="block text-xs font-semibold text-[var(--text-main)]">Referenz-Link (Jira / Confluence / PR)</label>
            <div class="flex items-center gap-2">
              <i data-lucide="link" class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"></i>
              <input type="url" 
                     id="meta-ticket-url" 
                     value="${safeTicket}" 
                     placeholder="https://jira.company.com/browse/PERF-123" 
                     class="flex-1 bg-[var(--field-bg)] border border-[var(--field-border)] text-[var(--field-fg)] placeholder:text-[var(--field-placeholder)] rounded px-3 py-1.5 text-xs focus:outline-none focus:border-orange-500 transition font-mono">
            </div>
          </div>

          <!-- 5. QUELL-REFERENZ (NUR WENN ABGELEITET) -->
          ${sourceReference ? `
            <div class="p-3 rounded bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-xs flex items-center gap-2">
              <i data-lucide="git-branch" class="w-4 h-4 text-indigo-500 shrink-0"></i>
              <div class="min-w-0">
                <span class="font-semibold">Basiert auf HAR-Aufnahme:</span>
                <span class="font-mono text-[var(--text-main)] ml-1 truncate">${escapeHtml(sourceReference.source_har_file || sourceReference.source_har_id || '')}</span>
              </div>
            </div>
          ` : ''}

        </div>

        <!-- FOOTER ACTIONS -->
        <div class="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-subtle)] flex items-center justify-between">
          <span class="text-[11px] text-[var(--text-muted)] font-mono">Gespeichert in workspace.json</span>
          <div class="flex items-center gap-2">
            <button id="btn-cancel-meta-modal" class="px-3.5 py-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] text-xs transition">
              Abbrechen
            </button>
            <button id="btn-save-meta-modal" class="px-4 py-1.5 rounded bg-orange-500 hover:bg-orange-600 text-white font-medium text-xs flex items-center gap-1.5 transition shadow-sm">
              <i data-lucide="check" class="w-3.5 h-3.5"></i>
              <span>Speichern</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  `;
}

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
