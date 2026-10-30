/**
 * har_rule_modal.template.js
 * Reines HTML-Template für den Modal-Dialog zum Erstellen und Bearbeiten von Korrelations-Regeln.
 * Strikte Clean-Code-Trennung gemäß AGENTS.md Rule 1: Reines Markup mit escapeHtml,
 * keinerlei DOM-Zugriffe, Event-Listener oder Business-Logik.
 */

import { escapeHtml } from '../../utils/html.js';
import { CORRELATION_VENDORS } from '../../../shared/flow/correlate/correlation_rules_catalog.js';

export function renderRuleModalTemplate({
  isEdit = false,
  rule = null,
  entries = [],
  catalogRules = []
} = {}) {
  const extractorType = rule?.extractor_type || 'json_body';

  return `
    <div id="corr-rule-modal-backdrop" class="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div class="panel w-full max-w-xl overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        
        <div class="panel-header">
          <div class="flex items-center space-x-2">
            <i data-lucide="key" class="w-4 h-4 tone-primary-fg"></i>
            <span class="text-sm font-bold text-[var(--text-main)]">${isEdit ? 'Korrelations-Regel bearbeiten' : 'Neue Korrelations-Regel definieren'}</span>
          </div>
          <button id="btn-close-corr-modal" class="btn btn-icon">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form id="form-corr-rule" class="p-5 space-y-3.5 text-xs">
          <!-- VORLAGE AUS LOADRUNNER / EIGENEM KATALOG WÄHLEN -->
          <div class="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-1.5">
            <label class="block text-[var(--text-main)] font-semibold flex items-center gap-1.5">
              <i data-lucide="library" class="w-3.5 h-3.5 tone-primary-fg"></i>
              <span>Vorlage aus Regel-Katalog laden (Microsoft, Oracle, SAP, Eigene Regeln)</span>
            </label>
            <select id="modal-rule-catalog-select" class="field cursor-pointer text-xs">
              <option value="">-- Manuelle Eingabe oder Katalog-Vorlage wählen --</option>
              ${CORRELATION_VENDORS.map(v => {
                const vendorRules = catalogRules.filter(r => r.vendor === v.id);
                if (vendorRules.length === 0) return '';
                return `
                  <optgroup label="${escapeHtml(v.label)}">
                    ${vendorRules.map(r => `
                      <option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (\${${escapeHtml(r.varName)}})</option>
                    `).join('')}
                  </optgroup>
                `;
              }).join('')}
            </select>
          </div>

          <div>
            <label class="block text-[var(--text-main)] font-semibold mb-1">Regel-Name / Token-Bezeichnung</label>
            <input type="text" id="modal-rule-token-name" required
                   placeholder="z.B. Microsoft __VIEWSTATE, Oracle _adf.ctrl-state, SAP x-csrf-token"
                   value="${escapeHtml(rule?.token_name || '')}"
                   class="field font-mono">
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-[var(--text-main)] font-semibold mb-1">Ziel-Variablenname</label>
              <input type="text" id="modal-rule-var-name" required
                     placeholder="z.B. viewstate oder adf_ctrl_state"
                     value="${escapeHtml(rule?.var_name || '')}"
                     class="field font-mono">
            </div>

            <div>
              <label class="block text-[var(--text-main)] font-semibold mb-1">Extraktor-Typ</label>
              <select id="modal-rule-extractor-type" class="field cursor-pointer">
                <option value="boundary" ${extractorType === 'boundary' ? 'selected' : ''}>Left / Right Boundary (LoadRunner Standard)</option>
                <option value="json_body" ${extractorType === 'json_body' ? 'selected' : ''}>JSON Body (z.B. token, data.jwt)</option>
                <option value="html_input" ${extractorType === 'html_input' ? 'selected' : ''}>HTML Formular Input (CSRF / ViewState)</option>
                <option value="regex" ${extractorType === 'regex' ? 'selected' : ''}>Regulärer Ausdruck (Regex)</option>
                <option value="header" ${extractorType === 'header' ? 'selected' : ''}>Response Header (z.B. x-csrf-token)</option>
                <option value="cookie" ${extractorType === 'cookie' ? 'selected' : ''}>Cookie (Set-Cookie)</option>
              </select>
            </div>
          </div>

          <div id="modal-rule-boundary-wrap" class="grid grid-cols-2 gap-3 ${extractorType === 'boundary' ? '' : 'hidden'}">
            <div>
              <label class="block text-[var(--text-main)] font-semibold mb-1">Left Boundary (LB)</label>
              <input type="text" id="modal-rule-left-boundary"
                     placeholder='z.B. name="__VIEWSTATE" value="'
                     value="${escapeHtml(rule?.left_boundary || '')}"
                     class="field font-mono">
            </div>
            <div>
              <label class="block text-[var(--text-main)] font-semibold mb-1">Right Boundary (RB)</label>
              <input type="text" id="modal-rule-right-boundary"
                     placeholder='z.B. "'
                     value="${escapeHtml(rule?.right_boundary || '')}"
                     class="field font-mono">
            </div>
          </div>

          <div id="modal-rule-path-wrap" class="${extractorType === 'boundary' ? 'hidden' : ''}">
            <label class="block text-[var(--text-main)] font-semibold mb-1">Extraktions-Pfad / Suchschlüssel / Regex</label>
            <input type="text" id="modal-rule-extract-path"
                   placeholder="z.B. access_token oder __VIEWSTATE oder flowToken&quot;:&quot;([^&quot;]+)&quot;"
                   value="${escapeHtml(rule?.extract_path || rule?.token_name || '')}"
                   class="field font-mono">
          </div>

          <div>
            <label class="block text-[var(--text-main)] font-semibold mb-1">Quell-Request (Response mit Token)</label>
            <select id="modal-rule-source-url" class="field font-mono truncate cursor-pointer">
              <option value="">-- Automatisch / Erster passender Request --</option>
              ${entries.map(e => `
                <option value="${escapeHtml(e.url)}" ${rule?.source_url === e.url || rule?.source_url === e.path ? 'selected' : ''}>
                  ${escapeHtml(e.method)} ${escapeHtml(e.path)} (${escapeHtml(e.status)})
                </option>
              `).join('')}
            </select>
          </div>

          <div>
            <label class="block text-[var(--text-main)] font-semibold mb-1">Zu ersetzender Beispielwert / Original-Token</label>
            <input type="text" id="modal-rule-exact-value"
                   placeholder="Originalwert aus Aufzeichnung (wird bei Katalog-Regeln automatisch aus Response extrahiert)"
                   value="${escapeHtml(rule?.exact_value || rule?.value_sample || '')}"
                   class="field font-mono text-[11px]">
          </div>

          <label class="flex items-center space-x-2 pt-1 cursor-pointer">
            <input type="checkbox" id="modal-rule-save-to-library" class="rounded tone-primary-fg focus:ring-0" checked>
            <span class="text-[11px] text-[var(--text-subtle)]">Diese Regel dauerhaft in meinen <strong>„Eigenen Regeln“ (Einstellungen)</strong> für zukünftige Aufnahmen speichern</span>
          </label>

          <div class="panel-footer">
            <button type="button" id="btn-cancel-corr-modal" class="btn btn-secondary btn-md">
              Abbrechen
            </button>
            <button type="submit" class="btn btn-primary btn-md">
              ${isEdit ? 'Änderungen speichern' : 'Regel anwenden'}
            </button>
          </div>
        </form>

      </div>
    </div>
  `;
}

