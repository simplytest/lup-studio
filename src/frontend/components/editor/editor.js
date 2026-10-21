/**
 * editor.js
 * Monaco Editor Wrapper Komponente mit vertikalem Splitter, Tree-Kategorien und Mouse-Over Vorschau.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML (AGENTS.md Regel 1).
 */

import { renderEditorTemplate, renderSnippetTooltipHtml, renderReplaceWithTestdataModalTemplate } from './editor.template.js';
import { SNIPPET_CATEGORIES, EDITOR_SNIPPETS } from './editor_snippets.js';
import { JMeterTreeView } from './jmeter_tree_view.js';
import { renderJMeterToolbarTemplate } from './jmeter_tree_view.template.js';
import { JMETER_PALETTE_CATEGORIES } from './jmeter_palette.template.js';

export class Editor {
  constructor(onContentChanged, onSaveShortcut, onSaveAsShortcut = null) {
    this.onContentChanged = onContentChanged;
    this.onSaveShortcut = onSaveShortcut;
    this.onSaveAsShortcut = onSaveAsShortcut;
    this.monacoInstance = null;
    this.diffEditorInstance = null;
    this.currentCode = '';
    this.currentFilename = 'main.js';
    this.isSilentUpdate = false;

    // Helper Panel State
    this.isHelperCollapsed = localStorage.getItem('luprunner_editor_helper_collapsed') === 'true';
    this.helperWidth = parseInt(localStorage.getItem('luprunner_editor_helper_width') || '300', 10);
    this.helperSearchQuery = '';
    
    // Geklappte Kategorien im Tree
    let savedCats = [];
    try {
      savedCats = JSON.parse(localStorage.getItem('luprunner_editor_collapsed_cats') || '[]');
    } catch (_) {}
    this.collapsedCategoryIds = new Set(Array.isArray(savedCats) ? savedCats : []);

    this.isDraggingSplitter = false;
    this.tooltipEl = null;
    this.projectSlas = [];
    this.projectTasks = [];
    this.activeScript = null;
    this.project = null;

    // Apache JMeter Visuelle Baumansicht & Komponenten-Palette
    this.jmeterViewMode = 'tree'; // 'tree' | 'code'
    this.jmeterPaletteSearchQuery = '';
    this.jmeterPaletteCollapsedCats = new Set();
    this.jmeterInsertPosition = 'after'; // 'after' | 'before' | 'child'
    this.noScriptHelperMode = localStorage.getItem('luprunner_no_script_helper_mode') || 'k6';

    this.jmeterTreeView = new JMeterTreeView({
      onXmlChanged: (newXml) => {
        this.currentCode = newXml;
        if (this.monacoInstance) {
          this.isSilentUpdate = true;
          this.monacoInstance.setValue(newXml);
          this.isSilentUpdate = false;
        }
        if (this.onContentChanged) {
          this.onContentChanged(newXml);
        }
      },
      onViewModeChanged: (mode) => {
        this.jmeterViewMode = mode;
        this.jmeterTreeView.setViewMode(mode);
        if (mode === 'code') {
          const xml = this.jmeterTreeView.serializeXml();
          this.currentCode = xml;
          if (this.monacoInstance) {
            this.isSilentUpdate = true;
            const model = this.monacoInstance.getModel();
            if (model) {
              window.monaco.editor.setModelLanguage(model, 'xml');
            }
            this.monacoInstance.setValue(xml);
            this.isSilentUpdate = false;
          }
        } else if (mode === 'tree') {
          const code = this.monacoInstance ? this.monacoInstance.getValue() : this.currentCode;
          this.jmeterTreeView.loadXml(code, true);
        }
        this.updateViewModes();
        this.layout();
      },
      onSelectionChanged: () => {
        this.updateHelperPanel();
      },
      onTogglePalette: () => {
        this.setHelperCollapsed(!this.isHelperCollapsed);
      },
      onSaveShortcut: () => {
        if (this.onSaveShortcut) {
          this.onSaveShortcut(this.getValue());
        }
      }
    });
  }

  setActiveScript(script, project = null) {
    this.activeScript = script;
    if (project) {
      this.project = project;
      this.projectTasks = project?.config_json?.tasks || [];
    }
    this.jmeterTreeView.setContext(project || this.project, script);
    this.updateHelperPanel();
    this.updateViewModes();
  }

  setProjectTasks(tasks = []) {
    this.projectTasks = Array.isArray(tasks) ? tasks : [];
    this.updateHelperPanel();
  }

  getLinkedTasks() {
    const allTasks = this.projectTasks || [];
    const activeScriptId = this.activeScript?.id;
    const currentName = this.currentFilename || this.activeScript?.name;

    if (!activeScriptId && !currentName) return [];

    return allTasks.filter(t => {
      // 1. N:M Support: script_ids Array
      if (Array.isArray(t.script_ids)) {
        if (activeScriptId && t.script_ids.some(id => String(id) === String(activeScriptId))) return true;
      }
      // 2. Legacy Single script_id
      if (activeScriptId && t.script_id && String(t.script_id) === String(activeScriptId)) return true;

      // 3. N:M Support: script_names Array
      if (Array.isArray(t.script_names)) {
        if (currentName && t.script_names.includes(currentName)) return true;
      }
      // 4. Legacy Single script_name
      if (currentName && t.script_name && t.script_name === currentName) return true;

      return false;
    });
  }

  buildTaskSnippets() {
    const linkedTasks = this.getLinkedTasks();
    const snippets = [];

    // Nur Snippets erzeugen, wenn tatsächlich Tasks verknüpft sind
    if (linkedTasks.length > 0) {
      linkedTasks.forEach(task => {
        snippets.push({
          id: `linked_task_${task.id}`,
          category: 'linked_tasks',
          title: task.title,
          role: (task.status || 'TASK').toUpperCase(),
          signature: `Priorität: ${task.priority || 'medium'} | Typ: ${task.type || 'story'}`,
          description: task.description ? `${task.description} (Klicke auf den Pfeil oben rechts, um den Task im Backlog zu öffnen)` : 'Keine Beschreibung hinterlegt.',
          code: `// Anforderung: ${task.title} (Status: ${task.status})\n`,
          isTask: true,
          taskId: task.id,
          params: []
        });
      });
    }

    return { linkedTasks, snippets };
  }

  setProjectSlas(slas = []) {
    this.projectSlas = Array.isArray(slas) ? slas : [];
    this.updateHelperPanel();
  }

  setProjectCriteria(criteria = []) {
    this.projectCriteria = Array.isArray(criteria) ? criteria : [];
  }

  async loadProjectSlas(project) {
    if (!project) return;
    this.project = project;
    this.projectTasks = project.config_json?.tasks || [];
    this.projectCriteria = project.config_json?.test_criteria || [];
    try {
      const token = localStorage.getItem('luprunner_token');
      const res = await fetch(`/api/v1/projects/${project.id}/slas`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        this.projectSlas = await res.json();
        this.updateHelperPanel();
      }
    } catch (_) {}
  }

