/**
 * output_panel_traffic_mixin.js
 * Mixin für OutputPanel (1-VU Traffic/Protokoll-Rendering). Reines Code-Refactoring.
 */

import { escapeHtml } from '../../utils/html.js';
import {
  sanitizeBodyText,
  prepareHtmlForPreview,
  render1VuTabTemplate,
  renderProtocolViewTemplate,
  renderRequestInspectorTemplate,
  renderResponseInspectorTemplate,
  renderResponsePreviewTemplate,
  renderHeadersTableTemplate,
  renderCookiesTableTemplate,
  renderRequestBodyTemplate,
  renderBinaryViewTemplate,
  renderMetricsViewTemplate,
  renderConsoleViewTemplate
} from './traffic_tab.template.js';

export const outputPanelTrafficMixin = {
  render1VuTab() {
    let bodyContent = '';
    if (this.vuSubTab === 'protocol') {
      const activeCall = this.vuCalls.find(c => c.call_index === this.selectedCallIndex) || this.vuCalls[0];
      bodyContent = this.renderProtocolView(activeCall);
    } else if (this.vuSubTab === 'metrics') {
      bodyContent = this.renderMetricsView();
    } else if (this.vuSubTab === 'console') {
      bodyContent = this.renderConsoleView();
    }

    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    return render1VuTabTemplate({
      vuSubTab: this.vuSubTab,
      vuCalls: this.vuCalls,
      vuLogs: this.vuLogs,
      is1VuRunning: this.is1VuRunning,
      vuSummary: this.vuSummary,
      lastTestrunDir: this.lastTestrunDir,
      bodyContent,
      engineName: isJmx ? 'JMeter' : 'k6'
    });
  },

  parseRequestCookies(headers = {}) {
    let cookieHeader = '';
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === 'cookie') {
        cookieHeader = v;
        break;
      }
    }
    if (!cookieHeader) return [];

    return cookieHeader.split(';').map(part => {
      const trimmed = part.trim();
      if (!trimmed) return null;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) {
        return { name: trimmed, value: '' };
      }
      return {
        name: trimmed.substring(0, eqIdx).trim(),
        value: trimmed.substring(eqIdx + 1).trim()
      };
    }).filter(Boolean);
  },

  parseResponseCookies(headers = {}) {
    const rawCookies = [];
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === 'set-cookie') {
        const lines = String(v).split('\n');
        for (const line of lines) {
          if (line.trim()) rawCookies.push(line.trim());
        }
      }
    }
    if (rawCookies.length === 0) return [];

    return rawCookies.map(raw => {
      const parts = raw.split(';').map(p => p.trim());
      if (parts.length === 0) return null;
      const first = parts[0];
      const eqIdx = first.indexOf('=');
      const name = eqIdx !== -1 ? first.substring(0, eqIdx).trim() : first;
      const value = eqIdx !== -1 ? first.substring(eqIdx + 1).trim() : '';

      let domain = '';
      let path = '';
      let expires = '';
      let maxAge = '';
      let sameSite = '';
      let isSecure = false;
      let isHttpOnly = false;

      for (let i = 1; i < parts.length; i++) {
        const p = parts[i];
        const pEq = p.indexOf('=');
        const attrKey = (pEq !== -1 ? p.substring(0, pEq) : p).toLowerCase().trim();
        const attrVal = pEq !== -1 ? p.substring(pEq + 1).trim() : '';

        if (attrKey === 'domain') domain = attrVal;
        else if (attrKey === 'path') path = attrVal;
        else if (attrKey === 'expires') expires = attrVal;
        else if (attrKey === 'max-age') maxAge = attrVal;
        else if (attrKey === 'samesite') sameSite = attrVal;
        else if (attrKey === 'secure') isSecure = true;
        else if (attrKey === 'httponly') isHttpOnly = true;
      }

      return {
        name,
        value,
        domain,
        path,
        expires: expires || (maxAge ? `Max-Age: ${maxAge}s` : ''),
        sameSite,
        isSecure,
        isHttpOnly,
        raw
      };
    }).filter(Boolean);
  },

  highlightSearch(text, query) {
    if (!text) return '';
    const escapedText = this.escape(text);
    if (!query) return escapedText;
    const escapedQuery = this.escape(query);
    try {
      const regex = new RegExp(`(${escapedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      return escapedText.replace(regex, '<mark class="tone-warning-bg-strong tone-neutral-fg-subtle font-bold px-0.5 rounded">$1</mark>');
    } catch (e) {
      return escapedText;
    }
  },

  countMatches(text, query) {
    if (!text || !query) return 0;
    try {
      const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      const matches = String(text).match(regex);
      return matches ? matches.length : 0;
    } catch (e) {
      return 0;
    }
  },

  renderProtocolView(activeCall) {
    const currentCall = activeCall || this.vuCalls.find(c => c.call_index === this.selectedCallIndex) || this.vuCalls[0];
    const reqHeaders = currentCall?.request?.headers || {};
    const reqHeadersList = Object.entries(reqHeaders);
    const reqCookies = this.parseRequestCookies(reqHeaders);
    const hasReqBody = !!currentCall?.request?.body;

    const resHeaders = currentCall?.response?.headers || {};
    const resHeadersList = Object.entries(resHeaders);
    const resCookies = this.parseResponseCookies(resHeaders);
    const resBody = currentCall?.response?.body || '';

    // Suchergebnis-Zähler für Response
    const searchQuery = (this.responseSearchQuery || '').trim().toLowerCase();
    let searchMatchesCount = null;
    if (searchQuery) {
      let bodyMatches = this.countMatches(resBody, searchQuery);
      let headerMatches = resHeadersList.filter(([k, v]) => k.toLowerCase().includes(searchQuery) || String(v).toLowerCase().includes(searchQuery)).length;
      let cookieMatches = resCookies.filter(c => c.name.toLowerCase().includes(searchQuery) || c.value.toLowerCase().includes(searchQuery)).length;
      searchMatchesCount = bodyMatches + headerMatches + cookieMatches;
    }

    let inspectorContent = '';
    if (this.callDetailTab === 'request') {
      let subContent = '';
      if (this.reqSubTab === 'headers') {
        subContent = this.renderRequestHeaders(reqHeadersList);
      } else if (this.reqSubTab === 'cookies') {
        subContent = this.renderRequestCookies(reqCookies);
      } else if (this.reqSubTab === 'body') {
        subContent = this.renderRequestBody(currentCall?.request?.body);
      }
      inspectorContent = renderRequestInspectorTemplate({
        reqSubTab: this.reqSubTab,
        headersCount: reqHeadersList.length,
        cookiesCount: reqCookies.length,
        hasBody: hasReqBody,
        subContent
      });
    } else {
      let subContent = '';
      if (this.resSubTab === 'preview') {
        subContent = this.renderResponsePreview(
          resBody,
          searchQuery,
          currentCall?.response?.headers?.['Content-Type'] || currentCall?.response?.headers?.['content-type'],
          currentCall?.request?.url || ''
        );
      } else if (this.resSubTab === 'headers') {
        subContent = this.renderResponseHeaders(resHeadersList, searchQuery);
      } else if (this.resSubTab === 'cookies') {
        subContent = this.renderResponseCookies(resCookies, searchQuery);
      }
      inspectorContent = renderResponseInspectorTemplate({
        resSubTab: this.resSubTab,
        headersCount: resHeadersList.length,
        cookiesCount: resCookies.length,
        subContent
      });
    }

    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    return renderProtocolViewTemplate({
      is1VuRunning: this.is1VuRunning,
      vuCalls: this.vuCalls,
      vuLogs: this.vuLogs,
      currentCall,
      protoListWidth: this.protoListWidth,
      callDetailTab: this.callDetailTab,
      reqSubTab: this.reqSubTab,
      resSubTab: this.resSubTab,
      responseSearchQuery: this.responseSearchQuery,
      searchMatchesCount,
      inspectorContent,
      engineName: isJmx ? 'JMeter' : 'k6'
    });
  },

  renderRequestHeaders(headersList) {
    return renderHeadersTableTemplate({
      headersList,
      query: '',
      emptyMessage: 'Keine Request-Headers vorhanden.'
    });
  },

  renderRequestCookies(cookies) {
    return renderCookiesTableTemplate({
      cookies,
      query: '',
      emptyTitle: 'Keine Cookies im Request übertragen',
      emptyDesc: "Dieser Aufruf enthält keinen 'Cookie' Request-Header."
    });
  },

  renderRequestBody(body) {
    const cleanBody = sanitizeBodyText(body || '');
    this.currentRequestRawBody = cleanBody;
    if (!body) {
      return renderRequestBodyTemplate({ body: '' });
    }
    const formatted = this.formatJsonOrText(cleanBody);
    return renderRequestBodyTemplate({ body: cleanBody, formatted });
  },

  isBinaryData(body, contentType = '') {
    if (!body) return false;
    const ct = (contentType || '').toLowerCase();
    if (ct.includes('image/') && !ct.includes('svg')) return true;
    if (ct.includes('audio/') || ct.includes('video/') || ct.includes('font/') || 
        ct.includes('application/octet-stream') || ct.includes('application/pdf') || 
        ct.includes('application/zip') || ct.includes('application/gzip')) {
      return true;
    }
    if (body.startsWith('\x1f\x8b') || body.startsWith('\x89PNG') || body.startsWith('GIF8') || body.startsWith('\xff\xd8\xff')) {
      return true;
    }
    let nonPrintable = 0;
    const sampleLen = Math.min(body.length, 500);
    for (let i = 0; i < sampleLen; i++) {
      const code = body.charCodeAt(i);
      if (code === 0 || code === 65533 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) {
        nonPrintable++;
      }
    }
    return (nonPrintable / sampleLen) > 0.08;
  },

  renderBinaryView(body, contentType = '') {
    const sample = body.slice(0, 256);
    let hexDump = '';
    for (let i = 0; i < sample.length; i += 16) {
      const slice = sample.slice(i, i + 16);
      const hexPart = Array.from(slice).map(ch => ch.charCodeAt(0).toString(16).padStart(2, '0')).join(' ');
      const asciiPart = Array.from(slice).map(ch => {
        const c = ch.charCodeAt(0);
        return (c >= 32 && c <= 126) ? ch : '.';
      }).join('');
      hexDump += `${i.toString(16).padStart(4, '0')}  ${hexPart.padEnd(48, ' ')}  |${escapeHtml(asciiPart)}|\n`;
    }

    return renderBinaryViewTemplate({
      body,
      contentType,
      hexDump,
      sampleLength: sample.length
    });
  },

  renderResponsePreview(body, query = '', contentType = '', targetUrl = '') {
    const cleanBody = sanitizeBodyText(body || '');
    this.currentResponseRawBody = cleanBody;
    this.currentPreviewHtml = prepareHtmlForPreview(cleanBody, targetUrl);

    if (!body) {
      return renderResponsePreviewTemplate({ body: '' });
    }

    if (this.isBinaryData(cleanBody, contentType)) {
      return this.renderBinaryView(cleanBody, contentType);
    }

    let isJson = false;
    let formattedText = cleanBody;
    try {
      const parsed = JSON.parse(cleanBody);
      formattedText = JSON.stringify(parsed, null, 2);
      isJson = true;
    } catch (e) {
      // not json
    }

    const isHtml = !isJson && (cleanBody.includes('<html') || cleanBody.includes('<!DOCTYPE') || cleanBody.includes('<!doctype') || cleanBody.includes('<body') || cleanBody.includes('<div') || cleanBody.includes('<p'));

    return renderResponsePreviewTemplate({
      body: cleanBody,
      query,
      contentType,
      previewMode: this.previewMode,
      isJson,
      isHtml,
      formattedText,
      previewHtml: this.currentPreviewHtml
    });
  },

  renderResponseHeaders(headersList, query = '') {
    return renderHeadersTableTemplate({
      headersList,
      query,
      emptyMessage: 'Keine Response-Headers empfangen.'
    });
  },

  renderResponseCookies(cookies, query = '') {
    return renderCookiesTableTemplate({
      cookies,
      query,
      emptyTitle: 'Keine Cookies in dieser Response gesetzt',
      emptyDesc: "Die Antwort enthält keine 'Set-Cookie' Header."
    });
  },

  renderMetricsView() {
    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    return renderMetricsViewTemplate({
      metrics: this.vuSummary?.metrics || {},
      lastTestrunDir: this.lastTestrunDir,
      totalCallsCount: this.vuCalls.length,
      engineName: isJmx ? 'JMeter' : 'k6'
    });
  },

  renderConsoleView() {
    const isJmx = (this.activeScript?.name || '').toLowerCase().endsWith('.jmx');
    return renderConsoleViewTemplate({
      vuLogs: this.vuLogs,
      engineName: isJmx ? 'JMeter' : 'k6'
    });
  }
};
