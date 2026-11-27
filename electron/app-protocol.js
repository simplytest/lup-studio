'use strict';

/**
 * Eigenes, privilegiertes Protokoll "app://" für die Desktop-Hülle.
 *
 * Die SPA wird von der Platte geladen (kein statisches HTTP-Serving nötig).
 * Relative Aufrufe der SPA bleiben unverändert:
 *   - "/api/..."   -> wird an das Backend (apiBaseUrl) durchgereicht
 *   - "/shared/.." -> Shared-Module (src/shared)
 *   - sonst        -> SPA-Dateien (src/frontend)
 */

const fs = require('fs');
const path = require('path');
const { protocol, net } = require('electron');

const SCHEME = 'app';

// Muss VOR app.whenReady() aufgerufen werden.
function registerScheme() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain',
  '.ts': 'text/plain',
  '.groovy': 'text/plain',
};

// Header, die nicht an das Backend weitergereicht werden dürfen.
const STRIPPED_HEADERS = new Set([
  'host',
  'origin',
  'connection',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'upgrade',
]);

function contentTypeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

/**
 * @param {() => {frontendDir: string, sharedDir: string}} getSource Frontend-Quelle
 * @param {() => string} getApiBaseUrl Backend-Basis-URL
 */
function registerHandler(getSource, getApiBaseUrl) {
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith('/api/')) {
      try {
        return await proxyToBackend(request, url, getApiBaseUrl());
      } catch (err) {
        // Kein stiller Netzwerkfehler -> klare Meldung fuer den Renderer.
        return new Response(
          JSON.stringify({ error: 'BACKEND_UNREACHABLE', message: String((err && err.message) || err) }),
          { status: 502, headers: { 'Content-Type': 'application/json' } },
        );
      }
    }

    const source = getSource();
    let baseDir = source.frontendDir;
    let rel = pathname;
    if (rel.startsWith('/shared/')) {
      baseDir = source.sharedDir;
      rel = rel.slice('/shared'.length);
    }
    if (rel === '/' || rel === '') rel = '/index.html';

    const filePath = path.normalize(path.join(baseDir, rel));
    if (!filePath.startsWith(baseDir) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return new Response('Not found', { status: 404 });
    }

    const data = fs.readFileSync(filePath);
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': contentTypeFor(filePath),
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  });
}

/** Reicht eine Anfrage der SPA an das Backend durch (inkl. Streaming-Antworten). */
async function proxyToBackend(request, url, apiBaseUrl) {
  if (!apiBaseUrl) {
    return new Response('Backend nicht konfiguriert (frontend.api_base_url).', { status: 502 });
  }
  const target = `${apiBaseUrl}${url.pathname}${url.search}`;
  const headers = {};
  for (const [key, value] of request.headers) {
    if (!STRIPPED_HEADERS.has(key.toLowerCase())) headers[key] = value;
  }

  const init = { method: request.method, headers };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = Buffer.from(await request.arrayBuffer());
  }
  return net.fetch(target, init);
}

module.exports = { SCHEME, registerScheme, registerHandler };
