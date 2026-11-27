/**
 * jmeter_compiler.js
 * Multi-Target Compiler: Transpiliert ein Luprunner Flow-IR Dokument in einen
 * standardkonformen Apache JMeter 5.6+ Testplan (.jmx XML-Format).
 */

import { validateFlow } from '../ir/ir_validate.js';

function escapeXml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Wandelt Mustache-Expressions ({{ vars.token }}, {{ base_url }}) in JMeter-Variablen (${token}, ${base_url}) um.
 */
function toJMeterExpr(template) {
  if (!template || typeof template !== 'string') return '';
  return template.replace(/\{\{\s*vars\.([a-zA-Z0-9_]+)\s*\}\}/g, '${$1}')
                 .replace(/\{\{\s*env\.([a-zA-Z0-9_]+)\s*\}\}/g, '${__P($1,$1)}')
                 .replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, '${$1}');
}

function parseUrlParts(rawUrl) {
  const urlStr = toJMeterExpr(rawUrl || '');
  let protocol = 'https';
  let domain = '';
  let port = '';
  let path = '/';

  try {
    if (urlStr.startsWith('${') || !urlStr.includes('://')) {
      return { protocol: 'https', domain: '${base_url}', port: '', path: urlStr };
    }
    const u = new URL(urlStr);
    protocol = u.protocol.replace(':', '');
    domain = u.hostname;
    port = u.port || '';
    path = u.pathname + (u.search ? u.search : '');
  } catch (_) {
    path = urlStr;
  }
  return { protocol, domain, port, path };
}

export function compileFlowToJMeter(flow) {
  const issues = validateFlow(flow);
  const errors = issues.filter(i => i.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`Kompilierung abgebrochen: ${errors.length} Fehler im Flow-Modell vorhanden.`);
  }

  const planName = flow.meta?.name || 'Luprunner_Flow';
  const baseUrl = flow.settings?.base_url || 'https://example.com';
  const actionNodes = flow.sections?.action || [];

  const lines = [];
  const push = (str = '') => lines.push(str);

  push('<?xml version="1.0" encoding="UTF-8"?>');
  push('<jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3">');
  push('  <hashTree>');

  // 1. TestPlan
  push('    <TestPlan guiclass="TestPlanGui" testclass="TestPlan" testname="' + escapeXml(planName) + '" enabled="true">');
  push('      <stringProp name="TestPlan.comments">Generiert durch Luprunner Flow Studio</stringProp>');
  push('      <boolProp name="TestPlan.functional_mode">false</boolProp>');
  push('      <boolProp name="TestPlan.tearDown_on_shutdown">true</boolProp>');
  push('      <boolProp name="TestPlan.serialize_threadgroups">false</boolProp>');
  push('      <elementProp name="TestPlan.user_defined_variables" elementType="Arguments" guiclass="ArgumentsPanel" testclass="Arguments" testname="User Defined Variables" enabled="true">');
  push('        <collectionProp name="Arguments.arguments">');

  // Variablen
  const vars = [{ name: 'base_url', value: baseUrl }];
  if (Array.isArray(flow.variables)) {
    for (const v of flow.variables) {
      vars.push({ name: v.name, value: v.value });
    }
  }

  for (const v of vars) {
    push('          <elementProp name="' + escapeXml(v.name) + '" elementType="Argument">');
    push('            <stringProp name="Argument.name">' + escapeXml(v.name) + '</stringProp>');
    push('            <stringProp name="Argument.value">' + escapeXml(v.value) + '</stringProp>');
    push('            <stringProp name="Argument.metadata">=</stringProp>');
    push('          </elementProp>');
  }

  push('        </collectionProp>');
  push('      </elementProp>');
  push('    </TestPlan>');
  push('    <hashTree>');

  // 2. Cookie & Cache Manager
  push('      <CookieManager guiclass="CookiePanel" testclass="CookieManager" testname="HTTP Cookie Manager" enabled="true">');
  push('        <collectionProp name="CookieManager.cookies"/>');
  push('        <boolProp name="CookieManager.clearEachIteration">true</boolProp>');
  push('      </CookieManager>');
  push('      <hashTree/>');

  push('      <CacheManager guiclass="CacheManagerGui" testclass="CacheManager" testname="HTTP Cache Manager" enabled="true">');
  push('        <boolProp name="clearEachIteration">true</boolProp>');
  push('        <boolProp name="useCacheControl">true</boolProp>');
  push('      </CacheManager>');
  push('      <hashTree/>');

  // 3. Thread Gruppe
  push('      <ThreadGroup guiclass="ThreadGroupGui" testclass="ThreadGroup" testname="Thread Gruppe (1 VU)" enabled="true">');
  push('        <stringProp name="ThreadGroup.num_threads">1</stringProp>');
  push('        <stringProp name="ThreadGroup.ramp_time">1</stringProp>');
  push('        <boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>');
  push('        <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>');
  push('        <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller" enabled="true">');
  push('          <stringProp name="LoopController.loops">1</stringProp>');
  push('          <boolProp name="LoopController.continue_forever">false</boolProp>');
  push('        </elementProp>');
  push('      </ThreadGroup>');
  push('      <hashTree>');

  // 4. Knoten-Kompilierung
  for (let i = 0; i < actionNodes.length; i++) {
    const node = actionNodes[i];
    renderJMeterNode(node, push);
  }

  push('      </hashTree>'); // Ende ThreadGroup
  push('    </hashTree>');   // Ende TestPlan
  push('  </hashTree>');     // Ende Root HashTree
  push('</jmeterTestPlan>');

  return lines.join('\n');
}

