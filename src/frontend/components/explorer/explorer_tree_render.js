/** Explorer-Mixin: Rendering der Baumansicht (Ordner & Skripte). */
export const explorerTreeRenderMixin = {
  renderTreeHtml() {
    if (!this.activeProject) {
      return `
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
    const rootScripts = scripts.filter(s => !s.folder_id);

    let html = '';

    // 1. REKURSIVER RENDERER FÜR BENUTZER-ORDNER & UNTERORDNER
    const renderFolderNode = (folder, depth = 0) => {
      const isSelected = this.activeFolderId === folder.id;
      const isCollapsed = this.collapsedFolders.has(folder.id);
      const childFolders = folders.filter(f => f.parent_id === folder.id);
      const folderScripts = scripts.filter(s => s.folder_id === folder.id);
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
            <div class="pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
              ${childFolders.map(child => renderFolderNode(child, depth + 1)).join('')}
              ${folderScripts.map(script => this.renderScriptItem(script)).join('')}
            </div>
          ` : ''}
        </div>
      `;
    };

    // 2. ROOT-CONTAINER: "Flows", "recordings" & "Skripte"
    const folderIds = new Set(folders.map(f => f.id));
    const rootFolders = folders.filter(f => !f.parent_id || !folderIds.has(f.parent_id));

    // Recordings-Ordner
    const recFolder = rootFolders.find(f => (f.name || '').toLowerCase() === 'recordings');
    const recFolderId = recFolder ? recFolder.id : null;
    const scriptRootFolders = rootFolders.filter(f => (f.name || '').toLowerCase() !== 'recordings');

    // Skripte aufteilen: Flows (.flow.json), Recordings (.har / recordings folder), Reguläre Skripte (.js / .jmx)
    const flowScripts = scripts.filter(s => (s.name || '').toLowerCase().endsWith('.flow.json') || (s.name || '').toLowerCase().endsWith('.flow'));
    const recScripts = scripts.filter(s => s.folder_id === recFolderId || (s.name || '').toLowerCase().endsWith('.har'));
    const regularScripts = scripts.filter(s => !flowScripts.includes(s) && !recScripts.includes(s));
    const rootRegularScripts = rootScripts.filter(s => !flowScripts.includes(s) && !recScripts.includes(s));

    // 1. "Flows" Container (dedizierter Hauptbereich für alle Flows im Projekt)
    const isFlowsActive = (this.activeFolderId === 'flows');
    const isFlowsCollapsed = this.collapsedFolders.has('flows');

    html += `
      <div class="space-y-0.5 folder-node root-folder-node" data-folder-id="flows">
        <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition ${isFlowsActive ? 'is-active' : ''}"
             data-folder-id="flows" title="${isFlowsActive ? 'Flows-Verzeichnis aktiv' : 'Klicken, um Flows auszuwählen'}">
          <div class="flex items-center space-x-1.5 truncate">
            <button class="btn btn-icon btn-toggle-folder p-0.5" data-folder-id="flows" title="${isFlowsCollapsed ? 'Aufklappen' : 'Zuklappen'}">
              <i data-lucide="${isFlowsCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
            </button>
            <i data-lucide="workflow" class="w-3.5 h-3.5 text-teal-400 shrink-0"></i>
            <span class="font-bold text-xs folder-name text-[var(--text-main)]">Flows</span>
          </div>
          <div class="flex items-center space-x-1">
            <button class="btn btn-icon btn-add-flow-to-project opacity-0 group-hover:opacity-100 hover-tone-primary-fg p-0.5 text-teal-400" title="Neuen Flow (.flow.json) anlegen">
              <i data-lucide="plus" class="w-3 h-3"></i>
            </button>
            <span class="badge badge-teal font-mono" title="Flows im Projekt: ${flowScripts.length}">${flowScripts.length}</span>
          </div>
        </div>
        ${!isFlowsCollapsed ? `
          <div class="pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
            ${flowScripts.length > 0
              ? flowScripts.map(script => this.renderScriptItem(script)).join('')
              : `<div class="px-2 py-1 text-[11px] text-[var(--text-muted)] italic">Keine Flows vorhanden (+ klicken)</div>`}
          </div>
        ` : ''}
      </div>
    `;

    // 2. "recordings" Container (auf gleicher oberster Ebene)
    if (recFolder) {
      html += renderFolderNode(recFolder);
    } else if (recScripts.length > 0) {
      const isRecCollapsed = this.collapsedFolders.has('recordings');
      html += `
        <div class="space-y-0.5 folder-node root-folder-node" data-folder-id="recordings">
          <div class="folder-header group px-2 py-1 rounded cursor-pointer flex items-center justify-between transition"
               data-folder-id="recordings" title="Recordings">
            <div class="flex items-center space-x-1.5 truncate">
              <button class="btn btn-icon btn-toggle-folder p-0.5" data-folder-id="recordings" title="${isRecCollapsed ? 'Aufklappen' : 'Zuklappen'}">
                <i data-lucide="${isRecCollapsed ? 'chevron-right' : 'chevron-down'}" class="w-3.5 h-3.5 shrink-0"></i>
              </button>
              <i data-lucide="video" class="w-3.5 h-3.5 tone-warning-fg shrink-0"></i>
              <span class="font-bold text-xs folder-name text-[var(--text-main)]">Recordings</span>
            </div>
            <div class="flex items-center space-x-1">
              <span class="badge badge-amber font-mono" title="Aufnahmen: ${recScripts.length}">${recScripts.length}</span>
            </div>
          </div>
          ${!isRecCollapsed ? `
            <div class="pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
              ${recScripts.map(script => this.renderScriptItem(script)).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }

    // 3. "Skripte" Container (reguläre k6 / JMeter Skripte & benutzerdefinierte Unterordner)
    if (regularScripts.length > 0 || scriptRootFolders.length > 0) {
      const isRootActive = (this.activeFolderId === null);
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
              <span class="badge font-mono" title="Skripte im Projekt: ${regularScripts.length}">${regularScripts.length}</span>
            </div>
          </div>
          ${!isRootCollapsed ? `
            <div class="pl-3.5 border-l border-[var(--border-color)] ml-2 space-y-0.5">
              ${scriptRootFolders.map(folder => renderFolderNode(folder)).join('')}
              ${rootRegularScripts.map(script => this.renderScriptItem(script)).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }

    return html;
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

    const isScriptActive = this.activeScriptId === script.id && !this.activeCompanionFile;
    const isCompanionActive = (hasCompanion && companion) && this.activeScriptId === script.id && this.activeCompanionFile === companion.name;

    const runInfo = this.testrunStatuses ? this.testrunStatuses[script.name] : null;
    let dotClass = 'tone-neutral-bg-strong hover-tone-neutral-bg-strong';
    let dotTitle = 'Noch kein Testlauf ausgeführt';

    if (runInfo) {
      if (runInfo.status === 'ok') {
        dotClass = 'tone-success-solid hover:scale-125 shadow-sm tone-success-shadow';
        dotTitle = `Letzter Testlauf: Erfolgreich (Exit 0, ${runInfo.total_calls} Calls) - Klick öffnet HTTP-Protokoll`;
      } else {
        dotClass = 'tone-danger-solid hover:scale-125 shadow-sm tone-danger-shadow';
        dotTitle = `Letzter Testlauf: Fehlerhaft (Exit ${runInfo.exit_code}, ${runInfo.failed_requests} Fehler) - Klick öffnet HTTP-Protokoll`;
      }
    }

    const isMultiSelected = this.selectedScriptIds.has(script.id);

    // Icon & Typ bestimmen
    const isFlow = (script.name || '').toLowerCase().endsWith('.flow.json') || (script.name || '').toLowerCase().endsWith('.flow');
    const isJmx = (script.name || '').endsWith('.jmx');
    const isEventDriven = !isHar && !isJmx && !isFlow && (hasEvents || (script.name || '').endsWith('.events.js') || (script.name || '').includes('.events.') || script.script_options_json?.generation_mode === 'event_driven' || script.script_options_json?.har_recipe?.generation_mode === 'event_driven');
    const isBrowser = (script.name || '').endsWith('.browser.js');

    let scriptIcon = 'zap';
    let scriptIconClass = isScriptActive ? 'tone-success-fg font-bold' : 'tone-success-fg';
    let scriptTypeTitle = 'k6 JavaScript Lasttest-Skript';

    if (isFlow) {
      scriptIcon = 'workflow';
      scriptIconClass = isScriptActive ? 'text-teal-400 font-bold' : 'text-teal-400';
      scriptTypeTitle = 'Luprunner Flow (Visueller Lasttest-Flow .flow.json)';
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
        <div class="script-node script-item group p-1.5 rounded ${isScriptActive ? 'is-active' : ''} ${isMultiSelected ? 'ring-1 ring-[var(--border-color)] bg-[var(--bg-hover)] font-semibold' : ''} cursor-pointer flex items-center justify-between"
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
            ` : (isHar ? `
              ${hasEvents ? `
                <span class="badge badge-indigo text-[9px] px-1 py-0.2 rounded font-mono" title="Enthält Browser-DOM Events für k6 Browser">Events</span>
              ` : ''}
              <button class="btn btn-icon btn-convert-har-to-flow p-0.5 opacity-80 hover:opacity-100 hover:text-teal-400" 
                      data-script-id="${script.id}" 
                      title="Direkt als Flow öffnen (Flow Studio)">
                <i data-lucide="workflow" class="w-3.5 h-3.5 text-teal-400"></i>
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
            ` : ''))}
          </div>
        </div>
      </div>
    `;
  }
};
