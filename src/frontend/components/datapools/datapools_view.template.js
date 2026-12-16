/**
 * datapools_view.template.js
 * Barrel-Modul: Re-Export der Template-Funktionen für das Testdaten-Management (TDM) mit Redis.
 * Die eigentlichen Templates liegen thematisch aufgeteilt in ./templates/.
 *
 * Strikte Clean-Code-Trennung (User Rule 1): Reines HTML, keine DOM-Zugriffe, keine Event-Listener.
 */

export { renderDatapoolsSidebarTemplate } from './templates/datapools_sidebar.template.js';
export { renderDatapoolsMainTemplate } from './templates/datapools_main.template.js';
export { renderDatapoolsInspectorTemplate } from './templates/datapools_inspector.template.js';
export {
  renderImportCsvModalTemplate,
  renderCreatePoolModalTemplate,
  renderInsertAdjacentColumnModalTemplate,
  renderRenameColumnModalTemplate,
  renderRenamePoolModalTemplate
} from './templates/datapools_pool_modals.template.js';
export {
  renderTestLogicalRowModalTemplate,
  renderCodeSnippetModalTemplate,
  renderK6SnippetModalTemplate
} from './templates/datapools_test_modals.template.js';
export {
  renderDbConnectionsModalTemplate,
  renderSqlQueryModalTemplate,
  renderSqlPreviewTable,
  renderDbConnTestButtonLabelTemplate,
  renderDbConnTestResultBoxTemplate,
  renderDbConnTestStatusPillTemplate,
  renderIconLabelButtonTemplate
} from './templates/datapools_conn_modals.template.js';
export { renderDatapoolsSqlWizardTemplate } from './templates/datapools_sql_wizard.template.js';
export {
  LUA_BOILERPLATES,
  renderLuaTestResultTemplate,
  renderLuaLibraryModalTemplate,
  renderLuaLibraryViewTemplate
} from './templates/datapools_lua.template.js';
export { renderRecipeStepDetailModalTemplate } from './templates/datapools_recipe.template.js';
