/**
 * har_browser_studio.js
 * Controller für das Browser Test Studio (Event-Driven / k6-browser).
 * Strikte Clean-Code-Trennung: Reiner Controller ohne Inline-HTML.
 */

import { renderBrowserStudioTemplate } from './har_browser_studio.template.js';

export class HarBrowserStudio {
  constructor(studioView) {
    this.studioView = studioView;
    this.activeTab = 'preview'; // 'preview' | 'script'
    this.actions = [];
    this.generatedScript = '';
    this.isAddActionOpen = false;
    this.activeDevToolsTab = 'console';
    this.isInitialized = false;
  }

  initFromEvents() {
    const rawEvents = this.studioView.analysis?.browser_events || this.studioView.events || [];
    this.actions = [];

    rawEvents.forEach(ev => {
      const p = ev.payload || {};
      if (ev.type === 'navigation' && p.url) {
        this.actions.push({
          type: 'navigate',
          url: p.url
        });
      } else if (ev.type === 'dom_click') {
        this.actions.push({
          type: 'click',
          tag: p.tag || 'button',
          text: p.text || '',
          selector: p.selector || 'button',
          waitForNav: false
        });
      } else if (ev.type === 'dom_input') {
        this.actions.push({
          type: 'fill',
          selector: p.selector || 'input',
          value: p.value || '',
          isPassword: !!p.isPassword
        });
      } else if (ev.type === 'assertion_add') {
        this.actions.push({
          type: 'expect_text',
          selector: p.selector || 'body',
          text: p.text || ''
        });
      } else if (ev.type === 'note_add' && p.note) {
        this.actions.push({
          type: 'comment',
          text: p.note,
          transaction: p.transaction || ''
        });
      }
    });

    if (this.actions.length === 0) {
      // Standard Initial-Schritt
      const defaultUrl = this.studioView.script?.script_options_json?.target_url || 'https://test.k6.io';
      this.actions = [
        { type: 'navigate', url: defaultUrl },
        { type: 'wait_timeout', duration_ms: 2000 }
      ];
    }

    this.isInitialized = true;
  }

  generateK6BrowserScript() {
    const scriptName = this.studioView.script?.name || 'browser_test.js';

    let code = `// =====================================================================
// luprunner – k6 Browser Test (Event-Driven / Playwright API)
// Test-Name: ${scriptName}
// Generiert: ${new Date().toISOString()}
// =====================================================================
import { browser } from 'k6/browser';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    browser_scenario: {
      executor: 'constant-vus',
      vus: 1,
      duration: '30s',
      options: {
        browser: {
          type: 'chromium',
          headless: false,
        },
      },
    },
  },
  thresholds: {
    checks: ['rate==1.0'],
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

export default async function () {
  const page = await browser.newPage();

  try {
`;

    this.actions.forEach((act, idx) => {
      code += `    // Schritt ${idx + 1}: ${act.type}\n`;
      switch (act.type) {
        case 'navigate':
          code += `    await page.goto('${act.url || 'https://...'}');\n`;
          break;
        case 'wait_timeout':
          const waitSec = Number(((act.duration_ms || 2000) / 1000).toFixed(2));
          code += `    // Denkzeit des Nutzers (Modus konfigurierbar in SLEEP_CONFIG)\n`;
          code += `    sleep(getSleepTime(${waitSec}));\n`;
          break;
        case 'click':
          const selectorClick = act.selector ? `'${act.selector}'` : `'${act.tag || 'button'}'`;
          code += `    await page.locator(${selectorClick}).click();\n`;
          if (act.waitForNav) {
            code += `    await page.waitForNavigation();\n`;
          }
          break;
        case 'fill':
          const selectorFill = act.selector ? `'${act.selector}'` : `'input'`;
          code += `    await page.locator(${selectorFill}).fill('${act.value || ''}');\n`;
          break;
        case 'clear':
          const selectorClear = act.selector ? `'${act.selector}'` : `'input'`;
          code += `    await page.locator(${selectorClear}).clear();\n`;
          break;
        case 'select':
          const selectorSelect = act.selector ? `'${act.selector}'` : `'select'`;
          code += `    await page.locator(${selectorSelect}).selectOption('${act.value || ''}');\n`;
          break;
        case 'check':
          const selectorCheck = act.selector ? `'${act.selector}'` : `'input[type="checkbox"]'`;
          code += `    await page.locator(${selectorCheck}).check();\n`;
          break;
        case 'uncheck':
          const selectorUncheck = act.selector ? `'${act.selector}'` : `'input[type="checkbox"]'`;
          code += `    await page.locator(${selectorUncheck}).uncheck();\n`;
          break;
        case 'expect_text':
          const selectorExpect = act.selector ? `'${act.selector}'` : `'body'`;
          code += `    const text_${idx} = await page.locator(${selectorExpect}).textContent();\n`;
          code += `    check(text_${idx}, { 'contains "${act.text || ''}"': (t) => t && t.includes('${act.text || ''}') });\n`;
          break;
        case 'reload':
          code += `    await page.reload();\n`;
          break;
        case 'comment':
          code += `    // 💬 Notiz: ${act.text || ''}\n`;
          break;
        default:
          code += `    // Unbekannte Aktion: ${act.type}\n`;
      }
      code += `\n`;
    });

    code += `  } finally {
    await page.close();
  }
}
`;
    this.generatedScript = code;
  }

