/**
 * Exercises Explorer context-menu builders without mounting Electron or a DOM.
 */
import { explorerContextMenuMixin } from '../../src/frontend/components/explorer/explorer_context_menu.js';
import { explorerProjectOpsMixin } from '../../src/frontend/components/explorer/explorer_project_ops.js';
import { renderOpenFilesSectionTemplate } from '../../src/frontend/components/explorer/explorer_tree_render.template.js';

function captureFileMenu(script, area = 'scripts') {
  const context = {
    activeProject: { id: 'workspace-1', engine_type: 'k6', folders: [] },
    showingTrash: false,
    contextMenu: {
      open(_x, _y, items) {
        context.items = items;
      }
    },
    exportWorkspaceFile(file) {
      context.exportedFile = file;
    },
    openScript() {},
    openHarStudioForScript() {},
    newItemModal: { open() {} },
  };

  explorerContextMenuMixin.openSharedObjectMenu.call(
    context,
    { clientX: 10, clientY: 10 },
    { kind: 'script', script, area }
  );
  return context;
}

function describeItems(items) {
  return items.map(item => ({
    label: item.label || null,
    section: item.section || null,
    separator: Boolean(item.separator),
    disabled: Boolean(item.disabled),
    danger: Boolean(item.danger),
  }));
}

function main() {
  const script = {
    id: 'script-1',
    name: 'load.js',
    script_options_json: {},
  };
  const fileMenu = captureFileMenu(script);
  fileMenu.items.find(item => item.label === 'Datei exportieren…').action();

  const flowMenu = captureFileMenu({
    id: 'flow-1',
    name: 'artifact.data',
    script_options_json: { file_type: 'flow' },
  });
  const harMenu = captureFileMenu({
    id: 'har-1',
    name: 'recording.data',
    script_options_json: { file_type: 'har' },
  });

  const externalCalls = [];
  globalThis.window = {
    luprunnerFiles: { openExternal() {} },
    app: { openExternalFile: () => externalCalls.push('open') },
  };
  const workspaceMenu = explorerProjectOpsMixin.buildWorkspaceActionMenu.call({
    activeProject: null,
    showingTrash: false,
    currentUser: null,
  });
  workspaceMenu.find(item => item.label === 'Externe Datei öffnen…').action();
  const externalEditorMarkup = renderOpenFilesSectionTemplate([
    { id: 'external-1', name: 'outside.js', active: true, isDirty: false, isExternalFile: true },
    { id: 'script-1', name: 'load.js', active: false, isDirty: false },
  ]);

  const result = {
    file_menu: describeItems(fileMenu.items),
    flow_menu: describeItems(flowMenu.items),
    har_menu: describeItems(harMenu.items),
    export_target_id: fileMenu.exportedFile?.id || null,
    external_open_calls: externalCalls,
    workspace_menu: describeItems(workspaceMenu),
    external_editor_has_import_action: externalEditorMarkup.includes('data-import-open-editor-tab-id="external-1"')
      && !externalEditorMarkup.includes('data-import-open-editor-tab-id="script-1"'),
    open_editor_group_contains_workspace_file: externalEditorMarkup.includes('data-open-editor-tab-id="script-1"'),
    open_editor_group_contains_external_file: externalEditorMarkup.includes('data-open-editor-tab-id="external-1"'),
    open_editor_group_shows_both_files: externalEditorMarkup.includes('badge badge-slate font-mono">2</span>'),
  };
  process.stdout.write(JSON.stringify(result));
}

try {
  main();
} catch (error) {
  process.stderr.write(String(error?.stack || error));
  process.exitCode = 1;
}
