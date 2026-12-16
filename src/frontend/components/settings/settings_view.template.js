/**
 * settings_view.template.js
 * Pure HTML Templates für den Konfigurationsbereich (SettingsView).
 * Strikte Clean-Code-Trennung: Reines Markup mit escapeHtml, keinerlei DOM-Zugriff oder Event-Listener.
 */

import { escapeHtml } from '../../utils/html.js';
import { CORRELATION_VENDORS } from '@shared/flow/correlate/correlation_rules_catalog.js';

/**
 * Linker Sidebar Tree View für Kategorien
 */
export function renderSettingsSidebarTemplate({ activeCategory, userCount, sessionCount, correlationRuleCount, collapsedCategories = {} }) {
  const isSecurityCollapsed = !!collapsedCategories['security'];
  const isSystemCollapsed = !!collapsedCategories['system'];
  const isInfraCollapsed = !!collapsedCategories['infra'];
  const isAiCollapsed = !!collapsedCategories['ai'];

  return `
    <div class="h-full flex flex-col bg-[var(--bg-subtle)] select-none text-xs border-r border-[var(--border-color)]">
      <!-- SIDEBAR HEADER (farblich neutral, etwas dunkler gemäß AGENTS.md Rule 4.1) -->
      <div class="h-9 px-3.5 flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-darkest)] shrink-0">
        <div class="flex items-center space-x-2">
          <i data-lucide="settings" class="w-4 h-4 tone-neutral-fg"></i>
          <span class="font-bold text-[var(--text-main)] uppercase tracking-wider text-[11px]">Einstellungen</span>
        </div>
        <button id="btn-settings-refresh-sidebar" class="btn btn-icon p-1 hover:text-[var(--text-main)] text-[var(--text-muted)]" title="Neu laden">
          <i data-lucide="rotate-cw" class="w-3.5 h-3.5"></i>
        </button>
      </div>

      <!-- KATEGORIEN-BAUM -->
      <div class="flex-1 overflow-y-auto p-2 space-y-3">
        <!-- 1. GRUPPE: BENUTZER & KONTEN -->
        <div class="tree-group">
          <div class="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer tree-group-toggle" data-group="security">
            <span class="flex items-center gap-1.5">
              <i data-lucide="${isSecurityCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3 h-3"></i>
              Benutzer &amp; Konten
            </span>
          </div>

          <div class="space-y-0.5 mt-0.5 pl-1 ${isSecurityCollapsed ? 'hidden' : ''}">
            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'users' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="users">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="users" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'users' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">Benutzerverwaltung</span>
              </div>
              ${userCount !== undefined ? `<span class="badge badge-indigo text-[10px] px-1.5 py-0 rounded-full font-mono shrink-0">${userCount}</span>` : ''}
            </button>

            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'profile' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="profile">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="user-check" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'profile' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">Mein Profil &amp; Konto</span>
              </div>
            </button>

            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'sessions' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="sessions">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="shield-check" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'sessions' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">Aktive Sitzungen</span>
              </div>
              ${sessionCount !== undefined ? `<span class="badge badge-slate text-[10px] px-1.5 py-0 rounded-full font-mono shrink-0">${sessionCount}</span>` : ''}
            </button>
          </div>
        </div>

        <!-- 2. GRUPPE: SYSTEM & STUDIO -->
        <div class="tree-group">
          <div class="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer tree-group-toggle" data-group="system">
            <span class="flex items-center gap-1.5">
              <i data-lucide="${isSystemCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3 h-3"></i>
              System &amp; Studio
            </span>
          </div>

          <div class="space-y-0.5 mt-0.5 pl-1 ${isSystemCollapsed ? 'hidden' : ''}">
            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'appearance' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="appearance">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="palette" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'appearance' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">Design &amp; Theme</span>
              </div>
            </button>

            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'engines' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="engines">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="cpu" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'engines' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">Lasttest-Engines</span>
              </div>
            </button>

            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'recording' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="recording">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="video" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'recording' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">HAR &amp; Aufzeichnung</span>
              </div>
            </button>
          </div>
        </div>

        <!-- 3. GRUPPE: INFRASTRUKTUR & DIENSTE -->
        <div class="tree-group">
          <div class="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer tree-group-toggle" data-group="infra">
            <span class="flex items-center gap-1.5">
              <i data-lucide="${isInfraCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3 h-3"></i>
              Infrastruktur &amp; Cluster
            </span>
          </div>

          <div class="space-y-0.5 mt-0.5 pl-1 ${isInfraCollapsed ? 'hidden' : ''}">
            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'infrastructure' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="infrastructure">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="server" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'infrastructure' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">Dienste &amp; Cluster</span>
              </div>
            </button>
          </div>
        </div>

        <!-- 4. GRUPPE: KI & AUTOMATION (LLM-PROVIDER, HAR FILTER, KORRELATION) -->
        <div class="tree-group">
          <div class="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer tree-group-toggle" data-group="ai">
            <span class="flex items-center gap-1.5">
              <i data-lucide="${isAiCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3 h-3"></i>
              KI &amp; Automation
            </span>
          </div>

          <div class="space-y-0.5 mt-0.5 pl-1 ${isAiCollapsed ? 'hidden' : ''}">
            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'llm' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="llm">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="bot" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'llm' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">KI &amp; LLM (Provider)</span>
              </div>
            </button>

            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'har_filters' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="har_filters">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="filter" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'har_filters' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">HAR Auto-Filter &amp; Cleaning</span>
              </div>
            </button>

            <button class="settings-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${activeCategory === 'correlation_rules' ? 'tone-primary-bg-strong tone-primary-fg font-semibold' : 'text-[var(--text-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]'}" data-category="correlation_rules">
              <div class="flex items-center space-x-2 truncate">
                <i data-lucide="git-compare" class="w-3.5 h-3.5 shrink-0 ${activeCategory === 'correlation_rules' ? 'tone-primary-fg' : 'tone-neutral-fg'}"></i>
                <span class="truncate">Korrelations-Regeln (Katalog)</span>
              </div>
              ${correlationRuleCount !== undefined ? `<span class="badge badge-indigo text-[10px] px-1.5 py-0 rounded-full font-mono shrink-0">${correlationRuleCount}</span>` : ''}
            </button>
          </div>
        </div>
      </div>

      <!-- FOOTER INFO -->
      <div class="p-3 border-t border-[var(--border-color)] text-[10px] text-[var(--text-muted)] bg-[var(--bg-darkest)]">
        <div class="flex items-center justify-between">
          <span>luprunner Studio</span>
          <span class="font-mono">v2.0.0</span>
        </div>
      </div>
    </div>
  `;
}

/**
 * Äußeres Layout des Arbeitsbereichs: Editor (Mitte) plus optionaler Inspector (rechts).
 * Haupt- und Inspector-Markup sind absichtlich bereits gerenderte HTML-Strings und werden
 * daher nicht erneut escaped (kein escapeHtml).
 */
export function renderSettingsLayoutTemplate({
  mainMarkup = '',
  inspectorMarkup = '',
  isInspectorOpen = false,
  inspectorWidth = 280
}) {
  return `
    <div class="h-full flex overflow-hidden">
      <div class="flex-1 flex flex-col min-w-0 overflow-hidden">
        ${mainMarkup}
      </div>
      ${isInspectorOpen ? `
        <div id="settings-inspector-splitter" class="w-1 cursor-col-resize hover-tone-primary-bg-strong transition-colors shrink-0 bg-[var(--border-color)]"></div>
        <div id="settings-inspector-panel" class="shrink-0 overflow-hidden" style="width: ${escapeHtml(inspectorWidth)}px;">
          ${inspectorMarkup}
        </div>
      ` : ''}
    </div>
  `;
}

/**
 * Haupt-Arbeitsbereich (Mitte) mit Editor für die jeweils ausgewählte Kategorie
 */
export function renderSettingsMainTemplate({ activeCategory, state, currentUser }) {
  const titles = {
    users: 'Benutzerverwaltung (User Management)',
    profile: 'Mein Benutzerprofil & Konto',
    sessions: 'Aktive Anmeldungen & Sitzungen',
    appearance: 'Erscheinungsbild, Theme & Baum-Navigation',
    engines: 'Lasttest-Engines (k6 & Apache JMeter)',
    recording: 'Browser-Aufzeichnung & HAR Studio',
    infrastructure: 'Infrastruktur & Cluster-Dienste',
    llm: 'KI & LLM (Provider-Auswahl)',
    har_filters: 'HAR Auto-Filter & Bereinigungsregeln',
    correlation_rules: 'Korrelations-Regeln (Microsoft, Oracle, SAP & Eigene Regeln)'
  };

  const breadcrumbs = {
    users: 'Benutzer &amp; Konten &gt; Benutzerverwaltung',
    profile: 'Benutzer &amp; Konten &gt; Mein Profil',
    sessions: 'Benutzer &amp; Konten &gt; Aktive Sitzungen',
    appearance: 'System &amp; Studio &gt; Design &amp; Theme',
    engines: 'System &amp; Studio &gt; Lasttest-Engines',
    recording: 'System &amp; Studio &gt; HAR &amp; Aufzeichnung',
    infrastructure: 'Infrastruktur &amp; Cluster &gt; Dienste',
    llm: 'KI &amp; Automation &gt; LLM-Provider',
    har_filters: 'KI &amp; Automation &gt; HAR Auto-Filter',
    correlation_rules: 'KI &amp; Automation &gt; Korrelations-Regeln'
  };

  return `
    <div class="h-full flex flex-col bg-[var(--bg-main)] text-[var(--text-main)] select-none overflow-hidden">
      <!-- HEADER MITTE (Farblich neutral, etwas dunkler gemäß AGENTS.md Rule 4.1) -->
      <div class="h-10 px-4 flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-darkest)] shrink-0">
        <div class="flex items-center space-x-3">
          <div class="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-semibold">
            ${breadcrumbs[activeCategory] || 'Einstellungen'}
          </div>
          <span class="tone-neutral-fg-subtle">/</span>
          <h2 class="text-xs font-bold text-[var(--text-main)]">${escapeHtml(titles[activeCategory] || 'Konfiguration')}</h2>
        </div>

        <div class="flex items-center space-x-2">
          ${activeCategory === 'users' ? `
            <button id="btn-create-user-open" class="btn btn-primary btn-sm flex items-center space-x-1.5 py-1 px-2.5">
              <i data-lucide="user-plus" class="w-3.5 h-3.5"></i>
              <span>Benutzer anlegen</span>
            </button>
          ` : ''}

          <button id="btn-toggle-settings-inspector" class="btn btn-icon p-1 hover:text-[var(--text-main)] text-[var(--text-muted)]" title="Details / Hilfe ein-/ausklappen">
            <i data-lucide="${state.isInspectorOpen ? 'panel-right-close' : 'panel-right-open'}" class="w-4 h-4"></i>
          </button>
        </div>
      </div>

      <!-- NOTIFICATION / STATUS BANNER -->
      ${state.notification ? `
        <div class="shrink-0 mx-4 mt-3 p-2.5 rounded border text-xs flex items-center justify-between ${
          state.notification.type === 'success' 
            ? 'tone-success-bg tone-success-bd tone-success-fg' 
            : 'tone-danger-bg tone-danger-bd tone-danger-fg'
        }">
          <div class="flex items-center space-x-2">
            <i data-lucide="${state.notification.type === 'success' ? 'check-circle' : 'alert-triangle'}" class="w-4 h-4"></i>
            <span>${escapeHtml(state.notification.text)}</span>
          </div>
          <button id="btn-dismiss-settings-notice" class="btn btn-icon p-0.5 hover:opacity-100 opacity-60">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      ` : ''}

      <!-- EDITOR-INHALT -->
      <div class="flex-1 overflow-y-auto p-4">
        ${renderCategoryEditor(activeCategory, state, currentUser)}
      </div>
    </div>
  `;
}

/**
 * Verteiler für den jeweiligen Editor
 */
function renderCategoryEditor(category, state, currentUser) {
  switch (category) {
    case 'users':
      return renderUsersEditor(state);
    case 'profile':
      return renderProfileEditor(state, currentUser);
    case 'sessions':
      return renderSessionsEditor(state);
    case 'appearance':
      return renderAppearanceEditor(state);
    case 'engines':
      return renderEnginesEditor(state);
    case 'recording':
      return renderRecordingEditor(state);
    case 'infrastructure':
      return renderInfrastructureEditor(state);
    case 'llm':
      return renderLlmEditor(state);
    case 'har_filters':
      return renderHarFiltersEditor(state);
    case 'correlation_rules':
      return renderCorrelationRulesEditor(state);
    default:
      return renderUsersEditor(state);
  }
}

/**
 * 1. BENUTZERVERWALTUNG (USER MANAGEMENT) EDITOR
 */