  buildSlaSnippets() {
    const slas = this.projectSlas || [];
    const snippets = [];

    if (slas.length > 0) {
      // 0. Best-Practice Vorlage: Multi-Transaktionen mit gemischten SLAs
      snippets.push({
        id: 'sla_multi_tx_scenario_example',
        category: 'project_slas',
        title: 'Muster: Multi-Transaktionen & SLAs',
        role: 'BEISPIEL',
        signature: 'group() + gemischte SLAs',
        description: 'Vollständiges Muster: Mehrere Transaktionen mit unterschiedlichen SLAs und separaten Request-Ausnahmen.',
        code: `export const options = {
  thresholds: {
    http_req_failed: ['rate<0.01'], // Max. 1% Fehler
    // Transaktion 1 soll strenge SLA (z.B. Gold) erfüllen:
    'group_duration{group:::01_Login}': ['p(95)<500'],
    // Transaktion 2 soll Standard-SLA (z.B. Silver) erfüllen:
    'group_duration{group:::02_Katalog_Suche}': ['p(95)<1200'],
    // Einzelne schwere Requests separat nach Bronze bewerten:
    'http_req_duration{sla_class:Bronze}': ['p(95)<4000'],
  },
};

export default function () {
  // Transaktion 1 (Gold)
  group('01_Login', function () {
    http.post('https://example.com/api/login', JSON.stringify({ u: 'test', p: 'pass' }), {
      headers: { 'Content-Type': 'application/json' },
    });
    sleep(1.0);
  });

  // Transaktion 2 (Silver)
  group('02_Katalog_Suche', function () {
    // Normaler Katalog-Aufruf:
    http.get('https://example.com/api/products');

    // Dieser spezifische Hintergrund-Aufruf darf langsamer sein (Bronze):
    http.get('https://example.com/api/products/heavy-export', {
      tags: { sla_class: 'Bronze' },
    });
    sleep(1.5);
  });
}`,
        params: []
      });

      // 1. Alle Projekt-SLAs als kompletter options.thresholds Block
      const thresholdLines = ["    http_req_failed: ['rate<0.01'], // Max. 1% Fehlerrate"];
      slas.forEach(s => {
        const m = s.metrics || {};
        const t = s.tolerance || {};
        const scope = m.scope || 'both';
        const grace = t.warmup_grace_seconds ? `, delayAbortEval: '${t.warmup_grace_seconds}s'` : '';
        const abort = !!t.abort_on_breach;

        const rules = [];
        if (m.p90_ms) rules.push(`{ threshold: 'p(90)<${m.p90_ms}', abortOnFail: ${abort}${grace} }`);
        if (m.p95_ms) rules.push(`{ threshold: 'p(95)<${m.p95_ms}', abortOnFail: ${abort}${grace} }`);
        if (m.p99_ms) rules.push(`{ threshold: 'p(99)<${m.p99_ms}', abortOnFail: ${abort}${grace} }`);
        if (m.max_ms) rules.push(`{ threshold: 'max<${m.max_ms}', abortOnFail: ${abort}${grace} }`);
        if (rules.length === 0) rules.push(`'p(95)<1500'`);

        if (scope === 'transaction' || scope === 'both') {
          thresholdLines.push(`    // SLA Transaktion: ${s.name}\n    'group_duration{group:::${s.name}}': [\n      ${rules.join(',\n      ')}\n    ]`);
        }
        if (scope === 'request' || scope === 'both') {
          thresholdLines.push(`    // SLA Request: ${s.name}\n    'http_req_duration{sla_class:${s.name}}': [\n      ${rules.join(',\n      ')}\n    ]`);
          if (m.ttfb_p95_ms) {
            thresholdLines.push(`    'http_req_waiting{sla_class:${s.name}}': [\n      { threshold: 'p(95)<${m.ttfb_p95_ms}', abortOnFail: ${abort}${grace} }\n    ]`);
          }
        }
      });

      snippets.push({
        id: 'sla_all_thresholds_block',
        category: 'project_slas',
        title: 'options: Alle Projekt-SLAs',
        role: 'SLA BLOCK',
        signature: 'thresholds: { ... }',
        description: `Erzeugt den kompletten Threshold-Block für alle ${slas.length} in diesem Projekt definierten SLA-Klassen.`,
        code: `export const options = {
  thresholds: {
${thresholdLines.join(',\n')}
  },
};`,
        params: [],
        returnValue: 'options Konfigurationsobjekt'
      });

      // 2. Pro SLA-Klasse: Einzelschwelle & Tagging
      slas.forEach(s => {
        const m = s.metrics || {};
        const t = s.tolerance || {};
        const scope = m.scope || 'both';
        const grace = t.warmup_grace_seconds ? `, delayAbortEval: '${t.warmup_grace_seconds}s'` : '';
        const abort = !!t.abort_on_breach;

        const rules = [];
        if (m.p90_ms) rules.push(`{ threshold: 'p(90)<${m.p90_ms}', abortOnFail: ${abort}${grace} }`);
        if (m.p95_ms) rules.push(`{ threshold: 'p(95)<${m.p95_ms}', abortOnFail: ${abort}${grace} }`);
        if (m.p99_ms) rules.push(`{ threshold: 'p(99)<${m.p99_ms}', abortOnFail: ${abort}${grace} }`);
        if (m.max_ms) rules.push(`{ threshold: 'max<${m.max_ms}', abortOnFail: ${abort}${grace} }`);
        if (rules.length === 0) rules.push(`'p(95)<1500'`);

        // 1. Transaktion (Group) Threshold Regel (wenn Scope both oder transaction)
        if (scope === 'transaction' || scope === 'both') {
          snippets.push({
            id: `sla_tx_rule_${s.id || s.name}`,
            category: 'project_slas',
            title: `Transaktion SLA: ${s.name}`,
            role: 'TX SLA',
            signature: `'group_duration{group:::...}'`,
            description: `Weist einer Transaktion (group) die Grenzwerte der SLA '${s.name}' zu. Passe '01_TransaktionsName' an.`,
            code: `'group_duration{group:::01_TransaktionsName}': [\n  ${rules.join(',\n  ')}\n],`,
            params: []
          });

          // 2. Transaktion group() Block
          snippets.push({
            id: `sla_group_block_${s.id || s.name}`,
            category: 'project_slas',
            title: `group() Transaktion (${s.name})`,
            role: 'TX BLOCK',
            signature: `group('...', function() { ... })`,
            description: `Fügt eine neue Transaktion für SLA '${s.name}' ein.`,
            code: `group('01_Transaktion_${s.name}', function () {
  const res = http.get('https://example.com/api/step');
  check(res, { 'Status 200': (r) => r.status === 200 });
  sleep(1.0);
});`,
            params: []
          });
        }

        // 3. Request Threshold Regel (wenn Scope both oder request)
        if (scope === 'request' || scope === 'both') {
          snippets.push({
            id: `sla_rule_${s.id || s.name}`,
            category: 'project_slas',
            title: `Request Threshold: ${s.name}`,
            role: 'REQ SLA',
            signature: `'http_req_duration{sla_class:${s.name}}'`,
            description: `Grenzwert-Regel für einzelne Requests mit SLA '${s.name}'${s.description ? ': ' + s.description : ''}.`,
            code: `'http_req_duration{sla_class:${s.name}}': [\n  ${rules.join(',\n  ')}\n],`,
            params: []
          });

          if (m.ttfb_p95_ms) {
            snippets.push({
              id: `sla_ttfb_rule_${s.id || s.name}`,
              category: 'project_slas',
              title: `TTFB Threshold: ${s.name}`,
              role: 'TTFB SLA',
              signature: `'http_req_waiting{sla_class:${s.name}}'`,
              description: `Server-Verarbeitungszeit (TTFB p95 < ${m.ttfb_p95_ms}ms) für SLA '${s.name}'.`,
              code: `'http_req_waiting{sla_class:${s.name}}': [\n  { threshold: 'p(95)<${m.ttfb_p95_ms}', abortOnFail: ${abort}${grace} },\n],`,
              params: []
            });
          }

          // 4. Tag Snippet für Requests
          snippets.push({
            id: `sla_tag_${s.id || s.name}`,
            category: 'project_slas',
            title: `Tag: { sla_class: '${s.name}' }`,
            role: 'SLA TAG',
            signature: `tags: { sla_class: '${s.name}' }`,
            description: `Taggt einen einzelnen HTTP-Request für SLA-Klasse '${s.name}'. Im Request-Options-Objekt einfügen.`,
            code: `tags: { sla_class: '${s.name}' }`,
            params: []
          });
        }
      });
    } else {
      snippets.push({
        id: 'sla_generic_threshold',
        category: 'project_slas',
        title: 'SLA Threshold Vorlage',
        role: 'VORLAGE',
        signature: `'http_req_duration{sla_class:Klasse_A}'`,
        description: 'Muster-Regel für SLA-Klassen. Definiere SLAs im Backlog-Tab, um sie hier automatisch zu sehen.',
        code: `'http_req_duration{sla_class:Klasse_A}': [\n  { threshold: 'p(95)<500', abortOnFail: false },\n],`,
        params: []
      });

      snippets.push({
        id: 'sla_generic_tag',
        category: 'project_slas',
        title: `Tag: { sla_class: 'Klasse_A' }`,
        role: 'SLA TAG',
        signature: `tags: { sla_class: 'Klasse_A' }`,
        description: 'Taggt einen HTTP-Request für eine SLA-Klasse.',
        code: `tags: { sla_class: 'Klasse_A' }`,
        params: []
      });
    }

    return snippets;
  }

