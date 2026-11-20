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

/* --------------------------------------------------------------------------
 * Globale Variablen & Base-URL (normalisierter Zugriff)
 * flow.variables wird intern immer als Array [{ name, value }] geführt,
 * kann aber beim Laden auch als Objekt vorliegen (Rückwärtskompatibilität).
 * ------------------------------------------------------------------------ */

/** Liefert die globalen Variablen als Array [{ name, value }]. */
export function getFlowVariables(flow) {
  const raw = flow?.variables;
  if (Array.isArray(raw)) {
    return raw.map((v) => ({ name: v.name || v.key || '', value: v.value ?? v.default ?? '' }));
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw).map(([name, value]) => ({ name, value: typeof value === 'string' ? value : JSON.stringify(value) }));
  }
  return [];
}

/** Setzt/überschreibt eine globale Variable. Schreibt immer Array-Form. */
export function setFlowVariable(flow, name, value) {
  if (!flow) return;
  if (!Array.isArray(flow.variables)) {
    flow.variables = getFlowVariables(flow);
  }
  const existing = flow.variables.find((v) => (v.name || v.key || '') === name);
  if (existing) {
    existing.value = value;
  } else {
    flow.variables.push({ name, value });
  }
}

/** Entfernt eine globale Variable. */
export function removeFlowVariable(flow, name) {
  if (!flow) return;
  if (!Array.isArray(flow.variables)) {
    flow.variables = getFlowVariables(flow);
  }
  flow.variables = flow.variables.filter((v) => (v.name || v.key || '') !== name);
}

/** Setzt die Base-URL (flow.settings.base_url). */
export function setFlowBaseUrl(flow, url) {
  if (!flow) return;
  if (!flow.settings) flow.settings = {};
  flow.settings.base_url = url;
}

/** Liefert die Base-URL. */
export function getFlowBaseUrl(flow) {
  return flow?.settings?.base_url || flow?.config?.baseUrl || flow?.variables?.base_url || '';
}

/* --------------------------------------------------------------------------
 * Testdaten-Spalten & Variable-Mapping
 * flow.testdata = [{ name, file, columns: [], preview: {} }]
 * flow.variable_mappings = [{ variable, source: 'tabelle.spalte' }]
 * ------------------------------------------------------------------------ */

/** Liefert alle verfügbaren Testdaten-Spalten als 'tabelle.spalte'-Strings. */
export function getFlowTestdataColumns(flow) {
  const cols = [];
  if (!Array.isArray(flow?.testdata)) return cols;
  for (const td of flow.testdata) {
    const tableName = (td.name || td.file || 'testdaten').replace(/[^a-zA-Z0-9_]/g, '_');
    const columns = td.columns || td.vars || [];
    for (const col of columns) {
      cols.push({
        qualified: `${tableName}.${col}`,
        table: tableName,
        column: col,
        preview: td.preview?.[col] ?? ''
      });
    }
  }
  return cols;
}

/** Liefert die Variable-Mappings als Array [{ variable, source }]. */
export function getFlowVariableMappings(flow) {
  const raw = flow?.variable_mappings;
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    return Object.entries(raw).map(([variable, source]) => ({ variable, source }));
  }
  return [];
}

/** Setzt/überschreibt ein Variable-Mapping. */
export function setFlowVariableMapping(flow, variable, source) {
  if (!flow) return;
  if (!Array.isArray(flow.variable_mappings)) {
    flow.variable_mappings = getFlowVariableMappings(flow);
  }
  const existing = flow.variable_mappings.find((m) => m.variable === variable);
  if (existing) {
    existing.source = source;
  } else {
    flow.variable_mappings.push({ variable, source });
  }
}

/** Entfernt ein Variable-Mapping. */
export function removeFlowVariableMapping(flow, variable) {
  if (!flow) return;
  if (!Array.isArray(flow.variable_mappings)) {
    flow.variable_mappings = getFlowVariableMappings(flow);
  }
  flow.variable_mappings = flow.variable_mappings.filter((m) => m.variable !== variable);
}

