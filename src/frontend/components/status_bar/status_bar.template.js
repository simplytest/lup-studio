/**
 * status_bar.template.js
 * Reines HTML-Template für die persistente Statusleiste ganz unten (VS Code Look & Feel).
 * Strikte Clean-Code-Trennung: Reine Renderfunktion ohne DOM-Zugriffe oder Business-Logik.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderStatusBarTemplate({
  branch = 'main',
  changesCount = 0,
  projectName = '',
  projectIcon = '',
  activeFileName = '',
  engineType = 'k6',
  agents = { ready: 0, busy: 0, offline: 0, standby: 0 },
  version = '',
  buildDate = '',
  theme = 'dark'
}) {
  const safeBranch = escapeHtml(branch);
  const safeProjectName = escapeHtml(projectName);
  const safeActiveFileName = escapeHtml(activeFileName);
  const safeEngineType = escapeHtml(engineType);

  const rawVersion = String(version || '').trim();
  const versionLabel = rawVersion
    ? (rawVersion.startsWith('v') ? rawVersion : `v${rawVersion}`)
    : 'dev';
  const safeVersionLabel = escapeHtml(versionLabel);
  const safeBuildDate = escapeHtml(String(buildDate || '').trim());
  const versionTitle = escapeHtml(
    `Laufende Version ${rawVersion || 'dev'}${safeBuildDate ? ` · Build ${buildDate}` : ''}`
  );

  return `
    <footer class="h-6 bg-[#101014] border-t border-[#27272a] px-2.5 flex items-center justify-between text-[11px] tone-neutral-fg select-none shrink-0 font-mono z-30">
      <!-- LINKE SEITE: LUPRUNNER VERSION, GIT, PROJEKT & DATEI -->
      <div class="flex items-center space-x-2.5 overflow-hidden">
        <!-- 1. Luprunner Logo & Version -->
        <div class="flex items-center space-x-1.5 tone-neutral-fg-strong font-sans cursor-default shrink-0" title="${versionTitle}">
          <div class="w-3.5 h-3.5 rounded-full tone-primary-solid flex items-center justify-center text-[9px] font-bold text-white shadow-sm">L</div>
          <span class="font-bold tracking-wider tone-neutral-fg-strong">luprunner</span>
          <span class="text-[10px] tone-neutral-fg font-mono" id="status-version">${safeVersionLabel}</span>
          ${safeBuildDate ? `<span class="text-[10px] tone-neutral-fg-subtle font-mono" id="status-build-date">· ${safeBuildDate}</span>` : ''}
        </div>

        <span class="tone-neutral-fg-subtle shrink-0">|</span>

        <!-- 2. Aktiver Teststand & unveröffentlichte Änderungen -->
        <button class="btn btn-ghost btn-sm shrink-0" title="Aktiver Teststand">
          <i data-lucide="layers" class="w-3 h-3 tone-primary-fg"></i>
          <span class="font-semibold tone-neutral-fg-strong" id="status-git-branch">${safeBranch}</span>
        </button>

        <button class="btn btn-ghost btn-sm shrink-0" title="Nicht veröffentlichte Änderungen">
          <i data-lucide="circle-dot" class="w-3 h-3 tone-warning-fg"></i>
          <span class="tone-warning-fg font-semibold" id="status-git-changes">${changesCount}</span>
        </button>

        <span class="tone-neutral-fg-subtle shrink-0">|</span>

        <!-- 3. Aktives Projekt & Aktuelle Datei -->
        <div class="flex items-center space-x-1 tone-neutral-fg-strong truncate" id="status-project-file">
          <span class="tone-neutral-fg-strong font-medium truncate" id="status-active-project">
            ${projectIcon ? projectIcon + ' ' : ''}${safeProjectName || 'Kein Projekt'}
          </span>
          ${safeActiveFileName ? `
            <span class="tone-neutral-fg-subtle">/</span>
            <span class="tone-primary-fg font-semibold truncate flex items-center space-x-1" id="status-active-file">
              <i data-lucide="file-code" class="w-3 h-3 tone-primary-fg shrink-0"></i>
              <span class="truncate">${safeActiveFileName}</span>
            </span>
          ` : ''}
        </div>
      </div>

      <!-- RECHTE SEITE: CLUSTER AGENTEN STATUS, ENGINE, UTF-8 & UHRZEIT -->
      <div class="flex items-center space-x-2.5 tone-neutral-fg shrink-0">
        <!-- 1. Cluster Agenten Status (Rot / Gelb / Grün / Grau) -->
        <button id="btn-status-cluster-agents" class="btn btn-ghost btn-sm shrink-0 hover-tone-neutral-bg-strong transition-colors" title="Lasttest-Cluster & Agenten-Status (Klicken für Detail-View)">
          <i data-lucide="server" class="w-3 h-3 tone-neutral-fg"></i>
          <span class="tone-neutral-fg hidden sm:inline">Cluster:</span>
          <div class="flex items-center space-x-1.5 font-mono" id="status-agent-dots">
            <!-- Grün (Bereit) -->
            <span class="flex items-center space-x-0.5 tone-success-fg" title="${agents.ready} Agenten bereit (IDLE)">
              <span class="w-1.5 h-1.5 rounded-full tone-success-solid inline-block animate-pulse"></span>
              <span>${agents.ready}</span>
            </span>
            <!-- Gelb (Ausgelastet) -->
            <span class="flex items-center space-x-0.5 tone-warning-fg" title="${agents.busy} Agenten aktiv / ausgelastet">
              <span class="w-1.5 h-1.5 rounded-full tone-warning-solid inline-block"></span>
              <span>${agents.busy}</span>
            </span>
            <!-- Rot (Offline / Fehler) -->
            <span class="flex items-center space-x-0.5 tone-danger-fg" title="${agents.offline} Agenten offline">
              <span class="w-1.5 h-1.5 rounded-full tone-danger-solid inline-block"></span>
              <span>${agents.offline}</span>
            </span>
            <!-- Grau (Standby / Deaktiviert) -->
            <span class="flex items-center space-x-0.5 tone-neutral-fg" title="${agents.standby} Agenten deaktiviert / standby">
              <span class="w-1.5 h-1.5 rounded-full tone-neutral-solid inline-block"></span>
              <span>${agents.standby}</span>
            </span>
          </div>
        </button>

        <span class="tone-neutral-fg-subtle">|</span>

        <!-- 2. Engine -->
        <span class="hover-tone-neutral-fg-strong cursor-default uppercase font-mono text-[10px]" id="status-engine">${safeEngineType}</span>

        <span class="tone-neutral-fg-subtle">|</span>

        <!-- 3. Codierung -->
        <span class="hover-tone-neutral-fg-strong cursor-default">UTF-8</span>

        <span class="tone-neutral-fg-subtle">|</span>

        <!-- 4. Design-Umschalter (Hell / Dunkel) -->
        <button id="btn-status-theme-toggle" class="btn btn-ghost btn-sm shrink-0" title="Design wechseln (Hell / Dunkel)">
          <i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}" class="w-3 h-3 ${theme === 'dark' ? 'tone-warning-fg' : 'tone-primary-fg'}"></i>
          <span class="font-sans hidden sm:inline">${theme === 'dark' ? 'Hell' : 'Dunkel'}</span>
        </button>

        <span class="tone-neutral-fg-subtle">|</span>

        <!-- 5. Live Datum & Uhrzeit -->
        <div class="flex items-center space-x-1 tone-neutral-fg-strong">
          <i data-lucide="clock" class="w-3 h-3 tone-neutral-fg"></i>
          <span id="status-live-datetime">--.--.----, --:--:--</span>
        </div>
      </div>
    </footer>
  `;
}
