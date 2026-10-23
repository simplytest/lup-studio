/**
 * html.js – Zentrales HTML-Escaping für alle Frontend-Templates.
 * Single Source of Truth (DRY): ersetzt die zuvor 38 duplizierten
 * escapeHtml-Kopien in den Komponenten-Templates.
 */

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
