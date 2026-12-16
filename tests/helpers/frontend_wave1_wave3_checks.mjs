/**
 * Node ESM verification helper for Frontend Wave 1, Security Quick-Fixes, and Wave 3 Mixins.
 * Resolves the `@shared/` browser import alias via Node's `registerHooks` and outputs a JSON
 * report consumed by `tests/test_frontend_security_and_mixins.py`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const FRONTEND_ROOT = path.join(REPO_ROOT, 'src', 'frontend');
const SHARED_ROOT = path.join(REPO_ROOT, 'src', 'shared');

// Register `@shared/` alias hook so browser ES modules load natively in Node.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@shared/')) {
      const targetPath = path.join(SHARED_ROOT, specifier.slice('@shared/'.length));
      return nextResolve(pathToFileURL(targetPath).href, context);
    }
    return nextResolve(specifier, context);
  }
});

// Minimal browser globals required for importing view controllers in Node.
const memoryStorage = new Map();
globalThis.localStorage = {
  getItem: (key) => (memoryStorage.has(key) ? memoryStorage.get(key) : null),
  setItem: (key, value) => memoryStorage.set(key, String(value)),
  removeItem: (key) => memoryStorage.delete(key),
  clear: () => memoryStorage.clear()
};
globalThis.window = {
  localStorage: globalThis.localStorage,
  location: { origin: 'http://localhost:8000' }
};
globalThis.document = {
  documentElement: {
    classList: { contains: () => false }
  }
};

function frontendUrl(relPath) {
  return pathToFileURL(path.join(FRONTEND_ROOT, relPath)).href;
}

const XSS_PAYLOAD = '"><img src=x onerror=alert(1)>';
const XSS_ATTR_PAYLOAD = '" onmouseover="alert(1)" x="';

async function checkHarInspector() {
  const tpl = await import(frontendUrl('components/har_studio/har_inspector.template.js'));
  const ctrl = await import(frontendUrl('components/har_studio/har_inspector.js'));

  const expectedExports = [
    'renderRequestInspector',
    'renderInspectorTabContent',
    'renderInspectorHeaders',
    'renderInspectorPayload',
    'renderInspectorResponse',
    'renderInspectorCookies',
    'renderInspectorParams',
    'renderInspectorTimings'
  ];
  const reexportsMatch = expectedExports.every(
    (name) => typeof tpl[name] === 'function' && ctrl[name] === tpl[name]
  );

  const entry = {
    method: `POST${XSS_PAYLOAD}`,
    url: `https://example.test/api?q=${XSS_PAYLOAD}`,
    status: 200,
    status_text: `OK ${XSS_PAYLOAD}`,
    time_ms: 145,
    size_bytes: 2048,
    http_version: `HTTP/2 ${XSS_PAYLOAD}`,
    mime_type: `application/json ${XSS_PAYLOAD}`,
    request_headers: [{ name: `X-Req-${XSS_PAYLOAD}`, value: `val-${XSS_PAYLOAD}` }],
    response_headers: [{ name: `X-Res-${XSS_PAYLOAD}`, value: `val-${XSS_PAYLOAD}` }],
    post_data: JSON.stringify({ payload: XSS_PAYLOAD }),
    post_mime: `application/json ${XSS_PAYLOAD}`,
    response_body_preview: JSON.stringify({ response: XSS_PAYLOAD }),
    request_cookies: [{ name: `req_c_${XSS_PAYLOAD}`, value: XSS_PAYLOAD }],
    response_cookies: [
      {
        name: `res_c_${XSS_PAYLOAD}`,
        value: XSS_PAYLOAD,
        domain: `example.test${XSS_PAYLOAD}`,
        path: `/${XSS_PAYLOAD}`,
        httpOnly: true,
        secure: true
      }
    ],
    query_params: [{ name: `param_${XSS_PAYLOAD}`, value: XSS_PAYLOAD }],
    timings: { wait: 60, send: 15, receive: 40, dns: 10, connect: 12, ssl: 8 }
  };

  const tabs = ['headers', 'payload', 'response', 'cookies', 'params', 'timings'];
  const tabHtml = {};
  for (const tab of tabs) {
    tabHtml[tab] = tpl.renderRequestInspector({ inspectorTab: tab }, entry);
  }

  const allTabsEscapeXss = tabs.every(
    (tab) => !tabHtml[tab].includes('<img src=x onerror=alert(1)>') && tabHtml[tab].includes('&lt;img src=x onerror=alert(1)&gt;')
  );

  return {
    reexportsMatch,
    renderedTabs: tabs,
    allTabsEscapeXss,
    timingsHasAllPhases:
      tabHtml.timings.includes('DNS Lookup:') &&
      tabHtml.timings.includes('TCP Connect / Handshake:') &&
      tabHtml.timings.includes('SSL / TLS Verhandlung:')
  };
}

async function checkSettingsTemplates() {
  const tpl = await import(frontendUrl('components/settings/settings_view.template.js'));

  const datalistHtml = tpl.renderModelDatalistOptionsTemplate([
    'gpt-4o',
    'evil"><script>&x'
  ]);
  const loadingHtml = tpl.renderConnectionTestLoadingTemplate({
    icon: `loader${XSS_ATTR_PAYLOAD}`,
    label: `Testing ${XSS_PAYLOAD}`
  });
  const sidebarHtml = tpl.renderSettingsSidebarTemplate({
    activeCategory: 'llm',
    userCount: 3,
    sessionCount: 1,
    correlationRuleCount: 12
  });

  const categories = [
    'users', 'profile', 'sessions', 'appearance', 'engines',
    'recording', 'infrastructure', 'llm', 'har_filters', 'correlation_rules'
  ];

  return {
    datalistHtml,
    datalistEscapesSpecialChars:
      !datalistHtml.includes('<script>') &&
      datalistHtml.includes('&lt;script&gt;') &&
      datalistHtml.includes('&quot;') &&
      datalistHtml.includes('&amp;x'),
    loadingEscapesPayload:
      !loadingHtml.includes('<img src=x') &&
      !loadingHtml.includes('onmouseover="alert(1)"') &&
      loadingHtml.includes('&lt;img src=x onerror=alert(1)&gt;'),
    sidebarHasAll10Categories: categories.every((cat) => sidebarHtml.includes(`data-category="${cat}"`))
  };
}

async function checkDatapoolsTemplates() {
  const tpl = await import(frontendUrl('components/datapools/templates/datapools_conn_modals.template.js'));

  const iconBtnHtml = tpl.renderIconLabelButtonTemplate({
    icon: `zap${XSS_ATTR_PAYLOAD}`,
    label: `Run ${XSS_PAYLOAD}`,
    iconClass: 'w-3 h-3',
    labelClass: `cls${XSS_ATTR_PAYLOAD}`
  });

  const maskCases = {
    hashSecret: tpl.maskConnectionUrl('postgresql://admin:MyP#ss@db.local:5432/shop'),
    atSecret: tpl.maskConnectionUrl('postgresql://admin:p@ssword@db.local:5432/shop'),
    questionSecret: tpl.maskConnectionUrl('postgresql://admin:p?ss@db.local:5432/shop'),
    usernamelessRedis: tpl.maskConnectionUrl('redis://:secret@cache.local:6379/0'),
    queryPassword: tpl.maskConnectionUrl('postgresql://db.local/shop?password=topsecret&ssl=1'),
    dsnPwd: tpl.maskConnectionUrl('Server=db.local;Database=shop;Pwd=Secret!;'),
    sqliteMemory: tpl.maskConnectionUrl('sqlite:///:memory:')
  };

  const secret = 'TopSecret#Pass@99!';
  const connections = [
    {
      id: 'conn-1',
      name: `Prod DB ${XSS_PAYLOAD}`,
      db_type: 'postgres',
      connection_url: `postgresql://admin:${secret}@db.internal:5432/orders`
    }
  ];

  const dbModalHtml = tpl.renderDbConnectionsModalTemplate({ connections });
  const sqlModalHtml = tpl.renderSqlQueryModalTemplate({
    connections,
    selectedConnectionId: 'conn-1',
    connectionUrl: `postgresql://admin:${secret}@db.internal:5432/orders`
  });

  return {
    iconBtnEscapesXss:
      !iconBtnHtml.includes('<img src=x') &&
      !iconBtnHtml.includes('onmouseover="alert(1)"') &&
      iconBtnHtml.includes('&lt;img src=x onerror=alert(1)&gt;'),
    maskCases,
    dbModalNoDataUrl: !dbModalHtml.includes('data-url'),
    dbModalNoPlaintextSecret: !dbModalHtml.includes(secret) && dbModalHtml.includes('****'),
    dbModalEscapesName: !dbModalHtml.includes('<img src=x'),
    sqlModalNoDataUrl: !sqlModalHtml.includes('data-url'),
    sqlModalNoPlaintextSecret: !sqlModalHtml.includes(secret) && sqlModalHtml.includes('****')
  };
}

async function checkOutputAndTrafficTemplates() {
  const outTpl = await import(frontendUrl('components/output_panel/output_panel.template.js'));
  const trafficTpl = await import(frontendUrl('components/output_panel/traffic_tab.template.js'));

  const copyHtml = outTpl.renderCopyFeedbackTemplate({
    icon: `check${XSS_ATTR_PAYLOAD}`,
    label: `Copied ${XSS_PAYLOAD}`,
    iconClass: 'w-3 h-3',
    labelClass: 'tone-success-fg'
  });

  const vuTabHtml = trafficTpl.render1VuTabTemplate({
    engineName: `k6${XSS_PAYLOAD}`,
    is1VuRunning: true,
    vuCalls: [],
    vuLogs: []
  });

  const maliciousCall = {
    call_index: 1,
    duration_ms: 42,
    request: {
      method: `GET${XSS_PAYLOAD}`,
      url: 'https://example.test/items',
      proto: `HTTP/2${XSS_PAYLOAD}`,
      headers: {}
    },
    response: {
      status: 200,
      proto: `HTTP/2${XSS_PAYLOAD}`
    }
  };

  const protoHtml = trafficTpl.renderProtocolViewTemplate({
    vuCalls: [maliciousCall],
    currentCall: maliciousCall,
    protoListWidth: '260px;background:url(javascript:alert(1))',
    engineName: `JMeter${XSS_PAYLOAD}`
  });

  return {
    copyEscapesXss:
      !copyHtml.includes('<img src=x') &&
      !copyHtml.includes('onmouseover="alert(1)"') &&
      copyHtml.includes('&lt;img src=x onerror=alert(1)&gt;'),
    vuTabEscapesEngine:
      !vuTabHtml.includes('<img src=x') &&
      vuTabHtml.includes('&lt;img src=x onerror=alert(1)&gt;'),
    protoEscapesFields:
      !protoHtml.includes('<img src=x') &&
      protoHtml.includes('GET&quot;&gt;&lt;img src=x onerror=alert(1)&gt;') &&
      protoHtml.includes('HTTP/2&quot;&gt;&lt;img src=x onerror=alert(1)&gt;'),
    protoWidthFallbackSafe:
      protoHtml.includes('style="width: 260px;"') &&
      !protoHtml.includes('background:url(')
  };
}

async function checkFlowCanvasTemplate() {
  const tpl = await import(frontendUrl('components/flow_studio/flow_canvas.template.js'));

  const ghostHtml = tpl.renderSquircleDragGhostTemplate({
    icon: `globe${XSS_ATTR_PAYLOAD}`,
    roleClass: `flow-node--http${XSS_ATTR_PAYLOAD}`,
    showInPort: true,
    showOutPort: true,
    showBottomDiamond: true,
    showTopDiamond: true
  });

  const noteMarkdown = [
    '[Safe HTTPS](https://example.com/path?a=1&b=2)',
    '[Safe Mail](mailto:qa@example.com)',
    '[Bad JS](javascript:alert(1))',
    '[Bad Data](data:text/html,<script>alert(1)</script>)',
    '[Bad Entity](&#106;avascript:alert(1))'
  ].join('\n');

  const noteCardHtml = tpl.renderNoteCardTemplate({
    node: {
      id: 'note-1',
      type: 'flow.note',
      name: 'Security Note',
      position: { x: '10;background:red', y: 'NaN' },
      config: { text: noteMarkdown }
    },
    index: 0
  });

  const cardHtml = tpl.renderPostmanFlowCardTemplate({
    node: {
      id: 'http-1',
      type: 'http.request',
      name: 'Login',
      position: { x: '10;color:red', y: 'Infinity' },
      config: {
        method: 'POST',
        url: 'https://example.test/login',
        extract: [{ var: `token${XSS_ATTR_PAYLOAD}` }],
        sla_class: `Gold${XSS_ATTR_PAYLOAD}`,
        sla_ms: `250${XSS_ATTR_PAYLOAD}`
      }
    },
    index: 1
  });

  return {
    ghostHasPortsAndEscapes:
      ghostHtml.includes('flow-drag-ghost-squircle') &&
      ghostHtml.includes('flow-drag-ghost-port--in') &&
      ghostHtml.includes('flow-drag-ghost-port--out') &&
      ghostHtml.includes('flow-drag-ghost-port--bottom-diamond') &&
      ghostHtml.includes('flow-drag-ghost-port--top-diamond') &&
      !ghostHtml.includes('onmouseover="alert(1)"'),
    noteAllowsSafeLinks:
      noteCardHtml.includes('href="https://example.com/path?a=1&amp;b=2"') &&
      noteCardHtml.includes('href="mailto:qa@example.com"'),
    noteRejectsDangerousLinks:
      !noteCardHtml.includes('href="javascript:') &&
      !noteCardHtml.includes('href="data:') &&
      !noteCardHtml.includes('href="&#106;') &&
      noteCardHtml.includes('Bad JS') &&
      noteCardHtml.includes('Bad Data') &&
      noteCardHtml.includes('Bad Entity'),
    noteFallbackCoordinatesFinite:
      noteCardHtml.includes('left: 80px; top: 100px;') &&
      !noteCardHtml.includes('background:red'),
    cardEscapesExtractorAndSlaTitle:
      !cardHtml.includes('onmouseover="alert(1)"') &&
      cardHtml.includes('token&quot; onmouseover=&quot;alert(1)&quot;') &&
      cardHtml.includes('Gold&quot; onmouseover=&quot;alert(1)&quot;'),
    cardFallbackCoordinatesFinite:
      cardHtml.includes('left: 220px; top: 80px;') &&
      !cardHtml.includes('color:red')
  };
}

async function checkSvgCurveAndHarGenerator() {
  const curveTpl = await import(
    frontendUrl('components/controller/templates/loadtest_curve_multi.template.js')
  );
  const harGenTpl = await import(
    frontendUrl('components/har_studio/har_http_generator.template.js')
  );

  const svgPayload = '"><svg onload=alert(1)>';
  const curveHtml = curveTpl.renderSvgMultiScriptLoadCurve({
    scenario: {
      load_profile_mode: 'scripts',
      target_vus: 20,
      duration_minutes: 5,
      stages: [{ duration_str: `2m${svgPayload}`, duration_seconds: 120, target_vus: 20 }]
    },
    scriptsDist: [
      {
        script_id: `scr_${svgPayload}`,
        script_name: `Checkout ${svgPayload}`,
        allocation_mode: 'absolute',
        target_vus: 20,
        stages: [{ duration_str: `1m${svgPayload}`, duration_seconds: 60, target_vus: 20 }]
      }
    ],
    selectedScriptId: `scr_${svgPayload}`,
    curveScope: `scr_${svgPayload}`,
    activeStages: [{ duration_str: `1m${svgPayload}`, duration_seconds: 60, target_vus: 20 }]
  });

  const harHtml = harGenTpl.renderHttpGeneratorTemplate({
    generatorName: `Gen ${XSS_PAYLOAD}`,
    activeTab: 'requests',
    entries: [
      {
        id: `e1${XSS_ATTR_PAYLOAD}`,
        method: `POST${XSS_PAYLOAD}`,
        status: `200${XSS_PAYLOAD}`,
        category: `xhr${XSS_PAYLOAD}`,
        domain: 'shop.example.test',
        path: '/checkout'
      }
    ],
    transactions: [{ id: `tx_${XSS_ATTR_PAYLOAD}`, name: `Checkout ${XSS_PAYLOAD}` }],
    entryTransactionMap: { [`e1${XSS_ATTR_PAYLOAD}`]: `tx_${XSS_ATTR_PAYLOAD}` }
  });

  return {
    curveEscapesSvgPayload:
      !curveHtml.includes('<svg onload=alert(1)>') &&
      curveHtml.includes('&lt;svg onload=alert(1)&gt;'),
    harEscapesFields:
      !harHtml.includes('<img src=x onerror=alert(1)>') &&
      !harHtml.includes('onmouseover="alert(1)"') &&
      harHtml.includes('POST&quot;&gt;&lt;img src=x onerror=alert(1)&gt;') &&
      harHtml.includes('200&quot;&gt;&lt;img src=x onerror=alert(1)&gt;') &&
      harHtml.includes('xhr&quot;&gt;&lt;img src=x onerror=alert(1)&gt;')
  };
}

async function checkPlanningMarkdown() {
  const { renderMarkdown } = await import(frontendUrl('components/planning/markdown_renderer.js'));

  const input = [
    '[HTTPS Underscore](https://example.com/foo_bar_baz?x=1&y=2)',
    '[Mail](mailto:team@example.com)',
    '[Anchor](#section_1)',
    '[Relative](/docs/guide_v1)',
    '[JS](javascript:alert(1))',
    '[Data](data:text/html,<svg/onload=alert(1)>)',
    '[VBS](vbscript:msgbox(1))',
    '[Entity](&#106;avascript:alert(1))',
    '[ProtoRel](//evil.example/steal)'
  ].join('\n\n');

  const html = renderMarkdown(input);
  return {
    allowsSafeAndPreservesUnderscores:
      html.includes('href="https://example.com/foo_bar_baz?x=1&amp;y=2"') &&
      !html.includes('href="https://example.com/foo<em>bar</em>baz') &&
      html.includes('href="mailto:team@example.com"') &&
      html.includes('href="#section_1"') &&
      html.includes('href="/docs/guide_v1"'),
    blocksUnsafeSchemes:
      !html.includes('href="javascript:') &&
      !html.includes('href="data:') &&
      !html.includes('href="vbscript:') &&
      !html.includes('href="&#106;') &&
      !html.includes('href="//evil.example') &&
      html.includes('JS') &&
      html.includes('ProtoRel')
  };
}

function checkMainCssAndPartials() {
  const stylesDir = path.join(FRONTEND_ROOT, 'styles');
  const mainCss = fs.readFileSync(path.join(stylesDir, 'main.css'), 'utf8');
  const imports = [...mainCss.matchAll(/@import\s+url\("([^"]+)"\)/g)].map((m) => m[1]);

  const missingPartials = [];
  const unbalancedPartials = [];
  let combinedCss = '';

  for (const relImport of imports) {
    const fullPath = path.join(stylesDir, relImport);
    if (!fs.existsSync(fullPath)) {
      missingPartials.push(relImport);
      continue;
    }
    const text = fs.readFileSync(fullPath, 'utf8');
    const opens = (text.match(/\{/g) || []).length;
    const closes = (text.match(/\}/g) || []).length;
    if (opens !== closes) {
      unbalancedPartials.push({ file: relImport, opens, closes });
    }
    combinedCss += `\n${text}`;
  }

  const requiredSelectors = [
    '.auth-splash-bg',
    '.editor-vertical-label',
    '.traffic-html-preview-frame',
    '.flow-draft-wire',
    '.flow-drag-ghost-squircle'
  ];
  const missingSelectors = requiredSelectors.filter((sel) => !combinedCss.includes(sel));

  return {
    importCount: imports.length,
    missingPartials,
    unbalancedPartials,
    missingSelectors
  };
}

async function checkWave3MixinsAndCleanCode() {
  const { FlowStudioView } = await import(frontendUrl('components/flow_studio/flow_studio_view.js'));
  const { RecordingFlowWizard } = await import(frontendUrl('components/wizard/recording_flow_wizard.js'));
  const { SettingsView } = await import(frontendUrl('components/settings/settings_view.js'));
  const { PlanningView } = await import(frontendUrl('components/planning/planning_view.js'));

  const getMethodNames = (Cls) =>
    Object.getOwnPropertyNames(Cls.prototype).filter((k) => typeof Cls.prototype[k] === 'function');

  const flowMethods = getMethodNames(FlowStudioView);
  const wizardMethods = getMethodNames(RecordingFlowWizard);
  const settingsMethods = getMethodNames(SettingsView);
  const planningMethods = getMethodNames(PlanningView);

  // Behavioral smoke checks on pure controller/mixin logic (no DOM required).
  const flowView = new FlowStudioView();
  const emptyFlow = flowView._createEmptyFlow('checkout.flow.json');

  const wizard = new RecordingFlowWizard();
  const neutralWeight = wizard.correlationFeedbackWeight({ vendor: 'generic', extractor_type: 'regex' });
  wizard.goToStep(3); // Guarded because correlationSelectionApplied === false

  const settings = new SettingsView();
  const mergedLlm = settings.mergeLlmSettings({
    provider: 'openai',
    providers: { openai: { model: 'gpt-4o' } }
  });

  const planning = new PlanningView();
  let disposedCount = 0;
  planning.projectId = 'proj-a';
  planning.reviewScenarios = [{ title: 'Peak' }];
  planning._monacoInstances.set('tab-1', { dispose: () => { disposedCount += 1; } });
  planning.setProject({ id: 'proj-a' });
  const preservedOnSameProject = planning.reviewScenarios.length === 1 && disposedCount === 0;
  planning.setProject({ id: 'proj-b' });
  const resetOnSwitchProject =
    planning.projectId === 'proj-b' &&
    planning.reviewScenarios.length === 0 &&
    disposedCount === 1 &&
    planning._monacoInstances.size === 0;

  // Verify zero multi-line inline HTML markup in Wave 3 controllers and mixins.
  const wave3Dirs = [
    'components/flow_studio',
    'components/wizard',
    'components/settings',
    'components/planning'
  ];
  const inlineHtmlOffenders = [];
  const wave3ControllerFiles = [];
  for (const relDir of wave3Dirs) {
    const absDir = path.join(FRONTEND_ROOT, relDir);
    for (const fileName of fs.readdirSync(absDir)) {
      if (
        !fileName.endsWith('.js') ||
        fileName.endsWith('.template.js') ||
        fileName === 'markdown_renderer.js' ||
        fileName === 'user_settings_modal.js'
      ) {
        continue;
      }
      const absFile = path.join(absDir, fileName);
      wave3ControllerFiles.push(path.relative(REPO_ROOT, absFile));
      const src = fs.readFileSync(absFile, 'utf8');
      if (/\.innerHTML\s*=\s*`[^`]*<[a-zA-Z][^`]*`/s.test(src)) {
        inlineHtmlOffenders.push(path.relative(REPO_ROOT, absFile));
      }
    }
  }

  return {
    flowMethodCount: flowMethods.length,
    flowHasKeyMixinMethods: [
      '_renderCanvasLanes',
      '_attachWorkbenchEvents',
      '_openNodeContextMenu',
      '_attachEvents',
      '_initSplitters'
    ].every((m) => typeof FlowStudioView.prototype[m] === 'function'),
    flowSmokeOk: emptyFlow.meta.name === 'checkout' && Array.isArray(emptyFlow.sections.action),
    wizardMethodCount: wizardMethods.length,
    wizardHasKeyMixinMethods: [
      'loadHarScriptIntoWizard',
      'bindStep1Events',
      'bindCorrelationEvents',
      'bindStep3Events',
      'bindOutputEvents',
      'buildFlowAndCorrelations'
    ].every((m) => typeof RecordingFlowWizard.prototype[m] === 'function'),
    wizardSmokeOk: neutralWeight === 0.5 && wizard.currentStep === 1,
    settingsMethodCount: settingsMethods.length,
    settingsHasKeyMixinMethods: [
      'render',
      'renderMain',
      'mergeLlmSettings',
      'persistSettings'
    ].every((m) => typeof SettingsView.prototype[m] === 'function'),
    settingsSmokeOk: mergedLlm.provider === 'openai' && mergedLlm.providers.openai.model === 'gpt-4o',
    planningMethodCount: planningMethods.length,
    planningHasKeyMixinMethods: [
      'render',
      'loadDocuments',
      'loadAssessment',
      'loadApplied',
      'loadActivity',
      '_disposeMonaco'
    ].every((m) => typeof PlanningView.prototype[m] === 'function'),
    planningSmokeOk: preservedOnSameProject && resetOnSwitchProject,
    wave3ControllerFileCount: wave3ControllerFiles.length,
    wave3ControllerFiles,
    inlineHtmlOffenders
  };
}

async function main() {
  const report = {
    ok: true,
    harInspector: await checkHarInspector(),
    settingsTemplates: await checkSettingsTemplates(),
    datapoolsTemplates: await checkDatapoolsTemplates(),
    outputAndTraffic: await checkOutputAndTrafficTemplates(),
    flowCanvas: await checkFlowCanvasTemplate(),
    svgAndHarGen: await checkSvgCurveAndHarGenerator(),
    planningMarkdown: await checkPlanningMarkdown(),
    cssPartials: checkMainCssAndPartials(),
    wave3Mixins: await checkWave3MixinsAndCleanCode()
  };
  process.stdout.write(JSON.stringify(report));
}

main().catch((err) => {
  process.stdout.write(JSON.stringify({ ok: false, error: err?.stack || String(err) }));
  process.exit(1);
});
