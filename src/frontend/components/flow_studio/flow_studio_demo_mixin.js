/**
 * flow_studio_demo_mixin.js
 * Demo-Flow-Generierung und Layout-Persistenz für das Flow Studio (AGENTS.md Regel 1 & 4).
 * Modularisiert für saubere Dateigrößen.
 */

import { createEmptyFlow, insertNode } from '../../../shared/flow/ir/ir_model.js';

export const flowStudioDemoMixin = {
  _loadLayoutSettings() {
    try {
      const raw = localStorage.getItem('luprunner.flowStudio.layout');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  },

  _saveLayoutSettings() {
    try {
      localStorage.setItem('luprunner.flowStudio.layout', JSON.stringify({
        paletteWidth: this.paletteWidth,
        paletteCollapsed: this.paletteCollapsed,
        activePhaseTab: this.activePhaseTab,
        editorWidth: this.editorWidth,
        editorHeight: this.editorHeight
      }));
    } catch (e) {
      console.warn('Layout-Einstellungen konnten nicht gespeichert werden:', e);
    }
  },

  _createDemoFlow() {
    let flow = createEmptyFlow('ECommerce_Checkout_Flow');
    flow.testdata.push({ name: 'users', source: { type: 'redis', pool: 'perf_users' } });

    // Init: Testdaten ziehen & Login Request (POST)
    flow = insertNode(flow, {
      id: 'n_init_td',
      type: 'data.fetch',
      config: { testdata: 'users' },
      position: { x: 60, y: 130 },
      wires: [['n_init_login']]
    }, { section: 'init' });

    flow = insertNode(flow, {
      id: 'n_init_login',
      type: 'http.request',
      name: 'Login API',
      config: {
        method: 'POST',
        url: '{{ base_url }}/api/login',
        headers: { 'Content-Type': 'application/json' },
        body: { type: 'json', content: '{\n  "user": "{{ users.name }}",\n  "pass": "secret"\n}' },
        extract: [{ type: 'boundary', left: 'token":"', right: '"', var: 'authToken' }],
        checks: [{ type: 'status', op: 'eq', value: 200, on_fail: 'stop_vu' }]
      },
      position: { x: 310, y: 130 },
      wires: [[]]
    }, { section: 'init' });

    // Action: Start (Go) -> Transaktion 01_Artikelsuche (Mindmap-Cluster: Suche + Denkzeit) -> Wenn/Sonst (200?) -> STOP
    flow = insertNode(flow, {
      id: 'n_act_start',
      type: 'flow.start',
      name: 'VU Run Start',
      config: { label: 'VU Run Start' },
      position: { x: 40, y: 150 },
      wires: [['n_act_tx_search']]
    }, { section: 'action' });

    flow = insertNode(flow, {
      id: 'n_act_tx_search',
      type: 'flow.transaction',
      name: '01_Artikelsuche',
      config: {
        name: '01_Artikelsuche',
        ignore_think_time: true,
        sla_ms: 1500,
        collapsed: false
      },
      slots: {
        body: [
          {
            id: 'n_act_search',
            type: 'http.request',
            name: 'Artikelsuche',
            config: {
              method: 'GET',
              url: '{{ base_url }}/search',
              query: { q: 'notebook', limit: '10' },
              headers: { 'Authorization': 'Bearer {{ authToken }}' }
            },
            wires: [[]]
          },
          {
            id: 'n_act_wait',
            type: 'timing.think',
            name: 'Denkzeit',
            config: { mode: 'random', max_ms: 3000, recorded_ms: 2500 },
            wires: [[]]
          }
        ]
      },
      position: { x: 270, y: 150 },
      wires: [['n_act_if']]
    }, { section: 'action' });

    flow = insertNode(flow, {
      id: 'n_act_if',
      type: 'flow.if',
      name: 'Status 200?',
      config: {
        condition: { all: [{ left: '{{ last.status }}', op: 'eq', right: '200' }] }
      },
      position: { x: 500, y: 150 },
      wires: [[], ['n_act_stop']]
    }, { section: 'action' });

    flow = insertNode(flow, {
      id: 'n_act_stop',
      type: 'flow.stop',
      name: 'VU Beenden',
      config: { scope: 'iteration' },
      position: { x: 730, y: 150 },
      wires: [[]]
    }, { section: 'action' });

    // Finish: Logout (POST)
    flow = insertNode(flow, {
      id: 'n_fin_logout',
      type: 'http.request',
      name: 'Logout API',
      config: {
        method: 'POST',
        url: '{{ base_url }}/api/logout',
        headers: { 'Authorization': 'Bearer {{ authToken }}' }
      },
      position: { x: 60, y: 130 },
      wires: [[]]
    }, { section: 'finish' });

    return flow;
  }
};
