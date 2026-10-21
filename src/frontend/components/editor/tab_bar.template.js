/**
 * Tab-Bar Template (VS Code Look & Feel)
 * Reine Render-Funktion ohne DOM-Zugriffe, Logik oder Event-Listener.
 */

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderTabBarTemplate({
  tabs = [],
  isRecording = false,
  recordingTimer = '',
  activeTab = null
}) {
  const hasActiveTab = !!activeTab;
  const isRecorderTab = activeTab?.type === 'recorder';

  const tabsHtml = tabs.map(tab => {
    const isRecorder = tab.type === 'recorder';
    const isFile = tab.type === 'file';
    const isDiff = tab.type === 'diff';
    const safeName = escapeHtml(tab.name || '');
    const safeTitle = isRecorder 
      ? 'User Flow Recorder (Browser-Aufzeichnung)' 
      : isDiff 
        ? `${safeName} (Git Versionsvergleich)`
        : isFile 
          ? `${safeName} (Testrun-Datei, schreibgeschützt)` 
          : safeName;
    const isJmx = (tab.name || '').endsWith('.jmx');
    const isEventDriven = (tab.name || '').includes('.events.') || (tab.name || '').endsWith('.events.js');
    const isBrowser = (tab.name || '').endsWith('.browser.js');

    const iconName = tab.type === 'har_studio'
      ? 'sliders'
      : (isRecorder ? 'video' : isDiff ? 'git-compare' : isFile ? 'file-text' : (isJmx ? 'feather' : isEventDriven ? 'activity' : isBrowser ? 'globe' : 'zap'));
    const iconClass = isRecorder
      ? 'text-rose-400'
      : isDiff
        ? 'text-amber-400'
        : isFile
          ? (tab.active ? 'text-emerald-400' : 'text-slate-500')
          : isJmx
            ? (tab.active ? 'text-amber-400 font-bold' : 'text-amber-500')
            : isEventDriven
              ? (tab.active ? 'text-purple-400 font-bold' : 'text-purple-400/80')
              : isBrowser
                ? (tab.active ? 'text-cyan-400 font-bold' : 'text-cyan-500')
                : (tab.active ? 'text-emerald-400 font-bold' : 'text-emerald-500/80');

    return `
      <div class="tab editor-tab ${isRecorder ? 'editor-tab-recorder' : ''} ${tab.active ? 'is-active' : ''} group" 
           data-tab-id="${escapeHtml(tab.id)}"
           title="${safeTitle}">
        <i data-lucide="${iconName}" 
           class="w-3.5 h-3.5 ${iconClass} mr-1.5"></i>
        <span class="font-mono text-xs truncate max-w-[140px]">${isRecorder ? (safeName || 'Recorder') : safeName}</span>
        ${tab.isDirty ? '<span class="w-2 h-2 rounded-full bg-amber-400 ml-1.5" title="Ungespeicherte Änderungen"></span>' : ''}
        <button class="btn btn-icon btn-close-tab ml-1.5 p-0.5 opacity-60 hover:opacity-100" data-tab-id="${escapeHtml(tab.id)}" title="Tab schließen">
          <i data-lucide="x" class="w-3 h-3"></i>
        </button>
      </div>
    `;
  }).join('');

  const recordBtnHtml = isRecording
    ? `
      <button id="btn-debug-record" class="btn btn-icon bg-rose-600/20 text-rose-300 border border-rose-500/40 px-2 py-0.5 flex items-center space-x-1.5 rounded" title="Aufnahme läuft (Klick zum Stoppen)">
        <span class="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
        <span class="font-mono text-[10px] font-bold">REC ${escapeHtml(recordingTimer || '')}</span>
      </button>
    `
    : `
      <button id="btn-debug-record" class="btn btn-icon text-slate-300 hover:text-rose-400 hover:bg-rose-500/10" title="User Flow Recorder öffnen (Browser-Aufzeichnung)">
        <i data-lucide="video" class="w-3.5 h-3.5 text-rose-400"></i>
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
          <span class="text-slate-400 p-0.5 cursor-grab opacity-50 flex items-center" title="Debug Toolbar">
            <i data-lucide="grip-vertical" class="w-3.5 h-3.5"></i>
          </span>

          <!-- RECORD BUTTON (ROT / PULSIEREND) -->
          ${recordBtnHtml}

          <div class="h-3.5 w-px bg-[#27272a] mx-0.5"></div>

          <!-- RUN (GRÜN) -->
          <button id="btn-debug-run" class="btn btn-icon btn-debug-run ${hasActiveTab && !isRecorderTab ? '' : 'opacity-30 pointer-events-none'}" title="Ausführen / 1-VU Probelauf (F5)">
            <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
          </button>
          <!-- PAUSE (GELB / AMBER) -->
          <button id="btn-debug-pause" class="btn btn-icon btn-debug-pause ${hasActiveTab && !isRecorderTab ? '' : 'opacity-30 pointer-events-none'}" title="Pausieren (F6)">
            <i data-lucide="pause" class="w-3.5 h-3.5 fill-current"></i>
          </button>
          <!-- STEP OVER (BLAU / SKY) -->
          <button id="btn-debug-step" class="btn btn-icon btn-debug-step ${hasActiveTab && !isRecorderTab ? '' : 'opacity-30 pointer-events-none'}" title="Einzelschritt (Step Over / F10)">
            <i data-lucide="step-forward" class="w-3.5 h-3.5"></i>
          </button>
          <!-- STOP (ROT) -->
          <button id="btn-debug-stop" class="btn btn-icon btn-debug-stop ${hasActiveTab && !isRecorderTab ? '' : 'opacity-30 pointer-events-none'}" title="Stoppen / Abbrechen (Shift+F5)">
            <i data-lucide="square" class="w-3.5 h-3.5 fill-current"></i>
          </button>
        </div>
      </div>
    </div>
  `;
}
