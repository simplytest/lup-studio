/**
 * Tab-Bar Komponente (Multi-Tab Verwaltung wie in VS Code)
 * Mit VS Code Debug/Execution Leiste (Run, Pause, Step Over, Stop)
 */

import { renderTabBarTemplate } from './tab_bar.template.js?v=20261120d';

export class TabBar {
  constructor(onTabChange, onDebugAction, onOpenHarStudio, onOpenRecorder, onStopRecorder) {
    this.onTabChange = onTabChange;
    this.onDebugAction = onDebugAction;
    this.onOpenHarStudio = onOpenHarStudio;
    this.onOpenRecorder = onOpenRecorder;
    this.onStopRecorder = onStopRecorder;
    this.tabs = [];
    this.isRecording = false;
    this.recordingTimer = '';
  }

  render(container) {
    if (container) this.container = container;
    if (!this.container) return;

    const activeTab = this.getActiveTab();
    this.container.innerHTML = renderTabBarTemplate({
      tabs: this.tabs,
      isRecording: this.isRecording,
      recordingTimer: this.recordingTimer,
      activeTab
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents();
    window.dispatchEvent(new Event('luprunner:open-editors-changed'));
  }

  bindEvents() {
    this.container.querySelectorAll('.editor-tab').forEach(tabEl => {
      tabEl.addEventListener('click', (e) => {
        if (e.target.closest('.btn-close-tab')) return;
        const tabId = tabEl.getAttribute('data-tab-id');
        this.setActive(tabId);
      });
    });

    this.container.querySelectorAll('.btn-close-tab').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tabId = btn.getAttribute('data-tab-id');
        this.closeTab(tabId);
      });
    });

    // Debug Action Buttons
    const setupDebugBtn = (id, type) => {
      const btn = this.container.querySelector(id);
      if (btn) {
        btn.onclick = () => {
          const active = this.getActiveTab();
          if (this.onDebugAction) {
            this.onDebugAction(type, active);
          }
        };
      }
    };

    setupDebugBtn('#btn-debug-run', 'run');
    setupDebugBtn('#btn-debug-pause', 'pause');
    setupDebugBtn('#btn-debug-step', 'step');
    setupDebugBtn('#btn-debug-stop', 'stop');

    // Record Action Button in Execution Toolbar
    const btnRecord = this.container.querySelector('#btn-debug-record');
    if (btnRecord) {
      btnRecord.onclick = () => {
        if (this.isRecording && this.onStopRecorder) {
          this.onStopRecorder();
        } else if (this.onOpenRecorder) {
          this.onOpenRecorder();
        }
      };
    }

    // Globale Tastenkombinationen (F5 = Run, Shift+F5 = Stop)
    if (!this._hasBoundShortcuts) {
      this._hasBoundShortcuts = true;
      window.addEventListener('keydown', (e) => {
        if (e.key === 'F5') {
          e.preventDefault();
          const active = this.getActiveTab();
          if (e.shiftKey) {
            if (this.onDebugAction) this.onDebugAction('stop', active);
          } else {
            if (this.onDebugAction) this.onDebugAction('run', active);
          }
        }
      });
    }
  }

  openTab(script) {
    const displayName = script.script_options_json?.display_name || script.name;
    let tab = this.tabs.find(t => String(t.id) === String(script.id));
    if (!tab) {
      tab = {
        id: script.id,
        name: displayName,
        script: script,
        content: script.content,
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.name = displayName;
      tab.script = script;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openExternalFileTab({ name, content = '', sourceId = null } = {}) {
    if (!name) return null;
    let tab = sourceId
      ? this.tabs.find(item => item.isExternalFile && item.sourceId === sourceId)
      : null;

    if (!tab) {
      const id = `external_${globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(16).slice(2)}`}`;
      const script = { id, name, content, isExternalFile: true };
      tab = {
        id,
        name,
        script,
        content,
        type: 'external_file',
        isExternalFile: true,
        sourceId,
        isDirty: false,
        active: true
      };
      this.tabs.forEach(item => { item.active = false; });
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(item => { item.active = false; });
      tab.active = true;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
    return tab;
  }

  openHarStudioTab(script, existingRecipe = null, targetScript = null) {
    const tabId = `har_studio_${script.id}`;
    const displayName = script.script_options_json?.display_name || script.name;
    const targetDisplayName = targetScript?.script_options_json?.display_name || targetScript?.name;
    const tabName = targetScript 
      ? `Rezept: ${targetDisplayName}` 
      : `HAR: ${displayName}`;

    let tab = this.tabs.find(t => String(t.id) === String(tabId));
    if (!tab) {
      tab = {
        id: tabId,
        name: tabName,
        script: script,
        existingRecipe: existingRecipe,
        targetScript: targetScript,
        type: 'har_studio',
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.name = tabName;
      tab.script = script;
      tab.existingRecipe = existingRecipe;
      tab.targetScript = targetScript;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openFlowStudioTab(script, flowData = null) {
    const tabId = `flow_studio_${script?.id || 'new'}`;
    const displayName = script?.script_options_json?.display_name || script?.name;
    const tabName = displayName || (flowData?.meta?.name ? `${flowData.meta.name}.flow.json` : 'Neuer Flow.flow.json');

    let tab = this.tabs.find(t => String(t.id) === String(tabId));
    if (!tab) {
      tab = {
        id: tabId,
        name: tabName,
        script: script,
        flowData: flowData,
        type: 'flow_studio',
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.name = tabName;
      tab.script = script;
      if (flowData) tab.flowData = flowData;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openRequestWorkbenchTab(script) {
    const tabId = `request_workbench_${script?.id || 'new'}`;
    const displayName = script?.script_options_json?.display_name || script?.name;
    const tabName = displayName || 'Neue Request-Sammlung.requests.json';

    let tab = this.tabs.find(t => String(t.id) === String(tabId));
    if (!tab) {
      tab = {
        id: tabId,
        name: tabName,
        script: script,
        type: 'request_workbench',
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.name = tabName;
      tab.script = script;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openManifestTab(content) {
    const tabId = 'workspace_manifest';
    let tab = this.tabs.find(t => String(t.id) === tabId);
    if (!tab) {
      tab = {
        id: tabId,
        name: 'workspace.json',
        script: { id: tabId, name: 'workspace.json' },
        content: content,
        type: 'manifest',
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.content = content;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openReadOnlyFileTab(filename, content) {
    const tabId = `file_${filename}`;
    let tab = this.tabs.find(t => String(t.id) === String(tabId));
    if (!tab) {
      tab = {
        id: tabId,
        name: filename,
        script: { id: tabId, name: filename },
        content: content,
        type: 'file',
        isReadOnly: true,
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.content = content;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openDiffTab(filePath, staged, oldContent, newContent) {
    const tabId = `diff_${staged ? 'staged' : 'working'}_${filePath}`;
    const filename = filePath.split('/').pop();
    const tabName = `Diff: ${filename} (${staged ? 'Index' : 'Working Tree'})`;
    let tab = this.tabs.find(t => String(t.id) === String(tabId));
    if (!tab) {
      tab = {
        id: tabId,
        name: tabName,
        type: 'diff',
        filePath,
        staged,
        oldContent,
        newContent,
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.oldContent = oldContent;
      tab.newContent = newContent;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openRecorderTab(project, folderId = null) {
    const tabId = 'recorder_tab';
    let tab = this.tabs.find(t => String(t.id) === String(tabId));
    if (!tab) {
      tab = {
        id: tabId,
        name: 'Recorder: Neuer Flow',
        type: 'recorder',
        project: project,
        folderId: folderId,
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.project = project;
      tab.folderId = folderId;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openRecordingWizardTab(project, script = null) {
    const tabId = 'recording_wizard_tab';
    const displayName = script?.script_options_json?.display_name || script?.name;
    const tabName = displayName
      ? `Wizard: ${displayName}`
      : 'Wizard: Recording → Flow';
    let tab = this.tabs.find(t => String(t.id) === String(tabId));
    if (!tab) {
      tab = {
        id: tabId,
        name: tabName,
        type: 'recording_wizard',
        project: project,
        script: script,
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
      tab.name = tabName;
      tab.project = project;
      tab.script = script;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  openSettingsTab() {
    const tabId = 'settings_tab';
    let tab = this.tabs.find(t => String(t.id) === String(tabId));
    if (!tab) {
      tab = {
        id: tabId,
        name: 'Einstellungen',
        type: 'settings',
        isDirty: false,
        active: true
      };
      this.tabs.forEach(t => t.active = false);
      this.tabs.push(tab);
    } else {
      this.tabs.forEach(t => t.active = false);
      tab.active = true;
    }

    this.render();
    if (this.onTabChange) this.onTabChange(tab);
  }

  setRecordingState(isRecording, timerText = '') {
    this.isRecording = isRecording;
    this.recordingTimer = timerText;
    this.render();
  }

  closeTab(tabId, activateNext = true) {
    const idx = this.tabs.findIndex(t => String(t.id) === String(tabId));
    if (idx === -1) return;

    const wasActive = this.tabs[idx].active;
    const [closedTab] = this.tabs.splice(idx, 1);
    if (closedTab?.sourceId) {
      window.luprunnerFiles?.releaseExternal?.(closedTab.sourceId)?.catch?.(() => {});
    }

    if (activateNext && wasActive && this.tabs.length > 0) {
      const nextTab = this.tabs[Math.max(0, idx - 1)];
      nextTab.active = true;
      this.render();
      if (this.onTabChange) this.onTabChange(nextTab);
    } else {
      this.render();
      if (activateNext && this.tabs.length === 0 && this.onTabChange) {
        this.onTabChange(null);
      }
    }
  }

  closeTabsForScript(scriptId) {
    if (!scriptId) return;
    const matchingTabs = this.tabs.filter(t => 
      String(t.script?.id) === String(scriptId) ||
      String(t.id) === String(scriptId) ||
      String(t.id) === `har_${scriptId}`
    );
    matchingTabs.forEach(t => this.closeTab(t.id, true));
  }

  setActive(tabId) {
    this.tabs.forEach(t => t.active = (String(t.id) === String(tabId)));
    this.render();
    const active = this.getActiveTab();
    if (active && this.onTabChange) this.onTabChange(active);
  }

  getActiveTab() {
    return this.tabs.find(t => t.active) || null;
  }

  markDirty(tabId, isDirty) {
    const tab = this.tabs.find(t => String(t.id) === String(tabId));
    if (tab && tab.isDirty !== isDirty) {
      tab.isDirty = isDirty;
      this.render();
    }
  }
}