function renderJMeterNode(node, push) {
  const isEnabled = !node.disabled;

  if (node.type === 'timing.think') {
    const ms = node.config?.mode === 'random' ? (node.config.recorded_ms || 2000) : (node.config?.max_ms || 3000);
    push(`        <ConstantTimer guiclass="ConstantTimerGui" testclass="ConstantTimer" testname="Denkzeit (${ms}ms)" enabled="${isEnabled ? 'true' : 'false'}">`);
    push(`          <stringProp name="ConstantTimer.delay">${ms}</stringProp>`);
    push('        </ConstantTimer>');
    push('        <hashTree/>');
    return;
  }

  if (node.type === 'flow.transaction') {
    const txName = node.name || node.config?.name || 'Transaktion';
    push(`        <TransactionController guiclass="TransactionControllerGui" testclass="TransactionController" testname="${escapeXml(txName)}" enabled="${isEnabled ? 'true' : 'false'}">`);
    push('          <boolProp name="TransactionController.includeTimers">false</boolProp>');
    push('          <boolProp name="TransactionController.parent">false</boolProp>');
    push('        </TransactionController>');
    push('        <hashTree>');
    const children = node.slots?.body || [];
    for (const child of children) {
      renderJMeterNode(child, push);
    }
    push('        </hashTree>');
    return;
  }

  if (node.type?.startsWith('http.')) {
    const c = node.config || {};
    const defaultM = node.type === 'http.request' ? 'GET' : node.type.replace('http.', '').toUpperCase();
    const method = (c.method || defaultM).toUpperCase();
    const urlParts = parseUrlParts(c.url);
    const samplerName = node.name || `${method} ${urlParts.path}`;

    push(`        <HTTPSamplerProxy guiclass="HttpTestSampleGui" testclass="HTTPSamplerProxy" testname="${escapeXml(samplerName)}" enabled="${isEnabled ? 'true' : 'false'}">`);
    push(`          <stringProp name="HTTPSampler.protocol">${escapeXml(urlParts.protocol)}</stringProp>`);
    push(`          <stringProp name="HTTPSampler.domain">${escapeXml(urlParts.domain)}</stringProp>`);
    if (urlParts.port) {
      push(`          <stringProp name="HTTPSampler.port">${escapeXml(urlParts.port)}</stringProp>`);
    }
    push(`          <stringProp name="HTTPSampler.path">${escapeXml(urlParts.path)}</stringProp>`);
    push(`          <stringProp name="HTTPSampler.method">${escapeXml(method)}</stringProp>`);
    push('          <boolProp name="HTTPSampler.follow_redirects">true</boolProp>');
    push('          <boolProp name="HTTPSampler.auto_redirects">false</boolProp>');
    push('          <boolProp name="HTTPSampler.use_keepalive">true</boolProp>');

    // Payload Body
    if (c.body?.content && method !== 'GET' && method !== 'HEAD') {
      const postBody = toJMeterExpr(c.body.content);
      push('          <boolProp name="HTTPSampler.postBodyRaw">true</boolProp>');
      push('          <elementProp name="HTTPsampler.Arguments" elementType="Arguments">');
      push('            <collectionProp name="Arguments.arguments">');
      push('              <elementProp name="" elementType="HTTPArgument">');
      push('                <boolProp name="HTTPArgument.always_encode">false</boolProp>');
      push(`                <stringProp name="Argument.value">${escapeXml(postBody)}</stringProp>`);
      push('                <stringProp name="Argument.metadata">=</stringProp>');
      push('              </elementProp>');
      push('            </collectionProp>');
      push('          </elementProp>');
    }

    push('        </HTTPSamplerProxy>');
    push('        <hashTree>');

    // Header Manager für diesen Sampler
    const headers = c.headers || {};
    const headerEntries = Object.entries(headers);
    if (headerEntries.length > 0) {
      push('          <HeaderManager guiclass="HeaderPanel" testclass="HeaderManager" testname="HTTP Header Manager" enabled="true">');
      push('            <collectionProp name="HeaderManager.headers">');
      for (const [hName, hVal] of headerEntries) {
        push('              <elementProp name="" elementType="Header">');
        push(`                <stringProp name="Header.name">${escapeXml(hName)}</stringProp>`);
        push(`                <stringProp name="Header.value">${escapeXml(toJMeterExpr(hVal))}</stringProp>`);
        push('              </elementProp>');
      }
      push('            </collectionProp>');
      push('          </HeaderManager>');
      push('          <hashTree/>');
    }

    // Extraktoren (JSONPostProcessor & RegexExtractor)
    if (Array.isArray(c.extract)) {
      for (const ext of c.extract) {
        if (!ext.var) continue;
        if (ext.type === 'jsonpath') {
          const path = ext.path?.startsWith('$') ? ext.path : `$.${ext.path}`;
          push(`          <JSONPostProcessor guiclass="JSONPostProcessorGui" testclass="JSONPostProcessor" testname="JSON - ${escapeXml(ext.var)}" enabled="true">`);
          push(`            <stringProp name="JSONPostProcessor.referenceNames">${escapeXml(ext.var)}</stringProp>`);
          push(`            <stringProp name="JSONPostProcessor.jsonPathExprs">${escapeXml(path)}</stringProp>`);
          push('            <stringProp name="JSONPostProcessor.match_numbers">1</stringProp>');
          push('            <stringProp name="JSONPostProcessor.defaultValues">NOT_FOUND</stringProp>');
          push('          </JSONPostProcessor>');
          push('          <hashTree/>');
        } else if (ext.type === 'boundary' || ext.type === 'regex') {
          const regex = ext.expression || (ext.left && ext.right ? `${escapeRegex(ext.left)}(.*?)${escapeRegex(ext.right)}` : '(.*)');
          push(`          <RegexExtractor guiclass="RegexExtractorGui" testclass="RegexExtractor" testname="Regex - ${escapeXml(ext.var)}" enabled="true">`);
          push('            <stringProp name="RegexExtractor.useHeaders">false</stringProp>');
          push(`            <stringProp name="RegexExtractor.refname">${escapeXml(ext.var)}</stringProp>`);
          push(`            <stringProp name="RegexExtractor.regex">${escapeXml(regex)}</stringProp>`);
          push('            <stringProp name="RegexExtractor.template">$1$</stringProp>');
          push('            <stringProp name="RegexExtractor.default">NOT_FOUND</stringProp>');
          push('            <stringProp name="RegexExtractor.match_number">1</stringProp>');
          push('          </RegexExtractor>');
          push('          <hashTree/>');
        } else if (ext.type === 'header') {
          const prefix = ext.strip_prefix ? `(?:${escapeRegex(ext.strip_prefix)})?` : '';
          const regex = `(?im)^${escapeRegex(ext.name || ext.header || 'Location')}:\\s*${prefix}([^\\r\\n]*)`;
          push(`          <RegexExtractor guiclass="RegexExtractorGui" testclass="RegexExtractor" testname="Header - ${escapeXml(ext.var)}" enabled="true">`);
          push('            <stringProp name="RegexExtractor.useHeaders">true</stringProp>');
          push(`            <stringProp name="RegexExtractor.refname">${escapeXml(ext.var)}</stringProp>`);
          push(`            <stringProp name="RegexExtractor.regex">${escapeXml(regex)}</stringProp>`);
          push('            <stringProp name="RegexExtractor.template">$1$</stringProp>');
          push('            <stringProp name="RegexExtractor.default">NOT_FOUND</stringProp>');
          push('            <stringProp name="RegexExtractor.match_number">1</stringProp>');
          push('          </RegexExtractor>');
          push('          <hashTree/>');
        }
      }
    }

    // Checks (ResponseAssertion)
    if (Array.isArray(c.checks)) {
      for (const ch of c.checks) {
        if (ch.type === 'status') {
          push(`          <ResponseAssertion guiclass="AssertionGui" testclass="ResponseAssertion" testname="Status ${ch.value || 200}" enabled="true">`);
          push('            <collectionProp name="Asserion.test_strings">');
          push(`              <stringProp name="${ch.value || 200}">${ch.value || 200}</stringProp>`);
          push('            </collectionProp>');
          push('            <stringProp name="Assertion.test_field">Assertion.response_code</stringProp>');
          push('            <intProp name="Assertion.test_type">8</intProp>');
          push('          </ResponseAssertion>');
          push('          <hashTree/>');
        }
      }
    }

    push('        </hashTree>'); // Ende Sampler HashTree
  }
}

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
