/**
 * har_domains_tab.js
 * Konsolidierte Filter-Komponente für das HAR Studio.
 * Grundprinzip:
 * ☑️ Angecheckt = Bleibt im Testlauf (Inkludiert)
 * ⬜ Ausgecheckt = Aus dem Testlauf entfernt (Exkludiert)
 */

export function renderDomainsTab(view) {
  const q = (view.searchQuery || '').trim().toLowerCase();
  const allDomains = view.analysis?.domains || [];
  const domains = q ? allDomains.filter(d => d.domain.toLowerCase().includes(q)) : allDomains;
  const totalEntries = view.analysis?.entries?.length || 0;
  const activeEntries = view.selectedEntryIds?.size || 0;
  const filteredOut = totalEntries - activeEntries;

  return `
    <div class="space-y-5 max-w-5xl mx-auto font-sans">
      
      <!-- 1. STATUS & KONTROLL-BAR -->
      <div class="panel p-4 space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-3">
          <div class="space-y-0.5">
            <div class="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
              <i data-lucide="filter" class="w-3.5 h-3.5 text-indigo-400"></i>
              <span>Filter-Einstellungen (Eindeutige Auswahl)</span>
            </div>
            <div class="text-[11px] text-[var(--text-muted)]">
              <strong class="text-indigo-400">☑️ Angecheckt</strong> = Bleibt im Testlauf enthalten &nbsp;|&nbsp; 
              <strong class="text-[var(--text-subtle)]">⬜ Ausgecheckt</strong> = Wird herausgefiltert
            </div>
          </div>

          <div class="flex items-center gap-2">
            <span class="badge ${activeEntries > 0 ? 'badge-indigo' : 'badge-rose'} text-xs px-2.5 py-1 font-mono">
              <strong>${activeEntries}</strong> / ${totalEntries} Requests aktiv
              ${filteredOut > 0 ? `<span class="opacity-75 ml-1">(${filteredOut} gefiltert)</span>` : ''}
            </span>
          </div>
        </div>

        <!-- 2. RESSOURCEN-TYPEN FILTER (ALLES CHECKED = BLEIBT DRIN) -->
        <div class="pt-3 border-t border-[var(--border-color)]">
          <div class="text-[11px] font-semibold text-[var(--text-main)] mb-2 flex items-center justify-between">
            <span>Ressourcen- & Inhaltstypen:</span>
            <span class="text-[10px] text-[var(--text-muted)] font-normal">Tipp: Für reine Lasttests genügen HTML & APIs</span>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
            
            <!-- HTML Dokumente -->
            <label class="flex items-center space-x-2 p-2 rounded border ${view.includeHtml ? 'bg-indigo-500/10 border-indigo-500 text-indigo-500' : 'bg-[var(--bg-subtle)] border-[var(--border-color)] text-[var(--text-muted)]'} cursor-pointer hover:border-indigo-500 transition">
              <input type="checkbox" id="chk-inc-html" class="rounded text-indigo-600 focus:ring-0 cursor-pointer" ${view.includeHtml ? 'checked' : ''}>
              <div class="min-w-0">
                <span class="text-xs font-semibold block text-[var(--text-main)] truncate">HTML</span>
                <span class="text-[9px] text-[var(--text-muted)] block truncate">Webseiten</span>
              </div>
            </label>

            <!-- APIs & JSON -->
            <label class="flex items-center space-x-2 p-2 rounded border ${view.includeApi ? 'bg-indigo-500/10 border-indigo-500 text-indigo-500' : 'bg-[var(--bg-subtle)] border-[var(--border-color)] text-[var(--text-muted)]'} cursor-pointer hover:border-indigo-500 transition">
              <input type="checkbox" id="chk-inc-api" class="rounded text-indigo-600 focus:ring-0 cursor-pointer" ${view.includeApi ? 'checked' : ''}>
              <div class="min-w-0">
                <span class="text-xs font-semibold block text-[var(--text-main)] truncate">APIs / XHR</span>
                <span class="text-[9px] text-[var(--text-muted)] block truncate">JSON, REST</span>
              </div>
            </label>

            <!-- Bilder -->
            <label class="flex items-center space-x-2 p-2 rounded border ${view.includeImages ? 'bg-indigo-500/10 border-indigo-500 text-indigo-500' : 'bg-[var(--bg-subtle)] border-[var(--border-color)] text-[var(--text-muted)]'} cursor-pointer hover:border-indigo-500 transition">
              <input type="checkbox" id="chk-inc-images" class="rounded text-indigo-600 focus:ring-0 cursor-pointer" ${view.includeImages ? 'checked' : ''}>
              <div class="min-w-0">
                <span class="text-xs font-semibold block ${view.includeImages ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'} truncate">Bilder</span>
                <span class="text-[9px] text-[var(--text-subtle)] block truncate">PNG, JPG, SVG</span>
              </div>
            </label>

            <!-- Fonts -->
            <label class="flex items-center space-x-2 p-2 rounded border ${view.includeFonts ? 'bg-indigo-500/10 border-indigo-500 text-indigo-500' : 'bg-[var(--bg-subtle)] border-[var(--border-color)] text-[var(--text-muted)]'} cursor-pointer hover:border-indigo-500 transition">
              <input type="checkbox" id="chk-inc-fonts" class="rounded text-indigo-600 focus:ring-0 cursor-pointer" ${view.includeFonts ? 'checked' : ''}>
              <div class="min-w-0">
                <span class="text-xs font-semibold block ${view.includeFonts ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'} truncate">Fonts</span>
                <span class="text-[9px] text-[var(--text-subtle)] block truncate">WOFF, WOFF2</span>
              </div>
            </label>

            <!-- Stylesheets -->
            <label class="flex items-center space-x-2 p-2 rounded border ${view.includeStyles ? 'bg-indigo-500/10 border-indigo-500 text-indigo-500' : 'bg-[var(--bg-subtle)] border-[var(--border-color)] text-[var(--text-muted)]'} cursor-pointer hover:border-indigo-500 transition">
              <input type="checkbox" id="chk-inc-styles" class="rounded text-indigo-600 focus:ring-0 cursor-pointer" ${view.includeStyles ? 'checked' : ''}>
              <div class="min-w-0">
                <span class="text-xs font-semibold block ${view.includeStyles ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'} truncate">CSS</span>
                <span class="text-[9px] text-[var(--text-subtle)] block truncate">Stylesheets</span>
              </div>
            </label>

            <!-- Medien / Sonstiges -->
            <label class="flex items-center space-x-2 p-2 rounded border ${view.includeMedia ? 'bg-indigo-500/10 border-indigo-500 text-indigo-500' : 'bg-[var(--bg-subtle)] border-[var(--border-color)] text-[var(--text-muted)]'} cursor-pointer hover:border-indigo-500 transition">
              <input type="checkbox" id="chk-inc-media" class="rounded text-indigo-600 focus:ring-0 cursor-pointer" ${view.includeMedia ? 'checked' : ''}>
              <div class="min-w-0">
                <span class="text-xs font-semibold block ${view.includeMedia ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'} truncate">Sonstige</span>
                <span class="text-[9px] text-[var(--text-subtle)] block truncate">Audio, Video</span>
              </div>
            </label>

          </div>
        </div>
      </div>

      <!-- 3. DOMAIN-FILTER LISTE -->
      <div class="panel overflow-hidden">
        <div class="panel-header px-4 py-3 flex items-center justify-between flex-wrap gap-2">
          <div>
            <span class="text-xs font-bold text-[var(--text-main)]">Aufgerufene Host-Domains (${domains.length}${q ? ` von ${allDomains.length}` : ''})</span>
            <span class="text-[11px] text-[var(--text-muted)] block mt-0.5">Hake Domains an, die im Testlauf verbleiben sollen.</span>
          </div>

          <div class="flex items-center space-x-2">
            <button id="btn-select-all-domains" class="btn btn-secondary btn-sm" title="Alle Domains einschließen">
              <i data-lucide="check-check" class="w-3.5 h-3.5"></i>
              <span>Alle an</span>
            </button>
            <button id="btn-deselect-trackers" class="btn btn-sm btn-secondary hover:border-rose-500 text-rose-400" title="Analytics & Werbedienste ausschließen">
              <i data-lucide="shield-alert" class="w-3.5 h-3.5"></i>
              <span>Tracker abwählen</span>
            </button>
            <button id="btn-only-primary-domain" class="btn btn-secondary btn-sm" title="Nur die Ziel-Hauptdomain behalten">
              <i data-lucide="crosshair" class="w-3.5 h-3.5"></i>
              <span>Nur Hauptdomain</span>
            </button>
          </div>
        </div>

        <div class="divide-y divide-[var(--border-color)] max-h-[480px] overflow-y-auto">
          ${domains.length === 0 ? `
            <div class="p-8 text-center text-[var(--text-muted)] text-xs">
              Keine Domains passend zu "${view.escape(q)}" gefunden.
            </div>
          ` : domains.map(d => {
            const isIncluded = !view.excludedDomains.has(d.domain);
            const kb = Math.round(d.total_bytes / 1024);

            return `
              <div class="px-4 py-2.5 flex items-center justify-between hover:bg-[var(--bg-hover)] transition ${isIncluded ? '' : 'opacity-60 bg-[var(--bg-subtle)]'}">
                <label class="flex items-center space-x-3 cursor-pointer select-none">
                  <input type="checkbox" class="domain-chk rounded text-indigo-600 focus:ring-0 cursor-pointer" data-domain="${view.escape(d.domain)}" ${isIncluded ? 'checked' : ''}>
                  <div>
                    <div class="text-xs font-mono font-medium ${isIncluded ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)] line-through'}">
                      ${view.escape(d.domain)}
                    </div>
                    <div class="flex items-center space-x-2 mt-0.5">
                      ${d.is_primary ? '<span class="badge badge-indigo">Hauptdomain</span>' : ''}
                      ${d.is_tracker ? '<span class="badge badge-rose">Tracker / Analytics</span>' : ''}
                      ${!isIncluded ? '<span class="badge badge-slate text-[10px]">Ausgeschlossen</span>' : '<span class="badge badge-emerald text-[10px]">Aktiv</span>'}
                    </div>
                  </div>
                </label>

                <div class="flex items-center space-x-4 text-xs font-mono text-[var(--text-muted)]">
                  <span>${d.count} Requests</span>
                  <span class="w-16 text-right">${kb > 0 ? kb + ' KB' : '< 1 KB'}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

    </div>
  `;
}

export function bindDomainsTabEvents(view) {
  if (!view.container) return;

  // Domain Checkboxen
  view.container.querySelectorAll('.domain-chk').forEach(chk => {
    chk.addEventListener('change', () => {
      const domain = chk.getAttribute('data-domain');
      if (chk.checked) {
        view.excludedDomains.delete(domain);
      } else {
        view.excludedDomains.add(domain);
      }
      view.recalculateSelectedEntries();
      view.render();
    });
  });

  // Alle Domains an
  view.container.querySelector('#btn-select-all-domains')?.addEventListener('click', () => {
    view.excludedDomains.clear();
    view.recalculateSelectedEntries();
    view.render();
  });

  // Tracker abwählen
  view.container.querySelector('#btn-deselect-trackers')?.addEventListener('click', () => {
    (view.analysis?.domains || []).forEach(d => {
      if (d.is_tracker) view.excludedDomains.add(d.domain);
    });
    view.recalculateSelectedEntries();
    view.render();
  });

  // Nur Hauptdomain
  view.container.querySelector('#btn-only-primary-domain')?.addEventListener('click', () => {
    const primary = view.analysis?.primary_domain;
    (view.analysis?.domains || []).forEach(d => {
      if (d.domain !== primary) view.excludedDomains.add(d.domain);
      else view.excludedDomains.delete(d.domain);
    });
    view.recalculateSelectedEntries();
    view.render();
  });

  // Ressourcen-Filter (Checked = Inkludieren)
  const bindResChk = (id, prop) => {
    const el = view.container.querySelector(id);
    if (el) {
      el.addEventListener('change', () => {
        view[prop] = el.checked;
        view.recalculateSelectedEntries();
        view.render();
      });
    }
  };

  bindResChk('#chk-inc-html', 'includeHtml');
  bindResChk('#chk-inc-api', 'includeApi');
  bindResChk('#chk-inc-images', 'includeImages');
  bindResChk('#chk-inc-fonts', 'includeFonts');
  bindResChk('#chk-inc-styles', 'includeStyles');
  bindResChk('#chk-inc-media', 'includeMedia');
}
