/**
 * har_rule_modal.js
 * Modal-Dialog zum Erstellen und Bearbeiten von Korrelations-Regeln.
 */

export function renderRuleModal(view) {
  const isEdit = !!view.editingRuleId;
  const rule = isEdit ? view.getAllCorrelations().find(r => r.id === view.editingRuleId) : null;
  const entries = view.analysis?.entries || [];

  return `
    <div id="corr-rule-modal-backdrop" class="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div class="corr-modal-wrap bg-[#16161c] border border-[#27272a] rounded-xl w-full max-w-lg overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        
        <div class="px-5 py-3.5 bg-[#1a1a22] border-b border-[#27272a] flex items-center justify-between">
          <div class="flex items-center space-x-2">
            <i data-lucide="key" class="w-4 h-4 text-indigo-400"></i>
            <span class="text-sm font-bold text-slate-100">${isEdit ? 'Korrelations-Regel bearbeiten' : 'Neue Korrelations-Regel definieren'}</span>
          </div>
          <button id="btn-close-corr-modal" class="btn btn-icon">
            <i data-lucide="x" class="w-4 h-4"></i>
          </button>
        </div>

        <form id="form-corr-rule" class="p-5 space-y-3.5 text-xs">
          <div>
            <label class="block text-slate-300 font-semibold mb-1">Regel-Name / Token-Bezeichnung</label>
            <input type="text" id="modal-rule-token-name" required
                   placeholder="z.B. JWT Auth Token, CSRF Token, Session Cookie"
                   value="${view.escape(rule?.token_name || '')}"
                   class="corr-modal-input w-full bg-[#0c0c10] border border-[#27272a] rounded-lg px-3 py-2 text-slate-200 focus:border-indigo-500 focus:outline-none font-mono">
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-slate-300 font-semibold mb-1">k6 Variablen-Name</label>
              <input type="text" id="modal-rule-var-name" required
                     placeholder="z.B. auth_token"
                     value="${view.escape(rule?.var_name || '')}"
                     class="corr-modal-input w-full bg-[#0c0c10] border border-[#27272a] rounded-lg px-3 py-2 text-slate-200 focus:border-indigo-500 focus:outline-none font-mono">
            </div>

            <div>
              <label class="block text-slate-300 font-semibold mb-1">Extraktor-Typ</label>
              <select id="modal-rule-extractor-type" class="corr-modal-select w-full bg-[#0c0c10] border border-[#27272a] rounded-lg px-3 py-2 text-slate-200 focus:border-indigo-500 focus:outline-none">
                <option value="json_body" ${rule?.extractor_type === 'json_body' ? 'selected' : ''}>JSON Body (z.B. token, data.jwt)</option>
                <option value="cookie" ${rule?.extractor_type === 'cookie' ? 'selected' : ''}>Cookie (Set-Cookie)</option>
                <option value="header" ${rule?.extractor_type === 'header' ? 'selected' : ''}>Response Header</option>
                <option value="regex" ${rule?.extractor_type === 'regex' ? 'selected' : ''}>Regulärer Ausdruck (Regex)</option>
                <option value="html_input" ${rule?.extractor_type === 'html_input' ? 'selected' : ''}>HTML Formular Input (CSRF)</option>
              </select>
            </div>
          </div>

          <div>
            <label class="block text-slate-300 font-semibold mb-1">Extraktions-Pfad / Suchschlüssel / Regex</label>
            <input type="text" id="modal-rule-extract-path" required
                   placeholder="z.B. access_token oder JSESSIONID oder token_name"
                   value="${view.escape(rule?.extract_path || rule?.token_name || '')}"
                   class="corr-modal-input w-full bg-[#0c0c10] border border-[#27272a] rounded-lg px-3 py-2 text-slate-200 focus:border-indigo-500 focus:outline-none font-mono">
          </div>

          <div>
            <label class="block text-slate-300 font-semibold mb-1">Quell-Request (Response mit Token)</label>
            <select id="modal-rule-source-url" class="corr-modal-select w-full bg-[#0c0c10] border border-[#27272a] rounded-lg px-3 py-2 text-slate-200 focus:border-indigo-500 focus:outline-none font-mono truncate">
              <option value="">-- Automatisch / Erster Request --</option>
              ${entries.map(e => `
                <option value="${view.escape(e.url)}" ${rule?.source_url === e.url || rule?.source_url === e.path ? 'selected' : ''}>
                  ${e.method} ${view.escape(e.path)} (${e.status})
                </option>
              `).join('')}
            </select>
          </div>

          <div>
            <label class="block text-slate-300 font-semibold mb-1">Zu ersetzender Beispielwert / Original-Token</label>
            <input type="text" id="modal-rule-exact-value"
                   placeholder="Originalwert aus Aufzeichnung, der durch die Variable ersetzt werden soll"
                   value="${view.escape(rule?.exact_value || rule?.value_sample || '')}"
                   class="corr-modal-input w-full bg-[#0c0c10] border border-[#27272a] rounded-lg px-3 py-2 text-slate-200 focus:border-indigo-500 focus:outline-none font-mono text-[11px]">
          </div>

          <div class="pt-3 border-t border-[#27272a] flex items-center justify-end space-x-2">
            <button type="button" id="btn-cancel-corr-modal" class="btn btn-secondary btn-md">
              Abbrechen
            </button>
            <button type="submit" class="btn btn-primary btn-md">
              ${isEdit ? 'Änderungen speichern' : 'Regel erstellen'}
            </button>
          </div>
        </form>

      </div>
    </div>
  `;
}

