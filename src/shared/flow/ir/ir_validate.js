/**
 * ir_validate.js
 * Validiert die Baumstruktur, Plugin-Vollständigkeit und Variablen-/Testdaten-Lineage eines Flows.
 */

import { pluginRegistry } from '../plugins/plugin_registry.js';
import { collectReferencesFromObject } from '../expr/expr_parser.js';

export function validateFlow(flow) {
  const issues = [];

  if (!flow || typeof flow !== 'object') {
    return [{ severity: 'error', message: 'Ungültiges Flow-Dokument.' }];
  }

  // 1. Sektionen prüfen
  if (!flow.sections || typeof flow.sections !== 'object') {
    issues.push({ severity: 'error', message: "Fehlendes 'sections'-Objekt im Flow." });
    return issues;
  }

  // 2. Verfügbare Testdaten und Variablen registrieren
  const definedTestData = new Set((flow.testdata || []).map(td => td.name));
  const definedVariables = new Set((flow.variables || []).map(v => v.name));

  // Tracking für Lineage: Wann wird welche Testdatenquelle oder Variable bereitgestellt?
  const availableVars = new Set(definedVariables);
  const availableTestData = new Set();

  // Durchlaufe die Sektionen in Lebenszyklus-Reihenfolge
  const lifecycle = ['setup', 'init', 'action', 'finish', 'teardown'];

  for (const secName of lifecycle) {
    const list = flow.sections[secName] || [];
    validateNodeList(list, secName, null, availableVars, availableTestData, definedTestData, issues);
  }

  return issues;
}

function validateNodeList(list, sectionName, parentNode, availableVars, availableTestData, definedTestData, issues) {
  if (!Array.isArray(list)) return;

  for (const node of list) {
    if (!node || !node.id || !node.type) {
      issues.push({ severity: 'error', message: `Ungültige Node ohne ID oder Typ in Sektion '${sectionName}'.` });
      continue;
    }

    // 1. Plugin-Existenz prüfen
    const plugin = pluginRegistry.get(node.type);
    if (!plugin) {
      issues.push({
        nodeId: node.id,
        severity: 'error',
        message: `Unbekannter Node-Typ '${node.type}'. Passendes Plugin fehlt in der Registry.`
      });
      continue;
    }

    // 2. Plugin-eigene Validierung
    if (plugin.validate) {
      const customIssues = plugin.validate(node.config || {}, { sectionName, parentNode });
      if (Array.isArray(customIssues)) {
        for (const ci of customIssues) {
          issues.push({ nodeId: node.id, ...ci });
        }
      }
    }

    // 3. Produziert die Node Variablen? (z.B. data.fetch oder http.request extract)
    if (plugin.produces) {
      const produced = plugin.produces(node.config || {});
      if (Array.isArray(produced)) {
        for (const p of produced) {
          availableVars.add(p);
        }
      }
    }

    // Speziell für data.fetch: Testdatenquelle ab hier verfügbar machen
    if (node.type === 'data.fetch' && node.config?.testdata) {
      if (!definedTestData.has(node.config.testdata)) {
        issues.push({
          nodeId: node.id,
          severity: 'error',
          field: 'testdata',
          message: `Referenzierte Testdatenquelle '${node.config.testdata}' ist in den Flow-Einstellungen nicht deklariert.`
        });
      } else {
        availableTestData.add(node.config.testdata);
      }
    }

    // 4. Verwendete Variablen und Testdaten prüfen (Lineage)
    const usedRefs = collectReferencesFromObject(node.config);
    for (const ref of usedRefs) {
      if (ref.startsWith('env.') || ref.startsWith('vu.') || ref.startsWith('res.') || ref.startsWith('last.')) {
        continue; // System-Kontexte sind immer erlaubt
      }

      if (ref.includes('.')) {
        // Testdaten-Referenz (z.B. users.user)
        const [poolName, col] = ref.split('.');
        if (!definedTestData.has(poolName)) {
          issues.push({
            nodeId: node.id,
            severity: 'error',
            message: `Verwendet unbekannte Testdatenquelle '${poolName}' (Ausdruck: '{{ ${ref} }}').`
          });
        } else if (!availableTestData.has(poolName)) {
          issues.push({
            nodeId: node.id,
            severity: 'warning',
            message: `Testdatenquelle '${poolName}' wird verwendet, wurde aber an dieser Stelle noch nicht per 'data.fetch' abgerufen.`
          });
        }
      } else {
        // Normale Flow-Variable
        if (!availableVars.has(ref)) {
          issues.push({
            nodeId: node.id,
            severity: 'warning',
            message: `Variable '{{ ${ref} }}' wird verwendet, wurde aber möglicherweise vorher nicht gesetzt oder extrahiert.`
          });
        }
      }
    }

    // 5. Kind-Slots validieren
    if (node.slots) {
      for (const [slotName, slotChildren] of Object.entries(node.slots)) {
        validateNodeList(slotChildren, sectionName, node, availableVars, availableTestData, definedTestData, issues);
      }
    }
  }
}