  render(container) {
    if (!container) return;

    if (!this.isInitialized) {
      this.initFromEvents();
    }

    this.generateK6BrowserScript();

    const testName = `Browser - ${(this.studioView.script?.name || 'test.har').replace(/\.har$/i, '')}`;

    container.innerHTML = renderBrowserStudioTemplate({
      testName,
      activeTab: this.activeTab,
      actions: this.actions,
      generatedScript: this.generatedScript,
      isAddActionOpen: this.isAddActionOpen,
      activeDevToolsTab: this.activeDevToolsTab
    });

    if (window.lucide) window.lucide.createIcons();
    this.bindEvents(container);
  }

  bindEvents(container) {
    if (!container) return;

    // 1. Zurück zum Inspector
    const btnBack = container.querySelector('#btn-browser-back-to-inspector');
    if (btnBack) {
      btnBack.onclick = () => {
        if (this.studioView.setStudioMode) {
          this.studioView.setStudioMode('inspector');
        }
      };
    }

    // 2. Sub-Tabs Preview vs. Script
    container.querySelectorAll('[data-browser-tab]').forEach(btn => {
      btn.onclick = () => {
        this.activeTab = btn.getAttribute('data-browser-tab');
        this.render(container);
      };
    });

    // 3. DevTools Tabs
    container.querySelectorAll('[data-devtools-tab]').forEach(btn => {
      btn.onclick = () => {
        this.activeDevToolsTab = btn.getAttribute('data-devtools-tab');
        this.render(container);
      };
    });

    // 4. Add Action Dropdown Toggle
    const btnToggleAdd = container.querySelector('#btn-toggle-add-action');
    if (btnToggleAdd) {
      btnToggleAdd.onclick = (e) => {
        e.stopPropagation();
        this.isAddActionOpen = !this.isAddActionOpen;
        this.render(container);
      };
    }

    // Klick außerhalb schließt Dropdown
    const closeDropdown = (e) => {
      if (this.isAddActionOpen && !e.target.closest('#add-action-dropdown-wrap')) {
        this.isAddActionOpen = false;
        this.render(container);
      }
    };
    document.removeEventListener('click', this._closeAddDropdownHandler);
    this._closeAddDropdownHandler = closeDropdown;
    document.addEventListener('click', closeDropdown);

    // Menü-Items für Add Action (Bild 8)
    container.querySelectorAll('.menu-action-item').forEach(btn => {
      btn.onclick = () => {
        const type = btn.getAttribute('data-action-type');
        this.addAction(type);
        this.isAddActionOpen = false;
        this.render(container);
      };
    });

    // 5. Löschen von Aktionskarten
    container.querySelectorAll('.btn-delete-action').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-action-index'), 10);
        this.actions.splice(idx, 1);
        this.render(container);
      };
    });

    // 6. Copy Code Button
    const btnCopy = container.querySelector('#btn-copy-browser-code');
    if (btnCopy) {
      btnCopy.onclick = () => {
        if (navigator.clipboard) {
          navigator.clipboard.writeText(this.generatedScript);
          if (window.luprunnerNotify) {
            window.luprunnerNotify('Browser-Skript in die Zwischenablage kopiert', 'success', 2000);
          }
        }
      };
    }

    // 7. Speichern mit Kochrezept (AGENTS.md Regel 2)
    const btnSave = container.querySelector('#btn-save-browser-script');
    if (btnSave) {
      btnSave.onclick = () => this.saveScriptWithRecipe();
    }

    // 8. Run in Browser
    const btnRun = container.querySelector('#btn-run-browser-test');
    if (btnRun) {
      btnRun.onclick = () => this.saveScriptWithRecipe(true);
    }
  }

  addAction(type) {
    switch (type) {
      case 'click':
        this.actions.push({ type: 'click', tag: 'button', text: 'Button', selector: 'button', waitForNav: false });
        break;
      case 'fill':
        this.actions.push({ type: 'fill', selector: 'input[name="username"]', value: 'testuser', isPassword: false });
        break;
      case 'clear':
        this.actions.push({ type: 'clear', selector: 'input[name="username"]' });
        break;
      case 'select':
        this.actions.push({ type: 'select', selector: 'select', value: 'option1' });
        break;
      case 'check':
        this.actions.push({ type: 'check', selector: 'input[type="checkbox"]' });
        break;
      case 'uncheck':
        this.actions.push({ type: 'uncheck', selector: 'input[type="checkbox"]' });
        break;
      case 'expect_text':
      case 'expect_visible':
      case 'expect_value':
      case 'expect_checked':
        this.actions.push({ type: 'expect_text', selector: 'h1', text: 'Willkommen' });
        break;
      case 'wait_timeout':
        this.actions.push({ type: 'wait_timeout', duration_ms: 3000 });
        break;
      case 'wait_element':
        this.actions.push({ type: 'wait_timeout', duration_ms: 1000 });
        break;
      case 'navigate':
        this.actions.push({ type: 'navigate', url: 'https://test.k6.io' });
        break;
      case 'reload':
        this.actions.push({ type: 'reload' });
        break;
      case 'comment':
        this.actions.push({ type: 'comment', text: 'Benutzeraktion ausführen' });
        break;
      default:
        this.actions.push({ type: 'wait_timeout', duration_ms: 1000 });
    }
  }

  async saveScriptWithRecipe(andRun = false) {
    if (!this.studioView.script || !this.studioView.project) return;

    let targetScriptName = this.studioView.activeEditingTargetScript?.name || this.studioView.targetScriptName;
    if (!targetScriptName || (!this.studioView.activeEditingTargetScript && (targetScriptName.includes('-4') || targetScriptName.length > 30 || targetScriptName.endsWith('browser.js') && targetScriptName.startsWith('78ed')))) {
      targetScriptName = this.studioView.promptForScriptName ? this.studioView.promptForScriptName('k6_browser') : null;
      if (!targetScriptName) return;
    }

    const targetFolderId = this.studioView.activeEditingTargetScript ? this.studioView.activeEditingTargetScript.folder_id : null;

    if (this.studioView.onScriptGenerated) {
      this.studioView.onScriptGenerated({
        id: this.studioView.activeEditingTargetScript?.id,
        name: targetScriptName,
        folder_id: targetFolderId,
        content: this.generatedScript,
        target_engine: 'k6_browser',
        har_recipe: {
          version: '2.0',
          source_har_file: this.studioView.script.name,
          source_har_id: this.studioView.script.id,
          target_script_name: targetScriptName,
          browser_actions: this.actions,
          generated_at: new Date().toISOString()
        }
      });

      if (window.luprunnerNotify) {
        window.luprunnerNotify(`✅ Browser-Skript '${targetScriptName}' erfolgreich im Ordner Skripte gesichert!`, 'success', 3500);
      }
    }
  }
}
