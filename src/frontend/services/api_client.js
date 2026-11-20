import { APP_CONFIG } from '../config.js';

/**
 * Baut aus einem relativen '/api/v1/...'-Pfad eine vollständige Backend-URL.
 * Absolute URLs (http/https) bleiben unverändert.
 */
export function apiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${APP_CONFIG.apiBaseUrl}${path}`;
}

/**
 * Zentraler fetch-Wrapper: setzt Basis-URL und JWT-Header.
 * Neue Aufrufe sollen hierüber laufen, damit der Transport (HTTP/Electron-IPC)
 * an genau einer Stelle umgestellt werden kann.
 */
export async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = localStorage.getItem('luprunner_token');
  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return fetch(apiUrl(path), { ...options, headers });
}
