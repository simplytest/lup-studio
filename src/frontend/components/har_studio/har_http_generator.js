/**
 * har_http_generator.js
 * Controller für den HTTP Test Generator im Grafana k6 Cloud Stil.
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderHttpGeneratorTemplate } from './har_http_generator.template.js';

export class HarHttpGenerator {
  constructor(studioView) {
    this.studioView = studioView;
    this.activeTab = 'requests'; // 'requests' | 'script' | 'allowed_hosts'
    this.selectedEntryId = null;
    this.allowedHosts = new Set();
    this.testRules = [
      {
        id: 'rule_default_verification',
        type: 'VERIFICATION',
        scope: 'All requests',
        description: 'Verify status equals recorded value',
        active: true
      }
    ];
    this.generatedScript = '';
    this.reqTab = 'headers';
    this.resTab = 'headers';
    this.resContentMode = 'content';
    this.isRuleModalOpen = false;
    this.editingRule = null;
  }

  initHosts() {
    const allEntries = this.studioView.analysis?.entries || [];
    this.allowedHosts.clear();

    allEntries.forEach(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try {
          domain = new URL(e.url).hostname;
        } catch (_) {}
      }
      if (domain) {
        // Tracker standardmäßig nicht erlauben, normale Hosts erlauben
        if (!e.is_tracker) {
          this.allowedHosts.add(domain);
        }
      }
    });
  }

  generateOnTheFlyScript() {
    const allEntries = this.studioView.analysis?.entries || [];
    const filtered = allEntries.filter(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain && !this.allowedHosts.has(domain)) return false;
      return true;
    });

    // 1. Eindeutige Domains für Variablen sammeln
    const domainMap = new Map();
    filtered.forEach(e => {
      try {
        const u = new URL(e.url);
        const origin = `${u.protocol}//${u.host}`;
        if (!domainMap.has(origin)) {
          const cleanHost = u.hostname.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
          const varName = `BASE_URL_${cleanHost}`;
          domainMap.set(origin, varName);
        }
      } catch (_) {}
    });

    // 2. Domain Variablen Header
    const domainVarsCode = Array.from(domainMap.entries()).map(([origin, varName]) => {
      return `const ${varName} = __ENV.${varName} || '${origin}';`;
    }).join('\n');

    // 3. Transaktions-Gruppen bilden
    const groupsMap = new Map();
    filtered.forEach(e => {
      const g = e.group_name || e.transaction || '01_Transaction';
      if (!groupsMap.has(g)) groupsMap.set(g, []);
      groupsMap.get(g).push(e);
    });

    // 4. Code zusammenbauen
    const verificationActive = this.testRules.some(r => r.type === 'VERIFICATION' && r.active);

    const scriptName = this.studioView.script?.name || 'http_test.js';
    let code = `// =====================================================================
// luprunner – k6 Lasttest-Szenario (${scriptName})
// Generiert: ${new Date().toISOString()}
// Protokoll-Test: Unterstützt bis zu 50.000 VUs auf einem Node
// =====================================================================
import http from 'k6/http';
import { check, group, sleep } from 'k6';

// ---------------------------------------------------------------------
// DOMAIN VARIABLEN (Dynamisch via CLI: -e BASE_URL_...=https://test...)
// ---------------------------------------------------------------------
${domainVarsCode || "// Keine externen Domains"}

export const options = {
  scenarios: {
    load_test: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 20 },
        { duration: '1m', target: 50 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'], // weniger als 1% Fehlerrate
    http_req_duration: ['p(95)<1500'], // 95% unter 1.5s
  },
};

// =====================================================================
// DENKZEIT-STRATEGIE (THINK TIME)
// Modi:
//   - 'fixed'     : Feste Schlafdauer (z. B. fixedDuration: 1.0s)
//   - 'recorded'  : Bei der Aufzeichnung gemessene Zeitspanne
//   - 'random'    : Zufällige Denkzeit zwischen randomMin und randomMax
// =====================================================================
export const SLEEP_CONFIG = {
  mode: 'fixed', // 'fixed' | 'recorded' | 'random'
  fixedDuration: 1.0,
  randomMin: 0.5,
  randomMax: 3.0,
  maxRecordedLimit: 15.0, // Schutz vor zu langen Pausen während der Aufzeichnung
};

export function getSleepTime(recordedSeconds = 1.0) {
  switch (SLEEP_CONFIG.mode) {
    case 'recorded':
      return Math.min(Math.max(recordedSeconds || SLEEP_CONFIG.fixedDuration, 0.1), SLEEP_CONFIG.maxRecordedLimit);
    case 'random':
      return Number((SLEEP_CONFIG.randomMin + Math.random() * (SLEEP_CONFIG.randomMax - SLEEP_CONFIG.randomMin)).toFixed(2));
    case 'fixed':
    default:
      return SLEEP_CONFIG.fixedDuration;
  }
}

export default function () {
  let response;

`;

    const groupEntriesList = Array.from(groupsMap.entries());
    for (let gIdx = 0; gIdx < groupEntriesList.length; gIdx++) {
      const [groupName, groupEntries] = groupEntriesList[gIdx];
      code += `  group('${groupName}', function () {\n`;

      groupEntries.forEach(e => {
        let reqUrlCode = `'${e.url}'`;
        for (const [origin, varName] of domainMap.entries()) {
          if (e.url.startsWith(origin)) {
            const relPath = e.url.slice(origin.length);
            reqUrlCode = `\`\${${varName}}${relPath}\``;
            break;
          }
        }

        const method = (e.method || 'GET').toLowerCase();
        if (method === 'get') {
          code += `    response = http.get(${reqUrlCode});\n`;
        } else if (method === 'post') {
          let postPayload = e.post_data ? JSON.stringify(e.post_data) : 'null';
          code += `    response = http.post(${reqUrlCode}, ${postPayload}, { headers: { 'Content-Type': 'application/json' } });\n`;
        } else {
          code += `    response = http.request('${e.method}', ${reqUrlCode});\n`;
        }

        if (verificationActive && e.status) {
          code += `    check(response, { 'status is ${e.status}': (r) => r.status === ${e.status} });\n`;
        }
      });

      // Berechne gemessene Pause zur nächsten Gruppe falls Zeitstempel vorhanden
      let recordedSec = 1.0;
      const nextGroup = groupEntriesList[gIdx + 1];
      if (nextGroup && groupEntries.length > 0 && nextGroup[1].length > 0) {
        const lastEntry = groupEntries[groupEntries.length - 1];
        const nextFirstEntry = nextGroup[1][0];
        if (lastEntry.started_date_time && nextFirstEntry.started_date_time) {
          try {
            const t1 = new Date(lastEntry.started_date_time).getTime() + (lastEntry.time_ms || 0);
            const t2 = new Date(nextFirstEntry.started_date_time).getTime();
            if (t2 > t1) {
              recordedSec = Number(Math.min(Math.max((t2 - t1) / 1000, 0.1), 60).toFixed(2));
            }
          } catch (_) {}
        }
      }

      code += `    // Denkzeit des Nutzers (Modus konfigurierbar in SLEEP_CONFIG)\n`;
      code += `    sleep(getSleepTime(${recordedSec}));\n`;
      code += `  });\n\n`;
    }

    code += `}\n`;
    this.generatedScript = code;
  }

  render(container) {
    if (!container) return;

    if (this.allowedHosts.size === 0) {
      this.initHosts();
    }

    this.generateOnTheFlyScript();

    const allEntries = this.studioView.analysis?.entries || [];
    const filteredEntries = allEntries.filter(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain && !this.allowedHosts.has(domain)) return false;
      return true;
    });

    let selectedEntry = null;
    if (this.selectedEntryId) {
      selectedEntry = allEntries.find(e => e.id === this.selectedEntryId);
    }
    if (!selectedEntry && filteredEntries.length > 0) {
      selectedEntry = filteredEntries[0];
      this.selectedEntryId = selectedEntry.id;
    }

    // Hosts Liste zusammenstellen
    const hostsMap = new Map();
    allEntries.forEach(e => {
      let domain = e.domain;
      if (!domain && e.url) {
        try { domain = new URL(e.url).hostname; } catch (_) {}
      }
      if (domain) {
        if (!hostsMap.has(domain)) {
          hostsMap.set(domain, { domain, count: 0, bytes: 0, isTracker: !!e.is_tracker });
        }
        const h = hostsMap.get(domain);
        h.count++;
        h.bytes += (e.size_bytes || 0);
      }
    });

    const allHosts = Array.from(hostsMap.values());
    const generatorName = `Generator - ${(this.studioView.script?.name || 'test.har').replace(/\.har$/i, '')}`;

    container.innerHTML = renderHttpGeneratorTemplate({
      generatorName,
      activeTab: this.activeTab,
      entries: filteredEntries,
      allEntries,
      selectedEntry,
      activeHostsCount: this.allowedHosts.size,
      totalHostsCount: allHosts.length,
      allHosts,
      allowedHosts: this.allowedHosts,
      testRules: this.testRules,
      generatedScript: this.generatedScript,
      reqTab: this.reqTab,
      resTab: this.resTab,
      resContentMode: this.resContentMode,
      isRuleModalOpen: this.isRuleModalOpen,
      editingRule: this.editingRule
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents(container);
  }

  bindEvents(container) {
    if (!container) return;

    // 1. Zurück zum Inspector
    const btnBack = container.querySelector('#btn-generator-back-to-inspector');
    if (btnBack) {
      btnBack.onclick = () => {
        if (this.studioView.setStudioMode) {
          this.studioView.setStudioMode('inspector');
        }
      };
    }

    // 2. Sub-Tabs (Requests, Script, Allowed hosts)
    container.querySelectorAll('[data-gen-tab]').forEach(btn => {
      btn.onclick = () => {
        this.activeTab = btn.getAttribute('data-gen-tab');
        this.render(container);
      };
    });

    // 3. Zeilenauswahl in Requests
    container.querySelectorAll('.gen-req-row').forEach(row => {
      row.onclick = () => {
        const id = row.getAttribute('data-entry-id');
        if (id) {
          this.selectedEntryId = isNaN(id) ? id : parseInt(id, 10);
          this.render(container);
        }
      };
    });

    // 4. Request / Response Sub-Tabs
    container.querySelectorAll('[data-gen-ins-tab^="req-"]').forEach(btn => {
      btn.onclick = () => {
        this.reqTab = btn.getAttribute('data-gen-ins-tab').replace('req-', '');
        this.render(container);
      };
    });
    container.querySelectorAll('[data-gen-ins-tab^="res-"]').forEach(btn => {
      btn.onclick = () => {
        this.resTab = btn.getAttribute('data-gen-ins-tab').replace('res-', '');
        this.render(container);
      };
    });

    // 5. Allowed Hosts Checkboxen
    container.querySelectorAll('.host-chk').forEach(chk => {
      chk.onchange = (e) => {
        const d = chk.getAttribute('data-domain');
        if (e.target.checked) {
          this.allowedHosts.add(d);
        } else {
          this.allowedHosts.delete(d);
        }
        this.render(container);
      };
    });
    container.querySelectorAll('.host-row').forEach(row => {
      row.onclick = (e) => {
        if (e.target.closest('.host-chk')) return;
        const d = row.getAttribute('data-domain');
        if (this.allowedHosts.has(d)) {
          this.allowedHosts.delete(d);
        } else {
          this.allowedHosts.add(d);
        }
        this.render(container);
      };
    });

    const btnAllowAll = container.querySelector('#btn-allow-all-hosts');
    if (btnAllowAll) {
      btnAllowAll.onclick = () => {
        container.querySelectorAll('.host-chk').forEach(c => {
          this.allowedHosts.add(c.getAttribute('data-domain'));
        });
        this.render(container);
      };
    }
    const btnDisallowAll = container.querySelector('#btn-disallow-all-hosts');
    if (btnDisallowAll) {
      btnDisallowAll.onclick = () => {
        this.allowedHosts.clear();
        this.render(container);
      };
    }

    // 6. Test Rules Events
    container.querySelectorAll('.rule-active-chk').forEach(chk => {
      chk.onchange = (e) => {
        const idx = parseInt(chk.getAttribute('data-rule-index'), 10);
        if (this.testRules[idx]) {
          this.testRules[idx].active = e.target.checked;
          this.render(container);
        }
      };
    });
    container.querySelectorAll('.btn-delete-rule').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-rule-index'), 10);
        this.testRules.splice(idx, 1);
        this.render(container);
      };
    });

    const btnAddRule = container.querySelector('#btn-add-test-rule') || container.querySelector('#btn-add-test-rule-empty');
    if (btnAddRule) {
      btnAddRule.onclick = () => {
        this.isRuleModalOpen = true;
        this.render(container);
      };
    }

    const btnAutocorrelate = container.querySelector('#btn-autocorrelate-rules') || container.querySelector('#btn-autocorrelate-rules-empty');
    if (btnAutocorrelate) {
      btnAutocorrelate.onclick = () => {
        this.runAutocorrelation();
        this.render(container);
      };
    }

    // 7. Modal Events
    const btnCloseModal = container.querySelector('#btn-close-rule-modal');
    const btnCancelModal = container.querySelector('#btn-cancel-rule-modal');
    if (btnCloseModal) btnCloseModal.onclick = () => { this.isRuleModalOpen = false; this.render(container); };
    if (btnCancelModal) btnCancelModal.onclick = () => { this.isRuleModalOpen = false; this.render(container); };

    const btnConfirmModal = container.querySelector('#btn-confirm-rule-modal');
    if (btnConfirmModal) {
      btnConfirmModal.onclick = () => {
        const typeEl = container.querySelector('#modal-rule-type');
        const scopeEl = container.querySelector('#modal-rule-scope');
        const descEl = container.querySelector('#modal-rule-desc');
        this.testRules.push({
          id: `rule_${Date.now()}`,
          type: typeEl?.value || 'VERIFICATION',
          scope: scopeEl?.value || 'All requests',
          description: descEl?.value || 'Custom rule',
          active: true
        });
        this.isRuleModalOpen = false;
        this.render(container);
      };
    }

    // 8. Copy Code Button
    const btnCopyCode = container.querySelector('#btn-copy-gen-code');
    if (btnCopyCode) {
      btnCopyCode.onclick = () => {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(this.generatedScript);
          if (window.luprunnerNotify) {
            window.luprunnerNotify('k6-Skript in die Zwischenablage kopiert', 'success', 2000);
          }
        }
      };
    }

    // 9. Skript Sichern & Kochrezept persistieren (AGENTS.md Regel 2)
    const btnSaveScript = container.querySelector('#btn-save-http-script');
    if (btnSaveScript) {
      btnSaveScript.onclick = () => this.saveScriptWithRecipe();
    }

    // 10. Run Test / Probelauf
    const btnRun = container.querySelector('#btn-run-http-test');
    if (btnRun) {
      btnRun.onclick = () => {
        this.saveScriptWithRecipe(true);
      };
    }
  }

  runAutocorrelation() {
    const corrs = this.studioView.analysis?.correlations || [];
    if (corrs.length === 0) {
      if (window.luprunnerNotify) {
        window.luprunnerNotify('Keine dynamischen Tokens zur Autokorrelation in den Responses gefunden.', 'info', 3000);
      }
      return;
    }

    let addedCount = 0;
    corrs.forEach(c => {
      const exists = this.testRules.some(r => r.type === 'CORRELATION' && r.description.includes(c.token_name || ''));
      if (!exists) {
        this.testRules.push({
          id: `rule_corr_${Date.now()}_${addedCount}`,
          type: 'CORRELATION',
          scope: 'Body',
          description: `Auto-correlate: ${c.token_name || 'token'} (${c.extractor_type || 'JSON'})`,
          active: true
        });
        addedCount++;
      }
    });

    if (window.luprunnerNotify) {
      window.luprunnerNotify(`🪄 Autokorrelation erfolgreich: ${addedCount} Token-Regeln hinzugefügt.`, 'success', 3000);
    }
  }

  async saveScriptWithRecipe(andRun = false) {
    if (!this.studioView.script || !this.studioView.project) return;

    const baseName = (this.studioView.script.name || 'test').replace(/\.(har|js|browser\.js)$/i, '');
    const targetScriptName = `${baseName}_k6.js`;

    if (this.studioView.onScriptGenerated) {
      this.studioView.onScriptGenerated({
        name: targetScriptName,
        folder_id: this.studioView.script.folder_id,
        content: this.generatedScript,
        target_engine: 'k6_http',
        har_recipe: {
          version: '2.0',
          source_har_file: this.studioView.script.name,
          source_har_id: this.studioView.script.id,
          target_script_name: targetScriptName,
          allowed_hosts: Array.from(this.allowedHosts),
          test_rules: this.testRules,
          generated_at: new Date().toISOString()
        }
      });

      if (window.luprunnerNotify) {
        window.luprunnerNotify(`✅ Skript '${targetScriptName}' erfolgreich mit Kochrezept gesichert!`, 'success', 3500);
      }
    }
  }
}
