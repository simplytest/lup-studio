/** Explorer-Mixin: Rendering der Baumansicht (Ordner & Skripte). */
import {
  renderOpenFilesSectionTemplate,
  renderWorkspaceTrashSectionTemplate
} from './explorer_tree_render.template.js?v=20261120e';

// Asset-Ordner: unterstützendes Material, das nicht direkt ausgeführt wird.
const ASSET_FOLDER_NAMES = new Set([
  'recordings', 'recipes', 'testdata', 'testdata_local', 'runs', 'runs_local',
  'events', 'manifests', 'har', 'outputs', 'reports', 'logs', 'config', 'fixtures', 'mocks'
]);

export const explorerTreeRenderMixin = {
  renderTreeHtml() {
    if (!this.activeProject) {
      return `
        ${this.renderOpenFilesSection()}
        <div class="h-48 flex flex-col items-center justify-center text-center p-4 tone-neutral-fg">
          <i data-lucide="folder-open" class="w-8 h-8 tone-neutral-fg-subtle mb-2"></i>
          <span class="text-xs">Kein Projekt geöffnet</span>
          <button id="btn-empty-create-proj" class="btn btn-primary btn-sm mt-3">
            Neues Projekt anlegen
          </button>
        </div>
      `;
    }

    const { folders = [], scripts = [] } = this.activeProject;

    let html = '';
    html += this.renderOpenFilesSection();

    // 1. REKURSIVER RENDERER FÜR BENUTZER-ORDNER & UNTERORDNER
    // isAsset = true: alle Dateien anzeigen (HAR, JSON, CSV, ...)
    // isAsset = false: nur ausführbare Skripte (.js, .jmx), keine Flows/HARs
    const renderFolderNode = (folder, depth = 0, isAsset = false) => {
      const isSelected = this.activeFolderId === folder.id
        && !this.activeScriptId
        && this.selectedScriptIds.size === 0;
      const isCollapsed = this.collapsedFolders.has(folder.id);
      const childFolders = folders.filter(f => f.parent_id === folder.id);
      let folderScripts = scripts.filter(s => s.folder_id === folder.id);
      if (!isAsset) {
        // Im Skripte-Bereich: nur ausführbare Skripte, keine Flows/Requests/HARs (Flows oben, Requests & HARs eigene Container)
        folderScripts = folderScripts.filter(s =>
          !(s.name || '').toLowerCase().endsWith('.flow.json')
          && !(s.name || '').toLowerCase().endsWith('.flow')
          && !(s.name || '').toLowerCase().endsWith('.har')
          && !(s.name || '').toLowerCase().endsWith('.requests.json')
        );
      }
      const isRecordings = (folder.name || '').toLowerCase() === 'recordings';

      let folderIcon = isSelected ? 'folder-open' : (isCollapsed ? 'folder' : 'folder-open');
      let folderIconClass = 'w-3.5 h-3.5 shrink-0';
      if (isRecordings) {
        folderIcon = isSelected ? 'disc-3' : (isCollapsed ? 'video' : 'disc');
        folderIconClass += ' tone-danger-fg dark-tone-danger-fg';
      }

      return `
        <div class="space-y-0.5 folder-node" data-folder-id="${folder.id}">
          <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isSelected ? 'is-active' : ''}" 
               data-folder-id="${folder.id}" title="${isRecordings ? 'Aufnahmen-Verzeichnis (HAR-Dateien & DOM-Events)' : (isSelected ? 'Aktiver Zielordner (Klick wechselt zurück zu Skripte)' : 'Klicken, um Ordner auszuwählen')}">
            <div class="flex items-center space-x-1.5 truncate">
              <button class="btn btn-icon btn-toggle-folder p-0.5" data-folder-id="${folder.id}" title="${isCollapsed ? 'Aufklappen' : 'Zuklappen'}">
                <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
              </button>
              <i data-lucide="${folderIcon}" class="${folderIconClass}"></i>
              <span class="font-mono folder-name font-semibold">${folder.name}</span>
            </div>
            <div class="flex items-center space-x-1">
              ${isRecordings ? `
                <button class="btn btn-icon btn-record-in-folder opacity-0 group-hover:opacity-100 hover-tone-danger-fg p-0.5" data-folder-id="${folder.id}" title="Aufnahme in '${folder.name}' starten">
                  <i data-lucide="video" class="w-3 h-3 tone-danger-fg"></i>
                </button>
                <button class="btn btn-icon btn-import-har-to-folder opacity-0 group-hover:opacity-100 hover-tone-warning-fg p-0.5" data-folder-id="${folder.id}" title="HAR-Datei in '${folder.name}' importieren">
                  <i data-lucide="file-up" class="w-3 h-3 tone-warning-fg"></i>
                </button>
                <button class="btn btn-icon btn-open-har-catalog opacity-0 group-hover:opacity-100 hover-tone-primary-fg p-0.5" title="Server-Bibliothek: Vorhandene HAR-Aufnahmen durchsuchen & verknüpfen">
                  <i data-lucide="library" class="w-3 h-3 tone-primary-fg"></i>
                </button>
              ` : `
                <button class="btn btn-icon btn-add-script-to-folder opacity-0 group-hover:opacity-100 hover-tone-primary-fg p-0.5" data-folder-id="${folder.id}" title="Neues Skript in '${folder.name}' erstellen">
                  <i data-lucide="plus" class="w-3 h-3"></i>
                </button>
              `}
              <span class="badge font-mono">${folderScripts.length}</span>
            </div>
          </div>
          ${!isCollapsed ? `
            <div class="folder-children pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
              ${childFolders.map(child => renderFolderNode(child, depth + 1, isAsset)).join('')}
              ${folderScripts.map(script => this.renderScriptItem(script)).join('')}
            </div>
          ` : ''}
        </div>
      `;
    };

    // 2. ROOT-CONTAINER: "Flows", "Skripte" & "Assets"
    const folderIds = new Set(folders.map(f => f.id));
    const rootFolders = folders.filter(f => !f.parent_id || !folderIds.has(f.parent_id));

    // Physical workspace folders are flattened into their matching virtual sections.
    const scriptsFolder = rootFolders.find(f => (f.name || '').toLowerCase() === 'scripts');
    const scriptFolders = rootFolders.filter(f => {
      const name = (f.name || '').toLowerCase();
      return !ASSET_FOLDER_NAMES.has(name) && name !== 'flows' && name !== 'scripts' && name !== 'requests';
    });
    const assetFolders = rootFolders.filter(f => ASSET_FOLDER_NAMES.has((f.name || '').toLowerCase()));
    const scriptsFolderChildren = scriptsFolder
      ? folders.filter(f => f.parent_id === scriptsFolder.id)
      : [];

    // Skripte aufteilen: Flows (.flow.json), Requests (.requests.json), ausführbare Skripte (.js/.jmx), Assets (.har, .json, ...)
    const flowScripts = scripts.filter(s => (s.name || '').toLowerCase().endsWith('.flow.json') || (s.name || '').toLowerCase().endsWith('.flow'));
    const requestScripts = scripts.filter(s => (s.name || '').toLowerCase().endsWith('.requests.json'));
    const executableScripts = scripts.filter(s =>
      (s.name || '').endsWith('.js') || (s.name || '').endsWith('.jmx')
    );
    const rootExecutableScripts = scripts.filter(s => {
      const isExecutable = (s.name || '').endsWith('.js') || (s.name || '').endsWith('.jmx');
      const isAtScriptRoot = !s.folder_id || s.folder_id === scriptsFolder?.id;
      return isExecutable && isAtScriptRoot;
    });

    // 1. "Flows" Container (dedizierter Hauptbereich für alle Flows im Projekt)
    const hasSelectedScript = Boolean(this.activeScriptId) || this.selectedScriptIds.size > 0;
    const isFlowsActive = this.activeFolderId === 'flows' && !hasSelectedScript;
    const isFlowsCollapsed = this.collapsedFolders.has('flows');

    html += `
      <div class="space-y-0.5 folder-node root-folder-node" data-folder-id="flows">
        <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isFlowsActive ? 'is-active' : ''}"
             data-folder-id="flows" title="${isFlowsActive ? 'Flows-Verzeichnis aktiv' : 'Klicken, um Flows auszuwählen'}">
          <div class="flex items-center space-x-1.5 truncate">
            <button class="btn btn-icon btn-toggle-folder p-0.5" data-folder-id="flows" title="${isFlowsCollapsed ? 'Aufklappen' : 'Zuklappen'}">
              <i data-lucide="${isFlowsCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
            </button>
            <i data-lucide="workflow" class="w-3.5 h-3.5 tone-teal-fg shrink-0"></i>
            <span class="font-bold text-xs folder-name text-[var(--text-main)]">Flows</span>
          </div>
          <div class="flex items-center space-x-1">
            <button class="btn btn-icon btn-add-flow-to-project opacity-0 group-hover:opacity-100 hover-tone-primary-fg p-0.5 tone-teal-fg" title="Neuen Flow (.flow.json) anlegen">
              <i data-lucide="plus" class="w-3 h-3"></i>
            </button>
            <span class="badge badge-teal font-mono" title="Flows im Projekt: ${flowScripts.length}">${flowScripts.length}</span>
          </div>
        </div>
        ${!isFlowsCollapsed ? `
          <div class="folder-children pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
            ${flowScripts.length > 0
              ? flowScripts.map(script => this.renderScriptItem(script)).join('')
              : `<div class="px-2 py-1 text-[11px] text-[var(--text-muted)] italic">Keine Flows vorhanden (+ klicken)</div>`}
          </div>
        ` : ''}
      </div>
    `;

    // 1b. "Requests" Container (Request-Sammlungen .requests.json – Postman-fachliche Werkbank)
    const isRequestsActive = this.activeFolderId === 'requests' && !hasSelectedScript;
    const isRequestsCollapsed = this.collapsedFolders.has('requests');

    html += `
      <div class="space-y-0.5 folder-node root-folder-node" data-folder-id="requests">
        <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isRequestsActive ? 'is-active' : ''}"
             data-folder-id="requests" title="${isRequestsActive ? 'Requests-Verzeichnis aktiv' : 'Klicken, um Request-Sammlungen auszuwählen'}">
          <div class="flex items-center space-x-1.5 truncate">
            <button class="btn btn-icon btn-toggle-folder p-0.5" data-folder-id="requests" title="${isRequestsCollapsed ? 'Aufklappen' : 'Zuklappen'}">
              <i data-lucide="${isRequestsCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
            </button>
            <i data-lucide="send" class="w-3.5 h-3.5 tone-teal-fg shrink-0"></i>
            <span class="font-bold text-xs folder-name text-[var(--text-main)]">Requests</span>
          </div>
          <div class="flex items-center space-x-1">
            <button class="btn btn-icon btn-add-requests-to-project opacity-0 group-hover:opacity-100 hover-tone-primary-fg p-0.5 tone-teal-fg" title="Neue Request-Sammlung (.requests.json) anlegen">
              <i data-lucide="plus" class="w-3 h-3"></i>
            </button>
            <span class="badge badge-teal font-mono" title="Request-Sammlungen im Projekt: ${requestScripts.length}">${requestScripts.length}</span>
          </div>
        </div>
        ${!isRequestsCollapsed ? `
          <div class="folder-children pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
            ${requestScripts.length > 0
              ? requestScripts.map(script => this.renderScriptItem(script)).join('')
              : `<div class="px-2 py-1 text-[11px] text-[var(--text-muted)] italic">Keine Request-Sammlungen vorhanden (+ klicken)</div>`}
          </div>
        ` : ''}
      </div>
    `;

    // 2. "Skripte" Container (ausführbare k6 / JMeter Skripte & benutzerdefinierte Unterordner)
    if (rootExecutableScripts.length > 0 || scriptFolders.length > 0 || scriptsFolderChildren.length > 0) {
      const isRootActive = this.activeFolderId === null && !hasSelectedScript;
      const isRootCollapsed = this.collapsedFolders.has('root');

      html += `
        <div class="space-y-0.5 folder-node root-folder-node" data-folder-id="root">
          <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isRootActive ? 'is-active' : ''}"
               data-folder-id="root" title="${isRootActive ? 'Hauptverzeichnis (Skripte) aktiv' : 'Klicken, um Hauptverzeichnis auszuwählen'}">
            <div class="flex items-center space-x-1.5 truncate">
              <button class="btn btn-icon btn-toggle-folder p-0.5" data-folder-id="root" title="${isRootCollapsed ? 'Aufklappen' : 'Zuklappen'}">
                <i data-lucide="${isRootCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
              </button>
              <i data-lucide="${isRootActive ? 'folder-open' : (isRootCollapsed ? 'folder' : 'folder-open')}" class="w-3.5 h-3.5 shrink-0"></i>
              <span class="font-mono folder-name">Skripte</span>
            </div>
            <div class="flex items-center space-x-1">
              <button class="btn btn-icon btn-add-script-to-folder opacity-0 group-hover:opacity-100 hover-tone-primary-fg p-0.5" data-folder-id="root" title="Neues Skript in 'Skripte' erstellen">
                <i data-lucide="plus" class="w-3 h-3"></i>
              </button>
              <span class="badge font-mono" title="Ausführbare Skripte im Projekt: ${executableScripts.length}">${executableScripts.length}</span>
            </div>
          </div>
          ${!isRootCollapsed ? `
            <div class="folder-children pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
              ${scriptFolders.map(folder => renderFolderNode(folder, 0, false)).join('')}
              ${scriptsFolderChildren.map(folder => renderFolderNode(folder, 0, false)).join('')}
              ${rootExecutableScripts.map(script => this.renderScriptItem(script)).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }

    // 3. "Assets" Container (recordings, recipes, testdata, runs, ... – unterstützendes Material)
    if (assetFolders.length > 0) {
      const isAssetsActive = this.activeFolderId === 'assets' && !hasSelectedScript;
      const isAssetsCollapsed = this.collapsedFolders.has('assets');

      html += `
        <div class="space-y-0.5 folder-node root-folder-node" data-folder-id="assets">
          <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isAssetsActive ? 'is-active' : ''}"
               data-folder-id="assets" title="Assets: Aufnahmen, Rezepte, Testdaten, Läufe">
            <div class="flex items-center space-x-1.5 truncate">
              <button class="btn btn-icon btn-toggle-folder p-0.5" data-folder-id="assets" title="${isAssetsCollapsed ? 'Aufklappen' : 'Zuklappen'}">
                <i data-lucide="${isAssetsCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
              </button>
              <i data-lucide="package" class="w-3.5 h-3.5 tone-neutral-fg shrink-0"></i>
              <span class="font-bold text-xs folder-name text-[var(--text-main)]">Assets</span>
            </div>
            <div class="flex items-center space-x-1">
              <span class="badge badge-slate font-mono" title="Asset-Ordner: ${assetFolders.length}">${assetFolders.length}</span>
            </div>
          </div>
          ${!isAssetsCollapsed ? `
            <div class="folder-children pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
              ${assetFolders.map(folder => renderFolderNode(folder, 0, true)).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }

    return html;
  },

  renderOpenFilesSection() {
    const nonFileTabTypes = new Set(['settings', 'recorder', 'recording_wizard']);
    const tabs = (window.app?.tabBar?.tabs || [])
      .filter(tab => !nonFileTabTypes.has(tab.type));
    return renderOpenFilesSectionTemplate(
      tabs,
      this.collapsedFolders.has('external-open-editors')
    );
  },

  renderScriptItem(script) {
    const isHar = (script.name || '').toLowerCase().endsWith('.har');
    const hasRecipe = !!(script.script_options_json?.har_recipe);
    const hasEvents = !!(script.raw_events_json || script.script_options_json?.raw_events_json);

    const rawCompanions = Array.isArray(script.companion_files) ? [...script.companion_files] : [];

    // Fallback: Wenn raw_har_content vorhanden ist, aber noch nicht in companion_files
    if (script.raw_har_content && !rawCompanions.some(c => c.name.endsWith('.har'))) {
      const baseName = script.name.includes('.') ? script.name.substring(0, script.name.lastIndexOf('.')) : script.name;
      rawCompanions.push({ name: `${baseName}.har`, type: 'har', source: 'db' });
    }

    // Deduplizieren nach name
    const uniqueMap = new Map();
    for (const c of rawCompanions) {
      if (!uniqueMap.has(c.name)) uniqueMap.set(c.name, c);
    }
    const allComps = Array.from(uniqueMap.values());

    // Präferenz: Begleitdatei mit passendem Dateinamen-Stamm bevorzugen
    const scriptStem = (script.name.includes('.') ? script.name.substring(0, script.name.lastIndexOf('.')) : script.name).toLowerCase();
    const stemMatches = allComps.filter(c => {
      const compStem = (c.name.includes('.') ? c.name.substring(0, c.name.lastIndexOf('.')) : c.name).toLowerCase();
      return compStem === scriptStem;
    });
    const companion = stemMatches.length > 0 ? stemMatches[0] : (allComps.length > 0 ? allComps[0] : null);
    const hasCompanion = !!companion || hasRecipe;

    const isScriptActive = this.activeScriptId === script.id
      && !this.activeCompanionFile
      && this.selectedScriptIds.size === 0;
    const isCompanionActive = (hasCompanion && companion) && this.activeScriptId === script.id && this.activeCompanionFile === companion.name;

    const runInfo = this.testrunStatuses ? this.testrunStatuses[script.name] : null;
    let dotClass = 'tone-neutral-bg-strong hover-tone-neutral-bg-strong';
    let dotTitle = 'Noch kein Testlauf ausgeführt';

    // Validierungs-Metadaten aus dem Skript (persistent in workspace.json)
    const metaStatus = script.script_options_json?.last_run_status || null;
    const metaRunAt = script.script_options_json?.last_run_at || null;

    if (runInfo) {
      if (runInfo.status === 'ok') {
        dotClass = 'tone-success-solid hover:scale-125 shadow-sm tone-success-shadow';
        dotTitle = `Letzter Testlauf: Erfolgreich (Exit 0, ${runInfo.total_calls} Calls) - Klick öffnet HTTP-Protokoll`;
      } else {
        dotClass = 'tone-danger-solid hover:scale-125 shadow-sm tone-danger-shadow';
        dotTitle = `Letzter Testlauf: Fehlerhaft (Exit ${runInfo.exit_code}, ${runInfo.failed_requests} Fehler) - Klick öffnet HTTP-Protokoll`;
      }
    } else if (metaStatus === 'success') {
      dotClass = 'tone-success-solid hover:scale-125 shadow-sm tone-success-shadow';
      const ts = metaRunAt ? new Date(metaRunAt).toLocaleString() : '';
      dotTitle = `Lokal validiert${ts ? ` (${ts})` : ''} - Klick öffnet HTTP-Protokoll`;
    } else if (metaStatus === 'failed') {
      dotClass = 'tone-danger-solid hover:scale-125 shadow-sm tone-danger-shadow';
      const ts = metaRunAt ? new Date(metaRunAt).toLocaleString() : '';
      dotTitle = `Letzter lokaler Lauf fehlgeschlagen${ts ? ` (${ts})` : ''} - Klick öffnet HTTP-Protokoll`;
    }

    const isMultiSelected = this.selectedScriptIds.has(script.id);

    // Icon & Typ bestimmen
    const isFlow = (script.name || '').toLowerCase().endsWith('.flow.json') || (script.name || '').toLowerCase().endsWith('.flow');
    const isRequests = (script.name || '').toLowerCase().endsWith('.requests.json');
    const isJmx = (script.name || '').endsWith('.jmx');
    const isEventDriven = !isHar && !isJmx && !isFlow && !isRequests && (hasEvents || (script.name || '').endsWith('.events.js') || (script.name || '').includes('.events.') || script.script_options_json?.generation_mode === 'event_driven' || script.script_options_json?.har_recipe?.generation_mode === 'event_driven');
    const isBrowser = (script.name || '').endsWith('.browser.js');

    let scriptIcon = 'zap';
    let scriptIconClass = isScriptActive ? 'tone-success-fg font-bold' : 'tone-success-fg';
    let scriptTypeTitle = 'k6 JavaScript Lasttest-Skript';

    if (isFlow) {
      scriptIcon = 'workflow';
      scriptIconClass = isScriptActive ? 'tone-teal-fg font-bold' : 'tone-teal-fg';
      scriptTypeTitle = 'Luprunner Flow (Visueller Lasttest-Flow .flow.json)';
    } else if (isRequests) {
      scriptIcon = 'send';
      scriptIconClass = isScriptActive ? 'tone-teal-fg font-bold' : 'tone-teal-fg';
      scriptTypeTitle = 'Request-Sammlung (Postman-fachliche API-Werkbank .requests.json)';
    } else if (isHar) {
      scriptIcon = 'radio';
      scriptIconClass = isScriptActive ? 'tone-warning-fg dark-tone-warning-fg' : 'tone-warning-fg dark-tone-warning-fg';
      scriptTypeTitle = 'HAR-Netzwerkaufzeichnung';
    } else if (isJmx) {
      scriptIcon = 'feather';
      scriptIconClass = isScriptActive ? 'tone-warning-fg font-bold' : 'tone-warning-fg';
      scriptTypeTitle = 'Apache JMeter Testplan (.jmx)';
    } else if (isEventDriven) {
      scriptIcon = 'activity';
      scriptIconClass = isScriptActive ? 'tone-accent-fg font-bold' : 'tone-accent-fg';
      scriptTypeTitle = 'Event-Driven Lasttest-Skript (Browser & User-Events)';
    } else if (isBrowser) {
      scriptIcon = 'globe';
      scriptIconClass = isScriptActive ? 'tone-info-fg font-bold' : 'tone-info-fg';
      scriptTypeTitle = 'k6 Browser / Playwright Test';
    }

    const displayName = script.script_options_json?.display_name || script.name;
    const isCustomDisplay = !!(script.script_options_json?.display_name && script.script_options_json.display_name !== script.name);

    return `
      <div class="script-wrapper" data-script-id="${script.id}">
        <div class="script-node script-item group p-1.5 rounded ${isScriptActive ? 'is-active' : ''} ${isMultiSelected ? 'is-multi-selected' : ''} cursor-pointer flex items-center justify-between"
             data-script-id="${script.id}" data-is-har="${isHar ? 'true' : 'false'}" data-is-flow="${isFlow ? 'true' : 'false'}" draggable="true" title="${isHar ? `HAR-Aufnahme '${this.escape(displayName)}' öffnen` : (isFlow ? `Flow '${this.escape(displayName)}' öffnen` : `Skript '${this.escape(displayName)}' öffnen`)}">
          <div class="flex items-center space-x-1.5 truncate">
            <button class="btn-check-script p-0.5 rounded ${isMultiSelected ? 'tone-primary-fg opacity-100' : 'tone-neutral-fg opacity-0 group-hover:opacity-100 hover-tone-primary-fg'} transition-opacity shrink-0 cursor-pointer" 
                    data-script-id="${script.id}" 
                    title="${isMultiSelected ? 'Auswahl abwählen' : 'Skript auswählen'}">
              <i data-lucide="${isMultiSelected ? 'check-square' : 'square'}" class="w-3.5 h-3.5"></i>
            </button>
            ${!isHar ? `
              <button class="btn-script-run-dot w-2 h-2 rounded-full shrink-0 transition-transform cursor-pointer ${dotClass}" 
                      data-script-id="${script.id}" 
                      title="${this.escape(dotTitle)}"></button>
            ` : `
              <span class="w-2 h-2 rounded-full tone-warning-solid dark-tone-warning-bg-strong shrink-0" title="Aufgezeichnetes HAR"></span>
            `}
            <i data-lucide="${scriptIcon}" class="w-3.5 h-3.5 ${scriptIconClass} shrink-0"></i>
            <span class="truncate ${isCustomDisplay ? 'font-sans font-medium tone-neutral-fg-strong' : 'font-mono'}" 
                  title="${this.escape(displayName)}">
              ${this.escape(displayName)}
            </span>
          </div>
          <div class="flex items-center space-x-1 shrink-0">
            ${isFlow ? `
              <span class="badge badge-teal text-[9px] px-1.5 py-0.5 rounded font-mono font-semibold cursor-pointer btn-open-flow-studio hover:brightness-110" 
                    data-script-id="${script.id}" 
                    title="Im Flow Studio öffnen">
                FLOW
              </span>
            ` : (isRequests ? `
              <span class="badge badge-teal text-[9px] px-1.5 py-0.5 rounded font-mono font-semibold"
                    title="Request-Sammlung – in der Request-Werkbank öffnen">
                REQ
              </span>
            ` : (isHar ? `
              ${hasEvents ? `
                <span class="badge badge-indigo text-[9px] px-1 py-0.2 rounded font-mono" title="Enthält Browser-DOM Events für k6 Browser">Events</span>
              ` : ''}
              <button class="btn btn-icon btn-convert-har-to-flow p-0.5 opacity-80 hover:opacity-100 tone-teal-fg" 
                      data-script-id="${script.id}" 
                      title="Direkt als Flow öffnen (Flow Studio)">
                <i data-lucide="workflow" class="w-3.5 h-3.5 tone-teal-fg"></i>
              </button>
              <span class="badge badge-amber text-[9px] px-1.5 py-0.5 rounded font-mono font-semibold cursor-pointer btn-open-har-studio hover:brightness-110" 
                    data-script-id="${script.id}" 
                    title="Im HAR Studio öffnen">
                HAR
              </span>
            ` : (hasCompanion ? `
              <span class="badge ${isCompanionActive ? 'badge-amber is-active ring-1 tone-warning-ring' : 'badge-slate'} badge-har cursor-pointer hover-tone-warning-bd" 
                    data-script-id="${script.id}" 
                    data-companion-name="${companion ? companion.name : ''}"
                    title="Klicken, um HAR Studio / Rezept zu öffnen">
                HAR
              </span>
            ` : '')))}
          </div>
        </div>
      </div>
    `;
  },

  /**
   * Ordnet einen Papierkorb-Eintrag einem der Baum-Container
   * (flows | requests | scripts | assets) zu.
   */
  classifyTrashEntry(entry) {
    const path = (entry.original_path || entry.name || '').toLowerCase();
    const segments = path.split('/').filter(Boolean);
    const base = segments.length ? segments[segments.length - 1] : path;
    const top = segments.length ? segments[0] : '';

    if (entry.kind === 'directory') {
      if (top === 'flows') return 'flows';
      if (top === 'requests') return 'requests';
      if (ASSET_FOLDER_NAMES.has(top)) return 'assets';
      return 'scripts';
    }
    if (base.endsWith('.flow.json') || base.endsWith('.flow')) return 'flows';
    if (base.endsWith('.requests.json')) return 'requests';
    if (base.endsWith('.js') || base.endsWith('.jmx') || base.endsWith('.ts') || base.endsWith('.py')) return 'scripts';
    return 'assets';
  },

  /** Rendert den Papierkorb als Baum: gelöschte Elemente in Flows/Requests/Skripte/Assets. */
  renderTrashTreeHtml() {
    if (this.trashLoading) {
      return '<div class="explorer-trash-state" role="status">Papierkorb wird geladen…</div>';
    }
    if (this.trashError) {
      return `<div class="explorer-trash-state is-error" role="alert">${this.escape(this.trashError)}</div>`;
    }
    if (!this.activeProject) {
      return this.renderWorkspaceTrashSection();
    }

    const entries = Array.isArray(this.trashEntries) ? this.trashEntries : [];
    const buckets = { flows: [], requests: [], scripts: [], assets: [] };
    for (const entry of entries) {
      buckets[this.classifyTrashEntry(entry)].push(entry);
    }

    const sections = [
      { key: 'flows', title: 'Flows', icon: 'workflow', iconClass: 'tone-teal-fg', badgeClass: 'badge-teal', emptyText: 'Keine gelöschten Flows' },
      { key: 'requests', title: 'Requests', icon: 'send', iconClass: 'tone-teal-fg', badgeClass: 'badge-teal', emptyText: 'Keine gelöschten Request-Sammlungen' },
      { key: 'scripts', title: 'Skripte', icon: 'file-code', iconClass: 'tone-success-fg', badgeClass: 'badge-slate', emptyText: 'Keine gelöschten Skripte' },
      { key: 'assets', title: 'Assets', icon: 'package', iconClass: 'tone-neutral-fg', badgeClass: 'badge-slate', emptyText: 'Keine gelöschten Assets' }
    ];

    return sections
      .map((section) => this.renderTrashSection(section, buckets[section.key]))
      .join('') + this.renderWorkspaceTrashSection();
  },

  renderWorkspaceTrashSection() {
    const entries = Array.isArray(this.workspaceTrashEntries) ? this.workspaceTrashEntries : [];
    return renderWorkspaceTrashSectionTemplate(entries);
  },

  /** Rendert einen einklappbaren Papierkorb-Container mit seinen gelöschten Elementen. */
  renderTrashSection(section, items) {
    const collapseKey = `trash:${section.key}`;
    const isCollapsed = this.collapsedFolders.has(collapseKey);
    return `
      <div class="space-y-0.5">
        <div class="trash-section-header px-2 py-1 rounded flex items-center justify-between transition" data-trash-section="${collapseKey}" title="${section.title} – gelöschte Elemente">
          <div class="flex items-center space-x-1.5 truncate">
            <button class="btn btn-icon btn-trash-toggle p-0.5" data-trash-section="${collapseKey}" title="${isCollapsed ? 'Aufklappen' : 'Zuklappen'}">
              <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
            </button>
            <i data-lucide="${section.icon}" class="w-3.5 h-3.5 ${section.iconClass} shrink-0"></i>
            <span class="font-bold text-xs folder-name text-[var(--text-main)]">${section.title}</span>
          </div>
          <span class="badge ${section.badgeClass} font-mono" title="${section.title}: ${items.length}">${items.length}</span>
        </div>
        ${!isCollapsed ? `
          <div class="folder-children pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
            ${items.length > 0
              ? items.map((entry) => this.renderTrashItem(entry, section.key)).join('')
              : `<div class="px-2 py-1 text-[11px] text-[var(--text-muted)] italic">${section.emptyText}</div>`}
          </div>
        ` : ''}
      </div>
    `;
  },

  /** Rendert eine einzelne gelöschte Datei/einen Ordner mit Inline-Aktionen. */
  renderTrashItem(entry, sectionKey) {
    const isDir = entry.kind === 'directory';
    const icon = isDir
      ? 'folder'
      : (sectionKey === 'flows' ? 'workflow' : sectionKey === 'requests' ? 'send' : sectionKey === 'assets' ? 'file' : 'file-code');
    const iconClass = isDir ? 'tone-warning-fg' : 'tone-neutral-fg';
    const entryId = this.escape(entry.id);
    const label = this.escape(entry.name);
    const path = this.escape(entry.original_path || entry.name);
    return `
      <div class="trash-node group p-1.5 rounded flex items-center justify-between cursor-pointer"
           data-trash-entry-id="${entryId}"
           data-trash-kind="${isDir ? 'directory' : 'file'}"
           title="${path}">
        <div class="flex items-center space-x-1.5 truncate">
          <i data-lucide="${icon}" class="w-3.5 h-3.5 ${iconClass} shrink-0"></i>
          <span class="truncate font-mono">${label}</span>
          <span class="trash-node-path truncate">${path}</span>
        </div>
        <div class="flex items-center space-x-1 shrink-0 opacity-0 group-hover:opacity-100">
          <button class="btn btn-icon btn-restore-trash p-0.5 tone-success-fg"
                  data-trash-entry-id="${entryId}"
                  title="Wiederherstellen" aria-label="'${label}' wiederherstellen">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
          </button>
          <button class="btn btn-icon btn-purge-trash p-0.5 tone-danger-fg"
                  data-trash-entry-id="${entryId}"
                  title="Endgültig löschen" aria-label="'${label}' endgültig löschen">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }
};