export function bindRuleModalEvents(view) {
  if (!view.container || !view.isRuleModalOpen) return;

  const closeModal = () => {
    view.isRuleModalOpen = false;
    view.editingRuleId = null;
    view.render();
  };

  view.container.querySelector('#btn-close-corr-modal')?.addEventListener('click', closeModal);
  view.container.querySelector('#btn-cancel-corr-modal')?.addEventListener('click', closeModal);
  view.container.querySelector('#corr-rule-modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'corr-rule-modal-backdrop') closeModal();
  });

  const form = view.container.querySelector('#form-corr-rule');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();

      const tokenName = view.container.querySelector('#modal-rule-token-name')?.value.trim();
      let varName = view.container.querySelector('#modal-rule-var-name')?.value.trim().replace(/[^a-zA-Z0-9_]/g, '_');
      if (!varName) varName = 'custom_token';
      const extractorType = view.container.querySelector('#modal-rule-extractor-type')?.value;
      const extractPath = view.container.querySelector('#modal-rule-extract-path')?.value.trim();
      const sourceUrl = view.container.querySelector('#modal-rule-source-url')?.value.trim();
      const exactValue = view.container.querySelector('#modal-rule-exact-value')?.value.trim();

      if (view.editingRuleId) {
        // Vorhandene Regel bearbeiten
        const rule = view.getAllCorrelations().find(r => r.id === view.editingRuleId);
        if (rule) {
          rule.token_name = tokenName;
          rule.var_name = varName;
          rule.extractor_type = extractorType;
          rule.extract_path = extractPath;
          rule.source_url = sourceUrl;
          rule.exact_value = exactValue;
          rule.value_sample = exactValue;
        }
      } else {
        // Neue Regel anlegen
        const newId = `custom_corr_${Date.now()}`;
        const newRule = {
          id: newId,
          token_name: tokenName,
          var_name: varName,
          extractor_type: extractorType,
          extract_path: extractPath,
          source_url: sourceUrl,
          target_url: '',
          exact_value: exactValue,
          value_sample: exactValue,
          locations: ['header:Authorization'],
          auto_apply: true,
          is_custom: true
        };
        view.customCorrelations.push(newRule);
        view.approvedCorrelations.add(newId);
      }

      closeModal();
    });
  }
}
