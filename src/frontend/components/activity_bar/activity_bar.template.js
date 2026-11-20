/**
 * activity_bar.template.js
 * Reine Template-Funktionen für die Activity Bar (ganz links).
 * Strikte Clean-Code-Trennung: Reines HTML, keine DOM-Zugriffe, keine Event-Listener.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderActivityBarTemplate({
  items = [],
  activeView = 'explorer',
  currentUser = null
}) {
  const userTitle = currentUser 
    ? `${currentUser.name} (${currentUser.email})` 
    : 'Nicht angemeldet - Klicken zum Anmelden / Registrieren';

  const userInitial = currentUser && currentUser.name 
    ? currentUser.name.charAt(0).toUpperCase() 
    : null;

  const renderItem = (item) => `
    <div class="activity-icon-btn ${activeView === item.id ? 'is-active active' : ''}" 
         data-view="${item.id}" 
         title="${escapeHtml(item.title)}">
      <i data-lucide="${item.icon}" class="w-5 h-5"></i>
      ${item.badge && item.badge > 0 ? `
        <span class="activity-badge">${item.badge}</span>
      ` : ''}
    </div>
  `;

  const topItems = items.filter(item => (item.group || 'work') !== 'system');
  const systemItems = items.filter(item => (item.group || 'work') === 'system');

  let topHtml = '';
  let lastGroup = null;
  topItems.forEach(item => {
    const group = item.group || 'work';
    if (lastGroup !== null && group !== lastGroup) {
      topHtml += '<div class="activity-group-sep"></div>';
    }
    lastGroup = group;
    topHtml += renderItem(item);
  });

  return `
    <div class="w-12 bg-[var(--vscode-activitybar)] border-r border-[var(--border-color)] flex flex-col justify-between items-center py-2 h-full select-none shrink-0 z-20">
      <!-- Obere Icon-Gruppe (Arbeiten · Test-Betrieb · Verwaltung) -->
      <div class="flex flex-col items-center space-y-1 w-full" id="activity-top-icons">
        ${topHtml}
      </div>

      <!-- Untere Icon-Gruppe (System & Benutzerprofil) -->
      <div class="flex flex-col items-center space-y-1 w-full border-t border-[var(--border-color)]/60 pt-2">
        ${systemItems.map(renderItem).join('')}
        <div class="activity-icon-btn relative cursor-pointer" id="btn-profile" title="${escapeHtml(userTitle)}">
          ${userInitial ? `
            <div class="w-6 h-6 rounded-full tone-primary-solid text-white font-bold flex items-center justify-center text-[11px] shadow-sm">
              ${escapeHtml(userInitial)}
            </div>
            <span class="absolute bottom-0 right-1 w-2 h-2 rounded-full tone-success-solid border border-[var(--vscode-activitybar)]"></span>
          ` : `
            <i data-lucide="user" class="w-5 h-5 text-[var(--text-muted)] hover:text-[var(--text-main)]"></i>
          `}
        </div>
      </div>
    </div>
  `;
}
