/**
 * editor_snippets.js
 * Vollständiger Snippet- und Funktionskatalog für Grafana k6 und JavaScript Lasttests.
 * Enthält strukturierte Funktionsbeschreibungen, Parameter-Templates und Vorlagen.
 */

export const SNIPPET_CATEGORIES = [
  { id: 'all', name: 'Alle', icon: 'layers' },
  { id: 'http', name: 'k6 HTTP & Cookies', icon: 'globe' },
  { id: 'checks', name: 'Checks & Asserts', icon: 'check-circle' },
  { id: 'structure', name: 'Gruppen & Sleep', icon: 'folder-tree' },
  { id: 'metrics', name: 'Custom Metrics', icon: 'activity' },
  { id: 'execution', name: 'k6 Execution & VUs', icon: 'cpu' },
  { id: 'crypto', name: 'Krypto & Hashes', icon: 'shield' },
  { id: 'ws', name: 'WebSockets', icon: 'radio' },
  { id: 'browser', name: 'k6 Browser', icon: 'monitor' },
  { id: 'options', name: 'Optionen & SLAs', icon: 'sliders' },
  { id: 'lifecycle', name: 'Lifecycle', icon: 'refresh-cw' },
  { id: 'helpers', name: 'JS, CSV & Helpers', icon: 'code' },
];

