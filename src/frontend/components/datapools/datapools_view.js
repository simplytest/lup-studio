/**
 * datapools_view.js
 * Controller für das Testdaten-Management (TDM) mit Redis.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (User Rule 1).
 * 
 * Beachtet strikt User Rule 4 (Styleguide):
 *   - 4-Bereiche-Architektur (Tree links, Data Grid Mitte, Inspector rechts, Log unten)
 *   - Dynamische Splitter (Sidebar-Splitter und Inspector-Splitter)
 *   - Minimalismus & hoher barrierefreier Kontrast
 */

import { apiFetch } from '../../services/api_client.js';
import {
  renderDatapoolsSidebarTemplate,
  renderDatapoolsMainTemplate
} from './datapools_view.template.js';

import { datapoolsSidebarEventsMixin } from './datapools_sidebar_events.js';
import { datapoolsMainEventsMixin } from './datapools_main_events.js';
import { datapoolsDataActionsMixin } from './datapools_data_actions.js';
import { datapoolsPoolModalsMixin } from './datapools_pool_modals.js';
import { datapoolsDbMixin } from './datapools_db.js';
import { datapoolsSqlWizardMixin } from './datapools_sql_wizard.js';
import { datapoolsLuaMixin } from './datapools_lua.js';

export class DatapoolsView {
  constructor() {
    this.sidebarContainer = null;
    this.mainContainer = null;
    this.modalContainer = null;
    this.sqlMonacoInstance = null;
    this.luaMonacoInstance = null;
    this.luaSearchQuery = '';

    this.instances = [];
    this.pools = [];
    this.recipes = [];
    this.expandedPoolIds = new Set();
    this.selectedStepId = null;
    this.selectedPoolId = null;
    this.selectedInstanceId = null;

    // Grid State
    this.gridData = null; // { columns: [], rows: [], total_rows, page, page_size, total_pages }
    this.page = 1;
    this.pageSize = 50;

    // UI & Splitter State
    this.searchQuery = '';
    this.sidebarWidth = 280;
    this.inspectorWidth = 320;
    this.isInspectorOpen = true;
    this.activeColumnName = null;

    this.isLoading = false;
    this.currentUser = null;

    // In-Place View State (Modalfrei)
    this.activeMainView = 'grid'; // 'grid' oder 'sql_wizard'
    this.isEditingName = false;

    // DB Verbindungen & SQL Studio State
    this.dbConnections = [];
    this.wizardState = {
      selectedConnectionId: null,
      schemas: {},
      loadingSchemas: {},
      schemaErrors: {},
      expandedTables: true,
      expandedViews: true,
      sqlQuery: '',
      previewData: null,
      isPreviewLoading: false,
      targetMode: 'current',
      writeMode: 'append',
      newPoolName: '',
      isImporting: false
    };

    // Lua Script Bibliothek State
    this.luaScripts = [];
    this.activeLuaScriptId = null;
    this.isNewLuaScript = false;
    this.luaTestResult = null;
    this.activeLuaCategory = 'Alle';
  }

  mount(mainContainer, sidebarContainer) {
    this.mainContainer = mainContainer;
    this.sidebarContainer = sidebarContainer;
    this._ensureModalContainer();
    this.loadData();
  }

  setCurrentUser(user) {
    this.currentUser = user;
  }

  _ensureModalContainer() {
    let el = document.getElementById('datapools-modal-container');
    if (!el) {
      el = document.createElement('div');
      el.id = 'datapools-modal-container';
      document.body.appendChild(el);
    }
    this.modalContainer = el;
  }

  async loadData() {
    this.isLoading = true;
    try {
      // 1. Instanzen, Pools, Rezepte (Historie) & Lua-Skripte laden
      const [instRes, poolsRes, luaRes, recipesRes] = await Promise.all([
        apiFetch('/api/v1/tdm/instances'),
        apiFetch('/api/v1/tdm/pools'),
        apiFetch('/api/v1/tdm/lua-scripts'),
        apiFetch('/api/v1/tdm/recipes')
      ]);

      if (instRes.ok) this.instances = await instRes.json();
      if (poolsRes.ok) this.pools = await poolsRes.json();
      if (luaRes.ok) this.luaScripts = await luaRes.json();
      if (recipesRes && recipesRes.ok) this.recipes = await recipesRes.json();

      if (!this.selectedInstanceId && this.instances.length > 0) {
        const def = this.instances.find(i => i.is_default) || this.instances[0];
        this.selectedInstanceId = def.id;
      }

      if (!this.selectedPoolId && this.pools.length > 0) {
        this.selectedPoolId = this.pools[0].id;
      }

      if (this.selectedPoolId) {
        this.expandedPoolIds.add(String(this.selectedPoolId));
        await this.loadGridData();
      }
    } catch (err) {
      console.error('[TDM] Fehler beim Laden:', err);
    } finally {
      this.isLoading = false;
      this.render();
    }
  }

  async loadGridData() {
    if (!this.selectedPoolId) {
      this.gridData = null;
      return;
    }

    try {
      const res = await apiFetch(`/api/v1/tdm/pools/${this.selectedPoolId}/grid?page=${this.page}&page_size=${this.pageSize}`);
      if (res.ok) {
        this.gridData = await res.json();
        const cols = this.gridData.columns || [];
        if (!this.activeColumnName && cols.length > 0) {
          this.activeColumnName = cols[0].column_name;
        }
      } else {
        this.gridData = null;
      }
    } catch (err) {
      console.error('[TDM] Fehler beim Laden des Grids:', err);
      this.gridData = null;
    }
  }

  render() {
    this.renderSidebar();
    this.renderMain();
    this.refreshIcons();
  }

  renderSidebar() {
    if (!this.sidebarContainer) return;
    this.sidebarContainer.innerHTML = renderDatapoolsSidebarTemplate({
      instances: this.instances,
      pools: this.pools,
      recipes: this.recipes,
      selectedPoolId: this.selectedPoolId,
      selectedInstanceId: this.selectedInstanceId,
      selectedStepId: this.selectedStepId,
      searchQuery: this.searchQuery,
      sidebarWidth: this.sidebarWidth,
      expandedPoolIds: this.expandedPoolIds
    });

    this._bindSidebarEvents();
  }

  renderMain() {
    if (!this.mainContainer) return;
    const currentPool = this.pools.find(p => String(p.id) === String(this.selectedPoolId)) || null;

    if (this.activeMainView === 'sql_wizard') {
      this.renderSqlWizard(currentPool);
      return;
    }

    if (this.activeMainView === 'lua_library') {
      this.renderLuaLibraryView(currentPool);
      return;
    }

    this.mainContainer.innerHTML = renderDatapoolsMainTemplate({
      pool: currentPool,
      gridData: this.gridData,
      isLoading: this.isLoading,
      isInspectorOpen: this.isInspectorOpen,
      inspectorWidth: this.inspectorWidth,
      activeColumnName: this.activeColumnName,
      isEditingName: this.isEditingName,
      luaScripts: this.luaScripts || []
    });

    this._bindMainEvents(currentPool);
  }

  refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  closeModal() {
    if (this.modalContainer) {
      this.modalContainer.innerHTML = '';
    }
  }
}

Object.assign(
  DatapoolsView.prototype,
  datapoolsDataActionsMixin,
  datapoolsPoolModalsMixin,
  datapoolsDbMixin,
  datapoolsSqlWizardMixin,
  datapoolsLuaMixin,
  datapoolsSidebarEventsMixin,
  datapoolsMainEventsMixin
);
