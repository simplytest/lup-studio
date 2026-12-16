/**
 * markdown_renderer.js
 *
 * Minimaler, eingebauter Markdown-Renderer (offline, keine CDN-Abhängigkeit).
 * Unterstützt die gebräuchlichsten Markdown-Konstrukte:
 *   - Überschriften (# bis ######)
 *   - Absätze (doppelte Leerzeile)
 *   - Fett **text** / __text__
 *   - Kursiv *text* / _text_
 *   - Inline-Code `code`
 *   - Code-Blöcke (```)
 *   - Ungeordnete Listen (- / * / +)
 *   - Geordnete Listen (1.)
 *   - Links [text](url)
 *   - Zitate >
 *   - Horizontale Linien ---
 *   - Zeilenumbrüche am Ende einer Zeile (zwei Leerzeichen)
 *
 * Achtung: Kein vollständiger CommonMark-Parser. Reicht für
 * Anforderungsdokumente und Readme-Dateien aus.
 */

import { escapeHtml } from '../../utils/html.js';

/**
 * Parst einen Markdown-String und gibt HTML zurück.
 * Rohe <script>-Tags werden entfernt (defensiv).
 */
export function renderMarkdown(md) {
  if (md == null) return '';
  let src = String(md);

  // Rohe Script-Tags entfernen (defensiv)
  src = src.replace(/<\s*script[\s\S]*?<\s*\/\s*script\s*>/gi, '');

  const lines = src.split('\n');
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Code-Block (```)
    if (/^```/.test(line)) {
      const lang = line.slice(3).trim();
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // schließendes ``` überspringen
      const code = escapeHtml(codeLines.join('\n'));
      html.push(`<pre><code${lang ? ` class="language-${escapeHtml(lang)}"` : ''}>${code}</code></pre>`);
      continue;
    }

    // Horizontale Linie
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      html.push('<hr>');
      i++;
      continue;
    }

    // Überschriften
    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = renderInline(headingMatch[2]);
      html.push(`<h${level}>${text}</h${level}>`);
      i++;
      continue;
    }

    // Zitat
    if (/^>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      const quoteText = renderInline(quoteLines.join(' '));
      html.push(`<blockquote><p>${quoteText}</p></blockquote>`);
      continue;
    }

    // Ungeordnete Liste
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Geordnete Liste
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
        i++;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Leerzeile
    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    // Absatz: sammle aufeinanderfolgende Nicht-Leerzeilen
    const paraLines = [];
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,6})\s+/.test(lines[i])
      && !/^```/.test(lines[i]) && !/^>\s?/.test(lines[i])
      && !/^\s*[-*+]\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i])) {
      paraLines.push(lines[i]);
      i++;
    }
    if (paraLines.length) {
      html.push(`<p>${renderInline(paraLines.join(' '))}</p>`);
    }
  }

  return html.join('\n');
}

const ALLOWED_MARKDOWN_URL_RE = /^(?:https?:|mailto:|#|\/(?!\/))/i;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;

/**
 * Decode basic HTML entities so obfuscated URI schemes cannot bypass allowlist checks.
 */
function decodeBasicHtmlEntities(value) {
  return String(value ?? '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);?/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

/**
 * Validate a markdown link target against an explicit safe-scheme allowlist.
 * Returns an escaped href string or null when the scheme is rejected.
 */
function sanitizeMarkdownUrl(escapedUrl) {
  const decoded = decodeBasicHtmlEntities(escapedUrl).trim();
  if (!decoded || CONTROL_CHAR_RE.test(decoded)) return null;
  if (!ALLOWED_MARKDOWN_URL_RE.test(decoded)) return null;
  return escapeHtml(decoded);
}

/**
 * Render inline markdown elements: **bold**, *italic*, `code`, and safe [link](url).
 */
function renderInline(text) {
  let out = escapeHtml(text);
  const protectedTokens = [];
  const stashToken = (html) => {
    const idx = protectedTokens.push(html) - 1;
    return `\u0000TOK${idx}\u0000`;
  };

  // Inline code `code` (protected first so nothing inside is parsed)
  out = out.replace(/`([^`]+)`/g, (_, code) => stashToken(`<code>${code}</code>`));

  // Links [text](url) validated against safe URL allowlist and protected from emphasis regexes
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    const safeHref = sanitizeMarkdownUrl(url);
    if (!safeHref) return label;
    return stashToken(`<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`);
  });

  // Bold **text** or __text__
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');

  // Italic *text* or _text_
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/(?<!\w)_([^_]+)_(?!\w)/g, '<em>$1</em>');

  // Hard line break (two trailing spaces)
  out = out.replace(/\s{2}$/gm, '<br>');

  // Restore protected inline code and sanitized links
  out = out.replace(/\u0000TOK(\d+)\u0000/g, (_, idx) => protectedTokens[Number(idx)] ?? '');

  return out;
}
