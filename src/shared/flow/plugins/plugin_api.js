/**
 * plugin_api.js
 * Zentraler Plugin-Vertrag für alle Node-Typen im Luprunner Flow Studio.
 * Jede Node (egal ob Transaction, HTTP, Think, Data oder If) implementiert dieses Interface.
 */

export const PLUGIN_API_VERSION = 1;

/**
 * Validiert und friert eine Plugin-Definition ein
 */
export function definePlugin(plugin) {
  if (!plugin || typeof plugin !== 'object') {
    throw new Error('Plugin-Definition muss ein Objekt sein.');
  }

  if (plugin.apiVersion !== PLUGIN_API_VERSION) {
    throw new Error(`Plugin '${plugin.type || 'unbekannt'}' hat ungültige apiVersion ${plugin.apiVersion}. Erwartet: ${PLUGIN_API_VERSION}.`);
  }

  const requiredFields = ['type', 'version', 'category', 'kind', 'title', 'icon', 'configSchema', 'compileK6'];
  for (const field of requiredFields) {
    if (!plugin[field]) {
      throw new Error(`Plugin '${plugin.type || 'unbekannt'}' fehlt das Pflichtfeld '${field}'.`);
    }
  }

  if (!['step', 'container', 'attachment', 'tool'].includes(plugin.kind)) {
    throw new Error(`Ungültige kind '${plugin.kind}' für Plugin '${plugin.type}'. Erlaubt: 'step' | 'container' | 'attachment' | 'tool'.`);
  }

  if (plugin.kind === 'container' && (!plugin.slots || !Array.isArray(plugin.slots) || plugin.slots.length === 0)) {
    throw new Error(`Container-Plugin '${plugin.type}' muss mindestens einen Slot in 'slots' definieren.`);
  }

  return Object.freeze({
    ...plugin,
    defaults: plugin.defaults || (() => ({})),
    summary: plugin.summary || ((config) => ({ title: plugin.title })),
    validate: plugin.validate || (() => []),
    produces: plugin.produces || (() => []),
    requires: plugin.requires || []
  });
}