/** Löst die Mappings in einen Kontext { variable: wert } auf (für Preview/Runtime). */
export function resolveFlowVariableMappings(flow) {
  const ctx = {};
  const cols = getFlowTestdataColumns(flow);
  const colMap = new Map(cols.map((c) => [c.qualified, c]));
  for (const m of getFlowVariableMappings(flow)) {
    const col = colMap.get(m.source);
    ctx[m.variable] = col ? col.preview : '';
  }
  return ctx;
}

/* --------------------------------------------------------------------------
 * Reversible Ersetzung: Jede Fundstelle wird einzeln gespeichert (Stack/FIFO).
 * Wenn ein statischer Wert durch {{ var }} ersetzt wird, wird eine Ersetzung
 * in node.config._replacements gepusht: { fieldKey, varName, originalValue }.
 * fieldKey-Schema: 'url', 'query.<key>', 'header.<key>', 'cookie.<key>', 'body'.
 * Beim Rückgängigmachen wird {{ varName }} durch originalValue ersetzt (replaceFirst),
 * sodass jede Fundstelle einzeln reversibel ist.
 * ------------------------------------------------------------------------ */

/** Pusht eine Ersetzung auf den Stack (FIFO). */
export function pushReplacement(node, fieldKey, varName, originalValue) {
  if (!node || !node.config) return;
  if (!Array.isArray(node.config._replacements)) node.config._replacements = [];
  node.config._replacements.push({ fieldKey, varName, originalValue });
}

/**
 * Ersetzt einen statischen Wert in allen Requests nach sourceNode.
 * Jede Fundstelle wird für ein späteres Undo einzeln protokolliert.
 */
export function replaceValueInSubsequentNodes(flow, sourceNode, value, varName) {
  if (!sourceNode || !value || !varName || !flow?.sections) return 0;
  const replacementExpr = `{{ vars.${varName} }}`;
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const valueRegex = new RegExp(escaped, 'g');
  let totalCount = 0;
  let foundSource = false;

  for (const phaseName of ['setup', 'init', 'action', 'finish', 'teardown']) {
    const nodes = flow.sections[phaseName] || [];
    for (const node of nodes) {
      if (node.id === sourceNode.id) {
        foundSource = true;
        continue;
      }
      if (!foundSource || !node.config || !node.type?.startsWith('http.')) continue;

      const config = node.config;
      const fields = [
        { key: 'url', value: config.url, set: (next) => { config.url = next; } },
        ...Object.entries(config.query || {}).map(([key, value]) => ({
          key: `query.${key}`,
          value,
          set: (next) => { config.query[key] = next; }
        })),
        ...Object.entries(config.headers || {}).map(([key, value]) => ({
          key: `header.${key}`,
          value,
          set: (next) => { config.headers[key] = next; }
        })),
        ...Object.entries(config.cookies || {}).map(([key, value]) => ({
          key: `cookie.${key}`,
          value,
          set: (next) => { config.cookies[key] = next; }
        })),
        { key: 'body', value: config.body?.content, set: (next) => { config.body.content = next; } }
      ];

      for (const { key, value: fieldValue, set } of fields) {
        if (typeof fieldValue !== 'string' || !fieldValue.includes(value)) continue;
        const count = (fieldValue.match(valueRegex) || []).length;
        const replacement = fieldValue.split(value).join(replacementExpr);
        set(replacement);
        for (let i = 0; i < count; i++) pushReplacement(node, key, varName, value);
        totalCount += count;
      }
    }
  }

  return totalCount;
}

/** Liefert alle Ersetzungen für ein Feld (in FIFO-Reihenfolge). */
export function getReplacementsForField(node, fieldKey) {
  if (!node?.config?._replacements) return [];
  return node.config._replacements.filter((r) => r.fieldKey === fieldKey);
}

