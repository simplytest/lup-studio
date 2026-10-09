/**
 * har_domains_tab.js
 * Domain- & Asset-Filter Komponente für das HAR Studio.
 */
export function renderDomainsTab(view) {
  const q = (view.searchQuery || '').trim().toLowerCase();
  const allDomains = view.analysis?.domains || [];
  const domains = q ? allDomains.filter(d => d.domain.toLowerCase().includes(q)) : allDomains;

  return `
    <div class="space-y-5 max-w-5xl mx-auto">
      <!-- ASSET FILTER SCHALTER -->
      <div class="border border-[#222227] rounded-xl p-4 bg-[#141419] space-y-3 shadow-sm">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div>
            <div class="text-xs font-bold text-slate-200">Asset- & Medien-Filter</div>
            <div class="text-[11px] text-slate-400">Statische Browser-Ressourcen für API- und reine Performance-Tests ausschließen.</div>
          </div>
          <div class="flex items-center space-x-2">
            <button id="btn-select-all-domains" class="btn btn-secondary btn-sm">Alle Domains</button>
            <button id="btn-deselect-trackers" class="btn btn-warning btn-sm">Tracker abwählen</button>
            <button id="btn-only-primary-domain" class="btn btn-secondary btn-sm">Nur Hauptdomain</button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[#1e1e24]">
          <label class="flex items-center space-x-2.5 p-2.5 rounded-lg bg-[#0e0e12] border border-[#222227] cursor-pointer hover:border-slate-600 transition">
            <input type="checkbox" id="chk-filter-images" class="rounded text-indigo-600 focus:ring-0 cursor-pointer" ${view.filterImages ? 'checked' : ''}>
            <div class="text-xs">
              <span class="font-bold text-slate-300">Bilder filtern</span>
              <span class="text-slate-500 block text-[10px]">PNG, JPG, SVG, WebP, GIF</span>
            </div>
          </label>

          <label class="flex items-center space-x-2.5 p-2.5 rounded-lg bg-[#0e0e12] border border-[#222227] cursor-pointer hover:border-slate-600 transition">
            <input type="checkbox" id="chk-filter-fonts" class="rounded text-indigo-600 focus:ring-0 cursor-pointer" ${view.filterFonts ? 'checked' : ''}>
            <div class="text-xs">
              <span class="font-bold text-slate-300">Schriften filtern</span>
              <span class="text-slate-500 block text-[10px]">WOFF, WOFF2, TTF</span>
            </div>
          </label>

          <label class="flex items-center space-x-2.5 p-2.5 rounded-lg bg-[#0e0e12] border border-[#222227] cursor-pointer hover:border-slate-600 transition">
            <input type="checkbox" id="chk-filter-styles" class="rounded text-indigo-600 focus:ring-0 cursor-pointer" ${view.filterStyles ? 'checked' : ''}>
            <div class="text-xs">
              <span class="font-bold text-slate-300">CSS Stylesheets filtern</span>
              <span class="text-slate-500 block text-[10px]">.css Dateien</span>
            </div>
          </label>
        </div>
      </div>

      <!-- DOMAINS LISTE -->
      <div class="border border-[#222227] rounded-xl overflow-hidden bg-[#121217] shadow-sm">
        <div class="px-4 py-2.5 bg-[#16161c] border-b border-[#222227] text-xs font-bold text-slate-300 flex items-center justify-between">
          <span>Aufgerufene Host-Domains (${domains.length}${q ? ` von ${allDomains.length}` : ''})</span>
          <span class="text-[11px] text-slate-400 font-normal">Deaktiviere Domains, um sie komplett aus dem Test auszuschließen</span>
        </div>

        <div class="divide-y divide-[#1e1e24] max-h-[460px] overflow-y-auto">
          ${domains.length === 0 ? `
            <div class="p-8 text-center text-slate-400 text-xs">
              Keine Domains passend zu "${view.escape(q)}" gefunden.
            </div>
          ` : domains.map(d => {
            const isExcluded = view.excludedDomains.has(d.domain);
            const kb = Math.round(d.total_bytes / 1024);

            return `
              <div class="px-4 py-2.5 flex items-center justify-between hover:bg-[#16161d] transition">
                <label class="flex items-center space-x-3 cursor-pointer">
                  <input type="checkbox" class="domain-chk rounded text-indigo-600 focus:ring-0 cursor-pointer" data-domain="${view.escape(d.domain)}" ${!isExcluded ? 'checked' : ''}>
                  <div>
                    <div class="text-xs font-mono font-medium ${isExcluded ? 'text-slate-500 line-through' : 'text-slate-200'}">
                      ${view.escape(d.domain)}
                    </div>
                    <div class="flex items-center space-x-2 mt-0.5">
                      ${d.is_primary ? '<span class="badge badge-indigo">Hauptdomain</span>' : ''}
                      ${d.is_tracker ? '<span class="badge badge-rose">Tracker / Analytics</span>' : ''}
                    </div>
                  </div>
                </label>

                <div class="flex items-center space-x-4 text-xs font-mono text-slate-400">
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

  view.container.querySelector('#btn-select-all-domains')?.addEventListener('click', () => {
    view.excludedDomains.clear();
    view.recalculateSelectedEntries();
    view.render();
  });

  view.container.querySelector('#btn-deselect-trackers')?.addEventListener('click', () => {
    (view.analysis?.domains || []).forEach(d => {
      if (d.is_tracker) view.excludedDomains.add(d.domain);
    });
    view.recalculateSelectedEntries();
    view.render();
  });

  view.container.querySelector('#btn-only-primary-domain')?.addEventListener('click', () => {
    const primary = view.analysis?.primary_domain;
    (view.analysis?.domains || []).forEach(d => {
      if (d.domain !== primary) view.excludedDomains.add(d.domain);
      else view.excludedDomains.delete(d.domain);
    });
    view.recalculateSelectedEntries();
    view.render();
  });

  const chkImg = view.container.querySelector('#chk-filter-images');
  if (chkImg) {
    chkImg.addEventListener('change', () => {
      view.filterImages = chkImg.checked;
      view.recalculateSelectedEntries();
      view.render();
    });
  }

  const chkFonts = view.container.querySelector('#chk-filter-fonts');
  if (chkFonts) {
    chkFonts.addEventListener('change', () => {
      view.filterFonts = chkFonts.checked;
      view.recalculateSelectedEntries();
      view.render();
    });
  }

  const chkStyles = view.container.querySelector('#chk-filter-styles');
  if (chkStyles) {
    chkStyles.addEventListener('change', () => {
      view.filterStyles = chkStyles.checked;
      view.recalculateSelectedEntries();
      view.render();
    });
  }
}