export function renderUsersEditor(state) {
  const users = state.users || [];
  const searchQuery = (state.searchQuery || '').toLowerCase().trim();
  const filteredUsers = users.filter(u => 
    !searchQuery || 
    (u.name && u.name.toLowerCase().includes(searchQuery)) || 
    (u.email && u.email.toLowerCase().includes(searchQuery))
  );

  return `
    <div class="space-y-4 max-w-5xl">
      <!-- BENUTZER-FORMULAR (Inline zum Erstellen oder Bearbeiten) -->
      ${state.isCreatingUser || state.editingUser ? renderUserForm(state) : ''}

      <!-- TOP TOOLBAR & FILTER -->
      <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)]">
        <div class="relative flex-1 min-w-[240px]">
          <i data-lucide="search" class="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--text-muted)]"></i>
          <input 
            type="text" 
            id="input-user-search" 
            placeholder="Benutzer nach Name oder E-Mail filtern..." 
            value="${escapeHtml(state.searchQuery || '')}" 
            class="field pl-8 text-xs w-full"
          >
        </div>

        <div class="flex items-center space-x-2">
          <span class="text-xs text-[var(--text-muted)] font-mono">${filteredUsers.length} von ${users.length} Benutzer(n)</span>
          <button id="btn-refresh-users-list" class="btn btn-secondary btn-sm flex items-center space-x-1.5 py-1 px-2.5" title="Liste aktualisieren">
            <i data-lucide="rotate-cw" class="w-3.5 h-3.5"></i>
            <span>Neu laden</span>
          </button>
        </div>
      </div>

      <!-- BENUTZER-TABELLE -->
      <div class="rounded-lg border border-[var(--border-color)] overflow-hidden bg-[var(--bg-card)] shadow-sm">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="border-b border-[var(--border-color)] bg-[var(--bg-darkest)] text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
              <th class="py-2.5 px-3.5">Benutzer</th>
              <th class="py-2.5 px-3.5">E-Mail</th>
              <th class="py-2.5 px-3.5">Lokaler Workspace</th>
              <th class="py-2.5 px-3.5 text-center">Sitzungen</th>
              <th class="py-2.5 px-3.5 text-center">Projekte</th>
              <th class="py-2.5 px-3.5">Erstellt am</th>
              <th class="py-2.5 px-3.5 text-right">Aktionen</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border-color)]">
            ${filteredUsers.length === 0 ? `
              <tr>
                <td colspan="7" class="py-8 text-center text-[var(--text-muted)]">
                  <div class="flex flex-col items-center justify-center space-y-2">
                    <i data-lucide="users" class="w-8 h-8 opacity-40"></i>
                    <span>Keine Benutzer gefunden.</span>
                  </div>
                </td>
              </tr>
            ` : filteredUsers.map(user => {
              const initials = (user.name || 'User')
                .split(' ')
                .map(n => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase();
              
              const isCurrentUser = state.currentUser && state.currentUser.id === user.id;

              return `
                <tr class="hover:bg-[var(--bg-hover)] transition group">
                  <td class="py-2.5 px-3.5">
                    <div class="flex items-center space-x-2.5">
                      <div class="w-7 h-7 rounded-full tone-primary-bg-strong tone-primary-fg flex items-center justify-center font-bold text-[11px] border tone-primary-bd shrink-0">
                        ${escapeHtml(initials)}
                      </div>
                      <div class="min-w-0">
                        <div class="font-semibold text-[var(--text-main)] flex items-center gap-1.5">
                          <span class="truncate">${escapeHtml(user.name)}</span>
                          ${isCurrentUser ? '<span class="badge badge-indigo text-[9px] py-0 px-1 font-mono">Ich</span>' : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td class="py-2.5 px-3.5 text-[var(--text-subtle)] font-mono text-[11px]">
                    ${escapeHtml(user.email)}
                  </td>
                  <td class="py-2.5 px-3.5 font-mono text-[11px] text-[var(--text-subtle)] truncate max-w-[220px]" title="${escapeHtml(user.local_workspace_path)}">
                    ${escapeHtml(user.local_workspace_path || '-')}
                  </td>
                  <td class="py-2.5 px-3.5 text-center">
                    <span class="badge ${user.session_count > 0 ? 'badge-emerald' : 'badge-slate'} text-[10px] font-mono px-1.5 py-0">
                      ${user.session_count}
                    </span>
                  </td>
                  <td class="py-2.5 px-3.5 text-center font-mono text-[11px]">
                    ${user.project_count || 0}
                  </td>
                  <td class="py-2.5 px-3.5 text-[var(--text-muted)] text-[11px]">
                    ${user.created_at ? new Date(user.created_at).toLocaleDateString('de-DE') : '-'}
                  </td>
                  <td class="py-2.5 px-3.5 text-right">
                    <div class="flex items-center justify-end space-x-1">
                      <button class="btn btn-icon p-1 hover-tone-primary-fg btn-edit-user" data-user-id="${escapeHtml(user.id)}" title="Benutzer bearbeiten">
                        <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                      </button>
                      <button class="btn btn-icon p-1 hover-tone-warning-fg btn-reset-password" data-user-id="${escapeHtml(user.id)}" title="Passwort neu setzen">
                        <i data-lucide="key" class="w-3.5 h-3.5"></i>
                      </button>
                      <button class="btn btn-icon p-1 hover-tone-danger-fg btn-delete-user" data-user-id="${escapeHtml(user.id)}" data-user-name="${escapeHtml(user.name)}" ${isCurrentUser ? 'disabled opacity-30 cursor-not-allowed' : ''} title="${isCurrentUser ? 'Eigenes Konto kann nicht gelöscht werden' : 'Benutzer löschen'}">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/**
 * Inline-Formular zum Erstellen oder Bearbeiten eines Benutzers
 */
function renderUserForm(state) {
  const isEdit = !!state.editingUser;
  const formData = state.userFormData || {};

  return `
    <div class="p-4 rounded-lg border tone-primary-bd tone-primary-bg space-y-4 mb-4">
      <div class="flex items-center justify-between border-b tone-primary-bd pb-2">
        <div class="flex items-center space-x-2">
          <i data-lucide="${isEdit ? 'user-cog' : 'user-plus'}" class="w-4 h-4 tone-primary-fg"></i>
          <span class="font-bold text-xs text-[var(--text-main)]">
            ${isEdit ? `Benutzer bearbeiten: ${escapeHtml(state.editingUser.name)}` : 'Neuen Benutzer anlegen'}
          </span>
        </div>
        <button id="btn-cancel-user-form" class="btn btn-icon p-1 hover:text-[var(--text-main)] text-[var(--text-muted)]" title="Abbrechen">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div>
          <label class="block mb-1 font-medium text-[var(--text-subtle)]">Vollständiger Name *</label>
          <input type="text" id="input-form-name" value="${escapeHtml(formData.name || '')}" placeholder="z. B. Alexey Ziganow" class="field w-full">
        </div>

        <div>
          <label class="block mb-1 font-medium text-[var(--text-subtle)]">E-Mail-Adresse *</label>
          <input type="email" id="input-form-email" value="${escapeHtml(formData.email || '')}" placeholder="z. B. alexey@beispiel.de" class="field w-full">
        </div>

        <div>
          <label class="block mb-1 font-medium text-[var(--text-subtle)]">
            ${isEdit ? 'Neues Passwort (leer lassen für unverändert)' : 'Passwort * (mindestens 6 Zeichen)'}
          </label>
          <input type="password" id="input-form-password" value="${escapeHtml(formData.password || '')}" placeholder="••••••••" class="field w-full">
        </div>

        <div>
          <label class="block mb-1 font-medium text-[var(--text-subtle)]">Lokaler Workspace-Basispfad</label>
          <input type="text" id="input-form-workspace" value="${escapeHtml(formData.local_workspace_path || '')}" placeholder="Standard: ~/.luprunner/workspaces" class="field font-mono text-[11px] w-full">
          <span class="text-[10px] text-[var(--text-muted)] block mt-0.5">Verzeichnis für lokale Git-Repositories des Benutzers.</span>
        </div>
      </div>

      <div class="flex items-center justify-end space-x-2 pt-2 border-t tone-primary-bd">
        <button id="btn-cancel-user-form-bottom" class="btn btn-secondary btn-sm py-1.5 px-3">
          Abbrechen
        </button>
        <button id="btn-save-user-form" class="btn btn-primary btn-sm py-1.5 px-4 flex items-center space-x-1.5">
          <i data-lucide="check" class="w-3.5 h-3.5"></i>
          <span>${isEdit ? 'Änderungen speichern' : 'Benutzer erstellen'}</span>
        </button>
      </div>
    </div>
  `;
}

/**
 * 2. PROFIL-EDITOR
 */
export function renderProfileEditor(state, currentUser) {
  const p = state.profileFormData || {
    name: currentUser?.name || '',
    email: currentUser?.email || '',
    local_workspace_path: currentUser?.local_workspace_path || '~/.luprunner/workspaces'
  };

  return `
    <div class="max-w-2xl space-y-6">
      <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <div class="flex items-center space-x-2 border-b border-[var(--border-color)] pb-3">
          <i data-lucide="user" class="w-4 h-4 tone-primary-fg"></i>
          <h3 class="font-bold text-xs text-[var(--text-main)]">Persönliche Stammdaten</h3>
        </div>

        <div class="space-y-3 text-xs">
          <div>
            <label class="block mb-1 font-medium text-[var(--text-subtle)]">Benutzername</label>
            <input type="text" id="input-profile-name" value="${escapeHtml(p.name)}" class="field w-full">
          </div>

          <div>
            <label class="block mb-1 font-medium text-[var(--text-subtle)]">E-Mail-Adresse</label>
            <input type="email" id="input-profile-email" value="${escapeHtml(p.email)}" class="field w-full" disabled title="E-Mail-Adresse kann in der Benutzerverwaltung geändert werden">
          </div>

          <div>
            <label class="block mb-1 font-medium text-[var(--text-subtle)]">Standard Workspace-Pfad</label>
            <input type="text" id="input-profile-workspace" value="${escapeHtml(p.local_workspace_path)}" class="field font-mono text-[11px] w-full">
            <span class="text-[10px] text-[var(--text-muted)] block mt-0.5">Speicherort für Ihre geklonten Git-Repositories auf diesem Rechner.</span>
          </div>

          <div class="pt-2">
            <button id="btn-save-profile-data" class="btn btn-primary btn-sm py-1.5 px-3 flex items-center space-x-1.5">
              <i data-lucide="save" class="w-3.5 h-3.5"></i>
              <span>Profil speichern</span>
            </button>
          </div>
        </div>
      </div>

      <!-- PASSWORT ÄNDERN -->
      <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <div class="flex items-center space-x-2 border-b border-[var(--border-color)] pb-3">
          <i data-lucide="key" class="w-4 h-4 tone-warning-fg"></i>
          <h3 class="font-bold text-xs text-[var(--text-main)]">Passwort ändern</h3>
        </div>

        <div class="space-y-3 text-xs">
          <div>
            <label class="block mb-1 font-medium text-[var(--text-subtle)]">Neues Passwort (mindestens 6 Zeichen)</label>
            <input type="password" id="input-profile-new-password" placeholder="••••••••" class="field w-full">
          </div>

          <div>
            <label class="block mb-1 font-medium text-[var(--text-subtle)]">Neues Passwort wiederholen</label>
            <input type="password" id="input-profile-confirm-password" placeholder="••••••••" class="field w-full">
          </div>

          <div class="pt-2">
            <button id="btn-save-profile-password" class="btn btn-secondary btn-sm py-1.5 px-3 flex items-center space-x-1.5">
              <i data-lucide="lock" class="w-3.5 h-3.5"></i>
              <span>Neues Passwort setzen</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 3. AKTIVE SITZUNGEN (SESSIONS) EDITOR
 */
export function renderSessionsEditor(state) {
  const sessions = state.sessions || [];

  return `
    <div class="max-w-4xl space-y-4">
      <div class="flex items-center justify-between p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)]">
        <div>
          <h3 class="font-bold text-xs text-[var(--text-main)]">Verbundene Sitzungen</h3>
          <span class="text-[11px] text-[var(--text-muted)]">Hier sehen Sie alle aktuell aktiven Anmeldungen und Rechner im Cluster.</span>
        </div>
        <button id="btn-refresh-sessions" class="btn btn-secondary btn-sm flex items-center space-x-1.5 py-1 px-2.5">
          <i data-lucide="rotate-cw" class="w-3.5 h-3.5"></i>
          <span>Aktualisieren</span>
        </button>
      </div>

      <div class="rounded-lg border border-[var(--border-color)] overflow-hidden bg-[var(--bg-card)] shadow-sm">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="border-b border-[var(--border-color)] bg-[var(--bg-darkest)] text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
              <th class="py-2.5 px-3.5">Benutzer</th>
              <th class="py-2.5 px-3.5">Gerät / Browser / IP</th>
              <th class="py-2.5 px-3.5">Angemeldet am</th>
              <th class="py-2.5 px-3.5">Letzte Aktivität</th>
              <th class="py-2.5 px-3.5 text-right">Aktion</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border-color)]">
            ${sessions.length === 0 ? `
              <tr>
                <td colspan="5" class="py-8 text-center text-[var(--text-muted)]">
                  Keine aktiven Sitzungen registriert.
                </td>
              </tr>
            ` : sessions.map(s => `
              <tr class="hover:bg-[var(--bg-hover)] transition">
                <td class="py-2.5 px-3.5">
                  <div class="font-semibold text-[var(--text-main)]">${escapeHtml(s.user_name || 'Unbekannt')}</div>
                  <div class="text-[10px] text-[var(--text-muted)] font-mono">${escapeHtml(s.user_email || '')}</div>
                </td>
                <td class="py-2.5 px-3.5 font-mono text-[11px] text-[var(--text-subtle)] truncate max-w-[280px]" title="${escapeHtml(s.machine_info)}">
                  ${escapeHtml(s.machine_info || '127.0.0.1')}
                </td>
                <td class="py-2.5 px-3.5 text-[var(--text-subtle)] text-[11px]">
                  ${s.created_at ? new Date(s.created_at).toLocaleString('de-DE') : '-'}
                </td>
                <td class="py-2.5 px-3.5 text-[var(--text-subtle)] text-[11px]">
                  ${s.last_activity_at ? new Date(s.last_activity_at).toLocaleString('de-DE') : '-'}
                </td>
                <td class="py-2.5 px-3.5 text-right">
                  <button class="btn btn-danger btn-sm py-1 px-2.5 btn-terminate-session text-[11px]" data-session-id="${escapeHtml(s.id)}" title="Sitzung abmelden">
                    Sitzung beenden
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/**
 * 4. DESIGN & APPEARANCE EDITOR
 */
export function renderAppearanceEditor(state) {
  const isDark = document.documentElement.classList.contains('dark');
  const followInTree = state.followInTree !== false;

  return `
    <div class="max-w-2xl space-y-6">
      <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <div class="flex items-center space-x-2 border-b border-[var(--border-color)] pb-3">
          <i data-lucide="palette" class="w-4 h-4 tone-primary-fg"></i>
          <h3 class="font-bold text-xs text-[var(--text-main)]">Farbschema &amp; Benutzeroberfläche</h3>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <!-- DARK THEME CARD -->
          <div id="card-theme-dark" class="theme-card p-4 rounded-lg border-2 cursor-pointer transition flex flex-col justify-between ${
            isDark ? 'tone-primary-bd tone-primary-bg' : 'border-[var(--border-color)] hover-tone-primary-bd bg-[var(--bg-darkest)]'
          }">
            <div class="space-y-3">
              <div class="flex items-center justify-between">
                <div class="flex items-center space-x-2">
                  <i data-lucide="moon" class="w-5 h-5 tone-primary-fg"></i>
                  <span class="font-bold text-xs">Dunkel (Dark Mode)</span>
                </div>
                ${isDark ? '<span class="badge badge-indigo text-[10px] px-1.5 py-0 font-mono">Aktiv</span>' : ''}
              </div>
              <p class="text-[11px] text-[var(--text-muted)]">
                Augenschonend, reduzierter Blendeffekt und optimiert für professionelle Studio-Arbeitsplätze.
              </p>
            </div>
            <div class="mt-4 pt-3 border-t border-[var(--border-color)] flex justify-end">
              <button class="btn ${isDark ? 'btn-primary' : 'btn-secondary'} btn-sm py-1 px-3 w-full" id="btn-select-theme-dark">
                ${isDark ? 'Bereits aktiv' : 'Dunkel aktivieren'}
              </button>
            </div>
          </div>

          <!-- LIGHT THEME CARD -->
          <div id="card-theme-light" class="theme-card p-4 rounded-lg border-2 cursor-pointer transition flex flex-col justify-between ${
            !isDark ? 'tone-primary-bd tone-primary-bg' : 'border-[var(--border-color)] hover-tone-primary-bd bg-[var(--bg-subtle)]'
          }">
            <div class="space-y-3">
              <div class="flex items-center justify-between">
                <div class="flex items-center space-x-2">
                  <i data-lucide="sun" class="w-5 h-5 tone-warning-fg"></i>
                  <span class="font-bold text-xs">Hell (Light Mode)</span>
                </div>
                ${!isDark ? '<span class="badge badge-indigo text-[10px] px-1.5 py-0 font-mono">Aktiv</span>' : ''}
              </div>
              <p class="text-[11px] text-[var(--text-muted)]">
                Hoher Kontrast, ideal für helle Umgebungen und Präsentationen auf Beamern.
              </p>
            </div>
            <div class="mt-4 pt-3 border-t border-[var(--border-color)] flex justify-end">
              <button class="btn ${!isDark ? 'btn-primary' : 'btn-secondary'} btn-sm py-1 px-3 w-full" id="btn-select-theme-light">
                ${!isDark ? 'Bereits aktiv' : 'Hell aktivieren'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- PROJEKTBAUM & NAVIGATION (FOLLOW IN TREE) -->
      <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
          <div class="flex items-center space-x-2">
            <i data-lucide="folder-tree" class="w-4 h-4 tone-primary-fg"></i>
            <h3 class="font-bold text-xs text-[var(--text-main)]">Navigation &amp; Projektbaum (Explorer)</h3>
          </div>
          <span class="badge ${followInTree ? 'badge-emerald' : 'badge-slate'} text-[10px] font-mono px-2 py-0.5">
            ${followInTree ? 'Follow in Tree aktiv' : 'Manuell'}
          </span>
        </div>

        <label class="flex items-start space-x-3 cursor-pointer p-3 rounded border border-[var(--border-color)] hover:bg-[var(--bg-hover)] transition">
          <input type="checkbox" id="check-follow-in-tree" ${followInTree ? 'checked' : ''} class="mt-0.5 rounded tone-primary-fg focus:ring-0">
          <div class="text-xs">
            <span class="font-semibold block text-[var(--text-main)]">Follow in Tree – Aktive Datei im Projektbaum automatisch markieren</span>
            <span class="text-[11px] text-[var(--text-muted)] block mt-0.5">
              Wenn Sie einen geöffneten Editor-Tab, ein HAR-Studio-Rezept oder ein Flow-Skript auswählen, klappt der Projektbaum links automatisch die zugehörigen Ordner auf, markiert die Datei und scrollt zur Position.
            </span>
          </div>
        </label>
      </div>

      <!-- CODE-EDITOR SCHRIFTART & DYNAMISCHE SPLITTER -->
      <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
        <div class="flex items-center space-x-2 border-b border-[var(--border-color)] pb-3">
          <i data-lucide="layout" class="w-4 h-4 tone-neutral-fg"></i>
          <h3 class="font-bold text-xs text-[var(--text-main)]">Layout &amp; Stil-Richtlinien (AGENTS.md)</h3>
        </div>
        <ul class="text-[11px] text-[var(--text-subtle)] space-y-1.5 list-disc list-inside">
          <li><strong>Pastellfarbene Schnelltasten:</strong> Jede Ansicht hat eine eigene harmonische Pastellfarbe.</li>
          <li><strong>Oberster Header:</strong> Nur der oberste Header färbt sich entsprechend der aktiven Ansicht ein.</li>
          <li><strong>Dynamische Splitter:</strong> Alle Bereiche (Sidebar links, Editor Mitte, Inspector rechts, Log unten) lassen sich per Drag &amp; Drop in der Breite und Höhe anpassen.</li>
          <li><strong>Minimalismus:</strong> Keine überflüssigen UI-Elemente, sodass Lasttest-Daten sofort im Fokus stehen.</li>
        </ul>
      </div>
    </div>
  `;
}

/**
 * 5. ENGINES EDITOR
 */
export function renderEnginesEditor(state) {
  const infra = state.infraStatus || {};
  const k6 = infra.k6 || {};
  const jmeter = infra.jmeter || {};
  const engineSettings = state.engineSettings || { defaultEngine: 'k6', defaultVus: 10 };

  return `
    <div class="max-w-3xl space-y-6">
      <!-- ENGINE STATUS KARTEN -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <!-- k6 Card -->
        <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center space-x-2">
              <i data-lucide="zap" class="w-4 h-4 tone-accent-fg"></i>
              <h4 class="font-bold text-xs text-[var(--text-main)]">Grafana k6 Engine</h4>
            </div>
            <span class="badge ${k6.installed ? 'badge-emerald' : 'badge-amber'} text-[10px] font-mono px-2 py-0.5">
              ${k6.installed ? 'Bereit' : 'Nicht gefunden'}
            </span>
          </div>
          <div class="text-[11px] space-y-1.5 text-[var(--text-subtle)]">
            <div><span class="text-[var(--text-muted)]">Version:</span> <span class="font-mono text-[var(--text-main)]">${escapeHtml(k6.version || 'k6 v0.50+')}</span></div>
            <div><span class="text-[var(--text-muted)]">Pfad:</span> <span class="font-mono text-[10px] text-[var(--text-main)]">${escapeHtml(k6.path || 'bin/k6')}</span></div>
            <p class="text-[10px] text-[var(--text-muted)] mt-1">Ermöglicht bis zu 50.000 VUs im dezentralen Cluster mit ultra-geringem Speicherbedarf.</p>
          </div>
        </div>

        <!-- JMeter Card -->
        <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center space-x-2">
              <i data-lucide="cpu" class="w-4 h-4 tone-danger-fg"></i>
              <h4 class="font-bold text-xs text-[var(--text-main)]">Apache JMeter Engine</h4>
            </div>
            <span class="badge ${jmeter.installed ? 'badge-emerald' : 'badge-amber'} text-[10px] font-mono px-2 py-0.5">
              ${jmeter.installed ? 'Bereit' : 'Nicht gefunden'}
            </span>
          </div>
          <div class="text-[11px] space-y-1.5 text-[var(--text-subtle)]">
            <div><span class="text-[var(--text-muted)]">Version:</span> <span class="font-mono text-[var(--text-main)]">${escapeHtml(jmeter.version || '5.6.3')}</span></div>
            <div><span class="text-[var(--text-muted)]">Pfad:</span> <span class="font-mono text-[10px] text-[var(--text-main)]">${escapeHtml(jmeter.path || 'bin/jmeter')}</span></div>
            <p class="text-[10px] text-[var(--text-muted)] mt-1">Unterstützt komplexe JMX-Prüfpläne, XPath/JSON-Extractors und Java-Plugins.</p>
          </div>
        </div>
      </div>

      <!-- ENGINE KONFIGURATION -->
      <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <div class="flex items-center space-x-2 border-b border-[var(--border-color)] pb-3">
          <i data-lucide="sliders" class="w-4 h-4 tone-primary-fg"></i>
          <h3 class="font-bold text-xs text-[var(--text-main)]">Standardwerte für neue Projekte &amp; Testläufe</h3>
        </div>

        <div class="space-y-4 text-xs">
          <div>
            <label class="block mb-1.5 font-medium text-[var(--text-subtle)]">Bevorzugte Engine für neue Skripte</label>
            <select id="select-engine-type" class="field w-full cursor-pointer">
              <option value="k6" ${engineSettings.defaultEngine === 'k6' ? 'selected' : ''}>Grafana k6 (Modernes JavaScript, Multi-VU)</option>
              <option value="jmeter" ${engineSettings.defaultEngine === 'jmeter' ? 'selected' : ''}>Apache JMeter (Enterprise JMX Testpläne)</option>
            </select>
          </div>

          <div>
            <label class="block mb-1.5 font-medium text-[var(--text-subtle)]">Standard Virtuelle Benutzer (VUs) für Probeläufe</label>
            <input type="number" id="input-engine-default-vus" min="1" max="1000" value="${engineSettings.defaultVus || 10}" class="field w-32 font-mono">
            <span class="text-[10px] text-[var(--text-muted)] block mt-0.5">Anzahl virtueller Benutzer bei schnellen Testausführungen im Studio.</span>
          </div>
        </div>
      </div>

      <!-- RESSOURCEN-GEWICHTUNG & KAPAZITÄTSKALKULATION -->
      <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <div class="flex items-center space-x-2 border-b border-[var(--border-color)] pb-3">
          <i data-lucide="scale" class="w-4 h-4 tone-success-fg"></i>
          <div>
            <h3 class="font-bold text-xs text-[var(--text-main)]">Ressourcen-Gewichtung &amp; Kapazitätskalkulation</h3>
            <p class="text-[10px] text-[var(--text-muted)]">Konfigurierbare Parameter zur Berechnung von RAM/CPU-Bedarf und Testdaten-Pacing im Lasttest-Szenario.</p>
          </div>
        </div>

        <div class="space-y-4 text-xs">
          <!-- k6 Gewichtung -->
          <div class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] space-y-2.5">
            <div class="flex items-center space-x-2">
              <i data-lucide="zap" class="w-3.5 h-3.5 tone-accent-fg"></i>
              <span class="font-bold text-[11px] text-[var(--text-main)]">k6 Engine Ressourcen-Gewichtung</span>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label class="block text-[10px] text-[var(--text-muted)] mb-1">RAM pro VU (MB)</label>
                <input type="number" step="0.1" id="input-rw-k6-ram" value="${(engineSettings.resource_weighting || {}).k6_ram_per_vu_mb ?? 3.0}" class="field w-full font-mono text-xs">
              </div>
              <div>
                <label class="block text-[10px] text-[var(--text-muted)] mb-1">Basis RAM (MB)</label>
                <input type="number" step="1" id="input-rw-k6-base-ram" value="${(engineSettings.resource_weighting || {}).k6_base_ram_mb ?? 64.0}" class="field w-full font-mono text-xs">
              </div>
              <div>
                <label class="block text-[10px] text-[var(--text-muted)] mb-1">CPU Cores pro VU</label>
                <input type="number" step="0.0001" id="input-rw-k6-cpu" value="${(engineSettings.resource_weighting || {}).k6_cpu_per_vu ?? 0.001}" class="field w-full font-mono text-xs">
              </div>
              <div>
                <label class="block text-[10px] text-[var(--text-muted)] mb-1">Basis CPU Cores</label>
                <input type="number" step="0.05" id="input-rw-k6-base-cpu" value="${(engineSettings.resource_weighting || {}).k6_base_cpu ?? 0.1}" class="field w-full font-mono text-xs">
              </div>
            </div>
          </div>

          <!-- JMeter Gewichtung -->
          <div class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] space-y-2.5">
            <div class="flex items-center space-x-2">
              <i data-lucide="cpu" class="w-3.5 h-3.5 tone-danger-fg"></i>
              <span class="font-bold text-[11px] text-[var(--text-main)]">JMeter Engine Ressourcen-Gewichtung</span>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label class="block text-[10px] text-[var(--text-muted)] mb-1">RAM pro Thread (MB)</label>
                <input type="number" step="0.5" id="input-rw-jmeter-ram" value="${(engineSettings.resource_weighting || {}).jmeter_ram_per_vu_mb ?? 25.0}" class="field w-full font-mono text-xs">
              </div>
              <div>
                <label class="block text-[10px] text-[var(--text-muted)] mb-1">Basis JVM RAM (MB)</label>
                <input type="number" step="16" id="input-rw-jmeter-base-ram" value="${(engineSettings.resource_weighting || {}).jmeter_base_ram_mb ?? 512.0}" class="field w-full font-mono text-xs">
              </div>
              <div>
                <label class="block text-[10px] text-[var(--text-muted)] mb-1">CPU Cores pro Thread</label>
                <input type="number" step="0.001" id="input-rw-jmeter-cpu" value="${(engineSettings.resource_weighting || {}).jmeter_cpu_per_vu ?? 0.005}" class="field w-full font-mono text-xs">
              </div>
              <div>
                <label class="block text-[10px] text-[var(--text-muted)] mb-1">Basis JVM CPU Cores</label>
                <input type="number" step="0.1" id="input-rw-jmeter-base-cpu" value="${(engineSettings.resource_weighting || {}).jmeter_base_cpu ?? 0.5}" class="field w-full font-mono text-xs">
              </div>
            </div>
          </div>

          <!-- TDM Budget & Agent Kapazität -->
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block mb-1 font-medium text-[var(--text-subtle)]">TDM Pacing (Sek./Iteration)</label>
              <input type="number" step="0.5" id="input-rw-tdm-pacing" value="${(engineSettings.resource_weighting || {}).tdm_pacing_seconds ?? 5.0}" class="field w-full font-mono text-xs">
              <span class="text-[9px] text-[var(--text-muted)] block mt-0.5">Angenommenes Pacing für Testdaten-Budget.</span>
            </div>
            <div>
              <label class="block mb-1 font-medium text-[var(--text-subtle)]">TDM Pacing Faktor</label>
              <input type="number" step="0.05" id="input-rw-tdm-factor" value="${(engineSettings.resource_weighting || {}).tdm_pacing_factor ?? 0.5}" class="field w-full font-mono text-xs">
              <span class="text-[9px] text-[var(--text-muted)] block mt-0.5">Multiplikator für geschätzte Testdaten-Menge.</span>
            </div>
            <div>
              <label class="block mb-1 font-medium text-[var(--text-subtle)]">Standard Agent Kapazität (VUs)</label>
              <input type="number" step="100" id="input-rw-default-capacity" value="${(engineSettings.resource_weighting || {}).default_agent_capacity_vus ?? 5000}" class="field w-full font-mono text-xs">
              <span class="text-[9px] text-[var(--text-muted)] block mt-0.5">Fallback-Kapazität falls Agent keine meldet.</span>
            </div>
          </div>

          <div class="pt-2 border-t border-[var(--border-color)] flex justify-end">
            <button id="btn-save-engine-settings" class="btn btn-primary btn-sm py-1.5 px-3 flex items-center space-x-1.5 shadow-sm">
              <i data-lucide="save" class="w-3.5 h-3.5"></i>
              <span>Einstellungen &amp; Gewichtung speichern</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 6. RECORDING & HAR STUDIO EDITOR
 */