  generateThresholdsFromCurrentScript() {
    const code = this.getValue() || '';
    if (!code.trim()) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify('Kein Skript-Inhalt im Editor vorhanden.', 'warning');
      }
      return;
    }

    const slas = this.projectSlas || [];

    // 1. Finde alle group('...') Definitionen
    const groupRegex = /group\s*\(\s*['"`]([^'"`]+)['"`]/g;
    const detectedGroups = [];
    const seenGroups = new Set();
    let m;
    while ((m = groupRegex.exec(code)) !== null) {
      const gName = m[1].trim();
      if (!seenGroups.has(gName)) {
        seenGroups.add(gName);
        detectedGroups.push(gName);
      }
    }

    // 2. Finde alle sla_class: '...' Tags
    const tagRegex = /sla_class\s*:\s*['"`]([^'"`]+)['"`]/g;
    const detectedTags = [];
    const seenTags = new Set();
    while ((m = tagRegex.exec(code)) !== null) {
      const tName = m[1].trim();
      if (!seenTags.has(tName)) {
        seenTags.add(tName);
        detectedTags.push(tName);
      }
    }

    // 3. Finde passendes SLA für einen Namen
    const findSla = (name) => {
      const lower = name.toLowerCase();
      const exact = slas.find(s => s.name.toLowerCase() === lower);
      if (exact) return exact;
      const partial = slas.find(s => lower.includes(s.name.toLowerCase()));
      if (partial) return partial;
      return null;
    };

    // Helper zur Erzeugung von Rules
    const buildRulesForSla = (sla) => {
      if (!sla) return ["'p(95)<1500'"];
      const sm = sla.metrics || {};
      const st = sla.tolerance || {};
      const grace = st.warmup_grace_seconds ? `, delayAbortEval: '${st.warmup_grace_seconds}s'` : '';
      const abort = !!st.abort_on_breach;

      const rules = [];
      if (sm.p90_ms) rules.push(`{ threshold: 'p(90)<${sm.p90_ms}', abortOnFail: ${abort}${grace} }`);
      if (sm.p95_ms) rules.push(`{ threshold: 'p(95)<${sm.p95_ms}', abortOnFail: ${abort}${grace} }`);
      if (sm.p99_ms) rules.push(`{ threshold: 'p(99)<${sm.p99_ms}', abortOnFail: ${abort}${grace} }`);
      if (sm.max_ms) rules.push(`{ threshold: 'max<${sm.max_ms}', abortOnFail: ${abort}${grace} }`);
      return rules.length > 0 ? rules : ["'p(95)<1500'"];
    };

    // Max Error Rate aus SLAs ermitteln (oder Standard 1.0%)
    let maxErrorRate = 1.0;
    if (slas.length > 0) {
      const rates = slas
        .map(s => {
          const r1 = s.tolerance?.error_rate_percent;
          const r2 = s.metrics?.error_rate_pct;
          if (typeof r1 === 'number' && !isNaN(r1)) return r1;
          if (typeof r2 === 'number' && !isNaN(r2)) return r2;
          return null;
        })
        .filter(r => r !== null && r >= 0);
      if (rates.length > 0) maxErrorRate = Math.min(...rates);
    }

    const sections = [];

    // 1. Globale Sicherheits-Grenzwerte
    const globalProps = [];
    const errThreshold = maxErrorRate <= 0 ? 'rate<=0' : `rate<${(maxErrorRate / 100).toFixed(4).replace(/0+$/, '').replace(/\.$/, '') || '0.01'}`;
    const errComment = maxErrorRate <= 0 ? 'Max. 0% Fehlerrate' : `Max. ${maxErrorRate}% Fehlerrate`;
    globalProps.push(`    http_req_failed: ['${errThreshold}'], // ${errComment}`);

    // LuP Lasttest-SLA (übergeordnet / sticht Transaktions-SLAs, falls im Lastprofil hinterlegt)
    const activeCriteria = (this.projectCriteria || []).find(c => c.p95_limit_ms && Number(c.p95_limit_ms) > 0);
    if (activeCriteria && activeCriteria.p95_limit_ms) {
      globalProps.push(`    http_req_duration: ['p(95)<${activeCriteria.p95_limit_ms}'], // Übergeordnetes LuP-SLA ('${activeCriteria.name}') – sticht Transaktions-SLAs`);
    }
    sections.push({
      comment: '    // Globale Sicherheits-Grenzwerte',
      props: globalProps
    });

    // 2. Transaktionen (group_duration)
    if (detectedGroups.length > 0) {
      const groupProps = [];
      detectedGroups.forEach(gName => {
        const matchedSla = findSla(gName);
        const rules = buildRulesForSla(matchedSla);
        const comment = matchedSla ? ` // SLA: ${matchedSla.name}` : ` // Standard-Grenzwert`;
        groupProps.push(`    'group_duration{group:::${gName}}': [${comment}\n      ${rules.join(',\n      ')}\n    ]`);
      });
      sections.push({
        comment: `    // Transaktionen aus dem Skript (${detectedGroups.length} erkannt)`,
        props: groupProps
      });
    }

    // 3. Einzelne HTTP-Requests mit sla_class Tags
    if (detectedTags.length > 0) {
      const tagProps = [];
      detectedTags.forEach(tName => {
        const matchedSla = findSla(tName);
        const rules = buildRulesForSla(matchedSla);
        tagProps.push(`    'http_req_duration{sla_class:${tName}}': [\n      ${rules.join(',\n      ')}\n    ]`);
        if (matchedSla?.metrics?.ttfb_p95_ms) {
          const st = matchedSla.tolerance || {};
          const grace = st.warmup_grace_seconds ? `, delayAbortEval: '${st.warmup_grace_seconds}s'` : '';
          const abort = !!st.abort_on_breach;
          tagProps.push(`    'http_req_waiting{sla_class:${tName}}': [\n      { threshold: 'p(95)<${matchedSla.metrics.ttfb_p95_ms}', abortOnFail: ${abort}${grace} }\n    ]`);
        }
      });
      sections.push({
        comment: `    // Spezifische HTTP-Requests nach sla_class (${detectedTags.length} erkannt)`,
        props: tagProps
      });
    }

    // 4. Falls weder Gruppen noch Tags gefunden wurden, aber SLAs im Projekt existieren:
    if (detectedGroups.length === 0 && detectedTags.length === 0 && slas.length > 0) {
      const fallbackProps = [];
      slas.forEach(s => {
        const rules = buildRulesForSla(s);
        const scope = s.metrics?.scope || 'both';
        if (scope === 'transaction' || scope === 'both') {
          fallbackProps.push(`    'group_duration{group:::${s.name}}': [\n      ${rules.join(',\n      ')}\n    ]`);
        } else {
          fallbackProps.push(`    'http_req_duration{sla_class:${s.name}}': [\n      ${rules.join(',\n      ')}\n    ]`);
        }
      });
      sections.push({
        comment: '    // Projekt-SLAs',
        props: fallbackProps
      });
    }

    const renderedSections = sections
      .filter(sec => sec.props.length > 0)
      .map(sec => {
        const header = sec.comment ? `${sec.comment}\n` : '';
        const body = sec.props.join(',\n');
        return `${header}${body}`;
      });

    const thresholdsBody = renderedSections.join(',\n\n');
    const thresholdsBlock = `thresholds: {\n${thresholdsBody}\n  }`;

    // Helper zum sauberen Ersetzen des gesamten thresholds: { ... } Blocks
    const replaceThresholdsInCode = (sourceCode, replacement) => {
      const match = /thresholds\s*:\s*\{/.exec(sourceCode);
      if (!match) return null;
      const startIndex = match.index;
      const braceStart = sourceCode.indexOf('{', startIndex);
      let depth = 1;
      let inString = null;
      let inComment = false;
      let i = braceStart + 1;
      while (i < sourceCode.length && depth > 0) {
        const ch = sourceCode[i];
        const prev = sourceCode[i - 1];

        if (inComment === 'line') {
          if (ch === '\n') inComment = false;
        } else if (inComment === 'block') {
          if (prev === '*' && ch === '/') inComment = false;
        } else if (inString) {
          if (ch === inString && prev !== '\\') inString = null;
        } else {
          if (ch === '/' && sourceCode[i + 1] === '/') {
            inComment = 'line';
            i++;
          } else if (ch === '/' && sourceCode[i + 1] === '*') {
            inComment = 'block';
            i++;
          } else if (ch === '"' || ch === "'" || ch === '`') {
            inString = ch;
          } else if (ch === '{') {
            depth++;
          } else if (ch === '}') {
            depth--;
            if (depth === 0) {
              return sourceCode.substring(0, startIndex) + replacement + sourceCode.substring(i + 1);
            }
          }
        }
        i++;
      }
      return null;
    };

    let newCode = code;
    const replaced = replaceThresholdsInCode(code, thresholdsBlock);
    if (replaced !== null) {
      newCode = replaced;
    } else {
      const optionsRegex = /(export\s+const\s+options\s*=\s*\{)/;
      if (optionsRegex.test(code)) {
        newCode = code.replace(optionsRegex, `$1\n  ${thresholdsBlock},`);
      } else {
        newCode = `export const options = {\n  ${thresholdsBlock},\n};\n\n` + code;
      }
    }

    this.setContent(newCode, this.currentFilename);
    if (this.onContentChanged) {
      this.onContentChanged(newCode);
    }

    const summaryParts = [];
    if (detectedGroups.length > 0) summaryParts.push(`${detectedGroups.length} Transaktion(en)`);
    if (detectedTags.length > 0) summaryParts.push(`${detectedTags.length} SLA-Tag(s)`);
    const summaryText = summaryParts.length > 0 ? summaryParts.join(' & ') : 'Projekt-SLAs';

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`⚡ options.thresholds erfolgreich synchronisiert (${summaryText})`, 'success', 3500);
    }
  }

  getAllSnippets() {
    const taskData = this.buildTaskSnippets();
    return [...taskData.snippets, ...this.buildSlaSnippets(), ...EDITOR_SNIPPETS];
  }

  getTreeData() {
    const q = (this.helperSearchQuery || '').trim().toLowerCase();
    const taskData = this.buildTaskSnippets();
    const categories = [];

    // Nur anzeigen, wenn mindestens ein Task verknüpft ist!
    if (taskData.linkedTasks.length > 0) {
      categories.push({
        id: 'linked_tasks',
        name: `Verknüpfte Tasks (${taskData.linkedTasks.length})`,
        icon: 'check-square'
      });
    }

    const slaCategory = { id: 'project_slas', name: 'Projekt-SLAs & Thresholds', icon: 'award' };
    categories.push(slaCategory, ...SNIPPET_CATEGORIES.filter(c => c.id !== 'all'));
    const categorySnippetsMap = new Map();
    let totalCount = 0;

    const allSnippets = this.getAllSnippets();

    categories.forEach(cat => {
      let snippets = allSnippets.filter(s => s.category === cat.id);

      if (q) {
        snippets = snippets.filter(s => {
          return (
            s.title.toLowerCase().includes(q) ||
            (s.role && s.role.toLowerCase().includes(q)) ||
            (s.description && s.description.toLowerCase().includes(q)) ||
            (s.signature && s.signature.toLowerCase().includes(q)) ||
            (s.code && s.code.toLowerCase().includes(q)) ||
            (s.params && s.params.some(p => p.name.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q)))
          );
        });
      }

      if (snippets.length > 0) {
        categorySnippetsMap.set(cat.id, snippets);
        totalCount += snippets.length;
      }
    });

    return { categories, categorySnippetsMap, totalCount, linkedTasks: taskData.linkedTasks };
  }

  _getEditorTemplateParams(customOverrides = {}) {
    const hasScript = !!this.activeScript && this.currentFilename !== 'readme.txt';
    const isJmx = hasScript 
      ? (this.currentFilename || '').endsWith('.jmx')
      : (this.noScriptHelperMode === 'jmeter');
    const { categories, categorySnippetsMap, totalCount, linkedTasks } = this.getTreeData();

    return {
      isHelperCollapsed: this.isHelperCollapsed,
      helperWidth: this.helperWidth,
      searchQuery: this.helperSearchQuery,
      categories,
      categorySnippetsMap,
      collapsedCategoryIds: this.collapsedCategoryIds,
      totalSnippetsCount: totalCount,
      linkedTasks,
      isJmx,
      hasActiveScript: hasScript,
      noScriptHelperMode: this.noScriptHelperMode,
      jmeterViewMode: this.jmeterViewMode,
      jmeterPaletteSearchQuery: this.jmeterPaletteSearchQuery,
      jmeterPaletteCollapsedCats: this.jmeterPaletteCollapsedCats,
      jmeterInsertPosition: this.jmeterInsertPosition,
      jmeterHasSelection: !!this.jmeterTreeView?.selectedNode,
      ...customOverrides
    };
  }

  render(container) {
    if (!container) return;
    this.container = container;

    // Falls der Editor-Host bereits existiert, nur Helper-Panel & JMeter View aktualisieren
    if (container.querySelector('#monaco-host')) {
      this.updateHelperPanel();
      this.updateViewModes();
      this.layout();
      return;
    }

    container.innerHTML = renderEditorTemplate(this._getEditorTemplateParams());

    if (window.lucide) window.lucide.createIcons();

    // Event Bindings
    this.bindEvents();

    // Monaco Editor initialisieren
    if (window.monaco) {
      this.initMonaco();
    } else {
      window.addEventListener('monaco-ready', () => this.initMonaco(), { once: true });
    }

    this.updateViewModes();
  }

  bindEvents() {
    if (!this.container) return;

    // 0. Smart Threshold Generator Button
    const btnGenerateThresholds = this.container.querySelector('#btn-generate-thresholds');
    if (btnGenerateThresholds) {
      btnGenerateThresholds.onclick = () => this.generateThresholdsFromCurrentScript();
    }

    // 0b. Backlinks zu Tasks
    const btnJumpTasks = this.container.querySelector('#btn-editor-jump-tasks');
    if (btnJumpTasks) {
      btnJumpTasks.onclick = () => {
        const linked = this.getLinkedTasks();
        if (linked.length > 0 && window.openTaskInBacklog) {
          window.openTaskInBacklog(this.project, linked[0].id);
        }
      };
    }

    // Globaler Cmd+S / Ctrl+S Listener für JMeter Baumansicht
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's' && !e.shiftKey) {
        const isJmx = (this.currentFilename || '').endsWith('.jmx');
        if (isJmx && this.jmeterViewMode === 'tree') {
          e.preventDefault();
          if (this.onSaveShortcut) this.onSaveShortcut(this.getValue());
        }
      }
    });

    const btnCreateTask = this.container.querySelector('#btn-editor-create-task');
    if (btnCreateTask) {
      btnCreateTask.onclick = () => {
        if (window.createTaskForScript) {
          window.createTaskForScript(this.project, this.activeScript || { name: this.currentFilename });
        }
      };
    }

    // 1. Expand Button (wenn Panel minimiert ist)
    this.container.querySelectorAll('#btn-expand-editor-helper').forEach(btn => {
      btn.onclick = () => this.setHelperCollapsed(false);
    });

    // 2. Collapse Button (im Panel Header - für k6 & JMeter Palette)
    this.container.querySelectorAll('#btn-collapse-editor-helper').forEach(btn => {
      btn.onclick = () => this.setHelperCollapsed(true);
    });

    // 2b. Expand All / Collapse All Tree Buttons
    const btnExpandAll = this.container.querySelector('#btn-tree-expand-all');
    if (btnExpandAll) {
      btnExpandAll.onclick = () => {
        this.collapsedCategoryIds.clear();
        this.saveCollapsedCategories();
        this.updateHelperPanel();
      };
    }

    const btnCollapseAll = this.container.querySelector('#btn-tree-collapse-all');
    if (btnCollapseAll) {
      btnCollapseAll.onclick = () => {
        SNIPPET_CATEGORIES.forEach(c => {
          if (c.id !== 'all') this.collapsedCategoryIds.add(c.id);
        });
        this.saveCollapsedCategories();
        this.updateHelperPanel();
      };
    }

    // 3. Splitter Drag & Resize
    this.bindSplitterEvents();

    // 4. Suche Input
    const searchInput = this.container.querySelector('#editor-helper-search-input');
    if (searchInput) {
      searchInput.oninput = (e) => {
        this.helperSearchQuery = e.target.value;
        // Bei aktiver Suche gefundene Kategorien automatisch aufklappen
        if (this.helperSearchQuery.trim()) {
          this.collapsedCategoryIds.clear();
        }
        this.updateHelperPanel();
      };
    }

    // 4b. Clear Search Button
    const btnClearSearch = this.container.querySelector('#btn-clear-helper-search');
    if (btnClearSearch) {
      btnClearSearch.onclick = () => {
        this.helperSearchQuery = '';
        this.updateHelperPanel();
      };
    }

    // 5. Kategorie Auf-/Zuklappen (Tree Knoten)
    this.container.querySelectorAll('[data-toggle-category]').forEach(header => {
      header.onclick = (e) => {
        const catId = header.getAttribute('data-toggle-category');
        if (this.collapsedCategoryIds.has(catId)) {
          this.collapsedCategoryIds.delete(catId);
        } else {
          this.collapsedCategoryIds.add(catId);
        }
        this.saveCollapsedCategories();
        this.updateHelperPanel();
      };
    });

    // 6. Snippet Aktionen, Doppelklick & Mouse-Over Tooltip
    this.bindSnippetInteractions();

    // 7. JMeter Komponenten-Palette Events
    this.bindJMeterPaletteEvents();

    // 8. Modus-Combobox wenn kein Skript geöffnet ist
    const selectNoScript = this.container.querySelector('#select-no-script-helper-mode');
    if (selectNoScript) {
      selectNoScript.onchange = (e) => {
        this.noScriptHelperMode = e.target.value;
        localStorage.setItem('luprunner_no_script_helper_mode', this.noScriptHelperMode);
        this.updateHelperPanel();
      };
    }
  }

  bindJMeterPaletteEvents() {
    if (!this.container) return;

    // Position-Buttons (Danach / Davor / Hinein)
    this.container.querySelectorAll('.btn-palette-pos').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const pos = btn.getAttribute('data-pos');
        if (pos) {
          this.jmeterInsertPosition = pos;
          this.jmeterTreeView.insertPosition = pos;
          this.updateHelperPanel();
        }
      };
    });

    // Palette Suche
    const jmxSearchInput = this.container.querySelector('#jmeter-palette-search-input');
    if (jmxSearchInput) {
      jmxSearchInput.oninput = (e) => {
        this.jmeterPaletteSearchQuery = e.target.value;
        if (this.jmeterPaletteSearchQuery.trim()) {
          this.jmeterPaletteCollapsedCats.clear();
        }
        this.updateHelperPanel();
      };
    }

    const btnClearJmxSearch = this.container.querySelector('#btn-clear-jmeter-search');
    if (btnClearJmxSearch) {
      btnClearJmxSearch.onclick = () => {
        this.jmeterPaletteSearchQuery = '';
        this.updateHelperPanel();
      };
    }

    // Kategorie Auf-/Zuklappen
    this.container.querySelectorAll('[data-toggle-palette-cat]').forEach(header => {
      header.onclick = (e) => {
        e.stopPropagation();
        const catId = header.getAttribute('data-toggle-palette-cat');
        if (this.jmeterPaletteCollapsedCats.has(catId)) {
          this.jmeterPaletteCollapsedCats.delete(catId);
        } else {
          this.jmeterPaletteCollapsedCats.add(catId);
        }
        this.updateHelperPanel();
      };
    });

    const btnJmxExpandAll = this.container.querySelector('#btn-jmx-palette-expand-all');
    if (btnJmxExpandAll) {
      btnJmxExpandAll.onclick = () => {
        this.jmeterPaletteCollapsedCats.clear();
        this.updateHelperPanel();
      };
    }

    const btnJmxCollapseAll = this.container.querySelector('#btn-jmx-palette-collapse-all');
    if (btnJmxCollapseAll) {
      btnJmxCollapseAll.onclick = () => {
        JMETER_PALETTE_CATEGORIES.forEach(c => this.jmeterPaletteCollapsedCats.add(c.id));
        this.updateHelperPanel();
      };
    }

    // Element Hinzufügen (Klick auf ein aktives / implementiertes Element)
    this.container.querySelectorAll('[data-jmeter-add-tag]').forEach(item => {
      item.onclick = (e) => {
        e.stopPropagation();
        const tag = item.getAttribute('data-jmeter-add-tag');
        if (!tag) return;

        if (this.jmeterViewMode === 'code') {
          if (this.monacoInstance) {
            this.jmeterTreeView.loadXml(this.monacoInstance.getValue(), true);
          }
          this.jmeterViewMode = 'tree';
          this.updateViewModes();
        }

        this.jmeterTreeView.addElement(tag, this.jmeterInsertPosition);
      };
    });
  }

  saveCollapsedCategories() {
    localStorage.setItem('luprunner_editor_collapsed_cats', JSON.stringify([...this.collapsedCategoryIds]));
  }

  bindSplitterEvents() {
    const splitter = this.container.querySelector('#editor-helper-splitter');
    const panel = this.container.querySelector('#editor-helper-panel');
    if (!splitter || !panel) return;

    let startX = 0;
    let startWidth = 0;

    const onMouseMove = (e) => {
      if (!this.isDraggingSplitter) return;
      const delta = startX - e.clientX;
      const newWidth = Math.max(240, Math.min(startWidth + delta, 650));
      this.helperWidth = newWidth;
      panel.style.width = `${newWidth}px`;
      this.layout();
    };

    const onMouseUp = () => {
      if (!this.isDraggingSplitter) return;
      this.isDraggingSplitter = false;
      splitter.classList.remove('bg-indigo-500');
      document.body.classList.remove('select-none');
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);

      localStorage.setItem('luprunner_editor_helper_width', String(this.helperWidth));
      this.layout();
    };

    splitter.onmousedown = (e) => {
      e.preventDefault();
      this.isDraggingSplitter = true;
      startX = e.clientX;
      startWidth = panel.getBoundingClientRect().width;
      splitter.classList.add('bg-indigo-500');
      document.body.classList.add('select-none');

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    };
  }

  getOrCreateTooltip() {
    let tooltip = document.getElementById('editor-snippet-tooltip');
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.id = 'editor-snippet-tooltip';
      tooltip.className = 'fixed z-50 pointer-events-none hidden bg-[#18181b] text-zinc-100 border border-[#3f3f46] rounded-lg shadow-2xl p-3.5 text-xs w-[380px] max-w-sm transition-opacity duration-100';
      document.body.appendChild(tooltip);
    }
    this.tooltipEl = tooltip;
    return tooltip;
  }

  hideTooltip() {
    if (this.tooltipEl) {
      this.tooltipEl.classList.add('hidden');
    }
  }

  showSnippetTooltip(e, snippet) {
    const tooltip = this.getOrCreateTooltip();
    tooltip.innerHTML = renderSnippetTooltipHtml(snippet);

    const targetEl = e.currentTarget || e.target.closest('[data-snippet-tree-item]');
    if (!targetEl) return;

    const rect = targetEl.getBoundingClientRect();
    const tooltipWidth = 390;

    // Bevorzuge Positionierung links neben dem Tree-Panel (ragt in den Editor)
    let left = rect.left - tooltipWidth - 10;
    if (left < 10) {
      // Falls links nicht genug Platz ist, rechts platzieren
      left = Math.min(window.innerWidth - tooltipWidth - 10, rect.right + 10);
    }

    // Vertikal zentrieren bzw. im Viewport halten
    let top = rect.top - 20;
    if (top + 420 > window.innerHeight) {
      top = Math.max(10, window.innerHeight - 430);
    }

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.max(10, top)}px`;
    tooltip.classList.remove('hidden');
  }

  bindSnippetInteractions() {
    const listContainer = this.container.querySelector('[data-scroll-key="editor-snippets-scroll"]');
    if (!listContainer) return;

    // Scroll blendet Tooltip aus
    listContainer.onscroll = () => this.hideTooltip();

    const allSnippets = this.getAllSnippets();

    // Doppelklick auf Item fügt den Code an Cursor-Position ein
    this.container.querySelectorAll('[data-snippet-tree-item]').forEach(item => {
      const snippetId = item.getAttribute('data-snippet-tree-item');
      const snippet = allSnippets.find(s => s.id === snippetId);

      item.ondblclick = (e) => {
        e.stopPropagation();
        this.hideTooltip();
        if (snippet && snippet.code) {
          this.insertSnippetAtCursor(snippet.code, snippet.title);
        }
      };
    });

    // Mouse-Over Hover NUR auf das ? Icon
    this.container.querySelectorAll('[data-action="help"]').forEach(btn => {
      const snippetId = btn.getAttribute('data-snippet-id');
      const snippet = allSnippets.find(s => s.id === snippetId);

      btn.onmouseenter = (e) => {
        if (snippet) this.showSnippetTooltip(e, snippet);
      };

      btn.onmouseleave = () => {
        this.hideTooltip();
      };
    });

    // Klick auf Einfügen / Kopieren Buttons
    listContainer.onclick = (e) => {
      // 0. Jump to Task Button
      const jumpTaskBtn = e.target.closest('[data-action="jump-task"]');
      if (jumpTaskBtn) {
        e.stopPropagation();
        const taskId = jumpTaskBtn.getAttribute('data-task-id');
        if (taskId && window.openTaskInBacklog) {
          window.openTaskInBacklog(this.project, taskId);
        }
        return;
      }

      // 0b. Create Task Button
      const createTaskBtn = e.target.closest('[data-action="create-task"]');
      if (createTaskBtn) {
        e.stopPropagation();
        if (window.createTaskForScript) {
          window.createTaskForScript(this.project, this.activeScript || { name: this.currentFilename });
        }
        return;
      }

      // 1. Einfügen Button
      const insertBtn = e.target.closest('[data-action="insert"]');
      if (insertBtn) {
        e.stopPropagation();
        this.hideTooltip();
        const snippetId = insertBtn.getAttribute('data-snippet-id');
        const snippet = allSnippets.find(s => s.id === snippetId);
        if (snippet && snippet.code) {
          this.insertSnippetAtCursor(snippet.code, snippet.title);
        }
        return;
      }

      // 2. Kopieren Button
      const copyBtn = e.target.closest('[data-action="copy"]');
      if (copyBtn) {
        e.stopPropagation();
        const snippetId = copyBtn.getAttribute('data-snippet-id');
        const snippet = allSnippets.find(s => s.id === snippetId);
        if (snippet && snippet.code && navigator.clipboard) {
          navigator.clipboard.writeText(snippet.code);
          if (window.luprunnerNotify) {
            window.luprunnerNotify(`'${snippet.title}' in Zwischenablage kopiert`, 'success', 2000);
          }
        }
        return;
      }
    };
  }

  setHelperCollapsed(collapsed) {
    this.hideTooltip();
    this.isHelperCollapsed = !!collapsed;
    localStorage.setItem('luprunner_editor_helper_collapsed', String(this.isHelperCollapsed));
    if (this.jmeterTreeView) {
      this.jmeterTreeView.setHelperCollapsed(this.isHelperCollapsed);
    }

    if (!this.container) return;

    const helperSplitter = this.container.querySelector('#editor-helper-splitter');
    if (helperSplitter) {
      helperSplitter.classList.toggle('hidden', this.isHelperCollapsed);
    }

    this.updateHelperPanel();
    this.layout();
  }

  updateHelperPanel() {
    if (!this.container) return;
    const panel = this.container.querySelector('#editor-helper-panel');
    if (!panel) return;

    // Scroll Position sichern (nur wenn nicht eingeklappt)
    const scrollEl = panel.querySelector('[data-scroll-key="editor-snippets-scroll"]');
    const scrollTop = scrollEl ? scrollEl.scrollTop : 0;
    const jmxScrollEl = panel.querySelector('#jmeter-palette-scroll');
    const jmxScrollTop = jmxScrollEl ? jmxScrollEl.scrollTop : 0;

    const tempContainer = document.createElement('div');
    tempContainer.innerHTML = renderEditorTemplate(this._getEditorTemplateParams({
      isHelperCollapsed: this.isHelperCollapsed
    }));

    const newPanel = tempContainer.querySelector('#editor-helper-panel');
    if (newPanel) {
      panel.style.width = newPanel.style.width;
      panel.className = newPanel.className;
      panel.innerHTML = newPanel.innerHTML;
      if (window.lucide) window.lucide.createIcons();
      this.bindEvents();

      if (!this.isHelperCollapsed) {
        const newScrollEl = panel.querySelector('[data-scroll-key="editor-snippets-scroll"]');
        if (newScrollEl) newScrollEl.scrollTop = scrollTop;
        const newJmxScrollEl = panel.querySelector('#jmeter-palette-scroll');
        if (newJmxScrollEl) newJmxScrollEl.scrollTop = jmxScrollTop;
      }
    }
  }

  insertSnippetAtCursor(snippetCode = '', snippetTitle = 'Funktion') {
    if (!this.monacoInstance) return;

    const selection = this.monacoInstance.getSelection();
    if (!selection) return;

    // Text an Cursor-Position einfügen
    const op = {
      range: selection,
      text: snippetCode,
      forceMoveMarkers: true
    };

    this.monacoInstance.executeEdits('helper-snippet-insert', [op]);
    this.monacoInstance.focus();

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`✨ '${snippetTitle}' an Cursor-Position eingefügt`, 'success', 2500);
    }
  }

  rebindMonacoHost() {
    const el = document.getElementById('monaco-host');
    if (!el || !this.monacoInstance) return;
    
    // Monaco DOM-Knoten in den neuen Host einhängen
    const domNode = this.monacoInstance.getDomNode();
    if (domNode && domNode.parentNode !== el) {
      el.appendChild(domNode);
    }
  }

  initMonaco() {
    const el = document.getElementById('monaco-host');
    if (!el) return;

    if (this.monacoInstance) {
      this.rebindMonacoHost();
      this.layout();
      return;
    }

    const isLight = document.documentElement.classList.contains('light');
    this.monacoInstance = window.monaco.editor.create(el, {
      value: this.currentCode,
      language: this.detectLanguage(this.currentFilename),
      theme: isLight ? 'vs' : 'vs-dark',
      automaticLayout: true,
      fontSize: 13,
      fontFamily: "Menlo, Monaco, 'Courier New', monospace",
      minimap: { enabled: true },
      lineNumbers: 'on',
      scrollBeyondLastLine: false,
      renderWhitespace: 'selection',
      tabSize: 2
    });

    window.addEventListener('theme-changed', (e) => {
      if (this.monacoInstance && window.monaco) {
        window.monaco.editor.setTheme(e.detail.theme === 'light' ? 'vs' : 'vs-dark');
      }
    });

    // Content change event
    this.monacoInstance.onDidChangeModelContent(() => {
      if (this.isSilentUpdate) return;
      if (this.onContentChanged) {
        this.onContentChanged(this.getValue());
      }
    });

    // Cmd+S / Ctrl+S Keybinding
    this.monacoInstance.addCommand(window.monaco.KeyMod.CtrlCmd | window.monaco.KeyCode.KeyS, () => {
      if (this.onSaveShortcut) {
        this.onSaveShortcut();
      }
    });

    // Cmd+Shift+S / Ctrl+Shift+S Keybinding (Save As)
    this.monacoInstance.addCommand(window.monaco.KeyMod.CtrlCmd | window.monaco.KeyMod.Shift | window.monaco.KeyCode.KeyS, () => {
      if (this.onSaveAsShortcut) {
        this.onSaveAsShortcut();
      }
    });

    // Kontextmenü-Aktion: "🔄 Durch Testdaten ersetzen..."
    this.monacoInstance.addAction({
      id: 'luprunner-replace-with-testdata',
      label: '🔄 Durch Testdaten ersetzen...',
      contextMenuGroupId: 'modification',
      contextMenuOrder: 1.5,
      precondition: 'editorHasSelection',
      run: (ed) => {
        const selection = ed.getSelection();
        const selectedText = ed.getModel().getValueInRange(selection);
        if (selectedText && selectedText.trim().length > 0) {
          this.openReplaceWithTestdataModal(selectedText, selection);
        }
      }
    });

    // HAR-Archiv Paste Erkennung & Auto-Konvertierung
    this.monacoInstance.onDidPaste(async () => {
      const currentVal = this.monacoInstance.getValue();
      if (currentVal.includes('"log"') && currentVal.includes('"entries"')) {
        try {
          const parsed = JSON.parse(currentVal);
          if (parsed && parsed.log && Array.isArray(parsed.log.entries) && parsed.log.entries.length > 0) {
            const doConvert = confirm(`✨ HAR-Aufzeichnung mit ${parsed.log.entries.length} Anfragen erkannt!\n\nMöchtest du diese Aufzeichnung automatisch in ein sauberes Grafana k6 Lasttestszenario konvertieren?`);
            if (doConvert) {
              const token = localStorage.getItem('luprunner_token');
              const res = await fetch('/api/v1/projects/convert-har', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                  name: this.currentFilename,
                  har_content: currentVal,
                  filter_assets: true
                })
              });
              if (res.ok) {
                const data = await res.json();
                if (data.k6_script) {
                  this.setContent(data.k6_script, this.currentFilename);
                  if (this.onContentChanged) {
                    this.onContentChanged(data.k6_script);
                  }
                }
              }
            }
          }
        } catch (err) {
          // Kein vollständiges JSON
        }
      }
    });
  }

  detectLanguage(filename = '') {
    if (filename.endsWith('.jmx') || filename.endsWith('.xml')) return 'xml';
    if (filename.endsWith('.json') || filename.endsWith('.har')) return 'json';
    if (filename.endsWith('.md')) return 'markdown';
    return 'javascript';
  }

  setContent(code = '', filename = 'script.js') {
    this.hideDiff();
    this.currentCode = code;
    this.currentFilename = filename;

    const isJmx = filename.endsWith('.jmx');
    if (isJmx) {
      this.jmeterTreeView.setContext(this.project, this.activeScript || { name: filename });
      this.jmeterTreeView.loadXml(code, true);
    }

    if (this.monacoInstance) {
      this.isSilentUpdate = true;
      const model = this.monacoInstance.getModel();
      if (model) {
        window.monaco.editor.setModelLanguage(model, this.detectLanguage(filename));
        this.monacoInstance.setValue(code);
      }
      this.isSilentUpdate = false;
    }

    this.updateHelperPanel();
    this.updateViewModes();
    this.layout();
  }

  getValue() {
    const isJmx = (this.currentFilename || '').endsWith('.jmx');
    if (isJmx && this.jmeterViewMode === 'tree') {
      return this.jmeterTreeView.serializeXml();
    }
    return this.monacoInstance ? this.monacoInstance.getValue() : this.currentCode;
  }

  updateViewModes() {
    if (!this.container) return;
    const isJmx = (this.currentFilename || '').endsWith('.jmx');
    if (this.jmeterTreeView) {
      this.jmeterTreeView.isHelperCollapsed = this.isHelperCollapsed;
    }
    const visualHost = this.container.querySelector('#jmeter-visual-host');
    const codeToolbarHost = this.container.querySelector('#jmeter-code-toolbar-host');
    const monacoHost = this.container.querySelector('#monaco-host');
    const helperPanel = this.container.querySelector('#editor-helper-panel');
    const helperSplitter = this.container.querySelector('#editor-helper-splitter');

    // Helper Panel Splitter nach isHelperCollapsed steuern
    if (helperSplitter) {
      helperSplitter.classList.toggle('hidden', this.isHelperCollapsed);
    }
    this.updateHelperPanel();

    if (isJmx) {
      if (this.jmeterViewMode === 'tree') {
        this.jmeterTreeView.setViewMode('tree');
        if (visualHost) {
          visualHost.classList.remove('hidden');
          visualHost.classList.add('flex', 'flex-col');
          this.jmeterTreeView.render(visualHost);
        }
        if (codeToolbarHost) codeToolbarHost.classList.add('hidden');
        if (monacoHost) monacoHost.classList.add('hidden');
      } else {
        this.jmeterTreeView.setViewMode('code');
        if (visualHost) {
          visualHost.classList.add('hidden');
          visualHost.classList.remove('flex', 'flex-col');
        }
        if (codeToolbarHost) {
          codeToolbarHost.classList.remove('hidden');
          codeToolbarHost.innerHTML = renderJMeterToolbarTemplate({
            activeViewMode: 'code',
            filename: this.currentFilename,
            isLaunching: this.jmeterTreeView.isLaunching,
            isHelperCollapsed: this.isHelperCollapsed
          });
          if (window.lucide) window.lucide.createIcons();
          this.bindJMeterCodeToolbarEvents(codeToolbarHost);
        }
        if (monacoHost) {
          monacoHost.classList.remove('hidden');
          this.layout();
        }
      }
    } else {
      if (visualHost) {
        visualHost.classList.add('hidden');
        visualHost.classList.remove('flex', 'flex-col');
      }
      if (codeToolbarHost) codeToolbarHost.classList.add('hidden');
      if (monacoHost) monacoHost.classList.remove('hidden');
      this.layout();
    }
  }

  bindJMeterCodeToolbarEvents(toolbarEl) {
    if (!toolbarEl) return;
    const btnTree = toolbarEl.querySelector('#btn-jmx-toggle-tree');
    if (btnTree) {
      btnTree.onclick = () => {
        const latestXml = this.monacoInstance ? this.monacoInstance.getValue() : this.currentCode;
        this.jmeterViewMode = 'tree';
        this.jmeterTreeView.setViewMode('tree');
        this.jmeterTreeView.loadXml(latestXml, true);
        this.updateViewModes();
      };
    }
    const btnLaunch = toolbarEl.querySelector('#btn-jmx-launch-gui');
    if (btnLaunch) {
      btnLaunch.onclick = () => this.jmeterTreeView.launchJMeterGui();
    }
    const btnReload = toolbarEl.querySelector('#btn-jmx-reload-from-disk');
    if (btnReload) {
      btnReload.onclick = () => this.jmeterTreeView.reloadFromDisk();
    }
    const btnExpand = toolbarEl.querySelector('#btn-expand-editor-helper');
    if (btnExpand) {
      btnExpand.onclick = () => this.setHelperCollapsed(false);
    }
  }

  setReadOnly(readOnly) {
    if (this.monacoInstance) {
      this.monacoInstance.updateOptions({ readOnly });
    }
  }

  layout() {
    if (this.monacoInstance) {
      this.monacoInstance.layout();
      requestAnimationFrame(() => {
        if (this.monacoInstance) this.monacoInstance.layout();
      });
    }
    if (this.diffEditorInstance) {
      this.diffEditorInstance.layout();
    }
  }

  showDiff(filePath, oldContent = '', newContent = '', isStaged = false) {
    if (!this.container) return;
    const monacoHost = this.container.querySelector('#monaco-host');
    const diffHost = this.container.querySelector('#monaco-diff-host');
    const visualHost = this.container.querySelector('#jmeter-visual-host');
    const codeToolbarHost = this.container.querySelector('#jmeter-code-toolbar-host');

    if (monacoHost) monacoHost.classList.add('hidden');
    if (visualHost) visualHost.classList.add('hidden');
    if (codeToolbarHost) codeToolbarHost.classList.add('hidden');
    if (diffHost) diffHost.classList.remove('hidden');

    if (!this.diffEditorInstance && window.monaco) {
      const isLight = document.documentElement.classList.contains('light');
      this.diffEditorInstance = window.monaco.editor.createDiffEditor(diffHost, {
        theme: isLight ? 'vs' : 'vs-dark',
        automaticLayout: true,
        fontSize: 13,
        fontFamily: "Menlo, Monaco, 'Courier New', monospace",
        readOnly: true,
        renderSideBySide: true,
        scrollBeyondLastLine: false
      });

      window.addEventListener('theme-changed', (e) => {
        if (this.diffEditorInstance && window.monaco) {
          window.monaco.editor.setTheme(e.detail.theme === 'light' ? 'vs' : 'vs-dark');
        }
      });
    }

    if (this.diffEditorInstance && window.monaco) {
      const lang = this.detectLanguage(filePath);
      const originalModel = window.monaco.editor.createModel(oldContent, lang);
      const modifiedModel = window.monaco.editor.createModel(newContent, lang);
      this.diffEditorInstance.setModel({
        original: originalModel,
        modified: modifiedModel
      });
      this.diffEditorInstance.layout();
    }
  }

  hideDiff() {
    if (!this.container) return;
    const diffHost = this.container.querySelector('#monaco-diff-host');
    if (diffHost) diffHost.classList.add('hidden');
    this.updateViewModes();
    if (this.monacoInstance) this.monacoInstance.layout();
  }

  /**
   * Navigiert den Monaco Editor zu einer bestimmten Zeile und Spalte und markiert den Treffer
   */
  goToLine(lineNumber, column = 1, length = 0) {
    if (!lineNumber) return;
    const isJmx = (this.currentFilename || '').endsWith('.jmx');
    if (isJmx && this.jmeterViewMode === 'tree') {
      this.jmeterViewMode = 'code';
      this.updateViewModes();
    }
    if (this.monacoInstance) {
      this.monacoInstance.revealLineInCenter(lineNumber);
      if (length > 0) {
        this.monacoInstance.setSelection({
          startLineNumber: lineNumber,
          startColumn: column,
          endLineNumber: lineNumber,
          endColumn: column + length
        });
      } else {
        this.monacoInstance.setPosition({ lineNumber, column });
      }
      this.monacoInstance.focus();
    }
  }

  /**
   * Öffnet das Kontext-Modal zum Ersetzen des markierten Werts mit TDM-Testdaten
   */
  async openReplaceWithTestdataModal(selectedText, selection) {
    let pools = [];
    try {
      const res = await fetch('/api/v1/tdm/pools');
      if (res.ok) {
        pools = await res.json();
      }
    } catch (err) {
      console.warn('Konnte TDM-Pools nicht laden:', err);
    }

    const modalContainer = document.getElementById('modal-container') || document.body;
    let modalWrapper = document.getElementById('editor-tdm-modal-wrapper');
    if (!modalWrapper) {
      modalWrapper = document.createElement('div');
      modalWrapper.id = 'editor-tdm-modal-wrapper';
      modalContainer.appendChild(modalWrapper);
    }

    modalWrapper.innerHTML = renderReplaceWithTestdataModalTemplate({
      pools: pools,
      selectedText: selectedText
    });
    if (window.lucide) window.lucide.createIcons({ root: modalWrapper });

    const poolSelect = modalWrapper.querySelector('#select-tdm-pool');
    const colSelect = modalWrapper.querySelector('#select-tdm-col');
    const prevIter = modalWrapper.querySelector('#preview-iteration-syntax');
    const prevNext = modalWrapper.querySelector('#preview-next-syntax');
    const chkTemplate = modalWrapper.querySelector('#chk-use-template-interpolation');

    const updateColumns = () => {
      if (!poolSelect || !colSelect) return;
      const selectedPoolName = poolSelect.value;
      const pool = pools.find(p => p.name === selectedPoolName);
      colSelect.innerHTML = '';
      if (pool && pool.columns && pool.columns.length > 0) {
        pool.columns.forEach(c => {
          const opt = document.createElement('option');
          opt.value = c.column_name;
          opt.textContent = `${c.column_name} (${c.data_type || 'unique'})`;
          colSelect.appendChild(opt);
        });
      } else {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Keine Spalten vorhanden';
        colSelect.appendChild(opt);
      }
      updatePreviews();
    };

    const updatePreviews = () => {
      const col = colSelect?.value || 'SPALTE';
      const useTmpl = chkTemplate?.checked ?? true;
      if (prevIter) {
        prevIter.textContent = useTmpl ? `\${vars.${col}}` : `vars.${col}`;
      }
      if (prevNext) {
        prevNext.textContent = useTmpl ? `\${vars.next.${col}}` : `vars.next.${col}`;
      }
    };

    if (poolSelect) {
      poolSelect.addEventListener('change', updateColumns);
      updateColumns();
    }
    if (colSelect) {
      colSelect.addEventListener('change', updatePreviews);
    }
    if (chkTemplate) {
      chkTemplate.addEventListener('change', updatePreviews);
    }

    const closeModal = () => {
      modalWrapper.innerHTML = '';
    };
    modalWrapper.querySelectorAll('.btn-close-modal').forEach(btn => {
      btn.addEventListener('click', closeModal);
    });

    const confirmBtn = modalWrapper.querySelector('#btn-confirm-replace-testdata');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', async () => {
        const poolName = poolSelect?.value;
        const colName = colSelect?.value;
        if (!poolName || !colName) {
          alert('Bitte wähle einen Testdaten-Pool und eine Spalte aus.');
          return;
        }

        const modeInput = modalWrapper.querySelector('input[name="tdm-mode"]:checked');
        const mode = modeInput ? modeInput.value : 'iteration';
        const useTmpl = chkTemplate?.checked ?? true;
        const autoBoilerplate = modalWrapper.querySelector('#chk-auto-inject-boilerplate')?.checked ?? true;

        const expr = (mode === 'next') ? `vars.next.${colName}` : `vars.${colName}`;
        const replacement = useTmpl ? `\${${expr}}` : expr;

        // 1. Monaco Edit ausführen
        this.monacoInstance.executeEdits('replace-with-testdata', [{
          range: selection,
          text: replacement,
          forceMoveMarkers: true
        }]);

        // 2. TDM-Boilerplate im Code sicherstellen
        if (autoBoilerplate) {
          this._ensureTdmBoilerplateInCode(poolName);
        }

        // 3. Metadaten (tdm_pools) im Skript / Manifest hinterlegen
        await this._registerTdmPoolInScriptMetadata(poolName);

        closeModal();

        // 4. Benachrichtigung / Feedback
        const msg = `Ersetzt durch '${replacement}' & Pool '${poolName}' im Skript-Manifest verknüpft.`;
        if (window.outputTerminalAddLog) {
          window.outputTerminalAddLog(`[TDM] ${msg}`);
        }
        if (this.onContentChanged) {
          this.onContentChanged(this.getValue());
        }
      });
    }
  }

  /**
   * Stellt sicher, dass das TDM-Grundgerüst (Import, vars.bind, teardown) im k6-Code vorhanden ist
   */
  _ensureTdmBoilerplateInCode(poolName) {
    let code = this.monacoInstance.getValue();
    let modified = false;

    // 1. Import & Init sicherstellen
    if (!code.includes("from './lib/tdm.js'") && !code.includes("from './tdm.js'")) {
      const importBlock = "import { TdmClient } from './lib/tdm.js';\n\nconst tdm = new TdmClient();\ntdm.connect();\n\n";
      code = importBlock + code;
      modified = true;
    } else if (!code.includes("new TdmClient(")) {
      code = code + "\n\nconst tdm = new TdmClient();\ntdm.connect();\n";
      modified = true;
    }

    // 2. vars.bind(poolName) in default function sicherstellen
    const bindRegex = new RegExp(`tdm\\.bind\\s*\\(\\s*['"]${poolName}['"]\\s*\\)`);
    if (!bindRegex.test(code)) {
      const defaultFuncRegex = /export\s+default\s+function\s*\([^\)]*\)\s*\{/;
      const match = code.match(defaultFuncRegex);
      if (match) {
        const insertPos = match.index + match[0].length;
        const bindStatement = `\n  const vars = tdm.bind('${poolName}');`;
        code = code.slice(0, insertPos) + bindStatement + code.slice(insertPos);
        modified = true;
      }
    }

    // 3. Teardown sicherstellen
    if (!code.includes("tdm.disconnect()") && !code.includes("export function teardown")) {
      code += "\n\nexport function teardown() {\n  tdm.disconnect();\n}\n";
      modified = true;
    }

    if (modified) {
      this.isSilentUpdate = true;
      this.monacoInstance.setValue(code);
      this.isSilentUpdate = false;
    }
  }

  /**
   * Speichert die verknüpften Pools (tdm_pools) in den Skript-Metadaten
   */
  async _registerTdmPoolInScriptMetadata(poolName) {
    if (!this.activeScript || !this.project) return;
    try {
      const currentOpts = Object.assign({}, this.activeScript.script_options_json || {});
      const pools = Array.isArray(currentOpts.tdm_pools) ? [...currentOpts.tdm_pools] : [];
      if (!pools.includes(poolName)) {
        pools.push(poolName);
        currentOpts.tdm_pools = pools;
        this.activeScript.script_options_json = currentOpts;

        const token = localStorage.getItem('luprunner_token');
        await fetch(`/api/v1/projects/${this.project.id}/scripts/${this.activeScript.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            content: this.getValue(),
            script_options_json: currentOpts
          })
        });
      }
    } catch (e) {
      console.warn('Fehler beim Aktualisieren der Skript-Metadaten:', e);
    }
  }
}
