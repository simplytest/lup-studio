/**
 * editor_snippets_mixin.js
 * Mixin für Editor (Tasks & SLA-Snippets). Reines Code-Refactoring.
 */
import { EDITOR_SNIPPETS } from './editor_snippets.js';

export const editorSnippetsMixin = {
  setProjectTasks(tasks = []) {
    this.projectTasks = Array.isArray(tasks) ? tasks : [];
    this.updateHelperPanel();
  },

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
  },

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
  },

  setProjectSlas(slas = []) {
    this.projectSlas = Array.isArray(slas) ? slas : [];
    this.updateHelperPanel();
  },

  setProjectCriteria(criteria = []) {
    this.projectCriteria = Array.isArray(criteria) ? criteria : [];
  },

  async loadProjectSlas(project) {
    if (!project) return;
    this.project = project;
    this.projectTasks = project.config_json?.tasks || [];
    this.projectCriteria = [];
    try {
      const token = localStorage.getItem('luprunner_token');
      const headers = { 'Authorization': `Bearer ${token}` };
      const [slaRes, critRes] = await Promise.all([
        fetch(`/api/v1/projects/${project.id}/slas`, { headers }),
        fetch(`/api/v1/projects/${project.id}/test-criteria`, { headers })
      ]);
      if (slaRes.ok) {
        this.projectSlas = await slaRes.json();
        this.updateHelperPanel();
      }
      if (critRes.ok) {
        const critData = await critRes.json();
        this.projectCriteria = critData.map(c => ({
          id: c.id,
          name: c.name,
          description: c.description,
          ...(c.payload || {})
        }));
      }
    } catch (_) {}
  },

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
  },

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
  },

  getAllSnippets() {
    const taskData = this.buildTaskSnippets();
    return [...taskData.snippets, ...this.buildSlaSnippets(), ...EDITOR_SNIPPETS];
  }
};