export function renderRecordingEditor(state) {
  const rec = state.recordingSettings || { showHarGuide: true, autoSave: true, cdpPort: 8888, preferredBrowserId: 'auto' };
  const allBrowsers = Array.isArray(state.availableBrowsers) ? state.availableBrowsers : [];
  const chromiumIds = new Set(['chrome', 'vivaldi', 'brave', 'edge', 'chromium']);
  const chromiumBrowsers = allBrowsers.filter(b => b.is_chromium || chromiumIds.has(b.id));
  const installedChromium = chromiumBrowsers.filter(b => b.installed);
  const selectedBrowserId = rec.preferredBrowserId || 'auto';

  return `
    <div class="max-w-3xl space-y-6">
      <!-- CHROMIUM BROWSER AUSWAHL -->
      <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
          <div class="flex items-center space-x-2">
            <i data-lucide="globe" class="w-4 h-4 tone-primary-fg"></i>
            <div>
              <h3 class="font-bold text-xs text-[var(--text-main)]">Installierte Chromium-Browser für HAR-Aufzeichnung &amp; Replay</h3>
              <p class="text-[10px] text-[var(--text-muted)]">Wählen Sie den bevorzugten Chromium-Browser für CDP-Aufnahmen, den Recording-to-Flow Wizard und k6 Browser-Runs.</p>
            </div>
          </div>
          <button id="btn-refresh-recording-browsers" class="btn btn-secondary btn-xs flex items-center gap-1 py-1 px-2 text-[11px]" title="Installierte Browser neu erkennen">
            <i data-lucide="rotate-cw" class="w-3 h-3"></i>
            <span>Browser scannen</span>
          </button>
        </div>

        ${state.browserDiscoveryError ? `
          <div class="rounded border p-2.5 text-xs tone-danger-bg tone-danger-bd tone-danger-fg" role="alert">
            ${escapeHtml(state.browserDiscoveryError)}
          </div>
        ` : ''}

        <div class="space-y-3 text-xs">
          <div>
            <label class="block mb-1.5 font-semibold text-[var(--text-subtle)]">Bevorzugter Chromium-Browser (Standard)</label>
            <select id="select-preferred-chromium-browser" class="field w-full cursor-pointer">
              <option value="auto" ${selectedBrowserId === 'auto' ? 'selected' : ''}>Automatisch (Ersten installierten Chromium-Browser verwenden${installedChromium.length > 0 ? `: ${escapeHtml(installedChromium[0].name)}` : ''})</option>
              ${installedChromium.map(b => `
                <option value="${escapeHtml(b.id)}" ${selectedBrowserId === b.id ? 'selected' : ''}>
                  ${escapeHtml(b.name)} (Installiert – ${escapeHtml(b.path || b.id)})
                </option>
              `).join('')}
            </select>
          </div>

          <!-- ÜBERSICHT ALLER CHROMIUM-BROWSER AUF DEM SYSTEM -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            ${(chromiumBrowsers.length > 0 ? chromiumBrowsers : [
              { id: 'chrome', name: 'Google Chrome', installed: false },
              { id: 'vivaldi', name: 'Vivaldi', installed: false },
              { id: 'brave', name: 'Brave Browser', installed: false },
              { id: 'edge', name: 'Microsoft Edge', installed: false },
              { id: 'chromium', name: 'Chromium', installed: false }
            ]).map(b => {
              const isSelected = selectedBrowserId === b.id || (selectedBrowserId === 'auto' && installedChromium[0]?.id === b.id);
              const cardCls = b.installed
                ? (isSelected ? 'tone-primary-bd tone-primary-bg' : 'border-[var(--border-color)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer')
                : 'border-[var(--border-color)] bg-[var(--bg-subtle)] opacity-50';
              return `
                <div class="chromium-browser-card p-2.5 rounded border transition flex items-center justify-between gap-2 ${cardCls}" data-browser-id="${escapeHtml(b.id)}" data-installed="${b.installed ? '1' : '0'}">
                  <div class="flex items-center space-x-2.5 min-w-0">
                    <i data-lucide="${b.id === 'brave' ? 'shield' : b.id === 'vivaldi' ? 'compass' : 'chrome'}" class="w-4 h-4 shrink-0 ${b.installed ? 'tone-primary-fg' : 'text-[var(--text-muted)]'}"></i>
                    <div class="min-w-0">
                      <div class="font-bold text-xs text-[var(--text-main)] truncate flex items-center gap-1.5">
                        <span>${escapeHtml(b.name)}</span>
                      </div>
                      <div class="text-[10px] font-mono text-[var(--text-muted)] truncate">
                        ${b.installed && b.bundled && !b.provisioned
                          ? 'Wird beim ersten Start geladen'
                          : (b.installed ? escapeHtml(b.path || 'Installiert') : 'Nicht installiert')}
                      </div>
                    </div>
                  </div>
                  <div class="shrink-0 flex items-center gap-1">
                    ${b.installed ? `
                      <span class="badge ${isSelected ? 'badge-indigo' : 'badge-emerald'} text-[9px] font-mono">
                        ${isSelected ? 'Aktiv' : 'Verfügbar'}
                      </span>
                    ` : `
                      <span class="badge badge-slate text-[9px] font-mono">Fehlt</span>
                    `}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <!-- ALLGEMEINE AUFZEICHNUNGS- & PROXY-EINSTELLUNGEN -->
      <div class="panel p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <div class="flex items-center space-x-2 border-b border-[var(--border-color)] pb-3">
          <i data-lucide="video" class="w-4 h-4 tone-primary-fg"></i>
          <h3 class="font-bold text-xs text-[var(--text-main)]">Aufzeichnung &amp; Proxy-Einstellungen</h3>
        </div>

        <div class="space-y-4 text-xs">
          <label class="flex items-start space-x-3 cursor-pointer p-3 rounded border border-[var(--border-color)] hover:bg-[var(--bg-hover)] transition">
            <input type="checkbox" id="check-show-har-guide" ${rec.showHarGuide ? 'checked' : ''} class="mt-0.5 rounded tone-primary-fg focus:ring-0">
            <div>
              <span class="font-semibold block text-[var(--text-main)]">HAR-Leitfaden im Aufzeichnungsfenster anzeigen</span>
              <span class="text-[11px] text-[var(--text-muted)] block mt-0.5">Erklärt Einsteigern die Chrome/Vivaldi/Edge F12 Netzwerk-Aufzeichnung und den HAR-Export.</span>
            </div>
          </label>

          <label class="flex items-start space-x-3 cursor-pointer p-3 rounded border border-[var(--border-color)] hover:bg-[var(--bg-hover)] transition">
            <input type="checkbox" id="check-auto-save" ${rec.autoSave ? 'checked' : ''} class="mt-0.5 rounded tone-primary-fg focus:ring-0">
            <div>
              <span class="font-semibold block text-[var(--text-main)]">Automatisches Speichern vor Probelauf</span>
              <span class="text-[11px] text-[var(--text-muted)] block mt-0.5">Speichert offene Änderungen im Monaco Editor automatisch vor dem Starten eines k6/JMeter Laufs.</span>
            </div>
          </label>

          <div>
            <label class="block mb-1 font-medium text-[var(--text-subtle)]">Standard Aufnahme-Port (CDP / Proxy)</label>
            <input type="number" id="input-cdp-port" value="${rec.cdpPort || 8888}" class="field w-32 font-mono">
            <span class="text-[10px] text-[var(--text-muted)] block mt-0.5">Port für die LuP Browser Studio Aufzeichnung.</span>
          </div>

          <div class="pt-2 flex justify-end">
            <button id="btn-save-recording-settings" class="btn btn-primary btn-sm py-1.5 px-3 flex items-center space-x-1.5">
              <i data-lucide="save" class="w-3.5 h-3.5"></i>
              <span>Aufzeichnungs- &amp; Browser-Einstellungen speichern</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 7. INFRASTRUKTUR & CLUSTER EDITOR
 */
export function renderInfrastructureEditor(state) {
  const infra = state.infraStatus || {};
  const pg = infra.postgres || { connected: false, latency_ms: 0, target: 'PostgreSQL (localhost:5434)' };
  const redis = infra.redis || { connected: false, latency_ms: 0, target: 'Redis (localhost:6379)' };

  return `
    <div class="max-w-3xl space-y-6">
      <div class="flex items-center justify-between p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)]">
        <div>
          <h3 class="font-bold text-xs text-[var(--text-main)]">Dienste &amp; Infrastruktur Status</h3>
          <span class="text-[11px] text-[var(--text-muted)]">Live-Verbindungsstatus zu PostgreSQL, Redis und Lasttest-Engines.</span>
        </div>
        <button id="btn-refresh-infra-status" class="btn btn-secondary btn-sm flex items-center space-x-1.5 py-1 px-2.5">
          <i data-lucide="rotate-cw" class="w-3.5 h-3.5"></i>
          <span>Status neu prüfen</span>
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <!-- PostgreSQL Status -->
        <div class="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center space-x-2">
              <i data-lucide="database" class="w-4 h-4 tone-info-fg"></i>
              <span class="font-bold text-xs text-[var(--text-main)]">PostgreSQL (Single Point of Truth)</span>
            </div>
            <span class="badge ${pg.connected ? 'badge-emerald' : 'badge-rose'} text-[10px] font-mono px-2 py-0.5">
              ${pg.connected ? 'Verbunden' : 'Nicht erreichbar'}
            </span>
          </div>
          <div class="text-[11px] space-y-1 text-[var(--text-subtle)] font-mono">
            <div>Ziel: ${escapeHtml(pg.target)}</div>
            ${pg.connected ? `
              <div class="tone-success-fg flex items-center gap-1">
                <i data-lucide="check" class="w-3 h-3"></i> Latenz: ${pg.latency_ms} ms
              </div>
            ` : `
              <div class="tone-danger-fg text-[10px] mt-1">
                Fehler: ${escapeHtml(pg.error || 'Port 5434 Connection refused. Bitte Docker/OrbStack starten: docker compose up -d')}
              </div>
            `}
          </div>
        </div>

        <!-- Redis Master Status (:6382) -->
        <div class="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center space-x-2">
              <i data-lucide="server" class="w-4 h-4 tone-danger-fg"></i>
              <span class="font-bold text-xs text-[var(--text-main)]">Redis Master (:6382 AOF)</span>
            </div>
            <span class="badge ${(infra.redis_master?.connected ?? redis.connected) ? 'badge-emerald' : 'badge-rose'} text-[10px] font-mono px-2 py-0.5">
              ${(infra.redis_master?.connected ?? redis.connected) ? 'Verbunden' : 'Offline'}
            </span>
          </div>
          <div class="text-[11px] space-y-1 text-[var(--text-subtle)] font-mono">
            <div>Ziel: ${escapeHtml(infra.redis_master?.target || 'Redis Master (:6382 AOF)')}</div>
            ${(infra.redis_master?.connected ?? redis.connected) ? `
              <div class="tone-success-fg flex items-center gap-1">
                <i data-lucide="check" class="w-3 h-3"></i> Latenz: ${infra.redis_master?.latency_ms ?? redis.latency_ms} ms
              </div>
            ` : `
              <div class="tone-danger-fg text-[10px] mt-1">
                ${escapeHtml(infra.redis_master?.error || 'Port 6382 nicht erreichbar.')}
              </div>
            `}
          </div>
        </div>

        <!-- Redis Prod / Runtime Status (:6380) -->
        <div class="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center space-x-2">
              <i data-lucide="database" class="w-4 h-4 tone-warning-fg"></i>
              <span class="font-bold text-xs text-[var(--text-main)]">Redis Prod (:6380 Runtime)</span>
            </div>
            <span class="badge ${(infra.redis_prod?.connected ?? redis.connected) ? 'badge-emerald' : 'badge-rose'} text-[10px] font-mono px-2 py-0.5">
              ${(infra.redis_prod?.connected ?? redis.connected) ? 'Verbunden' : 'Offline'}
            </span>
          </div>
          <div class="text-[11px] space-y-1 text-[var(--text-subtle)] font-mono">
            <div>Ziel: ${escapeHtml(infra.redis_prod?.target || 'Redis Prod (:6380 Runtime)')}</div>
            ${(infra.redis_prod?.connected ?? redis.connected) ? `
              <div class="tone-success-fg flex items-center gap-1">
                <i data-lucide="check" class="w-3 h-3"></i> Latenz: ${infra.redis_prod?.latency_ms ?? redis.latency_ms} ms
              </div>
            ` : `
              <div class="tone-danger-fg text-[10px] mt-1">
                ${escapeHtml(infra.redis_prod?.error || 'Port 6380 nicht erreichbar.')}
              </div>
            `}
          </div>
        </div>
      </div>

      <!-- DOCKER START HILFE -->
      <div class="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-darkest)] space-y-2">
        <div class="flex items-center space-x-2 tone-primary-fg text-xs font-bold">
          <i data-lucide="terminal" class="w-4 h-4"></i>
          <span>Container-Infrastruktur starten</span>
        </div>
        <p class="text-[11px] text-[var(--text-muted)]">
          Falls PostgreSQL oder Redis als offline angezeigt werden, starten Sie OrbStack / Docker und führen Sie folgenden Befehl im Projektverzeichnis aus:
        </p>
        <pre class="p-2 rounded bg-black/40 text-[11px] font-mono tone-success-fg select-all">docker compose up -d</pre>
      </div>
    </div>
  `;
}

/**
 * Rechter Inspector / Details-Bereich (optional ein-/ausklappbar)
 */
export function renderSettingsInspectorTemplate({ activeCategory, state }) {
  const docInfo = {
    users: {
      title: 'Benutzerverwaltung Hilfe',
      icon: 'users',
      items: [
        'Jeder Benutzer hat ein eigenes lokales Git-Workspace-Verzeichnis.',
        'Administratoren können Passwörter neu vergeben und Konten verwalten.',
        'Das eigene aktive Benutzerkonto kann nicht gelöscht werden.',
        'Der letzte verbleibende Benutzer im System ist gegen versehentliches Löschen geschützt.'
      ]
    },
    profile: {
      title: 'Profil & Konto',
      icon: 'user-check',
      items: [
        'Ihr Name wird in Git-Commits und Lasttest-Releases vermerkt.',
        'Passwortänderungen greifen sofort für zukünftige Anmeldungen.',
        'Der Workspace-Pfad bestimmt, wo neue Git-Repositories auf der Festplatte abgelegt werden.'
      ]
    },
    sessions: {
      title: 'Sicherheit & Sitzungen',
      icon: 'shield-check',
      items: [
        'Sitzungen laufen nach 10 Stunden Inaktivität automatisch ab.',
        'Sie können verdächtige oder alte Sitzungen jederzeit per Klick beenden.',
        'Beendete Sitzungen erzwingen beim nächsten Aufruf ein erneutes Login.'
      ]
    },
    appearance: {
      title: 'Design-Richtlinien',
      icon: 'palette',
      items: [
        'Das gewählte Theme wird in der PostgreSQL-Datenbank und im LocalStorage gesichert.',
        'Pastellfarbene Schnelltasten kennzeichnen jeden Funktionsbereich im Studio eindeutig.',
        'Der oberste Header spiegelt dezent die Farbe der aktuellen Arbeitsansicht wider.'
      ]
    },
    engines: {
      title: 'Engines & Performance',
      icon: 'cpu',
      items: [
        'Grafana k6: Empfohlen für bis zu 50.000 gleichzeitige virtuelle Benutzer.',
        'Apache JMeter: Unterstützt umfangreiche Enterprise-JMX-Prüfpläne.',
        'Über scripts/setup_binaries.sh können beide Engines autark installiert werden.'
      ]
    },
    recording: {
      title: 'HAR & Recording',
      icon: 'video',
      items: [
        'Aufgezeichnete HAR-Dateien werden vollautomatisch in sauberen k6-Code umgewandelt.',
        'Kochrezepte (HAR-Filter) werden beim Speichern unter ("Save As") immer mitkopiert.',
        'Der CDP-Recorder erfasst alle Requests ab Millisekunde 0.'
      ]
    },
    infrastructure: {
      title: 'Cluster Infrastruktur',
      icon: 'server',
      items: [
        'PostgreSQL: Port 5434 (Standard-Port für luprunner Studio).',
        'Redis: Port 6379/6380 für Testdaten-Pools.',
        'InfluxDB: Port 8086 für Live-Telemetrie bei 50.000 VUs.'
      ]
    },
    llm: {
      title: 'KI & LLM-Provider',
      icon: 'bot',
      items: [
        'Ollama läuft vollkommen autark und offline auf Ihrem lokalen Rechner.',
        'Google Gemini, OpenAI und Anthropic werden über einen API-Key angebunden.',
        'Der gewählte Provider gilt zentral für Flow Studio, Wizard und Planung.',
        'Über den "Verbindung testen" Button wird Erreichbarkeit und Modell-Liste geprüft.'
      ]
    },
    har_filters: {
      title: 'HAR Filterregeln',
      icon: 'filter',
      items: [
        'Statische Assets (Bilder, Webfonts) verfälschen die Lastkurve von APIs.',
        'Tracking- & Telemetrie-Dienste (Google, Facebook, Sentry) erzeugen unnötigen Traffic.',
        'Filter werden automatisch beim Browser-Recording und bei HAR-Imports angewendet.',
        'Kochrezepte sichern die angewendeten Filter für spätere Regenerierungen.'
      ]
    },
    correlation_rules: {
      title: 'LoadRunner & Eigene Regeln',
      icon: 'git-compare',
      items: [
        'Vorgefertigte Regeln für Microsoft (.NET ViewState, SharePoint, Entra ID), Oracle (ADF, Siebel, PeopleSoft, APEX), SAP (CSRF, NetWeaver, WebDynpro) und Java/SAML.',
        'Eigene Regeln können mit Left/Right Boundary (bekannt aus LoadRunner web_reg_save_param), RegExp, JSONPath, HTML-Input oder Header definiert werden.',
        'Mit dem Live-Tester prüfen Sie Ihr Extraktionsmuster sofort gegen einen Beispiel-Response.',
        'Alle aktiven Regeln greifen automatisch im HAR Studio und im Flow Studio.'
      ]
    }
  };

  const currentDoc = docInfo[activeCategory] || docInfo.users;

  return `
    <div class="h-full flex flex-col bg-[var(--bg-subtle)] text-[var(--text-main)] select-none text-xs border-l border-[var(--border-color)]">
      <!-- HEADER RECHTS (farblich neutral, etwas dunkler gemäß AGENTS.md Rule 4.1) -->
      <div class="h-9 px-3.5 flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-darkest)] shrink-0">
        <div class="flex items-center space-x-2">
          <i data-lucide="${currentDoc.icon}" class="w-3.5 h-3.5 tone-primary-fg"></i>
          <span class="font-bold text-[var(--text-main)] uppercase tracking-wider text-[11px]">${escapeHtml(currentDoc.title)}</span>
        </div>
      </div>

      <!-- BODY RECHTS -->
      <div class="flex-1 overflow-y-auto p-4 space-y-4">
        <div class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-2">
          <h4 class="font-semibold text-xs text-[var(--text-main)] flex items-center gap-1.5">
            <i data-lucide="info" class="w-3.5 h-3.5 tone-primary-fg"></i>
            Wichtige Hinweise
          </h4>
          <ul class="text-[11px] text-[var(--text-subtle)] space-y-2 list-disc list-inside">
            ${currentDoc.items.map(it => `<li>${escapeHtml(it)}</li>`).join('')}
          </ul>
        </div>

        <div class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-1.5">
          <span class="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-bold">Schnellaktionen</span>
          <div class="space-y-1 pt-1">
            <button class="btn btn-secondary btn-sm w-full justify-start text-[11px] py-1" id="btn-inspector-action-refresh">
              <i data-lucide="rotate-cw" class="w-3 h-3 mr-1.5"></i> Ansicht aktualisieren
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 8. KI & LLM PROVIDER EDITOR (Multi-Provider-Auswahl)
 */
const LLM_PROVIDER_LABELS = {
  ollama: 'Ollama (lokal)',
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic Claude'
};

function llmProviderPanel(key, activeProvider, bodyHtml) {
  const active = key === activeProvider;
  return `
        <div class="space-y-3 p-4 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] ${active ? '' : 'hidden'}" data-llm-panel="${key}">
          ${bodyHtml}
        </div>
  `;
}

export function renderLlmEditor(state) {
  const settings = state.llmSettings || {};
  const providers = settings.providers || {};
  const provider = settings.provider || 'ollama';
  const temperature = settings.temperature ?? 0.2;
  const timeoutSeconds = settings.timeoutSeconds ?? 180;
  const status = state.llmStatus;

  const ollama = providers.ollama || {};
  const gemini = providers.gemini || {};
  const openai = providers.openai || {};
  const anthropic = providers.anthropic || {};

  const providerOptions = Object.entries(LLM_PROVIDER_LABELS)
    .map(([key, label]) => `<option value="${key}" ${provider === key ? 'selected' : ''}>${escapeHtml(label)}</option>`)
    .join('');

  const statusBadge = (status?.online || status?.available)
    ? `<span class="badge badge-emerald"><span class="w-2 h-2 rounded-full bg-emerald-400"></span>${escapeHtml(status.label || LLM_PROVIDER_LABELS[status.provider] || 'Verbunden')} (${status.models?.length || 0} Modelle)</span>`
    : `<span class="badge badge-rose"><span class="w-2 h-2 rounded-full bg-rose-400"></span>Nicht erreichbar / Offline</span>`;

  // Pro Provider eine eigene Datalist mit passenden Standard-Modellen,
  // damit Modellnamen nicht zwischen den Anbietern "leaken".
  const providerDefaultModels = {
    ollama: ['qwen2.5-coder:7b', 'qwen2.5-coder:3b', 'llama3.2', 'codellama', 'mistral', 'deepseek-coder:6.7b'],
    gemini: ['gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-pro', 'gemini-1.5-flash', 'gemini-2.5-pro'],
    openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4-turbo', 'gpt-3.5-turbo'],
    anthropic: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest', 'claude-3-opus-latest']
  };
  const renderModelDatalist = (key) => {
    const models = state.llmModels?.[key] || providerDefaultModels[key] || [];
    return `<datalist id="llm-${key}-models">${models.map(m => `<option value="${escapeHtml(m)}"></option>`).join('')}</datalist>`;
  };

  return `
    <div class="max-w-4xl space-y-6">
      <!-- HEADER KARTE -->
      <div class="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] flex items-start justify-between">
        <div class="space-y-1">
          <div class="flex items-center space-x-2">
            <i data-lucide="bot" class="w-5 h-5 tone-primary-fg"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]">KI &amp; Large Language Model (Provider-Auswahl)</h3>
          </div>
          <p class="text-xs text-[var(--text-muted)] leading-relaxed">
            Wählen Sie den KI-Anbieter für Fehleranalysen ("Warum ist der Request fehlgeschlagen?"), Korrelations-Vorschläge und den KI-Berater im Flow Studio. Ollama läuft vollständig lokal ohne Internet; Cloud-Anbieter benötigen einen API-Key.
          </p>
        </div>

        <div class="flex items-center space-x-2 shrink-0">${statusBadge}</div>
      </div>

      <!-- KONFIGURATIONS FORMULAR -->
      <div class="p-5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <h4 class="text-xs font-bold text-[var(--text-main)] uppercase tracking-wider mb-2">Bevorzugter Anbieter</h4>

        <div>
          <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">LLM-Provider</label>
          <select id="input-llm-provider" class="field">
            ${providerOptions}
          </select>
          <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Der ausgewählte Anbieter wird für alle KI-Funktionen in LuP Studio verwendet.</span>
        </div>

        ${llmProviderPanel('ollama', provider, `
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">Ollama API Endpunkt</label>
              <input type="text" id="input-llm-ollama-endpoint" class="field font-mono" value="${escapeHtml(ollama.endpoint || 'http://localhost:11434')}" placeholder="http://localhost:11434" />
              <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Standard-Port 11434. Im Docker-Container: <code>http://host.docker.internal:11434</code></span>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">Modellname</label>
              <input type="text" id="input-llm-ollama-model" class="field font-mono" value="${escapeHtml(ollama.model || 'qwen2.5-coder:7b')}" placeholder="qwen2.5-coder:7b" list="llm-ollama-models" autocomplete="off" />
              <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Empfohlen: <strong>qwen2.5-coder:7b</strong> für Code- &amp; HTTP-Reasoning.</span>
            </div>
          </div>
        `)}

        ${llmProviderPanel('gemini', provider, `
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">API-Key</label>
              <input type="password" id="input-llm-gemini-apikey" class="field font-mono" value="${escapeHtml(gemini.apiKey || '')}" placeholder="Gemini API-Key" autocomplete="off" />
              <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Erhältlich unter <code>ai.google.dev</code>.</span>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">Modellname</label>
              <input type="text" id="input-llm-gemini-model" class="field font-mono" value="${escapeHtml(gemini.model || 'gemini-2.0-flash')}" placeholder="gemini-2.0-flash" list="llm-gemini-models" autocomplete="off" />
              <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Empfohlen: <strong>gemini-2.0-flash</strong>.</span>
            </div>
          </div>
        `)}

        ${llmProviderPanel('openai', provider, `
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">API-Key</label>
              <input type="password" id="input-llm-openai-apikey" class="field font-mono" value="${escapeHtml(openai.apiKey || '')}" placeholder="OpenAI API-Key" autocomplete="off" />
              <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Erhältlich unter <code>platform.openai.com</code>.</span>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">Modellname</label>
              <input type="text" id="input-llm-openai-model" class="field font-mono" value="${escapeHtml(openai.model || 'gpt-4o-mini')}" placeholder="gpt-4o-mini" list="llm-openai-models" autocomplete="off" />
              <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Empfohlen: <strong>gpt-4o-mini</strong>.</span>
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">Basis-URL (optional)</label>
            <input type="text" id="input-llm-openai-baseurl" class="field font-mono" value="${escapeHtml(openai.baseUrl || '')}" placeholder="https://api.openai.com/v1" />
            <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Leer lassen für die Standard-URL. Für kompatible Gateways (Azure, LocalAI) anpassbar.</span>
          </div>
        `)}

        ${llmProviderPanel('anthropic', provider, `
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">API-Key</label>
              <input type="password" id="input-llm-anthropic-apikey" class="field font-mono" value="${escapeHtml(anthropic.apiKey || '')}" placeholder="Anthropic API-Key" autocomplete="off" />
              <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Erhältlich unter <code>console.anthropic.com</code>.</span>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">Modellname</label>
              <input type="text" id="input-llm-anthropic-model" class="field font-mono" value="${escapeHtml(anthropic.model || 'claude-3-5-sonnet-latest')}" placeholder="claude-3-5-sonnet-latest" list="llm-anthropic-models" autocomplete="off" />
              <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Empfohlen: <strong>claude-3-5-sonnet-latest</strong>.</span>
            </div>
          </div>
        `)}

        ${renderModelDatalist('ollama')}
        ${renderModelDatalist('gemini')}
        ${renderModelDatalist('openai')}
        ${renderModelDatalist('anthropic')}

        <div class="grid grid-cols-2 gap-4 pt-2 border-t border-[var(--border-color)]">
          <div>
            <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">Temperatur (Kreativität vs. Präzision)</label>
            <input type="number" id="input-llm-temp" step="0.05" min="0" max="2" class="field font-mono" value="${temperature}" />
            <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Niedrig (0.1 - 0.2) für deterministische und präzise Fehlerursachen-Analysen.</span>
          </div>

          <div>
            <label class="block text-xs font-semibold text-[var(--text-main)] mb-1">Timeout (Sekunden)</label>
            <input type="number" id="input-llm-timeout" min="5" max="600" class="field font-mono" value="${timeoutSeconds}" />
            <span class="text-[10px] text-[var(--text-muted)] mt-1 block">Max. Antwortzeit für die LLM-Inferenz bei großen HTTP-Payloads.</span>
          </div>
        </div>

        <div class="flex items-center justify-between pt-4 border-t border-[var(--border-color)]">
          <button id="btn-test-llm-conn" class="btn btn-secondary text-xs flex items-center space-x-1.5 py-1.5 px-3">
            <i data-lucide="activity" class="w-3.5 h-3.5"></i>
            <span>Verbindung &amp; Modelle testen</span>
          </button>

          <button id="btn-save-llm-settings" class="btn btn-primary text-xs flex items-center space-x-1.5 py-1.5 px-3">
            <i data-lucide="save" class="w-3.5 h-3.5"></i>
            <span>KI-Einstellungen speichern</span>
          </button>
        </div>
      </div>

      <!-- HILFE & EINRICHTUNGS-ANLEITUNG -->
      <div class="p-5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
          <div class="flex items-center space-x-2 text-purple-400 text-xs font-bold uppercase tracking-wider">
            <i data-lucide="help-circle" class="w-4 h-4"></i>
            <span>LLM-Provider Hilfe, Setup-Guide &amp; Funktionsübersicht</span>
          </div>
          <span class="badge badge-indigo text-[10px] font-mono">Lokal &amp; Cloud</span>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <!-- 1. LOKALER BETRIEB (OLLAMA) -->
          <div class="p-3.5 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2">
            <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="terminal" class="w-3.5 h-3.5 text-purple-400"></i>
              <span>1. Lokaler Betrieb (Ollama) einrichten</span>
            </div>
            <p class="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Installieren Sie Ollama von <code>ollama.com</code> oder per Homebrew und laden Sie das empfohlene Coding-Modell:
            </p>
            <pre class="p-2 rounded bg-[var(--bg-darkest)] border border-[var(--border-color)] text-[11px] font-mono text-purple-300 select-all overflow-x-auto"># macOS Installation (optional)
brew install ollama

# Dienst starten &amp; Modell laden
ollama serve
ollama pull qwen2.5-coder:7b</pre>
          </div>

          <!-- 2. CLOUD-ANBIETER & API-KEYS -->
          <div class="p-3.5 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2">
            <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="key-round" class="w-3.5 h-3.5 text-teal-400"></i>
              <span>2. Cloud-Anbieter &amp; API-Keys</span>
            </div>
            <ul class="text-[11px] text-[var(--text-muted)] space-y-1.5">
              <li>• <strong class="text-[var(--text-main)]">Google Gemini:</strong> API-Key erstellen unter <code>ai.google.dev</code>.</li>
              <li>• <strong class="text-[var(--text-main)]">OpenAI:</strong> API-Key erstellen unter <code>platform.openai.com</code>.</li>
              <li>• <strong class="text-[var(--text-main)]">Anthropic Claude:</strong> API-Key erstellen unter <code>console.anthropic.com</code>.</li>
              <li>• Die Keys werden ausschließlich in Ihren Nutzer-Einstellungen gespeichert.</li>
            </ul>
          </div>

          <!-- 3. WO WIRD DAS LLM IN LUP STUDIO GENUTZT? -->
          <div class="p-3.5 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2">
            <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="sparkles" class="w-3.5 h-3.5 tone-warning-fg"></i>
              <span>3. Wo unterstützt Sie das LLM in LuP Studio?</span>
            </div>
            <ul class="text-[11px] text-[var(--text-muted)] space-y-1.5">
              <li>• <strong class="text-[var(--text-main)]">Flow Studio (Autokorrelation):</strong> Klick auf <em>„Autokorrelation“</em> scannt alle Flow-Requests nach dynamischen Tokens und lässt das LLM passende Extractor-Regeln vorschlagen.</li>
              <li>• <strong class="text-[var(--text-main)]">Flow Studio (KI-Berater im Inspector):</strong> Erklärt einzelne HTTP-Knoten, schlägt Assertions vor und repariert fehlerhafte Korrelationen.</li>
              <li>• <strong class="text-[var(--text-main)]">1-VU Probelauf &amp; HTTP-Diff:</strong> Analysiert fehlgeschlagene Requests (HTTP 401/403/500) im Vergleich zur ursprünglichen HAR-Aufzeichnung.</li>
            </ul>
          </div>

          <!-- 4. FEHLERBEHEBUNG & NETZWERK / DOCKER -->
          <div class="p-3.5 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2">
            <div class="font-bold text-[var(--text-main)] flex items-center gap-1.5">
              <i data-lucide="shield-alert" class="w-3.5 h-3.5 tone-danger-fg"></i>
              <span>4. Fehlerbehebung (Offline / CORS / Docker)</span>
            </div>
            <p class="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Falls <em>„Nicht erreichbar / Offline“</em> angezeigt wird:
            </p>
            <ul class="text-[11px] text-[var(--text-muted)] space-y-1">
              <li>• Ollama: mit <code>curl http://localhost:11434/api/tags</code> prüfen, ob der Dienst antwortet.</li>
              <li>• Ollama im Docker: <code>http://host.docker.internal:11434</code> als Endpunkt nutzen.</li>
              <li>• Cloud: ungültigen/abgelaufenen API-Key und das gewählte Modell prüfen.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 9. HAR AUTO-FILTER & BEREINIGUNGSREGELN EDITOR
 */
export function renderHarFiltersEditor(state) {
  const f = state.harFilterSettings || {
    filterStaticAssets: true,
    ignoredExtensions: '.png, .jpg, .jpeg, .gif, .svg, .webp, .ico, .woff, .woff2, .ttf, .eot, .otf, .css, .map, .mp4, .webm',
    filterTrackingDomains: true,
    blacklistedDomains: 'google-analytics.com, googletagmanager.com, doubleclick.net, facebook.net, connect.facebook.net, hotjar.com, sentry.io, newrelic.com, segment.io, clarita.com, scorecardresearch.com, matomo, piwik',
    stripQueryParams: true,
    ignoredQueryParams: 'utm_source, utm_medium, utm_campaign, utm_term, utm_content, fbclid, gclid, _ga, _gl, mc_cid, mc_eid',
    filterStatus304: true,
    autoCleanOnRecord: true
  };

  return `
    <div class="max-w-4xl space-y-6">
      <!-- HEADER KARTE -->
      <div class="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-1">
        <div class="flex items-center space-x-2">
          <i data-lucide="filter" class="w-5 h-5 text-teal-400"></i>
          <h3 class="text-sm font-bold text-[var(--text-main)]">HAR Auto-Filter &amp; Bereinigungsregeln</h3>
        </div>
        <p class="text-xs text-[var(--text-muted)] leading-relaxed">
          Statische Assets (Bilder, Webfonts, Stylesheets) und Third-Party-Tracker erzeugen unnötigen Ballast in Lasttests. Die hier definierten Filterregeln werden vollautomatisch beim Import und nach Browser-Aufzeichnungen angewendet.
        </p>
      </div>

      <!-- FILTER OPTIONEN -->
      <div class="p-5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-4">
        <h4 class="text-xs font-bold text-[var(--text-main)] uppercase tracking-wider mb-2">Automatisches Filtering</h4>

        <!-- 1. Statische Assets -->
        <div class="space-y-2 pb-3 border-b border-[var(--border-color)]">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="cb-filter-static-assets" ${f.filterStaticAssets ? 'checked' : ''} class="rounded border-[var(--border-color)] text-teal-500 focus:ring-0" />
            <span class="text-xs font-semibold text-[var(--text-main)]">Statische Web-Assets ignorieren (Bilder, Schriften, Stylesheets)</span>
          </label>
          <div class="pl-6">
            <label class="block text-[11px] text-[var(--text-muted)] mb-1">Dateiendungen (Kommagetrennt):</label>
            <textarea id="input-ignored-extensions" rows="2" class="w-full px-3 py-1.5 rounded bg-[var(--bg-input)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono outline-none focus:border-teal-500">${escapeHtml(f.ignoredExtensions || '')}</textarea>
          </div>
        </div>

        <!-- 2. Tracking Domains -->
        <div class="space-y-2 pb-3 border-b border-[var(--border-color)]">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="cb-filter-tracking-domains" ${f.filterTrackingDomains ? 'checked' : ''} class="rounded border-[var(--border-color)] text-teal-500 focus:ring-0" />
            <span class="text-xs font-semibold text-[var(--text-main)]">Tracking-, Telemetrie- &amp; Werbedomains entfernen</span>
          </label>
          <div class="pl-6">
            <label class="block text-[11px] text-[var(--text-muted)] mb-1">Blacklist-Domains / Muster (Kommagetrennt):</label>
            <textarea id="input-blacklisted-domains" rows="2" class="w-full px-3 py-1.5 rounded bg-[var(--bg-input)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono outline-none focus:border-teal-500">${escapeHtml(f.blacklistedDomains || '')}</textarea>
          </div>
        </div>

        <!-- 3. Tracking Query Params -->
        <div class="space-y-2 pb-3 border-b border-[var(--border-color)]">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="cb-strip-query-params" ${f.stripQueryParams ? 'checked' : ''} class="rounded border-[var(--border-color)] text-teal-500 focus:ring-0" />
            <span class="text-xs font-semibold text-[var(--text-main)]">Marketing- &amp; Tracking-URL-Parameter bereinigen</span>
          </label>
          <div class="pl-6">
            <label class="block text-[11px] text-[var(--text-muted)] mb-1">Zu entfernende Query-Parameter:</label>
            <input type="text" id="input-ignored-params" value="${escapeHtml(f.ignoredQueryParams || '')}" class="w-full px-3 py-1.5 rounded bg-[var(--bg-input)] border border-[var(--border-color)] text-xs text-[var(--text-main)] font-mono outline-none focus:border-teal-500" />
          </div>
        </div>

        <!-- 4. Weitere Schalter -->
        <div class="grid grid-cols-2 gap-4 pt-1">
          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="cb-filter-304" ${f.filterStatus304 ? 'checked' : ''} class="rounded border-[var(--border-color)] text-teal-500 focus:ring-0" />
            <span class="text-xs text-[var(--text-main)]">Cache-Hits (HTTP 304 Not Modified) ausfiltern</span>
          </label>

          <label class="flex items-center space-x-2 cursor-pointer">
            <input type="checkbox" id="cb-auto-clean-on-record" ${f.autoCleanOnRecord ? 'checked' : ''} class="rounded border-[var(--border-color)] text-teal-500 focus:ring-0" />
            <span class="text-xs text-[var(--text-main)]">Sofort nach Aufzeichnung automatisch anwenden</span>
          </label>
        </div>

        <div class="flex items-center justify-between pt-4 border-t border-[var(--border-color)]">
          <button id="btn-reset-har-filters" class="btn btn-secondary text-xs flex items-center space-x-1.5 py-1.5 px-3">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span>Standardwerte laden</span>
          </button>

          <button id="btn-save-har-filters" class="btn btn-primary text-xs flex items-center space-x-1.5 py-1.5 px-3">
            <i data-lucide="save" class="w-3.5 h-3.5"></i>
            <span>Filter-Regeln speichern</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

/**
 * 10. KORRELATIONS-REGELN KATALOG (LOADRUNNER ENTERPRISE & EIGENE REGELN)
 */
export function renderCorrelationRulesEditor(state) {
  const rules = state.correlationRulesList || [];
  const activeVendor = state.correlationVendorFilter || 'all';
  const searchQuery = (state.correlationSearchQuery || '').toLowerCase().trim();
  const isEditingCustom = !!(state.isCreatingCustomRule || state.editingCustomRuleId);
  const form = state.customRuleForm || {
    name: '',
    vendor: 'custom',
    varName: '',
    extractorType: 'boundary',
    leftBoundary: '',
    rightBoundary: '',
    extractPath: '',
    description: '',
    sampleResponse: ''
  };
  const testResult = state.customRuleTestResult || null;

  const filteredRules = rules.filter(r => {
    if (activeVendor !== 'all' && r.vendor !== activeVendor) return false;
    if (searchQuery) {
      const hay = `${r.name || ''} ${r.varName || ''} ${r.description || ''} ${r.leftBoundary || ''} ${r.rightBoundary || ''} ${r.extractPath || ''}`.toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });

  const activeCount = rules.filter(r => r.enabled !== false).length;
  const customCount = rules.filter(r => r.isCustom).length;

  const vendorBadgeMap = {
    custom: 'badge-amber',
    microsoft: 'badge-indigo',
    oracle: 'badge-rose',
    sap: 'badge-amber',
    java_ibm: 'badge-emerald',
    oauth_saml: 'badge-indigo',
    web_frameworks: 'badge-slate'
  };

  return `
    <div class="max-w-6xl space-y-4">
      <!-- HEADER KARTE & AKTIONEN -->
      <div class="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-1">
          <div class="flex items-center space-x-2">
            <i data-lucide="git-compare" class="w-5 h-5 tone-primary-fg"></i>
            <h3 class="text-sm font-bold text-[var(--text-main)]">Korrelations-Regeln Katalog (LoadRunner Enterprise &amp; Eigene Regeln)</h3>
            <span class="badge badge-emerald text-[10px] font-mono px-2 py-0.5">${activeCount} / ${rules.length} aktiv</span>
            <span class="badge badge-amber text-[10px] font-mono px-2 py-0.5">${customCount} eigene</span>
          </div>
          <p class="text-xs text-[var(--text-muted)]">
            Bekannte Korrelationsregeln für <strong>Microsoft (.NET ViewState, SharePoint, Entra ID)</strong>, <strong>Oracle (ADF, Siebel, PeopleSoft, APEX)</strong>, <strong>SAP (CSRF, NetWeaver, WebDynpro)</strong>, <strong>Java/IBM</strong> &amp; <strong>OAuth/SAML</strong> sowie Ablageort für Ihre eigenen Extraktionsregeln.
          </p>
        </div>

        <div class="flex items-center flex-wrap gap-2">
          <button id="btn-create-custom-rule" class="btn btn-primary btn-sm flex items-center space-x-1.5 py-1.5 px-3">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i>
            <span>Eigene Regel anlegen</span>
          </button>
          <button id="btn-restore-builtin-corr-rules" class="btn btn-secondary btn-sm flex items-center space-x-1.5 py-1.5 px-2.5" title="Gelöschte oder geänderte Standard-Regeln wiederherstellen">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
            <span>Standard-Katalog wiederherstellen</span>
          </button>
          <button id="btn-export-custom-rules" class="btn btn-secondary btn-sm flex items-center space-x-1.5 py-1.5 px-2.5" title="Eigene Regeln als JSON exportieren">
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Export</span>
          </button>
          <button id="btn-import-custom-rules" class="btn btn-secondary btn-sm flex items-center space-x-1.5 py-1.5 px-2.5" title="Regeln aus JSON-Datei importieren">
            <i data-lucide="upload" class="w-3.5 h-3.5"></i>
            <span>Import</span>
          </button>
          <input type="file" id="input-import-custom-rules-file" accept=".json" class="hidden" />
        </div>
      </div>

      <!-- INLINE EDITOR FÜR EIGENE REGELN + LIVE TESTER (Gemäß AGENTS.md Rule 9 ohne blockierendes Modal) -->
      ${isEditingCustom ? `
        <div id="corr-rule-inline-editor" class="p-4 rounded-lg border-2 tone-primary-bd bg-[var(--bg-card)] shadow-md space-y-4">
          <div class="flex items-center justify-between border-b border-[var(--border-color)] pb-2.5">
            <div class="flex items-center space-x-2">
              <i data-lucide="${state.editingCustomRuleId ? 'edit-3' : 'plus-circle'}" class="w-4 h-4 tone-primary-fg"></i>
              <h4 class="font-bold text-xs text-[var(--text-main)]">
                ${state.editingCustomRuleId ? 'Korrelations-Regel bearbeiten' : 'Neue eigene Korrelations-Regel in Bibliothek anlegen'}
              </h4>
            </div>
            <button id="btn-cancel-custom-rule" class="btn btn-icon p-1 text-[var(--text-muted)] hover:text-[var(--text-main)]" title="Schließen">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div class="md:col-span-2">
              <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Regel-Name *</label>
              <input type="text" id="input-rule-name" value="${escapeHtml(form.name || '')}" placeholder="z.B. Kundenportal Session-Token oder SAP Custom Header" class="field w-full text-xs" />
            </div>
            <div>
              <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Hersteller / Gruppe</label>
              <select id="select-rule-vendor" class="field w-full text-xs cursor-pointer">
                ${CORRELATION_VENDORS.map(v => `
                  <option value="${escapeHtml(v.id)}" ${(form.vendor || 'custom') === v.id ? 'selected' : ''}>${escapeHtml(v.name || v.label || v.id)}</option>
                `).join('')}
              </select>
            </div>
            <div>
              <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Ziel-Variablenname *</label>
              <input type="text" id="input-rule-var-name" value="${escapeHtml(form.varName || '')}" placeholder="z.B. portal_token" class="field w-full font-mono text-xs" />
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Extraktions-Methode</label>
              <select id="select-rule-type" class="field w-full text-xs cursor-pointer">
                <option value="boundary" ${form.extractorType === 'boundary' ? 'selected' : ''}>Left / Right Boundary (LoadRunner Standard)</option>
                <option value="regex" ${form.extractorType === 'regex' ? 'selected' : ''}>Regulärer Ausdruck (RegExp mit Gruppe 1)</option>
                <option value="html_input" ${form.extractorType === 'html_input' ? 'selected' : ''}>HTML Hidden Input (name="...")</option>
                <option value="json_body" ${form.extractorType === 'json_body' ? 'selected' : ''}>JSON Pfad (z.B. data.auth.token)</option>
                <option value="header" ${form.extractorType === 'header' ? 'selected' : ''}>HTTP Response Header (z.B. x-csrf-token)</option>
                <option value="cookie" ${form.extractorType === 'cookie' ? 'selected' : ''}>Set-Cookie Name (z.B. JSESSIONID)</option>
              </select>
            </div>

            ${form.extractorType === 'boundary' ? `
              <div>
                <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Left Boundary (LB) *</label>
                <input type="text" id="input-rule-lb" value="${escapeHtml(form.leftBoundary || '')}" placeholder='z.B. name="__VIEWSTATE" value="' class="field w-full font-mono text-xs" />
              </div>
              <div>
                <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Right Boundary (RB) *</label>
                <input type="text" id="input-rule-rb" value="${escapeHtml(form.rightBoundary || '')}" placeholder='z.B. "' class="field w-full font-mono text-xs" />
              </div>
            ` : `
              <div class="md:col-span-2">
                <label class="block mb-1 font-semibold text-[var(--text-subtle)]">
                  ${form.extractorType === 'regex' ? 'RegExp Muster (mit Capture-Group (...)) *' :
                    form.extractorType === 'html_input' ? 'HTML Input Feldname (name-Attribut) *' :
                    form.extractorType === 'json_body' ? 'JSON-Pfad (Punkt-Notation) *' :
                    form.extractorType === 'header' ? 'Response Header-Name *' : 'Cookie-Name *'}
                </label>
                <input type="text" id="input-rule-path" value="${escapeHtml(form.extractPath || '')}" placeholder="${
                  form.extractorType === 'regex' ? 'z.B. flowToken&quot;:&quot;([^&quot;]+)&quot;' :
                  form.extractorType === 'html_input' ? 'z.B. __RequestVerificationToken' :
                  form.extractorType === 'json_body' ? 'z.B. access_token oder d.__csrf' :
                  form.extractorType === 'header' ? 'z.B. x-csrf-token' : 'z.B. JSESSIONID'
                }" class="field w-full font-mono text-xs" />
              </div>
            `}

            <div>
              <label class="block mb-1 font-semibold text-[var(--text-subtle)]">Kurzbeschreibung</label>
              <input type="text" id="input-rule-desc" value="${escapeHtml(form.description || '')}" placeholder="Optionaler Hinweis..." class="field w-full text-xs" />
            </div>
          </div>

          <!-- LIVE RESPONSE TESTER -->
          <div class="p-3 rounded border border-[var(--border-color)] bg-[var(--bg-subtle)] space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-[11px] font-bold text-[var(--text-main)] flex items-center gap-1.5">
                <i data-lucide="flask-conical" class="w-3.5 h-3.5 tone-accent-fg"></i>
                Live Response-Tester (Muster gegen Beispiel-Response prüfen)
              </span>
              <button id="btn-test-custom-rule" class="btn btn-secondary btn-sm py-0.5 px-2.5 text-[11px] flex items-center gap-1">
                <i data-lucide="play" class="w-3 h-3"></i>
                <span>Regel jetzt testen</span>
              </button>
            </div>
            <textarea id="textarea-rule-sample" rows="2" placeholder='Beispiel-Response-Body oder Header hier einfügen, z.B. <input type="hidden" name="__VIEWSTATE" value="/wEPDwUKMTY1..." />' class="field w-full font-mono text-[11px]">${escapeHtml(form.sampleResponse || '')}</textarea>
            ${testResult ? `
              <div class="px-2.5 py-1.5 rounded text-[11px] font-mono flex items-center gap-2 ${testResult.matched ? 'tone-success-bg tone-success-bd tone-success-fg border' : 'tone-danger-bg tone-danger-bd tone-danger-fg border'}">
                <i data-lucide="${testResult.matched ? 'check-circle' : 'alert-circle'}" class="w-3.5 h-3.5 shrink-0"></i>
                ${testResult.matched
                  ? `<span>Treffer! Extrahierter Wert für <strong>\${${escapeHtml(form.varName || 'var')}}</strong>: <code class="px-1 py-0.5 rounded bg-black/20">${escapeHtml(testResult.value)}</code></span>`
                  : `<span>${escapeHtml(testResult.details || testResult.error || 'Kein Treffer im Beispieltext.')}</span>`
                }
              </div>
            ` : ''}
          </div>

          <div class="flex items-center justify-end space-x-2 pt-2 border-t border-[var(--border-color)]">
            <button id="btn-cancel-custom-rule-bottom" class="btn btn-secondary btn-sm py-1.5 px-3">Abbrechen</button>
            <button id="btn-save-custom-rule" class="btn btn-primary btn-sm py-1.5 px-3 flex items-center space-x-1.5">
              <i data-lucide="save" class="w-3.5 h-3.5"></i>
              <span>Regel in Bibliothek speichern</span>
            </button>
          </div>
        </div>
      ` : ''}

      <!-- VENDOR FILTER PILLS & SUCHE -->
      <div class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] space-y-3">
        <div class="flex flex-wrap items-center gap-1.5">
          <button class="corr-vendor-pill px-2.5 py-1 rounded text-xs font-medium transition flex items-center gap-1.5 ${activeVendor === 'all' ? 'tone-primary-bg-strong tone-primary-fg border tone-primary-bd' : 'bg-[var(--bg-subtle)] text-[var(--text-subtle)] hover:text-[var(--text-main)] border border-[var(--border-color)]'}" data-vendor="all">
            <i data-lucide="layers" class="w-3 h-3"></i>
            <span>Alle (${rules.length})</span>
          </button>
          ${CORRELATION_VENDORS.map(v => {
            const count = rules.filter(r => r.vendor === v.id).length;
            const isSelected = activeVendor === v.id;
            return `
              <button class="corr-vendor-pill px-2.5 py-1 rounded text-xs font-medium transition flex items-center gap-1.5 ${isSelected ? 'tone-primary-bg-strong tone-primary-fg border tone-primary-bd' : 'bg-[var(--bg-subtle)] text-[var(--text-subtle)] hover:text-[var(--text-main)] border border-[var(--border-color)]'}" data-vendor="${escapeHtml(v.id)}">
                <i data-lucide="${escapeHtml(v.icon || 'tag')}" class="w-3 h-3"></i>
                <span>${escapeHtml(v.shortName || v.label || v.name || v.id)} (${count})</span>
              </button>
            `;
          }).join('')}
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div class="relative flex-1 min-w-[240px]">
            <i data-lucide="search" class="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--text-muted)]"></i>
            <input
              type="text"
              id="input-corr-rule-search"
              value="${escapeHtml(state.correlationSearchQuery || '')}"
              placeholder="Regeln nach Name, Variable (__VIEWSTATE, _adf.ctrl-state, x-csrf-token, flowToken) oder Boundary filtern..."
              class="field pl-8 text-xs w-full"
            />
          </div>
          <div class="flex items-center space-x-2 text-xs">
            <button id="btn-enable-all-filtered-rules" class="btn btn-secondary btn-sm py-1 px-2.5 text-[11px]" title="Alle gefilterten Regeln aktivieren">
              Alle sichtbaren aktivieren
            </button>
            <button id="btn-disable-all-filtered-rules" class="btn btn-secondary btn-sm py-1 px-2.5 text-[11px]" title="Alle gefilterten Regeln deaktivieren">
              Alle sichtbaren deaktivieren
            </button>
          </div>
        </div>
      </div>

      <!-- REGEL-TABELLE (KOMPAKTES LAYOUT GEMÄSS AGENTS.MD RULE 9) -->
      <div class="rounded-lg border border-[var(--border-color)] overflow-hidden bg-[var(--bg-card)] shadow-sm">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="border-b border-[var(--border-color)] bg-[var(--bg-darkest)] text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
              <th class="py-2 px-3 w-12 text-center">Aktiv</th>
              <th class="py-2 px-3">Regel &amp; Ziel-Variable</th>
              <th class="py-2 px-3">Hersteller / Paket</th>
              <th class="py-2 px-3">Extraktor &amp; Suchmuster (LB / RB / Pfad)</th>
              <th class="py-2 px-3 text-right w-28">Aktionen</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border-color)]">
            ${filteredRules.length === 0 ? `
              <tr>
                <td colspan="5" class="py-8 text-center text-[var(--text-muted)]">
                  Keine Korrelations-Regeln für diesen Filter gefunden. Legen Sie über „Eigene Regel anlegen“ eine neue Regel an.
                </td>
              </tr>
            ` : filteredRules.map(rule => {
              const vendorObj = CORRELATION_VENDORS.find(v => v.id === rule.vendor) || { name: rule.vendor || 'Custom', label: rule.vendor || 'Custom', shortName: rule.vendor || 'Custom' };
              const vendorShortLabel = vendorObj.shortName || (vendorObj.label || vendorObj.name || 'Custom').split(' ')[0];
              const badgeCls = vendorBadgeMap[rule.vendor] || 'badge-slate';
              const isEnabled = rule.enabled !== false;

              let patternInfo = '';
              if (rule.extractorType === 'boundary') {
                patternInfo = `LB: "${rule.leftBoundary || ''}"  |  RB: "${rule.rightBoundary || ''}"`;
              } else {
                patternInfo = `${rule.extractorType}: ${rule.extractPath || ''}`;
              }

              return `
                <tr class="hover:bg-[var(--bg-hover)] transition ${isEnabled ? '' : 'opacity-50'}">
                  <td class="py-2 px-3 text-center">
                    <input
                      type="checkbox"
                      class="cb-toggle-corr-rule rounded tone-primary-fg cursor-pointer"
                      data-rule-id="${escapeHtml(rule.id)}"
                      ${isEnabled ? 'checked' : ''}
                    />
                  </td>
                  <td class="py-2 px-3">
                    <div class="font-semibold text-[var(--text-main)] flex items-center gap-1.5">
                      <span>${escapeHtml(rule.name)}</span>
                      <code class="px-1.5 py-0 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] font-mono text-[10px] tone-primary-fg">\${${escapeHtml(rule.varName)}}</code>
                    </div>
                    ${rule.description ? `<div class="text-[11px] text-[var(--text-muted)] mt-0.5">${escapeHtml(rule.description)}</div>` : ''}
                  </td>
                  <td class="py-2 px-3">
                    <span class="badge ${badgeCls} text-[10px] px-1.5 py-0.5 font-mono">
                      ${escapeHtml(rule.isCustom ? 'Eigene Regel' : vendorShortLabel)}
                    </span>
                  </td>
                  <td class="py-2 px-3 font-mono text-[11px] text-[var(--text-subtle)] max-w-md truncate" title="${escapeHtml(patternInfo)}">
                    <span class="badge badge-slate text-[9px] uppercase mr-1 px-1 py-0">${escapeHtml(rule.extractorType)}</span>
                    ${escapeHtml(patternInfo)}
                  </td>
                  <td class="py-2 px-3 text-right">
                    <div class="flex items-center justify-end space-x-1">
                      <button type="button" class="btn btn-icon p-1 hover-tone-primary-fg btn-edit-corr-rule" data-rule-id="${escapeHtml(rule.id)}" title="Regel bearbeiten">
                        <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                      </button>
                      <button type="button" class="btn btn-icon p-1 hover-tone-primary-fg btn-clone-corr-rule" data-rule-id="${escapeHtml(rule.id)}" title="Regel duplizieren / als eigene Regel kopieren">
                        <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                      </button>
                      <button type="button" class="btn btn-icon p-1 hover-tone-danger-fg btn-delete-corr-rule" data-rule-id="${escapeHtml(rule.id)}" title="Regel löschen">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/**
 * Renders loading button content while testing an LLM provider connection.
 */
export function renderConnectionTestLoadingTemplate({
  icon = 'loader',
  label = 'Prüfe Verbindung...'
} = {}) {
  return `<i data-lucide="${escapeHtml(icon)}" class="w-3.5 h-3.5 animate-spin"></i><span>${escapeHtml(label)}</span>`;
}

/**
 * Renders escaped <option> elements for an LLM provider model <datalist>.
 */
export function renderModelDatalistOptionsTemplate(models = []) {
  return (models || [])
    .map(model => `<option value="${escapeHtml(model)}"></option>`)
    .join('');
}

