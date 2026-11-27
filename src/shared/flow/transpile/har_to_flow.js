/**
 * har_to_flow.js
 * Ingest-Transpiler: Wandelt ein HAR-Archiv in ein valides Luprunner Flow-IR Dokument um.
 * 
 * Beachtet:
 * 1. Auto-Cleaning: Filterung statischer Assets (Bilder, Fonts, CSS, Media, JS) und Telemetrie anhand von Settings.
 * 2. Visuelle Gruppen: Gruppierung nach HAR-Pages als interaktive Visual Groups (flow.groups) auf dem Canvas.
 * 3. Denkzeiten (timing.think): Berechnung der Pausen zwischen Requests aus Zeitstempeln.
 * 4. Base-URL Parametrisierung: Erkennt die Hauptdomain und parametrisiert URLs zu {{ base_url }}.
 * 5. Sequentielles DAG-Wiring: Alle grafischen Knoten werden mit Bezier-Wires (A -> B -> C) verbunden.
 */

import { createEmptyFlow, generateId } from '../ir/ir_model.js';

const TRACKING_PATTERNS = /(google-analytics|googletagmanager|doubleclick|facebook\.net|analytics|hotjar|clarity\.ms|segment\.io|sentry\.io|matomo|piwik)/i;

/**
 * Holt gespeicherte HAR-Filterregeln aus localStorage (falls im Browser vorhanden)
 */
export function getSavedFilterSettings() {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem('luprunner_settings');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.harFilterSettings) {
        return parsed.harFilterSettings;
      }
    }
  } catch (_) {}
  return {};
}

/**
 * Prüft, ob ein HAR-Eintrag ein statisches Asset, Telemetrie oder eine ignorierte Dateiendung (z. B. .js) ist
 */
export function isStaticAssetOrTracking(entry, options = {}) {
  const url = entry.request?.url || '';
  const mime = (entry.response?.content?.mimeType || '').toLowerCase();
  const status = entry.response?.status;

  // Status 304 filtern (falls aktiviert)
  if (options.filterStatus304 && status === 304) {
    return true;
  }

  // Benutzerdefinierte ignorierte Dateiendungen (z. B. ".js, .png, .css, .woff")
  if (options.ignoredExtensions) {
    const rawExts = typeof options.ignoredExtensions === 'string'
      ? options.ignoredExtensions.split(',')
      : options.ignoredExtensions;
    const cleanExts = rawExts.map(e => e.trim().toLowerCase().replace(/^\./, '')).filter(Boolean);

    let path = '';
    try {
      path = new URL(url).pathname.toLowerCase();
    } catch (_) {
      path = url.toLowerCase().split('?')[0];
    }

    for (const ext of cleanExts) {
      if (path.endsWith(`.${ext}`)) {
        return true;
      }
      if (ext === 'js' && (mime.includes('javascript') || mime.includes('ecmascript'))) {
        return true;
      }
      if (ext === 'css' && mime.includes('css')) {
        return true;
      }
    }
  }

  // Telemetrie / Tracking ausschließen
  if (options.excludeTracking !== false && TRACKING_PATTERNS.test(url)) {
    return true;
  }

  // Bilder
  if (!options.includeImages && (mime.startsWith('image/') || /\.(png|jpe?g|gif|svg|ico|webp|avif)(\?.*)?$/i.test(url))) {
    return true;
  }

  // Schriftarten
  if (!options.includeFonts && (mime.includes('font') || /\.(woff2?|ttf|eot|otf)(\?.*)?$/i.test(url))) {
    return true;
  }

  // Stylesheets
  if (!options.includeStyles && (mime.includes('css') || /\.css(\?.*)?$/i.test(url))) {
    return true;
  }

  // JavaScript / Scripte (falls explizit abgewählt oder includeScripts === false)
  if (options.filterScripts || options.includeScripts === false) {
    if (mime.includes('javascript') || mime.includes('ecmascript') || /\.js(\?.*)?$/i.test(url)) {
      return true;
    }
  }

  // Medien (Audio/Video)
  if (!options.includeMedia && (mime.startsWith('video/') || mime.startsWith('audio/'))) {
    return true;
  }

  return false;
}