/** Liefert alle Ersetzungen (für die UI-Anzeige). */
export function getAllReplacements(node) {
  return node?.config?._replacements || [];
}

/** Holt den aktuellen Wert eines Felds anhand des fieldKey. */
function getFieldValue(node, fieldKey) {
  const [prefix, ...rest] = fieldKey.split('.');
  const subKey = rest.join('.');
  const c = node?.config;
  if (!c) return undefined;
  if (prefix === 'url') return c.url;
  if (prefix === 'body') return c.body?.content;
  if (prefix === 'query') return c.query?.[subKey];
  if (prefix === 'header') return c.headers?.[subKey];
  if (prefix === 'cookie') return c.cookies?.[subKey];
  return undefined;
}

/** Schreibt einen Wert zurück in das Feld anhand des fieldKey. */
function setFieldValue(node, fieldKey, value) {
  const [prefix, ...rest] = fieldKey.split('.');
  const subKey = rest.join('.');
  const c = node?.config;
  if (!c) return;
  if (prefix === 'url') c.url = value;
  else if (prefix === 'body') { if (c.body) c.body.content = value; }
  else if (prefix === 'query') { if (c.query) c.query[subKey] = value; }
  else if (prefix === 'header') { if (c.headers) c.headers[subKey] = value; }
  else if (prefix === 'cookie') { if (c.cookies) c.cookies[subKey] = value; }
}

/**
 * Macht die n-te Ersetzung einer Variablen in einem Feld rückgängig.
 * nthIndex ist 0-basiert und bezieht sich auf die Reihenfolge im Stack
 * (die der Reihenfolge im Text entspricht, da Ersetzungen von links nach rechts
 * gepusht werden).
 *
 * Beispiel: 3 Vorkommen von {{ vars.name }} im Text mit Originalwerten
 * [Alice, Bob, Charlie]. undoNthReplacement(node, 'url', 'vars.name', 1)
 * dreht nur die 2. Stelle (Bob) zurück, ohne Alice und Charlie anzufassen.
 *
 * @returns {boolean} true bei Erfolg.
 */
export function undoNthReplacement(node, fieldKey, varName, nthIndex) {
  if (!node?.config?._replacements) return false;

  // Finde die nthIndex-te Ersetzung mit passendem fieldKey + varName im Stack
  let matchIdx = -1;
  let counter = 0;
  for (let i = 0; i < node.config._replacements.length; i++) {
    const r = node.config._replacements[i];
    if (r.fieldKey === fieldKey && r.varName === varName) {
      if (counter === nthIndex) { matchIdx = i; break; }
      counter++;
    }
  }
  if (matchIdx === -1) return false;

  const targetRepl = node.config._replacements[matchIdx];
  const currentValue = getFieldValue(node, fieldKey);
  if (currentValue === undefined) return false;

  const tag = `{{ ${varName} }}`;
  const str = String(currentValue);
  // Finde das (nthIndex+1)-te Vorkommen des Tags im Text
  let pos = -1;
  for (let i = 0; i <= nthIndex; i++) {
    pos = str.indexOf(tag, pos + 1);
    if (pos === -1) return false;
  }

  // Ersetze genau dieses eine Vorkommen
  const restored = str.slice(0, pos) + targetRepl.originalValue + str.slice(pos + tag.length);
  setFieldValue(node, fieldKey, restored);

  node.config._replacements.splice(matchIdx, 1);
  if (node.config._replacements.length === 0) {
    delete node.config._replacements;
  }
  return true;
}

/**
 * Macht eine einzelne Ersetzung rückgängig. Für die Einfachheit: nimmt die
 * erste Ersetzung der Variablen im Feld (entspricht dem ersten Vorkommen im Text).
 * Nutze undoNthReplacement für eine bestimmte Stelle bei Mehrfachvorkommen.
 */
