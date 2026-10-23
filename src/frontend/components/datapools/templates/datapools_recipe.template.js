import { escapeHtml } from '../../../utils/html.js';
/**
 * 8. MODAL: DETAILS EINES REZEPTSCHRITTS (INSPECTION & EINZELAUSFÜHRUNG)
 */
export function renderRecipeStepDetailModalTemplate({ pool, step }) {
  const params = step.params || {};
  const isSql = step.type === 'sql_query';
  const isLua = step.type === 'lua_generator';
  const isCsv = step.type === 'csv_import';
  const isManual = step.type === 'manual_data';

  return `
    <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 select-none animate-in fade-in duration-150">
      <div class="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg shadow-2xl w-full max-w-xl flex flex-col max-h-[85vh] overflow-hidden text-[var(--text-main)]">
        
        <!-- Header -->
        <div class="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-elevated)] shrink-0">
          <div class="flex items-center space-x-2 truncate">
            <i data-lucide="${isSql ? 'database' : (isLua ? 'zap' : (isCsv ? 'file-text' : 'edit-3'))}" class="w-4 h-4 ${isSql ? 'tone-warning-fg' : (isLua ? 'tone-accent-fg' : (isCsv ? 'tone-info-fg' : 'tone-success-fg'))}"></i>
            <h3 class="font-bold text-sm truncate">${escapeHtml(step.title || 'Bauplan-Schritt')}</h3>
            <span class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)] uppercase">${escapeHtml(step.type)}</span>
          </div>
          <button id="btn-close-step-detail-modal" class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <!-- Body -->
        <div class="p-4 overflow-y-auto space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-2 text-[11px] bg-[var(--bg-elevated)]/50 p-2.5 rounded border border-[var(--border-color)]">
            <div>
              <span class="text-[var(--text-muted)] block text-[10px] uppercase font-mono">Tabelle:</span>
              <span class="font-semibold tone-success-fg">${escapeHtml(pool ? pool.name : '-')}</span>
            </div>
            <div>
              <span class="text-[var(--text-muted)] block text-[10px] uppercase font-mono">Zeitstempel:</span>
              <span class="font-mono text-[var(--text-main)]">${escapeHtml(step.timestamp || '–')}</span>
            </div>
          </div>

          ${isSql ? `
            <div class="space-y-1">
              <div class="flex items-center justify-between">
                <label class="text-[10px] font-mono uppercase text-[var(--text-muted)]">SQL Abfrage</label>
                <span class="text-[10px] tone-warning-fg font-mono">Verbindung: ${escapeHtml(params.connection_name || 'DB')}</span>
              </div>
              <pre class="bg-black/40 border border-[var(--border-color)] rounded p-2.5 font-mono text-[11px] tone-warning-fg overflow-x-auto max-h-48 whitespace-pre-wrap">${escapeHtml(params.sql_query || '')}</pre>
            </div>
            <div class="text-[11px] text-[var(--text-muted)]">
              Import-Modus: <span class="font-mono text-[var(--text-main)]">${escapeHtml(params.mode || 'append')}</span> | Zeilen: <span class="font-mono text-[var(--text-main)]">${params.rows_count || '–'}</span>
            </div>
          ` : ''}

          ${isCsv ? `
            <div class="space-y-1">
              <label class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Datei & Spalten</label>
              <div class="bg-black/30 border border-[var(--border-color)] rounded p-2.5 space-y-1">
                <div>Quelldatei: <span class="font-mono tone-info-fg">${escapeHtml(params.source_file || 'Manuell hochgeladen')}</span></div>
                <div>Trennzeichen: <span class="font-mono text-[var(--text-main)]">${escapeHtml(params.delimiter || ',')}</span></div>
                <div>Spalten (${(params.headers || []).length}): <span class="font-mono tone-success-fg">${escapeHtml((params.headers || []).join(', '))}</span></div>
              </div>
            </div>
          ` : ''}

          ${isLua ? `
            <div class="space-y-1">
              <label class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Generator-Konfiguration</label>
              <div class="bg-black/30 border border-[var(--border-color)] rounded p-2.5 space-y-1">
                <div>Ziel-Spalte: <span class="font-mono tone-accent-fg font-bold">${escapeHtml(params.column_name || '')}</span></div>
                <div>Generator-Typ: <span class="font-mono tone-success-fg">${escapeHtml(params.generator_type || '')}</span></div>
                ${params.generator_config && params.generator_config.lua_script ? `
                  <div class="pt-1">
                    <span class="text-[10px] text-[var(--text-muted)] block mb-1">Lua Script:</span>
                    <pre class="bg-black/50 border border-[var(--border-color)] rounded p-2 font-mono text-[11px] tone-info-fg max-h-36 overflow-x-auto whitespace-pre-wrap">${escapeHtml(params.generator_config.lua_script)}</pre>
                  </div>
                ` : ''}
              </div>
            </div>
          ` : ''}

          ${isManual ? `
            <div class="space-y-1">
              <label class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Manuelle Dateneingabe</label>
              <div class="bg-black/30 border border-[var(--border-color)] rounded p-2.5">
                <div>Spalte: <span class="font-mono tone-success-fg font-bold">${escapeHtml(params.column_name || '')}</span></div>
                <div>Datentyp: <span class="font-mono text-[var(--text-main)]">${escapeHtml(params.data_type || 'reusable')}</span></div>
                <div>Werteanzahl: <span class="font-mono text-[var(--text-main)]">${params.count || 0}</span></div>
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Footer -->
        <div class="px-4 py-2.5 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between shrink-0">
          <div>
            ${isSql ? `
              <button id="btn-step-open-wizard" class="px-2.5 py-1 rounded tone-warning-bg hover-tone-warning-bg-strong tone-warning-fg border tone-warning-bd text-xs font-medium flex items-center space-x-1 transition-colors" data-pool-id="${escapeHtml(pool ? pool.id : '')}" data-step-id="${escapeHtml(step.id)}">
                <i data-lucide="external-link" class="w-3 h-3"></i>
                <span>Im SQL Wizard öffnen</span>
              </button>
            ` : ''}
          </div>
          <div class="flex items-center space-x-2">
            <button id="btn-close-step-detail" class="px-3 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] border border-[var(--border-color)] text-xs font-medium transition-colors">
              Schließen
            </button>
            <button id="btn-run-step-now" class="px-3 py-1 rounded tone-success-solid hover-tone-success-solid text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-colors cursor-pointer" data-pool-id="${escapeHtml(pool ? pool.id : '')}" data-step-id="${escapeHtml(step.id)}">
              <i data-lucide="play" class="w-3 h-3"></i>
              <span>Schritt jetzt erneut ausführen</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  `;
}

