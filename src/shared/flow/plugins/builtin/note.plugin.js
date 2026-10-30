/**
 * note.plugin.js
 * Plugin für Sticky Notes / Dokumentations-Knoten im Flow Studio.
 * Nicht konnektierbar (keine Ports), einklappbar, formatiertes Markdown mit Inline-Editor.
 */

import { definePlugin, PLUGIN_API_VERSION } from '../plugin_api.js';

export default definePlugin({
  apiVersion: PLUGIN_API_VERSION,
  type: 'flow.note',
  version: '1.0.0',
  title: 'Notiz / Sticky Note',
  category: 'general',
  kind: 'step',
  description: 'Einklappbare Markdown-Notiz zur Dokumentation des Flows.',
  icon: 'sticky-note',
  accentColor: '#f59e0b',
  ports: [],
  configSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', title: 'Titel' },
      text: { type: 'string', title: 'Notiz-Inhalt (Markdown)' },
      collapsed: { type: 'boolean', title: 'Eingeklappt' },
      color: { type: 'string', title: 'Farbe' }
    }
  },
  defaults: () => ({
    title: 'Notiz',
    text: '### Hinweise zum Flow\n\nHier Notizen, fachliche Kriterien oder Testdaten-Vorgaben festhalten:\n- **Ziel:** 50 VUs Lastprofil\n- **Token:** `{{ authToken }}` wird benötigt\n- *Hinweis:* Schritt vorab testen',
    collapsed: false,
    color: 'amber'
  }),
  validate: () => [],
  compileK6: (node, ctx) => {
    const title = node.name || node.config?.title || 'Notiz';
    ctx.line(`// [Notiz]: ${title.replace(/\n/g, ' ')}`);
  }
});
