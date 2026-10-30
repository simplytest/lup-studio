/**
 * http_request.plugin.js
 * Generisches HTTP Request Plugin (Custom Request mit frei wählbarer Methode):
 * Unterstützt alle Methoden (GET, POST, PUT, DELETE, PATCH, HEAD), Header, Cookies, Query & Payloads.
 */

import { createHttpPlugin } from './http_common.js';

export default createHttpPlugin({
  type: 'http.request',
  method: 'GET',
  title: 'HTTP Request',
  description: 'HTTP-Anfrage mit frei wählbarer Methode (GET, POST, PUT, DELETE, PATCH, HEAD, OPTIONS), Headern, Cookies & Payload.',
  icon: 'globe',
  defaultHeaders: {},
  defaultCookies: {},
  defaultQuery: {},
  defaultBody: { type: 'none', content: '' },
  defaultChecks: [
    { type: 'status', op: 'eq', value: 200, on_fail: 'continue' }
  ]
});
