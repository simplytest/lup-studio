/**
 * Tab-Bar Template (VS Code Look & Feel)
 * Reine Render-Funktion ohne DOM-Zugriffe, Logik oder Event-Listener.
 */

import { escapeHtml } from '../../utils/html.js';

export function renderTabBarTemplate({
  tabs = [],
  isRecording = false,
  recordingTimer = '',
  activeTab = null
}) {
  const hasActiveTab = !!activeTab;
  const isRecorderTab = activeTab?.type === 'recorder';
  const isSettingsTab = activeTab?.type === 'settings';
  const canRunActiveTab = hasActiveTab
    && !isRecorderTab
    && !isSettingsTab
    && !activeTab?.isExternalFile;

  const tabsHtml = tabs.map(tab => {
    const isSettings = tab.type === 'settings';
    const isRecorder = tab.type === 'recorder';
    const isWizard = tab.type === 'recording_wizard';
    const isFile = tab.type === 'file';
    const isDiff = tab.type === 'diff';
    const isManifest = tab.type === 'manifest';
    const isExternalFile = tab.isExternalFile;
    const safeName = escapeHtml(tab.name || '');
    const safeTitle = isSettings
      ? 'Globale Einstellungen & Benutzerverwaltung'
      : isWizard
        ? '6-Stufen Recording-to-Flow Wizard (Dual-HAR & Korrelation)'
        : isRecorder 
          ? 'User Flow Recorder (Browser-Aufzeichnung)' 
          : isDiff 
            ? `${safeName} (Git Versionsvergleich)`
            : isManifest
              ? `${safeName} (Workspace-Manifest, zentraler Index)`
              : isExternalFile
                ? `${safeName} (extern geöffnet, nicht im Workspace)`
              : isFile 
                ? `${safeName} (Testrun-Datei, schreibgeschützt)` 
                : safeName;
    const isFlow = tab.type === 'flow_studio' || (tab.name || '').endsWith('.flow.json') || (tab.name || '').endsWith('.flow');
    const isJmx = (tab.name || '').endsWith('.jmx');
    const isEventDriven = (tab.name || '').includes('.events.') || (tab.name || '').endsWith('.events.js');
    const isBrowser = (tab.name || '').endsWith('.browser.js');

    const iconName = isSettings
      ? 'settings'
      : isWizard
        ? 'wand-2'
        : (isFlow
          ? 'workflow'
          : (tab.type === 'har_studio'
            ? 'sliders'
              : (isRecorder ? 'video' : isDiff ? 'git-compare' : isManifest ? 'file-json' : isExternalFile ? 'external-link' : isFile ? 'file-text' : (isJmx ? 'feather' : isEventDriven ? 'activity' : isBrowser ? 'globe' : 'zap'))));
    const iconClass = isSettings
      ? (tab.active ? 'tone-info-fg font-bold' : 'tone-info-fg')
      : isWizard
        ? (tab.active ? 'tone-accent-fg font-bold' : 'tone-accent-fg')
        : (isFlow
        ? (tab.active ? 'text-teal-400 font-bold' : 'text-teal-400')
        : (isRecorder
          ? 'tone-danger-fg'
          : isDiff
            ? 'tone-warning-fg'
            : isManifest
              ? (tab.active ? 'tone-info-fg font-bold' : 'tone-info-fg')
            : isExternalFile
              ? (tab.active ? 'tone-neutral-fg-strong font-bold' : 'tone-neutral-fg')
            : isFile
              ? (tab.active ? 'tone-success-fg' : 'tone-neutral-fg')
              : isJmx
                ? (tab.active ? 'tone-warning-fg font-bold' : 'tone-warning-fg')
                : isEventDriven
                  ? (tab.active ? 'tone-accent-fg font-bold' : 'tone-accent-fg')
                  : isBrowser
                    ? (tab.active ? 'tone-info-fg font-bold' : 'tone-info-fg')
                    : (tab.active ? 'tone-success-fg font-bold' : 'tone-success-fg')));

    return `
      <div class="tab editor-tab ${isRecorder ? 'editor-tab-recorder' : ''} ${tab.active ? 'is-active' : ''} group" 
           data-tab-id="${escapeHtml(tab.id)}"
           title="${safeTitle}">
        <i data-lucide="${iconName}" 
           class="w-3.5 h-3.5 ${iconClass} mr-1.5"></i>
        <span class="font-mono text-xs truncate max-w-[140px]">${isRecorder ? (safeName || 'Recorder') : safeName}</span>
        ${tab.isDirty ? '<span class="w-2 h-2 rounded-full tone-warning-bg-strong ml-1.5" title="Ungespeicherte Änderungen"></span>' : ''}
        <button class="btn btn-icon btn-close-tab ml-1.5 p-0.5 opacity-60 hover:opacity-100" data-tab-id="${escapeHtml(tab.id)}" title="Tab schließen">
          <i data-lucide="x" class="w-3 h-3"></i>
        </button>
      </div>
    `;
  }).join('');

  const recordBtnHtml = isRecording
    ? `
      <button id="btn-debug-record" class="btn btn-icon tone-danger-bg-strong tone-danger-fg border tone-danger-bd px-2 py-0.5 flex items-center space-x-1.5 rounded" title="Aufnahme läuft (Klick zum Stoppen)">
        <span class="w-2 h-2 rounded-full tone-danger-solid animate-pulse"></span>
        <span class="font-mono text-[10px] font-bold">REC ${escapeHtml(recordingTimer || '')}</span>
      </button>
    `
    : `
      <button id="btn-debug-record" class="btn btn-icon tone-neutral-fg-strong hover-tone-danger-fg hover-tone-danger-bg" title="User Flow Recorder öffnen (Browser-Aufzeichnung)">
        <i data-lucide="video" class="w-3.5 h-3.5 tone-danger-fg"></i>
      </button>
    `;

  return `
    <div class="h-9 bg-[#141418] border-b border-[#27272a] flex items-center justify-between select-none overflow-x-auto shrink-0 relative z-10">
      <!-- Tabs Liste -->
      <div class="flex items-center h-full overflow-x-auto no-scrollbar">
        ${tabsHtml}
      </div>

      <!-- Rechte VS Code Debug / Execution Toolbar -->
      <div class="flex items-center space-x-2 px-3 shrink-0" id="debug-toolbar">
        <div class="flex items-center space-x-0.5 panel px-1 py-0.5 shadow-sm">
          <span class="tone-neutral-fg p-0.5 cursor-grab opacity-50 flex items-center" title="Debug Toolbar">
            <i data-lucide="grip-vertical" class="w-3.5 h-3.5"></i>
          </span>

          <!-- RECORD BUTTON (ROT / PULSIEREND) -->
          ${recordBtnHtml}

          <div class="h-3.5 w-px bg-[#27272a] mx-0.5"></div>

          <!-- RUN (GRÜN) -->
          <button id="btn-debug-run" class="btn btn-icon btn-debug-run ${canRunActiveTab ? '' : 'is-disabled'}" ${canRunActiveTab ? '' : 'disabled'} title="Ausführen / 1-VU Probelauf (F5)">
            <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
          </button>
          <!-- PAUSE (GELB / AMBER) -->
          <button id="btn-debug-pause" class="btn btn-icon btn-debug-pause ${canRunActiveTab ? '' : 'is-disabled'}" ${canRunActiveTab ? '' : 'disabled'} title="Pausieren (F6)">
            <i data-lucide="pause" class="w-3.5 h-3.5 fill-current"></i>
          </button>
          <!-- STEP OVER (BLAU / SKY) -->
          <button id="btn-debug-step" class="btn btn-icon btn-debug-step ${canRunActiveTab ? '' : 'is-disabled'}" ${canRunActiveTab ? '' : 'disabled'} title="Einzelschritt (Step Over / F10)">
            <i data-lucide="step-forward" class="w-3.5 h-3.5"></i>
          </button>
          <!-- STOP (ROT) -->
          <button id="btn-debug-stop" class="btn btn-icon btn-debug-stop ${canRunActiveTab ? '' : 'is-disabled'}" ${canRunActiveTab ? '' : 'disabled'} title="Stoppen / Abbrechen (Shift+F5)">
            <i data-lucide="square" class="w-3.5 h-3.5 fill-current"></i>
          </button>
        </div>
      </div>
    </div>
  `;
}
