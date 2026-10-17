/**
 * Pure HTML Template für das Save As Modal.
 * Clean Code: Trennung von Markup und Komponenten-Logik.
 */

export function renderSaveAsModalTemplate({ isHar, suggestedName, defaultFolderId, folders = [], selectedEngine = 'k6_http' }) {
  const safeName = escapeHtml(suggestedName || '');
  const isJmeter = selectedEngine === 'jmeter';
  const isBrowser = selectedEngine === 'k6_browser';
  const engineTitle = isJmeter 
    ? 'JMeter Testplan (.jmx) speichern unter...' 
    : isBrowser 
      ? 'k6 Browser Skript (.browser.js) speichern unter...' 
      : 'k6 Lasttest-Skript (.js) speichern unter...';
  const title = isHar ? 'HAR-Aufnahme speichern unter...' : engineTitle;
  const icon = isHar ? 'radio' : isJmeter ? 'file-code' : isBrowser ? 'globe' : 'zap';
  const iconColor = isHar ? 'text-amber-400' : isJmeter ? 'text-amber-400' : isBrowser ? 'text-purple-400' : 'text-indigo-400';
  const hintText = isHar 
    ? 'Dateiendung .har bleibt erhalten.' 
    : (selectedEngine === 'jmeter' 
        ? 'Dateiendung .jmx für Apache JMeter.' 
        : (selectedEngine === 'k6_browser' ? 'Dateiendung .browser.js für k6 Browser.' : 'Dateiendung .js für Grafana k6.'));

  return `
    <div class="panel max-w-sm w-full shadow-2xl overflow-hidden text-xs select-none">
      <div class="panel-header px-4 py-3 flex items-center justify-between">
        <div class="flex items-center space-x-2">
          <i data-lucide="${icon}" class="w-4 h-4 ${iconColor}"></i>
          <span class="modal-title font-bold text-[var(--text-main)]">${title}</span>
        </div>
        <button id="btn-close-save-as" class="btn btn-icon text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Schließen">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <div class="panel-body p-4 space-y-3.5">
        <div id="save-as-error-box" class="hidden p-2.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-500 text-[11px] flex items-center gap-2">
          <i data-lucide="alert-circle" class="w-4 h-4 shrink-0"></i>
          <span id="save-as-error-text"></span>
        </div>

        <div>
          <label class="text-[var(--text-main)] block mb-1 font-semibold">Neuer Dateiname:</label>
          <input type="text" id="save-as-name-input" value="${safeName}" class="field w-full font-mono text-[12px] py-1.5 focus:border-indigo-500">
          <div class="text-[10px] text-[var(--text-muted)] mt-1" id="save-as-hint-text">
            ${hintText}
          </div>
        </div>

        <div>
          <label class="text-[var(--text-main)] block mb-1 font-semibold">Zielordner:</label>
          <select id="save-as-folder-select" class="field w-full cursor-pointer py-1.5">
            <option value="" ${!defaultFolderId ? 'selected' : ''}>Skripte (Hauptverzeichnis)</option>
            ${folders.map(f => {
              const isRec = (f.name || '').toLowerCase() === 'recordings';
              const isSelected = f.id === defaultFolderId ? 'selected' : '';
              const iconPrefix = isRec ? '📼 ' : '📁 ';
              return `<option value="${f.id}" ${isSelected}>${iconPrefix} ${escapeHtml(f.name || '')}</option>`;
            }).join('')}
          </select>
        </div>
      </div>

      <div class="panel-footer px-4 py-3 flex items-center justify-end space-x-2">
        <button id="btn-cancel-save-as" class="btn btn-secondary px-3 py-1.5 text-xs">
          Abbrechen
        </button>
        <button id="btn-submit-save-as" class="btn btn-primary px-3.5 py-1.5 text-xs flex items-center gap-1.5">
          <i data-lucide="save" class="w-3.5 h-3.5"></i>
          <span>Speichern unter...</span>
        </button>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