export function undoReplacement(node, fieldKey, varName) {
  return undoNthReplacement(node, fieldKey, varName, 0);
}

/**
 * Macht alle Ersetzungen eines Felds rückgängig (LIFO vom Stack).
 * Liefert die Anzahl der rückgängig gemachten Ersetzungen.
 */
export function undoAllReplacementsForField(node, fieldKey) {
  let count = 0;
  while (true) {
    const repls = getReplacementsForField(node, fieldKey);
    if (repls.length === 0) break;
    // Letzte Ersetzung zuerst rückgängig machen (LIFO)
    const last = repls[repls.length - 1];
    if (undoReplacement(node, fieldKey, last.varName)) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

/**
 * Macht alle Ersetzungen einer bestimmten Variable in einem Node rückgängig.
 * Nützlich wenn ein Extraktor angepasst wurde und neu angewendet werden soll.
 * Liefert die Anzahl der rückgängig gemachten Ersetzungen.
 */
export function undoReplacementsByVarName(node, varName) {
  if (!node?.config?._replacements) return 0;
  let count = 0;
  while (true) {
    const repl = node.config._replacements.find((r) => r.varName === varName);
    if (!repl) break;
    if (undoReplacement(node, repl.fieldKey, varName)) {
      count++;
    } else {
      // Tag nicht mehr im Text (manuell geändert) → aus Stack entfernen
      const idx = node.config._replacements.indexOf(repl);
      node.config._replacements.splice(idx, 1);
    }
  }
  if (node.config._replacements?.length === 0) {
    delete node.config._replacements;
  }
  return count;
}

/**
 * Macht alle Ersetzungen einer Variable im gesamten Flow rückgängig.
 * @returns {number} Gesamtanzahl der rückgängig gemachten Ersetzungen.
 */
export function undoReplacementsByVarNameAcrossFlow(flow, varName) {
  if (!flow?.sections) return 0;
  let total = 0;
  for (const phase of Object.values(flow.sections)) {
    if (!Array.isArray(phase)) continue;
    for (const node of phase) {
      total += undoReplacementsByVarName(node, varName);
    }
  }
  return total;
}

/**
 * Liefert alle Nodes im Flow, die eine Ersetzung der gegebenen Variable haben.
 * @returns {Array<{nodeId, fieldKey, originalValue}>}
 */
export function findReplacementsByVarName(flow, varName) {
  const result = [];
  if (!flow?.sections) return result;
  for (const phase of Object.values(flow.sections)) {
    if (!Array.isArray(phase)) continue;
    for (const node of phase) {
      if (!node?.config?._replacements) continue;
      for (const r of node.config._replacements) {
        if (r.varName === varName) {
          result.push({ nodeId: node.id, fieldKey: r.fieldKey, originalValue: r.originalValue });
        }
      }
    }
  }
  return result;
}

/** Prüft, ob ein Feld einen ersetzt Wert enthält ({{ ... }}). */
export function hasReplacement(value) {
  return typeof value === 'string' && /\{\{\s*[^}]+\s*\}\}/.test(value);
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
  const baseUrl = getFlowBaseUrl(flow);
  if (baseUrl) {
    vars.push({
      name: 'base_url',
      source: 'Settings',
      category: 'global',
      value: baseUrl
    });
  }

  getFlowVariables(flow).forEach(v => {
    if (v.name && v.name !== 'base_url') {
      vars.push({
        name: v.name,
        source: 'Global',
        category: 'global',
        value: v.value || ''
      });
    }
  });

  // 1b. Gemappte Testdaten-Variablen (flow.variable_mappings)
  const mappedCtx = resolveFlowVariableMappings(flow);
  for (const [variable, value] of Object.entries(mappedCtx)) {
    vars.push({
      name: variable,
      source: `Testdaten-Mapping`,
      category: 'global',
      value: value || ''
    });
  }

  // 2. Testdaten (Datapools / CSV) – als tabelle.spalte referenzierbar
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
