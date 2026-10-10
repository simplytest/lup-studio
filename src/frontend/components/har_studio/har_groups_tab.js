/**
 * har_groups_tab.js
 * Transaktions- & Schritt-Gruppierung (k6 group) Komponente für das HAR Studio.
 */

export function renderGroupsTab(view) {
  const q = (view.searchQuery || '').trim().toLowerCase();
  const allGroups = view.analysis?.groups || [];
  const groups = q ? allGroups.filter(g => (g.name || '').toLowerCase().includes(q)) : allGroups;

  return `
    <div class="space-y-4 max-w-5xl mx-auto">
      <div class="panel p-4">
        <div class="flex items-center justify-between">
          <div>
            <div class="text-xs font-bold text-[var(--text-main)] mb-0.5">Transaktions-Gruppierung (k6 group())</div>
            <div class="text-[11px] text-[var(--text-muted)]">
              Zusammengehörige Seitenaufrufe und API-Aufrufe werden in benannte k6 <code>group('...')</code> Blöcke gebündelt. Dies erzeugt separate Metriken im Grafana-Dashboard.
            </div>
          </div>
          <div class="text-xs font-mono text-[var(--text-muted)] shrink-0 ml-4">
            ${groups.length}${q ? ` von ${allGroups.length}` : ''} Gruppen
          </div>
        </div>
      </div>

      <div class="space-y-2.5">
        ${groups.length === 0 ? `
          <div class="panel p-8 text-center text-[var(--text-muted)] text-xs">
            Keine Gruppen passend zu "${view.escape(q)}" gefunden.
          </div>
        ` : groups.map((g, idx) => `
          <div class="panel p-3 flex items-center justify-between">
            <div class="flex items-center space-x-3 flex-1 min-w-0 mr-4">
              <span class="w-6 text-center text-xs font-bold text-indigo-400 font-mono shrink-0">#${idx + 1}</span>
              <input type="text" class="field group-name-input max-w-[500px]" value="${view.escape(g.name)}" data-group-id="${g.id}">
            </div>
            <div class="text-xs font-mono text-[var(--text-muted)] shrink-0">
              <span>${g.entry_ids.length} Aufrufe</span>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

export function bindGroupsTabEvents(view) {
  if (!view.container) return;

  view.container.querySelectorAll('.group-name-input').forEach(input => {
    input.addEventListener('input', () => {
      const gid = input.getAttribute('data-group-id');
      const grp = (view.analysis?.groups || []).find(g => g.id === gid);
      if (grp) grp.name = input.value;
    });
  });
}
