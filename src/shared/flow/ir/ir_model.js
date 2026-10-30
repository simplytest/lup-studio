/**
 * ir_model.js
 * Verwaltet den Flow-IR Zustandsbaum und unveränderliche (immutable) Mutationsoperationen.
 * Unterstützt Undo/Redo und saubere DAG-/Baum-Manipulationen.
 * Läuft vollständig DOM-frei im Browser und unter Node.js.
 */

export function generateId(prefix = 'n_') {
  return `${prefix}${Math.random().toString(36).substring(2, 6)}`;
}

/**
 * Erstellt ein neues leeres Flow-Dokument nach IR-Schema
 */
export function createEmptyFlow(name = 'New_Flow') {
  return {
    kind: 'luprunner.flow',
    ir_version: 1,
    meta: {
      name,
      description: '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    },
    plugins: {
      'flow.transaction': '1.0.0',
      'http.request': '1.0.0',
      'timing.think': '1.0.0',
      'data.fetch': '1.0.0',
      'flow.if': '1.0.0',
      'flow.stop': '1.0.0'
    },
    settings: {
      base_url: '{{ env.BASE_URL }}',
      header_profile: 'default',
      cookies: 'auto',
      timeout_ms: 60000,
      on_check_fail: 'continue',
      pacing: { mode: 'none', seconds: 0 },
      think: { override: 'as_configured', factor: 1.0 }
    },
    header_profiles: {
      default: {
        'Accept': 'application/json, text/plain, */*',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 luprunner/2.0'
      }
    },
    variables: [],
    testdata: [],
    sections: {
      setup: [],
      init: [],
      action: [],
      finish: [],
      teardown: []
    }
  };
}

/**
 * Durchsucht den Flow nach einer Node anhand ihrer ID
 * @returns {{ node: object, parentList: array, index: number, section: string, parentNode: object|null }|null}
 */
export function findNodeById(flow, nodeId) {
  if (!flow || !flow.sections) return null;

  for (const [sectionName, list] of Object.entries(flow.sections)) {
    const result = searchList(list, nodeId, sectionName, null);
    if (result) return result;
  }
  return null;
}

function searchList(list, targetId, sectionName, parentNode) {
  if (!Array.isArray(list)) return null;

  for (let i = 0; i < list.length; i++) {
    const node = list[i];
    if (node.id === targetId) {
      return { node, parentList: list, index: i, section: sectionName, parentNode };
    }
    if (node.slots) {
      for (const slotList of Object.values(node.slots)) {
        const nested = searchList(slotList, targetId, sectionName, node);
        if (nested) return nested;
      }
    }
  }
  return null;
}

/**
 * Klont einen Flow tief (Deep Copy für unveränderliche State-History / Undo-Redo)
 */
export function cloneFlow(flow) {
  return JSON.parse(JSON.stringify(flow));
}

/**
 * Fügt eine Node in eine Zielliste ein (Sektion oder Slot)
 */
export function insertNode(flow, node, target = { section: 'action', slot: null, parentId: null, index: -1 }) {
  const next = cloneFlow(flow);
  next.meta.updated_at = new Date().toISOString();

  let targetList;
  if (target.parentId && target.slot) {
    const parent = findNodeById(next, target.parentId);
    if (!parent || !parent.node.slots) throw new Error(`Eltern-Node '${target.parentId}' oder Slots nicht gefunden.`);
    if (!parent.node.slots[target.slot]) parent.node.slots[target.slot] = [];
    targetList = parent.node.slots[target.slot];
  } else if (target.section) {
    if (!next.sections[target.section]) next.sections[target.section] = [];
    targetList = next.sections[target.section];
  } else {
    throw new Error('Ungültiges Einfügeziel angegeben.');
  }

  const idx = (target.index >= 0 && target.index <= targetList.length) ? target.index : targetList.length;
  targetList.splice(idx, 0, node);
  return next;
}

/**
 * Entfernt eine Node anhand ihrer ID
 */
export function removeNode(flow, nodeId) {
  const next = cloneFlow(flow);
  next.meta.updated_at = new Date().toISOString();

  const found = findNodeById(next, nodeId);
  if (!found) return flow;

  found.parentList.splice(found.index, 1);

  // Alle Drahtverbindungen (wires), die auf diesen gelöschten Knoten verwiesen haben, bereinigen
  const cleanWiresInList = (nodes) => {
    if (!Array.isArray(nodes)) return;
    nodes.forEach(n => {
      if (Array.isArray(n.wires)) {
        n.wires = n.wires.map(portWires => 
          Array.isArray(portWires) ? portWires.filter(id => id !== nodeId) : []
        );
      }
      if (n.config && Array.isArray(n.config.bodyNodes)) {
        cleanWiresInList(n.config.bodyNodes);
      }
    });
  };

  if (next.sections) {
    Object.values(next.sections).forEach(list => cleanWiresInList(list));
  }

  return next;
}

/**
 * Aktualisiert die Konfiguration einer Node
 */
export function updateNodeConfig(flow, nodeId, configPatch, namePatch = null) {
  const next = cloneFlow(flow);
  next.meta.updated_at = new Date().toISOString();

  const found = findNodeById(next, nodeId);
  if (!found) return flow;

  found.node.config = { ...found.node.config, ...configPatch };
  if (namePatch !== null) {
    found.node.name = namePatch;
  }
  return next;
}

/**
 * Verschiebt eine Node an eine neue Zielposition
 */
export function moveNode(flow, nodeId, target = { section: 'action', slot: null, parentId: null, index: -1 }) {
  const next = cloneFlow(flow);
  next.meta.updated_at = new Date().toISOString();

  const found = findNodeById(next, nodeId);
  if (!found) return flow;

  const [removedNode] = found.parentList.splice(found.index, 1);

  let targetList;
  if (target.parentId && target.slot) {
    const parent = findNodeById(next, target.parentId);
    if (!parent || !parent.node.slots) throw new Error(`Eltern-Node '${target.parentId}' nicht gefunden.`);
    if (!parent.node.slots[target.slot]) parent.node.slots[target.slot] = [];
    targetList = parent.node.slots[target.slot];
  } else if (target.section) {
    if (!next.sections[target.section]) next.sections[target.section] = [];
    targetList = next.sections[target.section];
  } else {
    throw new Error('Ungültiges Verschiebeziel.');
  }

  const idx = (target.index >= 0 && target.index <= targetList.length) ? target.index : targetList.length;
  targetList.splice(idx, 0, removedNode);
  return next;
}

/**
 * Packt eine oder mehrere Nodes in einen Container (z. B. in eine Transaktion)
 */
export function wrapInContainer(flow, nodeIds, containerNode, slotName = 'body') {
  if (!nodeIds || nodeIds.length === 0) return flow;
  const next = cloneFlow(flow);
  next.meta.updated_at = new Date().toISOString();

  const firstNode = findNodeById(next, nodeIds[0]);
  if (!firstNode) return flow;

  const parentList = firstNode.parentList;
  const insertIndex = firstNode.index;

  const nodesToWrap = [];
  for (const id of nodeIds) {
    const found = findNodeById(next, id);
    if (found && found.parentList === parentList) {
      nodesToWrap.push(found.node);
    }
  }

  if (nodesToWrap.length === 0) return flow;

  // Nodes aus Originalliste entfernen
  for (const node of nodesToWrap) {
    const idx = parentList.indexOf(node);
    if (idx !== -1) parentList.splice(idx, 1);
  }

  // In Container einbetten
  if (!containerNode.slots) containerNode.slots = {};
  containerNode.slots[slotName] = nodesToWrap;

  // Container an alter Stelle einfügen
  parentList.splice(insertIndex, 0, containerNode);

  return next;
}

/**
 * Ermittelt alle Variablen, die einem Knoten an seiner aktuellen Position im Flow zur Verfügung stehen.
 * - Variablen aus vorherigen Schritten (Extraktoren aus Vorläufer-Knoten)
 * - Testdaten-Spalten (aus flow.testdata)
 * - Globale Variablen & Settings (flow.variables, flow.settings.base_url)
 */
export function getAvailableVariablesForNode(flow, targetNodeId = null, activePhase = 'action') {
  const vars = [];
  if (!flow) return vars;

  // 1. Globale Variablen & Settings
  const baseUrl = flow.settings?.base_url || flow.config?.baseUrl || flow.variables?.base_url;
  if (baseUrl) {
    vars.push({
      name: 'base_url',
      source: 'Settings',
      category: 'global',
      value: baseUrl
    });
  }

  if (Array.isArray(flow.variables)) {
    flow.variables.forEach(v => {
      if (v.name && v.name !== 'base_url') {
        vars.push({
          name: v.name,
          source: 'Global',
          category: 'global',
          value: v.default || v.value || ''
        });
      }
    });
  } else if (flow.variables && typeof flow.variables === 'object') {
    Object.entries(flow.variables).forEach(([k, v]) => {
      if (k !== 'base_url') {
        vars.push({
          name: k,
          source: 'Global',
          category: 'global',
          value: typeof v === 'string' ? v : JSON.stringify(v)
        });
      }
    });
  }

  // 2. Testdaten (Datapools / CSV)
  if (Array.isArray(flow.testdata)) {
    flow.testdata.forEach(td => {
      const srcName = td.name || td.file || 'Testdaten';
      (td.columns || td.vars || []).forEach(col => {
        vars.push({
          name: col,
          source: `Testdaten (${srcName})`,
          category: 'testdata',
          value: td.preview?.[col] || ''
        });
      });
    });
  }

  // 3. Vorherige Schritte in Phasen durchgehen
  const phaseOrder = ['setup', 'init', 'action', 'finish', 'teardown'];
  const currentPhaseIdx = phaseOrder.indexOf(activePhase);

  for (let pIdx = 0; pIdx <= currentPhaseIdx; pIdx++) {
    const pName = phaseOrder[pIdx];
    const nodes = flow.sections?.[pName] || [];

    for (const n of nodes) {
      if (pName === activePhase && n.id === targetNodeId) {
        // Zielknoten erreicht: Alle folgenden Knoten erzeugen Variablen erst DANACH
        return vars;
      }

      // Extraktoren des Knotens sammeln
      if (n.config && Array.isArray(n.config.extract)) {
        n.config.extract.forEach(e => {
          if (e.var) {
            vars.push({
              name: e.var,
              source: n.name || n.type,
              nodeId: n.id,
              category: 'extracted',
              type: e.type,
              value: e.default !== undefined ? e.default : ''
            });
          }
        });
      }
    }
  }

  return vars;
}