export const EDITOR_SNIPPETS = [
  // ==========================================
  // 1. k6 HTTP & COOKIES
  // ==========================================
  {
    id: 'http_get',
    category: 'http',
    title: 'http.get()',
    role: 'HTTP GET',
    signature: 'http.get(url, [params])',
    description: 'Sendet einen HTTP GET-Request mit optionalen Headers oder Cookies.',
    code: `const res = http.get('https://example.com/api/v1/items', {
  headers: {
    'Accept': 'application/json',
  },
  tags: { name: 'GetItems' },
});`,
    params: [
      { name: 'url', type: 'string', desc: 'Vollständige Ziel-URL' },
      { name: 'params', type: 'object', optional: true, desc: 'Header, Cookies, Tags, Timeout' }
    ],
    returnValue: 'Response (status, body, json(), timings, headers)'
  },
  {
    id: 'http_post_json',
    category: 'http',
    title: 'http.post() [JSON]',
    role: 'HTTP POST',
    signature: 'http.post(url, body, [params])',
    description: 'Sendet einen HTTP POST-Request mit serialisiertem JSON-Payload.',
    code: `const payload = JSON.stringify({
  username: 'testuser',
  password: 'secretpassword',
});

const res = http.post('https://example.com/api/v1/login', payload, {
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  tags: { name: 'UserLogin' },
});`,
    params: [
      { name: 'url', type: 'string', desc: 'Ziel-URL' },
      { name: 'body', type: 'string|object', desc: 'Request Body (z.B. JSON String)' },
      { name: 'params', type: 'object', optional: true, desc: 'Headers & Request-Optionen' }
    ],
    returnValue: 'Response Objekt'
  },
  {
    id: 'http_put_json',
    category: 'http',
    title: 'http.put() [JSON]',
    role: 'HTTP PUT',
    signature: 'http.put(url, body, [params])',
    description: 'Sendet einen HTTP PUT-Request zum vollständigen Aktualisieren einer Ressource.',
    code: `const updatePayload = JSON.stringify({
  title: 'Aktualisierter Eintrag',
  status: 'active',
});

const res = http.put('https://example.com/api/v1/items/42', updatePayload, {
  headers: {
    'Content-Type': 'application/json',
  },
  tags: { name: 'UpdateItem' },
});`,
    params: [
      { name: 'url', type: 'string', desc: 'Ressourcen-URL' },
      { name: 'body', type: 'string', desc: 'Aktualisierter Payload' },
      { name: 'params', type: 'object', optional: true, desc: 'Optionale Headers' }
    ]
  },
  {
    id: 'http_patch_json',
    category: 'http',
    title: 'http.patch() [JSON]',
    role: 'HTTP PATCH',
    signature: 'http.patch(url, body, [params])',
    description: 'Sendet einen partiellen HTTP PATCH-Request.',
    code: `const patchPayload = JSON.stringify({
  status: 'archived',
});

const res = http.patch('https://example.com/api/v1/items/42', patchPayload, {
  headers: {
    'Content-Type': 'application/json',
  },
  tags: { name: 'PatchItem' },
});`,
    params: [
      { name: 'url', type: 'string', desc: 'Ressourcen-URL' },
      { name: 'body', type: 'string', desc: 'Teilweiser Payload' }
    ]
  },
  {
    id: 'http_del',
    category: 'http',
    title: 'http.del()',
    role: 'HTTP DELETE',
    signature: 'http.del(url, [body], [params])',
    description: 'Sendet einen HTTP DELETE-Request zum Entfernen einer Ressource.',
    code: `const res = http.del('https://example.com/api/v1/items/42', null, {
  headers: {
    'Authorization': 'Bearer ' + authToken,
  },
  tags: { name: 'DeleteItem' },
});`,
    params: [
      { name: 'url', type: 'string', desc: 'Ressourcen-URL' },
      { name: 'body', type: 'string', optional: true, desc: 'Optionaler Lösch-Body' },
      { name: 'params', type: 'object', optional: true, desc: 'Headers & Optionen' }
    ]
  },
  {
    id: 'http_head',
    category: 'http',
    title: 'http.head()',
    role: 'HTTP HEAD',
    signature: 'http.head(url, [params])',
    description: 'Fordert nur die HTTP-Header an, ohne den Response-Body herunterzuladen.',
    code: `const res = http.head('https://example.com/downloads/bigfile.zip');
console.log('Content-Length:', res.headers['Content-Length']);`,
    params: [
      { name: 'url', type: 'string', desc: 'Ziel-URL' },
      { name: 'params', type: 'object', optional: true, desc: 'Request Parameter' }
    ]
  },
  {
    id: 'http_options',
    category: 'http',
    title: 'http.options() [CORS]',
    role: 'HTTP OPTIONS',
    signature: 'http.options(url, [body], [params])',
    description: 'Führt eine CORS-Preflight-Anfrage aus.',
    code: `const res = http.options('https://example.com/api/v1/items', null, {
  headers: {
    'Origin': 'https://myapp.com',
    'Access-Control-Request-Method': 'POST',
  },
});`,
    params: [
      { name: 'url', type: 'string', desc: 'Ziel-URL' }
    ]
  },
  {
    id: 'http_batch',
    category: 'http',
    title: 'http.batch() [Parallel]',
    role: 'HTTP Parallel',
    signature: 'http.batch(requests)',
    description: 'Führt mehrere HTTP-Anfragen parallel (simultane Verbindungen) aus.',
    code: `const responses = http.batch([
  ['GET', 'https://example.com/api/v1/user', null, { tags: { name: 'GetUser' } }],
  ['GET', 'https://example.com/api/v1/feed', null, { tags: { name: 'GetFeed' } }],
  ['GET', 'https://example.com/api/v1/notifications', null, { tags: { name: 'GetNotifications' } }],
]);`,
    params: [
      { name: 'requests', type: 'Array|Object', desc: 'Array aus Request-Tupeln oder Request-Objekten' }
    ],
    returnValue: 'Array/Objekt von Response-Objekten'
  },
  {
    id: 'http_post_form',
    category: 'http',
    title: 'http.post() [Form-Data / Upload]',
    role: 'HTTP Upload',
    signature: 'http.post(url, data, [params])',
    description: 'Sendet Multipart/Form-Daten inklusive Datei-Upload via http.file().',
    code: `const fileData = 'Dummy-Datei-Inhalt für Lasttest';
const payload = {
  description: 'Upload-Test',
  file: http.file(fileData, 'test.txt', 'text/plain'),
};

const res = http.post('https://example.com/api/v1/upload', payload);`,
    params: [
      { name: 'url', type: 'string', desc: 'Upload-Endpoint' },
      { name: 'data', type: 'object', desc: 'FormData Schlüssel-Wert-Paare' }
    ]
  },
  {
    id: 'http_cookie_jar',
    category: 'http',
    title: 'http.cookieJar() [Cookies]',
    role: 'Cookies',
    signature: 'const jar = http.cookieJar()',
    description: 'Verwaltet und setzt isolierte Cookies für den aktuellen virtuellen Benutzer.',
    code: `const jar = http.cookieJar();
jar.set('https://example.com', 'session_id', 'custom_session_token_123', {
  domain: 'example.com',
  path: '/',
  secure: true,
  max_age: 3600,
});

// Cookies für URL abrufen:
const cookies = jar.cookiesForURL('https://example.com');
console.log('Session Cookie:', cookies.session_id);`,
    params: []
  },
  {
    id: 'http_extract_html',
    category: 'http',
    title: 'res.html() [CSS-Selektoren]',
    role: 'Extraktion',
    signature: 'res.html().find(selector)',
    description: 'Parst HTML-Antworten und extrahiert CSRF-Tokens oder Formularwerte per CSS-Selektor.',
    code: `// Extrahiert ein CSRF-Token aus einem versteckten Eingabefeld:
const doc = res.html();
const csrfToken = doc.find('input[name="csrf_token"]').attr('value') || 
                  doc.find('meta[name="csrf-token"]').attr('content');

console.log('Extrahierter CSRF-Token:', csrfToken);`,
    params: [
      { name: 'selector', type: 'string', desc: 'CSS-Selektor wie in jQuery/Cheerio' }
    ],
    returnValue: 'Selection-Objekt mit .attr(), .text(), .val()'
  },
  {
    id: 'http_extract_json',
    category: 'http',
    title: 'res.json() [JSON-Pfad]',
    role: 'Extraktion',
    signature: 'res.json([selector])',
    description: 'Extrahiert Werte direkt aus dem JSON-Body über GJSON-Pfadsyntax.',
    code: `// Schneller Zugriff auf verschachtelte JSON-Werte:
const orderId = res.json('data.order.id');
const firstItemName = res.json('items.0.name');
const allPrices = res.json('items.#.price');`,
    params: [
      { name: 'selector', type: 'string', optional: true, desc: 'Punkt-Pfad im JSON-Objekt' }
    ]
  },

  // ==========================================
  // 2. CHECKS & ASSERTIONS
  // ==========================================
  {
    id: 'check_status_200',
    category: 'checks',
    title: 'check() Status 200',
    role: 'Assertion',
    signature: 'check(val, sets, [tags])',
    description: 'Prüft, ob der HTTP-Statuscode 200 (OK) ist.',
    code: `check(res, {
  'Status ist 200': (r) => r.status === 200,
});`,
    params: [
      { name: 'val', type: 'any', desc: 'Zu prüfender Wert (meist Response)' },
      { name: 'sets', type: 'object', desc: 'Map von { Beschreibung: Prädikat-Funktion }' }
    ],
    returnValue: 'boolean (true, wenn alle Checks bestanden)'
  },
  {
    id: 'check_multi_criteria',
    category: 'checks',
    title: 'check() Multi-Kriterien',
    role: 'Assertion',
    signature: 'check(res, { ... })',
    description: 'Kombinierter Check für Status, Antwortzeit (< 500ms) und Body-Inhalt.',
    code: `check(res, {
  'Status ist 200': (r) => r.status === 200,
  'Antwortzeit < 500ms': (r) => r.timings.duration < 500,
  'Body enthält Token': (r) => r.body && r.body.includes('access_token'),
});`,
    params: [
      { name: 'res', type: 'Response', desc: 'k6 HTTP Response' }
    ]
  },
  {
    id: 'check_json_field',
    category: 'checks',
    title: 'check() JSON-Felder',
    role: 'Assertion',
    signature: 'check(res, { ... })',
    description: 'Gezielte Validierung von JSON-Attributen mittels res.json(path).',
    code: `check(res, {
  'Erfolgreich-Flag ist true': (r) => r.json('success') === true,
  'Gültige ID vorhanden': (r) => typeof r.json('data.id') === 'number',
  'Array hat Einträge': (r) => (r.json('items') || []).length > 0,
});`,
    params: [
      { name: 'res', type: 'Response', desc: 'k6 HTTP Response' }
    ]
  },
  {
    id: 'check_html_element',
    category: 'checks',
    title: 'check() HTML Element',
    role: 'Assertion',
    signature: 'check(res, { ... })',
    description: 'Validiert, ob ein bestimmtes HTML-Element im Dokument vorhanden ist.',
    code: `check(res, {
  'Willkommens-Titel vorhanden': (r) => r.html('h1.welcome-title').text().length > 0,
  'Formular existiert': (r) => r.html('form#login-form').size() === 1,
});`,
    params: []
  },
  {
    id: 'check_fail_abort',
    category: 'checks',
    title: 'fail() Abbruch bei Fehler',
    role: 'Assertion',
    signature: 'fail([message])',
    description: 'Bricht die aktuelle VU-Iteration sofort mit einer Fehlermeldung ab.',
    code: `import { fail } from 'k6';

if (res.status !== 200) {
  fail(\`Kritischer Request fehlgeschlagen mit Status \${res.status}: \${res.body}\`);
}`,
    params: [
      { name: 'message', type: 'string', optional: true, desc: 'Fehlermeldung im Protokoll' }
    ]
  },

  // ==========================================
  // 3. GRUPPEN & SLEEP (STRUKTUR)
  // ==========================================
  {
    id: 'group_basic',
    category: 'structure',
    title: 'group() Transaktion',
    role: 'Transaktion',
    signature: 'group(name, fn)',
    description: 'Fasst mehrere Requests logisch zu einer Transaktion / Geschäftsaktion zusammen.',
    code: `import { group } from 'k6';

group('01_Startseite_Aufrufen', function () {
  const res = http.get('https://example.com/');
  check(res, { 'Status 200': (r) => r.status === 200 });
  sleep(1.0);
});`,
    params: [
      { name: 'name', type: 'string', desc: 'Name der Gruppe / Transaktion' },
      { name: 'fn', type: 'function', desc: 'Auszuführende Szenario-Schritte' }
    ]
  },
  {
    id: 'sleep_fixed',
    category: 'structure',
    title: 'sleep() Feste Denkzeit',
    role: 'Pacing',
    signature: 'sleep(seconds)',
    description: 'Pausiert den virtuellen Benutzer für die angegebene Anzahl an Sekunden.',
    code: `sleep(1.5); // 1.5 Sekunden Denkzeit`,
    params: [
      { name: 'seconds', type: 'number', desc: 'Wartezeit in Sekunden' }
    ]
  },
  {
    id: 'sleep_random_pacing',
    category: 'structure',
    title: 'sleep() Zufällige Denkzeit',
    role: 'Pacing',
    signature: 'sleep(randomBetween(min, max))',
    description: 'Realistische Benutzerpause mit zufälliger Dauer zwischen Min und Max.',
    code: `// Zufällige Denkzeit zwischen 1.0 und 3.5 Sekunden
sleep(Math.random() * (3.5 - 1.0) + 1.0);`,
    params: []
  },
  {
    id: 'structure_tags',
    category: 'structure',
    title: 'Request-Tags & Benennung',
    role: 'Tagging',
    signature: 'tags: { name: "...", endpoint: "..." }',
    description: 'Gruppiert Metriken in Berichten anhand einheitlicher Tag-Namen.',
    code: `const params = {
  tags: {
    name: 'GetCustomerProfile',
    endpoint_type: 'api',
  },
};
const res = http.get('https://example.com/api/profile', params);`,
    params: []
  },

  // ==========================================
  // 4. CUSTOM METRICS
  // ==========================================
  {
    id: 'metric_trend',
    category: 'metrics',
    title: 'Trend (Dauer / Zeiten)',
    role: 'Metrik',
    signature: 'new Trend(name, [isTime])',
    description: 'Erfasst statistische Kennzahlen (Min, Max, Avg, Med, p90, p95).',
    code: `import { Trend } from 'k6/metrics';

// Global definieren (außerhalb der default function)
const myCheckoutDuration = new Trend('checkout_duration_ms', true);

// Innerhalb der default function erfassen:
myCheckoutDuration.add(res.timings.duration);`,
    params: [
      { name: 'name', type: 'string', desc: 'Eindeutiger Metrik-Name' },
      { name: 'isTime', type: 'boolean', optional: true, desc: 'true für Zeitwerte (ms)' }
    ]
  },
  {
    id: 'metric_rate',
    category: 'metrics',
    title: 'Rate (Erfolgsquote / Fehler)',
    role: 'Metrik',
    signature: 'new Rate(name)',
    description: 'Verfolgt den Prozentsatz von Werten, die ungleich Null / wahr sind.',
    code: `import { Rate } from 'k6/metrics';

// Global definieren
const errorRate = new Rate('api_error_rate');

// Innerhalb der default function erfassen:
errorRate.add(res.status !== 200);`,
    params: [
      { name: 'name', type: 'string', desc: 'Name der Rate' }
    ]
  },
  {
    id: 'metric_counter',
    category: 'metrics',
    title: 'Counter (Zähler)',
    role: 'Metrik',
    signature: 'new Counter(name)',
    description: 'Addiert inkrementelle Zahlenwerte (z.B. Anzahl Transaktionen, Artikel im Warenkorb).',
    code: `import { Counter } from 'k6/metrics';

// Global definieren
const successfulOrders = new Counter('orders_count');

// Innerhalb der default function inkrementieren:
successfulOrders.add(1);`,
    params: [
      { name: 'name', type: 'string', desc: 'Name des Zählers' }
    ]
  },
  {
    id: 'metric_gauge',
    category: 'metrics',
    title: 'Gauge (Momentanwert)',
    role: 'Metrik',
    signature: 'new Gauge(name)',
    description: 'Speichert den jeweils zuletzt übergebenen Wert.',
    code: `import { Gauge } from 'k6/metrics';

const memoryUsage = new Gauge('active_cart_size');

// Innerhalb der default function:
memoryUsage.add(cartItems.length);`,
    params: [
      { name: 'name', type: 'string', desc: 'Name des Gauge' }
    ]
  },

  // ==========================================
  // 5. k6 EXECUTION CONTEXT
  // ==========================================
  {
    id: 'exec_vu_info',
    category: 'execution',
    title: 'exec.vu (VU-ID & Iteration)',
    role: 'Kontext',
    signature: 'exec.vu.idInTest / exec.vu.iterationInInstance',
    description: 'Liefert die eindeutige ID des virtuellen Benutzers und die aktuelle Durchlaufnummer.',
    code: `import exec from 'k6/execution';

console.log(\`VU: \${exec.vu.idInTest}, Durchlauf: \${exec.vu.iterationInInstance}\`);

// Eindeutiger Testbenutzer pro VU:
const userIndex = exec.vu.idInTest % 100;`,
    params: []
  },
  {
    id: 'exec_abort_test',
    category: 'execution',
    title: 'exec.test.abort() [Testabbruch]',
    role: 'Abbruch',
    signature: 'exec.test.abort([message])',
    description: 'Bricht den gesamten Lasttest sofort für alle VUs kontrolliert ab.',
    code: `import exec from 'k6/execution';

if (res.status === 503) {
  exec.test.abort('🚨 Zielsystem überlastet (HTTP 503) – Test wird vorzeitig gestoppt.');
}`,
    params: [
      { name: 'message', type: 'string', optional: true, desc: 'Grund für den Testabbruch' }
    ]
  },
  {
    id: 'exec_scenario_info',
    category: 'execution',
    title: 'exec.scenario (Szenario-Info)',
    role: 'Kontext',
    signature: 'exec.scenario.name',
    description: 'Ermittelt den Namen und den Fortschritt des aktuell ausgeführten Szenarios.',
    code: `import exec from 'k6/execution';

const scenarioName = exec.scenario.name;
const progress = exec.scenario.progress; // 0.0 bis 1.0`,
    params: []
  },

  // ==========================================
  // 6. KRYPTO & HASHES
  // ==========================================
  {
    id: 'crypto_hmac',
    category: 'crypto',
    title: 'crypto.hmac() [HMAC-SHA256]',
    role: 'Signatur',
    signature: 'crypto.hmac(algo, secret, data, encoding)',
    description: 'Erzeugt kryptografische HMAC-Signaturen (z.B. für API-Tokens, AWS Auth, OAuth).',
    code: `import crypto from 'k6/crypto';

const secret = 'mein_api_geheimnis';
const message = 'GET/api/v1/orders' + Date.now();
const signature = crypto.hmac('sha256', secret, message, 'hex');

const res = http.get('https://example.com/api/v1/orders', {
  headers: {
    'X-Signature': signature,
  },
});`,
    params: [
      { name: 'algorithm', type: 'string', desc: "'sha256', 'sha1', 'sha512', 'md5'" },
      { name: 'secret', type: 'string', desc: 'Geheimer Signaturschlüssel' },
      { name: 'data', type: 'string', desc: 'Zu signierende Nachricht' },
      { name: 'outputEncoding', type: 'string', desc: "'hex' oder 'base64'" }
    ]
  },
  {
    id: 'crypto_sha256',
    category: 'crypto',
    title: 'crypto.sha256()',
    role: 'Hash',
    signature: 'crypto.sha256(data, outputEncoding)',
    description: 'Berechnet den SHA-256 Hash eines Strings oder Payloads.',
    code: `import crypto from 'k6/crypto';

const hashHex = crypto.sha256('password123', 'hex');
console.log('SHA-256 Hash:', hashHex);`,
    params: [
      { name: 'data', type: 'string', desc: 'Eingabedaten' },
      { name: 'outputEncoding', type: 'string', desc: "'hex', 'base64' oder 'binary'" }
    ]
  },
  {
    id: 'crypto_random_bytes',
    category: 'crypto',
    title: 'crypto.randomBytes()',
    role: 'Zufall',
    signature: 'crypto.randomBytes(size)',
    description: 'Generiert kryptografisch sichere Zufallsdaten.',
    code: `import crypto from 'k6/crypto';

const rawBytes = crypto.randomBytes(16);
const tokenHex = Array.from(new Uint8Array(rawBytes))
  .map(b => b.toString(16).padStart(2, '0'))
  .join('');`,
    params: [
      { name: 'size', type: 'number', desc: 'Anzahl der Bytes' }
    ]
  },

  // ==========================================
  // 7. WEBSOCKETS
  // ==========================================
  {
    id: 'ws_connect',
    category: 'ws',
    title: 'ws.connect() [WebSocket]',
    role: 'WebSocket',
    signature: 'ws.connect(url, [params], callback)',
    description: 'Initiiert eine Live-WebSocket-Verbindung mit Event-Handlern.',
    code: `import ws from 'k6/ws';
import { check } from 'k6';

const url = 'wss://echo.websocket.events';
const params = { tags: { my_tag: 'chat' } };

const res = ws.connect(url, params, function (socket) {
  socket.on('open', () => {
    console.log('WebSocket verbunden!');
    socket.send(JSON.stringify({ event: 'ping' }));
  });

  socket.on('message', (data) => {
    console.log('Nachricht empfangen:', data);
    socket.close();
  });

  socket.on('close', () => console.log('Verbindung getrennt'));
  socket.on('error', (e) => console.error('WS Fehler:', e.error()));
});

check(res, { 'WS Status 101': (r) => r && r.status === 101 });`,
    params: [
      { name: 'url', type: 'string', desc: 'WebSocket-URL (wss:// oder ws://)' },
      { name: 'params', type: 'object', optional: true, desc: 'Headers & Optionen' },
      { name: 'callback', type: 'function', desc: 'Initialisierungsfunktion mit socket-Objekt' }
    ]
  },

  // ==========================================
  // 8. k6 BROWSER
  // ==========================================
  {
    id: 'browser_page_nav',
    category: 'browser',
    title: 'browser.newPage() & goto()',
    role: 'Browser',
    signature: 'await page.goto(url, [options])',
    description: 'Öffnet einen neuen Tab im echten Headless Browser und navigiert zur URL.',
    code: `const page = await browser.newPage();
try {
  await page.goto('https://example.com/login', {
    waitUntil: 'networkidle',
  });
} finally {
  await page.close();
}`,
    params: [
      { name: 'url', type: 'string', desc: 'Ziel-Webseite' },
      { name: 'options', type: 'object', optional: true, desc: 'waitUntil: load | domcontentloaded | networkidle' }
    ]
  },
  {
    id: 'browser_click_fill',
    category: 'browser',
    title: 'page.locator click & fill',
    role: 'Browser',
    signature: 'await page.locator(sel).fill/click()',
    description: 'Interaktion mit Formularen und Buttons über CSS- oder XPath-Selektoren.',
    code: `// Formularfelder ausfüllen
await page.locator('input[name="email"]').fill('kunde@example.com');
await page.locator('input[name="password"]').fill('geheimesPasswort123');

// Button anklicken
await page.locator('button[type="submit"]').click();

// Warten auf Navigation oder Element
await page.waitForSelector('.dashboard-greeting', { timeout: 8000 });`,
    params: [
      { name: 'selector', type: 'string', desc: 'CSS- oder XPath-Selektor' }
    ]
  },
  {
    id: 'browser_select_option',
    category: 'browser',
    title: 'page.locator.selectOption()',
    role: 'Browser',
    signature: 'await page.locator(sel).selectOption(val)',
    description: 'Wählt einen Wert in einem HTML <select> Dropdown-Menü aus.',
    code: `// Option per Wert auswählen:
await page.locator('select#country').selectOption('DE');

// Option per Label auswählen:
await page.locator('select#shipping').selectOption({ label: 'Expressversand' });`,
    params: []
  },
  {
    id: 'browser_evaluate',
    category: 'browser',
    title: 'page.evaluate() [DOM Script]',
    role: 'Browser',
    signature: 'await page.evaluate(fn, [arg])',
    description: 'Führt benutzerdefinierten JavaScript-Code direkt im Browser-Kontext aus.',
    code: `const pageTitle = await page.evaluate(() => {
  return document.title + ' | ' + window.location.pathname;
});

console.log('Seiten-Titel aus DOM:', pageTitle);`,
    params: [
      { name: 'fn', type: 'function', desc: 'Im Browser auszuführende Funktion' }
    ]
  },
  {
    id: 'browser_screenshot',
    category: 'browser',
    title: 'page.screenshot()',
    role: 'Browser',
    signature: 'await page.screenshot([options])',
    description: 'Nimmt einen Screenshot des aktuellen Browserfensters auf.',
    code: `await page.screenshot({
  path: 'screenshots/login_erfolgreich.png',
  fullPage: false,
});`,
    params: [
      { name: 'options', type: 'object', desc: 'Pfad und Vollbild-Optionen' }
    ]
  },

  // ==========================================
  // 9. TEST-OPTIONEN & SLAS
  // ==========================================
  {
    id: 'options_constant_vus',
    category: 'options',
    title: 'options: Feste Last (VUs)',
    role: 'Konfiguration',
    signature: 'export const options = { ... }',
    description: 'Definiert eine konstante Anzahl virtueller Benutzer über eine feste Zeit.',
    code: `export const options = {
  vus: 10,
  duration: '3m',
  thresholds: {
    http_req_duration: ['p(95)<500'], // 95% aller Anfragen unter 500ms
    http_req_failed: ['rate<0.01'],   // Fehlerrate unter 1%
  },
};`,
    params: []
  },
  {
    id: 'options_ramping_stages',
    category: 'options',
    title: 'options: Ramping Stages (Stufen)',
    role: 'Konfiguration',
    signature: 'stages: [{ duration, target }]',
    description: 'Stufenweises Hochfahren (Ramp-up), Halten (Plateau) und Herunterfahren.',
    code: `export const options = {
  stages: [
    { duration: '1m', target: 20 },  // Ramp-up auf 20 VUs
    { duration: '3m', target: 20 },  // Plateau: 20 VUs für 3 Minuten halten
    { duration: '30s', target: 0 },  // Ramp-down auf 0 VUs
  ],
  thresholds: {
    'http_req_duration{status:200}': ['p(95)<400', 'p(99)<800'],
  },
};`,
    params: []
  },
  {
    id: 'options_threshold_abort',
    category: 'options',
    title: 'options: Thresholds mit abortOnFail',
    role: 'SLA',
    signature: 'thresholds: { ... abortOnFail: true }',
    description: 'Bricht den Testlauf automatisch ab, sobald SLA-Grenzwerte überschritten werden.',
    code: `export const options = {
  thresholds: {
    // Wenn die Fehlerrate über 5% steigt, Test nach 10s Evaluierung abbrechen:
    http_req_failed: [{ threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '10s' }],
    // 95% der Antworten müssen unter 800ms bleiben:
    http_req_duration: [{ threshold: 'p(95)<800', abortOnFail: true, delayAbortEval: '15s' }],
  },
};`,
    params: []
  },
  {
    id: 'options_scenarios',
    category: 'options',
    title: 'options: Multi-Szenarien',
    role: 'Konfiguration',
    signature: 'scenarios: { ... }',
    description: 'Mehrere unabhängige Workloads mit unterschiedlichen Executorn gleichzeitig fahren.',
    code: `export const options = {
  scenarios: {
    smoke_test: {
      executor: 'constant-vus',
      vus: 1,
      duration: '30s',
    },
    load_test: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 50 },
        { duration: '5m', target: 50 },
        { duration: '1m', target: 0 },
      ],
      startTime: '30s',
    },
  },
};`,
    params: []
  },

  // ==========================================
  // 10. LIFECYCLE FUNKTIONEN
  // ==========================================
  {
    id: 'lifecycle_setup_teardown',
    category: 'lifecycle',
    title: 'setup() & teardown()',
    role: 'Lifecycle',
    signature: 'setup() -> default(data) -> teardown(data)',
    description: 'Einmalige Initialisierung vor dem Testlauf und Aufräumarbeiten danach.',
    code: `// Einmalig vor allen VUs ausgeführt (z.B. Token holen, Testdaten vorbereiten)
export function setup() {
  const loginRes = http.post('https://example.com/api/login', JSON.stringify({
    user: 'admin',
    pass: 'secret',
  }), { headers: { 'Content-Type': 'application/json' } });
  
  return { token: loginRes.json('token') };
}

// Wird von jedem VU wiederholt ausgeführt
export default function (data) {
  http.get('https://example.com/api/data', {
    headers: { 'Authorization': \`Bearer \${data.token}\` },
  });
  sleep(1.0);
}

// Einmalig nach Abschluss aller VUs ausgeführt
export function teardown(data) {
  http.post('https://example.com/api/logout', null, {
    headers: { 'Authorization': \`Bearer \${data.token}\` },
  });
}`,
    params: []
  },
  {
    id: 'lifecycle_handle_summary',
    category: 'lifecycle',
    title: 'handleSummary() [Export]',
    role: 'Lifecycle',
    signature: 'export function handleSummary(data)',
    description: 'Generiert benutzerdefinierte Zusammenfassungen (HTML / JSON Reports).',
    code: `export function handleSummary(data) {
  return {
    'stdout': textSummary(data, { indent: ' ', enableColors: true }),
    'summary.json': JSON.stringify(data),
  };
}`,
    params: [
      { name: 'data', type: 'object', desc: 'Vollständige k6 Ergebnis-Metriken' }
    ]
  },

  // ==========================================
  // 11. JS, CSV & HELPERS
  // ==========================================
  {
    id: 'helper_env_vars',
    category: 'helpers',
    title: '__ENV (Umgebungsvariablen)',
    role: 'Config',
    signature: '__ENV.VARIABLE_NAME',
    description: 'Liest Umgebungsvariablen und CLI-Parameter mit sicherem Fallback aus.',
    code: `// Flexibles Zielsystem und VUs per CLI konfigurierbar (z.B. k6 run -e TARGET=prod):
const BASE_URL = __ENV.TARGET_URL || 'https://staging.example.com';
const API_KEY = __ENV.API_KEY || 'default_dev_key';

console.log(\`Zielsystem: \${BASE_URL}\`);`,
    params: []
  },
  {
    id: 'helper_shared_array',
    category: 'helpers',
    title: 'SharedArray [JSON Datei]',
    role: 'Daten',
    signature: 'new SharedArray(name, fn)',
    description: 'Liest JSON-Dateien speicherschonend ein (von allen VUs geteilt).',
    code: `import { SharedArray } from 'k6/data';

const testUsers = new SharedArray('benutzerliste', function () {
  return JSON.parse(open('./users.json'));
});

// In default function:
const user = testUsers[__VU % testUsers.length];`,
    params: [
      { name: 'name', type: 'string', desc: 'Eindeutiger Bezeichner' },
      { name: 'fn', type: 'function', desc: 'Funktion, die das Array liefert' }
    ]
  },
  {
    id: 'helper_shared_array_csv',
    category: 'helpers',
    title: 'SharedArray [CSV Datei]',
    role: 'Daten',
    signature: 'new SharedArray(name, parseCsvFn)',
    description: 'Liest CSV-Dateien speichereffizient zeilenweise ein und mappt Spalten.',
    code: `import { SharedArray } from 'k6/data';

const csvData = new SharedArray('csvUsers', function () {
  // Zeilenweises Einlesen ohne externe Bibliotheken:
  const lines = open('./users.csv').split('\\n').filter(l => l.trim() !== '');
  const headers = lines[0].split(',').map(h => h.trim());
  
  return lines.slice(1).map(line => {
    const values = line.split(',');
    const obj = {};
    headers.forEach((h, i) => { obj[h] = values[i]?.trim(); });
    return obj;
  });
});

// Verwendung im Test:
const currentUser = csvData[__VU % csvData.length];`,
    params: []
  },
  {
    id: 'helper_find_between',
    category: 'helpers',
    title: 'findBetween() [String-Boundary]',
    role: 'Extraktion',
    signature: 'findBetween(content, left, right)',
    description: 'Klassischer Korrelationshelfer: Schneidet Text zwischen zwei Zeichenketten heraus.',
    code: `function findBetween(content, left, right) {
  const start = content.indexOf(left);
  if (start === -1) return '';
  const afterLeft = start + left.length;
  const end = content.indexOf(right, afterLeft);
  if (end === -1) return '';
  return content.substring(afterLeft, end);
}

// Beispiel: Session-ID aus dynamischem JavaScript herausfiltern:
const sessionId = findBetween(res.body, 'var sid = "', '";');`,
    params: [
      { name: 'content', type: 'string', desc: 'Gesamter Text / Body' },
      { name: 'left', type: 'string', desc: 'Linke Grenze (Start)' },
      { name: 'right', type: 'string', desc: 'Rechte Grenze (Ende)' }
    ]
  },
  {
    id: 'helper_url_builder',
    category: 'helpers',
    title: 'URLSearchParams (Query Strings)',
    role: 'Helper',
    signature: 'new URLSearchParams({ ... })',
    description: 'Baut saubere URL-Query-Parameter dynamisch zusammen.',
    code: `const params = new URLSearchParams({
  page: '1',
  limit: '25',
  sort: 'desc',
  filter: 'active',
});

const res = http.get(\`https://example.com/api/items?\${params.toString()}\`);`,
    params: []
  },
  {
    id: 'helper_random_id',
    category: 'helpers',
    title: 'Zufalls-String / UUID Helper',
    role: 'Helper',
    signature: 'randomString(length)',
    description: 'Erzeugt zufällige Zeichenfolgen oder UUIDs für dynamische Testdaten.',
    code: `function randomString(length = 8) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let res = '';
  for (let i = 0; i < length; i++) {
    res += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return res;
}

const uniqueEmail = \`test_\${randomString(6)}@example.com\`;`,
    params: []
  },
  {
    id: 'helper_random_choice',
    category: 'helpers',
    title: 'Zufallsauswahl aus Array',
    role: 'Helper',
    signature: 'randomChoice(array)',
    description: 'Wählt ein zufälliges Element aus einer Liste aus (z.B. Testkategorien).',
    code: `function randomChoice(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

const categories = ['electronics', 'books', 'fashion', 'home'];
const pickedCategory = randomChoice(categories);`,
    params: []
  },
  {
    id: 'helper_base64',
    category: 'helpers',
    title: 'Base64 Kodierung',
    role: 'Encoding',
    signature: 'encoding.b64encode(str)',
    description: 'Kodiert oder dekodiert Base64 Strings (z.B. für Basic Auth).',
    code: `import encoding from 'k6/encoding';

const credentials = \`\${username}:\${password}\`;
const authHeader = \`Basic \${encoding.b64encode(credentials)}\`;`,
    params: []
  }
];