/**
 * Hauptfunktion: Transpiliert HAR zu Flow IR
 * @param {string|object} harData HAR-JSON String oder bereits geparstes Objekt
 * @param {object} options Konfigurationsoptionen
 * @returns {object} Valides Luprunner Flow IR Dokument
 */
export function harToFlowIR(harData, options = {}) {
  let har = harData;
  if (typeof har === 'string') {
    try {
      har = JSON.parse(harData);
    } catch (err) {
      throw new Error(`Ungültiges HAR-Format (JSON-Parse-Fehler): ${err.message}`);
    }
  }

  const entries = har?.log?.entries || [];
  if (!entries || entries.length === 0) {
    throw new Error('Das übergebene HAR enthält keine HTTP-Aufrufe (log.entries ist leer).');
  }

  const savedSettings = getSavedFilterSettings();
  const mergedOptions = {
    filterAssets: savedSettings.filterStaticAssets !== false,
    filterStatus304: savedSettings.filterStatus304 !== false,
    excludeTracking: savedSettings.filterTrackingDomains !== false,
    ignoredExtensions: savedSettings.ignoredExtensions || '.png, .jpg, .jpeg, .gif, .svg, .webp, .ico, .woff, .woff2, .ttf, .eot, .otf, .css, .map, .mp4, .webm',
    blacklistedDomains: savedSettings.blacklistedDomains
      ? (typeof savedSettings.blacklistedDomains === 'string'
          ? savedSettings.blacklistedDomains.split(',').map(d => d.trim().toLowerCase()).filter(Boolean)
          : savedSettings.blacklistedDomains)
      : [],
    useTransactionBlocks: false, // Standard für Flow Studio: Alle Knoten einzeln auf dem Canvas!
    createVisualGroups: true,     // Transaktionen als visual groups (flow.groups)
    ...options
  };

  const flowName = mergedOptions.name || har?.log?.pages?.[0]?.title || 'HAR_Imported_Flow';
  const flow = createEmptyFlow(flowName);

  // 1. Relevante Einträge filtern
  const allExcludedDomains = [
    ...(mergedOptions.excludedDomains || []),
    ...(mergedOptions.blacklistedDomains || [])
  ];

  const filteredEntries = entries.filter(entry => {
    const url = entry.request?.url || '';

    // Domain-Ausschluss
    if (allExcludedDomains.some(d => url.toLowerCase().includes(d))) {
      return false;
    }

    // Explizite Entry-IDs (falls im HAR Studio selektiert)
    if (Array.isArray(mergedOptions.selectedEntryIds) && !mergedOptions.selectedEntryIds.includes(entry._id || entry.id)) {
      return false;
    }

    // Statische Assets & konfigurierte ignorierte Dateiendungen (z. B. .js)
    if (mergedOptions.filterAssets !== false && isStaticAssetOrTracking(entry, mergedOptions)) {
      return false;
    }

    return true;
  });

  if (filteredEntries.length === 0) {
    throw new Error('Nach Anwendung der Filter sind keine HTTP-Aufrufe übrig geblieben.');
  }

  // 2. Base-URL automatisch ermitteln (häufigste Domain der gefilterten Requests)
  let detectedBaseUrl = mergedOptions.baseUrl || '';
  if (!detectedBaseUrl) {
    const domainCounts = new Map();
    for (const e of filteredEntries) {
      try {
        const u = new URL(e.request.url);
        const origin = u.origin;
        domainCounts.set(origin, (domainCounts.get(origin) || 0) + 1);
      } catch (err) {
        // Ignorieren bei relativen / ungültigen URLs
      }
    }
    let maxCount = 0;
    for (const [origin, count] of domainCounts.entries()) {
      if (count > maxCount) {
        maxCount = count;
        detectedBaseUrl = origin;
      }
    }
  }

  if (detectedBaseUrl) {
    flow.settings.base_url = detectedBaseUrl;
    if (!flow.variables) flow.variables = {};
    flow.variables.base_url = detectedBaseUrl;
    if (!flow.config) flow.config = {};
    flow.config.baseUrl = detectedBaseUrl;
  }

  // 3. Mapping: HAR-Pages für Transaktions-Gruppierung
  const pagesMap = new Map((har.log.pages || []).map(p => [p.id, p]));

  // Gruppiere nach Page oder Transaktions-Vorgaben
  const pageBuckets = new Map();
  for (const entry of filteredEntries) {
    const pageId = entry.pageref || 'default_action';
    if (!pageBuckets.has(pageId)) {
      pageBuckets.set(pageId, []);
    }
    pageBuckets.get(pageId).push(entry);
  }

  const nodes = [];
  const itemsPerRow = 6;
  const startX = 60;
  const startY = 80;
  const colSpacing = 160; // 42 squircle + 118 spacing for labels & wires
  const rowSpacing = 110; // 42 squircle + 68 label & wire clearance

  const getNodePos = (idx) => {
    const col = idx % itemsPerRow;
    const row = Math.floor(idx / itemsPerRow);
    return {
      x: startX + col * colSpacing,
      y: startY + row * rowSpacing
    };
  };

  if (!flow.groups) flow.groups = [];

  let lastEntryTimestamp = null;
  const minThinkTimeMs = mergedOptions.minThinkTimeMs ?? 500;

  for (const [pageId, pageEntries] of pageBuckets.entries()) {
    const pageObj = pagesMap.get(pageId);
    const txName = pageObj?.title || (pageId !== 'default_action' ? pageId : null);

    let currentGroupId = null;
    if (mergedOptions.createVisualGroups && txName) {
      currentGroupId = 'grp_' + generateId('');
      flow.groups.push({
        id: currentGroupId,
        name: txName,
        section: 'action',
        collapsed: false // Standardmäßig voll aufgeklappt, sodass alle Karten & Wires sichtbar sind
      });
    }

    const useTransactionBlock = mergedOptions.useTransactionBlocks && txName;
    const txChildren = [];

    for (let i = 0; i < pageEntries.length; i++) {
      const entry = pageEntries[i];
      const entryTime = new Date(entry.startedDateTime).getTime();

      // Denkzeit zwischen aufeinanderfolgenden Requests ermitteln
      if (lastEntryTimestamp && entryTime > lastEntryTimestamp && mergedOptions.includeThinkTime !== false) {
        const deltaMs = entryTime - lastEntryTimestamp;
        if (deltaMs >= minThinkTimeMs) {
          const thinkNode = {
            id: generateId('n_think_'),
            type: 'timing.think',
            name: `Pause (${(deltaMs / 1000).toFixed(1)}s)`,
            config: {
              mode: 'recorded',
              recorded_ms: Math.min(deltaMs, 30000), // Kappe auf max 30s
              max_ms: Math.min(deltaMs, 30000)
            },
            position: getNodePos(useTransactionBlock ? txChildren.length : nodes.length),
            wires: [[]]
          };

          if (currentGroupId && !useTransactionBlock) {
            thinkNode.groupId = currentGroupId;
          }

          if (useTransactionBlock) {
            txChildren.push(thinkNode);
          } else {
            nodes.push(thinkNode);
          }
        }
      }
      lastEntryTimestamp = entryTime + (entry.time || 0);

      // HTTP Request Node erzeugen
      const req = entry.request;
      let reqUrl = req.url;
      if (detectedBaseUrl && reqUrl.startsWith(detectedBaseUrl)) {
        reqUrl = reqUrl.replace(detectedBaseUrl, '{{ base_url }}');
      }

      // Headers aufbereiten (Standard-Header wie User-Agent / Cookie ausfiltern, da globales Profil)
      const cleanHeaders = {};
      (req.headers || []).forEach(h => {
        const nameLower = h.name.toLowerCase();
        if (!['host', 'content-length', 'cookie', 'user-agent'].includes(nameLower)) {
          cleanHeaders[h.name] = h.value;
        }
      });

      // Body aufbereiten
      let bodyConfig = { type: 'none', content: '' };
      if (req.postData) {
        const mime = req.postData.mimeType || '';
        const text = req.postData.text || '';
        if (mime.includes('json')) {
          bodyConfig = { type: 'json', content: text };
        } else if (mime.includes('form')) {
          bodyConfig = { type: 'form', content: text };
        } else {
          bodyConfig = { type: 'raw', content: text };
        }
      }

      // Name der Node (z.B. "GET /api/v1/users")
      let shortUrl = req.url;
      try {
        const u = new URL(req.url);
        shortUrl = u.pathname + (u.search ? u.search : '');
      } catch (err) {}
      const nodeTitle = `${req.method} ${shortUrl.length > 28 ? shortUrl.substring(0, 25) + '...' : shortUrl}`;

      // Response-Daten aus der HAR-Aufzeichnung erfassen (Baseline, Inspektor & Korrelation)
      const resObj = entry.response || {};
      const resHeaders = {};
      (resObj.headers || []).forEach(h => {
        if (h && h.name) resHeaders[h.name] = h.value;
      });
      const resBody = resObj.content?.text || '';
      const resMime = resObj.content?.mimeType || '';

      const recordedResponse = {
        timestamp: entry.startedDateTime || new Date().toISOString(),
        statusCode: resObj.status || 200,
        statusText: resObj.statusText || 'OK',
        durationMs: Math.round(entry.time || 0),
        headers: resHeaders,
        body: resBody,
        mimeType: resMime,
        size: resObj.content?.size || resBody.length,
        url: req.url,
        success: (resObj.status || 200) < 400
      };

      const httpNode = {
        id: generateId('n_http_'),
        type: 'http.request',
        name: nodeTitle,
        _sourceHarEntryId: entry._id || entry.id,
        config: {
          method: req.method,
          url: reqUrl,
          headers: cleanHeaders,
          cookies: {},
          body: bodyConfig,
          extract: [],
          checks: [
            { type: 'status', op: 'eq', value: entry.response?.status || 200, on_fail: 'continue' }
          ]
        },
        _baseExecution: recordedResponse,
        recordedResponse: recordedResponse,
        position: getNodePos(useTransactionBlock ? txChildren.length : nodes.length),
        wires: [[]]
      };

      if (currentGroupId && !useTransactionBlock) {
        httpNode.groupId = currentGroupId;
      }

      if (useTransactionBlock) {
        txChildren.push(httpNode);
      } else {
        nodes.push(httpNode);
      }
    }

    if (useTransactionBlock && txChildren.length > 0) {
      const txNode = {
        id: generateId('n_tx_'),
        type: 'flow.transaction',
        name: txName,
        config: {
          name: txName,
          ignore_think_time: true
        },
        slots: {
          body: txChildren
        },
        position: getNodePos(nodes.length),
        wires: [[]]
      };
      nodes.push(txNode);
    }
  }

  // 4. Sequentielle Wires verknüpfen (Knoten A -> Knoten B -> Knoten C)
  for (let i = 0; i < nodes.length - 1; i++) {
    nodes[i].wires = [[nodes[i + 1].id]];
  }

  // 5. Visuelle Gruppen-Rahmen an tatsächliche Ausdehnung der Knoten anpassen
  if (flow.groups && flow.groups.length > 0) {
    flow.groups.forEach(g => {
      const memberNodes = nodes.filter(n => n.groupId === g.id);
      if (memberNodes.length > 0) {
        const minX = Math.min(...memberNodes.map(n => n.position?.x ?? 60));
        const maxX = Math.max(...memberNodes.map(n => (n.position?.x ?? 60) + 42));
        const minY = Math.min(...memberNodes.map(n => n.position?.y ?? 80));
        const maxY = Math.max(...memberNodes.map(n => (n.position?.y ?? 80) + 75));
        g.position = { x: minX - 16, y: minY - 36 };
        g.width = Math.max(140, maxX - minX + 32);
        g.height = Math.max(80, maxY - minY + 48);
      }
    });
  }

  // 6. In die Action-Hauptschleife einhängen
  flow.sections.action = nodes;

  return flow;
}
