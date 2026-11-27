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

/**
 * Rendert Inline-Elemente: **fett**, *kursiv*, `code`, [link](url).
 */
function renderInline(text) {
  let out = escapeHtml(text);

  // Inline-Code `code` (zuerst, damit darin nichts geparst wird)
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Links [text](url)
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, label, url) => {
    const safeUrl = url.replace(/"/g, '&quot;');
    return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // Fett **text** oder __text__
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');

  // Kursiv *text* oder _text_
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/(?<!\w)_([^_]+)_(?!\w)/g, '<em>$1</em>');

  // Zeilenumbruch (zwei Leerzeichen am Zeilenende)
  out = out.replace(/\s{2}$/gm, '<br>');

  return out;
}
